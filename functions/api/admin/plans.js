import {json,fail,body,clean,requireAdmin} from "../_lib.js";
import {freeTierStatus} from "../_free-tier.js";
import {ONE_TIME_PRICING_MIGRATION,isMissingOneTimePriceColumn} from "../_plan-pricing.js";
const allowed=new Set(["free","starter","pro","business"]);
const settingKeys=["discount_monthly_percent","discount_yearly_percent"];
// A single edit here used to be able to stop order intake for every store on a plan: a monthly order
// limit of 1 was accepted. The API now refuses anything below this floor; -1 still means unlimited.
export const MIN_MONTHLY_ORDERS_LIMIT=10;
async function getDiscounts(env){
 const defaults={discount_monthly_percent:0,discount_yearly_percent:30};
 try{
  const r=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN (?,?)").bind(...settingKeys).all();
  for(const row of r.results||[])defaults[row.setting_key]=Number(row.setting_value);
 }catch{}
 return defaults;
}
const PLAN_COLUMNS="code,name,monthly_price,one_time_price,description,is_active,sort_order,products_limit,monthly_orders_limit,inventory_level,analytics_level,customization_level,priority_support,theme_count";
/* one_time_price is the price the merchant is charged, so it may only ever come
 * from the plans table. When the column is missing the one-time migration has not
 * been applied, and a fallback number here would show the administrator one price
 * while the payment path charges another: fail loudly instead of answering. */
async function readPlans(env){
 const r=await env.DB.prepare(`SELECT ${PLAN_COLUMNS} FROM plans ORDER BY sort_order ASC`).all();
 return r.results||[];
}
function priceColumnMissing(error){
 if(!isMissingOneTimePriceColumn(error))return null;
 console.error(`admin plans: the plans table has no one_time_price column, so no price can be quoted safely. Apply ${ONE_TIME_PRICING_MIGRATION} to this database.`);
 return fail(`الأسعار غير متاحة دلوقتي: قاعدة البيانات مش متطبّق عليها أسعار الدفع مرة واحدة (${ONE_TIME_PRICING_MIGRATION}).`,503);
}
// How many stores sit on each plan and how many orders those stores took this month, using the same
// month window the storefront quota check uses.
async function getPlanUsage(env){
 try{
  const r=await env.DB.prepare("SELECT p.code,COALESCE(u.stores,0) stores,COALESCE(u.orders_this_month,0) orders_this_month FROM plans p LEFT JOIN (SELECT s.plan code,COUNT(DISTINCT s.id) stores,COUNT(o.id) orders_this_month FROM stores s LEFT JOIN orders o ON o.store_id=s.id AND o.created_at>=date('now','start of month') GROUP BY s.plan) u ON u.code=p.code").all();
  return (r.results||[]).map(x=>({code:x.code,stores:Number(x.stores||0),orders_this_month:Number(x.orders_this_month||0)}));
 }catch{return []}
}
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 let plans;
 try{plans=await readPlans(env);}catch(error){const unavailable=priceColumnMissing(error);if(unavailable)return unavailable;throw error;}
 return json({plans,discounts:await getDiscounts(env),usage:await getPlanUsage(env),free_tier:await freeTierStatus(env)});
}
export async function onRequestPatch({request,env}) {
 if(!await requireAdmin(request,env)) return fail("Administrator sign-in required",401);
 const data=await body(request); if(!data||!Array.isArray(data.plans)) return fail("Invalid plans payload");
 if(data.plans.length!==4||new Set(data.plans.map(x=>x.code)).size!==4||data.plans.some(x=>!allowed.has(x.code))) return fail("All four plan records are required");
 const existingRows=await env.DB.prepare("SELECT code,monthly_price,products_limit,monthly_orders_limit,inventory_level,analytics_level,customization_level,priority_support,theme_count,sort_order,is_active FROM plans").all();
 let currentPlans;
 try{currentPlans=await readPlans(env);}catch(error){const unavailable=priceColumnMissing(error);if(unavailable)return unavailable;throw error;}
 const oneTimeByCode=new Map(currentPlans.map(p=>[p.code,Number(p.one_time_price||0)]));
 const existingByCode=new Map((existingRows.results||[]).map(x=>[x.code,x]));
 const statements=[],limitChanges=[];
 for(const p of data.plans){
  const old=existingByCode.get(p.code)||{};
  const price=Number(p.monthly_price),name=clean(p.name,32),description=clean(p.description,180);
  const oneTime=Number(p.one_time_price??oneTimeByCode.get(p.code)??0);
  const products=Number(p.products_limit??old.products_limit),orders=Number(p.monthly_orders_limit??old.monthly_orders_limit),themes=Number(p.theme_count??old.theme_count),priority=Number(p.priority_support??old.priority_support),sortOrder=Number(p.sort_order??old.sort_order);
  if(!Number.isSafeInteger(price)||price<0||price>10000000||name.length<2||!description) return fail("Check plan names, descriptions and prices");
  if(!Number.isSafeInteger(oneTime)||oneTime<0||oneTime>10000000) return fail("Check the one-time prices");
  if(p.code==="free"&&(price!==0||oneTime!==0||p.is_active===false)) return fail("The free plan must remain active and cost nothing");
  if(!Number.isSafeInteger(products)||products===0||products< -1||products>1000000||!Number.isSafeInteger(orders)||orders< -1||orders>10000000) return fail("Check plan product and order limits");
  if(orders>=0&&orders<MIN_MONTHLY_ORDERS_LIMIT) return fail(`The monthly order limit must be at least ${MIN_MONTHLY_ORDERS_LIMIT} orders, or -1 for unlimited`);
  const previousOrders=Number(old.monthly_orders_limit);
  if(orders>=0&&(previousOrders<0||orders<previousOrders))limitChanges.push({code:p.code,from:previousOrders,to:orders});
  if(!Number.isSafeInteger(themes)||themes<3||themes>10||!Number.isSafeInteger(priority)||priority<0||priority>2||!Number.isSafeInteger(sortOrder)||sortOrder<0||sortOrder>99) return fail("Check theme count, support level and display order");
  const inventory=p.inventory_level??old.inventory_level,analytics=p.analytics_level??old.analytics_level,customization=p.customization_level??old.customization_level,isActive=p.is_active===undefined?old.is_active===1:!!p.is_active;
  if(!["basic","advanced"].includes(inventory)||!["basic","advanced"].includes(analytics)||!["limited","enhanced","full"].includes(customization)) return fail("Choose valid feature levels");
  statements.push(env.DB.prepare("UPDATE plans SET name=?,monthly_price=?,one_time_price=?,description=?,is_active=?,products_limit=?,monthly_orders_limit=?,inventory_level=?,analytics_level=?,customization_level=?,priority_support=?,theme_count=?,sort_order=?,updated_at=CURRENT_TIMESTAMP WHERE code=?").bind(name,price,oneTime,description,isActive?1:0,products,orders,inventory,analytics,customization,priority,themes,sortOrder,p.code));
 }
 // Lowering a limit cuts off stores that are already selling, so the caller has to see the impact first.
 if(limitChanges.length){
  const usage=new Map((await getPlanUsage(env)).map(u=>[u.code,u]));
  const impact=limitChanges.map(c=>{const u=usage.get(c.code)||{};return {code:c.code,from:c.from,to:c.to,stores:Number(u.stores||0),orders_this_month:Number(u.orders_this_month||0)}});
  if(data.confirm_impact!==true)return json({error:"Lowering the monthly order limit affects live stores. Review the impact and confirm before saving.",requires_confirmation:true,impact},409);
 }
 const discounts={...(await getDiscounts(env)),...(data.discounts||{})};
 for(const key of settingKeys){
  const value=Number(discounts[key]);
  if(!Number.isInteger(value)||value<0||value>100)return fail("Discount percentages must be whole numbers from 0 to 100");
  statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES(?,?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(key,String(value)));
 }
 if(data.free_tier_cap!==undefined){
  const cap=Number(data.free_tier_cap);
  if(!Number.isInteger(cap)||cap<0||cap>100000)return fail("Free tier places must be a whole number from 0 to 100000");
  statements.push(env.DB.prepare("INSERT INTO platform_settings(setting_key,setting_value) VALUES('free_tier_cap',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=CURRENT_TIMESTAMP").bind(String(cap)));
 }
 await env.DB.batch(statements);
 return json({ok:true,plans:await readPlans(env),discounts:await getDiscounts(env),usage:await getPlanUsage(env),free_tier:await freeTierStatus(env)});
}
