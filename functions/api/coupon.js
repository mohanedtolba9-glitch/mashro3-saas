import {json,fail,body,clean,userFrom} from "./_lib.js";
import {expireStaleIntents} from "./_plan-payments.js";
import {enforceKeyedLimit,limitReached} from "./_otp.js";
async function standardDiscount(env,cycle){const key=cycle==="yearly"?"discount_yearly_percent":"discount_monthly_percent";const row=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key=?").bind(key).first();const n=Number(row?.setting_value??(cycle==="yearly"?30:0));return Number.isInteger(n)&&n>=0&&n<=100?n:0;}
export async function onRequestPost({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const d=await body(request);if(!d)return fail("Invalid request");
 /* A discount code is a short string, and this route answers differently for a
    real code and a made-up one. Throttled per account so codes cannot be walked. */
 const limit=await enforceKeyedLimit(env,{scope:"coupon_user",key:"user:"+user.id,windowMs:60*60*1000,max:20});
 if(!limit.allowed)return fail(limitReached(limit.retry_after_seconds).error,429,"rate_limited");
 const code=clean(d.code,32).toUpperCase().replace(/\s+/g,""),planCode=clean(d.plan,30),cycle=String(d.billing_cycle||"monthly"),kind=String(d.kind||"plan");
 if(!code||!["monthly","yearly"].includes(cycle)||!["plan","renewal"].includes(kind))return fail("Enter a valid coupon, billing cycle and checkout type");
 const store=await env.DB.prepare("SELECT id FROM stores WHERE owner_id=? ORDER BY created_at DESC LIMIT 1").bind(user.id).first();if(!store)return fail("Store not found",404);
 let monthlyPrice=0;if(kind==="renewal"){const storePrice=await env.DB.prepare("SELECT monthly_price_egp FROM stores WHERE owner_id=? ORDER BY created_at DESC LIMIT 1").bind(user.id).first();if(!storePrice)return fail("Store not found",404);monthlyPrice=Number(storePrice.monthly_price_egp??99);}else{const plan=await env.DB.prepare("SELECT monthly_price FROM plans WHERE code=? AND is_active=1").bind(planCode).first();if(!plan)return fail("Plan not found",404);monthlyPrice=Number(plan.monthly_price||0);}
 const coupon=await env.DB.prepare("SELECT id,code,discount_percent,max_uses,is_active,expires_at FROM subscription_coupons WHERE code=?").bind(code).first();
 if(!coupon||!coupon.is_active)return fail("كود الخصم غير صحيح أو غير متاح",404);
 if(coupon.expires_at&&Number(coupon.expires_at)<=Date.now())return fail("انتهت صلاحية كود الخصم",400);
 await expireStaleIntents(env);
 const usage=await env.DB.prepare("SELECT COUNT(*) count FROM coupon_redemptions WHERE coupon_id=? AND (status IN ('redeemed','reserved'))").bind(coupon.id).first();
 if(Number(usage?.count||0)>=Number(coupon.max_uses))return fail("تم استخدام الحد الأقصى لهذا الكوبون",409);
 const base=cycle==="yearly"?monthlyPrice*12:monthlyPrice,standard=await standardDiscount(env,cycle),afterStandard=Math.round(base*(100-standard)/100),amount=Math.round(afterStandard*(100-Number(coupon.discount_percent))/100);
 return json({ok:true,code:coupon.code,coupon_id:coupon.id,discount_percent:Number(coupon.discount_percent),standard_discount_percent:standard,base_amount_egp:base,amount_before_coupon_egp:afterStandard,amount_egp:amount,savings_egp:afterStandard-amount});
}
