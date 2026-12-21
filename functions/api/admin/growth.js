import {json,fail,requireAdmin} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const queries=[
  ["links","SELECT COUNT(*) total, SUM(CASE WHEN is_active=1 THEN 1 ELSE 0 END) active FROM marketing_links"],
  ["visits","SELECT COUNT(*) total FROM marketing_events WHERE event_type='visit'"],
  ["signups","SELECT COUNT(*) total FROM marketing_events WHERE event_type='signup'"],
  ["checkouts","SELECT COUNT(*) total FROM marketing_events WHERE event_type='checkout_started'"],
  ["orders","SELECT COUNT(*) total FROM marketing_events WHERE event_type='order_completed'"],
  ["carts","SELECT COUNT(*) total, SUM(CASE WHEN status='open' THEN 1 ELSE 0 END) open, SUM(CASE WHEN status='recovered' THEN 1 ELSE 0 END) recovered FROM abandoned_carts"],
  ["campaigns","SELECT COUNT(*) total, SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) active FROM marketing_campaigns"],
  ["loyalty","SELECT COUNT(*) accounts, COALESCE(SUM(points_balance),0) points FROM storefront_loyalty_accounts"]
 ];
 const results=await Promise.all(queries.map(async([key,sql])=>{try{return [key,await env.DB.prepare(sql).first()||{}]}catch{return [key,{}]}}));
 const stats=Object.fromEntries(results);
 const top=await env.DB.prepare("SELECT l.id,l.title,l.code,l.source,l.medium,l.campaign,l.created_at,COUNT(e.id) visits,SUM(CASE WHEN e.event_type='signup' THEN 1 ELSE 0 END) signups,SUM(CASE WHEN e.event_type='order_completed' THEN 1 ELSE 0 END) orders FROM marketing_links l LEFT JOIN marketing_events e ON e.link_id=l.id GROUP BY l.id ORDER BY visits DESC,l.created_at DESC LIMIT 30").all().catch(()=>({results:[]}));
 return json({stats,links:top.results||[],generated_at:new Date().toISOString()});
}
