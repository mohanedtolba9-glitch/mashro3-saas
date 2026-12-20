import {json,fail,body,requireAdmin} from "../../../../_lib.js";
export async function onRequestPatch({request,env,params}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const d=await body(request);if(!d||typeof d.is_active!=="boolean")return fail("Invalid status");
 const r=await env.DB.prepare("UPDATE support_agents SET is_active=? WHERE id=?").bind(d.is_active?1:0,params.id).run();
 if(!r.meta.changes)return fail("Support agent not found",404);
 if(!d.is_active)await env.DB.prepare("DELETE FROM support_agent_sessions WHERE agent_id=?").bind(params.id).run();
 return json({ok:true});
}
