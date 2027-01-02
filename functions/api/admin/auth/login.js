import {json,fail,body,clean,checkAdminPassword,recordAdminAttempt,createAdminSession,ensureAdminAccount} from "../../_lib.js";
import {readFactor,issueChallenge} from "../../_totp.js";
export async function onRequestPost({request,env}){
 const account=await ensureAdminAccount(env);
 if(!account)return fail("تسجيل دخول الأدمن مش متظبط على السيرفر.",503);
 const data=await body(request);if(!data)return fail("الطلب غير صالح.");
 const attempt=await recordAdminAttempt(request,env,"check");
 if(!attempt.allowed)return fail("محاولات دخول كتير. جرّب تاني بعد 15 دقيقة.",429);
 const email=clean(data.email,190).toLowerCase(),password=String(data.password||"");
 if(!await checkAdminPassword(email,password,env)){
  const deviceName=clean(data.device_name,100)||"Unknown device",platform=clean(data.device_platform,20)||"unknown";
  await env.DB.prepare("INSERT INTO admin_login_events(id,email,event_type,device_name,platform,user_agent) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),email,"failed",deviceName,platform,clean(request.headers.get("User-Agent"),300)).run();
  const result=await recordAdminAttempt(request,env);
  return fail(result.allowed?"Incorrect admin email or password":"محاولات دخول كتير. جرّب تاني بعد 15 دقيقة.",result.allowed?401:429);
 }
 const device={name:clean(data.device_name,100)||"Admin device",platform:clean(data.device_platform,20)||"unknown"};
 /* A correct password on an account that turned on a second factor is not a
    sign-in yet: the answer carries a challenge and no session cookie. */
 const factor=await readFactor(env,"admin","primary");
 if(factor&&factor.confirmed_at){
  await env.DB.prepare("INSERT INTO admin_login_events(id,email,event_type,device_name,platform,user_agent) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),email,"two_factor_required",device.name,device.platform,clean(request.headers.get("User-Agent"),300)).run();
  return json({ok:false,two_factor_required:true,challenge:await issueChallenge(env,"admin","primary")});
 }
 await recordAdminAttempt(request,env,true);
 await env.DB.prepare("INSERT INTO admin_login_events(id,email,event_type,device_name,platform,user_agent) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),email,"success",device.name,device.platform,clean(request.headers.get("User-Agent"),300)).run();
 const cookie=await createAdminSession(env,request,device,data.remember===true);
 return new Response(JSON.stringify({ok:true}),{headers:{"Content-Type":"application/json","Cache-Control":"no-store","Set-Cookie":cookie}});
}
