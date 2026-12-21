import {json} from "./_lib.js";
export async function onRequestGet({env}){
 const rows=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ('service_status','service_message')").all();
 const settings=Object.fromEntries((rows.results||[]).map(x=>[x.setting_key,x.setting_value]));
 return json({status:["operational","degraded","maintenance"].includes(settings.service_status)?settings.service_status:"operational",message:String(settings.service_message||"")});
}
