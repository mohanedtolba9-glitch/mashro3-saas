import {json,fail,requireAdmin} from "../_lib.js";

/* Count the rows an archive snapshot kept, without loading the whole snapshot.
   json_valid/json_type guard a legacy or malformed snapshot instead of failing the list. */
function snapshotCount(path){
 return `CASE WHEN json_valid(a.snapshot_json) AND json_type(a.snapshot_json,'$.${path}')='array' THEN json_array_length(a.snapshot_json,'$.${path}') ELSE 0 END`;
}

export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 let rows;
 try{
  rows=await env.DB.prepare(`SELECT a.id,a.original_user_id,a.original_store_id,a.owner_name,a.owner_email,a.deleted_by,a.deleted_at,st.archived_at,st.archived_by,COALESCE(s.name,CASE WHEN json_valid(a.snapshot_json) THEN json_extract(a.snapshot_json,'$.store.name') END) store_name,COALESCE(s.slug,CASE WHEN json_valid(a.snapshot_json) THEN json_extract(a.snapshot_json,'$.store.slug') END) store_slug,${snapshotCount("products")} products_count,${snapshotCount("orders")} orders_count,${snapshotCount("order_items")} order_items_count,${snapshotCount("subscription_invoices")} invoices_count FROM archived_accounts a JOIN customer_account_archive_state st ON st.user_id=a.original_user_id LEFT JOIN stores s ON s.id=a.original_store_id WHERE a.id=(SELECT x.id FROM archived_accounts x WHERE x.original_user_id=a.original_user_id ORDER BY x.deleted_at DESC LIMIT 1) ORDER BY a.deleted_at DESC LIMIT 300`).all();
 }catch(error){
  // Older databases may not have every snapshot table; fall back to the plain list.
  console.error("Archived account list failed",error?.message||error);
  return fail("Unable to load archived accounts. Retry, or check the archive tables.",500);
 }
 return json({archives:rows.results||[]});
}
