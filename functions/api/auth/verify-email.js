import {json,fail,body,clean,createSession} from "../_lib.js";
import {recordAcquisitionEvent} from "../_analytics.js";
import {validEmail} from "../_email.js";
import {codeMatches,MAX_CODE_ATTEMPTS,enforceRateLimit,tooManyRequests,requestIp} from "../_otp.js";

const INVALID="الكود غلط أو انتهت صلاحيته. اطلب كود جديد.";

export async function onRequestPost({request,env}){
 const d=await body(request);if(!d)return fail("طلب غير صالح");
 const email=clean(d.email,190).toLowerCase(),code=clean(d.code,6);
 if(!validEmail(email)||!/^[0-9]{6}$/.test(code))return fail("اكتب البريد وكود التأكيد المكوّن من 6 أرقام.",400,"invalid_input");
 const limit=await enforceRateLimit(env,{profile:"attempt",ip:requestIp(request)});
 if(!limit.allowed)return fail(tooManyRequests(limit.retry_after_seconds).error,429,"rate_limited");
 const user=await env.DB.prepare("SELECT id,name,email FROM users WHERE email=? AND is_active=1").bind(email).first();
 if(!user)return fail(INVALID,400,"invalid_code");
 const row=await env.DB.prepare("SELECT code_hash,expires_at,attempts FROM pending_email_verifications WHERE user_id=?").bind(user.id).first();
 if(!row||Number(row.expires_at)<Date.now())return fail(INVALID,400,"invalid_code");
 if(Number(row.attempts)>=MAX_CODE_ATTEMPTS)return fail("محاولات كتير على الكود ده. اطلب كود جديد.",429,"too_many_attempts");
 if(!await codeMatches(env,"verify",email,code,row.code_hash)){
  await env.DB.prepare("UPDATE pending_email_verifications SET attempts=attempts+1 WHERE user_id=?").bind(user.id).run();
  return fail(INVALID,400,"invalid_code");
 }
 await env.DB.batch([
  env.DB.prepare("DELETE FROM pending_email_verifications WHERE user_id=?").bind(user.id),
  env.DB.prepare("INSERT INTO verified_email_accounts(user_id,verified_at) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET verified_at=excluded.verified_at").bind(user.id,Date.now())
 ]);
 await recordAcquisitionEvent(request,env,"email_verified","/verify-email");
 return new Response(JSON.stringify({ok:true,message:"تم تأكيد البريد."}),{headers:{"Content-Type":"application/json","Set-Cookie":await createSession(user.id,env,request)}});
}
