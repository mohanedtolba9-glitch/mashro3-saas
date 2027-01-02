/* The rack on the clothing storefront.
 *
 *   node scripts/test-clothing-rack.mjs
 *
 * The template already had a horizontal scroller and a product page. What this
 * file pins down is the stand the shopper now sees, and the two things a wrong
 * build would break quietly:
 *
 *  1. The geometry that decides how far a hanger leans, how a released drag
 *     slows down, and which hanger the rail lands on. Those are pure functions,
 *     so they are checked directly rather than by eye.
 *  2. The behaviour on a real rail: a finger or mouse drag moves it the right way
 *     in both directions, a drag is not a tap on a garment, a picked piece lifts
 *     and comes back, and a device that asks for reduced motion gets none of it.
 *
 * There is no browser here. The rail is a small fake with real scroll geometry
 * (offsets, clamping, rects that shift with the scroll position), which is enough
 * to catch a drag that moves the wrong way or a snap that lands between two
 * hangers - the two mistakes that would ship unnoticed.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = file => readFile(resolve(root, file), "utf8");

const rack = await import("../src/clothing-rail.js");
const template = await import("../src/storefront-template.js");

/* ---- 1. the arithmetic ------------------------------------------------ */
{
  assert.equal(rack.tiltFor(0), 0, "a rail that is not moving has upright hangers");
  assert.ok(rack.tiltFor(rack.TILT_REFERENCE) < 0, "a hanger tips against the direction the bar carries it");
  assert.equal(rack.tiltFor(rack.TILT_REFERENCE), -rack.TILT_LIMIT);
  assert.equal(rack.tiltFor(-rack.TILT_REFERENCE), rack.TILT_LIMIT);
  assert.equal(rack.tiltFor(9999), -rack.TILT_LIMIT, "a fast flick does not lean past the limit");
  assert.equal(rack.tiltFor(-9999), rack.TILT_LIMIT);
  assert.equal(rack.tiltFor(undefined), 0, "no speed is no lean");

  assert.equal(rack.nextGlide(0), 0);
  assert.ok(Math.abs(rack.nextGlide(10)) < 10, "a released drag slows down");
  assert.ok(rack.nextGlide(10) > 0 && rack.nextGlide(-10) < 0, "and keeps its direction");
  assert.equal(rack.nextGlide(0.1), 0, "a glide that is almost stopped is stopped");

  assert.equal(rack.nearestIndex([40, -6, 30]), 1, "the hanger nearest its place wins");
  assert.equal(rack.nearestIndex([-2, 2]), 0, "a tie goes to the first one");
  assert.equal(rack.nearestIndex([12]), 0);
  assert.equal(rack.nearestIndex([]), 0, "an empty rail has nothing to land on");

  assert.equal(rack.dragSign(false), -1, "in Arabic the same finger movement moves the row the other way");
  assert.equal(rack.dragSign(true), 1);
}

/* ---- 2. the markup ---------------------------------------------------- */
{
  const esc = value => String(value == null ? "" : value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const money = value => "EGP " + Number(value || 0);
  const products = [
    { id: "p1", name: "تيشيرت", price: 350, stock: 4, image_url: "https://example.invalid/a.jpg" },
    { id: "p2", name: "بنطلون", price: 480, stock: 0, image_url: "https://example.invalid/b.jpg" },
    { id: "p3", name: "كاب", price: 120, stock: 2 }
  ];
  const html = template.clothingStoreMarkup({
    store: { name: "متجر هنودي", description: "هدوم", theme_id: "classic-white", slug: "hanoudi" },
    products, lang: "ar", esc, money
  });

  assert.match(html, /class="tpl-rack-frame"/, "the rail sits inside a frame that can hold a fixed bar");
  assert.match(html, /<div class="tpl-rack-bar" aria-hidden="true"><\/div>/, "the bar is drawn once, and it is decoration");
  assert.ok(html.indexOf("tpl-rack-bar") < html.indexOf('id="clothingRail"'), "the bar comes before the rail, so the clothes slide over it");
  assert.match(html, /<div class="tpl-rail" id="clothingRail" role="list" tabindex="0"/, "the rail is still the focusable scroll region it was");

  const hangers = html.match(/class="tpl-hanger"/g) || [];
  assert.equal(hangers.length, products.length, "every piece hangs from its own hanger");
  const cards = html.match(/class="tpl-card[^"]*" role="listitem"/g) || [];
  assert.equal(cards.length, products.length, "and keeps its card");
  assert.equal((html.match(/tpl-hanger-hook/g) || []).length, products.length, "the hook is drawn, not painted into a background");
  assert.match(html, /<path class="tpl-hanger-frame" d="M61 16 12 44h98z"\/>/, "the hanger has a crossbar for the garment to hang from");
  assert.match(html, /<span class="tpl-hanger" aria-hidden="true"><svg[\s\S]*?<\/svg><\/span><button type="button" class="tpl-card-button" data-open-product="p1"/, "the hanger is decoration: the card's own button still opens the product");
  assert.match(html, /<\/svg><\/span><button type="button" class="tpl-card-button" data-open-product="p3"/, "a product without a picture hangs too");
  assert.ok(!/tpl-hanger[^>]*tabindex/.test(html), "nothing decorative is focusable");
}

/* ---- 3. a fake rail with real scroll geometry ------------------------- */
const WIDTH = 300;
const GAP = 16;
const VIEW = 390;

function fakeRail({ count = 4, rtl = false } = {}) {
  const railBox = { left: 0, right: VIEW, top: 0, bottom: 400, width: VIEW, height: 400 };
  const content = count * WIDTH + (count - 1) * GAP;

  const makeClassList = () => {
    const set = new Set();
    return {
      add: (...names) => names.forEach(name => set.add(name)),
      remove: (...names) => names.forEach(name => set.delete(name)),
      contains: name => set.has(name),
      toggle: (name, on) => (on ? set.add(name) : set.delete(name))
    };
  };

  const cards = Array.from({ length: count }, (unused, index) => ({
    index,
    style: {},
    classList: makeClassList(),
    getBoundingClientRect() {
      /* Real rects move with the scroll position and never with the direction:
         only the starting corner differs. */
      const shift = -rail.scrollLeft;
      if (rtl) {
        const right = railBox.right - index * (WIDTH + GAP) + shift;
        return { left: right - WIDTH, right, top: 0, bottom: 300, width: WIDTH, height: 300 };
      }
      const left = railBox.left + index * (WIDTH + GAP) + shift;
      return { left, right: left + WIDTH, top: 0, bottom: 300, width: WIDTH, height: 300 };
    }
  }));

  const listeners = new Map();
  const rail = {
    cards,
    style: {},
    classList: makeClassList(),
    scrollLeft: 0,
    scrollWidth: content,
    clientWidth: VIEW,
    get maxScroll() { return Math.max(0, content - VIEW); },
    getBoundingClientRect: () => railBox,
    querySelectorAll: selector => (selector === ".tpl-card" ? cards : []),
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type) || [];
      const at = list.indexOf(fn);
      if (at >= 0) list.splice(at, 1);
    },
    dispatch(type, event = {}) {
      (listeners.get(type) || []).slice().forEach(fn => fn({ type, ...event }));
    },
    scrollBy({ left = 0 } = {}) {
      /* RTL offsets run from 0 down to -maxScroll; LTR from 0 up to +maxScroll. */
      const next = rtl
        ? Math.min(0, Math.max(-rail.maxScroll, rail.scrollLeft + left))
        : Math.max(0, Math.min(rail.maxScroll, rail.scrollLeft + left));
      const moved = next !== rail.scrollLeft;
      rail.scrollLeft = next;
      if (moved) rail.dispatch("scroll", {});
    },
    scrollTo({ left }) { rail.scrollBy({ left: left - rail.scrollLeft }); },
    setPointerCapture() {},
    releasePointerCapture() {}
  };
  return rail;
}

/* A frame clock and a timer queue the test drives by hand, so a glide and a
   spring run the same way on every machine. */
function harness({ rtl = false, reduced = false, count = 4 } = {}) {
  const rail = fakeRail({ count, rtl });
  const frames = [];
  const timers = [];
  let timerId = 0;
  let clock = 0;

  const previous = {
    window: globalThis.window,
    getComputedStyle: globalThis.getComputedStyle,
    performanceNow: globalThis.performance.now
  };

  globalThis.getComputedStyle = element => ({
    direction: rtl ? "rtl" : "ltr",
    paddingLeft: "0px",
    paddingRight: "0px",
    element
  });
  globalThis.window = {
    matchMedia: query => ({ matches: reduced && /prefers-reduced-motion/.test(query) }),
    requestAnimationFrame: fn => { frames.push(fn); return frames.length; },
    cancelAnimationFrame: id => { frames[id - 1] = null; },
    setTimeout: (fn, delay) => { timerId += 1; timers.push({ id: timerId, fn, delay }); return timerId; },
    clearTimeout: id => {
      const at = timers.findIndex(timer => timer.id === id);
      if (at >= 0) timers.splice(at, 1);
    }
  };
  globalThis.performance.now = () => clock;

  const mounted = rack.mountClothingRack(rail, {
    reduceMotion: () => reduced
  });

  return {
    rail,
    mounted,
    advance(ms) { clock += ms; },
    frame(count = 1) {
      for (let step = 0; step < count; step += 1) {
        const due = frames.splice(0, frames.length).filter(Boolean);
        due.forEach(fn => fn(clock));
      }
    },
    timers(delay) {
      const due = timers.filter(timer => delay === undefined || timer.delay <= delay);
      due.forEach(timer => {
        const at = timers.indexOf(timer);
        if (at >= 0) timers.splice(at, 1);
        timer.fn();
      });
    },
    restore() {
      globalThis.window = previous.window;
      globalThis.getComputedStyle = previous.getComputedStyle;
      globalThis.performance.now = previous.performanceNow;
    }
  };
}

/* How far each hanger is from the place it would sit when the rail is at rest.
   Zero for one of them means the rail landed on a hanger, not between two. */
function alignment(rail, rtl) {
  const box = rail.getBoundingClientRect();
  return rail.cards.map(card => {
    const rect = card.getBoundingClientRect();
    return Math.abs(rtl ? rect.right - box.right : rect.left - box.left);
  });
}

/* ---- 4. dragging, in both directions ---------------------------------- */
{
  const ltr = harness({ rtl: false, count: 10 });
  const rail = ltr.rail;
  rail.dispatch("pointerdown", { pointerId: 1, pointerType: "mouse", button: 0, clientX: 300 });
  assert.ok(rail.classList.contains("is-dragging"), "the rail knows a drag is in progress");
  assert.equal(rail.style.scrollSnapType, "none", "snapping is off while the finger decides where to go");
  ltr.advance(16);
  rail.dispatch("pointermove", { pointerId: 1, clientX: 100 });
  assert.equal(rail.scrollLeft, 200, "the rail follows the finger exactly");
  assert.equal(ltr.mounted.wasDragged(), true, "that was a drag");
  rail.dispatch("pointerup", { pointerId: 1 });
  assert.ok(!rail.classList.contains("is-dragging"));
  ltr.frame(200);
  assert.ok(rail.scrollLeft > 200, "letting go carries the row on a little");
  assert.ok(Math.min(...alignment(rail, false)) < 1, "and it lands on a hanger instead of between two");
  ltr.timers();
  assert.equal(rail.style.scrollSnapType, "", "the browser's own snapping is handed back once the rail has settled");
  ltr.restore();

  const rtl = harness({ rtl: true, count: 10 });
  rtl.rail.dispatch("pointerdown", { pointerId: 2, pointerType: "mouse", button: 0, clientX: 300 });
  rtl.advance(16);
  rtl.rail.dispatch("pointermove", { pointerId: 2, clientX: 100 });
  assert.equal(rtl.rail.scrollLeft, -200, "on a right-to-left page the same drag moves the offsets the other way");
  rtl.rail.dispatch("pointerup", { pointerId: 2 });
  rtl.frame(200);
  assert.ok(rtl.rail.scrollLeft < -200, "and it glides the other way too");
  assert.ok(Math.min(...alignment(rtl.rail, true)) < 1, "landing on a hanger works in Arabic as well");
  rtl.timers();
  rtl.restore();

  /* A tap is not a drag: a couple of pixels of shake must still open the piece. */
  const tap = harness();
  tap.rail.dispatch("pointerdown", { pointerId: 3, pointerType: "mouse", button: 0, clientX: 300 });
  tap.advance(16);
  tap.rail.dispatch("pointermove", { pointerId: 3, clientX: 297 });
  assert.equal(tap.mounted.wasDragged(), false, "a small shake is still a tap");
  tap.rail.dispatch("pointerup", { pointerId: 3 });
  tap.frame(40);
  tap.timers();
  tap.restore();

  /* Touch is never intercepted: the browser scrolls it better than we can. */
  const touch = harness();
  touch.rail.dispatch("pointerdown", { pointerId: 4, pointerType: "touch", button: 0, clientX: 300 });
  assert.ok(!touch.rail.classList.contains("is-dragging"), "a finger is left to the browser's own scrolling");
  touch.restore();
}

/* ---- 5. the lean, and letting go of it -------------------------------- */
{
  const held = harness();
  /* A real drag moves the rail every frame; that movement is what the hangers
     answer to, so the test moves it the same way. */
  for (let step = 0; step < 5; step += 1) {
    held.rail.scrollLeft += 30;
    held.rail.dispatch("scroll", {});
    held.frame(1);
  }
  const leans = held.rail.cards.map(card => card.style.transform || "");
  assert.ok(leans.some(value => /rotate\(-?\d+(\.\d+)?deg\)/.test(value)), "moving the rail leans the hangers");
  assert.ok(held.rail.classList.contains("is-live"), "and marks the row as moving, so only then does it get will-change");
  held.frame(120);
  assert.equal(held.rail.cards[0].style.transform, "", "the hangers come back to plumb when the rail stops");
  assert.ok(!held.rail.classList.contains("is-live"));
  held.restore();

  /* Two hangers never lean by exactly the same amount, or the row would look
     like one rigid plate instead of clothes on a bar. */
  const wave = harness({ count: 6 });
  for (let step = 0; step < 4; step += 1) {
    wave.rail.scrollLeft += 40;
    wave.rail.dispatch("scroll", {});
    wave.frame(1);
  }
  const angles = wave.rail.cards.map(card => {
    const match = /rotate\((-?\d+(?:\.\d+)?)deg\)/.exec(card.style.transform || "");
    return match ? Number(match[1]) : 0;
  });
  assert.ok(new Set(angles).size > 1, "the lean travels along the rail as a wave");
  wave.frame(120);
  wave.restore();
}

/* ---- 6. picking a piece up, and putting it back ------------------------ */
{
  const picking = harness();
  const card = picking.rail.cards[1];
  assert.equal(picking.mounted.lift(card), true);
  assert.match(card.style.transform, /translateY\(-\d+px\) scale\(1\.0\d+\)/, "the piece rises off the bar and grows a little");
  assert.ok(card.classList.contains("is-lifting"), "and is marked, so it can cast a shadow on the way up");
  picking.mounted.settle();
  assert.equal(card.style.transform, "", "it goes back on the bar when its page closes");
  assert.ok(!card.classList.contains("is-lifting"));

  /* Lifting another piece first puts the previous one back: only one is ever off
     the bar. */
  picking.mounted.lift(picking.rail.cards[0]);
  picking.mounted.lift(card);
  assert.equal(picking.rail.cards[0].style.transform, "", "the piece left behind hangs again");
  assert.match(card.style.transform, /translateY/);
  picking.mounted.settle();
  picking.restore();
}

/* ---- 7. a device that asks for less motion ---------------------------- */
{
  const calm = harness({ reduced: true });
  for (let step = 0; step < 5; step += 1) {
    calm.rail.scrollLeft += 30;
    calm.rail.dispatch("scroll", {});
    calm.frame(1);
  }
  assert.ok(!calm.rail.cards[0].style.transform, "no lean at all");
  assert.ok(!calm.rail.classList.contains("is-live"), "and no per-frame loop is started");
  assert.equal(calm.mounted.lift(calm.rail.cards[0]), false, "a piece is not lifted off the bar");
  assert.ok(!calm.rail.cards[0].style.transform, "and nothing is lifted");

  /* Dragging still works; it just lands without a glide. */
  calm.rail.dispatch("pointerdown", { pointerId: 9, pointerType: "mouse", button: 0, clientX: 300 });
  calm.advance(16);
  calm.rail.dispatch("pointermove", { pointerId: 9, clientX: 200 });
  const before = calm.rail.scrollLeft;
  calm.rail.dispatch("pointerup", { pointerId: 9 });
  calm.frame(1);
  const afterOneFrame = calm.rail.scrollLeft;
  calm.frame(60);
  assert.ok(Math.abs(afterOneFrame - before) <= WIDTH + GAP, "the release goes straight to a hanger instead of gliding past it");
  calm.timers();
  assert.equal(calm.rail.style.scrollSnapType, "", "and snapping is handed back to the browser");
  calm.restore();
}

/* ---- 8. what the page says it does ------------------------------------ */
{
  const css = await read("src/style.css");
  const block = css.slice(css.indexOf("The rack, on the clothing template"));
  assert.ok(block.length > 1200, "the rack's styles are in style.css");
  assert.match(block, /\.tpl-rack-bar\{/, "the bar is a real element, not a background image");
  assert.match(block, /transform-origin:50% 9px/, "a card turns around the point where its hook meets the bar");
  assert.match(block, /\.tpl-rail\.is-live \.tpl-card\{will-change:transform\}/, "only a moving rack is promoted for compositing");
  assert.match(block, /@media\(prefers-reduced-motion:reduce\)/, "the rack honours reduced motion");
  assert.ok(!/(^|[;{ ])left:/.test(block) && !/(^|[;{ ])right:/.test(block), "the rack mirrors for RTL with logical properties");
  assert.ok(!/animation:[^;]*infinite/.test(block), "nothing on the rack loops forever");

  const js = await read("src/clothing-rail.js");
  assert.ok(!/\.offsetLeft|\.offsetWidth|scrollWidth/.test(js), "the rack never measures the layout while it animates");
  assert.match(js, /card\.style\.transform = "rotate\(/, "the lean is a transform, so it cannot re-lay out the page");
  assert.match(js, /event\.pointerType === "touch"/, "touch keeps the browser's own momentum");

  const templateJs = await read("src/storefront-template.js");
  assert.match(templateJs, /import \{ mountClothingRack \} from "\.\/clothing-rail\.js"/);
  assert.match(templateJs, /rack = mountClothingRack\(rail, \{ reduceMotion \}\)/, "the rack is mounted on the template's own rail");
  assert.match(templateJs, /if \(rack && rack\.wasDragged\(\)\)/, "ending a drag over a garment does not open it");
  assert.match(templateJs, /rack\.lift\(card\)/, "a picked piece is lifted before its page opens");
  assert.match(templateJs, /rack\.settle\(\)/, "and put back when the page closes");

  const build = await read("scripts/build.js");
  assert.match(build, /"clothing-rail\.js"/, "the new module is copied into the build");
}

console.log("clothing rack: lean, glide and snap arithmetic pinned; drags move the right way in both directions, a drag is not a tap, pieces lift and return, reduced motion is honoured");
