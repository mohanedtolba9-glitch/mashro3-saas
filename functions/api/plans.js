import {json,fail} from "./_lib.js";
import {FEATURE_GROUPS,PLAN_COPY,PLAN_ORDER,publicFeatures} from "./_plan-catalog.js";
import {ONE_TIME_PRICING_MIGRATION,isMissingOneTimePriceColumn} from "./_plan-pricing.js";
/* one_time_price is the only price this endpoint may quote, and it comes from the
 * plans table that migrations/0041_one_time_plans.sql fills in. If the column is
 * missing the migration has not run on this database: a fallback number here would
 * quote the merchant one price while the payment path charges another, so the
 * request fails loudly instead of answering with a different price. */
const PLAN_COLUMNS="code,name,monthly_price,one_time_price,description,is_active,sort_order,products_limit,monthly_orders_limit,inventory_level,analytics_level,customization_level,priority_support,theme_count";
export async function onRequestGet({env}) {
 let r;
 try{r=await env.DB.prepare(`SELECT ${PLAN_COLUMNS} FROM plans WHERE is_active=1 ORDER BY sort_order ASC`).all();}
 catch(error){
  if(!isMissingOneTimePriceColumn(error))throw error;
  console.error(`GET /api/plans: the plans table has no one_time_price column, so no price can be quoted safely. Apply ${ONE_TIME_PRICING_MIGRATION} to this database.`);
  return fail(`الأسعار غير متاحة دلوقتي: قاعدة البيانات مش متطبّق عليها أسعار الدفع مرة واحدة (${ONE_TIME_PRICING_MIGRATION}).`,503);
 }
 let discounts={discount_monthly_percent:0,discount_yearly_percent:30};
 try{const x=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ('discount_monthly_percent','discount_yearly_percent')").all();for(const row of x.results||[])discounts[row.setting_key]=Number(row.setting_value);}catch{}
 return json({plans:r.results||[],discounts,features:publicFeatures(),groups:FEATURE_GROUPS,plan_copy:PLAN_COPY,plan_order:PLAN_ORDER});
}
