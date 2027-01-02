/* The live password field: the strength meter under the input, and the gold ring
 * that plays once when a sign-up with a strong password opens the dashboard.
 *
 * The meter is advice. It never disables a button, never cancels a submit and never
 * keeps a password the rule accepts off the server: the sign-up form keeps its
 * minlength="8" and the endpoints keep their own check. That is why a password the
 * meter calls weak still creates the account, and why the only thing this module
 * asks of the page is that it exists.
 *
 * Every string below is a whole text node, so the Arabic/English toggle in
 * ui-translate.js can match it exactly; the English side lives in ui-strings.js.
 */
import { evaluatePassword, MIN_PASSWORD_LENGTH, PASSWORD_STATES } from "./password-strength.js";

export const PASSWORD_STATE_LABELS = {
  weak: "كلمة مرور ضعيفة",
  fair: "كلمة مرور مقبولة",
  strong: "كلمة مرور قوية",
};

export const PASSWORD_REASONS = {
  too_short: "لسه قصيرة. زوّد حروف لحد الحد الأدنى.",
  guessable: "سهلة التخمين: حروف مكررة أو متتابعة. جرّب عبارة من كذا كلمة.",
  add_words: "الطول أهم من الرموز: عبارة من ٣ أو ٤ كلمات أقوى من كلمة قصيرة مليانة رموز.",
  strong: "قوية كفاية. الطول هو اللي بيحميها.",
};

export const PASSWORD_METER_LABEL = "قوة كلمة المرور";

/* Three segments rather than a percentage: the same three states the copy names,
   so the bar and the words can never tell two different stories. */
export function passwordStrengthMarkup(id) {
  return '<div class="pw-strength" id="' + id + '" data-state="empty" hidden>'
    + '<div class="pw-strength-track" aria-hidden="true"><i></i><i></i><i></i></div>'
    + '<div class="pw-strength-head">'
    + '<span class="pw-strength-dot" aria-hidden="true"></span>'
    + '<div class="pw-strength-live" role="status" aria-live="polite">'
    + '<b class="pw-strength-state"></b>'
    + '<p class="pw-strength-reason"></p>'
    + '</div></div></div>';
}

/* Paint the meter for one input. Returns the current verdict so the page can ask
   "was this strong?" before it plays the ring, and a refresh for a form reset. */
export function mountPasswordStrength(input, options = {}) {
  const meter = options.meter;
  const minLength = Number(options.minLength) > 0 ? Number(options.minLength) : MIN_PASSWORD_LENGTH;
  const idle = {
    refresh() {},
    get state() { return PASSWORD_STATES.empty; },
    get verdict() { return evaluatePassword("", { minLength }); },
    destroy() {},
  };
  if (!input || !meter) return idle;

  const stateNode = meter.querySelector(".pw-strength-state");
  const reasonNode = meter.querySelector(".pw-strength-reason");
  const segments = Array.from(meter.querySelectorAll(".pw-strength-track i"));
  let verdict = evaluatePassword(input.value, { minLength });

  if (meter.id) {
    const described = String(input.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
    if (!described.includes(meter.id)) input.setAttribute("aria-describedby", described.concat(meter.id).join(" "));
  }
  meter.setAttribute("aria-label", PASSWORD_METER_LABEL);

  const paint = () => {
    meter.dataset.state = verdict.state;
    meter.dataset.level = String(verdict.level);
    meter.hidden = verdict.state === PASSWORD_STATES.empty;
    if (stateNode) stateNode.textContent = PASSWORD_STATE_LABELS[verdict.state] || "";
    if (reasonNode) reasonNode.textContent = PASSWORD_REASONS[verdict.reason] || "";
    segments.forEach((segment, index) => segment.classList.toggle("is-on", index < verdict.level));
  };

  const measure = () => {
    verdict = evaluatePassword(input.value, { minLength });
    paint();
    return verdict;
  };

  input.addEventListener("input", measure);
  paint();

  return {
    refresh() { verdict = evaluatePassword(input.value, { minLength }); paint(); },
    get state() { return verdict.state; },
    get verdict() { return verdict; },
    destroy() { input.removeEventListener("input", measure); },
  };
}

/* The sound of the ring: a short gold whoosh while it draws, and a soft chime as it
 * closes. Generated with WebAudio, so there is nothing to download and nothing that
 * can fail to load; a merchant on a slow phone hears exactly what one on wifi hears.
 *
 * Browsers only start audio after a real interaction, so the context is created and
 * resumed inside the click that creates or confirms the account (prepareRingAudio),
 * never on page load. WebAudio is also the path the iOS hardware silent switch
 * silences, which an <audio> element would ignore. The whole thing is optional and
 * fails open: if anything here throws, the ring draws and the dashboard opens
 * without a sound.
 */
export const RING_SOUND_KEY = "baynzo_ring_sound";
/* Low on purpose: this is a flourish, not a notification. */
const RING_SOUND_GAIN = 0.055;

export function ringSoundEnabled() {
  try { return localStorage.getItem(RING_SOUND_KEY) !== "off"; } catch { return true; }
}

export function setRingSoundEnabled(enabled) {
  try { localStorage.setItem(RING_SOUND_KEY, enabled ? "on" : "off"); } catch {}
  return ringSoundEnabled();
}

export function ringMotionAllowed() {
  return !(typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
}

/* Called synchronously from the click that starts the sign-up, because that gesture
   is the only moment a browser lets the page make a sound. Returns null when the
   merchant muted it, asked for reduced motion, or the device has no WebAudio. */
export function prepareRingAudio() {
  if (!ringSoundEnabled() || !ringMotionAllowed()) return null;
  try {
    const Ctor = typeof AudioContext === "function" ? AudioContext : typeof webkitAudioContext === "function" ? webkitAudioContext : null;
    if (!Ctor) return null;
    /* On iOS 17+ this asks for the ambient session, which the ring/silent switch mutes. */
    if (typeof navigator !== "undefined" && navigator.audioSession) {
      try { navigator.audioSession.type = "ambient"; } catch {}
    }
    const context = new Ctor();
    if (context.state === "suspended" && typeof context.resume === "function") context.resume().catch(() => {});
    return { context, noise: null };
  } catch (error) {
    return null;
  }
}

function noiseBuffer(handle) {
  if (handle.noise) return handle.noise;
  const context = handle.context;
  const length = Math.max(1, Math.floor(context.sampleRate * 0.7));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1;
  handle.noise = buffer;
  return buffer;
}

/* The whoosh runs while the ring draws; the chime lands as it closes. */
export function playRingSound(handle, options = {}) {
  if (!handle || !handle.context) return null;
  const context = handle.context;
  const volume = Number(options.volume) > 0 ? Number(options.volume) : RING_SOUND_GAIN;
  const started = context.currentTime + 0.02;
  const sources = [];
  try {
    const whoosh = context.createBufferSource();
    whoosh.buffer = noiseBuffer(handle);
    const band = context.createBiquadFilter();
    band.type = "bandpass";
    band.Q.value = 1.1;
    band.frequency.setValueAtTime(420, started);
    band.frequency.exponentialRampToValueAtTime(2400, started + 0.34);
    band.frequency.exponentialRampToValueAtTime(700, started + 0.62);
    const whooshGain = context.createGain();
    whooshGain.gain.setValueAtTime(0.0001, started);
    whooshGain.gain.exponentialRampToValueAtTime(volume, started + 0.12);
    whooshGain.gain.exponentialRampToValueAtTime(0.0001, started + 0.62);
    whoosh.connect(band).connect(whooshGain).connect(context.destination);
    whoosh.start(started);
    whoosh.stop(started + 0.66);
    sources.push(whoosh);

    const chimeAt = started + 0.66;
    [[880, 0.9], [1320, 0.5]].forEach(([frequency, level], index) => {
      const oscillator = context.createOscillator();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      const gain = context.createGain();
      const at = chimeAt + index * 0.02;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(volume * level, at + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.85);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + 0.9);
      sources.push(oscillator);
    });

    const closeLater = setTimeout(() => { try { context.close(); } catch {} }, 2100);
    return {
      stop() {
        clearTimeout(closeLater);
        for (const source of sources) { try { source.stop(); } catch {} }
        try { context.close(); } catch {}
      },
    };
  } catch (error) {
    try { context.close(); } catch {}
    return null;
  }
}

/* The ring from the reel, in the site's own gold.
 *
 * It draws once around the card the merchant just filled in, then the dashboard
 * opens. It is a transition, never a gate: it starts after the server has already
 * answered, it never wraps a request, and every path out of it navigates. It is
 * skipped entirely for reduced-motion, it skips on the first tap or key, and it
 * carries its own timer so a slow phone can never be left staring at it.
 *
 * The sound is a passenger: prepared by the click that began the sign-up, played
 * here if it exists, cut short if the merchant skips, and silently absent if it
 * never got created. Nothing about the ring waits for it.
 */
export const RING_DURATION_MS = 900;

export function playStrongPasswordRing(options = {}) {
  const card = options.card;
  const duration = Number(options.durationMs) > 0 ? Number(options.durationMs) : RING_DURATION_MS;
  const onDone = typeof options.onDone === "function" ? options.onDone : null;
  const finish = () => { if (onDone) onDone(); };
  const sound = options.sound ? playRingSound(options.sound) : null;

  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const rect = card && typeof card.getBoundingClientRect === "function" ? card.getBoundingClientRect() : null;
  if (reduced || !rect || !rect.width || !rect.height || typeof document === "undefined" || typeof document.createElementNS !== "function") {
    if (sound) sound.stop();
    finish();
    return { skip() {} };
  }

  const svgNS = "http://www.w3.org/2000/svg";
  const pad = 9;
  const width = Math.round(rect.width + pad * 2);
  const height = Math.round(rect.height + pad * 2);
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("class", "pw-ring-overlay");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.style.left = Math.round(rect.left - pad) + "px";
  svg.style.top = Math.round(rect.top - pad) + "px";
  svg.style.width = width + "px";
  svg.style.height = height + "px";

  const path = document.createElementNS(svgNS, "rect");
  path.setAttribute("class", "pw-ring-path");
  path.setAttribute("x", "2");
  path.setAttribute("y", "2");
  path.setAttribute("width", String(Math.max(1, width - 4)));
  path.setAttribute("height", String(Math.max(1, height - 4)));
  path.setAttribute("rx", "18");
  path.setAttribute("ry", "18");
  const perimeter = Math.max(160, Math.round(2 * (width + height)));
  path.style.strokeDasharray = perimeter + " " + perimeter;
  path.style.strokeDashoffset = String(perimeter);

  /* The specular edge: the same geometry, a hair inside the gold, so the ring reads
     as a lit glass rim rather than a flat stroke. It rides the same draw. */
  const gloss = document.createElementNS(svgNS, "rect");
  gloss.setAttribute("class", "pw-ring-gloss");
  gloss.setAttribute("x", "4");
  gloss.setAttribute("y", "4");
  gloss.setAttribute("width", String(Math.max(1, width - 8)));
  gloss.setAttribute("height", String(Math.max(1, height - 8)));
  gloss.setAttribute("rx", "16");
  gloss.setAttribute("ry", "16");
  gloss.style.fill = "none";
  gloss.style.strokeDasharray = perimeter + " " + perimeter;
  gloss.style.strokeDashoffset = String(perimeter);
  svg.append(path, gloss);

  let finished = false;
  let timer = null;
  const cleanup = () => {
    if (timer) clearTimeout(timer);
    window.removeEventListener("pointerdown", stop, true);
    window.removeEventListener("keydown", stop, true);
    if (svg.parentNode) svg.parentNode.removeChild(svg);
    if (card.classList) card.classList.remove("is-ringed");
  };
  /* A natural finish lets the chime ring out; a skip cuts it, because the merchant
     has said they want to get on with it. */
  function stop(natural) {
    if (finished) return;
    finished = true;
    if (!natural && sound) sound.stop();
    cleanup();
    finish();
  }

  try {
    document.body.append(svg);
    if (card.classList) card.classList.add("is-ringed");
  } catch (error) {
    if (sound) sound.stop();
    finish();
    return { skip() {} };
  }
  window.addEventListener("pointerdown", () => stop(false), true);
  window.addEventListener("keydown", () => stop(false), true);
  /* The draw itself, then the handover. The timer is the safety net for a phone
     that never paints the transition: the merchant still reaches the dashboard. */
  const nextFrame = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (callback) => setTimeout(callback, 16);
  nextFrame(() => nextFrame(() => {
    if (finished) return;
    const draw = "stroke-dashoffset " + Math.round(duration * 0.72) + "ms cubic-bezier(.22,.7,.3,1)";
    path.style.transition = draw;
    path.style.strokeDashoffset = "0";
    gloss.style.transition = draw;
    gloss.style.strokeDashoffset = "0";
  }));
  timer = setTimeout(() => stop(true), duration);
  return { skip: () => stop(false) };
}
