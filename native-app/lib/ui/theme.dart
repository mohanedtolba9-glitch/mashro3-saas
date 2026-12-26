/// One theme, built from a [Brand] preset. Every Material component the app
/// uses is configured here so screens never restyle buttons, inputs, cards or
/// dialogs themselves.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import 'brand.dart';
import 'tokens.dart';

ThemeData buildAdminTheme(Brand brand) {
  final scheme = ColorScheme.fromSeed(seedColor: brand.accent, brightness: Brightness.dark).copyWith(
    primary: brand.accent,
    onPrimary: brand.onAccent,
    secondary: brand.accent,
    surface: brand.panel,
    onSurface: const Color(0xFFF2EFE9),
    surfaceContainerHighest: brand.panelRaised,
    error: StatusColors.danger,
    onError: Colors.black,
    outline: brand.hairline,
  );

  final base = ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    colorScheme: scheme,
    fontFamily: kFontFamily,
  );

  return base.copyWith(
    scaffoldBackgroundColor: brand.background,
    canvasColor: brand.background,
    dividerTheme: DividerThemeData(color: brand.hairline, thickness: 1, space: 1),
    splashFactory: InkSparkle.splashFactory,

    textTheme: base.textTheme.copyWith(
      displaySmall: Type.display,
      headlineSmall: Type.title,
      titleMedium: Type.subtitle,
      bodyMedium: Type.body,
      bodySmall: Type.caption,
      labelLarge: Type.bodyStrong,
      labelMedium: Type.label,
      labelSmall: Type.caption,
    ).apply(bodyColor: scheme.onSurface, displayColor: scheme.onSurface),

    appBarTheme: AppBarTheme(
      backgroundColor: brand.background,
      surfaceTintColor: Colors.transparent,
      foregroundColor: scheme.onSurface,
      elevation: 0,
      centerTitle: false,
      toolbarHeight: 60,
      titleTextStyle: Type.title.copyWith(color: scheme.onSurface),
      shape: Border(bottom: BorderSide(color: brand.hairline)),
    ),

    cardTheme: CardThemeData(
      color: brand.panel,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: Radii.cardR,
        side: BorderSide(color: brand.hairline),
      ),
    ),

    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(0, Sizes.controlHeight),
        padding: const EdgeInsets.symmetric(horizontal: Space.lg),
        shape: const RoundedRectangleBorder(borderRadius: Radii.controlR),
        textStyle: Type.bodyStrong,
        backgroundColor: brand.accent,
        foregroundColor: brand.onAccent,
        disabledBackgroundColor: brand.accent.withValues(alpha: 0.24),
        disabledForegroundColor: brand.onAccent.withValues(alpha: 0.5),
      ),
    ),

    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(0, Sizes.controlHeight),
        padding: const EdgeInsets.symmetric(horizontal: Space.lg),
        shape: const RoundedRectangleBorder(borderRadius: Radii.controlR),
        textStyle: Type.bodyStrong,
        foregroundColor: scheme.onSurface,
        side: BorderSide(color: brand.accent.withValues(alpha: 0.45)),
        disabledForegroundColor: scheme.onSurface.withValues(alpha: 0.38),
      ),
    ),

    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        minimumSize: const Size(0, Sizes.controlHeight),
        padding: const EdgeInsets.symmetric(horizontal: Space.md),
        shape: const RoundedRectangleBorder(borderRadius: Radii.controlR),
        textStyle: Type.bodyStrong,
        foregroundColor: brand.accent,
      ),
    ),

    iconButtonTheme: IconButtonThemeData(
      style: IconButton.styleFrom(
        minimumSize: const Size(36, 36),
        iconSize: Sizes.iconMd,
        foregroundColor: scheme.onSurface.withValues(alpha: 0.82),
        shape: const RoundedRectangleBorder(borderRadius: Radii.controlR),
      ),
    ),

    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: brand.panelRaised,
      isDense: true,
      contentPadding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: Space.md),
      hintStyle: Type.body.copyWith(color: scheme.onSurface.withValues(alpha: 0.45)),
      labelStyle: Type.body.copyWith(color: scheme.onSurface.withValues(alpha: 0.7)),
      border: OutlineInputBorder(
        borderRadius: Radii.controlR,
        borderSide: BorderSide(color: brand.hairline),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: Radii.controlR,
        borderSide: BorderSide(color: brand.hairline),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: Radii.controlR,
        borderSide: BorderSide(color: brand.accent, width: 1.4),
      ),
      errorBorder: OutlineInputBorder(
        borderRadius: Radii.controlR,
        borderSide: const BorderSide(color: StatusColors.danger),
      ),
      focusedErrorBorder: OutlineInputBorder(
        borderRadius: Radii.controlR,
        borderSide: const BorderSide(color: StatusColors.danger, width: 1.4),
      ),
    ),

    dialogTheme: DialogThemeData(
      backgroundColor: brand.panel,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: Radii.dialogR,
        side: BorderSide(color: brand.hairline),
      ),
      titleTextStyle: Type.title.copyWith(color: scheme.onSurface),
      contentTextStyle: Type.body.copyWith(color: scheme.onSurface.withValues(alpha: 0.86)),
    ),

    snackBarTheme: SnackBarThemeData(
      backgroundColor: brand.panelRaised,
      contentTextStyle: Type.body.copyWith(color: scheme.onSurface),
      behavior: SnackBarBehavior.floating,
      shape: const RoundedRectangleBorder(borderRadius: Radii.controlR),
    ),

    switchTheme: SwitchThemeData(
      thumbColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.selected) ? brand.onAccent : scheme.onSurface.withValues(alpha: 0.6),
      ),
      trackColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.selected)
            ? brand.accent
            : scheme.onSurface.withValues(alpha: 0.14),
      ),
    ),

    chipTheme: ChipThemeData(
      backgroundColor: brand.panelRaised,
      side: BorderSide(color: brand.hairline),
      labelStyle: Type.label,
      shape: const RoundedRectangleBorder(borderRadius: Radii.chipR),
      padding: const EdgeInsets.symmetric(horizontal: Space.sm, vertical: Space.xs),
    ),

    tooltipTheme: TooltipThemeData(
      decoration: BoxDecoration(
        color: brand.panelRaised,
        borderRadius: Radii.controlR,
        border: Border.all(color: brand.hairline),
      ),
      textStyle: Type.caption.copyWith(color: scheme.onSurface),
    ),

    progressIndicatorTheme: ProgressIndicatorThemeData(
      color: brand.accent,
      linearTrackColor: scheme.onSurface.withValues(alpha: 0.10),
    ),

    navigationRailTheme: NavigationRailThemeData(
      backgroundColor: brand.panel,
      indicatorColor: brand.accentSoft,
      indicatorShape: const RoundedRectangleBorder(borderRadius: Radii.controlR),
      selectedIconTheme: IconThemeData(color: brand.accent, size: Sizes.iconLg),
      unselectedIconTheme: IconThemeData(color: scheme.onSurface.withValues(alpha: 0.6), size: Sizes.iconLg),
      selectedLabelTextStyle: Type.label.copyWith(color: brand.accent),
      unselectedLabelTextStyle: Type.label.copyWith(color: scheme.onSurface.withValues(alpha: 0.6)),
      labelType: NavigationRailLabelType.all,
      useIndicator: true,
      minWidth: Sizes.railWidth,
    ),

    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: brand.panel,
      indicatorColor: brand.accentSoft,
      elevation: 0,
      height: 64,
      labelTextStyle: WidgetStatePropertyAll(Type.caption),
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(
          size: Sizes.iconLg,
          color: states.contains(WidgetState.selected)
              ? brand.accent
              : scheme.onSurface.withValues(alpha: 0.6),
        ),
      ),
    ),

    listTileTheme: ListTileThemeData(
      iconColor: brand.accent,
      textColor: scheme.onSurface,
      minVerticalPadding: Space.md,
      contentPadding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.xs),
    ),

    popupMenuTheme: PopupMenuThemeData(
      color: brand.panelRaised,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: Radii.controlR,
        side: BorderSide(color: brand.hairline),
      ),
      textStyle: Type.body,
    ),

    extensions: [brand],
  );
}
