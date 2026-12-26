/// The application shell: window chrome, navigation, language and brand, and
/// the page area. Screens receive data and callbacks; they never talk to the
/// API themselves.
library;

// ignore: deprecated_member_use
import 'dart:async';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../ui/brand.dart';
import '../ui/components.dart';
import '../ui/theme.dart';
import '../ui/backdrop.dart';
import '../ui/tokens.dart';
import 'sections.dart';
import 'app_services.dart';
import 'update_coordinator.dart';

class AdminApp extends StatefulWidget {
  const AdminApp({
    super.key,
    required this.repository,
    this.initialLanguage = 'ar',
    this.initialBrandId = 'gold',
    this.showBackdrop = true,
    this.onLanguageChanged,
    this.onBrandChanged,
    this.version = '',
    this.onCheckUpdates,
    this.onSignOut,
    this.updates,
    this.services,
  });

  final AdminRepository repository;
  final String initialLanguage;
  final String initialBrandId;
  final bool showBackdrop;
  final ValueChanged<String>? onLanguageChanged;
  final ValueChanged<String>? onBrandChanged;
  final String version;
  final VoidCallback? onCheckUpdates;
  final VoidCallback? onSignOut;
  final UpdateController? updates;
  final AppServices? services;

  @override
  State<AdminApp> createState() => _AdminAppState();
}

class _AdminAppState extends State<AdminApp> {
  late String _language = widget.initialLanguage;
  late String _brandId = widget.initialBrandId;

  void _setLanguage(String value) {
    setState(() => _language = value);
    widget.onLanguageChanged?.call(value);
  }

  void _setBrand(String value) {
    setState(() => _brandId = value);
    widget.onBrandChanged?.call(value);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = L10n(_language);
    // Transparency is user-controlled, so the theme rebuilds when it changes.
    final opacity = widget.services?.surfaceOpacity;
    if (opacity != null) {
      return ValueListenableBuilder<double>(
        valueListenable: opacity,
        builder: (context, _, __) => _buildApp(l10n),
      );
    }
    return _buildApp(l10n);
  }

  Widget _buildApp(L10n l10n) {
    final brand = Brand.byId(_brandId);
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'BAYNZO ADMIN',
      theme: buildAdminTheme(brand),
      builder: (context, child) => Directionality(
        textDirection: l10n.direction,
        child: L10nScope(l10n: l10n, child: child ?? const SizedBox.shrink()),
      ),
      home: AdminShell(
        repository: widget.repository,
        language: _language,
        onLanguageChanged: _setLanguage,
        brandId: _brandId,
        onBrandChanged: _setBrand,
        showBackdrop: widget.showBackdrop,
        version: widget.version,
        onCheckUpdates: widget.onCheckUpdates,
        onSignOut: widget.onSignOut,
        updates: widget.updates,
        services: widget.services,
      ),
    );
  }
}

class AdminShell extends StatefulWidget {
  const AdminShell({
    super.key,
    required this.repository,
    required this.language,
    required this.onLanguageChanged,
    required this.brandId,
    required this.onBrandChanged,
    required this.showBackdrop,
    required this.version,
    this.onCheckUpdates,
    this.onSignOut,
    this.updates,
    this.services,
  });

  final AdminRepository repository;
  final String language;
  final ValueChanged<String> onLanguageChanged;
  final String brandId;
  final ValueChanged<String> onBrandChanged;
  final bool showBackdrop;
  final String version;
  final VoidCallback? onCheckUpdates;
  final VoidCallback? onSignOut;
  final UpdateController? updates;
  final AppServices? services;

  @override
  State<AdminShell> createState() => _AdminShellState();
}

class _AdminShellState extends State<AdminShell> {
  AdminSection _section = AdminSection.overview;
  AdminSnapshot? _snapshot;
  String? _error;
  bool _loading = true;
  Timer? _activityPoll;
  final Set<String> _seenNotifications = {};
  bool _notificationsPrimed = false;

  @override
  void initState() {
    super.initState();
    _load();
    // Platform activity is pushed at us, not pulled by the admin: a light poll
    // keeps the toast honest without hammering the API.
    _activityPoll = Timer.periodic(const Duration(seconds: 30), (_) => _pollActivity());
  }

  @override
  void dispose() {
    _activityPoll?.cancel();
    super.dispose();
  }

  Future<void> _pollActivity() async {
    try {
      final result = await widget.repository.get(AdminEndpoints.notifications);
      final items = (result['notifications'] as List? ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
      if (!_notificationsPrimed) {
        _seenNotifications.addAll(items.map((e) => e['id'].toString()));
        _notificationsPrimed = true;
        return;
      }
      final fresh = items.where((e) => !_seenNotifications.contains(e['id'].toString())).toList();
      if (fresh.isEmpty) return;
      _seenNotifications.addAll(fresh.map((e) => e['id'].toString()));
      if (!mounted) return;
      widget.services?.audio.notification();
      final l10n = L10nScope.of(context);
      final first = fresh.first;
      final subtitle = [first['store_name'], first['detail']].where((e) => (e?.toString().isNotEmpty ?? false)).join(' · ');
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(first['title']?.toString() ?? l10n.t('alerts.new'), style: Type.bodyStrong),
              if (subtitle.isNotEmpty) Text(subtitle, style: Type.caption),
            ],
          ),
          action: SnackBarAction(
            label: l10n.t('action.viewAll'),
            onPressed: () => setState(() => _section = AdminSection.notifications),
          ),
        ),
      );
    } catch (_) {
      // Activity polling is best-effort; the manual refresh stays authoritative.
    }
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final snapshot = await widget.repository.load();
      if (!mounted) return;
      setState(() {
        _snapshot = snapshot;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString().replaceFirst('Exception: ', '');
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = L10nScope.of(context);
    final brand = Theme.of(context).extension<Brand>()!;
    final backdrop = widget.services?.backdrop;
    final body = SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) {
            final compact = constraints.maxWidth < Breakpoints.compact;
            final content = _content(l10n);
            return Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (!compact)
                  AdminSidebar(
                    section: _section,
                    l10n: l10n,
                    version: widget.version,
                    onSelect: (value) => setState(() => _section = value),
                  ),
                Expanded(
                  child: Column(
                    children: [
                      _TopBar(
                        l10n: l10n,
                        section: _section,
                        wide: !compact,
                        updates: widget.updates,
                        onLanguageToggle: () => widget.onLanguageChanged(l10n.isArabic ? 'en' : 'ar'),
                        onRefresh: _load,
                        loading: _loading,
                      ),
                      Expanded(child: content),
                    ],
                  ),
                ),
              ],
            );
          },
        ),
      );
    final nav = MediaQuery.of(context).size.width < Breakpoints.compact
        ? _CompactNav(
            section: _section,
            l10n: l10n,
            onSelect: (value) => setState(() => _section = value),
          )
        : null;
    if (backdrop == null || !widget.showBackdrop) {
      return Scaffold(backgroundColor: brand.background, body: body, bottomNavigationBar: nav);
    }
    return Scaffold(
      backgroundColor: brand.background,
      body: Stack(
        fit: StackFit.expand,
        children: [
          // The app's own atmosphere sits behind the interface and never
          // receives taps.
          ListenableBuilder(
            listenable: backdrop,
            builder: (context, _) => BackdropLayer(settings: backdrop.settings),
          ),
          body,
        ],
      ),
      bottomNavigationBar: nav,
    );
  }

  Widget _content(L10n l10n) {
    if (_loading && _snapshot == null) return LoadingState(label: l10n.t('common.loading'));
    if (_error != null) {
      return ErrorState(
        message: '${l10n.t('common.error')}\n$_error',
        onRetry: _load,
        retryLabel: l10n.t('action.retry'),
      );
    }
    final snapshot = _snapshot!;
    return SectionBody(
      repository: widget.repository,
      onOpenSection: (value) => setState(() => _section = value),
      section: _section,
      snapshot: snapshot,
      l10n: l10n,
      onRefresh: _load,
      onLanguageChanged: widget.onLanguageChanged,
      brandId: widget.brandId,
      onBrandChanged: widget.onBrandChanged,
      version: widget.version,
      onCheckUpdates: widget.onCheckUpdates,
      onSignOut: widget.onSignOut,
      services: widget.services,
    );
  }
}

class _TopBar extends StatelessWidget {
  const _TopBar({
    required this.l10n,
    required this.section,
    required this.wide,
    required this.updates,
    required this.onLanguageToggle,
    required this.onRefresh,
    required this.loading,
  });

  final L10n l10n;
  final AdminSection section;
  final bool wide;
  final UpdateController? updates;
  final VoidCallback onLanguageToggle;
  final Future<void> Function() onRefresh;
  final bool loading;

  @override
  Widget build(BuildContext context) {
    final brand = Theme.of(context).extension<Brand>()!;
    return Container(
      height: 60,
      padding: const EdgeInsets.symmetric(horizontal: Space.lg),
      decoration: BoxDecoration(
        color: brand.background,
        border: Border(bottom: BorderSide(color: brand.hairline)),
      ),
      child: Row(
        children: [
          Container(
            width: 32,
            height: 32,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: brand.panel,
              border: Border.all(color: brand.accent.withValues(alpha: 0.6)),
            ),
            alignment: Alignment.center,
            child: Icon(section.icon, size: Sizes.iconSm, color: brand.accent),
          ),
          const SizedBox(width: Space.sm),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(
                  wide ? l10n.t(section.labelKey) : l10n.t('app.name'),
                  style: Type.bodyStrong.copyWith(letterSpacing: 0.4),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                Text(
                  l10n.t('app.tagline'),
                  style: Type.caption.copyWith(color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.55)),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
          if (updates != null)
            ListenableBuilder(
              listenable: updates!,
              builder: (context, _) => updates!.hasUpdate
                  ? IconButton(
                      tooltip: l10n.t('updates.available'),
                      onPressed: () => runUpdateFlow(context, updates!, l10n),
                      icon: const Icon(Icons.system_update_alt, color: StatusColors.positive),
                    )
                  : const SizedBox.shrink(),
            ),
          IconButton(
            tooltip: l10n.t('action.language'),
            onPressed: onLanguageToggle,
            icon: Text(l10n.isArabic ? 'EN' : 'ع', style: Type.bodyStrong.copyWith(color: brand.accent)),
          ),
          IconButton(
            tooltip: l10n.t('action.refresh'),
            onPressed: loading ? null : () => onRefresh(),
            icon: loading
                ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.refresh),
          ),
        ],
      ),
    );
  }
}

/// Compact navigation: the five most used sections stay on the bar and the rest
/// live behind one sheet, so labels never wrap or overlap in a narrow window.
class _CompactNav extends StatelessWidget {
  const _CompactNav({required this.section, required this.l10n, required this.onSelect});

  final AdminSection section;
  final L10n l10n;
  final ValueChanged<AdminSection> onSelect;

  static const _primary = [
    AdminSection.overview,
    AdminSection.chats,
    AdminSection.requests,
    AdminSection.notifications,
    AdminSection.finance,
  ];

  @override
  Widget build(BuildContext context) {
    final brand = Theme.of(context).extension<Brand>()!;
    final onPrimary = _primary.contains(section);
    return NavigationBar(
      selectedIndex: onPrimary ? _primary.indexOf(section) : _primary.length,
      onDestinationSelected: (index) async {
        if (index < _primary.length) {
          onSelect(_primary[index]);
          return;
        }
        // The sheet holds ten destinations. A default sheet is capped at 9/16 of
        // the window and a plain Column clips what does not fit, which hid the
        // last one - الإعدادات - on a phone, so settings had no route from the
        // nav at all. It is scroll-controlled now and the list scrolls inside a
        // bounded height, so every destination is reachable at any window size.
        final picked = await showModalBottomSheet<AdminSection>(
          context: context,
          backgroundColor: brand.panel,
          isScrollControlled: true,
          shape: const RoundedRectangleBorder(borderRadius: Radii.dialogR),
          builder: (context) => SafeArea(
            child: ConstrainedBox(
              constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.8),
              child: ListView(
                shrinkWrap: true,
                children: [
                  for (final item in AdminSection.values.where((s) => !_primary.contains(s)))
                    ListTile(
                      leading: Icon(item.icon, color: brand.accent),
                      title: Text(l10n.t(item.labelKey), style: Type.body),
                      onTap: () => Navigator.of(context).pop(item),
                    ),
                ],
              ),
            ),
          ),
        );
        if (picked != null) onSelect(picked);
      },
      destinations: [
        for (final item in _primary)
          NavigationDestination(icon: Icon(item.icon), label: l10n.t(item.labelKey)),
        NavigationDestination(icon: const Icon(Icons.more_horiz), label: l10n.t('nav.more')),
      ],
    );
  }
}

/// Navigation. Grouped into named sections so eleven destinations stay
/// readable, and ordered by how often they are used.
class AdminSidebar extends StatelessWidget {
  const AdminSidebar({
    super.key,
    required this.section,
    required this.l10n,
    required this.onSelect,
    required this.version,
  });

  final AdminSection section;
  final L10n l10n;
  final ValueChanged<AdminSection> onSelect;
  final String version;

  @override
  Widget build(BuildContext context) {
    final brand = Theme.of(context).extension<Brand>()!;
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.55);
    return Container(
      width: 232,
      decoration: BoxDecoration(
        color: brand.panel,
        border: BorderDirectional(end: BorderSide(color: brand.hairline)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.all(Space.lg),
            child: Row(
              children: [
                Container(
                  width: 34,
                  height: 34,
                  decoration: BoxDecoration(
                    borderRadius: Radii.controlR,
                    color: brand.accentSoft,
                    border: Border.all(color: brand.accent.withValues(alpha: 0.5)),
                  ),
                  alignment: Alignment.center,
                  child: Icon(Icons.shield_moon, size: Sizes.iconSm, color: brand.accent),
                ),
                const SizedBox(width: Space.sm),
                Expanded(
                  child: Text(
                    l10n.t('app.name'),
                    style: Type.bodyStrong.copyWith(letterSpacing: 0.6),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.symmetric(horizontal: Space.sm, vertical: Space.sm),
              children: [
                for (final group in AdminSectionGroup.values) ...[
                  Padding(
                    padding: const EdgeInsets.fromLTRB(Space.md, Space.md, Space.md, Space.xs),
                    child: Text(l10n.t(group.labelKey), style: Type.caption.copyWith(color: muted)),
                  ),
                  for (final item in AdminSection.values.where((s) => s.group == group))
                    _SidebarItem(
                      section: item,
                      selected: item == section,
                      l10n: l10n,
                      onTap: () => onSelect(item),
                    ),
                ],
              ],
            ),
          ),
          if (version.isNotEmpty)
            Padding(
              padding: const EdgeInsets.all(Space.md),
              child: Text('v$version', style: Type.caption.copyWith(color: muted)),
            ),
        ],
      ),
    );
  }
}

class _SidebarItem extends StatelessWidget {
  const _SidebarItem({required this.section, required this.selected, required this.l10n, required this.onTap});

  final AdminSection section;
  final bool selected;
  final L10n l10n;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final brand = Theme.of(context).extension<Brand>()!;
    final color = selected ? brand.accent : Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.72);
    return Padding(
      padding: const EdgeInsets.only(bottom: 2),
      child: Material(
        color: selected ? brand.accentSoft : Colors.transparent,
        borderRadius: Radii.controlR,
        child: InkWell(
          borderRadius: Radii.controlR,
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: Space.sm),
            child: Row(
              children: [
                Icon(section.icon, size: Sizes.iconMd, color: color),
                const SizedBox(width: Space.sm),
                Expanded(
                  child: Text(
                    l10n.t(section.labelKey),
                    style: Type.body.copyWith(color: color, fontWeight: selected ? FontWeight.w700 : FontWeight.w500),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
