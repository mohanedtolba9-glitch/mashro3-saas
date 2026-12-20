import {json,fail,body,requireAdmin} from "../_lib.js";
const plans=["free","starter","pro","business"];
export async function onRequestPatch({request,env,params}) {
 if(!await requireAdmin(request,env)) return fail("Administrator sign-in required",401);
 const d=await body(request); if(!d) return fail("Invalid request");
 if(d.plan!==undefined){if(!plans.includes(d.plan))return fail("Invalid plan");await env.DB.prepare("UPDATE stores SET plan=? WHERE id=?").bind(d.plan,params.id).run();}
 if(d.status!==undefined){if(!["active","suspended"].includes(d.status))return fail("Invalid status");await env.DB.prepare("UPDATE stores SET status=? WHERE id=?").bind(d.status,params.id).run();if(d.status==="suspended")await env.DB.prepare("DELETE FROM sessions WHERE user_id=(SELECT owner_id FROM stores WHERE id=?)").bind(params.id).run();}
 return json({ok:true});
}
export async function onRequestDelete({request,env,params}) {
 if(!await requireAdmin(request,env)) return fail("Administrator sign-in required",401);
 const r=await env.DB.prepare("DELETE FROM users WHERE id=(SELECT owner_id FROM stores WHERE id=?)").bind(params.id).run();
 if(!r.meta.changes)return fail("Store not found",404);
 return json({ok:true});
}
