// Design preview for the rebuilt admin app.
//
// Renders the real widget tree against fixture data and writes one PNG per
// section, in Arabic and English, at the app's default window size and at a
// small size. Not part of `flutter test` (name does not end in _test.dart):
//
//   flutter test test/design_preview_new.dart --update-goldens
//
// Set DESIGN_FONT_DIR to a folder with Roboto and Arabic .ttf files so text
// renders with real fonts instead of the test block font.
import 'dart:io';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:khofash_admin/app/admin_shell.dart';
import 'package:khofash_admin/app/app_services.dart';
import 'package:khofash_admin/app/sections.dart';
import 'package:khofash_admin/services/audio.dart';
import 'package:khofash_admin/services/session.dart';
import 'package:khofash_admin/i18n/l10n.dart';
import 'package:khofash_admin/screens/customer_devices_dialog.dart';
import 'package:khofash_admin/screens/customer_timeline_dialog.dart';
import 'package:khofash_admin/screens/start_conversation_dialog.dart';

import 'fixtures.dart';

late Directory _shotDir;

Future<void> _loadFont(String family, List<String> paths) async {
  final loader = FontLoader(family);
  var loaded = false;
  for (final path in paths) {
    final file = File(path);
    if (!file.existsSync()) continue;
    loader.addFont(Future.value(ByteData.sublistView(await file.readAsBytes())));
    loaded = true;
  }
  if (loaded) await loader.load();
}

Future<void> _loadFonts() async {
  final dir = Platform.environment['DESIGN_FONT_DIR'] ?? '/tmp/fonts';
  final material = '${Platform.environment['FLUTTER_ROOT'] ?? ''}/bin/cache/artifacts/material_fonts';
  await _loadFont('MaterialIcons', ['$material/MaterialIcons-Regular.otf']);
  // The app bundles this family; register it here so the test renderer uses the
  // same glyphs the Windows build does.
  await _loadFont('BaynzoSans', [
    'assets/fonts/BaynzoSans-Regular.ttf',
    'assets/fonts/BaynzoSans-Medium.ttf',
    'assets/fonts/BaynzoSans-SemiBold.ttf',
    'assets/fonts/BaynzoSans-Bold.ttf',
    'assets/fonts/BaynzoSans-Black.ttf',
  ]);
  if (!Directory('assets/fonts/BaynzoSans-Regular.ttf').existsSync()) {
    await _loadFont('BaynzoSans', [
      '$dir/ar-400.ttf',
      '$dir/ar-500.ttf',
      '$dir/ar-600.ttf',
      '$dir/ar-700.ttf',
      '$dir/ar-900.ttf',
    ]);
  }
}

/// A real services bundle so the appearance screen renders with live controls.
AppServices _services() => AppServices(
  audio: AudioFeedback(),
  store: const SessionStore(),
  surfaceOpacity: ValueNotifier<double>(0.78),
  onPinChanged: (_) {},
);

Future<void> _shot(WidgetTester tester, String name) async {
  await tester.pump(const Duration(milliseconds: 400));
  final pending = tester.takeException();
  if (pending != null) debugPrint('LAYOUT ISSUE in $name: $pending');
  await expectLater(find.byType(MaterialApp), matchesGoldenFile(Uri.file('shots_new/$name.png')));
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() async {
    _shotDir = Directory('test/shots_new');
    _shotDir.createSync(recursive: true);
    await _loadFonts();
  });

  for (final lang in ['ar', 'en']) {
    for (final section in AdminSection.values) {
      testWidgets('${section.name}_$lang', (tester) async {
        tester.view.physicalSize = const Size(1280, 720);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);
        await tester.pumpWidget(AdminApp(repository: FixtureAdminRepository(), initialLanguage: lang, services: _services()));
        await tester.pump(const Duration(milliseconds: 300));
        if (section != AdminSection.overview) {
          final l10n = lang == 'ar'
              ? {
                  'chats': 'المحادثات',
                  'requests': 'الطلبات',
                  'notifications': 'الإشعارات',
                  'finance': 'التحليل المالي',
                  'support': 'فريق الدعم',
                  'stopped': 'الحسابات الموقوفة',
                  'customers': 'حسابات العملاء',
                  'acquisition': 'تحويل الزوار',
                  'automation': 'الأتمتة',
                  'assistant': 'مساعد AI',
                  'website': 'الموقع',
                  'coupons': 'الكوبونات',
                  'appearance': 'المظهر',
                  'settings': 'الإعدادات',
                }
              : {
                  'chats': 'Chats',
                  'requests': 'Requests',
                  'notifications': 'Alerts',
                  'finance': 'Finance',
                  'support': 'Support team',
                  'stopped': 'Stopped accounts',
                  'customers': 'Customer accounts',
                  'acquisition': 'Acquisition',
                  'automation': 'Automation',
                  'assistant': 'AI assistant',
                  'website': 'Website',
                  'coupons': 'Coupons',
                  'appearance': 'Appearance',
                  'settings': 'Settings',
                };
          final label = l10n[section.name]!;
          final finder = find.descendant(of: find.byType(AdminSidebar), matching: find.text(label));
          expect(finder, findsWidgets, reason: 'sidebar label $label');
          await tester.tap(finder.first);
          await tester.pump(const Duration(milliseconds: 300));
        }
        await _shot(tester, '${section.name}_$lang');
      });
    }
  }

  testWidgets('overview_small_ar', (tester) async {
    tester.view.physicalSize = const Size(900, 620);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(AdminApp(repository: FixtureAdminRepository(), initialLanguage: 'ar'));
    await _shot(tester, 'overview_small_ar');
  });

  testWidgets('overview_compact_ar', (tester) async {
    tester.view.physicalSize = const Size(560, 720);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(AdminApp(repository: FixtureAdminRepository(), initialLanguage: 'ar'));
    await _shot(tester, 'overview_compact_ar');
  });

  testWidgets('empty_ar', (tester) async {
    tester.view.physicalSize = const Size(1280, 720);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(AdminApp(repository: FixtureAdminRepository(empty: true), initialLanguage: 'ar'));
    await _shot(tester, 'empty_ar');
  });

  for (final lang in ['ar', 'en']) {
    testWidgets('customer_devices_$lang', (tester) async {
      tester.view.physicalSize = const Size(1280, 720);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      final repository = FixtureAdminRepository();
      await tester.pumpWidget(AdminApp(repository: repository, initialLanguage: lang));
      await tester.pump(const Duration(milliseconds: 300));
      showCustomerDevicesDialog(
        tester.element(find.byType(AdminSidebar)),
        repository: repository,
        l10n: L10n(lang),
        ownerId: 'u1',
      );
      await tester.pumpAndSettle();
      await _shot(tester, 'customer_devices_$lang');
    });

    testWidgets('customer_timeline_$lang', (tester) async {
      tester.view.physicalSize = const Size(1280, 720);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      final repository = FixtureAdminRepository();
      await tester.pumpWidget(AdminApp(repository: repository, initialLanguage: lang));
      await tester.pump(const Duration(milliseconds: 300));
      showCustomerTimelineDialog(
        tester.element(find.byType(AdminSidebar)),
        repository: repository,
        l10n: L10n(lang),
        ownerId: 'u1',
      );
      await tester.pumpAndSettle();
      await _shot(tester, 'customer_timeline_$lang');
    });
  }

  // The customer accounts list on a 360px phone: the table used to open
  // scrolled to its right edge with the store names cut off at the left, so the
  // narrow layout is rendered here at the size the phone actually gives it.
  for (final lang in ['ar', 'en']) {
    testWidgets('customers_phone_$lang', (tester) async {
      tester.view.physicalSize = const Size(360, 800);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        AdminApp(repository: FixtureAdminRepository(), initialLanguage: lang, services: _services()),
      );
      await tester.pump(const Duration(milliseconds: 300));
      // Below 900px the sidebar is a bottom bar, and the customers section sits
      // behind "more".
      await tester.tap(find.text(L10n(lang).t('nav.more')).first);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 600));
      await tester.tap(find.text(L10n(lang).t('customers.title')).last);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 600));
    });
  }

  testWidgets('start_conversation_ar', (tester) async {
    tester.view.physicalSize = const Size(1280, 720);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final repository = FixtureAdminRepository();
    final snapshot = await repository.load();
    await tester.pumpWidget(AdminApp(repository: repository, initialLanguage: 'ar'));
    await tester.pump(const Duration(milliseconds: 300));
    showStartConversationDialog(
      tester.element(find.byType(AdminSidebar)),
      repository: repository,
      l10n: const L10n('ar'),
      stores: snapshot.activeStores,
    );
    await tester.pumpAndSettle();
    await _shot(tester, 'start_conversation_ar');
  });

  // Every screen again at a small window, in both languages: this is where
  // overflow and RTL reordering show up.
  for (final lang in ['ar', 'en']) {
    for (final section in AdminSection.values) {
      testWidgets('small_${section.name}_$lang', (tester) async {
        tester.view.physicalSize = const Size(900, 620);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.reset);
        await tester.pumpWidget(
          AdminApp(repository: FixtureAdminRepository(), initialLanguage: lang, services: _services()),
        );
        await tester.pump(const Duration(milliseconds: 300));
        if (section != AdminSection.overview) {
          final label = section.labelKey;
          final l10n = L10n(lang);
          final finder = find.descendant(of: find.byType(AdminSidebar), matching: find.text(l10n.t(label)));
          if (finder.evaluate().isNotEmpty) {
            await tester.tap(finder.first);
            await tester.pump(const Duration(milliseconds: 300));
          }
        }
        await _shot(tester, 'small_${section.name}_$lang');
      });
    }
  }
}
