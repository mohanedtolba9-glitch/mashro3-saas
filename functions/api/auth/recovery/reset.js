import {json,fail,body,clean,passwordRecord} from "../../_lib.js";
import {deleteFactor,readFactor} from "../../_totp.js";
import {evaluatePassword,MIN_RESET_PASSWORD_LENGTH} from "../../_password-strength.js";
async function hash(v){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(String(v)));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
export async function onRequestPost({request,env}){
 const d=await body(request);if(!d)return fail("Invalid request");
 const email=clean(d.email,190).toLowerCase(),code=clean(d.code,8),password=String(d.password||"");
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!/^[0-9]{8}$/.test(code)||!evaluatePassword(password,{minLength:MIN_RESET_PASSWORD_LENGTH}).meetsMinimum)return fail("Enter the account email, 8-digit recovery code and a password of at least 10 characters");
 const user=await env.DB.prepare("SELECT id FROM users WHERE email=? AND is_active=1").bind(email).first();
 if(!user)return fail("Email or recovery code is incorrect",400);
 const row=await env.DB.prepare("SELECT code_hash,expires_at,attempts FROM owner_recovery_codes WHERE user_id=?").bind(user.id).first();
 if(!row||Number(row.expires_at)<Date.now())return fail("The recovery code is invalid or expired. Contact platform support for a new code.",400);
 if(Number(row.attempts)>=5)return fail("Too many attempts. Contact platform support for a new code.",429);
 if(await hash(code)!==row.code_hash){await env.DB.prepare("UPDATE owner_recovery_codes SET attempts=attempts+1 WHERE user_id=?").bind(user.id).run();return fail("Email or recovery code is incorrect",400)}
 /* A recovery code comes from the platform admin to an owner whose identity was
    checked, and it is the last way back in for a merchant who lost both the
    authenticator and the printed recovery codes. So it also clears the second
    factor; without that, a lost phone would lock the account for good. */
 const hadFactor=Boolean(await readFactor(env,"user",user.id));
 if(hadFactor)await deleteFactor(env,"user",user.id);
 await env.DB.batch([
  env.DB.prepare("UPDATE users SET password_hash=? WHERE id=?").bind(await passwordRecord(password),user.id),
  env.DB.prepare("DELETE FROM owner_recovery_codes WHERE user_id=?").bind(user.id),
  env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(user.id)
 ]);
 return json({ok:true,two_factor_cleared:hadFactor,message:hadFactor?"Password updated and two-factor authentication was turned off. Sign in with the new password, then turn it on again.":"Password updated. Sign in using your new password."});
}
