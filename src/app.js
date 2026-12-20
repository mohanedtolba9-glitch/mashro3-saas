const app=document.querySelector("#app");
const $=s=>document.querySelector(s);
const money=n=>new Intl.NumberFormat("ar-EG",{style:"currency",currency:"EGP",maximumFractionDigits:0}).format(n||0);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function api(url,opts={}){const r=await fetch(url,{credentials:"same-origin",headers:{"Content-Type":"application/json",...(opts.headers||{})},...opts});let d={};try{d=await r.json()}catch{}if(!r.ok){const error=Error(d.error||"Something went wrong");error.status=r.status;throw error}return d}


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
function themeOptionsMarkup(planCode,selected){
 const rank=planRank[planCode]??0;
 return ["free","starter","pro","business"].map(tier=>'<optgroup label="'+({free:"Free themes",starter:"Starter themes",pro:"Pro themes",business:"Business themes"}[tier])+'">'+themeCatalog.filter(t=>t.tier===tier).map(t=>'<option value="'+t.id+'" '+(selected===t.id?"selected":"")+' '+(planRank[t.tier]>rank?"disabled":"")+'>'+ (planRank[t.tier]>rank?"🔒 "+t.label+" · ":"")+t.name+(planRank[t.tier]>rank?" — upgrade required":"")+'</option>').join("")+'</optgroup>').join("");
}
function planMark(code){return '<span class="plan-mark plan-mark-'+esc(code)+'" aria-label="'+esc(code)+'">'+({free:"◇",starter:"✦",pro:"♛",business:"⬡"}[code]||"◇")+'</span>'}

const getLanguage=()=>localStorage.getItem("mashro3_language")||(location.pathname.startsWith("/admin")?"ar":"en");
const languageControl=()=>`<button id="languageToggle" class="language-toggle" type="button">${getLanguage()==="en"?"العربية":"English"}</button>`;
const translations={
 "Your business. Under control.":"عملك تحت السيطرة","Run your store.":"أدر متجرك.","Grow your business.":"وطوّر تجارتك.","Manage products, receive orders and track your store from one elegant dashboard. Start with a 30-day free trial, then continue from EGP 99/month by default. Your account price can be adjusted by the platform administrator.":"أدر المنتجات واستقبل الطلبات وتابع متجرك من لوحة تحكم واحدة. ابدأ مجانًا وتوسع حسب احتياجك.",
 "Features":"المميزات","Pricing":"الأسعار","Sign in":"تسجيل الدخول","Start for free":"ابدأ مجانًا","Create your store →":"أنشئ متجرك ←","Create your account":"أنشئ حسابك","Welcome back":"مرحبًا بعودتك","Full name":"الاسم بالكامل","Email address":"البريد الإلكتروني","Password":"كلمة المرور","Create account":"إنشاء الحساب","Products":"المنتجات","Orders":"الطلبات","Overview":"نظرة عامة","Store settings":"إعدادات المتجر","View storefront ↗":"عرض المتجر ↗","Store dashboard":"لوحة تحكم المتجر","Total orders":"إجمالي الطلبات","New orders":"الطلبات الجديدة","Active products":"المنتجات النشطة","Order value":"قيمة الطلبات","Add product":"+ إضافة منتج","Manage the products displayed in your store.":"أدر المنتجات المعروضة في متجرك.","Plan pricing":"أسعار الباقات","Store accounts":"حسابات المتاجر","Platform overview":"نظرة عامة على المنصة","Platform control":"إدارة المنصة","Subscription plan pricing":"أسعار باقات الاشتراك","Store / Owner":"المتجر / المالك","Status":"الحالة","Actions":"الإجراءات","Renew 30 days":"تجديد 30 يومًا","Subscription ends":"انتهاء الاشتراك","Language":"اللغة","Monthly orders":"الطلبات الشهرية","Products limit":"حد المنتجات","Starter":"أساسية","Pro":"احترافية","Business":"أعمال",
 "Store unavailable":"المتجر غير متاح",
 "بيانات التوصيل والدفع":"Delivery and payment details","اكتب بياناتك عشان المتجر يقدر يوصلك الطلب.":"Enter your details so the store can deliver your order.","الخطوة الأخيرة":"Final step","الاسم بالكامل *":"Full name *","رقم الموبايل الأساسي *":"Primary phone number *","رقم احتياطي (اختياري)":"Alternative phone (optional)","المحافظة *":"Governorate *","المنطقة / المدينة *":"District / city *","العنوان بالتفصيل ورقم العقار والدور *":"Full address, building and floor *","تحديد موقعي تلقائيًا":"Use my current location","اختياري — تقدر تكمل العنوان يدويًا":"Optional — you can enter your address manually","ملاحظات للمتجر (اختياري)":"Notes for the store (optional)","طريقة الدفع *":"Payment method *","الدفع عند الاستلام":"Cash on delivery","ادفع بعد وصول الطلب":"Pay when your order arrives","تحويل عبر واتساب":"Transfer via WhatsApp","تواصل مع المتجر لتأكيد التحويل":"Contact the store to confirm the transfer","تأكيد الطلب":"Place order","تم استلام طلبك":"Order received","طلبك وصل للمتجر بنجاح":"Your order has been sent to the store","المتجر الرسمي":"Official store","تجربة تسوق سهلة وآمنة":"Easy and secure shopping","السلة":"Cart","تشكيلة المتجر":"Store collection","اختار اللي محتاجه":"Browse products","منتج متاح":"products available","أضف للسلة +":"Add to cart +","إتمام الطلب":"Checkout","حالة الدفع":"Payment status","اسم العميل":"Customer name","رقم الهاتف الأساسي":"Primary phone number","رقم احتياطي":"Alternate phone","المحافظة والمنطقة":"Governorate and district","عنوان التوصيل":"Delivery address","طريقة الدفع":"Payment method","فتح موقع العميل على الخريطة ↗":"Open customer location on map ↗","تحديث حالة الطلب":"Update order status","مراسلة العميل واتساب":"Message customer on WhatsApp","لا توجد طلبات حتى الآن.":"No orders yet.","جاري إرسال الطلب...":"Submitting order...","العودة للمتجر":"Return to store","متاح":"Available","وصلت للكمية المتاحة من المنتج":"You have reached the available stock for this product","30-day free trial":"تجربة مجانية لمدة 30 يومًا",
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
translations["Grace period"]="فترة السماح";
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
translations["Start 30-day trial"]="ابدأ تجربة 30 يومًا";
translations["Start 30-day trial →"]="ابدأ تجربة 30 يومًا ←";
translations["Manage products, receive orders and track your store from one elegant dashboard. Start with a 30-day free trial, then continue from EGP 99/month by default. Your account price can be adjusted by the platform administrator."]="أدر المنتجات واستقبل الطلبات وتابع متجرك من لوحة تحكم واحدة. ابدأ بتجربة مجانية لمدة 30 يومًا، وبعدها يبدأ السعر الافتراضي من 99 جنيهًا شهريًا، ويمكن للإدارة تعديل سعر حسابك.";
translations["30-day free trial"]="تجربة مجانية لمدة 30 يومًا";
translations["Your first 30 days are completely free. This is a trial, not a permanent free plan."]="أول 30 يومًا مجانية بالكامل. هذه فترة تجربة وليست باقة مجانية دائمة.";
translations["After it ends, a five-day grace period applies."]="بعد انتهاء التجربة، تبدأ مهلة سماح مدتها خمسة أيام.";
 translations["After the trial, the default price is EGP 99/month (your assigned price may vary). A five-day grace period applies."]="بعد انتهاء التجربة، السعر الافتراضي 99 جنيهًا شهريًا (وقد يختلف السعر المخصص لحسابك). وتُطبق مهلة سماح خمسة أيام.";
translations["NIGHTSHIFT · SECURE COMMAND"]="نايت شيفت · مركز تحكم آمن";
translations["Own the platform."]="تحكم في منصتك بالكامل.";
translations["One command center for every store, subscription and customer experience."]="مركز واحد لإدارة كل متجر واشتراك وتجربة عميل.";
translations["CONTROL SYSTEM ONLINE"]="نظام التحكم يعمل";
translations["SUPER ADMIN ACCESS"]="صلاحية المدير الأعلى";
translations["COMMAND MENU"]="قائمة التحكم";
translations["SYSTEM OVERVIEW"]="نظرة عامة على النظام";
translations["The Trial gives each new store 30 days at no cost. It is not a permanent Free tier. Every subscription runs for 30 days, followed by a five-day grace period. Paid plan changes use the secure KHOFASH checkout; requests reach the administrator after payment verification."]="تمنح التجربة كل متجر جديد 30 يومًا دون تكلفة. هذه ليست باقة مجانية دائمة. مدة كل اشتراك 30 يومًا تليها مهلة سماح خمسة أيام. الدفع الإلكتروني غير مربوط حاليًا.";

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
 "Set public pricing and descriptions. The first 30 days are a trial period, not a permanent free plan.":"حدد أسعار الباقات وأوصافها. أول 30 يومًا فترة تجريبية وليست باقة مجانية دائمة.",
 "30-day free trial":"تجربة مجانية لمدة 30 يومًا",
 "Trial label":"اسم التجربة",
 "Plan name":"اسم الباقة",
 "Trial price (EGP)":"سعر التجربة (جنيه)",
 "Monthly price (EGP)":"السعر الشهري (جنيه)",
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
 "Subscription ends":"انتهاء الاشتراك",
 "Actions · monthly price":"الإجراءات · السعر الشهري",
 "EGP / month":"جنيه / شهريًا",
 "Renew 30 days":"تجديد 30 يومًا",
 "Suspend":"إيقاف",
 "Activate":"تفعيل",
 "Remove":"حذف",
 "The Trial gives each new store 30 days at no cost. It is not a permanent Free tier. Every subscription runs for 30 days, followed by a five-day grace period. Paid plan changes use the secure KHOFASH checkout; requests reach the administrator after payment verification.":"تمنح التجربة كل متجر جديد 30 يومًا مجانًا، وليست باقة مجانية دائمة. مدة الاشتراك 30 يومًا تليها مهلة سماح خمسة أيام. تغيير الباقات المدفوعة يتم عبر بوابة KHOFASH الآمنة، ويصل طلب الموافقة للإدارة بعد التحقق من الدفع.",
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
 "Open MASHRO3 assistant":"افتح مساعد MASHRO3",
 "MASHRO3 assistant":"مساعد MASHRO3",
 "We're here to help":"موجودين لمساعدتك",
 "Close":"إغلاق",
 "Your name (optional)":"اسمك (اختياري)",
 "Email for our reply (optional)":"بريدك للرد عليك (اختياري)",
 "Hello 👋 Ask about plans, subscriptions, or anything about the platform.":"أهلًا بيك 👋 اسأل عن الباقات أو الاشتراك أو أي حاجة تخص المنصة.",
 "Type your question...":"اكتب سؤالك هنا...",
 "Support on WhatsApp":"واتساب الدعم",
 "You":"أنت",
 "Assistant":"المساعد",
 "Customer support":"خدمة العملاء"
});


/* Complete Arabic-to-English labels for screens rendered after login and in checkout. */
Object.assign(translations,{
 "افتح مساعد MASHRO3":"Open MASHRO3 assistant","مساعد MASHRO3":"MASHRO3 assistant","موجودين لمساعدتك":"We're here to help","اسمك (اختياري)":"Your name (optional)","بريدك للرد عليك (اختياري)":"Email for our reply (optional)","أهلًا بيك 👋 اسأل عن الباقات أو الاشتراك أو أي حاجة تخص المنصة.":"Hello 👋 Ask about plans, subscriptions, or anything about the platform.","اكتب سؤالك هنا...":"Type your question...","المساعد الآلي يحوّل الأسئلة غير المؤكدة لخدمة العملاء":"The automated assistant forwards uncertain questions to customer support","واتساب الدعم":"Support on WhatsApp","أنت":"You","المساعد":"Assistant","خدمة العملاء":"Customer support","زائر الموقع":"Website visitor","تعذر إرسال الرسالة الآن. جرّب مرة أخرى بعد قليل.":"Unable to send your message right now. Please try again shortly.",
 "نسيت كلمة المرور؟ عندك كود استعادة من إدارة المنصة؟":"Forgot your password? Have a recovery code from platform support?","تواصل مع إدارة المنصة واطلب كود استعادة لحساب متجرك. الكود صالح لمدة 15 دقيقة ويستخدم مرة واحدة.":"Contact platform support to request a recovery code for your store account. The code is valid for 15 minutes and can only be used once.","البريد الإلكتروني للحساب":"Account email address","كود الاستعادة المكوّن من 8 أرقام":"8-digit recovery code","كلمة المرور الجديدة (10 أحرف على الأقل)":"New password (at least 10 characters)","تغيير كلمة المرور":"Change password","جاري التحقق...":"Verifying...","تم إرسال طلب الباقة للإدارة.":"Your plan request has been sent to the administrator.","تم تحديث كلمة المرور.":"Password updated.",
 "اشتراك المتجر متوقف مؤقتًا":"Store subscription temporarily suspended","المتجر ":"Store "," متوقف لحين مراجعة طلب التجديد. يمكنك إرسال إثبات التحويل من هنا.":" is paused while the renewal request is reviewed. You can submit your transfer proof here.","انتهى الاشتراك في: ":"Subscription ended on: ","طلب تجديد الاشتراك":"Request subscription renewal","تسجيل الخروج":"Sign out",
 "أهلًا بيك في MASHRO3 👋":"Welcome to MASHRO3 👋","دي لوحة التحكم الخاصة بمتجرك. هنمشي مع بعض على أهم الأجزاء عشان تبدأ بسرعة.":"This is your store dashboard. We'll walk through the key sections to help you get started.","أضف منتجاتك":"Add your products","من قسم المنتجات اضغط إضافة منتج، واكتب الاسم والسعر والكمية والوصف والصورة. تقدر تعدّل أو تحذف المنتج بعد كده.":"Open Products, select Add product, and enter its name, price, quantity, description, and image. You can edit or delete it later.","تابع طلبات العملاء":"Track customer orders","أي طلب يوصلك من واجهة متجرك هيظهر هنا. راجع بيانات العميل والعنوان وطريقة الدفع، وحدّث حالة الطلب أول بأول.":"Orders placed through your storefront appear here. Review customer details, address, and payment method, then keep the order status up to date.","جهّز واجهة متجرك":"Set up your storefront","من إعدادات المتجر غيّر الاسم والرابط والوصف ورقم واتساب ورسوم التوصيل والثيم المتاح في باقتك.":"In Store settings, update your name, URL, description, WhatsApp number, delivery fee, and the theme available on your plan.","شارك رابط متجرك واعرف باقتك":"Share your store and review your plan","انسخ رابط المتجر وشاركه مع العملاء. ومن صفحة الباقات والمميزات تقدر تقارن حدود ومميزات كل باقة.":"Copy your store link and share it with customers. Compare plan limits and features on the Plans page.","دليل البداية":"Getting started guide","تخطي الدليل":"Skip guide","ابدأ استخدام متجرك":"Start using your store","التالي":"Next",
 "جاري تحميل الباقات وطلباتك...":"Loading plans and your requests...","غير محدود":"Unlimited","غير محدد":"Not specified","قيد المراجعة":"Under review","تمت الموافقة":"Approved","مرفوض":"Rejected","الباقات ومميزاتها":"Plans and features","اختار الباقة المناسبة وابعث طلب تغيير للإدارة من نفس الصفحة.":"Choose a plan and send a change request to the administrator from this page.","عندك طلب تغيير باقة قيد المراجعة. هتقدر تبعت طلب جديد بعد ما الإدارة تراجع الطلب الحالي.":"You have a plan-change request under review. You can send another request after the current one has been reviewed.","عندك عملية دفع غير مكتملة":"You have an incomplete payment","الباقة: ":"Plan: ","المبلغ: ":"Amount: ","استكمال الدفع":"Continue payment","باقتك الحالية":"Your current plan","باقة متاحة":"Available plan","عدد المنتجات: ":"Products: ","الطلبات شهريًا: ":"Monthly orders: ","الثيمات: ":"Themes: ","إدارة المخزون: ":"Inventory management: ","التحليلات: ":"Analytics: ","التخصيص: ":"Customization: ","الدعم: ":"Support: ","أساسية":"Basic","متقدمة":"Advanced","أساسي":"Basic","متقدم":"Advanced","كامل":"Full","أولوية":"Priority","عادي":"Standard","تجربة 30 يومًا":"30-day trial","تواصل مع الإدارة":"Contact administration","تجربة مجانية لأول 30 يومًا وليست باقة مجانية دائمة.":"Free for the first 30 days; this is not a permanent free plan.","اشتراك لمدة 30 يومًا":"30-day subscription","مهلة سماح 5 أيام":"5-day grace period","اطلب هذه الباقة":"Request this plan","متابعة طلبات تغيير الباقة":"Plan change request history","تغيير الباقة لا يتم إلا بعد مراجعة الإدارة والموافقة على الطلب.":"Plan changes take effect only after administrative review and approval.","تعذر تحميل الباقات أو طلبات التغيير: ":"Unable to load plans or change requests: ",
 "تأكيد اختيار الباقة":"Confirm plan selection","الباقة المختارة: ":"Selected plan: ","المبلغ المطلوب: ":"Amount due: ","هتنتقل لموقع الدفع الآمن، والمبلغ هيكون محدد تلقائيًا ومش هتقدر تغيره. طلب تغيير الباقة هيوصل للإدارة بعد تأكيد التحويل.":"You will be redirected to the secure payment site. The amount will be prefilled and cannot be changed. Your plan-change request will reach the administrator after the transfer is confirmed.","دي باقة بدون رسوم، وهيتبعت طلبها للإدارة مباشرة.":"This plan has no fee; your request will be sent directly to the administrator.","ملاحظة (اختياري)":"Note (optional)","اكتب أي تفاصيل تحب توضحها":"Add any details you would like to share","الانتقال للدفع":"Proceed to payment","إرسال طلب الباقة":"Send plan request","جاري تجهيز رابط الدفع...":"Preparing payment link...","جاري إرسال الطلب...":"Sending request...","تم إرسال طلب الباقة للإدارة.":"Your plan request has been sent to the administrator.",
 "جاري تحميل بيانات الاشتراك...":"Loading subscription details...","الاشتراك والتجديد":"Subscription and renewal","تابع اشتراك متجرك وابعث طلب التجديد من هنا.":"Track your store subscription and request renewal here.","اشتراكك الحالي":"Your current subscription","السعر الشهري":"Monthly price","حالة الاشتراك":"Subscription status","تاريخ الانتهاء: ":"End date: ","طرق الدفع المتاحة:":"Available payment methods:","محفظة الموبايل: ":"Mobile wallet: ","غير متاحة":"Unavailable","غير متاح":"Unavailable","آخر طلب تجديد":"Latest renewal request","لا توجد طلبات تجديد سابقة.":"No previous renewal requests.","تعذر تحميل بيانات الاشتراك: ":"Unable to load subscription details: ",
 "الطلبات":"Orders","كل بيانات العميل والعنوان والدفع وتفاصيل المنتجات.":"Customer, address, payment, and product details.","تحديث":"Refresh","اسم العميل":"Customer name","رقم الهاتف الأساسي":"Primary phone number","رقم احتياطي":"Alternate phone","المحافظة والمنطقة":"Governorate and district","عنوان التوصيل":"Delivery address","المنتجات":"Products","طريقة الدفع":"Payment method","حالة الدفع":"Payment status","ملاحظات":"Notes","فتح موقع العميل على الخريطة ↗":"Open customer location on map ↗","تحديث حالة الطلب":"Update order status","مراسلة العميل واتساب":"Message customer on WhatsApp","لا توجد طلبات حتى الآن.":"No orders yet.","إعدادات المتجر":"Store settings","اسم المتجر":"Store name","رابط المتجر":"Store URL","وصف المتجر":"Store description","رقم التواصل":"Contact number","رقم واتساب لاستقبال استفسارات ودفع العملاء":"WhatsApp number for customer questions and payments","ثيم واجهة المتجر":"Storefront theme","الثيمات الأعلى تظهر مقفولة، ويمكن فتحها بالترقية إلى الباقة المطلوبة.":"Higher-tier themes are locked and can be unlocked by upgrading your plan.","تعليمات التحويل للعميل":"Transfer instructions for customers","اسم المحفظة أو البنك وطريقة التحويل":"Wallet or bank name and transfer instructions","رسوم التوصيل (جنيه)":"Delivery fee (EGP)","حفظ الإعدادات":"Save settings",
 "المتجر غير متاح":"Store unavailable","العودة للرئيسية":"Back to home",
 "متاح":"Available","لا توجد منتجات متاحة حاليًا.":"No products are currently available.","تجربة تسوق سهلة وآمنة":"Easy and secure shopping","المتجر الرسمي":"Official store","تشكيلة المتجر":"Store collection","اختار اللي محتاجه":"Browse products","أضف للسلة +":"Add to cart +","منتج متاح":"products available","وصلت للكمية المتاحة من المنتج":"You have reached the available stock for this product","سلة المشتريات":"Shopping cart","مراجعة طلبك":"Review your order","حذف":"Remove","إجمالي المنتجات":"Products subtotal","متابعة لإتمام الطلب":"Continue to checkout","الخطوة الأخيرة":"Final step","بيانات التوصيل والدفع":"Delivery and payment details","اكتب بياناتك عشان المتجر يقدر يوصلك الطلب.":"Enter your details so the store can deliver your order.","التوصيل":"Delivery","الإجمالي":"Total","الاسم بالكامل *":"Full name *","اسم المستلم":"Recipient name","رقم الموبايل الأساسي *":"Primary phone number *","01xxxxxxxxx":"01xxxxxxxxx","رقم احتياطي (اختياري)":"Alternate phone (optional)","رقم بديل للتواصل":"Alternative contact number","المحافظة *":"Governorate *","اختار المحافظة":"Select governorate","المنطقة / المدينة *":"District / city *","اختار المحافظة أولًا":"Select a governorate first","العنوان بالتفصيل ورقم العقار والدور *":"Full address, building and floor *","الشارع، رقم العمارة، الدور، علامة مميزة...":"Street, building number, floor, and nearby landmark...","تحديد موقعي تلقائيًا":"Use my current location","اختياري — تقدر تكمل العنوان يدويًا":"Optional — you can enter your address manually","ملاحظات للمتجر (اختياري)":"Notes for the store (optional)","وقت مناسب للتوصيل أو تفاصيل إضافية":"Preferred delivery time or additional details","الدفع عند الاستلام":"Cash on delivery","ادفع بعد وصول الطلب":"Pay when your order arrives","تحويل عبر واتساب":"Transfer via WhatsApp","تواصل مع المتجر لتأكيد التحويل":"Contact the store to confirm the transfer","في حالة اختيار التحويل، هتتواصل مع المتجر عبر واتساب لتأكيد طريقة الدفع.":"If you choose a transfer, contact the store on WhatsApp to confirm payment.","تأكيد الطلب":"Place order","تأكيد الطلب · ":"Place order · ","جاري إرسال الطلب...":"Submitting order...","تم استلام طلبك":"Order received","طلبك وصل للمتجر بنجاح":"Your order has been sent to the store","العودة للمتجر":"Return to store","لا توجد منتجات بعد. أضف أول منتج ليك.":"No products yet. Add your first product.","المخزون: ":"Stock: ","تعديل":"Edit","حفظ التغييرات":"Save changes","جاري حفظ التغييرات...":"Saving changes...","تم حفظ الإعدادات":"Settings saved",
 "غير مدفوع":"Unpaid","بانتظار التحويل":"Awaiting transfer","مدفوع":"Paid","مسترد":"Refunded","قيد مراجعة الدفع":"Payment under review","تم قبول التجديد":"Renewal approved","طلب التجديد مرفوض":"Renewal rejected","تعذر إرسال إشعار الإدارة":"Unable to send admin notification","طلب":"Request","طلب #":"Order #","قيد التجهيز":"Preparing","تم الشحن":"Shipped","مكتمل":"Completed","ملغي":"Cancelled","جديد":"New","مؤكد":"Confirmed",
 "مركز الدعم":"Support center","الدعم":"Support","اكتب رسالتك":"Write your message","إرسال":"Send","تم إرسال الرسالة":"Message sent","لا توجد محادثات":"No conversations","إغلاق":"Close"
});

function translateUI(){
 const lang=getLanguage(),entries=Object.entries(translations);
 const hasArabic=value=>/[\\u0600-\\u06FF]/.test(value);
 const dict={};
 for(const [key,value] of entries){
  if(typeof key!=="string"||typeof value!=="string")continue;
  const keyArabic=hasArabic(key),valueArabic=hasArabic(value);
  if(lang==="ar"){
   if(!keyArabic&&valueArabic)dict[key]=value;
   else if(keyArabic&&!valueArabic)dict[value]=key;
  }else{
   if(keyArabic&&!valueArabic)dict[key]=value;
   else if(!keyArabic&&valueArabic)dict[value]=key;
  }
 }
 const pairs=Object.entries(dict).sort((a,b)=>b[0].length-a[0].length);
 const replace=value=>{let out=String(value??"");for(const [from,to] of pairs)if(from)out=out.split(from).join(to);return out};
 const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
 let node;while(node=walker.nextNode()){const next=replace(node.nodeValue);if(next!==node.nodeValue)node.nodeValue=next}
 document.querySelectorAll("[placeholder],[title],[aria-label],[alt]").forEach(el=>{
  for(const attr of ["placeholder","title","aria-label","alt"]){const value=el.getAttribute(attr);if(value){const next=replace(value);if(next!==value)el.setAttribute(attr,next)}}
 });
 document.documentElement.lang=lang;document.documentElement.dir=lang==="ar"?"rtl":"ltr";
 document.querySelectorAll("#mashro3ChatPanel").forEach(el=>el.dir=lang==="ar"?"rtl":"ltr");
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
 const root=document.createElement("div");root.id="mashro3ChatRoot";root.innerHTML='<button class="m3-chat-launch" id="m3ChatLaunch" aria-label="افتح مساعد MASHRO3"><span class="m3-chat-orbit"></span><span class="m3-chat-glyph">✦</span><span class="m3-chat-ping"></span></button><section class="m3-chat-panel" id="m3ChatPanel" dir="rtl" hidden><header><div><b>مساعد MASHRO3</b><small>موجودين لمساعدتك</small></div><button type="button" id="m3ChatClose" aria-label="إغلاق">×</button></header><div class="m3-chat-profile" id="m3ChatProfile"><input id="m3ChatName" maxlength="80" placeholder="اسمك (اختياري)"><input id="m3ChatEmail" type="email" maxlength="160" placeholder="بريدك للرد عليك (اختياري)"></div><div class="m3-chat-body" id="m3ChatBody"><div class="m3-chat-welcome">أهلًا بيك 👋 اسأل عن الباقات أو الاشتراك أو أي حاجة تخص المنصة.</div></div><form id="m3ChatForm" class="m3-chat-form"><input name="message" maxlength="2000" placeholder="اكتب سؤالك هنا..." required><button aria-label="إرسال">➤</button></form><div class="m3-chat-foot">المساعد الآلي يحوّل الأسئلة غير المؤكدة لخدمة العملاء</div><a class="m3-chat-whatsapp" id="m3ChatWhatsapp" hidden target="_blank" rel="noopener">واتساب الدعم</a></section>';
 document.body.append(root);
 const panel=root.querySelector("#m3ChatPanel"),body=root.querySelector("#m3ChatBody"),form=root.querySelector("#m3ChatForm"),launch=root.querySelector("#m3ChatLaunch"),profile=root.querySelector("#m3ChatProfile"),whatsapp=root.querySelector("#m3ChatWhatsapp");
 const key="mashro3_public_chat_v1";let session=null,busy=false;
 try{session=JSON.parse(localStorage.getItem(key)||"null")}catch{}
 if(session)profile.hidden=true;
 const add=(sender,message)=>{const item=document.createElement("article");item.className="m3-chat-msg "+sender;const who=sender==="mine"?"أنت":sender==="bot"?"المساعد":"خدمة العملاء";item.innerHTML='<small>'+who+'</small><p>'+esc(message)+'</p>';body.append(item);body.scrollTop=body.scrollHeight};
 const draw=messages=>{body.innerHTML="";(messages||[]).forEach(m=>add(m.sender_type==="customer"?"mine":m.sender_type==="admin"?"agent":"bot",m.message));};
 const poll=async()=>{if(!session)return;try{const d=await api("/api/public/chat?chat_id="+encodeURIComponent(session.chat_id)+"&token="+encodeURIComponent(session.token));draw(d.messages)}catch(e){}};
 const loadContact=async()=>{try{const contact=await api("/api/public/support-contact");if(contact.whatsapp_url){whatsapp.href=contact.whatsapp_url;whatsapp.hidden=false}}catch(e){}};
 const send=async message=>{
  if(busy)return;busy=true;form.querySelector("button").disabled=true;
  try{
   if(!session){
    const name=root.querySelector("#m3ChatName").value.trim()||"زائر الموقع";const email=root.querySelector("#m3ChatEmail").value.trim();
    const d=await api("/api/public/chat",{method:"POST",body:JSON.stringify({action:"start",name,email,message})});
    session={chat_id:d.chat_id,token:d.token};localStorage.setItem(key,JSON.stringify(session));profile.hidden=true;await poll();
   }else{
    await api("/api/public/chat",{method:"POST",body:JSON.stringify({action:"reply",chat_id:session.chat_id,token:session.token,message})});await poll();
   }
  }catch(e){add("bot","تعذر إرسال الرسالة الآن. جرّب مرة أخرى بعد قليل.")}
  finally{busy=false;form.querySelector("button").disabled=false}
 };
 launch.onclick=()=>{panel.hidden=!panel.hidden;if(!panel.hidden){poll();loadContact()}};
 root.querySelector("#m3ChatClose").onclick=()=>panel.hidden=true;
 form.onsubmit=e=>{e.preventDefault();const input=form.elements.message,message=input.value.trim();if(!message)return;add("mine",message);input.value="";send(message)};
 if(window.__m3ChatTimer)clearInterval(window.__m3ChatTimer);
 window.__m3ChatTimer=setInterval(()=>{if(!panel.hidden)poll()},7000);
}

function shell(content){app.innerHTML=content;addLanguageControl();if(!location.pathname.startsWith('/admin'))mountPublicChat()}
function header(){return `<header class="top wrap"><a class="brand" href="/"><img class="brand-icon" src="/khofash-admin-icon.png?v=20261220-original" alt="KHOFASH crowned bat">MASHRO3<span>.</span></a><nav class="nav"><a href="#features">Features</a><a href="#pricing">Pricing</a><a href="/login">Sign in</a><a class="btn" href="/register">Start 30-day trial</a></nav></header>`}
async function landing(){let pricing=[];try{pricing=(await api("/api/plans")).plans||[]}catch{}shell(`${header()}<main class="wrap"><section class="hero"><div><div class="eyebrow">Your business. Under control.</div><h1>Run your store. <span class="gold">Grow your business.</span></h1><p>Manage products, receive orders and track your store from one elegant dashboard. Start with a 30-day free trial, then choose a paid plan to continue.</p><div class="hero-actions"><a class="btn" href="/register">Start 30-day trial →</a><a class="btn ghost" href="/login">Sign in</a></div><p class="small">No technical experience required.</p></div><div class="mock"><div class="mock-head"><span>MASHRO3 / OVERVIEW</span><span>● LIVE</span></div><div class="stats"><div class="stat"><small>Orders</small><b>128</b></div><div class="stat"><small>Products</small><b>36</b></div><div class="stat"><small>Sales</small><b>24.8K</b></div></div><div class="bars">${[35,60,46,78,55,90,70,100,64].map(h=>`<i style="height:${h}%"></i>`).join("")}</div><p class="muted small">One workspace for your entire operation.</p></div></section><section class="section" id="features"><div class="eyebrow">Everything in one place</div><h2>Less admin. More growth.</h2><div class="features">${[["Online storefront","A dedicated store page with a shareable link."],["Order management","Review orders and update their status."],["Product catalog","Manage prices, stock and product details."],["Customer checkout","Collect delivery details, manage stock and receive orders in your dashboard."],["Store dashboard","See your store activity at a glance."],["Flexible plans","Choose a plan assigned by the platform administrator."]].map(x=>`<article class="card feature"><div class="ico">◈</div><h3>${x[0]}</h3><p>${x[1]}</p></article>`).join("")}</div></section><section class="section" id="pricing"><div class="eyebrow">Simple pricing</div><h2>Plans for every stage</h2><div class="features pricing-grid">${pricing.map(p=>`<article class="card feature"><div class="plan-card-head">${planMark(p.code)}<div class="eyebrow">${esc(p.name)}</div></div><h3>${p.code==="free"?"30-day free trial":p.monthly_price>0?money(p.monthly_price)+" / month":"Contact us"}</h3><p>${esc(p.description)}</p><p class="muted small">${p.products_limit<0?"Unlimited":p.products_limit} products · ${p.monthly_orders_limit<0?"Unlimited":p.monthly_orders_limit} orders/month</p><p class="trial-note">${p.code==="free"?"Your first 30 days are completely free. This is a trial, not a permanent free plan.":"30-day subscription term"} · 5-day grace period</p><p class="muted small">Inventory: ${esc(p.inventory_level)} · Analytics: ${esc(p.analytics_level)} · Themes: ${Number(p.theme_count||({free:3,starter:5,pro:7,business:10}[p.code]))} · Customization: ${esc(p.customization_level)}</p><a class="btn secondary" href="/register">Get started</a></article>`).join("")}</div><p class="muted small">Paid plan changes are completed through the secure KHOFASH checkout. The administrator reviews each verified request before the plan changes.</p></section></main><footer class="footer"><div class="wrap">© ${new Date().getFullYear()} MASHRO3. Built for ambitious businesses.</div></footer>`)}
function authPage(mode){
 const reg=mode==="register";
 shell(`<div class="auth"><a class="brand" href="/"><img class="brand-icon" src="/khofash-admin-icon.png?v=20261220-original" alt="KHOFASH crowned bat">MASHRO3<span>.</span></a><div class="card" style="margin-top:18px"><h2>${reg?"Create your account":"Welcome back"}</h2><p class="muted small">${reg?"Set up your store in a few steps.":"Sign in to manage your store."}</p>${reg?`<div class="trial-note"><b>30-day free trial</b><br>Your first 30 days are completely free. This is a trial, not a permanent free plan. After the trial, the default price is EGP 99/month (your assigned price may vary). A five-day grace period applies.</div>`:""}<form id="authForm">${reg?`<div class="field"><label>Full name</label><input name="name" required maxlength="80" autocomplete="name"></div>`:""}<div class="field"><label>Email address</label><input name="email" type="email" required maxlength="190" autocomplete="email"></div><div class="field"><label>Password</label><input name="password" type="password" required minlength="8" autocomplete="${reg?"new-password":"current-password"}"></div><button class="btn full">${reg?"Create account":"Sign in"}</button><div id="msg"></div></form>${!reg?'<button class="text-button" id="ownerForgot">نسيت كلمة المرور؟ عندك كود استعادة من إدارة المنصة؟</button><div id="ownerRecovery" hidden></div>':""}<p class="muted small">${reg?'Already registered? <a class="gold" href="/login">Sign in</a>':'Already registered? <a class="gold" href="/register">Create an account</a>'}</p></div><a class="muted small" href="/">← Back to home</a></div>`);
 document.querySelector("#authForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),msg=document.querySelector("#msg");msg.textContent="Please wait...";try{await api(`/api/auth/${mode}`,{method:"POST",body:JSON.stringify(Object.fromEntries(f))});location.href="/dashboard"}catch(err){msg.className="error";msg.textContent=err.message}};
 if(!reg)$("#ownerForgot").onclick=()=>{
  const area=$("#ownerRecovery");area.hidden=false;
  area.innerHTML='<div class="recovery-panel"><p class="muted small">تواصل مع إدارة المنصة واطلب كود استعادة لحساب متجرك. الكود صالح لمدة 15 دقيقة ويستخدم مرة واحدة.</p><form id="ownerResetForm"><div class="field"><label>البريد الإلكتروني للحساب</label><input name="email" type="email" required autocomplete="email"></div><div class="field"><label>كود الاستعادة المكوّن من 8 أرقام</label><input name="code" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" required></div><div class="field"><label>كلمة المرور الجديدة (10 أحرف على الأقل)</label><input name="password" type="password" minlength="10" required autocomplete="new-password"></div><button class="btn full">تغيير كلمة المرور</button><div id="ownerResetMsg"></div></form></div>';
  $("#ownerResetForm").onsubmit=async e=>{e.preventDefault();const msg=$("#ownerResetMsg");msg.textContent="جاري التحقق...";try{const result=await api("/api/auth/recovery/reset",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});msg.className="success";msg.textContent=result.message;e.target.reset()}catch(err){msg.className="error";msg.textContent=err.message}};
 };
}
let current=null,store=null,products=[],orders=[],currentPlan=null,subscription=null,analytics={daily:[],top_products:[]},lowStock=[];
async function dashboard(){try{current=(await api("/api/me")).user;if(!current){location.href="/login";return}const d=await api("/api/dashboard");store=d.store;products=d.products;orders=d.orders;currentPlan=d.plan;subscription=d.subscription;analytics=d.analytics||{daily:[],top_products:[]};lowStock=d.low_stock||[];if(d.renewal_required){renderRenewalRequired();return}renderDashboard()}catch(e){location.href="/login"}}
function renderRenewalRequired(){shell('<div class="auth"><a class="brand" href="/"><img class="brand-icon" src="/khofash-admin-icon.png?v=20261220-original" alt="KHOFASH crowned bat">MASHRO3<span>.</span></a><div class="card" style="margin-top:18px"><div class="eyebrow">SUBSCRIPTION EXPIRED</div><h2>اشتراك المتجر متوقف مؤقتًا</h2><p class="muted">المتجر '+esc(store?.name||"") +' متوقف لحين مراجعة طلب التجديد. يمكنك إرسال إثبات التحويل من هنا.</p><p class="muted small">انتهى الاشتراك في: '+(store?.subscription_ends_at?new Date(Number(store.subscription_ends_at)).toLocaleDateString("ar-EG"):"—")+'</p><button class="btn full" id="renewSuspended">طلب تجديد الاشتراك</button><button class="btn ghost full" id="renewalLogout" style="margin-top:10px">تسجيل الخروج</button></div></div>');document.querySelector("#renewSuspended").onclick=openRenewalModal;document.querySelector("#renewalLogout").onclick=async()=>{await api("/api/auth/logout",{method:"POST"});location.href="/login"}}

function showCustomerTour(step=0){
 const steps=[
  {title:"أهلًا بيك في MASHRO3 👋",body:"دي لوحة التحكم الخاصة بمتجرك. هنمشي مع بعض على أهم الأجزاء عشان تبدأ بسرعة.",target:".content"},
  {title:"أضف منتجاتك",body:"من قسم المنتجات اضغط إضافة منتج، واكتب الاسم والسعر والكمية والوصف والصورة. تقدر تعدّل أو تحذف المنتج بعد كده.",target:'[data-tab="products"]',tab:"products"},
  {title:"تابع طلبات العملاء",body:"أي طلب يوصلك من واجهة متجرك هيظهر هنا. راجع بيانات العميل والعنوان وطريقة الدفع، وحدّث حالة الطلب أول بأول.",target:'[data-tab="orders"]',tab:"orders"},
  {title:"جهّز واجهة متجرك",body:"من إعدادات المتجر غيّر الاسم والرابط والوصف ورقم واتساب ورسوم التوصيل والثيم المتاح في باقتك.",target:'[data-tab="settings"]',tab:"settings"},
  {title:"شارك رابط متجرك واعرف باقتك",body:"انسخ رابط المتجر وشاركه مع العملاء. ومن صفحة الباقات والمميزات تقدر تقارن حدود ومميزات كل باقة.",target:'[data-tab="plans"]',tab:"plans"}
 ];
 const old=document.querySelector("#customerTour");if(old)old.remove();
 const x=steps[Math.min(step,steps.length-1)],back=document.createElement("div");back.id="customerTour";back.className="modal-back customer-tour-back";
 back.innerHTML='<section class="modal customer-tour" role="dialog" aria-modal="true" dir="rtl"><div class="customer-tour-progress"><span>دليل البداية</span><b>'+(step+1)+' / '+steps.length+'</b></div><div class="customer-tour-art">✦</div><h2>'+x.title+'</h2><p>'+x.body+'</p><div class="customer-tour-actions"><button type="button" class="btn ghost" id="tourSkip">تخطي الدليل</button><button type="button" class="btn" id="tourNext">'+(step===steps.length-1?"ابدأ استخدام متجرك":"التالي")+'</button></div></section>';
 document.body.append(back);
 back.querySelector("#tourSkip").onclick=()=>{localStorage.setItem("mashro3_tour_seen_"+current.id,"1");back.remove()};
 back.querySelector("#tourNext").onclick=()=>{if(x.tab)renderDashboard(x.tab);if(step===steps.length-1){localStorage.setItem("mashro3_tour_seen_"+current.id,"1");back.remove()}else showCustomerTour(step+1)};
}
async function showPlanComparison(){
 const panel=document.querySelector("#panel");panel.innerHTML='<div class="card">جاري تحميل الباقات وطلباتك...</div>';
 try{
  const [data,requestData,checkoutData]=await Promise.all([api("/api/plans"),api("/api/plan-requests"),api("/api/plan-payment-intents")]);
  const plans=data.plans||[],requests=requestData.requests||[],effectiveCurrentPlan=requestData.current_plan||currentPlan?.code,pending=requests.find(x=>x.status==="pending"),pendingIntent=checkoutData.intent||null;
  const limit=n=>n<0?"غير محدود":Number(n).toLocaleString("ar-EG");
  const feature=(v,labels)=>labels[v]||v||"غير محدد";
  const statusName={pending:"قيد المراجعة",approved:"تمت الموافقة",rejected:"مرفوض"}; 
  panel.innerHTML='<div class="content-head"><div><div class="eyebrow">PLANS & FEATURES</div><h2>الباقات ومميزاتها</h2><p class="muted small">اختار الباقة المناسبة وابعث طلب تغيير للإدارة من نفس الصفحة.</p></div></div>'+
   (pending?'<div class="notice">عندك طلب تغيير باقة قيد المراجعة. هتقدر تبعت طلب جديد بعد ما الإدارة تراجع الطلب الحالي.</div>':'')+
   (pendingIntent?'<div class="notice"><b>عندك عملية دفع غير مكتملة</b><br>الباقة: '+esc(pendingIntent.plan_name||pendingIntent.requested_plan)+' · المبلغ: '+money(pendingIntent.amount_egp)+' جنيه<br><a class="btn full" style="margin-top:10px" href="'+esc(pendingIntent.payment_url)+'">استكمال الدفع</a></div>':'')+
   '<div class="plan-comparison-grid">'+plans.map(p=>{
    const current=p.code===effectiveCurrentPlan;
    return '<article class="card plan-comparison-card '+(current?"is-current":"")+'"><div class="plan-card-head">'+planMark(p.code)+'<div><h3>'+esc(p.name)+'</h3><small>'+(current?"باقتك الحالية":"باقة متاحة")+'</small></div></div><div class="plan-comparison-price">'+(p.monthly_price>0?money(p.monthly_price)+" / شهر":p.code==="free"?"تجربة 30 يومًا":"تواصل مع الإدارة")+'</div><p class="muted small">'+esc(p.description||"")+'</p><ul><li>عدد المنتجات: <b>'+limit(p.products_limit)+'</b></li><li>الطلبات شهريًا: <b>'+limit(p.monthly_orders_limit)+'</b></li><li>الثيمات: <b>'+Number(p.theme_count||({free:3,starter:5,pro:7,business:10}[p.code]||3))+'</b></li><li>إدارة المخزون: <b>'+feature(p.inventory_level,{basic:"أساسية",advanced:"متقدمة"})+'</b></li><li>التحليلات: <b>'+feature(p.analytics_level,{basic:"أساسية",advanced:"متقدمة"})+'</b></li><li>التخصيص: <b>'+feature(p.customization_level,{basic:"أساسي",advanced:"متقدم",full:"كامل"})+'</b></li><li>الدعم: <b>'+(p.priority_support?"أولوية":"عادي")+'</b></li></ul><div class="plan-comparison-note">'+(p.code==="free"?"تجربة مجانية لأول 30 يومًا وليست باقة مجانية دائمة.":"اشتراك لمدة 30 يومًا")+' · مهلة سماح 5 أيام</div>'+(current?'<span class="btn secondary full" aria-disabled="true">باقتك الحالية</span>':'<button type="button" class="btn full" data-request-plan="'+esc(p.code)+'" '+(pending||pendingIntent?"disabled":"")+'>اطلب هذه الباقة</button>')+'</article>';
   }).join("")+'</div>'+
   (requests.length?'<section class="card plan-request-history"><h3>متابعة طلبات تغيير الباقة</h3>'+requests.map(r=>'<div class="plan-request-row"><div><b>'+esc(r.requested_plan)+'</b><small>'+esc(r.created_at||"")+'</small></div><span class="pill '+(r.status==="approved"?"green":r.status==="rejected"?"red":"")+'">'+(statusName[r.status]||esc(r.status))+'</span>'+(r.admin_note?'<p class="muted small">'+esc(r.admin_note)+'</p>':'')+'</div>').join("")+'</section>':'')+
   '<p class="muted small">تغيير الباقة لا يتم إلا بعد مراجعة الإدارة والموافقة على الطلب.</p>';
  panel.querySelectorAll("[data-request-plan]").forEach(b=>b.onclick=()=>openPlanChangeRequest(b.dataset.requestPlan,plans));
 }catch(e){panel.innerHTML='<div class="card error">تعذر تحميل الباقات أو طلبات التغيير: '+esc(e.message)+'</div>'}
}
function openPlanChangeRequest(code,plans){
 const plan=plans.find(x=>x.code===code);if(!plan)return;
 const paid=Number(plan.monthly_price)>0;
 const modal=document.createElement("div");modal.className="modal-back";
 modal.innerHTML='<section class="modal" dir="rtl"><div class="modal-head"><div><div class="eyebrow">SECURE PLAN CHECKOUT</div><h2>تأكيد اختيار الباقة</h2></div><button type="button" class="icon-close" id="closePlanRequest">×</button></div><div class="notice">الباقة المختارة: <b>'+esc(plan.name)+'</b><br>المبلغ المطلوب: <b>'+money(plan.monthly_price)+' جنيه</b><br>'+(paid?'هتنتقل لموقع الدفع الآمن، والمبلغ هيكون محدد تلقائيًا ومش هتقدر تغيره. طلب تغيير الباقة هيوصل للإدارة بعد تأكيد التحويل.':'دي باقة بدون رسوم، وهيتبعت طلبها للإدارة مباشرة.')+'</div><form id="planRequestForm"><div class="field"><label>ملاحظة (اختياري)</label><textarea name="note" rows="3" maxlength="500" placeholder="اكتب أي تفاصيل تحب توضحها"></textarea></div><button class="btn full" id="sendPlanRequest">'+(paid?'الانتقال للدفع':'إرسال طلب الباقة')+'</button><div id="planRequestMsg"></div></form></section>';
 document.body.append(modal);modal.querySelector("#closePlanRequest").onclick=()=>modal.remove();
 modal.querySelector("#planRequestForm").onsubmit=async e=>{e.preventDefault();const btn=modal.querySelector("#sendPlanRequest"),msg=modal.querySelector("#planRequestMsg");btn.disabled=true;msg.textContent=paid?"جاري تجهيز رابط الدفع...":"جاري إرسال الطلب...";try{const payload={requested_plan:code,note:new FormData(e.target).get("note")||""};if(paid){const result=await api("/api/plan-payment-intents",{method:"POST",body:JSON.stringify(payload)});location.href=result.payment_url;return;}await api("/api/plan-requests",{method:"POST",body:JSON.stringify(payload)});msg.className="success";msg.textContent="تم إرسال طلب الباقة للإدارة.";e.target.hidden=true;await showPlanComparison()}catch(err){msg.className="error";msg.textContent=err.message;btn.disabled=false}};
}
async function showSubscriptionManagement(){
 const panel=document.querySelector("#panel");panel.innerHTML='<div class="card">جاري تحميل بيانات الاشتراك...</div>';
 try{
  const data=await api("/api/renewals"),latest=data.latest;
  const status={pending:"قيد مراجعة الدفع",approved:"تم قبول التجديد",rejected:"طلب التجديد مرفوض",notification_failed:"تعذر إرسال إشعار الإدارة"}; 
  panel.innerHTML='<div class="content-head"><div><div class="eyebrow">SUBSCRIPTION CENTER</div><h2>الاشتراك والتجديد</h2><p class="muted small">تابع اشتراك متجرك وابعث طلب التجديد من هنا.</p></div></div><section class="card"><div class="eyebrow">اشتراكك الحالي</div><h3>'+esc(currentPlan?.name||store.plan)+'</h3><div class="grid2"><div class="stat"><small>السعر الشهري</small><b>'+money(data.amount_egp)+'</b></div><div class="stat"><small>حالة الاشتراك</small><b>'+esc(subscription?.state||store.status)+'</b></div></div><p class="muted small">تاريخ الانتهاء: '+(store.subscription_ends_at?new Date(Number(store.subscription_ends_at)).toLocaleDateString("ar-EG"):"—")+'</p><div class="notice">طرق الدفع المتاحة:<br>محفظة الموبايل: <b dir="ltr">'+esc(data.settings?.payment_wallet_number||"غير متاحة")+'</b><br>InstaPay: <b dir="ltr">'+esc(data.settings?.payment_instapay_username||"غير متاح")+'</b><br>Telda: <b dir="ltr">'+esc(data.settings?.payment_telda_username||"غير متاح")+'</b></div>'+(latest?'<div class="plan-request-row"><div><b>آخر طلب تجديد</b><small>'+esc(latest.transaction_reference)+' · '+esc(latest.created_at||"")+'</small></div><span class="pill '+(latest.status==="approved"?"green":latest.status==="rejected"?"red":"")+'">'+(status[latest.status]||esc(latest.status))+'</span></div>':'<p class="muted small">لا توجد طلبات تجديد سابقة.</p>')+'<button type="button" class="btn full" id="openRenewalRequest" '+(latest?.status==="pending"?"disabled":"")+'>طلب تجديد الاشتراك</button></section>';
  panel.querySelector("#openRenewalRequest").onclick=openRenewalModal;
 }catch(e){panel.innerHTML='<div class="card error">تعذر تحميل بيانات الاشتراك: '+esc(e.message)+'</div>'}
}
function renderDashboard(tab="overview"){const countNew=orders.filter(o=>o.status==="new").length;document.body.classList.add("customer-dashboard");const base=`<div class="wrap customer-console plan-tier-${esc(store?.plan||"free")}"><header class="top"><a class="brand" href="/"><img class="brand-icon" src="/khofash-admin-icon.png?v=20261220-original" alt="KHOFASH crowned bat">MASHRO3<span>.</span></a><div class="nav"><span>${esc(current.name)}</span><span class="account-plan-chip tier-${esc(store?.plan||"free")}">${esc(currentPlan?.name||store?.plan||"Free")}</span><button class="btn ghost" id="logout">Sign out</button></div></header><div class="dash"><aside class="side"><div class="gold" style="font-weight:800;padding:8px 10px">${esc(store?.name||"My Store")}</div><a href="#" data-tab="overview" class="${tab==="overview"?"active":""}">Overview</a><a href="#" data-tab="products" class="${tab==="products"?"active":""}">Products</a><a href="#" data-tab="orders" class="${tab==="orders"?"active":""}">Orders ${countNew?`<span class="pill">${countNew}</span>`:""}</a><a href="#" data-tab="settings" class="${tab==="settings"?"active":""}">Store settings</a><a href="#" data-tab="support" class="${tab==="support"?"active":""}">Customer support</a><a href="#" data-tab="plans" class="${tab==="plans"?"active":""}">الباقات والمميزات</a><a href="#" data-tab="subscription" class="${tab==="subscription"?"active":""}">الاشتراك والتجديد</a><a href="/s/${esc(store.slug)}" target="_blank">View storefront ↗</a></aside><main class="content" id="panel"></main></div></div></div>`;shell(base);document.querySelectorAll("[data-tab]").forEach(a=>a.onclick=e=>{e.preventDefault();renderDashboard(a.dataset.tab)});document.querySelector("#logout").onclick=async()=>{await api("/api/auth/logout",{method:"POST"});location.href="/"};const p=document.querySelector("#panel");if(tab==="overview")p.innerHTML=`<div class="content-head"><div><div class="eyebrow">Store dashboard</div><h2>Welcome, ${esc(current.name)}</h2><p class="muted small">Here is what is happening in your store.</p></div><a class="btn" href="/s/${esc(store.slug)}" target="_blank">Visit storefront ↗</a></div><div class="grid2"><div class="stat"><small>Total orders</small><b>${orders.length}</b></div><div class="stat"><small>New orders</small><b>${countNew}</b></div><div class="stat"><small>Active products</small><b>${products.length}</b></div><div class="stat"><small>Order value</small><b>${money(orders.reduce((s,o)=>s+o.total,0))}</b></div></div>${currentPlan?.analytics_level==="advanced"?`<div class="card" style="margin-top:16px"><div class="eyebrow">Advanced analytics</div><h3>Sales — last 7 days</h3><div class="grid2"><div class="stat"><small>Revenue</small><b>${money(analytics.daily.reduce((sum,x)=>sum+Number(x.revenue||0),0))}</b></div><div class="stat"><small>Orders</small><b>${analytics.daily.reduce((sum,x)=>sum+Number(x.orders||0),0)}</b></div></div><h4>Top products · last 30 days</h4>${analytics.top_products.map(x=>`<p>${esc(x.product_name)} · ${x.quantity} sold · ${money(x.revenue)}</p>`).join("")||`<p class="muted small">No sales data yet.</p>`}</div>`:""}${currentPlan?.inventory_level==="advanced"?`<div class="card" style="margin-top:16px"><div class="eyebrow">Inventory monitoring</div><h3>Low-stock alerts</h3>${lowStock.map(x=>`<p>${esc(x.name)} · ${x.stock} left</p>`).join("")||`<p class="muted small">No low-stock products right now.</p>`}</div>`:""}<div class="card" style="margin-top:16px"><div class="eyebrow">Your subscription</div><h3>${esc(currentPlan?.code==="free"?"30-day free trial":currentPlan?.name||store.plan)}</h3><p class="muted small">Products: ${currentPlan?.products_limit<0?"Unlimited":currentPlan?.products_limit??10} · Monthly orders: ${currentPlan?.monthly_orders_limit<0?"Unlimited":currentPlan?.monthly_orders_limit??30}</p><p class="muted small">${currentPlan?.code==="free"?"After your 30-day trial: ":"Monthly account price: "}EGP ${Number(store.monthly_price_egp??99)} / month. Payment is currently collected outside the platform.</p><p class="muted small">Renews / ends: ${store.subscription_ends_at?new Date(Number(store.subscription_ends_at)).toLocaleDateString("en-GB"):"—"} · Status: ${subscription?.state||"active"} ${subscription?.state==="grace"?"· Grace period":""}</p><button class="btn secondary" id="requestRenewal">طلب تجديد الاشتراك</button></div><div class="card" style="margin-top:16px"><h3>Your storefront link</h3><p class="muted small">Share this link with your customers.</p><code dir="ltr">${location.origin}/s/${esc(store.slug)}</code><button class="btn secondary small" id="copy">Copy link</button></div>`;if(tab==="products")p.innerHTML=`<div class="content-head"><div><h2>Products</h2><p class="muted small">Manage the products displayed in your store.</p></div><button class="btn" id="addProduct">+ + Add product</button></div><div class="product-grid">${products.map(x=>`<article class="card product">${x.image_url?`<img src="${esc(x.image_url)}" alt="">`:`<div style="height:150px;background:#242019;border-radius:10px;display:grid;place-items:center;color:#94743b">MASHRO3</div>`}<h3>${esc(x.name)}</h3><div class="price">${money(x.price)}</div><div class="muted small">Stock: ${x.stock}</div><div class="actions"><button class="btn secondary small" data-edit="${x.id}">Edit</button><button class="btn danger small" data-del="${x.id}">Remove</button></div></article>`).join("")||`<div class="empty">No products yet. Add your first product.</div>`}</div>`;if(tab==="orders")p.innerHTML='<div class="content-head"><div><h2>الطلبات</h2><p class="muted small">كل بيانات العميل والعنوان والدفع وتفاصيل المنتجات.</p></div><button class="btn secondary" id="refresh">تحديث</button></div><div class="orders-list">'+(orders.map(o=>'<article class="card order-card"><div class="order-head"><div><span class="pill">'+statusName(o.status)+'</span><b>طلب #'+esc(o.id.slice(0,8))+'</b><small>'+new Date(o.created_at+"Z").toLocaleString("ar-EG")+'</small></div><strong>'+money(o.total)+'</strong></div><div class="order-details"><div><small>اسم العميل</small><b>'+esc(o.customer_name)+'</b></div><div><small>رقم الهاتف الأساسي</small><b dir="ltr">'+esc(o.customer_phone)+'</b></div>'+(o.customer_phone_alt?'<div><small>رقم احتياطي</small><b dir="ltr">'+esc(o.customer_phone_alt)+'</b></div>':'')+'<div><small>المحافظة والمنطقة</small><b>'+esc(o.governorate)+' · '+esc(o.district)+'</b></div><div class="order-address"><small>عنوان التوصيل</small><b>'+esc(o.customer_address)+'</b></div><div><small>المنتجات</small><b>'+esc(o.items_summary||"—")+'</b></div><div><small>طريقة الدفع</small><b>'+(o.payment_method==="whatsapp"?"تحويل عبر واتساب":"الدفع عند الاستلام")+'</b></div><div><small>حالة الدفع</small><b>'+paymentStatusName(o.payment_status||"unpaid")+'</b><select data-payment-status="'+o.id+'">'+["unpaid","awaiting_transfer","paid","refunded"].map(s=>'<option value="'+s+'" '+(s===(o.payment_status||"unpaid")?"selected":"")+'>'+paymentStatusName(s)+'</option>').join("")+'</select></div>'+(o.note?'<div><small>ملاحظات</small><b>'+esc(o.note)+'</b></div>':'')+(o.latitude!==null&&o.longitude!==null?'<div><a class="gold" target="_blank" rel="noopener" href="https://maps.google.com/?q='+o.latitude+','+o.longitude+'">فتح موقع العميل على الخريطة ↗</a></div>':'')+'</div><div class="order-actions"><label>تحديث حالة الطلب</label><select data-status="'+o.id+'">'+["new","confirmed","preparing","shipped","completed","cancelled"].map(s=>'<option value="'+s+'" '+(s===o.status?"selected":"")+'>'+statusName(s)+'</option>').join("")+'</select><a class="btn secondary small" href="https://wa.me/'+String(o.customer_phone).replace(/\D/g,"")+'" target="_blank" rel="noopener">مراسلة العميل واتساب</a></div></article>').join("")||'<div class="empty">لا توجد طلبات حتى الآن.</div>')+'</div>';
if(tab==="settings")p.innerHTML='<h2>إعدادات المتجر</h2><div class="card"><form id="settingsForm"><div class="field"><label>اسم المتجر</label><input name="name" value="'+esc(store.name)+'" required maxlength="80"></div><div class="field"><label>رابط المتجر</label><input name="slug" value="'+esc(store.slug)+'" pattern="[a-z0-9-]{3,40}" required></div><div class="field"><label>وصف المتجر</label><textarea name="description" rows="3">'+esc(store.description)+'</textarea></div><div class="field"><label>رقم التواصل</label><input name="phone" value="'+esc(store.phone||"")+'"></div><div class="field"><label>رقم واتساب لاستقبال استفسارات ودفع العملاء</label><input name="whatsapp_phone" value="'+esc(store.whatsapp_phone||"")+'" placeholder="201xxxxxxxxx"></div><div class="field"><label>ثيم واجهة المتجر</label><select name="theme_id">${themeOptionsMarkup(currentPlan?.code,store.theme_id||"classic-white")}</select><small class="muted">الثيمات الأعلى تظهر مقفولة، ويمكن فتحها بالترقية إلى الباقة المطلوبة.</small></div><div class="field"><label>تعليمات التحويل للعميل</label><textarea name="payment_instructions" rows="3" placeholder="اسم المحفظة أو البنك وطريقة التحويل">'+esc(store.payment_instructions||"")+'</textarea></div><div class="field"><label>رسوم التوصيل (جنيه)</label><input name="delivery_fee" type="number" min="0" value="'+Number(store.delivery_fee||0)+'"></div><button class="btn">حفظ الإعدادات</button><div id="settingsMsg"></div></form></div>';
if(document.querySelector("#addProduct")){document.querySelector("#addProduct").onclick=()=>productModal();const limit=currentPlan?.products_limit??10;if(limit>=0&&products.length>=limit){document.querySelector("#addProduct").disabled=true;document.querySelector("#addProduct").title="Plan product limit reached";}document.querySelector("#panel").insertAdjacentHTML("beforeend",`<p class="muted small">Plan usage: ${products.length} / ${limit<0?"Unlimited":limit} products · ${currentPlan?.monthly_orders_limit<0?"Unlimited":currentPlan?.monthly_orders_limit??30} orders per month.</p>`)}
document.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>productModal(products.find(x=>x.id===b.dataset.edit)));
document.querySelectorAll("[data-del]").forEach(b=>b.onclick=async()=>{if(!confirm("Remove this product from your storefront? Past orders will keep their item details."))return;try{await api(`/api/products/${b.dataset.del}`,{method:"DELETE"});await dashboard();renderDashboard("products")}catch(e){alert(e.message)}});
if(tab==="support")renderCustomerSupport(p);
if(tab==="plans")showPlanComparison();if(tab==="subscription")showSubscriptionManagement();
document.querySelectorAll("[data-status]").forEach(s=>s.onchange=async()=>{try{await api(`/api/orders/${s.dataset.status}`,{method:"PATCH",body:JSON.stringify({status:s.value})});await dashboard();renderDashboard("orders")}catch(e){alert(e.message)}});
document.querySelectorAll("[data-payment-status]").forEach(s=>s.onchange=async()=>{try{await api(`/api/orders/${s.dataset.paymentStatus}`,{method:"PATCH",body:JSON.stringify({payment_status:s.value})});await dashboard();renderDashboard("orders")}catch(e){alert(e.message)}});
if(document.querySelector("#refresh"))document.querySelector("#refresh").onclick=async()=>{await dashboard();renderDashboard("orders")};
if(document.querySelector("#copy"))document.querySelector("#copy").onclick=()=>navigator.clipboard.writeText(`${location.origin}/s/${store.slug}`);
if(document.querySelector("#requestRenewal"))document.querySelector("#requestRenewal").onclick=openRenewalModal;
const tourKey="mashro3_tour_seen_"+current.id;if(!localStorage.getItem(tourKey)&&!sessionStorage.getItem("mashro3_tour_opened_"+current.id)){sessionStorage.setItem("mashro3_tour_opened_"+current.id,"1");showCustomerTour(0)}
addLanguageControl();
 if(document.querySelector("#settingsForm"))document.querySelector("#settingsForm").onsubmit=async e=>{e.preventDefault();const msg=document.querySelector("#settingsMsg");try{const d=await api("/api/store",{method:"PUT",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});store=d.store;msg.className="success";msg.textContent="Settings saved."}catch(err){msg.className="error";msg.textContent=err.message}};
}
function statusName(s){return ({new:"New",confirmed:"Confirmed",preparing:"Preparing",shipped:"Shipped",completed:"Completed",cancelled:"Cancelled"})[s]||s}
function paymentStatusName(s){return ({unpaid:"غير مدفوع",awaiting_transfer:"بانتظار التحويل",paid:"مدفوع",refunded:"مسترد"})[s]||s}
function productModal(item){const x=item||{};const back=document.createElement("div");back.className="modal-back";back.innerHTML=`<div class="modal"><h2>${item?"Edit product":"+ Add product"}</h2><form id="productForm"><div class="field"><label>Product name</label><input name="name" required maxlength="120" value="${esc(x.name||"")}"></div><div class="field"><label>Description</label><textarea name="description" rows="3">${esc(x.description||"")}</textarea></div><div class="field"><label>Price (EGP)</label><input name="price" type="number" min="0" required value="${x.price??""}"></div><div class="field"><label>Available stock</label><input name="stock" type="number" min="0" required value="${x.stock??0}"></div><div class="field"><label>Product image URL (optional)</label><input name="image_url" type="url" value="${esc(x.image_url||"")}"></div><div class="actions"><button class="btn">Save</button><button type="button" class="btn ghost" id="closeModal">Cancel</button></div><div id="productMsg"></div></form></div>`;document.body.append(back);back.querySelector("#closeModal").onclick=()=>back.remove();back.querySelector("form").onsubmit=async e=>{e.preventDefault();const body=Object.fromEntries(new FormData(e.target));try{await api(item?`/api/products/${item.id}`:"/api/products",{method:item?"PUT":"POST",body:JSON.stringify(body)});back.remove();await dashboard();renderDashboard("products")}catch(err){back.querySelector("#productMsg").className="error";back.querySelector("#productMsg").textContent=err.message}}}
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
function renderStore(){
 const cards=products.map(x=>`<article class="store-product"><div class="store-product-image">${x.image_url?`<img src="${esc(x.image_url)}" alt="${esc(x.name)}">`:'<div class="product-placeholder"><span>M</span></div>'}<span class="product-stock">متاح · ${x.stock}</span></div><div class="store-product-info"><h3>${esc(x.name)}</h3><p>${esc(x.description||"")}</p><div class="product-buy"><strong>${money(x.price)}</strong><button class="btn" data-add="${esc(x.id)}">أضف للسلة +</button></div></div></article>`).join("");
 shell(`<div class="store-shell theme-${esc(store.theme_id||"classic-white")}"><header class="store-nav"><a class="brand" href="/"><img class="brand-icon" src="/khofash-admin-icon.png?v=20261220-original" alt="KHOFASH crowned bat">MASHRO3<span>.</span></a><span class="store-nav-label">تجربة تسوق سهلة وآمنة</span><button class="btn secondary" id="cartOpen">السلة · <b id="cartCount">0</b></button></header><main class="store-wrap"><section class="store-hero"><div><div class="eyebrow">المتجر الرسمي</div><h1>${esc(store.name)}</h1><p>${esc(store.description||"اكتشف المنتجات واطلب بسهولة لحد باب البيت.")}</p><div class="store-trust"><span>✓ طلب مباشر</span><span>✓ دفع عند الاستلام</span><span>✓ متابعة عبر واتساب</span></div></div><div class="store-hero-art"><span>SHOP</span><b>01</b><i>CURATED FOR YOU</i></div></section><section class="store-section"><div class="section-heading"><div><div class="eyebrow">تشكيلة المتجر</div><h2>اختار اللي محتاجه</h2></div><span class="muted">${products.length} منتج متاح</span></div><div class="store-products">${cards||'<div class="empty">لا توجد منتجات متاحة حاليًا.</div>'}</div></section></main><footer class="store-footer"><span>${esc(store.name)}</span><span>Powered by MASHRO3</span></footer><div class="cart-dock" id="cartDock" hidden><div><b id="dockCount">0 منتجات</b><span id="dockTotal"></span></div><button class="btn" id="checkoutOpen">إتمام الطلب</button></div></div>`);
 document.querySelectorAll("[data-add]").forEach(b=>b.onclick=()=>{const p=products.find(x=>x.id===b.dataset.add);if(!p)return;const row=cart[p.id]||{id:p.id,name:p.name,price:p.price,stock:p.stock,quantity:0};if(row.quantity>=p.stock){alert("وصلت للكمية المتاحة من المنتج");return}row.quantity++;cart[p.id]=row;updateCart()});
 document.querySelector("#cartOpen").onclick=showCart;
 document.querySelector("#checkoutOpen").onclick=checkout;
 updateCart();
}
function updateCart(){
 const count=cartCount(),dock=document.querySelector("#cartDock");
 if(!dock)return;
 dock.hidden=count===0;
 document.querySelector("#cartCount").textContent=count;
 document.querySelector("#dockCount").textContent=count+" منتج";
 document.querySelector("#dockTotal").textContent="الإجمالي "+money(cartTotal());
}
function showCart(){
 const back=document.createElement("div");back.className="modal-back";
 back.innerHTML='<div class="modal commerce-modal"><div class="modal-head"><div><div class="eyebrow">سلة المشتريات</div><h2>مراجعة طلبك</h2></div><button class="icon-close" id="closeCart">×</button></div><div id="cartRows">'+Object.values(cart).map(x=>'<div class="cart-row"><div><b>'+esc(x.name)+'</b><small>'+money(x.price)+' للقطعة</small></div><div class="qty-control"><button data-minus="'+x.id+'">−</button><b>'+x.quantity+'</b><button data-plus="'+x.id+'">+</button><button class="remove-item" data-remove="'+x.id+'">حذف</button></div></div>').join("")+'</div><div class="cart-total"><span>إجمالي المنتجات</span><b>'+money(cartTotal())+'</b></div><div class="actions"><button class="btn full" id="cartContinue" '+(cartCount()?"":"disabled")+'>متابعة لإتمام الطلب</button></div></div>';
 document.body.append(back);
 back.querySelector("#closeCart").onclick=()=>back.remove();
 back.querySelector("#cartContinue").onclick=()=>{back.remove();checkout()};
 back.querySelectorAll("[data-minus]").forEach(b=>b.onclick=()=>{cart[b.dataset.minus].quantity--;if(cart[b.dataset.minus].quantity<=0)delete cart[b.dataset.minus];back.remove();updateCart();showCart()});
 back.querySelectorAll("[data-plus]").forEach(b=>b.onclick=()=>{const x=cart[b.dataset.plus];if(x.quantity<x.stock)x.quantity++;else alert("لا توجد كمية إضافية");back.remove();updateCart();showCart()});
 back.querySelectorAll("[data-remove]").forEach(b=>b.onclick=()=>{delete cart[b.dataset.remove];back.remove();updateCart();if(cartCount())showCart()});
}
function checkout(){
 if(!cartCount()){showCart();return}
 const back=document.createElement("div");back.className="modal-back";
 const govOptions=Object.keys(egyptAreas).map(x=>'<option value="'+x+'">'+x+'</option>').join("");
 back.innerHTML='<div class="modal commerce-modal checkout-modal"><div class="modal-head"><div><div class="eyebrow">الخطوة الأخيرة</div><h2>بيانات التوصيل والدفع</h2><p class="muted small">اكتب بياناتك عشان المتجر يقدر يوصلك الطلب.</p></div><button class="icon-close" id="closeCheckout">×</button></div><form id="checkoutForm"><div class="checkout-summary">'+Object.values(cart).map(x=>'<div><span>'+esc(x.name)+' × '+x.quantity+'</span><b>'+money(x.price*x.quantity)+'</b></div>').join("")+'<div><span>التوصيل</span><b>'+money(store.delivery_fee||0)+'</b></div><div class="summary-total"><span>الإجمالي</span><b>'+money(cartTotal()+Number(store.delivery_fee||0))+'</b></div></div><div class="checkout-grid"><div class="field"><label>الاسم بالكامل *</label><input name="customer_name" required maxlength="100" placeholder="اسم المستلم"></div><div class="field"><label>رقم الموبايل الأساسي *</label><input name="customer_phone" required type="tel" maxlength="24" placeholder="01xxxxxxxxx"></div><div class="field"><label>رقم احتياطي (اختياري)</label><input name="customer_phone_alt" type="tel" maxlength="24" placeholder="رقم بديل للتواصل"></div><div class="field"><label>المحافظة *</label><select name="governorate" id="governorate" required><option value="">اختار المحافظة</option>'+govOptions+'</select></div><div class="field"><label>المنطقة / المدينة *</label><select name="district" id="district" required disabled><option value="">اختار المحافظة أولًا</option></select></div><div class="field full-field"><label>العنوان بالتفصيل ورقم العقار والدور *</label><textarea name="customer_address" required maxlength="500" rows="3" placeholder="الشارع، رقم العمارة، الدور، علامة مميزة..."></textarea></div></div><div class="location-row"><button type="button" class="btn secondary" id="locateMe">⌖ تحديد موقعي تلقائيًا</button><span id="locationStatus" class="muted small">اختياري — تقدر تكمل العنوان يدويًا</span></div><div class="field"><label>ملاحظات للمتجر (اختياري)</label><textarea name="note" rows="2" maxlength="500" placeholder="وقت مناسب للتوصيل أو تفاصيل إضافية"></textarea></div><div class="field"><label>طريقة الدفع *</label><div class="payment-choice"><label><input type="radio" name="payment_method" value="cod" checked><span><b>الدفع عند الاستلام</b><small>ادفع بعد وصول الطلب</small></span></label><label><input type="radio" name="payment_method" value="whatsapp"><span><b>تحويل عبر واتساب</b><small>تواصل مع المتجر لتأكيد التحويل</small></span></label></div></div><div class="notice">'+esc(store.payment_instructions||"في حالة اختيار التحويل، هتتواصل مع المتجر عبر واتساب لتأكيد طريقة الدفع.")+'</div><div class="actions"><button class="btn full" id="placeOrder">تأكيد الطلب · '+money(cartTotal()+Number(store.delivery_fee||0))+'</button></div><div id="checkoutMsg"></div></form></div>';
 document.body.append(back);
 let coords={latitude:null,longitude:null};
 back.querySelector("#closeCheckout").onclick=()=>back.remove();
 back.querySelector("#governorate").onchange=e=>{const list=egyptAreas[e.target.value]||[];const sel=back.querySelector("#district");sel.innerHTML='<option value="">اختار المنطقة</option>'+list.map(x=>'<option value="'+x+'">'+x+'</option>').join("");sel.disabled=!list.length};
 back.querySelector("#locateMe").onclick=()=>{const status=back.querySelector("#locationStatus");if(!navigator.geolocation){status.textContent="تحديد الموقع غير مدعوم على هذا الجهاز";return}status.textContent="جاري تحديد الموقع...";navigator.geolocation.getCurrentPosition(pos=>{coords.latitude=pos.coords.latitude;coords.longitude=pos.coords.longitude;status.textContent="تم تحديد موقعك ✓";},()=>{status.textContent="لم نتمكن من تحديد الموقع. اكتب العنوان يدويًا."},{enableHighAccuracy:true,timeout:10000,maximumAge:60000})};
 back.querySelector("#checkoutForm").onsubmit=async e=>{
  e.preventDefault();const btn=back.querySelector("#placeOrder"),msg=back.querySelector("#checkoutMsg");btn.disabled=true;btn.textContent="جاري إرسال الطلب...";
  const data=Object.fromEntries(new FormData(e.target));data.items=Object.values(cart).map(x=>({product_id:x.id,quantity:x.quantity}));data.latitude=coords.latitude;data.longitude=coords.longitude;
  try{
   const result=await api("/api/public/store/"+encodeURIComponent(store.slug)+"/orders",{method:"POST",body:JSON.stringify(data)});
   cart={};updateCart();
   back.innerHTML='<div class="modal commerce-modal success-order"><div class="success-mark">✓</div><div class="eyebrow">تم استلام طلبك</div><h2>طلبك وصل للمتجر بنجاح</h2><p class="muted">رقم الطلب: <b>'+esc(result.order_id.slice(0,8))+'</b></p><h3>الإجمالي: '+money(result.total)+'</h3>'+(data.payment_method==="whatsapp"&&result.whatsapp_url?'<p class="muted">'+esc(result.payment_instructions||"تواصل مع المتجر لتأكيد التحويل.")+'</p><a class="btn full" href="'+esc(result.whatsapp_url)+'" target="_blank" rel="noopener">تواصل مع المتجر على واتساب لإتمام الدفع</a>':'<p class="muted">اختارت الدفع عند الاستلام. المتجر هيتواصل معاك لتأكيد التفاصيل.</p>')+'<button class="btn ghost full" id="doneOrder">العودة للمتجر</button></div>';
   back.querySelector("#doneOrder").onclick=()=>back.remove();
  }catch(err){msg.className="error";msg.textContent=err.message;btn.disabled=false;btn.textContent="تأكيد الطلب"};
 };
}
async function admin(){try{const me=await api("/api/admin/auth/me");const d=await api("/api/admin/stores");const settings=await api("/api/admin/settings");renderAdmin(me.user,d,settings.settings||{})}catch(e){if(e.status===401){renderAdminLogin();return}app.innerHTML=`<div class="auth card"><h2>Admin access unavailable</h2><p class="muted">${esc(e.message)}</p><button class="btn" onclick="location.reload()">Retry</button></div>`}}
function batMark(){return '<img class="bat-mark" src="/khofash-admin-icon.png?v=20261220-original" alt="KHOFASH crowned bat emblem" width="1024" height="1024">'}
function renderAdminLogin(){
 shell(`<div class="auth admin-auth"><a class="admin-brand" href="/">${batMark()}<span><b>MASHRO3</b><small>PLATFORM CONTROL</small></span></a><div class="card admin-login-card" style="margin-top:18px"><div class="eyebrow">مساحة محمية</div><h2>إدارة المنصة</h2><p class="muted small">سجّل الدخول بحساب الإدارة المنفصل.</p><form id="adminLoginForm"><div class="field"><label>البريد الإلكتروني</label><input name="email" type="email" required autocomplete="username"></div><div class="field"><label>كلمة المرور</label><input name="password" type="password" required autocomplete="current-password"></div><button class="btn full">دخول آمن</button><div id="adminLoginMsg"></div></form><button class="text-button" id="forgotAdmin">نسيت البريد أو كلمة المرور؟ استعادة عبر تيليجرام</button><div id="adminRecovery" hidden></div></div><a class="muted small" href="/">← العودة للرئيسية</a></div>`);
 $("#adminLoginForm").onsubmit=async e=>{e.preventDefault();const msg=$("#adminLoginMsg");msg.className="muted small";msg.textContent="جاري التحقق...";try{await api("/api/admin/auth/login",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});await admin()}catch(err){msg.className="error";msg.textContent=err.message}};
 $("#forgotAdmin").onclick=async()=>{
  const area=$("#adminRecovery");area.hidden=false;area.innerHTML='<div class="recovery-panel"><p class="muted small">هنبعت كود صالح لمدة 5 دقائق إلى شات الإدارة على تيليجرام.</p><button class="btn secondary full" id="sendAdminCode">إرسال كود التحقق</button><div id="recoveryMsg"></div><form id="resetAdminForm" hidden><div class="field"><label>كود تيليجرام</label><input name="code" inputmode="numeric" maxlength="6" required></div><div class="field"><label>البريد الجديد</label><input name="email" type="email" required></div><div class="field"><label>كلمة المرور الجديدة (10 أحرف على الأقل)</label><input name="password" type="password" minlength="10" required></div><button class="btn full">تحديث بيانات الإدارة</button></form></div>';
  $("#sendAdminCode").onclick=async()=>{const m=$("#recoveryMsg");m.textContent="جاري إرسال الكود...";try{await api("/api/admin/auth/recovery/request",{method:"POST",body:"{}"});m.className="success";m.textContent="تم إرسال الكود إلى تيليجرام.";$("#resetAdminForm").hidden=false}catch(err){m.className="error";m.textContent=err.message}};
  $("#resetAdminForm").onsubmit=async e=>{e.preventDefault();const m=$("#recoveryMsg");try{const data=await api("/api/admin/auth/recovery/reset",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});m.className="success";m.textContent=data.message+" يمكنك تسجيل الدخول الآن." ;e.target.hidden=true}catch(err){m.className="error";m.textContent=err.message}};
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
 modal.innerHTML=`<section class="modal khofash-appearance" dir="rtl"><div class="modal-head"><div><div class="eyebrow">KHOFASH ADMIN</div><h2>تخصيص المظهر</h2><p class="muted small">اختار الثيم والأيقونة، والتغيير هيظهر فورًا.</p></div><button class="icon-close" id="appearanceClose" aria-label="إغلاق">×</button></div><h3>اختار الثيم</h3><div class="appearance-grid">${adminLooks.map(t=>`<button type="button" class="appearance-choice ${theme===t.id?"selected":""}" data-look="${t.id}" style="--swatch:${t.accent};--swatch2:${t.accent2}"><span class="appearance-preview"><i></i><i></i><i></i></span><b>${t.name}</b><small>${theme===t.id?"محدد حاليًا":"معاينة الثيم"}</small></button>`).join("")}</div><h3>اختار لون الأيقونة</h3><div class="appearance-icons">${adminIconChoices.map(x=>`<button type="button" class="appearance-icon-choice ${icon===x.id?"selected":""}" data-icon="${x.id}"><img src="/khofash-admin-icon.png?v=20261220-original" alt=""><span>${x.name}</span></button>`).join("")}</div><div class="actions"><button class="btn full" id="appearanceDone">تم</button></div></section>`;
 document.body.append(modal);
 const refresh=()=>{applyAdminAppearance();modal.querySelectorAll("[data-look]").forEach(b=>b.classList.toggle("selected",b.dataset.look===(localStorage.getItem("khofash_admin_theme")||"royal")));modal.querySelectorAll("[data-icon]").forEach(b=>b.classList.toggle("selected",b.dataset.icon===(localStorage.getItem("khofash_admin_icon")||"gold")));};
 modal.querySelectorAll("[data-look]").forEach(b=>b.onclick=()=>{localStorage.setItem("khofash_admin_theme",b.dataset.look);refresh()});
 modal.querySelectorAll("[data-icon]").forEach(b=>b.onclick=()=>{localStorage.setItem("khofash_admin_icon",b.dataset.icon);refresh()});
 const close=()=>modal.remove();modal.querySelector("#appearanceClose").onclick=close;modal.querySelector("#appearanceDone").onclick=close;modal.addEventListener("click",e=>{if(e.target===modal)close()});refresh();
}
function renderAdmin(user,d,settings={}){let rows=d.stores||[],st=d.stats||{},plans=d.plans||[];document.body.classList.remove("customer-dashboard");const planOptions=plans.map(p=>`<option value="${esc(p.code)}">${esc(p.code==="free"?"30-day trial":p.name)}</option>`).join("");app.innerHTML=`<div class="admin-console"><div class="wrap"><header class="top admin-top"><a class="admin-brand" href="/">${batMark()}<span><b>MASHRO3</b><small>PLATFORM CONTROL</small></span></a><div class="nav"><span>${esc(user.email)}</span><span class="admin-tag">SUPER ADMIN</span><button class="btn ghost" id="adminAppearanceOpen" type="button">⚙ المظهر</button><button class="btn ghost" id="logout">Sign out</button></div></header><section class="admin-hero"><div class="admin-hero-mark">${batMark()}</div><div><div class="eyebrow">NIGHTSHIFT · SECURE COMMAND</div><h1>Own the platform.</h1><p>One command center for every store, subscription and customer experience.</p></div><div class="admin-hero-status"><i></i><span>CONTROL SYSTEM ONLINE</span><small>SUPER ADMIN ACCESS</small></div></section><div class="dash"><button class="admin-menu-toggle" id="adminMenuToggle" aria-label="فتح القائمة" aria-expanded="false"><i></i><i></i><i></i></button><div class="admin-drawer-backdrop" id="adminDrawerBackdrop"></div><aside class="side admin-side" id="adminSide"><div class="admin-side-head"><div class="admin-side-label">قائمة التحكم</div><button class="admin-drawer-close" id="adminDrawerClose" aria-label="إغلاق">×</button></div><a class="active" href="#adminOverview" data-admin-nav>◈ <span>نظرة عامة</span></a><a href="#pricingAdmin" data-admin-nav>✦ <span>الباقات والأسعار</span></a><a href="#paymentSettings" data-admin-nav>◉ <span>إعدادات الدفع</span></a><a href="#accounts" data-admin-nav>▤ <span>حسابات المتاجر</span></a><a href="#renewalRequests" id="renewalRequestsLink">✓ <span>مراجعة المدفوعات</span></a><a href="#" id="planChangeRequestsLink">⇄ <span>طلبات تغيير الباقة</span></a><a href="#supportInbox" id="adminSupportLink">✉ <span>خدمة العملاء</span></a><a href="#" id="adminFinanceLink">▥ <span>التحليل المالي</span></a><a href="#" id="adminChatLink">◌ <span>محادثات الموقع</span></a><a href="#supportStaff" id="supportStaffLink">♙ <span>موظفو الدعم</span></a><a href="#" id="addLink">＋ <span>إضافة متجر</span></a></aside><main class="content"><div class="content-head" id="adminOverview"><div><div class="eyebrow">SYSTEM OVERVIEW</div><h2>Platform control</h2><p class="muted">Manage store owners, account access and subscription plan pricing.</p></div><button class="btn" id="add">+ Add store owner</button></div><div class="grid2"><div class="stat"><small>Total stores</small><b>${st.total||0}</b></div><div class="stat"><small>Active stores</small><b>${st.active||0}</b></div><div class="stat"><small>Suspended stores</small><b>${st.suspended||0}</b></div><div class="stat"><small>Paid-plan stores</small><b>${rows.filter(x=>x.plan!=="free").length}</b></div></div><div class="content-head" id="pricingAdmin" style="margin-top:28px"><div><h2>Subscription plan pricing</h2><p class="muted small">Set public pricing and descriptions. The first 30 days are a trial period, not a permanent free plan.</p></div></div><form id="pricingForm" class="pricing-admin">${plans.map(p=>`<section class="card plan-edit"><div class="plan-edit-head"><h3>${p.code==="free"?"30-day free trial":esc(p.name)}</h3><span class="pill ${p.code==="free"?"trial-pill":""}">${p.code==="free"?"TRIAL":esc(p.code.toUpperCase())}</span></div><div class="field"><label>${p.code==="free"?"Trial label":"Plan name"}</label><input name="name_${esc(p.code)}" value="${esc(p.name)}" maxlength="32" required></div><div class="field"><label>${p.code==="free"?"Trial price (EGP)":"Monthly price (EGP)"}</label><input name="price_${esc(p.code)}" type="number" min="0" max="10000000" step="1" value="${p.monthly_price}" ${p.code==="free"?"readonly":""} required></div><div class="field"><label>Description</label><textarea name="description_${esc(p.code)}" rows="2" maxlength="180" required>${esc(p.description)}</textarea></div><p class="muted small">Limits: ${p.products_limit<0?"Unlimited":p.products_limit} products · ${p.monthly_orders_limit<0?"Unlimited":p.monthly_orders_limit} orders/month<br>Inventory: ${esc(p.inventory_level)} · Analytics: ${esc(p.analytics_level)} · Customization: ${esc(p.customization_level)} · Support: ${p.priority_support===2?"Top priority":p.priority_support===1?"Priority":"Standard"}</p><label class="checkline"><input name="active_${esc(p.code)}" type="checkbox" ${p.is_active?"checked":""} ${p.code==="free"?"disabled":""}> Show on public pricing page</label></section>`).join("")}<div class="actions"><button class="btn" type="submit">Save plan settings</button><span id="pricingMsg" class="muted small"></span></div></form><section class="card payment-admin" id="paymentSettings" style="margin-top:30px"><div class="content-head"><div><div class="eyebrow">RENEWAL CHECKOUT</div><h2>Platform payment destinations</h2><p class="muted small">These details are reserved for subscription renewals. They are not shown on merchant storefronts.</p></div></div><form id="paymentSettingsForm"><div class="grid2"><div class="field"><label>All mobile wallets · Vodafone / Etisalat / Orange / WE Pay</label><input name="payment_wallet_number" inputmode="numeric" maxlength="11" value="${esc(settings.payment_wallet_number||"")}" required></div><div class="field"><label>InstaPay address</label><input name="payment_instapay_username" value="${esc(settings.payment_instapay_username||"")}" required></div><div class="field"><label>Telda username</label><input name="payment_telda_username" value="${esc(settings.payment_telda_username||"")}" required></div><div class="field"><label>WhatsApp خدمة العملاء (يظهر كزر فقط)</label><input name="support_whatsapp_number" inputmode="tel" placeholder="201xxxxxxxxx" value="${esc(settings.support_whatsapp_number||"")}"></div></div><div class="actions"><button class="btn" type="submit">Save payment details</button><span id="paymentSettingsMsg" class="muted small"></span></div><div class="actions"><button type="button" class="btn secondary" id="setupTelegram">Connect Telegram approval bot</button><span id="telegramSetupMsg" class="muted small"></span></div></form></section><div class="content-head" id="accounts" style="margin-top:34px"><div><h2>Store accounts</h2><p class="muted small">Change plans, suspend access or permanently remove an account.</p></div><button class="btn secondary" id="refresh">Refresh</button></div><div class="card table-wrap"><table class="table"><thead><tr><th>Store / Owner</th><th>Email</th><th>Plan</th><th>Status</th><th>Products</th><th>Orders</th><th>Subscription ends</th><th>Actions · monthly price</th></tr></thead><tbody>${rows.map(x=>`<tr><td><b>${esc(x.store_name)}</b><div class="muted small">${esc(x.slug)} · ${esc(x.owner_name)}</div></td><td>${esc(x.owner_email)}</td><td><div class="admin-plan-control"><select data-plan="${x.store_id}" aria-label="الباقة الحالية للمتجر">${plans.map(p=>`<option value="${esc(p.code)}" ${x.plan===p.code?"selected":""}>${esc(p.code==="free"?"التجربة":p.name)}</option>`).join("")}</select><button type="button" class="btn secondary small" data-apply-plan="${x.store_id}">حفظ الباقة</button></div></td><td><span class="pill ${x.status==="active"?"green":"red"}">${x.status}</span></td><td>${x.products_count}</td><td>${x.orders_count}</td><td>${x.subscription_ends_at?new Date(Number(x.subscription_ends_at)).toLocaleDateString("en-GB"):"—"}</td><td><div class="actions"><div class="price-edit"><label class="muted small">EGP / month</label><input type="number" min="0" max="10000000" step="1" data-account-price="${x.store_id}" value="${Number(x.monthly_price_egp??99)}"><button class="btn secondary small" data-save-price="${x.store_id}">Save price</button></div><button class="btn secondary small" data-renew="${x.store_id}">Renew 30 days</button><button class="btn secondary small" data-recovery="${x.owner_id}" data-owner="${esc(x.owner_name)}" data-email="${esc(x.owner_email)}">كود استعادة</button><button class="btn secondary small" data-toggle="${x.store_id}" data-state="${x.status}">${x.status==="active"?"Suspend":"Activate"}</button><button class="btn danger small" data-remove="${x.store_id}">Remove</button></div></td></tr>`).join("")||`<tr><td colspan="8" class="empty">No store accounts yet.</td></tr>`}</tbody></table></div><p class="muted small">The Trial gives each new store 30 days at no cost. It is not a permanent Free tier. Every subscription runs for 30 days, followed by a five-day grace period. Paid plan changes use the secure KHOFASH checkout; requests reach the administrator after payment verification.</p></main></div></div></div>`;
$("#logout").onclick=async()=>{await api("/api/admin/auth/logout",{method:"POST"});location.href="/admin"};addLanguageControl();applyAdminAppearance();$("#adminAppearanceOpen")?.addEventListener("click",openAdminAppearance);
const drawer=$("#adminSide"),backdrop=$("#adminDrawerBackdrop"),menuBtn=$("#adminMenuToggle");
const closeDrawer=()=>{drawer?.classList.remove("open");backdrop?.classList.remove("show");menuBtn?.setAttribute("aria-expanded","false");document.body.classList.remove("admin-drawer-open")};
menuBtn?.addEventListener("click",()=>{const opening=!drawer.classList.contains("open");drawer.classList.toggle("open",opening);backdrop.classList.toggle("show",opening);menuBtn.setAttribute("aria-expanded",opening?"true":"false");document.body.classList.toggle("admin-drawer-open",opening)});
$("#adminDrawerClose")?.addEventListener("click",closeDrawer);backdrop?.addEventListener("click",closeDrawer);
document.querySelectorAll("[data-admin-nav]").forEach(a=>a.addEventListener("click",async()=>{document.querySelectorAll("[data-admin-nav]").forEach(x=>x.classList.remove("active"));a.classList.add("active");const target=(a.getAttribute("href")||"").slice(1);closeDrawer();await admin();if(target)document.getElementById(target)?.scrollIntoView({behavior:"smooth",block:"start"})}));
$("#refresh").onclick=admin;$("#adminFinanceLink").onclick=async e=>{e.preventDefault();await showAdminFinance()};$("#adminChatLink").onclick=async e=>{e.preventDefault();await showAdminChatInbox()};$("#adminSupportLink").onclick=async e=>{e.preventDefault();await showAdminSupport()};$("#renewalRequestsLink").onclick=async e=>{e.preventDefault();await showAdminRenewals()};$("#planChangeRequestsLink").onclick=async e=>{e.preventDefault();await showAdminPlanChanges()};$("#supportStaffLink").onclick=async e=>{e.preventDefault();await showSupportAgents()};$("#setupTelegram").onclick=async()=>{const m=$("#telegramSetupMsg");m.textContent="Connecting...";try{const d=await api("/api/admin/telegram/setup",{method:"POST",body:"{}"});m.className="success";m.textContent="Telegram webhook connected."}catch(err){m.className="error";m.textContent=err.message}};$("#add").onclick=$("#addLink").onclick=()=>addOwner(plans);
$("#paymentSettingsForm").onsubmit=async e=>{e.preventDefault();const msg=$("#paymentSettingsMsg");msg.textContent="Saving...";try{await api("/api/admin/settings",{method:"PATCH",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});msg.className="success";msg.textContent="Payment details saved."}catch(err){msg.className="error";msg.textContent=err.message}};
$("#pricingForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),payload={plans:plans.map(p=>({code:p.code,name:f.get("name_"+p.code),monthly_price:Number(f.get("price_"+p.code)),description:f.get("description_"+p.code),is_active:p.code==="free"?true:f.get("active_"+p.code)==="on"}))};const msg=$("#pricingMsg");msg.textContent="Saving...";try{await api("/api/admin/plans",{method:"PATCH",body:JSON.stringify(payload)});msg.textContent="Saved successfully.";setTimeout(admin,450)}catch(e){msg.className="error";msg.textContent=e.message}};
document.querySelectorAll("[data-apply-plan]").forEach(b=>b.onclick=async()=>{const row=b.closest("tr");const select=row?.querySelector("select[data-plan]");if(!select||select.dataset.plan!==b.dataset.applyPlan){alert("تعذر تحديد حساب المتجر. حدّث الصفحة وحاول مرة أخرى.");return}const chosen=select.value;if(!confirm("تأكيد تغيير باقة هذا المتجر إلى "+(select.options[select.selectedIndex]?.textContent||chosen)+"؟"))return;const original=b.textContent;b.disabled=true;b.classList.add("is-saving");b.textContent="⟳ جاري تغيير الباقة...";row.classList.remove("kh-plan-updated");try{const result=await api("/api/admin/"+encodeURIComponent(b.dataset.applyPlan),{method:"PATCH",body:JSON.stringify({plan:chosen})});if(!result.ok)throw new Error("لم يتم تأكيد حفظ الباقة");b.classList.remove("is-saving");b.classList.add("is-success");b.textContent="✓ تم تحديث الباقة والسعر";row.classList.add("kh-plan-updated");await new Promise(resolve=>setTimeout(resolve,850));await admin()}catch(e){b.classList.remove("is-saving");alert(e.message);b.disabled=false;b.textContent=original}});
document.querySelectorAll("[data-recovery]").forEach(x=>x.onclick=async()=>{
 if(!confirm("إنشاء كود استعادة جديد لـ "+x.dataset.owner+" ("+x.dataset.email+")؟ أي كود سابق للحساب هيتوقف."))return;
 try{
  const result=await api("/api/admin/users/"+encodeURIComponent(x.dataset.recovery)+"/recovery",{method:"POST",body:"{}"});
  const modal=document.createElement("div");modal.className="modal-back";
  modal.innerHTML='<div class="modal"><div class="eyebrow">استعادة حساب متجر</div><h2>كود استعادة مؤقت</h2><p class="muted small">صاحب الحساب: '+esc(result.owner_name)+' · '+esc(result.email)+'</p><div class="recovery-code" dir="ltr">'+esc(result.code)+'</div><p class="notice">الكود صالح لمدة 15 دقيقة ويستخدم مرة واحدة. أرسله لصاحب الحساب بعد التأكد من هويته، ولا تشاركه مع أي شخص آخر.</p><div class="actions"><button class="btn" id="copyOwnerCode">نسخ الكود</button><button class="btn secondary" id="closeOwnerCode">إغلاق</button></div></div>';
  document.body.append(modal);$("#copyOwnerCode").onclick=()=>GenUI.copy(result.code);$("#closeOwnerCode").onclick=()=>modal.remove();
 }catch(e){alert(e.message)}
});
document.querySelectorAll("[data-save-price]").forEach(x=>x.onclick=async()=>{const input=document.querySelector(`[data-account-price="${x.dataset.savePrice}"]`);const price=Number(input?.value);if(!Number.isSafeInteger(price)||price<0||price>10000000){alert("Enter a valid whole EGP amount.");return}try{await api("/api/admin/"+x.dataset.savePrice,{method:"PATCH",body:JSON.stringify({monthly_price_egp:price})});alert("Account monthly price saved.");admin()}catch(e){alert(e.message)}});document.querySelectorAll("[data-renew]").forEach(x=>x.onclick=async()=>{if(!confirm("Renew this store for another 30 days?"))return;try{await api("/api/admin/"+x.dataset.renew,{method:"PATCH",body:JSON.stringify({renew:true})});admin()}catch(e){alert(e.message)}});
 document.querySelectorAll("[data-toggle]").forEach(x=>x.onclick=async()=>{let status=x.dataset.state==="active"?"suspended":"active";if(!confirm((status==="suspended"?"Suspend":"Activate")+" this store?"))return;try{await api("/api/admin/"+x.dataset.toggle,{method:"PATCH",body:JSON.stringify({status})});admin()}catch(e){alert(e.message)}});
document.querySelectorAll("[data-remove]").forEach(x=>x.onclick=async()=>{if(!confirm("Permanently delete this store, owner, products and orders?"))return;try{await api("/api/admin/"+x.dataset.remove,{method:"DELETE"});admin()}catch(e){alert(e.message)}});
}
async function openRenewalModal(){
 const modal=document.createElement("div");modal.className="modal-back";modal.innerHTML='<div class="modal"><div class="modal-head"><div><div class="eyebrow">SUBSCRIPTION RENEWAL</div><h2>تجديد الاشتراك</h2></div><button class="icon-close" id="closeRenewal">×</button></div><div id="renewalInfo" class="notice">جاري تحميل بيانات الدفع...</div><form id="renewalForm"><div class="field"><label>طريقة الدفع</label><select name="payment_method" required><option value="wallet">محفظة موبايل</option><option value="instapay">InstaPay</option><option value="telda">Telda</option></select></div><div class="field"><label>رقم العملية / مرجع التحويل</label><input name="transaction_reference" required minlength="4" maxlength="120" placeholder="أدخل مرجع التحويل بعد الدفع"></div><button class="btn full">إرسال طلب التجديد للمراجعة</button><div id="renewalMsg"></div></form></div>';document.body.append(modal);
 modal.querySelector("#closeRenewal").onclick=()=>modal.remove();
 try{
  const data=await api("/api/renewals");const s=data.settings||{},latest=data.latest;
  modal.querySelector("#renewalInfo").innerHTML='<b>المبلغ المطلوب: '+money(data.amount_egp)+'</b><p>محفظة الموبايل: <b dir="ltr">'+esc(s.payment_wallet_number||"غير متاحة")+'</b></p><p>InstaPay: <b dir="ltr">'+esc(s.payment_instapay_username||"غير متاح")+'</b></p><p>Telda: <b dir="ltr">'+esc(s.payment_telda_username||"غير متاح")+'</b></p>'+(latest?'<p>آخر طلب: '+esc(latest.status)+' · '+esc(latest.transaction_reference)+'</p>':'')+'<small>حوّل المبلغ أولًا، ثم أرسل رقم العملية. لن يتجدد الاشتراك إلا بعد مراجعة الإدارة.</small>';
  if(latest?.status==="pending"){modal.querySelector("#renewalForm").hidden=true}
 }catch(e){modal.querySelector("#renewalInfo").textContent=e.message;modal.querySelector("#renewalForm").hidden=true}
 modal.querySelector("#renewalForm").onsubmit=async e=>{e.preventDefault();const msg=modal.querySelector("#renewalMsg");msg.textContent="جاري إرسال الطلب...";try{await api("/api/renewals",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});msg.className="success";msg.textContent="تم إرسال الطلب إلى الإدارة. ستظهر نتيجة المراجعة هنا.";e.target.hidden=true}catch(err){msg.className="error";msg.textContent=err.message}};
}
async function showAdminPlanChanges(){
 const modal=document.createElement("div");modal.className="modal-back";
 modal.innerHTML='<section class="modal admin-support-modal" dir="rtl"><div class="modal-head"><div><div class="eyebrow">SUBSCRIPTION MANAGEMENT</div><h2>طلبات تغيير الباقة</h2><p class="muted small">راجع الباقة المطلوبة ووافق أو ارفض الطلب.</p></div><button class="icon-close" id="closePlanRequests">×</button></div><div id="adminPlanRequestsList">جاري تحميل الطلبات...</div></section>';
 document.body.append(modal);modal.querySelector("#closePlanRequests").onclick=()=>modal.remove();
 const load=async()=>{
  const area=modal.querySelector("#adminPlanRequestsList");
  try{
   const data=await api("/api/admin/plan-requests"),requests=data.requests||[];
   area.innerHTML=requests.map(r=>'<article class="card admin-plan-request"><div class="content-head"><div><b>'+esc(r.store_name)+'</b><p class="muted small">'+esc(r.owner_name)+' · '+esc(r.owner_email)+'</p></div><span class="pill '+(r.status==="approved"?"green":r.status==="rejected"?"red":"")+'">'+({pending:"قيد المراجعة",approved:"تمت الموافقة",rejected:"مرفوض"})[r.status]+'</span></div><div class="grid2"><div><small>الباقة الحالية</small><b>'+esc(r.display_current_plan||r.current_plan||r.actual_plan||"غير محدد")+'</b></div><div><small>الباقة المطلوبة</small><b>'+esc(r.display_requested_plan||r.requested_plan||"غير محدد")+'</b></div></div><p class="muted small">تاريخ الطلب: '+esc(r.created_at||"")+'</p>'+(r.customer_note?'<div class="notice">ملاحظة العميل: '+esc(r.customer_note)+'</div>':'')+(r.admin_note?'<div class="notice">ملاحظة الإدارة: '+esc(r.admin_note)+'</div>':'')+(r.status==="pending"?'<div class="field"><label>ملاحظة للعميل (اختياري)</label><textarea rows="2" maxlength="500" data-admin-plan-note="'+esc(r.id)+'"></textarea></div><div class="actions"><button type="button" class="btn" data-plan-decision="approved" data-request-id="'+esc(r.id)+'">الموافقة وتغيير الباقة</button><button type="button" class="btn danger" data-plan-decision="rejected" data-request-id="'+esc(r.id)+'">رفض الطلب</button></div>':'')+'</article>').join("")||'<div class="empty">لا توجد طلبات تغيير باقة حتى الآن.</div>';
   area.querySelectorAll("[data-plan-decision]").forEach(b=>b.onclick=async()=>{const decision=b.dataset.planDecision,label=decision==="approved"?"الموافقة وتغيير الباقة":"رفض الطلب";if(!confirm("تأكيد "+label+"؟"))return;b.disabled=true;const note=area.querySelector('[data-admin-plan-note="'+b.dataset.requestId+'"]')?.value||"";try{await api("/api/admin/plan-requests/"+encodeURIComponent(b.dataset.requestId),{method:"PATCH",body:JSON.stringify({decision,admin_note:note})});await load();if(decision==="approved")await admin()}catch(e){alert(e.message);b.disabled=false}});
  }catch(e){area.innerHTML='<p class="error">'+esc(e.message)+'</p>'}
 };
 await load();
}
async function showSupportAgents(){
 const modal=document.createElement("div");modal.className="modal-back";modal.innerHTML='<div class="modal admin-support-modal"><div class="modal-head"><div><div class="eyebrow">LEAST-PRIVILEGE ACCESS</div><h2>موظفو خدمة العملاء</h2><p class="muted small">حسابات مستقلة للرد على التذاكر فقط، دون صلاحيات الباقات أو المدفوعات أو إدارة المتاجر.</p></div><button class="icon-close" id="closeAgents">×</button></div><form id="newSupportAgent" class="card"><h3>إضافة موظف دعم</h3><div class="field"><label>اسم الموظف</label><input name="name" required minlength="2" maxlength="80"></div><div class="field"><label>البريد الإلكتروني</label><input name="email" type="email" required maxlength="190"></div><div class="field"><label>كلمة مرور مؤقتة (10 أحرف على الأقل)</label><input name="password" type="password" required minlength="10"></div><button class="btn">إنشاء حساب الدعم</button><div id="agentCreateMsg"></div></form><div class="content-head"><h3>الحسابات الحالية</h3><button class="btn secondary small" id="refreshAgents">تحديث</button></div><div id="supportAgentList">جاري التحميل...</div></div>';document.body.append(modal);
 modal.querySelector("#closeAgents").onclick=()=>modal.remove();
 const load=async()=>{const area=modal.querySelector("#supportAgentList");try{const d=await api("/api/admin/support/agents");area.innerHTML=(d.agents||[]).map(x=>'<article class="card" style="margin:8px 0"><div class="content-head"><div><b>'+esc(x.name)+'</b><p class="muted small">'+esc(x.email)+'</p></div><span class="pill '+(x.is_active?"green":"red")+'">'+(x.is_active?"نشط":"موقوف")+'</span></div><div class="actions"><a class="btn secondary small" href="/support-agent" target="_blank">بوابة الموظف</a><button class="btn '+(x.is_active?"danger":"secondary")+' small" data-agent-toggle="'+esc(x.id)+'" data-active="'+x.is_active+'">'+(x.is_active?"إيقاف الحساب":"تفعيل الحساب")+'</button></div></article>').join("")||'<div class="empty">لم تتم إضافة موظفي دعم بعد.</div>';area.querySelectorAll("[data-agent-toggle]").forEach(b=>b.onclick=async()=>{try{await api("/api/admin/support/agents/"+encodeURIComponent(b.dataset.agentToggle),{method:"PATCH",body:JSON.stringify({is_active:b.dataset.active!=="1"})});await load()}catch(e){alert(e.message)}})}catch(e){area.innerHTML='<p class="error">'+esc(e.message)+'</p>'}};
 modal.querySelector("#refreshAgents").onclick=load;
 modal.querySelector("#newSupportAgent").onsubmit=async e=>{e.preventDefault();const msg=modal.querySelector("#agentCreateMsg");msg.textContent="جاري إنشاء الحساب...";try{await api("/api/admin/support/agents",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});msg.className="success";msg.textContent="تم إنشاء حساب الموظف.";e.target.reset();await load()}catch(err){msg.className="error";msg.textContent=err.message}};
 await load();
}
async function supportAgentPortal(){
 let agent;
 try{agent=(await api("/api/support/auth/me")).user}catch{
  shell('<div class="auth admin-auth"><a class="admin-brand" href="/">'+batMark()+'<span><b>KHOFASH SUPPORT</b><small>STAFF PORTAL</small></span></a><div class="card admin-login-card"><div class="eyebrow">CUSTOMER CARE</div><h2>دخول موظف الدعم</h2><p class="muted small">استخدم بيانات حساب الدعم الذي أنشأه مدير المنصة.</p><form id="supportAgentLogin"><div class="field"><label>البريد الإلكتروني</label><input name="email" type="email" required autocomplete="username"></div><div class="field"><label>كلمة المرور</label><input name="password" type="password" required autocomplete="current-password"></div><button class="btn full">دخول</button><div id="supportAgentLoginMsg"></div></form></div><a class="muted small" href="/">العودة للموقع</a></div>');
  document.querySelector("#supportAgentLogin").onsubmit=async e=>{e.preventDefault();const msg=document.querySelector("#supportAgentLoginMsg");try{await api("/api/support/auth/login",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});await supportAgentPortal()}catch(err){msg.className="error";msg.textContent=err.message}};
  return;
 }
 shell('<div class="admin-console"><div class="wrap"><header class="top admin-top"><a class="admin-brand" href="/">'+batMark()+'<span><b>KHOFASH SUPPORT</b><small>STAFF PORTAL</small></span></a><div class="nav"><span>'+esc(agent.name)+'</span><span class="admin-tag">SUPPORT STAFF</span><button class="btn ghost" id="supportAgentLogout">Sign out</button></div></header><section class="admin-hero"><div class="admin-hero-mark">'+batMark()+'</div><div><div class="eyebrow">CUSTOMER CARE</div><h1>Support inbox</h1><p>Handle customer questions and resolve tickets. Store and billing controls are not available to support staff.</p></div></section><main class="content"><div class="content-head"><div><h2>تذاكر العملاء</h2><p class="muted small">اختر تذكرة لعرض المحادثة والرد عليها.</p></div><button class="btn secondary" id="agentRefresh">تحديث</button></div><div id="staffSupportList" class="support-ticket-list"></div><div id="adminSupportConversation"></div></main></div></div>');
 document.querySelector("#supportAgentLogout").onclick=async()=>{await api("/api/support/auth/logout",{method:"POST"});location.href="/support-agent"};
 const load=async()=>{const area=document.querySelector("#staffSupportList");try{const d=await api("/api/admin/support");area.innerHTML=(d.tickets||[]).map(t=>'<button class="card support-ticket" type="button" data-staff-ticket="'+esc(t.id)+'"><span class="pill '+(t.priority==="urgent"?"red":t.priority==="high"?"trial-pill":"")+'">'+esc(t.priority.toUpperCase())+'</span><b>'+esc(t.subject)+'</b><small>'+esc(t.store_name)+' · '+esc(t.owner_name)+' · '+esc(t.owner_email)+'</small><small>'+esc(({open:"مفتوحة",in_progress:"قيد العمل",waiting_customer:"بانتظار العميل",resolved:"تم الحل"})[t.status]||t.status)+'</small><p class="muted small">'+esc(t.last_message||"")+'</p></button>').join("")||'<div class="empty">لا توجد تذاكر دعم.</div>';area.querySelectorAll("[data-staff-ticket]").forEach(b=>b.onclick=()=>openAdminTicket(b.dataset.staffTicket,document))}catch(e){area.innerHTML='<p class="error">'+esc(e.message)+'</p>'}};
 document.querySelector("#agentRefresh").onclick=load;await load();
}
async function showAdminRenewals(){
 const modal=document.createElement("div");modal.className="modal-back";
 modal.innerHTML='<div class="modal admin-support-modal"><div class="modal-head"><div><div class="eyebrow">PAYMENT REVIEW</div><h2>مراجعة طلبات الدفع والتجديد</h2><p class="muted small">طلبات تجديد الاشتراك وطلبات ترقية الباقات المدفوعة بعد التحقق من التحويل.</p></div><button class="icon-close" id="closeRenewals">×</button></div><div id="renewalAdminList">جاري تحميل الطلبات...</div></div>';
 document.body.append(modal);modal.querySelector("#closeRenewals").onclick=()=>modal.remove();
 const load=async()=>{
  const area=modal.querySelector("#renewalAdminList");
  try{
   await api("/api/admin/plan-requests/notify-pending",{method:"POST",body:"{}"}).catch(()=>null);
   const [renewalData,planData]=await Promise.all([api("/api/admin/renewals"),api("/api/admin/plan-requests")]);
   const renewals=renewalData.requests||[],paidPlans=planData.payment_intents||[];
   const planCards=paidPlans.map(r=>{
    const verified=r.payment_status==="completed",reviewable=verified&&r.request_status==="pending";
    const statusLabel=reviewable?"بانتظار مراجعة المدير":verified?"الدفع متحقق":r.payment_status==="expired"?"انتهت صلاحية الدفع":"بانتظار تأكيد الدفع";
    return '<article class="card renewal-review-card"><div class="content-head"><div><b>'+esc(r.store_name)+' · '+esc(r.owner_name)+'</b><p class="muted small">'+esc(r.owner_email)+' · ترقية إلى '+esc(r.requested_plan)+'</p></div><span class="pill '+(reviewable?"trial-pill":verified?"green":"")+'">'+statusLabel+'</span></div><div class="renewal-review-grid"><div><small>المبلغ المطلوب</small><b>'+money(r.amount_egp)+'</b></div><div><small>الباقة الحالية</small><b>'+esc(r.current_plan)+'</b></div><div><small>الباقة المطلوبة</small><b>'+esc(r.requested_plan)+'</b></div><div><small>مرجع الدفع</small><b dir="ltr">'+esc(r.id)+'</b></div></div><p class="muted small">تاريخ بدء الدفع: '+esc(r.created_at||"")+'</p>'+(reviewable?'<div class="actions renewal-review-actions"><button class="btn" data-paid-plan-approve="'+esc(r.id)+'">✓ الموافقة وتطبيق الباقة والثيم</button><button class="btn danger" data-paid-plan-reject="'+esc(r.id)+'">رفض الطلب</button></div>':verified?'<p class="muted small">تم التحقق من الدفع؛ لا يوجد طلب مراجعة معلق مرتبط به.</p>':'<p class="muted small">عملية الدفع مسجلة في النظام، ولن يتم تفعيل الباقة قبل التحقق من التحويل.</p>')+'</article>';
   }).join("");
   const renewalCards=renewals.map(r=>'<article class="card renewal-review-card"><div class="content-head"><div><b>'+esc(r.store_name)+' · '+esc(r.owner_name)+'</b><p class="muted small">'+esc(r.owner_email)+' · '+esc(r.plan)+'</p></div><span class="pill '+(r.status==="pending"?"trial-pill":r.status==="approved"?"green":"red")+'">'+esc(({pending:"بانتظار المراجعة",approved:"تمت الموافقة",rejected:"مرفوض",notification_failed:"تعذر الإشعار"})[r.status]||r.status)+'</span></div><div class="renewal-review-grid"><div><small>المبلغ</small><b>'+money(r.amount_egp)+'</b></div><div><small>طريقة الدفع</small><b>'+esc(({wallet:"محفظة موبايل",instapay:"InstaPay",telda:"Telda"})[r.payment_method]||r.payment_method)+'</b></div><div><small>مرجع التحويل</small><b dir="ltr">'+esc(r.transaction_reference)+'</b></div><div><small>تاريخ الطلب</small><b>'+new Date(r.created_at+"Z").toLocaleString("ar-EG")+'</b></div></div>'+(r.status==="pending"?'<div class="actions renewal-review-actions"><button class="btn approve-renewal" data-renewal-approve="'+esc(r.id)+'">✓ الموافقة وتجديد 30 يوم</button><button class="btn danger" data-renewal-reject="'+esc(r.id)+'">رفض الطلب</button></div>':'<p class="muted small">تمت المراجعة في '+(r.decided_at?new Date(Number(r.decided_at)).toLocaleString("ar-EG"):"—")+'</p>')+'</article>').join("");
   area.innerHTML=(planCards?'<h3>طلبات دفع وتغيير الباقات</h3>'+planCards:'')+(renewalCards?'<h3 style="margin-top:18px">طلبات تجديد الاشتراك</h3>'+renewalCards:'')||'<div class="empty">لا توجد طلبات دفع حتى الآن.</div>';
   area.querySelectorAll("[data-paid-plan-approve],[data-paid-plan-reject]").forEach(b=>b.onclick=async()=>{
    const id=b.dataset.paidPlanApprove||b.dataset.paidPlanReject,decision=b.hasAttribute("data-paid-plan-approve")?"approved":"rejected";
    if(!confirm(decision==="approved"?"تأكيد اعتماد الدفع وتطبيق الباقة والثيم؟":"تأكيد رفض طلب تغيير الباقة؟"))return;
    b.disabled=true;
    try{await api("/api/admin/plan-requests/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify({decision,admin_note:"تمت المراجعة من صفحة طلبات الدفع."})});await load();if(decision==="approved")await admin()}catch(e){alert(e.message);b.disabled=false}
   });
   area.querySelectorAll("[data-renewal-approve]").forEach(b=>b.onclick=async()=>{if(!confirm("تأكيد استلام المبلغ والموافقة على التجديد لمدة 30 يومًا؟"))return;b.disabled=true;try{await api("/api/admin/renewals/"+encodeURIComponent(b.dataset.renewalApprove),{method:"PATCH",body:JSON.stringify({decision:"approved"})});await load()}catch(e){alert(e.message);b.disabled=false}});
   area.querySelectorAll("[data-renewal-reject]").forEach(b=>b.onclick=async()=>{const reason=prompt("سبب الرفض (اختياري):")??null;if(reason===null)return;b.disabled=true;try{await api("/api/admin/renewals/"+encodeURIComponent(b.dataset.renewalReject),{method:"PATCH",body:JSON.stringify({decision:"rejected",reason})});await load()}catch(e){alert(e.message);b.disabled=false}});
  }catch(e){area.innerHTML='<p class="error">'+esc(e.message)+'</p>'}
 };
 await load();
}
async function showAdminFinance(){
 const panel=document.querySelector(".admin-console .content");
 if(!panel)return;
 panel.innerHTML='<div class="content-head"><div><div class="eyebrow">PLATFORM ANALYTICS</div><h2>التحليل المالي</h2><p class="muted small">الإيرادات المحصلة فعليًا والمصروفات وصافي الربح واتجاهه.</p></div><button class="btn secondary" id="financeRefresh">تحديث</button></div><div id="financeView">جاري تحميل التحليل...</div>';
 const load=async()=>{
  let d;
  try{d=await api("/api/admin/finance")}catch(error){const view=document.querySelector("#financeView");if(view)view.innerHTML='<p class="error">'+esc(error.message)+'</p>';return}
  const summary=d.summary||{};
  const money=value=>new Intl.NumberFormat("ar-EG",{style:"currency",currency:"EGP",maximumFractionDigits:0}).format(Number(value||0));
  const trend=value=>value===null||value===undefined?"لا توجد مقارنة":(Number(value)>=0?"↑ ":"↓ ")+Math.abs(Number(value)).toFixed(1)+"%";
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
async function showAdminChatInbox(){
 const panel=document.querySelector(".admin-console .content");if(!panel)return;
 panel.innerHTML='<div class="content-head"><div><div class="eyebrow">CUSTOMER MESSAGING</div><h2>محادثات الموقع</h2><p class="muted small">رسائل الزوار والعملاء والمحادثات التي حوّلها المساعد لخدمة العملاء.</p></div><button class="btn secondary" id="chatRefresh">تحديث</button></div><div id="adminChatList" class="admin-chat-list">جاري تحميل المحادثات...</div><div id="adminChatDetail"></div>';
 let activeChatId=null;
 const load=async()=>{try{const d=await api("/api/admin/chat");const list=document.querySelector("#adminChatList");list.innerHTML=(d.chats||[]).map(c=>'<button class="card admin-chat-row" data-chat="'+esc(c.id)+'"><b>'+esc(c.guest_name||"زائر")+'</b><small>'+esc(c.guest_email||"بدون بريد")+' · '+esc(c.status)+'</small><p>'+esc(c.last_message||"")+'</p>'+(c.needs_human?'<span class="pill red">يتطلب رد الإدارة</span>':'')+'</button>').join("")||'<p class="muted">لا توجد محادثات بعد.</p>';list.querySelectorAll("[data-chat]").forEach(b=>b.onclick=()=>open(b.dataset.chat))}catch(e){document.querySelector("#adminChatList").textContent=e.message}};
 const open=async id=>{activeChatId=id;const area=document.querySelector("#adminChatDetail");try{const d=await api("/api/admin/chat/"+encodeURIComponent(id));area.innerHTML='<section class="card support-chat"><div class="content-head"><div><h3>'+esc(d.chat.guest_name)+'</h3><small>'+esc(d.chat.guest_email||"بدون بريد")+'</small></div><span class="pill">'+esc(d.chat.status)+'</span></div><div class="support-messages">'+(d.messages||[]).map(m=>'<article class="support-message '+(m.sender_type==="admin"?"mine":"theirs")+'"><small>'+esc(m.sender_type==="admin"?"الإدارة":m.sender_type==="assistant"?"المساعد الآلي":"العميل")+'</small><p>'+esc(m.message)+'</p></article>').join("")+'</div><form id="adminChatReply"><textarea name="message" rows="3" maxlength="3000" required placeholder="اكتب ردك للعميل"></textarea><button class="btn">إرسال الرد</button><button class="btn secondary" type="button" id="resolveChat">إنهاء المحادثة</button></form></section>';
 const form=document.querySelector("#adminChatReply");form.onsubmit=async e=>{e.preventDefault();const message=new FormData(form).get("message");try{await api("/api/admin/chat/"+encodeURIComponent(id),{method:"POST",body:JSON.stringify({message})});await open(id);await load()}catch(err){alert(err.message)}};
 document.querySelector("#resolveChat").onclick=async()=>{try{await api("/api/admin/chat/"+encodeURIComponent(id),{method:"POST",body:JSON.stringify({status:"resolved"})});await open(id);await load()}catch(err){alert(err.message)}};
 }catch(e){area.innerHTML='<p class="error">'+esc(e.message)+'</p>'}};
 document.querySelector("#chatRefresh").onclick=load;await load();const chatRefreshTimer=setInterval(async()=>{if(!document.querySelector("#adminChatList")){clearInterval(chatRefreshTimer);return;}await load();if(activeChatId){try{const d=await api("/api/admin/chat/"+encodeURIComponent(activeChatId));const box=document.querySelector("#adminChatDetail .support-messages");if(box){const nearBottom=box.scrollHeight-box.scrollTop-box.clientHeight<60;box.innerHTML=(d.messages||[]).map(m=>'<article class="support-message '+(m.sender_type==="admin"?"mine":"theirs")+'"><small>'+esc(m.sender_type==="admin"?"الإدارة":m.sender_type==="assistant"?"المساعد الآلي":"العميل")+'</small><p>'+esc(m.message)+'</p></article>').join("");if(nearBottom)box.scrollTop=box.scrollHeight;}}catch{}}},5000);
}

async function renderCustomerSupport(panel){
 panel.innerHTML='<div class="content-head"><div><div class="eyebrow">CUSTOMER CARE</div><h2>خدمة العملاء</h2><p class="muted small">افتح تذكرة، تابع الردود، واحتفظ بكل محادثات الدعم في مكان واحد.</p></div></div><div class="card"><h3>فتح طلب دعم جديد</h3><form id="supportNewForm"><div class="field"><label>عنوان المشكلة</label><input name="subject" required minlength="4" maxlength="100" placeholder="اكتب عنوانًا واضحًا للمشكلة"></div><div class="field"><label>نوع الطلب</label><select name="category"><option value="general">استفسار عام</option><option value="billing">الاشتراكات والفواتير</option><option value="orders">الطلبات</option><option value="products">المنتجات</option><option value="technical">مشكلة تقنية</option><option value="account">الحساب</option></select></div><div class="field"><label>اشرح المشكلة</label><textarea name="message" required minlength="5" maxlength="3000" rows="4"></textarea></div><button class="btn">إرسال إلى خدمة العملاء</button><span id="supportNewMsg" class="muted small"></span></form></div><div class="content-head" style="margin-top:22px"><h3>تذاكر الدعم السابقة</h3><button class="btn secondary small" id="supportRefresh">تحديث</button></div><div id="supportTicketList" class="support-ticket-list"><div class="muted">جاري تحميل التذاكر...</div></div><div id="supportConversation"></div>';
 const load=async()=>{const target=document.querySelector("#supportTicketList");try{const data=await api("/api/support/tickets");target.innerHTML=(data.tickets||[]).map(t=>'<button class="card support-ticket" type="button" data-customer-ticket="'+esc(t.id)+'"><span class="pill">'+esc(({open:"مفتوحة",in_progress:"قيد العمل",waiting_customer:"بانتظارك",resolved:"تم الحل"})[t.status]||t.status)+'</span><b>'+esc(t.subject)+'</b><small>'+esc(t.category)+' · '+new Date(t.updated_at+"Z").toLocaleString("ar-EG")+'</small><p class="muted small">'+esc(t.last_message||"")+'</p></button>').join("")||'<div class="empty">لا توجد تذاكر حتى الآن.</div>';target.querySelectorAll("[data-customer-ticket]").forEach(b=>b.onclick=()=>openCustomerTicket(b.dataset.customerTicket))}catch(e){target.innerHTML='<p class="error">'+esc(e.message)+'</p>'}};
 document.querySelector("#supportNewForm").onsubmit=async e=>{e.preventDefault();const msg=document.querySelector("#supportNewMsg");msg.textContent="جاري الإرسال...";try{await api("/api/support/tickets",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});e.target.reset();msg.className="success";msg.textContent="تم إرسال التذكرة بنجاح.";await load()}catch(err){msg.className="error";msg.textContent=err.message}};
 document.querySelector("#supportRefresh").onclick=load;await load();
}
async function openCustomerTicket(ticketId){
 const area=document.querySelector("#supportConversation");if(!area)return;area.innerHTML='<div class="card muted">جاري فتح المحادثة...</div>';
 try{const data=await api("/api/support/tickets/"+encodeURIComponent(ticketId));area.innerHTML='<section class="card support-chat"><div class="content-head"><div><div class="eyebrow">SUPPORT TICKET</div><h3>'+esc(data.ticket.subject)+'</h3></div><span class="pill">'+esc(data.ticket.status)+'</span></div><div class="support-messages">'+(data.messages||[]).map(m=>'<article class="support-message '+(m.sender_type==="customer"?"mine":"theirs")+'"><small>'+(m.sender_type==="customer"?"أنت":"خدمة العملاء")+' · '+new Date(m.created_at+"Z").toLocaleString("ar-EG")+'</small><p>'+esc(m.message)+'</p></article>').join("")+'</div>'+(data.ticket.status==="resolved"?'<p class="muted small">تم حل هذه التذكرة. افتح تذكرة جديدة إذا احتجت مساعدة أخرى.</p>':'<form id="customerReplyForm"><div class="field"><label>ردك</label><textarea name="message" rows="3" maxlength="3000" required></textarea></div><button class="btn">إرسال الرد</button><span id="customerReplyMsg" class="muted small"></span></form>')+'</section>';
 const form=document.querySelector("#customerReplyForm");if(form)form.onsubmit=async e=>{e.preventDefault();const msg=document.querySelector("#customerReplyMsg");try{await api("/api/support/tickets/"+encodeURIComponent(ticketId),{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});await openCustomerTicket(ticketId)}catch(err){msg.className="error";msg.textContent=err.message}};
 }catch(e){area.innerHTML='<div class="card error">'+esc(e.message)+'</div>'}
}
async function showAdminSupport(){
 const overlay=document.createElement("div");overlay.className="modal-back";overlay.innerHTML='<div class="modal admin-support-modal"><div class="modal-head"><div><div class="eyebrow">CUSTOMER CARE</div><h2>صندوق خدمة العملاء</h2><p class="muted small">كل طلبات الدعم الواردة من أصحاب المتاجر.</p></div><button class="icon-close" id="closeSupport">×</button></div><div id="adminSupportList" class="support-ticket-list">جاري تحميل التذاكر...</div><div id="adminSupportConversation"></div></div>';document.body.append(overlay);
 overlay.querySelector("#closeSupport").onclick=()=>overlay.remove();
 const load=async()=>{const list=overlay.querySelector("#adminSupportList");try{const data=await api("/api/admin/support");list.innerHTML=(data.tickets||[]).map(t=>'<button class="card support-ticket" type="button" data-admin-ticket="'+esc(t.id)+'"><span class="pill '+(t.priority==="urgent"?"red":t.priority==="high"?"trial-pill":"")+'">'+esc(t.priority.toUpperCase())+'</span><b>'+esc(t.subject)+'</b><small>'+esc(t.store_name)+' · '+esc(t.owner_name)+' · '+esc(t.owner_email)+'</small><small>'+esc(({open:"مفتوحة",in_progress:"قيد العمل",waiting_customer:"بانتظار العميل",resolved:"تم الحل"})[t.status]||t.status)+'</small><p class="muted small">'+esc(t.last_message||"")+'</p></button>').join("")||'<div class="empty">لا توجد تذاكر دعم.</div>';list.querySelectorAll("[data-admin-ticket]").forEach(b=>b.onclick=()=>openAdminTicket(b.dataset.adminTicket,overlay))}catch(e){list.innerHTML='<p class="error">'+esc(e.message)+'</p>'}};
 await load();
}
async function openAdminTicket(ticketId,overlay){
 const area=overlay.querySelector("#adminSupportConversation");area.innerHTML='<div class="card muted">جاري فتح التذكرة...</div>';
 try{const data=await api("/api/admin/support/"+encodeURIComponent(ticketId));const t=data.ticket;area.innerHTML='<section class="card support-chat"><div class="content-head"><div><div class="eyebrow">'+esc(t.store_name)+' · '+esc(t.owner_name)+'</div><h3>'+esc(t.subject)+'</h3><small>'+esc(t.owner_email)+' · '+esc(t.category)+'</small></div><span class="pill">'+esc(t.status)+'</span></div><div class="support-messages">'+(data.messages||[]).map(m=>'<article class="support-message '+(m.sender_type==="admin"?"mine":"theirs")+'"><small>'+(m.sender_type==="admin"?"الإدارة":"العميل")+' · '+new Date(m.created_at+"Z").toLocaleString("ar-EG")+'</small><p>'+esc(m.message)+'</p></article>').join("")+'</div><form id="adminSupportReply"><div class="field"><label>الرد على العميل</label><textarea name="message" rows="3" maxlength="3000" placeholder="اكتب ردًا واضحًا ومهنيًا..."></textarea></div><div class="grid2"><div class="field"><label>حالة التذكرة</label><select name="status"><option value="open">مفتوحة</option><option value="in_progress">قيد العمل</option><option value="waiting_customer" selected>بانتظار العميل</option><option value="resolved">تم الحل</option></select></div><div class="field"><label>الأولوية</label><select name="priority"><option value="normal" '+(t.priority==="normal"?"selected":"")+'>عادية</option><option value="high" '+(t.priority==="high"?"selected":"")+'>مهمة</option><option value="urgent" '+(t.priority==="urgent"?"selected":"")+'>عاجلة</option></select></div></div><button class="btn">حفظ وإرسال الرد</button><span id="adminSupportMsg" class="muted small"></span></form></section>';
 document.querySelector("#adminSupportReply").onsubmit=async e=>{e.preventDefault();const msg=document.querySelector("#adminSupportMsg");try{await api("/api/admin/support/"+encodeURIComponent(ticketId),{method:"PATCH",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});await openAdminTicket(ticketId,overlay)}catch(err){msg.className="error";msg.textContent=err.message}};
 }catch(e){area.innerHTML='<div class="card error">'+esc(e.message)+'</div>'}
}
function addOwner(plans=[]){let b=document.createElement("div");b.className="modal-back";b.innerHTML=`<div class="modal"><h2>Create store owner</h2><p class="muted small">Create the login and choose the owner's plan.</p><form id="newOwner">${[["owner_name","Owner full name","text"],["email","Email address","email"],["store_name","Store name","text"],["slug","Store URL slug (optional)","text"],["password","Temporary password (10+ characters)","password"]].map(([n,l,t])=>`<div class="field"><label>${l}</label><input name="${n}" type="${t}" ${n==="password"?"minlength=10":""} ${n!=="slug"?"required":""}></div>`).join("")}<div class="field"><label>Subscription plan</label><select name="plan">${plans.filter(p=>p.is_active).map(p=>`<option value="${esc(p.code)}">${esc(p.code==="free"?"30-day free trial":p.name)}</option>`).join("")}</select></div><div class="actions"><button class="btn">Create account</button><button type="button" class="btn ghost" id="cancel">Cancel</button></div><div id="msg"></div></form></div>`;document.body.append(b);$("#cancel").onclick=()=>b.remove();$("#newOwner").onsubmit=async e=>{e.preventDefault();try{await api("/api/admin/stores",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});b.remove();admin()}catch(x){$("#msg").className="error";$("#msg").textContent=x.message}}}

async function storefront(slug){
 try{
  const data=await api("/api/public/store/"+encodeURIComponent(slug));
  store=data.store;products=data.products||[];cart={};renderStore();
 }catch(error){
  shell('<main class="auth"><a class="brand" href="/"><img class="brand-icon" src="/khofash-admin-icon.png?v=20261220-original" alt="KHOFASH crowned bat">MASHRO3<span>.</span></a><div class="card"><h2>المتجر غير متاح</h2><p class="muted">'+esc(error.message)+'</p><a class="btn" href="/">العودة للرئيسية</a></div></main>');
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
if(path==="/")landing();
else if(path==="/login")authPage("login");
else if(path==="/register")authPage("register");
else if(path==="/dashboard")dashboard();
else if(path==="/admin")admin();
else if(path==="/support-agent")supportAgentPortal();
else if(path.startsWith("/s/"))storefront(decodeURIComponent(path.slice(3)));
else landing();
