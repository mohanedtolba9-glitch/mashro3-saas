import {json,fail,body,clean,id,requireAdmin,auditAdmin} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const rows=await env.DB.prepare("SELECT id,title,category,content,is_published,sort_order,updated_at FROM knowledge_articles ORDER BY sort_order,updated_at DESC LIMIT 300").all();
 return json({articles:rows.results||[]});
}
export async function onRequestPost({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const d=await body(request);if(!d)return fail("بيانات المقال غير صالحة.");
 const title=clean(d.title,160),category=clean(d.category,60)||"general",content=clean(d.content,6000);
 if(title.length<4||content.length<20)return fail("اكتب عنوانًا ومحتوى واضحًا لا يقل عن 20 حرفًا");
 const articleId=id(),published=d.is_published===true||d.is_published===1;
 await env.DB.prepare("INSERT INTO knowledge_articles(id,title,category,content,is_published,sort_order) VALUES(?,?,?,?,?,?)").bind(articleId,title,category,content,published?1:0,Math.max(0,Math.min(1000,Number(d.sort_order)||0))).run();
 await auditAdmin(env,actor,"knowledge_article_created","knowledge_article",articleId,{published});
 return json({ok:true,id:articleId},201);
}
export async function onRequestPatch({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const d=await body(request);if(!d)return fail("تعديل المقال غير صالح.");
 const articleId=clean(d.id,80);if(!articleId)return fail("لازم رقم المقال.");
 const current=await env.DB.prepare("SELECT id FROM knowledge_articles WHERE id=?").bind(articleId).first();if(!current)return fail("المقال مش موجود.",404);
 const fields=[],values=[];
 for(const [key,column,max] of [["title","title",160],["category","category",60],["content","content",6000]])if(Object.hasOwn(d,key)){const v=clean(d[key],max);if((key==="title"&&v.length<4)||(key==="content"&&v.length<20))return fail("محتوى المقال غير مكتمل");fields.push(column+"=?");values.push(v)}
 if(Object.hasOwn(d,"is_published")){fields.push("is_published=?");values.push(d.is_published?1:0)}
 if(Object.hasOwn(d,"sort_order")){fields.push("sort_order=?");values.push(Math.max(0,Math.min(1000,Number(d.sort_order)||0)))}
 if(!fields.length)return fail("مفيش تغييرات مبعوتة.");
 fields.push("updated_at=CURRENT_TIMESTAMP");
 await env.DB.prepare("UPDATE knowledge_articles SET "+fields.join(",")+" WHERE id=?").bind(...values,articleId).run();
 await auditAdmin(env,actor,"knowledge_article_updated","knowledge_article",articleId,{fields:Object.keys(d)});
 return json({ok:true});
}
