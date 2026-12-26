/* One store's file, and the one action the console takes from it.
 *
 * GET  /api/admin/stores/<store id>
 *   Everything the customer file shows about a single store: the same facts the
 *   list carries, plus the newest orders and products, so the owner can tell a
 *   real store from an abandoned or broken one without leaving the list.
 *
 * POST /api/admin/stores/<store id>  {"plan":"free|starter|pro|business"}
 *   Moves a store to another plan now. The plan, its price, its theme and the
 *   subscription start are switched in one write through grantPlan() - the same
 *   function a verified plan payment goes through - so a manual change cannot
 *   leave a store in a state a payment could never produce. Who changed it and
 *   when goes to the admin audit log.
 *
 * Administrator sign-in is required for both, exactly like the list endpoint;
 * nothing here is reachable from a merchant session.
 */
import {json,fail,body,clean,requireAdmin,auditAdmin} from "../../_lib.js";
import {grantPlan} from "../../_plan-payments.js";

const plans=["free","starter","pro","business"];

/* The store row, with the counts and the two "last happened" moments the list
 * already computes. `suspension_reason` is deliberately not selected: it exists
 * in production but not in every preview database, and a missing column would
 * blank the whole file instead of one optional line. */
const STORE_COLUMNS=`s.id store_id,s.name store_name,s.slug,s.phone,s.description,s.currency,
 s.plan,s.status,s.created_at,s.subscription_started_at,s.subscription_ends_at,
 s.subscription_cycle,s.subscription_amount_egp,s.monthly_price_egp,s.theme_id,
 s.subscription_paused_at,s.subscription_pause_until,
 u.id owner_id,u.name owner_name,u.email owner_email,u.is_active,
 (SELECT COUNT(*) FROM products p WHERE p.store_id=s.id) products_count,
 (SELECT COUNT(*) FROM orders o WHERE o.store_id=s.id) orders_count,
 (SELECT COUNT(*) FROM orders o WHERE o.store_id=s.id AND o.status='new') new_orders_count,
 (SELECT MAX(o.created_at) FROM orders o WHERE o.store_id=s.id) last_order_at,
 (SELECT MAX(p.created_at) FROM products p WHERE p.store_id=s.id) last_product_at,
 (SELECT COUNT(*) FROM support_tickets t WHERE t.store_id=s.id AND t.status!='resolved') open_support_tickets_count,
 b.reason ban_reason,b.expires_at ban_expires_at`;

function momentMs(raw){
 if(raw===null||raw===undefined)return 0;
 const text=String(raw).trim();
 if(!text)return 0;
 if(/^\d+$/.test(text)){const n=Number(text);return text.length>=12?n:n*1000;}
 const iso=text.includes("T")?text:text.replace(" ","T");
 const parsed=Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(iso)?iso:iso+"Z");
 return Number.isFinite(parsed)?parsed:0;
}

function withLastActivity(store){
 const order=momentMs(store.last_order_at),product=momentMs(store.last_product_at);
 if(!order&&!product)return {...store,last_activity_at:null,last_activity_kind:null};
 const kind=order>=product?"order":"product";
 return {...store,last_activity_at:kind==="order"?store.last_order_at:store.last_product_at,last_activity_kind:kind};
}

export async function onRequestGet({request,env,params}){
 if(!await requireAdmin(request,env))return fail("Administrator sign-in required",401);
 const row=await env.DB.prepare(`SELECT ${STORE_COLUMNS} FROM stores s JOIN users u ON u.id=s.owner_id LEFT JOIN account_bans b ON b.user_id=u.id WHERE s.id=?`).bind(params.id).first();
 if(!row)return fail("Store not found",404);
 const orders=await env.DB.prepare("SELECT id,order_number,customer_name,customer_phone,total,status,payment_status,created_at FROM orders WHERE store_id=? ORDER BY created_at DESC LIMIT 8").bind(params.id).all();
 const products=await env.DB.prepare("SELECT id,name,price,stock,active,image_url,created_at FROM products WHERE store_id=? ORDER BY created_at DESC LIMIT 8").bind(params.id).all();
 return json({store:withLastActivity(row),orders:orders.results||[],products:products.results||[]});
}

export async function onRequestPost({request,env,params}){
 const actor=await requireAdmin(request,env);if(!actor)return fail("Administrator sign-in required",401);
 const d=await body(request);if(!d)return fail("Invalid request");
 const plan=clean(d.plan,30);
 if(!plans.includes(plan))return fail("Choose a valid plan",400);
 const store=await env.DB.prepare("SELECT id,owner_id,plan FROM stores WHERE id=?").bind(params.id).first();
 if(!store)return fail("Store not found",404);
 if(store.plan===plan)return fail("This store is already on that plan",409);
 const planRow=await env.DB.prepare("SELECT code,is_active,one_time_price FROM plans WHERE code=?").bind(plan).first();
 if(!planRow)return fail("This plan does not exist",404);
 if(!Number(planRow.is_active)&&plan!=="free")return fail("This plan is not available right now",400);
 /* A paid tier here is bought once, so it is granted the way a verified payment
    grants it: the tier stays and carries no end date. The free plan keeps no end
    date either. Nothing is charged by this endpoint - it records the change the
    owner made by hand, and the audit entry says so. */
 const oneTime=Number(planRow.one_time_price||0);
 const grantKind=plan==="free"?"subscription":(oneTime>0?"one_time":"subscription");
 const now=Date.now();
 const granted=await grantPlan(env,{
  storeId:store.id,
  ownerId:store.owner_id,
  currentPlan:store.plan,
  requestedPlan:plan,
  grantKind,
  paidAmountEgp:null,
  actor:actor.email,
  silent:true,
  now
 });
 if(!granted.ok)return fail(granted.reason==="plan_unavailable"?"This plan is not available right now":"The plan could not be changed",409);
 await auditAdmin(env,actor,"store_plan_changed","store",store.id,{
  from_plan:store.plan,
  to_plan:plan,
  grant_kind:grantKind,
  subscription_started_at:now,
  subscription_ends_at:granted.subscription_ends_at,
  source:"admin_console"
 });
 return json({ok:true,store_id:store.id,plan,from_plan:store.plan,grant_kind:grantKind,subscription_started_at:now,subscription_ends_at:granted.subscription_ends_at});
}
