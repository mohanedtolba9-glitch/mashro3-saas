import {json,fail,body,requireAdmin,auditAdmin} from "../_lib.js";
const plans=["free","starter","pro","business"];
function addMonths(timestamp,months){const d=new Date(timestamp),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+months);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));return d.getTime();}
export async function onRequestPatch({request,env,params}) {
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 try {
 const d=await body(request); if(!d) return fail("Invalid request");
 if(d.pause_days!==undefined){
  const days=Number(d.pause_days);
  if(!Number.isInteger(days)||days<1||days>30)return fail("Pause duration must be between 1 and 30 days");
  const current=await env.DB.prepare("SELECT id,status,subscription_pause_until FROM stores WHERE id=?").bind(params.id).first();
  if(!current)return fail("Store not found",404);
  if(current.status!=="active"||current.subscription_pause_until)return fail("Only an active, unpaused store can be paused",409);
  const now=Date.now(),until=now+days*24*60*60*1000;
  await env.DB.prepare("UPDATE stores SET status='suspended',subscription_paused_at=?,subscription_pause_until=? WHERE id=? AND status='active'").bind(now,until,params.id).run();
  await env.DB.prepare("DELETE FROM sessions WHERE user_id=(SELECT owner_id FROM stores WHERE id=?)").bind(params.id).run();
 }
 if(d.telegram_chat_id!==undefined){const chat=String(d.telegram_chat_id||"").trim();if(chat&&!/^-?[0-9]{1,20}$/.test(chat))return fail("Enter a valid Telegram Chat ID");const saved=await env.DB.prepare("UPDATE stores SET telegram_chat_id=? WHERE id=?").bind(chat,params.id).run();if(!saved.meta?.changes)return fail("Store not found",404);}
 if(d.plan!==undefined){
  if(!plans.includes(d.plan))return fail("Invalid plan");
  const p=await env.DB.prepare("SELECT is_active,monthly_price FROM plans WHERE code=?").bind(d.plan).first();
  if(!p?.is_active&&d.plan!=="free")return fail("This plan is not available",400);
  const store=await env.DB.prepare("SELECT id,owner_id,plan FROM stores WHERE id=?").bind(params.id).first();
  if(!store)return fail("Store not found",404);
  if(store.plan!==d.plan){
   const now=Date.now();
   const changed=await env.DB.prepare("UPDATE stores SET plan=?,monthly_price_egp=?,subscription_cycle='monthly',subscription_amount_egp=?,theme_id=CASE ? WHEN 'free' THEN 'classic-white' WHEN 'starter' THEN 'urban-dark' WHEN 'pro' THEN 'royal-gold' ELSE 'obsidian-luxe' END,subscription_started_at=?,subscription_ends_at=?,status='active' WHERE id=? AND plan=?").bind(d.plan,(d.plan==="free"?99:Number(p.monthly_price||0)),(d.plan==="free"?99:Number(p.monthly_price||0)),d.plan,now,addMonths(now,1),params.id,store.plan).run();
   if(!changed.meta.changes)return fail("Plan was not changed. Refresh the store list and try again.",409);
  }
 }
 if(d.subscription_started_at!==undefined||d.subscription_ends_at!==undefined||d.subscription_cycle!==undefined){
  const current=await env.DB.prepare("SELECT subscription_started_at,subscription_ends_at,subscription_cycle,monthly_price_egp FROM stores WHERE id=?").bind(params.id).first();
  if(!current)return fail("Store not found",404);
  const start=d.subscription_started_at===undefined?Number(current.subscription_started_at||Date.now()):Number(d.subscription_started_at);
  const end=d.subscription_ends_at===undefined?Number(current.subscription_ends_at||addMonths(start,1)):Number(d.subscription_ends_at);
  const cycle=d.subscription_cycle===undefined?(current.subscription_cycle||"monthly"):String(d.subscription_cycle);
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end-start>5*366*24*60*60*1000||!["monthly","yearly"].includes(cycle))return fail("Enter valid subscription dates and billing cycle");
  const billedAmount=cycle==="yearly"?Math.round(Number(current.monthly_price_egp||99)*12*.7):Number(current.monthly_price_egp||99);
  const updated=await env.DB.prepare("UPDATE stores SET subscription_started_at=?,subscription_ends_at=?,subscription_cycle=?,subscription_amount_egp=?,status=CASE WHEN ?=1 THEN 'active' ELSE status END WHERE id=?").bind(start,end,cycle,billedAmount,d.reactivate===true?1:0,params.id).run();
  if(!updated.meta.changes)return fail("Store not found",404);
 }
 if(d.monthly_price_egp!==undefined){const price=Number(d.monthly_price_egp);if(!Number.isSafeInteger(price)||price<0||price>10000000)return fail("Monthly account price must be a whole EGP amount between 0 and 10000000");const current=await env.DB.prepare("SELECT subscription_cycle FROM stores WHERE id=?").bind(params.id).first();if(!current)return fail("Store not found",404);const billed=current.subscription_cycle==="yearly"?Math.round(price*12*.7):price;const r=await env.DB.prepare("UPDATE stores SET monthly_price_egp=?,subscription_amount_egp=? WHERE id=?").bind(price,billed,params.id).run();if(!r.meta.changes)return fail("Store not found",404);}
 if(d.renew===true){const now=Date.now();const store=await env.DB.prepare("SELECT subscription_ends_at,monthly_price_egp FROM stores WHERE id=?").bind(params.id).first();if(!store)return fail("Store not found",404);const start=Math.max(now,Number(store.subscription_ends_at||0)),price=Number(store.monthly_price_egp||99);await env.DB.prepare("UPDATE stores SET subscription_started_at=?,subscription_ends_at=?,subscription_cycle='monthly',subscription_amount_egp=?,status='active' WHERE id=?").bind(start,addMonths(start,1),price,params.id).run();await env.DB.prepare("DELETE FROM sessions WHERE user_id=(SELECT owner_id FROM stores WHERE id=?)").bind(params.id).run();}
 if(d.status!==undefined){if(!["active","suspended"].includes(d.status))return fail("Invalid status");if(d.status==="active"){const s=await env.DB.prepare("SELECT subscription_ends_at FROM stores WHERE id=?").bind(params.id).first();if(!s)return fail("Store not found",404);if(Number(s.subscription_ends_at||0)+5*24*60*60*1000<Date.now())return fail("Subscription expired. Renew the store before activating it.",403)}await env.DB.prepare("UPDATE stores SET status=? WHERE id=?").bind(d.status,params.id).run();if(d.status==="suspended")await env.DB.prepare("DELETE FROM sessions WHERE user_id=(SELECT owner_id FROM stores WHERE id=?)").bind(params.id).run();}
 await auditAdmin(env,actor,"store_updated","store",params.id,{fields:Object.keys(d),plan:d.plan,status:d.status,renew:d.renew===true});
 return json({ok:true});
 } catch(error) {
  console.error("Admin store update failed",error);
  return fail("Unable to update this store. Please retry or contact platform support.",500);
 }
}
export async function onRequestDelete({request,env,params}) {
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const r=await env.DB.prepare("DELETE FROM users WHERE id=(SELECT owner_id FROM stores WHERE id=?)").bind(params.id).run();
 if(!r.meta.changes)return fail("Store not found",404);
 await auditAdmin(env,actor,"store_deleted","store",params.id);
 return json({ok:true});
}
