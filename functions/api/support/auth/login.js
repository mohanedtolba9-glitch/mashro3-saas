import {json,fail,body,clean,verifyPassword,createSupportSession} from "../../_lib.js";
import {enforceKeyedLimit,clearKeyedLimit,limitReached,requestIp} from "../../_otp.js";

/* A support account can read every merchant's conversations, so guessing its
 * password is worth more than guessing a merchant's. Same two keys as the
 * merchant sign-in, tighter: eight attempts an hour from one address, five for
 * one account from that address. */
const WINDOW_MS=60*60*1000,IP_MAX=8,PAIR_MAX=5;

export async function onRequestPost({request,env}){
 const d=await body(request);if(!d)return fail("Invalid request");
 const email=clean(d.email,190).toLowerCase(),password=String(d.password||"");
 const ip=requestIp(request);
 const ipLimit=await enforceKeyedLimit(env,{scope:"support_login_ip",key:"ip:"+ip,windowMs:WINDOW_MS,max:IP_MAX});
 if(!ipLimit.allowed)return fail(limitReached(ipLimit.retry_after_seconds).error,429,"rate_limited");
 const pairKey="pair:"+email+"|"+ip;
 const pairLimit=await enforceKeyedLimit(env,{scope:"support_login_pair",key:pairKey,windowMs:WINDOW_MS,max:PAIR_MAX});
 if(!pairLimit.allowed)return fail(limitReached(pairLimit.retry_after_seconds).error,429,"rate_limited");
 const agent=await env.DB.prepare("SELECT id,name,email,password_hash,is_active FROM support_agents WHERE email=?").bind(email).first();
 if(!agent||!agent.is_active||!(await verifyPassword(password,agent.password_hash)))return fail("Incorrect support email or password",401);
 await clearKeyedLimit(env,{scope:"support_login_pair",key:pairKey});
 const cookie=await createSupportSession(agent.id,env,request);
 return new Response(JSON.stringify({ok:true}),{headers:{"Content-Type":"application/json","Cache-Control":"no-store","Set-Cookie":cookie}});
}
