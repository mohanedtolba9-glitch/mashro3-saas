/* Egyptian mobile numbers, in one place.
 *
 * A customer types their number in whatever shape their phone offers: 01012345678,
 * 1012345678, +20 101 234 5678, with dashes or spaces, or with Arabic-Indic digits
 * from an Arabic keyboard. One canonical value is stored and compared, so "the same
 * number" means the same string everywhere it matters: the order row, the
 * duplicate-entry check, the WhatsApp link the merchant taps and the tracking lookup.
 *
 * Only mobile prefixes are accepted (010, 011, 012, 015). A landline is not a number
 * a courier can call about a delivery, so accepting one would make an unreachable
 * order look confirmed.
 */

const ARABIC_INDIC = /[\u0660-\u0669\u06F0-\u06F9]/g;

function asciiDigits(value) {
  return String(value ?? "").replace(ARABIC_INDIC, digit => {
    const code = digit.codePointAt(0);
    const base = code >= 0x06f0 ? 0x06f0 : 0x0660;
    return String(code - base);
  });
}

/* Returns the canonical E.164 form ("+201012345678"), or "" when the input is not a
 * mobile number this platform can deliver to. */
export function normalizeEgyptianMobile(value) {
  const digits = asciiDigits(value).replace(/[^\d+]/g, "");
  let local = "";
  if (/^\+?20\d{10}$/.test(digits)) local = digits.replace(/^\+?20/, "");
  else if (/^0020\d{10}$/.test(digits)) local = digits.slice(4);
  else if (/^01[0125]\d{8}$/.test(digits)) local = digits.slice(1);
  else if (/^1[0125]\d{8}$/.test(digits)) local = digits;
  if (!/^1[0125]\d{8}$/.test(local)) return "";
  return "+20" + local;
}

export function isEgyptianMobile(value) {
  return normalizeEgyptianMobile(value) !== "";
}

/* wa.me wants the number without the plus sign. Empty when the number is not valid,
 * so a caller can never build a link out of a half-typed number. */
export function whatsappNumber(value) {
  const normalized = normalizeEgyptianMobile(value);
  return normalized ? normalized.slice(1) : "";
}
