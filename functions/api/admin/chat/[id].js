import {json,fail,body,clean,id,requireAdmin} from "../../_lib.js";
export async function onRequestGet({request,env,params}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const chat=await env.DB.prepare("SELECT id,guest_name,guest_email,status,needs_human,created_at,updated_at FROM guest_chats WHERE id=?").bind(params.id).first();
 if(!chat)return fail("Chat not found",404);
 const rows=await env.DB.prepare("SELECT sender_type,message,created_at FROM guest_chat_messages WHERE chat_id=? ORDER BY created_at ASC LIMIT 300").bind(chat.id).all();
 return json({chat,messages:rows.results||[]});
}
export async function onRequestPost({request,env,params}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const d=await body(request);if(!d)return fail("Invalid request");
 const message=clean(d.message,3000),status=d.status==="resolved"?"resolved":"waiting_customer";
 if(message.length<2&&!d.status)return fail("اكتب الرد أولًا");
 if(message.length>=2)await env.DB.prepare("INSERT INTO guest_chat_messages(id,chat_id,sender_type,message) VALUES(?,?,'admin',?)").bind(id(),params.id,message).run();
 await env.DB.prepare("UPDATE guest_chats SET status=?,needs_human=CASE WHEN ?='resolved' THEN 0 ELSE needs_human END,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,status,params.id).run();
 return json({ok:true});
}