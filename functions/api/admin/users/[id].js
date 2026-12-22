import {json,fail,body,clean,requireAdmin,auditAdmin} from "../../_lib.js";
export async function onRequestGet({request,env,params}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const user=await env.DB.prepare("SELECT u.id,u.name,u.email,u.is_active,u.created_at,s.id store_id,s.name store_name,s.slug,b.reason ban_reason,b.expires_at ban_expires_at,b.created_at ban_created_at FROM users u LEFT JOIN stores s ON s.owner_id=u.id LEFT JOIN account_bans b ON b.user_id=u.id WHERE u.id=?").bind(params.id).first();
 if(!user)return fail("Customer not found",404);
 return json({user});
}
export async function onRequestPatch({request,env,params}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const d=await body(request);if(!d)return fail("Invalid request");
 const user=await env.DB.prepare("SELECT id,is_active FROM users WHERE id=?").bind(params.id).first();
 if(!user)return fail("Customer not found",404);
 const action=clean(d.action,20);
 if(action==="archive"){
  const existing=await env.DB.prepare("SELECT id FROM archived_accounts WHERE original_user_id=? ORDER BY deleted_at DESC LIMIT 1").bind(user.id).first();
  if(existing)return fail("Customer is already archived",409);
  const owner=await env.DB.prepare("SELECT id,name,email FROM users WHERE id=?").bind(user.id).first();
  const store=await env.DB.prepare("SELECT * FROM stores WHERE owner_id=?").bind(user.id).first();
  const snapshot={owner,store};
  if(store){
   const queries=[
    ["products","SELECT * FROM products WHERE store_id=? ORDER BY created_at"],
    ["orders","SELECT * FROM orders WHERE store_id=? ORDER BY created_at"],
    ["support_tickets","SELECT * FROM support_tickets WHERE store_id=? ORDER BY created_at"],
    ["subscription_invoices","SELECT * FROM subscription_invoices WHERE store_id=? ORDER BY created_at"],
    ["customer_notifications","SELECT * FROM customer_notifications WHERE store_id=? ORDER BY created_at"],
    ["customer_feedback","SELECT * FROM customer_feedback WHERE store_id=? ORDER BY created_at"]
   ];
   for(const [key,sql] of queries){const result=await env.DB.prepare(sql).bind(store.id).all();snapshot[key]=result.results||[];}
   const ticketIds=(snapshot.support_tickets||[]).map(x=>x.id);
   snapshot.support_messages=[];
   for(const ticketId of ticketIds){const result=await env.DB.prepare("SELECT * FROM support_messages WHERE ticket_id=? ORDER BY created_at").bind(ticketId).all();snapshot.support_messages.push(...(result.results||[]));}
   snapshot.order_items=[];
   for(const order of snapshot.orders||[]){const result=await env.DB.prepare("SELECT * FROM order_items WHERE order_id=?").bind(order.id).all();snapshot.order_items.push(...(result.results||[]));}
  }
  await env.DB.batch([
   env.DB.prepare("INSERT INTO archived_accounts(id,original_user_id,original_store_id,owner_name,owner_email,snapshot_json,deleted_by) VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),user.id,store?.id||"",owner.name,owner.email,JSON.stringify(snapshot),actor.email),
   env.DB.prepare("INSERT INTO customer_account_archive_state(user_id,archived_by) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET archived_at=CURRENT_TIMESTAMP,archived_by=excluded.archived_by").bind(user.id,actor.email),\n   env.DB.prepare("UPDATE users SET is_active=0 WHERE id=?").bind(user.id),
   env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(user.id)
  ]);
  await auditAdmin(env,actor,"customer_archived","customer",user.id,{store_id:store?.id||"",retained_tables:Object.keys(snapshot)});
  return json({ok:true,archived:true});
 }
 if(action==="ban"){
  const reason=clean(d.reason,500),days=d.duration_days===null?null:Number(d.duration_days);
  if(reason.length<3)return fail("اكتب سببًا واضحًا للإيقاف");
  if(days!==null&&(!Number.isInteger(days)||days<1||days>3650))return fail("مدة الإيقاف يجب أن تكون من يوم إلى 10 سنوات أو دائمًا");
  const expires=days===null?null:Date.now()+days*86400000;
  await env.DB.batch([
   env.DB.prepare("INSERT INTO account_bans(user_id,reason,expires_at,created_by) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET reason=excluded.reason,expires_at=excluded.expires_at,created_by=excluded.created_by,updated_at=CURRENT_TIMESTAMP").bind(user.id,reason,expires,actor.email),
   env.DB.prepare("UPDATE users SET is_active=0 WHERE id=?").bind(user.id),
   env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(user.id)
  ]);
  await auditAdmin(env,actor,"customer_banned","customer",user.id,{reason,duration_days:days,expires_at:expires});
  return json({ok:true,banned:true,expires_at:expires});
 }
 if(action==="unban"){
  await env.DB.batch([
   env.DB.prepare("DELETE FROM account_bans WHERE user_id=?").bind(user.id),
   env.DB.prepare("UPDATE users SET is_active=1 WHERE id=?").bind(user.id)
  ]);
  await auditAdmin(env,actor,"customer_unbanned","customer",user.id);
  return json({ok:true,banned:false});
 }
 return fail("Unsupported moderation action");
}
