import {json,SUPPORT_EMAIL} from "../_lib.js";
import {validEmail} from "../_email.js";

/* The one support channel BAYNZO publishes: the support mailbox. WhatsApp is
   the merchant's own ordering channel, never the platform's support desk. */
export async function onRequestGet({env}){
 const row=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='support_email'").first().catch(()=>null);
 const configured=String(row?.setting_value||"").trim().toLowerCase();
 const email=validEmail(configured)?configured:SUPPORT_EMAIL;
 return json({support_email:email,support_mailto:"mailto:"+email});
}
