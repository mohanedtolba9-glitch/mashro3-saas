/* Product options and their combinations.

   One place owns the three things every caller has to agree on:

   - what a combination is called (its values in option order, joined with "|"
     for storage and " / " for people);
   - how a merchant's option payload is validated and written, keeping the stock
     of every combination whose values did not change;
   - how a product's options and variants are loaded for the storefront, the
     dashboard and the order handler.

   A product with no options has no rows here and behaves exactly as before.
*/
import { clean, id } from "./_lib.js";

export const MAX_OPTIONS = 3;
export const MAX_VALUES = 20;
export const MAX_PRICE_DELTA = 100000;

export function combinationKey(values) {
  return (Array.isArray(values) ? values : []).map(value => String(value ?? "").trim()).join("|");
}

export function combinationLabel(values) {
  return (Array.isArray(values) ? values : []).map(value => String(value ?? "").trim()).filter(Boolean).join(" / ");
}

/* Read the merchant's option types, dropping anything unusable rather than
   failing the whole save on one blank row. */
export function normalizeOptions(raw) {
  const options = [];
  for (const entry of Array.isArray(raw) ? raw.slice(0, MAX_OPTIONS) : []) {
    const name = clean(entry?.name, 40);
    const values = [];
    for (const value of Array.isArray(entry?.values) ? entry.values : []) {
      const text = clean(value, 40);
      if (text && !values.includes(text)) values.push(text);
      if (values.length >= MAX_VALUES) break;
    }
    if (!name || !values.length) continue;
    if (options.some(option => option.name === name)) continue;
    options.push({ name, values });
  }
  return options;
}

/* Every combination the options imply, in a stable order. */
export function combinationsOf(options) {
  let rows = [[]];
  for (const option of options) rows = rows.flatMap(row => option.values.map(value => [...row, value]));
  return rows;
}

/* Match the submitted variants to the combinations the options imply. A
   combination the merchant did not send is created with no stock rather than
   left out: the storefront must be able to say "غير متوفر" for it. */
export function normalizeVariants(raw, options, price) {
  const byKey = new Map();
  for (const entry of Array.isArray(raw) ? raw : []) {
    const values = Array.isArray(entry?.values) ? entry.values.map(value => clean(value, 40)) : [];
    const key = combinationKey(values);
    if (!key) continue;
    const stock = Number(entry?.stock);
    const delta = entry?.price_delta === undefined || entry?.price_delta === null || entry?.price_delta === "" ? 0 : Number(entry?.price_delta);
    byKey.set(key, {
      values,
      stock: Number.isSafeInteger(stock) && stock >= 0 ? Math.min(stock, 1000000) : 0,
      price_delta: Number.isSafeInteger(delta) && Math.abs(delta) <= MAX_PRICE_DELTA ? delta : 0,
    });
  }
  return combinationsOf(options).map(values => {
    const key = combinationKey(values);
    const submitted = byKey.get(key) || { values, stock: 0, price_delta: 0 };
    const base = Number(price) || 0;
    const delta = submitted.price_delta;
    return {
      combination: key,
      label: combinationLabel(values),
      values,
      stock: submitted.stock,
      // A combination may cost more or less, never less than nothing.
      price_delta: base + delta < 0 ? -base : delta,
    };
  });
}

/* One transaction, one product.

   The save used to run in three separate writes - the option rows, then the
   combination rows, then the product's own stock - with a read in the middle.
   That left two ways for a merchant to see «حدث خطأ غير متوقع» on a save that
   worked a moment later:

   - the read-then-insert on product_variants was not atomic. Two saves in
     flight at once (a second tab, or a retry after the browser gave up on a
     slow request - the client stops waiting after 20s, the worker does not)
     both saw no row for a combination, both inserted it, and the second one hit
     UNIQUE(product_id, combination) and died as an unhandled 500;
   - a failure in any of the three writes left the product half-saved.

   Now every statement for one save is in a single batch, which D1 runs as one
   transaction, and a combination is written with an upsert, so a save no longer
   depends on what it read first. A transient failure rolls the whole save back
   and the merchant's retry starts from the same place.

   Variants are keyed by combination, so a merchant who fixes a typo in one
   value keeps the stock of every other combination. Combinations that are no
   longer offered are deactivated, not deleted: an old order still points at
   them. */

/* A transient D1 failure - a locked database, a dropped connection - can fail
   one attempt and not the next. The batch is a single transaction and every
   statement in it is idempotent (deletes, then upserts), so one retry cannot
   apply anything twice. Anything else is a real error and is raised. */
const TRANSIENT_DB_ERROR = /database is locked|SQLITE_BUSY|SQLITE_IOERR|network connection lost|connection (reset|closed)|timed? ?out/i;

export async function runWriteBatch(env, statements) {
  try {
    return await env.DB.batch(statements);
  } catch (error) {
    if (!TRANSIENT_DB_ERROR.test(String(error?.message || error))) throw error;
    return env.DB.batch(statements);
  }
}

/* Every statement one save needs, except the product row itself.
   `options` undefined means "this request says nothing about options", and then
   nothing about the combinations is touched: a stock fix or a price change from
   another screen must not wipe them. */
function optionStatements(env, { storeId, productId, price, options, variants }) {
  if (options === undefined) return { statements: [], rows: null };
  const rows = options.length ? normalizeVariants(variants, options, price) : [];
  const statements = [
    env.DB.prepare("DELETE FROM product_option_values WHERE product_id=?").bind(productId),
    env.DB.prepare("DELETE FROM product_options WHERE product_id=?").bind(productId),
  ];
  for (const [position, option] of options.entries()) {
    const optionId = id();
    statements.push(env.DB.prepare("INSERT INTO product_options(id,product_id,store_id,name,position) VALUES(?,?,?,?,?)").bind(optionId, productId, storeId, option.name, position));
    option.values.forEach((value, index) => {
      statements.push(env.DB.prepare("INSERT INTO product_option_values(id,option_id,product_id,store_id,value,position) VALUES(?,?,?,?,?,?)").bind(id(), optionId, productId, storeId, value, index));
    });
  }
  if (!rows.length) {
    // No options left: every combination the product used to have is retired.
    statements.push(env.DB.prepare("UPDATE product_variants SET active=0,updated_at=CURRENT_TIMESTAMP WHERE product_id=? AND active=1").bind(productId));
    return { statements, rows };
  }
  for (const row of rows) {
    statements.push(env.DB.prepare(
      "INSERT INTO product_variants(id,product_id,store_id,combination,label,stock,price_delta,active) VALUES(?,?,?,?,?,?,?,1) " +
      "ON CONFLICT(product_id,combination) DO UPDATE SET label=excluded.label,stock=excluded.stock,price_delta=excluded.price_delta,active=1,updated_at=CURRENT_TIMESTAMP"
    ).bind(id(), productId, storeId, row.combination, row.label, row.stock, row.price_delta));
  }
  const kept = rows.map(row => row.combination);
  statements.push(env.DB.prepare(
    "UPDATE product_variants SET active=0,updated_at=CURRENT_TIMESTAMP WHERE product_id=? AND active=1 AND combination NOT IN (" + kept.map(() => "?").join(",") + ")"
  ).bind(productId, ...kept));
  // A product's own stock is the sum of what can actually be sold.
  statements.push(env.DB.prepare("UPDATE products SET stock=? WHERE id=? AND store_id=?").bind(rows.reduce((sum, row) => sum + row.stock, 0), productId, storeId));
  return { statements, rows };
}

/* Write the options and their combinations for one product. */
export async function saveProductOptions(env, args) {
  const { statements, rows } = optionStatements(env, args);
  if (statements.length) await runWriteBatch(env, statements);
  return rows || [];
}

/* Write one product and its options in one transaction, so a save either lands
   whole or not at all. `product.created` picks an insert over an update; the
   caller reads productChanges to tell "saved" from "no such product". */
export async function saveProduct(env, { storeId, productId, product, options, variants }) {
  const { statements, rows } = optionStatements(env, { storeId, productId, price: product.price, options, variants });
  /* The low-stock line follows the same rule as the options: written only when the
     request mentions it, so a stock fix from another screen cannot wipe a line the
     merchant set. A new product always carries it, NULL included. */
  const threshold = product.low_stock_threshold;
  const write = product.created
    ? env.DB.prepare("INSERT INTO products(id,store_id,name,description,price,stock,image_url,low_stock_threshold) VALUES(?,?,?,?,?,?,?,?)").bind(productId, storeId, product.name, product.description, product.price, product.stock, product.image_url, threshold === undefined ? null : threshold)
    : (threshold === undefined
      ? env.DB.prepare("UPDATE products SET name=?,description=?,price=?,stock=?,image_url=? WHERE id=? AND store_id=?").bind(product.name, product.description, product.price, product.stock, product.image_url, productId, storeId)
      : env.DB.prepare("UPDATE products SET name=?,description=?,price=?,stock=?,image_url=?,low_stock_threshold=? WHERE id=? AND store_id=?").bind(product.name, product.description, product.price, product.stock, product.image_url, threshold, productId, storeId));
  const results = await runWriteBatch(env, [write, ...statements]);
  return { variants: rows, productChanges: Number(results?.[0]?.meta?.changes || 0) };
}

/* Load the options and variants of many products at once, grouped by product. */
export async function loadProductOptions(env, productIds) {
  const ids = (Array.isArray(productIds) ? productIds : []).filter(Boolean);
  const empty = new Map();
  if (!ids.length) return empty;
  const placeholders = ids.map(() => "?").join(",");
  const [options, values, variants] = await Promise.all([
    env.DB.prepare("SELECT id,product_id,name,position FROM product_options WHERE product_id IN (" + placeholders + ") ORDER BY position ASC").bind(...ids).all(),
    env.DB.prepare("SELECT option_id,product_id,value,position FROM product_option_values WHERE product_id IN (" + placeholders + ") ORDER BY position ASC").bind(...ids).all(),
    env.DB.prepare("SELECT id,product_id,combination,label,stock,price_delta,active FROM product_variants WHERE product_id IN (" + placeholders + ") ORDER BY rowid ASC").bind(...ids).all(),
  ]);
  const byProduct = new Map(ids.map(productId => [productId, { options: [], variants: [] }]));
  for (const row of options.results || []) {
    const entry = byProduct.get(row.product_id);
    if (entry) entry.options.push({ id: row.id, name: row.name, values: [] });
  }
  for (const row of values.results || []) {
    const entry = byProduct.get(row.product_id);
    const option = entry?.options.find(item => item.id === row.option_id);
    if (option) option.values.push(row.value);
  }
  for (const row of variants.results || []) {
    const entry = byProduct.get(row.product_id);
    if (!entry) continue;
    entry.variants.push({
      id: row.id,
      combination: String(row.combination || "").split("|"),
      label: row.label,
      stock: Number(row.stock || 0),
      price_delta: Number(row.price_delta || 0),
      active: Number(row.active || 0) === 1,
    });
  }
  return byProduct;
}
