import {json,fail,body,clean,verifyPassword,createSession} from "../_lib.js";
export async function onRequestPost({request,env}) {
 const d=await body(request);if(!d)return fail("Invalid data");
 const email=clean(d.email,190).toLowerCase(),password=String(d.password||"");
 if(env.ADMIN_EMAIL&&email===String(env.ADMIN_EMAIL).trim().toLowerCase())return fail("Use the platform admin sign-in page",403);
 const user=await env.DB.prepare("SELECT id,password_hash,is_active FROM users WHERE email=?").bind(email).first();
 if(!user||!user.is_active||!(await verifyPassword(password,user.password_hash)))return fail("Incorrect email or password",401);
 return new Response(JSON.stringify({ok:true}),{headers:{"Content-Type":"application/json","Set-Cookie":await createSession(user.id,env,request)}});
}
