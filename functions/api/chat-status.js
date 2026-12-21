import {json} from "./_lib.js";
export async function onRequestGet({env}){
 const keys=["chat_availability","voice_calls_enabled","video_calls_enabled"];
 const rows=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN (?,?,?)").bind(...keys).all();
 const s=Object.fromEntries((rows.results||[]).map(x=>[x.setting_key,x.setting_value]));
 return json({chat_available:s.chat_availability!=="unavailable",voice_calls_enabled:s.voice_calls_enabled==="1",video_calls_enabled:s.video_calls_enabled==="1"});
}
