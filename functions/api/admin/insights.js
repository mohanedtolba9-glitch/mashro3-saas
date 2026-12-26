import {json,fail,requireAdmin} from "../_lib.js";

const days=(value)=>{if(!value)return null;const t=Date.parse(String(value).replace(" ","T")+"Z");return Number.isFinite(t)?Math.max(0,Math.floor((Date.now()-t)/86400000)):null};
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const [stores,tickets,monthly]=await Promise.all([
  env.DB.prepare(`SELECT s.id store_id,s.name store_name,s.slug,s.plan,s.status,s.subscription_cycle,s.subscription_ends_at,s.monthly_price_egp,s.subscription_amount_egp,s.created_at,u.name owner_name,u.email owner_email,
   (SELECT COUNT(*) FROM products p WHERE p.store_id=s.id AND p.active=1) products_count,
   (SELECT COUNT(*) FROM orders o WHERE o.store_id=s.id) orders_count,
   (SELECT COUNT(*) FROM orders o WHERE o.store_id=s.id AND o.created_at>=datetime('now','-30 days')) orders_30d,
   (SELECT COALESCE(SUM(o.total),0) FROM orders o WHERE o.store_id=s.id AND o.created_at>=datetime('now','-30 days') AND COALESCE(o.payment_status,'unpaid')='paid') revenue_30d,
   (SELECT MAX(o.created_at) FROM orders o WHERE o.store_id=s.id) last_order_at,
   (SELECT COUNT(*) FROM support_tickets t WHERE t.store_id=s.id AND t.status!='resolved') open_tickets,
   (SELECT MAX(t.updated_at) FROM support_tickets t WHERE t.store_id=s.id) last_support_at
   FROM stores s JOIN users u ON u.id=s.owner_id WHERE NOT EXISTS (SELECT 1 FROM customer_account_archive_state archived WHERE archived.user_id=u.id) ORDER BY s.created_at DESC LIMIT 500`).all(),
  env.DB.prepare(`SELECT t.id,t.subject,t.priority,t.status,t.created_at,t.updated_at,s.name store_name,u.email owner_email,
   (SELECT MIN(m.created_at) FROM support_messages m WHERE m.ticket_id=t.id AND m.sender_type='admin') first_reply_at
   FROM support_tickets t JOIN stores s ON s.id=t.store_id JOIN users u ON u.id=t.owner_id
   WHERE t.status!='resolved' ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END,t.created_at ASC LIMIT 200`).all(),
  env.DB.prepare(`SELECT substr(created_at,1,7) month,COUNT(*) orders,COALESCE(SUM(total),0) revenue FROM orders WHERE COALESCE(payment_status,'unpaid')='paid' AND created_at>=datetime('now','-5 months') GROUP BY substr(created_at,1,7) ORDER BY month`).all()
 ]);
 const rows=stores.results||[],now=Date.now();
 const customers=rows.map(s=>{
  const age=days(s.last_order_at),end=Number(s.subscription_ends_at||0),remaining=end?Math.ceil((end-now)/86400000):30;
  let score=35;
  if(s.status==="active")score+=20;else score-=25;
  if(remaining>14)score+=15;else if(remaining>=0)score+=5;else score-=Math.min(25,Math.abs(remaining)*2);
  if(age===null)score-=8;else if(age<=7)score+=15;else if(age<=30)score+=7;else if(age>60)score-=15;
  score+=Math.min(10,Number(s.orders_30d||0)*2);
  score-=Math.min(25,Number(s.open_tickets||0)*8);
  score=Math.max(0,Math.min(100,score));
  const risk=score<35?"high":score<60?"medium":"low";
  return {...s,health_score:score,churn_risk:risk,days_since_order:age,days_to_expiry:remaining};
 }).sort((a,b)=>a.health_score-b.health_score);
 const totalMrr=rows.filter(s=>s.status==="active").reduce((sum,s)=>sum+(s.subscription_cycle==="yearly"?Number(s.subscription_amount_egp||s.monthly_price_egp||0)/12:Number(s.monthly_price_egp||0)),0);
 const expiring30=rows.filter(s=>s.status==="active"&&Number(s.subscription_ends_at||0)>now&&Number(s.subscription_ends_at||0)<=now+30*86400000);
 const revenue30=Number(rows.reduce((sum,s)=>sum+Number(s.revenue_30d||0),0));
 const sla=(tickets.results||[]).map(t=>{const created=Date.parse(String(t.created_at).replace(" ","T")+"Z"),reply=t.first_reply_at?Date.parse(String(t.first_reply_at).replace(" ","T")+"Z"):null,elapsed=Math.max(0,Math.floor(((reply||now)-created)/60000));const target=t.priority==="urgent"?30:t.priority==="high"?120:480;return {...t,response_minutes:elapsed,sla_minutes:target,sla_breached:elapsed>target}}).sort((a,b)=>Number(b.sla_breached)-Number(a.sla_breached)||b.response_minutes-a.response_minutes);
 return json({summary:{stores:rows.length,active:rows.filter(s=>s.status==="active").length,high_risk:customers.filter(s=>s.churn_risk==="high").length,expiring_30d:expiring30.length,estimated_mrr:Math.round(totalMrr),orders_revenue_30d:revenue30,sla_breached:sla.filter(t=>t.sla_breached).length},customers,expiring:expiring30.map(s=>({store_id:s.store_id,store_name:s.store_name,owner_email:s.owner_email,days_to_expiry:s.days_to_expiry})),sla_tickets:sla.slice(0,50),monthly:monthly.results||[]});
}
