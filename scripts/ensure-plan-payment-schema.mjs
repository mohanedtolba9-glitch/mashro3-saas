/* Applies the in-app plan payment review schema (migration 0042) to one D1
 * database, safely, more than once.
 *
 *   node scripts/ensure-plan-payment-schema.mjs mashro3-db-preview
 *   node scripts/ensure-plan-payment-schema.mjs mashro3-db
 *
 * The database name is required on purpose: this touches live merchant data, so
 * there is no default target. Every statement is idempotent, so a second run is a
 * no-op. This is the same shape as scripts/ensure-coupon-schema.mjs.
 */
import { execFileSync } from "node:child_process";

const database = String(process.argv[2] || "").trim();
if (!database) {
  console.error("Usage: node scripts/ensure-plan-payment-schema.mjs <d1-database-name>");
  process.exit(1);
}

function execute(sql) {
  try {
    const output = execFileSync(
      "npx",
      ["--yes", "wrangler@4", "d1", "execute", database, "--remote", "--command", sql, "--config", "wrangler.toml"],
      { encoding: "utf8" }
    );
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

const columns = [
  ["plan_payment_intents", "stage TEXT NOT NULL DEFAULT 'created'"],
  ["plan_payment_intents", "expires_at INTEGER"],
  ["plan_payment_intents", "submitted_at INTEGER"],
  ["plan_payment_intents", "reviewed_at INTEGER"],
  ["plan_payment_intents", "reviewed_by TEXT NOT NULL DEFAULT ''"],
  ["plan_payment_intents", "review_note TEXT NOT NULL DEFAULT ''"],
  ["plan_payment_intents", "payment_method TEXT NOT NULL DEFAULT ''"],
  ["plan_payment_intents", "reported_amount_egp INTEGER"],
  ["plan_payment_intents", "paid_amount_egp INTEGER"],
  ["plan_payment_intents", "proof_id TEXT"],
  ["plan_payment_intents", "grant_kind TEXT NOT NULL DEFAULT ''"]
];
for (const [table, definition] of columns) {
  const column = definition.split(/\s+/, 1)[0];
  execute(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
  console.log(`Ensured ${table}.${column}`);
}

execute("UPDATE plan_payment_intents SET stage='approved',reviewed_at=completed_at WHERE status='completed' AND stage='created'");
execute("UPDATE plan_payment_intents SET stage='expired' WHERE status='expired' AND stage='created'");
execute("CREATE INDEX IF NOT EXISTS idx_plan_payment_intents_stage ON plan_payment_intents(stage,created_at DESC)");
execute("CREATE TABLE IF NOT EXISTS plan_payment_proofs (id TEXT PRIMARY KEY,intent_id TEXT NOT NULL REFERENCES plan_payment_intents(id) ON DELETE CASCADE,store_id TEXT NOT NULL,owner_id TEXT NOT NULL,method TEXT NOT NULL DEFAULT '',mime_type TEXT NOT NULL,byte_size INTEGER NOT NULL DEFAULT 0,image_base64 TEXT NOT NULL,reported_amount_egp INTEGER,merchant_note TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)");
execute("CREATE INDEX IF NOT EXISTS idx_plan_payment_proofs_intent ON plan_payment_proofs(intent_id,created_at DESC)");
console.log("In-app plan payment review schema is ready on " + database + ".");
