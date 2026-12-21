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
execute("INSERT OR IGNORE INTO platform_settings(setting_key,setting_value) VALUES ('chat_availability','available'),('voice_calls_enabled','0'),('video_calls_enabled','0'),('automation_welcome_notification','1'),('automation_expiry_reminders','1'),('automation_support_reply_notifications','1'),('automation_renewal_notifications','1')");
execute("CREATE TABLE IF NOT EXISTS admin_audit_logs (id TEXT PRIMARY KEY,actor_email TEXT NOT NULL,action TEXT NOT NULL,entity_type TEXT NOT NULL DEFAULT '',entity_id TEXT NOT NULL DEFAULT '',details_json TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)");
execute("CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_logs(created_at DESC)");
execute("CREATE INDEX IF NOT EXISTS idx_admin_audit_entity ON admin_audit_logs(entity_type,entity_id,created_at DESC)");
execute("CREATE TABLE IF NOT EXISTS store_call_permissions (store_id TEXT PRIMARY KEY REFERENCES stores(id) ON DELETE CASCADE,voice_enabled INTEGER NOT NULL DEFAULT 0 CHECK(voice_enabled IN (0,1)),video_enabled INTEGER NOT NULL DEFAULT 0 CHECK(video_enabled IN (0,1)),updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)");
execute("CREATE TABLE IF NOT EXISTS customer_notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,kind TEXT NOT NULL DEFAULT 'general',title TEXT NOT NULL,message TEXT NOT NULL DEFAULT '',entity_id TEXT NOT NULL DEFAULT '',read_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)");
execute("CREATE INDEX IF NOT EXISTS idx_customer_notifications_user ON customer_notifications(user_id,read_at,created_at DESC)");
execute("CREATE TABLE IF NOT EXISTS customer_feedback (id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),message TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)");
execute("CREATE INDEX IF NOT EXISTS idx_customer_feedback_created ON customer_feedback(created_at DESC)");
execute("ALTER TABLE support_messages ADD COLUMN reply_to_id TEXT");
execute("ALTER TABLE support_messages ADD COLUMN read_at TEXT");
console.log("Coupon, chat, audit, call permissions, customer notifications and feedback schema is ready.");
