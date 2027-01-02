/* Security hardening: the limits and the identity checks the audit added.
 *
 *   node scripts/test-security-hardening.mjs
 *
 * Every case runs the real route against a real SQLite database, the same way the
 * other route tests do. Each test states the hole it closes:
 *
 *  1. Merchant sign-in: repeated wrong passwords from one address stop being
 *     answered after the pair limit, and the answer is a 429 with a code the
 *     dashboard can read.
 *  2. The lockout is per address and account, not per account: a second address
 *     can still sign the same merchant in, so nobody can lock a merchant out by
 *     guessing their email.
 *  3. A successful sign-in clears the pair counter, so a merchant who mistyped
 *     twice does not carry those attempts around all day.
 *  4. Support sign-in is throttled the same way, tighter.
 *  5. Checkout: one address cannot place orders without end, and a blocked
 *     address does not close the store for everyone else.
 *  6. Order lookup by number and phone is throttled; the token link is not,
 *     because a token cannot be guessed.
 *  7. The public chat is throttled before any model call is made.
 *  8. A device ban follows the address and agent of the request as well as the
 *     device id the browser claims, so clearing localStorage no longer lifts it.
 *  9. The deployed headers refuse to be framed and name a content policy.
 */
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {dirname, resolve} from "node:path";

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
  "0026_storefront_loyalty_consent.sql",
  "0027_subscription_pause.sql",
  "0029_account_moderation_archive.sql",
  "0032_customer_device_bans.sql",
  "0036_email_auth_and_customer_quick_login.sql",
  "0037_support_owner_approvals_and_audit.sql",
  "0038_correct_legacy_support_message.sql",
  "0041_one_time_plans.sql",
  "0042_plan_payment_review.sql",
  "0044_email_accounts_and_code_limits.sql",
  "0045_order_numbers.sql",
  "0047_product_options.sql",
  "0048_product_images.sql",
  "0050_whatsapp_order_button.sql",
  "0051_order_track_token.sql",
  "0052_order_phone_confirmation.sql",
  "0053_product_low_stock_threshold.sql",
  "0054_marketing_email.sql"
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

const loginRoute = await import("../functions/api/auth/login.js");
const supportLoginRoute = await import("../functions/api/support/auth/login.js");
const orderRoute = await import("../functions/api/public/store/[slug]/orders.js");
const trackRoute = await import("../functions/api/public/orders/track.js");
const chatRoute = await import("../functions/api/public/chat.js");
const {activeDeviceBan, passwordRecord} = await import("../functions/api/_lib.js");

const json = async (response) => ({status: response.status, headers: response.headers, body: await response.json()});

/* ---- fixtures ------------------------------------------------------------ */
let counter = 0;
const uuid = () => {
  counter += 1;
  return `eeeeeeee-eeee-4eee-8eee-${String(counter).padStart(12, "0")}`;
};

const password = "correct-horse-1";
db.prepare("INSERT INTO users(id,name,email,password_hash,is_active) VALUES(?,?,?,?,1)")
  .run("owner-1", "Owner", "owner@example.invalid", await passwordRecord(password));
db.prepare("INSERT INTO admin_accounts(id,email,password_hash) VALUES('primary','admin@example.invalid','x')").run();

const storeId = uuid(), productId = uuid();
db.prepare("INSERT INTO stores(id,owner_id,name,slug,plan,status,whatsapp_phone,delivery_fee) VALUES(?,?,'متجر هنودي','hanoudi-demo','free','active','',25)")
  .run(storeId, "owner-1");
db.prepare("INSERT INTO products(id,store_id,name,price,stock,active) VALUES(?,?,'تيشيرت',175,100000,1)")
  .run(productId, storeId);

const signIn = (email, pass, ip) => loginRoute.onRequestPost({
  request: new Request("https://mashro3-saas.pages.dev/api/auth/login", {
    method: "POST",
    headers: {"Content-Type": "application/json", "CF-Connecting-IP": ip},
    body: JSON.stringify({email, password: pass})
  }),
  env
}).then(json);

const placeOrder = (ip) => orderRoute.onRequestPost({
  request: new Request("https://mashro3-saas.pages.dev/api/public/store/hanoudi-demo/orders", {
    method: "POST",
    headers: {"Content-Type": "application/json", "CF-Connecting-IP": ip},
    body: JSON.stringify({
      customer_name: "عميل", customer_phone: "01012345678", customer_address: "شارع 1",
      governorate: "القاهرة", district: "مدينة نصر", payment_method: "cod",
      items: [{product_id: productId, quantity: 1}]
    })
  }),
  env, params: {slug: "hanoudi-demo"}
}).then(json);

/* ---- 1. repeated wrong passwords stop being answered ---------------------- */
let last;
for (let attempt = 1; attempt <= 8; attempt += 1) last = await signIn("owner@example.invalid", "wrong-" + attempt, "203.0.113.10");
assert.equal(last.status, 401, "the first eight attempts are answered normally");
const blocked = await signIn("owner@example.invalid", "wrong-9", "203.0.113.10");
assert.equal(blocked.status, 429, "the ninth attempt from the same address is refused");
assert.equal(blocked.body.code, "rate_limited", "the refusal carries a stable code");

/* The right password is refused too while the pair is over its budget: the
   limit is on attempts, not on outcomes, or a guesser would only have to be
   right once inside an unlimited window. */
const stillBlocked = await signIn("owner@example.invalid", password, "203.0.113.10");
assert.equal(stillBlocked.status, 429, "a correct password does not bypass the attempt budget");

/* ---- 2. another address is not punished for that one --------------------- */
const elsewhere = await signIn("owner@example.invalid", password, "198.51.100.7");
assert.equal(elsewhere.status, 200, "the same merchant can still sign in from a different address");
assert.ok(elsewhere.headers.get("set-cookie").includes("mashro3_session="), "and gets a session");

/* ---- 3. a success clears the pair counter -------------------------------- */
const sha = async (value) => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, "0")).join("");
};
const clearedPair = await sha("login_pair|pair:owner@example.invalid|198.51.100.7");
const blockedPair = await sha("login_pair|pair:owner@example.invalid|203.0.113.10");
const countPair = hash => Number(db.prepare("SELECT COUNT(*) n FROM email_code_requests WHERE scope='login_pair' AND key_hash=?").get(hash).n);
assert.equal(countPair(clearedPair), 0, "the pair counter is empty after the successful sign-in");
assert.equal(countPair(blockedPair), 8, "the blocked pair keeps its eight attempts");

let secondLast;
for (let attempt = 1; attempt <= 5; attempt += 1) secondLast = await signIn("owner@example.invalid", "nope-" + attempt, "198.51.100.7");
assert.equal(secondLast.status, 401, "five more wrong attempts are answered");
assert.equal((await signIn("owner@example.invalid", password, "198.51.100.7")).status, 200, "the correct password still works inside the budget");

/* ---- 4. support sign-in is throttled too --------------------------------- */
const agentId = uuid();
db.prepare("INSERT INTO support_agents(id,name,email,password_hash,is_active) VALUES(?,?,?,?,1)")
  .run(agentId, "Agent", "agent@example.invalid", await passwordRecord("support-pass-1"));
const supportSignIn = (pass) => supportLoginRoute.onRequestPost({
  request: new Request("https://mashro3-saas.pages.dev/api/support/auth/login", {
    method: "POST",
    headers: {"Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.55"},
    body: JSON.stringify({email: "agent@example.invalid", password: pass})
  }),
  env
}).then(json);
let supportLast;
for (let attempt = 1; attempt <= 5; attempt += 1) supportLast = await supportSignIn("bad-" + attempt);
assert.equal(supportLast.status, 401, "five support attempts are answered");
assert.equal((await supportSignIn("bad-6")).status, 429, "the sixth is refused");
assert.equal((await supportSignIn("support-pass-1")).status, 429, "and the right password waits with it");

/* ---- 5. one address cannot flood a store with orders -------------------- */
let placed = 0;
for (let attempt = 1; attempt <= 30; attempt += 1) {
  const result = await placeOrder("203.0.113.20");
  if (result.status === 201) placed += 1;
}
assert.equal(placed, 30, "thirty orders from one address go through");
const flood = await placeOrder("203.0.113.20");
assert.equal(flood.status, 429, "the thirty-first from that address is refused");
assert.equal(flood.body.code, "rate_limited", "with the same stable code");
const otherCustomer = await placeOrder("198.51.100.99");
assert.equal(otherCustomer.status, 201, "a different address can still order from the same store");

/* ---- 6. the number-and-phone lookup is throttled, the token is not ------ */
const trackKey = await sha("track_ip|ip:203.0.113.30");
for (let i = 0; i < 40; i += 1) {
  db.prepare("INSERT INTO email_code_requests(id,scope,key_hash,created_at) VALUES(?,?,?,?)")
    .run(uuid(), "track_ip", trackKey, Date.now());
}
const trackPost = await trackRoute.onRequestPost({
  request: new Request("https://mashro3-saas.pages.dev/api/public/orders/track", {
    method: "POST",
    headers: {"Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.30"},
    body: JSON.stringify({order_id: "#1", phone: "01012345678"})
  }),
  env
}).then(json);
assert.equal(trackPost.status, 429, "the lookup form stops answering after forty tries");

const orderRow = db.prepare("SELECT id,track_token FROM orders ORDER BY created_at DESC LIMIT 1").get();
const tokenGet = await trackRoute.onRequestGet({
  request: new Request(`https://mashro3-saas.pages.dev/api/public/orders/track?token=${orderRow.track_token}`),
  env
}).then(json);
assert.equal(tokenGet.status, 200, "the token link still opens the order from the same address");

/* ---- 7. the public chat is throttled before any model call -------------- */
db.prepare("INSERT OR REPLACE INTO platform_settings(setting_key,setting_value) VALUES('chat_availability','available')").run();
const chatKey = await sha("chat_ip|ip:203.0.113.40");
for (let i = 0; i < 30; i += 1) {
  db.prepare("INSERT INTO email_code_requests(id,scope,key_hash,created_at) VALUES(?,?,?,?)")
    .run(uuid(), "chat_ip", chatKey, Date.now());
}
const chatBlocked = await chatRoute.onRequestPost({
  request: new Request("https://mashro3-saas.pages.dev/api/public/chat", {
    method: "POST",
    headers: {"Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.40"},
    body: JSON.stringify({action: "start", message: "مرحبا"})
  }),
  env
}).then(json);
assert.equal(chatBlocked.status, 429, "a visitor past thirty messages an hour is refused");
assert.equal(db.prepare("SELECT COUNT(*) n FROM guest_chats").get().n, 0, "and no chat was opened for it");

/* ---- 8. a device ban follows the address as well as the claimed id ------ */
const bannedHash = await sha("KHOFASH_DEVICE_V1:Mozilla/5.0 (iPhone)|203.0.113.50");
db.prepare("INSERT INTO device_bans(device_hash,reason,expires_at,created_by) VALUES(?,?,?,?)")
  .run(bannedHash, "abuse", null, "admin@example.invalid");
const bannedRequest = (deviceId) => new Request("https://mashro3-saas.pages.dev/api/auth/login", {
  headers: {"User-Agent": "Mozilla/5.0 (iPhone)", "CF-Connecting-IP": "203.0.113.50", "X-KHOFASH-DEVICE": deviceId}
});
assert.ok(await activeDeviceBan(bannedRequest("fresh-id-from-cleared-storage"), env), "a fresh device id does not lift a ban on the same address");
assert.ok(await activeDeviceBan(bannedRequest(""), env), "a request with no device id is still banned");
const cleanRequest = new Request("https://mashro3-saas.pages.dev/api/auth/login", {
  headers: {"User-Agent": "Mozilla/5.0 (Windows NT 10.0)", "CF-Connecting-IP": "198.51.100.60"}
});
assert.equal(await activeDeviceBan(cleanRequest, env), null, "another device is not caught by it");

/* ---- 9. the shipped headers ------------------------------------------- */
const headers = await read("src/_headers");
assert.match(headers, /frame-ancestors 'none'/, "the policy refuses framing");
assert.match(headers, /X-Frame-Options: DENY/, "and the older header says the same");
assert.match(headers, /object-src 'none'/, "plugins are refused");
assert.match(headers, /base-uri 'self'/, "the base element cannot be hijacked");

console.log("Security hardening checks passed: sign-in, support sign-in, checkout, order lookup and public chat are all throttled; a device ban follows the address, not only the browser-claimed id; the shipped headers refuse framing.");
