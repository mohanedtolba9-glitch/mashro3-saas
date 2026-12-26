/// The Windows update path, carried over from the previous app with the same
/// checks: allow-listed URL, ZIP header, published SHA-256, verified installer
/// script, and a ready handshake before the app exits.
library;

import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;

class UpdateInfo {
  const UpdateInfo({
    required this.latestVersion,
    required this.notes,
    required this.windowsUrl,
    required this.sha256,
    required this.iosUrl,
  });

  final String latestVersion;
  final String notes;
  final String windowsUrl;
  final String sha256;
  final String iosUrl;

  bool isNewerThan(String current) {
    List<int> parts(String value) =>
        value.split(RegExp(r'[^0-9]+')).where((x) => x.isNotEmpty).map((x) => int.tryParse(x) ?? 0).toList();
    final a = parts(latestVersion), b = parts(current);
    for (var i = 0; i < (a.length > b.length ? a.length : b.length); i++) {
      final left = i < a.length ? a[i] : 0;
      final right = i < b.length ? b[i] : 0;
      if (left != right) return left > right;
    }
    return false;
  }
}

class UpdateException implements Exception {
  UpdateException(this.code, this.message);
  final String code;
  final String message;
  @override
  String toString() => '$code: $message';
}

typedef UpdateProgress = void Function(double? progress, int received, int total, double bytesPerSecond, int etaSeconds);

class UpdateService {
  UpdateService({required this.baseUrl, required this.currentVersion});

  final String baseUrl;
  final String currentVersion;

  String get statusPath {
    final base = Platform.environment['LOCALAPPDATA'] ?? Platform.environment['APPDATA'] ?? Directory.systemTemp.path;
    return '$base\\KHOFASH ADMIN\\update-status.json';
  }

  Future<UpdateInfo> check() async {
    final uri = Uri.parse('$baseUrl/admin-app-update.json').replace(
      queryParameters: {'check': DateTime.now().millisecondsSinceEpoch.toString()},
    );
    final response = await http.get(
      uri,
      headers: {'Cache-Control': 'no-cache, no-store, max-age=0', 'Pragma': 'no-cache'},
    ).timeout(const Duration(seconds: 12));
    if (response.statusCode != 200) throw UpdateException('CHECK_HTTP_${response.statusCode}', 'HTTP ${response.statusCode}');
    final data = jsonDecode(response.body) as Map<String, dynamic>;
    return UpdateInfo(
      latestVersion: (data['latest_version'] ?? '1.0.0').toString(),
      notes: (data['release_notes'] ?? '').toString(),
      windowsUrl: (data['windows_url'] ?? '').toString(),
      sha256: (data['windows_sha256'] ?? '').toString().toLowerCase(),
      iosUrl: (data['ios_url'] ?? '').toString(),
    );
  }

  /// Reads the result the installer wrote on its last run, if any, then deletes
  /// it so a result is only reported once.
  Future<Map<String, dynamic>?> takeLastResult() async {
    try {
      final file = File(statusPath);
      if (!await file.exists()) return null;
      final data = jsonDecode(await file.readAsString()) as Map<String, dynamic>;
      await file.delete();
      return data;
    } catch (_) {
      return null;
    }
  }

  /// Downloads, verifies and launches the installer. Returns only if the
  /// installer did not start; on success the process exits.
  Future<void> installWindows(
    UpdateInfo info, {
    required UpdateProgress onProgress,
    required Future<bool> Function(double sizeMb) confirmInstall,
  }) async {
    final uri = Uri.tryParse(info.windowsUrl);
    final allowed =
        uri != null &&
        uri.scheme == 'https' &&
        (uri.host == 'github.com' || (uri.host == 'mashro3-saas.pages.dev' && uri.path == '/api/admin-app-update/download'));
    if (!allowed) {
      throw UpdateException('INVALID_UPDATE_URL', 'The Windows update link is invalid or unsafe.');
    }

    final temp = await Directory.systemTemp.createTemp('khofash_update_');
    final archive = File('${temp.path}\\khofash-update.zip');
    final client = http.Client();
    try {
      var received = 0, total = 0;
      double speed = 0;
      var eta = 0;
      final clock = Stopwatch()..start();
      var lastSample = 0, lastBytes = 0;
      final request = http.Request('GET', uri);
      final response = await client.send(request);
      if (response.statusCode != 200) {
        throw UpdateException('DOWNLOAD_HTTP_${response.statusCode}', 'HTTP ${response.statusCode}');
      }
      total = response.contentLength ?? 0;
      final sink = archive.openWrite();
      try {
        await for (final chunk in response.stream) {
          sink.add(chunk);
          received += chunk.length;
          final elapsed = clock.elapsedMilliseconds;
          if (elapsed - lastSample > 400) {
            speed = (received - lastBytes) * 1000 / (elapsed - lastSample);
            lastSample = elapsed;
            lastBytes = received;
            eta = speed > 0 && total > received ? ((total - received) / speed).ceil() : 0;
          }
          onProgress(total > 0 ? (received / total).clamp(0.0, 1.0) : null, received, total, speed, eta);
        }
        await sink.flush();
      } finally {
        await sink.close();
      }
      if (total > 0 && received < total) {
        throw UpdateException('DOWNLOAD_INCOMPLETE', 'The update download ended before all bytes arrived.');
      }
    } finally {
      client.close();
    }

    final length = await archive.length();
    if (length < 1000000) throw UpdateException('DOWNLOAD_TOO_SMALL', 'The downloaded update file is incomplete.');
    final headerFile = await archive.open();
    final header = await headerFile.read(4);
    await headerFile.close();
    if (header.length < 4 || header[0] != 0x50 || header[1] != 0x4b || header[2] != 0x03 || header[3] != 0x04) {
      throw UpdateException('DOWNLOAD_INVALID_ZIP', 'The downloaded file is not a valid ZIP package.');
    }
    final expected = info.sha256.trim().toLowerCase();
    if (!RegExp(r'^[a-f0-9]{64}$').hasMatch(expected)) {
      throw UpdateException('UPDATE_CHECKSUM_MISSING', 'The published checksum is missing or invalid.');
    }
    final actual = (await sha256.bind(archive.openRead()).first).toString().toLowerCase();
    if (actual != expected) {
      throw UpdateException('UPDATE_CHECKSUM_MISMATCH', 'The downloaded file does not match the published checksum.');
    }

    final sizeMb = length / 1048576;
    final proceed = await confirmInstall(sizeMb);
    if (!proceed) {
      await temp.delete(recursive: true);
      return;
    }

    final installDir = File(Platform.resolvedExecutable).parent.path;
    final exeName = Platform.resolvedExecutable.split(Platform.pathSeparator).last;
    final script = File('${temp.path}\\install-update.ps1');
    final scriptText = await rootBundle.loadString('assets/install-update.ps1');
    // Windows PowerShell 5.1 reads UTF-16LE scripts with a BOM reliably.
    final bytes = BytesBuilder(copy: false)..add([0xFF, 0xFE]);
    for (final unit in scriptText.codeUnits) {
      bytes.add([unit & 0xFF, (unit >> 8) & 0xFF]);
    }
    final expectedBytes = bytes.takeBytes();
    await script.writeAsBytes(expectedBytes, flush: true);
    final actualBytes = await script.readAsBytes();
    final scriptOk =
        actualBytes.length == expectedBytes.length &&
        expectedBytes.asMap().entries.every((entry) => actualBytes[entry.key] == entry.value);
    if (!scriptOk) {
      throw UpdateException('INSTALLER_SCRIPT_WRITE_MISMATCH', 'The installer script could not be verified after writing.');
    }

    final readyFile = File('${temp.path}\\installer-ready.flag');
    final logFile = File('${temp.path}\\installer.log');
    await logFile.writeAsString('[DART] Preparing installer process.\r\n', flush: true);
    final windowsRoot = Platform.environment['WINDIR'] ?? r'C:\Windows';
    final powershell = '$windowsRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
    if (!await File(powershell).exists()) {
      throw UpdateException('POWERSHELL_NOT_FOUND', 'Windows PowerShell was not found at its default path.');
    }
    final installer = await Process.start(powershell, [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-WindowStyle',
      'Hidden',
      '-File',
      script.path,
      '-ProcessId',
      pid.toString(),
      '-Archive',
      archive.path,
      '-InstallDir',
      installDir,
      '-ExeName',
      exeName,
      '-WorkDir',
      temp.path,
      '-StatusPath',
      statusPath,
      '-Version',
      info.latestVersion,
      '-Notes',
      info.notes,
      '-ReadyPath',
      readyFile.path,
      '-LogPath',
      logFile.path,
    ], workingDirectory: temp.path, mode: ProcessStartMode.normal);
    final stdoutBuffer = StringBuffer(), stderrBuffer = StringBuffer();
    installer.stdout.transform(utf8.decoder).listen(stdoutBuffer.write);
    installer.stderr.transform(utf8.decoder).listen(stderrBuffer.write);
    int? exitCode;
    unawaited(installer.exitCode.then((value) => exitCode = value));
    if (installer.pid <= 0) throw UpdateException('INSTALLER_START_FAILED', 'The update installer could not be started.');
    await logFile.writeAsString('[DART] PowerShell started with PID ${installer.pid}.\r\n', mode: FileMode.append, flush: true);

    var ready = false;
    for (var attempt = 0; attempt < 75; attempt++) {
      if (await readyFile.exists()) {
        ready = true;
        break;
      }
      if (exitCode != null) break;
      await Future<void>.delayed(const Duration(milliseconds: 200));
    }
    if (!ready) {
      final log = await logFile.exists() ? await logFile.readAsString().catchError((_) => '') : '';
      final diagnostics = [
        if (log.trim().isNotEmpty) log.trim(),
        if (stdoutBuffer.toString().trim().isNotEmpty) 'STDOUT: ${stdoutBuffer.toString().trim()}',
        if (stderrBuffer.toString().trim().isNotEmpty) 'STDERR: ${stderrBuffer.toString().trim()}',
        if (exitCode != null) 'PowerShell exit code: $exitCode',
        if (exitCode == null) 'No readiness signal within 15 seconds.',
      ].join('\n');
      throw UpdateException('INSTALLER_NOT_READY', 'The installer did not confirm it started. $diagnostics');
    }
    await logFile.writeAsString('[DART] Installer ready handshake received.\r\n', mode: FileMode.append, flush: true);
    exit(0);
  }
}
