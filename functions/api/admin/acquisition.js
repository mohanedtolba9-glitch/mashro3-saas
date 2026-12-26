import {json,fail,requireAdmin} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const url=new URL(request.url),range=Math.min(90,Math.max(1,Number(url.searchParams.get("days")||30)));
 const since=`datetime('now','-${range} days')`;
 const [funnel,sources,daily,pages,previous]=await Promise.all([
  env.DB.prepare(`SELECT event_type,COUNT(DISTINCT session_id) sessions FROM platform_analytics_events WHERE created_at>=${since} GROUP BY event_type`).all(),
  env.DB.prepare(`SELECT source,medium,COUNT(DISTINCT session_id) visitors,COUNT(DISTINCT CASE WHEN event_type IN ('account_created','signup_completed') THEN session_id END) signups,COUNT(DISTINCT CASE WHEN event_type='email_verified' THEN session_id END) verified FROM platform_analytics_events WHERE created_at>=${since} GROUP BY source,medium ORDER BY visitors DESC LIMIT 20`).all(),
  env.DB.prepare(`SELECT date(created_at) day,COUNT(DISTINCT CASE WHEN event_type='page_view' THEN session_id END) visitors,COUNT(DISTINCT CASE WHEN event_type='signup_page_view' THEN session_id END) signup_views,COUNT(DISTINCT CASE WHEN event_type IN ('account_created','signup_completed') THEN session_id END) accounts_created,COUNT(DISTINCT CASE WHEN event_type='email_verified' THEN session_id END) email_verified FROM platform_analytics_events WHERE created_at>=${since} GROUP BY date(created_at) ORDER BY day`).all(),
  env.DB.prepare(`SELECT page_path,COUNT(DISTINCT session_id) visitors FROM platform_analytics_events WHERE event_type='page_view' AND created_at>=${since} GROUP BY page_path ORDER BY visitors DESC LIMIT 12`).all(),
  env.DB.prepare(`SELECT event_type,COUNT(DISTINCT session_id) sessions FROM platform_analytics_events WHERE created_at>=datetime('now','-${range*2} days') AND created_at<${since} GROUP BY event_type`).all()
 ]);
 const values=Object.fromEntries((funnel.results||[]).map(x=>[x.event_type,Number(x.sessions||0)]));
 const prior=Object.fromEntries((previous.results||[]).map(x=>[x.event_type,Number(x.sessions||0)]));
 const visits=values.page_view||0,signupViews=values.signup_page_view||0,clicks=values.signup_click||0;
 const created=(values.account_created||0)+(values.signup_completed||0),verified=values.email_verified||0,dashboard=values.dashboard_first_view||0,firstProduct=values.first_product_created||0;
 const rate=(n,d)=>d?+(n/d*100).toFixed(1):null;
 return json({
  days:range,generated_at:new Date().toISOString(),
  funnel:{visitors:visits,signup_page_views:signupViews,signup_clicks:clicks,signups:created,accounts_created:created,email_verified:verified,dashboard_first_views:dashboard,first_products: firstProduct,
   visit_to_signup_view:rate(signupViews,visits),view_to_click:rate(clicks,signupViews),click_to_signup:rate(created,clicks),visitor_to_signup:rate(created,visits),created_to_verified:rate(verified,created),verified_to_dashboard:rate(dashboard,verified),dashboard_to_first_product:rate(firstProduct,dashboard)},
  previous:{visitors:prior.page_view||0,signup_page_views:prior.signup_page_view||0,signup_clicks:prior.signup_click||0,signups:(prior.account_created||0)+(prior.signup_completed||0),email_verified:prior.email_verified||0,dashboard_first_views:prior.dashboard_first_view||0,first_products:prior.first_product_created||0},
  sources:sources.results||[],daily:daily.results||[],pages:pages.results||[]
 });
}
