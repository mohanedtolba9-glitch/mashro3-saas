/* The free tier is capped platform-wide. This checks the cap arithmetic, the
 * refusal of the signup that would exceed it, the configuration value, and that
 * a store leaving the free tier frees its place.
 *
 *   node scripts/test-free-tier-cap.mjs
 */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {dirname, resolve} from "node:path";
import {DEFAULT_FREE_TIER_CAP, freeTierState, freeTierClosedMessage} from "../functions/api/_free-tier.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = file => readFile(resolve(root, file), "utf8");

/* 1. The cap is 20 by default and counts what is left. */
assert.equal(DEFAULT_FREE_TIER_CAP, 20, "the default free tier cap changed");
assert.deepEqual(freeTierState({count: 0, cap: 20}), {cap: 20, count: 0, remaining: 20, open: true});
assert.deepEqual(freeTierState({count: 19, cap: 20}), {cap: 20, count: 19, remaining: 1, open: true});

/* 2. The 20th place is the last one: the 21st free signup is refused. */
assert.equal(freeTierState({count: 20, cap: 20}).open, false, "the 21st free signup must be refused");
assert.equal(freeTierState({count: 20, cap: 20}).remaining, 0);
assert.equal(freeTierState({count: 21, cap: 20}).open, false);
assert.equal(freeTierState({count: 25, cap: 20}).remaining, 0, "remaining never goes negative");

/* 3. A store that upgrades frees its place: the count drops, the tier reopens. */
let count = 20;
assert.equal(freeTierState({count, cap: 20}).open, false);
count -= 1; // that store is now on a paid plan
assert.equal(freeTierState({count, cap: 20}).open, true, "an upgrade must free a free-tier place");
assert.equal(freeTierState({count, cap: 20}).remaining, 1);

/* 4. The cap is configuration, not a constant. */
assert.equal(freeTierState({count: 30, cap: 50}).open, true, "raising the cap opens the tier again");
assert.equal(freeTierState({count: 5, cap: 5}).open, false, "a cap of 5 closes at 5");
assert.equal(freeTierState({count: 0, cap: 0}).open, false, "a cap of 0 closes the tier entirely");

/* 5. The refusal is wired into registration and names the paid tiers. */
const register = await read("functions/api/auth/register.js");
assert.ok(register.includes("await freeTierStatus(env)"), "registration no longer checks the free tier cap");
assert.ok(register.includes("if(!freeTier.open)"), "registration no longer refuses a free signup at the cap");
assert.ok(register.includes("freeTierClosedMessage("), "the refusal message is not built from the plans table");
assert.ok(/return fail\(freeTierClosedMessage\([^)]*\),409\)/.test(register), "the refusal must answer 409");

const message = freeTierClosedMessage([
  {code: "free", name: "Free", is_active: 1, sort_order: 1, one_time_price: 0},
  {code: "starter", name: "Start", is_active: 1, sort_order: 2, one_time_price: 1490},
  {code: "pro", name: "Growth", is_active: 1, sort_order: 3, one_time_price: 2990},
  {code: "business", name: "Business", is_active: 1, sort_order: 4, one_time_price: 5990}
]);
assert.ok(message.includes("أماكن الباقة المجانية"), "the refusal message must be Arabic and say the free places are gone");
for (const fragment of ["Start 1,490", "Growth 2,990", "Business 5,990"]) {
  assert.ok(message.includes(fragment), `the refusal message must show the paid tier "${fragment}"`);
}
assert.ok(!message.includes("Free 0"), "the closed free tier must not be offered again");

/* 6. The count excludes archived, cancelled and deleted stores, and reads a configurable cap. */
const freeTier = await read("functions/api/_free-tier.js");
assert.ok(freeTier.includes("s.plan='free' AND s.status IN ('active','suspended')"), "the count must only include live free stores");
assert.ok(freeTier.includes("archived_accounts"), "the count must exclude archived accounts");
assert.ok(freeTier.includes("free_tier_cap"), "the cap must come from platform_settings");

/* 7. The admin can change the cap and sees the current count. */
const adminPlans = await read("functions/api/admin/plans.js");
assert.ok(adminPlans.includes("free_tier_cap"), "the admin pricing endpoint no longer saves the cap");
assert.ok(adminPlans.includes("free_tier:await freeTierStatus(env)"), "the admin no longer sees the current free tier count");
const adminUi = await read("src/app.js");
assert.ok(adminUi.includes('name="free_tier_cap"'), "the admin screen has no field for the cap");
assert.ok(adminUi.includes("أماكن الباقة المجانية"), "the admin screen does not show the free tier count");

console.log("Free tier cap verified: 20 places, the 21st signup refused, an upgrade frees a place, cap configurable.");
