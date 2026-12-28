import {json,fail,body,clean,id,requireAdmin,auditAdmin} from "../_lib.js";

/* Subscription coupons, as the platform administrator manages them.
 *
 * A coupon is a discount code a merchant types at checkout. The console has to
 * be able to correct one after it exists: a personal code that was created with
 * 100 uses has to be cut to the one use it was meant for, a percentage can be
 * wrong, an end date can be needed or removed, and a code that was made by
 * mistake has to be deletable. Before this, the console could only create a
 * coupon and switch it off.
 *
 * Nothing here trusts the browser: every field is validated, and the row is
 * re-read before it is written so a missing coupon answers 404 instead of
 * quietly doing nothing. */

const LIST_SQL="SELECT c.id,c.code,c.discount_percent,c.max_uses,c.is_active,c.expires_at,c.created_at,(SELECT COUNT(*) FROM coupon_redemptions r WHERE r.coupon_id=c.id AND r.status='redeemed') used_count,(SELECT COUNT(*) FROM coupon_redemptions r WHERE r.coupon_id=c.id AND r.status='reserved') reserved_count FROM subscription_coupons c ORDER BY c.created_at DESC";

export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const rows=await env.DB.prepare(LIST_SQL).all();
 return json({coupons:rows.results||[]});
}

export async function onRequestPost({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const d=await body(request);if(!d)return fail("بيانات الكوبون غير صالحة.");
 const code=clean(d.code,32).toUpperCase().replace(/\s+/g,""),discount=Number(d.discount_percent),max=Number(d.max_uses);
 if(!/^[A-Z0-9_-]{4,32}$/.test(code))return fail("كود الكوبون لازم يكون من 4 لـ 32 حرف أو رقم، أو _ أو -.");
 if(!Number.isInteger(discount)||discount<1||discount>99)return fail("الخصم لازم يكون من 1% لـ 99%.");
 if(!Number.isSafeInteger(max)||max<1||max>1000000)return fail("حد الاستخدام لازم يكون من 1 لـ 1,000,000.");
 const exists=await env.DB.prepare("SELECT id FROM subscription_coupons WHERE code=?").bind(code).first();
 if(exists)return fail("كود الكوبون ده موجود بالفعل.",409);
 const couponId=id();
 await env.DB.prepare("INSERT INTO subscription_coupons(id,code,discount_percent,max_uses,is_active) VALUES(?,?,?,? ,1)").bind(couponId,code,discount,max).run();
 await auditAdmin(env,actor,"coupon_created","coupon",couponId,{code,discount_percent:discount,max_uses:max});
 return json({ok:true,id:couponId,code,discount_percent:discount,max_uses:max},201);
}

/* One handler for every edit the console offers: the percentage, the number of
 * uses, the end date (set, changed, or cleared with null) and the active switch.
 * A field the request does not carry is left exactly as it was, so changing the
 * percentage can never silently reset the expiry. */
export async function onRequestPatch({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const d=await body(request);if(!d)return fail("بيانات الكوبون غير صالحة.");
 const couponId=clean(d.id,80);if(!couponId)return fail("اختار الكوبون اللي عايز تعدّله.");
 const existing=await env.DB.prepare("SELECT id,code,discount_percent,max_uses,is_active,expires_at FROM subscription_coupons WHERE id=?").bind(couponId).first();
 if(!existing)return fail("الكوبون مش موجود.",404);
 const sets=[],values=[],changes={};
 if(d.discount_percent!==undefined){
  const percent=Number(d.discount_percent);
  if(!Number.isInteger(percent)||percent<1||percent>99)return fail("الخصم لازم يكون من 1% لـ 99%.");
  sets.push("discount_percent=?");values.push(percent);changes.discount_percent=percent;
 }
 if(d.max_uses!==undefined){
  const max=Number(d.max_uses);
  if(!Number.isSafeInteger(max)||max<1||max>1000000)return fail("حد الاستخدام لازم يكون من 1 لـ 1,000,000.");
  sets.push("max_uses=?");values.push(max);changes.max_uses=max;
 }
 if(d.expires_at!==undefined){
  /* null (or an empty value) clears the end date: a coupon with no expiry is a
   * normal state, not a missing field. */
  let expiresAt=null;
  if(d.expires_at!==null&&d.expires_at!==""){
   const stamp=Number(d.expires_at);
   if(!Number.isSafeInteger(stamp)||stamp<=0)return fail("تاريخ الانتهاء لازم يكون تاريخ حقيقي.");
   expiresAt=stamp;
  }
  sets.push("expires_at=?");values.push(expiresAt);changes.expires_at=expiresAt;
 }
 if(d.is_active!==undefined){
  if(typeof d.is_active!=="boolean")return fail("حدّد الكوبون شغال ولا متوقف.");
  sets.push("is_active=?");values.push(d.is_active?1:0);changes.is_active=d.is_active?1:0;
 }
 if(!sets.length)return fail("مفيش حاجة تتغير.");
 await env.DB.prepare(`UPDATE subscription_coupons SET ${sets.join(",")} WHERE id=?`).bind(...values,couponId).run();
 const onlyActive=Object.keys(changes).length===1&&changes.is_active!==undefined;
 const action=onlyActive?(changes.is_active?"coupon_activated":"coupon_deactivated"):"coupon_updated";
 await auditAdmin(env,actor,action,"coupon",couponId,{code:existing.code,...changes});
 return json({ok:true,id:couponId,code:existing.code,...changes});
}

/* Deleting a code that was already used also deletes the record of what it
 * discounted (coupon_redemptions cascades), so a used coupon needs the console
 * to confirm it knowingly. An unused one goes straight away. */
export async function onRequestDelete({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const url=new URL(request.url);
 let payload={};
 try{payload=(await body(request))||{}}catch{payload={}}
 const couponId=clean(payload.id||url.searchParams.get("id")||"",80);
 if(!couponId)return fail("اختار الكوبون اللي عايز تمسحه.");
 const existing=await env.DB.prepare("SELECT id,code FROM subscription_coupons WHERE id=?").bind(couponId).first();
 if(!existing)return fail("الكوبون مش موجود.",404);
 const usage=await env.DB.prepare("SELECT COUNT(*) count FROM coupon_redemptions WHERE coupon_id=?").bind(couponId).first();
 const redemptions=Number(usage?.count||0);
 const confirmed=payload.force===true||["1","true"].includes(String(url.searchParams.get("force")||""));
 if(redemptions>0&&!confirmed)return fail(`This coupon was already used ${redemptions} time(s). Confirm the deletion to remove it with its usage history.`,409);
 await env.DB.prepare("DELETE FROM subscription_coupons WHERE id=?").bind(couponId).run();
 await auditAdmin(env,actor,"coupon_deleted","coupon",couponId,{code:existing.code,redemptions});
 return json({ok:true,id:couponId,code:existing.code,deleted_redemptions:redemptions});
}
