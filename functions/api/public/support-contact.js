import {json} from "../../_lib.js";
export async function onRequestGet({env}){
 const row=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='support_whatsapp_number'").first().catch(()=>null);
 let digits=String(row?.setting_value||"").replace(/\D/g,"");\n if(digits.startsWith("01"))digits="2"+digits;
 return json({whatsapp_url:digits?"https://wa.me/"+digits:null});
}