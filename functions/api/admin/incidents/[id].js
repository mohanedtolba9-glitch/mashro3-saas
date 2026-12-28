import {json,fail,body,clean,requireAdmin,auditAdmin} from "../../_lib.js";
export async function onRequestPatch({request,env,params}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const d=await body(request);if(!d)return fail("تعديل الحادثة غير صالح.");
 const current=await env.DB.prepare("SELECT id FROM service_incidents WHERE id=?").bind(params.id).first();if(!current)return fail("الحادثة مش موجودة.",404);
 const fields=[],values=[];
 if(Object.hasOwn(d,"title")){const v=clean(d.title,120);if(v.length<4)return fail("عنوان الحادث قصير");fields.push("title=?");values.push(v)}
 if(Object.hasOwn(d,"message")){fields.push("message=?");values.push(clean(d.message,1000))}
 if(Object.hasOwn(d,"impact")){const v=String(d.impact);if(!["minor","major","critical"].includes(v))return fail("تأثير التغيير غير صالح.");fields.push("impact=?");values.push(v)}
 if(Object.hasOwn(d,"status")){const v=String(d.status);if(!["investigating","identified","monitoring","resolved"].includes(v))return fail("الحالة غير صالحة.");fields.push("status=?");values.push(v);fields.push("resolved_at=?");values.push(v==="resolved"?new Date().toISOString().replace("T"," ").slice(0,19):null)}
 if(!fields.length)return fail("مفيش تغييرات مبعوتة.");
 fields.push("updated_at=CURRENT_TIMESTAMP");
 await env.DB.prepare("UPDATE service_incidents SET "+fields.join(",")+" WHERE id=?").bind(...values,params.id).run();
 await auditAdmin(env,actor,"service_incident_updated","incident",params.id,{fields:Object.keys(d)});
 return json({ok:true});
}
