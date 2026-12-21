import { execFileSync } from "node:child_process";

const columns = [
  ["stores", "telegram_chat_id TEXT NOT NULL DEFAULT ''"],
  ["stores", "subscription_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK(subscription_cycle IN ('monthly','yearly'))"],
  ["stores", "subscription_amount_egp INTEGER NOT NULL DEFAULT 0 CHECK(subscription_amount_egp >= 0)"],
  ["plan_change_requests", "billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK(billing_cycle IN ('monthly','yearly'))"],
  ["plan_change_requests", "duration_months INTEGER NOT NULL DEFAULT 1 CHECK(duration_months BETWEEN 1 AND 12)"],
  ["plan_payment_intents", "billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK(billing_cycle IN ('monthly','yearly'))"],
  ["plan_payment_intents", "duration_months INTEGER NOT NULL DEFAULT 1 CHECK(duration_months BETWEEN 1 AND 12)"],
  ["renewal_requests", "billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK(billing_cycle IN ('monthly','yearly'))"],
  ["renewal_requests", "duration_months INTEGER NOT NULL DEFAULT 1 CHECK(duration_months BETWEEN 1 AND 12)"],
];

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

for (const [table, definition] of columns) {
  const column = definition.split(/\s+/, 1)[0];
  execute(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
  console.log(`Ensured ${table}.${column}`);
}
execute("UPDATE stores SET subscription_amount_egp=monthly_price_egp WHERE subscription_amount_egp=0");
console.log("Annual subscription schema is ready.");
