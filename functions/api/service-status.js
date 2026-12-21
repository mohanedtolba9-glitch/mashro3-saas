import {json} from "./_lib.js";
export async function onRequestGet({env}){
 const rows=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ('service_status','service_message')").all();
 const settings=Object.fromEntries((rows.results||[]).map(x=>[x.setting_key,x.setting_value]));
 const incidents=await env.DB.prepare("SELECT id,title,status,impact,message,started_at,updated_at FROM service_incidents WHERE status!='resolved' ORDER BY CASE impact WHEN 'critical' THEN 0 WHEN 'major' THEN 1 ELSE 2 END,updated_at DESC LIMIT 10").all().catch(()=>({results:[]}));
 const active=incidents.results||[];
 const derived=active.some(x=>x.impact==="critical")?"maintenance":active.some(x=>x.impact==="major")?"degraded":null;
 return json({status:derived||(["operational","degraded","maintenance"].includes(settings.service_status)?settings.service_status:"operational"),message:String(settings.service_message||""),incidents:active});
}
