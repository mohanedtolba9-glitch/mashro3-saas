import {json,fail,body,clean,requireAdmin,auditAdmin} from "../_lib.js";
import {archiveAccount} from "../_archive.js";
const plans=["free","starter","pro","business"];
const themeAccess={"classic-white":0,"minimal-sand":0,"clean-blue":0,"urban-dark":1,"botanical":1,"royal-gold":2,"ocean-glass":2,"obsidian-luxe":3,"midnight-violet":3,"emerald-elite":3};
const tierAccess={free:0,starter:1,pro:2,business:3};
const planThemes={free:"classic-white",starter:"urban-dark",pro:"royal-gold",business:"obsidian-luxe"};
function addMonths(timestamp,months){const d=new Date(timestamp),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));return d.getTime();}
export async function onRequestPatch({request,env,params}) {
 const actor=await requireAdmin(request,env);if(!actor)return fail("لازم تسجيل دخول الأدمن الأول.",401);
 try {
 const d=await body(request); if(!d) return fail("الطلب غير صالح.");
 if(d.pause_days!==undefined){
  const days=Number(d.pause_days);
  if(!Number.isInteger(days)||days<1||days>30)return fail("مدة الإيقاف المؤقت لازم تكون من يوم لـ 30 يوم.");
  const current=await env.DB.prepare("SELECT id,status,subscription_pause_until FROM stores WHERE id=?").bind(params.id).first();
  if(!current)return fail("المتجر غير موجود.",404);
  if(current.status!=="active"||current.subscription_pause_until)return fail("الإيقاف المؤقت للمتاجر الشغالة اللي مش موقوفة مؤقتًا بس.",409);
  const now=Date.now(),until=now+days*24*60*60*1000;
  await env.DB.prepare("UPDATE stores SET status='suspended',subscription_paused_at=?,subscription_pause_until=?,suspension_reason='',suspended_at=?,suspended_by=? WHERE id=? AND status='active'").bind(now,until,now,actor.email||"",params.id).run();
  await env.DB.prepare("DELETE FROM sessions WHERE user_id=(SELECT owner_id FROM stores WHERE id=?)").bind(params.id).run();
 }
 if(d.resume===true){
  const current=await env.DB.prepare("SELECT id,status,subscription_ends_at,subscription_paused_at,subscription_pause_until FROM stores WHERE id=?").bind(params.id).first();
  if(!current)return fail("المتجر غير موجود.",404);
  if(!current.subscription_pause_until)return fail("المتجر ده مش موقوف مؤقتًا.",409);
  // Resuming early keeps the paid time whole: the term is pushed forward by exactly the
  // time the store spent paused, the same way the automatic resume at pause expiry does.
  const now=Date.now(),pausedAt=Number(current.subscription_paused_at||now),pausedUntil=Number(current.subscription_pause_until);
  const elapsed=Math.max(0,Math.min(now,pausedUntil)-pausedAt);
  await env.DB.prepare("UPDATE stores SET status='active',subscription_ends_at=COALESCE(subscription_ends_at,?)+?,subscription_paused_at=NULL,subscription_pause_until=NULL,suspension_reason='',suspended_at=NULL,suspended_by='' WHERE id=?").bind(now,elapsed,params.id).run();
  await auditAdmin(env,actor,"store_resumed","store",params.id,{paused_until:pausedUntil,extended_ms:elapsed});
 }
 if(d.telegram_chat_id!==undefined){const chat=String(d.telegram_chat_id||"").trim();if(chat&&!/^-?[0-9]{1,20}$/.test(chat))return fail("اكتب Chat ID صحيح لتيليجرام (أرقام بس، ويمكن تبدأ بعلامة -).");const saved=await env.DB.prepare("UPDATE stores SET telegram_chat_id=? WHERE id=?").bind(chat,params.id).run();if(!saved.meta?.changes)return fail("المتجر غير موجود.",404);}
 if(d.plan!==undefined){
  if(!plans.includes(d.plan))return fail("الباقة غير صالحة.");
  const p=await env.DB.prepare("SELECT is_active,monthly_price FROM plans WHERE code=?").bind(d.plan).first();
  if(!p?.is_active&&d.plan!=="free")return fail("الباقة دي مش متاحة دلوقتي.",400);
  const store=await env.DB.prepare("SELECT id,owner_id,plan,theme_id FROM stores WHERE id=?").bind(params.id).first();
  if(!store)return fail("المتجر غير موجود.",404);
  if(store.plan!==d.plan){
   // A plan change only changes what the merchant pays and can use. It must not hand out
   // a fresh month, reactivate a suspended store, or throw away the theme the merchant
   // chose: theme_id is kept whenever the new plan still allows it, and subscription
   // dates stay with the renewal and billing paths that own them.
   const allowed=tierAccess[d.plan]??0;
   const keepTheme=store.theme_id&&Object.prototype.hasOwnProperty.call(themeAccess,store.theme_id)&&themeAccess[store.theme_id]<=allowed;
   const theme=keepTheme?store.theme_id:planThemes[d.plan];
   const price=d.plan==="free"?99:Number(p.monthly_price||0);
   const changed=await env.DB.prepare("UPDATE stores SET plan=?,monthly_price_egp=?,subscription_cycle='monthly',subscription_amount_egp=?,theme_id=? WHERE id=? AND plan=?").bind(d.plan,price,price,theme,params.id,store.plan).run();
   if(!changed.meta.changes)return fail("الباقة ما اتغيرتش. حدّث قايمة المتاجر وجرّب تاني.",409);
   await auditAdmin(env,actor,"store_plan_changed","store",params.id,{from_plan:store.plan,to_plan:d.plan,theme_kept:keepTheme,theme_id:theme,previous_theme_id:store.theme_id||""});
  }
 }
 if(d.subscription_started_at!==undefined||d.subscription_ends_at!==undefined||d.subscription_cycle!==undefined){
  const current=await env.DB.prepare("SELECT subscription_started_at,subscription_ends_at,subscription_cycle,monthly_price_egp FROM stores WHERE id=?").bind(params.id).first();
  if(!current)return fail("المتجر غير موجود.",404);
  const start=d.subscription_started_at===undefined?Number(current.subscription_started_at||Date.now()):Number(d.subscription_started_at);
  const end=d.subscription_ends_at===undefined?Number(current.subscription_ends_at||addMonths(start,1)):Number(d.subscription_ends_at);
  const cycle=d.subscription_cycle===undefined?(current.subscription_cycle||"monthly"):String(d.subscription_cycle);
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end-start>5*366*24*60*60*1000||!["monthly","yearly"].includes(cycle))return fail("تواريخ الاشتراك ودورة الفوترة مش صحيحة.");
  const billedAmount=cycle==="yearly"?Math.round(Number(current.monthly_price_egp||99)*12*.7):Number(current.monthly_price_egp||99);
  const updated=await env.DB.prepare("UPDATE stores SET subscription_started_at=?,subscription_ends_at=?,subscription_cycle=?,subscription_amount_egp=?,status=CASE WHEN ?=1 THEN 'active' ELSE status END WHERE id=?").bind(start,end,cycle,billedAmount,d.reactivate===true?1:0,params.id).run();
  if(!updated.meta.changes)return fail("المتجر غير موجود.",404);
 }
 if(d.monthly_price_egp!==undefined){const price=Number(d.monthly_price_egp);if(!Number.isSafeInteger(price)||price<0||price>10000000)return fail("سعر الاشتراك الشهري لازم يكون رقم صحيح بالجنيه من 0 لـ 10,000,000.");const current=await env.DB.prepare("SELECT subscription_cycle FROM stores WHERE id=?").bind(params.id).first();if(!current)return fail("المتجر غير موجود.",404);const billed=current.subscription_cycle==="yearly"?Math.round(price*12*.7):price;const r=await env.DB.prepare("UPDATE stores SET monthly_price_egp=?,subscription_amount_egp=? WHERE id=?").bind(price,billed,params.id).run();if(!r.meta.changes)return fail("المتجر غير موجود.",404);}
 if(d.renew===true){const now=Date.now();const store=await env.DB.prepare("SELECT subscription_ends_at,monthly_price_egp FROM stores WHERE id=?").bind(params.id).first();if(!store)return fail("المتجر غير موجود.",404);const start=Math.max(now,Number(store.subscription_ends_at||0)),price=Number(store.monthly_price_egp||99);await env.DB.prepare("UPDATE stores SET subscription_started_at=?,subscription_ends_at=?,subscription_cycle='monthly',subscription_amount_egp=?,status='active',subscription_paused_at=NULL,subscription_pause_until=NULL,suspension_reason='',suspended_at=NULL,suspended_by='' WHERE id=?").bind(start,addMonths(start,1),price,params.id).run();await env.DB.prepare("DELETE FROM sessions WHERE user_id=(SELECT owner_id FROM stores WHERE id=?)").bind(params.id).run();}
 if(d.status!==undefined){
  if(!["active","suspended"].includes(d.status))return fail("حالة المتجر غير صالحة.");
  const reason=clean(d.reason,300);
  if(d.status==="active"){
   const s=await env.DB.prepare("SELECT id,status,plan,subscription_ends_at,subscription_paused_at,subscription_pause_until FROM stores WHERE id=?").bind(params.id).first();
   if(!s)return fail("المتجر غير موجود.",404);
   /* A free store has no end date at all, and neither does a one-time plan: NULL means
    * "never expires". Reading it as a number made 0 + 5 days sit in the past, so a free
    * store an administrator had stopped could never be switched back on, and the answer
    * was an English message about a subscription that store does not have. The rule here
    * now matches resolveStorePause and reinstateStoreAfterBan: only a store with a real
    * end date, on a plan that actually expires, can be refused for expiry. */
   const endsAt=s.subscription_ends_at===null||s.subscription_ends_at===undefined?null:Number(s.subscription_ends_at);
   const planExpires=String(s.plan||"")!=="free";
   const expired=planExpires&&endsAt!==null&&Number.isFinite(endsAt)&&endsAt+5*24*60*60*1000<Date.now();
   if(expired)return fail("اشتراك المتجر ده منتهي: المدة وفترة السماح خلصوا. جدّد الاشتراك الأول، وبعد كده فعّله تاني.",403);
   // Activating must clear a pending pause as well: a store with a pause window in the
   // future still returns 404 from getPublicStore, so the panel used to show a green
   // active pill on a storefront that stayed offline. The paused time is added back.
   const now=Date.now(),pausedAt=Number(s.subscription_paused_at||now),pauseUntil=Number(s.subscription_pause_until||0);
   const extend=pauseUntil?Math.max(0,Math.min(now,pauseUntil)-pausedAt):0;
   await env.DB.prepare("UPDATE stores SET status='active',subscription_ends_at=CASE WHEN ?>0 THEN COALESCE(subscription_ends_at,?)+? ELSE subscription_ends_at END,subscription_paused_at=NULL,subscription_pause_until=NULL,suspension_reason='',suspended_at=NULL,suspended_by='' WHERE id=?").bind(extend,now,extend,params.id).run();
  }else{
   const now=Date.now();
   const updated=await env.DB.prepare("UPDATE stores SET status='suspended',suspension_reason=?,suspended_at=?,suspended_by=? WHERE id=?").bind(reason||"admin_suspended",now,actor.email||"",params.id).run();
   if(!updated.meta.changes)return fail("المتجر غير موجود.",404);
   await env.DB.prepare("DELETE FROM sessions WHERE user_id=(SELECT owner_id FROM stores WHERE id=?)").bind(params.id).run();
  }
 }
 await auditAdmin(env,actor,"store_updated","store",params.id,{fields:Object.keys(d),plan:d.plan,status:d.status,reason:d.reason,resume:d.resume===true,renew:d.renew===true});
 return json({ok:true});
 } catch(error) {
  console.error("Admin store update failed",error);
  return fail("مش قادرين نحدّث المتجر دلوقتي. جرّب تاني، ولو المشكلة كمّلت كلّم دعم المنصة.",500);
 }
}
export async function onRequestDelete({request,env,params}) {
 const actor=await requireAdmin(request,env);if(!actor)return fail("لازم تسجيل دخول الأدمن الأول.",401);
 // Hard delete used to run DELETE FROM users and let the schema cascade take the store,
 // every product, every order and every order line with no way back. Nothing is destroyed
 // here any more: the account is archived (snapshot kept, storefront offline, owner signed
 // out) and only when the caller repeats the store's own URL slug, so a misclick cannot
 // wipe a merchant's history.
 const store=await env.DB.prepare("SELECT id,slug,owner_id FROM stores WHERE id=?").bind(params.id).first();
 if(!store)return fail("المتجر غير موجود.",404);
 const confirm=clean(new URL(request.url).searchParams.get("confirm"),120);
 if(confirm!==store.slug)return fail("الحذف النهائي متوقف. اكتب رابط المتجر (slug) في خانة التأكيد لو عايز تأرشف الحساب بدل ما تحذفه.",409);
 const result=await archiveAccount(env,actor,store.owner_id);
 if(result.error)return fail(result.error,result.status);
 await auditAdmin(env,actor,"store_archived_not_deleted","store",params.id,{owner_id:store.owner_id,retained_tables:Object.keys(result.snapshot||{})});
 return json({ok:true,archived:true,deleted:false,store_id:params.id});
}
