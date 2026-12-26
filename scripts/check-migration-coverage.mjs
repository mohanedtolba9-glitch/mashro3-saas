// Fails the deploy when a migration file exists but the ledger manifest does not list it.
//
// 0045_order_numbers.sql was merged and deployed without being added to the deploy's migration
// list, so the deploy went green while production kept a schema without the column the new code
// writes to. Every storefront order failed until the column was added by hand. The list is now a
// file, and this check makes a forgotten entry a red deploy instead of a silent one.
import { readFileSync, readdirSync } from "node:fs";

const manifestPath = "migrations/ledger-manifest.txt";
const listed = readFileSync(manifestPath, "utf8")
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"));

const onDisk = readdirSync("migrations")
  .filter((name) => name.endsWith(".sql"))
  .sort();

const newest = listed.slice().sort().pop();
const unlisted = onDisk.filter((name) => name > newest && !listed.includes(name));
const missing = listed.filter((name) => !onDisk.includes(name));

for (const name of missing) console.error(`listed in ${manifestPath} but missing on disk: ${name}`);
for (const name of unlisted) console.error(`migration not in ${manifestPath}: migrations/${name}`);

if (missing.length || unlisted.length) {
  console.error(
    `Migration coverage failed. Add the new file to ${manifestPath} so the deploy applies it through the ledger.`,
  );
  process.exit(1);
}

console.log(`migration coverage ok: ${listed.length} files through the ledger, newest ${newest}`);
