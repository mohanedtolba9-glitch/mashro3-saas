import {buildDictionary,translateDocument,translateWith} from "./ui-translate.js";
import {filterStoreProducts} from "./storefront-filter.js";
import {clothingStoreMarkup,mountClothingStore,isClothingLayout} from "./storefront-template.js";
import {extraTranslations} from "./ui-strings.js";
import {drawShareCard,isEgyptianMobile,productUrl,qrImageUrl,shareCardFileName,shareMessage,storeUrl,whatsappOrderUrl,whatsappShareUrl} from "./share.js";
import {recoveryCodeToggleHtml,recoveryCodePanelHtml,readRecoveryCodeForm,validateRecoveryCodeForm,submitRecoveryCode,MIN_RECOVERY_PASSWORD_LENGTH} from "./owner-recovery.js";
import {renderPricingSection,planMark} from "./pricing-page.js";
import {resolveSeasonalView} from "./seasonal-palette.js";
import {legalPageHtml,mountContactForm,siteFooter,SUPPORT_EMAIL_FALLBACK} from "./legal-pages.js";
import {mountTwoFactorSettings,startTwoFactorChallenge} from "./two-factor.js";
import {mountPasswordStrength,passwordStrengthMarkup,playStrongPasswordRing,prepareRingAudio,ringSoundEnabled,setRingSoundEnabled,ringMotionAllowed} from "./password-strength-field.js";
import {MIN_PASSWORD_LENGTH,MIN_RESET_PASSWORD_LENGTH} from "./password-strength.js";
import {OTP_LENGTH,OTP_INCOMPLETE,OTP_RESEND_SECONDS,otpFieldMarkup,mountOtpField,mountResendButton} from "./otp-field.js";
import {orderStatusButtonMarkup,mountOrderStatusButton} from "./order-status-button.js";
const app=document.querySelector("#app");
let customerCallPollTimer=null;
const $=s=>document.querySelector(s);
let volatileAnalyticsSession="";
function analyticsConsent(){try{return localStorage.getItem("baynzo_analytics_consent")==="1"}catch{return false}}
function mountAnalyticsConsent(){
 let saved=null;try{saved=localStorage.getItem("baynzo_analytics_consent")}catch{}
 if(saved!==null||document.querySelector("#baynzoAnalyticsConsent"))return;
 const ar=getLanguage()==="ar",banner=document.createElement("aside");banner.id="baynzoAnalyticsConsent";banner.className="analytics-consent";banner.setAttribute("role","region");banner.setAttribute("aria-label",ar?"إعدادات الخصوصية":"Privacy choices");
 banner.innerHTML=ar?'<div><b>تحسين BAYNZO بموافقتك</b><p>نستخدم معرّف جلسة عشوائيًا لقياس الزيارات ومراحل التسجيل فقط. لا نجمع الاسم أو البريد أو كلمات المرور.</p></div><div class="actions"><button type="button" class="btn secondary" data-consent="no">رفض</button><button type="button" class="btn" data-consent="yes">موافق</button></div>':'<div><b>Help improve BAYNZO</b><p>With your permission, we use a random first-party session ID to measure visits and signup steps. We do not collect names, emails or passwords.</p></div><div class="actions"><button type="button" class="btn secondary" data-consent="no">Decline</button><button type="button" class="btn" data-consent="yes">Allow</button></div>';
 app.prepend(banner);
 banner.querySelectorAll("[data-consent]").forEach(button=>button.onclick=()=>{const allowed=button.dataset.consent==="yes";try{localStorage.setItem("baynzo_analytics_consent",allowed?"1":"0")}catch{}banner.remove();if(allowed){trackAcquisitionEvent("page_view");if(location.pathname==="/register")trackAcquisitionEvent("signup_page_view");if(location.pathname==="/dashboard"){try{if(!localStorage.getItem("baynzo_dashboard_first_view")){localStorage.setItem("baynzo_dashboard_first_view","1");trackAcquisitionEvent("dashboard_first_view")}if(products.length&&!localStorage.getItem("baynzo_first_product_tracked")){localStorage.setItem("baynzo_first_product_tracked","1");trackAcquisitionEvent("first_product_created")}}catch{}}}});
}
function analyticsSessionId(){
 const now=Date.now(),create=()=>globalThis.crypto?.randomUUID?.().replace(/-/g,"")||("bz"+Math.random().toString(36).slice(2)+now.toString(36));
 try{
  let value=localStorage.getItem("baynzo_analytics_session");
  const last=Number(localStorage.getItem("baynzo_analytics_last_seen")||0);
  if(!value||!last||now-last>30*60*1000){value=create();localStorage.setItem("baynzo_analytics_session",value);}
  localStorage.setItem("baynzo_analytics_last_seen",String(now));return value.slice(0,64);
 }catch{if(!volatileAnalyticsSession)volatileAnalyticsSession=create();return volatileAnalyticsSession.slice(0,64)}
}
function analyticsAttribution(){
 const params=new URLSearchParams(location.search),ref=document.referrer||"",host=(()=>{try{return new URL(ref).hostname.replace("www.","").slice(0,120)}catch{return ""}})();
 const hasCampaign=params.has("utm_source")||params.has("fbclid");
 try{
  const saved=JSON.parse(localStorage.getItem("baynzo_analytics_attribution")||"null");
  if(saved&&!hasCampaign)return saved;
  const value={source:(params.get("utm_source")||(params.has("fbclid")?"facebook":host||"direct")).slice(0,80).toLowerCase(),medium:(params.get("utm_medium")||(params.has("fbclid")?"paid_social":"")).slice(0,80).toLowerCase(),campaign:(params.get("utm_campaign")||"").slice(0,120),referrer_host:host};
  localStorage.setItem("baynzo_analytics_attribution",JSON.stringify(value));return value;
 }catch{return {source:(params.get("utm_source")||(params.has("fbclid")?"facebook":host||"direct")).slice(0,80).toLowerCase(),medium:(params.get("utm_medium")||(params.has("fbclid")?"paid_social":"")).slice(0,80).toLowerCase(),campaign:(params.get("utm_campaign")||"").slice(0,120),referrer_host:host}}
}
function trackAcquisitionEvent(event){
 if(!analyticsConsent())return;
 try{const a=analyticsAttribution();const headers={"Content-Type":"application/json","X-BAYNZO-ANALYTICS-SESSION":analyticsSessionId()};fetch("/api/analytics/event",{method:"POST",credentials:"same-origin",keepalive:true,headers,body:JSON.stringify({event,path:location.pathname,source:a.source,medium:a.medium,campaign:a.campaign,referrer_host:a.referrer_host})}).catch(()=>{})}catch{}
}

const money=n=>new Intl.NumberFormat(getLanguage()==="ar"?"ar-EG":"en-GB",{style:"currency",currency:"EGP",maximumFractionDigits:0}).format(n||0);
/* A Latin or numeric value inside an Arabic sentence has to be isolated, or the bidi algorithm
   reorders it: an order id came out as "#37896a8e" with the hash on the wrong side, and the same
   would happen to a phone number, a coupon code, an IBAN or a tracking link. <bdi> isolates on its
   own; dir=ltr keeps the characters in the order they were written. */
const bdi=v=>'<bdi dir="ltr">'+esc(v)+'</bdi>';
/* SQLite writes timestamps as "YYYY-MM-DD HH:MM:SS" in UTC with no zone marker.
   new Date() reads that shape as local time, so every customer-facing time came out
   shifted by the UTC offset - an order placed at 5:12 PM showed as 3:12 PM on the
   tracking page while the merchant dashboard, which appends "Z", showed 5:12 PM. */
function parseServerTime(value){
 const text=String(value??"").trim();
 if(!text)return null;
 const iso=text.includes("T")?text:text.replace(" ","T");
 const date=new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(iso)?iso:iso+"Z");
 return Number.isNaN(date.getTime())?null:date;
}
function formatServerTime(value){
 const date=parseServerTime(value);
 if(!date)return String(value??"");
 return date.toLocaleString(getLanguage()==="ar"?"ar-EG":"en-GB");
}
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const displaySupportMessage=value=>String(value??"").replaceAll("أنتr request is being reviewed.","طلبك قيد المراجعة.");
function customerDeviceId(){
 try{
  let value=localStorage.getItem("mashro3_device_id");
  if(!value){value=globalThis.crypto?.randomUUID?.()||("device-"+Math.random().toString(36).slice(2)+Date.now().toString(36));localStorage.setItem("mashro3_device_id",value);}
  return value;
 }catch{return "browser-"+(navigator.userAgent||"unknown").slice(0,80);}
}
async function api(url,opts={}){
 const analyticsAllowed=analyticsConsent(),attribution=analyticsAllowed?analyticsAttribution():{source:"",medium:"",campaign:"",referrer_host:""};
 const headers={"Content-Type":"application/json","X-KHOFASH-DEVICE":customerDeviceId(),"X-BAYNZO-ANALYTICS-SESSION":analyticsAllowed?analyticsSessionId():"","X-BAYNZO-ANALYTICS-SOURCE":attribution.source,"X-BAYNZO-ANALYTICS-MEDIUM":attribution.medium,"X-BAYNZO-ANALYTICS-CAMPAIGN":attribution.campaign,"X-BAYNZO-ANALYTICS-REFERRER":attribution.referrer_host,...(opts.headers||{})};
 const r=await fetch(url,{...opts,credentials:"same-origin",headers,signal:opts.signal||AbortSignal.timeout(20000)});
 let d={};try{d=await r.json()}catch{}
 /* A failed request that carries no JSON - an edge error page, a dropped
    connection - used to fall through to the generic «حدث خطأ غير متوقع». It
    says what happened instead, and the merchant knows the action can be
    retried. */
 if(!r.ok){const error=Error(d.error||"Something went wrong");error.status=r.status;error.code=typeof d.code==="string"?d.code:"";error.serverMessage=typeof d.error==="string"&&d.error?d.error:shareText("الاتصال بالسيرفر اتقطع. جرّب تاني بعد لحظة.","The connection to the server dropped. Try again in a moment.");error.retryAfterSeconds=Number(d.retry_after_seconds)||0;error.retryAfterSeconds=Number(d.retry_after_seconds)>0?Number(d.retry_after_seconds):0;throw error}
 return d;
}
/* A message the backend wrote is shown as the backend wrote it, never word-swapped. When
   the same stable text has a row in the UI table we show the reader's language instead. */
function serverText(value){
 const raw=String(value??"").trim();
 if(!raw)return raw;
 return translateWith(uiIndex(),raw,getLanguage());
}
/* A plan limit that has no ceiling reads as a word, in the reader's language. */
function limitText(value){return Number(value)<0?(getLanguage()==="ar"?"غير محدود":"Unlimited"):Number(value).toLocaleString(getLanguage()==="ar"?"ar-EG":"en-GB")}
function serverMessage(error){
 const raw=String(error?.serverMessage||error?.message||"").trim();
 if(!raw)return translateWith(uiIndex(),"حدث خطأ غير متوقع. حاول مرة أخرى.",getLanguage());
 return serverText(raw);
}

/* The six-box code step, used twice: after a sign-up, and when a sign-in finds a
   mailbox that was never confirmed. One function so the boxes, the paste, the
   countdown and the error behave the same in both places. */
function maskedEmailOf(value){return String(value||"").replace(/^(.).+(@.*)$/,"$1•••$2")}
function mountVerifyEmailStep({container,email,intro,onVerified,beforeVerify}){
 container.innerHTML=String(intro||"")
  +otpFieldMarkup("verifyEmailOtp",{label:"كود التأكيد (6 أرقام)",name:"code"})
  +'<button class="btn full" id="verifyEmailSubmit" type="button">تأكيد البريد</button>'
  +'<button class="text-button" id="resendVerifyCode" type="button">إعادة إرسال الكود</button>'
  +'<div id="verifyEmailMsg" data-verbatim role="status" aria-live="polite"></div>';
 const submit=container.querySelector("#verifyEmailSubmit"),resend=container.querySelector("#resendVerifyCode"),note=container.querySelector("#verifyEmailMsg");
 const field=mountOtpField(container.querySelector("#verifyEmailOtp"),{
  onChange(code){if(note.className==="error"){note.className="";note.textContent=""}if(submit)submit.disabled=code.length!==OTP_LENGTH},
  onEnter(){verify()}
 });
 const countdown=mountResendButton(resend,{seconds:OTP_RESEND_SECONDS});
 submit.disabled=true;
 async function verify(){
  const code=field.value;
  if(code.length!==OTP_LENGTH){field.setError(OTP_INCOMPLETE,{clear:false});return}
  if(typeof beforeVerify==="function")beforeVerify();
  field.clearError();note.className="";note.textContent="جاري التأكيد...";field.setBusy(true);submit.disabled=true;
  try{
   await api("/api/auth/verify-email",{method:"POST",body:JSON.stringify({email,code})});
   field.setBusy(false);
   if(typeof onVerified==="function")onVerified();
  }catch(err){
   field.setBusy(false);
   /* A wrong or expired code is cleared so the next one is typed into empty boxes;
      a dropped connection keeps what the merchant typed so they can just resend it. */
   const wrong=err.code==="invalid_code"||err.code==="too_many_attempts";
   note.className="";note.textContent="";
   field.setError(serverMessage(err),{clear:wrong});
   submit.disabled=field.value.length!==OTP_LENGTH;
  }
 }
 submit.onclick=verify;
 resend.onclick=async()=>{
  if(resend.disabled)return;
  note.className="";note.textContent="";
  try{
   const result=await api("/api/auth/verification/resend",{method:"POST",body:JSON.stringify({email})});
   note.className="success";note.textContent=serverText(result&&result.message)||"بعتنالك كود جديد.";
   countdown.start(OTP_RESEND_SECONDS);
  }catch(err){
   note.className="error";note.textContent=serverMessage(err);
   /* The server's window when it gives one: it knows how many codes this mailbox has
      had in the last quarter of an hour, and a shorter countdown would only invite
      another refusal. */
   countdown.start(err.retryAfterSeconds||OTP_RESEND_SECONDS);
  }
 };
 countdown.start(OTP_RESEND_SECONDS);
 return {field,countdown,verify};
}


const seasonalThemeIds=["christmas","new_year","valentines","ramadan","eid_fitr","eid_adha","mawlid","mothers_day","sham_el_nessim","national_holidays","summer","back_to_school","black_friday"];
let seasonalSettingsCache=null;
async function getSeasonalSettings(){
 if(seasonalSettingsCache)return seasonalSettingsCache;
 try{
  const response=await fetch("/api/public/seasonal-theme?check="+Date.now(),{credentials:"same-origin",cache:"no-store"});
  const data=response.ok?await response.json():{};
  seasonalSettingsCache={...(data.settings||{}),active_theme:data.active_theme||"none",next_change_at:data.next_change_at||null};
 }catch{seasonalSettingsCache={seasonal_theme_enabled:"0",seasonal_theme:"none",seasonal_offer_enabled:"0"};}
 return seasonalSettingsCache;
}
const SEASONAL_OPT_IN_KEY="baynzo_seasonal_accent";
function seasonalOptIn(){try{return localStorage.getItem(SEASONAL_OPT_IN_KEY)==="1"}catch{return false}}
function setSeasonalOptIn(on){try{localStorage.setItem(SEASONAL_OPT_IN_KEY,on?"1":"0")}catch{}}
async function applySeasonalTheme(force=false){
 if(location.pathname!=="/")return;
 if(force)seasonalSettingsCache=null;
 const settings=await getSeasonalSettings();
 const root=document.querySelector("#publicSite");
 if(!root)return;
 const view=resolveSeasonalView({settings,now:Date.now(),optedIn:seasonalOptIn(),themeIds:seasonalThemeIds});
 // The brand palette is the default on every visit; a seasonal accent is opt-in only.
 root.dataset.siteTheme="none";
 if(view.accentTheme==="none")delete root.dataset.seasonalAccent;
 else root.dataset.seasonalAccent=view.accentTheme;
 const artwork=root.querySelector("#seasonalArtwork");
 if(artwork)artwork.src="/seasonal-artwork/"+view.artworkTheme+".svg";
 renderSeasonalAccentToggle(view);
 if(window.__baynzoSeasonalTimer)clearTimeout(window.__baynzoSeasonalTimer);
 const nextChange=Date.parse(view.nextChangeAt||"");
 if(Number.isFinite(nextChange)&&nextChange>Date.now()+250){
  const delay=Math.max(0,nextChange-Date.now()+50);
  window.__baynzoSeasonalTimer=setTimeout(()=>applySeasonalTheme(true),Math.min(delay,2147483000));
 }
}
function renderSeasonalAccentToggle(view){
 const slot=document.querySelector("#seasonalAccentSlot");
 if(!slot)return;
 if(!view.active){slot.hidden=true;slot.innerHTML="";return}
 const ar=getLanguage()==="ar",on=view.accentTheme!=="none";
 slot.hidden=false;
 slot.innerHTML='<button type="button" class="seasonal-accent-toggle" id="seasonalAccentToggle" aria-pressed="'+(on?"true":"false")+'"><span class="seasonal-accent-dot" aria-hidden="true"></span>'+(on?(ar?"المظهر الموسمي مفعّل · رجّع ألوان BAYNZO":"Seasonal accent on · back to BAYNZO colours"):(ar?"مظهر موسمي اختياري · ألوان BAYNZO هي الأساس":"Optional seasonal accent · BAYNZO colours stay default"))+'</button>';
 const button=slot.querySelector("#seasonalAccentToggle");
 if(button)button.onclick=()=>{setSeasonalOptIn(!on);applySeasonalTheme(false)};
}
if(!window.__baynzoSeasonalVisibilityBound){
 document.addEventListener("visibilitychange",()=>{if(!document.hidden&&location.pathname==="/")applySeasonalTheme(true)});
 window.__baynzoSeasonalVisibilityBound=true;
}
function seasonalOfferMarkup(){
 const settings=seasonalSettingsCache||{};
 if(settings.seasonal_offer_enabled!=="1")return "";
 const title=esc(settings.seasonal_offer_title||"عروض BAYNZO");
 const message=esc(settings.seasonal_offer_text||"اكتشف عروض BAYNZO وابدأ شهرك المجاني.");
 return '<aside class="baynzo-announcement seasonal-offer-banner" role="note"><span class="baynzo-announcement-icon" aria-hidden="true">✦</span><b>'+title+'</b><span>'+message+'</span><a href="/register">ابدأ الآن ←</a></aside>';
}

const themeCatalog=[
{id:"classic-white",name:"Classic White",tier:"free",label:"Free"},
{id:"minimal-sand",name:"Minimal Sand",tier:"free",label:"Free"},
{id:"clean-blue",name:"Clean Blue",tier:"free",label:"Free"},
{id:"urban-dark",name:"Urban Night",tier:"starter",label:"Starter"},
{id:"botanical",name:"Botanical",tier:"starter",label:"Starter"},
{id:"royal-gold",name:"Royal Gold",tier:"pro",label:"Pro"},
{id:"ocean-glass",name:"Ocean Glass",tier:"pro",label:"Pro"},
{id:"obsidian-luxe",name:"Obsidian Luxe",tier:"business",label:"Business"},
{id:"midnight-violet",name:"Midnight Violet",tier:"business",label:"Business"},
{id:"emerald-elite",name:"Emerald Elite",tier:"business",label:"Business"}
];
const planRank={free:0,starter:1,pro:2,business:3};
const planNameAr={free:"مجانًا",starter:"بداية",pro:"نمو",business:"أعمال"};
const themeNameAr={"classic-white":"كلاسيك أبيض","minimal-sand":"رملي هادئ","clean-blue":"أزرق نقي","urban-dark":"ليل المدينة","botanical":"نباتي","royal-gold":"ذهبي ملكي","ocean-glass":"زجاج المحيط","obsidian-luxe":"أوبسيديان فاخر","midnight-violet":"بنفسجي منتصف الليل","emerald-elite":"زمردي نخبوي"};
function planLabel(code,fallback){return getLanguage()==="ar"?(planNameAr[code]||fallback):fallback}
function themeOptionsMarkup(planCode,selected){
 const ar=getLanguage()==="ar";
 const rank=planRank[planCode]??0;
 return ["free","starter","pro","business"].map(tier=>'<optgroup label="'+(ar?({free:"ثيمات مجانية",starter:"ثيمات باقة بداية",pro:"ثيمات باقة نمو",business:"ثيمات باقة أعمال"}[tier]):({free:"Free themes",starter:"Starter themes",pro:"Pro themes",business:"Business themes"}[tier]))+'">'+themeCatalog.filter(t=>t.tier===tier).map(t=>'<option value="'+t.id+'" '+(selected===t.id?"selected":"")+' '+(planRank[t.tier]>rank?"disabled":"")+'>'+ (planRank[t.tier]>rank?"🔒 "+(ar?planNameAr[t.tier]||t.label:t.label)+" · ":"")+(ar?themeNameAr[t.id]||t.name:t.name)+(planRank[t.tier]>rank?(ar?" — محتاج ترقية":" — upgrade required"):"")+'</option>').join("")+'</optgroup>').join("");
}

const getLanguage=()=>localStorage.getItem("mashro3_language")||(location.pathname.startsWith("/admin")?"ar":"ar");
const languageControl=()=>`<button id="languageToggle" class="language-toggle" type="button">${getLanguage()==="en"?"العربية":"English"}</button>`;
const translations={
 "Your business. Under control.":"عملك تحت السيطرة","Run your store.":"أدر متجرك.","Grow your business.":"وطوّر تجارتك.",
 "Features":"المميزات","Pricing":"الأسعار","Sign in":"تسجيل الدخول","Start for free":"ابدأ مجانًا","Create your store →":"أنشئ متجرك ←","Create your account":"أنشئ حسابك","Welcome back":"مرحبًا بعودتك","Full name":"الاسم بالكامل","Email address":"البريد الإلكتروني","Password":"كلمة المرور","Create account":"إنشاء الحساب","Products":"المنتجات","Orders":"الطلبات","Overview":"نظرة عامة","Store settings":"إعدادات المتجر","View storefront ↗":"عرض المتجر ↗","Store dashboard":"لوحة تحكم المتجر","Total orders":"إجمالي الطلبات","New orders":"الطلبات الجديدة","Active products":"المنتجات النشطة","Order value":"قيمة الطلبات","Add product":"+ إضافة منتج","Manage the products displayed in your store.":"أدر المنتجات المعروضة في متجرك.","Plan pricing":"أسعار الباقات","Store accounts":"حسابات المتاجر","Platform overview":"نظرة عامة على المنصة","Platform control":"إدارة المنصة","Subscription plan pricing":"أسعار باقات الاشتراك","Store / Owner":"المتجر / المالك","Status":"الحالة","Actions":"الإجراءات","Language":"اللغة","Monthly orders":"الطلبات الشهرية","Products limit":"حد المنتجات","Starter":"أساسية","Pro":"احترافية","Business":"أعمال",
 "Store unavailable":"المتجر غير متاح",
 "بيانات التوصيل والدفع":"Delivery and payment details","اكتب بيانات حضرتك عشان المتجر يقدر يوصّل طلب حضرتك.":"Enter your details so the store can deliver your order.","الخطوة الأخيرة":"Final step","الاسم بالكامل *":"Full name *","رقم الموبايل الأساسي *":"Primary phone number *","رقم احتياطي (اختياري)":"Alternative phone (optional)","المحافظة *":"Governorate *","المنطقة / المدينة *":"District / city *","العنوان بالتفصيل ورقم العقار والدور *":"Full address, building and floor *","تحديد موقعي تلقائيًا":"Use my current location","اختياري — يمكن لحضرتك إكمال العنوان يدويًا":"Optional — you can enter your address manually","ملاحظات للمتجر (اختياري)":"Notes for the store (optional)","طريقة الدفع *":"Payment method *","الدفع عند الاستلام":"Cash on delivery","ادفع بعد وصول الطلب":"Pay when your order arrives","تحويل عبر واتساب":"Transfer via WhatsApp","تواصل مع المتجر لتأكيد التحويل":"Contact the store to confirm the transfer","تأكيد الطلب":"Place order","تم استلام طلب حضرتك":"Order received","طلب حضرتك وصل للمتجر بنجاح":"Your order has been sent to the store","المتجر الرسمي":"Official store","تسوق سهل وآمن":"Easy and secure shopping","السلة":"Cart","تشكيلة المتجر":"Store collection","اختار اللي يناسب حضرتك":"Browse products","منتج متاح":"products available","أضف للسلة +":"Add to cart +","إتمام الطلب":"Checkout","متابعة الطلب":"Continue order","حالة الدفع":"Payment status","اسم العميل":"Customer name","رقم الهاتف الأساسي":"Primary phone number","رقم احتياطي":"Alternate phone","المحافظة والمنطقة":"Governorate and district","عنوان التوصيل":"Delivery address","طريقة الدفع":"Payment method","فتح موقع العميل على الخريطة ↗":"Open customer location on map ↗","تحديث حالة الطلب":"Update order status","مراسلة العميل واتساب":"Message customer on WhatsApp","لا توجد طلبات حتى الآن.":"No orders yet.","جاري إرسال الطلب...":"Submitting order...","العودة للمتجر":"Return to store","متاح":"Available","وصلت للكمية المتاحة من المنتج":"You have reached the available stock for this product","Free plan, no time limit":"باقة مجانية دائمة",
};
translations["Forgot your password? Have a recovery code from platform support?"]="نسيت كلمة المرور؟ هل لديك كود استعادة من إدارة المنصة؟";
translations["Back to home"]="العودة للرئيسية";
translations["Sign out"]="تسجيل الخروج";
translations["Visit storefront ↗"]="زيارة واجهة المتجر ↗";
translations["Welcome, "]="مرحبًا، ";
translations["Here is what is happening in your store."]="إليك ما يحدث في متجرك.";
translations["Your subscription"]="اشتراكك";
translations["Products: "]="المنتجات: ";
translations["Monthly orders: "]="الطلبات الشهرية: ";
translations["Renews / ends: "]="تاريخ التجديد / الانتهاء: ";
translations["Status: "]="الحالة: ";
translations["Renewal reminder"]="تنبيه التجديد";
translations["Your storefront link"]="رابط واجهة متجرك";
translations["Share this link with your customers."]="شارك هذا الرابط مع عملائك.";
translations["Copy link"]="نسخ الرابط";
translations["Stock: "]="المخزون: ";
translations["Edit"]="تعديل";
translations["Remove"]="حذف";
translations["Update"]="تحديث";
translations["Save settings"]="حفظ الإعدادات";
translations["Store name"]="اسم المتجر";
translations["Store URL"]="رابط المتجر";
translations["Description"]="الوصف";
translations["Phone"]="الهاتف";
translations["Delivery fee"]="رسوم التوصيل";
translations["WhatsApp number"]="رقم واتساب";
translations["Payment instructions"]="تعليمات الدفع";
translations["Save changes"]="حفظ التغييرات";
translations["Add store owner"]="إضافة مالك متجر";
translations["Manage store owners, account access, plan pricing and each store’s monthly account price."]="إدارة أصحاب المتاجر وصلاحيات الحسابات وأسعار الباقات.";
translations["Total stores"]="إجمالي المتاجر";
translations["Active stores"]="المتاجر النشطة";
translations["Suspended stores"]="المتاجر الموقوفة";
translations["Paid-plan stores"]="متاجر الباقات المدفوعة";
translations["Save plan settings"]="حفظ إعدادات الباقات";
translations["Change plans, suspend access or permanently remove an account."]="تغيير الباقة أو إيقاف الوصول أو حذف الحساب نهائيًا.";
translations["Email"]="البريد الإلكتروني";
translations["Plan"]="الباقة";
translations["Activate"]="تفعيل";
translations["Suspend"]="إيقاف";
translations["Inventory monitoring"]="مراقبة المخزون";
translations["Low-stock alerts"]="تنبيهات انخفاض المخزون";
translations["No low-stock products right now."]="لا توجد منتجات منخفضة المخزون حاليًا.";
translations["Advanced analytics"]="تحليلات متقدمة";
translations["Sales — last 7 days"]="المبيعات — آخر 7 أيام";
translations["Revenue"]="الإيرادات";
translations["Top products · last 30 days"]="أفضل المنتجات · آخر 30 يومًا";
translations["No sales data yet."]="لا توجد بيانات مبيعات بعد.";

translations["Free plan, no time limit"]="باقة مجانية دائمة";
translations["The free plan is permanent: your store, 20 products and unlimited orders, with no card needed, and paid plans are a single one-time payment."]="الباقة المجانية دائمة: متجرك و20 منتج وطلبات غير محدودة، ومن غير بطاقة دفع، والباقات المدفوعة بتتاخد دفعة واحدة.";
translations["Paid plans are a single payment; nothing renews automatically."]="الباقات المدفوعة دفعة واحدة، ومفيش تجديد تلقائي.";
 translations["Paid plans are a single payment. Nothing renews automatically."]="الباقات المدفوعة بتتاخد دفعة واحدة، والمتجر بيفضل بتاعك.";
translations["NIGHTSHIFT · SECURE COMMAND"]="نايت شيفت · مركز تحكم آمن";
translations["Own the platform."]="تحكم في منصتك بالكامل.";
translations["One command center for every store, subscription and customer experience."]="مركز واحد لإدارة كل متجر واشتراك وتجربة عميل.";
translations["CONTROL SYSTEM ONLINE"]="نظام التحكم يعمل";
translations["SUPER ADMIN ACCESS"]="صلاحية المدير الأعلى";
translations["COMMAND MENU"]="قائمة التحكم";
translations["SYSTEM OVERVIEW"]="نظرة عامة على النظام";
translations["The free plan is permanent and capped at the first 20 stores. Paid plans are a single payment: nothing renews automatically and there is no trial period. Paid plan changes use the secure BAYNZO checkout; requests reach the administrator after payment verification."]="الباقة المجانية دائمة ومن غير مدة. تليها مهلة سماح خمسة أيام. الدفع الإلكتروني غير مربوط حاليًا.";

Object.assign(translations,{
 "Own the platform.":"تحكم في المنصة بالكامل",
 "One command center for every store, subscription and customer experience.":"مركز واحد لإدارة كل المتاجر والاشتراكات وتجربة العملاء",
 "Platform control":"إدارة المنصة",
 "Manage store owners, account access and subscription plan pricing.":"إدارة أصحاب المتاجر وصلاحيات الحسابات وأسعار الاشتراكات",
 "Add store owner":"+ إضافة مالك متجر",
 "Total stores":"إجمالي المتاجر",
 "Active stores":"المتاجر النشطة",
 "Suspended stores":"المتاجر الموقوفة",
 "Paid-plan stores":"المتاجر ذات الباقات المدفوعة",
 "Subscription plan pricing":"أسعار باقات الاشتراك",
 "Set public pricing and descriptions. The free plan is permanent for the first 20 stores.":"حدد أسعار الباقات وأوصافها. الباقة المجانية دائمة، والباقات المدفوعة بتتاخد دفعة واحدة.",
 "free plan":"باقة مجانية",
 "Plan label":"اسم الباقة",
 "Plan name":"اسم الباقة",
 "Plan price (EGP)":"سعر الباقة (جنيه)",
 
 "Description":"الوصف",
 "Limits: ":"الحدود: ",
 " products · ":" منتجات · ",
 " orders/month":" طلب شهريًا",
 "Inventory: ":"المخزون: ",
 " · Analytics: ":" · التحليلات: ",
 " · Customization: ":" · التخصيص: ",
 " · Support: ":" · الدعم: ",
 "Top priority":"أولوية قصوى",
 "Priority":"أولوية",
 "Standard":"عادي",
 "Show on public pricing page":"إظهار في صفحة الأسعار",
 "Save plan settings":"حفظ إعدادات الباقات",
 "Platform payment destinations":"وسائل الدفع الخاصة بالمنصة",
 "These details are reserved for subscription renewals. They are not shown on merchant storefronts.":"هذه البيانات مخصصة لتجديد الاشتراكات فقط ولا تظهر في متاجر العملاء.",
 "All mobile wallets · Vodafone / Etisalat / Orange / WE Pay":"جميع المحافظ الإلكترونية · فودافون / اتصالات / أورنج / WE Pay",
 "InstaPay address":"عنوان إنستاباي",
 "Telda username":"اسم مستخدم تلدا",
 "Save payment details":"حفظ بيانات الدفع",
 "Connect Telegram approval bot":"ربط بوت موافقات تيليجرام",
 "Store accounts":"حسابات المتاجر",
 "Change plans, suspend access or permanently remove an account.":"تغيير الباقات أو إيقاف الوصول أو حذف الحساب نهائيًا.",
 "Refresh":"تحديث",
 "Store / Owner":"المتجر / المالك",
 "Email":"البريد الإلكتروني",
 "Plan":"الباقة",
 "Status":"الحالة",
 "Products":"المنتجات",
 "Orders":"الطلبات",
 
 
 
 
 "Suspend":"إيقاف",
 "Activate":"تفعيل",
 "Remove":"حذف",
 "The free plan is permanent and capped at the first 20 stores. Paid plans are a single payment: nothing renews automatically and there is no trial period. Paid plan changes use the secure BAYNZO checkout; requests reach the administrator after payment verification.":"الباقة المجانية دائمة ومن غير مدة. تليها مهلة سماح خمسة أيام. تغيير الباقات المدفوعة يتم عبر بوابة BAYNZO الآمنة، ويصل طلب الموافقة للإدارة بعد التحقق من الدفع.",
 "No store accounts yet.":"لا توجد حسابات متاجر حتى الآن.",
 "Sign out":"تسجيل الخروج",
 "SUPER ADMIN":"المدير الأعلى",
 "NIGHTSHIFT · SECURE COMMAND":"نايت شيفت · مركز تحكم آمن",
 "CONTROL SYSTEM ONLINE":"نظام التحكم يعمل",
 "SUPER ADMIN ACCESS":"صلاحية المدير الأعلى",
 "SYSTEM OVERVIEW":"نظرة عامة على النظام",
 "COMMAND MENU":"قائمة التحكم",
 "All mobile wallets":"جميع المحافظ الإلكترونية",
 "Save price":"حفظ السعر",
 "Change plans":"تغيير الباقات",
 "No store accounts yet.":"لا توجد حسابات متاجر حتى الآن."
});

Object.assign(translations,{
 "Open BAYNZO assistant":"افتح مساعد BAYNZO",
 "BAYNZO assistant":"مساعد BAYNZO",
 "We're here to help":"موجودين لمساعدة حضرتك",
 "Close":"إغلاق",
 "Your name (optional)":"اسمك (اختياري)",
 "Email for our reply (optional)":"بريدك للرد عليك (اختياري)",
 "Hello 👋 Ask about plans, subscriptions, or anything about the platform.":"أهلًا بحضرتك 👋 اسأل عن الباقات أو الاشتراك أو أي تفاصيل تخص المنصة.",
 "Type your question...":"اكتب سؤالك هنا...",
 "Support email":"بريد الدعم",
 "You":"أنت",
 "Assistant":"المساعد",
 "Customer support":"خدمة العملاء"
});


/* Complete Arabic-to-English labels for screens rendered after login and in checkout. */
Object.assign(translations,{
 "افتح مساعد BAYNZO":"Open BAYNZO assistant","مساعد BAYNZO":"BAYNZO assistant","موجودين لمساعدة حضرتك":"We're here to help","اسمك (اختياري)":"Your name (optional)","بريدك للرد عليك (اختياري)":"Email for our reply (optional)","أهلًا بحضرتك 👋 اسأل عن الباقات أو الاشتراك أو أي تفاصيل تخص المنصة.":"Hello 👋 Ask about plans, subscriptions, or anything about the platform.","اكتب سؤالك هنا...":"Type your question...","المساعد الآلي يحوّل الأسئلة غير المؤكدة لخدمة العملاء":"The automated assistant forwards uncertain questions to customer support","بريد الدعم":"Support email","أنت":"You","المساعد":"Assistant","خدمة العملاء":"Customer support","زائر الموقع":"Website visitor","تعذر إرسال الرسالة الآن. برجاء المحاولة بعد قليل.":"Unable to send your message right now. Please try again shortly.",
 "نسيت كلمة المرور؟ عندك كود استعادة من إدارة المنصة؟":"Forgot your password? Have a recovery code from platform support?","تواصل مع إدارة المنصة واطلب كود استعادة لحساب متجرك. الكود صالح لمدة 15 دقيقة ويستخدم مرة واحدة.":"Contact platform support to request a recovery code for your store account. The code is valid for 15 minutes and can only be used once.","البريد الإلكتروني للحساب":"Account email address","كود الاستعادة المكوّن من 8 أرقام":"8-digit recovery code","كلمة المرور الجديدة (8 أحرف على الأقل)":"New password (at least 8 characters)","تغيير كلمة المرور":"Change password","جاري التحقق...":"Verifying...","تم إرسال طلب الباقة للإدارة.":"Your plan request has been sent to the administrator.","تم تحديث كلمة المرور.":"Password updated.",
 "اشتراك المتجر متوقف مؤقتًا":"Store subscription temporarily suspended","المتجر ":"Store "," متوقف لحين مراجعة طلب التجديد. يمكنك إرسال إثبات التحويل من هنا.":" is paused while the renewal request is reviewed. You can submit your transfer proof here.","انتهى الاشتراك في: ":"Subscription ended on: ","طلب تجديد الاشتراك":"Request subscription renewal","تسجيل الخروج":"Sign out",
 "أهلًا بيك في BAYNZO 👋":"Welcome to BAYNZO 👋","دي لوحة التحكم الخاصة بمتجرك. هنمشي مع بعض على أهم الأجزاء عشان تبدأ بسرعة.":"This is your store dashboard. We'll walk through the key sections to help you get started.","أضف منتجاتك":"Add your products","من قسم المنتجات اضغط إضافة منتج، واكتب الاسم والسعر والكمية والوصف والصورة. تقدر تعدّل أو تحذف المنتج بعد كده.":"Open Products, select Add product, and enter its name, price, quantity, description, and image. You can edit or delete it later.","تابع طلبات العملاء":"Track customer orders","أي طلب يوصلك من واجهة متجرك هيظهر هنا. راجع بيانات العميل والعنوان وطريقة الدفع، وحدّث حالة الطلب أول بأول.":"Orders placed through your storefront appear here. Review customer details, address, and payment method, then keep the order status up to date.","جهّز واجهة متجرك":"Set up your storefront","من إعدادات المتجر غيّر الاسم والرابط والوصف ورقم واتساب ورسوم التوصيل والثيم المتاح في باقتك.":"In Store settings, update your name, URL, description, WhatsApp number, delivery fee, and the theme available on your plan.","شارك رابط متجرك واعرف باقتك":"Share your store and review your plan","انسخ رابط المتجر وشاركه مع العملاء. ومن صفحة الباقات والمميزات تقدر تقارن حدود ومميزات كل باقة.":"Copy your store link and share it with customers. Compare plan limits and features on the Plans page.","دليل البداية":"Getting started guide","تخطي الدليل":"Skip guide","ابدأ استخدام متجرك":"Start using your store","التالي":"Next",
 "جاري تحميل الباقات وطلباتك...":"Loading plans and your requests...","غير محدود":"Unlimited","غير محدد":"Not specified","قيد المراجعة":"Under review","تمت الموافقة":"Approved","مرفوض":"Rejected","الباقات ومميزاتها":"Plans and features","اختار الباقة المناسبة وابعث طلب تغيير للإدارة من نفس الصفحة.":"Choose a plan and send a change request to the administrator from this page.","عندك طلب تغيير باقة قيد المراجعة. هتقدر تبعت طلب جديد بعد ما الإدارة تراجع الطلب الحالي.":"You have a plan-change request under review. You can send another request after the current one has been reviewed.","عندك عملية دفع غير مكتملة":"You have an incomplete payment","الباقة: ":"Plan: ","المبلغ: ":"Amount: ","استكمال الدفع":"Continue payment","باقتك الحالية":"Your current plan","باقة متاحة":"Available plan","عدد المنتجات: ":"Products: ","الطلبات شهريًا: ":"Monthly orders: ","الثيمات: ":"Themes: ","إدارة المخزون: ":"Inventory management: ","التحليلات: ":"Analytics: ","التخصيص: ":"Customization: ","الدعم: ":"Support: ","أساسية":"Basic","متقدمة":"Advanced","أساسي":"Basic","متقدم":"Advanced","كامل":"Full","أولوية":"Priority","عادي":"Standard","مجانية دائمة":"Free plan","تواصل مع الإدارة":"Contact administration","الباقة المجانية دائمة ومن غير مدة.":"The free plan is permanent.","اشتراك":"subscription","اطلب هذه الباقة":"Request this plan","متابعة طلبات تغيير الباقة":"Plan change request history","تغيير الباقة لا يتم إلا بعد مراجعة الإدارة والموافقة على الطلب.":"Plan changes take effect only after administrative review and approval.","تعذر تحميل الباقات أو طلبات التغيير: ":"Unable to load plans or change requests: ",
 "تأكيد اختيار الباقة":"Confirm plan selection","الباقة المختارة: ":"Selected plan: ","المبلغ المطلوب: ":"Amount due: ","هتنتقل لموقع الدفع الآمن، والمبلغ هيكون محدد تلقائيًا ومش هتقدر تغيره. طلب تغيير الباقة هيوصل للإدارة بعد تأكيد التحويل.":"You will be redirected to the secure payment site. The amount will be prefilled and cannot be changed. Your plan-change request will reach the administrator after the transfer is confirmed.","دي باقة بدون رسوم، وهيتبعت طلبها للإدارة مباشرة.":"This plan has no fee; your request will be sent directly to the administrator.","ملاحظة (اختياري)":"Note (optional)","اكتب أي تفاصيل تحب توضحها":"Add any details you would like to share","الانتقال للدفع":"Proceed to payment","إرسال طلب الباقة":"Send plan request","جاري تجهيز رابط الدفع...":"Preparing payment link...","جاري إرسال الطلب...":"Sending request...","تم إرسال طلب الباقة للإدارة.":"Your plan request has been sent to the administrator.",
 "جاري تحميل بيانات الاشتراك...":"Loading subscription details...","الاشتراك والتجديد":"Subscription and renewal","تابع اشتراك متجرك وابعث طلب التجديد من هنا.":"Track your store subscription and request renewal here.","اشتراكك الحالي":"Your current subscription","السعر الشهري":"Monthly price","حالة الاشتراك":"Subscription status","تاريخ الانتهاء: ":"End date: ","طرق الدفع المتاحة:":"Available payment methods:","محفظة الموبايل: ":"Mobile wallet: ","غير متاحة":"Unavailable","غير متاح":"Unavailable","آخر طلب تجديد":"Latest renewal request","لا توجد طلبات تجديد سابقة.":"No previous renewal requests.","تعذر تحميل بيانات الاشتراك: ":"Unable to load subscription details: ",
 "الطلبات":"Orders","كل بيانات العميل والعنوان والدفع وتفاصيل المنتجات.":"Customer, address, payment, and product details.","تحديث":"Refresh","اسم العميل":"Customer name","رقم الهاتف الأساسي":"Primary phone number","رقم احتياطي":"Alternate phone","المحافظة والمنطقة":"Governorate and district","عنوان التوصيل":"Delivery address","المنتجات":"Products","طريقة الدفع":"Payment method","حالة الدفع":"Payment status","ملاحظات":"Notes","فتح موقع العميل على الخريطة ↗":"Open customer location on map ↗","تحديث حالة الطلب":"Update order status","مراسلة العميل واتساب":"Message customer on WhatsApp","لا توجد طلبات حتى الآن.":"No orders yet.","إعدادات المتجر":"Store settings","اسم المتجر":"Store name","رابط المتجر":"Store URL","وصف المتجر":"Store description","رقم التواصل":"Contact number","رقم واتساب لاستقبال استفسارات ودفع العملاء":"WhatsApp number for customer questions and payments","ثيم واجهة المتجر":"Storefront theme","الثيمات الأعلى تظهر مقفولة، ويمكن فتحها بالترقية إلى الباقة المطلوبة.":"Higher-tier themes are locked and can be unlocked by upgrading your plan.","تعليمات التحويل للعميل":"Transfer instructions for customers","اسم المحفظة أو البنك وطريقة التحويل":"Wallet or bank name and transfer instructions","رسوم التوصيل (جنيه)":"Delivery fee (EGP)","حفظ الإعدادات":"Save settings",
 "المتجر غير متاح":"Store unavailable","العودة للرئيسية":"Back to home",
 "متاح":"Available","لا توجد منتجات متاحة حاليًا.":"No products are currently available.","تسوق سهل وآمن":"Easy and secure shopping","المتجر الرسمي":"Official store","تشكيلة المتجر":"Store collection","اختار اللي يناسب حضرتك":"Browse products","أضف للسلة +":"Add to cart +","منتج متاح":"products available","وصلت للكمية المتاحة من المنتج":"You have reached the available stock for this product","سلة المشتريات":"Shopping cart","مراجعة طلب حضرتك":"Review your order","حذف":"Remove","إجمالي المنتجات":"Products subtotal","متابعة لإتمام الطلب":"Continue to checkout","الخطوة الأخيرة":"Final step","بيانات التوصيل والدفع":"Delivery and payment details","اكتب بيانات حضرتك عشان المتجر يقدر يوصّل طلب حضرتك.":"Enter your details so the store can deliver your order.","التوصيل":"Delivery","الإجمالي":"Total","الاسم بالكامل *":"Full name *","اسم المستلم":"Recipient name","رقم الموبايل الأساسي *":"Primary phone number *","01xxxxxxxxx":"01xxxxxxxxx","رقم احتياطي (اختياري)":"Alternate phone (optional)","رقم بديل للتواصل":"Alternative contact number","المحافظة *":"Governorate *","اختار المحافظة":"Select governorate","المنطقة / المدينة *":"District / city *","اختار المحافظة أولًا":"Select a governorate first","العنوان بالتفصيل ورقم العقار والدور *":"Full address, building and floor *","الشارع، رقم العمارة، الدور، علامة مميزة...":"Street, building number, floor, and nearby landmark...","تحديد موقعي تلقائيًا":"Use my current location","اختياري — يمكن لحضرتك إكمال العنوان يدويًا":"Optional — you can enter your address manually","ملاحظات للمتجر (اختياري)":"Notes for the store (optional)","وقت مناسب للتوصيل أو تفاصيل إضافية":"Preferred delivery time or additional details","الدفع عند الاستلام":"Cash on delivery","ادفع بعد وصول الطلب":"Pay when your order arrives","تحويل عبر واتساب":"Transfer via WhatsApp","تواصل مع المتجر لتأكيد التحويل":"Contact the store to confirm the transfer","لو اخترت التحويل، حضرتك هتتواصل مع المتجر عبر واتساب لتأكيد طريقة الدفع.":"If you choose a transfer, contact the store on WhatsApp to confirm payment.","تأكيد الطلب":"Place order","تأكيد الطلب · ":"Place order · ","جاري إرسال الطلب...":"Submitting order...","تم استلام طلب حضرتك":"Order received","طلب حضرتك وصل للمتجر بنجاح":"Your order has been sent to the store","العودة للمتجر":"Return to store","لا توجد منتجات بعد. أضف أول منتج ليك.":"No products yet. Add your first product.","المخزون: ":"Stock: ","تعديل":"Edit","حفظ التغييرات":"Save changes","جاري حفظ التغييرات...":"Saving changes...","تم حفظ الإعدادات":"Settings saved",
 "غير مدفوع":"Unpaid","بانتظار التحويل":"Awaiting transfer","مدفوع":"Paid","مسترد":"Refunded","استرداد مسجل (بدون تحويل)":"Refund recorded (no money moved)","قيد مراجعة الدفع":"Payment under review","تم قبول التجديد":"Renewal approved","طلب التجديد مرفوض":"Renewal rejected","تعذر إرسال إشعار الإدارة":"Unable to send admin notification","طلب":"Request","طلب #":"Order #","قيد التجهيز":"Preparing","تم الشحن":"Shipped","مكتمل":"Completed","ملغي":"Cancelled","جديد":"New","مؤكد":"Confirmed",
 "مركز الدعم":"Support center","الدعم":"Support","اكتب رسالتك":"Write your message","إرسال":"Send","تم إرسال الرسالة":"Message sent","لا توجد محادثات":"No conversations","إغلاق":"Close"
});


/* Admin, billing, support-agent and customer-support screens. */
Object.assign(translations,{
 "مساحة محمية":"Protected area","إدارة المنصة":"Platform administration","سجّل الدخول بحساب الإدارة المنفصل.":"Sign in with the separate administrator account.","دخول آمن":"Secure sign in","نسيت البريد أو كلمة المرور؟ استعادة عبر تيليجرام":"Forgot your email or password? Recover through Telegram","← العودة للرئيسية":"← Back to home","هنبعت كود صالح لمدة 5 دقائق إلى شات الإدارة على تيليجرام.":"A code valid for 5 minutes will be sent to the admin Telegram chat.","إرسال كود التحقق":"Send verification code","كود تيليجرام":"Telegram code","البريد الجديد":"New email address","تحديث بيانات الإدارة":"Update admin credentials","تم إرسال الكود إلى تيليجرام.":"The code was sent to Telegram.","يمكنك تسجيل الدخول الآن.":"You can sign in now.","الذهبي الملكي":"Royal gold","البنفسجي السيبراني":"Cyber purple","الأحمر الدموي":"Crimson red","الأخضر":"Green","الأزرق الجليدي":"Ice blue","الوردي":"Pink","الشعار الذهبي":"Gold emblem","الشعار البنفسجي":"Purple emblem","الشعار الأحمر":"Red emblem","الشعار الأخضر":"Green emblem","الشعار الأزرق":"Blue emblem","الشعار الوردي":"Pink emblem",
 "المظهر":"Appearance","تخصيص المظهر":"Customize appearance","اختار الثيم والأيقونة، والتغيير هيظهر فورًا.":"Choose a theme and icon. Changes appear immediately.","اختار الثيم":"Choose theme","محدد حاليًا":"Currently selected","معاينة الثيم":"Theme preview","اختار لون الأيقونة":"Choose icon color","تم":"Done","فتح القائمة":"Open menu","قائمة التحكم":"Control menu","نظرة عامة":"Overview","الباقات والأسعار":"Plans and pricing","إعدادات الدفع":"Payment settings","حسابات المتاجر":"Store accounts","مراجعة المدفوعات":"Payment review","طلبات تغيير الباقة":"Plan change requests","خدمة العملاء":"Customer support","التحليل المالي":"Financial analytics","محادثات الموقع":"Website chats","موظفو الدعم":"Support staff","إضافة متجر":"Add store","إضافة مالك متجر":"Add store owner","حفظ الباقة":"Save plan","كود استعادة":"Recovery code","الباقة":"Plan","كود استعادة مؤقت":"Temporary recovery code","استعادة حساب متجر":"Store account recovery","صاحب الحساب: ":"Account owner: ","الكود صالح لمدة 15 دقيقة ويستخدم مرة واحدة. أرسله لصاحب الحساب بعد التأكد من هويته، ولا تشاركه مع أي شخص آخر.":"The code is valid for 15 minutes and can only be used once. Send it to the account owner after verifying their identity. Do not share it with anyone else.","نسخ الكود":"Copy code","إنشاء كود استعادة جديد لـ ":"Create a new recovery code for ","؟ أي كود سابق للحساب هيتوقف.":"? Any previous code for this account will be invalidated.","تأكيد تغيير باقة هذا المتجر إلى ":"Confirm changing this store's plan to ","؟":"?","تعذر تحديد حساب المتجر. حدّث الصفحة وحاول مرة أخرى.":"Unable to identify the store account. Refresh the page and try again.","جاري تغيير الباقة...":"Changing plan...","لم يتم تأكيد حفظ الباقة":"The plan save could not be confirmed","تم تحديث الباقة والسعر":"Plan and price updated",
 "بريد خدمة العملاء (يظهر كزر فقط)":"Customer support email (shown as a button only)","إرسال كود التحقق":"Send verification code","جاري إرسال الكود...":"Sending code...","تم إرسال الكود إلى تيليجرام.":"The code was sent to Telegram.","تم تحديث بيانات الإدارة.":"Admin credentials updated.","جاري تحميل بيانات الدفع...":"Loading payment details...","طريقة الدفع":"Payment method","محفظة موبايل":"Mobile wallet","رقم العملية / مرجع التحويل":"Transaction ID / transfer reference","أدخل مرجع التحويل بعد الدفع":"Enter the transfer reference after payment","إرسال طلب التجديد للمراجعة":"Submit renewal request for review","المبلغ المطلوب: ":"Amount due: ","محفظة الموبايل: ":"Mobile wallet: ","آخر طلب: ":"Latest request: ","حوّل المبلغ أولًا، ثم أرسل رقم العملية. لن يتجدد الاشتراك إلا بعد مراجعة الإدارة.":"Transfer the amount first, then submit the transaction ID. Your subscription will renew only after admin review.","جاري إرسال الطلب...":"Submitting request...","تم إرسال الطلب إلى الإدارة. ستظهر نتيجة المراجعة هنا.":"Your request was sent to the administrator. The review result will appear here.",
 "راجع الباقة المطلوبة ووافق أو ارفض الطلب.":"Review the requested plan and approve or reject the request.","جاري تحميل الطلبات...":"Loading requests...","الباقة الحالية":"Current plan","الباقة المطلوبة":"Requested plan","تاريخ الطلب: ":"Request date: ","ملاحظة العميل: ":"Customer note: ","ملاحظة الإدارة: ":"Admin note: ","ملاحظة للعميل (اختياري)":"Note to customer (optional)","الموافقة وتغيير الباقة":"Approve and change plan","رفض الطلب":"Reject request","لا توجد طلبات تغيير باقة حتى الآن.":"No plan-change requests yet.","تأكيد ":"Confirm ","موظفو خدمة العملاء":"Customer support staff","حسابات مستقلة للرد على التذاكر فقط، دون صلاحيات الباقات أو المدفوعات أو إدارة المتاجر.":"Separate accounts for replying to tickets only, without access to plans, payments, or store administration.","إضافة موظف دعم":"Add support staff member","اسم الموظف":"Staff member name","كلمة مرور مؤقتة (8 أحرف على الأقل)":"Temporary password (at least 8 characters)","إنشاء حساب الدعم":"Create support account","الحسابات الحالية":"Current accounts","جاري التحميل...":"Loading...","نشط":"Active","موقوف":"Suspended","بوابة الموظف":"Staff portal","إيقاف الحساب":"Suspend account","تفعيل الحساب":"Activate account","لم تتم إضافة موظفي دعم بعد.":"No support staff have been added yet.","دخول موظف الدعم":"Support staff sign in","استخدم بيانات حساب الدعم الذي أنشأه مدير المنصة.":"Use the support account credentials created by the platform administrator.","دخول":"Sign in","تذاكر العملاء":"Customer tickets","اختر تذكرة لعرض المحادثة والرد عليها.":"Select a ticket to view the conversation and reply.","مفتوحة":"Open","قيد العمل":"In progress","بانتظار العميل":"Waiting for customer","بانتظارك":"Waiting for you","تم الحل":"Resolved","لا توجد تذاكر دعم.":"No support tickets.","لا توجد تذاكر حتى الآن.":"No tickets yet.","PAYMENT REVIEW":"PAYMENT REVIEW","مراجعة طلبات الدفع والتجديد":"Review payment and renewal requests","طلبات تجديد الاشتراك وطلبات ترقية الباقات المدفوعة بعد التحقق من التحويل.":"Subscription renewal and paid-plan upgrade requests after transfer verification.","بانتظار مراجعة المدير":"Awaiting administrator review","الدفع متحقق":"Payment verified","انتهت صلاحية الدفع":"Payment expired","بانتظار تأكيد الدفع":"Awaiting payment confirmation","ترقية إلى ":"Upgrade to ","المبلغ المطلوب":"Amount due","مرجع الدفع":"Payment reference","تاريخ بدء الدفع: ":"Payment started: ","الموافقة وتطبيق الباقة والثيم":"Approve and apply plan and theme","تم التحقق من الدفع؛ لا يوجد طلب مراجعة معلق مرتبط به.":"Payment is verified; no pending review request is linked to it.","عملية الدفع مسجلة في النظام، ولن يتم تفعيل الباقة قبل التحقق من التحويل.":"The payment is recorded. The plan will not be activated until the transfer is verified.","طلبات دفع وتغيير الباقات":"Plan payment and change requests","طلبات تجديد الاشتراك":"Subscription renewal requests","لا توجد طلبات دفع حتى الآن.":"No payment requests yet.","تأكيد اعتماد الدفع وتطبيق الباقة والثيم؟":"Confirm payment approval and apply the plan and theme?","تأكيد رفض طلب تغيير الباقة؟":"Confirm rejection of the plan-change request?","تأكيد استلام المبلغ وتأكيد التجديد؟":"Confirm receipt of the payment and approve a 30-day renewal?","سبب الرفض (اختياري):":"Reason for rejection (optional):",
 "الإيرادات":"Revenue","المصروفات":"Expenses","صافي الربح":"Net profit","هامش الربح":"Profit margin","من إجمالي الإيرادات":"of total revenue","لا توجد مقارنة":"No comparison available","مقارنة بالشهر السابق":"compared with the previous month","الأداء الشهري":"Monthly performance","تسجيل مصروف":"Record expense","لا توجد بيانات مالية بعد.":"No financial data yet.","سجل الحركات المالية":"Financial transaction ledger","البيان":"Description","التصنيف":"Category","التاريخ":"Date","القيمة":"Amount","قيمة المصروف بالجنيه":"Expense amount in EGP","وصف المصروف":"Expense description","التصنيف: تشغيل / استضافة وخدمات / تسويق وإعلانات / عمولات ورسوم / أخرى":"Category: Operations / Hosting and services / Marketing and advertising / Commissions and fees / Other",
 "محادثات الموقع":"Website conversations","رسائل الزوار والعملاء والمحادثات التي حوّلها المساعد لخدمة العملاء.":"Visitor and customer messages, including conversations escalated by the assistant.","جاري تحميل المحادثات...":"Loading conversations...","يتطلب رد الإدارة":"Admin response required","لا توجد محادثات بعد.":"No conversations yet.","اكتب ردك للعميل":"Write your reply to the customer","إرسال الرد":"Send reply","إنهاء المحادثة":"End conversation","صندوق خدمة العملاء":"Customer support inbox","كل طلبات الدعم الواردة من أصحاب المتاجر.":"All support requests from store owners.","افتح تذكرة، تابع الردود، واحتفظ بكل محادثات الدعم في مكان واحد.":"Open a ticket, follow replies, and keep all support conversations in one place.","فتح طلب دعم جديد":"Open a new support ticket","عنوان المشكلة":"Issue title","اكتب عنوانًا واضحًا للمشكلة":"Enter a clear issue title","نوع الطلب":"Request type","استفسار عام":"General inquiry","الاشتراكات والفواتير":"Subscriptions and billing","مشكلة تقنية":"Technical issue","الحساب":"Account","اشرح المشكلة":"Describe the issue","إرسال إلى خدمة العملاء":"Send to customer support","تذاكر الدعم السابقة":"Previous support tickets","جاري تحميل التذاكر...":"Loading tickets...","جاري الإرسال...":"Sending...","تم إرسال التذكرة بنجاح.":"Ticket submitted successfully.","جاري فتح المحادثة...":"Opening conversation...","تم حل هذه التذكرة. افتح تذكرة جديدة إذا احتجت مساعدة أخرى.":"This ticket is resolved. Open a new ticket if you need further help.","ردك":"Your reply","الرد على العميل":"Reply to customer","اكتب ردًا واضحًا ومهنيًا...":"Write a clear and professional reply...","حالة التذكرة":"Ticket status","الأولوية":"Priority","عادية":"Normal","مهمة":"High","عاجلة":"Urgent","حفظ وإرسال الرد":"Save and send reply","الموافقة والتجديد":"Approve and renew","تاريخ الطلب":"Request date","المبلغ":"Amount","مرجع التحويل":"Transfer reference","تاريخ بدء الدفع":"Payment start date","تاريخ الطلب":"Request date","الطلبات والمدفوعات":"Requests and payments","المتجر / المالك":"Store / Owner","الحالة":"Status","الإجراءات":"Actions","لا توجد حسابات متاجر حتى الآن.":"No store accounts yet."
});


/* Egyptian governorates and commonly used districts in English checkout forms. */
Object.assign(translations,{
 "القاهرة":"Cairo","الجيزة":"Giza","الإسكندرية":"Alexandria","القليوبية":"Qalyubia","الشرقية":"Sharqia","الدقهلية":"Dakahlia","الغربية":"Gharbia","المنوفية":"Monufia","البحيرة":"Beheira","كفر الشيخ":"Kafr El Sheikh","دمياط":"Damietta","بورسعيد":"Port Said","الإسماعيلية":"Ismailia","السويس":"Suez","الفيوم":"Fayoum","بني سويف":"Beni Suef","المنيا":"Minya","أسيوط":"Assiut","سوهاج":"Sohag","قنا":"Qena","الأقصر":"Luxor","أسوان":"Aswan","البحر الأحمر":"Red Sea","الوادي الجديد":"New Valley","مطروح":"Matrouh","شمال سيناء":"North Sinai","جنوب سيناء":"South Sinai",
 "مدينة نصر":"Nasr City","مصر الجديدة":"Heliopolis","النزهة":"Nozha","المطار":"Airport","التجمع الأول":"First Settlement","التجمع الخامس":"Fifth Settlement","المعادي":"Maadi","حلوان":"Helwan","شبرا":"Shubra","العباسية":"Abbassia","وسط البلد":"Downtown","الزيتون":"Zeitoun","عين شمس":"Ain Shams","المطرية":"Matariya","السلام":"El Salam","المرج":"El Marg","الوايلي":"El Waily","البساتين":"Basatin","دار السلام":"Dar El Salam",
 "الدقي":"Dokki","المهندسين":"Mohandessin","العجوزة":"Agouza","الهرم":"Haram","فيصل":"Faisal","6 أكتوبر":"6th of October","الشيخ زايد":"Sheikh Zayed","حدائق الأهرام":"Pyramids Gardens","إمبابة":"Imbaba","بولاق الدكرور":"Bulaq El Dakrour","الوراق":"Warraq","أوسيم":"Oseem","الحوامدية":"Hawamdeya",
 "سيدي جابر":"Sidi Gaber","سموحة":"Smouha","محطة الرمل":"Raml Station","العجمي":"Agami","ميامي":"Miami","المندرة":"Mandara","المنتزه":"Montaza","برج العرب":"Borg El Arab","محرم بك":"Moharram Bek","العامرية":"Amreya","الإبراهيمية":"Ibrahimia",
 "بنها":"Banha","شبرا الخيمة":"Shubra El Kheima","قليوب":"Qalyub","القناطر الخيرية":"El Qanater El Khayreya","الخصوص":"El Khusus","الخانكة":"El Khanka","العبور":"Obour","قها":"Qaha","طوخ":"Toukh",
 "الزقازيق":"Zagazig","العاشر من رمضان":"10th of Ramadan","بلبيس":"Belbeis","منيا القمح":"Minya El Qamh","أبو حماد":"Abu Hammad","فاقوس":"Faqous","ههيا":"Hehya","ديرب نجم":"Deirb Negm",
 "المنصورة":"Mansoura","طلخا":"Talkha","ميت غمر":"Mit Ghamr","دكرنس":"Dekernes","أجا":"Aga","السنبلاوين":"El Senbellawein","بلقاس":"Belqas","شربين":"Sherbin",
 "طنطا":"Tanta","المحلة الكبرى":"El Mahalla El Kubra","كفر الزيات":"Kafr El Zayat","زفتى":"Zefta","السنطة":"El Santa","سمنود":"Samannoud","بسيون":"Basyoun",
 "شبين الكوم":"Shebin El Kom","منوف":"Menouf","أشمون":"Ashmoun","السادات":"Sadat City","قويسنا":"Quesna","الباجور":"El Bagour","تلا":"Tala","بركة السبع":"Berkat El Saba",
 "دمنهور":"Damanhour","كفر الدوار":"Kafr El Dawwar","رشيد":"Rosetta","إدكو":"Edku","أبو المطامير":"Abu El Matamir","حوش عيسى":"Hosh Essa","إيتاي البارود":"Itay El Barud",
 "دسوق":"Desouk","فوه":"Fouh","بلطيم":"Baltim","بيلا":"Biala","سيدي سالم":"Sidi Salem","الحامول":"El Hamoul",
 "دمياط الجديدة":"New Damietta","رأس البر":"Ras El Bar","فارسكور":"Faraskour","الزرقا":"El Zarqa","كفر سعد":"Kafr Saad",
 "حي الشرق":"El Sharq District","حي العرب":"El Arab District","حي المناخ":"El Manakh District","حي الضواحي":"El Dawahi District","حي الزهور":"El Zohour District","بورفؤاد":"Port Fouad",
 "فايد":"Fayed","القنطرة شرق":"East Qantara","القنطرة غرب":"West Qantara","التل الكبير":"El Tal El Kebir","أبو صوير":"Abu Suweir",
 "حي السويس":"Suez District","حي الأربعين":"Arbaeen District","عتاقة":"Ataqah","الجناين":"El Ganayen",
 "سنورس":"Sannuris","إطسا":"Itsa","طامية":"Tamia","أبشواي":"Ibshaway","ناصر":"Nasser","إهناسيا":"Ihnasia","ببا":"Biba","الفشن":"El Fashn","سمسطا":"Samasta",
 "ملوي":"Mallawi","مغاغة":"Maghagha","سمالوط":"Samalut","أبو قرقاص":"Abu Qurqas","بني مزار":"Beni Mazar",
 "ديروط":"Dayrout","القوصية":"El Qusiya","أبنوب":"Abnoub","منفلوط":"Manfalut","الفتح":"El Fath",
 "أخميم":"Akhmim","جرجا":"Girga","طهطا":"Tahta","البلينا":"El Balyana","المراغة":"El Maragha",
 "نجع حمادي":"Nag Hammadi","دشنا":"Deshna","قوص":"Qus","قفط":"Qift","أبو تشت":"Abu Tesht",
 "القرنة":"El Qurna","إسنا":"Esna","أرمنت":"Armant","البياضية":"El Bayadiya",
 "كوم أمبو":"Kom Ombo","إدفو":"Edfu","دراو":"Daraw","نصر النوبة":"Nasr El Nuba",
 "الغردقة":"Hurghada","سفاجا":"Safaga","القصير":"El Quseir","مرسى علم":"Marsa Alam","رأس غارب":"Ras Gharib",
 "الخارجة":"Kharga","الداخلة":"Dakhla","الفرافرة":"Farafra","باريس":"Paris Oasis",
 "مرسى مطروح":"Marsa Matrouh","العلمين":"El Alamein","سيدي عبد الرحمن":"Sidi Abdel Rahman","الضبعة":"El Dabaa","الحمام":"El Hammam","سيوة":"Siwa",
 "العريش":"El Arish","بئر العبد":"Bir El Abd","الشيخ زويد":"Sheikh Zuweid","رفح":"Rafah",
 "شرم الشيخ":"Sharm El Sheikh","دهب":"Dahab","نويبع":"Nuweiba","طابا":"Taba","الطور":"El Tor","سانت كاترين":"Saint Catherine"
});


/* Final common UI states, storefront trust labels, and order/payment statuses. */
Object.assign(translations,{
 "نشط":"Active","موقوف":"Suspended","مفتوحة":"Open","مغلقة":"Closed","قيد العمل":"In progress","بانتظار العميل":"Waiting for customer","بانتظارك":"Waiting for you","تم الحل":"Resolved","قيد المراجعة":"Under review","قيد مراجعة الدفع":"Payment under review","بانتظار المراجعة":"Awaiting review","تمت المراجعة":"Reviewed","قيد الانتظار":"Pending","قيد التجهيز":"Preparing","تم الشحن":"Shipped","مكتمل":"Completed","ملغي":"Cancelled","غير مدفوع":"Unpaid","بانتظار التحويل":"Awaiting transfer","مدفوع":"Paid","مسترد":"Refunded","استرداد مسجل (بدون تحويل)":"Refund recorded (no money moved)","فشل":"Failed","غير مطلوب/غير مسجل":"Not required / not recorded",
 "✓ طلب مباشر":"✓ Direct ordering","✓ دفع عند الاستلام":"✓ Cash on delivery","✓ متابعة عبر واتساب":"✓ WhatsApp support","اكتشف المنتجات واطلب بسهولة لحد باب البيت.":"Discover products and order easily for home delivery.","لا توجد منتجات متاحة حاليًا.":"No products are currently available.","متاح · ":"Available · ","منتج":"Product","منتجات":"Products","0 منتجات":"0 products","إجمالي ":"Total ","إجمالي المنتجات":"Products subtotal","للقطعة":"per item","لا توجد كمية إضافية":"No additional stock available","مراجعة طلب حضرتك":"Review your order","سلة المشتريات":"Shopping cart","متابعة لإتمام الطلب":"Continue to checkout","بيانات التوصيل والدفع":"Delivery and payment details","التوصيل":"Delivery","الإجمالي":"Total","المحافظة":"Governorate","المنطقة":"District","اختار المنطقة":"Select district","اختار المحافظة":"Select governorate","اختار المحافظة أولًا":"Select a governorate first","ملاحظات للمتجر":"Notes for the store","ملاحظات للمتجر (اختياري)":"Notes for the store (optional)","وقت مناسب للتوصيل أو تفاصيل إضافية":"Preferred delivery time or additional details","تواصل مع المتجر عبر واتساب لتأكيد طريقة الدفع.":"Contact the store via WhatsApp to confirm the payment method.","لو اخترت التحويل، حضرتك هتتواصل مع المتجر عبر واتساب لتأكيد طريقة الدفع.":"If you choose a transfer, contact the store on WhatsApp to confirm payment.","تم استلام طلب حضرتك":"Order received","طلب حضرتك وصل للمتجر بنجاح":"Your order has been sent to the store","وصلت للكمية المتاحة من المنتج":"You have reached the available stock for this product","الكمية المتاحة":"Available quantity","لا توجد طلبات حتى الآن.":"No orders yet.","لا توجد منتجات بعد. أضف أول منتج ليك.":"No products yet. Add your first product.","لا توجد تذاكر دعم.":"No support tickets.","لا توجد تذاكر حتى الآن.":"No tickets yet.","جاري فتح التذكرة...":"Opening ticket...","جاري فتح المحادثة...":"Opening conversation...","جاري تحميل التذاكر...":"Loading tickets...","جاري تحميل الطلبات...":"Loading orders...","جاري تحميل المحادثات...":"Loading conversations...","جاري تحميل التحليل...":"Loading analytics...","جاري حفظ التغييرات...":"Saving changes...","جاري إرسال...":"Sending...","تم الحفظ بنجاح":"Saved successfully","تم إرسال الطلب بنجاح":"Request submitted successfully","تعذر تحميل البيانات":"Unable to load data","تعذر إرسال الطلب":"Unable to submit request","إعادة المحاولة":"Try again","حاول مرة أخرى":"Try again","العودة للموقع":"Back to website","الموقع الرئيسي":"Main website","الباقة المجانية":"Free plan","الباقة الحالية للمتجر":"Current store plan","إضافة منتج":"Add product","إضافة أول منتج":"Add your first product","إجمالي الطلبات":"Total orders","الطلبات الجديدة":"New orders","المنتجات النشطة":"Active products","قيمة الطلبات":"Order value","رابط واجهة متجرك":"Your storefront link","شارك هذا الرابط مع عملائك.":"Share this link with your customers.","نسخ الرابط":"Copy link","المخزون":"Stock","المخزون: ":"Stock: ","الكمية":"Quantity","السعر":"Price","الوصف":"Description","الصورة":"Image","إضافة":"Add","حفظ":"Save","إلغاء":"Cancel","تأكيد":"Confirm","تأكيد الطلب":"Place order","العودة للمتجر":"Return to store",
 "الموافقة":"Approve","رفض":"Reject","تمت الموافقة":"Approved","مرفوض":"Rejected","تم رفض":"Rejected","تم التحقق من الدفع":"Payment verified","بانتظار التحقق من الدفع":"Awaiting payment verification","طلب التجديد مرفوض":"Renewal request rejected","تم قبول التجديد":"Renewal approved","تعذر إرسال إشعار الإدارة":"Unable to send administrator notification",
 "Enter a valid email address":"أدخل بريدًا إلكترونيًا صحيحًا.",
 "Please fill in this field":"يرجى ملء هذا الحقل.",
 "Payment details saved.":"تم حفظ بيانات الدفع.",
 "Saved successfully.":"تم الحفظ بنجاح.",
 "Something went wrong":"حدث خطأ غير متوقع. حاول مرة أخرى.",
 "Incorrect support email or password":"البريد الإلكتروني أو كلمة مرور الدعم غير صحيحة.",
 "Available stock":"الكمية المتاحة",
 "Product image URL (optional)":"رابط صورة المنتج (اختياري)",
 "Product name":"اسم المنتج",
 "Description":"الوصف",
 "Price (EGP)":"السعر (جنيه مصري)",
 "Save":"حفظ",
 "Cancel":"إلغاء",
 "Free plan":"الباقة المجانية",
 "Reply to previous message":"الرد على رسالة سابقة",
 "There is no comparison with the previous month":"لا تتوفر بيانات للمقارنة مع الشهر السابق.",
 "Edit product":"تعديل المنتج"
});

/* English-mode labels for navigation and headings that were missing from the table.
   Without them the toggle left these in Arabic, or spliced the words they contain. */
Object.assign(translations,{
 "الذكاء والأتمتة":"AI and automation","قاعدة معرفة المساعد":"Assistant knowledge base","الإجراءات الجماعية":"Bulk actions"
});

/* Merchant recovery-code entry on /login (8-digit code from platform support). */
Object.assign(translations,{
 "اكتب البريد الإلكتروني للحساب بشكل صحيح.":"Enter the account email address correctly.",
 "كود الاستعادة لازم يكون 8 أرقام.":"The recovery code must be 8 digits.",
 "كلمة المرور الجديدة لازم تكون 8 أحرف على الأقل.":"The new password must be at least 8 characters."
});

Object.assign(translations,{
 "Stopped accounts":"الحسابات الموقوفة",
 "كل حساب مش شغال بشكل طبيعي في مكان واحد: مؤرشف، محظور، موقوف من الإدارة، أو موقوف مؤقتًا. كل صف بيقول حالته وامتى اتوقف ومين وقفه وليه، وزرار استرجاع بيرجّع الحساب والمتجر لحالتهم الطبيعية.":"Every account that is not working normally in one place: archived, banned, suspended by the platform, or paused. Each row shows its state, when it was stopped, who stopped it and why, and one Restore action returns the account and its store.",
 "الاسترجاع مش بيعيد كتابة أي بيانات من اللقطة، فمفيش أي صف بيتكرر أو بيتكتب فوقه بيانات أحدث.":"Restore never writes anything back from the snapshot, so no row is duplicated and no newer data is overwritten.",
 "اتوقف في:":"Stopped on:",
 "اتأرشف في:":"Archived on:",
 "بواسطة:":"by:",
 "السبب:":"Reason:",

 "Archived accounts":"الحسابات المؤرشفة",
 "Banned":"محظور",
 "Suspended":"موقوف",
 "Paused":"موقوف مؤقتًا",
 "Stopped accounts list":"قائمة الحسابات الموقوفة",
 "Loading stopped accounts...":"جاري تحميل الحسابات الموقوفة...",
 "No stopped accounts right now.":"مفيش حسابات موقوفة حاليًا.",
 "Archive":"أرشفة",
 "Details":"تفاصيل",
 "Restore":"استرجاع",
 "Refresh list":"تحديث القائمة",
 "Archived":"مؤرشف",
 "Restored":"مسترجع",
 "Order items":"بنود الطلبات",
 "Invoices":"فواتير",
 "Tickets":"تذاكر",
 "Notifications":"إشعارات",
 "طلبات":"Orders",
 "Archived on:":"اتأرشف في:",
 "by:":"بواسطة:",
 "No archived accounts right now.":"مفيش حسابات مؤرشفة حاليًا.",
 "Loading archived accounts...":"جاري تحميل الحسابات المؤرشفة...",
 "Archived accounts list":"قائمة الحسابات المؤرشفة",
 "كل حساب مؤرشف بيتوقف عن الدخول ومتجره بيوقف البيع، وكل بياناته بتفضل محفوظة. الاسترجاع بيرجّع الحساب والمتجر يبيعوا تاني.":"An archived account cannot sign in and its storefront stops selling, while all of its data stays saved. Restoring brings the account and the storefront back.",
 "اضغط تفاصيل عشان تشوف اللي محفوظ في اللقطة، واضغط استرجاع عشان ترجّع الحساب.":"Open Details to see what the snapshot kept, and Restore to bring the account back.",
 "اللقطة محفوظة فيها نسخة من بيانات الحساب والمتجر: المنتجات والطلبات وبنود الطلبات والدعم والفواتير والإشعارات والتقييمات. مفيش أي حاجة اتحذفت.":"The snapshot keeps a copy of the account and store rows: products, orders, order items, support, invoices, notifications and feedback. Nothing was deleted."
});



/* Additive rows for the language sweep: one string, both sides. See src/ui-strings.js. */
Object.assign(translations,extraTranslations);

let uiTranslator={lang:"",index:null};
function uiIndex(){
 const lang=getLanguage();
 if(uiTranslator.lang!==lang||!uiTranslator.index)uiTranslator={lang,index:buildDictionary(translations,lang)};
 return uiTranslator.index;
}
/* Exact-table translation: a whole text node or nothing. Marked data-verbatim subtrees
   (server messages, customer data) are skipped, so a message the backend wrote is never
   rewritten word by word. */
function translateUI(){
 const lang=getLanguage(),index=uiIndex();
 translateDocument(document.body,index);
 document.documentElement.lang=lang;document.documentElement.dir=lang==="ar"?"rtl":"ltr";
 document.querySelectorAll("#mashro3ChatPanel,[dir=\"rtl\"]").forEach(el=>el.dir=lang==="ar"?"rtl":"ltr");
}
let uiTranslationObserver;
function addLanguageControl(){
 if(!document.querySelector("#languageToggle")){document.body.insertAdjacentHTML("beforeend",languageControl());}
 const b=document.querySelector("#languageToggle");if(b)b.onclick=()=>{localStorage.setItem("mashro3_language",getLanguage()==="en"?"ar":"en");location.reload()};
 translateUI();
 if(!uiTranslationObserver){
  uiTranslationObserver=new MutationObserver(()=>translateUI());
  uiTranslationObserver.observe(document.body,{subtree:true,childList:true,characterData:true});
 }
}

function mountPublicChat(){
 const old=document.querySelector("#mashro3ChatRoot");if(old)old.remove();
 const root=document.createElement("div");root.id="mashro3ChatRoot";root.innerHTML='<div class="m3-chat-actions"><button class="m3-chat-launch" id="m3ChatLaunch" aria-label="افتح مساعد BAYNZO"><span class="m3-chat-orbit"></span><span class="m3-chat-glyph">✦</span><span class="m3-chat-ping"></span></button><button class="m3-chat-language" id="m3ChatLanguage" type="button" aria-label="Change language" title="Change language"><span aria-hidden="true">文A</span></button></div><section class="m3-chat-panel" id="m3ChatPanel" dir="rtl" hidden><header><div><b>مساعد BAYNZO</b><small id="m3ChatStatus">موجودين لمساعدة حضرتك</small></div><button type="button" id="m3ChatClose" aria-label="إغلاق">×</button></header><div class="m3-chat-profile" id="m3ChatProfile"><input id="m3ChatName" maxlength="80" placeholder="اسمك (اختياري)"><input id="m3ChatEmail" type="email" maxlength="160" placeholder="بريدك للرد عليك (اختياري)"></div><div class="m3-chat-body" id="m3ChatBody"><div class="m3-chat-welcome">أهلًا بحضرتك 👋 اسأل عن الباقات أو الاشتراك أو أي تفاصيل تخص المنصة.</div></div><form id="m3ChatForm" class="m3-chat-form"><input name="message" maxlength="2000" placeholder="اكتب سؤالك هنا..." required><button aria-label="إرسال">➤</button></form><div class="m3-chat-foot">المساعد الآلي يحوّل الأسئلة غير المؤكدة لخدمة العملاء</div><a class="m3-chat-mail" id="m3ChatSupportMail" hidden>راسل الدعم على البريد</a></section>';
 document.body.append(root);
 const panel=root.querySelector("#m3ChatPanel"),body=root.querySelector("#m3ChatBody"),form=root.querySelector("#m3ChatForm"),launch=root.querySelector("#m3ChatLaunch"),profile=root.querySelector("#m3ChatProfile"),supportMail=root.querySelector("#m3ChatSupportMail"),statusLine=root.querySelector("#m3ChatStatus");
 const chatLanguage=root.querySelector("#m3ChatLanguage");if(chatLanguage){chatLanguage.textContent=getLanguage()==="ar"?"文A":"عربي";chatLanguage.title=getLanguage()==="ar"?"Switch to English":"التبديل إلى العربية";chatLanguage.onclick=()=>{localStorage.setItem("mashro3_language",getLanguage()==="en"?"ar":"en");location.reload()};}
 const key="mashro3_public_chat_v1";let session=null,busy=false,chatAvailable=true;
 try{session=JSON.parse(localStorage.getItem(key)||"null")}catch{}
 if(session)profile.hidden=true;
 const add=(sender,message)=>{const item=document.createElement("article");item.className="m3-chat-msg "+sender;const who=sender==="mine"?"أنت":sender==="bot"?"المساعد":"خدمة العملاء";item.innerHTML='<small>'+who+'</small><p>'+esc(message)+'</p>';body.append(item);body.scrollTop=body.scrollHeight};
 const draw=messages=>{body.innerHTML="";(messages||[]).forEach(m=>add(m.sender_type==="customer"?"mine":m.sender_type==="admin"?"agent":"bot",m.message));};
 const applyAvailability=state=>{chatAvailable=state?.chat_available!==false;statusLine.textContent=chatAvailable?"موجودين لمساعدة حضرتك":"غير متاحين حاليًا";const input=form.elements.message,button=form.querySelector("button");input.disabled=!chatAvailable;button.disabled=!chatAvailable;input.placeholder=chatAvailable?"اكتب سؤالك هنا...":"الشات غير متاح حاليًا";};
 const refreshAvailability=async()=>{try{applyAvailability(await api("/api/chat-status"))}catch(e){}};
 const poll=async()=>{if(!session)return;try{const d=await api("/api/public/chat?chat_id="+encodeURIComponent(session.chat_id)+"&token="+encodeURIComponent(session.token));draw(d.messages);if(d.availability)applyAvailability(d.availability)}catch(e){}};
 const loadContact=async()=>{try{const contact=await api("/api/public/support-contact");if(contact.support_email){supportMail.href="mailto:"+contact.support_email;supportMail.hidden=false}}catch(e){}};
 const send=async message=>{
  if(busy)return;if(!chatAvailable){add("bot","الإدارة غير متاحة حاليًا. يمكن لحضرتك إرسال رسالتك لاحقًا.");return}busy=true;form.querySelector("button").disabled=true;
  try{
   if(!session){
    const name=root.querySelector("#m3ChatName").value.trim()||"زائر الموقع";const email=root.querySelector("#m3ChatEmail").value.trim();
    const d=await api("/api/public/chat",{method:"POST",body:JSON.stringify({action:"start",name,email,message})});
    session={chat_id:d.chat_id,token:d.token};localStorage.setItem(key,JSON.stringify(session));profile.hidden=true;await poll();
   }else{
    await api("/api/public/chat",{method:"POST",body:JSON.stringify({action:"reply",chat_id:session.chat_id,token:session.token,message})});await poll();
   }
  }catch(e){add("bot","تعذر إرسال الرسالة الآن. برجاء المحاولة بعد قليل.")}
  finally{busy=false;form.querySelector("button").disabled=!chatAvailable}
 };
 launch.onclick=()=>{panel.hidden=!panel.hidden;if(!panel.hidden){poll();refreshAvailability();loadContact()}};
 root.querySelector("#m3ChatClose").onclick=()=>panel.hidden=true;
 form.onsubmit=e=>{e.preventDefault();const input=form.elements.message,message=input.value.trim();if(!message)return;add("mine",message);input.value="";send(message)};
 if(window.__m3ChatTimer)clearInterval(window.__m3ChatTimer);
 window.__m3ChatTimer=setInterval(()=>{if(!panel.hidden){poll();refreshAvailability()}},7000);
 refreshAvailability();
}

function shell(content){
 // A merchant storefront themes its own cart and checkout modals too, and those
 // are appended to <body>, outside .store-shell. Record the merchant's theme on
 // <body> so the shared modal surface can pick it up, and clear it elsewhere.
 const storeTheme=/class="store-shell theme-([a-z0-9-]+)"/.exec(content);
 if(storeTheme)document.body.dataset.storeTheme=storeTheme[1];else delete document.body.dataset.storeTheme;
 app.innerHTML=content;addLanguageControl();mountAnalyticsConsent();if(!location.pathname.startsWith('/admin')&&!location.pathname.startsWith('/support-agent'))mountPublicChat();mountSiteFooter()}
/* Every public page carries the policy links. The footer is mounted here rather than
   repeated in each template, so a new public screen cannot ship without them. Pages
   that already render their own footer (the policy pages, and a merchant's themed
   storefront) are left alone. */
let supportContactCache=null;
async function getSupportContact(){
 if(supportContactCache)return supportContactCache;
 try{supportContactCache=await api("/api/public/support-contact")}catch{supportContactCache={support_email:SUPPORT_EMAIL_FALLBACK}}
 return supportContactCache;
}
async function mountSiteFooter(){
 const publicPage=!location.pathname.startsWith("/admin")&&!location.pathname.startsWith("/support-agent")&&!location.pathname.startsWith("/dashboard")&&!location.pathname.startsWith("/s/");
 if(!publicPage||document.querySelector(".site-footer"))return;
 const contact=await getSupportContact();
 const holder=document.createElement("div");holder.innerHTML=siteFooter(getLanguage(),{email:contact.support_email,whatsapp:contact.support_whatsapp});
 app.append(holder.firstElementChild);
}
function header(){const ar=getLanguage()==="ar";return `<header class="top wrap landing-top"><a class="brand baynzo-brand" href="/"><img class="brand-icon" src="/baynzo-mark.svg" alt="BAYNZO"><span class="brand-word">BAYNZO</span></a><button class="landing-menu-toggle" id="landingMenuToggle" type="button" aria-controls="landingNav" aria-expanded="false">${ar?"القائمة":"Menu"}</button><nav class="nav landing-nav" id="landingNav"><a href="#features">${ar?"المميزات":"Features"}</a><a href="#order-flow">${ar?"طريقة الطلب":"How it works"}</a><a href="#pricing">${ar?"الأسعار":"Pricing"}</a><a href="/login">${ar?"تسجيل الدخول":"Sign in"}</a><a class="btn" href="/register">${ar?"ابدأ مجانًا":"Start for free"}</a></nav></header>`}
function mountLandingNavigation(){
 const button=$("#landingMenuToggle"),nav=$("#landingNav");if(!button||!nav)return;
 const close=(restore=false)=>{nav.classList.remove("open");button.setAttribute("aria-expanded","false");if(restore)button.focus()};
 button.addEventListener("click",()=>{const open=!nav.classList.contains("open");nav.classList.toggle("open",open);button.setAttribute("aria-expanded",open?"true":"false")});
 nav.addEventListener("click",event=>{if(event.target.closest("a"))close()});
 document.addEventListener("pointerdown",event=>{if(nav.classList.contains("open")&&!nav.contains(event.target)&&!button.contains(event.target))close()});
 document.addEventListener("keydown",event=>{if(event.key==="Escape"&&nav.classList.contains("open"))close(true)});
}
function landing(){
 applySeasonalTheme();
 let pricing=[],discounts={discount_monthly_percent:0,discount_yearly_percent:30},catalog={features:[],groups:[],plan_copy:{},plan_order:[]};
 const pricingPromise=api("/api/plans").then(data=>{pricing=data.plans||[];discounts=data.discounts||discounts;catalog=data;return data}).catch(()=>({plans:[],discounts,features:[],groups:[],plan_copy:{},plan_order:[]}));
 const ar=getLanguage()==="ar";

 const copy=ar?{
  eyebrow:"متجر حضرتك الإلكتروني يبدأ من هنا",
  title:"اعمل متجر لمشروعك",accent:"واستقبل طلباتك أونلاين.",
  intro:"اعرض منتجاتك برابط باسم متجر حضرتك، والعميل يطلب من السلة وحضرتك تتابع الطلب والمخزون من لوحة واحدة.",
  cta:"أنشئ متجر حضرتك مجانًا",secondary:"شوف المتجر التجريبي",
  note:"من غير بطاقة دفع · ومن غير برمجة · جاهز في دقايق",
  priceNote:"الباقة المجانية من غير مدة. الباقات المدفوعة بتتاخد بدفعة واحدة، والمتجر بيفضل بتاع حضرتك.",
  preview:"مثال توضيحي",previewSub:"بيانات ومنتجات تجريبية — لا يتم إرسال طلب حقيقي من هذه المعاينة.",
  featuresEyebrow:"كل اللي مشروعك محتاجه",
  featuresTitle:"بيع أسهل. تنظيم أفضل. حضور أقوى.",
  stepsEyebrow:"ابدأ في خطوات بسيطة",stepsTitle:"من الفكرة لأول طلب",
  pricingEyebrow:"اختار اللي يناسب نموك",pricingTitle:"ابدأ مجانًا وكبّر براحتك",
  faqTitle:"أسئلة قبل ما تبدأ",
  foot:"متجر حضرتك الإلكتروني، بالطريقة اللي تناسب حضرتك."
 }:{
  eyebrow:"Your online store starts here",
  title:"Build your store",accent:"and receive orders online.",
  intro:"Show products through a branded store link. Customers order from the cart while you manage orders and inventory from one dashboard.",
  cta:"Create your free store",secondary:"See the shopping demo",
  note:"No payment card required · No coding · Ready in minutes",
  priceNote:"The free plan never expires. Paid plans are a single payment, and the store stays yours.",
  preview:"Illustrative demo",previewSub:"Sample products and data only — this preview cannot place a real order.",
  featuresEyebrow:"Everything your business needs",
  featuresTitle:"Easier selling. Better organization. A stronger presence.",
  stepsEyebrow:"A simple way to start",stepsTitle:"From idea to first order",
  pricingEyebrow:"Choose what fits your growth",pricingTitle:"Start free. Grow at your pace.",
  faqTitle:"A few things you may be wondering",
  foot:"Your online store, your way."
 };
 /* The pricing model is: a permanent free plan with no trial and no card, and
  * paid plans bought with a single payment. Nothing here prints a price of its
  * own: any amount comes from GET /api/plans, the same payload the pricing
  * cards use, and only when that payload carries the one-time price. */
 const heroPriceNote=plansList=>{
  const list=Array.isArray(plansList)?plansList:[];
  const once=list.filter(p=>p&&p.code!=="free"&&Number(p.one_time_price)>0).map(p=>Number(p.one_time_price));
  const from=once.length?Math.min(...once):0;
  if(ar)return "الباقة المجانية دائمة من غير تجربة."+(from?" والباقات المدفوعة بتتاخد بدفعة واحدة تبدأ من "+money(from)+".":" والباقات المدفوعة بتتاخد بدفعة واحدة.");
  return "The free plan is permanent with no trial."+(from?" Paid plans are a single payment starting at "+money(from)+".":" Paid plans are a single payment.");
 };
 const features=ar?[
  ["متجر إلكتروني برابط خاص","اعرض منتجاتك وصورها وأسعارها ووصفها في واجهة مرتبة باسم مشروعك، وشارك الرابط على فيسبوك وواتساب وإنستجرام."],
  ["سلة وطلب مباشر من العميل","العميل يختار المنتجات والكميات ويؤكد طلبه من متجر حضرتك مباشرة، من غير ما يحتاج يعمل حساب."],
  ["إدارة الطلبات من لوحة واحدة","شوف كل طلب وبيانات العميل والمنتجات المطلوبة، وحدّث حالة الطلب وتابع تنفيذه بسهولة."],
  ["إدارة المنتجات والمخزون","أضف المنتجات والصور والأسعار والوصف، وعدّل الكميات المتاحة عشان تقلل طلبات المنتجات اللي خلصت."],
  ["تفاصيل توصيل أوضح","استقبل رقم العميل والمحافظة والمنطقة والعنوان، مع إمكانية إرسال موقعه تلقائيًا على الخريطة."],
  ["الدفع عند الاستلام أو واتساب","وفّر الدفع عند الاستلام، أو خلي العميل يتواصل مع متجر حضرتك عبر واتساب لتأكيد التحويل."],
  ["تتبع حالة الطلب","العميل يقدر يرجع لصفحة تتبع الطلب ويعرف آخر تحديث بدل ما يفضل يسأل عن حالته."],
  ["تصميم يناسب هوية مشروعك","اختار من تصميمات المتجر المتاحة في باقتك، وعدّل اسم المتجر ووصفه وبيانات التواصل."],
  ["لوحة تحكم لصاحب المتجر","تابع المنتجات والطلبات وإعدادات المتجر واشتراكك من مكان واحد، من غير التعامل مع أكواد أو برمجة."]
 ]:[
  ["Your own online storefront","Showcase product photos, prices and descriptions in a branded store, then share its link on Facebook, WhatsApp and Instagram."],
  ["A cart customers can order from","Customers choose products and quantities and place orders directly — no customer account required."],
  ["One dashboard for every order","Review customer and product details, update order status and keep fulfilment organized."],
  ["Product and stock management","Add products, photos, prices and descriptions, then update available quantities as stock changes."],
  ["Clear delivery information","Collect customer phone, governorate, district and address, with optional location sharing."],
  ["Cash on delivery or WhatsApp transfer","Offer cash on delivery or let customers contact your store on WhatsApp to confirm a transfer."],
  ["Order status tracking","Customers can revisit the order-tracking page to check the latest status without repeatedly asking."],
  ["Store designs that fit your brand","Choose a storefront theme available on your plan and customize your store name, description and contact details."],
  ["A dashboard built for store owners","Manage products, orders, storefront settings and your subscription in one place — without coding."]
 ];
 const steps=ar?[
  ["١","جهّز متجر حضرتك","اختار اسم المتجر وشكله واكتب بيانات مشروعك."],
  ["٢","ضيف منتجاتك","ارفع الصور وحدد الأسعار والتفاصيل والكميات."],
  ["٣","شارك الرابط","خلي عملاءك يدخلوا يتصفحوا ويطلبوا بسهولة."]
 ]:[
  ["01","Set up your store","Choose your store name and look, then add your business details."],
  ["02","Add your products","Upload photos, set prices and add product details and stock."],
  ["03","Share your link","Invite customers to browse and place orders with ease."]
 ];
 const faq=ar?[
  ["هل محتاج خبرة في البرمجة؟","لا. تقدر تنشئ متجر حضرتك وتضيف المنتجات وتدير الطلبات من لوحة تحكم واضحة."],
  ["هل العميل محتاج يعمل حساب عشان يطلب؟","لا. العميل يقدر يتصفح المنتجات ويضيف للسلة ويكمل بيانات التوصيل ويأكد الطلب مباشرة."],
  ["إيه طرق الدفع المتاحة للعميل؟","الدفع عند الاستلام، أو التحويل بعد التواصل مع المتجر عبر واتساب. الدفع الإلكتروني بالبطاقة غير متاح حاليًا."],
  ["هل أقدر أتابع الطلبات؟","أيوه. كل طلب بيظهر في لوحة متجر حضرتك، والعميل يقدر يتابع حالته من صفحة تتبع الطلب."],
  ["هل الباقة المجانية دائمة؟","أيوه، الباقة المجانية دائمة ومن غير مدة: من غير بطاقة دفع، ومتاحة لأول 20 متجر. والباقات المدفوعة بتتاخد بدفعة واحدة."],
  ["إزاي العملاء يوصلوا لمتجري؟","كل متجر له رابط خاص، تحطه في البايو وتشاركه على واتساب وفيسبوك وإنستجرام."]
 ]:[
  ["Do I need coding experience?","No. Create your store, add products and manage orders from a straightforward dashboard."],
  ["Do customers need an account to order?","No. Customers can browse, add products to the cart, enter delivery details and place an order directly."],
  ["Which payment methods can customers use?","Cash on delivery, or a transfer confirmed with the store over WhatsApp. Card checkout is not currently available."],
  ["Can customers track their orders?","Yes. Orders appear in your dashboard, and customers can check their status on the order-tracking page."],
  ["Is there a free trial?","There is no timed trial. The free plan is permanent, with no card, for the first 20 stores. Paid plans are a single payment."],
  ["How do customers find my store?","Every store has its own link to share in your bio, on WhatsApp, Facebook and Instagram."]
 ];
 const featureIcons=["✧","↗","▤","◇","⌁","◈","◎","✦","▦"];
 const featureHtml=features.map((x,i)=>`<article class="card feature baynzo-feature"><div class="ico" aria-hidden="true">${featureIcons[i]}</div><h3>${x[0]}</h3><p>${x[1]}</p></article>`).join("");
 const stepHtml=steps.map(x=>`<article class="card baynzo-step"><span>${x[0]}</span><h3>${x[1]}</h3><p>${x[2]}</p></article>`).join("");
 const faqHtml=faq.map(x=>`<details class="baynzo-faq-item"><summary>${x[0]}</summary><p>${x[1]}</p></details>`).join("");
 const renderPricingHtml=(plansList,catalogData)=>renderPricingSection({plans:plansList,features:catalogData.features||[],groups:catalogData.groups||[],planCopy:catalogData.plan_copy||{},planOrder:catalogData.plan_order||[],lang:ar?"ar":"en",formatPrice:money});
 const pricingHtml=renderPricingHtml(pricing,catalog)||'<p class="muted small">جاري تحميل أسعار الباقات الحالية...</p>';
 shell(`<div id="publicSite" data-site-theme="none">${header()}<main class="wrap baynzo-landing">
 <section class="hero baynzo-hero"><div class="baynzo-hero-copy"><div class="eyebrow">${copy.eyebrow}</div><h1>${copy.title} <span class="gold">${copy.accent}</span></h1><p>${copy.intro}</p><div class="hero-actions"><a class="btn" href="/register">${copy.cta} →</a><a class="btn ghost" href="#store-demo">${copy.secondary}</a></div><div id="seasonalAccentSlot" class="seasonal-accent-slot" hidden></div><div class="baynzo-hero-note"><span>✓</span>${copy.note}</div><p class="baynzo-hero-price-note" id="heroPriceNote">${heroPriceNote(pricing)}</p></div><div class="mock baynzo-preview" id="store-demo"><div class="mock-head"><span>BAYNZO STORE</span><span class="preview-live">● ${ar?"مثال توضيحي":"ILLUSTRATIVE DEMO"}</span></div><div class="seasonal-artwork-panel" aria-hidden="true"><img id="seasonalArtwork" src="/seasonal-artwork/none.svg" alt=""></div><div class="baynzo-preview-store"><div class="baynzo-preview-heading"><div><small>${ar?"متجر تجريبي":"SAMPLE STORE"}</small><b>${ar?"اختار اللي بتحبه":"Find your favourites"}</b></div><span class="baynzo-preview-bag">▢</span></div><div class="baynzo-preview-categories"><span>${ar?"الكل":"All"}</span><span>${ar?"ملابس":"Fashion"}</span><span>${ar?"إكسسوارات":"Accessories"}</span><span>${ar?"هدايا":"Gifts"}</span></div><div class="baynzo-preview-products"><div><i>✦</i><b>${ar?"حقيبة تجريبية":"Sample tote bag"}</b><small>${ar?"249 ج.م · متاح":"EGP 249 · In stock"}</small></div><div><i>◇</i><b>${ar?"إكسسوار تجريبي":"Sample accessory"}</b><small>${ar?"189 ج.م · متاح":"EGP 189 · In stock"}</small></div></div><div class="baynzo-preview-checkout"><span>${ar?"حالة الطلب: تم الاستلام":"Order status: Received"}</span><b>${ar?"السلة · 1 منتج":"Cart · 1 item"} ↗</b></div></div><p class="muted small">${copy.previewSub}</p></div></section>
 ${seasonalOfferMarkup()}
 <section class="baynzo-benefit-strip"><span>✓ ${ar?"من غير برمجة":"No coding"}</span><span>✓ ${ar?"رابط خاص بمتجر حضرتك":"Your own store link"}</span><span>✓ ${ar?"باقة مجانية دائمة":"Free plan, no time limit"}</span></section>
 <section class="section" id="features"><div class="eyebrow">${copy.featuresEyebrow}</div><h2>${copy.featuresTitle}</h2><div class="features baynzo-features">${featureHtml}</div></section>
 <section class="section baynzo-order-flow" id="order-flow"><div class="eyebrow">${ar?"من أول تصفح لحد تأكيد الطلب":"FROM BROWSING TO CONFIRMED ORDER"}</div><h2>${ar?"عميلك يطلب بسهولة. وإنت تتابع كل خطوة.":"Customers order simply. You stay on top of every step."}</h2><p class="baynzo-order-flow-intro">${ar?"مش محتاج تبعت كتالوج في كل محادثة أو تجمع تفاصيل الطلب يدويًا. العميل يطلب من متجر حضرتك، والطلب يوصل مرتب للوحة التحكم.":"No need to resend a catalogue in every chat or collect order details manually. Customers order through your storefront, and the details arrive organized in your dashboard."}</p><div class="baynzo-order-flow-grid"><article><span>01</span><b>${ar?"يتصفح المنتجات":"Browse products"}</b><p>${ar?"يشوف الصور والأسعار والتفاصيل ويختار الكمية.":"Customers view photos, prices and details, then choose quantities."}</p></article><article><span>02</span><b>${ar?"يضيف للسلة":"Add to cart"}</b><p>${ar?"يراجع المنتجات والإجمالي قبل تأكيد الطلب.":"They review items and the total before checkout."}</p></article><article><span>03</span><b>${ar?"يبعت بيانات التوصيل":"Enter delivery details"}</b><p>${ar?"يسجل رقم الهاتف والعنوان، ويقدر يشارك موقعه.":"They enter a phone number and address, and can share their location."}</p></article><article><span>04</span><b>${ar?"تستقبل وتتابع الطلب":"You receive and track it"}</b><p>${ar?"تراجع الطلب من لوحة التحكم وتحدّث حالته، والعميل يقدر يتابعه.":"You manage it in your dashboard, update its status, and the customer can track it."}</p></article></div><div class="baynzo-payment-note"><b>${ar?"طرق الدفع المتاحة":"Available payment options"}</b><span>${ar?"الدفع عند الاستلام أو التحويل بعد التواصل مع المتجر عبر واتساب.":"Cash on delivery, or a transfer confirmed with the store over WhatsApp."}</span></div></section>
 <section class="section baynzo-how"><div><div class="eyebrow">${copy.stepsEyebrow}</div><h2>${copy.stepsTitle}</h2><p class="muted">${ar?"مش محتاج تبدأ كبير. جهّز الأساسيات وابدأ تعرض منتجاتك.":"You don't need a big setup. Add the essentials and start showcasing your products."}</p></div><div class="baynzo-steps">${stepHtml}</div></section>
 <section class="section" id="pricing"><div class="eyebrow">${copy.pricingEyebrow}</div><h2>${copy.pricingTitle}</h2><div class="pricing-grid">${pricingHtml}</div><p class="plan-model-note">${ar?"دفعة واحدة ومفيش اشتراك شهري: بتدفع مرة واحدة والمتجر بيفضل بتاع حضرتك. إحنا شايلين الاستضافة والتحديثات؛ ولو حصل أي تغيير في الاستضافة أو الأسعار هنبلّغك قبلها، وبياناتك (المنتجات والطلبات) تقدر تصدّرها CSV في أي وقت.":"One payment, no monthly subscription: you pay once and the store stays yours. We carry hosting and updates. If hosting or pricing ever changes we will tell you first, and you can export your products and orders as CSV at any time."}</p></section>
 <section class="section baynzo-faq"><div class="eyebrow">${ar?"محتاج تعرف إيه كمان؟":"GOOD TO KNOW"}</div><h2>${copy.faqTitle}</h2><div class="baynzo-faq-list">${faqHtml}</div></section>
 <section class="baynzo-final-cta"><div><div class="eyebrow">BAYNZO</div><h2>${ar?"ابدأ بخطوة صغيرة. وخلي مشروعك يكبر.":"Start with one simple step. Give your business room to grow."}</h2><p>${ar?"باقة مجانية دائمة، ومن غير بطاقة دفع.":"A permanent free plan. No card needed."}</p></div><a class="btn" href="/register">${copy.cta} →</a></section>
 </main></div>`);
 mountLandingNavigation();
 pricingPromise.then(result=>{const grid=document.querySelector("#pricing .pricing-grid");if(grid)grid.innerHTML=renderPricingHtml(result.plans,result)||'<p class="muted small">تعذر تحميل أسعار الباقات حاليًا. برجاء تحديث الصفحة.</p>';const heroNote=document.querySelector("#heroPriceNote");if(heroNote)heroNote.textContent=heroPriceNote(result.plans)});
}
function authPage(mode){
 const reg=mode==="register";
 shell(`<div class="auth"><a class="brand" href="/"><img class="brand-icon" src="/baynzo-mark.svg" alt="BAYNZO crowned bat">BAYNZO<span>.</span></a><div class="card" style="margin-top:18px"><h2>${reg?"Create your account":"Welcome back"}</h2><p class="muted small">${reg?"Set up your store in a few steps.":"Sign in to manage your store."}</p>${reg?`<div class="trial-note"><b>Free plan, no time limit</b><br>The free plan is permanent: your store, 20 products and unlimited orders, with no card needed, and paid plans are a single one-time payment.</div>`:""}<form id="authForm">${reg?`<div class="field"><label>Full name</label><input name="name" required maxlength="80" autocomplete="name"></div>`:""}<div class="field"><label>Email address</label><input name="email" type="email" required maxlength="190" autocomplete="email"></div>${reg?`<details class="referral-disclosure" ${new URLSearchParams(location.search).has("ref")?"open":""}><summary>معاك كود إحالة؟</summary><div class="field"><label>Referral code (optional)</label><input name="referral_code" maxlength="32" autocomplete="off" placeholder="Enter a referral code"></div></details>`:""}<div class="field"><label>Password</label><input id="authPassword" name="password" type="password" required minlength="8" autocomplete="${reg?"new-password":"current-password"}"><button class="password-toggle" type="button" data-password-toggle="authPassword" aria-pressed="false">إظهار كلمة المرور</button>${reg?'<small class="muted field-hint" id="authPasswordHint" hidden>كلمة المرور لازم تكون 8 أحرف على الأقل.</small>':""}${reg?passwordStrengthMarkup("authPasswordStrength"):""}</div>${!reg?'<label class="small"><input id="rememberQuickLogin" type="checkbox"> احفظ بريدي وفعّل رمز دخول سريع على هذا الجهاز</label>':""}<button class="btn full">${reg?"Create account":"Sign in"}</button>${reg?'<div class="signup-sound-row"><button type="button" class="sound-toggle" id="signupSoundToggle" aria-pressed="true"><span class="sound-icon" aria-hidden="true">🔈</span><span class="sound-text">الصوت مفعّل</span></button></div>':""}<div id="msg" data-verbatim></div></form>${!reg?'<div class="recovery-panel" id="quickLoginPanel"><button class="text-button" id="quickLoginToggle" type="button">الدخول برمز سريع من 6 أرقام</button><form id="quickLoginForm" hidden><div class="field"><label>البريد الإلكتروني</label><input name="email" type="email" required autocomplete="email"></div><div class="field"><label>رمز الدخول السريع</label><input name="pin" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code"></div><button class="btn secondary full">دخول سريع</button><div id="quickLoginMsg" data-verbatim></div></form></div><button class="text-button" id="ownerForgot">نسيت كلمة المرور؟ استعدها عبر البريد الإلكتروني</button><div id="ownerRecovery" hidden></div>'+recoveryCodeToggleHtml()+'<button class="text-button" id="banAppealToggle">حسابك موقوف؟ اطلب مراجعة قرار الإيقاف</button><div id="banAppealArea" hidden></div>':""}<p class="muted small">${reg?'Already registered? <a class="gold" href="/login">Sign in</a>':'New to BAYNZO? <a class="gold" href="/register">Create an account</a>'}</p></div><a class="muted small" href="/">← Back to home</a></div>`);
 document.querySelectorAll("[data-password-toggle]").forEach(button=>button.onclick=()=>{const input=document.getElementById(button.dataset.passwordToggle);if(!input)return;const showing=input.type==="password";input.type=showing?"text":"password";button.setAttribute("aria-pressed",showing?"true":"false");button.textContent=showing?"إخفاء كلمة المرور":"إظهار كلمة المرور"});
 /* The password rule used to be static text under the field, so it stayed on screen after the
    password was long enough and read as a validation error that never cleared. It is a live hint
    now: shown only while the field holds something shorter than the rule, gone the moment it is
    valid. A server error line under the form clears the same way as soon as the visitor edits it. */
 const passwordField=document.querySelector("#authPassword"),passwordHint=document.querySelector("#authPasswordHint");
 if(passwordField&&passwordHint){const syncPasswordHint=()=>{const length=passwordField.value.length;passwordHint.hidden=!(length>0&&length<8)};passwordField.addEventListener("input",syncPasswordHint);syncPasswordHint()}
 /* Live strength feedback on sign-up. It advises only: the form keeps its
    minlength="8" and the endpoint keeps its own check, so a password the meter
    calls weak still creates the account. */
 const signupStrength=reg&&passwordField?mountPasswordStrength(passwordField,{meter:document.querySelector("#authPasswordStrength"),minLength:MIN_PASSWORD_LENGTH}):null;
 /* The sound can only be started inside the click that creates the account, so it is
    prepared there and carried to the ring. It is optional at every step. */
 let signupAudio=null;
 const soundToggle=document.querySelector("#signupSoundToggle");
 if(soundToggle){
  const syncSound=()=>{const on=ringSoundEnabled(),icon=soundToggle.querySelector(".sound-icon"),text=soundToggle.querySelector(".sound-text");soundToggle.setAttribute("aria-pressed",on?"true":"false");if(icon)icon.textContent=on?"🔈":"🔇";if(text)text.textContent=on?"الصوت مفعّل":"الصوت مقفول"};
  if(!ringMotionAllowed())soundToggle.hidden=true;
  syncSound();
  soundToggle.onclick=()=>{setRingSoundEnabled(!ringSoundEnabled());syncSound()};
 }
 /* A sign-up that typed a strong password gets the ring on its way to the
    dashboard. Everything else, and every login, navigates straight away. */
 const openDashboard=()=>{const card=document.querySelector(".auth .card");if(reg&&signupStrength&&signupStrength.state==="strong"&&card){playStrongPasswordRing({card,sound:signupAudio,onDone:()=>{location.href="/dashboard"}});return}location.href="/dashboard"};
 const authFormElement=document.querySelector("#authForm"),authMessage=document.querySelector("#msg");
 if(authFormElement&&authMessage)authFormElement.addEventListener("input",()=>{if(!authMessage.firstElementChild)authMessage.textContent=""});
 const referralInput=document.querySelector('input[name="referral_code"]');if(reg&&referralInput)referralInput.value=new URLSearchParams(location.search).get("ref")||"";
 if(!reg){try{const saved=localStorage.getItem("baynzo_saved_email")||"";const emailField=document.querySelector('#authForm input[name="email"]');if(saved&&emailField)emailField.value=saved;const remember=document.querySelector("#rememberQuickLogin");if(remember)remember.checked=!!saved;const quickEmail=document.querySelector('#quickLoginForm input[name="email"]');if(quickEmail)quickEmail.value=saved;$("#quickLoginToggle").onclick=()=>{$("#quickLoginForm").hidden=!$("#quickLoginForm").hidden};$("#quickLoginForm").onsubmit=async e=>{e.preventDefault();const m=$("#quickLoginMsg");m.textContent="جاري التحقق...";try{await api("/api/auth/pin/login",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});location.href="/dashboard"}catch(err){m.className="error";m.textContent=serverMessage(err)}};}catch{}}
 document.querySelector("#authForm").onsubmit=async e=>{e.preventDefault();if(reg){trackAcquisitionEvent("signup_click");signupAudio=prepareRingAudio()}const f=new FormData(e.target),msg=document.querySelector("#msg");msg.textContent="Please wait...";try{const result=await api(`/api/auth/${mode}`,{method:"POST",body:JSON.stringify(Object.fromEntries(f))});/* The password was accepted and the account turned on a second factor: the server
    sent no session, only a challenge. The code step replaces the form's message area
    and signs in from there. */if(!reg&&result&&result.two_factor_required){startTwoFactorChallenge({result,container:msg,api,esc,onDone:()=>{location.href="/dashboard"}});return}if(reg&&result.verification_required){const email=String(f.get("email")||"");mountVerifyEmailStep({container:msg,email,intro:'<div class="success">تم إنشاء الحساب. اكتب كود التأكيد المرسل إلى <b>'+bdi(maskedEmailOf(email))+'</b>. الكود صالح لمدة 15 دقيقة.</div>',beforeVerify:()=>{signupAudio=prepareRingAudio()||signupAudio},onVerified:openDashboard});return;}if(!reg){const email=String(f.get("email")||"");const remember=$("#rememberQuickLogin")?.checked;if(remember){const pin=window.prompt("اختار رمز دخول سريع من 6 أرقام لهذا الجهاز:");if(pin!==null){if(/^[0-9]{6}$/.test(pin)){const again=window.prompt("اكتب الرمز مرة ثانية للتأكيد:");if(pin===again){try{await api("/api/auth/pin/setup",{method:"POST",body:JSON.stringify({pin})});localStorage.setItem("baynzo_saved_email",email)}catch(err){msg.className="error";msg.textContent="تم تسجيل الدخول، لكن تعذر تفعيل الرمز السريع: "+err.message}}else{try{localStorage.removeItem("baynzo_saved_email")}catch{}msg.className="error";msg.textContent="الرمزان غير متطابقين؛ تم تسجيل الدخول بكلمة المرور."}}else{try{localStorage.removeItem("baynzo_saved_email")}catch{}msg.className="error";msg.textContent="الرمز يجب أن يتكون من 6 أرقام؛ تم تسجيل الدخول بكلمة المرور."}}else{try{localStorage.removeItem("baynzo_saved_email")}catch{}}}else{try{localStorage.removeItem("baynzo_saved_email");await api("/api/auth/pin/remove",{method:"POST",body:"{}"})}catch{}}}openDashboard()}catch(err){msg.className="error";msg.textContent=serverMessage(err);if(!reg&&err.code==="email_unverified"){const email=String(f.get("email")||"");mountVerifyEmailStep({container:msg,email,intro:'<p>حسابك محتاج تأكيد البريد. اكتب كود التأكيد المرسل إليك.</p>',onVerified:()=>{location.href="/dashboard"}})}}};
 if(!reg)$("#banAppealToggle").onclick=()=>{
  const area=$("#banAppealArea");area.hidden=false;
  area.innerHTML='<div class="recovery-panel"><p class="muted small">اكتب البريد المسجل في الحساب ورسالة توضح سبب طلب مراجعة الإيقاف.</p><form id="banAppealForm"><div class="field"><label>البريد الإلكتروني للحساب</label><input name="email" type="email" required autocomplete="email"></div><div class="field"><label>سبب طلب المراجعة</label><textarea name="message" rows="4" minlength="10" maxlength="2000" required></textarea></div><button class="btn full">إرسال طلب المراجعة</button><div id="banAppealMsg" data-verbatim></div></form></div>';
  const form=$("#banAppealForm");form.elements.email.value=document.querySelector('#authForm input[name="email"]')?.value||"";
  form.onsubmit=async e=>{e.preventDefault();const msg=$("#banAppealMsg"),button=form.querySelector("button");button.disabled=true;msg.textContent="جاري إرسال الطلب...";try{const result=await api("/api/public/ban-appeal",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(form)))});msg.className="success";msg.textContent=serverText(result.message)||"تم إرسال الطلب.";form.reset()}catch(err){msg.className="error";msg.textContent=serverMessage(err)}finally{button.disabled=false}};
 };
 if(!reg)$("#ownerForgot").onclick=()=>{
  const area=$("#ownerRecovery");area.hidden=false;area.innerHTML='<div class="recovery-panel"><p class="muted small">هنبعت كود استعادة صالح لمدة 15 دقيقة إلى بريدك الإلكتروني. لو لم يصل، راجع مجلد الرسائل غير المرغوب فيها.</p><form id="requestResetForm"><div class="field"><label>البريد الإلكتروني للحساب</label><input name="email" type="email" required autocomplete="email"></div><button class="btn secondary full">إرسال كود الاستعادة</button></form><form id="confirmResetForm" style="margin-top:12px">'+otpFieldMarkup("ownerResetOtp",{label:"كود الاستعادة (6 أرقام)",name:"code"})+'<div class="field"><label>كلمة المرور الجديدة (8 أحرف على الأقل)</label><input id="ownerResetPassword" name="password" type="password" minlength="8" required autocomplete="new-password">'+passwordStrengthMarkup("ownerResetPasswordStrength")+'</div><button class="btn full">تغيير كلمة المرور</button><div id="ownerResetMsg" data-verbatim></div></form></div>';
  const resetStrength=mountPasswordStrength(area.querySelector("#ownerResetPassword"),{meter:area.querySelector("#ownerResetPasswordStrength"),minLength:MIN_RESET_PASSWORD_LENGTH});
  const resetCode=mountOtpField(area.querySelector("#ownerResetOtp"),{});
  const emailInput=area.querySelector('#requestResetForm input[name="email"]');emailInput.value=document.querySelector('#authForm input[name="email"]')?.value||localStorage.getItem("baynzo_saved_email")||"";
  $("#requestResetForm").onsubmit=async e=>{e.preventDefault();const m=$("#ownerResetMsg");m.textContent="جاري إرسال الكود...";try{const result=await api("/api/auth/password-reset/request",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});m.className="success";m.textContent=serverText(result.message)}catch(err){m.className="error";m.textContent=serverMessage(err)}};
  $("#confirmResetForm").onsubmit=async e=>{e.preventDefault();const m=$("#ownerResetMsg"),data=Object.fromEntries(new FormData(e.target));data.email=emailInput.value;m.textContent="جاري تغيير كلمة المرور...";try{const result=await api("/api/auth/password-reset/confirm",{method:"POST",body:JSON.stringify(data)});m.className="success";m.textContent=serverText(result.message);e.target.reset();resetStrength.refresh();resetCode.clear();try{localStorage.removeItem("baynzo_saved_email")}catch{}}catch(err){m.className="error";m.textContent=serverMessage(err);if(err.code==="invalid_code"||err.code==="too_many_attempts")resetCode.setError(serverMessage(err))}};
 };
 if(!reg)$("#ownerCodeToggle").onclick=()=>{
  const area=$("#ownerCodeRecovery");area.hidden=false;area.innerHTML=recoveryCodePanelHtml();
  const form=$("#ownerCodeForm"),msg=$("#ownerCodeMsg");
  const codeStrength=mountPasswordStrength(form.elements.password,{meter:document.querySelector("#ownerCodePasswordStrength"),minLength:MIN_RECOVERY_PASSWORD_LENGTH});
  form.elements.email.value=document.querySelector('#authForm input[name="email"]')?.value||localStorage.getItem("baynzo_saved_email")||"";
  form.onsubmit=async e=>{
   e.preventDefault();msg.className="";msg.textContent="";
   const values=readRecoveryCodeForm(new FormData(form)),invalid=validateRecoveryCodeForm(values);
   if(invalid){msg.className="error";msg.textContent=invalid.message;const field=form.elements[invalid.field];if(field)field.focus();return}
   const button=form.querySelector('button[type="submit"]');button.disabled=true;msg.textContent="جاري التحقق...";
   try{
    const result=await submitRecoveryCode(api,values);
    msg.className="success";msg.textContent=serverText(result.message)||"تم تحديث كلمة المرور.";form.reset();codeStrength.refresh();
    const loginEmail=document.querySelector('#authForm input[name="email"]');if(loginEmail)loginEmail.value=values.email;
    try{localStorage.removeItem("baynzo_saved_email")}catch{}
   }catch(err){msg.className="error";msg.textContent=serverMessage(err)}
   finally{button.disabled=false}
  };
 };
}
let current=null,store=null,products=[],archivedProducts=[],orders=[],currentPlan=null,subscription=null,suspension=null,analytics={daily:[],top_products:[]},lowStock=[],stockForecast=[],merchantStats=null;let customerNotifications=[],customerUnread=0;let serviceStatus={status:"operational",message:""};
async function dashboard(){try{current=(await api("/api/me")).user;if(!current){location.href="/login";return}const d=await api("/api/dashboard?tz="+(-new Date().getTimezoneOffset()));store=d.store;products=d.products;try{if(analyticsConsent()){if(!localStorage.getItem("baynzo_dashboard_first_view")){localStorage.setItem("baynzo_dashboard_first_view","1");trackAcquisitionEvent("dashboard_first_view")}if(products.length&&!localStorage.getItem("baynzo_first_product_tracked")){localStorage.setItem("baynzo_first_product_tracked","1");trackAcquisitionEvent("first_product_created")}}}catch{}orders=d.orders;archivedProducts=d.archived_products||[];currentPlan=d.plan;subscription=d.subscription;analytics=d.analytics||{daily:[],top_products:[]};lowStock=d.low_stock||[];stockForecast=d.stock_forecast||[];merchantStats=d.stats||null;/* Notifications and service status are optional chrome. Awaiting them here meant a slow or stuck request kept the whole dashboard blank - no shell, no error, every visible API 200. They are loaded after the first render instead. */customerNotifications=[];customerUnread=0;serviceStatus={status:"operational",message:""};if(d.renewal_required){renderRenewalRequired();return}if(d.suspended){suspension=d.suspension||{};renderSuspendedStore();return}renderDashboard();focusDashboardOrder(new URLSearchParams(location.search).get("order"));Promise.all([api("/api/notifications").catch(()=>null),api("/api/service-status").catch(()=>null)]).then(([n,st])=>{let changed=false;if(n){const list=n.notifications||[],unread=Number(n.unread_count||0);if(list.length!==customerNotifications.length||unread!==customerUnread){customerNotifications=list;customerUnread=unread;changed=true}}if(st&&JSON.stringify(st)!==JSON.stringify(serviceStatus)){serviceStatus=st;changed=true}if(changed&&document.querySelector(".customer-dashboard"))renderDashboard()})}catch(e){/* A transient failure here used to bounce the browser to /login, and /login bounces a signed-in visitor straight back to /dashboard: a redirect loop whose last document can be the bare shell, which is what a new merchant saw right after verifying. Only an auth failure sends them to sign in; anything else stays on the page with a retry. */if(e&&(e.status===401||e.status===403)){location.href="/login";return}console.error("BAYNZO dashboard failed:",e&&(e.message||e));if(!dashboard.retried){dashboard.retried=true;setTimeout(()=>dashboard(),700);return}shell('<main class="wrap"><section class="card" style="max-width:640px;margin:60px auto"><h2>تعذر تحميل لوحة التحكم</h2><p class="muted small">حصلت مشكلة مؤقتة وإحنا بنجيب بيانات متجرك. البيانات نفسها سليمة.</p><button class="btn" id="dashboardRetry">حاول تاني</button></section></main>');const retry=document.querySelector("#dashboardRetry");if(retry)retry.onclick=()=>location.reload()}}
function renderRenewalRequired(){shell('<div class="auth"><a class="brand" href="/"><img class="brand-icon" src="/baynzo-mark.svg" alt="BAYNZO crowned bat">BAYNZO<span>.</span></a><div class="card" style="margin-top:18px"><div class="eyebrow">SUBSCRIPTION EXPIRED</div><h2>اشتراك المتجر متوقف مؤقتًا</h2><p class="muted">المتجر '+esc(store?.name||"") +' متوقف لحين مراجعة طلب التجديد. يمكنك إرسال إثبات التحويل من هنا.</p><p class="muted small">انتهى الاشتراك في: '+(store?.subscription_ends_at?new Date(Number(store.subscription_ends_at)).toLocaleDateString(getLanguage()==="ar"?"ar-EG":"en-GB"):"—")+'</p><button class="btn full" id="renewSuspended">طلب تجديد الاشتراك</button><button class="btn ghost full" id="renewalLogout" style="margin-top:10px">تسجيل الخروج</button></div></div>');document.querySelector("#renewSuspended").onclick=openRenewalModal;document.querySelector("#renewalLogout").onclick=async()=>{await api("/api/auth/logout",{method:"POST"});location.href="/login"}}

function renderSuspendedStore(){
 const info=suspension||{},en=getLanguage()==="en",reason=info.reason||"admin_suspended";
 const until=info.paused_until?new Date(Number(info.paused_until)).toLocaleDateString(en?"en-GB":"ar-EG"):"";
 const headline=reason==="paused"?(en?"Your store is paused":"متجرك موقوف مؤقتًا"):reason==="account_banned"?(en?"Your account is suspended":"حسابك موقوف"):reason==="account_archived"?(en?"Your account is archived":"حسابك مؤرشف"):(en?"Your store is suspended":"متجرك موقوف من إدارة المنصة");
 const base=reason==="paused"?(en?"Your subscription is paid and current. The store is paused until "+until+" and returns to selling automatically after that.":"اشتراكك مدفوع وساري. المتجر موقوف مؤقتًا لحد "+until+" وهيرجع يبيع تلقائيًا بعد كده."):reason==="account_banned"?(en?"The platform stopped this account. Contact support to review the suspension.":"إدارة المنصة أوقفت الحساب. كلّم الدعم لمراجعة الإيقاف."):reason==="account_archived"?(en?"This account is archived and all of its data is kept. Contact support to restore it.":"الحساب مؤرشف وكل بياناته محفوظة. كلّم الدعم لاسترجاعه."):(en?"The platform suspended this store. Your products, orders and customers are kept, and you can still move your open orders along below.":"إدارة المنصة أوقفت المتجر. منتجاتك وطلباتك وعملاؤك محفوظين، وتقدر تكمّل الطلبات المفتوحة تحت.");
 const note=reason==="admin_suspended"&&info.admin_reason?(en?" Reason: ":" — السبب: ")+esc(info.admin_reason):"";
 const statuses=["new","confirmed","preparing","shipped","completed","cancelled"];
 const statusLabel=code=>({new:en?"New":"جديد",confirmed:en?"Confirmed":"مؤكد",preparing:en?"Preparing":"قيد التجهيز",shipped:en?"Shipped":"تم الشحن",completed:en?"Completed":"مكتمل",cancelled:en?"Cancelled":"ملغي"}[code]||code);
 const orderRows=(orders||[]).map(o=>'<tr><td><b>'+esc(o.customer_name||"—")+'</b><div class="muted small">'+bdi(o.customer_phone||"")+'</div></td><td>'+esc(o.items_summary||"—")+'</td><td>'+money(o.total||0)+'</td><td><select data-suspended-order="'+esc(o.id)+'">'+statuses.map(code=>'<option value="'+code+'" '+(o.status===code?"selected":"")+'>'+statusLabel(code)+'</option>').join("")+'</select></td><td><button type="button" class="btn secondary small" data-save-suspended-order="'+esc(o.id)+'">حفظ</button></td></tr>').join("");
 shell('<div class="auth" style="max-width:860px"><a class="brand" href="/"><img class="brand-icon" src="/baynzo-mark.svg" alt="BAYNZO crowned bat">BAYNZO<span>.</span></a><div class="card" style="margin-top:18px"><div class="eyebrow">STORE PAUSED</div><h2>'+headline+'</h2><p class="muted">'+base+note+'</p><p class="muted small">'+(en?"Store: ":"المتجر: ")+esc(store?.name||"")+'</p><div class="content-head" style="margin-top:16px"><div><h3>الطلبات المفتوحة</h3><p class="muted small">'+((orders||[]).length?(en?"You can still update these orders while the storefront is closed.":"تقدر تحدّث حالة الطلبات دي وهي موقوفة، عشان العملاء ميتعلقوش."):(en?"There are no open orders right now.":"مفيش طلبات مفتوحة حاليًا."))+'</p></div></div><div class="table-wrap"><table class="table"><thead><tr><th>العميل</th><th>الطلب</th><th>الإجمالي</th><th>الحالة</th><th></th></tr></thead><tbody>'+(orderRows||'<tr><td colspan="5" class="empty">—</td></tr>')+'</tbody></table></div><div class="actions" style="margin-top:16px"><button class="btn ghost" id="suspendedLogout">تسجيل الخروج</button></div></div></div>');
 document.querySelector("#suspendedLogout").onclick=async()=>{await api("/api/auth/logout",{method:"POST"});location.href="/login"};
 document.querySelectorAll("[data-save-suspended-order]").forEach(b=>b.onclick=async()=>{
  const select=document.querySelector('[data-suspended-order="'+CSS.escape(b.dataset.saveSuspendedOrder)+'"]'),status=select?.value;
  if(!status)return;
  b.disabled=true;
  try{await api("/api/orders/"+encodeURIComponent(b.dataset.saveSuspendedOrder),{method:"PATCH",body:JSON.stringify({status})});await dashboard()}
  catch(error){alert(error.message);b.disabled=false}
 });
}

function showCustomerTour(step=0){
 const steps=[
  {title:"أهلًا بيك في BAYNZO 👋",body:"دي لوحة التحكم الخاصة بمتجرك. هنمشي مع بعض على أهم الأجزاء عشان تبدأ بسرعة.",target:".content"},
  {title:"أضف منتجاتك",body:"من قسم المنتجات اضغط إضافة منتج، واكتب الاسم والسعر والكمية والوصف والصورة. تقدر تعدّل أو تحذف المنتج بعد كده.",target:'[data-tab="products"]',tab:"products"},
  {title:"تابع طلبات العملاء",body:"أي طلب يوصلك من واجهة متجرك هيظهر هنا. راجع بيانات العميل والعنوان وطريقة الدفع، وحدّث حالة الطلب أول بأول.",target:'[data-tab="orders"]',tab:"orders"},
  {title:"جهّز واجهة متجرك",body:"من إعدادات المتجر غيّر الاسم والرابط والوصف ورقم واتساب ورسوم التوصيل والثيم المتاح في باقتك.",target:'[data-tab="settings"]',tab:"settings"},
  {title:"شارك رابط متجرك واعرف باقتك",body:"انسخ رابط المتجر وشاركه مع العملاء. ومن صفحة الباقات والمميزات تقدر تقارن حدود ومميزات كل باقة.",target:'[data-tab="plans"]',tab:"plans"}
 ];
 const old=document.querySelector("#customerTour");if(old)old.remove();
 const x=steps[Math.min(step,steps.length-1)],back=document.createElement("div");back.id="customerTour";back.className="modal-back customer-tour-back";
 back.innerHTML='<section class="modal customer-tour" role="dialog" aria-modal="true" dir="rtl"><div class="customer-tour-progress"><span>دليل البداية</span><b dir="ltr">'+(step+1)+' / '+steps.length+'</b></div><div class="customer-tour-art"><img src="/baynzo-mark.svg" alt="BAYNZO"></div><h2>'+x.title+'</h2><p>'+x.body+'</p><div class="customer-tour-actions"><button type="button" class="btn ghost" id="tourSkip">تخطي الدليل</button><button type="button" class="btn" id="tourNext">'+(step===steps.length-1?"ابدأ استخدام متجرك":"التالي")+'</button></div></section>';
 document.body.append(back);
 back.querySelector("#tourSkip").onclick=()=>{localStorage.setItem("mashro3_tour_seen_"+current.id,"1");back.remove()};
 back.querySelector("#tourNext").onclick=()=>{if(x.tab)renderDashboard(x.tab);if(step===steps.length-1){localStorage.setItem("mashro3_tour_seen_"+current.id,"1");back.remove()}else showCustomerTour(step+1)};
}
function planPaymentShortRef(intentId){return "BZ-"+String(intentId||"").replace(/-/g,"").slice(0,8).toUpperCase()}
async function compressTransferImage(file){
 if(!file)throw new Error("اختار صورة التحويل أولًا.");
 if(!/^image\/(png|jpe?g|webp)$/i.test(file.type||""))throw new Error("ارفع صورة بصيغة JPG أو PNG.");
 try{
  const bitmap=await createImageBitmap(file);
  const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);
  if(bitmap.close)bitmap.close();
  return {mime:"image/jpeg",data:canvas.toDataURL("image/jpeg",0.82),preview:canvas.toDataURL("image/jpeg",0.55)};
 }catch(error){
  if(file.size>800*1024)throw new Error("الصورة كبيرة. صوّرها تاني أو قصّها.");
  const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||""));reader.onerror=()=>reject(new Error("تعذر قراءة الصورة."));reader.readAsDataURL(file)});
  const mime=/^image\/png$/i.test(file.type||"")?"image/png":(/^image\/webp$/i.test(file.type||"")?"image/webp":"image/jpeg");
  return {mime,data,preview:data};
 }
}
async function showPlanPayment(payment,options={}){
 const panel=document.querySelector("#panel");if(!panel)return;
 if(!payment){await showPlanComparison();return}
 const previous=options.previous||null;
 const awaiting=payment.stage==="awaiting_review";
 const methods=payment.methods||[];
 let amount=Number(payment.amount_egp||0);
 /* The discount code, as the server last priced it. The code is only a code:
  * every amount below comes back from /api/plan-payment-coupon. */
 const coupon={code:String(payment.coupon_code||""),percent:Number(payment.coupon_discount_percent||0),before:Number(payment.pre_coupon_amount_egp||amount)};
 const shortRef=planPaymentShortRef(payment.intent_id);
 const submittedLabel=payment.submitted_at?new Date(Number(payment.submitted_at)).toLocaleString(getLanguage()==="ar"?"ar-EG":"en-GB"):"";
 const methodLabel=id=>{const found=methods.find(x=>x.id===id);return found?(found.label_ar||found.label_en||id):(id||"—")};
 const previousNotice=previous&&previous.stage==="rejected"
  ?'<div class="notice warn"><b>الدفع السابق مرفوض</b><br>'+esc(previous.review_note||"لم نقبل الدفعة السابقة.")+'<br><span class="muted small">تقدر تبدأ دفع جديد من تحت.</span></div>'
  :(previous&&previous.stage==="expired"?'<div class="notice warn"><b>الدفع السابق لم يكتمل</b><br>المحاولة السابقة انتهت من غير تحويل. ابدأ من جديد من تحت.</div>':'');
 const summaryHtml=()=>'<div class="plan-pay-summary">'+
  '<div><small class="muted">المتجر</small><b>'+esc(payment.store_name||store?.name||"")+'</b></div>'+
  '<div><small class="muted">الباقة</small><b>'+esc(payment.plan_name||payment.plan_code||"")+'</b></div>'+
  (coupon.code?'<div><small class="muted">قبل الخصم</small><b><del style="color:#ff666f">'+money(coupon.before)+'</del></b></div><div><small class="muted">خصم الكوبون '+esc(coupon.code)+'</small><b style="color:#35c98a">− '+money(Math.max(0,coupon.before-amount))+'</b></div>':'')+
  '<div><small class="muted">المبلغ المطلوب</small><b class="plan-pay-amount">'+money(amount)+'</b></div>'+
  '<div><small class="muted">نوع الدفع</small><b>'+(payment.billing_cycle==="yearly"?"سنوي · 12 شهرًا":"دفعة واحدة · مفيش اشتراك شهري")+'</b></div>'+
  '</div>';
 panel.innerHTML='<div class="content-head"><div><div class="eyebrow">BAYNZO · PLAN PAYMENT</div><h2>دفع الباقة</h2><p class="muted small">الدفع كله جوه BAYNZO: حوّل المبلغ على الرقم اللي تحت، ارفع صورة التحويل، والإدارة هتراجع وتفعّل الباقة. مش هتطلع من الموقع.</p></div><button type="button" class="btn secondary small" id="planPaymentBack">رجوع للباقات</button></div>'+previousNotice+
  '<section class="card plan-pay-card" id="planPaySummaryCard">'+summaryHtml()+
   '<p class="muted small">مرجع العملية: <b>'+bdi(shortRef)+'</b> · رقم الدفعة: <span>'+bdi(payment.intent_id)+'</span></p>'+
  '</section>'+
  (awaiting
   ?'<section class="card plan-pay-card"><h3>الدفعة بانتظار مراجعة الإدارة</h3>'+
    '<p class="muted">وصلنا إثبات التحويل'+(payment.amount_matches===false?' <b class="plan-pay-warn">والمبلغ اللي كتبته مختلف عن المطلوب، فهيتراجع يدويًا.</b>':'')+'</p>'+
    '<div class="plan-pay-summary">'+
     '<div><small class="muted">طريقة الدفع</small><b>'+esc(methodLabel(payment.payment_method))+'</b></div>'+
     '<div><small class="muted">المبلغ اللي حوّلته</small><b>'+(payment.reported_amount_egp?money(payment.reported_amount_egp):"—")+'</b></div>'+
     '<div><small class="muted">وقت الإرسال</small><b>'+esc(submittedLabel||"—")+'</b></div>'+
    '</div>'+
    '<p class="muted small">هنراجع التحويل ونفعّل الباقة، وغالبًا خلال ساعات. أول ما تتفعل هتلاقي الباقة الجديدة في لوحة التحكم.</p>'+
    '<div class="actions"><button type="button" class="btn secondary" id="planPayRefresh">تحديث الحالة</button><button type="button" class="btn ghost" id="planPayCancel">إلغاء المحاولة والبدء من جديد</button></div>'+
    '<div id="planPayMsg" role="status" aria-live="polite"></div>'+
   '</section>'
   :'<section class="card plan-pay-card plan-coupon-card"><h3>كود الخصم</h3>'+
    '<p class="muted small">لو معاك كود خصم، اكتبه هنا واضغط تطبيق قبل ما تحوّل. الخصم بيتحسب على السيرفر والمبلغ الجديد يظهر في المبلغ المطلوب.</p>'+
    '<div class="actions"><input id="planCouponInput" maxlength="32" placeholder="اكتب كود الخصم" style="flex:1;min-width:0" value="'+esc(coupon.code)+'"><button type="button" class="btn secondary" id="planCouponApply">تطبيق</button><button type="button" class="btn ghost" id="planCouponRemove" style="'+(coupon.code?'':'display:none')+'">إزالة</button></div>'+
    '<div id="planCouponMsg" role="status" aria-live="polite">'+(coupon.code?'<span class="pill green">تم تطبيق '+esc(coupon.code)+' · خصم '+coupon.percent+'%</span>':'')+'</div>'+
    /* A merchant who changes their mind before transferring needs a way out. Without
     * it the priced intent holds the store until it expires a day later. */
    '<p class="muted small plan-cancel-line">مش عايز تكمل الدفع؟ <button type="button" class="btn ghost small" id="planPayCancelEarly">إلغاء المحاولة</button></p>'+
   '</section>'+
   '<section class="card plan-pay-card"><h3>1 · حوّل المبلغ</h3>'+
    '<div class="plan-pay-methods">'+methods.map(m=>'<label class="plan-pay-method"><input type="radio" name="planPayMethod" value="'+esc(m.id)+'" '+(m.id===(payment.payment_method||methods[0]?.id)?"checked":"")+'><span>'+esc(m.label_ar||m.label_en||m.id)+'</span></label>').join("")+'</div>'+
    '<div id="planPayTarget" class="plan-pay-target"></div>'+
    '<p class="plan-pay-note">اكتب في ملاحظات التحويل: <b>'+bdi(shortRef)+'</b> <button type="button" class="btn ghost small" id="planPayCopyRef">نسخ</button></p>'+
   '</section>'+
   '<section class="card plan-pay-card"><h3>2 · ارفع صورة التحويل</h3>'+
    '<div class="grid2"><div class="field"><label>المبلغ اللي حوّلته (جنيه)</label><input id="planPayAmount" type="number" inputmode="numeric" min="1" step="1" value="'+amount+'"></div>'+
    '<div class="field"><label>ملاحظة (اختياري)</label><input id="planPayNote" maxlength="300" placeholder="مثال: حوّلت من محفظة أخويا"></div></div>'+
    '<div class="field"><label>صورة التحويل</label><input id="planPayFile" type="file" accept="image/png,image/jpeg,image/webp"></div>'+
    '<div id="planPayPreview" class="plan-pay-preview"></div>'+
    '<button type="button" class="btn full" id="planPaySubmit">أرسل إثبات التحويل</button>'+
    '<div id="planPayMsg" role="status" aria-live="polite"></div>'+
   '</section>'
  );
 panel.querySelector("#planPaymentBack").onclick=()=>showPlanComparison();
 const msg=panel.querySelector("#planPayMsg");
 const copyText=async(text,button,label)=>{try{await navigator.clipboard.writeText(text);button.textContent="تم النسخ"}catch{button.textContent="انسخ يدويًا"}setTimeout(()=>{button.textContent=label},1800)};
 if(awaiting){
  const refresh=panel.querySelector("#planPayRefresh");
  if(refresh)refresh.onclick=async()=>{refresh.disabled=true;try{const data=await api("/api/plan-payment-intents");if(data.intent)await showPlanPayment(data.intent,{previous:data.previous||null});else await showPlanComparison()}catch(error){refresh.disabled=false;msg.className="error";msg.textContent=serverMessage(error)}};
  const cancel=panel.querySelector("#planPayCancel");
  if(cancel)cancel.onclick=()=>{
   if(cancel.dataset.confirming!=="1"){
    cancel.dataset.confirming="1";cancel.textContent="متأكد؟ اضغط تاني لإلغاء المحاولة";
    setTimeout(()=>{if(cancel.dataset.confirming==="1"){cancel.dataset.confirming="";cancel.textContent="إلغاء المحاولة والبدء من جديد"}},6000);
    return;
   }
   cancel.disabled=true;
   api("/api/plan-payment-intents",{method:"POST",body:JSON.stringify({action:"cancel"})})
    .then(async()=>{
     await showPlanComparison();
     const host=document.querySelector("#panel");
     if(host){
      const note=document.createElement("div");note.className="notice";
      note.textContent="تم إلغاء المحاولة. مفيش مبلغ ولا كوبون محجوز، وتقدر تبدأ دفع جديد من تحت في أي وقت.";
      host.prepend(note);
     }
    })
    .catch(error=>{cancel.disabled=false;cancel.dataset.confirming="";msg.className="error";msg.textContent=serverMessage(error)});
  };
  return;
 }
 const target=panel.querySelector("#planPayTarget");
 let selectedMethod=payment.payment_method||methods[0]?.id||"";
 const renderTarget=(methodId)=>{
  const method=methods.find(m=>m.id===methodId)||methods[0];
  if(!method){target.innerHTML='<div class="notice warn">مفيش وسيلة تحويل مفعّلة حاليًا. كلم الدعم.</div>';return}
  target.innerHTML='<div class="plan-pay-target-row"><div><small class="muted">'+esc(method.label_ar||method.label_en)+'</small><b>'+bdi(method.value)+'</b></div><button type="button" class="btn secondary small" id="planPayCopyValue">نسخ</button></div><div class="plan-pay-target-row"><div><small class="muted">المبلغ بالظبط</small><b id="planPayExact">'+money(amount)+'</b></div><div><small class="muted">مرجع العملية</small><b>'+bdi(shortRef)+'</b></div></div>';
  const copyButton=target.querySelector("#planPayCopyValue");
  if(copyButton)copyButton.onclick=()=>copyText(method.value,copyButton,"نسخ");
 };
 renderTarget(selectedMethod);
 panel.querySelectorAll('input[name="planPayMethod"]').forEach(radio=>radio.onchange=()=>{selectedMethod=radio.value;renderTarget(selectedMethod)});
 /* Discount code. Only the code is sent; the amount shown after it is the
  * server's, so a code that is wrong, expired or used up leaves the price alone. */
 const couponInput=panel.querySelector("#planCouponInput"),couponMsg=panel.querySelector("#planCouponMsg"),couponApply=panel.querySelector("#planCouponApply"),couponRemove=panel.querySelector("#planCouponRemove");
 const paintCoupon=()=>{
  if(couponRemove)couponRemove.style.display=coupon.code?"":"none";
  if(couponInput)couponInput.value=coupon.code;
  if(couponMsg)couponMsg.innerHTML=coupon.code?'<span class="pill green">تم تطبيق '+esc(coupon.code)+' · خصم '+coupon.percent+'%</span>':'';
 };
 const syncAmounts=()=>{
  const summaryCard=panel.querySelector("#planPaySummaryCard");if(summaryCard)summaryCard.innerHTML=summaryHtml();
  const amountInput=panel.querySelector("#planPayAmount");if(amountInput)amountInput.value=String(amount);
  renderTarget(selectedMethod);
  paintCoupon();
 };
 const applyCoupon=async code=>{
  if(couponApply)couponApply.disabled=true;
  if(couponRemove)couponRemove.disabled=true;
  if(couponMsg){couponMsg.className="muted small";couponMsg.textContent=code?"جاري التحقق من الكود...":"جاري إزالة الكود..."}
  try{
   const result=await api("/api/plan-payment-coupon",{method:"POST",body:JSON.stringify({code})});
   coupon.code=String(result.coupon_code||"");
   coupon.percent=Number(result.discount_percent||0);
   coupon.before=Number(result.pre_coupon_amount_egp||result.amount_egp||amount);
   amount=Number(result.amount_egp||amount);
   syncAmounts();
   if(couponMsg){
    couponMsg.className="success small";
    couponMsg.innerHTML=coupon.code?'<span class="pill green">تم تطبيق '+esc(coupon.code)+' · خصم '+coupon.percent+'%</span>':'تم إلغاء الكود، والمبلغ رجع زي الأول.';
   }
  }catch(error){
   if(couponMsg){couponMsg.className="error small";couponMsg.textContent=serverMessage(error)}
  }finally{
   if(couponApply)couponApply.disabled=false;
   if(couponRemove)couponRemove.disabled=false;
  }
 };
 if(couponApply)couponApply.onclick=()=>{
  const code=String(couponInput?.value||"").trim();
  if(!code){if(couponMsg){couponMsg.className="error small";couponMsg.textContent="اكتب كود الخصم الأول."}return}
  applyCoupon(code);
 };
 if(couponRemove)couponRemove.onclick=()=>applyCoupon("");
 if(couponInput)couponInput.onkeydown=event=>{if(event.key==="Enter"){event.preventDefault();if(couponApply)couponApply.click()}};
 /* Dropping a checkout the merchant has not paid for. The server finds the store's
  * open intent from the session; no id is sent, and the coupon use it held is
  * released with it. */
 const cancelEarly=panel.querySelector("#planPayCancelEarly");
 if(cancelEarly)cancelEarly.onclick=async()=>{
  if(cancelEarly.dataset.confirming!=="1"){
   cancelEarly.dataset.confirming="1";cancelEarly.textContent="متأكد؟ اضغط تاني للإلغاء";
   setTimeout(()=>{if(cancelEarly.dataset.confirming==="1"){cancelEarly.dataset.confirming="";cancelEarly.textContent="إلغاء المحاولة"}},6000);
   return;
  }
  cancelEarly.disabled=true;cancelEarly.textContent="جاري الإلغاء...";
  try{
   await api("/api/plan-payment-intents",{method:"POST",body:JSON.stringify({action:"cancel"})});
   await showPlanComparison();
   const host=document.querySelector("#panel");
   if(host){
    const note=document.createElement("div");note.className="notice";
    note.textContent="تم إلغاء المحاولة. مفيش مبلغ ولا كوبون محجوز، وتقدر تبدأ دفع جديد من تحت في أي وقت.";
    host.prepend(note);
   }
  }catch(error){
   cancelEarly.disabled=false;cancelEarly.textContent="إلغاء المحاولة";
   if(couponMsg){couponMsg.className="error small";couponMsg.textContent=serverMessage(error)}
  }
 };
 const copyRef=panel.querySelector("#planPayCopyRef");
 if(copyRef)copyRef.onclick=()=>copyText(shortRef,copyRef,"نسخ");
 let upload=null;
 const fileInput=panel.querySelector("#planPayFile"),preview=panel.querySelector("#planPayPreview");
 fileInput.onchange=async()=>{
  const file=fileInput.files&&fileInput.files[0];
  preview.innerHTML="";upload=null;
  if(!file)return;
  preview.innerHTML='<p class="muted small">جاري تجهيز الصورة...</p>';
  try{upload=await compressTransferImage(file);preview.innerHTML='<img src="'+upload.preview+'" alt="معاينة صورة التحويل"><p class="muted small">'+Math.round((upload.data.length*0.75)/1024)+' كيلوبايت بعد الضغط</p>'}
  catch(error){preview.innerHTML='<p class="error">'+esc(error.message)+'</p>'}
 };
 const submit=panel.querySelector("#planPaySubmit");
 submit.onclick=async()=>{
  const reported=Number(panel.querySelector("#planPayAmount").value||0);
  if(!Number.isInteger(reported)||reported<=0){msg.className="error";msg.textContent="اكتب المبلغ اللي حوّلته بالأرقام.";return}
  if(!upload){msg.className="error";msg.textContent="ارفع صورة التحويل الأول.";return}
  if(!selectedMethod){msg.className="error";msg.textContent="اختار وسيلة التحويل.";return}
  submit.disabled=true;msg.className="muted";msg.textContent="جاري إرسال إثبات التحويل...";
  try{
   const result=await api("/api/plan-payment-proof",{method:"POST",body:JSON.stringify({intent_id:payment.intent_id,method:selectedMethod,reported_amount_egp:reported,note:panel.querySelector("#planPayNote").value.trim(),image:{mime:upload.mime,data:upload.data}})});
   await showPlanPayment({...payment,stage:"awaiting_review",submitted_at:Date.now(),reported_amount_egp:reported,amount_matches:result.amount_matches,payment_method:selectedMethod},{});
   const notice=document.querySelector("#planPayMsg");
   if(notice&&result.message){notice.className=result.amount_matches===false?"notice warn":"success";notice.textContent=serverText(result.message)}
  }catch(error){msg.className="error";msg.textContent=serverMessage(error);submit.disabled=false}
 };
}
async function showPlanComparison(){
 const panel=document.querySelector("#panel");panel.innerHTML='<div class="card">جاري تحميل الباقات وطلباتك...</div>';
 try{
  const [data,requestData,checkoutData]=await Promise.all([api("/api/plans"),api("/api/plan-requests"),api("/api/plan-payment-intents")]);
  const plans=data.plans||[],requests=requestData.requests||[],effectiveCurrentPlan=requestData.current_plan||currentPlan?.code,pending=requests.find(x=>x.status==="pending"),pendingIntent=checkoutData.intent||null,monthlyDiscount=Number(data.discounts?.discount_monthly_percent??0),yearlyDiscount=Number(data.discounts?.discount_yearly_percent??30);plans.forEach(p=>{p.discount_monthly_percent=monthlyDiscount;p.discount_yearly_percent=yearlyDiscount;});
  const limit=n=>n<0?"غير محدود":Number(n).toLocaleString(getLanguage()==="ar"?"ar-EG":"en-GB");
  const arabicUi=getLanguage()==="ar";
  const featureLabels={
   inventory:{basic:arabicUi?"أساسية":"Basic",advanced:arabicUi?"متقدمة":"Advanced"},
   analytics:{basic:arabicUi?"أساسية":"Basic",advanced:arabicUi?"متقدمة":"Advanced"},
   customization:{limited:arabicUi?"محدود":"Limited",enhanced:arabicUi?"محسّن":"Enhanced",full:arabicUi?"كامل":"Full"}
  };
  /* Plan descriptions carry Latin digits; match the digits the rest of the page uses. */
  const localizeDigits=text=>arabicUi?String(text??"").replace(/[0-9]/g,d=>"٠١٢٣٤٥٦٧٨٩"[Number(d)]):String(text??"");
  const supportLabel=value=>{const n=Number(value||0);return n>=2?(arabicUi?"أولوية عالية":"High priority"):n===1?(arabicUi?"أولوية":"Priority"):(arabicUi?"عادي":"Standard")};
  const feature=(v,labels)=>labels[v]||v||"غير محدد";
  const statusName={pending:"قيد المراجعة",approved:"تمت الموافقة",rejected:"مرفوض"};
  panel.innerHTML='<div class="content-head"><div><div class="eyebrow">PLANS & FEATURES</div><h2>الباقات ومميزاتها</h2><p class="muted small">اختار الباقة المناسبة. الدفع مرة واحدة جوه BAYNZO، والترقية بعد كده بدفع الفرق بس.</p></div></div>'+
   (pending?'<div class="notice">عندك طلب تغيير باقة قيد المراجعة. هتقدر تبعت طلب جديد بعد ما الإدارة تراجع الطلب الحالي.</div>':'')+
   (pendingIntent?'<div class="notice"><b>عندك عملية دفع '+(pendingIntent.stage==="awaiting_review"?"بانتظار مراجعة الإدارة":"مفتوحة")+'</b><br>الباقة: '+esc(pendingIntent.plan_name||pendingIntent.plan_code)+' · '+(pendingIntent.billing_cycle==="yearly"?"اشتراك سنوي":"دفعة واحدة")+' · المبلغ: '+money(pendingIntent.amount_egp)+' جنيه<br><button type="button" class="btn full" style="margin-top:10px" id="resumePlanPayment">'+(pendingIntent.stage==="awaiting_review"?"متابعة حالة الدفع":"استكمال الدفع")+'</button></div>':'')+
   (!pendingIntent&&checkoutData.previous?'<div class="notice"><b>'+(checkoutData.previous.stage==="rejected"?"الدفع السابق مرفوض":"الدفع السابق لم يكتمل")+'</b><br>'+(checkoutData.previous.stage==="rejected"?esc(checkoutData.previous.review_note||"لم نقبل الدفعة السابقة."):"المحاولة السابقة انتهت من غير تحويل. ابدأ دفع جديد من تحت.")+'</div>':'')+
   '<div class="plan-comparison-grid">'+plans.map(p=>{
    const current=p.code===effectiveCurrentPlan,monthly=Number(p.monthly_price||0),monthlyPct=Number(p.discount_monthly_percent||0),yearlyPct=Number(p.discount_yearly_percent||0),monthlyPay=Math.round(monthly*(100-monthlyPct)/100),annualBase=monthly*12,annual=Math.round(annualBase*(100-yearlyPct)/100);
    const priceLine=(base,pay,pct)=>pct>0?'<del style="color:#ff666f;text-decoration:line-through;font-size:.88em">'+money(base)+'</del> <b style="color:#35c98a">'+money(pay)+'</b> <small style="color:#35c98a">خصم '+pct+'%</small>':'<b style="color:#35c98a">'+money(pay)+'</b>';
    const upgrade=!current&&planRank[p.code]>planRank[effectiveCurrentPlan]&&Number(p.one_time_price||0)>0;
    /* Moving down is a different question from paying the difference, so it gets its own
     * button and its own screen; it never starts a payment. */
    const downgrade=!current&&planRank[p.code]<planRank[effectiveCurrentPlan];
    const downgradeBtn=downgrade?'<button type="button" class="btn ghost full plan-downgrade-btn" data-downgrade-plan="'+esc(p.code)+'" '+(pending||pendingIntent?"disabled":"")+'>النزول للباقة دي</button>':'';
    const upgradeBtn=upgrade?'<button type="button" class="btn full plan-upgrade-btn" data-upgrade-plan="'+esc(p.code)+'" '+(pending||pendingIntent?"disabled":"")+'>ترقية بدفع الفرق فقط</button>':'';
    const actions=current?'<span class="btn secondary full" aria-disabled="true">باقتك الحالية</span>':'';
    return '<article class="card plan-comparison-card '+(current?"is-current":"")+'"><div class="plan-card-head">'+planMark(p.code)+'<div><h3>'+esc(p.name)+'</h3><small>'+(current?"باقتك الحالية":"باقة متاحة")+'</small></div></div><div class="plan-comparison-price">'+(Number(p.one_time_price||0)>0?money(Number(p.one_time_price))+" · دفعة واحدة":"مجانًا · من غير مدة")+'</div><p class="muted small">'+esc(localizeDigits(planDescription(p,getLanguage()==="ar")))+'</p><ul><li>عدد المنتجات: <b>'+limit(p.products_limit)+'</b></li><li>الطلبات: <b>'+limit(p.monthly_orders_limit)+'</b></li><li>الثيمات: <b>'+Number(p.theme_count||({free:3,starter:5,pro:7,business:10}[p.code]||3))+'</b></li><li>إدارة المخزون: <b>'+feature(p.inventory_level,featureLabels.inventory)+'</b></li><li>التحليلات: <b>'+feature(p.analytics_level,featureLabels.analytics)+'</b></li><li>التخصيص: <b>'+feature(p.customization_level,featureLabels.customization)+'</b></li><li>الدعم: <b>'+esc(supportLabel(p.priority_support))+'</b></li></ul><div class="plan-comparison-note">'+(p.code==="free"?(getLanguage()==="ar"?"الباقة المجانية مفتوحة من غير مدة.":"The free plan has no time limit."):(getLanguage()==="ar"?"دفعة واحدة · مفيش اشتراك شهري · والترقية بعد كده بدفع الفرق بس":"One payment · no monthly subscription · upgrades pay only the difference"))+'</div>'+actions+upgradeBtn+downgradeBtn+'</article>';
   }).join("")+'</div>'+
   (requests.length?'<section class="card plan-request-history"><h3>متابعة طلبات تغيير الباقة</h3>'+requests.map(r=>'<div class="plan-request-row"><div><b>'+esc(r.requested_plan)+'</b><small>'+esc(r.billing_cycle==="yearly"?"سنوي · 12 شهرًا":"شهري · شهر واحد")+' · '+esc(r.created_at||"")+'</small></div><span class="pill '+(r.status==="approved"?"green":r.status==="rejected"?"red":"")+'">'+(statusName[r.status]||esc(r.status))+'</span>'+(r.admin_note?'<p class="muted small">'+esc(r.admin_note)+'</p>':'')+'</div>').join("")+'</section>':'')+
   '<p class="muted small">تغيير الباقة لا يتم إلا بعد مراجعة الإدارة والموافقة على الطلب.</p>';
  const resumeButton=panel.querySelector("#resumePlanPayment");if(resumeButton)resumeButton.onclick=()=>showPlanPayment(pendingIntent,{previous:checkoutData.previous||null});
  panel.querySelectorAll("[data-request-plan]").forEach(b=>b.onclick=()=>openPlanChangeRequest(b.dataset.requestPlan,plans,b.dataset.cycle||"monthly"));
  panel.querySelectorAll("[data-downgrade-plan]").forEach(b=>b.onclick=()=>showDowngradePreview(b.dataset.downgradePlan));
  /* Two steps, inline: the quote is shown in the card, then a second click opens
   * the in-app payment screen. No confirm() dialog, which is unreliable on mobile. */
  panel.querySelectorAll("[data-upgrade-plan]").forEach(b=>b.onclick=async()=>{
   const target=b.dataset.upgradePlan,label=plans.find(x=>x.code===target)?.name||target;
   const card=b.closest("article")||b.parentElement;
   const notice=card?.querySelector(".plan-upgrade-confirm");
   if(!notice){
    b.disabled=true;
    try{
     const quote=await api("/api/plan-upgrade?plan="+encodeURIComponent(target));
     if(quote.blocked){
      const message=quote.blocked==="already_on_plan"?"دي باقتك الحالية بالفعل.":quote.blocked==="payment_in_progress"?"عندك عملية دفع شغالة. كمّلها الأول.":"عندك طلب باقة قيد المراجعة.";
      const box=document.createElement("div");box.className="notice warn plan-upgrade-confirm";
      box.innerHTML='<span>'+esc(message)+'</span> <button type="button" class="btn ghost small" data-upgrade-dismiss="1">تمام</button>';
      b.insertAdjacentElement("afterend",box);
      box.querySelector("[data-upgrade-dismiss]").onclick=()=>{box.remove();b.disabled=false};
      return;
     }
     const box=document.createElement("div");box.className="notice plan-upgrade-confirm";
     box.innerHTML='<b>الترقية لـ '+esc(planLabel(target,label))+' بـ '+money(quote.amount)+'</b><br><span class="muted small">الفرق بين باقتك الحالية والباقة الأعلى، بتدفعه مرة واحدة ومفيش اشتراك شهري.</span><div class="actions"><button type="button" class="btn small" data-upgrade-go="1">تأكيد ومتابعة الدفع</button><button type="button" class="btn ghost small" data-upgrade-dismiss="1">إلغاء</button></div><div class="plan-upgrade-msg"></div>';
     b.insertAdjacentElement("afterend",box);
     box.querySelector("[data-upgrade-dismiss]").onclick=()=>{box.remove();b.disabled=false};
     const go=box.querySelector("[data-upgrade-go]");
     go.onclick=async()=>{
      go.disabled=true;
      const msg=box.querySelector(".plan-upgrade-msg");
      if(msg){msg.className="muted small";msg.textContent="جاري تجهيز الدفع..."}
      try{
       const result=await api("/api/plan-upgrade",{method:"POST",body:JSON.stringify({requested_plan:target})});
       if(Number(result.amount_egp)!==Number(quote.amount))throw new Error("المبلغ اتغير. جرّب تاني.");
       await showPlanPayment(result.payment,{previous:checkoutData.previous||null});
      }catch(e){if(msg){msg.className="error small";msg.textContent=serverMessage(e)}go.disabled=false}
     };
    }catch(e){b.disabled=false;const box=document.createElement("div");box.className="notice warn plan-upgrade-confirm";box.textContent=serverMessage(e);b.insertAdjacentElement("afterend",box)}
   }
  });
 }catch(e){panel.innerHTML='<div class="card error">تعذر تحميل الباقات أو طلبات التغيير: '+esc(e.message)+'</div>'}
}
/* A merchant moving down a tier sees, in his own numbers, what he gives up before
 * anything changes: how many of his products sit above the lower limit, how many
 * campaigns he has, which theme he loses. The list comes from the server
 * (/api/plan-downgrade), which counts his own rows, so this screen cannot tell a
 * softer story than the change delivers. Nothing is applied from here: the confirm
 * button files a request the administrator approves, which is how every plan change
 * on BAYNZO already works. */
async function showDowngradePreview(code){
 const panel=document.querySelector("#panel");if(!panel)return;
 const ar=getLanguage()==="ar";
 panel.innerHTML='<div class="card">'+shareText("بنحسب اللي هتخسره من بيانات متجرك...","Working out what you lose from your own store data...")+'</div>';
 let data;
 try{data=await api("/api/plan-downgrade?plan="+encodeURIComponent(code))}
 catch(error){
  panel.innerHTML='<div class="card error">'+esc(shareText("تعذر حساب اللي هتخسره: ","Could not work out what you lose: "))+esc(serverMessage(error))+'</div>';
  const back=document.createElement("button");back.type="button";back.className="btn secondary";back.textContent=shareText("رجوع للباقات","Back to plans");back.onclick=showPlanComparison;panel.querySelector(".card").append(back);
  return;
 }
 const localizeDigits=text=>ar?String(text??"").replace(/[0-9]/g,d=>"٠١٢٣٤٥٦٧٨٩"[Number(d)]):String(text??"");
 const title=item=>localizeDigits(ar?(item.ar||item.en):(item.en||item.ar));
 const counter=item=>localizeDigits(ar?(item.count_ar||""):(item.count_en||""));
 const effect=item=>localizeDigits(ar?(item.effect_ar||""):(item.effect_en||""));
 const losses=Array.isArray(data.losses)?data.losses:[];
 const fromName=ar?(data.from?.name_ar||data.from?.name||""):(data.from?.name||"");
 const toName=ar?(data.to?.name_ar||data.to?.name||""):(data.to?.name||"");
 const blockedMessage=data.blocked==="payment_in_progress"?shareText("عندك عملية دفع شغالة. كمّلها الأول، وبعدها تقدر تنزل باقتك.","You have a payment in progress. Finish it before changing plan."):data.blocked==="request_in_progress"?shareText("عندك طلب تغيير باقة قيد المراجعة. استنى الرد عليه الأول.","You already have a plan change request waiting for review."):"";
 const countText=ar?localizeDigits(losses.length)+" "+(losses.length===1?"ميزة هتتشال":"مزايا هتتشال"):losses.length+(losses.length===1?" feature is removed":" features are removed");
 const chips=losses.map((item,index)=>'<span class="downgrade-chip" style="--i:'+index+'">'+esc(title(item))+'</span>').join("");
 const rows=losses.map((item,index)=>'<li class="downgrade-loss" style="--i:'+index+'"><div class="downgrade-loss-head"><b>'+esc(title(item))+'</b>'+(counter(item)?'<span class="downgrade-count">'+esc(counter(item))+'</span>':'')+'</div>'+(effect(item)?'<p class="muted small">'+esc(effect(item))+'</p>':'')+'</li>').join("");
 const difference=Number(data.money?.difference||0);
 const moneyNote=ar
  ?'<p class="muted small">باقتك اتدفعت مرة واحدة، فالنزول مش بيرجّع الفرق تلقائيًا'+(difference>0?' — دفعت '+money(Number(data.money?.paid||0))+' جنيه، والباقة اللي بتنزل ليها بـ'+money(Number(data.money?.target||0))+' جنيه، والفرق '+money(difference)+' جنيه مش بيرجع.':'')+' ولو لسه في أول ٧ أيام من استلام الباقة ومتجرك ما استخدمهاش، كلّم الدعم قبل ما تأكد.</p>'
  :'<p class="muted small">Your plan was paid once, so a downgrade does not refund the difference automatically'+(difference>0?' — you paid '+money(Number(data.money?.paid||0))+' EGP, the lower tier is '+money(Number(data.money?.target||0))+' EGP, and the '+money(difference)+' EGP difference is not returned.':'')+' If you are still inside the first 7 days after receiving the plan and the store has not used it, talk to support before confirming.</p>';
 const legacyNote=data.keeps_features?'<div class="notice">'+shareText("متجرك محتفظ بمزايا الباقة القديمة، فالنزول مش هيقفل المزايا دي عندك. اللي بيتغير هو الباقة وحدودها.","Your store keeps the features it had before the one-time switch, so this move does not close them. The tier and its limits are what change.")+'</div>':'';
 panel.innerHTML='<div class="content-head"><div><div class="eyebrow">PLAN DOWNGRADE</div><h2>'+esc(shareText("قبل ما تنزل من «"+fromName+"» لـ«"+toName+"»","Before you move down from "+fromName+" to "+toName))+'</h2><p class="muted small">'+esc(shareText("دي الحاجات اللي متجرك بيستخدمها دلوقتي ومش موجودة في الباقة اللي هتنزل لها. الأرقام من متجرك نفسه.","These are the things your store uses today that the lower plan does not include. The numbers come from your own store."))+'</p></div><button type="button" class="btn ghost small" id="downgradeBack">'+esc(shareText("رجوع للباقات","Back to plans"))+'</button></div>'
  +(blockedMessage?'<div class="notice warn">'+esc(blockedMessage)+'</div>':'')
  +legacyNote
  +(losses.length
   ?'<section class="card downgrade-card"><div class="downgrade-card-head"><div><span class="pill">'+esc(shareText("باقتك الحالية · ","Your plan now · ")+fromName)+'</span><b id="downgradeShedTitle">'+esc(countText)+'</b></div><span class="pill red">'+esc(toName)+'</span></div><div class="downgrade-shed" id="downgradeShed" aria-hidden="true">'+chips+'</div></section><section class="card downgrade-losses"><h3>'+esc(shareText("اللي هتخسره بالظبط","Exactly what you lose"))+'</h3><ul class="downgrade-list">'+rows+'</ul><p class="muted small">'+esc(shareText("مفيش حاجة بتتمسح من بياناتك: المنتجات والطلبات والحملات والتقييمات بتفضل محفوظة. اللي بيتقفل هو الشاشة أو الحد.","Nothing is deleted from your data: products, orders, campaigns and reviews stay stored. What closes is the screen or the limit."))+'</p></section>'
   :'<section class="card"><h3>'+esc(shareText("مفيش حاجة من اللي بتستخدمه هتتشال","Nothing you use today is removed"))+'</h3><p class="muted small">'+esc(shareText("الباقة الجديدة فيها كل حاجة بتستخدمها دلوقتي، فالنزول مش هيقفل أي شاشة عندك.","The lower plan includes everything you use today, so no screen closes."))+'</p></section>')
  +'<section class="card downgrade-money"><h3>'+esc(shareText("الفلوس","Money"))+'</h3>'+moneyNote+'</section>'
  +'<section class="card downgrade-confirm"><label class="checkline"><input type="checkbox" id="downgradeAck" '+(data.blocked?"disabled":"")+'><span>'+esc(shareText("فاهم إن البنود دي هتتشال من متجري بعد موافقة الإدارة، وإن بياناتي هتفضل محفوظة.","I understand these are removed from my store once the administrator approves, and that my data stays stored."))+'</span></label><div class="actions"><button type="button" class="btn" id="downgradeSubmit" '+(data.blocked?"disabled":"")+'>'+esc(shareText("أكد طلب النزول","Confirm the downgrade request"))+'</button><button type="button" class="btn ghost" id="downgradeCancel">'+esc(shareText("إلغاء","Cancel"))+'</button></div><div id="downgradeMsg" class="muted small" role="status"></div></section>';
 /* The falling chips are decoration on top of a screen that already says the same
    thing in words: they are hidden from assistive tech, and a reader who asked for
    less motion gets the settled state immediately. */
 const shed=panel.querySelector("#downgradeShed");
 const reduceMotion=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
 const settle=()=>{if(shed)shed.classList.add("is-shed")};
 if(!shed||reduceMotion||!losses.length)settle();
 else setTimeout(settle,losses.length*90+640);
 const back=panel.querySelector("#downgradeBack");if(back)back.onclick=showPlanComparison;
 const cancel=panel.querySelector("#downgradeCancel");if(cancel)cancel.onclick=showPlanComparison;
 const ack=panel.querySelector("#downgradeAck"),submit=panel.querySelector("#downgradeSubmit"),msg=panel.querySelector("#downgradeMsg");
 if(ack&&submit){ack.onchange=()=>{submit.disabled=!ack.checked||Boolean(data.blocked)}}
 if(submit)submit.onclick=async()=>{
  if(!ack||!ack.checked)return;
  submit.disabled=true;ack.disabled=true;
  if(msg){msg.className="muted small";msg.textContent=shareText("بنبعت الطلب...","Sending the request...")}
  try{
   await api("/api/plan-downgrade",{method:"POST",body:JSON.stringify({requested_plan:code,confirm:true,acknowledged:losses.length})});
   panel.innerHTML='<div class="content-head"><div><div class="eyebrow">PLAN DOWNGRADE</div><h2>'+esc(shareText("الطلب اتبعت للإدارة","The request is with the administrator"))+'</h2></div></div><section class="card downgrade-done"><div class="success-mark">✓</div><p>'+esc(shareText("باقتك لسه «"+fromName+"» زي ما هي. هتتحول لـ«"+toName+"» بعد موافقة الإدارة، وساعتها البنود اللي شفتها بتتشال. بياناتك كلها بتفضل محفوظة.","Your plan is still "+fromName+". It moves to "+toName+" once the administrator approves, and the items you just reviewed are removed then. All your data stays stored."))+'</p><button type="button" class="btn" id="downgradeDone">'+esc(shareText("رجوع للباقات","Back to plans"))+'</button></section>';
   const done=panel.querySelector("#downgradeDone");if(done)done.onclick=showPlanComparison;
  }catch(error){
   if(error.code==="impact_changed"){
    if(msg){msg.className="error small";msg.textContent=shareText("اللي هتخسره اتغير. بنعرضهولك تاني.","What you lose has changed. Showing it again.")}
    setTimeout(()=>showDowngradePreview(code),900);
    return;
   }
   if(msg){msg.className="error small";msg.textContent=serverMessage(error)}
   submit.disabled=false;if(ack)ack.disabled=false;
  }
 };
}
function openPlanChangeRequest(code,plans,billingCycle="monthly"){
 const plan=plans.find(x=>x.code===code);if(!plan)return;
 const monthly=Number(plan.monthly_price||0),paid=monthly>0,annual=billingCycle==="yearly",discount=Number(plan[annual?"discount_yearly_percent":"discount_monthly_percent"]??(annual?30:0)),baseAmount=annual?monthly*12:monthly,amount=Math.round(baseAmount*(100-discount)/100);
 let finalAmount=amount,appliedCoupon="";
 const modal=document.createElement("div");modal.className="modal-back";
 modal.innerHTML='<section class="modal" dir="rtl"><div class="modal-head"><div><div class="eyebrow">SECURE PLAN CHECKOUT</div><h2>تأكيد اختيار الباقة</h2></div><button type="button" class="icon-close" id="closePlanRequest">×</button></div><div class="notice">الباقة المختارة: <b>'+esc(planLabel(code,plan.name))+'</b><br>الدفع: <b>دفعة واحدة · من غير اشتراك شهري أو سنوي</b><br>'+'<div class="plan-payment-price-summary">' +(discount>0?'<div class="plan-payment-old"><span class="pill green">خصم '+discount+'%</span><del>السعر قبل الخصم: '+money(baseAmount)+' جنيه</del></div>':'')+'<div class="plan-payment-current"><span>المبلغ المطلوب</span><b id="planFinalAmount">'+money(finalAmount)+' جنيه</b></div></div><div id="couponAppliedLabel"></div></div>'+(paid?'<div class="field" style="margin:14px 0"><label>كود الخصم</label><div class="actions"><input id="planCouponCode" maxlength="32" placeholder="اكتب كود الخصم" style="flex:1;min-width:0"><button type="button" class="btn secondary" id="applyPlanCoupon">تطبيق الكود</button></div><small id="planCouponMsg" class="muted"></small></div>':'')+'<form id="planRequestForm"><div class="field"><label>ملاحظة (اختياري)</label><textarea name="note" rows="3" maxlength="500" placeholder="اكتب أي تفاصيل تحب توضحها"></textarea></div><button class="btn full" id="sendPlanRequest">'+(paid?'الانتقال للدفع':'إرسال طلب الباقة')+'</button><div id="planRequestMsg"></div></form></section>';
 document.body.append(modal);modal.querySelector("#closePlanRequest").onclick=()=>modal.remove();
 if(paid){
  modal.querySelector("#planCouponCode").oninput=()=>{if(appliedCoupon){appliedCoupon="";finalAmount=amount;modal.querySelector("#planFinalAmount").textContent=money(finalAmount)+" جنيه";modal.querySelector("#couponAppliedLabel").textContent="";modal.querySelector("#planCouponMsg").textContent="اضغط تطبيق مرة أخرى للتحقق من الكود الجديد."}};
  modal.querySelector("#applyPlanCoupon").onclick=async()=>{
   const codeValue=modal.querySelector("#planCouponCode").value.trim(),msg=modal.querySelector("#planCouponMsg"),button=modal.querySelector("#applyPlanCoupon");
   if(!codeValue){msg.className="error";msg.textContent="اكتب كود الخصم أولًا.";return}
   button.disabled=true;msg.className="muted";msg.textContent="جاري التحقق من الكوبون...";
   try{
    const result=await api("/api/coupon",{method:"POST",body:JSON.stringify({code:codeValue,plan:code,billing_cycle:billingCycle})});
    appliedCoupon=result.code;finalAmount=Number(result.amount_egp);
    modal.querySelector("#planFinalAmount").textContent=money(finalAmount)+" جنيه";
    modal.querySelector("#couponAppliedLabel").innerHTML='<br><span class="pill green">تم تطبيق '+esc(result.code)+' · خصم إضافي '+Number(result.discount_percent)+'%</span>';
    msg.className="success";msg.textContent="تم التحقق من الكود وتطبيق الخصم.";
   }catch(err){appliedCoupon="";finalAmount=amount;modal.querySelector("#planFinalAmount").textContent=money(finalAmount)+" جنيه";modal.querySelector("#couponAppliedLabel").textContent="";msg.className="error";msg.textContent=serverMessage(err)}
   finally{button.disabled=false}
  };
 }
 modal.querySelector("#planRequestForm").onsubmit=async e=>{e.preventDefault();const btn=modal.querySelector("#sendPlanRequest"),msg=modal.querySelector("#planRequestMsg");btn.disabled=true;msg.textContent=paid?"جاري تجهيز رابط الدفع...":"جاري إرسال الطلب...";try{const payload={requested_plan:code,billing_cycle:billingCycle,note:new FormData(e.target).get("note")||""};if(paid){if(appliedCoupon)payload.coupon_code=appliedCoupon;const result=await api("/api/plan-payment-intents",{method:"POST",body:JSON.stringify(payload)});if(Number(result.amount_egp)!==finalAmount)throw new Error("مبلغ الدفع المحسوب لا يطابق السعر المعروض. أعد التحقق من الكوبون.");modal.remove();await showPlanPayment(result.payment);return;}await api("/api/plan-requests",{method:"POST",body:JSON.stringify(payload)});msg.className="success";msg.textContent="تم إرسال طلب الباقة للإدارة.";e.target.hidden=true;await showPlanComparison()}catch(err){msg.className="error";msg.textContent=serverMessage(err);btn.disabled=false}};
}
function printSubscriptionInvoice(invoice){
 const w=window.open("","_blank");
 if(!w){alert("اسمح بفتح نافذة جديدة لطباعة الفاتورة.");return}
 const status=({paid:"مدفوعة",pending:"بانتظار الدفع",draft:"مسودة",void:"ملغاة",refunded:"مستردة"})[invoice.status]||invoice.status||"—";
 const html='<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>فاتورة اشتراك BAYNZO</title><style>body{font-family:Arial,sans-serif;color:#171717;margin:40px;line-height:1.8}.sheet{max-width:760px;margin:auto;border:1px solid #ddd;border-radius:18px;padding:32px}.brand{font-size:24px;font-weight:800;color:#98713b}.muted{color:#666;font-size:13px}.line{display:flex;justify-content:space-between;gap:20px;padding:14px 0;border-bottom:1px solid #eee}.amount{font-size:28px;font-weight:800;color:#8a642f}.foot{margin-top:36px;border-top:1px solid #eee;padding-top:14px}@media print{body{margin:0}.sheet{border:0;border-radius:0}}</style></head><body><main class="sheet"><div class="brand">BAYNZO ADMIN</div><h1>فاتورة اشتراك</h1><p class="muted">مستند سجل مالي صادر من منصة BAYNZO</p><div class="line"><span>الوصف</span><b>'+esc(invoice.description||"فاتورة اشتراك")+'</b></div><div class="line"><span>رقم المرجع</span><b>'+bdi(invoice.reference_id||invoice.id||"—")+'</b></div><div class="line"><span>التاريخ</span><b>'+esc(invoice.created_at||"—")+'</b></div><div class="line"><span>الحالة</span><b>'+esc(status)+'</b></div><div class="line"><span>الإجمالي</span><strong class="amount">'+esc(money(invoice.amount_egp))+' جنيه مصري</strong></div><div class="foot muted">يرجى الاحتفاظ بهذه الفاتورة للرجوع إليها عند الحاجة.</div></main><script>window.onload=()=>setTimeout(()=>window.print(),250)<\/script></body></html>';
 w.document.open();w.document.write(html);w.document.close();
}

/* --- Share your store: QR code, WhatsApp share, share card --------------- */
function shareText(ar,en){return getLanguage()==="ar"?ar:en}
async function copyShareText(text){
 try{await navigator.clipboard.writeText(text);return true}
 catch{
  const area=document.createElement("textarea");area.value=text;area.setAttribute("readonly","");area.style.position="fixed";area.style.opacity="0";document.body.append(area);area.select();
  let ok=false;try{ok=document.execCommand("copy")}catch{ok=false}area.remove();return ok;
 }
}

/* Draw the share card with the store's own text and photo. */
function paintShareCard(canvas){
 const product=shareCardProduct();
 const origin=location.origin,slug=store?.slug||"";
 return drawShareCard(canvas,{
  name:store?.name||"",
  product,
  url:product?productUrl(origin,slug,product.id):storeUrl(origin,slug),
  priceText:product&&product.price!==undefined&&product.price!==null?money(product.price):"",
  footerText:shareText("الدفع عند الاستلام · اطلب الآن","Cash on delivery · Order now"),
  imageUrl:product?.id?`/api/public/store/${encodeURIComponent(slug)}/card-image?product=${encodeURIComponent(product.id)}`:null,
  placeholderUrl:"/baynzo-mark.png",
 });
}
function shareCardProduct(){return products.find(x=>x.image_url)||products[0]||null}

function renderShareTab(p){
 const lang=getLanguage();
 const slug=store?.slug||"";
 const origin=location.origin;
 const link=storeUrl(origin,slug);
 const cardProduct=shareCardProduct();
 const cardLink=cardProduct?productUrl(origin,slug,cardProduct.id):link;
 p.innerHTML=`<div class="content-head"><div><div class="eyebrow">${shareText("شارك متجرك","SHARE YOUR STORE")}</div><h2>${shareText("شارك متجرك","Share your store")}</h2><p class="muted small">${shareText("رابط متجرك بقى يظهر باسمه وصورته على واتساب وفيسبوك، ومعه كود QR للطباعة وصورة جاهزة للستوري.","Your store link now previews with its name and photo on WhatsApp and Facebook, with a printable QR code and a ready story image.")}</p></div></div>
 <section class="card share-block share-link-block"><h3>${shareText("رابط المتجر","Store link")}</h3><p class="muted small">${shareText("لما تبعته على واتساب أو فيسبوك هيظهر باسم متجرك وصورة أول منتج عندك.","When you send it on WhatsApp or Facebook it previews with your store name and your first product photo.")}</p><div class="share-link-row"><code>${bdi(link)}</code><button class="btn secondary small" id="shareCopyLink">${shareText("نسخ الرابط","Copy link")}</button></div><div class="actions share-actions"><button class="btn" id="shareWhatsapp" type="button">${shareText("شارك على واتساب","Share on WhatsApp")}</button><button class="btn secondary" id="shareCopyMessage" type="button">${shareText("نسخ رسالة المشاركة","Copy share message")}</button></div></section>
 <section class="card share-block share-qr-block"><div class="share-qr-copy"><h3>${shareText("كود QR للمتجر","Store QR code")}</h3><p class="muted small">${shareText("اطبع الكود وعلّقه في المحل أو على الكاشير. العميل يفتح الكاميرا على الكود ويدخل متجرك على طول.","Print the code and put it in the shop or on the counter. A customer points the camera at it and lands in your store.")}</p><div class="actions"><a class="btn secondary" id="shareQrDownload" href="${esc(qrImageUrl(slug,{size:2048,download:true}))}" download>${shareText("تحميل الكود (PNG للطباعة)","Download QR (PNG)")}</a><a class="btn ghost" href="${esc(qrImageUrl(slug,{format:"svg",download:true}))}" download>${shareText("نسخة SVG للمطبعة","SVG for the printer")}</a></div><p class="muted small">${shareText("مقاس الطباعة 2048 بكسل، والكود بيفضل واضح لو طبعته كبير.","Print size is 2048 px, and the code stays sharp at any size.")}</p></div><div class="share-qr-figure"><img class="share-qr-image" id="shareQrImage" src="${esc(qrImageUrl(slug,{size:1024}))}" width="240" height="240" alt="${shareText("كود QR لمتجرك","QR code for your store")}" loading="lazy"><span class="muted small">${shareText("امسح الكود بكاميرا الموبايل","Scan with a phone camera")}</span></div></section>
 <section class="card share-block share-card-block"><div class="share-card-copy"><h3>${shareText("صورة مشاركة للستوري","Share card for your story")}</h3><p class="muted small">${shareText("صورة جاهزة فيها اسم متجرك وصورة منتج ورابط المتجر. حمّلها وانشرها في الستوري أو البوست.","A ready image with your store name, a product photo and your store link. Download it and post it to a story or a post.")}</p><div class="actions"><button class="btn secondary" id="shareCardDownload" type="button">${shareText("تحميل صورة المشاركة","Download share card")}</button><span class="muted small" id="shareCardStatus">${shareText("بيتم تجهيز الصورة…","Preparing the image…")}</span></div></div><figure class="share-card-preview"><canvas id="shareCardCanvas" width="1080" height="1920" aria-label="${shareText("معاينة صورة المشاركة","Share card preview")}"></canvas></figure></section>
 <section class="card share-block share-products-block"><h3>${shareText("شارك منتج معيّن","Share a single product")}</h3><p class="muted small">${shareText("لكل منتج صفحة خاصة بيه، ولما تبعتها تظهر باسم المنتج وصورته وسعره.","Every product has its own page; a shared product link previews with its name, photo and price.")}</p><div class="share-product-list" id="shareProductList">${products.length?products.map(item=>`<div class="share-product-row"><div><b>${esc(item.name)}</b><small class="muted">${money(item.price)} · ${shareText("المخزون","stock")}: ${Number(item.stock)}</small></div><div class="actions"><button class="btn ghost small" data-share-product-copy="${esc(item.id)}" type="button">${shareText("نسخ الرابط","Copy link")}</button><button class="btn ghost small" data-share-product-wa="${esc(item.id)}" type="button">${shareText("واتساب","WhatsApp")}</button><a class="btn ghost small" href="${esc(productUrl(origin,slug,item.id))}" target="_blank" rel="noopener">${shareText("فتح","Open")} ↗</a></div></div>`).join(""):`<div class="empty">${shareText("أضف منتجات الأول علشان تشاركها.","Add products first to share them.")}</div>`}</div></section>`;

 const copy=copyShareText;
 const message=shareMessage({origin,slug,name:store?.name,lang});
 p.querySelector("#shareCopyLink").onclick=async event=>{
  const done=await copy(link);
  event.currentTarget.textContent=done?shareText("تم نسخ الرابط ✓","Link copied ✓"):shareText("تعذر النسخ","Copy failed");
  localStorage.setItem("baynzo_onboarding_link_shared_"+current.id,"1");
 };
 p.querySelector("#shareCopyMessage").onclick=async event=>{
  const done=await copy(message);
  event.currentTarget.textContent=done?shareText("تم نسخ الرسالة ✓","Message copied ✓"):shareText("تعذر النسخ","Copy failed");
 };
 p.querySelector("#shareWhatsapp").onclick=()=>{
  localStorage.setItem("baynzo_onboarding_link_shared_"+current.id,"1");
  window.open(whatsappShareUrl({origin,slug,name:store?.name,lang}),"_blank","noopener");
 };
 const qrImage=p.querySelector("#shareQrImage");
 if(qrImage)qrImage.onerror=()=>{qrImage.replaceWith(Object.assign(document.createElement("p"),{className:"error",textContent:shareText("تعذر تحميل كود QR. جرّب تحديث الصفحة.","The QR code could not load. Try reloading the page.")}))};

 const canvas=p.querySelector("#shareCardCanvas");
 const status=p.querySelector("#shareCardStatus");
 const downloadButton=p.querySelector("#shareCardDownload");
 if(canvas&&status){
  const draw=()=>paintShareCard(canvas);
  draw().then(()=>{status.textContent=shareText("جاهزة للتحميل · 1080×1920","Ready to download · 1080×1920")}).catch(error=>{
   status.className="error small";status.textContent=serverMessage(error)||shareText("تعذر تجهيز الصورة","The image could not be prepared");
   if(downloadButton)downloadButton.disabled=true;
  });
  if(downloadButton)downloadButton.onclick=async()=>{
   downloadButton.disabled=true;
   const previous=status.textContent;status.textContent=shareText("جاري تجهيز الملف…","Preparing the file…");
   try{
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
    if(!blob)throw new Error(shareText("تعذر إنشاء الصورة","The image could not be created"));
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;link.download=shareCardFileName(slug,{product:cardProduct});document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),4000);
    status.className="muted small";status.textContent=shareText("تم تحميل الصورة ✓","Image downloaded ✓");
   }catch(error){status.className="error small";status.textContent=serverMessage(error)||previous}
   finally{downloadButton.disabled=false}
  };
 }
 for(const button of p.querySelectorAll("[data-share-product-copy]"))button.onclick=async()=>{
  const item=products.find(x=>x.id===button.dataset.shareProductCopy);
  if(!item)return;
  const done=await copy(productUrl(origin,slug,item.id));
  button.textContent=done?shareText("تم النسخ ✓","Copied ✓"):shareText("تعذر النسخ","Copy failed");
 };
 for(const button of p.querySelectorAll("[data-share-product-wa]"))button.onclick=()=>{
  const item=products.find(x=>x.id===button.dataset.shareProductWa);
  if(!item)return;
  window.open(whatsappShareUrl({origin,slug,name:store?.name,lang,product:item}),"_blank","noopener");
 };
}

/* Plan descriptions live in the database in one language at a time. Render the
 * page language instead: keep the row when it is already in that language, and
 * otherwise use the catalogue tagline, which exists in both. */
const PLAN_TAGLINES={free:{ar:"متجرك الأول، من غير مدة ومن غير فلوس.",en:"Your first store, with no time limit and no cost."},starter:{ar:"لمتجر بدأ يبيع: 100 منتج وكل القوالب.",en:"For a store that started selling: 100 products and every theme."},pro:{ar:"لمتجر شغّال: منتجات غير محدودة وتحليلات وتنبؤ مخزون وحملات.",en:"For a working store: unlimited products, analytics, stock forecasting and campaigns."},business:{ar:"لمتجر كبير: كل حاجة، وأعلى أولوية دعم، وتجهيز معانا.",en:"For a bigger store: everything, top support priority, and setup with us."}};
function planDescription(plan,arabic){
 const text=String(plan?.description||"");
 const isArabic=/[\u0600-\u06FF]/.test(text);
 if(text&&isArabic===Boolean(arabic))return text;
 const tagline=PLAN_TAGLINES[plan?.code];
 return tagline?(arabic?tagline.ar:tagline.en):text;
}
let dashboardTab="overview";
/* The active tab survives background refreshes: the notification/service-status pass used to call
   renderDashboard() with no argument and drop the merchant back on the overview while they were
   working in products or orders. */
/* A link from the new-order email lands on the merchant's orders with that order
   open and marked, so the mail is one click from the thing it is about. */
function focusDashboardOrder(orderId){
 const wanted=String(orderId||"").trim();if(!wanted)return;
 renderDashboard("orders");
 const card=document.querySelector('[data-order-id="'+wanted.replace(/["\\]/g,"")+'"]');
 if(!card)return;
 const details=card.querySelector("details");if(details)details.open=true;
 card.classList.add("order-focused");
 try{card.scrollIntoView({block:"center"})}catch{}
}
/* The low-stock notice. It lists the products at or below the line the merchant set, with
   what is left and the line it crossed, and a way to open the products page. */
function lowStockNoticeHtml(items){
 const ar=getLanguage()==="ar";
 return `<section class="card low-stock-notice" id="lowStockNotice" role="status"><div class="content-head" style="margin-bottom:8px"><div><div class="eyebrow">LOW STOCK</div><h3>${ar?"منتجات على وشك النفاد":"Products running out"}</h3><p class="muted small">${ar?"الكمية وصلت للحد اللي حددته أو أقل. راجع المخزون قبل ما يخلص.":"Stock has reached the threshold you set, or gone below it. Restock before it runs out."}</p></div><div class="actions"><button type="button" class="btn secondary small" id="lowStockOpenProducts">${ar?"عرض المنتجات":"View products"}</button><button type="button" class="btn ghost small" id="dismissLowStock" aria-label="${ar?"إخفاء تنبيه المخزون":"Hide the low-stock notice"}">${ar?"إخفاء":"Hide"} ✕</button></div></div><ul class="low-stock-list">${items.map(x=>`<li><b>${esc(x.name)}</b><small>${ar?"متبقي":"left"} <span data-verbatim>${Number(x.stock)}</span> · ${ar?"الحد":"limit"} <span data-verbatim>${Number(x.threshold)}</span></small></li>`).join("")}</ul></section>`;
}
/* ---------- التسويق بالإيميل: شاشة التاجر ----------
   The merchant's own view of the same feature: the switch that turns the popup
   on, the delay before a cart reminder goes out, the list the store owns, and
   every message the platform sent for it. It reads and writes one endpoint,
   /api/marketing-email, which scopes everything to this store. */
function renderEmailMarketing(panel){
 panel.innerHTML='<div class="content-head"><div><div class="eyebrow">EMAIL MARKETING</div><h2>التسويق بالإيميل</h2><p class="muted small">اجمع إيميلات عملائك بعرض بسيط، وابعتلهم رسالة لو سابوا سلتهم، وشوف قايمة عملائك من هنا. الرسائل بتتبعت من إيميل BAYNZO الرسمي بإسم متجرك.</p></div><button type="button" class="btn secondary" id="emailMarketingRefresh">تحديث</button></div><div id="emailMarketingBody"><div class="card">جاري تحميل بيانات التسويق...</div></div>';
 const body=panel.querySelector("#emailMarketingBody");
 const refresh=panel.querySelector("#emailMarketingRefresh");
 let data=null;
 const load=async()=>{
  try{data=await api("/api/marketing-email")}catch(error){body.innerHTML='<div class="card error">'+esc(serverMessage(error))+'</div>';return}
  paint();
 };
 const paint=()=>{
  const s=data.settings||{},st=data.stats||{},leads=data.leads||[],emails=data.emails||[];
  const flag=(value,name,label,hint)=>'<label class="checkline" style="margin:10px 0"><input type="checkbox" name="'+name+'" '+(Number(value)?"checked":"")+'><span><b>'+esc(label)+'</b>'+(hint?'<small class="muted">'+esc(hint)+'</small>':'')+'</span></label>';
  body.innerHTML=
   (data.transport?.configured?'':'<div class="card error" style="margin-bottom:14px"><b>الإرسال مش متظبط على السيرفر</b><p class="small">مفيش طبقة بريد متظبطة، فالإيميلات هتتسجل على إنها «مش اتبعتت» لحد ما تتظبط. البوب أب والقايمة بيشتغلوا عادي.</p></div>')+
   (data.available?'':'<div class="card error" style="margin-bottom:14px"><b>الميزة محتاجة تحديث قاعدة البيانات</b><p class="small">جداول التسويق الجديدة لسه ما اتعملتش على السيرفر ده.</p></div>')+
   '<div class="grid2"><div class="stat"><small>إيميلات في القائمة</small><b>'+Number(st.leads||0)+'</b></div><div class="stat"><small>مشتركين فعليين</small><b>'+Number(st.subscribed||0)+'</b></div><div class="stat"><small>سلات مستنية الاسترجاع</small><b>'+Number(st.carts_open||0)+'</b></div><div class="stat"><small>سلات رجعت واتطلبت</small><b>'+Number(st.carts_recovered||0)+'</b></div><div class="stat"><small>إيميلات اتبعتت</small><b>'+Number(st.emails_sent||0)+'</b></div><div class="stat"><small>قيمة السلات اللي رجعت</small><b>'+money(st.recovered_value||0)+'</b></div></div>'+
   '<form class="card" id="emailMarketingForm" style="margin-top:16px"><div class="eyebrow">إعدادات العرض والمتابعة</div><h3>البوب أب والسلة المتروكة</h3>'+
   flag(s.popup_enabled,"popup_enabled","فعّل البوب أب على واجهة المتجر","بيظهر لزائر جديد مرة واحدة، وبيدي كود خصم مقابل الإيميل.")+
   '<div class="grid2"><div class="field"><label>عنوان البوب أب</label><input name="popup_headline" maxlength="120" value="'+esc(s.popup_headline||"")+'"></div><div class="field"><label>نسبة الخصم %</label><input name="discount_percent" type="number" min="0" max="90" value="'+Number(s.discount_percent||0)+'"></div></div>'+
   '<div class="field"><label>نص البوب أب</label><textarea name="popup_text" rows="2" maxlength="400">'+esc(s.popup_text||"")+'</textarea></div>'+
   flag(s.welcome_email,"welcome_email","ابعت رسالة ترحيب بكود الخصم","رسالة واحدة لكل إيميل جديد.")+
   flag(s.abandoned_enabled,"abandoned_enabled","ابعت رسالة للسلة المتروكة","رسالة واحدة لكل سلة، بعد المدة اللي تحت.")+
   '<div class="field"><label>بعد كام دقيقة من ترك السلة</label><input name="abandoned_delay_minutes" type="number" min="20" max="10080" value="'+Number(s.abandoned_delay_minutes||0)+'"><small class="muted">٦٠ دقيقة مناسبة لأغلب المتاجر. أقل مدة ٢٠ دقيقة، عشان الزائر اللي لسه بيكتب إيميله مش «سلة متروكة».</small></div>'+
   '<div class="actions"><button class="btn" type="submit">حفظ الإعدادات</button><button class="btn secondary" type="button" id="emailMarketingTest">ابعت تجربة على إيميلي</button><button class="btn secondary" type="button" id="emailMarketingSweep">شغّل استرجاع السلات دلوقتي</button><a class="btn ghost" href="/api/marketing-email?export=csv">نزّل القائمة CSV</a></div><div id="emailMarketingMsg" class="muted small" data-verbatim></div></form>'+
   '<section class="card" style="margin-top:16px"><div class="eyebrow">قايمة عملائك</div><h3>الإيميلات اللي جمعتها</h3>'+
   (leads.length?'<div class="marketing-table">'+leads.map(lead=>'<div class="marketing-row"><div><b dir="ltr">'+esc(lead.email)+'</b><small>'+esc(lead.source||"popup")+' · '+esc(lead.created_at||"")+'</small></div><div class="marketing-row-side">'+(lead.coupon_code?'<code dir="ltr">'+esc(lead.coupon_code)+'</code><small>'+(Number(lead.uses||0)>=Number(lead.max_uses||1)?"اتستخدم":"متاح")+'</small>':'<small>بدون كود</small>')+'<span class="pill '+(lead.status==="subscribed"?"green":"")+'">'+(lead.status==="subscribed"?"مشترك":"ملغي")+'</span><button type="button" class="btn ghost small" data-delete-lead="'+esc(lead.id)+'">حذف</button></div></div>').join("")+'</div>':'<div class="empty">لسه مفيش إيميلات. فعّل البوب أب، وأول زائر يسيب إيميله هيظهر هنا.</div>')+
   '</section>'+
   '<section class="card" style="margin-top:16px"><div class="eyebrow">سجل الرسائل</div><h3>كل رسالة اتبعتت باسم متجرك</h3>'+
   (emails.length?'<div class="marketing-table">'+emails.map(mail=>'<div class="marketing-row"><div><b>'+esc(mail.subject||"رسالة")+'</b><small dir="ltr">'+esc(mail.recipient||"")+'</small></div><div class="marketing-row-side"><span class="pill '+(mail.status==="sent"?"green":mail.status==="failed"?"red":"")+'">'+(mail.status==="sent"?"اتبعتت":mail.status==="failed"?"فشلت":"اتخطت")+'</span><small>'+esc(mail.kind||"")+' · '+esc(mail.created_at||"")+'</small>'+(mail.detail?'<small class="muted">'+esc(mail.detail)+'</small>':'')+'</div></div>').join("")+'</div>':'<div class="empty">مفيش رسائل لسه.</div>')+
   '</section>'+
   '<section class="card" style="margin-top:16px"><div class="eyebrow">DELIVERABILITY</div><h3>إزاي تخلّي الرسائل توصل للـinbox</h3><ul class="muted small" style="line-height:1.9;padding-inline-start:18px"><li>الرسائل بتتبعت من إيميل BAYNZO الرسمي عبر جوجل، فالتوقيع (SPF وDKIM) بتاع جوجل هو اللي بيحميها.</li><li>جوجل بتحدد عدد الرسائل اليومية من الحساب المجاني (حوالي ٥٠٠ رسالة في اليوم)، وده كافي لمتجر صغير ومش كافي لمتجر كبير.</li><li>رسائل تسويقية كتير من عنوان gmail معرّضة تروح للسبام. الحل الحقيقي: دومين خاص بالمتجر + SPF وDKIM، ولما تحب نعمله قولّي.</li><li>كل رسالة فيها رابط إلغاء اشتراك شغال، واللي بيلغي بيتشال من القايمة على طول.</li></ul></section>';
  const form=body.querySelector("#emailMarketingForm");
  form.onsubmit=async event=>{
   event.preventDefault();
   const button=form.querySelector("button[type=submit]"),msg=body.querySelector("#emailMarketingMsg");
   const values=Object.fromEntries(new FormData(form));
   const payload={action:"settings",popup_enabled:values.popup_enabled?1:0,welcome_email:values.welcome_email?1:0,abandoned_enabled:values.abandoned_enabled?1:0,popup_headline:values.popup_headline,popup_text:values.popup_text,discount_percent:Number(values.discount_percent||0),abandoned_delay_minutes:Number(values.abandoned_delay_minutes||0)};
   button.disabled=true;msg.className="muted small";msg.textContent="جاري الحفظ...";
   try{await api("/api/marketing-email",{method:"POST",body:JSON.stringify(payload)});msg.className="success";msg.textContent="تم حفظ الإعدادات.";await load()}
   catch(error){msg.className="error";msg.textContent=serverMessage(error)}
   finally{button.disabled=false}
  };
  body.querySelector("#emailMarketingTest").onclick=async event=>{
   const msg=body.querySelector("#emailMarketingMsg"),button=event.currentTarget;
   button.disabled=true;msg.className="muted small";msg.textContent="جاري إرسال رسالة تجريبية لإيميلك...";
   try{const result=await api("/api/marketing-email",{method:"POST",body:JSON.stringify({action:"test"})});msg.className="success";msg.textContent="اتبعتت تجربة على "+result.sent_to+". لو مش لاقيها، بص في السبام.";}
   catch(error){msg.className="error";msg.textContent=serverMessage(error)}
   finally{button.disabled=false}
  };
  body.querySelector("#emailMarketingSweep").onclick=async event=>{
   const msg=body.querySelector("#emailMarketingMsg"),button=event.currentTarget;
   button.disabled=true;msg.className="muted small";msg.textContent="بندور على سلات مستنية...";
   try{const result=await api("/api/marketing-email",{method:"POST",body:JSON.stringify({action:"sweep"})});msg.className="success";msg.textContent=result.sent?("اتبعتت "+result.sent+" رسالة استرجاع."):(result.reason==="no_transport"?"الإرسال مش متظبط على السيرفر، فمفيش رسائل اتبعتت.":"مفيش سلات مستنية دلوقتي.");await load()}
   catch(error){msg.className="error";msg.textContent=serverMessage(error)}
   finally{button.disabled=false}
  };
  body.querySelectorAll("[data-delete-lead]").forEach(button=>button.onclick=async()=>{
   if(!confirm("تحذف الإيميل ده من القايمة؟"))return;
   try{await api("/api/marketing-email",{method:"POST",body:JSON.stringify({action:"delete_lead",id:button.dataset.deleteLead})});await load()}catch(error){alert(serverMessage(error))}
  });
 };
 refresh.onclick=load;
 load();
}

function renderDashboard(tab){tab=tab||dashboardTab;dashboardTab=tab;const canCampaigns=Number(store?.legacy_access)===1||["pro","business"].includes(String(store?.plan||"")),countNew=orders.filter(o=>o.status==="new").length,setupComplete=Boolean(store?.name&&store?.delivery_fee!==undefined&&store?.delivery_fee!==null),onboardingLinkKey="baynzo_onboarding_link_shared_"+current.id,linkShared=localStorage.getItem(onboardingLinkKey)==="1";
/* A dismissed low-stock notice stays dismissed for the products the merchant hid, and comes
   back on its own when another product drops to its line. An id is forgotten as soon as that
   product is no longer low, so the same product can raise the notice again after a restock. */
const lowStockKey="baynzo_low_stock_dismissed_"+current.id,lowStockIds=(lowStock||[]).map(x=>String(x.id)),lowStockStored=(()=>{try{const raw=JSON.parse(localStorage.getItem(lowStockKey)||"[]");return Array.isArray(raw)?raw.map(String):[]}catch{return []}})(),lowStockDismissed=lowStockStored.filter(id=>lowStockIds.includes(id));
if(lowStockDismissed.length!==lowStockStored.length){try{localStorage.setItem(lowStockKey,JSON.stringify(lowStockDismissed))}catch{}}
const lowStockVisible=(lowStock||[]).filter(x=>!lowStockDismissed.includes(String(x.id))),stockAlertsOn=currentPlan?.inventory_level==="advanced";
document.body.classList.add("customer-dashboard");const base=`<div class="wrap customer-console plan-tier-${esc(store?.plan||"free")}"><header class="top"><a class="brand" href="/"><img class="brand-icon" src="/baynzo-mark.svg" alt="BAYNZO crowned bat">BAYNZO<span>.</span></a><div class="nav"><span>${esc(current.name)}</span><span class="account-plan-chip tier-${esc(store?.plan||"free")}">${esc(currentPlan?.name||store?.plan||"Free")}</span><button class="btn ghost" id="logout">Sign out</button></div></header>${(serviceStatus?.status&&serviceStatus.status!=="operational")||serviceStatus?.incidents?.length?'<div class="notice" style="margin:14px 0"><b>'+esc(serviceStatus.status==="maintenance"?"صيانة المنصة":serviceStatus.status==="degraded"?"أداء الخدمة":"حالة الخدمة")+'</b> · '+esc(serviceStatus.message||"هناك تحديث على حالة الخدمة. راجعنا قريبًا.")+(serviceStatus.incidents||[]).map(x=>'<p class="small" style="margin:6px 0 0"><b>'+esc(x.title)+'</b> · '+esc(x.message||x.status)+'</p>').join("")+'</div>':''}<div class="dash"><aside class="side"><div class="gold" style="font-weight:800;padding:8px 10px">${esc(store?.name||"My Store")}</div><a href="#" data-tab="overview" class="${tab==="overview"?"active":""}">Overview</a><a href="#" data-tab="products" class="${tab==="products"?"active":""}">Products</a><a href="#" data-tab="reviews" class="${tab==="reviews"?"active":""}">Reviews</a><a href="#" data-tab="orders" class="${tab==="orders"?"active":""}">Orders ${countNew?`<span class="pill">${countNew}</span>`:""}</a><a href="#" data-tab="settings" class="${tab==="settings"?"active":""}">Store settings</a><a href="#" data-tab="support" class="${tab==="support"?"active":""}">Customer support</a><a href="#" data-tab="notifications" class="${tab==="notifications"?"active":""}">الإشعارات ${customerUnread?`<span class="pill">${customerUnread}</span>`:""}</a>${canCampaigns?`<a href="#" data-tab="campaigns" class="${tab==="campaigns"?"active":""}">التسويق والحملات</a><a href="#" data-tab="share" class="${tab==="share"?"active":""}">${getLanguage()==="en"?"Share your store":"شارك متجرك"}</a>`:""}<a href="#" data-tab="email-marketing" class="${tab==="email-marketing"?"active":""}">التسويق بالإيميل</a><a href="#" data-tab="feedback" class="${tab==="feedback"?"active":""}">تقييم تجربتك</a><a href="#" data-tab="help" class="${tab==="help"?"active":""}">مركز المساعدة</a><a href="#" data-tab="plans" class="${tab==="plans"?"active":""}">الباقات والمميزات</a><a href="/s/${esc(store.slug)}" target="_blank">View storefront ↗</a></aside><main class="content" id="panel"></main></div></div></div>`;shell(base);document.querySelectorAll("[data-tab]").forEach(a=>a.onclick=e=>{e.preventDefault();renderDashboard(a.dataset.tab)});document.querySelector("#logout").onclick=async()=>{await api("/api/auth/logout",{method:"POST"});location.href="/"};const p=document.querySelector("#panel");if(tab==="overview")p.innerHTML=`<div class="content-head"><div><div class="eyebrow">Store dashboard</div><h2>Welcome, ${esc(current.name)}</h2><p class="muted small">Here is what is happening in your store.</p></div><a class="btn" href="/s/${esc(store.slug)}" target="_blank">Visit storefront ↗</a></div>${lowStockVisible.length?lowStockNoticeHtml(lowStockVisible):""}${(!setupComplete||products.length===0||!linkShared)?`<section class="card store-onboarding" style="margin-bottom:16px"><div class="eyebrow">FIRST STEPS</div><h3>جهّز متجرك</h3><p class="muted small">كمّل الخطوات الأساسية، وكل حالة بتتحدث من بيانات متجرك المحفوظة.</p><div class="onboarding-step"><span class="pill ${setupComplete?"green":""}">${setupComplete?"✓":"1"}</span><div><b>اضبط اسم المتجر ورسوم التوصيل</b><small>رقم واتساب اختياري لتسهيل تواصل العملاء.</small></div><button class="btn secondary small" data-onboard-settings>فتح الإعدادات</button></div><div class="onboarding-step"><span class="pill ${products.length?"green":""}">${products.length?"✓":"2"}</span><div><b>أضف أول منتج</b><small>${products.length?products.length+" منتجات نشطة":"أضف الاسم والسعر والكمية والصورة."}</small></div><button class="btn secondary small" data-onboard-product>${products.length?"عرض المنتجات":"إضافة منتج"}</button></div><div class="onboarding-step"><span class="pill ${linkShared?"green":""}">${linkShared?"✓":"3"}</span><div><b>افتح متجرك وشارك الرابط</b><small>${bdi("/s/"+store.slug)}</small></div><div class="actions"><button class="btn secondary small" data-onboard-copy>نسخ</button><button class="btn ghost small" data-onboard-open>فتح</button></div></div></section>`:""}<div class="grid2"><div class="stat"><small>Total orders</small><b>${orders.length}</b></div><div class="stat"><small>New orders</small><b>${countNew}</b></div><div class="stat"><small>Active products</small><b>${products.length}</b></div><div class="stat"><small>Order value</small><b>${money(orders.reduce((s,o)=>s+o.total,0))}</b></div></div>${merchantStats?`<div class="card" style="margin-top:16px" id="merchantStatsCard"><div class="eyebrow">${getLanguage()==="ar"?"أرقام الأسبوع":"This week"}</div><h3>${getLanguage()==="ar"?"نظرة سريعة على متجرك":"A quick look at your store"}</h3><div class="grid2"><div class="stat"><small>${getLanguage()==="ar"?"طلبات النهارده":"Orders today"}</small><b>${Number(merchantStats.orders_today||0).toLocaleString(getLanguage()==="ar"?"ar-EG":"en-GB")}</b></div><div class="stat"><small>${getLanguage()==="ar"?"طلبات الأسبوع":"Orders this week"}</small><b>${Number(merchantStats.orders_week||0).toLocaleString(getLanguage()==="ar"?"ar-EG":"en-GB")}</b></div><div class="stat"><small>${getLanguage()==="ar"?"إيراد الأسبوع":"Revenue this week"}</small><b>${money(merchantStats.revenue_week||0)}</b></div><div class="stat"><small>${getLanguage()==="ar"?"منتجات من غير مبيعات":"Products with no sales"}</small><b>${Number(merchantStats.products_without_sales||0).toLocaleString(getLanguage()==="ar"?"ar-EG":"en-GB")}</b></div></div><p class="muted small">${getLanguage()==="ar"?"الأسبوع بيبدأ السبت، والإيراد من غير الطلبات الملغية.":"The week starts on Saturday, and revenue excludes cancelled orders."} ${getLanguage()==="ar"?"عدد زيارات المتجر مش متسجل عندنا، فمش بنعرض رقم زيارات.":"We do not record store visits, so there is no visits number here."}</p>${merchantStats.products_without_sales_names&&merchantStats.products_without_sales_names.length?`<p class="muted small">${getLanguage()==="ar"?"منها:":"For example:"} ${merchantStats.products_without_sales_names.map(name=>esc(name)).join(" · ")}</p>`:""}</div>`:""}${currentPlan?.analytics_level==="advanced"?`<div class="card" style="margin-top:16px"><div class="eyebrow">Advanced analytics</div><h3>Sales — last 7 days</h3><div class="grid2"><div class="stat"><small>Revenue</small><b>${money(analytics.daily.reduce((sum,x)=>sum+Number(x.revenue||0),0))}</b></div><div class="stat"><small>Orders</small><b>${analytics.daily.reduce((sum,x)=>sum+Number(x.orders||0),0)}</b></div></div><h4>Top products · last 30 days</h4>${analytics.top_products.map(x=>`<p>${esc(x.product_name)} · ${x.quantity} sold · ${money(x.revenue)}</p>`).join("")||`<p class="muted small">No sales data yet.</p>`}</div>`:""}${currentPlan?.inventory_level==="advanced"?`<div class="card" style="margin-top:16px"><div class="eyebrow">Inventory monitoring</div><h3>توقع نفاد المخزون</h3>${stockForecast.map(x=>`<div class="plan-request-row"><div><b>${esc(x.name)}</b><small>متوسط البيع ${Number(x.average_daily_sales).toFixed(1)} يوميًا · متوقع يكفي ${x.estimated_days_remaining===null?"—":x.estimated_days_remaining+" يوم"}</small></div><span class="pill ${x.estimated_days_remaining!==null&&x.estimated_days_remaining<=7?"red":"green"}">${x.recommended_restock>0?"اقترح إضافة "+x.recommended_restock:"المخزون مناسب"}</span></div>`).join("")||`<p class="muted small">هنعرض التوقعات بعد تسجيل مبيعات للمنتجات.</p>`}</div>`:""}<div class="card" style="margin-top:16px"><div class="eyebrow">Your subscription</div><h3>${esc(currentPlan?.code==="free"?(getLanguage()==="ar"?"الباقة المجانية":"Free plan"):currentPlan?.name||store.plan)}</h3><p class="muted small"><span>Products:</span> <span data-verbatim>${limitText(currentPlan?.products_limit??10)}</span> <span aria-hidden="true">·</span> <span>Monthly orders:</span> <span data-verbatim>${limitText(currentPlan?.monthly_orders_limit??30)}</span></p><p class="muted small">${currentPlan?.code==="free"?(getLanguage()==="ar"?"الباقة المجانية مفتوحة من غير مدة. تقدر ترقّي لأي باقة مدفوعة بدفعة واحدة من تبويب الباقات.":"The free plan has no time limit. You can move to any paid plan with a single payment from the Plans tab."):(getLanguage()==="ar"?"الباقة مدفوعة مرة واحدة. مفيش تجديد شهري ولا رسوم متكررة.":"The plan is paid once. There is no monthly renewal and no recurring fee.")}</p><p class="muted small" ${(subscription?.permanent||currentPlan?.code==="free")?"hidden":""}><span>Renews / ends:</span> <span data-verbatim>${store.subscription_ends_at?new Date(Number(store.subscription_ends_at)).toLocaleDateString("en-GB"):"—"}</span> <span aria-hidden="true">·</span> <span>Status:</span> <span>${({active:"Active",grace:"Grace period",expired:"Expired"})[subscription?.state]||"Active"}</span>${subscription?.state==="grace"?" <span>· Grace period</span>":""} <span aria-hidden="true">·</span> <span>Days remaining:</span> <span data-verbatim>${subscription?.days_remaining??"—"}</span></p><button ${(subscription?.permanent||currentPlan?.code==="free")?"hidden":""} class="btn secondary" id="requestRenewal">طلب تجديد الاشتراك</button></div><div class="card" style="margin-top:16px"><h3>Your storefront link</h3><p class="muted small">Share this link with your customers.</p><code>${bdi(location.origin+"/s/"+store.slug)}</code><button class="btn secondary small" id="copy">Copy link</button></div>`;if(tab==="email-marketing")renderEmailMarketing(p);if(tab==="campaigns"){p.innerHTML='<div class="content-head"><div><div class="eyebrow">STORE MARKETING</div><h2>التسويق والحملات</h2><p class="muted small">جهّز رسائل عروضك واحفظ حملاتك وشاركها على واتساب أو صفحات التواصل. الإرسال يتم بقرارك من خلال تطبيق القناة، وليس إرسالًا جماعيًا تلقائيًا.</p></div></div><form id="campaignForm" class="card"><div class="field"><label>اسم الحملة</label><input name="title" required maxlength="100" placeholder="عرض نهاية الأسبوع"></div><div class="field"><label>رسالة الحملة</label><textarea name="message" required maxlength="1200" rows="4" placeholder="اكتب رسالة العرض ورابط متجرك..."></textarea></div><div class="field"><label>رابط المتجر</label><input name="target_url" value="/s/'+esc(store.slug)+'" maxlength="500"></div><div class="field"><label>قناة المشاركة</label><select name="channel"><option value="whatsapp">واتساب</option><option value="social">منشور سوشيال</option><option value="copy">نسخ ومشاركة</option></select></div><button class="btn">حفظ الحملة</button><span id="campaignMsg" class="muted small"></span></form><div id="campaignList" class="orders-list" style="margin-top:16px">جاري تحميل حملاتك...</div>';const loadCampaigns=async()=>{const d=await api("/api/campaigns"),rows=d.campaigns||[];const box=p.querySelector("#campaignList");box.innerHTML=rows.map(x=>'<article class="card order-card"><div class="order-head"><div><b>'+esc(x.title)+'</b><small>'+esc(x.created_at)+' · '+esc(x.channel)+'</small></div><span class="pill">'+esc(x.status)+'</span></div><p>'+esc(x.message)+'</p><div class="actions"><button class="btn secondary small" data-share="'+esc(x.id)+'">مشاركة</button><button class="btn ghost small" data-copy="'+esc(x.id)+'">نسخ الرسالة</button><select data-campaign-status="'+esc(x.id)+'"><option value="draft" '+(x.status==="draft"?"selected":"")+'>مسودة</option><option value="active" '+(x.status==="active"?"selected":"")+'>نشطة</option><option value="archived" '+(x.status==="archived"?"selected":"")+'>مؤرشفة</option></select></div></article>').join("")||'<div class="empty">لسه مفيش حملات محفوظة.</div>';for(const b of box.querySelectorAll("[data-share]"))b.onclick=()=>{const x=rows.find(y=>y.id===b.dataset.share);if(!x)return;const text=x.message+"\\n"+x.target_url;if(x.channel==="whatsapp")window.open("https://wa.me/?text="+encodeURIComponent(text),"_blank","noopener");else if(navigator.share)navigator.share({title:x.title,text}).catch(()=>{});else navigator.clipboard?.writeText(text)};for(const b of box.querySelectorAll("[data-copy]"))b.onclick=()=>{const x=rows.find(y=>y.id===b.dataset.copy);if(x)navigator.clipboard?.writeText(x.message+"\\n"+x.target_url)};for(const s of box.querySelectorAll("[data-campaign-status]"))s.onchange=async()=>{try{await api("/api/campaigns",{method:"PATCH",body:JSON.stringify({id:s.dataset.campaignStatus,status:s.value})})}catch(e){alert(e.message);await loadCampaigns()}}};loadCampaigns().catch(e=>p.querySelector("#campaignList").textContent=serverMessage(e));p.querySelector("#campaignForm").onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector("button"),msg=p.querySelector("#campaignMsg");button.disabled=true;try{await api("/api/campaigns",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});e.target.reset();e.target.elements.target_url.value="/s/"+store.slug;msg.className="success";msg.textContent="تم حفظ الحملة.";await loadCampaigns()}catch(err){msg.className="error";msg.textContent=serverMessage(err)}finally{button.disabled=false}}};if(tab==="campaigns"){async function showSubscriptionManagement(){
 const panel=document.querySelector("#panel");panel.innerHTML='<div class="card">جاري تحميل بيانات الاشتراك...</div>';
 try{
  const [data,billing,referral]=await Promise.all([api("/api/renewals"),api("/api/invoices").catch(()=>({invoices:[]})),api("/api/referrals").catch(()=>({code:"",points_balance:0,reward_points:0,referrals:[]}))]),latest=data.latest,invoices=billing.invoices||[];
  const status={pending:"قيد مراجعة الدفع",approved:"تم قبول التجديد",rejected:"طلب التجديد مرفوض",notification_failed:"تعذر إرسال إشعار الإدارة"};
  const invoiceStatus={paid:"مدفوعة",pending:"بانتظار الدفع",draft:"مسودة",void:"ملغاة",refunded:"مستردة"};
  const invoiceRows=invoices.length?invoices.map((x,index)=>'<div class="plan-request-row"><div style="min-width:0;flex:1"><b>'+esc(x.description||"فاتورة اشتراك")+'</b><small>'+esc(x.created_at||"")+' · '+esc(x.reference_id||"")+'</small></div><div style="text-align:end"><b>'+money(x.amount_egp)+' جنيه</b><small><span class="pill '+(x.status==="paid"?"green":x.status==="refunded"?"red":"")+'">'+(invoiceStatus[x.status]||esc(x.status))+'</span></small><button type="button" class="btn secondary" data-invoice-pdf="'+index+'" style="margin-top:7px">طباعة / حفظ PDF</button></div></div>').join(""):'<p class="muted small">لسه مفيش فواتير مسجلة. هتظهر هنا تلقائيًا بعد اعتماد أي تجديد أو تغيير باقة.</p>';
  panel.innerHTML='<div class="content-head"><div><div class="eyebrow">SUBSCRIPTION CENTER</div><h2>الاشتراك والتجديد</h2><p class="muted small">تابع اشتراك متجرك وطلبات التجديد وسجل الفواتير من مكان واحد.</p></div></div><section class="card"><div class="eyebrow">اشتراكك الحالي</div><h3>'+esc(currentPlan?.name||store.plan)+'</h3><div class="grid2"><div class="stat"><small>السعر الشهري</small><b>'+money(data.monthly_price_egp??data.amount_egp)+' جنيه</b></div><div class="stat"><small>نوع الاشتراك</small><b>'+(data.billing_cycle==="yearly"?"سنوي · 12 شهرًا":"شهري · شهر واحد")+'</b></div><div class="stat"><small>قيمة الاشتراك الحالية</small><b>'+money(data.subscription_amount_egp??data.amount_egp)+' جنيه</b></div><div class="stat"><small>حالة الاشتراك</small><b>'+esc(subscription?.state||store.status)+'</b></div></div><p class="muted small">تاريخ الانتهاء: '+(store.subscription_ends_at?new Date(Number(store.subscription_ends_at)).toLocaleDateString(getLanguage()==="ar"?"ar-EG":"en-GB"):"—")+'</p><div class="notice">طرق الدفع المتاحة:<br>محفظة الموبايل: <b>'+bdi(data.settings?.payment_wallet_number||"غير متاحة")+'</b><br>InstaPay: <b>'+bdi(data.settings?.payment_instapay_username||"غير متاح")+'</b><br>Telda: <b>'+bdi(data.settings?.payment_telda_username||"غير متاح")+'</b></div>'+(latest?'<div class="plan-request-row"><div><b>آخر طلب تجديد</b><small>'+esc(latest.transaction_reference)+' · '+esc(latest.created_at||"")+'</small></div><span class="pill '+(latest.status==="approved"?"green":latest.status==="rejected"?"red":"")+'">'+(status[latest.status]||esc(latest.status))+'</span></div>':'<p class="muted small">لا توجد طلبات تجديد سابقة.</p>')+'<button type="button" class="btn full" id="openRenewalRequest" '+(latest?.status==="pending"?"disabled":"")+'>طلب تجديد الاشتراك</button></section><section class="card" style="margin-top:16px"><div class="eyebrow">GROW WITH REFERRALS</div><h3>ادعُ صديقك واكسب نقاط</h3><p class="muted small">شارك كودك مع صاحب متجر جديد. هتكسب '+Number(referral.reward_points||100)+' نقطة بعد أول تجديد مدفوع يتم اعتماده.</p><div class="plan-request-row"><div><b>'+bdi(referral.code||"—")+'</b><small>كود الإحالة الخاص بمتجرك</small></div><button type="button" class="btn secondary" id="copyReferralCode">نسخ الكود</button></div><div class="grid2"><div class="stat"><small>رصيد النقاط</small><b>'+money(referral.points_balance||0)+'</b></div><div class="stat"><small>الإحالات المسجلة</small><b>'+Number((referral.referrals||[]).length)+'</b></div></div></section><section class="card" style="margin-top:16px"><div class="eyebrow">BILLING HISTORY</div><h3>سجل الفواتير</h3><p class="muted small">الفواتير بتتسجل تلقائيًا عند اعتماد التجديد أو تغيير الباقة.</p>'+invoiceRows+'</section>';
  panel.querySelector("#openRenewalRequest").onclick=openRenewalModal;
  panel.querySelectorAll("[data-invoice-pdf]").forEach(button=>button.addEventListener("click",()=>printSubscriptionInvoice(invoices[Number(button.dataset.invoicePdf)])));
  panel.querySelector("#copyReferralCode").onclick=async()=>{try{await navigator.clipboard.writeText(referral.code||"");panel.querySelector("#copyReferralCode").textContent="تم النسخ"}catch{panel.querySelector("#copyReferralCode").textContent="تعذر النسخ"}};
 }catch(e){panel.innerHTML='<div class="card error">تعذر تحميل بيانات الاشتراك: '+esc(e.message)+'</div>'}
}
 p.insertAdjacentHTML("beforeend",'<section class="card" style="margin-top:18px"><div class="eyebrow">TRACKABLE CAMPAIGN LINKS</div><h3>روابط تسويقية قابلة للقياس</h3><p class="muted small">أنشئ رابطًا مختلفًا لكل قناة أو حملة، واعرف عدد الزيارات المسجلة. لا يتم جمع بيانات شخصية من الزائر عبر هذا التتبع.</p><form id="campaignLinkForm"><div class="grid2"><div class="field"><label>اسم الرابط</label><input name="title" required maxlength="100" placeholder="حملة انستجرام"></div><div class="field"><label>المصدر</label><select name="source"><option value="instagram">Instagram</option><option value="facebook">Facebook</option><option value="tiktok">TikTok</option><option value="whatsapp">WhatsApp</option><option value="email">Email</option><option value="partner">شريك تسويقي</option><option value="other">أخرى</option></select></div><div class="field"><label>الوسيط</label><select name="medium"><option value="social">Social</option><option value="referral">Referral</option><option value="bio">Bio link</option><option value="qr">QR code</option></select></div><div class="field"><label>اسم الحملة (اختياري)</label><input name="campaign" maxlength="80" placeholder="عرض الشتاء"></div></div><button class="btn">إنشاء رابط تتبع</button><span id="campaignLinkMsg" class="muted small"></span></form><div id="campaignLinkResult"></div><div id="campaignLinksList" style="margin-top:14px">جاري تحميل الروابط...</div></section>');
 const linkForm=p.querySelector("#campaignLinkForm"),linkMsg=p.querySelector("#campaignLinkMsg"),linkResult=p.querySelector("#campaignLinkResult"),linkList=p.querySelector("#campaignLinksList");
 const loadLinks=async()=>{const d=await api("/api/marketing-links"),rows=d.links||[];linkList.innerHTML=rows.map(x=>'<article class="plan-request-row"><div><b data-verbatim>'+esc(x.title)+'</b><small>'+esc(x.source)+' · '+Number(x.visits||0)+' زيارة · '+esc(x.code)+'</small><code dir="ltr">'+esc(location.origin)+esc(x.destination_path)+'?ref='+esc(x.code)+'</code></div><div class="actions"><button class="btn secondary small" data-copy-campaign-link="'+esc(x.code)+'">نسخ الرابط</button><button class="btn ghost small" data-toggle-campaign-link="'+esc(x.id)+'" data-active="'+(x.is_active?1:0)+'">'+(x.is_active?"إيقاف":"تفعيل")+'</button></div></article>').join("")||'<div class="empty">لم تنشئ روابط تتبع بعد.</div>';for(const b of linkList.querySelectorAll("[data-copy-campaign-link]"))b.onclick=()=>{const x=rows.find(y=>y.code===b.dataset.copyCampaignLink);if(x)navigator.clipboard?.writeText(location.origin+x.destination_path+"?ref="+x.code)};for(const b of linkList.querySelectorAll("[data-toggle-campaign-link]"))b.onclick=async()=>{try{await api("/api/marketing-links",{method:"PATCH",body:JSON.stringify({id:b.dataset.toggleCampaignLink,is_active:b.dataset.active!=="1"})});await loadLinks()}catch(e){alert(e.message)}}};
 linkForm.onsubmit=async e=>{e.preventDefault();const button=e.target.querySelector("button");button.disabled=true;linkMsg.textContent="جاري الإنشاء...";try{const d=await api("/api/marketing-links",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});linkResult.innerHTML='<div class="notice" style="margin-top:12px">تم إنشاء الرابط: <code dir="ltr">'+esc(d.url)+'</code> <button class="btn secondary small" id="copyNewCampaignLink">نسخ</button></div>';linkResult.querySelector("#copyNewCampaignLink").onclick=()=>navigator.clipboard?.writeText(d.url);linkMsg.textContent="";e.target.reset();await loadLinks()}catch(err){linkMsg.className="error";linkMsg.textContent=serverMessage(err)}finally{button.disabled=false}};
 loadLinks().catch(e=>linkList.textContent=serverMessage(e));
 p.insertAdjacentHTML("beforeend",'<section class="card" style="margin-top:18px"><div class="eyebrow">CUSTOMER LOYALTY</div><h3>برنامج نقاط الولاء</h3><p class="muted small">العملاء الذين وافقوا اختياريًا عند الطلب يحصلون على نقطة لكل 10 جنيهات عند إكمال الطلب. الأرقام التالية تخص متجرك فقط.</p><div id="loyaltySummary" class="grid2"><div class="stat"><small>عملاء مشتركين</small><b>—</b></div><div class="stat"><small>إجمالي النقاط</small><b>—</b></div></div><div id="loyaltyCustomers" style="margin-top:12px">جاري تحميل نقاط الولاء...</div></section>');
 const loyaltySummary=p.querySelector("#loyaltySummary"),loyaltyCustomers=p.querySelector("#loyaltyCustomers");
 const renderLoyalty=d=>{const sum=d.summary||{};loyaltySummary.innerHTML='<div class="stat"><small>عملاء مشتركين</small><b>'+Number(sum.customers||0)+'</b></div><div class="stat"><small>إجمالي النقاط</small><b>'+Number(sum.points||0).toLocaleString("en-US")+'</b></div>';loyaltyCustomers.innerHTML=(d.customers||[]).map(x=>'<div class="plan-request-row"><div><b>'+esc(x.customer_name||"عميل")+'</b><small>آخر تحديث: '+esc(x.updated_at||"")+'</small></div><span class="pill">'+Number(x.points_balance||0)+' نقطة</span></div>').join("")||'<div class="empty">لا توجد نقاط مسجلة بعد. ستظهر تلقائيًا بعد إكمال الطلبات المدفوعة التي وافق أصحابها على برنامج الولاء.</div>'};
 api("/api/storefront-loyalty").then(renderLoyalty).catch(e=>loyaltyCustomers.textContent=serverMessage(e));};if(tab==="products")p.innerHTML=`<div class="content-head"><div><h2>Products</h2><p class="muted small">Manage the products displayed in your store.</p></div><button class="btn" id="addProduct">+ Add product</button></div><div class="product-tools"><input id="productSearch" type="search" placeholder="ابحث باسم المنتج..." aria-label="البحث عن منتج"><select id="productStockFilter" aria-label="فلترة المخزون"><option value="all">كل المنتجات</option><option value="available">متاح</option><option value="out">نفد المخزون</option></select></div><div class="product-grid">${products.map(x=>`<article class="card product" data-product-name="${esc(x.name).toLowerCase()}" data-stock="${Number(x.stock)}">${x.image_url?`<img src="${esc(x.image_url)}" alt="${esc(x.name)}">`:`<div style="height:150px;background:#242019;border-radius:10px;display:grid;place-items:center;color:#94743b">BAYNZO</div>`}<h3><span data-verbatim>${esc(x.name)}</span></h3><div class="product-metrics"><b>${money(x.price)}</b><span class="muted small">المخزون: ${Number(x.stock)}</span>${stockAlertsOn&&x.is_low_stock?`<span class="pill red" data-low-stock="1" title="${getLanguage()==="ar"?"مخزون منخفض":"Low stock"}">${getLanguage()==="ar"?"مخزون منخفض":"Low stock"}<br>${getLanguage()==="ar"?"الحد":"limit"} ${Number(x.threshold)}</span>`:""}</div><div class="actions"><button class="btn secondary small" data-edit="${x.id}">Edit</button><button class="btn danger small" data-del="${x.id}">Remove</button></div></article>`).join("")||`<div class="empty">No products yet. Add your first product.</div>`}</div><div id="productFilterEmpty" class="empty" hidden>لا توجد منتجات تطابق البحث أو الفلتر.</div>`;if(tab==="reviews"){p.innerHTML=reviewModerationMarkup();mountReviewModeration(p)}if(tab==="orders")p.innerHTML='<div class="content-head"><div><h2>الطلبات</h2><p class="muted small">كل بيانات العميل والعنوان والدفع وتفاصيل المنتجات.</p></div><div class="actions"><button class="btn secondary" id="refresh">تحديث</button><button class="btn" id="exportOrdersXlsx" type="button">'+(getLanguage()==="ar"?"تصدير Excel":"Export to Excel")+'</button></div></div><div class="orders-filter"><label for="orderStatusFilter">فلترة حسب الحالة</label><select id="orderStatusFilter"><option value="all">كل الحالات</option><option value="new">جديد</option><option value="confirmed">مؤكد</option><option value="preparing">قيد التجهيز</option><option value="shipped">تم الشحن</option><option value="completed">مكتمل</option><option value="cancelled">ملغي</option></select><label for="orderDateFrom">'+(getLanguage()==="ar"?"من تاريخ":"From")+'</label><input type="date" id="orderDateFrom" aria-label="'+(getLanguage()==="ar"?"من تاريخ":"From date")+'"><label for="orderDateTo">'+(getLanguage()==="ar"?"إلى تاريخ":"To")+'</label><input type="date" id="orderDateTo" aria-label="'+(getLanguage()==="ar"?"إلى تاريخ":"To date")+'"></div><div class="orders-list">'+(orders.map(o=>'<article class="card order-card" data-order-status="'+esc(o.status)+'" data-order-id="'+esc(o.id)+'" data-created="'+esc(o.created_at)+'"><div class="order-head"><div><span class="pill">'+statusName(o.status)+'</span><b>طلب '+bdi('#'+(o.order_number||o.id.slice(0,8)))+'</b><small>'+new Date(o.created_at+"Z").toLocaleString(getLanguage()==="ar"?"ar-EG":"en-GB")+'</small></div><strong>'+money(o.total)+'</strong></div><details class="order-details-toggle"><summary>تفاصيل العميل والطلب</summary><div class="order-details"><div><small>اسم العميل</small><b data-verbatim>'+esc(o.customer_name)+'</b></div><div><small>رقم الهاتف الأساسي</small><b>'+bdi(o.customer_phone)+'</b>'+(Number(o.customer_phone_confirmed)===1?'<span class="pill green">الرقم مؤكد</span>':'<span class="pill red">الرقم غير مؤكد</span>')+'</div>'+(o.customer_phone_alt?'<div><small>رقم احتياطي</small><b>'+bdi(o.customer_phone_alt)+'</b></div>':'')+'<div><small>المحافظة والمنطقة</small><b>'+esc(o.governorate)+' · '+esc(o.district)+'</b></div><div class="order-address"><small>عنوان التوصيل</small><b data-verbatim>'+esc(o.customer_address)+'</b></div><div><small>المنتجات</small><b>'+esc(o.items_summary||"—")+'</b></div><div><small>طريقة الدفع</small><b>'+(o.payment_method==="whatsapp"?"تحويل عبر واتساب":"الدفع عند الاستلام")+'</b></div><div><small>حالة الدفع</small><b>'+paymentStatusName(o.payment_status||"unpaid")+'</b><select data-payment-status="'+o.id+'">'+["unpaid","awaiting_transfer","paid","refunded"].map(s=>'<option value="'+s+'" '+(s===(o.payment_status||"unpaid")?"selected":"")+'>'+paymentStatusName(s)+'</option>').join("")+'</select></div>'+(o.note?'<div><small>ملاحظات</small><b data-verbatim>'+esc(o.note)+'</b></div>':'')+(o.latitude!==null&&o.longitude!==null?'<div><a class="gold" target="_blank" rel="noopener" href="https://maps.google.com/?q='+o.latitude+','+o.longitude+'">فتح موقع العميل على الخريطة ↗</a></div>':'')+'</div></details><div class="order-actions"><label>تحديث حالة الطلب</label><select data-status="'+o.id+'">'+["new","confirmed","preparing","shipped","completed","cancelled"].map(s=>'<option value="'+s+'" '+(s===o.status?"selected":"")+'>'+statusName(s)+'</option>').join("")+'</select><a class="btn secondary small" href="https://wa.me/'+String(o.customer_phone).replace(/\D/g,"")+'" target="_blank" rel="noopener">مراسلة العميل واتساب</a></div></article>').join("")||'<div class="empty">لا توجد طلبات حتى الآن.</div>')+'</div><div id="orderFilterEmpty" class="empty" hidden>لا توجد طلبات بهذه الحالة.</div>';if(tab==="settings")p.innerHTML='<h2>إعدادات المتجر</h2><div class="card"><form id="settingsForm"><h3>هوية المتجر</h3><p class="muted small">الاسم والرابط والوصف الظاهر للعملاء.</p><div class="field"><label>اسم المتجر</label><input name="name" value="'+esc(store.name)+'" required maxlength="80"></div><div class="field"><label>رابط المتجر</label><input name="slug" value="'+esc(store.slug)+'" pattern="[a-z0-9-]{3,40}" required><small class="muted" id="storeLinkPreview" dir="ltr">'+esc(location.origin)+'/s/'+esc(store.slug)+'</small></div><div class="field"><label>وصف المتجر</label><textarea name="description" rows="3">'+esc(store.description)+'</textarea></div><h3>التواصل مع العملاء</h3><div class="field"><label>رقم التواصل</label><input name="phone" value="'+esc(store.phone||"")+'"></div><div class="field"><label>رقم واتساب لاستقبال استفسارات ودفع العملاء</label><input name="whatsapp_phone" value="'+esc(store.whatsapp_phone||"")+'" placeholder="201xxxxxxxxx"></div><div class="field"><label class="checkline"><input type="checkbox" name="whatsapp_order_enabled" value="on" '+(Number(store.whatsapp_order_enabled)===1?"checked":"")+'><span>زر «اطلب على واتساب» في صفحة المتجر</span></label><small class="muted">اختياري. لما تفعّله يظهر للعميل زر يفتح محادثة واتساب معاك من صفحة المتجر وصفحة المنتج، والطلب من المتجر شغال عادي من غيره.</small></div>'+(Number(store.whatsapp_order_enabled)===1&&!isEgyptianMobile(store.whatsapp_phone)?'<div class="notice" role="status" style="margin:10px 0">فعّلت زر واتساب، بس مفيش رقم واتساب صحيح محفوظ. اكتب الرقم في خانة «رقم واتساب» فوق واضغط «حفظ الإعدادات»، وبعدها الزر هيظهر للعملاء.</div>':'')+'<section class="card store-telegram-link"><h3>ربط المتجر ببوت تيليجرام</h3><p class="muted small">اكتب Chat ID الخاص بالمحادثة مع البوت لاستقبال إشعار عند وصول طلب جديد. الطلبات ستظل محفوظة في لوحة المتجر حتى لو لم تربط البوت أو تعذر الإرسال.</p><div class="field"><label>Telegram Chat ID (اختياري)</label><input name="telegram_chat_id" inputmode="numeric" maxlength="32" value="'+esc(store.telegram_chat_id||"")+'" placeholder="مثال: 123456789"></div></section><div class="field"><label>ثيم واجهة المتجر</label><select name="theme_id">'+themeOptionsMarkup(currentPlan?.code,store.theme_id||"classic-white")+'</select><small class="muted">الثيمات الأعلى تظهر مقفولة، ويمكن فتحها بالترقية إلى الباقة المطلوبة.</small></div><div class="field"><label>قالب واجهة المتجر</label><select name="layout_template"><option value="grid" '+(isClothingLayout(store)?"":"selected")+'>شبكة منتجات — الشكل الحالي</option><option value="clothing" '+(isClothingLayout(store)?"selected":"")+'>هدوم — ستاند منتجات وصفحة منتج كبيرة</option></select><small class="muted">قالب «هدوم» بيعرض صف منتجات بيتسحب باللمس (وبالأسهم من الكيبورد)، وصفحة منتج بمقاسات وألوان مربوطة بالمخزون، وزرار «أضف للسلة» بيضيف للسلة الحقيقية. القالب بيجيب ألوانه معاه — أبيض وأسود ولمسة شارتريز — والثيم فوق بيفضل بيلوّن السلة وشاشات الطلب. باقي المتاجر فاضلة على الشبكة زي ما هي.</small></div><h3>الدفع والتوصيل</h3><div class="field"><label>تعليمات التحويل للعميل</label><textarea name="payment_instructions" rows="3" placeholder="اسم المحفظة أو البنك وطريقة التحويل">'+esc(store.payment_instructions||"")+'</textarea></div><div class="field"><label>رسوم التوصيل (جنيه مصري)</label><input name="delivery_fee" type="number" min="0" value="'+Number(store.delivery_fee||0)+'"></div><button class="btn">حفظ الإعدادات</button><div id="settingsMsg"></div></form></div>';
if(serviceStatus.status!=="operational"){const statusTitle=serviceStatus.status==="maintenance"?"صيانة مجدولة":"تنبيه حالة الخدمة";const statusClass=serviceStatus.status==="maintenance"?"error":"notice";p.insertAdjacentHTML("afterbegin",'<section class="card '+statusClass+'" style="margin-bottom:16px"><b>'+statusTitle+'</b><p class="small">'+esc(serviceStatus.message||"توجد أعمال على بعض خدمات المنصة. قد تتأثر بعض العمليات مؤقتًا.")+'</p></section>')}
if(document.querySelector("[data-onboard-settings]"))document.querySelector("[data-onboard-settings]").onclick=()=>renderDashboard("settings");
if(document.querySelector("[data-onboard-product]"))document.querySelector("[data-onboard-product]").onclick=()=>{renderDashboard("products");if(!products.length)productModal()};
if(document.querySelector("[data-onboard-copy]"))document.querySelector("[data-onboard-copy]").onclick=async()=>{try{await navigator.clipboard.writeText(`${location.origin}/s/${store.slug}`);localStorage.setItem(onboardingLinkKey,"1");renderDashboard("overview")}catch{document.querySelector("[data-onboard-copy]").textContent="تعذر النسخ"}};
if(document.querySelector("[data-onboard-open]"))document.querySelector("[data-onboard-open]").onclick=()=>{window.open(`/s/${store.slug}`,"_blank","noopener");localStorage.setItem(onboardingLinkKey,"1");renderDashboard("overview")};
if(document.querySelector("#dismissLowStock")){document.querySelector("#dismissLowStock").onclick=()=>{const dismissed=[...new Set([...lowStockDismissed,...lowStockVisible.map(x=>String(x.id))])];try{localStorage.setItem(lowStockKey,JSON.stringify(dismissed))}catch{};const notice=document.querySelector("#lowStockNotice");if(notice)notice.remove()}}
if(document.querySelector("#lowStockOpenProducts"))document.querySelector("#lowStockOpenProducts").onclick=()=>renderDashboard("products");
if(document.querySelector("#productSearch")){const search=document.querySelector("#productSearch"),filter=document.querySelector("#productStockFilter"),empty=document.querySelector("#productFilterEmpty");const apply=()=>{const term=search.value.trim().toLocaleLowerCase(),status=filter.value;let visible=0;document.querySelectorAll("[data-product-name]").forEach(card=>{const matchesName=card.dataset.productName.includes(term),stock=Number(card.dataset.stock),matchesStock=status==="all"||(status==="available"&&stock>0)||(status==="out"&&stock<=0);card.hidden=!(matchesName&&matchesStock);if(!card.hidden)visible++});empty.hidden=visible>0};search.oninput=apply;filter.onchange=apply}
if(document.querySelector("#addProduct")){document.querySelector("#addProduct").onclick=()=>productModal();const limit=currentPlan?.products_limit??10;if(limit>=0&&products.length>=limit){document.querySelector("#addProduct").disabled=true;document.querySelector("#addProduct").title="Plan product limit reached";}document.querySelector("#panel").insertAdjacentHTML("beforeend",`<p class="muted small">${getLanguage()==="ar"?`الاستخدام: ${products.length} / ${limit<0?"غير محدود":limit} منتج · الطلبات: ${limitText(currentPlan?.monthly_orders_limit??30)}`:`Plan usage: ${products.length} / ${limit<0?"Unlimited":limit} products · ${limitText(currentPlan?.monthly_orders_limit??30)} orders`}</p>`)}
if(tab==="products"&&archivedProducts.length){const section=document.createElement("section");section.className="card";section.style.marginTop="18px";section.innerHTML='<div class="content-head"><div><h3>المنتجات المحذوفة</h3><p class="muted small">الحذف بيخفي المنتج من واجهة المتجر بس، وتقدر ترجعه في أي وقت بنفس الاسم والسعر.</p></div></div><div class="table-wrap"><table class="table"><thead><tr><th>المنتج</th><th>السعر</th><th>المخزون</th><th></th></tr></thead><tbody>'+archivedProducts.map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+money(x.price)+'</td><td>'+Number(x.stock||0)+'</td><td><button type="button" class="btn secondary small" data-restore-product="'+esc(x.id)+'">استرجاع</button></td></tr>').join("")+'</tbody></table></div>';document.querySelector("#panel").append(section);section.querySelectorAll("[data-restore-product]").forEach(b=>b.onclick=async()=>{if(!confirm("استرجاع المنتج لواجهة المتجر؟ هيرجع بنفس الاسم والسعر والمخزون اللي كان فيه."))return;b.disabled=true;try{await api("/api/products/"+encodeURIComponent(b.dataset.restoreProduct),{method:"PUT",body:JSON.stringify({restore:true})});await dashboard();renderDashboard("products")}catch(e){alert(e.message);b.disabled=false}})}
document.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>productModal(products.find(x=>x.id===b.dataset.edit)));
document.querySelectorAll("[data-del]").forEach(b=>b.onclick=async()=>{if(!confirm("هل تريد حذف هذا المنتج من واجهة متجرك؟ ستظل تفاصيله محفوظة في الطلبات السابقة."))return;try{await api(`/api/products/${b.dataset.del}`,{method:"DELETE"});await dashboard();renderDashboard("products")}catch(e){alert(e.message)}});
if(tab==="settings"){
 const slugInput=p.querySelector('input[name="slug"]'),slugPreview=p.querySelector("#storeLinkPreview");if(slugInput&&slugPreview)slugInput.oninput=()=>{slugPreview.textContent=location.origin+"/s/"+slugInput.value.trim().toLowerCase().replace(/[^a-z0-9-]/g,"-")};
 p.insertAdjacentHTML("beforeend",'<div id="twoFactorSettings"></div>');mountTwoFactorSettings(p.querySelector("#twoFactorSettings"),{scope:"user",api,esc});
 p.insertAdjacentHTML("beforeend",'<section class="card" style="margin-top:18px"><div class="eyebrow">DATA PORTABILITY</div><h3>تصدير بيانات متجرك</h3><p class="muted small">حمّل نسخة CSV من منتجاتك أو طلباتك. الملف يخص متجرك الحالي فقط.</p><div class="actions"><a class="btn secondary" href="/api/export-data?type=products">تصدير المنتجات CSV</a><a class="btn secondary" href="/api/export-data?type=orders">تصدير الطلبات CSV</a></div></section>');
}
if(tab==="support")renderCustomerSupport(p);
if(tab==="notifications")renderCustomerNotifications(p);
if(tab==="feedback")renderCustomerFeedback(p);
if(tab==="help")renderCustomerHelp(p);
if(tab==="plans")showPlanComparison();if(tab==="share")renderShareTab(p);
if(document.querySelector("#orderStatusFilter")){const filter=document.querySelector("#orderStatusFilter"),empty=document.querySelector("#orderFilterEmpty"),fromInput=document.querySelector("#orderDateFrom"),toInput=document.querySelector("#orderDateTo");
 /* The export has to match what is on screen, so the list and the file read the same two
    controls: the status filter and an optional date range, taken as local days. */
 const range=()=>{const start=fromInput&&fromInput.value?new Date(fromInput.value+"T00:00:00"):null,end=toInput&&toInput.value?new Date(toInput.value+"T23:59:59.999"):null;return {start:start&&!isNaN(start)?start:null,end:end&&!isNaN(end)?end:null}};
 const apply=()=>{const {start,end}=range();let visible=0;document.querySelectorAll("[data-order-status]").forEach(card=>{const created=new Date(String(card.dataset.created||"").replace(" ","T")+"Z");const inRange=(!start||created>=start)&&(!end||created<=end);card.hidden=(filter.value!=="all"&&card.dataset.orderStatus!==filter.value)||!inRange;if(!card.hidden)visible++});if(empty)empty.hidden=visible>0||orders.length===0};
 filter.onchange=apply;[fromInput,toInput].forEach(input=>{if(input)input.onchange=apply});
 const exportButton=document.querySelector("#exportOrdersXlsx");
 if(exportButton)exportButton.onclick=()=>{const {start,end}=range(),params=new URLSearchParams({status:filter.value,lang:getLanguage()==="ar"?"ar":"en",tz:String(-new Date().getTimezoneOffset())});if(start)params.set("from",start.toISOString());if(end)params.set("to",end.toISOString());location.href="/api/export-orders?"+params.toString()};
 apply();
}
document.querySelectorAll("[data-status]").forEach(s=>s.onchange=async()=>{const previous=orders.find(order=>order.id===s.dataset.status)?.status||"new";if(s.value==="cancelled"&&!confirm("هل أنت متأكد من إلغاء الطلب؟ سيتم إعادة الكميات إلى المخزون.")){s.value=previous;return}const chosen=s.value;s.disabled=true;try{await api(`/api/orders/${s.dataset.status}`,{method:"PATCH",body:JSON.stringify({status:chosen})});await dashboard();renderDashboard("orders")}catch(e){s.disabled=false;s.value=previous;alert(e.message)}});
document.querySelectorAll("[data-payment-status]").forEach(s=>s.onchange=async()=>{try{await api(`/api/orders/${s.dataset.paymentStatus}`,{method:"PATCH",body:JSON.stringify({payment_status:s.value})});await dashboard();renderDashboard("orders")}catch(e){alert(e.message)}});
if(document.querySelector("#refresh"))document.querySelector("#refresh").onclick=async()=>{await dashboard();renderDashboard("orders")};
if(document.querySelector("#copy"))document.querySelector("#copy").onclick=()=>navigator.clipboard.writeText(`${location.origin}/s/${store.slug}`);
if(document.querySelector("#requestRenewal"))document.querySelector("#requestRenewal").onclick=openRenewalModal;
const tourKey="mashro3_tour_seen_"+current.id;if(!localStorage.getItem(tourKey)&&!sessionStorage.getItem("mashro3_tour_opened_"+current.id)){sessionStorage.setItem("mashro3_tour_opened_"+current.id,"1");showCustomerTour(0)}
addLanguageControl();
 if(document.querySelector("#settingsForm"))document.querySelector("#settingsForm").onsubmit=async e=>{e.preventDefault();const msg=document.querySelector("#settingsMsg");try{const d=await api("/api/store",{method:"PUT",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});store=d.store;
/* The button needs a number before it can appear on the storefront. Saving with the switch on and no usable number re-renders the tab, so the merchant sees the prompt next to the field they have to fill instead of a "saved" that changed nothing on their store. */
if(Number(store.whatsapp_order_enabled)===1&&!isEgyptianMobile(store.whatsapp_phone)){renderDashboard("settings");const notice=document.querySelector("#settingsMsg");if(notice){notice.className="notice";notice.textContent="تم حفظ الإعدادات. زر واتساب محتاج رقم واتساب صحيح قبل ما يظهر للعملاء."}return}
msg.className="success";msg.textContent="تم حفظ إعدادات المتجر."}catch(err){msg.className="error";msg.textContent=serverMessage(err)}};
}
function renderCustomerNotifications(panel){
 panel.innerHTML='<div class="content-head"><div><h2>الإشعارات</h2><p class="muted small">تابع تحديثات الطلبات والدفع والاشتراك وردود الدعم في مكان واحد.</p></div><button class="btn secondary" id="markAllNotifications" '+(customerUnread?'':'disabled')+'>تعليم الكل كمقروء</button></div><div class="support-ticket-list">'+(customerNotifications.map(n=>'<article class="card" style="border-inline-start:3px solid '+(n.read_at?'var(--line)':'var(--gold)')+'"><div class="row" style="justify-content:space-between;gap:12px"><b data-verbatim>'+esc(n.title)+'</b><small class="muted">'+esc(formatServerTime(n.created_at))+'</small></div><p class="muted small">'+esc(n.message||'')+'</p>'+(n.read_at?'<small class="muted">مقروء</small>':'<button class="btn secondary small" data-read-notification="'+esc(n.id)+'">تعليم كمقروء</button>')+'</article>').join('')||'<div class="empty">لا توجد إشعارات حتى الآن.</div>')+'</div>';
 const mark=async id=>{try{await api('/api/notifications',{method:'PATCH',body:JSON.stringify(id?{id}:{all:true})});const n=await api('/api/notifications');customerNotifications=n.notifications||[];customerUnread=Number(n.unread_count||0);renderDashboard('notifications')}catch(e){alert(e.message)}};
 const all=panel.querySelector('#markAllNotifications');if(all)all.onclick=()=>mark(null);
 panel.querySelectorAll('[data-read-notification]').forEach(b=>b.onclick=()=>mark(b.dataset.readNotification));
}
function renderCustomerHelp(panel){
 const faqs=[
  ["إزاي أضيف منتج جديد؟","افتح قسم المنتجات من القائمة، واضغط إضافة منتج. اكتب الاسم والسعر والمخزون والوصف، وبعد الحفظ هيظهر المنتج في واجهة متجرك."],
  ["إزاي أتابع طلبات العملاء؟","كل طلب جديد بيظهر في قسم الطلبات. افتح الطلب لمراجعة بيانات العميل والعنوان والمنتجات، وبعدها حدّث حالة الطلب."],
  ["إزاي أجدّد الاشتراك أو أغيّر الباقة؟","افتح الباقات والمميزات لمقارنة الخطط، أو الاشتراك والتجديد لمراجعة موعد الانتهاء وطرق الدفع وإرسال طلب التجديد."],
  ["فين بلاقي الإشعارات؟","كل التنبيهات الخاصة بالاشتراك والدفع وردود الدعم بتظهر في صفحة الإشعارات، وتقدر تعلم إشعار واحد أو الكل كمقروء."],
  ["إزاي أتواصل مع الدعم؟","افتح خدمة العملاء وأنشئ محادثة جديدة. تقدر تتابع الردود وحالة المحادثة من نفس المكان."]
 ];
 panel.innerHTML='<div class="content-head"><div><h2>مركز المساعدة</h2><p class="muted small">إجابات سريعة، ومعاها مساعد ذكي يجاوبك على أسئلة استخدام المنصة.</p></div><button class="btn" id="helpContact">تواصل مع الدعم</button></div><section class="card khofash-ai-shell" style="margin-bottom:16px"><div class="content-head"><div><div class="eyebrow">BAYNZO AI</div><h3>اسأل مساعد BAYNZO</h3><p class="muted small">اسأله عن المنتجات والطلبات والإعدادات والاشتراك. لو احتجت متابعة من شخص، افتح تذكرة دعم.</p></div></div><div id="customerAiMessages" class="khofash-ai-messages" aria-live="polite"></div><form id="customerAiForm" class="khofash-ai-form"><textarea name="message" rows="2" maxlength="900" required placeholder="اكتب سؤالك هنا..."></textarea><div class="content-head"><small class="muted">لا ترسل كلمات مرور أو بيانات دفع.</small><button class="btn" type="submit">إرسال</button></div><p id="customerAiStatus" class="muted small" role="status"></p></form></section><div class="support-ticket-list">'+faqs.map(x=>'<details class="card" style="padding:16px"><summary style="cursor:pointer;font-weight:800">'+esc(x[0])+'</summary><p class="muted small" style="margin:12px 0 0">'+esc(x[1])+'</p></details>').join('')+'</div><section class="card" style="margin-top:16px"><h3>لسه محتاج مساعدة؟</h3><p class="muted small">ابعتلنا تفاصيل المشكلة من صفحة خدمة العملاء، وفريق الدعم هيتابع معاك.</p><button class="btn secondary" id="helpContact2">افتح محادثة الدعم</button></section>';
 const go=()=>renderDashboard("support");
 panel.querySelector("#helpContact").onclick=go;
 panel.querySelector("#helpContact2").onclick=go;
 const box=panel.querySelector("#customerAiMessages"),form=panel.querySelector("#customerAiForm"),status=panel.querySelector("#customerAiStatus");
 let messages=[],busy=false;
 const add=(role,text)=>{const item=document.createElement("article");item.className="khofash-ai-message "+(role==="user"?"user":"assistant");const label=document.createElement("small");label.textContent=role==="user"?"أنت":"BAYNZO AI";const body=document.createElement("p");body.textContent=text;item.append(label,body);box.append(item);box.scrollTop=box.scrollHeight};
 add("assistant","أهلًا بيك! اسألني عن استخدام المنصة، وهساعدك بالخطوات المتاحة.");
 form.onsubmit=async e=>{e.preventDefault();if(busy)return;const input=form.elements.message,question=input.value.trim();if(!question)return;messages.push({role:"user",content:question});add("user",question);input.value="";busy=true;const button=form.querySelector("button[type=submit]");button.disabled=true;status.textContent="جاري تجهيز الإجابة...";try{const result=await api("/api/ai",{method:"POST",body:JSON.stringify({messages})});const answer=String(result.answer||"لم تصل إجابة.");messages.push({role:"assistant",content:answer});add("assistant",answer);status.textContent="";}catch(err){messages.pop();add("assistant",err.status===429?"الخدمة غير متاحة مؤقتًا. حاول مرة أخرى لاحقًا.":"حصلت مشكلة مؤقتة في الاتصال. جرّب مرة أخرى، أو تواصل مع الدعم.");status.textContent="";}finally{busy=false;button.disabled=false;input.focus()}};
}
function renderCustomerFeedback(panel){
 panel.innerHTML='<div class="content-head"><div><h2>تقييم تجربتك</h2><p class="muted small">رأيك بيساعدنا نحسن BAYNZO وتجربة الدعم.</p></div></div><section class="card"><form id="customerFeedbackForm"><div class="field"><label>تقييمك للمنصة</label><select name="rating" required><option value="5">5 — ممتاز</option><option value="4">4 — جيد جدًا</option><option value="3">3 — جيد</option><option value="2">2 — يحتاج تحسين</option><option value="1">1 — غير مرضي</option></select></div><div class="field"><label>ملاحظاتك (اختياري)</label><textarea name="message" rows="5" maxlength="1200" placeholder="قولنا إيه اللي عجبك وإيه اللي محتاج يتحسن..."></textarea></div><button class="btn">إرسال التقييم</button><p id="customerFeedbackMessage" class="muted small"></p></form></section>';
 const form=panel.querySelector('#customerFeedbackForm');form.onsubmit=async e=>{e.preventDefault();const msg=panel.querySelector('#customerFeedbackMessage'),data=Object.fromEntries(new FormData(form));try{await api('/api/feedback',{method:'POST',body:JSON.stringify(data)});msg.className='success';msg.textContent='شكرًا ليك، وصلنا تقييمك بنجاح.';form.reset()}catch(err){msg.className='error';msg.textContent=serverMessage(err)}};
}
function statusName(s){return ({new:"New",confirmed:"Confirmed",preparing:"Preparing",shipped:"Shipped",completed:"Completed",cancelled:"Cancelled"})[s]||s}
function paymentStatusName(s){return ({unpaid:"غير مدفوع",awaiting_transfer:"بانتظار التحويل",paid:"مدفوع",refunded:"استرداد مسجل (بدون تحويل)"})[s]||s}
/* A merchant pastes whatever their phone or a supplier site gives them. A complete URL is kept
   exactly as typed; only a bare path or a bare domain is completed, so nothing can turn a working
   link into a broken one. */
function normalizeImageUrl(value){
 const t=String(value||"").trim();
 if(!t)return "";
 if(/^https?:\/\//i.test(t))return t;
 if(t.startsWith("//"))return "https:"+t;
 if(t.startsWith("/"))return location.origin+t;
 if(/^[\w.-]+\.[a-z]{2,}(\/|$|\?)/i.test(t))return "https://"+t;
 return t;
}
/* The merchant's product editor, now with options.

   A merchant adds up to three option types (المقاس, اللون...), each with its
   values, and the editor builds the table of every combination for them to set
   stock and a price difference on. The table is the product: what is saved is
   one variant per row, and the product's own stock becomes their sum. */
function productModal(item){
 const x=item||{},trigger=document.activeElement;const back=document.createElement("div");back.className="modal-back";
 const optionState=(Array.isArray(x.options)?x.options:[]).map(option=>({name:String(option.name||""),values:(option.values||[]).slice()}));
 const variantState=new Map();
 for(const variant of Array.isArray(x.variants)?x.variants:[]){
  if(!variant||!Array.isArray(variant.combination))continue;
  variantState.set(variant.combination.join("|"),{stock:Number(variant.stock||0),price_delta:Number(variant.price_delta||0)});
 }
 back.innerHTML=`<div class="modal product-modal"><h2>${item?"Edit product":"+ Add product"}</h2><form id="productForm"><div class="field"><label>Product name</label><input name="name" required maxlength="120" value="${esc(x.name||"")}"></div><div class="field"><label>Description</label><textarea name="description" rows="3">${esc(x.description||"")}</textarea></div><div class="field"><label>Price (EGP)</label><input name="price" type="number" min="0" required value="${x.price??""}"></div><div class="field" id="productStockField"><label>Available stock</label><input name="stock" type="number" min="0" required value="${x.stock??0}"></div>${currentPlan?.inventory_level==="advanced"?`<div class="field" id="productLowStockField"><label>${getLanguage()==="ar"?"حد تنبيه المخزون (اختياري)":"Low-stock alert threshold (optional)"}</label><input name="low_stock_threshold" type="number" min="0" max="100000" step="1" inputmode="numeric" value="${x.low_stock_threshold??""}" placeholder="5"><small class="muted">${getLanguage()==="ar"?"هنبهك لما الكمية توصل للرقم ده أو أقل. سيبها فاضية والمتجر هيستخدم 5.":"We tell you when the stock reaches this number or goes below it. Leave it empty and the store uses 5."}</small></div>`:""}<section class="product-images-editor"><h3>${shareText("صور المنتج","Product images")}</h3><p class="muted small">${shareText("أول صورة هي الغلاف اللي بتظهر في المتجر. أضف صور تانية وقدّم أو أخّر ترتيبها.","The first image is the cover shown in your store. Add more and move them up or down.")}</p><div id="productImageRows" class="product-image-rows"></div><button type="button" class="btn secondary small" id="addProductImage">${shareText("+ إضافة صورة","+ Add image")}</button></section><section class="product-options-editor"><h3>الخيارات (المقاس، اللون)</h3><p class="muted small">أضف نوع خيار وقيمه، مثال المقاس: S, M, L. الجدول تحت هيعرض كل التوليفات، وتحدد لكل واحدة مخزونها وفرق سعرها عن سعر المنتج الأساسي.</p><div id="optionRows"></div><button type="button" class="btn secondary small" id="addOptionRow">+ إضافة نوع خيار</button><div id="variantTable" class="variant-table"></div></section><div class="actions"><button type="submit" class="btn">Save</button><button type="button" class="btn ghost" id="closeModal">Cancel</button></div><div id="productMsg"></div></form></div>`;
 document.body.append(back);const close=()=>{back.remove();trigger?.focus()};back.querySelector("#closeModal").onclick=close;
 /* The merchant's pictures, in order. The first row is the cover: it is written
   into image_url on save, so the grid, the share card and the gallery all show
   the same picture. A product with one image opens with that image already in
   the first row and saves back the same value, so nothing moves under a merchant
   who never asked for more. */
 const startingImages=Array.isArray(x.images)&&x.images.length?x.images.slice():(x.image_url?[x.image_url]:[]);
 const imageState=startingImages.map(value=>String(value||""));
 if(!imageState.length)imageState.push("");
 const imageRows=back.querySelector("#productImageRows");
 const imagePreviewMarkup=url=>{const value=String(url||"").trim();if(!/^https:\/\//i.test(value))return '<span>'+esc(shareText("أدخل رابط صورة HTTPS لعرض المعاينة.","Paste an https image link to see a preview."))+'</span>';return '<img src="'+esc(value)+'" alt="'+esc(shareText("معاينة صورة المنتج","Product image preview"))+'" loading="lazy">'};
 const renderImages=()=>{
 const imageRowMarkup=(url,index)=>{
  const label=index===0?shareText("الصورة الأساسية (الغلاف)","Cover image"):shareText("صورة "+(index+1),"Image "+(index+1));
  const upDisabled=index===0?"disabled":"";
  const downDisabled=index===imageState.length-1?"disabled":"";
  const inputLabel=shareText("رابط الصورة "+(index+1),"Image link "+(index+1));
  const moveUp=shareText("تقديم الصورة","Move image up");
  const moveDown=shareText("تأخير الصورة","Move image down");
  return '<div class="product-image-row"><div class="product-image-row-head"><b>'+esc(label)+'</b><div class="actions"><button type="button" class="btn ghost small" data-image-move="'+index+'" data-direction="-1" '+upDisabled+' aria-label="'+esc(moveUp)+'">▲</button><button type="button" class="btn ghost small" data-image-move="'+index+'" data-direction="1" '+downDisabled+' aria-label="'+esc(moveDown)+'">▼</button><button type="button" class="btn danger small" data-image-remove="'+index+'">'+esc(shareText("حذف","Remove"))+'</button></div></div><input type="text" inputmode="url" dir="ltr" style="text-align:left" data-image-url="'+index+'" value="'+esc(url)+'" placeholder="https://example.com/photo.jpg" aria-label="'+esc(inputLabel)+'"><div class="product-image-preview">'+imagePreviewMarkup(url)+'</div></div>';
 };
 imageRows.innerHTML=imageState.map(imageRowMarkup).join("");
  imageRows.querySelectorAll("[data-image-url]").forEach(input=>input.addEventListener("input",()=>{imageState[Number(input.dataset.imageUrl)]=input.value;const preview=input.parentElement.querySelector(".product-image-preview");preview.innerHTML=imagePreviewMarkup(input.value);const img=preview.querySelector("img");if(img)img.onerror=()=>{preview.innerHTML="<span>"+esc(shareText("تعذر تحميل الصورة من الرابط ده.","That image link did not load."))+"</span>"}}));
  imageRows.querySelectorAll("[data-image-move]").forEach(button=>button.onclick=()=>{const index=Number(button.dataset.imageMove),target=index+Number(button.dataset.direction);if(target<0||target>=imageState.length)return;const moved=imageState.splice(index,1)[0];imageState.splice(target,0,moved);renderImages()});
  imageRows.querySelectorAll("[data-image-remove]").forEach(button=>button.onclick=()=>{imageState.splice(Number(button.dataset.imageRemove),1);if(!imageState.length)imageState.push("");renderImages()});
 };
 renderImages();
 back.querySelector("#addProductImage").onclick=()=>{if(imageState.length>=8)return;imageState.push("");renderImages()};
 const rowsBox=back.querySelector("#optionRows"),variantBox=back.querySelector("#variantTable"),stockField=back.querySelector("#productStockField");
 const usableOptions=()=>optionState.filter(option=>option.name.trim()&&option.values.length);
 const combinations=()=>{
  const usable=usableOptions();
  if(!usable.length)return [];
  let rows=[[]];
  for(const option of usable)rows=rows.flatMap(row=>option.values.map(value=>[...row,value]));
  return rows;
 };
 const renderVariants=()=>{
  const rows=combinations();
  if(stockField)stockField.hidden=rows.length>0;
  if(!rows.length){variantBox.innerHTML='<p class="muted small">من غير خيارات، المنتج بيتاخد بمخزون واحد زي ما هو.</p>';return}
  variantBox.innerHTML='<div class="table-wrap"><table class="table"><thead><tr><th>التركيبة</th><th>المخزون</th><th>فرق السعر (جنيه)</th></tr></thead><tbody>'+rows.map(values=>{
    const key=values.join("|"),saved=variantState.get(key)||{stock:0,price_delta:0};
    return '<tr><td>'+esc(values.join(" / "))+'</td><td><input type="number" min="0" step="1" data-variant-stock="'+esc(key)+'" value="'+Number(saved.stock)+'" aria-label="مخزون '+esc(values.join(" / "))+'"></td><td><input type="number" step="1" data-variant-delta="'+esc(key)+'" value="'+Number(saved.price_delta)+'" aria-label="فرق السعر '+esc(values.join(" / "))+'"></td></tr>';
   }).join("")+'</tbody></table></div>';
  variantBox.querySelectorAll("[data-variant-stock]").forEach(input=>input.oninput=()=>{const key=input.dataset.variantStock,saved=variantState.get(key)||{stock:0,price_delta:0};saved.stock=Number(input.value)||0;variantState.set(key,saved)});
  variantBox.querySelectorAll("[data-variant-delta]").forEach(input=>input.oninput=()=>{const key=input.dataset.variantDelta,saved=variantState.get(key)||{stock:0,price_delta:0};saved.price_delta=Number(input.value)||0;variantState.set(key,saved)});
 };
 const renderOptionRows=()=>{
  rowsBox.innerHTML=optionState.map((option,index)=>'<div class="option-row"><input data-option-name="'+index+'" value="'+esc(option.name)+'" placeholder="اسم الخيار (المقاس)" maxlength="40" aria-label="اسم الخيار"><input data-option-values="'+index+'" value="'+esc(option.values.join(", "))+'" placeholder="القيم مفصولة بفاصلة: S, M, L" maxlength="400" aria-label="قيم الخيار"><button type="button" class="btn ghost small" data-remove-option="'+index+'">حذف</button></div>').join("");
  rowsBox.querySelectorAll("[data-option-name]").forEach(input=>input.oninput=()=>{optionState[Number(input.dataset.optionName)].name=input.value;renderVariants()});
  rowsBox.querySelectorAll("[data-option-values]").forEach(input=>input.oninput=()=>{optionState[Number(input.dataset.optionValues)].values=input.value.split(",").map(value=>value.trim()).filter(Boolean);renderVariants()});
  rowsBox.querySelectorAll("[data-remove-option]").forEach(button=>button.onclick=()=>{optionState.splice(Number(button.dataset.removeOption),1);renderOptionRows();renderVariants()});
 };
 renderOptionRows();renderVariants();
 back.querySelector("#addOptionRow").onclick=()=>{if(optionState.length>=3){back.querySelector("#productMsg").className="error";back.querySelector("#productMsg").textContent="أقصى عدد أنواع خيارات هو 3.";return}optionState.push({name:"",values:[]});renderOptionRows();renderVariants()};
 back.querySelector("form").onsubmit=async e=>{
  e.preventDefault();const body=Object.fromEntries(new FormData(e.target)),button=e.target.querySelector("button[type=submit]");button.disabled=true;
  try{
   const cleanedImages=imageState.map(value=>normalizeImageUrl(value)).filter(Boolean);
   body.images=cleanedImages;
   body.image_url=cleanedImages[0]||"";
   const options=usableOptions().map(option=>({name:option.name.trim(),values:option.values}));
   const combinationsToSave=combinations();
   body.options=options;
   body.variants=combinationsToSave.map(values=>{const saved=variantState.get(values.join("|"))||{stock:0,price_delta:0};return {values,stock:Number(saved.stock)||0,price_delta:Number(saved.price_delta)||0}});
   if(options.length)body.stock=body.variants.reduce((sum,variant)=>sum+variant.stock,0);
   const saved=await api(item?`/api/products/${item.id}`:"/api/products",{method:item?"PUT":"POST",body:JSON.stringify(body)});
   /* The row is written into the list from the response and rendered at once: waiting for the full
      dashboard refresh left the merchant staring at the empty-state copy for seconds after a save. */
   const sentThreshold=Object.prototype.hasOwnProperty.call(body,"low_stock_threshold"),thresholdValue=sentThreshold?(String(body.low_stock_threshold).trim()===""?null:Number(body.low_stock_threshold)):(item?.low_stock_threshold??null),effectiveThreshold=thresholdValue===null?5:thresholdValue,row={id:(item&&item.id)||saved.id,name:String(body.name||"").trim(),description:String(body.description||""),price:Number(body.price)||0,stock:Number(body.stock)||0,image_url:String(body.image_url||""),low_stock_threshold:thresholdValue,threshold:effectiveThreshold,is_low_stock:(Number(body.stock)||0)<=effectiveThreshold,options,variants:body.variants.map(variant=>{const existing=(x.variants||[]).find(candidate=>String((candidate.combination||[]).join("|"))===variant.values.join("|"));return {id:existing?existing.id:"",combination:variant.values,label:variant.values.join(" / "),stock:variant.stock,price_delta:variant.price_delta}})};
   if(item){const at=products.findIndex(product=>product.id===item.id);if(at>=0)products[at]={...products[at],...row};else products.unshift(row)}else products.unshift(row);
   close();renderDashboard("products");dashboard().catch(()=>{});
  }catch(err){back.querySelector("#productMsg").className="error";back.querySelector("#productMsg").textContent=serverMessage(err);button.disabled=false}
 };
}
const egyptAreas={
"القاهرة":["مدينة نصر","مصر الجديدة","النزهة","المطار","التجمع الأول","التجمع الخامس","المعادي","حلوان","شبرا","العباسية","وسط البلد","الزيتون","عين شمس","المطرية","السلام","المرج","الوايلي","البساتين","دار السلام"],
"الجيزة":["الدقي","المهندسين","العجوزة","الهرم","فيصل","6 أكتوبر","الشيخ زايد","حدائق الأهرام","إمبابة","بولاق الدكرور","الوراق","أوسيم","الحوامدية"],
"الإسكندرية":["سيدي جابر","سموحة","محطة الرمل","العجمي","ميامي","المندرة","المنتزه","برج العرب","محرم بك","العامرية","الإبراهيمية"],
"القليوبية":["بنها","شبرا الخيمة","قليوب","القناطر الخيرية","الخصوص","الخانكة","العبور","قها","طوخ"],
"الشرقية":["الزقازيق","العاشر من رمضان","بلبيس","منيا القمح","أبو حماد","فاقوس","ههيا","ديرب نجم"],
"الدقهلية":["المنصورة","طلخا","ميت غمر","دكرنس","أجا","السنبلاوين","بلقاس","شربين"],
"الغربية":["طنطا","المحلة الكبرى","كفر الزيات","زفتى","السنطة","سمنود","بسيون"],
"المنوفية":["شبين الكوم","منوف","أشمون","السادات","قويسنا","الباجور","تلا","بركة السبع"],
"البحيرة":["دمنهور","كفر الدوار","رشيد","إدكو","أبو المطامير","حوش عيسى","إيتاي البارود"],
"كفر الشيخ":["كفر الشيخ","دسوق","فوه","بلطيم","بيلا","سيدي سالم","الحامول"],
"دمياط":["دمياط","دمياط الجديدة","رأس البر","فارسكور","الزرقا","كفر سعد"],
"بورسعيد":["حي الشرق","حي العرب","حي المناخ","حي الضواحي","حي الزهور","بورفؤاد"],
"الإسماعيلية":["الإسماعيلية","فايد","القنطرة شرق","القنطرة غرب","التل الكبير","أبو صوير"],
"السويس":["حي السويس","حي الأربعين","عتاقة","فيصل","الجناين"],
"الفيوم":["الفيوم","سنورس","إطسا","طامية","أبشواي"],
"بني سويف":["بني سويف","ناصر","إهناسيا","ببا","الفشن","سمسطا"],
"المنيا":["المنيا","ملوي","مغاغة","سمالوط","أبو قرقاص","بني مزار"],
"أسيوط":["أسيوط","ديروط","القوصية","أبنوب","منفلوط","الفتح"],
"سوهاج":["سوهاج","أخميم","جرجا","طهطا","البلينا","المراغة"],
"قنا":["قنا","نجع حمادي","دشنا","قوص","قفط","أبو تشت"],
"الأقصر":["الأقصر","القرنة","إسنا","أرمنت","البياضية"],
"أسوان":["أسوان","كوم أمبو","إدفو","دراو","نصر النوبة"],
"البحر الأحمر":["الغردقة","سفاجا","القصير","مرسى علم","رأس غارب"],
"الوادي الجديد":["الخارجة","الداخلة","الفرافرة","باريس"],
"مطروح":["مرسى مطروح","العلمين","سيدي عبد الرحمن","الضبعة","الحمام","سيوة"],
"شمال سيناء":["العريش","بئر العبد","الشيخ زويد","رفح"],
"جنوب سيناء":["شرم الشيخ","دهب","نويبع","طابا","الطور","سانت كاترين"]
};
let cart={};
function cartCount(){return Object.values(cart).reduce((n,x)=>n+x.quantity,0)}
function cartTotal(){return Object.values(cart).reduce((n,x)=>n+x.price*x.quantity,0)}
/* One product card, built in one place so the first paint and every filtered
   redraw show the same thing. */
/* The storefront's own search and sort: they work on the products already on the
   page, so there is no request and no reload, and the cart keeps what the
   customer picked while they narrow the list down. */
function storeVisibleProducts(){
 return filterStoreProducts(products,{
  term:String(document.querySelector("#storeSearch")?.value||""),
  sort:String(document.querySelector("#storeSort")?.value||"newest")
 });
}
function renderStoreGrid(){
 const box=document.querySelector("#storeProducts");if(!box)return;
 const list=storeVisibleProducts();
 box.innerHTML=list.map(storeProductCard).join("");
 const count=document.querySelector("#storeProductCount");
 if(count)count.textContent=list.length===products.length?products.length+" منتج":list.length+" من "+products.length+" منتج";
 const empty=document.querySelector("#storeSearchEmpty");
 if(empty)empty.hidden=!products.length||list.length>0;
 bindStoreCards();
}
function bindStoreCards(){
 document.querySelectorAll("[data-add]").forEach(b=>b.onclick=()=>{const p=products.find(x=>x.id===b.dataset.add);if(!p)return;if(Array.isArray(p.options)&&p.options.length){showProductDetails(p,b);return}const key=p.id+"::";const row=cart[key]||{key,id:p.id,name:p.name,price:p.price,stock:p.stock,quantity:0,variant_id:null,variant_label:""};if(row.quantity>=p.stock){alert("وصلت للكمية المتاحة من المنتج");return}row.quantity++;cart[key]=row;updateCart()});
 document.querySelectorAll("[data-details]").forEach(b=>b.onclick=()=>{const p=products.find(x=>x.id===b.dataset.details);if(p)showProductDetails(p,b)});
}
function storeProductCard(x){
 /* A product with nothing left to sell still has a card: the customer who
    followed its link, or who left it in a cart, sees the product and reads
    «نفدت الكمية» instead of an empty shelf. Only the buy action is disabled. */
 const soldOut=Number(x.stock)<=0;
 return `<article class="store-product${soldOut?" sold-out":""}"><div class="store-product-image">${((x.images&&x.images[0])||x.image_url)?`<img src="${esc((x.images&&x.images[0])||x.image_url)}" alt="${esc(x.name)}">`:`<div class="product-placeholder"><span>${esc(String(x.name||"").trim().charAt(0).toUpperCase())}</span></div>`}<span class="product-stock${soldOut?" sold-out":""}">${soldOut?"نفدت الكمية":"متاح · "+Number(x.stock)}</span></div><div class="store-product-info"><h3>${esc(x.name)}</h3><p>${esc(x.description||"")}</p><div class="product-buy"><strong>${money(x.price)}</strong><div class="actions"><button class="btn secondary" data-details="${esc(x.id)}">تفاصيل المنتج</button>${Array.isArray(x.options)&&x.options.length?`<button class="btn" data-details="${esc(x.id)}" ${soldOut?"disabled":""}>اختار الخيارات</button>`:`<button class="btn" data-add="${esc(x.id)}" ${soldOut?"disabled":""}>أضف للسلة +</button>`}</div></div></div></article>`;
}
/* The WhatsApp glyph, inline so the button never waits on an icon font or a request. */
const whatsappGlyph='<svg class="wa-glyph" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm0 18.13c-1.53 0-3.03-.41-4.34-1.19l-.31-.18-3.22.84.86-3.14-.2-.32a8.2 8.2 0 0 1-1.26-4.38c0-4.54 3.7-8.23 8.24-8.23 4.54 0 8.23 3.69 8.23 8.23 0 4.54-3.69 8.24-8.23 8.24zm4.52-6.16c-.25-.12-1.47-.72-1.7-.8-.23-.09-.4-.13-.56.12-.17.25-.65.8-.8.96-.15.17-.29.19-.54.06-.25-.12-1.05-.39-2-1.23-.74-.66-1.24-1.47-1.38-1.72-.15-.25-.02-.39.11-.51.11-.11.25-.29.37-.44.12-.15.17-.25.25-.42.08-.17.04-.31-.02-.44-.06-.12-.56-1.35-.77-1.85-.2-.48-.41-.42-.56-.43h-.48c-.17 0-.44.06-.67.31-.23.25-.88.86-.88 2.1 0 1.24.9 2.44 1.03 2.6.12.17 1.75 2.67 4.24 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.68-1.18.21-.58.21-1.08.15-1.18-.06-.1-.23-.16-.48-.28z"/></svg>';
/* One place decides whether this store shows an order button at all: the merchant's own
   switch, and a number the server could normalise. Both come from the store, never from
   the platform, and checkout stays the main path either way. */
function storeWhatsappOrderHref(product){
 const number=String(store?.whatsapp_order?.number||"");
 /* The trust badge and the button are one decision, and it is made here. A
    payload that carries no number, or a number that is not a mobile this
    platform can open a chat with, gets neither: the hero must never claim
    «متابعة عبر واتساب» for a store you cannot actually reach there. The server
    already normalises the number; this is the storefront refusing to trust it
    blindly, because a stale or hand-edited payload is exactly how the badge
    once showed on a store with no WhatsApp at all. */
 if(!isEgyptianMobile(number))return "";
 return whatsappOrderUrl({number,name:store?.name,lang:getLanguage(),origin:location.origin,slug:store?.slug,product});
}
/* ---------- البريد التسويقي: البوب أب والسلة المتروكة ----------
   The storefront side of email marketing. Three small pieces, all of them
   additive: a popup that trades a one-time code for an address, a cart
   snapshot the server can email about later, and a restore link that puts a
   cart back. Nothing here runs unless the merchant switched the popup on, and
   nothing here blocks a customer who ignores it. */
const leadStorageKey=slug=>"baynzo_lead_"+slug;
function readStoredLead(slug){try{return JSON.parse(localStorage.getItem(leadStorageKey(slug))||"null")||null}catch{return null}}
function saveStoredLead(slug,value){try{localStorage.setItem(leadStorageKey(slug),JSON.stringify(value))}catch{}}
function popupDismissed(slug){try{return Number(localStorage.getItem("baynzo_popup_"+slug)||0)>Date.now()}catch{return false}}
function dismissPopup(slug){try{localStorage.setItem("baynzo_popup_"+slug,String(Date.now()+30*24*60*60*1000))}catch{}}
function cartPayload(){return Object.values(cart).map(x=>({product_id:x.id,variant_id:x.variant_id||null,quantity:x.quantity}))}
let cartSyncTimer=null;
/* The cart lives in the browser; the reminder lives on the server. This is the
   only bridge, and it only exists once the customer gave an address. */
function syncCartToServer(){
 const lead=store?readStoredLead(store.slug):null;
 if(!lead||!lead.token||!store)return;
 clearTimeout(cartSyncTimer);
 cartSyncTimer=setTimeout(()=>{
  fetch("/api/public/marketing/cart",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({slug:store.slug,token:lead.token,items:cartPayload()})}).catch(()=>{});
 },1500);
}
function mountEmailPopup(){
 const offer=store?.marketing;
 if(!offer||!store?.slug)return;
 if(readStoredLead(store.slug)||popupDismissed(store.slug))return;
 let shown=false;
 const open=()=>{
  if(shown||readStoredLead(store.slug)||popupDismissed(store.slug)||document.querySelector("#leadPopup"))return;
  shown=true;
  const back=document.createElement("div");
  back.className="modal-back lead-popup-back";
  back.id="leadPopup";
  back.innerHTML='<div class="lead-popup" role="dialog" aria-modal="true" aria-labelledby="leadPopupTitle"><button type="button" class="lead-popup-close" aria-label="إغلاق">×</button><div class="lead-popup-badge">عرض لأول طلب</div><h2 id="leadPopupTitle">'+esc(offer.popup_headline)+'</h2><p class="lead-popup-text">'+esc(offer.popup_text)+'</p><form id="leadForm"><input name="email" type="email" required maxlength="160" dir="ltr" placeholder="you@example.com" autocomplete="email" aria-label="الإيميل"><button class="btn full" type="submit">هات كودي</button></form><div id="leadMsg" class="lead-popup-msg" data-verbatim></div><button type="button" class="lead-popup-skip">مش دلوقتي، كمّل تسوق</button><p class="lead-popup-note">بنبعت رسالة واحدة بكود الخصم، وتقدر تلغي الاشتراك في أي وقت.</p></div>';
  document.body.append(back);
  const close=()=>{back.remove();dismissPopup(store.slug)};
  back.querySelector(".lead-popup-close").onclick=close;
  back.querySelector(".lead-popup-skip").onclick=close;
  back.addEventListener("click",e=>{if(e.target===back)close()});
  const form=back.querySelector("#leadForm");
  form.onsubmit=async e=>{
   e.preventDefault();
   const button=form.querySelector("button"),msg=back.querySelector("#leadMsg");
   button.disabled=true;button.textContent="لحظة...";
   msg.className="lead-popup-msg";msg.textContent="";
   try{
    const result=await api("/api/public/marketing/lead",{method:"POST",body:JSON.stringify({slug:store.slug,email:form.elements.email.value,source:"popup",items:cartPayload()})});
    saveStoredLead(store.slug,{email:result.email,code:result.code,percent:result.percent,token:result.restore_token||""});
    form.hidden=true;
    back.querySelector(".lead-popup-badge").textContent=result.code?"كودك جاهز":"أنت مسجل عندنا";
    back.querySelector(".lead-popup-skip").textContent="تمام، كمّل تسوق";
    if(result.code){
     msg.innerHTML='<div class="lead-popup-code"><span dir="ltr">'+esc(result.code)+'</span><button type="button" class="btn secondary small" id="copyLeadCode">نسخ</button></div><p class="muted small">خصم '+Number(result.percent||0)+'% على أول طلب، والكود بيتملي لوحده في صفحة الطلب.</p>';
     const copy=back.querySelector("#copyLeadCode");
     copy.onclick=async()=>{try{await navigator.clipboard.writeText(result.code);copy.textContent="تم النسخ"}catch{copy.textContent="تعذر النسخ"}};
    }else{
     msg.innerHTML='<p class="muted small">'+esc(result.message||"أنت مسجل عندنا بالفعل.")+'</p>';
    }
    syncCartToServer();
   }catch(error){
    msg.className="lead-popup-msg error";
    msg.textContent=serverMessage(error);
    button.disabled=false;button.textContent="هات كودي";
   }
  };
 };
 window.setTimeout(open,7000);
 document.addEventListener("click",event=>{
  if(event.target.closest("[data-add]"))window.setTimeout(()=>{if(cartCount())open()},900);
 });
}
/* A recovery link carries the cart, not the customer: opening it rebuilds what
   they picked and shows it to them, and the code is still theirs to use. */
async function restoreCartFromLink(token){
 if(!token)return;
 try{
  const data=await api("/api/public/marketing/cart?t="+encodeURIComponent(token));
  const lines=Array.isArray(data.items)?data.items:[];
  if(!lines.length)return;
  for(const line of lines){
   const product=products.find(x=>x.id===line.product_id);
   if(!product)continue;
   const variant=Array.isArray(product.variants)?product.variants.find(v=>v.id===line.variant_id):null;
   const key=product.id+"::"+(line.variant_id||"");
   cart[key]={key,id:product.id,name:product.name,price:Number(product.price)+Number(variant?.price_delta||0),stock:product.stock,quantity:Number(line.quantity)||1,variant_id:line.variant_id||null,variant_label:line.variant_label||""};
  }
  updateCart();
  if(cartCount())showCart();
 }catch{}
}

function renderStore(){
 /* A merchant who picked the clothing layout gets the rack below; every other
    store renders the grid exactly as it did before this layout existed. */
 if(isClothingLayout(store)){renderClothingStore();return}
 const campaignRef=new URLSearchParams(location.search).get("ref");if(campaignRef&&/^[A-F0-9]{12}$/i.test(campaignRef)){fetch("/api/public/marketing-visit",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code:campaignRef,session_key:crypto.randomUUID()})}).catch(()=>{})}
 const waOrderHref=storeWhatsappOrderHref(null);
 const cards=products.map(storeProductCard).join("");
 shell(`<div class="store-shell theme-${esc(store.theme_id||"classic-white")}"><header class="store-nav"><a class="brand" href="/"><img class="brand-icon" src="/baynzo-mark.svg" alt="BAYNZO crowned bat">BAYNZO<span>.</span></a><span class="store-nav-label">تسوق سهل وآمن</span><a class="btn secondary" href="/track">تتبع طلب</a><button class="btn secondary" id="cartOpen">السلة · <b id="cartCount">0</b></button></header><main class="store-wrap"><section class="store-hero"><div><div class="eyebrow">المتجر الرسمي</div><h1>${esc(store.name)}</h1><p>${esc(store.description||"اكتشف المنتجات واطلب بسهولة لحد باب البيت.")}</p><div class="store-trust"><span>✓ طلب مباشر</span><span>✓ دفع عند الاستلام</span>${waOrderHref?'<span>✓ متابعة عبر واتساب</span>':''}</div>${waOrderHref?`<div class="store-wa-order"><a class="btn wa-order-btn" href="${esc(waOrderHref)}" target="_blank" rel="noopener">${whatsappGlyph}<span>اطلب على واتساب</span></a><small class="muted">بتفتح محادثة واتساب مع المتجر مباشرة. أو اطلب من المتجر عادي.</small></div>`:""}</div><div class="store-hero-art"><span>SHOP</span><b>01</b><i>CURATED FOR YOU</i></div></section><section class="store-section"><div class="section-heading"><div><div class="eyebrow">تشكيلة المتجر</div><h2>اختار اللي يناسب حضرتك</h2></div><span class="muted" id="storeProductCount">${products.length} ${products.length===1?"منتج":"منتجات"}</span></div><div class="product-tools store-tools"><input id="storeSearch" type="search" placeholder="ابحث باسم المنتج..." aria-label="البحث في منتجات المتجر"><select id="storeSort" aria-label="ترتيب المنتجات"><option value="newest">الأحدث</option><option value="price-asc">الأرخص أولًا</option><option value="price-desc">الأغلى أولًا</option></select></div><div class="store-products" id="storeProducts">${cards||'<div class="empty">لا توجد منتجات متاحة حاليًا.</div>'}</div><div id="storeSearchEmpty" class="empty" hidden>مفيش منتج بالاسم ده. جرّب كلمة تانية.</div></section></main><footer class="store-footer"><span>${esc(store.name)}</span><nav class="store-footer-links"><a href="/terms">${getLanguage()==="ar"?"الشروط":"Terms"}</a><a href="/privacy">${getLanguage()==="ar"?"الخصوصية":"Privacy"}</a><a href="/contact">${getLanguage()==="ar"?"تواصل معنا":"Contact"}</a></nav><a class="store-footer-credit" href="/" target="_blank" rel="noopener">اتعمل بـ BAYNZO</a></footer><div class="cart-dock" id="cartDock" hidden><div><b id="dockCount">0 منتجات</b><span id="dockTotal"></span></div><button class="btn" id="checkoutOpen">متابعة الطلب</button></div>${storeDockMarkup()}</div>`);
 bindStoreCards();
 const storeSearch=document.querySelector("#storeSearch"),storeSort=document.querySelector("#storeSort");
 if(storeSearch)storeSearch.oninput=()=>renderStoreGrid();
 if(storeSort)storeSort.onchange=()=>renderStoreGrid();
 document.querySelector("#cartOpen").onclick=showCart;
 document.querySelector("#checkoutOpen").onclick=checkout;
 updateCart();
 mountStoreDock();
 mountEmailPopup();
}
/* The clothing storefront: the same store, products and cart as the grid, laid
   out as a rack with a product page. The cart, the checkout, the coupons and the
   abandoned-cart reminder are the ones above - this only changes what the shopper
   sees and how they reach a product. */
let clothingStore=null;
function addProductToCart(product,variant,quantity){
 const available=Number(variant?variant.stock:product.stock)||0;
 if(available<=0)return {ok:false,error:getLanguage()==="ar"?"نفدت الكمية":"Sold out"};
 const amount=Math.max(1,Math.min(Number(quantity)||1,available));
 const key=variantKeyFor(product,variant);
 const price=Number(product.price)+Number(variant?.price_delta||0);
 const row=cart[key]||{key,id:product.id,name:product.name,price,stock:available,quantity:0,variant_id:variant?variant.id:null,variant_label:variant?String(variant.label||""):""};
 if(row.quantity+amount>available)return {ok:false,error:getLanguage()==="ar"?"الكمية المطلوبة أكبر من المخزون المتاح":"That is more than the stock left"};
 row.quantity+=amount;row.price=price;row.stock=available;cart[key]=row;
 updateCart();
 return {ok:true,quantity:amount,label:row.variant_label};
}
function renderClothingStore(){
 shell(clothingStoreMarkup({store,products,lang:getLanguage(),esc,money}));
 const cartButton=document.querySelector("#cartOpen"),checkoutButton=document.querySelector("#checkoutOpen");
 if(cartButton)cartButton.onclick=showCart;
 if(checkoutButton)checkoutButton.onclick=checkout;
 updateCart();
 mountEmailPopup();
 mountStoreDock();
 clothingStore=mountClothingStore({
  root:document,
  store,products,lang:getLanguage(),esc,money,
  filterProducts:filterStoreProducts,
  addToCart:addProductToCart,
  openCart:showCart,
  mountReviews:(host,product)=>mountProductReviews(host,product)
 });
}
/* The storefront's bottom bar: four destinations, a glass surface that keeps the
 * merchant's colours readable over any background, and one raised bubble for the
 * section the customer is in. The icons are inline SVG, so they inherit the ink
 * colour of whichever theme the merchant picked and nothing waits on a font or an
 * image. A browser without backdrop-filter gets an opaque bar instead (style.css),
 * so the bar is never unreadable, only less see-through. */
const STORE_DOCK_ICONS={
 products:'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg>',
 cart:'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5.8 8h12.4l-1.1 12.2H6.9L5.8 8Z"/><path d="M9 8V6.4a3 3 0 0 1 6 0V8"/></svg>',
 track:'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3.6 7.6 12 3.2l8.4 4.4v8.8L12 20.8l-8.4-4.4V7.6Z"/><path d="m3.6 7.6 8.4 4.5 8.4-4.5M12 12.1v8.7"/></svg>',
 contact:'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20.4 11.8c0 4-3.8 7.2-8.4 7.2-1 0-1.9-.14-2.8-.4L4.6 20.6l1.2-3.4c-1.4-1.4-2.2-3.3-2.2-5.4 0-4 3.8-7.2 8.4-7.2s8.4 3.2 8.4 7.2Z"/></svg>'
};
function storeDockMarkup(){
 const ar=getLanguage()==="ar";
 const waHref=storeWhatsappOrderHref(null);
 const items=[
  {id:"products",label:ar?"المنتجات":"Products",icon:STORE_DOCK_ICONS.products,active:true},
  {id:"cart",label:ar?"السلة":"Cart",icon:STORE_DOCK_ICONS.cart,badge:true},
  {id:"track",label:ar?"تتبع الطلب":"Track order",icon:STORE_DOCK_ICONS.track,href:"/track"},
  {id:"contact",label:ar?"تواصل":"Contact",icon:STORE_DOCK_ICONS.contact,href:waHref||"/contact",external:Boolean(waHref)}
 ];
 return '<nav class="store-dock" id="storeDock" aria-label="'+esc(ar?"تنقل المتجر":"Store navigation")+'"><div class="store-dock-glass">'+items.map(item=>{
  const inner='<span class="store-dock-icon">'+item.icon+'</span><span class="store-dock-label">'+esc(item.label)+'</span>'+(item.badge?'<b class="store-dock-badge" data-dock-badge hidden>0</b>':'');
  const cls="store-dock-item"+(item.active?" is-active":"");
  if(item.href)return '<a class="'+cls+'" href="'+esc(item.href)+'" data-dock="'+item.id+'"'+(item.external?' target="_blank" rel="noopener"':'')+(item.active?' aria-current="page"':'')+'>'+inner+'</a>';
  return '<button type="button" class="'+cls+'" data-dock="'+item.id+'" aria-label="'+esc(item.label)+'"'+(item.active?' aria-current="page"':'')+'>'+inner+'</button>';
 }).join("")+'</div></nav>';
}
function mountStoreDock(){
 const dock=document.querySelector("#storeDock");if(!dock)return;
 const shellEl=document.querySelector(".store-shell");if(shellEl)shellEl.classList.add("has-store-dock");
 document.body.classList.add("store-dock-page");
 const reduceMotion=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
 const setActive=id=>{
  dock.querySelectorAll("[data-dock]").forEach(item=>{
   const on=item.dataset.dock===id;
   item.classList.toggle("is-active",on);
   if(on)item.setAttribute("aria-current","page");else item.removeAttribute("aria-current");
  });
 };
 const productsItem=dock.querySelector('[data-dock="products"]');
 if(productsItem)productsItem.onclick=()=>{
  setActive("products");
  const target=document.querySelector(".store-section")||document.querySelector(".store-wrap");
  if(target)target.scrollIntoView({behavior:reduceMotion?"auto":"smooth",block:"start"});
 };
 const cartItem=dock.querySelector('[data-dock="cart"]');
 if(cartItem)cartItem.onclick=()=>showCart();
 const badge=dock.querySelector("[data-dock-badge]");
 if(badge){const count=cartCount();badge.textContent=count;badge.hidden=count===0}
}

/* A small piece of feedback so an add is seen, not assumed: the picture flies to
   the cart button, the button takes a tick, and the header count is the cart's own
   number. Nothing here changes what the cart stores or when it stores it. */
function flyToCart(source,button){
 try{
  const target=document.querySelector("#cartOpen")||document.querySelector("#cartCount");
  if(!source||!target)return;
  if(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const from=source.getBoundingClientRect(),to=target.getBoundingClientRect();
  if(!from.width||!from.height)return;
  const size=Math.min(72,from.width,from.height);
  const chip=document.createElement("div");
  chip.className="add-fly";
  chip.style.left=from.left+"px";chip.style.top=from.top+"px";
  chip.style.width=size+"px";chip.style.height=size+"px";
  const img=source.querySelector&&source.querySelector("img");
  if(img&&img.src)chip.style.backgroundImage="url(\""+img.src.replace(/"/g,"%22")+"\")";
  else chip.style.background="linear-gradient(135deg,#e7c779,#b88731)";
  document.body.appendChild(chip);
  const dx=to.left+to.width/2-(from.left+size/2);
  const dy=to.top+to.height/2-(from.top+size/2);
  const anim=chip.animate([{transform:"translate(0,0) scale(1)",opacity:1},{transform:"translate("+dx+"px,"+dy+"px) scale(.26)",opacity:.2}],{duration:520,easing:"cubic-bezier(.4,0,.6,1)"});
  anim.onfinish=()=>chip.remove();
  setTimeout(()=>chip.remove(),900);
 }catch{}
}
function markAdded(button){
 if(!button)return;
 if(!button.dataset.addedLabel)button.dataset.addedLabel=button.textContent;
 button.classList.add("is-added");
 button.textContent="✓ اتضافت للسلة";
 clearTimeout(button._addedTimer);
 button._addedTimer=setTimeout(()=>{button.classList.remove("is-added");button.textContent=button.dataset.addedLabel||button.textContent},1500);
}

function updateCart(){
 syncCartToServer();
 const count=cartCount(),dock=document.querySelector("#cartDock");
 /* The bottom bar carries the same count, so a customer who adds from a product page
    sees it without opening the cart. */
 const dockBadge=document.querySelector("[data-dock-badge]"),dockCart=document.querySelector('[data-dock="cart"]');
 if(dockBadge){dockBadge.textContent=count;dockBadge.hidden=count===0}
 if(dockCart)dockCart.setAttribute("aria-label",(getLanguage()==="ar"?"السلة":"Cart")+" · "+count);
 /* The floating cart carries the total and the checkout button, so on a store page
    it takes the row above the bottom bar, and the two small floating controls move
    up out of its way. Nothing overlaps and nothing is hidden. */
 document.body.classList.toggle("store-cart-open",count>0);
 if(!dock)return;
 dock.hidden=count===0;
 document.querySelector("#cartCount").textContent=count;
 document.querySelector("#dockCount").textContent=count+" منتج";
 document.querySelector("#dockTotal").textContent="الإجمالي شامل التوصيل "+money(cartTotal()+Number(store?.delivery_fee||0));
}
/* A product with options is bought by combination: the customer picks a value
   for each option, and the price, the stock and the quantity ceiling all follow
   the combination they land on. A combination with no stock says so and cannot
   be added, which is the whole point of tracking stock per combination. */
function variantKeyFor(product,variant){return product.id+"::"+(variant?variant.id:"")}
function variantValues(variant){
 /* The API stores a combination as its values joined with "|" (migration 0047)
    and sends that string to the browser, so the old array-only reading threw
    "join is not a function" the moment a shopper picked a size on a product that
    has options. Accept the string, an array, or a row that carries neither. */
 const combination=variant?.combination;
 if(Array.isArray(combination))return combination.map(value=>String(value).trim());
 return String(combination??"").split("|").map(value=>value.trim());
}
function variantFor(product,values){
 const wanted=(values||[]).map(value=>String(value??"").trim()).join("|");
 return (Array.isArray(product.variants)?product.variants:[]).find(variant=>variantValues(variant).join("|")===wanted)||null;
}
/* A product's pictures on its page: the cover, and a row of thumbs under it for
   the rest. Every thumb is a button, so a touch works; nothing here needs hover,
   and the row scrolls sideways at 360px instead of squeezing the pictures. */
function productGalleryMarkup(product){
 const images=(Array.isArray(product.images)&&product.images.length?product.images:(product.image_url?[product.image_url]:[])).filter(Boolean);
 if(!images.length)return '<div class="product-detail-placeholder">BAYNZO</div>';
 const main='<img class="product-detail-image" id="productGalleryMain" src="'+esc(images[0])+'" alt="'+esc(product.name)+'">';
 if(images.length===1)return main;
 const thumbs='<div class="product-gallery-thumbs" role="group" aria-label="'+esc(shareText("صور المنتج","Product images"))+'">'+images.map((url,index)=>'<button type="button" class="gallery-thumb'+(index===0?" active":"")+'" data-gallery-src="'+esc(url)+'" aria-pressed="'+(index===0?"true":"false")+'" aria-label="'+esc(shareText("صورة "+(index+1),"Image "+(index+1)))+'"><img src="'+esc(url)+'" alt="" loading="lazy"></button>').join("")+'</div>';
 return main+thumbs;
}
function mountProductGallery(scope){
 const main=scope.querySelector("#productGalleryMain");
 if(!main)return;
 const thumbs=Array.from(scope.querySelectorAll("[data-gallery-src]"));
 thumbs.forEach(button=>button.onclick=()=>{
  main.src=button.dataset.gallerySrc;
  thumbs.forEach(other=>{const active=other===button;other.classList.toggle("active",active);other.setAttribute("aria-pressed",active?"true":"false")});
 });
}
function showProductDetails(product,trigger){
 const back=document.createElement("div");back.className="modal-back";const close=()=>{back.remove();trigger?.focus()};
 const hasOptions=Array.isArray(product.options)&&product.options.length>0;
 const optionFields=hasOptions?product.options.map((option,index)=>'<div class="field"><label for="productOption'+index+'">'+esc(option.name)+'</label><select id="productOption'+index+'" data-option="'+index+'"><option value="">اختار '+esc(option.name)+'</option>'+option.values.map(value=>'<option value="'+esc(value)+'">'+esc(value)+'</option>').join("")+'</select></div>').join(""):"";
 back.innerHTML='<section class="modal product-detail-modal" role="dialog" aria-modal="true" aria-labelledby="productDetailTitle"><div class="modal-head"><div><div class="eyebrow">تفاصيل المنتج</div><h2 id="productDetailTitle">'+esc(product.name)+'</h2></div><button type="button" class="icon-close" id="closeProductDetails" aria-label="إغلاق تفاصيل المنتج">×</button></div>'+productGalleryMarkup(product)+'<p>'+esc(product.description||"لا يوجد وصف إضافي لهذا المنتج.")+'</p><div class="product-detail-meta"><b id="productDetailPrice">'+money(product.price)+'</b><span id="productDetailStock">'+(hasOptions?"اختار الخيارات الأول":(Number(product.stock)>0?"متاح · "+Number(product.stock)+" قطعة":"نفدت الكمية"))+'</span></div>'+(hasOptions?'<div class="product-options">'+optionFields+'</div>':'')+'<div class="field"><label for="productDetailQty">الكمية</label><input id="productDetailQty" type="number" min="1" max="'+Number(product.stock)+'" step="1" value="1" '+(hasOptions||Number(product.stock)<=0?"disabled":"")+'></div><p id="productDetailError" class="error" aria-live="polite"></p><button type="button" class="btn full" id="productDetailAdd" '+(hasOptions||Number(product.stock)<=0?"disabled":"")+' >أضف للسلة</button>'+(storeWhatsappOrderHref(product)?'<a class="btn secondary full wa-order-btn" href="'+esc(storeWhatsappOrderHref(product))+'" target="_blank" rel="noopener">'+whatsappGlyph+'<span>اسأل عن المنتج على واتساب</span></a>':'')+'<div class="actions product-share-actions"><button type="button" class="btn ghost small" id="productShareCopy">'+shareText("نسخ رابط المنتج","Copy product link")+'</button><button type="button" class="btn ghost small" id="productShareWa">'+shareText("مشاركة على واتساب","Share on WhatsApp")+'</button></div></section>';
 document.body.append(back);mountProductGallery(back);back.querySelector("#closeProductDetails").onclick=close;back.addEventListener("click",e=>{if(e.target===back)close()});back.addEventListener("keydown",e=>{if(e.key==="Escape")close()});
 const qtyInput=back.querySelector("#productDetailQty"),addButton=back.querySelector("#productDetailAdd"),errorBox=back.querySelector("#productDetailError"),priceLabel=back.querySelector("#productDetailPrice"),stockLabel=back.querySelector("#productDetailStock");
 let chosen=null;
 const refreshCombination=()=>{
  const picks=[...back.querySelectorAll("[data-option]")].sort((a,b)=>Number(a.dataset.option)-Number(b.dataset.option)).map(select=>select.value);
  if(picks.some(value=>!value)){chosen=null;priceLabel.textContent=money(product.price);stockLabel.textContent="اختار الخيارات الأول";qtyInput.disabled=true;addButton.disabled=true;errorBox.textContent="";return}
  chosen=variantFor(product,picks);
  const price=Number(product.price)+Number(chosen?.price_delta||0);
  priceLabel.textContent=money(price);
  if(!chosen||Number(chosen.stock)<=0){stockLabel.textContent="الخيار ده غير متوفر";qtyInput.disabled=true;addButton.disabled=true;return}
  stockLabel.textContent="متاح · "+Number(chosen.stock)+" قطعة";
  qtyInput.max=String(chosen.stock);qtyInput.disabled=false;addButton.disabled=false;
  if(Number(qtyInput.value)>Number(chosen.stock))qtyInput.value=String(chosen.stock);
  errorBox.textContent="";
 };
 if(hasOptions){back.querySelectorAll("[data-option]").forEach(select=>select.onchange=refreshCombination);refreshCombination()}else{qtyInput?.focus()}
 addButton.onclick=()=>{
  const amount=Number(qtyInput.value);
  if(!Number.isInteger(amount)||amount<1){errorBox.textContent="اكتب كمية صحيحة.";return}
  if(hasOptions&&!chosen){errorBox.textContent="اختار "+product.options.map(option=>option.name).join(" و ")+" الأول.";return}
  const available=hasOptions?Number(chosen.stock):Number(product.stock);
  const key=variantKeyFor(product,chosen);
  const row=cart[key]||{key,id:product.id,name:product.name,price:Number(product.price)+Number(chosen?.price_delta||0),stock:available,quantity:0,variant_id:chosen?chosen.id:null,variant_label:chosen?String(chosen.label||""):""};
  if(row.quantity+amount>available){errorBox.textContent="الكمية المطلوبة أكبر من المخزون المتاح. المتاح لإضافته: "+Math.max(0,available-row.quantity);return}
  row.quantity+=amount;row.stock=available;row.price=Number(product.price)+Number(chosen?.price_delta||0);cart[key]=row;updateCart();flyToCart(back.querySelector(".product-detail-image")||back.querySelector("img"),addButton);markAdded(addButton);setTimeout(close,700);
 };
 back.querySelector("#productShareCopy").onclick=async event=>{const done=await copyShareText(productUrl(location.origin,store.slug,product.id));event.currentTarget.textContent=done?shareText("تم نسخ الرابط ✓","Link copied ✓"):shareText("تعذر النسخ","Copy failed")};
 back.querySelector("#productShareWa").onclick=()=>window.open(whatsappShareUrl({origin:location.origin,slug:store.slug,name:store?.name,lang:getLanguage(),product}),"_blank","noopener");
 /* Reviews belong to the product page and are fetched for that one product, so a
    storefront that has none yet costs nothing on the listing. */
 const reviewHost=document.createElement("div");reviewHost.className="product-reviews";reviewHost.id="productReviews";back.querySelector(".product-detail-modal").append(reviewHost);mountProductReviews(reviewHost,product);
}

/* A star row. Filled and empty stars are characters, so nothing loads and nothing
   can be missing on a slow phone. dir=ltr keeps the order of the stars the same
   in Arabic and English. */
function reviewStars(rating){
 /* A whole star for a whole rating, and a real fraction for an average: an
    average of 4.5 used to round up to five filled stars, which claims more than
    the number beside it says. The fill is a clipped second row of the same five
    stars, so no image is needed and the width is the rating itself. */
 const value=Math.max(0,Math.min(5,Number(rating)||0));
 const percent=Math.round((value/5)*1000)/10;
 return '<span class="review-stars" dir="ltr" aria-label="'+value+' / 5"><span class="stars-base" aria-hidden="true">★★★★★</span><span class="stars-fill" aria-hidden="true" style="width:'+percent+'%">★★★★★</span></span>';
}
function reviewCountText(count){
 const n=Number(count)||0;
 if(getLanguage()==="ar"){
  if(n===0)return "لا توجد تقييمات بعد";
  if(n===1)return "تقييم واحد";
  if(n===2)return "تقييمان";
  if(n<=10)return n+" تقييمات";
  return n+" تقييمًا";
 }
 return n===1?"1 review":n+" reviews";
}
function reviewDateText(value){
 const date=new Date(String(value||"").replace(" ","T")+"Z");
 if(Number.isNaN(date.getTime()))return "";
 return date.toLocaleDateString(getLanguage()==="ar"?"ar-EG":"en-GB",{day:"numeric",month:"long",year:"numeric"});
}
function reviewPickerMarkup(){
 return '<div class="star-picker" role="radiogroup" aria-label="'+esc(shareText("تقييمك من 1 إلى 5 نجوم","Your rating, 1 to 5 stars"))+'" dir="ltr">'+[1,2,3,4,5].map(n=>'<label class="star-choice" data-star="'+n+'"><input type="radio" name="rating" value="'+n+'" '+(n===5?"checked":"")+' required><span aria-hidden="true">★</span><span class="sr-only">'+n+'</span></label>').join("")+'</div>';
}
/* The product page's reviews: the average and the count, the reviews themselves
   with a first name only, and the form a buyer uses to add or change their own. */
async function mountProductReviews(host,product){
 if(!host||!product||!store?.slug)return;
 const slug=store.slug,productId=product.id;
 let data={count:0,average:0,reviews:[]};
 const render=()=>{
  const count=Number(data.count||0),average=Number(data.average||0);
  const summary=count?'<div class="review-summary"><b class="review-average" dir="ltr">'+average.toFixed(1)+'</b>'+reviewStars(average)+'<small>'+esc(reviewCountText(count))+'</small></div>':'<p class="muted small review-empty">'+esc(shareText("لسه مفيش تقييمات. لو اشتريت المنتج ده تقدر تقييمه، وكن أول واحد.","No reviews yet. If you bought this product you can be the first to review it."))+'</p>';
  const rows=(data.reviews||[]).map(r=>'<article class="review"><header><b data-verbatim>'+esc(r.name||"")+'</b>'+reviewStars(r.rating)+'</header>'+(r.comment?'<p data-verbatim>'+esc(r.comment)+'</p>':'')+'<small>'+esc(reviewDateText(r.created_at))+'</small></article>').join("");
  host.innerHTML='<h3 class="review-title">'+esc(shareText("تقييمات العملاء","Customer reviews"))+'</h3>'+summary+(rows?'<div class="review-list">'+rows+'</div>':'')+'<button type="button" class="btn secondary small" id="reviewWriteToggle" aria-expanded="false" aria-controls="reviewForm">'+esc(shareText("اكتب تقييمك","Write a review"))+'</button><form id="reviewForm" class="review-form" hidden><p class="muted small">'+esc(shareText("التقييم متاح لمن اشترى المنتج. اكتب رقم الطلب اللي ظهر لك بعد الشراء، والهاتف اللي طلبت بيه.","Reviews are for people who bought this product. Enter the order number you got after checkout and the phone you ordered with."))+'</p><div class="review-fields"><div class="field"><label for="reviewOrderNumber">'+esc(shareText("رقم الطلب","Order number"))+'</label><input id="reviewOrderNumber" name="order_number" inputmode="numeric" autocomplete="off" required placeholder="#1042"></div><div class="field"><label for="reviewPhone">'+esc(shareText("رقم الهاتف","Phone number"))+'</label><input id="reviewPhone" name="phone" type="tel" inputmode="tel" autocomplete="tel" required placeholder="01xxxxxxxxx"></div></div><div class="field"><label>'+esc(shareText("تقييمك","Your rating"))+'</label>'+reviewPickerMarkup()+'</div><div class="field"><label for="reviewComment">'+esc(shareText("تعليق (اختياري)","Comment (optional)"))+'</label><textarea id="reviewComment" name="comment" rows="3" maxlength="600"></textarea></div><button type="submit" class="btn full" id="reviewSubmit">'+esc(shareText("حفظ التقييم","Save review"))+'</button><p id="reviewMsg" class="muted small" role="status" aria-live="polite"></p></form>';
  const toggle=host.querySelector("#reviewWriteToggle"),form=host.querySelector("#reviewForm");
  toggle.onclick=()=>{form.hidden=!form.hidden;toggle.setAttribute("aria-expanded",form.hidden?"false":"true");if(!form.hidden)form.querySelector("#reviewOrderNumber").focus()};
  const picker=form.querySelector(".star-picker");
  const paintPicker=()=>{const value=Number(form.querySelector("input[name=rating]:checked")?.value||0);picker.querySelectorAll(".star-choice").forEach(el=>el.classList.toggle("on",Number(el.dataset.star)<=value))};
  picker.querySelectorAll("input[name=rating]").forEach(input=>input.onchange=paintPicker);
  paintPicker();
  form.onsubmit=async event=>{
   event.preventDefault();
   const button=form.querySelector("#reviewSubmit"),msg=form.querySelector("#reviewMsg"),values=Object.fromEntries(new FormData(form));
   button.disabled=true;msg.className="muted small";msg.textContent=shareText("جاري الحفظ...","Saving...");
   try{
    const result=await api("/api/public/store/"+encodeURIComponent(slug)+"/reviews/"+encodeURIComponent(productId),{method:"POST",body:JSON.stringify({order_number:values.order_number,phone:values.phone,rating:Number(values.rating),comment:values.comment})});
    msg.className="success small";
    msg.textContent=result.published===false?shareText("تم حفظ تقييمك، وهو مخفي حاليًا بواسطة المتجر.","Your review is saved. The store has it hidden for now."):result.updated?shareText("تم تحديث تقييمك ✓","Your review was updated ✓"):shareText("تم نشر تقييمك. شكرًا لك ✓","Your review is published. Thank you ✓");
    await load();
    const reopened=host.querySelector("#reviewForm");if(reopened){reopened.hidden=false;reopened.querySelector("#reviewMsg").className="success small";reopened.querySelector("#reviewMsg").textContent=msg.textContent;reopened.querySelector("#reviewPhone").value=values.phone;reopened.querySelector("#reviewOrderNumber").value=values.order_number;reopened.querySelector("#reviewComment").value=values.comment||"";const input=reopened.querySelector("input[name=rating][value='"+Number(values.rating)+"']");if(input)input.checked=true;const picker2=reopened.querySelector(".star-picker");picker2.querySelectorAll(".star-choice").forEach(el=>el.classList.toggle("on",Number(el.dataset.star)<=Number(values.rating)));const toggle2=host.querySelector("#reviewWriteToggle");toggle2.setAttribute("aria-expanded","true")}
   }catch(error){msg.className="error small";msg.textContent=serverMessage(error)}
   finally{button.disabled=false}
  };
 };
 const load=async()=>{try{data=await api("/api/public/store/"+encodeURIComponent(slug)+"/reviews/"+encodeURIComponent(productId));render()}catch(error){host.innerHTML='<p class="muted small">'+esc(shareText("تعذر تحميل التقييمات حاليًا.","Reviews could not be loaded right now."))+'</p>'}};
 host.innerHTML='<p class="muted small">'+esc(shareText("جاري تحميل التقييمات...","Loading reviews..."))+'</p>';
 await load();
}

/* The merchant's moderation list: every review, including the hidden ones, and a
   button that hides or shows one. A genuine review is never deleted here. */
function reviewModerationMarkup(){
 return '<div class="content-head"><div><h2>'+esc(shareText("التقييمات","Reviews"))+'</h2><p class="muted small">'+esc(shareText("تقييمات العملاء على منتجاتك. تقدر تخفي تقييم من المتجر، لكن التقييم الحقيقي ميتحذفش.","Customer reviews on your products. You can hide a review from the storefront, but a genuine review is never deleted."))+'</p></div><button class="btn secondary" id="reviewsRefresh" type="button">'+esc(shareText("تحديث","Refresh"))+'</button></div><div id="reviewsTotals" class="review-totals"></div><div id="reviewsList" class="reviews-admin-list"><p class="muted">'+esc(shareText("جاري تحميل التقييمات...","Loading reviews..."))+'</p></div>';
}
async function mountReviewModeration(panel){
 const list=panel.querySelector("#reviewsList"),totals=panel.querySelector("#reviewsTotals");
 const load=async()=>{
  list.innerHTML='<p class="muted">'+esc(shareText("جاري تحميل التقييمات...","Loading reviews..."))+'</p>';
  try{
   const data=await api("/api/reviews"),rows=data.reviews||[],summary=data.totals||{};
   totals.innerHTML='<div class="stat"><small>'+esc(shareText("إجمالي التقييمات","Total reviews"))+'</small><b>'+Number(summary.all||0).toLocaleString(getLanguage()==="ar"?"ar-EG":"en-GB")+'</b></div><div class="stat"><small>'+esc(shareText("ظاهرة في المتجر","Shown on the storefront"))+'</small><b>'+Number(summary.visible||0).toLocaleString(getLanguage()==="ar"?"ar-EG":"en-GB")+'</b></div><div class="stat"><small>'+esc(shareText("مخفية","Hidden"))+'</small><b>'+Number(summary.hidden||0).toLocaleString(getLanguage()==="ar"?"ar-EG":"en-GB")+'</b></div><div class="stat"><small>'+esc(shareText("المتوسط","Average"))+'</small><b dir="ltr">'+(Number(summary.average||0)).toFixed(1)+'</b></div>';
   list.innerHTML=rows.map(r=>'<article class="card review-admin'+(r.status==="hidden"?" is-hidden":"")+'" data-review="'+esc(r.id)+'"><div class="review-admin-head"><div><div class="eyebrow">'+esc(r.product_name||"")+'</div><b data-verbatim>'+esc(r.name||"")+'</b></div>'+reviewStars(r.rating)+'</div>'+(r.comment?'<p data-verbatim>'+esc(r.comment)+'</p>':'<p class="muted small">'+esc(shareText("بدون تعليق","No comment"))+'</p>')+'<div class="review-admin-foot"><small class="muted">'+esc(reviewDateText(r.created_at))+'</small><span class="pill '+(r.status==="hidden"?"red":"")+'">'+esc(r.status==="hidden"?shareText("مخفي","Hidden"):shareText("ظاهر","Visible"))+'</span>'+(r.status==="hidden"&&r.hidden_by?'<small class="muted" data-verbatim>'+esc(shareText("أخفاه: ","Hidden by: ")+r.hidden_by)+'</small>':'')+'<button type="button" class="btn secondary small" data-review-toggle="'+esc(r.id)+'" data-hidden="'+(r.status==="hidden"?"1":"0")+'">'+esc(r.status==="hidden"?shareText("إظهار في المتجر","Show on storefront"):shareText("إخفاء من المتجر","Hide from storefront"))+'</button></div></article>').join("")||'<div class="empty">'+esc(shareText("لسه مفيش تقييمات على منتجاتك.","No reviews on your products yet."))+'</div>';
   list.querySelectorAll("[data-review-toggle]").forEach(button=>button.onclick=async()=>{
    button.disabled=true;
    try{await api("/api/reviews/"+encodeURIComponent(button.dataset.reviewToggle),{method:"PATCH",body:JSON.stringify({hidden:button.dataset.hidden!=="1"})});await load()}
    catch(error){button.disabled=false;alert(serverMessage(error))}
   });
  }catch(error){list.innerHTML='<p class="error">'+esc(serverMessage(error))+'</p>'}
 };
 panel.querySelector("#reviewsRefresh").onclick=load;
 await load();
}
function showCart(){
 const back=document.createElement("div");back.className="modal-back";
 back.innerHTML='<div class="modal commerce-modal"><div class="modal-head"><div><div class="eyebrow">سلة المشتريات</div><h2>مراجعة طلب حضرتك</h2></div><button class="icon-close" id="closeCart">×</button></div><div id="cartRows">'+Object.values(cart).map(x=>'<div class="cart-row"><div><b>'+esc(x.name)+(x.variant_label?' — '+esc(x.variant_label):'')+'</b><small>'+money(x.price)+' للقطعة · المخزون المتاح: '+Number(x.stock)+'</small></div><div class="qty-control"><button data-minus="'+esc(x.key)+'">−</button><b>'+x.quantity+'</b><button data-plus="'+esc(x.key)+'" '+(x.quantity>=x.stock?'disabled title="وصلت للحد المتاح"':'')+'>+</button><button class="remove-item" data-remove="'+esc(x.key)+'">حذف</button></div></div>').join("")+'</div><div class="cart-total"><span>قيمة المنتجات</span><b>'+money(cartTotal())+'</b></div><div class="cart-total"><span>رسوم التوصيل</span><b>'+money(store?.delivery_fee||0)+'</b></div><div class="cart-total"><span>الإجمالي شامل التوصيل</span><b>'+money(cartTotal()+Number(store?.delivery_fee||0))+'</b></div><div class="actions"><button class="btn full" id="cartContinue" '+(cartCount()?"":"disabled")+' >متابعة لإتمام الطلب</button></div></div>';
 document.body.append(back);
 back.querySelector("#closeCart").onclick=()=>back.remove();
 back.querySelector("#cartContinue").onclick=()=>{back.remove();checkout()};
 back.querySelectorAll("[data-minus]").forEach(b=>b.onclick=()=>{cart[b.dataset.minus].quantity--;if(cart[b.dataset.minus].quantity<=0)delete cart[b.dataset.minus];back.remove();updateCart();showCart()});
 back.querySelectorAll("[data-plus]").forEach(b=>b.onclick=()=>{const x=cart[b.dataset.plus];if(x.quantity<x.stock)x.quantity++;back.remove();updateCart();showCart()});
 back.querySelectorAll("[data-remove]").forEach(b=>b.onclick=()=>{delete cart[b.dataset.remove];back.remove();updateCart();if(cartCount())showCart()});
}
function checkout(){
 if(!cartCount()){showCart();return}
 const back=document.createElement("div");back.className="modal-back";
 const govOptions=Object.keys(egyptAreas).map(x=>'<option value="'+x+'">'+x+'</option>').join("");
 back.innerHTML='<div class="modal commerce-modal checkout-modal"><div class="modal-head"><div><div class="eyebrow">الخطوة الأخيرة</div><h2>بيانات التوصيل والدفع</h2><p class="muted small">اكتب بيانات حضرتك عشان المتجر يقدر يوصّل طلب حضرتك.</p></div><button class="icon-close" id="closeCheckout">×</button></div><form id="checkoutForm"><div class="checkout-summary">'+Object.values(cart).map(x=>'<div><span data-verbatim>'+esc(x.name)+(x.variant_label?' — '+esc(x.variant_label):'')+' × '+x.quantity+'</span><b>'+money(x.price*x.quantity)+'</b></div>').join("")+'<div><span>التوصيل</span><b>'+money(store.delivery_fee||0)+'</b></div><div id="couponRow" hidden><span>خصم <span id="couponLabel"></span></span><b id="couponValue"></b></div><div class="summary-total"><span>الإجمالي</span><b id="summaryTotal">'+money(cartTotal()+Number(store.delivery_fee||0))+'</b></div></div><div class="checkout-grid"><div class="field"><label>الاسم بالكامل *</label><input name="customer_name" required maxlength="100" placeholder="اسم المستلم"></div><div class="field"><label>رقم الموبايل الأساسي *</label><input name="customer_phone" required type="tel" maxlength="24" placeholder="01xxxxxxxxx"></div><div class="field"><label>تأكيد رقم الموبايل *</label><input name="customer_phone_confirm" required type="tel" inputmode="numeric" maxlength="24" placeholder="اكتب نفس الرقم تاني" dir="ltr"></div><p class="muted small" style="margin:-4px 0 8px">اكتب الرقم مرتين عشان نتأكد إنه صح، والمتجر يقدر يوصلك من غير مشاكل.</p><div class="field"><label>رقم احتياطي (اختياري)</label><input name="customer_phone_alt" type="tel" maxlength="24" placeholder="رقم بديل للتواصل"></div><div class="field"><label>الإيميل (اختياري)</label><input name="customer_email" type="email" maxlength="160" dir="ltr" placeholder="you@example.com" value="'+esc(readStoredLead(store.slug)?.email||"")+'"><small class="muted">عشان المتجر يوصلك تأكيد الطلب، ولو سبته مش هيوصلك.</small></div><div class="field"><label>المحافظة *</label><select name="governorate" id="governorate" required><option value="">اختار المحافظة</option>'+govOptions+'</select></div><div class="field"><label>المنطقة / المدينة *</label><select name="district" id="district" required disabled><option value="">اختار المحافظة أولًا</option></select></div><div class="field full-field"><label>العنوان بالتفصيل ورقم العقار والدور *</label><textarea name="customer_address" required maxlength="500" rows="3" placeholder="الشارع، رقم العمارة، الدور، علامة مميزة..." aria-describedby="addressHint"></textarea><small class="muted field-hint" id="addressHint">اكتب الشارع ورقم العمارة، 5 حروف على الأقل.</small></div></div><div class="checkout-coupon"><div class="field"><label>كود الخصم (اختياري)</label><div class="coupon-row"><input id="couponCode" maxlength="24" dir="ltr" placeholder="BAY10-XXXX" autocomplete="off" value="'+esc(readStoredLead(store.slug)?.code||"")+'"><button type="button" class="btn secondary" id="applyCoupon">تطبيق</button></div><div id="couponMsg" class="muted small" data-verbatim></div></div></div><div class="location-row"><button type="button" class="btn secondary" id="locateMe">⌖ تحديد موقعي تلقائيًا</button><span id="locationStatus" class="muted small">اختياري — يمكن لحضرتك إكمال العنوان يدويًا</span></div><div class="field"><label>ملاحظات للمتجر (اختياري)</label><textarea name="note" rows="2" maxlength="500" placeholder="وقت مناسب للتوصيل أو تفاصيل إضافية"></textarea></div><div class="field"><label>طريقة الدفع *</label><div class="payment-choice"><label><input type="radio" name="payment_method" value="cod" checked><span><b>الدفع عند الاستلام</b><small>ادفع بعد وصول الطلب</small></span></label><label><input type="radio" name="payment_method" value="whatsapp"><span><b>تحويل عبر واتساب</b><small>تواصل مع المتجر لتأكيد التحويل</small></span></label></div></div><label class="checkline" style="margin:12px 0"><input type="checkbox" name="loyalty_consent" value="true"> أوافق على الانضمام لبرنامج نقاط الولاء واستلام نقاط مقابل الطلبات المكتملة. (اختياري)</label><div class="notice">'+esc(store.payment_instructions||"لو اخترت التحويل، حضرتك هتتواصل مع المتجر عبر واتساب لتأكيد طريقة الدفع.")+'</div><div class="actions">'+orderStatusButtonMarkup({label:"تأكيد الطلب · "+money(cartTotal()+Number(store.delivery_fee||0))})+'</div><div id="checkoutMsg" data-verbatim role="status" aria-live="polite"></div></form></div>';
 document.body.append(back);
 let coords={latitude:null,longitude:null};
 back.querySelector("#closeCheckout").onclick=()=>{orderButton.destroy();back.remove()};
 /* The button speaks for the order's real state: it is only allowed to go green
    after the endpoint has answered with an order id. */
 const orderButton=mountOrderStatusButton(back.querySelector("#placeOrder"),{label:"تأكيد الطلب · "+money(cartTotal()+Number(store.delivery_fee||0))});
 back.querySelector("#governorate").onchange=e=>{const list=egyptAreas[e.target.value]||[];const sel=back.querySelector("#district");sel.innerHTML='<option value="">اختار المنطقة</option>'+list.map(x=>'<option value="'+x+'">'+x+'</option>').join("");sel.disabled=!list.length};
 /* One code, applied against the server's own subtotal. The button shows the
    discount now; the order endpoint claims the code and recomputes it. */
 let appliedCoupon={code:"",discount:0};
 const paintCoupon=discount=>{
  const row=back.querySelector("#couponRow"),label=back.querySelector("#couponLabel"),value=back.querySelector("#couponValue"),totalEl=back.querySelector("#summaryTotal");
  const delivery=Number(store.delivery_fee||0),sum=cartTotal()+delivery-Math.max(0,Number(discount)||0);
  if(Number(discount)>0){row.hidden=false;label.textContent=appliedCoupon.code;value.textContent="− "+money(discount)}else{row.hidden=true}
  if(totalEl)totalEl.textContent=money(sum);
  if(orderButton)orderButton.setLabel("تأكيد الطلب · "+money(sum));
 };
 const applyCoupon=async()=>{
  const input=back.querySelector("#couponCode"),msg=back.querySelector("#couponMsg"),button=back.querySelector("#applyCoupon");
  if(!input||!msg)return;
  const code=String(input.value||"").trim().toUpperCase();
  if(!code){appliedCoupon={code:"",discount:0};msg.textContent="";paintCoupon(0);return}
  button.disabled=true;msg.className="muted small";msg.textContent="بنراجع الكود...";
  try{
   const result=await api("/api/public/store/"+encodeURIComponent(store.slug)+"/coupon",{method:"POST",body:JSON.stringify({code,subtotal:cartTotal()})});
   appliedCoupon={code:result.code,discount:result.discount};
   msg.className="success";msg.textContent="الكود شغال — خصم "+Number(result.percent||0)+"% على المنتجات.";
   paintCoupon(result.discount);
  }catch(error){
   appliedCoupon={code:"",discount:0};msg.className="error";msg.textContent=serverMessage(error);paintCoupon(0);
  }finally{button.disabled=false}
 };
 back.querySelector("#applyCoupon").onclick=applyCoupon;
 back.querySelector("#couponCode").addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();applyCoupon()}});
 if(String(back.querySelector("#couponCode").value||"").trim())applyCoupon();
 back.querySelector("#locateMe").onclick=()=>{const status=back.querySelector("#locationStatus");if(!navigator.geolocation){status.textContent="تحديد الموقع غير مدعوم على هذا الجهاز";return}status.textContent="جاري تحديد الموقع...";navigator.geolocation.getCurrentPosition(pos=>{coords.latitude=pos.coords.latitude;coords.longitude=pos.coords.longitude;status.textContent="تم تحديد موقعك ✓";},()=>{status.textContent="لم نتمكن من تحديد الموقع. اكتب العنوان يدويًا."},{enableHighAccuracy:true,timeout:10000,maximumAge:60000})};
 /* The same checks answer while the customer types: leaving a field that is not
    right marks it and says what it needs, and typing again clears the mark. */
 const liveChecks={customer_name:v=>String(v||"").trim().length>=2?null:"اكتب الاسم بالكامل، حرفين على الأقل.",customer_address:v=>String(v||"").trim().length>=5?null:"اكتب العنوان بالتفصيل: الشارع ورقم العمارة، 5 حروف على الأقل.",customer_phone:v=>/[0-9]/.test(String(v||""))?null:"رقم الموبايل لازم يكون رقم مصري صحيح زي 01012345678 (11 رقم).",district:v=>String(v||"").trim()?null:"اكتب المنطقة أو المدينة."};
 Object.keys(liveChecks).forEach(name=>{
  const input=back.querySelector('[name="'+name+'"]');if(!input)return;
  const test=()=>{const problem=liveChecks[name](input.value);input.classList.toggle("is-invalid",Boolean(problem));if(problem){msg.className="error";msg.textContent=problem}else if(msg.classList.contains("error")&&!back.querySelector(".is-invalid")){msg.className="";msg.textContent=""}};
  input.addEventListener("blur",test);
  input.addEventListener("input",()=>{if(input.classList.contains("is-invalid"))test()});
 });
 back.querySelector("#checkoutForm").onsubmit=async e=>{
  e.preventDefault();const msg=back.querySelector("#checkoutMsg");if(orderButton.busy)return;
  const data=Object.fromEntries(new FormData(e.target));
  /* The same check the server makes, so an obvious typo does not need a round trip. The
     digits are compared because the two fields can hold the same number written
     differently; the server is still the one that decides what is stored. */
  const digitsOf=value=>String(value||"").replace(/[^0-9]/g,"").replace(/^0020/,"20").replace(/^0(1\d{9})$/,"20$1").replace(/^20?0?(1\d{9})$/,"20$1");
  /* The same five checks the server makes, one message per field and the cursor on
     the field that needs it, so a typo is answered while the customer is still in
     the form instead of after a round trip. */
  const fieldChecks=[
   {name:"customer_name",ok:()=>String(data.customer_name||"").trim().length>=2,text:"اكتب الاسم بالكامل، حرفين على الأقل."},
   {name:"customer_phone",ok:()=>Boolean(digitsOf(data.customer_phone)),text:"رقم الموبايل لازم يكون رقم مصري صحيح زي 01012345678 (11 رقم)."},
   {name:"customer_phone_confirm",ok:()=>digitsOf(data.customer_phone)===digitsOf(data.customer_phone_confirm),text:"الرقمين مش زي بعض. اكتب نفس رقم الموبايل في الخانتين عشان نتأكد إنه صح."},
   {name:"customer_address",ok:()=>String(data.customer_address||"").trim().length>=5,text:"اكتب العنوان بالتفصيل: الشارع ورقم العمارة، 5 حروف على الأقل."},
   {name:"governorate",ok:()=>Boolean(String(data.governorate||"").trim()),text:"اختار المحافظة."},
   {name:"district",ok:()=>Boolean(String(data.district||"").trim()),text:"اكتب المنطقة أو المدينة."}
  ];
  const failed=fieldChecks.find(check=>!check.ok());
  if(failed){msg.className="error";msg.textContent=failed.text;const input=back.querySelector('[name="'+failed.name+'"]');if(input){input.focus();input.classList.add("is-invalid")}return}
  back.querySelectorAll(".is-invalid").forEach(input=>input.classList.remove("is-invalid"));
  data.loyalty_consent=e.target.elements.loyalty_consent.checked;data.items=Object.values(cart).map(x=>({product_id:x.id,variant_id:x.variant_id||null,quantity:x.quantity}));data.latitude=coords.latitude;data.longitude=coords.longitude;data.marketing_code=sessionStorage.getItem("mashro3_campaign_"+store.slug)||"";data.coupon_code=appliedCoupon.code;data.customer_email=String(data.customer_email||"").trim();
  msg.className="";msg.textContent="";orderButton.setBusy(true);
  try{
   await trackStorefrontCampaign(store.slug,"checkout_started");
   const result=await api("/api/public/store/"+encodeURIComponent(store.slug)+"/orders",{method:"POST",body:JSON.stringify(data)});
   /* A 2xx with no order id is not an order. The green check is reserved for a
      server that named the order it wrote. */
   if(!result||!result.order_id)throw Object.assign(new Error("no order id"),{serverMessage:"السيرفر مرجّعش رقم طلب. الطلب مش مؤكد — جرّب تاني."});
   const productSubtotal=cartTotal(),deliveryFee=Number(store.delivery_fee||0);
   /* The receipt replaces the form, so the green state gets its moment first; the
      receipt carries the order number either way. */
   await orderButton.succeed();
   cart={};updateCart();
   back.innerHTML='<div class="modal commerce-modal success-order"><div class="success-mark">✓</div><div class="eyebrow">تم استلام طلب حضرتك</div><h2>طلب حضرتك وصل للمتجر بنجاح</h2><p class="muted">رقم الطلب: <b>'+bdi('#'+(result.order_number||""))+'</b></p><button type="button" class="btn secondary small" id="copyOrderId">نسخ رقم الطلب</button><div class="success-order-summary"><div><span>قيمة المنتجات</span><b>'+money(productSubtotal)+'</b></div><div><span>رسوم التوصيل</span><b>'+money(deliveryFee)+'</b></div>'+(result.discount?('<div><span>خصم '+esc(result.coupon_code||"")+'</span><b>− '+money(result.discount)+'</b></div>'):'')+'<div class="summary-total"><span>الإجمالي شامل التوصيل</span><b>'+money(result.total)+'</b></div></div><p class="muted">حالة الدفع: <b>'+(data.payment_method==="whatsapp"?"بانتظار تأكيد التحويل":"الدفع عند الاستلام — غير مدفوع") +'</b></p>'+(data.payment_method==="whatsapp"?('<p class="muted">'+esc(result.payment_instructions||"تواصل مع المتجر لتأكيد التحويل.")+'</p>'+(result.whatsapp_url?'<a class="btn full" href="'+esc(result.whatsapp_url)+'" target="_blank" rel="noopener">تواصل مع المتجر على واتساب لإتمام الدفع</a>':'<p class="muted small">تواصل مع المتجر باستخدام بيانات التواصل الموجودة في واجهة المتجر.</p>')):'<p class="muted">اختارت الدفع عند الاستلام. المتجر هيتواصل معاك لتأكيد التفاصيل.</p>')+'<a class="btn secondary full" href="'+esc(result.tracking_url||("/track?order="+encodeURIComponent(result.order_id)))+'">تتبع حالة الطلب</a><button class="btn ghost full" id="doneOrder">العودة للمتجر</button></div>';
   back.querySelector("#copyOrderId").onclick=async()=>{try{await navigator.clipboard.writeText(result.order_number?('#'+result.order_number):result.order_id);back.querySelector("#copyOrderId").textContent="تم النسخ"}catch{back.querySelector("#copyOrderId").textContent="تعذر النسخ"}};
   back.querySelector("#doneOrder").onclick=()=>back.remove();
  }catch(err){orderButton.fail();msg.className="error";msg.textContent=serverMessage(err)};
 };
}
async function admin(){try{const me=await api("/api/admin/auth/me");const [d,settings,planSettings]=await Promise.all([api("/api/admin/stores"),api("/api/admin/settings"),api("/api/admin/plans")]);d.discounts=planSettings.discounts||{};d.planUsage=planSettings.usage||[];renderAdmin(me.user,d,settings.settings||{})}catch(e){if(e.status===401){renderAdminLogin();return}app.innerHTML=`<div class="auth card"><h2>Admin access unavailable</h2><p class="muted">${esc(e.message)}</p><button class="btn" onclick="location.reload()">Retry</button></div>`}}
function batMark(){return '<img class="bat-mark" src="/baynzo-mark.svg" alt="BAYNZO crowned bat emblem" width="1024" height="1024">'}
function renderAdminLogin(){
 shell(`<div class="auth admin-auth"><a class="admin-brand" href="/">${batMark()}<span><b>BAYNZO</b><small>PLATFORM CONTROL</small></span></a><div class="card admin-login-card" style="margin-top:18px"><div class="eyebrow">مساحة محمية</div><h2>إدارة المنصة</h2><p class="muted small">سجّل الدخول بحساب الإدارة المنفصل.</p><form id="adminLoginForm"><div class="field"><label>البريد الإلكتروني</label><input name="email" type="email" required autocomplete="username"></div><div class="field"><label>كلمة المرور</label><input name="password" type="password" required autocomplete="current-password"></div><button class="btn full">دخول آمن</button><div id="adminLoginMsg" data-verbatim></div></form><button class="text-button" id="forgotAdmin">نسيت البريد أو كلمة المرور؟ استعادة عبر تيليجرام</button><div id="adminRecovery" hidden></div></div><a class="muted small" href="/">← العودة للرئيسية</a></div>`);
 $("#adminLoginForm").onsubmit=async e=>{e.preventDefault();const msg=$("#adminLoginMsg");msg.className="muted small";msg.textContent="جاري التحقق...";try{const result=await api("/api/admin/auth/login",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});if(result&&result.two_factor_required){startTwoFactorChallenge({result,container:msg,api,esc,onDone:()=>admin()});return}await admin()}catch(err){msg.className="error";msg.textContent=serverMessage(err)}};
 $("#forgotAdmin").onclick=async()=>{
  const area=$("#adminRecovery");area.hidden=false;area.innerHTML='<div class="recovery-panel"><p class="muted small">هنبعت كود صالح لمدة 5 دقائق إلى شات الإدارة على تيليجرام.</p><button class="btn secondary full" id="sendAdminCode">إرسال كود التحقق</button><div id="recoveryMsg" data-verbatim></div><form id="resetAdminForm" hidden><div class="field"><label>كود تيليجرام</label><input name="code" inputmode="numeric" maxlength="6" required></div><div class="field"><label>البريد الجديد</label><input name="email" type="email" required></div><div class="field"><label>كلمة المرور الجديدة (8 أحرف على الأقل)</label><input name="password" type="password" minlength="8" required></div><button class="btn full">تحديث بيانات الإدارة</button></form></div>';
  $("#sendAdminCode").onclick=async()=>{const m=$("#recoveryMsg");m.textContent="جاري إرسال الكود...";try{await api("/api/admin/auth/recovery/request",{method:"POST",body:"{}"});m.className="success";m.textContent="تم إرسال الكود إلى تيليجرام.";$("#resetAdminForm").hidden=false}catch(err){m.className="error";m.textContent=serverMessage(err)}};
  $("#resetAdminForm").onsubmit=async e=>{e.preventDefault();const m=$("#recoveryMsg");try{const data=await api("/api/admin/auth/recovery/reset",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});m.className="success";m.textContent=serverText(data.message)+" يمكنك تسجيل الدخول الآن." ;e.target.hidden=true}catch(err){m.className="error";m.textContent=serverMessage(err)}};
 };
}

const adminLooks=[
{id:"royal",name:"الذهبي الملكي",accent:"#e9b94f",accent2:"#8d5cff",bg:"#09070d",panel:"#17111d",glow:"rgba(221,158,49,.18)",icon:"gold"},
{id:"cyber",name:"البنفسجي السيبراني",accent:"#bd55ff",accent2:"#7d35ff",bg:"#090611",panel:"#171020",glow:"rgba(163,65,255,.2)",icon:"violet"},
{id:"blood",name:"الأحمر الدموي",accent:"#ff454d",accent2:"#b91d35",bg:"#100608",panel:"#1b0d11",glow:"rgba(255,45,62,.18)",icon:"red"},
{id:"forest",name:"الأخضر",accent:"#51e27a",accent2:"#159b54",bg:"#06100a",panel:"#0d1b12",glow:"rgba(53,218,111,.18)",icon:"green"},
{id:"ice",name:"الأزرق الجليدي",accent:"#4abaff",accent2:"#2474d8",bg:"#050b12",panel:"#0d1722",glow:"rgba(57,169,255,.18)",icon:"blue"},
{id:"rose",name:"الوردي",accent:"#ff63c7",accent2:"#c02c89",bg:"#110711",panel:"#1c1020",glow:"rgba(255,72,190,.18)",icon:"pink"}
];
const adminIconChoices=[
{id:"gold",name:"الشعار الذهبي",filter:"none"},
{id:"violet",name:"الشعار البنفسجي",filter:"hue-rotate(35deg) saturate(1.35)"},
{id:"red",name:"الشعار الأحمر",filter:"hue-rotate(135deg) saturate(1.5)"},
{id:"green",name:"الشعار الأخضر",filter:"hue-rotate(245deg) saturate(1.3)"},
{id:"blue",name:"الشعار الأزرق",filter:"hue-rotate(185deg) saturate(1.4)"},
{id:"pink",name:"الشعار الوردي",filter:"hue-rotate(300deg) saturate(1.35)"}
];
function applyAdminAppearance(){
 const theme=adminLooks.find(x=>x.id===localStorage.getItem("khofash_admin_theme"))||adminLooks[0];
 const icon=adminIconChoices.find(x=>x.id===localStorage.getItem("khofash_admin_icon"))||adminIconChoices[0];
 const root=document.querySelector(".admin-console");if(!root)return;
 root.dataset.adminTheme=theme.id;root.dataset.adminIcon=icon.id;
 root.style.setProperty("--admin-accent",theme.accent);root.style.setProperty("--admin-accent-2",theme.accent2);
 root.style.setProperty("--admin-bg",theme.bg);root.style.setProperty("--admin-panel",theme.panel);root.style.setProperty("--admin-glow",theme.glow);
 root.querySelectorAll(".bat-mark").forEach(img=>{img.style.filter=icon.filter;});
}
function openAdminAppearance(){
 const theme=localStorage.getItem("khofash_admin_theme")||"royal",icon=localStorage.getItem("khofash_admin_icon")||"gold";
 const modal=document.createElement("div");modal.className="modal-back khofash-appearance-back";
 modal.innerHTML=`<section class="modal khofash-appearance" dir="rtl"><div class="modal-head"><div><div class="eyebrow">BAYNZO ADMIN</div><h2>تخصيص المظهر</h2><p class="muted small">اختار الثيم والأيقونة، والتغيير هيظهر فورًا.</p></div><button class="icon-close" id="appearanceClose" aria-label="إغلاق">×</button></div><h3>اختار الثيم</h3><div class="appearance-grid">${adminLooks.map(t=>`<button type="button" class="appearance-choice ${theme===t.id?"selected":""}" data-look="${t.id}" style="--swatch:${t.accent};--swatch2:${t.accent2}"><span class="appearance-preview"><i></i><i></i><i></i></span><b>${t.name}</b><small>${theme===t.id?"محدد حاليًا":"معاينة الثيم"}</small></button>`).join("")}</div><h3>اختار لون الأيقونة</h3><div class="appearance-icons">${adminIconChoices.map(x=>`<button type="button" class="appearance-icon-choice ${icon===x.id?"selected":""}" data-icon="${x.id}"><img src="/baynzo-mark.svg" alt=""><span>${x.name}</span></button>`).join("")}</div><div class="actions"><button class="btn full" id="appearanceDone">تم</button></div></section>`;
 document.body.append(modal);
 const refresh=()=>{applyAdminAppearance();modal.querySelectorAll("[data-look]").forEach(b=>b.classList.toggle("selected",b.dataset.look===(localStorage.getItem("khofash_admin_theme")||"royal")));modal.querySelectorAll("[data-icon]").forEach(b=>b.classList.toggle("selected",b.dataset.icon===(localStorage.getItem("khofash_admin_icon")||"gold")));};
 modal.querySelectorAll("[data-look]").forEach(b=>b.onclick=()=>{localStorage.setItem("khofash_admin_theme",b.dataset.look);refresh()});
 modal.querySelectorAll("[data-icon]").forEach(b=>b.onclick=()=>{localStorage.setItem("khofash_admin_icon",b.dataset.icon);refresh()});
 const close=()=>modal.remove();modal.querySelector("#appearanceClose").onclick=close;modal.querySelector("#appearanceDone").onclick=close;modal.addEventListener("click",e=>{if(e.target===modal)close()});refresh();
}
/* The free-tier seats card must read the counter the API actually sends.
 * /api/admin/stores answers it on stats.free_tier_used, stats.free_tier_cap and
 * stats.free_tier_remaining (the same freeTierStatus the signup gate and the plans
 * endpoint use). This card read d.free_tier.count instead - a key that endpoint has
 * never carried - so a platform with one store on the free plan and nineteen places
 * open drew "0 / 20" and "used 0 - left 0". Older responses carried a free_tier
 * object, so that shape is still honoured before falling back to the defaults.
 */
function freeTierSeats(d){
 const stats=(d&&d.stats)||{}, tier=(d&&d.free_tier)||{};
 const num=value=>{const n=Number(value);return Number.isFinite(n)&&n>=0?n:null};
 const used=num(stats.free_tier_used)??num(tier.count)??num(tier.used)??0;
 const cap=num(stats.free_tier_cap)??num(tier.cap)??20;
 const remaining=num(stats.free_tier_remaining)??num(tier.remaining)??Math.max(0,cap-used);
 return {used,cap,remaining:Math.min(remaining,Math.max(0,cap-used))};
}

function renderAdmin(user,d,settings={}){const freeSeats=freeTierSeats(d);let rows=d.stores||[],st=d.stats||{},plans=d.plans||[],planUsage=new Map((d.planUsage||[]).map(u=>[u.code,u]));document.body.classList.remove("customer-dashboard");const planOptions=plans.map(p=>`<option value="${esc(p.code)}">${esc(p.code==="free"?"Free plan":p.name)}</option>`).join("");app.innerHTML=`<div class="admin-console"><div class="admin-atmosphere" aria-hidden="true"><span class="night-bat bat-one" aria-hidden="true"></span><span class="night-bat bat-two" aria-hidden="true"></span><span class="night-bat bat-three" aria-hidden="true"></span><span class="storm-lightning"></span></div><div class="wrap"><header class="top admin-top"><a class="admin-brand" href="/">${batMark()}<span><b>BAYNZO</b><small>PLATFORM CONTROL</small></span></a><div class="nav"><span>${esc(user.email)}</span><span class="admin-tag">SUPER ADMIN</span><button class="btn ghost" id="adminAppearanceOpen" type="button">⚙ المظهر</button><button class="btn ghost" id="logout">Sign out</button></div></header><section class="admin-hero"><div class="admin-hero-mark">${batMark()}</div><div><div class="eyebrow">NIGHTSHIFT · SECURE COMMAND</div><h1>Own the platform.</h1><p>One command center for every store, subscription and customer experience.</p></div><div class="admin-hero-status"><i></i><span>CONTROL SYSTEM ONLINE</span><small>SUPER ADMIN ACCESS</small></div></section><div class="dash"><button class="admin-menu-toggle" id="adminMenuToggle" aria-label="فتح القائمة" aria-expanded="false"><i></i><i></i><i></i></button><div class="admin-drawer-backdrop" id="adminDrawerBackdrop"></div><aside class="side admin-side" id="adminSide"><div class="admin-side-head"><div class="admin-side-label">قائمة التحكم</div><button class="admin-drawer-close" id="adminDrawerClose" aria-label="إغلاق">×</button></div><a class="active" href="#adminOverview" data-admin-nav>◈ <span>نظرة عامة</span></a><a href="#pricingAdmin" data-admin-nav>✦ <span>الباقات والأسعار</span></a><a href="#paymentSettings" data-admin-nav>◉ <span>إعدادات الدفع</span></a><a href="#accounts" data-admin-nav>▤ <span>حسابات المتاجر</span></a><a href="#stoppedAccounts" id="stoppedAccountsLink">🗄 <span>الحسابات الموقوفة</span></a><a href="#" id="planChangeRequestsLink">⇄ <span>طلبات تغيير الباقة</span></a><a href="#supportInbox" id="adminSupportLink">✉ <span>خدمة العملاء</span></a><a href="#" id="adminGrowthLink">↗ <span>مركز النمو والتسويق</span></a><a href="#" id="adminSegmentsLink">▦ <span>شرائح العملاء والإجراءات الجماعية</span></a><a href="#" id="adminIncidentsLink">◉ <span>حالة الخدمة والحوادث</span></a><a href="#" id="adminKnowledgeLink">▧ <span>قاعدة معرفة المساعد</span></a><a href="#" id="adminAiLink">✧ <span>مساعد BAYNZO AI</span></a><a href="#" id="adminAutomationLink">✧ <span>الذكاء والأتمتة</span></a><a href="#" id="adminFinanceLink">▥ <span>التحليل المالي</span></a><a href="#" id="adminChatLink">◌ <span>محادثات الموقع</span></a><a href="#" id="adminCouponsLink">🎟 <span>كوبونات الاشتراك</span></a><a href="#" id="adminFeedbackLink">★ <span>تقييمات العملاء</span></a><a href="#supportStaff" id="supportStaffLink">♙ <span>موظفو الدعم</span></a><a href="#" id="addLink">＋ <span>إضافة متجر</span></a></aside><main class="content"><div class="content-head" id="adminOverview"><div><div class="eyebrow">SYSTEM OVERVIEW</div><h2>Platform control</h2><p class="muted">Manage store owners, account access and subscription plan pricing.</p></div><button class="btn" id="add">+ Add store owner</button></div><section class="card" id="adminReleaseNotes" data-release-version="2026.12.26.6" hidden style="margin:12px 0;border-color:#8b6b32"><div class="content-head"><div><div class="eyebrow">ADMIN APP · UPDATE 2026.12.26.6</div><b>تحديث شامل: إدارة الدعم والمؤشرات والترجمة</b></div><button type="button" class="btn ghost small" id="dismissAdminReleaseNotes" aria-label="إغلاق إشعار التحديث">إغلاق ×</button></div><p class="muted small">شاشة موظفي الدعم بقت شغالة: إنشاء حساب موظف، عرض القائمة، تعطيل وإعادة تفعيل، وتعطيل الموظف بينهي كل جلساته المفتوحة.<br>شاشة مراجعة طلبات تغيير الباقة بقت متاحة من قائمة الأدمن.<br>تبويب طلبات موافقة الدعم وسجل التدقيق الموحد بقوا بيرجعوا رسالة واضحة بدل صفحة خطأ لو ترحيل قاعدة البيانات لسه مش متطبّق.<br>النظرة العامة بقى فيها عدادات لإجمالي الطلبات وتذاكر الدعم والإيرادات المحصلة والمدفوعات المعلقة، وعدد المتاجر مبقاش بيعد الحسابات المؤرشفة.<br>إلغاء الطلب بقى بيطلب تأكيد قبل التنفيذ، وإلغاء الطلب بيرجع المخزون.<br>رسالة نجاح حفظ الأسعار بقت تفضل ظاهرة بعد الحفظ.<br>التاجر بقى بيوصله إشعار داخل لوحة التحكم أول ما ييجي طلب جديد، ولو عنده تليجرام بيتبعت له هناك كمان.<br>وضع الإنجليزي مبقاش يقطّع الكلمات العربي في القوائم والعناوين.<br>والـ Preview بقى على قاعدة بيانات منفصلة، وترحيلات قاعدة البيانات مبقاش ليها تشغيل تلقائي على قاعدة الإنتاج.</p></section><div class="grid2"><div class="stat"><small>Total stores</small><b>${st.total||0}</b></div><div class="stat"><small>Active stores</small><b>${st.active||0}</b></div><div class="stat"><small>Suspended stores</small><b>${st.suspended||0}</b></div><div class="stat"><small>Paid-plan stores</small><b>${rows.filter(x=>x.plan!=="free").length}</b></div><div class="stat"><small>إجمالي الطلبات</small><b>${Number(st.orders_count||0).toLocaleString("en-US")}</b></div><div class="stat"><small>التذاكر</small><b>${Number(st.tickets_count||0).toLocaleString("en-US")}</b></div><div class="stat"><small>الإيرادات المحصلة</small><b>${money(st.revenue_egp||0)}</b></div><div class="stat"><small>مدفوعات معلقة</small><b>${Number(st.pending_payments||0).toLocaleString("en-US")}</b></div></div><div class="content-head" id="pricingAdmin" style="margin-top:28px"><div><h2>Subscription plan pricing</h2><p class="muted small">Set public pricing and descriptions. The free plan is permanent for the first 20 stores.</p></div></div><form id="pricingForm" class="pricing-admin"><section class="card plan-edit discount-controls"><div class="plan-edit-head"><h3>أماكن الباقة المجانية</h3><span class="pill" dir="ltr">${freeSeats.used} / ${freeSeats.cap}</span></div><p class="muted small">الباقة المجانية مقفولة على عدد محدد من المتاجر على مستوى المنصة. لما الأماكن تخلص، التسجيل الجديد بيتحوّل للباقات المدفوعة. المتجر اللي بيترقّى لباقة مدفوعة بيفضى مكانه.</p><div class="field"><label>عدد أماكن الباقة المجانية</label><input name="free_tier_cap" type="number" min="0" max="100000" step="1" value="${freeSeats.cap}" required><small class="muted">المستخدم حاليًا: ${freeSeats.used} متجر · المتاح: ${freeSeats.remaining}</small></div></section><section class="card plan-edit discount-controls"><div class="plan-edit-head"><h3>خصومات الاشتراكات</h3><span class="pill">تحكم عام</span></div><p class="muted small">النسب دي بتتطبق على الاشتراك الشهري والسنوي القديم وتجديده. الصفحة العامة بتبيع الباقات بدفعة واحدة من غير خصومات، والأسعار بتتعدل من حقول السعر لمرة واحدة تحت. اكتب 0 لإلغاء الخصم.</p><div class="grid2"><div class="field"><label>خصم الاشتراك الشهري (%)</label><input name="discount_monthly_percent" type="number" min="0" max="100" step="1" value="${Number(d.discounts?.discount_monthly_percent??0)}" required></div><div class="field"><label>خصم الاشتراك السنوي (%)</label><input name="discount_yearly_percent" type="number" min="0" max="100" step="1" value="${Number(d.discounts?.discount_yearly_percent??30)}" required></div></div></section>${plans.map(p=>`<section class="card plan-edit"><div class="plan-edit-head"><h3>${p.code==="free"?"free plan":esc(p.name)}</h3><span class="pill ${p.code==="free"?"trial-pill":""}">${p.code==="free"?"FREE":esc(p.code.toUpperCase())}</span></div><div class="field"><label>${p.code==="free"?"Plan label":"Plan name"}</label><input name="name_${esc(p.code)}" value="${esc(p.name)}" maxlength="32" required></div><div class="field"><label>${p.code==="free"?"Free plan price (EGP)":"Legacy monthly price (EGP)"}</label><input name="price_${esc(p.code)}" type="number" min="0" max="10000000" step="1" value="${p.monthly_price}" ${p.code==="free"?"readonly":""} required></div><div class="field"><label>One-time price (EGP) · the public pricing page</label><input name="once_${esc(p.code)}" type="number" min="0" max="10000000" step="1" value="${Number(p.one_time_price||0)}" ${p.code==="free"?"readonly":""} required></div><div class="field"><label>Description</label><textarea name="description_${esc(p.code)}" rows="2" maxlength="180" required>${esc(p.description)}</textarea></div><div class="grid2"><div class="field"><label>Products limit</label><input name="products_limit_${esc(p.code)}" type="number" min="-1" step="1" value="${p.products_limit}" required><small class="muted" dir="ltr" style="display:inline-block">-1 = unlimited</small></div><div class="field"><label>Monthly orders</label><input name="orders_limit_${esc(p.code)}" type="number" min="-1" step="1" value="${p.monthly_orders_limit}" required><small class="muted" dir="ltr" style="display:inline-block">-1 = unlimited · minimum 10</small></div></div><p class="muted small" data-plan-usage="${esc(p.code)}"><span dir="ltr" style="display:inline-block">${Number((planUsage.get(p.code)||{}).stores||0)} stores on this plan · ${Number((planUsage.get(p.code)||{}).orders_this_month||0)} orders this month</span><br>Inventory: ${esc(levelLabel("inventory",p.inventory_level))} · Analytics: ${esc(levelLabel("analytics",p.analytics_level))} · Customization: ${esc(levelLabel("customization",p.customization_level))} · Support: ${esc(supportLabelText(p.priority_support))}</p><label class="checkline"><input name="active_${esc(p.code)}" type="checkbox" ${p.is_active?"checked":""} ${p.code==="free"?"disabled":""}> Show on public pricing page</label></section>`).join("")}<div class="actions"><button class="btn" type="submit">Save plan settings</button><span id="pricingMsg" class="muted small"></span></div></form><section class="card payment-admin" id="paymentSettings" style="margin-top:30px"><div class="content-head"><div><div class="eyebrow">RENEWAL CHECKOUT</div><h2>Platform payment destinations</h2><p class="muted small">These details are reserved for subscription renewals. They are not shown on merchant storefronts.</p></div></div><form id="paymentSettingsForm"><div class="grid2"><div class="field"><label>All mobile wallets · Vodafone / Etisalat / Orange / WE Pay</label><input name="payment_wallet_number" inputmode="numeric" maxlength="11" value="${esc(settings.payment_wallet_number||"")}" required></div><div class="field"><label>InstaPay address</label><input name="payment_instapay_username" value="${esc(settings.payment_instapay_username||"")}" required></div><div class="field"><label>Telda username</label><input name="payment_telda_username" value="${esc(settings.payment_telda_username||"")}" required></div><div class="field"><label>بريد خدمة العملاء (يظهر كزر فقط)</label><input name="support_email" type="email" dir="ltr" placeholder="baynzo.team@gmail.com" value="${esc(settings.support_email||"")}"></div></div><div class="actions"><button class="btn" type="submit">Save payment details</button><button type="button" class="btn secondary" id="sendEmailTest">إرسال رسالة بريد تجريبية</button><span id="paymentSettingsMsg" class="muted small"></span></div><div class="actions"><button type="button" class="btn secondary" id="setupTelegram">Connect Telegram approval bot</button><span id="telegramSetupMsg" class="muted small"></span></div></form></section><section class="card" id="serviceStatusAdmin" style="margin-top:18px"><div class="content-head"><div><div class="eyebrow">SERVICE HEALTH</div><h2>حالة المنصة للعملاء</h2><p class="muted small">اعرض حالة الخدمة ورسالة صيانة أو تنبيه في لوحة أصحاب المتاجر.</p></div></div><form id="serviceStatusForm"><div class="field"><label>حالة الخدمة</label><select name="service_status"><option value="operational" ${settings.service_status==="operational"?"selected":""}>تعمل بشكل طبيعي</option><option value="degraded" ${settings.service_status==="degraded"?"selected":""}>بعض الخدمات متأثرة</option><option value="maintenance" ${settings.service_status==="maintenance"?"selected":""}>صيانة مجدولة</option></select></div><div class="field"><label>رسالة تظهر للعملاء</label><input name="service_message" maxlength="240" value="${esc(settings.service_message||"")}" placeholder="مثال: تحسينات مجدولة وقد تتأثر بعض الخدمات مؤقتًا"></div><div class="actions"><button class="btn">حفظ حالة المنصة</button><span id="serviceStatusMsg" class="muted small"></span></div></form></section><section class="card" id="adminTwoFactorSettings" style="margin-top:18px"></section><div class="content-head" id="accounts" style="margin-top:34px"><div><h2>Store accounts</h2><p class="muted small">Change plans, suspend access or permanently remove an account.</p></div><button class="btn secondary" id="refresh">Refresh</button></div><div class="card table-wrap"><table class="table accounts-table"><thead><tr><th>Store / Owner</th><th>Email</th><th>Plan</th><th>Status</th><th>Products</th><th>Orders</th><th>Subscription ends</th><th>Actions · monthly price</th></tr></thead><tbody>${rows.map(x=>`<tr><td><small class="cell-label">Store / Owner</small><b>${esc(x.store_name)}</b><div class="muted small">${esc(x.slug)} · ${esc(x.owner_name)}</div></td><td><small class="cell-label">Email</small>${esc(x.owner_email)}</td><td><small class="cell-label">Plan</small><div class="admin-plan-control"><select data-plan="${x.store_id}" aria-label="الباقة الحالية للمتجر">${plans.map(p=>`<option value="${esc(p.code)}" ${x.plan===p.code?"selected":""}>${esc(p.code==="free"?"مجانية":p.name)}</option>`).join("")}</select><button type="button" class="btn secondary small" data-apply-plan="${x.store_id}">حفظ الباقة</button></div></td><td><small class="cell-label">Status</small><span class="pill ${x.status==="active"?"green":"red"}">${x.status}</span></td><td><small class="cell-label">Products</small>${x.products_count}</td><td><small class="cell-label">Orders</small>${x.orders_count}</td><td><small class="cell-label">Subscription ends</small>${x.subscription_ends_at?new Date(Number(x.subscription_ends_at)).toLocaleDateString("en-GB"):"—"}</td><td><small class="cell-label">Actions · monthly price</small><div class="actions"><div class="price-edit"><label class="muted small">EGP / month</label><input type="number" min="0" max="10000000" step="1" data-account-price="${x.store_id}" value="${Number(x.monthly_price_egp??99)}"><button class="btn secondary small" data-save-price="${x.store_id}">Save price</button></div><div class="store-telegram-admin"><label>Telegram Chat ID</label><input type="text" inputmode="numeric" maxlength="32" data-store-telegram="${x.store_id}" value="${esc(x.telegram_chat_id||"")}" placeholder="غير مربوط"><button type="button" class="btn secondary small" data-save-telegram="${x.store_id}">حفظ ربط البوت</button></div>${x.subscription_pause_until?'<small class="muted" data-pause-banner="'+x.store_id+'">موقوف مؤقتًا حتى '+new Date(Number(x.subscription_pause_until)).toLocaleDateString("ar-EG")+'</small><button class="btn secondary small" data-resume-store="'+x.store_id+'">استئناف الآن</button>':(x.status==="active"?'<button class="btn secondary small" data-pause-store="'+x.store_id+'">إيقاف مؤقت 7 أيام</button>':"")}<button class="btn secondary small" data-recovery="${x.owner_id}" data-owner="${esc(x.owner_name)}" data-email="${esc(x.owner_email)}">كود استعادة</button><button class="btn secondary small" data-toggle="${x.store_id}" data-state="${x.status}" data-store="${esc(x.store_name)}">${x.status==="active"?"Suspend":"Activate"}</button><button class="btn secondary small" data-archive-account="${x.owner_id}" data-owner="${esc(x.owner_name)}">أرشفة</button><button class="btn danger small" data-remove="${x.store_id}" data-slug="${esc(x.slug)}" data-store="${esc(x.store_name)}">Remove</button></div></td></tr>`).join("")||`<tr><td colspan="8" class="empty">No store accounts yet.</td></tr>`}</tbody></table></div><p class="muted small">The free plan is permanent and capped at the first 20 stores. Paid plans are a single payment: nothing renews automatically and there is no trial period. Paid plan changes use the secure BAYNZO checkout; requests reach the administrator after payment verification.</p></main></div></div></div>`;
mountTwoFactorSettings(document.querySelector("#adminTwoFactorSettings"),{scope:"admin",api,esc});
const releaseNote=document.querySelector("#adminReleaseNotes");
if(releaseNote){const version=releaseNote.dataset.releaseVersion||"";const key="baynzo_admin_release_dismissed_version";let dismissed="";try{dismissed=localStorage.getItem(key)||""}catch{}releaseNote.hidden=!!version&&dismissed===version;releaseNote.querySelector("#dismissAdminReleaseNotes")?.addEventListener("click",()=>{try{localStorage.setItem(key,version)}catch{}releaseNote.hidden=true})}
$("#logout").onclick=async()=>{await api("/api/admin/auth/logout",{method:"POST"});location.href="/admin"};addLanguageControl();applyAdminAppearance();$("#adminAppearanceOpen")?.addEventListener("click",openAdminAppearance);
const drawer=$("#adminSide"),backdrop=$("#adminDrawerBackdrop"),menuBtn=$("#adminMenuToggle");
const closeDrawer=()=>{drawer?.classList.remove("open");backdrop?.classList.remove("show");menuBtn?.setAttribute("aria-expanded","false");document.body.classList.remove("admin-drawer-open")};
menuBtn?.addEventListener("click",()=>{const opening=!drawer.classList.contains("open");drawer.classList.toggle("open",opening);backdrop.classList.toggle("show",opening);menuBtn.setAttribute("aria-expanded",opening?"true":"false");document.body.classList.toggle("admin-drawer-open",opening)});
$("#adminDrawerClose")?.addEventListener("click",closeDrawer);backdrop?.addEventListener("click",closeDrawer);
document.querySelectorAll("[data-admin-nav]").forEach(a=>a.addEventListener("click",async()=>{document.querySelectorAll("[data-admin-nav]").forEach(x=>x.classList.remove("active"));a.classList.add("active");const target=(a.getAttribute("href")||"").slice(1);closeDrawer();await admin();if(target)document.getElementById(target)?.scrollIntoView({behavior:"smooth",block:"start"})}));
$("#adminGrowthLink").onclick=async e=>{e.preventDefault();await showAdminGrowth()};$("#adminSegmentsLink").onclick=async e=>{e.preventDefault();await showAdminSegments()};$("#adminIncidentsLink").onclick=async e=>{e.preventDefault();await showAdminIncidents()};$("#adminKnowledgeLink").onclick=async e=>{e.preventDefault();await showAdminKnowledge()};$("#adminAiLink").onclick=async e=>{e.preventDefault();await showAdminAI()};$("#refresh").onclick=admin;$("#adminFinanceLink").onclick=async e=>{e.preventDefault();await showAdminFinance()};$("#adminChatLink").onclick=async e=>{e.preventDefault();await showAdminChatInbox()};$("#adminCouponsLink").onclick=async e=>{e.preventDefault();await showAdminCoupons()};$("#adminFeedbackLink").onclick=async e=>{e.preventDefault();await showAdminFeedback()};$("#adminAutomationLink").onclick=async e=>{e.preventDefault();await showAdminAutomationHub()};$("#adminSupportLink").onclick=async e=>{e.preventDefault();await showAdminSupport()};$("#planChangeRequestsLink").onclick=async e=>{e.preventDefault();await showAdminPlanChanges()};$("#supportStaffLink").onclick=async e=>{e.preventDefault();await showSupportAgents()};$("#stoppedAccountsLink").onclick=async e=>{e.preventDefault();await showStoppedAccounts()};$("#setupTelegram").onclick=async()=>{const m=$("#telegramSetupMsg");m.textContent="Connecting...";try{const d=await api("/api/admin/telegram/setup",{method:"POST",body:"{}"});m.className="success";m.textContent="Telegram webhook connected."}catch(err){m.className="error";m.textContent=serverMessage(err)}};$("#add").onclick=$("#addLink").onclick=()=>addOwner(plans);
$("#paymentSettingsForm").onsubmit=async e=>{e.preventDefault();const msg=$("#paymentSettingsMsg");msg.textContent="Saving...";try{await api("/api/admin/settings",{method:"PATCH",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});msg.className="success";msg.textContent="Payment details saved."}catch(err){msg.className="error";msg.textContent=serverMessage(err)}};
$("#sendEmailTest").onclick=async()=>{const msg=$("#paymentSettingsMsg");msg.className="muted small";msg.textContent="جاري إرسال رسالة تجريبية...";try{const r=await api("/api/admin/email-test",{method:"POST",body:"{}"});msg.className="success";msg.textContent="اتبعتت رسالة تجريبية من "+r.from+" إلى "+r.to+".";}catch(err){msg.className="error";msg.textContent=serverMessage(err)}};
$("#serviceStatusForm").onsubmit=async e=>{e.preventDefault();const msg=$("#serviceStatusMsg");try{await api("/api/admin/settings",{method:"PATCH",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});msg.className="success";msg.textContent="تم تحديث حالة المنصة."}catch(err){msg.className="error";msg.textContent=serverMessage(err)}};
$("#pricingForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),msg=$("#pricingMsg"),monthlyDiscount=Number(f.get("discount_monthly_percent")),yearlyDiscount=Number(f.get("discount_yearly_percent"));if(!Number.isInteger(monthlyDiscount)||monthlyDiscount<0||monthlyDiscount>100||!Number.isInteger(yearlyDiscount)||yearlyDiscount<0||yearlyDiscount>100){msg.className="error";msg.textContent="نسب الخصم لازم تكون أرقام صحيحة من 0 إلى 100.";return}const nextPlans=plans.map(p=>({code:p.code,name:f.get("name_"+p.code),monthly_price:Number(f.get("price_"+p.code)),one_time_price:Number(f.get("once_"+p.code)),description:f.get("description_"+p.code),is_active:p.code==="free"?true:f.get("active_"+p.code)==="on",products_limit:Number(f.get("products_limit_"+p.code)),monthly_orders_limit:Number(f.get("orders_limit_"+p.code))}));if(nextPlans.some(p=>!Number.isSafeInteger(p.products_limit)||p.products_limit< -1||!Number.isSafeInteger(p.monthly_orders_limit)||p.monthly_orders_limit< -1)){msg.className="error";msg.textContent="حدود المنتجات والطلبات لازم تكون أرقام صحيحة، أو -1 لعدد غير محدود.";return}if(nextPlans.some(p=>p.monthly_orders_limit>=0&&p.monthly_orders_limit<10)){msg.className="error";msg.textContent="أقل حد للطلبات الشهرية 10 طلبات، أو -1 لعدد غير محدود.";return}const lowered=nextPlans.filter(p=>{const current=plans.find(x=>x.code===p.code)||{};return p.monthly_orders_limit>=0&&(Number(current.monthly_orders_limit)<0||p.monthly_orders_limit<Number(current.monthly_orders_limit))});if(lowered.length){const impact=lowered.map(p=>{const u=planUsage.get(p.code)||{};return p.code+": "+Number(u.stores||0)+" stores on this plan, "+Number(u.orders_this_month||0)+" orders already placed this month → new limit "+p.monthly_orders_limit}).join("\n");if(!window.confirm("Lowering the monthly orders limit affects live stores:\n\n"+impact+"\n\nStores already over the new limit stop taking orders as soon as you save. Save anyway?")){msg.className="";msg.textContent="لم يتم الحفظ.";return}}if(nextPlans.some(p=>!Number.isSafeInteger(p.one_time_price)||p.one_time_price<0)){msg.className="error";msg.textContent="أسعار الدفع مرة واحدة لازم تكون أرقام صحيحة.";return}const payload={free_tier_cap:Number(f.get("free_tier_cap")),discounts:{discount_monthly_percent:monthlyDiscount,discount_yearly_percent:yearlyDiscount},plans:nextPlans,confirm_impact:lowered.length>0};msg.className="";msg.textContent="Saving...";try{await api("/api/admin/plans",{method:"PATCH",body:JSON.stringify(payload)});msg.className="success";msg.textContent="Saved successfully."}catch(e){msg.className="error";msg.textContent=serverMessage(e)}};
document.querySelectorAll("[data-apply-plan]").forEach(b=>b.onclick=async()=>{const row=b.closest("tr");const select=row?.querySelector("select[data-plan]");if(!select||select.dataset.plan!==b.dataset.applyPlan){alert("تعذر تحديد حساب المتجر. حدّث الصفحة وحاول مرة أخرى.");return}const chosen=select.value;if(!confirm("تأكيد تغيير باقة هذا المتجر إلى "+(select.options[select.selectedIndex]?.textContent||chosen)+"؟"))return;const original=b.textContent;b.disabled=true;b.classList.add("is-saving");b.textContent="⟳ جاري تغيير الباقة...";row.classList.remove("kh-plan-updated");try{const result=await api("/api/admin/"+encodeURIComponent(b.dataset.applyPlan),{method:"PATCH",body:JSON.stringify({plan:chosen})});if(!result.ok)throw new Error("لم يتم تأكيد حفظ الباقة");b.classList.remove("is-saving");b.classList.add("is-success");b.textContent="✓ تم تحديث الباقة والسعر";row.classList.add("kh-plan-updated");await new Promise(resolve=>setTimeout(resolve,850));await admin()}catch(e){b.classList.remove("is-saving");alert(e.message);b.disabled=false;b.textContent=original}});
document.querySelectorAll("[data-save-telegram]").forEach(b=>b.onclick=async()=>{const input=document.querySelector(`[data-store-telegram="${b.dataset.saveTelegram}"]`);if(!input)return;const chat=input.value.trim();if(chat&&!/^-?[0-9]{1,20}$/.test(chat)){alert("اكتب Telegram Chat ID صحيح.");return}const old=b.textContent;b.disabled=true;b.textContent="جاري الحفظ...";try{await api("/api/admin/"+encodeURIComponent(b.dataset.saveTelegram),{method:"PATCH",body:JSON.stringify({telegram_chat_id:chat})});b.textContent="✓ تم الحفظ";await new Promise(resolve=>setTimeout(resolve,650));await admin()}catch(e){alert(e.message);b.disabled=false;b.textContent=old}});
document.querySelectorAll("[data-recovery]").forEach(x=>x.onclick=async()=>{
 if(!confirm("إنشاء كود استعادة جديد لـ "+x.dataset.owner+" ("+x.dataset.email+")؟ أي كود سابق للحساب هيتوقف."))return;
 try{
  const result=await api("/api/admin/users/"+encodeURIComponent(x.dataset.recovery)+"/recovery",{method:"POST",body:"{}"});
  const modal=document.createElement("div");modal.className="modal-back";
  modal.innerHTML='<div class="modal"><div class="eyebrow">استعادة حساب متجر</div><h2>كود استعادة مؤقت</h2><p class="muted small">صاحب الحساب: '+esc(result.owner_name)+' · '+esc(result.email)+'</p><div class="recovery-code" dir="ltr">'+esc(result.code)+'</div><p class="notice">الكود صالح لمدة 15 دقيقة ويستخدم مرة واحدة. أرسله لصاحب الحساب بعد التأكد من هويته، ولا تشاركه مع أي شخص آخر.</p><div class="actions"><button class="btn" id="copyOwnerCode">نسخ الكود</button><button class="btn secondary" id="closeOwnerCode">إغلاق</button></div></div>';
  document.body.append(modal);$("#copyOwnerCode").onclick=()=>GenUI.copy(result.code);$("#closeOwnerCode").onclick=()=>modal.remove();
 }catch(e){alert(e.message)}
});
document.querySelectorAll("[data-save-price]").forEach(x=>x.onclick=async()=>{const input=document.querySelector(`[data-account-price="${x.dataset.savePrice}"]`);const price=Number(input?.value);if(!Number.isSafeInteger(price)||price<0||price>10000000){alert("أدخل سعرًا صحيحًا بالجنيه المصري.");return}try{await api("/api/admin/"+x.dataset.savePrice,{method:"PATCH",body:JSON.stringify({monthly_price_egp:price})});alert("تم حفظ السعر الشهري للحساب.");admin()}catch(e){alert(e.message)}});;
 document.querySelectorAll("[data-pause-store]").forEach(x=>x.onclick=async()=>{if(!confirm("إيقاف هذا الاشتراك مؤقتًا لمدة 7 أيام؟ سيُمدد تاريخ الانتهاء تلقائيًا بنفس مدة الإيقاف ثم يُعاد تفعيله."))return;try{await api("/api/admin/"+x.dataset.pauseStore,{method:"PATCH",body:JSON.stringify({pause_days:7})});admin()}catch(e){alert(e.message)}}); document.querySelectorAll("[data-remove]").forEach(x=>x.onclick=async()=>{if(!confirm("إزالة متجر "+x.dataset.store+"؟ الإزالة بقت أرشفة: المتجر هيقف عن البيع فورًا وصاحبه مش هيدخل، وكل المنتجات والطلبات بتفضل محفوظة وتقدر ترجعها من شاشة الحسابات الموقوفة."))return;x.disabled=true;try{await api("/api/admin/"+encodeURIComponent(x.dataset.remove)+"?confirm="+encodeURIComponent(x.dataset.slug),{method:"DELETE"});await admin()}catch(e){alert(e.message);x.disabled=false}});
document.querySelectorAll("[data-resume-store]").forEach(x=>x.onclick=async()=>{if(!confirm("استئناف المتجر الآن؟ هيوقف الإيقاف المؤقت، والاشتراك هيتزود بنفس مدة الإيقاف الفعلية، والمتجر هيرجع يبيع."))return;x.disabled=true;try{await api("/api/admin/"+x.dataset.resumeStore,{method:"PATCH",body:JSON.stringify({resume:true})});await admin()}catch(e){alert(e.message);x.disabled=false}});
 document.querySelectorAll("[data-toggle]").forEach(x=>x.onclick=async()=>{const next=x.dataset.state==="active"?"suspended":"active";if(next==="suspended"){if(!confirm("إيقاف متجر "+x.dataset.store+"؟ واجهة المتجر هتتوقف عن البيع فورًا."))return;const reason=prompt("سبب الإيقاف (هيظهر للتاجر في لوحة التحكم، اختياري):")??"";x.disabled=true;try{await api("/api/admin/"+x.dataset.toggle,{method:"PATCH",body:JSON.stringify({status:"suspended",reason})});await admin()}catch(e){alert(e.message);x.disabled=false}return}if(!confirm("إعادة تفعيل متجر "+x.dataset.store+"؟"))return;x.disabled=true;try{await api("/api/admin/"+x.dataset.toggle,{method:"PATCH",body:JSON.stringify({status:"active"})});await admin()}catch(e){alert(e.message);x.disabled=false}});

 document.querySelectorAll("[data-archive-account]").forEach(x=>x.onclick=async()=>{const owner=x.dataset.owner||"";const ask=getLanguage()==="en"?"Archive "+owner+"'s account? The owner loses access, the storefront stops selling immediately, and every product and order stays saved so you can restore it from Archived accounts.":"أرشفة حساب "+owner+"؟ صاحب الحساب هيتقفل، والمتجر هيقف البيع فورًا، والمنتجات والطلبات هتفضل محفوظة وترجع زي ما هي من شاشة الحسابات المؤرشفة.";if(!confirm(ask))return;x.disabled=true;try{await api("/api/admin/users/"+encodeURIComponent(x.dataset.archiveAccount),{method:"PATCH",body:JSON.stringify({action:"archive"})});await admin()}catch(e){alert(e.message);x.disabled=false}});
}
async function showStoppedAccounts(){
 const en=getLanguage()==="en";
 const overlay=document.createElement("div");overlay.className="modal-back";
 overlay.innerHTML='<section class="modal admin-support-modal" style="width:min(940px,100%)"><div class="modal-head"><div><div class="eyebrow">BAYNZO · STOPPED ACCOUNTS</div><h2>الحسابات الموقوفة</h2><p class="muted small">كل حساب مش شغال بشكل طبيعي في مكان واحد: مؤرشف، محظور، موقوف من الإدارة، أو موقوف مؤقتًا. كل صف بيقول حالته وامتى اتوقف ومين وقفه وليه، وزرار استرجاع بيرجّع الحساب والمتجر لحالتهم الطبيعية.</p></div><button type="button" class="icon-close" id="closeStoppedAccounts" aria-label="إغلاق">×</button></div><div class="content-head"><div><h3>قائمة الحسابات الموقوفة</h3><p class="muted small">الاسترجاع مش بيعيد كتابة أي بيانات من اللقطة، فمفيش أي صف بيتكرر أو بيتكتب فوقه بيانات أحدث.</p></div><button type="button" class="btn secondary small" id="refreshStoppedAccounts">تحديث القائمة</button></div><div id="stoppedAccountsSummary" class="muted small"></div><div id="stoppedAccountsList" aria-live="polite">جاري تحميل الحسابات الموقوفة...</div><div id="stoppedAccountDetails" aria-live="polite"></div></section>';
 document.body.append(overlay);
 const close=()=>overlay.remove();overlay.querySelector("#closeStoppedAccounts").onclick=close;overlay.addEventListener("click",e=>{if(e.target===overlay)close()});
 const list=overlay.querySelector("#stoppedAccountsList"),details=overlay.querySelector("#stoppedAccountDetails"),summary=overlay.querySelector("#stoppedAccountsSummary");
 const labels={archived:en?"Archived":"مؤرشف",banned:en?"Banned":"محظور",suspended:en?"Suspended":"موقوف",paused:en?"Paused":"موقوف مؤقتًا"};
 const dateText=value=>{if(!value)return "—";const text=String(value),d=new Date(text.includes("T")?text:text.replace(" ","T")+"Z");return Number.isNaN(d.getTime())?text:d.toLocaleDateString(en?"en-GB":"ar-EG",{year:"numeric",month:"2-digit",day:"2-digit"})};
 const reasonText=row=>{
  if(row.state==="archived")return en?"Account archived":"الحساب مؤرشف";
  if(row.state==="banned")return (row.ban_reason||"")||(en?"Account banned":"الحساب محظور");
  if(row.state==="paused")return en?"Temporary pause":"إيقاف مؤقت";
  return (row.suspension_reason||"")||(en?"Suspended by the platform":"إيقاف من إدارة المنصة");
 };
 const counts=row=>'<div class="grid2" style="margin-top:10px"><div class="stat"><small>منتجات</small><b>'+Number(row.products_count||0)+'</b></div><div class="stat"><small>طلبات</small><b>'+Number(row.orders_count||0)+'</b></div><div class="stat"><small>بنود الطلبات</small><b>'+Number(row.order_items_count||0)+'</b></div><div class="stat"><small>فواتير</small><b>'+Number(row.invoices_count||0)+'</b></div></div>';
 const load=async()=>{
  list.innerHTML='<p class="muted">'+(en?"Loading stopped accounts...":"جاري تحميل الحسابات الموقوفة...")+'</p>';details.innerHTML="";summary.textContent="";
  try{
   const data=await api("/api/admin/stopped-accounts"),rows=data.accounts||[],byState=data.counts||{};
   summary.textContent=(en?"Archived ":"مؤرشف ")+Number(byState.archived||0)+" · "+(en?"Banned ":"محظور ")+Number(byState.banned||0)+" · "+(en?"Suspended ":"موقوف ")+Number(byState.suspended||0)+" · "+(en?"Paused ":"موقوف مؤقتًا ")+Number(byState.paused||0);
   list.innerHTML=rows.map(a=>'<article class="card" style="margin:10px 0"><div class="content-head"><div><span class="pill '+(a.state==="paused"?"":"red")+'">'+labels[a.state]+'</span> <b>'+esc(a.store_name||"—")+'</b><p class="muted small" dir="ltr">'+esc(a.owner_email||"")+'</p><small class="muted">اتوقف في: '+esc(dateText(a.stopped_at))+' · بواسطة: '+esc(a.stopped_by||"—")+' · السبب: '+esc(reasonText(a))+'</small></div><div class="actions">'+(a.state==="archived"?'<button type="button" class="btn secondary small" data-stopped-details="'+esc(a.archive_id||"")+'">تفاصيل</button>':"")+'<button type="button" class="btn small" data-stopped-restore="'+esc(a.user_id)+'" data-owner="'+esc(a.owner_email||"")+'" data-state="'+esc(a.state)+'">استرجاع</button></div></div>'+(a.state==="archived"?counts(a):"")+'</article>').join("")||'<div class="empty">'+(en?"No stopped accounts right now.":"مفيش حسابات موقوفة حاليًا.")+'</div>';
   list.querySelectorAll("[data-stopped-details]").forEach(b=>b.onclick=async()=>{
    if(!b.dataset.stoppedDetails)return;
    b.disabled=true;
    try{
     const d=await api("/api/admin/archived-accounts/"+encodeURIComponent(b.dataset.stoppedDetails)),c=d.counts||{};
     details.innerHTML='<section class="card" style="margin-top:14px"><div class="content-head"><div><div class="eyebrow">SNAPSHOT DETAILS</div><h3>'+esc(d.store?.name||d.archive?.owner_name||"—")+'</h3><p class="muted small" dir="ltr">'+esc(d.owner?.email||d.archive?.owner_email||"")+'</p></div><span class="pill '+(d.still_archived?"red":"green")+'">'+(d.still_archived?(en?"Archived":"مؤرشف"):(en?"Restored":"مسترجع"))+'</span></div><p class="muted small">اتأرشف في: '+esc(dateText(d.archived_at))+' · بواسطة: '+esc(d.archived_by||"—")+'</p><p class="muted small">'+(en?"The snapshot keeps a copy of the account and store rows: products, orders, order items, support, invoices, notifications and feedback. Nothing was deleted.":"اللقطة محفوظة فيها نسخة من بيانات الحساب والمتجر: المنتجات والطلبات وبنود الطلبات والدعم والفواتير والإشعارات والتقييمات. مفيش أي حاجة اتحذفت.")+'</p><div class="grid2"><div class="stat"><small>منتجات</small><b>'+Number(c.products||0)+'</b></div><div class="stat"><small>طلبات</small><b>'+Number(c.orders||0)+'</b></div><div class="stat"><small>بنود الطلبات</small><b>'+Number(c.order_items||0)+'</b></div><div class="stat"><small>فواتير</small><b>'+Number(c.invoices||0)+'</b></div><div class="stat"><small>التذاكر</small><b>'+Number(c.support_tickets||0)+'</b></div><div class="stat"><small>إشعارات</small><b>'+Number(c.notifications||0)+'</b></div></div></section>';
    }catch(error){details.innerHTML='<p class="error" role="alert">'+esc(error.message)+'</p>'}
    finally{b.disabled=false}
   });
   list.querySelectorAll("[data-stopped-restore]").forEach(b=>b.onclick=async()=>{
    const state=b.dataset.state,label=labels[state]||state;
    if(!confirm(en?"Restore "+b.dataset.owner+" ("+label+")? The account returns to normal: the owner signs in again and the storefront sells again.":"استرجاع حساب "+b.dataset.owner+" ("+label+")؟ الحساب هيرجع طبيعي: صاحبه يدخل تاني والمتجر يرجع يبيع."))return;
    b.disabled=true;
    try{await api("/api/admin/users/"+encodeURIComponent(b.dataset.stoppedRestore),{method:"PATCH",body:JSON.stringify({action:"restore"})});await load();await admin().catch(()=>null)}
    catch(error){alert(error.message);b.disabled=false}
   });
  }catch(error){list.innerHTML='<p class="error" role="alert">'+esc(error.message)+'</p>'}
 };
 overlay.querySelector("#refreshStoppedAccounts").onclick=load;await load();
}
async function openRenewalModal(){
 const modal=document.createElement("div");modal.className="modal-back";
 modal.innerHTML='<div class="modal"><div class="modal-head"><div><div class="eyebrow">SUBSCRIPTION RENEWAL</div><h2>تجديد الاشتراك</h2></div><button class="icon-close" id="closeRenewal">×</button></div><div id="renewalInfo" class="notice">جاري تحميل بيانات الدفع...</div><form id="renewalForm"><div class="field"><label>الدفع</label><div class="notice" style="margin:0"><b>دفعة واحدة</b> · من غير اشتراك شهري أو سنوي. المبلغ المطلوب ظاهر تحت.</div><select name="billing_cycle" id="renewalCycle" hidden><option value="monthly" selected>دفعة واحدة</option></select></div><div class="field"><label>كود الخصم (اختياري)</label><div class="actions"><input id="renewalCouponInput" maxlength="32" placeholder="اكتب كود الخصم" style="flex:1;min-width:0"><button type="button" class="btn secondary" id="applyRenewalCoupon">تطبيق</button></div><small id="renewalCouponMsg" class="muted"></small><input type="hidden" name="coupon_code" id="renewalCouponHidden"></div><div class="field"><label>طريقة الدفع</label><select name="payment_method" required><option value="wallet">محفظة موبايل</option><option value="instapay">InstaPay</option><option value="telda">Telda</option></select></div><div class="field"><label>رقم العملية / مرجع التحويل</label><input name="transaction_reference" required minlength="4" maxlength="120" placeholder="أدخل مرجع التحويل بعد الدفع"></div><button class="btn full" type="submit">إرسال طلب التجديد للمراجعة</button><div id="renewalMsg"></div></form></div>';
 document.body.append(modal);modal.querySelector("#closeRenewal").onclick=()=>modal.remove();
 try{
  const data=await api("/api/renewals"),s=data.settings||{},latest=data.latest,cycle=modal.querySelector("#renewalCycle"),info=modal.querySelector("#renewalInfo"),couponMsg=modal.querySelector("#renewalCouponMsg"),couponInput=modal.querySelector("#renewalCouponInput"),couponHidden=modal.querySelector("#renewalCouponHidden");
  let appliedCoupon=null;
  const methodSelect=modal.querySelector('[name="payment_method"]'),methods=[['wallet','محفظة موبايل','payment_wallet_enabled','payment_wallet_number'],['instapay','InstaPay','payment_instapay_enabled','payment_instapay_username'],['telda','Telda','payment_telda_enabled','payment_telda_username']].filter(x=>s[x[2]]!=="0"&&s[x[3]]);
  methodSelect.innerHTML=methods.map(x=>'<option value="'+x[0]+'">'+x[1]+'</option>').join("");
  if(!methods.length){methodSelect.disabled=true;modal.querySelector("#renewalForm button[type=submit]").disabled=true}
  const updateAmount=()=>{
   const annual=cycle.value==="yearly",base=annual?Number(data.monthly_price_egp??data.amount_egp)*12:Number(data.monthly_price_egp??data.amount_egp),pct=Number(annual?data.yearly_discount_percent:data.monthly_discount_percent)||0;
   const amount=appliedCoupon&&appliedCoupon.cycle===cycle.value?Number(appliedCoupon.amount):Number(annual?data.yearly_amount_egp:data.monthly_amount_egp??data.amount_egp);
   info.innerHTML='<b>المبلغ المطلوب: <span style="color:#35c98a">'+money(amount)+' جنيه</span></b>'+(pct>0?'<p><del style="color:#ff666f">'+money(base)+' جنيه</del> · خصم الاشتراك '+pct+'%</p>':'')+(appliedCoupon&&appliedCoupon.cycle===cycle.value?'<p class="success">تم تطبيق '+esc(appliedCoupon.code)+' · خصم إضافي '+appliedCoupon.percent+'%</p>':'')+'<p>دفعة واحدة، من غير تجديد تلقائي.</p>'+methods.map(x=>'<p>'+x[1]+': <b>'+bdi(s[x[3]]||"غير متاحة")+'</b></p>').join("")+(latest?'<p>آخر طلب: '+esc(latest.status)+' · '+esc(latest.transaction_reference)+'</p>':'')+'<small>حوّل المبلغ أولًا، ثم أرسل رقم العملية. لن يتجدد الاشتراك إلا بعد مراجعة الإدارة.</small>';
  };
  cycle.onchange=()=>{if(appliedCoupon&&appliedCoupon.cycle!==cycle.value){appliedCoupon=null;couponHidden.value="";couponMsg.textContent="تمت إزالة الكوبون لتغيير مدة الاشتراك."}updateAmount()};
  couponInput.oninput=()=>{if(appliedCoupon){appliedCoupon=null;couponHidden.value="";couponMsg.textContent="اضغط تطبيق مرة أخرى للتحقق من الكود الجديد.";updateAmount()}};
  modal.querySelector("#applyRenewalCoupon").onclick=async()=>{
   const code=couponInput.value.trim();if(!code){couponMsg.className="error";couponMsg.textContent="اكتب كود الخصم أولًا.";return}
   const button=modal.querySelector("#applyRenewalCoupon");button.disabled=true;couponMsg.className="muted";couponMsg.textContent="جاري التحقق من الكوبون...";
   try{const result=await api("/api/coupon",{method:"POST",body:JSON.stringify({kind:"renewal",code,billing_cycle:cycle.value})});appliedCoupon={code:result.code,percent:Number(result.discount_percent),amount:Number(result.amount_egp),cycle:cycle.value};couponHidden.value=result.code;couponMsg.className="success";couponMsg.textContent="تم تطبيق الكوبون.";updateAmount()}
   catch(err){appliedCoupon=null;couponHidden.value="";couponMsg.className="error";couponMsg.textContent=serverMessage(err);updateAmount()}
   finally{button.disabled=false}
  };
  updateAmount();if(latest?.status==="pending")modal.querySelector("#renewalForm").hidden=true;
 }catch(e){modal.querySelector("#renewalInfo").textContent=serverMessage(e);modal.querySelector("#renewalForm").hidden=true}
 modal.querySelector("#renewalForm").onsubmit=async e=>{e.preventDefault();const msg=modal.querySelector("#renewalMsg");msg.textContent="جاري إرسال الطلب...";try{await api("/api/renewals",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});msg.className="success";msg.textContent="تم إرسال الطلب إلى الإدارة. ستظهر نتيجة المراجعة هنا.";e.target.hidden=true}catch(err){msg.className="error";msg.textContent=serverMessage(err)}};
}

async function showAdminFinance(){
 const panel=document.querySelector(".admin-console .content");
 if(!panel)return;
 panel.innerHTML='<div class="content-head"><div><div class="eyebrow">PLATFORM ANALYTICS</div><h2>التحليل المالي</h2><p class="muted small">الإيرادات المحصلة فعليًا والمصروفات وصافي الربح واتجاهه.</p></div><button class="btn secondary" id="financeRefresh">تحديث</button></div><div id="financeView">جاري تحميل التحليل...</div>';
 const load=async()=>{
  let d;
  try{d=await api("/api/admin/finance")}catch(error){const view=document.querySelector("#financeView");if(view)view.innerHTML='<p class="error">'+esc(error.message)+'</p>';return}
  const summary=d.summary||{};
  const money=value=>new Intl.NumberFormat(getLanguage()==="ar"?"ar-EG":"en-GB",{style:"currency",currency:"EGP",maximumFractionDigits:0}).format(Number(value||0));
  const trend=value=>value===null||value===undefined?"لا تتوفر بيانات":(Number(value)>=0?"↑ ":"↓ ")+Math.abs(Number(value)).toFixed(1)+"%";
  const cards=[["الإيرادات",summary.revenue,summary.revenue_change_pct],["المصروفات",summary.expenses,summary.expense_change_pct],["صافي الربح",summary.profit,summary.profit_change_pct],["هامش الربح",summary.profit_margin_pct,null]];
  const cardHtml=cards.map((item,index)=>'<div class="stat"><small>'+item[0]+'</small><b>'+(index===3?(item[1]===null?"—":Number(item[1]).toFixed(1)+"%"):money(item[1]))+'</b><span class="muted small">'+(index===3?"من إجمالي الإيرادات":trend(item[2])+" مقارنة بالشهر السابق")+'</span></div>').join("");
  const monthHtml=(d.monthly||[]).map(item=>{
   const revenue=Number(item.revenue||0),expenses=Number(item.expenses||0),maximum=Math.max(revenue,expenses,1);
   return '<div class="finance-month"><b>'+esc(item.month)+'</b><div><small>إيرادات '+money(revenue)+'</small><i style="width:'+Math.round(revenue/maximum*100)+'%"></i></div><div><small>مصروفات '+money(expenses)+'</small><i class="expense-bar" style="width:'+Math.round(expenses/maximum*100)+'%"></i></div><strong class="'+(Number(item.profit)>=0?"positive":"negative")+'">صافي '+money(item.profit)+'</strong></div>';
  }).join("");
  const rows=(d.entries||[]).map(item=>'<tr><td>'+esc(item.description||"")+'</td><td>'+esc(item.category||item.source_type||"")+'</td><td>'+esc(item.created_at||"")+'</td><td class="'+(item.source_type==="expense"?"negative":"positive")+'">'+(item.source_type==="expense"?"−":"+")+money(item.amount_egp)+'</td></tr>').join("");
  const view=document.querySelector("#financeView");
  view.innerHTML='<div class="grid2">'+cardHtml+'</div><section class="card" style="margin-top:18px"><div class="content-head"><h3>الأداء الشهري</h3><button class="btn secondary small" id="addExpense">+ تسجيل مصروف</button></div><div class="finance-bars">'+(monthHtml||'<p class="muted">لا توجد بيانات مالية بعد.</p>')+'</div></section><section class="card" style="margin-top:18px"><h3>سجل الحركات المالية</h3><div class="table-wrap"><table class="table"><thead><tr><th>البيان</th><th>التصنيف</th><th>التاريخ</th><th>القيمة</th></tr></thead><tbody>'+rows+'</tbody></table></div></section>';
  document.querySelector("#addExpense").onclick=async()=>{
   const amount=prompt("قيمة المصروف بالجنيه");if(amount===null)return;
   const description=prompt("وصف المصروف");if(!description)return;
   const category=prompt("التصنيف: تشغيل / استضافة وخدمات / تسويق وإعلانات / عمولات ورسوم / أخرى","تشغيل")||"تشغيل";
   try{await api("/api/admin/finance",{method:"POST",body:JSON.stringify({amount_egp:Number(amount),description,category})});await load()}catch(error){alert(error.message)}
  };
 };
 document.querySelector("#financeRefresh").onclick=load;
 await load();
}
async function showAdminFeedback(){
 const panel=document.querySelector(".admin-console .content");if(!panel)return;
 panel.innerHTML='<div class="content-head"><div><div class="eyebrow">CUSTOMER EXPERIENCE</div><h2>تقييمات العملاء</h2><p class="muted small">تابع آراء أصحاب المتاجر وملاحظاتهم لتحسين المنصة.</p></div><button class="btn secondary" id="feedbackRefresh">تحديث</button></div><div id="feedbackSummary" class="grid2"></div><div id="feedbackList" class="support-ticket-list">جاري تحميل التقييمات...</div>';
 const load=async()=>{try{const d=await api("/api/admin/feedback"),s=d.summary||{},items=d.feedback||[];document.querySelector("#feedbackSummary").innerHTML='<div class="stat"><small>عدد التقييمات</small><b>'+Number(s.total||0)+'</b></div><div class="stat"><small>متوسط التقييم</small><b>'+(s.average_rating??"—")+' / 5</b></div>';document.querySelector("#feedbackList").innerHTML=items.map(x=>'<article class="card"><div class="content-head"><div><b>'+esc(x.store_name)+'</b><p class="muted small">'+esc(x.owner_name)+' · '+esc(x.owner_email)+'</p></div><span class="pill">'+Number(x.rating)+' / 5 ★</span></div><p data-verbatim>'+esc(x.message||"بدون ملاحظات مكتوبة")+'</p><small class="muted">'+esc(x.created_at||"")+'</small></article>').join("")||'<div class="empty">لا توجد تقييمات حتى الآن.</div>'}catch(e){document.querySelector("#feedbackList").textContent=serverMessage(e)}};
 document.querySelector("#feedbackRefresh").onclick=load;await load();
}
async function showAdminSegments(){
 const panel=document.querySelector(".admin-console .content");if(!panel)return;
 panel.innerHTML='<div class="content-head"><div><div class="eyebrow">CUSTOMER SEGMENTATION</div><h2>شرائح العملاء والإجراءات الجماعية</h2><p class="muted small">قسّم المتاجر حسب حالتها ونشاطها، وأرسل إعلانًا داخل لوحة العميل للشريحة المختارة.</p></div><button class="btn secondary" id="segmentsRefresh">تحديث</button></div><div id="segmentCards" class="grid2">جاري تحميل الشرائح...</div><section class="card" style="margin-top:18px"><h3>إرسال إعلان جماعي داخل المنصة</h3><form id="segmentBroadcast"><div class="field"><label>الشريحة المستهدفة</label><select name="segment" id="segmentSelect"><option value="all_active">المتاجر النشطة</option><option value="suspended">المتاجر الموقوفة</option><option value="new_30d">المتاجر الجديدة آخر 30 يومًا</option><option value="inactive_30d">متاجر بلا طلبات آخر 30 يومًا</option><option value="support_open">متاجر لديها تذاكر دعم مفتوحة</option></select></div><div class="field"><label>عنوان الإعلان</label><input name="title" maxlength="100" required></div><div class="field"><label>نص الإعلان</label><textarea name="message" maxlength="1000" rows="4" required></textarea></div><p id="segmentTargetCount" class="muted small"></p><button class="btn" type="submit">إرسال للشريحة</button><span id="segmentSendMsg" class="muted small"></span></form></section><section class="card" style="margin-top:18px"><h3>المتاجر ضمن الشريحة</h3><div id="segmentStores">جاري التحميل...</div></section>';
 const cards=panel.querySelector("#segmentCards"),select=panel.querySelector("#segmentSelect"),stores=panel.querySelector("#segmentStores"),count=panel.querySelector("#segmentTargetCount"),form=panel.querySelector("#segmentBroadcast"),msg=panel.querySelector("#segmentSendMsg");
 let segments={};
 const load=async()=>{try{const d=await api("/api/admin/segments?segment="+encodeURIComponent(select.value));segments=d.segments||{};cards.innerHTML=Object.entries(segments).map(([key,x])=>'<button type="button" class="stat" data-segment="'+key+'" style="text-align:right;cursor:pointer"><small>'+esc(x.label)+'</small><b>'+Number(x.count||0).toLocaleString("en-US")+'</b></button>').join("");const rows=d.stores||[];count.textContent="عدد المتاجر المستهدفة: "+Number(segments[select.value]?.count||0);stores.innerHTML=rows.map(x=>'<div class="plan-request-row"><div><b>'+esc(x.store_name)+'</b><small>'+esc(x.owner_email)+' · '+esc(x.plan)+' · '+esc(x.status)+'</small></div></div>').join("")||'<div class="empty">لا توجد متاجر في هذه الشريحة.</div>';cards.querySelectorAll("[data-segment]").forEach(b=>b.onclick=()=>{select.value=b.dataset.segment;load()})}catch(e){cards.innerHTML='<p class="error">'+esc(e.message)+'</p>';stores.textContent="تعذر تحميل المتاجر."}};
 select.onchange=load;panel.querySelector("#segmentsRefresh").onclick=load;form.onsubmit=async e=>{e.preventDefault();const b=form.querySelector("button[type=submit]");b.disabled=true;msg.textContent="جاري الإرسال...";try{const result=await api("/api/admin/segments",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(form)))});msg.textContent="تم إرسال الإعلان إلى "+result.sent+" متجر.";form.reset();await load()}catch(err){msg.textContent=serverMessage(err)}finally{b.disabled=false}};await load();
}
async function showAdminGrowth(){
 const panel=document.querySelector(".admin-console .content");if(!panel)return;
 panel.innerHTML='<div class="content-head"><div><div class="eyebrow">GROWTH CENTER</div><h2>تحليلات الزيارات والتحويل</h2><p class="muted small">تابع رحلة الزائر من أول دخول للموقع حتى إنشاء الحساب، واعرف مصدر الزيارات ونقطة التسرب.</p></div><div class="actions"><select id="acquisitionRange" aria-label="الفترة"><option value="7">آخر 7 أيام</option><option value="30" selected>آخر 30 يومًا</option><option value="90">آخر 90 يومًا</option></select><button class="btn secondary" id="growthRefresh">تحديث المؤشرات</button></div></div><div id="acquisitionStats" class="grid2"><div class="card">جاري تحميل بيانات التحويل...</div></div><section class="card" style="margin-top:18px"><h3>مسار التحويل</h3><div id="acquisitionFunnel" class="support-ticket-list">جاري التحميل...</div></section><section class="card" style="margin-top:18px"><h3>مصادر الزيارات</h3><div id="acquisitionSources" class="table-wrap">جاري التحميل...</div></section><section class="card" style="margin-top:18px"><h3>الصفحات الأكثر زيارة</h3><div id="acquisitionPages" class="table-wrap">جاري التحميل...</div></section><section class="card" style="margin-top:18px"><h3>روابط الحملات التسويقية</h3><p class="muted small">هذه إحصاءات الروابط التسويقية الخاصة بالمتاجر، منفصلة عن مسار اكتساب عملاء BAYNZO نفسه.</p><div id="growthLinks" class="table-wrap">جاري التحميل...</div></section><p id="acquisitionPrivacy" class="muted small">التتبع اختياري وبعد الموافقة فقط، ويستخدم معرّف جلسة عشوائيًا. لا يخزن أسماء أو بريدًا إلكترونيًا أو كلمات مرور أو عناوين IP.</p>';
 const load=async()=>{
  const stats=panel.querySelector("#acquisitionStats"),funnel=panel.querySelector("#acquisitionFunnel"),sources=panel.querySelector("#acquisitionSources"),pages=panel.querySelector("#acquisitionPages"),links=panel.querySelector("#growthLinks");
  try{
   const days=panel.querySelector("#acquisitionRange").value;
   const [a,g]=await Promise.all([api("/api/admin/acquisition?days="+days),api("/api/admin/growth")]);
   const f=a.funnel||{},cards=[["زوار الموقع",f.visitors],["فتحوا التسجيل",f.signup_page_views],["بدأوا التسجيل",f.signup_clicks],["حسابات أُنشئت",f.accounts_created],["أكدوا البريد",f.email_verified],["فتحوا لوحة التحكم",f.dashboard_first_views],["أضافوا أول منتج",f.first_products]];
   stats.innerHTML=cards.map(([label,value])=>'<div class="stat"><small>'+label+'</small><b>'+Number(value||0).toLocaleString("en-US")+'</b></div>').join("");
   const rateLabel=value=>value===null||value===undefined?"لا بيانات":Number(value).toFixed(1)+"%";
   const stages=[["زيارة الموقع",f.visitors,f.visitors? "100%":"لا بيانات"],["فتح صفحة التسجيل",f.signup_page_views,rateLabel(f.visit_to_signup_view)],["بدء التسجيل",f.signup_clicks,rateLabel(f.view_to_click)],["إنشاء الحساب",f.accounts_created,rateLabel(f.click_to_signup)],["تأكيد البريد",f.email_verified,rateLabel(f.created_to_verified)],["أول دخول للوحة",f.dashboard_first_views,rateLabel(f.verified_to_dashboard)],["إضافة أول منتج",f.first_products,rateLabel(f.dashboard_to_first_product)]];
   const max=Math.max(1,Number(f.visitors||0));
   funnel.innerHTML=stages.map(([label,value,rate])=>'<article class="plan-request-row"><div style="flex:1"><b>'+label+'</b><div class="muted small">'+Number(value||0).toLocaleString("en-US")+' جلسة موافقة</div><div style="height:8px;background:rgba(255,255,255,.08);border-radius:9px;overflow:hidden;margin-top:8px"><i style="display:block;height:100%;width:'+Math.max(0,Math.min(100,Number(value||0)/max*100))+'%;background:linear-gradient(90deg,#98754b,#e5c58b);border-radius:9px"></i></div></div><strong>'+rate+'</strong></article>').join("");
   const sourceRows=a.sources||[];sources.innerHTML=sourceRows.length?'<table class="table"><thead><tr><th>المصدر</th><th>الوسيط</th><th>الزيارات</th><th>حسابات أُنشئت</th><th>بريد مؤكد</th></tr></thead><tbody>'+sourceRows.map(x=>'<tr><td>'+esc(x.source||"غير معروف")+'</td><td>'+esc(x.medium||"—")+'</td><td>'+Number(x.visitors||0)+'</td><td>'+Number(x.signups||0)+'</td><td>'+Number(x.verified||0)+'</td></tr>').join("")+'</tbody></table>':'<div class="empty">لا توجد بيانات مصادر بعد.</div>';
   const pageRows=a.pages||[];pages.innerHTML=pageRows.length?'<table class="table"><thead><tr><th>الصفحة</th><th>الزوار</th></tr></thead><tbody>'+pageRows.map(x=>'<tr><td dir="ltr">'+esc(x.page_path)+'</td><td>'+Number(x.visitors||0)+'</td></tr>').join("")+'</tbody></table>':'<div class="empty">لا توجد صفحات مسجلة بعد.</div>';
   const old=g.links||[];links.innerHTML=old.length?'<table class="table"><thead><tr><th>اسم الرابط</th><th>المصدر</th><th>الزيارات</th><th>التسجيلات</th><th>الطلبات</th></tr></thead><tbody>'+old.map(x=>'<tr><td>'+esc(x.title)+'</td><td>'+esc(x.source||"—")+'</td><td>'+Number(x.visits||0)+'</td><td>'+Number(x.signups||0)+'</td><td>'+Number(x.orders||0)+'</td></tr>').join("")+'</tbody></table>':'<div class="empty">لا توجد روابط حملات مرتبطة بأحداث حتى الآن.</div>';
  }catch(e){stats.innerHTML='<p class="error">'+esc(e.message)+'</p>';funnel.textContent="تعذر تحميل مسار التحويل.";sources.textContent="تعذر تحميل المصادر.";pages.textContent="تعذر تحميل الصفحات."}
 };
 panel.querySelector("#growthRefresh").onclick=load;panel.querySelector("#acquisitionRange").onchange=load;await load();
}
async function showAdminIncidents(){
 const panel=document.querySelector(".admin-console .content");if(!panel)return;
 panel.innerHTML='<div class="content-head"><div><div class="eyebrow">SERVICE HEALTH</div><h2>حالة الخدمة والحوادث</h2><p class="muted small">سجل الحوادث الفعلية، حدّد مستوى التأثير، وانشر تحديثات تظهر للعملاء.</p></div><button class="btn secondary" id="incidentRefresh">تحديث</button></div><form id="incidentForm" class="card"><h3>تسجيل حادث جديد</h3><div class="field"><label>عنوان الحادث</label><input name="title" required minlength="4" maxlength="120"></div><div class="field"><label>التأثير</label><select name="impact"><option value="minor">محدود</option><option value="major">كبير</option><option value="critical">حرج</option></select></div><div class="field"><label>الحالة</label><select name="status"><option value="investigating">قيد التحقيق</option><option value="identified">تم تحديد السبب</option><option value="monitoring">تحت المراقبة</option><option value="resolved">تم الحل</option></select></div><div class="field"><label>رسالة تظهر للعملاء</label><textarea name="message" rows="3" maxlength="1000"></textarea></div><button class="btn">نشر الحادث</button><span id="incidentMsg" class="muted small"></span></form><div id="incidentList" style="margin-top:16px">جاري تحميل الحوادث...</div>';
 const load=async()=>{const d=await api("/api/admin/incidents"),box=panel.querySelector("#incidentList"),rows=d.incidents||[];box.innerHTML=rows.map(x=>'<article class="card" style="margin:10px 0"><div class="content-head"><div><b data-verbatim>'+esc(x.title)+'</b><p class="muted small">'+esc(x.started_at)+' · '+esc(x.impact)+'</p></div><span class="pill">'+esc(x.status)+'</span></div><p data-verbatim>'+esc(x.message||"لا توجد رسالة إضافية")+'</p><div class="actions"><select data-incident-status="'+esc(x.id)+'"><option value="investigating" '+(x.status==="investigating"?"selected":"")+'>قيد التحقيق</option><option value="identified" '+(x.status==="identified"?"selected":"")+'>تم تحديد السبب</option><option value="monitoring" '+(x.status==="monitoring"?"selected":"")+'>تحت المراقبة</option><option value="resolved" '+(x.status==="resolved"?"selected":"")+'>تم الحل</option></select><select data-incident-impact="'+esc(x.id)+'"><option value="minor" '+(x.impact==="minor"?"selected":"")+'>محدود</option><option value="major" '+(x.impact==="major"?"selected":"")+'>كبير</option><option value="critical" '+(x.impact==="critical"?"selected":"")+'>حرج</option></select><button class="btn secondary small" data-incident-save="'+esc(x.id)+'">حفظ التغيير</button></div></article>').join("")||'<div class="empty">لا توجد حوادث مسجلة حاليًا.</div>';for(const b of box.querySelectorAll("[data-incident-save]"))b.onclick=async()=>{const id=b.dataset.incidentSave,status=box.querySelector('[data-incident-status="'+id+'"]').value,impact=box.querySelector('[data-incident-impact="'+id+'"]').value;try{await api("/api/admin/incidents/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify({status,impact})});await load()}catch(e){alert(e.message)}}};
 panel.querySelector("#incidentRefresh").onclick=()=>load().catch(e=>alert(e.message));panel.querySelector("#incidentForm").onsubmit=async e=>{e.preventDefault();const msg=panel.querySelector("#incidentMsg"),b=e.target.querySelector("button");b.disabled=true;try{await api("/api/admin/incidents",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});e.target.reset();msg.className="success";msg.textContent="تم نشر الحادث وتحديث حالة الخدمة.";await load()}catch(err){msg.className="error";msg.textContent=serverMessage(err)}finally{b.disabled=false}};load().catch(e=>panel.querySelector("#incidentList").textContent=serverMessage(e));
}
async function showAdminKnowledge(){
 const panel=document.querySelector(".admin-console .content");if(!panel)return;
 panel.innerHTML='<div class="content-head"><div><div class="eyebrow">AI KNOWLEDGE BASE</div><h2>قاعدة معرفة المساعد</h2><p class="muted small">أضف إجابات موثوقة. المساعد يبحث في المقالات المنشورة قبل تحويل السؤال لخدمة العملاء.</p></div><button class="btn secondary" id="knowledgeRefresh">تحديث</button></div><form id="knowledgeForm" class="card"><h3>إضافة مقال أو إجابة</h3><div class="field"><label>العنوان</label><input name="title" required minlength="4" maxlength="160"></div><div class="field"><label>التصنيف</label><input name="category" maxlength="60" placeholder="الاشتراكات، المنتجات، الدفع..."></div><div class="field"><label>الإجابة أو المحتوى</label><textarea name="content" required minlength="20" maxlength="6000" rows="6"></textarea></div><label class="checkline"><input type="checkbox" name="is_published" value="true"> نشر المقال وإتاحته للمساعد</label><button class="btn">حفظ المقال</button><span id="knowledgeMsg" class="muted small"></span></form><div id="knowledgeList" style="margin-top:16px">جاري تحميل المقالات...</div>';
 const load=async()=>{const d=await api("/api/admin/knowledge"),box=panel.querySelector("#knowledgeList"),rows=d.articles||[];box.innerHTML=rows.map(x=>'<article class="card" style="margin:10px 0"><div class="content-head"><div><b data-verbatim>'+esc(x.title)+'</b><p class="muted small">'+esc(x.category)+' · '+esc(x.updated_at)+'</p></div><span class="pill">'+(x.is_published?"منشور":"مسودة")+'</span></div><p>'+esc(x.content.slice(0,400))+(x.content.length>400?"…":"")+'</p><button class="btn secondary small" data-knowledge-toggle="'+esc(x.id)+'" data-published="'+(x.is_published?0:1)+'">'+(x.is_published?"إلغاء النشر":"نشر للمساعد")+'</button></article>').join("")||'<div class="empty">قاعدة المعرفة فارغة. أضف أول إجابة موثوقة.</div>';for(const b of box.querySelectorAll("[data-knowledge-toggle]"))b.onclick=async()=>{try{await api("/api/admin/knowledge",{method:"PATCH",body:JSON.stringify({id:b.dataset.knowledgeToggle,is_published:b.dataset.published==="1"})});await load()}catch(e){alert(e.message)}}};
 panel.querySelector("#knowledgeRefresh").onclick=()=>load().catch(e=>alert(e.message));panel.querySelector("#knowledgeForm").onsubmit=async e=>{e.preventDefault();const msg=panel.querySelector("#knowledgeMsg"),b=e.target.querySelector("button"),d=Object.fromEntries(new FormData(e.target));d.is_published=e.target.elements.is_published.checked;b.disabled=true;try{await api("/api/admin/knowledge",{method:"POST",body:JSON.stringify(d)});e.target.reset();msg.className="success";msg.textContent="تم حفظ المقال.";await load()}catch(err){msg.className="error";msg.textContent=serverMessage(err)}finally{b.disabled=false}};load().catch(e=>panel.querySelector("#knowledgeList").textContent=serverMessage(e));
}
async function showAdminAutomationHub(){
 const panel=document.querySelector(".admin-console .content");if(!panel)return;
 panel.innerHTML='<div class="content-head"><div><div class="eyebrow">CUSTOMER SUCCESS · AUTOMATION</div><h2>الذكاء والأتمتة</h2><p class="muted small">متابعة صحة العملاء والإيرادات ومواعيد انتهاء الاشتراكات، مع تشغيل قواعد الإشعارات تلقائيًا.</p></div><div class="actions"><button class="btn secondary" id="dailyReportOpen">تقرير آخر 24 ساعة</button><button class="btn secondary" id="automationRefresh">تحديث البيانات</button></div></div><div id="automationSummary" class="grid2"><div class="card">جاري تحميل المؤشرات...</div></div><section id="dailyReportPanel" class="card" style="margin-top:18px" hidden><h3>تقرير التشغيل اليومي</h3><div id="dailyReportContent"></div></section><section class="card" style="margin-top:18px"><div class="content-head"><div><h3>قواعد التشغيل التلقائي</h3><p class="muted small">فعّل أو أوقف كل قاعدة. الإجراءات المفعّلة تعمل عند وقوع الحدث المرتبط بها.</p></div><button class="btn" id="saveAutomationRules">حفظ القواعد</button></div><div id="automationRules" class="support-ticket-list"></div><p id="automationRulesMsg" class="muted small"></p></section><section class="card" style="margin-top:18px"><div class="content-head"><div><h3>مؤشر صحة العملاء</h3><p class="muted small">تقييم آلي من 100 اعتمادًا على نشاط المتجر والاشتراك والطلبات وطلبات الدعم. التقييم مؤشر إرشادي وليس حكمًا نهائيًا.</p></div></div><div class="table-wrap"><table class="table"><thead><tr><th>المتجر</th><th>الباقة</th><th>الصحة</th><th>مخاطر فقد العميل</th><th>آخر طلب</th><th>الاشتراك</th><th>تذاكر مفتوحة</th></tr></thead><tbody id="healthCustomerRows"><tr><td colspan="7">جاري التحميل...</td></tr></tbody></table></div></section><section class="card" style="margin-top:18px"><div class="content-head"><div><h3>مراقبة وقت استجابة الدعم</h3><p class="muted small">الأهداف: عاجل 30 دقيقة، مرتفع ساعتان، عادي 8 ساعات. تجاوز الهدف يظهر تلقائيًا هنا.</p></div></div><div id="slaTicketList">جاري تحميل التذاكر...</div></section><section class="card" style="margin-top:18px"><h3>توقع الإيرادات والاشتراكات</h3><div id="revenueForecast"></div></section><section class="card" style="margin-top:18px"><h3>سجل الأتمتة</h3><div id="automationEventLog" class="support-ticket-list">جاري تحميل السجل...</div></section>';
 const moneyValue=n=>new Intl.NumberFormat(getLanguage()==="ar"?"ar-EG":"en-GB",{style:"currency",currency:"EGP",maximumFractionDigits:0}).format(Number(n||0));
 const load=async()=>{
  const summary=document.querySelector("#automationSummary");summary.innerHTML='<div class="card">جاري تحديث المؤشرات...</div>';
  try{
   const [d,r]=await Promise.all([api("/api/admin/insights"),api("/api/admin/automation-rules")]);
   const x=d.summary||{},customers=d.customers||[],tickets=d.sla_tickets||[],rules=r.rules||[],events=r.events||[];
   summary.innerHTML=[["العملاء النشطون",x.active||0],["عملاء عاليي المخاطر",x.high_risk||0],["تجاوزات SLA",x.sla_breached||0],["إيرادات الطلبات آخر 30 يوم",moneyValue(x.orders_revenue_30d)]].map(v=>'<div class="stat"><small>'+v[0]+'</small><b>'+v[1]+'</b></div>').join("");
   document.querySelector("#automationRules").innerHTML=rules.map(v=>'<label class="card checkline" style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin:8px 0"><span>'+esc(v.label)+'</span><input type="checkbox" data-automation-rule="'+esc(v.key)+'" '+(v.enabled?'checked':'')+'></label>').join("");
   document.querySelector("#healthCustomerRows").innerHTML=customers.map(c=>'<tr><td><b>'+esc(c.store_name)+'</b><div class="muted small">'+esc(c.owner_name)+' · '+esc(c.owner_email)+'</div></td><td>'+esc(c.plan)+'</td><td><b>'+Number(c.health_score)+'/100</b></td><td><span class="pill '+(c.churn_risk==="high"?"red":c.churn_risk==="medium"?"trial-pill":"green")+'">'+({high:"مرتفع",medium:"متوسط",low:"منخفض"}[c.churn_risk]||c.churn_risk)+'</span></td><td>'+esc(c.last_order_at||"لا يوجد")+'</td><td>'+Number(c.days_to_expiry)+' يوم</td><td>'+Number(c.open_tickets||0)+'</td></tr>').join("")||'<tr><td colspan="7">لا يوجد عملاء حتى الآن.</td></tr>';
   document.querySelector("#slaTicketList").innerHTML=tickets.map(t=>'<article class="card" style="margin:8px 0"><div class="content-head"><div><b>'+esc(t.subject)+'</b><p class="muted small">'+esc(t.store_name)+' · '+esc(t.owner_email)+'</p></div><span class="pill '+(t.sla_breached?"red":"green")+'">'+(t.sla_breached?"تجاوز وقت الرد":"داخل الوقت المستهدف")+'</span></div><small class="muted">الأولوية: '+esc(t.priority)+' · الوقت: '+Number(t.response_minutes)+' دقيقة / '+Number(t.sla_minutes)+' دقيقة</small></article>').join("")||'<p class="muted">لا توجد تذاكر مفتوحة.</p>';
   document.querySelector("#revenueForecast").innerHTML='<div class="grid2"><div class="stat"><small>الإيراد الشهري المتكرر التقديري</small><b>'+moneyValue(x.estimated_mrr)+'</b></div></div><p class="muted small">التوقع مبني على الاشتراكات النشطة والأسعار الحالية، ولا يضمن التحصيل الفعلي؛ لأن التجديدات تخضع للدفع والتحقق.</p>';
   document.querySelector("#automationEventLog").innerHTML=events.map(e=>'<article class="card" style="margin:8px 0"><div class="content-head"><b>'+esc(e.rule_key)+'</b><small class="muted">'+esc(e.created_at)+'</small></div><small class="muted">'+esc(e.entity_type)+' · '+esc(e.entity_id)+' · '+esc(e.status)+'</small></article>').join("")||'<p class="muted">سجل الأحداث سيظهر هنا مع تنفيذ الإشعارات التلقائية.</p>';
   document.querySelector("#automationRulesMsg").textContent="";
  }catch(e){summary.innerHTML='<div class="card error">'+esc(e.message)+'</div>'}
 };
 document.querySelector("#automationRefresh").onclick=load;
 document.querySelector("#dailyReportOpen").onclick=async()=>{
  const button=document.querySelector("#dailyReportOpen"),panel=document.querySelector("#dailyReportPanel"),content=document.querySelector("#dailyReportContent");
  button.disabled=true;button.textContent="جاري إعداد التقرير...";
  try{
   const d=await api("/api/admin/daily-report"),s=d.summary||{};
   const cards=[["متاجر جديدة",s.new_stores],["طلبات جديدة",s.new_orders],["قيمة الطلبات",moneyValue(s.order_gross)],["تذاكر دعم جديدة",s.support_tickets],["مدفوعات باقات متحققة",s.verified_plan_payments],["قيمة مدفوعات الباقات",moneyValue(s.plan_payment_amount)],["تجديدات معتمدة",s.approved_renewals],["قيمة التجديدات",moneyValue(s.renewal_amount)],["اشتراكات تنتهي خلال 7 أيام",s.subscriptions_expiring_7d],["مدفوعات فاشلة/منتهية",s.failed_or_expired_payments]];
   content.innerHTML='<div class="grid2">'+cards.map(x=>'<div class="stat"><small>'+x[0]+'</small><b>'+x[1]+'</b></div>').join("")+'</div><h4>عملاء يحتاجون متابعة</h4>'+((d.at_risk_customers||[]).map(x=>'<p class="muted small" data-verbatim>'+esc(x.name)+' · '+esc(x.email)+' · '+esc(x.plan)+' · تذاكر مفتوحة: '+Number(x.open_tickets||0)+'</p>').join("")||'<p class="muted small">لا توجد حالات متابعة ظاهرة.</p>')+'<h4>تذاكر ذات أولوية</h4>'+((d.priority_tickets||[]).map(x=>'<p class="muted small">'+esc(x.store_name)+' · '+esc(x.subject)+' · '+esc(x.priority)+'</p>').join("")||'<p class="muted small">لا توجد تذاكر عالية الأولوية مفتوحة.</p>')+'<p class="muted small">تم إنشاء التقرير: '+esc(d.generated_at||"")+' · يغطي آخر 24 ساعة. قيمة الطلبات إجمالي قيمة الطلبات وليست صافي التحصيل.</p>';
   panel.hidden=false;
  }catch(e){panel.hidden=false;content.innerHTML='<p class="error">'+esc(e.message)+'</p>'}
  finally{button.disabled=false;button.textContent="تقرير آخر 24 ساعة"}
 };
 document.querySelector("#saveAutomationRules").onclick=async()=>{
  const button=document.querySelector("#saveAutomationRules"),msg=document.querySelector("#automationRulesMsg");
  const rules=[...document.querySelectorAll("[data-automation-rule]")].map(x=>({key:x.dataset.automationRule,enabled:x.checked}));
  button.disabled=true;msg.textContent="جاري حفظ القواعد...";
  try{await api("/api/admin/automation-rules",{method:"PATCH",body:JSON.stringify({rules})});msg.className="success";msg.textContent="تم حفظ قواعد التشغيل التلقائي.";await load()}
  catch(e){msg.className="error";msg.textContent=serverMessage(e)}
  finally{button.disabled=false}
 };
 await load();
}
async function showAdminCoupons(){
 const modal=document.createElement("div");modal.className="modal-back";
 modal.innerHTML='<div class="modal admin-support-modal"><div class="modal-head"><div><div class="eyebrow">SUBSCRIPTION COUPONS</div><h2>إدارة كوبونات الاشتراك</h2></div><button class="icon-close" id="closeCoupons">×</button></div><form id="couponCreateForm"><div class="grid2"><div class="field"><label>كود الخصم</label><div class="actions"><input name="code" minlength="4" maxlength="32" required placeholder="BAYNZO10"><button class="btn secondary" type="button" id="generateCouponCode">توليد</button></div></div><div class="field"><label>نسبة الخصم (%)</label><input name="discount_percent" type="number" min="1" max="99" step="1" value="10" required></div><div class="field"><label>الحد الأقصى للاستخدام</label><input name="max_uses" type="number" min="1" max="1000000" value="100" required></div></div><button class="btn" type="submit">إنشاء كوبون</button><span id="couponCreateMsg" class="muted small"></span></form><div id="couponAdminList" style="margin-top:18px">جاري تحميل الكوبونات...</div></div>';
 document.body.append(modal);modal.querySelector("#closeCoupons").onclick=()=>modal.remove();
 const form=modal.querySelector("#couponCreateForm"),msg=modal.querySelector("#couponCreateMsg"),list=modal.querySelector("#couponAdminList");
 let coupons=[],editingId=null,savingId=null;
 modal.querySelector("#generateCouponCode").onclick=()=>form.elements.code.value="KH"+Date.now().toString(36).toUpperCase();
 /* The end date is a day, and the coupon runs to the end of that day: a code set
    to end today still works all of today. An empty field means it never ends. */
 const dayValue=stamp=>{if(stamp===null||stamp===undefined||stamp==="")return "";const date=new Date(Number(stamp));if(Number.isNaN(date.getTime()))return "";const pad=n=>String(n).padStart(2,"0");return date.getFullYear()+"-"+pad(date.getMonth()+1)+"-"+pad(date.getDate())};
 const stampValue=value=>{const text=String(value||"").trim();if(!text)return null;const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(text);if(!match)return null;const date=new Date(Number(match[1]),Number(match[2])-1,Number(match[3]),23,59,59);if(Number.isNaN(date.getTime()))return null;if(date.getFullYear()!==Number(match[1])||date.getMonth()!==Number(match[2])-1||date.getDate()!==Number(match[3]))return null;return date.getTime()};
 /* The counts are Latin digits around a slash: wrapped in dir="ltr" so an Arabic
    row cannot reorder them into "1 / 0" when the code means "0 / 1". */
 const usageText=c=>'الاستخدام: <span dir="ltr">'+Number(c.used_count||0)+" / "+Number(c.max_uses)+'</span>'+(Number(c.reserved_count||0)>0?" · حجوزات معلقة: "+Number(c.reserved_count||0):"");
 const card=c=>editingId===c.id
  ?'<article class="card" style="margin:8px 0;padding:14px"><div class="content-head"><div><b>'+esc(c.code)+'</b><p class="muted small">'+usageText(c)+'</p></div></div><div class="grid2"><div class="field"><label>نسبة الخصم (%)</label><input type="number" min="1" max="99" step="1" value="'+Number(c.discount_percent)+'" data-edit-percent="'+esc(c.id)+'"></div><div class="field"><label>الحد الأقصى للاستخدام</label><input type="number" min="1" max="1000000" step="1" value="'+Number(c.max_uses)+'" data-edit-max="'+esc(c.id)+'"><small class="muted">'+usageText(c)+'</small></div><div class="field"><label>تاريخ الانتهاء</label><input type="date" value="'+dayValue(c.expires_at)+'" data-edit-expiry="'+esc(c.id)+'"><small class="muted">سيبها فاضية علشان الكوبون يفضل من غير تاريخ انتهاء.</small></div><div class="field"><label>الحالة</label><label class="checkline"><input type="checkbox" data-edit-active="'+esc(c.id)+'" '+(c.is_active?'checked':'')+'> نشط</label></div></div><div class="actions"><button type="button" class="btn" data-save-coupon="'+esc(c.id)+'">حفظ التعديل</button><button type="button" class="btn secondary" data-cancel-coupon="'+esc(c.id)+'">إلغاء</button><button type="button" class="btn danger" data-delete-coupon="'+esc(c.id)+'" data-used="'+Number(c.used_count||0)+'" data-code="'+esc(c.code)+'">حذف الكوبون</button><span class="muted small" data-coupon-msg="'+esc(c.id)+'"></span></div></article>'
  :'<article class="card" style="margin:8px 0;padding:14px"><div class="content-head"><div><b>'+esc(c.code)+'</b> · <span class="pill green">'+Number(c.discount_percent)+'%</span><p class="muted small">'+usageText(c)+' · ينتهي: '+(c.expires_at?'<span dir="ltr">'+esc(dayValue(c.expires_at))+'</span>':'بدون نهاية')+'</p></div><label class="checkline"><input type="checkbox" data-coupon-active="'+esc(c.id)+'" '+(c.is_active?'checked':'')+'> نشط</label></div><div class="actions"><button type="button" class="btn secondary small" data-edit-coupon="'+esc(c.id)+'" '+(savingId===c.id?'disabled':'')+'>تعديل</button><button type="button" class="btn danger small" data-delete-coupon="'+esc(c.id)+'" data-used="'+Number(c.used_count||0)+'" data-code="'+esc(c.code)+'" '+(savingId===c.id?'disabled':'')+'>حذف</button></div></article>';
 const paint=()=>{
  list.innerHTML=coupons.length?coupons.map(card).join(""):'<div class="empty">لا توجد كوبونات حتى الآن.</div>';
  list.querySelectorAll("[data-coupon-active]").forEach(input=>input.onchange=async()=>{try{await api("/api/admin/coupons",{method:"PATCH",body:JSON.stringify({id:input.dataset.couponActive,is_active:input.checked})});await load()}catch(e){alert(e.message);input.checked=!input.checked}});
  list.querySelectorAll("[data-edit-coupon]").forEach(button=>button.onclick=()=>{editingId=button.dataset.editCoupon;paint()});
  list.querySelectorAll("[data-cancel-coupon]").forEach(button=>button.onclick=()=>{editingId=null;paint()});
  list.querySelectorAll("[data-save-coupon]").forEach(button=>button.onclick=async()=>{
   const couponId=button.dataset.saveCoupon;
   const percentInput=list.querySelector('[data-edit-percent="'+couponId+'"]'),maxInput=list.querySelector('[data-edit-max="'+couponId+'"]'),expiryInput=list.querySelector('[data-edit-expiry="'+couponId+'"]'),activeInput=list.querySelector('[data-edit-active="'+couponId+'"]'),note=list.querySelector('[data-coupon-msg="'+couponId+'"]');
   const percent=Number(percentInput?.value),max=Number(maxInput?.value),expiryText=String(expiryInput?.value||"").trim();
   if(!Number.isInteger(percent)||percent<1||percent>99){if(note){note.className="error small";note.textContent="النسبة لازم تكون من 1 إلى 99."}return}
   if(!Number.isInteger(max)||max<1||max>1000000){if(note){note.className="error small";note.textContent="عدد الاستخدامات لازم يكون 1 أو أكثر."}return}
   const expiresAt=expiryText?stampValue(expiryText):null;
   if(expiryText&&expiresAt===null){if(note){note.className="error small";note.textContent="تاريخ الانتهاء غير صالح."}return}
   savingId=couponId;if(note){note.className="muted small";note.textContent="جاري الحفظ..."}
   try{await api("/api/admin/coupons",{method:"PATCH",body:JSON.stringify({id:couponId,discount_percent:percent,max_uses:max,expires_at:expiresAt,is_active:!!activeInput?.checked})});editingId=null;await load();msg.className="success";msg.textContent="تم حفظ تعديل الكوبون."}
   catch(e){if(note){note.className="error small";note.textContent=e.message}}
   finally{savingId=null}
  });
  list.querySelectorAll("[data-delete-coupon]").forEach(button=>button.onclick=async()=>{
   const couponId=button.dataset.deleteCoupon,code=button.dataset.code||"",used=Number(button.dataset.used||0);
   const warning=used>0?"\n\nالكوبون ده اتستخدم "+used+" مرة، وحذفه بيمسح سجل استخداماته كمان.":"";
   if(!confirm("حذف الكوبون "+code+" نهائيًا؟"+warning))return;
   savingId=couponId;
   try{await api("/api/admin/coupons?id="+encodeURIComponent(couponId)+"&force=1",{method:"DELETE"});if(editingId===couponId)editingId=null;await load();msg.className="success";msg.textContent="تم حذف الكوبون."}
   catch(e){alert(e.message)}
   finally{savingId=null}
  });
 };
 const load=async()=>{const data=await api("/api/admin/coupons");coupons=data.coupons||[];paint()};
 try{await load()}catch(e){list.textContent=serverMessage(e)}
 form.onsubmit=async e=>{e.preventDefault();const b=form.querySelector('button[type="submit"]');b.disabled=true;msg.textContent="جاري إنشاء الكوبون...";try{await api("/api/admin/coupons",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(form)))});form.reset();form.elements.discount_percent.value="10";form.elements.max_uses.value="100";msg.className="success";msg.textContent="تم إنشاء الكوبون.";await load()}catch(err){msg.className="error";msg.textContent=serverMessage(err)}finally{b.disabled=false}};
}
async function showAdminChatInbox(){
 const panel=document.querySelector(".admin-console .content");if(!panel)return;
 panel.innerHTML='<div class="content-head"><div><div class="eyebrow">CUSTOMER MESSAGING</div><h2>محادثات الموقع</h2><p class="muted small">رسائل الزوار والعملاء والمحادثات التي حوّلها المساعد لخدمة العملاء.</p></div><button class="btn secondary" id="chatRefresh">تحديث</button></div><div id="adminChatList" class="admin-chat-list">جاري تحميل المحادثات...</div><div id="adminChatDetail"></div>';
 let activeChatId=null;
 const load=async()=>{try{const d=await api("/api/admin/chat");const list=document.querySelector("#adminChatList");list.innerHTML=(d.chats||[]).map(c=>'<button class="card admin-chat-row" data-chat="'+esc(c.id)+'"><b>'+esc(c.guest_name||"زائر")+'</b><small>'+esc(c.guest_email||"بدون بريد")+' · '+esc(c.status)+'</small><p>'+esc(c.last_message||"")+'</p>'+(c.needs_human?'<span class="pill red">يتطلب رد الإدارة</span>':'')+'</button>').join("")||'<p class="muted">لا توجد محادثات بعد.</p>';list.querySelectorAll("[data-chat]").forEach(b=>b.onclick=()=>open(b.dataset.chat))}catch(e){document.querySelector("#adminChatList").textContent=serverMessage(e)}};
 const open=async id=>{activeChatId=id;const area=document.querySelector("#adminChatDetail");try{const d=await api("/api/admin/chat/"+encodeURIComponent(id));area.innerHTML='<section class="card support-chat"><div class="content-head"><div><h3>'+esc(d.chat.guest_name)+'</h3><small>'+esc(d.chat.guest_email||"بدون بريد")+'</small></div><span class="pill">'+esc(d.chat.status)+'</span></div><div class="support-messages">'+(d.messages||[]).map(m=>'<article class="support-message '+(m.sender_type==="admin"?"mine":"theirs")+'"><small>'+esc(m.sender_type==="admin"?"الإدارة":m.sender_type==="assistant"?"المساعد الآلي":"العميل")+'</small><p>'+esc(displaySupportMessage(m.message))+'</p></article>').join("")+'</div><form id="adminChatReply"><textarea name="message" rows="3" maxlength="3000" required placeholder="اكتب ردك للعميل"></textarea><button class="btn">إرسال الرد</button><button class="btn secondary" type="button" id="resolveChat">إنهاء المحادثة</button></form></section>';
 const form=document.querySelector("#adminChatReply");form.onsubmit=async e=>{e.preventDefault();const message=new FormData(form).get("message");try{await api("/api/admin/chat/"+encodeURIComponent(id),{method:"POST",body:JSON.stringify({message})});await open(id);await load()}catch(err){alert(err.message)}};
 document.querySelector("#resolveChat").onclick=async()=>{try{await api("/api/admin/chat/"+encodeURIComponent(id),{method:"POST",body:JSON.stringify({status:"resolved"})});await open(id);await load()}catch(err){alert(err.message)}};
 }catch(e){area.innerHTML='<p class="error">'+esc(e.message)+'</p>'}};
 document.querySelector("#chatRefresh").onclick=load;await load();const chatRefreshTimer=setInterval(async()=>{if(!document.querySelector("#adminChatList")){clearInterval(chatRefreshTimer);return;}await load();if(activeChatId){try{const d=await api("/api/admin/chat/"+encodeURIComponent(activeChatId));const box=document.querySelector("#adminChatDetail .support-messages");if(box){const nearBottom=box.scrollHeight-box.scrollTop-box.clientHeight<60;box.innerHTML=(d.messages||[]).map(m=>'<article class="support-message '+(m.sender_type==="admin"?"mine":"theirs")+'"><small>'+esc(m.sender_type==="admin"?"الإدارة":m.sender_type==="assistant"?"المساعد الآلي":"العميل")+'</small><p>'+esc(displaySupportMessage(m.message))+'</p></article>').join("");if(nearBottom)box.scrollTop=box.scrollHeight;}}catch{}}},5000);
}

const supportCategoryLabels={general:"استفسار عام",billing:"الاشتراكات والفواتير",orders:"الطلبات",products:"المنتجات",technical:"مشكلة تقنية",account:"الحساب"};
function supportCategoryLabel(code){return supportCategoryLabels[code]||code||""}
async function renderCustomerSupport(panel){
 panel.innerHTML='<div class="content-head"><div><div class="eyebrow">CUSTOMER CARE</div><h2>خدمة العملاء</h2><p class="muted small">افتح تذكرة، تابع الردود، واحتفظ بكل محادثات الدعم في مكان واحد. أو راسلنا على البريد: <a id="supportEmailLink" href="mailto:baynzo.team@gmail.com" dir="ltr">baynzo.team@gmail.com</a></p></div></div><div class="card"><h3>فتح طلب دعم جديد</h3><form id="supportNewForm"><div class="field"><label>عنوان المشكلة</label><input name="subject" required minlength="4" maxlength="100" placeholder="اكتب عنوانًا واضحًا للمشكلة"></div><div class="field"><label>نوع الطلب</label><select name="category"><option value="general">استفسار عام</option><option value="billing">الاشتراكات والفواتير</option><option value="orders">الطلبات</option><option value="products">المنتجات</option><option value="technical">مشكلة تقنية</option><option value="account">الحساب</option></select></div><div class="field"><label>اشرح المشكلة</label><textarea name="message" required minlength="5" maxlength="3000" rows="4"></textarea></div><button class="btn">إرسال إلى خدمة العملاء</button><span id="supportNewMsg" class="muted small"></span></form></div><div class="content-head" style="margin-top:22px"><h3>تذاكر الدعم السابقة</h3><button class="btn secondary small" id="supportRefresh">تحديث</button></div><div class="field"><input id="supportTicketSearch" type="search" placeholder="ابحث في المحادثات والرسائل..." aria-label="بحث في المحادثات"></div><div id="supportTicketList" class="support-ticket-list"><div class="muted">جاري تحميل التذاكر...</div></div><div id="supportConversation"></div>';
 api("/api/public/support-contact").then(c=>{const a=document.querySelector("#supportEmailLink");if(a&&c.support_email){a.href="mailto:"+c.support_email;a.textContent=c.support_email}}).catch(()=>{});
 const load=async()=>{const target=document.querySelector("#supportTicketList");try{const q=document.querySelector("#supportTicketSearch")?.value.trim()||"";const data=await api("/api/support/tickets"+(q?"?q="+encodeURIComponent(q):""));const newForm=document.querySelector("#supportNewForm");if(newForm){newForm.querySelectorAll("input,select,textarea,button").forEach(x=>x.disabled=!data.chat_available);const status=document.querySelector("#supportNewMsg");if(status&&!data.chat_available)status.textContent="الإدارة غير متاحة حاليًا لاستقبال رسائل جديدة.";}target.innerHTML=(data.tickets||[]).map(t=>'<button class="card support-ticket" type="button" data-customer-ticket="'+esc(t.id)+'"><span class="pill">'+esc(({open:"مفتوحة",in_progress:"قيد العمل",waiting_customer:"بانتظارك",resolved:"تم الحل"})[t.status]||t.status)+'</span><b>'+esc(t.subject)+'</b><small>'+esc(supportCategoryLabel(t.category))+' · '+new Date(t.updated_at+"Z").toLocaleString(getLanguage()==="ar"?"ar-EG":"en-GB")+'</small><p class="muted small">'+esc(t.last_message||"")+'</p></button>').join("")||'<div class="empty">لا توجد تذاكر حتى الآن.</div>';target.querySelectorAll("[data-customer-ticket]").forEach(b=>b.onclick=()=>openCustomerTicket(b.dataset.customerTicket))}catch(e){target.innerHTML='<p class="error">'+esc(e.message)+'</p>'}};
 document.querySelector("#supportNewForm").onsubmit=async e=>{e.preventDefault();const msg=document.querySelector("#supportNewMsg");msg.textContent="جاري الإرسال...";try{await api("/api/support/tickets",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});e.target.reset();msg.className="success";msg.textContent="تم إرسال التذكرة بنجاح.";await load();setTimeout(()=>{load()},1500)}catch(err){msg.className="error";msg.textContent=serverMessage(err)}};
 document.querySelector("#supportRefresh").onclick=load;document.querySelector("#supportTicketSearch").oninput=()=>load();await load();
}
async function startCustomerSupportCall(ticketId,mediaType,incomingCallId=null){
 const path="/api/support/tickets/"+encodeURIComponent(ticketId)+"/call";
 const modal=document.createElement("div");modal.className="modal-back";modal.innerHTML='<div class="modal" style="max-width:760px"><div class="modal-head"><div><div class="eyebrow">SECURE SUPPORT CALL</div><h2>'+(mediaType==="video"?"مكالمة فيديو":"مكالمة صوتية")+'</h2><p id="customerCallStatus" class="muted small">جاري تجهيز المكالمة...</p></div><button type="button" class="icon-close" id="customerCallClose">×</button></div><div class="call-video-stage"><video id="customerRemoteVideo" autoplay playsinline></video><video id="customerLocalVideo" autoplay playsinline muted></video></div><div class="actions"><button type="button" class="btn secondary" id="customerCallMic">كتم الميكروفون</button>'+(mediaType==="video"?'<button type="button" class="btn secondary" id="customerCallCamera">إيقاف الكاميرا</button>':'')+'<button type="button" class="btn danger" id="customerCallEnd">إنهاء المكالمة</button></div></div>';document.body.append(modal);
 const status=modal.querySelector("#customerCallStatus"),remoteVideo=modal.querySelector("#customerRemoteVideo"),localVideo=modal.querySelector("#customerLocalVideo");
 let pc=null,localStream=null,callId=incomingCallId,remoteSet=false,closed=false,muted=false,cameraOff=false,pollTimer=null;const seen=new Set(),pendingRemote=[],pendingLocal=[];
 const send=async data=>api(path,{method:"POST",body:data});
 const flushLocal=async()=>{for(const c of pendingLocal)await send({action:"candidate",call_id:callId,candidate:c});pendingLocal.length=0};
 const flushRemote=async()=>{if(!remoteSet||!pc)return;for(const c of pendingRemote){try{await pc.addIceCandidate(new RTCIceCandidate(c))}catch{}}pendingRemote.length=0};
 const cleanup=async(end=true)=>{if(closed)return;closed=true;if(pollTimer)clearInterval(pollTimer);if(end&&callId){try{await send({action:"end",call_id:callId})}catch{}}try{pc?.close();localStream?.getTracks().forEach(t=>t.stop());remoteVideo.srcObject=null;localVideo.srcObject=null}catch{}modal.remove()};
 const setStatus=t=>{if(status)status.textContent=t};
 try{
  const initial=incomingCallId?await api(path):null;
  const incomingCall=incomingCallId?initial?.active_call:null;
  if(incomingCallId&&(!incomingCall||incomingCall.id!==incomingCallId))throw new Error("المكالمة لم تعد متاحة");
  localStream=await navigator.mediaDevices.getUserMedia({audio:true,video:mediaType==="video"?{facingMode:"user",width:{ideal:640},height:{ideal:480}}:false});
  localVideo.srcObject=localStream;
  pc=new RTCPeerConnection({iceServers:[{urls:"stun:stun.l.google.com:19302"}]});
  pc.onicecandidate=async e=>{if(!e.candidate)return;const c={candidate:e.candidate.candidate,sdpMid:e.candidate.sdpMid,sdpMLineIndex:e.candidate.sdpMLineIndex};if(!callId)pendingLocal.push(c);else try{await send({action:"candidate",call_id:callId,candidate:c})}catch{}};
  pc.ontrack=e=>{if(e.streams?.[0]){remoteVideo.srcObject=e.streams[0];setStatus("المكالمة متصلة")}};
  pc.onconnectionstatechange=()=>{if(pc.connectionState==="connected")setStatus("المكالمة متصلة");if(pc.connectionState==="failed")setStatus("تعذر الاتصال عبر الشبكة الحالية؛ قد يحتاج الخادم إلى إعداد TURN.");if(pc.connectionState==="disconnected")setStatus("الاتصال غير مستقر...")};
  localStream.getTracks().forEach(t=>pc.addTrack(t,localStream));
  if(incomingCallId){
   await pc.setRemoteDescription(new RTCSessionDescription({type:"offer",sdp:incomingCall.offer_sdp}));remoteSet=true;
   for(const row of initial.candidates||[]){try{const c=JSON.parse(row.candidate_json);pendingRemote.push(c);seen.add(row.id)}catch{}}
   await flushRemote();
   const answer=await pc.createAnswer();await pc.setLocalDescription(answer);
   await send({action:"answer",call_id:callId,answer_sdp:answer.sdp});
   await flushLocal();setStatus("تم الرد على المكالمة...");
  }else{
   const offer=await pc.createOffer();await pc.setLocalDescription(offer);
   const result=await send({action:"create",media_type:mediaType,offer_sdp:offer.sdp});callId=result.call_id;
   await flushLocal();setStatus("جاري الاتصال بالإدارة...");
  }
  pollTimer=setInterval(async()=>{
   if(closed||!callId)return;
   try{
    const state=await api(path),call=state.active_call;
    if(!call||call.id!==callId){setStatus("انتهت المكالمة");clearInterval(pollTimer);return}
    if(["declined","ended","missed"].includes(call.status)){setStatus(call.status==="declined"?"تم رفض المكالمة":"انتهت المكالمة");clearInterval(pollTimer);return}
    if(!incomingCallId&&call.answer_sdp&&!remoteSet){await pc.setRemoteDescription(new RTCSessionDescription({type:"answer",sdp:call.answer_sdp}));remoteSet=true;await flushRemote()}
    for(const row of state.candidates||[]){if(!row.id||seen.has(row.id))continue;seen.add(row.id);try{const c=JSON.parse(row.candidate_json);if(remoteSet)await pc.addIceCandidate(new RTCIceCandidate(c));else pendingRemote.push(c)}catch{}}
   }catch(e){setStatus(e.message||"تعذر تحديث حالة المكالمة")}
  },1000);
 }catch(e){setStatus(e.message||"تعذر بدء المكالمة");}
 modal.querySelector("#customerCallMic").onclick=()=>{const tracks=localStream?.getAudioTracks()||[];tracks.forEach(t=>t.enabled=!t.enabled);muted=tracks.length?!tracks[0].enabled:false;modal.querySelector("#customerCallMic").textContent=muted?"تشغيل الميكروفون":"كتم الميكروفون"};
 modal.querySelector("#customerCallCamera")?.addEventListener("click",()=>{const tracks=localStream?.getVideoTracks()||[];tracks.forEach(t=>t.enabled=!t.enabled);cameraOff=tracks.length?!tracks[0].enabled:false;modal.querySelector("#customerCallCamera").textContent=cameraOff?"تشغيل الكاميرا":"إيقاف الكاميرا"});
 modal.querySelector("#customerCallClose").onclick=()=>cleanup(true);modal.querySelector("#customerCallEnd").onclick=()=>cleanup(true);
}
async function openCustomerTicket(ticketId){
 const area=document.querySelector("#supportConversation");if(!area)return;area.innerHTML='<div class="card muted">جاري فتح المحادثة...</div>';
 if(customerCallPollTimer)clearInterval(customerCallPollTimer);
 try{
  const data=await api("/api/support/tickets/"+encodeURIComponent(ticketId));
  const callPath="/api/support/tickets/"+encodeURIComponent(ticketId)+"/call";
  let callState=await api(callPath),callPermissions={};
  try{callPermissions=await api("/api/chat-status?store_id="+encodeURIComponent(store?.id||""))}catch{}
  const renderCallControls=()=>{
   const incoming=callState.active_call?.caller_type==="admin"&&callState.active_call?.status==="ringing";
   const history=(callState.history||[]).slice(0,4);
   return (incoming?'<button type="button" class="btn" data-answer-support-call="'+esc(callState.active_call.id)+'">رد على المكالمة الواردة · '+(callState.active_call.media_type==="video"?"فيديو":"صوت")+'</button>':'')+
    (callPermissions.voice_calls_enabled?'<button type="button" class="btn secondary small" data-start-support-call="audio">اتصال صوتي</button>':'')+
    (callPermissions.video_calls_enabled?'<button type="button" class="btn secondary small" data-start-support-call="video">اتصال فيديو</button>':'')+
    (history.length?'<div class="muted small">سجل المكالمات: '+history.map(x=>esc(x.media_type==="video"?"فيديو":"صوت")+' · '+esc(x.status)).join(" | ")+'</div>':'');
  };
  area.innerHTML='<section class="card support-chat"><div class="content-head"><div><div class="eyebrow">SUPPORT TICKET</div><h3>'+esc(data.ticket.subject)+'</h3></div><span class="pill">'+esc(data.ticket.status)+'</span><div class="actions"><button type="button" class="btn ghost small" data-ticket-action="pin" data-enabled="'+(data.preferences?.is_pinned?0:1)+'">'+(data.preferences?.is_pinned?'إلغاء التثبيت':'تثبيت')+'</button><button type="button" class="btn ghost small" data-ticket-action="mute" data-enabled="'+(data.preferences?.is_muted?0:1)+'">'+(data.preferences?.is_muted?'إلغاء الكتم':'كتم')+'</button><button type="button" class="btn ghost small" data-ticket-action="archive" data-enabled="1">إخفاء المحادثة</button></div></div><div id="customerCallControls" class="actions">'+renderCallControls()+'</div><div class="support-messages">'+(data.messages||[]).map(m=>'<article class="support-message '+(m.sender_type==="customer"?"mine":"theirs")+'"><small>'+(m.sender_type==="customer"?"أنت":m.sender_id==="khofash-ai"?"KHOFASH AI":"خدمة العملاء")+' · '+new Date(m.created_at+"Z").toLocaleString(getLanguage()==="ar"?"ar-EG":"en-GB")+'</small><p>'+esc(displaySupportMessage(m.message))+'</p>'+(m.reply_to_id?'<small class="muted">رد على رسالة سابقة</small>':'')+(m.sender_type==="customer"&&m.read_at?'<small class="muted">تمت القراءة</small>':'')+'<button type="button" class="btn ghost small" data-reply-message="'+esc(m.id)+'">رد على الرسالة</button><div class="message-reactions">'+["👍","❤️","😂","👏","🔥"].map(e=>'<button type="button" class="btn ghost small" data-react-message="'+esc(m.id)+'" data-emoji="'+e+'">'+e+' '+((data.reactions||[]).filter(r=>r.message_id===m.id&&r.emoji===e).length||"")+'</button>').join("")+'</div></article>').join("")+'</div>'+(data.ticket.status==="resolved"?'<p class="muted small">تم حل هذه التذكرة. افتح تذكرة جديدة إذا احتجت مساعدة أخرى.</p>':data.chat_available===false?'<p class="muted small">الإدارة غير متاحة حاليًا لاستقبال الردود. تقدر ترجع لاحقًا.</p>':'<form id="customerReplyForm"><input type="hidden" name="reply_to_id"><div class="field"><label>ردك</label><textarea name="message" rows="3" maxlength="3000" required></textarea></div><button class="btn">إرسال الرد</button><span id="customerReplyMsg" class="muted small"></span></form>')+'</section>';
  const callBox=area.querySelector("#customerCallControls");
  const bindCalls=()=>{callBox?.querySelectorAll("[data-start-support-call]").forEach(b=>b.onclick=()=>startCustomerSupportCall(ticketId,b.dataset.startSupportCall));callBox?.querySelector("[data-answer-support-call]")?.addEventListener("click",b=>startCustomerSupportCall(ticketId,callState.active_call.media_type,callState.active_call.id));};
  bindCalls();
  customerCallPollTimer=setInterval(async()=>{if(!area.isConnected){clearInterval(customerCallPollTimer);return}try{callState=await api(callPath);const box=area.querySelector("#customerCallControls");if(box){box.innerHTML=renderCallControls();bindCalls()}}catch{}},3000);
  const form=document.querySelector("#customerReplyForm");if(form){area.querySelectorAll("[data-reply-message]").forEach(b=>b.onclick=()=>{form.elements.reply_to_id.value=b.dataset.replyMessage;form.querySelector("textarea").placeholder="بترد على الرسالة المحددة...";form.querySelector("textarea").focus()});}if(form)form.onsubmit=async e=>{e.preventDefault();const msg=document.querySelector("#customerReplyMsg");try{await api("/api/support/tickets/"+encodeURIComponent(ticketId),{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});await openCustomerTicket(ticketId)}catch(err){msg.className="error";msg.textContent=serverMessage(err)}};
  area.querySelectorAll("[data-react-message]").forEach(b=>b.onclick=async()=>{try{await api("/api/support/tickets/"+encodeURIComponent(ticketId),{method:"POST",body:JSON.stringify({action:"react",message_id:b.dataset.reactMessage,emoji:b.dataset.emoji})});await openCustomerTicket(ticketId)}catch(err){alert(err.message)}});
  area.querySelectorAll("[data-ticket-action]").forEach(b=>b.onclick=async()=>{try{await api("/api/support/tickets/"+encodeURIComponent(ticketId),{method:"POST",body:JSON.stringify({action:b.dataset.ticketAction,enabled:b.dataset.enabled==="1"})});if(b.dataset.ticketAction==="archive"){document.querySelector("#supportRefresh")?.click();return;}await openCustomerTicket(ticketId)}catch(err){alert(err.message)}});
 }catch(e){area.innerHTML='<div class="card error">'+esc(e.message)+'</div>'}
}
async function showAdminPlanChanges(){
 const panel=document.querySelector(".admin-console .content");if(!panel)return;
 panel.innerHTML='<div class="content-head"><div><div class="eyebrow">SUBSCRIPTION OPERATIONS</div><h2>طلبات تغيير الباقة</h2><p class="muted small">مراجعة طلبات تغيير الباقات ومتابعة حالات عمليات الدفع المرتبطة بها.</p></div><button type="button" class="btn secondary" id="planChangesRefresh">تحديث البيانات</button></div><section class="card" style="margin-bottom:16px"><div class="content-head"><h3>طلبات تغيير الباقة</h3><span class="muted small" id="planChangesCount">جاري التحميل...</span></div><div id="planChangesList" class="support-ticket-list"></div></section><section class="card"><h3>مراجعة عمليات الدفع</h3><p class="muted small">راجع صورة التحويل والمبلغ، وبعدها اعتمد الدفعة أو ارفضها بالسبب.</p><div id="planPaymentStatus" role="status" aria-live="polite"></div><div id="planPaymentIntents" class="support-ticket-list">جاري التحميل...</div></section>';
 const list=panel.querySelector("#planChangesList"),payments=panel.querySelector("#planPaymentIntents"),count=panel.querySelector("#planChangesCount");
 const statusLabel=value=>({pending:"قيد المراجعة",approved:"تمت الموافقة",rejected:"مرفوض"})[value]||value||"غير محدد";
 const load=async()=>{
  list.innerHTML='<p class="muted">جاري تحميل الطلبات...</p>';payments.innerHTML='<p class="muted">جاري تحميل عمليات الدفع...</p>';
  try{
   const data=await api("/api/admin/plan-requests"),requests=data.requests||[],intents=data.payment_intents||[];
   count.textContent=requests.filter(x=>x.status==="pending").length+" طلب معلق · "+requests.length+" إجمالي";
   list.innerHTML=requests.map(r=>'<article class="card" style="margin:9px 0"><div class="content-head"><div><b>'+esc(r.store_name||"متجر")+'</b><p class="muted small">'+esc(r.owner_name||"")+' · '+esc(r.owner_email||"")+'</p></div><span class="pill '+(r.status==="pending"?"trial-pill":r.status==="approved"?"green":"red")+'">'+statusLabel(r.status)+'</span></div><div class="grid2"><div><small class="muted">الباقة الحالية</small><b>'+esc(r.display_current_plan||r.actual_plan||"—")+'</b></div><div><small class="muted">الباقة المطلوبة</small><b>'+esc(r.display_requested_plan||r.requested_plan||"—")+'</b></div><div><small class="muted">دورة الفوترة</small><b>'+((r.billing_cycle||"monthly")==="yearly"?"سنوية":"شهرية")+'</b></div><div><small class="muted">تاريخ الطلب</small><b>'+esc(r.created_at||"—")+'</b></div></div><p class="muted small">ملاحظة العميل: '+esc(r.customer_note||"لا توجد")+'</p>'+(r.status==="pending"?'<div class="actions"><button type="button" class="btn" data-plan-decision="approved" data-request-id="'+esc(r.id)+'">موافقة وتفعيل</button><button type="button" class="btn danger" data-plan-decision="rejected" data-request-id="'+esc(r.id)+'">رفض الطلب</button></div>':'<small class="muted">ملاحظة الإدارة: '+esc(r.admin_note||"—")+' · '+esc(r.decided_at||"")+'</small>')+'</article>').join("")||'<div class="empty">لا توجد طلبات تغيير باقة.</div>';
   list.querySelectorAll("[data-plan-decision]").forEach(button=>button.onclick=async()=>{
    const decision=button.dataset.planDecision,requestId=button.dataset.requestId;
    if(decision==="approved"&&!confirm("تأكيد الموافقة على تغيير الباقة؟"))return;
    const adminNote=decision==="rejected"?(prompt("سبب الرفض (اختياري):")||""):"";
    button.disabled=true;
    try{await api("/api/admin/plan-requests/"+encodeURIComponent(requestId),{method:"PATCH",body:JSON.stringify({decision,admin_note:adminNote})});await load()}
    catch(error){alert(error.message);button.disabled=false}
   });
   const paymentStageLabel={awaiting_review:"بانتظار المراجعة",created:"بانتظار تحويل العميل",approved:"معتمد ومفعّل",rejected:"مرفوض",expired:"منتهي"};
   const paymentStagePill={awaiting_review:"trial-pill",created:"",approved:"green",rejected:"red",expired:""};
   payments.innerHTML=intents.map(i=>{
    const stage=String(i.stage||"created"),decidable=stage==="awaiting_review"||stage==="created";
    const proof=i.proof_url?'<a class="plan-proof-thumb" href="'+esc(i.proof_url)+'" target="_blank" rel="noopener" title="افتح صورة التحويل"><img src="'+esc(i.proof_url)+'" alt="صورة التحويل" loading="lazy"></a>':'<span class="muted small">مفيش صورة تحويل مرفوعة</span>';
    const mismatch=i.amount_mismatch?'<div class="notice warn"><b>المبلغ اللي العميل كتبه مختلف عن المطلوب</b><br>المطلوب: '+money(i.amount_egp)+' · اللي اتحوّل: '+money(i.reported_amount_egp)+'</div>':'';
    const facts='<div class="grid2"><div><small class="muted">الباقة</small><b>'+esc(i.current_plan||"—")+' ← '+esc(i.requested_plan||"—")+'</b></div>'+
     '<div><small class="muted">المطلوب</small><b>'+money(i.amount_egp||0)+'</b></div>'+
     '<div><small class="muted">اللي العميل كتبه</small><b>'+(i.reported_amount_egp===null||i.reported_amount_egp===undefined?"—":money(i.reported_amount_egp))+'</b></div>'+
     '<div><small class="muted">طريقة الدفع</small><b>'+esc(i.payment_method||"—")+'</b></div>'+
     '<div><small class="muted">مرجع العملية</small><b>'+bdi(planPaymentShortRef(i.id))+'</b></div>'+
     '<div><small class="muted">الإنشاء</small><b>'+esc(i.created_at||"—")+'</b></div></div>';
    return '<article class="card plan-review-card" style="margin:9px 0"><div class="content-head"><div><b>'+esc(i.store_name||"متجر")+'</b><p class="muted small">'+esc(i.owner_name||"")+' · '+esc(i.owner_email||"")+'</p></div><span class="pill '+(paymentStagePill[stage]||"")+'">'+(paymentStageLabel[stage]||esc(stage))+'</span></div><div class="plan-review-body">'+proof+'<div class="plan-review-facts">'+facts+mismatch+(i.review_note?'<p class="muted small">ملاحظة المراجعة: '+esc(i.review_note)+'</p>':'')+'<small class="muted">رقم الدفعة: '+esc(i.id)+'</small></div></div>'+(decidable?'<div class="actions"><button type="button" class="btn" data-payment-decision="approved" data-payment-id="'+esc(i.id)+'" data-payment-amount="'+Number(i.reported_amount_egp||i.amount_egp||0)+'">موافقة وتفعيل الباقة</button><button type="button" class="btn danger" data-payment-decision="rejected" data-payment-id="'+esc(i.id)+'">رفض الدفعة</button></div><div class="plan-reject-form" data-reject-form="'+esc(i.id)+'" hidden><input maxlength="500" placeholder="سبب الرفض (صاحب المتجر هيشوفه)"><button type="button" class="btn danger small" data-reject-confirm="'+esc(i.id)+'">تأكيد الرفض</button></div>':'')+'</article>';
   }).join("")||'<div class="empty">لا توجد عمليات دفع مرتبطة.</div>';
   const decidePayment=async(button,paymentId,decision,adminNote)=>{
    button.disabled=true;
    try{
     const payload={decision,admin_note:adminNote};
     if(decision==="approved")payload.paid_amount_egp=Number(button.dataset.paymentAmount||0)||undefined;
     const result=await api("/api/admin/plan-payments/"+encodeURIComponent(paymentId),{method:"PATCH",body:JSON.stringify(payload)});
     await load();
     const status=document.querySelector("#planPaymentStatus");
     if(status){status.className="success";status.textContent=decision==="approved"?"تم اعتماد الدفعة وتفعيل الباقة: "+String(result.requested_plan||""):"تم رفض الدفعة، وصاحب المتجر هيشوف السبب."}
    }catch(error){
     const status=document.querySelector("#planPaymentStatus");
     if(status){status.className="error";status.textContent=serverMessage(error)}
     button.disabled=false;
    }
   };
   payments.querySelectorAll("[data-payment-decision]").forEach(button=>button.onclick=()=>{
    const decision=button.dataset.paymentDecision,paymentId=button.dataset.paymentId;
    if(decision==="approved")return decidePayment(button,paymentId,"approved","");
    const form=payments.querySelector('[data-reject-form="'+paymentId+'"]');
    if(form){form.hidden=false;const field=form.querySelector("input");if(field)field.focus()}
   });
   payments.querySelectorAll("[data-reject-confirm]").forEach(button=>button.onclick=()=>{
    const paymentId=button.dataset.rejectConfirm;
    const form=payments.querySelector('[data-reject-form="'+paymentId+'"]');
    const field=form?form.querySelector("input"):null;
    const reason=String(field?field.value:"").trim();
    const status=document.querySelector("#planPaymentStatus");
    if(reason.length<3){if(status){status.className="error";status.textContent="اكتب سبب الرفض، لأنه بيظهر لصاحب المتجر على صفحة الباقات."}return}
    decidePayment(button,paymentId,"rejected",reason);
   });
  }catch(error){list.innerHTML='<p class="error">'+esc(error.message)+'</p>';payments.innerHTML='<p class="muted">تعذر تحميل عمليات الدفع.</p>';count.textContent="تعذر التحميل"}
 };
 panel.querySelector("#planChangesRefresh").onclick=load;await load();
}
async function showSupportAgents(){
 const overlay=document.createElement("div");overlay.className="modal-back";
 overlay.innerHTML='<section class="modal admin-support-modal" style="width:min(760px,100%)"><div class="modal-head"><div><div class="eyebrow">BAYNZO · SUPPORT TEAM</div><h2>إدارة موظفي الدعم</h2><p class="muted small">إنشاء حسابات موظفي الدعم وتعطيلها أو إعادة تفعيلها. تعطيل الموظف ينهي جلساته الحالية.</p></div><button type="button" class="icon-close" id="closeSupportAgents" aria-label="إغلاق">×</button></div><section class="card" style="margin:14px 0"><h3>إضافة موظف دعم</h3><form id="supportAgentCreate"><div class="grid2"><div class="field"><label>اسم الموظف</label><input name="name" required minlength="2" maxlength="80" autocomplete="name"></div><div class="field"><label>البريد الإلكتروني</label><input name="email" type="email" required maxlength="190" autocomplete="username"></div><div class="field"><label>كلمة مرور مؤقتة (8 أحرف على الأقل)</label><input name="password" type="password" required minlength="8" autocomplete="new-password"></div></div><div class="actions"><button class="btn" type="submit">إنشاء حساب موظف الدعم</button><span id="supportAgentCreateMsg" class="muted small" role="status" aria-live="polite"></span></div></form></section><div class="content-head"><div><h3>موظفو الدعم</h3><p class="muted small">الحسابات النشطة فقط يمكنها تسجيل الدخول.</p></div><button type="button" class="btn secondary small" id="refreshSupportAgents">تحديث القائمة</button></div><div id="supportAgentsList" aria-live="polite">جاري تحميل الموظفين...</div></section>';
 document.body.append(overlay);
 const close=()=>overlay.remove();overlay.querySelector("#closeSupportAgents").onclick=close;overlay.addEventListener("click",e=>{if(e.target===overlay)close()});
 const list=overlay.querySelector("#supportAgentsList"),form=overlay.querySelector("#supportAgentCreate"),msg=overlay.querySelector("#supportAgentCreateMsg");
 const load=async()=>{list.innerHTML='<p class="muted">جاري تحميل الموظفين...</p>';try{const data=await api("/api/admin/support/agents");const agents=data.agents||[];list.innerHTML=agents.map(a=>'<article class="card" style="margin:10px 0"><div class="content-head"><div><b>'+esc(a.name)+'</b><p class="muted small" dir="ltr">'+esc(a.email)+'</p><small class="muted">أُنشئ في: '+esc(a.created_at||"—")+'</small></div><span class="pill '+(a.is_active?"green":"red")+'">'+(a.is_active?"نشط":"معطّل")+'</span></div><div class="actions"><button type="button" class="btn '+(a.is_active?"danger":"secondary")+' small" data-agent-toggle="'+esc(a.id)+'" data-next-active="'+(a.is_active?"false":"true")+'">'+(a.is_active?"تعطيل الحساب":"إعادة تفعيل الحساب")+'</button></div></article>').join("")||'<div class="empty">لا يوجد موظفو دعم حتى الآن. أنشئ أول حساب من النموذج أعلاه.</div>';list.querySelectorAll("[data-agent-toggle]").forEach(button=>button.onclick=async()=>{const next=button.dataset.nextActive==="true";const action=next?"إعادة تفعيل":"تعطيل";if(!confirm("تأكيد "+action+" حساب "+(button.closest("article")?.querySelector("b")?.textContent||"موظف الدعم")+"؟"))return;button.disabled=true;try{await api("/api/admin/support/agents/"+encodeURIComponent(button.dataset.agentToggle),{method:"PATCH",body:JSON.stringify({is_active:next})});await load()}catch(error){alert(error.message);button.disabled=false}})}catch(error){list.innerHTML='<p class="error" role="alert">تعذر تحميل موظفي الدعم: '+esc(error.message)+'</p>'}};
 form.onsubmit=async e=>{e.preventDefault();const button=form.querySelector('button[type="submit"]');button.disabled=true;msg.className="muted small";msg.textContent="جاري إنشاء الحساب...";try{const agent=Object.fromEntries(new FormData(form));await api("/api/admin/support/agents",{method:"POST",body:JSON.stringify(agent)});form.reset();msg.className="success";msg.textContent="تم إنشاء حساب موظف الدعم بنجاح.";await load()}catch(error){msg.className="error";msg.textContent=serverMessage(error)}finally{button.disabled=false}};
 overlay.querySelector("#refreshSupportAgents").onclick=load;await load();
}
/* Plan feature levels and ticket priorities are fixed values from the database,
   not merchant text: each one gets a label per language rather than being run
   through the string dictionary. */
function levelLabel(kind,value){
  const k=String(value||"").toLowerCase();
  const ar=getLanguage()==="ar";
  const tables={
    inventory:{basic:ar?"أساسية":"Basic",advanced:ar?"متقدمة":"Advanced"},
    analytics:{basic:ar?"أساسية":"Basic",advanced:ar?"متقدمة":"Advanced"},
    customization:{limited:ar?"محدود":"Limited",enhanced:ar?"محسّن":"Enhanced",full:ar?"كامل":"Full"}
  };
  const t=tables[kind]||{};
  return t[k]||String(value||"");
}
function supportLabelText(value){
  const n=Number(value||0), ar=getLanguage()==="ar";
  return n>=2?(ar?"أولوية عالية":"High priority"):n===1?(ar?"أولوية":"Priority"):(ar?"عادي":"Standard");
}
/* Ticket priority is a fixed value from the database, not merchant text. */
function priorityLabel(value){
  const k=String(value||"").toLowerCase();
  const ar=getLanguage()==="ar";
  const labels={normal:ar?"عادية":"Normal",high:ar?"مهمة":"High",urgent:ar?"عاجلة":"Urgent"};
  return labels[k]||String(value||"");
}
async function showAdminSupport(){
 const overlay=document.createElement("div");overlay.className="modal-back";overlay.innerHTML='<div class="modal admin-support-modal"><div class="modal-head"><div><div class="eyebrow">CUSTOMER CARE</div><h2>صندوق خدمة العملاء</h2><p class="muted small">كل طلبات الدعم الواردة من أصحاب المتاجر.</p></div><button class="icon-close" id="closeSupport">×</button></div><input id="adminSupportSearch" type="search" placeholder="ابحث باسم العميل أو البريد أو الرسائل..." aria-label="بحث في محادثات العملاء"><div class="actions support-admin-tools"><button type="button" class="btn secondary small" id="showSupportRequests">طلبات موافقة الدعم</button><button type="button" class="btn secondary small" id="showSupportAudit">سجل التدقيق الموحد</button><button type="button" class="btn ghost small" id="showSupportTickets">التذاكر</button></div><section id="adminSupportRequests" hidden></section><section id="adminSupportAudit" hidden></section><div id="adminSupportList" class="support-ticket-list">جاري تحميل التذاكر...</div><div id="adminSupportConversation"></div></div>';document.body.append(overlay);
 overlay.querySelector("#closeSupport").onclick=()=>overlay.remove();
 const ticketsPanel=overlay.querySelector("#adminSupportList"),requestsPanel=overlay.querySelector("#adminSupportRequests"),auditPanel=overlay.querySelector("#adminSupportAudit");
 const showPanel=name=>{ticketsPanel.hidden=name!=="tickets";requestsPanel.hidden=name!=="requests";auditPanel.hidden=name!=="audit";overlay.querySelector("#adminSupportConversation").hidden=name!=="tickets";};
 const loadRequests=async()=>{requestsPanel.innerHTML='<p class="muted">جاري تحميل الطلبات...</p>';try{const data=await api("/api/admin/support/requests");requestsPanel.innerHTML=(data.requests||[]).map(r=>'<article class="card support-owner-request"><div class="content-head"><div><b>'+(r.request_type==="suspend_account"?"طلب إيقاف حساب":"طلب تجديد باقة")+'</b><p class="muted small">'+esc(r.store_name)+' · '+esc(r.owner_name)+' · '+esc(r.owner_email)+'</p><small class="muted">بواسطة '+esc(r.requested_by_email)+' · '+esc(r.created_at)+'</small></div><span class="pill '+(r.status==="pending"?"trial-pill":r.status==="approved"?"green":"red")+'">'+esc(r.status==="pending"?"معلق":r.status==="approved"?"موافق عليه":"مرفوض")+'</span></div><p>'+esc(r.reason)+'</p>'+(r.status==="pending"?'<div class="actions"><button type="button" class="btn" data-owner-decision="approved" data-request-id="'+esc(r.id)+'">موافقة وتنفيذ مرة واحدة</button><button type="button" class="btn danger" data-owner-decision="rejected" data-request-id="'+esc(r.id)+'">رفض</button></div>':'<small class="muted">قرار الأدمن: '+esc(r.decided_by_email||"")+' · '+esc(r.decided_at||"")+' · '+(r.applied_at?"تم التنفيذ":"لم ينفذ")+'</small>')+'</article>').join("")||'<div class="empty">لا توجد طلبات.</div>';requestsPanel.querySelectorAll("[data-owner-decision]").forEach(b=>b.onclick=async()=>{const decision=b.dataset.ownerDecision;if(decision==="approved"&&!confirm("هل توافق على الطلب وتنفيذ الإجراء مرة واحدة؟"))return;const reason=decision==="rejected"?(prompt("سبب الرفض (اختياري):")||""):"";b.disabled=true;try{await api("/api/admin/support/requests/"+encodeURIComponent(b.dataset.requestId),{method:"PATCH",body:JSON.stringify({decision,reason})});await loadRequests()}catch(e){alert(e.message);b.disabled=false}})}catch(e){requestsPanel.innerHTML='<p class="error">'+esc(e.message)+'</p>'}};
 const loadAudit=async()=>{auditPanel.innerHTML='<p class="muted">جاري تحميل سجل التدقيق...</p>';try{const data=await api("/api/admin/support/audit");auditPanel.innerHTML=(data.events||[]).map(e=>'<article class="card support-audit-event"><div class="content-head"><div><b>'+esc(({ticket_opened:"فتح تذكرة",ticket_reply_sent:"إرسال رد",ticket_status_updated:"تحديث حالة تذكرة",approval_request_created:"إرسال طلب موافقة",support_owner_request_approved:"اعتماد وتنفيذ طلب دعم",support_owner_request_rejected:"رفض طلب دعم"})[e.action]||e.action)+'</b><small class="muted">'+(e.actor_type==="admin"?"قرار أدمن":"حدث موظف دعم")+' · '+esc(e.created_at)+'</small></div></div><p class="muted small">'+esc(e.agent_email||"")+' · '+esc(e.store_name||"حساب غير متاح")+' · '+esc(e.owner_name||"")+'</p><small class="muted">Ticket: '+esc(e.ticket_id||"—")+' · Request: '+esc(e.request_id||"—")+'</small><pre class="small">'+esc(e.details_json||"{}")+'</pre></article>').join("")||'<div class="empty">لا توجد أحداث مسجلة.</div>'}catch(e){auditPanel.innerHTML='<p class="error">'+esc(e.message)+'</p>'}};
 overlay.querySelector("#showSupportRequests").onclick=async()=>{showPanel("requests");await loadRequests()};
 overlay.querySelector("#showSupportAudit").onclick=async()=>{showPanel("audit");await loadAudit()};
 overlay.querySelector("#showSupportTickets").onclick=()=>showPanel("tickets");
 const load=async()=>{const list=overlay.querySelector("#adminSupportList");try{const q=overlay.querySelector("#adminSupportSearch")?.value.trim()||"";const data=await api("/api/admin/support"+(q?"?q="+encodeURIComponent(q):""));list.innerHTML=(data.tickets||[]).map(t=>'<button class="card support-ticket" type="button" data-admin-ticket="'+esc(t.id)+'"><span class="pill '+(t.priority==="urgent"?"red":t.priority==="high"?"trial-pill":"")+'">'+esc(priorityLabel(t.priority))+'</span><b>'+esc(t.subject)+'</b><small>'+esc(t.store_name)+' · '+esc(t.owner_name)+' · '+esc(t.owner_email)+'</small><small>'+esc(({open:"مفتوحة",in_progress:"قيد العمل",waiting_customer:"بانتظار العميل",resolved:"تم الحل"})[t.status]||t.status)+'</small><p class="muted small">'+esc(t.last_message||"")+'</p></button>').join("")||'<div class="empty">لا توجد تذاكر دعم.</div>';list.querySelectorAll("[data-admin-ticket]").forEach(b=>b.onclick=()=>openAdminTicket(b.dataset.adminTicket,overlay))}catch(e){list.innerHTML='<p class="error">'+esc(e.message)+'</p>'}};
 overlay.querySelector("#adminSupportSearch").oninput=()=>load();await load();
}
async function openAdminTicket(ticketId,overlay){
 const area=overlay.querySelector("#adminSupportConversation");area.innerHTML='<div class="card muted">جاري فتح التذكرة...</div>';
 try{const data=await api("/api/admin/support/"+encodeURIComponent(ticketId));const t=data.ticket;area.innerHTML='<section class="card support-chat"><div class="content-head"><div><div class="eyebrow">'+esc(t.store_name)+' · '+esc(t.owner_name)+'</div><h3>'+esc(t.subject)+'</h3><small>'+esc(t.owner_email)+' · '+esc(t.category)+'</small></div><span class="pill">'+esc(t.status)+'</span><div class="actions"><button type="button" class="btn ghost small" data-ticket-action="pin" data-enabled="'+(data.preferences?.is_pinned?0:1)+'">'+(data.preferences?.is_pinned?'إلغاء التثبيت':'تثبيت')+'</button><button type="button" class="btn ghost small" data-ticket-action="mute" data-enabled="'+(data.preferences?.is_muted?0:1)+'">'+(data.preferences?.is_muted?'إلغاء الكتم':'كتم')+'</button><button type="button" class="btn ghost small" data-ticket-action="archive" data-enabled="1">إخفاء المحادثة</button></div></div><div class="support-messages">'+(data.messages||[]).map(m=>'<article class="support-message '+(m.sender_type==="admin"?"mine":"theirs")+'"><small>'+(m.sender_id==="khofash-ai"?"KHOFASH AI":m.sender_type==="admin"?"الإدارة":"العميل")+' · '+new Date(m.created_at+"Z").toLocaleString(getLanguage()==="ar"?"ar-EG":"en-GB")+'</small><p>'+esc(displaySupportMessage(m.message))+'</p>'+(m.reply_to_id?'<small class="muted">رد على رسالة سابقة</small>':'')+(m.sender_type==="admin"&&m.read_at?'<small class="muted">تمت القراءة</small>':'')+'<button type="button" class="btn ghost small" data-admin-reply-message="'+esc(m.id)+'">رد على الرسالة</button><div class="message-reactions">'+["👍","❤️","😂","👏","🔥"].map(e=>'<button type="button" class="btn ghost small" data-react-message="'+esc(m.id)+'" data-emoji="'+e+'">'+e+' '+((data.reactions||[]).filter(r=>r.message_id===m.id&&r.emoji===e).length||"")+'</button>').join("")+'</div></article>').join("")+'</div><form id="adminSupportReply"><input type="hidden" name="reply_to_id"><div class="field"><label>الرد على العميل</label><textarea name="message" rows="3" maxlength="3000" placeholder="اكتب ردًا واضحًا ومهنيًا..."></textarea></div><div class="grid2"><div class="field"><label>حالة التذكرة</label><select name="status"><option value="open">مفتوحة</option><option value="in_progress">قيد العمل</option><option value="waiting_customer" selected>بانتظار العميل</option><option value="resolved">تم الحل</option></select></div><div class="field"><label>الأولوية</label><select name="priority"><option value="normal" '+(t.priority==="normal"?"selected":"")+'>عادية</option><option value="high" '+(t.priority==="high"?"selected":"")+'>مهمة</option><option value="urgent" '+(t.priority==="urgent"?"selected":"")+'>عاجلة</option></select></div></div><button class="btn">حفظ وإرسال الرد</button><span id="adminSupportMsg" class="muted small"></span></form></section>';
 area.querySelectorAll("[data-react-message]").forEach(b=>b.onclick=async()=>{try{await api("/api/admin/support/"+encodeURIComponent(ticketId),{method:"PATCH",body:JSON.stringify({action:"react",message_id:b.dataset.reactMessage,emoji:b.dataset.emoji})});await openAdminTicket(ticketId,overlay)}catch(err){alert(err.message)}});area.querySelectorAll("[data-ticket-action]").forEach(b=>b.onclick=async()=>{try{await api("/api/admin/support/"+encodeURIComponent(ticketId),{method:"PATCH",body:JSON.stringify({action:b.dataset.ticketAction,enabled:b.dataset.enabled==="1"})});await openAdminTicket(ticketId,overlay);if(b.dataset.ticketAction==="archive")overlay.querySelector("#adminSupportSearch").dispatchEvent(new Event("input"))}catch(err){alert(err.message)}});area.querySelectorAll("[data-react-message]").forEach(b=>b.onclick=async()=>{try{await api("/api/admin/support/"+encodeURIComponent(ticketId),{method:"PATCH",body:JSON.stringify({action:"react",message_id:b.dataset.reactMessage,emoji:b.dataset.emoji})});await openAdminTicket(ticketId,overlay)}catch(err){alert(err.message)}});area.querySelectorAll("[data-ticket-action]").forEach(b=>b.onclick=async()=>{try{await api("/api/admin/support/"+encodeURIComponent(ticketId),{method:"PATCH",body:JSON.stringify({action:b.dataset.ticketAction,enabled:b.dataset.enabled==="1"})});if(b.dataset.ticketAction==="archive"){await overlay.querySelector("#adminSupportSearch").dispatchEvent(new Event("input"));area.innerHTML="";return;}await openAdminTicket(ticketId,overlay)}catch(err){alert(err.message)}});const customerNotes=document.createElement("section");customerNotes.className="card";customerNotes.style.marginTop="12px";customerNotes.innerHTML='<div class="content-head"><div><h3>ملاحظات داخلية عن العميل</h3><p class="muted small">مرئية للإدارة فقط ولا تظهر لصاحب المتجر.</p></div></div><div id="customerNotesList" class="support-ticket-list">جاري تحميل الملاحظات...</div><form id="customerNoteForm"><div class="field"><label>إضافة ملاحظة داخلية</label><textarea name="note" rows="2" maxlength="2000" required placeholder="اكتب ملاحظة تساعدك في متابعة العميل..."></textarea></div><button class="btn secondary">حفظ الملاحظة</button><span id="customerNoteMsg" class="muted small"></span></form>';area.append(customerNotes);const refreshCustomerNotes=async()=>{const notes=await api("/api/admin/customer-notes?store_id="+encodeURIComponent(t.store_id));customerNotes.querySelector("#customerNotesList").innerHTML=(notes.notes||[]).map(n=>'<article class="card" style="margin:8px 0"><p>'+esc(n.note)+'</p><small class="muted">'+esc(n.author_email)+' · '+esc(n.created_at)+'</small></article>').join("")||'<p class="muted small">لا توجد ملاحظات محفوظة لهذا العميل.</p>'};try{await refreshCustomerNotes()}catch(e){customerNotes.querySelector("#customerNotesList").textContent=serverMessage(e)}customerNotes.querySelector("#customerNoteForm").onsubmit=async e=>{e.preventDefault();const msg=customerNotes.querySelector("#customerNoteMsg"),button=e.target.querySelector("button");button.disabled=true;try{await api("/api/admin/customer-notes",{method:"POST",body:JSON.stringify({store_id:t.store_id,note:new FormData(e.target).get("note")})});e.target.reset();msg.className="success";msg.textContent="تم حفظ الملاحظة.";await refreshCustomerNotes()}catch(err){msg.className="error";msg.textContent=serverMessage(err)}finally{button.disabled=false}};const supportReplyForm=document.querySelector("#adminSupportReply");area.querySelectorAll("[data-admin-reply-message]").forEach(b=>b.onclick=()=>{supportReplyForm.elements.reply_to_id.value=b.dataset.adminReplyMessage;supportReplyForm.querySelector("textarea").placeholder="الرد على الرسالة المحددة...";supportReplyForm.querySelector("textarea").focus()});supportReplyForm.onsubmit=async e=>{e.preventDefault();const msg=document.querySelector("#adminSupportMsg");try{await api("/api/admin/support/"+encodeURIComponent(ticketId),{method:"PATCH",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});await openAdminTicket(ticketId,overlay);overlay.querySelector("#adminSupportSearch")?.dispatchEvent(new Event("input"))}catch(err){msg.className="error";msg.textContent=serverMessage(err)}};
 }catch(e){area.innerHTML='<div class="card error">'+esc(e.message)+'</div>'}
}
function addOwner(plans=[]){let b=document.createElement("div");b.className="modal-back";b.innerHTML=`<div class="modal"><h2>Create store owner</h2><p class="muted small">Create the login and choose the owner's plan.</p><form id="newOwner">${[["owner_name","Owner full name","text"],["email","Email address","email"],["store_name","Store name","text"],["slug","Store URL slug (optional)","text"],["password","Temporary password (10+ characters)","password"]].map(([n,l,t])=>`<div class="field"><label>${l}</label><input name="${n}" type="${t}" ${n==="password"?"minlength=10":""} ${n!=="slug"?"required":""}></div>`).join("")}<div class="field"><label>Subscription plan</label><select name="plan">${plans.filter(p=>p.is_active).map(p=>`<option value="${esc(p.code)}">${esc(p.code==="free"?"free plan":p.name)}</option>`).join("")}</select></div><div class="actions"><button class="btn">Create account</button><button type="button" class="btn ghost" id="cancel">Cancel</button></div><div id="msg"></div></form></div>`;document.body.append(b);$("#cancel").onclick=()=>b.remove();$("#newOwner").onsubmit=async e=>{e.preventDefault();try{await api("/api/admin/stores",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});b.remove();admin()}catch(x){$("#msg").className="error";$("#msg").textContent=x.message}}}

/* The four steps a customer reads, in the order they happen. The merchant picks a
   status from the orders screen; this maps it onto the step the customer is on, so the
   page never shows a status name the customer has to decode. */
const ORDER_STEPS=[
 {ar:"تم الاستلام",en:"Received"},
 {ar:"قيد التجهيز",en:"Preparing"},
 {ar:"تم الشحن",en:"Shipped"},
 {ar:"تم التسليم",en:"Delivered"}
];
function orderStepIndex(status){
 return ({new:0,confirmed:0,preparing:1,shipped:2,completed:3})[status]??-1;
}
function orderStepsHtml(status){
 const current=orderStepIndex(status),ar=getLanguage()!=="en";
 if(status==="cancelled")return '<div class="order-cancelled" role="status"><b>'+(ar?"الطلب اتلغى":"This order was cancelled")+'</b><small>'+(ar?"لو محتاج تعرف السبب كلّم المتجر. الطلب ده مش هيتشحن.":"Ask the store if you need the reason. This order will not ship.")+'</small></div>';
 return '<ol class="order-steps">'+ORDER_STEPS.map((step,index)=>{
  const state=index<current?"done":index===current?"current":"todo";
  return '<li class="order-step '+state+'"'+(index===current?' aria-current="step"':'')+'><span class="order-step-mark">'+(index<current?"✓":String(index+1))+'</span><span class="order-step-label">'+(ar?step.ar:step.en)+'</span></li>';
 }).join("")+'</ol>';
}
/* One order, the customer's own: number, items, total and where it is. Nothing else
   comes back from the server, so nothing else can be shown here. */
function orderTrackingHtml(data){
 const o=data.order||{},items=data.items||[],ar=getLanguage()!=="en";
 const statusLabels={new:"تم استلام الطلب",confirmed:"تم تأكيد الطلب",preparing:"الطلب قيد التجهيز",shipped:"الطلب خرج للشحن",completed:"تم إكمال الطلب",cancelled:"تم إلغاء الطلب"};
 const paymentLabels={unpaid:"غير مدفوع",awaiting_transfer:"بانتظار تأكيد التحويل",paid:"تم تأكيد الدفع",refunded:"استرداد مسجل (بدون تحويل)"};
 const headline=ar?statusLabels[o.status]||o.status:({new:"Order received",confirmed:"Order confirmed",preparing:"Being prepared",shipped:"On its way",completed:"Delivered",cancelled:"Cancelled"})[o.status]||o.status;
 const payment=ar?paymentLabels[o.payment_status]||o.payment_status||"غير محددة":({unpaid:"Not paid",awaiting_transfer:"Waiting for the transfer to be confirmed",paid:"Paid",refunded:"Refund recorded"})[o.payment_status]||"Not set";
 return '<section class="card order-track-card" style="margin-top:16px"><div class="eyebrow">'+esc(o.store_name||"")+'</div><h3>'+(ar?"طلب رقم ":"Order ")+bdi(o.order_number?('#'+o.order_number):"")+'</h3><p class="order-track-status"><b>'+esc(headline)+'</b></p>'+orderStepsHtml(o.status)+'<div class="support-ticket-list">'+items.map(x=>'<div class="row" style="justify-content:space-between;gap:12px"><span>'+esc(x.product_name)+' × '+Number(x.quantity)+'</span><b>'+money(Number(x.unit_price)*Number(x.quantity))+'</b></div>').join("")+'</div><hr><div class="row" style="justify-content:space-between"><b>'+(ar?"الإجمالي":"Total")+'</b><b>'+money(o.total)+'</b></div><p class="muted small">'+(ar?"حالة الدفع: ":"Payment: ")+esc(payment)+'</p><p class="muted small">'+(ar?"آخر تحديث: ":"Last update: ")+esc(formatServerTime(o.updated_at||o.created_at))+'</p></section>';
}
async function orderTrackingPage(){
 const params=new URLSearchParams(location.search);
 const trackToken=params.get("t")||"";
 const initialOrder=params.get("order")||"";
 const ar=getLanguage()!=="en";
 shell('<div class="auth"><a class="brand" href="/"><img class="brand-icon" src="/baynzo-mark.svg" alt="BAYNZO emblem">BAYNZO<span>.</span></a><section class="card" style="margin-top:18px"><div class="eyebrow">ORDER TRACKING</div><h2>'+(ar?"تتبع طلب حضرتك":"Track your order")+'</h2><p class="muted small">'+(ar?"افتح الرابط اللي وصلك مع الطلب، أو اكتب رقم الطلب ورقم الموبايل اللي حضرتك اشتريت بيه.":"Open the link you got with the order, or enter the order number and the phone you used.")+'</p><div id="orderTrackResult" aria-live="polite">'+(trackToken?'<p class="muted small">'+(ar?"جاري تحميل حالة الطلب...":"Loading your order...")+'</p>':'')+'</div>'+(trackToken?"":'<form id="orderTrackForm"><div class="field"><label>رقم الطلب</label><input name="order_id" required maxlength="80" value="'+esc(initialOrder)+'" placeholder="1" dir="ltr"><small class="muted">'+(ar?"نفس الرقم اللي ظهر لك بعد الطلب، مثال: #1":"The number shown after you ordered, for example #1")+'</small></div><div class="field"><label>رقم الهاتف المستخدم في الطلب</label><input name="phone" required type="tel" maxlength="24" autocomplete="tel" placeholder="01xxxxxxxxx" dir="ltr"></div><button class="btn full" id="trackSubmit">عرض حالة الطلب</button></form>')+'<p class="muted small"><a class="gold" href="/">العودة إلى BAYNZO</a></p></section></div>');
 const result=document.querySelector("#orderTrackResult");
 /* A link from the order confirmation opens the order straight away: no form, nothing
    to retype, and the token in the address is the only thing that grants access. */
 if(trackToken){
  try{result.innerHTML=orderTrackingHtml(await api("/api/public/orders/track?token="+encodeURIComponent(trackToken)));}
  catch(err){result.innerHTML='<p class="error" role="alert">'+esc(err.message)+'</p><p class="muted small">'+(ar?"لو الرابط مش شغال، كلّم المتجر اللي اشتريت منه.":"If the link does not work, contact the store you bought from.")+'</p>';}
  return;
 }
 const form=document.querySelector("#orderTrackForm"),button=document.querySelector("#trackSubmit");
 form.onsubmit=async e=>{
  e.preventDefault();button.disabled=true;button.textContent="جاري البحث عن الطلب...";result.innerHTML="";
  try{result.innerHTML=orderTrackingHtml(await api("/api/public/orders/track",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(form)))}));}
  catch(err){result.innerHTML='<p class="error" role="alert">'+esc(err.message)+'</p>'}
  finally{button.disabled=false;button.textContent="عرض حالة الطلب"}
 };
}

async function policyPage(kind){
 const contact=await getSupportContact();
 const lang=getLanguage()==="en"?"en":"ar";
 shell(legalPageHtml(kind,{lang,contact}));
 const titles={terms:["شروط الاستخدام | BAYNZO","Terms of use | BAYNZO"],privacy:["سياسة الخصوصية | BAYNZO","Privacy policy | BAYNZO"],contact:["تواصل معنا | BAYNZO","Contact us | BAYNZO"]}[kind];
 if(titles)document.title=lang==="en"?titles[1]:titles[0];
 if(kind==="contact")mountContactForm(api,lang);
 window.scrollTo(0,0);
}

async function trackStorefrontCampaign(slug,eventType){
 const code=sessionStorage.getItem("mashro3_campaign_"+slug)||"";
 if(!code)return;
 let sessionKey=sessionStorage.getItem("mashro3_campaign_session");
 if(!sessionKey){sessionKey=crypto.randomUUID();sessionStorage.setItem("mashro3_campaign_session",sessionKey)}
 try{await api("/api/public/marketing-event",{method:"POST",body:JSON.stringify({store_slug:slug,code,event_type:eventType,session_key:sessionKey})})}catch{}
}
async function storefront(slug,productId=""){
 // A storefront always keeps the merchant's own theme; seasonal styling never applies here.
 try{
  const data=await api("/api/public/store/"+encodeURIComponent(slug));
  store=data.store;products=data.products||[];cart={};clothingStore=null;
  const campaignCode=new URLSearchParams(location.search).get("ref");
  if(campaignCode&&/^[A-Z0-9]{8,24}$/i.test(campaignCode))sessionStorage.setItem("mashro3_campaign_"+slug,campaignCode.toUpperCase());
  await trackStorefrontCampaign(slug,"visit");
  renderStore();
  if(productId){
   const linkedProduct=products.find(x=>x.id===productId);
   /* A shared product link opens the same product page the storefront itself
      opens, so a link to a clothing store lands on the rack's product page and a
      link to any other store lands on the grid's, as it always did. */
   if(linkedProduct){if(clothingStore)clothingStore.openProduct(linkedProduct.id);else showProductDetails(linkedProduct,null)}
  }
  const restoreToken=new URLSearchParams(location.search).get("restore");
  if(restoreToken)restoreCartFromLink(restoreToken);
 }catch(error){
  shell('<main class="auth"><a class="brand" href="/"><img class="brand-icon" src="/baynzo-mark.svg" alt="BAYNZO crowned bat">BAYNZO<span>.</span></a><div class="card"><h2>المتجر غير متاح</h2><p class="muted">'+esc(error.message)+'</p><a class="btn" href="/">العودة للرئيسية</a></div></main>');
 }
}

/* Release watcher: notify users when a newer web build is live. */
(function initReleaseWatcher(){
 let currentRelease="";
 let notice=null;
 const labels=()=>getLanguage()==="ar"
  ?{title:"تحديث جديد جاهز",detail:"تم نشر تحسينات جديدة للمنصة.",action:"عرض التحديث",reload:"تحديث الآن",close:"لاحقًا"}
  :{title:"Update available",detail:"A newer version of the platform is ready.",action:"View update",reload:"Update now",close:"Later"};
 async function readRelease(){
  const response=await fetch("/release.json?check="+Date.now(),{cache:"no-store",credentials:"same-origin"});
  if(!response.ok)throw Error("Release check failed");
  return response.json();
 }
 function showUpdate(release){
  if(notice?.isConnected)return;
  const t=labels();
  notice=document.createElement("aside");
  notice.className="release-update";
  notice.setAttribute("role","status");
  notice.innerHTML='<span class="release-update-icon" aria-hidden="true">↻</span><span class="release-update-copy"><b>'+t.title+'</b><small>'+t.detail+' · '+String(release.version||"").slice(0,10)+'</small></span><button type="button" class="release-update-open">'+t.action+'</button><button type="button" class="release-update-dismiss" aria-label="'+t.close+'">×</button>';
  document.body.append(notice);
  notice.querySelector(".release-update-open").onclick=()=>{
   const panel=document.createElement("div");
   panel.className="release-update-backdrop";
   panel.innerHTML='<section class="release-update-dialog" role="dialog" aria-modal="true" aria-labelledby="releaseUpdateTitle"><button class="release-update-x" aria-label="'+t.close+'">×</button><span class="release-update-emblem">✦</span><h2 id="releaseUpdateTitle">'+t.title+'</h2><p>'+t.detail+'</p><small>Version '+String(release.version||"").slice(0,12)+'</small><button class="release-update-confirm" type="button">'+t.reload+'</button></section>';
   document.body.append(panel);
   const close=()=>panel.remove();
   panel.querySelector(".release-update-x").onclick=close;
   panel.addEventListener("click",e=>{if(e.target===panel)close()});
   panel.querySelector(".release-update-confirm").onclick=()=>location.reload();
  };
  notice.querySelector(".release-update-dismiss").onclick=()=>notice.remove();
 }
 async function check(first=false){
  try{
   const release=await readRelease();
   if(!release.version)return;
   if(!currentRelease){currentRelease=release.version;return;}
   if(release.version!==currentRelease)showUpdate(release);
  }catch{}
 }
 check(true);
 window.setInterval(()=>check(false),60000);
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)check(false)});
})();

const path=location.pathname;
if(path!=="/admin"&&path!=="/support-agent"&&path!=="/dashboard"&&path!=="/login"&&!path.startsWith("/s/"))trackAcquisitionEvent("page_view");
if(path==="/register")trackAcquisitionEvent("signup_page_view");
if(path==="/")landing();
else if(path==="/login")authPage("login");
else if(path==="/register")authPage("register");
else if(path==="/dashboard")dashboard();
else if(path==="/admin")admin();
else if(path==="/support-agent")supportAgentPortal();
else if(path==="/track")orderTrackingPage();
else if(path==="/terms")policyPage("terms");
else if(path==="/privacy")policyPage("privacy");
else if(path==="/contact")policyPage("contact");
else if(path.startsWith("/s/")){const storePath=decodeURIComponent(path.slice(3)).split("/").filter(Boolean);storefront(storePath[0]||"",storePath[1]==="p"?(storePath[2]||""):"");}
else landing();


async function supportAgentPortal(){
 const renderLogin=(error="")=>{
  shell('<main class="support-agent-shell"><section class="card support-agent-login"><a class="brand baynzo-brand" href="/"><img class="brand-icon" src="/baynzo-mark.svg" alt="BAYNZO"><span class="brand-word">BAYNZO</span></a><div class="eyebrow">SUPPORT STAFF</div><h1>دخول موظف الدعم</h1><p class="muted">استخدم بيانات الدخول المخصصة لحساب الدعم.</p>'+(error?'<p class="error" role="alert">'+esc(error)+'</p>':'')+'<form id="supportAgentLogin"><div class="field"><label for="supportAgentEmail">البريد الإلكتروني</label><input id="supportAgentEmail" name="email" type="email" autocomplete="username" required></div><div class="field"><label for="supportAgentPassword">كلمة المرور</label><input id="supportAgentPassword" name="password" type="password" autocomplete="current-password" required></div><button class="btn" type="submit">تسجيل الدخول</button><p id="supportAgentLoginStatus" class="muted small" role="status"></p></form></section></main>');
  const form=document.querySelector("#supportAgentLogin");
  form.onsubmit=async e=>{e.preventDefault();const button=form.querySelector("button"),status=form.querySelector("#supportAgentLoginStatus");button.disabled=true;status.textContent="جاري التحقق...";try{await api("/api/support/auth/login",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(form)))});await loadPortal()}catch(err){status.className="error small";status.textContent=serverMessage(err);button.disabled=false}};
 };
 const loadPortal=async()=>{
  let me;try{me=await api("/api/support/auth/me")}catch{return renderLogin()}
  shell('<main class="support-agent-shell"><header class="support-agent-header"><div><a class="brand baynzo-brand" href="/"><img class="brand-icon" src="/baynzo-mark.svg" alt="BAYNZO"><span class="brand-word">BAYNZO</span></a><div class="eyebrow">CUSTOMER SUPPORT</div><h1>مركز خدمة العملاء</h1><p class="muted small">مرحبًا '+esc(me.user?.name||"موظف الدعم")+' — صلاحيات محدودة للدعم فقط.</p></div><button class="btn ghost" id="supportAgentLogout" type="button">تسجيل الخروج</button></header><div class="support-agent-layout"><section class="card support-agent-list-panel"><div class="content-head"><div><h2>المحادثات</h2><p class="muted small">تذاكر العملاء المسموح لك بمتابعتها.</p></div><button class="btn secondary small" id="supportAgentRefresh" type="button">تحديث</button></div><input id="supportAgentSearch" type="search" placeholder="ابحث عن تذكرة أو عميل" aria-label="بحث في تذاكر الدعم"><div id="supportAgentTickets" class="support-ticket-list">جاري تحميل التذاكر...</div></section><section class="card support-agent-conversation-panel"><div id="supportAgentConversation" class="muted">اختر محادثة لعرضها والرد عليها.</div></section></div><p class="support-agent-boundary">حساب الدعم لا يملك صلاحية الإعدادات أو المدفوعات أو الأسعار أو حذف المحادثات أو استرجاعها أو حظرها.</p></main>');
  const root=document.querySelector(".support-agent-shell");let activeTicket="";
  root.querySelector("#supportAgentLogout").onclick=async()=>{try{await api("/api/support/auth/logout",{method:"POST",body:"{}"})}finally{renderLogin()}};
  const list=root.querySelector("#supportAgentTickets"),search=root.querySelector("#supportAgentSearch"),conversation=root.querySelector("#supportAgentConversation");
  const loadTickets=async()=>{list.innerHTML='<p class="muted">جاري تحميل التذاكر...</p>';try{const q=search.value.trim(),data=await api("/api/admin/support"+(q?"?q="+encodeURIComponent(q):""));list.innerHTML=(data.tickets||[]).map(t=>'<button type="button" class="card support-ticket" data-agent-ticket="'+esc(t.id)+'"><span class="pill '+(t.priority==="urgent"?"red":t.priority==="high"?"trial-pill":"")+'">'+esc(String(t.priority||"normal").toUpperCase())+'</span><b>'+esc(t.subject)+'</b><small>'+esc(t.store_name)+' · '+esc(t.owner_name)+'</small><small>'+esc(({open:"مفتوحة",in_progress:"قيد العمل",waiting_customer:"بانتظار العميل",resolved:"تم الحل"})[t.status]||t.status)+'</small><p class="muted small">'+esc(t.last_message||"")+'</p></button>').join("")||'<div class="empty">لا توجد تذاكر دعم.</div>';list.querySelectorAll("[data-agent-ticket]").forEach(b=>b.onclick=()=>openTicket(b.dataset.agentTicket))}catch(e){list.innerHTML='<p class="error">'+esc(e.message)+'</p>'}};
  const openTicket=async id=>{activeTicket=id;conversation.innerHTML='<p class="muted">جاري فتح المحادثة...</p>';try{const data=await api("/api/admin/support/"+encodeURIComponent(id)),t=data.ticket;conversation.innerHTML='<section class="support-chat"><div class="content-head"><div><div class="eyebrow">'+esc(t.store_name)+' · '+esc(t.owner_name)+'</div><h2>'+esc(t.subject)+'</h2><small class="muted">'+esc(t.owner_email)+' · '+esc(t.category)+'</small></div><span class="pill">'+esc(t.status)+'</span></div><section class="card support-agent-request"><b>طلب موافقة الإدارة</b><p class="muted small">موظف الدعم يرسل طلبًا فقط. لا يتغير الحساب أو الاشتراك إلا بعد موافقة الأدمن.</p><form id="supportAgentOwnerRequest"><div class="field"><label>نوع الطلب</label><select name="request_type" required><option value="suspend_account">طلب إيقاف الحساب</option><option value="renew_subscription">طلب تجديد الباقة</option></select></div><div class="field"><label>سبب الطلب (إلزامي)</label><textarea name="reason" rows="2" maxlength="2000" minlength="5" required placeholder="اكتب سببًا واضحًا ومحددًا..."></textarea></div><button class="btn secondary" type="submit">إرسال طلب للمراجعة</button><p class="muted small" id="supportAgentOwnerRequestStatus" role="status"></p></form></section><div class="support-messages">'+(data.messages||[]).map(m=>'<article class="support-message '+(m.sender_type==="customer"?"theirs":"mine")+'"><small>'+(m.sender_type==="customer"?"العميل":"الدعم")+' · '+new Date(m.created_at+"Z").toLocaleString(getLanguage()==="ar"?"ar-EG":"en-GB")+'</small><p>'+esc(displaySupportMessage(m.message))+'</p>'+(m.reply_to_id?'<small class="muted">رد على رسالة سابقة</small>':'')+'</article>').join("")+'</div><form id="supportAgentReply"><div class="field"><label>الرد على العميل</label><textarea name="message" rows="3" maxlength="3000" placeholder="اكتب ردًا واضحًا ومهنيًا..."></textarea></div><div class="field"><label>حالة التذكرة</label><select name="status"><option value="open" '+(t.status==="open"?"selected":"")+'>مفتوحة</option><option value="in_progress" '+(t.status==="in_progress"?"selected":"")+'>قيد العمل</option><option value="waiting_customer" '+(t.status==="waiting_customer"?"selected":"")+'>بانتظار العميل</option><option value="resolved" '+(t.status==="resolved"?"selected":"")+'>تم الحل</option></select></div><button class="btn" type="submit">حفظ وإرسال</button><p id="supportAgentReplyStatus" class="muted small" role="status"></p></form></section>';const ownerRequestForm=conversation.querySelector("#supportAgentOwnerRequest");ownerRequestForm.onsubmit=async e=>{e.preventDefault();const button=ownerRequestForm.querySelector("button"),status=ownerRequestForm.querySelector("#supportAgentOwnerRequestStatus"),values=Object.fromEntries(new FormData(ownerRequestForm));button.disabled=true;status.textContent="جاري إرسال الطلب...";try{const result=await api("/api/support/requests",{method:"POST",body:JSON.stringify({...values,ticket_id:id})});status.className="success small";status.textContent="تم إرسال الطلب وهو معلق لحين مراجعة الأدمن. رقم الطلب: "+result.request.id;ownerRequestForm.reset()}catch(err){status.className="error small";status.textContent=serverMessage(err)}finally{button.disabled=false}};const form=conversation.querySelector("#supportAgentReply");form.onsubmit=async e=>{e.preventDefault();const values=Object.fromEntries(new FormData(form));if(!values.message.trim()&&!values.status)return;const button=form.querySelector("button"),status=form.querySelector("#supportAgentReplyStatus");button.disabled=true;try{await api("/api/admin/support/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify({message:values.message,status:values.status})});await openTicket(id);await loadTickets()}catch(err){status.className="error small";status.textContent=serverMessage(err);button.disabled=false}}}catch(e){conversation.innerHTML='<p class="error">'+esc(e.message)+'</p>'}};
  root.querySelector("#supportAgentRefresh").onclick=loadTickets;search.oninput=loadTickets;await loadTickets();
 };
 await loadPortal();
}

async function showAdminAI(){
 const panel=document.querySelector(".admin-console .content");if(!panel)return;
 panel.innerHTML='<div class="content-head"><div><div class="eyebrow">BAYNZO INTELLIGENCE</div><h2>مساعد BAYNZO AI</h2><p class="muted small">مساعد إداري متصل بـ Cloudflare Workers AI ويستند إلى قاعدة المعرفة المنشورة. يقدّم تحليلات واقتراحات ولا ينفذ تغييرات على بيانات المنصة.</p></div><button class="btn secondary" id="khofashAiClear">محادثة جديدة</button></div><section class="card" style="margin-bottom:16px"><div class="content-head"><div><div class="eyebrow">SHARED DAILY AI ALLOWANCE</div><h3>رصيد الاستخدام المشترك</h3><p class="muted small">عداد واحد لاستخدامك واستخدام العملاء من مركز المساعدة. يتجدد يوميًا.</p></div><button class="btn secondary small" id="khofashAiUsageRefresh">تحديث العداد</button></div><div class="grid2"><div class="stat"><small>المتبقي اليوم</small><b id="khofashAiRemaining">—</b></div><div class="stat"><small>المستخدم اليوم</small><b id="khofashAiUsed">—</b></div></div><p class="muted small" id="khofashAiReset">جاري تحميل الرصيد...</p></section><section class="card khofash-ai-shell"><div id="khofashAiMessages" class="khofash-ai-messages" aria-live="polite"></div><form id="khofashAiForm" class="khofash-ai-form"><textarea name="message" rows="3" maxlength="4000" required placeholder="اسأل عن تشغيل المنصة أو العملاء أو الاشتراكات أو التقارير..."></textarea><div class="content-head"><small class="muted">لا ترسل كلمات مرور أو بيانات سرية.</small><button class="btn" type="submit">إرسال السؤال</button></div><p id="khofashAiStatus" class="muted small" role="status"></p></form></section>';
 const box=panel.querySelector("#khofashAiMessages"),form=panel.querySelector("#khofashAiForm"),status=panel.querySelector("#khofashAiStatus");
 const refreshUsage=async()=>{try{const data=await api("/api/admin/ai");const usage=data.usage||{};panel.querySelector("#khofashAiRemaining").textContent=Number(usage.remaining??0).toLocaleString("en-US");panel.querySelector("#khofashAiUsed").textContent=Number(usage.used??0).toLocaleString("en-US")+" / "+Number(usage.limit??150).toLocaleString("en-US");panel.querySelector("#khofashAiReset").textContent="يتجدد يوميًا عند "+String(usage.resetAt||"00:00 UTC")+" · الرصيد مشترك بين الإدارة والعملاء.";}catch(e){panel.querySelector("#khofashAiReset").textContent="تعذر تحميل عداد الاستخدام حاليًا."}};
 panel.querySelector("#khofashAiUsageRefresh").onclick=refreshUsage;refreshUsage();
 let messages=[],busy=false;
 const add=(role,content)=>{const item=document.createElement("article");item.className="khofash-ai-message "+(role==="user"?"user":"assistant");const label=document.createElement("small");label.textContent=role==="user"?"أنت":"BAYNZO AI";const body=document.createElement("p");body.textContent=content;item.append(label,body);box.append(item);box.scrollTop=box.scrollHeight};
 add("assistant","أهلًا بيك. أقدر أساعدك في فهم بيانات وتشغيل المنصة واقتراح خطوات عملية اعتمادًا على قاعدة المعرفة المتاحة.");
 panel.querySelector("#khofashAiClear").onclick=()=>{messages=[];box.innerHTML="";status.textContent="";add("assistant","بدأنا محادثة جديدة. اسألني عن أي جانب من إدارة BAYNZO ADMIN.")};
 form.onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  const input=form.elements.message,content=input.value.trim();if(!content)return;
  messages.push({role:"user",content});add("user",content);input.value="";busy=true;
  const button=form.querySelector("button[type=submit]");button.disabled=true;status.textContent="جاري التفكير...";
  try{
   const result=await api("/api/admin/ai",{method:"POST",body:JSON.stringify({messages})});
   const answer=String(result.answer||"لم تصل إجابة.");messages.push({role:"assistant",content:answer});add("assistant",answer);status.textContent="متصل عبر Cloudflare Workers AI";refreshUsage();
  }catch(err){messages.pop();add("assistant",err.status===429?"الخدمة متوقفة مؤقتًا حاليًا. ستعود تلقائيًا بعد تجدد الرصيد.":"تعذر الاتصال بالمساعد حاليًا. حاول مرة أخرى بعد قليل.");status.textContent="";refreshUsage()}
  finally{busy=false;button.disabled=false;input.focus()}
 };
 form.elements.message.focus();
}
