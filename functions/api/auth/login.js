import {json,fail,body,clean,verifyPassword,createSession,isAdminEmail,activeDeviceBan,baynzoMailerReady} from "../_lib.js";
export async function onRequestPost({request,env}) {
 const d=await body(request);if(!d)return fail("بيانات غير صالحة");
 const email=clean(d.email,190).toLowerCase(),password=String(d.password||"");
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
 return new Response(JSON.stringify({ok:true}),{headers:{"Content-Type":"application/json","Set-Cookie":await createSession(user.id,env,request)}});
}
