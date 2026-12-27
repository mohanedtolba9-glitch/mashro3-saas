import {json,fail,body,clean,id,requireAdmin,auditAdmin} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const rows=await env.DB.prepare("SELECT id,title,status,impact,message,started_at,updated_at,resolved_at FROM service_incidents ORDER BY CASE status WHEN 'investigating' THEN 0 WHEN 'identified' THEN 1 WHEN 'monitoring' THEN 2 ELSE 3 END,updated_at DESC LIMIT 100").all();
 return json({incidents:rows.results||[]});
}
export async function onRequestPost({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const d=await body(request);if(!d)return fail("بيانات الحادثة غير صالحة.");
 const title=clean(d.title,120),message=clean(d.message,1000),impact=String(d.impact||"minor"),status=String(d.status||"investigating");
 if(title.length<4||!["minor","major","critical"].includes(impact)||!["investigating","identified","monitoring","resolved"].includes(status))return fail("راجع عنوان الحادث والتأثير والحالة");
 const incidentId=id();
 await env.DB.prepare("INSERT INTO service_incidents(id,title,status,impact,message,resolved_at) VALUES(?,?,?,?,?,CASE WHEN ?='resolved' THEN CURRENT_TIMESTAMP ELSE NULL END)").bind(incidentId,title,status,impact,message,status).run();
 await auditAdmin(env,actor,"service_incident_created","incident",incidentId,{impact,status});
 return json({ok:true,id:incidentId},201);
}
