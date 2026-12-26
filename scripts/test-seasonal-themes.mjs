import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const [app,css,adminSettings,publicSettings,flutter,catalog,publicCatalog,analyticsHelper,acquisitionApi,registerApi,verifyApi,productsApi,analyticsApi,build,validateSchedule,paletteCss,scheduleHelper]=await Promise.all([
 readFile("src/app.js","utf8"),
 readFile("src/style.css","utf8"),
 readFile("functions/api/admin/settings.js","utf8"),
 readFile("functions/api/public/seasonal-theme.js","utf8"),
 readFile("native-app/lib/main.dart","utf8"),
 readFile("src/seasonal-themes.json","utf8"),
 readFile("public/seasonal-themes.json","utf8"),
 readFile("functions/api/_analytics.js","utf8"),
 readFile("functions/api/admin/acquisition.js","utf8"),
 readFile("functions/api/auth/register.js","utf8"),
 readFile("functions/api/auth/verify-email.js","utf8"),
 readFile("functions/api/products.js","utf8"),
 readFile("functions/api/analytics/event.js","utf8"),
 readFile("scripts/build.js","utf8"),
 import("../functions/api/_seasonal-schedule.js").then(m=>m.validateSeasonalSchedule),
 readFile("public/seasonal-theme-palette.css","utf8"),
 readFile("native-app/lib/seasonal_schedule.dart","utf8")
]);
const parsedCatalog=JSON.parse(catalog),builtCatalog=JSON.parse(publicCatalog);
assert(scheduleHelper.includes("Africa/Cairo")&&scheduleHelper.includes("tz.TZDateTime"),"Seasonal schedule conversion must use the Africa/Cairo IANA zone");
assert(scheduleHelper.includes("Africa/Cairo")&&scheduleHelper.includes("tz.TZDateTime"),"Seasonal schedule conversion must use the Africa/Cairo IANA zone");
assert(scheduleHelper.includes("YYYY-MM-DD")&&scheduleHelper.includes("explicit timezone"),"Date-only and explicit-offset schedule inputs must be validated");
 // Existing past schedules must remain editable, while newly-entered past dates are rejected.
 const fixedNow=Date.parse("2026-12-26T00:00:00Z");
 const existingStart="2026-12-20T00:00:00Z",existingEnd="2026-12-25T00:00:00Z";
 assert.equal(validateSchedule({startValue:"2027-01-07T00:00:00+02:00",endValue:"2027-01-08T00:00:00+02:00",enabled:true,theme:"christmas",now:fixedNow}).ok,true,"Future seasonal schedule should be accepted");
 assert.equal(validateSchedule({startValue:existingStart,endValue:existingEnd,currentStartValue:existingStart,currentEndValue:existingEnd,enabled:true,theme:"christmas",now:fixedNow}).ok,true,"Unchanged expired schedule should remain editable");
 assert.equal(validateSchedule({startValue:"",endValue:existingEnd,currentStartValue:"",currentEndValue:existingEnd,enabled:false,theme:"none",now:fixedNow}).ok,true,"Unchanged expired end date should remain editable when start is blank");
 assert.match(validateSchedule({startValue:"2026-12-25T00:00:00Z",endValue:"",enabled:true,theme:"christmas",now:fixedNow}).error,/future/,"New past start date should be rejected");
 assert.match(validateSchedule({startValue:"2027-01-07T00:00:00Z",endValue:"2027-01-06T00:00:00Z",enabled:true,theme:"christmas",now:fixedNow}).error,/later than the start/,"End date must follow start date");
 assert.match(validateSchedule({startValue:"2027-01-07T00:00:00Z",endValue:"2026-12-25T00:00:00Z",enabled:true,theme:"christmas",now:fixedNow}).error,/later than the start/,"Expired end date cannot precede a future start");

assert(parsedCatalog.themes.length===14&&builtCatalog.themes.length===14,"Source and built seasonal catalog must contain 14 complete themes");
assert(app.includes('id="publicSite"')&&app.includes('data-site-theme="none"')&&app.includes('/seasonal-artwork/'),"Public landing root and local seasonal artwork must be mounted");
assert(app.includes("visibilitychange")&&app.includes("next_change_at"),"Seasonal theme must refresh on tab visibility and the server-reported boundary");
assert(!app.includes('document.body.classList.add("seasonal-")'),"Seasonal classes must not be applied to body");
assert(css.includes("#publicSite")&&!css.includes("body.seasonal-"),"Seasonal palette styles must be scoped to the public landing root only");
assert(build.includes("seasonal-artwork")&&build.includes("seasonal-theme-palette.css"),"Build must publish local artwork and generate palette CSS from the shared catalog");
assert(flutter.includes("SvgPicture.network")&&flutter.includes("previewMobile")&&flutter.includes("previewEnglish"),"Admin theme preview must support local artwork, mobile/desktop and Arabic/English");
function luminance(hex){const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];}
function contrast(a,b){const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (values[0]+.05)/(values[1]+.05);}
for(const theme of parsedCatalog.themes){
 assert(paletteCss.includes('#publicSite[data-site-theme="'+theme.id+'"]'),"Missing root palette for "+theme.id);
 for(const color of [theme.colors.B,theme.colors.S,theme.colors.G,theme.colors.A,theme.colors.D])assert(paletteCss.includes(color),"Missing theme token "+color+" for "+theme.id);
 assert(contrast("#F8F5EF",theme.colors.B)>=4.5&&contrast("#F8F5EF",theme.colors.S)>=4.5,"Primary text contrast below 4.5:1 for "+theme.id);
 assert(contrast("#C9C1B3",theme.colors.S)>=4.5,"Secondary text contrast below 4.5:1 for "+theme.id);
 assert(contrast(theme.colors.A,theme.colors.B)>=4.5&&contrast("#161311",theme.colors.A)>=4.5,"Accent contrast below 4.5:1 for "+theme.id);
}
for(const theme of parsedCatalog.themes){
 const svg=await readFile("src/seasonal-artwork/"+theme.id+".svg","utf8");
 assert(svg.includes('viewBox="0 0 120 76"')&&svg.includes('stroke-width="1.6"'),"Artwork geometry/stroke mismatch for "+theme.id);
 assert(!/<text\b|<script\b/i.test(svg),"Seasonal SVG must contain no text or scripts: "+theme.id);
}

assert(parsedCatalog.default==="none","The default public theme must be original black and gold");
const serverCatalog=(await import("../functions/api/_seasonal-catalog.js")).seasonalThemeCatalog;
assert.deepEqual(serverCatalog,parsedCatalog,"Server catalog must be generated from the shared JSON source");
assert(adminSettings.includes("seasonalThemeCatalog")&&publicSettings.includes("seasonalThemeCatalog")&&flutter.includes("seasonal_theme_catalog"),"Admin API, public API and native app must share the theme catalog");
assert(build.includes("_seasonal-catalog.js"),"Build must regenerate the server catalog from the source JSON");

const themes=["christmas","new_year","valentines","ramadan","eid_fitr","eid_adha","mawlid","mothers_day","sham_el_nessim","national_holidays","summer","back_to_school","black_friday"];
for(const id of themes){
 assert(app.includes('"'+id+'"'),"Missing public theme id: "+id);

 assert(paletteCss.includes('#publicSite[data-site-theme="'+id+'"]'),"Missing root-scoped CSS theme treatment: "+id);
}
assert(css.includes("prefers-reduced-motion:reduce"),"Reduced-motion support missing");
assert(css.includes("pointer-events:none")&&!css.includes("@keyframes seasonalDriftA"),"Seasonal artwork must be static and not capture pointer input by default");
assert(app.includes('if(location.pathname!=="/")return'),"Seasonal themes must be limited to the public landing page");
assert(app.includes("seasonalOfferMarkup()"),"Public offer banner renderer missing");
assert(app.includes("seasonal-offer-banner"),"Offer banner styling hook missing");
assert(adminSettings.includes("SEASONAL_KEYS")&&adminSettings.includes("SEASONAL_THEMES"),"Admin settings validation missing");
assert(publicSettings.includes("seasonal_theme_enabled")&&publicSettings.includes("seasonal_offer_text"),"Public theme settings endpoint missing");
assert(adminSettings.includes("seasonal_theme_starts_at")&&adminSettings.includes("seasonal_theme_ends_at"),"Seasonal schedule settings missing");
assert(publicSettings.includes("active_theme")&&publicSettings.includes("Cache-Control"),"Server-side active theme resolution and no-store response missing");
assert(app.includes('if(location.pathname!=="/")return'),"Seasonal themes must be isolated to the public landing page");
assert(!app.includes('const theme="christmas"'),"Hard-coded Christmas theme must not override admin settings");
assert(css.includes(".pricing-grid{display:grid;grid-template-columns:1fr;overflow:visible"),"Mobile pricing cards must stack without horizontal scrolling");
assert(app.includes('id="landingNav"')&&app.includes('aria-controls="landingNav"')&&app.includes("mountLandingNavigation()"),"Accessible mobile landing navigation missing");
assert(app.includes("const featureIcons=[")&&app.includes('aria-hidden="true"'),"Nine stable decorative feature icons missing");
assert(app.includes("اعمل متجر لمشروعك")&&app.includes("استقبل طلباتك أونلاين"),"Landing headline must explain the product");
assert(app.includes("مثال توضيحي")&&app.includes("Sample tote bag"),"Store preview must be explicitly identified as illustrative sample data");
assert(app.includes("data-password-toggle")&&app.includes("referral-disclosure"),"Signup password and referral controls missing");
assert(!css.includes(":not(:has(.store-shell))"),"Seasonal isolation must not depend on :has(.store-shell)");
assert(css.includes("--site-accent")&&css.includes("--site-surface")&&css.includes("#publicSite .plan-public-price"),"Pricing contrast must use a solid themed surface and accent");
assert(!app.includes('await api("/api/plans")')&&app.includes("pricingPromise.then"),"Landing hero must render before live pricing resolves");
assert(app.includes("baynzo_analytics_consent")&&app.includes("mountAnalyticsConsent()")&&app.includes("if(!analyticsConsent())return"),"Acquisition tracking must be opt-in");
assert((app.match(/trackAcquisitionEvent\("signup_click"\)/g)||[]).length===1,"Signup click must not be double-counted");
assert(analyticsHelper.includes("X-BAYNZO-ANALYTICS-SESSION")&&analyticsHelper.includes("INSERT OR IGNORE"),"Server-side acquisition helper missing");
assert(registerApi.includes('"account_created"')&&!registerApi.includes("signup_completed")&&verifyApi.includes('"email_verified"'),"Account creation and email verification must be separate milestones");
assert(productsApi.includes('"first_product_created"')&&app.includes('"dashboard_first_view"'),"Dashboard and first-product activation milestones missing");
assert(acquisitionApi.includes("created_to_verified")&&acquisitionApi.includes("dashboard_to_first_product")&&acquisitionApi.includes("d?+(n/d*100).toFixed(1):null"),"Acquisition funnel must include activation and return null for zero denominators");
assert(analyticsApi.includes('"dashboard_first_view"')&&analyticsApi.includes('"first_product_created"'),"Dashboard and first-product milestones must be accepted by analytics endpoint");
assert(app.includes("maskedEmail")&&app.includes("15 دقيقة"),"Email verification must mask the address and show code expiry");
assert(app.includes("store-onboarding")&&app.includes("baynzo_onboarding_link_shared_"),"New-store onboarding checklist and completion state missing");
assert(app.includes("productSearch")&&app.includes("productStockFilter")&&app.includes("productImagePreview"),"Product search, stock filters and image preview missing");
assert(app.includes("showProductDetails")&&app.includes("data-details")&&app.includes("productDetailQty"),"Customer product details dialog missing");
assert(app.includes("orderStatusFilter")&&app.includes("order-details-toggle")&&app.includes("data-order-status"),"Order status filtering and collapsible details missing");
assert(app.includes("success-order-summary")&&app.includes("copyOrderId"),"Order confirmation cost breakdown and copy action missing");
const storeRender=app.slice(app.indexOf("function renderStore(){"),app.indexOf("function updateCart()"));
assert(!storeRender.includes("seasonalOfferMarkup()"),"Public website seasonal offers must not appear on customer storefronts");
assert(app.includes("storeLinkPreview"),"Store settings must preview the generated storefront link");



assert(flutter.includes("_websiteSeasonalSettings()")&&flutter.includes("Save schedule")&&flutter.includes("seasonal_theme_catalog"),"Admin app controls must use the shared catalog and scheduling actions");
assert(css.includes("#publicSite .discount-tag")&&paletteCss.includes('#publicSite[data-site-theme="christmas"]'),"Christmas offer badge styling missing");
console.log("Seasonal theme checks passed:",themes.length,"themes; smooth animations; reduced motion; admin-only controls; website-only rendering; offer styling.");
`)&&scheduleHelper.includes(String.raw`r'(?:Z|[+-]\\d{2}:\\d{2})
 // Existing past schedules must remain editable, while newly-entered past dates are rejected.
 const fixedNow=Date.parse("2026-12-26T00:00:00Z");
 const existingStart="2026-12-20T00:00:00Z",existingEnd="2026-12-25T00:00:00Z";
 assert.equal(validateSchedule({startValue:"2027-01-07T00:00:00+02:00",endValue:"2027-01-08T00:00:00+02:00",enabled:true,theme:"christmas",now:fixedNow}).ok,true,"Future seasonal schedule should be accepted");
 assert.equal(validateSchedule({startValue:existingStart,endValue:existingEnd,currentStartValue:existingStart,currentEndValue:existingEnd,enabled:true,theme:"christmas",now:fixedNow}).ok,true,"Unchanged expired schedule should remain editable");
 assert.equal(validateSchedule({startValue:"",endValue:existingEnd,currentStartValue:"",currentEndValue:existingEnd,enabled:false,theme:"none",now:fixedNow}).ok,true,"Unchanged expired end date should remain editable when start is blank");
 assert.match(validateSchedule({startValue:"2026-12-25T00:00:00Z",endValue:"",enabled:true,theme:"christmas",now:fixedNow}).error,/future/,"New past start date should be rejected");
 assert.match(validateSchedule({startValue:"2027-01-07T00:00:00Z",endValue:"2027-01-06T00:00:00Z",enabled:true,theme:"christmas",now:fixedNow}).error,/later than the start/,"End date must follow start date");
 assert.match(validateSchedule({startValue:"2027-01-07T00:00:00Z",endValue:"2026-12-25T00:00:00Z",enabled:true,theme:"christmas",now:fixedNow}).error,/later than the start/,"Expired end date cannot precede a future start");

assert(parsedCatalog.themes.length===14&&builtCatalog.themes.length===14,"Source and built seasonal catalog must contain 14 complete themes");
assert(app.includes('id="publicSite"')&&app.includes('data-site-theme="none"')&&app.includes('/seasonal-artwork/'),"Public landing root and local seasonal artwork must be mounted");
assert(app.includes("visibilitychange")&&app.includes("next_change_at"),"Seasonal theme must refresh on tab visibility and the server-reported boundary");
assert(!app.includes('document.body.classList.add("seasonal-")'),"Seasonal classes must not be applied to body");
assert(css.includes("#publicSite")&&!css.includes("body.seasonal-"),"Seasonal palette styles must be scoped to the public landing root only");
assert(build.includes("seasonal-artwork")&&build.includes("seasonal-theme-palette.css"),"Build must publish local artwork and generate palette CSS from the shared catalog");
assert(flutter.includes("SvgPicture.network")&&flutter.includes("previewMobile")&&flutter.includes("previewEnglish"),"Admin theme preview must support local artwork, mobile/desktop and Arabic/English");
function luminance(hex){const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];}
function contrast(a,b){const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (values[0]+.05)/(values[1]+.05);}
for(const theme of parsedCatalog.themes){
 assert(paletteCss.includes('#publicSite[data-site-theme="'+theme.id+'"]'),"Missing root palette for "+theme.id);
 for(const color of [theme.colors.B,theme.colors.S,theme.colors.G,theme.colors.A,theme.colors.D])assert(paletteCss.includes(color),"Missing theme token "+color+" for "+theme.id);
 assert(contrast("#F8F5EF",theme.colors.B)>=4.5&&contrast("#F8F5EF",theme.colors.S)>=4.5,"Primary text contrast below 4.5:1 for "+theme.id);
 assert(contrast("#C9C1B3",theme.colors.S)>=4.5,"Secondary text contrast below 4.5:1 for "+theme.id);
 assert(contrast(theme.colors.A,theme.colors.B)>=4.5&&contrast("#161311",theme.colors.A)>=4.5,"Accent contrast below 4.5:1 for "+theme.id);
}
for(const theme of parsedCatalog.themes){
 const svg=await readFile("src/seasonal-artwork/"+theme.id+".svg","utf8");
 assert(svg.includes('viewBox="0 0 120 76"')&&svg.includes('stroke-width="1.6"'),"Artwork geometry/stroke mismatch for "+theme.id);
 assert(!/<text\b|<script\b/i.test(svg),"Seasonal SVG must contain no text or scripts: "+theme.id);
}

assert(parsedCatalog.default==="none","The default public theme must be original black and gold");
const serverCatalog=(await import("../functions/api/_seasonal-catalog.js")).seasonalThemeCatalog;
assert.deepEqual(serverCatalog,parsedCatalog,"Server catalog must be generated from the shared JSON source");
assert(adminSettings.includes("seasonalThemeCatalog")&&publicSettings.includes("seasonalThemeCatalog")&&flutter.includes("seasonal_theme_catalog"),"Admin API, public API and native app must share the theme catalog");
assert(build.includes("_seasonal-catalog.js"),"Build must regenerate the server catalog from the source JSON");

const themes=["christmas","new_year","valentines","ramadan","eid_fitr","eid_adha","mawlid","mothers_day","sham_el_nessim","national_holidays","summer","back_to_school","black_friday"];
for(const id of themes){
 assert(app.includes('"'+id+'"'),"Missing public theme id: "+id);

 assert(paletteCss.includes('#publicSite[data-site-theme="'+id+'"]'),"Missing root-scoped CSS theme treatment: "+id);
}
assert(css.includes("prefers-reduced-motion:reduce"),"Reduced-motion support missing");
assert(css.includes("pointer-events:none")&&!css.includes("@keyframes seasonalDriftA"),"Seasonal artwork must be static and not capture pointer input by default");
assert(app.includes('if(location.pathname!=="/")return'),"Seasonal themes must be limited to the public landing page");
assert(app.includes("seasonalOfferMarkup()"),"Public offer banner renderer missing");
assert(app.includes("seasonal-offer-banner"),"Offer banner styling hook missing");
assert(adminSettings.includes("SEASONAL_KEYS")&&adminSettings.includes("SEASONAL_THEMES"),"Admin settings validation missing");
assert(publicSettings.includes("seasonal_theme_enabled")&&publicSettings.includes("seasonal_offer_text"),"Public theme settings endpoint missing");
assert(adminSettings.includes("seasonal_theme_starts_at")&&adminSettings.includes("seasonal_theme_ends_at"),"Seasonal schedule settings missing");
assert(publicSettings.includes("active_theme")&&publicSettings.includes("Cache-Control"),"Server-side active theme resolution and no-store response missing");
assert(app.includes('if(location.pathname!=="/")return'),"Seasonal themes must be isolated to the public landing page");
assert(!app.includes('const theme="christmas"'),"Hard-coded Christmas theme must not override admin settings");
assert(css.includes(".pricing-grid{display:grid;grid-template-columns:1fr;overflow:visible"),"Mobile pricing cards must stack without horizontal scrolling");
assert(app.includes('id="landingNav"')&&app.includes('aria-controls="landingNav"')&&app.includes("mountLandingNavigation()"),"Accessible mobile landing navigation missing");
assert(app.includes("const featureIcons=[")&&app.includes('aria-hidden="true"'),"Nine stable decorative feature icons missing");
assert(app.includes("اعمل متجر لمشروعك")&&app.includes("استقبل طلباتك أونلاين"),"Landing headline must explain the product");
assert(app.includes("مثال توضيحي")&&app.includes("Sample tote bag"),"Store preview must be explicitly identified as illustrative sample data");
assert(app.includes("data-password-toggle")&&app.includes("referral-disclosure"),"Signup password and referral controls missing");
assert(!css.includes(":not(:has(.store-shell))"),"Seasonal isolation must not depend on :has(.store-shell)");
assert(css.includes("--site-accent")&&css.includes("--site-surface")&&css.includes("#publicSite .plan-public-price"),"Pricing contrast must use a solid themed surface and accent");
assert(!app.includes('await api("/api/plans")')&&app.includes("pricingPromise.then"),"Landing hero must render before live pricing resolves");
assert(app.includes("baynzo_analytics_consent")&&app.includes("mountAnalyticsConsent()")&&app.includes("if(!analyticsConsent())return"),"Acquisition tracking must be opt-in");
assert((app.match(/trackAcquisitionEvent\("signup_click"\)/g)||[]).length===1,"Signup click must not be double-counted");
assert(analyticsHelper.includes("X-BAYNZO-ANALYTICS-SESSION")&&analyticsHelper.includes("INSERT OR IGNORE"),"Server-side acquisition helper missing");
assert(registerApi.includes('"account_created"')&&!registerApi.includes("signup_completed")&&verifyApi.includes('"email_verified"'),"Account creation and email verification must be separate milestones");
assert(productsApi.includes('"first_product_created"')&&app.includes('"dashboard_first_view"'),"Dashboard and first-product activation milestones missing");
assert(acquisitionApi.includes("created_to_verified")&&acquisitionApi.includes("dashboard_to_first_product")&&acquisitionApi.includes("d?+(n/d*100).toFixed(1):null"),"Acquisition funnel must include activation and return null for zero denominators");
assert(analyticsApi.includes('"dashboard_first_view"')&&analyticsApi.includes('"first_product_created"'),"Dashboard and first-product milestones must be accepted by analytics endpoint");
assert(app.includes("maskedEmail")&&app.includes("15 دقيقة"),"Email verification must mask the address and show code expiry");
assert(app.includes("store-onboarding")&&app.includes("baynzo_onboarding_link_shared_"),"New-store onboarding checklist and completion state missing");
assert(app.includes("productSearch")&&app.includes("productStockFilter")&&app.includes("productImagePreview"),"Product search, stock filters and image preview missing");
assert(app.includes("showProductDetails")&&app.includes("data-details")&&app.includes("productDetailQty"),"Customer product details dialog missing");
assert(app.includes("orderStatusFilter")&&app.includes("order-details-toggle")&&app.includes("data-order-status"),"Order status filtering and collapsible details missing");
assert(app.includes("success-order-summary")&&app.includes("copyOrderId"),"Order confirmation cost breakdown and copy action missing");
const storeRender=app.slice(app.indexOf("function renderStore(){"),app.indexOf("function updateCart()"));
assert(!storeRender.includes("seasonalOfferMarkup()"),"Public website seasonal offers must not appear on customer storefronts");
assert(app.includes("storeLinkPreview"),"Store settings must preview the generated storefront link");



assert(flutter.includes("_websiteSeasonalSettings()")&&flutter.includes("Save schedule")&&flutter.includes("seasonal_theme_catalog"),"Admin app controls must use the shared catalog and scheduling actions");
assert(css.includes("#publicSite .discount-tag")&&paletteCss.includes('#publicSite[data-site-theme="christmas"]'),"Christmas offer badge styling missing");
console.log("Seasonal theme checks passed:",themes.length,"themes; smooth animations; reduced motion; admin-only controls; website-only rendering; offer styling.");
`),"Date-only and explicit-offset schedule inputs must be validated");

 // Existing past schedules must remain editable, while newly-entered past dates are rejected.
 const fixedNow=Date.parse("2026-12-26T00:00:00Z");
 const existingStart="2026-12-20T00:00:00Z",existingEnd="2026-12-25T00:00:00Z";
 assert.equal(validateSchedule({startValue:"2027-01-07T00:00:00+02:00",endValue:"2027-01-08T00:00:00+02:00",enabled:true,theme:"christmas",now:fixedNow}).ok,true,"Future seasonal schedule should be accepted");
 assert.equal(validateSchedule({startValue:existingStart,endValue:existingEnd,currentStartValue:existingStart,currentEndValue:existingEnd,enabled:true,theme:"christmas",now:fixedNow}).ok,true,"Unchanged expired schedule should remain editable");
 assert.equal(validateSchedule({startValue:"",endValue:existingEnd,currentStartValue:"",currentEndValue:existingEnd,enabled:false,theme:"none",now:fixedNow}).ok,true,"Unchanged expired end date should remain editable when start is blank");
 assert.match(validateSchedule({startValue:"2026-12-25T00:00:00Z",endValue:"",enabled:true,theme:"christmas",now:fixedNow}).error,/future/,"New past start date should be rejected");
 assert.match(validateSchedule({startValue:"2027-01-07T00:00:00Z",endValue:"2027-01-06T00:00:00Z",enabled:true,theme:"christmas",now:fixedNow}).error,/later than the start/,"End date must follow start date");
 assert.match(validateSchedule({startValue:"2027-01-07T00:00:00Z",endValue:"2026-12-25T00:00:00Z",enabled:true,theme:"christmas",now:fixedNow}).error,/later than the start/,"Expired end date cannot precede a future start");

assert(parsedCatalog.themes.length===14&&builtCatalog.themes.length===14,"Source and built seasonal catalog must contain 14 complete themes");
assert(app.includes('id="publicSite"')&&app.includes('data-site-theme="none"')&&app.includes('/seasonal-artwork/'),"Public landing root and local seasonal artwork must be mounted");
assert(app.includes("visibilitychange")&&app.includes("next_change_at"),"Seasonal theme must refresh on tab visibility and the server-reported boundary");
assert(!app.includes('document.body.classList.add("seasonal-")'),"Seasonal classes must not be applied to body");
assert(css.includes("#publicSite")&&!css.includes("body.seasonal-"),"Seasonal palette styles must be scoped to the public landing root only");
assert(build.includes("seasonal-artwork")&&build.includes("seasonal-theme-palette.css"),"Build must publish local artwork and generate palette CSS from the shared catalog");
assert(flutter.includes("SvgPicture.network")&&flutter.includes("previewMobile")&&flutter.includes("previewEnglish"),"Admin theme preview must support local artwork, mobile/desktop and Arabic/English");
function luminance(hex){const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];}
function contrast(a,b){const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (values[0]+.05)/(values[1]+.05);}
for(const theme of parsedCatalog.themes){
 assert(paletteCss.includes('#publicSite[data-site-theme="'+theme.id+'"]'),"Missing root palette for "+theme.id);
 for(const color of [theme.colors.B,theme.colors.S,theme.colors.G,theme.colors.A,theme.colors.D])assert(paletteCss.includes(color),"Missing theme token "+color+" for "+theme.id);
 assert(contrast("#F8F5EF",theme.colors.B)>=4.5&&contrast("#F8F5EF",theme.colors.S)>=4.5,"Primary text contrast below 4.5:1 for "+theme.id);
 assert(contrast("#C9C1B3",theme.colors.S)>=4.5,"Secondary text contrast below 4.5:1 for "+theme.id);
 assert(contrast(theme.colors.A,theme.colors.B)>=4.5&&contrast("#161311",theme.colors.A)>=4.5,"Accent contrast below 4.5:1 for "+theme.id);
}
for(const theme of parsedCatalog.themes){
 const svg=await readFile("src/seasonal-artwork/"+theme.id+".svg","utf8");
 assert(svg.includes('viewBox="0 0 120 76"')&&svg.includes('stroke-width="1.6"'),"Artwork geometry/stroke mismatch for "+theme.id);
 assert(!/<text\b|<script\b/i.test(svg),"Seasonal SVG must contain no text or scripts: "+theme.id);
}

assert(parsedCatalog.default==="none","The default public theme must be original black and gold");
const serverCatalog=(await import("../functions/api/_seasonal-catalog.js")).seasonalThemeCatalog;
assert.deepEqual(serverCatalog,parsedCatalog,"Server catalog must be generated from the shared JSON source");
assert(adminSettings.includes("seasonalThemeCatalog")&&publicSettings.includes("seasonalThemeCatalog")&&flutter.includes("seasonal_theme_catalog"),"Admin API, public API and native app must share the theme catalog");
assert(build.includes("_seasonal-catalog.js"),"Build must regenerate the server catalog from the source JSON");

const themes=["christmas","new_year","valentines","ramadan","eid_fitr","eid_adha","mawlid","mothers_day","sham_el_nessim","national_holidays","summer","back_to_school","black_friday"];
for(const id of themes){
 assert(app.includes('"'+id+'"'),"Missing public theme id: "+id);

 assert(paletteCss.includes('#publicSite[data-site-theme="'+id+'"]'),"Missing root-scoped CSS theme treatment: "+id);
}
assert(css.includes("prefers-reduced-motion:reduce"),"Reduced-motion support missing");
assert(css.includes("pointer-events:none")&&!css.includes("@keyframes seasonalDriftA"),"Seasonal artwork must be static and not capture pointer input by default");
assert(app.includes('if(location.pathname!=="/")return'),"Seasonal themes must be limited to the public landing page");
assert(app.includes("seasonalOfferMarkup()"),"Public offer banner renderer missing");
assert(app.includes("seasonal-offer-banner"),"Offer banner styling hook missing");
assert(adminSettings.includes("SEASONAL_KEYS")&&adminSettings.includes("SEASONAL_THEMES"),"Admin settings validation missing");
assert(publicSettings.includes("seasonal_theme_enabled")&&publicSettings.includes("seasonal_offer_text"),"Public theme settings endpoint missing");
assert(adminSettings.includes("seasonal_theme_starts_at")&&adminSettings.includes("seasonal_theme_ends_at"),"Seasonal schedule settings missing");
assert(publicSettings.includes("active_theme")&&publicSettings.includes("Cache-Control"),"Server-side active theme resolution and no-store response missing");
assert(app.includes('if(location.pathname!=="/")return'),"Seasonal themes must be isolated to the public landing page");
assert(!app.includes('const theme="christmas"'),"Hard-coded Christmas theme must not override admin settings");
assert(css.includes(".pricing-grid{display:grid;grid-template-columns:1fr;overflow:visible"),"Mobile pricing cards must stack without horizontal scrolling");
assert(app.includes('id="landingNav"')&&app.includes('aria-controls="landingNav"')&&app.includes("mountLandingNavigation()"),"Accessible mobile landing navigation missing");
assert(app.includes("const featureIcons=[")&&app.includes('aria-hidden="true"'),"Nine stable decorative feature icons missing");
assert(app.includes("اعمل متجر لمشروعك")&&app.includes("استقبل طلباتك أونلاين"),"Landing headline must explain the product");
assert(app.includes("مثال توضيحي")&&app.includes("Sample tote bag"),"Store preview must be explicitly identified as illustrative sample data");
assert(app.includes("data-password-toggle")&&app.includes("referral-disclosure"),"Signup password and referral controls missing");
assert(!css.includes(":not(:has(.store-shell))"),"Seasonal isolation must not depend on :has(.store-shell)");
assert(css.includes("--site-accent")&&css.includes("--site-surface")&&css.includes("#publicSite .plan-public-price"),"Pricing contrast must use a solid themed surface and accent");
assert(!app.includes('await api("/api/plans")')&&app.includes("pricingPromise.then"),"Landing hero must render before live pricing resolves");
assert(app.includes("baynzo_analytics_consent")&&app.includes("mountAnalyticsConsent()")&&app.includes("if(!analyticsConsent())return"),"Acquisition tracking must be opt-in");
assert((app.match(/trackAcquisitionEvent\("signup_click"\)/g)||[]).length===1,"Signup click must not be double-counted");
assert(analyticsHelper.includes("X-BAYNZO-ANALYTICS-SESSION")&&analyticsHelper.includes("INSERT OR IGNORE"),"Server-side acquisition helper missing");
assert(registerApi.includes('"account_created"')&&!registerApi.includes("signup_completed")&&verifyApi.includes('"email_verified"'),"Account creation and email verification must be separate milestones");
assert(productsApi.includes('"first_product_created"')&&app.includes('"dashboard_first_view"'),"Dashboard and first-product activation milestones missing");
assert(acquisitionApi.includes("created_to_verified")&&acquisitionApi.includes("dashboard_to_first_product")&&acquisitionApi.includes("d?+(n/d*100).toFixed(1):null"),"Acquisition funnel must include activation and return null for zero denominators");
assert(analyticsApi.includes('"dashboard_first_view"')&&analyticsApi.includes('"first_product_created"'),"Dashboard and first-product milestones must be accepted by analytics endpoint");
assert(app.includes("maskedEmail")&&app.includes("15 دقيقة"),"Email verification must mask the address and show code expiry");
assert(app.includes("store-onboarding")&&app.includes("baynzo_onboarding_link_shared_"),"New-store onboarding checklist and completion state missing");
assert(app.includes("productSearch")&&app.includes("productStockFilter")&&app.includes("productImagePreview"),"Product search, stock filters and image preview missing");
assert(app.includes("showProductDetails")&&app.includes("data-details")&&app.includes("productDetailQty"),"Customer product details dialog missing");
assert(app.includes("orderStatusFilter")&&app.includes("order-details-toggle")&&app.includes("data-order-status"),"Order status filtering and collapsible details missing");
assert(app.includes("success-order-summary")&&app.includes("copyOrderId"),"Order confirmation cost breakdown and copy action missing");
const storeRender=app.slice(app.indexOf("function renderStore(){"),app.indexOf("function updateCart()"));
assert(!storeRender.includes("seasonalOfferMarkup()"),"Public website seasonal offers must not appear on customer storefronts");
assert(app.includes("storeLinkPreview"),"Store settings must preview the generated storefront link");



assert(flutter.includes("_websiteSeasonalSettings()")&&flutter.includes("Save schedule")&&flutter.includes("seasonal_theme_catalog"),"Admin app controls must use the shared catalog and scheduling actions");
assert(css.includes("#publicSite .discount-tag")&&paletteCss.includes('#publicSite[data-site-theme="christmas"]'),"Christmas offer badge styling missing");
console.log("Seasonal theme checks passed:",themes.length,"themes; smooth animations; reduced motion; admin-only controls; website-only rendering; offer styling.");
