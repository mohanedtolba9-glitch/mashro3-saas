/* A free store must come back from a suspension, and the console must show the seats
 * the API actually counts.
 *
 * Two faults, one shape: a NULL read as a number.
 *
 * 1. Activating a store compared `Number(subscription_ends_at||0)+5 days` with now, so a
 *    free store - which has no end date at all, by design - was 0 + 5 days in the past
 *    and was refused with "Subscription expired. Renew the store before activating it."
 *    in English. The store stayed offline with no way back from the panel.
 * 2. The free-tier seats card read d.free_tier.count off /api/admin/stores, a key that
 *    response has never carried, so it drew 0 / 20 with nothing left while the API's own
 *    counter said one store was on the plan and nineteen places were open.
 *
 * These assertions pin the rule (NULL never expires, a real end date still refuses) and
 * the card (it reads stats.free_tier_*).
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { onRequestPatch as updateStore } from "../functions/api/admin/[id].js";
import { getPublicStore } from "../functions/api/_lib.js";

const db = new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE admin_accounts(id TEXT PRIMARY KEY,email TEXT);
CREATE TABLE admin_sessions(token_hash TEXT PRIMARY KEY,expires_at INTEGER);
CREATE TABLE admin_devices(token_hash TEXT PRIMARY KEY,last_seen_at TEXT);
CREATE TABLE admin_audit_logs(id TEXT PRIMARY KEY,actor_email TEXT,action TEXT,entity_type TEXT,entity_id TEXT,details_json TEXT);
CREATE TABLE sessions(id_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER);
CREATE TABLE plans(code TEXT PRIMARY KEY,name TEXT,is_active INTEGER,monthly_price INTEGER);
CREATE TABLE stores(id TEXT PRIMARY KEY,owner_id TEXT,name TEXT,slug TEXT,status TEXT,plan TEXT,theme_id TEXT DEFAULT 'classic-white',monthly_price_egp INTEGER,subscription_cycle TEXT,subscription_amount_egp INTEGER,subscription_started_at INTEGER,subscription_ends_at INTEGER,subscription_paused_at INTEGER,subscription_pause_until INTEGER,suspension_reason TEXT NOT NULL DEFAULT '',suspended_at INTEGER,suspended_by TEXT NOT NULL DEFAULT '',telegram_chat_id TEXT DEFAULT '',created_at TEXT DEFAULT CURRENT_TIMESTAMP);
INSERT INTO admin_accounts(id,email) VALUES('primary','admin@example.test');
INSERT INTO plans(code,name,is_active,monthly_price) VALUES('free','Trial',1,0),('starter','Starter',1,199),('pro','Pro',1,349),('business','Business',1,699);
`);

const day = 24 * 60 * 60 * 1000;
const now = Date.now();

/* Three stores: a permanent free one (no end date), a paid one whose term ran out long
 * ago, and a paid one that is still inside its five-day grace window. */
db.prepare("INSERT INTO stores(id,owner_id,name,slug,status,plan,monthly_price_egp,subscription_started_at,subscription_ends_at) VALUES('store-free','owner-free','Free Store','free-store','suspended','free',0,?,NULL)").run(now - 40 * day);
db.prepare("INSERT INTO stores(id,owner_id,name,slug,status,plan,monthly_price_egp,subscription_started_at,subscription_ends_at) VALUES('store-expired','owner-expired','Expired Store','expired-store','suspended','pro',349,?,?)").run(now - 60 * day, now - 20 * day);
db.prepare("INSERT INTO stores(id,owner_id,name,slug,status,plan,monthly_price_egp,subscription_started_at,subscription_ends_at) VALUES('store-grace','owner-grace','Grace Store','grace-store','suspended','starter',199,?,?)").run(now - 30 * day, now - 2 * day);

class Statement {
  constructor(sql) { this.sql = sql; this.args = []; }
  bind(...args) { this.args = args; return this; }
  first() { return db.prepare(this.sql).get(...this.args) || null; }
  all() { return { results: db.prepare(this.sql).all(...this.args) }; }
  async run() { const result = db.prepare(this.sql).run(...this.args); return { meta: { changes: Number(result.changes) } }; }
}
const DB = { prepare(sql) { return new Statement(sql); }, async batch(items) { const out = []; for (const item of items) out.push(await item.run()); return out; } };
const env = { DB };

const token = "admin-session-token";
const hash = async value => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))].map(x => x.toString(16).padStart(2, "0")).join("");
db.prepare("INSERT INTO admin_sessions(token_hash,expires_at) VALUES(?,?)").run(await hash(token), now + 3600000);
db.prepare("INSERT INTO admin_devices(token_hash) VALUES(?)").run(await hash(token));

const storeRow = id => db.prepare("SELECT * FROM stores WHERE id=?").get(id);
const patch = (id, body) => updateStore({
  request: new Request(`https://baynzo.test/api/admin/${id}`, {
    method: "PATCH",
    headers: { Cookie: "mashro3_admin=" + token, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }),
  env,
  params: { id },
});
const storefront = slug => getPublicStore(env, slug);

/* A suspended free store comes back. This is the reported fault. */
assert.equal(storeRow("store-free").status, "suspended", "the fixture starts stopped");
assert.equal(await storefront("free-store"), null, "a suspended storefront is offline");
const freeResult = await patch("store-free", { status: "active" });
assert.equal(freeResult.status, 200, "activating a permanent free store must succeed");
const freeBody = await freeResult.json();
assert.equal(freeBody.ok, true);
assert.equal(storeRow("store-free").status, "active", "the store is active again in the database");
const reopened = await storefront("free-store");
assert.ok(reopened && reopened.id === "store-free", "the storefront answers again after activation");
assert.equal(storeRow("store-free").subscription_ends_at, null, "activation never invents an end date for a free store");
assert.equal(storeRow("store-free").suspension_reason, "", "activation clears the suspension reason");

/* A paid store whose term and grace are both gone is still refused - and says why in
 * Arabic, naming the reason instead of a bare English sentence. */
const expiredResult = await patch("store-expired", { status: "active" });
assert.equal(expiredResult.status, 403, "an expired paid store stays refused");
const expiredBody = await expiredResult.json();
assert.equal(expiredBody.error, "اشتراك المتجر ده منتهي: المدة وفترة السماح خلصوا. جدّد الاشتراك الأول، وبعد كده فعّله تاني.");
assert.match(expiredBody.error, /[\u0600-\u06FF]/, "the refusal is Arabic");
assert.equal(storeRow("store-expired").status, "suspended", "the refused store did not change");

/* A paid store still inside its five-day grace window is not expired. */
assert.equal((await patch("store-grace", { status: "active" })).status, 200, "a store inside its grace window activates");
assert.equal(storeRow("store-grace").status, "active");

/* The console's seats card reads the counter /api/admin/stores actually sends. */
const appSource = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
const start = appSource.indexOf("function freeTierSeats(d){");
assert.ok(start > 0, "src/app.js carries the freeTierSeats helper");
const end = appSource.indexOf("\n}\n", start) + 2;
const freeTierSeats = new Function(`${appSource.slice(start, end)}\nreturn freeTierSeats;`)();

assert.deepEqual(
  freeTierSeats({ stats: { free_tier_used: 1, free_tier_cap: 20, free_tier_remaining: 19 } }),
  { used: 1, cap: 20, remaining: 19 },
  "one store on the plan and nineteen places open is what the card draws",
);
assert.deepEqual(
  freeTierSeats({ stats: { free_tier_used: 0, free_tier_cap: 0, free_tier_remaining: 0 } }),
  { used: 0, cap: 0, remaining: 0 },
  "a closed free tier is drawn as closed, not as twenty places",
);
assert.deepEqual(
  freeTierSeats({ free_tier: { count: 3, cap: 20, remaining: 17 } }),
  { used: 3, cap: 20, remaining: 17 },
  "the older free_tier shape is still honoured",
);
assert.deepEqual(freeTierSeats({}), { used: 0, cap: 20, remaining: 20 }, "an empty payload falls back to the default cap");
assert.deepEqual(
  freeTierSeats({ stats: { free_tier_used: 25, free_tier_cap: 20 } }),
  { used: 25, cap: 20, remaining: 0 },
  "a used count past the cap never draws negative places",
);
assert.equal(/d\.free_tier\?\.(count|cap|remaining)/.test(appSource), false, "the console no longer reads keys the stores endpoint does not send");

console.log("PASS: free store reactivation, expired-store refusal in Arabic, grace window, and the free-tier seats card");
