import {json,fail,requireAdmin} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const rows=await env.DB.prepare("SELECT c.id,c.guest_name,c.guest_email,c.status,c.needs_human,c.created_at,c.updated_at,(SELECT message FROM guest_chat_messages m WHERE m.chat_id=c.id ORDER BY m.created_at DESC LIMIT 1) last_message,(SELECT sender_type FROM guest_chat_messages m WHERE m.chat_id=c.id ORDER BY m.created_at DESC LIMIT 1) last_sender,(SELECT COUNT(*) FROM guest_chat_messages m WHERE m.chat_id=c.id) message_count FROM guest_chats c ORDER BY c.needs_human DESC,c.updated_at DESC LIMIT 200").all();
 return json({chats:rows.results||[]});
}