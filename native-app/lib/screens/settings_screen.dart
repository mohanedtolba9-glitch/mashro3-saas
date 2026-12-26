/// Settings: appearance, language, platform switches, sounds, security, plans
/// and updates. Grouped so related controls sit together and nothing destructive
/// shares a row with a save action.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../app/app_services.dart';
import 'package:url_launcher/url_launcher.dart';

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
    this.services,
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
  final AppServices? services;

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  String? _busyKey;
  final _messageController = TextEditingController();
  final _whatsappController = TextEditingController();
  final _freeTierController = TextEditingController();

  @override
  void dispose() {
    _messageController.dispose();
    _whatsappController.dispose();
    _freeTierController.dispose();
    super.dispose();
  }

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
          _section(l10n.t('settings.service'), _service(l10n)),
          const SizedBox(height: Space.xl),
          _section(l10n.t('settings.links'), _links(l10n)),
          const SizedBox(height: Space.xl),
          _section(l10n.t('settings.telegram'), _telegram(l10n)),
          const SizedBox(height: Space.xl),
          _section(l10n.t('settings.plans'), _plans(l10n)),
          const SizedBox(height: Space.xl),
          _section(l10n.t('settings.freeTier'), _freeTier(l10n)),
          const SizedBox(height: Space.xl),
          _section(l10n.t('settings.sounds'), _sounds(l10n)),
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
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AppCard(
          child: Wrap(
        spacing: Space.sm,
        runSpacing: Space.sm,
        children: [
          for (final preset in Brand.presets)
            InkWell(
              borderRadius: Radii.controlR,
              onTap: () => widget.onBrandChanged(preset.id),
              child: Container(
                width: 168,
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
        ),
        if (widget.services != null) ...[
          const SizedBox(height: Space.md),
          AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(widget.l10n.t('settings.opacity'), style: Type.bodyStrong),
                Text(
                  widget.l10n.t('settings.opacityHint'),
                  style: Type.caption.copyWith(
                    color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.6),
                  ),
                ),
                ValueListenableBuilder<double>(
                  valueListenable: widget.services!.surfaceOpacity,
                  builder: (context, value, _) => Row(
                    children: [
                      Expanded(
                        child: Slider(
                          value: value,
                          min: 0.4,
                          max: 1,
                          divisions: 12,
                          onChanged: (next) {
                            widget.services!.surfaceOpacity.value = next;
                            widget.services!.store.writeSurfaceOpacity(next);
                          },
                        ),
                      ),
                      SizedBox(width: 48, child: Text('${(value * 100).round()}%', style: Type.mono)),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ],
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
            _flag('seasonal_theme_enabled'),
            (value) => _patch('seasonal_theme_enabled', value ? '1' : '0'),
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

  /// The free plan's seat cap: how many stores may sit on it at once. The number
  /// the owner saves here is the one the signup gate reads, so this card is the
  /// control for whether the free tier is open and how wide. The used count is the
  /// same counter the overview card and the gate use, so the two can never disagree.
  Widget _freeTier(L10n l10n) {
    final stats = widget.snapshot.adminStats;
    final used = num.tryParse('${stats['free_tier_used'] ?? 0}') ?? 0;
    final cap = num.tryParse('${_settings['free_tier_cap'] ?? stats['free_tier_cap'] ?? 20}') ?? 20;
    final remaining = cap - used < 0 ? 0 : cap - used;
    if (_freeTierController.text.isEmpty) _freeTierController.text = formatCount(l10n, cap);
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.62);
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(l10n.t('settings.freeTierHint'), style: Type.caption.copyWith(color: muted)),
          const SizedBox(height: Space.md),
          Row(
            children: [
              Expanded(
                child: TextFormField(
                  controller: _freeTierController,
                  keyboardType: TextInputType.number,
                  decoration: InputDecoration(labelText: l10n.t('settings.freeTierCap')),
                ),
              ),
              const SizedBox(width: Space.md),
              SecondaryButton(
                label: l10n.t('action.save'),
                onPressed: _busyKey != null ? null : _saveFreeTier,
              ),
            ],
          ),
          const SizedBox(height: Space.md),
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(l10n.t('settings.freeTierUsed'), style: Type.caption.copyWith(color: muted)),
                    Text(formatCount(l10n, used), style: Type.bodyStrong),
                  ],
                ),
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(l10n.t('settings.freeTierRemaining'), style: Type.caption.copyWith(color: muted)),
                    Text(formatCount(l10n, remaining), style: Type.bodyStrong),
                  ],
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Future<void> _saveFreeTier() async {
    final l10n = widget.l10n;
    final raw = _freeTierController.text.replaceAll(RegExp(r'[^0-9]'), '').trim();
    final value = int.tryParse(raw);
    if (value == null || value < 0 || value > 1000) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(l10n.t('settings.freeTierInvalid'))));
      return;
    }
    await _patch('free_tier_cap', '$value');
    if (!mounted) return;
    setState(() => _freeTierController.text = formatCount(l10n, value));
  }

  Widget _service(L10n l10n) {
    final status = _settings['service_status']?.toString() ?? 'operational';
    final message = _settings['service_message']?.toString() ?? '';
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          DropdownButtonFormField<String>(
            initialValue: status,
            decoration: InputDecoration(labelText: l10n.t('settings.serviceStatus')),
            items: [
              for (final key in const ['operational', 'degraded', 'maintenance'])
                DropdownMenuItem(value: key, child: Text(l10n.t('settings.service.$key'))),
            ],
            onChanged: _busyKey != null ? null : (value) => _patch('service_status', value),
          ),
          const SizedBox(height: Space.md),
          TextFormField(
            controller: _messageController..text = _messageController.text.isEmpty ? message : _messageController.text,
            minLines: 2,
            maxLines: 3,
            decoration: InputDecoration(
              labelText: l10n.t('settings.serviceMessage'),
              hintText: l10n.t('settings.serviceMessageHint'),
            ),
            onFieldSubmitted: (value) => _patch('service_message', value.trim()),
          ),
          const SizedBox(height: Space.sm),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: SecondaryButton(
              label: l10n.t('settings.serviceSave'),
              onPressed: _busyKey != null
                  ? null
                  : () => _patch('service_message', _messageController.text.trim()),
            ),
          ),
        ],
      ),
    );
  }

  Widget _links(L10n l10n) {
    final whatsapp = _settings['support_whatsapp_number']?.toString() ?? '';
    final controller = TextEditingController(text: _whatsappController.text.isEmpty ? whatsapp : _whatsappController.text);
    _whatsappController.value = controller.value;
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
                    Text(l10n.t('settings.website'), style: Type.bodyStrong),
                    Text(
                      'mashro3-saas.pages.dev',
                      style: Type.caption.copyWith(
                        color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.6),
                      ),
                    ),
                  ],
                ),
              ),
              SecondaryButton(
                label: l10n.t('action.open'),
                icon: Icons.open_in_new,
                onPressed: () => launchUrl(Uri.parse('https://mashro3-saas.pages.dev'), mode: LaunchMode.externalApplication),
              ),
            ],
          ),
          const SizedBox(height: Space.md),
          TextField(
            controller: _whatsappController,
            keyboardType: TextInputType.phone,
            decoration: InputDecoration(
              labelText: l10n.t('settings.whatsapp'),
              hintText: '+20…',
            ),
            onSubmitted: (value) => _patch('support_whatsapp_number', value.trim()),
          ),
          const SizedBox(height: Space.sm),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: SecondaryButton(
              label: l10n.t('action.save'),
              onPressed: _busyKey != null ? null : () => _patch('support_whatsapp_number', _whatsappController.text.trim()),
            ),
          ),
        ],
      ),
    );
  }

  Widget _telegram(L10n l10n) {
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
                    Text(l10n.t('settings.telegramTitle'), style: Type.bodyStrong),
                    Text(
                      l10n.t('settings.telegramHint'),
                      style: Type.caption.copyWith(
                        color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.6),
                      ),
                    ),
                  ],
                ),
              ),
              SecondaryButton(label: l10n.t('settings.telegramConnect'), onPressed: _connectTelegram),
              const SizedBox(width: Space.sm),
              SecondaryButton(label: l10n.t('settings.telegramWebhook'), onPressed: _telegramWebhook),
              const SizedBox(width: Space.sm),
              DangerButton(label: l10n.t('settings.telegramDisconnect'), onPressed: _disconnectTelegram),
            ],
          ),
          if (_telegramStatus != null) ...[
            const SizedBox(height: Space.sm),
            Text(_telegramStatus!, style: Type.caption),
          ],
        ],
      ),
    );
  }

  String? _telegramStatus;

  Future<void> _connectTelegram() async {
    final l10n = widget.l10n;
    final token = TextEditingController();
    final submitted = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.t('settings.telegramConnect')),
        content: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
          child: TextField(
            controller: token,
            obscureText: true,
            decoration: InputDecoration(labelText: l10n.t('settings.telegramToken')),
          ),
        ),
        actions: [
          SecondaryButton(label: l10n.t('action.cancel'), onPressed: () => Navigator.of(context).pop(false)),
          const SizedBox(width: Space.sm),
          PrimaryButton(label: l10n.t('settings.telegramVerify'), onPressed: () => Navigator.of(context).pop(true)),
        ],
      ),
    );
    if (submitted != true || token.text.trim().isEmpty) return;
    try {
      final result = await widget.repository.post('/api/admin/telegram/config', body: {'token': token.text.trim()});
      setState(() => _telegramStatus = l10n.f('settings.telegramConnected', [result['username']?.toString() ?? '']));
    } catch (error) {
      setState(() => _telegramStatus = error.toString().replaceFirst('Exception: ', ''));
    }
  }

  Future<void> _telegramWebhook() async {
    try {
      await widget.repository.post('/api/admin/telegram/setup', body: const {});
      setState(() => _telegramStatus = widget.l10n.t('settings.telegramWebhookDone'));
    } catch (error) {
      setState(() => _telegramStatus = error.toString().replaceFirst('Exception: ', ''));
    }
  }

  Future<void> _disconnectTelegram() async {
    try {
      await widget.repository.delete('/api/admin/telegram/config');
      setState(() => _telegramStatus = widget.l10n.t('settings.telegramDisconnected'));
    } catch (error) {
      setState(() => _telegramStatus = error.toString().replaceFirst('Exception: ', ''));
    }
  }

  Widget _sounds(L10n l10n) {
    final audio = widget.services?.audio;
    if (audio == null) {
      return AppCard(child: EmptyState(title: l10n.t('settings.soundsUnavailable'), icon: Icons.volume_off_outlined));
    }
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _soundSlider(l10n.t('settings.soundMenu'), audio.menuVolume, (value) {
            audio.menuVolume = value;
            audio.menuClick();
          }),
          _soundSlider(l10n.t('settings.soundSuccess'), audio.successVolume, (value) {
            audio.successVolume = value;
            audio.feedback(true);
          }),
          _soundSlider(l10n.t('settings.soundError'), audio.errorVolume, (value) {
            audio.errorVolume = value;
            audio.feedback(false);
          }),
          _soundSlider(l10n.t('settings.soundNotification'), audio.notificationVolume, (value) {
            audio.notificationVolume = value;
            audio.notification();
          }),
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: TextButton(
              onPressed: () {
                audio
                  ..menuVolume = 0.18
                  ..successVolume = 0.62
                  ..errorVolume = 0.82
                  ..notificationVolume = 0.24;
                setState(() {});
              },
              child: Text(l10n.t('settings.soundsReset')),
            ),
          ),
        ],
      ),
    );
  }

  Widget _soundSlider(String label, double value, ValueChanged<double> onChanged) => Padding(
    padding: const EdgeInsets.symmetric(vertical: Space.xs),
    child: Row(
      children: [
        SizedBox(width: 140, child: Text(label, style: Type.body)),
        Expanded(
          child: Slider(
            value: value,
            min: 0,
            max: 1,
            divisions: 20,
            onChanged: (next) {
              onChanged(next);
              setState(() {});
            },
          ),
        ),
        SizedBox(width: 48, child: Text('${(value * 100).round()}%', style: Type.mono)),
      ],
    ),
  );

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
                      Expanded(
                        child: Text(
                          planName(l10n, plans[i]['code']?.toString(), fallback: plans[i]['name']?.toString()),
                          style: Type.subtitle,
                        ),
                      ),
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
                      const SizedBox(width: Space.sm),
                      IconButton(
                        tooltip: l10n.t('action.edit'),
                        onPressed: _busyKey != null ? null : () => _editPlan(plans[i]),
                        icon: const Icon(Icons.edit_outlined, size: Sizes.iconSm),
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

  /// A phone-sized device gets a phone glyph, a browser a globe, everything
  /// else a desktop - decided from the stored platform, not from the name.
  IconData _deviceIcon(String? platform) {
    final value = (platform ?? '').toLowerCase();
    if (value == 'ios' || value == 'android') return Icons.phone_iphone;
    if (value == 'web') return Icons.public;
    return Icons.computer;
  }

  Widget _security(L10n l10n) {
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          for (final device in widget.snapshot.devices)
            ListTile(
              leading: Icon(
                _deviceIcon(device['platform']?.toString()),
                color: Theme.of(context).extension<Brand>()!.accent,
              ),
              title: Text(formatDeviceName(l10n, device['device_name']?.toString()), style: Type.bodyStrong),
              subtitle: MetaRow(parts: [
                formatDevicePlatform(l10n, device['platform']?.toString()),
                formatDateTime(l10n, device['last_seen_at']?.toString()),
              ]),
            ),
          const Divider(height: 1),
          if (widget.services != null)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.sm),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(l10n.t('settings.pin'), style: Type.bodyStrong),
                        Text(
                          l10n.t('settings.pinHint'),
                          style: Type.caption.copyWith(
                            color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.6),
                          ),
                        ),
                      ],
                    ),
                  ),
                  SecondaryButton(label: l10n.t('settings.pinSet'), onPressed: _setPin),
                  const SizedBox(width: Space.sm),
                  SecondaryButton(label: l10n.t('settings.pinClear'), onPressed: _clearPin),
                ],
              ),
            ),
          const Divider(height: 1),
          Padding(
            padding: const EdgeInsets.all(Space.md),
            child: Align(
              alignment: AlignmentDirectional.centerStart,
              child: DangerButton(
                label: l10n.t('action.logout'),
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

  Future<void> _editPlan(Map<String, dynamic> plan) async {
    final l10n = widget.l10n;
    final name = TextEditingController(text: plan['name']?.toString() ?? '');
    final price = TextEditingController(text: '${plan['one_time_price'] ?? 0}');
    final features = TextEditingController(
      text: (plan['features'] as List? ?? const []).map((e) => e.toString()).join('\n'),
    );
    var active = plan['is_active'] == 1;
    final saved = await showDialog<bool>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialog) => AlertDialog(
          title: Text(l10n.t('settings.editPlan')),
          content: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth, maxHeight: 460),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextField(controller: name, decoration: InputDecoration(labelText: l10n.t('settings.planName'))),
                  const SizedBox(height: Space.md),
                  TextField(
                    controller: price,
                    keyboardType: TextInputType.number,
                    decoration: InputDecoration(labelText: l10n.t('settings.planPrice')),
                  ),
                  const SizedBox(height: Space.md),
                  TextField(
                    controller: features,
                    minLines: 4,
                    maxLines: 8,
                    decoration: InputDecoration(
                      labelText: l10n.t('settings.planFeatures'),
                      helperText: l10n.t('settings.planFeaturesHint'),
                    ),
                  ),
                  const SizedBox(height: Space.sm),
                  SwitchListTile(
                    value: active,
                    contentPadding: EdgeInsets.zero,
                    title: Text(l10n.t('settings.planActive'), style: Type.body),
                    // The free plan has to stay active and cost nothing.
                    onChanged: plan['code'] == 'free' ? null : (value) => setDialog(() => active = value),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            SecondaryButton(label: l10n.t('action.cancel'), onPressed: () => Navigator.of(context).pop(false)),
            const SizedBox(width: Space.sm),
            PrimaryButton(label: l10n.t('action.save'), onPressed: () => Navigator.of(context).pop(true)),
          ],
        ),
      ),
    );
    if (saved != true) return;
    // The server replaces all four plans in one call and rejects a partial
    // payload, so every untouched plan is sent back exactly as it was read.
    final edited = plan['code']?.toString();
    num asNum(dynamic value, num fallback) => num.tryParse(value?.toString() ?? '') ?? fallback;
    final payload = [
      for (final row in widget.snapshot.plans)
        {
          'code': row['code'],
          'name': row['code']?.toString() == edited ? name.text.trim() : (row['name'] ?? ''),
          'monthly_price': asNum(row['monthly_price'], 0),
          'one_time_price': row['code']?.toString() == edited
              ? (num.tryParse(price.text.trim()) ?? 0)
              : asNum(row['one_time_price'], 0),
          'description': row['description'] ?? '',
          'is_active': row['code']?.toString() == edited
              ? (active ? 1 : 0)
              : (row['is_active'] == 1 ? 1 : 0),
          'products_limit': asNum(row['products_limit'], -1),
          'monthly_orders_limit': asNum(row['monthly_orders_limit'], -1),
          'inventory_level': row['inventory_level'] ?? 'basic',
          'analytics_level': row['analytics_level'] ?? 'basic',
          'customization_level': row['customization_level'] ?? 'limited',
          'priority_support': asNum(row['priority_support'], 0),
          'theme_count': asNum(row['theme_count'], 3),
          'sort_order': asNum(row['sort_order'], 0),
        },
    ];
    await _patch(AdminEndpoints.plans, {'plans': payload});
  }

  Future<void> _setPin() async {
    final l10n = widget.l10n;
    final controller = TextEditingController();
    final saved = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.t('settings.pinSet')),
        content: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
          child: TextField(
            controller: controller,
            keyboardType: TextInputType.number,
            maxLength: 8,
            obscureText: true,
            decoration: InputDecoration(labelText: l10n.t('settings.pin'), helperText: l10n.t('settings.pinHint')),
          ),
        ),
        actions: [
          SecondaryButton(label: l10n.t('action.cancel'), onPressed: () => Navigator.of(context).pop(false)),
          const SizedBox(width: Space.sm),
          PrimaryButton(label: l10n.t('action.save'), onPressed: () => Navigator.of(context).pop(true)),
        ],
      ),
    );
    if (saved != true) return;
    final pin = controller.text.trim();
    if (pin.length != 4 && pin.length != 6 && pin.length != 8) return;
    widget.services!.onPinChanged(pin);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(l10n.t('settings.pinSaved'))));
  }

  void _clearPin() {
    widget.services!.onPinChanged(null);
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(widget.l10n.t('settings.pinCleared'))),
    );
  }

  Future<void> _patch(String key, dynamic value) async {
    setState(() => _busyKey = key);
    try {
      // Settings keys go to the settings endpoint; a full map goes to plans.
      final path = key == AdminEndpoints.plans ? AdminEndpoints.plans : AdminEndpoints.settings;
      await widget.repository.patch(path, body: key == AdminEndpoints.plans ? value as Map<String, dynamic> : {key: value});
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
