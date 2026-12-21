import {json,fail,body,requireAdmin,auditAdmin} from "../_lib.js";
const KEYS=["automation_welcome_notification","automation_expiry_reminders","automation_support_reply_notifications","automation_renewal_notifications"];
const LABELS={
 automation_welcome_notification:"إشعار ترحيبي عند إنشاء حساب جديد",
 automation_expiry_reminders:"تنبيهات قرب انتهاء الاشتراك",
 automation_support_reply_notifications:"إشعار العميل عند رد الدعم",
 automation_renewal_notifications:"إشعار حالة طلب التجديد"
};
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const rows=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN (?,?,?,?)").bind(...KEYS).all();
 const saved=Object.fromEntries((rows.results||[]).map(x=>[x.setting_key,x.setting_value]));
 return json({rules:KEYS.map(key=>({key,label:LABELS[key],enabled:saved[key]===undefined?true:saved[key]==="1"}))});
}
export async function onRequestPatch({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const d=await body(request);if(!d||!Array.isArray(d.rules)||d.rules.length>KEYS.length)return fail("Invalid automation rules");
 const statements=[];
 for(const item of d.rules){
  const key=String(item?.key||"");if(!KEYS.includes(key)||typeof item.enabled!=="boolean")return fail("Invalid automation rule");
  statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES(?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(key,item.enabled?"1":"0"));
 }
 if(!statements.length)return fail("No automation rules supplied");
 await env.DB.batch(statements);
 await auditAdmin(env,actor,"automation_rules_updated","settings","automation",{rules:d.rules});
 return json({ok:true});
}
