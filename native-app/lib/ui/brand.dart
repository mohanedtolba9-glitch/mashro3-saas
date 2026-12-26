/// The BAYNZO brand presets carried over from the current app: same six
/// palettes, same accent/background/surface roles, same default (royal gold).
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

@immutable
class Brand extends ThemeExtension<Brand> {
  const Brand({
    required this.id,
    required this.accent,
    required this.background,
    required this.surface,
    this.surfaceOpacity = 0.78,
  });

  /// Stable identifier used for persistence and for the localized label.
  final String id;
  final Color accent;
  final Color background;
  final Color surface;
  final double surfaceOpacity;

  /// Card fill derived from the preset, at the user's chosen opacity.
  Color get panel => Color.alphaBlend(surface.withValues(alpha: surfaceOpacity), background);

  /// A slightly raised surface for nested blocks (table headers, chips).
  Color get panelRaised => Color.alphaBlend(Colors.white.withValues(alpha: 0.04), panel);

  Color get hairline => accent.withValues(alpha: 0.16);

  Color get accentSoft => accent.withValues(alpha: 0.12);

  Color get onAccent => const Color(0xFF11100C);

  static const List<Brand> presets = [
    Brand(id: 'gold', accent: Color(0xFFE8BD70), background: Color(0xFF090807), surface: Color(0xFF1D1912)),
    Brand(id: 'violet', accent: Color(0xFFB78CFF), background: Color(0xFF0B0714), surface: Color(0xFF1C1329)),
    Brand(id: 'crimson', accent: Color(0xFFFF657A), background: Color(0xFF12070B), surface: Color(0xFF241018)),
    Brand(id: 'green', accent: Color(0xFF62D6A4), background: Color(0xFF06110E), surface: Color(0xFF11231C)),
    Brand(id: 'ice', accent: Color(0xFF78CFFF), background: Color(0xFF06101A), surface: Color(0xFF112333)),
    Brand(id: 'rose', accent: Color(0xFFFF91C8), background: Color(0xFF140914), surface: Color(0xFF281528)),
  ];

  static Brand byId(String? id) => presets.firstWhere(
    (b) => b.id == id,
    orElse: () => presets.first,
  );

  @override
  Brand copyWith({String? id, Color? accent, Color? background, Color? surface, double? surfaceOpacity}) => Brand(
    id: id ?? this.id,
    accent: accent ?? this.accent,
    background: background ?? this.background,
    surface: surface ?? this.surface,
    surfaceOpacity: surfaceOpacity ?? this.surfaceOpacity,
  );

  @override
  Brand lerp(ThemeExtension<Brand>? other, double t) {
    if (other is! Brand) return this;
    return Brand(
      id: t < 0.5 ? id : other.id,
      accent: Color.lerp(accent, other.accent, t)!,
      background: Color.lerp(background, other.background, t)!,
      surface: Color.lerp(surface, other.surface, t)!,
      surfaceOpacity: surfaceOpacity + (other.surfaceOpacity - surfaceOpacity) * t,
    );
  }
}
