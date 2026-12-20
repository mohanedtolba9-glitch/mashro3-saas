import {json,fail,body,clean,verifyPassword,createSupportSession} from "../../../_lib.js";
export async function onRequestPost({request,env}){
 const d=await body(request);if(!d)return fail("Invalid request");
 const email=clean(d.email,190).toLowerCase(),password=String(d.password||"");
 const agent=await env.DB.prepare("SELECT id,name,email,password_hash,is_active FROM support_agents WHERE email=?").bind(email).first();
 if(!agent||!agent.is_active||!(await verifyPassword(password,agent.password_hash)))return fail("Incorrect support email or password",401);
 const cookie=await createSupportSession(agent.id,env,request);
 return new Response(JSON.stringify({ok:true}),{headers:{"Content-Type":"application/json","Cache-Control":"no-store","Set-Cookie":cookie}});
}
