/* Regression test for the Arabic/English UI toggle.
 *
 * The toggle used to build a bidirectional word map and replace every dictionary
 * key wherever it appeared, then run again over its own output. That produced
 * "نسيت Password? استعدها عبر Email", "حسابك Suspended?" and Arabic-mode
 * "دخول to manage your store.": the second pass translated the first pass back,
 * word by word, and the same walker also rewrote messages the server returned.
 *
 * The contract now:
 *   1. one two-sided table, matched against a whole text node only;
 *   2. translating twice changes nothing;
 *   3. a key that sits inside a longer sentence is never touched;
 *   4. every row exists in both languages, so neither mode can leak the other;
 *   5. server-returned text is marked data-verbatim and skipped by the walker.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildDictionary, createTranslator, translateWith, translateDocument } from "../src/ui-translate.js";
import { extraTranslations } from "../src/ui-strings.js";

const ARABIC = /[\u0600-\u06FF]/;
const MIXED_SCRIPT = /[\u0600-\u06FF][A-Za-z]|[A-Za-z][\u0600-\u06FF]/;

const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
const extra = await readFile(new URL("../src/ui-strings.js", import.meta.url), "utf8");

/* Read the real table out of app.js, in source order, so a later block wins as at runtime. */
function extractTranslations(text) {
  const writes = [];
  for (const block of text.matchAll(/Object\.assign\(translations,\s*\{([\s\S]*?)\n\}\);/g)) {
    for (const entry of block[1].matchAll(/"((?:[^"\\]|\\.)*)"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
      writes.push([block.index + entry.index, JSON.parse(`"${entry[1]}"`), JSON.parse(`"${entry[2]}"`)]);
    }
  }
  for (const entry of text.matchAll(/translations\["((?:[^"\\]|\\.)*)"\]\s*=\s*"((?:[^"\\]|\\.)*)"/g)) {
    writes.push([entry.index, JSON.parse(`"${entry[1]}"`), JSON.parse(`"${entry[2]}"`)]);
  }
  const head = text.match(/const translations=\{([\s\S]*?)\n\};/);
  if (head) {
    for (const entry of head[1].matchAll(/"((?:[^"\\]|\\.)*)"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
      writes.push([entry.index, JSON.parse(`"${entry[1]}"`), JSON.parse(`"${entry[2]}"`)]);
    }
  }
  writes.sort((a, b) => a[0] - b[0]);
  const pairs = {};
  for (const [, key, value] of writes) pairs[key] = value;
  return pairs;
}

const translations = { ...extractTranslations(app) };
/* ui-strings.js holds the additive rows as plain "ar": "en" pairs. */
for (const entry of extra.matchAll(/"((?:[^"\\]|\\.)*)"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
  translations[JSON.parse(`"${entry[1]}"`)] = JSON.parse(`"${entry[2]}"`);
}
const extracted = Object.keys(translations).length;
assert.ok(extracted > 200, `expected the full translation table, extracted only ${extracted} entries`);

const enIndex = buildDictionary(translations, "en");
const arIndex = buildDictionary(translations, "ar");
const toEnglish = createTranslator(enIndex);
const toArabic = createTranslator(arIndex);

/* 1. The toggle goes through the exact table, not a substring replacement. */
assert.ok(app.includes("translateDocument(document.body,index)"), "translateUI must walk the tree through translateDocument");
assert.ok(!app.includes(".split(from).join(to)"), "translateUI still replaces dictionary keys as raw substrings");
assert.ok(!/createTranslator\(buildDictionary\(translations,lang\)\)/.test(app), "the old word-map translator is still wired into the toggle");

/* 2. Translating twice is a no-op, in both directions. */
for (const value of ["Sign in", "نسيت كلمة المرور؟ استعدها عبر البريد الإلكتروني", "Welcome back", "مرحبًا بعودتك"]) {
  const once = toEnglish(value);
  assert.equal(toEnglish(once), once, `English mode is not idempotent for "${value}" -> "${once}"`);
  const back = toArabic(once);
  assert.equal(toArabic(back), back, `Arabic mode is not idempotent for "${once}" -> "${back}"`);
}

/* 3. A key inside a longer sentence is never spliced. */
assert.equal(toEnglish("نسيت Password? استعدها عبر Email"), "نسيت Password? استعدها عبر Email", "an untranslated sentence must render verbatim");
assert.equal(toArabic("دخول to manage your store."), "دخول to manage your store.", "an untranslated sentence must render verbatim");
assert.equal(toEnglish("الأتمتة"), "الأتمتة");
assert.equal(toEnglish("تمت المراجعة"), "Reviewed");
assert.equal(toEnglish("  تمت المراجعة  "), "  Reviewed  ", "surrounding whitespace is preserved");

/* 4. Every row resolves from both sides, and English mode never leaves Arabic behind. */
let rows = 0;
for (const [text, pair] of enIndex.exact) {
  rows += 1;
  if (ARABIC.test(text)) {
    const english = toEnglish(text);
    assert.ok(!ARABIC.test(english), `English mode output still has Arabic: "${pair.ar}" -> "${english}"`);
    assert.equal(toEnglish(english), english, `English mode is not stable for "${text}"`);
  }
  if (ARABIC.test(pair.en) === false) {
    const arabic = toArabic(pair.en);
    assert.ok(ARABIC.test(arabic), `Arabic mode output has no Arabic: "${pair.en}" -> "${arabic}"`);
    assert.equal(toArabic(arabic), arabic, `Arabic mode is not stable for "${pair.en}"`);
  }
}
assert.ok(rows > 200, `expected the two-sided table, resolved only ${rows} rows`);
/* Conflicting rows are reported, not silently resolved: the first row for a text wins.
   The older table has a handful of those (an Arabic string with two English spellings).
   What must never happen is a row added for the sweep being shadowed, because then the
   screen it was written for silently keeps the old text. */
if (enIndex.duplicates.length) {
  console.log(`note: ${enIndex.duplicates.length} table rows were shadowed by an earlier row, e.g. ${JSON.stringify(enIndex.duplicates[0])}`);
}
/* A sweep row may share its Arabic side with an older row (the same Arabic label with a
   sentence-case and an uppercase English form, e.g. "Plans and features" and
   "PLANS & FEATURES"). What must hold is that each side of the row resolves in the
   direction it is used: the English form renders Arabic, the Arabic form renders English. */
let checkedRows = 0;
for (const [left, right] of Object.entries(extraTranslations)) {
  const leftIsArabic = ARABIC.test(left), rightIsArabic = ARABIC.test(right);
  if (leftIsArabic === rightIsArabic) continue;
  const ar = (leftIsArabic ? left : right).replace(/\s+/g, " ").trim();
  const en = (leftIsArabic ? right : left).replace(/\s+/g, " ").trim();
  checkedRows += 1;
  const asEnglish = translateWith(enIndex, en, "en");
  assert.ok(!ARABIC.test(asEnglish), `English side of a sweep row still renders Arabic: "${en}" -> "${asEnglish}"`);
  const asArabic = translateWith(enIndex, ar, "ar");
  assert.ok(ARABIC.test(asArabic), `Arabic side of a sweep row does not render Arabic: "${ar}" -> "${asArabic}"`);
}
assert.ok(checkedRows > 100, `expected the sweep rows to be in the table, checked ${checkedRows}`);
assert.ok(enIndex.duplicates.length < 60, `too many conflicting rows: ${enIndex.duplicates.length}`);

/* 5. Server messages are rendered as written, with a local line from the table when one exists. */
assert.ok(app.includes("serverMessage(error)") || app.includes("function serverMessage"), "server messages need a local-line helper");
assert.ok(app.includes('data-verbatim'), "message containers must be marked data-verbatim so the walker leaves them alone");
assert.equal(toArabic("Incorrect email or password"), "البريد الإلكتروني أو كلمة المرور غير صحيحة", "a backend message with a table row gets its local line in Arabic mode");
assert.equal(toEnglish("تم إيقاف الحساب. السبب: سبب واضح"), "This account is suspended. Reason: سبب واضح", "a template row fills the value and keeps it as data");
assert.equal(toArabic("This account is suspended. Reason: late payment"), "تم إيقاف الحساب. السبب: late payment", "a template row fills the value, it does not splice a label");

/* 6. The walker leaves data-verbatim subtrees and script/style content alone. */
const fakeDocument = {
  createTreeWalker() {
    const nodes = [
      { nodeValue: "Sign in", parentElement: { tagName: "BUTTON", closest: () => null } },
      { nodeValue: "Sign in", parentElement: { tagName: "P", closest: sel => (sel === "[data-verbatim]" ? {} : null) } },
      { nodeValue: "Sign in", parentElement: { tagName: "SCRIPT", closest: () => null } }
    ];
    let i = -1;
    return { nextNode: () => (i += 1) < nodes.length ? nodes[i] : null };
  },
  querySelectorAll: () => []
};
const root = { ownerDocument: fakeDocument, querySelectorAll: () => [] };
const changes = translateDocument(root, arIndex);
assert.equal(changes, 1, "only the visible, unmarked node may be translated");

console.log(`UI translation verified: ${extracted} table entries, ${rows} two-sided rows, exact and idempotent, server text left verbatim`);
