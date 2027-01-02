/* The rack itself: a bar, the hangers riding on it, and the clothes hanging from
   them. The template's row used to be a plain horizontal scroller; this turns it
   into something that reads as a clothes stand, without giving up what a
   scroller already does well.

   Where each behaviour lives:
   - a finger keeps the browser's own scrolling, so momentum, the rubber band at
     the ends and the compositor stay native. Nothing here runs per frame while a
     finger is down, which is what a slow phone needs;
   - a mouse drag becomes the same scroll position, with a short glide and a snap
     to the nearest hanger when the button comes up;
   - every hanger leans with the speed of the rail and springs back to plumb when
     it stops, so the row moves like clothes on a bar;
   - picking an item lifts it off the bar before its page opens.

   The lean is one transform on each hanger. The only layout read in the whole
   file is the rail's scroll position once per frame, and that is a scroll offset,
   not a measurement, so a drag can never force a re-layout of the page.
*/

/* Degrees a hanger may lean, and the rail speed (px per frame) that reaches it.
   Both are small on purpose: clothes on a bar swing a little, not a lot. Fifteen
   pixels a frame is about 900px a second, the speed of an ordinary swipe, so a
   normal drag leans most of the way and a hard flick stops at the limit instead
   of spinning. */
export const TILT_LIMIT = 6.5;
export const TILT_REFERENCE = 15;

/* How quickly a released drag slows down, and the speed at which it is over. */
export const FRICTION = 0.93;
export const GLIDE_FLOOR = 0.4;

/* A pointer that moved further than this was dragging, not tapping. */
export const DRAG_SLOP = 6;

/* The lean, in degrees, for a rail moving at `velocity` px per frame. Negative:
   a hanger lags behind the bar that carries it, so it tips against the motion. */
export function tiltFor(velocity) {
  const speed = Number(velocity) || 0;
  const ratio = Math.max(-1, Math.min(1, speed / TILT_REFERENCE));
  /* `ratio ? ... : 0` keeps a still rail at exactly 0 instead of -0, which would
     otherwise print as a "-0.00deg" transform. */
  return ratio ? -ratio * TILT_LIMIT : 0;
}

/* One frame of a released drag. Returns 0 once the glide has run out. */
export function nextGlide(velocity) {
  const speed = (Number(velocity) || 0) * FRICTION;
  return Math.abs(speed) < GLIDE_FLOOR ? 0 : speed;
}

/* Which hanger the rail should land on: the one whose start edge is nearest to
   where it belongs. `offsets` are the signed distances each card still has to
   travel, so the smallest absolute value wins and the sign says which way. */
export function nearestIndex(offsets) {
  let best = 0;
  let bestDistance = Infinity;
  for (let index = 0; index < offsets.length; index += 1) {
    const distance = Math.abs(Number(offsets[index]) || 0);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  }
  return best;
}

/* A finger moving `delta` pixels drags the rail by this much. Scroll offsets are
   physical, so the same finger movement moves the row the other way on a
   right-to-left page. */
export function dragSign(rtl) {
  return rtl ? 1 : -1;
}

export function mountClothingRack(rail, options = {}) {
  if (!rail || typeof window === "undefined") return null;

  const reduceMotion = typeof options.reduceMotion === "function"
    ? options.reduceMotion
    : () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const angles = new Map();
  let frame = 0;
  let velocity = 0;
  let lastLeft = null;
  let lifted = null;
  let pointer = null;
  let captured = false;
  let dragVelocity = 0;
  let dragged = 0;
  let snapTimer = 0;
  let glideFrame = 0;

  const cards = () => Array.prototype.slice.call(rail.querySelectorAll(".tpl-card"));
  const isRtl = () => getComputedStyle(rail).direction === "rtl";

  /* ---------- the lean ---------- */

  function paint() {
    frame = 0;
    const left = rail.scrollLeft;
    if (lastLeft === null) lastLeft = left;
    velocity = velocity * 0.55 + (left - lastLeft) * 0.45;
    lastLeft = left;
    const target = tiltFor(velocity);
    let moving = Math.abs(velocity) > 0.05;
    const list = cards();
    for (let index = 0; index < list.length; index += 1) {
      const card = list[index];
      if (card === lifted) continue;
      /* Each hanger answers a little differently, so the row leans as a wave
         instead of one rigid plate. The seeds are fixed, not random, so the same
         card always behaves the same way. */
      const seed = 0.88 + ((index * 37) % 23) / 100;
      const current = angles.get(card) || 0;
      const next = current + (target * seed - current) * 0.36;
      if (Math.abs(next) < 0.03) {
        if (angles.delete(card)) card.style.transform = "";
        continue;
      }
      angles.set(card, next);
      card.style.transform = "rotate(" + next.toFixed(2) + "deg)";
      moving = true;
    }
    if (moving) {
      frame = window.requestAnimationFrame(paint);
    } else {
      velocity = 0;
      /* lastLeft is deliberately kept: the next frame of movement is measured
         from where the rail actually stopped, not from nowhere. The angles are
         dropped, because every card that is still on the rail has just been set
         upright, and a filtered row has left stale ones behind. */
      angles.clear();
      rail.classList.remove("is-live");
    }
  }

  function kick() {
    if (reduceMotion()) return;
    if (frame) return;
    rail.classList.add("is-live");
    frame = window.requestAnimationFrame(paint);
  }

  /* ---------- landing on a hanger ---------- */

  function snapOffsets() {
    const railBox = rail.getBoundingClientRect();
    const styles = getComputedStyle(rail);
    const rtl = isRtl();
    const padding = parseFloat(rtl ? styles.paddingRight : styles.paddingLeft) || 0;
    return cards().map(card => {
      const box = card.getBoundingClientRect();
      return rtl ? box.right - (railBox.right - padding) : box.left - (railBox.left + padding);
    });
  }

  function snap(behavior) {
    const offsets = snapOffsets();
    if (!offsets.length) return;
    const delta = offsets[nearestIndex(offsets)];
    const motion = behavior || (reduceMotion() ? "auto" : "smooth");
    if (Math.abs(delta) >= 1) rail.scrollBy({ left: delta, behavior: motion });
    /* Snapping is switched off while a drag or a glide owns the position, or the
       browser would pull the row back out from under it. It comes back once the
       rail has settled, so the next swipe snaps natively again. */
    window.clearTimeout(snapTimer);
    snapTimer = window.setTimeout(() => { rail.style.scrollSnapType = ""; }, reduceMotion() ? 80 : 480);
  }

  /* ---------- a mouse drag ---------- */

  function down(event) {
    /* Touch is left to the browser: it already does this better than script. */
    if (event.pointerType === "touch") return;
    if (event.button !== undefined && event.button !== 0) return;
    if (lifted) return;
    pointer = { id: event.pointerId, x: event.clientX, dx: 0, at: performance.now() };
    dragVelocity = 0;
    dragged = 0;
    captured = false;
    rail.classList.add("is-dragging");
    rail.style.scrollSnapType = "none";
    window.clearTimeout(snapTimer);
    if (glideFrame) { window.cancelAnimationFrame(glideFrame); glideFrame = 0; }
  }

  function move(event) {
    if (!pointer || event.pointerId !== pointer.id) return;
    const dx = event.clientX - pointer.x;
    const step = dx - pointer.dx;
    pointer.dx = dx;
    dragged = Math.max(dragged, Math.abs(dx));
    /* Capture is taken once this is a drag, not when the button goes down.
       Capturing on pointerdown retargets the pointerup to the rail, and the
       browser then sends the click to the rail instead of to the garment under
       it, so a plain click with a mouse would never open a product. */
    if (!captured && dragged > DRAG_SLOP && typeof rail.setPointerCapture === "function") {
      captured = true;
      try { rail.setPointerCapture(event.pointerId); } catch (error) { /* an engine without capture still drags */ }
    }
    const sign = dragSign(isRtl());
    rail.scrollBy({ left: sign * step, behavior: "auto" });
    const now = performance.now();
    const elapsed = Math.max(1, now - pointer.at);
    pointer.at = now;
    dragVelocity = dragVelocity * 0.5 + (sign * step / elapsed * 16.7) * 0.5;
  }

  function up(event) {
    if (!pointer) return;
    if (event && event.pointerId !== undefined && event.pointerId !== pointer.id) return;
    const id = pointer.id;
    const hadCapture = captured;
    const cancelled = Boolean(event && event.type === "pointercancel");
    pointer = null;
    captured = false;
    rail.classList.remove("is-dragging");
    if (hadCapture && typeof rail.releasePointerCapture === "function") {
      try { rail.releasePointerCapture(id); } catch (error) { /* already gone */ }
    }
    /* A cancelled pointer means the browser took the gesture over - a native
       scroll, or the picture being dragged out of the page. It is not the shopper
       letting go, so the rail is not thrown at a hanger and the browser keeps the
       position it just took. */
    if (cancelled) {
      window.clearTimeout(snapTimer);
      snapTimer = window.setTimeout(() => { rail.style.scrollSnapType = ""; }, reduceMotion() ? 80 : 240);
      return;
    }
    const speed = reduceMotion() ? 0 : Math.max(-34, Math.min(34, dragVelocity));
    if (speed) glideOut(speed);
    else snap();
  }

  function glideOut(speed) {
    let current = speed;
    const step = () => {
      glideFrame = 0;
      current = nextGlide(current);
      if (!current) { snap(); return; }
      rail.scrollBy({ left: current, behavior: "auto" });
      glideFrame = window.requestAnimationFrame(step);
    };
    glideFrame = window.requestAnimationFrame(step);
  }

  /* ---------- off the bar, and back onto it ---------- */

  function lift(card) {
    if (!card || reduceMotion()) return false;
    if (lifted) settle();
    lifted = card;
    card.classList.add("is-lifting");
    card.style.transition = "transform .22s cubic-bezier(.22,.61,.36,1)";
    card.style.transform = "translateY(-18px) scale(1.035)";
    return true;
  }

  function settle() {
    if (!lifted) return;
    const card = lifted;
    lifted = null;
    card.classList.remove("is-lifting");
    card.style.transition = "transform .34s cubic-bezier(.22,.61,.36,1)";
    card.style.transform = "";
    window.setTimeout(() => { if (!lifted) card.style.transition = ""; }, 380);
  }

  /* ---------- wiring ---------- */

  /* A picture is not draggable out of the page: on a mouse that native drag would
     take the gesture away from the rail halfway through a swipe. */
  const noNativeDrag = event => event.preventDefault();

  rail.addEventListener("scroll", kick, { passive: true });
  rail.addEventListener("dragstart", noNativeDrag);
  rail.addEventListener("pointerdown", down);
  rail.addEventListener("pointermove", move);
  rail.addEventListener("pointerup", up);
  rail.addEventListener("pointercancel", up);

  return {
    lift,
    settle,
    /* A click that ends a drag is not a tap on a garment. */
    wasDragged: () => dragged > DRAG_SLOP,
    snapToNearest: () => snap(),
    isRtl,
    destroy() {
      rail.removeEventListener("scroll", kick);
      rail.removeEventListener("dragstart", noNativeDrag);
      rail.removeEventListener("pointerdown", down);
      rail.removeEventListener("pointermove", move);
      rail.removeEventListener("pointerup", up);
      rail.removeEventListener("pointercancel", up);
      if (frame) window.cancelAnimationFrame(frame);
      if (glideFrame) window.cancelAnimationFrame(glideFrame);
      window.clearTimeout(snapTimer);
      settle();
      frame = 0;
      glideFrame = 0;
      angles.clear();
    }
  };
}
