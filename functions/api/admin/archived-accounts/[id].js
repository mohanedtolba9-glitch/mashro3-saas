import {json,fail,requireAdmin} from "../../../_lib.js";
export async function onRequestGet({request,env,params}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const row=await env.DB.prepare("SELECT id,original_user_id,original_store_id,owner_name,owner_email,snapshot_json,deleted_by,deleted_at FROM archived_accounts WHERE id=?").bind(params.id).first();
 if(!row)return fail("Archived account not found",404);
 let snapshot={};try{snapshot=JSON.parse(row.snapshot_json||"{}")}catch{}
 return json({archive:{...row,snapshot}});
}
