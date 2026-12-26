/// Settings: appearance, language, platform switches, sounds, security, plans
/// and updates. Grouped so related controls sit together and nothing destructive
/// shares a row with a save action.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../ui/brand.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({
    super.key,
    required this.snapshot,
    required this.l10n,
    required this.onRefresh,
    required this.repository,
    required this.brandId,
    required this.onBrandChanged,
    required this.onLanguageChanged,
    this.version = '',
    this.onCheckUpdates,
    this.onSignOut,
  });

  final AdminSnapshot snapshot;
  final L10n l10n;
  final Future<void> Function() onRefresh;
  final AdminRepository repository;
  final String brandId;
  final ValueChanged<String> onBrandChanged;
  final ValueChanged<String> onLanguageChanged;
  final String version;
  final VoidCallback? onCheckUpdates;
  final VoidCallback? onSignOut;

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  String? _busyKey;

  Map<String, dynamic> get _settings => widget.snapshot.settings;

  bool _flag(String key) {
    final value = _settings[key];
    return value == 1 || value == true || value == '1' || value == 'true';
  }

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    return PageScaffold(
      title: l10n.t('settings.title'),
      subtitle: l10n.t('settings.subtitle'),
      onRefresh: widget.onRefresh,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _section(l10n.t('settings.appearance'), _appearance(context)),
          const SizedBox(height: Space.xl),
          _section(l10n.t('settings.language'), _language(l10n)),
          const SizedBox(height: Space.xl),
          _section(l10n.t('settings.platform'), _platform(l10n)),
          const SizedBox(height: Space.xl),
          _section(l10n.t('settings.plans'), _plans(l10n)),
          const SizedBox(height: Space.xl),
          _section(l10n.t('settings.security'), _security(l10n)),
          const SizedBox(height: Space.xl),
          _section(l10n.t('settings.about'), _about(l10n)),
        ],
      ),
    );
  }

  Widget _section(String title, Widget child) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [SectionHeader(title: title), child],
  );

  Widget _appearance(BuildContext context) {
    final brand = Theme.of(context).extension<Brand>()!;
    return AppCard(
      child: Wrap(
        spacing: Space.sm,
        runSpacing: Space.sm,
        children: [
          for (final preset in Brand.presets)
            InkWell(
              borderRadius: Radii.controlR,
              onTap: () => widget.onBrandChanged(preset.id),
              child: Container(
                width: 150,
                padding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: Space.sm),
                decoration: BoxDecoration(
                  color: preset.id == brand.id ? preset.accent.withValues(alpha: 0.16) : Colors.transparent,
                  borderRadius: Radii.controlR,
                  border: Border.all(
                    color: preset.id == brand.id ? preset.accent : brand.hairline,
                  ),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 16,
                      height: 16,
                      decoration: BoxDecoration(shape: BoxShape.circle, color: preset.accent),
                    ),
                    const SizedBox(width: Space.sm),
                    Expanded(
                      child: Text(
                        widget.l10n.t('brand.${preset.id}'),
                        style: Type.label.copyWith(
                          color: preset.id == brand.id ? preset.accent : null,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _language(L10n l10n) {
    final isArabic = l10n.isArabic;
    return AppCard(
      child: Row(
        children: [
          Expanded(
            child: Text(
              l10n.t('settings.languageHint'),
              style: Type.caption.copyWith(color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.62)),
            ),
          ),
          const SizedBox(width: Space.md),
          SegmentedButton<String>(
            segments: [
              ButtonSegment(value: 'ar', label: Text(l10n.t('settings.arabic'))),
              ButtonSegment(value: 'en', label: Text(l10n.t('settings.english'))),
            ],
            selected: {isArabic ? 'ar' : 'en'},
            onSelectionChanged: (value) => widget.onLanguageChanged(value.first),
          ),
        ],
      ),
    );
  }

  Widget _platform(L10n l10n) {
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          _switchRow(
            l10n.t('settings.chatAvailable'),
            l10n.t('settings.chatAvailableHint'),
            _settings['chat_availability'] != 'unavailable',
            (value) => _patch('chat_availability', value ? 'available' : 'unavailable'),
          ),
          const Divider(height: 1),
          _switchRow(
            l10n.t('settings.voiceCalls'),
            l10n.t('settings.voiceCallsHint'),
            _flag('voice_calls_enabled'),
            (value) => _patch('voice_calls_enabled', value ? '1' : '0'),
          ),
          const Divider(height: 1),
          _switchRow(
            l10n.t('settings.videoCalls'),
            l10n.t('settings.videoCallsHint'),
            _flag('video_calls_enabled'),
            (value) => _patch('video_calls_enabled', value ? '1' : '0'),
          ),
          const Divider(height: 1),
          _switchRow(
            l10n.t('settings.seasonal'),
            l10n.t('settings.seasonalHint'),
            _flag('seasonal_enabled'),
            (value) => _patch('seasonal_enabled', value ? '1' : '0'),
          ),
        ],
      ),
    );
  }

  Widget _switchRow(String title, String hint, bool value, ValueChanged<bool> onChanged) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.sm),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: Type.bodyStrong),
                Text(
                  hint,
                  style: Type.caption.copyWith(
                    color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.6),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: Space.md),
          Switch(value: value, onChanged: _busyKey != null ? null : onChanged),
        ],
      ),
    );
  }

  Widget _plans(L10n l10n) {
    final plans = widget.snapshot.plans;
    if (plans.isEmpty) {
      return AppCard(child: EmptyState(title: l10n.t('settings.noPlans'), icon: Icons.workspace_premium_outlined));
    }
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          for (var i = 0; i < plans.length; i++) ...[
            if (i > 0) const Divider(height: 1),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(child: Text(plans[i]['name']?.toString() ?? '', style: Type.subtitle)),
                      StatusPill(
                        label: plans[i]['kind'] == 'free'
                            ? l10n.t('settings.planFree')
                            : l10n.t('settings.planOneTime'),
                        tone: plans[i]['kind'] == 'free' ? StatusColors.neutral : StatusColors.positive,
                      ),
                      const SizedBox(width: Space.md),
                      Text(
                        plans[i]['kind'] == 'free'
                            ? l10n.t('settings.freePrice')
                            : formatMoney(l10n, num.tryParse('${plans[i]['one_time_price'] ?? 0}') ?? 0),
                        style: Type.bodyStrong,
                      ),
                    ],
                  ),
                  const SizedBox(height: Space.sm),
                  Wrap(
                    spacing: Space.sm,
                    runSpacing: Space.sm,
                    children: [
                      for (final feature in (plans[i]['features'] as List? ?? const []))
                        StatusPill(label: feature.toString(), tone: StatusColors.neutral),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _security(L10n l10n) {
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          for (final device in widget.snapshot.devices)
            ListTile(
              leading: Icon(
                device['platform'] == 'ios' ? Icons.phone_iphone : Icons.computer,
                color: Theme.of(context).extension<Brand>()!.accent,
              ),
              title: Text(device['device_name']?.toString() ?? '', style: Type.bodyStrong),
              subtitle: MetaRow(parts: [
                device['platform']?.toString(),
                formatDateTime(l10n, device['last_seen_at']?.toString()),
              ]),
            ),
          const Divider(height: 1),
          Padding(
            padding: const EdgeInsets.all(Space.md),
            child: Align(
              alignment: AlignmentDirectional.centerStart,
              child: DangerButton(
                label: l10n.t('action.signOut'),
                icon: Icons.logout,
                onPressed: widget.onSignOut,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _about(L10n l10n) {
    return AppCard(
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(l10n.t('settings.version'), style: Type.bodyStrong),
                Text(widget.version, style: Type.mono),
              ],
            ),
          ),
          SecondaryButton(
            label: l10n.t('action.checkUpdates'),
            icon: Icons.system_update_alt,
            onPressed: widget.onCheckUpdates,
          ),
        ],
      ),
    );
  }

  Future<void> _patch(String key, dynamic value) async {
    setState(() => _busyKey = key);
    try {
      await widget.repository.patch(AdminEndpoints.settings, body: {key: value});
      await widget.onRefresh();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${widget.l10n.t('common.error')}: ${error.toString().replaceFirst('Exception: ', '')}')),
      );
    } finally {
      if (mounted) setState(() => _busyKey = null);
    }
  }
}
