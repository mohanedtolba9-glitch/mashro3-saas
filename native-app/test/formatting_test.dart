// What a screen shows instead of a raw value: a moment the API sent as epoch
// milliseconds, a device platform the server stored as `windows`, and the string
// keys a screen asks for. Each of these was a defect found on the live console,
// so the shapes are pinned here.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:khofash_admin/i18n/dictionary.dart';
import 'package:khofash_admin/i18n/l10n.dart';

void main() {
  const ar = L10n('ar');
  const en = L10n('en');

  test('an epoch-millisecond moment is read as a date, not printed raw', () {
    final fromMillis = formatDate(ar, '1798284884397');
    final fromIso = formatDate(
      ar,
      DateTime.fromMillisecondsSinceEpoch(1798284884397).toIso8601String(),
    );
    expect(fromMillis, fromIso, reason: 'a bare epoch number must mean its own moment');
    expect(fromMillis, isNot(contains('1798284884397')));
    expect(fromMillis, matches(RegExp(r'^\d{2}/\d{2}/\d{4}$')));
  });

  test('epoch seconds are read as the same moment as milliseconds', () {
    expect(
      formatDate(ar, '1798284884'),
      formatDate(ar, DateTime.fromMillisecondsSinceEpoch(1798284884000).toIso8601String()),
    );
  });

  test('an ISO moment and a missing one keep working', () {
    expect(formatDate(ar, '2026-12-26 11:34:50'), '26/12/2026');
    expect(formatDateTime(ar, '2026-12-26 11:34:50'), '26/12/2026 · 11:34');
    expect(formatDate(ar, null), '—');
    expect(formatDate(ar, '   '), '—');
  });

  test('a stored platform is shown as a word, never as its raw string', () {
    expect(formatDevicePlatform(ar, 'windows'), 'ويندوز');
    expect(formatDevicePlatform(ar, 'web'), 'ويب');
    expect(formatDevicePlatform(ar, 'ios'), 'آيفون');
    expect(formatDevicePlatform(ar, 'other'), 'غير معروف');
    expect(formatDevicePlatform(ar, 'unknown'), 'غير معروف');
    expect(formatDevicePlatform(ar, null), 'غير معروف');
    expect(formatDevicePlatform(en, 'windows'), 'Windows');
    for (final raw in ['windows', 'web', 'ios', 'other', 'unknown', '']) {
      expect(formatDevicePlatform(ar, raw), isNot(raw));
    }
  });

  test('a generic English device name is translated and a typed one is kept', () {
    expect(formatDeviceName(ar, 'Admin device'), 'جهاز إداري');
    expect(formatDeviceName(ar, 'Browser'), 'متصفح');
    expect(formatDeviceName(ar, 'Windows PC'), 'كمبيوتر ويندوز');
    expect(formatDeviceName(ar, 'Mohaned laptop'), 'Mohaned laptop');
  });

  test('a plan code is shown in the words the plans panel uses', () {
    expect(planName(ar, 'free'), 'مجانية');
    expect(planName(ar, 'starter'), 'البداية');
    expect(planName(ar, 'pro'), 'النمو');
    expect(planName(ar, 'business'), 'أعمال');
    expect(planName(en, 'pro'), 'Growth');
    // An unknown code keeps the name it came with instead of losing it.
    expect(planName(ar, 'enterprise', fallback: 'Enterprise'), 'Enterprise');
  });

  test('the sign-out label has a translation', () {
    expect(ar.t('action.logout'), 'تسجيل الخروج');
    expect(en.t('action.logout'), 'Sign out');
  });

  test('every string key a screen asks for exists in the dictionary', () {
    final pattern = RegExp(r"""l10n\.(?:t|f)\(\s*'([^']+)'""");
    final missing = <String>[];
    for (final file in Directory('lib').listSync(recursive: true).whereType<File>()) {
      if (!file.path.endsWith('.dart')) continue;
      for (final match in pattern.allMatches(file.readAsStringSync())) {
        final key = match.group(1)!;
        // Interpolated keys are built from a value at runtime.
        if (key.contains(r'$')) continue;
        if (!kStrings.containsKey(key)) missing.add('${file.path}: $key');
      }
    }
    expect(missing, isEmpty, reason: missing.join('\n'));
  });

  test('every entry has both languages and neither falls back to its key', () {
    final empty = <String>[];
    kStrings.forEach((key, entry) {
      if (entry.ar.trim().isEmpty || entry.en.trim().isEmpty) empty.add(key);
      if (entry.ar == key || entry.en == key) empty.add(key);
    });
    expect(empty, isEmpty, reason: empty.join(', '));
  });
}
