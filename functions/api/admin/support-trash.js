import {json,fail,requireSupport} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireSupport(request,env))return fail("Support staff sign-in required",401);
 const [tickets,messages]=await Promise.all([
  env.DB.prepare("SELECT x.ticket_id,x.deleted_by,x.reason,x.deleted_at,t.subject,t.status,t.priority,s.name store_name,u.name owner_name,u.email owner_email FROM support_ticket_trash x JOIN support_tickets t ON t.id=x.ticket_id JOIN stores s ON s.id=t.store_id JOIN users u ON u.id=t.owner_id ORDER BY x.deleted_at DESC LIMIT 200").all(),
  env.DB.prepare("SELECT x.message_id,x.ticket_id,x.deleted_by,x.reason,x.deleted_at,m.message,t.subject,s.name store_name,u.email owner_email FROM support_message_trash x JOIN support_messages m ON m.id=x.message_id JOIN support_tickets t ON t.id=x.ticket_id JOIN stores s ON s.id=t.store_id JOIN users u ON u.id=t.owner_id ORDER BY x.deleted_at DESC LIMIT 300").all()
 ]);
 return json({tickets:tickets.results||[],messages:messages.results||[]});
}
