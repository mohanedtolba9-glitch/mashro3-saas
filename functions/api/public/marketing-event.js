import {json,fail,body,clean,id,getPublicStore} from "../_lib.js";

export async function onRequestPost({request,env}){
 const d=await body(request);if(!d)return fail("Invalid event");
 const slug=clean(d.store_slug,100),code=clean(d.code,24).toUpperCase();
 const eventType=String(d.event_type||"");
 const sessionKey=clean(d.session_key,80);
 if(!slug||!code||!["visit","checkout_started"].includes(eventType)||sessionKey.length<12)return fail("Invalid marketing event");
 const store=await getPublicStore(env,slug);if(!store)return fail("Store not found",404);
 const link=await env.DB.prepare("SELECT id FROM marketing_links WHERE store_id=? AND code=? AND is_active=1").bind(store.id,code).first();
 if(!link)return fail("Marketing link not found",404);
 await env.DB.prepare("INSERT OR IGNORE INTO marketing_events(id,store_id,link_id,event_type,session_key) VALUES(?,?,?,?,?)").bind(id(),store.id,link.id,eventType,sessionKey).run();
 return json({ok:true});
}
