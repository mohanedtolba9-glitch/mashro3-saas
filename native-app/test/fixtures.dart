/// Fixture data for the design preview harness. Shapes mirror the admin API
/// responses so the real screens render real rows, tables and empty states.
library;

import 'package:khofash_admin/data/admin_repository.dart';

class FixtureAdminRepository implements AdminRepository {
  FixtureAdminRepository({this.empty = false});

  /// When true every list is empty, which is how the empty states get reviewed.
  final bool empty;

  @override
  Future<Map<String, dynamic>> post(String path, {Map<String, dynamic>? body}) async => {'ok': true};

  @override
  Future<Map<String, dynamic>> patch(String path, {Map<String, dynamic>? body}) async => {'ok': true};

  @override
  Future<Map<String, dynamic>> delete(String path) async => {'ok': true};

  @override
  String storefront(String slug) => 'https://mashro3-saas.pages.dev/s/$slug';

  @override
  Future<Map<String, dynamic>> get(String path) async {
    if (path.startsWith('/api/admin/stores/')) {
      final id = path.split('/').last;
      final store = _stores.firstWhere((s) => s['store_id'] == id || s['id'] == id, orElse: () => _stores.first);
      return {
        'store': {...store, 'new_orders_count': 2, 'last_product_at': '2026-12-26 11:05:00', 'last_activity_at': '2026-12-26 11:05:00', 'last_activity_kind': 'product'},
        'orders': empty
            ? const []
            : const [
                {'id': 'ord-1', 'order_number': 4821, 'customer_name': 'منى عبد الله', 'total': 349, 'status': 'new', 'payment_status': 'unpaid', 'created_at': '2026-12-26 09:20:00'},
                {'id': 'ord-2', 'order_number': 4820, 'customer_name': 'Ahmed Samir', 'total': 1250, 'status': 'shipped', 'payment_status': 'paid', 'created_at': '2026-12-25 18:40:00'},
              ],
        'products': empty
            ? const []
            : const [
                {'id': 'prd-1', 'name': 'تيشيرت قطن', 'price': 349, 'stock': 12, 'active': 1, 'created_at': '2026-12-24 12:00:00'},
                {'id': 'prd-2', 'name': 'هودي شتوي', 'price': 690, 'stock': 0, 'active': 1, 'created_at': '2026-12-20 15:30:00'},
              ],
      };
    }
    if (path.contains('/devices')) {
      return {
        'devices': empty
            ? const []
            : [
                {
                  'device_hash': 'dh1',
                  'device_label': 'iPhone · Safari',
                  'last_seen_at': '2026-12-25 21:14:00',
                  'ban_reason': null,
                },
                {
                  'device_hash': 'dh2',
                  'device_label': 'Windows PC · Chrome',
                  'last_seen_at': '2026-12-24 09:02:00',
                  'ban_reason': 'Device blocked by platform administration',
                },
              ],
      };
    }
    if (path.contains('/timeline')) {
      return {
        'events': empty
            ? const []
            : [
                {'type': 'order', 'title': 'طلب جديد #4821', 'detail': 'باقة النمو · 349 ج.م', 'created_at': '2026-12-25 20:40:00'},
                {'type': 'support', 'title': 'محادثة دعم', 'detail': 'استفسار عن ربط الدومين', 'created_at': '2026-12-24 14:05:00'},
                {'type': 'invoice', 'title': 'فاتورة مدفوعة', 'detail': 'INV-2026-0912', 'created_at': '2026-12-01 10:12:00'},
                {'type': 'feedback', 'title': 'تقييم 5 نجوم', 'detail': 'سرعة التجهيز', 'created_at': '2026-11-28 18:30:00'},
              ],
      };
    }
    if (path.contains('/coupons')) {
      return {
        'coupons': empty
            ? const []
            : [
                {
                  'id': 'c1',
                  'code': 'RAMADAN20',
                  'discount_percent': 20,
                  'max_uses': 50,
                  'used_count': 12,
                  'reserved_count': 3,
                  'is_active': 1,
                  'expires_at': '2027-03-12 00:00:00',
                  'created_at': '2026-12-01 10:00:00',
                },
                {
                  'id': 'c2',
                  'code': 'LAUNCH15',
                  'discount_percent': 15,
                  'max_uses': 200,
                  'used_count': 168,
                  'reserved_count': 0,
                  'is_active': 0,
                  'expires_at': null,
                  'created_at': '2026-09-14 12:30:00',
                },
              ],
      };
    }
    return {
      'usage': {'remaining': 142, 'used': 8, 'limit': 150},
      'answer': 'أفضل وقت للمتابعة مع العملاء هو صباحًا قبل الظهر.',
    };
  }

  @override
  String seasonalArtwork(String themeId) => 'https://mashro3-saas.pages.dev/seasonal-artwork/$themeId.svg';

  @override
  Future<AdminSnapshot> load() async {
    if (empty) return AdminSnapshot();
    return AdminSnapshot(
      stores: _stores,
      planRequests: _planRequests,
      paymentIntents: _paymentIntents,
      renewals: _renewals,
      notifications: _notifications,
      devices: _devices,
      tickets: _tickets,
      chats: _chats,
      stoppedAccounts: _stopped,
      archivedAccounts: _archived,
      banAppeals: _appeals,
      supportAgents: _agents,
      supportRequests: _supportRequests,
      auditEvents: _audit,
      trashConversations: const [
        {
          'id': 'tr1',
          'store_name': 'متجر الأناقة',
          'owner_email': 'owner2@example.com',
          'deleted_at': '2026-12-21 10:00:00',
          'last_message': 'تم حذف المحادثة بقرار من الإدارة',
        },
      ],
      trashMessages: const [],
      healthCustomers: _health,
      slaTickets: _sla,
      automationRules: _rules,
      automationEvents: _automationEvents,
      financeMonthly: _monthly,
      financeEntries: _entries,
      adminStats: const {
        'orders_count': 214,
        'tickets_count': 9,
        'revenue_egp': 128400,
        'pending_payments': 3,
        'free_tier_used': 17,
        'free_tier_cap': 20,
      },
      financeSummary: const {
        'revenue': 48250,
        'expenses': 17300,
        'profit': 30950,
        'revenue_change_pct': 12.4,
        'expense_change_pct': -3.1,
        'profit_change_pct': 18.7,
      },
      automationSummary: const {
        'estimated_mrr': 18400,
        'expiring_30d': 3,
        'churn_risk': 2,
        'high_risk': 1,
      },
      settings: const {
        'chat_availability': 'available',
        'voice_calls_enabled': '1',
        'video_calls_enabled': '0',
        'support_whatsapp_number': '+201013424033',
        'service_status': 'operational',
        'service_message': '',
        'seasonal_theme_enabled': '1',
        'seasonal_theme': 'ramadan',
        'seasonal_theme_starts_at': '2027-02-10T00:00:00+02:00',
        'seasonal_theme_ends_at': '2027-03-12T00:00:00+02:00',
        'seasonal_offer_enabled': '1',
        'seasonal_offer_title': 'خصم رمضان',
        'seasonal_offer_text': 'خصم 20% على باقة النمو طوال الشهر.',
      },
      seasonalCatalog: const {
        'themes': [
          {'id': 'none', 'name_ar': 'الهوية الأساسية', 'name_en': 'Original black and gold'},
          {'id': 'ramadan', 'name_ar': 'رمضان', 'name_en': 'Ramadan'},
          {'id': 'eid_fitr', 'name_ar': 'عيد الفطر', 'name_en': 'Eid al-Fitr'},
          {'id': 'eid_adha', 'name_ar': 'عيد الأضحى', 'name_en': 'Eid al-Adha'},
          {'id': 'mawlid', 'name_ar': 'المولد النبوي', 'name_en': 'Mawlid'},
          {'id': 'christmas', 'name_ar': 'الكريسماس', 'name_en': 'Christmas'},
          {'id': 'new_year', 'name_ar': 'رأس السنة', 'name_en': 'New Year'},
          {'id': 'mothers_day', 'name_ar': 'عيد الأم', 'name_en': 'Mother’s Day'},
          {'id': 'sham_el_nessim', 'name_ar': 'شم النسيم', 'name_en': 'Sham el-Nessim'},
          {'id': 'national_holidays', 'name_ar': 'المناسبات الوطنية المصرية', 'name_en': 'Egyptian national occasions'},
          {'id': 'summer', 'name_ar': 'الصيف', 'name_en': 'Summer'},
          {'id': 'back_to_school', 'name_ar': 'العودة للمدارس', 'name_en': 'Back to school'},
          {'id': 'black_friday', 'name_ar': 'الجمعة السوداء', 'name_en': 'Black Friday'},
          {'id': 'valentines', 'name_ar': 'عيد الحب', 'name_en': 'Valentine’s Day'},
        ],
      },
      acquisition: const {
        'funnel': {'visitors': 4210, 'signup_views': 1860, 'signup_clicks': 940, 'signups': 61},
        'daily': [
          {'day': '2026-12-22', 'visitors': 520, 'signups': 8},
          {'day': '2026-12-23', 'visitors': 610, 'signups': 11},
          {'day': '2026-12-24', 'visitors': 480, 'signups': 6},
          {'day': '2026-12-25', 'visitors': 390, 'signups': 5},
        ],
        'sources': [
          {'source': 'facebook', 'medium': 'paid', 'visitors': 1900, 'signups': 28},
          {'source': 'direct', 'medium': 'none', 'visitors': 1200, 'signups': 19},
          {'source': 'google', 'medium': 'organic', 'visitors': 610, 'signups': 9},
        ],
      },
      plans: _plans,
    );
  }
}

const _names = ['نور ستور', 'Cairo Threads', 'متجر الأناقة', 'Delta Tech', 'بيت القهوة'];
const _owners = ['أحمد سيد', 'Mariam Adel', 'كريم فؤاد', 'Salma Nabil', 'يوسف حسن'];

Map<String, dynamic> _store(int i, String status, String plan) => {
  'id': 'store-$i',
  'name': _names[i % 5],
  'slug': 'store-$i',
  'owner_id': 'owner-$i',
  'owner_name': _owners[i % 5],
  'owner_email': 'owner$i@example.com',
  'phone': '+2010000000$i',
  'status': status,
  'plan': plan,
  'subscription_amount_egp': 250 + i * 50,
  'subscription_cycle': i.isEven ? 'monthly' : 'yearly',
  'subscription_started_at': '2026-11-0${i + 1} 10:00:00',
  'subscription_ends_at': '2026-12-2$i 10:00:00',
  'created_at': '2026-09-1$i 09:30:00',
  'orders_count': 12 + i * 7,
  'products_count': 4 + i * 3,
  'open_support_tickets_count': i == 1 ? 2 : (i == 3 ? 1 : 0),
  'last_order_at': '2026-12-2$i 18:12:00',
  'last_support_subject': i == 1 ? 'العميل لم يستلم الطلب' : 'استفسار عن الباقة',
  'ban_reason': status == 'suspended' ? 'مخالفة سياسة المحتوى' : null,
};

final _stores = [
  _store(0, 'active', 'pro'),
  _store(1, 'active', 'business'),
  _store(2, 'suspended', 'starter'),
  _store(3, 'active', 'pro'),
  _store(4, 'paused', 'starter'),
];

const _planRequests = [
  {
    'id': 'pr-1',
    'store_id': 'store-1',
    'store_name': 'Cairo Threads',
    'owner_email': 'owner1@example.com',
    'requested_plan': 'business',
    'display_requested_plan': 'باقة الأعمال',
    'billing_cycle': 'yearly',
    'status': 'pending',
    'created_at': '2026-12-25 20:10:00',
  },
  {
    'id': 'pr-2',
    'store_id': 'store-3',
    'store_name': 'Delta Tech',
    'owner_email': 'owner3@example.com',
    'requested_plan': 'pro',
    'display_requested_plan': 'باقة برو',
    'billing_cycle': 'monthly',
    'status': 'approved',
    'created_at': '2026-12-24 12:00:00',
  },
];

const _paymentIntents = [
  {
    'id': 'pi-1',
    'store_name': 'نور ستور',
    'owner_email': 'owner0@example.com',
    'amount_egp': 780,
    'status': 'awaiting_payment',
    'created_at': '2026-12-26 08:40:00',
  },
  {
    'id': 'pi-2',
    'store_name': 'بيت القهوة',
    'owner_email': 'owner4@example.com',
    'amount_egp': 300,
    'status': 'pending',
    'created_at': '2026-12-25 19:05:00',
  },
];

const _renewals = [
  {
    'id': 'r1',
    'store_name': 'نور ستور',
    'owner_email': 'owner0@example.com',
    'amount_egp': 300,
    'billing_cycle': 'monthly',
    'status': 'pending',
    'created_at': '2026-12-25 10:00:00',
  },
  {
    'id': 'r2',
    'store_name': 'Delta Tech',
    'owner_email': 'owner3@example.com',
    'amount_egp': 3600,
    'billing_cycle': 'yearly',
    'status': 'pending',
    'created_at': '2026-12-23 16:45:00',
  },
];

const _notifications = [
  {
    'id': 'n1',
    'type': 'payment',
    'title': 'تم استلام دفعة',
    'detail': 'دفعة تجديد بقيمة 450 جنيه',
    'store_name': 'Cairo Threads',
    'created_at': '2026-12-26 09:12:00',
  },
  {
    'id': 'n2',
    'type': 'support',
    'title': 'تذكرة دعم جديدة',
    'detail': 'العميل لم يستلم الطلب',
    'store_name': 'Cairo Threads',
    'created_at': '2026-12-25 21:40:00',
  },
  {
    'id': 'n3',
    'type': 'order',
    'title': 'طلب جديد',
    'detail': 'طلب #4821 بقيمة 780 جنيه',
    'store_name': 'نور ستور',
    'created_at': '2026-12-25 19:02:00',
  },
  {
    'id': 'n4',
    'type': 'login',
    'title': 'تسجيل دخول جديد',
    'detail': 'Windows PC',
    'store_name': 'Delta Tech',
    'created_at': '2026-12-25 08:31:00',
  },
];

const _devices = [
  {
    'device_id': 'd1',
    'device_name': 'Windows PC',
    'platform': 'windows',
    'last_seen_at': '2026-12-26 09:58:00',
    'created_at': '2026-11-02 12:00:00',
    'is_active': 1,
  },
  {
    'device_id': 'd2',
    'device_name': 'iPhone 15',
    'platform': 'ios',
    'last_seen_at': '2026-12-25 22:14:00',
    'created_at': '2026-10-19 18:20:00',
    'is_active': 1,
  },
];

const _tickets = [
  {
    'id': 't1',
    'store_id': 'store-1',
    'store_name': 'Cairo Threads',
    'owner_email': 'owner1@example.com',
    'subject': 'العميل لم يستلم الطلب',
    'status': 'open',
    'priority': 'urgent',
    'created_at': '2026-12-25 21:40:00',
    'last_message': 'الطلب متأخر 5 أيام',
    'sla_breached': 1,
    'sla_minutes': 30,
    'response_minutes': 92,
  },
  {
    'id': 't2',
    'store_id': 'store-0',
    'store_name': 'نور ستور',
    'owner_email': 'owner0@example.com',
    'subject': 'استفسار عن الباقة',
    'status': 'open',
    'priority': 'normal',
    'created_at': '2026-12-25 09:10:00',
    'last_message': 'هل يمكن ترقية الباقة؟',
    'sla_breached': 0,
    'sla_minutes': 120,
    'response_minutes': 18,
  },
  {
    'id': 't3',
    'store_id': 'store-3',
    'store_name': 'Delta Tech',
    'owner_email': 'owner3@example.com',
    'subject': 'مشكلة في رفع المنتجات',
    'status': 'resolved',
    'priority': 'low',
    'created_at': '2026-12-22 13:00:00',
    'last_message': 'تم الحل',
    'sla_breached': 0,
  },
];

const _chats = [
  {
    'id': 'c1',
    'store_name': 'Cairo Threads',
    'store_plan': 'business',
    'store_status': 'active',
    'owner_email': 'owner1@example.com',
    'last_message': 'العميل لم يستلم الطلب ومحتاج متابعة',
    'message_count': 14,
    'needs_human': 1,
    'is_pinned': 1,
    'is_muted': 0,
    'status': 'open',
    'created_at': '2026-12-25 20:00:00',
  },
  {
    'id': 'c2',
    'store_name': 'نور ستور',
    'store_plan': 'pro',
    'store_status': 'active',
    'owner_email': 'owner0@example.com',
    'last_message': 'شكراً على المتابعة',
    'message_count': 6,
    'needs_human': 0,
    'is_pinned': 0,
    'is_muted': 1,
    'status': 'open',
    'created_at': '2026-12-24 11:30:00',
  },
];

const _stopped = [
  {
    'id': 'store-2',
    'store_name': 'متجر الأناقة',
    'owner_name': 'كريم فؤاد',
    'owner_email': 'owner2@example.com',
    'stop_reason': 'suspend',
    'reason_text': 'مخالفة سياسة المحتوى',
    'stopped_at': '2026-12-20 14:00:00',
    'stopped_by': 'mona@baynzo.app',
    'can_restore': 1,
  },
  {
    'id': 'store-4',
    'store_name': 'بيت القهوة',
    'owner_name': 'يوسف حسن',
    'owner_email': 'owner4@example.com',
    'stop_reason': 'pause',
    'reason_text': 'بناءً على طلب صاحب المتجر',
    'stopped_at': '2026-12-23 09:15:00',
    'stopped_by': 'owner4@example.com',
    'can_restore': 1,
  },
];

const _archived = [
  {
    'id': 'ar1',
    'store_id': 'store-9',
    'store_name': 'متجر قديم',
    'owner_email': 'old@example.com',
    'deleted_at': '2026-12-01 10:00:00',
    'snapshot': {'products_count': 12, 'orders_count': 40},
  },
];

const _appeals = [
  {
    'id': 'a1',
    'store_id': 'store-2',
    'owner_name': 'كريم فؤاد',
    'owner_email': 'owner2@example.com',
    'reason': 'المتجر لم يخالف أي سياسة، أرجو المراجعة',
    'status': 'pending',
    'created_at': '2026-12-24 19:00:00',
  },
];

const _agents = [
  {'id': 'ag1', 'name': 'منى', 'email': 'mona@baynzo.app', 'is_active': 1, 'created_at': '2026-10-01 09:00:00'},
  {'id': 'ag2', 'name': 'Hassan', 'email': 'hassan@baynzo.app', 'is_active': 0, 'created_at': '2026-11-11 09:00:00'},
];

const _supportRequests = [
  {
    'id': 'sr1',
    'store_name': 'Delta Tech',
    'request_type': 'suspend',
    'reason': 'مخالفة شروط الاستخدام',
    'requested_by_email': 'mona@baynzo.app',
    'status': 'pending',
    'created_at': '2026-12-25 12:00:00',
  },
];

const _audit = [
  {
    'id': 'ev1',
    'actor_type': 'agent',
    'agent_email': 'mona@baynzo.app',
    'action': 'suspend_store',
    'entity_type': 'store',
    'entity_id': 'store-3',
    'created_at': '2026-12-25 12:05:00',
  },
  {
    'id': 'ev2',
    'actor_type': 'admin',
    'agent_email': 'admin@baynzo.app',
    'action': 'approve_plan_change',
    'entity_type': 'plan_request',
    'entity_id': 'pr-2',
    'created_at': '2026-12-24 12:10:00',
  },
];

const _health = [
  {
    'store_id': 'store-1',
    'store_name': 'Cairo Threads',
    'owner_email': 'owner1@example.com',
    'health_score': 42,
    'churn_risk': 'high',
    'days_to_expiry': 4,
    'orders_revenue_30d': 12400,
    'last_order_at': '2026-12-25 18:00:00',
    'open_support_tickets_count': 2,
  },
  {
    'store_id': 'store-0',
    'store_name': 'نور ستور',
    'owner_email': 'owner0@example.com',
    'health_score': 78,
    'churn_risk': 'low',
    'days_to_expiry': 21,
    'orders_revenue_30d': 8900,
    'last_order_at': '2026-12-26 09:00:00',
    'open_support_tickets_count': 0,
  },
];

const _sla = [
  {
    'ticket_id': 't1',
    'subject': 'العميل لم يستلم الطلب',
    'store_name': 'Cairo Threads',
    'sla_breached': 1,
    'sla_minutes': 30,
    'response_minutes': 92,
    'created_at': '2026-12-25 21:40:00',
  },
];

const _rules = [
  {'rule_key': 'auto_reply', 'label': 'الرد التلقائي على الزوار', 'enabled': 1},
  {'rule_key': 'sla_alert', 'label': 'تنبيه تجاوز وقت الرد', 'enabled': 1},
  {'rule_key': 'renewal_reminder', 'label': 'تذكير التجديد قبل 3 أيام', 'enabled': 0},
];

const _automationEvents = [
  {
    'id': 'ae1',
    'entity_type': 'ticket',
    'entity_id': 't1',
    'action': 'sla_alert_sent',
    'created_at': '2026-12-25 22:10:00',
  },
  {'id': 'ae2', 'entity_type': 'chat', 'entity_id': 'c2', 'action': 'auto_reply', 'created_at': '2026-12-25 20:02:00'},
];

const _monthly = [
  {'month': '2026-10', 'revenue': 41200, 'expenses': 15900},
  {'month': '2026-11', 'revenue': 44100, 'expenses': 18100},
  {'month': '2026-12', 'revenue': 48250, 'expenses': 17300},
];

const _entries = [
  {
    'id': 'e1',
    'type': 'expense',
    'category': 'استضافة وخدمات',
    'amount': 4200,
    'description': 'Cloudflare Workers paid plan',
    'created_at': '2026-12-03 10:00:00',
  },
  {
    'id': 'e2',
    'type': 'expense',
    'category': 'تسويق وإعلانات',
    'amount': 6100,
    'description': 'Facebook ads · December',
    'created_at': '2026-12-08 14:20:00',
  },
  {
    'id': 'e3',
    'type': 'expense',
    'category': 'عمولات ورسوم',
    'amount': 7000,
    'description': 'بوابة الدفع · عمولة التحصيل',
    'created_at': '2026-12-20 09:15:00',
  },
];

const _plans = [
  {
    'code': 'free',
    'name': 'المجانية',
    'kind': 'free',
    'one_time_price': 0,
    'features': ['10 منتجات', '30 طلب شهريًا', '3 قوالب'],
    'is_active': 1,
  },
  {
    'code': 'starter',
    'name': 'ستارتر',
    'kind': 'one_time',
    'one_time_price': 2500,
    'features': ['50 منتج', '200 طلب شهريًا', '6 قوالب', 'تقارير أساسية'],
    'is_active': 1,
  },
  {
    'code': 'pro',
    'name': 'برو',
    'kind': 'one_time',
    'one_time_price': 4500,
    'features': ['200 منتج', '1000 طلب شهريًا', 'كل القوالب', 'تقارير متقدمة'],
    'is_active': 1,
  },
  {
    'code': 'business',
    'name': 'الأعمال',
    'kind': 'one_time',
    'one_time_price': 9000,
    'features': ['منتجات غير محدودة', 'طلبات غير محدودة', 'كل القوالب', 'دعم أولوية'],
    'is_active': 1,
  },
];
