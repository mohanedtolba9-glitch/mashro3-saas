/// Language plumbing for the admin app.
///
/// Arabic is the source language: every key has an Arabic value, and English is
/// a full second dictionary. No screen renders a literal string, so switching
/// language can never leave half a sentence behind or mix scripts.
library;

import 'package:flutter/widgets.dart';

import 'dictionary.dart';

class L10n {
  const L10n(this.lang);

  /// `ar` or `en`.
  final String lang;

  bool get isArabic => lang == 'ar';

  TextDirection get direction => isArabic ? TextDirection.rtl : TextDirection.ltr;

  Locale get locale => Locale(lang);

  /// Look up a key. A missing key falls back to Arabic, then to the key itself,
  /// so a gap is visible in review instead of silently rendering nothing.
  String t(String key) {
    final entry = kStrings[key];
    if (entry == null) return key;
    return isArabic ? entry.ar : entry.en;
  }

  /// Shorthand with positional arguments: `{0}`, `{1}` are replaced in order.
  String f(String key, List<Object?> args) {
    var value = t(key);
    for (var i = 0; i < args.length; i++) {
      value = value.replaceAll('{$i}', '${args[i]}');
    }
    return value;
  }
}

class L10nScope extends InheritedWidget {
  const L10nScope({super.key, required this.l10n, required super.child});

  final L10n l10n;

  static L10n of(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<L10nScope>();
    assert(scope != null, 'L10nScope is missing above this widget');
    return scope!.l10n;
  }

  @override
  bool updateShouldNotify(L10nScope oldWidget) => oldWidget.l10n.lang != l10n.lang;
}

/// Currency and number formatting shared by every screen.
String formatMoney(L10n l10n, num value) {
  final rounded = value.round();
  final digits = _group(rounded.abs().toString());
  final sign = rounded < 0 ? '-' : '';
  return l10n.isArabic ? '$sign$digits ج.م' : 'EGP $sign$digits';
}

String formatCount(L10n l10n, num value) => _group(value.round().toString());

String _group(String digits) {
  final buffer = StringBuffer();
  for (var i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) buffer.write(',');
    buffer.write(digits[i]);
  }
  return buffer.toString();
}

/// `2026-12-26 09:12:00` -> `26 ديسمبر 2026، 09:12` (or `26 December 2026, 09:12`).
/// Dates use one unambiguous shape per language. Arabic uses day/month/year with
/// slashes so a mixed-direction row can never reorder the numbers; English uses
/// the short month name.
String formatDate(L10n l10n, String? raw) {
  final parsed = parseMoment(raw);
  if (parsed == null) return raw?.trim().isNotEmpty == true ? raw! : l10n.t('common.none');
  final day = parsed.day.toString().padLeft(2, '0');
  final month = parsed.month.toString().padLeft(2, '0');
  if (l10n.isArabic) return '$day/$month/${parsed.year}';
  return '${parsed.day} ${kEnglishMonths[parsed.month - 1]} ${parsed.year}';
}

String formatDateTime(L10n l10n, String? raw) {
  final parsed = parseMoment(raw);
  if (parsed == null) return raw?.trim().isNotEmpty == true ? raw! : l10n.t('common.none');
  final time = '${parsed.hour.toString().padLeft(2, '0')}:${parsed.minute.toString().padLeft(2, '0')}';
  return '${formatDate(l10n, raw)} · $time';
}

/// A moment as the API sends it: an ISO string, or epoch milliseconds from a row
/// the app wrote. Shared so a comparison ("which happened later") reads a date
/// the same way the formatter does.
DateTime? parseMoment(String? raw) {
  if (raw == null || raw.trim().isEmpty) return null;
  final text = raw.trim();
  // A moment reaches the app in two shapes. Rows written by the API carry an
  // ISO string; rows written by the sign-up path carry `Date.now()`, which is
  // epoch milliseconds. Both mean the same thing to a reader, so a bare number
  // is read as a moment instead of being printed as `1798284884397` where a
  // date belongs. Ten digits or fewer is seconds, which older rows still use.
  final numeric = int.tryParse(text);
  if (numeric != null) {
    return DateTime.fromMillisecondsSinceEpoch(text.length >= 12 ? numeric : numeric * 1000);
  }
  return DateTime.tryParse(text.replaceFirst(' ', 'T'));
}

/// Device platforms arrive as the raw string the server stored (`windows`,
/// `web`, `other`, `unknown`). They are shown as words, never as those strings.
String formatDevicePlatform(L10n l10n, String? platform) {
  switch ((platform ?? '').trim().toLowerCase()) {
    case 'windows':
      return l10n.t('devices.platform.windows');
    case 'web':
      return l10n.t('devices.platform.web');
    case 'ios':
      return l10n.t('devices.platform.ios');
    case 'macos':
      return l10n.t('devices.platform.macos');
    case 'android':
      return l10n.t('devices.platform.android');
    case 'linux':
      return l10n.t('devices.platform.linux');
    default:
      return l10n.t('devices.platform.unknown');
  }
}

/// A plan is stored under a code (`free`, `starter`, `pro`, `business`) and
/// carries a name the server was given years ago (`Free`, `Start`, `Growth`,
/// `Business`). The console shows the Arabic the merchant plans panel already
/// uses; an unknown code keeps whatever name came with it.
String planName(L10n l10n, String? code, {String? fallback}) {
  switch ((code ?? '').trim().toLowerCase()) {
    case 'free':
      return l10n.t('plan.name.free');
    case 'starter':
      return l10n.t('plan.name.starter');
    case 'pro':
      return l10n.t('plan.name.pro');
    case 'business':
      return l10n.t('plan.name.business');
    default:
      final name = (fallback ?? '').trim();
      return name.isEmpty ? (code ?? '').trim() : name;
  }
}

/// A device name is written by whichever build signed in, and older ones wrote a
/// generic English name. Those are translated; a name a person typed is kept.
String formatDeviceName(L10n l10n, String? name) {
  final value = (name ?? '').trim();
  switch (value.toLowerCase()) {
    case 'admin device':
      return l10n.t('devices.name.adminDevice');
    case 'browser':
      return l10n.t('devices.name.browser');
    case 'windows pc':
      return l10n.t('devices.name.windowsPc');
    case 'iphone':
      return l10n.t('devices.platform.ios');
    case '':
      return l10n.t('devices.platform.unknown');
    default:
      return value;
  }
}
