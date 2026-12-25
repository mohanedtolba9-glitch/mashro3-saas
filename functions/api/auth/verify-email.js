import {json,fail,body,clean,createSession} from "../_lib.js";
import {recordAcquisitionEvent} from "../_analytics.js";
async function digest(v){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(String(v)));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
export async function onRequestPost({request,env}){
 const d=await body(request);if(!d)return fail("Invalid request");const email=clean(d.email,190).toLowerCase(),code=clean(d.code,6);
 if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)||!/^[0-9]{6}$/.test(code))return fail("Enter a valid email and 6-digit code");
 const user=await env.DB.prepare("SELECT id FROM users WHERE email=? AND is_active=1").bind(email).first();if(!user)return fail("The code is invalid or expired.",400);
 const row=await env.DB.prepare("SELECT code_hash,expires_at,attempts FROM pending_email_verifications WHERE user_id=?").bind(user.id).first();if(!row||Number(row.expires_at)<Date.now())return fail("The code is invalid or expired. Request a new one.",400);
 if(Number(row.attempts)>=5)return fail("Too many attempts. Request a new code later.",429);if(await digest(code)!==row.code_hash){await env.DB.prepare("UPDATE pending_email_verifications SET attempts=attempts+1 WHERE user_id=?").bind(user.id).run();return fail("The code is incorrect.",400)}
 await env.DB.batch([env.DB.prepare("DELETE FROM pending_email_verifications WHERE user_id=?").bind(user.id),env.DB.prepare("INSERT INTO verified_email_accounts(user_id,verified_at) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET verified_at=excluded.verified_at").bind(user.id,Date.now())]);
 await recordAcquisitionEvent(request,env,"email_verified","/verify-email");
 return new Response(JSON.stringify({ok:true,message:"Email verified."}),{headers:{"Content-Type":"application/json","Set-Cookie":await createSession(user.id,env,request)}});
}
