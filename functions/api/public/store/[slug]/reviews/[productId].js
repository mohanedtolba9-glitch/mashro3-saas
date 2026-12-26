/* Product reviews as a customer sees them, and the one write a customer may make.
 *
 * A review is only accepted from someone who bought the product. The proof is the
 * order number the storefront showed after checkout plus the phone that order was
 * placed with: both are matched against the stored order, and the product must be
 * one of that order's lines. Nothing the browser says about who it is gets
 * trusted beyond that pair, and the order is looked up inside this store only.
 *
 * A customer keeps one review per product. Submitting again edits the row they
 * already own instead of adding a second one; a review the merchant hid stays
 * hidden through an edit, because hiding is the merchant's decision and an edit
 * must not be a way around it.
 */
import { json, fail, body, clean, getPublicStore, planRefused } from "../../../../_lib.js";
import { storeAllows } from "../../../../_plan-catalog.js";

const MAX_COMMENT = 600;
const digits = (value) => String(value ?? "").replace(/\D/g, "");

/* The phone is the customer's identity here, so only its hash is stored: the
   table must never carry a phone number a storefront could leak. The prefix keeps
   these digests apart from every other hash this platform writes. */
async function phoneHash(phone) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("BAYNZO_REVIEW_V1:" + phone));
  return [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/* A first name is all a storefront shows. */
function firstName(value) {
  const name = clean(value, 100).replace(/\s+/g, " ");
  return name.split(" ")[0] || "";
}

function normaliseComment(value) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

async function summary(env, productId) {
  const row = await env.DB.prepare(
    "SELECT COUNT(*) total, SUM(rating) sum_rating FROM product_reviews WHERE product_id=? AND status='visible'",
  )
    .bind(productId)
    .first();
  const total = Number(row?.total || 0);
  const average = total ? Math.round((Number(row.sum_rating || 0) / total) * 10) / 10 : 0;
  return { count: total, average };
}

export async function onRequestGet({ env, params }) {
  const store = await getPublicStore(env, params.slug);
  if (!store) return fail("Store not found", 404);
  const product = await env.DB.prepare("SELECT id,name FROM products WHERE id=? AND store_id=? AND active=1")
    .bind(params.productId, store.id)
    .first();
  if (!product) return fail("Product not found", 404);
  const rows = await env.DB.prepare(
    "SELECT id,reviewer_name,rating,comment,created_at FROM product_reviews WHERE product_id=? AND status='visible' ORDER BY created_at DESC, rowid DESC LIMIT 50",
  )
    .bind(product.id)
    .all();
  const reviews = (rows.results || []).map((row) => ({
    id: row.id,
    name: firstName(row.reviewer_name),
    rating: Number(row.rating),
    comment: row.comment || "",
    created_at: row.created_at,
  }));
  return json({ product_id: product.id, ...(await summary(env, product.id)), reviews });
}

export async function onRequestPost({ request, env, params }) {
  const store = await getPublicStore(env, params.slug);
  if (!store) return fail("المتجر غير متاح", 404);
  /* Reviews are a نمو capability: a store whose plan does not include them does
     not collect them, and the refusal comes from the store's plan rather than
     from a hidden form. */
  if (!storeAllows(store, "product-reviews")) return planRefused(store, "product-reviews", "تقييمات المنتج متاحة من باقة نمو.");
  const product = await env.DB.prepare("SELECT id,name FROM products WHERE id=? AND store_id=? AND active=1")
    .bind(params.productId, store.id)
    .first();
  if (!product) return fail("المنتج غير متاح", 404);

  const data = await body(request);
  if (!data) return fail("بيانات التقييم غير صحيحة");

  /* Rating and comment are validated here, not in the browser: a request can be
     sent by anything, and a rating outside 1..5 or a wall of text must never
     reach the table. */
  const rating = Number(data.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return fail("اختار تقييم من 1 إلى 5 نجوم");
  const comment = normaliseComment(data.comment);
  if (comment.length > MAX_COMMENT) return fail("التعليق طويل جدًا. الحد " + MAX_COMMENT + " حرفًا");
  if (comment.length === 1) return fail("التعليق قصير جدًا");

  const phone = digits(data.phone);
  const orderNumber = Number(String(data.order_number ?? "").replace(/[^0-9]/g, ""));
  if (phone.length < 8) return fail("اكتب رقم الهاتف اللي طلبت بيه");
  if (!Number.isSafeInteger(orderNumber) || orderNumber < 1) return fail("اكتب رقم الطلب اللي ظهر لك بعد الشراء");

  /* The order is the purchase proof. It has to belong to this store, match the
     phone, and contain this product. */
  const order = await env.DB.prepare(
    "SELECT id,customer_phone,customer_name,status FROM orders WHERE store_id=? AND order_number=?",
  )
    .bind(store.id, orderNumber)
    .first();
  if (!order || digits(order.customer_phone) !== phone) {
    return fail("مفيش طلب بالرقم ده على المتجر بالهاتف ده. راجع رقم الطلب والهاتف.", 404);
  }
  if (String(order.status) === "cancelled") return fail("الطلب ملغي، ومش ممكن تقييم منتج من طلب ملغي.", 409);
  const line = await env.DB.prepare("SELECT 1 AS found FROM order_items WHERE order_id=? AND product_id=? LIMIT 1")
    .bind(order.id, product.id)
    .first();
  if (!line) return fail("المنتج ده مش موجود في الطلب ده، والتقييم متاح لمن اشترى المنتج فقط.", 403);

  const hash = await phoneHash(phone);
  const existing = await env.DB.prepare("SELECT id,status FROM product_reviews WHERE product_id=? AND reviewer_phone_hash=?")
    .bind(product.id, hash)
    .first();
  const reviewId = existing?.id || crypto.randomUUID();
  if (existing) {
    await env.DB.prepare(
      "UPDATE product_reviews SET rating=?,comment=?,reviewer_name=?,order_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",
    )
      .bind(rating, comment, firstName(order.customer_name), order.id, reviewId)
      .run();
  } else {
    await env.DB.prepare(
      "INSERT INTO product_reviews(id,store_id,product_id,order_id,reviewer_phone_hash,reviewer_name,rating,comment) VALUES(?,?,?,?,?,?,?,?)",
    )
      .bind(reviewId, store.id, product.id, order.id, hash, firstName(order.customer_name), rating, comment)
      .run();
  }

  const stored = await env.DB.prepare(
    "SELECT id,reviewer_name,rating,comment,status,created_at FROM product_reviews WHERE id=?",
  )
    .bind(reviewId)
    .first();
  const totals = await summary(env, product.id);
  return json(
    {
      ok: true,
      updated: Boolean(existing),
      review: {
        id: stored.id,
        name: firstName(stored.reviewer_name),
        rating: Number(stored.rating),
        comment: stored.comment || "",
        created_at: stored.created_at,
      },
      // A hidden review is not shown to the storefront, and the customer is told so
      // plainly instead of being told it published.
      published: String(stored.status) === "visible",
      ...totals,
    },
    existing ? 200 : 201,
  );
}
