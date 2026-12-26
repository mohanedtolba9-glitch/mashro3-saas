/* The WhatsApp order button is the merchant's choice.
 *
 *   node scripts/test-whatsapp-order-button.mjs
 *
 * The button exists to open a chat with the store's own number, and only when the
 * store asked for it. So these tests pin the three things a wrong build would break:
 *
 *  1. Off by default: a store that never touched the setting has no button, even
 *     when it already has a WhatsApp number saved for transfer payments.
 *  2. On, with a number: the storefront is told the store's own normalised number,
 *     in the one shape wa.me accepts, and never the platform's number.
 *  3. On, without a usable number: still no button, and the dashboard is told the
 *     button is not ready so it can ask for the number instead of silently doing
 *     nothing.
 *  4. The merchant's choice survives a save that does not mention it, and the number
 *     is normalised the same way on both sides of the wire.
 *  5. Checkout is untouched: the button is additive and the order path still exists.
 */
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {dirname, resolve} from "node:path";
import {createHash} from "node:crypto";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = file => readFile(resolve(root, file), "utf8");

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
  "0027_subscription_pause.sql",
  "0029_account_moderation_archive.sql",
  "0032_customer_device_bans.sql",
  "0036_email_auth_and_customer_quick_login.sql",
  "0037_support_owner_approvals_and_audit.sql",
  "0038_correct_legacy_support_message.sql",
  "0041_one_time_plans.sql",
  "0042_plan_payment_review.sql",
  "0050_whatsapp_order_button.sql"
];

const db = new DatabaseSync(":memory:");
db.exec("PRAGMA foreign_keys=OFF");
db.exec(await read("schema.sql"));
for (const file of MIGRATIONS) db.exec(await read("migrations/" + file));

const env = {
  DB: {
    prepare(sql) {
      return {
        _params: [],
        bind(...params) { this._params = params; return this; },
        async first() {
          const row = db.prepare(sql).get(...this._params);
          return row === undefined ? null : row;
        },
        async all() { return {results: db.prepare(sql).all(...this._params)}; },
        async run() {
          const info = db.prepare(sql).run(...this._params);
          return {meta: {changes: Number(info.changes)}, changes: Number(info.changes)};
        }
      };
    },
    async batch(statements) {
      const out = [];
      for (const statement of statements) out.push(await statement.run());
      return out;
    }
  }
};

const publicStoreRoute = await import("../functions/api/public/store/[slug].js");
const storeRoute = await import("../functions/api/store.js");
const phone = await import("../functions/api/_phone.js");
const share = await import("../src/share.js");

/* ---- fixtures ------------------------------------------------------------ */
let counter = 0;
const uuid = () => {
  counter += 1;
  return `cccccccc-cccc-4ccc-8ccc-${String(counter).padStart(12, "0")}`;
};

function seedStore({whatsappPhone = "", enabled = null, slug = null, plan = "business"} = {}) {
  const userId = uuid(), storeId = uuid(), token = "token-" + userId;
  const storeSlug = slug || "store-" + storeId.slice(-8);
  db.prepare("INSERT INTO users(id,name,email,password_hash,is_active) VALUES(?,?,?,?,1)")
    .run(userId, "Owner", `owner-${userId}@example.invalid`, "x");
  db.prepare("INSERT INTO stores(id,owner_id,name,slug,plan,status,whatsapp_phone) VALUES(?,?,?,?,?,'active',?)")
    .run(storeId, userId, "متجر هنودي", storeSlug, plan, whatsappPhone);
  /* null means "never touched the setting": the column keeps the migration default. */
  if (enabled !== null) db.prepare("UPDATE stores SET whatsapp_order_enabled=? WHERE id=?").run(enabled, storeId);
  const hash = createHash("sha256").update(token).digest("hex");
  db.prepare("INSERT INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,?)").run(hash, userId, Date.now() + 3600000);
  return {userId, storeId, slug: storeSlug, cookie: `mashro3_session=${token}`};
}

async function readStorefront(slug) {
  const response = await publicStoreRoute.onRequestGet({env, params: {slug}});
  return {status: response.status, body: await response.json()};
}

async function saveSettings(store, payload) {
  const request = new Request("https://mashro3-saas.pages.dev/api/store", {
    method: "PUT",
    headers: {"Content-Type": "application/json", Cookie: store.cookie},
    body: JSON.stringify({name: "متجر هنودي", slug: store.slug, description: "", phone: "", payment_instructions: "", delivery_fee: 0, theme_id: "classic-white", ...payload})
  });
  const response = await storeRoute.onRequestPut({request, env});
  return {status: response.status, body: await response.json()};
}

const stored = id => db.prepare("SELECT whatsapp_phone,whatsapp_order_enabled FROM stores WHERE id=?").get(id);

/* ---- 1. Off by default, even with a number saved ------------------------- */
{
  const store = seedStore({whatsappPhone: "01012345678"});
  const view = await readStorefront(store.slug);
  assert.equal(view.status, 200);
  assert.equal(stored(store.storeId).whatsapp_order_enabled, 0, "the migration default is off");
  assert.equal(view.body.store.whatsapp_order, null, "a store that never turned the button on gets no button");
  assert.equal(view.body.store.whatsapp_phone, "01012345678", "the transfer number is still published for the checkout it already serves");
}

/* ---- 2. On, with a usable number ----------------------------------------- */
{
  const store = seedStore({whatsappPhone: "01012345678", enabled: 1});
  const view = await readStorefront(store.slug);
  assert.deepEqual(view.body.store.whatsapp_order, {number: "201012345678"}, "the storefront gets the store's own number in wa.me shape");
  const href = share.whatsappOrderUrl({number: view.body.store.whatsapp_order.number, name: view.body.store.name, lang: "ar", origin: "https://mashro3-saas.pages.dev", slug: store.slug});
  assert.ok(href.startsWith("https://wa.me/201012345678?text="), "the button opens the merchant's own number");
  assert.ok(!href.includes("wa.me/201013424033"), "the platform's own number is never used for a storefront button");
  const message = decodeURIComponent(href.split("text=")[1]);
  assert.ok(message.includes("متجر هنودي"), "the message names the store");
  assert.ok(message.includes("/s/" + store.slug), "the message carries the store link");
}

/* ---- 3. On, but no usable number ----------------------------------------- */
{
  const empty = seedStore({whatsappPhone: "", enabled: 1});
  assert.equal((await readStorefront(empty.slug)).body.store.whatsapp_order, null, "no number means no button");
  const landline = seedStore({whatsappPhone: "0223456789", enabled: 1});
  assert.equal((await readStorefront(landline.slug)).body.store.whatsapp_order, null, "a landline is not a WhatsApp number");
  const halfTyped = seedStore({whatsappPhone: "0101234", enabled: 1});
  assert.equal((await readStorefront(halfTyped.slug)).body.store.whatsapp_order, null, "a half-typed number never becomes a button");

  const saved = await saveSettings(empty, {whatsapp_order_enabled: "on"});
  assert.equal(saved.status, 200);
  assert.equal(saved.body.whatsapp_order_ready, false, "the dashboard is told the button cannot work yet");
  assert.equal(stored(empty.storeId).whatsapp_order_enabled, 1, "the switch itself is still the merchant's choice");
}

/* ---- 4. Saving the setting, and leaving it alone ------------------------- */
{
  const store = seedStore({whatsappPhone: "01012345678"});
  const on = await saveSettings(store, {whatsapp_phone: "01012345678", whatsapp_order_enabled: "on"});
  assert.equal(on.body.whatsapp_order_ready, true, "a valid number makes the button ready");
  assert.equal(stored(store.storeId).whatsapp_order_enabled, 1);

  /* A save that does not mention the field (an older dashboard bundle) must not
   * switch the merchant's button off behind their back. */
  const untouched = await saveSettings(store, {whatsapp_phone: "01012345678", description: "وصف جديد"});
  assert.equal(untouched.status, 200);
  assert.equal(stored(store.storeId).whatsapp_order_enabled, 1, "an unrelated save leaves the choice alone");

  const off = await saveSettings(store, {whatsapp_phone: "01012345678", whatsapp_order_enabled: null});
  assert.equal(off.status, 200);
  assert.equal(stored(store.storeId).whatsapp_order_enabled, 1, "null is not a way to switch it off");
  const explicitOff = await saveSettings(store, {whatsapp_phone: "01012345678", whatsapp_order_enabled: false});
  assert.equal(stored(store.storeId).whatsapp_order_enabled, 0, "the merchant can switch it back off");
  assert.equal((await readStorefront(store.slug)).body.store.whatsapp_order, null);
}

/* ---- 5. One normalisation on both sides of the wire ---------------------- */
{
  const shapes = ["01012345678", "1012345678", "+201012345678", "00201012345678", "0101 234 5678", "٠١٠١٢٣٤٥٦٧٨", "01112345678", "01512345678", "01212345678", "0101234567", "0223456789", "", null, "010123456789"];
  for (const shape of shapes) {
    assert.equal(share.isEgyptianMobile(shape), phone.isEgyptianMobile(shape), `the client and server disagree about ${JSON.stringify(shape)}`);
  }
  assert.equal(phone.normalizeEgyptianMobile("٠١٠١٢٣٤٥٦٧٨"), "+201012345678", "Arabic-Indic digits are the same number");
  assert.equal(phone.whatsappNumber("01012345678"), "201012345678");
  assert.equal(phone.whatsappNumber("0223456789"), "", "a landline has no WhatsApp form here");
}

/* ---- 6. The storefront code and the checkout are both still there -------- */
{
  const app = await read("src/app.js");
  assert.ok(/function storeWhatsappOrderHref\(product\)\{[\s\S]*?store\?\.whatsapp_order\?\.number/.test(app), "the storefront reads the number from the store payload");
  /* The hero's trust strip is what a customer reads first, and it showed «متابعة
   * عبر واتساب» on stores that had no WhatsApp at all. The badge and the button
   * now hang off the same value, and that value only exists for a number the
   * storefront can actually open a chat with - not merely a truthy string. */
  assert.ok(/if\(!isEgyptianMobile\(number\)\)return ""/.test(app), "the storefront validates the number before offering the badge or the button");
  assert.ok(app.includes("${waOrderHref?'<span>✓ متابعة عبر واتساب</span>':''}"), "the trust badge is rendered only when there is a usable number");
  assert.ok(app.includes("${waOrderHref?`<div class=\"store-wa-order\">"), "the button is rendered only when there is a usable number");
  assert.ok(!/<span>✓ متابعة عبر واتساب<\/span>[^`]*`/.test(app.replace("${waOrderHref?'<span>✓ متابعة عبر واتساب</span>':''}", "")), "no unconditional WhatsApp badge is left in the hero");
  assert.ok(!/wa\.me\/\d{8,}/.test(app), "no phone number is hardcoded in the storefront");
  assert.ok(app.includes("storeWhatsappOrderHref(product)"), "the product sheet offers the same button");
  assert.ok(/function checkout\(\)/.test(app), "the normal checkout stays");
  assert.ok(app.includes('"/api/public/store/"+encodeURIComponent(store.slug)+"/orders"'), "checkout still posts the order it always posted");
  assert.ok(app.includes('name="whatsapp_order_enabled"'), "the dashboard has the toggle");
  /* The settings panel is one single-quoted template string. An escaped quote inside it is
   * not a quote to the browser: it closes nothing, and the rest of the expression is printed
   * on the page as source. That shipped once in this branch and showed the merchant a raw
   * "+(Number(store.whatsapp_order_enabled)..." line under the toggle. */
  assert.ok(!/\\'\+\(Number\(store\.whatsapp_order_enabled\)/.test(app), "the toggle markup closes its template string with a real quote, not an escape");
  assert.ok(/\+\(Number\(store\.whatsapp_order_enabled\)===1&&!isEgyptianMobile\(store\.whatsapp_phone\)\?'<div class="notice"/.test(app), "the missing-number prompt is rendered by the condition, not printed as text");
  const css = await read("src/style.css");
  assert.match(css, /\.btn\.wa-order-btn\{/, "the button has its own style");
  assert.match(css, /@media\(max-width:520px\)\{\.store-wa-order\{display:grid/, "it goes full width on a phone");
}

console.log("WhatsApp order button verified: off by default, the store's own number, no button without one, checkout untouched.");

/* ---- 6. The button is sold on أعمال -------------------------------------- */
{
  /* A store on a lower plan is refused by the API, and the refusal names the
     capability and the plan that includes it instead of hiding a control. */
  const free = seedStore({whatsappPhone: "01012345678", plan: "free"});
  const refused = await saveSettings(free, {whatsapp_phone: "01012345678", whatsapp_order_enabled: "on"});
  assert.equal(refused.status, 403, "a free store was allowed to switch the button on");
  assert.equal(refused.body.code, "plan_feature_required", "the refusal carries the stable plan code");
  assert.equal(refused.body.feature, "whatsapp-order-button", "the refusal names the capability");
  assert.equal(refused.body.required_plan, "business", "the refusal names the plan that includes it");
  assert.equal(stored(free.storeId).whatsapp_order_enabled, 0, "the refused save changed nothing");

  const business = seedStore({whatsappPhone: "01012345678", plan: "business"});
  const allowed = await saveSettings(business, {whatsapp_phone: "01012345678", whatsapp_order_enabled: "on"});
  assert.equal(allowed.status, 200, "a store on أعمال was refused the button");
  assert.equal(stored(business.storeId).whatsapp_order_enabled, 1, "the button is on for the plan that includes it");

  /* Turning it off stays allowed on any plan, so a store can always undo it. */
  const off = await saveSettings(free, {whatsapp_phone: "01012345678", whatsapp_order_enabled: false});
  assert.equal(off.status, 200, "turning the button off must never be refused");
}
console.log("whatsapp order button: أعمال only, and turning it off is always allowed");
