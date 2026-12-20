import {json,fail,requireAdmin} from "../../_lib.js";
export async function onRequestDelete({request,env,params}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const row=await env.DB.prepare("SELECT token_hash FROM admin_devices WHERE device_id=?").bind(params.id).first();
 if(!row)return fail("Device not found",404);
 await env.DB.batch([
  env.DB.prepare("DELETE FROM admin_sessions WHERE token_hash=?").bind(row.token_hash),
  env.DB.prepare("DELETE FROM admin_devices WHERE device_id=?").bind(params.id)
 ]);
 return json({ok:true});
}
