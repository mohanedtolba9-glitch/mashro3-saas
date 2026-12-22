import {json,fail,body,clean,requireAdmin,auditAdmin} from "../../../../_lib.js";
export async function onRequestGet({request,env,params}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const user=await env.DB.prepare("SELECT id FROM users WHERE id=?").bind(params.id).first();
 if(!user)return fail("Customer not found",404);
 const rows=await env.DB.prepare("SELECT d.device_hash,d.device_label,d.created_at,d.last_seen_at,b.reason ban_reason,b.expires_at ban_expires_at FROM customer_devices d LEFT JOIN device_bans b ON b.device_hash=d.device_hash WHERE d.user_id=? ORDER BY d.last_seen_at DESC LIMIT 100").bind(user.id).all();
 return json({devices:rows.results||[]});
}
export async function onRequestPatch({request,env,params}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const d=await body(request);if(!d)return fail("Invalid request");
 const deviceHash=clean(d.device_hash,64),action=clean(d.action,20);
 if(!/^[a-f0-9]{64}$/.test(deviceHash))return fail("Invalid device reference");
 const device=await env.DB.prepare("SELECT device_hash,user_id FROM customer_devices WHERE device_hash=? AND user_id=?").bind(deviceHash,params.id).first();
 if(!device)return fail("Device not found for this customer",404);
 if(action==="ban"){
  const reason=clean(d.reason,500),days=d.duration_days===null?null:Number(d.duration_days);
  if(reason.length<3)return fail("اكتب سبب حظر الجهاز");
  if(days!==null&&(!Number.isInteger(days)||days<1||days>3650))return fail("مدة الحظر يجب أن تكون من يوم إلى 3650 يومًا أو دائمًا");
  const expires=days===null?null:Date.now()+days*86400000;
  await env.DB.batch([
   env.DB.prepare("INSERT INTO device_bans(device_hash,reason,expires_at,created_by) VALUES(?,?,?,?) ON CONFLICT(device_hash) DO UPDATE SET reason=excluded.reason,expires_at=excluded.expires_at,created_by=excluded.created_by,created_at=CURRENT_TIMESTAMP").bind(deviceHash,reason,expires,actor.email),
   env.DB.prepare("DELETE FROM sessions WHERE id_hash IN (SELECT session_hash FROM session_devices WHERE device_hash=?)").bind(deviceHash)
  ]);
  await auditAdmin(env,actor,"customer_device_banned","device",deviceHash,{customer_id:params.id,reason,duration_days:days,expires_at:expires});
  return json({ok:true,banned:true,expires_at:expires});
 }
 if(action==="unban"){
  await env.DB.prepare("DELETE FROM device_bans WHERE device_hash=?").bind(deviceHash).run();
  await auditAdmin(env,actor,"customer_device_unbanned","device",deviceHash,{customer_id:params.id});
  return json({ok:true,banned:false});
 }
 return fail("Unsupported device action");
}
