import {json,fail,body,clean,id,requireAdmin,auditAdmin} from "../_lib.js";

export async function onRequestGet({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const storeId=clean(new URL(request.url).searchParams.get("store_id"),80);
 if(!storeId)return fail("Store ID is required");
 const store=await env.DB.prepare("SELECT id FROM stores WHERE id=?").bind(storeId).first();
 if(!store)return fail("Store not found",404);
 const rows=await env.DB.prepare("SELECT id,author_email,note,created_at FROM customer_notes WHERE store_id=? ORDER BY created_at DESC LIMIT 100").bind(storeId).all();
 return json({notes:rows.results||[]});
}

export async function onRequestPost({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const d=await body(request);if(!d)return fail("Invalid request");
 const storeId=clean(d.store_id,80),note=clean(d.note,2000);
 if(!storeId||note.length<3)return fail("اكتب ملاحظة واضحة للعميل");
 const store=await env.DB.prepare("SELECT id FROM stores WHERE id=?").bind(storeId).first();
 if(!store)return fail("Store not found",404);
 const noteId=id();
 await env.DB.prepare("INSERT INTO customer_notes(id,store_id,author_email,note) VALUES(?,?,?,?)").bind(noteId,storeId,clean(actor.email||"platform-admin",190),note).run();
 await auditAdmin(env,actor,"customer_note_added","store",storeId,{note_id:noteId});
 return json({ok:true,id:noteId},201);
}
