import {id} from "./_lib.js";
const safe=(value,max=120)=>String(value??"").trim().replace(/[\\u0000-\\u001f\\u007f]/g,"").slice(0,max);
export async function recordAcquisitionEvent(request,env,eventType,pagePath){
 const session=safe(request.headers.get("X-BAYNZO-ANALYTICS-SESSION")||"",64);
 if(!/^[a-zA-Z0-9_-]{16,64}$/.test(session))return false;
 const source=safe(request.headers.get("X-BAYNZO-ANALYTICS-SOURCE")||"direct",80).toLowerCase()||"direct";
 const medium=safe(request.headers.get("X-BAYNZO-ANALYTICS-MEDIUM"),80).toLowerCase();
 const campaign=safe(request.headers.get("X-BAYNZO-ANALYTICS-CAMPAIGN"),120);
 const referrer=safe(request.headers.get("X-BAYNZO-ANALYTICS-REFERRER"),120).toLowerCase();
 try{
  await env.DB.prepare("INSERT OR IGNORE INTO platform_analytics_events(id,session_id,event_type,page_path,source,medium,campaign,referrer_host) VALUES(?,?,?,?,?,?,?,?)")
   .bind(id(),session,eventType,pagePath,source,medium,campaign,referrer).run();
  return true;
 }catch(error){console.warn("BAYNZO acquisition event skipped:",eventType,error?.message||error);return false}
}
