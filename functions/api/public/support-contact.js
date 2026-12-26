import {json,SUPPORT_EMAIL} from "../_lib.js";
import {validEmail} from "../_email.js";

/* The support channels BAYNZO publishes: the support mailbox, and the support
   WhatsApp number the owner keeps in platform settings (the same field the admin
   settings screen edits). WhatsApp is also a merchant's own ordering channel on
   their storefront, but that is a separate store setting; this is the platform's.
   Both values are read from storage so changing them needs no deploy, and an
   unset WhatsApp number simply means the page shows email only. */
export async function onRequestGet({env}){
 const row=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='support_email'").first().catch(()=>null);
 const configured=String(row?.setting_value||"").trim().toLowerCase();
 const email=validEmail(configured)?configured:SUPPORT_EMAIL;
 const whatsappRow=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='support_whatsapp_number'").first().catch(()=>null);
 const whatsapp=String(whatsappRow?.setting_value||"").replace(/[^\d+]/g,"").slice(0,20);
 return json({support_email:email,support_mailto:"mailto:"+email,support_whatsapp:whatsapp});
}
