import {json,fail,body,clean,verifyPassword,createSession,isAdminEmail,activeDeviceBan,baynzoMailerReady} from "../_lib.js";
import {enforceKeyedLimit,clearKeyedLimit,limitReached,requestIp} from "../_otp.js";
import {readFactor,issueChallenge} from "../_totp.js";

/* Password guessing is the cheapest way into a merchant account, and this route
 * used to have no limit at all: only the admin sign-in did. Two keys, both per
 * address, so a whole office behind one shared connection cannot lock out
 * anyone else: the address itself, and the address together with the account
 * being tried. A successful sign-in clears the second one, and the first is
 * never cleared by a success - otherwise one working account would hand an
 * attacker a fresh budget for every other account on the same address. */
const WINDOW_MS=15*60*1000,IP_MAX=30,PAIR_MAX=8;

export async function onRequestPost({request,env}) {
 const d=await body(request);if(!d)return fail("بيانات غير صالحة");
 const email=clean(d.email,190).toLowerCase(),password=String(d.password||"");
 const ip=requestIp(request);
 const ipLimit=await enforceKeyedLimit(env,{scope:"login_ip",key:"ip:"+ip,windowMs:WINDOW_MS,max:IP_MAX});
 if(!ipLimit.allowed)return fail(limitReached(ipLimit.retry_after_seconds).error,429,"rate_limited");
 const pairKey="pair:"+email+"|"+ip;
 const pairLimit=await enforceKeyedLimit(env,{scope:"login_pair",key:pairKey,windowMs:WINDOW_MS,max:PAIR_MAX});
 if(!pairLimit.allowed)return fail(limitReached(pairLimit.retry_after_seconds).error,429,"rate_limited");
 const blockedDevice=await activeDeviceBan(request,env);if(blockedDevice)return fail("هذا الجهاز محظور من الوصول. السبب: "+blockedDevice.reason,403);
 if(await isAdminEmail(email,env))return fail("استخدم صفحة دخول إدارة المنصة.",403,"admin_email");
 const user=await env.DB.prepare("SELECT u.id,u.password_hash,u.is_active,b.reason ban_reason,b.expires_at ban_expires_at FROM users u LEFT JOIN account_bans b ON b.user_id=u.id WHERE u.email=?").bind(email).first();
 if(!user||!(await verifyPassword(password,user.password_hash)))return fail("البريد أو كلمة المرور غير صحيحة.",401,"invalid_credentials");
 if(baynzoMailerReady(env)){const pending=await env.DB.prepare("SELECT user_id FROM pending_email_verifications WHERE user_id=?").bind(user.id).first();if(pending)return fail("لازم تأكد بريدك الأول. اكتب الكود اللي بعتناه على البريد.",403,"email_unverified");}
 const now=Date.now();
 if(user.ban_reason!==null&&user.ban_reason!==undefined){
  if(user.ban_expires_at===null||Number(user.ban_expires_at)>now){
   const until=user.ban_expires_at?new Date(Number(user.ban_expires_at)).toISOString():null;
   return fail("تم إيقاف الحساب. السبب: "+user.ban_reason+(until?" — ينتهي الإيقاف في "+until:" — الإيقاف دائم")+". يمكنك إرسال طلب مراجعة من صفحة تسجيل الدخول.",403);
  }
  await env.DB.batch([
   env.DB.prepare("DELETE FROM account_bans WHERE user_id=? AND expires_at<=?").bind(user.id,now),
   env.DB.prepare("UPDATE users SET is_active=1 WHERE id=?").bind(user.id)
  ]);
 }else if(!user.is_active)return fail("الحساب ده مش نشط. كلّم الدعم على البريد.",403,"account_inactive");
 /* The password is right. If this account turned on a second factor, that is not
    yet a sign-in: no session is created, and the answer carries a short-lived
    challenge the code has to be presented against. Accounts without a factor
    fall straight through to the session exactly as before. */
 const factor=await readFactor(env,"user",user.id);
 if(factor&&factor.confirmed_at){
  return json({ok:false,two_factor_required:true,challenge:await issueChallenge(env,"user",user.id)});
 }
 await clearKeyedLimit(env,{scope:"login_pair",key:pairKey});
 return new Response(JSON.stringify({ok:true}),{headers:{"Content-Type":"application/json","Set-Cookie":await createSession(user.id,env,request)}});
}
