/// Update state and the dialogs that drive it. The service does the work; this
/// file owns what the admin sees.
library;

// ignore: deprecated_member_use
import 'dart:io';

import 'package:flutter/foundation.dart';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../i18n/l10n.dart';
import '../services/updater.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

class UpdateController extends ChangeNotifier {
  UpdateController({required this.service, required this.currentVersion});

  final UpdateService service;
  final String currentVersion;

  UpdateInfo? info;
  bool checking = false;
  String? error;

  bool get hasUpdate => info != null && info!.isNewerThan(currentVersion);

  Future<void> check({bool silent = true}) async {
    if (checking) return;
    checking = true;
    error = null;
    notifyListeners();
    try {
      info = await service.check();
    } catch (e) {
      error = e.toString().replaceFirst('UpdateException: ', '');
    } finally {
      checking = false;
      notifyListeners();
    }
  }
}

/// Runs the whole update conversation: available -> download -> confirm ->
/// install, with one progress dialog that cannot be dismissed mid-download.
Future<void> runUpdateFlow(BuildContext context, UpdateController controller, L10n l10n) async {
  await controller.check(silent: false);
  if (!context.mounted) return;
  if (!controller.hasUpdate) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(l10n.f('updates.upToDate', [controller.currentVersion]))),
    );
    return;
  }
  final info = controller.info!;
  // kIsWeb first: Platform.isWindows throws in a browser.
  if (kIsWeb || !Platform.isWindows) {
    await showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.t('updates.available')),
        content: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
          child: Text(l10n.f('updates.iosInstructions', [info.latestVersion])),
        ),
        actions: [
          PrimaryButton(label: l10n.t('action.close'), onPressed: () => Navigator.of(context).pop()),
        ],
      ),
    );
    return;
  }

  final proceed = await showDialog<bool>(
    context: context,
    builder: (context) => AlertDialog(
      title: Text(l10n.f('updates.availableVersion', [info.latestVersion])),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (info.notes.trim().isNotEmpty) Text(info.notes, style: Type.body),
            const SizedBox(height: Space.md),
            Text(l10n.t('updates.willClose'), style: Type.caption),
          ],
        ),
      ),
      actions: [
        SecondaryButton(label: l10n.t('action.cancel'), onPressed: () => Navigator.of(context).pop(false)),
        const SizedBox(width: Space.sm),
        PrimaryButton(label: l10n.t('updates.install'), onPressed: () => Navigator.of(context).pop(true)),
      ],
    ),
  );
  if (proceed != true || !context.mounted) return;

  final progress = ValueNotifier<(double?, int, int, double, int)>((null, 0, 0, 0, 0));
  var confirmed = false;
  final dialog = showDialog<void>(
    context: context,
    barrierDismissible: false,
    builder: (context) => PopScope(
      canPop: false,
      child: AlertDialog(
        title: Text(l10n.t('updates.downloading')),
        content: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
          child: ValueListenableBuilder<(double?, int, int, double, int)>(
            valueListenable: progress,
            builder: (context, value, _) {
              final (ratio, received, total, speed, eta) = value;
              final receivedMb = (received / 1048576).toStringAsFixed(1);
              final totalMb = total > 0 ? ' / ${(total / 1048576).toStringAsFixed(1)} MB' : '';
              return Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(l10n.t('updates.downloadHint'), style: Type.caption),
                  const SizedBox(height: Space.md),
                  LinearProgressIndicator(value: ratio, minHeight: 7),
                  const SizedBox(height: Space.sm),
                  Text(
                    total > 0 ? '${(ratio! * 100).toStringAsFixed(0)}%  ·  $receivedMb$totalMb' : '$receivedMb MB',
                    textAlign: TextAlign.center,
                    style: Type.bodyStrong,
                  ),
                  if (speed > 0)
                    Text(
                      '${(speed / 1048576).toStringAsFixed(2)} MB/s${eta > 0 ? '  ·  ~${(eta / 60).ceil()} min' : ''}',
                      textAlign: TextAlign.center,
                      style: Type.caption,
                    ),
                ],
              );
            },
          ),
        ),
      ),
    ),
  );

  try {
    await controller.service.installWindows(
      info,
      onProgress: (ratio, received, total, speed, eta) => progress.value = (ratio, received, total, speed, eta),
      confirmInstall: (sizeMb) async {
        if (!context.mounted) return false;
        confirmed = await showDialog<bool>(
              context: context,
              builder: (context) => AlertDialog(
                title: Text(l10n.t('updates.ready')),
                content: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
                  child: Text(l10n.f('updates.readyBody', [info.latestVersion, sizeMb.toStringAsFixed(1)])),
                ),
                actions: [
                  SecondaryButton(label: l10n.t('updates.later'), onPressed: () => Navigator.of(context).pop(false)),
                  const SizedBox(width: Space.sm),
                  PrimaryButton(label: l10n.t('updates.installNow'), onPressed: () => Navigator.of(context).pop(true)),
                ],
              ),
            ) ??
            false;
        return confirmed;
      },
    );
  } catch (error) {
    if (context.mounted && Navigator.of(context, rootNavigator: true).canPop()) {
      Navigator.of(context, rootNavigator: true).pop();
    }
    await dialog;
    if (!context.mounted) return;
    final message = error.toString().replaceFirst('UpdateException: ', '');
    await showDialog<void>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.t('updates.failed')),
        content: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
          child: SelectableText(message, style: Type.caption),
        ),
        actions: [PrimaryButton(label: l10n.t('action.close'), onPressed: () => Navigator.of(context).pop())],
      ),
    );
    return;
  }
  if (context.mounted && Navigator.of(context, rootNavigator: true).canPop()) {
    Navigator.of(context, rootNavigator: true).pop();
  }
  await dialog;
}

/// Shows the result the installer left behind on its previous run.
Future<void> showLastUpdateResult(BuildContext context, UpdateController controller, L10n l10n) async {
  final result = await controller.service.takeLastResult();
  if (result == null || !context.mounted) return;
  final success = result['status'] == 'success' && result['version']?.toString() == controller.currentVersion;
  await showDialog<void>(
    context: context,
    builder: (context) => AlertDialog(
      title: Row(
        children: [
          Icon(
            success ? Icons.check_circle_outline : Icons.error_outline,
            color: success ? StatusColors.positive : StatusColors.danger,
            size: Sizes.iconMd,
          ),
          const SizedBox(width: Space.sm),
          Expanded(child: Text(l10n.t(success ? 'updates.installed' : 'updates.installFailed'))),
        ],
      ),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
        child: Text(
          success
              ? l10n.f('updates.installedBody', [controller.currentVersion])
              : '${result['error_code'] ?? 'UPDATE_FAILED'}: ${result['error_message'] ?? ''}',
          style: Type.caption,
        ),
      ),
      actions: [PrimaryButton(label: l10n.t('action.close'), onPressed: () => Navigator.of(context).pop())],
    ),
  );
}
