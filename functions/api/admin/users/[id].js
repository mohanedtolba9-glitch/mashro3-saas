import {json,fail,body,clean,requireAdmin,auditAdmin,reinstateStoreAfterBan} from "../../_lib.js";
import {archiveAccount} from "../../_archive.js";
export async function onRequestGet({request,env,params}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const user=await env.DB.prepare("SELECT u.id,u.name,u.email,u.is_active,u.created_at,s.id store_id,s.name store_name,s.slug,b.reason ban_reason,b.expires_at ban_expires_at,b.created_at ban_created_at FROM users u LEFT JOIN stores s ON s.owner_id=u.id LEFT JOIN account_bans b ON b.user_id=u.id WHERE u.id=?").bind(params.id).first();
 if(!user)return fail("العميل غير موجود.",404);
 return json({user});
}
export async function onRequestPatch({request,env,params}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const d=await body(request);if(!d)return fail("الطلب غير صالح.");
 const user=await env.DB.prepare("SELECT id,is_active FROM users WHERE id=?").bind(params.id).first();
 if(!user)return fail("العميل غير موجود.",404);
 const action=clean(d.action,20);
 if(action==="archive"){
  const result=await archiveAccount(env,actor,user.id);
  if(result.error)return fail(result.error,result.status);
  await auditAdmin(env,actor,"customer_archived","customer",user.id,{store_id:result.store?.id||"",store_status:result.store?"suspended":"none",retained_tables:Object.keys(result.snapshot||{})});
  return json({ok:true,archived:true,store_id:result.store?.id||"",store_status:result.store?"suspended":null});
 }
 if(action==="restore"){
  // One restore path for every way an account can be stopped. Restoring is idempotent:
  // it changes nothing when the account is already working, and it never reads the old
  // snapshot, so newer rows are never overwritten.
  const store=await env.DB.prepare("SELECT id,status,subscription_ends_at,subscription_paused_at,subscription_pause_until FROM stores WHERE owner_id=?").bind(user.id).first();
  const archived=await env.DB.prepare("SELECT user_id FROM customer_account_archive_state WHERE user_id=?").bind(user.id).first();
  const ban=await env.DB.prepare("SELECT user_id FROM account_bans WHERE user_id=?").bind(user.id).first();
  const now=Date.now(),pauseUntil=Number(store?.subscription_pause_until||0);
  const paused=pauseUntil>0;
  const suspended=!!store&&store.status==="suspended"&&!paused;
  if(!archived&&!ban&&!suspended&&!paused)return fail("الحساب ده مش موقوف أصلاً.",409);
  const previousState=archived?"archived":ban?"banned":paused&&pauseUntil>now?"paused":"suspended";
  const expired=!!store&&store.subscription_ends_at!==null&&store.subscription_ends_at!==undefined&&Number(store.subscription_ends_at)+5*24*60*60*1000<now;
  // A pause keeps the paid time whole: the term moves forward by exactly the time the
  // store spent paused. Every other state leaves the subscription dates alone.
  const elapsed=paused?Math.max(0,Math.min(now,pauseUntil)-Number(store.subscription_paused_at||now)):0;
  const storeStatus=store?(expired?"suspended":"active"):null;
  const statements=[
   env.DB.prepare("UPDATE users SET is_active=1 WHERE id=?").bind(user.id)
  ];
  if(archived)statements.push(env.DB.prepare("DELETE FROM customer_account_archive_state WHERE user_id=?").bind(user.id));
  if(ban)statements.push(env.DB.prepare("DELETE FROM account_bans WHERE user_id=?").bind(user.id));
  if(store)statements.push(env.DB.prepare("UPDATE stores SET status=?,subscription_ends_at=CASE WHEN ?>0 THEN COALESCE(subscription_ends_at,?)+? ELSE subscription_ends_at END,subscription_paused_at=NULL,subscription_pause_until=NULL,suspension_reason=?,suspended_at=NULL,suspended_by='' WHERE id=?").bind(storeStatus,elapsed,now,elapsed,expired?"subscription_expired":"",store.id));
  await env.DB.batch(statements);
  await auditAdmin(env,actor,"customer_restored","customer",user.id,{previous_state:previousState,store_id:store?.id||"",store_status:storeStatus||"none",paused_ms_returned:elapsed});
  return json({ok:true,restored:true,archived:false,previous_state:previousState,store_status:storeStatus,notice:expired?"الاشتراك انتهى والحساب موقوف: المتجر رجع موقوف لحد ما الاشتراك يتجدد. جدّد الاشتراك وبعد كده فعّله من لوحة الأدمن.":null});
 }
 /* Suspending and banning are one operation with two spellings, and the console uses
    both: the detail panel's «إيقاف / حظر الحساب» dialog sends action:"suspend" with a
    "days" duration, while the device and older callers send action:"ban" with
    "duration_days". This route knew only the second spelling, so the dialog closed on a
    400 that named an "unsupported moderation action" and the account kept working. */
 const stop=action==="suspend"?"ban":action;
 if(stop==="ban"){
  const rawDays=d.duration_days!==undefined?d.duration_days:d.days;
  const days=rawDays===null||rawDays===undefined?null:Number(rawDays);
  const reason=clean(d.reason,500);
  if(reason.length<2)return fail("اكتب سببًا واضحًا للإيقاف");
  if(days!==null&&(!Number.isInteger(days)||days<1||days>3650))return fail("مدة الإيقاف يجب أن تكون من يوم إلى 10 سنوات أو دائمًا");
  const expires=days===null?null:Date.now()+days*86400000;
  const store=await env.DB.prepare("SELECT id FROM stores WHERE owner_id=?").bind(user.id).first();
  const statements=[
   env.DB.prepare("INSERT INTO account_bans(user_id,reason,expires_at,created_by) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET reason=excluded.reason,expires_at=excluded.expires_at,created_by=excluded.created_by,updated_at=CURRENT_TIMESTAMP").bind(user.id,reason,expires,actor.email),
   env.DB.prepare("UPDATE users SET is_active=0 WHERE id=?").bind(user.id),
   env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(user.id)
  ];
  // A ban has to close the storefront too. getPublicStore never looks at users, so a
  // banned owner used to lose sign-in while their store kept taking real orders.
  if(store)statements.push(env.DB.prepare("UPDATE stores SET status='suspended',subscription_paused_at=?,subscription_pause_until=NULL,suspension_reason=?,suspended_at=?,suspended_by=? WHERE id=?").bind(Date.now(),"account_banned",Date.now(),actor.email||"",store.id));
  await env.DB.batch(statements);
  await auditAdmin(env,actor,"customer_banned","customer",user.id,{reason,duration_days:days,expires_at:expires,store_id:store?.id||"",requested_action:action});
  return json({ok:true,banned:true,suspended:action==="suspend",expires_at:expires,store_status:store?"suspended":null});
 }
 if(action==="unban"){
  const statements=[
   env.DB.prepare("DELETE FROM account_bans WHERE user_id=?").bind(user.id),
   env.DB.prepare("UPDATE users SET is_active=1 WHERE id=?").bind(user.id)
  ];
  await env.DB.batch(statements);
  // Lifting a ban reopens the storefront too, unless the paid period already ran out.
  const reinstated=await reinstateStoreAfterBan(env,user.id);
  await auditAdmin(env,actor,"customer_unbanned","customer",user.id,{store_id:reinstated?.store_id||"",store_status:reinstated?.store_status||"none"});
  return json({ok:true,banned:false,store_status:reinstated?.store_status||null});
 }
 return fail("الإجراء ده مش مدعوم في لوحة الأدمن.");
}
