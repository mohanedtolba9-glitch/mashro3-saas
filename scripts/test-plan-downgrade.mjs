/* Guards the downgrade flow: the list of what a store loses, the request it files,
 * and the fact that nothing moves until the administrator approves.
 *
 *   node scripts/test-plan-downgrade.mjs
 *
 * What it proves:
 *  1. Only a strictly lower tier is a downgrade. An upgrade keeps going through the
 *     priced checkout, and the same tier is a no-op.
 *  2. The loss list is derived from the plan catalogue, so a capability cannot be
 *     dropped on screen and kept by the API.
 *  3. The numbers are the merchant's own: products above the new limit, his
 *     campaigns, his reviews, his loyalty accounts. A store under the limit is not
 *     told it loses products.
 *  4. A grandfathered store is told the truth: capacity and theme change, features
 *     do not.
 *  5. The endpoint refuses an unconfirmed request, refuses an acknowledgement that
 *     no longer matches the list, writes no payment intent, and leaves the store on
 *     its current plan until an approval happens.
 *  6. Approving applies the lower tier without an invoice, and keeps a legacy
 *     monthly store's billing dates.
 */
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {dirname, resolve} from "node:path";
import {
  arabicCount,
  applyDowngrade,
  downgradeLosses,
  englishCount,
  isDowngrade,
  themeAllowedOn
} from "../functions/api/_plan-downgrade.js";
import {onRequestGet as downgradePreview, onRequestPost as downgradeRequest} from "../functions/api/plan-downgrade.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = file => readFile(resolve(root, file), "utf8");

/* ---- 1. Direction -------------------------------------------------------- */
assert.equal(isDowngrade("pro", "starter"), true, "growth -> start is a downgrade");
assert.equal(isDowngrade("business", "free"), true, "business -> free is a downgrade");
assert.equal(isDowngrade("starter", "pro"), false, "an upgrade is priced, not previewed");
assert.equal(isDowngrade("pro", "pro"), false, "the same tier is not a downgrade");
assert.equal(isDowngrade("nonsense", "starter"), false, "an unknown plan is never a downgrade");
assert.equal(isDowngrade("pro", "nonsense"), false);

/* ---- 2. Arabic and English counts ---------------------------------------- */
const CAMPAIGNS = {ar: {one: "حملة واحدة", two: "حملتين", few: "{n} حملات", many: "{n} حملة"}, en: {one: "1 campaign", many: "{n} campaigns"}};
assert.equal(arabicCount(1, CAMPAIGNS.ar), "حملة واحدة");
assert.equal(arabicCount(2, CAMPAIGNS.ar), "حملتين");
assert.equal(arabicCount(6, CAMPAIGNS.ar), "٦ حملات", "3 to 10 takes the plural form");
assert.equal(arabicCount(11, CAMPAIGNS.ar), "١١ حملة", "11 and up takes the singular form");
assert.equal(arabicCount(140, CAMPAIGNS.ar), "١٤٠ حملة");
assert.equal(englishCount(1, CAMPAIGNS.en), "1 campaign");
assert.equal(englishCount(6, CAMPAIGNS.en), "6 campaigns");

/* ---- 3. The list, from the catalogue ------------------------------------- */
const PLANS = {
  free: {code: "free", name: "Free", products_limit: 20, theme_count: 3, analytics_level: "basic", inventory_level: "basic", priority_support: 0},
  starter: {code: "starter", name: "Start", products_limit: 100, theme_count: 5, analytics_level: "basic", inventory_level: "basic", priority_support: 0},
  pro: {code: "pro", name: "Growth", products_limit: -1, theme_count: 7, analytics_level: "advanced", inventory_level: "advanced", priority_support: 1},
  business: {code: "business", name: "Business", products_limit: -1, theme_count: 10, analytics_level: "advanced", inventory_level: "advanced", priority_support: 2}
};
const ids = losses => losses.map(item => item.id).sort();
const store = (over = {}) => ({id: "store-1", plan: "pro", theme_id: "royal-gold", legacy_access: 0, ...over});

const proToStarter = downgradeLosses({
  store: store(),
  currentPlan: PLANS.pro,
  targetPlan: PLANS.starter,
  counts: {active_products: 240, campaigns: 6, marketing_links: 2, reviews: 24, loyalty_accounts: 0, referral_codes: 0, products_with_options: 3, products_with_gallery: 5}
});
assert.deepEqual(
  ids(proToStarter),
  ["analytics-advanced", "campaigns", "inventory-advanced", "marketing-links", "merchant-order-email", "product-limit", "product-reviews", "support-priority", "theme-reset"],
  "growth -> start loses exactly these, and keeps what Start includes"
);
const byId = (losses, id) => losses.find(item => item.id === id);
assert.equal(byId(proToStarter, "product-limit").count, 140, "240 products against a limit of 100 is 140 over");
assert.equal(byId(proToStarter, "product-limit").count_ar, "١٤٠ منتج فوق الحد");
assert.equal(byId(proToStarter, "campaigns").count, 6);
assert.equal(byId(proToStarter, "campaigns").count_ar, "٦ حملات محفوظة");
assert.equal(byId(proToStarter, "product-reviews").count_ar, "٢٤ تقييم");
assert.equal(byId(proToStarter, "theme-reset").count_ar, "Royal Gold", "the theme is named, not the id");
assert.ok(byId(proToStarter, "product-limit").effect_ar.includes("بتفضل ظاهرة"), "the merchant is told products are not hidden");
assert.ok(!byId(proToStarter, "theme-all"), "the theme is not listed twice");

/* Under the limit there is no product loss to warn about. */
const smallStore = downgradeLosses({store: store({theme_id: "urban-dark"}), currentPlan: PLANS.pro, targetPlan: PLANS.starter, counts: {active_products: 12}});
assert.equal(byId(smallStore, "product-limit"), undefined, "12 products against a limit of 100 is not a loss");
assert.equal(byId(smallStore, "theme-reset"), undefined, "Urban Night is a Start theme, so it stays");

/* Start -> Free: the paid capabilities that Start bought. */
const starterToFree = downgradeLosses({store: store({plan: "starter", theme_id: "classic-white"}), currentPlan: PLANS.starter, targetPlan: PLANS.free, counts: {active_products: 12, loyalty_accounts: 3, referral_codes: 1, products_with_options: 2, products_with_gallery: 1}});
assert.deepEqual(ids(starterToFree), ["csv-export", "loyalty", "product-images-multiple", "product-options", "referrals", "storefront-search-sort", "theme-all"]);
assert.equal(byId(starterToFree, "loyalty").count_ar, "٣ حسابات عملاء بالنقاط");
assert.equal(byId(starterToFree, "product-options").count, 2);

/* Business -> Growth: the two Business-only capabilities, the WhatsApp button, and
 * the Business-only theme the store is wearing. */
const businessToPro = downgradeLosses({store: store({plan: "business", theme_id: "obsidian-luxe"}), currentPlan: PLANS.business, targetPlan: PLANS.pro, counts: {active_products: 10}});
assert.deepEqual(ids(businessToPro), ["setup-with-us", "support-top", "theme-reset", "whatsapp-order-button"]);

/* A grandfathered store keeps its features whatever tier it sits on, so it is not
 * told it loses them. Capacity is still real. */
const grandfathered = downgradeLosses({store: store({legacy_access: 1}), currentPlan: PLANS.pro, targetPlan: PLANS.starter, counts: {active_products: 240}});
assert.deepEqual(ids(grandfathered), ["product-limit", "theme-reset"], "a grandfathered store loses capacity and the theme, not features");

/* Upgrades and no-ops produce nothing at all. */
assert.deepEqual(downgradeLosses({store: store({plan: "starter"}), currentPlan: PLANS.starter, targetPlan: PLANS.pro}), [], "an upgrade has no loss list");
assert.deepEqual(downgradeLosses({store: store(), currentPlan: PLANS.pro, targetPlan: PLANS.pro}), [], "the same tier has no loss list");

/* Theme entitlement follows THEME_ACCESS. */
assert.equal(themeAllowedOn("royal-gold", PLANS.starter), false, "Royal Gold is a Growth theme");
assert.equal(themeAllowedOn("royal-gold", PLANS.pro), true);
assert.equal(themeAllowedOn("urban-dark", PLANS.starter), true, "Urban Night is a Start theme");

/* ---- 4. The endpoints, against a real database ---------------------------- */
const MIGRATIONS = [
  "0003_commerce_and_recovery.sql",
  "0004_owner_recovery.sql",
  "0005_subscriptions_and_plan_limits.sql",
  "0006_account_monthly_pricing.sql",
  "0007_payment_settings_and_themes.sql",
  "0008_customer_support.sql",
  "0009_renewal_requests.sql",
  "0010_support_agents.sql",
  "0011_plan_change_requests.sql",
  "0012_plan_payment_intents.sql",
  "0014_annual_subscriptions.sql",
  "0015_store_telegram_chat.sql",
  "0016_coupons_and_chat_controls.sql",
  "0017_admin_audit_and_call_permissions.sql",
  "0018_customer_notifications_feedback.sql",
  "0019_support_read_receipts_replies.sql",
  "0020_support_messenger_controls.sql",
  "0021_support_calls.sql",
  "0022_customer_success_automation.sql",
  "0023_customer_success_idempotency.sql",
  "0024_marketing_campaigns.sql",
  "0025_growth_and_operations.sql",
  "0036_email_auth_and_customer_quick_login.sql",
  "0037_support_owner_approvals_and_audit.sql",
  "0038_correct_legacy_support_message.sql",
  "0041_one_time_plans.sql",
  "0042_plan_payment_review.sql",
  "0046_product_reviews.sql",
  "0047_product_options.sql",
  "0048_product_images.sql"
];

const db = new DatabaseSync(":memory:");
db.exec("PRAGMA foreign_keys=OFF");
db.exec(await read("schema.sql"));
for (const file of MIGRATIONS) db.exec(await read("migrations/" + file));
/* The session lookup reads these; they belong to the moderation migrations, which
 * are not part of this flow. Only the columns userFrom touches are needed. */
db.exec(`
CREATE TABLE IF NOT EXISTS account_bans(user_id TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE IF NOT EXISTS session_devices(session_hash TEXT PRIMARY KEY,device_hash TEXT);
CREATE TABLE IF NOT EXISTS device_bans(device_hash TEXT PRIMARY KEY,reason TEXT,expires_at INTEGER);
CREATE TABLE IF NOT EXISTS customer_devices(device_hash TEXT PRIMARY KEY,user_id TEXT,device_label TEXT,last_seen_at TEXT);
`);

const env = {
  DB: {
    prepare(sql) {
      return {
        _params: [],
        bind(...params) { this._params = params; return this; },
        async first() { const row = db.prepare(sql).get(...this._params); return row === undefined ? null : row; },
        async all() { return {results: db.prepare(sql).all(...this._params)}; },
        async run() { const info = db.prepare(sql).run(...this._params); return {meta: {changes: Number(info.changes)}}; }
      };
    },
    async batch(statements) { const out = []; for (const statement of statements) out.push(await statement.run()); return out; }
  }
};

const token = "downgrade-session-token";
const hash = async value => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))].map(x => x.toString(16).padStart(2, "0")).join("");
db.prepare("INSERT INTO users(id,name,email,password_hash,is_active) VALUES('owner-1','Mohaned','owner@example.test','x',1)").run();
db.prepare("INSERT INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,?)").run(await hash(token), "owner-1", Date.now() + 3600000);
db.prepare("INSERT INTO stores(id,owner_id,name,slug,status,plan,theme_id,monthly_price_egp,subscription_ends_at) VALUES('store-1','owner-1','DEZL Store','dezl-store','active','pro','royal-gold',0,NULL)").run();
for (let index = 0; index < 105; index += 1) {
  db.prepare("INSERT INTO products(id,store_id,name,price,stock,active) VALUES(?,?,?,?,?,1)").run("p-" + index, "store-1", "منتج " + index, 100, 5);
}
for (let index = 0; index < 4; index += 1) {
  db.prepare("INSERT INTO marketing_campaigns(id,store_id,title,channel,message,status) VALUES(?,?,?,?,?,?)").run("c-" + index, "store-1", "حملة " + index, "whatsapp", "رسالة", "active");
}
for (let index = 0; index < 3; index += 1) {
  db.prepare("INSERT INTO product_reviews(id,store_id,product_id,order_id,reviewer_phone_hash,reviewer_name,rating,comment) VALUES(?,?,?,?,?,?,?,?)").run("r-" + index, "store-1", "p-0", "o-1", "hash-" + index, "عميل", 5, "تمام");
}
db.prepare("INSERT INTO product_options(id,product_id,store_id,name,position) VALUES('o-1','p-0','store-1','المقاس',0)").run();
db.prepare("INSERT INTO product_images(id,product_id,store_id,url,position) VALUES('i-1','p-0','store-1','a.png',0)").run();
db.prepare("INSERT INTO storefront_loyalty_accounts(id,store_id,customer_phone_hash,points_balance) VALUES('l-1','store-1','h1',40)").run();
db.prepare("INSERT INTO referral_codes(id,store_id,code,reward_points) VALUES('rc-1','store-1','DEZL10',100)").run();

const authed = (path, init = {}) => new Request("https://baynzo.test" + path, {...init, headers: {Cookie: "mashro3_session=" + token, "Content-Type": "application/json", ...(init.headers || {})}});

/* 4a. The preview counts this store's own rows. */
const previewResponse = await downgradePreview({request: authed("/api/plan-downgrade?plan=starter"), env, params: {}});
assert.equal(previewResponse.status, 200, "the preview refused a valid downgrade");
const preview = await previewResponse.json();
assert.equal(preview.ok, true);
assert.equal(preview.from.code, "pro");
assert.equal(preview.to.code, "starter");
assert.equal(preview.blocked, null, "nothing is in flight for this store");
const previewIds = preview.losses.map(item => item.id).sort();
assert.ok(previewIds.includes("campaigns"), "the preview does not list the campaigns this store has");
const previewCampaigns = preview.losses.find(item => item.id === "campaigns");
assert.equal(previewCampaigns.count, 4, "the campaign count is not this store's own");
assert.equal(preview.losses.find(item => item.id === "product-limit").count, 5, "105 products against a limit of 100 is 5 over");
assert.equal(preview.losses.find(item => item.id === "product-reviews").count, 3);
assert.equal(preview.losses.find(item => item.id === "loyalty"), undefined, "Start keeps loyalty points, so they are not a loss");
assert.equal(preview.money.paid, 2990, "the preview names what the merchant already paid");
assert.equal(preview.money.difference, 1500, "and the difference a downgrade does not return");

/* 4b. An upgrade is refused by this endpoint: it is priced, not previewed. */
const upgradeAttempt = await downgradePreview({request: authed("/api/plan-downgrade?plan=business"), env, params: {}});
assert.equal(upgradeAttempt.status, 400, "the downgrade endpoint answered an upgrade");

/* 4c. No confirmation, no request. */
const unconfirmed = await downgradeRequest({request: authed("/api/plan-downgrade", {method: "POST", body: JSON.stringify({requested_plan: "starter"})}), env, params: {}});
assert.equal(unconfirmed.status, 400, "an unconfirmed downgrade was accepted");
assert.equal(db.prepare("SELECT COUNT(*) c FROM plan_change_requests").get().c, 0, "a refused request still wrote a row");

/* 4d. A stale acknowledgement is refused and the fresh list comes back. */
const stale = await downgradeRequest({request: authed("/api/plan-downgrade", {method: "POST", body: JSON.stringify({requested_plan: "starter", confirm: true, acknowledged: 2})}), env, params: {}});
assert.equal(stale.status, 409, "an acknowledgement that does not match the list was accepted");
const staleBody = await stale.json();
assert.equal(staleBody.code, "impact_changed");
assert.equal(staleBody.losses.length, preview.losses.length, "the refusal did not carry the fresh list");
assert.equal(db.prepare("SELECT COUNT(*) c FROM plan_change_requests").get().c, 0, "a refused request still wrote a row");

/* 4e. A confirmed request is filed, with no payment and no plan change. */
const accepted = await downgradeRequest({request: authed("/api/plan-downgrade", {method: "POST", body: JSON.stringify({requested_plan: "starter", confirm: true, acknowledged: preview.losses.length})}), env, params: {}});
assert.equal(accepted.status, 201, "a confirmed downgrade request was not filed");
const acceptedBody = await accepted.json();
assert.equal(acceptedBody.status, "pending");
const requestRow = db.prepare("SELECT * FROM plan_change_requests WHERE id=?").get(acceptedBody.request_id);
assert.equal(requestRow.requested_plan, "starter");
assert.equal(requestRow.current_plan, "pro");
assert.equal(requestRow.status, "pending");
assert.ok(requestRow.customer_note.includes("نزول باقة"), "the administrator cannot tell it is a downgrade from the note");
assert.ok(requestRow.customer_note.includes("بداية") && requestRow.customer_note.includes("نمو"), "the note does not name both tiers");
assert.equal(db.prepare("SELECT COUNT(*) c FROM plan_payment_intents").get().c, 0, "a downgrade must not open a payment intent");
assert.equal(db.prepare("SELECT plan FROM stores WHERE id='store-1'").get().plan, "pro", "the store moved before the administrator approved");

/* 4f. A second request waits behind the first. */
const second = await downgradeRequest({request: authed("/api/plan-downgrade", {method: "POST", body: JSON.stringify({requested_plan: "free", confirm: true, acknowledged: 0})}), env, params: {}});
assert.equal(second.status, 409, "a second request was accepted while one is pending");

/* ---- 5. Approval applies the tier without an invoice ---------------------- */
const storeRow = db.prepare("SELECT * FROM stores WHERE id='store-1'").get();
const applied = await applyDowngrade(env, {store: storeRow, requestedPlan: "starter", targetPlan: PLANS.starter});
assert.equal(applied.ok, true);
assert.equal(applied.theme_reset, true, "Royal Gold is not a Start theme and had to fall back");
const afterApply = db.prepare("SELECT * FROM stores WHERE id='store-1'").get();
assert.equal(afterApply.plan, "starter");
assert.equal(afterApply.theme_id, "classic-white", "the theme did not fall back");
assert.equal(Number(afterApply.monthly_price_egp), 0, "a one-time store must not start billing monthly");
assert.equal(afterApply.subscription_ends_at, null, "a one-time store has no end date");

/* A legacy monthly store keeps its own billing dates: a downgrade is not a refund
 * and not a new subscription. */
db.prepare("UPDATE stores SET plan='pro',monthly_price_egp=299,subscription_ends_at=? WHERE id='store-1'").run(Date.now() + 20 * 86400000);
const legacyStore = db.prepare("SELECT * FROM stores WHERE id='store-1'").get();
const legacyApplied = await applyDowngrade(env, {store: legacyStore, requestedPlan: "starter", targetPlan: {...PLANS.starter, monthly_price: 199}});
assert.equal(legacyApplied.legacy_monthly, true);
const afterLegacy = db.prepare("SELECT * FROM stores WHERE id='store-1'").get();
assert.equal(afterLegacy.plan, "starter");
assert.equal(Number(afterLegacy.monthly_price_egp), 199, "a monthly store pays the tier it moved to");
assert.equal(Number(afterLegacy.subscription_ends_at), Number(legacyStore.subscription_ends_at), "the paid month was not cut short");

/* ---- 6. The shipped code is wired the way this test assumes -------------- */
const adminApproval = await read("functions/api/admin/plan-requests/[id].js");
assert.ok(adminApproval.includes("applyDowngrade"), "the approval path does not apply a downgrade");
assert.ok(/const downgrade=isDowngrade\(row\.current_plan,row\.requested_plan\)/.test(adminApproval), "the approval path does not tell a downgrade from an upgrade by rank");
assert.ok(/if\(!downgrade&&\(Number\(plan\?\.monthly_price/.test(adminApproval), "a downgrade would still demand a payment it does not owe");
assert.ok(adminApproval.includes("if(!downgrade){"), "a downgrade would still run the paid grant path");

const client = await read("src/app.js");
assert.ok(client.includes('data-downgrade-plan='), "the plans screen has no way to start a downgrade");
assert.ok(client.includes("async function showDowngradePreview("), "the downgrade screen is missing");
assert.ok(client.includes("acknowledged:losses.length"), "the client does not send the list it showed");
assert.ok(/id="downgradeSubmit" '\+\(data\.blocked\?"disabled":""\)/.test(client), "the confirm button is not disabled while the request is blocked");
assert.ok(client.includes('id="downgradeAck"'), "there is no explicit acknowledgement before the request is filed");

const endpoint = await read("functions/api/plan-downgrade.js");
assert.ok(endpoint.includes("data.confirm !== true"), "the endpoint does not require an explicit confirmation");
assert.ok(endpoint.includes("acknowledged !== impact.losses.length"), "the endpoint does not check the acknowledgement against its own list");
assert.ok(!/plan_payment_intents\(id/.test(endpoint), "the downgrade endpoint must never open a payment intent");

console.log("plan downgrade: losses counted from the store, nothing applied without approval, no payment involved");
