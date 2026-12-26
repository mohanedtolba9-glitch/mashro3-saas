/// Website: the seasonal campaign that dresses the public landing page.
///
/// The admin chooses a season, previews it exactly as a visitor sees it (mobile
/// or desktop, Arabic or English), schedules it, and attaches an offer. The
/// artwork and palette live on the public site; this screen only reads the
/// catalog (`seasonal_theme_catalog`, served by the settings endpoint alongside
/// the settings themselves) and writes the seven seasonal keys the server owns.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';

import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../seasonal_schedule.dart';
import '../ui/brand.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

/// Mirrors `src/seasonal-themes.json`. Only used when the settings endpoint does
/// not return the catalog, so the picker still works against an older server.
const List<List<String>> _fallbackCatalog = [
  ['none', 'الهوية الأساسية', 'Original black and gold'],
  ['ramadan', 'رمضان', 'Ramadan'],
  ['eid_fitr', 'عيد الفطر', 'Eid al-Fitr'],
  ['eid_adha', 'عيد الأضحى', 'Eid al-Adha'],
  ['mawlid', 'المولد النبوي', 'Mawlid'],
  ['christmas', 'الكريسماس', 'Christmas'],
  ['new_year', 'رأس السنة', 'New Year'],
  ['mothers_day', 'عيد الأم', 'Mother’s Day'],
  ['sham_el_nessim', 'شم النسيم', 'Sham el-Nessim'],
  ['national_holidays', 'المناسبات الوطنية المصرية', 'Egyptian national occasions'],
  ['summer', 'الصيف', 'Summer'],
  ['back_to_school', 'العودة للمدارس', 'Back to school'],
  ['black_friday', 'الجمعة السوداء', 'Black Friday'],
  ['valentines', 'عيد الحب', 'Valentine’s Day'],
];

class WebsiteScreen extends StatefulWidget {
  const WebsiteScreen({
    super.key,
    required this.snapshot,
    required this.l10n,
    required this.onRefresh,
    required this.repository,
  });

  final AdminSnapshot snapshot;
  final L10n l10n;
  final Future<void> Function() onRefresh;
  final AdminRepository repository;

  @override
  State<WebsiteScreen> createState() => _WebsiteScreenState();
}

class _WebsiteScreenState extends State<WebsiteScreen> {
  late bool _enabled;
  late bool _offerEnabled;
  late String _theme;
  late bool _scheduleMode;
  late bool _previewMobile;
  late bool _previewEnglish;

  final _startController = TextEditingController();
  final _endController = TextEditingController();
  final _offerTitleController = TextEditingController();
  final _offerTextController = TextEditingController();

  String? _error;
  bool _busy = false;
  bool _saved = false;

  Map<String, dynamic> get _settings => widget.snapshot.settings;

  String _str(String key, [String fallback = '']) =>
      (_settings[key] ?? fallback).toString();

  bool _flag(String key, {bool fallback = false}) {
    final raw = _settings[key];
    if (raw == null) return fallback;
    final value = raw.toString().trim().toLowerCase();
    return value == '1' || value == 'true';
  }

  @override
  void initState() {
    super.initState();
    _enabled = _flag('seasonal_theme_enabled');
    _offerEnabled = _flag('seasonal_offer_enabled');
    _theme = _str('seasonal_theme', 'none').isEmpty ? 'none' : _str('seasonal_theme', 'none');
    _startController.text = _str('seasonal_theme_starts_at');
    _endController.text = _str('seasonal_theme_ends_at');
    _offerTitleController.text = _str('seasonal_offer_title');
    _offerTextController.text = _str('seasonal_offer_text');
    _scheduleMode = _startController.text.trim().isNotEmpty;
    _previewEnglish = !widget.l10n.isArabic;
    _previewMobile = false;
  }

  @override
  void dispose() {
    _startController.dispose();
    _endController.dispose();
    _offerTitleController.dispose();
    _offerTextController.dispose();
    super.dispose();
  }

  /// `[id, arabic, english]` for every theme the server knows about.
  List<List<String>> get _catalog {
    final raw = widget.snapshot.seasonalCatalog['themes'];
    if (raw is List && raw.isNotEmpty) {
      return raw
          .whereType<Map>()
          .map(
            (theme) => [
              (theme['id'] ?? '').toString(),
              (theme['name_ar'] ?? theme['id'] ?? '').toString(),
              (theme['name_en'] ?? theme['id'] ?? '').toString(),
            ],
          )
          .where((row) => row.first.isNotEmpty)
          .toList();
    }
    return _fallbackCatalog;
  }

  String _themeName(String id) {
    for (final row in _catalog) {
      if (row.first == id) return widget.l10n.isArabic ? row[1] : row[2];
    }
    return id;
  }

  Future<void> _save() async {
    final l10n = widget.l10n;
    String start = '';
    String end = '';
    try {
      if (_scheduleMode && _startController.text.trim().isNotEmpty) {
        start = normalizeSeasonalScheduleValue(_startController.text);
      }
      if (_endController.text.trim().isNotEmpty) {
        end = normalizeSeasonalScheduleValue(_endController.text);
      }
    } on FormatException {
      setState(() => _error = l10n.t('website.errDate'));
      return;
    }
    if (end.isNotEmpty && start.isEmpty) {
      setState(() => _error = l10n.t('website.errEndWithoutStart'));
      return;
    }
    if (start.isNotEmpty && end.isNotEmpty) {
      final startAt = DateTime.tryParse(start);
      final endAt = DateTime.tryParse(end);
      if (startAt != null && endAt != null && !endAt.isAfter(startAt)) {
        setState(() => _error = l10n.t('website.errEndBeforeStart'));
        return;
      }
    }
    final currentStart = _str('seasonal_theme_starts_at').trim();
    final startAt = DateTime.tryParse(start);
    if (startAt != null &&
        startAt.isBefore(DateTime.now().toUtc()) &&
        start != normalizeOrEmpty(currentStart)) {
      setState(() => _error = l10n.t('website.errPastStart'));
      return;
    }

    setState(() {
      _busy = true;
      _error = null;
      _saved = false;
    });
    try {
      await widget.repository.patch(
        AdminEndpoints.settings,
        body: {
          'seasonal_theme_enabled': _enabled ? '1' : '0',
          'seasonal_theme': _theme,
          'seasonal_theme_starts_at': start,
          'seasonal_theme_ends_at': end,
          'seasonal_offer_enabled': _offerEnabled ? '1' : '0',
          'seasonal_offer_title': _offerTitleController.text.trim(),
          'seasonal_offer_text': _offerTextController.text.trim(),
        },
      );
      await widget.onRefresh();
      if (!mounted) return;
      setState(() {
        _saved = true;
        _busy = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _busy = false;
      });
    }
  }

  /// Normalizes a stored value for comparison, tolerating an empty or odd value.
  String normalizeOrEmpty(String value) {
    if (value.isEmpty) return '';
    try {
      return normalizeSeasonalScheduleValue(value);
    } catch (_) {
      return value;
    }
  }

  Future<void> _stopSeason() async {
    final l10n = widget.l10n;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(l10n.t('website.stopTitle')),
        content: Text(l10n.t('website.stopBody')),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text(l10n.t('common.cancel')),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: Text(l10n.t('website.stopConfirm')),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    setState(() => _busy = true);
    try {
      await widget.repository.patch(
        AdminEndpoints.settings,
        body: {
          'seasonal_theme_enabled': '0',
          'seasonal_theme': 'none',
          'seasonal_theme_starts_at': '',
          'seasonal_theme_ends_at': '',
        },
      );
      await widget.onRefresh();
      if (!mounted) return;
      setState(() {
        _enabled = false;
        _theme = 'none';
        _scheduleMode = false;
        _startController.clear();
        _endController.clear();
        _busy = false;
        _saved = true;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _busy = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    return PageScaffold(
      title: l10n.t('website.title'),
      subtitle: l10n.t('website.subtitle'),
      onRefresh: widget.onRefresh,
      actions: [
        SecondaryButton(
          label: l10n.t('website.previewReset'),
          icon: Icons.restart_alt,
          onPressed: _busy
              ? null
              : () => setState(() {
                  _previewMobile = false;
                  _previewEnglish = !l10n.isArabic;
                }),
        ),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: Space.md),
              child: _Banner(message: _error!, tone: StatusColors.danger),
            ),
          if (_saved && _error == null)
            Padding(
              padding: const EdgeInsets.only(bottom: Space.md),
              child: _Banner(message: l10n.t('website.saved'), tone: StatusColors.positive),
            ),
          _masterCard(),
          const SizedBox(height: Space.md),
          _themeCard(),
          const SizedBox(height: Space.md),
          _previewCard(),
          const SizedBox(height: Space.md),
          _scheduleCard(),
          const SizedBox(height: Space.md),
          _offerCard(),
          const SizedBox(height: Space.lg),
          Row(
            children: [
              PrimaryButton(
                label: _busy ? l10n.t('website.saving') : l10n.t('website.save'),
                icon: Icons.save_outlined,
                onPressed: _busy ? null : _save,
              ),
              const SizedBox(width: Space.md),
              // Destructive, deliberately separated from the save action.
              DangerButton(
                label: l10n.t('website.stop'),
                icon: Icons.power_settings_new,
                onPressed: _busy ? null : _stopSeason,
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _masterCard() {
    final l10n = widget.l10n;
    final brand = Theme.of(context).extension<Brand>()!;
    final status = !_enabled
        ? l10n.t('website.offNow')
        : _scheduleMode
            ? l10n.t('website.scheduled')
            : l10n.t('website.activeNow');
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(l10n.t('website.masterTitle'), style: Type.subtitle),
                    const SizedBox(height: Space.xs),
                    Text(
                      l10n.t('website.masterHint'),
                      style: Type.caption.copyWith(
                        color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.65),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: Space.md),
              Switch(value: _enabled, onChanged: _busy ? null : (value) => setState(() => _enabled = value)),
            ],
          ),
          const SizedBox(height: Space.md),
          Row(
            children: [
              StatusPill(
                label: status,
                tone: _enabled ? StatusColors.positive : StatusColors.neutral,
              ),
              const SizedBox(width: Space.sm),
              Text(
                _themeName(_theme),
                style: Type.bodyStrong.copyWith(color: brand.accent),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _themeCard() {
    final l10n = widget.l10n;
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SectionHeader(title: l10n.t('website.themeTitle'), description: l10n.t('website.themeHint')),
          const SizedBox(height: Space.md),
          Wrap(
            spacing: Space.sm,
            runSpacing: Space.sm,
            children: [
              for (final row in _catalog)
                ChoiceChip(
                  label: Text(widget.l10n.isArabic ? row[1] : row[2]),
                  selected: _theme == row.first,
                  onSelected: _busy ? null : (_) => setState(() => _theme = row.first),
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _previewCard() {
    final l10n = widget.l10n;
    final brand = Theme.of(context).extension<Brand>()!;
    final double width = _previewMobile ? 220 : 460;
    final double height = _previewMobile ? 340 : 250;
    final title = _previewEnglish ? 'Your online store' : 'متجرك الإلكتروني';
    final subtitle = _previewEnglish
        ? 'Showcase products and receive orders'
        : 'اعرض منتجاتك واستقبل طلباتك';
    final cta = _previewEnglish ? 'Start free' : 'ابدأ الآن';
    final store = _previewEnglish ? 'MY STORE' : 'متجري';
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SectionHeader(title: l10n.t('website.previewTitle'), description: l10n.t('website.previewHint')),
          const SizedBox(height: Space.md),
          Wrap(
            spacing: Space.sm,
            runSpacing: Space.sm,
            children: [
              ChoiceChip(
                label: Text(l10n.t('website.mobile')),
                selected: _previewMobile,
                onSelected: (_) => setState(() => _previewMobile = true),
              ),
              ChoiceChip(
                label: Text(l10n.t('website.desktop')),
                selected: !_previewMobile,
                onSelected: (_) => setState(() => _previewMobile = false),
              ),
              ChoiceChip(
                label: Text(l10n.t('website.arabic')),
                selected: !_previewEnglish,
                onSelected: (_) => setState(() => _previewEnglish = false),
              ),
              ChoiceChip(
                label: Text(l10n.t('website.english')),
                selected: _previewEnglish,
                onSelected: (_) => setState(() => _previewEnglish = true),
              ),
            ],
          ),
          const SizedBox(height: Space.md),
          Center(
            child: Directionality(
              textDirection: _previewEnglish ? TextDirection.ltr : TextDirection.rtl,
              child: Container(
                width: width,
                height: height,
                padding: const EdgeInsets.all(Space.lg),
                decoration: BoxDecoration(
                  color: brand.background,
                  borderRadius: BorderRadius.circular(Radii.media),
                  border: Border.all(color: brand.hairline),
                ),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(
                      children: [
                        Text(
                          'BAYNZO',
                          style: Type.label.copyWith(color: brand.accent, fontWeight: FontWeight.w900),
                        ),
                        const Spacer(),
                        Text(store, style: Type.caption),
                      ],
                    ),
                    _artwork(brand, _previewMobile ? 96 : 190, _previewMobile ? 120 : 96),
                    Column(
                      children: [
                        Text(
                          title,
                          textAlign: TextAlign.center,
                          style: Type.bodyStrong.copyWith(
                            fontSize: _previewMobile ? 14 : 18,
                            fontWeight: FontWeight.w900,
                          ),
                        ),
                        const SizedBox(height: Space.xs),
                        Text(
                          subtitle,
                          textAlign: TextAlign.center,
                          style: Type.caption.copyWith(
                            color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.7),
                          ),
                        ),
                      ],
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.sm),
                      decoration: BoxDecoration(color: brand.accent, borderRadius: Radii.controlR),
                      child: Text(
                        cta,
                        style: Type.label.copyWith(
                          color: brand.background,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _artwork(Brand brand, double width, double height) {
    if (_theme == 'none') {
      return SvgPicture.asset('assets/baynzo-mark.svg', width: width, height: height, fit: BoxFit.contain);
    }
    return SvgPicture.network(
      widget.repository.seasonalArtwork(_theme),
      width: width,
      height: height,
      fit: BoxFit.contain,
      placeholderBuilder: (context) => SizedBox(
        width: width,
        height: height,
        child: const Center(child: CircularProgressIndicator(strokeWidth: 2)),
      ),
    );
  }

  Widget _scheduleCard() {
    final l10n = widget.l10n;
    final startAt = parseSeasonalScheduleValue(_startController.text);
    final endAt = parseSeasonalScheduleValue(_endController.text);
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: SectionHeader(title: l10n.t('website.scheduleTitle'), description: l10n.t('website.scheduleHint')),
              ),
              Switch(value: _scheduleMode, onChanged: _busy ? null : (value) => setState(() => _scheduleMode = value)),
            ],
          ),
          if (_scheduleMode) ...[
            const SizedBox(height: Space.md),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: TextField(
                    controller: _startController,
                    enabled: !_busy,
                    decoration: InputDecoration(
                      labelText: l10n.t('website.start'),
                      hintText: '2027-01-07T00:00:00+02:00',
                    ),
                    onChanged: (_) => setState(() {}),
                  ),
                ),
                const SizedBox(width: Space.md),
                Expanded(
                  child: TextField(
                    controller: _endController,
                    enabled: !_busy,
                    decoration: InputDecoration(
                      labelText: l10n.t('website.end'),
                      hintText: '2027-01-20T00:00:00+02:00',
                    ),
                    onChanged: (_) => setState(() {}),
                  ),
                ),
              ],
            ),
            const SizedBox(height: Space.sm),
            Text(
              '${l10n.t('website.cairoTime')}: '
              '${formatSeasonalScheduleValue(startAt)} → ${formatSeasonalScheduleValue(endAt)}',
              style: Type.caption.copyWith(
                color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.7),
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _offerCard() {
    final l10n = widget.l10n;
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: SectionHeader(title: l10n.t('website.offerTitle'), description: l10n.t('website.offerHint')),
              ),
              Switch(
                value: _offerEnabled,
                onChanged: _busy ? null : (value) => setState(() => _offerEnabled = value),
              ),
            ],
          ),
          if (_offerEnabled) ...[
            const SizedBox(height: Space.md),
            TextField(
              controller: _offerTitleController,
              enabled: !_busy,
              maxLength: 100,
              // The built-in counter is drawn from MaterialLocalizations, which
              // has no Arabic here and printed "74 characters remaining" in the
              // middle of an Arabic page. This screen draws its own.
              decoration: InputDecoration(labelText: l10n.t('website.offerHeading'), counterText: ''),
            ),
            _CharacterCounter(controller: _offerTitleController, limit: 100, l10n: l10n),
            const SizedBox(height: Space.sm),
            TextField(
              controller: _offerTextController,
              enabled: !_busy,
              maxLength: 240,
              maxLines: 3,
              decoration: InputDecoration(labelText: l10n.t('website.offerBody'), counterText: ''),
            ),
            _CharacterCounter(controller: _offerTextController, limit: 240, l10n: l10n),
          ],
        ],
      ),
    );
  }
}

/// The count left under a length-limited field, in the app's own words.
class _CharacterCounter extends StatelessWidget {
  const _CharacterCounter({required this.controller, required this.limit, required this.l10n});

  final TextEditingController controller;
  final int limit;
  final L10n l10n;

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.55);
    return ValueListenableBuilder<TextEditingValue>(
      valueListenable: controller,
      builder: (context, value, _) {
        final remaining = (limit - value.text.length).clamp(0, limit);
        return Align(
          alignment: AlignmentDirectional.centerStart,
          child: Text(
            l10n.f('website.counter', [formatCount(l10n, remaining), formatCount(l10n, limit)]),
            style: Type.caption.copyWith(color: muted),
          ),
        );
      },
    );
  }
}

class _Banner extends StatelessWidget {
  const _Banner({required this.message, required this.tone});

  final String message;
  final Color tone;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
      decoration: BoxDecoration(
        color: tone.withValues(alpha: 0.12),
        borderRadius: Radii.controlR,
        border: Border.all(color: tone.withValues(alpha: 0.4)),
      ),
      child: Text(message, style: Type.bodyStrong.copyWith(color: tone)),
    );
  }
}
