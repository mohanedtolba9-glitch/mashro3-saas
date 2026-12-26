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
  final parsed = _parse(raw);
  if (parsed == null) return raw?.trim().isNotEmpty == true ? raw! : l10n.t('common.none');
  final day = parsed.day.toString().padLeft(2, '0');
  final month = parsed.month.toString().padLeft(2, '0');
  if (l10n.isArabic) return '$day/$month/${parsed.year}';
  return '${parsed.day} ${kEnglishMonths[parsed.month - 1]} ${parsed.year}';
}

String formatDateTime(L10n l10n, String? raw) {
  final parsed = _parse(raw);
  if (parsed == null) return raw?.trim().isNotEmpty == true ? raw! : l10n.t('common.none');
  final time = '${parsed.hour.toString().padLeft(2, '0')}:${parsed.minute.toString().padLeft(2, '0')}';
  return '${formatDate(l10n, raw)} · $time';
}

DateTime? _parse(String? raw) {
  if (raw == null || raw.trim().isEmpty) return null;
  return DateTime.tryParse(raw.trim().replaceFirst(' ', 'T'));
}
