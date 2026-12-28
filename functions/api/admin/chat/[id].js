import {json,fail,body,clean,id,requireAdmin} from "../../_lib.js";
export async function onRequestGet({request,env,params}){
 if(!await requireAdmin(request,env))return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const chat=await env.DB.prepare("SELECT id,guest_name,guest_email,status,needs_human,created_at,updated_at FROM guest_chats WHERE id=?").bind(params.id).first();
 if(!chat)return fail("المحادثة مش موجودة.",404);
 const rows=await env.DB.prepare("SELECT sender_type,message,created_at FROM guest_chat_messages WHERE chat_id=? ORDER BY created_at ASC LIMIT 300").bind(chat.id).all();
 return json({chat,messages:rows.results||[]});
}
/* Writing to a thread. The admin console sends PATCH for a reply, for closing a
   conversation and for the thread actions; this route only ever answered GET and
   POST, so every reply the owner typed in the console came back 405 Method Not
   Allowed and the customer never got an answer. Both methods now share one handler,
   because the console's request bodies are identical either way: POST from the
   browser console, PATCH from the console app. */
async function writeThread({request,env,params}){
 if(!await requireAdmin(request,env))return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const d=await body(request);if(!d)return fail("الطلب غير صالح.");
 const chat=await env.DB.prepare("SELECT id FROM guest_chats WHERE id=?").bind(params.id).first();
 if(!chat)return fail("المحادثة مش موجودة.",404);
 /* Pin, mute, trash, block, react and delete-message are console controls with no
    column behind them on guest_chats or guest_chat_messages. Refuse them by name:
    reporting success would tell the owner a change was saved that never was. */
 const action=clean(d.action,20);
 if(action)return fail("الإجراء ده مش مدعوم في محادثات الزوار",400);
 const message=clean(d.message,3000),status=d.status==="resolved"?"resolved":"waiting_customer";
 if(message.length<2&&!d.status)return fail("اكتب الرد أولًا");
 if(message.length>=2)await env.DB.prepare("INSERT INTO guest_chat_messages(id,chat_id,sender_type,message) VALUES(?,?,'admin',?)").bind(id(),params.id,message).run();
 await env.DB.prepare("UPDATE guest_chats SET status=?,needs_human=0,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,params.id).run();
 return json({ok:true});
}
export const onRequestPost=writeThread;
export const onRequestPatch=writeThread;
