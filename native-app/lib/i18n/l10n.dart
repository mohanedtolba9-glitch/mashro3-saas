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
String formatDateTime(L10n l10n, String? raw) {
  if (raw == null || raw.trim().isEmpty) return l10n.t('common.none');
  final parsed = DateTime.tryParse(raw.trim().replaceFirst(' ', 'T'));
  if (parsed == null) return raw;
  final months = l10n.isArabic ? kArabicMonths : kEnglishMonths;
  final month = months[(parsed.month - 1).clamp(0, 11)];
  final time = '${parsed.hour.toString().padLeft(2, '0')}:${parsed.minute.toString().padLeft(2, '0')}';
  return l10n.isArabic
      ? '${parsed.day} $month ${parsed.year}، $time'
      : '${parsed.day} $month ${parsed.year}, $time';
}

String formatDate(L10n l10n, String? raw) {
  if (raw == null || raw.trim().isEmpty) return l10n.t('common.none');
  final parsed = DateTime.tryParse(raw.trim().replaceFirst(' ', 'T'));
  if (parsed == null) return raw;
  final months = l10n.isArabic ? kArabicMonths : kEnglishMonths;
  return l10n.isArabic
      ? '${parsed.day} ${months[parsed.month - 1]} ${parsed.year}'
      : '${parsed.day} ${months[parsed.month - 1]} ${parsed.year}';
}
