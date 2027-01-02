/* Storefront layouts a merchant can choose between.

   The theme decides colour; the layout decides how the products are arranged.
   Keeping them separate means a clothing store can take the rack layout without
   being forced onto one palette, and it means the default - `grid` - is what
   every existing store already renders, so a store that never touches this
   setting cannot change appearance because a new layout shipped.

   The storefront reads the value from the public store payload and falls back to
   `grid` for anything it does not recognise, so an old row, a hand-edited row or
   a database that has not run migration 0056 yet all keep the grid layout. */

export const LAYOUT_TEMPLATES = ["grid", "clothing"];

export function normalizeLayoutTemplate(value) {
  const text = String(value ?? "").trim();
  return LAYOUT_TEMPLATES.includes(text) ? text : "grid";
}
