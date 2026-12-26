/// Design tokens for the BAYNZO ADMIN app.
///
/// One spacing scale, one type scale, one radius set. Every screen builds from
/// these values instead of ad-hoc numbers, so sections line up across the app
/// and a change here moves the whole product at once.
library;

import 'package:flutter/widgets.dart';

/// Spacing scale, in logical pixels. Only these values are allowed.
abstract final class Space {
  static const double xs = 4;
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 16;
  static const double xl = 24;
  static const double xxl = 32;
  static const double huge = 40;

  /// Standard page padding.
  static const EdgeInsets page = EdgeInsets.all(lg);

  /// Padding inside a card.
  static const EdgeInsets card = EdgeInsets.all(lg);

  /// Gap between stacked cards in a list.
  static const EdgeInsets betweenCards = EdgeInsets.only(bottom: md);
}

/// Corner radii.
abstract final class Radii {
  static const double chip = 999;
  static const double control = 12;
  static const double card = 18;
  static const double dialog = 20;
  static const double media = 14;

  static const BorderRadius controlR = BorderRadius.all(Radius.circular(control));
  static const BorderRadius cardR = BorderRadius.all(Radius.circular(card));
  static const BorderRadius dialogR = BorderRadius.all(Radius.circular(dialog));
  static const BorderRadius chipR = BorderRadius.all(Radius.circular(chip));
}

/// Fixed control sizes, so buttons in one row are always the same height.
abstract final class Sizes {
  static const double controlHeight = 40;
  static const double controlHeightSmall = 32;
  static const double rowHeight = 48;
  static const double headerHeight = 40;
  static const double iconSm = 16;
  static const double iconMd = 20;
  static const double iconLg = 24;
  static const double railWidth = 92;
  static const double contentMaxWidth = 1120;
  static const double dialogMaxWidth = 560;
}

/// Breakpoints.
abstract final class Breakpoints {
  /// Below this width the navigation rail collapses into a bottom bar and
  /// multi-column content becomes a single column.
  static const double compact = 900;

  /// Below this width the window is considered small: padding tightens and
  /// tables switch to stacked rows.
  static const double narrow = 720;
}

/// The bundled family used by every text style in the app.
const String kFontFamily = 'BaynzoSans';

/// Type scale. Each role has exactly one size and weight.
abstract final class Type {
  static const TextStyle display = TextStyle(
    fontFamily: kFontFamily,
    fontSize: 24,
    fontWeight: FontWeight.w800,
    height: 1.2,
  );
  static const TextStyle title = TextStyle(
    fontFamily: kFontFamily,
    fontSize: 18, fontWeight: FontWeight.w700, height: 1.25);
  static const TextStyle subtitle = TextStyle(
    fontFamily: kFontFamily,
    fontSize: 15, fontWeight: FontWeight.w700, height: 1.3);
  static const TextStyle body = TextStyle(
    fontFamily: kFontFamily,
    fontSize: 14, fontWeight: FontWeight.w400, height: 1.4);
  static const TextStyle bodyStrong = TextStyle(
    fontFamily: kFontFamily,
    fontSize: 14, fontWeight: FontWeight.w600, height: 1.4);
  static const TextStyle label = TextStyle(
    fontFamily: kFontFamily,
    fontSize: 12, fontWeight: FontWeight.w600, height: 1.3);
  static const TextStyle caption = TextStyle(
    fontFamily: kFontFamily,
    fontSize: 12, fontWeight: FontWeight.w400, height: 1.4);
  static const TextStyle metric = TextStyle(
    fontFamily: kFontFamily,
    fontSize: 26, fontWeight: FontWeight.w800, height: 1.1);
  static const TextStyle mono = TextStyle(
    fontFamily: kFontFamily,
    fontSize: 13,
    fontWeight: FontWeight.w500,
    height: 1.4,
    fontFeatures: [FontFeature.tabularFigures()],
  );
}

/// Motion. One duration for state changes, one for page transitions.
abstract final class Motion {
  static const Duration fast = Duration(milliseconds: 150);
  static const Duration page = Duration(milliseconds: 240);
}

/// Semantic colors that are not part of the brand preset.
abstract final class StatusColors {
  static const Color positive = Color(0xFF5BD6A0);
  static const Color warning = Color(0xFFE8B65B);
  static const Color danger = Color(0xFFFF6B6B);
  static const Color info = Color(0xFF6FB6FF);
  static const Color neutral = Color(0xFF9AA4B2);
}
