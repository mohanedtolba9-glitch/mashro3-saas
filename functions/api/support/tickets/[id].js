import {json,fail,body,clean,id,userFrom,getStore} from "../../_lib.js";
async function chatAvailable(env){const r=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='chat_availability'").first();return r?.setting_value!=="unavailable";}
export async function onRequestGet({request,env,params}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 const ticket=await env.DB.prepare("SELECT id,subject,category,status,priority,created_at,updated_at FROM support_tickets WHERE id=? AND store_id=?").bind(params.id,store.id).first();
 if(!ticket)return fail("Ticket not found",404);
 const rows=await env.DB.prepare("SELECT sender_type,message,created_at FROM support_messages WHERE ticket_id=? ORDER BY created_at ASC LIMIT 200").bind(ticket.id).all();
 return json({ticket,messages:rows.results||[],chat_available:await chatAvailable(env)});
}
export async function onRequestPost({request,env,params}){
 const user=await userFrom(request,env);if(!user)return fail("Please sign in",401);
 const store=await getStore(env,user.id);if(!store)return fail("Store subscription is inactive",403);
 if(!await chatAvailable(env))return fail("الإدارة غير متاحة حاليًا. تقدر ترجع تبعت رسالتك لاحقًا.",503);
 const d=await body(request);if(!d)return fail("Invalid request");
 const message=clean(d.message,3000);if(message.length<2)return fail("Message is too short");
 const ticket=await env.DB.prepare("SELECT id,status FROM support_tickets WHERE id=? AND store_id=?").bind(params.id,store.id).first();
 if(!ticket)return fail("Ticket not found",404);
 if(ticket.status==="resolved")return fail("This ticket is resolved. Open a new ticket if you still need help.",409);
 await env.DB.batch([
  env.DB.prepare("INSERT INTO support_messages(id,ticket_id,sender_type,sender_id,message) VALUES(?,?,'customer',?,?)").bind(id(),ticket.id,user.id,message),
  env.DB.prepare("UPDATE support_tickets SET status='open',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(ticket.id)
 ]);
 return json({ok:true});
}
