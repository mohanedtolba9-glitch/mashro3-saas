import {clearAdminSession} from "../../_lib.js";
export async function onRequestPost({request,env}){const cookie=await clearAdminSession(request,env);return new Response(JSON.stringify({ok:true}),{headers:{"Content-Type":"application/json","Cache-Control":"no-store","Set-Cookie":cookie}})}
