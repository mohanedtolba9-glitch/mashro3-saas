import 'package:flutter/foundation.dart';

/// Which platform to report when an admin signs in.
///
/// This used to read `Platform.isWindows` from dart:io, which throws
/// "Unsupported operation: Platform._operatingSystem" in a browser - and it sits in the
/// shared sign-in path, so the web build could never log in. foundation answers the same
/// question without touching dart:io: kIsWeb first, then defaultTargetPlatform.
String devicePlatformLabel() {
  if (kIsWeb) return 'web';
  return switch (defaultTargetPlatform) {
    TargetPlatform.windows => 'windows',
    TargetPlatform.iOS => 'ios',
    _ => 'other',
  };
}
