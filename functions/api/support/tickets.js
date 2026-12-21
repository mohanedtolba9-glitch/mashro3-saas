import {json,fail,body,clean,id,userFrom,getStore} from "../_lib.js";
async function chatAvailable(env){const r=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='chat_availability'").first();return r?.setting_value!=="unavailable";}
export async function onRequestGet({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 const rows=await env.DB.prepare("SELECT t.*, (SELECT message FROM support_messages m WHERE m.ticket_id=t.id ORDER BY m.created_at DESC LIMIT 1) last_message, (SELECT sender_type FROM support_messages m WHERE m.ticket_id=t.id ORDER BY m.created_at DESC LIMIT 1) last_sender FROM support_tickets t WHERE t.store_id=? ORDER BY t.updated_at DESC LIMIT 100").bind(store.id).all();
 return json({tickets:rows.results||[],chat_available:await chatAvailable(env)});
}
export async function onRequestPost({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 if(!await chatAvailable(env))return fail("الإدارة غير متاحة حاليًا. تقدر ترجع تبعت رسالتك لاحقًا.",503);
 const d=await body(request);if(!d)return fail("Invalid request");
 const subject=clean(d.subject,100),message=clean(d.message,3000),category=clean(d.category,40)||"general";
 if(subject.length<4||message.length<5)return fail("Add a subject and a message (at least 5 characters)");
 if(!["general","billing","orders","products","technical","account"].includes(category))return fail("Invalid support category");
 const ticketId=id();
 await env.DB.batch([
  env.DB.prepare("INSERT INTO support_tickets(id,store_id,owner_id,subject,category,status,priority) VALUES(?,?,?,?,?,'open','normal')").bind(ticketId,store.id,user.id,subject,category),
  env.DB.prepare("INSERT INTO support_messages(id,ticket_id,sender_type,sender_id,message) VALUES(?,?,'customer',?,?)").bind(id(),ticketId,user.id,message)
 ]);
 return json({ok:true,ticket_id:ticketId},201);
}
