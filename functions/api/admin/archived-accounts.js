import {json,fail,requireAdmin} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const rows=await env.DB.prepare("SELECT id,original_user_id,original_store_id,owner_name,owner_email,deleted_by,deleted_at FROM archived_accounts ORDER BY deleted_at DESC LIMIT 300").all();
 return json({archives:rows.results||[]});
}
