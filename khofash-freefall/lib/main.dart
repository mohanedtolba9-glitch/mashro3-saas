import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';

const purple = Color(0xFFB78CFF);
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

class _LauncherPageState extends State<LauncherPage> {
  final task = TextEditingController();
  final scroll = ScrollController();
  final logs = <String>[];
  Process? session;
  StreamSubscription<String>? outSub, errSub;
  bool checking = true, installed = false, installing = false, starting = false;
  double progress = 0;
  String status = 'جاري فحص تثبيت FreeFall...';
  String? launcherPath;
  bool get windows => Platform.isWindows;
  String get programFiles => Platform.environment['ProgramFiles'] ?? r'C:\Program Files';

  @override void initState() { super.initState(); checkInstall(); }
  @override void dispose() { task.dispose(); scroll.dispose(); outSub?.cancel(); errSub?.cancel(); super.dispose(); }

  Future<void> checkInstall() async {
    if (!windows) {
      setState(() { checking = false; status = 'هذا الإصدار مخصص لنظام Windows 10/11.'; });
      return;
    }
    final paths = <String>['$programFiles\\Freefall\\freefall.cmd', r'C:\Program Files (x86)\Freefall\freefall.cmd'];
    String? found;
    for (final path in paths) { if (await File(path).exists()) { found = path; break; } }
    if (!mounted) return;
    setState(() { launcherPath = found; installed = found != null; checking = false; status = installed ? 'FreeFall مثبت وجاهز.' : 'FreeFall غير مثبت.'; });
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
    if (!windows || starting || session != null || launcherPath == null) return;
    setState(() { starting = true; status = 'جاري تشغيل FreeFall...'; });
    try {
      final process = await Process.start(
        'cmd.exe', ['/d', '/c', launcherPath!],
        workingDirectory: File(launcherPath!).parent.path,
        runInShell: false,
      );
      session = process;
      outSub = process.stdout.transform(utf8.decoder).transform(const LineSplitter()).listen(addLog);
      errSub = process.stderr.transform(utf8.decoder).transform(const LineSplitter()).listen((line) => addLog('تنبيه: $line'));
      process.exitCode.then((code) {
        if (!mounted) return;
        setState(() { session = null; status = code == 0 ? 'انتهت الجلسة.' : 'توقفت الجلسة برمز $code.'; });
      });
      if (!mounted) return;
      setState(() { starting = false; status = 'الجلسة جاهزة. اكتب طلبًا للمعاينة.'; });
      addLog('تم تشغيل FreeFall من المثبت الرسمي.');
      addLog('الوضع الافتراضي Dry Run: معاينة دون نقر أو كتابة.');
    } catch (error) {
      if (mounted) setState(() { starting = false; status = 'تعذر تشغيل FreeFall.'; });
      addLog('خطأ تشغيل: $error');
    }
  }

  Future<void> sendTask() async {
    final process = session;
    final value = task.text.trim();
    if (process == null || value.isEmpty) return;
    try {
      process.stdin.writeln(value);
      await process.stdin.flush();
      task.clear();
      addLog('أنت: $value');
    } catch (error) { addLog('تعذر إرسال الطلب: $error'); }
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
    setState(() { session = null; status = 'تم إيقاف واجهة الجلسة.'; });
    addLog('إذا ظلت نافذة FreeFall brain مفتوحة، أغلقها من شريط المهام.');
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
      body: SafeArea(child: Center(child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 1120),
        child: Padding(padding: const EdgeInsets.all(22), child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            header(), const SizedBox(height: 18), privacyNotice(), const SizedBox(height: 16),
            Expanded(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Expanded(flex: 7, child: console(active)),
              const SizedBox(width: 14),
              SizedBox(width: 290, child: controls(active)),
            ])),
          ],
        )),
      ))),
    );
  }

  Widget header() => Row(children: [
    Container(width: 58, height: 58, decoration: BoxDecoration(
      color: purple.withValues(alpha: .12), borderRadius: BorderRadius.circular(18),
      border: Border.all(color: purple.withValues(alpha: .45))),
      child: const Icon(Icons.nightlight_round, size: 32, color: purple)),
    const SizedBox(width: 14),
    const Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('KHOFASH FREEFALL', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w900, letterSpacing: 1.3)),
      SizedBox(height: 4), Text('مركز تشغيل FreeFall على Windows', style: TextStyle(color: Colors.white60)),
    ])),
    Container(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(color: purple.withValues(alpha: .1), borderRadius: BorderRadius.circular(30), border: Border.all(color: purple.withValues(alpha: .35))),
      child: Text(checking ? 'فحص...' : (session != null ? 'يعمل' : installed ? 'مثبت' : 'غير مثبت'), style: const TextStyle(color: purple, fontWeight: FontWeight.bold))),
  ]);

  Widget privacyNotice() => Card(child: Padding(padding: const EdgeInsets.all(15), child: const Row(
    crossAxisAlignment: CrossAxisAlignment.start, children: [
      Icon(Icons.info_outline, color: purple), SizedBox(width: 10),
      Expanded(child: Text('تنبيه الخصوصية: قد يرسل FreeFall لقطات من الشاشة والصوت إلى مزود نموذج الذكاء الاصطناعي الذي تختاره. اقرأ شاشة الموافقة داخل FreeFall. نسخة Windows تجريبية، والوضع الافتراضي Dry Run للمعاينة فقط.',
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
        Expanded(child: TextField(controller: task, enabled: active, onSubmitted: (_) => sendTask(),
          decoration: const InputDecoration(hintText: 'اكتب طلبًا للمعاينة...', prefixIcon: Icon(Icons.chat_bubble_outline)))),
        const SizedBox(width: 8),
        FilledButton(onPressed: active ? sendTask : null,
          style: FilledButton.styleFrom(backgroundColor: purple, foregroundColor: const Color(0xFF160E22), minimumSize: const Size(52, 52)),
          child: const Icon(Icons.send_rounded)),
      ]),
    ],
  )));

  Widget controls(bool active) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
    Card(child: Padding(padding: const EdgeInsets.all(15), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const Text('التحكم', style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold)), const SizedBox(height: 14),
      if (!installed) FilledButton.icon(
        onPressed: checking || installing ? null : installFreefall,
        icon: installing ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.download_rounded),
        label: Text(installing ? 'جاري التنزيل...' : 'تثبيت FreeFall'),
        style: FilledButton.styleFrom(backgroundColor: purple, foregroundColor: const Color(0xFF160E22), padding: const EdgeInsets.symmetric(vertical: 14))),
      if (installing) ...[
        const SizedBox(height: 10), LinearProgressIndicator(value: progress == 0 ? null : progress), const SizedBox(height: 5),
        Text(progress > 0 ? '${(progress * 100).toStringAsFixed(0)}%' : 'جاري الاتصال...', textAlign: TextAlign.end, style: const TextStyle(color: Colors.white54, fontSize: 12)),
      ],
      if (installed && !active) FilledButton.icon(
        onPressed: starting ? null : startSession,
        icon: starting ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.play_arrow_rounded),
        label: const Text('تشغيل FreeFall'),
        style: FilledButton.styleFrom(backgroundColor: purple, foregroundColor: const Color(0xFF160E22), padding: const EdgeInsets.symmetric(vertical: 14))),
      if (active) FilledButton.icon(onPressed: stopSession, icon: const Icon(Icons.stop_rounded), label: const Text('إيقاف الجلسة'),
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
    const Text('KHOFASH • 1.0.0', textAlign: TextAlign.center, style: TextStyle(color: Colors.white30, letterSpacing: 1.1, fontSize: 11)),
  ]);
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
