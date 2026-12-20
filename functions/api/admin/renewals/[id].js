import {json,fail,body,clean,requireAdmin} from "../../_lib.js";

export async function onRequestPatch({request,env,params}) {
  if(!await requireAdmin(request,env)) return fail("Administrator sign-in required",401);
  const d=await body(request);
  if(!d || !["approved","rejected"].includes(d.decision)) return fail("Choose approve or reject");
  const row=await env.DB.prepare("SELECT id,store_id,owner_id,status FROM renewal_requests WHERE id=?").bind(params.id).first();
  if(!row) return fail("Renewal request not found",404);
  if(row.status!=="pending") return fail("This request has already been reviewed",409);
  const now=Date.now();
  if(d.decision==="approved") {
    const store=await env.DB.prepare("SELECT subscription_ends_at FROM stores WHERE id=?").bind(row.store_id).first();
    if(!store) return fail("Store not found",404);
    const start=Math.max(now,Number(store.subscription_ends_at||0));
    const end=start+30*24*60*60*1000;
    await env.DB.batch([
      env.DB.prepare("UPDATE stores SET subscription_started_at=?,subscription_ends_at=?,status='active' WHERE id=?").bind(start,end,row.store_id),
      env.DB.prepare("UPDATE renewal_requests SET status='approved',decided_at=?,applied_at=? WHERE id=? AND status='pending'").bind(now,now,row.id),
      env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(row.owner_id)
    ]);
    return json({ok:true,status:"approved",subscription_ends_at:end});
  }
  const reason=clean(d.reason,500);
  await env.DB.prepare("UPDATE renewal_requests SET status='rejected',decided_at=? WHERE id=? AND status='pending'").bind(now,row.id).run();
  return json({ok:true,status:"rejected",reason});
}
