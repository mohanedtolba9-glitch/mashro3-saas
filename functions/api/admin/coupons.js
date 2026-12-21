import {json,fail,body,clean,id,requireAdmin,auditAdmin} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const rows=await env.DB.prepare("SELECT c.id,c.code,c.discount_percent,c.max_uses,c.is_active,c.expires_at,c.created_at,(SELECT COUNT(*) FROM coupon_redemptions r WHERE r.coupon_id=c.id AND r.status='redeemed') used_count,(SELECT COUNT(*) FROM coupon_redemptions r WHERE r.coupon_id=c.id AND r.status='reserved') reserved_count FROM subscription_coupons c ORDER BY c.created_at DESC").all();
 return json({coupons:rows.results||[]});
}
export async function onRequestPost({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const d=await body(request);if(!d)return fail("Invalid coupon payload");
 const code=clean(d.code,32).toUpperCase().replace(/\s+/g,""),discount=Number(d.discount_percent),max=Number(d.max_uses);
 if(!/^[A-Z0-9_-]{4,32}$/.test(code))return fail("Coupon code must be 4–32 letters, numbers, _ or -");
 if(!Number.isInteger(discount)||discount<1||discount>99)return fail("Discount must be from 1% to 99%");
 if(!Number.isSafeInteger(max)||max<1||max>1000000)return fail("Usage limit must be from 1 to 1,000,000");
 const exists=await env.DB.prepare("SELECT id FROM subscription_coupons WHERE code=?").bind(code).first();
 if(exists)return fail("This coupon code already exists",409);
 const couponId=id();
 await env.DB.prepare("INSERT INTO subscription_coupons(id,code,discount_percent,max_uses,is_active) VALUES(?,?,?,? ,1)").bind(couponId,code,discount,max).run();
 await auditAdmin(env,actor,"coupon_created","coupon",couponId,{code,discount_percent:discount,max_uses:max});
 return json({ok:true,id:couponId,code,discount_percent:discount,max_uses:max},201);
}
export async function onRequestPatch({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const d=await body(request);if(!d||typeof d.is_active!=="boolean")return fail("Choose whether the coupon is active");
 const result=await env.DB.prepare("UPDATE subscription_coupons SET is_active=? WHERE id=?").bind(d.is_active?1:0,clean(d.id,80)).run();
 if(!result.meta?.changes)return fail("Coupon not found",404);
 await auditAdmin(env,actor,d.is_active?"coupon_activated":"coupon_deactivated","coupon",clean(d.id,80));
 return json({ok:true});
}
