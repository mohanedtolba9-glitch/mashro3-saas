/* Whole-word translation for the Arabic/English UI toggle.
 *
 * The toggle used to rewrite text nodes with a blind split/join for every
 * dictionary key, so a key that happened to sit inside a longer word was
 * replaced wherever it appeared: "الأتمتة" rendered as "الأDoneتة" through the
 * "تم" -> "Done" pair, "والإجراءات الجماعية" became "وActions الجماعية", and
 * "قاعدة معرفة المساعد" became "قاعدة معرفة Assistant". Matching now happens on
 * whole words: a key that starts or ends with a letter must not be glued to
 * another letter on that side.
 */

const LETTER = /\p{L}/u;
const ARABIC = /[\u0600-\u06FF]/;

function escapeForRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* Build the key -> replacement map for one direction, from the app's translation table. */
export function buildDictionary(translations, lang) {
  const dict = {};
  for (const [key, value] of Object.entries(translations || {})) {
    if (typeof key !== "string" || typeof value !== "string") continue;
    const keyIsArabic = ARABIC.test(key);
    const valueIsArabic = ARABIC.test(value);
    if (lang === "ar") {
      if (!keyIsArabic && valueIsArabic) dict[key] = value;
      else if (keyIsArabic && !valueIsArabic) dict[value] = key;
    } else {
      if (keyIsArabic && !valueIsArabic) dict[key] = value;
      else if (!keyIsArabic && valueIsArabic) dict[value] = key;
    }
  }
  return dict;
}

/* Compile one pass over a text value. Longest keys win, and a match that would cut a word in half is left alone. */
export function createTranslator(dict) {
  const keys = Object.keys(dict).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!keys.length) return (value) => String(value ?? "");
  const pattern = new RegExp(keys.map(escapeForRegExp).join("|"), "g");
  return (value) => {
    const text = String(value ?? "");
    if (!text) return text;
    return text.replace(pattern, (match, offset) => {
      const before = offset > 0 ? text[offset - 1] : "";
      const after = text[offset + match.length] || "";
      if (LETTER.test(match[0]) && LETTER.test(before)) return match;
      if (LETTER.test(match[match.length - 1]) && LETTER.test(after)) return match;
      return dict[match] ?? match;
    });
  };
}

const cache = new WeakMap();

/* Convenience for tests and one-off strings; the DOM walk reuses one translator per language. */
export function translateText(value, dict) {
  let translator = cache.get(dict);
  if (!translator) {
    translator = createTranslator(dict);
    cache.set(dict, translator);
  }
  return translator(value);
}
