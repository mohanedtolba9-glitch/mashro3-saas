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
    // The notes must name the release they belong to, rather than one release's
    // wording being frozen into the test: that check broke on every new version.
    expect(notes.length, greaterThan(40), reason: 'the release notes must actually describe the release');
    expect(notes, contains(version.group(1)!), reason: 'the release notes must name this version');

    // public/ is build output now, not a tracked copy: scripts/build.js copies
    // this same src/admin-app-update.json into public/, so the published
    // manifest cannot drift from the source one. Comparing a file that only
    // exists after a build tested the drift, not the release. The release notes
    // themselves are still checked above, and the copy step itself is checked
    // here so a rename in the build cannot silently stop publishing it.
    final build = await File('../scripts/build.js').readAsString();
    expect(build, contains('admin-app-update.json'),
        reason: 'the build must publish the update manifest from src/');
  });
}
