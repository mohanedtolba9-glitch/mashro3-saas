import {json,fail,body,clean,requireAdmin} from "../../_lib.js";
const validPlans=["free","starter","pro","business"];
const defaults={free:"classic-white",starter:"urban-dark",pro:"royal-gold",business:"obsidian-luxe"};
export async function onRequestPatch({request,env,params}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const d=await body(request);
 if(!d||!["approved","rejected"].includes(d.decision))return fail("Choose approve or reject");
 const row=await env.DB.prepare("SELECT id,store_id,owner_id,requested_plan,status FROM plan_change_requests WHERE id=?").bind(params.id).first();
 if(!row)return fail("Plan change request not found",404);
 if(row.status!=="pending")return fail("This request has already been reviewed",409);
 const now=Date.now(),note=clean(d.admin_note,500);
 if(d.decision==="approved"){
  if(!validPlans.includes(row.requested_plan))return fail("Invalid requested plan");
  const plan=await env.DB.prepare("SELECT is_active,monthly_price FROM plans WHERE code=?").bind(row.requested_plan).first();
  if(!plan?.is_active&&row.requested_plan!=="free")return fail("This plan is no longer available");
  if(Number(plan?.monthly_price||0)>0){
   const paid=await env.DB.prepare("SELECT id FROM plan_payment_intents WHERE id=? AND store_id=? AND owner_id=? AND requested_plan=? AND status='completed'").bind(row.id,row.store_id,row.owner_id,row.requested_plan).first();
   if(!paid)return fail("Cannot approve a paid plan without a verified matching payment",409);
  }
  const tier=validPlans.indexOf(row.requested_plan);
  const now=Date.now();
  const updated=await env.DB.prepare("UPDATE stores SET plan=?,theme_id=CASE WHEN CASE WHEN theme_id IN ('classic-white','minimal-sand','clean-blue') THEN 0 WHEN theme_id IN ('urban-dark','botanical') THEN 1 WHEN theme_id IN ('royal-gold','ocean-glass') THEN 2 ELSE 3 END<=? THEN theme_id ELSE ? END,subscription_started_at=?,subscription_ends_at=?,status='active' WHERE id=?").bind(row.requested_plan,tier,defaults[row.requested_plan],now,now+30*24*60*60*1000,row.store_id).run();
  if(!updated.meta.changes)return fail("Store not found",404);
 }
 await env.DB.prepare("UPDATE plan_change_requests SET status=?,admin_note=?,decided_at=? WHERE id=? AND status='pending'").bind(d.decision,note,now,row.id).run();
 if(d.decision==="approved")await env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(row.owner_id).run();
 return json({ok:true,status:d.decision});
}
