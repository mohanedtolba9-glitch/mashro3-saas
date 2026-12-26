/// The app's string table. Arabic is the source language; every key carries a
/// complete English value so English mode is a real translation, not a partial
/// word swap.
library;

class StringEntry {
  const StringEntry(this.ar, this.en);
  final String ar;
  final String en;
}

const List<String> kArabicMonths = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

const List<String> kEnglishMonths = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const Map<String, StringEntry> kStrings = {
  // Shell and navigation.
  'app.name': StringEntry('BAYNZO ADMIN', 'BAYNZO ADMIN'),
  'app.tagline': StringEntry('مركز تحكم المنصة', 'Platform control center'),
  'nav.overview': StringEntry('الرئيسية', 'Overview'),
  'nav.finance': StringEntry('التحليل المالي', 'Finance'),
  'nav.chats': StringEntry('المحادثات', 'Chats'),
  'nav.requests': StringEntry('الطلبات', 'Requests'),
  'nav.notifications': StringEntry('الإشعارات', 'Alerts'),
  'nav.settings': StringEntry('الإعدادات', 'Settings'),
  'nav.automation': StringEntry('الأتمتة', 'Automation'),
  'nav.assistant': StringEntry('مساعد AI', 'AI assistant'),
  'nav.acquisition': StringEntry('تحويل الزوار', 'Acquisition'),
  'nav.support': StringEntry('فريق الدعم', 'Support team'),
  'nav.stopped': StringEntry('الحسابات الموقوفة', 'Stopped accounts'),
  'nav.section.operations': StringEntry('التشغيل', 'Operations'),
  'nav.section.customers': StringEntry('العملاء', 'Customers'),
  'nav.section.platform': StringEntry('المنصة', 'Platform'),
  'nav.more': StringEntry('المزيد', 'More'),

  // Common actions.
  'action.refresh': StringEntry('تحديث', 'Refresh'),
  'action.retry': StringEntry('إعادة المحاولة', 'Retry'),
  'action.close': StringEntry('إغلاق', 'Close'),
  'action.cancel': StringEntry('إلغاء', 'Cancel'),
  'action.save': StringEntry('حفظ', 'Save'),
  'action.confirm': StringEntry('تأكيد', 'Confirm'),
  'action.search': StringEntry('بحث', 'Search'),
  'action.open': StringEntry('فتح', 'Open'),
  'action.copy': StringEntry('نسخ', 'Copy'),
  'action.copied': StringEntry('تم النسخ', 'Copied'),
  'action.send': StringEntry('إرسال', 'Send'),
  'action.edit': StringEntry('تعديل', 'Edit'),
  'action.delete': StringEntry('حذف', 'Delete'),
  'action.ban': StringEntry('حظر', 'Ban'),
  'action.suspend': StringEntry('إيقاف مؤقت', 'Suspend'),
  'action.pause': StringEntry('تعليق المتجر', 'Pause store'),
  'action.restore': StringEntry('استعادة', 'Restore'),
  'action.approve': StringEntry('موافقة', 'Approve'),
  'action.reject': StringEntry('رفض', 'Reject'),
  'action.language': StringEntry('تغيير اللغة', 'Change language'),
  'action.logout': StringEntry('تسجيل الخروج', 'Sign out'),
  'action.checkUpdates': StringEntry('فحص التحديثات', 'Check for updates'),
  'action.more': StringEntry('خيارات أخرى', 'More options'),

  // Common states.
  'common.none': StringEntry('—', '—'),
  'common.loading': StringEntry('جارٍ التحميل…', 'Loading…'),
  'common.empty': StringEntry('لا توجد بيانات', 'Nothing here yet'),
  'common.error': StringEntry('تعذر تحميل البيانات', 'Could not load data'),
  'common.unknown': StringEntry('غير معروف', 'Unknown'),
  'common.yes': StringEntry('نعم', 'Yes'),
  'common.no': StringEntry('لا', 'No'),
  'common.all': StringEntry('الكل', 'All'),
  'common.days': StringEntry('يوم', 'days'),
  'common.day': StringEntry('يوم', 'day'),
  'common.orders': StringEntry('طلب', 'orders'),
  'common.products': StringEntry('منتج', 'products'),
  'common.stores': StringEntry('متجر', 'stores'),

  // Statuses.
  'status.active': StringEntry('نشط', 'Active'),
  'status.suspended': StringEntry('موقوف', 'Suspended'),
  'status.paused': StringEntry('معلق', 'Paused'),
  'status.archived': StringEntry('مؤرشف', 'Archived'),
  'status.expired': StringEntry('منتهي', 'Expired'),
  'status.pending': StringEntry('قيد المراجعة', 'Pending'),
  'status.approved': StringEntry('تمت الموافقة', 'Approved'),
  'status.rejected': StringEntry('مرفوض', 'Rejected'),
  'status.open': StringEntry('مفتوح', 'Open'),
  'status.resolved': StringEntry('تم الحل', 'Resolved'),
  'status.cancelled': StringEntry('ملغي', 'Cancelled'),

  // Overview.
  'overview.title': StringEntry('مركز القيادة', 'Command center'),
  'overview.subtitle': StringEntry(
    'ملخص مباشر للعملاء والاشتراكات والدعم والإيرادات.',
    'A live summary of customers, plans, support and revenue.',
  ),
  'overview.section.business': StringEntry('حالة العمل', 'Business health'),
  'overview.section.needsAttention': StringEntry('يحتاج متابعة', 'Needs attention'),
  'overview.section.followUp': StringEntry('متاجر عليها تذاكر مفتوحة', 'Stores with open tickets'),
  'overview.section.latest': StringEntry('آخر النشاط', 'Latest activity'),
  'overview.metric.stores': StringEntry('إجمالي المتاجر', 'Total stores'),
  'overview.metric.active': StringEntry('متاجر نشطة', 'Active stores'),
  'overview.metric.stopped': StringEntry('حسابات موقوفة', 'Stopped accounts'),
  'overview.metric.pending': StringEntry('طلبات تحتاج مراجعة', 'Requests awaiting review'),
  'overview.metric.chats': StringEntry('محادثات مفتوحة', 'Open chats'),
  'overview.metric.devices': StringEntry('أجهزة الإدارة', 'Admin devices'),
  'overview.metric.orders': StringEntry('إجمالي الطلبات', 'Total orders'),
  'overview.metric.tickets': StringEntry('تذاكر الدعم', 'Support tickets'),
  'overview.metric.revenue': StringEntry('الإيرادات المحصلة', 'Collected revenue'),
  'overview.metric.pendingPayments': StringEntry('مدفوعات معلقة', 'Pending payments'),
  'overview.metric.monthRevenue': StringEntry('إيرادات الشهر', 'Revenue this month'),
  'overview.metric.profit': StringEntry('صافي الربح', 'Net profit'),
  'overview.quickActions': StringEntry('اختصارات سريعة', 'Quick actions'),
  'overview.freeTier': StringEntry('الباقة المجانية', 'Free tier'),
  'overview.freeTier.used': StringEntry('المقاعد المستخدمة من 20', 'Seats used of 20'),
  'overview.freeTier.full': StringEntry('اكتملت مقاعد الباقة المجانية', 'The free tier is full'),
  'overview.freeTier.remaining': StringEntry('مقاعد متبقية', 'Seats left'),
  'overview.noActivity': StringEntry('لا يوجد نشاط مسجل بعد', 'No activity recorded yet'),
  'overview.noFollowUp': StringEntry('لا توجد متاجر عليها تذاكر مفتوحة', 'No stores have open tickets'),
  'overview.compare': StringEntry('مقارنة بالشهر السابق', 'Compared with last month'),
  'overview.noCompare': StringEntry('لا توجد مقارنة', 'No comparison yet'),
  'overview.delta.up': StringEntry('أعلى', 'up'),
  'overview.delta.down': StringEntry('أقل', 'down'),
};
