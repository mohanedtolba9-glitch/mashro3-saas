import {json,fail,body,clean,id,requireSupport,notifyCustomer} from "../../_lib.js";
export async function onRequestGet({request,env,params}){
 if(!await requireSupport(request,env))return fail("Support staff sign-in required",401);
 const ticket=await env.DB.prepare("SELECT t.*,s.name store_name,s.slug,u.name owner_name,u.email owner_email FROM support_tickets t JOIN stores s ON s.id=t.store_id JOIN users u ON u.id=t.owner_id WHERE t.id=?").bind(params.id).first();
 if(!ticket)return fail("Ticket not found",404);
 await env.DB.prepare("UPDATE support_messages SET read_at=CURRENT_TIMESTAMP WHERE ticket_id=? AND sender_type='customer' AND read_at IS NULL").bind(ticket.id).run();
 const messages=await env.DB.prepare("SELECT id,sender_type,sender_id,message,reply_to_id,read_at,created_at FROM support_messages WHERE ticket_id=? ORDER BY created_at ASC LIMIT 300").bind(ticket.id).all();
 return json({ticket,messages:messages.results||[]});
}
export async function onRequestPatch({request,env,params}){
 const actor=await requireSupport(request,env);if(!actor)return fail("Support staff sign-in required",401);
 const d=await body(request);if(!d)return fail("Invalid request");
 const ticket=await env.DB.prepare("SELECT id,store_id,owner_id,subject FROM support_tickets WHERE id=?").bind(params.id).first();if(!ticket)return fail("Ticket not found",404);
 const message=clean(d.message,3000),status=d.status,priority=d.priority;
 if(status!==undefined&&!["open","in_progress","waiting_customer","resolved"].includes(status))return fail("Invalid ticket status");
 if(priority!==undefined&&!["normal","high","urgent"].includes(priority))return fail("Invalid priority");
 const statements=[];
 const replyTo=clean(d.reply_to_id,80);
 if(replyTo){const parent=await env.DB.prepare("SELECT id FROM support_messages WHERE id=? AND ticket_id=?").bind(replyTo,ticket.id).first();if(!parent)return fail("Reply target not found",404);}
 if(message.length>=2)statements.push(env.DB.prepare("INSERT INTO support_messages(id,ticket_id,sender_type,sender_id,message,reply_to_id) VALUES(?,?,'admin',?,?,?)").bind(id(),ticket.id,actor.role==='admin'?'platform-admin':actor.id,message,replyTo||null));
 if(status!==undefined||priority!==undefined)statements.push(env.DB.prepare("UPDATE support_tickets SET status=COALESCE(?,status),priority=COALESCE(?,priority),updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status??null,priority??null,ticket.id));
 else if(message.length>=2)statements.push(env.DB.prepare("UPDATE support_tickets SET status='waiting_customer',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(ticket.id));
 if(!statements.length)return fail("No changes provided");
 await env.DB.batch(statements);
 if(message.length>=2)await notifyCustomer(env,ticket.owner_id,ticket.store_id,"support","رد جديد من الدعم",message.slice(0,240),ticket.id);
 return json({ok:true});
}
