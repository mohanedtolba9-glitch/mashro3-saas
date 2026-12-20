import {json,fail,body,clean,id,passwordRecord,requireAdmin} from "../../../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const rows=await env.DB.prepare("SELECT id,name,email,is_active,created_at FROM support_agents ORDER BY created_at DESC").all();
 return json({agents:rows.results||[]});
}
export async function onRequestPost({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const d=await body(request);if(!d)return fail("Invalid request");
 const name=clean(d.name,80),email=clean(d.email,190).toLowerCase(),password=String(d.password||"");
 if(name.length<2||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<10)return fail("Enter a name, valid email and password of at least 10 characters");
 if(await env.DB.prepare("SELECT id FROM support_agents WHERE email=?").bind(email).first())return fail("This support email already exists",409);
 const agentId=id(),record=await passwordRecord(password);
 await env.DB.prepare("INSERT INTO support_agents(id,name,email,password_hash) VALUES(?,?,?,?)").bind(agentId,name,email,record).run();
 return json({ok:true,agent:{id:agentId,name,email,is_active:1}},201);
}
