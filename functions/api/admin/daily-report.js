import {json,fail,requireAdmin} from "../_lib.js";

export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const [signups,orders,tickets,paidPlans,renewals,expiring,failedPayments]=await Promise.all([
  env.DB.prepare("SELECT COUNT(*) total FROM stores WHERE created_at>=datetime('now','-1 day')").first(),
  env.DB.prepare("SELECT COUNT(*) total,COALESCE(SUM(total),0) gross FROM orders WHERE created_at>=datetime('now','-1 day')").first(),
  env.DB.prepare("SELECT COUNT(*) total FROM support_tickets WHERE created_at>=datetime('now','-1 day')").first(),
  env.DB.prepare("SELECT COUNT(*) total,COALESCE(SUM(amount_egp),0) amount FROM plan_payment_intents WHERE status='completed' AND completed_at>=?").bind(Date.now()-86400000).first(),
  env.DB.prepare("SELECT COUNT(*) total,COALESCE(SUM(amount_egp),0) amount FROM renewal_requests WHERE status='approved' AND decided_at>=?").bind(Date.now()-86400000).first(),
  env.DB.prepare("SELECT COUNT(*) total FROM stores WHERE status='active' AND subscription_ends_at>? AND subscription_ends_at<=?").bind(Date.now(),Date.now()+7*86400000).first(),
  env.DB.prepare("SELECT COUNT(*) total FROM plan_payment_intents WHERE status IN ('failed','expired') AND created_at>=datetime('now','-1 day')").first()
 ]);
 const [risks,urgent]=await Promise.all([
  env.DB.prepare("SELECT s.id,s.name,s.plan,u.email,(SELECT MAX(o.created_at) FROM orders o WHERE o.store_id=s.id) last_order_at,(SELECT COUNT(*) FROM support_tickets t WHERE t.store_id=s.id AND t.status!='resolved') open_tickets FROM stores s JOIN users u ON u.id=s.owner_id WHERE s.status='active' AND (s.subscription_ends_at<=? OR NOT EXISTS(SELECT 1 FROM orders o WHERE o.store_id=s.id AND o.created_at>=datetime('now','-30 days'))) ORDER BY s.subscription_ends_at ASC LIMIT 10").bind(Date.now()+14*86400000).all(),
  env.DB.prepare("SELECT t.id,t.subject,t.priority,t.created_at,s.name store_name FROM support_tickets t JOIN stores s ON s.id=t.store_id WHERE t.status!='resolved' AND t.priority IN ('urgent','high') ORDER BY CASE t.priority WHEN 'urgent' THEN 0 ELSE 1 END,t.created_at ASC LIMIT 10").all()
 ]);
 return json({generated_at:new Date().toISOString(),period_hours:24,summary:{new_stores:Number(signups?.total||0),new_orders:Number(orders?.total||0),order_gross:Number(orders?.gross||0),support_tickets:Number(tickets?.total||0),verified_plan_payments:Number(paidPlans?.total||0),plan_payment_amount:Number(paidPlans?.amount||0),approved_renewals:Number(renewals?.total||0),renewal_amount:Number(renewals?.amount||0),subscriptions_expiring_7d:Number(expiring?.total||0),failed_or_expired_payments:Number(failedPayments?.total||0)},at_risk_customers:risks.results||[],priority_tickets:urgent.results||[]});
}
