-- Complete the service-status and self-service knowledge workflows.
CREATE TABLE IF NOT EXISTS marketing_campaigns (
 id TEXT PRIMARY KEY,
 store_id TEXT NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
 title TEXT NOT NULL,
 channel TEXT NOT NULL DEFAULT 'whatsapp' CHECK(channel IN ('whatsapp','social','copy')),
 message TEXT NOT NULL,
 target_url TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','archived')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_store ON marketing_campaigns(store_id,updated_at DESC);

-- Seed concise, safe answers so the knowledge-backed assistant is useful immediately.
INSERT OR IGNORE INTO knowledge_articles(id,title,category,content,is_published,sort_order) VALUES
('kb-start-trial','بدء التجربة المجانية','الاشتراك','لإنشاء متجرك، افتح صفحة إنشاء الحساب واكتب اسمك والبريد الإلكتروني وكلمة مرور قوية. الحساب الجديد يبدأ بفترة تجربة مجانية مدتها 30 يومًا. بعد التسجيل افتح لوحة التحكم وأكمل بيانات المتجر وأضف منتجاتك.',1,10),
('kb-add-products','إضافة المنتجات وإدارة المخزون','المنتجات','من لوحة تحكم متجرك افتح قسم المنتجات ثم اختر إضافة منتج. أدخل اسم المنتج ووصفه وسعره والكمية المتاحة، ويمكنك إضافة صورة. راجع المخزون بعد كل طلب، وستظهر تنبيهات انخفاض المخزون والتوقعات المتقدمة حسب مستوى باقتك.',1,20),
('kb-orders','متابعة طلبات العملاء','الطلبات','كل طلب جديد يظهر في قسم الطلبات داخل لوحة المتجر. افتح الطلب لمراجعة بيانات العميل والعنوان والمنتجات وطريقة الدفع، ثم حدّث حالة الطلب عند التأكيد أو التجهيز أو الشحن أو الإكمال. يستطيع العميل متابعة طلبه من صفحة تتبع الطلب باستخدام رقم الطلب ورقم الهاتف.',1,30),
('kb-store-link','مشاركة رابط المتجر','إعداد المتجر','رابط متجرك يظهر في لوحة التحكم ضمن رابط واجهة المتجر. يمكنك نسخه ومشاركته مع العملاء على واتساب أو صفحات التواصل. تأكد من إضافة منتجات متاحة ووصف واضح وبيانات تواصل صحيحة قبل مشاركة الرابط.',1,40),
('kb-renewal','تجديد الاشتراك وتغيير الباقة','الاشتراك','من قسم الاشتراك والتجديد أو الباقات والمميزات يمكنك مراجعة الباقات وإرسال طلب تغيير الباقة أو التجديد. بعض الطلبات تحتاج مراجعة الإدارة وإثبات الدفع. لا تعتبر الطلب مكتملًا إلا بعد ظهور الموافقة وتحديث حالة الاشتراك في لوحة التحكم.',1,50),
('kb-customer-support','التواصل مع خدمة العملاء','الدعم','لو واجهتك مشكلة، افتح قسم خدمة العملاء من لوحة المتجر واكتب وصفًا واضحًا للمشكلة والخطوات التي سبقتها. أرفق التفاصيل اللازمة دون مشاركة كلمة المرور أو بيانات الدفع السرية. الأسئلة التي لا يستطيع المساعد تأكيد إجابتها يتم تحويلها لفريق الدعم.',1,60);
