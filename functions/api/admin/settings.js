import {json,fail,body,requireAdmin,auditAdmin} from "../_lib.js";
const PAYMENT_KEYS=["payment_wallet_number","payment_instapay_username","payment_telda_username","support_whatsapp_number","payment_wallet_enabled","payment_instapay_enabled","payment_telda_enabled"];
const CALL_KEYS=["call_mode","chat_availability","voice_calls_enabled","video_calls_enabled"];
const SERVICE_KEYS=["service_status","service_message"];
const SEASONAL_KEYS=["seasonal_theme_enabled","seasonal_theme","seasonal_theme_starts_at","seasonal_theme_ends_at","seasonal_offer_enabled","seasonal_offer_title","seasonal_offer_text"];
const SEASONAL_THEMES=["none","christmas","new_year","valentines","ramadan","eid_fitr","eid_adha","mawlid","mothers_day","sham_el_nessim","national_holidays","summer","back_to_school","black_friday"];
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 let settings={payment_wallet_number:"01013424033",payment_instapay_username:"mohanedtareq1926@intapay",payment_telda_username:"@mohaned192619",support_whatsapp_number:"",payment_wallet_enabled:"1",payment_instapay_enabled:"1",payment_telda_enabled:"1",call_mode:"off",chat_availability:"available",voice_calls_enabled:"0",video_calls_enabled:"0",service_status:"operational",service_message:"",seasonal_theme_enabled:"0",seasonal_theme:"none",seasonal_theme_starts_at:"",seasonal_theme_ends_at:"",seasonal_offer_enabled:"0",seasonal_offer_title:"",seasonal_offer_text:""};
 try{const keys=[...PAYMENT_KEYS,...CALL_KEYS,...SERVICE_KEYS,...SEASONAL_KEYS],marks=keys.map(()=>"?").join(",");const rows=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ("+marks+")").bind(...keys).all();settings={...settings,...Object.fromEntries((rows.results||[]).map(x=>[x.setting_key,x.setting_value]))};}catch{}
 return json({settings});
}
export async function onRequestPatch({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const d=await body(request);if(!d)return fail("Invalid settings payload");
 const statements=[];
 const hasPayment=PAYMENT_KEYS.some(k=>Object.prototype.hasOwnProperty.call(d,k));
 if(hasPayment){
  const wallet=String(d.payment_wallet_number??"").trim(),insta=String(d.payment_instapay_username??"").trim(),telda=String(d.payment_telda_username??"").trim(),whatsapp=String(d.support_whatsapp_number??"").replace(/[^0-9]/g,"");
  if(!/^01[0125][0-9]{8}$/.test(wallet))return fail("Enter a valid 11-digit Egyptian mobile wallet number");
  if(insta.length<5||insta.length>100||/\s/.test(insta))return fail("Enter a valid InstaPay address");
  if(telda.length<3||telda.length>100||/\s/.test(telda))return fail("Enter a valid Telda username");
  if(whatsapp&&!/^(01[0125][0-9]{8}|201[0125][0-9]{8})$/.test(whatsapp))return fail("Enter a valid Egyptian WhatsApp number with or without country code");
  const values=[["payment_wallet_number",wallet],["payment_instapay_username",insta],["payment_telda_username",telda],["support_whatsapp_number",whatsapp],["payment_wallet_enabled",d.payment_wallet_enabled===false||d.payment_wallet_enabled===0?"0":"1"],["payment_instapay_enabled",d.payment_instapay_enabled===false||d.payment_instapay_enabled===0?"0":"1"],["payment_telda_enabled",d.payment_telda_enabled===false||d.payment_telda_enabled===0?"0":"1"]];
  for(const [k,v] of values)statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES(?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(k,String(v)));
 }
 if(Object.prototype.hasOwnProperty.call(d,"call_mode")){
  const mode=String(d.call_mode);
  if(!["off","audio","audio_video"].includes(mode))return fail("Invalid call mode");
  statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES('call_mode',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(mode));
 }
 if(Object.prototype.hasOwnProperty.call(d,"chat_availability")){
  const availability=String(d.chat_availability);if(!["available","unavailable"].includes(availability))return fail("Invalid chat availability");
  statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES('chat_availability',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(availability));
 }
 for(const key of ["voice_calls_enabled","video_calls_enabled"]){
  if(Object.prototype.hasOwnProperty.call(d,key))statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES(?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(key,d[key]===true||d[key]===1||d[key]==="1"?"1":"0"));
 }
 if(Object.prototype.hasOwnProperty.call(d,"service_status")){
  const status=String(d.service_status);
  if(!["operational","degraded","maintenance"].includes(status))return fail("Invalid service status");
  statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES('service_status',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(status));
 }
 if(Object.prototype.hasOwnProperty.call(d,"service_message")){
  const message=String(d.service_message||"").trim().slice(0,240);
  statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES('service_message',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(message));
 }
 if(SEASONAL_KEYS.some(k=>Object.prototype.hasOwnProperty.call(d,k))){
  const themeKeys=["seasonal_theme_enabled","seasonal_theme","seasonal_theme_starts_at","seasonal_theme_ends_at"];
  const hasThemeSettings=themeKeys.some(k=>Object.prototype.hasOwnProperty.call(d,k));
  if(hasThemeSettings){
   const currentRows=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ('seasonal_theme_enabled','seasonal_theme','seasonal_theme_starts_at','seasonal_theme_ends_at')").all();
   const current=Object.fromEntries((currentRows.results||[]).map(x=>[x.setting_key,x.setting_value]));
   const merged={...current,...d};
   const theme=String(merged.seasonal_theme||"none");
   const enabled=merged.seasonal_theme_enabled===true||merged.seasonal_theme_enabled===1||merged.seasonal_theme_enabled==="1";
   if(!SEASONAL_THEMES.includes(theme))return fail("Invalid seasonal theme");
   const parseSchedule=(key)=>{
    const value=String(merged[key]??"").trim();
    if(!value)return {value:"",time:null};
    if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value))return null;
    const time=Date.parse(value);
    return Number.isFinite(time)?{value:new Date(time).toISOString(),time}:null;
   };
   const start=parseSchedule("seasonal_theme_starts_at"),end=parseSchedule("seasonal_theme_ends_at");
   if(!start||!end)return fail("Schedule dates must use RFC3339 with an explicit timezone, for example 2027-01-07T00:00:00+02:00");
   const now=Date.now(),effectiveStart=start.time??now;
   if(start.time!==null&&start.time<=now)return fail("Scheduled start must be in the future; leave it blank to publish now");
   if(end.time!==null&&end.time<=effectiveStart)return fail("The end date must be later than the start date");
   if(enabled&&theme!=="none"&&end.time!==null&&end.time<=now)return fail("The end date must be in the future");
   statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES('seasonal_theme',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(theme));
   for(const [key,value] of [["seasonal_theme_enabled",enabled?"1":"0"],["seasonal_theme_starts_at",start.value],["seasonal_theme_ends_at",end.value]]){
    statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES(?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(key,value));
   }
  }
  if(Object.prototype.hasOwnProperty.call(d,"seasonal_offer_enabled"))statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES(?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind("seasonal_offer_enabled",d.seasonal_offer_enabled===true||d.seasonal_offer_enabled===1||d.seasonal_offer_enabled==="1"?"1":"0"));
  for(const [key,max] of [["seasonal_offer_title",100],["seasonal_offer_text",240]]){
   if(Object.prototype.hasOwnProperty.call(d,key)){
    const value=String(d[key]||"").trim().slice(0,max);
    statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES(?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(key,value));
   }
  }
 }
 if(!statements.length)return fail("No supported settings provided");
 await env.DB.batch(statements);
 await auditAdmin(env,actor,"platform_settings_updated","settings","platform",{keys:Object.keys(d)});
 return json({ok:true});
}
