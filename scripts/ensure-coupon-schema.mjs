import { execFileSync } from "node:child_process";

function execute(sql) {
  try {
    const output = execFileSync("npx", ["--yes", "wrangler@4", "d1", "execute", "mashro3-db", "--remote", "--command", sql, "--config", "wrangler.toml"], { encoding: "utf8" });
    process.stdout.write(output);
  } catch (error) {
    const details = String(error.stderr || error.stdout || error.message);
    if (/duplicate column name/i.test(details)) {
      console.log("Column already exists; continuing.");
      return;
    }
    throw error;
  }
}

const tables = [
  "CREATE TABLE IF NOT EXISTS subscription_coupons (id TEXT PRIMARY KEY,code TEXT NOT NULL UNIQUE COLLATE NOCASE,discount_percent INTEGER NOT NULL CHECK(discount_percent BETWEEN 1 AND 99),max_uses INTEGER NOT NULL CHECK(max_uses BETWEEN 1 AND 1000000),is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),expires_at INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
  "CREATE TABLE IF NOT EXISTS coupon_redemptions (id TEXT PRIMARY KEY,coupon_id TEXT NOT NULL REFERENCES subscription_coupons(id) ON DELETE CASCADE,store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,reference_id TEXT NOT NULL,reference_type TEXT NOT NULL CHECK(reference_type IN ('plan','renewal')),status TEXT NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','redeemed','released')),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(reference_type,reference_id))",
  "CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_coupon ON coupon_redemptions(coupon_id,status,created_at)"
];
for (const sql of tables) execute(sql);

const columns = [
  ["plan_payment_intents", "base_amount_egp INTEGER NOT NULL DEFAULT 0"],
  ["plan_payment_intents", "coupon_id TEXT"],
  ["plan_payment_intents", "coupon_code TEXT NOT NULL DEFAULT ''"],
  ["plan_payment_intents", "coupon_discount_percent INTEGER NOT NULL DEFAULT 0"],
  ["renewal_requests", "base_amount_egp INTEGER NOT NULL DEFAULT 0"],
  ["renewal_requests", "coupon_id TEXT"],
  ["renewal_requests", "coupon_code TEXT NOT NULL DEFAULT ''"],
  ["renewal_requests", "coupon_discount_percent INTEGER NOT NULL DEFAULT 0"]
];
for (const [table, definition] of columns) {
  const column = definition.split(/\s+/, 1)[0];
  execute(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
  console.log(`Ensured ${table}.${column}`);
}
execute("INSERT OR IGNORE INTO platform_settings(setting_key,setting_value) VALUES ('chat_availability','available'),('voice_calls_enabled','0'),('video_calls_enabled','0')");
console.log("Coupon and chat availability schema is ready.");
