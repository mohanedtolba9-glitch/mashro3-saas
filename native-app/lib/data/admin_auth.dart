/// The admin sign-in request, in one place.
///
/// The login screen and the PIN recovery both sign in, and the server is strict
/// about the shape it accepts: JSON, an email it can trim and lower-case, and a
/// password it compares byte for byte. Keeping the request here means the two
/// callers cannot drift apart, and a test can assert the exact bytes on the wire
/// instead of trusting the screen.
library;

import 'dart:convert';

import 'package:flutter/foundation.dart';

/// On the web the session is an HttpOnly cookie the browser holds and never exposes to Dart:
/// reading Set-Cookie from a response is forbidden there. The app therefore carries this marker
/// instead of a cookie string, and every request goes out same-origin so the browser attaches
/// the real cookie itself.
const String webCookieSession = 'web-http-only-cookie';

abstract final class AdminLoginRequest {
  static const path = '/api/admin/auth/login';

  static Uri uri(String baseUrl) => Uri.parse('$baseUrl$path');

  /// JSON, exactly as the endpoint parses it. Sending anything else gets an
  /// "Invalid request" instead of a sign-in attempt.
  static const Map<String, String> headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };

  /// The server trims and lower-cases the email itself; trimming here as well
  /// means a trailing space from a paste never reaches it.
  static String encode({
    required String email,
    required String password,
    required String deviceName,
    required String devicePlatform,
    required bool remember,
  }) => jsonEncode({
    'email': email.trim(),
    // The password is sent exactly as typed. No trim, no case folding, no
    // re-encoding: the server compares it byte for byte against the stored hash.
    'password': password,
    'device_name': deviceName,
    'device_platform': devicePlatform,
    'remember': remember,
  });

  /// The device the sign-in is recorded against, without touching dart:io.
  ///
  /// `Platform.isWindows` throws on the web ("Unsupported operation:
  /// Platform._operatingSystem"), and it did so before the first network call,
  /// which is what made a browser sign-in crash instead of signing in. The
  /// platform check therefore goes through `defaultTargetPlatform`, which is
  /// defined everywhere.
  static ({String name, String platform}) currentDevice() {
    if (kIsWeb) return (name: 'Browser', platform: 'web');
    return deviceFor(switch (defaultTargetPlatform) {
      TargetPlatform.windows => 'windows',
      TargetPlatform.iOS => 'ios',
      TargetPlatform.macOS => 'macos',
      TargetPlatform.android => 'android',
      TargetPlatform.linux => 'linux',
      _ => 'other',
    });
  }

  /// The device the sign-in is recorded against, so the admin's device list and
  /// the login log name the machine the person actually used.
  static ({String name, String platform}) deviceFor(String platform) => switch (platform) {
    'windows' => (name: 'Windows PC', platform: 'windows'),
    'ios' => (name: 'iPhone', platform: 'ios'),
    _ => (name: 'Admin device', platform: 'other'),
  };
}
