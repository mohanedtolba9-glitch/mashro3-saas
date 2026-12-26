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

/// The console talks to the origin it was served from.
///
/// Production serves the console and the API from the same host, so this is the
/// same address there. On a preview deployment it is what makes the console read
/// that preview's own database instead of the live one - a review build must
/// never be pointed at real merchant rows by accident.
String get resolvedApiBase {
  if (_apiBaseOverride.isNotEmpty) return _apiBaseOverride;
  try {
    final origin = Uri.base.origin;
    if (origin.startsWith('http://') || origin.startsWith('https://')) return origin;
  } catch (_) {
    // No origin (a native shell or a file page): fall back to the public site.
  }
  return apiBase;
}

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const WebRoot());
}

class WebRoot extends StatelessWidget {
  const WebRoot({super.key});

  @override
  Widget build(BuildContext context) => AppRoot(baseUrl: resolvedApiBase, version: appVersion);
}
