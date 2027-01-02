import {json,fail,body,clean,ensureAdminAccount,passwordRecord} from "../../../_lib.js";
import {deleteFactor,readFactor} from "../../../_totp.js";
async function hash(v){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(String(v)));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
export async function onRequestPost({request,env}){
 const d=await body(request);if(!d)return fail("بيانات غير صحيحة");
 const account=await ensureAdminAccount(env);if(!account)return fail("حساب الإدارة غير مهيأ",503);
 const code=clean(d.code,6),email=clean(d.email,190).toLowerCase(),password=String(d.password||"");
 if(!/^[0-9]{6}$/.test(code)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<10)return fail("أدخل الكود والبريد الجديد وكلمة مرور لا تقل عن 10 أحرف");
 const row=await env.DB.prepare("SELECT code_hash,expires_at,attempts FROM admin_recovery_codes WHERE id='primary'").first();
 if(!row||Number(row.expires_at)<Date.now())return fail("الكود انتهت صلاحيته. اطلب كودًا جديدًا.",400);
 if(Number(row.attempts)>=5)return fail("تم تجاوز محاولات إدخال الكود. اطلب كودًا جديدًا.",429);
 if(await hash(code)!==row.code_hash){await env.DB.prepare("UPDATE admin_recovery_codes SET attempts=attempts+1 WHERE id='primary'").run();return fail("كود التحقق غير صحيح",400)}
 const duplicate=await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
 if(duplicate)return fail("البريد مستخدم بالفعل في حساب متجر",409);
 /* The recovery code arrives on the owner's own Telegram, so it already proves the
    person. It clears the second factor too: there is one admin account on this
    platform, and a lost authenticator must not be able to close it for good. */
 const hadFactor=Boolean(await readFactor(env,"admin","primary"));
 if(hadFactor)await deleteFactor(env,"admin","primary");
 await env.DB.batch([
  env.DB.prepare("UPDATE admin_accounts SET email=?,password_hash=?,updated_at=CURRENT_TIMESTAMP WHERE id='primary'").bind(email,await passwordRecord(password)),
  env.DB.prepare("DELETE FROM admin_recovery_codes WHERE id='primary'"),
  env.DB.prepare("DELETE FROM admin_sessions")
 ]);
 return json({ok:true,two_factor_cleared:hadFactor,message:hadFactor?"تم تحديث بيانات الإدارة وإيقاف التحقق بخطوتين. سجّل الدخول بالبيانات الجديدة وفعّله تاني.":"تم تحديث بيانات الإدارة. سجّل الدخول بالبيانات الجديدة."});
}
