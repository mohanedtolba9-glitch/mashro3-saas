/* The clothing storefront template: a rack of products you can swipe, and a
   product page with real size/colour combinations.

   A merchant picks the layout in Store settings. `grid` is the storefront as it
   has always been, and every store keeps it until someone chooses otherwise, so
   this file adds a second layout and changes nothing about the first.

   What the template promises, and where each promise lives:
   - the product row is a real horizontal scroller, so touch works by itself, and
     it is focusable with arrow keys for a keyboard (see mountClothingStore);
   - size and colour are the product's own option combinations, so a chip that
     has no stock is disabled and the price follows the combination picked
     (variantFor / combinationStock below);
   - Add to bag writes into the same cart the rest of the store uses, so checkout,
     coupons and the order the merchant receives are unchanged;
   - the move from the rack to the product page is an animation that is skipped
     entirely when the device asks for reduced motion;
   - the add sound is synthesised in the browser (no audio file to download), is
     quiet, and the mute button remembers its choice in localStorage.

   Everything here is markup plus wiring: the store object, the products, money
   formatting and the cart all come from app.js, which keeps one cart and one
   checkout for both layouts. */

import { mountClothingRack } from "./clothing-rail.js";

export const LAYOUT_TEMPLATES = ["grid", "clothing"];

export function normalizeLayoutTemplate(value) {
  const text = String(value ?? "").trim();
  return LAYOUT_TEMPLATES.includes(text) ? text : "grid";
}

export function isClothingLayout(store) {
  return normalizeLayoutTemplate(store?.layout_template) === "clothing";
}

/* ---------- the add-to-bag sound ---------- */

const SOUND_KEY = "baynzo_store_sound";

export function soundOn() {
  try { return localStorage.getItem(SOUND_KEY) !== "0"; } catch { return true; }
}

export function setSoundOn(on) {
  try { localStorage.setItem(SOUND_KEY, on ? "1" : "0"); } catch { /* private mode: the choice lasts this page only */ }
}

let audioContext = null;

/* A short, soft two-note rise. Synthesised rather than loaded: the storefront
   never waits on a media request, and there is no file to 404 on a slow phone.
   Returns false when the browser has no Web Audio or the shopper muted it, which
   is not an error: the bag is the feedback that matters. */
export function playAddToBagSound() {
  if (!soundOn()) return false;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    audioContext = audioContext || new Ctx();
    if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
    const now = audioContext.currentTime;
    const gain = audioContext.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.05, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
    const tone = audioContext.createOscillator();
    tone.type = "sine";
    tone.frequency.setValueAtTime(587.33, now);
    tone.frequency.exponentialRampToValueAtTime(880, now + 0.1);
    tone.connect(gain);
    gain.connect(audioContext.destination);
    tone.start(now);
    tone.stop(now + 0.19);
    return true;
  } catch { return false; }
}

/* ---------- copy, both languages in one place ---------- */

const COPY = {
  collection: ["التشكيلة", "The collection"],
  collectionNote: ["قطعة واحدة من كل موديل. دوس على أي قطعة تشوف مقاساتها وألوانها.", "One piece of each. Open any item to see its sizes and colours."],
  railHint: ["اسحب الستاند بإيدك — القطع بتتزحلق على السكة وتقف على أقرب شماعة. أو وقّف عليه واستخدم أسهم الكيبورد.", "Drag the stand with your finger: the pieces slide along the rail and settle on the nearest hanger. Or focus it and use the arrow keys."],
  previous: ["السابق", "Previous"],
  next: ["التالي", "Next"],
  openProduct: ["افتح تفاصيل", "Open details"],
  soldOut: ["نفدت الكمية", "Sold out"],
  available: ["متاح", "In stock"],
  availableCount: ["متاح · {n}", "{n} in stock"],
  chooseOptions: ["اختار الخيارات الأول", "Choose your options first"],
  optionSoldOut: ["الخيار ده خلص", "This option is sold out"],
  quantity: ["الكمية", "Quantity"],
  addToBag: ["أضف للسلة", "Add to bag"],
  added: ["اتضافت للسلة ✓", "Added to your bag ✓"],
  viewBag: ["شوف السلة", "View bag"],
  soundOn: ["الصوت مفتوح — دوس للكتم", "Sound on — tap to mute"],
  soundOff: ["الصوت مقفول — دوس للتشغيل", "Sound muted — tap to turn on"],
  close: ["إغلاق", "Close"],
  search: ["ابحث باسم المنتج...", "Search products..."],
  sortNewest: ["الأحدث", "Newest"],
  sortPriceUp: ["الأرخص أولًا", "Price: low to high"],
  sortPriceDown: ["الأغلى أولًا", "Price: high to low"],
  count: ["{n} منتج", "{n} products"],
  countOf: ["{n} من {total} منتج", "{n} of {total} products"],
  empty: ["لا توجد منتجات متاحة حاليًا.", "No products available right now."],
  noMatch: ["مفيش منتج بالاسم ده. جرّب كلمة تانية.", "No product matches that. Try another word."],
  product: ["المنتج", "Product"],
  details: ["تفاصيل المنتج", "Product details"],
  story: ["اختيار المتجر", "Selected by the store"],
  brandLine: ["تشكيلة مختارة", "A curated rack"],
  track: ["تتبع طلب", "Track order"],
  cart: ["السلة", "Bag"],
  continueOrder: ["متابعة الطلب", "Continue order"],
  items: ["منتج", "items"],
  total: ["الإجمالي شامل التوصيل", "Total with delivery"],
  trust: ["دفع عند الاستلام", "Cash on delivery"],
  pickup: ["توصيل لحد باب البيت", "Delivered to your door"]
};

/* Counts follow the page's language the way the prices already do: the store's
   money formatter prints Arabic-Indic digits in Arabic, so a stock line reading
   "2" next to a price reading "٤٨٠" would look like two different pages. The
   quantity control is read back with toNumber, so it works with either set. */
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

function num(value, lang) {
  return new Intl.NumberFormat(lang === "ar" ? "ar-EG" : "en-GB").format(Number(value) || 0);
}

function toNumber(text) {
  return Number(String(text ?? "").replace(/[٠-٩]/g, digit => String(ARABIC_DIGITS.indexOf(digit)))) || 0;
}

function text(lang, key, vars) {
  const pair = COPY[key] || [key, key];
  let out = lang === "ar" ? pair[0] : pair[1];
  for (const [name, value] of Object.entries(vars || {})) out = out.split("{" + name + "}").join(String(value));
  return out;
}

/* ---------- products, combinations and stock ---------- */

export function productImages(product) {
  const list = Array.isArray(product?.images) ? product.images.filter(Boolean) : [];
  if (list.length) return list;
  return product?.image_url ? [product.image_url] : [];
}

export function productCover(product) {
  return productImages(product)[0] || "";
}

/* The API stores a combination as its values joined with "|" (migration 0047).
   Accept either that string or an array, so a caller that has already split it
   gets the same answer. */
function combinationValues(variant) {
  const combination = variant?.combination;
  if (Array.isArray(combination)) return combination.map(value => String(value).trim());
  return String(combination ?? "").split("|").map(value => value.trim());
}

export function variantFor(product, picks) {
  const wanted = (picks || []).map(value => String(value ?? "").trim()).join("|");
  if (!wanted || (picks || []).some(value => !String(value ?? "").trim())) return null;
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  return variants.find(variant => combinationValues(variant).join("|") === wanted) || null;
}

/* Can this one value be bought at all? A size is offered only while some
   combination that contains it still has stock, so the shopper never picks a
   dead size and then reads an error. */
export function valueHasStock(product, optionIndex, value) {
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  const wanted = String(value).trim();
  return variants.some(variant => Number(variant.stock) > 0 && combinationValues(variant)[optionIndex] === wanted);
}

export function variantPrice(product, variant) {
  return Number(product?.price || 0) + Number(variant?.price_delta || 0);
}

export function productAvailable(product) {
  if (!Array.isArray(product?.options) || !product.options.length) return Number(product?.stock || 0);
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  return variants.reduce((sum, variant) => sum + Number(variant.stock || 0), 0);
}

/* ---------- markup ---------- */

function stockLine(product, lang) {
  const available = productAvailable(product);
  if (available <= 0) return '<span class="tpl-stock is-out">' + text(lang, "soldOut") + "</span>";
  return '<span class="tpl-stock">' + text(lang, "availableCount", { n: num(available, lang) }) + "</span>";
}

/* One wire hanger, drawn once and used by every card. It is decoration, so it is
   aria-hidden and cannot take a tap; the garment hangs from its crossbar, and the
   whole card turns around the point where the hook sits on the bar. */
const HANGER_MARKUP =
  '<span class="tpl-hanger" aria-hidden="true">' +
    '<svg class="tpl-hanger-wire" viewBox="0 0 122 46" focusable="false" aria-hidden="true">' +
      '<path class="tpl-hanger-hook" d="M61 16V9c0-4.4 5.6-6.2 8.4-2.8 2.3 2.8 1 6.4-2.2 7.2"/>' +
      '<path class="tpl-hanger-frame" d="M61 16 12 44h98z"/>' +
    "</svg>" +
  "</span>";

function cardMarkup(product, { esc, money, lang, position }) {
  const cover = productCover(product);
  const available = productAvailable(product);
  const soldOut = available <= 0;
  const media = cover
    ? '<img src="' + esc(cover) + '" alt="' + esc(product.name) + '" loading="' + (position < 3 ? "eager" : "lazy") + '" decoding="async">'
    : '<span class="tpl-card-fallback" aria-hidden="true">' + esc(String(product.name || "").trim().charAt(0)) + "</span>";
  return (
    '<article class="tpl-card' + (soldOut ? " is-sold-out" : "") + '" role="listitem">' +
      HANGER_MARKUP +
      '<button type="button" class="tpl-card-button" data-open-product="' + esc(product.id) + '"' + (soldOut ? "" : "") +
        ' aria-label="' + esc(text(lang, "openProduct") + ": " + product.name) + '">' +
        '<span class="tpl-card-media">' + media +
          '<span class="tpl-card-index" aria-hidden="true">' + String(position + 1).padStart(2, "0") + "</span>" +
        "</span>" +
        '<span class="tpl-card-body">' +
          '<span class="tpl-card-name">' + esc(product.name) + "</span>" +
          '<span class="tpl-card-foot"><span class="tpl-card-price">' + money(product.price) + "</span>" + stockLine(product, lang) + "</span>" +
        "</span>" +
      "</button>" +
    "</article>"
  );
}

function soundButtonMarkup(lang, className) {
  const on = soundOn();
  const label = on ? text(lang, "soundOn") : text(lang, "soundOff");
  return '<button type="button" class="tpl-sound' + (className ? " " + className : "") + '" data-sound-toggle aria-pressed="' + (on ? "true" : "false") + '" aria-label="' + label + '" title="' + label + '">' +
    '<span aria-hidden="true" class="tpl-sound-icon">' + (on ? "♪" : "✕") + "</span></button>";
}

export function clothingStoreMarkup({ store, products, lang, esc, money }) {
  const count = products.length;
  const list = products.map((product, position) => cardMarkup(product, { esc, money, lang, position })).join("");
  const trackHref = "/track";
  const heroImages = products.map(productCover).filter(Boolean).slice(0, 3);
  const heroArt = heroImages.length
    ? heroImages.map((url, index) => '<span class="tpl-hero-frame tpl-hero-frame-' + (index + 1) + '"><img src="' + esc(url) + '" alt="" aria-hidden="true" loading="eager" decoding="async"></span>').join("")
    : '<span class="tpl-hero-frame tpl-hero-frame-1"><span class="tpl-hero-fallback" aria-hidden="true">' + esc(String(store.name || "").trim().charAt(0)) + "</span></span>";
  return (
    /* The theme class stays immediately after store-shell: shell() in app.js reads
       that exact sequence to put the merchant's theme on <body>, and the bag and
       checkout sheets are rendered outside this element. */
    '<div class="store-shell theme-' + esc(store.theme_id || "classic-white") + ' tpl-clothing">' +
      '<header class="store-nav tpl-nav">' +
        '<a class="brand" href="/"><img class="brand-icon" src="/baynzo-mark.svg" alt="BAYNZO">BAYNZO<span>.</span></a>' +
        '<nav class="tpl-nav-links" aria-label="' + esc(text(lang, "collection")) + '">' +
          soundButtonMarkup(lang, "tpl-sound-nav") +
          '<a class="tpl-nav-link" href="' + trackHref + '">' + text(lang, "track") + "</a>" +
          '<button class="tpl-cart" id="cartOpen" type="button">' + text(lang, "cart") + ' · <b id="cartCount">0</b></button>' +
        "</nav>" +
      "</header>" +
      '<main class="store-wrap tpl-wrap">' +
        '<section class="tpl-hero">' +
          '<div class="tpl-hero-copy">' +
            '<div class="eyebrow">' + esc(text(lang, "brandLine")) + "</div>" +
            "<h1>" + esc(store.name) + "</h1>" +
            "<p>" + esc(store.description || text(lang, "collectionNote")) + "</p>" +
            '<div class="tpl-hero-meta"><span>' + text(lang, "trust") + "</span><span>" + text(lang, "pickup") + "</span></div>" +
            '<div class="tpl-hero-actions"><a class="tpl-cta" href="#tplRack">' + text(lang, "collection") + "</a></div>" +
          "</div>" +
          '<div class="tpl-hero-art' + (heroImages.length === 1 ? " is-single" : "") + '" aria-hidden="true">' + heroArt + "</div>" +
        "</section>" +
        '<section class="tpl-rack-section" id="tplRack" aria-labelledby="tplRackTitle">' +
          '<div class="tpl-rack-head">' +
            "<div><div class=\"eyebrow\">" + esc(text(lang, "details")) + "</div><h2 id=\"tplRackTitle\">" + esc(text(lang, "collection")) + "</h2></div>" +
            '<div class="tpl-rack-tools">' +
              '<input id="clothingSearch" type="search" placeholder="' + esc(text(lang, "search")) + '" aria-label="' + esc(text(lang, "search")) + '">' +
              '<select id="clothingSort" aria-label="' + esc(text(lang, "collection")) + '">' +
                '<option value="newest">' + text(lang, "sortNewest") + "</option>" +
                '<option value="price-asc">' + text(lang, "sortPriceUp") + "</option>" +
                '<option value="price-desc">' + text(lang, "sortPriceDown") + "</option>" +
              "</select>" +
              '<span class="tpl-rack-count" id="clothingCount">' + text(lang, "count", { n: num(count, lang) }) + "</span>" +
              '<div class="tpl-rack-nav">' +
                '<button type="button" class="tpl-rail-btn" data-rail="prev" aria-label="' + esc(text(lang, "previous")) + '">‹</button>' +
                '<button type="button" class="tpl-rail-btn" data-rail="next" aria-label="' + esc(text(lang, "next")) + '">›</button>' +
              "</div>" +
            "</div>" +
          "</div>" +
          '<div class="tpl-rack-frame">' +
            '<div class="tpl-rack-bar" aria-hidden="true"></div>' +
            '<div class="tpl-rail" id="clothingRail" role="list" tabindex="0" aria-describedby="clothingRailHint">' + (list || '<p class="tpl-empty">' + text(lang, "empty") + "</p>") + "</div>" +
          "</div>" +
          '<p class="tpl-rail-hint" id="clothingRailHint">' + text(lang, "railHint") + "</p>" +
          '<p class="tpl-empty" id="clothingEmpty" hidden>' + text(lang, "noMatch") + "</p>" +
        "</section>" +
        '<section class="tpl-story">' +
          '<span class="tpl-story-mark" aria-hidden="true">✳</span>' +
          '<p>' + esc(text(lang, "story")) + " · " + esc(store.name) + "</p>" +
        "</section>" +
      "</main>" +
      '<footer class="store-footer">' +
        "<span>" + esc(store.name) + "</span>" +
        '<nav class="store-footer-links"><a href="/terms">' + (lang === "ar" ? "الشروط" : "Terms") + '</a><a href="/privacy">' + (lang === "ar" ? "الخصوصية" : "Privacy") + '</a><a href="/contact">' + (lang === "ar" ? "تواصل معنا" : "Contact") + "</a></nav>" +
        '<a class="store-footer-credit" href="/" target="_blank" rel="noopener">اتعمل بـ BAYNZO</a>' +
      "</footer>" +
      '<div class="cart-dock" id="cartDock" hidden><div><b id="dockCount">0</b><span id="dockTotal"></span></div><button class="btn" id="checkoutOpen">' + text(lang, "continueOrder") + "</button></div>" +
    "</div>"
  );
}

function optionFieldsMarkup(product, { esc, lang }) {
  const options = Array.isArray(product.options) ? product.options : [];
  return options.map((option, index) => {
    const chips = (option.values || []).map((value, valueIndex) => {
      const inputId = "tplOpt" + index + "-" + valueIndex + "-" + String(product.id).replace(/[^A-Za-z0-9_-]/g, "");
      const disabled = !valueHasStock(product, index, value);
      return (
        '<span class="tpl-chip' + (disabled ? " is-disabled" : "") + '">' +
          '<input type="radio" id="' + esc(inputId) + '" name="tplOption' + index + '" value="' + esc(value) + '"' + (disabled ? " disabled" : "") + ">" +
          '<label for="' + esc(inputId) + '">' + esc(value) + (disabled ? '<small class="tpl-chip-out">' + esc(text(lang, "soldOut")) + "</small>" : "") + "</label>" +
        "</span>"
      );
    }).join("");
    return (
      '<fieldset class="tpl-option" data-option-index="' + index + '">' +
        '<legend id="tplLegend' + index + '">' + esc(option.name) + "</legend>" +
        '<div class="tpl-chips" role="radiogroup" aria-labelledby="tplLegend' + index + '">' + chips + "</div>" +
      "</fieldset>"
    );
  }).join("");
}

export function clothingProductMarkup(product, { esc, money, lang }) {
  const images = productImages(product);
  const main = images[0]
    ? '<img class="tpl-sheet-main" id="tplSheetMain" src="' + esc(images[0]) + '" alt="' + esc(product.name) + '" decoding="async">'
    : '<span class="tpl-sheet-fallback" aria-hidden="true">' + esc(String(product.name || "").trim().charAt(0)) + "</span>";
  const thumbs = images.length > 1
    ? '<div class="tpl-sheet-thumbs" role="group" aria-label="' + esc(lang === "ar" ? "صور المنتج" : "Product images") + '">' +
      images.map((url, index) => '<button type="button" class="tpl-thumb' + (index === 0 ? " is-active" : "") + '" data-thumb="' + esc(url) + '" aria-pressed="' + (index === 0 ? "true" : "false") + '" aria-label="' + esc((lang === "ar" ? "صورة " : "Image ") + (index + 1)) + '"><img src="' + esc(url) + '" alt="" loading="lazy"></button>').join("") +
      "</div>"
    : "";
  const hasOptions = Array.isArray(product.options) && product.options.length > 0;
  return (
    '<div class="tpl-sheet-grid">' +
      '<div class="tpl-sheet-media"><div class="tpl-sheet-stage">' + main + "</div>" + thumbs + "</div>" +
      '<div class="tpl-sheet-info">' +
        '<div class="eyebrow">' + esc(text(lang, "product")) + "</div>" +
        '<h2 id="tplSheetTitle">' + esc(product.name) + "</h2>" +
        '<p class="tpl-sheet-price" id="tplSheetPrice">' + money(product.price) + "</p>" +
        '<p class="tpl-sheet-stock" id="tplSheetStock" aria-live="polite">' + (hasOptions ? text(lang, "chooseOptions") : (productAvailable(product) > 0 ? text(lang, "availableCount", { n: num(productAvailable(product), lang) }) : text(lang, "soldOut"))) + "</p>" +
        (product.description ? '<p class="tpl-sheet-desc">' + esc(product.description) + "</p>" : "") +
        optionFieldsMarkup(product, { esc, lang }) +
        '<div class="tpl-buy">' +
          '<div class="tpl-qty" role="group" aria-label="' + esc(text(lang, "quantity")) + '">' +
            '<button type="button" data-qty="-1" aria-label="' + esc(lang === "ar" ? "أقل" : "Fewer") + '">−</button>' +
            '<span class="tpl-qty-value" id="tplQtyValue" aria-live="polite">1</span>' +
            '<button type="button" data-qty="1" aria-label="' + esc(lang === "ar" ? "أكثر" : "More") + '">+</button>' +
          "</div>" +
          '<button type="button" class="tpl-add" id="tplAddToBag">' + text(lang, "addToBag") + "</button>" +
        "</div>" +
        '<p class="tpl-sheet-msg" id="tplSheetMsg" role="status" aria-live="polite"></p>' +
        '<div class="product-reviews" id="tplSheetReviews"></div>' +
      "</div>" +
    "</div>"
  );
}


/* The same feedback as the grid: the piece flies to the bag, the button takes a
   tick, and the header count is the cart's own number. Motion only; reduced motion
   keeps the tick and the count. */
function flyToBag(source, button) {
  try {
    const target = document.querySelector("#cartOpen") || document.querySelector("#cartCount");
    if (!source || !target) return;
    if (typeof window === "undefined" || !window.matchMedia || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const from = source.getBoundingClientRect(), to = target.getBoundingClientRect();
    if (!from.width || !from.height) return;
    const size = Math.min(72, from.width, from.height);
    const chip = document.createElement("div");
    chip.className = "add-fly";
    chip.style.left = from.left + "px"; chip.style.top = from.top + "px";
    chip.style.width = size + "px"; chip.style.height = size + "px";
    const img = source.querySelector && source.querySelector("img");
    if (img && img.src) chip.style.backgroundImage = 'url("' + img.src.replace(/"/g, "%22") + '")';
    else chip.style.background = "linear-gradient(135deg,#e7c779,#b88731)";
    document.body.appendChild(chip);
    const dx = to.left + to.width / 2 - (from.left + size / 2);
    const dy = to.top + to.height / 2 - (from.top + size / 2);
    const anim = chip.animate([{ transform: "translate(0,0) scale(1)", opacity: 1 }, { transform: "translate(" + dx + "px," + dy + "px) scale(.26)", opacity: .2 }], { duration: 520, easing: "cubic-bezier(.4,0,.6,1)" });
    anim.onfinish = () => chip.remove();
    setTimeout(() => chip.remove(), 900);
  } catch { /* feedback is optional */ }
}

function markAdded(button) {
  if (!button) return;
  if (!button.dataset.addedLabel) button.dataset.addedLabel = button.textContent;
  button.classList.add("is-added");
  button.textContent = "✓ " + (document.documentElement.lang === "en" ? "Added to bag" : "اتضافت للسلة");
  clearTimeout(button._addedTimer);
  button._addedTimer = setTimeout(() => { button.classList.remove("is-added"); button.textContent = button.dataset.addedLabel || button.textContent; }, 1500);
}

/* ---------- wiring ---------- */

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

function reduceMotion() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function mountClothingStore(options) {
  const { root, store, products, lang, esc, money, filterProducts, addToCart, mountReviews } = options;
  const rail = root.querySelector("#clothingRail");
  const countLabel = root.querySelector("#clothingCount");
  const search = root.querySelector("#clothingSearch");
  const sort = root.querySelector("#clothingSort");
  const emptyNote = root.querySelector("#clothingEmpty");
  const list = Array.isArray(products) ? products : [];
  let sheet = null;
  let sheetProduct = null;
  let sheetTrigger = null;
  let restoreFocus = null;
  let rack = null;
  let liftTimer = 0;

  const paints = () => document.querySelectorAll("[data-sound-toggle]");

  function paintSound() {
    const on = soundOn();
    const label = on ? text(lang, "soundOn") : text(lang, "soundOff");
    paints().forEach(button => {
      button.setAttribute("aria-pressed", on ? "true" : "false");
      button.setAttribute("aria-label", label);
      button.setAttribute("title", label);
      const icon = button.querySelector(".tpl-sound-icon");
      if (icon) icon.textContent = on ? "♪" : "✕";
    });
  }

  function visible() {
    if (typeof filterProducts !== "function") return list;
    return filterProducts(list, { term: String(search?.value || ""), sort: String(sort?.value || "newest") });
  }

  function paintRail() {
    if (!rail) return;
    const rows = visible();
    rail.innerHTML = rows.map((product, position) => cardMarkup(product, { esc, money, lang, position })).join("");
    if (countLabel) countLabel.textContent = rows.length === list.length ? text(lang, "count", { n: num(rows.length, lang) }) : text(lang, "countOf", { n: num(rows.length, lang), total: num(list.length, lang) });
    if (emptyNote) emptyNote.hidden = !list.length || rows.length > 0;
  }

  function railStep() {
    const card = rail?.querySelector(".tpl-card");
    return card ? Math.round(card.getBoundingClientRect().width + 16) : 280;
  }

  /* scrollBy's `left` is physical: positive moves the viewport right in both
     directions. "Next" means forward in reading order, so it is leftwards on an
     RTL page. */
  function scrollRail(direction) {
    if (!rail) return;
    const rtl = getComputedStyle(rail).direction === "rtl";
    const step = railStep();
    const sign = direction === "next" ? (rtl ? -1 : 1) : (rtl ? 1 : -1);
    rail.scrollBy({ left: sign * step, behavior: reduceMotion() ? "auto" : "smooth" });
  }

  function focusables(scope) {
    return Array.from(scope.querySelectorAll(FOCUSABLE)).filter(node => node.offsetWidth || node.offsetHeight || node === document.activeElement);
  }

  function closeSheet() {
    /* Whatever was lifted on its way to the page goes back on the bar, whether
       the page closes or the shopper moved on to another piece. */
    if (rack) rack.settle();
    if (!sheet) return;
    const back = sheet;
    sheet = null;
    sheetProduct = null;
    document.documentElement.classList.remove("tpl-locked");
    back.classList.add("is-closing");
    const finish = () => {
      back.remove();
      const target = restoreFocus && document.contains(restoreFocus) ? restoreFocus : null;
      restoreFocus = null;
      if (target) target.focus();
    };
    if (reduceMotion()) finish();
    else window.setTimeout(finish, 180);
  }

  function refresh() {
    if (!sheet || !sheetProduct) return;
    const product = sheetProduct;
    const hasOptions = Array.isArray(product.options) && product.options.length > 0;
    const picks = Array.from(sheet.querySelectorAll(".tpl-option")).map(fieldset => {
      const chosen = fieldset.querySelector("input:checked");
      return chosen ? chosen.value : "";
    });
    const variant = hasOptions ? variantFor(product, picks) : null;
    const priceLabel = sheet.querySelector("#tplSheetPrice");
    const stockLabel = sheet.querySelector("#tplSheetStock");
    const addButton = sheet.querySelector("#tplAddToBag");
    const qtyValue = sheet.querySelector("#tplQtyValue");
    const available = hasOptions ? Number(variant?.stock || 0) : productAvailable(product);
    if (hasOptions && picks.some(value => !value)) {
      priceLabel.textContent = money(product.price);
      stockLabel.textContent = text(lang, "chooseOptions");
      stockLabel.classList.remove("is-out");
      addButton.disabled = true;
      qtyValue.textContent = num(1, lang);
      return;
    }
    priceLabel.textContent = money(variantPrice(product, variant));
    if (available <= 0) {
      stockLabel.textContent = hasOptions ? text(lang, "optionSoldOut") : text(lang, "soldOut");
      stockLabel.classList.add("is-out");
      addButton.disabled = true;
      qtyValue.textContent = num(0, lang);
      return;
    }
    stockLabel.classList.remove("is-out");
    stockLabel.textContent = text(lang, "availableCount", { n: num(available, lang) });
    addButton.disabled = false;
    if (toNumber(qtyValue.textContent) > available) qtyValue.textContent = num(available, lang);
    if (toNumber(qtyValue.textContent) < 1) qtyValue.textContent = num(1, lang);
  }

  /* Lifting the piece off the bar is what makes the rack read as a rack: the
     garment rises and grows a little, and only then does its page open. The wait
     is the animation; with reduced motion there is no wait and no lift. */
  function openProduct(productId, trigger) {
    const product = list.find(item => String(item.id) === String(productId));
    if (!product) return false;
    if (liftTimer) return true;
    closeSheet();
    const card = trigger && typeof trigger.closest === "function" ? trigger.closest(".tpl-card") : null;
    if (card && rack && !reduceMotion()) {
      rack.lift(card);
      liftTimer = window.setTimeout(() => {
        liftTimer = 0;
        presentProduct(product, trigger);
      }, 170);
      return true;
    }
    presentProduct(product, trigger);
    return true;
  }

  function presentProduct(product, trigger) {
    restoreFocus = trigger || null;
    const fromCard = trigger?.querySelector?.(".tpl-card-media img") || trigger;
    const fromRect = fromCard && fromCard.getBoundingClientRect ? fromCard.getBoundingClientRect() : null;
    const back = document.createElement("div");
    back.className = "tpl-sheet-back";
    back.innerHTML =
      '<section class="tpl-sheet" role="dialog" aria-modal="true" aria-labelledby="tplSheetTitle" tabindex="-1">' +
        '<div class="tpl-sheet-top">' +
          '<div class="eyebrow">' + esc(text(lang, "details")) + "</div>" +
          '<div class="tpl-sheet-actions">' + soundButtonMarkup(lang, "tpl-sound-sheet") +
            '<button type="button" class="tpl-sheet-close" data-sheet-close aria-label="' + esc(text(lang, "close")) + '">×</button>' +
          "</div>" +
        "</div>" +
        clothingProductMarkup(product, { esc, money, lang }) +
      "</section>";
    document.body.append(back);
    document.documentElement.classList.add("tpl-locked");
    sheet = back;
    sheetProduct = product;
    sheetTrigger = trigger || null;
    paintSound();

    const panel = back.querySelector(".tpl-sheet");
    const stage = back.querySelector(".tpl-sheet-stage img");
    if (fromRect && stage && !reduceMotion()) {
      const toRect = stage.getBoundingClientRect();
      if (toRect.width && toRect.height && fromRect.width && fromRect.height) {
        const scale = Math.min(1, Math.max(0.35, fromRect.width / toRect.width));
        const dx = (fromRect.left + fromRect.width / 2) - (toRect.left + toRect.width / 2);
        const dy = (fromRect.top + fromRect.height / 2) - (toRect.top + toRect.height / 2);
        stage.style.transition = "none";
        stage.style.transformOrigin = "center center";
        stage.style.transform = "translate(" + dx + "px," + dy + "px) scale(" + scale + ")";
        stage.style.opacity = "0.6";
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            stage.style.transition = "transform .42s cubic-bezier(.22,.61,.36,1), opacity .32s ease-out";
            stage.style.transform = "translate(0,0) scale(1)";
            stage.style.opacity = "1";
          });
        });
        const clear = () => { stage.style.transition = ""; stage.style.transform = ""; stage.style.opacity = ""; stage.style.transformOrigin = ""; stage.removeEventListener("transitionend", clear); };
        stage.addEventListener("transitionend", clear);
      }
    }

    back.addEventListener("click", event => { if (event.target === back) closeSheet(); });
    back.querySelectorAll("[data-sheet-close]").forEach(button => { button.onclick = closeSheet; });
    back.querySelectorAll("[data-thumb]").forEach(button => {
      button.onclick = () => {
        const main = back.querySelector("#tplSheetMain");
        if (main) main.src = button.dataset.thumb;
        back.querySelectorAll("[data-thumb]").forEach(other => {
          const active = other === button;
          other.classList.toggle("is-active", active);
          other.setAttribute("aria-pressed", active ? "true" : "false");
        });
      };
    });
    back.querySelectorAll("[data-sound-toggle]").forEach(button => {
      button.onclick = () => { setSoundOn(!soundOn()); paintSound(); };
    });
    back.querySelectorAll(".tpl-option input[type=radio]").forEach(input => { input.onchange = refresh; });

    const qtyValue = back.querySelector("#tplQtyValue");
    back.querySelectorAll("[data-qty]").forEach(button => {
      button.onclick = () => {
        const hasOptions = Array.isArray(product.options) && product.options.length > 0;
        const picks = Array.from(back.querySelectorAll(".tpl-option")).map(fieldset => fieldset.querySelector("input:checked")?.value || "");
        const variant = hasOptions ? variantFor(product, picks) : null;
        const ceiling = hasOptions ? Number(variant?.stock || 0) : productAvailable(product);
        const next = Math.max(1, Math.min(ceiling || 1, toNumber(qtyValue.textContent) + Number(button.dataset.qty)));
        qtyValue.textContent = num(next, lang);
      };
    });

    const addButton = back.querySelector("#tplAddToBag");
    const message = back.querySelector("#tplSheetMsg");
    addButton.onclick = () => {
      const hasOptions = Array.isArray(product.options) && product.options.length > 0;
      const picks = Array.from(back.querySelectorAll(".tpl-option")).map(fieldset => fieldset.querySelector("input:checked")?.value || "");
      const variant = hasOptions ? variantFor(product, picks) : null;
      if (hasOptions && !variant) { message.className = "tpl-sheet-msg is-error"; message.textContent = text(lang, "chooseOptions"); return; }
      const quantity = Math.max(1, toNumber(qtyValue.textContent));
      const result = addToCart(product, variant, quantity);
      if (!result || result.ok === false) {
        message.className = "tpl-sheet-msg is-error";
        message.textContent = result?.error || text(lang, "soldOut");
        return;
      }
      playAddToBagSound();
      flyToBag(back.querySelector(".tpl-sheet-main") || back.querySelector(".tpl-sheet-media img"), addButton);
      markAdded(addButton);
      message.className = "tpl-sheet-msg is-ok";
      message.innerHTML = text(lang, "added") + ' <button type="button" class="tpl-link" id="tplGoBag">' + text(lang, "viewBag") + "</button>";
      const goBag = message.querySelector("#tplGoBag");
      if (goBag) goBag.onclick = () => { closeSheet(); options.openCart(); };
    };

    back.addEventListener("keydown", event => {
      if (event.key === "Escape") { event.preventDefault(); closeSheet(); return; }
      if (event.key !== "Tab") return;
      const nodes = focusables(panel);
      if (!nodes.length) return;
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    });

    refresh();
    if (typeof mountReviews === "function") {
      const host = back.querySelector("#tplSheetReviews");
      if (host) mountReviews(host, product);
    }
    panel.focus({ preventScroll: true });
    return true;
  }

  /* Rail wiring: one delegated click for the cards, the two buttons, the search
     and sort controls, and the arrow keys on the rail itself. */
  if (rail) {
    rail.addEventListener("click", event => {
      const button = event.target.closest("[data-open-product]");
      if (!button) return;
      /* A drag that ends over a garment is not a tap on it. */
      if (rack && rack.wasDragged()) { event.preventDefault(); return; }
      openProduct(button.dataset.openProduct, button);
    });
    /* Arrow keys move the stand and the focus together, so a keyboard lands on
       the next garment rather than scrolling past it. */
    const stepFocus = direction => {
      scrollRail(direction);
      const current = document.activeElement && typeof document.activeElement.closest === "function"
        ? document.activeElement.closest(".tpl-card")
        : null;
      if (!current) return;
      const rows = Array.prototype.slice.call(rail.querySelectorAll(".tpl-card"));
      const next = rows[rows.indexOf(current) + (direction === "next" ? 1 : -1)];
      const button = next && next.querySelector("[data-open-product]");
      if (button) button.focus({ preventScroll: true });
    };
    rail.addEventListener("keydown", event => {
      if (event.key === "ArrowRight") { event.preventDefault(); stepFocus(getComputedStyle(rail).direction === "rtl" ? "prev" : "next"); }
      else if (event.key === "ArrowLeft") { event.preventDefault(); stepFocus(getComputedStyle(rail).direction === "rtl" ? "next" : "prev"); }
      else if (event.key === "Home") { event.preventDefault(); rail.scrollTo({ left: 0, behavior: reduceMotion() ? "auto" : "smooth" }); }
      else if (event.key === "End") { event.preventDefault(); rail.scrollTo({ left: rail.scrollWidth, behavior: reduceMotion() ? "auto" : "smooth" }); }
    });
    rack = mountClothingRack(rail, { reduceMotion });
  }
  root.querySelectorAll("[data-rail]").forEach(button => { button.onclick = () => scrollRail(button.dataset.rail); });
  if (search) search.oninput = paintRail;
  if (sort) sort.onchange = paintRail;
  root.querySelectorAll("[data-sound-toggle]").forEach(button => {
    button.onclick = () => { setSoundOn(!soundOn()); paintSound(); };
  });
  paintSound();

  return {
    openProduct: productId => openProduct(productId, null),
    closeProduct: closeSheet,
    rail: () => rail,
    rack: () => rack,
    productCount: () => visible().length
  };
}
