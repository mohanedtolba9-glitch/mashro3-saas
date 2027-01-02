/* Moving a store down a tier, in two steps and never in one.
 *
 * GET  /api/plan-downgrade?plan=starter
 *      -> what this store loses, counted from its own rows
 * POST /api/plan-downgrade {requested_plan, confirm:true, acknowledged:N}
 *      -> files the downgrade request for the administrator
 *
 * Two things this endpoint refuses to do:
 *
 * 1. It never applies a downgrade by itself. The merchant's click files a request
 *    that the administrator approves, which is how every plan change on BAYNZO
 *    already works and the sentence on the plans page promises.
 * 2. It never trusts the client's idea of the losses. The list is recomputed here,
 *    and `acknowledged` must equal its length. A merchant who confirmed a screen
 *    showing four losses cannot approve a change that now takes seven: the answer
 *    is a 409 carrying the fresh list.
 *
 * The request row is a normal plan_change_requests row, so the administrator's
 * review screen, the audit log and the customer notification all keep working.
 * A downgrade is told apart from an upgrade by the plan ranks, not by a marker.
 */
import {json, fail, body, clean, id, userFrom, telegram} from "./_lib.js";
import {expireStaleIntents} from "./_plan-payments.js";
import {PLAN_COPY, planRank} from "./_plan-catalog.js";
import {downgradeLosses, downgradeSummaryText, isDowngrade, LOSS_COUNTERS} from "./_plan-downgrade.js";

const PLAN_COLUMNS = "code,name,monthly_price,one_time_price,is_active,sort_order,products_limit,monthly_orders_limit,inventory_level,analytics_level,customization_level,priority_support,theme_count";

async function storeFor(env, userId) {
  return env.DB.prepare(
    "SELECT id,name,plan,status,theme_id,legacy_access,monthly_price_egp,subscription_ends_at FROM stores WHERE owner_id=? ORDER BY created_at DESC LIMIT 1"
  ).bind(userId).first();
}

async function planRows(env) {
  try {
    const rows = await env.DB.prepare("SELECT " + PLAN_COLUMNS + " FROM plans").all();
    return rows.results || [];
  } catch {
    const rows = await env.DB.prepare("SELECT code,name,monthly_price,is_active,sort_order,products_limit,monthly_orders_limit,inventory_level,analytics_level,customization_level,priority_support FROM plans").all();
    return (rows.results || []).map(plan => ({...plan, one_time_price: ({free: 0, starter: 1490, pro: 2990, business: 5990}[plan.code] ?? 0), theme_count: ({free: 3, starter: 5, pro: 7, business: 10}[plan.code] || 3)}));
  }
}

/* A count that cannot fail the preview: a table a migration has not created yet
 * reads as zero, which is also the truth (the store has no rows there). */
async function countRows(env, sql, storeId) {
  try {
    const row = await env.DB.prepare(sql).bind(storeId).first();
    return Number(row?.total || 0);
  } catch {
    return 0;
  }
}

async function countsFor(env, store, losses) {
  const counts = {active_products: await countRows(env, "SELECT COUNT(*) total FROM products WHERE store_id=? AND active=1", store.id)};
  for (const item of losses) {
    const counter = LOSS_COUNTERS[item.id];
    if (!counter || counts[counter.key] !== undefined) continue;
    counts[counter.key] = await countRows(env, counter.sql, store.id);
  }
  return counts;
}

async function impactFor(env, store, plans, targetCode) {
  const currentPlan = plans.find(plan => plan.code === store.plan) || store.plan;
  const targetPlan = plans.find(plan => plan.code === targetCode);
  if (!targetPlan) return {ok: false, status: 400, message: "This plan is not available", code: "unavailable"};
  if (Number(targetPlan.is_active) === 0 && targetCode !== "free") return {ok: false, status: 400, message: "This plan is not available", code: "unavailable"};
  if (!isDowngrade(currentPlan, targetPlan)) return {ok: false, status: 400, message: "Choose a plan lower than your current one", code: "not_a_downgrade"};
  /* Two passes: the first tells us which capabilities are lost, the second fills in
   * the numbers, so the preview only reads the tables it will actually show. */
  const skeleton = downgradeLosses({store, currentPlan, targetPlan, counts: {}});
  const counts = await countsFor(env, store, skeleton);
  const losses = downgradeLosses({store, currentPlan, targetPlan, counts});
  const currentRow = plans.find(plan => plan.code === store.plan) || {};
  return {
    ok: true,
    from: {
      code: store.plan,
      name: currentRow.name || store.plan,
      name_ar: PLAN_COPY[store.plan]?.ar || currentRow.name || store.plan,
      one_time_price: Number(currentRow.one_time_price || 0)
    },
    to: {
      code: targetCode,
      name: targetPlan.name || targetCode,
      name_ar: PLAN_COPY[targetCode]?.ar || targetPlan.name || targetCode,
      one_time_price: Number(targetPlan.one_time_price || 0),
      products_limit: Number(targetPlan.products_limit ?? 0)
    },
    keeps_features: Number(store.legacy_access) === 1,
    losses,
    money: {
      paid: Number(currentRow.one_time_price || 0),
      target: Number(targetPlan.one_time_price || 0),
      difference: Math.max(0, Number(currentRow.one_time_price || 0) - Number(targetPlan.one_time_price || 0))
    }
  };
}

/* A request already in flight blocks a second one, exactly as it does for an
 * upgrade. A stale payment intent is expired first so an abandoned checkout never
 * holds the merchant hostage. */
async function blockers(env, storeId) {
  await expireStaleIntents(env, {storeId});
  const pendingIntent = await env.DB.prepare("SELECT id FROM plan_payment_intents WHERE store_id=? AND stage IN ('created','awaiting_review') LIMIT 1").bind(storeId).first();
  const pendingRequest = await env.DB.prepare("SELECT id FROM plan_change_requests WHERE store_id=? AND status='pending' LIMIT 1").bind(storeId).first();
  return {pendingIntent, pendingRequest};
}

export async function onRequestGet({request, env}) {
  const user = await userFrom(request, env);
  if (!user) return fail("Please sign in", 401);
  const store = await storeFor(env, user.id);
  if (!store) return fail("Store not found", 404);
  const target = clean(new URL(request.url).searchParams.get("plan") || "", 30);
  const impact = await impactFor(env, store, await planRows(env), target);
  if (!impact.ok) return fail(impact.message, impact.status);
  const block = await blockers(env, store.id);
  const blocked = block.pendingIntent ? "payment_in_progress" : block.pendingRequest ? "request_in_progress" : null;
  return json({ok: true, downgrade: true, blocked, ...impact});
}

export async function onRequestPost({request, env}) {
  const user = await userFrom(request, env);
  if (!user) return fail("Please sign in", 401);
  const data = await body(request);
  if (!data) return fail("Invalid request");
  const requested = clean(data.requested_plan, 30);
  const store = await storeFor(env, user.id);
  if (!store) return fail("Store not found", 404);
  if (!["active", "suspended"].includes(store.status)) return fail("This store cannot change plan", 403);
  if (data.confirm !== true) return fail("The downgrade needs an explicit confirmation", 400);

  const impact = await impactFor(env, store, await planRows(env), requested);
  if (!impact.ok) return fail(impact.message, impact.status);

  /* The merchant confirmed a specific list. If the store changed under him, the
   * fresh list goes back and he decides again. */
  const acknowledged = Number(data.acknowledged);
  if (!Number.isFinite(acknowledged) || acknowledged !== impact.losses.length) {
    return json({ok: false, code: "impact_changed", error: "The list of what you lose has changed. Review it and confirm again.", ...impact}, 409);
  }

  const block = await blockers(env, store.id);
  if (block.pendingIntent) return fail("You already have a payment in progress. Finish it before changing plan.", 409);
  if (block.pendingRequest) return fail("You already have a plan change request waiting for review", 409);

  const requestId = id();
  const note = ("نزول باقة: " + downgradeSummaryText(impact.losses, {fromName: impact.from.name_ar, toName: impact.to.name_ar})).slice(0, 480);
  await env.DB.prepare(
    "INSERT INTO plan_change_requests(id,store_id,owner_id,current_plan,requested_plan,billing_cycle,duration_months,customer_note) VALUES(?,?,?,?,?,'monthly',1,?)"
  ).bind(requestId, store.id, user.id, store.plan, requested, note).run();

  const alert = [
    "PLAN DOWNGRADE REQUEST",
    "Store: " + store.name,
    "Owner: " + user.name,
    "Email: " + user.email,
    "From: " + store.plan + " -> " + requested,
    "Losses acknowledged by the merchant:",
    ...impact.losses.map(item => "- " + item.en + (item.count_en ? " (" + item.count_en + ")" : "")),
    "Request ID: " + requestId,
    "No payment is involved: a downgrade grants no new tier."
  ].join("\n");
  const notified = await telegram(env, alert);

  return json({ok: true, request_id: requestId, status: "pending", notification_sent: notified, losses: impact.losses, from: impact.from, to: impact.to}, 201);
}
