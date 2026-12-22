import {json} from "../_lib.js";
const DEFAULTS={
 seasonal_theme_enabled:"1",
 seasonal_theme:"christmas",
 seasonal_offer_enabled:"1",
 seasonal_offer_title:"عروض BAYNZO للكريسماس",
 seasonal_offer_text:"خمسة أيام من العروض والمفاجآت — ابدأ متجرك واستفد من الشهر المجاني."
};
export async function onRequestGet({env}){
 try{
  const keys=Object.keys(DEFAULTS),marks=keys.map(()=>"?").join(",");
  const rows=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ("+marks+")").bind(...keys).all();
  return json({settings:{...DEFAULTS,...Object.fromEntries((rows.results||[]).map(x=>[x.setting_key,x.setting_value]))}});
 }catch(error){
  console.error("Seasonal theme settings unavailable",error?.message||error);
  return json({settings:DEFAULTS});
 }
}
