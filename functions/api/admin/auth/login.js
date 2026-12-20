import {fail,body,clean,checkAdminPassword,recordAdminAttempt,createAdminSession,ensureAdminAccount} from "../../_lib.js";
export async function onRequestPost({request,env}){
 const account=await ensureAdminAccount(env);
 if(!account)return fail("Admin authentication is not configured",503);
 const data=await body(request);if(!data)return fail("Invalid request");
 const attempt=await recordAdminAttempt(request,env,"check");
 if(!attempt.allowed)return fail("Too many login attempts. Try again in 15 minutes.",429);
 const email=clean(data.email,190).toLowerCase(),password=String(data.password||"");
 if(!await checkAdminPassword(email,password,env)){
  const deviceName=clean(data.device_name,100)||"Unknown device",platform=clean(data.device_platform,20)||"unknown";
  await env.DB.prepare("INSERT INTO admin_login_events(id,email,event_type,device_name,platform,user_agent) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),email,"failed",deviceName,platform,clean(request.headers.get("User-Agent"),300)).run();
  const result=await recordAdminAttempt(request,env);
  return fail(result.allowed?"Incorrect admin email or password":"Too many login attempts. Try again in 15 minutes.",result.allowed?401:429);
 }
 await recordAdminAttempt(request,env,true);
 const device={name:clean(data.device_name,100)||"Admin device",platform:clean(data.device_platform,20)||"unknown"};
 await env.DB.prepare("INSERT INTO admin_login_events(id,email,event_type,device_name,platform,user_agent) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),email,"success",device.name,device.platform,clean(request.headers.get("User-Agent"),300)).run();
 const cookie=await createAdminSession(env,request,device,data.remember===true);
 return new Response(JSON.stringify({ok:true}),{headers:{"Content-Type":"application/json","Cache-Control":"no-store","Set-Cookie":cookie}});
}
