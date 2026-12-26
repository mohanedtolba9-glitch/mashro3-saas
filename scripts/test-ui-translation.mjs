/* Regression test for the Arabic/English UI toggle (issue #23, item 16).
 *
 * The toggle used to replace dictionary keys inside longer words, so English mode
 * rendered "الأتمتة" as "الأDoneتة", "والإجراءات الجماعية" as "وActions الجماعية" and
 * "قاعدة معرفة المساعد" as "قاعدة معرفة Assistant". This test runs the shipped
 * translation table through the shipped translator and checks that English mode
 * only ever swaps whole words, and that Arabic mode still translates back.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildDictionary, createTranslator } from "../src/ui-translate.js";

const ARABIC = /[\u0600-\u06FF]/;
const LETTER = /\p{L}/u;
const MIXED_SCRIPT = /[\u0600-\u06FF][A-Za-z]|[A-Za-z][\u0600-\u06FF]/;

const source = await readFile(new URL("../src/app.js", import.meta.url), "utf8");

/* Read the real translation table out of app.js, in source order, so a later
   block that redefines a key wins exactly as it does at runtime. */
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
  writes.sort((a, b) => a[0] - b[0]);
  const pairs = {};
  for (const [, key, value] of writes) pairs[key] = value;
  return pairs;
}

const translations = extractTranslations(source);
const extracted = Object.keys(translations).length;
assert.ok(extracted > 200, `expected the full translation table, extracted only ${extracted} entries`);

const toEnglish = createTranslator(buildDictionary(translations, "en"));
const toArabic = createTranslator(buildDictionary(translations, "ar"));

/* The toggle must go through the whole-word translator, not split/join. */
assert.match(source, /createTranslator\(buildDictionary\(translations,lang\)\)/);
assert.ok(!source.includes(".split(from).join(to)"), "translateUI still replaces dictionary keys as raw substrings");

/* The exact regressions reported in issue #23, item 16. */
assert.equal(toEnglish("الأتمتة"), "الأتمتة", "a bare word that only contains a dictionary key must not be rewritten");
assert.equal(toEnglish("تمت المراجعة"), "Reviewed");
assert.equal(toEnglish("  تمت المراجعة  "), "  Reviewed  ", "surrounding whitespace is preserved");
assert.equal(toEnglish("الذكاء والأتمتة"), "AI and automation");
assert.equal(toEnglish("قاعدة معرفة المساعد"), "Assistant knowledge base");
assert.equal(toEnglish("الإجراءات الجماعية"), "Bulk actions");

/* A word that only ends with a dictionary key stays intact instead of being spliced. */
assert.equal(toEnglish("والإجراءات الجماعية"), "والإجراءات الجماعية");

/* English-mode navigation labels: correct, and never half Arabic half English. */
const navLabels = [
  "لوحة التحكم", "المتاجر", "الطلبات", "المنتجات", "التحليل المالي", "محادثات الموقع",
  "كوبونات الاشتراك", "تقييمات العملاء", "موظفو الدعم", "إضافة متجر", "إعدادات الدفع",
  "الباقات والأسعار", "الذكاء والأتمتة", "قاعدة معرفة المساعد", "الإجراءات الجماعية",
];
for (const label of navLabels) {
  const rendered = toEnglish(label);
  assert.ok(!MIXED_SCRIPT.test(rendered), `English mode spliced scripts in "${label}": "${rendered}"`);
  assert.ok(!/\bDone\b/.test(rendered), `English mode leaked the "تم" pair into "${label}": "${rendered}"`);
}
assert.equal(toEnglish("موظفو الدعم"), "Support staff");
assert.equal(toEnglish("التحليل المالي"), "Financial analytics");

/* No Arabic dictionary word is ever matched inside a longer Arabic word. */
let wordChecks = 0;
for (const [key, value] of Object.entries(translations)) {
  if (!ARABIC.test(key) || ARABIC.test(value) || /\s/.test(key) || !LETTER.test(key)) continue;
  const longerWord = `و${key}`;
  if (longerWord in translations) continue;
  assert.equal(toEnglish(longerWord), longerWord, `"${key}" was translated inside the word "${longerWord}"`);
  wordChecks += 1;
}

/* Arabic mode still translates English UI text back to Arabic. */
assert.equal(toArabic("Reviewed"), "تمت المراجعة");
assert.equal(toArabic("Support staff"), "موظفو الدعم");
assert.equal(toArabic("Bulk actions"), "الإجراءات الجماعية");
assert.equal(toArabic("AI and automation"), "الذكاء والأتمتة");
let englishWordChecks = 0;
for (const [key, value] of Object.entries(translations)) {
  if (ARABIC.test(key) || !ARABIC.test(value) || /\s/.test(key) || !LETTER.test(key)) continue;
  const longerWord = `x${key}`;
  if (longerWord in translations) continue;
  assert.equal(toArabic(longerWord), longerWord, `Arabic mode translated "${key}" inside the word "${longerWord}"`);
  englishWordChecks += 1;
}

console.log(`UI translation toggle verified: ${extracted} entries, ${wordChecks} Arabic and ${englishWordChecks} English words never matched mid-word`);
