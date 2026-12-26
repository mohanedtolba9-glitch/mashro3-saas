import {json,fail,requireAdmin} from "../../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",403);
 try{const rows=await env.DB.prepare("SELECT r.id,r.request_type,r.store_id,r.owner_id,r.reason,r.status,r.requested_by_agent_id,r.requested_by_email,r.created_at,r.decided_by_email,r.decided_at,r.applied_at,r.decision_reason,s.name store_name,s.slug,s.status store_status,s.plan,u.name owner_name,u.email owner_email FROM support_owner_action_requests r JOIN stores s ON s.id=r.store_id JOIN users u ON u.id=r.owner_id ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END,r.created_at DESC LIMIT 300").all();;return json({requests:rows.results||[]});}catch(error){console.error("Support owner requests unavailable",error?.message||error);return fail("Support approval storage is not initialized. Apply migration 0037 to the isolated Preview database.",503)}
}
