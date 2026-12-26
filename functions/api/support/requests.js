import {json,fail,body,clean,id,supportAgentFrom} from "../_lib.js";
export async function onRequestGet({request,env}){
 const agent=await supportAgentFrom(request,env);if(!agent)return fail("Support staff sign-in required",401);
 const rows=await env.DB.prepare("SELECT r.id,r.request_type,r.store_id,r.owner_id,r.reason,r.status,r.created_at,r.decided_at,s.name store_name,u.name owner_name FROM support_owner_action_requests r JOIN stores s ON s.id=r.store_id JOIN users u ON u.id=r.owner_id WHERE r.requested_by_agent_id=? ORDER BY r.created_at DESC LIMIT 100").bind(agent.id).all();
 return json({requests:rows.results||[]});
}
export async function onRequestPost({request,env}){
 const agent=await supportAgentFrom(request,env);if(!agent)return fail("Support staff sign-in required",401);
 const d=await body(request);if(!d)return fail("Invalid request");
 const requestType=clean(d.request_type,40),storeId=clean(d.store_id,80),reason=clean(d.reason,2000);
 if(!["suspend_account","renew_subscription"].includes(requestType))return fail("نوع الطلب غير مسموح",400);
 if(reason.length<5)return fail("اكتب سببًا واضحًا للطلب (5 أحرف على الأقل)",400);
 if(!storeId)return fail("الحساب المستهدف مطلوب",400);
 const store=await env.DB.prepare("SELECT s.id,s.owner_id,s.name,u.name owner_name,u.email owner_email FROM stores s JOIN users u ON u.id=s.owner_id WHERE s.id=? AND EXISTS(SELECT 1 FROM support_tickets t WHERE t.store_id=s.id AND NOT EXISTS(SELECT 1 FROM support_ticket_trash x WHERE x.ticket_id=t.id))").bind(storeId).first();
 if(!store)return fail("الحساب المستهدف غير موجود",404);
 const pending=await env.DB.prepare("SELECT id FROM support_owner_action_requests WHERE store_id=? AND request_type=? AND status='pending'").bind(storeId,requestType).first();
 if(pending)return fail("يوجد طلب معلق من نفس النوع لهذا الحساب بالفعل",409);
 const requestId=id();
 try{await env.DB.batch([
  env.DB.prepare("INSERT INTO support_owner_action_requests(id,request_type,store_id,owner_id,reason,requested_by_agent_id,requested_by_email) VALUES(?,?,?,?,?,?,?)").bind(requestId,requestType,store.id,store.owner_id,reason,agent.id,agent.email),
  env.DB.prepare("INSERT INTO support_agent_audit_logs(id,agent_id,agent_email,action,store_id,request_id,details_json) VALUES(?,?,?,?,?,?,?)").bind(id(),agent.id,agent.email,"approval_request_created",store.id,requestId,JSON.stringify({request_type:requestType,reason}).slice(0,4000))
 ])}catch(error){if(String(error?.message||error).toLowerCase().includes("unique"))return fail("يوجد طلب معلق من نفس النوع لهذا الحساب بالفعل",409);console.error("Support request audit transaction failed",error?.message||error);return fail("تعذر حفظ الطلب وسجل التدقيق",500)}
 return json({ok:true,request:{id:requestId,request_type:requestType,status:"pending",created_at:new Date().toISOString()}},201);
}
