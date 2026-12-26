/* Plan payment intents — the checkout the merchant completes inside BAYNZO.
 *
 * POST /api/plan-payment-intents
 *   Prices a paid plan change on the server and opens an intent. It no longer
 *   returns a link to an external payment page: the merchant pays from inside the
 *   app (see /api/plan-payment-proof) and the owner reviews the transfer here.
 *
 * GET /api/plan-payment-intents
 *   The intent the merchant is in the middle of, the wallet number and InstaPay
 *   address to transfer to, and how the previous attempt ended — so a merchant
 *   whose last payment did not complete is told to start again instead of being
 *   offered a resume link that can never work.
 *
 * POST with {"action":"cancel"} drops the open attempt so the merchant can start
 * a different one. Stale intents also expire on their own (see
 * functions/api/_plan-payments.js), so a store is never locked out.
 */
import {json,fail,body,clean,id,userFrom} from "./_lib.js";
import {intentPayload,expireStaleIntents,openIntentForStore,latestSettledIntent,paymentSchemaReady,STAGE,INTENT_TTL_MS} from "./_plan-payments.js";

async function discountRate(env,cycle){
 const key=cycle==="yearly"?"discount_yearly_percent":"discount_monthly_percent";
 try{const r=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key=?").bind(key).first();const n=Number(r?.setting_value??(cycle==="yearly"?30:0));return Number.isInteger(n)&&n>=0&&n<=100?n:(cycle==="yearly"?30:0);}catch{return cycle==="yearly"?30:0;}
}

async function storeFor(env,userId){
 return env.DB.prepare("SELECT id,name,plan,status FROM stores WHERE owner_id=? ORDER BY created_at DESC LIMIT 1").bind(userId).first();
}

export async function onRequestPost({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 if(!await paymentSchemaReady(env))return fail("الدفع داخل BAYNZO لسه بيتجهّز على السيرفر. جرّب تاني بعد شوية أو كلم الدعم.",503);
 const d=await body(request);if(!d)return fail("Invalid request");
 const store=await storeFor(env,user.id);
 if(!store)return fail("Store not found",404);

 /* Cancelling an attempt the merchant cannot or will not finish. */
 if(String(d.action||"")==="cancel"){
  const open=await openIntentForStore(env,store.id);
  if(!open)return json({ok:true,cancelled:false});
  if(open.stage===STAGE.AWAITING_REVIEW&&open.submitted_at&&Date.now()-Number(open.submitted_at)<60*60*1000){
   return fail("الدفعة دي اتبعتت للمراجعة من أقل من ساعة. استنى المراجعة أو كلم الدعم لو محتاج تلغيها.",409);
  }
  await env.DB.batch([
   env.DB.prepare("UPDATE plan_payment_intents SET stage='expired',status='expired',reviewed_at=? WHERE id=? AND stage IN ('created','awaiting_review')").bind(Date.now(),open.id),
   env.DB.prepare("UPDATE coupon_redemptions SET status='released' WHERE reference_type='plan' AND reference_id=? AND status='reserved'").bind(open.id)
  ]);
  return json({ok:true,cancelled:true,intent_id:open.id});
 }

 const requested=clean(d.requested_plan,30),note=clean(d.note,500),billingCycle=String(d.billing_cycle||"monthly"),couponCode=clean(d.coupon_code,32).toUpperCase().replace(/\s+/g,"");
 if(!["monthly","yearly"].includes(billingCycle)||requested==="free")return fail("Choose a valid paid-plan billing cycle");
 const durationMonths=billingCycle==="yearly"?12:1;
 if(!["active","suspended"].includes(store.status))return fail("This store cannot request a plan change",403);
 if(requested===store.plan)return fail("This is already your current plan");
 const plan=await env.DB.prepare("SELECT code,name,monthly_price FROM plans WHERE code=? AND is_active=1").bind(requested).first();
 if(!plan)return fail("This plan is not currently available",400);
 const monthlyPrice=Number(plan.monthly_price);
 if(!Number.isSafeInteger(monthlyPrice)||monthlyPrice<=0)return fail("This plan does not require online payment",400);

 /* Free the store from any checkout it did not finish — with or without a coupon. */
 await expireStaleIntents(env,{storeId:store.id});

 const discountPercent=await discountRate(env,billingCycle);
 const baseAmount=billingCycle==="yearly"?monthlyPrice*12:monthlyPrice;
 const afterPlanDiscount=Math.round(baseAmount*(100-discountPercent)/100);
 let coupon=null,amount=afterPlanDiscount;
 if(couponCode){
  coupon=await env.DB.prepare("SELECT id,code,discount_percent,max_uses,is_active,expires_at FROM subscription_coupons WHERE code=?").bind(couponCode).first();
  if(!coupon||!coupon.is_active)return fail("كود الخصم غير صحيح أو غير متاح",400);
  if(coupon.expires_at&&Number(coupon.expires_at)<=Date.now())return fail("انتهت صلاحية كود الخصم",400);
  const used=await env.DB.prepare("SELECT COUNT(*) count FROM coupon_redemptions WHERE coupon_id=? AND (status IN ('redeemed','reserved'))").bind(coupon.id).first();
  if(Number(used?.count||0)>=Number(coupon.max_uses))return fail("تم استخدام الحد الأقصى لهذا الكوبون",409);
  amount=Math.round(afterPlanDiscount*(100-Number(coupon.discount_percent))/100);
 }
 if(!Number.isSafeInteger(amount)||amount<=0)return fail("قيمة الدفع بعد الخصم غير صالحة",400);

 const pendingRequest=await env.DB.prepare("SELECT id FROM plan_change_requests WHERE store_id=? AND status='pending' LIMIT 1").bind(store.id).first();
 if(pendingRequest)return fail("You already have a plan change request waiting for review",409);
 const pendingIntent=await env.DB.prepare("SELECT id,stage,submitted_at,requested_plan,amount_egp FROM plan_payment_intents WHERE store_id=? AND stage IN ('created','awaiting_review') LIMIT 1").bind(store.id).first();
 if(pendingIntent){
  const error=Error(pendingIntent.stage===STAGE.AWAITING_REVIEW
   ? "عندك دفعة بانتظار مراجعة الإدارة. هتقدر تبدأ دفعة جديدة بعد المراجعة أو بعد ما تلغي المحاولة الحالية."
   : "عندك عملية دفع مفتوحة. كمّلها أو الغيها قبل ما تبدأ غيرها.");
  error.status=409;
  return json({error:error.message,code:"payment_in_progress",intent_id:pendingIntent.id,stage:pendingIntent.stage},409);
 }

 const intentId=id(),now=Date.now();
 if(coupon){
  const reservation=await env.DB.prepare("INSERT INTO coupon_redemptions(id,coupon_id,store_id,reference_id,reference_type,status) SELECT ?,id,?,?,'plan','reserved' FROM subscription_coupons c WHERE c.id=? AND c.is_active=1 AND (c.expires_at IS NULL OR c.expires_at>?) AND (SELECT COUNT(*) FROM coupon_redemptions r WHERE r.coupon_id=c.id AND (r.status IN ('redeemed','reserved')))<c.max_uses").bind(id(),store.id,intentId,coupon.id,Date.now()).run();
  if(!reservation.meta?.changes)return fail("الكوبون وصل للحد الأقصى من الاستخدام",409);
 }
 try{
  await env.DB.prepare("INSERT INTO plan_payment_intents(id,store_id,owner_id,current_plan,requested_plan,amount_egp,billing_cycle,duration_months,base_amount_egp,coupon_id,coupon_code,coupon_discount_percent,stage,expires_at,grant_kind) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,'subscription')").bind(intentId,store.id,user.id,store.plan,requested,amount,billingCycle,durationMonths,afterPlanDiscount,coupon?.id||null,coupon?.code||"",Number(coupon?.discount_percent||0),STAGE.CREATED,now+INTENT_TTL_MS).run();
 }catch(e){
  if(coupon)await env.DB.prepare("UPDATE coupon_redemptions SET status='released' WHERE reference_type='plan' AND reference_id=?").bind(intentId).run();
  throw e;
 }
 const created=await env.DB.prepare("SELECT * FROM plan_payment_intents WHERE id=?").bind(intentId).first();
 const payment=await intentPayload(env,created,store);
 return json({
  ok:true,
  intent_id:intentId,
  amount_egp:amount,
  monthly_price_egp:monthlyPrice,
  billing_cycle:billingCycle,
  duration_months:durationMonths,
  discount_percent:discountPercent,
  base_amount_egp:baseAmount,
  coupon_code:coupon?.code||"",
  coupon_discount_percent:Number(coupon?.discount_percent||0),
  payment
 },201);
}

export async function onRequestGet({request,env}){
 const url=new URL(request.url);
 const idValue=url.searchParams.get("id")||"";
 const user=await userFrom(request,env);
 if(!user)return fail("Please sign in",401);
 if(!await paymentSchemaReady(env))return fail("الدفع داخل BAYNZO لسه بيتجهّز على السيرفر. جرّب تاني بعد شوية أو كلم الدعم.",503);
 const store=await storeFor(env,user.id);
 if(!store)return fail("Store not found",404);

 if(idValue){
  if(!/^[a-f0-9-]{36}$/i.test(idValue))return fail("Payment intent not found",404);
  const row=await env.DB.prepare("SELECT * FROM plan_payment_intents WHERE id=? AND owner_id=?").bind(idValue,user.id).first();
  if(!row)return fail("Payment intent not found",404);
  return json({ok:true,payment:await intentPayload(env,row,store)});
 }

 await expireStaleIntents(env,{storeId:store.id});
 const open=await env.DB.prepare("SELECT * FROM plan_payment_intents WHERE store_id=? AND stage IN ('created','awaiting_review') ORDER BY created_at DESC LIMIT 1").bind(store.id).first();
 const settled=await latestSettledIntent(env,store.id);
 const previous=settled&&[STAGE.REJECTED,STAGE.EXPIRED].includes(settled.stage)?settled:null;
 return json({
  ok:true,
  intent:open?await intentPayload(env,open,store):null,
  previous:previous?{
   intent_id:previous.id,
   stage:previous.stage,
   amount_egp:Number(previous.amount_egp),
   plan_code:previous.requested_plan,
   review_note:previous.review_note||"",
   created_at:previous.created_at,
   reviewed_at:previous.reviewed_at||null
  }:null,
  current_plan:store.plan
 });
}
