/* Arabic/English translation for the UI toggle.
 *
 * The toggle used to rewrite text nodes with a bidirectional word map: every
 * dictionary key was replaced wherever it appeared, in both directions. That
 * translated the app's own output back into the other language ("كلمة المرور"
 * became "Password" on the second pass), spliced English into Arabic sentences
 * ("نسيت Password? استعدها عبر Email"), and rewrote messages that came from the
 * server.
 *
 * Translation is now an exact lookup against a two-sided table:
 *   - every entry is one row with an Arabic side and an English side, so the
 *     same row is found from either language and translating twice is a no-op;
 *   - a text node is translated only when the whole node is an entry. A word
 *     that happens to appear inside a longer sentence is left alone;
 *   - text with no entry renders verbatim, and elements marked data-verbatim
 *     (server messages, customer-entered data) are never touched.
 * Sentences that mix a value with a label ("{count} منتج", "الإجمالي {amount}")
 * are entries with placeholders, not words swapped inside a sentence.
 */

const ARABIC = /[\u0600-\u06FF]/;
const PLACEHOLDER = /\{([A-Za-z0-9_]+)\}/g;
const HAS_PLACEHOLDER = /\{[A-Za-z0-9_]+\}/;
const ATTRS = ["placeholder", "title", "aria-label", "alt"];
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "CODE", "PRE"]);

function escapeForRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* Collapse runs of whitespace so a node that differs only in indentation still matches. */
function flatten(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function compileTemplate(template) {
  const names = [];
  let source = "";
  let last = 0;
  for (const match of template.matchAll(PLACEHOLDER)) {
    source += escapeForRegExp(template.slice(last, match.index)) + "(.+?)";
    names.push(match[1]);
    last = match.index + match[0].length;
  }
  source += escapeForRegExp(template.slice(last));
  return { re: new RegExp("^" + source + "$", "u"), names };
}

/* Build the two-sided table for one language: exact strings plus placeholder patterns. */
export function buildDictionary(translations, lang) {
  const index = {
    lang: lang === "en" ? "en" : "ar",
    exact: new Map(),
    patterns: [],
    duplicates: []
  };
  const seen = new Set();
  for (const [left, right] of Object.entries(translations || {})) {
    if (typeof left !== "string" || typeof right !== "string") continue;
    const leftIsArabic = ARABIC.test(left);
    const rightIsArabic = ARABIC.test(right);
    /* Both sides in the same script is not a translation, it is a rename or a typo fix. */
    if (leftIsArabic === rightIsArabic) continue;
    const ar = flatten(leftIsArabic ? left : right);
    const en = flatten(leftIsArabic ? right : left);
    if (!ar || !en) continue;
    const key = ar + "\u0000" + en;
    if (seen.has(key)) continue;
    seen.add(key);
    if (HAS_PLACEHOLDER.test(ar) || HAS_PLACEHOLDER.test(en)) {
      index.patterns.push({ ar, en, arRe: compileTemplate(ar), enRe: compileTemplate(en) });
    } else {
      for (const text of [ar, en]) {
        const previous = index.exact.get(text);
        if (previous) {
          if (previous.ar !== ar || previous.en !== en) index.duplicates.push({ text, kept: previous, ignored: { ar, en } });
          continue;
        }
        index.exact.set(text, { ar, en });
      }
    }
  }
  /* Longest template first so a specific sentence wins over a shorter one that also fits. */
  index.patterns.sort((a, b) => b.ar.length + b.en.length - (a.ar.length + a.en.length));
  return index;
}

/* Translate one string. Returns it unchanged when the table has no exact entry. */
export function translateWith(index, value, lang) {
  const text = String(value ?? "");
  if (!index || !text || !/\S/.test(text)) return text;
  const lead = text.match(/^\s*/)[0];
  const tail = text.match(/\s*$/)[0];
  const core = text.slice(lead.length, text.length - tail.length);
  if (!core) return text;
  const flat = flatten(core);
  const target = lang === "en" ? "en" : "ar";
  const hit = index.exact.get(flat);
  if (hit) return lead + hit[target] + tail;
  for (const pattern of index.patterns) {
    const from = target === "en" ? pattern.arRe : pattern.enRe;
    const match = flat.match(from.re);
    if (!match) continue;
    let out = target === "en" ? pattern.en : pattern.ar;
    from.names.forEach((name, i) => { out = out.replace("{" + name + "}", match[i + 1]); });
    return lead + out + tail;
  }
  return text;
}

export function createTranslator(index) {
  return (value) => translateWith(index, value, index?.lang === "en" ? "en" : "ar");
}

/* One pass over a rendered tree: text nodes plus the attributes that show as text. */
export function translateDocument(root, index) {
  if (!root || !index) return 0;
  const lang = index.lang;
  let changes = 0;
  const walker = root.ownerDocument.createTreeWalker(root, 4 /* SHOW_TEXT */);
  const nodes = [];
  let node;
  while ((node = walker.nextNode())) nodes.push(node);
  for (const textNode of nodes) {
    const parent = textNode.parentElement;
    if (!parent || SKIP_TAGS.has(parent.tagName)) continue;
    if (parent.closest("[data-verbatim]") || parent.closest("[translate=\"no\"]")) continue;
    const next = translateWith(index, textNode.nodeValue, lang);
    if (next !== textNode.nodeValue) { textNode.nodeValue = next; changes += 1; }
  }
  for (const element of root.querySelectorAll("[placeholder],[title],[aria-label],[alt]")) {
    if (element.closest("[data-verbatim]")) continue;
    for (const attr of ATTRS) {
      const current = element.getAttribute(attr);
      if (!current) continue;
      const next = translateWith(index, current, lang);
      if (next !== current) { element.setAttribute(attr, next); changes += 1; }
    }
  }
  return changes;
}

/* Convenience for tests and one-off strings. */
export function translateText(value, index) {
  return translateWith(index, value, index?.lang === "en" ? "en" : "ar");
}
