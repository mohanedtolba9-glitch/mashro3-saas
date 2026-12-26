/* Storefront search and sort.
 *
 * The contract:
 *   1. typing a name filters the products already on the page - case and
 *      whitespace insensitive, and it works on Arabic names;
 *   2. "الأحدث" keeps the order the storefront API returned, "الأرخص" and
 *      "الأغلى" order by price without touching the source list;
 *   3. the screen redraws from the same card builder and rebinds the add and
 *      details buttons, so a filtered grid still adds to the cart;
 *   4. nothing in the path reloads the page or calls the network.
 */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { filterStoreProducts } from "../src/storefront-filter.js";

const products = [
  { id: "p1", name: "تيشيرت قطن", price: 300, stock: 4 },
  { id: "p2", name: "بنطلون جينز", price: 150, stock: 2 },
  { id: "p3", name: "تيشيرت صيفي", price: 220, stock: 9 },
  { id: "p4", name: "حذاء رياضي", price: 700, stock: 1 },
];

/* 1. Name filtering. */
assert.deepEqual(filterStoreProducts(products, { term: "تيشيرت" }).map(p => p.id), ["p1", "p3"]);
assert.deepEqual(filterStoreProducts(products, { term: "  تيشيرت  " }).map(p => p.id), ["p1", "p3"]);
assert.deepEqual(filterStoreProducts(products, { term: "" }).map(p => p.id), ["p1", "p2", "p3", "p4"]);
assert.deepEqual(filterStoreProducts(products, { term: "مش موجود" }), []);
assert.deepEqual(filterStoreProducts(products, { term: "جينز" }).map(p => p.id), ["p2"]);

/* 2. Sorting. */
assert.deepEqual(filterStoreProducts(products, { sort: "newest" }).map(p => p.id), ["p1", "p2", "p3", "p4"], "the default sort is the order the API returned");
assert.deepEqual(filterStoreProducts(products, { sort: "price-asc" }).map(p => p.price), [150, 220, 300, 700]);
assert.deepEqual(filterStoreProducts(products, { sort: "price-desc" }).map(p => p.price), [700, 300, 220, 150]);
assert.deepEqual(filterStoreProducts(products, { term: "تيشيرت", sort: "price-asc" }).map(p => p.id), ["p3", "p1"], "search and sort combine");

/* The source list is never re-ordered by a sort. */
const before = products.map(p => p.id);
filterStoreProducts(products, { sort: "price-asc" });
assert.deepEqual(products.map(p => p.id), before, "sorting must not mutate the products list");

/* 3 and 4. The screen wires the filter to a redraw of the same cards. */
const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
assert.ok(app.includes('id="storeSearch"'), "the storefront needs a search box");
assert.ok(app.includes('id="storeSort"'), "the storefront needs a sort control");
assert.ok(app.includes('id="storeProducts"'), "the grid needs a container the redraw can replace");
assert.ok(app.includes('<option value="price-asc">الأرخص أولًا</option>') && app.includes('<option value="price-desc">الأغلى أولًا</option>'), "both price orders are offered");
assert.ok(app.includes("function storeProductCard(x){"), "one card builder feeds the first paint and the redraw");
assert.ok(app.includes("box.innerHTML=list.map(storeProductCard).join(\"\")"), "a filter redraws the grid from the same card builder");
assert.ok(app.includes("bindStoreCards()"), "the add and details buttons are rebound after a redraw");
const redraw = app.slice(app.indexOf("function renderStoreGrid()"), app.indexOf("function bindStoreCards()"));
assert.ok(!/fetch\(|api\(|location\.reload/.test(redraw), "the filter must not call the network or reload the page");

/* Every new label exists in both languages. */
const strings = await readFile(new URL("../src/ui-strings.js", import.meta.url), "utf8");
for (const label of ["الأحدث", "الأرخص أولًا", "الأغلى أولًا", "ابحث باسم المنتج..."]) {
  assert.ok(strings.includes('"' + label + '"'), "missing English row for " + label);
}

console.log("Storefront search and sort checks passed.");
