/* Seasonal accents for the public landing page.
 *
 * The brand palette is always the default. A seasonal theme may only add an
 * optional accent that someone explicitly turns on: it can never rewrite the
 * brand tokens (--bg, --panel, --line, --gold, --text, --muted, --site-accent,
 * --site-surface, --site-glow, --site-decoration, --site-border) and it never
 * reaches a merchant storefront, which keeps the merchant's own theme id.
 */

export const BRAND_PALETTE = Object.freeze({
  bg: "#101010",
  panel: "#1B1814",
  glow: "#382B17",
  accent: "#F2CA78",
  decoration: "#A87D42",
  line: "#8F887C",
  muted: "#C9C1B3",
  text: "#F8F5EF"
});

export function brandPaletteCss() {
  const p = BRAND_PALETTE;
  return `#publicSite{--bg:${p.bg};--panel:${p.panel};--line:${p.line};--gold:${p.accent};--muted:${p.muted};--text:${p.text};--site-accent:${p.accent};--site-surface:${p.panel};--site-glow:${p.glow};--site-decoration:${p.decoration};--site-border:${p.line};background:radial-gradient(ellipse at var(--site-glow-position,80% 15%),${p.glow} 0%,${p.bg} 65%);color:${p.text}}`;
}

export function seasonalAccentCss(catalog) {
  const lines = [brandPaletteCss()];
  for (const theme of catalog?.themes || []) {
    if (!theme || theme.id === "none" || !theme.colors) continue;
    const { G, A, D } = theme.colors;
    lines.push(`#publicSite[data-seasonal-accent="${theme.id}"]{--seasonal-accent:${A};--seasonal-glow:${G};--seasonal-decoration:${D}}`);
  }
  return lines.join("\n") + "\n";
}

/* Resolve what the landing page may render right now. The accent (and its
 * artwork) is "none" unless the visitor has opted in, whatever the calendar
 * says, so December still renders the brand palette by default. */
export function resolveSeasonalView({ settings = {}, now = Date.now(), optedIn = false, themeIds = [] } = {}) {
  const ids = new Set(themeIds);
  const theme = ids.has(settings.seasonal_theme) ? settings.seasonal_theme : "none";
  const start = settings.seasonal_theme_starts_at ? Date.parse(settings.seasonal_theme_starts_at) : null;
  const end = settings.seasonal_theme_ends_at ? Date.parse(settings.seasonal_theme_ends_at) : null;
  const enabled = settings.seasonal_theme_enabled === "1" && theme !== "none";
  const active = enabled &&
    (start === null || (Number.isFinite(start) && now >= start)) &&
    (end === null || (Number.isFinite(end) && now < end));
  let nextChangeAt = null;
  if (enabled && Number.isFinite(start) && start > now) nextChangeAt = new Date(start).toISOString();
  else if (active && Number.isFinite(end) && end > now) nextChangeAt = new Date(end).toISOString();
  const accentTheme = active && optedIn === true ? theme : "none";
  return { active, accentTheme, artworkTheme: accentTheme, nextChangeAt, offerEnabled: settings.seasonal_offer_enabled === "1" };
}
