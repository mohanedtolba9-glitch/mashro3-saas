import {json,fail,body,requireAdmin} from "../_lib.js";
const KEYS=["payment_wallet_number","payment_instapay_username","payment_telda_username","support_whatsapp_number"];
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 let settings={payment_wallet_number:"01013424033",payment_instapay_username:"mohanedtareq1926@intapay",payment_telda_username:"@mohaned192619",support_whatsapp_number:""};
 try{const rows=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN (?,?,?,?)").bind(...KEYS).all();settings={...settings,...Object.fromEntries((rows.results||[]).map(x=>[x.setting_key,x.setting_value]))};}catch{}
 return json({settings});
}
export async function onRequestPatch({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const d=await body(request);if(!d)return fail("Invalid settings payload");
 const wallet=String(d.payment_wallet_number??"").trim(),insta=String(d.payment_instapay_username??"").trim(),telda=String(d.payment_telda_username??"").trim(),whatsapp=String(d.support_whatsapp_number??"").replace(/[^0-9]/g,"");
 if(!/^01[0125][0-9]{8}$/.test(wallet))return fail("Enter a valid 11-digit Egyptian mobile wallet number");
 if(insta.length<5||insta.length>100||/\s/.test(insta))return fail("Enter a valid InstaPay address");
 if(telda.length<3||telda.length>100||/\s/.test(telda))return fail("Enter a valid Telda username");
 if(whatsapp&&! /^(01[0125][0-9]{8}|201[0125][0-9]{8})$/.test(whatsapp))return fail("Enter a valid Egyptian WhatsApp number with or without country code");
 await env.DB.batch([
  env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES('payment_wallet_number',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(wallet),
  env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES('payment_instapay_username',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(insta),
  env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES('payment_telda_username',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(telda),
  env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES('support_whatsapp_number',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(whatsapp)
 ]);
 return json({ok:true});
}