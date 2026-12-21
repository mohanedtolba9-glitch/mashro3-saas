import {json} from "./_lib.js";
export async function onRequestGet({request,env}){
 const keys=["chat_availability","voice_calls_enabled","video_calls_enabled"];
 const rows=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN (?,?,?)").bind(...keys).all();
 const s=Object.fromEntries((rows.results||[]).map(x=>[x.setting_key,x.setting_value]));
 const storeId=new URL(request.url).searchParams.get("store_id");
 let voiceAllowed=true,videoAllowed=true;
 if(storeId){
  const permission=await env.DB.prepare("SELECT voice_enabled,video_enabled FROM store_call_permissions WHERE store_id=?").bind(storeId).first();
  voiceAllowed=permission?.voice_enabled===1;
  videoAllowed=permission?.video_enabled===1;
 }
 const voice=s.voice_calls_enabled==="1"&&voiceAllowed;
 const video=s.video_calls_enabled==="1"&&videoAllowed;
 return json({chat_available:s.chat_availability!=="unavailable",voice_calls_enabled:voice,video_calls_enabled:video});
}
