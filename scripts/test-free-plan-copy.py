"""The free plan is permanent: no trial, no card, capped at the first 20 stores.

Checks the seeded description, the migration that fixes the production row, and
that the landing page prints no price of its own.

    python3 scripts/test-free-plan-copy.py
"""
import pathlib
import re
import sqlite3
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
EXPECTED = "A permanent free plan: no trial, no card, for the first 20 stores."
LEGACY = ("A simple starting point for a new store. "
          "(After a month of trial, the price will be 99 EGP)")

failures = []


def check(condition, message):
    if not condition:
        failures.append(message)


def fresh_db():
    db = sqlite3.connect(":memory:")
    db.executescript((ROOT / "schema.sql").read_text(encoding="utf-8"))
    return db


# 1. A fresh install seeds the permanent free plan, not the trial copy.
db = fresh_db()
seeded = db.execute("SELECT description FROM plans WHERE code='free'").fetchone()[0]
check(seeded == EXPECTED, f"seeded free description is {seeded!r}")
check("no trial" in seeded.lower(), "the seeded free description does not say there is no trial")
check("after a month of trial" not in seeded.lower(), "the seeded free description still advertises a trial")
check("99" not in seeded, "the seeded free description still carries a price")
check("20 stores" in seeded, "the seeded free description does not state the 20-store cap")
check("no card" in seeded.lower(), "the seeded free description does not say no card")

# 2. The migration rewrites the production row and leaves every price alone.
db.execute("UPDATE plans SET description=?, monthly_price=99 WHERE code='free'", (LEGACY,))
before = {code: db.execute("SELECT monthly_price FROM plans WHERE code=?", (code,)).fetchone()[0]
          for code in ("free", "starter", "pro", "business")}
db.executescript((ROOT / "migrations" / "0043_free_plan_permanent_description.sql").read_text(encoding="utf-8"))
migrated = db.execute("SELECT description FROM plans WHERE code='free'").fetchone()[0]
check(migrated == EXPECTED, f"the migration produced {migrated!r}")
after = {code: db.execute("SELECT monthly_price FROM plans WHERE code=?", (code,)).fetchone()[0]
         for code in ("free", "starter", "pro", "business")}
check(before == after, f"the migration changed a price: {before} -> {after}")

# 3. Running it again changes nothing.
db.executescript((ROOT / "migrations" / "0043_free_plan_permanent_description.sql").read_text(encoding="utf-8"))
check(db.execute("SELECT description FROM plans WHERE code='free'").fetchone()[0] == EXPECTED,
      "the migration is not idempotent")

# 4. The landing page takes its price copy from GET /api/plans.
app = (ROOT / "src" / "app.js").read_text(encoding="utf-8")
landing = app[app.index("function landing(){"):]
landing = landing[:landing.index("function authPage(")]
check('id="heroPriceNote"' in landing, "the hero price note is not rendered from the plans payload")
check("heroPriceNote(result.plans)" in landing, "the hero price note is never refreshed from /api/plans")
check("one_time_price" in landing, "the hero price note does not read a one-time price")
for stale in ("99 ج.م شهريًا", "EGP 99/month", "99 جنيهًا شهريًا", "تجربة 30 يومًا"):
    check(stale not in landing, f"the landing copy still carries the old model: {stale}")

hero = re.search(r"const heroPriceNote=plansList=>\{(.*?)\n \};", app, re.S)
check(hero is not None, "heroPriceNote is missing")
if hero:
    check(not re.search(r"\b99\b", hero.group(1)), "heroPriceNote hardcodes a number")

if failures:
    print("FAILED")
    for failure in failures:
        print(" -", failure)
    sys.exit(1)
print("Free-plan copy, migration and hero price note validated")
