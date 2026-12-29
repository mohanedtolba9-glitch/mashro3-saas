/* BAYNZO public policy pages: terms, privacy, contact.
 *
 * Every statement here was written from what the product actually does in this
 * repository: the tables in schema.sql and migrations/, the endpoints under
 * functions/api/, the analytics consent banner in app.js, the manual plan-payment
 * flow in _plan-payments.js, the CSV export in export-data.js and the archive
 * path in _archive.js.
 *
 * The operator is an individual, not a company: مهند runs BAYNZO himself from
 * Egypt, so there is no company name, commercial register, company postal address
 * or governing-law clause to publish, and none is invented. Nothing on these
 * pages is left in brackets for a customer to read.
 *
 * Content shape: each section is {h:[ar,en], p:[[ar,en], ...]}.
 */

const OPERATOR_AR = "مهند، شخص طبيعي في مصر بيشتغل على BAYNZO بنفسه";
const OPERATOR_EN = "Mohaned, an individual in Egypt who runs BAYNZO himself";
const NO_COMPANY_AR = "مفيش شركة مسجّلة ولا سجل تجاري ولا عنوان بريدي لشركة ورا الخدمة";
const NO_COMPANY_EN = "there is no registered company, commercial register entry or company postal address behind the service";
const REFUND_AR = "تفاصيل الاسترجاع في قسم «الاسترجاع» تحت";
const REFUND_EN = "Refund details are in the Refunds section below";

export const LEGAL_PAGES = {
  terms: {
    updated: {ar: "29 ديسمبر 2026", en: "29 December 2026"},
    titleAr: "شروط الاستخدام",
    titleEn: "Terms of use",
    eyebrowAr: "الشروط والأحكام",
    eyebrowEn: "TERMS AND CONDITIONS",
    introAr: "الشروط دي بتوضح اتفاقنا معاك لما تستخدم BAYNZO أو تفتح متجر عليها. اقرأها قبل إنشاء الحساب.",
    introEn: "These terms set out our agreement with you when you use BAYNZO or open a store on it. Please read them before creating an account.",
    sections: [
      {h: ["الخدمة", "The service"], p: [
        ["BAYNZO منصة بتخلي صاحب المشروع يعمل متجر إلكتروني برابط خاص، يعرض عليه منتجاته، يستقبل طلبات عملائه ويتابعها من لوحة تحكم واحدة. الخدمة بيقدمها " + OPERATOR_AR + "، و" + NO_COMPANY_AR + ".",
         "BAYNZO is a platform that lets a business owner open an online store on its own link, show products, receive customer orders and follow them from one dashboard. The service is provided by " + OPERATOR_EN + ", and " + NO_COMPANY_EN + "."]
      ]},
      {h: ["قبول الشروط", "Accepting these terms"], p: [
        ["باستخدامك الموقع أو إنشاء حساب عليه، انت موافق على الشروط دي وعلى سياسة الخصوصية. لو مش موافق، متستخدمش الخدمة.",
         "By using the site or creating an account you agree to these terms and to the privacy policy. If you do not agree, please do not use the service."],
        ["لازم تكون صاحب المشروع أو مفوّض بإدارته، وحضرتك مسؤول عن صحة البيانات اللي بتسجلها.",
         "You must own the business or be authorized to run it, and you are responsible for the accuracy of the details you enter."]
      ]},
      {h: ["الحساب", "Your account"], p: [
        ["الحساب مربوط بمتجر واحد. حضرتك مسؤول عن سرية بريدك وكلمة المرور وعن كل نشاط بيحصل من حسابك. لو حسّيت إن حد عرف بياناتك، غيّر كلمة المرور فورًا من صفحة الدخول.",
         "An account is linked to one store. You are responsible for keeping your email and password confidential and for all activity from your account. If you believe someone else has your details, change your password from the sign-in page right away."]
      ]},
      {h: ["الباقات والدفع", "Plans and payment"], p: [
        ["الباقة المجانية دائمة ومن غير مدة، وبحد أقصى للمنتجات ومتاح فيها طلبات غير محدودة. الباقات المدفوعة بتتاخد بدفعة واحدة مش اشتراك شهري، ومفيش تجديد تلقائي ولا خصم تاني بعد كده، والأسعار والمميزات معروضة في صفحة الأسعار قبل الشراء.",
         "The free plan is permanent with no time limit, has a product cap and allows unlimited orders. Paid plans are bought with a single payment, not a monthly subscription: nothing renews automatically and there is no second charge. Prices and features are shown on the pricing page before purchase."],
        ["BAYNZO مش بتاخد عمولة على مبيعات متجرك ولا نسبة من الطلبات. اللي بتدفعه هو سعر الباقة بس، وفلوس عملائك بتوصل ليك انت مش للمنصة.",
         "BAYNZO takes no commission on your store's sales and no percentage of orders. You pay for the plan only, and the money your customers pay goes to you, not to the platform."],
        ["الدفع حاليًا بتحويل يدوي: محفظة إلكترونية أو إنستاباي أو تيلدا، وبعدها بترفع صورة إثبات التحويل. الباقة بتتفعّل بعد مراجعة التحويل والموافقة عليه، ولو التحويل اترفض بنبلّغك والسبب.",
         "Payment is currently a manual transfer: mobile wallet, InstaPay or Telda, followed by uploading a screenshot of the transfer. The plan is activated after the transfer is reviewed and approved, and if a transfer is rejected we tell you why."],
        ["مفيش بوابة دفع بالبطاقة على المنصة، ومفيش أي بيانات كروت بتتجمع. " + REFUND_AR + ".",
         "There is no card payment gateway on the platform and no card details are collected. " + REFUND_EN + "."]
      ]},
      {h: ["الاسترجاع", "Refunds"], p: [
        ["الباقة المجانية مجانية ودائمة، فمفيش فلوس مدفوعة تترجع فيها.",
         "The free plan is free and permanent, so there is nothing paid to refund on it."],
        ["الباقة المدفوعة ممكن تترجع لو طلبت الاسترجاع خلال 7 أيام من تاريخ استلام الباقة (يعني من اليوم اللي الباقة بتتفعّل فيه بعد اعتماد التحويل)، وكان متجرك لسه ما استخدمش الباقة: مفيش منتجات منشورة ولا طلبات مستلمة. لو الباقة اشتغلت واستُخدمت، الدفع مش بيرجع.",
         "A paid plan can be refunded if you ask within 7 days of receiving the plan (that is, from the day it is activated after the transfer is approved) and your store has not used the plan yet: no products published and no orders received. Once the plan has been used, the payment is not refunded."],
        ["طلب الاسترجاع بيتبعت من صفحة «تواصل معنا» على البريد الإلكتروني. بعد ما نتأكد من الدفع وحالة المتجر بنرد عليك وبنرجّع المبلغ على نفس وسيلة الدفع اللي دفعت بيها، والوقت اللي بياخده التحويل بيرجع للمحفظة أو البنك.",
         "Refund requests are sent from the Contact page by email. After we check the payment and the state of the store we reply and send the money back the same way you paid; how long it takes depends on the wallet or the bank."]
      ]},
      {h: ["مسؤولياتك كتاجر", "Your responsibilities as a merchant"], p: [
        ["المنتجات والأسعار والكميات والوصف اللي بتنشرها مسؤولية حضرتك، ولازم تكون قانونية ومطابقة للي بتسلّمه فعلًا.",
         "The products, prices, quantities and descriptions you publish are your responsibility, and they must be lawful and match what you actually deliver."],
        ["تنفيذ الطلبات والتوصيل والتعامل مع عملائك مسؤولية حضرتك انت، مش مسؤولية BAYNZO. وكذلك أي التزامات ضريبية أو تراخيص تخص مشروعك.",
         "Fulfilling orders, delivery and dealing with your customers are your responsibility, not BAYNZO's, as are any tax obligations or licences that apply to your business."],
        ["ممنوع تستخدم المنصة في منتجات أو خدمات محظورة قانونًا، أو تقليد علامات تجارية، أو نصب، أو انتهاك حقوق ملكية فكرية، أو إساءة استخدام المنصة أو محاولة الوصول لبيانات غيرك.",
         "You may not use the platform for goods or services that are unlawful, for counterfeiting trademarks, fraud, infringing intellectual property, abusing the platform or attempting to reach other people's data."]
      ]},
      {h: ["محتواك", "Your content"], p: [
        ["الصور والنصوص اللي بتحطها في متجرك تفضل ملكك، وحضرتك مسؤول إن عندك حق استخدامها. إحنا بنستخدمها بس لعرض متجرك للعملاء وتشغيل الخدمة.",
         "The images and text you add to your store stay yours, and you are responsible for having the right to use them. We use them only to show your store to customers and to run the service."]
      ]},
      {h: ["إيقاف الحساب", "Suspension and archiving"], p: [
        ["ممكن نوقف الحساب أو نؤرشفه لو خالف الشروط دي، أو وردت شكاوى جدية، أو استُخدمت المنصة في نشاط غير قانوني، أو اتأخر سداد مستحق. لما الحساب يتوقف، المتجر بيتقفل عن العملاء وبنبلّغك على بريدك بالسبب.",
         "We may suspend or archive an account if these terms are broken, if serious complaints are received, if the platform is used for unlawful activity, or if an amount due is not paid. When an account is stopped, the storefront closes to customers and we tell you why by email."],
        ["الحساب الموقوف بيتحفظ بنسخة كاملة للاسترجاع، ومش بيتم مسح بياناته تلقائيًا.",
         "A stopped account is kept with a full snapshot so it can be restored; its data is not wiped automatically."]
      ]},
      {h: ["بيانات عملاء متجرك", "Your customers' data"], p: [
        ["بيانات عملاء متجرك (الاسم، الهاتف، العنوان، تفاصيل الطلب) بتخص متجرك، وإحنا بنعالجها نيابة عنك عشان تشغّل متجرك. ممنوع تستخدمها في غير أغراض متجرك أو تشاركها مع حد تاني.",
         "Your customers' data (name, phone, address, order details) belongs to your store, and we process it on your behalf to run your store. You may not use it outside your store's purposes or share it with anyone else."]
      ]},
      {h: ["حدود المسؤولية", "Limits of responsibility"], p: [
        ["بنشغّل المنصة وبنحاول نخليها متاحة وآمنة، بس مش بنضمن إن متجرك هيحقق مبيعات أو إن الخدمة هتكون من غير انقطاع. إحنا مش طرف في التعامل بينك وبين عميلك، ومش مسؤولين عن جودة المنتجات أو التوصيل أو طرق الدفع بينكم.",
         "We run the platform and work to keep it available and secure, but we do not promise that your store will make sales or that the service will never be interrupted. We are not a party to the deal between you and your customer and are not responsible for product quality, delivery or the payment arrangements between you."],
        ["الشروط دي مش بتحدد سقف تعويض، ومفيش فيها تعويض عن أرباح أو مبيعات ضايعة.",
         "These terms do not set a compensation cap and do not provide compensation for lost profit or lost sales."]
      ]},
      {h: ["تعديل الشروط", "Changes to these terms"], p: [
        ["لما الخدمة تتغير، بنحدّث الشروط دي وبنغيّر تاريخ آخر تحديث. التغييرات المهمة بنبلّغك بيها على بريد حسابك قبل ما تسري.",
         "When the service changes we update these terms and the last-updated date. Material changes are announced to your account email before they take effect."]
      ]},
      {h: ["التواصل", "Contact"], p: [
        ["أي سؤال عن الشروط دي: صفحة «تواصل معنا» فيها بريد المنصة الإلكتروني.",
         "For any question about these terms, the Contact page has the platform's email address."]
      ]}
    ]
  },
  privacy: {
    titleAr: "سياسة الخصوصية",
    titleEn: "Privacy policy",
    eyebrowAr: "الخصوصية وبياناتك",
    eyebrowEn: "PRIVACY AND YOUR DATA",
    introAr: "الصفحة دي بتقول بالتفصيل إيه البيانات اللي بتتجمع على BAYNZO، فين بتتخزن، مين بيشوفها، وإزاي تطلبها أو تحذفها.",
    introEn: "This page explains exactly what data BAYNZO collects, where it is stored, who can see it, and how to request or delete it.",
    sections: [
      {h: ["مين المسؤول عن البيانات", "Who is responsible"], p: [
        ["BAYNZO بيقدمها " + OPERATOR_AR + "، و" + NO_COMPANY_AR + ". أي طلب يخص بياناتك بيتبعت من صفحة «تواصل معنا» على البريد الإلكتروني، وبنرد عليه من نفس القناة.",
         "BAYNZO is provided by " + OPERATOR_EN + ", and " + NO_COMPANY_EN + ". Any request about your data can be sent from the Contact page by email, and we reply on the same channel."]
      ]},
      {h: ["بيانات صاحب المتجر", "Store owner data"], p: [
        ["وقت التسجيل بناخد الاسم والبريد الإلكتروني وكلمة المرور. كلمة المرور بتتخزن مشفّرة (hash) ومش بنقدر نقراها. وبنخزن بيانات المتجر: الاسم والرابط والوصف ورقم الواتساب اللي بتستقبل عليه الطلبات، والمنتجات والأسعار والكميات، وسجل الباقة والفواتير.",
         "At sign-up we take your name, email address and password. The password is stored hashed and cannot be read by us. We also store your store details: name, link, description and the WhatsApp number you receive orders on, plus your products, prices, stock, and your plan and invoice history."],
        ["لو دفعت بتحويل، بنخزن طريقة الدفع والمبلغ اللي كتبته والملاحظة وصورة إثبات التحويل اللي رفعتها، عشان نقدر نراجع الدفع.",
         "If you pay by transfer we store the payment method, the amount you entered, any note and the transfer screenshot you uploaded, so the payment can be reviewed."]
      ]},
      {h: ["بيانات عملاء المتاجر", "Store customers' data"], p: [
        ["لما عميل يطلب من متجر، بنخزن للطلب: الاسم، رقم الهاتف، المحافظة والمنطقة والعنوان، أي ملاحظة كتبها، والمنتجات والكميات والإجمالي. ولو اختار يشارك موقعه على الخريطة، بنخزن الموقع مع الطلب.",
         "When a customer orders from a store we store, for that order: name, phone number, governorate, district and address, any note they wrote, and the items, quantities and total. If they choose to share their map location, the location is stored with the order."],
        ["البيانات دي بتظهر لصاحب المتجر اللي اتعمل منه الطلب، مش لأي متجر تاني. والعميل يقدر يتابع طلبه برقم الطلب ورقم الهاتف اللي اشترى بيه.",
         "That data is visible to the owner of the store the order was placed with, not to any other store. A customer can track an order with the order number and the phone number used to buy."]
      ]},
      {h: ["المحادثات والدعم", "Chats and support"], p: [
        ["لو راسلتنا من شات الموقع أو من مركز المساعدة في لوحة التحكم، بنخزن الرسائل، والاسم والبريد لو كتبتهم (اختياريين في شات الموقع). بنستخدمهم للرد عليك وحل المشكلة بس.",
         "If you message us from the site chat or the help centre in your dashboard, we store the messages and the name and email if you entered them (both optional in the site chat). We use them only to reply and to resolve the issue."]
      ]},
      {h: ["القياس والتحليلات", "Analytics"], p: [
        ["بنقيس الزيارات بمعرّف جلسة عشوائي بيتولد في متصفحك، وبنخزن نوع الحدث (زي زيارة صفحة أو إتمام تسجيل) والصفحة ومصدر الزيارة (زي UTM أو فيسبوك أو الموقع اللي جيت منه). مش بنخزن الاسم ولا البريد ولا عنوان IP في التحليلات.",
         "We measure visits with a random session ID generated in your browser, and store the event type (such as a page view or a completed sign-up), the page and the traffic source (such as UTM tags, Facebook, or the site you came from). We do not store names, emails or IP addresses in analytics."],
        ["القياس بيشتغل بس بعد ما توافق من بانر الموافقة اللي بيظهر أول زيارة. لو رفضت، مفيش أي حدث بيتسجل، وتقدر تغيّر اختيارك بمسح بيانات الموقع من المتصفح.",
         "Analytics only run after you accept the consent banner shown on your first visit. If you decline, no events are recorded, and you can change your choice by clearing the site's data in your browser."]
      ]},
      {h: ["التخزين على جهازك", "Storage on your device"], p: [
        ["بنستخدم كوكي جلسة (HttpOnly) عشان تفضل داخل حسابك، وتخزين محلي في المتصفح للغة الموقع، والبريد المحفوظ عشان الدخول السريع، ومعرّف جهاز، واختيارك في بانر الموافقة. مش بنستخدم كوكيز إعلانات من طرف تالت.",
         "We use a session cookie (HttpOnly) to keep you signed in, and browser local storage for the site language, the email saved for quick sign-in, a device identifier, and your consent choice. We do not use third-party advertising cookies."],
        ["تقدر تمسح التخزين المحلي من إعدادات المتصفح في أي وقت، بس ده هيسجّلك خروج وهيلغي البريد المحفوظ.",
         "You can clear local storage from your browser settings at any time, though that signs you out and removes the saved email."]
      ]},
      {h: ["فين بتتخزن البيانات ومين بيشوفها", "Where data lives and who sees it"], p: [
        ["البيانات بتتخزن على Cloudflare (استضافة الصفحات وقاعدة البيانات D1 والمساعد الذكي)، والبريد بيتبعت من خلال Gmail من " + "baynzo.team@gmail.com" + "، وإشعارات الدفع الداخلية بتوصل لمالك المنصة على تيليجرام. دي كلها جهات بتشغّل الخدمة، ومش بنبيع بياناتك ولا بنشاركها لأغراض تسويق.",
         "Data is stored on Cloudflare (page hosting, the D1 database and the AI assistant), email is sent through Gmail from baynzo.team@gmail.com, and internal payment notifications reach the platform owner on Telegram. These are service providers only; we do not sell your data or share it for marketing."],
        ["صاحب المنصة هو اللي بيشوف بيانات المنصة للتشغيل والدعم وحل المشاكل، والوصول الإداري مسجّل في سجل تدقيق.",
         "The platform owner sees platform data for operations, support and troubleshooting, and administrative access is recorded in an audit log."]
      ]},
      {h: ["مدة الاحتفاظ", "How long we keep data"], p: [
        ["بنحتفظ ببيانات الحساب طول ما الحساب شغال. لو الحساب اتوقف أو اتأرشف، بنحفظ نسخة كاملة للاسترجاع بدل ما نمسحها تلقائيًا.",
         "Account data is kept while the account is active. If an account is stopped or archived, a full snapshot is kept for recovery instead of being deleted automatically."]
      ]},
      {h: ["حقوقك", "Your rights"], p: [
        ["من لوحة التحكم تقدر تصدّر المنتجات والطلبات كملف CSV (متاح في الباقات المدفوعة). ولو عايز نسخة من بياناتك أو تصحيحها أو حذفها، ابعتلنا من صفحة «تواصل معنا» وبنراجع الطلب وبنرد عليك.",
         "From your dashboard you can export products and orders as CSV (available on paid plans). If you want a copy of your data, a correction or a deletion, message us from the Contact page and we will review the request and reply."],
        ["مفيش دلوقتي زر حذف ذاتي للحساب. الحذف بيتم بطلب بيتراجع يدويًا، وبعد التحقق من صاحب الحساب، وبيراعي إن بعض السجلات (زي الفواتير) ممكن يكون لازم نحتفظ بيها.",
         "There is currently no self-serve account deletion button. Deletion is handled through a manually reviewed request after the account owner is verified, and it takes into account records (such as invoices) that may have to be retained."]
      ]},
      {h: ["الأمان", "Security"], p: [
        ["الاتصال بالموقع مشفّر (HTTPS)، وكلمات المرور مخزنة hash، والجلسات بكوكي HttpOnly، والدخول الإداري محمي بصلاحيات منفصلة ومسجّل في سجل تدقيق. لو اكتشفنا حادثة أمنية بتأثر على بياناتك بنبلّغك.",
         "Site traffic is encrypted (HTTPS), passwords are stored hashed, sessions use HttpOnly cookies, and admin access is protected by separate permissions and recorded in an audit log. If we find a security incident affecting your data, we will tell you."]
      ]},
      {h: ["تعديلات السياسة", "Changes to this policy"], p: [
        ["لو السياسة اتغيرت، بنحدّث الصفحة دي والتاريخ اللي تحت. التغييرات المهمة بنبلّغك بيها على بريد حسابك.",
         "If this policy changes we update this page and the date below. Material changes are announced to your account email."]
      ]}
    ]
  },
  contact: {
    titleAr: "تواصل معنا",
    titleEn: "Contact us",
    eyebrowAr: "إحنا هنا للمساعدة",
    eyebrowEn: "WE ARE HERE TO HELP",
    introAr: "عندك سؤال عن الباقات، مشكلة في متجرك، أو طلب يخص بياناتك؟ ابعتلنا على بريد المنصة الإلكتروني وهنرد عليك في أقرب وقت.",
    introEn: "A question about plans, a problem with your store, or a request about your data? Email us at the address below and we will reply as soon as we can.",
    sections: []
  }
};

export const LAST_UPDATED = {ar: "26 ديسمبر 2026", en: "26 December 2026"};
