/* Upgrade a store to a higher one-time tier by paying only the difference.
 *
 * GET  /api/plan-upgrade?plan=pro      -> the amount owed, computed from the plans table
 * POST /api/plan-upgrade {requested_plan}
 *      -> creates the payment intent for that amount and returns the checkout URL
 *
 * The amount is never accepted from the request. A store that already holds the
 * target tier, or already has an upgrade in flight, is refused, so the same
 * difference cannot be paid twice.
 */
import {json,fail,body,clean,id,userFrom} from "./_lib.js";
import {upgradeQuote,upgradeBlockReason} from "./_plan-pricing.js";

const PAYMENT_ORIGIN = "https://khofash-site.pages.dev";

async function readPlans(env) {
  try {
    const rows = await env.DB.prepare("SELECT code,name,monthly_price,one_time_price,is_active,sort_order FROM plans ORDER BY sort_order ASC").all();
    return rows.results || [];
  } catch {
    const rows = await env.DB.prepare("SELECT code,name,monthly_price,is_active,sort_order FROM plans ORDER BY sort_order ASC").all();
    return (rows.results || []).map(plan => ({...plan, one_time_price: ({free: 0, starter: 1490, pro: 2990, business: 5990}[plan.code] ?? 0)}));
  }
}

async function storeFor(env, userId) {
  return env.DB.prepare("SELECT id,name,plan,status FROM stores WHERE owner_id=? ORDER BY created_at DESC LIMIT 1").bind(userId).first();
}

async function blockers(env, storeId) {
  const pendingIntent = await env.DB.prepare("SELECT id FROM plan_payment_intents WHERE store_id=? AND status='pending' LIMIT 1").bind(storeId).first();
  const pendingRequest = await env.DB.prepare("SELECT id FROM plan_change_requests WHERE store_id=? AND status='pending' LIMIT 1").bind(storeId).first();
  return {pendingIntent, pendingRequest};
}

export async function onRequestGet({request,env}) {
  const user = await userFrom(request,env);
  if (!user) return fail("Please sign in",401);
  const store = await storeFor(env,user.id);
  if (!store) return fail("Store not found",404);
  const target = clean(new URL(request.url).searchParams.get("plan") || "",30);
  const quote = upgradeQuote({currentPlanCode: store.plan, targetPlanCode: target, plans: await readPlans(env)});
  if (!quote.ok) return fail("This is not an available upgrade",400);
  const block = upgradeBlockReason({storePlan: store.plan, targetPlanCode: target, ...(await blockers(env,store.id))});
  return json({ok: true, ...quote, blocked: block});
}

export async function onRequestPost({request,env}) {
  const user = await userFrom(request,env);
  if (!user) return fail("Please sign in",401);
  const data = await body(request);
  if (!data) return fail("Invalid request");
  const requested = clean(data.requested_plan,30);
  const store = await storeFor(env,user.id);
  if (!store) return fail("Store not found",404);
  if (!["active","suspended"].includes(store.status)) return fail("This store cannot change plan",403);

  const plans = await readPlans(env);
  const quote = upgradeQuote({currentPlanCode: store.plan, targetPlanCode: requested, plans});
  if (!quote.ok) {
    if (quote.reason === "not_an_upgrade") return fail("Choose a plan higher than your current one",400);
    return fail("This plan is not available",400);
  }
  const block = upgradeBlockReason({storePlan: store.plan, targetPlanCode: requested, ...(await blockers(env,store.id))});
  if (block === "already_on_plan") return fail("This is already your current plan",409);
  if (block === "payment_in_progress") return fail("You already have a payment in progress. Finish it before upgrading again.",409);
  if (block === "request_in_progress") return fail("You already have a plan request waiting for review",409);

  const intentId = id();
  await env.DB.prepare("INSERT INTO plan_payment_intents(id,store_id,owner_id,current_plan,requested_plan,amount_egp,billing_cycle,duration_months,base_amount_egp) VALUES(?,?,?,?,?,?,'monthly',1,?)")
    .bind(intentId,store.id,user.id,store.plan,requested,quote.amount,quote.price).run();

  const url = new URL(PAYMENT_ORIGIN + "/");
  url.searchParams.set("order", intentId);
  url.hash = String(quote.amount);
  return json({ok: true, intent_id: intentId, ...quote, payment_url: url.toString()});
}
