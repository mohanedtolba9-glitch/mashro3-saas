import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';

const purple = Color(0xFFB78CFF);
const appReleaseTag = String.fromEnvironment('APP_RELEASE_TAG', defaultValue: 'launcher-1.0.0');
const msiName = 'Freefall-windows-x64.msi';
const manifestUrl = 'https://github.com/walidboulanouar/freefall/releases/latest/download/SHA256SUMS';
const msiUrl = 'https://github.com/walidboulanouar/freefall/releases/latest/download/Freefall-windows-x64.msi';

void main() => runApp(const KhofashFreefallApp());

class KhofashFreefallApp extends StatelessWidget {
  const KhofashFreefallApp({super.key});
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'KHOFASH FREEFALL',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(
      brightness: Brightness.dark,
      scaffoldBackgroundColor: const Color(0xFF090711),
      colorScheme: ColorScheme.fromSeed(seedColor: purple, brightness: Brightness.dark),
      useMaterial3: true,
      cardTheme: CardThemeData(
        color: const Color(0xFF171224),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: BorderSide(color: purple.withValues(alpha: .2))),
      ),
    ),
    home: const LauncherPage(),
  );
}

class LauncherPage extends StatefulWidget {
  const LauncherPage({super.key});
  @override State<LauncherPage> createState() => _LauncherPageState();
}

class _LauncherPageState extends State<LauncherPage> with SingleTickerProviderStateMixin {
  late final AnimationController cyberPulse;
  String updateStatus = 'جاري فحص التحديثات...';
  bool checkingUpdate = false, downloadingUpdate = false, updateAvailable = false;
  String? latestReleaseTag, latestZipUrl, latestHashUrl;
  final task = TextEditingController();
  final scroll = ScrollController();
  final logs = <String>[];
  Process? session;
  StreamSubscription<String>? outSub, errSub;
  bool checking = true, installed = false, installing = false, starting = false;
  bool localLoading = false;
  String providerMode = 'local';
  List<String> localModels = [];
  String? selectedLocalModel;
  String localStatus = 'جاري فحص Ollama المحلي...';
  double progress = 0;
  String status = 'جاري فحص تثبيت FreeFall...';
  String? launcherPath;
  String? driveLauncherPath;
  String executionMode = 'dry-run';
  bool enablingDrive = false;
  HttpServer? bridgeServer;
  String bridgeToken = '';
  String bridgeStatus = 'جاري تشغيل الجسر المحلي...';
  bool bridgeTaskPending = false;
  String bridgeTaskId = '';
  String bridgeTaskState = 'idle';
  String bridgeTaskMessage = 'لا توجد مهمة واردة.';
  bool get windows => Platform.isWindows;
  String get programFiles => Platform.environment['ProgramFiles'] ?? r'C:\Program Files';

  @override void initState() {
    super.initState();
    cyberPulse = AnimationController(vsync: this, duration: const Duration(seconds: 5))..repeat(reverse: true);
    checkInstall();
    startLocalBridge();
    refreshLocalModels();
    checkForUpdates();
  }
  @override void dispose() { bridgeServer?.close(force: true); cyberPulse.dispose(); task.dispose(); scroll.dispose(); outSub?.cancel(); errSub?.cancel(); super.dispose(); }

  String _newBridgeToken() {
    final random = math.Random.secure();
    return List.generate(32, (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
  }

  Future<void> startLocalBridge() async {
    if (!windows || bridgeServer != null) return;
    bridgeToken = _newBridgeToken();
    try {
      bridgeServer = await HttpServer.bind(InternetAddress.loopbackIPv4, 8765, shared: false);
      if (!mounted) return;
      setState(() => bridgeStatus = 'متصل محليًا على 127.0.0.1:8765');
      bridgeServer!.listen(_handleBridgeRequest, onError: (Object error) {
        if (mounted) setState(() => bridgeStatus = 'خطأ في الجسر المحلي: $error');
      });
      addLog('تم تشغيل الجسر المحلي. لا يقبل اتصالات من خارج هذا الجهاز.');
    } catch (error) {
      if (mounted) setState(() => bridgeStatus = 'تعذر تشغيل الجسر المحلي: $error');
    }
  }

  Future<void> _handleBridgeRequest(HttpRequest request) async {
    request.response.headers.contentType = ContentType.json;
    request.response.headers.set('Cache-Control', 'no-store');
    if (request.method == 'OPTIONS') {
      request.response.statusCode = HttpStatus.methodNotAllowed;
      await request.response.close();
      return;
    }
    final auth = request.headers.value(HttpHeaders.authorizationHeader) ?? '';
    if (auth != 'Bearer $bridgeToken') {
      request.response.statusCode = HttpStatus.unauthorized;
      request.response.write(jsonEncode({'ok': false, 'error': 'unauthorized'}));
      await request.response.close();
      return;
    }
    if (request.method == 'GET' && request.uri.path == '/status') {
      final state = bridgeTaskPending ? 'awaiting_or_running' : session != null ? 'running' : starting ? 'starting' : 'idle';
      request.response.write(jsonEncode({'ok': true, 'app': 'KHOFASH FREEFALL', 'installed': installed, 'sessionActive': session != null, 'taskPending': bridgeTaskPending, 'starting': starting, 'state': state, 'statusText': status, 'mode': executionMode, 'provider': providerMode, 'bridge': 'loopback-only', 'checkedAt': DateTime.now().toUtc().toIso8601String()}));
      await request.response.close();
      return;
    }
    if (request.method == 'GET' && request.uri.path == '/logs') {
      request.response.write(jsonEncode({'ok': true, 'count': math.min(logs.length, 50), 'lines': logs.length <= 50 ? logs : logs.sublist(logs.length - 50), 'state': bridgeTaskPending ? 'awaiting_or_running' : session != null ? 'running' : starting ? 'starting' : 'idle'}));
      await request.response.close();
      return;
    }

    if (request.method == 'GET' && request.uri.path == '/result') {
      request.response.write(jsonEncode({
        'ok': true,
        'taskId': bridgeTaskId,
        'taskState': bridgeTaskState,
        'message': bridgeTaskMessage,
        'statusText': status,
        'lines': logs.length <= 100 ? logs : logs.sublist(logs.length - 100),
        'checkedAt': DateTime.now().toUtc().toIso8601String(),
      }));
      await request.response.close();
      return;
    }
    if (request.method == 'POST' && request.uri.path == '/stop') {
      if (session == null) {
        request.response.statusCode = HttpStatus.conflict;
        request.response.write(jsonEncode({'ok': false, 'error': 'no_active_session'}));
        await request.response.close();
        return;
      }
      request.response.statusCode = HttpStatus.accepted;
      request.response.write(jsonEncode({'ok': true, 'state': 'stopping'}));
      await request.response.close();
      addLog('وصل طلب إيقاف عبر الجسر المحلي.');
      unawaited(stopSession());
      return;
    }
    if (request.method == 'POST' && request.uri.path == '/task') {
      if (!installed || session != null || starting || bridgeTaskPending) {
        request.response.statusCode = HttpStatus.conflict;
        request.response.write(jsonEncode({'ok': false, 'error': 'app_not_ready_or_busy'}));
        await request.response.close();
        return;
      }
      try {
        final body = await utf8.decoder.bind(request).join();
        if (body.length > 16000) throw const FormatException('request_too_large');
        final data = jsonDecode(body) as Map<String, dynamic>;
        final value = (data['task'] ?? '').toString().trim();
        if (value.isEmpty || value.length > 4000) throw const FormatException('task_must_be_1_to_4000_chars');
        bridgeTaskPending = true;
        bridgeTaskId = 'task-${DateTime.now().toUtc().microsecondsSinceEpoch}';
        bridgeTaskState = 'awaiting_user_consent';
        bridgeTaskMessage = 'المهمة معروضة على الشاشة وتنتظر موافقتك.';
        task.text = value;
        request.response.statusCode = HttpStatus.accepted;
        request.response.write(jsonEncode({'ok': true, 'taskId': bridgeTaskId, 'state': bridgeTaskState}));
        await request.response.close();
        addLog('طلب وارد عبر الجسر المحلي؛ ينتظر موافقتك على الشاشة.');
        unawaited(sendTask().whenComplete(() {
          bridgeTaskPending = false;
          if (bridgeTaskState == 'awaiting_user_consent') {
            bridgeTaskState = 'cancelled';
            bridgeTaskMessage = 'تم إلغاء المهمة أو رفض الموافقة.';
          }
        }));
        return;
      } catch (error) {
        request.response.statusCode = HttpStatus.badRequest;
        request.response.write(jsonEncode({'ok': false, 'error': error.toString()}));
        await request.response.close();
        return;
      }
    }
    request.response.statusCode = HttpStatus.notFound;
    request.response.write(jsonEncode({'ok': false, 'error': 'not_found'}));
    await request.response.close();
  }

  Future<Map<String, dynamic>> latestRelease() async {
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 12);
    try {
      final request = await client.getUrl(Uri.parse('https://api.github.com/repos/mohanedtolba9-glitch/mashro3-saas/releases?per_page=100'));
      request.headers.set(HttpHeaders.acceptHeader, 'application/vnd.github+json');
      request.headers.set(HttpHeaders.userAgentHeader, 'KHOFASH-FREEFALL');
      final response = await request.close().timeout(const Duration(seconds: 15));
      if (response.statusCode != 200) throw Exception('GitHub releases API returned ${response.statusCode}');
      final releases = jsonDecode(await response.transform(utf8.decoder).join()) as List;
      final matches = releases.whereType<Map>().where((item) =>
        item['draft'] != true && item['prerelease'] != true &&
        (item['tag_name'] ?? '').toString().startsWith('launcher-1.0.')).toList();
      if (matches.isEmpty) throw Exception('لم يتم نشر إصدار KHOFASH FREEFALL بعد.');
      return Map<String, dynamic>.from(matches.first);
    } finally { client.close(force: true); }
  }

  Future<void> checkForUpdates() async {
    if (checkingUpdate || downloadingUpdate) return;
    setState(() { checkingUpdate = true; updateStatus = 'جاري فحص آخر إصدار...'; });
    try {
      final release = await latestRelease();
      final assets = (release['assets'] as List? ?? []).whereType<Map>().toList();
      String? zip, hash;
      for (final asset in assets) {
        final name = (asset['name'] ?? '').toString();
        if (name == 'KHOFASH-FREEFALL-Windows-x64.zip') zip = (asset['browser_download_url'] ?? '').toString();
        if (name == 'KHOFASH-FREEFALL-Windows-x64.zip.sha256') hash = (asset['browser_download_url'] ?? '').toString();
      }
      final tag = (release['tag_name'] ?? '').toString();
      if (zip == null || hash == null || tag.isEmpty) throw Exception('آخر إصدار لا يحتوي على ملفات التحديث المطلوبة.');
      final current = appReleaseTag;
      if (!mounted) return;
      setState(() {
        latestReleaseTag = tag;
        latestZipUrl = zip;
        latestHashUrl = hash;
        updateAvailable = tag != current;
        updateStatus = updateAvailable ? 'يتوفر تحديث جديد: $tag' : 'أنت تستخدم أحدث إصدار.';
      });
    } catch (error) {
      if (mounted) setState(() => updateStatus = 'تعذر فحص التحديثات: $error');
    } finally { if (mounted) setState(() => checkingUpdate = false); }
  }

  Future<String> downloadText(String url) async {
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 20);
    try {
      final request = await client.getUrl(Uri.parse(url));
      final response = await request.close().timeout(const Duration(seconds: 30));
      if (response.statusCode != 200) throw Exception('فشل تنزيل ملف التحقق.');
      return await response.transform(utf8.decoder).join();
    } finally { client.close(force: true); }
  }

  Future<void> downloadAndInstallUpdate() async {
    if (!windows || downloadingUpdate || !updateAvailable || latestZipUrl == null || latestHashUrl == null) return;
    setState(() { downloadingUpdate = true; updateStatus = 'جاري تنزيل التحديث والتحقق منه...'; });
    try {
      final root = Platform.environment['LOCALAPPDATA'] ?? Directory.systemTemp.path;
      final work = Directory('$root\\KHOFASH-FREEFALL-update');
      if (await work.exists()) await work.delete(recursive: true);
      await work.create(recursive: true);
      final zip = File('${work.path}\\update.zip');
      final client = HttpClient()..connectionTimeout = const Duration(seconds: 30);
      try {
        final req = await client.getUrl(Uri.parse(latestZipUrl!));
        final res = await req.close().timeout(const Duration(minutes: 5));
        if (res.statusCode != 200) throw Exception('فشل تنزيل حزمة التحديث.');
        await res.pipe(zip.openWrite());
      } finally { client.close(force: true); }
      final manifest = await downloadText(latestHashUrl!);
      final match = RegExp(r'([a-fA-F0-9]{64})').firstMatch(manifest);
      if (match == null) throw Exception('ملف التحقق غير صالح.');
      final actual = sha256.convert(await zip.readAsBytes()).toString();
      if (actual.toLowerCase() != match.group(1)!.toLowerCase()) {
        await work.delete(recursive: true);
        throw Exception('فشل التحقق من SHA-256؛ تم رفض التحديث.');
      }
      final exe = Platform.resolvedExecutable;
      final appDir = File(exe).parent.path;
      final script = File('${work.path}\\apply-update.ps1');
      final scriptText = r'''
param([int]$ProcessId, [string]$ZipPath, [string]$AppDir, [string]$ExeName, [string]$WorkDir)
$ErrorActionPreference = 'Stop'
$log = Join-Path $WorkDir 'update.log'
$backup = Join-Path $WorkDir 'backup'
$exePath = Join-Path $AppDir $ExeName
function Write-UpdateLog([string]$Message) {
  Add-Content -LiteralPath $log -Value ("{0} {1}" -f (Get-Date -Format o), $Message)
}
try {
  Write-UpdateLog 'Updater started; waiting for launcher to exit.'
  # The launcher may exit before this script starts. Polling avoids Wait-Process
  # failing when the PID has already disappeared.
  $deadline = (Get-Date).AddSeconds(90)
  while ((Get-Process -Id $ProcessId -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 400
  }
  if (Get-Process -Id $ProcessId -ErrorAction SilentlyContinue) {
    throw 'Launcher did not exit within 90 seconds; update cancelled.'
  }
  if (!(Test-Path -LiteralPath $ZipPath)) { throw 'Update ZIP was not found.' }
  $stage = Join-Path $WorkDir 'stage'
  if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
  Expand-Archive -LiteralPath $ZipPath -DestinationPath $stage -Force
  $stagedExe = Join-Path $stage $ExeName
  if (!(Test-Path -LiteralPath $stagedExe)) { throw "Updated executable missing: $ExeName" }
  if (Test-Path $backup) { Remove-Item $backup -Recurse -Force }
  New-Item -ItemType Directory -Path $backup | Out-Null
  Copy-Item -Path (Join-Path $AppDir '*') -Destination $backup -Recurse -Force
  try {
    Copy-Item -Path (Join-Path $stage '*') -Destination $AppDir -Recurse -Force
  } catch {
    Write-UpdateLog ("Copy failed; restoring backup: " + $_.Exception.Message)
    Copy-Item -Path (Join-Path $backup '*') -Destination $AppDir -Recurse -Force
    throw
  }
  Write-UpdateLog 'Files copied. Starting updated launcher.'
  Start-Process -FilePath $exePath -WorkingDirectory $AppDir
  Start-Sleep -Seconds 6
  $processName = [IO.Path]::GetFileNameWithoutExtension($ExeName)
  if (!(Get-Process -Name $processName -ErrorAction SilentlyContinue)) {
    throw 'Updated launcher did not stay running; restoring previous version.'
  }
  Write-UpdateLog 'Update applied and launcher process verified.'
  Remove-Item $backup -Recurse -Force -ErrorAction SilentlyContinue
} catch {
  Write-UpdateLog ("UPDATE FAILED: " + $_.Exception.Message)
  if (Test-Path $backup) {
    try {
      Copy-Item -Path (Join-Path $backup '*') -Destination $AppDir -Recurse -Force
      Write-UpdateLog 'Previous version restored.'
      if (Test-Path $exePath) { Start-Process -FilePath $exePath -WorkingDirectory $AppDir }
    } catch {
      Write-UpdateLog ("ROLLBACK FAILED: " + $_.Exception.Message)
    }
  } elseif (Test-Path $exePath) {
    try { Start-Process -FilePath $exePath -WorkingDirectory $AppDir } catch {}
  }
}
''';
      await script.writeAsString(scriptText, flush: true);
      final exeName = File(exe).uri.pathSegments.last;
      await Process.start('powershell.exe', [
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script.path,
        '-ProcessId', '${pid}', '-ZipPath', zip.path, '-AppDir', appDir,
        '-ExeName', exeName, '-WorkDir', work.path,
      ], mode: ProcessStartMode.detached, runInShell: false);
      if (mounted) setState(() => updateStatus = 'تم التحقق من التحديث. سيُغلق التطبيق ويُعاد تشغيله؛ لو لم يفتح تلقائيًا راجع ملف update.log داخل مجلد KHOFASH-FREEFALL-update.');
      await Future<void>.delayed(const Duration(milliseconds: 700));
      exit(0);
    } catch (error) {
      if (mounted) setState(() { downloadingUpdate = false; updateStatus = 'فشل التحديث: $error'; });
    }
  }

  Future<void> checkInstall() async {
    if (!windows) {
      setState(() { checking = false; status = 'هذا الإصدار مخصص لنظام Windows 10/11.'; });
      return;
    }
    final paths = <String>['$programFiles\\Freefall\\bin\\freefall-windows.exe', r'C:\Program Files (x86)\Freefall\bin\freefall-windows.exe'];
    String? found;
    for (final path in paths) { if (await File(path).exists()) { found = path; break; } }
    String? drive;
    if (found != null) {
      final candidate = '${File(found).parent.path}\\\\freefall-windows-khofash.exe';
      if (await File(candidate).exists()) drive = candidate;
    }
    if (!mounted) return;
    setState(() {
      launcherPath = found;
      driveLauncherPath = drive;
      installed = found != null;
      if (drive == null && executionMode == 'drive') executionMode = 'dry-run';
      checking = false;
      status = installed ? 'FreeFall مثبت. اختر وضع التشغيل.' : 'FreeFall غير مثبت.';
    });
  }

  Future<void> refreshLocalModels() async {
    if (!windows || localLoading) return;
    setState(() { localLoading = true; localStatus = 'جاري الاتصال بـ Ollama...'; });
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 3);
    try {
      final request = await client.getUrl(Uri.parse('http://127.0.0.1:11434/api/tags'));
      final response = await request.close().timeout(const Duration(seconds: 4));
      if (response.statusCode != 200) throw Exception('Ollama لم يستجب بشكل صحيح.');
      final body = await response.transform(utf8.decoder).join();
      final data = jsonDecode(body) as Map<String, dynamic>;
      final models = ((data['models'] as List?) ?? [])
          .whereType<Map>()
          .map((item) => (item['name'] ?? '').toString())
          .where((name) => name.isNotEmpty)
          .toList();
      if (!mounted) return;
      setState(() {
        localModels = models;
        if (selectedLocalModel == null || !models.contains(selectedLocalModel)) {
          selectedLocalModel = models.isEmpty ? null : models.first;
        }
        localStatus = models.isEmpty
            ? 'Ollama شغال لكن مفيش موديلات متحمّلة.'
            : 'تم اكتشاف ${models.length} موديل محلي.';
      });
    } catch (_) {
      if (mounted) setState(() {
        localModels = [];
        selectedLocalModel = null;
        localStatus = 'Ollama غير متاح. ثبّته وشغّله ثم اضغط تحديث الموديلات.';
      });
    } finally {
      client.close(force: true);
      if (mounted) setState(() => localLoading = false);
    }
  }

  Future<void> openOllamaDownload() async {
    if (windows) {
      await Process.start('explorer.exe', ['https://ollama.com/download/windows'], mode: ProcessStartMode.detached);
    }
  }

  void addLog(String line) {
    if (!mounted || line.trim().isEmpty) return;
    setState(() { logs.add(line); if (logs.length > 150) logs.removeRange(0, logs.length - 150); });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (scroll.hasClients) scroll.jumpTo(scroll.position.maxScrollExtent);
    });
  }

  Future<String> getManifest(HttpClient client) async {
    final request = await client.getUrl(Uri.parse(manifestUrl));
    request.followRedirects = true;
    final response = await request.close();
    if (response.statusCode != 200) throw Exception('تعذر جلب ملف التحقق الرسمي.');
    return response.transform(utf8.decoder).join();
  }

  String expectedHash(String manifest) {
    for (final line in const LineSplitter().convert(manifest)) {
      final match = RegExp(r'^([a-fA-F0-9]{64})\s+\*?(.+?)\s*$').firstMatch(line.trim());
      if (match != null && match.group(2) == msiName) return match.group(1)!.toLowerCase();
    }
    throw Exception('بصمة نسخة Windows غير موجودة في ملف التحقق.');
  }

  Future<void> installFreefall() async {
    if (!windows || installing) return;
    setState(() { installing = true; progress = 0; status = 'جاري تنزيل المثبت الرسمي...'; });
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 30);
    try {
      final expected = expectedHash(await getManifest(client));
      final root = Platform.environment['LOCALAPPDATA'] ?? Directory.systemTemp.path;
      final dir = Directory('$root\\KHOFASH FREEFALL');
      await dir.create(recursive: true);
      final file = File('${dir.path}\\$msiName');
      final request = await client.getUrl(Uri.parse(msiUrl));
      request.followRedirects = true;
      final response = await request.close();
      if (response.statusCode != 200) throw Exception('تعذر تنزيل مثبت FreeFall.');
      final total = response.contentLength;
      var received = 0;
      final sink = file.openWrite();
      try {
        await for (final chunk in response) {
          sink.add(chunk);
          received += chunk.length;
          if (mounted && total > 0) setState(() => progress = received / total);
        }
        await sink.flush();
      } finally { await sink.close(); }
      final actual = sha256.convert(await file.readAsBytes()).toString();
      if (actual.toLowerCase() != expected) {
        await file.delete();
        throw Exception('فشل التحقق من بصمة المثبت وتم حذف الملف.');
      }
      addLog('تم التحقق من بصمة SHA-256 للملف الرسمي.');
      setState(() => status = 'تم التحقق. أكمل التثبيت في نافذة Windows.');
      await Process.start('msiexec.exe', ['/i', file.path], mode: ProcessStartMode.detached);
      addLog('تم فتح مثبت FreeFall. وافق على التثبيت بنفسك.');
    } catch (error) {
      addLog('خطأ: ${error.toString().replaceFirst('Exception: ', '')}');
      if (mounted) setState(() => status = 'تعذر إكمال التثبيت.');
    } finally {
      client.close(force: true);
      if (mounted) setState(() => installing = false);
    }
  }

  Future<void> startSession() async {
    await sendTask();
  }

  Future<void> installDriveClient() async {
    if (!windows || !installed || enablingDrive || launcherPath == null) return;
    final source = File(Platform.resolvedExecutable).parent.path + r'\\freefall-windows-khofash.exe';
    if (!await File(source).exists()) {
      addLog('ملف محرك التحكم غير موجود في حزمة التطبيق الحالية. حدّث KHOFASH FREEFALL أولًا.');
      return;
    }
    final target = File(launcherPath!).parent.path + r'\\freefall-windows-khofash.exe';
    final marker = '${Directory.systemTemp.path}\\khofash-drive-install-${pid}.txt';
    final script = File('${Directory.systemTemp.path}\\khofash-drive-install-${pid}.ps1');
    String psQuote(String value) => "'${value.replaceAll("'", "''")}'";
    final body = r'''
$ErrorActionPreference = 'Stop'
$source = __SOURCE__
$target = __TARGET__
$marker = __MARKER__
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Start-Process -FilePath powershell.exe -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
  exit
}
try {
  Copy-Item -LiteralPath $source -Destination $target -Force
  $sourceHash = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash
  $targetHash = (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash
  if ($sourceHash -ne $targetHash) { throw 'SHA-256 verification failed after installation.' }
  Set-Content -LiteralPath $marker -Value 'OK' -NoNewline
} catch {
  Set-Content -LiteralPath $marker -Value $_.Exception.Message
  exit 1
}
'''
        .replaceAll('__SOURCE__', psQuote(source))
        .replaceAll('__TARGET__', psQuote(target))
        .replaceAll('__MARKER__', psQuote(marker));
    setState(() { enablingDrive = true; status = 'بانتظار موافقتك على نافذة صلاحيات Windows...'; });
    try {
      final markerFile = File(marker);
      if (await markerFile.exists()) await markerFile.delete();
      await script.writeAsString(body, flush: true);
      await Process.start('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script.path], runInShell: false);
      String? result;
      for (var i = 0; i < 120; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 500));
        if (await markerFile.exists()) { result = await markerFile.readAsString(); break; }
      }
      if (result != 'OK') throw Exception(result ?? 'لم تكتمل موافقة Windows على التفعيل.');
      if (!mounted) return;
      setState(() {
        driveLauncherPath = target;
        executionMode = 'drive';
        status = 'تم تفعيل محرك التحكم الكامل. سيظل الإيقاف الفوري متاحًا.';
      });
      addLog('تم تثبيت محرك Windows المعدّل والتحقق من بصمته.');
    } catch (error) {
      if (mounted) setState(() => status = 'تعذر تفعيل محرك التحكم: $error');
    } finally {
      try { await script.delete(); } catch (_) {}
      try { await File(marker).delete(); } catch (_) {}
      if (mounted) setState(() => enablingDrive = false);
    }
  }

  Future<bool> confirmTaskConsent() async {
    final provider = providerMode == 'local'
        ? 'Ollama المحلي على هذا الجهاز (${selectedLocalModel ?? 'بدون موديل محدد'})'
        : 'OpenRouter ومزود النموذج السحابي المحدد في إعداداتك';
    final drive = executionMode == 'drive';
    final accepted = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (context) => AlertDialog(
        title: Text(drive ? 'السماح بالتحكم في Windows' : 'موافقة قبل تشغيل المعاينة'),
        content: Text(
          'سيتم التقاط الشاشة وإرسال الصور والنص الذي تكتبه إلى: $provider. '
          '${drive ? 'في وضع التحكم، يمكن للوكيل تحريك الماوس والكتابة وفتح التطبيقات والتصفح. إدخال المستخدم يوقف تنفيذ الوكيل، واضغط Esc مرتين لإيقاف الجلسة.' : 'وضع المعاينة لا ينفذ نقرات أو كتابة.'} '
          'لا تدخل كلمات مرور أو بيانات حساسة. الأوامر التي تتطلب تأكيدًا أمنيًا ستظل مرفوضة تلقائيًا.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('إلغاء')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('أوافق وأبدأ')),
        ],
      ),
    );
    return accepted == true;
  }


  Future<void> sendTask() async {
    if (!windows || !installed || session != null) return;
    final value = task.text.trim();
    if (value.isEmpty || launcherPath == null) return;
    if (executionMode == 'drive' && driveLauncherPath == null) {
      addLog('فعّل محرك التحكم أولًا من لوحة التحكم.');
      return;
    }
    final consent = await confirmTaskConsent();
    if (!consent || !mounted) {
      if (bridgeTaskPending) {
        bridgeTaskState = 'cancelled';
        bridgeTaskMessage = 'تم رفض موافقة التشغيل.';
      }
      return;
    }
    if (bridgeTaskPending) {
      bridgeTaskState = 'running';
      bridgeTaskMessage = 'تمت الموافقة وبدأ FreeFall تنفيذ المهمة.';
    }
    setState(() { starting = true; status = executionMode == 'drive' ? 'جاري بدء التحكم في سطح المكتب...' : 'جاري تشغيل المعاينة...'; });
    task.clear();
    addLog('أنت: $value');
    try {
      final environment = Map<String, String>.from(Platform.environment);
      if (providerMode == 'local') {
        final model = selectedLocalModel;
        if (model == null || !localModels.contains(model)) {
          throw Exception('اختار موديل Ollama محلي بعد تحديث القائمة.');
        }
        // FreeFall reads these supported FREEFALL_* config overrides.
        // The planner stays on this PC; local heuristics handle decisions.
        environment['FREEFALL_PROVIDER'] = 'ollama:$model';
        environment['FREEFALL_DECIDER'] = 'local';
        environment['FREEFALL_OLLAMA_BASE_URL'] = 'http://127.0.0.1:11434/v1';
      } else {
        environment.remove('FREEFALL_PROVIDER');
        environment.remove('FREEFALL_DECIDER');
        environment.remove('FREEFALL_OLLAMA_BASE_URL');
      }
      final executable = executionMode == 'drive' ? driveLauncherPath! : launcherPath!;
      if (executionMode == 'drive') {
        environment['KHOFASH_DRIVE_CONSENT'] = '1';
      } else {
        environment.remove('KHOFASH_DRIVE_CONSENT');
      }
      final process = await Process.start(
        executable,
        ['--mode', executionMode, '--yes', '--text', value],
        workingDirectory: File(executable).parent.path,
        environment: environment,
        runInShell: false,
      );
      session = process;
      outSub = process.stdout.transform(utf8.decoder).transform(const LineSplitter()).listen(addLog);
      errSub = process.stderr.transform(utf8.decoder).transform(const LineSplitter()).listen((line) => addLog('تنبيه: $line'));
      if (mounted) setState(() { starting = false; status = 'طلب المعاينة قيد التشغيل.'; });
      addLog(executionMode == 'drive' ? 'تم تشغيل محرك KHOFASH للتحكم بسطح المكتب.' : 'تم تشغيل FreeFall بوضع Dry Run.');
      final code = await process.exitCode;
      await outSub?.cancel();
      await errSub?.cancel();
      if (!mounted) return;
      setState(() {
        session = null;
        status = code == 0 ? 'انتهى طلب المعاينة بنجاح.' : 'انتهى الطلب برمز $code. راجع السجل.';
      });
      addLog('انتهى الطلب. Exit code: $code');
      if (bridgeTaskPending) {
        bridgeTaskState = code == 0 ? 'completed' : 'failed';
        bridgeTaskMessage = code == 0 ? 'انتهت المهمة بنجاح.' : 'انتهت المهمة بخطأ. راجع السجل.';
      }
    } catch (error) {
      if (!mounted) return;
      setState(() { session = null; starting = false; status = 'تعذر تشغيل طلب FreeFall.'; });
      addLog('خطأ تشغيل: $error');
      if (bridgeTaskPending) {
        bridgeTaskState = 'failed';
        bridgeTaskMessage = 'تعذر تشغيل المهمة: $error';
      }
    }
  }

  Future<void> stopSession() async {
    final process = session;
    if (process == null) return;
    try {
      await Process.run('taskkill', ['/PID', '${process.pid}', '/T', '/F']);
    } catch (_) { process.kill(); }
    await outSub?.cancel();
    await errSub?.cancel();
    if (!mounted) return;
    setState(() { session = null; status = 'تم إيقاف طلب المعاينة.'; });
    addLog('تم إنهاء عملية المعاينة والعمليات التابعة لها.');
  }

  Future<void> openRelease() async {
    if (windows) {
      await Process.start('explorer.exe', ['https://github.com/walidboulanouar/freefall/releases/latest'], mode: ProcessStartMode.detached);
    }
  }

  @override
  Widget build(BuildContext context) {
    final active = session != null;
    return Scaffold(
      body: Stack(
        children: [
          Positioned.fill(
            child: AnimatedBuilder(
              animation: cyberPulse,
              builder: (context, _) => DecoratedBox(
                decoration: BoxDecoration(
                  gradient: RadialGradient(
                    center: Alignment(cyberPulse.value * .55 - .3, -.8),
                    radius: 1.35,
                    colors: [
                      purple.withValues(alpha: .075 + cyberPulse.value * .035),
                      const Color(0xFF090711),
                      const Color(0xFF06050B),
                    ],
                  ),
                ),
              ),
            ),
          ),
          SafeArea(
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 1120),
                child: Padding(
                  padding: const EdgeInsets.all(22),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      header(),
                      const SizedBox(height: 18),
                      privacyNotice(),
                      const SizedBox(height: 16),
                      Expanded(
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Expanded(flex: 7, child: console(active)),
                            const SizedBox(width: 14),
                            SizedBox(width: 290, child: controls(active)),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget header() => AnimatedBuilder(animation: cyberPulse, builder: (context, _) => Row(children: [
    Container(width: 58, height: 58, decoration: BoxDecoration(
      color: purple.withValues(alpha: .12), borderRadius: BorderRadius.circular(18),
      border: Border.all(color: purple.withValues(alpha: .3 + cyberPulse.value * .4))),
      child: const Icon(Icons.nightlight_round, size: 32, color: purple)),
    const SizedBox(width: 14),
    const Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('KHOFASH FREEFALL', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w900, letterSpacing: 1.3)),
      SizedBox(height: 4), Text('مركز تشغيل FreeFall على Windows', style: TextStyle(color: Colors.white60)),
    ])),
    Container(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(color: purple.withValues(alpha: .1), borderRadius: BorderRadius.circular(30), border: Border.all(color: purple.withValues(alpha: .35))),
      child: Text(checking ? 'فحص...' : (session != null ? 'يعمل' : installed ? 'مثبت' : 'غير مثبت'), style: const TextStyle(color: purple, fontWeight: FontWeight.bold))),
  ]));

  Widget privacyNotice() => Card(child: Padding(padding: const EdgeInsets.all(15), child: const Row(
    crossAxisAlignment: CrossAxisAlignment.start, children: [
      Icon(Icons.info_outline, color: purple), SizedBox(width: 10),
      Expanded(child: Text('تنبيه الخصوصية: قد يرسل FreeFall لقطات من الشاشة، وقد يرسل الصوت عند تفعيل ميزات الصوت، إلى مزود النموذج الذي تختاره. اقرأ شاشة الموافقة داخل FreeFall. نسخة Windows تجريبية، والوضع الافتراضي Dry Run للمعاينة فقط.',
        style: TextStyle(color: Colors.white70, height: 1.5))),
    ],
  )));

  Widget console(bool active) => Card(child: Padding(padding: const EdgeInsets.all(15), child: Column(
    crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        const Icon(Icons.terminal, color: purple), const SizedBox(width: 8),
        const Expanded(child: Text('سجل التشغيل', style: TextStyle(fontWeight: FontWeight.bold))),
        IconButton(tooltip: 'مسح السجل', onPressed: () => setState(logs.clear), icon: const Icon(Icons.delete_sweep_outlined)),
      ]),
      const Divider(color: Colors.white12),
      Expanded(child: Container(
        decoration: BoxDecoration(color: Colors.black.withValues(alpha: .28), borderRadius: BorderRadius.circular(12)),
        padding: const EdgeInsets.all(11),
        child: logs.isEmpty ? const Center(child: Text('سجل التشغيل هيظهر هنا', style: TextStyle(color: Colors.white38)))
          : ListView.builder(controller: scroll, itemCount: logs.length, itemBuilder: (context, index) => Padding(
              padding: const EdgeInsets.only(bottom: 7),
              child: SelectableText(logs[index], style: const TextStyle(fontFamily: 'Consolas', fontSize: 12, color: Colors.white70)))),
      )),
      const SizedBox(height: 10),
      Row(children: [
        Expanded(child: TextField(controller: task, enabled: installed && !active && !starting && (providerMode == 'openrouter' || selectedLocalModel != null), onSubmitted: (_) => sendTask(),
          decoration: const InputDecoration(hintText: 'اكتب طلبًا للمعاينة...', prefixIcon: Icon(Icons.chat_bubble_outline)))),
        const SizedBox(width: 8),
        FilledButton(onPressed: installed && !active && !starting && (providerMode == 'openrouter' || selectedLocalModel != null) ? sendTask : null,
          style: FilledButton.styleFrom(backgroundColor: purple, foregroundColor: const Color(0xFF160E22), minimumSize: const Size(52, 52)),
          child: const Icon(Icons.send_rounded)),
      ]),
    ],
  )));

  Widget providerSettings() => Container(
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(
      color: Colors.black.withValues(alpha: .2),
      borderRadius: BorderRadius.circular(13),
      border: Border.all(color: purple.withValues(alpha: .22)),
    ),
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const Text('مزود الذكاء الاصطناعي', style: TextStyle(fontWeight: FontWeight.w700)),
      const SizedBox(height: 9),
      DropdownButtonFormField<String>(
        value: providerMode,
        isExpanded: true,
        decoration: const InputDecoration(isDense: true, border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 10)),
        items: const [
          DropdownMenuItem(value: 'local', child: Text('محلي — Ollama')),
          DropdownMenuItem(value: 'openrouter', child: Text('OpenRouter — يحتاج رصيد')),
        ],
        onChanged: (value) {
          if (value != null) setState(() => providerMode = value);
        },
      ),
      if (providerMode == 'local') ...[
        const SizedBox(height: 9),
        DropdownButtonFormField<String>(
          value: selectedLocalModel,
          isExpanded: true,
          decoration: const InputDecoration(isDense: true, labelText: 'الموديل المحلي', border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 10)),
          hint: const Text('مفيش موديلات مكتشفة'),
          items: localModels.map((model) => DropdownMenuItem(value: model, child: Text(model, overflow: TextOverflow.ellipsis))).toList(),
          onChanged: (value) => setState(() => selectedLocalModel = value),
        ),
        const SizedBox(height: 7),
        Row(children: [
          Expanded(child: Text(localStatus, style: const TextStyle(color: Colors.white60, fontSize: 11))),
          IconButton(
            tooltip: 'تحديث الموديلات',
            visualDensity: VisualDensity.compact,
            onPressed: localLoading ? null : refreshLocalModels,
            icon: localLoading ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.refresh, color: purple),
          ),
        ]),
        if (localModels.isEmpty) TextButton.icon(
          onPressed: openOllamaDownload,
          icon: const Icon(Icons.download_outlined, size: 17),
          label: const Text('تنزيل Ollama'),
          style: TextButton.styleFrom(foregroundColor: purple, alignment: Alignment.centerLeft),
        ),
        const Text('الموديل لازم يكون مثبتًا محليًا ويدعم الصور؛ FreeFall يرسل له لقطات الشاشة أثناء التشغيل.', style: TextStyle(color: Colors.white54, fontSize: 10, height: 1.4)),
      ] else
        const Text('سيستخدم مفتاح OPENROUTER_API_KEY الموجود على جهازك. قد يتطلب رصيدًا مدفوعًا.', style: TextStyle(color: Colors.white60, fontSize: 11, height: 1.4)),
    ]),
  );

  Widget controls(bool active) => SingleChildScrollView(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
    Card(child: Padding(padding: const EdgeInsets.all(15), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const Text('التحكم', style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold)), const SizedBox(height: 14),
      providerSettings(),
      const SizedBox(height: 12),
      const Text('وضع التشغيل', style: TextStyle(fontWeight: FontWeight.w600)),
      const SizedBox(height: 7),
      DropdownButtonFormField<String>(
        value: executionMode,
        decoration: const InputDecoration(isDense: true, border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 10)),
        items: [
          const DropdownMenuItem(value: 'dry-run', child: Text('معاينة فقط — بدون نقر أو كتابة')),
          if (driveLauncherPath != null) const DropdownMenuItem(value: 'drive', child: Text('تحكم كامل بسطح المكتب')),
        ],
        onChanged: starting || active ? null : (value) => setState(() => executionMode = value ?? 'dry-run'),
      ),
      if (installed && driveLauncherPath == null) ...[
        const SizedBox(height: 7),
        OutlinedButton.icon(
          onPressed: enablingDrive ? null : installDriveClient,
          icon: enablingDrive ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.desktop_windows_outlined),
          label: Text(enablingDrive ? 'جاري التفعيل...' : 'تفعيل التحكم الكامل'),
          style: OutlinedButton.styleFrom(foregroundColor: purple),
        ),
        const Text('يتطلب موافقة Windows على نسخ محرك التحكم إلى مجلد FreeFall.', style: TextStyle(color: Colors.white54, fontSize: 10)),
      ],
      const SizedBox(height: 12),
      Container(
        padding: const EdgeInsets.all(11),
        decoration: BoxDecoration(color: purple.withValues(alpha: .07), borderRadius: BorderRadius.circular(12), border: Border.all(color: purple.withValues(alpha: .25))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            const Icon(Icons.system_update_alt, color: purple, size: 18),
            const SizedBox(width: 7),
            const Expanded(child: Text('تحديث التطبيق', style: TextStyle(fontWeight: FontWeight.bold))),
            IconButton(tooltip: 'فحص التحديثات', visualDensity: VisualDensity.compact, onPressed: checkingUpdate || downloadingUpdate ? null : checkForUpdates, icon: const Icon(Icons.refresh, color: purple, size: 19)),
          ]),
          Text(updateStatus, style: const TextStyle(color: Colors.white60, fontSize: 11, height: 1.4)),
          if (updateAvailable) ...[
            const SizedBox(height: 8),
            FilledButton.icon(
              onPressed: downloadingUpdate ? null : downloadAndInstallUpdate,
              icon: downloadingUpdate ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.download),
              label: Text(downloadingUpdate ? 'جاري التحديث...' : 'تنزيل وتثبيت التحديث'),
              style: FilledButton.styleFrom(backgroundColor: purple, foregroundColor: const Color(0xFF160E22)),
            ),
          ],
        ]),
      ),
      const SizedBox(height: 12),
      Container(
        padding: const EdgeInsets.all(11),
        decoration: BoxDecoration(color: Colors.black.withValues(alpha: .2), borderRadius: BorderRadius.circular(12), border: Border.all(color: purple.withValues(alpha: .25))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Text('KHOFASH BRAIN BRIDGE', style: TextStyle(fontWeight: FontWeight.bold)),
          const SizedBox(height: 6),
          Text(bridgeStatus, style: const TextStyle(color: Colors.white60, fontSize: 11)),
          const SizedBox(height: 5),
          const SelectableText('http://127.0.0.1:8765', style: TextStyle(fontFamily: 'Consolas', fontSize: 11)),
          const SizedBox(height: 5),
          const Text('مفتاح محلي مؤقت — لا تشاركه مع أي شخص:', style: TextStyle(color: Colors.white54, fontSize: 10)),
          SelectableText(bridgeToken.isEmpty ? 'غير متاح' : bridgeToken, style: const TextStyle(fontFamily: 'Consolas', fontSize: 10, color: purple)),
          const SizedBox(height: 5),
          const Text('الجسر محصور على هذا الجهاز فقط. أي مهمة واردة ستتطلب موافقتك من نافذة التطبيق.', style: TextStyle(color: Colors.white54, fontSize: 10, height: 1.4)),
        ]),
      ),
      const SizedBox(height: 12),
      if (!installed) FilledButton.icon(
        onPressed: checking || installing ? null : installFreefall,
        icon: installing ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.download_rounded),
        label: Text(installing ? 'جاري التنزيل...' : 'تثبيت FreeFall'),
        style: FilledButton.styleFrom(backgroundColor: purple, foregroundColor: const Color(0xFF160E22), padding: const EdgeInsets.symmetric(vertical: 14))),
      if (installing) ...[
        const SizedBox(height: 10), LinearProgressIndicator(value: progress == 0 ? null : progress), const SizedBox(height: 5),
        Text(progress > 0 ? '${(progress * 100).toStringAsFixed(0)}%' : 'جاري الاتصال...', textAlign: TextAlign.end, style: const TextStyle(color: Colors.white54, fontSize: 12)),
      ],
      if (installed && !active) OutlinedButton.icon(
        onPressed: checking || starting ? null : checkInstall,
        icon: const Icon(Icons.check_circle_outline),
        label: const Text('إعادة فحص التثبيت'),
        style: OutlinedButton.styleFrom(foregroundColor: purple, padding: const EdgeInsets.symmetric(vertical: 14))),
      if (active) FilledButton.icon(onPressed: stopSession, icon: const Icon(Icons.stop_rounded), label: const Text('إيقاف المعاينة'),
        style: FilledButton.styleFrom(backgroundColor: const Color(0xFF512A39), foregroundColor: Colors.white, padding: const EdgeInsets.symmetric(vertical: 14))),
      const SizedBox(height: 9),
      OutlinedButton.icon(onPressed: openRelease, icon: const Icon(Icons.open_in_new), label: const Text('صفحة الإصدارات')),
      const SizedBox(height: 10), Text(status, style: const TextStyle(color: Colors.white60, height: 1.4, fontSize: 12)),
    ]))),
    Card(child: Padding(padding: const EdgeInsets.all(15), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: const [
      Text('ملاحظات', style: TextStyle(fontWeight: FontWeight.bold)), SizedBox(height: 12),
      Hint(icon: Icons.keyboard, text: 'اضغط Esc مرتين لإيقاف المهمة الحالية.'),
      Hint(icon: Icons.visibility_outlined, text: 'ابدأ بالمعاينة قبل الاعتماد على النتائج.'),
      Hint(icon: Icons.lock_outline, text: 'لا تدخل كلمات مرور أو بيانات حساسة.'),
    ]))),
    const Spacer(),
    const Text('KHOFASH • AUTO UPDATE', textAlign: TextAlign.center, style: TextStyle(color: Colors.white30, letterSpacing: 1.1, fontSize: 11)),
  ]));
}

class Hint extends StatelessWidget {
  const Hint({super.key, required this.icon, required this.text});
  final IconData icon;
  final String text;
  @override Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Icon(icon, size: 17, color: purple), const SizedBox(width: 9),
      Expanded(child: Text(text, style: const TextStyle(color: Colors.white60, height: 1.35, fontSize: 12))),
    ]),
  );
}
