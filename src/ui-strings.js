/* Extra UI strings for the Arabic/English toggle.
 *
 * Each row is one string with an Arabic side and an English side; the translator
 * in ui-translate.js matches a whole text node against either side and renders
 * the other. Rows are additive and live here rather than in app.js's table so the
 * language sweep can grow without touching the route code.
 *
 * Rows that end in a value use a {placeholder} instead of a label glued to a word:
 * "تم إيقاف الحساب. السبب: {reason}" is a sentence, not "السبب: " swapped inside one.
 */

const rows = {
  /* Sign in and sign up */
  "Sign in to manage your store.": "سجّل الدخول لإدارة متجرك.",
  "Set up your store in a few steps.": "أنشئ متجرك في خطوات قليلة.",
  "Already registered?": "مسجل بالفعل؟",
  "Create an account": "أنشئ حسابًا",
  "New to BAYNZO?": "جديد على BAYNZO؟",
  "Referral code (optional)": "كود الإحالة (اختياري)",
  "Enter a referral code": "اكتب كود الإحالة",
  "Do you have a referral code?": "معاك كود إحالة؟",
  "Back to home": "العودة للرئيسية",
  "Please wait...": "جارٍ التنفيذ...",
  "Show password": "إظهار كلمة المرور",
  "Hide password": "إخفاء كلمة المرور",
  "إظهار كلمة المرور": "Show password",
  "إخفاء كلمة المرور": "Hide password",
  "احفظ بريدي وفعّل رمز دخول سريع على هذا الجهاز": "Save my email and turn on a quick sign-in code on this device",
  "Save my email and turn on a quick sign-in code on this device": "احفظ بريدي وفعّل رمز دخول سريع على هذا الجهاز",
  "Password must be at least 8 characters.": "كلمة المرور لازم تكون 8 أحرف على الأقل.",
  "كلمة المرور لازم تكون 8 أحرف على الأقل.": "Password must be at least 8 characters.",
  "Quick sign-in with a 6-digit code": "الدخول برمز سريع من 6 أرقام",
  "الدخول برمز سريع من 6 أرقام": "Quick sign-in with a 6-digit code",
  "Quick sign-in code": "رمز الدخول السريع",
  "رمز الدخول السريع": "Quick sign-in code",
  "Quick sign-in": "دخول سريع",
  "دخول سريع": "Quick sign-in",
  "Forgot your password? Reset it by email": "نسيت كلمة المرور؟ استعدها عبر البريد الإلكتروني",
  "نسيت كلمة المرور؟ استعدها عبر البريد الإلكتروني": "Forgot your password? Reset it by email",
  "Your account is suspended? Request a review": "حسابك موقوف؟ اطلب مراجعة قرار الإيقاف",
  "حسابك موقوف؟ اطلب مراجعة قرار الإيقاف": "Your account is suspended? Request a review",

  /* Email password reset */
  "We will email you a 15-minute reset code. If it does not arrive, check your spam folder.":
    "هنبعت كود استعادة صالح لمدة 15 دقيقة إلى بريدك الإلكتروني. لو لم يصل، راجع مجلد الرسائل غير المرغوب فيها.",
  "هنبعت كود استعادة صالح لمدة 15 دقيقة إلى بريدك الإلكتروني. لو لم يصل، راجع مجلد الرسائل غير المرغوب فيها.":
    "We will email you a 15-minute reset code. If it does not arrive, check your spam folder.",
  "Send reset code": "إرسال كود الاستعادة",
  "إرسال كود الاستعادة": "Send reset code",
  "Reset code (6 digits)": "كود الاستعادة (6 أرقام)",
  "كود الاستعادة (6 أرقام)": "Reset code (6 digits)",
  "New password (at least 10 characters)": "كلمة المرور الجديدة (10 أحرف على الأقل)",
  "Change password": "تغيير كلمة المرور",
  "Changing the password...": "جاري تغيير كلمة المرور...",
  "Request sent.": "تم إرسال الطلب.",
  "Password updated.": "تم تحديث كلمة المرور.",

  /* Ban appeal */
  "Enter the email on the account and a message explaining why the suspension should be reviewed.":
    "اكتب البريد المسجل في الحساب ورسالة توضح سبب طلب مراجعة الإيقاف.",
  "اكتب البريد المسجل في الحساب ورسالة توضح سبب طلب مراجعة الإيقاف.":
    "Enter the email on the account and a message explaining why the suspension should be reviewed.",
  "Reason for the review request": "سبب طلب المراجعة",
  "سبب طلب المراجعة": "Reason for the review request",
  "Send the review request": "إرسال طلب المراجعة",
  "إرسال طلب المراجعة": "Send the review request",

  /* Email verification */
  "Enter the 6-digit code we sent to {email}. The code is valid for 15 minutes.":
    "اكتب كود التأكيد المرسل إلى {email}. الكود صالح لمدة 15 دقيقة.",
  "Verification code (6 digits)": "كود التأكيد (6 أرقام)",
  "كود التأكيد (6 أرقام)": "Verification code (6 digits)",
  "Verify email": "تأكيد البريد",
  "تأكيد البريد": "Verify email",
  "Resend the code": "إعادة إرسال الكود",
  "إعادة إرسال الكود": "Resend the code",
  "Verifying...": "جاري التأكيد...",
  "If the account still needs confirmation, we will send a new code.":
    "لو الحساب محتاج تأكيد، هنبعت كود جديد.",
  "هنبعت كود جديد.": "We will send a new code.",
  "لو الحساب محتاج تأكيد، هنبعت كود جديد.": "If the account still needs confirmation, we will send a new code.",

  /* Messages the backend returns on these screens */
  "Incorrect email or password": "البريد الإلكتروني أو كلمة المرور غير صحيحة",
  "Please verify your email first. Check your inbox for the 6-digit code.":
    "أكّد بريدك الإلكتروني أولًا. راجع صندوق الوارد بحثًا عن كود مكوّن من 6 أرقام.",
  "This account is inactive. Contact platform support.": "هذا الحساب غير نشط. تواصل مع دعم المنصة.",
  "Use the platform admin sign-in page": "استخدم صفحة دخول إدارة المنصة",
  "The code is incorrect.": "الكود غير صحيح.",
  "The code is invalid or expired.": "الكود غير صالح أو منتهي الصلاحية.",
  "Too many attempts. Request a new code later.": "محاولات كثيرة. اطلب كودًا جديدًا بعد قليل.",
  "Email sending is not configured yet.": "إرسال البريد غير مُفعّل حاليًا.",
  "Enter a valid email address": "اكتب بريدًا إلكترونيًا صحيحًا.",
  "Email or recovery code is incorrect": "البريد الإلكتروني أو كود الاستعادة غير صحيح",
  "The recovery code is invalid or expired. Contact platform support for a new code.":
    "كود الاستعادة غير صالح أو منتهي الصلاحية. اطلب كودًا جديدًا من دعم المنصة.",
  "Too many attempts. Contact platform support for a new code.":
    "محاولات كثيرة. اطلب كودًا جديدًا من دعم المنصة.",
  "Enter the account email, 8-digit recovery code and a password of at least 10 characters":
    "اكتب بريد الحساب وكود الاستعادة المكوّن من 8 أرقام وكلمة مرور من 10 أحرف على الأقل.",
  "Enter the account email, 6-digit code and a password of at least 10 characters":
    "اكتب بريد الحساب وكود الاستعادة المكوّن من 6 أرقام وكلمة مرور من 10 أحرف على الأقل.",
  "This account is suspended. Reason: {reason}": "تم إيقاف الحساب. السبب: {reason}",
  "تم إيقاف الحساب. السبب: {reason}": "This account is suspended. Reason: {reason}",
  "This device is blocked. Reason: {reason}": "هذا الجهاز محظور من الوصول. السبب: {reason}",
  "هذا الجهاز محظور من الوصول. السبب: {reason}": "This device is blocked. Reason: {reason}",
  "Write the account email and a message explaining the review request": "اكتب بريد الحساب ورسالة توضح سبب طلب المراجعة",
  "The store subscription is paused. You can request a review of the pause decision.":
    "اشتراك المتجر متوقف مؤقتًا. تقدر تطلب مراجعة قرار الإيقاف.",
  "Your store has been paused. Request a review of the decision.":
    "تم إيقاف متجرك مؤقتًا. اطلب مراجعة القرار.",

  /* Merchant dashboard: navigation, overview and the onboarding checklist */
  "الإشعارات": "Notifications",
  "التسويق والحملات": "Marketing and campaigns",
  "تقييم تجربتك": "Rate your experience",
  "مركز المساعدة": "Help centre",
  "الباقات والمميزات": "Plans and features",
  "الاشتراك والتجديد": "Subscription and renewal",
  "حالة الخدمة": "Service status",
  "هناك تحديث على حالة الخدمة. راجعنا قريبًا.": "There is an update on the service status. Check back soon.",
  "صيانة المنصة": "Platform maintenance",
  "أداء الخدمة": "Service performance",
  "جهّز متجرك": "Set up your store",
  "كمّل الخطوات الأساسية، وكل حالة بتتحدث من بيانات متجرك المحفوظة.": "Finish the basics. Each step updates from what your store already has saved.",
  "اضبط اسم المتجر ورسوم التوصيل": "Set your store name and delivery fee",
  "رقم واتساب اختياري لتسهيل تواصل العملاء.": "A WhatsApp number is optional and makes it easier for customers to reach you.",
  "فتح الإعدادات": "Open settings",
  "أضف أول منتج": "Add your first product",
  "أضف الاسم والسعر والكمية والصورة.": "Add the name, price, stock and photo.",
  "عرض المنتجات": "View products",
  "افتح متجرك وشارك الرابط": "Open your store and share the link",
  "نسخ": "Copy",
  "فتح": "Open",
  "{count} منتجات نشطة": "{count} active products",
  "توقع نفاد المخزون": "Stock-out forecast",
  "المخزون مناسب": "Stock is fine",
  "اقترح إضافة {count}": "Add {count}",
  "{name} · {count} sold · {amount}": "{name} · تم بيع {count} · {amount}",
  "{name} · {count} left": "{name} · باقي {count}",
  "متوسط البيع {avg} يوميًا · متوقع يكفي {days} يوم": "Sells about {avg} a day · about {days} days of stock left",
  "Welcome, {name}": "مرحبًا، {name}",
  "Monthly account price: EGP {price} / month (your assigned account price). The default account price starts at EGP 99/month; optional plans have their own prices. Payment is currently collected outside the platform.":
    "السعر الشهري لحسابك: {price} جنيهًا (السعر المخصص لحسابك). السعر الافتراضي يبدأ من 99 جنيهًا شهريًا، والباقات الاختيارية لها أسعارها. الدفع يتم حاليًا خارج المنصة.",

  /* Admin console: navigation, overview controls and the service-status form */
  "المظهر": "Appearance",
  "⚙ المظهر": "⚙ Appearance",
  "مركز النمو والتسويق": "Growth and marketing",
  "شرائح العملاء والإجراءات الجماعية": "Customer segments and bulk actions",
  "حالة الخدمة والحوادث": "Service status and incidents",
  "كوبونات الاشتراك": "Subscription coupons",
  "تقييمات العملاء": "Customer reviews",
  "تذاكر الدعم": "Support tickets",
  "الإيرادات المحصلة": "Revenue collected",
  "مدفوعات معلقة": "Pending payments",
  "خصومات الاشتراكات": "Subscription discounts",
  "تحكم عام": "General controls",
  "النسب دي بتتطبق تلقائيًا على الدفع الشهري والسنوي وتجديد الاشتراك. اكتب 0 لإلغاء الخصم.":
    "These percentages apply automatically to monthly and yearly payments and to renewals. Enter 0 to remove the discount.",
  "خصم الاشتراك الشهري (%)": "Monthly subscription discount (%)",
  "خصم الاشتراك السنوي (%)": "Yearly subscription discount (%)",
  "WhatsApp خدمة العملاء (يظهر كزر فقط)": "Customer support WhatsApp (shown as a button only)",
  "حالة المنصة للعملاء": "Platform status for customers",
  "اعرض حالة الخدمة ورسالة صيانة أو تنبيه في لوحة أصحاب المتاجر.": "Show a service status, maintenance or notice banner in the merchant dashboard.",
  "تعمل بشكل طبيعي": "Working normally",
  "بعض الخدمات متأثرة": "Some services are affected",
  "صيانة مجدولة": "Scheduled maintenance",
  "رسالة تظهر للعملاء": "Message shown to customers",
  "حفظ حالة المنصة": "Save platform status",
  "حفظ ربط البوت": "Save bot connection",
  "إيقاف مؤقت 7 أيام": "Pause for 7 days",
  "مساعد BAYNZO AI": "BAYNZO AI assistant",
  "إغلاق ×": "Close ×",

  /* Storefront, cart, checkout and order tracking */
  "تتبع طلب": "Track order",
  "تتبع طلبك": "Track your order",
  "السلة ·": "Cart ·",
  "تفاصيل المنتج": "Product details",
  "قيمة المنتجات": "Items subtotal",
  "الإجمالي شامل التوصيل": "Total including delivery",
  "الإجمالي شامل التوصيل {amount}": "Total including delivery {amount}",
  "{amount} للقطعة · المخزون المتاح: {count}": "{amount} each · {count} in stock",
  "{count} منتج متاح": "{count} products available",
  "{count} منتج": "{count} items",
  "متاح · {count}": "Available · {count}",
  "⌖ تحديد موقعي تلقائيًا": "⌖ Use my current location",
  "تحديد موقعي تلقائيًا": "Use my current location",
  "أوافق على الانضمام لبرنامج نقاط الولاء واستلام نقاط مقابل الطلبات المكتملة. (اختياري)":
    "I agree to join the loyalty points programme and collect points for completed orders. (optional)",
  "تأكيد الطلب · {amount}": "Place order · {amount}",
  "اكتب رقم الطلب ورقم الهاتف المستخدم عند الشراء لمتابعة آخر تحديث.":
    "Enter the order number and the phone number used at checkout to see the latest update.",
  "رقم الطلب بالكامل": "Full order number",
  "رقم الهاتف المستخدم في الطلب": "Phone number used on the order",
  "عرض حالة الطلب": "Show order status",
  "العودة إلى BAYNZO": "Back to BAYNZO",
  "الإجمالي شامل التوصيل {amount} جنيه": "Total including delivery {amount}",

  /* Dashboard tabs: products, orders, settings, notifications, campaigns, feedback, help */
  "كل المنتجات": "All products",
  "نفد المخزون": "Out of stock",
  "المخزون: {count}": "Stock: {count}",
  "فلترة حسب الحالة": "Filter by status",
  "كل الحالات": "All statuses",
  "طلب #{id}": "Order #{id}",
  "تفاصيل العميل والطلب": "Customer and order details",
  "هوية المتجر": "Store identity",
  "الاسم والرابط والوصف الظاهر للعملاء.": "The name, link and description customers see.",
  "التواصل مع العملاء": "Reaching customers",
  "ربط المتجر ببوت تيليجرام": "Connect your store to a Telegram bot",
  "اكتب Chat ID الخاص بالمحادثة مع البوت لاستقبال إشعار عند وصول طلب جديد. الطلبات ستظل محفوظة في لوحة المتجر حتى لو لم تربط البوت أو تعذر الإرسال.":
    "Enter the chat ID for the conversation with the bot to get a notification when a new order arrives. Orders are still saved in your dashboard if you skip this or the message fails.",
  "Telegram Chat ID (اختياري)": "Telegram chat ID (optional)",
  "الدفع والتوصيل": "Payment and delivery",
  "رسوم التوصيل (جنيه مصري)": "Delivery fee (EGP)",
  "تصدير بيانات متجرك": "Export your store data",
  "حمّل نسخة CSV من منتجاتك أو طلباتك. الملف يخص متجرك الحالي فقط.": "Download a CSV copy of your products or orders. The file covers this store only.",
  "تصدير المنتجات CSV": "Export products CSV",
  "تصدير الطلبات CSV": "Export orders CSV",
  "تابع تحديثات الطلبات والدفع والاشتراك وردود الدعم في مكان واحد.": "Follow order, payment, subscription and support updates in one place.",
  "تعليم الكل كمقروء": "Mark all as read",
  "تعليم كمقروء": "Mark as read",
  "طلب جديد": "New order",
  "الاشتراك ينتهي قريبًا": "Your subscription ends soon",
  "جهّز رسائل عروضك واحفظ حملاتك وشاركها على واتساب أو صفحات التواصل. الإرسال يتم بقرارك من خلال تطبيق القناة، وليس إرسالًا جماعيًا تلقائيًا.":
    "Write your offer messages, save the campaigns and share them on WhatsApp or social pages. You send them yourself from the channel app; nothing goes out automatically.",
  "اسم الحملة": "Campaign name",
  "رسالة الحملة": "Campaign message",
  "قناة المشاركة": "Sharing channel",
  "واتساب": "WhatsApp",
  "منشور سوشيال": "Social post",
  "نسخ ومشاركة": "Copy and share",
  "حفظ الحملة": "Save campaign",
  "مشاركة": "Share",
  "نسخ الرسالة": "Copy message",
  "مسودة": "Draft",
  "نشطة": "Active",
  "مؤرشفة": "Archived",
  "روابط تسويقية قابلة للقياس": "Trackable campaign links",
  "أنشئ رابطًا مختلفًا لكل قناة أو حملة، واعرف عدد الزيارات المسجلة. لا يتم جمع بيانات شخصية من الزائر عبر هذا التتبع.":
    "Create a separate link for each channel or campaign and see how many visits it brought. No personal data is collected from visitors through this tracking.",
  "اسم الرابط": "Link name",
  "المصدر": "Source",
  "شريك تسويقي": "Marketing partner",
  "أخرى": "Other",
  "الوسيط": "Medium",
  "اسم الحملة (اختياري)": "Campaign name (optional)",
  "إنشاء رابط تتبع": "Create tracking link",
  "انستجرام": "Instagram",
  "{source} · {count} زيارة · {code}": "{source} · {count} visits · {code}",
  "برنامج نقاط الولاء": "Loyalty points programme",
  "العملاء الذين وافقوا اختياريًا عند الطلب يحصلون على نقطة لكل 10 جنيهات عند إكمال الطلب. الأرقام التالية تخص متجرك فقط.":
    "Customers who opted in at checkout earn one point per EGP 10 when an order is completed. These figures cover your store only.",
  "عملاء مشتركين": "Enrolled customers",
  "إجمالي النقاط": "Total points",
  "لا توجد نقاط مسجلة بعد. ستظهر تلقائيًا بعد إكمال الطلبات المدفوعة التي وافق أصحابها على برنامج الولاء.":
    "No points yet. They appear automatically once paid orders are completed for customers who opted in.",
  "رأيك بيساعدنا نحسن BAYNZO وتجربة الدعم.": "Your feedback helps us improve BAYNZO and our support.",
  "تقييمك للمنصة": "Your rating of the platform",
  "5 — ممتاز": "5 — Excellent",
  "4 — جيد جدًا": "4 — Very good",
  "3 — جيد": "3 — Good",
  "2 — يحتاج تحسين": "2 — Needs work",
  "1 — غير مرضي": "1 — Poor",
  "ملاحظاتك (اختياري)": "Your notes (optional)",
  "إرسال التقييم": "Send feedback",
  "إجابات سريعة، ومعاها مساعد ذكي يجاوبك على أسئلة استخدام المنصة.": "Quick answers, plus an assistant for questions about using the platform.",
  "تواصل مع الدعم": "Contact support",
  "اسأل مساعد BAYNZO": "Ask the BAYNZO assistant",
  "اسأله عن المنتجات والطلبات والإعدادات والاشتراك. لو احتجت متابعة من شخص، افتح تذكرة دعم.":
    "Ask about products, orders, settings and your subscription. If you need a person, open a support ticket.",
  "أهلًا بيك! اسألني عن استخدام المنصة، وهساعدك بالخطوات المتاحة.": "Hi! Ask me how to use the platform and I will walk you through the steps.",
  "لا ترسل كلمات مرور أو بيانات دفع.": "Do not send passwords or payment details.",
  "لسه محتاج مساعدة؟": "Still need help?",
  "ابعتلنا تفاصيل المشكلة من صفحة خدمة العملاء، وفريق الدعم هيتابع معاك.": "Send us the details from the customer support page and the support team will follow up.",
  "افتح محادثة الدعم": "Open a support chat",
  "إزاي أضيف منتج جديد؟": "How do I add a new product?",
  "افتح قسم المنتجات من القائمة، واضغط إضافة منتج. اكتب الاسم والسعر والمخزون والوصف، وبعد الحفظ هيظهر المنتج في واجهة متجرك.":
    "Open Products from the menu and choose Add product. Enter the name, price, stock and description; once you save, the product appears in your storefront.",
  "إزاي أتابع طلبات العملاء؟": "How do I follow customer orders?",
  "كل طلب جديد بيظهر في قسم الطلبات. افتح الطلب لمراجعة بيانات العميل والعنوان والمنتجات، وبعدها حدّث حالة الطلب.":
    "Every new order appears under Orders. Open it to check the customer, address and items, then update its status.",
  "إزاي أجدّد الاشتراك أو أغيّر الباقة؟": "How do I renew or change my plan?",
  "افتح الباقات والمميزات لمقارنة الخطط، أو الاشتراك والتجديد لمراجعة موعد الانتهاء وطرق الدفع وإرسال طلب التجديد.":
    "Open Plans and features to compare plans, or Subscription and renewal to see your end date, payment methods and send a renewal request.",
  "فين بلاقي الإشعارات؟": "Where do I find notifications?",
  "كل التنبيهات الخاصة بالاشتراك والدفع وردود الدعم بتظهر في صفحة الإشعارات، وتقدر تعلم إشعار واحد أو الكل كمقروء.":
    "Subscription, payment and support alerts all appear on the Notifications page, where you can mark one or all of them as read.",
  "إزاي أتواصل مع الدعم؟": "How do I contact support?",
  "افتح خدمة العملاء وأنشئ محادثة جديدة. تقدر تتابع الردود وحالة المحادثة من نفس المكان.":
    "Open Customer support and start a new conversation. You can follow replies and the ticket status from the same place.",
  "Days remaining:": "الأيام المتبقية:",
  "Renews / ends:": "التجديد / الانتهاء:",
  "FIRST STEPS": "خطوات البداية",

  "+ Add product": "+ إضافة منتج",
  "Add product": "إضافة منتج",
  "Edit product": "تعديل المنتج",
  "Plan usage:": "الاستخدام:",
  "Save": "حفظ",
  "Cancel": "إلغاء",

  "Growth": "النمو",
  "Start": "البداية",
  "Free": "مجانية",

  /* Admin console and support portal */
  "أماكن الباقة المجانية": "Free plan seats",
  "عدد أماكن الباقة المجانية": "Free plan seats",
  "الباقة المجانية مقفولة على عدد محدد من المتاجر على مستوى المنصة. لما الأماكن تخلص، التسجيل الجديد بيتحوّل للباقات المدفوعة. المتجر اللي بيترقّى لباقة مدفوعة بيفضى مكانه.":
    "The free plan is limited to a set number of stores across the platform. When the seats are gone, new signups move to the paid plans. A store that upgrades frees its seat.",
  "المستخدم حاليًا: {used} متجر · المتاح: {available}": "{used} stores used · {available} available",
  "النسب دي بتتطبق على الاشتراك الشهري والسنوي القديم وتجديده. الصفحة العامة بتبيع الباقات بدفعة واحدة من غير خصومات، والأسعار بتتعدل من حقول السعر لمرة واحدة تحت. اكتب 0 لإلغاء الخصم.":
    "These percentages apply to legacy monthly and yearly subscriptions and their renewals. The public page sells plans as a single payment with no discounts; prices are set in the one-time price fields below. Enter 0 to remove the discount.",
  "باقة مجانية دائمة: متجرك و20 منتج وطلبات غير محدودة.": "A permanent free plan: your store, 20 products and unlimited orders.",
  "لمتجر بدأ يبيع: 100 منتج وكل القوالب.": "For a store that just started selling: 100 products and every theme.",
  "لمتجر شغّال: منتجات غير محدودة وتحليلات وتنبؤ مخزون وحملات.": "For a working store: unlimited products, analytics, stock forecasting and campaigns.",
  "لمتجر كبير: كل حاجة وأعلى أولوية دعم وتجهيز معانا.": "For a larger store: everything, top support priority and setup with us.",
  "إرسال رسالة بريد تجريبية": "Send a test email",
  "مركز خدمة العملاء": "Customer support centre",
  "مرحبًا {name} — صلاحيات محدودة للدعم فقط.": "Welcome {name} — support permissions only.",
  "المحادثات": "Conversations",
  "تذاكر العملاء المسموح لك بمتابعتها.": "Customer tickets you are allowed to follow.",
  "اختر محادثة لعرضها والرد عليها.": "Choose a conversation to read and reply to.",
  "حساب الدعم لا يملك صلاحية الإعدادات أو المدفوعات أو الأسعار أو حذف المحادثات أو استرجاعها أو حظرها.":
    "A support account cannot change settings, payments or prices, and cannot delete, restore or block conversations.",

  /* Sign-in screen for support staff */
  "Use the credentials assigned to your support account.": "استخدم بيانات الدخول المخصصة لحساب الدعم.",
  "SUPPORT STAFF": "فريق الدعم",
};

export const extraTranslations = rows;
export default rows;
