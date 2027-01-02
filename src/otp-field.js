/* The six-box one-time-code field: the code from the reel, wired to the real
 * sign-up verification.
 *
 * The animation is decoration on top of a field that works without it. Typing,
 * pasting, Backspace, the arrow keys and Enter all behave the way a code field is
 * expected to behave, on a plain form, with no animation running; the dominoes
 * only play after the server has said the code is wrong, and they clear the boxes
 * so the merchant types the new code into empty boxes rather than editing a wrong
 * one. A device that asked for reduced motion gets a short shake instead, and a
 * screen reader gets the same error as a role="alert" plus aria-invalid on the
 * boxes, never a silent animation.
 *
 * Every visible string is a whole text node, so the Arabic/English toggle in
 * ui-translate.js can match it; the English side lives in ui-strings.js.
 */

export const OTP_LENGTH = 6;
/* The client-side wait between "send me another code" taps. The real ceiling is the
   server's own throttle: when it refuses, its retry_after_seconds replaces this. */
export const OTP_RESEND_SECONDS = 60;
export const OTP_LABEL = "كود التأكيد (6 أرقام)";
export const OTP_HINT = "6 أرقام. لو الكود في رسالة، انسخه والصقه هنا مرة واحدة.";
export const OTP_RESEND_LABEL = "إعادة إرسال الكود";
export const OTP_WAITING_LABEL = "إعادة الإرسال بعد {time}";
export const OTP_INCOMPLETE = "اكتب الستة أرقام كلهم.";
export const DOMINO_MS = 760;
export const DOMINO_REDUCED_MS = 360;

const ARABIC_INDIC = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9" };
const EXTENDED_INDIC = { "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9" };

/* An Arabic keyboard can produce Arabic-Indic digits, and the endpoint only accepts
   ASCII ones. Converting here means a merchant on an Arabic keyboard types the code
   they see in the mail and it is accepted, instead of being told the code is wrong. */
export function otpDigits(text, length = OTP_LENGTH) {
  let out = "";
  for (const character of String(text == null ? "" : text)) {
    const digit = ARABIC_INDIC[character] || EXTENDED_INDIC[character] || character;
    if (digit >= "0" && digit <= "9") out += digit;
    if (out.length >= length) break;
  }
  return out;
}

/* Where typed or pasted digits land. A full code pasted anywhere fills from the
   first box, because a code is one value and not six separate ones; a short paste
   or a single keystroke lands where the caret already is. */
export function otpFill(existing, text, start, length = OTP_LENGTH) {
  const digits = otpDigits(text, length);
  const boxes = Array.from({ length }, (_, index) => String((existing && existing[index]) || ""));
  let index = digits.length >= length ? 0 : Math.max(0, Math.min(Number(start) || 0, length - 1));
  for (const digit of digits) {
    if (index >= length) break;
    boxes[index] = digit;
    index += 1;
  }
  return { boxes, focus: Math.min(index, length - 1) };
}

/* What a key press means inside the group: where the caret goes, and which box it
   empties. Returned as data so the behaviour can be tested without a browser. */
export function otpKeyPlan({ key, index, value, length = OTP_LENGTH } = {}) {
  const at = Math.max(0, Math.min(Number(index) || 0, length - 1));
  const filled = String(value || "").length > 0;
  switch (key) {
    case "Backspace":
      /* Backspace walks back one box, the way the code field in the reel does: the
         digit under the cursor goes and the cursor lands on the box before it, so a
         second Backspace removes the digit the customer just looked at. */
      return filled ? { clear: at, focus: Math.max(0, at - 1) } : { clear: Math.max(0, at - 1), focus: Math.max(0, at - 1) };
    case "Delete":
      return { clear: at, focus: at };
    case "ArrowLeft":
      return { focus: Math.max(0, at - 1) };
    case "ArrowRight":
      return { focus: Math.min(length - 1, at + 1) };
    case "Home":
      return { focus: 0 };
    case "End":
      return { focus: length - 1 };
    default:
      return null;
  }
}

export function formatCountdown(seconds) {
  const total = Math.max(0, Math.ceil(Number(seconds) || 0));
  return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
}

export function otpFieldMarkup(id, options = {}) {
  const length = Number(options.length) > 0 ? Number(options.length) : OTP_LENGTH;
  const label = options.label || OTP_LABEL;
  const hint = options.hint === "" ? "" : options.hint || OTP_HINT;
  const name = options.name || "code";
  const boxes = Array.from({ length }, (_, index) =>
    '<input class="otp-box" type="text" inputmode="numeric" autocomplete="' + (index === 0 ? "one-time-code" : "off") + '"'
    + ' maxlength="1" pattern="[0-9]" spellcheck="false" autocapitalize="off" enterkeyhint="done"'
    + ' style="--otp-i:' + index + '" data-otp-index="' + index + '"'
    + ' aria-label="الرقم ' + (index + 1) + ' من ' + length + '"'
    + (hint ? ' aria-describedby="' + id + '-hint"' : "") + ">").join("");
  return '<div class="otp-field" id="' + id + '" data-otp-length="' + length + '" data-state="idle">'
    + '<label class="otp-label" id="' + id + '-label">' + label + "</label>"
    + '<div class="otp-boxes" role="group" dir="ltr" aria-labelledby="' + id + '-label">' + boxes + "</div>"
    + '<input type="hidden" name="' + name + '" id="' + id + '-value" value="">'
    + (hint ? '<p class="otp-hint" id="' + id + '-hint">' + hint + "</p>" : "")
    + '<p class="otp-error" id="' + id + '-error" role="alert" hidden></p>'
    + '<p class="otp-status" id="' + id + '-status" role="status" aria-live="polite"></p>'
    + "</div>";
}

const IDLE = {
  boxes: [],
  get value() { return ""; },
  setValue() {}, clear() {}, focus() {},
  setError() {}, clearError() {}, setBusy() {}, announce() {},
  get busy() { return false; },
  destroy() {},
};

function motionReduced() {
  try { return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches; }
  catch { return false; }
}

export function mountOtpField(root, options = {}) {
  const field = typeof root === "string" ? (typeof document !== "undefined" ? document.querySelector(root) : null) : root;
  if (!field || typeof field.querySelectorAll !== "function") return IDLE;
  const boxes = Array.from(field.querySelectorAll(".otp-box"));
  if (!boxes.length) return IDLE;
  const length = boxes.length;
  const hidden = field.querySelector('input[type="hidden"]');
  const errorNode = field.querySelector(".otp-error");
  const statusNode = field.querySelector(".otp-status");
  let busy = false;
  let animating = false;
  let dominoTimer = null;
  let ghostLayer = null;

  const value = () => boxes.map(box => box.value || "").join("");
  const firstEmpty = () => {
    const index = boxes.findIndex(box => !box.value);
    return index < 0 ? length - 1 : index;
  };
  const write = () => {
    if (hidden) hidden.value = value();
    if (typeof options.onChange === "function") options.onChange(value());
  };
  const focusBox = index => {
    const box = boxes[Math.max(0, Math.min(length - 1, Number(index) || 0))];
    if (box && typeof box.focus === "function") { try { box.focus(); } catch {} }
  };

  /* The digits fly out of their boxes while the boxes tip over, so the eye follows
     the wrong code away instead of watching it sit there. Decorative only: the
     layer is aria-hidden and takes no pointer events, so a tap on the field during
     the animation still lands on the box underneath. */
  function dropGhosts() {
    if (typeof document === "undefined" || !document.body) return;
    if (typeof field.getBoundingClientRect !== "function") return;
    ghostLayer = document.createElement("div");
    ghostLayer.className = "otp-ghosts";
    ghostLayer.setAttribute("aria-hidden", "true");
    boxes.forEach((box, index) => {
      if (!box.value) return;
      const rect = box.getBoundingClientRect();
      const ghost = document.createElement("span");
      ghost.className = "otp-ghost";
      ghost.textContent = box.value;
      ghost.style.left = Math.round(rect.left) + "px";
      ghost.style.top = Math.round(rect.top) + "px";
      ghost.style.width = Math.round(rect.width) + "px";
      ghost.style.height = Math.round(rect.height) + "px";
      ghost.style.setProperty("--otp-i", String(index));
      ghostLayer.append(ghost);
    });
    document.body.append(ghostLayer);
  }

  function clearGhosts() {
    if (ghostLayer && ghostLayer.parentNode) ghostLayer.parentNode.removeChild(ghostLayer);
    ghostLayer = null;
  }

  function stopDomino() {
    if (dominoTimer) { clearTimeout(dominoTimer); dominoTimer = null; }
    animating = false;
    field.classList.remove("is-error");
    clearGhosts();
  }

  function playDomino({ clear, focus }) {
    stopDomino();
    const reduced = motionReduced();
    /* Restart the CSS animation even when the previous one is still running: a
       second wrong code has to fall again, or the merchant sees nothing happen. */
    void field.offsetWidth;
    field.classList.add("is-error");
    animating = true;
    if (!reduced) dropGhosts();
    dominoTimer = setTimeout(() => {
      animating = false;
      field.classList.remove("is-error");
      clearGhosts();
      if (clear) { boxes.forEach(box => { box.value = ""; }); write(); }
      if (focus) focusBox(clear ? 0 : firstEmpty());
      dominoTimer = null;
    }, reduced ? DOMINO_REDUCED_MS : DOMINO_MS);
  }

  const onInput = event => {
    if (busy) { event.target.value = event.target.value.slice(0, 1); return; }
    const index = Number(event.target.dataset.otpIndex) || 0;
    const digits = otpDigits(event.target.value, length);
    /* A keystroke during the fall cancels the decoration rather than being eaten:
       the merchant has started typing the new code, so the field gets out of the way. */
    if (animating) stopDomino();
    if (!digits) { event.target.value = ""; write(); return; }
    event.target.value = digits.slice(-1);
    write();
    if (index < length - 1) focusBox(index + 1);
    if (value().length === length && typeof options.onComplete === "function") options.onComplete(value());
  };

  const onKeyDown = event => {
    if (event.key === "Enter") {
      /* The code step sits inside the sign-up form. Without this, Enter submits the
         form behind it and tries to create the account a second time. */
      event.preventDefault();
      if (typeof options.onEnter === "function") options.onEnter(value());
      return;
    }
    if (busy) return;
    const index = Number(event.target.dataset.otpIndex) || 0;
    const plan = otpKeyPlan({ key: event.key, index, value: event.target.value, length });
    if (!plan) return;
    if (event.key !== "Tab" && event.key !== "Shift") event.preventDefault();
    if (animating) stopDomino();
    if (plan.clear !== undefined) boxes[plan.clear].value = "";
    write();
    if (plan.focus !== undefined) focusBox(plan.focus);
  };

  const onPaste = event => {
    if (busy) return;
    const clipboard = event.clipboardData || (typeof window !== "undefined" ? window.clipboardData : null);
    const text = clipboard && typeof clipboard.getData === "function" ? clipboard.getData("text") : "";
    if (!otpDigits(text, length)) return;
    event.preventDefault();
    if (animating) stopDomino();
    const index = Number(event.target.dataset.otpIndex) || 0;
    const filled = otpFill(boxes.map(box => box.value), text, index, length);
    boxes.forEach((box, position) => { box.value = filled.boxes[position]; });
    write();
    focusBox(filled.focus);
    if (value().length === length && typeof options.onComplete === "function") options.onComplete(value());
  };

  const onFocus = event => { try { event.target.select(); } catch {} };

  boxes.forEach(box => {
    box.addEventListener("input", onInput);
    box.addEventListener("keydown", onKeyDown);
    box.addEventListener("paste", onPaste);
    box.addEventListener("focus", onFocus);
  });

  return {
    boxes,
    get value() { return value(); },
    get busy() { return busy; },
    setValue(text, { focus = true } = {}) {
      const filled = otpFill([], text, 0, length);
      boxes.forEach((box, index) => { box.value = filled.boxes[index]; });
      write();
      if (focus) focusBox(filled.focus);
    },
    clear({ focus = false } = {}) {
      boxes.forEach(box => { box.value = ""; });
      write();
      if (focus) focusBox(0);
    },
    focus() { focusBox(firstEmpty()); },
    setError(message, { clear = true, focus = true } = {}) {
      const text = String(message == null ? "" : message).trim();
      field.dataset.state = "error";
      boxes.forEach(box => box.setAttribute("aria-invalid", "true"));
      if (errorNode) { errorNode.textContent = text; errorNode.hidden = !text; }
      playDomino({ clear, focus });
    },
    clearError() {
      field.dataset.state = "idle";
      boxes.forEach(box => box.removeAttribute("aria-invalid"));
      if (errorNode) { errorNode.textContent = ""; errorNode.hidden = true; }
    },
    setBusy(next) {
      busy = Boolean(next);
      field.dataset.busy = busy ? "true" : "false";
      if (busy) field.setAttribute("aria-busy", "true"); else field.removeAttribute("aria-busy");
      /* readOnly rather than disabled: a disabled box loses focus and a screen reader
         stops reading the code back while the server checks it. */
      boxes.forEach(box => { box.readOnly = busy; });
    },
    announce(message) { if (statusNode) statusNode.textContent = String(message == null ? "" : message); },
    destroy() {
      stopDomino();
      boxes.forEach(box => {
        box.removeEventListener("input", onInput);
        box.removeEventListener("keydown", onKeyDown);
        box.removeEventListener("paste", onPaste);
        box.removeEventListener("focus", onFocus);
      });
    },
  };
}

/* The resend button and its countdown. The clock is the server's when the server
   says how long to wait (a 429 carries retry_after_seconds), and a short local
   wait otherwise, so the button can never invite a request the server will refuse. */
export function mountResendButton(button, options = {}) {
  const idleLabel = options.label || OTP_RESEND_LABEL;
  const waitingLabel = options.waitingLabel || OTP_WAITING_LABEL;
  const fallback = Number(options.seconds) > 0 ? Number(options.seconds) : OTP_RESEND_SECONDS;
  let timer = null;
  let until = 0;
  const remaining = () => Math.max(0, Math.ceil((until - Date.now()) / 1000));
  const stop = () => { if (timer) { clearInterval(timer); timer = null; } until = 0; };
  const paint = () => {
    const left = remaining();
    if (!button) return left;
    if (left > 0) {
      button.disabled = true;
      button.dataset.waiting = "true";
      button.textContent = waitingLabel.replace("{time}", formatCountdown(left));
    } else {
      stop();
      button.disabled = false;
      button.dataset.waiting = "false";
      button.textContent = idleLabel;
    }
    return left;
  };
  const start = seconds => {
    const wait = Number(seconds) > 0 ? Number(seconds) : fallback;
    until = Date.now() + wait * 1000;
    if (timer) clearInterval(timer);
    paint();
    timer = setInterval(paint, 500);
    return remaining();
  };
  if (!button) return { start: () => 0, stop, paint: () => 0, get remaining() { return 0; } };
  button.textContent = idleLabel;
  button.dataset.waiting = "false";
  return { start, stop, paint, get remaining() { return remaining(); } };
}
