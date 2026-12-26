/// BAYNZO ADMIN: application entry point.
///
/// This file only boots the app: window setup on Windows, sound feedback, and
/// the root widget. Every screen, service and design token lives in its own
/// file under lib/.
library;

// ignore: deprecated_member_use
import 'dart:io';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:window_manager/window_manager.dart';

import 'app/app_root.dart';

const apiBase = 'https://mashro3-saas.pages.dev';
const appVersion = '1.3.1';

/// Overrides the API base URL. Empty in production; the design preview harness
/// (test/design_preview_new.dart) answers API calls in memory instead.
String apiBaseOverride = '';
String get resolvedApiBase => apiBaseOverride.isEmpty ? apiBase : apiBaseOverride;

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (Platform.isWindows) {
    await windowManager.ensureInitialized();
    const options = WindowOptions(size: Size(1280, 800), minimumSize: Size(720, 560), center: true);
    await windowManager.waitUntilReadyToShow(options, () async {
      await windowManager.show();
      await windowManager.focus();
    });
  }
  runApp(const AdminRoot());
}

/// Wraps [AppRoot] with the Escape shortcut that toggles full screen on Windows,
/// matching the previous app's behaviour.
class AdminRoot extends StatelessWidget {
  const AdminRoot({super.key});

  @override
  Widget build(BuildContext context) {
    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.escape): () => _toggleFullscreen(),
      },
      child: Focus(
        autofocus: true,
        child: AppRoot(baseUrl: resolvedApiBase, version: appVersion),
      ),
    );
  }

  Future<void> _toggleFullscreen() async {
    if (!Platform.isWindows) return;
    try {
      final current = await windowManager.isFullScreen();
      await windowManager.setFullScreen(!current);
    } catch (_) {
      // Full screen is a convenience; a failure must not break the shortcut.
    }
  }
}
