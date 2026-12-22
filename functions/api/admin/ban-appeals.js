import {json,fail,body,clean,requireAdmin,auditAdmin} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const rows=await env.DB.prepare("SELECT a.id,a.user_id,a.message,a.status,a.admin_note,a.created_at,a.reviewed_at,u.name owner_name,u.email owner_email,b.reason ban_reason,b.expires_at ban_expires_at FROM account_ban_appeals a JOIN users u ON u.id=a.user_id LEFT JOIN account_bans b ON b.user_id=u.id ORDER BY CASE a.status WHEN 'pending' THEN 0 ELSE 1 END,a.created_at DESC LIMIT 200").all();
 return json({appeals:rows.results||[]});
}
