import {json,fail,requireSupport,body,clean,id,classifySupportPriority} from "../_lib.js";
export async function onRequestGet({request,env}){
 const actor=await requireSupport(request,env);if(!actor)return fail("Support staff sign-in required",401);
 const q=clean(new URL(request.url).searchParams.get("q"),80);
 const rows=await env.DB.prepare("SELECT t.id,t.subject,t.category,t.status,t.priority,t.created_at,t.updated_at,s.name store_name,s.slug,EXISTS(SELECT 1 FROM support_ticket_blocks b WHERE b.ticket_id=t.id) is_blocked,(SELECT reason FROM support_ticket_blocks b WHERE b.ticket_id=t.id) block_reason,u.name owner_name,u.email owner_email,(SELECT message FROM support_messages m WHERE m.ticket_id=t.id AND NOT EXISTS(SELECT 1 FROM support_message_trash x WHERE x.message_id=m.id) ORDER BY m.created_at DESC LIMIT 1) last_message,(SELECT sender_type FROM support_messages m WHERE m.ticket_id=t.id ORDER BY m.created_at DESC LIMIT 1) last_sender,(SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id=t.id AND NOT EXISTS(SELECT 1 FROM support_message_trash x WHERE x.message_id=m.id)) message_count,COALESCE(p.is_pinned,0) is_pinned,COALESCE(p.is_muted,0) is_muted FROM support_tickets t JOIN stores s ON s.id=t.store_id JOIN users u ON u.id=t.owner_id LEFT JOIN support_ticket_preferences p ON p.ticket_id=t.id AND p.actor_id=? AND p.actor_type='admin' WHERE COALESCE(p.is_archived,0)=0 AND NOT EXISTS(SELECT 1 FROM support_ticket_trash x WHERE x.ticket_id=t.id) AND (?='' OR t.subject LIKE '%'||?||'%' OR s.name LIKE '%'||?||'%' OR u.email LIKE '%'||?||'%' OR EXISTS(SELECT 1 FROM support_messages sm WHERE sm.ticket_id=t.id AND NOT EXISTS(SELECT 1 FROM support_message_trash x WHERE x.message_id=sm.id) AND sm.message LIKE '%'||?||'%')) ORDER BY COALESCE(p.is_pinned,0) DESC,CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END,t.updated_at DESC LIMIT 200").bind(actor.id||'primary',q,q,q,q,q).all();
 return json({tickets:rows.results||[]});
}
export async function onRequestPost({request,env}){
 const actor=await requireSupport(request,env);if(!actor||actor.role!=="admin")return fail("Administrator sign-in required",403);
 const d=await body(request);if(!d)return fail("Invalid request");
 const storeId=clean(d.store_id,80),subject=clean(d.subject,120),message=clean(d.message,3000);
 if(!storeId||subject.length<4||message.length<5)return fail("اختار العميل واكتب عنوانًا ورسالة واضحة");
 const store=await env.DB.prepare("SELECT s.id,s.owner_id FROM stores s JOIN users u ON u.id=s.owner_id WHERE s.id=? AND s.status='active'").bind(storeId).first();
 if(!store)return fail("العميل أو المتجر غير موجود أو غير نشط",404);
 const ticketId=id();
 const priority=classifySupportPriority(subject,message,"general");
 await env.DB.batch([
  env.DB.prepare("INSERT INTO support_tickets(id,store_id,owner_id,subject,category,status,priority) VALUES(?,?,?,?,'general','waiting_customer',?)").bind(ticketId,store.id,store.owner_id,subject,priority),
  env.DB.prepare("INSERT INTO support_messages(id,ticket_id,sender_type,sender_id,message) VALUES(?,?,'admin',?,?)").bind(id(),ticketId,actor.role==='admin'?'platform-admin':actor.id,message)
 ]);
 return json({ok:true,ticket_id:ticketId},201);
}
