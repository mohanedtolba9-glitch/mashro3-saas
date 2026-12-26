/* One rule for "this product is running out".
 *
 * The threshold is per product and optional. A product without one uses
 * DEFAULT_LOW_STOCK_THRESHOLD, which is the number the dashboard used as a
 * hard-coded 5 before the column existed, so nothing changes for a merchant who
 * never touches the setting.
 *
 * This lives in one module because three places ask the same question: the
 * dashboard notice, the product list, and the notification sent when a checkout
 * drops a product to or below its line. They must never disagree about a product.
 */
export const DEFAULT_LOW_STOCK_THRESHOLD = 5;
export const MAX_LOW_STOCK_THRESHOLD = 100000;

/* The threshold in force for a product row: its own, or the default. */
export function lowStockThreshold(product) {
  const raw = product?.low_stock_threshold;
  if (raw === null || raw === undefined || raw === "") return DEFAULT_LOW_STOCK_THRESHOLD;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return DEFAULT_LOW_STOCK_THRESHOLD;
  return Math.floor(value);
}

/* At or below the line. A product with 0 stock is always low, whatever the threshold. */
export function isLowStock(product) {
  return Number(product?.stock ?? 0) <= lowStockThreshold(product);
}

/* Parse a merchant-supplied threshold.
 * Returns null for "not set" (blank), a whole number for a valid setting, and
 * undefined for input that must be refused. */
export function parseLowStockThreshold(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0 || number > MAX_LOW_STOCK_THRESHOLD) return undefined;
  return number;
}
