// The sign-in request is the one call a person makes before anything else
// works, so its exact shape is pinned here rather than trusted to the screen.
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:khofash_admin/data/admin_auth.dart';

void main() {
  test('the sign-in request targets the documented endpoint as JSON', () {
    expect(AdminLoginRequest.path, '/api/admin/auth/login');
    expect(AdminLoginRequest.uri('https://mashro3-saas.pages.dev').toString(),
        'https://mashro3-saas.pages.dev/api/admin/auth/login');
    expect(AdminLoginRequest.headers['Content-Type'], 'application/json');
  });

  test('the body carries exactly the fields the endpoint reads', () {
    final body = jsonDecode(AdminLoginRequest.encode(
      email: 'admin@example.com',
      password: 'secret',
      deviceName: 'Windows PC',
      devicePlatform: 'windows',
      remember: true,
    )) as Map<String, dynamic>;

    expect(body.keys.toSet(), {'email', 'password', 'device_name', 'device_platform', 'remember'});
    expect(body['remember'], isA<bool>());
    expect(body['remember'], true);
    expect(body['device_platform'], 'windows');
  });

  test('a pasted email is trimmed and the password is sent byte for byte', () {
    // The server compares the password exactly, so the client must not trim,
    // fold case, or re-encode it on the way out.
    const password = '  MiXeD case · كلمة سر 🔐  ';
    final body = jsonDecode(AdminLoginRequest.encode(
      email: '  admin@example.com  ',
      password: password,
      deviceName: 'Windows PC',
      devicePlatform: 'windows',
      remember: false,
    )) as Map<String, dynamic>;

    expect(body['email'], 'admin@example.com');
    expect(body['password'], password);
    expect(body['password'].length, password.length);
  });

  test('what the app sends is what the endpoint compares', () {
    // Mirrors the server's own parsing: clean(email).toLowerCase() and
    // String(data.password || ''), so a mismatch here is the mismatch a person
    // would see as "incorrect email or password".
    const typedEmail = 'Admin@Example.COM ';
    const typedPassword = 'Correct Horse Battery Staple';
    final body = jsonDecode(AdminLoginRequest.encode(
      email: typedEmail,
      password: typedPassword,
      deviceName: 'Windows PC',
      devicePlatform: 'windows',
      remember: true,
    )) as Map<String, dynamic>;

    final serverEmail = (body['email'] as String).trim().toLowerCase();
    final serverPassword = '${body['password'] ?? ''}';
    expect(serverEmail, 'admin@example.com');
    expect(serverPassword, typedPassword);
  });

  test('the sign-in path reads the platform without touching dart:io', () {
    // `Platform.isWindows` throws on the web before any request is made; this
    // helper has to work on every platform, including the test VM.
    final device = AdminLoginRequest.currentDevice();
    expect(device.name, isNotEmpty);
    expect(device.platform, isNotEmpty);
    expect(device.platform, isNot('web'));
  });

  test('each platform is recorded as the device the person used', () {
    expect(AdminLoginRequest.deviceFor('windows'), (name: 'Windows PC', platform: 'windows'));
    expect(AdminLoginRequest.deviceFor('ios'), (name: 'iPhone', platform: 'ios'));
    expect(AdminLoginRequest.deviceFor('other'), (name: 'Admin device', platform: 'other'));
  });
}
