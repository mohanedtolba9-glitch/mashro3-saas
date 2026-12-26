import {json,fail,requireAdmin} from "../_lib.js";
import {expireStaleIntents} from "../_plan-payments.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 /* Clear abandoned checkouts first so the review queue never shows an intent the
  * merchant can no longer complete as if it were still live. */
 await expireStaleIntents(env).catch(()=>0);
 const rows=await env.DB.prepare("SELECT r.*,i.amount_egp payment_amount,i.status payment_status,i.stage payment_stage,COALESCE(NULLIF(r.current_plan,''),s.plan) display_current_plan,COALESCE(NULLIF(r.requested_plan,''),'غير محدد') display_requested_plan,s.name store_name,s.slug,s.plan actual_plan,u.name owner_name,u.email owner_email FROM plan_change_requests r LEFT JOIN plan_payment_intents i ON i.id=r.id JOIN stores s ON s.id=r.store_id JOIN users u ON u.id=r.owner_id ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END,r.created_at DESC LIMIT 200").all();
 const intents=await env.DB.prepare("SELECT i.id,i.store_id,i.owner_id,i.current_plan,i.requested_plan,i.amount_egp,i.billing_cycle,i.duration_months,i.status payment_status,i.stage,i.created_at,i.completed_at,i.submitted_at,i.reviewed_at,i.reported_amount_egp,i.paid_amount_egp,i.payment_method,i.review_note,i.proof_id,i.expires_at,s.name store_name,s.slug,u.name owner_name,u.email owner_email,r.id request_id,r.status request_status FROM plan_payment_intents i JOIN stores s ON s.id=i.store_id JOIN users u ON u.id=i.owner_id LEFT JOIN plan_change_requests r ON r.id=i.id ORDER BY CASE i.stage WHEN 'awaiting_review' THEN 0 WHEN 'created' THEN 1 ELSE 2 END,i.created_at DESC LIMIT 200").all();
 const payments=(intents.results||[]).map(row=>({
  ...row,
  amount_egp:Number(row.amount_egp||0),
  reported_amount_egp:row.reported_amount_egp===null||row.reported_amount_egp===undefined?null:Number(row.reported_amount_egp),
  amount_mismatch:row.reported_amount_egp!==null&&row.reported_amount_egp!==undefined&&Number(row.reported_amount_egp)!==Number(row.amount_egp),
  proof_url:row.proof_id?"/api/admin/plan-payments/"+row.id+"/proof":null
 }));
 return json({requests:rows.results||[],payment_intents:payments});
}
