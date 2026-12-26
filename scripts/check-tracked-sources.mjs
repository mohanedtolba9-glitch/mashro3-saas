// Fails the build when a source file that exists on disk is not tracked by git.
//
// .gitignore's unanchored `public/` also matched functions/api/public/, so a new
// Pages Function route under it was ignored: the file existed locally, the tests
// imported it, and the branch deployed a route that was not there. This check
// makes that a red build in the same step that would have shipped it.
import { execFileSync } from "node:child_process";

const roots = ["functions", "src", "scripts", "migrations"];
const ignored = execFileSync("git", ["status", "--ignored", "--porcelain", "--untracked-files=all", ...roots], {
  encoding: "utf8",
});
const offenders = ignored
  .split("\n")
  .filter((line) => line.startsWith("!! "))
  .map((line) => line.slice(3).trim())
  .filter((path) => path.endsWith(".js") || path.endsWith(".mjs") || path.endsWith(".sql") || path.endsWith(".css"));

if (offenders.length) {
  console.error("Source files exist but git ignores them, so the branch would deploy without them:");
  for (const path of offenders) console.error("  " + path);
  process.exit(1);
}
console.log("every source file under functions, src, scripts and migrations is tracked");
