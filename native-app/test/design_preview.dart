// Design preview harness: renders the real admin app widget tree against a
// local fixture server and writes PNGs for visual review.
//
// Not part of `flutter test` (the file name does not end in _test.dart). Run it
// explicitly when doing a visual pass:
//
//   flutter test test/design_preview.dart --update-goldens
//
// It needs real fonts to render text instead of the test block font: pass a
// directory of .ttf files with DESIGN_FONT_DIR (Roboto plus an Arabic family).
// Goldens are written to test/shots/.
import 'dart:io';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:khofash_admin/main.dart';

late Directory _shotDir;

Future<void> _loadFont(String family, List<String> paths) async {
  final loader = FontLoader(family);
  var loaded = false;
  for (final path in paths) {
    final file = File(path);
    if (!file.existsSync()) continue;
    final bytes = await file.readAsBytes();
    loader.addFont(Future.value(ByteData.sublistView(bytes)));
    loaded = true;
  }
  if (loaded) await loader.load();
}

Future<void> _loadFonts() async {
  final dir = Platform.environment['DESIGN_FONT_DIR'] ?? '/tmp/fonts';
  final material = '${Platform.environment['FLUTTER_ROOT'] ?? ''}/bin/cache/artifacts/material_fonts';
  // Roboto is what the Flutter test renderer uses by default; registering the
  // real faces (plus an Arabic family as fallback) makes the pixels readable.
  await _loadFont('MaterialIcons', ['$material/MaterialIcons-Regular.otf']);
  await _loadFont('Roboto', [
    // Arabic first: the renderer uses the first face in the family that has the
    // glyph, and Roboto has no Arabic coverage.
    '$dir/ar-400.ttf',
    '$dir/ar-500.ttf',
    '$dir/ar-600.ttf',
    '$dir/ar-700.ttf',
    '$dir/ar-900.ttf',
    '$material/Roboto-Regular.ttf',
    '$material/Roboto-Medium.ttf',
    '$material/Roboto-Bold.ttf',
    '$material/Roboto-Black.ttf',
  ]);
}

Map<String, dynamic> _store(int i, String status, String plan) => {
  'id': 'store-$i',
  'name': ['نور ستور', 'Cairo Threads', 'متجر الأناقة', 'Delta Tech', 'بيت القهوة'][i % 5],
  'slug': 'store-$i',
  'owner_id': 'owner-$i',
  'owner_name': ['أحمد سيد', 'Mariam Adel', 'كريم فؤاد', 'Salma Nabil', 'يوسف حسن'][i % 5],
  'owner_email': 'owner$i@example.com',
  'phone': '+20100000000$i',
  'status': status,
  'plan': plan,
  'monthly_price_egp': 250 + i * 50,
  'subscription_amount_egp': 250 + i * 50,
  'subscription_cycle': i.isEven ? 'monthly' : 'yearly',
  'subscription_started_at': '2026-11-0${i + 1} 10:00:00',
  'subscription_ends_at': '2026-12-2${i} 10:00:00',
  'created_at': '2026-09-1${i} 09:30:00',
  'orders_count': 12 + i * 7,
  'products_count': 4 + i * 3,
  'open_support_tickets_count': i == 1 ? 2 : (i == 3 ? 1 : 0),
  'last_order_at': '2026-12-2${i} 18:12:00',
  'last_support_at': '2026-12-2${i} 11:05:00',
  'last_support_subject': i == 1 ? 'العميل لم يستلم الطلب' : 'استفسار عن الباقة',
  'ban_reason': status == 'suspended' ? 'مخالفة سياسة المحتوى' : null,
  'is_active': status == 'active' ? 1 : 0,
};

Map<String, dynamic> _fixture(String path) {
  final stores = [
    _store(0, 'active', 'pro'),
    _store(1, 'active', 'business'),
    _store(2, 'suspended', 'starter'),
    _store(3, 'active', 'pro'),
    _store(4, 'expired', 'starter'),
  ];
  switch (path) {
    case '/api/admin/auth/me':
      return {
        'admin': {'email': 'admin@baynzo.app', 'name': 'BAYNZO admin'},
        'ok': true,
      };
    case '/api/admin/stores':
      return {'stores': stores, 'stats': {'orders_count': 214, 'tickets_count': 9, 'revenue_egp': 128400, 'pending_payments': 3}};
    case '/api/admin/plan-requests':
      return {
        'requests': [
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
        ],
      };
    case '/api/admin/notifications':
      return {
        'notifications': [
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
        ],
      };
    case '/api/admin/devices':
      return {
        'devices': [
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
        ],
      };
    case '/api/admin/renewals':
      return {
        'requests': [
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
        ],
      };
    case '/api/admin/finance':
      return {
        'summary': {
          'revenue': 48250,
          'expenses': 17300,
          'profit': 30950,
          'revenue_change_pct': 12.4,
          'expense_change_pct': -3.1,
          'profit_change_pct': 18.7,
          'orders_revenue': 39100,
          'subscriptions_revenue': 9150,
        },
        'monthly': [
          {'month': '2026-10', 'revenue': 41200, 'expenses': 15900},
          {'month': '2026-11', 'revenue': 44100, 'expenses': 18100},
          {'month': '2026-12', 'revenue': 48250, 'expenses': 17300},
        ],
        'entries': [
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
        ],
      };
    case '/api/admin/chat':
      return {
        'chats': [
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
            'is_blocked': 0,
            'is_deleted': 0,
            'status': 'open',
            'created_at': '2026-12-25 20:00:00',
            'read_at': null,
            'voice_enabled': 1,
            'video_enabled': 1,
            'guest_name': 'Cairo Threads',
            'guest_email': 'owner1@example.com',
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
            'is_blocked': 0,
            'is_deleted': 0,
            'status': 'open',
            'created_at': '2026-12-24 11:30:00',
            'read_at': '2026-12-24 12:00:00',
            'guest_name': 'نور ستور',
            'guest_email': 'owner0@example.com',
          },
        ],
      };
    case '/api/admin/support':
      return {
        'tickets': [
          {
            'id': 't1',
            'ticket_id': 't1',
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
            'is_blocked': 0,
            'request_type': 'order',
          },
          {
            'id': 't2',
            'ticket_id': 't2',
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
            'is_blocked': 0,
            'request_type': 'billing',
          },
          {
            'id': 't3',
            'ticket_id': 't3',
            'store_id': 'store-3',
            'store_name': 'Delta Tech',
            'owner_email': 'owner3@example.com',
            'subject': 'مشكلة في رفع المنتجات',
            'status': 'resolved',
            'priority': 'low',
            'created_at': '2026-12-22 13:00:00',
            'last_message': 'تم الحل',
            'sla_breached': 0,
            'is_blocked': 0,
          },
        ],
      };
    case '/api/admin/settings':
      return {
        'settings': {
          'chat_availability': 'available',
          'voice_calls_enabled': '1',
          'video_calls_enabled': '0',
          'support_whatsapp_number': '+201013424033',
          'service_status': 'operational',
          'service_message': '',
          'sound_menu_click': '.18',
          'sound_success': '.62',
          'sound_error': '.82',
          'sound_notification': '.24',
        },
      };
    case '/api/admin/call-permissions':
      return {
        'customers': [
          {
            'store_id': 'store-1',
            'store_name': 'Cairo Threads',
            'owner_email': 'owner1@example.com',
            'voice_enabled': 1,
            'video_enabled': 1,
          },
          {
            'store_id': 'store-0',
            'store_name': 'نور ستور',
            'owner_email': 'owner0@example.com',
            'voice_enabled': 1,
            'video_enabled': 0,
          },
        ],
      };
    case '/api/admin/ban-appeals':
      return {
        'appeals': [
          {
            'id': 'a1',
            'store_id': 'store-2',
            'owner_name': 'كريم فؤاد',
            'owner_email': 'owner2@example.com',
            'reason': 'المتجر لم يخالف أي سياسة، أرجو المراجعة',
            'status': 'pending',
            'created_at': '2026-12-24 19:00:00',
          },
        ],
      };
    case '/api/admin/archives':
      return {
        'archives': [
          {
            'id': 'ar1',
            'store_id': 'store-9',
            'store_name': 'متجر قديم',
            'owner_email': 'old@example.com',
            'deleted_at': '2026-12-01 10:00:00',
            'snapshot': {'products_count': 12, 'orders_count': 40},
          },
        ],
      };
    case '/api/admin/support/trash':
      return {'tickets': [], 'messages': []};
    case '/api/admin/support/agents':
      return {
        'agents': [
          {
            'id': 'ag1',
            'name': 'منى',
            'email': 'mona@baynzo.app',
            'is_active': 1,
            'created_at': '2026-10-01 09:00:00',
          },
          {
            'id': 'ag2',
            'name': 'Hassan',
            'email': 'hassan@baynzo.app',
            'is_active': 0,
            'created_at': '2026-11-11 09:00:00',
          },
        ],
      };
    case '/api/admin/support/requests':
      return {
        'requests': [
          {
            'id': 'sr1',
            'store_name': 'Delta Tech',
            'request_type': 'suspend',
            'reason': 'مخالفة شروط الاستخدام',
            'requested_by_email': 'mona@baynzo.app',
            'status': 'pending',
            'created_at': '2026-12-25 12:00:00',
          },
        ],
      };
    case '/api/admin/support/audit':
      return {
        'events': [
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
        ],
      };
    case '/api/admin/insights':
      return {
        'summary': {
          'estimated_mrr': 18400,
          'expiring_30d': 3,
          'churn_risk': 2,
          'high_risk': 1,
          'open_tickets': 4,
          'sla_breaches': 1,
          'avg_response_minutes': 24,
        },
        'customers': [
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
        ],
        'sla_tickets': [
          {
            'ticket_id': 't1',
            'subject': 'العميل لم يستلم الطلب',
            'store_name': 'Cairo Threads',
            'sla_breached': 1,
            'sla_minutes': 30,
            'response_minutes': 92,
            'created_at': '2026-12-25 21:40:00',
          },
        ],
      };
    case '/api/admin/automation':
      return {
        'rules': [
          {'rule_key': 'auto_reply', 'label': 'الرد التلقائي على الزوار', 'enabled': 1},
          {'rule_key': 'sla_alert', 'label': 'تنبيه تجاوز وقت الرد', 'enabled': 1},
          {'rule_key': 'renewal_reminder', 'label': 'تذكير التجديد قبل 3 أيام', 'enabled': 0},
        ],
        'events': [
          {
            'id': 'ae1',
            'entity_type': 'ticket',
            'entity_id': 't1',
            'action': 'sla_alert_sent',
            'created_at': '2026-12-25 22:10:00',
          },
          {
            'id': 'ae2',
            'entity_type': 'chat',
            'entity_id': 'c2',
            'action': 'auto_reply',
            'created_at': '2026-12-25 20:02:00',
          },
        ],
      };
    case '/api/admin/acquisition':
      return {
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
        'pages': [
          {'page_path': '/', 'visitors': 2600, 'signups': 31},
          {'page_path': '/pricing', 'visitors': 900, 'signups': 18},
        ],
      };
    case '/api/admin/ai':
      return {
        'usage': {'remaining': 142, 'used': 8, 'limit': 150},
        'answer': 'أفضل وقت للمتابعة مع العملاء هو صباحًا قبل الظهر.',
      };
    case '/api/admin/plans':
      return {
        'plans': [
          {
            'code': 'starter',
            'name': 'ستارتر',
            'monthly_price': 250,
            'description': 'للمتاجر الجديدة',
            'products_limit': 10,
            'monthly_orders_limit': 30,
            'theme_count': 3,
            'sort_order': 1,
          },
          {
            'code': 'pro',
            'name': 'برو',
            'monthly_price': 450,
            'description': 'للمتاجر النامية',
            'products_limit': 50,
            'monthly_orders_limit': 200,
            'theme_count': 6,
            'sort_order': 2,
          },
        ],
        'discounts': {'discount_monthly_percent': 0, 'discount_yearly_percent': 30},
      };
    case '/admin-app-update.json':
      return {
        'latest_version': appVersion,
        'release_notes': 'لا تغييرات',
        'windows_url': '',
        'windows_sha256': '',
      };
    default:
      return {};
  }
}

const _navAr = {
  'overview': 'الرئيسية',
  'finance': 'التحليل',
  'chats': 'الشات',
  'requests': 'الطلبات',
  'notifications': 'الإشعارات',
  'settings': 'الإعدادات',
  'automation': 'الذكاء والأتمتة',
  'ai': 'مساعد AI',
  'acquisition': 'تحويل الزوار',
  'support': 'فريق الدعم',
};

const _navEn = {
  'overview': 'Home',
  'finance': 'Analytics',
  'chats': 'Chats',
  'requests': 'Requests',
  'notifications': 'Alerts',
  'settings': 'Settings',
  'automation': 'Automation',
  'ai': 'AI assistant',
  'acquisition': 'Acquisition',
  'support': 'Support team',
};

Future<void> _mockStorage({bool session = true}) async {
  TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
    const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'),
    (call) async {
      if (call.method == 'read' && session && (call.arguments as Map)['key'] == 'admin_cookie') {
        return 'admin_session=preview';
      }
      return null;
    },
  );
}

Future<void> _settle(WidgetTester tester, [int ms = 700]) async {
  for (var i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 120));
  }
  await tester.pump(Duration(milliseconds: ms));
}

Future<void> _pumpApp(WidgetTester tester) async {
  await tester.pumpWidget(const KhofashApp());
  // Wait until the admin shell is actually on screen (session restore plus the
  // first data load), otherwise a navigation tap lands on the login page.
  for (var i = 0; i < 40; i++) {
    await tester.pump(const Duration(milliseconds: 100));
    if (find.byType(NavigationRail).evaluate().isNotEmpty) break;
  }
  await _settle(tester);
}

Future<void> _shot(WidgetTester tester, String name) async {
  await tester.pump(const Duration(milliseconds: 500));
  // Overflow and layout assertions are the point of this harness: record them
  // and keep the shot (the stripes are visible in the image) instead of
  // failing the whole run on the first one.
  final pending = tester.takeException();
  if (pending != null) debugPrint('LAYOUT ISSUE in $name: $pending');
  await expectLater(find.byType(MaterialApp), matchesGoldenFile(Uri.file('shots/$name.png')));
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() async {
    _shotDir = Directory(Platform.environment['DESIGN_SHOT_DIR'] ?? 'test/shots');
    _shotDir.createSync(recursive: true);
    await _loadFonts();
    Api.override = (path, {method = 'GET', body, cookie}) async => _fixture(path);
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
      const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'),
      (call) async {
        if (call.method == 'read') {
          final key = (call.arguments as Map)['key'];
          if (key == 'admin_cookie') return 'admin_session=preview';
          return null;
        }
        return null;
      },
    );
  });

  tearDownAll(() async {
    Api.override = null;
  });

  for (final lang in ['ar', 'en']) {
    for (final entry in (lang == 'ar' ? _navAr : _navEn).entries) {
      testWidgets('${entry.key}_$lang', (tester) async {
        tester.view.physicalSize = const Size(1280, 720);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);
        await _mockStorage();
        await _pumpApp(tester);
        if (lang == 'en') {
          await tester.tap(find.text('EN'));
          await tester.pump(const Duration(milliseconds: 400));
        }
        if (entry.key != 'overview') {
          final label = find.descendant(of: find.byType(NavigationRail), matching: find.text(entry.value));
          expect(label, findsWidgets, reason: 'navigation label ${entry.value}');
          await tester.tap(label.first);
          await _settle(tester);
        }
        await _shot(tester, '${entry.key}_$lang');
      });
    }
  }

  testWidgets('login_ar', (tester) async {
    tester.view.physicalSize = const Size(1280, 720);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await _mockStorage(session: false);
    await _pumpApp(tester);
    await _shot(tester, 'login_ar');
  });

  testWidgets('overview_small_ar', (tester) async {
    tester.view.physicalSize = const Size(880, 620);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await _mockStorage();
    await _pumpApp(tester);
    await _shot(tester, 'overview_small_ar');
  });

  testWidgets('overview_narrow_ar', (tester) async {
    tester.view.physicalSize = const Size(620, 700);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await _mockStorage();
    await _pumpApp(tester);
    await _shot(tester, 'overview_narrow_ar');
  });
}
