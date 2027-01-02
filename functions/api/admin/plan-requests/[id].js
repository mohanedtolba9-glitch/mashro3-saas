import {json,fail,body,clean,requireAdmin,auditAdmin,notifyCustomer} from "../../_lib.js";
import {isUpgradePayment} from "../../_plan-pricing.js";
import {grantPlan} from "../../_plan-payments.js";
import {applyDowngrade, isDowngrade} from "../../_plan-downgrade.js";
const validPlans=["free","starter","pro","business"];
export async function onRequestPatch({request,env,params}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const d=await body(request);
 if(!d||!["approved","rejected"].includes(d.decision))return fail("اختار موافقة أو رفض.");
 const row=await env.DB.prepare("SELECT id,store_id,owner_id,current_plan,requested_plan,billing_cycle,duration_months,status,customer_note FROM plan_change_requests WHERE id=?").bind(params.id).first();
 if(!row)return fail("طلب تغيير الباقة مش موجود.",404);
 if(row.status!=="pending")return fail("الطلب ده اتراجع بالفعل.",409);
 const now=Date.now(),note=clean(d.admin_note,500),isTest=String(row.customer_note||"").startsWith("BAYNZO_TEST:");let paidAmount=null,downgradeApplied=null;
 if(d.decision==="approved"){
  if(!validPlans.includes(row.requested_plan))return fail("الباقة المطلوبة غير صالحة.");
  const plan=await env.DB.prepare("SELECT code,is_active,monthly_price,one_time_price,products_limit,theme_count FROM plans WHERE code=?").bind(row.requested_plan).first();
  if(!plan?.is_active&&row.requested_plan!=="free")return fail("الباقة دي مبقتش متاحة.");
  /* A move down a tier is not a purchase: nothing is due for it, so there is no
   * payment to match, and grantPlan() would write an invoice for money nobody paid.
   * The rank comparison is the only signal used, so an ordinary request can never be
   * approved as a downgrade by accident, and a downgrade can never skip the payment
   * check on its way up. */
  const downgrade=isDowngrade(row.current_plan,row.requested_plan);
  if(downgrade){
   const store=await env.DB.prepare("SELECT id,plan,theme_id,legacy_access,monthly_price_egp,subscription_ends_at FROM stores WHERE id=?").bind(row.store_id).first();
   if(!store)return fail("المتجر غير موجود.",404);
   downgradeApplied=await applyDowngrade(env,{store,requestedPlan:row.requested_plan,targetPlan:plan,now});
   if(!downgradeApplied.ok)return fail("المتجر غير موجود.",404);
  }
  // A tier priced once is still a paid tier: verify the payment for it too.
  if(!downgrade&&(Number(plan?.monthly_price||0)>0||Number(plan?.one_time_price||0)>0)){
   const paid=await env.DB.prepare("SELECT amount_egp FROM plan_payment_intents WHERE id=? AND store_id=? AND owner_id=? AND requested_plan=? AND stage='approved'").bind(row.id,row.store_id,row.owner_id,row.requested_plan).first();
   if(!paid)return fail("مينفعش نوافق على باقة مدفوعة من غير دفعة متطابقة ومتحقق منها.",409);
   paidAmount=Number(paid.amount_egp);
  }
  /* A verified payment that equals the one-time difference between the store's plan
   * and the requested plan is an upgrade, not a 30-day subscription: the tier is
   * granted for good. grantPlan() applies that, the same way the payment intent
   * approval and the Telegram buttons do. A downgrade never comes through here:
   * it has already been applied above, with no invoice and no amount. */
  if(!downgrade){
  const allPlans=await env.DB.prepare("SELECT code,is_active,monthly_price,one_time_price FROM plans").all();
  const upgrade=paidAmount!==null&&isUpgradePayment({currentPlanCode:row.current_plan,requestedPlanCode:row.requested_plan,paidAmount,plans:allPlans.results||[]});
  const granted=await grantPlan(env,{
   storeId:row.store_id,ownerId:row.owner_id,currentPlan:row.current_plan,requestedPlan:row.requested_plan,
   billingCycle:row.billing_cycle,durationMonths:row.duration_months,paidAmountEgp:paidAmount,
   grantKind:upgrade?"one_time":"subscription",actor:actor.email,note,requestId:row.id,now,
   silent:isTest,skipInvoice:isTest
  });
  if(!granted.ok)return fail("المتجر غير موجود.",404);
  }
 }
 await env.DB.prepare("UPDATE plan_change_requests SET status=?,admin_note=?,decided_at=? WHERE id=? AND status='pending'").bind(d.decision,note,now,row.id).run();
 if(d.decision==="rejected"){
  await env.DB.prepare("UPDATE coupon_redemptions SET status='released' WHERE reference_type='plan' AND reference_id=? AND status IN ('reserved','redeemed')").bind(row.id).run();
  if(!isTest)await notifyCustomer(env,row.owner_id,row.store_id,"plan_change","طلب تغيير الباقة مرفوض",note?"سبب الرفض: "+note:"لم نتمكن من قبول طلب تغيير الباقة. راجع الإدارة لمعرفة التفاصيل.",row.id);
 }
 if(d.decision==="approved"&&downgradeApplied&&!isTest){
  await notifyCustomer(env,row.owner_id,row.store_id,"plan_change","تم تنفيذ طلب النزول","باقتك بقت «"+row.requested_plan+"». البنود اللي كانت في شاشة التأكيد اتشالت، وكل بياناتك (المنتجات والحملات والتقييمات) لسه محفوظة.",row.id);
 }
 await auditAdmin(env,actor,"plan_change_"+d.decision,"plan_request",row.id,{store_id:row.store_id,requested_plan:row.requested_plan,downgrade:Boolean(downgradeApplied),theme_reset:downgradeApplied?Boolean(downgradeApplied.theme_reset):false});
 return json({ok:true,status:d.decision,billing_cycle:row.billing_cycle||"monthly",duration_months:Number(row.duration_months||1)});
}
