import {json,fail,requireAdmin} from "../../_lib.js";
export async function onRequestDelete({request,env,params}){
 if(!await requireAdmin(request,env))return fail("لازم تسجيل دخول الأدمن الأول.",401);
 const row=await env.DB.prepare("SELECT token_hash FROM admin_devices WHERE device_id=?").bind(params.id).first();
 if(!row)return fail("الجهاز مش موجود.",404);
 await env.DB.batch([
  env.DB.prepare("DELETE FROM admin_sessions WHERE token_hash=?").bind(row.token_hash),
  env.DB.prepare("DELETE FROM admin_devices WHERE device_id=?").bind(params.id)
 ]);
 return json({ok:true});
}
