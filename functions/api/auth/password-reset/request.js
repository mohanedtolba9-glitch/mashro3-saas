import {json,fail,body,clean,emailConfigured} from "../../_lib.js";
import {validEmail} from "../../_email.js";
import {generateCode,hashCode,CODE_TTL_MS,enforceRateLimit,tooManyRequests,requestIp,passwordResetEmail,deliver} from "../../_otp.js";

/* Same answer for a registered and an unknown address. */
const SAME_ANSWER="لو فيه حساب نشط بالبريد ده، بعتنالك كود استعادة. الكود صالح 15 دقيقة.";

export async function onRequestPost({request,env}){
 const d=await body(request);if(!d)return fail("طلب غير صالح");
 const email=clean(d.email,190).toLowerCase();
 if(!validEmail(email))return fail("اكتب بريد إلكتروني صحيح.",400,"invalid_input");
 if(!emailConfigured(env))return fail("إرسال البريد مش متظبط على السيرفر لسه.",503,"email_not_configured");
 const limit=await enforceRateLimit(env,{profile:"code",email,ip:requestIp(request)});
 if(!limit.allowed)return fail(tooManyRequests(limit.retry_after_seconds).error,429,"rate_limited");
 const user=await env.DB.prepare("SELECT id,name FROM users WHERE email=? AND is_active=1").bind(email).first();
 if(user){
  try{
   const code=generateCode();
   await env.DB.prepare("INSERT INTO email_password_reset_codes(user_id,code_hash,expires_at,attempts,created_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at,attempts=0,created_at=excluded.created_at")
     .bind(user.id,await hashCode(env,"reset",email,code),Date.now()+CODE_TTL_MS,0,Date.now()).run();
   await deliver(env,email,passwordResetEmail({name:user.name,code,minutes:Math.round(CODE_TTL_MS/60000)}));
  }catch(error){console.error("BAYNZO reset mail failed:",error?.message||error);return fail("مقدرناش نبعت الكود دلوقتي. جرّب بعد شوية.",503,"email_send_failed");}
 }
 return json({ok:true,message:SAME_ANSWER});
}
