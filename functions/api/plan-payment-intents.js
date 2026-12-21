import {json,fail,body,clean,id,userFrom} from "./_lib.js";
const PAYMENT_ORIGIN="https://khofash-site.pages.dev";
async function discountRate(env,cycle){const key=cycle==="yearly"?"discount_yearly_percent":"discount_monthly_percent";try{const r=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key=?").bind(key).first();const n=Number(r?.setting_value??(cycle==="yearly"?30:0));return Number.isInteger(n)&&n>=0&&n<=100?n:(cycle==="yearly"?30:0);}catch{return cycle==="yearly"?30:0;}}
export async function onRequestPost({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const d=await body(request);if(!d)return fail("Invalid request");
 const requested=clean(d.requested_plan,30),note=clean(d.note,500),billingCycle=String(d.billing_cycle||"monthly"),couponCode=clean(d.coupon_code,32).toUpperCase().replace(/\\s+/g,"");
 if(!["monthly","yearly"].includes(billingCycle)||requested==="free")return fail("Choose a valid paid-plan billing cycle");
 const durationMonths=billingCycle==="yearly"?12:1;
 const store=await env.DB.prepare("SELECT id,name,plan,status FROM stores WHERE owner_id=? ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
 if(!store)return fail("Store not found",404);
 if(!["active","suspended"].includes(store.status))return fail("This store cannot request a plan change",403);
 if(requested===store.plan)return fail("This is already your current plan");
 const plan=await env.DB.prepare("SELECT code,name,monthly_price FROM plans WHERE code=? AND is_active=1").bind(requested).first();
 if(!plan)return fail("This plan is not currently available",400);
 const monthlyPrice=Number(plan.monthly_price);
 if(!Number.isSafeInteger(monthlyPrice)||monthlyPrice<=0)return fail("This plan does not require online payment",400);
 const discountPercent=await discountRate(env,billingCycle);
 const baseAmount=billingCycle==="yearly"?monthlyPrice*12:monthlyPrice;
 const afterPlanDiscount=Math.round(baseAmount*(100-discountPercent)/100);
 let coupon=null,amount=afterPlanDiscount;
 if(couponCode){
  coupon=await env.DB.prepare("SELECT id,code,discount_percent,max_uses,is_active,expires_at FROM subscription_coupons WHERE code=?").bind(couponCode).first();
  if(!coupon||!coupon.is_active)return fail("كود الخصم غير صحيح أو غير متاح",400);
  if(coupon.expires_at&&Number(coupon.expires_at)<=Date.now())return fail("انتهت صلاحية كود الخصم",400);
 await env.DB.prepare("UPDATE coupon_redemptions SET status='released' WHERE reference_type='plan' AND status='reserved' AND reference_id IN (SELECT id FROM plan_payment_intents WHERE status='pending' AND created_at<datetime('now','-1 day'))").run();
 await env.DB.prepare("UPDATE plan_payment_intents SET status='expired' WHERE status='pending' AND created_at<datetime('now','-1 day')").run();
  const used=await env.DB.prepare("SELECT COUNT(*) count FROM coupon_redemptions WHERE coupon_id=? AND (status IN ('redeemed','reserved'))").bind(coupon.id).first();
  if(Number(used?.count||0)>=Number(coupon.max_uses))return fail("تم استخدام الحد الأقصى لهذا الكوبون",409);
  amount=Math.round(afterPlanDiscount*(100-Number(coupon.discount_percent))/100);
 }
 if(!Number.isSafeInteger(amount)||amount<=0)return fail("قيمة الدفع بعد الخصم غير صالحة",400);
 const pendingRequest=await env.DB.prepare("SELECT id FROM plan_change_requests WHERE store_id=? AND status='pending' LIMIT 1").bind(store.id).first();
 if(pendingRequest)return fail("You already have a plan change request waiting for review",409);
 const pendingIntent=await env.DB.prepare("SELECT id FROM plan_payment_intents WHERE store_id=? AND status='pending' LIMIT 1").bind(store.id).first();
 if(pendingIntent)return fail("You already have a payment checkout in progress. Finish it before starting another.",409);
 const intentId=id();
 if(coupon){
  const reservation=await env.DB.prepare("INSERT INTO coupon_redemptions(id,coupon_id,store_id,reference_id,reference_type,status) SELECT ?,id,?,?,'plan','reserved' FROM subscription_coupons c WHERE c.id=? AND c.is_active=1 AND (c.expires_at IS NULL OR c.expires_at>?) AND (SELECT COUNT(*) FROM coupon_redemptions r WHERE r.coupon_id=c.id AND (r.status IN ('redeemed','reserved')))<c.max_uses").bind(id(),store.id,intentId,coupon.id,Date.now()).run();
  if(!reservation.meta?.changes)return fail("الكوبون وصل للحد الأقصى من الاستخدام",409);
 }
 try{
  await env.DB.prepare("INSERT INTO plan_payment_intents(id,store_id,owner_id,current_plan,requested_plan,amount_egp,billing_cycle,duration_months,base_amount_egp,coupon_id,coupon_code,coupon_discount_percent) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").bind(intentId,store.id,user.id,store.plan,requested,amount,billingCycle,durationMonths,afterPlanDiscount,coupon?.id||null,coupon?.code||"",Number(coupon?.discount_percent||0)).run();
 }catch(e){
  if(coupon)await env.DB.prepare("UPDATE coupon_redemptions SET status='released' WHERE reference_type='plan' AND reference_id=?").bind(intentId).run();
  throw e;
 }
 const url=new URL(PAYMENT_ORIGIN+"/");
 url.searchParams.set("order",intentId);
 url.hash=String(amount);
 return json({ok:true,intent_id:intentId,amount_egp:amount,monthly_price_egp:monthlyPrice,billing_cycle:billingCycle,duration_months:durationMonths,discount_percent:discountPercent,base_amount_egp:baseAmount,coupon_code:coupon?.code||"",coupon_discount_percent:Number(coupon?.discount_percent||0),payment_url:url.toString()});
}

export async function onRequestGet({request,env}){
 const url=new URL(request.url);
 const idValue=url.searchParams.get("id")||"";
 if(idValue){
  if(!/^[a-f0-9-]{36}$/i.test(idValue))return fail("Payment intent not found",404);
  const row=await env.DB.prepare("SELECT id,amount_egp,status FROM plan_payment_intents WHERE id=?").bind(idValue).first();
  if(!row||row.status!=="pending")return fail("Payment intent is not available",404);
  return json({ok:true,amount_egp:Number(row.amount_egp),status:row.status});
 }
 const user=await userFrom(request,env);
 if(!user)return fail("Please sign in",401);
 const store=await env.DB.prepare("SELECT id FROM stores WHERE owner_id=? ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
 if(!store)return fail("Store not found",404);
 const row=await env.DB.prepare("SELECT i.id,i.requested_plan,i.amount_egp,i.billing_cycle,i.duration_months,i.status,i.created_at,p.name plan_name FROM plan_payment_intents i LEFT JOIN plans p ON p.code=i.requested_plan WHERE i.store_id=? AND i.status='pending' ORDER BY i.created_at DESC LIMIT 1").bind(store.id).first();
 if(!row)return json({ok:true,intent:null});
 const paymentUrl=new URL(PAYMENT_ORIGIN+"/");
 paymentUrl.searchParams.set("order",row.id);
 paymentUrl.hash=String(row.amount_egp);
 return json({ok:true,intent:{...row,amount_egp:Number(row.amount_egp),payment_url:paymentUrl.toString()}});
}
