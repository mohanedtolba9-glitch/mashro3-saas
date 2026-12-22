import 'dart:async';
import 'dart:convert';
import 'dart:io';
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
  bool get windows => Platform.isWindows;
  String get programFiles => Platform.environment['ProgramFiles'] ?? r'C:\Program Files';

  @override void initState() {
    super.initState();
    cyberPulse = AnimationController(vsync: this, duration: const Duration(seconds: 5))..repeat(reverse: true);
    checkInstall();
    refreshLocalModels();
    checkForUpdates();
  }
  @override void dispose() { cyberPulse.dispose(); task.dispose(); scroll.dispose(); outSub?.cancel(); errSub?.cancel(); super.dispose(); }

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
      return response.transform(utf8.decoder).join();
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
try {
  Wait-Process -Id $ProcessId
  $stage = Join-Path $WorkDir 'stage'
  $backup = Join-Path $WorkDir 'backup'
  Expand-Archive -LiteralPath $ZipPath -DestinationPath $stage -Force
  if (!(Test-Path (Join-Path $stage $ExeName))) { throw 'Updated executable missing from package.' }
  if (Test-Path $backup) { Remove-Item $backup -Recurse -Force }
  New-Item -ItemType Directory -Path $backup | Out-Null
  Copy-Item -Path (Join-Path $AppDir '*') -Destination $backup -Recurse -Force
  try {
    Copy-Item -Path (Join-Path $stage '*') -Destination $AppDir -Recurse -Force
  } catch {
    Copy-Item -Path (Join-Path $backup '*') -Destination $AppDir -Recurse -Force
    throw
  }
  Start-Process -FilePath (Join-Path $AppDir $ExeName) -WorkingDirectory $AppDir
  Start-Sleep -Seconds 3
  Remove-Item $backup -Recurse -Force -ErrorAction SilentlyContinue
} catch {
  Add-Content -LiteralPath (Join-Path $WorkDir 'update-error.log') -Value $_
}
''';
      await script.writeAsString(scriptText, flush: true);
      final exeName = File(exe).uri.pathSegments.last;
      await Process.start('powershell.exe', [
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script.path,
        '-ProcessId', '${pid}', '-ZipPath', zip.path, '-AppDir', appDir,
        '-ExeName', exeName, '-WorkDir', work.path,
      ], mode: ProcessStartMode.detached, runInShell: false);
      if (mounted) setState(() => updateStatus = 'تم التحقق. سيُغلق التطبيق ويُعاد تشغيله لتطبيق التحديث.');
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
    if (!mounted) return;
    setState(() { launcherPath = found; installed = found != null; checking = false; status = installed ? 'FreeFall مثبت. اكتب طلبك لتشغيل معاينة.' : 'FreeFall غير مثبت.'; });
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

  Future<void> sendTask() async {
    if (!windows || !installed || session != null) return;
    final value = task.text.trim();
    if (value.isEmpty || launcherPath == null) return;
    setState(() { starting = true; status = 'جاري تشغيل طلب المعاينة...'; });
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
      final process = await Process.start(
        launcherPath!,
        ['--mode', 'dry-run', '--text', value],
        workingDirectory: File(launcherPath!).parent.path,
        environment: environment,
        runInShell: false,
      );
      session = process;
      outSub = process.stdout.transform(utf8.decoder).transform(const LineSplitter()).listen(addLog);
      errSub = process.stderr.transform(utf8.decoder).transform(const LineSplitter()).listen((line) => addLog('تنبيه: $line'));
      if (mounted) setState(() { starting = false; status = 'طلب المعاينة قيد التشغيل.'; });
      addLog('تم تشغيل عميل FreeFall الرسمي بوضع Dry Run.');
      final code = await process.exitCode;
      await outSub?.cancel();
      await errSub?.cancel();
      if (!mounted) return;
      setState(() {
        session = null;
        status = code == 0 ? 'انتهى طلب المعاينة بنجاح.' : 'انتهى الطلب برمز $code. راجع السجل.';
      });
      addLog('انتهى الطلب. Exit code: $code');
    } catch (error) {
      if (!mounted) return;
      setState(() { session = null; starting = false; status = 'تعذر تشغيل طلب FreeFall.'; });
      addLog('خطأ تشغيل: $error');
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
