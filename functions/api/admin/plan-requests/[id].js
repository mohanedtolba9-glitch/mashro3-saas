import {json,fail,body,clean,requireAdmin,auditAdmin,notifyCustomer} from "../../_lib.js";
import {isUpgradePayment} from "../../_plan-pricing.js";
const validPlans=["free","starter","pro","business"];
function addMonths(timestamp,months){const d=new Date(timestamp),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));return d.getTime();}
export async function onRequestPatch({request,env,params}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const d=await body(request);
 if(!d||!["approved","rejected"].includes(d.decision))return fail("Choose approve or reject");
 const row=await env.DB.prepare("SELECT id,store_id,owner_id,requested_plan,billing_cycle,duration_months,status,customer_note FROM plan_change_requests WHERE id=?").bind(params.id).first();
 if(!row)return fail("Plan change request not found",404);
 if(row.status!=="pending")return fail("This request has already been reviewed",409);
 const now=Date.now(),note=clean(d.admin_note,500),isTest=String(row.customer_note||"").startsWith("BAYNZO_TEST:");let paidAmount=null;
 if(d.decision==="approved"){
  if(!validPlans.includes(row.requested_plan))return fail("Invalid requested plan");
  const plan=await env.DB.prepare("SELECT is_active,monthly_price,one_time_price FROM plans WHERE code=?").bind(row.requested_plan).first();
  if(!plan?.is_active&&row.requested_plan!=="free")return fail("This plan is no longer available");
  // A tier priced once is still a paid tier: verify the payment for it too.
  if(Number(plan?.monthly_price||0)>0||Number(plan?.one_time_price||0)>0){
   const paid=await env.DB.prepare("SELECT amount_egp FROM plan_payment_intents WHERE id=? AND store_id=? AND owner_id=? AND requested_plan=? AND status='completed'").bind(row.id,row.store_id,row.owner_id,row.requested_plan).first();
   if(!paid)return fail("Cannot approve a paid plan without a verified matching payment",409);
   paidAmount=Number(paid.amount_egp);
  }
  // A verified payment that equals the one-time difference between the store's plan
  // and the requested plan is an upgrade, not a 30-day subscription: the tier is
  // granted for good and the storefront theme the merchant chose is kept.
  const allPlans=await env.DB.prepare("SELECT code,is_active,monthly_price,one_time_price FROM plans").all();
  const upgrade=paidAmount!==null&&isUpgradePayment({currentPlanCode:row.current_plan,requestedPlanCode:row.requested_plan,paidAmount,plans:allPlans.results||[]});
  const now=Date.now(),cycle=row.billing_cycle==="yearly"?"yearly":"monthly",months=cycle==="yearly"?12:Math.max(1,Math.min(12,Number(row.duration_months||1))),end=upgrade?null:addMonths(now,months),monthlyPrice=upgrade?0:(row.requested_plan==="free"?99:Number(plan?.monthly_price||0)),amount=paidAmount??(cycle==="yearly"?Math.round(monthlyPrice*12*.7):monthlyPrice);
  const upgradeTheme=upgrade?null:(row.requested_plan==="free"?"classic-white":row.requested_plan==="starter"?"urban-dark":row.requested_plan==="pro"?"royal-gold":"obsidian-luxe");
  const updated=await env.DB.prepare("UPDATE stores SET plan=?,monthly_price_egp=?,subscription_cycle=?,subscription_amount_egp=?,theme_id=COALESCE(?,theme_id),subscription_started_at=?,subscription_ends_at=?,status='active' WHERE id=?").bind(row.requested_plan,monthlyPrice,cycle,amount,upgradeTheme,now,end,row.store_id).run();
  if(!updated.meta.changes)return fail("Store not found",404);
 }
 await env.DB.prepare("UPDATE plan_change_requests SET status=?,admin_note=?,decided_at=? WHERE id=? AND status='pending'").bind(d.decision,note,now,row.id).run();
 if(!isTest&&d.decision==="approved"&&(paidAmount!==null||row.requested_plan!=="free")){
  const approvedStore=await env.DB.prepare("SELECT subscription_amount_egp FROM stores WHERE id=?").bind(row.store_id).first();
  await env.DB.prepare("INSERT OR IGNORE INTO subscription_invoices(id,store_id,owner_id,amount_egp,description,status,reference_id) VALUES(?,?,?,?,?,'paid',?)").bind(crypto.randomUUID(),row.store_id,row.owner_id,Number(paidAmount??approvedStore?.subscription_amount_egp??0),`تغيير الباقة إلى ${row.requested_plan} · ${row.billing_cycle||"monthly"}`,"plan:"+row.id).run();
 }
 if(d.decision==="rejected")await env.DB.prepare("UPDATE coupon_redemptions SET status='released' WHERE reference_type='plan' AND reference_id=? AND status IN ('reserved','redeemed')").bind(row.id).run();
 if(!isTest)await notifyCustomer(env,row.owner_id,row.store_id,"plan_change",d.decision==="approved"?"تم تحديث باقتك":"طلب تغيير الباقة مرفوض",d.decision==="approved"?"تم تفعيل الباقة الجديدة: "+row.requested_plan:"لم نتمكن من قبول طلب تغيير الباقة. راجع الإدارة لمعرفة التفاصيل.",row.id);
 await auditAdmin(env,actor,"plan_change_"+d.decision,"plan_request",row.id,{store_id:row.store_id,requested_plan:row.requested_plan});
 return json({ok:true,status:d.decision,billing_cycle:row.billing_cycle||"monthly",duration_months:Number(row.duration_months||1)});
}
