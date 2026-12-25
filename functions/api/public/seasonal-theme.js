import {json} from "../_lib.js";
const DEFAULTS={
 seasonal_theme_enabled:"0",
 seasonal_theme:"none",
 seasonal_theme_starts_at:"",
 seasonal_theme_ends_at:"",
 seasonal_offer_enabled:"0",
 seasonal_offer_title:"",
 seasonal_offer_text:""
};
const THEMES=new Set(["christmas","new_year","valentines","ramadan","eid_fitr","eid_adha","mawlid","mothers_day","sham_el_nessim","national_holidays","summer","back_to_school","black_friday"]);
export async function onRequestGet({env}){
 let settings={...DEFAULTS};
 try{
  const keys=Object.keys(DEFAULTS),marks=keys.map(()=>"?").join(",");
  const rows=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ("+marks+")").bind(...keys).all();
  settings={...settings,...Object.fromEntries((rows.results||[]).map(x=>[x.setting_key,x.setting_value]))};
 }catch(error){
  console.error("Seasonal theme settings unavailable",error?.message||error);
 }
 const now=Date.now(),start=settings.seasonal_theme_starts_at?Date.parse(settings.seasonal_theme_starts_at):null,end=settings.seasonal_theme_ends_at?Date.parse(settings.seasonal_theme_ends_at):null;
 const enabled=settings.seasonal_theme_enabled==="1"&&THEMES.has(settings.seasonal_theme);
 const active=enabled&&(start===null||Number.isFinite(start)&&now>=start)&&(end===null||Number.isFinite(end)&&now<end);
 let next=null;
 if(enabled&&Number.isFinite(start)&&start>now)next=new Date(start).toISOString();
 else if(active&&Number.isFinite(end)&&end>now)next=new Date(end).toISOString();
 return new Response(JSON.stringify({settings,active_theme:active?settings.seasonal_theme:"none",next_change_at:next}),{headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
}
