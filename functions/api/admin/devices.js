import {json,fail,requireAdmin} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const rows=await env.DB.prepare("SELECT device_id,device_name,platform,created_at,last_seen_at,expires_at FROM admin_devices WHERE expires_at>? ORDER BY created_at DESC").bind(Date.now()).all();
 return json({devices:rows.results||[]});
}
