import {json,supportAgentFrom,clearSupportSession} from "../../../_lib.js";
export async function onRequestPost({request,env}){
 const agent=await supportAgentFrom(request,env);
 const cookie=await clearSupportSession(request,env);
 return new Response(JSON.stringify({ok:true}),{headers:{"Content-Type":"application/json","Set-Cookie":cookie}});
}
