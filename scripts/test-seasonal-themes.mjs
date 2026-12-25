import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const [app,css,adminSettings,publicSettings,flutter,catalog,publicCatalog]=await Promise.all([
 readFile("src/app.js","utf8"),
 readFile("src/style.css","utf8"),
 readFile("functions/api/admin/settings.js","utf8"),
 readFile("functions/api/public/seasonal-theme.js","utf8"),
 readFile("native-app/lib/main.dart","utf8"),
 readFile("src/seasonal-themes.json","utf8"),
 readFile("public/seasonal-themes.json","utf8")
]);
const parsedCatalog=JSON.parse(catalog),builtCatalog=JSON.parse(publicCatalog);
assert(parsedCatalog.themes.length===14&&builtCatalog.themes.length===14,"Source and built seasonal catalog must contain 14 complete themes");
assert(parsedCatalog.default==="none","The default public theme must be original black and gold");
const themes=["christmas","new_year","valentines","ramadan","eid_fitr","eid_adha","mawlid","mothers_day","sham_el_nessim","national_holidays","summer","back_to_school","black_friday"];
for(const id of themes){
 assert(app.includes('"'+id+'"'),"Missing public theme id: "+id);
 assert(flutter.includes("'"+id+"'"),"Missing admin theme choice: "+id);
 assert(css.includes("seasonal-"+id),"Missing CSS theme treatment: "+id);
}
for(const animation of ["seasonalDriftA","seasonalDriftB","seasonalFall","seasonalGlow","seasonalSweep","seasonalSway"])
 assert(css.includes("@keyframes "+animation),"Missing smooth animation: "+animation);
assert(css.includes("prefers-reduced-motion:reduce"),"Reduced-motion support missing");
assert(app.includes('if(path!=="/")return'),"Seasonal themes must be limited to the public landing page");
assert(app.includes("seasonalOfferMarkup()"),"Public offer banner renderer missing");
assert(app.includes("seasonal-offer-banner"),"Offer banner styling hook missing");
assert(adminSettings.includes("SEASONAL_KEYS")&&adminSettings.includes("SEASONAL_THEMES"),"Admin settings validation missing");
assert(publicSettings.includes("seasonal_theme_enabled")&&publicSettings.includes("seasonal_offer_text"),"Public theme settings endpoint missing");
assert(adminSettings.includes("seasonal_theme_starts_at")&&adminSettings.includes("seasonal_theme_ends_at"),"Seasonal schedule settings missing");
assert(publicSettings.includes("active_theme")&&publicSettings.includes("Cache-Control"),"Server-side active theme resolution and no-store response missing");
assert(app.includes("path!==\"/\""),"Seasonal themes must be isolated to the public landing page");
assert(!app.includes('const theme="christmas"'),"Hard-coded Christmas theme must not override admin settings");
assert(css.includes(".pricing-grid{display:grid;grid-template-columns:1fr;overflow:visible"),"Mobile pricing cards must stack without horizontal scrolling");
assert(app.includes('id="landingNav"')&&app.includes('aria-controls="landingNav"')&&app.includes("mountLandingNavigation()"),"Accessible mobile landing navigation missing");
assert(app.includes("const featureIcons=[")&&app.includes('aria-hidden="true"'),"Nine stable decorative feature icons missing");
assert(app.includes("اعمل متجر لمشروعك")&&app.includes("استقبل طلباتك أونلاين"),"Landing headline must explain the product");
assert(app.includes("مثال توضيحي")&&app.includes("Sample tote bag"),"Store preview must be explicitly identified as illustrative sample data");
assert(app.includes("data-password-toggle")&&app.includes("referral-disclosure"),"Signup password and referral controls missing");
assert(!css.includes(":not(:has(.store-shell))"),"Seasonal isolation must not depend on :has(.store-shell)");
assert(css.includes("--site-accent")&&css.includes("--site-surface")&&css.includes("background:var(--site-surface)!important"),"Pricing contrast must use a solid themed surface and accent");

assert(flutter.includes("_websiteSeasonalSettings()")&&flutter.includes("Save website settings"),"Admin app controls missing");
assert(css.includes("body.seasonal-christmas .discount-tag::before"),"Christmas offer badge styling missing");
console.log("Seasonal theme checks passed:",themes.length,"themes; smooth animations; reduced motion; admin-only controls; website-only rendering; offer styling.");
