/* Applies the one-time purchase model to the production database, once.
 *
 * Runs from the production deploy workflow. Each step is guarded on its own:
 * columns are only added when missing (ALTER TABLE cannot run twice) and the
 * price/limit changes only run before the `one_time_model_applied` marker is set,
 * so a later admin edit to the prices is never overwritten by a redeploy, and
 * stores created after the switch never get legacy access.
 */
import {spawnSync} from "node:child_process";
import {existsSync} from "node:fs";

const localWrangler = existsSync("./node_modules/.bin/wrangler");
const command = localWrangler ? "./node_modules/.bin/wrangler" : "npx";
const prefix = localWrangler ? [] : ["--yes", "wrangler@4"];
const common = [...prefix, "d1", "execute", "mashro3-db", "--remote", "--config", "wrangler.toml"];

function run(args) {
  const result = spawnSync(command, [...common, ...args], {stdio: "inherit", shell: false});
  if (result.status !== 0) process.exit(result.status || 1);
}

/* Runs a read query and returns its rows, or null when the query fails. */
function query(sql) {
  const result = spawnSync(command, [...common, "--command", sql, "--json"], {encoding: "utf8", shell: false});
  if (result.status !== 0) return null;
  try {
    const parsed = JSON.parse(result.stdout);
    return (Array.isArray(parsed) ? parsed[0]?.results : parsed?.results) || [];
  } catch {
    return null;
  }
}

run(["--command", "CREATE TABLE IF NOT EXISTS platform_settings (setting_key TEXT PRIMARY KEY, setting_value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"]);

const marker = query("SELECT setting_value FROM platform_settings WHERE setting_key='one_time_model_applied'");
const applied = Array.isArray(marker) && marker[0]?.setting_value === "1";

if (!applied) {
  if (query("SELECT one_time_price FROM plans LIMIT 1") === null) {
    run(["--command", "ALTER TABLE plans ADD COLUMN one_time_price INTEGER NOT NULL DEFAULT 0"]);
  }
  if (query("SELECT legacy_access FROM stores LIMIT 1") === null) {
    run(["--command", "ALTER TABLE stores ADD COLUMN legacy_access INTEGER NOT NULL DEFAULT 0"]);
    // Every store that exists right now keeps every feature it has today.
    run(["--command", "UPDATE stores SET legacy_access=1"]);
  }
  run(["--command", "UPDATE plans SET one_time_price=0, monthly_orders_limit=-1, products_limit=20, theme_count=3 WHERE code='free'"]);
  run(["--command", "UPDATE plans SET one_time_price=1490, monthly_orders_limit=-1, products_limit=100, theme_count=10 WHERE code='starter'"]);
  run(["--command", "UPDATE plans SET one_time_price=2990, monthly_orders_limit=-1, products_limit=-1, theme_count=10 WHERE code='pro'"]);
  run(["--command", "UPDATE plans SET one_time_price=5990, monthly_orders_limit=-1, products_limit=-1, theme_count=10 WHERE code='business'"]);
  run(["--command", "UPDATE plans SET name='Free', description='باقة مجانية دائمة: متجرك و20 منتج وطلبات غير محدودة.' WHERE code='free'"]);
  run(["--command", "UPDATE plans SET name='Start', description='لمتجر بدأ يبيع: 100 منتج وكل القوالب.' WHERE code='starter'"]);
  run(["--command", "UPDATE plans SET name='Growth', description='لمتجر شغّال: منتجات غير محدودة وتحليلات وتنبؤ مخزون وحملات.' WHERE code='pro'"]);
  run(["--command", "UPDATE plans SET name='Business', description='لمتجر كبير: كل حاجة وأعلى أولوية دعم وتجهيز معانا.' WHERE code='business'"]);
  run(["--command", "UPDATE stores SET subscription_ends_at=NULL WHERE plan='free'"]);
  run(["--command", "INSERT INTO platform_settings(setting_key,setting_value) VALUES('one_time_model_applied','1') ON CONFLICT(setting_key) DO UPDATE SET setting_value='1',updated_at=CURRENT_TIMESTAMP"]);
}

console.log("One-time plan model ensured.");
