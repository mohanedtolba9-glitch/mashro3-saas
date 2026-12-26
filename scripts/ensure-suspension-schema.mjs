/* Add the store suspension columns without failing on a database that already has them.
 * SQLite has no ADD COLUMN IF NOT EXISTS, so probe first, then alter, then backfill the
 * stores that are suspended right now so the merchant-facing copy can explain why.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const localWrangler = existsSync("./node_modules/.bin/wrangler");
const command = localWrangler ? "./node_modules/.bin/wrangler" : "npx";
const prefix = localWrangler ? [] : ["--yes", "wrangler@4"];
const common = [...prefix, "d1", "execute", "mashro3-db", "--remote", "--config", "wrangler.toml"];

function run(args, allowFailure = false) {
  const result = spawnSync(command, [...common, ...args], { stdio: "inherit", shell: false });
  if (result.status !== 0 && !allowFailure) process.exit(result.status || 1);
  return result.status === 0;
}

if (!run(["--command", "SELECT suspension_reason FROM stores LIMIT 1"], true)) {
  run(["--command", "ALTER TABLE stores ADD COLUMN suspension_reason TEXT NOT NULL DEFAULT ''"]);
}
if (!run(["--command", "SELECT suspended_at FROM stores LIMIT 1"], true)) {
  run(["--command", "ALTER TABLE stores ADD COLUMN suspended_at INTEGER"]);
}
if (!run(["--command", "SELECT suspended_by FROM stores LIMIT 1"], true)) {
  run(["--command", "ALTER TABLE stores ADD COLUMN suspended_by TEXT NOT NULL DEFAULT ''"]);
}

// Backfill only the rows that are suspended without a reason, and only when the
// subscription has actually run out; anything else is a platform suspension.
const now = Date.now();
run(["--command", `UPDATE stores SET suspension_reason=CASE WHEN subscription_ends_at IS NOT NULL AND subscription_ends_at+432000000<${now} THEN 'subscription_expired' ELSE 'admin_suspended' END WHERE status='suspended' AND suspension_reason='' AND (subscription_pause_until IS NULL OR subscription_pause_until<=${now})`], true);
console.log("Store suspension reason schema ready.");
