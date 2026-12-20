import {json,fail,requireAdmin} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const rows=await env.DB.prepare("SELECT r.*,i.amount_egp payment_amount,i.status payment_status,i.completed_at payment_completed_at,COALESCE(NULLIF(r.current_plan,''),s.plan) display_current_plan,COALESCE(NULLIF(r.requested_plan,''),'غير محدد') display_requested_plan,s.name store_name,s.slug,s.plan actual_plan,u.name owner_name,u.email owner_email FROM plan_change_requests r LEFT JOIN plan_payment_intents i ON i.id=r.id JOIN stores s ON s.id=r.store_id JOIN users u ON u.id=r.owner_id ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END,r.created_at DESC LIMIT 200").all();
 return json({requests:rows.results||[]});
}
