import {json,fail,body,clean,passwordRecord} from "../../_lib.js";
import {validEmail} from "../../_email.js";
import {codeMatches,MAX_CODE_ATTEMPTS,enforceRateLimit,tooManyRequests,requestIp} from "../../_otp.js";
import {evaluatePassword,MIN_RESET_PASSWORD_LENGTH} from "../../_password-strength.js";

const INVALID="الكود غلط أو انتهت صلاحيته. اطلب كود جديد.";

export async function onRequestPost({request,env}){
 const d=await body(request);if(!d)return fail("طلب غير صالح");
 const email=clean(d.email,190).toLowerCase(),code=clean(d.code,6),password=String(d.password||"");
 if(!validEmail(email)||!/^[0-9]{6}$/.test(code))return fail("اكتب البريد وكود الاستعادة المكوّن من 6 أرقام.",400,"invalid_input");
 if(!evaluatePassword(password,{minLength:MIN_RESET_PASSWORD_LENGTH}).meetsMinimum)return fail("كلمة المرور الجديدة لازم 10 حروف على الأقل.",400,"weak_password");
 const limit=await enforceRateLimit(env,{profile:"attempt",ip:requestIp(request)});
 if(!limit.allowed)return fail(tooManyRequests(limit.retry_after_seconds).error,429,"rate_limited");
 const user=await env.DB.prepare("SELECT id FROM users WHERE email=? AND is_active=1").bind(email).first();
 if(!user)return fail(INVALID,400,"invalid_code");
 const row=await env.DB.prepare("SELECT code_hash,expires_at,attempts FROM email_password_reset_codes WHERE user_id=?").bind(user.id).first();
 if(!row||Number(row.expires_at)<Date.now())return fail(INVALID,400,"invalid_code");
 if(Number(row.attempts)>=MAX_CODE_ATTEMPTS)return fail("محاولات كتير على الكود ده. اطلب كود جديد.",429,"too_many_attempts");
 if(!await codeMatches(env,"reset",email,code,row.code_hash)){
  await env.DB.prepare("UPDATE email_password_reset_codes SET attempts=attempts+1 WHERE user_id=?").bind(user.id).run();
  return fail(INVALID,400,"invalid_code");
 }
 await env.DB.batch([
  env.DB.prepare("UPDATE users SET password_hash=? WHERE id=?").bind(await passwordRecord(password),user.id),
  env.DB.prepare("DELETE FROM email_password_reset_codes WHERE user_id=?").bind(user.id),
  env.DB.prepare("DELETE FROM owner_recovery_codes WHERE user_id=?").bind(user.id),
  env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(user.id),
  env.DB.prepare("DELETE FROM customer_login_pins WHERE user_id=?").bind(user.id)
 ]);
 return json({ok:true,message:"تم تغيير كلمة المرور. سجّل الدخول بكلمة المرور الجديدة."});
}
