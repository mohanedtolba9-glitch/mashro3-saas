// Applies a migration file only once, and records that it ran.
//
// The deploy used to call `wrangler d1 execute --file=migrations/<name>.sql` for every file on
// every deploy. A file containing ALTER TABLE ADD COLUMN therefore worked on the first deploy and
// failed every deploy after it with "duplicate column name", which is what took production down to
// a red deploy that never reached its registration and login smoke test.
//
// SQLite has no ADD COLUMN IF NOT EXISTS, so the fix is not to rewrite history in the files: it is
// to stop re-applying a file that already ran. schema_migrations holds one row per applied file,
// and the row is written in the same command as the migration, so a file cannot be half-applied
// and forgotten.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const files = process.argv.slice(2);
if (!files.length) {
  console.error("usage: node scripts/apply-migrations.mjs <migration.sql> [...]");
  process.exit(2);
}

const localWrangler = existsSync("./node_modules/.bin/wrangler");
const command = localWrangler ? "./node_modules/.bin/wrangler" : "npx";
const prefix = localWrangler ? [] : ["--yes", "wrangler@4"];
const common = [...prefix, "d1", "execute", "mashro3-db", "--remote", "--config", "wrangler.toml"];

function wrangler(args) {
  return execFileSync(command, [...common, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function runSql(sql) {
  // The SQL goes in a file, never in --command: a migration whose first line is a `--` comment
  // makes yargs read that comment as a flag and the command fails with "Unknown argument".
  const dir = mkdtempSync(join(tmpdir(), "baynzo-migration-"));
  const file = join(dir, "step.sql");
  writeFileSync(file, sql, "utf8");
  return wrangler(["--file", file, "--json"]);
}

runSql("CREATE TABLE IF NOT EXISTS schema_migrations (filename TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)");

let applied = new Set();
try {
  const raw = runSql("SELECT filename FROM schema_migrations");
  const parsed = JSON.parse(raw.slice(raw.indexOf("[")));
  const rows = Array.isArray(parsed) ? (parsed[0]?.results || []) : (parsed.results || []);
  applied = new Set(rows.map((row) => row.filename));
} catch (error) {
  // A database that has never recorded a migration is not an error: nothing is applied yet.
  console.log("Could not read schema_migrations; treating every migration as unapplied.");
  console.log(String(error.stderr || error.message).split("\n")[0]);
}

let appliedNow = 0;
let skipped = 0;
for (const file of files) {
  const name = file.replace(/^migrations\//, "");
  if (applied.has(name)) {
    console.log(`skip   ${name} (already applied)`);
    skipped += 1;
    continue;
  }
  const sql = readFileSync(`migrations/${name}`, "utf8").trim();
  const statement = `${sql}\nINSERT OR IGNORE INTO schema_migrations(filename) VALUES('${name}');`;
  try {
    runSql(statement);
    appliedNow += 1;
    console.log(`apply  ${name}`);
  } catch (error) {
    // A database migrated before this ledger existed already has these objects. Treat
    // "already exists" as proof the work is done, record it, and carry on: that is exactly the
    // case that made every deploy after the first one fail.
    const details = String(error.stderr || error.stdout || error.message);
    if (/duplicate column name|already exists/i.test(details)) {
      runSql(`INSERT OR IGNORE INTO schema_migrations(filename) VALUES('${name}')`);
      skipped += 1;
      console.log(`record ${name} (objects already present)`);
      continue;
    }
    throw error;
  }
}

console.log(`migrations: ${appliedNow} applied, ${skipped} already recorded`);
