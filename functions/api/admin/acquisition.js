import {json,fail,requireAdmin} from "../_lib.js";

export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const url=new URL(request.url),range=Math.min(90,Math.max(1,Number(url.searchParams.get("days")||30)));
 const since=`datetime('now','-${range} days')`;
 const [funnel,sources,daily,pages,previous]=await Promise.all([
  env.DB.prepare(`SELECT event_type,COUNT(DISTINCT session_id) sessions FROM platform_analytics_events WHERE created_at>=${since} GROUP BY event_type`).all(),
  env.DB.prepare(`SELECT source,medium,COUNT(DISTINCT session_id) visitors,COUNT(DISTINCT CASE WHEN event_type='signup_completed' THEN session_id END) signups FROM platform_analytics_events WHERE created_at>=${since} GROUP BY source,medium ORDER BY visitors DESC LIMIT 20`).all(),
  env.DB.prepare(`SELECT date(created_at) day,COUNT(DISTINCT CASE WHEN event_type='page_view' THEN session_id END) visitors,COUNT(DISTINCT CASE WHEN event_type='signup_page_view' THEN session_id END) signup_views,COUNT(DISTINCT CASE WHEN event_type='signup_completed' THEN session_id END) signups FROM platform_analytics_events WHERE created_at>=${since} GROUP BY date(created_at) ORDER BY day`).all(),
  env.DB.prepare(`SELECT page_path,COUNT(DISTINCT session_id) visitors FROM platform_analytics_events WHERE event_type='page_view' AND created_at>=${since} GROUP BY page_path ORDER BY visitors DESC LIMIT 12`).all(),
  env.DB.prepare(`SELECT event_type,COUNT(DISTINCT session_id) sessions FROM platform_analytics_events WHERE created_at>=datetime('now','-${range*2} days') AND created_at<${since} GROUP BY event_type`).all()
 ]);
 const values=Object.fromEntries((funnel.results||[]).map(x=>[x.event_type,Number(x.sessions||0)]));
 const prior=Object.fromEntries((previous.results||[]).map(x=>[x.event_type,Number(x.sessions||0)]));
 const visits=values.page_view||0,signupViews=values.signup_page_view||0,clicks=values.signup_click||0,completed=values.signup_completed||0;
 return json({
  days:range,generated_at:new Date().toISOString(),
  funnel:{visitors:visits,signup_page_views:signupViews,signup_clicks:clicks,signups:completed,
   visit_to_signup_view:visits?+(signupViews/visits*100).toFixed(1):0,
   view_to_click:signupViews?+(clicks/signupViews*100).toFixed(1):0,
   click_to_signup:clicks?+(completed/clicks*100).toFixed(1):0,
   visitor_to_signup:visits?+(completed/visits*100).toFixed(1):0},
  previous:{visitors:prior.page_view||0,signup_page_views:prior.signup_page_view||0,signup_clicks:prior.signup_click||0,signups:prior.signup_completed||0},
  sources:sources.results||[],daily:daily.results||[],pages:pages.results||[]
 });
}
