/* A discount code typed by the merchant on the plan payment screen.
 *
 * POST /api/plan-payment-coupon  {"code":"KHOFASH20"}  apply it to the open intent
 * POST /api/plan-payment-coupon  {"code":""}           take it off again
 *
 * The request carries a code and nothing else. The percentage comes from the
 * subscription_coupons row, the price comes from the intent, and the amount the
 * merchant is told to transfer is recomputed here — a browser that posts its own
 * total cannot change what is charged.
 *
 * A code holds a reserved redemption for as long as it sits on an intent, so the
 * last use of a limited code cannot be promised to two merchants. The reservation
 * is released when the intent is cancelled, rejected or expires (see
 * _plan-payments.js) and becomes a redeemed use when the owner approves it.
 */
import {json,fail,body,clean,id,userFrom} from "./_lib.js";
import {intentPayload,expireStaleIntents,paymentSchemaReady,STAGE} from "./_plan-payments.js";
import {couponProblem,discountedAmount,preCouponAmount,couponSummary} from "./_plan-coupon.js";
import {enforceKeyedLimit,limitReached} from "./_otp.js";

async function storeFor(env,userId){
 return env.DB.prepare("SELECT id,name,plan,status FROM stores WHERE owner_id=? ORDER BY created_at DESC LIMIT 1").bind(userId).first();
}

/* One-time tier prices, so an upgrade's pre-coupon amount is derived from the
 * plans table rather than remembered anywhere. A database without the column
 * (migration 0041 not applied) returns an empty map and the intent's own stored
 * amount is used instead. */
async function oneTimePrices(env){
 const map={};
 try{
  const rows=await env.DB.prepare("SELECT code,one_time_price FROM plans").all();
  for(const row of rows.results||[])map[row.code]=Number(row.one_time_price||0);
 }catch(error){
  console.error("One-time prices unavailable for coupon pricing",error?.message||error);
 }
 return {oneTime:map};
}

async function respond(env,store,intentId,extra={}){
 const row=await env.DB.prepare("SELECT * FROM plan_payment_intents WHERE id=?").bind(intentId).first();
 return json({ok:true,...extra,payment:row?await intentPayload(env,row,store):null});
}

export async function onRequestPost({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 if(!await paymentSchemaReady(env))return fail("الدفع داخل BAYNZO لسه بيتجهّز على السيرفر. جرّب تاني بعد شوية أو كلم الدعم.",503);
 const d=await body(request);if(!d)return fail("Invalid request");
 /* Same reason as /api/coupon: a wrong code and a used-up code answer differently,
    so the code space is walked rather than read. Throttled per account. */
 const limit=await enforceKeyedLimit(env,{scope:"coupon_user",key:"user:"+user.id,windowMs:60*60*1000,max:20});
 if(!limit.allowed)return fail(limitReached(limit.retry_after_seconds).error,429,"rate_limited");
 const store=await storeFor(env,user.id);if(!store)return fail("Store not found",404);

 /* An abandoned checkout is cleared first, so the merchant can always price the
 * payment they are actually about to make. */
 await expireStaleIntents(env,{storeId:store.id});
 const intent=await env.DB.prepare("SELECT * FROM plan_payment_intents WHERE store_id=? AND stage IN ('created','awaiting_review') ORDER BY created_at DESC LIMIT 1").bind(store.id).first();
 if(!intent)return fail("مفيش عملية دفع مفتوحة. ابدأ الدفع من صفحة الباقات.",404);
 if(intent.stage!==STAGE.CREATED)return fail("الدفعة اتبعتت للمراجعة، فمش هينفع تضيف كوبون عليها. تقدر تلغي المحاولة وتبدأ من جديد.",409);

 const prices=await oneTimePrices(env);
 const base=preCouponAmount(intent,prices);
 if(!(base>0))return fail("مبلغ الدفع غير صالح",400);

 const code=clean(d.code,32).toUpperCase().replace(/\s+/g,"");

 /* Taking the code off: the amount goes back to what it was before the code. */
 if(!code){
  await env.DB.batch([
   env.DB.prepare("UPDATE coupon_redemptions SET status='released' WHERE reference_type='plan' AND reference_id=? AND status='reserved'").bind(intent.id),
   env.DB.prepare("UPDATE plan_payment_intents SET amount_egp=?,coupon_id=NULL,coupon_code='',coupon_discount_percent=0 WHERE id=? AND stage='created'").bind(base,intent.id)
  ]);
  return respond(env,store,intent.id,couponSummary({base,amount:base,code:"",percent:0}));
 }

 /* The same code again changes nothing; re-reserving it would only churn rows. */
 if(String(intent.coupon_code||"")===code){
  return respond(env,store,intent.id,couponSummary({base,amount:Number(intent.amount_egp),code,percent:Number(intent.coupon_discount_percent||0)}));
 }

 const coupon=await env.DB.prepare("SELECT id,code,discount_percent,max_uses,is_active,expires_at FROM subscription_coupons WHERE code=?").bind(code).first();
 if(!coupon)return fail("كود الخصم غير صحيح أو غير متاح",404);

 /* Uses already spent, not counting the reservation this same intent holds, so a
 * merchant re-pricing their own checkout is never told their code is used up. */
 const used=await env.DB.prepare("SELECT COUNT(*) count FROM coupon_redemptions WHERE coupon_id=? AND status IN ('redeemed','reserved') AND NOT (reference_type='plan' AND reference_id=? AND status='reserved')").bind(coupon.id,intent.id).first();
 const problem=couponProblem({coupon,usedCount:Number(used?.count||0),now:Date.now()});
 if(problem)return fail(problem.message,problem.status);

 const percent=Number(coupon.discount_percent);
 const amount=discountedAmount(base,percent);
 if(!Number.isSafeInteger(amount)||amount<1)return fail("قيمة الدفع بعد الخصم غير صالحة",400);

 const redemptionId=id();
 /* One transaction, and it respects coupon_redemptions' UNIQUE(reference_type,
  * reference_id): an intent keeps exactly one redemption row, so a new code moves
  * that row onto the new coupon rather than inserting a second one. Both the move
  * and the first insert are guarded by the live usage count, and the amount only
  * changes when the reservation really points at the new coupon — so a code that
  * runs out mid-request can never leave a discount on the intent with no use held
  * for it. */
 const results=await env.DB.batch([
  env.DB.prepare(
   "UPDATE coupon_redemptions SET coupon_id=?,status='reserved' "+
   "WHERE reference_type='plan' AND reference_id=? "+
   "AND EXISTS(SELECT 1 FROM subscription_coupons c WHERE c.id=? AND c.is_active=1 AND (c.expires_at IS NULL OR c.expires_at=0 OR c.expires_at>?) "+
   "AND (SELECT COUNT(*) FROM coupon_redemptions r WHERE r.coupon_id=c.id AND r.status IN ('redeemed','reserved') "+
   "AND NOT (r.reference_type='plan' AND r.reference_id=?))<c.max_uses)"
  ).bind(coupon.id,intent.id,coupon.id,Date.now(),intent.id),
  env.DB.prepare(
   "INSERT INTO coupon_redemptions(id,coupon_id,store_id,reference_id,reference_type,status) "+
   "SELECT ?,?,?,?,'plan','reserved' "+
   "WHERE NOT EXISTS(SELECT 1 FROM coupon_redemptions WHERE reference_type='plan' AND reference_id=?) "+
   "AND EXISTS(SELECT 1 FROM subscription_coupons c WHERE c.id=? AND c.is_active=1 AND (c.expires_at IS NULL OR c.expires_at=0 OR c.expires_at>?) "+
   "AND (SELECT COUNT(*) FROM coupon_redemptions r WHERE r.coupon_id=c.id AND r.status IN ('redeemed','reserved'))<c.max_uses)"
  ).bind(redemptionId,coupon.id,store.id,intent.id,intent.id,coupon.id,Date.now()),
  env.DB.prepare(
   "UPDATE plan_payment_intents SET amount_egp=?,coupon_id=?,coupon_code=?,coupon_discount_percent=? WHERE id=? AND stage='created' "+
   "AND EXISTS(SELECT 1 FROM coupon_redemptions n WHERE n.reference_type='plan' AND n.reference_id=? AND n.status='reserved' AND n.coupon_id=?)"
  ).bind(amount,coupon.id,coupon.code,percent,intent.id,intent.id,coupon.id)
 ]);
 const held=Number(results?.[0]?.meta?.changes||0)+Number(results?.[1]?.meta?.changes||0);
 if(!held)return fail("الكوبون وصل للحد الأقصى من الاستخدام",409);

 return respond(env,store,intent.id,couponSummary({base,amount,code:coupon.code,percent}));
}
