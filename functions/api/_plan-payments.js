/* In-app plan payment: review lifecycle, expiry and the single grant seam.
 *
 * The merchant never leaves BAYNZO. They pick a paid plan, the server prices an
 * intent (plan_payment_intents), the app shows the wallet number and InstaPay
 * address from platform_settings, the merchant transfers and uploads the
 * transfer screenshot, and the owner approves or rejects that intent from the
 * admin panel or the Telegram buttons.
 *
 * The lifecycle lives in `stage`:
 *
 *   created          intent priced, waiting for the merchant to transfer
 *   awaiting_review  screenshot uploaded, waiting for the owner's decision
 *   approved         the owner accepted it and the plan was granted
 *   rejected         the owner refused it; review_note says why
 *   expired          the intent timed out (or the merchant cancelled it)
 *
 * `status` keeps its original three values for anything that still reads it
 * ('pending' while open, 'completed' when approved, 'expired' otherwise), but
 * every decision in this file reads `stage`, because the old CHECK constraint
 * cannot express awaiting_review or rejected without rebuilding the table.
 *
 * applyPaymentResult() is the seam for a real gateway later (Paymob, Kashier):
 * a gateway webhook only has to call it with the intent id and the verified
 * amount, and the plan is granted by the same code path the admin panel and
 * Telegram use. Nothing else has to change.
 */
import {id, clean, notifyCustomer, auditAdmin, getTelegramToken} from "./_lib.js";
import {upgradeQuote} from "./_plan-pricing.js";
import {preCouponAmount} from "./_plan-coupon.js";

export const STAGE = Object.freeze({
  CREATED: "created",
  AWAITING_REVIEW: "awaiting_review",
  APPROVED: "approved",
  REJECTED: "rejected",
  EXPIRED: "expired"
});
/* Stages that keep a store from starting another payment. */
export const OPEN_STAGES = Object.freeze([STAGE.CREATED, STAGE.AWAITING_REVIEW]);
/* A priced intent the merchant has not used yet expires after a day. */
export const INTENT_TTL_MS = 24 * 60 * 60 * 1000;
/* A submitted transfer the owner has not decided on blocks a second payment for
 * three days, then releases the store so it can never be locked out for good. */
export const REVIEW_TTL_MS = 72 * 60 * 60 * 1000;
/* Screenshots are compressed in the browser before upload; this is the ceiling
 * the API accepts, well inside a D1 row. */
export const MAX_PROOF_BYTES = 800 * 1024;
export const MAX_PROOF_BASE64 = 1100 * 1024;
export const PROOF_MIME_TYPES = Object.freeze(["image/png", "image/jpeg", "image/webp"]);

/* Where the money goes, read from platform_settings — never hardcoded here. */
export const PAYMENT_METHODS = Object.freeze([
  {id: "wallet", valueKey: "payment_wallet_number", enabledKey: "payment_wallet_enabled", labelAr: "محفظة إلكترونية (فودافون كاش / اتصالات / أورنج)", labelEn: "Mobile wallet"},
  {id: "instapay", valueKey: "payment_instapay_username", enabledKey: "payment_instapay_enabled", labelAr: "إنستاباي (InstaPay)", labelEn: "InstaPay"},
  {id: "telda", valueKey: "payment_telda_username", enabledKey: "payment_telda_enabled", labelAr: "تيلدا (Telda)", labelEn: "Telda"}
]);

const DEFAULT_METHOD_VALUES = Object.freeze({
  payment_wallet_number: "",
  payment_instapay_username: "",
  payment_telda_username: ""
});

export function addMonths(timestamp, months) {
  const d = new Date(Number(timestamp));
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + Number(months || 1));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.getTime();
}

export function isOpenStage(stage) {
  return OPEN_STAGES.includes(String(stage || ""));
}

/* When an intent stops blocking the store. Legacy rows have no expires_at. */
export function intentDeadline(row) {
  const explicit = Number(row?.expires_at || 0);
  if (explicit > 0) return explicit;
  const created = Date.parse(String(row?.created_at || "").replace(" ", "T") + "Z");
  const base = Number.isFinite(created) ? created : Date.now();
  return base + INTENT_TTL_MS;
}

export function stageLabelAr(stage) {
  return ({
    created: "بانتظار التحويل",
    awaiting_review: "بانتظار مراجعة الإدارة",
    approved: "تم اعتماد الدفع",
    rejected: "مرفوض",
    expired: "انتهت صلاحيته"
  })[String(stage || "")] || "غير معروف";
}

/* True once migration 0042 has been applied to this database. The payment flow
 * ships with the app but the columns arrive with a migration, so a deployment
 * that landed before its migration says so plainly instead of throwing a 500. */
export async function paymentSchemaReady(env) {
  try {
    await env.DB.prepare("SELECT stage FROM plan_payment_intents LIMIT 1").first();
    return true;
  } catch {
    return false;
  }
}

/* The wallet number / InstaPay address the merchant is told to transfer to. */
export async function readPaymentMethods(env) {
  const keys = PAYMENT_METHODS.flatMap(method => [method.valueKey, method.enabledKey]);
  const values = {...DEFAULT_METHOD_VALUES};
  try {
    const marks = keys.map(() => "?").join(",");
    const rows = await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key IN (" + marks + ")").bind(...keys).all();
    for (const row of rows.results || []) values[row.setting_key] = String(row.setting_value ?? "");
  } catch (error) {
    console.error("Payment settings read failed", error?.message || error);
  }
  return PAYMENT_METHODS.map(method => {
    const value = clean(values[method.valueKey], 120);
    const enabled = values[method.enabledKey] === undefined || values[method.enabledKey] === "" ? true : values[method.enabledKey] === "1";
    return {id: method.id, label_ar: method.labelAr, label_en: method.labelEn, value, enabled: enabled && !!value};
  }).filter(method => method.enabled);
}

/* Frees every store from a checkout it never finished, regardless of coupons:
 * a pending intent older than its deadline is expired so a new payment can start. */
export async function expireStaleIntents(env, {storeId = null, now = Date.now()} = {}) {
  const scope = storeId ? "store_id=? AND " : "";
  const params = storeId ? [storeId, now] : [now];
  const stale = await env.DB.prepare(
    "SELECT id FROM plan_payment_intents WHERE " + scope +
    "stage IN ('created','awaiting_review') AND " +
    "((expires_at IS NOT NULL AND expires_at>0 AND expires_at<=?) OR " +
    "(expires_at IS NULL AND created_at<datetime('now','-1 day')))"
  ).bind(...params).all();
  const ids = (stale.results || []).map(row => row.id);
  if (!ids.length) return 0;
  const marks = ids.map(() => "?").join(",");
  await env.DB.batch([
    env.DB.prepare("UPDATE coupon_redemptions SET status='released' WHERE reference_type='plan' AND status='reserved' AND reference_id IN (" + marks + ")").bind(...ids),
    env.DB.prepare("UPDATE plan_payment_intents SET stage='expired',status='expired',reviewed_at=? WHERE id IN (" + marks + ") AND stage IN ('created','awaiting_review')").bind(now, ...ids)
  ]);
  return ids.length;
}

export async function openIntentForStore(env, storeId, now = Date.now()) {
  await expireStaleIntents(env, {storeId, now});
  return env.DB.prepare(
    "SELECT * FROM plan_payment_intents WHERE store_id=? AND stage IN ('created','awaiting_review') ORDER BY created_at DESC LIMIT 1"
  ).bind(storeId).first();
}

export async function latestSettledIntent(env, storeId) {
  return env.DB.prepare(
    "SELECT * FROM plan_payment_intents WHERE store_id=? AND stage IN ('rejected','expired','approved') ORDER BY created_at DESC LIMIT 1"
  ).bind(storeId).first();
}

export async function proofForIntent(env, intentId) {
  return env.DB.prepare(
    "SELECT id,intent_id,mime_type,byte_size,reported_amount_egp,merchant_note,method,created_at FROM plan_payment_proofs WHERE intent_id=? ORDER BY created_at DESC LIMIT 1"
  ).bind(intentId).first();
}

/* Which kind of grant a paid intent earns.
 *
 * A payment that equals the one-time difference for the tier is a one-time
 * purchase: the store keeps the tier for good, with no end date. Anything else
 * that still carries a monthly price is the legacy subscription path, which
 * grants the number of months the intent was priced for.
 */
export function grantKindFor({currentPlan, requestedPlan, paidAmountEgp, billingCycle, durationMonths, plans}) {
  const paid = Number(paidAmountEgp);
  const quote = upgradeQuote({currentPlanCode: currentPlan, targetPlanCode: requestedPlan, plans: plans || []});
  if (quote.ok && Number.isSafeInteger(paid) && paid === quote.amount) {
    return {kind: "one_time", months: null};
  }
  const cycle = String(billingCycle || "monthly") === "yearly" ? "yearly" : "monthly";
  return {kind: "subscription", months: cycle === "yearly" ? 12 : Math.max(1, Math.min(12, Number(durationMonths || 1)))};
}

export function subscriptionMonths(intent) {
  const cycle = String(intent?.billing_cycle || "monthly") === "yearly" ? "yearly" : "monthly";
  return cycle === "yearly" ? 12 : Math.max(1, Math.min(12, Number(intent?.duration_months || 1)));
}

/* How an intent was priced decides how it is granted, so a merchant who pays a
 * discounted (or a different, admin-accepted) amount still gets the tier they
 * bought. Intents created before grant_kind existed fall back to the amount test
 * in grantKindFor(). */
export function grantForIntent(intent, plans) {
  const stored = String(intent?.grant_kind || "");
  if (stored === "one_time" || stored === "subscription") {
    return {kind: stored, months: stored === "one_time" ? null : subscriptionMonths(intent)};
  }
  return grantKindFor({
    currentPlan: intent?.current_plan,
    requestedPlan: intent?.requested_plan,
    paidAmountEgp: Number(intent?.amount_egp),
    billingCycle: intent?.billing_cycle,
    durationMonths: intent?.duration_months,
    plans: plans || []
  });
}

export function themeForPlan(code) {
  return ({free: "classic-white", starter: "urban-dark", pro: "royal-gold", business: "obsidian-luxe"})[String(code || "")] || null;
}

/* The single place a plan is granted.
 *
 * Used by applyPaymentResult() below (admin panel, Telegram and, later, a real
 * gateway) and by the free-plan request path, so every route that moves a store
 * to another plan writes the same columns and the same invoice.
 */
export async function grantPlan(env, options) {
  const {
    storeId,
    ownerId,
    currentPlan = "",
    requestedPlan,
    billingCycle = "monthly",
    durationMonths = 1,
    paidAmountEgp = null,
    grantKind = "",
    actor = "",
    note = "",
    requestId = "",
    silent = false,
    skipInvoice = false,
    now = Date.now()
  } = options || {};
  const plan = await env.DB.prepare("SELECT code,name,is_active,monthly_price,one_time_price FROM plans WHERE code=?").bind(requestedPlan).first();
  if (!plan) return {ok: false, reason: "plan_not_found"};
  if (!Number(plan.is_active) && String(requestedPlan) !== "free") return {ok: false, reason: "plan_unavailable"};

  const paid = paidAmountEgp === null || paidAmountEgp === undefined ? null : Number(paidAmountEgp);
  const kind = grantKind || (paid !== null && Number(plan.one_time_price || 0) > 0 ? "one_time" : "subscription");
  /* The free plan is permanent and carries no price at all: 99 here was the trial model's
   * post-trial renewal figure, which left a free store quoting a monthly price it never pays. */
  const monthlyPrice = String(requestedPlan) === "free" ? 0 : Number(plan.monthly_price || 0);

  let update;
  let endsAt = null;
  if (String(requestedPlan) === "free") {
    /* The free plan has no end date. */
    update = env.DB.prepare(
      "UPDATE stores SET plan='free',monthly_price_egp=?,subscription_cycle='monthly',subscription_amount_egp=?,theme_id='classic-white',subscription_started_at=?,subscription_ends_at=NULL,status='active' WHERE id=?"
    ).bind(monthlyPrice, monthlyPrice, now, storeId);
  } else if (kind === "one_time") {
    /* Bought once: keep the tier for good and leave the merchant's theme alone.
     * subscription_cycle is left as it was because its CHECK constraint only
     * allows the legacy monthly/yearly values; a one-time tier is identified by
     * monthly_price_egp=0 with no end date, which is what subscriptionState()
     * reads as permanent. */
    update = env.DB.prepare(
      "UPDATE stores SET plan=?,monthly_price_egp=0,subscription_amount_egp=?,subscription_started_at=?,subscription_ends_at=NULL,status='active' WHERE id=?"
    ).bind(requestedPlan, paid ?? Number(plan.one_time_price || 0), now, storeId);
  } else {
    const months = Math.max(1, Math.min(12, Number(durationMonths || 1)));
    endsAt = addMonths(now, months);
    update = env.DB.prepare(
      "UPDATE stores SET plan=?,monthly_price_egp=?,subscription_cycle=?,subscription_amount_egp=?,theme_id=COALESCE(?,theme_id),subscription_started_at=?,subscription_ends_at=?,status='active' WHERE id=?"
    ).bind(requestedPlan, monthlyPrice, String(billingCycle) === "yearly" ? "yearly" : "monthly", paid ?? monthlyPrice, themeForPlan(requestedPlan), now, endsAt, storeId);
  }
  const changed = await update.run();
  if (!Number(changed.meta?.changes || 0)) return {ok: false, reason: "store_not_found"};

  if (paid !== null && paid > 0 && requestId && !skipInvoice) {
    const label = String(requestedPlan) === "free" ? "free" : (kind === "one_time" ? "one-time" : String(billingCycle || "monthly"));
    await env.DB.prepare(
      "INSERT OR IGNORE INTO subscription_invoices(id,store_id,owner_id,amount_egp,description,status,reference_id) VALUES(?,?,?,?,?,'paid',?)"
    ).bind(id(), storeId, ownerId, paid, "تغيير الباقة إلى " + requestedPlan + " · " + label, "plan:" + requestId).run().catch(() => null);
  }

  if (!silent) {
    await notifyCustomer(
      env, ownerId, storeId, "plan_change",
      "تم تحديث باقتك",
      "تم تفعيل الباقة الجديدة: " + requestedPlan + (kind === "one_time" ? " · دفعة واحدة ومفتوحة بدون مدة" : ""),
      requestId
    );
  }

  return {ok: true, plan: requestedPlan, kind, monthly_price_egp: kind === "one_time" ? 0 : monthlyPrice, subscription_ends_at: endsAt};
}

/* The seam: take a payment result and grant the plan.
 *
 * A gateway integration later calls this with {intentId, result:"paid",
 * paidAmountEgp, actor:"gateway:paymob", reference}. The admin panel and the
 * Telegram buttons call it with an admin actor. It is idempotent, so a repeated
 * gateway callback cannot grant the same plan twice.
 */
export async function applyPaymentResult(env, options) {
  const {
    intentId,
    result = "paid",
    paidAmountEgp = null,
    actor = "",
    note = "",
    source = "admin",
    now = Date.now()
  } = options || {};
  if (!/^[a-f0-9-]{36}$/i.test(String(intentId || ""))) return {ok: false, reason: "invalid_intent"};
  const intent = await env.DB.prepare("SELECT * FROM plan_payment_intents WHERE id=?").bind(intentId).first();
  if (!intent) return {ok: false, reason: "intent_not_found"};
  if (intent.stage === STAGE.APPROVED) {
    return {ok: true, already: true, stage: STAGE.APPROVED, store_id: intent.store_id, requested_plan: intent.requested_plan};
  }

  const approving = ["paid", "approved", "verified"].includes(String(result));
  const decidedNote = clean(note, 500);
  const decidedBy = clean(actor, 190);

  if (!approving) {
    await env.DB.batch([
      env.DB.prepare("UPDATE plan_payment_intents SET stage='rejected',status='expired',reviewed_at=?,reviewed_by=?,review_note=? WHERE id=? AND stage<>'approved'").bind(now, decidedBy, decidedNote, intentId),
      env.DB.prepare("INSERT OR IGNORE INTO plan_change_requests(id,store_id,owner_id,current_plan,requested_plan,billing_cycle,duration_months,customer_note,status,admin_note,decided_at) VALUES(?,?,?,?,?,?,?,?,'rejected',?,?)").bind(intentId, intent.store_id, intent.owner_id, intent.current_plan, intent.requested_plan, intent.billing_cycle || "monthly", Number(intent.duration_months || 1), "دفع الباقة: " + intent.amount_egp + " جنيه · مرجع " + intentId, decidedNote, now),
      env.DB.prepare("UPDATE coupon_redemptions SET status='released' WHERE reference_type='plan' AND reference_id=? AND status IN ('reserved','redeemed')").bind(intentId)
    ]);
    await notifyCustomer(
      env, intent.owner_id, intent.store_id, "plan_change",
      "لم يتم قبول الدفع",
      decidedNote ? "سبب الرفض: " + decidedNote + " · تقدر تبدأ دفع جديد من صفحة الباقات." : "لم نقبل الدفع ده. تقدر تبدأ دفع جديد من صفحة الباقات.",
      intentId
    );
    await auditAdmin(env, {email: decidedBy || "platform-admin"}, "plan_payment_rejected", "plan_payment_intent", intentId, {store_id: intent.store_id, requested_plan: intent.requested_plan, source, note: decidedNote});
    return {ok: true, stage: STAGE.REJECTED, store_id: intent.store_id, requested_plan: intent.requested_plan};
  }

  /* Approving. The amount is the verified one when the caller has it (gateway or
   * admin confirming the transfer), otherwise what the merchant declared. */
  const paid = paidAmountEgp === null || paidAmountEgp === undefined
    ? Number(intent.reported_amount_egp ?? intent.amount_egp)
    : Number(paidAmountEgp);
  if (!Number.isSafeInteger(paid) || paid <= 0) return {ok: false, reason: "invalid_amount"};

  const plans = await env.DB.prepare("SELECT code,is_active,monthly_price,one_time_price FROM plans").all();
  const grant = grantForIntent(intent, plans.results || []);

  const requestNote = decidedNote || ("تم التحقق من التحويل · " + paid + " جنيه · مرجع الدفع " + intentId + (grant.kind === "one_time" ? " · دفعة واحدة" : ""));
  await env.DB.batch([
    env.DB.prepare("UPDATE plan_payment_intents SET stage='approved',status='completed',completed_at=?,reviewed_at=?,reviewed_by=?,review_note=?,paid_amount_egp=?,grant_kind=? WHERE id=? AND stage<>'approved'").bind(now, now, decidedBy, decidedNote, paid, grant.kind, intentId),
    env.DB.prepare("INSERT OR IGNORE INTO plan_change_requests(id,store_id,owner_id,current_plan,requested_plan,billing_cycle,duration_months,customer_note,status,admin_note,decided_at) VALUES(?,?,?,?,?,?,?,?,'approved',?,?)").bind(intentId, intent.store_id, intent.owner_id, intent.current_plan, intent.requested_plan, intent.billing_cycle || "monthly", Number(intent.duration_months || 1), "دفع الباقة: " + paid + " جنيه · مرجع " + intentId, requestNote, now),
    env.DB.prepare("UPDATE coupon_redemptions SET status='redeemed' WHERE reference_type='plan' AND reference_id=? AND status='reserved'").bind(intentId)
  ]);

  const granted = await grantPlan(env, {
    storeId: intent.store_id,
    ownerId: intent.owner_id,
    currentPlan: intent.current_plan,
    requestedPlan: intent.requested_plan,
    billingCycle: intent.billing_cycle,
    durationMonths: grant.months || intent.duration_months,
    paidAmountEgp: paid,
    grantKind: grant.kind,
    actor: decidedBy,
    note: decidedNote,
    requestId: intentId,
    now
  });
  if (!granted.ok) return {ok: false, reason: granted.reason};

  await auditAdmin(env, {email: decidedBy || "platform-admin"}, "plan_payment_approved", "plan_payment_intent", intentId, {
    store_id: intent.store_id,
    requested_plan: intent.requested_plan,
    paid_amount_egp: paid,
    amount_due_egp: Number(intent.amount_egp),
    grant_kind: grant.kind,
    source
  });
  return {ok: true, stage: STAGE.APPROVED, store_id: intent.store_id, requested_plan: intent.requested_plan, grant: granted};
}

/* Everything the in-app payment screen renders. The amount, the plan name and
 * the transfer destinations all come from the server; nothing here is client input. */
export async function intentPayload(env, intent, store) {
  const plan = await env.DB.prepare("SELECT code,name FROM plans WHERE code=?").bind(intent.requested_plan).first();
  const methods = await readPaymentMethods(env);
  const reported = intent.reported_amount_egp === null || intent.reported_amount_egp === undefined ? null : Number(intent.reported_amount_egp);
  /* What this payment cost before a discount code, so the screen can show the
   * code, what it took off, and the amount actually due. */
  const oneTime = {};
  try {
    const rows = await env.DB.prepare("SELECT code,one_time_price FROM plans WHERE code IN (?,?)").bind(intent.requested_plan, intent.current_plan).all();
    for (const row of rows.results || []) oneTime[row.code] = Number(row.one_time_price || 0);
  } catch { /* migration 0041 not applied: fall back to the stored amount */ }
  const preCoupon = preCouponAmount(intent, {oneTime});
  return {
    intent_id: intent.id,
    stage: intent.stage,
    status: intent.status,
    store_name: store?.name || "",
    plan_name: plan?.name || intent.requested_plan,
    plan_code: intent.requested_plan,
    current_plan: intent.current_plan,
    amount_egp: Number(intent.amount_egp),
    pre_coupon_amount_egp: preCoupon,
    coupon_code: intent.coupon_code || "",
    coupon_discount_percent: Number(intent.coupon_discount_percent || 0),
    coupon_discount_egp: Math.max(0, preCoupon - Number(intent.amount_egp)),
    billing_cycle: intent.billing_cycle || "monthly",
    duration_months: Number(intent.duration_months || 1),
    reference: intent.id,
    created_at: intent.created_at,
    expires_at: intentDeadline(intent),
    submitted_at: intent.submitted_at || null,
    payment_method: intent.payment_method || "",
    reported_amount_egp: reported,
    amount_matches: reported === null ? null : reported === Number(intent.amount_egp),
    review_note: intent.review_note || "",
    proof_uploaded: !!intent.proof_id,
    methods
  };
}

export function proofBytes(proof) {
  const raw = String(proof?.image_base64 || "");
  if (!raw) return null;
  try {
    return Uint8Array.from(atob(raw), ch => ch.charCodeAt(0));
  } catch {
    return null;
  }
}

/* Sends the owner the transfer screenshot with the same approve/reject buttons
 * the Telegram flow already uses. Best effort: a Telegram outage never blocks a
 * merchant's upload. */
export async function notifyAdminsPaymentSubmitted(env, {intent, proof, store, owner, origin = ""}) {
  try {
    const token = await getTelegramToken(env);
    if (!token || !env.TELEGRAM_CHAT_ID) return false;
    const reported = proof?.reported_amount_egp === null || proof?.reported_amount_egp === undefined ? null : Number(proof.reported_amount_egp);
    const mismatch = reported !== null && reported !== Number(intent.amount_egp);
    const lines = [
      "PAID PLAN CHANGE REQUEST",
      "Store: " + (store?.name || "—"),
      "Owner: " + (owner?.name || "—"),
      "Email: " + (owner?.email || "—"),
      "Current plan: " + (intent.current_plan || "—"),
      "Requested plan: " + (intent.requested_plan || "—"),
      "Billing cycle: " + (intent.billing_cycle || "monthly"),
      "Duration months: " + Number(intent.duration_months || 1),
      "Amount due: EGP " + Number(intent.amount_egp),
      "Merchant says they paid: EGP " + (reported === null ? "—" : reported),
      mismatch ? "⚠️ AMOUNT MISMATCH — check the screenshot before approving" : "Amount matches the quote",
      "Method: " + (proof?.method || intent.payment_method || "—"),
      proof?.merchant_note ? "Merchant note: " + proof.merchant_note : "",
      "Payment reference: " + intent.id,
      "Request ID: " + intent.id,
      "Payment status: AWAITING REVIEW",
      "",
      "Choose an action below or reply to this message with: موافقة / رفض"
    ].filter(Boolean);
    const caption = lines.join("\n").slice(0, 1000);
    const keyboard = {inline_keyboard: [[
      {text: "✅ Approve plan change", callback_data: "plan:approve:" + intent.id},
      {text: "✖ Reject", callback_data: "plan:reject:" + intent.id}
    ]]};
    const bytes = proofBytes(proof);
    let messageId = null;
    let chatId = String(env.TELEGRAM_CHAT_ID);
    if (bytes && bytes.length) {
      const form = new FormData();
      form.append("chat_id", chatId);
      form.append("caption", caption);
      form.append("reply_markup", JSON.stringify(keyboard));
      form.append("photo", new Blob([bytes], {type: proof.mime_type || "image/jpeg"}), "transfer-proof.jpg");
      const response = await fetch("https://api.telegram.org/bot" + token + "/sendPhoto", {method: "POST", body: form});
      const result = await response.json().catch(() => ({ok: false}));
      if (response.ok && result.ok) {
        messageId = result.result?.message_id ?? null;
        chatId = String(result.result?.chat?.id || chatId);
      }
    }
    if (!messageId) {
      const response = await fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({chat_id: chatId, text: caption + "\n\n(الصورة مرفوعة داخل لوحة الإدارة)", reply_markup: keyboard, disable_web_page_preview: true})
      });
      const result = await response.json().catch(() => ({ok: false}));
      if (!response.ok || !result.ok) {
        console.error("Telegram payment notification failed", result?.description || response.status);
        return false;
      }
      messageId = result.result?.message_id ?? null;
      chatId = String(result.result?.chat?.id || chatId);
    }
    if (messageId) {
      await env.DB.prepare("INSERT OR IGNORE INTO telegram_plan_notifications(intent_id,telegram_chat_id,telegram_message_id) VALUES(?,?,?)")
        .bind(intent.id, chatId, messageId).run().catch(() => null);
    }
    return true;
  } catch (error) {
    console.error("Telegram payment notification failed", error?.message || error);
    return false;
  }
}
