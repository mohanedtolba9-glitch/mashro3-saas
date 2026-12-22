import {json,fail,body,clean,id} from "../_lib.js";
export async function onRequestPost({request,env}){
 const d=await body(request);if(!d)return fail("Invalid request");
 const email=clean(d.email,190).toLowerCase(),message=clean(d.message,2000);
 if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)||message.length<10)return fail("اكتب بريد الحساب ورسالة توضح سبب طلب المراجعة");
 const user=await env.DB.prepare("SELECT u.id FROM users u JOIN account_bans b ON b.user_id=u.id WHERE u.email=? AND (b.expires_at IS NULL OR b.expires_at>?)").bind(email,Date.now()).first();
 if(!user)return json({ok:true,message:"إذا كان الحساب موقوفًا، فسيصل طلب المراجعة للإدارة."});
 const existing=await env.DB.prepare("SELECT id FROM account_ban_appeals WHERE user_id=? AND status='pending'").bind(user.id).first();
 if(existing)return json({ok:true,message:"لديك بالفعل طلب مراجعة قيد الانتظار."});
 await env.DB.prepare("INSERT INTO account_ban_appeals(id,user_id,message) VALUES(?,?,?)").bind(id(),user.id,message).run();
 return json({ok:true,message:"تم إرسال طلب المراجعة للإدارة."},201);
}
