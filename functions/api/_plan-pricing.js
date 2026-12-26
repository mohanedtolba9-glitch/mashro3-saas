/* One-time tier pricing: what a merchant owes to move up a tier.
 *
 * Prices live in the plans table (`one_time_price`). The difference is always
 * derived here, from those rows, and never from anything the client sends:
 *
 *   amount = price(target tier) - price(current tier)
 *
 * So Free -> Business costs the full Business price, Start -> Business costs
 * Business minus Start (never one step's price for two steps), and a store that
 * already holds the target tier owes nothing and is refused.
 */
import {planRank} from "./_plan-catalog.js";

/* The one-time prices as published, exactly as migrations/0040_one_time_plans.sql
 * sets them. Nothing quotes these numbers: the plans table does. They exist so a
 * test can prove the migration and the code agree, and so a database without the
 * one_time_price column fails loudly instead of quoting a made-up price. */
export const PUBLISHED_ONE_TIME_PRICES = Object.freeze({free: 0, starter: 1490, pro: 2990, business: 5990});
export const ONE_TIME_PRICING_MIGRATION = "migrations/0040_one_time_plans.sql";

/* True when the error is "the plans table has no one_time_price column", which
 * means the one-time migration has not been applied to this database. */
export function isMissingOneTimePriceColumn(error) {
  return /no such column:?\s*"?one_time_price/i.test(String(error?.message || error));
}

export function oneTimePrice(plan) {
  return Number(plan?.one_time_price || 0);
}

/* {ok, from, to, price, credit, amount} or {ok:false, reason}. */
export function upgradeQuote({currentPlanCode, targetPlanCode, plans}) {
  const list = plans || [];
  const current = list.find(plan => plan.code === currentPlanCode);
  const target = list.find(plan => plan.code === targetPlanCode);
  if (!target || Number(target.is_active) === 0) return {ok: false, reason: "unavailable"};
  if (planRank(targetPlanCode) <= planRank(currentPlanCode)) return {ok: false, reason: "not_an_upgrade"};
  const price = oneTimePrice(target);
  const credit = Math.max(0, oneTimePrice(current));
  const amount = price - credit;
  if (amount <= 0) return {ok: false, reason: "nothing_due"};
  return {ok: true, from: currentPlanCode, to: targetPlanCode, price, credit, amount};
}

/* Why an upgrade must not start again: already there, or one is already in flight.
 * Both guards make a double payment impossible from the merchant's side. */
export function upgradeBlockReason({storePlan, targetPlanCode, pendingIntent, pendingRequest}) {
  if (storePlan === targetPlanCode) return "already_on_plan";
  if (pendingIntent) return "payment_in_progress";
  if (pendingRequest) return "request_in_progress";
  return null;
}

/* True when a verified payment is exactly the difference for this upgrade, which
 * is what tells the approval step to grant the tier for good instead of 30 days. */
export function isUpgradePayment({currentPlanCode, requestedPlanCode, paidAmount, plans}) {
  const quote = upgradeQuote({currentPlanCode, targetPlanCode: requestedPlanCode, plans});
  return quote.ok && Number(paidAmount) === quote.amount;
}
