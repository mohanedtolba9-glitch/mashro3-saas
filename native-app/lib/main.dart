// ignore_for_file: prefer_interpolation_to_compose_strings, empty_catches, use_build_context_synchronously
import 'dart:async';
import 'dart:convert';
import 'dart:io';
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:url_launcher/url_launcher.dart';

const apiBase = 'https://mashro3-saas.pages.dev';
const appVersion = '1.0.3';
const storage = FlutterSecureStorage();

void main() => runApp(const KhofashApp());

class ThemePreset {
  final String name;
  final Color accent, background, surface;
  const ThemePreset(this.name,this.accent,this.background,this.surface);
}
const themePresets=<ThemePreset>[
  ThemePreset('برق الخفاش',Color(0xFF69D8FF),Color(0xFF070914),Color(0xFF15172B)),
  ThemePreset('البنفسجي السيبراني',Color(0xFFB78CFF),Color(0xFF0B0714),Color(0xFF1C1329)),
  ThemePreset('الأحمر الدموي',Color(0xFFFF657A),Color(0xFF12070B),Color(0xFF241018)),
  ThemePreset('الأخضر',Color(0xFF62D6A4),Color(0xFF06110E),Color(0xFF11231C)),
  ThemePreset('الأزرق الجليدي',Color(0xFF78CFFF),Color(0xFF06101A),Color(0xFF112333)),
  ThemePreset('الوردي',Color(0xFFFF91C8),Color(0xFF140914),Color(0xFF281528)),
];
const emblemIcons=<IconData>[Icons.shield_moon,Icons.nightlight_round,Icons.bolt,Icons.diamond,Icons.auto_awesome,Icons.stars];
final selectedThemeIndex=ValueNotifier<int>(0);
final selectedEmblemIndex=ValueNotifier<int>(0);

class KhofashApp extends StatelessWidget {
  const KhofashApp({super.key});
  @override
  Widget build(BuildContext context) => ValueListenableBuilder<int>(
    valueListenable:selectedThemeIndex,
    builder:(context,index,_){
      final preset=themePresets[index.clamp(0,themePresets.length-1).toInt()];
      return MaterialApp(
        title:'KHOFASH ADMIN',debugShowCheckedModeBanner:false,
        theme:ThemeData(
          brightness:Brightness.dark,
          scaffoldBackgroundColor:preset.background,
          colorScheme:ColorScheme.fromSeed(seedColor:preset.accent,brightness:Brightness.dark,surface:preset.surface),
          useMaterial3:true,
          cardTheme:CardThemeData(color:preset.surface.withValues(alpha:.88),elevation:12,shadowColor:preset.accent.withValues(alpha:.20),shape:RoundedRectangleBorder(borderRadius:BorderRadius.circular(22))),
          appBarTheme:AppBarTheme(backgroundColor:preset.background,foregroundColor:Colors.white,surfaceTintColor:Colors.transparent),
          inputDecorationTheme:InputDecorationTheme(filled:true,fillColor:preset.surface,border:OutlineInputBorder(borderRadius:BorderRadius.circular(13))),
        ),
        home:const AppGate(),
      );
    },
  );
}

class Api {
  static Future<Map<String,dynamic>> request(String path, {String method='GET', Map<String,dynamic>? body, String? cookie}) async {
    final uri = Uri.parse('$apiBase$path');
    final headers = <String,String>{'Accept':'application/json','Content-Type':'application/json'};
    if (cookie != null && cookie.isNotEmpty) headers['Cookie'] = cookie;
    final response = method == 'POST' ? await http.post(uri, headers: headers, body: jsonEncode(body ?? {})) : method == 'PATCH' ? await http.patch(uri, headers: headers, body: jsonEncode(body ?? {})) : method == 'DELETE' ? await http.delete(uri, headers: headers) : await http.get(uri, headers: headers);
    final raw = response.body.isEmpty ? <String,dynamic>{} : (jsonDecode(response.body) as Map<String,dynamic>);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw Exception(raw['error'] ?? 'HTTP ${response.statusCode}');
    }
    return raw;
  }
}

class AppGate extends StatefulWidget {
  const AppGate({super.key});
  @override State<AppGate> createState() => _AppGateState();
}
class _AppGateState extends State<AppGate> with WidgetsBindingObserver {
  String? cookie;
  bool loading = true, pinRequired = false;
  @override void initState() { super.initState(); WidgetsBinding.instance.addObserver(this); _restore(); }
  @override void dispose(){WidgetsBinding.instance.removeObserver(this);super.dispose();}
  @override void didChangeAppLifecycleState(AppLifecycleState state) async {if(state==AppLifecycleState.inactive||state==AppLifecycleState.paused){final pin=await storage.read(key:'app_pin');if(pin!=null&&mounted&&cookie!=null)setState(()=>pinRequired=true);}}
  Future<void> _restore() async {
    final saved = await storage.read(key:'admin_cookie');
    final pin = await storage.read(key:'app_pin');
    final savedTheme=int.tryParse((await storage.read(key:'app_theme_index'))??'0')??0;
    final themeMigrated=await storage.read(key:'app_electric_theme_migrated');
    final savedEmblem=int.tryParse((await storage.read(key:'app_emblem_index'))??'0')??0;
    selectedThemeIndex.value=themeMigrated=='1'?savedTheme.clamp(0,themePresets.length-1).toInt():0;
    if(themeMigrated!='1'){await storage.write(key:'app_theme_index',value:'0');await storage.write(key:'app_electric_theme_migrated',value:'1');}
    selectedEmblemIndex.value=savedEmblem.clamp(0,emblemIcons.length-1).toInt();
    if (saved != null) {
      try { await Api.request('/api/admin/auth/me', cookie:saved); cookie=saved; pinRequired=pin != null; }
      catch (_) { await storage.delete(key:'admin_cookie'); }
    }
    if (mounted) setState(()=>loading=false);
  }
  Future<void> _login(String email, String password, bool remember) async {
    final uri=Uri.parse('$apiBase/api/admin/auth/login');
    final response=await http.post(uri,headers:{'Content-Type':'application/json'},body:jsonEncode({'email':email,'password':password,'device_name':Platform.isIOS?'iPhone':Platform.isWindows?'Windows PC':'Admin device','device_platform':Platform.isIOS?'ios':Platform.isWindows?'windows':'other','remember':remember}));
    final data=jsonDecode(response.body);
    if(response.statusCode<200||response.statusCode>=300) throw Exception(data['error']??'تعذر تسجيل الدخول');
    final setCookie=response.headers['set-cookie'];
    if(setCookie==null) throw Exception('الخادم لم يُرجع جلسة دخول');
    final session=setCookie.split(';').first;
    if(remember) await storage.write(key:'admin_cookie',value:session);
    if(mounted) setState(() { cookie=session; });
  }
  @override Widget build(BuildContext context) {
    if(loading) return const Scaffold(body:Center(child:CircularProgressIndicator()));
    if(cookie==null) return LoginPage(onLogin:_login);
    if(pinRequired) return PinGate(onUnlock:(){setState(()=>pinRequired=false);});
    return AdminHome(cookie:cookie!, onLogout:() async {await storage.delete(key:'admin_cookie'); if(mounted)setState(()=>cookie=null);});
  }
}

class LoginPage extends StatefulWidget {
  final Future<void> Function(String,String,bool) onLogin;
  const LoginPage({super.key,required this.onLogin});
  @override State<LoginPage> createState()=>_LoginPageState();
}
class _LoginPageState extends State<LoginPage> {
  final email=TextEditingController(), password=TextEditingController();
  bool remember=true, busy=false, obscure=true, recoveryVisible=false, recoveryCodeSent=false, recoveryBusy=false;
  final recoveryCode=TextEditingController(), recoveryEmail=TextEditingController(), recoveryPassword=TextEditingController();
  String? error, recoveryMessage;
  @override void dispose(){email.dispose();password.dispose();recoveryCode.dispose();recoveryEmail.dispose();recoveryPassword.dispose();super.dispose();}
  Future<void> requestRecoveryCode() async {
    setState(()=>recoveryBusy=true);
    try{final r=await Api.request('/api/admin/auth/recovery/request',method:'POST',body:{});if(!mounted)return;setState(() { recoveryCodeSent=true; recoveryMessage=r['message']?.toString()??'تم إرسال كود التحقق إلى تيليجرام.'; });}
    catch(e){if(mounted)setState(()=>recoveryMessage=e.toString().replaceFirst('Exception: ',''));}
    if(mounted)setState(()=>recoveryBusy=false);
  }
  Future<void> resetAdminCredentials() async {
    setState(()=>recoveryBusy=true);
    try{
      final r=await Api.request('/api/admin/auth/recovery/reset',method:'POST',body:{'code':recoveryCode.text.trim(),'email':recoveryEmail.text.trim(),'password':recoveryPassword.text});
      if(!mounted)return;
      setState(() { email.text=recoveryEmail.text.trim(); password.text=recoveryPassword.text; recoveryVisible=false; recoveryCodeSent=false; recoveryMessage=r['message']?.toString()??'تم تحديث بيانات الإدارة. سجّل الدخول من جديد.'; });
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(r['message']?.toString()??'تم تحديث بيانات الإدارة. سجّل الدخول من جديد.')));
    }catch(e){if(mounted)setState(()=>recoveryMessage=e.toString().replaceFirst('Exception: ',''));}
    if(mounted)setState(()=>recoveryBusy=false);
  }
  Future<void> submit() async {
    setState(() { busy=true; error=null; });
    try { await widget.onLogin(email.text.trim(),password.text,remember); }
    catch(e){setState(()=>error=e.toString().replaceFirst('Exception: ',''));}
    if(mounted)setState(() { busy=false; });
  }
  @override Widget build(BuildContext context)=>Scaffold(body:Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:440),child:SingleChildScrollView(padding:const EdgeInsets.all(24),child:Column(mainAxisAlignment:MainAxisAlignment.center,crossAxisAlignment:CrossAxisAlignment.stretch,children:[
    const Icon(Icons.shield_moon_outlined,size:62,color:Color(0xFFD6AE6D)),
    const SizedBox(height:18),const Text('KHOFASH ADMIN',textAlign:TextAlign.center,style:TextStyle(fontSize:25,fontWeight:FontWeight.w900,letterSpacing:3)),
    const SizedBox(height:8),const Text('مركز التحكم الخاص بالمنصة',textAlign:TextAlign.center,style:TextStyle(color:Colors.white60)),
    const SizedBox(height:36),TextField(controller:email,keyboardType:TextInputType.emailAddress,decoration:const InputDecoration(labelText:'البريد الإلكتروني',prefixIcon:Icon(Icons.email_outlined),border:OutlineInputBorder())),
    const SizedBox(height:14),TextField(controller:password,obscureText:obscure,decoration:InputDecoration(labelText:'كلمة المرور',prefixIcon:const Icon(Icons.lock_outline),suffixIcon:IconButton(icon:Icon(obscure?Icons.visibility:Icons.visibility_off),onPressed:()=>setState(()=>obscure=!obscure)),border:const OutlineInputBorder())),
    CheckboxListTile(value:remember,onChanged:(v)=>setState(()=>remember=v??true),contentPadding:EdgeInsets.zero,title:const Text('حفظ تسجيل الدخول على هذا الجهاز')),
    if(error!=null) Padding(padding:const EdgeInsets.only(bottom:12),child:Text(error!,style:const TextStyle(color:Colors.redAccent))),
    FilledButton(onPressed:busy?null:submit,child:Padding(padding:const EdgeInsets.all(12),child:Text(busy?'جاري الدخول...':'تسجيل الدخول'))),
    Align(alignment:Alignment.center,child:TextButton.icon(onPressed:()=>setState(()=>recoveryVisible=!recoveryVisible),icon:const Icon(Icons.key_outlined),label:const Text('نسيت كلمة المرور؟ استعادة عبر تيليجرام'))),
    if(recoveryVisible) Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
      const Text('استعادة بيانات الإدارة',style:TextStyle(fontWeight:FontWeight.bold,fontSize:17)),
      const Text('سيتم إرسال كود صالح لمدة 5 دقائق إلى شات الإدارة على تيليجرام.',style:TextStyle(color:Colors.white60,fontSize:12)),
      if(recoveryCodeSent)...[
        const SizedBox(height:12),
        TextField(controller:recoveryCode,keyboardType:TextInputType.number,maxLength:6,decoration:const InputDecoration(labelText:'كود تيليجرام (6 أرقام)')),
        TextField(controller:recoveryEmail,keyboardType:TextInputType.emailAddress,decoration:const InputDecoration(labelText:'البريد الإلكتروني الجديد')),
        const SizedBox(height:10),
        TextField(controller:recoveryPassword,obscureText:true,minLines:1,maxLines:1,decoration:const InputDecoration(labelText:'كلمة المرور الجديدة (10 أحرف على الأقل)')),
        const SizedBox(height:10),
        FilledButton(onPressed:recoveryBusy?null:resetAdminCredentials,child:const Text('تحديث البريد وكلمة المرور')),
      ]else
        FilledButton.tonal(onPressed:recoveryBusy?null:requestRecoveryCode,child:Text(recoveryBusy?'جاري إرسال الكود...':'إرسال كود التحقق')),
      if(recoveryMessage!=null)Padding(padding:const EdgeInsets.only(top:8),child:Text(recoveryMessage!,style:TextStyle(color:recoveryMessage!.contains('تم')?Colors.greenAccent:Colors.orangeAccent,fontSize:12))),
    ]))),
  ])))));
}

class PinGate extends StatefulWidget {
  final VoidCallback onUnlock;
  const PinGate({super.key,required this.onUnlock});
  @override State<PinGate> createState()=>_PinGateState();
}
class _PinGateState extends State<PinGate>{
  final ctrl=TextEditingController(); String? error;
  Future<void> check() async {final saved=await storage.read(key:'app_pin'); if(ctrl.text==saved){widget.onUnlock();}else{setState(()=>error='الرقم السري غير صحيح');ctrl.clear();}}
  @override Widget build(BuildContext context)=>Scaffold(body:Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:340),child:Padding(padding:const EdgeInsets.all(24),child:Column(mainAxisAlignment:MainAxisAlignment.center,children:[
    const Icon(Icons.shield_outlined,size:60,color:Color(0xFFD6AE6D)),const SizedBox(height:20),const Text('أدخل رمز التطبيق',style:TextStyle(fontSize:22,fontWeight:FontWeight.bold)),
    const SizedBox(height:18),TextField(controller:ctrl,autofocus:true,obscureText:true,textAlign:TextAlign.center,keyboardType:TextInputType.number,decoration:const InputDecoration(border:OutlineInputBorder(),hintText:'PIN'),onSubmitted:(_)=>check()),
    if(error!=null)Text(error!,style:const TextStyle(color:Colors.redAccent)),const SizedBox(height:14),FilledButton(onPressed:check,child:const Text('فتح التطبيق'))
  ])))));
}


class _LightningBackdrop extends StatefulWidget {
  const _LightningBackdrop();
  @override State<_LightningBackdrop> createState()=>_LightningBackdropState();
}
class _LightningBackdropState extends State<_LightningBackdrop> with SingleTickerProviderStateMixin {
  late final AnimationController _controller=AnimationController(vsync:this,duration:const Duration(milliseconds:2600))..repeat(reverse:true);
  @override void dispose(){_controller.dispose();super.dispose();}
  @override Widget build(BuildContext context)=>AnimatedBuilder(animation:_controller,builder:(context,_)=>CustomPaint(painter:_LightningPainter(_controller.value),child:const SizedBox.expand()));
}
class _LightningPainter extends CustomPainter {
  final double phase;
  _LightningPainter(this.phase);
  @override void paint(Canvas canvas,Size size){
    final rect=Offset.zero&size;
    canvas.drawRect(rect,Paint()..shader=const RadialGradient(center:Alignment(-.65,-.8),radius:1.15,colors:[Color(0x443E63B8),Color(0x00202A55)]).createShader(rect));
    final glow=Paint()..color=const Color(0xFF64D8FF).withValues(alpha:.08+.12*phase)..style=PaintingStyle.stroke..strokeWidth=5..maskFilter=const MaskFilter.blur(BlurStyle.normal,13);
    final core=Paint()..color=const Color(0xFFB6F0FF).withValues(alpha:.10+.18*phase)..style=PaintingStyle.stroke..strokeWidth=1.5;
    final bolt=Path()..moveTo(size.width*.83,0)..lineTo(size.width*.77,size.height*.13)..lineTo(size.width*.81,size.height*.13)..lineTo(size.width*.72,size.height*.27)..lineTo(size.width*.76,size.height*.15)..lineTo(size.width*.73,size.height*.15)..lineTo(size.width*.83,0);
    final second=Path()..moveTo(size.width*.13,size.height*.52)..lineTo(size.width*.18,size.height*.62)..lineTo(size.width*.145,size.height*.62)..lineTo(size.width*.22,size.height*.76);
    canvas.drawPath(bolt,glow);canvas.drawPath(bolt,core);canvas.drawPath(second,glow);canvas.drawPath(second,core);
  }
  @override bool shouldRepaint(covariant _LightningPainter old)=>old.phase!=phase;
}

class AdminHome extends StatefulWidget {
  final String cookie; final VoidCallback onLogout;
  const AdminHome({super.key,required this.cookie,required this.onLogout});
  @override State<AdminHome> createState()=>_AdminHomeState();
}
class _AdminHomeState extends State<AdminHome>{
  int tab=0; bool busy=true, english=false; String? error; bool updateChecking=false, updateAvailable=false; String? updateVersion, updateNotes, windowsUpdateUrl, iosUpdateUrl; Timer? appUpdateTimer; List<dynamic> stores=[], requests=[], planRequests=[], renewals=[], notifications=[], devices=[], financeEntries=[], financeMonthly=[], chats=[], supportTickets=[]; Map<String,dynamic> financeSummary={}; Timer? notificationTimer; final Set<String> seenNotificationIds={}; bool notificationsPrimed=false;
  @override void initState(){super.initState();_restoreLanguage();load();checkForAppUpdate(silent:true);appUpdateTimer=Timer.periodic(const Duration(minutes:10),(_)=>checkForAppUpdate(silent:true));notificationTimer=Timer.periodic(const Duration(seconds:30),(_)=>_pollNotifications());}
  @override void dispose(){notificationTimer?.cancel();appUpdateTimer?.cancel();super.dispose();}

  String _tr(String ar){
    if(!english)return ar;
    if(RegExp(r'^\\d+ أرقام=>english?en:ar;
  Future<void> _restoreLanguage() async {final saved=await storage.read(key:'app_language');if(mounted)setState(()=>english=saved=='en');}
  Future<void> _toggleLanguage() async {setState(()=>english=!english);await storage.write(key:'app_language',value:english?'en':'ar');}
  Future<void> checkForAppUpdate({bool silent=false}) async {
    if(updateChecking)return;
    if(mounted)setState(()=>updateChecking=true);
    try{
      final manifestUri=Uri.parse('$apiBase/admin-app-update.json').replace(queryParameters:{
        'check':DateTime.now().millisecondsSinceEpoch.toString(),
      });
      final response=await http.get(manifestUri,headers:{
        'Cache-Control':'no-cache, no-store, max-age=0',
        'Pragma':'no-cache',
      }).timeout(const Duration(seconds:12));
      if(response.statusCode!=200)throw Exception('تعذر فحص التحديثات (HTTP ${response.statusCode})');
      final data=jsonDecode(response.body) as Map<String,dynamic>;
      final latest=(data['latest_version']??'1.0.0').toString();
      final current=appVersion;
      final available=_isNewerVersion(latest,current);
      if(!mounted)return;
      setState((){
        updateAvailable=available;
        updateVersion=latest;
        updateNotes=(data['release_notes']??'').toString();
        windowsUpdateUrl=(data['windows_url']??'').toString();
        iosUpdateUrl=(data['ios_url']??'').toString();
      });
      if(!silent){
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(available?'يتوفر تحديث جديد: $latest':'أنت تستخدم أحدث إصدار ($current)')));
      }
    }catch(e){
      if(!silent&&mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('تعذر فحص التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }finally{if(mounted)setState(()=>updateChecking=false);}
  }
  bool _isNewerVersion(String latest,String current){
    List<int> parts(String value)=>value.split(RegExp(r'[^0-9]+')).where((x)=>x.isNotEmpty).map((x)=>int.tryParse(x)??0).toList();
    final a=parts(latest),b=parts(current);
    for(var i=0;i<(a.length>b.length?a.length:b.length);i++){
      final x=i<a.length?a[i]:0,y=i<b.length?b[i]:0;
      if(x!=y)return x>y;
    }
    return false;
  }
  Future<void> openAppUpdate() async {
    await checkForAppUpdate(silent:true);
    if(!mounted)return;
    if(!updateAvailable){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('أنت تستخدم أحدث إصدار من التطبيق.'))));
      return;
    }
    if(Platform.isWindows){
      await _downloadAndInstallWindowsUpdate();
      return;
    }
    if(Platform.isIOS){
      if(!mounted)return;
      showDialog<void>(context:context,builder:(c)=>AlertDialog(
        title:Text(_tr('تحديث التطبيق متاح')),
        content:Text('الإصدار ${updateVersion??''} متاح. سيتم تثبيت تحديثات iPhone من خلال TestFlight أو App Store بعد نشر النسخة الموقّعة هناك.\\n\\n${updateNotes??''}'),
        actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('حسنًا')))],
      ));
    }
  }

  Future<void> _downloadAndInstallWindowsUpdate() async {
    final target=windowsUpdateUrl??'';
    final uri=Uri.tryParse(target);
    if(uri==null||uri.scheme!='https'||uri.host!='github.com'){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('رابط تحديث Windows غير صالح أو غير آمن.'))));
      return;
    }
    final messenger=ScaffoldMessenger.of(context);
    messenger.showSnackBar(SnackBar(content:Text(_tr('جاري تنزيل التحديث... لا تغلق التطبيق.'))));
    try{
      final response=await http.get(uri).timeout(const Duration(minutes:5));
      if(response.statusCode!=200||response.bodyBytes.length<1000000){
        throw Exception('تعذر تنزيل ملف التحديث (HTTP ${response.statusCode}).');
      }
      final temp=await Directory.systemTemp.createTemp('khofash_update_');
      final archive=File('${temp.path}\\khofash-update.zip');
      await archive.writeAsBytes(response.bodyBytes,flush:true);
      final installDir=File(Platform.resolvedExecutable).parent.path;
      final exeName=Platform.resolvedExecutable.split(Platform.pathSeparator).last;
      final script=File('${temp.path}\\install-update.ps1');
      await script.writeAsString(r'''
param([int]$ProcessId,[string]$Archive,[string]$InstallDir,[string]$ExeName,[string]$WorkDir)
$ErrorActionPreference = 'Stop'
try {
  $p = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
  if ($p) { $p.WaitForExit() }
  $extract = Join-Path $WorkDir 'expanded'
  New-Item -ItemType Directory -Force -Path $extract | Out-Null
  Expand-Archive -LiteralPath $Archive -DestinationPath $extract -Force
  $files = Get-ChildItem -LiteralPath $extract -Force
  if (-not ($files | Where-Object { $_.Name -eq $ExeName })) { throw 'Update package does not contain the application executable.' }
  & robocopy $extract $InstallDir /E /R:2 /W:1 /NFL /NDL /NJH /NJS
  if ($LASTEXITCODE -gt 7) { throw "File replacement failed (robocopy $LASTEXITCODE)." }
  Start-Process -FilePath (Join-Path $InstallDir $ExeName) -WorkingDirectory $InstallDir
  Remove-Item -LiteralPath $WorkDir -Recurse -Force -ErrorAction SilentlyContinue
} catch {
  $_ | Out-File -FilePath (Join-Path $WorkDir 'update-error.txt') -Encoding utf8
}
''',flush:true);
      await Process.start('powershell.exe',[
        '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script.path,
        '-ProcessId',pid.toString(),'-Archive',archive.path,'-InstallDir',installDir,
        '-ExeName',exeName,'-WorkDir',temp.path
      ],mode:ProcessStartMode.detached);
      exit(0);
    }catch(e){
      if(mounted)messenger.showSnackBar(SnackBar(content:Text('فشل تثبيت التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }
  }
  Future<void> _pollNotifications() async {try{final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);final chatResult=await Api.request('/api/admin/chat',cookie:widget.cookie);if(mounted)setState(()=>chats=(chatResult['chats'] as List?)??[]);final fresh=(n['notifications'] as List?)??[];if(!notificationsPrimed){seenNotificationIds.addAll(fresh.map((x)=>x['id'].toString()));notificationsPrimed=true;}else{final unseen=fresh.where((x)=>!seenNotificationIds.contains(x['id'].toString())).toList();seenNotificationIds.addAll(unseen.map((x)=>x['id'].toString()));if(unseen.isNotEmpty&&mounted){setState(()=>notifications=fresh);final item=unseen.first;ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('${item['title']??'إشعار جديد'} · ${item['store_name']??''}')));}}}catch(_){}}
  Future<void> load() async {
    setState(() { busy=true; error=null; });
    try {
      final s=await Api.request('/api/admin/stores',cookie:widget.cookie);
      final p=await Api.request('/api/admin/plan-requests',cookie:widget.cookie);
      final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);
      final d=await Api.request('/api/admin/devices',cookie:widget.cookie);
      final r=await Api.request('/api/admin/renewals',cookie:widget.cookie);
      final f=await Api.request('/api/admin/finance',cookie:widget.cookie);
      final c=await Api.request('/api/admin/chat',cookie:widget.cookie);
      final st=await Api.request('/api/admin/support',cookie:widget.cookie);
      stores=(s['stores'] as List?)??[];
      requests=(p['payment_intents'] as List?)??[];
      planRequests=(p['requests'] as List?)??[];
      renewals=(r['requests'] as List?)??[];
      notifications=(n['notifications'] as List?)??[];
      devices=(d['devices'] as List?)??[];
      financeSummary=Map<String,dynamic>.from(f['summary']??{});
      financeMonthly=(f['monthly'] as List?)??[];
      financeEntries=(f['entries'] as List?)??[];
      chats=(c['chats'] as List?)??[];
      supportTickets=(st['tickets'] as List?)??[];
      if(!notificationsPrimed){seenNotificationIds.addAll(notifications.map((x)=>x['id'].toString()));notificationsPrimed=true;}
    }catch(e){error=e.toString().replaceFirst('Exception: ','');}
    if(mounted)setState(()=>busy=false);
  }
  @override Widget build(BuildContext context){
    final pages=[_overview(),_finance(),_chatInbox(),_requests(),_notifications(),_settings()];
    return Directionality(textDirection:english?TextDirection.ltr:TextDirection.rtl,child:Scaffold(
      appBar:AppBar(title:Row(mainAxisSize:MainAxisSize.min,children:[Container(width:38,height:38,decoration:BoxDecoration(shape:BoxShape.circle,color:themePresets[selectedThemeIndex.value].surface,border:Border.all(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.65))),child:Icon(Icons.bolt,color:themePresets[selectedThemeIndex.value].accent,size:29)),const SizedBox(width:9),const Flexible(child:Text('KHOFASH ADMIN',overflow:TextOverflow.ellipsis,style:TextStyle(fontWeight:FontWeight.w900,letterSpacing:1.1)))]),actions:[IconButton(tooltip:_tx('محادثات العملاء','Customer chats'),onPressed:()=>setState(()=>tab=2),icon:Badge(isLabelVisible:chats.isNotEmpty,label:Text('${chats.length}'),child:const Icon(Icons.forum_outlined))),IconButton(tooltip:_tx('تغيير اللغة','Change language'),onPressed:_toggleLanguage,icon:Text(english?'ع':'EN',style:const TextStyle(fontWeight:FontWeight.w900))),if(updateAvailable)IconButton(tooltip:_tr('تحديث التطبيق متاح'),onPressed:openAppUpdate,icon:const Icon(Icons.system_update_alt,color:Colors.lightGreenAccent)),IconButton(tooltip:_tr('فحص تحديث التطبيق'),onPressed:()=>checkForAppUpdate(),icon:const Icon(Icons.update)),IconButton(tooltip:_tr('الإعدادات'),onPressed:()=>setState(()=>tab=5),icon:const Icon(Icons.settings_outlined)),IconButton(tooltip:_tr('تحديث البيانات'),onPressed:load,icon:const Icon(Icons.refresh))]),
      body:SafeArea(child:LayoutBuilder(builder:(context,constraints){
        if(busy)return const Center(child:CircularProgressIndicator());
        if(error!=null)return Center(child:Padding(padding:const EdgeInsets.all(20),child:Text(error!,textAlign:TextAlign.center)));
        final content=Stack(children:[const Positioned.fill(child:_LightningBackdrop()),Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:1180),child:pages[tab]))]);
        if(constraints.maxWidth<900)return content;
        return Row(children:[
          NavigationRail(
            backgroundColor:themePresets[selectedThemeIndex.value].surface,
            selectedIndex:tab,
            onDestinationSelected:(v)=>setState(()=>tab=v),
            labelType:NavigationRailLabelType.all,
            destinations:[
              NavigationRailDestination(icon:Icon(Icons.dashboard_outlined),label:Text(_tx('الرئيسية','Home'))),
              NavigationRailDestination(icon:Icon(Icons.insights_outlined),label:Text(_tx('التحليل','Analytics'))),
              NavigationRailDestination(icon:Icon(Icons.forum_outlined),label:Text(_tx('الشات','Chats'))),
              NavigationRailDestination(icon:Icon(Icons.receipt_long_outlined),label:Text(_tx('الطلبات','Requests'))),
              NavigationRailDestination(icon:Icon(Icons.notifications_outlined),label:Text(_tx('الإشعارات','Alerts'))),
              NavigationRailDestination(icon:Icon(Icons.settings_outlined),label:Text(_tx('الإعدادات','Settings'))),
            ],
          ),
          const VerticalDivider(width:1),
          Expanded(child:content),
        ]);
      })),
      bottomNavigationBar:MediaQuery.of(context).size.width<900?NavigationBar(selectedIndex:tab,onDestinationSelected:(v)=>setState(()=>tab=v),destinations:[
        NavigationDestination(icon:Icon(Icons.dashboard_outlined),label:_tx('الرئيسية','Home')),
        NavigationDestination(icon:Icon(Icons.insights_outlined),label:_tx('التحليل','Analytics')),
        NavigationDestination(icon:Icon(Icons.forum_outlined),label:_tx('الشات','Chats')),
        NavigationDestination(icon:Icon(Icons.receipt_long_outlined),label:_tx('الطلبات','Requests')),
        NavigationDestination(icon:Icon(Icons.notifications_outlined),label:_tx('الإشعارات','Alerts')),
        NavigationDestination(icon:Icon(Icons.settings_outlined),label:_tx('الإعدادات','Settings')),
      ]):null,
    ));
  }

  String _money(dynamic value)=>(english?'EGP ':'ج.م ')+(double.tryParse(value?.toString()??'0')??0).toStringAsFixed(0);
  String _trend(dynamic value){final n=double.tryParse(value?.toString()??'');if(n==null)return _tr('لا توجد مقارنة');return (n>=0?'↑ ':'↓ ')+n.abs().toStringAsFixed(1)+'%';}
  Widget _finance()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('التحليل المالي',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),
    const Text('الإيرادات المحصلة فعليًا والمصروفات المسجلة وصافي الربح مقارنة بالشهر السابق.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Wrap(spacing:10,runSpacing:10,children:[
      _financeStat('الإيرادات',financeSummary['revenue'],_trend(financeSummary['revenue_change_pct']),Icons.south_west),
      _financeStat('المصروفات',financeSummary['expenses'],_trend(financeSummary['expense_change_pct']),Icons.north_east),
      _financeStat('صافي الربح',financeSummary['profit'],_trend(financeSummary['profit_change_pct']),Icons.account_balance_wallet_outlined),
      _marginStat(),
    ]),
    const SizedBox(height:18),
    Row(mainAxisAlignment:MainAxisAlignment.spaceBetween,children:[const Text('السجل الشهري',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),FilledButton.tonalIcon(onPressed:_addExpense,icon:const Icon(Icons.add),label:Text(_tr('مصروف')))]),
    ...financeMonthly.map((m){final rev=double.tryParse(m['revenue'].toString())??0,exp=double.tryParse(m['expenses'].toString())??0,profit=rev-exp,maxv=[rev,exp,profit.abs(),1.0].reduce((a,b)=>a>b?a:b);return Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(m['month']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.bold)),
      Text(_tr('إيرادات: ')+_money(rev)),LinearProgressIndicator(value:(rev/maxv).clamp(0,1),minHeight:7),
      Text(_tr('مصروفات: ')+_money(exp)),LinearProgressIndicator(value:(exp/maxv).clamp(0,1),minHeight:7),
      Text(_tr('صافي الربح: ')+_money(profit),style:TextStyle(fontWeight:FontWeight.bold,color:profit>=0?Colors.greenAccent:Colors.redAccent)),
    ])));}),
    const SizedBox(height:12),const Text('آخر الحركات',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...financeEntries.take(35).map((e)=>ListTile(dense:true,leading:Icon(e['source_type']=='expense'?Icons.remove_circle_outline:Icons.add_circle_outline,color:e['source_type']=='expense'?Colors.redAccent:Colors.greenAccent),title:Text(e['description']?.toString()??_tr('حركة مالية')),subtitle:Text((e['created_at']??'').toString()+' · '+(e['category']??e['source_type']??'').toString()),trailing:Text((e['source_type']=='expense'?'-':'+')+_money(e['amount_egp'])))),
  ]));
  Widget _financeStat(String title,dynamic value,String note,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:themePresets[selectedThemeIndex.value].accent),Text(title,style:const TextStyle(color:Colors.white60)),Text(_money(value),style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(note,style:const TextStyle(fontSize:11,color:Colors.white60))]))));
  Widget _marginStat(){
    final value=double.tryParse(financeSummary['profit_margin_pct']?.toString()??'');
    final shown=value==null?'—':value.toStringAsFixed(1)+'%';
    return SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[const Icon(Icons.percent,color:Color(0xFFD6AE6D)),const Text('هامش الربح',style:TextStyle(color:Colors.white60)),Text(shown,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),const Text('من إجمالي الإيرادات',style:TextStyle(fontSize:11,color:Colors.white60))]))));
  }
  Future<void> _addExpense() async {
    final amount=TextEditingController(),description=TextEditingController();String category='تشغيل';
    final ok=await showDialog<bool>(context:context,builder:(c)=>StatefulBuilder(builder:(c,setDialog)=>AlertDialog(title:Text(_tr('تسجيل مصروف')),content:Column(mainAxisSize:MainAxisSize.min,children:[
      TextField(controller:amount,keyboardType:const TextInputType.numberWithOptions(decimal:true),decoration:InputDecoration(labelText:_tr('القيمة بالجنيه'))),
      DropdownButtonFormField<String>(initialValue:category,items:const ['استضافة وخدمات','تسويق وإعلانات','عمولات ورسوم','تشغيل','أخرى'].map((x)=>DropdownMenuItem(value:x,child:Text(x))).toList(),onChanged:(v)=>setDialog(()=>category=v??'تشغيل')),
      TextField(controller:description,decoration:InputDecoration(labelText:_tr('وصف المصروف'))),
    ]),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,true),child:Text(_tr('حفظ')))])));
    if(ok!=true)return;
    try{await Api.request('/api/admin/finance',method:'POST',body:{'amount_egp':double.tryParse(amount.text),'category':category,'description':description.text},cookie:widget.cookie);await load();}
    catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Widget _chatInbox()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Row(children:[
      Expanded(child:Text(_tx('محادثات العملاء','Customer conversations'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold))),
      FilledButton.icon(onPressed:_startCustomerConversation,icon:const Icon(Icons.add_comment_outlined),label:Text(_tx('ابدأ محادثة','Start chat'))),
    ]),
    const SizedBox(height:8),
    Text(_tx('تقدر ترد على رسائل العملاء أو تبدأ محادثة جديدة من طرف الإدارة.','Reply to customer messages or start a new conversation as admin.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Text(_tx('رسائل زوار الموقع','Website visitor chats'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(chats.isEmpty)Text(_tx('لا توجد محادثات زوار حتى الآن.','No visitor chats yet.')),
    ...chats.map((c)=>Card(child:ListTile(leading:Icon(c['needs_human']==1?Icons.priority_high:Icons.chat_bubble_outline,color:c['needs_human']==1?Colors.orangeAccent:themePresets[selectedThemeIndex.value].accent),title:Text(c['guest_name']?.toString()??_tr('زائر')),subtitle:Text((c['guest_email']??_tr('بدون بريد')).toString()+' · '+(c['last_message']??'').toString(),maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(c['status']?.toString()??''),onTap:()=>_openChat(c)))),
    const SizedBox(height:18),
    Text(_tx('محادثات بدأتها الإدارة','Admin-initiated conversations'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(supportTickets.isEmpty)Text(_tx('لم تبدأ أي محادثات مع العملاء بعد.','No admin-initiated conversations yet.')),
    ...supportTickets.map((t)=>Card(child:ListTile(leading:const Icon(Icons.mark_chat_unread_outlined,color:Color(0xFF69D8FF)),title:Text('${t['subject']??_tr('محادثة')} · ${t['store_name']??''}'),subtitle:Text('${t['owner_email']??''} · ${t['last_message']??''}',maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(t['status']?.toString()??''),onTap:()=>_openSupportConversation(t)))),
  ]));
  Future<void> _startCustomerConversation() async {
    if(stores.isEmpty){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('لا توجد متاجر نشطة لبدء محادثة معها.'))));return;}
    String selected=stores.first['store_id'].toString();
    final subject=TextEditingController(text:_tr('رسالة من إدارة المنصة'));
    final message=TextEditingController();
    bool sending=false;
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('ابدأ محادثة مع عميل','Start a customer conversation')),
      content:SizedBox(width:480,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        DropdownButtonFormField<String>(value:selected,decoration:InputDecoration(labelText:_tx('اختار المتجر / العميل','Select store / customer')),items:stores.map((st)=>DropdownMenuItem<String>(value:st['store_id'].toString(),child:Text('${st['store_name']??_tr('متجر')} · ${st['owner_email']??''}',overflow:TextOverflow.ellipsis))).toList(),onChanged:(v){if(v!=null)setDialog(()=>selected=v);}),
        const SizedBox(height:10),
        TextField(controller:subject,decoration:InputDecoration(labelText:_tx('عنوان المحادثة','Conversation subject'))),
        const SizedBox(height:10),
        TextField(controller:message,minLines:3,maxLines:5,decoration:InputDecoration(labelText:_tx('اكتب أول رسالة للعميل','Write your first message'))),
      ]))),
      actions:[
        TextButton(onPressed:sending?null:()=>Navigator.pop(dialog),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:sending?null:()async{
          if(message.text.trim().length<5||subject.text.trim().length<4){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.'))));return;}
          setDialog(()=>sending=true);
          try{
            await Api.request('/api/admin/support',method:'POST',body:{'store_id':selected,'subject':subject.text.trim(),'message':message.text.trim()},cookie:widget.cookie);
            if(dialog.mounted)Navigator.pop(dialog);
            await load();
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.'))));
          }catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },child:Text(sending?_tx('جاري الإرسال...','Sending...'):_tx('إرسال وبدء المحادثة','Send and start chat'))),
      ],
    )));
    subject.dispose();message.dispose();
  }
  Future<void> _openSupportConversation(dynamic ticket) async {
    final path='/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}';
    final input=TextEditingController();
    Timer? timer;
    var messages=<dynamic>[];
    var status=ticket['status']?.toString()??'open';
    try{
      final initial=await Api.request(path,cookie:widget.cookie);
      messages=(initial['messages'] as List?)??[];
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));input.dispose();return;}
    if(!mounted){input.dispose();return;}
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog){
      timer??=Timer.periodic(const Duration(seconds:5),(_)async{try{final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);}catch(_){}});
      return AlertDialog(title:Text(ticket['subject']?.toString()??_tr('محادثة العميل')),content:SizedBox(width:520,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        Text('${ticket['store_name']??''} · ${ticket['owner_email']??''}',style:const TextStyle(color:Colors.white60,fontSize:12)),
        for(final m in messages)ListTile(dense:true,title:Text(m['sender_type']=='admin'?_tr('الإدارة'):_tr('العميل')),subtitle:Text(m['message']?.toString()??'')),
        TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
      ]))),actions:[
        TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
        FilledButton(onPressed:()async{final msg=input.text.trim();if(msg.length<2)return;try{await Api.request(path,method:'PATCH',body:{'message':msg},cookie:widget.cookie);input.clear();final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إرسال الرد'))),
        TextButton(onPressed:()async{try{await Api.request(path,method:'PATCH',body:{'status':'resolved'},cookie:widget.cookie);if(dialog.mounted)Navigator.pop(dialog);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إنهاء المحادثة'))),
      ]);
    }));
    timer?.cancel();input.dispose();
  }
  Future<void> _openChat(dynamic chat) async {
    final data=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
    if(!mounted)return;
    var messages=(data['messages'] as List?)??[];
    final input=TextEditingController();
    Timer? chatTimer;
    await showDialog<void>(
      context:context,
      builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialogState){
        chatTimer ??= Timer.periodic(const Duration(seconds:5),(_)async{
          try{
            final fresh=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
            if(dialog.mounted)setDialogState(()=>messages=(fresh['messages'] as List?)??[]);
          }catch(_){}
        });
        return AlertDialog(
        title:Text(chat['guest_name']?.toString()??_tr('محادثة العميل')),
        content:SizedBox(
          width:520,
          child:SingleChildScrollView(
            child:Column(
              mainAxisSize:MainAxisSize.min,
              children:[
                for(final m in messages)
                  ListTile(
                    dense:true,
                    title:Text(m['sender_type']=='admin'?_tr('الإدارة'):m['sender_type']=='assistant'?_tr('المساعد'):_tr('العميل')),
                    subtitle:Text(m['message']?.toString()??''),
                  ),
                TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
              ],
            ),
          ),
        ),
        actions:[
          TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
          FilledButton(
            onPressed:()async{
              final message=input.text.trim();
              if(message.length<2)return;
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'message':message},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إرسال الرد')),
          ),
          TextButton(
            onPressed:()async{
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'status':'resolved'},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إنهاء المحادثة')),
          ),
        ],
      );
      }),
    );
    chatTimer?.cancel();
    input.dispose();
  }

  Widget _overview()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('نظرة عامة','Overview'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    Row(children:[Expanded(child:_stat('المتاجر',stores.length,Icons.storefront)),const SizedBox(width:12),Expanded(child:_stat('الطلبات',requests.length,Icons.notifications_active_outlined))]),
    const SizedBox(height:18),const Text('حسابات المتاجر',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...stores.take(30).map((s)=>Card(child:ListTile(title:Text('${s['store_name']??_tr('متجر')}'),subtitle:Text('${s['owner_email']??''}'),trailing:PopupMenuButton<String>(initialValue:s['plan']?.toString(),onSelected:(v)=>_changePlan(s,v),itemBuilder:(c)=>[PopupMenuItem(value:'free',child:Text(_tr('التجربة'))),PopupMenuItem(value:'starter',child:Text('Starter')),PopupMenuItem(value:'pro',child:Text('Pro')),PopupMenuItem(value:'business',child:Text('Business'))],child:Chip(label:Text('${s['plan']??''}'))))))
  ]));
  Future<void> _changePlan(dynamic store,String plan) async {
    if(store['plan']==plan)return;
    try {
      await Api.request('/api/admin/${Uri.encodeComponent(store['store_id'].toString())}',method:'PATCH',body:{'plan':plan},cookie:widget.cookie);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم تغيير الباقة وتحديث السعر والثيم'))));
      await load();
    } catch(e) { if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ','')))); }
  }
  Widget _requests()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('الطلبات والمدفوعات','Requests & payments'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    const Text('طلبات تغيير الباقة',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(planRequests.isEmpty)Text(_tr('لا توجد طلبات تغيير باقة')),
    ...planRequests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:const Icon(Icons.workspace_premium_outlined,color:Color(0xFFD6AE6D)),title:Text('${r['display_requested_plan']??r['requested_plan']??_tr('باقة')} · ${r['store_name']??''}'),subtitle:Text('${r['owner_email']??''} · ${_tr('حالة الطلب: ')}${r['status']??''} · ${_tr('الدفع: ')}${r['payment_status']??_tr('غير مطلوب/غير مسجل')}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewPlan(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),const Text('طلبات التجديد',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(renewals.isEmpty)Text(_tr('لا توجد طلبات تجديد')),
    ...renewals.take(50).map((r)=>Card(child:ListTile(leading:const Icon(Icons.autorenew,color:Color(0xFFD6AE6D)),title:Text('${r['store_name']??_tr('متجر')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['owner_email']??''} · ${r['status']??''}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewRenewal(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),Text(_tx('مراجعة عمليات الدفع','Payment review'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(requests.isEmpty)Text(_tr('لا توجد عمليات دفع')),
    ...requests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:Icon(r['payment_status']=='completed'?Icons.verified:Icons.hourglass_top,color:r['payment_status']=='completed'?Colors.greenAccent:Colors.orangeAccent),title:Text('${r['requested_plan']??_tr('طلب')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['store_name']??''} · ${r['owner_email']??''}\n${r['payment_status']=='completed'?_tr('تم التحقق من الدفع'):_tr('بانتظار التحقق من الدفع')} · ${_tr('حالة الطلب: ')}${r['request_status']??_tr('لم يُنشأ بعد')}'),trailing:r['request_status']=='pending'&&r['payment_status']=='completed'?Wrap(spacing:4,children:[IconButton(tooltip:_tx('موافقة على الباقة','Approve plan'),onPressed:()=>_reviewPlan(r['id'].toString(),'approved'),icon:const Icon(Icons.check_circle,color:Colors.greenAccent)),IconButton(tooltip:_tx('رفض الطلب','Reject request'),onPressed:()=>_reviewPlan(r['id'].toString(),'rejected'),icon:const Icon(Icons.cancel_outlined,color:Colors.redAccent))]):Text(r['payment_status']?.toString()??''))))
  ]));
  Future<void> _reviewPlan(String id,String decision) async {try{await Api.request('/api/admin/plan-requests/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تمت الموافقة على تغيير الباقة':'تم رفض طلب تغيير الباقة')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Future<void> _reviewRenewal(String id,String decision) async {try{await Api.request('/api/admin/renewals/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تم اعتماد التجديد':'تم رفض التجديد')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Widget _notifications()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('الإشعارات والنشاط',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:12),
    if(notifications.isEmpty)Text(_tr('لا توجد أنشطة مسجلة حاليًا')),
    ...notifications.map((n)=>Card(child:ListTile(leading:Icon(_notificationIcon(n['type']?.toString()??''),color:const Color(0xFFD6AE6D)),title:Text(n['title']?.toString()??'نشاط جديد'),subtitle:Text('${n['store_name']??''} · ${n['detail']??''}'),trailing:Text(n['created_at']?.toString().split(' ').first??''))))
  ]));
  IconData _notificationIcon(String type)=>switch(type){'payment'=>Icons.payments_outlined,'renewal'=>Icons.autorenew,'plan'=>Icons.workspace_premium_outlined,'order'=>Icons.shopping_bag_outlined,'support'=>Icons.support_agent,'login'=>Icons.login,_=>Icons.notifications_outlined};
  Widget _settings()=>ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('إعدادات التطبيق','App settings'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:6),
    const Text('خصص شكل KHOFASH ADMIN من مكان واحد. الاختيارات محفوظة على هذا الجهاز.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:16),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.palette_outlined),SizedBox(width:9),Text('اختيار الثيم',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('6 ثيمات مختلفة مع معاينة مباشرة.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:8,runSpacing:8,children:[for(var i=0;i<themePresets.length;i++)ChoiceChip(label:Text(themePresets[i].name),selected:selectedThemeIndex.value==i,avatar:CircleAvatar(radius:7,backgroundColor:themePresets[i].accent),onSelected:(_)=>_saveTheme(i))]),
    ]))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.interests_outlined),SizedBox(width:9),Text('اختيار أيقونة الواجهة',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('اختار الرمز اللي يظهر داخل التطبيق بجوار اسمه.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:10,runSpacing:10,children:[for(var i=0;i<emblemIcons.length;i++)ChoiceChip(label:Icon(emblemIcons[i]),selected:selectedEmblemIndex.value==i,onSelected:(_)=>_saveEmblem(i))]),
    ]))),
    Card(child:ListTile(
      leading:Icon(updateAvailable?Icons.system_update_alt:Icons.verified_outlined,color:updateAvailable?Colors.lightGreenAccent:Colors.white70),
      title:Text(updateAvailable?'يتوفر تحديث جديد':'فحص تحديثات التطبيق'),
      subtitle:Text(updateChecking?'جاري فحص الإصدار...':updateAvailable?'الإصدار ${updateVersion??''} · اضغط لعرض طريقة التحديث':'الإصدار الحالي $appVersion'),
      trailing:FilledButton.tonal(onPressed:updateChecking?null:()=>updateAvailable?openAppUpdate():checkForAppUpdate(),child:Text(updateAvailable?'تحديث':'فحص')),
      onTap:updateAvailable?openAppUpdate:()=>checkForAppUpdate(),
    )),
    Card(child:ListTile(leading:const Icon(Icons.translate),title:Text(_tx('لغة التطبيق','App language')),subtitle:Text(english?'English':'العربية'),trailing:const Icon(Icons.swap_horiz),onTap:_toggleLanguage)),
     Card(child:ListTile(leading:const Icon(Icons.link),title:Text(_tr('موقع العملاء الرئيسي')),subtitle:const Text(apiBase),trailing:const Icon(Icons.open_in_new),onTap:()=>launchUrl(Uri.parse(apiBase)))),
    Card(child:ListTile(leading:const Icon(Icons.phonelink_lock),title:Text(_tr('قفل التطبيق برقم PIN')),subtitle:Text(_tr('اختيار 4 أو 6 أو 8 أرقام')),onTap:_setPin)),
    Card(child:ListTile(leading:const Icon(Icons.devices),title:Text(_tr('الأجهزة المسجل منها الدخول')),subtitle:Text(_tr('${devices.length} جهاز مسجل')),trailing:const Icon(Icons.chevron_right),onTap:_showDevices)),
    Card(child:ListTile(leading:const Icon(Icons.history),title:Text(_tr('سجل تسجيلات الدخول')),subtitle:Text(_tr('عرض آخر نشاط دخول للإدارة')),onTap:_showLoginEvents)),
    Card(child:ListTile(leading:Icon(Icons.notifications_active_outlined),title:Text(_tr('الإشعارات')),subtitle:Text(_tr('الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.')))),
    const SizedBox(height:12),OutlinedButton.icon(onPressed:widget.onLogout,icon:const Icon(Icons.logout),label:Text(_tr('تسجيل الخروج')))
  ]);
  Future<void> _saveTheme(int index) async {selectedThemeIndex.value=index;await storage.write(key:'app_theme_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _saveEmblem(int index) async {selectedEmblemIndex.value=index;await storage.write(key:'app_emblem_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _showDevices() async {
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(sheet)=>StatefulBuilder(builder:(context,setSheet)=>SafeArea(child:Padding(padding:const EdgeInsets.all(16),child:Column(mainAxisSize:MainAxisSize.min,children:[
      const Text('الأجهزة المسجل منها الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),const SizedBox(height:12),
      if(devices.isEmpty)Text(_tr('لا توجد أجهزة مسجلة')),
      ...devices.map((d)=>ListTile(leading:const Icon(Icons.devices),title:Text(d['device_name']?.toString()??'جهاز'),subtitle:Text('${d['platform']??''} · آخر نشاط: ${d['last_seen_at']??''}'),trailing:IconButton(icon:const Icon(Icons.logout,color:Colors.redAccent),onPressed:()async{try{await Api.request('/api/admin/devices/${Uri.encodeComponent(d['device_id'].toString())}',method:'DELETE',cookie:widget.cookie);devices.remove(d);setSheet((){});}catch(e){if(mounted)ScaffoldMessenger.of(this.context).showSnackBar(SnackBar(content:Text(e.toString())));}}))),
      const SizedBox(height:8),TextButton(onPressed:()=>Navigator.pop(sheet),child:Text(_tr('إغلاق')))
    ])))));
  }
  Future<void> _showLoginEvents() async {
    try {
      final result=await Api.request('/api/admin/login-events',cookie:widget.cookie);
      final events=(result['events'] as List?)??[];
      if(!mounted)return;
      await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(c)=>SafeArea(child:ListView(padding:const EdgeInsets.all(16),shrinkWrap:true,children:[
        const Text('سجل تسجيلات الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),
        if(events.isEmpty)Text(_tr('لا توجد تسجيلات دخول مسجلة')),
        ...events.map((e)=>ListTile(leading:const Icon(Icons.login),title:Text(e['email']?.toString()??''),subtitle:Text('${e['device_name']??''} · ${e['platform']??''} · ${e['created_at']??''}')))
      ])));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}
  }
  Widget _stat(String label,int value,IconData icon)=>Card(child:Padding(padding:const EdgeInsets.all(18),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:const Color(0xFFD6AE6D)),const SizedBox(height:12),Text('$value',style:const TextStyle(fontSize:28,fontWeight:FontWeight.bold)),Text(label,style:const TextStyle(color:Colors.white60))])));
  Future<void> _setPin() async {
    final length=await showModalBottomSheet<int>(context:context,builder:(c)=>SafeArea(child:Column(mainAxisSize:MainAxisSize.min,children:[for(final n in [4,6,8])ListTile(title:Text(_tr('$n أرقام')),onTap:()=>Navigator.pop(c,n)),ListTile(title:Text(_tr('إلغاء القفل')),onTap:()=>Navigator.pop(c,0))])));
    if(!mounted)return;
    if(length==null)return;
    if(length==0){await storage.delete(key:'app_pin');if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إيقاف PIN'))));return;}
    final ctrl=TextEditingController();
    final pin=await showDialog<String>(context:context,builder:(c)=>AlertDialog(title:Text(_tr('إنشاء PIN من $length أرقام')),content:TextField(controller:ctrl,keyboardType:TextInputType.number,maxLength:length,obscureText:true,decoration:const InputDecoration(hintText:'PIN')),actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,ctrl.text),child:Text(_tr('حفظ')))]));
    if(pin!=null&&RegExp(r'^[0-9]{' + length.toString() + r'}$').hasMatch(pin)){await storage.write(key:'app_pin',value:pin);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم حفظ PIN بأمان على الجهاز'))));}
  }
}).hasMatch(ar))return ar.replaceAll('أرقام','digits');
    if(RegExp(r'^\\d+ جهاز مسجل  String _tx(String ar,String en)=>english?en:ar;
  Future<void> _restoreLanguage() async {final saved=await storage.read(key:'app_language');if(mounted)setState(()=>english=saved=='en');}
  Future<void> _toggleLanguage() async {setState(()=>english=!english);await storage.write(key:'app_language',value:english?'en':'ar');}
  Future<void> checkForAppUpdate({bool silent=false}) async {
    if(updateChecking)return;
    if(mounted)setState(()=>updateChecking=true);
    try{
      final manifestUri=Uri.parse('$apiBase/admin-app-update.json').replace(queryParameters:{
        'check':DateTime.now().millisecondsSinceEpoch.toString(),
      });
      final response=await http.get(manifestUri,headers:{
        'Cache-Control':'no-cache, no-store, max-age=0',
        'Pragma':'no-cache',
      }).timeout(const Duration(seconds:12));
      if(response.statusCode!=200)throw Exception('تعذر فحص التحديثات (HTTP ${response.statusCode})');
      final data=jsonDecode(response.body) as Map<String,dynamic>;
      final latest=(data['latest_version']??'1.0.0').toString();
      final current=appVersion;
      final available=_isNewerVersion(latest,current);
      if(!mounted)return;
      setState((){
        updateAvailable=available;
        updateVersion=latest;
        updateNotes=(data['release_notes']??'').toString();
        windowsUpdateUrl=(data['windows_url']??'').toString();
        iosUpdateUrl=(data['ios_url']??'').toString();
      });
      if(!silent){
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(available?'يتوفر تحديث جديد: $latest':'أنت تستخدم أحدث إصدار ($current)')));
      }
    }catch(e){
      if(!silent&&mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('تعذر فحص التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }finally{if(mounted)setState(()=>updateChecking=false);}
  }
  bool _isNewerVersion(String latest,String current){
    List<int> parts(String value)=>value.split(RegExp(r'[^0-9]+')).where((x)=>x.isNotEmpty).map((x)=>int.tryParse(x)??0).toList();
    final a=parts(latest),b=parts(current);
    for(var i=0;i<(a.length>b.length?a.length:b.length);i++){
      final x=i<a.length?a[i]:0,y=i<b.length?b[i]:0;
      if(x!=y)return x>y;
    }
    return false;
  }
  Future<void> openAppUpdate() async {
    await checkForAppUpdate(silent:true);
    if(!mounted)return;
    if(!updateAvailable){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('أنت تستخدم أحدث إصدار من التطبيق.'))));
      return;
    }
    if(Platform.isWindows){
      await _downloadAndInstallWindowsUpdate();
      return;
    }
    if(Platform.isIOS){
      if(!mounted)return;
      showDialog<void>(context:context,builder:(c)=>AlertDialog(
        title:Text(_tr('تحديث التطبيق متاح')),
        content:Text('الإصدار ${updateVersion??''} متاح. سيتم تثبيت تحديثات iPhone من خلال TestFlight أو App Store بعد نشر النسخة الموقّعة هناك.\\n\\n${updateNotes??''}'),
        actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('حسنًا')))],
      ));
    }
  }

  Future<void> _downloadAndInstallWindowsUpdate() async {
    final target=windowsUpdateUrl??'';
    final uri=Uri.tryParse(target);
    if(uri==null||uri.scheme!='https'||uri.host!='github.com'){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('رابط تحديث Windows غير صالح أو غير آمن.'))));
      return;
    }
    final messenger=ScaffoldMessenger.of(context);
    messenger.showSnackBar(SnackBar(content:Text(_tr('جاري تنزيل التحديث... لا تغلق التطبيق.'))));
    try{
      final response=await http.get(uri).timeout(const Duration(minutes:5));
      if(response.statusCode!=200||response.bodyBytes.length<1000000){
        throw Exception('تعذر تنزيل ملف التحديث (HTTP ${response.statusCode}).');
      }
      final temp=await Directory.systemTemp.createTemp('khofash_update_');
      final archive=File('${temp.path}\\khofash-update.zip');
      await archive.writeAsBytes(response.bodyBytes,flush:true);
      final installDir=File(Platform.resolvedExecutable).parent.path;
      final exeName=Platform.resolvedExecutable.split(Platform.pathSeparator).last;
      final script=File('${temp.path}\\install-update.ps1');
      await script.writeAsString(r'''
param([int]$ProcessId,[string]$Archive,[string]$InstallDir,[string]$ExeName,[string]$WorkDir)
$ErrorActionPreference = 'Stop'
try {
  $p = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
  if ($p) { $p.WaitForExit() }
  $extract = Join-Path $WorkDir 'expanded'
  New-Item -ItemType Directory -Force -Path $extract | Out-Null
  Expand-Archive -LiteralPath $Archive -DestinationPath $extract -Force
  $files = Get-ChildItem -LiteralPath $extract -Force
  if (-not ($files | Where-Object { $_.Name -eq $ExeName })) { throw 'Update package does not contain the application executable.' }
  & robocopy $extract $InstallDir /E /R:2 /W:1 /NFL /NDL /NJH /NJS
  if ($LASTEXITCODE -gt 7) { throw "File replacement failed (robocopy $LASTEXITCODE)." }
  Start-Process -FilePath (Join-Path $InstallDir $ExeName) -WorkingDirectory $InstallDir
  Remove-Item -LiteralPath $WorkDir -Recurse -Force -ErrorAction SilentlyContinue
} catch {
  $_ | Out-File -FilePath (Join-Path $WorkDir 'update-error.txt') -Encoding utf8
}
''',flush:true);
      await Process.start('powershell.exe',[
        '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script.path,
        '-ProcessId',pid.toString(),'-Archive',archive.path,'-InstallDir',installDir,
        '-ExeName',exeName,'-WorkDir',temp.path
      ],mode:ProcessStartMode.detached);
      exit(0);
    }catch(e){
      if(mounted)messenger.showSnackBar(SnackBar(content:Text('فشل تثبيت التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }
  }
  Future<void> _pollNotifications() async {try{final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);final chatResult=await Api.request('/api/admin/chat',cookie:widget.cookie);if(mounted)setState(()=>chats=(chatResult['chats'] as List?)??[]);final fresh=(n['notifications'] as List?)??[];if(!notificationsPrimed){seenNotificationIds.addAll(fresh.map((x)=>x['id'].toString()));notificationsPrimed=true;}else{final unseen=fresh.where((x)=>!seenNotificationIds.contains(x['id'].toString())).toList();seenNotificationIds.addAll(unseen.map((x)=>x['id'].toString()));if(unseen.isNotEmpty&&mounted){setState(()=>notifications=fresh);final item=unseen.first;ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('${item['title']??'إشعار جديد'} · ${item['store_name']??''}')));}}}catch(_){}}
  Future<void> load() async {
    setState(() { busy=true; error=null; });
    try {
      final s=await Api.request('/api/admin/stores',cookie:widget.cookie);
      final p=await Api.request('/api/admin/plan-requests',cookie:widget.cookie);
      final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);
      final d=await Api.request('/api/admin/devices',cookie:widget.cookie);
      final r=await Api.request('/api/admin/renewals',cookie:widget.cookie);
      final f=await Api.request('/api/admin/finance',cookie:widget.cookie);
      final c=await Api.request('/api/admin/chat',cookie:widget.cookie);
      final st=await Api.request('/api/admin/support',cookie:widget.cookie);
      stores=(s['stores'] as List?)??[];
      requests=(p['payment_intents'] as List?)??[];
      planRequests=(p['requests'] as List?)??[];
      renewals=(r['requests'] as List?)??[];
      notifications=(n['notifications'] as List?)??[];
      devices=(d['devices'] as List?)??[];
      financeSummary=Map<String,dynamic>.from(f['summary']??{});
      financeMonthly=(f['monthly'] as List?)??[];
      financeEntries=(f['entries'] as List?)??[];
      chats=(c['chats'] as List?)??[];
      supportTickets=(st['tickets'] as List?)??[];
      if(!notificationsPrimed){seenNotificationIds.addAll(notifications.map((x)=>x['id'].toString()));notificationsPrimed=true;}
    }catch(e){error=e.toString().replaceFirst('Exception: ','');}
    if(mounted)setState(()=>busy=false);
  }
  @override Widget build(BuildContext context){
    final pages=[_overview(),_finance(),_chatInbox(),_requests(),_notifications(),_settings()];
    return Directionality(textDirection:english?TextDirection.ltr:TextDirection.rtl,child:Scaffold(
      appBar:AppBar(title:Row(mainAxisSize:MainAxisSize.min,children:[Container(width:38,height:38,decoration:BoxDecoration(shape:BoxShape.circle,color:themePresets[selectedThemeIndex.value].surface,border:Border.all(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.65))),child:Icon(Icons.bolt,color:themePresets[selectedThemeIndex.value].accent,size:29)),const SizedBox(width:9),const Flexible(child:Text('KHOFASH ADMIN',overflow:TextOverflow.ellipsis,style:TextStyle(fontWeight:FontWeight.w900,letterSpacing:1.1)))]),actions:[IconButton(tooltip:_tx('محادثات العملاء','Customer chats'),onPressed:()=>setState(()=>tab=2),icon:Badge(isLabelVisible:chats.isNotEmpty,label:Text('${chats.length}'),child:const Icon(Icons.forum_outlined))),IconButton(tooltip:_tx('تغيير اللغة','Change language'),onPressed:_toggleLanguage,icon:Text(english?'ع':'EN',style:const TextStyle(fontWeight:FontWeight.w900))),if(updateAvailable)IconButton(tooltip:_tr('تحديث التطبيق متاح'),onPressed:openAppUpdate,icon:const Icon(Icons.system_update_alt,color:Colors.lightGreenAccent)),IconButton(tooltip:_tr('فحص تحديث التطبيق'),onPressed:()=>checkForAppUpdate(),icon:const Icon(Icons.update)),IconButton(tooltip:_tr('الإعدادات'),onPressed:()=>setState(()=>tab=5),icon:const Icon(Icons.settings_outlined)),IconButton(tooltip:_tr('تحديث البيانات'),onPressed:load,icon:const Icon(Icons.refresh))]),
      body:SafeArea(child:LayoutBuilder(builder:(context,constraints){
        if(busy)return const Center(child:CircularProgressIndicator());
        if(error!=null)return Center(child:Padding(padding:const EdgeInsets.all(20),child:Text(error!,textAlign:TextAlign.center)));
        final content=Stack(children:[const Positioned.fill(child:_LightningBackdrop()),Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:1180),child:pages[tab]))]);
        if(constraints.maxWidth<900)return content;
        return Row(children:[
          NavigationRail(
            backgroundColor:themePresets[selectedThemeIndex.value].surface,
            selectedIndex:tab,
            onDestinationSelected:(v)=>setState(()=>tab=v),
            labelType:NavigationRailLabelType.all,
            destinations:[
              NavigationRailDestination(icon:Icon(Icons.dashboard_outlined),label:Text(_tx('الرئيسية','Home'))),
              NavigationRailDestination(icon:Icon(Icons.insights_outlined),label:Text(_tx('التحليل','Analytics'))),
              NavigationRailDestination(icon:Icon(Icons.forum_outlined),label:Text(_tx('الشات','Chats'))),
              NavigationRailDestination(icon:Icon(Icons.receipt_long_outlined),label:Text(_tx('الطلبات','Requests'))),
              NavigationRailDestination(icon:Icon(Icons.notifications_outlined),label:Text(_tx('الإشعارات','Alerts'))),
              NavigationRailDestination(icon:Icon(Icons.settings_outlined),label:Text(_tx('الإعدادات','Settings'))),
            ],
          ),
          const VerticalDivider(width:1),
          Expanded(child:content),
        ]);
      })),
      bottomNavigationBar:MediaQuery.of(context).size.width<900?NavigationBar(selectedIndex:tab,onDestinationSelected:(v)=>setState(()=>tab=v),destinations:[
        NavigationDestination(icon:Icon(Icons.dashboard_outlined),label:_tx('الرئيسية','Home')),
        NavigationDestination(icon:Icon(Icons.insights_outlined),label:_tx('التحليل','Analytics')),
        NavigationDestination(icon:Icon(Icons.forum_outlined),label:_tx('الشات','Chats')),
        NavigationDestination(icon:Icon(Icons.receipt_long_outlined),label:_tx('الطلبات','Requests')),
        NavigationDestination(icon:Icon(Icons.notifications_outlined),label:_tx('الإشعارات','Alerts')),
        NavigationDestination(icon:Icon(Icons.settings_outlined),label:_tx('الإعدادات','Settings')),
      ]):null,
    ));
  }

  String _money(dynamic value)=>(english?'EGP ':'ج.م ')+(double.tryParse(value?.toString()??'0')??0).toStringAsFixed(0);
  String _trend(dynamic value){final n=double.tryParse(value?.toString()??'');if(n==null)return _tr('لا توجد مقارنة');return (n>=0?'↑ ':'↓ ')+n.abs().toStringAsFixed(1)+'%';}
  Widget _finance()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('التحليل المالي',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),
    const Text('الإيرادات المحصلة فعليًا والمصروفات المسجلة وصافي الربح مقارنة بالشهر السابق.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Wrap(spacing:10,runSpacing:10,children:[
      _financeStat('الإيرادات',financeSummary['revenue'],_trend(financeSummary['revenue_change_pct']),Icons.south_west),
      _financeStat('المصروفات',financeSummary['expenses'],_trend(financeSummary['expense_change_pct']),Icons.north_east),
      _financeStat('صافي الربح',financeSummary['profit'],_trend(financeSummary['profit_change_pct']),Icons.account_balance_wallet_outlined),
      _marginStat(),
    ]),
    const SizedBox(height:18),
    Row(mainAxisAlignment:MainAxisAlignment.spaceBetween,children:[const Text('السجل الشهري',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),FilledButton.tonalIcon(onPressed:_addExpense,icon:const Icon(Icons.add),label:Text(_tr('مصروف')))]),
    ...financeMonthly.map((m){final rev=double.tryParse(m['revenue'].toString())??0,exp=double.tryParse(m['expenses'].toString())??0,profit=rev-exp,maxv=[rev,exp,profit.abs(),1.0].reduce((a,b)=>a>b?a:b);return Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(m['month']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.bold)),
      Text(_tr('إيرادات: ')+_money(rev)),LinearProgressIndicator(value:(rev/maxv).clamp(0,1),minHeight:7),
      Text(_tr('مصروفات: ')+_money(exp)),LinearProgressIndicator(value:(exp/maxv).clamp(0,1),minHeight:7),
      Text(_tr('صافي الربح: ')+_money(profit),style:TextStyle(fontWeight:FontWeight.bold,color:profit>=0?Colors.greenAccent:Colors.redAccent)),
    ])));}),
    const SizedBox(height:12),const Text('آخر الحركات',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...financeEntries.take(35).map((e)=>ListTile(dense:true,leading:Icon(e['source_type']=='expense'?Icons.remove_circle_outline:Icons.add_circle_outline,color:e['source_type']=='expense'?Colors.redAccent:Colors.greenAccent),title:Text(e['description']?.toString()??_tr('حركة مالية')),subtitle:Text((e['created_at']??'').toString()+' · '+(e['category']??e['source_type']??'').toString()),trailing:Text((e['source_type']=='expense'?'-':'+')+_money(e['amount_egp'])))),
  ]));
  Widget _financeStat(String title,dynamic value,String note,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:themePresets[selectedThemeIndex.value].accent),Text(title,style:const TextStyle(color:Colors.white60)),Text(_money(value),style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(note,style:const TextStyle(fontSize:11,color:Colors.white60))]))));
  Widget _marginStat(){
    final value=double.tryParse(financeSummary['profit_margin_pct']?.toString()??'');
    final shown=value==null?'—':value.toStringAsFixed(1)+'%';
    return SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[const Icon(Icons.percent,color:Color(0xFFD6AE6D)),const Text('هامش الربح',style:TextStyle(color:Colors.white60)),Text(shown,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),const Text('من إجمالي الإيرادات',style:TextStyle(fontSize:11,color:Colors.white60))]))));
  }
  Future<void> _addExpense() async {
    final amount=TextEditingController(),description=TextEditingController();String category='تشغيل';
    final ok=await showDialog<bool>(context:context,builder:(c)=>StatefulBuilder(builder:(c,setDialog)=>AlertDialog(title:Text(_tr('تسجيل مصروف')),content:Column(mainAxisSize:MainAxisSize.min,children:[
      TextField(controller:amount,keyboardType:const TextInputType.numberWithOptions(decimal:true),decoration:InputDecoration(labelText:_tr('القيمة بالجنيه'))),
      DropdownButtonFormField<String>(initialValue:category,items:const ['استضافة وخدمات','تسويق وإعلانات','عمولات ورسوم','تشغيل','أخرى'].map((x)=>DropdownMenuItem(value:x,child:Text(x))).toList(),onChanged:(v)=>setDialog(()=>category=v??'تشغيل')),
      TextField(controller:description,decoration:InputDecoration(labelText:_tr('وصف المصروف'))),
    ]),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,true),child:Text(_tr('حفظ')))])));
    if(ok!=true)return;
    try{await Api.request('/api/admin/finance',method:'POST',body:{'amount_egp':double.tryParse(amount.text),'category':category,'description':description.text},cookie:widget.cookie);await load();}
    catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Widget _chatInbox()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Row(children:[
      Expanded(child:Text(_tx('محادثات العملاء','Customer conversations'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold))),
      FilledButton.icon(onPressed:_startCustomerConversation,icon:const Icon(Icons.add_comment_outlined),label:Text(_tx('ابدأ محادثة','Start chat'))),
    ]),
    const SizedBox(height:8),
    Text(_tx('تقدر ترد على رسائل العملاء أو تبدأ محادثة جديدة من طرف الإدارة.','Reply to customer messages or start a new conversation as admin.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Text(_tx('رسائل زوار الموقع','Website visitor chats'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(chats.isEmpty)Text(_tx('لا توجد محادثات زوار حتى الآن.','No visitor chats yet.')),
    ...chats.map((c)=>Card(child:ListTile(leading:Icon(c['needs_human']==1?Icons.priority_high:Icons.chat_bubble_outline,color:c['needs_human']==1?Colors.orangeAccent:themePresets[selectedThemeIndex.value].accent),title:Text(c['guest_name']?.toString()??_tr('زائر')),subtitle:Text((c['guest_email']??_tr('بدون بريد')).toString()+' · '+(c['last_message']??'').toString(),maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(c['status']?.toString()??''),onTap:()=>_openChat(c)))),
    const SizedBox(height:18),
    Text(_tx('محادثات بدأتها الإدارة','Admin-initiated conversations'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(supportTickets.isEmpty)Text(_tx('لم تبدأ أي محادثات مع العملاء بعد.','No admin-initiated conversations yet.')),
    ...supportTickets.map((t)=>Card(child:ListTile(leading:const Icon(Icons.mark_chat_unread_outlined,color:Color(0xFF69D8FF)),title:Text('${t['subject']??_tr('محادثة')} · ${t['store_name']??''}'),subtitle:Text('${t['owner_email']??''} · ${t['last_message']??''}',maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(t['status']?.toString()??''),onTap:()=>_openSupportConversation(t)))),
  ]));
  Future<void> _startCustomerConversation() async {
    if(stores.isEmpty){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('لا توجد متاجر نشطة لبدء محادثة معها.'))));return;}
    String selected=stores.first['store_id'].toString();
    final subject=TextEditingController(text:_tr('رسالة من إدارة المنصة'));
    final message=TextEditingController();
    bool sending=false;
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('ابدأ محادثة مع عميل','Start a customer conversation')),
      content:SizedBox(width:480,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        DropdownButtonFormField<String>(value:selected,decoration:InputDecoration(labelText:_tx('اختار المتجر / العميل','Select store / customer')),items:stores.map((st)=>DropdownMenuItem<String>(value:st['store_id'].toString(),child:Text('${st['store_name']??_tr('متجر')} · ${st['owner_email']??''}',overflow:TextOverflow.ellipsis))).toList(),onChanged:(v){if(v!=null)setDialog(()=>selected=v);}),
        const SizedBox(height:10),
        TextField(controller:subject,decoration:InputDecoration(labelText:_tx('عنوان المحادثة','Conversation subject'))),
        const SizedBox(height:10),
        TextField(controller:message,minLines:3,maxLines:5,decoration:InputDecoration(labelText:_tx('اكتب أول رسالة للعميل','Write your first message'))),
      ]))),
      actions:[
        TextButton(onPressed:sending?null:()=>Navigator.pop(dialog),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:sending?null:()async{
          if(message.text.trim().length<5||subject.text.trim().length<4){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.'))));return;}
          setDialog(()=>sending=true);
          try{
            await Api.request('/api/admin/support',method:'POST',body:{'store_id':selected,'subject':subject.text.trim(),'message':message.text.trim()},cookie:widget.cookie);
            if(dialog.mounted)Navigator.pop(dialog);
            await load();
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.'))));
          }catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },child:Text(sending?_tx('جاري الإرسال...','Sending...'):_tx('إرسال وبدء المحادثة','Send and start chat'))),
      ],
    )));
    subject.dispose();message.dispose();
  }
  Future<void> _openSupportConversation(dynamic ticket) async {
    final path='/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}';
    final input=TextEditingController();
    Timer? timer;
    var messages=<dynamic>[];
    var status=ticket['status']?.toString()??'open';
    try{
      final initial=await Api.request(path,cookie:widget.cookie);
      messages=(initial['messages'] as List?)??[];
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));input.dispose();return;}
    if(!mounted){input.dispose();return;}
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog){
      timer??=Timer.periodic(const Duration(seconds:5),(_)async{try{final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);}catch(_){}});
      return AlertDialog(title:Text(ticket['subject']?.toString()??_tr('محادثة العميل')),content:SizedBox(width:520,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        Text('${ticket['store_name']??''} · ${ticket['owner_email']??''}',style:const TextStyle(color:Colors.white60,fontSize:12)),
        for(final m in messages)ListTile(dense:true,title:Text(m['sender_type']=='admin'?_tr('الإدارة'):_tr('العميل')),subtitle:Text(m['message']?.toString()??'')),
        TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
      ]))),actions:[
        TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
        FilledButton(onPressed:()async{final msg=input.text.trim();if(msg.length<2)return;try{await Api.request(path,method:'PATCH',body:{'message':msg},cookie:widget.cookie);input.clear();final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إرسال الرد'))),
        TextButton(onPressed:()async{try{await Api.request(path,method:'PATCH',body:{'status':'resolved'},cookie:widget.cookie);if(dialog.mounted)Navigator.pop(dialog);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إنهاء المحادثة'))),
      ]);
    }));
    timer?.cancel();input.dispose();
  }
  Future<void> _openChat(dynamic chat) async {
    final data=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
    if(!mounted)return;
    var messages=(data['messages'] as List?)??[];
    final input=TextEditingController();
    Timer? chatTimer;
    await showDialog<void>(
      context:context,
      builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialogState){
        chatTimer ??= Timer.periodic(const Duration(seconds:5),(_)async{
          try{
            final fresh=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
            if(dialog.mounted)setDialogState(()=>messages=(fresh['messages'] as List?)??[]);
          }catch(_){}
        });
        return AlertDialog(
        title:Text(chat['guest_name']?.toString()??_tr('محادثة العميل')),
        content:SizedBox(
          width:520,
          child:SingleChildScrollView(
            child:Column(
              mainAxisSize:MainAxisSize.min,
              children:[
                for(final m in messages)
                  ListTile(
                    dense:true,
                    title:Text(m['sender_type']=='admin'?_tr('الإدارة'):m['sender_type']=='assistant'?_tr('المساعد'):_tr('العميل')),
                    subtitle:Text(m['message']?.toString()??''),
                  ),
                TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
              ],
            ),
          ),
        ),
        actions:[
          TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
          FilledButton(
            onPressed:()async{
              final message=input.text.trim();
              if(message.length<2)return;
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'message':message},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إرسال الرد')),
          ),
          TextButton(
            onPressed:()async{
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'status':'resolved'},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إنهاء المحادثة')),
          ),
        ],
      );
      }),
    );
    chatTimer?.cancel();
    input.dispose();
  }

  Widget _overview()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('نظرة عامة','Overview'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    Row(children:[Expanded(child:_stat('المتاجر',stores.length,Icons.storefront)),const SizedBox(width:12),Expanded(child:_stat('الطلبات',requests.length,Icons.notifications_active_outlined))]),
    const SizedBox(height:18),const Text('حسابات المتاجر',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...stores.take(30).map((s)=>Card(child:ListTile(title:Text('${s['store_name']??_tr('متجر')}'),subtitle:Text('${s['owner_email']??''}'),trailing:PopupMenuButton<String>(initialValue:s['plan']?.toString(),onSelected:(v)=>_changePlan(s,v),itemBuilder:(c)=>[PopupMenuItem(value:'free',child:Text(_tr('التجربة'))),PopupMenuItem(value:'starter',child:Text('Starter')),PopupMenuItem(value:'pro',child:Text('Pro')),PopupMenuItem(value:'business',child:Text('Business'))],child:Chip(label:Text('${s['plan']??''}'))))))
  ]));
  Future<void> _changePlan(dynamic store,String plan) async {
    if(store['plan']==plan)return;
    try {
      await Api.request('/api/admin/${Uri.encodeComponent(store['store_id'].toString())}',method:'PATCH',body:{'plan':plan},cookie:widget.cookie);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم تغيير الباقة وتحديث السعر والثيم'))));
      await load();
    } catch(e) { if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ','')))); }
  }
  Widget _requests()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('الطلبات والمدفوعات','Requests & payments'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    const Text('طلبات تغيير الباقة',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(planRequests.isEmpty)Text(_tr('لا توجد طلبات تغيير باقة')),
    ...planRequests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:const Icon(Icons.workspace_premium_outlined,color:Color(0xFFD6AE6D)),title:Text('${r['display_requested_plan']??r['requested_plan']??_tr('باقة')} · ${r['store_name']??''}'),subtitle:Text('${r['owner_email']??''} · ${_tr('حالة الطلب: ')}${r['status']??''} · ${_tr('الدفع: ')}${r['payment_status']??_tr('غير مطلوب/غير مسجل')}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewPlan(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),const Text('طلبات التجديد',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(renewals.isEmpty)Text(_tr('لا توجد طلبات تجديد')),
    ...renewals.take(50).map((r)=>Card(child:ListTile(leading:const Icon(Icons.autorenew,color:Color(0xFFD6AE6D)),title:Text('${r['store_name']??_tr('متجر')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['owner_email']??''} · ${r['status']??''}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewRenewal(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),Text(_tx('مراجعة عمليات الدفع','Payment review'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(requests.isEmpty)Text(_tr('لا توجد عمليات دفع')),
    ...requests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:Icon(r['payment_status']=='completed'?Icons.verified:Icons.hourglass_top,color:r['payment_status']=='completed'?Colors.greenAccent:Colors.orangeAccent),title:Text('${r['requested_plan']??_tr('طلب')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['store_name']??''} · ${r['owner_email']??''}\n${r['payment_status']=='completed'?_tr('تم التحقق من الدفع'):_tr('بانتظار التحقق من الدفع')} · ${_tr('حالة الطلب: ')}${r['request_status']??_tr('لم يُنشأ بعد')}'),trailing:r['request_status']=='pending'&&r['payment_status']=='completed'?Wrap(spacing:4,children:[IconButton(tooltip:_tx('موافقة على الباقة','Approve plan'),onPressed:()=>_reviewPlan(r['id'].toString(),'approved'),icon:const Icon(Icons.check_circle,color:Colors.greenAccent)),IconButton(tooltip:_tx('رفض الطلب','Reject request'),onPressed:()=>_reviewPlan(r['id'].toString(),'rejected'),icon:const Icon(Icons.cancel_outlined,color:Colors.redAccent))]):Text(r['payment_status']?.toString()??''))))
  ]));
  Future<void> _reviewPlan(String id,String decision) async {try{await Api.request('/api/admin/plan-requests/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تمت الموافقة على تغيير الباقة':'تم رفض طلب تغيير الباقة')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Future<void> _reviewRenewal(String id,String decision) async {try{await Api.request('/api/admin/renewals/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تم اعتماد التجديد':'تم رفض التجديد')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Widget _notifications()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('الإشعارات والنشاط',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:12),
    if(notifications.isEmpty)Text(_tr('لا توجد أنشطة مسجلة حاليًا')),
    ...notifications.map((n)=>Card(child:ListTile(leading:Icon(_notificationIcon(n['type']?.toString()??''),color:const Color(0xFFD6AE6D)),title:Text(n['title']?.toString()??'نشاط جديد'),subtitle:Text('${n['store_name']??''} · ${n['detail']??''}'),trailing:Text(n['created_at']?.toString().split(' ').first??''))))
  ]));
  IconData _notificationIcon(String type)=>switch(type){'payment'=>Icons.payments_outlined,'renewal'=>Icons.autorenew,'plan'=>Icons.workspace_premium_outlined,'order'=>Icons.shopping_bag_outlined,'support'=>Icons.support_agent,'login'=>Icons.login,_=>Icons.notifications_outlined};
  Widget _settings()=>ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('إعدادات التطبيق','App settings'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:6),
    const Text('خصص شكل KHOFASH ADMIN من مكان واحد. الاختيارات محفوظة على هذا الجهاز.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:16),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.palette_outlined),SizedBox(width:9),Text('اختيار الثيم',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('6 ثيمات مختلفة مع معاينة مباشرة.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:8,runSpacing:8,children:[for(var i=0;i<themePresets.length;i++)ChoiceChip(label:Text(themePresets[i].name),selected:selectedThemeIndex.value==i,avatar:CircleAvatar(radius:7,backgroundColor:themePresets[i].accent),onSelected:(_)=>_saveTheme(i))]),
    ]))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.interests_outlined),SizedBox(width:9),Text('اختيار أيقونة الواجهة',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('اختار الرمز اللي يظهر داخل التطبيق بجوار اسمه.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:10,runSpacing:10,children:[for(var i=0;i<emblemIcons.length;i++)ChoiceChip(label:Icon(emblemIcons[i]),selected:selectedEmblemIndex.value==i,onSelected:(_)=>_saveEmblem(i))]),
    ]))),
    Card(child:ListTile(
      leading:Icon(updateAvailable?Icons.system_update_alt:Icons.verified_outlined,color:updateAvailable?Colors.lightGreenAccent:Colors.white70),
      title:Text(updateAvailable?'يتوفر تحديث جديد':'فحص تحديثات التطبيق'),
      subtitle:Text(updateChecking?'جاري فحص الإصدار...':updateAvailable?'الإصدار ${updateVersion??''} · اضغط لعرض طريقة التحديث':'الإصدار الحالي $appVersion'),
      trailing:FilledButton.tonal(onPressed:updateChecking?null:()=>updateAvailable?openAppUpdate():checkForAppUpdate(),child:Text(updateAvailable?'تحديث':'فحص')),
      onTap:updateAvailable?openAppUpdate:()=>checkForAppUpdate(),
    )),
    Card(child:ListTile(leading:const Icon(Icons.translate),title:Text(_tx('لغة التطبيق','App language')),subtitle:Text(english?'English':'العربية'),trailing:const Icon(Icons.swap_horiz),onTap:_toggleLanguage)),
     Card(child:ListTile(leading:const Icon(Icons.link),title:Text(_tr('موقع العملاء الرئيسي')),subtitle:const Text(apiBase),trailing:const Icon(Icons.open_in_new),onTap:()=>launchUrl(Uri.parse(apiBase)))),
    Card(child:ListTile(leading:const Icon(Icons.phonelink_lock),title:Text(_tr('قفل التطبيق برقم PIN')),subtitle:Text(_tr('اختيار 4 أو 6 أو 8 أرقام')),onTap:_setPin)),
    Card(child:ListTile(leading:const Icon(Icons.devices),title:Text(_tr('الأجهزة المسجل منها الدخول')),subtitle:Text(_tr('${devices.length} جهاز مسجل')),trailing:const Icon(Icons.chevron_right),onTap:_showDevices)),
    Card(child:ListTile(leading:const Icon(Icons.history),title:Text(_tr('سجل تسجيلات الدخول')),subtitle:Text(_tr('عرض آخر نشاط دخول للإدارة')),onTap:_showLoginEvents)),
    Card(child:ListTile(leading:Icon(Icons.notifications_active_outlined),title:Text(_tr('الإشعارات')),subtitle:Text(_tr('الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.')))),
    const SizedBox(height:12),OutlinedButton.icon(onPressed:widget.onLogout,icon:const Icon(Icons.logout),label:Text(_tr('تسجيل الخروج')))
  ]);
  Future<void> _saveTheme(int index) async {selectedThemeIndex.value=index;await storage.write(key:'app_theme_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _saveEmblem(int index) async {selectedEmblemIndex.value=index;await storage.write(key:'app_emblem_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _showDevices() async {
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(sheet)=>StatefulBuilder(builder:(context,setSheet)=>SafeArea(child:Padding(padding:const EdgeInsets.all(16),child:Column(mainAxisSize:MainAxisSize.min,children:[
      const Text('الأجهزة المسجل منها الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),const SizedBox(height:12),
      if(devices.isEmpty)Text(_tr('لا توجد أجهزة مسجلة')),
      ...devices.map((d)=>ListTile(leading:const Icon(Icons.devices),title:Text(d['device_name']?.toString()??'جهاز'),subtitle:Text('${d['platform']??''} · آخر نشاط: ${d['last_seen_at']??''}'),trailing:IconButton(icon:const Icon(Icons.logout,color:Colors.redAccent),onPressed:()async{try{await Api.request('/api/admin/devices/${Uri.encodeComponent(d['device_id'].toString())}',method:'DELETE',cookie:widget.cookie);devices.remove(d);setSheet((){});}catch(e){if(mounted)ScaffoldMessenger.of(this.context).showSnackBar(SnackBar(content:Text(e.toString())));}}))),
      const SizedBox(height:8),TextButton(onPressed:()=>Navigator.pop(sheet),child:Text(_tr('إغلاق')))
    ])))));
  }
  Future<void> _showLoginEvents() async {
    try {
      final result=await Api.request('/api/admin/login-events',cookie:widget.cookie);
      final events=(result['events'] as List?)??[];
      if(!mounted)return;
      await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(c)=>SafeArea(child:ListView(padding:const EdgeInsets.all(16),shrinkWrap:true,children:[
        const Text('سجل تسجيلات الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),
        if(events.isEmpty)Text(_tr('لا توجد تسجيلات دخول مسجلة')),
        ...events.map((e)=>ListTile(leading:const Icon(Icons.login),title:Text(e['email']?.toString()??''),subtitle:Text('${e['device_name']??''} · ${e['platform']??''} · ${e['created_at']??''}')))
      ])));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}
  }
  Widget _stat(String label,int value,IconData icon)=>Card(child:Padding(padding:const EdgeInsets.all(18),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:const Color(0xFFD6AE6D)),const SizedBox(height:12),Text('$value',style:const TextStyle(fontSize:28,fontWeight:FontWeight.bold)),Text(label,style:const TextStyle(color:Colors.white60))])));
  Future<void> _setPin() async {
    final length=await showModalBottomSheet<int>(context:context,builder:(c)=>SafeArea(child:Column(mainAxisSize:MainAxisSize.min,children:[for(final n in [4,6,8])ListTile(title:Text(_tr('$n أرقام')),onTap:()=>Navigator.pop(c,n)),ListTile(title:Text(_tr('إلغاء القفل')),onTap:()=>Navigator.pop(c,0))])));
    if(!mounted)return;
    if(length==null)return;
    if(length==0){await storage.delete(key:'app_pin');if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إيقاف PIN'))));return;}
    final ctrl=TextEditingController();
    final pin=await showDialog<String>(context:context,builder:(c)=>AlertDialog(title:Text(_tr('إنشاء PIN من $length أرقام')),content:TextField(controller:ctrl,keyboardType:TextInputType.number,maxLength:length,obscureText:true,decoration:const InputDecoration(hintText:'PIN')),actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,ctrl.text),child:Text(_tr('حفظ')))]));
    if(pin!=null&&RegExp(r'^[0-9]{' + length.toString() + r'}$').hasMatch(pin)){await storage.write(key:'app_pin',value:pin);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم حفظ PIN بأمان على الجهاز'))));}
  }
}).hasMatch(ar))return ar.replaceAll('جهاز مسجل','registered device(s)');
    return const <String,String>{"التحليل المالي":"Financial analytics","الإيرادات المحصلة فعليًا والمصروفات المسجلة وصافي الربح مقارنة بالشهر السابق.":"Collected revenue, recorded expenses, and net profit compared with the previous month.","الإيرادات":"Revenue","المصروفات":"Expenses","صافي الربح":"Net profit","السجل الشهري":"Monthly ledger","مصروف":"Expense","إيرادات: ":"Revenue: ","مصروفات: ":"Expenses: ","صافي الربح: ":"Net profit: ","آخر الحركات":"Recent transactions","حركة مالية":"Financial transaction","هامش الربح":"Profit margin","من إجمالي الإيرادات":"of total revenue","تسجيل مصروف":"Record expense","القيمة بالجنيه":"Amount in EGP","وصف المصروف":"Expense description","إلغاء":"Cancel","حفظ":"Save","زائر":"Visitor","بدون بريد":"No email","لا توجد متاجر نشطة لبدء محادثة معها.":"No active stores are available to start a conversation.","رسالة من إدارة المنصة":"Message from platform administration","اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.":"Enter a subject and a message of at least 5 characters.","تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.":"The first message was sent and the conversation is now available in the customer account.","محادثة":"Conversation","محادثة العميل":"Customer conversation","الإدارة":"Admin","العميل":"Customer","اكتب رد الإدارة":"Write an admin reply","إغلاق":"Close","إرسال الرد":"Send reply","إنهاء المحادثة":"Close conversation","المساعد":"Assistant","المتاجر":"Stores","الطلبات":"Orders","حسابات المتاجر":"Store accounts","التجربة":"Trial","تم تغيير الباقة وتحديث السعر والثيم":"Plan, price, and theme updated","طلبات تغيير الباقة":"Plan change requests","لا توجد طلبات تغيير باقة":"No plan change requests","حالة الطلب: ":"Request status: ","الدفع: ":"Payment: ","غير مطلوب/غير مسجل":"Not required / not recorded","موافقة":"Approve","رفض":"Reject","طلبات التجديد":"Renewal requests","لا توجد طلبات تجديد":"No renewal requests","جنيه":"EGP","لا توجد عمليات دفع":"No payment transactions","طلب":"Request","تم التحقق من الدفع":"Payment verified","بانتظار التحقق من الدفع":"Awaiting payment verification","لم يُنشأ بعد":"Not created yet","تمت الموافقة على تغيير الباقة":"Plan change approved","تم رفض طلب تغيير الباقة":"Plan change request rejected","تم اعتماد التجديد":"Renewal approved","تم رفض التجديد":"Renewal rejected","الإشعارات والنشاط":"Notifications and activity","لا توجد أنشطة مسجلة حاليًا":"No activity recorded yet","نشاط جديد":"New activity","خصص شكل KHOFASH ADMIN من مكان واحد. الاختيارات محفوظة على هذا الجهاز.":"Customize KHOFASH ADMIN in one place. Your choices are saved on this device.","اختيار الثيم":"Choose theme","6 ثيمات مختلفة مع معاينة مباشرة.":"Six themes with live preview.","اختيار أيقونة الواجهة":"Choose app icon","اختار الرمز اللي يظهر داخل التطبيق بجوار اسمه.":"Choose the emblem shown beside the app name.","يتوفر تحديث جديد":"A new update is available","فحص تحديثات التطبيق":"Check for app updates","جاري فحص الإصدار...":"Checking version...","الإصدار ":"Version ","اضغط لعرض طريقة التحديث":"Tap to view update instructions","الإصدار الحالي ":"Current version ","تحديث":"Update","فحص":"Check","لغة التطبيق":"App language","العربية":"Arabic","موقع العملاء الرئيسي":"Main customer website","قفل التطبيق برقم PIN":"Lock app with PIN","اختيار 4 أو 6 أو 8 أرقام":"Choose 4, 6, or 8 digits","الأجهزة المسجل منها الدخول":"Signed-in devices","جهاز مسجل":"registered device(s)","سجل تسجيلات الدخول":"Login history","عرض آخر نشاط دخول للإدارة":"View recent admin sign-in activity","الإشعارات":"Notifications","الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.":"In-app notifications work while the app is open; background notifications require APNs configuration.","تسجيل الخروج":"Sign out","لا توجد أجهزة مسجلة":"No registered devices","جهاز":"Device","آخر نشاط: ":"Last activity: ","لا توجد تسجيلات دخول مسجلة":"No login records","أرقام":"digits","إلغاء القفل":"Disable lock","تم إيقاف PIN":"PIN disabled","إنشاء PIN من ":"Create PIN with ","تم حفظ PIN بأمان على الجهاز":"PIN securely saved on this device"}[ar]??ar;
  }
  String _tx(String ar,String en)=>english?en:ar;
  Future<void> _restoreLanguage() async {final saved=await storage.read(key:'app_language');if(mounted)setState(()=>english=saved=='en');}
  Future<void> _toggleLanguage() async {setState(()=>english=!english);await storage.write(key:'app_language',value:english?'en':'ar');}
  Future<void> checkForAppUpdate({bool silent=false}) async {
    if(updateChecking)return;
    if(mounted)setState(()=>updateChecking=true);
    try{
      final manifestUri=Uri.parse('$apiBase/admin-app-update.json').replace(queryParameters:{
        'check':DateTime.now().millisecondsSinceEpoch.toString(),
      });
      final response=await http.get(manifestUri,headers:{
        'Cache-Control':'no-cache, no-store, max-age=0',
        'Pragma':'no-cache',
      }).timeout(const Duration(seconds:12));
      if(response.statusCode!=200)throw Exception('تعذر فحص التحديثات (HTTP ${response.statusCode})');
      final data=jsonDecode(response.body) as Map<String,dynamic>;
      final latest=(data['latest_version']??'1.0.0').toString();
      final current=appVersion;
      final available=_isNewerVersion(latest,current);
      if(!mounted)return;
      setState((){
        updateAvailable=available;
        updateVersion=latest;
        updateNotes=(data['release_notes']??'').toString();
        windowsUpdateUrl=(data['windows_url']??'').toString();
        iosUpdateUrl=(data['ios_url']??'').toString();
      });
      if(!silent){
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(available?'يتوفر تحديث جديد: $latest':'أنت تستخدم أحدث إصدار ($current)')));
      }
    }catch(e){
      if(!silent&&mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('تعذر فحص التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }finally{if(mounted)setState(()=>updateChecking=false);}
  }
  bool _isNewerVersion(String latest,String current){
    List<int> parts(String value)=>value.split(RegExp(r'[^0-9]+')).where((x)=>x.isNotEmpty).map((x)=>int.tryParse(x)??0).toList();
    final a=parts(latest),b=parts(current);
    for(var i=0;i<(a.length>b.length?a.length:b.length);i++){
      final x=i<a.length?a[i]:0,y=i<b.length?b[i]:0;
      if(x!=y)return x>y;
    }
    return false;
  }
  Future<void> openAppUpdate() async {
    await checkForAppUpdate(silent:true);
    if(!mounted)return;
    if(!updateAvailable){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('أنت تستخدم أحدث إصدار من التطبيق.'))));
      return;
    }
    if(Platform.isWindows){
      await _downloadAndInstallWindowsUpdate();
      return;
    }
    if(Platform.isIOS){
      if(!mounted)return;
      showDialog<void>(context:context,builder:(c)=>AlertDialog(
        title:Text(_tr('تحديث التطبيق متاح')),
        content:Text('الإصدار ${updateVersion??''} متاح. سيتم تثبيت تحديثات iPhone من خلال TestFlight أو App Store بعد نشر النسخة الموقّعة هناك.\\n\\n${updateNotes??''}'),
        actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('حسنًا')))],
      ));
    }
  }

  Future<void> _downloadAndInstallWindowsUpdate() async {
    final target=windowsUpdateUrl??'';
    final uri=Uri.tryParse(target);
    if(uri==null||uri.scheme!='https'||uri.host!='github.com'){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('رابط تحديث Windows غير صالح أو غير آمن.'))));
      return;
    }
    final messenger=ScaffoldMessenger.of(context);
    messenger.showSnackBar(SnackBar(content:Text(_tr('جاري تنزيل التحديث... لا تغلق التطبيق.'))));
    try{
      final response=await http.get(uri).timeout(const Duration(minutes:5));
      if(response.statusCode!=200||response.bodyBytes.length<1000000){
        throw Exception('تعذر تنزيل ملف التحديث (HTTP ${response.statusCode}).');
      }
      final temp=await Directory.systemTemp.createTemp('khofash_update_');
      final archive=File('${temp.path}\\khofash-update.zip');
      await archive.writeAsBytes(response.bodyBytes,flush:true);
      final installDir=File(Platform.resolvedExecutable).parent.path;
      final exeName=Platform.resolvedExecutable.split(Platform.pathSeparator).last;
      final script=File('${temp.path}\\install-update.ps1');
      await script.writeAsString(r'''
param([int]$ProcessId,[string]$Archive,[string]$InstallDir,[string]$ExeName,[string]$WorkDir)
$ErrorActionPreference = 'Stop'
try {
  $p = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
  if ($p) { $p.WaitForExit() }
  $extract = Join-Path $WorkDir 'expanded'
  New-Item -ItemType Directory -Force -Path $extract | Out-Null
  Expand-Archive -LiteralPath $Archive -DestinationPath $extract -Force
  $files = Get-ChildItem -LiteralPath $extract -Force
  if (-not ($files | Where-Object { $_.Name -eq $ExeName })) { throw 'Update package does not contain the application executable.' }
  & robocopy $extract $InstallDir /E /R:2 /W:1 /NFL /NDL /NJH /NJS
  if ($LASTEXITCODE -gt 7) { throw "File replacement failed (robocopy $LASTEXITCODE)." }
  Start-Process -FilePath (Join-Path $InstallDir $ExeName) -WorkingDirectory $InstallDir
  Remove-Item -LiteralPath $WorkDir -Recurse -Force -ErrorAction SilentlyContinue
} catch {
  $_ | Out-File -FilePath (Join-Path $WorkDir 'update-error.txt') -Encoding utf8
}
''',flush:true);
      await Process.start('powershell.exe',[
        '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script.path,
        '-ProcessId',pid.toString(),'-Archive',archive.path,'-InstallDir',installDir,
        '-ExeName',exeName,'-WorkDir',temp.path
      ],mode:ProcessStartMode.detached);
      exit(0);
    }catch(e){
      if(mounted)messenger.showSnackBar(SnackBar(content:Text('فشل تثبيت التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }
  }
  Future<void> _pollNotifications() async {try{final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);final chatResult=await Api.request('/api/admin/chat',cookie:widget.cookie);if(mounted)setState(()=>chats=(chatResult['chats'] as List?)??[]);final fresh=(n['notifications'] as List?)??[];if(!notificationsPrimed){seenNotificationIds.addAll(fresh.map((x)=>x['id'].toString()));notificationsPrimed=true;}else{final unseen=fresh.where((x)=>!seenNotificationIds.contains(x['id'].toString())).toList();seenNotificationIds.addAll(unseen.map((x)=>x['id'].toString()));if(unseen.isNotEmpty&&mounted){setState(()=>notifications=fresh);final item=unseen.first;ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('${item['title']??'إشعار جديد'} · ${item['store_name']??''}')));}}}catch(_){}}
  Future<void> load() async {
    setState(() { busy=true; error=null; });
    try {
      final s=await Api.request('/api/admin/stores',cookie:widget.cookie);
      final p=await Api.request('/api/admin/plan-requests',cookie:widget.cookie);
      final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);
      final d=await Api.request('/api/admin/devices',cookie:widget.cookie);
      final r=await Api.request('/api/admin/renewals',cookie:widget.cookie);
      final f=await Api.request('/api/admin/finance',cookie:widget.cookie);
      final c=await Api.request('/api/admin/chat',cookie:widget.cookie);
      final st=await Api.request('/api/admin/support',cookie:widget.cookie);
      stores=(s['stores'] as List?)??[];
      requests=(p['payment_intents'] as List?)??[];
      planRequests=(p['requests'] as List?)??[];
      renewals=(r['requests'] as List?)??[];
      notifications=(n['notifications'] as List?)??[];
      devices=(d['devices'] as List?)??[];
      financeSummary=Map<String,dynamic>.from(f['summary']??{});
      financeMonthly=(f['monthly'] as List?)??[];
      financeEntries=(f['entries'] as List?)??[];
      chats=(c['chats'] as List?)??[];
      supportTickets=(st['tickets'] as List?)??[];
      if(!notificationsPrimed){seenNotificationIds.addAll(notifications.map((x)=>x['id'].toString()));notificationsPrimed=true;}
    }catch(e){error=e.toString().replaceFirst('Exception: ','');}
    if(mounted)setState(()=>busy=false);
  }
  @override Widget build(BuildContext context){
    final pages=[_overview(),_finance(),_chatInbox(),_requests(),_notifications(),_settings()];
    return Directionality(textDirection:english?TextDirection.ltr:TextDirection.rtl,child:Scaffold(
      appBar:AppBar(title:Row(mainAxisSize:MainAxisSize.min,children:[Container(width:38,height:38,decoration:BoxDecoration(shape:BoxShape.circle,color:themePresets[selectedThemeIndex.value].surface,border:Border.all(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.65))),child:Icon(Icons.bolt,color:themePresets[selectedThemeIndex.value].accent,size:29)),const SizedBox(width:9),const Flexible(child:Text('KHOFASH ADMIN',overflow:TextOverflow.ellipsis,style:TextStyle(fontWeight:FontWeight.w900,letterSpacing:1.1)))]),actions:[IconButton(tooltip:_tx('محادثات العملاء','Customer chats'),onPressed:()=>setState(()=>tab=2),icon:Badge(isLabelVisible:chats.isNotEmpty,label:Text('${chats.length}'),child:const Icon(Icons.forum_outlined))),IconButton(tooltip:_tx('تغيير اللغة','Change language'),onPressed:_toggleLanguage,icon:Text(english?'ع':'EN',style:const TextStyle(fontWeight:FontWeight.w900))),if(updateAvailable)IconButton(tooltip:_tr('تحديث التطبيق متاح'),onPressed:openAppUpdate,icon:const Icon(Icons.system_update_alt,color:Colors.lightGreenAccent)),IconButton(tooltip:_tr('فحص تحديث التطبيق'),onPressed:()=>checkForAppUpdate(),icon:const Icon(Icons.update)),IconButton(tooltip:_tr('الإعدادات'),onPressed:()=>setState(()=>tab=5),icon:const Icon(Icons.settings_outlined)),IconButton(tooltip:_tr('تحديث البيانات'),onPressed:load,icon:const Icon(Icons.refresh))]),
      body:SafeArea(child:LayoutBuilder(builder:(context,constraints){
        if(busy)return const Center(child:CircularProgressIndicator());
        if(error!=null)return Center(child:Padding(padding:const EdgeInsets.all(20),child:Text(error!,textAlign:TextAlign.center)));
        final content=Stack(children:[const Positioned.fill(child:_LightningBackdrop()),Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:1180),child:pages[tab]))]);
        if(constraints.maxWidth<900)return content;
        return Row(children:[
          NavigationRail(
            backgroundColor:themePresets[selectedThemeIndex.value].surface,
            selectedIndex:tab,
            onDestinationSelected:(v)=>setState(()=>tab=v),
            labelType:NavigationRailLabelType.all,
            destinations:[
              NavigationRailDestination(icon:Icon(Icons.dashboard_outlined),label:Text(_tx('الرئيسية','Home'))),
              NavigationRailDestination(icon:Icon(Icons.insights_outlined),label:Text(_tx('التحليل','Analytics'))),
              NavigationRailDestination(icon:Icon(Icons.forum_outlined),label:Text(_tx('الشات','Chats'))),
              NavigationRailDestination(icon:Icon(Icons.receipt_long_outlined),label:Text(_tx('الطلبات','Requests'))),
              NavigationRailDestination(icon:Icon(Icons.notifications_outlined),label:Text(_tx('الإشعارات','Alerts'))),
              NavigationRailDestination(icon:Icon(Icons.settings_outlined),label:Text(_tx('الإعدادات','Settings'))),
            ],
          ),
          const VerticalDivider(width:1),
          Expanded(child:content),
        ]);
      })),
      bottomNavigationBar:MediaQuery.of(context).size.width<900?NavigationBar(selectedIndex:tab,onDestinationSelected:(v)=>setState(()=>tab=v),destinations:[
        NavigationDestination(icon:Icon(Icons.dashboard_outlined),label:_tx('الرئيسية','Home')),
        NavigationDestination(icon:Icon(Icons.insights_outlined),label:_tx('التحليل','Analytics')),
        NavigationDestination(icon:Icon(Icons.forum_outlined),label:_tx('الشات','Chats')),
        NavigationDestination(icon:Icon(Icons.receipt_long_outlined),label:_tx('الطلبات','Requests')),
        NavigationDestination(icon:Icon(Icons.notifications_outlined),label:_tx('الإشعارات','Alerts')),
        NavigationDestination(icon:Icon(Icons.settings_outlined),label:_tx('الإعدادات','Settings')),
      ]):null,
    ));
  }

  String _money(dynamic value)=>(english?'EGP ':'ج.م ')+(double.tryParse(value?.toString()??'0')??0).toStringAsFixed(0);
  String _trend(dynamic value){final n=double.tryParse(value?.toString()??'');if(n==null)return _tr('لا توجد مقارنة');return (n>=0?'↑ ':'↓ ')+n.abs().toStringAsFixed(1)+'%';}
  Widget _finance()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('التحليل المالي',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),
    const Text('الإيرادات المحصلة فعليًا والمصروفات المسجلة وصافي الربح مقارنة بالشهر السابق.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Wrap(spacing:10,runSpacing:10,children:[
      _financeStat('الإيرادات',financeSummary['revenue'],_trend(financeSummary['revenue_change_pct']),Icons.south_west),
      _financeStat('المصروفات',financeSummary['expenses'],_trend(financeSummary['expense_change_pct']),Icons.north_east),
      _financeStat('صافي الربح',financeSummary['profit'],_trend(financeSummary['profit_change_pct']),Icons.account_balance_wallet_outlined),
      _marginStat(),
    ]),
    const SizedBox(height:18),
    Row(mainAxisAlignment:MainAxisAlignment.spaceBetween,children:[const Text('السجل الشهري',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),FilledButton.tonalIcon(onPressed:_addExpense,icon:const Icon(Icons.add),label:Text(_tr('مصروف')))]),
    ...financeMonthly.map((m){final rev=double.tryParse(m['revenue'].toString())??0,exp=double.tryParse(m['expenses'].toString())??0,profit=rev-exp,maxv=[rev,exp,profit.abs(),1.0].reduce((a,b)=>a>b?a:b);return Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(m['month']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.bold)),
      Text(_tr('إيرادات: ')+_money(rev)),LinearProgressIndicator(value:(rev/maxv).clamp(0,1),minHeight:7),
      Text(_tr('مصروفات: ')+_money(exp)),LinearProgressIndicator(value:(exp/maxv).clamp(0,1),minHeight:7),
      Text(_tr('صافي الربح: ')+_money(profit),style:TextStyle(fontWeight:FontWeight.bold,color:profit>=0?Colors.greenAccent:Colors.redAccent)),
    ])));}),
    const SizedBox(height:12),const Text('آخر الحركات',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...financeEntries.take(35).map((e)=>ListTile(dense:true,leading:Icon(e['source_type']=='expense'?Icons.remove_circle_outline:Icons.add_circle_outline,color:e['source_type']=='expense'?Colors.redAccent:Colors.greenAccent),title:Text(e['description']?.toString()??_tr('حركة مالية')),subtitle:Text((e['created_at']??'').toString()+' · '+(e['category']??e['source_type']??'').toString()),trailing:Text((e['source_type']=='expense'?'-':'+')+_money(e['amount_egp'])))),
  ]));
  Widget _financeStat(String title,dynamic value,String note,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:themePresets[selectedThemeIndex.value].accent),Text(title,style:const TextStyle(color:Colors.white60)),Text(_money(value),style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(note,style:const TextStyle(fontSize:11,color:Colors.white60))]))));
  Widget _marginStat(){
    final value=double.tryParse(financeSummary['profit_margin_pct']?.toString()??'');
    final shown=value==null?'—':value.toStringAsFixed(1)+'%';
    return SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[const Icon(Icons.percent,color:Color(0xFFD6AE6D)),const Text('هامش الربح',style:TextStyle(color:Colors.white60)),Text(shown,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),const Text('من إجمالي الإيرادات',style:TextStyle(fontSize:11,color:Colors.white60))]))));
  }
  Future<void> _addExpense() async {
    final amount=TextEditingController(),description=TextEditingController();String category='تشغيل';
    final ok=await showDialog<bool>(context:context,builder:(c)=>StatefulBuilder(builder:(c,setDialog)=>AlertDialog(title:Text(_tr('تسجيل مصروف')),content:Column(mainAxisSize:MainAxisSize.min,children:[
      TextField(controller:amount,keyboardType:const TextInputType.numberWithOptions(decimal:true),decoration:InputDecoration(labelText:_tr('القيمة بالجنيه'))),
      DropdownButtonFormField<String>(initialValue:category,items:const ['استضافة وخدمات','تسويق وإعلانات','عمولات ورسوم','تشغيل','أخرى'].map((x)=>DropdownMenuItem(value:x,child:Text(x))).toList(),onChanged:(v)=>setDialog(()=>category=v??'تشغيل')),
      TextField(controller:description,decoration:InputDecoration(labelText:_tr('وصف المصروف'))),
    ]),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,true),child:Text(_tr('حفظ')))])));
    if(ok!=true)return;
    try{await Api.request('/api/admin/finance',method:'POST',body:{'amount_egp':double.tryParse(amount.text),'category':category,'description':description.text},cookie:widget.cookie);await load();}
    catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Widget _chatInbox()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Row(children:[
      Expanded(child:Text(_tx('محادثات العملاء','Customer conversations'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold))),
      FilledButton.icon(onPressed:_startCustomerConversation,icon:const Icon(Icons.add_comment_outlined),label:Text(_tx('ابدأ محادثة','Start chat'))),
    ]),
    const SizedBox(height:8),
    Text(_tx('تقدر ترد على رسائل العملاء أو تبدأ محادثة جديدة من طرف الإدارة.','Reply to customer messages or start a new conversation as admin.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Text(_tx('رسائل زوار الموقع','Website visitor chats'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(chats.isEmpty)Text(_tx('لا توجد محادثات زوار حتى الآن.','No visitor chats yet.')),
    ...chats.map((c)=>Card(child:ListTile(leading:Icon(c['needs_human']==1?Icons.priority_high:Icons.chat_bubble_outline,color:c['needs_human']==1?Colors.orangeAccent:themePresets[selectedThemeIndex.value].accent),title:Text(c['guest_name']?.toString()??_tr('زائر')),subtitle:Text((c['guest_email']??_tr('بدون بريد')).toString()+' · '+(c['last_message']??'').toString(),maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(c['status']?.toString()??''),onTap:()=>_openChat(c)))),
    const SizedBox(height:18),
    Text(_tx('محادثات بدأتها الإدارة','Admin-initiated conversations'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(supportTickets.isEmpty)Text(_tx('لم تبدأ أي محادثات مع العملاء بعد.','No admin-initiated conversations yet.')),
    ...supportTickets.map((t)=>Card(child:ListTile(leading:const Icon(Icons.mark_chat_unread_outlined,color:Color(0xFF69D8FF)),title:Text('${t['subject']??_tr('محادثة')} · ${t['store_name']??''}'),subtitle:Text('${t['owner_email']??''} · ${t['last_message']??''}',maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(t['status']?.toString()??''),onTap:()=>_openSupportConversation(t)))),
  ]));
  Future<void> _startCustomerConversation() async {
    if(stores.isEmpty){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('لا توجد متاجر نشطة لبدء محادثة معها.'))));return;}
    String selected=stores.first['store_id'].toString();
    final subject=TextEditingController(text:_tr('رسالة من إدارة المنصة'));
    final message=TextEditingController();
    bool sending=false;
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('ابدأ محادثة مع عميل','Start a customer conversation')),
      content:SizedBox(width:480,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        DropdownButtonFormField<String>(value:selected,decoration:InputDecoration(labelText:_tx('اختار المتجر / العميل','Select store / customer')),items:stores.map((st)=>DropdownMenuItem<String>(value:st['store_id'].toString(),child:Text('${st['store_name']??_tr('متجر')} · ${st['owner_email']??''}',overflow:TextOverflow.ellipsis))).toList(),onChanged:(v){if(v!=null)setDialog(()=>selected=v);}),
        const SizedBox(height:10),
        TextField(controller:subject,decoration:InputDecoration(labelText:_tx('عنوان المحادثة','Conversation subject'))),
        const SizedBox(height:10),
        TextField(controller:message,minLines:3,maxLines:5,decoration:InputDecoration(labelText:_tx('اكتب أول رسالة للعميل','Write your first message'))),
      ]))),
      actions:[
        TextButton(onPressed:sending?null:()=>Navigator.pop(dialog),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:sending?null:()async{
          if(message.text.trim().length<5||subject.text.trim().length<4){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.'))));return;}
          setDialog(()=>sending=true);
          try{
            await Api.request('/api/admin/support',method:'POST',body:{'store_id':selected,'subject':subject.text.trim(),'message':message.text.trim()},cookie:widget.cookie);
            if(dialog.mounted)Navigator.pop(dialog);
            await load();
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.'))));
          }catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },child:Text(sending?_tx('جاري الإرسال...','Sending...'):_tx('إرسال وبدء المحادثة','Send and start chat'))),
      ],
    )));
    subject.dispose();message.dispose();
  }
  Future<void> _openSupportConversation(dynamic ticket) async {
    final path='/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}';
    final input=TextEditingController();
    Timer? timer;
    var messages=<dynamic>[];
    var status=ticket['status']?.toString()??'open';
    try{
      final initial=await Api.request(path,cookie:widget.cookie);
      messages=(initial['messages'] as List?)??[];
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));input.dispose();return;}
    if(!mounted){input.dispose();return;}
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog){
      timer??=Timer.periodic(const Duration(seconds:5),(_)async{try{final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);}catch(_){}});
      return AlertDialog(title:Text(ticket['subject']?.toString()??_tr('محادثة العميل')),content:SizedBox(width:520,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        Text('${ticket['store_name']??''} · ${ticket['owner_email']??''}',style:const TextStyle(color:Colors.white60,fontSize:12)),
        for(final m in messages)ListTile(dense:true,title:Text(m['sender_type']=='admin'?_tr('الإدارة'):_tr('العميل')),subtitle:Text(m['message']?.toString()??'')),
        TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
      ]))),actions:[
        TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
        FilledButton(onPressed:()async{final msg=input.text.trim();if(msg.length<2)return;try{await Api.request(path,method:'PATCH',body:{'message':msg},cookie:widget.cookie);input.clear();final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إرسال الرد'))),
        TextButton(onPressed:()async{try{await Api.request(path,method:'PATCH',body:{'status':'resolved'},cookie:widget.cookie);if(dialog.mounted)Navigator.pop(dialog);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إنهاء المحادثة'))),
      ]);
    }));
    timer?.cancel();input.dispose();
  }
  Future<void> _openChat(dynamic chat) async {
    final data=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
    if(!mounted)return;
    var messages=(data['messages'] as List?)??[];
    final input=TextEditingController();
    Timer? chatTimer;
    await showDialog<void>(
      context:context,
      builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialogState){
        chatTimer ??= Timer.periodic(const Duration(seconds:5),(_)async{
          try{
            final fresh=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
            if(dialog.mounted)setDialogState(()=>messages=(fresh['messages'] as List?)??[]);
          }catch(_){}
        });
        return AlertDialog(
        title:Text(chat['guest_name']?.toString()??_tr('محادثة العميل')),
        content:SizedBox(
          width:520,
          child:SingleChildScrollView(
            child:Column(
              mainAxisSize:MainAxisSize.min,
              children:[
                for(final m in messages)
                  ListTile(
                    dense:true,
                    title:Text(m['sender_type']=='admin'?_tr('الإدارة'):m['sender_type']=='assistant'?_tr('المساعد'):_tr('العميل')),
                    subtitle:Text(m['message']?.toString()??''),
                  ),
                TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
              ],
            ),
          ),
        ),
        actions:[
          TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
          FilledButton(
            onPressed:()async{
              final message=input.text.trim();
              if(message.length<2)return;
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'message':message},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إرسال الرد')),
          ),
          TextButton(
            onPressed:()async{
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'status':'resolved'},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إنهاء المحادثة')),
          ),
        ],
      );
      }),
    );
    chatTimer?.cancel();
    input.dispose();
  }

  Widget _overview()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('نظرة عامة','Overview'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    Row(children:[Expanded(child:_stat('المتاجر',stores.length,Icons.storefront)),const SizedBox(width:12),Expanded(child:_stat('الطلبات',requests.length,Icons.notifications_active_outlined))]),
    const SizedBox(height:18),const Text('حسابات المتاجر',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...stores.take(30).map((s)=>Card(child:ListTile(title:Text('${s['store_name']??_tr('متجر')}'),subtitle:Text('${s['owner_email']??''}'),trailing:PopupMenuButton<String>(initialValue:s['plan']?.toString(),onSelected:(v)=>_changePlan(s,v),itemBuilder:(c)=>[PopupMenuItem(value:'free',child:Text(_tr('التجربة'))),PopupMenuItem(value:'starter',child:Text('Starter')),PopupMenuItem(value:'pro',child:Text('Pro')),PopupMenuItem(value:'business',child:Text('Business'))],child:Chip(label:Text('${s['plan']??''}'))))))
  ]));
  Future<void> _changePlan(dynamic store,String plan) async {
    if(store['plan']==plan)return;
    try {
      await Api.request('/api/admin/${Uri.encodeComponent(store['store_id'].toString())}',method:'PATCH',body:{'plan':plan},cookie:widget.cookie);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم تغيير الباقة وتحديث السعر والثيم'))));
      await load();
    } catch(e) { if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ','')))); }
  }
  Widget _requests()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('الطلبات والمدفوعات','Requests & payments'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    const Text('طلبات تغيير الباقة',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(planRequests.isEmpty)Text(_tr('لا توجد طلبات تغيير باقة')),
    ...planRequests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:const Icon(Icons.workspace_premium_outlined,color:Color(0xFFD6AE6D)),title:Text('${r['display_requested_plan']??r['requested_plan']??_tr('باقة')} · ${r['store_name']??''}'),subtitle:Text('${r['owner_email']??''} · ${_tr('حالة الطلب: ')}${r['status']??''} · ${_tr('الدفع: ')}${r['payment_status']??_tr('غير مطلوب/غير مسجل')}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewPlan(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),const Text('طلبات التجديد',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(renewals.isEmpty)Text(_tr('لا توجد طلبات تجديد')),
    ...renewals.take(50).map((r)=>Card(child:ListTile(leading:const Icon(Icons.autorenew,color:Color(0xFFD6AE6D)),title:Text('${r['store_name']??_tr('متجر')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['owner_email']??''} · ${r['status']??''}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewRenewal(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),Text(_tx('مراجعة عمليات الدفع','Payment review'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(requests.isEmpty)Text(_tr('لا توجد عمليات دفع')),
    ...requests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:Icon(r['payment_status']=='completed'?Icons.verified:Icons.hourglass_top,color:r['payment_status']=='completed'?Colors.greenAccent:Colors.orangeAccent),title:Text('${r['requested_plan']??_tr('طلب')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['store_name']??''} · ${r['owner_email']??''}\n${r['payment_status']=='completed'?_tr('تم التحقق من الدفع'):_tr('بانتظار التحقق من الدفع')} · ${_tr('حالة الطلب: ')}${r['request_status']??_tr('لم يُنشأ بعد')}'),trailing:r['request_status']=='pending'&&r['payment_status']=='completed'?Wrap(spacing:4,children:[IconButton(tooltip:_tx('موافقة على الباقة','Approve plan'),onPressed:()=>_reviewPlan(r['id'].toString(),'approved'),icon:const Icon(Icons.check_circle,color:Colors.greenAccent)),IconButton(tooltip:_tx('رفض الطلب','Reject request'),onPressed:()=>_reviewPlan(r['id'].toString(),'rejected'),icon:const Icon(Icons.cancel_outlined,color:Colors.redAccent))]):Text(r['payment_status']?.toString()??''))))
  ]));
  Future<void> _reviewPlan(String id,String decision) async {try{await Api.request('/api/admin/plan-requests/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تمت الموافقة على تغيير الباقة':'تم رفض طلب تغيير الباقة')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Future<void> _reviewRenewal(String id,String decision) async {try{await Api.request('/api/admin/renewals/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تم اعتماد التجديد':'تم رفض التجديد')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Widget _notifications()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('الإشعارات والنشاط',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:12),
    if(notifications.isEmpty)Text(_tr('لا توجد أنشطة مسجلة حاليًا')),
    ...notifications.map((n)=>Card(child:ListTile(leading:Icon(_notificationIcon(n['type']?.toString()??''),color:const Color(0xFFD6AE6D)),title:Text(n['title']?.toString()??'نشاط جديد'),subtitle:Text('${n['store_name']??''} · ${n['detail']??''}'),trailing:Text(n['created_at']?.toString().split(' ').first??''))))
  ]));
  IconData _notificationIcon(String type)=>switch(type){'payment'=>Icons.payments_outlined,'renewal'=>Icons.autorenew,'plan'=>Icons.workspace_premium_outlined,'order'=>Icons.shopping_bag_outlined,'support'=>Icons.support_agent,'login'=>Icons.login,_=>Icons.notifications_outlined};
  Widget _settings()=>ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('إعدادات التطبيق','App settings'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:6),
    const Text('خصص شكل KHOFASH ADMIN من مكان واحد. الاختيارات محفوظة على هذا الجهاز.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:16),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.palette_outlined),SizedBox(width:9),Text('اختيار الثيم',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('6 ثيمات مختلفة مع معاينة مباشرة.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:8,runSpacing:8,children:[for(var i=0;i<themePresets.length;i++)ChoiceChip(label:Text(themePresets[i].name),selected:selectedThemeIndex.value==i,avatar:CircleAvatar(radius:7,backgroundColor:themePresets[i].accent),onSelected:(_)=>_saveTheme(i))]),
    ]))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.interests_outlined),SizedBox(width:9),Text('اختيار أيقونة الواجهة',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('اختار الرمز اللي يظهر داخل التطبيق بجوار اسمه.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:10,runSpacing:10,children:[for(var i=0;i<emblemIcons.length;i++)ChoiceChip(label:Icon(emblemIcons[i]),selected:selectedEmblemIndex.value==i,onSelected:(_)=>_saveEmblem(i))]),
    ]))),
    Card(child:ListTile(
      leading:Icon(updateAvailable?Icons.system_update_alt:Icons.verified_outlined,color:updateAvailable?Colors.lightGreenAccent:Colors.white70),
      title:Text(updateAvailable?'يتوفر تحديث جديد':'فحص تحديثات التطبيق'),
      subtitle:Text(updateChecking?'جاري فحص الإصدار...':updateAvailable?'الإصدار ${updateVersion??''} · اضغط لعرض طريقة التحديث':'الإصدار الحالي $appVersion'),
      trailing:FilledButton.tonal(onPressed:updateChecking?null:()=>updateAvailable?openAppUpdate():checkForAppUpdate(),child:Text(updateAvailable?'تحديث':'فحص')),
      onTap:updateAvailable?openAppUpdate:()=>checkForAppUpdate(),
    )),
    Card(child:ListTile(leading:const Icon(Icons.translate),title:Text(_tx('لغة التطبيق','App language')),subtitle:Text(english?'English':'العربية'),trailing:const Icon(Icons.swap_horiz),onTap:_toggleLanguage)),
     Card(child:ListTile(leading:const Icon(Icons.link),title:Text(_tr('موقع العملاء الرئيسي')),subtitle:const Text(apiBase),trailing:const Icon(Icons.open_in_new),onTap:()=>launchUrl(Uri.parse(apiBase)))),
    Card(child:ListTile(leading:const Icon(Icons.phonelink_lock),title:Text(_tr('قفل التطبيق برقم PIN')),subtitle:Text(_tr('اختيار 4 أو 6 أو 8 أرقام')),onTap:_setPin)),
    Card(child:ListTile(leading:const Icon(Icons.devices),title:Text(_tr('الأجهزة المسجل منها الدخول')),subtitle:Text(_tr('${devices.length} جهاز مسجل')),trailing:const Icon(Icons.chevron_right),onTap:_showDevices)),
    Card(child:ListTile(leading:const Icon(Icons.history),title:Text(_tr('سجل تسجيلات الدخول')),subtitle:Text(_tr('عرض آخر نشاط دخول للإدارة')),onTap:_showLoginEvents)),
    Card(child:ListTile(leading:Icon(Icons.notifications_active_outlined),title:Text(_tr('الإشعارات')),subtitle:Text(_tr('الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.')))),
    const SizedBox(height:12),OutlinedButton.icon(onPressed:widget.onLogout,icon:const Icon(Icons.logout),label:Text(_tr('تسجيل الخروج')))
  ]);
  Future<void> _saveTheme(int index) async {selectedThemeIndex.value=index;await storage.write(key:'app_theme_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _saveEmblem(int index) async {selectedEmblemIndex.value=index;await storage.write(key:'app_emblem_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _showDevices() async {
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(sheet)=>StatefulBuilder(builder:(context,setSheet)=>SafeArea(child:Padding(padding:const EdgeInsets.all(16),child:Column(mainAxisSize:MainAxisSize.min,children:[
      const Text('الأجهزة المسجل منها الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),const SizedBox(height:12),
      if(devices.isEmpty)Text(_tr('لا توجد أجهزة مسجلة')),
      ...devices.map((d)=>ListTile(leading:const Icon(Icons.devices),title:Text(d['device_name']?.toString()??'جهاز'),subtitle:Text('${d['platform']??''} · آخر نشاط: ${d['last_seen_at']??''}'),trailing:IconButton(icon:const Icon(Icons.logout,color:Colors.redAccent),onPressed:()async{try{await Api.request('/api/admin/devices/${Uri.encodeComponent(d['device_id'].toString())}',method:'DELETE',cookie:widget.cookie);devices.remove(d);setSheet((){});}catch(e){if(mounted)ScaffoldMessenger.of(this.context).showSnackBar(SnackBar(content:Text(e.toString())));}}))),
      const SizedBox(height:8),TextButton(onPressed:()=>Navigator.pop(sheet),child:Text(_tr('إغلاق')))
    ])))));
  }
  Future<void> _showLoginEvents() async {
    try {
      final result=await Api.request('/api/admin/login-events',cookie:widget.cookie);
      final events=(result['events'] as List?)??[];
      if(!mounted)return;
      await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(c)=>SafeArea(child:ListView(padding:const EdgeInsets.all(16),shrinkWrap:true,children:[
        const Text('سجل تسجيلات الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),
        if(events.isEmpty)Text(_tr('لا توجد تسجيلات دخول مسجلة')),
        ...events.map((e)=>ListTile(leading:const Icon(Icons.login),title:Text(e['email']?.toString()??''),subtitle:Text('${e['device_name']??''} · ${e['platform']??''} · ${e['created_at']??''}')))
      ])));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}
  }
  Widget _stat(String label,int value,IconData icon)=>Card(child:Padding(padding:const EdgeInsets.all(18),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:const Color(0xFFD6AE6D)),const SizedBox(height:12),Text('$value',style:const TextStyle(fontSize:28,fontWeight:FontWeight.bold)),Text(label,style:const TextStyle(color:Colors.white60))])));
  Future<void> _setPin() async {
    final length=await showModalBottomSheet<int>(context:context,builder:(c)=>SafeArea(child:Column(mainAxisSize:MainAxisSize.min,children:[for(final n in [4,6,8])ListTile(title:Text(_tr('$n أرقام')),onTap:()=>Navigator.pop(c,n)),ListTile(title:Text(_tr('إلغاء القفل')),onTap:()=>Navigator.pop(c,0))])));
    if(!mounted)return;
    if(length==null)return;
    if(length==0){await storage.delete(key:'app_pin');if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إيقاف PIN'))));return;}
    final ctrl=TextEditingController();
    final pin=await showDialog<String>(context:context,builder:(c)=>AlertDialog(title:Text(_tr('إنشاء PIN من $length أرقام')),content:TextField(controller:ctrl,keyboardType:TextInputType.number,maxLength:length,obscureText:true,decoration:const InputDecoration(hintText:'PIN')),actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,ctrl.text),child:Text(_tr('حفظ')))]));
    if(pin!=null&&RegExp(r'^[0-9]{' + length.toString() + r'}$').hasMatch(pin)){await storage.write(key:'app_pin',value:pin);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم حفظ PIN بأمان على الجهاز'))));}
  }
}).hasMatch(ar))return ar.replaceAll('أرقام','digits');
    if(RegExp(r'^\\d+ جهاز مسجل=>english?en:ar;
  Future<void> _restoreLanguage() async {final saved=await storage.read(key:'app_language');if(mounted)setState(()=>english=saved=='en');}
  Future<void> _toggleLanguage() async {setState(()=>english=!english);await storage.write(key:'app_language',value:english?'en':'ar');}
  Future<void> checkForAppUpdate({bool silent=false}) async {
    if(updateChecking)return;
    if(mounted)setState(()=>updateChecking=true);
    try{
      final manifestUri=Uri.parse('$apiBase/admin-app-update.json').replace(queryParameters:{
        'check':DateTime.now().millisecondsSinceEpoch.toString(),
      });
      final response=await http.get(manifestUri,headers:{
        'Cache-Control':'no-cache, no-store, max-age=0',
        'Pragma':'no-cache',
      }).timeout(const Duration(seconds:12));
      if(response.statusCode!=200)throw Exception('تعذر فحص التحديثات (HTTP ${response.statusCode})');
      final data=jsonDecode(response.body) as Map<String,dynamic>;
      final latest=(data['latest_version']??'1.0.0').toString();
      final current=appVersion;
      final available=_isNewerVersion(latest,current);
      if(!mounted)return;
      setState((){
        updateAvailable=available;
        updateVersion=latest;
        updateNotes=(data['release_notes']??'').toString();
        windowsUpdateUrl=(data['windows_url']??'').toString();
        iosUpdateUrl=(data['ios_url']??'').toString();
      });
      if(!silent){
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(available?'يتوفر تحديث جديد: $latest':'أنت تستخدم أحدث إصدار ($current)')));
      }
    }catch(e){
      if(!silent&&mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('تعذر فحص التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }finally{if(mounted)setState(()=>updateChecking=false);}
  }
  bool _isNewerVersion(String latest,String current){
    List<int> parts(String value)=>value.split(RegExp(r'[^0-9]+')).where((x)=>x.isNotEmpty).map((x)=>int.tryParse(x)??0).toList();
    final a=parts(latest),b=parts(current);
    for(var i=0;i<(a.length>b.length?a.length:b.length);i++){
      final x=i<a.length?a[i]:0,y=i<b.length?b[i]:0;
      if(x!=y)return x>y;
    }
    return false;
  }
  Future<void> openAppUpdate() async {
    await checkForAppUpdate(silent:true);
    if(!mounted)return;
    if(!updateAvailable){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('أنت تستخدم أحدث إصدار من التطبيق.'))));
      return;
    }
    if(Platform.isWindows){
      await _downloadAndInstallWindowsUpdate();
      return;
    }
    if(Platform.isIOS){
      if(!mounted)return;
      showDialog<void>(context:context,builder:(c)=>AlertDialog(
        title:Text(_tr('تحديث التطبيق متاح')),
        content:Text('الإصدار ${updateVersion??''} متاح. سيتم تثبيت تحديثات iPhone من خلال TestFlight أو App Store بعد نشر النسخة الموقّعة هناك.\\n\\n${updateNotes??''}'),
        actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('حسنًا')))],
      ));
    }
  }

  Future<void> _downloadAndInstallWindowsUpdate() async {
    final target=windowsUpdateUrl??'';
    final uri=Uri.tryParse(target);
    if(uri==null||uri.scheme!='https'||uri.host!='github.com'){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('رابط تحديث Windows غير صالح أو غير آمن.'))));
      return;
    }
    final messenger=ScaffoldMessenger.of(context);
    messenger.showSnackBar(SnackBar(content:Text(_tr('جاري تنزيل التحديث... لا تغلق التطبيق.'))));
    try{
      final response=await http.get(uri).timeout(const Duration(minutes:5));
      if(response.statusCode!=200||response.bodyBytes.length<1000000){
        throw Exception('تعذر تنزيل ملف التحديث (HTTP ${response.statusCode}).');
      }
      final temp=await Directory.systemTemp.createTemp('khofash_update_');
      final archive=File('${temp.path}\\khofash-update.zip');
      await archive.writeAsBytes(response.bodyBytes,flush:true);
      final installDir=File(Platform.resolvedExecutable).parent.path;
      final exeName=Platform.resolvedExecutable.split(Platform.pathSeparator).last;
      final script=File('${temp.path}\\install-update.ps1');
      await script.writeAsString(r'''
param([int]$ProcessId,[string]$Archive,[string]$InstallDir,[string]$ExeName,[string]$WorkDir)
$ErrorActionPreference = 'Stop'
try {
  $p = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
  if ($p) { $p.WaitForExit() }
  $extract = Join-Path $WorkDir 'expanded'
  New-Item -ItemType Directory -Force -Path $extract | Out-Null
  Expand-Archive -LiteralPath $Archive -DestinationPath $extract -Force
  $files = Get-ChildItem -LiteralPath $extract -Force
  if (-not ($files | Where-Object { $_.Name -eq $ExeName })) { throw 'Update package does not contain the application executable.' }
  & robocopy $extract $InstallDir /E /R:2 /W:1 /NFL /NDL /NJH /NJS
  if ($LASTEXITCODE -gt 7) { throw "File replacement failed (robocopy $LASTEXITCODE)." }
  Start-Process -FilePath (Join-Path $InstallDir $ExeName) -WorkingDirectory $InstallDir
  Remove-Item -LiteralPath $WorkDir -Recurse -Force -ErrorAction SilentlyContinue
} catch {
  $_ | Out-File -FilePath (Join-Path $WorkDir 'update-error.txt') -Encoding utf8
}
''',flush:true);
      await Process.start('powershell.exe',[
        '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script.path,
        '-ProcessId',pid.toString(),'-Archive',archive.path,'-InstallDir',installDir,
        '-ExeName',exeName,'-WorkDir',temp.path
      ],mode:ProcessStartMode.detached);
      exit(0);
    }catch(e){
      if(mounted)messenger.showSnackBar(SnackBar(content:Text('فشل تثبيت التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }
  }
  Future<void> _pollNotifications() async {try{final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);final chatResult=await Api.request('/api/admin/chat',cookie:widget.cookie);if(mounted)setState(()=>chats=(chatResult['chats'] as List?)??[]);final fresh=(n['notifications'] as List?)??[];if(!notificationsPrimed){seenNotificationIds.addAll(fresh.map((x)=>x['id'].toString()));notificationsPrimed=true;}else{final unseen=fresh.where((x)=>!seenNotificationIds.contains(x['id'].toString())).toList();seenNotificationIds.addAll(unseen.map((x)=>x['id'].toString()));if(unseen.isNotEmpty&&mounted){setState(()=>notifications=fresh);final item=unseen.first;ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('${item['title']??'إشعار جديد'} · ${item['store_name']??''}')));}}}catch(_){}}
  Future<void> load() async {
    setState(() { busy=true; error=null; });
    try {
      final s=await Api.request('/api/admin/stores',cookie:widget.cookie);
      final p=await Api.request('/api/admin/plan-requests',cookie:widget.cookie);
      final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);
      final d=await Api.request('/api/admin/devices',cookie:widget.cookie);
      final r=await Api.request('/api/admin/renewals',cookie:widget.cookie);
      final f=await Api.request('/api/admin/finance',cookie:widget.cookie);
      final c=await Api.request('/api/admin/chat',cookie:widget.cookie);
      final st=await Api.request('/api/admin/support',cookie:widget.cookie);
      stores=(s['stores'] as List?)??[];
      requests=(p['payment_intents'] as List?)??[];
      planRequests=(p['requests'] as List?)??[];
      renewals=(r['requests'] as List?)??[];
      notifications=(n['notifications'] as List?)??[];
      devices=(d['devices'] as List?)??[];
      financeSummary=Map<String,dynamic>.from(f['summary']??{});
      financeMonthly=(f['monthly'] as List?)??[];
      financeEntries=(f['entries'] as List?)??[];
      chats=(c['chats'] as List?)??[];
      supportTickets=(st['tickets'] as List?)??[];
      if(!notificationsPrimed){seenNotificationIds.addAll(notifications.map((x)=>x['id'].toString()));notificationsPrimed=true;}
    }catch(e){error=e.toString().replaceFirst('Exception: ','');}
    if(mounted)setState(()=>busy=false);
  }
  @override Widget build(BuildContext context){
    final pages=[_overview(),_finance(),_chatInbox(),_requests(),_notifications(),_settings()];
    return Directionality(textDirection:english?TextDirection.ltr:TextDirection.rtl,child:Scaffold(
      appBar:AppBar(title:Row(mainAxisSize:MainAxisSize.min,children:[Container(width:38,height:38,decoration:BoxDecoration(shape:BoxShape.circle,color:themePresets[selectedThemeIndex.value].surface,border:Border.all(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.65))),child:Icon(Icons.bolt,color:themePresets[selectedThemeIndex.value].accent,size:29)),const SizedBox(width:9),const Flexible(child:Text('KHOFASH ADMIN',overflow:TextOverflow.ellipsis,style:TextStyle(fontWeight:FontWeight.w900,letterSpacing:1.1)))]),actions:[IconButton(tooltip:_tx('محادثات العملاء','Customer chats'),onPressed:()=>setState(()=>tab=2),icon:Badge(isLabelVisible:chats.isNotEmpty,label:Text('${chats.length}'),child:const Icon(Icons.forum_outlined))),IconButton(tooltip:_tx('تغيير اللغة','Change language'),onPressed:_toggleLanguage,icon:Text(english?'ع':'EN',style:const TextStyle(fontWeight:FontWeight.w900))),if(updateAvailable)IconButton(tooltip:_tr('تحديث التطبيق متاح'),onPressed:openAppUpdate,icon:const Icon(Icons.system_update_alt,color:Colors.lightGreenAccent)),IconButton(tooltip:_tr('فحص تحديث التطبيق'),onPressed:()=>checkForAppUpdate(),icon:const Icon(Icons.update)),IconButton(tooltip:_tr('الإعدادات'),onPressed:()=>setState(()=>tab=5),icon:const Icon(Icons.settings_outlined)),IconButton(tooltip:_tr('تحديث البيانات'),onPressed:load,icon:const Icon(Icons.refresh))]),
      body:SafeArea(child:LayoutBuilder(builder:(context,constraints){
        if(busy)return const Center(child:CircularProgressIndicator());
        if(error!=null)return Center(child:Padding(padding:const EdgeInsets.all(20),child:Text(error!,textAlign:TextAlign.center)));
        final content=Stack(children:[const Positioned.fill(child:_LightningBackdrop()),Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:1180),child:pages[tab]))]);
        if(constraints.maxWidth<900)return content;
        return Row(children:[
          NavigationRail(
            backgroundColor:themePresets[selectedThemeIndex.value].surface,
            selectedIndex:tab,
            onDestinationSelected:(v)=>setState(()=>tab=v),
            labelType:NavigationRailLabelType.all,
            destinations:[
              NavigationRailDestination(icon:Icon(Icons.dashboard_outlined),label:Text(_tx('الرئيسية','Home'))),
              NavigationRailDestination(icon:Icon(Icons.insights_outlined),label:Text(_tx('التحليل','Analytics'))),
              NavigationRailDestination(icon:Icon(Icons.forum_outlined),label:Text(_tx('الشات','Chats'))),
              NavigationRailDestination(icon:Icon(Icons.receipt_long_outlined),label:Text(_tx('الطلبات','Requests'))),
              NavigationRailDestination(icon:Icon(Icons.notifications_outlined),label:Text(_tx('الإشعارات','Alerts'))),
              NavigationRailDestination(icon:Icon(Icons.settings_outlined),label:Text(_tx('الإعدادات','Settings'))),
            ],
          ),
          const VerticalDivider(width:1),
          Expanded(child:content),
        ]);
      })),
      bottomNavigationBar:MediaQuery.of(context).size.width<900?NavigationBar(selectedIndex:tab,onDestinationSelected:(v)=>setState(()=>tab=v),destinations:[
        NavigationDestination(icon:Icon(Icons.dashboard_outlined),label:_tx('الرئيسية','Home')),
        NavigationDestination(icon:Icon(Icons.insights_outlined),label:_tx('التحليل','Analytics')),
        NavigationDestination(icon:Icon(Icons.forum_outlined),label:_tx('الشات','Chats')),
        NavigationDestination(icon:Icon(Icons.receipt_long_outlined),label:_tx('الطلبات','Requests')),
        NavigationDestination(icon:Icon(Icons.notifications_outlined),label:_tx('الإشعارات','Alerts')),
        NavigationDestination(icon:Icon(Icons.settings_outlined),label:_tx('الإعدادات','Settings')),
      ]):null,
    ));
  }

  String _money(dynamic value)=>(english?'EGP ':'ج.م ')+(double.tryParse(value?.toString()??'0')??0).toStringAsFixed(0);
  String _trend(dynamic value){final n=double.tryParse(value?.toString()??'');if(n==null)return _tr('لا توجد مقارنة');return (n>=0?'↑ ':'↓ ')+n.abs().toStringAsFixed(1)+'%';}
  Widget _finance()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('التحليل المالي',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),
    const Text('الإيرادات المحصلة فعليًا والمصروفات المسجلة وصافي الربح مقارنة بالشهر السابق.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Wrap(spacing:10,runSpacing:10,children:[
      _financeStat('الإيرادات',financeSummary['revenue'],_trend(financeSummary['revenue_change_pct']),Icons.south_west),
      _financeStat('المصروفات',financeSummary['expenses'],_trend(financeSummary['expense_change_pct']),Icons.north_east),
      _financeStat('صافي الربح',financeSummary['profit'],_trend(financeSummary['profit_change_pct']),Icons.account_balance_wallet_outlined),
      _marginStat(),
    ]),
    const SizedBox(height:18),
    Row(mainAxisAlignment:MainAxisAlignment.spaceBetween,children:[const Text('السجل الشهري',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),FilledButton.tonalIcon(onPressed:_addExpense,icon:const Icon(Icons.add),label:Text(_tr('مصروف')))]),
    ...financeMonthly.map((m){final rev=double.tryParse(m['revenue'].toString())??0,exp=double.tryParse(m['expenses'].toString())??0,profit=rev-exp,maxv=[rev,exp,profit.abs(),1.0].reduce((a,b)=>a>b?a:b);return Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(m['month']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.bold)),
      Text(_tr('إيرادات: ')+_money(rev)),LinearProgressIndicator(value:(rev/maxv).clamp(0,1),minHeight:7),
      Text(_tr('مصروفات: ')+_money(exp)),LinearProgressIndicator(value:(exp/maxv).clamp(0,1),minHeight:7),
      Text(_tr('صافي الربح: ')+_money(profit),style:TextStyle(fontWeight:FontWeight.bold,color:profit>=0?Colors.greenAccent:Colors.redAccent)),
    ])));}),
    const SizedBox(height:12),const Text('آخر الحركات',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...financeEntries.take(35).map((e)=>ListTile(dense:true,leading:Icon(e['source_type']=='expense'?Icons.remove_circle_outline:Icons.add_circle_outline,color:e['source_type']=='expense'?Colors.redAccent:Colors.greenAccent),title:Text(e['description']?.toString()??_tr('حركة مالية')),subtitle:Text((e['created_at']??'').toString()+' · '+(e['category']??e['source_type']??'').toString()),trailing:Text((e['source_type']=='expense'?'-':'+')+_money(e['amount_egp'])))),
  ]));
  Widget _financeStat(String title,dynamic value,String note,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:themePresets[selectedThemeIndex.value].accent),Text(title,style:const TextStyle(color:Colors.white60)),Text(_money(value),style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(note,style:const TextStyle(fontSize:11,color:Colors.white60))]))));
  Widget _marginStat(){
    final value=double.tryParse(financeSummary['profit_margin_pct']?.toString()??'');
    final shown=value==null?'—':value.toStringAsFixed(1)+'%';
    return SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[const Icon(Icons.percent,color:Color(0xFFD6AE6D)),const Text('هامش الربح',style:TextStyle(color:Colors.white60)),Text(shown,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),const Text('من إجمالي الإيرادات',style:TextStyle(fontSize:11,color:Colors.white60))]))));
  }
  Future<void> _addExpense() async {
    final amount=TextEditingController(),description=TextEditingController();String category='تشغيل';
    final ok=await showDialog<bool>(context:context,builder:(c)=>StatefulBuilder(builder:(c,setDialog)=>AlertDialog(title:Text(_tr('تسجيل مصروف')),content:Column(mainAxisSize:MainAxisSize.min,children:[
      TextField(controller:amount,keyboardType:const TextInputType.numberWithOptions(decimal:true),decoration:InputDecoration(labelText:_tr('القيمة بالجنيه'))),
      DropdownButtonFormField<String>(initialValue:category,items:const ['استضافة وخدمات','تسويق وإعلانات','عمولات ورسوم','تشغيل','أخرى'].map((x)=>DropdownMenuItem(value:x,child:Text(x))).toList(),onChanged:(v)=>setDialog(()=>category=v??'تشغيل')),
      TextField(controller:description,decoration:InputDecoration(labelText:_tr('وصف المصروف'))),
    ]),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,true),child:Text(_tr('حفظ')))])));
    if(ok!=true)return;
    try{await Api.request('/api/admin/finance',method:'POST',body:{'amount_egp':double.tryParse(amount.text),'category':category,'description':description.text},cookie:widget.cookie);await load();}
    catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Widget _chatInbox()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Row(children:[
      Expanded(child:Text(_tx('محادثات العملاء','Customer conversations'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold))),
      FilledButton.icon(onPressed:_startCustomerConversation,icon:const Icon(Icons.add_comment_outlined),label:Text(_tx('ابدأ محادثة','Start chat'))),
    ]),
    const SizedBox(height:8),
    Text(_tx('تقدر ترد على رسائل العملاء أو تبدأ محادثة جديدة من طرف الإدارة.','Reply to customer messages or start a new conversation as admin.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Text(_tx('رسائل زوار الموقع','Website visitor chats'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(chats.isEmpty)Text(_tx('لا توجد محادثات زوار حتى الآن.','No visitor chats yet.')),
    ...chats.map((c)=>Card(child:ListTile(leading:Icon(c['needs_human']==1?Icons.priority_high:Icons.chat_bubble_outline,color:c['needs_human']==1?Colors.orangeAccent:themePresets[selectedThemeIndex.value].accent),title:Text(c['guest_name']?.toString()??_tr('زائر')),subtitle:Text((c['guest_email']??_tr('بدون بريد')).toString()+' · '+(c['last_message']??'').toString(),maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(c['status']?.toString()??''),onTap:()=>_openChat(c)))),
    const SizedBox(height:18),
    Text(_tx('محادثات بدأتها الإدارة','Admin-initiated conversations'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(supportTickets.isEmpty)Text(_tx('لم تبدأ أي محادثات مع العملاء بعد.','No admin-initiated conversations yet.')),
    ...supportTickets.map((t)=>Card(child:ListTile(leading:const Icon(Icons.mark_chat_unread_outlined,color:Color(0xFF69D8FF)),title:Text('${t['subject']??_tr('محادثة')} · ${t['store_name']??''}'),subtitle:Text('${t['owner_email']??''} · ${t['last_message']??''}',maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(t['status']?.toString()??''),onTap:()=>_openSupportConversation(t)))),
  ]));
  Future<void> _startCustomerConversation() async {
    if(stores.isEmpty){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('لا توجد متاجر نشطة لبدء محادثة معها.'))));return;}
    String selected=stores.first['store_id'].toString();
    final subject=TextEditingController(text:_tr('رسالة من إدارة المنصة'));
    final message=TextEditingController();
    bool sending=false;
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('ابدأ محادثة مع عميل','Start a customer conversation')),
      content:SizedBox(width:480,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        DropdownButtonFormField<String>(value:selected,decoration:InputDecoration(labelText:_tx('اختار المتجر / العميل','Select store / customer')),items:stores.map((st)=>DropdownMenuItem<String>(value:st['store_id'].toString(),child:Text('${st['store_name']??_tr('متجر')} · ${st['owner_email']??''}',overflow:TextOverflow.ellipsis))).toList(),onChanged:(v){if(v!=null)setDialog(()=>selected=v);}),
        const SizedBox(height:10),
        TextField(controller:subject,decoration:InputDecoration(labelText:_tx('عنوان المحادثة','Conversation subject'))),
        const SizedBox(height:10),
        TextField(controller:message,minLines:3,maxLines:5,decoration:InputDecoration(labelText:_tx('اكتب أول رسالة للعميل','Write your first message'))),
      ]))),
      actions:[
        TextButton(onPressed:sending?null:()=>Navigator.pop(dialog),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:sending?null:()async{
          if(message.text.trim().length<5||subject.text.trim().length<4){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.'))));return;}
          setDialog(()=>sending=true);
          try{
            await Api.request('/api/admin/support',method:'POST',body:{'store_id':selected,'subject':subject.text.trim(),'message':message.text.trim()},cookie:widget.cookie);
            if(dialog.mounted)Navigator.pop(dialog);
            await load();
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.'))));
          }catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },child:Text(sending?_tx('جاري الإرسال...','Sending...'):_tx('إرسال وبدء المحادثة','Send and start chat'))),
      ],
    )));
    subject.dispose();message.dispose();
  }
  Future<void> _openSupportConversation(dynamic ticket) async {
    final path='/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}';
    final input=TextEditingController();
    Timer? timer;
    var messages=<dynamic>[];
    var status=ticket['status']?.toString()??'open';
    try{
      final initial=await Api.request(path,cookie:widget.cookie);
      messages=(initial['messages'] as List?)??[];
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));input.dispose();return;}
    if(!mounted){input.dispose();return;}
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog){
      timer??=Timer.periodic(const Duration(seconds:5),(_)async{try{final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);}catch(_){}});
      return AlertDialog(title:Text(ticket['subject']?.toString()??_tr('محادثة العميل')),content:SizedBox(width:520,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        Text('${ticket['store_name']??''} · ${ticket['owner_email']??''}',style:const TextStyle(color:Colors.white60,fontSize:12)),
        for(final m in messages)ListTile(dense:true,title:Text(m['sender_type']=='admin'?_tr('الإدارة'):_tr('العميل')),subtitle:Text(m['message']?.toString()??'')),
        TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
      ]))),actions:[
        TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
        FilledButton(onPressed:()async{final msg=input.text.trim();if(msg.length<2)return;try{await Api.request(path,method:'PATCH',body:{'message':msg},cookie:widget.cookie);input.clear();final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إرسال الرد'))),
        TextButton(onPressed:()async{try{await Api.request(path,method:'PATCH',body:{'status':'resolved'},cookie:widget.cookie);if(dialog.mounted)Navigator.pop(dialog);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إنهاء المحادثة'))),
      ]);
    }));
    timer?.cancel();input.dispose();
  }
  Future<void> _openChat(dynamic chat) async {
    final data=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
    if(!mounted)return;
    var messages=(data['messages'] as List?)??[];
    final input=TextEditingController();
    Timer? chatTimer;
    await showDialog<void>(
      context:context,
      builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialogState){
        chatTimer ??= Timer.periodic(const Duration(seconds:5),(_)async{
          try{
            final fresh=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
            if(dialog.mounted)setDialogState(()=>messages=(fresh['messages'] as List?)??[]);
          }catch(_){}
        });
        return AlertDialog(
        title:Text(chat['guest_name']?.toString()??_tr('محادثة العميل')),
        content:SizedBox(
          width:520,
          child:SingleChildScrollView(
            child:Column(
              mainAxisSize:MainAxisSize.min,
              children:[
                for(final m in messages)
                  ListTile(
                    dense:true,
                    title:Text(m['sender_type']=='admin'?_tr('الإدارة'):m['sender_type']=='assistant'?_tr('المساعد'):_tr('العميل')),
                    subtitle:Text(m['message']?.toString()??''),
                  ),
                TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
              ],
            ),
          ),
        ),
        actions:[
          TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
          FilledButton(
            onPressed:()async{
              final message=input.text.trim();
              if(message.length<2)return;
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'message':message},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إرسال الرد')),
          ),
          TextButton(
            onPressed:()async{
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'status':'resolved'},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إنهاء المحادثة')),
          ),
        ],
      );
      }),
    );
    chatTimer?.cancel();
    input.dispose();
  }

  Widget _overview()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('نظرة عامة','Overview'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    Row(children:[Expanded(child:_stat('المتاجر',stores.length,Icons.storefront)),const SizedBox(width:12),Expanded(child:_stat('الطلبات',requests.length,Icons.notifications_active_outlined))]),
    const SizedBox(height:18),const Text('حسابات المتاجر',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...stores.take(30).map((s)=>Card(child:ListTile(title:Text('${s['store_name']??_tr('متجر')}'),subtitle:Text('${s['owner_email']??''}'),trailing:PopupMenuButton<String>(initialValue:s['plan']?.toString(),onSelected:(v)=>_changePlan(s,v),itemBuilder:(c)=>[PopupMenuItem(value:'free',child:Text(_tr('التجربة'))),PopupMenuItem(value:'starter',child:Text('Starter')),PopupMenuItem(value:'pro',child:Text('Pro')),PopupMenuItem(value:'business',child:Text('Business'))],child:Chip(label:Text('${s['plan']??''}'))))))
  ]));
  Future<void> _changePlan(dynamic store,String plan) async {
    if(store['plan']==plan)return;
    try {
      await Api.request('/api/admin/${Uri.encodeComponent(store['store_id'].toString())}',method:'PATCH',body:{'plan':plan},cookie:widget.cookie);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم تغيير الباقة وتحديث السعر والثيم'))));
      await load();
    } catch(e) { if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ','')))); }
  }
  Widget _requests()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('الطلبات والمدفوعات','Requests & payments'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    const Text('طلبات تغيير الباقة',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(planRequests.isEmpty)Text(_tr('لا توجد طلبات تغيير باقة')),
    ...planRequests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:const Icon(Icons.workspace_premium_outlined,color:Color(0xFFD6AE6D)),title:Text('${r['display_requested_plan']??r['requested_plan']??_tr('باقة')} · ${r['store_name']??''}'),subtitle:Text('${r['owner_email']??''} · ${_tr('حالة الطلب: ')}${r['status']??''} · ${_tr('الدفع: ')}${r['payment_status']??_tr('غير مطلوب/غير مسجل')}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewPlan(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),const Text('طلبات التجديد',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(renewals.isEmpty)Text(_tr('لا توجد طلبات تجديد')),
    ...renewals.take(50).map((r)=>Card(child:ListTile(leading:const Icon(Icons.autorenew,color:Color(0xFFD6AE6D)),title:Text('${r['store_name']??_tr('متجر')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['owner_email']??''} · ${r['status']??''}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewRenewal(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),Text(_tx('مراجعة عمليات الدفع','Payment review'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(requests.isEmpty)Text(_tr('لا توجد عمليات دفع')),
    ...requests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:Icon(r['payment_status']=='completed'?Icons.verified:Icons.hourglass_top,color:r['payment_status']=='completed'?Colors.greenAccent:Colors.orangeAccent),title:Text('${r['requested_plan']??_tr('طلب')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['store_name']??''} · ${r['owner_email']??''}\n${r['payment_status']=='completed'?_tr('تم التحقق من الدفع'):_tr('بانتظار التحقق من الدفع')} · ${_tr('حالة الطلب: ')}${r['request_status']??_tr('لم يُنشأ بعد')}'),trailing:r['request_status']=='pending'&&r['payment_status']=='completed'?Wrap(spacing:4,children:[IconButton(tooltip:_tx('موافقة على الباقة','Approve plan'),onPressed:()=>_reviewPlan(r['id'].toString(),'approved'),icon:const Icon(Icons.check_circle,color:Colors.greenAccent)),IconButton(tooltip:_tx('رفض الطلب','Reject request'),onPressed:()=>_reviewPlan(r['id'].toString(),'rejected'),icon:const Icon(Icons.cancel_outlined,color:Colors.redAccent))]):Text(r['payment_status']?.toString()??''))))
  ]));
  Future<void> _reviewPlan(String id,String decision) async {try{await Api.request('/api/admin/plan-requests/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تمت الموافقة على تغيير الباقة':'تم رفض طلب تغيير الباقة')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Future<void> _reviewRenewal(String id,String decision) async {try{await Api.request('/api/admin/renewals/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تم اعتماد التجديد':'تم رفض التجديد')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Widget _notifications()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('الإشعارات والنشاط',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:12),
    if(notifications.isEmpty)Text(_tr('لا توجد أنشطة مسجلة حاليًا')),
    ...notifications.map((n)=>Card(child:ListTile(leading:Icon(_notificationIcon(n['type']?.toString()??''),color:const Color(0xFFD6AE6D)),title:Text(n['title']?.toString()??'نشاط جديد'),subtitle:Text('${n['store_name']??''} · ${n['detail']??''}'),trailing:Text(n['created_at']?.toString().split(' ').first??''))))
  ]));
  IconData _notificationIcon(String type)=>switch(type){'payment'=>Icons.payments_outlined,'renewal'=>Icons.autorenew,'plan'=>Icons.workspace_premium_outlined,'order'=>Icons.shopping_bag_outlined,'support'=>Icons.support_agent,'login'=>Icons.login,_=>Icons.notifications_outlined};
  Widget _settings()=>ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('إعدادات التطبيق','App settings'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:6),
    const Text('خصص شكل KHOFASH ADMIN من مكان واحد. الاختيارات محفوظة على هذا الجهاز.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:16),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.palette_outlined),SizedBox(width:9),Text('اختيار الثيم',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('6 ثيمات مختلفة مع معاينة مباشرة.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:8,runSpacing:8,children:[for(var i=0;i<themePresets.length;i++)ChoiceChip(label:Text(themePresets[i].name),selected:selectedThemeIndex.value==i,avatar:CircleAvatar(radius:7,backgroundColor:themePresets[i].accent),onSelected:(_)=>_saveTheme(i))]),
    ]))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.interests_outlined),SizedBox(width:9),Text('اختيار أيقونة الواجهة',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('اختار الرمز اللي يظهر داخل التطبيق بجوار اسمه.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:10,runSpacing:10,children:[for(var i=0;i<emblemIcons.length;i++)ChoiceChip(label:Icon(emblemIcons[i]),selected:selectedEmblemIndex.value==i,onSelected:(_)=>_saveEmblem(i))]),
    ]))),
    Card(child:ListTile(
      leading:Icon(updateAvailable?Icons.system_update_alt:Icons.verified_outlined,color:updateAvailable?Colors.lightGreenAccent:Colors.white70),
      title:Text(updateAvailable?'يتوفر تحديث جديد':'فحص تحديثات التطبيق'),
      subtitle:Text(updateChecking?'جاري فحص الإصدار...':updateAvailable?'الإصدار ${updateVersion??''} · اضغط لعرض طريقة التحديث':'الإصدار الحالي $appVersion'),
      trailing:FilledButton.tonal(onPressed:updateChecking?null:()=>updateAvailable?openAppUpdate():checkForAppUpdate(),child:Text(updateAvailable?'تحديث':'فحص')),
      onTap:updateAvailable?openAppUpdate:()=>checkForAppUpdate(),
    )),
    Card(child:ListTile(leading:const Icon(Icons.translate),title:Text(_tx('لغة التطبيق','App language')),subtitle:Text(english?'English':'العربية'),trailing:const Icon(Icons.swap_horiz),onTap:_toggleLanguage)),
     Card(child:ListTile(leading:const Icon(Icons.link),title:Text(_tr('موقع العملاء الرئيسي')),subtitle:const Text(apiBase),trailing:const Icon(Icons.open_in_new),onTap:()=>launchUrl(Uri.parse(apiBase)))),
    Card(child:ListTile(leading:const Icon(Icons.phonelink_lock),title:Text(_tr('قفل التطبيق برقم PIN')),subtitle:Text(_tr('اختيار 4 أو 6 أو 8 أرقام')),onTap:_setPin)),
    Card(child:ListTile(leading:const Icon(Icons.devices),title:Text(_tr('الأجهزة المسجل منها الدخول')),subtitle:Text(_tr('${devices.length} جهاز مسجل')),trailing:const Icon(Icons.chevron_right),onTap:_showDevices)),
    Card(child:ListTile(leading:const Icon(Icons.history),title:Text(_tr('سجل تسجيلات الدخول')),subtitle:Text(_tr('عرض آخر نشاط دخول للإدارة')),onTap:_showLoginEvents)),
    Card(child:ListTile(leading:Icon(Icons.notifications_active_outlined),title:Text(_tr('الإشعارات')),subtitle:Text(_tr('الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.')))),
    const SizedBox(height:12),OutlinedButton.icon(onPressed:widget.onLogout,icon:const Icon(Icons.logout),label:Text(_tr('تسجيل الخروج')))
  ]);
  Future<void> _saveTheme(int index) async {selectedThemeIndex.value=index;await storage.write(key:'app_theme_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _saveEmblem(int index) async {selectedEmblemIndex.value=index;await storage.write(key:'app_emblem_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _showDevices() async {
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(sheet)=>StatefulBuilder(builder:(context,setSheet)=>SafeArea(child:Padding(padding:const EdgeInsets.all(16),child:Column(mainAxisSize:MainAxisSize.min,children:[
      const Text('الأجهزة المسجل منها الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),const SizedBox(height:12),
      if(devices.isEmpty)Text(_tr('لا توجد أجهزة مسجلة')),
      ...devices.map((d)=>ListTile(leading:const Icon(Icons.devices),title:Text(d['device_name']?.toString()??'جهاز'),subtitle:Text('${d['platform']??''} · آخر نشاط: ${d['last_seen_at']??''}'),trailing:IconButton(icon:const Icon(Icons.logout,color:Colors.redAccent),onPressed:()async{try{await Api.request('/api/admin/devices/${Uri.encodeComponent(d['device_id'].toString())}',method:'DELETE',cookie:widget.cookie);devices.remove(d);setSheet((){});}catch(e){if(mounted)ScaffoldMessenger.of(this.context).showSnackBar(SnackBar(content:Text(e.toString())));}}))),
      const SizedBox(height:8),TextButton(onPressed:()=>Navigator.pop(sheet),child:Text(_tr('إغلاق')))
    ])))));
  }
  Future<void> _showLoginEvents() async {
    try {
      final result=await Api.request('/api/admin/login-events',cookie:widget.cookie);
      final events=(result['events'] as List?)??[];
      if(!mounted)return;
      await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(c)=>SafeArea(child:ListView(padding:const EdgeInsets.all(16),shrinkWrap:true,children:[
        const Text('سجل تسجيلات الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),
        if(events.isEmpty)Text(_tr('لا توجد تسجيلات دخول مسجلة')),
        ...events.map((e)=>ListTile(leading:const Icon(Icons.login),title:Text(e['email']?.toString()??''),subtitle:Text('${e['device_name']??''} · ${e['platform']??''} · ${e['created_at']??''}')))
      ])));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}
  }
  Widget _stat(String label,int value,IconData icon)=>Card(child:Padding(padding:const EdgeInsets.all(18),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:const Color(0xFFD6AE6D)),const SizedBox(height:12),Text('$value',style:const TextStyle(fontSize:28,fontWeight:FontWeight.bold)),Text(label,style:const TextStyle(color:Colors.white60))])));
  Future<void> _setPin() async {
    final length=await showModalBottomSheet<int>(context:context,builder:(c)=>SafeArea(child:Column(mainAxisSize:MainAxisSize.min,children:[for(final n in [4,6,8])ListTile(title:Text(_tr('$n أرقام')),onTap:()=>Navigator.pop(c,n)),ListTile(title:Text(_tr('إلغاء القفل')),onTap:()=>Navigator.pop(c,0))])));
    if(!mounted)return;
    if(length==null)return;
    if(length==0){await storage.delete(key:'app_pin');if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إيقاف PIN'))));return;}
    final ctrl=TextEditingController();
    final pin=await showDialog<String>(context:context,builder:(c)=>AlertDialog(title:Text(_tr('إنشاء PIN من $length أرقام')),content:TextField(controller:ctrl,keyboardType:TextInputType.number,maxLength:length,obscureText:true,decoration:const InputDecoration(hintText:'PIN')),actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,ctrl.text),child:Text(_tr('حفظ')))]));
    if(pin!=null&&RegExp(r'^[0-9]{' + length.toString() + r'}$').hasMatch(pin)){await storage.write(key:'app_pin',value:pin);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم حفظ PIN بأمان على الجهاز'))));}
  }
}).hasMatch(ar))return ar.replaceAll('أرقام','digits');
    if(RegExp(r'^\\d+ جهاز مسجل  String _tx(String ar,String en)=>english?en:ar;
  Future<void> _restoreLanguage() async {final saved=await storage.read(key:'app_language');if(mounted)setState(()=>english=saved=='en');}
  Future<void> _toggleLanguage() async {setState(()=>english=!english);await storage.write(key:'app_language',value:english?'en':'ar');}
  Future<void> checkForAppUpdate({bool silent=false}) async {
    if(updateChecking)return;
    if(mounted)setState(()=>updateChecking=true);
    try{
      final manifestUri=Uri.parse('$apiBase/admin-app-update.json').replace(queryParameters:{
        'check':DateTime.now().millisecondsSinceEpoch.toString(),
      });
      final response=await http.get(manifestUri,headers:{
        'Cache-Control':'no-cache, no-store, max-age=0',
        'Pragma':'no-cache',
      }).timeout(const Duration(seconds:12));
      if(response.statusCode!=200)throw Exception('تعذر فحص التحديثات (HTTP ${response.statusCode})');
      final data=jsonDecode(response.body) as Map<String,dynamic>;
      final latest=(data['latest_version']??'1.0.0').toString();
      final current=appVersion;
      final available=_isNewerVersion(latest,current);
      if(!mounted)return;
      setState((){
        updateAvailable=available;
        updateVersion=latest;
        updateNotes=(data['release_notes']??'').toString();
        windowsUpdateUrl=(data['windows_url']??'').toString();
        iosUpdateUrl=(data['ios_url']??'').toString();
      });
      if(!silent){
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(available?'يتوفر تحديث جديد: $latest':'أنت تستخدم أحدث إصدار ($current)')));
      }
    }catch(e){
      if(!silent&&mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('تعذر فحص التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }finally{if(mounted)setState(()=>updateChecking=false);}
  }
  bool _isNewerVersion(String latest,String current){
    List<int> parts(String value)=>value.split(RegExp(r'[^0-9]+')).where((x)=>x.isNotEmpty).map((x)=>int.tryParse(x)??0).toList();
    final a=parts(latest),b=parts(current);
    for(var i=0;i<(a.length>b.length?a.length:b.length);i++){
      final x=i<a.length?a[i]:0,y=i<b.length?b[i]:0;
      if(x!=y)return x>y;
    }
    return false;
  }
  Future<void> openAppUpdate() async {
    await checkForAppUpdate(silent:true);
    if(!mounted)return;
    if(!updateAvailable){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('أنت تستخدم أحدث إصدار من التطبيق.'))));
      return;
    }
    if(Platform.isWindows){
      await _downloadAndInstallWindowsUpdate();
      return;
    }
    if(Platform.isIOS){
      if(!mounted)return;
      showDialog<void>(context:context,builder:(c)=>AlertDialog(
        title:Text(_tr('تحديث التطبيق متاح')),
        content:Text('الإصدار ${updateVersion??''} متاح. سيتم تثبيت تحديثات iPhone من خلال TestFlight أو App Store بعد نشر النسخة الموقّعة هناك.\\n\\n${updateNotes??''}'),
        actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('حسنًا')))],
      ));
    }
  }

  Future<void> _downloadAndInstallWindowsUpdate() async {
    final target=windowsUpdateUrl??'';
    final uri=Uri.tryParse(target);
    if(uri==null||uri.scheme!='https'||uri.host!='github.com'){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('رابط تحديث Windows غير صالح أو غير آمن.'))));
      return;
    }
    final messenger=ScaffoldMessenger.of(context);
    messenger.showSnackBar(SnackBar(content:Text(_tr('جاري تنزيل التحديث... لا تغلق التطبيق.'))));
    try{
      final response=await http.get(uri).timeout(const Duration(minutes:5));
      if(response.statusCode!=200||response.bodyBytes.length<1000000){
        throw Exception('تعذر تنزيل ملف التحديث (HTTP ${response.statusCode}).');
      }
      final temp=await Directory.systemTemp.createTemp('khofash_update_');
      final archive=File('${temp.path}\\khofash-update.zip');
      await archive.writeAsBytes(response.bodyBytes,flush:true);
      final installDir=File(Platform.resolvedExecutable).parent.path;
      final exeName=Platform.resolvedExecutable.split(Platform.pathSeparator).last;
      final script=File('${temp.path}\\install-update.ps1');
      await script.writeAsString(r'''
param([int]$ProcessId,[string]$Archive,[string]$InstallDir,[string]$ExeName,[string]$WorkDir)
$ErrorActionPreference = 'Stop'
try {
  $p = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
  if ($p) { $p.WaitForExit() }
  $extract = Join-Path $WorkDir 'expanded'
  New-Item -ItemType Directory -Force -Path $extract | Out-Null
  Expand-Archive -LiteralPath $Archive -DestinationPath $extract -Force
  $files = Get-ChildItem -LiteralPath $extract -Force
  if (-not ($files | Where-Object { $_.Name -eq $ExeName })) { throw 'Update package does not contain the application executable.' }
  & robocopy $extract $InstallDir /E /R:2 /W:1 /NFL /NDL /NJH /NJS
  if ($LASTEXITCODE -gt 7) { throw "File replacement failed (robocopy $LASTEXITCODE)." }
  Start-Process -FilePath (Join-Path $InstallDir $ExeName) -WorkingDirectory $InstallDir
  Remove-Item -LiteralPath $WorkDir -Recurse -Force -ErrorAction SilentlyContinue
} catch {
  $_ | Out-File -FilePath (Join-Path $WorkDir 'update-error.txt') -Encoding utf8
}
''',flush:true);
      await Process.start('powershell.exe',[
        '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script.path,
        '-ProcessId',pid.toString(),'-Archive',archive.path,'-InstallDir',installDir,
        '-ExeName',exeName,'-WorkDir',temp.path
      ],mode:ProcessStartMode.detached);
      exit(0);
    }catch(e){
      if(mounted)messenger.showSnackBar(SnackBar(content:Text('فشل تثبيت التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }
  }
  Future<void> _pollNotifications() async {try{final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);final chatResult=await Api.request('/api/admin/chat',cookie:widget.cookie);if(mounted)setState(()=>chats=(chatResult['chats'] as List?)??[]);final fresh=(n['notifications'] as List?)??[];if(!notificationsPrimed){seenNotificationIds.addAll(fresh.map((x)=>x['id'].toString()));notificationsPrimed=true;}else{final unseen=fresh.where((x)=>!seenNotificationIds.contains(x['id'].toString())).toList();seenNotificationIds.addAll(unseen.map((x)=>x['id'].toString()));if(unseen.isNotEmpty&&mounted){setState(()=>notifications=fresh);final item=unseen.first;ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('${item['title']??'إشعار جديد'} · ${item['store_name']??''}')));}}}catch(_){}}
  Future<void> load() async {
    setState(() { busy=true; error=null; });
    try {
      final s=await Api.request('/api/admin/stores',cookie:widget.cookie);
      final p=await Api.request('/api/admin/plan-requests',cookie:widget.cookie);
      final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);
      final d=await Api.request('/api/admin/devices',cookie:widget.cookie);
      final r=await Api.request('/api/admin/renewals',cookie:widget.cookie);
      final f=await Api.request('/api/admin/finance',cookie:widget.cookie);
      final c=await Api.request('/api/admin/chat',cookie:widget.cookie);
      final st=await Api.request('/api/admin/support',cookie:widget.cookie);
      stores=(s['stores'] as List?)??[];
      requests=(p['payment_intents'] as List?)??[];
      planRequests=(p['requests'] as List?)??[];
      renewals=(r['requests'] as List?)??[];
      notifications=(n['notifications'] as List?)??[];
      devices=(d['devices'] as List?)??[];
      financeSummary=Map<String,dynamic>.from(f['summary']??{});
      financeMonthly=(f['monthly'] as List?)??[];
      financeEntries=(f['entries'] as List?)??[];
      chats=(c['chats'] as List?)??[];
      supportTickets=(st['tickets'] as List?)??[];
      if(!notificationsPrimed){seenNotificationIds.addAll(notifications.map((x)=>x['id'].toString()));notificationsPrimed=true;}
    }catch(e){error=e.toString().replaceFirst('Exception: ','');}
    if(mounted)setState(()=>busy=false);
  }
  @override Widget build(BuildContext context){
    final pages=[_overview(),_finance(),_chatInbox(),_requests(),_notifications(),_settings()];
    return Directionality(textDirection:english?TextDirection.ltr:TextDirection.rtl,child:Scaffold(
      appBar:AppBar(title:Row(mainAxisSize:MainAxisSize.min,children:[Container(width:38,height:38,decoration:BoxDecoration(shape:BoxShape.circle,color:themePresets[selectedThemeIndex.value].surface,border:Border.all(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.65))),child:Icon(Icons.bolt,color:themePresets[selectedThemeIndex.value].accent,size:29)),const SizedBox(width:9),const Flexible(child:Text('KHOFASH ADMIN',overflow:TextOverflow.ellipsis,style:TextStyle(fontWeight:FontWeight.w900,letterSpacing:1.1)))]),actions:[IconButton(tooltip:_tx('محادثات العملاء','Customer chats'),onPressed:()=>setState(()=>tab=2),icon:Badge(isLabelVisible:chats.isNotEmpty,label:Text('${chats.length}'),child:const Icon(Icons.forum_outlined))),IconButton(tooltip:_tx('تغيير اللغة','Change language'),onPressed:_toggleLanguage,icon:Text(english?'ع':'EN',style:const TextStyle(fontWeight:FontWeight.w900))),if(updateAvailable)IconButton(tooltip:_tr('تحديث التطبيق متاح'),onPressed:openAppUpdate,icon:const Icon(Icons.system_update_alt,color:Colors.lightGreenAccent)),IconButton(tooltip:_tr('فحص تحديث التطبيق'),onPressed:()=>checkForAppUpdate(),icon:const Icon(Icons.update)),IconButton(tooltip:_tr('الإعدادات'),onPressed:()=>setState(()=>tab=5),icon:const Icon(Icons.settings_outlined)),IconButton(tooltip:_tr('تحديث البيانات'),onPressed:load,icon:const Icon(Icons.refresh))]),
      body:SafeArea(child:LayoutBuilder(builder:(context,constraints){
        if(busy)return const Center(child:CircularProgressIndicator());
        if(error!=null)return Center(child:Padding(padding:const EdgeInsets.all(20),child:Text(error!,textAlign:TextAlign.center)));
        final content=Stack(children:[const Positioned.fill(child:_LightningBackdrop()),Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:1180),child:pages[tab]))]);
        if(constraints.maxWidth<900)return content;
        return Row(children:[
          NavigationRail(
            backgroundColor:themePresets[selectedThemeIndex.value].surface,
            selectedIndex:tab,
            onDestinationSelected:(v)=>setState(()=>tab=v),
            labelType:NavigationRailLabelType.all,
            destinations:[
              NavigationRailDestination(icon:Icon(Icons.dashboard_outlined),label:Text(_tx('الرئيسية','Home'))),
              NavigationRailDestination(icon:Icon(Icons.insights_outlined),label:Text(_tx('التحليل','Analytics'))),
              NavigationRailDestination(icon:Icon(Icons.forum_outlined),label:Text(_tx('الشات','Chats'))),
              NavigationRailDestination(icon:Icon(Icons.receipt_long_outlined),label:Text(_tx('الطلبات','Requests'))),
              NavigationRailDestination(icon:Icon(Icons.notifications_outlined),label:Text(_tx('الإشعارات','Alerts'))),
              NavigationRailDestination(icon:Icon(Icons.settings_outlined),label:Text(_tx('الإعدادات','Settings'))),
            ],
          ),
          const VerticalDivider(width:1),
          Expanded(child:content),
        ]);
      })),
      bottomNavigationBar:MediaQuery.of(context).size.width<900?NavigationBar(selectedIndex:tab,onDestinationSelected:(v)=>setState(()=>tab=v),destinations:[
        NavigationDestination(icon:Icon(Icons.dashboard_outlined),label:_tx('الرئيسية','Home')),
        NavigationDestination(icon:Icon(Icons.insights_outlined),label:_tx('التحليل','Analytics')),
        NavigationDestination(icon:Icon(Icons.forum_outlined),label:_tx('الشات','Chats')),
        NavigationDestination(icon:Icon(Icons.receipt_long_outlined),label:_tx('الطلبات','Requests')),
        NavigationDestination(icon:Icon(Icons.notifications_outlined),label:_tx('الإشعارات','Alerts')),
        NavigationDestination(icon:Icon(Icons.settings_outlined),label:_tx('الإعدادات','Settings')),
      ]):null,
    ));
  }

  String _money(dynamic value)=>(english?'EGP ':'ج.م ')+(double.tryParse(value?.toString()??'0')??0).toStringAsFixed(0);
  String _trend(dynamic value){final n=double.tryParse(value?.toString()??'');if(n==null)return _tr('لا توجد مقارنة');return (n>=0?'↑ ':'↓ ')+n.abs().toStringAsFixed(1)+'%';}
  Widget _finance()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('التحليل المالي',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),
    const Text('الإيرادات المحصلة فعليًا والمصروفات المسجلة وصافي الربح مقارنة بالشهر السابق.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Wrap(spacing:10,runSpacing:10,children:[
      _financeStat('الإيرادات',financeSummary['revenue'],_trend(financeSummary['revenue_change_pct']),Icons.south_west),
      _financeStat('المصروفات',financeSummary['expenses'],_trend(financeSummary['expense_change_pct']),Icons.north_east),
      _financeStat('صافي الربح',financeSummary['profit'],_trend(financeSummary['profit_change_pct']),Icons.account_balance_wallet_outlined),
      _marginStat(),
    ]),
    const SizedBox(height:18),
    Row(mainAxisAlignment:MainAxisAlignment.spaceBetween,children:[const Text('السجل الشهري',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),FilledButton.tonalIcon(onPressed:_addExpense,icon:const Icon(Icons.add),label:Text(_tr('مصروف')))]),
    ...financeMonthly.map((m){final rev=double.tryParse(m['revenue'].toString())??0,exp=double.tryParse(m['expenses'].toString())??0,profit=rev-exp,maxv=[rev,exp,profit.abs(),1.0].reduce((a,b)=>a>b?a:b);return Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(m['month']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.bold)),
      Text(_tr('إيرادات: ')+_money(rev)),LinearProgressIndicator(value:(rev/maxv).clamp(0,1),minHeight:7),
      Text(_tr('مصروفات: ')+_money(exp)),LinearProgressIndicator(value:(exp/maxv).clamp(0,1),minHeight:7),
      Text(_tr('صافي الربح: ')+_money(profit),style:TextStyle(fontWeight:FontWeight.bold,color:profit>=0?Colors.greenAccent:Colors.redAccent)),
    ])));}),
    const SizedBox(height:12),const Text('آخر الحركات',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...financeEntries.take(35).map((e)=>ListTile(dense:true,leading:Icon(e['source_type']=='expense'?Icons.remove_circle_outline:Icons.add_circle_outline,color:e['source_type']=='expense'?Colors.redAccent:Colors.greenAccent),title:Text(e['description']?.toString()??_tr('حركة مالية')),subtitle:Text((e['created_at']??'').toString()+' · '+(e['category']??e['source_type']??'').toString()),trailing:Text((e['source_type']=='expense'?'-':'+')+_money(e['amount_egp'])))),
  ]));
  Widget _financeStat(String title,dynamic value,String note,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:themePresets[selectedThemeIndex.value].accent),Text(title,style:const TextStyle(color:Colors.white60)),Text(_money(value),style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(note,style:const TextStyle(fontSize:11,color:Colors.white60))]))));
  Widget _marginStat(){
    final value=double.tryParse(financeSummary['profit_margin_pct']?.toString()??'');
    final shown=value==null?'—':value.toStringAsFixed(1)+'%';
    return SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[const Icon(Icons.percent,color:Color(0xFFD6AE6D)),const Text('هامش الربح',style:TextStyle(color:Colors.white60)),Text(shown,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),const Text('من إجمالي الإيرادات',style:TextStyle(fontSize:11,color:Colors.white60))]))));
  }
  Future<void> _addExpense() async {
    final amount=TextEditingController(),description=TextEditingController();String category='تشغيل';
    final ok=await showDialog<bool>(context:context,builder:(c)=>StatefulBuilder(builder:(c,setDialog)=>AlertDialog(title:Text(_tr('تسجيل مصروف')),content:Column(mainAxisSize:MainAxisSize.min,children:[
      TextField(controller:amount,keyboardType:const TextInputType.numberWithOptions(decimal:true),decoration:InputDecoration(labelText:_tr('القيمة بالجنيه'))),
      DropdownButtonFormField<String>(initialValue:category,items:const ['استضافة وخدمات','تسويق وإعلانات','عمولات ورسوم','تشغيل','أخرى'].map((x)=>DropdownMenuItem(value:x,child:Text(x))).toList(),onChanged:(v)=>setDialog(()=>category=v??'تشغيل')),
      TextField(controller:description,decoration:InputDecoration(labelText:_tr('وصف المصروف'))),
    ]),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,true),child:Text(_tr('حفظ')))])));
    if(ok!=true)return;
    try{await Api.request('/api/admin/finance',method:'POST',body:{'amount_egp':double.tryParse(amount.text),'category':category,'description':description.text},cookie:widget.cookie);await load();}
    catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Widget _chatInbox()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Row(children:[
      Expanded(child:Text(_tx('محادثات العملاء','Customer conversations'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold))),
      FilledButton.icon(onPressed:_startCustomerConversation,icon:const Icon(Icons.add_comment_outlined),label:Text(_tx('ابدأ محادثة','Start chat'))),
    ]),
    const SizedBox(height:8),
    Text(_tx('تقدر ترد على رسائل العملاء أو تبدأ محادثة جديدة من طرف الإدارة.','Reply to customer messages or start a new conversation as admin.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Text(_tx('رسائل زوار الموقع','Website visitor chats'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(chats.isEmpty)Text(_tx('لا توجد محادثات زوار حتى الآن.','No visitor chats yet.')),
    ...chats.map((c)=>Card(child:ListTile(leading:Icon(c['needs_human']==1?Icons.priority_high:Icons.chat_bubble_outline,color:c['needs_human']==1?Colors.orangeAccent:themePresets[selectedThemeIndex.value].accent),title:Text(c['guest_name']?.toString()??_tr('زائر')),subtitle:Text((c['guest_email']??_tr('بدون بريد')).toString()+' · '+(c['last_message']??'').toString(),maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(c['status']?.toString()??''),onTap:()=>_openChat(c)))),
    const SizedBox(height:18),
    Text(_tx('محادثات بدأتها الإدارة','Admin-initiated conversations'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(supportTickets.isEmpty)Text(_tx('لم تبدأ أي محادثات مع العملاء بعد.','No admin-initiated conversations yet.')),
    ...supportTickets.map((t)=>Card(child:ListTile(leading:const Icon(Icons.mark_chat_unread_outlined,color:Color(0xFF69D8FF)),title:Text('${t['subject']??_tr('محادثة')} · ${t['store_name']??''}'),subtitle:Text('${t['owner_email']??''} · ${t['last_message']??''}',maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(t['status']?.toString()??''),onTap:()=>_openSupportConversation(t)))),
  ]));
  Future<void> _startCustomerConversation() async {
    if(stores.isEmpty){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('لا توجد متاجر نشطة لبدء محادثة معها.'))));return;}
    String selected=stores.first['store_id'].toString();
    final subject=TextEditingController(text:_tr('رسالة من إدارة المنصة'));
    final message=TextEditingController();
    bool sending=false;
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('ابدأ محادثة مع عميل','Start a customer conversation')),
      content:SizedBox(width:480,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        DropdownButtonFormField<String>(value:selected,decoration:InputDecoration(labelText:_tx('اختار المتجر / العميل','Select store / customer')),items:stores.map((st)=>DropdownMenuItem<String>(value:st['store_id'].toString(),child:Text('${st['store_name']??_tr('متجر')} · ${st['owner_email']??''}',overflow:TextOverflow.ellipsis))).toList(),onChanged:(v){if(v!=null)setDialog(()=>selected=v);}),
        const SizedBox(height:10),
        TextField(controller:subject,decoration:InputDecoration(labelText:_tx('عنوان المحادثة','Conversation subject'))),
        const SizedBox(height:10),
        TextField(controller:message,minLines:3,maxLines:5,decoration:InputDecoration(labelText:_tx('اكتب أول رسالة للعميل','Write your first message'))),
      ]))),
      actions:[
        TextButton(onPressed:sending?null:()=>Navigator.pop(dialog),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:sending?null:()async{
          if(message.text.trim().length<5||subject.text.trim().length<4){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.'))));return;}
          setDialog(()=>sending=true);
          try{
            await Api.request('/api/admin/support',method:'POST',body:{'store_id':selected,'subject':subject.text.trim(),'message':message.text.trim()},cookie:widget.cookie);
            if(dialog.mounted)Navigator.pop(dialog);
            await load();
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.'))));
          }catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },child:Text(sending?_tx('جاري الإرسال...','Sending...'):_tx('إرسال وبدء المحادثة','Send and start chat'))),
      ],
    )));
    subject.dispose();message.dispose();
  }
  Future<void> _openSupportConversation(dynamic ticket) async {
    final path='/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}';
    final input=TextEditingController();
    Timer? timer;
    var messages=<dynamic>[];
    var status=ticket['status']?.toString()??'open';
    try{
      final initial=await Api.request(path,cookie:widget.cookie);
      messages=(initial['messages'] as List?)??[];
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));input.dispose();return;}
    if(!mounted){input.dispose();return;}
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog){
      timer??=Timer.periodic(const Duration(seconds:5),(_)async{try{final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);}catch(_){}});
      return AlertDialog(title:Text(ticket['subject']?.toString()??_tr('محادثة العميل')),content:SizedBox(width:520,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        Text('${ticket['store_name']??''} · ${ticket['owner_email']??''}',style:const TextStyle(color:Colors.white60,fontSize:12)),
        for(final m in messages)ListTile(dense:true,title:Text(m['sender_type']=='admin'?_tr('الإدارة'):_tr('العميل')),subtitle:Text(m['message']?.toString()??'')),
        TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
      ]))),actions:[
        TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
        FilledButton(onPressed:()async{final msg=input.text.trim();if(msg.length<2)return;try{await Api.request(path,method:'PATCH',body:{'message':msg},cookie:widget.cookie);input.clear();final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إرسال الرد'))),
        TextButton(onPressed:()async{try{await Api.request(path,method:'PATCH',body:{'status':'resolved'},cookie:widget.cookie);if(dialog.mounted)Navigator.pop(dialog);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إنهاء المحادثة'))),
      ]);
    }));
    timer?.cancel();input.dispose();
  }
  Future<void> _openChat(dynamic chat) async {
    final data=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
    if(!mounted)return;
    var messages=(data['messages'] as List?)??[];
    final input=TextEditingController();
    Timer? chatTimer;
    await showDialog<void>(
      context:context,
      builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialogState){
        chatTimer ??= Timer.periodic(const Duration(seconds:5),(_)async{
          try{
            final fresh=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
            if(dialog.mounted)setDialogState(()=>messages=(fresh['messages'] as List?)??[]);
          }catch(_){}
        });
        return AlertDialog(
        title:Text(chat['guest_name']?.toString()??_tr('محادثة العميل')),
        content:SizedBox(
          width:520,
          child:SingleChildScrollView(
            child:Column(
              mainAxisSize:MainAxisSize.min,
              children:[
                for(final m in messages)
                  ListTile(
                    dense:true,
                    title:Text(m['sender_type']=='admin'?_tr('الإدارة'):m['sender_type']=='assistant'?_tr('المساعد'):_tr('العميل')),
                    subtitle:Text(m['message']?.toString()??''),
                  ),
                TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
              ],
            ),
          ),
        ),
        actions:[
          TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
          FilledButton(
            onPressed:()async{
              final message=input.text.trim();
              if(message.length<2)return;
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'message':message},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إرسال الرد')),
          ),
          TextButton(
            onPressed:()async{
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'status':'resolved'},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إنهاء المحادثة')),
          ),
        ],
      );
      }),
    );
    chatTimer?.cancel();
    input.dispose();
  }

  Widget _overview()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('نظرة عامة','Overview'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    Row(children:[Expanded(child:_stat('المتاجر',stores.length,Icons.storefront)),const SizedBox(width:12),Expanded(child:_stat('الطلبات',requests.length,Icons.notifications_active_outlined))]),
    const SizedBox(height:18),const Text('حسابات المتاجر',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...stores.take(30).map((s)=>Card(child:ListTile(title:Text('${s['store_name']??_tr('متجر')}'),subtitle:Text('${s['owner_email']??''}'),trailing:PopupMenuButton<String>(initialValue:s['plan']?.toString(),onSelected:(v)=>_changePlan(s,v),itemBuilder:(c)=>[PopupMenuItem(value:'free',child:Text(_tr('التجربة'))),PopupMenuItem(value:'starter',child:Text('Starter')),PopupMenuItem(value:'pro',child:Text('Pro')),PopupMenuItem(value:'business',child:Text('Business'))],child:Chip(label:Text('${s['plan']??''}'))))))
  ]));
  Future<void> _changePlan(dynamic store,String plan) async {
    if(store['plan']==plan)return;
    try {
      await Api.request('/api/admin/${Uri.encodeComponent(store['store_id'].toString())}',method:'PATCH',body:{'plan':plan},cookie:widget.cookie);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم تغيير الباقة وتحديث السعر والثيم'))));
      await load();
    } catch(e) { if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ','')))); }
  }
  Widget _requests()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('الطلبات والمدفوعات','Requests & payments'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    const Text('طلبات تغيير الباقة',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(planRequests.isEmpty)Text(_tr('لا توجد طلبات تغيير باقة')),
    ...planRequests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:const Icon(Icons.workspace_premium_outlined,color:Color(0xFFD6AE6D)),title:Text('${r['display_requested_plan']??r['requested_plan']??_tr('باقة')} · ${r['store_name']??''}'),subtitle:Text('${r['owner_email']??''} · ${_tr('حالة الطلب: ')}${r['status']??''} · ${_tr('الدفع: ')}${r['payment_status']??_tr('غير مطلوب/غير مسجل')}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewPlan(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),const Text('طلبات التجديد',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(renewals.isEmpty)Text(_tr('لا توجد طلبات تجديد')),
    ...renewals.take(50).map((r)=>Card(child:ListTile(leading:const Icon(Icons.autorenew,color:Color(0xFFD6AE6D)),title:Text('${r['store_name']??_tr('متجر')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['owner_email']??''} · ${r['status']??''}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewRenewal(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),Text(_tx('مراجعة عمليات الدفع','Payment review'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(requests.isEmpty)Text(_tr('لا توجد عمليات دفع')),
    ...requests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:Icon(r['payment_status']=='completed'?Icons.verified:Icons.hourglass_top,color:r['payment_status']=='completed'?Colors.greenAccent:Colors.orangeAccent),title:Text('${r['requested_plan']??_tr('طلب')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['store_name']??''} · ${r['owner_email']??''}\n${r['payment_status']=='completed'?_tr('تم التحقق من الدفع'):_tr('بانتظار التحقق من الدفع')} · ${_tr('حالة الطلب: ')}${r['request_status']??_tr('لم يُنشأ بعد')}'),trailing:r['request_status']=='pending'&&r['payment_status']=='completed'?Wrap(spacing:4,children:[IconButton(tooltip:_tx('موافقة على الباقة','Approve plan'),onPressed:()=>_reviewPlan(r['id'].toString(),'approved'),icon:const Icon(Icons.check_circle,color:Colors.greenAccent)),IconButton(tooltip:_tx('رفض الطلب','Reject request'),onPressed:()=>_reviewPlan(r['id'].toString(),'rejected'),icon:const Icon(Icons.cancel_outlined,color:Colors.redAccent))]):Text(r['payment_status']?.toString()??''))))
  ]));
  Future<void> _reviewPlan(String id,String decision) async {try{await Api.request('/api/admin/plan-requests/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تمت الموافقة على تغيير الباقة':'تم رفض طلب تغيير الباقة')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Future<void> _reviewRenewal(String id,String decision) async {try{await Api.request('/api/admin/renewals/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تم اعتماد التجديد':'تم رفض التجديد')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Widget _notifications()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('الإشعارات والنشاط',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:12),
    if(notifications.isEmpty)Text(_tr('لا توجد أنشطة مسجلة حاليًا')),
    ...notifications.map((n)=>Card(child:ListTile(leading:Icon(_notificationIcon(n['type']?.toString()??''),color:const Color(0xFFD6AE6D)),title:Text(n['title']?.toString()??'نشاط جديد'),subtitle:Text('${n['store_name']??''} · ${n['detail']??''}'),trailing:Text(n['created_at']?.toString().split(' ').first??''))))
  ]));
  IconData _notificationIcon(String type)=>switch(type){'payment'=>Icons.payments_outlined,'renewal'=>Icons.autorenew,'plan'=>Icons.workspace_premium_outlined,'order'=>Icons.shopping_bag_outlined,'support'=>Icons.support_agent,'login'=>Icons.login,_=>Icons.notifications_outlined};
  Widget _settings()=>ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('إعدادات التطبيق','App settings'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:6),
    const Text('خصص شكل KHOFASH ADMIN من مكان واحد. الاختيارات محفوظة على هذا الجهاز.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:16),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.palette_outlined),SizedBox(width:9),Text('اختيار الثيم',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('6 ثيمات مختلفة مع معاينة مباشرة.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:8,runSpacing:8,children:[for(var i=0;i<themePresets.length;i++)ChoiceChip(label:Text(themePresets[i].name),selected:selectedThemeIndex.value==i,avatar:CircleAvatar(radius:7,backgroundColor:themePresets[i].accent),onSelected:(_)=>_saveTheme(i))]),
    ]))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.interests_outlined),SizedBox(width:9),Text('اختيار أيقونة الواجهة',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('اختار الرمز اللي يظهر داخل التطبيق بجوار اسمه.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:10,runSpacing:10,children:[for(var i=0;i<emblemIcons.length;i++)ChoiceChip(label:Icon(emblemIcons[i]),selected:selectedEmblemIndex.value==i,onSelected:(_)=>_saveEmblem(i))]),
    ]))),
    Card(child:ListTile(
      leading:Icon(updateAvailable?Icons.system_update_alt:Icons.verified_outlined,color:updateAvailable?Colors.lightGreenAccent:Colors.white70),
      title:Text(updateAvailable?'يتوفر تحديث جديد':'فحص تحديثات التطبيق'),
      subtitle:Text(updateChecking?'جاري فحص الإصدار...':updateAvailable?'الإصدار ${updateVersion??''} · اضغط لعرض طريقة التحديث':'الإصدار الحالي $appVersion'),
      trailing:FilledButton.tonal(onPressed:updateChecking?null:()=>updateAvailable?openAppUpdate():checkForAppUpdate(),child:Text(updateAvailable?'تحديث':'فحص')),
      onTap:updateAvailable?openAppUpdate:()=>checkForAppUpdate(),
    )),
    Card(child:ListTile(leading:const Icon(Icons.translate),title:Text(_tx('لغة التطبيق','App language')),subtitle:Text(english?'English':'العربية'),trailing:const Icon(Icons.swap_horiz),onTap:_toggleLanguage)),
     Card(child:ListTile(leading:const Icon(Icons.link),title:Text(_tr('موقع العملاء الرئيسي')),subtitle:const Text(apiBase),trailing:const Icon(Icons.open_in_new),onTap:()=>launchUrl(Uri.parse(apiBase)))),
    Card(child:ListTile(leading:const Icon(Icons.phonelink_lock),title:Text(_tr('قفل التطبيق برقم PIN')),subtitle:Text(_tr('اختيار 4 أو 6 أو 8 أرقام')),onTap:_setPin)),
    Card(child:ListTile(leading:const Icon(Icons.devices),title:Text(_tr('الأجهزة المسجل منها الدخول')),subtitle:Text(_tr('${devices.length} جهاز مسجل')),trailing:const Icon(Icons.chevron_right),onTap:_showDevices)),
    Card(child:ListTile(leading:const Icon(Icons.history),title:Text(_tr('سجل تسجيلات الدخول')),subtitle:Text(_tr('عرض آخر نشاط دخول للإدارة')),onTap:_showLoginEvents)),
    Card(child:ListTile(leading:Icon(Icons.notifications_active_outlined),title:Text(_tr('الإشعارات')),subtitle:Text(_tr('الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.')))),
    const SizedBox(height:12),OutlinedButton.icon(onPressed:widget.onLogout,icon:const Icon(Icons.logout),label:Text(_tr('تسجيل الخروج')))
  ]);
  Future<void> _saveTheme(int index) async {selectedThemeIndex.value=index;await storage.write(key:'app_theme_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _saveEmblem(int index) async {selectedEmblemIndex.value=index;await storage.write(key:'app_emblem_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _showDevices() async {
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(sheet)=>StatefulBuilder(builder:(context,setSheet)=>SafeArea(child:Padding(padding:const EdgeInsets.all(16),child:Column(mainAxisSize:MainAxisSize.min,children:[
      const Text('الأجهزة المسجل منها الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),const SizedBox(height:12),
      if(devices.isEmpty)Text(_tr('لا توجد أجهزة مسجلة')),
      ...devices.map((d)=>ListTile(leading:const Icon(Icons.devices),title:Text(d['device_name']?.toString()??'جهاز'),subtitle:Text('${d['platform']??''} · آخر نشاط: ${d['last_seen_at']??''}'),trailing:IconButton(icon:const Icon(Icons.logout,color:Colors.redAccent),onPressed:()async{try{await Api.request('/api/admin/devices/${Uri.encodeComponent(d['device_id'].toString())}',method:'DELETE',cookie:widget.cookie);devices.remove(d);setSheet((){});}catch(e){if(mounted)ScaffoldMessenger.of(this.context).showSnackBar(SnackBar(content:Text(e.toString())));}}))),
      const SizedBox(height:8),TextButton(onPressed:()=>Navigator.pop(sheet),child:Text(_tr('إغلاق')))
    ])))));
  }
  Future<void> _showLoginEvents() async {
    try {
      final result=await Api.request('/api/admin/login-events',cookie:widget.cookie);
      final events=(result['events'] as List?)??[];
      if(!mounted)return;
      await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(c)=>SafeArea(child:ListView(padding:const EdgeInsets.all(16),shrinkWrap:true,children:[
        const Text('سجل تسجيلات الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),
        if(events.isEmpty)Text(_tr('لا توجد تسجيلات دخول مسجلة')),
        ...events.map((e)=>ListTile(leading:const Icon(Icons.login),title:Text(e['email']?.toString()??''),subtitle:Text('${e['device_name']??''} · ${e['platform']??''} · ${e['created_at']??''}')))
      ])));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}
  }
  Widget _stat(String label,int value,IconData icon)=>Card(child:Padding(padding:const EdgeInsets.all(18),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:const Color(0xFFD6AE6D)),const SizedBox(height:12),Text('$value',style:const TextStyle(fontSize:28,fontWeight:FontWeight.bold)),Text(label,style:const TextStyle(color:Colors.white60))])));
  Future<void> _setPin() async {
    final length=await showModalBottomSheet<int>(context:context,builder:(c)=>SafeArea(child:Column(mainAxisSize:MainAxisSize.min,children:[for(final n in [4,6,8])ListTile(title:Text(_tr('$n أرقام')),onTap:()=>Navigator.pop(c,n)),ListTile(title:Text(_tr('إلغاء القفل')),onTap:()=>Navigator.pop(c,0))])));
    if(!mounted)return;
    if(length==null)return;
    if(length==0){await storage.delete(key:'app_pin');if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إيقاف PIN'))));return;}
    final ctrl=TextEditingController();
    final pin=await showDialog<String>(context:context,builder:(c)=>AlertDialog(title:Text(_tr('إنشاء PIN من $length أرقام')),content:TextField(controller:ctrl,keyboardType:TextInputType.number,maxLength:length,obscureText:true,decoration:const InputDecoration(hintText:'PIN')),actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,ctrl.text),child:Text(_tr('حفظ')))]));
    if(pin!=null&&RegExp(r'^[0-9]{' + length.toString() + r'}$').hasMatch(pin)){await storage.write(key:'app_pin',value:pin);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم حفظ PIN بأمان على الجهاز'))));}
  }
}).hasMatch(ar))return ar.replaceAll('جهاز مسجل','registered device(s)');
    return const <String,String>{"التحليل المالي":"Financial analytics","الإيرادات المحصلة فعليًا والمصروفات المسجلة وصافي الربح مقارنة بالشهر السابق.":"Collected revenue, recorded expenses, and net profit compared with the previous month.","الإيرادات":"Revenue","المصروفات":"Expenses","صافي الربح":"Net profit","السجل الشهري":"Monthly ledger","مصروف":"Expense","إيرادات: ":"Revenue: ","مصروفات: ":"Expenses: ","صافي الربح: ":"Net profit: ","آخر الحركات":"Recent transactions","حركة مالية":"Financial transaction","هامش الربح":"Profit margin","من إجمالي الإيرادات":"of total revenue","تسجيل مصروف":"Record expense","القيمة بالجنيه":"Amount in EGP","وصف المصروف":"Expense description","إلغاء":"Cancel","حفظ":"Save","زائر":"Visitor","بدون بريد":"No email","لا توجد متاجر نشطة لبدء محادثة معها.":"No active stores are available to start a conversation.","رسالة من إدارة المنصة":"Message from platform administration","اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.":"Enter a subject and a message of at least 5 characters.","تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.":"The first message was sent and the conversation is now available in the customer account.","محادثة":"Conversation","محادثة العميل":"Customer conversation","الإدارة":"Admin","العميل":"Customer","اكتب رد الإدارة":"Write an admin reply","إغلاق":"Close","إرسال الرد":"Send reply","إنهاء المحادثة":"Close conversation","المساعد":"Assistant","المتاجر":"Stores","الطلبات":"Orders","حسابات المتاجر":"Store accounts","التجربة":"Trial","تم تغيير الباقة وتحديث السعر والثيم":"Plan, price, and theme updated","طلبات تغيير الباقة":"Plan change requests","لا توجد طلبات تغيير باقة":"No plan change requests","حالة الطلب: ":"Request status: ","الدفع: ":"Payment: ","غير مطلوب/غير مسجل":"Not required / not recorded","موافقة":"Approve","رفض":"Reject","طلبات التجديد":"Renewal requests","لا توجد طلبات تجديد":"No renewal requests","جنيه":"EGP","لا توجد عمليات دفع":"No payment transactions","طلب":"Request","تم التحقق من الدفع":"Payment verified","بانتظار التحقق من الدفع":"Awaiting payment verification","لم يُنشأ بعد":"Not created yet","تمت الموافقة على تغيير الباقة":"Plan change approved","تم رفض طلب تغيير الباقة":"Plan change request rejected","تم اعتماد التجديد":"Renewal approved","تم رفض التجديد":"Renewal rejected","الإشعارات والنشاط":"Notifications and activity","لا توجد أنشطة مسجلة حاليًا":"No activity recorded yet","نشاط جديد":"New activity","خصص شكل KHOFASH ADMIN من مكان واحد. الاختيارات محفوظة على هذا الجهاز.":"Customize KHOFASH ADMIN in one place. Your choices are saved on this device.","اختيار الثيم":"Choose theme","6 ثيمات مختلفة مع معاينة مباشرة.":"Six themes with live preview.","اختيار أيقونة الواجهة":"Choose app icon","اختار الرمز اللي يظهر داخل التطبيق بجوار اسمه.":"Choose the emblem shown beside the app name.","يتوفر تحديث جديد":"A new update is available","فحص تحديثات التطبيق":"Check for app updates","جاري فحص الإصدار...":"Checking version...","الإصدار ":"Version ","اضغط لعرض طريقة التحديث":"Tap to view update instructions","الإصدار الحالي ":"Current version ","تحديث":"Update","فحص":"Check","لغة التطبيق":"App language","العربية":"Arabic","موقع العملاء الرئيسي":"Main customer website","قفل التطبيق برقم PIN":"Lock app with PIN","اختيار 4 أو 6 أو 8 أرقام":"Choose 4, 6, or 8 digits","الأجهزة المسجل منها الدخول":"Signed-in devices","جهاز مسجل":"registered device(s)","سجل تسجيلات الدخول":"Login history","عرض آخر نشاط دخول للإدارة":"View recent admin sign-in activity","الإشعارات":"Notifications","الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.":"In-app notifications work while the app is open; background notifications require APNs configuration.","تسجيل الخروج":"Sign out","لا توجد أجهزة مسجلة":"No registered devices","جهاز":"Device","آخر نشاط: ":"Last activity: ","لا توجد تسجيلات دخول مسجلة":"No login records","أرقام":"digits","إلغاء القفل":"Disable lock","تم إيقاف PIN":"PIN disabled","إنشاء PIN من ":"Create PIN with ","تم حفظ PIN بأمان على الجهاز":"PIN securely saved on this device"}[ar]??ar;
  }
  String _tx(String ar,String en)=>english?en:ar;
  Future<void> _restoreLanguage() async {final saved=await storage.read(key:'app_language');if(mounted)setState(()=>english=saved=='en');}
  Future<void> _toggleLanguage() async {setState(()=>english=!english);await storage.write(key:'app_language',value:english?'en':'ar');}
  Future<void> checkForAppUpdate({bool silent=false}) async {
    if(updateChecking)return;
    if(mounted)setState(()=>updateChecking=true);
    try{
      final manifestUri=Uri.parse('$apiBase/admin-app-update.json').replace(queryParameters:{
        'check':DateTime.now().millisecondsSinceEpoch.toString(),
      });
      final response=await http.get(manifestUri,headers:{
        'Cache-Control':'no-cache, no-store, max-age=0',
        'Pragma':'no-cache',
      }).timeout(const Duration(seconds:12));
      if(response.statusCode!=200)throw Exception('تعذر فحص التحديثات (HTTP ${response.statusCode})');
      final data=jsonDecode(response.body) as Map<String,dynamic>;
      final latest=(data['latest_version']??'1.0.0').toString();
      final current=appVersion;
      final available=_isNewerVersion(latest,current);
      if(!mounted)return;
      setState((){
        updateAvailable=available;
        updateVersion=latest;
        updateNotes=(data['release_notes']??'').toString();
        windowsUpdateUrl=(data['windows_url']??'').toString();
        iosUpdateUrl=(data['ios_url']??'').toString();
      });
      if(!silent){
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(available?'يتوفر تحديث جديد: $latest':'أنت تستخدم أحدث إصدار ($current)')));
      }
    }catch(e){
      if(!silent&&mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('تعذر فحص التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }finally{if(mounted)setState(()=>updateChecking=false);}
  }
  bool _isNewerVersion(String latest,String current){
    List<int> parts(String value)=>value.split(RegExp(r'[^0-9]+')).where((x)=>x.isNotEmpty).map((x)=>int.tryParse(x)??0).toList();
    final a=parts(latest),b=parts(current);
    for(var i=0;i<(a.length>b.length?a.length:b.length);i++){
      final x=i<a.length?a[i]:0,y=i<b.length?b[i]:0;
      if(x!=y)return x>y;
    }
    return false;
  }
  Future<void> openAppUpdate() async {
    await checkForAppUpdate(silent:true);
    if(!mounted)return;
    if(!updateAvailable){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('أنت تستخدم أحدث إصدار من التطبيق.'))));
      return;
    }
    if(Platform.isWindows){
      await _downloadAndInstallWindowsUpdate();
      return;
    }
    if(Platform.isIOS){
      if(!mounted)return;
      showDialog<void>(context:context,builder:(c)=>AlertDialog(
        title:Text(_tr('تحديث التطبيق متاح')),
        content:Text('الإصدار ${updateVersion??''} متاح. سيتم تثبيت تحديثات iPhone من خلال TestFlight أو App Store بعد نشر النسخة الموقّعة هناك.\\n\\n${updateNotes??''}'),
        actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('حسنًا')))],
      ));
    }
  }

  Future<void> _downloadAndInstallWindowsUpdate() async {
    final target=windowsUpdateUrl??'';
    final uri=Uri.tryParse(target);
    if(uri==null||uri.scheme!='https'||uri.host!='github.com'){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('رابط تحديث Windows غير صالح أو غير آمن.'))));
      return;
    }
    final messenger=ScaffoldMessenger.of(context);
    messenger.showSnackBar(SnackBar(content:Text(_tr('جاري تنزيل التحديث... لا تغلق التطبيق.'))));
    try{
      final response=await http.get(uri).timeout(const Duration(minutes:5));
      if(response.statusCode!=200||response.bodyBytes.length<1000000){
        throw Exception('تعذر تنزيل ملف التحديث (HTTP ${response.statusCode}).');
      }
      final temp=await Directory.systemTemp.createTemp('khofash_update_');
      final archive=File('${temp.path}\\khofash-update.zip');
      await archive.writeAsBytes(response.bodyBytes,flush:true);
      final installDir=File(Platform.resolvedExecutable).parent.path;
      final exeName=Platform.resolvedExecutable.split(Platform.pathSeparator).last;
      final script=File('${temp.path}\\install-update.ps1');
      await script.writeAsString(r'''
param([int]$ProcessId,[string]$Archive,[string]$InstallDir,[string]$ExeName,[string]$WorkDir)
$ErrorActionPreference = 'Stop'
try {
  $p = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
  if ($p) { $p.WaitForExit() }
  $extract = Join-Path $WorkDir 'expanded'
  New-Item -ItemType Directory -Force -Path $extract | Out-Null
  Expand-Archive -LiteralPath $Archive -DestinationPath $extract -Force
  $files = Get-ChildItem -LiteralPath $extract -Force
  if (-not ($files | Where-Object { $_.Name -eq $ExeName })) { throw 'Update package does not contain the application executable.' }
  & robocopy $extract $InstallDir /E /R:2 /W:1 /NFL /NDL /NJH /NJS
  if ($LASTEXITCODE -gt 7) { throw "File replacement failed (robocopy $LASTEXITCODE)." }
  Start-Process -FilePath (Join-Path $InstallDir $ExeName) -WorkingDirectory $InstallDir
  Remove-Item -LiteralPath $WorkDir -Recurse -Force -ErrorAction SilentlyContinue
} catch {
  $_ | Out-File -FilePath (Join-Path $WorkDir 'update-error.txt') -Encoding utf8
}
''',flush:true);
      await Process.start('powershell.exe',[
        '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script.path,
        '-ProcessId',pid.toString(),'-Archive',archive.path,'-InstallDir',installDir,
        '-ExeName',exeName,'-WorkDir',temp.path
      ],mode:ProcessStartMode.detached);
      exit(0);
    }catch(e){
      if(mounted)messenger.showSnackBar(SnackBar(content:Text('فشل تثبيت التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }
  }
  Future<void> _pollNotifications() async {try{final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);final chatResult=await Api.request('/api/admin/chat',cookie:widget.cookie);if(mounted)setState(()=>chats=(chatResult['chats'] as List?)??[]);final fresh=(n['notifications'] as List?)??[];if(!notificationsPrimed){seenNotificationIds.addAll(fresh.map((x)=>x['id'].toString()));notificationsPrimed=true;}else{final unseen=fresh.where((x)=>!seenNotificationIds.contains(x['id'].toString())).toList();seenNotificationIds.addAll(unseen.map((x)=>x['id'].toString()));if(unseen.isNotEmpty&&mounted){setState(()=>notifications=fresh);final item=unseen.first;ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('${item['title']??'إشعار جديد'} · ${item['store_name']??''}')));}}}catch(_){}}
  Future<void> load() async {
    setState(() { busy=true; error=null; });
    try {
      final s=await Api.request('/api/admin/stores',cookie:widget.cookie);
      final p=await Api.request('/api/admin/plan-requests',cookie:widget.cookie);
      final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);
      final d=await Api.request('/api/admin/devices',cookie:widget.cookie);
      final r=await Api.request('/api/admin/renewals',cookie:widget.cookie);
      final f=await Api.request('/api/admin/finance',cookie:widget.cookie);
      final c=await Api.request('/api/admin/chat',cookie:widget.cookie);
      final st=await Api.request('/api/admin/support',cookie:widget.cookie);
      stores=(s['stores'] as List?)??[];
      requests=(p['payment_intents'] as List?)??[];
      planRequests=(p['requests'] as List?)??[];
      renewals=(r['requests'] as List?)??[];
      notifications=(n['notifications'] as List?)??[];
      devices=(d['devices'] as List?)??[];
      financeSummary=Map<String,dynamic>.from(f['summary']??{});
      financeMonthly=(f['monthly'] as List?)??[];
      financeEntries=(f['entries'] as List?)??[];
      chats=(c['chats'] as List?)??[];
      supportTickets=(st['tickets'] as List?)??[];
      if(!notificationsPrimed){seenNotificationIds.addAll(notifications.map((x)=>x['id'].toString()));notificationsPrimed=true;}
    }catch(e){error=e.toString().replaceFirst('Exception: ','');}
    if(mounted)setState(()=>busy=false);
  }
  @override Widget build(BuildContext context){
    final pages=[_overview(),_finance(),_chatInbox(),_requests(),_notifications(),_settings()];
    return Directionality(textDirection:english?TextDirection.ltr:TextDirection.rtl,child:Scaffold(
      appBar:AppBar(title:Row(mainAxisSize:MainAxisSize.min,children:[Container(width:38,height:38,decoration:BoxDecoration(shape:BoxShape.circle,color:themePresets[selectedThemeIndex.value].surface,border:Border.all(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.65))),child:Icon(Icons.bolt,color:themePresets[selectedThemeIndex.value].accent,size:29)),const SizedBox(width:9),const Flexible(child:Text('KHOFASH ADMIN',overflow:TextOverflow.ellipsis,style:TextStyle(fontWeight:FontWeight.w900,letterSpacing:1.1)))]),actions:[IconButton(tooltip:_tx('محادثات العملاء','Customer chats'),onPressed:()=>setState(()=>tab=2),icon:Badge(isLabelVisible:chats.isNotEmpty,label:Text('${chats.length}'),child:const Icon(Icons.forum_outlined))),IconButton(tooltip:_tx('تغيير اللغة','Change language'),onPressed:_toggleLanguage,icon:Text(english?'ع':'EN',style:const TextStyle(fontWeight:FontWeight.w900))),if(updateAvailable)IconButton(tooltip:_tr('تحديث التطبيق متاح'),onPressed:openAppUpdate,icon:const Icon(Icons.system_update_alt,color:Colors.lightGreenAccent)),IconButton(tooltip:_tr('فحص تحديث التطبيق'),onPressed:()=>checkForAppUpdate(),icon:const Icon(Icons.update)),IconButton(tooltip:_tr('الإعدادات'),onPressed:()=>setState(()=>tab=5),icon:const Icon(Icons.settings_outlined)),IconButton(tooltip:_tr('تحديث البيانات'),onPressed:load,icon:const Icon(Icons.refresh))]),
      body:SafeArea(child:LayoutBuilder(builder:(context,constraints){
        if(busy)return const Center(child:CircularProgressIndicator());
        if(error!=null)return Center(child:Padding(padding:const EdgeInsets.all(20),child:Text(error!,textAlign:TextAlign.center)));
        final content=Stack(children:[const Positioned.fill(child:_LightningBackdrop()),Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:1180),child:pages[tab]))]);
        if(constraints.maxWidth<900)return content;
        return Row(children:[
          NavigationRail(
            backgroundColor:themePresets[selectedThemeIndex.value].surface,
            selectedIndex:tab,
            onDestinationSelected:(v)=>setState(()=>tab=v),
            labelType:NavigationRailLabelType.all,
            destinations:[
              NavigationRailDestination(icon:Icon(Icons.dashboard_outlined),label:Text(_tx('الرئيسية','Home'))),
              NavigationRailDestination(icon:Icon(Icons.insights_outlined),label:Text(_tx('التحليل','Analytics'))),
              NavigationRailDestination(icon:Icon(Icons.forum_outlined),label:Text(_tx('الشات','Chats'))),
              NavigationRailDestination(icon:Icon(Icons.receipt_long_outlined),label:Text(_tx('الطلبات','Requests'))),
              NavigationRailDestination(icon:Icon(Icons.notifications_outlined),label:Text(_tx('الإشعارات','Alerts'))),
              NavigationRailDestination(icon:Icon(Icons.settings_outlined),label:Text(_tx('الإعدادات','Settings'))),
            ],
          ),
          const VerticalDivider(width:1),
          Expanded(child:content),
        ]);
      })),
      bottomNavigationBar:MediaQuery.of(context).size.width<900?NavigationBar(selectedIndex:tab,onDestinationSelected:(v)=>setState(()=>tab=v),destinations:[
        NavigationDestination(icon:Icon(Icons.dashboard_outlined),label:_tx('الرئيسية','Home')),
        NavigationDestination(icon:Icon(Icons.insights_outlined),label:_tx('التحليل','Analytics')),
        NavigationDestination(icon:Icon(Icons.forum_outlined),label:_tx('الشات','Chats')),
        NavigationDestination(icon:Icon(Icons.receipt_long_outlined),label:_tx('الطلبات','Requests')),
        NavigationDestination(icon:Icon(Icons.notifications_outlined),label:_tx('الإشعارات','Alerts')),
        NavigationDestination(icon:Icon(Icons.settings_outlined),label:_tx('الإعدادات','Settings')),
      ]):null,
    ));
  }

  String _money(dynamic value)=>(english?'EGP ':'ج.م ')+(double.tryParse(value?.toString()??'0')??0).toStringAsFixed(0);
  String _trend(dynamic value){final n=double.tryParse(value?.toString()??'');if(n==null)return _tr('لا توجد مقارنة');return (n>=0?'↑ ':'↓ ')+n.abs().toStringAsFixed(1)+'%';}
  Widget _finance()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('التحليل المالي',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),
    const Text('الإيرادات المحصلة فعليًا والمصروفات المسجلة وصافي الربح مقارنة بالشهر السابق.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Wrap(spacing:10,runSpacing:10,children:[
      _financeStat('الإيرادات',financeSummary['revenue'],_trend(financeSummary['revenue_change_pct']),Icons.south_west),
      _financeStat('المصروفات',financeSummary['expenses'],_trend(financeSummary['expense_change_pct']),Icons.north_east),
      _financeStat('صافي الربح',financeSummary['profit'],_trend(financeSummary['profit_change_pct']),Icons.account_balance_wallet_outlined),
      _marginStat(),
    ]),
    const SizedBox(height:18),
    Row(mainAxisAlignment:MainAxisAlignment.spaceBetween,children:[const Text('السجل الشهري',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),FilledButton.tonalIcon(onPressed:_addExpense,icon:const Icon(Icons.add),label:Text(_tr('مصروف')))]),
    ...financeMonthly.map((m){final rev=double.tryParse(m['revenue'].toString())??0,exp=double.tryParse(m['expenses'].toString())??0,profit=rev-exp,maxv=[rev,exp,profit.abs(),1.0].reduce((a,b)=>a>b?a:b);return Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(m['month']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.bold)),
      Text(_tr('إيرادات: ')+_money(rev)),LinearProgressIndicator(value:(rev/maxv).clamp(0,1),minHeight:7),
      Text(_tr('مصروفات: ')+_money(exp)),LinearProgressIndicator(value:(exp/maxv).clamp(0,1),minHeight:7),
      Text(_tr('صافي الربح: ')+_money(profit),style:TextStyle(fontWeight:FontWeight.bold,color:profit>=0?Colors.greenAccent:Colors.redAccent)),
    ])));}),
    const SizedBox(height:12),const Text('آخر الحركات',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...financeEntries.take(35).map((e)=>ListTile(dense:true,leading:Icon(e['source_type']=='expense'?Icons.remove_circle_outline:Icons.add_circle_outline,color:e['source_type']=='expense'?Colors.redAccent:Colors.greenAccent),title:Text(e['description']?.toString()??_tr('حركة مالية')),subtitle:Text((e['created_at']??'').toString()+' · '+(e['category']??e['source_type']??'').toString()),trailing:Text((e['source_type']=='expense'?'-':'+')+_money(e['amount_egp'])))),
  ]));
  Widget _financeStat(String title,dynamic value,String note,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:themePresets[selectedThemeIndex.value].accent),Text(title,style:const TextStyle(color:Colors.white60)),Text(_money(value),style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(note,style:const TextStyle(fontSize:11,color:Colors.white60))]))));
  Widget _marginStat(){
    final value=double.tryParse(financeSummary['profit_margin_pct']?.toString()??'');
    final shown=value==null?'—':value.toStringAsFixed(1)+'%';
    return SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[const Icon(Icons.percent,color:Color(0xFFD6AE6D)),const Text('هامش الربح',style:TextStyle(color:Colors.white60)),Text(shown,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),const Text('من إجمالي الإيرادات',style:TextStyle(fontSize:11,color:Colors.white60))]))));
  }
  Future<void> _addExpense() async {
    final amount=TextEditingController(),description=TextEditingController();String category='تشغيل';
    final ok=await showDialog<bool>(context:context,builder:(c)=>StatefulBuilder(builder:(c,setDialog)=>AlertDialog(title:Text(_tr('تسجيل مصروف')),content:Column(mainAxisSize:MainAxisSize.min,children:[
      TextField(controller:amount,keyboardType:const TextInputType.numberWithOptions(decimal:true),decoration:InputDecoration(labelText:_tr('القيمة بالجنيه'))),
      DropdownButtonFormField<String>(initialValue:category,items:const ['استضافة وخدمات','تسويق وإعلانات','عمولات ورسوم','تشغيل','أخرى'].map((x)=>DropdownMenuItem(value:x,child:Text(x))).toList(),onChanged:(v)=>setDialog(()=>category=v??'تشغيل')),
      TextField(controller:description,decoration:InputDecoration(labelText:_tr('وصف المصروف'))),
    ]),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,true),child:Text(_tr('حفظ')))])));
    if(ok!=true)return;
    try{await Api.request('/api/admin/finance',method:'POST',body:{'amount_egp':double.tryParse(amount.text),'category':category,'description':description.text},cookie:widget.cookie);await load();}
    catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Widget _chatInbox()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Row(children:[
      Expanded(child:Text(_tx('محادثات العملاء','Customer conversations'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold))),
      FilledButton.icon(onPressed:_startCustomerConversation,icon:const Icon(Icons.add_comment_outlined),label:Text(_tx('ابدأ محادثة','Start chat'))),
    ]),
    const SizedBox(height:8),
    Text(_tx('تقدر ترد على رسائل العملاء أو تبدأ محادثة جديدة من طرف الإدارة.','Reply to customer messages or start a new conversation as admin.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Text(_tx('رسائل زوار الموقع','Website visitor chats'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(chats.isEmpty)Text(_tx('لا توجد محادثات زوار حتى الآن.','No visitor chats yet.')),
    ...chats.map((c)=>Card(child:ListTile(leading:Icon(c['needs_human']==1?Icons.priority_high:Icons.chat_bubble_outline,color:c['needs_human']==1?Colors.orangeAccent:themePresets[selectedThemeIndex.value].accent),title:Text(c['guest_name']?.toString()??_tr('زائر')),subtitle:Text((c['guest_email']??_tr('بدون بريد')).toString()+' · '+(c['last_message']??'').toString(),maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(c['status']?.toString()??''),onTap:()=>_openChat(c)))),
    const SizedBox(height:18),
    Text(_tx('محادثات بدأتها الإدارة','Admin-initiated conversations'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(supportTickets.isEmpty)Text(_tx('لم تبدأ أي محادثات مع العملاء بعد.','No admin-initiated conversations yet.')),
    ...supportTickets.map((t)=>Card(child:ListTile(leading:const Icon(Icons.mark_chat_unread_outlined,color:Color(0xFF69D8FF)),title:Text('${t['subject']??_tr('محادثة')} · ${t['store_name']??''}'),subtitle:Text('${t['owner_email']??''} · ${t['last_message']??''}',maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(t['status']?.toString()??''),onTap:()=>_openSupportConversation(t)))),
  ]));
  Future<void> _startCustomerConversation() async {
    if(stores.isEmpty){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('لا توجد متاجر نشطة لبدء محادثة معها.'))));return;}
    String selected=stores.first['store_id'].toString();
    final subject=TextEditingController(text:_tr('رسالة من إدارة المنصة'));
    final message=TextEditingController();
    bool sending=false;
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('ابدأ محادثة مع عميل','Start a customer conversation')),
      content:SizedBox(width:480,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        DropdownButtonFormField<String>(value:selected,decoration:InputDecoration(labelText:_tx('اختار المتجر / العميل','Select store / customer')),items:stores.map((st)=>DropdownMenuItem<String>(value:st['store_id'].toString(),child:Text('${st['store_name']??_tr('متجر')} · ${st['owner_email']??''}',overflow:TextOverflow.ellipsis))).toList(),onChanged:(v){if(v!=null)setDialog(()=>selected=v);}),
        const SizedBox(height:10),
        TextField(controller:subject,decoration:InputDecoration(labelText:_tx('عنوان المحادثة','Conversation subject'))),
        const SizedBox(height:10),
        TextField(controller:message,minLines:3,maxLines:5,decoration:InputDecoration(labelText:_tx('اكتب أول رسالة للعميل','Write your first message'))),
      ]))),
      actions:[
        TextButton(onPressed:sending?null:()=>Navigator.pop(dialog),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:sending?null:()async{
          if(message.text.trim().length<5||subject.text.trim().length<4){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.'))));return;}
          setDialog(()=>sending=true);
          try{
            await Api.request('/api/admin/support',method:'POST',body:{'store_id':selected,'subject':subject.text.trim(),'message':message.text.trim()},cookie:widget.cookie);
            if(dialog.mounted)Navigator.pop(dialog);
            await load();
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.'))));
          }catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },child:Text(sending?_tx('جاري الإرسال...','Sending...'):_tx('إرسال وبدء المحادثة','Send and start chat'))),
      ],
    )));
    subject.dispose();message.dispose();
  }
  Future<void> _openSupportConversation(dynamic ticket) async {
    final path='/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}';
    final input=TextEditingController();
    Timer? timer;
    var messages=<dynamic>[];
    var status=ticket['status']?.toString()??'open';
    try{
      final initial=await Api.request(path,cookie:widget.cookie);
      messages=(initial['messages'] as List?)??[];
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));input.dispose();return;}
    if(!mounted){input.dispose();return;}
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog){
      timer??=Timer.periodic(const Duration(seconds:5),(_)async{try{final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);}catch(_){}});
      return AlertDialog(title:Text(ticket['subject']?.toString()??_tr('محادثة العميل')),content:SizedBox(width:520,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        Text('${ticket['store_name']??''} · ${ticket['owner_email']??''}',style:const TextStyle(color:Colors.white60,fontSize:12)),
        for(final m in messages)ListTile(dense:true,title:Text(m['sender_type']=='admin'?_tr('الإدارة'):_tr('العميل')),subtitle:Text(m['message']?.toString()??'')),
        TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
      ]))),actions:[
        TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
        FilledButton(onPressed:()async{final msg=input.text.trim();if(msg.length<2)return;try{await Api.request(path,method:'PATCH',body:{'message':msg},cookie:widget.cookie);input.clear();final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إرسال الرد'))),
        TextButton(onPressed:()async{try{await Api.request(path,method:'PATCH',body:{'status':'resolved'},cookie:widget.cookie);if(dialog.mounted)Navigator.pop(dialog);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إنهاء المحادثة'))),
      ]);
    }));
    timer?.cancel();input.dispose();
  }
  Future<void> _openChat(dynamic chat) async {
    final data=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
    if(!mounted)return;
    var messages=(data['messages'] as List?)??[];
    final input=TextEditingController();
    Timer? chatTimer;
    await showDialog<void>(
      context:context,
      builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialogState){
        chatTimer ??= Timer.periodic(const Duration(seconds:5),(_)async{
          try{
            final fresh=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
            if(dialog.mounted)setDialogState(()=>messages=(fresh['messages'] as List?)??[]);
          }catch(_){}
        });
        return AlertDialog(
        title:Text(chat['guest_name']?.toString()??_tr('محادثة العميل')),
        content:SizedBox(
          width:520,
          child:SingleChildScrollView(
            child:Column(
              mainAxisSize:MainAxisSize.min,
              children:[
                for(final m in messages)
                  ListTile(
                    dense:true,
                    title:Text(m['sender_type']=='admin'?_tr('الإدارة'):m['sender_type']=='assistant'?_tr('المساعد'):_tr('العميل')),
                    subtitle:Text(m['message']?.toString()??''),
                  ),
                TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
              ],
            ),
          ),
        ),
        actions:[
          TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
          FilledButton(
            onPressed:()async{
              final message=input.text.trim();
              if(message.length<2)return;
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'message':message},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إرسال الرد')),
          ),
          TextButton(
            onPressed:()async{
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'status':'resolved'},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إنهاء المحادثة')),
          ),
        ],
      );
      }),
    );
    chatTimer?.cancel();
    input.dispose();
  }

  Widget _overview()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('نظرة عامة','Overview'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    Row(children:[Expanded(child:_stat('المتاجر',stores.length,Icons.storefront)),const SizedBox(width:12),Expanded(child:_stat('الطلبات',requests.length,Icons.notifications_active_outlined))]),
    const SizedBox(height:18),const Text('حسابات المتاجر',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...stores.take(30).map((s)=>Card(child:ListTile(title:Text('${s['store_name']??_tr('متجر')}'),subtitle:Text('${s['owner_email']??''}'),trailing:PopupMenuButton<String>(initialValue:s['plan']?.toString(),onSelected:(v)=>_changePlan(s,v),itemBuilder:(c)=>[PopupMenuItem(value:'free',child:Text(_tr('التجربة'))),PopupMenuItem(value:'starter',child:Text('Starter')),PopupMenuItem(value:'pro',child:Text('Pro')),PopupMenuItem(value:'business',child:Text('Business'))],child:Chip(label:Text('${s['plan']??''}'))))))
  ]));
  Future<void> _changePlan(dynamic store,String plan) async {
    if(store['plan']==plan)return;
    try {
      await Api.request('/api/admin/${Uri.encodeComponent(store['store_id'].toString())}',method:'PATCH',body:{'plan':plan},cookie:widget.cookie);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم تغيير الباقة وتحديث السعر والثيم'))));
      await load();
    } catch(e) { if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ','')))); }
  }
  Widget _requests()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('الطلبات والمدفوعات','Requests & payments'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    const Text('طلبات تغيير الباقة',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(planRequests.isEmpty)Text(_tr('لا توجد طلبات تغيير باقة')),
    ...planRequests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:const Icon(Icons.workspace_premium_outlined,color:Color(0xFFD6AE6D)),title:Text('${r['display_requested_plan']??r['requested_plan']??_tr('باقة')} · ${r['store_name']??''}'),subtitle:Text('${r['owner_email']??''} · ${_tr('حالة الطلب: ')}${r['status']??''} · ${_tr('الدفع: ')}${r['payment_status']??_tr('غير مطلوب/غير مسجل')}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewPlan(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),const Text('طلبات التجديد',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(renewals.isEmpty)Text(_tr('لا توجد طلبات تجديد')),
    ...renewals.take(50).map((r)=>Card(child:ListTile(leading:const Icon(Icons.autorenew,color:Color(0xFFD6AE6D)),title:Text('${r['store_name']??_tr('متجر')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['owner_email']??''} · ${r['status']??''}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewRenewal(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),Text(_tx('مراجعة عمليات الدفع','Payment review'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(requests.isEmpty)Text(_tr('لا توجد عمليات دفع')),
    ...requests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:Icon(r['payment_status']=='completed'?Icons.verified:Icons.hourglass_top,color:r['payment_status']=='completed'?Colors.greenAccent:Colors.orangeAccent),title:Text('${r['requested_plan']??_tr('طلب')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['store_name']??''} · ${r['owner_email']??''}\n${r['payment_status']=='completed'?_tr('تم التحقق من الدفع'):_tr('بانتظار التحقق من الدفع')} · ${_tr('حالة الطلب: ')}${r['request_status']??_tr('لم يُنشأ بعد')}'),trailing:r['request_status']=='pending'&&r['payment_status']=='completed'?Wrap(spacing:4,children:[IconButton(tooltip:_tx('موافقة على الباقة','Approve plan'),onPressed:()=>_reviewPlan(r['id'].toString(),'approved'),icon:const Icon(Icons.check_circle,color:Colors.greenAccent)),IconButton(tooltip:_tx('رفض الطلب','Reject request'),onPressed:()=>_reviewPlan(r['id'].toString(),'rejected'),icon:const Icon(Icons.cancel_outlined,color:Colors.redAccent))]):Text(r['payment_status']?.toString()??''))))
  ]));
  Future<void> _reviewPlan(String id,String decision) async {try{await Api.request('/api/admin/plan-requests/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تمت الموافقة على تغيير الباقة':'تم رفض طلب تغيير الباقة')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Future<void> _reviewRenewal(String id,String decision) async {try{await Api.request('/api/admin/renewals/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تم اعتماد التجديد':'تم رفض التجديد')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Widget _notifications()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('الإشعارات والنشاط',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:12),
    if(notifications.isEmpty)Text(_tr('لا توجد أنشطة مسجلة حاليًا')),
    ...notifications.map((n)=>Card(child:ListTile(leading:Icon(_notificationIcon(n['type']?.toString()??''),color:const Color(0xFFD6AE6D)),title:Text(n['title']?.toString()??'نشاط جديد'),subtitle:Text('${n['store_name']??''} · ${n['detail']??''}'),trailing:Text(n['created_at']?.toString().split(' ').first??''))))
  ]));
  IconData _notificationIcon(String type)=>switch(type){'payment'=>Icons.payments_outlined,'renewal'=>Icons.autorenew,'plan'=>Icons.workspace_premium_outlined,'order'=>Icons.shopping_bag_outlined,'support'=>Icons.support_agent,'login'=>Icons.login,_=>Icons.notifications_outlined};
  Widget _settings()=>ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('إعدادات التطبيق','App settings'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:6),
    const Text('خصص شكل KHOFASH ADMIN من مكان واحد. الاختيارات محفوظة على هذا الجهاز.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:16),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.palette_outlined),SizedBox(width:9),Text('اختيار الثيم',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('6 ثيمات مختلفة مع معاينة مباشرة.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:8,runSpacing:8,children:[for(var i=0;i<themePresets.length;i++)ChoiceChip(label:Text(themePresets[i].name),selected:selectedThemeIndex.value==i,avatar:CircleAvatar(radius:7,backgroundColor:themePresets[i].accent),onSelected:(_)=>_saveTheme(i))]),
    ]))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.interests_outlined),SizedBox(width:9),Text('اختيار أيقونة الواجهة',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('اختار الرمز اللي يظهر داخل التطبيق بجوار اسمه.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:10,runSpacing:10,children:[for(var i=0;i<emblemIcons.length;i++)ChoiceChip(label:Icon(emblemIcons[i]),selected:selectedEmblemIndex.value==i,onSelected:(_)=>_saveEmblem(i))]),
    ]))),
    Card(child:ListTile(
      leading:Icon(updateAvailable?Icons.system_update_alt:Icons.verified_outlined,color:updateAvailable?Colors.lightGreenAccent:Colors.white70),
      title:Text(updateAvailable?'يتوفر تحديث جديد':'فحص تحديثات التطبيق'),
      subtitle:Text(updateChecking?'جاري فحص الإصدار...':updateAvailable?'الإصدار ${updateVersion??''} · اضغط لعرض طريقة التحديث':'الإصدار الحالي $appVersion'),
      trailing:FilledButton.tonal(onPressed:updateChecking?null:()=>updateAvailable?openAppUpdate():checkForAppUpdate(),child:Text(updateAvailable?'تحديث':'فحص')),
      onTap:updateAvailable?openAppUpdate:()=>checkForAppUpdate(),
    )),
    Card(child:ListTile(leading:const Icon(Icons.translate),title:Text(_tx('لغة التطبيق','App language')),subtitle:Text(english?'English':'العربية'),trailing:const Icon(Icons.swap_horiz),onTap:_toggleLanguage)),
     Card(child:ListTile(leading:const Icon(Icons.link),title:Text(_tr('موقع العملاء الرئيسي')),subtitle:const Text(apiBase),trailing:const Icon(Icons.open_in_new),onTap:()=>launchUrl(Uri.parse(apiBase)))),
    Card(child:ListTile(leading:const Icon(Icons.phonelink_lock),title:Text(_tr('قفل التطبيق برقم PIN')),subtitle:Text(_tr('اختيار 4 أو 6 أو 8 أرقام')),onTap:_setPin)),
    Card(child:ListTile(leading:const Icon(Icons.devices),title:Text(_tr('الأجهزة المسجل منها الدخول')),subtitle:Text(_tr('${devices.length} جهاز مسجل')),trailing:const Icon(Icons.chevron_right),onTap:_showDevices)),
    Card(child:ListTile(leading:const Icon(Icons.history),title:Text(_tr('سجل تسجيلات الدخول')),subtitle:Text(_tr('عرض آخر نشاط دخول للإدارة')),onTap:_showLoginEvents)),
    Card(child:ListTile(leading:Icon(Icons.notifications_active_outlined),title:Text(_tr('الإشعارات')),subtitle:Text(_tr('الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.')))),
    const SizedBox(height:12),OutlinedButton.icon(onPressed:widget.onLogout,icon:const Icon(Icons.logout),label:Text(_tr('تسجيل الخروج')))
  ]);
  Future<void> _saveTheme(int index) async {selectedThemeIndex.value=index;await storage.write(key:'app_theme_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _saveEmblem(int index) async {selectedEmblemIndex.value=index;await storage.write(key:'app_emblem_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _showDevices() async {
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(sheet)=>StatefulBuilder(builder:(context,setSheet)=>SafeArea(child:Padding(padding:const EdgeInsets.all(16),child:Column(mainAxisSize:MainAxisSize.min,children:[
      const Text('الأجهزة المسجل منها الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),const SizedBox(height:12),
      if(devices.isEmpty)Text(_tr('لا توجد أجهزة مسجلة')),
      ...devices.map((d)=>ListTile(leading:const Icon(Icons.devices),title:Text(d['device_name']?.toString()??'جهاز'),subtitle:Text('${d['platform']??''} · آخر نشاط: ${d['last_seen_at']??''}'),trailing:IconButton(icon:const Icon(Icons.logout,color:Colors.redAccent),onPressed:()async{try{await Api.request('/api/admin/devices/${Uri.encodeComponent(d['device_id'].toString())}',method:'DELETE',cookie:widget.cookie);devices.remove(d);setSheet((){});}catch(e){if(mounted)ScaffoldMessenger.of(this.context).showSnackBar(SnackBar(content:Text(e.toString())));}}))),
      const SizedBox(height:8),TextButton(onPressed:()=>Navigator.pop(sheet),child:Text(_tr('إغلاق')))
    ])))));
  }
  Future<void> _showLoginEvents() async {
    try {
      final result=await Api.request('/api/admin/login-events',cookie:widget.cookie);
      final events=(result['events'] as List?)??[];
      if(!mounted)return;
      await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(c)=>SafeArea(child:ListView(padding:const EdgeInsets.all(16),shrinkWrap:true,children:[
        const Text('سجل تسجيلات الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),
        if(events.isEmpty)Text(_tr('لا توجد تسجيلات دخول مسجلة')),
        ...events.map((e)=>ListTile(leading:const Icon(Icons.login),title:Text(e['email']?.toString()??''),subtitle:Text('${e['device_name']??''} · ${e['platform']??''} · ${e['created_at']??''}')))
      ])));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}
  }
  Widget _stat(String label,int value,IconData icon)=>Card(child:Padding(padding:const EdgeInsets.all(18),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:const Color(0xFFD6AE6D)),const SizedBox(height:12),Text('$value',style:const TextStyle(fontSize:28,fontWeight:FontWeight.bold)),Text(label,style:const TextStyle(color:Colors.white60))])));
  Future<void> _setPin() async {
    final length=await showModalBottomSheet<int>(context:context,builder:(c)=>SafeArea(child:Column(mainAxisSize:MainAxisSize.min,children:[for(final n in [4,6,8])ListTile(title:Text(_tr('$n أرقام')),onTap:()=>Navigator.pop(c,n)),ListTile(title:Text(_tr('إلغاء القفل')),onTap:()=>Navigator.pop(c,0))])));
    if(!mounted)return;
    if(length==null)return;
    if(length==0){await storage.delete(key:'app_pin');if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إيقاف PIN'))));return;}
    final ctrl=TextEditingController();
    final pin=await showDialog<String>(context:context,builder:(c)=>AlertDialog(title:Text(_tr('إنشاء PIN من $length أرقام')),content:TextField(controller:ctrl,keyboardType:TextInputType.number,maxLength:length,obscureText:true,decoration:const InputDecoration(hintText:'PIN')),actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,ctrl.text),child:Text(_tr('حفظ')))]));
    if(pin!=null&&RegExp(r'^[0-9]{' + length.toString() + r'}$').hasMatch(pin)){await storage.write(key:'app_pin',value:pin);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم حفظ PIN بأمان على الجهاز'))));}
  }
}).hasMatch(ar))return ar.replaceAll('جهاز مسجل','registered device(s)');
    return const <String,String>{"التحليل المالي":"Financial analytics","الإيرادات المحصلة فعليًا والمصروفات المسجلة وصافي الربح مقارنة بالشهر السابق.":"Collected revenue, recorded expenses, and net profit compared with the previous month.","الإيرادات":"Revenue","المصروفات":"Expenses","صافي الربح":"Net profit","السجل الشهري":"Monthly ledger","مصروف":"Expense","إيرادات: ":"Revenue: ","مصروفات: ":"Expenses: ","صافي الربح: ":"Net profit: ","آخر الحركات":"Recent transactions","حركة مالية":"Financial transaction","هامش الربح":"Profit margin","من إجمالي الإيرادات":"of total revenue","تسجيل مصروف":"Record expense","القيمة بالجنيه":"Amount in EGP","وصف المصروف":"Expense description","إلغاء":"Cancel","حفظ":"Save","زائر":"Visitor","بدون بريد":"No email","لا توجد متاجر نشطة لبدء محادثة معها.":"No active stores are available to start a conversation.","رسالة من إدارة المنصة":"Message from platform administration","اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.":"Enter a subject and a message of at least 5 characters.","تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.":"The first message was sent and is now available in the customer account.","محادثة":"Conversation","محادثة العميل":"Customer conversation","الإدارة":"Admin","العميل":"Customer","اكتب رد الإدارة":"Write an admin reply","إغلاق":"Close","إرسال الرد":"Send reply","إنهاء المحادثة":"Close conversation","المساعد":"Assistant","المتاجر":"Stores","الطلبات":"Orders","حسابات المتاجر":"Store accounts","التجربة":"Trial","تم تغيير الباقة وتحديث السعر والثيم":"Plan, price, and theme updated","طلبات تغيير الباقة":"Plan change requests","لا توجد طلبات تغيير باقة":"No plan change requests","حالة الطلب: ":"Request status: ","الدفع: ":"Payment: ","غير مطلوب/غير مسجل":"Not required / not recorded","موافقة":"Approve","رفض":"Reject","طلبات التجديد":"Renewal requests","لا توجد طلبات تجديد":"No renewal requests"," جنيه":" EGP","لا توجد عمليات دفع":"No payment transactions","طلب":"Request","باقة":"Plan","متجر":"Store","تم التحقق من الدفع":"Payment verified","بانتظار التحقق من الدفع":"Awaiting payment verification","لم يُنشأ بعد":"Not created yet","تمت الموافقة على تغيير الباقة":"Plan change approved","تم رفض طلب تغيير الباقة":"Plan change request rejected","تم اعتماد التجديد":"Renewal approved","تم رفض التجديد":"Renewal rejected","الإشعارات والنشاط":"Notifications and activity","لا توجد أنشطة مسجلة حاليًا":"No activity recorded yet","نشاط جديد":"New activity","خصص شكل KHOFASH ADMIN من مكان واحد. الاختيارات محفوظة على هذا الجهاز.":"Customize KHOFASH ADMIN in one place. Your choices are saved on this device.","اختيار الثيم":"Choose theme","6 ثيمات مختلفة مع معاينة مباشرة.":"Six themes with live preview.","اختيار أيقونة الواجهة":"Choose app icon","اختار الرمز اللي يظهر داخل التطبيق بجوار اسمه.":"Choose the emblem shown beside the app name.","يتوفر تحديث جديد":"A new update is available","فحص تحديثات التطبيق":"Check for app updates","تحديث التطبيق متاح":"App update available","حسنًا":"OK","رابط تحديث Windows غير صالح أو غير آمن.":"The Windows update link is invalid or unsafe.","جاري تنزيل التحديث... لا تغلق التطبيق.":"Downloading update... Do not close the app.","تعذر فحص التحديثات":"Could not check for updates","الإصدار ":"Version ","اضغط لعرض طريقة التحديث":"Tap to view update instructions","الإصدار الحالي ":"Current version ","تحديث":"Update","فحص":"Check","تحديث البيانات":"Refresh data","الإعدادات":"Settings","لغة التطبيق":"App language","العربية":"Arabic","موقع العملاء الرئيسي":"Main customer website","قفل التطبيق برقم PIN":"Lock app with PIN","اختيار 4 أو 6 أو 8 أرقام":"Choose 4, 6, or 8 digits","الأجهزة المسجل منها الدخول":"Signed-in devices","جهاز مسجل":"registered device(s)","سجل تسجيلات الدخول":"Login history","عرض آخر نشاط دخول للإدارة":"View recent admin sign-in activity","الإشعارات":"Notifications","الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.":"In-app notifications work while the app is open; background notifications require APNs configuration.","تسجيل الخروج":"Sign out","لا توجد أجهزة مسجلة":"No registered devices","جهاز":"Device","آخر نشاط: ":"Last activity: ","لا توجد تسجيلات دخول مسجلة":"No login records","أرقام":"digits","إلغاء القفل":"Disable lock","تم إيقاف PIN":"PIN disabled","إنشاء PIN من ":"Create PIN with ","تم حفظ PIN بأمان على الجهاز":"PIN securely saved on this device"}[ar]??ar;
  }
  String _tx(String ar,String en)=>english?en:ar;
  Future<void> _restoreLanguage() async {final saved=await storage.read(key:'app_language');if(mounted)setState(()=>english=saved=='en');}
  Future<void> _toggleLanguage() async {setState(()=>english=!english);await storage.write(key:'app_language',value:english?'en':'ar');}
  Future<void> checkForAppUpdate({bool silent=false}) async {
    if(updateChecking)return;
    if(mounted)setState(()=>updateChecking=true);
    try{
      final manifestUri=Uri.parse('$apiBase/admin-app-update.json').replace(queryParameters:{
        'check':DateTime.now().millisecondsSinceEpoch.toString(),
      });
      final response=await http.get(manifestUri,headers:{
        'Cache-Control':'no-cache, no-store, max-age=0',
        'Pragma':'no-cache',
      }).timeout(const Duration(seconds:12));
      if(response.statusCode!=200)throw Exception('تعذر فحص التحديثات (HTTP ${response.statusCode})');
      final data=jsonDecode(response.body) as Map<String,dynamic>;
      final latest=(data['latest_version']??'1.0.0').toString();
      final current=appVersion;
      final available=_isNewerVersion(latest,current);
      if(!mounted)return;
      setState((){
        updateAvailable=available;
        updateVersion=latest;
        updateNotes=(data['release_notes']??'').toString();
        windowsUpdateUrl=(data['windows_url']??'').toString();
        iosUpdateUrl=(data['ios_url']??'').toString();
      });
      if(!silent){
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(available?'يتوفر تحديث جديد: $latest':'أنت تستخدم أحدث إصدار ($current)')));
      }
    }catch(e){
      if(!silent&&mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('تعذر فحص التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }finally{if(mounted)setState(()=>updateChecking=false);}
  }
  bool _isNewerVersion(String latest,String current){
    List<int> parts(String value)=>value.split(RegExp(r'[^0-9]+')).where((x)=>x.isNotEmpty).map((x)=>int.tryParse(x)??0).toList();
    final a=parts(latest),b=parts(current);
    for(var i=0;i<(a.length>b.length?a.length:b.length);i++){
      final x=i<a.length?a[i]:0,y=i<b.length?b[i]:0;
      if(x!=y)return x>y;
    }
    return false;
  }
  Future<void> openAppUpdate() async {
    await checkForAppUpdate(silent:true);
    if(!mounted)return;
    if(!updateAvailable){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('أنت تستخدم أحدث إصدار من التطبيق.'))));
      return;
    }
    if(Platform.isWindows){
      await _downloadAndInstallWindowsUpdate();
      return;
    }
    if(Platform.isIOS){
      if(!mounted)return;
      showDialog<void>(context:context,builder:(c)=>AlertDialog(
        title:Text(_tr('تحديث التطبيق متاح')),
        content:Text('الإصدار ${updateVersion??''} متاح. سيتم تثبيت تحديثات iPhone من خلال TestFlight أو App Store بعد نشر النسخة الموقّعة هناك.\\n\\n${updateNotes??''}'),
        actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('حسنًا')))],
      ));
    }
  }

  Future<void> _downloadAndInstallWindowsUpdate() async {
    final target=windowsUpdateUrl??'';
    final uri=Uri.tryParse(target);
    if(uri==null||uri.scheme!='https'||uri.host!='github.com'){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('رابط تحديث Windows غير صالح أو غير آمن.'))));
      return;
    }
    final messenger=ScaffoldMessenger.of(context);
    messenger.showSnackBar(SnackBar(content:Text(_tr('جاري تنزيل التحديث... لا تغلق التطبيق.'))));
    try{
      final response=await http.get(uri).timeout(const Duration(minutes:5));
      if(response.statusCode!=200||response.bodyBytes.length<1000000){
        throw Exception('تعذر تنزيل ملف التحديث (HTTP ${response.statusCode}).');
      }
      final temp=await Directory.systemTemp.createTemp('khofash_update_');
      final archive=File('${temp.path}\\khofash-update.zip');
      await archive.writeAsBytes(response.bodyBytes,flush:true);
      final installDir=File(Platform.resolvedExecutable).parent.path;
      final exeName=Platform.resolvedExecutable.split(Platform.pathSeparator).last;
      final script=File('${temp.path}\\install-update.ps1');
      await script.writeAsString(r'''
param([int]$ProcessId,[string]$Archive,[string]$InstallDir,[string]$ExeName,[string]$WorkDir)
$ErrorActionPreference = 'Stop'
try {
  $p = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
  if ($p) { $p.WaitForExit() }
  $extract = Join-Path $WorkDir 'expanded'
  New-Item -ItemType Directory -Force -Path $extract | Out-Null
  Expand-Archive -LiteralPath $Archive -DestinationPath $extract -Force
  $files = Get-ChildItem -LiteralPath $extract -Force
  if (-not ($files | Where-Object { $_.Name -eq $ExeName })) { throw 'Update package does not contain the application executable.' }
  & robocopy $extract $InstallDir /E /R:2 /W:1 /NFL /NDL /NJH /NJS
  if ($LASTEXITCODE -gt 7) { throw "File replacement failed (robocopy $LASTEXITCODE)." }
  Start-Process -FilePath (Join-Path $InstallDir $ExeName) -WorkingDirectory $InstallDir
  Remove-Item -LiteralPath $WorkDir -Recurse -Force -ErrorAction SilentlyContinue
} catch {
  $_ | Out-File -FilePath (Join-Path $WorkDir 'update-error.txt') -Encoding utf8
}
''',flush:true);
      await Process.start('powershell.exe',[
        '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script.path,
        '-ProcessId',pid.toString(),'-Archive',archive.path,'-InstallDir',installDir,
        '-ExeName',exeName,'-WorkDir',temp.path
      ],mode:ProcessStartMode.detached);
      exit(0);
    }catch(e){
      if(mounted)messenger.showSnackBar(SnackBar(content:Text('فشل تثبيت التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }
  }
  Future<void> _pollNotifications() async {try{final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);final chatResult=await Api.request('/api/admin/chat',cookie:widget.cookie);if(mounted)setState(()=>chats=(chatResult['chats'] as List?)??[]);final fresh=(n['notifications'] as List?)??[];if(!notificationsPrimed){seenNotificationIds.addAll(fresh.map((x)=>x['id'].toString()));notificationsPrimed=true;}else{final unseen=fresh.where((x)=>!seenNotificationIds.contains(x['id'].toString())).toList();seenNotificationIds.addAll(unseen.map((x)=>x['id'].toString()));if(unseen.isNotEmpty&&mounted){setState(()=>notifications=fresh);final item=unseen.first;ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('${item['title']??'إشعار جديد'} · ${item['store_name']??''}')));}}}catch(_){}}
  Future<void> load() async {
    setState(() { busy=true; error=null; });
    try {
      final s=await Api.request('/api/admin/stores',cookie:widget.cookie);
      final p=await Api.request('/api/admin/plan-requests',cookie:widget.cookie);
      final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);
      final d=await Api.request('/api/admin/devices',cookie:widget.cookie);
      final r=await Api.request('/api/admin/renewals',cookie:widget.cookie);
      final f=await Api.request('/api/admin/finance',cookie:widget.cookie);
      final c=await Api.request('/api/admin/chat',cookie:widget.cookie);
      final st=await Api.request('/api/admin/support',cookie:widget.cookie);
      stores=(s['stores'] as List?)??[];
      requests=(p['payment_intents'] as List?)??[];
      planRequests=(p['requests'] as List?)??[];
      renewals=(r['requests'] as List?)??[];
      notifications=(n['notifications'] as List?)??[];
      devices=(d['devices'] as List?)??[];
      financeSummary=Map<String,dynamic>.from(f['summary']??{});
      financeMonthly=(f['monthly'] as List?)??[];
      financeEntries=(f['entries'] as List?)??[];
      chats=(c['chats'] as List?)??[];
      supportTickets=(st['tickets'] as List?)??[];
      if(!notificationsPrimed){seenNotificationIds.addAll(notifications.map((x)=>x['id'].toString()));notificationsPrimed=true;}
    }catch(e){error=e.toString().replaceFirst('Exception: ','');}
    if(mounted)setState(()=>busy=false);
  }
  @override Widget build(BuildContext context){
    final pages=[_overview(),_finance(),_chatInbox(),_requests(),_notifications(),_settings()];
    return Directionality(textDirection:english?TextDirection.ltr:TextDirection.rtl,child:Scaffold(
      appBar:AppBar(title:Row(mainAxisSize:MainAxisSize.min,children:[Container(width:38,height:38,decoration:BoxDecoration(shape:BoxShape.circle,color:themePresets[selectedThemeIndex.value].surface,border:Border.all(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.65))),child:Icon(Icons.bolt,color:themePresets[selectedThemeIndex.value].accent,size:29)),const SizedBox(width:9),const Flexible(child:Text('KHOFASH ADMIN',overflow:TextOverflow.ellipsis,style:TextStyle(fontWeight:FontWeight.w900,letterSpacing:1.1)))]),actions:[IconButton(tooltip:_tx('محادثات العملاء','Customer chats'),onPressed:()=>setState(()=>tab=2),icon:Badge(isLabelVisible:chats.isNotEmpty,label:Text('${chats.length}'),child:const Icon(Icons.forum_outlined))),IconButton(tooltip:_tx('تغيير اللغة','Change language'),onPressed:_toggleLanguage,icon:Text(english?'ع':'EN',style:const TextStyle(fontWeight:FontWeight.w900))),if(updateAvailable)IconButton(tooltip:_tr('تحديث التطبيق متاح'),onPressed:openAppUpdate,icon:const Icon(Icons.system_update_alt,color:Colors.lightGreenAccent)),IconButton(tooltip:_tr('فحص تحديث التطبيق'),onPressed:()=>checkForAppUpdate(),icon:const Icon(Icons.update)),IconButton(tooltip:_tr('الإعدادات'),onPressed:()=>setState(()=>tab=5),icon:const Icon(Icons.settings_outlined)),IconButton(tooltip:_tr('تحديث البيانات'),onPressed:load,icon:const Icon(Icons.refresh))]),
      body:SafeArea(child:LayoutBuilder(builder:(context,constraints){
        if(busy)return const Center(child:CircularProgressIndicator());
        if(error!=null)return Center(child:Padding(padding:const EdgeInsets.all(20),child:Text(error!,textAlign:TextAlign.center)));
        final content=Stack(children:[const Positioned.fill(child:_LightningBackdrop()),Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:1180),child:pages[tab]))]);
        if(constraints.maxWidth<900)return content;
        return Row(children:[
          NavigationRail(
            backgroundColor:themePresets[selectedThemeIndex.value].surface,
            selectedIndex:tab,
            onDestinationSelected:(v)=>setState(()=>tab=v),
            labelType:NavigationRailLabelType.all,
            destinations:[
              NavigationRailDestination(icon:Icon(Icons.dashboard_outlined),label:Text(_tx('الرئيسية','Home'))),
              NavigationRailDestination(icon:Icon(Icons.insights_outlined),label:Text(_tx('التحليل','Analytics'))),
              NavigationRailDestination(icon:Icon(Icons.forum_outlined),label:Text(_tx('الشات','Chats'))),
              NavigationRailDestination(icon:Icon(Icons.receipt_long_outlined),label:Text(_tx('الطلبات','Requests'))),
              NavigationRailDestination(icon:Icon(Icons.notifications_outlined),label:Text(_tx('الإشعارات','Alerts'))),
              NavigationRailDestination(icon:Icon(Icons.settings_outlined),label:Text(_tx('الإعدادات','Settings'))),
            ],
          ),
          const VerticalDivider(width:1),
          Expanded(child:content),
        ]);
      })),
      bottomNavigationBar:MediaQuery.of(context).size.width<900?NavigationBar(selectedIndex:tab,onDestinationSelected:(v)=>setState(()=>tab=v),destinations:[
        NavigationDestination(icon:Icon(Icons.dashboard_outlined),label:_tx('الرئيسية','Home')),
        NavigationDestination(icon:Icon(Icons.insights_outlined),label:_tx('التحليل','Analytics')),
        NavigationDestination(icon:Icon(Icons.forum_outlined),label:_tx('الشات','Chats')),
        NavigationDestination(icon:Icon(Icons.receipt_long_outlined),label:_tx('الطلبات','Requests')),
        NavigationDestination(icon:Icon(Icons.notifications_outlined),label:_tx('الإشعارات','Alerts')),
        NavigationDestination(icon:Icon(Icons.settings_outlined),label:_tx('الإعدادات','Settings')),
      ]):null,
    ));
  }

  String _money(dynamic value)=>(english?'EGP ':'ج.م ')+(double.tryParse(value?.toString()??'0')??0).toStringAsFixed(0);
  String _trend(dynamic value){final n=double.tryParse(value?.toString()??'');if(n==null)return _tr('لا توجد مقارنة');return (n>=0?'↑ ':'↓ ')+n.abs().toStringAsFixed(1)+'%';}
  Widget _finance()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('التحليل المالي',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),
    const Text('الإيرادات المحصلة فعليًا والمصروفات المسجلة وصافي الربح مقارنة بالشهر السابق.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Wrap(spacing:10,runSpacing:10,children:[
      _financeStat('الإيرادات',financeSummary['revenue'],_trend(financeSummary['revenue_change_pct']),Icons.south_west),
      _financeStat('المصروفات',financeSummary['expenses'],_trend(financeSummary['expense_change_pct']),Icons.north_east),
      _financeStat('صافي الربح',financeSummary['profit'],_trend(financeSummary['profit_change_pct']),Icons.account_balance_wallet_outlined),
      _marginStat(),
    ]),
    const SizedBox(height:18),
    Row(mainAxisAlignment:MainAxisAlignment.spaceBetween,children:[const Text('السجل الشهري',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),FilledButton.tonalIcon(onPressed:_addExpense,icon:const Icon(Icons.add),label:Text(_tr('مصروف')))]),
    ...financeMonthly.map((m){final rev=double.tryParse(m['revenue'].toString())??0,exp=double.tryParse(m['expenses'].toString())??0,profit=rev-exp,maxv=[rev,exp,profit.abs(),1.0].reduce((a,b)=>a>b?a:b);return Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(m['month']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.bold)),
      Text(_tr('إيرادات: ')+_money(rev)),LinearProgressIndicator(value:(rev/maxv).clamp(0,1),minHeight:7),
      Text(_tr('مصروفات: ')+_money(exp)),LinearProgressIndicator(value:(exp/maxv).clamp(0,1),minHeight:7),
      Text(_tr('صافي الربح: ')+_money(profit),style:TextStyle(fontWeight:FontWeight.bold,color:profit>=0?Colors.greenAccent:Colors.redAccent)),
    ])));}),
    const SizedBox(height:12),const Text('آخر الحركات',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...financeEntries.take(35).map((e)=>ListTile(dense:true,leading:Icon(e['source_type']=='expense'?Icons.remove_circle_outline:Icons.add_circle_outline,color:e['source_type']=='expense'?Colors.redAccent:Colors.greenAccent),title:Text(e['description']?.toString()??_tr('حركة مالية')),subtitle:Text((e['created_at']??'').toString()+' · '+(e['category']??e['source_type']??'').toString()),trailing:Text((e['source_type']=='expense'?'-':'+')+_money(e['amount_egp'])))),
  ]));
  Widget _financeStat(String title,dynamic value,String note,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:themePresets[selectedThemeIndex.value].accent),Text(title,style:const TextStyle(color:Colors.white60)),Text(_money(value),style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(note,style:const TextStyle(fontSize:11,color:Colors.white60))]))));
  Widget _marginStat(){
    final value=double.tryParse(financeSummary['profit_margin_pct']?.toString()??'');
    final shown=value==null?'—':value.toStringAsFixed(1)+'%';
    return SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[const Icon(Icons.percent,color:Color(0xFFD6AE6D)),const Text('هامش الربح',style:TextStyle(color:Colors.white60)),Text(shown,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),const Text('من إجمالي الإيرادات',style:TextStyle(fontSize:11,color:Colors.white60))]))));
  }
  Future<void> _addExpense() async {
    final amount=TextEditingController(),description=TextEditingController();String category='تشغيل';
    final ok=await showDialog<bool>(context:context,builder:(c)=>StatefulBuilder(builder:(c,setDialog)=>AlertDialog(title:Text(_tr('تسجيل مصروف')),content:Column(mainAxisSize:MainAxisSize.min,children:[
      TextField(controller:amount,keyboardType:const TextInputType.numberWithOptions(decimal:true),decoration:InputDecoration(labelText:_tr('القيمة بالجنيه'))),
      DropdownButtonFormField<String>(initialValue:category,items:const ['استضافة وخدمات','تسويق وإعلانات','عمولات ورسوم','تشغيل','أخرى'].map((x)=>DropdownMenuItem(value:x,child:Text(x))).toList(),onChanged:(v)=>setDialog(()=>category=v??'تشغيل')),
      TextField(controller:description,decoration:InputDecoration(labelText:_tr('وصف المصروف'))),
    ]),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,true),child:Text(_tr('حفظ')))])));
    if(ok!=true)return;
    try{await Api.request('/api/admin/finance',method:'POST',body:{'amount_egp':double.tryParse(amount.text),'category':category,'description':description.text},cookie:widget.cookie);await load();}
    catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Widget _chatInbox()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Row(children:[
      Expanded(child:Text(_tx('محادثات العملاء','Customer conversations'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold))),
      FilledButton.icon(onPressed:_startCustomerConversation,icon:const Icon(Icons.add_comment_outlined),label:Text(_tx('ابدأ محادثة','Start chat'))),
    ]),
    const SizedBox(height:8),
    Text(_tx('تقدر ترد على رسائل العملاء أو تبدأ محادثة جديدة من طرف الإدارة.','Reply to customer messages or start a new conversation as admin.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Text(_tx('رسائل زوار الموقع','Website visitor chats'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(chats.isEmpty)Text(_tx('لا توجد محادثات زوار حتى الآن.','No visitor chats yet.')),
    ...chats.map((c)=>Card(child:ListTile(leading:Icon(c['needs_human']==1?Icons.priority_high:Icons.chat_bubble_outline,color:c['needs_human']==1?Colors.orangeAccent:themePresets[selectedThemeIndex.value].accent),title:Text(c['guest_name']?.toString()??_tr('زائر')),subtitle:Text((c['guest_email']??_tr('بدون بريد')).toString()+' · '+(c['last_message']??'').toString(),maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(c['status']?.toString()??''),onTap:()=>_openChat(c)))),
    const SizedBox(height:18),
    Text(_tx('محادثات بدأتها الإدارة','Admin-initiated conversations'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(supportTickets.isEmpty)Text(_tx('لم تبدأ أي محادثات مع العملاء بعد.','No admin-initiated conversations yet.')),
    ...supportTickets.map((t)=>Card(child:ListTile(leading:const Icon(Icons.mark_chat_unread_outlined,color:Color(0xFF69D8FF)),title:Text('${t['subject']??_tr('محادثة')} · ${t['store_name']??''}'),subtitle:Text('${t['owner_email']??''} · ${t['last_message']??''}',maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(t['status']?.toString()??''),onTap:()=>_openSupportConversation(t)))),
  ]));
  Future<void> _startCustomerConversation() async {
    if(stores.isEmpty){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('لا توجد متاجر نشطة لبدء محادثة معها.'))));return;}
    String selected=stores.first['store_id'].toString();
    final subject=TextEditingController(text:_tr('رسالة من إدارة المنصة'));
    final message=TextEditingController();
    bool sending=false;
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('ابدأ محادثة مع عميل','Start a customer conversation')),
      content:SizedBox(width:480,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        DropdownButtonFormField<String>(value:selected,decoration:InputDecoration(labelText:_tx('اختار المتجر / العميل','Select store / customer')),items:stores.map((st)=>DropdownMenuItem<String>(value:st['store_id'].toString(),child:Text('${st['store_name']??_tr('متجر')} · ${st['owner_email']??''}',overflow:TextOverflow.ellipsis))).toList(),onChanged:(v){if(v!=null)setDialog(()=>selected=v);}),
        const SizedBox(height:10),
        TextField(controller:subject,decoration:InputDecoration(labelText:_tx('عنوان المحادثة','Conversation subject'))),
        const SizedBox(height:10),
        TextField(controller:message,minLines:3,maxLines:5,decoration:InputDecoration(labelText:_tx('اكتب أول رسالة للعميل','Write your first message'))),
      ]))),
      actions:[
        TextButton(onPressed:sending?null:()=>Navigator.pop(dialog),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:sending?null:()async{
          if(message.text.trim().length<5||subject.text.trim().length<4){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.'))));return;}
          setDialog(()=>sending=true);
          try{
            await Api.request('/api/admin/support',method:'POST',body:{'store_id':selected,'subject':subject.text.trim(),'message':message.text.trim()},cookie:widget.cookie);
            if(dialog.mounted)Navigator.pop(dialog);
            await load();
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.'))));
          }catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },child:Text(sending?_tx('جاري الإرسال...','Sending...'):_tx('إرسال وبدء المحادثة','Send and start chat'))),
      ],
    )));
    subject.dispose();message.dispose();
  }
  Future<void> _openSupportConversation(dynamic ticket) async {
    final path='/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}';
    final input=TextEditingController();
    Timer? timer;
    var messages=<dynamic>[];
    var status=ticket['status']?.toString()??'open';
    try{
      final initial=await Api.request(path,cookie:widget.cookie);
      messages=(initial['messages'] as List?)??[];
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));input.dispose();return;}
    if(!mounted){input.dispose();return;}
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog){
      timer??=Timer.periodic(const Duration(seconds:5),(_)async{try{final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);}catch(_){}});
      return AlertDialog(title:Text(ticket['subject']?.toString()??_tr('محادثة العميل')),content:SizedBox(width:520,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        Text('${ticket['store_name']??''} · ${ticket['owner_email']??''}',style:const TextStyle(color:Colors.white60,fontSize:12)),
        for(final m in messages)ListTile(dense:true,title:Text(m['sender_type']=='admin'?_tr('الإدارة'):_tr('العميل')),subtitle:Text(m['message']?.toString()??'')),
        TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
      ]))),actions:[
        TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
        FilledButton(onPressed:()async{final msg=input.text.trim();if(msg.length<2)return;try{await Api.request(path,method:'PATCH',body:{'message':msg},cookie:widget.cookie);input.clear();final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إرسال الرد'))),
        TextButton(onPressed:()async{try{await Api.request(path,method:'PATCH',body:{'status':'resolved'},cookie:widget.cookie);if(dialog.mounted)Navigator.pop(dialog);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إنهاء المحادثة'))),
      ]);
    }));
    timer?.cancel();input.dispose();
  }
  Future<void> _openChat(dynamic chat) async {
    final data=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
    if(!mounted)return;
    var messages=(data['messages'] as List?)??[];
    final input=TextEditingController();
    Timer? chatTimer;
    await showDialog<void>(
      context:context,
      builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialogState){
        chatTimer ??= Timer.periodic(const Duration(seconds:5),(_)async{
          try{
            final fresh=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
            if(dialog.mounted)setDialogState(()=>messages=(fresh['messages'] as List?)??[]);
          }catch(_){}
        });
        return AlertDialog(
        title:Text(chat['guest_name']?.toString()??_tr('محادثة العميل')),
        content:SizedBox(
          width:520,
          child:SingleChildScrollView(
            child:Column(
              mainAxisSize:MainAxisSize.min,
              children:[
                for(final m in messages)
                  ListTile(
                    dense:true,
                    title:Text(m['sender_type']=='admin'?_tr('الإدارة'):m['sender_type']=='assistant'?_tr('المساعد'):_tr('العميل')),
                    subtitle:Text(m['message']?.toString()??''),
                  ),
                TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
              ],
            ),
          ),
        ),
        actions:[
          TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
          FilledButton(
            onPressed:()async{
              final message=input.text.trim();
              if(message.length<2)return;
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'message':message},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إرسال الرد')),
          ),
          TextButton(
            onPressed:()async{
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'status':'resolved'},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إنهاء المحادثة')),
          ),
        ],
      );
      }),
    );
    chatTimer?.cancel();
    input.dispose();
  }

  Widget _overview()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('نظرة عامة','Overview'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    Row(children:[Expanded(child:_stat('المتاجر',stores.length,Icons.storefront)),const SizedBox(width:12),Expanded(child:_stat('الطلبات',requests.length,Icons.notifications_active_outlined))]),
    const SizedBox(height:18),const Text('حسابات المتاجر',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...stores.take(30).map((s)=>Card(child:ListTile(title:Text('${s['store_name']??_tr('متجر')}'),subtitle:Text('${s['owner_email']??''}'),trailing:PopupMenuButton<String>(initialValue:s['plan']?.toString(),onSelected:(v)=>_changePlan(s,v),itemBuilder:(c)=>[PopupMenuItem(value:'free',child:Text(_tr('التجربة'))),PopupMenuItem(value:'starter',child:Text('Starter')),PopupMenuItem(value:'pro',child:Text('Pro')),PopupMenuItem(value:'business',child:Text('Business'))],child:Chip(label:Text('${s['plan']??''}'))))))
  ]));
  Future<void> _changePlan(dynamic store,String plan) async {
    if(store['plan']==plan)return;
    try {
      await Api.request('/api/admin/${Uri.encodeComponent(store['store_id'].toString())}',method:'PATCH',body:{'plan':plan},cookie:widget.cookie);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم تغيير الباقة وتحديث السعر والثيم'))));
      await load();
    } catch(e) { if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ','')))); }
  }
  Widget _requests()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('الطلبات والمدفوعات','Requests & payments'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    const Text('طلبات تغيير الباقة',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(planRequests.isEmpty)Text(_tr('لا توجد طلبات تغيير باقة')),
    ...planRequests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:const Icon(Icons.workspace_premium_outlined,color:Color(0xFFD6AE6D)),title:Text('${r['display_requested_plan']??r['requested_plan']??_tr('باقة')} · ${r['store_name']??''}'),subtitle:Text('${r['owner_email']??''} · ${_tr('حالة الطلب: ')}${r['status']??''} · ${_tr('الدفع: ')}${r['payment_status']??_tr('غير مطلوب/غير مسجل')}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewPlan(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),const Text('طلبات التجديد',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(renewals.isEmpty)Text(_tr('لا توجد طلبات تجديد')),
    ...renewals.take(50).map((r)=>Card(child:ListTile(leading:const Icon(Icons.autorenew,color:Color(0xFFD6AE6D)),title:Text('${r['store_name']??_tr('متجر')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['owner_email']??''} · ${r['status']??''}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewRenewal(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),Text(_tx('مراجعة عمليات الدفع','Payment review'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(requests.isEmpty)Text(_tr('لا توجد عمليات دفع')),
    ...requests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:Icon(r['payment_status']=='completed'?Icons.verified:Icons.hourglass_top,color:r['payment_status']=='completed'?Colors.greenAccent:Colors.orangeAccent),title:Text('${r['requested_plan']??_tr('طلب')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['store_name']??''} · ${r['owner_email']??''}\n${r['payment_status']=='completed'?_tr('تم التحقق من الدفع'):_tr('بانتظار التحقق من الدفع')} · ${_tr('حالة الطلب: ')}${r['request_status']??_tr('لم يُنشأ بعد')}'),trailing:r['request_status']=='pending'&&r['payment_status']=='completed'?Wrap(spacing:4,children:[IconButton(tooltip:_tx('موافقة على الباقة','Approve plan'),onPressed:()=>_reviewPlan(r['id'].toString(),'approved'),icon:const Icon(Icons.check_circle,color:Colors.greenAccent)),IconButton(tooltip:_tx('رفض الطلب','Reject request'),onPressed:()=>_reviewPlan(r['id'].toString(),'rejected'),icon:const Icon(Icons.cancel_outlined,color:Colors.redAccent))]):Text(r['payment_status']?.toString()??''))))
  ]));
  Future<void> _reviewPlan(String id,String decision) async {try{await Api.request('/api/admin/plan-requests/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تمت الموافقة على تغيير الباقة':'تم رفض طلب تغيير الباقة')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Future<void> _reviewRenewal(String id,String decision) async {try{await Api.request('/api/admin/renewals/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تم اعتماد التجديد':'تم رفض التجديد')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Widget _notifications()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('الإشعارات والنشاط',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:12),
    if(notifications.isEmpty)Text(_tr('لا توجد أنشطة مسجلة حاليًا')),
    ...notifications.map((n)=>Card(child:ListTile(leading:Icon(_notificationIcon(n['type']?.toString()??''),color:const Color(0xFFD6AE6D)),title:Text(n['title']?.toString()??'نشاط جديد'),subtitle:Text('${n['store_name']??''} · ${n['detail']??''}'),trailing:Text(n['created_at']?.toString().split(' ').first??''))))
  ]));
  IconData _notificationIcon(String type)=>switch(type){'payment'=>Icons.payments_outlined,'renewal'=>Icons.autorenew,'plan'=>Icons.workspace_premium_outlined,'order'=>Icons.shopping_bag_outlined,'support'=>Icons.support_agent,'login'=>Icons.login,_=>Icons.notifications_outlined};
  Widget _settings()=>ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('إعدادات التطبيق','App settings'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:6),
    const Text('خصص شكل KHOFASH ADMIN من مكان واحد. الاختيارات محفوظة على هذا الجهاز.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:16),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.palette_outlined),SizedBox(width:9),Text('اختيار الثيم',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('6 ثيمات مختلفة مع معاينة مباشرة.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:8,runSpacing:8,children:[for(var i=0;i<themePresets.length;i++)ChoiceChip(label:Text(themePresets[i].name),selected:selectedThemeIndex.value==i,avatar:CircleAvatar(radius:7,backgroundColor:themePresets[i].accent),onSelected:(_)=>_saveTheme(i))]),
    ]))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.interests_outlined),SizedBox(width:9),Text('اختيار أيقونة الواجهة',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('اختار الرمز اللي يظهر داخل التطبيق بجوار اسمه.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:10,runSpacing:10,children:[for(var i=0;i<emblemIcons.length;i++)ChoiceChip(label:Icon(emblemIcons[i]),selected:selectedEmblemIndex.value==i,onSelected:(_)=>_saveEmblem(i))]),
    ]))),
    Card(child:ListTile(
      leading:Icon(updateAvailable?Icons.system_update_alt:Icons.verified_outlined,color:updateAvailable?Colors.lightGreenAccent:Colors.white70),
      title:Text(updateAvailable?'يتوفر تحديث جديد':'فحص تحديثات التطبيق'),
      subtitle:Text(updateChecking?'جاري فحص الإصدار...':updateAvailable?'الإصدار ${updateVersion??''} · اضغط لعرض طريقة التحديث':'الإصدار الحالي $appVersion'),
      trailing:FilledButton.tonal(onPressed:updateChecking?null:()=>updateAvailable?openAppUpdate():checkForAppUpdate(),child:Text(updateAvailable?'تحديث':'فحص')),
      onTap:updateAvailable?openAppUpdate:()=>checkForAppUpdate(),
    )),
    Card(child:ListTile(leading:const Icon(Icons.translate),title:Text(_tx('لغة التطبيق','App language')),subtitle:Text(english?'English':'العربية'),trailing:const Icon(Icons.swap_horiz),onTap:_toggleLanguage)),
     Card(child:ListTile(leading:const Icon(Icons.link),title:Text(_tr('موقع العملاء الرئيسي')),subtitle:const Text(apiBase),trailing:const Icon(Icons.open_in_new),onTap:()=>launchUrl(Uri.parse(apiBase)))),
    Card(child:ListTile(leading:const Icon(Icons.phonelink_lock),title:Text(_tr('قفل التطبيق برقم PIN')),subtitle:Text(_tr('اختيار 4 أو 6 أو 8 أرقام')),onTap:_setPin)),
    Card(child:ListTile(leading:const Icon(Icons.devices),title:Text(_tr('الأجهزة المسجل منها الدخول')),subtitle:Text(_tr('${devices.length} جهاز مسجل')),trailing:const Icon(Icons.chevron_right),onTap:_showDevices)),
    Card(child:ListTile(leading:const Icon(Icons.history),title:Text(_tr('سجل تسجيلات الدخول')),subtitle:Text(_tr('عرض آخر نشاط دخول للإدارة')),onTap:_showLoginEvents)),
    Card(child:ListTile(leading:Icon(Icons.notifications_active_outlined),title:Text(_tr('الإشعارات')),subtitle:Text(_tr('الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.')))),
    const SizedBox(height:12),OutlinedButton.icon(onPressed:widget.onLogout,icon:const Icon(Icons.logout),label:Text(_tr('تسجيل الخروج')))
  ]);
  Future<void> _saveTheme(int index) async {selectedThemeIndex.value=index;await storage.write(key:'app_theme_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _saveEmblem(int index) async {selectedEmblemIndex.value=index;await storage.write(key:'app_emblem_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _showDevices() async {
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(sheet)=>StatefulBuilder(builder:(context,setSheet)=>SafeArea(child:Padding(padding:const EdgeInsets.all(16),child:Column(mainAxisSize:MainAxisSize.min,children:[
      const Text('الأجهزة المسجل منها الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),const SizedBox(height:12),
      if(devices.isEmpty)Text(_tr('لا توجد أجهزة مسجلة')),
      ...devices.map((d)=>ListTile(leading:const Icon(Icons.devices),title:Text(d['device_name']?.toString()??'جهاز'),subtitle:Text('${d['platform']??''} · آخر نشاط: ${d['last_seen_at']??''}'),trailing:IconButton(icon:const Icon(Icons.logout,color:Colors.redAccent),onPressed:()async{try{await Api.request('/api/admin/devices/${Uri.encodeComponent(d['device_id'].toString())}',method:'DELETE',cookie:widget.cookie);devices.remove(d);setSheet((){});}catch(e){if(mounted)ScaffoldMessenger.of(this.context).showSnackBar(SnackBar(content:Text(e.toString())));}}))),
      const SizedBox(height:8),TextButton(onPressed:()=>Navigator.pop(sheet),child:Text(_tr('إغلاق')))
    ])))));
  }
  Future<void> _showLoginEvents() async {
    try {
      final result=await Api.request('/api/admin/login-events',cookie:widget.cookie);
      final events=(result['events'] as List?)??[];
      if(!mounted)return;
      await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(c)=>SafeArea(child:ListView(padding:const EdgeInsets.all(16),shrinkWrap:true,children:[
        const Text('سجل تسجيلات الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),
        if(events.isEmpty)Text(_tr('لا توجد تسجيلات دخول مسجلة')),
        ...events.map((e)=>ListTile(leading:const Icon(Icons.login),title:Text(e['email']?.toString()??''),subtitle:Text('${e['device_name']??''} · ${e['platform']??''} · ${e['created_at']??''}')))
      ])));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}
  }
  Widget _stat(String label,int value,IconData icon)=>Card(child:Padding(padding:const EdgeInsets.all(18),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:const Color(0xFFD6AE6D)),const SizedBox(height:12),Text('$value',style:const TextStyle(fontSize:28,fontWeight:FontWeight.bold)),Text(label,style:const TextStyle(color:Colors.white60))])));
  Future<void> _setPin() async {
    final length=await showModalBottomSheet<int>(context:context,builder:(c)=>SafeArea(child:Column(mainAxisSize:MainAxisSize.min,children:[for(final n in [4,6,8])ListTile(title:Text(_tr('$n أرقام')),onTap:()=>Navigator.pop(c,n)),ListTile(title:Text(_tr('إلغاء القفل')),onTap:()=>Navigator.pop(c,0))])));
    if(!mounted)return;
    if(length==null)return;
    if(length==0){await storage.delete(key:'app_pin');if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إيقاف PIN'))));return;}
    final ctrl=TextEditingController();
    final pin=await showDialog<String>(context:context,builder:(c)=>AlertDialog(title:Text(_tr('إنشاء PIN من $length أرقام')),content:TextField(controller:ctrl,keyboardType:TextInputType.number,maxLength:length,obscureText:true,decoration:const InputDecoration(hintText:'PIN')),actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,ctrl.text),child:Text(_tr('حفظ')))]));
    if(pin!=null&&RegExp(r'^[0-9]{' + length.toString() + r'}$').hasMatch(pin)){await storage.write(key:'app_pin',value:pin);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم حفظ PIN بأمان على الجهاز'))));}
  }
}).hasMatch(ar))return ar.replaceAll('أرقام','digits');
    if(RegExp(r'^\\d+ جهاز مسجل  String _tx(String ar,String en)=>english?en:ar;
  Future<void> _restoreLanguage() async {final saved=await storage.read(key:'app_language');if(mounted)setState(()=>english=saved=='en');}
  Future<void> _toggleLanguage() async {setState(()=>english=!english);await storage.write(key:'app_language',value:english?'en':'ar');}
  Future<void> checkForAppUpdate({bool silent=false}) async {
    if(updateChecking)return;
    if(mounted)setState(()=>updateChecking=true);
    try{
      final manifestUri=Uri.parse('$apiBase/admin-app-update.json').replace(queryParameters:{
        'check':DateTime.now().millisecondsSinceEpoch.toString(),
      });
      final response=await http.get(manifestUri,headers:{
        'Cache-Control':'no-cache, no-store, max-age=0',
        'Pragma':'no-cache',
      }).timeout(const Duration(seconds:12));
      if(response.statusCode!=200)throw Exception('تعذر فحص التحديثات (HTTP ${response.statusCode})');
      final data=jsonDecode(response.body) as Map<String,dynamic>;
      final latest=(data['latest_version']??'1.0.0').toString();
      final current=appVersion;
      final available=_isNewerVersion(latest,current);
      if(!mounted)return;
      setState((){
        updateAvailable=available;
        updateVersion=latest;
        updateNotes=(data['release_notes']??'').toString();
        windowsUpdateUrl=(data['windows_url']??'').toString();
        iosUpdateUrl=(data['ios_url']??'').toString();
      });
      if(!silent){
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(available?'يتوفر تحديث جديد: $latest':'أنت تستخدم أحدث إصدار ($current)')));
      }
    }catch(e){
      if(!silent&&mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('تعذر فحص التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }finally{if(mounted)setState(()=>updateChecking=false);}
  }
  bool _isNewerVersion(String latest,String current){
    List<int> parts(String value)=>value.split(RegExp(r'[^0-9]+')).where((x)=>x.isNotEmpty).map((x)=>int.tryParse(x)??0).toList();
    final a=parts(latest),b=parts(current);
    for(var i=0;i<(a.length>b.length?a.length:b.length);i++){
      final x=i<a.length?a[i]:0,y=i<b.length?b[i]:0;
      if(x!=y)return x>y;
    }
    return false;
  }
  Future<void> openAppUpdate() async {
    await checkForAppUpdate(silent:true);
    if(!mounted)return;
    if(!updateAvailable){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('أنت تستخدم أحدث إصدار من التطبيق.'))));
      return;
    }
    if(Platform.isWindows){
      await _downloadAndInstallWindowsUpdate();
      return;
    }
    if(Platform.isIOS){
      if(!mounted)return;
      showDialog<void>(context:context,builder:(c)=>AlertDialog(
        title:Text(_tr('تحديث التطبيق متاح')),
        content:Text('الإصدار ${updateVersion??''} متاح. سيتم تثبيت تحديثات iPhone من خلال TestFlight أو App Store بعد نشر النسخة الموقّعة هناك.\\n\\n${updateNotes??''}'),
        actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('حسنًا')))],
      ));
    }
  }

  Future<void> _downloadAndInstallWindowsUpdate() async {
    final target=windowsUpdateUrl??'';
    final uri=Uri.tryParse(target);
    if(uri==null||uri.scheme!='https'||uri.host!='github.com'){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('رابط تحديث Windows غير صالح أو غير آمن.'))));
      return;
    }
    final messenger=ScaffoldMessenger.of(context);
    messenger.showSnackBar(SnackBar(content:Text(_tr('جاري تنزيل التحديث... لا تغلق التطبيق.'))));
    try{
      final response=await http.get(uri).timeout(const Duration(minutes:5));
      if(response.statusCode!=200||response.bodyBytes.length<1000000){
        throw Exception('تعذر تنزيل ملف التحديث (HTTP ${response.statusCode}).');
      }
      final temp=await Directory.systemTemp.createTemp('khofash_update_');
      final archive=File('${temp.path}\\khofash-update.zip');
      await archive.writeAsBytes(response.bodyBytes,flush:true);
      final installDir=File(Platform.resolvedExecutable).parent.path;
      final exeName=Platform.resolvedExecutable.split(Platform.pathSeparator).last;
      final script=File('${temp.path}\\install-update.ps1');
      await script.writeAsString(r'''
param([int]$ProcessId,[string]$Archive,[string]$InstallDir,[string]$ExeName,[string]$WorkDir)
$ErrorActionPreference = 'Stop'
try {
  $p = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
  if ($p) { $p.WaitForExit() }
  $extract = Join-Path $WorkDir 'expanded'
  New-Item -ItemType Directory -Force -Path $extract | Out-Null
  Expand-Archive -LiteralPath $Archive -DestinationPath $extract -Force
  $files = Get-ChildItem -LiteralPath $extract -Force
  if (-not ($files | Where-Object { $_.Name -eq $ExeName })) { throw 'Update package does not contain the application executable.' }
  & robocopy $extract $InstallDir /E /R:2 /W:1 /NFL /NDL /NJH /NJS
  if ($LASTEXITCODE -gt 7) { throw "File replacement failed (robocopy $LASTEXITCODE)." }
  Start-Process -FilePath (Join-Path $InstallDir $ExeName) -WorkingDirectory $InstallDir
  Remove-Item -LiteralPath $WorkDir -Recurse -Force -ErrorAction SilentlyContinue
} catch {
  $_ | Out-File -FilePath (Join-Path $WorkDir 'update-error.txt') -Encoding utf8
}
''',flush:true);
      await Process.start('powershell.exe',[
        '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script.path,
        '-ProcessId',pid.toString(),'-Archive',archive.path,'-InstallDir',installDir,
        '-ExeName',exeName,'-WorkDir',temp.path
      ],mode:ProcessStartMode.detached);
      exit(0);
    }catch(e){
      if(mounted)messenger.showSnackBar(SnackBar(content:Text('فشل تثبيت التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }
  }
  Future<void> _pollNotifications() async {try{final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);final chatResult=await Api.request('/api/admin/chat',cookie:widget.cookie);if(mounted)setState(()=>chats=(chatResult['chats'] as List?)??[]);final fresh=(n['notifications'] as List?)??[];if(!notificationsPrimed){seenNotificationIds.addAll(fresh.map((x)=>x['id'].toString()));notificationsPrimed=true;}else{final unseen=fresh.where((x)=>!seenNotificationIds.contains(x['id'].toString())).toList();seenNotificationIds.addAll(unseen.map((x)=>x['id'].toString()));if(unseen.isNotEmpty&&mounted){setState(()=>notifications=fresh);final item=unseen.first;ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('${item['title']??'إشعار جديد'} · ${item['store_name']??''}')));}}}catch(_){}}
  Future<void> load() async {
    setState(() { busy=true; error=null; });
    try {
      final s=await Api.request('/api/admin/stores',cookie:widget.cookie);
      final p=await Api.request('/api/admin/plan-requests',cookie:widget.cookie);
      final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);
      final d=await Api.request('/api/admin/devices',cookie:widget.cookie);
      final r=await Api.request('/api/admin/renewals',cookie:widget.cookie);
      final f=await Api.request('/api/admin/finance',cookie:widget.cookie);
      final c=await Api.request('/api/admin/chat',cookie:widget.cookie);
      final st=await Api.request('/api/admin/support',cookie:widget.cookie);
      stores=(s['stores'] as List?)??[];
      requests=(p['payment_intents'] as List?)??[];
      planRequests=(p['requests'] as List?)??[];
      renewals=(r['requests'] as List?)??[];
      notifications=(n['notifications'] as List?)??[];
      devices=(d['devices'] as List?)??[];
      financeSummary=Map<String,dynamic>.from(f['summary']??{});
      financeMonthly=(f['monthly'] as List?)??[];
      financeEntries=(f['entries'] as List?)??[];
      chats=(c['chats'] as List?)??[];
      supportTickets=(st['tickets'] as List?)??[];
      if(!notificationsPrimed){seenNotificationIds.addAll(notifications.map((x)=>x['id'].toString()));notificationsPrimed=true;}
    }catch(e){error=e.toString().replaceFirst('Exception: ','');}
    if(mounted)setState(()=>busy=false);
  }
  @override Widget build(BuildContext context){
    final pages=[_overview(),_finance(),_chatInbox(),_requests(),_notifications(),_settings()];
    return Directionality(textDirection:english?TextDirection.ltr:TextDirection.rtl,child:Scaffold(
      appBar:AppBar(title:Row(mainAxisSize:MainAxisSize.min,children:[Container(width:38,height:38,decoration:BoxDecoration(shape:BoxShape.circle,color:themePresets[selectedThemeIndex.value].surface,border:Border.all(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.65))),child:Icon(Icons.bolt,color:themePresets[selectedThemeIndex.value].accent,size:29)),const SizedBox(width:9),const Flexible(child:Text('KHOFASH ADMIN',overflow:TextOverflow.ellipsis,style:TextStyle(fontWeight:FontWeight.w900,letterSpacing:1.1)))]),actions:[IconButton(tooltip:_tx('محادثات العملاء','Customer chats'),onPressed:()=>setState(()=>tab=2),icon:Badge(isLabelVisible:chats.isNotEmpty,label:Text('${chats.length}'),child:const Icon(Icons.forum_outlined))),IconButton(tooltip:_tx('تغيير اللغة','Change language'),onPressed:_toggleLanguage,icon:Text(english?'ع':'EN',style:const TextStyle(fontWeight:FontWeight.w900))),if(updateAvailable)IconButton(tooltip:_tr('تحديث التطبيق متاح'),onPressed:openAppUpdate,icon:const Icon(Icons.system_update_alt,color:Colors.lightGreenAccent)),IconButton(tooltip:_tr('فحص تحديث التطبيق'),onPressed:()=>checkForAppUpdate(),icon:const Icon(Icons.update)),IconButton(tooltip:_tr('الإعدادات'),onPressed:()=>setState(()=>tab=5),icon:const Icon(Icons.settings_outlined)),IconButton(tooltip:_tr('تحديث البيانات'),onPressed:load,icon:const Icon(Icons.refresh))]),
      body:SafeArea(child:LayoutBuilder(builder:(context,constraints){
        if(busy)return const Center(child:CircularProgressIndicator());
        if(error!=null)return Center(child:Padding(padding:const EdgeInsets.all(20),child:Text(error!,textAlign:TextAlign.center)));
        final content=Stack(children:[const Positioned.fill(child:_LightningBackdrop()),Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:1180),child:pages[tab]))]);
        if(constraints.maxWidth<900)return content;
        return Row(children:[
          NavigationRail(
            backgroundColor:themePresets[selectedThemeIndex.value].surface,
            selectedIndex:tab,
            onDestinationSelected:(v)=>setState(()=>tab=v),
            labelType:NavigationRailLabelType.all,
            destinations:[
              NavigationRailDestination(icon:Icon(Icons.dashboard_outlined),label:Text(_tx('الرئيسية','Home'))),
              NavigationRailDestination(icon:Icon(Icons.insights_outlined),label:Text(_tx('التحليل','Analytics'))),
              NavigationRailDestination(icon:Icon(Icons.forum_outlined),label:Text(_tx('الشات','Chats'))),
              NavigationRailDestination(icon:Icon(Icons.receipt_long_outlined),label:Text(_tx('الطلبات','Requests'))),
              NavigationRailDestination(icon:Icon(Icons.notifications_outlined),label:Text(_tx('الإشعارات','Alerts'))),
              NavigationRailDestination(icon:Icon(Icons.settings_outlined),label:Text(_tx('الإعدادات','Settings'))),
            ],
          ),
          const VerticalDivider(width:1),
          Expanded(child:content),
        ]);
      })),
      bottomNavigationBar:MediaQuery.of(context).size.width<900?NavigationBar(selectedIndex:tab,onDestinationSelected:(v)=>setState(()=>tab=v),destinations:[
        NavigationDestination(icon:Icon(Icons.dashboard_outlined),label:_tx('الرئيسية','Home')),
        NavigationDestination(icon:Icon(Icons.insights_outlined),label:_tx('التحليل','Analytics')),
        NavigationDestination(icon:Icon(Icons.forum_outlined),label:_tx('الشات','Chats')),
        NavigationDestination(icon:Icon(Icons.receipt_long_outlined),label:_tx('الطلبات','Requests')),
        NavigationDestination(icon:Icon(Icons.notifications_outlined),label:_tx('الإشعارات','Alerts')),
        NavigationDestination(icon:Icon(Icons.settings_outlined),label:_tx('الإعدادات','Settings')),
      ]):null,
    ));
  }

  String _money(dynamic value)=>(english?'EGP ':'ج.م ')+(double.tryParse(value?.toString()??'0')??0).toStringAsFixed(0);
  String _trend(dynamic value){final n=double.tryParse(value?.toString()??'');if(n==null)return _tr('لا توجد مقارنة');return (n>=0?'↑ ':'↓ ')+n.abs().toStringAsFixed(1)+'%';}
  Widget _finance()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('التحليل المالي',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),
    const Text('الإيرادات المحصلة فعليًا والمصروفات المسجلة وصافي الربح مقارنة بالشهر السابق.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Wrap(spacing:10,runSpacing:10,children:[
      _financeStat('الإيرادات',financeSummary['revenue'],_trend(financeSummary['revenue_change_pct']),Icons.south_west),
      _financeStat('المصروفات',financeSummary['expenses'],_trend(financeSummary['expense_change_pct']),Icons.north_east),
      _financeStat('صافي الربح',financeSummary['profit'],_trend(financeSummary['profit_change_pct']),Icons.account_balance_wallet_outlined),
      _marginStat(),
    ]),
    const SizedBox(height:18),
    Row(mainAxisAlignment:MainAxisAlignment.spaceBetween,children:[const Text('السجل الشهري',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),FilledButton.tonalIcon(onPressed:_addExpense,icon:const Icon(Icons.add),label:Text(_tr('مصروف')))]),
    ...financeMonthly.map((m){final rev=double.tryParse(m['revenue'].toString())??0,exp=double.tryParse(m['expenses'].toString())??0,profit=rev-exp,maxv=[rev,exp,profit.abs(),1.0].reduce((a,b)=>a>b?a:b);return Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(m['month']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.bold)),
      Text(_tr('إيرادات: ')+_money(rev)),LinearProgressIndicator(value:(rev/maxv).clamp(0,1),minHeight:7),
      Text(_tr('مصروفات: ')+_money(exp)),LinearProgressIndicator(value:(exp/maxv).clamp(0,1),minHeight:7),
      Text(_tr('صافي الربح: ')+_money(profit),style:TextStyle(fontWeight:FontWeight.bold,color:profit>=0?Colors.greenAccent:Colors.redAccent)),
    ])));}),
    const SizedBox(height:12),const Text('آخر الحركات',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...financeEntries.take(35).map((e)=>ListTile(dense:true,leading:Icon(e['source_type']=='expense'?Icons.remove_circle_outline:Icons.add_circle_outline,color:e['source_type']=='expense'?Colors.redAccent:Colors.greenAccent),title:Text(e['description']?.toString()??_tr('حركة مالية')),subtitle:Text((e['created_at']??'').toString()+' · '+(e['category']??e['source_type']??'').toString()),trailing:Text((e['source_type']=='expense'?'-':'+')+_money(e['amount_egp'])))),
  ]));
  Widget _financeStat(String title,dynamic value,String note,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:themePresets[selectedThemeIndex.value].accent),Text(title,style:const TextStyle(color:Colors.white60)),Text(_money(value),style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(note,style:const TextStyle(fontSize:11,color:Colors.white60))]))));
  Widget _marginStat(){
    final value=double.tryParse(financeSummary['profit_margin_pct']?.toString()??'');
    final shown=value==null?'—':value.toStringAsFixed(1)+'%';
    return SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[const Icon(Icons.percent,color:Color(0xFFD6AE6D)),const Text('هامش الربح',style:TextStyle(color:Colors.white60)),Text(shown,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),const Text('من إجمالي الإيرادات',style:TextStyle(fontSize:11,color:Colors.white60))]))));
  }
  Future<void> _addExpense() async {
    final amount=TextEditingController(),description=TextEditingController();String category='تشغيل';
    final ok=await showDialog<bool>(context:context,builder:(c)=>StatefulBuilder(builder:(c,setDialog)=>AlertDialog(title:Text(_tr('تسجيل مصروف')),content:Column(mainAxisSize:MainAxisSize.min,children:[
      TextField(controller:amount,keyboardType:const TextInputType.numberWithOptions(decimal:true),decoration:InputDecoration(labelText:_tr('القيمة بالجنيه'))),
      DropdownButtonFormField<String>(initialValue:category,items:const ['استضافة وخدمات','تسويق وإعلانات','عمولات ورسوم','تشغيل','أخرى'].map((x)=>DropdownMenuItem(value:x,child:Text(x))).toList(),onChanged:(v)=>setDialog(()=>category=v??'تشغيل')),
      TextField(controller:description,decoration:InputDecoration(labelText:_tr('وصف المصروف'))),
    ]),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,true),child:Text(_tr('حفظ')))])));
    if(ok!=true)return;
    try{await Api.request('/api/admin/finance',method:'POST',body:{'amount_egp':double.tryParse(amount.text),'category':category,'description':description.text},cookie:widget.cookie);await load();}
    catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Widget _chatInbox()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Row(children:[
      Expanded(child:Text(_tx('محادثات العملاء','Customer conversations'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold))),
      FilledButton.icon(onPressed:_startCustomerConversation,icon:const Icon(Icons.add_comment_outlined),label:Text(_tx('ابدأ محادثة','Start chat'))),
    ]),
    const SizedBox(height:8),
    Text(_tx('تقدر ترد على رسائل العملاء أو تبدأ محادثة جديدة من طرف الإدارة.','Reply to customer messages or start a new conversation as admin.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Text(_tx('رسائل زوار الموقع','Website visitor chats'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(chats.isEmpty)Text(_tx('لا توجد محادثات زوار حتى الآن.','No visitor chats yet.')),
    ...chats.map((c)=>Card(child:ListTile(leading:Icon(c['needs_human']==1?Icons.priority_high:Icons.chat_bubble_outline,color:c['needs_human']==1?Colors.orangeAccent:themePresets[selectedThemeIndex.value].accent),title:Text(c['guest_name']?.toString()??_tr('زائر')),subtitle:Text((c['guest_email']??_tr('بدون بريد')).toString()+' · '+(c['last_message']??'').toString(),maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(c['status']?.toString()??''),onTap:()=>_openChat(c)))),
    const SizedBox(height:18),
    Text(_tx('محادثات بدأتها الإدارة','Admin-initiated conversations'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(supportTickets.isEmpty)Text(_tx('لم تبدأ أي محادثات مع العملاء بعد.','No admin-initiated conversations yet.')),
    ...supportTickets.map((t)=>Card(child:ListTile(leading:const Icon(Icons.mark_chat_unread_outlined,color:Color(0xFF69D8FF)),title:Text('${t['subject']??_tr('محادثة')} · ${t['store_name']??''}'),subtitle:Text('${t['owner_email']??''} · ${t['last_message']??''}',maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(t['status']?.toString()??''),onTap:()=>_openSupportConversation(t)))),
  ]));
  Future<void> _startCustomerConversation() async {
    if(stores.isEmpty){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('لا توجد متاجر نشطة لبدء محادثة معها.'))));return;}
    String selected=stores.first['store_id'].toString();
    final subject=TextEditingController(text:_tr('رسالة من إدارة المنصة'));
    final message=TextEditingController();
    bool sending=false;
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('ابدأ محادثة مع عميل','Start a customer conversation')),
      content:SizedBox(width:480,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        DropdownButtonFormField<String>(value:selected,decoration:InputDecoration(labelText:_tx('اختار المتجر / العميل','Select store / customer')),items:stores.map((st)=>DropdownMenuItem<String>(value:st['store_id'].toString(),child:Text('${st['store_name']??_tr('متجر')} · ${st['owner_email']??''}',overflow:TextOverflow.ellipsis))).toList(),onChanged:(v){if(v!=null)setDialog(()=>selected=v);}),
        const SizedBox(height:10),
        TextField(controller:subject,decoration:InputDecoration(labelText:_tx('عنوان المحادثة','Conversation subject'))),
        const SizedBox(height:10),
        TextField(controller:message,minLines:3,maxLines:5,decoration:InputDecoration(labelText:_tx('اكتب أول رسالة للعميل','Write your first message'))),
      ]))),
      actions:[
        TextButton(onPressed:sending?null:()=>Navigator.pop(dialog),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:sending?null:()async{
          if(message.text.trim().length<5||subject.text.trim().length<4){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.'))));return;}
          setDialog(()=>sending=true);
          try{
            await Api.request('/api/admin/support',method:'POST',body:{'store_id':selected,'subject':subject.text.trim(),'message':message.text.trim()},cookie:widget.cookie);
            if(dialog.mounted)Navigator.pop(dialog);
            await load();
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.'))));
          }catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },child:Text(sending?_tx('جاري الإرسال...','Sending...'):_tx('إرسال وبدء المحادثة','Send and start chat'))),
      ],
    )));
    subject.dispose();message.dispose();
  }
  Future<void> _openSupportConversation(dynamic ticket) async {
    final path='/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}';
    final input=TextEditingController();
    Timer? timer;
    var messages=<dynamic>[];
    var status=ticket['status']?.toString()??'open';
    try{
      final initial=await Api.request(path,cookie:widget.cookie);
      messages=(initial['messages'] as List?)??[];
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));input.dispose();return;}
    if(!mounted){input.dispose();return;}
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog){
      timer??=Timer.periodic(const Duration(seconds:5),(_)async{try{final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);}catch(_){}});
      return AlertDialog(title:Text(ticket['subject']?.toString()??_tr('محادثة العميل')),content:SizedBox(width:520,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        Text('${ticket['store_name']??''} · ${ticket['owner_email']??''}',style:const TextStyle(color:Colors.white60,fontSize:12)),
        for(final m in messages)ListTile(dense:true,title:Text(m['sender_type']=='admin'?_tr('الإدارة'):_tr('العميل')),subtitle:Text(m['message']?.toString()??'')),
        TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
      ]))),actions:[
        TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
        FilledButton(onPressed:()async{final msg=input.text.trim();if(msg.length<2)return;try{await Api.request(path,method:'PATCH',body:{'message':msg},cookie:widget.cookie);input.clear();final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إرسال الرد'))),
        TextButton(onPressed:()async{try{await Api.request(path,method:'PATCH',body:{'status':'resolved'},cookie:widget.cookie);if(dialog.mounted)Navigator.pop(dialog);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إنهاء المحادثة'))),
      ]);
    }));
    timer?.cancel();input.dispose();
  }
  Future<void> _openChat(dynamic chat) async {
    final data=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
    if(!mounted)return;
    var messages=(data['messages'] as List?)??[];
    final input=TextEditingController();
    Timer? chatTimer;
    await showDialog<void>(
      context:context,
      builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialogState){
        chatTimer ??= Timer.periodic(const Duration(seconds:5),(_)async{
          try{
            final fresh=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
            if(dialog.mounted)setDialogState(()=>messages=(fresh['messages'] as List?)??[]);
          }catch(_){}
        });
        return AlertDialog(
        title:Text(chat['guest_name']?.toString()??_tr('محادثة العميل')),
        content:SizedBox(
          width:520,
          child:SingleChildScrollView(
            child:Column(
              mainAxisSize:MainAxisSize.min,
              children:[
                for(final m in messages)
                  ListTile(
                    dense:true,
                    title:Text(m['sender_type']=='admin'?_tr('الإدارة'):m['sender_type']=='assistant'?_tr('المساعد'):_tr('العميل')),
                    subtitle:Text(m['message']?.toString()??''),
                  ),
                TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
              ],
            ),
          ),
        ),
        actions:[
          TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
          FilledButton(
            onPressed:()async{
              final message=input.text.trim();
              if(message.length<2)return;
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'message':message},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إرسال الرد')),
          ),
          TextButton(
            onPressed:()async{
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'status':'resolved'},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إنهاء المحادثة')),
          ),
        ],
      );
      }),
    );
    chatTimer?.cancel();
    input.dispose();
  }

  Widget _overview()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('نظرة عامة','Overview'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    Row(children:[Expanded(child:_stat('المتاجر',stores.length,Icons.storefront)),const SizedBox(width:12),Expanded(child:_stat('الطلبات',requests.length,Icons.notifications_active_outlined))]),
    const SizedBox(height:18),const Text('حسابات المتاجر',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...stores.take(30).map((s)=>Card(child:ListTile(title:Text('${s['store_name']??_tr('متجر')}'),subtitle:Text('${s['owner_email']??''}'),trailing:PopupMenuButton<String>(initialValue:s['plan']?.toString(),onSelected:(v)=>_changePlan(s,v),itemBuilder:(c)=>[PopupMenuItem(value:'free',child:Text(_tr('التجربة'))),PopupMenuItem(value:'starter',child:Text('Starter')),PopupMenuItem(value:'pro',child:Text('Pro')),PopupMenuItem(value:'business',child:Text('Business'))],child:Chip(label:Text('${s['plan']??''}'))))))
  ]));
  Future<void> _changePlan(dynamic store,String plan) async {
    if(store['plan']==plan)return;
    try {
      await Api.request('/api/admin/${Uri.encodeComponent(store['store_id'].toString())}',method:'PATCH',body:{'plan':plan},cookie:widget.cookie);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم تغيير الباقة وتحديث السعر والثيم'))));
      await load();
    } catch(e) { if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ','')))); }
  }
  Widget _requests()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('الطلبات والمدفوعات','Requests & payments'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    const Text('طلبات تغيير الباقة',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(planRequests.isEmpty)Text(_tr('لا توجد طلبات تغيير باقة')),
    ...planRequests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:const Icon(Icons.workspace_premium_outlined,color:Color(0xFFD6AE6D)),title:Text('${r['display_requested_plan']??r['requested_plan']??_tr('باقة')} · ${r['store_name']??''}'),subtitle:Text('${r['owner_email']??''} · ${_tr('حالة الطلب: ')}${r['status']??''} · ${_tr('الدفع: ')}${r['payment_status']??_tr('غير مطلوب/غير مسجل')}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewPlan(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),const Text('طلبات التجديد',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(renewals.isEmpty)Text(_tr('لا توجد طلبات تجديد')),
    ...renewals.take(50).map((r)=>Card(child:ListTile(leading:const Icon(Icons.autorenew,color:Color(0xFFD6AE6D)),title:Text('${r['store_name']??_tr('متجر')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['owner_email']??''} · ${r['status']??''}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewRenewal(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),Text(_tx('مراجعة عمليات الدفع','Payment review'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(requests.isEmpty)Text(_tr('لا توجد عمليات دفع')),
    ...requests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:Icon(r['payment_status']=='completed'?Icons.verified:Icons.hourglass_top,color:r['payment_status']=='completed'?Colors.greenAccent:Colors.orangeAccent),title:Text('${r['requested_plan']??_tr('طلب')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['store_name']??''} · ${r['owner_email']??''}\n${r['payment_status']=='completed'?_tr('تم التحقق من الدفع'):_tr('بانتظار التحقق من الدفع')} · ${_tr('حالة الطلب: ')}${r['request_status']??_tr('لم يُنشأ بعد')}'),trailing:r['request_status']=='pending'&&r['payment_status']=='completed'?Wrap(spacing:4,children:[IconButton(tooltip:_tx('موافقة على الباقة','Approve plan'),onPressed:()=>_reviewPlan(r['id'].toString(),'approved'),icon:const Icon(Icons.check_circle,color:Colors.greenAccent)),IconButton(tooltip:_tx('رفض الطلب','Reject request'),onPressed:()=>_reviewPlan(r['id'].toString(),'rejected'),icon:const Icon(Icons.cancel_outlined,color:Colors.redAccent))]):Text(r['payment_status']?.toString()??''))))
  ]));
  Future<void> _reviewPlan(String id,String decision) async {try{await Api.request('/api/admin/plan-requests/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تمت الموافقة على تغيير الباقة':'تم رفض طلب تغيير الباقة')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Future<void> _reviewRenewal(String id,String decision) async {try{await Api.request('/api/admin/renewals/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تم اعتماد التجديد':'تم رفض التجديد')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Widget _notifications()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('الإشعارات والنشاط',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:12),
    if(notifications.isEmpty)Text(_tr('لا توجد أنشطة مسجلة حاليًا')),
    ...notifications.map((n)=>Card(child:ListTile(leading:Icon(_notificationIcon(n['type']?.toString()??''),color:const Color(0xFFD6AE6D)),title:Text(n['title']?.toString()??'نشاط جديد'),subtitle:Text('${n['store_name']??''} · ${n['detail']??''}'),trailing:Text(n['created_at']?.toString().split(' ').first??''))))
  ]));
  IconData _notificationIcon(String type)=>switch(type){'payment'=>Icons.payments_outlined,'renewal'=>Icons.autorenew,'plan'=>Icons.workspace_premium_outlined,'order'=>Icons.shopping_bag_outlined,'support'=>Icons.support_agent,'login'=>Icons.login,_=>Icons.notifications_outlined};
  Widget _settings()=>ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('إعدادات التطبيق','App settings'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:6),
    const Text('خصص شكل KHOFASH ADMIN من مكان واحد. الاختيارات محفوظة على هذا الجهاز.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:16),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.palette_outlined),SizedBox(width:9),Text('اختيار الثيم',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('6 ثيمات مختلفة مع معاينة مباشرة.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:8,runSpacing:8,children:[for(var i=0;i<themePresets.length;i++)ChoiceChip(label:Text(themePresets[i].name),selected:selectedThemeIndex.value==i,avatar:CircleAvatar(radius:7,backgroundColor:themePresets[i].accent),onSelected:(_)=>_saveTheme(i))]),
    ]))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.interests_outlined),SizedBox(width:9),Text('اختيار أيقونة الواجهة',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('اختار الرمز اللي يظهر داخل التطبيق بجوار اسمه.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:10,runSpacing:10,children:[for(var i=0;i<emblemIcons.length;i++)ChoiceChip(label:Icon(emblemIcons[i]),selected:selectedEmblemIndex.value==i,onSelected:(_)=>_saveEmblem(i))]),
    ]))),
    Card(child:ListTile(
      leading:Icon(updateAvailable?Icons.system_update_alt:Icons.verified_outlined,color:updateAvailable?Colors.lightGreenAccent:Colors.white70),
      title:Text(updateAvailable?'يتوفر تحديث جديد':'فحص تحديثات التطبيق'),
      subtitle:Text(updateChecking?'جاري فحص الإصدار...':updateAvailable?'الإصدار ${updateVersion??''} · اضغط لعرض طريقة التحديث':'الإصدار الحالي $appVersion'),
      trailing:FilledButton.tonal(onPressed:updateChecking?null:()=>updateAvailable?openAppUpdate():checkForAppUpdate(),child:Text(updateAvailable?'تحديث':'فحص')),
      onTap:updateAvailable?openAppUpdate:()=>checkForAppUpdate(),
    )),
    Card(child:ListTile(leading:const Icon(Icons.translate),title:Text(_tx('لغة التطبيق','App language')),subtitle:Text(english?'English':'العربية'),trailing:const Icon(Icons.swap_horiz),onTap:_toggleLanguage)),
     Card(child:ListTile(leading:const Icon(Icons.link),title:Text(_tr('موقع العملاء الرئيسي')),subtitle:const Text(apiBase),trailing:const Icon(Icons.open_in_new),onTap:()=>launchUrl(Uri.parse(apiBase)))),
    Card(child:ListTile(leading:const Icon(Icons.phonelink_lock),title:Text(_tr('قفل التطبيق برقم PIN')),subtitle:Text(_tr('اختيار 4 أو 6 أو 8 أرقام')),onTap:_setPin)),
    Card(child:ListTile(leading:const Icon(Icons.devices),title:Text(_tr('الأجهزة المسجل منها الدخول')),subtitle:Text(_tr('${devices.length} جهاز مسجل')),trailing:const Icon(Icons.chevron_right),onTap:_showDevices)),
    Card(child:ListTile(leading:const Icon(Icons.history),title:Text(_tr('سجل تسجيلات الدخول')),subtitle:Text(_tr('عرض آخر نشاط دخول للإدارة')),onTap:_showLoginEvents)),
    Card(child:ListTile(leading:Icon(Icons.notifications_active_outlined),title:Text(_tr('الإشعارات')),subtitle:Text(_tr('الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.')))),
    const SizedBox(height:12),OutlinedButton.icon(onPressed:widget.onLogout,icon:const Icon(Icons.logout),label:Text(_tr('تسجيل الخروج')))
  ]);
  Future<void> _saveTheme(int index) async {selectedThemeIndex.value=index;await storage.write(key:'app_theme_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _saveEmblem(int index) async {selectedEmblemIndex.value=index;await storage.write(key:'app_emblem_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _showDevices() async {
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(sheet)=>StatefulBuilder(builder:(context,setSheet)=>SafeArea(child:Padding(padding:const EdgeInsets.all(16),child:Column(mainAxisSize:MainAxisSize.min,children:[
      const Text('الأجهزة المسجل منها الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),const SizedBox(height:12),
      if(devices.isEmpty)Text(_tr('لا توجد أجهزة مسجلة')),
      ...devices.map((d)=>ListTile(leading:const Icon(Icons.devices),title:Text(d['device_name']?.toString()??'جهاز'),subtitle:Text('${d['platform']??''} · آخر نشاط: ${d['last_seen_at']??''}'),trailing:IconButton(icon:const Icon(Icons.logout,color:Colors.redAccent),onPressed:()async{try{await Api.request('/api/admin/devices/${Uri.encodeComponent(d['device_id'].toString())}',method:'DELETE',cookie:widget.cookie);devices.remove(d);setSheet((){});}catch(e){if(mounted)ScaffoldMessenger.of(this.context).showSnackBar(SnackBar(content:Text(e.toString())));}}))),
      const SizedBox(height:8),TextButton(onPressed:()=>Navigator.pop(sheet),child:Text(_tr('إغلاق')))
    ])))));
  }
  Future<void> _showLoginEvents() async {
    try {
      final result=await Api.request('/api/admin/login-events',cookie:widget.cookie);
      final events=(result['events'] as List?)??[];
      if(!mounted)return;
      await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(c)=>SafeArea(child:ListView(padding:const EdgeInsets.all(16),shrinkWrap:true,children:[
        const Text('سجل تسجيلات الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),
        if(events.isEmpty)Text(_tr('لا توجد تسجيلات دخول مسجلة')),
        ...events.map((e)=>ListTile(leading:const Icon(Icons.login),title:Text(e['email']?.toString()??''),subtitle:Text('${e['device_name']??''} · ${e['platform']??''} · ${e['created_at']??''}')))
      ])));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}
  }
  Widget _stat(String label,int value,IconData icon)=>Card(child:Padding(padding:const EdgeInsets.all(18),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:const Color(0xFFD6AE6D)),const SizedBox(height:12),Text('$value',style:const TextStyle(fontSize:28,fontWeight:FontWeight.bold)),Text(label,style:const TextStyle(color:Colors.white60))])));
  Future<void> _setPin() async {
    final length=await showModalBottomSheet<int>(context:context,builder:(c)=>SafeArea(child:Column(mainAxisSize:MainAxisSize.min,children:[for(final n in [4,6,8])ListTile(title:Text(_tr('$n أرقام')),onTap:()=>Navigator.pop(c,n)),ListTile(title:Text(_tr('إلغاء القفل')),onTap:()=>Navigator.pop(c,0))])));
    if(!mounted)return;
    if(length==null)return;
    if(length==0){await storage.delete(key:'app_pin');if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إيقاف PIN'))));return;}
    final ctrl=TextEditingController();
    final pin=await showDialog<String>(context:context,builder:(c)=>AlertDialog(title:Text(_tr('إنشاء PIN من $length أرقام')),content:TextField(controller:ctrl,keyboardType:TextInputType.number,maxLength:length,obscureText:true,decoration:const InputDecoration(hintText:'PIN')),actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,ctrl.text),child:Text(_tr('حفظ')))]));
    if(pin!=null&&RegExp(r'^[0-9]{' + length.toString() + r'}$').hasMatch(pin)){await storage.write(key:'app_pin',value:pin);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم حفظ PIN بأمان على الجهاز'))));}
  }
}).hasMatch(ar))return ar.replaceAll('جهاز مسجل','registered device(s)');
    return const <String,String>{"التحليل المالي":"Financial analytics","الإيرادات المحصلة فعليًا والمصروفات المسجلة وصافي الربح مقارنة بالشهر السابق.":"Collected revenue, recorded expenses, and net profit compared with the previous month.","الإيرادات":"Revenue","المصروفات":"Expenses","صافي الربح":"Net profit","السجل الشهري":"Monthly ledger","مصروف":"Expense","إيرادات: ":"Revenue: ","مصروفات: ":"Expenses: ","صافي الربح: ":"Net profit: ","آخر الحركات":"Recent transactions","حركة مالية":"Financial transaction","هامش الربح":"Profit margin","من إجمالي الإيرادات":"of total revenue","تسجيل مصروف":"Record expense","القيمة بالجنيه":"Amount in EGP","وصف المصروف":"Expense description","إلغاء":"Cancel","حفظ":"Save","زائر":"Visitor","بدون بريد":"No email","لا توجد متاجر نشطة لبدء محادثة معها.":"No active stores are available to start a conversation.","رسالة من إدارة المنصة":"Message from platform administration","اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.":"Enter a subject and a message of at least 5 characters.","تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.":"The first message was sent and the conversation is now available in the customer account.","محادثة":"Conversation","محادثة العميل":"Customer conversation","الإدارة":"Admin","العميل":"Customer","اكتب رد الإدارة":"Write an admin reply","إغلاق":"Close","إرسال الرد":"Send reply","إنهاء المحادثة":"Close conversation","المساعد":"Assistant","المتاجر":"Stores","الطلبات":"Orders","حسابات المتاجر":"Store accounts","التجربة":"Trial","تم تغيير الباقة وتحديث السعر والثيم":"Plan, price, and theme updated","طلبات تغيير الباقة":"Plan change requests","لا توجد طلبات تغيير باقة":"No plan change requests","حالة الطلب: ":"Request status: ","الدفع: ":"Payment: ","غير مطلوب/غير مسجل":"Not required / not recorded","موافقة":"Approve","رفض":"Reject","طلبات التجديد":"Renewal requests","لا توجد طلبات تجديد":"No renewal requests","جنيه":"EGP","لا توجد عمليات دفع":"No payment transactions","طلب":"Request","تم التحقق من الدفع":"Payment verified","بانتظار التحقق من الدفع":"Awaiting payment verification","لم يُنشأ بعد":"Not created yet","تمت الموافقة على تغيير الباقة":"Plan change approved","تم رفض طلب تغيير الباقة":"Plan change request rejected","تم اعتماد التجديد":"Renewal approved","تم رفض التجديد":"Renewal rejected","الإشعارات والنشاط":"Notifications and activity","لا توجد أنشطة مسجلة حاليًا":"No activity recorded yet","نشاط جديد":"New activity","خصص شكل KHOFASH ADMIN من مكان واحد. الاختيارات محفوظة على هذا الجهاز.":"Customize KHOFASH ADMIN in one place. Your choices are saved on this device.","اختيار الثيم":"Choose theme","6 ثيمات مختلفة مع معاينة مباشرة.":"Six themes with live preview.","اختيار أيقونة الواجهة":"Choose app icon","اختار الرمز اللي يظهر داخل التطبيق بجوار اسمه.":"Choose the emblem shown beside the app name.","يتوفر تحديث جديد":"A new update is available","فحص تحديثات التطبيق":"Check for app updates","جاري فحص الإصدار...":"Checking version...","الإصدار ":"Version ","اضغط لعرض طريقة التحديث":"Tap to view update instructions","الإصدار الحالي ":"Current version ","تحديث":"Update","فحص":"Check","لغة التطبيق":"App language","العربية":"Arabic","موقع العملاء الرئيسي":"Main customer website","قفل التطبيق برقم PIN":"Lock app with PIN","اختيار 4 أو 6 أو 8 أرقام":"Choose 4, 6, or 8 digits","الأجهزة المسجل منها الدخول":"Signed-in devices","جهاز مسجل":"registered device(s)","سجل تسجيلات الدخول":"Login history","عرض آخر نشاط دخول للإدارة":"View recent admin sign-in activity","الإشعارات":"Notifications","الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.":"In-app notifications work while the app is open; background notifications require APNs configuration.","تسجيل الخروج":"Sign out","لا توجد أجهزة مسجلة":"No registered devices","جهاز":"Device","آخر نشاط: ":"Last activity: ","لا توجد تسجيلات دخول مسجلة":"No login records","أرقام":"digits","إلغاء القفل":"Disable lock","تم إيقاف PIN":"PIN disabled","إنشاء PIN من ":"Create PIN with ","تم حفظ PIN بأمان على الجهاز":"PIN securely saved on this device"}[ar]??ar;
  }
  String _tx(String ar,String en)=>english?en:ar;
  Future<void> _restoreLanguage() async {final saved=await storage.read(key:'app_language');if(mounted)setState(()=>english=saved=='en');}
  Future<void> _toggleLanguage() async {setState(()=>english=!english);await storage.write(key:'app_language',value:english?'en':'ar');}
  Future<void> checkForAppUpdate({bool silent=false}) async {
    if(updateChecking)return;
    if(mounted)setState(()=>updateChecking=true);
    try{
      final manifestUri=Uri.parse('$apiBase/admin-app-update.json').replace(queryParameters:{
        'check':DateTime.now().millisecondsSinceEpoch.toString(),
      });
      final response=await http.get(manifestUri,headers:{
        'Cache-Control':'no-cache, no-store, max-age=0',
        'Pragma':'no-cache',
      }).timeout(const Duration(seconds:12));
      if(response.statusCode!=200)throw Exception('تعذر فحص التحديثات (HTTP ${response.statusCode})');
      final data=jsonDecode(response.body) as Map<String,dynamic>;
      final latest=(data['latest_version']??'1.0.0').toString();
      final current=appVersion;
      final available=_isNewerVersion(latest,current);
      if(!mounted)return;
      setState((){
        updateAvailable=available;
        updateVersion=latest;
        updateNotes=(data['release_notes']??'').toString();
        windowsUpdateUrl=(data['windows_url']??'').toString();
        iosUpdateUrl=(data['ios_url']??'').toString();
      });
      if(!silent){
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(available?'يتوفر تحديث جديد: $latest':'أنت تستخدم أحدث إصدار ($current)')));
      }
    }catch(e){
      if(!silent&&mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('تعذر فحص التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }finally{if(mounted)setState(()=>updateChecking=false);}
  }
  bool _isNewerVersion(String latest,String current){
    List<int> parts(String value)=>value.split(RegExp(r'[^0-9]+')).where((x)=>x.isNotEmpty).map((x)=>int.tryParse(x)??0).toList();
    final a=parts(latest),b=parts(current);
    for(var i=0;i<(a.length>b.length?a.length:b.length);i++){
      final x=i<a.length?a[i]:0,y=i<b.length?b[i]:0;
      if(x!=y)return x>y;
    }
    return false;
  }
  Future<void> openAppUpdate() async {
    await checkForAppUpdate(silent:true);
    if(!mounted)return;
    if(!updateAvailable){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('أنت تستخدم أحدث إصدار من التطبيق.'))));
      return;
    }
    if(Platform.isWindows){
      await _downloadAndInstallWindowsUpdate();
      return;
    }
    if(Platform.isIOS){
      if(!mounted)return;
      showDialog<void>(context:context,builder:(c)=>AlertDialog(
        title:Text(_tr('تحديث التطبيق متاح')),
        content:Text('الإصدار ${updateVersion??''} متاح. سيتم تثبيت تحديثات iPhone من خلال TestFlight أو App Store بعد نشر النسخة الموقّعة هناك.\\n\\n${updateNotes??''}'),
        actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('حسنًا')))],
      ));
    }
  }

  Future<void> _downloadAndInstallWindowsUpdate() async {
    final target=windowsUpdateUrl??'';
    final uri=Uri.tryParse(target);
    if(uri==null||uri.scheme!='https'||uri.host!='github.com'){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('رابط تحديث Windows غير صالح أو غير آمن.'))));
      return;
    }
    final messenger=ScaffoldMessenger.of(context);
    messenger.showSnackBar(SnackBar(content:Text(_tr('جاري تنزيل التحديث... لا تغلق التطبيق.'))));
    try{
      final response=await http.get(uri).timeout(const Duration(minutes:5));
      if(response.statusCode!=200||response.bodyBytes.length<1000000){
        throw Exception('تعذر تنزيل ملف التحديث (HTTP ${response.statusCode}).');
      }
      final temp=await Directory.systemTemp.createTemp('khofash_update_');
      final archive=File('${temp.path}\\khofash-update.zip');
      await archive.writeAsBytes(response.bodyBytes,flush:true);
      final installDir=File(Platform.resolvedExecutable).parent.path;
      final exeName=Platform.resolvedExecutable.split(Platform.pathSeparator).last;
      final script=File('${temp.path}\\install-update.ps1');
      await script.writeAsString(r'''
param([int]$ProcessId,[string]$Archive,[string]$InstallDir,[string]$ExeName,[string]$WorkDir)
$ErrorActionPreference = 'Stop'
try {
  $p = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
  if ($p) { $p.WaitForExit() }
  $extract = Join-Path $WorkDir 'expanded'
  New-Item -ItemType Directory -Force -Path $extract | Out-Null
  Expand-Archive -LiteralPath $Archive -DestinationPath $extract -Force
  $files = Get-ChildItem -LiteralPath $extract -Force
  if (-not ($files | Where-Object { $_.Name -eq $ExeName })) { throw 'Update package does not contain the application executable.' }
  & robocopy $extract $InstallDir /E /R:2 /W:1 /NFL /NDL /NJH /NJS
  if ($LASTEXITCODE -gt 7) { throw "File replacement failed (robocopy $LASTEXITCODE)." }
  Start-Process -FilePath (Join-Path $InstallDir $ExeName) -WorkingDirectory $InstallDir
  Remove-Item -LiteralPath $WorkDir -Recurse -Force -ErrorAction SilentlyContinue
} catch {
  $_ | Out-File -FilePath (Join-Path $WorkDir 'update-error.txt') -Encoding utf8
}
''',flush:true);
      await Process.start('powershell.exe',[
        '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script.path,
        '-ProcessId',pid.toString(),'-Archive',archive.path,'-InstallDir',installDir,
        '-ExeName',exeName,'-WorkDir',temp.path
      ],mode:ProcessStartMode.detached);
      exit(0);
    }catch(e){
      if(mounted)messenger.showSnackBar(SnackBar(content:Text('فشل تثبيت التحديث: ${e.toString().replaceFirst('Exception: ','')}')));
    }
  }
  Future<void> _pollNotifications() async {try{final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);final chatResult=await Api.request('/api/admin/chat',cookie:widget.cookie);if(mounted)setState(()=>chats=(chatResult['chats'] as List?)??[]);final fresh=(n['notifications'] as List?)??[];if(!notificationsPrimed){seenNotificationIds.addAll(fresh.map((x)=>x['id'].toString()));notificationsPrimed=true;}else{final unseen=fresh.where((x)=>!seenNotificationIds.contains(x['id'].toString())).toList();seenNotificationIds.addAll(unseen.map((x)=>x['id'].toString()));if(unseen.isNotEmpty&&mounted){setState(()=>notifications=fresh);final item=unseen.first;ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('${item['title']??'إشعار جديد'} · ${item['store_name']??''}')));}}}catch(_){}}
  Future<void> load() async {
    setState(() { busy=true; error=null; });
    try {
      final s=await Api.request('/api/admin/stores',cookie:widget.cookie);
      final p=await Api.request('/api/admin/plan-requests',cookie:widget.cookie);
      final n=await Api.request('/api/admin/notifications',cookie:widget.cookie);
      final d=await Api.request('/api/admin/devices',cookie:widget.cookie);
      final r=await Api.request('/api/admin/renewals',cookie:widget.cookie);
      final f=await Api.request('/api/admin/finance',cookie:widget.cookie);
      final c=await Api.request('/api/admin/chat',cookie:widget.cookie);
      final st=await Api.request('/api/admin/support',cookie:widget.cookie);
      stores=(s['stores'] as List?)??[];
      requests=(p['payment_intents'] as List?)??[];
      planRequests=(p['requests'] as List?)??[];
      renewals=(r['requests'] as List?)??[];
      notifications=(n['notifications'] as List?)??[];
      devices=(d['devices'] as List?)??[];
      financeSummary=Map<String,dynamic>.from(f['summary']??{});
      financeMonthly=(f['monthly'] as List?)??[];
      financeEntries=(f['entries'] as List?)??[];
      chats=(c['chats'] as List?)??[];
      supportTickets=(st['tickets'] as List?)??[];
      if(!notificationsPrimed){seenNotificationIds.addAll(notifications.map((x)=>x['id'].toString()));notificationsPrimed=true;}
    }catch(e){error=e.toString().replaceFirst('Exception: ','');}
    if(mounted)setState(()=>busy=false);
  }
  @override Widget build(BuildContext context){
    final pages=[_overview(),_finance(),_chatInbox(),_requests(),_notifications(),_settings()];
    return Directionality(textDirection:english?TextDirection.ltr:TextDirection.rtl,child:Scaffold(
      appBar:AppBar(title:Row(mainAxisSize:MainAxisSize.min,children:[Container(width:38,height:38,decoration:BoxDecoration(shape:BoxShape.circle,color:themePresets[selectedThemeIndex.value].surface,border:Border.all(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.65))),child:Icon(Icons.bolt,color:themePresets[selectedThemeIndex.value].accent,size:29)),const SizedBox(width:9),const Flexible(child:Text('KHOFASH ADMIN',overflow:TextOverflow.ellipsis,style:TextStyle(fontWeight:FontWeight.w900,letterSpacing:1.1)))]),actions:[IconButton(tooltip:_tx('محادثات العملاء','Customer chats'),onPressed:()=>setState(()=>tab=2),icon:Badge(isLabelVisible:chats.isNotEmpty,label:Text('${chats.length}'),child:const Icon(Icons.forum_outlined))),IconButton(tooltip:_tx('تغيير اللغة','Change language'),onPressed:_toggleLanguage,icon:Text(english?'ع':'EN',style:const TextStyle(fontWeight:FontWeight.w900))),if(updateAvailable)IconButton(tooltip:_tr('تحديث التطبيق متاح'),onPressed:openAppUpdate,icon:const Icon(Icons.system_update_alt,color:Colors.lightGreenAccent)),IconButton(tooltip:_tr('فحص تحديث التطبيق'),onPressed:()=>checkForAppUpdate(),icon:const Icon(Icons.update)),IconButton(tooltip:_tr('الإعدادات'),onPressed:()=>setState(()=>tab=5),icon:const Icon(Icons.settings_outlined)),IconButton(tooltip:_tr('تحديث البيانات'),onPressed:load,icon:const Icon(Icons.refresh))]),
      body:SafeArea(child:LayoutBuilder(builder:(context,constraints){
        if(busy)return const Center(child:CircularProgressIndicator());
        if(error!=null)return Center(child:Padding(padding:const EdgeInsets.all(20),child:Text(error!,textAlign:TextAlign.center)));
        final content=Stack(children:[const Positioned.fill(child:_LightningBackdrop()),Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:1180),child:pages[tab]))]);
        if(constraints.maxWidth<900)return content;
        return Row(children:[
          NavigationRail(
            backgroundColor:themePresets[selectedThemeIndex.value].surface,
            selectedIndex:tab,
            onDestinationSelected:(v)=>setState(()=>tab=v),
            labelType:NavigationRailLabelType.all,
            destinations:[
              NavigationRailDestination(icon:Icon(Icons.dashboard_outlined),label:Text(_tx('الرئيسية','Home'))),
              NavigationRailDestination(icon:Icon(Icons.insights_outlined),label:Text(_tx('التحليل','Analytics'))),
              NavigationRailDestination(icon:Icon(Icons.forum_outlined),label:Text(_tx('الشات','Chats'))),
              NavigationRailDestination(icon:Icon(Icons.receipt_long_outlined),label:Text(_tx('الطلبات','Requests'))),
              NavigationRailDestination(icon:Icon(Icons.notifications_outlined),label:Text(_tx('الإشعارات','Alerts'))),
              NavigationRailDestination(icon:Icon(Icons.settings_outlined),label:Text(_tx('الإعدادات','Settings'))),
            ],
          ),
          const VerticalDivider(width:1),
          Expanded(child:content),
        ]);
      })),
      bottomNavigationBar:MediaQuery.of(context).size.width<900?NavigationBar(selectedIndex:tab,onDestinationSelected:(v)=>setState(()=>tab=v),destinations:[
        NavigationDestination(icon:Icon(Icons.dashboard_outlined),label:_tx('الرئيسية','Home')),
        NavigationDestination(icon:Icon(Icons.insights_outlined),label:_tx('التحليل','Analytics')),
        NavigationDestination(icon:Icon(Icons.forum_outlined),label:_tx('الشات','Chats')),
        NavigationDestination(icon:Icon(Icons.receipt_long_outlined),label:_tx('الطلبات','Requests')),
        NavigationDestination(icon:Icon(Icons.notifications_outlined),label:_tx('الإشعارات','Alerts')),
        NavigationDestination(icon:Icon(Icons.settings_outlined),label:_tx('الإعدادات','Settings')),
      ]):null,
    ));
  }

  String _money(dynamic value)=>(english?'EGP ':'ج.م ')+(double.tryParse(value?.toString()??'0')??0).toStringAsFixed(0);
  String _trend(dynamic value){final n=double.tryParse(value?.toString()??'');if(n==null)return _tr('لا توجد مقارنة');return (n>=0?'↑ ':'↓ ')+n.abs().toStringAsFixed(1)+'%';}
  Widget _finance()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('التحليل المالي',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),
    const Text('الإيرادات المحصلة فعليًا والمصروفات المسجلة وصافي الربح مقارنة بالشهر السابق.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Wrap(spacing:10,runSpacing:10,children:[
      _financeStat('الإيرادات',financeSummary['revenue'],_trend(financeSummary['revenue_change_pct']),Icons.south_west),
      _financeStat('المصروفات',financeSummary['expenses'],_trend(financeSummary['expense_change_pct']),Icons.north_east),
      _financeStat('صافي الربح',financeSummary['profit'],_trend(financeSummary['profit_change_pct']),Icons.account_balance_wallet_outlined),
      _marginStat(),
    ]),
    const SizedBox(height:18),
    Row(mainAxisAlignment:MainAxisAlignment.spaceBetween,children:[const Text('السجل الشهري',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),FilledButton.tonalIcon(onPressed:_addExpense,icon:const Icon(Icons.add),label:Text(_tr('مصروف')))]),
    ...financeMonthly.map((m){final rev=double.tryParse(m['revenue'].toString())??0,exp=double.tryParse(m['expenses'].toString())??0,profit=rev-exp,maxv=[rev,exp,profit.abs(),1.0].reduce((a,b)=>a>b?a:b);return Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(m['month']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.bold)),
      Text(_tr('إيرادات: ')+_money(rev)),LinearProgressIndicator(value:(rev/maxv).clamp(0,1),minHeight:7),
      Text(_tr('مصروفات: ')+_money(exp)),LinearProgressIndicator(value:(exp/maxv).clamp(0,1),minHeight:7),
      Text(_tr('صافي الربح: ')+_money(profit),style:TextStyle(fontWeight:FontWeight.bold,color:profit>=0?Colors.greenAccent:Colors.redAccent)),
    ])));}),
    const SizedBox(height:12),const Text('آخر الحركات',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...financeEntries.take(35).map((e)=>ListTile(dense:true,leading:Icon(e['source_type']=='expense'?Icons.remove_circle_outline:Icons.add_circle_outline,color:e['source_type']=='expense'?Colors.redAccent:Colors.greenAccent),title:Text(e['description']?.toString()??_tr('حركة مالية')),subtitle:Text((e['created_at']??'').toString()+' · '+(e['category']??e['source_type']??'').toString()),trailing:Text((e['source_type']=='expense'?'-':'+')+_money(e['amount_egp'])))),
  ]));
  Widget _financeStat(String title,dynamic value,String note,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:themePresets[selectedThemeIndex.value].accent),Text(title,style:const TextStyle(color:Colors.white60)),Text(_money(value),style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(note,style:const TextStyle(fontSize:11,color:Colors.white60))]))));
  Widget _marginStat(){
    final value=double.tryParse(financeSummary['profit_margin_pct']?.toString()??'');
    final shown=value==null?'—':value.toStringAsFixed(1)+'%';
    return SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[const Icon(Icons.percent,color:Color(0xFFD6AE6D)),const Text('هامش الربح',style:TextStyle(color:Colors.white60)),Text(shown,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),const Text('من إجمالي الإيرادات',style:TextStyle(fontSize:11,color:Colors.white60))]))));
  }
  Future<void> _addExpense() async {
    final amount=TextEditingController(),description=TextEditingController();String category='تشغيل';
    final ok=await showDialog<bool>(context:context,builder:(c)=>StatefulBuilder(builder:(c,setDialog)=>AlertDialog(title:Text(_tr('تسجيل مصروف')),content:Column(mainAxisSize:MainAxisSize.min,children:[
      TextField(controller:amount,keyboardType:const TextInputType.numberWithOptions(decimal:true),decoration:InputDecoration(labelText:_tr('القيمة بالجنيه'))),
      DropdownButtonFormField<String>(initialValue:category,items:const ['استضافة وخدمات','تسويق وإعلانات','عمولات ورسوم','تشغيل','أخرى'].map((x)=>DropdownMenuItem(value:x,child:Text(x))).toList(),onChanged:(v)=>setDialog(()=>category=v??'تشغيل')),
      TextField(controller:description,decoration:InputDecoration(labelText:_tr('وصف المصروف'))),
    ]),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,true),child:Text(_tr('حفظ')))])));
    if(ok!=true)return;
    try{await Api.request('/api/admin/finance',method:'POST',body:{'amount_egp':double.tryParse(amount.text),'category':category,'description':description.text},cookie:widget.cookie);await load();}
    catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Widget _chatInbox()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Row(children:[
      Expanded(child:Text(_tx('محادثات العملاء','Customer conversations'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold))),
      FilledButton.icon(onPressed:_startCustomerConversation,icon:const Icon(Icons.add_comment_outlined),label:Text(_tx('ابدأ محادثة','Start chat'))),
    ]),
    const SizedBox(height:8),
    Text(_tx('تقدر ترد على رسائل العملاء أو تبدأ محادثة جديدة من طرف الإدارة.','Reply to customer messages or start a new conversation as admin.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Text(_tx('رسائل زوار الموقع','Website visitor chats'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(chats.isEmpty)Text(_tx('لا توجد محادثات زوار حتى الآن.','No visitor chats yet.')),
    ...chats.map((c)=>Card(child:ListTile(leading:Icon(c['needs_human']==1?Icons.priority_high:Icons.chat_bubble_outline,color:c['needs_human']==1?Colors.orangeAccent:themePresets[selectedThemeIndex.value].accent),title:Text(c['guest_name']?.toString()??_tr('زائر')),subtitle:Text((c['guest_email']??_tr('بدون بريد')).toString()+' · '+(c['last_message']??'').toString(),maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(c['status']?.toString()??''),onTap:()=>_openChat(c)))),
    const SizedBox(height:18),
    Text(_tx('محادثات بدأتها الإدارة','Admin-initiated conversations'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(supportTickets.isEmpty)Text(_tx('لم تبدأ أي محادثات مع العملاء بعد.','No admin-initiated conversations yet.')),
    ...supportTickets.map((t)=>Card(child:ListTile(leading:const Icon(Icons.mark_chat_unread_outlined,color:Color(0xFF69D8FF)),title:Text('${t['subject']??_tr('محادثة')} · ${t['store_name']??''}'),subtitle:Text('${t['owner_email']??''} · ${t['last_message']??''}',maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(t['status']?.toString()??''),onTap:()=>_openSupportConversation(t)))),
  ]));
  Future<void> _startCustomerConversation() async {
    if(stores.isEmpty){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('لا توجد متاجر نشطة لبدء محادثة معها.'))));return;}
    String selected=stores.first['store_id'].toString();
    final subject=TextEditingController(text:_tr('رسالة من إدارة المنصة'));
    final message=TextEditingController();
    bool sending=false;
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('ابدأ محادثة مع عميل','Start a customer conversation')),
      content:SizedBox(width:480,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        DropdownButtonFormField<String>(value:selected,decoration:InputDecoration(labelText:_tx('اختار المتجر / العميل','Select store / customer')),items:stores.map((st)=>DropdownMenuItem<String>(value:st['store_id'].toString(),child:Text('${st['store_name']??_tr('متجر')} · ${st['owner_email']??''}',overflow:TextOverflow.ellipsis))).toList(),onChanged:(v){if(v!=null)setDialog(()=>selected=v);}),
        const SizedBox(height:10),
        TextField(controller:subject,decoration:InputDecoration(labelText:_tx('عنوان المحادثة','Conversation subject'))),
        const SizedBox(height:10),
        TextField(controller:message,minLines:3,maxLines:5,decoration:InputDecoration(labelText:_tx('اكتب أول رسالة للعميل','Write your first message'))),
      ]))),
      actions:[
        TextButton(onPressed:sending?null:()=>Navigator.pop(dialog),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:sending?null:()async{
          if(message.text.trim().length<5||subject.text.trim().length<4){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.'))));return;}
          setDialog(()=>sending=true);
          try{
            await Api.request('/api/admin/support',method:'POST',body:{'store_id':selected,'subject':subject.text.trim(),'message':message.text.trim()},cookie:widget.cookie);
            if(dialog.mounted)Navigator.pop(dialog);
            await load();
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.'))));
          }catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },child:Text(sending?_tx('جاري الإرسال...','Sending...'):_tx('إرسال وبدء المحادثة','Send and start chat'))),
      ],
    )));
    subject.dispose();message.dispose();
  }
  Future<void> _openSupportConversation(dynamic ticket) async {
    final path='/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}';
    final input=TextEditingController();
    Timer? timer;
    var messages=<dynamic>[];
    var status=ticket['status']?.toString()??'open';
    try{
      final initial=await Api.request(path,cookie:widget.cookie);
      messages=(initial['messages'] as List?)??[];
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));input.dispose();return;}
    if(!mounted){input.dispose();return;}
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog){
      timer??=Timer.periodic(const Duration(seconds:5),(_)async{try{final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);}catch(_){}});
      return AlertDialog(title:Text(ticket['subject']?.toString()??_tr('محادثة العميل')),content:SizedBox(width:520,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        Text('${ticket['store_name']??''} · ${ticket['owner_email']??''}',style:const TextStyle(color:Colors.white60,fontSize:12)),
        for(final m in messages)ListTile(dense:true,title:Text(m['sender_type']=='admin'?_tr('الإدارة'):_tr('العميل')),subtitle:Text(m['message']?.toString()??'')),
        TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
      ]))),actions:[
        TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
        FilledButton(onPressed:()async{final msg=input.text.trim();if(msg.length<2)return;try{await Api.request(path,method:'PATCH',body:{'message':msg},cookie:widget.cookie);input.clear();final fresh=await Api.request(path,cookie:widget.cookie);if(dialog.mounted)setDialog(()=>messages=(fresh['messages'] as List?)??[]);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إرسال الرد'))),
        TextButton(onPressed:()async{try{await Api.request(path,method:'PATCH',body:{'status':'resolved'},cookie:widget.cookie);if(dialog.mounted)Navigator.pop(dialog);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},child:Text(_tr('إنهاء المحادثة'))),
      ]);
    }));
    timer?.cancel();input.dispose();
  }
  Future<void> _openChat(dynamic chat) async {
    final data=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
    if(!mounted)return;
    var messages=(data['messages'] as List?)??[];
    final input=TextEditingController();
    Timer? chatTimer;
    await showDialog<void>(
      context:context,
      builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialogState){
        chatTimer ??= Timer.periodic(const Duration(seconds:5),(_)async{
          try{
            final fresh=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
            if(dialog.mounted)setDialogState(()=>messages=(fresh['messages'] as List?)??[]);
          }catch(_){}
        });
        return AlertDialog(
        title:Text(chat['guest_name']?.toString()??_tr('محادثة العميل')),
        content:SizedBox(
          width:520,
          child:SingleChildScrollView(
            child:Column(
              mainAxisSize:MainAxisSize.min,
              children:[
                for(final m in messages)
                  ListTile(
                    dense:true,
                    title:Text(m['sender_type']=='admin'?_tr('الإدارة'):m['sender_type']=='assistant'?_tr('المساعد'):_tr('العميل')),
                    subtitle:Text(m['message']?.toString()??''),
                  ),
                TextField(controller:input,minLines:1,maxLines:3,decoration:InputDecoration(hintText:_tr('اكتب رد الإدارة'))),
              ],
            ),
          ),
        ),
        actions:[
          TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tr('إغلاق'))),
          FilledButton(
            onPressed:()async{
              final message=input.text.trim();
              if(message.length<2)return;
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'message':message},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إرسال الرد')),
          ),
          TextButton(
            onPressed:()async{
              try{
                await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'status':'resolved'},cookie:widget.cookie);
                if(mounted)Navigator.pop(dialog);
                await load();
              }catch(e){
                if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));
              }
            },
            child:Text(_tr('إنهاء المحادثة')),
          ),
        ],
      );
      }),
    );
    chatTimer?.cancel();
    input.dispose();
  }

  Widget _overview()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('نظرة عامة','Overview'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    Row(children:[Expanded(child:_stat('المتاجر',stores.length,Icons.storefront)),const SizedBox(width:12),Expanded(child:_stat('الطلبات',requests.length,Icons.notifications_active_outlined))]),
    const SizedBox(height:18),const Text('حسابات المتاجر',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...stores.take(30).map((s)=>Card(child:ListTile(title:Text('${s['store_name']??_tr('متجر')}'),subtitle:Text('${s['owner_email']??''}'),trailing:PopupMenuButton<String>(initialValue:s['plan']?.toString(),onSelected:(v)=>_changePlan(s,v),itemBuilder:(c)=>[PopupMenuItem(value:'free',child:Text(_tr('التجربة'))),PopupMenuItem(value:'starter',child:Text('Starter')),PopupMenuItem(value:'pro',child:Text('Pro')),PopupMenuItem(value:'business',child:Text('Business'))],child:Chip(label:Text('${s['plan']??''}'))))))
  ]));
  Future<void> _changePlan(dynamic store,String plan) async {
    if(store['plan']==plan)return;
    try {
      await Api.request('/api/admin/${Uri.encodeComponent(store['store_id'].toString())}',method:'PATCH',body:{'plan':plan},cookie:widget.cookie);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم تغيير الباقة وتحديث السعر والثيم'))));
      await load();
    } catch(e) { if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ','')))); }
  }
  Widget _requests()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('الطلبات والمدفوعات','Requests & payments'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    const Text('طلبات تغيير الباقة',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(planRequests.isEmpty)Text(_tr('لا توجد طلبات تغيير باقة')),
    ...planRequests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:const Icon(Icons.workspace_premium_outlined,color:Color(0xFFD6AE6D)),title:Text('${r['display_requested_plan']??r['requested_plan']??_tr('باقة')} · ${r['store_name']??''}'),subtitle:Text('${r['owner_email']??''} · ${_tr('حالة الطلب: ')}${r['status']??''} · ${_tr('الدفع: ')}${r['payment_status']??_tr('غير مطلوب/غير مسجل')}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewPlan(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),const Text('طلبات التجديد',style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(renewals.isEmpty)Text(_tr('لا توجد طلبات تجديد')),
    ...renewals.take(50).map((r)=>Card(child:ListTile(leading:const Icon(Icons.autorenew,color:Color(0xFFD6AE6D)),title:Text('${r['store_name']??_tr('متجر')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['owner_email']??''} · ${r['status']??''}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewRenewal(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_tr('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_tr('رفض')))]):Text(r['status']?.toString()??'')))),
    const SizedBox(height:18),Text(_tx('مراجعة عمليات الدفع','Payment review'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(requests.isEmpty)Text(_tr('لا توجد عمليات دفع')),
    ...requests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:Icon(r['payment_status']=='completed'?Icons.verified:Icons.hourglass_top,color:r['payment_status']=='completed'?Colors.greenAccent:Colors.orangeAccent),title:Text('${r['requested_plan']??_tr('طلب')} · ${r['amount_egp']??0} جنيه'),subtitle:Text('${r['store_name']??''} · ${r['owner_email']??''}\n${r['payment_status']=='completed'?_tr('تم التحقق من الدفع'):_tr('بانتظار التحقق من الدفع')} · ${_tr('حالة الطلب: ')}${r['request_status']??_tr('لم يُنشأ بعد')}'),trailing:r['request_status']=='pending'&&r['payment_status']=='completed'?Wrap(spacing:4,children:[IconButton(tooltip:_tx('موافقة على الباقة','Approve plan'),onPressed:()=>_reviewPlan(r['id'].toString(),'approved'),icon:const Icon(Icons.check_circle,color:Colors.greenAccent)),IconButton(tooltip:_tx('رفض الطلب','Reject request'),onPressed:()=>_reviewPlan(r['id'].toString(),'rejected'),icon:const Icon(Icons.cancel_outlined,color:Colors.redAccent))]):Text(r['payment_status']?.toString()??''))))
  ]));
  Future<void> _reviewPlan(String id,String decision) async {try{await Api.request('/api/admin/plan-requests/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تمت الموافقة على تغيير الباقة':'تم رفض طلب تغيير الباقة')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Future<void> _reviewRenewal(String id,String decision) async {try{await Api.request('/api/admin/renewals/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(decision=='approved'?'تم اعتماد التجديد':'تم رفض التجديد')));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Widget _notifications()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    const Text('الإشعارات والنشاط',style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:12),
    if(notifications.isEmpty)Text(_tr('لا توجد أنشطة مسجلة حاليًا')),
    ...notifications.map((n)=>Card(child:ListTile(leading:Icon(_notificationIcon(n['type']?.toString()??''),color:const Color(0xFFD6AE6D)),title:Text(n['title']?.toString()??'نشاط جديد'),subtitle:Text('${n['store_name']??''} · ${n['detail']??''}'),trailing:Text(n['created_at']?.toString().split(' ').first??''))))
  ]));
  IconData _notificationIcon(String type)=>switch(type){'payment'=>Icons.payments_outlined,'renewal'=>Icons.autorenew,'plan'=>Icons.workspace_premium_outlined,'order'=>Icons.shopping_bag_outlined,'support'=>Icons.support_agent,'login'=>Icons.login,_=>Icons.notifications_outlined};
  Widget _settings()=>ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('إعدادات التطبيق','App settings'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:6),
    const Text('خصص شكل KHOFASH ADMIN من مكان واحد. الاختيارات محفوظة على هذا الجهاز.',style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:16),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.palette_outlined),SizedBox(width:9),Text('اختيار الثيم',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('6 ثيمات مختلفة مع معاينة مباشرة.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:8,runSpacing:8,children:[for(var i=0;i<themePresets.length;i++)ChoiceChip(label:Text(themePresets[i].name),selected:selectedThemeIndex.value==i,avatar:CircleAvatar(radius:7,backgroundColor:themePresets[i].accent),onSelected:(_)=>_saveTheme(i))]),
    ]))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.interests_outlined),SizedBox(width:9),Text('اختيار أيقونة الواجهة',style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),const Text('اختار الرمز اللي يظهر داخل التطبيق بجوار اسمه.',style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:10,runSpacing:10,children:[for(var i=0;i<emblemIcons.length;i++)ChoiceChip(label:Icon(emblemIcons[i]),selected:selectedEmblemIndex.value==i,onSelected:(_)=>_saveEmblem(i))]),
    ]))),
    Card(child:ListTile(
      leading:Icon(updateAvailable?Icons.system_update_alt:Icons.verified_outlined,color:updateAvailable?Colors.lightGreenAccent:Colors.white70),
      title:Text(updateAvailable?'يتوفر تحديث جديد':'فحص تحديثات التطبيق'),
      subtitle:Text(updateChecking?'جاري فحص الإصدار...':updateAvailable?'الإصدار ${updateVersion??''} · اضغط لعرض طريقة التحديث':'الإصدار الحالي $appVersion'),
      trailing:FilledButton.tonal(onPressed:updateChecking?null:()=>updateAvailable?openAppUpdate():checkForAppUpdate(),child:Text(updateAvailable?'تحديث':'فحص')),
      onTap:updateAvailable?openAppUpdate:()=>checkForAppUpdate(),
    )),
    Card(child:ListTile(leading:const Icon(Icons.translate),title:Text(_tx('لغة التطبيق','App language')),subtitle:Text(english?'English':'العربية'),trailing:const Icon(Icons.swap_horiz),onTap:_toggleLanguage)),
     Card(child:ListTile(leading:const Icon(Icons.link),title:Text(_tr('موقع العملاء الرئيسي')),subtitle:const Text(apiBase),trailing:const Icon(Icons.open_in_new),onTap:()=>launchUrl(Uri.parse(apiBase)))),
    Card(child:ListTile(leading:const Icon(Icons.phonelink_lock),title:Text(_tr('قفل التطبيق برقم PIN')),subtitle:Text(_tr('اختيار 4 أو 6 أو 8 أرقام')),onTap:_setPin)),
    Card(child:ListTile(leading:const Icon(Icons.devices),title:Text(_tr('الأجهزة المسجل منها الدخول')),subtitle:Text(_tr('${devices.length} جهاز مسجل')),trailing:const Icon(Icons.chevron_right),onTap:_showDevices)),
    Card(child:ListTile(leading:const Icon(Icons.history),title:Text(_tr('سجل تسجيلات الدخول')),subtitle:Text(_tr('عرض آخر نشاط دخول للإدارة')),onTap:_showLoginEvents)),
    Card(child:ListTile(leading:Icon(Icons.notifications_active_outlined),title:Text(_tr('الإشعارات')),subtitle:Text(_tr('الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.')))),
    const SizedBox(height:12),OutlinedButton.icon(onPressed:widget.onLogout,icon:const Icon(Icons.logout),label:Text(_tr('تسجيل الخروج')))
  ]);
  Future<void> _saveTheme(int index) async {selectedThemeIndex.value=index;await storage.write(key:'app_theme_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _saveEmblem(int index) async {selectedEmblemIndex.value=index;await storage.write(key:'app_emblem_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _showDevices() async {
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(sheet)=>StatefulBuilder(builder:(context,setSheet)=>SafeArea(child:Padding(padding:const EdgeInsets.all(16),child:Column(mainAxisSize:MainAxisSize.min,children:[
      const Text('الأجهزة المسجل منها الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),const SizedBox(height:12),
      if(devices.isEmpty)Text(_tr('لا توجد أجهزة مسجلة')),
      ...devices.map((d)=>ListTile(leading:const Icon(Icons.devices),title:Text(d['device_name']?.toString()??'جهاز'),subtitle:Text('${d['platform']??''} · آخر نشاط: ${d['last_seen_at']??''}'),trailing:IconButton(icon:const Icon(Icons.logout,color:Colors.redAccent),onPressed:()async{try{await Api.request('/api/admin/devices/${Uri.encodeComponent(d['device_id'].toString())}',method:'DELETE',cookie:widget.cookie);devices.remove(d);setSheet((){});}catch(e){if(mounted)ScaffoldMessenger.of(this.context).showSnackBar(SnackBar(content:Text(e.toString())));}}))),
      const SizedBox(height:8),TextButton(onPressed:()=>Navigator.pop(sheet),child:Text(_tr('إغلاق')))
    ])))));
  }
  Future<void> _showLoginEvents() async {
    try {
      final result=await Api.request('/api/admin/login-events',cookie:widget.cookie);
      final events=(result['events'] as List?)??[];
      if(!mounted)return;
      await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(c)=>SafeArea(child:ListView(padding:const EdgeInsets.all(16),shrinkWrap:true,children:[
        const Text('سجل تسجيلات الدخول',style:TextStyle(fontSize:20,fontWeight:FontWeight.bold)),
        if(events.isEmpty)Text(_tr('لا توجد تسجيلات دخول مسجلة')),
        ...events.map((e)=>ListTile(leading:const Icon(Icons.login),title:Text(e['email']?.toString()??''),subtitle:Text('${e['device_name']??''} · ${e['platform']??''} · ${e['created_at']??''}')))
      ])));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}
  }
  Widget _stat(String label,int value,IconData icon)=>Card(child:Padding(padding:const EdgeInsets.all(18),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:const Color(0xFFD6AE6D)),const SizedBox(height:12),Text('$value',style:const TextStyle(fontSize:28,fontWeight:FontWeight.bold)),Text(label,style:const TextStyle(color:Colors.white60))])));
  Future<void> _setPin() async {
    final length=await showModalBottomSheet<int>(context:context,builder:(c)=>SafeArea(child:Column(mainAxisSize:MainAxisSize.min,children:[for(final n in [4,6,8])ListTile(title:Text(_tr('$n أرقام')),onTap:()=>Navigator.pop(c,n)),ListTile(title:Text(_tr('إلغاء القفل')),onTap:()=>Navigator.pop(c,0))])));
    if(!mounted)return;
    if(length==null)return;
    if(length==0){await storage.delete(key:'app_pin');if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم إيقاف PIN'))));return;}
    final ctrl=TextEditingController();
    final pin=await showDialog<String>(context:context,builder:(c)=>AlertDialog(title:Text(_tr('إنشاء PIN من $length أرقام')),content:TextField(controller:ctrl,keyboardType:TextInputType.number,maxLength:length,obscureText:true,decoration:const InputDecoration(hintText:'PIN')),actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,ctrl.text),child:Text(_tr('حفظ')))]));
    if(pin!=null&&RegExp(r'^[0-9]{' + length.toString() + r'}$').hasMatch(pin)){await storage.write(key:'app_pin',value:pin);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tr('تم حفظ PIN بأمان على الجهاز'))));}
  }
}