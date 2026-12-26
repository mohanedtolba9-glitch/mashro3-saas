import {json,fail,body,clean,requireAdmin,auditAdmin,notifyCustomer} from "../../_lib.js";
import {isUpgradePayment} from "../../_plan-pricing.js";
import {grantPlan} from "../../_plan-payments.js";
const validPlans=["free","starter","pro","business"];
export async function onRequestPatch({request,env,params}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const d=await body(request);
 if(!d||!["approved","rejected"].includes(d.decision))return fail("Choose approve or reject");
 const row=await env.DB.prepare("SELECT id,store_id,owner_id,current_plan,requested_plan,billing_cycle,duration_months,status,customer_note FROM plan_change_requests WHERE id=?").bind(params.id).first();
 if(!row)return fail("Plan change request not found",404);
 if(row.status!=="pending")return fail("This request has already been reviewed",409);
 const now=Date.now(),note=clean(d.admin_note,500),isTest=String(row.customer_note||"").startsWith("BAYNZO_TEST:");let paidAmount=null;
 if(d.decision==="approved"){
  if(!validPlans.includes(row.requested_plan))return fail("Invalid requested plan");
  const plan=await env.DB.prepare("SELECT is_active,monthly_price,one_time_price FROM plans WHERE code=?").bind(row.requested_plan).first();
  if(!plan?.is_active&&row.requested_plan!=="free")return fail("This plan is no longer available");
  // A tier priced once is still a paid tier: verify the payment for it too.
  if(Number(plan?.monthly_price||0)>0||Number(plan?.one_time_price||0)>0){
   const paid=await env.DB.prepare("SELECT amount_egp FROM plan_payment_intents WHERE id=? AND store_id=? AND owner_id=? AND requested_plan=? AND stage='approved'").bind(row.id,row.store_id,row.owner_id,row.requested_plan).first();
   if(!paid)return fail("Cannot approve a paid plan without a verified matching payment",409);
   paidAmount=Number(paid.amount_egp);
  }
  /* A verified payment that equals the one-time difference between the store's plan
   * and the requested plan is an upgrade, not a 30-day subscription: the tier is
   * granted for good. grantPlan() applies that, the same way the payment intent
   * approval and the Telegram buttons do. */
  const allPlans=await env.DB.prepare("SELECT code,is_active,monthly_price,one_time_price FROM plans").all();
  const upgrade=paidAmount!==null&&isUpgradePayment({currentPlanCode:row.current_plan,requestedPlanCode:row.requested_plan,paidAmount,plans:allPlans.results||[]});
  const granted=await grantPlan(env,{
   storeId:row.store_id,ownerId:row.owner_id,currentPlan:row.current_plan,requestedPlan:row.requested_plan,
   billingCycle:row.billing_cycle,durationMonths:row.duration_months,paidAmountEgp:paidAmount,
   grantKind:upgrade?"one_time":"subscription",actor:actor.email,note,requestId:row.id,now,
   silent:isTest,skipInvoice:isTest
  });
  if(!granted.ok)return fail("Store not found",404);
 }
 await env.DB.prepare("UPDATE plan_change_requests SET status=?,admin_note=?,decided_at=? WHERE id=? AND status='pending'").bind(d.decision,note,now,row.id).run();
 if(d.decision==="rejected"){
  await env.DB.prepare("UPDATE coupon_redemptions SET status='released' WHERE reference_type='plan' AND reference_id=? AND status IN ('reserved','redeemed')").bind(row.id).run();
  if(!isTest)await notifyCustomer(env,row.owner_id,row.store_id,"plan_change","طلب تغيير الباقة مرفوض",note?"سبب الرفض: "+note:"لم نتمكن من قبول طلب تغيير الباقة. راجع الإدارة لمعرفة التفاصيل.",row.id);
 }
 await auditAdmin(env,actor,"plan_change_"+d.decision,"plan_request",row.id,{store_id:row.store_id,requested_plan:row.requested_plan});
 return json({ok:true,status:d.decision,billing_cycle:row.billing_cycle||"monthly",duration_months:Number(row.duration_months||1)});
}
