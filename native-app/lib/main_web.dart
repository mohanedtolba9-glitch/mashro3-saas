/// Web entry point, used to run the admin app in a browser for verification.
///
/// The desktop entry point (`main.dart`) owns Windows window management and a
/// full-screen shortcut, both of which are desktop-only. Everything else is the
/// same tree: the same screens, the same repository, the same session store, so
/// a browser run exercises the real app rather than a mock of it.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import 'app/app_root.dart';

const apiBase = 'https://mashro3-saas.pages.dev';
const appVersion = '1.3.0';

/// Overrides the API base URL at build time:
/// `flutter build web --dart-define=API_BASE=https://mashro3-saas.pages.dev`.
const _apiBaseOverride = String.fromEnvironment('API_BASE');

String get resolvedApiBase => _apiBaseOverride.isEmpty ? apiBase : _apiBaseOverride;

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const WebRoot());
}

class WebRoot extends StatelessWidget {
  const WebRoot({super.key});

  @override
  Widget build(BuildContext context) => AppRoot(baseUrl: resolvedApiBase, version: appVersion);
}
