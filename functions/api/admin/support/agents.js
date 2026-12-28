import {json,fail,body,clean,id,passwordRecord,requireAdmin} from "../../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const rows=await env.DB.prepare("SELECT id,name,email,is_active,created_at FROM support_agents ORDER BY created_at DESC").all();
 return json({agents:rows.results||[]});
}
export async function onRequestPost({request,env}){
 if(!await requireAdmin(request,env))return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const d=await body(request);if(!d)return fail("الطلب غير صالح.");
 const name=clean(d.name,80),email=clean(d.email,190).toLowerCase(),password=String(d.password||"");
 if(name.length<2||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<10)return fail("اكتب الاسم وإيميل صحيح وباسورد 10 حروف على الأقل.");
 if(await env.DB.prepare("SELECT id FROM support_agents WHERE email=?").bind(email).first())return fail("إيميل الدعم ده موجود بالفعل.",409);
 const agentId=id(),record=await passwordRecord(password);
 await env.DB.prepare("INSERT INTO support_agents(id,name,email,password_hash) VALUES(?,?,?,?)").bind(agentId,name,email,record).run();
 return json({ok:true,agent:{id:agentId,name,email,is_active:1}},201);
}
