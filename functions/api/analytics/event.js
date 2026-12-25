import {json,fail,id} from "../_lib.js";

const allowed=new Set(["page_view","signup_page_view","signup_click","dashboard_first_view","first_product_created"]);
const safe=(value,max=120)=>String(value??"").trim().replace(/[\u0000-\u001f\u007f]/g,"").slice(0,max);
export async function onRequestPost({request,env}){
 const origin=request.headers.get("Origin");
 const host=request.headers.get("Host");
 if(origin){try{if(new URL(origin).host!==host)return fail("Invalid origin",403)}catch{return fail("Invalid origin",403)}}
 let data;try{data=await request.json()}catch{return fail("Invalid data")}
 const session=safe(request.headers.get("X-BAYNZO-ANALYTICS-SESSION")||data.session_id,64);
 if(!/^[a-zA-Z0-9_-]{16,64}$/.test(session))return fail("Invalid session");
 const event=safe(data.event,32);if(!allowed.has(event))return fail("Invalid event");
 const path=safe(data.path||"/",180);if(!path.startsWith("/")||path.startsWith("//"))return fail("Invalid page");
 const source=safe(data.source||"direct",80).toLowerCase()||"direct";
 const medium=safe(data.medium,80).toLowerCase(),campaign=safe(data.campaign,120);
 const referrer=safe(data.referrer_host,120).toLowerCase();
 try{
  await env.DB.prepare("INSERT OR IGNORE INTO platform_analytics_events(id,session_id,event_type,page_path,source,medium,campaign,referrer_host) VALUES(?,?,?,?,?,?,?,?)")
   .bind(id(),session,event,path,source,medium,campaign,referrer).run();
  return json({ok:true});
 }catch(e){console.error("BAYNZO analytics event failed:",e?.message||e);return fail("Analytics temporarily unavailable",503)}
}
