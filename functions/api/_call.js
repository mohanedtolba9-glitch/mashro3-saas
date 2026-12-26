import {json,fail,body,clean,id,userFrom,getStore,requireSupport} from "./_lib.js";
async function settings(env){
 const r=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN ('chat_availability','voice_calls_enabled','video_calls_enabled')").all();
 return Object.fromEntries((r.results||[]).map(x=>[x.setting_key,x.setting_value]));
}
async function allowed(env,storeId,media){
 const s=await settings(env);
 if(s.chat_availability==="unavailable")return {ok:false,error:"الإدارة غير متاحة حاليًا."};
 if(s[media==="video"?"video_calls_enabled":"voice_calls_enabled"]!=="1")return {ok:false,error:"نوع المكالمة غير متاح حاليًا."};
 const p=await env.DB.prepare("SELECT voice_enabled,video_enabled FROM store_call_permissions WHERE store_id=?").bind(storeId).first();
 if(!p||Number(media==="video"?p.video_enabled:p.voice_enabled)!==1)return {ok:false,error:"المكالمات غير مفعلة لهذا الحساب."};
 return {ok:true};
}
async function activeAndHistory(env,ticketId,actorType){
 const active=await env.DB.prepare("SELECT id,ticket_id,caller_type,caller_id,callee_type,media_type,status,offer_sdp,answer_sdp,created_at,updated_at,ended_at FROM support_calls WHERE ticket_id=? AND status IN ('ringing','accepted') AND created_at>datetime('now','-10 minutes') ORDER BY created_at DESC LIMIT 1").bind(ticketId).first();
 const candidates=active?await env.DB.prepare("SELECT id,sender_type,candidate_json,created_at FROM support_call_candidates WHERE call_id=? AND sender_type<>? ORDER BY created_at ASC LIMIT 200").bind(active.id,actorType).all():{results:[]};
 const history=await env.DB.prepare("SELECT id,caller_type,media_type,status,created_at,ended_at FROM support_calls WHERE ticket_id=? ORDER BY created_at DESC LIMIT 10").bind(ticketId).all();
 return {active_call:active||null,candidates:candidates.results||[],history:history.results||[]};
}
export async function customerCallContext(request,env,ticketId){
 const user=await userFrom(request,env);if(!user)return {error:fail("Please sign in",401)};
 const store=await getStore(env,user.id);if(!store)return {error:fail("Store subscription is inactive",403)};
 const ticket=await env.DB.prepare("SELECT id,store_id,owner_id FROM support_tickets WHERE id=? AND store_id=?").bind(ticketId,store.id).first();if(!ticket)return {error:fail("Ticket not found",404)};
 return {actor:user,actorType:"customer",store,ticket};
}
export async function adminCallContext(request,env,ticketId){
 const actor=await requireSupport(request,env);if(!actor||actor.role!=="admin")return {error:fail("Administrator sign-in required",403)};
 const ticket=await env.DB.prepare("SELECT id,store_id,owner_id FROM support_tickets WHERE id=?").bind(ticketId).first();if(!ticket)return {error:fail("Ticket not found",404)};
 return {actor,actorType:"admin",actorId:actor.id||"primary",ticket};
}
export async function getCallState(env,ctx){
 return json(await activeAndHistory(env,ctx.ticket.id,ctx.actorType));
}
export async function postCallAction(request,env,ctx){
 const d=await body(request);if(!d)return fail("Invalid request");
 const action=clean(d.action,20),actorId=ctx.actorId||ctx.actor.id;
 if(action==="create"){
  const media= d.media_type==="video"?"video":"audio";
  const permission=await allowed(env,ctx.ticket.store_id,media);if(!permission.ok)return fail(permission.error,409);
  const offer=clean(d.offer_sdp,30000);if(!offer)return fail("Call offer is missing");
  const existing=await env.DB.prepare("SELECT id FROM support_calls WHERE ticket_id=? AND status IN ('ringing','accepted') AND created_at>datetime('now','-10 minutes') LIMIT 1").bind(ctx.ticket.id).first();
  if(existing)return fail("هناك مكالمة نشطة بالفعل.",409);
  const callId=id();
  await env.DB.prepare("INSERT INTO support_calls(id,ticket_id,caller_type,caller_id,callee_type,media_type,status,offer_sdp) VALUES(?,?,?,?,?,?,'ringing',?)").bind(callId,ctx.ticket.id,ctx.actorType,actorId,ctx.actorType==="customer"?"admin":"customer",media,offer).run();
  return json({ok:true,call_id:callId,status:"ringing"},201);
 }
 const callId=clean(d.call_id,80);
 if(!callId)return fail("Call id is required");
 const call=await env.DB.prepare("SELECT id,ticket_id,caller_type,caller_id,callee_type,media_type,status FROM support_calls WHERE id=? AND ticket_id=?").bind(callId,ctx.ticket.id).first();
 if(!call)return fail("Call not found",404);
 if(action==="answer"){
  if(call.callee_type!==ctx.actorType||call.status!=="ringing")return fail("This call cannot be answered by this account.",409);
  const permission=await allowed(env,ctx.ticket.store_id,call.media_type);if(!permission.ok)return fail(permission.error,409);
  const answer=clean(d.answer_sdp,30000);if(!answer)return fail("Call answer is missing");
  await env.DB.prepare("UPDATE support_calls SET answer_sdp=?,status='accepted',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='ringing'").bind(answer,callId).run();
  return json({ok:true,status:"accepted"});
 }
 if(action==="candidate"){
  if(!["ringing","accepted"].includes(call.status))return fail("Call is no longer active",409);
  const candidate=d.candidate;if(!candidate||typeof candidate!=="object")return fail("ICE candidate is invalid");
  const serialized=JSON.stringify(candidate);if(serialized.length>5000)return fail("ICE candidate is too large");
  await env.DB.prepare("INSERT INTO support_call_candidates(id,call_id,sender_type,sender_id,candidate_json) VALUES(?,?,?,?,?)").bind(id(),callId,ctx.actorType,actorId,serialized).run();
  return json({ok:true});
 }
 if(action==="decline"||action==="end"){
  if(!["ringing","accepted"].includes(call.status))return json({ok:true,status:call.status});
  await env.DB.prepare("UPDATE support_calls SET status=?,ended_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(action==="decline"?"declined":"ended",callId).run();
  return json({ok:true,status:action==="decline"?"declined":"ended"});
 }
 return fail("Unsupported call action");
}
