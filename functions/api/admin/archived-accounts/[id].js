import {json,fail,requireAdmin} from "../../_lib.js";

export async function onRequestGet({request,env,params}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const row=await env.DB.prepare("SELECT id,original_user_id,original_store_id,owner_name,owner_email,snapshot_json,deleted_by,deleted_at FROM archived_accounts WHERE id=?").bind(params.id).first();
 if(!row)return fail("Archived account not found",404);
 let snapshot={};try{snapshot=JSON.parse(row.snapshot_json||"{}")}catch{}
 const list=key=>Array.isArray(snapshot[key])?snapshot[key]:[];
 const counts={
  products:list("products").length,
  orders:list("orders").length,
  order_items:list("order_items").length,
  invoices:list("subscription_invoices").length,
  support_tickets:list("support_tickets").length,
  notifications:list("customer_notifications").length,
  feedback:list("customer_feedback").length
 };
 const state=await env.DB.prepare("SELECT archived_at,archived_by FROM customer_account_archive_state WHERE user_id=?").bind(row.original_user_id).first();
 const store=row.original_store_id?await env.DB.prepare("SELECT id,name,slug,status FROM stores WHERE id=?").bind(row.original_store_id).first():null;
 const owner=await env.DB.prepare("SELECT id,name,email,is_active FROM users WHERE id=?").bind(row.original_user_id).first();
 return json({archive:{...row,snapshot},counts,archived_at:state?.archived_at||row.deleted_at,archived_by:state?.archived_by||row.deleted_by,store,owner,still_archived:!!state});
}
