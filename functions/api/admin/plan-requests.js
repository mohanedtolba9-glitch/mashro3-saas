import {json,fail,requireAdmin} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const rows=await env.DB.prepare("SELECT r.*,i.amount_egp payment_amount,i.status payment_status,i.completed_at payment_completed_at,COALESCE(NULLIF(r.current_plan,''),s.plan) display_current_plan,COALESCE(NULLIF(r.requested_plan,''),'غير محدد') display_requested_plan,s.name store_name,s.slug,s.plan actual_plan,u.name owner_name,u.email owner_email FROM plan_change_requests r LEFT JOIN plan_payment_intents i ON i.id=r.id JOIN stores s ON s.id=r.store_id JOIN users u ON u.id=r.owner_id ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END,r.created_at DESC LIMIT 200").all();
 const intents=await env.DB.prepare("SELECT i.id,i.store_id,i.owner_id,i.current_plan,i.requested_plan,i.amount_egp,i.status payment_status,i.created_at,i.completed_at,s.name store_name,s.slug,u.name owner_name,u.email owner_email,r.id request_id,r.status request_status FROM plan_payment_intents i JOIN stores s ON s.id=i.store_id JOIN users u ON u.id=i.owner_id LEFT JOIN plan_change_requests r ON r.id=i.id ORDER BY CASE i.status WHEN 'pending' THEN 0 WHEN 'completed' THEN 1 ELSE 2 END,i.created_at DESC LIMIT 200").all();
 return json({requests:rows.results||[],payment_intents:intents.results||[]});
}
