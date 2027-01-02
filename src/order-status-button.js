/* The order button: a black pill with a road, a delivery truck, and a green
 * "order placed" state, from the reel. The animation is a passenger.
 *
 * The rule it is built around: the green check means the server has already said
 * the order exists. Nothing in this module can turn the button green on its own:
 * succeed() is a method the checkout calls after the order endpoint answered with
 * an order id, and every other ending is fail(). A failed order stays red with the
 * reason next to it and the button is pressable again in the same frame, so a
 * dropped connection costs a tap and not a page reload.
 *
 * While the request is in flight the button is disabled, because a second POST
 * would be a second order. That is the only time it refuses a press, and it ends
 * the moment the server answers either way.
 */

export const ORDER_STATES = Object.freeze({ idle: "idle", sending: "sending", success: "success", failed: "failed" });
export const ORDER_SENDING_LABEL = "بنجهز طلبك...";
export const ORDER_SUCCESS_LABEL = "تم استلام الطلب";
export const ORDER_FAILED_LABEL = "مش اتبعت — جرّب تاني";
export const ORDER_SUCCESS_HOLD_MS = 900;
export const ORDER_FAILED_HOLD_MS = 2200;
/* The truck needs room to drive: it starts at one end and stops short of the other
   so the check mark on the far side is never driven over. */
const TRUCK_ALLOWANCE = 66;

function truckGlyph() {
  return '<svg viewBox="0 0 32 20" width="32" height="20" focusable="false" aria-hidden="true">'
    + '<path d="M1 3h15v11H1z" fill="currentColor" opacity=".92"/>'
    + '<path d="M17 7h6l4 4v3h-10z" fill="currentColor"/>'
    + '<circle cx="7" cy="16" r="2.6" fill="currentColor"/><circle cx="23" cy="16" r="2.6" fill="currentColor"/>'
    + '<circle cx="7" cy="16" r="1" fill="#0b0b0b"/><circle cx="23" cy="16" r="1" fill="#0b0b0b"/>'
    + "</svg>";
}

export function orderStatusButtonMarkup(options = {}) {
  const id = options.id || "placeOrder";
  const label = options.label || "تأكيد الطلب";
  return '<button class="order-pill" id="' + id + '" type="submit" data-state="idle" aria-busy="false">'
    + '<span class="order-pill-road" aria-hidden="true"></span>'
    + '<span class="order-pill-truck" aria-hidden="true">' + truckGlyph() + "</span>"
    + '<span class="order-pill-check" aria-hidden="true">✓</span>'
    + '<span class="order-pill-label">' + label + "</span>"
    + "</button>";
}

function motionReduced() {
  try { return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches; }
  catch { return false; }
}

const IDLE = {
  get state() { return ORDER_STATES.idle; },
  get busy() { return false; },
  get label() { return ""; },
  setLabel() {}, setBusy() {}, succeed() { return Promise.resolve(); }, fail() {}, reset() {}, destroy() {},
};

export function mountOrderStatusButton(button, options = {}) {
  if (!button) return IDLE;
  const labelNode = button.querySelector ? button.querySelector(".order-pill-label") : null;
  const successLabel = options.successLabel || ORDER_SUCCESS_LABEL;
  const failedLabel = options.failedLabel || ORDER_FAILED_LABEL;
  const sendingLabel = options.sendingLabel || ORDER_SENDING_LABEL;
  let idleLabel = String(options.label || (labelNode && labelNode.textContent) || "");
  let state = ORDER_STATES.idle;
  let resetTimer = null;
  let resolveHold = null;

  const paint = next => {
    state = next;
    button.dataset.state = next;
    button.disabled = next === ORDER_STATES.sending;
    button.setAttribute("aria-busy", next === ORDER_STATES.sending ? "true" : "false");
    if (labelNode) {
      labelNode.textContent = next === ORDER_STATES.sending ? sendingLabel
        : next === ORDER_STATES.success ? successLabel
        : next === ORDER_STATES.failed ? failedLabel
        : idleLabel;
    }
    if (typeof options.onState === "function") options.onState(next);
  };

  /* The truck drives from the start of the pill to the far side. The distance is
     measured, because the pill is full width inside a modal that is a different
     width on a phone; the direction is read from the element so an Arabic page
     drives it the way the page reads. */
  const measure = () => {
    let width = 0;
    try {
      width = (button.getBoundingClientRect && button.getBoundingClientRect().width) || button.offsetWidth || 0;
    } catch {}
    let rtl = false;
    try { rtl = typeof getComputedStyle === "function" && getComputedStyle(button).direction === "rtl"; } catch {}
    const travel = Math.max(0, Math.round(width - TRUCK_ALLOWANCE));
    button.style.setProperty("--order-drive", (rtl ? -travel : travel) + "px");
  };

  const settle = () => {
    if (resolveHold) { const done = resolveHold; resolveHold = null; done(); }
  };
  const clearReset = () => { if (resetTimer) { clearTimeout(resetTimer); resetTimer = null; } };

  const api = {
    get state() { return state; },
    get busy() { return state === ORDER_STATES.sending; },
    get label() { return idleLabel; },
    setLabel(text) {
      idleLabel = String(text == null ? "" : text);
      if (state === ORDER_STATES.idle && labelNode) labelNode.textContent = idleLabel;
    },
    setBusy(next) {
      clearReset();
      if (next) { measure(); paint(ORDER_STATES.sending); }
      else paint(ORDER_STATES.idle);
    },
    /* Called only by the checkout, only after the server returned an order id. */
    succeed({ holdMs } = {}) {
      clearReset();
      measure();
      paint(ORDER_STATES.success);
      const hold = Number(holdMs) >= 0 ? Number(holdMs) : ORDER_SUCCESS_HOLD_MS;
      if (motionReduced()) { settle(); return Promise.resolve(); }
      return new Promise(resolve => {
        resolveHold = resolve;
        resetTimer = setTimeout(() => { resetTimer = null; settle(); }, hold);
      });
    },
    /* Every other ending. The button is live again immediately: the failure is
       shown, the merchant can press again without waiting for the animation. */
    fail({ holdMs } = {}) {
      clearReset();
      settle();
      paint(ORDER_STATES.failed);
      const hold = Number(holdMs) >= 0 ? Number(holdMs) : ORDER_FAILED_HOLD_MS;
      resetTimer = setTimeout(() => { resetTimer = null; if (state === ORDER_STATES.failed) paint(ORDER_STATES.idle); }, hold);
    },
    reset() { clearReset(); settle(); paint(ORDER_STATES.idle); },
    destroy() { clearReset(); settle(); },
  };

  /* A press during the red state puts the button back to its label at once, so the
     second attempt is never a press on a button that still says it failed. */
  button.addEventListener("pointerdown", () => {
    if (state === ORDER_STATES.failed) { clearReset(); paint(ORDER_STATES.idle); }
  });

  paint(ORDER_STATES.idle);
  return api;
}
