import {json,fail,body,requireAdmin} from "../_lib.js";
const plans=["free","starter","pro","business"];
export async function onRequestPatch({request,env,params}) {
 if(!await requireAdmin(request,env)) return fail("Administrator sign-in required",401);
 try {
 const d=await body(request); if(!d) return fail("Invalid request");
 if(d.plan!==undefined){
  if(!plans.includes(d.plan))return fail("Invalid plan");
  const p=await env.DB.prepare("SELECT is_active FROM plans WHERE code=?").bind(d.plan).first();
  if(!p?.is_active&&d.plan!=="free")return fail("This plan is not available",400);
  const store=await env.DB.prepare("SELECT id,owner_id,plan FROM stores WHERE id=?").bind(params.id).first();
  if(!store)return fail("Store not found",404);
  if(store.plan!==d.plan){
   const defaults={free:"classic-white",starter:"urban-dark",pro:"royal-gold",business:"obsidian-luxe"};
   const tier=plans.indexOf(d.plan);
   const now=Date.now();
   const changed=await env.DB.prepare("UPDATE stores SET plan=?,theme_id=CASE WHEN CASE WHEN theme_id IN ('classic-white','minimal-sand','clean-blue') THEN 0 WHEN theme_id IN ('urban-dark','botanical') THEN 1 WHEN theme_id IN ('royal-gold','ocean-glass') THEN 2 ELSE 3 END<=? THEN theme_id ELSE ? END,subscription_started_at=?,subscription_ends_at=?,status='active' WHERE id=? AND plan=?").bind(d.plan,tier,defaults[d.plan],now,now+30*24*60*60*1000,params.id,store.plan).run();
   if(!changed.meta.changes)return fail("Plan was not changed. Refresh the store list and try again.",409);
   await env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(store.owner_id).run();
  }
 }
 if(d.monthly_price_egp!==undefined){const price=Number(d.monthly_price_egp);if(!Number.isSafeInteger(price)||price<0||price>10000000)return fail("Monthly account price must be a whole EGP amount between 0 and 10000000");const r=await env.DB.prepare("UPDATE stores SET monthly_price_egp=? WHERE id=?").bind(price,params.id).run();if(!r.meta.changes)return fail("Store not found",404);}
 if(d.renew===true){const now=Date.now();const store=await env.DB.prepare("SELECT subscription_ends_at FROM stores WHERE id=?").bind(params.id).first();if(!store)return fail("Store not found",404);const start=Math.max(now,Number(store.subscription_ends_at||0));await env.DB.prepare("UPDATE stores SET subscription_started_at=?,subscription_ends_at=?,status='active' WHERE id=?").bind(start,start+30*24*60*60*1000,params.id).run();await env.DB.prepare("DELETE FROM sessions WHERE user_id=(SELECT owner_id FROM stores WHERE id=?)").bind(params.id).run();}
 if(d.status!==undefined){if(!["active","suspended"].includes(d.status))return fail("Invalid status");if(d.status==="active"){const s=await env.DB.prepare("SELECT subscription_ends_at FROM stores WHERE id=?").bind(params.id).first();if(!s)return fail("Store not found",404);if(Number(s.subscription_ends_at||0)+5*24*60*60*1000<Date.now())return fail("Subscription expired. Renew the store before activating it.",403)}await env.DB.prepare("UPDATE stores SET status=? WHERE id=?").bind(d.status,params.id).run();if(d.status==="suspended")await env.DB.prepare("DELETE FROM sessions WHERE user_id=(SELECT owner_id FROM stores WHERE id=?)").bind(params.id).run();}
 return json({ok:true});
 } catch(error) {
  console.error("Admin store update failed",error);
  return fail("Admin store update failed: "+String(error?.message||error),500);
 }
}
export async function onRequestDelete({request,env,params}) {
 if(!await requireAdmin(request,env)) return fail("Administrator sign-in required",401);
 const r=await env.DB.prepare("DELETE FROM users WHERE id=(SELECT owner_id FROM stores WHERE id=?)").bind(params.id).run();
 if(!r.meta.changes)return fail("Store not found",404);
 return json({ok:true});
}
