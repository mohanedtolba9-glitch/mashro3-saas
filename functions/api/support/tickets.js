import {json,fail,body,clean,id,userFrom,getStore,classifySupportPriority} from "../_lib.js";
import {replyToSupportMessage} from "../_support-ai.js";
async function chatAvailable(env){const r=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='chat_availability'").first();return r?.setting_value!=="unavailable";}
export async function onRequestGet({request,env}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 const q=clean(new URL(request.url).searchParams.get("q"),80);
 const rows=await env.DB.prepare("SELECT t.*, (SELECT message FROM support_messages m WHERE m.ticket_id=t.id AND NOT EXISTS(SELECT 1 FROM support_message_trash x WHERE x.message_id=m.id) ORDER BY m.created_at DESC LIMIT 1) last_message, (SELECT sender_type FROM support_messages m WHERE m.ticket_id=t.id ORDER BY m.created_at DESC LIMIT 1) last_sender,COALESCE(p.is_pinned,0) is_pinned,COALESCE(p.is_muted,0) is_muted FROM support_tickets t LEFT JOIN support_ticket_preferences p ON p.ticket_id=t.id AND p.actor_id=? AND p.actor_type='customer' WHERE t.store_id=? AND COALESCE(p.is_archived,0)=0 AND NOT EXISTS(SELECT 1 FROM support_ticket_trash x WHERE x.ticket_id=t.id) AND (?='' OR t.subject LIKE '%'||?||'%' OR EXISTS(SELECT 1 FROM support_messages sm WHERE sm.ticket_id=t.id AND NOT EXISTS(SELECT 1 FROM support_message_trash x WHERE x.message_id=sm.id) AND sm.message LIKE '%'||?||'%')) ORDER BY COALESCE(p.is_pinned,0) DESC,t.updated_at DESC LIMIT 100").bind(user.id,store.id,q,q,q).all();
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
 const ticketId=id(),customerMessageId=id();
 const priority=classifySupportPriority(subject,message,category);
 await env.DB.batch([
  env.DB.prepare("INSERT INTO support_tickets(id,store_id,owner_id,subject,category,status,priority) VALUES(?,?,?,?,?,?,?)").bind(ticketId,store.id,user.id,subject,category,"open",priority),
  env.DB.prepare("INSERT INTO support_messages(id,ticket_id,sender_type,sender_id,message) VALUES(?,?,'customer',?,?)").bind(customerMessageId,ticketId,user.id,message)
 ]);
 const aiReplied=await replyToSupportMessage({env,store,ticket:{id:ticketId,owner_id:user.id,subject,category,priority},message,messageId:customerMessageId,history:[]});
 return json({ok:true,ticket_id:ticketId,ai_replied:!!aiReplied},201);
}
