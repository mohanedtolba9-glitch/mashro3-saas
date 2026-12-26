import {json,fail,requireAdmin,clean} from "../../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",403);
 const url=new URL(request.url),agent=clean(url.searchParams.get("agent"),80),store=clean(url.searchParams.get("store_id"),80);
 const rows=await env.DB.prepare("SELECT a.id,a.agent_id,a.agent_email,a.action,a.store_id,a.ticket_id,a.request_id,a.details_json,a.created_at,s.name store_name,u.name owner_name FROM support_agent_audit_logs a LEFT JOIN stores s ON s.id=a.store_id LEFT JOIN users u ON u.id=s.owner_id WHERE (?='' OR a.agent_id=?) AND (?='' OR a.store_id=?) ORDER BY a.created_at DESC LIMIT 500").bind(agent,agent,store,store).all();
 return json({events:rows.results||[]});
}
