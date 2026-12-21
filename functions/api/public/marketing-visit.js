import {json,fail,body,clean,id} from "../_lib.js";
export async function onRequestPost({request,env}){
 const d=await body(request);if(!d)return fail("Invalid event");
 const code=clean(d.code,24).toUpperCase();if(!/^[A-F0-9]{12}$/.test(code))return fail("Invalid campaign code");
 const link=await env.DB.prepare("SELECT id,store_id FROM marketing_links WHERE code=? AND is_active=1").bind(code).first();
 if(!link)return fail("Campaign link unavailable",404);
 const session=clean(d.session_key,80)||crypto.randomUUID();
 const exists=await env.DB.prepare("SELECT id FROM marketing_events WHERE link_id=? AND event_type='visit' AND session_key=? AND created_at>datetime('now','-30 minutes') LIMIT 1").bind(link.id,session).first();
 if(!exists)await env.DB.prepare("INSERT INTO marketing_events(id,store_id,link_id,event_type,session_key) VALUES(?,?,?,'visit',?)").bind(id(),link.store_id,link.id,session).run();
 return json({ok:true});
}
