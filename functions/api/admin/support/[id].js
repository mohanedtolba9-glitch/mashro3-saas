import {json,fail,body,clean,id,requireSupport,notifyCustomer} from "../../_lib.js";
async function supportActor(request,env){const actor=await requireSupport(request,env);return actor;}
export async function onRequestGet({request,env,params}){
 const actor=await supportActor(request,env);if(!actor)return fail("لازم تسجيل دخول موظف الدعم.",401);
 const ticketSql=actor.role==="support"?"SELECT t.id,t.store_id,t.owner_id,t.subject,t.category,t.status,t.priority,t.created_at,t.updated_at,s.name store_name,u.name owner_name,u.email owner_email FROM support_tickets t JOIN stores s ON s.id=t.store_id JOIN users u ON u.id=t.owner_id WHERE t.id=? AND NOT EXISTS(SELECT 1 FROM support_ticket_trash x WHERE x.ticket_id=t.id)":"SELECT t.*,(SELECT reason FROM support_ticket_blocks b WHERE b.ticket_id=t.id) conversation_block_reason,s.name store_name,s.slug,s.plan store_plan,s.status store_status,s.subscription_ends_at,s.monthly_price_egp,u.name owner_name,u.email owner_email,(SELECT COUNT(*) FROM products p WHERE p.store_id=s.id AND p.active=1) products_count,(SELECT COUNT(*) FROM orders o WHERE o.store_id=s.id) orders_count,(SELECT COALESCE(SUM(o.total),0) FROM orders o WHERE o.store_id=s.id AND o.created_at>=datetime('now','-30 days') AND COALESCE(o.payment_status,'unpaid')='paid') revenue_30d,(SELECT MAX(o.created_at) FROM orders o WHERE o.store_id=s.id) last_order_at,(SELECT COUNT(*) FROM support_tickets st WHERE st.store_id=s.id) support_tickets_count,(SELECT COUNT(*) FROM support_tickets st WHERE st.store_id=s.id AND st.status!='resolved') open_support_tickets_count FROM support_tickets t JOIN stores s ON s.id=t.store_id JOIN users u ON u.id=t.owner_id WHERE t.id=?";
 const ticket=await env.DB.prepare(ticketSql).bind(params.id).first();if(!ticket)return fail("التذكرة مش موجودة.",404);
 const markRead=env.DB.prepare("UPDATE support_messages SET read_at=CURRENT_TIMESTAMP WHERE ticket_id=? AND sender_type='customer' AND read_at IS NULL").bind(ticket.id);
 if(actor.role==="support")await env.DB.batch([markRead,env.DB.prepare("INSERT INTO support_agent_audit_logs(id,agent_id,agent_email,action,store_id,ticket_id,details_json) VALUES(?,?,?,?,?,?,?)").bind(id(),actor.id,actor.email,"ticket_opened",ticket.store_id,ticket.id,JSON.stringify({subject:ticket.subject}).slice(0,4000))]);
 else await markRead.run();
 const [messages,reactions,prefs]=await Promise.all([
  env.DB.prepare(actor.role==="support"?"SELECT m.id,m.sender_type,m.sender_id,m.message,m.reply_to_id,m.read_at,m.created_at,0 is_deleted FROM support_messages m WHERE m.ticket_id=? AND NOT EXISTS(SELECT 1 FROM support_message_trash x WHERE x.message_id=m.id) ORDER BY m.created_at ASC LIMIT 300":"SELECT m.id,m.sender_type,m.sender_id,m.message,m.reply_to_id,m.read_at,m.created_at,EXISTS(SELECT 1 FROM support_message_trash x WHERE x.message_id=m.id) is_deleted FROM support_messages m WHERE m.ticket_id=? ORDER BY m.created_at ASC LIMIT 300").bind(ticket.id).all(),
  env.DB.prepare(actor.role==="support"?"SELECT r.message_id,r.emoji,r.actor_id,r.actor_type FROM support_message_reactions r JOIN support_messages m ON m.id=r.message_id WHERE m.ticket_id=? AND NOT EXISTS(SELECT 1 FROM support_message_trash x WHERE x.message_id=m.id)":"SELECT r.message_id,r.emoji,r.actor_id,r.actor_type FROM support_message_reactions r JOIN support_messages m ON m.id=r.message_id WHERE m.ticket_id=?").bind(ticket.id).all(),
  env.DB.prepare("SELECT is_pinned,is_muted,is_archived FROM support_ticket_preferences WHERE ticket_id=? AND actor_id=? AND actor_type='admin'").bind(ticket.id,(actor.id||'primary')).first()
 ]);
 return json({ticket,messages:messages.results||[],reactions:reactions.results||[],preferences:prefs||{is_pinned:0,is_muted:0,is_archived:0}});
}
export async function onRequestPatch({request,env,params}){
 const actor=await supportActor(request,env);if(!actor)return fail("لازم تسجيل دخول موظف الدعم.",401);
 const d=await body(request);if(!d)return fail("الطلب غير صالح.");
 const ticket=await env.DB.prepare(actor.role==="support"?"SELECT id,store_id,owner_id,subject FROM support_tickets WHERE id=? AND NOT EXISTS(SELECT 1 FROM support_ticket_trash x WHERE x.ticket_id=support_tickets.id)":"SELECT id,store_id,owner_id,subject FROM support_tickets WHERE id=?").bind(params.id).first();if(!ticket)return fail("التذكرة مش موجودة.",404);
 const action=clean(d.action,20)||(typeof d.blocked==="boolean"?(d.blocked?"block":"unblock"):"");
 if(actor.role==="support"&&(d.action!==undefined||Object.keys(d).some(key=>!["message","status","reply_to_id"].includes(key))))return fail("هذا الإجراء غير متاح لحساب الدعم",403);
 if(action==="delete_conversation"||action==="restore_conversation"){
  if(action==="delete_conversation")await env.DB.prepare("INSERT INTO support_ticket_trash(ticket_id,deleted_by,reason) VALUES(?,?,?) ON CONFLICT(ticket_id) DO UPDATE SET deleted_by=excluded.deleted_by,reason=excluded.reason,deleted_at=CURRENT_TIMESTAMP").bind(ticket.id,actor.email||actor.id||"platform-admin",clean(d.reason,500)).run();
  else await env.DB.prepare("DELETE FROM support_ticket_trash WHERE ticket_id=?").bind(ticket.id).run();
  return json({ok:true,trashed:action==="delete_conversation"});
 }
 if(action==="delete_message"||action==="restore_message"){
  const messageId=clean(d.message_id,80);
  const messageRow=await env.DB.prepare("SELECT id FROM support_messages WHERE id=? AND ticket_id=?").bind(messageId,ticket.id).first();
  if(!messageRow)return fail("الرسالة مش موجودة.",404);
  if(action==="delete_message")await env.DB.prepare("INSERT INTO support_message_trash(message_id,ticket_id,deleted_by,reason) VALUES(?,?,?,?) ON CONFLICT(message_id) DO UPDATE SET deleted_by=excluded.deleted_by,reason=excluded.reason,deleted_at=CURRENT_TIMESTAMP").bind(messageId,ticket.id,actor.email||actor.id||"platform-admin",clean(d.reason,500)).run();
  else await env.DB.prepare("DELETE FROM support_message_trash WHERE message_id=?").bind(messageId).run();
  return json({ok:true,trashed:action==="delete_message"});
 }
 if(action==="block"||action==="unblock"){
  if(action==="block"){
   const reason=clean(d.reason,500);
   await env.DB.prepare("INSERT INTO support_ticket_blocks(ticket_id,reason,blocked_by) VALUES(?,?,?) ON CONFLICT(ticket_id) DO UPDATE SET reason=excluded.reason,blocked_by=excluded.blocked_by,created_at=CURRENT_TIMESTAMP").bind(ticket.id,reason,actor.email||actor.id||"platform-admin").run();
  }else{
   await env.DB.prepare("DELETE FROM support_ticket_blocks WHERE ticket_id=?").bind(ticket.id).run();
  }
  return json({ok:true,blocked:action==="block"});
 }
 if(action==="react"){
  const messageId=clean(d.message_id,80),emoji=clean(d.emoji,8);
  if(!["👍","❤️","😂","👏","🔥"].includes(emoji))return fail("التفاعل غير صالح.");
  const message=await env.DB.prepare("SELECT id FROM support_messages WHERE id=? AND ticket_id=?").bind(messageId,ticket.id).first();if(!message)return fail("الرسالة مش موجودة.",404);
  await env.DB.prepare("INSERT INTO support_message_reactions(id,message_id,actor_id,actor_type,emoji) VALUES(?,?,?,'admin',?) ON CONFLICT(message_id,actor_id,actor_type,emoji) DO NOTHING").bind(id(),messageId,(actor.id||'primary'),emoji).run();return json({ok:true});
 }
 if(action==="unreact"){
  await env.DB.prepare("DELETE FROM support_message_reactions WHERE message_id=? AND actor_id=? AND actor_type='admin' AND emoji=?").bind(clean(d.message_id,80),(actor.id||'primary'),clean(d.emoji,8)).run();return json({ok:true});
 }
 if(["pin","mute","archive"].includes(action)){
  const column=action==="pin"?"is_pinned":action==="mute"?"is_muted":"is_archived";
  const enabled=d.enabled===true?1:0;
  await env.DB.prepare("INSERT INTO support_ticket_preferences(ticket_id,actor_id,actor_type,"+column+") VALUES(?,?,'admin',?) ON CONFLICT(ticket_id,actor_id,actor_type) DO UPDATE SET "+column+"=excluded."+column+",updated_at=CURRENT_TIMESTAMP").bind(ticket.id,(actor.id||'primary'),enabled).run();
  return json({ok:true,[column]:enabled});
 }
 const message=clean(d.message,3000),status=d.status,priority=d.priority;
 if(status!==undefined&&!["open","in_progress","waiting_customer","resolved"].includes(status))return fail("حالة التذكرة غير صالحة.");
 if(priority!==undefined&&!["normal","high","urgent"].includes(priority))return fail("الأولوية غير صالحة.");
 const statements=[],replyTo=clean(d.reply_to_id,80);
 if(replyTo){const parent=await env.DB.prepare(actor.role==="support"?"SELECT m.id FROM support_messages m WHERE m.id=? AND m.ticket_id=? AND NOT EXISTS(SELECT 1 FROM support_message_trash x WHERE x.message_id=m.id)":"SELECT id FROM support_messages WHERE id=? AND ticket_id=?").bind(replyTo,ticket.id).first();if(!parent)return fail("الرسالة اللي بترد عليها مش موجودة.",404);}
 if(message.length>=2)statements.push(env.DB.prepare("INSERT INTO support_messages(id,ticket_id,sender_type,sender_id,message,reply_to_id) VALUES(?,?,'admin',?,?,?)").bind(id(),ticket.id,actor.role==='admin'?'platform-admin':(actor.id||'primary'),message,replyTo||null));
 if(status!==undefined||priority!==undefined)statements.push(env.DB.prepare("UPDATE support_tickets SET status=COALESCE(?,status),priority=COALESCE(?,priority),updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status??null,priority??null,ticket.id));
 else if(message.length>=2)statements.push(env.DB.prepare("UPDATE support_tickets SET status='waiting_customer',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(ticket.id));
 if(!statements.length)return fail("مفيش تغييرات مبعوتة.");
 if(actor.role==="support")statements.push(env.DB.prepare("INSERT INTO support_agent_audit_logs(id,agent_id,agent_email,action,store_id,ticket_id,details_json) VALUES(?,?,?,?,?,?,?)").bind(id(),actor.id,actor.email,message.length>=2?"ticket_reply_sent":"ticket_status_updated",ticket.store_id,ticket.id,JSON.stringify({status:status??null,priority:priority??null,reply_to_id:replyTo||null}).slice(0,4000)));
 await env.DB.batch(statements);
 if(message.length>=2)await notifyCustomer(env,ticket.owner_id,ticket.store_id,"support","رد جديد من الدعم",message.slice(0,240),ticket.id);
 return json({ok:true});
}
