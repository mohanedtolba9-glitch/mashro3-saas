import {json,fail,body,clean,id,userFrom,getStore} from "../../_lib.js";
import {replyToSupportMessage} from "../../_support-ai.js";
async function chatAvailable(env){const r=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='chat_availability'").first();return r?.setting_value!=="unavailable";}
async function ticketFor(request,env,ticketId){const user=await userFrom(request,env);if(!user)return {error:fail("Please sign in",401)};const store=await getStore(env,user.id);if(!store)return {error:fail("Store subscription is inactive",403)};const ticket=await env.DB.prepare("SELECT t.id,t.owner_id,t.subject,t.category,t.status,t.priority,t.created_at,t.updated_at,(SELECT reason FROM support_ticket_blocks b WHERE b.ticket_id=t.id) conversation_block_reason FROM support_tickets t WHERE t.id=? AND t.store_id=? AND NOT EXISTS(SELECT 1 FROM support_ticket_trash x WHERE x.ticket_id=t.id)").bind(ticketId,store.id).first();if(!ticket)return {error:fail("Ticket not found",404)};return {user,store,ticket};}
export async function onRequestGet({request,env,params}){
 const ctx=await ticketFor(request,env,params.id);if(ctx.error)return ctx.error;
 await env.DB.prepare("UPDATE support_messages SET read_at=CURRENT_TIMESTAMP WHERE ticket_id=? AND sender_type IN ('admin','support') AND read_at IS NULL").bind(ctx.ticket.id).run();
 const [rows,reactions,prefs]=await Promise.all([
  env.DB.prepare("SELECT id,sender_type,sender_id,message,reply_to_id,read_at,created_at FROM support_messages m WHERE ticket_id=? AND NOT EXISTS(SELECT 1 FROM support_message_trash x WHERE x.message_id=m.id) ORDER BY created_at ASC LIMIT 200").bind(ctx.ticket.id).all(),
  env.DB.prepare("SELECT r.message_id,r.emoji,r.actor_id,r.actor_type FROM support_message_reactions r JOIN support_messages m ON m.id=r.message_id WHERE m.ticket_id=?").bind(ctx.ticket.id).all(),
  env.DB.prepare("SELECT is_pinned,is_muted,is_archived FROM support_ticket_preferences WHERE ticket_id=? AND actor_id=? AND actor_type='customer'").bind(ctx.ticket.id,ctx.user.id).first()
 ]);
 return json({ticket:ctx.ticket,messages:rows.results||[],reactions:reactions.results||[],preferences:prefs||{is_pinned:0,is_muted:0,is_archived:0},chat_available:await chatAvailable(env)});
}
export async function onRequestPost({request,env,params}){
 const ctx=await ticketFor(request,env,params.id);if(ctx.error)return ctx.error;
 const d=await body(request);if(!d)return fail("Invalid request");
 const action=clean(d.action,20);
 if(action==="react"){
  const messageId=clean(d.message_id,80),emoji=clean(d.emoji,8);
  if(!["👍","❤️","😂","👏","🔥"].includes(emoji))return fail("Invalid reaction");
  const message=await env.DB.prepare("SELECT id FROM support_messages WHERE id=? AND ticket_id=?").bind(messageId,ctx.ticket.id).first();if(!message)return fail("Message not found",404);
  await env.DB.prepare("INSERT INTO support_message_reactions(id,message_id,actor_id,actor_type,emoji) VALUES(?,?,?,'customer',?) ON CONFLICT(message_id,actor_id,actor_type,emoji) DO NOTHING").bind(id(),messageId,ctx.user.id,emoji).run();
  return json({ok:true});
 }
 if(["pin","mute","archive"].includes(action)){
  const column=action==="pin"?"is_pinned":action==="mute"?"is_muted":"is_archived";
  const enabled=d.enabled===true?1:0;
  await env.DB.prepare("INSERT INTO support_ticket_preferences(ticket_id,actor_id,actor_type,"+column+") VALUES(?,?,'customer',?) ON CONFLICT(ticket_id,actor_id,actor_type) DO UPDATE SET "+column+"=excluded."+column+",updated_at=CURRENT_TIMESTAMP").bind(ctx.ticket.id,ctx.user.id,enabled).run();
  return json({ok:true,[column]:enabled});
 }
 if(action==="unreact"){
  const messageId=clean(d.message_id,80),emoji=clean(d.emoji,8);
  await env.DB.prepare("DELETE FROM support_message_reactions WHERE message_id=? AND actor_id=? AND actor_type='customer' AND emoji=?").bind(messageId,ctx.user.id,emoji).run();return json({ok:true});
 }
 if(ctx.ticket.conversation_block_reason!==null&&ctx.ticket.conversation_block_reason!==undefined)return fail("هذه المحادثة موقوفة من الإدارة. يمكنك فتح محادثة دعم جديدة أو التواصل مع الإدارة.",403);
 if(!await chatAvailable(env))return fail("الإدارة غير متاحة حاليًا. تقدر ترجع تبعت رسالتك لاحقًا.",503);
 const message=clean(d.message,3000);if(message.length<2)return fail("Message is too short");
 if(ctx.ticket.status==="resolved")return fail("This ticket is resolved. Open a new ticket if you still need help.",409);
 const replyTo=clean(d.reply_to_id,80);if(replyTo){const parent=await env.DB.prepare("SELECT id FROM support_messages WHERE id=? AND ticket_id=?").bind(replyTo,ctx.ticket.id).first();if(!parent)return fail("Reply target not found",404);}
 const customerMessageId=id();
 const prior=await env.DB.prepare("SELECT sender_type,message FROM support_messages WHERE ticket_id=? ORDER BY created_at DESC LIMIT 7").bind(ctx.ticket.id).all();
 const history=(prior.results||[]).reverse().map(x=>({role:x.sender_type==="customer"?"user":"assistant",content:x.message}));
 await env.DB.batch([
  env.DB.prepare("INSERT INTO support_messages(id,ticket_id,sender_type,sender_id,message,reply_to_id) VALUES(?,?,'customer',?,?,?)").bind(customerMessageId,ctx.ticket.id,ctx.user.id,message,replyTo||null),
  env.DB.prepare("UPDATE support_tickets SET status='open',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(ctx.ticket.id)
 ]);
 const aiReplied=await replyToSupportMessage({env,store:ctx.store,ticket:ctx.ticket,message,messageId:customerMessageId,history});
 return json({ok:true,ai_replied:!!aiReplied});
}
