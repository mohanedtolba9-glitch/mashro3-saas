/// Appearance: how the admin app looks and sounds on this machine.
///
/// Everything here is local to the device, never a platform setting: the
/// emblem, the panel opacity, the backdrop scene and the sound levels are the
/// admin's own preferences, so they are stored in the session store and applied
/// instantly.
library;

// ignore: deprecated_member_use
import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';

import '../app/app_services.dart';
import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../services/session.dart';
import '../ui/backdrop.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

/// The emblems the admin can put next to the app name.
const List<IconData> kEmblems = [
  Icons.shield_moon,
  Icons.nightlight_round,
  Icons.bolt,
  Icons.diamond,
  Icons.auto_awesome,
  Icons.stars,
];

class AppearanceScreen extends StatefulWidget {
  const AppearanceScreen({super.key, required this.snapshot, required this.l10n, required this.services});

  final AdminSnapshot snapshot;
  final L10n l10n;
  final AppServices services;

  @override
  State<AppearanceScreen> createState() => _AppearanceScreenState();
}

class _AppearanceScreenState extends State<AppearanceScreen> {
  late BackdropSettings _backdrop;
  late int _emblem;
  bool _busy = false;
  String? _notice;

  SessionStore get _store => widget.services.store;

  @override
  void initState() {
    super.initState();
    _backdrop = widget.services.backdrop.settings;
    _emblem = widget.services.emblem.value;
  }

  Future<void> _saveBackdrop(BackdropSettings value) async {
    setState(() => _backdrop = value);
    widget.services.backdrop.update(value);
    await _store.writeValue('backdrop_scene', '${value.scene}');
    await _store.writeValue('backdrop_rain', value.rain ? '1' : '0');
    await _store.writeValue('backdrop_bats', value.bats ? '1' : '0');
    await _store.writeValue('backdrop_lightning', value.lightning ? '1' : '0');
    await _store.writeValue('backdrop_reduced_motion', value.reducedMotion ? '1' : '0');
    await _store.writeValue('backdrop_adaptive', value.performanceSaver ? '1' : '0');
    await _store.writeValue('backdrop_rain_speed', '${value.rainSpeed}');
    await _store.writeValue('backdrop_bat_speed', '${value.batSpeed}');
    await _store.writeValue('custom_backdrop_path', value.customImagePath ?? '');
  }

  Future<void> _pickBackdropImage() async {
    final l10n = widget.l10n;
    setState(() {
      _busy = true;
      _notice = null;
    });
    try {
      final picked = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: const ['png', 'jpg', 'jpeg', 'webp', 'gif'],
      );
      final path = picked?.files.single.path;
      if (path == null) {
        setState(() => _busy = false);
        return;
      }
      final file = File(path);
      final length = await file.length();
      if (length > 25 * 1024 * 1024) {
        setState(() {
          _busy = false;
          _notice = l10n.t('appearance.imageTooLarge');
        });
        return;
      }
      final directory = await getApplicationSupportDirectory();
      final extension = path.split('.').last.toLowerCase();
      final destination = File('${directory.path}/baynzo_custom_backdrop.$extension');
      if (await destination.exists()) await destination.delete();
      await file.copy(destination.path);
      await _saveBackdrop(_backdrop.copyWith(customImagePath: destination.path));
      if (!mounted) return;
      setState(() {
        _busy = false;
        _notice = l10n.t('appearance.imageSaved');
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _notice = error.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  Future<void> _clearBackdropImage() async {
    final path = _backdrop.customImagePath;
    if (path != null) {
      try {
        final file = File(path);
        if (await file.exists()) await file.delete();
      } catch (_) {
        // A missing file is already the state we want.
      }
    }
    await _saveBackdrop(_backdrop.copyWith(clearImage: true));
  }

  Future<void> _pickSound(String key) async {
    final l10n = widget.l10n;
    try {
      final picked = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: const ['mp3', 'wav', 'ogg', 'm4a'],
      );
      final path = picked?.files.single.path;
      if (path == null) return;
      final directory = await getApplicationSupportDirectory();
      final extension = path.split('.').last.toLowerCase();
      final destination = File('${directory.path}/$key.$extension');
      if (await destination.exists()) await destination.delete();
      await File(path).copy(destination.path);
      widget.services.audio.customPaths[key] = destination.path;
      await _store.writeValue('path_$key', destination.path);
      if (!mounted) return;
      setState(() => _notice = l10n.t('appearance.soundSaved'));
    } catch (error) {
      if (!mounted) return;
      setState(() => _notice = error.toString().replaceFirst('Exception: ', ''));
    }
  }

  Future<void> _clearSound(String key) async {
    final path = widget.services.audio.customPaths.remove(key);
    if (path != null) {
      try {
        final file = File(path);
        if (await file.exists()) await file.delete();
      } catch (_) {
        // Nothing to clean up.
      }
    }
    await _store.writeValue('path_$key', '');
    if (mounted) setState(() => _notice = widget.l10n.t('appearance.soundReset'));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    final audio = widget.services.audio;
    return PageScaffold(
      title: l10n.t('appearance.title'),
      subtitle: l10n.t('appearance.subtitle'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (_notice != null)
            Padding(
              padding: const EdgeInsets.only(bottom: Space.md),
              child: AppCard(child: Text(_notice!, style: Type.bodyStrong)),
            ),
          _card(
            title: l10n.t('appearance.emblem'),
            hint: l10n.t('appearance.emblemHint'),
            child: Wrap(
              spacing: Space.sm,
              runSpacing: Space.sm,
              children: [
                for (var index = 0; index < kEmblems.length; index++)
                  ChoiceChip(
                    label: Icon(kEmblems[index], size: Sizes.iconMd),
                    selected: _emblem == index,
                    onSelected: (_) async {
                      setState(() => _emblem = index);
                      widget.services.emblem.value = index;
                      await _store.writeEmblemIndex(index);
                    },
                  ),
              ],
            ),
          ),
          _card(
            title: l10n.t('appearance.opacity'),
            hint: l10n.t('appearance.opacityHint'),
            child: Row(
              children: [
                Expanded(
                  child: ValueListenableBuilder<double>(
                    valueListenable: widget.services.surfaceOpacity,
                    builder: (context, value, _) => Slider(
                      value: value.clamp(.35, .96),
                      min: .35,
                      max: .96,
                      divisions: 61,
                      label: '${(value * 100).round()}%',
                      onChanged: (next) {
                        widget.services.surfaceOpacity.value = next;
                        _store.writeSurfaceOpacity(next);
                      },
                    ),
                  ),
                ),
                Text('${(widget.services.surfaceOpacity.value * 100).round()}%', style: Type.mono),
              ],
            ),
          ),
          _card(
            title: l10n.t('appearance.effects'),
            hint: l10n.t('appearance.effectsHint'),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _switch(l10n.t('appearance.rain'), _backdrop.rain, (v) => _saveBackdrop(_backdrop.copyWith(rain: v))),
                _switch(l10n.t('appearance.bats'), _backdrop.bats, (v) => _saveBackdrop(_backdrop.copyWith(bats: v))),
                _switch(
                  l10n.t('appearance.lightning'),
                  _backdrop.lightning,
                  (v) => _saveBackdrop(_backdrop.copyWith(lightning: v)),
                ),
                _switch(
                  l10n.t('appearance.reducedMotion'),
                  _backdrop.reducedMotion,
                  (v) => _saveBackdrop(_backdrop.copyWith(reducedMotion: v)),
                ),
                _switch(
                  l10n.t('appearance.performance'),
                  _backdrop.performanceSaver,
                  (v) => _saveBackdrop(_backdrop.copyWith(performanceSaver: v)),
                ),
                const SizedBox(height: Space.md),
                Text(l10n.t('appearance.rainSpeed'), style: Type.label),
                Slider(
                  value: _backdrop.rainSpeed.clamp(.35, 2.5),
                  min: .35,
                  max: 2.5,
                  divisions: 43,
                  label: _backdrop.rainSpeed.toStringAsFixed(2),
                  onChanged: (v) => _saveBackdrop(_backdrop.copyWith(rainSpeed: v)),
                ),
                Text(l10n.t('appearance.batSpeed'), style: Type.label),
                Slider(
                  value: _backdrop.batSpeed.clamp(.35, 2.5),
                  min: .35,
                  max: 2.5,
                  divisions: 43,
                  label: _backdrop.batSpeed.toStringAsFixed(2),
                  onChanged: (v) => _saveBackdrop(_backdrop.copyWith(batSpeed: v)),
                ),
                const SizedBox(height: Space.md),
                Text(l10n.t('appearance.scene'), style: Type.label),
                const SizedBox(height: Space.sm),
                Wrap(
                  spacing: Space.sm,
                  runSpacing: Space.sm,
                  children: [
                    for (var scene = 0; scene <= 10; scene++)
                      ChoiceChip(
                        label: Text('${scene + 1}'),
                        selected: _backdrop.scene == scene,
                        onSelected: (_) => _saveBackdrop(_backdrop.copyWith(scene: scene)),
                      ),
                  ],
                ),
                const SizedBox(height: Space.md),
                // A browser cannot read a file path from the picker, so the
                // device-local pickers stay on the desktop builds.
                if (kIsWeb)
                  Text(l10n.t('appearance.deviceOnly'), style: Type.caption)
                else
                Row(
                  children: [
                    SecondaryButton(
                      label: l10n.t('appearance.pickImage'),
                      icon: Icons.image_outlined,
                      onPressed: _busy ? null : _pickBackdropImage,
                    ),
                    const SizedBox(width: Space.sm),
                    if (_backdrop.customImagePath != null)
                      SecondaryButton(
                        label: l10n.t('appearance.clearImage'),
                        icon: Icons.hide_image_outlined,
                        onPressed: _busy ? null : _clearBackdropImage,
                      ),
                  ],
                ),
              ],
            ),
          ),
          _card(
            title: l10n.t('appearance.sounds'),
            hint: l10n.t('appearance.soundsHint'),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _volume(l10n.t('appearance.menuSound'), audio.menuVolume, 'sound_menu_click', (v) => audio.menuVolume = v),
                _volume(l10n.t('appearance.successSound'), audio.successVolume, 'sound_success', (v) => audio.successVolume = v),
                _volume(l10n.t('appearance.errorSound'), audio.errorVolume, 'sound_error', (v) => audio.errorVolume = v),
                _volume(
                  l10n.t('appearance.notificationSound'),
                  audio.notificationVolume,
                  'sound_notification',
                  (v) => audio.notificationVolume = v,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _card({required String title, required String hint, required Widget child}) => Padding(
    padding: const EdgeInsets.only(bottom: Space.md),
    child: AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SectionHeader(title: title, description: hint),
          const SizedBox(height: Space.md),
          child,
        ],
      ),
    ),
  );

  Widget _switch(String label, bool value, ValueChanged<bool> onChanged) => SwitchListTile(
    contentPadding: EdgeInsets.zero,
    dense: true,
    title: Text(label, style: Type.bodyStrong),
    value: value,
    onChanged: onChanged,
  );

  Widget _volume(String label, double value, String key, ValueChanged<double> onChanged) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Row(
        children: [
          Expanded(child: Text(label, style: Type.bodyStrong)),
          Text('${(value * 100).round()}%', style: Type.mono),
          const SizedBox(width: Space.sm),
          if (!kIsWeb) SecondaryButton(label: widget.l10n.t('appearance.pickSound'), onPressed: () => _pickSound(key)),
          if (widget.services.audio.customPaths.containsKey(key)) ...[
            const SizedBox(width: Space.xs),
            SecondaryButton(label: widget.l10n.t('appearance.resetSound'), onPressed: () => _clearSound(key)),
          ],
        ],
      ),
      Slider(
        value: value.clamp(0, 1),
        onChanged: (v) {
          setState(() => onChanged(v));
          _store.writeValue('vol_$key', '$v');
        },
      ),
    ],
  );
}
