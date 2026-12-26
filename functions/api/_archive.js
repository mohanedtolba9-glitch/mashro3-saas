import {id} from "./_lib.js";

/* Archive one customer account in a way that is always recoverable.
 *
 * The account keeps every row it had: the owner, the store, its products, orders,
 * order items, support threads, invoices, notifications and feedback are copied into
 * snapshot_json, nothing is deleted. What changes is access and selling:
 *   - users.is_active=0 and every session is deleted, so the owner is signed out;
 *   - stores.status='suspended' with subscription_pause_until NULL, so the public
 *     storefront stops serving at once and cannot reactivate itself later.
 * The caller owns authorization and the audit entry.
 */
export async function archiveAccount(env,actor,userId){
 const user=await env.DB.prepare("SELECT id FROM users WHERE id=?").bind(userId).first();
 if(!user)return {error:"Customer not found",status:404};
 const existing=await env.DB.prepare("SELECT user_id FROM customer_account_archive_state WHERE user_id=?").bind(userId).first();
 if(existing)return {error:"Customer is already archived",status:409};
 const owner=await env.DB.prepare("SELECT id,name,email FROM users WHERE id=?").bind(userId).first();
 const store=await env.DB.prepare("SELECT * FROM stores WHERE owner_id=?").bind(userId).first();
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
  for(const order of snapshot.orders||[]){const result=await env.DB.prepare("SELECT * FROM order_items WHERE order_id=? ORDER BY id").bind(order.id).all();snapshot.order_items.push(...(result.results||[]));}
 }
 const now=Date.now();
 const statements=[
  env.DB.prepare("INSERT INTO archived_accounts(id,original_user_id,original_store_id,owner_name,owner_email,snapshot_json,deleted_by) VALUES(?,?,?,?,?,?,?)").bind(id(),userId,store?.id||"",owner?.name||"",owner?.email||"",JSON.stringify(snapshot),actor.email),
  env.DB.prepare("INSERT INTO customer_account_archive_state(user_id,archived_by) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET archived_at=CURRENT_TIMESTAMP,archived_by=excluded.archived_by").bind(userId,actor.email),
  env.DB.prepare("UPDATE users SET is_active=0 WHERE id=?").bind(userId),
  env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(userId)
 ];
 if(store)statements.push(env.DB.prepare("UPDATE stores SET status='suspended',subscription_paused_at=?,subscription_pause_until=NULL,suspension_reason=?,suspended_at=?,suspended_by=? WHERE id=?").bind(now,"account_archived",now,actor.email||"",store.id));
 await env.DB.batch(statements);
 return {ok:true,store,owner,snapshot};
}
