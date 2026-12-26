import {json,fail,body,requireAdmin,auditAdmin,SUPPORT_EMAIL} from "../_lib.js";
import {DEFAULT_FREE_TIER_CAP,freeTierStatus} from "../_free-tier.js";
import {seasonalThemeCatalog} from "../_seasonal-catalog.js";
import {validateSeasonalSchedule} from "../_seasonal-schedule.js";
const PAYMENT_KEYS=["payment_wallet_number","payment_instapay_username","payment_telda_username","support_email","payment_wallet_enabled","payment_instapay_enabled","payment_telda_enabled"];
const CALL_KEYS=["call_mode","chat_availability","voice_calls_enabled","video_calls_enabled"];
const SERVICE_KEYS=["service_status","service_message"];
const SEASONAL_KEYS=["seasonal_theme_enabled","seasonal_theme","seasonal_theme_starts_at","seasonal_theme_ends_at","seasonal_offer_enabled","seasonal_offer_title","seasonal_offer_text"];
const FREE_KEYS=["free_tier_cap"];
const SEASONAL_THEMES=new Set(seasonalThemeCatalog.themes.map(theme=>theme.id));
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 let settings={payment_wallet_number:"01013424033",payment_instapay_username:"mohanedtareq1926@intapay",payment_telda_username:"@mohaned192619",support_email:SUPPORT_EMAIL,payment_wallet_enabled:"1",payment_instapay_enabled:"1",payment_telda_enabled:"1",call_mode:"off",chat_availability:"available",voice_calls_enabled:"0",video_calls_enabled:"0",service_status:"operational",service_message:"",seasonal_theme_enabled:"0",seasonal_theme:"none",seasonal_theme_starts_at:"",seasonal_theme_ends_at:"",seasonal_offer_enabled:"0",seasonal_offer_title:"",seasonal_offer_text:"",free_tier_cap:String(DEFAULT_FREE_TIER_CAP)};
 try{const keys=[...PAYMENT_KEYS,...CALL_KEYS,...SERVICE_KEYS,...SEASONAL_KEYS,...FREE_KEYS],marks=keys.map(()=>"?").join(",");const rows=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ("+marks+")").bind(...keys).all();settings={...settings,...Object.fromEntries((rows.results||[]).map(x=>[x.setting_key,x.setting_value]))};}catch{}
 /* The free-tier card reads the live count too, so the console can show used and
  * remaining against the cap the owner just set without a second request. */
 const free=await freeTierStatus(env);
 return json({settings:{...settings,free_tier_cap:String(free.cap)},free_tier:{cap:free.cap,used:free.count,remaining:free.remaining,open:free.open},seasonal_theme_catalog:seasonalThemeCatalog});
}
export async function onRequestPatch({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const d=await body(request);if(!d)return fail("Invalid settings payload");
 const statements=[];
 const hasPayment=PAYMENT_KEYS.some(k=>Object.prototype.hasOwnProperty.call(d,k));
 if(hasPayment){
  const wallet=String(d.payment_wallet_number??"").trim(),insta=String(d.payment_instapay_username??"").trim(),telda=String(d.payment_telda_username??"").trim(),supportEmail=String(d.support_email??SUPPORT_EMAIL).trim().toLowerCase();
  if(!/^01[0125][0-9]{8}$/.test(wallet))return fail("Enter a valid 11-digit Egyptian mobile wallet number");
  if(insta.length<5||insta.length>100||/\s/.test(insta))return fail("Enter a valid InstaPay address");
  if(telda.length<3||telda.length>100||/\s/.test(telda))return fail("Enter a valid Telda username");
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(supportEmail))return fail("اكتب بريد خدمة عملاء صحيح.");
  const values=[["payment_wallet_number",wallet],["payment_instapay_username",insta],["payment_telda_username",telda],["support_email",supportEmail],["payment_wallet_enabled",d.payment_wallet_enabled===false||d.payment_wallet_enabled===0?"0":"1"],["payment_instapay_enabled",d.payment_instapay_enabled===false||d.payment_instapay_enabled===0?"0":"1"],["payment_telda_enabled",d.payment_telda_enabled===false||d.payment_telda_enabled===0?"0":"1"]];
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
   if(!SEASONAL_THEMES.has(theme))return fail("Invalid seasonal theme");
   const schedule=validateSeasonalSchedule({
    startValue:merged.seasonal_theme_starts_at,
    endValue:merged.seasonal_theme_ends_at,
    currentStartValue:current.seasonal_theme_starts_at,
    currentEndValue:current.seasonal_theme_ends_at,
    enabled,
    theme,
   });
   if(!schedule.ok)return fail(schedule.error);
   statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES('seasonal_theme',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(theme));
   for(const [key,value] of [["seasonal_theme_enabled",enabled?"1":"0"],["seasonal_theme_starts_at",schedule.startValue],["seasonal_theme_ends_at",schedule.endValue]]){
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
 if(Object.prototype.hasOwnProperty.call(d,"free_tier_cap")){
  /* The free plan's seat cap. The signup gate reads this exact setting, so a save
   * here is what closes or reopens the free tier for new merchants. A whole number
   * from 0 (closed) to 1000, never a negative or a fraction. */
  const raw=String(d.free_tier_cap??"").trim();
  const cap=Number(raw);
  if(!/^\d{1,4}$/.test(raw)||!Number.isInteger(cap)||cap<0||cap>1000)return fail("اكتب عدد أماكن صحيح للباقة المجانية، من 0 لـ 1000.",400);
  statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES('free_tier_cap',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(String(cap)));
 }
 if(!statements.length)return fail("No supported settings provided");
 await env.DB.batch(statements);
 await auditAdmin(env,actor,"platform_settings_updated","settings","platform",{keys:Object.keys(d)});
 return json({ok:true});
}
