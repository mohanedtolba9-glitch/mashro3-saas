import {json,fail,requireAdmin} from "../_lib.js";

/* One list of every account that is not in normal working order.
 *
 * A merchant can be stopped in four different ways, and the panel used to show them in
 * four different places (or nowhere at all): archived accounts had no screen, banned
 * accounts only appeared through the ban list, a store suspended by an admin looked
 * exactly like an expired subscription, and a temporary pause hid the store entirely.
 * Each row says which state it is in, when it was stopped, who stopped it and why, so a
 * single restore action can bring it back.
 */

/* The console labels each row with stop_reason (suspend, ban, pause, archive) and shows
 * reason_text under it. This route used to answer only `state` and `reason`, so every row
 * rendered as the default «إيقاف» pill and the counters on the screen stayed at zero. */
const STOP_REASON={suspended:"suspend",banned:"ban",paused:"pause",archived:"archive"};

function snapshotCount(path){
 return `CASE WHEN json_valid(ar.snapshot_json) AND json_type(ar.snapshot_json,'$.${path}')='array' THEN json_array_length(ar.snapshot_json,'$.${path}') ELSE 0 END`;
}

export async function onRequestGet({request,env}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const now=Date.now();
 let rows;
 try{
  rows=await env.DB.prepare(`SELECT s.id store_id,s.name store_name,s.slug,s.plan,s.status,s.subscription_ends_at,s.subscription_paused_at,s.subscription_pause_until,s.suspension_reason,s.suspended_at,s.suspended_by,
   u.id user_id,u.name owner_name,u.email owner_email,
   b.reason ban_reason,b.expires_at ban_expires_at,b.created_at ban_at,b.created_by ban_by,
   st.archived_at,st.archived_by,ar.id archive_id,
   ${snapshotCount("products")} products_count,${snapshotCount("orders")} orders_count,${snapshotCount("order_items")} order_items_count,${snapshotCount("subscription_invoices")} invoices_count,
   CASE WHEN st.user_id IS NOT NULL THEN 'archived' WHEN b.user_id IS NOT NULL THEN 'banned' WHEN s.subscription_pause_until IS NOT NULL AND s.subscription_pause_until>${now} THEN 'paused' ELSE 'suspended' END state,
   CASE WHEN st.user_id IS NOT NULL THEN st.archived_at WHEN b.user_id IS NOT NULL THEN b.created_at WHEN s.suspension_reason='account_archived' THEN s.suspended_at ELSE s.suspended_at END stopped_at,
   CASE WHEN st.user_id IS NOT NULL THEN st.archived_by WHEN b.user_id IS NOT NULL THEN b.created_by WHEN s.subscription_pause_until IS NOT NULL THEN COALESCE(NULLIF(s.suspended_by,''),'platform-admin') ELSE COALESCE(NULLIF(s.suspended_by,''),'platform-admin') END stopped_by,
   CASE WHEN st.user_id IS NOT NULL THEN 'account_archived' WHEN b.user_id IS NOT NULL THEN b.reason WHEN s.subscription_pause_until IS NOT NULL AND s.subscription_pause_until>${now} THEN 'paused' ELSE COALESCE(NULLIF(s.suspension_reason,''),'admin_suspended') END reason
   FROM stores s JOIN users u ON u.id=s.owner_id
   LEFT JOIN account_bans b ON b.user_id=u.id
   LEFT JOIN customer_account_archive_state st ON st.user_id=u.id
   LEFT JOIN archived_accounts ar ON ar.id=(SELECT x.id FROM archived_accounts x WHERE x.original_user_id=u.id ORDER BY x.deleted_at DESC LIMIT 1)
   WHERE st.user_id IS NOT NULL OR b.user_id IS NOT NULL OR s.status='suspended'
   ORDER BY COALESCE(st.archived_at,b.created_at,s.suspended_at,s.created_at) DESC LIMIT 300`).all();
 }catch(error){
  console.error("Stopped account list failed",error?.message||error);
  return fail("Unable to load stopped accounts. Retry, or check the archive and suspension tables.",500);
 }
 const accounts=(rows.results||[]).map(row=>({
  ...row,
  stopped_at:row.stopped_at??row.archived_at??row.ban_at??null,
  stopped_by:row.stopped_by||"platform-admin",
  stop_reason:STOP_REASON[row.state]||"suspend",
  reason_text:row.reason||""
 }));
 return json({accounts,counts:accounts.reduce((total,row)=>{total[row.state]=(total[row.state]||0)+1;return total;},{})});
}
