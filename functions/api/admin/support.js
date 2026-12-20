import {json,fail,requireSupport} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireSupport(request,env))return fail("Support staff sign-in required",401);
 const rows=await env.DB.prepare("SELECT t.id,t.subject,t.category,t.status,t.priority,t.created_at,t.updated_at,s.name store_name,s.slug,u.name owner_name,u.email owner_email,(SELECT message FROM support_messages m WHERE m.ticket_id=t.id ORDER BY m.created_at DESC LIMIT 1) last_message,(SELECT sender_type FROM support_messages m WHERE m.ticket_id=t.id ORDER BY m.created_at DESC LIMIT 1) last_sender,(SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id=t.id) message_count FROM support_tickets t JOIN stores s ON s.id=t.store_id JOIN users u ON u.id=t.owner_id ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END,t.updated_at DESC LIMIT 200").all();
 return json({tickets:rows.results||[]});
}
