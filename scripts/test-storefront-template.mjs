/* The clothing storefront template.
 *
 *   node scripts/test-storefront-template.mjs
 *
 * A merchant picks this layout in Store settings; every store that never touches
 * the setting must render exactly what it rendered before. So the tests pin the
 * four things a wrong build would break:
 *
 *  1. The layout is stored, kept, and defaulted: a store that never chose gets
 *     'grid', a save that does not mention it keeps the merchant's choice, and an
 *     unrecognised value falls back to the grid instead of being written.
 *  2. A database that has not run migration 0056 still saves the settings form.
 *  3. The rack and the product page are built from the product's real option
 *     combinations: a size with no stock cannot be picked, the price follows the
 *     combination, and Add to bag writes into the store's one cart.
 *  4. The template is usable without a mouse and without motion: real buttons and
 *     radios, arrow keys on the rail, a dialog that takes and returns focus, and
 *     an animation that is skipped when the device asks for reduced motion.
 *
 * Merchant-written text (product names, descriptions) is escaped everywhere it is
 * printed, so the last block feeds it markup and asserts it comes out as text.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createHash } from "node:crypto";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = file => readFile(resolve(root, file), "utf8");

/* Migrations up to 0055: the database as it is today, before the layout column. */
const MIGRATIONS_BEFORE_LAYOUT = [
  "0003_commerce_and_recovery.sql", "0004_owner_recovery.sql", "0005_subscriptions_and_plan_limits.sql",
  "0006_account_monthly_pricing.sql", "0007_payment_settings_and_themes.sql", "0008_customer_support.sql",
  "0009_renewal_requests.sql", "0010_support_agents.sql", "0011_plan_change_requests.sql",
  "0012_plan_payment_intents.sql", "0014_annual_subscriptions.sql", "0015_store_telegram_chat.sql",
  "0016_coupons_and_chat_controls.sql", "0017_admin_audit_and_call_permissions.sql",
  "0018_customer_notifications_feedback.sql", "0019_support_read_receipts_replies.sql",
  "0020_support_messenger_controls.sql", "0021_support_calls.sql", "0022_customer_success_automation.sql",
  "0023_customer_success_idempotency.sql", "0027_subscription_pause.sql", "0029_account_moderation_archive.sql",
  "0032_customer_device_bans.sql", "0036_email_auth_and_customer_quick_login.sql",
  "0037_support_owner_approvals_and_audit.sql", "0038_correct_legacy_support_message.sql",
  "0041_one_time_plans.sql", "0042_plan_payment_review.sql", "0044_email_accounts_and_code_limits.sql",
  "0045_order_numbers.sql", "0046_product_reviews.sql", "0047_product_options.sql", "0048_product_images.sql",
  "0050_whatsapp_order_button.sql", "0051_order_track_token.sql", "0052_order_phone_confirmation.sql",
  "0053_product_low_stock_threshold.sql", "0054_marketing_email.sql", "0055_totp_two_factor.sql"
];
const LAYOUT_MIGRATION = "0056_store_layout_template.sql";

async function freshDatabase({ withLayoutColumn = true } = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys=OFF");
  db.exec(await read("schema.sql"));
  for (const file of MIGRATIONS_BEFORE_LAYOUT) db.exec(await read("migrations/" + file));
  if (withLayoutColumn) db.exec(await read("migrations/" + LAYOUT_MIGRATION));
  return db;
}

function fakeEnv(db) {
  return {
    DB: {
      prepare(sql) {
        return {
          _params: [],
          bind(...params) { this._params = params; return this; },
          async first() {
            const row = db.prepare(sql).get(...this._params);
            return row === undefined ? null : row;
          },
          async all() { return { results: db.prepare(sql).all(...this._params) }; },
          async run() {
            const info = db.prepare(sql).run(...this._params);
            return { meta: { changes: Number(info.changes) }, changes: Number(info.changes) };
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
}

let counter = 0;
const uuid = () => { counter += 1; return `dddddddd-dddd-4ddd-8ddd-${String(counter).padStart(12, "0")}`; };

function seedStore(db, { plan = "free", layout = null } = {}) {
  const userId = uuid(), storeId = uuid(), token = "token-" + userId;
  const slug = "store-" + storeId.slice(-8);
  db.prepare("INSERT INTO users(id,name,email,password_hash,is_active) VALUES(?,?,?,?,1)")
    .run(userId, "Owner", `owner-${userId}@example.invalid`, "x");
  db.prepare("INSERT INTO stores(id,owner_id,name,slug,plan,status) VALUES(?,?,?,?,?,'active')")
    .run(storeId, userId, "متجر هنودي", slug, plan);
  if (layout !== null) db.prepare("UPDATE stores SET layout_template=? WHERE id=?").run(layout, storeId);
  const hash = createHash("sha256").update(token).digest("hex");
  db.prepare("INSERT INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,?)").run(hash, userId, Date.now() + 3600000);
  return { userId, storeId, slug, cookie: `mashro3_session=${token}` };
}

async function saveSettings(env, store, payload) {
  const { onRequestPut } = await import("../functions/api/store.js");
  const request = new Request("https://mashro3-saas.pages.dev/api/store", {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: store.cookie },
    body: JSON.stringify({
      name: "متجر هنودي", slug: store.slug, description: "", phone: "",
      payment_instructions: "", delivery_fee: 0, theme_id: "classic-white", ...payload
    })
  });
  const response = await onRequestPut({ request, env });
  return { status: response.status, body: await response.json() };
}

async function readStorefront(env, slug) {
  const { onRequestGet } = await import("../functions/api/public/store/[slug].js");
  const response = await onRequestGet({ env, params: { slug } });
  return { status: response.status, body: await response.json() };
}

/* ---- 1. The column, and the default every existing store keeps ----------- */
{
  const migration = await read("migrations/" + LAYOUT_MIGRATION);
  assert.match(migration, /ALTER TABLE stores ADD COLUMN layout_template TEXT NOT NULL DEFAULT 'grid'/, "the column is additive and defaulted");
  assert.match(migration, /CHECK\(layout_template IN \('grid','clothing'\)\)/, "only known layouts can be stored");
  const ledger = await read("migrations/ledger-manifest.txt");
  assert.ok(ledger.includes(LAYOUT_MIGRATION), "the deploy's ledger lists the migration, so it is applied before the code ships");
}

{
  const db = await freshDatabase();
  const env = fakeEnv(db);
  const untouched = seedStore(db);
  const view = await readStorefront(env, untouched.slug);
  assert.equal(view.status, 200);
  assert.equal(view.body.store.layout_template, "grid", "a store that never chose a layout gets the grid it always had");

  const store = seedStore(db);
  const saved = await saveSettings(env, store, { layout_template: "clothing" });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.layout_template_saved, true, "the dashboard is told the layout was written");
  assert.equal(db.prepare("SELECT layout_template FROM stores WHERE id=?").get(store.storeId).layout_template, "clothing");
  assert.equal((await readStorefront(env, store.slug)).body.store.layout_template, "clothing", "the storefront receives the chosen layout");

  const unrelated = await saveSettings(env, store, { description: "وصف جديد" });
  assert.equal(unrelated.status, 200);
  assert.equal(db.prepare("SELECT layout_template FROM stores WHERE id=?").get(store.storeId).layout_template, "clothing", "a save that does not mention the layout keeps it");

  const unknown = await saveSettings(env, store, { layout_template: "neon-nonsense" });
  assert.equal(unknown.status, 200);
  assert.equal(db.prepare("SELECT layout_template FROM stores WHERE id=?").get(store.storeId).layout_template, "grid", "an unknown layout falls back to the grid instead of being stored");

  const back = await saveSettings(env, store, { layout_template: "clothing" });
  assert.equal(back.status, 200);
  assert.equal((await readStorefront(env, store.slug)).body.store.layout_template, "clothing");
  const grid = await saveSettings(env, store, { layout_template: "grid" });
  assert.equal(grid.status, 200);
  assert.equal((await readStorefront(env, store.slug)).body.store.layout_template, "grid", "the merchant can switch back");
}

/* ---- 2. A database that has not run the migration still saves ------------ */
{
  const db = await freshDatabase({ withLayoutColumn: false });
  const env = fakeEnv(db);
  const store = seedStore(db);
  const saved = await saveSettings(env, store, { description: "بيتحفظ عادي", layout_template: "clothing" });
  assert.equal(saved.status, 200, "the settings form still saves when the column is missing");
  assert.equal(saved.body.layout_template_saved, false, "and it says plainly that the layout was not stored");
  assert.equal(db.prepare("SELECT description FROM stores WHERE id=?").get(store.storeId).description, "بيتحفظ عادي", "the rest of the form is written");
  const view = await readStorefront(env, store.slug);
  assert.equal(view.body.store.layout_template, "grid", "a payload from before the column reads as the grid");
}

/* ---- 3. The template module ---------------------------------------------- */
const template = await import("../src/storefront-template.js");
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = value => "EGP " + Number(value || 0);
const lang = "ar";

assert.deepEqual(template.LAYOUT_TEMPLATES, ["grid", "clothing"]);
assert.equal(template.normalizeLayoutTemplate(undefined), "grid");
assert.equal(template.normalizeLayoutTemplate("clothing"), "clothing");
assert.equal(template.normalizeLayoutTemplate("CLOTHING"), "grid", "the value is exact, not a guess");
assert.equal(template.isClothingLayout({ layout_template: "clothing" }), true);
assert.equal(template.isClothingLayout({}), false);

const product = {
  id: "p1",
  name: "تيشيرت قطن",
  description: "قطن 100%",
  price: 350,
  stock: 7,
  image_url: "https://example.invalid/tee-1.jpg",
  images: ["https://example.invalid/tee-1.jpg", "https://example.invalid/tee-2.jpg"],
  options: [{ name: "المقاس", values: ["S", "M", "L", "XL"] }, { name: "اللون", values: ["أسود", "أبيض"] }],
  variants: [
    { id: "v0a", combination: "S|أسود", label: "S / أسود", stock: 0, price_delta: 0 },
    { id: "v0b", combination: "S|أبيض", label: "S / أبيض", stock: 0, price_delta: 0 },
    { id: "v1", combination: "M|أسود", label: "M / أسود", stock: 4, price_delta: 0 },
    { id: "v2", combination: "M|أبيض", label: "M / أبيض", stock: 0, price_delta: 0 },
    { id: "v3", combination: "L|أسود", label: "L / أسود", stock: 2, price_delta: 20 },
    { id: "v4", combination: "L|أبيض", label: "L / أبيض", stock: 0, price_delta: 20 },
    { id: "v5", combination: "XL|أسود", label: "XL / أسود", stock: 0, price_delta: 40 },
    { id: "v6", combination: "XL|أبيض", label: "XL / أبيض", stock: 1, price_delta: 40 }
  ]
};

/* The API sends the combination as the string it stores. This is the shape that
   used to throw "join is not a function" in the grid's product modal. */
assert.equal(template.variantFor(product, ["M", "أسود"]).id, "v1");
assert.equal(template.variantFor(product, ["L", "أسود"]).id, "v3");
assert.equal(template.variantFor(product, ["", "أسود"]), null, "a half-made choice is not a combination");
assert.equal(template.variantFor(product, ["M", "أحمر"]), null, "a combination that does not exist is null");
assert.equal(template.variantFor({ id: "x", variants: [{ id: "v", combination: ["M", "أسود"], stock: 1 }] }, ["M", "أسود"]).id, "v", "an array-shaped combination reads the same way");
assert.equal(template.variantPrice(product, template.variantFor(product, ["L", "أسود"])), 370, "the price follows the combination");
assert.equal(template.variantPrice(product, null), 350);
assert.equal(template.valueHasStock(product, 0, "XL"), true, "XL is still sellable in white");
assert.equal(template.valueHasStock(product, 0, "S"), false, "S is sold out in every colour, so it is not offered");
assert.equal(template.valueHasStock(product, 1, "أبيض"), true);
assert.equal(template.productAvailable(product), 7, "availability is the sum of the combinations");

/* Sound: quiet by default, remembered when muted, and harmless with no Web Audio. */
const store = new Map();
globalThis.localStorage = {
  getItem: key => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key)
};
assert.equal(template.soundOn(), true, "the sound starts on");
template.setSoundOn(false);
assert.equal(template.soundOn(), false);
assert.equal(store.get("baynzo_store_sound"), "0", "the mute choice is written to localStorage");
template.setSoundOn(true);
assert.equal(template.soundOn(), true);
delete globalThis.localStorage;
assert.equal(template.playAddToBagSound(), false, "with no Web Audio the add still succeeds, silently");

/* The storefront markup. */
const shop = { name: "متجر هنودي", description: "هدوم", theme_id: "classic-white", slug: "hanoudi" };
const storefrontHtml = template.clothingStoreMarkup({ store: shop, products: [product], lang, esc, money });
assert.match(storefrontHtml, /class="store-shell theme-classic-white tpl-clothing"/, "the theme class stays adjacent to store-shell so the bag keeps its theme");
assert.match(storefrontHtml, /<div class="tpl-rail" id="clothingRail" role="list" tabindex="0"/, "the rack is a focusable scroll region");
assert.match(storefrontHtml, /aria-describedby="clothingRailHint"/, "and it says how to move it");
assert.match(storefrontHtml, /data-open-product="p1"/, "each card opens the product page by id");
assert.match(storefrontHtml, /<button type="button" class="tpl-card-button"/, "the card is a real button, so touch and Enter both open it");
assert.match(storefrontHtml, /data-sound-toggle aria-pressed="true"/, "the sound switch reports its state");
assert.match(storefrontHtml, /id="cartOpen"/);
assert.match(storefrontHtml, /id="cartCount"/);
assert.match(storefrontHtml, /id="cartDock" hidden/);
assert.match(storefrontHtml, /id="dockCount"/);
assert.match(storefrontHtml, /id="checkoutOpen"/);
assert.ok(!storefrontHtml.includes("data-add="), "the template never uses the grid's add shortcut; it goes through the product page");
assert.match(storefrontHtml, /EGP 350/, "prices are printed by the store's own money formatter");

const sheetHtml = template.clothingProductMarkup(product, { esc, money, lang });
assert.match(sheetHtml, /role="radiogroup"/, "sizes are a radio group, so arrow keys work without extra JavaScript");
assert.match(sheetHtml, /id="tplSheetMain"/, "the product page has a big picture");
assert.match(sheetHtml, /data-thumb="https:\/\/example\.invalid\/tee-2\.jpg"/, "extra pictures are thumb buttons");
assert.match(sheetHtml, /<span class="tpl-chip is-disabled"><input type="radio" id="tplOpt0-0-p1" name="tplOption0" value="S" disabled><label for="tplOpt0-0-p1">S<small class="tpl-chip-out">/, "a size with no stock in any combination cannot be picked, and says so");
assert.match(sheetHtml, /id="tplAddToBag"/, "the bag button is present");
assert.match(sheetHtml, /id="tplQtyValue" aria-live="polite"/, "the quantity is announced");
assert.match(sheetHtml, /id="tplSheetMsg" role="status" aria-live="polite"/, "the result of adding is announced");
assert.match(sheetHtml, /id="tplSheetReviews"/, "the product page keeps the reviews the grid's page has");

/* A product with one picture has no thumb row, and one without a picture still
   renders: a merchant's half-finished product must not blank the page. */
const plain = { id: "p2", name: "كوب", price: 80, stock: 3, image_url: "https://example.invalid/mug.jpg" };
assert.ok(!template.clothingProductMarkup(plain, { esc, money, lang }).includes("tpl-sheet-thumbs"));
assert.match(template.clothingProductMarkup({ id: "p3", name: "بدون صورة", price: 10, stock: 1 }, { esc, money, lang }), /tpl-sheet-fallback/);

/* ---- 4. Merchant-written text is escaped --------------------------------- */
{
  const hostile = {
    id: "p4",
    name: '<img src=x onerror="alert(1)">تيشيرت',
    description: '</script><script>alert(2)</script>',
    price: 100,
    stock: 2,
    image_url: "https://example.invalid/a.jpg",
    options: [{ name: '<b>مقاس</b>', values: ['M"><svg onload=alert(3)>'] }],
    variants: [{ id: "v", combination: 'M"><svg onload=alert(3)>', label: "x", stock: 2, price_delta: 0 }]
  };
  const html = template.clothingStoreMarkup({ store: { ...shop, name: '<script>alert(4)</script>' }, products: [hostile], lang, esc, money }) + template.clothingProductMarkup(hostile, { esc, money, lang });
  assert.ok(!html.includes("<script>"), "a product name cannot open a script tag");
  assert.ok(!html.includes("onerror=\"alert(1)\""), "a product name cannot carry an event handler");
  assert.ok(!html.includes("<svg onload"), "an option value cannot carry markup");
  assert.ok(html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"), "the hostile name is printed as text");
}

/* ---- 5. app.js keeps the grid, and wires the layout --------------------- */
{
  const app = await read("src/app.js");
  assert.match(app, /import \{clothingStoreMarkup,mountClothingStore,isClothingLayout\} from "\.\/storefront-template\.js"/);
  assert.match(app, /if\(isClothingLayout\(store\)\)\{renderClothingStore\(\);return\}/, "the grid path is untouched for every other store");
  assert.match(app, /function renderClothingStore\(\)/, "the clothing storefront has its own renderer");
  assert.match(app, /addToCart:addProductToCart/, "Add to bag goes through one cart writer");
  assert.match(app, /row\.quantity\+=amount;row\.price=price;row\.stock=available;cart\[key\]=row;\n updateCart\(\);/, "which writes the store's real cart and refreshes it");
  assert.match(app, /if\(clothingStore\)clothingStore\.openProduct\(linkedProduct\.id\);else showProductDetails\(linkedProduct,null\)/, "a shared product link opens the layout the merchant chose");
  assert.match(app, /name="layout_template"/, "the merchant picks the layout in Store settings");
  assert.match(app, /const combination=variant\?\.combination;/, "the combination is read as the string the API sends");
}

/* ---- 6. Usable without a mouse, without motion, in both directions ------- */
{
  const css = await read("src/style.css");
  const block = css.slice(css.indexOf("Clothing storefront template (layout_template"));
  assert.ok(block.length > 2000, "the template's styles are in style.css");
  assert.match(block, /scroll-snap-type:x mandatory/, "the rack snaps card by card");
  assert.match(block, /-webkit-overflow-scrolling:touch/, "touch scrolling is native, not emulated");
  assert.match(block, /@media\(prefers-reduced-motion:reduce\)/, "the styles honour reduced motion");
  assert.match(block, /\.tpl-card-button:focus-visible/, "every control shows focus");
  assert.ok(!/\.tpl-card-button:hover/.test(block), "opening a product never depends on hover");
  assert.ok(!/(^|[;{ ])left:/.test(block) && !/(^|[;{ ])right:/.test(block), "the template uses logical properties so it mirrors for RTL");
  assert.ok(!block.includes("!important;color:#fff"), "no hard-coded text colour that would break on a light page");

  const js = await read("src/storefront-template.js");
  assert.match(js, /prefers-reduced-motion: reduce/, "the transition is skipped in JavaScript too, not only in CSS");
  assert.match(js, /getComputedStyle\(rail\)\.direction === "rtl"/, "the rail moves the right way in Arabic");
  assert.match(js, /event\.key === "ArrowRight"/, "the rail answers the arrow keys");
  assert.match(js, /event\.key === "Escape"/, "the product page closes on Escape");
  assert.match(js, /event\.key !== "Tab"/, "and keeps focus inside while it is open");
  assert.match(js, /localStorage\.setItem\(SOUND_KEY/, "the mute choice is remembered");
  assert.match(js, /tone\.stop\(now \+ 0\.19\)/, "the add sound is short");
  assert.match(js, /gain\.gain\.exponentialRampToValueAtTime\(0\.05/, "and quiet");
}

console.log("storefront template: layout stored and defaulted, rack and product page built from real combinations, escaped, keyboard and reduced-motion safe");
