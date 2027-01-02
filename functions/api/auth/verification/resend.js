import {json,fail,body,clean,emailConfigured} from "../../_lib.js";
import {validEmail} from "../../_email.js";
import {generateCode,hashCode,CODE_TTL_MS,enforceRateLimit,tooManyRequests,requestIp,verificationEmail,deliver} from "../../_otp.js";

/* The same answer whether or not the address has an account: nothing here may
   tell a stranger which mailboxes are registered. */
const SAME_ANSWER="لو الحساب محتاج تأكيد، بعتنالك كود جديد على البريد ده.";

export async function onRequestPost({request,env}){
 const d=await body(request);if(!d)return fail("طلب غير صالح");
 const email=clean(d.email,190).toLowerCase();
 if(!validEmail(email))return fail("اكتب بريد إلكتروني صحيح.",400,"invalid_input");
 if(!emailConfigured(env))return fail("إرسال البريد مش متظبط على السيرفر لسه.",503,"email_not_configured");
 const limit=await enforceRateLimit(env,{profile:"code",email,ip:requestIp(request)});
 /* The number of seconds, not only the sentence: the button counts down to the
    moment the server will actually answer again instead of restarting at a minute. */
 if(!limit.allowed){const busy=tooManyRequests(limit.retry_after_seconds);return json({error:busy.error,code:"rate_limited",retry_after_seconds:busy.retry_after_seconds},429)}
 const user=await env.DB.prepare("SELECT id,name FROM users WHERE email=? AND is_active=1").bind(email).first();
 if(user){
  const pending=await env.DB.prepare("SELECT user_id FROM pending_email_verifications WHERE user_id=?").bind(user.id).first();
  if(pending){
   try{
    const code=generateCode();
    await env.DB.prepare("UPDATE pending_email_verifications SET code_hash=?,expires_at=?,attempts=0,created_at=? WHERE user_id=?")
      .bind(await hashCode(env,"verify",email,code),Date.now()+CODE_TTL_MS,Date.now(),user.id).run();
    await deliver(env,email,verificationEmail({name:user.name,code,minutes:Math.round(CODE_TTL_MS/60000)}));
   }catch(error){console.error("BAYNZO resend failed:",error?.message||error);return fail("مقدرناش نبعت الكود دلوقتي. جرّب بعد شوية.",503,"email_send_failed");}
  }
 }
 return json({ok:true,message:SAME_ANSWER});
}
