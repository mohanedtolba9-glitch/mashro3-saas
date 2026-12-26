import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:khofash_admin/main.dart';

void main() {
  test('production API endpoint is configured', () {
    expect(apiBase, 'https://mashro3-saas.pages.dev');
  });

  test('the app version, pubspec version and update manifest stay in step', () async {
    final pubspec = await File('pubspec.yaml').readAsString();
    final version = RegExp(r'^version:\s*([0-9]+\.[0-9]+\.[0-9]+)', multiLine: true).firstMatch(pubspec);
    expect(version, isNotNull, reason: 'pubspec.yaml must declare a version');
    expect(appVersion, version!.group(1), reason: 'appVersion in main.dart must match pubspec.yaml');

    final manifest = jsonDecode(await File('../src/admin-app-update.json').readAsString()) as Map<String, dynamic>;
    final notes = (manifest['release_notes'] ?? '').toString().trim();
    expect(notes, isNotEmpty, reason: 'the update manifest must describe the release');
    expect(notes, contains('فريق الدعم'), reason: 'the release notes must mention this release');

    final published = jsonDecode(await File('../public/admin-app-update.json').readAsString()) as Map<String, dynamic>;
    expect(published['release_notes'], manifest['release_notes'],
        reason: 'the published and source update manifests must carry the same release notes');
  });
}
