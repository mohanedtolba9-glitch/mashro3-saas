/* Upgrade a store to a higher one-time tier by paying only the difference.
 *
 * GET  /api/plan-upgrade?plan=pro      -> the amount owed, computed from the plans table
 * POST /api/plan-upgrade {requested_plan}
 *      -> creates the payment intent for that amount and returns it
 *
 * The amount is never accepted from the request. A store that already holds the
 * target tier, or already has an upgrade in flight, is refused, so the same
 * difference cannot be paid twice.
 *
 * The intent is paid inside BAYNZO: the merchant uploads the transfer
 * screenshot (/api/plan-payment-proof) and the owner approves it. There is no
 * external payment page and no link that can go stale.
 */
import {json,fail,body,clean,id,userFrom} from "./_lib.js";
import {upgradeQuote,upgradeBlockReason} from "./_plan-pricing.js";
import {intentPayload,expireStaleIntents,STAGE,INTENT_TTL_MS} from "./_plan-payments.js";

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

/* An upgrade is blocked only by a checkout that is still open. Stale intents are
 * expired first (see _plan-payments.js), so a merchant is never stuck behind an
 * abandoned payment. */
async function blockers(env, storeId) {
  await expireStaleIntents(env, {storeId});
  const pendingIntent = await env.DB.prepare("SELECT id FROM plan_payment_intents WHERE store_id=? AND stage IN ('created','awaiting_review') LIMIT 1").bind(storeId).first();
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
  const now = Date.now();
  /* grant_kind is what tells the approval to keep the tier for good: this intent
   * was priced as a one-time purchase of the difference, not as a month. */
  await env.DB.prepare("INSERT INTO plan_payment_intents(id,store_id,owner_id,current_plan,requested_plan,amount_egp,billing_cycle,duration_months,base_amount_egp,stage,expires_at,grant_kind) VALUES(?,?,?,?,?,?,'monthly',1,?,?,?,'one_time')")
    .bind(intentId,store.id,user.id,store.plan,requested,quote.amount,quote.price,STAGE.CREATED,now+INTENT_TTL_MS).run();

  const intent = await env.DB.prepare("SELECT * FROM plan_payment_intents WHERE id=?").bind(intentId).first();
  return json({ok: true, intent_id: intentId, ...quote, amount_egp: quote.amount, payment: await intentPayload(env,intent,store)},201);
}
