import {json,fail,body,requireAdmin,auditAdmin} from "../_lib.js";
const RULES={
 automation_welcome_notification:"ترحيب العميل الجديد",
 automation_expiry_reminders:"تذكير قرب انتهاء الاشتراك",
 automation_support_reply_notifications:"إشعار رد خدمة العملاء",
 automation_renewal_notifications:"إشعارات التجديد وتغيير الباقة",
 automation_order_status_notifications:"إشعارات تحديث حالة الطلب والدفع",
 automation_low_stock_alerts:"تنبيهات انخفاض المخزون",
 automation_sla_alerts:"تنبيهات تجاوز وقت الرد",
 automation_customer_engagement:"تذكيرات تنشيط المتجر والعملاء",
 automation_referral_rewards:"إشعارات مكافآت الإحالة"
};
export async function onRequestGet({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const keys=Object.keys(RULES),rows=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ("+keys.map(()=>"?").join(",")+")").bind(...keys).all();
 const saved=Object.fromEntries((rows.results||[]).map(x=>[x.setting_key,x.setting_value]));
 const events=await env.DB.prepare("SELECT id,rule_key,entity_type,entity_id,status,details_json,created_at FROM automation_events ORDER BY created_at DESC LIMIT 100").all().catch(()=>({results:[]}));
 return json({rules:keys.map(key=>({key,rule_key:key,label:RULES[key],enabled:saved[key]===undefined?true:saved[key]==="1"})),events:events.results||[]});
}
export async function onRequestPatch({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const d=await body(request);if(!d)return fail("Invalid automation rules");
 /* Two callers, two shapes: the console app flips one rule at a time
    ({rule_key, enabled}), the browser console saves the whole list ({rules:[...]}).
    Accepting only the list made every single-rule toggle a 400. */
 const list=Array.isArray(d.rules)
  ?d.rules
  :(d.rule_key!==undefined?[{key:d.rule_key,enabled:d.enabled===true||d.enabled===1||d.enabled==="1"}]:null);
 if(!list||!list.length||list.length>Object.keys(RULES).length)return fail("Invalid automation rules");
 const statements=[];
 for(const item of list){const key=String(item?.key||"");if(!Object.hasOwn(RULES,key)||typeof item.enabled!=="boolean")return fail("Invalid automation rule");statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES(?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(key,item.enabled?"1":"0"))}
 if(!statements.length)return fail("No automation rules supplied");
 await env.DB.batch(statements);await auditAdmin(env,actor,"automation_rules_updated","settings","automation",{rules:list});
 return json({ok:true});
}
