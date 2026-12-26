/* The storefront's search and sort.
 *
 * Kept in its own module so the behaviour is testable without a browser: the
 * screen calls it with the products it already has, which is what makes the
 * filter instant and keeps the cart untouched while a customer narrows the list.
 *
 * "newest" is the order the storefront API already returns (created_at DESC),
 * so the default sort is the list as given, never a re-sort.
 */
export function filterStoreProducts(products, { term = "", sort = "newest" } = {}) {
  const list = Array.isArray(products) ? products.slice() : [];
  const needle = String(term || "").trim().toLowerCase();
  const matched = needle
    ? list.filter(product => String(product?.name || "").toLowerCase().includes(needle))
    : list;
  if (sort === "price-asc") matched.sort((a, b) => Number(a?.price || 0) - Number(b?.price || 0));
  else if (sort === "price-desc") matched.sort((a, b) => Number(b?.price || 0) - Number(a?.price || 0));
  return matched;
}
