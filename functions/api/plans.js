import {json} from "./_lib.js";
import {FEATURE_GROUPS,PLAN_COPY,PLAN_ORDER,publicFeatures} from "./_plan-catalog.js";
export async function onRequestGet({env}) {
 let r;
 try{r=await env.DB.prepare("SELECT code,name,monthly_price,one_time_price,description,is_active,sort_order,products_limit,monthly_orders_limit,inventory_level,analytics_level,customization_level,priority_support,theme_count FROM plans WHERE is_active=1 ORDER BY sort_order ASC").all();}
 catch{r=await env.DB.prepare("SELECT code,name,monthly_price,description,is_active,sort_order,products_limit,monthly_orders_limit,inventory_level,analytics_level,customization_level,priority_support FROM plans WHERE is_active=1 ORDER BY sort_order ASC").all();r.results=(r.results||[]).map(p=>({...p,theme_count:({free:3,starter:5,pro:7,business:10}[p.code]||3),one_time_price:({free:0,starter:1499,pro:2999,business:4999}[p.code]??0)}));}
 let discounts={discount_monthly_percent:0,discount_yearly_percent:30};
 try{const x=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ('discount_monthly_percent','discount_yearly_percent')").all();for(const row of x.results||[])discounts[row.setting_key]=Number(row.setting_value);}catch{}
 return json({plans:r.results||[],discounts,features:publicFeatures(),groups:FEATURE_GROUPS,plan_copy:PLAN_COPY,plan_order:PLAN_ORDER});
}
