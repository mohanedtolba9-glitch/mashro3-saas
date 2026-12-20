import {json,fail,requireAdmin} from "../_lib.js";
export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const rows=await env.DB.prepare("SELECT id,email,event_type,device_name,platform,user_agent,created_at FROM admin_login_events ORDER BY created_at DESC LIMIT 100").all();
 return json({events:rows.results||[]});
}
