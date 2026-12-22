import {json,fail,body,clean,requireAdmin,auditAdmin} from "../../../_lib.js";
export async function onRequestPatch({request,env,params}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const d=await body(request);if(!d)return fail("Invalid request");
 const status=d.status==="approved"?"approved":d.status==="rejected"?"rejected":null;
 if(!status)return fail("Invalid review status");
 const appeal=await env.DB.prepare("SELECT id,user_id,status FROM account_ban_appeals WHERE id=?").bind(params.id).first();
 if(!appeal)return fail("Appeal not found",404);
 const note=clean(d.admin_note,500);
 if(status==="approved"){
  await env.DB.batch([
   env.DB.prepare("UPDATE account_ban_appeals SET status=?,admin_note=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,note,actor.email,params.id),
   env.DB.prepare("DELETE FROM account_bans WHERE user_id=?").bind(appeal.user_id),
   env.DB.prepare("UPDATE users SET is_active=1 WHERE id=?").bind(appeal.user_id)
  ]);
 }else{
  await env.DB.prepare("UPDATE account_ban_appeals SET status=?,admin_note=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,note,actor.email,params.id).run();
 }
 await auditAdmin(env,actor,"ban_appeal_reviewed","ban_appeal",params.id,{status,admin_note:note});
 return json({ok:true,status});
}
