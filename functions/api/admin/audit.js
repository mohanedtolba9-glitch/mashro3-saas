import {json,fail,requireAdmin} from "../_lib.js";
export async function onRequestGet({request,env}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const url=new URL(request.url),limit=Math.max(1,Math.min(300,Number(url.searchParams.get("limit")||100)));
 const rows=await env.DB.prepare("SELECT id,actor_email,action,entity_type,entity_id,details_json,created_at FROM admin_audit_logs ORDER BY created_at DESC LIMIT ?").bind(limit).all();
 return json({logs:(rows.results||[]).map(row=>({...row,details:(()=>{try{return JSON.parse(row.details_json||"{}")}catch{return {}}})()}))});
}
