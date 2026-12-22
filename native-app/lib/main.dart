// ignore_for_file: prefer_interpolation_to_compose_strings, empty_catches, use_build_context_synchronously
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';
import 'package:crypto/crypto.dart';
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:file_picker/file_picker.dart';
import 'package:path_provider/path_provider.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:audioplayers/audioplayers.dart';
import 'package:window_manager/window_manager.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:http/http.dart' as http;
import 'package:url_launcher/url_launcher.dart';

const apiBase = 'https://mashro3-saas.pages.dev';
const appVersion = '1.1.53';
const storage = FlutterSecureStorage();


late final AudioPlayer _feedbackPlayer;
late final AudioPlayer _menuPlayer;
late final AudioPlayer _notificationPlayer;
double _menuClickVolume=.18,_successFeedbackVolume=.62,_errorFeedbackVolume=.82,_notificationVolume=.24;
Uint8List buildMenuClickWave(){const rate=22050;const count=2205;final bytes=Uint8List(44+count*2);final h=ByteData.sublistView(bytes);void t(int o,String s){for(var i=0;i<s.length;i++){bytes[o+i]=s.codeUnitAt(i);}}t(0,'RIFF');h.setUint32(4,36+count*2,Endian.little);t(8,'WAVE');t(12,'fmt ');h.setUint32(16,16,Endian.little);h.setUint16(20,1,Endian.little);h.setUint16(22,1,Endian.little);h.setUint32(24,rate,Endian.little);h.setUint32(28,rate*2,Endian.little);h.setUint16(32,2,Endian.little);h.setUint16(34,16,Endian.little);t(36,'data');h.setUint32(40,count*2,Endian.little);for(var i=0;i<count;i++){final x=i/rate;final envelope=math.exp(-42*x);final sample=math.sin(2*math.pi*(1250-2400*x)*x)*envelope*.22;h.setInt16(44+i*2,(sample.clamp(-.9,.9)*32767).round(),Endian.little);}return bytes;}
Uint8List buildNotificationWave() {
  const rate = 22050;
  const count = 7938;
  final bytes = Uint8List(44 + count * 2);
  final header = ByteData.sublistView(bytes);
  void putText(int offset, String value) {
    for (var i = 0; i < value.length; i++) {
      bytes[offset + i] = value.codeUnitAt(i);
    }
  }
  putText(0, 'RIFF');
  header.setUint32(4, 36 + count * 2, Endian.little);
  putText(8, 'WAVE');
  putText(12, 'fmt ');
  header.setUint32(16, 16, Endian.little);
  header.setUint16(20, 1, Endian.little);
  header.setUint16(22, 1, Endian.little);
  header.setUint32(24, rate, Endian.little);
  header.setUint32(28, rate * 2, Endian.little);
  header.setUint16(32, 2, Endian.little);
  header.setUint16(34, 16, Endian.little);
  putText(36, 'data');
  header.setUint32(40, count * 2, Endian.little);
  for (var i = 0; i < count; i++) {
    final t = i / rate;
    final first = t < .18 ? math.sin(2 * math.pi * 880 * t) * math.exp(-15 * t) * .20 : 0.0;
    final second = t >= .13 && t < .36
        ? math.sin(2 * math.pi * 1175 * (t - .13)) * math.exp(-13 * (t - .13)) * .17
        : 0.0;
    final sample = (first + second).clamp(-.9, .9);
    header.setInt16(44 + i * 2, (sample * 32767).round(), Endian.little);
  }
  return bytes;
}

Future<void> _playAudio(
  AudioPlayer player,
  Uint8List wave,
  double volume,
  String label, {
  bool restart = false,
}) async {
  final level = volume.clamp(0.0, 1.0).toDouble();
  if (level <= 0) return;
  try {
    if (restart) await player.stop();
    await player.play(BytesSource(wave), volume: level);
  } catch (error, stackTrace) {
    debugPrint('KHOFASH audio playback failed [$label]: $error');
    debugPrintStack(stackTrace: stackTrace);
  }
}

void _playMenuClick() {
  unawaited(_playAudio(_menuPlayer, buildMenuClickWave(), _menuClickVolume, 'menu click', restart: true));
}

void _playNotification() {
  unawaited(_playAudio(_notificationPlayer, buildNotificationWave(), _notificationVolume, 'notification'));
}

Uint8List buildFeedbackWave(bool success) {
  const rate = 22050;
  final seconds = success ? .48 : .92;
  final count = (rate * seconds).round();
  final bytes = Uint8List(44 + count * 2);
  final header = ByteData.sublistView(bytes);
  void putText(int offset, String value) {
    for (var i = 0; i < value.length; i++) {
      bytes[offset + i] = value.codeUnitAt(i);
    }
  }
  putText(0, 'RIFF');
  header.setUint32(4, 36 + count * 2, Endian.little);
  putText(8, 'WAVE');
  putText(12, 'fmt ');
  header.setUint32(16, 16, Endian.little);
  header.setUint16(20, 1, Endian.little);
  header.setUint16(22, 1, Endian.little);
  header.setUint32(24, rate, Endian.little);
  header.setUint32(28, rate * 2, Endian.little);
  header.setUint16(32, 2, Endian.little);
  header.setUint16(34, 16, Endian.little);
  putText(36, 'data');
  header.setUint32(40, count * 2, Endian.little);
  final random = math.Random(41);
  var filteredNoise = 0.0;
  for (var i = 0; i < count; i++) {
    final t = i / rate;
    double sample;
    if (success) {
      final frequency = t < .19 ? 660.0 : 990.0;
      final localTime = t < .19 ? t : t - .19;
      final envelope = math.min(1.0, localTime / .012).toDouble() *
          math.exp(-(t < .19 ? 8.0 : 5.0) * localTime);
      sample = (math.sin(2 * math.pi * frequency * t) +
              .42 * math.sin(2 * math.pi * frequency * 2 * t)) *
          envelope * .24;
    } else {
      filteredNoise = filteredNoise * .986 +
          (random.nextDouble() * 2 - 1) * .014;
      final rumble = filteredNoise * math.exp(-3.1 * t) * 5.2;
      final crack = t < .035
          ? math.sin(2 * math.pi * (115 - 900 * t) * t) *
              (1 - t / .035) * .32
          : 0.0;
      sample = rumble + crack;
    }
    final clipped = sample.clamp(-.92, .92);
    header.setInt16(44 + i * 2, (clipped * 32767).round(), Endian.little);
  }
  return bytes;
}

void _playFeedback(bool success) {
  unawaited(_playAudio(
    _feedbackPlayer,
    buildFeedbackWave(success),
    success ? _successFeedbackVolume : _errorFeedbackVolume,
    success ? 'success feedback' : 'error feedback',
  ));
}

Future<void> _toggleFullscreen() async {
  if (!Platform.isWindows) return;
  try {
    final current = await windowManager.isFullScreen();
    await windowManager.setFullScreen(!current);
  } catch (_) {}
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  _feedbackPlayer = AudioPlayer();
  _menuPlayer = AudioPlayer();
  _notificationPlayer = AudioPlayer();
  if (Platform.isWindows) {
    await windowManager.ensureInitialized();
  }
  runApp(const KhofashApp());
}

class ThemePreset {
  final String name;
  final Color accent, background, surface;
  const ThemePreset(this.name,this.accent,this.background,this.surface);
}
const themePresets=<ThemePreset>[
  ThemePreset('الذهبي الملكي',Color(0xFFE8BD70),Color(0xFF090807),Color(0xFF1D1912)),
  ThemePreset('البنفسجي السيبراني',Color(0xFFB78CFF),Color(0xFF0B0714),Color(0xFF1C1329)),
  ThemePreset('الأحمر الدموي',Color(0xFFFF657A),Color(0xFF12070B),Color(0xFF241018)),
  ThemePreset('الأخضر',Color(0xFF62D6A4),Color(0xFF06110E),Color(0xFF11231C)),
  ThemePreset('الأزرق الجليدي',Color(0xFF78CFFF),Color(0xFF06101A),Color(0xFF112333)),
  ThemePreset('الوردي',Color(0xFFFF91C8),Color(0xFF140914),Color(0xFF281528)),
];
const emblemIcons=<IconData>[Icons.shield_moon,Icons.nightlight_round,Icons.bolt,Icons.diamond,Icons.auto_awesome,Icons.stars];
final selectedThemeIndex=ValueNotifier<int>(0);
final selectedEmblemIndex=ValueNotifier<int>(0);
final selectedSurfaceOpacity=ValueNotifier<double>(.78);
final backdropRainEnabled=ValueNotifier<bool>(true);
final backdropBatsEnabled=ValueNotifier<bool>(true);
final backdropLightningEnabled=ValueNotifier<bool>(true);
final backdropReducedMotion=ValueNotifier<bool>(false);
final backdropAdaptivePerformance=ValueNotifier<bool>(false);
final backdropRainSpeed=ValueNotifier<double>(1.0);
final backdropBatSpeed=ValueNotifier<double>(1.0);
final customBackdropPath=ValueNotifier<String?>(null);
final selectedBackdropScene=ValueNotifier<int>(0);

class KhofashApp extends StatelessWidget {
  const KhofashApp({super.key});
  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation:Listenable.merge([selectedThemeIndex,selectedSurfaceOpacity]),
    builder:(context,_){
      final index=selectedThemeIndex.value;
      final preset=themePresets[index.clamp(0,themePresets.length-1).toInt()];
      return MaterialApp(
        title:'BAYNZO ADMIN',debugShowCheckedModeBanner:false,
        theme:ThemeData(
          brightness:Brightness.dark,
          scaffoldBackgroundColor:preset.background,
          colorScheme:ColorScheme.fromSeed(seedColor:preset.accent,brightness:Brightness.dark,surface:preset.surface),
          iconTheme:IconThemeData(color:preset.accent),
          iconButtonTheme:IconButtonThemeData(style:ButtonStyle(iconColor:WidgetStatePropertyAll(preset.accent))),
          listTileTheme:ListTileThemeData(iconColor:preset.accent),
          useMaterial3:true,
          cardTheme:CardThemeData(color:preset.surface.withValues(alpha:selectedSurfaceOpacity.value),elevation:12,shadowColor:preset.accent.withValues(alpha:.20),shape:RoundedRectangleBorder(borderRadius:BorderRadius.circular(22))),
          appBarTheme:AppBarTheme(backgroundColor:preset.background,foregroundColor:Colors.white,surfaceTintColor:Colors.transparent,iconTheme:IconThemeData(color:preset.accent),actionsIconTheme:IconThemeData(color:preset.accent)),
          inputDecorationTheme:InputDecorationTheme(filled:true,fillColor:preset.surface,border:OutlineInputBorder(borderRadius:BorderRadius.circular(13))),
        ),

        builder: (context, child) => CallbackShortcuts(
          bindings: <ShortcutActivator, VoidCallback>{
            const SingleActivator(LogicalKeyboardKey.escape): () {
              unawaited(_toggleFullscreen());
            },
          },
          child: Focus(
            autofocus: true,
            child: child ?? const SizedBox.shrink(),
          ),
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


class SupportCallDialog extends StatefulWidget {
  final String ticketId,cookie,mediaType;
  final String? incomingCallId;
  const SupportCallDialog({super.key,required this.ticketId,required this.cookie,required this.mediaType,this.incomingCallId});
  @override State<SupportCallDialog> createState()=>_SupportCallDialogState();
}
class _SupportCallDialogState extends State<SupportCallDialog> {
  RTCPeerConnection? _peer;
  MediaStream? _localStream;
  final RTCVideoRenderer _localRenderer=RTCVideoRenderer(),_remoteRenderer=RTCVideoRenderer();
  Timer? _pollTimer;
  String? _callId;
  String _status='جاري تجهيز المكالمة...';
  bool _starting=true,_connected=false,_muted=false,_cameraOff=false,_remoteSet=false,_closed=false;
  final Set<String> _seenCandidates={};
  final List<RTCIceCandidate> _pendingCandidates=[];
  final List<RTCIceCandidate> _pendingLocal=[];
  String get _path=>'/api/admin/support/${Uri.encodeComponent(widget.ticketId)}/call';
  @override void initState(){super.initState();_callId=widget.incomingCallId;_initialize();}
  Future<void> _initialize() async {
    try{
      await _localRenderer.initialize();await _remoteRenderer.initialize();
      if(widget.incomingCallId!=null){final state=await Api.request(_path,cookie:widget.cookie);final call=state['active_call'];if(call==null||call['id']!=widget.incomingCallId)throw Exception('المكالمة لم تعد متاحة');if(mounted)setState(()=>_status='مكالمة واردة · ${widget.mediaType=='video'?'فيديو':'صوت'}');}
      else{await _startOutgoing();}
    }catch(e){if(mounted)setState(()=>_status=e.toString().replaceFirst('Exception: ',''));}
    if(mounted)setState(()=>_starting=false);
  }
  Future<void> _preparePeer() async {
    final config={'iceServers':[{'urls':'stun:stun.l.google.com:19302'}]};
    _peer=await createPeerConnection(config);
    _peer!.onIceCandidate=(candidate){if(candidate.candidate==null)return;_queueCandidate(candidate);};
    _peer!.onTrack=(event){if(event.streams.isNotEmpty){_remoteRenderer.srcObject=event.streams.first;if(mounted)setState(()=>_connected=true);}};
    _peer!.onConnectionState=(state){if(!mounted)return;if(state==RTCPeerConnectionState.RTCPeerConnectionStateConnected)setState(()=>_connected=true);if(state==RTCPeerConnectionState.RTCPeerConnectionStateFailed)setState(()=>_status='تعذر الاتصال. جرّب شبكة أخرى أو إعداد TURN.');};
    _localStream=await navigator.mediaDevices.getUserMedia({'audio':true,'video':widget.mediaType=='video'?{'facingMode':'user','width':640,'height':480}:false});
    _localRenderer.srcObject=_localStream;
    for(final track in _localStream!.getTracks()){await _peer!.addTrack(track,_localStream!);}
  }
  void _queueCandidate(RTCIceCandidate candidate){if(_callId==null){_pendingLocal.add(candidate);return;}_sendCandidate(candidate);}
  Future<void> _sendCandidate(RTCIceCandidate candidate) async {
    try{await Api.request(_path,method:'POST',cookie:widget.cookie,body:{'action':'candidate','call_id':_callId,'candidate':{'candidate':candidate.candidate,'sdpMid':candidate.sdpMid,'sdpMLineIndex':candidate.sdpMLineIndex}});}catch(_){}
  }
  Future<void> _flushLocalCandidates() async {for(final c in _pendingLocal){await _sendCandidate(c);}_pendingLocal.clear();}
  Future<void> _flushRemoteCandidates() async {if(!_remoteSet||_peer==null)return;for(final c in _pendingCandidates){try{await _peer!.addCandidate(c);}catch(_){}}_pendingCandidates.clear();}
  Future<void> _startOutgoing() async {
    await _preparePeer();
    final offer=await _peer!.createOffer({'offerToReceiveAudio':true,'offerToReceiveVideo':widget.mediaType=='video'});
    await _peer!.setLocalDescription(offer);
    final result=await Api.request(_path,method:'POST',cookie:widget.cookie,body:{'action':'create','media_type':widget.mediaType,'offer_sdp':offer.sdp});
    _callId=result['call_id']?.toString();await _flushLocalCandidates();
    if(mounted)setState(()=>_status='جاري الاتصال بالعميل...');
    _pollTimer=Timer.periodic(const Duration(seconds:1),(_)async=>_poll());
  }
  Future<void> _acceptIncoming() async {
    try{
      await _preparePeer();
      final state=await Api.request(_path,cookie:widget.cookie),call=state['active_call'];
      if(call==null||call['id']!=_callId)throw Exception('المكالمة انتهت');
      await _peer!.setRemoteDescription(RTCSessionDescription(call['offer_sdp']?.toString(),'offer'));_remoteSet=true;
      await _flushRemoteCandidates();
      final answer=await _peer!.createAnswer({'offerToReceiveAudio':true,'offerToReceiveVideo':widget.mediaType=='video'});
      await _peer!.setLocalDescription(answer);
      await Api.request(_path,method:'POST',cookie:widget.cookie,body:{'action':'answer','call_id':_callId,'answer_sdp':answer.sdp});
      await _flushLocalCandidates();
      if(mounted)setState(()=>_status='تم الرد · في انتظار اتصال الطرف الآخر');
      _pollTimer=Timer.periodic(const Duration(seconds:1),(_)async=>_poll());
    }catch(e){if(mounted)setState(()=>_status=e.toString().replaceFirst('Exception: ',''));}
  }
  Future<void> _poll() async {
    if(_closed||_callId==null)return;
    try{
      final state=await Api.request(_path,cookie:widget.cookie),call=state['active_call'];
      if(call==null||call['id']!=_callId){_pollTimer?.cancel();if(mounted)setState(()=>_status='انتهت المكالمة');return;}
      if(call['status']=='declined'||call['status']=='ended'||call['status']=='missed'){_pollTimer?.cancel();if(mounted)setState(()=>_status=call['status']=='declined'?'تم رفض المكالمة':'انتهت المكالمة');return;}
      if(call['answer_sdp']!=null&&call['answer_sdp'].toString().isNotEmpty&&!_remoteSet&&widget.incomingCallId==null){
        await _peer!.setRemoteDescription(RTCSessionDescription(call['answer_sdp'].toString(),'answer'));_remoteSet=true;await _flushRemoteCandidates();if(mounted)setState(()=>_status='المكالمة متصلة');
      }
      for(final raw in (state['candidates'] as List? ?? [])){
        final candidateId=raw['id']?.toString()??'';if(candidateId.isEmpty||!_seenCandidates.add(candidateId))continue;
        try {
          final map=jsonDecode(raw['candidate_json'].toString()) as Map<String,dynamic>;
          final c=RTCIceCandidate(map['candidate']?.toString(),map['sdpMid']?.toString(),map['sdpMLineIndex'] as int?);
          if(_remoteSet) {
            await _peer!.addCandidate(c);
          } else {
            _pendingCandidates.add(c);
          }
        } catch (_) {}
      }
    }catch(e){if(mounted)setState(()=>_status=e.toString().replaceFirst('Exception: ',''));}
  }
  Future<void> _toggleMic() async {final tracks=_localStream?.getAudioTracks()??[];for(final t in tracks){t.enabled=!t.enabled;}_muted=tracks.isNotEmpty?!tracks.first.enabled:false;if(mounted)setState((){});}
  Future<void> _toggleCamera() async {final tracks=_localStream?.getVideoTracks()??[];for(final t in tracks){t.enabled=!t.enabled;}_cameraOff=tracks.isNotEmpty?!tracks.first.enabled:false;if(mounted)setState((){});}
  Future<void> _hangup() async {
    if(_callId!=null){try{await Api.request(_path,method:'POST',cookie:widget.cookie,body:{'action':'end','call_id':_callId});}catch(_){}}
    _pollTimer?.cancel();await _cleanup();if(mounted)Navigator.of(context).pop();
  }
  Future<void> _cleanup() async {
    _closed=true;try{for(final t in _localStream?.getTracks()??[]){await t.stop();}await _localStream?.dispose();await _peer?.close();_remoteRenderer.srcObject=null;_localRenderer.srcObject=null;await _remoteRenderer.dispose();await _localRenderer.dispose();}catch(_){}
  }
  @override void dispose(){_pollTimer?.cancel();unawaited(_cleanup());super.dispose();}
  @override Widget build(BuildContext context){
    final incoming=widget.incomingCallId!=null&&_peer==null;
    return Dialog(child:SizedBox(width:760,height:620,child:Padding(padding:const EdgeInsets.all(18),child:Column(children:[
      Row(children:[Icon(Icons.bolt,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),const SizedBox(width:8),Expanded(child:Text(widget.mediaType=='video'?'مكالمة فيديو':'مكالمة صوتية',style:const TextStyle(fontSize:20,fontWeight:FontWeight.bold))),IconButton(onPressed:_hangup,icon:const Icon(Icons.close))]),
      Text(_status,style:TextStyle(color:_connected?Colors.lightGreenAccent:Colors.white70)),
      const SizedBox(height:12),
      Expanded(child:widget.mediaType=='video'?Stack(children:[
        Positioned.fill(child:ClipRRect(borderRadius:BorderRadius.circular(14),child:RTCVideoView(_remoteRenderer,objectFit:RTCVideoViewObjectFit.RTCVideoViewObjectFitCover))),
        Positioned(right:12,bottom:12,width:150,height:110,child:ClipRRect(borderRadius:BorderRadius.circular(10),child:RTCVideoView(_localRenderer,mirror:true,objectFit:RTCVideoViewObjectFit.RTCVideoViewObjectFitCover))),
      ]):Center(child:Icon(Icons.graphic_eq,color:Theme.of(context).colorScheme.secondary,size:90))),
      const SizedBox(height:12),
      Wrap(spacing:10,children:[
        if(incoming)FilledButton.icon(onPressed:_starting?null:_acceptIncoming,icon:const Icon(Icons.call),label:const Text('رد على المكالمة')),
        IconButton.filled(onPressed:_toggleMic,icon:Icon(_muted?Icons.mic_off:Icons.mic),tooltip:_muted?'تشغيل الميكروفون':'كتم الميكروفون'),
        if(widget.mediaType=='video')IconButton.filled(onPressed:_toggleCamera,icon:Icon(_cameraOff?Icons.videocam_off:Icons.videocam),tooltip:_cameraOff?'تشغيل الكاميرا':'إيقاف الكاميرا'),
        FilledButton.tonalIcon(onPressed:_hangup,icon:const Icon(Icons.call_end),label:const Text('إنهاء المكالمة')),
      ]),
      if(_starting)const Padding(padding:EdgeInsets.only(top:12),child:LinearProgressIndicator()),
      if(_status.contains('TURN'))const Padding(padding:EdgeInsets.only(top:8),child:Text('لضمان الاتصال عبر كل أنواع الشبكات، أضف بيانات TURN في إعدادات الخادم.',style:TextStyle(fontSize:11,color:Colors.orangeAccent))),
    ]))));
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
    final savedEmblem=int.tryParse((await storage.read(key:'app_emblem_index'))??'0')??0;
    _menuClickVolume=double.tryParse((await storage.read(key:'sound_menu_click'))??'.18')??.18;
    _successFeedbackVolume=double.tryParse((await storage.read(key:'sound_success'))??'.62')??.62;
    _errorFeedbackVolume=double.tryParse((await storage.read(key:'sound_error'))??'.82')??.82;
    _notificationVolume=double.tryParse((await storage.read(key:'sound_notification'))??'.24')??.24;
    selectedThemeIndex.value=savedTheme.clamp(0,themePresets.length-1).toInt();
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
  String? error, recoveryMessage; bool english=false;
  @override void initState(){super.initState();_restoreLanguage();}
  Future<void> _restoreLanguage() async {final v=await storage.read(key:'app_language');if(mounted)setState(()=>english=v=='en');}
  String _tx(String ar,String en)=>english?en:ar;
  String _message(String value){
    const labels=<String,String>{
      'تعذر تسجيل الدخول':'Unable to sign in',
      'الخادم لم يُرجع جلسة دخول':'The server did not return a login session',
      'بيانات الدخول غير صحيحة':'The email or password is incorrect',
      'البريد الإلكتروني أو كلمة المرور غير صحيحة':'The email or password is incorrect',
      'الحساب غير موجود':'Account not found',
      'تم إرسال كود التحقق إلى تيليجرام.':'A verification code was sent to Telegram.',
      'تم تحديث بيانات الإدارة. سجّل الدخول من جديد.':'Admin credentials updated. Please sign in again.',
      'تعذر إرسال كود التحقق':'Unable to send the verification code',
      'كود التحقق غير صحيح أو انتهت صلاحيته':'The verification code is invalid or expired',
      'تم تحديث بيانات الدخول':'Login details updated'
    };
    return english?(labels[value]??value):value;
  }
  @override void dispose(){email.dispose();password.dispose();recoveryCode.dispose();recoveryEmail.dispose();recoveryPassword.dispose();super.dispose();}
  Future<void> requestRecoveryCode() async {
    setState(()=>recoveryBusy=true);
    try{final r=await Api.request('/api/admin/auth/recovery/request',method:'POST',body:{});if(!mounted)return;setState(() { recoveryCodeSent=true; recoveryMessage=_message(r['message']?.toString()??'تم إرسال كود التحقق إلى تيليجرام.'); });}
    catch(e){if(mounted)setState(()=>recoveryMessage=_message(e.toString().replaceFirst('Exception: ','')));}
    if(mounted)setState(()=>recoveryBusy=false);
  }
  Future<void> resetAdminCredentials() async {
    setState(()=>recoveryBusy=true);
    try{
      final r=await Api.request('/api/admin/auth/recovery/reset',method:'POST',body:{'code':recoveryCode.text.trim(),'email':recoveryEmail.text.trim(),'password':recoveryPassword.text});
      if(!mounted)return;
      setState(() { email.text=recoveryEmail.text.trim(); password.text=recoveryPassword.text; recoveryVisible=false; recoveryCodeSent=false; recoveryMessage=_message(r['message']?.toString()??'تم تحديث بيانات الإدارة. سجّل الدخول من جديد.'); });
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_message(r['message']?.toString()??'تم تحديث بيانات الإدارة. سجّل الدخول من جديد.'))));
    }catch(e){if(mounted)setState(()=>recoveryMessage=e.toString().replaceFirst('Exception: ',''));}
    if(mounted)setState(()=>recoveryBusy=false);
  }
  Future<void> submit() async {
    setState(() { busy=true; error=null; });

    try {
      await widget.onLogin(email.text.trim(),password.text,remember);
      _playFeedback(true);
    } catch(e) {
      _playFeedback(false);
      setState(()=>error=_message(e.toString().replaceFirst('Exception: ','')));
    }
    if(mounted)setState(() { busy=false; });
  }
  @override Widget build(BuildContext context)=>Scaffold(
    body:Stack(children:[
      const Positioned.fill(child:_LightningBackdrop()),
      SafeArea(child:Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:440),child:SingleChildScrollView(padding:const EdgeInsets.all(24),child:Column(mainAxisAlignment:MainAxisAlignment.center,crossAxisAlignment:CrossAxisAlignment.stretch,children:[
    Center(child:Container(width:112,height:112,padding:const EdgeInsets.all(10),decoration:BoxDecoration(borderRadius:BorderRadius.circular(30),color:const Color(0xFF111B31),border:Border.all(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.55)),boxShadow:[BoxShadow(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.24),blurRadius:34,spreadRadius:2)]),child:SvgPicture.asset('assets/baynzo-mark.svg',fit:BoxFit.contain))),
    const SizedBox(height:18),Text('BAYNZO ADMIN',textAlign:TextAlign.center,style:TextStyle(fontSize:25,fontWeight:FontWeight.w900,letterSpacing:3,shadows:[Shadow(color:themePresets[selectedThemeIndex.value].accent,blurRadius:18)])),
    const SizedBox(height:8),Text(_tx('مركز التحكم الخاص بالمنصة','Platform control center'),textAlign:TextAlign.center,style:TextStyle(color:Colors.white60)),
    const SizedBox(height:36),TextField(controller:email,keyboardType:TextInputType.emailAddress,decoration:InputDecoration(labelText:_tx('البريد الإلكتروني','Email address'),prefixIcon:const Icon(Icons.email_outlined),border:const OutlineInputBorder())),
    const SizedBox(height:14),TextField(controller:password,obscureText:obscure,decoration:InputDecoration(labelText:_tx('كلمة المرور','Password'),prefixIcon:const Icon(Icons.lock_outline),suffixIcon:IconButton(icon:Icon(obscure?Icons.visibility:Icons.visibility_off),onPressed:()=>setState(()=>obscure=!obscure)),border:const OutlineInputBorder())),
    CheckboxListTile(value:remember,onChanged:(v)=>setState(()=>remember=v??true),contentPadding:EdgeInsets.zero,title:Text(_tx('حفظ تسجيل الدخول على هذا الجهاز','Remember me on this device'))),
    if(error!=null) Padding(padding:const EdgeInsets.only(bottom:12),child:Text(error!,style:const TextStyle(color:Colors.redAccent))),
    FilledButton(onPressed:busy?null:submit,child:Padding(padding:const EdgeInsets.all(12),child:Text(busy?_tx('جاري الدخول...','Signing in...'):_tx('تسجيل الدخول','Sign in')))),
    Align(alignment:Alignment.center,child:TextButton.icon(onPressed:()=>setState(()=>recoveryVisible=!recoveryVisible),icon:const Icon(Icons.key_outlined),label:Text(_tx('نسيت كلمة المرور؟ استعادة عبر تيليجرام','Forgot password? Recover via Telegram')))),
    if(recoveryVisible) Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
      Text(_tx('استعادة بيانات الإدارة','Recover admin access'),style:const TextStyle(fontWeight:FontWeight.bold,fontSize:17)),
      Text(_tx('سيتم إرسال كود صالح لمدة 5 دقائق إلى شات الإدارة على تيليجرام.','A code valid for 5 minutes will be sent to the admin Telegram chat.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
      if(recoveryCodeSent)...[
        const SizedBox(height:12),
        TextField(controller:recoveryCode,keyboardType:TextInputType.number,maxLength:6,decoration:InputDecoration(labelText:_tx('كود تيليجرام (6 أرقام)','Telegram code (6 digits)'))),
        TextField(controller:recoveryEmail,keyboardType:TextInputType.emailAddress,decoration:InputDecoration(labelText:_tx('البريد الإلكتروني الجديد','New email address'))),
        const SizedBox(height:10),
        TextField(controller:recoveryPassword,obscureText:true,minLines:1,maxLines:1,decoration:InputDecoration(labelText:_tx('كلمة المرور الجديدة (10 أحرف على الأقل)','New password (at least 10 characters)'))),
        const SizedBox(height:10),
        FilledButton(onPressed:recoveryBusy?null:resetAdminCredentials,child:Text(_tx('تحديث البريد وكلمة المرور','Update email and password'))),
      ]else
        FilledButton.tonal(onPressed:recoveryBusy?null:requestRecoveryCode,child:Text(recoveryBusy?_tx('جاري إرسال الكود...','Sending code...'):_tx('إرسال كود التحقق','Send verification code'))),
      if(recoveryMessage!=null)Padding(padding:const EdgeInsets.only(top:8),child:Text(recoveryMessage!,style:TextStyle(color:recoveryMessage!.contains('تم')?Colors.greenAccent:Colors.orangeAccent,fontSize:12))),
    ]))),
  ]))))),
    ])
  );
}

class PinGate extends StatefulWidget {
  final VoidCallback onUnlock;
  const PinGate({super.key,required this.onUnlock});
  @override State<PinGate> createState()=>_PinGateState();
}
class _PinGateState extends State<PinGate>{
  final ctrl=TextEditingController();
  String? error, savedPin;
  bool english=false, checking=false;
  @override void initState(){super.initState();_restore();}
  Future<void> _restore() async {
    final values=await Future.wait([storage.read(key:'app_language'),storage.read(key:'app_pin')]);
    if(mounted)setState((){english=values[0]=='en';savedPin=values[1];});
  }
  String _tx(String ar,String en)=>english?en:ar;
  void check() {
    if(checking||savedPin==null||ctrl.text.length!=savedPin!.length)return;

    if(ctrl.text==savedPin){
      checking=true;
      _playFeedback(true);
      widget.onUnlock();
    } else {
      _playFeedback(false);
      setState(()=>error=_tx('الرقم السري غير صحيح','Incorrect PIN'));
      ctrl.clear();
    }
  }
  Future<void> _recoverPin() async {
    final emailController=TextEditingController();
    final passwordController=TextEditingController();
    final credentials=await showDialog<Map<String,String>>(context:context,builder:(dialogContext)=>AlertDialog(
      title:Text(_tx('استعادة رمز التطبيق','Recover app PIN')),
      content:Column(mainAxisSize:MainAxisSize.min,children:[
        Text(_tx('أدخل بريد الإدارة وكلمة المرور للتحقق من هويتك.','Enter your admin email and password to verify your identity.')),
        const SizedBox(height:12),
        TextField(controller:emailController,keyboardType:TextInputType.emailAddress,autofillHints:const [AutofillHints.username],decoration:InputDecoration(labelText:_tx('البريد الإلكتروني','Admin email'))),
        const SizedBox(height:10),
        TextField(controller:passwordController,obscureText:true,autofillHints:const [AutofillHints.password],decoration:InputDecoration(labelText:_tx('كلمة مرور الإدارة','Admin password'))),
      ]),
      actions:[
        TextButton(onPressed:()=>Navigator.pop(dialogContext),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:()=>Navigator.pop(dialogContext,{'email':emailController.text.trim(),'password':passwordController.text}),child:Text(_tx('تحقق واستعادة','Verify & recover'))),
      ],
    ));
    emailController.dispose();passwordController.dispose();
    if(credentials==null||!mounted)return;
    setState(()=>checking=true);
    try{
      final response=await http.post(Uri.parse('$apiBase/api/admin/auth/login'),
        headers:{'Content-Type':'application/json','Accept':'application/json'},
        body:jsonEncode({'email':credentials['email'],'password':credentials['password'],'device_name':'PIN recovery','device_platform':Platform.isWindows?'windows':Platform.isIOS?'ios':'other','remember':false})
      ).timeout(const Duration(seconds:20));
      Map<String,dynamic> data={};
      if(response.body.isNotEmpty){final decoded=jsonDecode(response.body);if(decoded is Map)data=Map<String,dynamic>.from(decoded);}
      if(response.statusCode<200||response.statusCode>=300){
        throw Exception(data['error']?.toString()??_tx('بيانات الإدارة غير صحيحة','Admin credentials are incorrect'));
      }
      await storage.delete(key:'app_pin');
      _playFeedback(true);
      if(mounted)widget.onUnlock();
    }catch(e){
      _playFeedback(false);
      if(mounted)setState(()=>error=e.toString().replaceFirst('Exception: ',''));
    }finally{
      if(mounted)setState(()=>checking=false);
    }
  }
  @override void dispose(){ctrl.dispose();super.dispose();}
  @override Widget build(BuildContext context)=>Scaffold(
    body:Stack(children:[
      const Positioned.fill(child:_LightningBackdrop()),
      SafeArea(child:Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:360),child:Padding(padding:const EdgeInsets.all(26),child:Column(mainAxisAlignment:MainAxisAlignment.center,children:[
        Container(width:118,height:118,padding:const EdgeInsets.all(11),decoration:BoxDecoration(borderRadius:BorderRadius.circular(32),color:const Color(0xFF111B31),border:Border.all(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.6)),boxShadow:[BoxShadow(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.28),blurRadius:36,spreadRadius:2)]),child:Image.asset('assets/khofash-admin-icon.png',fit:BoxFit.contain)),
        const SizedBox(height:24),
        Text(_tx('أهلاً بعودتك','WELCOME BACK'),style:TextStyle(color:themePresets[selectedThemeIndex.value].accent,fontSize:12,fontWeight:FontWeight.w800,letterSpacing:3)),
        const SizedBox(height:9),
        Text(_tx('أدخل رمز التطبيق','Enter app PIN'),style:const TextStyle(fontSize:23,fontWeight:FontWeight.w900,letterSpacing:.5)),
        const SizedBox(height:9),
        Text(_tx('بوابتك إلى مركز تحكم الخفاش','Your gateway to BAYNZO control'),style:const TextStyle(color:Colors.white54,fontSize:12)),
        const SizedBox(height:28),
        if(savedPin==null) const CircularProgressIndicator()
        else TextField(controller:ctrl,autofocus:true,obscureText:true,textAlign:TextAlign.center,keyboardType:TextInputType.number,maxLength:savedPin!.length,inputFormatters:[FilteringTextInputFormatter.digitsOnly],style:const TextStyle(fontSize:25,letterSpacing:12,fontWeight:FontWeight.bold),decoration:InputDecoration(counterText:'',filled:true,fillColor:themePresets[selectedThemeIndex.value].surface,hintText:'•  •  •  •',hintStyle:const TextStyle(color:Colors.white30,letterSpacing:8),prefixIcon:Icon(Icons.lock_outline,color:themePresets[selectedThemeIndex.value].accent),enabledBorder:OutlineInputBorder(borderRadius:BorderRadius.circular(18),borderSide:BorderSide(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.35))),focusedBorder:OutlineInputBorder(borderRadius:BorderRadius.circular(18),borderSide:BorderSide(color:themePresets[selectedThemeIndex.value].accent,width:1.5))),onChanged:(_){if(error!=null)setState(()=>error=null);if(savedPin!=null&&ctrl.text.length==savedPin!.length)check();}),
        if(error!=null)Padding(padding:const EdgeInsets.only(top:12),child:Text(error!,style:const TextStyle(color:Colors.redAccent,fontWeight:FontWeight.w600))),
        const SizedBox(height:8),
        TextButton.icon(onPressed:checking?null:_recoverPin,icon:const Icon(Icons.lock_reset),label:Text(_tx('نسيت الرقم السري؟ استعادة آمنة','Forgot PIN? Secure recovery'))),
        const SizedBox(height:12),
        Row(mainAxisAlignment:MainAxisAlignment.center,children:[for(var i=0;i<3;i++)Container(margin:const EdgeInsets.symmetric(horizontal:4),width:5,height:5,decoration:BoxDecoration(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.35+.2*i),shape:BoxShape.circle,boxShadow:[BoxShadow(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.3),blurRadius:8)]))]),
      ]))))),
    ])
  );
}

class _LightningBackdrop extends StatefulWidget {
  const _LightningBackdrop();
  @override State<_LightningBackdrop> createState()=>_LightningBackdropState();
}
class _LightningBackdropState extends State<_LightningBackdrop> with TickerProviderStateMixin {
  late final AnimationController _controller,_rainController,_batController;
  final int _seed=0x4B484F46;
  static const _baseCycleMs=4200;
  @override void initState(){
    super.initState();
    _controller=AnimationController(vsync:this,duration:const Duration(milliseconds:_baseCycleMs));
    _rainController=AnimationController(vsync:this,duration:const Duration(milliseconds:_baseCycleMs));
    _batController=AnimationController(vsync:this,duration:const Duration(milliseconds:_baseCycleMs));
    backdropReducedMotion.addListener(_syncMotion);
    backdropRainEnabled.addListener(_syncMotion);
    backdropBatsEnabled.addListener(_syncMotion);
    backdropLightningEnabled.addListener(_syncMotion);
    backdropRainSpeed.addListener(_syncEffectSpeeds);
    backdropBatSpeed.addListener(_syncEffectSpeeds);
    _syncEffectSpeeds();
    _syncMotion();
  }
  void _retimeEffect(AnimationController controller,double speed){
    final milliseconds=(_baseCycleMs/speed.clamp(.35,2.5)).round();
    controller.duration=Duration(milliseconds:milliseconds);
    if(!controller.isAnimating||backdropReducedMotion.value)return;
    final remaining=(1-controller.value).clamp(.001,1.0).toDouble();
    final remainingMs=(milliseconds*remaining).round().clamp(1,milliseconds).toInt();
    unawaited(controller.animateTo(1.0,duration:Duration(milliseconds:remainingMs),curve:Curves.linear).orCancel.then((_){
      if(mounted&&!backdropReducedMotion.value)controller.repeat();
    }).catchError((_){ }));
  }
  void _syncEffectSpeeds(){
    _retimeEffect(_rainController,backdropRainSpeed.value);
    _retimeEffect(_batController,backdropBatSpeed.value);
  }
  void _syncMotion(){
    // Three continuous clocks keep ambient motion, rain and bat speed independent.
    if(backdropReducedMotion.value){
      for(final controller in [_controller,_rainController,_batController]){
        if(controller.isAnimating)controller.stop(canceled:false);
      }
    }else{
      for(final controller in [_controller,_rainController,_batController]){
        if(!controller.isAnimating)controller.repeat();
      }
    }
  }
  @override void dispose(){
    backdropReducedMotion.removeListener(_syncMotion);
    backdropRainEnabled.removeListener(_syncMotion);
    backdropBatsEnabled.removeListener(_syncMotion);
    backdropLightningEnabled.removeListener(_syncMotion);
    backdropRainSpeed.removeListener(_syncEffectSpeeds);
    backdropBatSpeed.removeListener(_syncEffectSpeeds);
    _controller.dispose();_rainController.dispose();_batController.dispose();super.dispose();
  }
  @override Widget build(BuildContext context)=>AnimatedBuilder(
    animation:Listenable.merge([_controller,_rainController,_batController,selectedThemeIndex,customBackdropPath,selectedBackdropScene,backdropRainEnabled,backdropBatsEnabled,backdropLightningEnabled,backdropReducedMotion,backdropAdaptivePerformance,backdropRainSpeed,backdropBatSpeed]),
    child:ValueListenableBuilder<String?>(valueListenable:customBackdropPath,builder:(context,path,_)=>
      ValueListenableBuilder<int>(valueListenable:selectedBackdropScene,builder:(context,scene,_){
        if(path!=null)return Image.file(File(path),fit:BoxFit.cover,filterQuality:FilterQuality.high,gaplessPlayback:true,errorBuilder:(context,error,stack)=>Image.asset('assets/khofash-city-bg-hq.webp',fit:BoxFit.cover,filterQuality:FilterQuality.high,gaplessPlayback:true));
        if(scene==0)return Image.asset('assets/khofash-city-bg-hq.webp',fit:BoxFit.cover,filterQuality:FilterQuality.high,gaplessPlayback:true);
        return const SizedBox.expand();
      })),
    builder:(context,background){
      final preset=themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()];
      final reduced=backdropReducedMotion.value;
      final phase=reduced?0.0:_controller.value;
      final density=backdropAdaptivePerformance.value ? .58 : 1.0;
      return Stack(fit:StackFit.expand,children:[
        if(customBackdropPath.value!=null||selectedBackdropScene.value==0)
          background??const SizedBox.expand()
        else
          CustomPaint(painter:_BackdropScenePainter(phase,selectedBackdropScene.value,preset.accent),child:const SizedBox.expand()),
        CustomPaint(painter:_LightningPainter(phase,_rainController.value,_batController.value,preset.accent,preset.background,_seed,
          rainEnabled:backdropRainEnabled.value&&!reduced,
          batsEnabled:backdropBatsEnabled.value&&!reduced,
          lightningEnabled:backdropLightningEnabled.value&&!reduced,
          density:density),child:const SizedBox.expand()),
      ]);
    });
}
class _BackdropScenePainter extends CustomPainter {
  final double phase;
  final int scene;
  final Color accent;
  const _BackdropScenePainter(this.phase,this.scene,this.accent);
  void _moon(Canvas canvas,Size size,double x,double y,double radius){
    final center=Offset(size.width*x,size.height*y);
    canvas.drawCircle(center,radius*1.55,Paint()..color=accent.withValues(alpha:.10));
    canvas.drawCircle(center,radius,Paint()..shader=RadialGradient(colors:[Colors.white.withValues(alpha:.94),accent.withValues(alpha:.72)]).createShader(Rect.fromCircle(center:center,radius:radius)));
  }
  void _stars(Canvas canvas,Size size){
    final random=math.Random(427+scene*31);
    for(var i=0;i<95;i++){
      final x=random.nextDouble()*size.width,y=random.nextDouble()*size.height*.72;
      final alpha=.18+.62*(.5+.5*math.sin(phase*math.pi*2+i*1.37));
      canvas.drawCircle(Offset(x,y),i%15==0?1.8:.75,Paint()..color=Colors.white.withValues(alpha:alpha));
    }
  }
  void _fog(Canvas canvas,Size size){
    for(var i=0;i<4;i++){
      final x=size.width*(.5+.22*math.sin(phase*math.pi*2+i*1.4));
      final rect=Rect.fromCenter(center:Offset(x,size.height*(.56+i*.085)),width:size.width*.58,height:size.height*.12);
      canvas.drawOval(rect,Paint()..shader=RadialGradient(colors:[accent.withValues(alpha:.10),accent.withValues(alpha:0)]).createShader(rect));
    }
  }
  void _city(Canvas canvas,Size size,{bool neon=false}){
    final random=math.Random(91+scene);
    var x=0.0;
    while(x<size.width){
      final w=size.width*(.045+random.nextDouble()*.065),h=size.height*(.18+random.nextDouble()*.32);
      final rect=Rect.fromLTWH(x,size.height-h,w,h);
      canvas.drawRect(rect,Paint()..color=const Color(0xFF080A12));
      for(var wx=x+5;wx<x+w-3;wx+=10){
        for(var wy=rect.top+9;wy<size.height-5;wy+=14){
          final lit=math.sin(wx*wy*.002+phase*7)>-.1;
          if(lit){canvas.drawRect(Rect.fromLTWH(wx,wy,2.6,4),Paint()..color=accent.withValues(alpha:.18+.38*(.5+.5*math.sin(phase*6+wx))));}
        }
      }
      if(neon){canvas.drawLine(Offset(x,rect.top),Offset(x+w,rect.top),Paint()..color=accent.withValues(alpha:.65)..strokeWidth=1.3);}
      x+=w+2;
    }
  }
  void _castle(Canvas canvas,Size size){
    final paint=Paint()..color=const Color(0xFF09080F);
    final ground=size.height*.82;
    canvas.drawRect(Rect.fromLTWH(size.width*.13,ground-size.height*.25,size.width*.74,size.height*.25),paint);
    for(final fraction in [.16,.30,.67,.80]){
      final h=size.height*((fraction==.30||fraction==.67)? .48 : .34);
      final rect=Rect.fromLTWH(size.width*fraction,ground-h,size.width*.12,h);
      canvas.drawRect(rect,paint);
      final roof=Path()..moveTo(rect.left-4,rect.top)..lineTo(rect.center.dx,rect.top-size.height*.10)..lineTo(rect.right+4,rect.top)..close();
      canvas.drawPath(roof,paint);
      canvas.drawRect(Rect.fromLTWH(rect.center.dx-2.5,rect.top+12,5,12),Paint()..color=accent.withValues(alpha:.72));
    }
    _moon(canvas,size,.77,.20,size.width*.06);
  }
  void _forest(Canvas canvas,Size size){
    final random=math.Random(22),dark=Paint()..color=const Color(0xFF030A08);
    for(var i=0;i<24;i++){
      final x=i*size.width/23+(random.nextDouble()-.5)*12,h=size.height*(.25+random.nextDouble()*.36),w=size.width*.022;
      final path=Path()..moveTo(x-w,size.height*.86)..lineTo(x-w*.4,size.height-h*.42)..lineTo(x-w*1.8,size.height-h*.42)..lineTo(x,size.height-h)..lineTo(x+w*1.8,size.height-h*.42)..lineTo(x+w*.4,size.height-h*.42)..lineTo(x+w,size.height*.86)..close();
      canvas.drawPath(path,dark);
    }
    _moon(canvas,size,.73,.19,size.width*.05);
  }
  void _mountains(Canvas canvas,Size size){
    for(var layer=0;layer<3;layer++){
      final path=Path()..moveTo(0,size.height*.78);
      for(var i=0;i<=10;i++){
        final x=size.width*i/10,y=size.height*(.44+layer*.12)+math.sin(i*2.1+layer)*size.height*.10;
        path.lineTo(x,y);
      }
      path.lineTo(size.width,size.height);path.lineTo(0,size.height);path.close();
      canvas.drawPath(path,Paint()..color=Color.lerp(const Color(0xFF0A101A),Colors.black,layer*.18)!);
    }
    for(var band=0;band<3;band++){
      final path=Path();
      for(var i=0;i<=55;i++){
        final x=size.width*i/55,y=size.height*(.22+band*.07)+math.sin(i*.15+phase*math.pi*2+band)*size.height*.025;
        if(i==0){path.moveTo(x,y);}else{path.lineTo(x,y);}
      }
      canvas.drawPath(path,Paint()..style=PaintingStyle.stroke..strokeWidth=5..strokeCap=StrokeCap.round..color=accent.withValues(alpha:.12));
    }
    _moon(canvas,size,.79,.18,size.width*.045);
  }
  void _waves(Canvas canvas,Size size){
    _moon(canvas,size,.5,.18,size.width*.055);
    for(var layer=0;layer<5;layer++){
      final path=Path()..moveTo(0,size.height*(.61+layer*.08));
      for(var i=0;i<=70;i++){
        final x=size.width*i/70,y=size.height*(.61+layer*.08)+math.sin(i*.19+phase*math.pi*2+layer)*size.height*.018;
        path.lineTo(x,y);
      }
      path.lineTo(size.width,size.height);path.lineTo(0,size.height);path.close();
      canvas.drawPath(path,Paint()..color=Color.lerp(const Color(0xFF061222),accent,.035+layer*.018)!);
      canvas.drawPath(path,Paint()..style=PaintingStyle.stroke..strokeWidth=1..color=accent.withValues(alpha:.16));
    }
  }
  void _dunes(Canvas canvas,Size size){
    _moon(canvas,size,.77,.19,size.width*.055);
    for(var layer=0;layer<4;layer++){
      final path=Path()..moveTo(0,size.height*(.69+layer*.08));
      for(var i=0;i<=60;i++){
        final x=size.width*i/60,y=size.height*(.69+layer*.08)+math.sin(i*.09+phase*math.pi*2+layer)*size.height*.035;
        path.lineTo(x,y);
      }
      path.lineTo(size.width,size.height);path.lineTo(0,size.height);path.close();
      canvas.drawPath(path,Paint()..color=Color.lerp(const Color(0xFF1B100C),accent,.04+layer*.025)!);
    }
  }
  void _embers(Canvas canvas,Size size){
    final random=math.Random(817+scene);
    for(var i=0;i<75;i++){
      final x=random.nextDouble()*size.width+math.sin(phase*math.pi*2+i)*7;
      final y=(1-((phase+i*.137)%1))*size.height;
      canvas.drawCircle(Offset(x,y),i%8==0?1.9:1.0,Paint()..color=accent.withValues(alpha:.20+.48*(1-y/size.height)));
    }
  }
  @override void paint(Canvas canvas,Size size){
    final rect=Offset.zero&size;
    final palette=switch(scene){
      1=><Color>[const Color(0xFF07060D),const Color(0xFF24152B),const Color(0xFF08070C)],
      2=><Color>[const Color(0xFF030A08),const Color(0xFF12271D),const Color(0xFF040807)],
      3=><Color>[const Color(0xFF050713),const Color(0xFF18203C),const Color(0xFF05070E)],
      4=><Color>[const Color(0xFF07101B),const Color(0xFF1B3443),const Color(0xFF050A13)],
      5=><Color>[const Color(0xFF040B17),const Color(0xFF0D263B),const Color(0xFF03070E)],
      6=><Color>[const Color(0xFF160D0A),const Color(0xFF3A2117),const Color(0xFF090706)],
      7=><Color>[const Color(0xFF070512),const Color(0xFF251443),const Color(0xFF05040C)],
      8=><Color>[const Color(0xFF090A12),const Color(0xFF1A1A28),const Color(0xFF06070B)],
      9=><Color>[const Color(0xFF10070A),const Color(0xFF36131A),const Color(0xFF070609)],
      10=><Color>[const Color(0xFF08080F),const Color(0xFF202033),const Color(0xFF05060A)],
      _=><Color>[const Color(0xFF08090F),const Color(0xFF141827),const Color(0xFF05060A)]
    };
    canvas.drawRect(rect,Paint()..shader=LinearGradient(begin:Alignment.topCenter,end:Alignment.bottomCenter,colors:palette).createShader(rect));
    _stars(canvas,size);
    switch(scene){
      case 1: _castle(canvas,size);_fog(canvas,size);break;
      case 2: _forest(canvas,size);_fog(canvas,size);break;
      case 3: _city(canvas,size,neon:true);break;
      case 4: _mountains(canvas,size);break;
      case 5: _waves(canvas,size);break;
      case 6: _dunes(canvas,size);break;
      case 7:
        for(var band=0;band<4;band++){
          final path=Path();
          for(var i=0;i<=75;i++){
            final t=i/75*math.pi*4+phase*math.pi*2+band,rad=size.width*(.05+i/75*.34);
            final point=Offset(size.width*.5+math.cos(t)*rad,size.height*.36+math.sin(t)*rad*.42);
            if(i==0){path.moveTo(point.dx,point.dy);}else{path.lineTo(point.dx,point.dy);}
          }
          canvas.drawPath(path,Paint()..style=PaintingStyle.stroke..strokeWidth=1.4..color=accent.withValues(alpha:.18));
        }
        break;
      case 8: _city(canvas,size);_fog(canvas,size);break;
      case 9: _castle(canvas,size);_embers(canvas,size);break;
      case 10: _moon(canvas,size,.5,.18,size.width*.05);_city(canvas,size);_fog(canvas,size);_embers(canvas,size);break;
    }
    if(scene!=3&&scene!=7){_embers(canvas,size);}
    canvas.drawRect(rect,Paint()..shader=RadialGradient(center:Alignment.center,radius:1.15,colors:[Colors.transparent,Colors.black.withValues(alpha:.38)]).createShader(rect));
  }
  @override bool shouldRepaint(covariant _BackdropScenePainter oldDelegate)=>oldDelegate.phase!=phase||oldDelegate.scene!=scene||oldDelegate.accent!=accent;
}

class _RainDrop {
  final double x, y, length, opacity;
  final int speed;
  const _RainDrop(this.x,this.y,this.length,this.opacity,this.speed);
}

class _LightningPainter extends CustomPainter {
  final double phase,rainPhase,batPhase; final Color accent,background; final int seed;
  final bool rainEnabled,batsEnabled,lightningEnabled; final double density;
  _LightningPainter(this.phase,this.rainPhase,this.batPhase,this.accent,this.background,this.seed,{this.rainEnabled=true,this.batsEnabled=true,this.lightningEnabled=true,this.density=1});
  static final List<_RainDrop> _rainDrops=List<_RainDrop>.generate(240,(i){
    final random=math.Random(0x4B484F46+i*7919);
    return _RainDrop(random.nextDouble(),random.nextDouble(),10+random.nextDouble()*15,.20+random.nextDouble()*.16,1+(i%3));
  },growable:false);
  double _pulse(double center,double width)=>(1-(phase-center).abs()/width).clamp(0.0,1.0).toDouble();
  Path _randomBolt(math.Random r,Size size){
    // Realistic cloud-to-ground bolt: always starts above the skyline and
    // travels down through the scene, with a short branching leader.
    var point=Offset(size.width*(.12+r.nextDouble()*.76),-8);
    final path=Path()..moveTo(point.dx,point.dy);
    final step=size.height*(.075+r.nextDouble()*.025);
    for(var i=0;i<11;i++){
      final jitter=(r.nextDouble()-.5)*step*1.45;
      point=Offset((point.dx+jitter).clamp(0,size.width).toDouble(),point.dy+step);
      path.lineTo(point.dx,point.dy);
    }
    var branchPoint=Offset((point.dx+(r.nextDouble()-.5)*size.width*.18).clamp(0,size.width).toDouble(),(point.dy-size.height*.22).clamp(0,size.height).toDouble());
    final branch=Path()..moveTo(branchPoint.dx,branchPoint.dy);
    for(var i=0;i<4;i++){
      branchPoint=Offset((branchPoint.dx+(r.nextDouble()-.5)*size.width*.10).clamp(0,size.width).toDouble(),(branchPoint.dy+size.height*.055).clamp(0,size.height).toDouble());
      branch.lineTo(branchPoint.dx,branchPoint.dy);
    }
    path.addPath(branch,Offset.zero);
    return path;
  }
  @override void paint(Canvas canvas,Size size){
    final rect=Offset.zero&size;final primary=lightningEnabled?_pulse(.19,.035):0.0,after=lightningEnabled?_pulse(.235,.018)*.72:0.0,far=lightningEnabled?_pulse(.69,.028)*.42:0.0;
    final flash=(primary+after+far).clamp(0.0,1.0).toDouble();final tint=Color.lerp(accent,Colors.white,.18)!;
    canvas.drawRect(rect,Paint()..color=Colors.black.withValues(alpha:.018));
    canvas.drawRect(rect,Paint()..shader=RadialGradient(center:Alignment(-.55,-.75),radius:1.25,colors:[accent.withValues(alpha:.032),background.withValues(alpha:0)]).createShader(rect));
    canvas.drawRect(rect,Paint()..shader=RadialGradient(center:Alignment(-.9+(seed%17)/17*1.8,-.95+(seed%11)/11*.45),radius:1,colors:[accent.withValues(alpha:.012+.085*flash),background.withValues(alpha:0)]).createShader(rect));
    // Keep the city image crisp; atmospheric movement comes from rain and lightning, not a blur layer.
    // Brief theme-colored skyline edge reflections during lightning flashes.
    if(flash>.015){
      final reflection=Paint()..color=Color.lerp(accent,Colors.white,.25)!.withValues(alpha:(flash*.42).clamp(0,.42))..style=PaintingStyle.stroke..strokeWidth=1.15..strokeCap=StrokeCap.round..maskFilter=const MaskFilter.blur(BlurStyle.normal,2.2);
      final edge=Path();
      final points=<Offset>[
        Offset(size.width*.025,size.height*.78),Offset(size.width*.025,size.height*.69),Offset(size.width*.055,size.height*.69),
        Offset(size.width*.055,size.height*.62),Offset(size.width*.09,size.height*.62),Offset(size.width*.09,size.height*.73),
        Offset(size.width*.145,size.height*.73),Offset(size.width*.145,size.height*.57),Offset(size.width*.17,size.height*.54),
        Offset(size.width*.17,size.height*.76),Offset(size.width*.23,size.height*.76),Offset(size.width*.23,size.height*.60),
        Offset(size.width*.27,size.height*.60),Offset(size.width*.27,size.height*.74),Offset(size.width*.32,size.height*.74),
        Offset(size.width*.32,size.height*.53),Offset(size.width*.35,size.height*.49),Offset(size.width*.35,size.height*.75),
        Offset(size.width*.41,size.height*.75),Offset(size.width*.41,size.height*.63),Offset(size.width*.46,size.height*.63),
        Offset(size.width*.46,size.height*.77),Offset(size.width*.52,size.height*.77),Offset(size.width*.52,size.height*.56),
        Offset(size.width*.56,size.height*.56),Offset(size.width*.56,size.height*.73),Offset(size.width*.62,size.height*.73),
        Offset(size.width*.62,size.height*.48),Offset(size.width*.65,size.height*.45),Offset(size.width*.65,size.height*.76),
        Offset(size.width*.71,size.height*.76),Offset(size.width*.71,size.height*.64),Offset(size.width*.76,size.height*.64),
        Offset(size.width*.76,size.height*.77),Offset(size.width*.82,size.height*.77),Offset(size.width*.82,size.height*.58),
        Offset(size.width*.86,size.height*.58),Offset(size.width*.86,size.height*.75),Offset(size.width*.92,size.height*.75),
        Offset(size.width*.92,size.height*.66),Offset(size.width*.96,size.height*.66),Offset(size.width*.96,size.height*.79)
      ];
      edge.moveTo(points.first.dx,points.first.dy);
      for(final p in points.skip(1)){edge.lineTo(p.dx,p.dy);}
      canvas.drawPath(edge,reflection);
    }
    // Fine, continuous rain: warm translucent streaks with a subtle lightning response.
    final rainTint=Color.lerp(const Color(0xFFB8C9DA),Colors.white,.20)!;
    final rainPaint=Paint()
      ..color=rainTint
      ..style=PaintingStyle.stroke
      ..strokeCap=StrokeCap.round
      ..strokeWidth=1.05;
    if(rainEnabled){
      for(final drop in _rainDrops.take((_rainDrops.length*density).round())){
      final length=drop.length;
      // Each drop completes an integer number of full loops, so the rain never
      // pauses or jumps when the lightning animation returns to phase zero.
      final travel=rainPhase*(size.height+length)*drop.speed;
      final y=(drop.y*size.height+travel)%(size.height+length)-length;
      final x=drop.x*size.width;
      rainPaint.color=rainTint.withValues(alpha:(drop.opacity*1.25*(1+1.15*flash)).clamp(0.0,.42).toDouble());
      canvas.drawLine(Offset(x,y),Offset(x+2.5,y+length),rainPaint);
      }
    }
    if(lightningEnabled&&flash>.025){
      final random=math.Random(seed),bolt=_randomBolt(random,size),secondary=_randomBolt(random,size);
      final glow=Paint()..color=accent.withValues(alpha:.52*flash)..style=PaintingStyle.stroke..strokeCap=StrokeCap.round..strokeJoin=StrokeJoin.round..strokeWidth=(density<1?7:10)..maskFilter=MaskFilter.blur(BlurStyle.normal,density<1?11:18);
      final middle=Paint()..color=tint.withValues(alpha:.72*flash)..style=PaintingStyle.stroke..strokeCap=StrokeCap.round..strokeJoin=StrokeJoin.round..strokeWidth=(density<1?2.5:3.2)..maskFilter=MaskFilter.blur(BlurStyle.normal,density<1?2:3.5);
      final core=Paint()..color=Colors.white.withValues(alpha:.94*flash)..style=PaintingStyle.stroke..strokeCap=StrokeCap.round..strokeJoin=StrokeJoin.round..strokeWidth=1.15;
      canvas.drawPath(bolt,glow);canvas.drawPath(bolt,middle);canvas.drawPath(bolt,core);
      final farGlow=Paint()..color=accent.withValues(alpha:.24*far)..style=PaintingStyle.stroke..strokeWidth=(density<1?3.5:5)..maskFilter=MaskFilter.blur(BlurStyle.normal,density<1?7:12);
      final farCore=Paint()..color=tint.withValues(alpha:.38*far)..style=PaintingStyle.stroke..strokeWidth=1;
      canvas.drawPath(secondary,farGlow);canvas.drawPath(secondary,farCore);
    }
    if(batsEnabled){
      final batPaint=Paint()..color=const Color(0xFF111B2A).withValues(alpha:.92*(density < 1 ? .88 : 1));
      final batEdge=Paint()..color=Color.lerp(accent,const Color(0xFFE2EAF4),.28)!.withValues(alpha:.58)..style=PaintingStyle.stroke..strokeWidth=1.05;
      const flightRates=<double>[1,1,2,1,2,1,1];
      for(var i=0;i<(7*density).ceil();i++){
        // Bats follow smooth looping flight paths with individual offsets,
        // gentle banking and natural changes in altitude.
        final rate=flightRates[i%flightRates.length];
        // Each bat crosses the scene in one direction; the wrap happens well
        // outside the visible frame, avoiding the abrupt mid-screen turn/flip.
        final travel=(batPhase*rate+i*.173)%1.0;
        final x=size.width*(travel*1.24-.12);
        final lane=i%4;
        final flightPhase=batPhase*rate*math.pi*2+i*.71;
        final y=size.height*(.13+lane*.095)
          +math.sin(flightPhase)*size.height*.03
          +math.sin(flightPhase*.53+i*1.9)*size.height*.018;
        final scale=(.76+(i%3)*.12)*(1+.04*math.sin(flightPhase));
        // Uneven power strokes alternate with short, smooth glides.
        final wingCycle=batPhase*rate*5.0+i*.237;
        final wingWave=(math.sin(wingCycle*math.pi*2)+.24*math.sin(wingCycle*math.pi*4+1.1)).clamp(-1.0,1.0);
        final bank=math.sin(flightPhase)*.11;
        canvas.save();canvas.translate(x,y);canvas.rotate(bank);canvas.scale(scale,scale);
        final flap=wingWave;
        final wingTip=-17-flap*9;
        // Distinct bat anatomy: upright ears, long pointed wing fingers and deep membrane scallops.
        final bat=Path()
          // Ears and compact head.
          ..moveTo(-3,-3)
          ..lineTo(-6,-17)..lineTo(-1,-11)..lineTo(0,-7)
          ..lineTo(1,-11)..lineTo(6,-17)..lineTo(3,-3)
          // Right wing: long pointed outer tip, finger-like joints and scalloped membrane.
          ..cubicTo(9,-7,19,-15,31,wingTip)
          ..lineTo(25,-3)
          ..lineTo(18,-10)..lineTo(20,1)
          ..lineTo(10,-6)..lineTo(11,6)
          ..lineTo(1,2)
          // Left wing mirrors the anatomy without becoming a rounded butterfly shape.
          ..lineTo(-1,2)
          ..lineTo(-11,6)..lineTo(-10,-6)
          ..lineTo(-20,1)..lineTo(-18,-10)
          ..lineTo(-25,-3)
          ..lineTo(-31,wingTip)
          ..cubicTo(-19,-15,-9,-7,-3,-3)
          ..close();
        canvas.drawPath(bat,batPaint);
        canvas.drawPath(bat,batEdge);
        final body=Paint()..color=batPaint.color.withValues(alpha:.98);
        canvas.drawOval(Rect.fromCenter(center:const Offset(0,1),width:4.8,height:13),body);
        // Small tail notch reinforces the recognizable bat silhouette.
        final tail=Path()..moveTo(-2,6)..lineTo(0,10)..lineTo(2,6);
        final tailPaint = Paint()
          ..color = batPaint.color
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.4
          ..strokeCap = StrokeCap.round;
        canvas.drawPath(tail, tailPaint);
        canvas.restore();
      }
    }
  }
  @override bool shouldRepaint(covariant _LightningPainter old)=>old.phase!=phase||old.rainPhase!=rainPhase||old.batPhase!=batPhase||old.accent!=accent||old.background!=background||old.seed!=seed||old.rainEnabled!=rainEnabled||old.batsEnabled!=batsEnabled||old.lightningEnabled!=lightningEnabled||old.density!=density;
}
class _UpdateResultDialog extends StatefulWidget {
  final bool success; final String version; final List<String> features; final String errorCode; final String errorMessage; final bool english; final VoidCallback onRetry;
  const _UpdateResultDialog({required this.success,required this.version,required this.features,required this.errorCode,required this.errorMessage,required this.english,required this.onRetry});
  @override State<_UpdateResultDialog> createState()=>_UpdateResultDialogState();
}
class _UpdateResultDialogState extends State<_UpdateResultDialog> with SingleTickerProviderStateMixin {
  late final AnimationController _controller=AnimationController(vsync:this,duration:const Duration(milliseconds:1500))..repeat(reverse:true);
  @override void dispose(){_controller.dispose();super.dispose();}
  @override Widget build(BuildContext context){
    final gold=const Color(0xFFE8BD70), cyan=const Color(0xFF72D9FF);
    final accent=widget.success?gold:const Color(0xFFFF7188);
    final title=widget.success?(widget.english?'UPDATE INSTALLED':'تم التحديث بنجاح'):(widget.english?'UPDATE FAILED':'فشل التحديث');
    final body=widget.success?(widget.english?'BAYNZO ADMIN is now up to date':'التطبيق الآن على أحدث إصدار'):(widget.english?'The update could not be completed':'تعذر إكمال التحديث');
    return Dialog(backgroundColor:Colors.transparent,insetPadding:const EdgeInsets.symmetric(horizontal:22,vertical:24),
      child:GestureDetector(behavior:HitTestBehavior.opaque,onTap:()=>Navigator.of(context).pop(),
        child:AnimatedBuilder(animation:_controller,builder:(context,child)=>Transform.scale(scale:1+(_controller.value*.012),
          child:Container(padding:const EdgeInsets.all(22),decoration:BoxDecoration(
            borderRadius:BorderRadius.circular(26),gradient:const LinearGradient(begin:Alignment.topLeft,end:Alignment.bottomRight,colors:[Color(0xFF171A27),Color(0xFF080A12),Color(0xFF17130D)]),
            border:Border.all(color:accent.withValues(alpha:.75),width:1.25),
            boxShadow:[BoxShadow(color:accent.withValues(alpha:.15+.12*_controller.value),blurRadius:32,spreadRadius:2),BoxShadow(color:cyan.withValues(alpha:.07),blurRadius:48)]),
            child:Column(mainAxisSize:MainAxisSize.min,children:[
              Stack(alignment:Alignment.center,children:[
                Container(width:94,height:94,decoration:BoxDecoration(shape:BoxShape.circle,border:Border.all(color:accent.withValues(alpha:.22)),boxShadow:[BoxShadow(color:accent.withValues(alpha:.13+.15*_controller.value),blurRadius:28,spreadRadius:5)])),
                Icon(widget.success?Icons.workspace_premium_rounded:Icons.bolt_rounded,size:54,color:accent,shadows:[Shadow(color:accent.withValues(alpha:.75),blurRadius:20)]),
                Positioned(top:2,right:5,child:Icon(Icons.auto_awesome,size:18,color:cyan.withValues(alpha:.55+.4*_controller.value))),
                Positioned(bottom:4,left:2,child:Icon(Icons.star_rounded,size:15,color:gold.withValues(alpha:.55+.4*_controller.value))),
              ]),
              const SizedBox(height:14),Text(title,textAlign:TextAlign.center,style:TextStyle(color:accent,fontSize:18,fontWeight:FontWeight.w900,letterSpacing:1.1)),
              const SizedBox(height:7),Text(body,textAlign:TextAlign.center,style:const TextStyle(color:Colors.white,fontSize:15,fontWeight:FontWeight.w700)),
              if(widget.success)...[
                const SizedBox(height:7),Text('BAYNZO ADMIN  v${widget.version}',style:TextStyle(color:gold.withValues(alpha:.9),fontSize:12,fontWeight:FontWeight.w800,letterSpacing:1)),
                if(widget.features.isNotEmpty)...[
                  const SizedBox(height:16),Align(alignment:Alignment.centerRight,child:Text(widget.english?'WHAT’S NEW':'أهم مميزات التحديث',style:TextStyle(color:cyan,fontSize:11,fontWeight:FontWeight.w900,letterSpacing:1))),
                  const SizedBox(height:8),...widget.features.take(5).map((feature)=>Padding(padding:const EdgeInsets.only(bottom:7),child:Row(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(Icons.check_circle_rounded,size:16,color:gold),const SizedBox(width:8),Expanded(child:Text(feature,style:const TextStyle(color:Colors.white70,fontSize:12,height:1.35)))]))),
                ],
              ]else...[
                const SizedBox(height:13),Container(width:double.infinity,padding:const EdgeInsets.all(12),decoration:BoxDecoration(color:const Color(0x22FF7188),borderRadius:BorderRadius.circular(14),border:Border.all(color:const Color(0x66FF7188))),
                  child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text('CODE: ${widget.errorCode}',style:const TextStyle(color:Color(0xFFFF9AA9),fontWeight:FontWeight.w900,fontSize:12,letterSpacing:.7)),const SizedBox(height:5),Text(widget.errorMessage,style:const TextStyle(color:Colors.white70,fontSize:12,height:1.35))])),
              ],
              const SizedBox(height:18),Row(children:[
                if(!widget.success)...[Expanded(child:OutlinedButton.icon(onPressed:(){Navigator.of(context).pop();widget.onRetry();},icon:const Icon(Icons.refresh_rounded),label:Text(widget.english?'RETRY':'إعادة المحاولة'),style:OutlinedButton.styleFrom(foregroundColor:gold,side:BorderSide(color:gold.withValues(alpha:.65)),padding:const EdgeInsets.symmetric(vertical:13)))),const SizedBox(width:9)],
                Expanded(child:FilledButton(onPressed:()=>Navigator.of(context).pop(),style:FilledButton.styleFrom(backgroundColor:accent,foregroundColor:const Color(0xFF090A0F),padding:const EdgeInsets.symmetric(vertical:13)),child:Text(widget.english?'OK':'حسنًا',style:const TextStyle(fontWeight:FontWeight.w900)))),
              ]),
              const SizedBox(height:5),Text(widget.english?'TAP OUTSIDE TO DISMISS':'اضغط خارج الرسالة لإغلاقها',style:TextStyle(color:Colors.white.withValues(alpha:.32),fontSize:9,letterSpacing:.8)),
            ])))),
      ));
  }
}

class _DynamicIslandToast extends StatefulWidget {
  final String title,detail;final IconData icon;final Color accent;final VoidCallback onDismiss;
  const _DynamicIslandToast({required this.title,required this.detail,required this.icon,required this.accent,required this.onDismiss});
  @override State<_DynamicIslandToast> createState()=>_DynamicIslandToastState();
}
class _DynamicIslandToastState extends State<_DynamicIslandToast> with SingleTickerProviderStateMixin {
  late final AnimationController _controller;Timer? _timer;bool _closing=false;
  @override void initState(){super.initState();_controller=AnimationController(vsync:this,duration:const Duration(milliseconds:420),reverseDuration:const Duration(milliseconds:260));_controller.forward();_timer=Timer(const Duration(milliseconds:3100),_dismiss);}
  Future<void> _dismiss()async{if(_closing)return;_closing=true;await _controller.reverse();if(mounted)widget.onDismiss();}
  @override void dispose(){_timer?.cancel();_controller.dispose();super.dispose();}
  @override Widget build(BuildContext context){
    final maxWidth=math.min(390.0,MediaQuery.sizeOf(context).width-24).toDouble();
    final curve=CurvedAnimation(parent:_controller,curve:Curves.easeOutBack,reverseCurve:Curves.easeInCubic);
    return AnimatedBuilder(animation:curve,builder:(context,child){final t=curve.value.clamp(0.0,1.0).toDouble();return Opacity(opacity:t,child:Transform.scale(scale:.82+.18*t,child:Container(
      width:56+(maxWidth-56)*t,height:56+24*t,padding:EdgeInsets.symmetric(horizontal:12+7*t,vertical:8),
      decoration:BoxDecoration(color:const Color(0xFF050607),borderRadius:BorderRadius.circular(32),border:Border.all(color:widget.accent.withValues(alpha:.72),width:1.15),boxShadow:[BoxShadow(color:widget.accent.withValues(alpha:.22*t),blurRadius:24,spreadRadius:1)]),
      child:Row(children:[Container(width:38,height:38,decoration:BoxDecoration(color:widget.accent.withValues(alpha:.16),shape:BoxShape.circle),child:Icon(widget.icon,color:widget.accent,size:20)),if(t>.28)...[const SizedBox(width:11),Expanded(child:Opacity(opacity:((t-.28)/.72).clamp(0.0,1.0),child:Column(mainAxisAlignment:MainAxisAlignment.center,crossAxisAlignment:CrossAxisAlignment.start,children:[Text(widget.title,maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(color:Colors.white,fontSize:12.5,fontWeight:FontWeight.w800)),const SizedBox(height:3),Text(widget.detail,maxLines:1,overflow:TextOverflow.ellipsis,style:TextStyle(color:Colors.white.withValues(alpha:.66),fontSize:10.5))]))),const SizedBox(width:8),Container(width:6,height:6,decoration:BoxDecoration(color:widget.accent,shape:BoxShape.circle,boxShadow:[BoxShadow(color:widget.accent.withValues(alpha:.7),blurRadius:7)]))]]),
    )));});
  }
}

class AdminHome extends StatefulWidget {
  final String cookie; final VoidCallback onLogout;
  const AdminHome({super.key,required this.cookie,required this.onLogout});
  @override State<AdminHome> createState()=>_AdminHomeState();
}
class _AdminHomeState extends State<AdminHome>{
  int tab=0; bool busy=true, english=false; bool chatAvailable=true,voiceCallsEnabled=false,videoCallsEnabled=false; String supportSearch=''; String? error; bool updateChecking=false, updateAvailable=false; String? updateVersion, updateNotes, windowsUpdateUrl, windowsUpdateSha256, iosUpdateUrl; Timer? appUpdateTimer; List<dynamic> stores=[], requests=[], planRequests=[], renewals=[], notifications=[], devices=[], financeEntries=[], financeMonthly=[], chats=[], supportTickets=[], callPermissions=[], automationRules=[], automationEvents=[], healthCustomers=[], slaTickets=[], banAppeals=[], archivedAccounts=[], supportTrashTickets=[], supportTrashMessages=[]; Map<String,dynamic> financeSummary={},automationSummary={}; Timer? notificationTimer; OverlayEntry? _notificationOverlay; final Set<String> seenNotificationIds={}; bool notificationsPrimed=false;
  @override void initState(){super.initState();_restoreLanguage();_restoreSurfaceOpacity();load();checkForAppUpdate(silent:true);_showPendingUpdateResult();appUpdateTimer=Timer.periodic(const Duration(minutes:10),(_)=>checkForAppUpdate(silent:true));notificationTimer=Timer.periodic(const Duration(seconds:30),(_)=>_pollNotifications());}
  @override void dispose(){notificationTimer?.cancel();appUpdateTimer?.cancel();_notificationOverlay?.remove();_notificationOverlay=null;super.dispose();}
  String _tx(String ar,String en)=>english?en:ar;
  String get _updateStatusPath {
    final base=Platform.environment['LOCALAPPDATA']??Platform.environment['APPDATA']??Directory.systemTemp.path;
    return '$base\\KHOFASH ADMIN\\update-status.json';
  }
  Future<void> _showPendingUpdateResult() async {
    if(!Platform.isWindows)return;
    try{
      final file=File(_updateStatusPath); if(!await file.exists())return;
      final data=jsonDecode(await file.readAsString()) as Map<String,dynamic>; await file.delete();
      if(!mounted)return;
      final reportedSuccess=data['status']=='success';
      final reportedVersion=(data['version']??'').toString();
      final versionMatches=reportedVersion==appVersion;
      final success=reportedSuccess&&versionMatches;
      final notes=(data['notes']??'').toString();
      final features=notes.split(RegExp(r'[\r\n]+|•')).map((x)=>x.replaceFirst(RegExp(r'^[-*]\s*'),'').trim()).where((x)=>x.isNotEmpty).toList();
      await showDialog<void>(context:context,barrierDismissible:true,builder:(c)=>_UpdateResultDialog(
        success:success,version:(data['version']??appVersion).toString(),features:features,
        errorCode:success?(data['error_code']??'UPDATE_FAILED').toString():(versionMatches?(data['error_code']??'UPDATE_FAILED').toString():'INSTALLED_VERSION_MISMATCH'),errorMessage:success?(data['error_message']??'سبب غير محدد').toString():(versionMatches?(data['error_message']??'سبب غير محدد').toString():'تم تشغيل نسخة لا تطابق الإصدار المطلوب. أعد تنزيل التحديث من المصدر الرسمي.'),english:english,
        onRetry:()=>Future<void>.delayed(const Duration(milliseconds:250),openAppUpdate)));
    }catch(_){}
  }
  Future<void> _showUpdateFailure(String code,String message) async {
    if(!mounted)return;
    await showDialog<void>(context:context,barrierDismissible:true,builder:(c)=>_UpdateResultDialog(
      success:false,version:updateVersion??appVersion,features:const [],errorCode:code,errorMessage:message,english:english,
      onRetry:()=>Future<void>.delayed(const Duration(milliseconds:250),openAppUpdate)));
  }

  String _ui(String ar){
    const labels=<String,String>{
      'تعذر تسجيل الدخول':'Unable to sign in',
      'الخادم لم يُرجع جلسة دخول':'The server did not return a login session',
      'تم إرسال كود التحقق إلى تيليجرام.':'A verification code was sent to Telegram.',
      'تم تحديث بيانات الإدارة. سجّل الدخول من جديد.':'Admin credentials updated. Please sign in again.',
      'تعذر فحص التحديثات':'Unable to check for updates',
      'يتوفر تحديث جديد':'An update is available',
      'أنت تستخدم أحدث إصدار':'You are using the latest version',
      'تعذر فحص التحديث':'Unable to check for updates',
      'أنت تستخدم أحدث إصدار من التطبيق.':'You are using the latest app version.',
      'تحديث التطبيق متاح':'App update available',
      'حسنًا':'OK',
      'رابط تحديث Windows غير صالح أو غير آمن.':'The Windows update link is invalid or unsafe.',
      'جاري تنزيل التحديث... لا تغلق التطبيق.':'Downloading update… Do not close the app.',
      'تعذر تنزيل ملف التحديث':'Unable to download the update file',
      'فشل تثبيت التحديث':'Update installation failed',
      'حركة مالية':'Financial transaction',
      'لا توجد مقارنة':'No comparison available',
      'تشغيل':'Operations',
      'استضافة وخدمات':'Hosting and services',
      'تسويق وإعلانات':'Marketing and advertising',
      'عمولات ورسوم':'Commissions and fees',
      'أخرى':'Other',
      'إلغاء':'Cancel',
      'حفظ':'Save',
      'زائر':'Visitor',
      'بدون بريد':'No email',
      'محادثة':'Conversation',
      'محادثة العميل':'Customer conversation',
      'رسالة من إدارة المنصة':'Message from platform administration',
      'الإدارة':'Admin',
      'العميل':'Customer',
      'المساعد':'Assistant',
      'اكتب رد الإدارة':'Write an admin reply',
      'إرسال الرد':'Send reply',
      'إنهاء المحادثة':'Close conversation',
      'تم تغيير الباقة وتحديث السعر والثيم':'Plan, price, and theme updated.',
      'باقة':'Plan',
      'غير مطلوب/غير مسجل':'Not required / not recorded',
      'موافقة':'Approve',
      'رفض':'Reject',
      'جنيه':'EGP',
      'حالة الطلب:':'Request status:',
      'الدفع:':'Payment:',
      'تم التحقق من الدفع':'Payment verified',
      'بانتظار التحقق من الدفع':'Awaiting payment verification',
      'لم يُنشأ بعد':'Not created yet',
      'تمت الموافقة على تغيير الباقة':'Plan change approved',
      'تم رفض طلب تغيير الباقة':'Plan change request rejected',
      'تم اعتماد التجديد':'Renewal approved',
      'تم رفض التجديد':'Renewal rejected',
      'نشاط جديد':'New activity',
      'يتوفر تحديث جديد:':'Update available:',
      'أنت تستخدم أحدث إصدار (':'You are using the latest version (',
      'جاري فحص الإصدار...':'Checking version…',
      'الإصدار الحالي':'Current version',
      'تحديث':'Update',
      'فحص تحديثات التطبيق':'Check for app updates',
      'الإصدار الحالي ':'Current version ',
      'الإصدار ':'Version ',
      'متاح. سيتم تثبيت تحديثات iPhone من خلال TestFlight أو App Store بعد نشر النسخة الموقّعة هناك.':'is available. iPhone updates are installed through TestFlight or the App Store after the signed build is published.',
      'اضغط لعرض طريقة التحديث':'Tap to view update instructions',
      'مصروف':'Expense',
      'التجربة':'Trial',
      'لا توجد متاجر نشطة لبدء محادثة معها.':'There are no active stores to start a conversation with.',
      'اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.':'Enter a subject and a message of at least 5 characters.',
      'تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.':'The first message was sent and the conversation was opened in the customer account.',
      'إغلاق':'Close',
      'إشعار جديد':'New notification',
      'طلب':'Request',
      'متجر':'Store',
      'جاري تحميل بيانات الدفع...':'Loading payment details…',
      'الإصدار':'Version',
      'فحص':'Check',
      'جهاز':'Device',
      'آخر نشاط:':'Last activity:',
      'سجل تسجيلات الدخول':'Login history',
      'الأجهزة المسجل منها الدخول':'Signed-in devices',
      'أرقام':'digits',
      'إلغاء القفل':'Disable PIN',
      'تم إيقاف PIN':'PIN disabled',
      'إنشاء PIN من ':'Create a ',
      'تم حفظ PIN بأمان على الجهاز':'PIN saved securely on this device',
      'الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.':'In-app notifications work while the app is open. Background notifications require APNs setup.',
      'برق الخفاش':'Bat lightning',
      'البنفسجي السيبراني':'Cyber purple',
      'الأحمر الدموي':'Crimson red',
      'الأخضر':'Green',
      'الأزرق الجليدي':'Ice blue',
      'الوردي':'Pink',
      'تم تحديث إتاحة التواصل للعملاء':'Customer contact availability updated',
      'متاح للعملاء · إيقاف الشات بالكامل':'Available to customers · Disable all chats',
      'غير متاح حاليًا · إعادة فتح الشات':'Currently unavailable · Reopen chat',
      'عميل':'Customer',
      'تعذر فتح إدارة الاشتراك':'Unable to open subscription management',
      'مركز التحكم في الباقات والدفع':'Plans and payments control center',
      'نسب الخصم':'Discount rates',
      'كل نسبة مستقلة. اكتب 0% لإلغاء الخصم تمامًا.':'Each rate is independent. Enter 0% to remove the discount completely.',
      'خصم الشهري %':'Monthly discount %',
      'خصم السنوي %':'Annual discount %',
      'إعداد كل باقة':'Configure each plan',
      'متاحة':'Available',
      'اسم الباقة':'Plan name',
      'السعر الأساسي الشهري بالجنيه':'Base monthly price (EGP)',
      'وصف الباقة':'Plan description',
      'ترتيب الظهور':'Display order',
      'حد المنتجات · -1 غير محدود':'Product limit · -1 means unlimited',
      'حد الطلبات · -1 غير محدود':'Order limit · -1 means unlimited',
      'عدد الثيمات':'Number of themes',
      'المخزون':'Inventory',
      'أساسي':'Basic',
      'متقدم':'Advanced',
      'التحليلات':'Analytics',
      'التخصيص':'Customization',
      'محدود':'Limited',
      'محسن':'Enhanced',
      'كامل':'Full',
      'مستوى الدعم':'Support level',
      'عادي':'Standard',
      'أولوية':'Priority',
      'أولوية قصوى':'Highest priority',
      'إتاحة المكالمات للعملاء':'Customer call availability',
      'تحكم مركزي في ظهور خيارات الاتصال داخل واجهة العملاء.':'Centrally control which calling options appear in the customer interface.',
      'وضع المكالمات':'Calling mode',
      'إيقاف كل المكالمات وإخفاء الخيار':'Disable all calls and hide the option',
      'مكالمات صوتية فقط':'Audio calls only',
      'مكالمات صوت وفيديو':'Audio and video calls',
      'وسائل الدفع لتجديد الاشتراكات':'Subscription renewal payment methods',
      'رقم المحفظة':'Wallet number',
      'تفعيل المحفظة':'Enable wallet',
      'عنوان InstaPay':'InstaPay address',
      'تفعيل InstaPay':'Enable InstaPay',
      'اسم مستخدم Telda':'Telda username',
      'تفعيل Telda':'Enable Telda',
      'رقم واتساب الدعم (اختياري)':'Support WhatsApp number (optional)',
      'تم حفظ إعدادات الباقات والخصومات ووسائل الدفع':'Plan, discount, and payment settings saved',
      'حفظ كل الإعدادات':'Save all settings',
      'إدارة كوبونات الاشتراك':'Subscription coupon management',
      'كود الخصم':'Discount code',
      'توليد كود':'Generate code',
      'نسبة الخصم %':'Discount percentage %',
      'الحد الأقصى للاستخدام':'Maximum number of uses',
      'راجع الكود ونسبة الخصم وحد الاستخدام':'Check the code, discount rate, and usage limit',
      'تم إنشاء الكوبون':'Coupon created',
      'إنشاء كوبون':'Create coupon',
      'لا توجد كوبونات حتى الآن':'There are no coupons yet',
      'استخدام':'Use',
      'محجوز':'Reserved',
      'التحكم في الأصوات':'Sound controls',
      'تحكم مستقل في مستوى كل مؤثر صوتي، والتغييرات محفوظة على الجهاز.':'Adjust each sound effect independently. Changes are saved on this device.',
      'صوت الضغط على أيقونات القائمة':'Menu icon click sound',
      'صوت النجاح والتأكيد':'Success and confirmation sound',
      'صوت الخطأ والتنبيه':'Error and alert sound',
      'صوت الإشعارات':'Notification sound',
      'إدارة الباقات ووسائل الدفع':'Manage plans and payment methods',
      'الأسعار والخصومات ومميزات كل باقة وطرق الدفع وتفعيلها':'Prices, discounts, plan features, payment methods, and activation',
      'إدارة كوبونات الخصم':'Manage discount coupons',
      'إنشاء أكواد خصم وتحديد النسبة وعدد مرات الاستخدام':'Create discount codes and set the rate and usage limit'
    };
    if(!english)return ar;
    return labels[ar]??ar;
  }
  String _statusLabel(dynamic value){
    final raw=value?.toString()??'';
    const englishStatuses=<String,String>{'pending':'Pending','approved':'Approved','rejected':'Rejected','resolved':'Resolved','open':'Open','closed':'Closed','completed':'Completed','active':'Active','suspended':'Suspended','paid':'Paid','failed':'Failed','in_progress':'In progress','waiting_customer':'Waiting for customer'};
    const arabicStatuses=<String,String>{'pending':'قيد المراجعة','approved':'تمت الموافقة','rejected':'مرفوض','resolved':'تم الحل','open':'مفتوحة','closed':'مغلقة','completed':'مكتمل','active':'نشط','suspended':'موقوف','paid':'مدفوع','failed':'فشل','in_progress':'قيد العمل','waiting_customer':'بانتظار العميل'};
    return english?(englishStatuses[raw]??_ui(raw)):(arabicStatuses[raw]??_ui(raw));
  }
  String _themeLabel(ThemePreset preset)=>_ui(preset.name);
  Future<void> _restoreLanguage() async {final saved=await storage.read(key:'app_language');if(mounted)setState(()=>english=saved=='en');}
  Future<void> _toggleLanguage() async {setState(()=>english=!english);await storage.write(key:'app_language',value:english?'en':'ar');}
  Future<void> _restoreSurfaceOpacity() async {
    final saved=double.tryParse((await storage.read(key:'surface_opacity'))??'');if(saved!=null)selectedSurfaceOpacity.value=saved.clamp(.35,.96).toDouble();
    Future<bool> readBool(String key,bool fallback)async=>((await storage.read(key:key))??(fallback?'1':'0'))=='1';
    backdropRainEnabled.value=await readBool('backdrop_rain',true);
    backdropBatsEnabled.value=await readBool('backdrop_bats',true);
    backdropLightningEnabled.value=await readBool('backdrop_lightning',true);
    backdropReducedMotion.value=await readBool('backdrop_reduced_motion',false);
    backdropAdaptivePerformance.value=await readBool('backdrop_adaptive',false);
    final rainSpeed=double.tryParse((await storage.read(key:'backdrop_rain_speed'))??'1')??1;
    final batSpeed=double.tryParse((await storage.read(key:'backdrop_bat_speed'))??'1')??1;
    backdropRainSpeed.value=rainSpeed.clamp(.35,2.5).toDouble();
    backdropBatSpeed.value=batSpeed.clamp(.35,2.5).toDouble();
    final customPath=await storage.read(key:'custom_backdrop_path');
    if(customPath!=null&&await File(customPath).exists())customBackdropPath.value=customPath;
    final scene=int.tryParse((await storage.read(key:'backdrop_scene'))??'0')??0;
    selectedBackdropScene.value=scene.clamp(0,10).toInt();
  }
  Future<void> _pickCustomBackdrop() async {
    try{
      final picked=await FilePicker.platform.pickFiles(type:FileType.custom,allowedExtensions:['png','jpg','jpeg','webp','gif'],withData:false);
      if(picked==null||picked.files.isEmpty)return;
      final selected=picked.files.single;
      final source=selected.path;
      if(source==null)throw Exception(_tx('تعذر قراءة مسار الصورة المختارة.','Could not read the selected image path.'));
      final ext=selected.name.split('.').last.toLowerCase();
      if(!['png','jpg','jpeg','webp','gif'].contains(ext))throw Exception(_tx('نوع الملف غير مدعوم.','Unsupported image format.'));
      final file=File(source),length=await file.length();
      if(length>25*1024*1024)throw Exception(_tx('حجم الخلفية يجب ألا يتجاوز 25 ميجابايت.','Background file must be 25 MB or smaller.'));
      final directory=await getApplicationSupportDirectory();
      final destination=File('${directory.path}${Platform.pathSeparator}khofash_custom_background.$ext');
      if(await destination.exists())await destination.delete();
      await file.copy(destination.path);
      customBackdropPath.value=destination.path;
      await storage.write(key:'custom_backdrop_path',value:destination.path);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم تطبيق الخلفية وحفظها على الجهاز.','Background applied and saved on this device.'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _clearCustomBackdrop() async {
    final path=customBackdropPath.value;
    if(path!=null){try{final file=File(path);if(await file.exists())await file.delete();}catch(_){}}
    customBackdropPath.value=null;
    await storage.delete(key:'custom_backdrop_path');
    if(mounted)setState((){});
  }
  Future<void> _saveBackdropScene(int value) async {customBackdropPath.value=null;await storage.delete(key:'custom_backdrop_path');selectedBackdropScene.value=value.clamp(0,10).toInt();await storage.write(key:'backdrop_scene',value:selectedBackdropScene.value.toString());if(mounted)setState((){});}
  Future<void> _saveBackdropOption(ValueNotifier<bool> notifier,String key,bool value)async{
    notifier.value=value;await storage.write(key:key,value:value?'1':'0');if(mounted)setState((){});
  }
  Future<void> _saveSurfaceOpacity(double value) async {final v=value.clamp(.35,.96).toDouble();selectedSurfaceOpacity.value=v;await storage.write(key:'surface_opacity',value:v.toStringAsFixed(2));if(mounted)setState((){});}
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
      if(response.statusCode!=200)throw Exception('${_ui('تعذر فحص التحديثات')} (HTTP ${response.statusCode})');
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
        windowsUpdateSha256=(data['windows_sha256']??'').toString().toLowerCase();
        iosUpdateUrl=(data['ios_url']??'').toString();
      });
      if(!silent){
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(available?'${_ui('يتوفر تحديث جديد:')} $latest':'${_ui('أنت تستخدم أحدث إصدار (')}$current)')));
      }
    }catch(e){
      if(!silent&&mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text('${_ui('تعذر فحص التحديث')}: ${e.toString().replaceFirst('Exception: ','')}')));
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
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('أنت تستخدم أحدث إصدار من التطبيق.'))));
      return;
    }
    if(Platform.isWindows){
      await _downloadAndInstallWindowsUpdate();
      return;
    }
    if(Platform.isIOS){
      if(!mounted)return;
      showDialog<void>(context:context,builder:(c)=>AlertDialog(
        title:Text(_ui('تحديث التطبيق متاح')),
        content:Text('${_ui('الإصدار ')}${updateVersion??''} ${_ui('متاح. سيتم تثبيت تحديثات iPhone من خلال TestFlight أو App Store بعد نشر النسخة الموقّعة هناك.')}\n\n${updateNotes??''}'),
        actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_ui('حسنًا')))],
      ));
    }
  }

  Future<void> _downloadAndInstallWindowsUpdate() async {
    final target=windowsUpdateUrl??'';
    final uri=Uri.tryParse(target);
    if(uri==null||uri.scheme!='https'||!(uri.host=='github.com'||(uri.host=='mashro3-saas.pages.dev'&&uri.path=='/api/admin-app-update/download'))){
      await _showUpdateFailure('INVALID_UPDATE_URL','رابط تحديث Windows غير صالح أو غير آمن.'); return;
    }
    final temp=await Directory.systemTemp.createTemp('khofash_update_');
    final archive=File('${temp.path}\\khofash-update.zip');
    double progress=0;
    int received=0,total=0;
    StateSetter? updateProgress;
    var speedBytesPerSecond=0.0;
    var etaSeconds=0;
    final progressDialog=showDialog<void>(
      context:context,barrierDismissible:false,
      builder:(dialogContext)=>StatefulBuilder(builder:(dialogContext,setDialogState){
        updateProgress=setDialogState;
        final receivedMb=(received/1048576).toStringAsFixed(1);
        final totalText=total>0?' / ${(total/1048576).toStringAsFixed(1)} MB':'';
        return PopScope(canPop:false,child:AlertDialog(
          title:Row(children:[const SizedBox(width:20,height:20,child:CircularProgressIndicator(strokeWidth:2.4)),const SizedBox(width:12),Expanded(child:Text(_tx('جاري تنزيل ملفات التحديث','Downloading update files')))]),
          content:Column(mainAxisSize:MainAxisSize.min,crossAxisAlignment:CrossAxisAlignment.stretch,children:[
            Text(_tx('التطبيق سيظل مفتوحًا حتى يكتمل التنزيل.','The app will stay open until the download is complete.'),style:const TextStyle(color:Colors.white70)),
            const SizedBox(height:18),LinearProgressIndicator(value:total>0?progress:null,minHeight:7),const SizedBox(height:10),
            Text(total>0?'${(progress*100).toStringAsFixed(0)}%  •  $receivedMb$totalText':'$receivedMb MB',textAlign:TextAlign.center,style:const TextStyle(fontWeight:FontWeight.w700)),
            if(speedBytesPerSecond>0)Text('${(speedBytesPerSecond/1048576).toStringAsFixed(2)} MB/s  •  ${etaSeconds>0?'~${(etaSeconds/60).ceil()} min متبقية':'جارٍ الحساب'}',textAlign:TextAlign.center,style:const TextStyle(color:Colors.white60,fontSize:12)),
          ]),
        ));
      }),
    );
    try{
      final downloadClock=Stopwatch()..start();
    var lastSpeedSample=0;
    var lastSpeedBytes=0;
    received=await archive.exists()?await archive.length():0;
    final client=http.Client();
    try{
      var completed=false;
      Object? lastDownloadError;
      for(var attempt=0;attempt<4&&!completed;attempt++){
        try{
          final headers=<String,String>{'Accept':'application/octet-stream','Cache-Control':'no-cache'};
          if(received>0)headers['Range']='bytes=$received-';
          final request=http.Request('GET',uri)..followRedirects=true..headers.addAll(headers);
          final response=await client.send(request).timeout(const Duration(seconds:45));
          if(response.statusCode==416&&received>1000000){completed=true;break;}
          if(response.statusCode!=200&&response.statusCode!=206){
            throw Exception('DOWNLOAD_HTTP_${response.statusCode}: تعذر تنزيل ملف التحديث.');
          }
          final append=response.statusCode==206&&received>0;
          if(!append)received=0;
          final contentRange=response.headers['content-range'];
          final rangeMatch=contentRange==null?null:RegExp(r'/([0-9]+)$').firstMatch(contentRange);
          total=rangeMatch!=null?int.parse(rangeMatch.group(1)!):(response.contentLength??0)+(append?received:0);
          final sink=archive.openWrite(mode:append?FileMode.append:FileMode.write);
          try{
            await for(final chunk in response.stream.timeout(const Duration(seconds:35))){
              sink.add(chunk);
              received+=chunk.length;
              final elapsed=downloadClock.elapsedMilliseconds;
              if(elapsed-lastSpeedSample>=500){
                speedBytesPerSecond=(received-lastSpeedBytes)*1000/(elapsed-lastSpeedSample);
                lastSpeedSample=elapsed;
                lastSpeedBytes=received;
                etaSeconds=speedBytesPerSecond>0&&total>received?((total-received)/speedBytesPerSecond).ceil():0;
              }
              if(total>0)progress=(received/total).clamp(0.0,1.0).toDouble();
              updateProgress?.call((){});
            }
            await sink.flush();
          } finally {await sink.close();}
          if(total>0&&received<total)throw TimeoutException('The update download ended before all bytes arrived.');
          completed=true;
        }catch(error){
          lastDownloadError=error;
          if(attempt==3)rethrow;
          await Future<void>.delayed(Duration(seconds:1<<attempt));
        }
      }
      if(!completed)throw Exception('DOWNLOAD_RETRIES_EXHAUSTED: ${lastDownloadError??'تعذر إكمال التنزيل.'}');
    } finally {client.close();}

      final downloadedLength=await archive.length();
      if(downloadedLength<1000000)throw Exception('DOWNLOAD_TOO_SMALL: ملف التحديث الذي تم تنزيله غير مكتمل.');
      final headerFile=await archive.open();
      final header=await headerFile.read(4);
      await headerFile.close();
      if(header.length<4||header[0]!=0x50||header[1]!=0x4b||header[2]!=0x03||header[3]!=0x04){
        throw Exception('DOWNLOAD_INVALID_ZIP: الملف الذي تم تنزيله ليس حزمة ZIP صالحة.');
      }
      final expectedDigest=(windowsUpdateSha256??'').trim().toLowerCase();
      if(!RegExp(r'^[a-f0-9]{64}      if(mounted&&Navigator.of(context,rootNavigator:true).canPop())Navigator.of(context,rootNavigator:true).pop();
      await progressDialog;
      if(!mounted)return;

      final sizeMb=(downloadedLength/1048576).toStringAsFixed(1);
      final installNow=await showDialog<bool>(
        context:context,barrierDismissible:false,
        builder:(dialogContext)=>AlertDialog(
          title:Row(children:[const Icon(Icons.verified_rounded,color:Colors.lightGreenAccent,size:28),const SizedBox(width:10),Expanded(child:Text(_tx('الملفات جاهزة للتثبيت','Files ready to install')))]),
          content:Text('${_tx('تم تنزيل ملفات الإصدار','Version files downloaded')} ${updateVersion??''} ($sizeMb MB).\n\n${_tx('التطبيق لم يُغلق حتى الآن. اضغط بدء التثبيت عندما تكون جاهزًا.','The app is still open. Choose Install now when you are ready.')}'),
          actions:[
            TextButton(onPressed:()=>Navigator.pop(dialogContext,false),child:Text(_tx('تأجيل','Later'))),
            FilledButton.icon(onPressed:()=>Navigator.pop(dialogContext,true),icon:const Icon(Icons.system_update_alt),label:Text(_tx('بدء التثبيت','Install now'))),
          ],
        ),
      );
      if(installNow!=true){
        await temp.delete(recursive:true);
        if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم تجهيز التحديث ويمكنك تثبيته لاحقًا.','The update is ready and can be installed later.'))));
        return;
      }

      final installDir=File(Platform.resolvedExecutable).parent.path;
      final exeName=Platform.resolvedExecutable.split(Platform.pathSeparator).last;
      final script=File('${temp.path}\\install-update.ps1');
      final statusPath=_updateStatusPath;
      final installerScriptText=await rootBundle.loadString('assets/install-update.ps1');
      // Windows PowerShell 5.1 reliably reads UTF-16LE scripts with a BOM.
      // Writing UTF-8 without a BOM can be decoded using the active ANSI code page.
      final installerScriptBytes=BytesBuilder(copy:false)..add([0xFF,0xFE]);
      for(final unit in installerScriptText.codeUnits){
        installerScriptBytes.add([unit&0xFF,(unit>>8)&0xFF]);
      }
      final expectedInstallerBytes=installerScriptBytes.takeBytes();
      await script.writeAsBytes(expectedInstallerBytes,flush:true);
      final actualInstallerBytes=await script.readAsBytes();
      // Compare each byte at its actual offset; byte values are not array indices.
      final installerBytesMatch =
          actualInstallerBytes.length == expectedInstallerBytes.length &&
          expectedInstallerBytes.asMap().entries.every(
            (entry) => actualInstallerBytes[entry.key] == entry.value,
          );
      if (!installerBytesMatch) {
        throw Exception('INSTALLER_SCRIPT_WRITE_MISMATCH: تعذر التحقق من سلامة ملف التثبيت بعد كتابته.');
      }
      final readyFile=File('${temp.path}\\installer-ready.flag');
      final logFile=File('${temp.path}\\installer.log');
      await logFile.writeAsString('[DART] Preparing installer process.\r\n',flush:true);
      final windowsRoot=Platform.environment['WINDIR']??r'C:\Windows';
      final powershellPath='$windowsRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
      if(!await File(powershellPath).exists()){
        throw Exception('POWERSHELL_NOT_FOUND: تعذر العثور على Windows PowerShell في المسار الافتراضي.');
      }
      final installer=await Process.start(powershellPath,[
        '-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',script.path,
        '-ProcessId',pid.toString(),'-Archive',archive.path,'-InstallDir',installDir,'-ExeName',exeName,
        '-WorkDir',temp.path,'-StatusPath',statusPath,'-Version',updateVersion??'','-Notes',updateNotes??'',
        '-ReadyPath',readyFile.path,'-LogPath',logFile.path
      ],workingDirectory:temp.path,mode:ProcessStartMode.normal);
      final stdoutBuffer=StringBuffer(),stderrBuffer=StringBuffer();
      installer.stdout.transform(utf8.decoder).listen(stdoutBuffer.write);
      installer.stderr.transform(utf8.decoder).listen(stderrBuffer.write);
      int? installerExitCode;
      unawaited(installer.exitCode.then((value){installerExitCode=value;}));
      if(installer.pid<=0)throw Exception('INSTALLER_START_FAILED: تعذر تشغيل أداة تثبيت التحديث.');
      await logFile.writeAsString('[DART] PowerShell started with PID ${installer.pid}.\r\n',mode:FileMode.append,flush:true);
      var installerReady=false;
      for(var attempt=0;attempt<75;attempt++){
        if(await readyFile.exists()){installerReady=true;break;}
        if(installerExitCode!=null)break;
        await Future<void>.delayed(const Duration(milliseconds:200));
      }
      if(!installerReady){
        final logDetail=await logFile.exists()?await logFile.readAsString().catchError((_)=>''):'';
        final diagnostics=[
          if(logDetail.trim().isNotEmpty)logDetail.trim(),
          if(stdoutBuffer.toString().trim().isNotEmpty)'STDOUT: ${stdoutBuffer.toString().trim()}',
          if(stderrBuffer.toString().trim().isNotEmpty)'STDERR: ${stderrBuffer.toString().trim()}',
          if(installerExitCode!=null)'PowerShell exit code: $installerExitCode',
          if(installerExitCode==null)'لم تظهر إشارة الجاهزية خلال 15 ثانية.'
        ].join('\n');
        throw Exception('INSTALLER_NOT_READY: تعذر تأكيد بدء أداة التثبيت. $diagnostics');
      }
      await logFile.writeAsString('[DART] Installer ready handshake received.\r\n',mode:FileMode.append,flush:true);
      exit(0);
    }catch(e){
      final message=e.toString().replaceFirst('Exception: ','');
      final code=message.startsWith('DOWNLOAD_HTTP_')||message.startsWith('DOWNLOAD_TOO_SMALL')||message.startsWith('DOWNLOAD_INVALID_ZIP')?'DOWNLOAD_FAILED':'UPDATE_PREPARATION_FAILED';
      if(mounted&&Navigator.of(context,rootNavigator:true).canPop())Navigator.of(context,rootNavigator:true).pop();
      await progressDialog;
      final logFile=File('${temp.path}\\installer.log');
      final logDetail=await logFile.exists()?await logFile.readAsString().catchError((_)=>''):'';
      await temp.delete(recursive:true).catchError((_)=>temp);
      await _showUpdateFailure(code,logDetail.isEmpty?message:'$message\n\n$logDetail');
    }
  }
  void _showDynamicIslandNotification(Map<String,dynamic> item){
    if(!mounted)return;_playNotification();_notificationOverlay?.remove();
    final accent=themePresets[selectedThemeIndex.value].accent,title=item['title']?.toString()??_tx('إشعار جديد','New notification');
    final subtitle=[item['store_name']?.toString()??'',item['detail']?.toString()??''].where((x)=>x.trim().isNotEmpty).join(' · ');
    late OverlayEntry entry;
    entry=OverlayEntry(builder:(overlayContext)=>Positioned(top:MediaQuery.paddingOf(overlayContext).top+8,left:0,right:0,child:Material(color:Colors.transparent,child:Center(child:_DynamicIslandToast(title:title,detail:subtitle.isEmpty?_tx('لديك نشاط جديد','You have a new update'):subtitle,icon:_notificationIcon(item['type']?.toString()??''),accent:accent,onDismiss:(){if(identical(_notificationOverlay,entry)){entry.remove();_notificationOverlay=null;}})))));
    _notificationOverlay=entry;Overlay.of(context,rootOverlay:true).insert(entry);
  }
  Future<void> _pollNotifications() async {
    try{
      final n=await Api.request('/api/admin/notifications',cookie:widget.cookie),chatResult=await Api.request('/api/admin/chat',cookie:widget.cookie);
      if(mounted)setState(()=>chats=(chatResult['chats'] as List?)??[]);
      final fresh=(n['notifications'] as List?)??[];
      if(!notificationsPrimed){seenNotificationIds.addAll(fresh.map((x)=>x['id'].toString()));notificationsPrimed=true;}
      else{final unseen=fresh.where((x)=>!seenNotificationIds.contains(x['id'].toString())).toList();seenNotificationIds.addAll(unseen.map((x)=>x['id'].toString()));if(unseen.isNotEmpty&&mounted){setState(()=>notifications=fresh);_showDynamicIslandNotification(Map<String,dynamic>.from(unseen.first as Map));}}
    }catch(_){}
  }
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
      final controls=await Api.request('/api/admin/settings',cookie:widget.cookie);
      final cp=await Api.request('/api/admin/call-permissions',cookie:widget.cookie);
      final ba=await Api.request('/api/admin/ban-appeals',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final ar=await Api.request('/api/admin/archived-accounts',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final tr=await Api.request('/api/admin/support-trash',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final insightData=await Api.request('/api/admin/insights',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final automationData=await Api.request('/api/admin/automation-rules',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final controlSettings=Map<String,dynamic>.from(controls['settings']??{});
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
      callPermissions=(cp['customers'] as List?)??[];
      banAppeals=(ba['appeals'] as List?)??[];
      archivedAccounts=(ar['archives'] as List?)??[];
      supportTrashTickets=(tr['tickets'] as List?)??[];
      supportTrashMessages=(tr['messages'] as List?)??[];
      automationSummary=Map<String,dynamic>.from(insightData['summary']??{});
      healthCustomers=(insightData['customers'] as List?)??[];
      slaTickets=(insightData['sla_tickets'] as List?)??[];
      automationRules=(automationData['rules'] as List?)??[];
      automationEvents=(automationData['events'] as List?)??[];
      chatAvailable=controlSettings['chat_availability']!='unavailable';
      voiceCallsEnabled=controlSettings['voice_calls_enabled']=='1'||controlSettings['voice_calls_enabled']==1||controlSettings['voice_calls_enabled']==true;
      videoCallsEnabled=controlSettings['video_calls_enabled']=='1'||controlSettings['video_calls_enabled']==1||controlSettings['video_calls_enabled']==true;
      if(!notificationsPrimed){seenNotificationIds.addAll(notifications.map((x)=>x['id'].toString()));notificationsPrimed=true;}
    }catch(e){error=e.toString().replaceFirst('Exception: ','');}
    if(mounted)setState(()=>busy=false);
  }
  Widget _pageTransition(Widget child,Animation<double> animation){
    final curved=CurvedAnimation(parent:animation,curve:Curves.easeOutCubic,reverseCurve:Curves.easeInCubic);
    return FadeTransition(opacity:curved,child:SlideTransition(
      position:Tween<Offset>(begin:const Offset(0,.035),end:Offset.zero).animate(curved),
      child:ScaleTransition(scale:Tween<double>(begin:.985,end:1).animate(curved),child:child),
    ));
  }
  @override Widget build(BuildContext context){
    final pages=[_overview(),_finance(),_chatInbox(),_requests(),_notifications(),_settings(),_automationHub()];
    return Directionality(textDirection:english?TextDirection.ltr:TextDirection.rtl,child:Scaffold(
      appBar:AppBar(title:Row(mainAxisSize:MainAxisSize.min,children:[Container(
  width:38,
  height:38,
  decoration:BoxDecoration(
    shape:BoxShape.circle,
    color:themePresets[selectedThemeIndex.value].surface,
    border:Border.all(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.65)),
  ),
  child:Stack(
    fit:StackFit.expand,
    children:[
      ClipOval(
        child:SvgPicture.asset('assets/baynzo-mark.svg',fit:BoxFit.contain),
      ),
      Positioned(
        right:0,
        bottom:0,
        child:Container(
          width:14,
          height:14,
          decoration:BoxDecoration(
            color:themePresets[selectedThemeIndex.value].surface,
            shape:BoxShape.circle,
            border:Border.all(color:themePresets[selectedThemeIndex.value].accent),
          ),
          child:Icon(
            emblemIcons[selectedEmblemIndex.value.clamp(0,emblemIcons.length-1).toInt()],
            size:9,
            color:themePresets[selectedThemeIndex.value].accent,
          ),
        ),
      ),
    ],
  ),
),const SizedBox(width:9),const Flexible(child:Text('BAYNZO ADMIN',overflow:TextOverflow.ellipsis,style:TextStyle(fontWeight:FontWeight.w900,letterSpacing:1.1)))]),actions:[IconButton(tooltip:_tx('محادثات العملاء','Customer chats'),onPressed:(){_playMenuClick();setState(()=>tab=2);},icon:Badge(isLabelVisible:chats.isNotEmpty,label:Text('${chats.length}'),child:const Icon(Icons.forum_outlined))),IconButton(tooltip:_tx('تغيير اللغة','Change language'),onPressed:_toggleLanguage,icon:Text(english?'ع':'EN',style:const TextStyle(fontWeight:FontWeight.w900))),if(updateAvailable)IconButton(tooltip:_tx('تحديث التطبيق متاح','App update available'),onPressed:openAppUpdate,icon:const Icon(Icons.system_update_alt,color:Colors.lightGreenAccent)),IconButton(tooltip:_tx('فحص تحديث التطبيق','Check for app updates'),onPressed:()=>checkForAppUpdate(),icon:const Icon(Icons.update)),IconButton(tooltip:_tx('الإعدادات','Settings'),onPressed:(){_playMenuClick();setState(()=>tab=5);},icon:const Icon(Icons.settings_outlined)),IconButton(tooltip:_tx('تحديث البيانات','Refresh data'),onPressed:load,icon:const Icon(Icons.refresh))]),
      body:SafeArea(child:LayoutBuilder(builder:(context,constraints){
        if(busy)return const Center(child:CircularProgressIndicator());
        if(error!=null)return Center(child:Padding(padding:const EdgeInsets.all(20),child:Text(error!,textAlign:TextAlign.center)));
        final content=AnimatedSwitcher(
          duration:const Duration(milliseconds:420),reverseDuration:const Duration(milliseconds:280),
          switchInCurve:Curves.easeOutCubic,switchOutCurve:Curves.easeInCubic,
          transitionBuilder:_pageTransition,
          child:Stack(key:ValueKey<int>(tab),children:[
            const Positioned.fill(child:_LightningBackdrop()),
            Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:1180),child:pages[tab])),
          ]),
        );
        if(constraints.maxWidth<900)return content;
        return Row(children:[
          NavigationRail(
            backgroundColor:themePresets[selectedThemeIndex.value].surface,
            selectedIndex:tab,
            onDestinationSelected:(v){_playMenuClick();setState(()=>tab=v);},
            labelType:NavigationRailLabelType.all,
            destinations:[
              NavigationRailDestination(icon:Icon(Icons.dashboard_outlined),label:Text(_tx('الرئيسية','Home'))),
              NavigationRailDestination(icon:Icon(Icons.insights_outlined),label:Text(_tx('التحليل','Analytics'))),
              NavigationRailDestination(icon:Icon(Icons.forum_outlined),label:Text(_tx('الشات','Chats'))),
              NavigationRailDestination(icon:Icon(Icons.receipt_long_outlined),label:Text(_tx('الطلبات','Requests'))),
              NavigationRailDestination(icon:Icon(Icons.notifications_outlined),label:Text(_tx('الإشعارات','Alerts'))),
              NavigationRailDestination(icon:Icon(Icons.settings_outlined),label:Text(_tx('الإعدادات','Settings'))),
              NavigationRailDestination(icon:Icon(Icons.auto_awesome_outlined),label:Text(_tx('الذكاء والأتمتة','Automation'))),
            ],
          ),
          const VerticalDivider(width:1),
          Expanded(child:content),
        ]);
      })),
      bottomNavigationBar:MediaQuery.of(context).size.width<900?NavigationBar(selectedIndex:tab,onDestinationSelected:(v){_playMenuClick();setState(()=>tab=v);},destinations:[
        NavigationDestination(icon:Icon(Icons.dashboard_outlined),label:_tx('الرئيسية','Home')),
        NavigationDestination(icon:Icon(Icons.insights_outlined),label:_tx('التحليل','Analytics')),
        NavigationDestination(icon:Icon(Icons.forum_outlined),label:_tx('الشات','Chats')),
        NavigationDestination(icon:Icon(Icons.receipt_long_outlined),label:_tx('الطلبات','Requests')),
        NavigationDestination(icon:Icon(Icons.notifications_outlined),label:_tx('الإشعارات','Alerts')),
        NavigationDestination(icon:Icon(Icons.settings_outlined),label:_tx('الإعدادات','Settings')),
        NavigationDestination(icon:Icon(Icons.auto_awesome_outlined),label:_tx('الذكاء','Automation')),
      ]):null,
    ));
  }

  String _money(dynamic value)=>(english?'EGP ':'ج.م ')+(double.tryParse(value?.toString()??'0')??0).toStringAsFixed(0);
  String _trend(dynamic value){final n=double.tryParse(value?.toString()??'');if(n==null)return _ui('لا توجد مقارنة');return (n>=0?'↑ ':'↓ ')+n.abs().toStringAsFixed(1)+'%';}
  Future<void> _saveAutomationRule(String key,bool enabled) async {
    final rules=automationRules.map((x)=>Map<String,dynamic>.from(x as Map)).map((x)=>x['key']==key?{...x,'enabled':enabled}:x).toList();
    try{
      await Api.request('/api/admin/automation-rules',method:'PATCH',body:{'rules':rules.map((x)=>{'key':x['key'],'enabled':x['enabled']==true}).toList()},cookie:widget.cookie);
      if(mounted)setState(()=>automationRules=rules);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم تحديث قاعدة التشغيل التلقائي','Automation rule updated'))));
      await load();
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Widget _automationHub(){
    final accent=themePresets[selectedThemeIndex.value].accent;
    Widget metric(String label,dynamic value,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>760?235:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:accent),const SizedBox(height:7),Text(label,style:const TextStyle(color:Colors.white60,fontSize:12)),Text(value?.toString()??'0',style:const TextStyle(fontSize:23,fontWeight:FontWeight.w900))]))));
    String riskLabel(dynamic v)=>v=='high'?_tx('مرتفع','High'):v=='medium'?_tx('متوسط','Medium'):_tx('منخفض','Low');
    return RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
      Row(children:[Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(_tx('الذكاء والأتمتة','Automation & intelligence'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.w900)),Text(_tx('متابعة صحة العملاء وتشغيل قواعد النظام تلقائيًا.','Customer health monitoring and automatic system rules.'),style:const TextStyle(color:Colors.white60,fontSize:12))])),IconButton(onPressed:load,icon:const Icon(Icons.refresh))]),
      const SizedBox(height:14),
      Wrap(spacing:10,runSpacing:10,children:[
        metric(_tx('العملاء النشطون','Active customers'),automationSummary['active'],Icons.verified_user_outlined),
        metric(_tx('عملاء عاليي المخاطر','High-risk customers'),automationSummary['high_risk'],Icons.warning_amber_rounded),
        metric(_tx('اشتراكات تنتهي خلال 30 يوم','Expiring in 30 days'),automationSummary['expiring_30d'],Icons.event_busy_outlined),
        metric(_tx('الإيراد الشهري المتكرر التقديري','Estimated monthly recurring revenue'),_money(automationSummary['estimated_mrr']),Icons.trending_up),
        metric(_tx('تجاوزات وقت استجابة الدعم','Support SLA breaches'),automationSummary['sla_breached'],Icons.timer_off_outlined),
        metric(_tx('إيرادات الطلبات آخر 30 يوم','Order revenue · 30 days'),_money(automationSummary['orders_revenue_30d']),Icons.payments_outlined),
      ]),
      const SizedBox(height:16),
      Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Text(_tx('قواعد التشغيل التلقائي','Automation rules'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)),
        Text(_tx('النظام ينفذ الإشعارات عند وقوع الحدث، من غير متابعة يدوية منك.','The system runs notifications when their events occur, without manual follow-up.'),style:const TextStyle(color:Colors.white60,fontSize:11)),
        const SizedBox(height:8),
        ...automationRules.map((rule)=>SwitchListTile(contentPadding:EdgeInsets.zero,value:rule['enabled']==true,title:Text(rule['label']?.toString()??rule['key']?.toString()??''),onChanged:(v)=>_saveAutomationRule(rule['key'].toString(),v))),
      ]))),
      const SizedBox(height:16),
      Text(_tx('صحة العملاء ومخاطر فقدهم','Customer health & churn risk'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)),
      if(healthCustomers.isEmpty)Text(_tx('لا توجد بيانات كافية حتى الآن.','No customer data yet.'),style:const TextStyle(color:Colors.white60)),
      ...healthCustomers.take(100).map((customer){
        final score=double.tryParse(customer['health_score']?.toString()??'0')??0;
        final risk=customer['churn_risk']?.toString()??'low';
        return Card(child:ListTile(
          leading:CircleAvatar(backgroundColor:(risk=='high'?Colors.redAccent:risk=='medium'?Colors.orangeAccent:Colors.greenAccent).withValues(alpha:.15),child:Text(score.toInt().toString(),style:TextStyle(color:risk=='high'?Colors.redAccent:risk=='medium'?Colors.orangeAccent:Colors.greenAccent,fontWeight:FontWeight.w900))),
          title:Text(customer['store_name']?.toString()??''),
          subtitle:Text('${customer['owner_email']??''} · ${_tx('مخاطر','Risk')}: ${riskLabel(risk)} · ${_tx('آخر طلب','Last order')}: ${customer['last_order_at']??'—'}',maxLines:2,overflow:TextOverflow.ellipsis),
          trailing:Text('${customer['days_to_expiry']??'—'} ${_tx('يوم','days')}',style:const TextStyle(fontSize:11)),
        ));
      }),
      const SizedBox(height:16),
      Text(_tx('متابعة وقت استجابة الدعم','Support response SLA'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)),
      Text(_tx('الهدف: عاجل 30 دقيقة، مرتفع ساعتان، عادي 8 ساعات.','Targets: urgent 30m, high 2h, normal 8h.'),style:const TextStyle(color:Colors.white60,fontSize:11)),
      if(slaTickets.isEmpty)Text(_tx('لا توجد تذاكر مفتوحة.','No open tickets.'),style:const TextStyle(color:Colors.white60)),
      ...slaTickets.take(50).map((ticket)=>Card(child:ListTile(
        leading:Icon(ticket['sla_breached']==true?Icons.warning_amber_rounded:Icons.support_agent,color:ticket['sla_breached']==true?Colors.redAccent:accent),
        title:Text(ticket['subject']?.toString()??''),
        subtitle:Text('${ticket['store_name']??''} · ${ticket['response_minutes']??0}/${ticket['sla_minutes']??0} ${_tx('دقيقة','min')}'),
        trailing:Text(ticket['sla_breached']==true?_tx('متأخر','Overdue'):_tx('ضمن الوقت','On time'),style:TextStyle(color:ticket['sla_breached']==true?Colors.redAccent:Colors.greenAccent,fontSize:10)),
      ))),
      const SizedBox(height:16),
      Text(_tx('سجل التشغيل الآلي','Automation event log'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)),
      if(automationEvents.isEmpty)Text(_tx('سيظهر سجل الإشعارات الآلية هنا بعد تنفيذها.','Automated notification events will appear here.'),style:const TextStyle(color:Colors.white60)),
      ...automationEvents.take(30).map((event)=>ListTile(dense:true,leading:Icon(Icons.bolt,color:accent),title:Text(event['rule_key']?.toString()??''),subtitle:Text('${event['entity_type']??''} · ${event['entity_id']??''} · ${event['created_at']??''}',maxLines:2,overflow:TextOverflow.ellipsis))),
    ]));
  }
  Widget _finance()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('التحليل المالي','Financial analytics'),style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),
    Text(_tx('الإيرادات المحصلة فعليًا والمصروفات المسجلة وصافي الربح مقارنة بالشهر السابق.','Collected revenue, recorded expenses, and net profit compared with the previous month.'),style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Wrap(spacing:10,runSpacing:10,children:[
      _financeStat(_tx('الإيرادات','Revenue'),financeSummary['revenue'],_trend(financeSummary['revenue_change_pct']),Icons.south_west),
      _financeStat(_tx('المصروفات','Expenses'),financeSummary['expenses'],_trend(financeSummary['expense_change_pct']),Icons.north_east),
      _financeStat(_tx('صافي الربح','Net profit'),financeSummary['profit'],_trend(financeSummary['profit_change_pct']),Icons.account_balance_wallet_outlined),
      _marginStat(),
    ]),
    const SizedBox(height:18),
    Row(mainAxisAlignment:MainAxisAlignment.spaceBetween,children:[Text(_tx('السجل الشهري','Monthly ledger'),style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),FilledButton.tonalIcon(onPressed:_addExpense,icon:const Icon(Icons.add),label:Text(_tx('مصروف','Expense')))]),
    ...financeMonthly.map((m){final rev=double.tryParse(m['revenue'].toString())??0,exp=double.tryParse(m['expenses'].toString())??0,profit=rev-exp,maxv=[rev,exp,profit.abs(),1.0].reduce((a,b)=>a>b?a:b);return Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(m['month']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.bold)),
      Text(_tx('إيرادات: ','Revenue: ')+_money(rev)),LinearProgressIndicator(value:(rev/maxv).clamp(0,1),minHeight:7),
      Text(_tx('مصروفات: ','Expenses: ')+_money(exp)),LinearProgressIndicator(value:(exp/maxv).clamp(0,1),minHeight:7),
      Text(_tx('صافي الربح: ','Net profit: ')+_money(profit),style:TextStyle(fontWeight:FontWeight.bold,color:profit>=0?Colors.greenAccent:Colors.redAccent)),
    ])));}),
    const SizedBox(height:12),Text(_tx('آخر الحركات','Recent transactions'),style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...financeEntries.take(35).map((e)=>ListTile(dense:true,leading:Icon(e['source_type']=='expense'?Icons.remove_circle_outline:Icons.add_circle_outline,color:e['source_type']=='expense'?Colors.redAccent:Colors.greenAccent),title:Text(e['description']?.toString()??_ui('حركة مالية')),subtitle:Text((e['created_at']??'').toString()+' · '+_ui((e['category']??e['source_type']??'').toString())),trailing:Text((e['source_type']=='expense'?'-':'+')+_money(e['amount_egp'])))),
  ]));
  Widget _financeStat(String title,dynamic value,String note,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:themePresets[selectedThemeIndex.value].accent),Text(title,style:const TextStyle(color:Colors.white60)),Text(_money(value),style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(note,style:const TextStyle(fontSize:11,color:Colors.white60))]))));
  Widget _marginStat(){
    final value=double.tryParse(financeSummary['profit_margin_pct']?.toString()??'');
    final shown=value==null?'—':value.toStringAsFixed(1)+'%';
    return SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[const Icon(Icons.percent,color:Color(0xFFD6AE6D)),Text(_tx('هامش الربح','Profit margin'),style:TextStyle(color:Colors.white60)),Text(shown,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(_tx('من إجمالي الإيرادات','of total revenue'),style:TextStyle(fontSize:11,color:Colors.white60))]))));
  }
  Future<void> _addExpense() async {
    final amount=TextEditingController(),description=TextEditingController();String category='تشغيل';
    final ok=await showDialog<bool>(context:context,builder:(c)=>StatefulBuilder(builder:(c,setDialog)=>AlertDialog(title:Text(_tx('تسجيل مصروف','Record expense')),content:Column(mainAxisSize:MainAxisSize.min,children:[
      TextField(controller:amount,keyboardType:const TextInputType.numberWithOptions(decimal:true),decoration:InputDecoration(labelText:_tx('القيمة بالجنيه','Amount in EGP'))),
      DropdownButtonFormField<String>(initialValue:category,items:const ['استضافة وخدمات','تسويق وإعلانات','عمولات ورسوم','تشغيل','أخرى'].map((x)=>DropdownMenuItem(value:x,child:Text(_ui(x)))).toList(),onChanged:(v)=>setDialog(()=>category=v??'تشغيل')),
      TextField(controller:description,decoration:InputDecoration(labelText:_tx('وصف المصروف','Expense description'))),
    ]),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:Text(_ui('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,true),child:Text(_ui('حفظ')))])));
    if(ok!=true)return;
    try{await Api.request('/api/admin/finance',method:'POST',body:{'amount_egp':double.tryParse(amount.text),'category':category,'description':description.text},cookie:widget.cookie);await load();}
    catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _setChatControl(String key,Object value) async {
    try{
      final payload=<String,dynamic>{key:value};
      if(key=='video_calls_enabled'&&value==true)payload['voice_calls_enabled']=true;
      if(key=='voice_calls_enabled'&&value==false)payload['video_calls_enabled']=false;
      await Api.request('/api/admin/settings',method:'PATCH',body:payload,cookie:widget.cookie);
      if(key=='chat_availability')chatAvailable=value=='available';
      if(key=='voice_calls_enabled'){voiceCallsEnabled=value==true;if(value==false)videoCallsEnabled=false;}
      if(key=='video_calls_enabled'){videoCallsEnabled=value==true;if(value==true)voiceCallsEnabled=true;}
      if(mounted)setState((){});
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم تحديث إتاحة التواصل للعملاء'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _setCustomerCallPermission(dynamic customer,String key,bool value) async {
    final storeId=customer['store_id'].toString();
    var voice=customer['voice_enabled']==1||customer['voice_enabled']==true;
    var video=customer['video_enabled']==1||customer['video_enabled']==true;
    if(key=='voice_enabled'){voice=value;if(!voice)video=false;}
    if(key=='video_enabled'){video=value;if(video)voice=true;}
    try{
      final result=await Api.request('/api/admin/call-permissions',method:'PATCH',body:{'store_id':storeId,'voice_enabled':voice,'video_enabled':video},cookie:widget.cookie);
      final index=callPermissions.indexWhere((x)=>x['store_id'].toString()==storeId);
      if(index>=0)callPermissions[index]={...Map<String,dynamic>.from(callPermissions[index]),'voice_enabled':result['voice_enabled']==true?1:0,'video_enabled':result['video_enabled']==true?1:0};
      if(mounted)setState((){});
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم تحديث صلاحيات مكالمات العميل','Customer call permissions updated'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Widget _chatInbox()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    SizedBox(width:double.infinity,child:FilledButton.icon(style:FilledButton.styleFrom(padding:const EdgeInsets.symmetric(vertical:16)),onPressed:()=>_setChatControl('chat_availability',chatAvailable?'unavailable':'available'),icon:Icon(chatAvailable?Icons.wifi_tethering:Icons.do_not_disturb_on),label:Text(chatAvailable?_ui('متاح للعملاء · إيقاف الشات بالكامل'): _ui('غير متاح حاليًا · إعادة فتح الشات')))),
    const SizedBox(height:8),
    Wrap(spacing:8,runSpacing:8,children:[
      OutlinedButton.icon(onPressed:()=>_setChatControl('voice_calls_enabled',!voiceCallsEnabled),icon:Icon(voiceCallsEnabled?Icons.call:Icons.call_end),label:Text(_ui(voiceCallsEnabled?'الصوت متاح':'الصوت مغلق'))),
      OutlinedButton.icon(onPressed:()=>_setChatControl('video_calls_enabled',!videoCallsEnabled),icon:Icon(videoCallsEnabled?Icons.videocam:Icons.videocam_off),label:Text(_ui(videoCallsEnabled?'الفيديو متاح':'الفيديو مغلق'))),
    ]),
    const SizedBox(height:18),
    Text(_tx('اعتراضات حظر الحسابات','Account ban appeals'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(banAppeals.where((a)=>a['status']=='pending').isEmpty)Text(_tx('لا توجد اعتراضات معلقة.','No pending appeals.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    ...banAppeals.where((a)=>a['status']=='pending').take(30).map((a)=>Card(child:Padding(padding:const EdgeInsets.all(12),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(a['owner_name']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.w800)),
      Text(a['owner_email']?.toString()??'',style:const TextStyle(color:Colors.white60,fontSize:11)),
      const SizedBox(height:6),
      Text(a['message']?.toString()??''),
      Text('${_tx('سبب الحظر','Ban reason')}: ${a['ban_reason']??_tx('غير مسجل','Not recorded')}',style:const TextStyle(color:Colors.white60,fontSize:11)),
      const SizedBox(height:8),
      Wrap(spacing:8,children:[
        FilledButton(onPressed:()=>_reviewBanAppeal(a,'approved'),child:Text(_tx('قبول وفك الحظر','Approve & unban'))),
        OutlinedButton(onPressed:()=>_reviewBanAppeal(a,'rejected'),child:Text(_tx('رفض الاعتراض','Reject appeal'))),
      ]),
    ])))),
    const SizedBox(height:18),
    Text(_tx('أرشيف الحسابات المحذوفة','Archived customer accounts'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(archivedAccounts.isEmpty)Text(_tx('لا توجد حسابات مؤرشفة.','No archived accounts.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    ...archivedAccounts.take(30).map((a)=>Card(child:ListTile(
      leading:const Icon(Icons.archive_outlined),
      title:Text(a['owner_name']?.toString()??''),
      subtitle:Text('${a['owner_email']??''} · ${a['deleted_at']??''}',maxLines:2,overflow:TextOverflow.ellipsis),
      trailing:const Icon(Icons.chevron_right),
      onTap:()=>_openArchivedAccount(a),
    ))),
    const SizedBox(height:18),
    Text(_tx('سلة محذوفات المحادثات والرسائل','Conversation and message recycle bin'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(supportTrashTickets.isEmpty&&supportTrashMessages.isEmpty)Text(_tx('سلة المحذوفات فارغة.','Recycle bin is empty.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    ...supportTrashTickets.take(40).map((x)=>Card(child:ListTile(
      leading:const Icon(Icons.delete_outline,color:Colors.orangeAccent),
      title:Text(x['subject']?.toString()??_tx('محادثة محذوفة','Deleted conversation')),
      subtitle:Text('${x['owner_email']??''} · ${x['deleted_at']??''}',maxLines:2,overflow:TextOverflow.ellipsis),
      trailing:TextButton(onPressed:()=>_restoreSupportTrash(x,message:false),child:Text(_tx('استعادة','Restore'))),
    ))),
    ...supportTrashMessages.take(40).map((x)=>Card(child:ListTile(
      leading:const Icon(Icons.message_outlined,color:Colors.orangeAccent),
      title:Text(x['subject']?.toString()??_tx('رسالة محذوفة','Deleted message')),
      subtitle:Text('${x['message']??''} · ${x['owner_email']??''}',maxLines:2,overflow:TextOverflow.ellipsis),
      trailing:TextButton(onPressed:()=>_restoreSupportTrash(x,message:true),child:Text(_tx('استعادة','Restore'))),
    ))),
    const SizedBox(height:18),
    Text(_tx('صلاحيات المكالمات لكل عميل','Call permissions per customer'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    Text(_tx('تقدر تسمح أو تمنع المكالمات الصوتية والفيديو لكل متجر بشكل مستقل.','Allow or deny audio and video calls for each customer separately.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    if(callPermissions.isEmpty)Text(_tx('لا توجد حسابات عملاء.','No customer accounts yet.')),
    ...callPermissions.map((customer)=>Card(child:Padding(padding:const EdgeInsets.symmetric(horizontal:12,vertical:6),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(customer['store_name']?.toString()??_ui('عميل'),style:const TextStyle(fontWeight:FontWeight.w800)),
      Text(customer['owner_email']?.toString()??'',style:const TextStyle(color:Colors.white60,fontSize:11)),
      SwitchListTile(dense:true,contentPadding:EdgeInsets.zero,title:Text(_tx('مكالمة صوتية','Audio call')),value:customer['voice_enabled']==1||customer['voice_enabled']==true,onChanged:voiceCallsEnabled?(v)=>_setCustomerCallPermission(customer,'voice_enabled',v):null),
      SwitchListTile(dense:true,contentPadding:EdgeInsets.zero,title:Text(_tx('مكالمة فيديو','Video call')),value:customer['video_enabled']==1||customer['video_enabled']==true,onChanged:videoCallsEnabled?(v)=>_setCustomerCallPermission(customer,'video_enabled',v):null),
    ])))),
    const SizedBox(height:14),
    Row(children:[
      Expanded(child:Text(_tx('محادثات العملاء','Customer conversations'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold))),
      FilledButton.icon(onPressed:_startCustomerConversation,icon:const Icon(Icons.add_comment_outlined),label:Text(_tx('ابدأ محادثة','Start chat'))),
    ]),
    const SizedBox(height:8),
    Text(_tx('تقدر ترد على رسائل العملاء أو تبدأ محادثة جديدة من طرف الإدارة.','Reply to customer messages or start a new conversation as admin.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Text(_tx('رسائل زوار الموقع','Website visitor chats'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(chats.isEmpty)Text(_tx('لا توجد محادثات زوار حتى الآن.','No visitor chats yet.')),
    ...chats.map((c)=>Card(child:ListTile(leading:Icon(c['needs_human']==1?Icons.priority_high:Icons.chat_bubble_outline,color:c['needs_human']==1?Colors.orangeAccent:themePresets[selectedThemeIndex.value].accent),title:Text(c['guest_name']?.toString()??_ui('زائر')),subtitle:Text((c['guest_email']??_ui('بدون بريد')).toString()+' · '+(c['last_message']??'').toString(),maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(_statusLabel(c['status'])),onTap:()=>_openChat(c)))),
    const SizedBox(height:18),
    Text(_tx('محادثات بدأتها الإدارة','Admin-initiated conversations'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    const SizedBox(height:8),TextField(decoration:InputDecoration(prefixIcon:const Icon(Icons.search),hintText:_tx('ابحث في محادثات العملاء','Search customer conversations')),onChanged:(v)=>setState(()=>supportSearch=v.trim().toLowerCase())),
    if(supportTickets.isEmpty)Text(_tx('لم تبدأ أي محادثات مع العملاء بعد.','No admin-initiated conversations yet.')),
    ...supportTickets.where((t)=>supportSearch.isEmpty||('${t['subject']??''} ${t['store_name']??''} ${t['owner_email']??''} ${t['last_message']??''}').toLowerCase().contains(supportSearch)).map((t)=>Card(child:ListTile(leading:CircleAvatar(backgroundColor:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent.withValues(alpha:.14),child:Icon(t['is_pinned']==1?Icons.push_pin:t['is_muted']==1?Icons.notifications_off_outlined:Icons.person_outline,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent)),title:Text(t['store_name']?.toString()??_ui('عميل'),style:const TextStyle(fontWeight:FontWeight.w900)),subtitle:Text('${t['subject']??_ui('محادثة')} · ${t['owner_email']??''}\n${t['last_message']??''}',maxLines:2,overflow:TextOverflow.ellipsis),trailing:Row(mainAxisSize:MainAxisSize.min,children:[Column(mainAxisAlignment:MainAxisAlignment.center,children:[Text(_statusLabel(t['status'])),Text('${t['message_count']??0} ${_tx('رسالة','messages')}',style:const TextStyle(fontSize:9,color:Colors.white54))]),PopupMenuButton<String>(tooltip:_tx('إدارة المحادثة','Manage conversation'),onSelected:(v){if(v=='block'||v=='unblock')_toggleSupportConversationBlock(t,v=='unblock');if(v=='trash')_trashSupportConversation(t);},itemBuilder:(c)=>[PopupMenuItem(value:t['is_blocked']==1||t['is_blocked']==true?'unblock':'block',child:Text(t['is_blocked']==1||t['is_blocked']==true?_tx('إعادة فتح المحادثة','Unblock conversation'):_tx('إيقاف المحادثة فقط','Block conversation'))),PopupMenuItem(value:'trash',child:Text(_tx('نقل المحادثة لسلة المحذوفات','Move conversation to recycle bin')))])]),onTap:()=>_openSupportConversation(t)))),
  ]));
  Future<void> _startCustomerConversation() async {
    final activeStores=stores.where((s)=>s['status']?.toString()=='active').toList();
    if(activeStores.isEmpty){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('لا توجد متاجر نشطة لبدء محادثة معها.'))));return;}
    String selected=activeStores.first['store_id'].toString();
    final subject=TextEditingController(text:_ui('رسالة من إدارة المنصة'));
    final message=TextEditingController();
    bool sending=false;
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('ابدأ محادثة مع عميل','Start a customer conversation')),
      content:SizedBox(width:480,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        DropdownButtonFormField<String>(initialValue:selected,decoration:InputDecoration(labelText:_tx('اختار المتجر / العميل','Select store / customer')),items:activeStores.map((st)=>DropdownMenuItem<String>(value:st['store_id'].toString(),child:Text('${st['store_name']??'متجر'} · ${st['owner_email']??''}',overflow:TextOverflow.ellipsis))).toList(),onChanged:(v){if(v!=null)setDialog(()=>selected=v);}),
        const SizedBox(height:10),
        TextField(controller:subject,decoration:InputDecoration(labelText:_tx('عنوان المحادثة','Conversation subject'))),
        const SizedBox(height:10),
        TextField(controller:message,minLines:3,maxLines:5,decoration:InputDecoration(labelText:_tx('اكتب أول رسالة للعميل','Write your first message'))),
      ]))),
      actions:[
        TextButton(onPressed:sending?null:()=>Navigator.pop(dialog),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:sending?null:()async{
          if(message.text.trim().length<5||subject.text.trim().length<4){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.'))));return;}
          setDialog(()=>sending=true);
          try{
            await Api.request('/api/admin/support',method:'POST',body:{'store_id':selected,'subject':subject.text.trim(),'message':message.text.trim()},cookie:widget.cookie);
            if(dialog.mounted)Navigator.pop(dialog);
            await load();
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.'))));
          }catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },child:Text(sending?_tx('جاري الإرسال...','Sending...'):_tx('إرسال وبدء المحادثة','Send and start chat'))),
      ],
    )));
    subject.dispose();message.dispose();
  }
  Future<void> _openSupportConversation(dynamic ticket) async {
    final path='/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}';
    final callPath='$path/call';
    final input=TextEditingController();
    final scroll=ScrollController();
    Timer? timer;
    var messages=<dynamic>[],reactions=<dynamic>[];
    var preferences=<String,dynamic>{'is_pinned':0,'is_muted':0};
    var callState=<String,dynamic>{'history':<dynamic>[]};
    var sending=false,loading=true,initialScrollDone=false;
    Future<void> refresh() async {
      final results=await Future.wait([Api.request(path,cookie:widget.cookie),Api.request(callPath,cookie:widget.cookie)]);
      final fresh=results[0],calls=results[1];
      if(ticket is Map)ticket.addAll(Map<String,dynamic>.from(fresh['ticket']??{}));
      messages=(fresh['messages'] as List?)??[];
      reactions=(fresh['reactions'] as List?)??[];
      preferences=Map<String,dynamic>.from(fresh['preferences']??{});
      callState=calls;loading=false;
    }
    try{await refresh();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));input.dispose();scroll.dispose();return;}
    if(!mounted){input.dispose();scroll.dispose();return;}
    await showDialog<void>(
      context:context,barrierDismissible:false,
      builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog){
        if(!initialScrollDone){initialScrollDone=true;WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.jumpTo(scroll.position.maxScrollExtent);});}
        timer??=Timer.periodic(const Duration(seconds:3),(_)async{
          try{
            final nearBottom=!scroll.hasClients||scroll.position.maxScrollExtent-scroll.position.pixels<130;
            await refresh();
            if(dialog.mounted){setDialog((){});if(nearBottom)WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.animateTo(scroll.position.maxScrollExtent,duration:const Duration(milliseconds:220),curve:Curves.easeOut);});}
          }catch(_){}
        });
        final preset=themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()];
        final activeCall=callState['active_call'] as Map?;
        final history=(callState['history'] as List?)??[];
        Future<void> action(String name,{bool? enabled,String? messageId,String? emoji}) async {
          try{await Api.request(path,method:'PATCH',body:{'action':name,'enabled':enabled,'message_id':messageId,'emoji':emoji},cookie:widget.cookie);await refresh();if(dialog.mounted)setDialog((){});await load();}
          catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        }
        Future<void> resolveConversation() async {
          try{await Api.request(path,method:'PATCH',body:{'status':'resolved'},cookie:widget.cookie);ticket['status']='resolved';if(dialog.mounted)setDialog((){});await load();}
          catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        }
        Future<void> sendMessage() async {
          final text=input.text.trim();if(text.length<2||sending)return;
          setDialog(()=>sending=true);
          try{
            await Api.request(path,method:'PATCH',body:{'message':text},cookie:widget.cookie);
            input.clear();await refresh();
            if(dialog.mounted){setDialog(()=>sending=false);WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.animateTo(scroll.position.maxScrollExtent,duration:const Duration(milliseconds:260),curve:Curves.easeOut);});}
            await load();
          }catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        }
        Widget messageBubble(dynamic msg){
          final mine=msg['sender_type']=='admin';
          final related=reactions.where((r)=>r['message_id']==msg['id']).toList();
          final created=DateTime.tryParse(msg['created_at']?.toString()??'');
          final time=created==null?'':TimeOfDay.fromDateTime(created.toLocal()).format(dialog);
          final read=mine&&(msg['read_at']!=null&&msg['read_at'].toString().isNotEmpty);
          return Align(alignment:mine?Alignment.centerRight:Alignment.centerLeft,child:ConstrainedBox(
            constraints:BoxConstraints(maxWidth:MediaQuery.sizeOf(dialog).width*.72),
            child:Container(
              margin:EdgeInsets.only(left:mine?48:0,right:mine?0:48,top:5,bottom:5),
              padding:const EdgeInsets.fromLTRB(13,9,13,7),
              decoration:BoxDecoration(
                color:mine?Color.lerp(preset.surface,preset.accent,.19):preset.surface.withValues(alpha:.96),
                border:Border.all(color:mine?preset.accent.withValues(alpha:.55):Colors.white.withValues(alpha:.09)),
                borderRadius:BorderRadius.only(topLeft:const Radius.circular(17),topRight:const Radius.circular(17),bottomLeft:Radius.circular(mine?17:4),bottomRight:Radius.circular(mine?4:17)),
                boxShadow:mine?[BoxShadow(color:preset.accent.withValues(alpha:.07),blurRadius:15)]:null,
              ),
              child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
                Text(mine?_tx('أنت · الإدارة','You · Admin'):_tx('العميل','Customer'),style:TextStyle(color:mine?preset.accent:Colors.white70,fontSize:10,fontWeight:FontWeight.w800)),
                const SizedBox(height:4),SelectableText(msg['message']?.toString()??'',style:const TextStyle(fontSize:14,height:1.4,color:Colors.white)),
                const SizedBox(height:4),
                Row(mainAxisSize:MainAxisSize.min,mainAxisAlignment:MainAxisAlignment.end,children:[
                  if(time.isNotEmpty)Text(time,style:const TextStyle(fontSize:9,color:Colors.white54)),
                  if(mine)Padding(padding:const EdgeInsets.only(left:4),child:Icon(read?Icons.done_all:Icons.done,size:14,color:read?themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent:Colors.white54)),
                ]),
                if(related.isNotEmpty)Padding(padding:const EdgeInsets.only(top:4),child:Wrap(spacing:4,children:[for(final emoji in ['👍','❤️','😂','👏','🔥'])if(related.any((r)=>r['emoji']==emoji))Container(padding:const EdgeInsets.symmetric(horizontal:7,vertical:3),decoration:BoxDecoration(color:Colors.black.withValues(alpha:.18),borderRadius:BorderRadius.circular(20)),child:Text('$emoji ${related.where((r)=>r['emoji']==emoji).length}',style:const TextStyle(fontSize:11)))])),
                Align(alignment:Alignment.centerRight,child:PopupMenuButton<String>(
                  tooltip:_tx('تفاعل مع الرسالة','React to message'),padding:EdgeInsets.zero,constraints:const BoxConstraints(minWidth:42),
                  icon:const Icon(Icons.add_reaction_outlined,size:16,color:Colors.white54),
                  onSelected:(value){
                    if(value=='delete'||value=='restore'){action(value=='delete'?'delete_message':'restore_message',messageId:msg['id'].toString());}
                    else{action('react',messageId:msg['id'].toString(),emoji:value);}
                  },
                  itemBuilder:(_)=>[
                    for(final emoji in ['👍','❤️','😂','👏','🔥'])PopupMenuItem(value:emoji,child:Text(emoji)),
                    PopupMenuItem(value:msg['is_deleted']==1||msg['is_deleted']==true?'restore':'delete',child:Text(msg['is_deleted']==1||msg['is_deleted']==true?_tx('استعادة الرسالة','Restore message'):_tx('حذف الرسالة إلى السلة','Move message to trash'))),
                  ],
                )),
              ]),
            ),
          ));
        }
        return Dialog(insetPadding:EdgeInsets.zero,backgroundColor:preset.background,shape:const RoundedRectangleBorder(borderRadius:BorderRadius.zero),
          child:SizedBox(width:MediaQuery.sizeOf(dialog).width,height:MediaQuery.sizeOf(dialog).height,child:Column(children:[
            Container(padding:EdgeInsets.only(left:12,right:12,top:MediaQuery.paddingOf(dialog).top+8,bottom:12),decoration:BoxDecoration(color:preset.surface,border:Border(bottom:BorderSide(color:preset.accent.withValues(alpha:.25)))),child:Row(children:[
              IconButton(onPressed:()=>Navigator.pop(dialog),icon:const Icon(Icons.arrow_back)),
              Container(width:42,height:42,decoration:BoxDecoration(shape:BoxShape.circle,color:preset.accent.withValues(alpha:.15),border:Border.all(color:preset.accent.withValues(alpha:.5))),child:Icon(Icons.person_outline,color:preset.accent)),
              const SizedBox(width:10),
              Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
                Text(ticket['store_name']?.toString()??_tx('العميل','Customer'),maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(fontWeight:FontWeight.w900,fontSize:15)),
                Text(ticket['owner_email']?.toString()??ticket['subject']?.toString()??'',maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(color:Colors.white54,fontSize:10)),
                Text(_statusLabel(ticket['status']),style:TextStyle(color:preset.accent,fontSize:10,fontWeight:FontWeight.w700)),
              ])),
              PopupMenuButton<String>(
                tooltip:_tx('إعدادات المحادثة','Conversation options'),
                onSelected:(v){if(v=='pin')action('pin',enabled:preferences['is_pinned']!=1);if(v=='mute')action('mute',enabled:preferences['is_muted']!=1);if(v=='archive')action('archive',enabled:true);if(v=='resolve')resolveConversation();},
                itemBuilder:(_)=>[
                  PopupMenuItem(value:'pin',child:Text(preferences['is_pinned']==1?_tx('إلغاء التثبيت','Unpin'):_tx('تثبيت المحادثة','Pin chat'))),
                  PopupMenuItem(value:'mute',child:Text(preferences['is_muted']==1?_tx('إلغاء الكتم','Unmute'):_tx('كتم الإشعارات','Mute'))),
                  PopupMenuItem(value:'archive',child:Text(_tx('أرشفة المحادثة','Archive chat'))),
                  PopupMenuItem(value:'resolve',child:Text(_tx('إنهاء المحادثة','Resolve conversation'))),
                ],
              ),
              IconButton(tooltip:_tx('مكالمة صوتية','Audio call'),onPressed:()=>showDialog<void>(context:context,builder:(_)=>SupportCallDialog(ticketId:ticket['id'].toString(),cookie:widget.cookie,mediaType:'audio')),icon:const Icon(Icons.call_outlined)),
              IconButton(tooltip:_tx('مكالمة فيديو','Video call'),onPressed:()=>showDialog<void>(context:context,builder:(_)=>SupportCallDialog(ticketId:ticket['id'].toString(),cookie:widget.cookie,mediaType:'video')),icon:const Icon(Icons.videocam_outlined)),
            ])),
            Container(width:double.infinity,padding:const EdgeInsets.symmetric(horizontal:14,vertical:9),decoration:BoxDecoration(color:preset.surface.withValues(alpha:.7),border:Border(bottom:BorderSide(color:preset.accent.withValues(alpha:.12)))),child:Wrap(spacing:14,runSpacing:6,children:[Text('${_tx('الباقة','Plan')}: ${ticket['store_plan']??'—'}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('المنتجات','Products')}: ${ticket['products_count']??0}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('الطلبات','Orders')}: ${ticket['orders_count']??0}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('مبيعات 30 يوم','Sales · 30d')}: ${_money(ticket['revenue_30d'])}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('تذاكر مفتوحة','Open tickets')}: ${ticket['open_support_tickets_count']??0}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('آخر طلب','Last order')}: ${ticket['last_order_at']??'—'}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('الحساب','Account')}: ${ticket['store_status']??'—'}',style:const TextStyle(fontSize:10,color:Colors.white70))])),
            if(activeCall!=null&&activeCall['status']=='ringing'&&activeCall['caller_type']=='customer')
              Container(width:double.infinity,padding:const EdgeInsets.all(9),color:preset.accent.withValues(alpha:.12),child:FilledButton.icon(onPressed:()=>showDialog<void>(context:context,builder:(_)=>SupportCallDialog(ticketId:ticket['id'].toString(),cookie:widget.cookie,mediaType:activeCall['media_type']?.toString()??'audio',incomingCallId:activeCall['id']?.toString())),icon:const Icon(Icons.call_received),label:Text(_tx('مكالمة واردة · رد الآن','Incoming call · Answer now')))),
            if(history.isNotEmpty)SizedBox(height:42,child:ListView(scrollDirection:Axis.horizontal,padding:const EdgeInsets.symmetric(horizontal:12,vertical:4),children:[for(final call in history)Padding(padding:const EdgeInsets.only(right:6),child:Chip(avatar:Icon(call['media_type']=='video'?Icons.videocam:Icons.call,size:15),label:Text('${call['status']} · ${call['created_at']}',style:const TextStyle(fontSize:10))))])),
            Padding(padding:const EdgeInsets.fromLTRB(12,6,12,2),child:SingleChildScrollView(scrollDirection:Axis.horizontal,child:Row(children:[
              for(final quick in (english?['Thanks, we are checking this.','Your request is being reviewed.','Please send your order number.']:['شكرًا ليك، بنراجع طلبك.','طلبك قيد المراجعة وهنتابع معاك.','ابعتلنا رقم الطلب لو سمحت.']))Padding(padding:const EdgeInsetsDirectional.only(end:6),child:ActionChip(label:Text(quick,style:const TextStyle(fontSize:10)),onPressed:()=>setDialog((){input.text=quick;input.selection=TextSelection.collapsed(offset:input.text.length);}))),
            ]))),
            Expanded(child:Container(
              decoration:BoxDecoration(gradient:LinearGradient(begin:Alignment.topCenter,end:Alignment.bottomCenter,colors:[preset.background,preset.background,preset.surface.withValues(alpha:.32)])),
              child:loading?const Center(child:CircularProgressIndicator()):messages.isEmpty
                ?Center(child:Column(mainAxisSize:MainAxisSize.min,children:[Icon(Icons.waving_hand_outlined,size:42,color:preset.accent),const SizedBox(height:10),Text(_tx('ابدأ المحادثة برسالة جديدة','Start the conversation with a message'),style:const TextStyle(color:Colors.white60))]))
                :ListView.builder(controller:scroll,padding:const EdgeInsets.fromLTRB(14,14,14,18),itemCount:messages.length,itemBuilder:(_,index)=>messageBubble(messages[index])),
            )),
            Container(padding:EdgeInsets.fromLTRB(10,9,10,MediaQuery.paddingOf(dialog).bottom+9),decoration:BoxDecoration(color:preset.surface,border:Border(top:BorderSide(color:preset.accent.withValues(alpha:.22)))),child:Row(crossAxisAlignment:CrossAxisAlignment.end,children:[
              Expanded(child:Container(decoration:BoxDecoration(color:preset.background,borderRadius:BorderRadius.circular(24),border:Border.all(color:preset.accent.withValues(alpha:.24))),child:TextField(controller:input,minLines:1,maxLines:5,textCapitalization:TextCapitalization.sentences,onSubmitted:(_)=>sendMessage(),decoration:InputDecoration(hintText:_tx('اكتب رسالتك...','Type a message...'),border:InputBorder.none,contentPadding:const EdgeInsets.symmetric(horizontal:17,vertical:12),isDense:true)))),
              const SizedBox(width:8),Container(decoration:BoxDecoration(shape:BoxShape.circle,color:preset.accent),child:IconButton(onPressed:sending?null:sendMessage,color:preset.background,icon:sending?const SizedBox(width:19,height:19,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.send_rounded))),
            ])),
          ])),
        );
      }),
    );
    timer?.cancel();input.dispose();scroll.dispose();
  }
  Future<void> _openChat(dynamic chat) async {
    final data=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
    if(!mounted)return;
    var messages=(data['messages'] as List?)??[];
    final input=TextEditingController();final scroll=ScrollController();Timer? chatTimer;var sending=false;
    await showDialog<void>(context:context,barrierDismissible:false,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog){
      chatTimer??=Timer.periodic(const Duration(seconds:5),(_)async{
        try{final nearBottom=!scroll.hasClients||scroll.position.maxScrollExtent-scroll.position.pixels<130;final fresh=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);messages=(fresh['messages'] as List?)??[];if(dialog.mounted){setDialog((){});if(nearBottom)WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.animateTo(scroll.position.maxScrollExtent,duration:const Duration(milliseconds:220),curve:Curves.easeOut);});}}catch(_){}
      });
      final preset=themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()];
      Future<void> send()async{
        final message=input.text.trim();if(message.length<2||sending)return;setDialog(()=>sending=true);
        try{await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'message':message},cookie:widget.cookie);input.clear();final fresh=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);messages=(fresh['messages'] as List?)??[];if(dialog.mounted){setDialog(()=>sending=false);WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.animateTo(scroll.position.maxScrollExtent,duration:const Duration(milliseconds:250),curve:Curves.easeOut);});}await load();}
        catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
      }
      Widget bubble(dynamic message){
        final mine=message['sender_type']=='admin',assistant=message['sender_type']=='assistant';final created=DateTime.tryParse(message['created_at']?.toString()??'');final time=created==null?'':TimeOfDay.fromDateTime(created.toLocal()).format(dialog);
        return Align(alignment:mine?Alignment.centerRight:Alignment.centerLeft,child:ConstrainedBox(constraints:BoxConstraints(maxWidth:MediaQuery.sizeOf(dialog).width*.72),child:Container(
          margin:EdgeInsets.only(left:mine?48:0,right:mine?0:48,top:5,bottom:5),padding:const EdgeInsets.fromLTRB(13,9,13,7),
          decoration:BoxDecoration(color:mine?Color.lerp(preset.surface,preset.accent,.19):preset.surface,border:Border.all(color:mine?preset.accent.withValues(alpha:.5):Colors.white12),borderRadius:BorderRadius.only(topLeft:const Radius.circular(17),topRight:const Radius.circular(17),bottomLeft:Radius.circular(mine?17:4),bottomRight:Radius.circular(mine?4:17))),
          child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
            Text(mine?_tx('أنت · الإدارة','You · Admin'):assistant?_tx('مساعد KHOFASH','KHOFASH assistant'):_tx('الزائر','Visitor'),style:TextStyle(color:mine?preset.accent:assistant?preset.accent:Colors.white70,fontSize:10,fontWeight:FontWeight.w800)),
            const SizedBox(height:4),SelectableText(message['message']?.toString()??'',style:const TextStyle(fontSize:14,height:1.4)),
            if(time.isNotEmpty)Align(alignment:Alignment.centerRight,child:Padding(padding:const EdgeInsets.only(top:4),child:Text(time,style:const TextStyle(fontSize:9,color:Colors.white54)))),
          ]),
        )));
      }
      return Dialog(insetPadding:EdgeInsets.zero,backgroundColor:preset.background,shape:const RoundedRectangleBorder(borderRadius:BorderRadius.zero),child:SizedBox(width:MediaQuery.sizeOf(dialog).width,height:MediaQuery.sizeOf(dialog).height,child:Column(children:[
        Container(padding:EdgeInsets.only(left:12,right:12,top:MediaQuery.paddingOf(dialog).top+8,bottom:12),decoration:BoxDecoration(color:preset.surface,border:Border(bottom:BorderSide(color:preset.accent.withValues(alpha:.25)))),child:Row(children:[
          IconButton(onPressed:()=>Navigator.pop(dialog),icon:const Icon(Icons.arrow_back)),
          Container(width:42,height:42,decoration:BoxDecoration(shape:BoxShape.circle,color:preset.accent.withValues(alpha:.15),border:Border.all(color:preset.accent.withValues(alpha:.5))),child:Icon(Icons.person_outline,color:preset.accent)),
          const SizedBox(width:10),
          Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(chat['guest_name']?.toString()??_tx('زائر الموقع','Website visitor'),maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(fontWeight:FontWeight.w900,fontSize:15)),Text(chat['guest_email']?.toString()??_tx('بدون بريد إلكتروني','No email address'),maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(color:Colors.white54,fontSize:10)),Text(_statusLabel(chat['status']),style:TextStyle(color:preset.accent,fontSize:10,fontWeight:FontWeight.w700))])),
          IconButton(tooltip:_tx('إنهاء المحادثة','End conversation'),onPressed:()async{try{await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'status':'resolved'},cookie:widget.cookie);if(dialog.mounted)Navigator.pop(dialog);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},icon:const Icon(Icons.check_circle_outline)),
        ])),
        Expanded(child:Container(decoration:BoxDecoration(gradient:LinearGradient(begin:Alignment.topCenter,end:Alignment.bottomCenter,colors:[preset.background,preset.surface.withValues(alpha:.28)])),child:messages.isEmpty?Center(child:Text(_tx('لا توجد رسائل بعد','No messages yet'),style:const TextStyle(color:Colors.white54))):ListView.builder(controller:scroll,padding:const EdgeInsets.all(14),itemCount:messages.length,itemBuilder:(_,index)=>bubble(messages[index])))),
        Container(padding:EdgeInsets.fromLTRB(10,9,10,MediaQuery.paddingOf(dialog).bottom+9),decoration:BoxDecoration(color:preset.surface,border:Border(top:BorderSide(color:preset.accent.withValues(alpha:.22)))),child:Row(crossAxisAlignment:CrossAxisAlignment.end,children:[
          Expanded(child:Container(decoration:BoxDecoration(color:preset.background,borderRadius:BorderRadius.circular(24),border:Border.all(color:preset.accent.withValues(alpha:.24))),child:TextField(controller:input,minLines:1,maxLines:5,textCapitalization:TextCapitalization.sentences,onSubmitted:(_)=>send(),decoration:InputDecoration(hintText:_tx('اكتب رسالتك...','Type a message...'),border:InputBorder.none,contentPadding:const EdgeInsets.symmetric(horizontal:17,vertical:12),isDense:true)))),
          const SizedBox(width:8),Container(decoration:BoxDecoration(shape:BoxShape.circle,color:preset.accent),child:IconButton(onPressed:sending?null:send,color:preset.background,icon:sending?const SizedBox(width:19,height:19,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.send_rounded))),
        ])),
      ])));
    }));
    chatTimer?.cancel();input.dispose();scroll.dispose();
  }

  Widget _overview(){
    final activeStores=stores.where((s)=>s['status']=='active').length;
    final suspendedStores=stores.where((s)=>s['status']=='suspended').length;
    final openTickets=supportTickets.where((t)=>t['status']!='resolved').length;
    final urgentTickets=supportTickets.where((t)=>t['priority']=='urgent'||t['priority']=='high').toList();
    final pendingPayments=requests.where((r)=>r['status']=='pending'||r['status']=='awaiting_payment').length;
    final pendingPlanChanges=planRequests.where((r)=>r['status']=='pending').length;
    final pendingRenewals=renewals.where((r)=>r['status']=='pending').length;
    final pendingTotal=pendingPayments+pendingPlanChanges+pendingRenewals;
    final followUpStores=stores.where((s)=>(int.tryParse(s['open_support_tickets_count']?.toString()??'0')??0)>0).take(6).toList();
    return RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
      Row(children:[Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Text(_tx('مركز القيادة','Command center'),style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),
        Text(_tx('ملخص مباشر لحالة العملاء والاشتراكات والدعم والإيرادات.','Live view of customers, subscriptions, support, and revenue.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
      ])),IconButton(onPressed:load,tooltip:_tx('تحديث البيانات','Refresh data'),icon:const Icon(Icons.refresh))]),
      const SizedBox(height:14),
      Wrap(spacing:10,runSpacing:10,children:[
        _overviewMetric(_tx('إجمالي العملاء','Total customers'),stores.length.toString(),Icons.storefront),
        _overviewMetric(_tx('عملاء نشطون','Active customers'),activeStores.toString(),Icons.verified_user_outlined),
        _overviewMetric(_tx('حسابات موقوفة','Suspended accounts'),suspendedStores.toString(),Icons.pause_circle_outline),
        _overviewMetric(_tx('طلبات تحتاج مراجعة','Pending reviews'),pendingTotal.toString(),Icons.pending_actions),
        _overviewMetric(_tx('محادثات مفتوحة','Open support chats'),openTickets.toString(),Icons.forum_outlined),
        _overviewMetric(_tx('أجهزة الإدارة','Admin devices'),devices.length.toString(),Icons.devices),
      ]),
      const SizedBox(height:14),
      Wrap(spacing:10,runSpacing:10,children:[
        _financeStat(_tx('إيرادات الشهر','Monthly revenue'),financeSummary['revenue'],_trend(financeSummary['revenue_change_pct']),Icons.south_west),
        _financeStat(_tx('صافي الربح','Net profit'),financeSummary['profit'],_trend(financeSummary['profit_change_pct']),Icons.account_balance_wallet_outlined),
      ]),
      const SizedBox(height:16),
      Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Text(_tx('اختصارات سريعة','Quick actions'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.w800)),
        const SizedBox(height:10),
        Wrap(spacing:8,runSpacing:8,children:[
          OutlinedButton.icon(onPressed:()=>setState(()=>tab=1),icon:const Icon(Icons.insights_outlined),label:Text(_tx('التحليل المالي','Financial analytics'))),
          OutlinedButton.icon(onPressed:()=>setState(()=>tab=2),icon:const Icon(Icons.forum_outlined),label:Text(_tx('محادثات العملاء','Customer chats'))),
          OutlinedButton.icon(onPressed:()=>setState(()=>tab=3),icon:const Icon(Icons.receipt_long_outlined),label:Text(_tx('الطلبات','Requests'))),
          OutlinedButton.icon(onPressed:()=>setState(()=>tab=4),icon:const Icon(Icons.notifications_outlined),label:Text(_tx('سجل النشاط','Activity log'))),
        ]),
      ]))),
      const SizedBox(height:16),
      Row(mainAxisAlignment:MainAxisAlignment.spaceBetween,children:[
        Text(_tx('عملاء يحتاجون متابعة','Customers needing follow-up'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
        if(urgentTickets.isNotEmpty)Chip(avatar:const Icon(Icons.priority_high,size:16),label:Text('${urgentTickets.length} ${_tx('عاجل','urgent')}')),
      ]),
      if(followUpStores.isEmpty)Padding(padding:const EdgeInsets.symmetric(vertical:10),child:Text(_tx('لا توجد محادثات دعم مفتوحة مرتبطة بالعملاء حاليًا.','No open support conversations are linked to customers.'),style:const TextStyle(color:Colors.white60))),
      ...followUpStores.map((s)=>Card(child:ListTile(
        onTap:()=>_showStoreDetails(s),
        leading:const Icon(Icons.support_agent,color:Color(0xFFD6AE6D)),
        title:Text(s['store_name']?.toString()??_ui('متجر')),
        subtitle:Text('${s['owner_name']??''} · ${s['open_support_tickets_count']??0} ${_tx('محادثة مفتوحة','open conversations')}\n${s['last_support_subject']??_tx('لا يوجد عنوان','No subject')}',maxLines:2,overflow:TextOverflow.ellipsis),
        trailing:const Icon(Icons.chevron_right),
      ))),
      const SizedBox(height:14),
      Text(_tx('أحدث نشاط','Recent activity'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
      if(notifications.isEmpty)Text(_tx('لا توجد أنشطة مسجلة حاليًا.','No recent activity.'),style:const TextStyle(color:Colors.white60)),
      ...notifications.take(5).map((n)=>ListTile(dense:true,contentPadding:EdgeInsets.zero,leading:Icon(_notificationIcon(n['type']?.toString()??''),color:themePresets[selectedThemeIndex.value].accent),title:Text(n['title']?.toString()??_ui('نشاط جديد')),subtitle:Text('${n['store_name']??''} · ${n['detail']??''}',maxLines:1,overflow:TextOverflow.ellipsis),trailing:Text(n['created_at']?.toString().split(' ').first??'',style:const TextStyle(fontSize:10)))),
      const SizedBox(height:16),
      Text(_tx('حسابات العملاء','Customer accounts'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
      ...stores.take(20).map((s)=>Card(child:ListTile(
        onTap:()=>_showStoreDetails(s),
        leading:const Icon(Icons.storefront_outlined),
        title:Text('${s['store_name']??_ui('متجر')}'),
        subtitle:Text('${s['owner_name']??''} · ${s['owner_email']??''}',maxLines:2,overflow:TextOverflow.ellipsis),
        trailing:Wrap(spacing:4,children:[
          Chip(label:Text('${s['plan']??''}')),
          PopupMenuButton<String>(tooltip:_tx('تغيير الباقة','Change plan'),onSelected:(v)=>_changePlan(s,v),itemBuilder:(c)=>const [PopupMenuItem(value:'free',child:Text('التجربة')),PopupMenuItem(value:'starter',child:Text('Starter')),PopupMenuItem(value:'pro',child:Text('Pro')),PopupMenuItem(value:'business',child:Text('Business'))]),
        ]),
      ))),
    ]));
  }
  Widget _overviewMetric(String title,String value,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>720?220:(MediaQuery.of(context).size.width-52)/2,child:Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
    Icon(icon,color:themePresets[selectedThemeIndex.value].accent),const SizedBox(height:8),Text(value,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(title,style:const TextStyle(color:Colors.white60,fontSize:12)),
  ]))));

  Widget _storeDetailRow(String label,dynamic value,{IconData icon=Icons.info_outline,VoidCallback? onTap}) {
    final text=(value==null||value.toString().trim().isEmpty)?_tx('غير مسجل','Not recorded'):value.toString();
    return ListTile(dense:true,onTap:onTap,leading:Icon(icon,color:themePresets[selectedThemeIndex.value].accent),title:Text(label,style:const TextStyle(color:Colors.white60,fontSize:12)),subtitle:Text(text,style:const TextStyle(fontWeight:FontWeight.w600)),trailing:onTap==null?null:const Icon(Icons.chevron_right,color:Colors.white54));
  }
  Future<void> _showCustomerTimeline(Map<String,dynamic> customer,BuildContext sheetContext) async {
    final userId=customer['owner_id']?.toString()??'';
    if(userId.isEmpty)return;
    try{
      final result=await Api.request('/api/admin/customers/${Uri.encodeComponent(userId)}/timeline',cookie:widget.cookie);
      final events=(result['events'] as List?)??[];
      if(!sheetContext.mounted)return;
      await showDialog<void>(context:sheetContext,builder:(d)=>AlertDialog(
        title:Text(_tx('السجل الزمني الموحد للعميل','Unified customer timeline')),
        content:SizedBox(width:560,height:500,child:events.isEmpty
          ?Center(child:Text(_tx('لا يوجد نشاط مسجل بعد.','No activity recorded yet.')))
          :ListView.separated(itemCount:events.length,separatorBuilder:(_,__)=>const Divider(height:12),itemBuilder:(context,index){
            final e=Map<String,dynamic>.from(events[index] as Map);
            final type=e['type']?.toString()??'';
            final icon=switch(type){'order'=>Icons.shopping_bag_outlined,'support'=>Icons.forum_outlined,'invoice'=>Icons.receipt_long_outlined,'feedback'=>Icons.star_outline,'notification'=>Icons.notifications_none,_=>Icons.person_outline};
            return ListTile(dense:true,contentPadding:EdgeInsets.zero,leading:Icon(icon,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),title:Text(e['title']?.toString()??''),subtitle:Text('${e['detail']??''}\n${e['created_at']??''}',maxLines:3,overflow:TextOverflow.ellipsis));
          })),
        actions:[TextButton(onPressed:()=>Navigator.pop(d),child:Text(_tx('إغلاق','Close')))],
      ));
    }catch(e){if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _showStoreDetails(dynamic store) async {
    final s=Map<String,dynamic>.from(store as Map);
    await showModalBottomSheet<void>(
      context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].surface,
      builder:(sheetContext)=>SafeArea(child:FractionallySizedBox(heightFactor:.88,child:Column(children:[
        Padding(padding:const EdgeInsets.fromLTRB(18,18,18,10),child:Row(children:[
          Icon(Icons.manage_accounts_outlined,color:themePresets[selectedThemeIndex.value].accent,size:26),
          const SizedBox(width:10),
          Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
            Text(_tx('تفاصيل حساب العميل','Customer account details'),style:const TextStyle(fontSize:19,fontWeight:FontWeight.w900)),
            Text((s['store_name']??_ui('متجر')).toString(),style:const TextStyle(color:Colors.white60)),
          ])),
          IconButton(onPressed:()=>Navigator.pop(sheetContext),icon:const Icon(Icons.close)),
        ])),
        const Divider(height:1),
        Padding(padding:const EdgeInsets.fromLTRB(16,12,16,4),child:SizedBox(width:double.infinity,child:FilledButton.icon(
          onPressed:()=>_openSubscriptionEditor(s,sheetContext),
          icon:const Icon(Icons.edit_calendar),
          label:Text(_tx('تعديل مدة وتاريخ الاشتراك','Edit subscription dates and term')),
        ))),
        Padding(padding:const EdgeInsets.fromLTRB(16,4,16,8),child:SizedBox(width:double.infinity,child:OutlinedButton.icon(
          onPressed:()=>_manageCustomerBan(s,sheetContext),
          icon:Icon(s['is_active']==0||s['ban_reason']!=null?Icons.lock_open:Icons.block),
          label:Text(s['is_active']==0||s['ban_reason']!=null?_tx('فك حظر الحساب','Unban account'):_tx('إيقاف / حظر الحساب','Suspend / ban account')),
        ))),
        Padding(padding:const EdgeInsets.fromLTRB(16,0,16,8),child:SizedBox(width:double.infinity,child:OutlinedButton.icon(
          onPressed:()=>_archiveCustomer(s,sheetContext),
          icon:const Icon(Icons.archive_outlined),
          label:Text(_tx('أرشفة الحساب مع الاحتفاظ بالسجلات','Archive account and retain records')),
        ))),
        Padding(padding:const EdgeInsets.fromLTRB(16,0,16,8),child:SizedBox(width:double.infinity,child:OutlinedButton.icon(
          onPressed:()=>_manageCustomerDevices(s,sheetContext),
          icon:const Icon(Icons.devices_other),
          label:Text(_tx('إدارة الأجهزة وحظر جهاز محدد','Manage devices and block a device')),
        ))),
        Padding(padding:const EdgeInsets.fromLTRB(16,0,16,8),child:SizedBox(width:double.infinity,child:OutlinedButton.icon(
          onPressed:()=>_showCustomerTimeline(s,sheetContext),
          icon:const Icon(Icons.timeline),
          label:Text(_tx('السجل الزمني الموحد للعميل','Unified customer timeline')),
        ))),
        Expanded(child:ListView(padding:const EdgeInsets.symmetric(vertical:8),children:[
          _storeDetailRow(_tx('اسم صاحب الحساب','Account owner'),s['owner_name'],icon:Icons.person_outline),
          _storeDetailRow(_tx('البريد الإلكتروني','Email'),s['owner_email'],icon:Icons.email_outlined),
          _storeDetailRow(_tx('رقم التواصل للمتجر','Store contact phone'),s['phone'],icon:Icons.phone_outlined),
          _storeDetailRow(_tx('اسم المتجر','Store name'),s['store_name'],icon:Icons.storefront_outlined),
          _storeDetailRow(_tx('معرّف المتجر','Store slug'),s['slug'],icon:Icons.link),
          _storeDetailRow(_tx('حالة الحساب','Account status'),_statusLabel(s['status']),icon:Icons.verified_user_outlined),
          _storeDetailRow(_tx('الباقة الحالية','Current plan'),s['plan'],icon:Icons.workspace_premium_outlined),
          _storeDetailRow(_tx('السعر الشهري','Monthly price'),s['monthly_price_egp']==null?null:'${s['monthly_price_egp']} ${_ui('جنيه')}',icon:Icons.payments_outlined),
          _storeDetailRow(_tx('تاريخ إنشاء الحساب','Account created'),s['created_at'],icon:Icons.calendar_today_outlined),
          _storeDetailRow(_tx('بداية الاشتراك · اضغط للتعديل','Subscription start · Tap to edit'),_subscriptionDateLabel(s['subscription_started_at']),icon:Icons.event_available_outlined,onTap:()=>_openSubscriptionEditor(s,sheetContext)),
          _storeDetailRow(_tx('نهاية الاشتراك · اضغط للتعديل','Subscription end · Tap to edit'),_subscriptionDateLabel(s['subscription_ends_at']),icon:Icons.event_busy_outlined,onTap:()=>_openSubscriptionEditor(s,sheetContext)),
          _storeDetailRow(_tx('نوع الاشتراك','Billing cycle'),s['subscription_cycle']=='yearly'?_tx('سنوي','Yearly'):_tx('شهري','Monthly'),icon:Icons.autorenew),
          _storeDetailRow(_tx('المبلغ المحصل','Billed amount'),s['subscription_amount_egp']==null?null:'${s['subscription_amount_egp']} ${_ui('جنيه')}',icon:Icons.payments_outlined),
          _storeDetailRow(_tx('عدد المنتجات','Products'),s['products_count'],icon:Icons.inventory_2_outlined),
          _storeDetailRow(_tx('عدد الطلبات','Orders'),s['orders_count'],icon:Icons.shopping_bag_outlined),
          _storeDetailRow(_tx('عدد محادثات الدعم','Support conversations'),s['support_tickets_count'],icon:Icons.forum_outlined),
          _storeDetailRow(_tx('محادثات تحتاج متابعة','Open support conversations'),s['open_support_tickets_count'],icon:Icons.support_agent),
          _storeDetailRow(_tx('آخر موضوع دعم','Latest support subject'),s['last_support_subject'],icon:Icons.chat_bubble_outline),
          _storeDetailRow(_tx('آخر نشاط دعم','Latest support activity'),s['last_support_at'],icon:Icons.history),
          _storeDetailRow(_tx('آخر طلب متجر','Latest store order'),s['last_order_at'],icon:Icons.shopping_bag_outlined),
        ])),
        Padding(padding:const EdgeInsets.all(14),child:SizedBox(width:double.infinity,child:FilledButton.icon(onPressed:()=>Navigator.pop(sheetContext),icon:const Icon(Icons.check),label:Text(_tx('تم','Done'))))),
      ]))),
    );
  }
  Future<void> _manageCustomerBan(Map<String,dynamic> customer,BuildContext sheetContext) async {
    final userId=customer['owner_id']?.toString()??'';
    if(userId.isEmpty)return;
    final reason=TextEditingController();
    final days=TextEditingController(text:'7');
    var permanent=false,saving=false;
    final isBanned=customer['is_active']==0||customer['is_active']==false||customer['ban_reason']!=null;
    if(isBanned){
      final confirm=await showDialog<bool>(context:sheetContext,builder:(d)=>AlertDialog(
        title:Text(_tx('فك حظر الحساب؟','Unban this account?')),
        content:Text(_tx('سيتمكن العميل من تسجيل الدخول مرة أخرى.','The customer will be able to sign in again.')),
        actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('فك الحظر','Unban')))],
      ));
      if(confirm!=true)return;
      try{
        await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}',method:'PATCH',body:{'action':'unban'},cookie:widget.cookie);
        await load();
        if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(_tx('تم فك حظر الحساب','Account unbanned'))));
      }catch(e){if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
      return;
    }
    await showDialog<void>(context:sheetContext,builder:(d)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('إيقاف حساب العميل','Suspend customer account')),
      content:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        TextField(controller:reason,minLines:2,maxLines:4,decoration:InputDecoration(labelText:_tx('سبب الإيقاف','Reason for suspension'))),
        const SizedBox(height:12),
        TextField(controller:days,enabled:!permanent,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_tx('مدة الإيقاف بالأيام','Duration in days'))),
        CheckboxListTile(contentPadding:EdgeInsets.zero,value:permanent,title:Text(_tx('إيقاف دائم','Permanent suspension')),onChanged:(v)=>setDialog(()=>permanent=v??false)),
      ])),
      actions:[
        TextButton(onPressed:saving?null:()=>Navigator.pop(d),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:saving?null:()async{
          final duration=int.tryParse(days.text.trim());
          if(reason.text.trim().length<3||(!permanent&&(duration==null||duration<1||duration>3650))){ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(_tx('اكتب السبب ومدة صحيحة من 1 إلى 3650 يومًا.','Enter a reason and a duration from 1 to 3650 days.'))));return;}
          setDialog(()=>saving=true);
          try{
            await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}',method:'PATCH',body:{'action':'ban','reason':reason.text.trim(),'duration_days':permanent?null:duration},cookie:widget.cookie);
            if(d.mounted)Navigator.pop(d);
            await load();
            if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(_tx('تم إيقاف حساب العميل','Customer account suspended'))));
          }catch(e){if(d.mounted)setDialog(()=>saving=false);if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },child:Text(saving?_tx('جاري الحفظ...','Saving...'):_tx('تأكيد الإيقاف','Confirm suspension'))),
      ],
    )));
    reason.dispose();days.dispose();
  }
  Future<void> _manageCustomerDevices(Map<String,dynamic> customer,BuildContext sheetContext) async {
    final userId=customer['owner_id']?.toString()??'';
    if(userId.isEmpty)return;
    List<dynamic> devices=[];
    try{final result=await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',cookie:widget.cookie);devices=(result['devices'] as List?)??[];}
    catch(e){if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));return;}
    if(!sheetContext.mounted)return;
    await showDialog<void>(context:sheetContext,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('أجهزة العميل المسجلة','Customer registered devices')),
      content:SizedBox(width:520,height:360,child:devices.isEmpty?Center(child:Text(_tx('لم يتم تسجيل أجهزة بعد. ستظهر الأجهزة بعد تسجيل دخول العميل من إصدار الموقع المحدّث.','No devices registered yet. Devices appear after sign-in from the updated website.'))):ListView(children:devices.map((device){
        final blocked=device['ban_reason']!=null;
        final hash=device['device_hash']?.toString()??'';
        return ListTile(
          contentPadding:EdgeInsets.zero,
          leading:Icon(blocked?Icons.phonelink_erase:Icons.devices_other,color:blocked?Colors.redAccent:themePresets[selectedThemeIndex.value].accent),
          title:Text(device['device_label']?.toString()??_tx('جهاز متصفح','Browser device'),maxLines:1,overflow:TextOverflow.ellipsis),
          subtitle:Text('${_tx('آخر ظهور','Last seen')}: ${device['last_seen_at']??'—'}${blocked?' · '+_tx('محظور','Blocked'):''}',maxLines:2,overflow:TextOverflow.ellipsis),
          trailing:TextButton(onPressed:()async{
            if(blocked){
              try{await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',method:'PATCH',body:{'action':'unban','device_hash':hash},cookie:widget.cookie);final r=await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',cookie:widget.cookie);setDialog(()=>devices=(r['devices'] as List?)??[]);}
              catch(e){if(dialog.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString())));}
            }else{
              final reason=TextEditingController(text:_tx('حظر الجهاز بقرار من الإدارة','Device blocked by platform administration'));
              final days=TextEditingController(text:'30');
              var permanent=false;
              final choice=await showDialog<bool>(context:dialog,builder:(d)=>StatefulBuilder(builder:(d,setD)=>AlertDialog(
                title:Text(_tx('حظر الجهاز','Block device')),
                content:Column(mainAxisSize:MainAxisSize.min,children:[
                  TextField(controller:reason,decoration:InputDecoration(labelText:_tx('السبب','Reason'))),
                  TextField(controller:days,enabled:!permanent,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_tx('المدة بالأيام','Duration in days'))),
                  CheckboxListTile(contentPadding:EdgeInsets.zero,value:permanent,title:Text(_tx('دائم','Permanent')),onChanged:(v)=>setD(()=>permanent=v??false)),
                ]),
                actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('حظر','Block')))],
              )));
              if(choice==true){
                final count=int.tryParse(days.text.trim());
                if(reason.text.trim().length>=3&&(permanent||(count!=null&&count>0&&count<=3650))){
                  try{await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',method:'PATCH',body:{'action':'ban','device_hash':hash,'reason':reason.text.trim(),'duration_days':permanent?null:count},cookie:widget.cookie);final r=await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',cookie:widget.cookie);setDialog(()=>devices=(r['devices'] as List?)??[]);}
                  catch(e){if(dialog.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString())));}
                }
              }
              reason.dispose();days.dispose();
            }
          },child:Text(blocked?_tx('فك الحظر','Unblock'):_tx('حظر','Block'))),
        );
      }).toList())),
      actions:[TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tx('إغلاق','Close')))],
    )));
  }
  Future<void> _restoreSupportTrash(dynamic item,{required bool message}) async {
    final ticketId=item['ticket_id']?.toString()??'';
    if(ticketId.isEmpty)return;
    try{
      await Api.request('/api/admin/support/${Uri.encodeComponent(ticketId)}',method:'PATCH',body:{
        'action':message?'restore_message':'restore_conversation',
        if(message)'message_id':item['message_id']?.toString()??'',
      },cookie:widget.cookie);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تمت الاستعادة من سلة المحذوفات','Restored from recycle bin'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _trashSupportConversation(dynamic ticket) async {
    final confirm=await showDialog<bool>(context:context,builder:(d)=>AlertDialog(
      title:Text(_tx('نقل المحادثة لسلة المحذوفات؟','Move conversation to recycle bin?')),
      content:Text(_tx('ستختفي من صندوق المحادثات النشطة، ويمكن استعادتها من سلة المحذوفات.','It will leave the active inbox and can be restored from the recycle bin.')),
      actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('نقل للسلة','Move to trash')))],
    ));
    if(confirm!=true)return;
    try{
      await Api.request('/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}',method:'PATCH',body:{'action':'delete_conversation','reason':'Moved to recycle bin by administrator'},cookie:widget.cookie);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم نقل المحادثة إلى سلة المحذوفات','Conversation moved to recycle bin'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _toggleSupportConversationBlock(dynamic ticket,bool currentlyBlocked) async {
    final reason=TextEditingController(text:_tx('إيقاف المحادثة بقرار من الإدارة','Conversation paused by platform administration'));
    if(!currentlyBlocked){
      final accepted=await showDialog<bool>(context:context,builder:(d)=>AlertDialog(
        title:Text(_tx('إيقاف هذه المحادثة فقط؟','Block this conversation only?')),
        content:TextField(controller:reason,minLines:2,maxLines:3,decoration:InputDecoration(labelText:_tx('سبب الإيقاف','Block reason'))),
        actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('إيقاف المحادثة','Block conversation')))],
      ));
      if(accepted!=true){reason.dispose();return;}
    }else{
      final accepted=await showDialog<bool>(context:context,builder:(d)=>AlertDialog(
        title:Text(_tx('إعادة فتح المحادثة؟','Unblock conversation?')),
        content:Text(_tx('سيتمكن العميل من إرسال رسائل جديدة في هذه المحادثة.','The customer will be able to send messages in this conversation again.')),
        actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('إعادة الفتح','Unblock')))],
      ));
      if(accepted!=true){reason.dispose();return;}
    }
    try{
      await Api.request('/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}',method:'PATCH',body:{'action':currentlyBlocked?'unblock':'block','reason':reason.text.trim()},cookie:widget.cookie);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx(currentlyBlocked?'تمت إعادة فتح المحادثة':'تم إيقاف المحادثة فقط','Conversation setting updated'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
    reason.dispose();
  }
  Future<void> _archiveCustomer(Map<String,dynamic> customer,BuildContext sheetContext) async {
    final userId=customer['owner_id']?.toString()??'';
    if(userId.isEmpty)return;
    final confirm=await showDialog<bool>(context:sheetContext,builder:(d)=>AlertDialog(
      title:Text(_tx('أرشفة حساب العميل؟','Archive customer account?')),
      content:Text(_tx('سيختفي الحساب من قائمة العملاء ولن يستطيع تسجيل الدخول. ستظل المحادثات والطلبات والفواتير محفوظة في الأرشيف الإداري.','The account will leave the customer list and sign-in will be disabled. Conversations, orders, and invoices remain preserved in the admin archive.')),
      actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('أرشفة الحساب','Archive account')))],
    ));
    if(confirm!=true)return;
    try{
      await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}',method:'PATCH',body:{'action':'archive'},cookie:widget.cookie);
      if(sheetContext.mounted)Navigator.pop(sheetContext);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تمت أرشفة الحساب والاحتفاظ بسجلاته','Account archived with records preserved'))));
    }catch(e){if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _openArchivedAccount(dynamic item) async {
    try{
      final result=await Api.request('/api/admin/archived-accounts/${Uri.encodeComponent(item['id'].toString())}',cookie:widget.cookie);
      final archive=Map<String,dynamic>.from(result['archive']??{}),snapshot=Map<String,dynamic>.from(archive['snapshot']??{});
      final products=(snapshot['products'] as List?)??[],orders=(snapshot['orders'] as List?)??[],tickets=(snapshot['support_tickets'] as List?)??[],invoices=(snapshot['subscription_invoices'] as List?)??[],messages=(snapshot['support_messages'] as List?)??[];
      if(!mounted)return;
      await showDialog<void>(context:context,builder:(d)=>AlertDialog(
        title:Text(_tx('سجل الحساب المؤرشف','Archived account record')),
        content:SizedBox(width:520,height:420,child:ListView(children:[
          Text('${archive['owner_name']??''} · ${archive['owner_email']??''}',style:const TextStyle(fontWeight:FontWeight.w900)),
          Text('${_tx('تاريخ الأرشفة','Archived')}: ${archive['deleted_at']??'—'}',style:const TextStyle(color:Colors.white60,fontSize:11)),
          const Divider(),
          Wrap(spacing:8,runSpacing:8,children:[
            _overviewMetric(_tx('المنتجات','Products'),products.length.toString(),Icons.inventory_2_outlined),
            _overviewMetric(_tx('الطلبات','Orders'),orders.length.toString(),Icons.shopping_bag_outlined),
            _overviewMetric(_tx('المحادثات','Conversations'),tickets.length.toString(),Icons.forum_outlined),
            _overviewMetric(_tx('الفواتير','Invoices'),invoices.length.toString(),Icons.receipt_long_outlined),
          ]),
          const SizedBox(height:10),
          Text(_tx('الفواتير المحفوظة','Preserved invoices'),style:const TextStyle(fontWeight:FontWeight.w800)),
          ...invoices.take(30).map((x)=>ListTile(dense:true,title:Text(x['description']?.toString()??''),subtitle:Text('${x['created_at']??''} · ${x['status']??''}'),trailing:Text('${x['amount_egp']??0} ${_ui('جنيه')}'))),
          Text(_tx('محادثات الدعم المحفوظة','Preserved support conversations'),style:const TextStyle(fontWeight:FontWeight.w800)),
          ...tickets.take(30).map((x)=>ListTile(dense:true,title:Text(x['subject']?.toString()??''),subtitle:Text('${x['created_at']??''} · ${x['status']??''}'))),
          Text('${_tx('عدد الرسائل المحفوظة','Preserved messages')}: ${messages.length}',style:const TextStyle(color:Colors.white60,fontSize:12)),
        ])),
        actions:[TextButton(onPressed:()=>Navigator.pop(d),child:Text(_tx('إغلاق','Close')))],
      ));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _reviewBanAppeal(dynamic appeal,String status) async {
    final id=appeal['id']?.toString()??'';
    if(id.isEmpty)return;
    try{
      await Api.request('/api/admin/ban-appeals/${Uri.encodeComponent(id)}',method:'PATCH',body:{'status':status},cookie:widget.cookie);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx(status=='approved'?'تم قبول الاعتراض وفك الحظر':'تم رفض الاعتراض','Appeal reviewed'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  String _subscriptionDateLabel(dynamic value){
    final ms=int.tryParse(value?.toString()??'');
    if(ms==null||ms<=0)return _tx('غير مسجل','Not recorded');
    final d=DateTime.fromMillisecondsSinceEpoch(ms);
    return '${d.day.toString().padLeft(2,'0')}/${d.month.toString().padLeft(2,'0')}/${d.year}';
  }
  Future<void> _openSubscriptionEditor(Map<String,dynamic> store,BuildContext sheetContext) async {
    try {
      final saved=await Navigator.of(sheetContext).push<bool>(MaterialPageRoute(builder:(_)=>SubscriptionEditorPage(store:store,cookie:widget.cookie,english:english)));
      if(saved==true&&mounted){
        if(sheetContext.mounted)Navigator.of(sheetContext).pop();
        await load();
        final refreshed=stores.firstWhere((x)=>x['store_id']==store['store_id'],orElse:()=>store);
        if(mounted)_showStoreDetails(refreshed);
      }
    } catch(e) {
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تعذر فتح إدارة الاشتراك')+': '+e.toString().replaceFirst('Exception: ',''))));
    }
  }
  Future<void> _changePlan(dynamic store,String plan) async {
    if(store['plan']==plan)return;
    try {
      await Api.request('/api/admin/${Uri.encodeComponent(store['store_id'].toString())}',method:'PATCH',body:{'plan':plan},cookie:widget.cookie);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم تغيير الباقة وتحديث السعر والثيم'))));
      await load();
    } catch(e) { if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ','')))); }
  }
  Widget _requests()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('الطلبات والمدفوعات','Requests & payments'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    Text(_tx('طلبات تغيير الباقة','Plan change requests'),style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(planRequests.isEmpty)Text(_tx('لا توجد طلبات تغيير باقة','No plan change requests')),
    ...planRequests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:const Icon(Icons.workspace_premium_outlined,color:Color(0xFFD6AE6D)),title:Text('${r['display_requested_plan']??r['requested_plan']??_ui('باقة')} · ${r['store_name']??''}'),subtitle:Text('${r['owner_email']??''} · ${_ui(r['billing_cycle']=='yearly'?'سنوي · 12 شهرًا':'شهري · شهر واحد')} · ${_ui('حالة الطلب:')} ${_statusLabel(r['status'])} · ${_ui('الدفع:')} ${_ui(r['payment_status']??'غير مطلوب/غير مسجل')}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewPlan(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_ui('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_ui('رفض')))]):Text(_statusLabel(r['status']))))),
    const SizedBox(height:18),Text(_tx('طلبات التجديد','Renewal requests'),style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(renewals.isEmpty)Text(_tx('لا توجد طلبات تجديد','No renewal requests')),
    ...renewals.take(50).map((r)=>Card(child:ListTile(leading:const Icon(Icons.autorenew,color:Color(0xFFD6AE6D)),title:Text('${r['store_name']??_ui('متجر')} · ${r['amount_egp']??0} ${_ui('جنيه')}'),subtitle:Text('${r['owner_email']??''} · ${_ui(r['billing_cycle']=='yearly'?'سنوي · 12 شهرًا':'شهري · شهر واحد')} · ${_statusLabel(r['status'])}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewRenewal(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_ui('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_ui('رفض')))]):Text(_statusLabel(r['status']))))),
    const SizedBox(height:18),Text(_tx('مراجعة عمليات الدفع','Payment review'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(requests.isEmpty)Text(_tx('لا توجد عمليات دفع','No payment transactions')),
    ...requests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:Icon(r['payment_status']=='completed'?Icons.verified:Icons.hourglass_top,color:r['payment_status']=='completed'?Colors.greenAccent:Colors.orangeAccent),title:Text('${r['requested_plan']??_ui('طلب')} · ${r['amount_egp']??0} ${_ui('جنيه')}'),subtitle:Text('${r['store_name']??''} · ${r['owner_email']??''}\n${_ui(r['billing_cycle']=='yearly'?'سنوي · 12 شهرًا':'شهري · شهر واحد')} · ${_ui(r['payment_status']=='completed'?'تم التحقق من الدفع':'بانتظار التحقق من الدفع')} · ${_ui('حالة الطلب:')} ${_statusLabel(r['request_status']??'لم يُنشأ بعد')}'),trailing:r['request_status']=='pending'&&r['payment_status']=='completed'?Wrap(spacing:4,children:[IconButton(tooltip:_tx('موافقة على الباقة','Approve plan'),onPressed:()=>_reviewPlan(r['id'].toString(),'approved'),icon:const Icon(Icons.check_circle,color:Colors.greenAccent)),IconButton(tooltip:_tx('رفض الطلب','Reject request'),onPressed:()=>_reviewPlan(r['id'].toString(),'rejected'),icon:const Icon(Icons.cancel_outlined,color:Colors.redAccent))]):Text(_statusLabel(r['payment_status'])))))
  ]));
  Future<void> _reviewPlan(String id,String decision) async {try{await Api.request('/api/admin/plan-requests/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui(decision=='approved'?'تمت الموافقة على تغيير الباقة':'تم رفض طلب تغيير الباقة'))));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Future<void> _reviewRenewal(String id,String decision) async {try{await Api.request('/api/admin/renewals/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui(decision=='approved'?'تم اعتماد التجديد':'تم رفض التجديد'))));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Widget _notifications()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('الإشعارات والنشاط','Notifications and activity'),style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:12),
    if(notifications.isEmpty)Text(_tx('لا توجد أنشطة مسجلة حاليًا','No activity recorded yet.')),
    ...notifications.map((n)=>Card(child:ListTile(leading:Icon(_notificationIcon(n['type']?.toString()??''),color:const Color(0xFFD6AE6D)),title:Text(n['title']?.toString()??_ui('نشاط جديد')),subtitle:Text('${n['store_name']??''} · ${n['detail']??''}'),trailing:Text(n['created_at']?.toString().split(' ').first??''))))
  ]));
  IconData _notificationIcon(String type)=>switch(type){'payment'=>Icons.payments_outlined,'renewal'=>Icons.autorenew,'plan'=>Icons.workspace_premium_outlined,'order'=>Icons.shopping_bag_outlined,'support'=>Icons.support_agent,'login'=>Icons.login,_=>Icons.notifications_outlined};
  Future<void> _showPlatformControls() async {
    Map<String,dynamic> planData,settingsData;
    try{
      planData=await Api.request('/api/admin/plans',cookie:widget.cookie);
      settingsData=await Api.request('/api/admin/settings',cookie:widget.cookie);
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));return;}
    final plans=(planData['plans'] as List? ?? []).map((x)=>Map<String,dynamic>.from(x as Map)).toList();
    final discounts=Map<String,dynamic>.from(planData['discounts']??{'discount_monthly_percent':0,'discount_yearly_percent':30});
    final discountControllers={'discount_monthly_percent':TextEditingController(text:discounts['discount_monthly_percent'].toString()),'discount_yearly_percent':TextEditingController(text:discounts['discount_yearly_percent'].toString())};
    final settings=Map<String,dynamic>.from(settingsData['settings']??{});
    final editors=<String,Map<String,TextEditingController>>{};
    final levels=<String,Map<String,String>>{};
    final active=<String,bool>{};
    for(final p in plans){
      final code=p['code'].toString();
      editors[code]={
        'name':TextEditingController(text:p['name']?.toString()??''),
        'price':TextEditingController(text:p['monthly_price']?.toString()??'0'),
        'description':TextEditingController(text:p['description']?.toString()??''),
        'products':TextEditingController(text:p['products_limit']?.toString()??'10'),
        'orders':TextEditingController(text:p['monthly_orders_limit']?.toString()??'30'),
        'themes':TextEditingController(text:p['theme_count']?.toString()??'3'),
        'sort':TextEditingController(text:p['sort_order']?.toString()??'0'),
      };
      levels[code]={'inventory':p['inventory_level']?.toString()??'basic','analytics':p['analytics_level']?.toString()??'basic','customization':p['customization_level']?.toString()??'limited','support':p['priority_support']?.toString()??'0'};
      active[code]=p['is_active']==1||p['is_active']==true;
    }
    final paymentControllers={
      'wallet':TextEditingController(text:settings['payment_wallet_number']?.toString()??''),
      'instapay':TextEditingController(text:settings['payment_instapay_username']?.toString()??''),
      'telda':TextEditingController(text:settings['payment_telda_username']?.toString()??''),
      'whatsapp':TextEditingController(text:settings['support_whatsapp_number']?.toString()??''),
    };
    var walletEnabled=settings['payment_wallet_enabled']!='0';
    var instaEnabled=settings['payment_instapay_enabled']!='0';
    var teldaEnabled=settings['payment_telda_enabled']!='0';
    var callMode=(settings['video_calls_enabled']=='1'||settings['video_calls_enabled']==1||settings['video_calls_enabled']==true)?'audio_video':(settings['voice_calls_enabled']=='1'||settings['voice_calls_enabled']==1||settings['voice_calls_enabled']==true)?'audio':'off';
    var saving=false;
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
        return SafeArea(child:Padding(
      padding:EdgeInsets.only(left:16,right:16,top:18,bottom:MediaQuery.viewInsetsOf(ctx).bottom+12),
      child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.9,child:Column(children:[
        Row(children:[const Icon(Icons.tune,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_ui('مركز التحكم في الباقات والدفع'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        Expanded(child:ListView(children:[
          Text(_ui('نسب الخصم'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
          Text(_ui('كل نسبة مستقلة. اكتب 0% لإلغاء الخصم تمامًا.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
          Row(children:[
            Expanded(child:TextField(keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('خصم الشهري %')),controller:discountControllers['discount_monthly_percent'],onChanged:(v)=>discounts['discount_monthly_percent']=int.tryParse(v)??0)),
            const SizedBox(width:10),
            Expanded(child:TextField(keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('خصم السنوي %')),controller:discountControllers['discount_yearly_percent'],onChanged:(v)=>discounts['discount_yearly_percent']=int.tryParse(v)??0)),
          ]),
          const SizedBox(height:16),Text(_ui('إعداد كل باقة'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
          ...plans.map((p){final code=p['code'].toString(),e=editors[code]!,l=levels[code]!;return Card(child:Padding(padding:const EdgeInsets.all(12),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
            Row(children:[Expanded(child:Text(_ui(code.toUpperCase()),style:const TextStyle(fontWeight:FontWeight.w900,color:Color(0xFFD6AE6D)))),Switch(value:active[code]??true,onChanged:code=='free'?null:(v)=>setSheet(()=>active[code]=v)),Text(_ui('متاحة'))]),
            TextField(controller:e['name'],decoration:InputDecoration(labelText:_ui('اسم الباقة'))),
            TextField(controller:e['price'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('السعر الأساسي الشهري بالجنيه')),enabled:code!='free'),
            TextField(controller:e['description'],maxLines:2,decoration:InputDecoration(labelText:_ui('وصف الباقة'))),
            TextField(controller:e['sort'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('ترتيب الظهور'))),
            Row(children:[Expanded(child:TextField(controller:e['products'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('حد المنتجات · -1 غير محدود')))),const SizedBox(width:8),Expanded(child:TextField(controller:e['orders'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('حد الطلبات · -1 غير محدود'))))]),
            Row(children:[Expanded(child:TextField(controller:e['themes'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('عدد الثيمات')))),const SizedBox(width:8),Expanded(child:DropdownButtonFormField<String>(initialValue:l['inventory'],decoration:InputDecoration(labelText:_ui('المخزون')),items:[DropdownMenuItem(value:'basic',child:Text(_ui('أساسي'))),DropdownMenuItem(value:'advanced',child:Text(_ui('متقدم')))],onChanged:(v)=>setSheet(()=>l['inventory']=v??'basic')))]),
            Row(children:[Expanded(child:DropdownButtonFormField<String>(initialValue:l['analytics'],decoration:InputDecoration(labelText:_ui('التحليلات')),items:[DropdownMenuItem(value:'basic',child:Text(_ui('أساسي'))),DropdownMenuItem(value:'advanced',child:Text(_ui('متقدم')))],onChanged:(v)=>setSheet(()=>l['analytics']=v??'basic'))),const SizedBox(width:8),Expanded(child:DropdownButtonFormField<String>(initialValue:l['customization'],decoration:InputDecoration(labelText:_ui('التخصيص')),items:[DropdownMenuItem(value:'limited',child:Text(_ui('محدود'))),DropdownMenuItem(value:'enhanced',child:Text(_ui('محسن'))),DropdownMenuItem(value:'full',child:Text(_ui('كامل')))],onChanged:(v)=>setSheet(()=>l['customization']=v??'limited')))]),
            DropdownButtonFormField<String>(initialValue:l['support'],decoration:InputDecoration(labelText:_ui('مستوى الدعم')),items:[DropdownMenuItem(value:'0',child:Text(_ui('عادي'))),DropdownMenuItem(value:'1',child:Text(_ui('أولوية'))),DropdownMenuItem(value:'2',child:Text(_ui('أولوية قصوى')))],onChanged:(v)=>setSheet(()=>l['support']=v??'0')),
          ])));}),
          const SizedBox(height:18),Text(_ui('إتاحة المكالمات للعملاء'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
          Text(_ui('تحكم مركزي في ظهور خيارات الاتصال داخل واجهة العملاء.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
          const SizedBox(height:8),
          DropdownButtonFormField<String>(initialValue:callMode,decoration:InputDecoration(labelText:_ui('وضع المكالمات')),items:[
            DropdownMenuItem(value:'off',child:Text(_ui('إيقاف كل المكالمات وإخفاء الخيار'))),
            DropdownMenuItem(value:'audio',child:Text(_ui('مكالمات صوتية فقط'))),
            DropdownMenuItem(value:'audio_video',child:Text(_ui('مكالمات صوت وفيديو'))),
          ],onChanged:(v)=>setSheet(()=>callMode=v??'off')),
          const SizedBox(height:18),Text(_ui('وسائل الدفع لتجديد الاشتراكات'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
          TextField(controller:paymentControllers['wallet'],decoration:InputDecoration(labelText:_ui('رقم المحفظة'))),
          SwitchListTile(contentPadding:EdgeInsets.zero,value:walletEnabled,title:Text(_ui('تفعيل المحفظة')),onChanged:(v)=>setSheet(()=>walletEnabled=v)),
          TextField(controller:paymentControllers['instapay'],decoration:InputDecoration(labelText:_ui('عنوان InstaPay'))),
          SwitchListTile(contentPadding:EdgeInsets.zero,value:instaEnabled,title:Text(_ui('تفعيل InstaPay')),onChanged:(v)=>setSheet(()=>instaEnabled=v)),
          TextField(controller:paymentControllers['telda'],decoration:InputDecoration(labelText:_ui('اسم مستخدم Telda'))),
          SwitchListTile(contentPadding:EdgeInsets.zero,value:teldaEnabled,title:Text(_ui('تفعيل Telda')),onChanged:(v)=>setSheet(()=>teldaEnabled=v)),
          TextField(controller:paymentControllers['whatsapp'],decoration:InputDecoration(labelText:_ui('رقم واتساب الدعم (اختياري)'))),
        ])),
        SizedBox(width:double.infinity,child:FilledButton.icon(onPressed:saving?null:()async{
          setSheet(()=>saving=true);
          try{
            final payload=plans.map((p){final code=p['code'].toString(),e=editors[code]!,l=levels[code]!;return {'code':code,'name':e['name']!.text.trim(),'monthly_price':code=='free'?0:(int.tryParse(e['price']!.text)??-1),'description':e['description']!.text.trim(),'is_active':active[code]??true,'products_limit':int.tryParse(e['products']!.text)??0,'monthly_orders_limit':int.tryParse(e['orders']!.text)??0,'theme_count':int.tryParse(e['themes']!.text)??0,'sort_order':int.tryParse(e['sort']!.text)??0,'inventory_level':l['inventory'],'analytics_level':l['analytics'],'customization_level':l['customization'],'priority_support':int.tryParse(l['support']??'0')??0};}).toList();
            await Api.request('/api/admin/plans',method:'PATCH',body:{'plans':payload,'discounts':discounts},cookie:widget.cookie);
            await Api.request('/api/admin/settings',method:'PATCH',body:{'payment_wallet_number':paymentControllers['wallet']!.text.trim(),'payment_instapay_username':paymentControllers['instapay']!.text.trim(),'payment_telda_username':paymentControllers['telda']!.text.trim(),'support_whatsapp_number':paymentControllers['whatsapp']!.text.trim(),'payment_wallet_enabled':walletEnabled,'payment_instapay_enabled':instaEnabled,'payment_telda_enabled':teldaEnabled,'call_mode':callMode,'voice_calls_enabled':callMode!='off','video_calls_enabled':callMode=='audio_video'},cookie:widget.cookie);
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم حفظ إعدادات الباقات والخصومات ووسائل الدفع'))));
            if(ctx.mounted)Navigator.pop(ctx);
          }catch(e){setSheet(()=>saving=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.save),label:Text(_ui('حفظ كل الإعدادات')))),
      ]))),
      );}));
    for(final group in editors.values){for(final controller in group.values){controller.dispose();}}
    for(final controller in paymentControllers.values){controller.dispose();}
    for(final controller in discountControllers.values){controller.dispose();}
  }
  void _previewSound(String key) {
    switch (key) {
      case 'sound_menu_click':
        _playMenuClick();
        break;
      case 'sound_success':
        _playFeedback(true);
        break;
      case 'sound_error':
        _playFeedback(false);
        break;
      case 'sound_notification':
        _playNotification();
        break;
    }
  }

  Future<void> _restoreDefaultSoundLevels() async {
    const defaults = <String, String>{
      'sound_menu_click': '.18',
      'sound_success': '.62',
      'sound_error': '.82',
      'sound_notification': '.24',
    };
    try {
      await Future.wait(defaults.entries.map((entry) => storage.write(key: entry.key, value: entry.value)));
      _menuClickVolume = .18;
      _successFeedbackVolume = .62;
      _errorFeedbackVolume = .82;
      _notificationVolume = .24;
      if (mounted) setState(() {});
    } catch (error, stackTrace) {
      debugPrint('KHOFASH audio settings reset failed: $error');
      debugPrintStack(stackTrace: stackTrace);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(_ui('تعذر استعادة مستويات الصوت'))),
        );
      }
    }
  }

  Widget _soundSlider(String label,double value,String key)=>Padding(
    padding:const EdgeInsets.only(top:10),
    child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[
        Expanded(child:Text(label)),
        Text('${(value*100).round()}%'),
        IconButton(
          tooltip:_ui('تجربة الصوت'),
          onPressed:()=>_previewSound(key),
          icon:const Icon(Icons.play_arrow_rounded),
        ),
      ]),
      Slider(value:value.clamp(0.0,1.0).toDouble(),min:0,max:1,onChanged:(v)=>_saveSoundLevel(key,v)),
    ]),
  );
  Future<void> _saveSoundLevel(String key,double value) async {
    final v=value.clamp(0.0,1.0).toDouble();
    if(key=='sound_menu_click')_menuClickVolume=v;
    if(key=='sound_success')_successFeedbackVolume=v;
    if(key=='sound_error')_errorFeedbackVolume=v;
    if(key=='sound_notification')_notificationVolume=v;
    await storage.write(key:key,value:v.toStringAsFixed(2));
    if(mounted)setState((){});
  }
  Future<void> _showSystemHealth() async {
    var loading=true,started=false;
    final checks=<Map<String,dynamic>>[];
    Future<void> refresh(StateSetter setSheet) async {
      loading=true;
      checks.clear();
      setSheet((){});
      const probes=<({String label,String path})>[
        (label:'تسجيل الإدارة',path:'/api/admin/auth/me'),
        (label:'إعدادات المنصة',path:'/api/admin/settings'),
        (label:'بيانات العملاء',path:'/api/admin/stores'),
        (label:'البيانات المالية',path:'/api/admin/finance'),
        (label:'الإشعارات',path:'/api/admin/notifications'),
      ];
      final results=await Future.wait(probes.map((probe) async {
        final watch=Stopwatch()..start();
        try {
          await Api.request(probe.path,cookie:widget.cookie).timeout(const Duration(seconds:12));
          watch.stop();
          return <String,dynamic>{'label':probe.label,'ok':true,'ms':watch.elapsedMilliseconds,'error':''};
        } catch(e) {
          watch.stop();
          return <String,dynamic>{'label':probe.label,'ok':false,'ms':watch.elapsedMilliseconds,'error':e.toString().replaceFirst('Exception: ','')};
        }
      }));
      checks.addAll(results);
      loading=false;
      if(mounted)setSheet((){});
    }
    await showModalBottomSheet<void>(
      context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,
      builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
        if(!started){started=true;Future.microtask(()=>refresh(setSheet));}
        final healthy=checks.where((x)=>x['ok']==true).length;
        return SafeArea(child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.78,child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
          Row(children:[
            Icon(Icons.monitor_heart_outlined,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),
            const SizedBox(width:9),
            Expanded(child:Text(_tx('صحة النظام','System health'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),
            IconButton(onPressed:loading?null:()=>refresh(setSheet),icon:const Icon(Icons.refresh)),
            IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close)),
          ]),
          Text(loading?_tx('جاري فحص خدمات المنصة...','Checking platform services...'):'$healthy / ${checks.length} ${_tx('خدمات تعمل','services operational')}',style:TextStyle(color:!loading&&healthy==checks.length?Colors.lightGreenAccent:Colors.white70,fontWeight:FontWeight.w700)),
          const SizedBox(height:12),
          if(loading)const LinearProgressIndicator(minHeight:3),
          Expanded(child:loading?const Center(child:CircularProgressIndicator()):ListView.separated(
            itemCount:checks.length,separatorBuilder:(_,__)=>const Divider(height:1),
            itemBuilder:(context,index){
              final item=checks[index],ok=item['ok']==true;
              return ListTile(
                contentPadding:EdgeInsets.zero,
                leading:Icon(ok?Icons.check_circle_rounded:Icons.error_outline_rounded,color:ok?Colors.lightGreenAccent:Colors.redAccent),
                title:Text(item['label'].toString(),style:const TextStyle(fontWeight:FontWeight.w800)),
                subtitle:Text(ok?'${item['ms']} ms':item['error'].toString(),maxLines:2,overflow:TextOverflow.ellipsis,style:TextStyle(fontSize:11,color:ok?Colors.white54:Colors.orangeAccent)),
                trailing:Text(ok?_tx('يعمل','Online'):_tx('تعطل','Issue'),style:TextStyle(fontSize:11,fontWeight:FontWeight.w800,color:ok?Colors.lightGreenAccent:Colors.redAccent)),
              );
            },
          )),
          Text(_tx('الفحص يقيس استجابة واجهات API الأساسية باستخدام جلسة الإدارة الحالية.','Checks core API response using the current admin session.'),style:const TextStyle(color:Colors.white38,fontSize:10)),
        ]))));
      }),
    );
  }

  Future<void> _showServiceStatus() async {
    Map<String,dynamic> settings={};
    try{
      final result=await Api.request('/api/admin/settings',cookie:widget.cookie);
      settings=Map<String,dynamic>.from(result['settings']??{});
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));return;}
    var status=(settings['service_status']??'operational').toString();
    final message=TextEditingController(text:settings['service_message']?.toString()??'');
    var saving=false;
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet)=>SafeArea(child:Padding(
      padding:EdgeInsets.fromLTRB(16,18,16,MediaQuery.viewInsetsOf(ctx).bottom+14),
      child:Column(mainAxisSize:MainAxisSize.min,crossAxisAlignment:CrossAxisAlignment.stretch,children:[
        Row(children:[const Icon(Icons.health_and_safety_outlined,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_tx('حالة الخدمة والصيانة','Service status & maintenance'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        DropdownButtonFormField<String>(initialValue:status,decoration:InputDecoration(labelText:_tx('حالة المنصة','Platform status')),items:[
          DropdownMenuItem(value:'operational',child:Text(_tx('تعمل بشكل طبيعي','Operational'))),
          DropdownMenuItem(value:'degraded',child:Text(_tx('أداء أبطأ من المعتاد','Degraded performance'))),
          DropdownMenuItem(value:'maintenance',child:Text(_tx('صيانة','Maintenance'))),
        ],onChanged:(v)=>setSheet(()=>status=v??'operational')),
        const SizedBox(height:12),
        TextField(controller:message,maxLength:240,maxLines:3,decoration:InputDecoration(labelText:_tx('رسالة تظهر للعملاء','Customer-facing message'),hintText:_tx('اكتب تفاصيل الحالة أو موعد الصيانة','Describe the service status or maintenance window'))),
        const SizedBox(height:10),
        FilledButton.icon(onPressed:saving?null:()async{
          setSheet(()=>saving=true);
          try{
            await Api.request('/api/admin/settings',method:'PATCH',body:{'service_status':status,'service_message':message.text.trim()},cookie:widget.cookie);
            if(ctx.mounted)Navigator.pop(ctx);
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم تحديث حالة الخدمة','Service status updated'))));
          }catch(e){
            if(ctx.mounted)setSheet(()=>saving=false);
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));
          }
        },icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.save),label:Text(_tx('حفظ حالة الخدمة','Save service status'))),
      ]),
    ))));
    message.dispose();
  }

  Future<void> _showAutomationRules() async {
    var loading=true,saving=false,started=false;
    List<Map<String,dynamic>> rules=[];
    String? error;
    Future<void> refresh(StateSetter setSheet) async {
      try{
        final result=await Api.request('/api/admin/automation-rules',cookie:widget.cookie);
        rules=(result['rules'] as List? ?? []).map((x)=>Map<String,dynamic>.from(x as Map)).toList();
        error=null;
      }catch(e){error=e.toString().replaceFirst('Exception: ','');}
      loading=false;
      if(mounted)setSheet((){});
    }
    await showModalBottomSheet<void>(
      context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,
      builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
        if(loading&&!started){started=true;unawaited(refresh(setSheet));}
        return SafeArea(child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.72,child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
          Row(children:[const Icon(Icons.auto_awesome,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_tx('الأتمتة الذكية','Automation rules'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
          Text(_tx('تحكم في الرسائل والتنبيهات التي ينفذها النظام تلقائيًا للعملاء.','Control the messages and reminders the platform sends automatically.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
          const Divider(height:22),
          Expanded(child:loading?const Center(child:CircularProgressIndicator()):error!=null?Center(child:Text(error!)):ListView(children:[
            for(final rule in rules)SwitchListTile(
              contentPadding:EdgeInsets.zero,
              title:Text(rule['label']?.toString()??''),
              subtitle:Text(rule['key']?.toString()??'',style:const TextStyle(fontSize:10,color:Colors.white38)),
              value:rule['enabled']==true,
              onChanged:saving?null:(value)async{
                final previous=rule['enabled']==true;
                setSheet(()=>rule['enabled']=value);
                saving=true;
                try{
                  await Api.request('/api/admin/automation-rules',method:'PATCH',body:{'rules':[{'key':rule['key'],'enabled':value}]},cookie:widget.cookie);
                  if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم حفظ قاعدة الأتمتة','Automation rule saved'))));
                }catch(e){
                  setSheet(()=>rule['enabled']=previous);
                  if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));
                }
                saving=false;
                if(ctx.mounted)setSheet((){});
              },
            ),
          ])),
          OutlinedButton.icon(onPressed:loading?null:()=>refresh(setSheet),icon:const Icon(Icons.refresh),label:Text(_tx('تحديث القواعد','Refresh rules'))),
        ]))));
      }),
    );
  }

  Future<void> _showAuditLog() async {
    var loading=true;
    List<dynamic> logs=[];
    String error='';
    Future<void> refresh(StateSetter setSheet) async {
      try{final result=await Api.request('/api/admin/audit?limit=150',cookie:widget.cookie);logs=(result['logs'] as List?)??[];error='';}
      catch(e){error=e.toString().replaceFirst('Exception: ','');}
      loading=false;
      setSheet((){});
    }
    var started=false;
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
      if(!started){started=true;Future.microtask(()=>refresh(setSheet));}
      return SafeArea(child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.82,child:Padding(padding:const EdgeInsets.all(16),child:Column(children:[
        Row(children:[const Icon(Icons.history,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_tx('سجل نشاط الإدارة','Admin activity log'),style:const TextStyle(fontSize:19,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>refresh(setSheet),icon:const Icon(Icons.refresh)),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        const Divider(),
        Expanded(child:loading?const Center(child:CircularProgressIndicator()):error.isNotEmpty?Center(child:Text(error)):logs.isEmpty?Center(child:Text(_tx('لا توجد أنشطة مسجلة بعد.','No activity recorded yet.'))):ListView.separated(itemCount:logs.length,separatorBuilder:(_,__)=>const Divider(height:1),itemBuilder:(context,index){
          final item=Map<String,dynamic>.from(logs[index] as Map),details=Map<String,dynamic>.from(item['details']??{});
          final detailText=details.entries.map((e)=>'${e.key}: ${e.value}').join(' · ');
          return ListTile(dense:true,leading:const Icon(Icons.shield_outlined,color:Color(0xFFD6AE6D)),title:Text(item['action']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.w800)),subtitle:Text([item['actor_email']?.toString()??'',item['entity_type']?.toString()??'',detailText,item['created_at']?.toString()??''].where((x)=>x.isNotEmpty).join('\n'),style:const TextStyle(fontSize:11)),isThreeLine:true);
        })),
      ]))));
    }));
  }

  Future<void> _showTelegramSettings() async {
    final token=TextEditingController();
    var connected=false,managed=false,saving=false,username='';
    String? status;
    try{
      final r=await Api.request('/api/admin/telegram/config',cookie:widget.cookie);
      connected=r['connected']==true;
      managed=r['managed_by_environment']==true;
      username=r['username']?.toString()??'';
      status=connected?_tx('البوت متصل','Bot connected'):_tx('غير متصل','Not connected');
    }catch(e){status=e.toString().replaceFirst('Exception: ','');}
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet)=>SafeArea(child:Padding(
      padding:EdgeInsets.fromLTRB(16,18,16,MediaQuery.viewInsetsOf(ctx).bottom+14),
      child:Column(mainAxisSize:MainAxisSize.min,crossAxisAlignment:CrossAxisAlignment.stretch,children:[
        Row(children:[const Icon(Icons.telegram,color:Color(0xFF55B8E8),size:28),const SizedBox(width:10),Expanded(child:Text(_tx('ربط بوت تيليجرام','Connect Telegram bot'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        const SizedBox(height:8),
        Text(status??'',style:TextStyle(color:connected?Colors.lightGreenAccent:Colors.white70,fontWeight:FontWeight.w700)),
        if(username.isNotEmpty)Text('@$username',style:const TextStyle(color:Colors.white60)),
        if(managed)Padding(padding:const EdgeInsets.only(top:8),child:Text(_tx('التوكن مُدار من أسرار Cloudflare ولا يمكن تغييره من التطبيق.','This token is managed by Cloudflare secrets and cannot be changed here.'),style:const TextStyle(color:Colors.white60,fontSize:12))),
        if(!managed) ...[
          const SizedBox(height:12),
          TextField(controller:token,obscureText:true,autocorrect:false,enableSuggestions:false,decoration:InputDecoration(labelText:_tx('Bot Token','Bot Token'),hintText:'123456:ABC...',prefixIcon:const Icon(Icons.key_outlined))),
          const SizedBox(height:10),
          FilledButton.icon(onPressed:saving?null:()async{
            if(token.text.trim().isEmpty)return;
            setSheet(()=>saving=true);
            try{
              final result=await Api.request('/api/admin/telegram/config',method:'POST',body:{'token':token.text.trim()},cookie:widget.cookie);
              connected=true;username=result['username']?.toString()??'';token.clear();
              status=_tx('تم التحقق من البوت وحفظ التوكن بشكل مشفر','Bot verified and token stored encrypted');
            }catch(e){status=e.toString().replaceFirst('Exception: ','');}
            if(ctx.mounted)setSheet((){saving=false;});
          },icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.verified_user_outlined),label:Text(_tx('تحقق واحفظ بأمان','Verify and save securely'))),
        ],
        const SizedBox(height:8),
        OutlinedButton.icon(onPressed:!connected||saving?null:()async{
          setSheet(()=>saving=true);
          try{await Api.request('/api/admin/telegram/setup',method:'POST',body:{},cookie:widget.cookie);status=_tx('تم ربط Webhook بنجاح','Webhook connected successfully');}
          catch(e){status=e.toString().replaceFirst('Exception: ','');}
          if(ctx.mounted)setSheet((){saving=false;});
        },icon:const Icon(Icons.link),label:Text(_tx('اختبار الربط وتفعيل Webhook','Test connection and enable webhook'))),
        if(connected&&!managed)TextButton.icon(onPressed:saving?null:()async{
          setSheet(()=>saving=true);
          try{await Api.request('/api/admin/telegram/config',method:'DELETE',cookie:widget.cookie);connected=false;username='';status=_tx('تم فصل البوت','Bot disconnected');}
          catch(e){status=e.toString().replaceFirst('Exception: ','');}
          if(ctx.mounted)setSheet((){saving=false;});
        },icon:const Icon(Icons.link_off,color:Colors.redAccent),label:Text(_tx('فصل البوت','Disconnect bot'))),
        if(status!=null)Padding(padding:const EdgeInsets.only(top:8),child:Text(status!,style:const TextStyle(color:Colors.white70,fontSize:12))),
      ]),
    ))));
    token.dispose();
  }
  Future<void> _showCoupons() async {
    final code=TextEditingController(),discount=TextEditingController(text:'10'),limit=TextEditingController(text:'100');
    var loading=true,creating=false;List<dynamic> coupons=[];
    Future<void> refresh(StateSetter setSheet) async {try{final r=await Api.request('/api/admin/coupons',cookie:widget.cookie);coupons=(r['coupons'] as List?)??[];}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}loading=false;setSheet((){});}
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
      if(loading)unawaited(refresh(setSheet));
      return SafeArea(child:Padding(padding:EdgeInsets.fromLTRB(16,16,16,MediaQuery.viewInsetsOf(ctx).bottom+12),child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.88,child:Column(children:[
        Row(children:[const Icon(Icons.confirmation_number_outlined,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_ui('إدارة كوبونات الاشتراك'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        const SizedBox(height:10),
        TextField(controller:code,decoration:InputDecoration(labelText:_ui('كود الخصم'),hintText:'KHOFASH10',suffixIcon:IconButton(tooltip:_ui('توليد كود'),onPressed:()=>setSheet(()=>code.text='KH'+DateTime.now().millisecondsSinceEpoch.toRadixString(36).toUpperCase()),icon:const Icon(Icons.auto_awesome)))),
        Row(children:[Expanded(child:TextField(controller:discount,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('نسبة الخصم %')))),const SizedBox(width:10),Expanded(child:TextField(controller:limit,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('الحد الأقصى للاستخدام'))))]),
        const SizedBox(height:10),
        SizedBox(width:double.infinity,child:FilledButton.icon(onPressed:creating?null:()async{
          final pct=int.tryParse(discount.text.trim()),max=int.tryParse(limit.text.trim());
          if(code.text.trim().length<4||pct==null||max==null){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('راجع الكود ونسبة الخصم وحد الاستخدام'))));return;}
          setSheet(()=>creating=true);
          try{await Api.request('/api/admin/coupons',method:'POST',body:{'code':code.text.trim(),'discount_percent':pct,'max_uses':max},cookie:widget.cookie);code.clear();await refresh(setSheet);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم إنشاء الكوبون'))));}
          catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
          if(ctx.mounted)setSheet(()=>creating=false);
        },icon:creating?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.add),label:Text(_ui('إنشاء كوبون')))),
        const Divider(height:24),
        Expanded(child:loading?const Center(child:CircularProgressIndicator()):coupons.isEmpty?Center(child:Text(_ui('لا توجد كوبونات حتى الآن'))):ListView(children:coupons.map((raw){final c=Map<String,dynamic>.from(raw as Map);final used=int.tryParse('${c['used_count']??0}')??0,reserved=int.tryParse('${c['reserved_count']??0}')??0;return Card(child:ListTile(leading:const Icon(Icons.local_offer_outlined,color:Color(0xFFD6AE6D)),title:Text('${c['code']} · ${c['discount_percent']}%'),subtitle:Text('${_ui('استخدام')} $used / ${c['max_uses']} · ${_ui('محجوز')} $reserved'),trailing:Switch(value:c['is_active']==1||c['is_active']==true,onChanged:(v)async{try{await Api.request('/api/admin/coupons',method:'PATCH',body:{'id':c['id'],'is_active':v},cookie:widget.cookie);await refresh(setSheet);}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}})));}).toList())),
      ]))));
    }));
    code.dispose();discount.dispose();limit.dispose();
  }
  Widget _websiteSeasonalSettings()=>FutureBuilder<Map<String,dynamic>>(
    future:Api.request('/api/admin/settings',cookie:widget.cookie),
    builder:(context,snapshot){
      if(snapshot.connectionState==ConnectionState.waiting)return const Card(child:Padding(padding:EdgeInsets.all(18),child:Center(child:CircularProgressIndicator())));
      if(snapshot.hasError)return Card(child:ListTile(leading:const Icon(Icons.cloud_off_outlined),title:Text(_tx('تعذر تحميل ثيمات الموقع','Could not load website themes')),subtitle:Text(snapshot.error.toString()),trailing:IconButton(icon:const Icon(Icons.refresh),onPressed:()=>setState((){}))));
      final settings=Map<String,dynamic>.from(snapshot.data?['settings'] as Map? ?? {});
      bool enabled=settings['seasonal_theme_enabled']?.toString()!='0';
      bool offerEnabled=settings['seasonal_offer_enabled']?.toString()!='0';
      String selected=(settings['seasonal_theme']??'christmas').toString();
      String offerTitle=(settings['seasonal_offer_title']??'عروض الكريسماس من BAYNZO 🎄').toString();
      String offerText=(settings['seasonal_offer_text']??'من 25 إلى 29 ديسمبر: عروض خاصة، ومعاها أول 30 يومًا مجانًا لتجربة متجرك.').toString();
      const themes=<Map<String,String>>[
        {'id':'none','ar':'بدون ثيم · الوضع الطبيعي','en':'No theme · Original site'},
        {'id':'christmas','ar':'الكريسماس 🎄','en':'Christmas 🎄'},
        {'id':'new_year','ar':'رأس السنة ✨','en':'New Year ✨'},
        {'id':'valentines','ar':'عيد الحب 💗','en':"Valentine's Day 💗"},
        {'id':'ramadan','ar':'رمضان 🌙','en':'Ramadan 🌙'},
        {'id':'eid_fitr','ar':'عيد الفطر 🌙','en':'Eid al-Fitr 🌙'},
        {'id':'eid_adha','ar':'عيد الأضحى ✨','en':'Eid al-Adha ✨'},
        {'id':'mothers_day','ar':'عيد الأم 🌷','en':"Mother's Day 🌷"},
        {'id':'summer','ar':'الصيف ☀️','en':'Summer ☀️'},
        {'id':'back_to_school','ar':'العودة للمدارس 📚','en':'Back to school 📚'},
        {'id':'black_friday','ar':'Black Friday ⚡','en':'Black Friday ⚡'},
      ];
      bool saving=false;
      return StatefulBuilder(builder:(ctx,setCard)=>Card(
        child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
          Row(children:[Icon(Icons.auto_awesome,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),const SizedBox(width:9),Expanded(child:Text(_tx('مواسم الموقع والعروض','Website seasons & offers'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)))]),
          const SizedBox(height:5),
          Text(_tx('الثيمات دي بتظهر على الموقع والمتاجر العامة فقط، ومش بتغيّر شكل تطبيق الإدارة. الحركة خفيفة وسلسة.','These themes affect the public website and storefronts only, never the admin app. Motion is subtle and smooth.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
          const SizedBox(height:12),
          SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('تفعيل أجواء الموسم على الموقع','Enable seasonal effects on website')),subtitle:Text(_tx('تقدر توقفها وترجع الموقع لشكله الطبيعي في أي وقت.','Turn this off to restore the original website appearance.')),value:enabled,onChanged:(v)=>setCard(()=>enabled=v)),
          DropdownButtonFormField<String>(
            initialValue:themes.any((x)=>x['id']==selected)?selected:'christmas',
            decoration:InputDecoration(labelText:_tx('اختار المناسبة','Choose an occasion')),
            items:themes.map((x)=>DropdownMenuItem<String>(value:x['id'],child:Text(english?x['en']!:x['ar']!))).toList(),
            onChanged:(v)=>setCard(()=>selected=v??'none'),
          ),
          const SizedBox(height:8),
          SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('إظهار شريط العروض على الموقع','Show promotional banner on website')),subtitle:Text(_tx('يظهر في الصفحة الرئيسية وصفحات المتاجر، ويتلوّن تلقائيًا حسب الثيم المختار.','Appears on the landing page and storefronts, styled to match the selected theme.')),value:offerEnabled,onChanged:(v)=>setCard(()=>offerEnabled=v)),
          TextFormField(initialValue:offerTitle,maxLength:100,decoration:InputDecoration(labelText:_tx('عنوان العرض','Offer headline')),onChanged:(v)=>offerTitle=v),
          const SizedBox(height:8),
          TextFormField(initialValue:offerText,maxLength:240,minLines:2,maxLines:3,decoration:InputDecoration(labelText:_tx('تفاصيل العرض','Offer details')),onChanged:(v)=>offerText=v),
          const SizedBox(height:12),
          SizedBox(width:double.infinity,child:FilledButton.icon(
            onPressed:saving?null:()async{
              setCard(()=>saving=true);
              try{
                await Api.request('/api/admin/settings',method:'PATCH',cookie:widget.cookie,body:{
                  'seasonal_theme_enabled':enabled,
                  'seasonal_theme':selected,
                  'seasonal_offer_enabled':offerEnabled,
                  'seasonal_offer_title':offerTitle.trim(),
                  'seasonal_offer_text':offerText.trim(),
                });
                if(ctx.mounted)ScaffoldMessenger.of(ctx).showSnackBar(SnackBar(content:Text(_tx('تم تحديث ثيمات وعروض الموقع. افتح الموقع أو حدّثه لمشاهدة التغيير.','Website themes and offers saved. Refresh the website to see the changes.'))));
              }catch(e){
                if(ctx.mounted)ScaffoldMessenger.of(ctx).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));
              }
              if(ctx.mounted)setCard(()=>saving=false);
            },
            icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.save_outlined),
            label:Text(_tx('حفظ إعدادات الموقع','Save website settings')),
          )),
        ])),
      ));
    },
  );

  Widget _settings()=>ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('إعدادات التطبيق','App settings'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:6),
    Text(_tx('خصص شكل BAYNZO ADMIN من مكان واحد. الاختيارات محفوظة على هذا الجهاز.','Customize BAYNZO ADMIN in one place. Your choices are saved on this device.'),style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:16),
    _websiteSeasonalSettings(),
    const SizedBox(height:12),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.palette_outlined),SizedBox(width:9),Text(_tx('اختيار الثيم','Choose theme'),style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),Text(_tx('6 ثيمات مختلفة مع معاينة مباشرة.','Six themes with live preview.'),style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:8,runSpacing:8,children:[for(var i=0;i<themePresets.length;i++)ChoiceChip(label:Text(_themeLabel(themePresets[i])),selected:selectedThemeIndex.value==i,avatar:CircleAvatar(radius:7,backgroundColor:themePresets[i].accent),onSelected:(_)=>_saveTheme(i))]),
    ]))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.nights_stay_outlined,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),const SizedBox(width:9),Text(_tx('أجواء الخلفية السينمائية','Cinematic background effects'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),Text(_tx('تحكم مستقل في المطر والخفافيش والبرق، مع خيارات للحركة والأداء.','Control rain, bats and lightning independently, with motion and performance options.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:12),
      Text(_tx('اختيار خلفية متحركة','Choose an animated background'),style:const TextStyle(fontWeight:FontWeight.w800)),
      const SizedBox(height:7),
      ValueListenableBuilder<int>(valueListenable:selectedBackdropScene,builder:(context,value,_){
        const arabic=['المدينة الأصلية','القصر القوطي','الغابة المسكونة','المدينة السيبرانية','الشفق فوق الجبال','بحر منتصف الليل','كثبان القمر','المجرة','أسطح ممطرة','الآثار المتوهجة','مدينة الضباب'];
        const english=['Original city','Gothic castle','Haunted forest','Cyber city','Mountain aurora','Midnight ocean','Moonlit dunes','Galaxy','Rainy rooftops','Ember ruins','Fog city'];
        return Wrap(spacing:7,runSpacing:7,children:[for(var i=0;i<arabic.length;i++)ChoiceChip(label:Text(_tx(arabic[i],english[i])),selected:value==i,onSelected:(_)=>_saveBackdropScene(i))]);
      }),

      const SizedBox(height:10),
      OutlinedButton.icon(onPressed:_pickCustomBackdrop,icon:const Icon(Icons.wallpaper_outlined),label:Text(_tx('اختيار خلفية من الجهاز','Choose a background from this device'))),
      ValueListenableBuilder<String?>(valueListenable:customBackdropPath,builder:(context,path,_)=>
        path==null?Text(_tx('الخلفية الافتراضية قيد الاستخدام.','Using the built-in background.'),style:const TextStyle(color:Colors.white54,fontSize:11)):
        Row(children:[Expanded(child:Text(_tx('خلفية مخصصة نشطة (تدعم GIF المتحرك)','Custom background active (animated GIF supported)'),style:const TextStyle(color:Colors.white70,fontSize:11))),TextButton(onPressed:_clearCustomBackdrop,child:Text(_tx('إزالة','Clear')))])),

      ValueListenableBuilder<bool>(valueListenable:backdropRainEnabled,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('المطر المائل','Slanted rain')),value:v,onChanged:(x)=>_saveBackdropOption(backdropRainEnabled,'backdrop_rain',x))),
      ValueListenableBuilder<bool>(valueListenable:backdropBatsEnabled,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('الخفافيش المتحركة','Animated bats')),value:v,onChanged:(x)=>_saveBackdropOption(backdropBatsEnabled,'backdrop_bats',x))),
      ValueListenableBuilder<bool>(valueListenable:backdropLightningEnabled,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('ضربات البرق','Lightning flashes')),value:v,onChanged:(x)=>_saveBackdropOption(backdropLightningEnabled,'backdrop_lightning',x))),
      const SizedBox(height:8),
      ValueListenableBuilder<double>(valueListenable:backdropBatSpeed,builder:(c,v,_)=>Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Row(children:[Expanded(child:Text(_tx('سرعة الخفافيش','Bat speed'))),Text('${v.toStringAsFixed(1)}×')]),
        Slider(value:v,min:.35,max:2.5,divisions:43,onChanged:(x)=>_saveBackdropSpeed(backdropBatSpeed,'backdrop_bat_speed',x)),
      ])),
      ValueListenableBuilder<double>(valueListenable:backdropRainSpeed,builder:(c,v,_)=>Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Row(children:[Expanded(child:Text(_tx('سرعة المطر','Rain speed'))),Text('${v.toStringAsFixed(1)}×')]),
        Slider(value:v,min:.35,max:2.5,divisions:43,onChanged:(x)=>_saveBackdropSpeed(backdropRainSpeed,'backdrop_rain_speed',x)),
      ])),
      const Divider(height:12),
      ValueListenableBuilder<bool>(valueListenable:backdropReducedMotion,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('تقليل الحركة والوميض','Reduce motion and flashes')),subtitle:Text(_tx('إيقاف حركة المطر والخفافيش والبرق.','Stop animated rain, bats and lightning.')),value:v,onChanged:(x)=>_saveBackdropOption(backdropReducedMotion,'backdrop_reduced_motion',x))),
      ValueListenableBuilder<bool>(valueListenable:backdropAdaptivePerformance,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('توفير الأداء','Performance saver')),subtitle:Text(_tx('شغّل الخيار عند الحاجة لتقليل كثافة المؤثرات وتخفيف الحمل، وأوقفه للعودة للجودة الكاملة.','Turn this on when you want fewer effects and lower device load; turn it off for full effects.')),value:v,onChanged:(x)=>_saveBackdropOption(backdropAdaptivePerformance,'backdrop_adaptive',x))),
    ]))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:ValueListenableBuilder<double>(valueListenable:selectedSurfaceOpacity,builder:(ctx,opacity,_){
      final preset=themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()];
      return Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Row(children:[const Icon(Icons.opacity),const SizedBox(width:9),Expanded(child:Text(_tx('شفافية الواجهة','Interface transparency'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold))),Text('${(opacity*100).round()}%',style:TextStyle(color:preset.accent,fontWeight:FontWeight.w900))]),
        const SizedBox(height:5),Text(_tx('اسحب المؤشر وشاهد المعاينة تتغير لحظيًا قبل حفظ الدرجة.','Drag the slider and preview the transparency live.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
        Slider(value:opacity,min:.35,max:.96,divisions:61,label:'${(opacity*100).round()}%',onChanged:_saveSurfaceOpacity),
        const SizedBox(height:6),
        Container(height:104,width:double.infinity,decoration:BoxDecoration(borderRadius:BorderRadius.circular(17),gradient:LinearGradient(colors:[preset.background,Color.lerp(preset.background,preset.accent,.24)!,preset.background],begin:Alignment.topLeft,end:Alignment.bottomRight),border:Border.all(color:preset.accent.withValues(alpha:.35))),child:Center(child:Container(width:230,padding:const EdgeInsets.all(14),decoration:BoxDecoration(color:preset.surface.withValues(alpha:opacity),borderRadius:BorderRadius.circular(14),border:Border.all(color:preset.accent.withValues(alpha:.7)),boxShadow:[BoxShadow(color:preset.accent.withValues(alpha:.13),blurRadius:18)]),child:Text(_tx('معاينة شفافية المربعات','Panel transparency preview'),textAlign:TextAlign.center,style:const TextStyle(fontWeight:FontWeight.w800))))),
      ]);
    }))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.interests_outlined),SizedBox(width:9),Text(_tx('اختيار أيقونة الواجهة','Choose app icon'),style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),Text(_tx('اختار الرمز اللي يظهر داخل التطبيق بجوار اسمه.','Choose the emblem shown beside the app name.'),style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:10,runSpacing:10,children:[for(var i=0;i<emblemIcons.length;i++)ChoiceChip(label:Icon(emblemIcons[i]),selected:selectedEmblemIndex.value==i,onSelected:(_)=>_saveEmblem(i))]),
    ]))),

        Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[const Icon(Icons.volume_up_outlined),const SizedBox(width:9),Expanded(child:Text(_ui('التحكم في الأصوات'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold))),IconButton(tooltip:_ui('استعادة الافتراضي'),onPressed:_restoreDefaultSoundLevels,icon:const Icon(Icons.restart_alt))]),
      Text(_ui('تحكم مستقل في مستوى كل مؤثر صوتي، والتغييرات محفوظة على الجهاز.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
      _soundSlider(_ui('صوت الضغط على أيقونات القائمة'),_menuClickVolume,'sound_menu_click'),
      _soundSlider(_ui('صوت النجاح والتأكيد'),_successFeedbackVolume,'sound_success'),
      _soundSlider(_ui('صوت الخطأ والتنبيه'),_errorFeedbackVolume,'sound_error'),
      _soundSlider(_ui('صوت الإشعارات'),_notificationVolume,'sound_notification'),
    ]))),
    Card(child:ListTile(leading:const Icon(Icons.tune,color:Color(0xFFD6AE6D)),title:Text(_ui('إدارة الباقات ووسائل الدفع')),subtitle:Text(_ui('الأسعار والخصومات ومميزات كل باقة وطرق الدفع وتفعيلها')),trailing:const Icon(Icons.chevron_right),onTap:_showPlatformControls)),
    Card(child:ListTile(leading:const Icon(Icons.confirmation_number_outlined,color:Color(0xFFD6AE6D)),title:Text(_ui('إدارة كوبونات الخصم')),subtitle:Text(_ui('إنشاء أكواد خصم وتحديد النسبة وعدد مرات الاستخدام')),trailing:const Icon(Icons.chevron_right),onTap:_showCoupons)),
    Card(child:ListTile(leading:const Icon(Icons.telegram,color:Color(0xFF55B9E8)),title:Text(_tx('ربط بوت تيليجرام','Connect Telegram bot')),subtitle:Text(_tx('إدخال التوكن والتحقق من الاتصال وإدارة Webhook','Enter token, verify connection and manage webhook')),trailing:const Icon(Icons.chevron_right),onTap:_showTelegramSettings)),
    Card(child:ListTile(leading:const Icon(Icons.history,color:Color(0xFFD6AE6D)),title:Text(_tx('سجل نشاط الإدارة','Admin activity log')),subtitle:Text(_tx('مراجعة تغييرات الباقات والكوبونات والإعدادات والمكالمات','Review plan, coupon, settings and call-permission changes')),trailing:const Icon(Icons.chevron_right),onTap:_showAuditLog)),
    Card(child:ListTile(leading:Icon(Icons.auto_awesome,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),title:Text(_tx('الأتمتة الذكية','Automation rules')),subtitle:Text(_tx('الترحيب بالعملاء وتنبيهات الاشتراك وردود الدعم','Welcome messages, subscription reminders and support updates')),trailing:const Icon(Icons.chevron_right),onTap:_showAutomationRules)),
    Card(child:ListTile(leading:Icon(Icons.health_and_safety_outlined,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),title:Text(_tx('حالة الخدمة والصيانة','Service status & maintenance')),subtitle:Text(_tx('إظهار تنبيه حالة المنصة للعملاء','Show platform status notices to customers')),trailing:const Icon(Icons.chevron_right),onTap:_showServiceStatus)),
    Card(child:ListTile(leading:Icon(Icons.monitor_heart_outlined,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),title:Text(_tx('مراقبة صحة النظام','System health monitor')),subtitle:Text(_tx('فحص اتصال خدمات الإدارة وزمن استجابتها','Check admin service connectivity and response time')),trailing:const Icon(Icons.chevron_right),onTap:_showSystemHealth)),
 
    Card(child:ListTile(leading:const Icon(Icons.translate),title:Text(_tx('لغة التطبيق','App language')),subtitle:Text(english?'English':'العربية'),trailing:const Icon(Icons.swap_horiz),onTap:_toggleLanguage)),
     Card(child:ListTile(leading:const Icon(Icons.link),title:Text(_tx('موقع العملاء الرئيسي','Main customer website')),subtitle:const Text(apiBase),trailing:const Icon(Icons.open_in_new),onTap:()=>launchUrl(Uri.parse(apiBase)))),
    Card(child:ListTile(leading:const Icon(Icons.phonelink_lock),title:Text(_tx('قفل التطبيق برقم PIN','Lock app with PIN')),subtitle:Text(_tx('اختيار 4 أو 6 أو 8 أرقام','Choose 4, 6, or 8 digits')),onTap:_setPin)),
    Card(child:ListTile(leading:const Icon(Icons.devices),title:Text(_tx('الأجهزة المسجل منها الدخول','Signed-in devices')),subtitle:Text('${devices.length} جهاز مسجل'),trailing:const Icon(Icons.chevron_right),onTap:_showDevices)),
    Card(child:ListTile(leading:const Icon(Icons.history),title:Text(_tx('سجل تسجيلات الدخول','Login history')),subtitle:Text(_tx('عرض آخر نشاط دخول للإدارة','View recent admin sign-in activity')),onTap:_showLoginEvents)),
    Card(child:ListTile(leading:const Icon(Icons.notifications_active_outlined),title:Text(_tx('الإشعارات','Notifications')),subtitle:Text(_ui('الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.')))),
    Card(child:ListTile(
      leading:Icon(updateAvailable?Icons.system_update_alt:Icons.verified_outlined,color:updateAvailable?Colors.lightGreenAccent:Colors.white70),
      title:Text(updateAvailable?_ui('يتوفر تحديث جديد'):_ui('فحص تحديثات التطبيق')),
      subtitle:Text(updateChecking?_ui('جاري فحص الإصدار...'):updateAvailable?'${_ui('يتوفر الإصدار ')}${updateVersion??''} · ${_ui('اضغط لعرض طريقة التحديث')}':_ui('التطبيق محدث إلى آخر إصدار.')),
      trailing:FilledButton.tonal(onPressed:updateChecking?null:()=>updateAvailable?openAppUpdate():checkForAppUpdate(),child:Text(updateAvailable?_ui('تحديث'):_ui('فحص'))),
      onTap:updateAvailable?openAppUpdate:()=>checkForAppUpdate(),
    )),
    const SizedBox(height:12),OutlinedButton.icon(onPressed:widget.onLogout,icon:const Icon(Icons.logout),label:Text(_tx('تسجيل الخروج','Sign out'))),
    const SizedBox(height:18),
    Center(child:Text('BAYNZO ADMIN · v$appVersion',style:TextStyle(color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent.withValues(alpha:.72),fontSize:11,fontWeight:FontWeight.w700,letterSpacing:.5)))
  ]);
  Future<void> _saveBackdropSpeed(ValueNotifier<double> target,String key,double value) async {
    final speed=value.clamp(.35,2.5).toDouble();
    target.value=speed;
    await storage.write(key:key,value:speed.toStringAsFixed(2));
  }
  Future<void> _saveTheme(int index) async {selectedThemeIndex.value=index;await storage.write(key:'app_theme_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _saveEmblem(int index) async {selectedEmblemIndex.value=index;await storage.write(key:'app_emblem_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _showDevices() async {
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(sheet)=>StatefulBuilder(builder:(context,setSheet)=>SafeArea(child:Padding(padding:const EdgeInsets.all(16),child:Column(mainAxisSize:MainAxisSize.min,children:[
      Text(_ui('الأجهزة المسجل منها الدخول'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.bold)),const SizedBox(height:12),
      if(devices.isEmpty)Text(_tx('لا توجد أجهزة مسجلة','No registered devices')),
      ...devices.map((d)=>ListTile(leading:const Icon(Icons.devices),title:Text(d['device_name']?.toString()??_ui('جهاز')),subtitle:Text('${d['platform']??''} · ${_ui('آخر نشاط:')} ${d['last_seen_at']??''}'),trailing:IconButton(icon:const Icon(Icons.logout,color:Colors.redAccent),onPressed:()async{try{await Api.request('/api/admin/devices/${Uri.encodeComponent(d['device_id'].toString())}',method:'DELETE',cookie:widget.cookie);devices.remove(d);setSheet((){});}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}}))),
      const SizedBox(height:8),TextButton(onPressed:()=>Navigator.pop(sheet),child:Text(_ui('إغلاق')))
    ])))));
  }
  Future<void> _showLoginEvents() async {
    try {
      final result=await Api.request('/api/admin/login-events',cookie:widget.cookie);
      final events=(result['events'] as List?)??[];
      if(!mounted)return;
      await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(c)=>SafeArea(child:ListView(padding:const EdgeInsets.all(16),shrinkWrap:true,children:[
        Text(_ui('سجل تسجيلات الدخول'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.bold)),
        if(events.isEmpty)Text(_tx('لا توجد تسجيلات دخول مسجلة','No login records')),
        ...events.map((e)=>ListTile(leading:const Icon(Icons.login),title:Text(e['email']?.toString()??''),subtitle:Text('${e['device_name']??''} · ${e['platform']??''} · ${e['created_at']??''}')))
      ])));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}
  }
  Future<void> _setPin() async {
    final length=await showModalBottomSheet<int>(context:context,builder:(c)=>SafeArea(child:Column(mainAxisSize:MainAxisSize.min,children:[for(final n in [4,6,8])ListTile(title:Text('$n ${_ui('أرقام')}'),onTap:()=>Navigator.pop(c,n)),ListTile(title:Text(_ui('إلغاء القفل')),onTap:()=>Navigator.pop(c,0))])));
    if(!mounted)return;
    if(length==null)return;
    if(length==0){await storage.delete(key:'app_pin');if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم إيقاف PIN'))));return;}
    final ctrl=TextEditingController();
    final pin=await showDialog<String>(context:context,builder:(c)=>AlertDialog(title:Text('${_ui('إنشاء PIN من ')}$length ${_ui('أرقام')}'),content:TextField(controller:ctrl,keyboardType:TextInputType.number,maxLength:length,obscureText:true,decoration:const InputDecoration(hintText:'PIN')),actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_ui('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,ctrl.text),child:Text(_ui('حفظ')))]));
    if(pin!=null&&RegExp(r'^[0-9]{' + length.toString() + r'}$').hasMatch(pin)){await storage.write(key:'app_pin',value:pin);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم حفظ PIN بأمان على الجهاز'))));}
  }
}

class SubscriptionEditorPage extends StatefulWidget {
  final Map<String,dynamic> store;
  final String cookie;
  final bool english;
  const SubscriptionEditorPage({super.key,required this.store,required this.cookie,required this.english});
  @override State<SubscriptionEditorPage> createState()=>_SubscriptionEditorPageState();
}
class _SubscriptionEditorPageState extends State<SubscriptionEditorPage> {
  late DateTime start,end;
  late TextEditingController durationController;
  late String cycle;
  bool saving=false;
  @override void initState(){
    super.initState();
    final now=DateTime.now();
    final rawStart=_readDateTime(widget.store['subscription_started_at']);
    final rawEnd=_readDateTime(widget.store['subscription_ends_at']);
    start=rawStart==null?DateTime(now.year,now.month,now.day):DateTime(rawStart.year,rawStart.month,rawStart.day);
    end=rawEnd==null?start.add(const Duration(days:30)):DateTime(rawEnd.year,rawEnd.month,rawEnd.day);
    if(!end.isAfter(start))end=start.add(const Duration(days:30));
    cycle=widget.store['subscription_cycle']=='yearly'?'yearly':'monthly';
    final elapsedDays=rawStart!=null&&rawEnd!=null&&rawEnd.isAfter(rawStart)?(rawEnd.difference(rawStart).inMilliseconds/Duration.millisecondsPerDay).ceil():end.difference(start).inDays;
    durationController=TextEditingController(text:'${elapsedDays.clamp(1,1825)}');
  }
  DateTime? _readDateTime(dynamic value){
    final ms=int.tryParse(value?.toString()??'');
    if(ms==null||ms<=0)return null;
    return DateTime.fromMillisecondsSinceEpoch(ms);
  }
  String _fmt(DateTime d)=>'${d.day.toString().padLeft(2,'0')}/${d.month.toString().padLeft(2,'0')}/${d.year}';
  void _syncEndFromDuration(){
    final days=int.tryParse(durationController.text);
    if(days==null||days<1||days>1825)return;
    setState(()=>end=DateTime(start.year,start.month,start.day).add(Duration(days:days-1,hours:23,minutes:59,seconds:59)));
  }
  Future<void> _pickStart() async {
    final picked=await showDatePicker(context:context,initialDate:start,firstDate:DateTime(2000),lastDate:DateTime(2100));
    if(picked==null)return;
    setState(()=>start=picked);
    _syncEndFromDuration();
  }
  Future<void> _pickEnd() async {
    final picked=await showDatePicker(context:context,initialDate:end.isBefore(start)?start:end,firstDate:start,lastDate:DateTime(2100));
    if(picked==null)return;
    setState((){
      end=DateTime(picked.year,picked.month,picked.day,23,59,59);
      durationController.text='${end.difference(DateTime(start.year,start.month,start.day)).inDays+1}';
    });
  }
  void _setCycle(String value){
    final months=value=='yearly'?12:1;
    final targetMonth=DateTime(start.year,start.month+months,1);
    final lastDay=DateTime(targetMonth.year,targetMonth.month+1,0).day;
    final anniversary=DateTime(targetMonth.year,targetMonth.month,start.day>lastDay?lastDay:start.day);
    final nextEnd=anniversary.subtract(const Duration(seconds:1));
    setState((){
      cycle=value;
      end=nextEnd;
      durationController.text='${nextEnd.difference(DateTime(start.year,start.month,start.day)).inDays+1}';
    });
  }
  Future<void> _save() async {
    if(saving)return;
    final days=int.tryParse(durationController.text);
    if(days==null||days<1||days>1825||!end.isAfter(start)){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('راجع مدة الاشتراك والتواريخ','Check the subscription duration and dates'))));
      return;
    }
    setState(()=>saving=true);
    try{
      await Api.request('/api/admin/${Uri.encodeComponent(widget.store['store_id'].toString())}',method:'PATCH',cookie:widget.cookie,body:{
        'subscription_started_at':DateTime(start.year,start.month,start.day).millisecondsSinceEpoch,
        'subscription_ends_at':DateTime(end.year,end.month,end.day,23,59,59).millisecondsSinceEpoch,
        'subscription_cycle':cycle,
        'reactivate':true,
      });
      if(mounted)Navigator.of(context).pop(true);
    }catch(e){
      if(mounted){
        setState(()=>saving=false);
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));
      }
    }
  }
  String _tx(String ar,String en)=>widget.english?en:ar;
  @override void dispose(){durationController.dispose();super.dispose();}
  @override Widget build(BuildContext context){
    final accent=themePresets[selectedThemeIndex.value].accent;
    return Directionality(textDirection:widget.english?TextDirection.ltr:TextDirection.rtl,child:Scaffold(
      appBar:AppBar(title:Text(_tx('إدارة مدة الاشتراك','Subscription term management'))),
      body:SafeArea(child:ListView(padding:const EdgeInsets.all(18),children:[
        Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
          Text(widget.store['store_name']?.toString()??_tx('المتجر','Store'),style:const TextStyle(fontSize:19,fontWeight:FontWeight.w900)),
          Text(widget.store['owner_email']?.toString()??'',style:const TextStyle(color:Colors.white60)),
          const SizedBox(height:16),
          Text(_tx('نوع الاشتراك','Billing cycle'),style:const TextStyle(color:Colors.white70)),
          const SizedBox(height:8),
          SegmentedButton<String>(segments:[
            ButtonSegment(value:'monthly',label:Text(_tx('شهري','Monthly')),icon:const Icon(Icons.calendar_view_month)),
            ButtonSegment(value:'yearly',label:Text(_tx('سنوي','Yearly')),icon:const Icon(Icons.calendar_month)),
          ],selected:{cycle},onSelectionChanged:(v)=>_setCycle(v.first)),
          const SizedBox(height:18),
          ListTile(contentPadding:EdgeInsets.zero,leading:Icon(Icons.event_available,color:accent),title:Text(_tx('بداية الاشتراك','Subscription start')),subtitle:Text(_fmt(start)),trailing:const Icon(Icons.edit_calendar),onTap:_pickStart),
          const Divider(),
          ListTile(contentPadding:EdgeInsets.zero,leading:Icon(Icons.event_busy,color:accent),title:Text(_tx('نهاية الاشتراك','Subscription end')),subtitle:Text(_fmt(end)),trailing:const Icon(Icons.edit_calendar),onTap:_pickEnd),
          const SizedBox(height:8),
          TextField(controller:durationController,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_tx('مدة الاشتراك بالأيام','Duration in days'),helperText:_tx('تعديل المدة يحدّث تاريخ الانتهاء تلقائيًا','Changing the duration recalculates the end date'),prefixIcon:const Icon(Icons.timelapse)),onChanged:(_)=>_syncEndFromDuration()),
          const SizedBox(height:12),
          Builder(builder:(context){
            final monthly=double.tryParse(widget.store['monthly_price_egp']?.toString()??'')??0;
            final billed=cycle=='yearly'?(monthly*12*0.7).round():monthly.round();
            return Container(padding:const EdgeInsets.all(12),decoration:BoxDecoration(color:accent.withValues(alpha:.10),borderRadius:BorderRadius.circular(12),border:Border.all(color:accent.withValues(alpha:.35))),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
              Text(_tx('قيمة الاشتراك حسب النوع المختار','Subscription amount for selected cycle'),style:const TextStyle(fontWeight:FontWeight.w700)),
              const SizedBox(height:5),
              Text(cycle=='yearly'?_tx('خصم 30% مطبق على إجمالي 12 شهرًا','30% discount applied to the 12-month total'):_tx('السعر الشهري دون خصم سنوي','Monthly price, no annual discount'),style:const TextStyle(color:Colors.white60,fontSize:12)),
              const SizedBox(height:5),
              Text('${billed.toString()} ${_tx('جنيه','EGP')}',style:TextStyle(fontSize:22,fontWeight:FontWeight.w900,color:accent)),
            ]));
          }),
        ]))),
        const SizedBox(height:12),
        FilledButton.icon(onPressed:saving?null:_save,icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.save_outlined),label:Text(saving?_tx('جاري الحفظ...','Saving...'):_tx('حفظ التعديلات','Save changes'))),
      ])),
    ));
  }
}
// Annual subscription editor: calendar-aware term selection and discounted price preview.
).hasMatch(expectedDigest)){
        throw Exception('UPDATE_CHECKSUM_MISSING: تعذر التحقق من بصمة حزمة التحديث المنشورة.');
      }
      final actualDigest=await sha256.bind(archive.openRead()).first;
      if(actualDigest.toString()!=expectedDigest){
        throw Exception('UPDATE_CHECKSUM_MISMATCH: الحزمة التي تم تنزيلها لا تطابق الإصدار المنشور؛ أُوقف التثبيت لحماية النسخة الحالية.');
      }
      if(mounted&&Navigator.of(context,rootNavigator:true).canPop())Navigator.of(context,rootNavigator:true).pop();
      await progressDialog;
      if(!mounted)return;

      final sizeMb=(downloadedLength/1048576).toStringAsFixed(1);
      final installNow=await showDialog<bool>(
        context:context,barrierDismissible:false,
        builder:(dialogContext)=>AlertDialog(
          title:Row(children:[const Icon(Icons.verified_rounded,color:Colors.lightGreenAccent,size:28),const SizedBox(width:10),Expanded(child:Text(_tx('الملفات جاهزة للتثبيت','Files ready to install')))]),
          content:Text('${_tx('تم تنزيل ملفات الإصدار','Version files downloaded')} ${updateVersion??''} ($sizeMb MB).\n\n${_tx('التطبيق لم يُغلق حتى الآن. اضغط بدء التثبيت عندما تكون جاهزًا.','The app is still open. Choose Install now when you are ready.')}'),
          actions:[
            TextButton(onPressed:()=>Navigator.pop(dialogContext,false),child:Text(_tx('تأجيل','Later'))),
            FilledButton.icon(onPressed:()=>Navigator.pop(dialogContext,true),icon:const Icon(Icons.system_update_alt),label:Text(_tx('بدء التثبيت','Install now'))),
          ],
        ),
      );
      if(installNow!=true){
        await temp.delete(recursive:true);
        if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم تجهيز التحديث ويمكنك تثبيته لاحقًا.','The update is ready and can be installed later.'))));
        return;
      }

      final installDir=File(Platform.resolvedExecutable).parent.path;
      final exeName=Platform.resolvedExecutable.split(Platform.pathSeparator).last;
      final script=File('${temp.path}\\install-update.ps1');
      final statusPath=_updateStatusPath;
      final installerScriptText=await rootBundle.loadString('assets/install-update.ps1');
      // Windows PowerShell 5.1 reliably reads UTF-16LE scripts with a BOM.
      // Writing UTF-8 without a BOM can be decoded using the active ANSI code page.
      final installerScriptBytes=BytesBuilder(copy:false)..add([0xFF,0xFE]);
      for(final unit in installerScriptText.codeUnits){
        installerScriptBytes.add([unit&0xFF,(unit>>8)&0xFF]);
      }
      final expectedInstallerBytes=installerScriptBytes.takeBytes();
      await script.writeAsBytes(expectedInstallerBytes,flush:true);
      final actualInstallerBytes=await script.readAsBytes();
      // Compare each byte at its actual offset; byte values are not array indices.
      final installerBytesMatch =
          actualInstallerBytes.length == expectedInstallerBytes.length &&
          expectedInstallerBytes.asMap().entries.every(
            (entry) => actualInstallerBytes[entry.key] == entry.value,
          );
      if (!installerBytesMatch) {
        throw Exception('INSTALLER_SCRIPT_WRITE_MISMATCH: تعذر التحقق من سلامة ملف التثبيت بعد كتابته.');
      }
      final readyFile=File('${temp.path}\\installer-ready.flag');
      final logFile=File('${temp.path}\\installer.log');
      await logFile.writeAsString('[DART] Preparing installer process.\r\n',flush:true);
      final windowsRoot=Platform.environment['WINDIR']??r'C:\Windows';
      final powershellPath='$windowsRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
      if(!await File(powershellPath).exists()){
        throw Exception('POWERSHELL_NOT_FOUND: تعذر العثور على Windows PowerShell في المسار الافتراضي.');
      }
      final installer=await Process.start(powershellPath,[
        '-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',script.path,
        '-ProcessId',pid.toString(),'-Archive',archive.path,'-InstallDir',installDir,'-ExeName',exeName,
        '-WorkDir',temp.path,'-StatusPath',statusPath,'-Version',updateVersion??'','-Notes',updateNotes??'',
        '-ReadyPath',readyFile.path,'-LogPath',logFile.path
      ],workingDirectory:temp.path,mode:ProcessStartMode.normal);
      final stdoutBuffer=StringBuffer(),stderrBuffer=StringBuffer();
      installer.stdout.transform(utf8.decoder).listen(stdoutBuffer.write);
      installer.stderr.transform(utf8.decoder).listen(stderrBuffer.write);
      int? installerExitCode;
      unawaited(installer.exitCode.then((value){installerExitCode=value;}));
      if(installer.pid<=0)throw Exception('INSTALLER_START_FAILED: تعذر تشغيل أداة تثبيت التحديث.');
      await logFile.writeAsString('[DART] PowerShell started with PID ${installer.pid}.\r\n',mode:FileMode.append,flush:true);
      var installerReady=false;
      for(var attempt=0;attempt<75;attempt++){
        if(await readyFile.exists()){installerReady=true;break;}
        if(installerExitCode!=null)break;
        await Future<void>.delayed(const Duration(milliseconds:200));
      }
      if(!installerReady){
        final logDetail=await logFile.exists()?await logFile.readAsString().catchError((_)=>''):'';
        final diagnostics=[
          if(logDetail.trim().isNotEmpty)logDetail.trim(),
          if(stdoutBuffer.toString().trim().isNotEmpty)'STDOUT: ${stdoutBuffer.toString().trim()}',
          if(stderrBuffer.toString().trim().isNotEmpty)'STDERR: ${stderrBuffer.toString().trim()}',
          if(installerExitCode!=null)'PowerShell exit code: $installerExitCode',
          if(installerExitCode==null)'لم تظهر إشارة الجاهزية خلال 15 ثانية.'
        ].join('\n');
        throw Exception('INSTALLER_NOT_READY: تعذر تأكيد بدء أداة التثبيت. $diagnostics');
      }
      await logFile.writeAsString('[DART] Installer ready handshake received.\r\n',mode:FileMode.append,flush:true);
      exit(0);
    }catch(e){
      final message=e.toString().replaceFirst('Exception: ','');
      final code=message.startsWith('DOWNLOAD_HTTP_')||message.startsWith('DOWNLOAD_TOO_SMALL')||message.startsWith('DOWNLOAD_INVALID_ZIP')?'DOWNLOAD_FAILED':'UPDATE_PREPARATION_FAILED';
      if(mounted&&Navigator.of(context,rootNavigator:true).canPop())Navigator.of(context,rootNavigator:true).pop();
      await progressDialog;
      final logFile=File('${temp.path}\\installer.log');
      final logDetail=await logFile.exists()?await logFile.readAsString().catchError((_)=>''):'';
      await temp.delete(recursive:true).catchError((_)=>temp);
      await _showUpdateFailure(code,logDetail.isEmpty?message:'$message\n\n$logDetail');
    }
  }
  void _showDynamicIslandNotification(Map<String,dynamic> item){
    if(!mounted)return;_playNotification();_notificationOverlay?.remove();
    final accent=themePresets[selectedThemeIndex.value].accent,title=item['title']?.toString()??_tx('إشعار جديد','New notification');
    final subtitle=[item['store_name']?.toString()??'',item['detail']?.toString()??''].where((x)=>x.trim().isNotEmpty).join(' · ');
    late OverlayEntry entry;
    entry=OverlayEntry(builder:(overlayContext)=>Positioned(top:MediaQuery.paddingOf(overlayContext).top+8,left:0,right:0,child:Material(color:Colors.transparent,child:Center(child:_DynamicIslandToast(title:title,detail:subtitle.isEmpty?_tx('لديك نشاط جديد','You have a new update'):subtitle,icon:_notificationIcon(item['type']?.toString()??''),accent:accent,onDismiss:(){if(identical(_notificationOverlay,entry)){entry.remove();_notificationOverlay=null;}})))));
    _notificationOverlay=entry;Overlay.of(context,rootOverlay:true).insert(entry);
  }
  Future<void> _pollNotifications() async {
    try{
      final n=await Api.request('/api/admin/notifications',cookie:widget.cookie),chatResult=await Api.request('/api/admin/chat',cookie:widget.cookie);
      if(mounted)setState(()=>chats=(chatResult['chats'] as List?)??[]);
      final fresh=(n['notifications'] as List?)??[];
      if(!notificationsPrimed){seenNotificationIds.addAll(fresh.map((x)=>x['id'].toString()));notificationsPrimed=true;}
      else{final unseen=fresh.where((x)=>!seenNotificationIds.contains(x['id'].toString())).toList();seenNotificationIds.addAll(unseen.map((x)=>x['id'].toString()));if(unseen.isNotEmpty&&mounted){setState(()=>notifications=fresh);_showDynamicIslandNotification(Map<String,dynamic>.from(unseen.first as Map));}}
    }catch(_){}
  }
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
      final controls=await Api.request('/api/admin/settings',cookie:widget.cookie);
      final cp=await Api.request('/api/admin/call-permissions',cookie:widget.cookie);
      final ba=await Api.request('/api/admin/ban-appeals',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final ar=await Api.request('/api/admin/archived-accounts',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final tr=await Api.request('/api/admin/support-trash',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final insightData=await Api.request('/api/admin/insights',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final automationData=await Api.request('/api/admin/automation-rules',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final controlSettings=Map<String,dynamic>.from(controls['settings']??{});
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
      callPermissions=(cp['customers'] as List?)??[];
      banAppeals=(ba['appeals'] as List?)??[];
      archivedAccounts=(ar['archives'] as List?)??[];
      supportTrashTickets=(tr['tickets'] as List?)??[];
      supportTrashMessages=(tr['messages'] as List?)??[];
      automationSummary=Map<String,dynamic>.from(insightData['summary']??{});
      healthCustomers=(insightData['customers'] as List?)??[];
      slaTickets=(insightData['sla_tickets'] as List?)??[];
      automationRules=(automationData['rules'] as List?)??[];
      automationEvents=(automationData['events'] as List?)??[];
      chatAvailable=controlSettings['chat_availability']!='unavailable';
      voiceCallsEnabled=controlSettings['voice_calls_enabled']=='1'||controlSettings['voice_calls_enabled']==1||controlSettings['voice_calls_enabled']==true;
      videoCallsEnabled=controlSettings['video_calls_enabled']=='1'||controlSettings['video_calls_enabled']==1||controlSettings['video_calls_enabled']==true;
      if(!notificationsPrimed){seenNotificationIds.addAll(notifications.map((x)=>x['id'].toString()));notificationsPrimed=true;}
    }catch(e){error=e.toString().replaceFirst('Exception: ','');}
    if(mounted)setState(()=>busy=false);
  }
  Widget _pageTransition(Widget child,Animation<double> animation){
    final curved=CurvedAnimation(parent:animation,curve:Curves.easeOutCubic,reverseCurve:Curves.easeInCubic);
    return FadeTransition(opacity:curved,child:SlideTransition(
      position:Tween<Offset>(begin:const Offset(0,.035),end:Offset.zero).animate(curved),
      child:ScaleTransition(scale:Tween<double>(begin:.985,end:1).animate(curved),child:child),
    ));
  }
  @override Widget build(BuildContext context){
    final pages=[_overview(),_finance(),_chatInbox(),_requests(),_notifications(),_settings(),_automationHub()];
    return Directionality(textDirection:english?TextDirection.ltr:TextDirection.rtl,child:Scaffold(
      appBar:AppBar(title:Row(mainAxisSize:MainAxisSize.min,children:[Container(
  width:38,
  height:38,
  decoration:BoxDecoration(
    shape:BoxShape.circle,
    color:themePresets[selectedThemeIndex.value].surface,
    border:Border.all(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.65)),
  ),
  child:Stack(
    fit:StackFit.expand,
    children:[
      ClipOval(
        child:SvgPicture.asset('assets/baynzo-mark.svg',fit:BoxFit.contain),
      ),
      Positioned(
        right:0,
        bottom:0,
        child:Container(
          width:14,
          height:14,
          decoration:BoxDecoration(
            color:themePresets[selectedThemeIndex.value].surface,
            shape:BoxShape.circle,
            border:Border.all(color:themePresets[selectedThemeIndex.value].accent),
          ),
          child:Icon(
            emblemIcons[selectedEmblemIndex.value.clamp(0,emblemIcons.length-1).toInt()],
            size:9,
            color:themePresets[selectedThemeIndex.value].accent,
          ),
        ),
      ),
    ],
  ),
),const SizedBox(width:9),const Flexible(child:Text('BAYNZO ADMIN',overflow:TextOverflow.ellipsis,style:TextStyle(fontWeight:FontWeight.w900,letterSpacing:1.1)))]),actions:[IconButton(tooltip:_tx('محادثات العملاء','Customer chats'),onPressed:(){_playMenuClick();setState(()=>tab=2);},icon:Badge(isLabelVisible:chats.isNotEmpty,label:Text('${chats.length}'),child:const Icon(Icons.forum_outlined))),IconButton(tooltip:_tx('تغيير اللغة','Change language'),onPressed:_toggleLanguage,icon:Text(english?'ع':'EN',style:const TextStyle(fontWeight:FontWeight.w900))),if(updateAvailable)IconButton(tooltip:_tx('تحديث التطبيق متاح','App update available'),onPressed:openAppUpdate,icon:const Icon(Icons.system_update_alt,color:Colors.lightGreenAccent)),IconButton(tooltip:_tx('فحص تحديث التطبيق','Check for app updates'),onPressed:()=>checkForAppUpdate(),icon:const Icon(Icons.update)),IconButton(tooltip:_tx('الإعدادات','Settings'),onPressed:(){_playMenuClick();setState(()=>tab=5);},icon:const Icon(Icons.settings_outlined)),IconButton(tooltip:_tx('تحديث البيانات','Refresh data'),onPressed:load,icon:const Icon(Icons.refresh))]),
      body:SafeArea(child:LayoutBuilder(builder:(context,constraints){
        if(busy)return const Center(child:CircularProgressIndicator());
        if(error!=null)return Center(child:Padding(padding:const EdgeInsets.all(20),child:Text(error!,textAlign:TextAlign.center)));
        final content=AnimatedSwitcher(
          duration:const Duration(milliseconds:420),reverseDuration:const Duration(milliseconds:280),
          switchInCurve:Curves.easeOutCubic,switchOutCurve:Curves.easeInCubic,
          transitionBuilder:_pageTransition,
          child:Stack(key:ValueKey<int>(tab),children:[
            const Positioned.fill(child:_LightningBackdrop()),
            Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:1180),child:pages[tab])),
          ]),
        );
        if(constraints.maxWidth<900)return content;
        return Row(children:[
          NavigationRail(
            backgroundColor:themePresets[selectedThemeIndex.value].surface,
            selectedIndex:tab,
            onDestinationSelected:(v){_playMenuClick();setState(()=>tab=v);},
            labelType:NavigationRailLabelType.all,
            destinations:[
              NavigationRailDestination(icon:Icon(Icons.dashboard_outlined),label:Text(_tx('الرئيسية','Home'))),
              NavigationRailDestination(icon:Icon(Icons.insights_outlined),label:Text(_tx('التحليل','Analytics'))),
              NavigationRailDestination(icon:Icon(Icons.forum_outlined),label:Text(_tx('الشات','Chats'))),
              NavigationRailDestination(icon:Icon(Icons.receipt_long_outlined),label:Text(_tx('الطلبات','Requests'))),
              NavigationRailDestination(icon:Icon(Icons.notifications_outlined),label:Text(_tx('الإشعارات','Alerts'))),
              NavigationRailDestination(icon:Icon(Icons.settings_outlined),label:Text(_tx('الإعدادات','Settings'))),
              NavigationRailDestination(icon:Icon(Icons.auto_awesome_outlined),label:Text(_tx('الذكاء والأتمتة','Automation'))),
            ],
          ),
          const VerticalDivider(width:1),
          Expanded(child:content),
        ]);
      })),
      bottomNavigationBar:MediaQuery.of(context).size.width<900?NavigationBar(selectedIndex:tab,onDestinationSelected:(v){_playMenuClick();setState(()=>tab=v);},destinations:[
        NavigationDestination(icon:Icon(Icons.dashboard_outlined),label:_tx('الرئيسية','Home')),
        NavigationDestination(icon:Icon(Icons.insights_outlined),label:_tx('التحليل','Analytics')),
        NavigationDestination(icon:Icon(Icons.forum_outlined),label:_tx('الشات','Chats')),
        NavigationDestination(icon:Icon(Icons.receipt_long_outlined),label:_tx('الطلبات','Requests')),
        NavigationDestination(icon:Icon(Icons.notifications_outlined),label:_tx('الإشعارات','Alerts')),
        NavigationDestination(icon:Icon(Icons.settings_outlined),label:_tx('الإعدادات','Settings')),
        NavigationDestination(icon:Icon(Icons.auto_awesome_outlined),label:_tx('الذكاء','Automation')),
      ]):null,
    ));
  }

  String _money(dynamic value)=>(english?'EGP ':'ج.م ')+(double.tryParse(value?.toString()??'0')??0).toStringAsFixed(0);
  String _trend(dynamic value){final n=double.tryParse(value?.toString()??'');if(n==null)return _ui('لا توجد مقارنة');return (n>=0?'↑ ':'↓ ')+n.abs().toStringAsFixed(1)+'%';}
  Future<void> _saveAutomationRule(String key,bool enabled) async {
    final rules=automationRules.map((x)=>Map<String,dynamic>.from(x as Map)).map((x)=>x['key']==key?{...x,'enabled':enabled}:x).toList();
    try{
      await Api.request('/api/admin/automation-rules',method:'PATCH',body:{'rules':rules.map((x)=>{'key':x['key'],'enabled':x['enabled']==true}).toList()},cookie:widget.cookie);
      if(mounted)setState(()=>automationRules=rules);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم تحديث قاعدة التشغيل التلقائي','Automation rule updated'))));
      await load();
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Widget _automationHub(){
    final accent=themePresets[selectedThemeIndex.value].accent;
    Widget metric(String label,dynamic value,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>760?235:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:accent),const SizedBox(height:7),Text(label,style:const TextStyle(color:Colors.white60,fontSize:12)),Text(value?.toString()??'0',style:const TextStyle(fontSize:23,fontWeight:FontWeight.w900))]))));
    String riskLabel(dynamic v)=>v=='high'?_tx('مرتفع','High'):v=='medium'?_tx('متوسط','Medium'):_tx('منخفض','Low');
    return RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
      Row(children:[Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(_tx('الذكاء والأتمتة','Automation & intelligence'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.w900)),Text(_tx('متابعة صحة العملاء وتشغيل قواعد النظام تلقائيًا.','Customer health monitoring and automatic system rules.'),style:const TextStyle(color:Colors.white60,fontSize:12))])),IconButton(onPressed:load,icon:const Icon(Icons.refresh))]),
      const SizedBox(height:14),
      Wrap(spacing:10,runSpacing:10,children:[
        metric(_tx('العملاء النشطون','Active customers'),automationSummary['active'],Icons.verified_user_outlined),
        metric(_tx('عملاء عاليي المخاطر','High-risk customers'),automationSummary['high_risk'],Icons.warning_amber_rounded),
        metric(_tx('اشتراكات تنتهي خلال 30 يوم','Expiring in 30 days'),automationSummary['expiring_30d'],Icons.event_busy_outlined),
        metric(_tx('الإيراد الشهري المتكرر التقديري','Estimated monthly recurring revenue'),_money(automationSummary['estimated_mrr']),Icons.trending_up),
        metric(_tx('تجاوزات وقت استجابة الدعم','Support SLA breaches'),automationSummary['sla_breached'],Icons.timer_off_outlined),
        metric(_tx('إيرادات الطلبات آخر 30 يوم','Order revenue · 30 days'),_money(automationSummary['orders_revenue_30d']),Icons.payments_outlined),
      ]),
      const SizedBox(height:16),
      Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Text(_tx('قواعد التشغيل التلقائي','Automation rules'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)),
        Text(_tx('النظام ينفذ الإشعارات عند وقوع الحدث، من غير متابعة يدوية منك.','The system runs notifications when their events occur, without manual follow-up.'),style:const TextStyle(color:Colors.white60,fontSize:11)),
        const SizedBox(height:8),
        ...automationRules.map((rule)=>SwitchListTile(contentPadding:EdgeInsets.zero,value:rule['enabled']==true,title:Text(rule['label']?.toString()??rule['key']?.toString()??''),onChanged:(v)=>_saveAutomationRule(rule['key'].toString(),v))),
      ]))),
      const SizedBox(height:16),
      Text(_tx('صحة العملاء ومخاطر فقدهم','Customer health & churn risk'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)),
      if(healthCustomers.isEmpty)Text(_tx('لا توجد بيانات كافية حتى الآن.','No customer data yet.'),style:const TextStyle(color:Colors.white60)),
      ...healthCustomers.take(100).map((customer){
        final score=double.tryParse(customer['health_score']?.toString()??'0')??0;
        final risk=customer['churn_risk']?.toString()??'low';
        return Card(child:ListTile(
          leading:CircleAvatar(backgroundColor:(risk=='high'?Colors.redAccent:risk=='medium'?Colors.orangeAccent:Colors.greenAccent).withValues(alpha:.15),child:Text(score.toInt().toString(),style:TextStyle(color:risk=='high'?Colors.redAccent:risk=='medium'?Colors.orangeAccent:Colors.greenAccent,fontWeight:FontWeight.w900))),
          title:Text(customer['store_name']?.toString()??''),
          subtitle:Text('${customer['owner_email']??''} · ${_tx('مخاطر','Risk')}: ${riskLabel(risk)} · ${_tx('آخر طلب','Last order')}: ${customer['last_order_at']??'—'}',maxLines:2,overflow:TextOverflow.ellipsis),
          trailing:Text('${customer['days_to_expiry']??'—'} ${_tx('يوم','days')}',style:const TextStyle(fontSize:11)),
        ));
      }),
      const SizedBox(height:16),
      Text(_tx('متابعة وقت استجابة الدعم','Support response SLA'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)),
      Text(_tx('الهدف: عاجل 30 دقيقة، مرتفع ساعتان، عادي 8 ساعات.','Targets: urgent 30m, high 2h, normal 8h.'),style:const TextStyle(color:Colors.white60,fontSize:11)),
      if(slaTickets.isEmpty)Text(_tx('لا توجد تذاكر مفتوحة.','No open tickets.'),style:const TextStyle(color:Colors.white60)),
      ...slaTickets.take(50).map((ticket)=>Card(child:ListTile(
        leading:Icon(ticket['sla_breached']==true?Icons.warning_amber_rounded:Icons.support_agent,color:ticket['sla_breached']==true?Colors.redAccent:accent),
        title:Text(ticket['subject']?.toString()??''),
        subtitle:Text('${ticket['store_name']??''} · ${ticket['response_minutes']??0}/${ticket['sla_minutes']??0} ${_tx('دقيقة','min')}'),
        trailing:Text(ticket['sla_breached']==true?_tx('متأخر','Overdue'):_tx('ضمن الوقت','On time'),style:TextStyle(color:ticket['sla_breached']==true?Colors.redAccent:Colors.greenAccent,fontSize:10)),
      ))),
      const SizedBox(height:16),
      Text(_tx('سجل التشغيل الآلي','Automation event log'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)),
      if(automationEvents.isEmpty)Text(_tx('سيظهر سجل الإشعارات الآلية هنا بعد تنفيذها.','Automated notification events will appear here.'),style:const TextStyle(color:Colors.white60)),
      ...automationEvents.take(30).map((event)=>ListTile(dense:true,leading:Icon(Icons.bolt,color:accent),title:Text(event['rule_key']?.toString()??''),subtitle:Text('${event['entity_type']??''} · ${event['entity_id']??''} · ${event['created_at']??''}',maxLines:2,overflow:TextOverflow.ellipsis))),
    ]));
  }
  Widget _finance()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('التحليل المالي','Financial analytics'),style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),
    Text(_tx('الإيرادات المحصلة فعليًا والمصروفات المسجلة وصافي الربح مقارنة بالشهر السابق.','Collected revenue, recorded expenses, and net profit compared with the previous month.'),style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Wrap(spacing:10,runSpacing:10,children:[
      _financeStat(_tx('الإيرادات','Revenue'),financeSummary['revenue'],_trend(financeSummary['revenue_change_pct']),Icons.south_west),
      _financeStat(_tx('المصروفات','Expenses'),financeSummary['expenses'],_trend(financeSummary['expense_change_pct']),Icons.north_east),
      _financeStat(_tx('صافي الربح','Net profit'),financeSummary['profit'],_trend(financeSummary['profit_change_pct']),Icons.account_balance_wallet_outlined),
      _marginStat(),
    ]),
    const SizedBox(height:18),
    Row(mainAxisAlignment:MainAxisAlignment.spaceBetween,children:[Text(_tx('السجل الشهري','Monthly ledger'),style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),FilledButton.tonalIcon(onPressed:_addExpense,icon:const Icon(Icons.add),label:Text(_tx('مصروف','Expense')))]),
    ...financeMonthly.map((m){final rev=double.tryParse(m['revenue'].toString())??0,exp=double.tryParse(m['expenses'].toString())??0,profit=rev-exp,maxv=[rev,exp,profit.abs(),1.0].reduce((a,b)=>a>b?a:b);return Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(m['month']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.bold)),
      Text(_tx('إيرادات: ','Revenue: ')+_money(rev)),LinearProgressIndicator(value:(rev/maxv).clamp(0,1),minHeight:7),
      Text(_tx('مصروفات: ','Expenses: ')+_money(exp)),LinearProgressIndicator(value:(exp/maxv).clamp(0,1),minHeight:7),
      Text(_tx('صافي الربح: ','Net profit: ')+_money(profit),style:TextStyle(fontWeight:FontWeight.bold,color:profit>=0?Colors.greenAccent:Colors.redAccent)),
    ])));}),
    const SizedBox(height:12),Text(_tx('آخر الحركات','Recent transactions'),style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...financeEntries.take(35).map((e)=>ListTile(dense:true,leading:Icon(e['source_type']=='expense'?Icons.remove_circle_outline:Icons.add_circle_outline,color:e['source_type']=='expense'?Colors.redAccent:Colors.greenAccent),title:Text(e['description']?.toString()??_ui('حركة مالية')),subtitle:Text((e['created_at']??'').toString()+' · '+_ui((e['category']??e['source_type']??'').toString())),trailing:Text((e['source_type']=='expense'?'-':'+')+_money(e['amount_egp'])))),
  ]));
  Widget _financeStat(String title,dynamic value,String note,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:themePresets[selectedThemeIndex.value].accent),Text(title,style:const TextStyle(color:Colors.white60)),Text(_money(value),style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(note,style:const TextStyle(fontSize:11,color:Colors.white60))]))));
  Widget _marginStat(){
    final value=double.tryParse(financeSummary['profit_margin_pct']?.toString()??'');
    final shown=value==null?'—':value.toStringAsFixed(1)+'%';
    return SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[const Icon(Icons.percent,color:Color(0xFFD6AE6D)),Text(_tx('هامش الربح','Profit margin'),style:TextStyle(color:Colors.white60)),Text(shown,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(_tx('من إجمالي الإيرادات','of total revenue'),style:TextStyle(fontSize:11,color:Colors.white60))]))));
  }
  Future<void> _addExpense() async {
    final amount=TextEditingController(),description=TextEditingController();String category='تشغيل';
    final ok=await showDialog<bool>(context:context,builder:(c)=>StatefulBuilder(builder:(c,setDialog)=>AlertDialog(title:Text(_tx('تسجيل مصروف','Record expense')),content:Column(mainAxisSize:MainAxisSize.min,children:[
      TextField(controller:amount,keyboardType:const TextInputType.numberWithOptions(decimal:true),decoration:InputDecoration(labelText:_tx('القيمة بالجنيه','Amount in EGP'))),
      DropdownButtonFormField<String>(initialValue:category,items:const ['استضافة وخدمات','تسويق وإعلانات','عمولات ورسوم','تشغيل','أخرى'].map((x)=>DropdownMenuItem(value:x,child:Text(_ui(x)))).toList(),onChanged:(v)=>setDialog(()=>category=v??'تشغيل')),
      TextField(controller:description,decoration:InputDecoration(labelText:_tx('وصف المصروف','Expense description'))),
    ]),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:Text(_ui('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,true),child:Text(_ui('حفظ')))])));
    if(ok!=true)return;
    try{await Api.request('/api/admin/finance',method:'POST',body:{'amount_egp':double.tryParse(amount.text),'category':category,'description':description.text},cookie:widget.cookie);await load();}
    catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _setChatControl(String key,Object value) async {
    try{
      final payload=<String,dynamic>{key:value};
      if(key=='video_calls_enabled'&&value==true)payload['voice_calls_enabled']=true;
      if(key=='voice_calls_enabled'&&value==false)payload['video_calls_enabled']=false;
      await Api.request('/api/admin/settings',method:'PATCH',body:payload,cookie:widget.cookie);
      if(key=='chat_availability')chatAvailable=value=='available';
      if(key=='voice_calls_enabled'){voiceCallsEnabled=value==true;if(value==false)videoCallsEnabled=false;}
      if(key=='video_calls_enabled'){videoCallsEnabled=value==true;if(value==true)voiceCallsEnabled=true;}
      if(mounted)setState((){});
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم تحديث إتاحة التواصل للعملاء'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _setCustomerCallPermission(dynamic customer,String key,bool value) async {
    final storeId=customer['store_id'].toString();
    var voice=customer['voice_enabled']==1||customer['voice_enabled']==true;
    var video=customer['video_enabled']==1||customer['video_enabled']==true;
    if(key=='voice_enabled'){voice=value;if(!voice)video=false;}
    if(key=='video_enabled'){video=value;if(video)voice=true;}
    try{
      final result=await Api.request('/api/admin/call-permissions',method:'PATCH',body:{'store_id':storeId,'voice_enabled':voice,'video_enabled':video},cookie:widget.cookie);
      final index=callPermissions.indexWhere((x)=>x['store_id'].toString()==storeId);
      if(index>=0)callPermissions[index]={...Map<String,dynamic>.from(callPermissions[index]),'voice_enabled':result['voice_enabled']==true?1:0,'video_enabled':result['video_enabled']==true?1:0};
      if(mounted)setState((){});
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم تحديث صلاحيات مكالمات العميل','Customer call permissions updated'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Widget _chatInbox()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    SizedBox(width:double.infinity,child:FilledButton.icon(style:FilledButton.styleFrom(padding:const EdgeInsets.symmetric(vertical:16)),onPressed:()=>_setChatControl('chat_availability',chatAvailable?'unavailable':'available'),icon:Icon(chatAvailable?Icons.wifi_tethering:Icons.do_not_disturb_on),label:Text(chatAvailable?_ui('متاح للعملاء · إيقاف الشات بالكامل'): _ui('غير متاح حاليًا · إعادة فتح الشات')))),
    const SizedBox(height:8),
    Wrap(spacing:8,runSpacing:8,children:[
      OutlinedButton.icon(onPressed:()=>_setChatControl('voice_calls_enabled',!voiceCallsEnabled),icon:Icon(voiceCallsEnabled?Icons.call:Icons.call_end),label:Text(_ui(voiceCallsEnabled?'الصوت متاح':'الصوت مغلق'))),
      OutlinedButton.icon(onPressed:()=>_setChatControl('video_calls_enabled',!videoCallsEnabled),icon:Icon(videoCallsEnabled?Icons.videocam:Icons.videocam_off),label:Text(_ui(videoCallsEnabled?'الفيديو متاح':'الفيديو مغلق'))),
    ]),
    const SizedBox(height:18),
    Text(_tx('اعتراضات حظر الحسابات','Account ban appeals'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(banAppeals.where((a)=>a['status']=='pending').isEmpty)Text(_tx('لا توجد اعتراضات معلقة.','No pending appeals.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    ...banAppeals.where((a)=>a['status']=='pending').take(30).map((a)=>Card(child:Padding(padding:const EdgeInsets.all(12),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(a['owner_name']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.w800)),
      Text(a['owner_email']?.toString()??'',style:const TextStyle(color:Colors.white60,fontSize:11)),
      const SizedBox(height:6),
      Text(a['message']?.toString()??''),
      Text('${_tx('سبب الحظر','Ban reason')}: ${a['ban_reason']??_tx('غير مسجل','Not recorded')}',style:const TextStyle(color:Colors.white60,fontSize:11)),
      const SizedBox(height:8),
      Wrap(spacing:8,children:[
        FilledButton(onPressed:()=>_reviewBanAppeal(a,'approved'),child:Text(_tx('قبول وفك الحظر','Approve & unban'))),
        OutlinedButton(onPressed:()=>_reviewBanAppeal(a,'rejected'),child:Text(_tx('رفض الاعتراض','Reject appeal'))),
      ]),
    ])))),
    const SizedBox(height:18),
    Text(_tx('أرشيف الحسابات المحذوفة','Archived customer accounts'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(archivedAccounts.isEmpty)Text(_tx('لا توجد حسابات مؤرشفة.','No archived accounts.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    ...archivedAccounts.take(30).map((a)=>Card(child:ListTile(
      leading:const Icon(Icons.archive_outlined),
      title:Text(a['owner_name']?.toString()??''),
      subtitle:Text('${a['owner_email']??''} · ${a['deleted_at']??''}',maxLines:2,overflow:TextOverflow.ellipsis),
      trailing:const Icon(Icons.chevron_right),
      onTap:()=>_openArchivedAccount(a),
    ))),
    const SizedBox(height:18),
    Text(_tx('سلة محذوفات المحادثات والرسائل','Conversation and message recycle bin'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(supportTrashTickets.isEmpty&&supportTrashMessages.isEmpty)Text(_tx('سلة المحذوفات فارغة.','Recycle bin is empty.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    ...supportTrashTickets.take(40).map((x)=>Card(child:ListTile(
      leading:const Icon(Icons.delete_outline,color:Colors.orangeAccent),
      title:Text(x['subject']?.toString()??_tx('محادثة محذوفة','Deleted conversation')),
      subtitle:Text('${x['owner_email']??''} · ${x['deleted_at']??''}',maxLines:2,overflow:TextOverflow.ellipsis),
      trailing:TextButton(onPressed:()=>_restoreSupportTrash(x,message:false),child:Text(_tx('استعادة','Restore'))),
    ))),
    ...supportTrashMessages.take(40).map((x)=>Card(child:ListTile(
      leading:const Icon(Icons.message_outlined,color:Colors.orangeAccent),
      title:Text(x['subject']?.toString()??_tx('رسالة محذوفة','Deleted message')),
      subtitle:Text('${x['message']??''} · ${x['owner_email']??''}',maxLines:2,overflow:TextOverflow.ellipsis),
      trailing:TextButton(onPressed:()=>_restoreSupportTrash(x,message:true),child:Text(_tx('استعادة','Restore'))),
    ))),
    const SizedBox(height:18),
    Text(_tx('صلاحيات المكالمات لكل عميل','Call permissions per customer'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    Text(_tx('تقدر تسمح أو تمنع المكالمات الصوتية والفيديو لكل متجر بشكل مستقل.','Allow or deny audio and video calls for each customer separately.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    if(callPermissions.isEmpty)Text(_tx('لا توجد حسابات عملاء.','No customer accounts yet.')),
    ...callPermissions.map((customer)=>Card(child:Padding(padding:const EdgeInsets.symmetric(horizontal:12,vertical:6),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(customer['store_name']?.toString()??_ui('عميل'),style:const TextStyle(fontWeight:FontWeight.w800)),
      Text(customer['owner_email']?.toString()??'',style:const TextStyle(color:Colors.white60,fontSize:11)),
      SwitchListTile(dense:true,contentPadding:EdgeInsets.zero,title:Text(_tx('مكالمة صوتية','Audio call')),value:customer['voice_enabled']==1||customer['voice_enabled']==true,onChanged:voiceCallsEnabled?(v)=>_setCustomerCallPermission(customer,'voice_enabled',v):null),
      SwitchListTile(dense:true,contentPadding:EdgeInsets.zero,title:Text(_tx('مكالمة فيديو','Video call')),value:customer['video_enabled']==1||customer['video_enabled']==true,onChanged:videoCallsEnabled?(v)=>_setCustomerCallPermission(customer,'video_enabled',v):null),
    ])))),
    const SizedBox(height:14),
    Row(children:[
      Expanded(child:Text(_tx('محادثات العملاء','Customer conversations'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold))),
      FilledButton.icon(onPressed:_startCustomerConversation,icon:const Icon(Icons.add_comment_outlined),label:Text(_tx('ابدأ محادثة','Start chat'))),
    ]),
    const SizedBox(height:8),
    Text(_tx('تقدر ترد على رسائل العملاء أو تبدأ محادثة جديدة من طرف الإدارة.','Reply to customer messages or start a new conversation as admin.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Text(_tx('رسائل زوار الموقع','Website visitor chats'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(chats.isEmpty)Text(_tx('لا توجد محادثات زوار حتى الآن.','No visitor chats yet.')),
    ...chats.map((c)=>Card(child:ListTile(leading:Icon(c['needs_human']==1?Icons.priority_high:Icons.chat_bubble_outline,color:c['needs_human']==1?Colors.orangeAccent:themePresets[selectedThemeIndex.value].accent),title:Text(c['guest_name']?.toString()??_ui('زائر')),subtitle:Text((c['guest_email']??_ui('بدون بريد')).toString()+' · '+(c['last_message']??'').toString(),maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(_statusLabel(c['status'])),onTap:()=>_openChat(c)))),
    const SizedBox(height:18),
    Text(_tx('محادثات بدأتها الإدارة','Admin-initiated conversations'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    const SizedBox(height:8),TextField(decoration:InputDecoration(prefixIcon:const Icon(Icons.search),hintText:_tx('ابحث في محادثات العملاء','Search customer conversations')),onChanged:(v)=>setState(()=>supportSearch=v.trim().toLowerCase())),
    if(supportTickets.isEmpty)Text(_tx('لم تبدأ أي محادثات مع العملاء بعد.','No admin-initiated conversations yet.')),
    ...supportTickets.where((t)=>supportSearch.isEmpty||('${t['subject']??''} ${t['store_name']??''} ${t['owner_email']??''} ${t['last_message']??''}').toLowerCase().contains(supportSearch)).map((t)=>Card(child:ListTile(leading:CircleAvatar(backgroundColor:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent.withValues(alpha:.14),child:Icon(t['is_pinned']==1?Icons.push_pin:t['is_muted']==1?Icons.notifications_off_outlined:Icons.person_outline,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent)),title:Text(t['store_name']?.toString()??_ui('عميل'),style:const TextStyle(fontWeight:FontWeight.w900)),subtitle:Text('${t['subject']??_ui('محادثة')} · ${t['owner_email']??''}\n${t['last_message']??''}',maxLines:2,overflow:TextOverflow.ellipsis),trailing:Row(mainAxisSize:MainAxisSize.min,children:[Column(mainAxisAlignment:MainAxisAlignment.center,children:[Text(_statusLabel(t['status'])),Text('${t['message_count']??0} ${_tx('رسالة','messages')}',style:const TextStyle(fontSize:9,color:Colors.white54))]),PopupMenuButton<String>(tooltip:_tx('إدارة المحادثة','Manage conversation'),onSelected:(v){if(v=='block'||v=='unblock')_toggleSupportConversationBlock(t,v=='unblock');if(v=='trash')_trashSupportConversation(t);},itemBuilder:(c)=>[PopupMenuItem(value:t['is_blocked']==1||t['is_blocked']==true?'unblock':'block',child:Text(t['is_blocked']==1||t['is_blocked']==true?_tx('إعادة فتح المحادثة','Unblock conversation'):_tx('إيقاف المحادثة فقط','Block conversation'))),PopupMenuItem(value:'trash',child:Text(_tx('نقل المحادثة لسلة المحذوفات','Move conversation to recycle bin')))])]),onTap:()=>_openSupportConversation(t)))),
  ]));
  Future<void> _startCustomerConversation() async {
    final activeStores=stores.where((s)=>s['status']?.toString()=='active').toList();
    if(activeStores.isEmpty){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('لا توجد متاجر نشطة لبدء محادثة معها.'))));return;}
    String selected=activeStores.first['store_id'].toString();
    final subject=TextEditingController(text:_ui('رسالة من إدارة المنصة'));
    final message=TextEditingController();
    bool sending=false;
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('ابدأ محادثة مع عميل','Start a customer conversation')),
      content:SizedBox(width:480,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        DropdownButtonFormField<String>(initialValue:selected,decoration:InputDecoration(labelText:_tx('اختار المتجر / العميل','Select store / customer')),items:activeStores.map((st)=>DropdownMenuItem<String>(value:st['store_id'].toString(),child:Text('${st['store_name']??'متجر'} · ${st['owner_email']??''}',overflow:TextOverflow.ellipsis))).toList(),onChanged:(v){if(v!=null)setDialog(()=>selected=v);}),
        const SizedBox(height:10),
        TextField(controller:subject,decoration:InputDecoration(labelText:_tx('عنوان المحادثة','Conversation subject'))),
        const SizedBox(height:10),
        TextField(controller:message,minLines:3,maxLines:5,decoration:InputDecoration(labelText:_tx('اكتب أول رسالة للعميل','Write your first message'))),
      ]))),
      actions:[
        TextButton(onPressed:sending?null:()=>Navigator.pop(dialog),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:sending?null:()async{
          if(message.text.trim().length<5||subject.text.trim().length<4){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.'))));return;}
          setDialog(()=>sending=true);
          try{
            await Api.request('/api/admin/support',method:'POST',body:{'store_id':selected,'subject':subject.text.trim(),'message':message.text.trim()},cookie:widget.cookie);
            if(dialog.mounted)Navigator.pop(dialog);
            await load();
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.'))));
          }catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },child:Text(sending?_tx('جاري الإرسال...','Sending...'):_tx('إرسال وبدء المحادثة','Send and start chat'))),
      ],
    )));
    subject.dispose();message.dispose();
  }
  Future<void> _openSupportConversation(dynamic ticket) async {
    final path='/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}';
    final callPath='$path/call';
    final input=TextEditingController();
    final scroll=ScrollController();
    Timer? timer;
    var messages=<dynamic>[],reactions=<dynamic>[];
    var preferences=<String,dynamic>{'is_pinned':0,'is_muted':0};
    var callState=<String,dynamic>{'history':<dynamic>[]};
    var sending=false,loading=true,initialScrollDone=false;
    Future<void> refresh() async {
      final results=await Future.wait([Api.request(path,cookie:widget.cookie),Api.request(callPath,cookie:widget.cookie)]);
      final fresh=results[0],calls=results[1];
      if(ticket is Map)ticket.addAll(Map<String,dynamic>.from(fresh['ticket']??{}));
      messages=(fresh['messages'] as List?)??[];
      reactions=(fresh['reactions'] as List?)??[];
      preferences=Map<String,dynamic>.from(fresh['preferences']??{});
      callState=calls;loading=false;
    }
    try{await refresh();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));input.dispose();scroll.dispose();return;}
    if(!mounted){input.dispose();scroll.dispose();return;}
    await showDialog<void>(
      context:context,barrierDismissible:false,
      builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog){
        if(!initialScrollDone){initialScrollDone=true;WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.jumpTo(scroll.position.maxScrollExtent);});}
        timer??=Timer.periodic(const Duration(seconds:3),(_)async{
          try{
            final nearBottom=!scroll.hasClients||scroll.position.maxScrollExtent-scroll.position.pixels<130;
            await refresh();
            if(dialog.mounted){setDialog((){});if(nearBottom)WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.animateTo(scroll.position.maxScrollExtent,duration:const Duration(milliseconds:220),curve:Curves.easeOut);});}
          }catch(_){}
        });
        final preset=themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()];
        final activeCall=callState['active_call'] as Map?;
        final history=(callState['history'] as List?)??[];
        Future<void> action(String name,{bool? enabled,String? messageId,String? emoji}) async {
          try{await Api.request(path,method:'PATCH',body:{'action':name,'enabled':enabled,'message_id':messageId,'emoji':emoji},cookie:widget.cookie);await refresh();if(dialog.mounted)setDialog((){});await load();}
          catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        }
        Future<void> resolveConversation() async {
          try{await Api.request(path,method:'PATCH',body:{'status':'resolved'},cookie:widget.cookie);ticket['status']='resolved';if(dialog.mounted)setDialog((){});await load();}
          catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        }
        Future<void> sendMessage() async {
          final text=input.text.trim();if(text.length<2||sending)return;
          setDialog(()=>sending=true);
          try{
            await Api.request(path,method:'PATCH',body:{'message':text},cookie:widget.cookie);
            input.clear();await refresh();
            if(dialog.mounted){setDialog(()=>sending=false);WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.animateTo(scroll.position.maxScrollExtent,duration:const Duration(milliseconds:260),curve:Curves.easeOut);});}
            await load();
          }catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        }
        Widget messageBubble(dynamic msg){
          final mine=msg['sender_type']=='admin';
          final related=reactions.where((r)=>r['message_id']==msg['id']).toList();
          final created=DateTime.tryParse(msg['created_at']?.toString()??'');
          final time=created==null?'':TimeOfDay.fromDateTime(created.toLocal()).format(dialog);
          final read=mine&&(msg['read_at']!=null&&msg['read_at'].toString().isNotEmpty);
          return Align(alignment:mine?Alignment.centerRight:Alignment.centerLeft,child:ConstrainedBox(
            constraints:BoxConstraints(maxWidth:MediaQuery.sizeOf(dialog).width*.72),
            child:Container(
              margin:EdgeInsets.only(left:mine?48:0,right:mine?0:48,top:5,bottom:5),
              padding:const EdgeInsets.fromLTRB(13,9,13,7),
              decoration:BoxDecoration(
                color:mine?Color.lerp(preset.surface,preset.accent,.19):preset.surface.withValues(alpha:.96),
                border:Border.all(color:mine?preset.accent.withValues(alpha:.55):Colors.white.withValues(alpha:.09)),
                borderRadius:BorderRadius.only(topLeft:const Radius.circular(17),topRight:const Radius.circular(17),bottomLeft:Radius.circular(mine?17:4),bottomRight:Radius.circular(mine?4:17)),
                boxShadow:mine?[BoxShadow(color:preset.accent.withValues(alpha:.07),blurRadius:15)]:null,
              ),
              child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
                Text(mine?_tx('أنت · الإدارة','You · Admin'):_tx('العميل','Customer'),style:TextStyle(color:mine?preset.accent:Colors.white70,fontSize:10,fontWeight:FontWeight.w800)),
                const SizedBox(height:4),SelectableText(msg['message']?.toString()??'',style:const TextStyle(fontSize:14,height:1.4,color:Colors.white)),
                const SizedBox(height:4),
                Row(mainAxisSize:MainAxisSize.min,mainAxisAlignment:MainAxisAlignment.end,children:[
                  if(time.isNotEmpty)Text(time,style:const TextStyle(fontSize:9,color:Colors.white54)),
                  if(mine)Padding(padding:const EdgeInsets.only(left:4),child:Icon(read?Icons.done_all:Icons.done,size:14,color:read?themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent:Colors.white54)),
                ]),
                if(related.isNotEmpty)Padding(padding:const EdgeInsets.only(top:4),child:Wrap(spacing:4,children:[for(final emoji in ['👍','❤️','😂','👏','🔥'])if(related.any((r)=>r['emoji']==emoji))Container(padding:const EdgeInsets.symmetric(horizontal:7,vertical:3),decoration:BoxDecoration(color:Colors.black.withValues(alpha:.18),borderRadius:BorderRadius.circular(20)),child:Text('$emoji ${related.where((r)=>r['emoji']==emoji).length}',style:const TextStyle(fontSize:11)))])),
                Align(alignment:Alignment.centerRight,child:PopupMenuButton<String>(
                  tooltip:_tx('تفاعل مع الرسالة','React to message'),padding:EdgeInsets.zero,constraints:const BoxConstraints(minWidth:42),
                  icon:const Icon(Icons.add_reaction_outlined,size:16,color:Colors.white54),
                  onSelected:(value){
                    if(value=='delete'||value=='restore'){action(value=='delete'?'delete_message':'restore_message',messageId:msg['id'].toString());}
                    else{action('react',messageId:msg['id'].toString(),emoji:value);}
                  },
                  itemBuilder:(_)=>[
                    for(final emoji in ['👍','❤️','😂','👏','🔥'])PopupMenuItem(value:emoji,child:Text(emoji)),
                    PopupMenuItem(value:msg['is_deleted']==1||msg['is_deleted']==true?'restore':'delete',child:Text(msg['is_deleted']==1||msg['is_deleted']==true?_tx('استعادة الرسالة','Restore message'):_tx('حذف الرسالة إلى السلة','Move message to trash'))),
                  ],
                )),
              ]),
            ),
          ));
        }
        return Dialog(insetPadding:EdgeInsets.zero,backgroundColor:preset.background,shape:const RoundedRectangleBorder(borderRadius:BorderRadius.zero),
          child:SizedBox(width:MediaQuery.sizeOf(dialog).width,height:MediaQuery.sizeOf(dialog).height,child:Column(children:[
            Container(padding:EdgeInsets.only(left:12,right:12,top:MediaQuery.paddingOf(dialog).top+8,bottom:12),decoration:BoxDecoration(color:preset.surface,border:Border(bottom:BorderSide(color:preset.accent.withValues(alpha:.25)))),child:Row(children:[
              IconButton(onPressed:()=>Navigator.pop(dialog),icon:const Icon(Icons.arrow_back)),
              Container(width:42,height:42,decoration:BoxDecoration(shape:BoxShape.circle,color:preset.accent.withValues(alpha:.15),border:Border.all(color:preset.accent.withValues(alpha:.5))),child:Icon(Icons.person_outline,color:preset.accent)),
              const SizedBox(width:10),
              Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
                Text(ticket['store_name']?.toString()??_tx('العميل','Customer'),maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(fontWeight:FontWeight.w900,fontSize:15)),
                Text(ticket['owner_email']?.toString()??ticket['subject']?.toString()??'',maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(color:Colors.white54,fontSize:10)),
                Text(_statusLabel(ticket['status']),style:TextStyle(color:preset.accent,fontSize:10,fontWeight:FontWeight.w700)),
              ])),
              PopupMenuButton<String>(
                tooltip:_tx('إعدادات المحادثة','Conversation options'),
                onSelected:(v){if(v=='pin')action('pin',enabled:preferences['is_pinned']!=1);if(v=='mute')action('mute',enabled:preferences['is_muted']!=1);if(v=='archive')action('archive',enabled:true);if(v=='resolve')resolveConversation();},
                itemBuilder:(_)=>[
                  PopupMenuItem(value:'pin',child:Text(preferences['is_pinned']==1?_tx('إلغاء التثبيت','Unpin'):_tx('تثبيت المحادثة','Pin chat'))),
                  PopupMenuItem(value:'mute',child:Text(preferences['is_muted']==1?_tx('إلغاء الكتم','Unmute'):_tx('كتم الإشعارات','Mute'))),
                  PopupMenuItem(value:'archive',child:Text(_tx('أرشفة المحادثة','Archive chat'))),
                  PopupMenuItem(value:'resolve',child:Text(_tx('إنهاء المحادثة','Resolve conversation'))),
                ],
              ),
              IconButton(tooltip:_tx('مكالمة صوتية','Audio call'),onPressed:()=>showDialog<void>(context:context,builder:(_)=>SupportCallDialog(ticketId:ticket['id'].toString(),cookie:widget.cookie,mediaType:'audio')),icon:const Icon(Icons.call_outlined)),
              IconButton(tooltip:_tx('مكالمة فيديو','Video call'),onPressed:()=>showDialog<void>(context:context,builder:(_)=>SupportCallDialog(ticketId:ticket['id'].toString(),cookie:widget.cookie,mediaType:'video')),icon:const Icon(Icons.videocam_outlined)),
            ])),
            Container(width:double.infinity,padding:const EdgeInsets.symmetric(horizontal:14,vertical:9),decoration:BoxDecoration(color:preset.surface.withValues(alpha:.7),border:Border(bottom:BorderSide(color:preset.accent.withValues(alpha:.12)))),child:Wrap(spacing:14,runSpacing:6,children:[Text('${_tx('الباقة','Plan')}: ${ticket['store_plan']??'—'}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('المنتجات','Products')}: ${ticket['products_count']??0}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('الطلبات','Orders')}: ${ticket['orders_count']??0}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('مبيعات 30 يوم','Sales · 30d')}: ${_money(ticket['revenue_30d'])}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('تذاكر مفتوحة','Open tickets')}: ${ticket['open_support_tickets_count']??0}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('آخر طلب','Last order')}: ${ticket['last_order_at']??'—'}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('الحساب','Account')}: ${ticket['store_status']??'—'}',style:const TextStyle(fontSize:10,color:Colors.white70))])),
            if(activeCall!=null&&activeCall['status']=='ringing'&&activeCall['caller_type']=='customer')
              Container(width:double.infinity,padding:const EdgeInsets.all(9),color:preset.accent.withValues(alpha:.12),child:FilledButton.icon(onPressed:()=>showDialog<void>(context:context,builder:(_)=>SupportCallDialog(ticketId:ticket['id'].toString(),cookie:widget.cookie,mediaType:activeCall['media_type']?.toString()??'audio',incomingCallId:activeCall['id']?.toString())),icon:const Icon(Icons.call_received),label:Text(_tx('مكالمة واردة · رد الآن','Incoming call · Answer now')))),
            if(history.isNotEmpty)SizedBox(height:42,child:ListView(scrollDirection:Axis.horizontal,padding:const EdgeInsets.symmetric(horizontal:12,vertical:4),children:[for(final call in history)Padding(padding:const EdgeInsets.only(right:6),child:Chip(avatar:Icon(call['media_type']=='video'?Icons.videocam:Icons.call,size:15),label:Text('${call['status']} · ${call['created_at']}',style:const TextStyle(fontSize:10))))])),
            Padding(padding:const EdgeInsets.fromLTRB(12,6,12,2),child:SingleChildScrollView(scrollDirection:Axis.horizontal,child:Row(children:[
              for(final quick in (english?['Thanks, we are checking this.','Your request is being reviewed.','Please send your order number.']:['شكرًا ليك، بنراجع طلبك.','طلبك قيد المراجعة وهنتابع معاك.','ابعتلنا رقم الطلب لو سمحت.']))Padding(padding:const EdgeInsetsDirectional.only(end:6),child:ActionChip(label:Text(quick,style:const TextStyle(fontSize:10)),onPressed:()=>setDialog((){input.text=quick;input.selection=TextSelection.collapsed(offset:input.text.length);}))),
            ]))),
            Expanded(child:Container(
              decoration:BoxDecoration(gradient:LinearGradient(begin:Alignment.topCenter,end:Alignment.bottomCenter,colors:[preset.background,preset.background,preset.surface.withValues(alpha:.32)])),
              child:loading?const Center(child:CircularProgressIndicator()):messages.isEmpty
                ?Center(child:Column(mainAxisSize:MainAxisSize.min,children:[Icon(Icons.waving_hand_outlined,size:42,color:preset.accent),const SizedBox(height:10),Text(_tx('ابدأ المحادثة برسالة جديدة','Start the conversation with a message'),style:const TextStyle(color:Colors.white60))]))
                :ListView.builder(controller:scroll,padding:const EdgeInsets.fromLTRB(14,14,14,18),itemCount:messages.length,itemBuilder:(_,index)=>messageBubble(messages[index])),
            )),
            Container(padding:EdgeInsets.fromLTRB(10,9,10,MediaQuery.paddingOf(dialog).bottom+9),decoration:BoxDecoration(color:preset.surface,border:Border(top:BorderSide(color:preset.accent.withValues(alpha:.22)))),child:Row(crossAxisAlignment:CrossAxisAlignment.end,children:[
              Expanded(child:Container(decoration:BoxDecoration(color:preset.background,borderRadius:BorderRadius.circular(24),border:Border.all(color:preset.accent.withValues(alpha:.24))),child:TextField(controller:input,minLines:1,maxLines:5,textCapitalization:TextCapitalization.sentences,onSubmitted:(_)=>sendMessage(),decoration:InputDecoration(hintText:_tx('اكتب رسالتك...','Type a message...'),border:InputBorder.none,contentPadding:const EdgeInsets.symmetric(horizontal:17,vertical:12),isDense:true)))),
              const SizedBox(width:8),Container(decoration:BoxDecoration(shape:BoxShape.circle,color:preset.accent),child:IconButton(onPressed:sending?null:sendMessage,color:preset.background,icon:sending?const SizedBox(width:19,height:19,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.send_rounded))),
            ])),
          ])),
        );
      }),
    );
    timer?.cancel();input.dispose();scroll.dispose();
  }
  Future<void> _openChat(dynamic chat) async {
    final data=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
    if(!mounted)return;
    var messages=(data['messages'] as List?)??[];
    final input=TextEditingController();final scroll=ScrollController();Timer? chatTimer;var sending=false;
    await showDialog<void>(context:context,barrierDismissible:false,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog){
      chatTimer??=Timer.periodic(const Duration(seconds:5),(_)async{
        try{final nearBottom=!scroll.hasClients||scroll.position.maxScrollExtent-scroll.position.pixels<130;final fresh=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);messages=(fresh['messages'] as List?)??[];if(dialog.mounted){setDialog((){});if(nearBottom)WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.animateTo(scroll.position.maxScrollExtent,duration:const Duration(milliseconds:220),curve:Curves.easeOut);});}}catch(_){}
      });
      final preset=themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()];
      Future<void> send()async{
        final message=input.text.trim();if(message.length<2||sending)return;setDialog(()=>sending=true);
        try{await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'message':message},cookie:widget.cookie);input.clear();final fresh=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);messages=(fresh['messages'] as List?)??[];if(dialog.mounted){setDialog(()=>sending=false);WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.animateTo(scroll.position.maxScrollExtent,duration:const Duration(milliseconds:250),curve:Curves.easeOut);});}await load();}
        catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
      }
      Widget bubble(dynamic message){
        final mine=message['sender_type']=='admin',assistant=message['sender_type']=='assistant';final created=DateTime.tryParse(message['created_at']?.toString()??'');final time=created==null?'':TimeOfDay.fromDateTime(created.toLocal()).format(dialog);
        return Align(alignment:mine?Alignment.centerRight:Alignment.centerLeft,child:ConstrainedBox(constraints:BoxConstraints(maxWidth:MediaQuery.sizeOf(dialog).width*.72),child:Container(
          margin:EdgeInsets.only(left:mine?48:0,right:mine?0:48,top:5,bottom:5),padding:const EdgeInsets.fromLTRB(13,9,13,7),
          decoration:BoxDecoration(color:mine?Color.lerp(preset.surface,preset.accent,.19):preset.surface,border:Border.all(color:mine?preset.accent.withValues(alpha:.5):Colors.white12),borderRadius:BorderRadius.only(topLeft:const Radius.circular(17),topRight:const Radius.circular(17),bottomLeft:Radius.circular(mine?17:4),bottomRight:Radius.circular(mine?4:17))),
          child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
            Text(mine?_tx('أنت · الإدارة','You · Admin'):assistant?_tx('مساعد KHOFASH','KHOFASH assistant'):_tx('الزائر','Visitor'),style:TextStyle(color:mine?preset.accent:assistant?preset.accent:Colors.white70,fontSize:10,fontWeight:FontWeight.w800)),
            const SizedBox(height:4),SelectableText(message['message']?.toString()??'',style:const TextStyle(fontSize:14,height:1.4)),
            if(time.isNotEmpty)Align(alignment:Alignment.centerRight,child:Padding(padding:const EdgeInsets.only(top:4),child:Text(time,style:const TextStyle(fontSize:9,color:Colors.white54)))),
          ]),
        )));
      }
      return Dialog(insetPadding:EdgeInsets.zero,backgroundColor:preset.background,shape:const RoundedRectangleBorder(borderRadius:BorderRadius.zero),child:SizedBox(width:MediaQuery.sizeOf(dialog).width,height:MediaQuery.sizeOf(dialog).height,child:Column(children:[
        Container(padding:EdgeInsets.only(left:12,right:12,top:MediaQuery.paddingOf(dialog).top+8,bottom:12),decoration:BoxDecoration(color:preset.surface,border:Border(bottom:BorderSide(color:preset.accent.withValues(alpha:.25)))),child:Row(children:[
          IconButton(onPressed:()=>Navigator.pop(dialog),icon:const Icon(Icons.arrow_back)),
          Container(width:42,height:42,decoration:BoxDecoration(shape:BoxShape.circle,color:preset.accent.withValues(alpha:.15),border:Border.all(color:preset.accent.withValues(alpha:.5))),child:Icon(Icons.person_outline,color:preset.accent)),
          const SizedBox(width:10),
          Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(chat['guest_name']?.toString()??_tx('زائر الموقع','Website visitor'),maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(fontWeight:FontWeight.w900,fontSize:15)),Text(chat['guest_email']?.toString()??_tx('بدون بريد إلكتروني','No email address'),maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(color:Colors.white54,fontSize:10)),Text(_statusLabel(chat['status']),style:TextStyle(color:preset.accent,fontSize:10,fontWeight:FontWeight.w700))])),
          IconButton(tooltip:_tx('إنهاء المحادثة','End conversation'),onPressed:()async{try{await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'status':'resolved'},cookie:widget.cookie);if(dialog.mounted)Navigator.pop(dialog);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},icon:const Icon(Icons.check_circle_outline)),
        ])),
        Expanded(child:Container(decoration:BoxDecoration(gradient:LinearGradient(begin:Alignment.topCenter,end:Alignment.bottomCenter,colors:[preset.background,preset.surface.withValues(alpha:.28)])),child:messages.isEmpty?Center(child:Text(_tx('لا توجد رسائل بعد','No messages yet'),style:const TextStyle(color:Colors.white54))):ListView.builder(controller:scroll,padding:const EdgeInsets.all(14),itemCount:messages.length,itemBuilder:(_,index)=>bubble(messages[index])))),
        Container(padding:EdgeInsets.fromLTRB(10,9,10,MediaQuery.paddingOf(dialog).bottom+9),decoration:BoxDecoration(color:preset.surface,border:Border(top:BorderSide(color:preset.accent.withValues(alpha:.22)))),child:Row(crossAxisAlignment:CrossAxisAlignment.end,children:[
          Expanded(child:Container(decoration:BoxDecoration(color:preset.background,borderRadius:BorderRadius.circular(24),border:Border.all(color:preset.accent.withValues(alpha:.24))),child:TextField(controller:input,minLines:1,maxLines:5,textCapitalization:TextCapitalization.sentences,onSubmitted:(_)=>send(),decoration:InputDecoration(hintText:_tx('اكتب رسالتك...','Type a message...'),border:InputBorder.none,contentPadding:const EdgeInsets.symmetric(horizontal:17,vertical:12),isDense:true)))),
          const SizedBox(width:8),Container(decoration:BoxDecoration(shape:BoxShape.circle,color:preset.accent),child:IconButton(onPressed:sending?null:send,color:preset.background,icon:sending?const SizedBox(width:19,height:19,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.send_rounded))),
        ])),
      ])));
    }));
    chatTimer?.cancel();input.dispose();scroll.dispose();
  }

  Widget _overview(){
    final activeStores=stores.where((s)=>s['status']=='active').length;
    final suspendedStores=stores.where((s)=>s['status']=='suspended').length;
    final openTickets=supportTickets.where((t)=>t['status']!='resolved').length;
    final urgentTickets=supportTickets.where((t)=>t['priority']=='urgent'||t['priority']=='high').toList();
    final pendingPayments=requests.where((r)=>r['status']=='pending'||r['status']=='awaiting_payment').length;
    final pendingPlanChanges=planRequests.where((r)=>r['status']=='pending').length;
    final pendingRenewals=renewals.where((r)=>r['status']=='pending').length;
    final pendingTotal=pendingPayments+pendingPlanChanges+pendingRenewals;
    final followUpStores=stores.where((s)=>(int.tryParse(s['open_support_tickets_count']?.toString()??'0')??0)>0).take(6).toList();
    return RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
      Row(children:[Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Text(_tx('مركز القيادة','Command center'),style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),
        Text(_tx('ملخص مباشر لحالة العملاء والاشتراكات والدعم والإيرادات.','Live view of customers, subscriptions, support, and revenue.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
      ])),IconButton(onPressed:load,tooltip:_tx('تحديث البيانات','Refresh data'),icon:const Icon(Icons.refresh))]),
      const SizedBox(height:14),
      Wrap(spacing:10,runSpacing:10,children:[
        _overviewMetric(_tx('إجمالي العملاء','Total customers'),stores.length.toString(),Icons.storefront),
        _overviewMetric(_tx('عملاء نشطون','Active customers'),activeStores.toString(),Icons.verified_user_outlined),
        _overviewMetric(_tx('حسابات موقوفة','Suspended accounts'),suspendedStores.toString(),Icons.pause_circle_outline),
        _overviewMetric(_tx('طلبات تحتاج مراجعة','Pending reviews'),pendingTotal.toString(),Icons.pending_actions),
        _overviewMetric(_tx('محادثات مفتوحة','Open support chats'),openTickets.toString(),Icons.forum_outlined),
        _overviewMetric(_tx('أجهزة الإدارة','Admin devices'),devices.length.toString(),Icons.devices),
      ]),
      const SizedBox(height:14),
      Wrap(spacing:10,runSpacing:10,children:[
        _financeStat(_tx('إيرادات الشهر','Monthly revenue'),financeSummary['revenue'],_trend(financeSummary['revenue_change_pct']),Icons.south_west),
        _financeStat(_tx('صافي الربح','Net profit'),financeSummary['profit'],_trend(financeSummary['profit_change_pct']),Icons.account_balance_wallet_outlined),
      ]),
      const SizedBox(height:16),
      Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Text(_tx('اختصارات سريعة','Quick actions'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.w800)),
        const SizedBox(height:10),
        Wrap(spacing:8,runSpacing:8,children:[
          OutlinedButton.icon(onPressed:()=>setState(()=>tab=1),icon:const Icon(Icons.insights_outlined),label:Text(_tx('التحليل المالي','Financial analytics'))),
          OutlinedButton.icon(onPressed:()=>setState(()=>tab=2),icon:const Icon(Icons.forum_outlined),label:Text(_tx('محادثات العملاء','Customer chats'))),
          OutlinedButton.icon(onPressed:()=>setState(()=>tab=3),icon:const Icon(Icons.receipt_long_outlined),label:Text(_tx('الطلبات','Requests'))),
          OutlinedButton.icon(onPressed:()=>setState(()=>tab=4),icon:const Icon(Icons.notifications_outlined),label:Text(_tx('سجل النشاط','Activity log'))),
        ]),
      ]))),
      const SizedBox(height:16),
      Row(mainAxisAlignment:MainAxisAlignment.spaceBetween,children:[
        Text(_tx('عملاء يحتاجون متابعة','Customers needing follow-up'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
        if(urgentTickets.isNotEmpty)Chip(avatar:const Icon(Icons.priority_high,size:16),label:Text('${urgentTickets.length} ${_tx('عاجل','urgent')}')),
      ]),
      if(followUpStores.isEmpty)Padding(padding:const EdgeInsets.symmetric(vertical:10),child:Text(_tx('لا توجد محادثات دعم مفتوحة مرتبطة بالعملاء حاليًا.','No open support conversations are linked to customers.'),style:const TextStyle(color:Colors.white60))),
      ...followUpStores.map((s)=>Card(child:ListTile(
        onTap:()=>_showStoreDetails(s),
        leading:const Icon(Icons.support_agent,color:Color(0xFFD6AE6D)),
        title:Text(s['store_name']?.toString()??_ui('متجر')),
        subtitle:Text('${s['owner_name']??''} · ${s['open_support_tickets_count']??0} ${_tx('محادثة مفتوحة','open conversations')}\n${s['last_support_subject']??_tx('لا يوجد عنوان','No subject')}',maxLines:2,overflow:TextOverflow.ellipsis),
        trailing:const Icon(Icons.chevron_right),
      ))),
      const SizedBox(height:14),
      Text(_tx('أحدث نشاط','Recent activity'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
      if(notifications.isEmpty)Text(_tx('لا توجد أنشطة مسجلة حاليًا.','No recent activity.'),style:const TextStyle(color:Colors.white60)),
      ...notifications.take(5).map((n)=>ListTile(dense:true,contentPadding:EdgeInsets.zero,leading:Icon(_notificationIcon(n['type']?.toString()??''),color:themePresets[selectedThemeIndex.value].accent),title:Text(n['title']?.toString()??_ui('نشاط جديد')),subtitle:Text('${n['store_name']??''} · ${n['detail']??''}',maxLines:1,overflow:TextOverflow.ellipsis),trailing:Text(n['created_at']?.toString().split(' ').first??'',style:const TextStyle(fontSize:10)))),
      const SizedBox(height:16),
      Text(_tx('حسابات العملاء','Customer accounts'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
      ...stores.take(20).map((s)=>Card(child:ListTile(
        onTap:()=>_showStoreDetails(s),
        leading:const Icon(Icons.storefront_outlined),
        title:Text('${s['store_name']??_ui('متجر')}'),
        subtitle:Text('${s['owner_name']??''} · ${s['owner_email']??''}',maxLines:2,overflow:TextOverflow.ellipsis),
        trailing:Wrap(spacing:4,children:[
          Chip(label:Text('${s['plan']??''}')),
          PopupMenuButton<String>(tooltip:_tx('تغيير الباقة','Change plan'),onSelected:(v)=>_changePlan(s,v),itemBuilder:(c)=>const [PopupMenuItem(value:'free',child:Text('التجربة')),PopupMenuItem(value:'starter',child:Text('Starter')),PopupMenuItem(value:'pro',child:Text('Pro')),PopupMenuItem(value:'business',child:Text('Business'))]),
        ]),
      ))),
    ]));
  }
  Widget _overviewMetric(String title,String value,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>720?220:(MediaQuery.of(context).size.width-52)/2,child:Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
    Icon(icon,color:themePresets[selectedThemeIndex.value].accent),const SizedBox(height:8),Text(value,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(title,style:const TextStyle(color:Colors.white60,fontSize:12)),
  ]))));

  Widget _storeDetailRow(String label,dynamic value,{IconData icon=Icons.info_outline,VoidCallback? onTap}) {
    final text=(value==null||value.toString().trim().isEmpty)?_tx('غير مسجل','Not recorded'):value.toString();
    return ListTile(dense:true,onTap:onTap,leading:Icon(icon,color:themePresets[selectedThemeIndex.value].accent),title:Text(label,style:const TextStyle(color:Colors.white60,fontSize:12)),subtitle:Text(text,style:const TextStyle(fontWeight:FontWeight.w600)),trailing:onTap==null?null:const Icon(Icons.chevron_right,color:Colors.white54));
  }
  Future<void> _showCustomerTimeline(Map<String,dynamic> customer,BuildContext sheetContext) async {
    final userId=customer['owner_id']?.toString()??'';
    if(userId.isEmpty)return;
    try{
      final result=await Api.request('/api/admin/customers/${Uri.encodeComponent(userId)}/timeline',cookie:widget.cookie);
      final events=(result['events'] as List?)??[];
      if(!sheetContext.mounted)return;
      await showDialog<void>(context:sheetContext,builder:(d)=>AlertDialog(
        title:Text(_tx('السجل الزمني الموحد للعميل','Unified customer timeline')),
        content:SizedBox(width:560,height:500,child:events.isEmpty
          ?Center(child:Text(_tx('لا يوجد نشاط مسجل بعد.','No activity recorded yet.')))
          :ListView.separated(itemCount:events.length,separatorBuilder:(_,__)=>const Divider(height:12),itemBuilder:(context,index){
            final e=Map<String,dynamic>.from(events[index] as Map);
            final type=e['type']?.toString()??'';
            final icon=switch(type){'order'=>Icons.shopping_bag_outlined,'support'=>Icons.forum_outlined,'invoice'=>Icons.receipt_long_outlined,'feedback'=>Icons.star_outline,'notification'=>Icons.notifications_none,_=>Icons.person_outline};
            return ListTile(dense:true,contentPadding:EdgeInsets.zero,leading:Icon(icon,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),title:Text(e['title']?.toString()??''),subtitle:Text('${e['detail']??''}\n${e['created_at']??''}',maxLines:3,overflow:TextOverflow.ellipsis));
          })),
        actions:[TextButton(onPressed:()=>Navigator.pop(d),child:Text(_tx('إغلاق','Close')))],
      ));
    }catch(e){if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _showStoreDetails(dynamic store) async {
    final s=Map<String,dynamic>.from(store as Map);
    await showModalBottomSheet<void>(
      context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].surface,
      builder:(sheetContext)=>SafeArea(child:FractionallySizedBox(heightFactor:.88,child:Column(children:[
        Padding(padding:const EdgeInsets.fromLTRB(18,18,18,10),child:Row(children:[
          Icon(Icons.manage_accounts_outlined,color:themePresets[selectedThemeIndex.value].accent,size:26),
          const SizedBox(width:10),
          Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
            Text(_tx('تفاصيل حساب العميل','Customer account details'),style:const TextStyle(fontSize:19,fontWeight:FontWeight.w900)),
            Text((s['store_name']??_ui('متجر')).toString(),style:const TextStyle(color:Colors.white60)),
          ])),
          IconButton(onPressed:()=>Navigator.pop(sheetContext),icon:const Icon(Icons.close)),
        ])),
        const Divider(height:1),
        Padding(padding:const EdgeInsets.fromLTRB(16,12,16,4),child:SizedBox(width:double.infinity,child:FilledButton.icon(
          onPressed:()=>_openSubscriptionEditor(s,sheetContext),
          icon:const Icon(Icons.edit_calendar),
          label:Text(_tx('تعديل مدة وتاريخ الاشتراك','Edit subscription dates and term')),
        ))),
        Padding(padding:const EdgeInsets.fromLTRB(16,4,16,8),child:SizedBox(width:double.infinity,child:OutlinedButton.icon(
          onPressed:()=>_manageCustomerBan(s,sheetContext),
          icon:Icon(s['is_active']==0||s['ban_reason']!=null?Icons.lock_open:Icons.block),
          label:Text(s['is_active']==0||s['ban_reason']!=null?_tx('فك حظر الحساب','Unban account'):_tx('إيقاف / حظر الحساب','Suspend / ban account')),
        ))),
        Padding(padding:const EdgeInsets.fromLTRB(16,0,16,8),child:SizedBox(width:double.infinity,child:OutlinedButton.icon(
          onPressed:()=>_archiveCustomer(s,sheetContext),
          icon:const Icon(Icons.archive_outlined),
          label:Text(_tx('أرشفة الحساب مع الاحتفاظ بالسجلات','Archive account and retain records')),
        ))),
        Padding(padding:const EdgeInsets.fromLTRB(16,0,16,8),child:SizedBox(width:double.infinity,child:OutlinedButton.icon(
          onPressed:()=>_manageCustomerDevices(s,sheetContext),
          icon:const Icon(Icons.devices_other),
          label:Text(_tx('إدارة الأجهزة وحظر جهاز محدد','Manage devices and block a device')),
        ))),
        Padding(padding:const EdgeInsets.fromLTRB(16,0,16,8),child:SizedBox(width:double.infinity,child:OutlinedButton.icon(
          onPressed:()=>_showCustomerTimeline(s,sheetContext),
          icon:const Icon(Icons.timeline),
          label:Text(_tx('السجل الزمني الموحد للعميل','Unified customer timeline')),
        ))),
        Expanded(child:ListView(padding:const EdgeInsets.symmetric(vertical:8),children:[
          _storeDetailRow(_tx('اسم صاحب الحساب','Account owner'),s['owner_name'],icon:Icons.person_outline),
          _storeDetailRow(_tx('البريد الإلكتروني','Email'),s['owner_email'],icon:Icons.email_outlined),
          _storeDetailRow(_tx('رقم التواصل للمتجر','Store contact phone'),s['phone'],icon:Icons.phone_outlined),
          _storeDetailRow(_tx('اسم المتجر','Store name'),s['store_name'],icon:Icons.storefront_outlined),
          _storeDetailRow(_tx('معرّف المتجر','Store slug'),s['slug'],icon:Icons.link),
          _storeDetailRow(_tx('حالة الحساب','Account status'),_statusLabel(s['status']),icon:Icons.verified_user_outlined),
          _storeDetailRow(_tx('الباقة الحالية','Current plan'),s['plan'],icon:Icons.workspace_premium_outlined),
          _storeDetailRow(_tx('السعر الشهري','Monthly price'),s['monthly_price_egp']==null?null:'${s['monthly_price_egp']} ${_ui('جنيه')}',icon:Icons.payments_outlined),
          _storeDetailRow(_tx('تاريخ إنشاء الحساب','Account created'),s['created_at'],icon:Icons.calendar_today_outlined),
          _storeDetailRow(_tx('بداية الاشتراك · اضغط للتعديل','Subscription start · Tap to edit'),_subscriptionDateLabel(s['subscription_started_at']),icon:Icons.event_available_outlined,onTap:()=>_openSubscriptionEditor(s,sheetContext)),
          _storeDetailRow(_tx('نهاية الاشتراك · اضغط للتعديل','Subscription end · Tap to edit'),_subscriptionDateLabel(s['subscription_ends_at']),icon:Icons.event_busy_outlined,onTap:()=>_openSubscriptionEditor(s,sheetContext)),
          _storeDetailRow(_tx('نوع الاشتراك','Billing cycle'),s['subscription_cycle']=='yearly'?_tx('سنوي','Yearly'):_tx('شهري','Monthly'),icon:Icons.autorenew),
          _storeDetailRow(_tx('المبلغ المحصل','Billed amount'),s['subscription_amount_egp']==null?null:'${s['subscription_amount_egp']} ${_ui('جنيه')}',icon:Icons.payments_outlined),
          _storeDetailRow(_tx('عدد المنتجات','Products'),s['products_count'],icon:Icons.inventory_2_outlined),
          _storeDetailRow(_tx('عدد الطلبات','Orders'),s['orders_count'],icon:Icons.shopping_bag_outlined),
          _storeDetailRow(_tx('عدد محادثات الدعم','Support conversations'),s['support_tickets_count'],icon:Icons.forum_outlined),
          _storeDetailRow(_tx('محادثات تحتاج متابعة','Open support conversations'),s['open_support_tickets_count'],icon:Icons.support_agent),
          _storeDetailRow(_tx('آخر موضوع دعم','Latest support subject'),s['last_support_subject'],icon:Icons.chat_bubble_outline),
          _storeDetailRow(_tx('آخر نشاط دعم','Latest support activity'),s['last_support_at'],icon:Icons.history),
          _storeDetailRow(_tx('آخر طلب متجر','Latest store order'),s['last_order_at'],icon:Icons.shopping_bag_outlined),
        ])),
        Padding(padding:const EdgeInsets.all(14),child:SizedBox(width:double.infinity,child:FilledButton.icon(onPressed:()=>Navigator.pop(sheetContext),icon:const Icon(Icons.check),label:Text(_tx('تم','Done'))))),
      ]))),
    );
  }
  Future<void> _manageCustomerBan(Map<String,dynamic> customer,BuildContext sheetContext) async {
    final userId=customer['owner_id']?.toString()??'';
    if(userId.isEmpty)return;
    final reason=TextEditingController();
    final days=TextEditingController(text:'7');
    var permanent=false,saving=false;
    final isBanned=customer['is_active']==0||customer['is_active']==false||customer['ban_reason']!=null;
    if(isBanned){
      final confirm=await showDialog<bool>(context:sheetContext,builder:(d)=>AlertDialog(
        title:Text(_tx('فك حظر الحساب؟','Unban this account?')),
        content:Text(_tx('سيتمكن العميل من تسجيل الدخول مرة أخرى.','The customer will be able to sign in again.')),
        actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('فك الحظر','Unban')))],
      ));
      if(confirm!=true)return;
      try{
        await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}',method:'PATCH',body:{'action':'unban'},cookie:widget.cookie);
        await load();
        if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(_tx('تم فك حظر الحساب','Account unbanned'))));
      }catch(e){if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
      return;
    }
    await showDialog<void>(context:sheetContext,builder:(d)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('إيقاف حساب العميل','Suspend customer account')),
      content:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        TextField(controller:reason,minLines:2,maxLines:4,decoration:InputDecoration(labelText:_tx('سبب الإيقاف','Reason for suspension'))),
        const SizedBox(height:12),
        TextField(controller:days,enabled:!permanent,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_tx('مدة الإيقاف بالأيام','Duration in days'))),
        CheckboxListTile(contentPadding:EdgeInsets.zero,value:permanent,title:Text(_tx('إيقاف دائم','Permanent suspension')),onChanged:(v)=>setDialog(()=>permanent=v??false)),
      ])),
      actions:[
        TextButton(onPressed:saving?null:()=>Navigator.pop(d),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:saving?null:()async{
          final duration=int.tryParse(days.text.trim());
          if(reason.text.trim().length<3||(!permanent&&(duration==null||duration<1||duration>3650))){ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(_tx('اكتب السبب ومدة صحيحة من 1 إلى 3650 يومًا.','Enter a reason and a duration from 1 to 3650 days.'))));return;}
          setDialog(()=>saving=true);
          try{
            await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}',method:'PATCH',body:{'action':'ban','reason':reason.text.trim(),'duration_days':permanent?null:duration},cookie:widget.cookie);
            if(d.mounted)Navigator.pop(d);
            await load();
            if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(_tx('تم إيقاف حساب العميل','Customer account suspended'))));
          }catch(e){if(d.mounted)setDialog(()=>saving=false);if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },child:Text(saving?_tx('جاري الحفظ...','Saving...'):_tx('تأكيد الإيقاف','Confirm suspension'))),
      ],
    )));
    reason.dispose();days.dispose();
  }
  Future<void> _manageCustomerDevices(Map<String,dynamic> customer,BuildContext sheetContext) async {
    final userId=customer['owner_id']?.toString()??'';
    if(userId.isEmpty)return;
    List<dynamic> devices=[];
    try{final result=await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',cookie:widget.cookie);devices=(result['devices'] as List?)??[];}
    catch(e){if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));return;}
    if(!sheetContext.mounted)return;
    await showDialog<void>(context:sheetContext,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('أجهزة العميل المسجلة','Customer registered devices')),
      content:SizedBox(width:520,height:360,child:devices.isEmpty?Center(child:Text(_tx('لم يتم تسجيل أجهزة بعد. ستظهر الأجهزة بعد تسجيل دخول العميل من إصدار الموقع المحدّث.','No devices registered yet. Devices appear after sign-in from the updated website.'))):ListView(children:devices.map((device){
        final blocked=device['ban_reason']!=null;
        final hash=device['device_hash']?.toString()??'';
        return ListTile(
          contentPadding:EdgeInsets.zero,
          leading:Icon(blocked?Icons.phonelink_erase:Icons.devices_other,color:blocked?Colors.redAccent:themePresets[selectedThemeIndex.value].accent),
          title:Text(device['device_label']?.toString()??_tx('جهاز متصفح','Browser device'),maxLines:1,overflow:TextOverflow.ellipsis),
          subtitle:Text('${_tx('آخر ظهور','Last seen')}: ${device['last_seen_at']??'—'}${blocked?' · '+_tx('محظور','Blocked'):''}',maxLines:2,overflow:TextOverflow.ellipsis),
          trailing:TextButton(onPressed:()async{
            if(blocked){
              try{await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',method:'PATCH',body:{'action':'unban','device_hash':hash},cookie:widget.cookie);final r=await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',cookie:widget.cookie);setDialog(()=>devices=(r['devices'] as List?)??[]);}
              catch(e){if(dialog.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString())));}
            }else{
              final reason=TextEditingController(text:_tx('حظر الجهاز بقرار من الإدارة','Device blocked by platform administration'));
              final days=TextEditingController(text:'30');
              var permanent=false;
              final choice=await showDialog<bool>(context:dialog,builder:(d)=>StatefulBuilder(builder:(d,setD)=>AlertDialog(
                title:Text(_tx('حظر الجهاز','Block device')),
                content:Column(mainAxisSize:MainAxisSize.min,children:[
                  TextField(controller:reason,decoration:InputDecoration(labelText:_tx('السبب','Reason'))),
                  TextField(controller:days,enabled:!permanent,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_tx('المدة بالأيام','Duration in days'))),
                  CheckboxListTile(contentPadding:EdgeInsets.zero,value:permanent,title:Text(_tx('دائم','Permanent')),onChanged:(v)=>setD(()=>permanent=v??false)),
                ]),
                actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('حظر','Block')))],
              )));
              if(choice==true){
                final count=int.tryParse(days.text.trim());
                if(reason.text.trim().length>=3&&(permanent||(count!=null&&count>0&&count<=3650))){
                  try{await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',method:'PATCH',body:{'action':'ban','device_hash':hash,'reason':reason.text.trim(),'duration_days':permanent?null:count},cookie:widget.cookie);final r=await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',cookie:widget.cookie);setDialog(()=>devices=(r['devices'] as List?)??[]);}
                  catch(e){if(dialog.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString())));}
                }
              }
              reason.dispose();days.dispose();
            }
          },child:Text(blocked?_tx('فك الحظر','Unblock'):_tx('حظر','Block'))),
        );
      }).toList())),
      actions:[TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tx('إغلاق','Close')))],
    )));
  }
  Future<void> _restoreSupportTrash(dynamic item,{required bool message}) async {
    final ticketId=item['ticket_id']?.toString()??'';
    if(ticketId.isEmpty)return;
    try{
      await Api.request('/api/admin/support/${Uri.encodeComponent(ticketId)}',method:'PATCH',body:{
        'action':message?'restore_message':'restore_conversation',
        if(message)'message_id':item['message_id']?.toString()??'',
      },cookie:widget.cookie);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تمت الاستعادة من سلة المحذوفات','Restored from recycle bin'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _trashSupportConversation(dynamic ticket) async {
    final confirm=await showDialog<bool>(context:context,builder:(d)=>AlertDialog(
      title:Text(_tx('نقل المحادثة لسلة المحذوفات؟','Move conversation to recycle bin?')),
      content:Text(_tx('ستختفي من صندوق المحادثات النشطة، ويمكن استعادتها من سلة المحذوفات.','It will leave the active inbox and can be restored from the recycle bin.')),
      actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('نقل للسلة','Move to trash')))],
    ));
    if(confirm!=true)return;
    try{
      await Api.request('/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}',method:'PATCH',body:{'action':'delete_conversation','reason':'Moved to recycle bin by administrator'},cookie:widget.cookie);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم نقل المحادثة إلى سلة المحذوفات','Conversation moved to recycle bin'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _toggleSupportConversationBlock(dynamic ticket,bool currentlyBlocked) async {
    final reason=TextEditingController(text:_tx('إيقاف المحادثة بقرار من الإدارة','Conversation paused by platform administration'));
    if(!currentlyBlocked){
      final accepted=await showDialog<bool>(context:context,builder:(d)=>AlertDialog(
        title:Text(_tx('إيقاف هذه المحادثة فقط؟','Block this conversation only?')),
        content:TextField(controller:reason,minLines:2,maxLines:3,decoration:InputDecoration(labelText:_tx('سبب الإيقاف','Block reason'))),
        actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('إيقاف المحادثة','Block conversation')))],
      ));
      if(accepted!=true){reason.dispose();return;}
    }else{
      final accepted=await showDialog<bool>(context:context,builder:(d)=>AlertDialog(
        title:Text(_tx('إعادة فتح المحادثة؟','Unblock conversation?')),
        content:Text(_tx('سيتمكن العميل من إرسال رسائل جديدة في هذه المحادثة.','The customer will be able to send messages in this conversation again.')),
        actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('إعادة الفتح','Unblock')))],
      ));
      if(accepted!=true){reason.dispose();return;}
    }
    try{
      await Api.request('/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}',method:'PATCH',body:{'action':currentlyBlocked?'unblock':'block','reason':reason.text.trim()},cookie:widget.cookie);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx(currentlyBlocked?'تمت إعادة فتح المحادثة':'تم إيقاف المحادثة فقط','Conversation setting updated'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
    reason.dispose();
  }
  Future<void> _archiveCustomer(Map<String,dynamic> customer,BuildContext sheetContext) async {
    final userId=customer['owner_id']?.toString()??'';
    if(userId.isEmpty)return;
    final confirm=await showDialog<bool>(context:sheetContext,builder:(d)=>AlertDialog(
      title:Text(_tx('أرشفة حساب العميل؟','Archive customer account?')),
      content:Text(_tx('سيختفي الحساب من قائمة العملاء ولن يستطيع تسجيل الدخول. ستظل المحادثات والطلبات والفواتير محفوظة في الأرشيف الإداري.','The account will leave the customer list and sign-in will be disabled. Conversations, orders, and invoices remain preserved in the admin archive.')),
      actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('أرشفة الحساب','Archive account')))],
    ));
    if(confirm!=true)return;
    try{
      await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}',method:'PATCH',body:{'action':'archive'},cookie:widget.cookie);
      if(sheetContext.mounted)Navigator.pop(sheetContext);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تمت أرشفة الحساب والاحتفاظ بسجلاته','Account archived with records preserved'))));
    }catch(e){if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _openArchivedAccount(dynamic item) async {
    try{
      final result=await Api.request('/api/admin/archived-accounts/${Uri.encodeComponent(item['id'].toString())}',cookie:widget.cookie);
      final archive=Map<String,dynamic>.from(result['archive']??{}),snapshot=Map<String,dynamic>.from(archive['snapshot']??{});
      final products=(snapshot['products'] as List?)??[],orders=(snapshot['orders'] as List?)??[],tickets=(snapshot['support_tickets'] as List?)??[],invoices=(snapshot['subscription_invoices'] as List?)??[],messages=(snapshot['support_messages'] as List?)??[];
      if(!mounted)return;
      await showDialog<void>(context:context,builder:(d)=>AlertDialog(
        title:Text(_tx('سجل الحساب المؤرشف','Archived account record')),
        content:SizedBox(width:520,height:420,child:ListView(children:[
          Text('${archive['owner_name']??''} · ${archive['owner_email']??''}',style:const TextStyle(fontWeight:FontWeight.w900)),
          Text('${_tx('تاريخ الأرشفة','Archived')}: ${archive['deleted_at']??'—'}',style:const TextStyle(color:Colors.white60,fontSize:11)),
          const Divider(),
          Wrap(spacing:8,runSpacing:8,children:[
            _overviewMetric(_tx('المنتجات','Products'),products.length.toString(),Icons.inventory_2_outlined),
            _overviewMetric(_tx('الطلبات','Orders'),orders.length.toString(),Icons.shopping_bag_outlined),
            _overviewMetric(_tx('المحادثات','Conversations'),tickets.length.toString(),Icons.forum_outlined),
            _overviewMetric(_tx('الفواتير','Invoices'),invoices.length.toString(),Icons.receipt_long_outlined),
          ]),
          const SizedBox(height:10),
          Text(_tx('الفواتير المحفوظة','Preserved invoices'),style:const TextStyle(fontWeight:FontWeight.w800)),
          ...invoices.take(30).map((x)=>ListTile(dense:true,title:Text(x['description']?.toString()??''),subtitle:Text('${x['created_at']??''} · ${x['status']??''}'),trailing:Text('${x['amount_egp']??0} ${_ui('جنيه')}'))),
          Text(_tx('محادثات الدعم المحفوظة','Preserved support conversations'),style:const TextStyle(fontWeight:FontWeight.w800)),
          ...tickets.take(30).map((x)=>ListTile(dense:true,title:Text(x['subject']?.toString()??''),subtitle:Text('${x['created_at']??''} · ${x['status']??''}'))),
          Text('${_tx('عدد الرسائل المحفوظة','Preserved messages')}: ${messages.length}',style:const TextStyle(color:Colors.white60,fontSize:12)),
        ])),
        actions:[TextButton(onPressed:()=>Navigator.pop(d),child:Text(_tx('إغلاق','Close')))],
      ));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _reviewBanAppeal(dynamic appeal,String status) async {
    final id=appeal['id']?.toString()??'';
    if(id.isEmpty)return;
    try{
      await Api.request('/api/admin/ban-appeals/${Uri.encodeComponent(id)}',method:'PATCH',body:{'status':status},cookie:widget.cookie);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx(status=='approved'?'تم قبول الاعتراض وفك الحظر':'تم رفض الاعتراض','Appeal reviewed'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  String _subscriptionDateLabel(dynamic value){
    final ms=int.tryParse(value?.toString()??'');
    if(ms==null||ms<=0)return _tx('غير مسجل','Not recorded');
    final d=DateTime.fromMillisecondsSinceEpoch(ms);
    return '${d.day.toString().padLeft(2,'0')}/${d.month.toString().padLeft(2,'0')}/${d.year}';
  }
  Future<void> _openSubscriptionEditor(Map<String,dynamic> store,BuildContext sheetContext) async {
    try {
      final saved=await Navigator.of(sheetContext).push<bool>(MaterialPageRoute(builder:(_)=>SubscriptionEditorPage(store:store,cookie:widget.cookie,english:english)));
      if(saved==true&&mounted){
        if(sheetContext.mounted)Navigator.of(sheetContext).pop();
        await load();
        final refreshed=stores.firstWhere((x)=>x['store_id']==store['store_id'],orElse:()=>store);
        if(mounted)_showStoreDetails(refreshed);
      }
    } catch(e) {
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تعذر فتح إدارة الاشتراك')+': '+e.toString().replaceFirst('Exception: ',''))));
    }
  }
  Future<void> _changePlan(dynamic store,String plan) async {
    if(store['plan']==plan)return;
    try {
      await Api.request('/api/admin/${Uri.encodeComponent(store['store_id'].toString())}',method:'PATCH',body:{'plan':plan},cookie:widget.cookie);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم تغيير الباقة وتحديث السعر والثيم'))));
      await load();
    } catch(e) { if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ','')))); }
  }
  Widget _requests()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('الطلبات والمدفوعات','Requests & payments'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    Text(_tx('طلبات تغيير الباقة','Plan change requests'),style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(planRequests.isEmpty)Text(_tx('لا توجد طلبات تغيير باقة','No plan change requests')),
    ...planRequests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:const Icon(Icons.workspace_premium_outlined,color:Color(0xFFD6AE6D)),title:Text('${r['display_requested_plan']??r['requested_plan']??_ui('باقة')} · ${r['store_name']??''}'),subtitle:Text('${r['owner_email']??''} · ${_ui(r['billing_cycle']=='yearly'?'سنوي · 12 شهرًا':'شهري · شهر واحد')} · ${_ui('حالة الطلب:')} ${_statusLabel(r['status'])} · ${_ui('الدفع:')} ${_ui(r['payment_status']??'غير مطلوب/غير مسجل')}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewPlan(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_ui('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_ui('رفض')))]):Text(_statusLabel(r['status']))))),
    const SizedBox(height:18),Text(_tx('طلبات التجديد','Renewal requests'),style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(renewals.isEmpty)Text(_tx('لا توجد طلبات تجديد','No renewal requests')),
    ...renewals.take(50).map((r)=>Card(child:ListTile(leading:const Icon(Icons.autorenew,color:Color(0xFFD6AE6D)),title:Text('${r['store_name']??_ui('متجر')} · ${r['amount_egp']??0} ${_ui('جنيه')}'),subtitle:Text('${r['owner_email']??''} · ${_ui(r['billing_cycle']=='yearly'?'سنوي · 12 شهرًا':'شهري · شهر واحد')} · ${_statusLabel(r['status'])}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewRenewal(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_ui('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_ui('رفض')))]):Text(_statusLabel(r['status']))))),
    const SizedBox(height:18),Text(_tx('مراجعة عمليات الدفع','Payment review'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(requests.isEmpty)Text(_tx('لا توجد عمليات دفع','No payment transactions')),
    ...requests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:Icon(r['payment_status']=='completed'?Icons.verified:Icons.hourglass_top,color:r['payment_status']=='completed'?Colors.greenAccent:Colors.orangeAccent),title:Text('${r['requested_plan']??_ui('طلب')} · ${r['amount_egp']??0} ${_ui('جنيه')}'),subtitle:Text('${r['store_name']??''} · ${r['owner_email']??''}\n${_ui(r['billing_cycle']=='yearly'?'سنوي · 12 شهرًا':'شهري · شهر واحد')} · ${_ui(r['payment_status']=='completed'?'تم التحقق من الدفع':'بانتظار التحقق من الدفع')} · ${_ui('حالة الطلب:')} ${_statusLabel(r['request_status']??'لم يُنشأ بعد')}'),trailing:r['request_status']=='pending'&&r['payment_status']=='completed'?Wrap(spacing:4,children:[IconButton(tooltip:_tx('موافقة على الباقة','Approve plan'),onPressed:()=>_reviewPlan(r['id'].toString(),'approved'),icon:const Icon(Icons.check_circle,color:Colors.greenAccent)),IconButton(tooltip:_tx('رفض الطلب','Reject request'),onPressed:()=>_reviewPlan(r['id'].toString(),'rejected'),icon:const Icon(Icons.cancel_outlined,color:Colors.redAccent))]):Text(_statusLabel(r['payment_status'])))))
  ]));
  Future<void> _reviewPlan(String id,String decision) async {try{await Api.request('/api/admin/plan-requests/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui(decision=='approved'?'تمت الموافقة على تغيير الباقة':'تم رفض طلب تغيير الباقة'))));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Future<void> _reviewRenewal(String id,String decision) async {try{await Api.request('/api/admin/renewals/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui(decision=='approved'?'تم اعتماد التجديد':'تم رفض التجديد'))));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Widget _notifications()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('الإشعارات والنشاط','Notifications and activity'),style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:12),
    if(notifications.isEmpty)Text(_tx('لا توجد أنشطة مسجلة حاليًا','No activity recorded yet.')),
    ...notifications.map((n)=>Card(child:ListTile(leading:Icon(_notificationIcon(n['type']?.toString()??''),color:const Color(0xFFD6AE6D)),title:Text(n['title']?.toString()??_ui('نشاط جديد')),subtitle:Text('${n['store_name']??''} · ${n['detail']??''}'),trailing:Text(n['created_at']?.toString().split(' ').first??''))))
  ]));
  IconData _notificationIcon(String type)=>switch(type){'payment'=>Icons.payments_outlined,'renewal'=>Icons.autorenew,'plan'=>Icons.workspace_premium_outlined,'order'=>Icons.shopping_bag_outlined,'support'=>Icons.support_agent,'login'=>Icons.login,_=>Icons.notifications_outlined};
  Future<void> _showPlatformControls() async {
    Map<String,dynamic> planData,settingsData;
    try{
      planData=await Api.request('/api/admin/plans',cookie:widget.cookie);
      settingsData=await Api.request('/api/admin/settings',cookie:widget.cookie);
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));return;}
    final plans=(planData['plans'] as List? ?? []).map((x)=>Map<String,dynamic>.from(x as Map)).toList();
    final discounts=Map<String,dynamic>.from(planData['discounts']??{'discount_monthly_percent':0,'discount_yearly_percent':30});
    final discountControllers={'discount_monthly_percent':TextEditingController(text:discounts['discount_monthly_percent'].toString()),'discount_yearly_percent':TextEditingController(text:discounts['discount_yearly_percent'].toString())};
    final settings=Map<String,dynamic>.from(settingsData['settings']??{});
    final editors=<String,Map<String,TextEditingController>>{};
    final levels=<String,Map<String,String>>{};
    final active=<String,bool>{};
    for(final p in plans){
      final code=p['code'].toString();
      editors[code]={
        'name':TextEditingController(text:p['name']?.toString()??''),
        'price':TextEditingController(text:p['monthly_price']?.toString()??'0'),
        'description':TextEditingController(text:p['description']?.toString()??''),
        'products':TextEditingController(text:p['products_limit']?.toString()??'10'),
        'orders':TextEditingController(text:p['monthly_orders_limit']?.toString()??'30'),
        'themes':TextEditingController(text:p['theme_count']?.toString()??'3'),
        'sort':TextEditingController(text:p['sort_order']?.toString()??'0'),
      };
      levels[code]={'inventory':p['inventory_level']?.toString()??'basic','analytics':p['analytics_level']?.toString()??'basic','customization':p['customization_level']?.toString()??'limited','support':p['priority_support']?.toString()??'0'};
      active[code]=p['is_active']==1||p['is_active']==true;
    }
    final paymentControllers={
      'wallet':TextEditingController(text:settings['payment_wallet_number']?.toString()??''),
      'instapay':TextEditingController(text:settings['payment_instapay_username']?.toString()??''),
      'telda':TextEditingController(text:settings['payment_telda_username']?.toString()??''),
      'whatsapp':TextEditingController(text:settings['support_whatsapp_number']?.toString()??''),
    };
    var walletEnabled=settings['payment_wallet_enabled']!='0';
    var instaEnabled=settings['payment_instapay_enabled']!='0';
    var teldaEnabled=settings['payment_telda_enabled']!='0';
    var callMode=(settings['video_calls_enabled']=='1'||settings['video_calls_enabled']==1||settings['video_calls_enabled']==true)?'audio_video':(settings['voice_calls_enabled']=='1'||settings['voice_calls_enabled']==1||settings['voice_calls_enabled']==true)?'audio':'off';
    var saving=false;
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
        return SafeArea(child:Padding(
      padding:EdgeInsets.only(left:16,right:16,top:18,bottom:MediaQuery.viewInsetsOf(ctx).bottom+12),
      child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.9,child:Column(children:[
        Row(children:[const Icon(Icons.tune,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_ui('مركز التحكم في الباقات والدفع'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        Expanded(child:ListView(children:[
          Text(_ui('نسب الخصم'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
          Text(_ui('كل نسبة مستقلة. اكتب 0% لإلغاء الخصم تمامًا.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
          Row(children:[
            Expanded(child:TextField(keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('خصم الشهري %')),controller:discountControllers['discount_monthly_percent'],onChanged:(v)=>discounts['discount_monthly_percent']=int.tryParse(v)??0)),
            const SizedBox(width:10),
            Expanded(child:TextField(keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('خصم السنوي %')),controller:discountControllers['discount_yearly_percent'],onChanged:(v)=>discounts['discount_yearly_percent']=int.tryParse(v)??0)),
          ]),
          const SizedBox(height:16),Text(_ui('إعداد كل باقة'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
          ...plans.map((p){final code=p['code'].toString(),e=editors[code]!,l=levels[code]!;return Card(child:Padding(padding:const EdgeInsets.all(12),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
            Row(children:[Expanded(child:Text(_ui(code.toUpperCase()),style:const TextStyle(fontWeight:FontWeight.w900,color:Color(0xFFD6AE6D)))),Switch(value:active[code]??true,onChanged:code=='free'?null:(v)=>setSheet(()=>active[code]=v)),Text(_ui('متاحة'))]),
            TextField(controller:e['name'],decoration:InputDecoration(labelText:_ui('اسم الباقة'))),
            TextField(controller:e['price'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('السعر الأساسي الشهري بالجنيه')),enabled:code!='free'),
            TextField(controller:e['description'],maxLines:2,decoration:InputDecoration(labelText:_ui('وصف الباقة'))),
            TextField(controller:e['sort'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('ترتيب الظهور'))),
            Row(children:[Expanded(child:TextField(controller:e['products'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('حد المنتجات · -1 غير محدود')))),const SizedBox(width:8),Expanded(child:TextField(controller:e['orders'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('حد الطلبات · -1 غير محدود'))))]),
            Row(children:[Expanded(child:TextField(controller:e['themes'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('عدد الثيمات')))),const SizedBox(width:8),Expanded(child:DropdownButtonFormField<String>(initialValue:l['inventory'],decoration:InputDecoration(labelText:_ui('المخزون')),items:[DropdownMenuItem(value:'basic',child:Text(_ui('أساسي'))),DropdownMenuItem(value:'advanced',child:Text(_ui('متقدم')))],onChanged:(v)=>setSheet(()=>l['inventory']=v??'basic')))]),
            Row(children:[Expanded(child:DropdownButtonFormField<String>(initialValue:l['analytics'],decoration:InputDecoration(labelText:_ui('التحليلات')),items:[DropdownMenuItem(value:'basic',child:Text(_ui('أساسي'))),DropdownMenuItem(value:'advanced',child:Text(_ui('متقدم')))],onChanged:(v)=>setSheet(()=>l['analytics']=v??'basic'))),const SizedBox(width:8),Expanded(child:DropdownButtonFormField<String>(initialValue:l['customization'],decoration:InputDecoration(labelText:_ui('التخصيص')),items:[DropdownMenuItem(value:'limited',child:Text(_ui('محدود'))),DropdownMenuItem(value:'enhanced',child:Text(_ui('محسن'))),DropdownMenuItem(value:'full',child:Text(_ui('كامل')))],onChanged:(v)=>setSheet(()=>l['customization']=v??'limited')))]),
            DropdownButtonFormField<String>(initialValue:l['support'],decoration:InputDecoration(labelText:_ui('مستوى الدعم')),items:[DropdownMenuItem(value:'0',child:Text(_ui('عادي'))),DropdownMenuItem(value:'1',child:Text(_ui('أولوية'))),DropdownMenuItem(value:'2',child:Text(_ui('أولوية قصوى')))],onChanged:(v)=>setSheet(()=>l['support']=v??'0')),
          ])));}),
          const SizedBox(height:18),Text(_ui('إتاحة المكالمات للعملاء'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
          Text(_ui('تحكم مركزي في ظهور خيارات الاتصال داخل واجهة العملاء.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
          const SizedBox(height:8),
          DropdownButtonFormField<String>(initialValue:callMode,decoration:InputDecoration(labelText:_ui('وضع المكالمات')),items:[
            DropdownMenuItem(value:'off',child:Text(_ui('إيقاف كل المكالمات وإخفاء الخيار'))),
            DropdownMenuItem(value:'audio',child:Text(_ui('مكالمات صوتية فقط'))),
            DropdownMenuItem(value:'audio_video',child:Text(_ui('مكالمات صوت وفيديو'))),
          ],onChanged:(v)=>setSheet(()=>callMode=v??'off')),
          const SizedBox(height:18),Text(_ui('وسائل الدفع لتجديد الاشتراكات'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
          TextField(controller:paymentControllers['wallet'],decoration:InputDecoration(labelText:_ui('رقم المحفظة'))),
          SwitchListTile(contentPadding:EdgeInsets.zero,value:walletEnabled,title:Text(_ui('تفعيل المحفظة')),onChanged:(v)=>setSheet(()=>walletEnabled=v)),
          TextField(controller:paymentControllers['instapay'],decoration:InputDecoration(labelText:_ui('عنوان InstaPay'))),
          SwitchListTile(contentPadding:EdgeInsets.zero,value:instaEnabled,title:Text(_ui('تفعيل InstaPay')),onChanged:(v)=>setSheet(()=>instaEnabled=v)),
          TextField(controller:paymentControllers['telda'],decoration:InputDecoration(labelText:_ui('اسم مستخدم Telda'))),
          SwitchListTile(contentPadding:EdgeInsets.zero,value:teldaEnabled,title:Text(_ui('تفعيل Telda')),onChanged:(v)=>setSheet(()=>teldaEnabled=v)),
          TextField(controller:paymentControllers['whatsapp'],decoration:InputDecoration(labelText:_ui('رقم واتساب الدعم (اختياري)'))),
        ])),
        SizedBox(width:double.infinity,child:FilledButton.icon(onPressed:saving?null:()async{
          setSheet(()=>saving=true);
          try{
            final payload=plans.map((p){final code=p['code'].toString(),e=editors[code]!,l=levels[code]!;return {'code':code,'name':e['name']!.text.trim(),'monthly_price':code=='free'?0:(int.tryParse(e['price']!.text)??-1),'description':e['description']!.text.trim(),'is_active':active[code]??true,'products_limit':int.tryParse(e['products']!.text)??0,'monthly_orders_limit':int.tryParse(e['orders']!.text)??0,'theme_count':int.tryParse(e['themes']!.text)??0,'sort_order':int.tryParse(e['sort']!.text)??0,'inventory_level':l['inventory'],'analytics_level':l['analytics'],'customization_level':l['customization'],'priority_support':int.tryParse(l['support']??'0')??0};}).toList();
            await Api.request('/api/admin/plans',method:'PATCH',body:{'plans':payload,'discounts':discounts},cookie:widget.cookie);
            await Api.request('/api/admin/settings',method:'PATCH',body:{'payment_wallet_number':paymentControllers['wallet']!.text.trim(),'payment_instapay_username':paymentControllers['instapay']!.text.trim(),'payment_telda_username':paymentControllers['telda']!.text.trim(),'support_whatsapp_number':paymentControllers['whatsapp']!.text.trim(),'payment_wallet_enabled':walletEnabled,'payment_instapay_enabled':instaEnabled,'payment_telda_enabled':teldaEnabled,'call_mode':callMode,'voice_calls_enabled':callMode!='off','video_calls_enabled':callMode=='audio_video'},cookie:widget.cookie);
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم حفظ إعدادات الباقات والخصومات ووسائل الدفع'))));
            if(ctx.mounted)Navigator.pop(ctx);
          }catch(e){setSheet(()=>saving=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.save),label:Text(_ui('حفظ كل الإعدادات')))),
      ]))),
      );}));
    for(final group in editors.values){for(final controller in group.values){controller.dispose();}}
    for(final controller in paymentControllers.values){controller.dispose();}
    for(final controller in discountControllers.values){controller.dispose();}
  }
  void _previewSound(String key) {
    switch (key) {
      case 'sound_menu_click':
        _playMenuClick();
        break;
      case 'sound_success':
        _playFeedback(true);
        break;
      case 'sound_error':
        _playFeedback(false);
        break;
      case 'sound_notification':
        _playNotification();
        break;
    }
  }

  Future<void> _restoreDefaultSoundLevels() async {
    const defaults = <String, String>{
      'sound_menu_click': '.18',
      'sound_success': '.62',
      'sound_error': '.82',
      'sound_notification': '.24',
    };
    try {
      await Future.wait(defaults.entries.map((entry) => storage.write(key: entry.key, value: entry.value)));
      _menuClickVolume = .18;
      _successFeedbackVolume = .62;
      _errorFeedbackVolume = .82;
      _notificationVolume = .24;
      if (mounted) setState(() {});
    } catch (error, stackTrace) {
      debugPrint('KHOFASH audio settings reset failed: $error');
      debugPrintStack(stackTrace: stackTrace);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(_ui('تعذر استعادة مستويات الصوت'))),
        );
      }
    }
  }

  Widget _soundSlider(String label,double value,String key)=>Padding(
    padding:const EdgeInsets.only(top:10),
    child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[
        Expanded(child:Text(label)),
        Text('${(value*100).round()}%'),
        IconButton(
          tooltip:_ui('تجربة الصوت'),
          onPressed:()=>_previewSound(key),
          icon:const Icon(Icons.play_arrow_rounded),
        ),
      ]),
      Slider(value:value.clamp(0.0,1.0).toDouble(),min:0,max:1,onChanged:(v)=>_saveSoundLevel(key,v)),
    ]),
  );
  Future<void> _saveSoundLevel(String key,double value) async {
    final v=value.clamp(0.0,1.0).toDouble();
    if(key=='sound_menu_click')_menuClickVolume=v;
    if(key=='sound_success')_successFeedbackVolume=v;
    if(key=='sound_error')_errorFeedbackVolume=v;
    if(key=='sound_notification')_notificationVolume=v;
    await storage.write(key:key,value:v.toStringAsFixed(2));
    if(mounted)setState((){});
  }
  Future<void> _showSystemHealth() async {
    var loading=true,started=false;
    final checks=<Map<String,dynamic>>[];
    Future<void> refresh(StateSetter setSheet) async {
      loading=true;
      checks.clear();
      setSheet((){});
      const probes=<({String label,String path})>[
        (label:'تسجيل الإدارة',path:'/api/admin/auth/me'),
        (label:'إعدادات المنصة',path:'/api/admin/settings'),
        (label:'بيانات العملاء',path:'/api/admin/stores'),
        (label:'البيانات المالية',path:'/api/admin/finance'),
        (label:'الإشعارات',path:'/api/admin/notifications'),
      ];
      final results=await Future.wait(probes.map((probe) async {
        final watch=Stopwatch()..start();
        try {
          await Api.request(probe.path,cookie:widget.cookie).timeout(const Duration(seconds:12));
          watch.stop();
          return <String,dynamic>{'label':probe.label,'ok':true,'ms':watch.elapsedMilliseconds,'error':''};
        } catch(e) {
          watch.stop();
          return <String,dynamic>{'label':probe.label,'ok':false,'ms':watch.elapsedMilliseconds,'error':e.toString().replaceFirst('Exception: ','')};
        }
      }));
      checks.addAll(results);
      loading=false;
      if(mounted)setSheet((){});
    }
    await showModalBottomSheet<void>(
      context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,
      builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
        if(!started){started=true;Future.microtask(()=>refresh(setSheet));}
        final healthy=checks.where((x)=>x['ok']==true).length;
        return SafeArea(child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.78,child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
          Row(children:[
            Icon(Icons.monitor_heart_outlined,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),
            const SizedBox(width:9),
            Expanded(child:Text(_tx('صحة النظام','System health'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),
            IconButton(onPressed:loading?null:()=>refresh(setSheet),icon:const Icon(Icons.refresh)),
            IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close)),
          ]),
          Text(loading?_tx('جاري فحص خدمات المنصة...','Checking platform services...'):'$healthy / ${checks.length} ${_tx('خدمات تعمل','services operational')}',style:TextStyle(color:!loading&&healthy==checks.length?Colors.lightGreenAccent:Colors.white70,fontWeight:FontWeight.w700)),
          const SizedBox(height:12),
          if(loading)const LinearProgressIndicator(minHeight:3),
          Expanded(child:loading?const Center(child:CircularProgressIndicator()):ListView.separated(
            itemCount:checks.length,separatorBuilder:(_,__)=>const Divider(height:1),
            itemBuilder:(context,index){
              final item=checks[index],ok=item['ok']==true;
              return ListTile(
                contentPadding:EdgeInsets.zero,
                leading:Icon(ok?Icons.check_circle_rounded:Icons.error_outline_rounded,color:ok?Colors.lightGreenAccent:Colors.redAccent),
                title:Text(item['label'].toString(),style:const TextStyle(fontWeight:FontWeight.w800)),
                subtitle:Text(ok?'${item['ms']} ms':item['error'].toString(),maxLines:2,overflow:TextOverflow.ellipsis,style:TextStyle(fontSize:11,color:ok?Colors.white54:Colors.orangeAccent)),
                trailing:Text(ok?_tx('يعمل','Online'):_tx('تعطل','Issue'),style:TextStyle(fontSize:11,fontWeight:FontWeight.w800,color:ok?Colors.lightGreenAccent:Colors.redAccent)),
              );
            },
          )),
          Text(_tx('الفحص يقيس استجابة واجهات API الأساسية باستخدام جلسة الإدارة الحالية.','Checks core API response using the current admin session.'),style:const TextStyle(color:Colors.white38,fontSize:10)),
        ]))));
      }),
    );
  }

  Future<void> _showServiceStatus() async {
    Map<String,dynamic> settings={};
    try{
      final result=await Api.request('/api/admin/settings',cookie:widget.cookie);
      settings=Map<String,dynamic>.from(result['settings']??{});
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));return;}
    var status=(settings['service_status']??'operational').toString();
    final message=TextEditingController(text:settings['service_message']?.toString()??'');
    var saving=false;
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet)=>SafeArea(child:Padding(
      padding:EdgeInsets.fromLTRB(16,18,16,MediaQuery.viewInsetsOf(ctx).bottom+14),
      child:Column(mainAxisSize:MainAxisSize.min,crossAxisAlignment:CrossAxisAlignment.stretch,children:[
        Row(children:[const Icon(Icons.health_and_safety_outlined,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_tx('حالة الخدمة والصيانة','Service status & maintenance'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        DropdownButtonFormField<String>(initialValue:status,decoration:InputDecoration(labelText:_tx('حالة المنصة','Platform status')),items:[
          DropdownMenuItem(value:'operational',child:Text(_tx('تعمل بشكل طبيعي','Operational'))),
          DropdownMenuItem(value:'degraded',child:Text(_tx('أداء أبطأ من المعتاد','Degraded performance'))),
          DropdownMenuItem(value:'maintenance',child:Text(_tx('صيانة','Maintenance'))),
        ],onChanged:(v)=>setSheet(()=>status=v??'operational')),
        const SizedBox(height:12),
        TextField(controller:message,maxLength:240,maxLines:3,decoration:InputDecoration(labelText:_tx('رسالة تظهر للعملاء','Customer-facing message'),hintText:_tx('اكتب تفاصيل الحالة أو موعد الصيانة','Describe the service status or maintenance window'))),
        const SizedBox(height:10),
        FilledButton.icon(onPressed:saving?null:()async{
          setSheet(()=>saving=true);
          try{
            await Api.request('/api/admin/settings',method:'PATCH',body:{'service_status':status,'service_message':message.text.trim()},cookie:widget.cookie);
            if(ctx.mounted)Navigator.pop(ctx);
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم تحديث حالة الخدمة','Service status updated'))));
          }catch(e){
            if(ctx.mounted)setSheet(()=>saving=false);
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));
          }
        },icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.save),label:Text(_tx('حفظ حالة الخدمة','Save service status'))),
      ]),
    ))));
    message.dispose();
  }

  Future<void> _showAutomationRules() async {
    var loading=true,saving=false,started=false;
    List<Map<String,dynamic>> rules=[];
    String? error;
    Future<void> refresh(StateSetter setSheet) async {
      try{
        final result=await Api.request('/api/admin/automation-rules',cookie:widget.cookie);
        rules=(result['rules'] as List? ?? []).map((x)=>Map<String,dynamic>.from(x as Map)).toList();
        error=null;
      }catch(e){error=e.toString().replaceFirst('Exception: ','');}
      loading=false;
      if(mounted)setSheet((){});
    }
    await showModalBottomSheet<void>(
      context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,
      builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
        if(loading&&!started){started=true;unawaited(refresh(setSheet));}
        return SafeArea(child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.72,child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
          Row(children:[const Icon(Icons.auto_awesome,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_tx('الأتمتة الذكية','Automation rules'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
          Text(_tx('تحكم في الرسائل والتنبيهات التي ينفذها النظام تلقائيًا للعملاء.','Control the messages and reminders the platform sends automatically.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
          const Divider(height:22),
          Expanded(child:loading?const Center(child:CircularProgressIndicator()):error!=null?Center(child:Text(error!)):ListView(children:[
            for(final rule in rules)SwitchListTile(
              contentPadding:EdgeInsets.zero,
              title:Text(rule['label']?.toString()??''),
              subtitle:Text(rule['key']?.toString()??'',style:const TextStyle(fontSize:10,color:Colors.white38)),
              value:rule['enabled']==true,
              onChanged:saving?null:(value)async{
                final previous=rule['enabled']==true;
                setSheet(()=>rule['enabled']=value);
                saving=true;
                try{
                  await Api.request('/api/admin/automation-rules',method:'PATCH',body:{'rules':[{'key':rule['key'],'enabled':value}]},cookie:widget.cookie);
                  if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم حفظ قاعدة الأتمتة','Automation rule saved'))));
                }catch(e){
                  setSheet(()=>rule['enabled']=previous);
                  if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));
                }
                saving=false;
                if(ctx.mounted)setSheet((){});
              },
            ),
          ])),
          OutlinedButton.icon(onPressed:loading?null:()=>refresh(setSheet),icon:const Icon(Icons.refresh),label:Text(_tx('تحديث القواعد','Refresh rules'))),
        ]))));
      }),
    );
  }

  Future<void> _showAuditLog() async {
    var loading=true;
    List<dynamic> logs=[];
    String error='';
    Future<void> refresh(StateSetter setSheet) async {
      try{final result=await Api.request('/api/admin/audit?limit=150',cookie:widget.cookie);logs=(result['logs'] as List?)??[];error='';}
      catch(e){error=e.toString().replaceFirst('Exception: ','');}
      loading=false;
      setSheet((){});
    }
    var started=false;
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
      if(!started){started=true;Future.microtask(()=>refresh(setSheet));}
      return SafeArea(child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.82,child:Padding(padding:const EdgeInsets.all(16),child:Column(children:[
        Row(children:[const Icon(Icons.history,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_tx('سجل نشاط الإدارة','Admin activity log'),style:const TextStyle(fontSize:19,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>refresh(setSheet),icon:const Icon(Icons.refresh)),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        const Divider(),
        Expanded(child:loading?const Center(child:CircularProgressIndicator()):error.isNotEmpty?Center(child:Text(error)):logs.isEmpty?Center(child:Text(_tx('لا توجد أنشطة مسجلة بعد.','No activity recorded yet.'))):ListView.separated(itemCount:logs.length,separatorBuilder:(_,__)=>const Divider(height:1),itemBuilder:(context,index){
          final item=Map<String,dynamic>.from(logs[index] as Map),details=Map<String,dynamic>.from(item['details']??{});
          final detailText=details.entries.map((e)=>'${e.key}: ${e.value}').join(' · ');
          return ListTile(dense:true,leading:const Icon(Icons.shield_outlined,color:Color(0xFFD6AE6D)),title:Text(item['action']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.w800)),subtitle:Text([item['actor_email']?.toString()??'',item['entity_type']?.toString()??'',detailText,item['created_at']?.toString()??''].where((x)=>x.isNotEmpty).join('\n'),style:const TextStyle(fontSize:11)),isThreeLine:true);
        })),
      ]))));
    }));
  }

  Future<void> _showTelegramSettings() async {
    final token=TextEditingController();
    var connected=false,managed=false,saving=false,username='';
    String? status;
    try{
      final r=await Api.request('/api/admin/telegram/config',cookie:widget.cookie);
      connected=r['connected']==true;
      managed=r['managed_by_environment']==true;
      username=r['username']?.toString()??'';
      status=connected?_tx('البوت متصل','Bot connected'):_tx('غير متصل','Not connected');
    }catch(e){status=e.toString().replaceFirst('Exception: ','');}
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet)=>SafeArea(child:Padding(
      padding:EdgeInsets.fromLTRB(16,18,16,MediaQuery.viewInsetsOf(ctx).bottom+14),
      child:Column(mainAxisSize:MainAxisSize.min,crossAxisAlignment:CrossAxisAlignment.stretch,children:[
        Row(children:[const Icon(Icons.telegram,color:Color(0xFF55B8E8),size:28),const SizedBox(width:10),Expanded(child:Text(_tx('ربط بوت تيليجرام','Connect Telegram bot'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        const SizedBox(height:8),
        Text(status??'',style:TextStyle(color:connected?Colors.lightGreenAccent:Colors.white70,fontWeight:FontWeight.w700)),
        if(username.isNotEmpty)Text('@$username',style:const TextStyle(color:Colors.white60)),
        if(managed)Padding(padding:const EdgeInsets.only(top:8),child:Text(_tx('التوكن مُدار من أسرار Cloudflare ولا يمكن تغييره من التطبيق.','This token is managed by Cloudflare secrets and cannot be changed here.'),style:const TextStyle(color:Colors.white60,fontSize:12))),
        if(!managed) ...[
          const SizedBox(height:12),
          TextField(controller:token,obscureText:true,autocorrect:false,enableSuggestions:false,decoration:InputDecoration(labelText:_tx('Bot Token','Bot Token'),hintText:'123456:ABC...',prefixIcon:const Icon(Icons.key_outlined))),
          const SizedBox(height:10),
          FilledButton.icon(onPressed:saving?null:()async{
            if(token.text.trim().isEmpty)return;
            setSheet(()=>saving=true);
            try{
              final result=await Api.request('/api/admin/telegram/config',method:'POST',body:{'token':token.text.trim()},cookie:widget.cookie);
              connected=true;username=result['username']?.toString()??'';token.clear();
              status=_tx('تم التحقق من البوت وحفظ التوكن بشكل مشفر','Bot verified and token stored encrypted');
            }catch(e){status=e.toString().replaceFirst('Exception: ','');}
            if(ctx.mounted)setSheet((){saving=false;});
          },icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.verified_user_outlined),label:Text(_tx('تحقق واحفظ بأمان','Verify and save securely'))),
        ],
        const SizedBox(height:8),
        OutlinedButton.icon(onPressed:!connected||saving?null:()async{
          setSheet(()=>saving=true);
          try{await Api.request('/api/admin/telegram/setup',method:'POST',body:{},cookie:widget.cookie);status=_tx('تم ربط Webhook بنجاح','Webhook connected successfully');}
          catch(e){status=e.toString().replaceFirst('Exception: ','');}
          if(ctx.mounted)setSheet((){saving=false;});
        },icon:const Icon(Icons.link),label:Text(_tx('اختبار الربط وتفعيل Webhook','Test connection and enable webhook'))),
        if(connected&&!managed)TextButton.icon(onPressed:saving?null:()async{
          setSheet(()=>saving=true);
          try{await Api.request('/api/admin/telegram/config',method:'DELETE',cookie:widget.cookie);connected=false;username='';status=_tx('تم فصل البوت','Bot disconnected');}
          catch(e){status=e.toString().replaceFirst('Exception: ','');}
          if(ctx.mounted)setSheet((){saving=false;});
        },icon:const Icon(Icons.link_off,color:Colors.redAccent),label:Text(_tx('فصل البوت','Disconnect bot'))),
        if(status!=null)Padding(padding:const EdgeInsets.only(top:8),child:Text(status!,style:const TextStyle(color:Colors.white70,fontSize:12))),
      ]),
    ))));
    token.dispose();
  }
  Future<void> _showCoupons() async {
    final code=TextEditingController(),discount=TextEditingController(text:'10'),limit=TextEditingController(text:'100');
    var loading=true,creating=false;List<dynamic> coupons=[];
    Future<void> refresh(StateSetter setSheet) async {try{final r=await Api.request('/api/admin/coupons',cookie:widget.cookie);coupons=(r['coupons'] as List?)??[];}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}loading=false;setSheet((){});}
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
      if(loading)unawaited(refresh(setSheet));
      return SafeArea(child:Padding(padding:EdgeInsets.fromLTRB(16,16,16,MediaQuery.viewInsetsOf(ctx).bottom+12),child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.88,child:Column(children:[
        Row(children:[const Icon(Icons.confirmation_number_outlined,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_ui('إدارة كوبونات الاشتراك'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        const SizedBox(height:10),
        TextField(controller:code,decoration:InputDecoration(labelText:_ui('كود الخصم'),hintText:'KHOFASH10',suffixIcon:IconButton(tooltip:_ui('توليد كود'),onPressed:()=>setSheet(()=>code.text='KH'+DateTime.now().millisecondsSinceEpoch.toRadixString(36).toUpperCase()),icon:const Icon(Icons.auto_awesome)))),
        Row(children:[Expanded(child:TextField(controller:discount,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('نسبة الخصم %')))),const SizedBox(width:10),Expanded(child:TextField(controller:limit,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('الحد الأقصى للاستخدام'))))]),
        const SizedBox(height:10),
        SizedBox(width:double.infinity,child:FilledButton.icon(onPressed:creating?null:()async{
          final pct=int.tryParse(discount.text.trim()),max=int.tryParse(limit.text.trim());
          if(code.text.trim().length<4||pct==null||max==null){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('راجع الكود ونسبة الخصم وحد الاستخدام'))));return;}
          setSheet(()=>creating=true);
          try{await Api.request('/api/admin/coupons',method:'POST',body:{'code':code.text.trim(),'discount_percent':pct,'max_uses':max},cookie:widget.cookie);code.clear();await refresh(setSheet);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم إنشاء الكوبون'))));}
          catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
          if(ctx.mounted)setSheet(()=>creating=false);
        },icon:creating?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.add),label:Text(_ui('إنشاء كوبون')))),
        const Divider(height:24),
        Expanded(child:loading?const Center(child:CircularProgressIndicator()):coupons.isEmpty?Center(child:Text(_ui('لا توجد كوبونات حتى الآن'))):ListView(children:coupons.map((raw){final c=Map<String,dynamic>.from(raw as Map);final used=int.tryParse('${c['used_count']??0}')??0,reserved=int.tryParse('${c['reserved_count']??0}')??0;return Card(child:ListTile(leading:const Icon(Icons.local_offer_outlined,color:Color(0xFFD6AE6D)),title:Text('${c['code']} · ${c['discount_percent']}%'),subtitle:Text('${_ui('استخدام')} $used / ${c['max_uses']} · ${_ui('محجوز')} $reserved'),trailing:Switch(value:c['is_active']==1||c['is_active']==true,onChanged:(v)async{try{await Api.request('/api/admin/coupons',method:'PATCH',body:{'id':c['id'],'is_active':v},cookie:widget.cookie);await refresh(setSheet);}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}})));}).toList())),
      ]))));
    }));
    code.dispose();discount.dispose();limit.dispose();
  }
  Widget _websiteSeasonalSettings()=>FutureBuilder<Map<String,dynamic>>(
    future:Api.request('/api/admin/settings',cookie:widget.cookie),
    builder:(context,snapshot){
      if(snapshot.connectionState==ConnectionState.waiting)return const Card(child:Padding(padding:EdgeInsets.all(18),child:Center(child:CircularProgressIndicator())));
      if(snapshot.hasError)return Card(child:ListTile(leading:const Icon(Icons.cloud_off_outlined),title:Text(_tx('تعذر تحميل ثيمات الموقع','Could not load website themes')),subtitle:Text(snapshot.error.toString()),trailing:IconButton(icon:const Icon(Icons.refresh),onPressed:()=>setState((){}))));
      final settings=Map<String,dynamic>.from(snapshot.data?['settings'] as Map? ?? {});
      bool enabled=settings['seasonal_theme_enabled']?.toString()!='0';
      bool offerEnabled=settings['seasonal_offer_enabled']?.toString()!='0';
      String selected=(settings['seasonal_theme']??'christmas').toString();
      String offerTitle=(settings['seasonal_offer_title']??'عروض الكريسماس من BAYNZO 🎄').toString();
      String offerText=(settings['seasonal_offer_text']??'من 25 إلى 29 ديسمبر: عروض خاصة، ومعاها أول 30 يومًا مجانًا لتجربة متجرك.').toString();
      const themes=<Map<String,String>>[
        {'id':'none','ar':'بدون ثيم · الوضع الطبيعي','en':'No theme · Original site'},
        {'id':'christmas','ar':'الكريسماس 🎄','en':'Christmas 🎄'},
        {'id':'new_year','ar':'رأس السنة ✨','en':'New Year ✨'},
        {'id':'valentines','ar':'عيد الحب 💗','en':"Valentine's Day 💗"},
        {'id':'ramadan','ar':'رمضان 🌙','en':'Ramadan 🌙'},
        {'id':'eid_fitr','ar':'عيد الفطر 🌙','en':'Eid al-Fitr 🌙'},
        {'id':'eid_adha','ar':'عيد الأضحى ✨','en':'Eid al-Adha ✨'},
        {'id':'mothers_day','ar':'عيد الأم 🌷','en':"Mother's Day 🌷"},
        {'id':'summer','ar':'الصيف ☀️','en':'Summer ☀️'},
        {'id':'back_to_school','ar':'العودة للمدارس 📚','en':'Back to school 📚'},
        {'id':'black_friday','ar':'Black Friday ⚡','en':'Black Friday ⚡'},
      ];
      bool saving=false;
      return StatefulBuilder(builder:(ctx,setCard)=>Card(
        child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
          Row(children:[Icon(Icons.auto_awesome,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),const SizedBox(width:9),Expanded(child:Text(_tx('مواسم الموقع والعروض','Website seasons & offers'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)))]),
          const SizedBox(height:5),
          Text(_tx('الثيمات دي بتظهر على الموقع والمتاجر العامة فقط، ومش بتغيّر شكل تطبيق الإدارة. الحركة خفيفة وسلسة.','These themes affect the public website and storefronts only, never the admin app. Motion is subtle and smooth.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
          const SizedBox(height:12),
          SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('تفعيل أجواء الموسم على الموقع','Enable seasonal effects on website')),subtitle:Text(_tx('تقدر توقفها وترجع الموقع لشكله الطبيعي في أي وقت.','Turn this off to restore the original website appearance.')),value:enabled,onChanged:(v)=>setCard(()=>enabled=v)),
          DropdownButtonFormField<String>(
            initialValue:themes.any((x)=>x['id']==selected)?selected:'christmas',
            decoration:InputDecoration(labelText:_tx('اختار المناسبة','Choose an occasion')),
            items:themes.map((x)=>DropdownMenuItem<String>(value:x['id'],child:Text(english?x['en']!:x['ar']!))).toList(),
            onChanged:(v)=>setCard(()=>selected=v??'none'),
          ),
          const SizedBox(height:8),
          SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('إظهار شريط العروض على الموقع','Show promotional banner on website')),subtitle:Text(_tx('يظهر في الصفحة الرئيسية وصفحات المتاجر، ويتلوّن تلقائيًا حسب الثيم المختار.','Appears on the landing page and storefronts, styled to match the selected theme.')),value:offerEnabled,onChanged:(v)=>setCard(()=>offerEnabled=v)),
          TextFormField(initialValue:offerTitle,maxLength:100,decoration:InputDecoration(labelText:_tx('عنوان العرض','Offer headline')),onChanged:(v)=>offerTitle=v),
          const SizedBox(height:8),
          TextFormField(initialValue:offerText,maxLength:240,minLines:2,maxLines:3,decoration:InputDecoration(labelText:_tx('تفاصيل العرض','Offer details')),onChanged:(v)=>offerText=v),
          const SizedBox(height:12),
          SizedBox(width:double.infinity,child:FilledButton.icon(
            onPressed:saving?null:()async{
              setCard(()=>saving=true);
              try{
                await Api.request('/api/admin/settings',method:'PATCH',cookie:widget.cookie,body:{
                  'seasonal_theme_enabled':enabled,
                  'seasonal_theme':selected,
                  'seasonal_offer_enabled':offerEnabled,
                  'seasonal_offer_title':offerTitle.trim(),
                  'seasonal_offer_text':offerText.trim(),
                });
                if(ctx.mounted)ScaffoldMessenger.of(ctx).showSnackBar(SnackBar(content:Text(_tx('تم تحديث ثيمات وعروض الموقع. افتح الموقع أو حدّثه لمشاهدة التغيير.','Website themes and offers saved. Refresh the website to see the changes.'))));
              }catch(e){
                if(ctx.mounted)ScaffoldMessenger.of(ctx).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));
              }
              if(ctx.mounted)setCard(()=>saving=false);
            },
            icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.save_outlined),
            label:Text(_tx('حفظ إعدادات الموقع','Save website settings')),
          )),
        ])),
      ));
    },
  );

  Widget _settings()=>ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('إعدادات التطبيق','App settings'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:6),
    Text(_tx('خصص شكل BAYNZO ADMIN من مكان واحد. الاختيارات محفوظة على هذا الجهاز.','Customize BAYNZO ADMIN in one place. Your choices are saved on this device.'),style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:16),
    _websiteSeasonalSettings(),
    const SizedBox(height:12),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.palette_outlined),SizedBox(width:9),Text(_tx('اختيار الثيم','Choose theme'),style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),Text(_tx('6 ثيمات مختلفة مع معاينة مباشرة.','Six themes with live preview.'),style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:8,runSpacing:8,children:[for(var i=0;i<themePresets.length;i++)ChoiceChip(label:Text(_themeLabel(themePresets[i])),selected:selectedThemeIndex.value==i,avatar:CircleAvatar(radius:7,backgroundColor:themePresets[i].accent),onSelected:(_)=>_saveTheme(i))]),
    ]))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.nights_stay_outlined,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),const SizedBox(width:9),Text(_tx('أجواء الخلفية السينمائية','Cinematic background effects'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),Text(_tx('تحكم مستقل في المطر والخفافيش والبرق، مع خيارات للحركة والأداء.','Control rain, bats and lightning independently, with motion and performance options.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:12),
      Text(_tx('اختيار خلفية متحركة','Choose an animated background'),style:const TextStyle(fontWeight:FontWeight.w800)),
      const SizedBox(height:7),
      ValueListenableBuilder<int>(valueListenable:selectedBackdropScene,builder:(context,value,_){
        const arabic=['المدينة الأصلية','القصر القوطي','الغابة المسكونة','المدينة السيبرانية','الشفق فوق الجبال','بحر منتصف الليل','كثبان القمر','المجرة','أسطح ممطرة','الآثار المتوهجة','مدينة الضباب'];
        const english=['Original city','Gothic castle','Haunted forest','Cyber city','Mountain aurora','Midnight ocean','Moonlit dunes','Galaxy','Rainy rooftops','Ember ruins','Fog city'];
        return Wrap(spacing:7,runSpacing:7,children:[for(var i=0;i<arabic.length;i++)ChoiceChip(label:Text(_tx(arabic[i],english[i])),selected:value==i,onSelected:(_)=>_saveBackdropScene(i))]);
      }),

      const SizedBox(height:10),
      OutlinedButton.icon(onPressed:_pickCustomBackdrop,icon:const Icon(Icons.wallpaper_outlined),label:Text(_tx('اختيار خلفية من الجهاز','Choose a background from this device'))),
      ValueListenableBuilder<String?>(valueListenable:customBackdropPath,builder:(context,path,_)=>
        path==null?Text(_tx('الخلفية الافتراضية قيد الاستخدام.','Using the built-in background.'),style:const TextStyle(color:Colors.white54,fontSize:11)):
        Row(children:[Expanded(child:Text(_tx('خلفية مخصصة نشطة (تدعم GIF المتحرك)','Custom background active (animated GIF supported)'),style:const TextStyle(color:Colors.white70,fontSize:11))),TextButton(onPressed:_clearCustomBackdrop,child:Text(_tx('إزالة','Clear')))])),

      ValueListenableBuilder<bool>(valueListenable:backdropRainEnabled,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('المطر المائل','Slanted rain')),value:v,onChanged:(x)=>_saveBackdropOption(backdropRainEnabled,'backdrop_rain',x))),
      ValueListenableBuilder<bool>(valueListenable:backdropBatsEnabled,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('الخفافيش المتحركة','Animated bats')),value:v,onChanged:(x)=>_saveBackdropOption(backdropBatsEnabled,'backdrop_bats',x))),
      ValueListenableBuilder<bool>(valueListenable:backdropLightningEnabled,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('ضربات البرق','Lightning flashes')),value:v,onChanged:(x)=>_saveBackdropOption(backdropLightningEnabled,'backdrop_lightning',x))),
      const SizedBox(height:8),
      ValueListenableBuilder<double>(valueListenable:backdropBatSpeed,builder:(c,v,_)=>Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Row(children:[Expanded(child:Text(_tx('سرعة الخفافيش','Bat speed'))),Text('${v.toStringAsFixed(1)}×')]),
        Slider(value:v,min:.35,max:2.5,divisions:43,onChanged:(x)=>_saveBackdropSpeed(backdropBatSpeed,'backdrop_bat_speed',x)),
      ])),
      ValueListenableBuilder<double>(valueListenable:backdropRainSpeed,builder:(c,v,_)=>Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Row(children:[Expanded(child:Text(_tx('سرعة المطر','Rain speed'))),Text('${v.toStringAsFixed(1)}×')]),
        Slider(value:v,min:.35,max:2.5,divisions:43,onChanged:(x)=>_saveBackdropSpeed(backdropRainSpeed,'backdrop_rain_speed',x)),
      ])),
      const Divider(height:12),
      ValueListenableBuilder<bool>(valueListenable:backdropReducedMotion,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('تقليل الحركة والوميض','Reduce motion and flashes')),subtitle:Text(_tx('إيقاف حركة المطر والخفافيش والبرق.','Stop animated rain, bats and lightning.')),value:v,onChanged:(x)=>_saveBackdropOption(backdropReducedMotion,'backdrop_reduced_motion',x))),
      ValueListenableBuilder<bool>(valueListenable:backdropAdaptivePerformance,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('توفير الأداء','Performance saver')),subtitle:Text(_tx('شغّل الخيار عند الحاجة لتقليل كثافة المؤثرات وتخفيف الحمل، وأوقفه للعودة للجودة الكاملة.','Turn this on when you want fewer effects and lower device load; turn it off for full effects.')),value:v,onChanged:(x)=>_saveBackdropOption(backdropAdaptivePerformance,'backdrop_adaptive',x))),
    ]))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:ValueListenableBuilder<double>(valueListenable:selectedSurfaceOpacity,builder:(ctx,opacity,_){
      final preset=themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()];
      return Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Row(children:[const Icon(Icons.opacity),const SizedBox(width:9),Expanded(child:Text(_tx('شفافية الواجهة','Interface transparency'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold))),Text('${(opacity*100).round()}%',style:TextStyle(color:preset.accent,fontWeight:FontWeight.w900))]),
        const SizedBox(height:5),Text(_tx('اسحب المؤشر وشاهد المعاينة تتغير لحظيًا قبل حفظ الدرجة.','Drag the slider and preview the transparency live.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
        Slider(value:opacity,min:.35,max:.96,divisions:61,label:'${(opacity*100).round()}%',onChanged:_saveSurfaceOpacity),
        const SizedBox(height:6),
        Container(height:104,width:double.infinity,decoration:BoxDecoration(borderRadius:BorderRadius.circular(17),gradient:LinearGradient(colors:[preset.background,Color.lerp(preset.background,preset.accent,.24)!,preset.background],begin:Alignment.topLeft,end:Alignment.bottomRight),border:Border.all(color:preset.accent.withValues(alpha:.35))),child:Center(child:Container(width:230,padding:const EdgeInsets.all(14),decoration:BoxDecoration(color:preset.surface.withValues(alpha:opacity),borderRadius:BorderRadius.circular(14),border:Border.all(color:preset.accent.withValues(alpha:.7)),boxShadow:[BoxShadow(color:preset.accent.withValues(alpha:.13),blurRadius:18)]),child:Text(_tx('معاينة شفافية المربعات','Panel transparency preview'),textAlign:TextAlign.center,style:const TextStyle(fontWeight:FontWeight.w800))))),
      ]);
    }))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.interests_outlined),SizedBox(width:9),Text(_tx('اختيار أيقونة الواجهة','Choose app icon'),style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),Text(_tx('اختار الرمز اللي يظهر داخل التطبيق بجوار اسمه.','Choose the emblem shown beside the app name.'),style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:10,runSpacing:10,children:[for(var i=0;i<emblemIcons.length;i++)ChoiceChip(label:Icon(emblemIcons[i]),selected:selectedEmblemIndex.value==i,onSelected:(_)=>_saveEmblem(i))]),
    ]))),

        Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[const Icon(Icons.volume_up_outlined),const SizedBox(width:9),Expanded(child:Text(_ui('التحكم في الأصوات'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold))),IconButton(tooltip:_ui('استعادة الافتراضي'),onPressed:_restoreDefaultSoundLevels,icon:const Icon(Icons.restart_alt))]),
      Text(_ui('تحكم مستقل في مستوى كل مؤثر صوتي، والتغييرات محفوظة على الجهاز.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
      _soundSlider(_ui('صوت الضغط على أيقونات القائمة'),_menuClickVolume,'sound_menu_click'),
      _soundSlider(_ui('صوت النجاح والتأكيد'),_successFeedbackVolume,'sound_success'),
      _soundSlider(_ui('صوت الخطأ والتنبيه'),_errorFeedbackVolume,'sound_error'),
      _soundSlider(_ui('صوت الإشعارات'),_notificationVolume,'sound_notification'),
    ]))),
    Card(child:ListTile(leading:const Icon(Icons.tune,color:Color(0xFFD6AE6D)),title:Text(_ui('إدارة الباقات ووسائل الدفع')),subtitle:Text(_ui('الأسعار والخصومات ومميزات كل باقة وطرق الدفع وتفعيلها')),trailing:const Icon(Icons.chevron_right),onTap:_showPlatformControls)),
    Card(child:ListTile(leading:const Icon(Icons.confirmation_number_outlined,color:Color(0xFFD6AE6D)),title:Text(_ui('إدارة كوبونات الخصم')),subtitle:Text(_ui('إنشاء أكواد خصم وتحديد النسبة وعدد مرات الاستخدام')),trailing:const Icon(Icons.chevron_right),onTap:_showCoupons)),
    Card(child:ListTile(leading:const Icon(Icons.telegram,color:Color(0xFF55B9E8)),title:Text(_tx('ربط بوت تيليجرام','Connect Telegram bot')),subtitle:Text(_tx('إدخال التوكن والتحقق من الاتصال وإدارة Webhook','Enter token, verify connection and manage webhook')),trailing:const Icon(Icons.chevron_right),onTap:_showTelegramSettings)),
    Card(child:ListTile(leading:const Icon(Icons.history,color:Color(0xFFD6AE6D)),title:Text(_tx('سجل نشاط الإدارة','Admin activity log')),subtitle:Text(_tx('مراجعة تغييرات الباقات والكوبونات والإعدادات والمكالمات','Review plan, coupon, settings and call-permission changes')),trailing:const Icon(Icons.chevron_right),onTap:_showAuditLog)),
    Card(child:ListTile(leading:Icon(Icons.auto_awesome,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),title:Text(_tx('الأتمتة الذكية','Automation rules')),subtitle:Text(_tx('الترحيب بالعملاء وتنبيهات الاشتراك وردود الدعم','Welcome messages, subscription reminders and support updates')),trailing:const Icon(Icons.chevron_right),onTap:_showAutomationRules)),
    Card(child:ListTile(leading:Icon(Icons.health_and_safety_outlined,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),title:Text(_tx('حالة الخدمة والصيانة','Service status & maintenance')),subtitle:Text(_tx('إظهار تنبيه حالة المنصة للعملاء','Show platform status notices to customers')),trailing:const Icon(Icons.chevron_right),onTap:_showServiceStatus)),
    Card(child:ListTile(leading:Icon(Icons.monitor_heart_outlined,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),title:Text(_tx('مراقبة صحة النظام','System health monitor')),subtitle:Text(_tx('فحص اتصال خدمات الإدارة وزمن استجابتها','Check admin service connectivity and response time')),trailing:const Icon(Icons.chevron_right),onTap:_showSystemHealth)),
 
    Card(child:ListTile(leading:const Icon(Icons.translate),title:Text(_tx('لغة التطبيق','App language')),subtitle:Text(english?'English':'العربية'),trailing:const Icon(Icons.swap_horiz),onTap:_toggleLanguage)),
     Card(child:ListTile(leading:const Icon(Icons.link),title:Text(_tx('موقع العملاء الرئيسي','Main customer website')),subtitle:const Text(apiBase),trailing:const Icon(Icons.open_in_new),onTap:()=>launchUrl(Uri.parse(apiBase)))),
    Card(child:ListTile(leading:const Icon(Icons.phonelink_lock),title:Text(_tx('قفل التطبيق برقم PIN','Lock app with PIN')),subtitle:Text(_tx('اختيار 4 أو 6 أو 8 أرقام','Choose 4, 6, or 8 digits')),onTap:_setPin)),
    Card(child:ListTile(leading:const Icon(Icons.devices),title:Text(_tx('الأجهزة المسجل منها الدخول','Signed-in devices')),subtitle:Text('${devices.length} جهاز مسجل'),trailing:const Icon(Icons.chevron_right),onTap:_showDevices)),
    Card(child:ListTile(leading:const Icon(Icons.history),title:Text(_tx('سجل تسجيلات الدخول','Login history')),subtitle:Text(_tx('عرض آخر نشاط دخول للإدارة','View recent admin sign-in activity')),onTap:_showLoginEvents)),
    Card(child:ListTile(leading:const Icon(Icons.notifications_active_outlined),title:Text(_tx('الإشعارات','Notifications')),subtitle:Text(_ui('الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.')))),
    Card(child:ListTile(
      leading:Icon(updateAvailable?Icons.system_update_alt:Icons.verified_outlined,color:updateAvailable?Colors.lightGreenAccent:Colors.white70),
      title:Text(updateAvailable?_ui('يتوفر تحديث جديد'):_ui('فحص تحديثات التطبيق')),
      subtitle:Text(updateChecking?_ui('جاري فحص الإصدار...'):updateAvailable?'${_ui('يتوفر الإصدار ')}${updateVersion??''} · ${_ui('اضغط لعرض طريقة التحديث')}':_ui('التطبيق محدث إلى آخر إصدار.')),
      trailing:FilledButton.tonal(onPressed:updateChecking?null:()=>updateAvailable?openAppUpdate():checkForAppUpdate(),child:Text(updateAvailable?_ui('تحديث'):_ui('فحص'))),
      onTap:updateAvailable?openAppUpdate:()=>checkForAppUpdate(),
    )),
    const SizedBox(height:12),OutlinedButton.icon(onPressed:widget.onLogout,icon:const Icon(Icons.logout),label:Text(_tx('تسجيل الخروج','Sign out'))),
    const SizedBox(height:18),
    Center(child:Text('BAYNZO ADMIN · v$appVersion',style:TextStyle(color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent.withValues(alpha:.72),fontSize:11,fontWeight:FontWeight.w700,letterSpacing:.5)))
  ]);
  Future<void> _saveBackdropSpeed(ValueNotifier<double> target,String key,double value) async {
    final speed=value.clamp(.35,2.5).toDouble();
    target.value=speed;
    await storage.write(key:key,value:speed.toStringAsFixed(2));
  }
  Future<void> _saveTheme(int index) async {selectedThemeIndex.value=index;await storage.write(key:'app_theme_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _saveEmblem(int index) async {selectedEmblemIndex.value=index;await storage.write(key:'app_emblem_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _showDevices() async {
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(sheet)=>StatefulBuilder(builder:(context,setSheet)=>SafeArea(child:Padding(padding:const EdgeInsets.all(16),child:Column(mainAxisSize:MainAxisSize.min,children:[
      Text(_ui('الأجهزة المسجل منها الدخول'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.bold)),const SizedBox(height:12),
      if(devices.isEmpty)Text(_tx('لا توجد أجهزة مسجلة','No registered devices')),
      ...devices.map((d)=>ListTile(leading:const Icon(Icons.devices),title:Text(d['device_name']?.toString()??_ui('جهاز')),subtitle:Text('${d['platform']??''} · ${_ui('آخر نشاط:')} ${d['last_seen_at']??''}'),trailing:IconButton(icon:const Icon(Icons.logout,color:Colors.redAccent),onPressed:()async{try{await Api.request('/api/admin/devices/${Uri.encodeComponent(d['device_id'].toString())}',method:'DELETE',cookie:widget.cookie);devices.remove(d);setSheet((){});}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}}))),
      const SizedBox(height:8),TextButton(onPressed:()=>Navigator.pop(sheet),child:Text(_ui('إغلاق')))
    ])))));
  }
  Future<void> _showLoginEvents() async {
    try {
      final result=await Api.request('/api/admin/login-events',cookie:widget.cookie);
      final events=(result['events'] as List?)??[];
      if(!mounted)return;
      await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(c)=>SafeArea(child:ListView(padding:const EdgeInsets.all(16),shrinkWrap:true,children:[
        Text(_ui('سجل تسجيلات الدخول'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.bold)),
        if(events.isEmpty)Text(_tx('لا توجد تسجيلات دخول مسجلة','No login records')),
        ...events.map((e)=>ListTile(leading:const Icon(Icons.login),title:Text(e['email']?.toString()??''),subtitle:Text('${e['device_name']??''} · ${e['platform']??''} · ${e['created_at']??''}')))
      ])));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}
  }
  Future<void> _setPin() async {
    final length=await showModalBottomSheet<int>(context:context,builder:(c)=>SafeArea(child:Column(mainAxisSize:MainAxisSize.min,children:[for(final n in [4,6,8])ListTile(title:Text('$n ${_ui('أرقام')}'),onTap:()=>Navigator.pop(c,n)),ListTile(title:Text(_ui('إلغاء القفل')),onTap:()=>Navigator.pop(c,0))])));
    if(!mounted)return;
    if(length==null)return;
    if(length==0){await storage.delete(key:'app_pin');if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم إيقاف PIN'))));return;}
    final ctrl=TextEditingController();
    final pin=await showDialog<String>(context:context,builder:(c)=>AlertDialog(title:Text('${_ui('إنشاء PIN من ')}$length ${_ui('أرقام')}'),content:TextField(controller:ctrl,keyboardType:TextInputType.number,maxLength:length,obscureText:true,decoration:const InputDecoration(hintText:'PIN')),actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_ui('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,ctrl.text),child:Text(_ui('حفظ')))]));
    if(pin!=null&&RegExp(r'^[0-9]{' + length.toString() + r'}$').hasMatch(pin)){await storage.write(key:'app_pin',value:pin);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم حفظ PIN بأمان على الجهاز'))));}
  }
}

class SubscriptionEditorPage extends StatefulWidget {
  final Map<String,dynamic> store;
  final String cookie;
  final bool english;
  const SubscriptionEditorPage({super.key,required this.store,required this.cookie,required this.english});
  @override State<SubscriptionEditorPage> createState()=>_SubscriptionEditorPageState();
}
class _SubscriptionEditorPageState extends State<SubscriptionEditorPage> {
  late DateTime start,end;
  late TextEditingController durationController;
  late String cycle;
  bool saving=false;
  @override void initState(){
    super.initState();
    final now=DateTime.now();
    final rawStart=_readDateTime(widget.store['subscription_started_at']);
    final rawEnd=_readDateTime(widget.store['subscription_ends_at']);
    start=rawStart==null?DateTime(now.year,now.month,now.day):DateTime(rawStart.year,rawStart.month,rawStart.day);
    end=rawEnd==null?start.add(const Duration(days:30)):DateTime(rawEnd.year,rawEnd.month,rawEnd.day);
    if(!end.isAfter(start))end=start.add(const Duration(days:30));
    cycle=widget.store['subscription_cycle']=='yearly'?'yearly':'monthly';
    final elapsedDays=rawStart!=null&&rawEnd!=null&&rawEnd.isAfter(rawStart)?(rawEnd.difference(rawStart).inMilliseconds/Duration.millisecondsPerDay).ceil():end.difference(start).inDays;
    durationController=TextEditingController(text:'${elapsedDays.clamp(1,1825)}');
  }
  DateTime? _readDateTime(dynamic value){
    final ms=int.tryParse(value?.toString()??'');
    if(ms==null||ms<=0)return null;
    return DateTime.fromMillisecondsSinceEpoch(ms);
  }
  String _fmt(DateTime d)=>'${d.day.toString().padLeft(2,'0')}/${d.month.toString().padLeft(2,'0')}/${d.year}';
  void _syncEndFromDuration(){
    final days=int.tryParse(durationController.text);
    if(days==null||days<1||days>1825)return;
    setState(()=>end=DateTime(start.year,start.month,start.day).add(Duration(days:days-1,hours:23,minutes:59,seconds:59)));
  }
  Future<void> _pickStart() async {
    final picked=await showDatePicker(context:context,initialDate:start,firstDate:DateTime(2000),lastDate:DateTime(2100));
    if(picked==null)return;
    setState(()=>start=picked);
    _syncEndFromDuration();
  }
  Future<void> _pickEnd() async {
    final picked=await showDatePicker(context:context,initialDate:end.isBefore(start)?start:end,firstDate:start,lastDate:DateTime(2100));
    if(picked==null)return;
    setState((){
      end=DateTime(picked.year,picked.month,picked.day,23,59,59);
      durationController.text='${end.difference(DateTime(start.year,start.month,start.day)).inDays+1}';
    });
  }
  void _setCycle(String value){
    final months=value=='yearly'?12:1;
    final targetMonth=DateTime(start.year,start.month+months,1);
    final lastDay=DateTime(targetMonth.year,targetMonth.month+1,0).day;
    final anniversary=DateTime(targetMonth.year,targetMonth.month,start.day>lastDay?lastDay:start.day);
    final nextEnd=anniversary.subtract(const Duration(seconds:1));
    setState((){
      cycle=value;
      end=nextEnd;
      durationController.text='${nextEnd.difference(DateTime(start.year,start.month,start.day)).inDays+1}';
    });
  }
  Future<void> _save() async {
    if(saving)return;
    final days=int.tryParse(durationController.text);
    if(days==null||days<1||days>1825||!end.isAfter(start)){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('راجع مدة الاشتراك والتواريخ','Check the subscription duration and dates'))));
      return;
    }
    setState(()=>saving=true);
    try{
      await Api.request('/api/admin/${Uri.encodeComponent(widget.store['store_id'].toString())}',method:'PATCH',cookie:widget.cookie,body:{
        'subscription_started_at':DateTime(start.year,start.month,start.day).millisecondsSinceEpoch,
        'subscription_ends_at':DateTime(end.year,end.month,end.day,23,59,59).millisecondsSinceEpoch,
        'subscription_cycle':cycle,
        'reactivate':true,
      });
      if(mounted)Navigator.of(context).pop(true);
    }catch(e){
      if(mounted){
        setState(()=>saving=false);
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));
      }
    }
  }
  String _tx(String ar,String en)=>widget.english?en:ar;
  @override void dispose(){durationController.dispose();super.dispose();}
  @override Widget build(BuildContext context){
    final accent=themePresets[selectedThemeIndex.value].accent;
    return Directionality(textDirection:widget.english?TextDirection.ltr:TextDirection.rtl,child:Scaffold(
      appBar:AppBar(title:Text(_tx('إدارة مدة الاشتراك','Subscription term management'))),
      body:SafeArea(child:ListView(padding:const EdgeInsets.all(18),children:[
        Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
          Text(widget.store['store_name']?.toString()??_tx('المتجر','Store'),style:const TextStyle(fontSize:19,fontWeight:FontWeight.w900)),
          Text(widget.store['owner_email']?.toString()??'',style:const TextStyle(color:Colors.white60)),
          const SizedBox(height:16),
          Text(_tx('نوع الاشتراك','Billing cycle'),style:const TextStyle(color:Colors.white70)),
          const SizedBox(height:8),
          SegmentedButton<String>(segments:[
            ButtonSegment(value:'monthly',label:Text(_tx('شهري','Monthly')),icon:const Icon(Icons.calendar_view_month)),
            ButtonSegment(value:'yearly',label:Text(_tx('سنوي','Yearly')),icon:const Icon(Icons.calendar_month)),
          ],selected:{cycle},onSelectionChanged:(v)=>_setCycle(v.first)),
          const SizedBox(height:18),
          ListTile(contentPadding:EdgeInsets.zero,leading:Icon(Icons.event_available,color:accent),title:Text(_tx('بداية الاشتراك','Subscription start')),subtitle:Text(_fmt(start)),trailing:const Icon(Icons.edit_calendar),onTap:_pickStart),
          const Divider(),
          ListTile(contentPadding:EdgeInsets.zero,leading:Icon(Icons.event_busy,color:accent),title:Text(_tx('نهاية الاشتراك','Subscription end')),subtitle:Text(_fmt(end)),trailing:const Icon(Icons.edit_calendar),onTap:_pickEnd),
          const SizedBox(height:8),
          TextField(controller:durationController,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_tx('مدة الاشتراك بالأيام','Duration in days'),helperText:_tx('تعديل المدة يحدّث تاريخ الانتهاء تلقائيًا','Changing the duration recalculates the end date'),prefixIcon:const Icon(Icons.timelapse)),onChanged:(_)=>_syncEndFromDuration()),
          const SizedBox(height:12),
          Builder(builder:(context){
            final monthly=double.tryParse(widget.store['monthly_price_egp']?.toString()??'')??0;
            final billed=cycle=='yearly'?(monthly*12*0.7).round():monthly.round();
            return Container(padding:const EdgeInsets.all(12),decoration:BoxDecoration(color:accent.withValues(alpha:.10),borderRadius:BorderRadius.circular(12),border:Border.all(color:accent.withValues(alpha:.35))),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
              Text(_tx('قيمة الاشتراك حسب النوع المختار','Subscription amount for selected cycle'),style:const TextStyle(fontWeight:FontWeight.w700)),
              const SizedBox(height:5),
              Text(cycle=='yearly'?_tx('خصم 30% مطبق على إجمالي 12 شهرًا','30% discount applied to the 12-month total'):_tx('السعر الشهري دون خصم سنوي','Monthly price, no annual discount'),style:const TextStyle(color:Colors.white60,fontSize:12)),
              const SizedBox(height:5),
              Text('${billed.toString()} ${_tx('جنيه','EGP')}',style:TextStyle(fontSize:22,fontWeight:FontWeight.w900,color:accent)),
            ]));
          }),
        ]))),
        const SizedBox(height:12),
        FilledButton.icon(onPressed:saving?null:_save,icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.save_outlined),label:Text(saving?_tx('جاري الحفظ...','Saving...'):_tx('حفظ التعديلات','Save changes'))),
      ])),
    ));
  }
}
// Annual subscription editor: calendar-aware term selection and discounted price preview.
).hasMatch(expectedDigest)){
        throw Exception('UPDATE_CHECKSUM_MISSING: بصمة ملف التحديث غير موجودة أو غير صالحة.');
      }
      final actualDigest=(await sha256.bind(archive.openRead()).first).toString().toLowerCase();
      if(actualDigest!=expectedDigest){
        throw Exception('UPDATE_CHECKSUM_MISMATCH: بصمة ملف التحديث لا تطابق الإصدار المنشور.');
      }
      if(mounted&&Navigator.of(context,rootNavigator:true).canPop())Navigator.of(context,rootNavigator:true).pop();
      await progressDialog;
      if(!mounted)return;

      final sizeMb=(downloadedLength/1048576).toStringAsFixed(1);
      final installNow=await showDialog<bool>(
        context:context,barrierDismissible:false,
        builder:(dialogContext)=>AlertDialog(
          title:Row(children:[const Icon(Icons.verified_rounded,color:Colors.lightGreenAccent,size:28),const SizedBox(width:10),Expanded(child:Text(_tx('الملفات جاهزة للتثبيت','Files ready to install')))]),
          content:Text('${_tx('تم تنزيل ملفات الإصدار','Version files downloaded')} ${updateVersion??''} ($sizeMb MB).\n\n${_tx('التطبيق لم يُغلق حتى الآن. اضغط بدء التثبيت عندما تكون جاهزًا.','The app is still open. Choose Install now when you are ready.')}'),
          actions:[
            TextButton(onPressed:()=>Navigator.pop(dialogContext,false),child:Text(_tx('تأجيل','Later'))),
            FilledButton.icon(onPressed:()=>Navigator.pop(dialogContext,true),icon:const Icon(Icons.system_update_alt),label:Text(_tx('بدء التثبيت','Install now'))),
          ],
        ),
      );
      if(installNow!=true){
        await temp.delete(recursive:true);
        if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم تجهيز التحديث ويمكنك تثبيته لاحقًا.','The update is ready and can be installed later.'))));
        return;
      }

      final installDir=File(Platform.resolvedExecutable).parent.path;
      final exeName=Platform.resolvedExecutable.split(Platform.pathSeparator).last;
      final script=File('${temp.path}\\install-update.ps1');
      final statusPath=_updateStatusPath;
      final installerScriptText=await rootBundle.loadString('assets/install-update.ps1');
      // Windows PowerShell 5.1 reliably reads UTF-16LE scripts with a BOM.
      // Writing UTF-8 without a BOM can be decoded using the active ANSI code page.
      final installerScriptBytes=BytesBuilder(copy:false)..add([0xFF,0xFE]);
      for(final unit in installerScriptText.codeUnits){
        installerScriptBytes.add([unit&0xFF,(unit>>8)&0xFF]);
      }
      final expectedInstallerBytes=installerScriptBytes.takeBytes();
      await script.writeAsBytes(expectedInstallerBytes,flush:true);
      final actualInstallerBytes=await script.readAsBytes();
      // Compare each byte at its actual offset; byte values are not array indices.
      final installerBytesMatch =
          actualInstallerBytes.length == expectedInstallerBytes.length &&
          expectedInstallerBytes.asMap().entries.every(
            (entry) => actualInstallerBytes[entry.key] == entry.value,
          );
      if (!installerBytesMatch) {
        throw Exception('INSTALLER_SCRIPT_WRITE_MISMATCH: تعذر التحقق من سلامة ملف التثبيت بعد كتابته.');
      }
      final readyFile=File('${temp.path}\\installer-ready.flag');
      final logFile=File('${temp.path}\\installer.log');
      await logFile.writeAsString('[DART] Preparing installer process.\r\n',flush:true);
      final windowsRoot=Platform.environment['WINDIR']??r'C:\Windows';
      final powershellPath='$windowsRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
      if(!await File(powershellPath).exists()){
        throw Exception('POWERSHELL_NOT_FOUND: تعذر العثور على Windows PowerShell في المسار الافتراضي.');
      }
      final installer=await Process.start(powershellPath,[
        '-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',script.path,
        '-ProcessId',pid.toString(),'-Archive',archive.path,'-InstallDir',installDir,'-ExeName',exeName,
        '-WorkDir',temp.path,'-StatusPath',statusPath,'-Version',updateVersion??'','-Notes',updateNotes??'',
        '-ReadyPath',readyFile.path,'-LogPath',logFile.path
      ],workingDirectory:temp.path,mode:ProcessStartMode.normal);
      final stdoutBuffer=StringBuffer(),stderrBuffer=StringBuffer();
      installer.stdout.transform(utf8.decoder).listen(stdoutBuffer.write);
      installer.stderr.transform(utf8.decoder).listen(stderrBuffer.write);
      int? installerExitCode;
      unawaited(installer.exitCode.then((value){installerExitCode=value;}));
      if(installer.pid<=0)throw Exception('INSTALLER_START_FAILED: تعذر تشغيل أداة تثبيت التحديث.');
      await logFile.writeAsString('[DART] PowerShell started with PID ${installer.pid}.\r\n',mode:FileMode.append,flush:true);
      var installerReady=false;
      for(var attempt=0;attempt<75;attempt++){
        if(await readyFile.exists()){installerReady=true;break;}
        if(installerExitCode!=null)break;
        await Future<void>.delayed(const Duration(milliseconds:200));
      }
      if(!installerReady){
        final logDetail=await logFile.exists()?await logFile.readAsString().catchError((_)=>''):'';
        final diagnostics=[
          if(logDetail.trim().isNotEmpty)logDetail.trim(),
          if(stdoutBuffer.toString().trim().isNotEmpty)'STDOUT: ${stdoutBuffer.toString().trim()}',
          if(stderrBuffer.toString().trim().isNotEmpty)'STDERR: ${stderrBuffer.toString().trim()}',
          if(installerExitCode!=null)'PowerShell exit code: $installerExitCode',
          if(installerExitCode==null)'لم تظهر إشارة الجاهزية خلال 15 ثانية.'
        ].join('\n');
        throw Exception('INSTALLER_NOT_READY: تعذر تأكيد بدء أداة التثبيت. $diagnostics');
      }
      await logFile.writeAsString('[DART] Installer ready handshake received.\r\n',mode:FileMode.append,flush:true);
      exit(0);
    }catch(e){
      final message=e.toString().replaceFirst('Exception: ','');
      final code=message.startsWith('DOWNLOAD_HTTP_')||message.startsWith('DOWNLOAD_TOO_SMALL')||message.startsWith('DOWNLOAD_INVALID_ZIP')?'DOWNLOAD_FAILED':'UPDATE_PREPARATION_FAILED';
      if(mounted&&Navigator.of(context,rootNavigator:true).canPop())Navigator.of(context,rootNavigator:true).pop();
      await progressDialog;
      final logFile=File('${temp.path}\\installer.log');
      final logDetail=await logFile.exists()?await logFile.readAsString().catchError((_)=>''):'';
      await temp.delete(recursive:true).catchError((_)=>temp);
      await _showUpdateFailure(code,logDetail.isEmpty?message:'$message\n\n$logDetail');
    }
  }
  void _showDynamicIslandNotification(Map<String,dynamic> item){
    if(!mounted)return;_playNotification();_notificationOverlay?.remove();
    final accent=themePresets[selectedThemeIndex.value].accent,title=item['title']?.toString()??_tx('إشعار جديد','New notification');
    final subtitle=[item['store_name']?.toString()??'',item['detail']?.toString()??''].where((x)=>x.trim().isNotEmpty).join(' · ');
    late OverlayEntry entry;
    entry=OverlayEntry(builder:(overlayContext)=>Positioned(top:MediaQuery.paddingOf(overlayContext).top+8,left:0,right:0,child:Material(color:Colors.transparent,child:Center(child:_DynamicIslandToast(title:title,detail:subtitle.isEmpty?_tx('لديك نشاط جديد','You have a new update'):subtitle,icon:_notificationIcon(item['type']?.toString()??''),accent:accent,onDismiss:(){if(identical(_notificationOverlay,entry)){entry.remove();_notificationOverlay=null;}})))));
    _notificationOverlay=entry;Overlay.of(context,rootOverlay:true).insert(entry);
  }
  Future<void> _pollNotifications() async {
    try{
      final n=await Api.request('/api/admin/notifications',cookie:widget.cookie),chatResult=await Api.request('/api/admin/chat',cookie:widget.cookie);
      if(mounted)setState(()=>chats=(chatResult['chats'] as List?)??[]);
      final fresh=(n['notifications'] as List?)??[];
      if(!notificationsPrimed){seenNotificationIds.addAll(fresh.map((x)=>x['id'].toString()));notificationsPrimed=true;}
      else{final unseen=fresh.where((x)=>!seenNotificationIds.contains(x['id'].toString())).toList();seenNotificationIds.addAll(unseen.map((x)=>x['id'].toString()));if(unseen.isNotEmpty&&mounted){setState(()=>notifications=fresh);_showDynamicIslandNotification(Map<String,dynamic>.from(unseen.first as Map));}}
    }catch(_){}
  }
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
      final controls=await Api.request('/api/admin/settings',cookie:widget.cookie);
      final cp=await Api.request('/api/admin/call-permissions',cookie:widget.cookie);
      final ba=await Api.request('/api/admin/ban-appeals',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final ar=await Api.request('/api/admin/archived-accounts',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final tr=await Api.request('/api/admin/support-trash',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final insightData=await Api.request('/api/admin/insights',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final automationData=await Api.request('/api/admin/automation-rules',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final controlSettings=Map<String,dynamic>.from(controls['settings']??{});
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
      callPermissions=(cp['customers'] as List?)??[];
      banAppeals=(ba['appeals'] as List?)??[];
      archivedAccounts=(ar['archives'] as List?)??[];
      supportTrashTickets=(tr['tickets'] as List?)??[];
      supportTrashMessages=(tr['messages'] as List?)??[];
      automationSummary=Map<String,dynamic>.from(insightData['summary']??{});
      healthCustomers=(insightData['customers'] as List?)??[];
      slaTickets=(insightData['sla_tickets'] as List?)??[];
      automationRules=(automationData['rules'] as List?)??[];
      automationEvents=(automationData['events'] as List?)??[];
      chatAvailable=controlSettings['chat_availability']!='unavailable';
      voiceCallsEnabled=controlSettings['voice_calls_enabled']=='1'||controlSettings['voice_calls_enabled']==1||controlSettings['voice_calls_enabled']==true;
      videoCallsEnabled=controlSettings['video_calls_enabled']=='1'||controlSettings['video_calls_enabled']==1||controlSettings['video_calls_enabled']==true;
      if(!notificationsPrimed){seenNotificationIds.addAll(notifications.map((x)=>x['id'].toString()));notificationsPrimed=true;}
    }catch(e){error=e.toString().replaceFirst('Exception: ','');}
    if(mounted)setState(()=>busy=false);
  }
  Widget _pageTransition(Widget child,Animation<double> animation){
    final curved=CurvedAnimation(parent:animation,curve:Curves.easeOutCubic,reverseCurve:Curves.easeInCubic);
    return FadeTransition(opacity:curved,child:SlideTransition(
      position:Tween<Offset>(begin:const Offset(0,.035),end:Offset.zero).animate(curved),
      child:ScaleTransition(scale:Tween<double>(begin:.985,end:1).animate(curved),child:child),
    ));
  }
  @override Widget build(BuildContext context){
    final pages=[_overview(),_finance(),_chatInbox(),_requests(),_notifications(),_settings(),_automationHub()];
    return Directionality(textDirection:english?TextDirection.ltr:TextDirection.rtl,child:Scaffold(
      appBar:AppBar(title:Row(mainAxisSize:MainAxisSize.min,children:[Container(
  width:38,
  height:38,
  decoration:BoxDecoration(
    shape:BoxShape.circle,
    color:themePresets[selectedThemeIndex.value].surface,
    border:Border.all(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.65)),
  ),
  child:Stack(
    fit:StackFit.expand,
    children:[
      ClipOval(
        child:SvgPicture.asset('assets/baynzo-mark.svg',fit:BoxFit.contain),
      ),
      Positioned(
        right:0,
        bottom:0,
        child:Container(
          width:14,
          height:14,
          decoration:BoxDecoration(
            color:themePresets[selectedThemeIndex.value].surface,
            shape:BoxShape.circle,
            border:Border.all(color:themePresets[selectedThemeIndex.value].accent),
          ),
          child:Icon(
            emblemIcons[selectedEmblemIndex.value.clamp(0,emblemIcons.length-1).toInt()],
            size:9,
            color:themePresets[selectedThemeIndex.value].accent,
          ),
        ),
      ),
    ],
  ),
),const SizedBox(width:9),const Flexible(child:Text('BAYNZO ADMIN',overflow:TextOverflow.ellipsis,style:TextStyle(fontWeight:FontWeight.w900,letterSpacing:1.1)))]),actions:[IconButton(tooltip:_tx('محادثات العملاء','Customer chats'),onPressed:(){_playMenuClick();setState(()=>tab=2);},icon:Badge(isLabelVisible:chats.isNotEmpty,label:Text('${chats.length}'),child:const Icon(Icons.forum_outlined))),IconButton(tooltip:_tx('تغيير اللغة','Change language'),onPressed:_toggleLanguage,icon:Text(english?'ع':'EN',style:const TextStyle(fontWeight:FontWeight.w900))),if(updateAvailable)IconButton(tooltip:_tx('تحديث التطبيق متاح','App update available'),onPressed:openAppUpdate,icon:const Icon(Icons.system_update_alt,color:Colors.lightGreenAccent)),IconButton(tooltip:_tx('فحص تحديث التطبيق','Check for app updates'),onPressed:()=>checkForAppUpdate(),icon:const Icon(Icons.update)),IconButton(tooltip:_tx('الإعدادات','Settings'),onPressed:(){_playMenuClick();setState(()=>tab=5);},icon:const Icon(Icons.settings_outlined)),IconButton(tooltip:_tx('تحديث البيانات','Refresh data'),onPressed:load,icon:const Icon(Icons.refresh))]),
      body:SafeArea(child:LayoutBuilder(builder:(context,constraints){
        if(busy)return const Center(child:CircularProgressIndicator());
        if(error!=null)return Center(child:Padding(padding:const EdgeInsets.all(20),child:Text(error!,textAlign:TextAlign.center)));
        final content=AnimatedSwitcher(
          duration:const Duration(milliseconds:420),reverseDuration:const Duration(milliseconds:280),
          switchInCurve:Curves.easeOutCubic,switchOutCurve:Curves.easeInCubic,
          transitionBuilder:_pageTransition,
          child:Stack(key:ValueKey<int>(tab),children:[
            const Positioned.fill(child:_LightningBackdrop()),
            Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:1180),child:pages[tab])),
          ]),
        );
        if(constraints.maxWidth<900)return content;
        return Row(children:[
          NavigationRail(
            backgroundColor:themePresets[selectedThemeIndex.value].surface,
            selectedIndex:tab,
            onDestinationSelected:(v){_playMenuClick();setState(()=>tab=v);},
            labelType:NavigationRailLabelType.all,
            destinations:[
              NavigationRailDestination(icon:Icon(Icons.dashboard_outlined),label:Text(_tx('الرئيسية','Home'))),
              NavigationRailDestination(icon:Icon(Icons.insights_outlined),label:Text(_tx('التحليل','Analytics'))),
              NavigationRailDestination(icon:Icon(Icons.forum_outlined),label:Text(_tx('الشات','Chats'))),
              NavigationRailDestination(icon:Icon(Icons.receipt_long_outlined),label:Text(_tx('الطلبات','Requests'))),
              NavigationRailDestination(icon:Icon(Icons.notifications_outlined),label:Text(_tx('الإشعارات','Alerts'))),
              NavigationRailDestination(icon:Icon(Icons.settings_outlined),label:Text(_tx('الإعدادات','Settings'))),
              NavigationRailDestination(icon:Icon(Icons.auto_awesome_outlined),label:Text(_tx('الذكاء والأتمتة','Automation'))),
            ],
          ),
          const VerticalDivider(width:1),
          Expanded(child:content),
        ]);
      })),
      bottomNavigationBar:MediaQuery.of(context).size.width<900?NavigationBar(selectedIndex:tab,onDestinationSelected:(v){_playMenuClick();setState(()=>tab=v);},destinations:[
        NavigationDestination(icon:Icon(Icons.dashboard_outlined),label:_tx('الرئيسية','Home')),
        NavigationDestination(icon:Icon(Icons.insights_outlined),label:_tx('التحليل','Analytics')),
        NavigationDestination(icon:Icon(Icons.forum_outlined),label:_tx('الشات','Chats')),
        NavigationDestination(icon:Icon(Icons.receipt_long_outlined),label:_tx('الطلبات','Requests')),
        NavigationDestination(icon:Icon(Icons.notifications_outlined),label:_tx('الإشعارات','Alerts')),
        NavigationDestination(icon:Icon(Icons.settings_outlined),label:_tx('الإعدادات','Settings')),
        NavigationDestination(icon:Icon(Icons.auto_awesome_outlined),label:_tx('الذكاء','Automation')),
      ]):null,
    ));
  }

  String _money(dynamic value)=>(english?'EGP ':'ج.م ')+(double.tryParse(value?.toString()??'0')??0).toStringAsFixed(0);
  String _trend(dynamic value){final n=double.tryParse(value?.toString()??'');if(n==null)return _ui('لا توجد مقارنة');return (n>=0?'↑ ':'↓ ')+n.abs().toStringAsFixed(1)+'%';}
  Future<void> _saveAutomationRule(String key,bool enabled) async {
    final rules=automationRules.map((x)=>Map<String,dynamic>.from(x as Map)).map((x)=>x['key']==key?{...x,'enabled':enabled}:x).toList();
    try{
      await Api.request('/api/admin/automation-rules',method:'PATCH',body:{'rules':rules.map((x)=>{'key':x['key'],'enabled':x['enabled']==true}).toList()},cookie:widget.cookie);
      if(mounted)setState(()=>automationRules=rules);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم تحديث قاعدة التشغيل التلقائي','Automation rule updated'))));
      await load();
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Widget _automationHub(){
    final accent=themePresets[selectedThemeIndex.value].accent;
    Widget metric(String label,dynamic value,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>760?235:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:accent),const SizedBox(height:7),Text(label,style:const TextStyle(color:Colors.white60,fontSize:12)),Text(value?.toString()??'0',style:const TextStyle(fontSize:23,fontWeight:FontWeight.w900))]))));
    String riskLabel(dynamic v)=>v=='high'?_tx('مرتفع','High'):v=='medium'?_tx('متوسط','Medium'):_tx('منخفض','Low');
    return RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
      Row(children:[Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(_tx('الذكاء والأتمتة','Automation & intelligence'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.w900)),Text(_tx('متابعة صحة العملاء وتشغيل قواعد النظام تلقائيًا.','Customer health monitoring and automatic system rules.'),style:const TextStyle(color:Colors.white60,fontSize:12))])),IconButton(onPressed:load,icon:const Icon(Icons.refresh))]),
      const SizedBox(height:14),
      Wrap(spacing:10,runSpacing:10,children:[
        metric(_tx('العملاء النشطون','Active customers'),automationSummary['active'],Icons.verified_user_outlined),
        metric(_tx('عملاء عاليي المخاطر','High-risk customers'),automationSummary['high_risk'],Icons.warning_amber_rounded),
        metric(_tx('اشتراكات تنتهي خلال 30 يوم','Expiring in 30 days'),automationSummary['expiring_30d'],Icons.event_busy_outlined),
        metric(_tx('الإيراد الشهري المتكرر التقديري','Estimated monthly recurring revenue'),_money(automationSummary['estimated_mrr']),Icons.trending_up),
        metric(_tx('تجاوزات وقت استجابة الدعم','Support SLA breaches'),automationSummary['sla_breached'],Icons.timer_off_outlined),
        metric(_tx('إيرادات الطلبات آخر 30 يوم','Order revenue · 30 days'),_money(automationSummary['orders_revenue_30d']),Icons.payments_outlined),
      ]),
      const SizedBox(height:16),
      Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Text(_tx('قواعد التشغيل التلقائي','Automation rules'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)),
        Text(_tx('النظام ينفذ الإشعارات عند وقوع الحدث، من غير متابعة يدوية منك.','The system runs notifications when their events occur, without manual follow-up.'),style:const TextStyle(color:Colors.white60,fontSize:11)),
        const SizedBox(height:8),
        ...automationRules.map((rule)=>SwitchListTile(contentPadding:EdgeInsets.zero,value:rule['enabled']==true,title:Text(rule['label']?.toString()??rule['key']?.toString()??''),onChanged:(v)=>_saveAutomationRule(rule['key'].toString(),v))),
      ]))),
      const SizedBox(height:16),
      Text(_tx('صحة العملاء ومخاطر فقدهم','Customer health & churn risk'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)),
      if(healthCustomers.isEmpty)Text(_tx('لا توجد بيانات كافية حتى الآن.','No customer data yet.'),style:const TextStyle(color:Colors.white60)),
      ...healthCustomers.take(100).map((customer){
        final score=double.tryParse(customer['health_score']?.toString()??'0')??0;
        final risk=customer['churn_risk']?.toString()??'low';
        return Card(child:ListTile(
          leading:CircleAvatar(backgroundColor:(risk=='high'?Colors.redAccent:risk=='medium'?Colors.orangeAccent:Colors.greenAccent).withValues(alpha:.15),child:Text(score.toInt().toString(),style:TextStyle(color:risk=='high'?Colors.redAccent:risk=='medium'?Colors.orangeAccent:Colors.greenAccent,fontWeight:FontWeight.w900))),
          title:Text(customer['store_name']?.toString()??''),
          subtitle:Text('${customer['owner_email']??''} · ${_tx('مخاطر','Risk')}: ${riskLabel(risk)} · ${_tx('آخر طلب','Last order')}: ${customer['last_order_at']??'—'}',maxLines:2,overflow:TextOverflow.ellipsis),
          trailing:Text('${customer['days_to_expiry']??'—'} ${_tx('يوم','days')}',style:const TextStyle(fontSize:11)),
        ));
      }),
      const SizedBox(height:16),
      Text(_tx('متابعة وقت استجابة الدعم','Support response SLA'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)),
      Text(_tx('الهدف: عاجل 30 دقيقة، مرتفع ساعتان، عادي 8 ساعات.','Targets: urgent 30m, high 2h, normal 8h.'),style:const TextStyle(color:Colors.white60,fontSize:11)),
      if(slaTickets.isEmpty)Text(_tx('لا توجد تذاكر مفتوحة.','No open tickets.'),style:const TextStyle(color:Colors.white60)),
      ...slaTickets.take(50).map((ticket)=>Card(child:ListTile(
        leading:Icon(ticket['sla_breached']==true?Icons.warning_amber_rounded:Icons.support_agent,color:ticket['sla_breached']==true?Colors.redAccent:accent),
        title:Text(ticket['subject']?.toString()??''),
        subtitle:Text('${ticket['store_name']??''} · ${ticket['response_minutes']??0}/${ticket['sla_minutes']??0} ${_tx('دقيقة','min')}'),
        trailing:Text(ticket['sla_breached']==true?_tx('متأخر','Overdue'):_tx('ضمن الوقت','On time'),style:TextStyle(color:ticket['sla_breached']==true?Colors.redAccent:Colors.greenAccent,fontSize:10)),
      ))),
      const SizedBox(height:16),
      Text(_tx('سجل التشغيل الآلي','Automation event log'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)),
      if(automationEvents.isEmpty)Text(_tx('سيظهر سجل الإشعارات الآلية هنا بعد تنفيذها.','Automated notification events will appear here.'),style:const TextStyle(color:Colors.white60)),
      ...automationEvents.take(30).map((event)=>ListTile(dense:true,leading:Icon(Icons.bolt,color:accent),title:Text(event['rule_key']?.toString()??''),subtitle:Text('${event['entity_type']??''} · ${event['entity_id']??''} · ${event['created_at']??''}',maxLines:2,overflow:TextOverflow.ellipsis))),
    ]));
  }
  Widget _finance()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('التحليل المالي','Financial analytics'),style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),
    Text(_tx('الإيرادات المحصلة فعليًا والمصروفات المسجلة وصافي الربح مقارنة بالشهر السابق.','Collected revenue, recorded expenses, and net profit compared with the previous month.'),style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Wrap(spacing:10,runSpacing:10,children:[
      _financeStat(_tx('الإيرادات','Revenue'),financeSummary['revenue'],_trend(financeSummary['revenue_change_pct']),Icons.south_west),
      _financeStat(_tx('المصروفات','Expenses'),financeSummary['expenses'],_trend(financeSummary['expense_change_pct']),Icons.north_east),
      _financeStat(_tx('صافي الربح','Net profit'),financeSummary['profit'],_trend(financeSummary['profit_change_pct']),Icons.account_balance_wallet_outlined),
      _marginStat(),
    ]),
    const SizedBox(height:18),
    Row(mainAxisAlignment:MainAxisAlignment.spaceBetween,children:[Text(_tx('السجل الشهري','Monthly ledger'),style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),FilledButton.tonalIcon(onPressed:_addExpense,icon:const Icon(Icons.add),label:Text(_tx('مصروف','Expense')))]),
    ...financeMonthly.map((m){final rev=double.tryParse(m['revenue'].toString())??0,exp=double.tryParse(m['expenses'].toString())??0,profit=rev-exp,maxv=[rev,exp,profit.abs(),1.0].reduce((a,b)=>a>b?a:b);return Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(m['month']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.bold)),
      Text(_tx('إيرادات: ','Revenue: ')+_money(rev)),LinearProgressIndicator(value:(rev/maxv).clamp(0,1),minHeight:7),
      Text(_tx('مصروفات: ','Expenses: ')+_money(exp)),LinearProgressIndicator(value:(exp/maxv).clamp(0,1),minHeight:7),
      Text(_tx('صافي الربح: ','Net profit: ')+_money(profit),style:TextStyle(fontWeight:FontWeight.bold,color:profit>=0?Colors.greenAccent:Colors.redAccent)),
    ])));}),
    const SizedBox(height:12),Text(_tx('آخر الحركات','Recent transactions'),style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...financeEntries.take(35).map((e)=>ListTile(dense:true,leading:Icon(e['source_type']=='expense'?Icons.remove_circle_outline:Icons.add_circle_outline,color:e['source_type']=='expense'?Colors.redAccent:Colors.greenAccent),title:Text(e['description']?.toString()??_ui('حركة مالية')),subtitle:Text((e['created_at']??'').toString()+' · '+_ui((e['category']??e['source_type']??'').toString())),trailing:Text((e['source_type']=='expense'?'-':'+')+_money(e['amount_egp'])))),
  ]));
  Widget _financeStat(String title,dynamic value,String note,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:themePresets[selectedThemeIndex.value].accent),Text(title,style:const TextStyle(color:Colors.white60)),Text(_money(value),style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(note,style:const TextStyle(fontSize:11,color:Colors.white60))]))));
  Widget _marginStat(){
    final value=double.tryParse(financeSummary['profit_margin_pct']?.toString()??'');
    final shown=value==null?'—':value.toStringAsFixed(1)+'%';
    return SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[const Icon(Icons.percent,color:Color(0xFFD6AE6D)),Text(_tx('هامش الربح','Profit margin'),style:TextStyle(color:Colors.white60)),Text(shown,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(_tx('من إجمالي الإيرادات','of total revenue'),style:TextStyle(fontSize:11,color:Colors.white60))]))));
  }
  Future<void> _addExpense() async {
    final amount=TextEditingController(),description=TextEditingController();String category='تشغيل';
    final ok=await showDialog<bool>(context:context,builder:(c)=>StatefulBuilder(builder:(c,setDialog)=>AlertDialog(title:Text(_tx('تسجيل مصروف','Record expense')),content:Column(mainAxisSize:MainAxisSize.min,children:[
      TextField(controller:amount,keyboardType:const TextInputType.numberWithOptions(decimal:true),decoration:InputDecoration(labelText:_tx('القيمة بالجنيه','Amount in EGP'))),
      DropdownButtonFormField<String>(initialValue:category,items:const ['استضافة وخدمات','تسويق وإعلانات','عمولات ورسوم','تشغيل','أخرى'].map((x)=>DropdownMenuItem(value:x,child:Text(_ui(x)))).toList(),onChanged:(v)=>setDialog(()=>category=v??'تشغيل')),
      TextField(controller:description,decoration:InputDecoration(labelText:_tx('وصف المصروف','Expense description'))),
    ]),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:Text(_ui('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,true),child:Text(_ui('حفظ')))])));
    if(ok!=true)return;
    try{await Api.request('/api/admin/finance',method:'POST',body:{'amount_egp':double.tryParse(amount.text),'category':category,'description':description.text},cookie:widget.cookie);await load();}
    catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _setChatControl(String key,Object value) async {
    try{
      final payload=<String,dynamic>{key:value};
      if(key=='video_calls_enabled'&&value==true)payload['voice_calls_enabled']=true;
      if(key=='voice_calls_enabled'&&value==false)payload['video_calls_enabled']=false;
      await Api.request('/api/admin/settings',method:'PATCH',body:payload,cookie:widget.cookie);
      if(key=='chat_availability')chatAvailable=value=='available';
      if(key=='voice_calls_enabled'){voiceCallsEnabled=value==true;if(value==false)videoCallsEnabled=false;}
      if(key=='video_calls_enabled'){videoCallsEnabled=value==true;if(value==true)voiceCallsEnabled=true;}
      if(mounted)setState((){});
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم تحديث إتاحة التواصل للعملاء'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _setCustomerCallPermission(dynamic customer,String key,bool value) async {
    final storeId=customer['store_id'].toString();
    var voice=customer['voice_enabled']==1||customer['voice_enabled']==true;
    var video=customer['video_enabled']==1||customer['video_enabled']==true;
    if(key=='voice_enabled'){voice=value;if(!voice)video=false;}
    if(key=='video_enabled'){video=value;if(video)voice=true;}
    try{
      final result=await Api.request('/api/admin/call-permissions',method:'PATCH',body:{'store_id':storeId,'voice_enabled':voice,'video_enabled':video},cookie:widget.cookie);
      final index=callPermissions.indexWhere((x)=>x['store_id'].toString()==storeId);
      if(index>=0)callPermissions[index]={...Map<String,dynamic>.from(callPermissions[index]),'voice_enabled':result['voice_enabled']==true?1:0,'video_enabled':result['video_enabled']==true?1:0};
      if(mounted)setState((){});
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم تحديث صلاحيات مكالمات العميل','Customer call permissions updated'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Widget _chatInbox()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    SizedBox(width:double.infinity,child:FilledButton.icon(style:FilledButton.styleFrom(padding:const EdgeInsets.symmetric(vertical:16)),onPressed:()=>_setChatControl('chat_availability',chatAvailable?'unavailable':'available'),icon:Icon(chatAvailable?Icons.wifi_tethering:Icons.do_not_disturb_on),label:Text(chatAvailable?_ui('متاح للعملاء · إيقاف الشات بالكامل'): _ui('غير متاح حاليًا · إعادة فتح الشات')))),
    const SizedBox(height:8),
    Wrap(spacing:8,runSpacing:8,children:[
      OutlinedButton.icon(onPressed:()=>_setChatControl('voice_calls_enabled',!voiceCallsEnabled),icon:Icon(voiceCallsEnabled?Icons.call:Icons.call_end),label:Text(_ui(voiceCallsEnabled?'الصوت متاح':'الصوت مغلق'))),
      OutlinedButton.icon(onPressed:()=>_setChatControl('video_calls_enabled',!videoCallsEnabled),icon:Icon(videoCallsEnabled?Icons.videocam:Icons.videocam_off),label:Text(_ui(videoCallsEnabled?'الفيديو متاح':'الفيديو مغلق'))),
    ]),
    const SizedBox(height:18),
    Text(_tx('اعتراضات حظر الحسابات','Account ban appeals'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(banAppeals.where((a)=>a['status']=='pending').isEmpty)Text(_tx('لا توجد اعتراضات معلقة.','No pending appeals.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    ...banAppeals.where((a)=>a['status']=='pending').take(30).map((a)=>Card(child:Padding(padding:const EdgeInsets.all(12),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(a['owner_name']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.w800)),
      Text(a['owner_email']?.toString()??'',style:const TextStyle(color:Colors.white60,fontSize:11)),
      const SizedBox(height:6),
      Text(a['message']?.toString()??''),
      Text('${_tx('سبب الحظر','Ban reason')}: ${a['ban_reason']??_tx('غير مسجل','Not recorded')}',style:const TextStyle(color:Colors.white60,fontSize:11)),
      const SizedBox(height:8),
      Wrap(spacing:8,children:[
        FilledButton(onPressed:()=>_reviewBanAppeal(a,'approved'),child:Text(_tx('قبول وفك الحظر','Approve & unban'))),
        OutlinedButton(onPressed:()=>_reviewBanAppeal(a,'rejected'),child:Text(_tx('رفض الاعتراض','Reject appeal'))),
      ]),
    ])))),
    const SizedBox(height:18),
    Text(_tx('أرشيف الحسابات المحذوفة','Archived customer accounts'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(archivedAccounts.isEmpty)Text(_tx('لا توجد حسابات مؤرشفة.','No archived accounts.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    ...archivedAccounts.take(30).map((a)=>Card(child:ListTile(
      leading:const Icon(Icons.archive_outlined),
      title:Text(a['owner_name']?.toString()??''),
      subtitle:Text('${a['owner_email']??''} · ${a['deleted_at']??''}',maxLines:2,overflow:TextOverflow.ellipsis),
      trailing:const Icon(Icons.chevron_right),
      onTap:()=>_openArchivedAccount(a),
    ))),
    const SizedBox(height:18),
    Text(_tx('سلة محذوفات المحادثات والرسائل','Conversation and message recycle bin'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(supportTrashTickets.isEmpty&&supportTrashMessages.isEmpty)Text(_tx('سلة المحذوفات فارغة.','Recycle bin is empty.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    ...supportTrashTickets.take(40).map((x)=>Card(child:ListTile(
      leading:const Icon(Icons.delete_outline,color:Colors.orangeAccent),
      title:Text(x['subject']?.toString()??_tx('محادثة محذوفة','Deleted conversation')),
      subtitle:Text('${x['owner_email']??''} · ${x['deleted_at']??''}',maxLines:2,overflow:TextOverflow.ellipsis),
      trailing:TextButton(onPressed:()=>_restoreSupportTrash(x,message:false),child:Text(_tx('استعادة','Restore'))),
    ))),
    ...supportTrashMessages.take(40).map((x)=>Card(child:ListTile(
      leading:const Icon(Icons.message_outlined,color:Colors.orangeAccent),
      title:Text(x['subject']?.toString()??_tx('رسالة محذوفة','Deleted message')),
      subtitle:Text('${x['message']??''} · ${x['owner_email']??''}',maxLines:2,overflow:TextOverflow.ellipsis),
      trailing:TextButton(onPressed:()=>_restoreSupportTrash(x,message:true),child:Text(_tx('استعادة','Restore'))),
    ))),
    const SizedBox(height:18),
    Text(_tx('صلاحيات المكالمات لكل عميل','Call permissions per customer'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    Text(_tx('تقدر تسمح أو تمنع المكالمات الصوتية والفيديو لكل متجر بشكل مستقل.','Allow or deny audio and video calls for each customer separately.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    if(callPermissions.isEmpty)Text(_tx('لا توجد حسابات عملاء.','No customer accounts yet.')),
    ...callPermissions.map((customer)=>Card(child:Padding(padding:const EdgeInsets.symmetric(horizontal:12,vertical:6),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(customer['store_name']?.toString()??_ui('عميل'),style:const TextStyle(fontWeight:FontWeight.w800)),
      Text(customer['owner_email']?.toString()??'',style:const TextStyle(color:Colors.white60,fontSize:11)),
      SwitchListTile(dense:true,contentPadding:EdgeInsets.zero,title:Text(_tx('مكالمة صوتية','Audio call')),value:customer['voice_enabled']==1||customer['voice_enabled']==true,onChanged:voiceCallsEnabled?(v)=>_setCustomerCallPermission(customer,'voice_enabled',v):null),
      SwitchListTile(dense:true,contentPadding:EdgeInsets.zero,title:Text(_tx('مكالمة فيديو','Video call')),value:customer['video_enabled']==1||customer['video_enabled']==true,onChanged:videoCallsEnabled?(v)=>_setCustomerCallPermission(customer,'video_enabled',v):null),
    ])))),
    const SizedBox(height:14),
    Row(children:[
      Expanded(child:Text(_tx('محادثات العملاء','Customer conversations'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold))),
      FilledButton.icon(onPressed:_startCustomerConversation,icon:const Icon(Icons.add_comment_outlined),label:Text(_tx('ابدأ محادثة','Start chat'))),
    ]),
    const SizedBox(height:8),
    Text(_tx('تقدر ترد على رسائل العملاء أو تبدأ محادثة جديدة من طرف الإدارة.','Reply to customer messages or start a new conversation as admin.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Text(_tx('رسائل زوار الموقع','Website visitor chats'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(chats.isEmpty)Text(_tx('لا توجد محادثات زوار حتى الآن.','No visitor chats yet.')),
    ...chats.map((c)=>Card(child:ListTile(leading:Icon(c['needs_human']==1?Icons.priority_high:Icons.chat_bubble_outline,color:c['needs_human']==1?Colors.orangeAccent:themePresets[selectedThemeIndex.value].accent),title:Text(c['guest_name']?.toString()??_ui('زائر')),subtitle:Text((c['guest_email']??_ui('بدون بريد')).toString()+' · '+(c['last_message']??'').toString(),maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(_statusLabel(c['status'])),onTap:()=>_openChat(c)))),
    const SizedBox(height:18),
    Text(_tx('محادثات بدأتها الإدارة','Admin-initiated conversations'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    const SizedBox(height:8),TextField(decoration:InputDecoration(prefixIcon:const Icon(Icons.search),hintText:_tx('ابحث في محادثات العملاء','Search customer conversations')),onChanged:(v)=>setState(()=>supportSearch=v.trim().toLowerCase())),
    if(supportTickets.isEmpty)Text(_tx('لم تبدأ أي محادثات مع العملاء بعد.','No admin-initiated conversations yet.')),
    ...supportTickets.where((t)=>supportSearch.isEmpty||('${t['subject']??''} ${t['store_name']??''} ${t['owner_email']??''} ${t['last_message']??''}').toLowerCase().contains(supportSearch)).map((t)=>Card(child:ListTile(leading:CircleAvatar(backgroundColor:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent.withValues(alpha:.14),child:Icon(t['is_pinned']==1?Icons.push_pin:t['is_muted']==1?Icons.notifications_off_outlined:Icons.person_outline,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent)),title:Text(t['store_name']?.toString()??_ui('عميل'),style:const TextStyle(fontWeight:FontWeight.w900)),subtitle:Text('${t['subject']??_ui('محادثة')} · ${t['owner_email']??''}\n${t['last_message']??''}',maxLines:2,overflow:TextOverflow.ellipsis),trailing:Row(mainAxisSize:MainAxisSize.min,children:[Column(mainAxisAlignment:MainAxisAlignment.center,children:[Text(_statusLabel(t['status'])),Text('${t['message_count']??0} ${_tx('رسالة','messages')}',style:const TextStyle(fontSize:9,color:Colors.white54))]),PopupMenuButton<String>(tooltip:_tx('إدارة المحادثة','Manage conversation'),onSelected:(v){if(v=='block'||v=='unblock')_toggleSupportConversationBlock(t,v=='unblock');if(v=='trash')_trashSupportConversation(t);},itemBuilder:(c)=>[PopupMenuItem(value:t['is_blocked']==1||t['is_blocked']==true?'unblock':'block',child:Text(t['is_blocked']==1||t['is_blocked']==true?_tx('إعادة فتح المحادثة','Unblock conversation'):_tx('إيقاف المحادثة فقط','Block conversation'))),PopupMenuItem(value:'trash',child:Text(_tx('نقل المحادثة لسلة المحذوفات','Move conversation to recycle bin')))])]),onTap:()=>_openSupportConversation(t)))),
  ]));
  Future<void> _startCustomerConversation() async {
    final activeStores=stores.where((s)=>s['status']?.toString()=='active').toList();
    if(activeStores.isEmpty){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('لا توجد متاجر نشطة لبدء محادثة معها.'))));return;}
    String selected=activeStores.first['store_id'].toString();
    final subject=TextEditingController(text:_ui('رسالة من إدارة المنصة'));
    final message=TextEditingController();
    bool sending=false;
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('ابدأ محادثة مع عميل','Start a customer conversation')),
      content:SizedBox(width:480,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        DropdownButtonFormField<String>(initialValue:selected,decoration:InputDecoration(labelText:_tx('اختار المتجر / العميل','Select store / customer')),items:activeStores.map((st)=>DropdownMenuItem<String>(value:st['store_id'].toString(),child:Text('${st['store_name']??'متجر'} · ${st['owner_email']??''}',overflow:TextOverflow.ellipsis))).toList(),onChanged:(v){if(v!=null)setDialog(()=>selected=v);}),
        const SizedBox(height:10),
        TextField(controller:subject,decoration:InputDecoration(labelText:_tx('عنوان المحادثة','Conversation subject'))),
        const SizedBox(height:10),
        TextField(controller:message,minLines:3,maxLines:5,decoration:InputDecoration(labelText:_tx('اكتب أول رسالة للعميل','Write your first message'))),
      ]))),
      actions:[
        TextButton(onPressed:sending?null:()=>Navigator.pop(dialog),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:sending?null:()async{
          if(message.text.trim().length<5||subject.text.trim().length<4){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.'))));return;}
          setDialog(()=>sending=true);
          try{
            await Api.request('/api/admin/support',method:'POST',body:{'store_id':selected,'subject':subject.text.trim(),'message':message.text.trim()},cookie:widget.cookie);
            if(dialog.mounted)Navigator.pop(dialog);
            await load();
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.'))));
          }catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },child:Text(sending?_tx('جاري الإرسال...','Sending...'):_tx('إرسال وبدء المحادثة','Send and start chat'))),
      ],
    )));
    subject.dispose();message.dispose();
  }
  Future<void> _openSupportConversation(dynamic ticket) async {
    final path='/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}';
    final callPath='$path/call';
    final input=TextEditingController();
    final scroll=ScrollController();
    Timer? timer;
    var messages=<dynamic>[],reactions=<dynamic>[];
    var preferences=<String,dynamic>{'is_pinned':0,'is_muted':0};
    var callState=<String,dynamic>{'history':<dynamic>[]};
    var sending=false,loading=true,initialScrollDone=false;
    Future<void> refresh() async {
      final results=await Future.wait([Api.request(path,cookie:widget.cookie),Api.request(callPath,cookie:widget.cookie)]);
      final fresh=results[0],calls=results[1];
      if(ticket is Map)ticket.addAll(Map<String,dynamic>.from(fresh['ticket']??{}));
      messages=(fresh['messages'] as List?)??[];
      reactions=(fresh['reactions'] as List?)??[];
      preferences=Map<String,dynamic>.from(fresh['preferences']??{});
      callState=calls;loading=false;
    }
    try{await refresh();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));input.dispose();scroll.dispose();return;}
    if(!mounted){input.dispose();scroll.dispose();return;}
    await showDialog<void>(
      context:context,barrierDismissible:false,
      builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog){
        if(!initialScrollDone){initialScrollDone=true;WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.jumpTo(scroll.position.maxScrollExtent);});}
        timer??=Timer.periodic(const Duration(seconds:3),(_)async{
          try{
            final nearBottom=!scroll.hasClients||scroll.position.maxScrollExtent-scroll.position.pixels<130;
            await refresh();
            if(dialog.mounted){setDialog((){});if(nearBottom)WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.animateTo(scroll.position.maxScrollExtent,duration:const Duration(milliseconds:220),curve:Curves.easeOut);});}
          }catch(_){}
        });
        final preset=themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()];
        final activeCall=callState['active_call'] as Map?;
        final history=(callState['history'] as List?)??[];
        Future<void> action(String name,{bool? enabled,String? messageId,String? emoji}) async {
          try{await Api.request(path,method:'PATCH',body:{'action':name,'enabled':enabled,'message_id':messageId,'emoji':emoji},cookie:widget.cookie);await refresh();if(dialog.mounted)setDialog((){});await load();}
          catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        }
        Future<void> resolveConversation() async {
          try{await Api.request(path,method:'PATCH',body:{'status':'resolved'},cookie:widget.cookie);ticket['status']='resolved';if(dialog.mounted)setDialog((){});await load();}
          catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        }
        Future<void> sendMessage() async {
          final text=input.text.trim();if(text.length<2||sending)return;
          setDialog(()=>sending=true);
          try{
            await Api.request(path,method:'PATCH',body:{'message':text},cookie:widget.cookie);
            input.clear();await refresh();
            if(dialog.mounted){setDialog(()=>sending=false);WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.animateTo(scroll.position.maxScrollExtent,duration:const Duration(milliseconds:260),curve:Curves.easeOut);});}
            await load();
          }catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        }
        Widget messageBubble(dynamic msg){
          final mine=msg['sender_type']=='admin';
          final related=reactions.where((r)=>r['message_id']==msg['id']).toList();
          final created=DateTime.tryParse(msg['created_at']?.toString()??'');
          final time=created==null?'':TimeOfDay.fromDateTime(created.toLocal()).format(dialog);
          final read=mine&&(msg['read_at']!=null&&msg['read_at'].toString().isNotEmpty);
          return Align(alignment:mine?Alignment.centerRight:Alignment.centerLeft,child:ConstrainedBox(
            constraints:BoxConstraints(maxWidth:MediaQuery.sizeOf(dialog).width*.72),
            child:Container(
              margin:EdgeInsets.only(left:mine?48:0,right:mine?0:48,top:5,bottom:5),
              padding:const EdgeInsets.fromLTRB(13,9,13,7),
              decoration:BoxDecoration(
                color:mine?Color.lerp(preset.surface,preset.accent,.19):preset.surface.withValues(alpha:.96),
                border:Border.all(color:mine?preset.accent.withValues(alpha:.55):Colors.white.withValues(alpha:.09)),
                borderRadius:BorderRadius.only(topLeft:const Radius.circular(17),topRight:const Radius.circular(17),bottomLeft:Radius.circular(mine?17:4),bottomRight:Radius.circular(mine?4:17)),
                boxShadow:mine?[BoxShadow(color:preset.accent.withValues(alpha:.07),blurRadius:15)]:null,
              ),
              child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
                Text(mine?_tx('أنت · الإدارة','You · Admin'):_tx('العميل','Customer'),style:TextStyle(color:mine?preset.accent:Colors.white70,fontSize:10,fontWeight:FontWeight.w800)),
                const SizedBox(height:4),SelectableText(msg['message']?.toString()??'',style:const TextStyle(fontSize:14,height:1.4,color:Colors.white)),
                const SizedBox(height:4),
                Row(mainAxisSize:MainAxisSize.min,mainAxisAlignment:MainAxisAlignment.end,children:[
                  if(time.isNotEmpty)Text(time,style:const TextStyle(fontSize:9,color:Colors.white54)),
                  if(mine)Padding(padding:const EdgeInsets.only(left:4),child:Icon(read?Icons.done_all:Icons.done,size:14,color:read?themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent:Colors.white54)),
                ]),
                if(related.isNotEmpty)Padding(padding:const EdgeInsets.only(top:4),child:Wrap(spacing:4,children:[for(final emoji in ['👍','❤️','😂','👏','🔥'])if(related.any((r)=>r['emoji']==emoji))Container(padding:const EdgeInsets.symmetric(horizontal:7,vertical:3),decoration:BoxDecoration(color:Colors.black.withValues(alpha:.18),borderRadius:BorderRadius.circular(20)),child:Text('$emoji ${related.where((r)=>r['emoji']==emoji).length}',style:const TextStyle(fontSize:11)))])),
                Align(alignment:Alignment.centerRight,child:PopupMenuButton<String>(
                  tooltip:_tx('تفاعل مع الرسالة','React to message'),padding:EdgeInsets.zero,constraints:const BoxConstraints(minWidth:42),
                  icon:const Icon(Icons.add_reaction_outlined,size:16,color:Colors.white54),
                  onSelected:(value){
                    if(value=='delete'||value=='restore'){action(value=='delete'?'delete_message':'restore_message',messageId:msg['id'].toString());}
                    else{action('react',messageId:msg['id'].toString(),emoji:value);}
                  },
                  itemBuilder:(_)=>[
                    for(final emoji in ['👍','❤️','😂','👏','🔥'])PopupMenuItem(value:emoji,child:Text(emoji)),
                    PopupMenuItem(value:msg['is_deleted']==1||msg['is_deleted']==true?'restore':'delete',child:Text(msg['is_deleted']==1||msg['is_deleted']==true?_tx('استعادة الرسالة','Restore message'):_tx('حذف الرسالة إلى السلة','Move message to trash'))),
                  ],
                )),
              ]),
            ),
          ));
        }
        return Dialog(insetPadding:EdgeInsets.zero,backgroundColor:preset.background,shape:const RoundedRectangleBorder(borderRadius:BorderRadius.zero),
          child:SizedBox(width:MediaQuery.sizeOf(dialog).width,height:MediaQuery.sizeOf(dialog).height,child:Column(children:[
            Container(padding:EdgeInsets.only(left:12,right:12,top:MediaQuery.paddingOf(dialog).top+8,bottom:12),decoration:BoxDecoration(color:preset.surface,border:Border(bottom:BorderSide(color:preset.accent.withValues(alpha:.25)))),child:Row(children:[
              IconButton(onPressed:()=>Navigator.pop(dialog),icon:const Icon(Icons.arrow_back)),
              Container(width:42,height:42,decoration:BoxDecoration(shape:BoxShape.circle,color:preset.accent.withValues(alpha:.15),border:Border.all(color:preset.accent.withValues(alpha:.5))),child:Icon(Icons.person_outline,color:preset.accent)),
              const SizedBox(width:10),
              Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
                Text(ticket['store_name']?.toString()??_tx('العميل','Customer'),maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(fontWeight:FontWeight.w900,fontSize:15)),
                Text(ticket['owner_email']?.toString()??ticket['subject']?.toString()??'',maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(color:Colors.white54,fontSize:10)),
                Text(_statusLabel(ticket['status']),style:TextStyle(color:preset.accent,fontSize:10,fontWeight:FontWeight.w700)),
              ])),
              PopupMenuButton<String>(
                tooltip:_tx('إعدادات المحادثة','Conversation options'),
                onSelected:(v){if(v=='pin')action('pin',enabled:preferences['is_pinned']!=1);if(v=='mute')action('mute',enabled:preferences['is_muted']!=1);if(v=='archive')action('archive',enabled:true);if(v=='resolve')resolveConversation();},
                itemBuilder:(_)=>[
                  PopupMenuItem(value:'pin',child:Text(preferences['is_pinned']==1?_tx('إلغاء التثبيت','Unpin'):_tx('تثبيت المحادثة','Pin chat'))),
                  PopupMenuItem(value:'mute',child:Text(preferences['is_muted']==1?_tx('إلغاء الكتم','Unmute'):_tx('كتم الإشعارات','Mute'))),
                  PopupMenuItem(value:'archive',child:Text(_tx('أرشفة المحادثة','Archive chat'))),
                  PopupMenuItem(value:'resolve',child:Text(_tx('إنهاء المحادثة','Resolve conversation'))),
                ],
              ),
              IconButton(tooltip:_tx('مكالمة صوتية','Audio call'),onPressed:()=>showDialog<void>(context:context,builder:(_)=>SupportCallDialog(ticketId:ticket['id'].toString(),cookie:widget.cookie,mediaType:'audio')),icon:const Icon(Icons.call_outlined)),
              IconButton(tooltip:_tx('مكالمة فيديو','Video call'),onPressed:()=>showDialog<void>(context:context,builder:(_)=>SupportCallDialog(ticketId:ticket['id'].toString(),cookie:widget.cookie,mediaType:'video')),icon:const Icon(Icons.videocam_outlined)),
            ])),
            Container(width:double.infinity,padding:const EdgeInsets.symmetric(horizontal:14,vertical:9),decoration:BoxDecoration(color:preset.surface.withValues(alpha:.7),border:Border(bottom:BorderSide(color:preset.accent.withValues(alpha:.12)))),child:Wrap(spacing:14,runSpacing:6,children:[Text('${_tx('الباقة','Plan')}: ${ticket['store_plan']??'—'}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('المنتجات','Products')}: ${ticket['products_count']??0}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('الطلبات','Orders')}: ${ticket['orders_count']??0}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('مبيعات 30 يوم','Sales · 30d')}: ${_money(ticket['revenue_30d'])}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('تذاكر مفتوحة','Open tickets')}: ${ticket['open_support_tickets_count']??0}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('آخر طلب','Last order')}: ${ticket['last_order_at']??'—'}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('الحساب','Account')}: ${ticket['store_status']??'—'}',style:const TextStyle(fontSize:10,color:Colors.white70))])),
            if(activeCall!=null&&activeCall['status']=='ringing'&&activeCall['caller_type']=='customer')
              Container(width:double.infinity,padding:const EdgeInsets.all(9),color:preset.accent.withValues(alpha:.12),child:FilledButton.icon(onPressed:()=>showDialog<void>(context:context,builder:(_)=>SupportCallDialog(ticketId:ticket['id'].toString(),cookie:widget.cookie,mediaType:activeCall['media_type']?.toString()??'audio',incomingCallId:activeCall['id']?.toString())),icon:const Icon(Icons.call_received),label:Text(_tx('مكالمة واردة · رد الآن','Incoming call · Answer now')))),
            if(history.isNotEmpty)SizedBox(height:42,child:ListView(scrollDirection:Axis.horizontal,padding:const EdgeInsets.symmetric(horizontal:12,vertical:4),children:[for(final call in history)Padding(padding:const EdgeInsets.only(right:6),child:Chip(avatar:Icon(call['media_type']=='video'?Icons.videocam:Icons.call,size:15),label:Text('${call['status']} · ${call['created_at']}',style:const TextStyle(fontSize:10))))])),
            Padding(padding:const EdgeInsets.fromLTRB(12,6,12,2),child:SingleChildScrollView(scrollDirection:Axis.horizontal,child:Row(children:[
              for(final quick in (english?['Thanks, we are checking this.','Your request is being reviewed.','Please send your order number.']:['شكرًا ليك، بنراجع طلبك.','طلبك قيد المراجعة وهنتابع معاك.','ابعتلنا رقم الطلب لو سمحت.']))Padding(padding:const EdgeInsetsDirectional.only(end:6),child:ActionChip(label:Text(quick,style:const TextStyle(fontSize:10)),onPressed:()=>setDialog((){input.text=quick;input.selection=TextSelection.collapsed(offset:input.text.length);}))),
            ]))),
            Expanded(child:Container(
              decoration:BoxDecoration(gradient:LinearGradient(begin:Alignment.topCenter,end:Alignment.bottomCenter,colors:[preset.background,preset.background,preset.surface.withValues(alpha:.32)])),
              child:loading?const Center(child:CircularProgressIndicator()):messages.isEmpty
                ?Center(child:Column(mainAxisSize:MainAxisSize.min,children:[Icon(Icons.waving_hand_outlined,size:42,color:preset.accent),const SizedBox(height:10),Text(_tx('ابدأ المحادثة برسالة جديدة','Start the conversation with a message'),style:const TextStyle(color:Colors.white60))]))
                :ListView.builder(controller:scroll,padding:const EdgeInsets.fromLTRB(14,14,14,18),itemCount:messages.length,itemBuilder:(_,index)=>messageBubble(messages[index])),
            )),
            Container(padding:EdgeInsets.fromLTRB(10,9,10,MediaQuery.paddingOf(dialog).bottom+9),decoration:BoxDecoration(color:preset.surface,border:Border(top:BorderSide(color:preset.accent.withValues(alpha:.22)))),child:Row(crossAxisAlignment:CrossAxisAlignment.end,children:[
              Expanded(child:Container(decoration:BoxDecoration(color:preset.background,borderRadius:BorderRadius.circular(24),border:Border.all(color:preset.accent.withValues(alpha:.24))),child:TextField(controller:input,minLines:1,maxLines:5,textCapitalization:TextCapitalization.sentences,onSubmitted:(_)=>sendMessage(),decoration:InputDecoration(hintText:_tx('اكتب رسالتك...','Type a message...'),border:InputBorder.none,contentPadding:const EdgeInsets.symmetric(horizontal:17,vertical:12),isDense:true)))),
              const SizedBox(width:8),Container(decoration:BoxDecoration(shape:BoxShape.circle,color:preset.accent),child:IconButton(onPressed:sending?null:sendMessage,color:preset.background,icon:sending?const SizedBox(width:19,height:19,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.send_rounded))),
            ])),
          ])),
        );
      }),
    );
    timer?.cancel();input.dispose();scroll.dispose();
  }
  Future<void> _openChat(dynamic chat) async {
    final data=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
    if(!mounted)return;
    var messages=(data['messages'] as List?)??[];
    final input=TextEditingController();final scroll=ScrollController();Timer? chatTimer;var sending=false;
    await showDialog<void>(context:context,barrierDismissible:false,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog){
      chatTimer??=Timer.periodic(const Duration(seconds:5),(_)async{
        try{final nearBottom=!scroll.hasClients||scroll.position.maxScrollExtent-scroll.position.pixels<130;final fresh=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);messages=(fresh['messages'] as List?)??[];if(dialog.mounted){setDialog((){});if(nearBottom)WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.animateTo(scroll.position.maxScrollExtent,duration:const Duration(milliseconds:220),curve:Curves.easeOut);});}}catch(_){}
      });
      final preset=themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()];
      Future<void> send()async{
        final message=input.text.trim();if(message.length<2||sending)return;setDialog(()=>sending=true);
        try{await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'message':message},cookie:widget.cookie);input.clear();final fresh=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);messages=(fresh['messages'] as List?)??[];if(dialog.mounted){setDialog(()=>sending=false);WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.animateTo(scroll.position.maxScrollExtent,duration:const Duration(milliseconds:250),curve:Curves.easeOut);});}await load();}
        catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
      }
      Widget bubble(dynamic message){
        final mine=message['sender_type']=='admin',assistant=message['sender_type']=='assistant';final created=DateTime.tryParse(message['created_at']?.toString()??'');final time=created==null?'':TimeOfDay.fromDateTime(created.toLocal()).format(dialog);
        return Align(alignment:mine?Alignment.centerRight:Alignment.centerLeft,child:ConstrainedBox(constraints:BoxConstraints(maxWidth:MediaQuery.sizeOf(dialog).width*.72),child:Container(
          margin:EdgeInsets.only(left:mine?48:0,right:mine?0:48,top:5,bottom:5),padding:const EdgeInsets.fromLTRB(13,9,13,7),
          decoration:BoxDecoration(color:mine?Color.lerp(preset.surface,preset.accent,.19):preset.surface,border:Border.all(color:mine?preset.accent.withValues(alpha:.5):Colors.white12),borderRadius:BorderRadius.only(topLeft:const Radius.circular(17),topRight:const Radius.circular(17),bottomLeft:Radius.circular(mine?17:4),bottomRight:Radius.circular(mine?4:17))),
          child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
            Text(mine?_tx('أنت · الإدارة','You · Admin'):assistant?_tx('مساعد KHOFASH','KHOFASH assistant'):_tx('الزائر','Visitor'),style:TextStyle(color:mine?preset.accent:assistant?preset.accent:Colors.white70,fontSize:10,fontWeight:FontWeight.w800)),
            const SizedBox(height:4),SelectableText(message['message']?.toString()??'',style:const TextStyle(fontSize:14,height:1.4)),
            if(time.isNotEmpty)Align(alignment:Alignment.centerRight,child:Padding(padding:const EdgeInsets.only(top:4),child:Text(time,style:const TextStyle(fontSize:9,color:Colors.white54)))),
          ]),
        )));
      }
      return Dialog(insetPadding:EdgeInsets.zero,backgroundColor:preset.background,shape:const RoundedRectangleBorder(borderRadius:BorderRadius.zero),child:SizedBox(width:MediaQuery.sizeOf(dialog).width,height:MediaQuery.sizeOf(dialog).height,child:Column(children:[
        Container(padding:EdgeInsets.only(left:12,right:12,top:MediaQuery.paddingOf(dialog).top+8,bottom:12),decoration:BoxDecoration(color:preset.surface,border:Border(bottom:BorderSide(color:preset.accent.withValues(alpha:.25)))),child:Row(children:[
          IconButton(onPressed:()=>Navigator.pop(dialog),icon:const Icon(Icons.arrow_back)),
          Container(width:42,height:42,decoration:BoxDecoration(shape:BoxShape.circle,color:preset.accent.withValues(alpha:.15),border:Border.all(color:preset.accent.withValues(alpha:.5))),child:Icon(Icons.person_outline,color:preset.accent)),
          const SizedBox(width:10),
          Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(chat['guest_name']?.toString()??_tx('زائر الموقع','Website visitor'),maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(fontWeight:FontWeight.w900,fontSize:15)),Text(chat['guest_email']?.toString()??_tx('بدون بريد إلكتروني','No email address'),maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(color:Colors.white54,fontSize:10)),Text(_statusLabel(chat['status']),style:TextStyle(color:preset.accent,fontSize:10,fontWeight:FontWeight.w700))])),
          IconButton(tooltip:_tx('إنهاء المحادثة','End conversation'),onPressed:()async{try{await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'status':'resolved'},cookie:widget.cookie);if(dialog.mounted)Navigator.pop(dialog);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},icon:const Icon(Icons.check_circle_outline)),
        ])),
        Expanded(child:Container(decoration:BoxDecoration(gradient:LinearGradient(begin:Alignment.topCenter,end:Alignment.bottomCenter,colors:[preset.background,preset.surface.withValues(alpha:.28)])),child:messages.isEmpty?Center(child:Text(_tx('لا توجد رسائل بعد','No messages yet'),style:const TextStyle(color:Colors.white54))):ListView.builder(controller:scroll,padding:const EdgeInsets.all(14),itemCount:messages.length,itemBuilder:(_,index)=>bubble(messages[index])))),
        Container(padding:EdgeInsets.fromLTRB(10,9,10,MediaQuery.paddingOf(dialog).bottom+9),decoration:BoxDecoration(color:preset.surface,border:Border(top:BorderSide(color:preset.accent.withValues(alpha:.22)))),child:Row(crossAxisAlignment:CrossAxisAlignment.end,children:[
          Expanded(child:Container(decoration:BoxDecoration(color:preset.background,borderRadius:BorderRadius.circular(24),border:Border.all(color:preset.accent.withValues(alpha:.24))),child:TextField(controller:input,minLines:1,maxLines:5,textCapitalization:TextCapitalization.sentences,onSubmitted:(_)=>send(),decoration:InputDecoration(hintText:_tx('اكتب رسالتك...','Type a message...'),border:InputBorder.none,contentPadding:const EdgeInsets.symmetric(horizontal:17,vertical:12),isDense:true)))),
          const SizedBox(width:8),Container(decoration:BoxDecoration(shape:BoxShape.circle,color:preset.accent),child:IconButton(onPressed:sending?null:send,color:preset.background,icon:sending?const SizedBox(width:19,height:19,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.send_rounded))),
        ])),
      ])));
    }));
    chatTimer?.cancel();input.dispose();scroll.dispose();
  }

  Widget _overview(){
    final activeStores=stores.where((s)=>s['status']=='active').length;
    final suspendedStores=stores.where((s)=>s['status']=='suspended').length;
    final openTickets=supportTickets.where((t)=>t['status']!='resolved').length;
    final urgentTickets=supportTickets.where((t)=>t['priority']=='urgent'||t['priority']=='high').toList();
    final pendingPayments=requests.where((r)=>r['status']=='pending'||r['status']=='awaiting_payment').length;
    final pendingPlanChanges=planRequests.where((r)=>r['status']=='pending').length;
    final pendingRenewals=renewals.where((r)=>r['status']=='pending').length;
    final pendingTotal=pendingPayments+pendingPlanChanges+pendingRenewals;
    final followUpStores=stores.where((s)=>(int.tryParse(s['open_support_tickets_count']?.toString()??'0')??0)>0).take(6).toList();
    return RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
      Row(children:[Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Text(_tx('مركز القيادة','Command center'),style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),
        Text(_tx('ملخص مباشر لحالة العملاء والاشتراكات والدعم والإيرادات.','Live view of customers, subscriptions, support, and revenue.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
      ])),IconButton(onPressed:load,tooltip:_tx('تحديث البيانات','Refresh data'),icon:const Icon(Icons.refresh))]),
      const SizedBox(height:14),
      Wrap(spacing:10,runSpacing:10,children:[
        _overviewMetric(_tx('إجمالي العملاء','Total customers'),stores.length.toString(),Icons.storefront),
        _overviewMetric(_tx('عملاء نشطون','Active customers'),activeStores.toString(),Icons.verified_user_outlined),
        _overviewMetric(_tx('حسابات موقوفة','Suspended accounts'),suspendedStores.toString(),Icons.pause_circle_outline),
        _overviewMetric(_tx('طلبات تحتاج مراجعة','Pending reviews'),pendingTotal.toString(),Icons.pending_actions),
        _overviewMetric(_tx('محادثات مفتوحة','Open support chats'),openTickets.toString(),Icons.forum_outlined),
        _overviewMetric(_tx('أجهزة الإدارة','Admin devices'),devices.length.toString(),Icons.devices),
      ]),
      const SizedBox(height:14),
      Wrap(spacing:10,runSpacing:10,children:[
        _financeStat(_tx('إيرادات الشهر','Monthly revenue'),financeSummary['revenue'],_trend(financeSummary['revenue_change_pct']),Icons.south_west),
        _financeStat(_tx('صافي الربح','Net profit'),financeSummary['profit'],_trend(financeSummary['profit_change_pct']),Icons.account_balance_wallet_outlined),
      ]),
      const SizedBox(height:16),
      Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Text(_tx('اختصارات سريعة','Quick actions'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.w800)),
        const SizedBox(height:10),
        Wrap(spacing:8,runSpacing:8,children:[
          OutlinedButton.icon(onPressed:()=>setState(()=>tab=1),icon:const Icon(Icons.insights_outlined),label:Text(_tx('التحليل المالي','Financial analytics'))),
          OutlinedButton.icon(onPressed:()=>setState(()=>tab=2),icon:const Icon(Icons.forum_outlined),label:Text(_tx('محادثات العملاء','Customer chats'))),
          OutlinedButton.icon(onPressed:()=>setState(()=>tab=3),icon:const Icon(Icons.receipt_long_outlined),label:Text(_tx('الطلبات','Requests'))),
          OutlinedButton.icon(onPressed:()=>setState(()=>tab=4),icon:const Icon(Icons.notifications_outlined),label:Text(_tx('سجل النشاط','Activity log'))),
        ]),
      ]))),
      const SizedBox(height:16),
      Row(mainAxisAlignment:MainAxisAlignment.spaceBetween,children:[
        Text(_tx('عملاء يحتاجون متابعة','Customers needing follow-up'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
        if(urgentTickets.isNotEmpty)Chip(avatar:const Icon(Icons.priority_high,size:16),label:Text('${urgentTickets.length} ${_tx('عاجل','urgent')}')),
      ]),
      if(followUpStores.isEmpty)Padding(padding:const EdgeInsets.symmetric(vertical:10),child:Text(_tx('لا توجد محادثات دعم مفتوحة مرتبطة بالعملاء حاليًا.','No open support conversations are linked to customers.'),style:const TextStyle(color:Colors.white60))),
      ...followUpStores.map((s)=>Card(child:ListTile(
        onTap:()=>_showStoreDetails(s),
        leading:const Icon(Icons.support_agent,color:Color(0xFFD6AE6D)),
        title:Text(s['store_name']?.toString()??_ui('متجر')),
        subtitle:Text('${s['owner_name']??''} · ${s['open_support_tickets_count']??0} ${_tx('محادثة مفتوحة','open conversations')}\n${s['last_support_subject']??_tx('لا يوجد عنوان','No subject')}',maxLines:2,overflow:TextOverflow.ellipsis),
        trailing:const Icon(Icons.chevron_right),
      ))),
      const SizedBox(height:14),
      Text(_tx('أحدث نشاط','Recent activity'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
      if(notifications.isEmpty)Text(_tx('لا توجد أنشطة مسجلة حاليًا.','No recent activity.'),style:const TextStyle(color:Colors.white60)),
      ...notifications.take(5).map((n)=>ListTile(dense:true,contentPadding:EdgeInsets.zero,leading:Icon(_notificationIcon(n['type']?.toString()??''),color:themePresets[selectedThemeIndex.value].accent),title:Text(n['title']?.toString()??_ui('نشاط جديد')),subtitle:Text('${n['store_name']??''} · ${n['detail']??''}',maxLines:1,overflow:TextOverflow.ellipsis),trailing:Text(n['created_at']?.toString().split(' ').first??'',style:const TextStyle(fontSize:10)))),
      const SizedBox(height:16),
      Text(_tx('حسابات العملاء','Customer accounts'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
      ...stores.take(20).map((s)=>Card(child:ListTile(
        onTap:()=>_showStoreDetails(s),
        leading:const Icon(Icons.storefront_outlined),
        title:Text('${s['store_name']??_ui('متجر')}'),
        subtitle:Text('${s['owner_name']??''} · ${s['owner_email']??''}',maxLines:2,overflow:TextOverflow.ellipsis),
        trailing:Wrap(spacing:4,children:[
          Chip(label:Text('${s['plan']??''}')),
          PopupMenuButton<String>(tooltip:_tx('تغيير الباقة','Change plan'),onSelected:(v)=>_changePlan(s,v),itemBuilder:(c)=>const [PopupMenuItem(value:'free',child:Text('التجربة')),PopupMenuItem(value:'starter',child:Text('Starter')),PopupMenuItem(value:'pro',child:Text('Pro')),PopupMenuItem(value:'business',child:Text('Business'))]),
        ]),
      ))),
    ]));
  }
  Widget _overviewMetric(String title,String value,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>720?220:(MediaQuery.of(context).size.width-52)/2,child:Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
    Icon(icon,color:themePresets[selectedThemeIndex.value].accent),const SizedBox(height:8),Text(value,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(title,style:const TextStyle(color:Colors.white60,fontSize:12)),
  ]))));

  Widget _storeDetailRow(String label,dynamic value,{IconData icon=Icons.info_outline,VoidCallback? onTap}) {
    final text=(value==null||value.toString().trim().isEmpty)?_tx('غير مسجل','Not recorded'):value.toString();
    return ListTile(dense:true,onTap:onTap,leading:Icon(icon,color:themePresets[selectedThemeIndex.value].accent),title:Text(label,style:const TextStyle(color:Colors.white60,fontSize:12)),subtitle:Text(text,style:const TextStyle(fontWeight:FontWeight.w600)),trailing:onTap==null?null:const Icon(Icons.chevron_right,color:Colors.white54));
  }
  Future<void> _showCustomerTimeline(Map<String,dynamic> customer,BuildContext sheetContext) async {
    final userId=customer['owner_id']?.toString()??'';
    if(userId.isEmpty)return;
    try{
      final result=await Api.request('/api/admin/customers/${Uri.encodeComponent(userId)}/timeline',cookie:widget.cookie);
      final events=(result['events'] as List?)??[];
      if(!sheetContext.mounted)return;
      await showDialog<void>(context:sheetContext,builder:(d)=>AlertDialog(
        title:Text(_tx('السجل الزمني الموحد للعميل','Unified customer timeline')),
        content:SizedBox(width:560,height:500,child:events.isEmpty
          ?Center(child:Text(_tx('لا يوجد نشاط مسجل بعد.','No activity recorded yet.')))
          :ListView.separated(itemCount:events.length,separatorBuilder:(_,__)=>const Divider(height:12),itemBuilder:(context,index){
            final e=Map<String,dynamic>.from(events[index] as Map);
            final type=e['type']?.toString()??'';
            final icon=switch(type){'order'=>Icons.shopping_bag_outlined,'support'=>Icons.forum_outlined,'invoice'=>Icons.receipt_long_outlined,'feedback'=>Icons.star_outline,'notification'=>Icons.notifications_none,_=>Icons.person_outline};
            return ListTile(dense:true,contentPadding:EdgeInsets.zero,leading:Icon(icon,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),title:Text(e['title']?.toString()??''),subtitle:Text('${e['detail']??''}\n${e['created_at']??''}',maxLines:3,overflow:TextOverflow.ellipsis));
          })),
        actions:[TextButton(onPressed:()=>Navigator.pop(d),child:Text(_tx('إغلاق','Close')))],
      ));
    }catch(e){if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _showStoreDetails(dynamic store) async {
    final s=Map<String,dynamic>.from(store as Map);
    await showModalBottomSheet<void>(
      context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].surface,
      builder:(sheetContext)=>SafeArea(child:FractionallySizedBox(heightFactor:.88,child:Column(children:[
        Padding(padding:const EdgeInsets.fromLTRB(18,18,18,10),child:Row(children:[
          Icon(Icons.manage_accounts_outlined,color:themePresets[selectedThemeIndex.value].accent,size:26),
          const SizedBox(width:10),
          Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
            Text(_tx('تفاصيل حساب العميل','Customer account details'),style:const TextStyle(fontSize:19,fontWeight:FontWeight.w900)),
            Text((s['store_name']??_ui('متجر')).toString(),style:const TextStyle(color:Colors.white60)),
          ])),
          IconButton(onPressed:()=>Navigator.pop(sheetContext),icon:const Icon(Icons.close)),
        ])),
        const Divider(height:1),
        Padding(padding:const EdgeInsets.fromLTRB(16,12,16,4),child:SizedBox(width:double.infinity,child:FilledButton.icon(
          onPressed:()=>_openSubscriptionEditor(s,sheetContext),
          icon:const Icon(Icons.edit_calendar),
          label:Text(_tx('تعديل مدة وتاريخ الاشتراك','Edit subscription dates and term')),
        ))),
        Padding(padding:const EdgeInsets.fromLTRB(16,4,16,8),child:SizedBox(width:double.infinity,child:OutlinedButton.icon(
          onPressed:()=>_manageCustomerBan(s,sheetContext),
          icon:Icon(s['is_active']==0||s['ban_reason']!=null?Icons.lock_open:Icons.block),
          label:Text(s['is_active']==0||s['ban_reason']!=null?_tx('فك حظر الحساب','Unban account'):_tx('إيقاف / حظر الحساب','Suspend / ban account')),
        ))),
        Padding(padding:const EdgeInsets.fromLTRB(16,0,16,8),child:SizedBox(width:double.infinity,child:OutlinedButton.icon(
          onPressed:()=>_archiveCustomer(s,sheetContext),
          icon:const Icon(Icons.archive_outlined),
          label:Text(_tx('أرشفة الحساب مع الاحتفاظ بالسجلات','Archive account and retain records')),
        ))),
        Padding(padding:const EdgeInsets.fromLTRB(16,0,16,8),child:SizedBox(width:double.infinity,child:OutlinedButton.icon(
          onPressed:()=>_manageCustomerDevices(s,sheetContext),
          icon:const Icon(Icons.devices_other),
          label:Text(_tx('إدارة الأجهزة وحظر جهاز محدد','Manage devices and block a device')),
        ))),
        Padding(padding:const EdgeInsets.fromLTRB(16,0,16,8),child:SizedBox(width:double.infinity,child:OutlinedButton.icon(
          onPressed:()=>_showCustomerTimeline(s,sheetContext),
          icon:const Icon(Icons.timeline),
          label:Text(_tx('السجل الزمني الموحد للعميل','Unified customer timeline')),
        ))),
        Expanded(child:ListView(padding:const EdgeInsets.symmetric(vertical:8),children:[
          _storeDetailRow(_tx('اسم صاحب الحساب','Account owner'),s['owner_name'],icon:Icons.person_outline),
          _storeDetailRow(_tx('البريد الإلكتروني','Email'),s['owner_email'],icon:Icons.email_outlined),
          _storeDetailRow(_tx('رقم التواصل للمتجر','Store contact phone'),s['phone'],icon:Icons.phone_outlined),
          _storeDetailRow(_tx('اسم المتجر','Store name'),s['store_name'],icon:Icons.storefront_outlined),
          _storeDetailRow(_tx('معرّف المتجر','Store slug'),s['slug'],icon:Icons.link),
          _storeDetailRow(_tx('حالة الحساب','Account status'),_statusLabel(s['status']),icon:Icons.verified_user_outlined),
          _storeDetailRow(_tx('الباقة الحالية','Current plan'),s['plan'],icon:Icons.workspace_premium_outlined),
          _storeDetailRow(_tx('السعر الشهري','Monthly price'),s['monthly_price_egp']==null?null:'${s['monthly_price_egp']} ${_ui('جنيه')}',icon:Icons.payments_outlined),
          _storeDetailRow(_tx('تاريخ إنشاء الحساب','Account created'),s['created_at'],icon:Icons.calendar_today_outlined),
          _storeDetailRow(_tx('بداية الاشتراك · اضغط للتعديل','Subscription start · Tap to edit'),_subscriptionDateLabel(s['subscription_started_at']),icon:Icons.event_available_outlined,onTap:()=>_openSubscriptionEditor(s,sheetContext)),
          _storeDetailRow(_tx('نهاية الاشتراك · اضغط للتعديل','Subscription end · Tap to edit'),_subscriptionDateLabel(s['subscription_ends_at']),icon:Icons.event_busy_outlined,onTap:()=>_openSubscriptionEditor(s,sheetContext)),
          _storeDetailRow(_tx('نوع الاشتراك','Billing cycle'),s['subscription_cycle']=='yearly'?_tx('سنوي','Yearly'):_tx('شهري','Monthly'),icon:Icons.autorenew),
          _storeDetailRow(_tx('المبلغ المحصل','Billed amount'),s['subscription_amount_egp']==null?null:'${s['subscription_amount_egp']} ${_ui('جنيه')}',icon:Icons.payments_outlined),
          _storeDetailRow(_tx('عدد المنتجات','Products'),s['products_count'],icon:Icons.inventory_2_outlined),
          _storeDetailRow(_tx('عدد الطلبات','Orders'),s['orders_count'],icon:Icons.shopping_bag_outlined),
          _storeDetailRow(_tx('عدد محادثات الدعم','Support conversations'),s['support_tickets_count'],icon:Icons.forum_outlined),
          _storeDetailRow(_tx('محادثات تحتاج متابعة','Open support conversations'),s['open_support_tickets_count'],icon:Icons.support_agent),
          _storeDetailRow(_tx('آخر موضوع دعم','Latest support subject'),s['last_support_subject'],icon:Icons.chat_bubble_outline),
          _storeDetailRow(_tx('آخر نشاط دعم','Latest support activity'),s['last_support_at'],icon:Icons.history),
          _storeDetailRow(_tx('آخر طلب متجر','Latest store order'),s['last_order_at'],icon:Icons.shopping_bag_outlined),
        ])),
        Padding(padding:const EdgeInsets.all(14),child:SizedBox(width:double.infinity,child:FilledButton.icon(onPressed:()=>Navigator.pop(sheetContext),icon:const Icon(Icons.check),label:Text(_tx('تم','Done'))))),
      ]))),
    );
  }
  Future<void> _manageCustomerBan(Map<String,dynamic> customer,BuildContext sheetContext) async {
    final userId=customer['owner_id']?.toString()??'';
    if(userId.isEmpty)return;
    final reason=TextEditingController();
    final days=TextEditingController(text:'7');
    var permanent=false,saving=false;
    final isBanned=customer['is_active']==0||customer['is_active']==false||customer['ban_reason']!=null;
    if(isBanned){
      final confirm=await showDialog<bool>(context:sheetContext,builder:(d)=>AlertDialog(
        title:Text(_tx('فك حظر الحساب؟','Unban this account?')),
        content:Text(_tx('سيتمكن العميل من تسجيل الدخول مرة أخرى.','The customer will be able to sign in again.')),
        actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('فك الحظر','Unban')))],
      ));
      if(confirm!=true)return;
      try{
        await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}',method:'PATCH',body:{'action':'unban'},cookie:widget.cookie);
        await load();
        if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(_tx('تم فك حظر الحساب','Account unbanned'))));
      }catch(e){if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
      return;
    }
    await showDialog<void>(context:sheetContext,builder:(d)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('إيقاف حساب العميل','Suspend customer account')),
      content:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        TextField(controller:reason,minLines:2,maxLines:4,decoration:InputDecoration(labelText:_tx('سبب الإيقاف','Reason for suspension'))),
        const SizedBox(height:12),
        TextField(controller:days,enabled:!permanent,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_tx('مدة الإيقاف بالأيام','Duration in days'))),
        CheckboxListTile(contentPadding:EdgeInsets.zero,value:permanent,title:Text(_tx('إيقاف دائم','Permanent suspension')),onChanged:(v)=>setDialog(()=>permanent=v??false)),
      ])),
      actions:[
        TextButton(onPressed:saving?null:()=>Navigator.pop(d),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:saving?null:()async{
          final duration=int.tryParse(days.text.trim());
          if(reason.text.trim().length<3||(!permanent&&(duration==null||duration<1||duration>3650))){ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(_tx('اكتب السبب ومدة صحيحة من 1 إلى 3650 يومًا.','Enter a reason and a duration from 1 to 3650 days.'))));return;}
          setDialog(()=>saving=true);
          try{
            await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}',method:'PATCH',body:{'action':'ban','reason':reason.text.trim(),'duration_days':permanent?null:duration},cookie:widget.cookie);
            if(d.mounted)Navigator.pop(d);
            await load();
            if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(_tx('تم إيقاف حساب العميل','Customer account suspended'))));
          }catch(e){if(d.mounted)setDialog(()=>saving=false);if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },child:Text(saving?_tx('جاري الحفظ...','Saving...'):_tx('تأكيد الإيقاف','Confirm suspension'))),
      ],
    )));
    reason.dispose();days.dispose();
  }
  Future<void> _manageCustomerDevices(Map<String,dynamic> customer,BuildContext sheetContext) async {
    final userId=customer['owner_id']?.toString()??'';
    if(userId.isEmpty)return;
    List<dynamic> devices=[];
    try{final result=await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',cookie:widget.cookie);devices=(result['devices'] as List?)??[];}
    catch(e){if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));return;}
    if(!sheetContext.mounted)return;
    await showDialog<void>(context:sheetContext,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('أجهزة العميل المسجلة','Customer registered devices')),
      content:SizedBox(width:520,height:360,child:devices.isEmpty?Center(child:Text(_tx('لم يتم تسجيل أجهزة بعد. ستظهر الأجهزة بعد تسجيل دخول العميل من إصدار الموقع المحدّث.','No devices registered yet. Devices appear after sign-in from the updated website.'))):ListView(children:devices.map((device){
        final blocked=device['ban_reason']!=null;
        final hash=device['device_hash']?.toString()??'';
        return ListTile(
          contentPadding:EdgeInsets.zero,
          leading:Icon(blocked?Icons.phonelink_erase:Icons.devices_other,color:blocked?Colors.redAccent:themePresets[selectedThemeIndex.value].accent),
          title:Text(device['device_label']?.toString()??_tx('جهاز متصفح','Browser device'),maxLines:1,overflow:TextOverflow.ellipsis),
          subtitle:Text('${_tx('آخر ظهور','Last seen')}: ${device['last_seen_at']??'—'}${blocked?' · '+_tx('محظور','Blocked'):''}',maxLines:2,overflow:TextOverflow.ellipsis),
          trailing:TextButton(onPressed:()async{
            if(blocked){
              try{await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',method:'PATCH',body:{'action':'unban','device_hash':hash},cookie:widget.cookie);final r=await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',cookie:widget.cookie);setDialog(()=>devices=(r['devices'] as List?)??[]);}
              catch(e){if(dialog.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString())));}
            }else{
              final reason=TextEditingController(text:_tx('حظر الجهاز بقرار من الإدارة','Device blocked by platform administration'));
              final days=TextEditingController(text:'30');
              var permanent=false;
              final choice=await showDialog<bool>(context:dialog,builder:(d)=>StatefulBuilder(builder:(d,setD)=>AlertDialog(
                title:Text(_tx('حظر الجهاز','Block device')),
                content:Column(mainAxisSize:MainAxisSize.min,children:[
                  TextField(controller:reason,decoration:InputDecoration(labelText:_tx('السبب','Reason'))),
                  TextField(controller:days,enabled:!permanent,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_tx('المدة بالأيام','Duration in days'))),
                  CheckboxListTile(contentPadding:EdgeInsets.zero,value:permanent,title:Text(_tx('دائم','Permanent')),onChanged:(v)=>setD(()=>permanent=v??false)),
                ]),
                actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('حظر','Block')))],
              )));
              if(choice==true){
                final count=int.tryParse(days.text.trim());
                if(reason.text.trim().length>=3&&(permanent||(count!=null&&count>0&&count<=3650))){
                  try{await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',method:'PATCH',body:{'action':'ban','device_hash':hash,'reason':reason.text.trim(),'duration_days':permanent?null:count},cookie:widget.cookie);final r=await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',cookie:widget.cookie);setDialog(()=>devices=(r['devices'] as List?)??[]);}
                  catch(e){if(dialog.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString())));}
                }
              }
              reason.dispose();days.dispose();
            }
          },child:Text(blocked?_tx('فك الحظر','Unblock'):_tx('حظر','Block'))),
        );
      }).toList())),
      actions:[TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tx('إغلاق','Close')))],
    )));
  }
  Future<void> _restoreSupportTrash(dynamic item,{required bool message}) async {
    final ticketId=item['ticket_id']?.toString()??'';
    if(ticketId.isEmpty)return;
    try{
      await Api.request('/api/admin/support/${Uri.encodeComponent(ticketId)}',method:'PATCH',body:{
        'action':message?'restore_message':'restore_conversation',
        if(message)'message_id':item['message_id']?.toString()??'',
      },cookie:widget.cookie);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تمت الاستعادة من سلة المحذوفات','Restored from recycle bin'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _trashSupportConversation(dynamic ticket) async {
    final confirm=await showDialog<bool>(context:context,builder:(d)=>AlertDialog(
      title:Text(_tx('نقل المحادثة لسلة المحذوفات؟','Move conversation to recycle bin?')),
      content:Text(_tx('ستختفي من صندوق المحادثات النشطة، ويمكن استعادتها من سلة المحذوفات.','It will leave the active inbox and can be restored from the recycle bin.')),
      actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('نقل للسلة','Move to trash')))],
    ));
    if(confirm!=true)return;
    try{
      await Api.request('/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}',method:'PATCH',body:{'action':'delete_conversation','reason':'Moved to recycle bin by administrator'},cookie:widget.cookie);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم نقل المحادثة إلى سلة المحذوفات','Conversation moved to recycle bin'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _toggleSupportConversationBlock(dynamic ticket,bool currentlyBlocked) async {
    final reason=TextEditingController(text:_tx('إيقاف المحادثة بقرار من الإدارة','Conversation paused by platform administration'));
    if(!currentlyBlocked){
      final accepted=await showDialog<bool>(context:context,builder:(d)=>AlertDialog(
        title:Text(_tx('إيقاف هذه المحادثة فقط؟','Block this conversation only?')),
        content:TextField(controller:reason,minLines:2,maxLines:3,decoration:InputDecoration(labelText:_tx('سبب الإيقاف','Block reason'))),
        actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('إيقاف المحادثة','Block conversation')))],
      ));
      if(accepted!=true){reason.dispose();return;}
    }else{
      final accepted=await showDialog<bool>(context:context,builder:(d)=>AlertDialog(
        title:Text(_tx('إعادة فتح المحادثة؟','Unblock conversation?')),
        content:Text(_tx('سيتمكن العميل من إرسال رسائل جديدة في هذه المحادثة.','The customer will be able to send messages in this conversation again.')),
        actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('إعادة الفتح','Unblock')))],
      ));
      if(accepted!=true){reason.dispose();return;}
    }
    try{
      await Api.request('/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}',method:'PATCH',body:{'action':currentlyBlocked?'unblock':'block','reason':reason.text.trim()},cookie:widget.cookie);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx(currentlyBlocked?'تمت إعادة فتح المحادثة':'تم إيقاف المحادثة فقط','Conversation setting updated'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
    reason.dispose();
  }
  Future<void> _archiveCustomer(Map<String,dynamic> customer,BuildContext sheetContext) async {
    final userId=customer['owner_id']?.toString()??'';
    if(userId.isEmpty)return;
    final confirm=await showDialog<bool>(context:sheetContext,builder:(d)=>AlertDialog(
      title:Text(_tx('أرشفة حساب العميل؟','Archive customer account?')),
      content:Text(_tx('سيختفي الحساب من قائمة العملاء ولن يستطيع تسجيل الدخول. ستظل المحادثات والطلبات والفواتير محفوظة في الأرشيف الإداري.','The account will leave the customer list and sign-in will be disabled. Conversations, orders, and invoices remain preserved in the admin archive.')),
      actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('أرشفة الحساب','Archive account')))],
    ));
    if(confirm!=true)return;
    try{
      await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}',method:'PATCH',body:{'action':'archive'},cookie:widget.cookie);
      if(sheetContext.mounted)Navigator.pop(sheetContext);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تمت أرشفة الحساب والاحتفاظ بسجلاته','Account archived with records preserved'))));
    }catch(e){if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _openArchivedAccount(dynamic item) async {
    try{
      final result=await Api.request('/api/admin/archived-accounts/${Uri.encodeComponent(item['id'].toString())}',cookie:widget.cookie);
      final archive=Map<String,dynamic>.from(result['archive']??{}),snapshot=Map<String,dynamic>.from(archive['snapshot']??{});
      final products=(snapshot['products'] as List?)??[],orders=(snapshot['orders'] as List?)??[],tickets=(snapshot['support_tickets'] as List?)??[],invoices=(snapshot['subscription_invoices'] as List?)??[],messages=(snapshot['support_messages'] as List?)??[];
      if(!mounted)return;
      await showDialog<void>(context:context,builder:(d)=>AlertDialog(
        title:Text(_tx('سجل الحساب المؤرشف','Archived account record')),
        content:SizedBox(width:520,height:420,child:ListView(children:[
          Text('${archive['owner_name']??''} · ${archive['owner_email']??''}',style:const TextStyle(fontWeight:FontWeight.w900)),
          Text('${_tx('تاريخ الأرشفة','Archived')}: ${archive['deleted_at']??'—'}',style:const TextStyle(color:Colors.white60,fontSize:11)),
          const Divider(),
          Wrap(spacing:8,runSpacing:8,children:[
            _overviewMetric(_tx('المنتجات','Products'),products.length.toString(),Icons.inventory_2_outlined),
            _overviewMetric(_tx('الطلبات','Orders'),orders.length.toString(),Icons.shopping_bag_outlined),
            _overviewMetric(_tx('المحادثات','Conversations'),tickets.length.toString(),Icons.forum_outlined),
            _overviewMetric(_tx('الفواتير','Invoices'),invoices.length.toString(),Icons.receipt_long_outlined),
          ]),
          const SizedBox(height:10),
          Text(_tx('الفواتير المحفوظة','Preserved invoices'),style:const TextStyle(fontWeight:FontWeight.w800)),
          ...invoices.take(30).map((x)=>ListTile(dense:true,title:Text(x['description']?.toString()??''),subtitle:Text('${x['created_at']??''} · ${x['status']??''}'),trailing:Text('${x['amount_egp']??0} ${_ui('جنيه')}'))),
          Text(_tx('محادثات الدعم المحفوظة','Preserved support conversations'),style:const TextStyle(fontWeight:FontWeight.w800)),
          ...tickets.take(30).map((x)=>ListTile(dense:true,title:Text(x['subject']?.toString()??''),subtitle:Text('${x['created_at']??''} · ${x['status']??''}'))),
          Text('${_tx('عدد الرسائل المحفوظة','Preserved messages')}: ${messages.length}',style:const TextStyle(color:Colors.white60,fontSize:12)),
        ])),
        actions:[TextButton(onPressed:()=>Navigator.pop(d),child:Text(_tx('إغلاق','Close')))],
      ));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _reviewBanAppeal(dynamic appeal,String status) async {
    final id=appeal['id']?.toString()??'';
    if(id.isEmpty)return;
    try{
      await Api.request('/api/admin/ban-appeals/${Uri.encodeComponent(id)}',method:'PATCH',body:{'status':status},cookie:widget.cookie);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx(status=='approved'?'تم قبول الاعتراض وفك الحظر':'تم رفض الاعتراض','Appeal reviewed'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  String _subscriptionDateLabel(dynamic value){
    final ms=int.tryParse(value?.toString()??'');
    if(ms==null||ms<=0)return _tx('غير مسجل','Not recorded');
    final d=DateTime.fromMillisecondsSinceEpoch(ms);
    return '${d.day.toString().padLeft(2,'0')}/${d.month.toString().padLeft(2,'0')}/${d.year}';
  }
  Future<void> _openSubscriptionEditor(Map<String,dynamic> store,BuildContext sheetContext) async {
    try {
      final saved=await Navigator.of(sheetContext).push<bool>(MaterialPageRoute(builder:(_)=>SubscriptionEditorPage(store:store,cookie:widget.cookie,english:english)));
      if(saved==true&&mounted){
        if(sheetContext.mounted)Navigator.of(sheetContext).pop();
        await load();
        final refreshed=stores.firstWhere((x)=>x['store_id']==store['store_id'],orElse:()=>store);
        if(mounted)_showStoreDetails(refreshed);
      }
    } catch(e) {
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تعذر فتح إدارة الاشتراك')+': '+e.toString().replaceFirst('Exception: ',''))));
    }
  }
  Future<void> _changePlan(dynamic store,String plan) async {
    if(store['plan']==plan)return;
    try {
      await Api.request('/api/admin/${Uri.encodeComponent(store['store_id'].toString())}',method:'PATCH',body:{'plan':plan},cookie:widget.cookie);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم تغيير الباقة وتحديث السعر والثيم'))));
      await load();
    } catch(e) { if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ','')))); }
  }
  Widget _requests()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('الطلبات والمدفوعات','Requests & payments'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    Text(_tx('طلبات تغيير الباقة','Plan change requests'),style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(planRequests.isEmpty)Text(_tx('لا توجد طلبات تغيير باقة','No plan change requests')),
    ...planRequests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:const Icon(Icons.workspace_premium_outlined,color:Color(0xFFD6AE6D)),title:Text('${r['display_requested_plan']??r['requested_plan']??_ui('باقة')} · ${r['store_name']??''}'),subtitle:Text('${r['owner_email']??''} · ${_ui(r['billing_cycle']=='yearly'?'سنوي · 12 شهرًا':'شهري · شهر واحد')} · ${_ui('حالة الطلب:')} ${_statusLabel(r['status'])} · ${_ui('الدفع:')} ${_ui(r['payment_status']??'غير مطلوب/غير مسجل')}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewPlan(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_ui('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_ui('رفض')))]):Text(_statusLabel(r['status']))))),
    const SizedBox(height:18),Text(_tx('طلبات التجديد','Renewal requests'),style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(renewals.isEmpty)Text(_tx('لا توجد طلبات تجديد','No renewal requests')),
    ...renewals.take(50).map((r)=>Card(child:ListTile(leading:const Icon(Icons.autorenew,color:Color(0xFFD6AE6D)),title:Text('${r['store_name']??_ui('متجر')} · ${r['amount_egp']??0} ${_ui('جنيه')}'),subtitle:Text('${r['owner_email']??''} · ${_ui(r['billing_cycle']=='yearly'?'سنوي · 12 شهرًا':'شهري · شهر واحد')} · ${_statusLabel(r['status'])}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewRenewal(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_ui('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_ui('رفض')))]):Text(_statusLabel(r['status']))))),
    const SizedBox(height:18),Text(_tx('مراجعة عمليات الدفع','Payment review'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(requests.isEmpty)Text(_tx('لا توجد عمليات دفع','No payment transactions')),
    ...requests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:Icon(r['payment_status']=='completed'?Icons.verified:Icons.hourglass_top,color:r['payment_status']=='completed'?Colors.greenAccent:Colors.orangeAccent),title:Text('${r['requested_plan']??_ui('طلب')} · ${r['amount_egp']??0} ${_ui('جنيه')}'),subtitle:Text('${r['store_name']??''} · ${r['owner_email']??''}\n${_ui(r['billing_cycle']=='yearly'?'سنوي · 12 شهرًا':'شهري · شهر واحد')} · ${_ui(r['payment_status']=='completed'?'تم التحقق من الدفع':'بانتظار التحقق من الدفع')} · ${_ui('حالة الطلب:')} ${_statusLabel(r['request_status']??'لم يُنشأ بعد')}'),trailing:r['request_status']=='pending'&&r['payment_status']=='completed'?Wrap(spacing:4,children:[IconButton(tooltip:_tx('موافقة على الباقة','Approve plan'),onPressed:()=>_reviewPlan(r['id'].toString(),'approved'),icon:const Icon(Icons.check_circle,color:Colors.greenAccent)),IconButton(tooltip:_tx('رفض الطلب','Reject request'),onPressed:()=>_reviewPlan(r['id'].toString(),'rejected'),icon:const Icon(Icons.cancel_outlined,color:Colors.redAccent))]):Text(_statusLabel(r['payment_status'])))))
  ]));
  Future<void> _reviewPlan(String id,String decision) async {try{await Api.request('/api/admin/plan-requests/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui(decision=='approved'?'تمت الموافقة على تغيير الباقة':'تم رفض طلب تغيير الباقة'))));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Future<void> _reviewRenewal(String id,String decision) async {try{await Api.request('/api/admin/renewals/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui(decision=='approved'?'تم اعتماد التجديد':'تم رفض التجديد'))));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Widget _notifications()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('الإشعارات والنشاط','Notifications and activity'),style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:12),
    if(notifications.isEmpty)Text(_tx('لا توجد أنشطة مسجلة حاليًا','No activity recorded yet.')),
    ...notifications.map((n)=>Card(child:ListTile(leading:Icon(_notificationIcon(n['type']?.toString()??''),color:const Color(0xFFD6AE6D)),title:Text(n['title']?.toString()??_ui('نشاط جديد')),subtitle:Text('${n['store_name']??''} · ${n['detail']??''}'),trailing:Text(n['created_at']?.toString().split(' ').first??''))))
  ]));
  IconData _notificationIcon(String type)=>switch(type){'payment'=>Icons.payments_outlined,'renewal'=>Icons.autorenew,'plan'=>Icons.workspace_premium_outlined,'order'=>Icons.shopping_bag_outlined,'support'=>Icons.support_agent,'login'=>Icons.login,_=>Icons.notifications_outlined};
  Future<void> _showPlatformControls() async {
    Map<String,dynamic> planData,settingsData;
    try{
      planData=await Api.request('/api/admin/plans',cookie:widget.cookie);
      settingsData=await Api.request('/api/admin/settings',cookie:widget.cookie);
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));return;}
    final plans=(planData['plans'] as List? ?? []).map((x)=>Map<String,dynamic>.from(x as Map)).toList();
    final discounts=Map<String,dynamic>.from(planData['discounts']??{'discount_monthly_percent':0,'discount_yearly_percent':30});
    final discountControllers={'discount_monthly_percent':TextEditingController(text:discounts['discount_monthly_percent'].toString()),'discount_yearly_percent':TextEditingController(text:discounts['discount_yearly_percent'].toString())};
    final settings=Map<String,dynamic>.from(settingsData['settings']??{});
    final editors=<String,Map<String,TextEditingController>>{};
    final levels=<String,Map<String,String>>{};
    final active=<String,bool>{};
    for(final p in plans){
      final code=p['code'].toString();
      editors[code]={
        'name':TextEditingController(text:p['name']?.toString()??''),
        'price':TextEditingController(text:p['monthly_price']?.toString()??'0'),
        'description':TextEditingController(text:p['description']?.toString()??''),
        'products':TextEditingController(text:p['products_limit']?.toString()??'10'),
        'orders':TextEditingController(text:p['monthly_orders_limit']?.toString()??'30'),
        'themes':TextEditingController(text:p['theme_count']?.toString()??'3'),
        'sort':TextEditingController(text:p['sort_order']?.toString()??'0'),
      };
      levels[code]={'inventory':p['inventory_level']?.toString()??'basic','analytics':p['analytics_level']?.toString()??'basic','customization':p['customization_level']?.toString()??'limited','support':p['priority_support']?.toString()??'0'};
      active[code]=p['is_active']==1||p['is_active']==true;
    }
    final paymentControllers={
      'wallet':TextEditingController(text:settings['payment_wallet_number']?.toString()??''),
      'instapay':TextEditingController(text:settings['payment_instapay_username']?.toString()??''),
      'telda':TextEditingController(text:settings['payment_telda_username']?.toString()??''),
      'whatsapp':TextEditingController(text:settings['support_whatsapp_number']?.toString()??''),
    };
    var walletEnabled=settings['payment_wallet_enabled']!='0';
    var instaEnabled=settings['payment_instapay_enabled']!='0';
    var teldaEnabled=settings['payment_telda_enabled']!='0';
    var callMode=(settings['video_calls_enabled']=='1'||settings['video_calls_enabled']==1||settings['video_calls_enabled']==true)?'audio_video':(settings['voice_calls_enabled']=='1'||settings['voice_calls_enabled']==1||settings['voice_calls_enabled']==true)?'audio':'off';
    var saving=false;
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
        return SafeArea(child:Padding(
      padding:EdgeInsets.only(left:16,right:16,top:18,bottom:MediaQuery.viewInsetsOf(ctx).bottom+12),
      child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.9,child:Column(children:[
        Row(children:[const Icon(Icons.tune,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_ui('مركز التحكم في الباقات والدفع'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        Expanded(child:ListView(children:[
          Text(_ui('نسب الخصم'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
          Text(_ui('كل نسبة مستقلة. اكتب 0% لإلغاء الخصم تمامًا.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
          Row(children:[
            Expanded(child:TextField(keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('خصم الشهري %')),controller:discountControllers['discount_monthly_percent'],onChanged:(v)=>discounts['discount_monthly_percent']=int.tryParse(v)??0)),
            const SizedBox(width:10),
            Expanded(child:TextField(keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('خصم السنوي %')),controller:discountControllers['discount_yearly_percent'],onChanged:(v)=>discounts['discount_yearly_percent']=int.tryParse(v)??0)),
          ]),
          const SizedBox(height:16),Text(_ui('إعداد كل باقة'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
          ...plans.map((p){final code=p['code'].toString(),e=editors[code]!,l=levels[code]!;return Card(child:Padding(padding:const EdgeInsets.all(12),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
            Row(children:[Expanded(child:Text(_ui(code.toUpperCase()),style:const TextStyle(fontWeight:FontWeight.w900,color:Color(0xFFD6AE6D)))),Switch(value:active[code]??true,onChanged:code=='free'?null:(v)=>setSheet(()=>active[code]=v)),Text(_ui('متاحة'))]),
            TextField(controller:e['name'],decoration:InputDecoration(labelText:_ui('اسم الباقة'))),
            TextField(controller:e['price'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('السعر الأساسي الشهري بالجنيه')),enabled:code!='free'),
            TextField(controller:e['description'],maxLines:2,decoration:InputDecoration(labelText:_ui('وصف الباقة'))),
            TextField(controller:e['sort'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('ترتيب الظهور'))),
            Row(children:[Expanded(child:TextField(controller:e['products'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('حد المنتجات · -1 غير محدود')))),const SizedBox(width:8),Expanded(child:TextField(controller:e['orders'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('حد الطلبات · -1 غير محدود'))))]),
            Row(children:[Expanded(child:TextField(controller:e['themes'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('عدد الثيمات')))),const SizedBox(width:8),Expanded(child:DropdownButtonFormField<String>(initialValue:l['inventory'],decoration:InputDecoration(labelText:_ui('المخزون')),items:[DropdownMenuItem(value:'basic',child:Text(_ui('أساسي'))),DropdownMenuItem(value:'advanced',child:Text(_ui('متقدم')))],onChanged:(v)=>setSheet(()=>l['inventory']=v??'basic')))]),
            Row(children:[Expanded(child:DropdownButtonFormField<String>(initialValue:l['analytics'],decoration:InputDecoration(labelText:_ui('التحليلات')),items:[DropdownMenuItem(value:'basic',child:Text(_ui('أساسي'))),DropdownMenuItem(value:'advanced',child:Text(_ui('متقدم')))],onChanged:(v)=>setSheet(()=>l['analytics']=v??'basic'))),const SizedBox(width:8),Expanded(child:DropdownButtonFormField<String>(initialValue:l['customization'],decoration:InputDecoration(labelText:_ui('التخصيص')),items:[DropdownMenuItem(value:'limited',child:Text(_ui('محدود'))),DropdownMenuItem(value:'enhanced',child:Text(_ui('محسن'))),DropdownMenuItem(value:'full',child:Text(_ui('كامل')))],onChanged:(v)=>setSheet(()=>l['customization']=v??'limited')))]),
            DropdownButtonFormField<String>(initialValue:l['support'],decoration:InputDecoration(labelText:_ui('مستوى الدعم')),items:[DropdownMenuItem(value:'0',child:Text(_ui('عادي'))),DropdownMenuItem(value:'1',child:Text(_ui('أولوية'))),DropdownMenuItem(value:'2',child:Text(_ui('أولوية قصوى')))],onChanged:(v)=>setSheet(()=>l['support']=v??'0')),
          ])));}),
          const SizedBox(height:18),Text(_ui('إتاحة المكالمات للعملاء'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
          Text(_ui('تحكم مركزي في ظهور خيارات الاتصال داخل واجهة العملاء.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
          const SizedBox(height:8),
          DropdownButtonFormField<String>(initialValue:callMode,decoration:InputDecoration(labelText:_ui('وضع المكالمات')),items:[
            DropdownMenuItem(value:'off',child:Text(_ui('إيقاف كل المكالمات وإخفاء الخيار'))),
            DropdownMenuItem(value:'audio',child:Text(_ui('مكالمات صوتية فقط'))),
            DropdownMenuItem(value:'audio_video',child:Text(_ui('مكالمات صوت وفيديو'))),
          ],onChanged:(v)=>setSheet(()=>callMode=v??'off')),
          const SizedBox(height:18),Text(_ui('وسائل الدفع لتجديد الاشتراكات'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
          TextField(controller:paymentControllers['wallet'],decoration:InputDecoration(labelText:_ui('رقم المحفظة'))),
          SwitchListTile(contentPadding:EdgeInsets.zero,value:walletEnabled,title:Text(_ui('تفعيل المحفظة')),onChanged:(v)=>setSheet(()=>walletEnabled=v)),
          TextField(controller:paymentControllers['instapay'],decoration:InputDecoration(labelText:_ui('عنوان InstaPay'))),
          SwitchListTile(contentPadding:EdgeInsets.zero,value:instaEnabled,title:Text(_ui('تفعيل InstaPay')),onChanged:(v)=>setSheet(()=>instaEnabled=v)),
          TextField(controller:paymentControllers['telda'],decoration:InputDecoration(labelText:_ui('اسم مستخدم Telda'))),
          SwitchListTile(contentPadding:EdgeInsets.zero,value:teldaEnabled,title:Text(_ui('تفعيل Telda')),onChanged:(v)=>setSheet(()=>teldaEnabled=v)),
          TextField(controller:paymentControllers['whatsapp'],decoration:InputDecoration(labelText:_ui('رقم واتساب الدعم (اختياري)'))),
        ])),
        SizedBox(width:double.infinity,child:FilledButton.icon(onPressed:saving?null:()async{
          setSheet(()=>saving=true);
          try{
            final payload=plans.map((p){final code=p['code'].toString(),e=editors[code]!,l=levels[code]!;return {'code':code,'name':e['name']!.text.trim(),'monthly_price':code=='free'?0:(int.tryParse(e['price']!.text)??-1),'description':e['description']!.text.trim(),'is_active':active[code]??true,'products_limit':int.tryParse(e['products']!.text)??0,'monthly_orders_limit':int.tryParse(e['orders']!.text)??0,'theme_count':int.tryParse(e['themes']!.text)??0,'sort_order':int.tryParse(e['sort']!.text)??0,'inventory_level':l['inventory'],'analytics_level':l['analytics'],'customization_level':l['customization'],'priority_support':int.tryParse(l['support']??'0')??0};}).toList();
            await Api.request('/api/admin/plans',method:'PATCH',body:{'plans':payload,'discounts':discounts},cookie:widget.cookie);
            await Api.request('/api/admin/settings',method:'PATCH',body:{'payment_wallet_number':paymentControllers['wallet']!.text.trim(),'payment_instapay_username':paymentControllers['instapay']!.text.trim(),'payment_telda_username':paymentControllers['telda']!.text.trim(),'support_whatsapp_number':paymentControllers['whatsapp']!.text.trim(),'payment_wallet_enabled':walletEnabled,'payment_instapay_enabled':instaEnabled,'payment_telda_enabled':teldaEnabled,'call_mode':callMode,'voice_calls_enabled':callMode!='off','video_calls_enabled':callMode=='audio_video'},cookie:widget.cookie);
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم حفظ إعدادات الباقات والخصومات ووسائل الدفع'))));
            if(ctx.mounted)Navigator.pop(ctx);
          }catch(e){setSheet(()=>saving=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.save),label:Text(_ui('حفظ كل الإعدادات')))),
      ]))),
      );}));
    for(final group in editors.values){for(final controller in group.values){controller.dispose();}}
    for(final controller in paymentControllers.values){controller.dispose();}
    for(final controller in discountControllers.values){controller.dispose();}
  }
  void _previewSound(String key) {
    switch (key) {
      case 'sound_menu_click':
        _playMenuClick();
        break;
      case 'sound_success':
        _playFeedback(true);
        break;
      case 'sound_error':
        _playFeedback(false);
        break;
      case 'sound_notification':
        _playNotification();
        break;
    }
  }

  Future<void> _restoreDefaultSoundLevels() async {
    const defaults = <String, String>{
      'sound_menu_click': '.18',
      'sound_success': '.62',
      'sound_error': '.82',
      'sound_notification': '.24',
    };
    try {
      await Future.wait(defaults.entries.map((entry) => storage.write(key: entry.key, value: entry.value)));
      _menuClickVolume = .18;
      _successFeedbackVolume = .62;
      _errorFeedbackVolume = .82;
      _notificationVolume = .24;
      if (mounted) setState(() {});
    } catch (error, stackTrace) {
      debugPrint('KHOFASH audio settings reset failed: $error');
      debugPrintStack(stackTrace: stackTrace);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(_ui('تعذر استعادة مستويات الصوت'))),
        );
      }
    }
  }

  Widget _soundSlider(String label,double value,String key)=>Padding(
    padding:const EdgeInsets.only(top:10),
    child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[
        Expanded(child:Text(label)),
        Text('${(value*100).round()}%'),
        IconButton(
          tooltip:_ui('تجربة الصوت'),
          onPressed:()=>_previewSound(key),
          icon:const Icon(Icons.play_arrow_rounded),
        ),
      ]),
      Slider(value:value.clamp(0.0,1.0).toDouble(),min:0,max:1,onChanged:(v)=>_saveSoundLevel(key,v)),
    ]),
  );
  Future<void> _saveSoundLevel(String key,double value) async {
    final v=value.clamp(0.0,1.0).toDouble();
    if(key=='sound_menu_click')_menuClickVolume=v;
    if(key=='sound_success')_successFeedbackVolume=v;
    if(key=='sound_error')_errorFeedbackVolume=v;
    if(key=='sound_notification')_notificationVolume=v;
    await storage.write(key:key,value:v.toStringAsFixed(2));
    if(mounted)setState((){});
  }
  Future<void> _showSystemHealth() async {
    var loading=true,started=false;
    final checks=<Map<String,dynamic>>[];
    Future<void> refresh(StateSetter setSheet) async {
      loading=true;
      checks.clear();
      setSheet((){});
      const probes=<({String label,String path})>[
        (label:'تسجيل الإدارة',path:'/api/admin/auth/me'),
        (label:'إعدادات المنصة',path:'/api/admin/settings'),
        (label:'بيانات العملاء',path:'/api/admin/stores'),
        (label:'البيانات المالية',path:'/api/admin/finance'),
        (label:'الإشعارات',path:'/api/admin/notifications'),
      ];
      final results=await Future.wait(probes.map((probe) async {
        final watch=Stopwatch()..start();
        try {
          await Api.request(probe.path,cookie:widget.cookie).timeout(const Duration(seconds:12));
          watch.stop();
          return <String,dynamic>{'label':probe.label,'ok':true,'ms':watch.elapsedMilliseconds,'error':''};
        } catch(e) {
          watch.stop();
          return <String,dynamic>{'label':probe.label,'ok':false,'ms':watch.elapsedMilliseconds,'error':e.toString().replaceFirst('Exception: ','')};
        }
      }));
      checks.addAll(results);
      loading=false;
      if(mounted)setSheet((){});
    }
    await showModalBottomSheet<void>(
      context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,
      builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
        if(!started){started=true;Future.microtask(()=>refresh(setSheet));}
        final healthy=checks.where((x)=>x['ok']==true).length;
        return SafeArea(child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.78,child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
          Row(children:[
            Icon(Icons.monitor_heart_outlined,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),
            const SizedBox(width:9),
            Expanded(child:Text(_tx('صحة النظام','System health'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),
            IconButton(onPressed:loading?null:()=>refresh(setSheet),icon:const Icon(Icons.refresh)),
            IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close)),
          ]),
          Text(loading?_tx('جاري فحص خدمات المنصة...','Checking platform services...'):'$healthy / ${checks.length} ${_tx('خدمات تعمل','services operational')}',style:TextStyle(color:!loading&&healthy==checks.length?Colors.lightGreenAccent:Colors.white70,fontWeight:FontWeight.w700)),
          const SizedBox(height:12),
          if(loading)const LinearProgressIndicator(minHeight:3),
          Expanded(child:loading?const Center(child:CircularProgressIndicator()):ListView.separated(
            itemCount:checks.length,separatorBuilder:(_,__)=>const Divider(height:1),
            itemBuilder:(context,index){
              final item=checks[index],ok=item['ok']==true;
              return ListTile(
                contentPadding:EdgeInsets.zero,
                leading:Icon(ok?Icons.check_circle_rounded:Icons.error_outline_rounded,color:ok?Colors.lightGreenAccent:Colors.redAccent),
                title:Text(item['label'].toString(),style:const TextStyle(fontWeight:FontWeight.w800)),
                subtitle:Text(ok?'${item['ms']} ms':item['error'].toString(),maxLines:2,overflow:TextOverflow.ellipsis,style:TextStyle(fontSize:11,color:ok?Colors.white54:Colors.orangeAccent)),
                trailing:Text(ok?_tx('يعمل','Online'):_tx('تعطل','Issue'),style:TextStyle(fontSize:11,fontWeight:FontWeight.w800,color:ok?Colors.lightGreenAccent:Colors.redAccent)),
              );
            },
          )),
          Text(_tx('الفحص يقيس استجابة واجهات API الأساسية باستخدام جلسة الإدارة الحالية.','Checks core API response using the current admin session.'),style:const TextStyle(color:Colors.white38,fontSize:10)),
        ]))));
      }),
    );
  }

  Future<void> _showServiceStatus() async {
    Map<String,dynamic> settings={};
    try{
      final result=await Api.request('/api/admin/settings',cookie:widget.cookie);
      settings=Map<String,dynamic>.from(result['settings']??{});
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));return;}
    var status=(settings['service_status']??'operational').toString();
    final message=TextEditingController(text:settings['service_message']?.toString()??'');
    var saving=false;
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet)=>SafeArea(child:Padding(
      padding:EdgeInsets.fromLTRB(16,18,16,MediaQuery.viewInsetsOf(ctx).bottom+14),
      child:Column(mainAxisSize:MainAxisSize.min,crossAxisAlignment:CrossAxisAlignment.stretch,children:[
        Row(children:[const Icon(Icons.health_and_safety_outlined,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_tx('حالة الخدمة والصيانة','Service status & maintenance'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        DropdownButtonFormField<String>(initialValue:status,decoration:InputDecoration(labelText:_tx('حالة المنصة','Platform status')),items:[
          DropdownMenuItem(value:'operational',child:Text(_tx('تعمل بشكل طبيعي','Operational'))),
          DropdownMenuItem(value:'degraded',child:Text(_tx('أداء أبطأ من المعتاد','Degraded performance'))),
          DropdownMenuItem(value:'maintenance',child:Text(_tx('صيانة','Maintenance'))),
        ],onChanged:(v)=>setSheet(()=>status=v??'operational')),
        const SizedBox(height:12),
        TextField(controller:message,maxLength:240,maxLines:3,decoration:InputDecoration(labelText:_tx('رسالة تظهر للعملاء','Customer-facing message'),hintText:_tx('اكتب تفاصيل الحالة أو موعد الصيانة','Describe the service status or maintenance window'))),
        const SizedBox(height:10),
        FilledButton.icon(onPressed:saving?null:()async{
          setSheet(()=>saving=true);
          try{
            await Api.request('/api/admin/settings',method:'PATCH',body:{'service_status':status,'service_message':message.text.trim()},cookie:widget.cookie);
            if(ctx.mounted)Navigator.pop(ctx);
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم تحديث حالة الخدمة','Service status updated'))));
          }catch(e){
            if(ctx.mounted)setSheet(()=>saving=false);
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));
          }
        },icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.save),label:Text(_tx('حفظ حالة الخدمة','Save service status'))),
      ]),
    ))));
    message.dispose();
  }

  Future<void> _showAutomationRules() async {
    var loading=true,saving=false,started=false;
    List<Map<String,dynamic>> rules=[];
    String? error;
    Future<void> refresh(StateSetter setSheet) async {
      try{
        final result=await Api.request('/api/admin/automation-rules',cookie:widget.cookie);
        rules=(result['rules'] as List? ?? []).map((x)=>Map<String,dynamic>.from(x as Map)).toList();
        error=null;
      }catch(e){error=e.toString().replaceFirst('Exception: ','');}
      loading=false;
      if(mounted)setSheet((){});
    }
    await showModalBottomSheet<void>(
      context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,
      builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
        if(loading&&!started){started=true;unawaited(refresh(setSheet));}
        return SafeArea(child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.72,child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
          Row(children:[const Icon(Icons.auto_awesome,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_tx('الأتمتة الذكية','Automation rules'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
          Text(_tx('تحكم في الرسائل والتنبيهات التي ينفذها النظام تلقائيًا للعملاء.','Control the messages and reminders the platform sends automatically.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
          const Divider(height:22),
          Expanded(child:loading?const Center(child:CircularProgressIndicator()):error!=null?Center(child:Text(error!)):ListView(children:[
            for(final rule in rules)SwitchListTile(
              contentPadding:EdgeInsets.zero,
              title:Text(rule['label']?.toString()??''),
              subtitle:Text(rule['key']?.toString()??'',style:const TextStyle(fontSize:10,color:Colors.white38)),
              value:rule['enabled']==true,
              onChanged:saving?null:(value)async{
                final previous=rule['enabled']==true;
                setSheet(()=>rule['enabled']=value);
                saving=true;
                try{
                  await Api.request('/api/admin/automation-rules',method:'PATCH',body:{'rules':[{'key':rule['key'],'enabled':value}]},cookie:widget.cookie);
                  if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم حفظ قاعدة الأتمتة','Automation rule saved'))));
                }catch(e){
                  setSheet(()=>rule['enabled']=previous);
                  if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));
                }
                saving=false;
                if(ctx.mounted)setSheet((){});
              },
            ),
          ])),
          OutlinedButton.icon(onPressed:loading?null:()=>refresh(setSheet),icon:const Icon(Icons.refresh),label:Text(_tx('تحديث القواعد','Refresh rules'))),
        ]))));
      }),
    );
  }

  Future<void> _showAuditLog() async {
    var loading=true;
    List<dynamic> logs=[];
    String error='';
    Future<void> refresh(StateSetter setSheet) async {
      try{final result=await Api.request('/api/admin/audit?limit=150',cookie:widget.cookie);logs=(result['logs'] as List?)??[];error='';}
      catch(e){error=e.toString().replaceFirst('Exception: ','');}
      loading=false;
      setSheet((){});
    }
    var started=false;
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
      if(!started){started=true;Future.microtask(()=>refresh(setSheet));}
      return SafeArea(child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.82,child:Padding(padding:const EdgeInsets.all(16),child:Column(children:[
        Row(children:[const Icon(Icons.history,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_tx('سجل نشاط الإدارة','Admin activity log'),style:const TextStyle(fontSize:19,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>refresh(setSheet),icon:const Icon(Icons.refresh)),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        const Divider(),
        Expanded(child:loading?const Center(child:CircularProgressIndicator()):error.isNotEmpty?Center(child:Text(error)):logs.isEmpty?Center(child:Text(_tx('لا توجد أنشطة مسجلة بعد.','No activity recorded yet.'))):ListView.separated(itemCount:logs.length,separatorBuilder:(_,__)=>const Divider(height:1),itemBuilder:(context,index){
          final item=Map<String,dynamic>.from(logs[index] as Map),details=Map<String,dynamic>.from(item['details']??{});
          final detailText=details.entries.map((e)=>'${e.key}: ${e.value}').join(' · ');
          return ListTile(dense:true,leading:const Icon(Icons.shield_outlined,color:Color(0xFFD6AE6D)),title:Text(item['action']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.w800)),subtitle:Text([item['actor_email']?.toString()??'',item['entity_type']?.toString()??'',detailText,item['created_at']?.toString()??''].where((x)=>x.isNotEmpty).join('\n'),style:const TextStyle(fontSize:11)),isThreeLine:true);
        })),
      ]))));
    }));
  }

  Future<void> _showTelegramSettings() async {
    final token=TextEditingController();
    var connected=false,managed=false,saving=false,username='';
    String? status;
    try{
      final r=await Api.request('/api/admin/telegram/config',cookie:widget.cookie);
      connected=r['connected']==true;
      managed=r['managed_by_environment']==true;
      username=r['username']?.toString()??'';
      status=connected?_tx('البوت متصل','Bot connected'):_tx('غير متصل','Not connected');
    }catch(e){status=e.toString().replaceFirst('Exception: ','');}
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet)=>SafeArea(child:Padding(
      padding:EdgeInsets.fromLTRB(16,18,16,MediaQuery.viewInsetsOf(ctx).bottom+14),
      child:Column(mainAxisSize:MainAxisSize.min,crossAxisAlignment:CrossAxisAlignment.stretch,children:[
        Row(children:[const Icon(Icons.telegram,color:Color(0xFF55B8E8),size:28),const SizedBox(width:10),Expanded(child:Text(_tx('ربط بوت تيليجرام','Connect Telegram bot'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        const SizedBox(height:8),
        Text(status??'',style:TextStyle(color:connected?Colors.lightGreenAccent:Colors.white70,fontWeight:FontWeight.w700)),
        if(username.isNotEmpty)Text('@$username',style:const TextStyle(color:Colors.white60)),
        if(managed)Padding(padding:const EdgeInsets.only(top:8),child:Text(_tx('التوكن مُدار من أسرار Cloudflare ولا يمكن تغييره من التطبيق.','This token is managed by Cloudflare secrets and cannot be changed here.'),style:const TextStyle(color:Colors.white60,fontSize:12))),
        if(!managed) ...[
          const SizedBox(height:12),
          TextField(controller:token,obscureText:true,autocorrect:false,enableSuggestions:false,decoration:InputDecoration(labelText:_tx('Bot Token','Bot Token'),hintText:'123456:ABC...',prefixIcon:const Icon(Icons.key_outlined))),
          const SizedBox(height:10),
          FilledButton.icon(onPressed:saving?null:()async{
            if(token.text.trim().isEmpty)return;
            setSheet(()=>saving=true);
            try{
              final result=await Api.request('/api/admin/telegram/config',method:'POST',body:{'token':token.text.trim()},cookie:widget.cookie);
              connected=true;username=result['username']?.toString()??'';token.clear();
              status=_tx('تم التحقق من البوت وحفظ التوكن بشكل مشفر','Bot verified and token stored encrypted');
            }catch(e){status=e.toString().replaceFirst('Exception: ','');}
            if(ctx.mounted)setSheet((){saving=false;});
          },icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.verified_user_outlined),label:Text(_tx('تحقق واحفظ بأمان','Verify and save securely'))),
        ],
        const SizedBox(height:8),
        OutlinedButton.icon(onPressed:!connected||saving?null:()async{
          setSheet(()=>saving=true);
          try{await Api.request('/api/admin/telegram/setup',method:'POST',body:{},cookie:widget.cookie);status=_tx('تم ربط Webhook بنجاح','Webhook connected successfully');}
          catch(e){status=e.toString().replaceFirst('Exception: ','');}
          if(ctx.mounted)setSheet((){saving=false;});
        },icon:const Icon(Icons.link),label:Text(_tx('اختبار الربط وتفعيل Webhook','Test connection and enable webhook'))),
        if(connected&&!managed)TextButton.icon(onPressed:saving?null:()async{
          setSheet(()=>saving=true);
          try{await Api.request('/api/admin/telegram/config',method:'DELETE',cookie:widget.cookie);connected=false;username='';status=_tx('تم فصل البوت','Bot disconnected');}
          catch(e){status=e.toString().replaceFirst('Exception: ','');}
          if(ctx.mounted)setSheet((){saving=false;});
        },icon:const Icon(Icons.link_off,color:Colors.redAccent),label:Text(_tx('فصل البوت','Disconnect bot'))),
        if(status!=null)Padding(padding:const EdgeInsets.only(top:8),child:Text(status!,style:const TextStyle(color:Colors.white70,fontSize:12))),
      ]),
    ))));
    token.dispose();
  }
  Future<void> _showCoupons() async {
    final code=TextEditingController(),discount=TextEditingController(text:'10'),limit=TextEditingController(text:'100');
    var loading=true,creating=false;List<dynamic> coupons=[];
    Future<void> refresh(StateSetter setSheet) async {try{final r=await Api.request('/api/admin/coupons',cookie:widget.cookie);coupons=(r['coupons'] as List?)??[];}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}loading=false;setSheet((){});}
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
      if(loading)unawaited(refresh(setSheet));
      return SafeArea(child:Padding(padding:EdgeInsets.fromLTRB(16,16,16,MediaQuery.viewInsetsOf(ctx).bottom+12),child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.88,child:Column(children:[
        Row(children:[const Icon(Icons.confirmation_number_outlined,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_ui('إدارة كوبونات الاشتراك'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        const SizedBox(height:10),
        TextField(controller:code,decoration:InputDecoration(labelText:_ui('كود الخصم'),hintText:'KHOFASH10',suffixIcon:IconButton(tooltip:_ui('توليد كود'),onPressed:()=>setSheet(()=>code.text='KH'+DateTime.now().millisecondsSinceEpoch.toRadixString(36).toUpperCase()),icon:const Icon(Icons.auto_awesome)))),
        Row(children:[Expanded(child:TextField(controller:discount,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('نسبة الخصم %')))),const SizedBox(width:10),Expanded(child:TextField(controller:limit,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('الحد الأقصى للاستخدام'))))]),
        const SizedBox(height:10),
        SizedBox(width:double.infinity,child:FilledButton.icon(onPressed:creating?null:()async{
          final pct=int.tryParse(discount.text.trim()),max=int.tryParse(limit.text.trim());
          if(code.text.trim().length<4||pct==null||max==null){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('راجع الكود ونسبة الخصم وحد الاستخدام'))));return;}
          setSheet(()=>creating=true);
          try{await Api.request('/api/admin/coupons',method:'POST',body:{'code':code.text.trim(),'discount_percent':pct,'max_uses':max},cookie:widget.cookie);code.clear();await refresh(setSheet);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم إنشاء الكوبون'))));}
          catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
          if(ctx.mounted)setSheet(()=>creating=false);
        },icon:creating?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.add),label:Text(_ui('إنشاء كوبون')))),
        const Divider(height:24),
        Expanded(child:loading?const Center(child:CircularProgressIndicator()):coupons.isEmpty?Center(child:Text(_ui('لا توجد كوبونات حتى الآن'))):ListView(children:coupons.map((raw){final c=Map<String,dynamic>.from(raw as Map);final used=int.tryParse('${c['used_count']??0}')??0,reserved=int.tryParse('${c['reserved_count']??0}')??0;return Card(child:ListTile(leading:const Icon(Icons.local_offer_outlined,color:Color(0xFFD6AE6D)),title:Text('${c['code']} · ${c['discount_percent']}%'),subtitle:Text('${_ui('استخدام')} $used / ${c['max_uses']} · ${_ui('محجوز')} $reserved'),trailing:Switch(value:c['is_active']==1||c['is_active']==true,onChanged:(v)async{try{await Api.request('/api/admin/coupons',method:'PATCH',body:{'id':c['id'],'is_active':v},cookie:widget.cookie);await refresh(setSheet);}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}})));}).toList())),
      ]))));
    }));
    code.dispose();discount.dispose();limit.dispose();
  }
  Widget _websiteSeasonalSettings()=>FutureBuilder<Map<String,dynamic>>(
    future:Api.request('/api/admin/settings',cookie:widget.cookie),
    builder:(context,snapshot){
      if(snapshot.connectionState==ConnectionState.waiting)return const Card(child:Padding(padding:EdgeInsets.all(18),child:Center(child:CircularProgressIndicator())));
      if(snapshot.hasError)return Card(child:ListTile(leading:const Icon(Icons.cloud_off_outlined),title:Text(_tx('تعذر تحميل ثيمات الموقع','Could not load website themes')),subtitle:Text(snapshot.error.toString()),trailing:IconButton(icon:const Icon(Icons.refresh),onPressed:()=>setState((){}))));
      final settings=Map<String,dynamic>.from(snapshot.data?['settings'] as Map? ?? {});
      bool enabled=settings['seasonal_theme_enabled']?.toString()!='0';
      bool offerEnabled=settings['seasonal_offer_enabled']?.toString()!='0';
      String selected=(settings['seasonal_theme']??'christmas').toString();
      String offerTitle=(settings['seasonal_offer_title']??'عروض الكريسماس من BAYNZO 🎄').toString();
      String offerText=(settings['seasonal_offer_text']??'من 25 إلى 29 ديسمبر: عروض خاصة، ومعاها أول 30 يومًا مجانًا لتجربة متجرك.').toString();
      const themes=<Map<String,String>>[
        {'id':'none','ar':'بدون ثيم · الوضع الطبيعي','en':'No theme · Original site'},
        {'id':'christmas','ar':'الكريسماس 🎄','en':'Christmas 🎄'},
        {'id':'new_year','ar':'رأس السنة ✨','en':'New Year ✨'},
        {'id':'valentines','ar':'عيد الحب 💗','en':"Valentine's Day 💗"},
        {'id':'ramadan','ar':'رمضان 🌙','en':'Ramadan 🌙'},
        {'id':'eid_fitr','ar':'عيد الفطر 🌙','en':'Eid al-Fitr 🌙'},
        {'id':'eid_adha','ar':'عيد الأضحى ✨','en':'Eid al-Adha ✨'},
        {'id':'mothers_day','ar':'عيد الأم 🌷','en':"Mother's Day 🌷"},
        {'id':'summer','ar':'الصيف ☀️','en':'Summer ☀️'},
        {'id':'back_to_school','ar':'العودة للمدارس 📚','en':'Back to school 📚'},
        {'id':'black_friday','ar':'Black Friday ⚡','en':'Black Friday ⚡'},
      ];
      bool saving=false;
      return StatefulBuilder(builder:(ctx,setCard)=>Card(
        child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
          Row(children:[Icon(Icons.auto_awesome,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),const SizedBox(width:9),Expanded(child:Text(_tx('مواسم الموقع والعروض','Website seasons & offers'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)))]),
          const SizedBox(height:5),
          Text(_tx('الثيمات دي بتظهر على الموقع والمتاجر العامة فقط، ومش بتغيّر شكل تطبيق الإدارة. الحركة خفيفة وسلسة.','These themes affect the public website and storefronts only, never the admin app. Motion is subtle and smooth.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
          const SizedBox(height:12),
          SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('تفعيل أجواء الموسم على الموقع','Enable seasonal effects on website')),subtitle:Text(_tx('تقدر توقفها وترجع الموقع لشكله الطبيعي في أي وقت.','Turn this off to restore the original website appearance.')),value:enabled,onChanged:(v)=>setCard(()=>enabled=v)),
          DropdownButtonFormField<String>(
            initialValue:themes.any((x)=>x['id']==selected)?selected:'christmas',
            decoration:InputDecoration(labelText:_tx('اختار المناسبة','Choose an occasion')),
            items:themes.map((x)=>DropdownMenuItem<String>(value:x['id'],child:Text(english?x['en']!:x['ar']!))).toList(),
            onChanged:(v)=>setCard(()=>selected=v??'none'),
          ),
          const SizedBox(height:8),
          SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('إظهار شريط العروض على الموقع','Show promotional banner on website')),subtitle:Text(_tx('يظهر في الصفحة الرئيسية وصفحات المتاجر، ويتلوّن تلقائيًا حسب الثيم المختار.','Appears on the landing page and storefronts, styled to match the selected theme.')),value:offerEnabled,onChanged:(v)=>setCard(()=>offerEnabled=v)),
          TextFormField(initialValue:offerTitle,maxLength:100,decoration:InputDecoration(labelText:_tx('عنوان العرض','Offer headline')),onChanged:(v)=>offerTitle=v),
          const SizedBox(height:8),
          TextFormField(initialValue:offerText,maxLength:240,minLines:2,maxLines:3,decoration:InputDecoration(labelText:_tx('تفاصيل العرض','Offer details')),onChanged:(v)=>offerText=v),
          const SizedBox(height:12),
          SizedBox(width:double.infinity,child:FilledButton.icon(
            onPressed:saving?null:()async{
              setCard(()=>saving=true);
              try{
                await Api.request('/api/admin/settings',method:'PATCH',cookie:widget.cookie,body:{
                  'seasonal_theme_enabled':enabled,
                  'seasonal_theme':selected,
                  'seasonal_offer_enabled':offerEnabled,
                  'seasonal_offer_title':offerTitle.trim(),
                  'seasonal_offer_text':offerText.trim(),
                });
                if(ctx.mounted)ScaffoldMessenger.of(ctx).showSnackBar(SnackBar(content:Text(_tx('تم تحديث ثيمات وعروض الموقع. افتح الموقع أو حدّثه لمشاهدة التغيير.','Website themes and offers saved. Refresh the website to see the changes.'))));
              }catch(e){
                if(ctx.mounted)ScaffoldMessenger.of(ctx).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));
              }
              if(ctx.mounted)setCard(()=>saving=false);
            },
            icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.save_outlined),
            label:Text(_tx('حفظ إعدادات الموقع','Save website settings')),
          )),
        ])),
      ));
    },
  );

  Widget _settings()=>ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('إعدادات التطبيق','App settings'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:6),
    Text(_tx('خصص شكل BAYNZO ADMIN من مكان واحد. الاختيارات محفوظة على هذا الجهاز.','Customize BAYNZO ADMIN in one place. Your choices are saved on this device.'),style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:16),
    _websiteSeasonalSettings(),
    const SizedBox(height:12),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.palette_outlined),SizedBox(width:9),Text(_tx('اختيار الثيم','Choose theme'),style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),Text(_tx('6 ثيمات مختلفة مع معاينة مباشرة.','Six themes with live preview.'),style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:8,runSpacing:8,children:[for(var i=0;i<themePresets.length;i++)ChoiceChip(label:Text(_themeLabel(themePresets[i])),selected:selectedThemeIndex.value==i,avatar:CircleAvatar(radius:7,backgroundColor:themePresets[i].accent),onSelected:(_)=>_saveTheme(i))]),
    ]))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.nights_stay_outlined,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),const SizedBox(width:9),Text(_tx('أجواء الخلفية السينمائية','Cinematic background effects'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),Text(_tx('تحكم مستقل في المطر والخفافيش والبرق، مع خيارات للحركة والأداء.','Control rain, bats and lightning independently, with motion and performance options.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:12),
      Text(_tx('اختيار خلفية متحركة','Choose an animated background'),style:const TextStyle(fontWeight:FontWeight.w800)),
      const SizedBox(height:7),
      ValueListenableBuilder<int>(valueListenable:selectedBackdropScene,builder:(context,value,_){
        const arabic=['المدينة الأصلية','القصر القوطي','الغابة المسكونة','المدينة السيبرانية','الشفق فوق الجبال','بحر منتصف الليل','كثبان القمر','المجرة','أسطح ممطرة','الآثار المتوهجة','مدينة الضباب'];
        const english=['Original city','Gothic castle','Haunted forest','Cyber city','Mountain aurora','Midnight ocean','Moonlit dunes','Galaxy','Rainy rooftops','Ember ruins','Fog city'];
        return Wrap(spacing:7,runSpacing:7,children:[for(var i=0;i<arabic.length;i++)ChoiceChip(label:Text(_tx(arabic[i],english[i])),selected:value==i,onSelected:(_)=>_saveBackdropScene(i))]);
      }),

      const SizedBox(height:10),
      OutlinedButton.icon(onPressed:_pickCustomBackdrop,icon:const Icon(Icons.wallpaper_outlined),label:Text(_tx('اختيار خلفية من الجهاز','Choose a background from this device'))),
      ValueListenableBuilder<String?>(valueListenable:customBackdropPath,builder:(context,path,_)=>
        path==null?Text(_tx('الخلفية الافتراضية قيد الاستخدام.','Using the built-in background.'),style:const TextStyle(color:Colors.white54,fontSize:11)):
        Row(children:[Expanded(child:Text(_tx('خلفية مخصصة نشطة (تدعم GIF المتحرك)','Custom background active (animated GIF supported)'),style:const TextStyle(color:Colors.white70,fontSize:11))),TextButton(onPressed:_clearCustomBackdrop,child:Text(_tx('إزالة','Clear')))])),

      ValueListenableBuilder<bool>(valueListenable:backdropRainEnabled,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('المطر المائل','Slanted rain')),value:v,onChanged:(x)=>_saveBackdropOption(backdropRainEnabled,'backdrop_rain',x))),
      ValueListenableBuilder<bool>(valueListenable:backdropBatsEnabled,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('الخفافيش المتحركة','Animated bats')),value:v,onChanged:(x)=>_saveBackdropOption(backdropBatsEnabled,'backdrop_bats',x))),
      ValueListenableBuilder<bool>(valueListenable:backdropLightningEnabled,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('ضربات البرق','Lightning flashes')),value:v,onChanged:(x)=>_saveBackdropOption(backdropLightningEnabled,'backdrop_lightning',x))),
      const SizedBox(height:8),
      ValueListenableBuilder<double>(valueListenable:backdropBatSpeed,builder:(c,v,_)=>Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Row(children:[Expanded(child:Text(_tx('سرعة الخفافيش','Bat speed'))),Text('${v.toStringAsFixed(1)}×')]),
        Slider(value:v,min:.35,max:2.5,divisions:43,onChanged:(x)=>_saveBackdropSpeed(backdropBatSpeed,'backdrop_bat_speed',x)),
      ])),
      ValueListenableBuilder<double>(valueListenable:backdropRainSpeed,builder:(c,v,_)=>Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Row(children:[Expanded(child:Text(_tx('سرعة المطر','Rain speed'))),Text('${v.toStringAsFixed(1)}×')]),
        Slider(value:v,min:.35,max:2.5,divisions:43,onChanged:(x)=>_saveBackdropSpeed(backdropRainSpeed,'backdrop_rain_speed',x)),
      ])),
      const Divider(height:12),
      ValueListenableBuilder<bool>(valueListenable:backdropReducedMotion,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('تقليل الحركة والوميض','Reduce motion and flashes')),subtitle:Text(_tx('إيقاف حركة المطر والخفافيش والبرق.','Stop animated rain, bats and lightning.')),value:v,onChanged:(x)=>_saveBackdropOption(backdropReducedMotion,'backdrop_reduced_motion',x))),
      ValueListenableBuilder<bool>(valueListenable:backdropAdaptivePerformance,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('توفير الأداء','Performance saver')),subtitle:Text(_tx('شغّل الخيار عند الحاجة لتقليل كثافة المؤثرات وتخفيف الحمل، وأوقفه للعودة للجودة الكاملة.','Turn this on when you want fewer effects and lower device load; turn it off for full effects.')),value:v,onChanged:(x)=>_saveBackdropOption(backdropAdaptivePerformance,'backdrop_adaptive',x))),
    ]))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:ValueListenableBuilder<double>(valueListenable:selectedSurfaceOpacity,builder:(ctx,opacity,_){
      final preset=themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()];
      return Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Row(children:[const Icon(Icons.opacity),const SizedBox(width:9),Expanded(child:Text(_tx('شفافية الواجهة','Interface transparency'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold))),Text('${(opacity*100).round()}%',style:TextStyle(color:preset.accent,fontWeight:FontWeight.w900))]),
        const SizedBox(height:5),Text(_tx('اسحب المؤشر وشاهد المعاينة تتغير لحظيًا قبل حفظ الدرجة.','Drag the slider and preview the transparency live.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
        Slider(value:opacity,min:.35,max:.96,divisions:61,label:'${(opacity*100).round()}%',onChanged:_saveSurfaceOpacity),
        const SizedBox(height:6),
        Container(height:104,width:double.infinity,decoration:BoxDecoration(borderRadius:BorderRadius.circular(17),gradient:LinearGradient(colors:[preset.background,Color.lerp(preset.background,preset.accent,.24)!,preset.background],begin:Alignment.topLeft,end:Alignment.bottomRight),border:Border.all(color:preset.accent.withValues(alpha:.35))),child:Center(child:Container(width:230,padding:const EdgeInsets.all(14),decoration:BoxDecoration(color:preset.surface.withValues(alpha:opacity),borderRadius:BorderRadius.circular(14),border:Border.all(color:preset.accent.withValues(alpha:.7)),boxShadow:[BoxShadow(color:preset.accent.withValues(alpha:.13),blurRadius:18)]),child:Text(_tx('معاينة شفافية المربعات','Panel transparency preview'),textAlign:TextAlign.center,style:const TextStyle(fontWeight:FontWeight.w800))))),
      ]);
    }))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.interests_outlined),SizedBox(width:9),Text(_tx('اختيار أيقونة الواجهة','Choose app icon'),style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),Text(_tx('اختار الرمز اللي يظهر داخل التطبيق بجوار اسمه.','Choose the emblem shown beside the app name.'),style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:10,runSpacing:10,children:[for(var i=0;i<emblemIcons.length;i++)ChoiceChip(label:Icon(emblemIcons[i]),selected:selectedEmblemIndex.value==i,onSelected:(_)=>_saveEmblem(i))]),
    ]))),

        Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[const Icon(Icons.volume_up_outlined),const SizedBox(width:9),Expanded(child:Text(_ui('التحكم في الأصوات'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold))),IconButton(tooltip:_ui('استعادة الافتراضي'),onPressed:_restoreDefaultSoundLevels,icon:const Icon(Icons.restart_alt))]),
      Text(_ui('تحكم مستقل في مستوى كل مؤثر صوتي، والتغييرات محفوظة على الجهاز.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
      _soundSlider(_ui('صوت الضغط على أيقونات القائمة'),_menuClickVolume,'sound_menu_click'),
      _soundSlider(_ui('صوت النجاح والتأكيد'),_successFeedbackVolume,'sound_success'),
      _soundSlider(_ui('صوت الخطأ والتنبيه'),_errorFeedbackVolume,'sound_error'),
      _soundSlider(_ui('صوت الإشعارات'),_notificationVolume,'sound_notification'),
    ]))),
    Card(child:ListTile(leading:const Icon(Icons.tune,color:Color(0xFFD6AE6D)),title:Text(_ui('إدارة الباقات ووسائل الدفع')),subtitle:Text(_ui('الأسعار والخصومات ومميزات كل باقة وطرق الدفع وتفعيلها')),trailing:const Icon(Icons.chevron_right),onTap:_showPlatformControls)),
    Card(child:ListTile(leading:const Icon(Icons.confirmation_number_outlined,color:Color(0xFFD6AE6D)),title:Text(_ui('إدارة كوبونات الخصم')),subtitle:Text(_ui('إنشاء أكواد خصم وتحديد النسبة وعدد مرات الاستخدام')),trailing:const Icon(Icons.chevron_right),onTap:_showCoupons)),
    Card(child:ListTile(leading:const Icon(Icons.telegram,color:Color(0xFF55B9E8)),title:Text(_tx('ربط بوت تيليجرام','Connect Telegram bot')),subtitle:Text(_tx('إدخال التوكن والتحقق من الاتصال وإدارة Webhook','Enter token, verify connection and manage webhook')),trailing:const Icon(Icons.chevron_right),onTap:_showTelegramSettings)),
    Card(child:ListTile(leading:const Icon(Icons.history,color:Color(0xFFD6AE6D)),title:Text(_tx('سجل نشاط الإدارة','Admin activity log')),subtitle:Text(_tx('مراجعة تغييرات الباقات والكوبونات والإعدادات والمكالمات','Review plan, coupon, settings and call-permission changes')),trailing:const Icon(Icons.chevron_right),onTap:_showAuditLog)),
    Card(child:ListTile(leading:Icon(Icons.auto_awesome,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),title:Text(_tx('الأتمتة الذكية','Automation rules')),subtitle:Text(_tx('الترحيب بالعملاء وتنبيهات الاشتراك وردود الدعم','Welcome messages, subscription reminders and support updates')),trailing:const Icon(Icons.chevron_right),onTap:_showAutomationRules)),
    Card(child:ListTile(leading:Icon(Icons.health_and_safety_outlined,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),title:Text(_tx('حالة الخدمة والصيانة','Service status & maintenance')),subtitle:Text(_tx('إظهار تنبيه حالة المنصة للعملاء','Show platform status notices to customers')),trailing:const Icon(Icons.chevron_right),onTap:_showServiceStatus)),
    Card(child:ListTile(leading:Icon(Icons.monitor_heart_outlined,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),title:Text(_tx('مراقبة صحة النظام','System health monitor')),subtitle:Text(_tx('فحص اتصال خدمات الإدارة وزمن استجابتها','Check admin service connectivity and response time')),trailing:const Icon(Icons.chevron_right),onTap:_showSystemHealth)),
 
    Card(child:ListTile(leading:const Icon(Icons.translate),title:Text(_tx('لغة التطبيق','App language')),subtitle:Text(english?'English':'العربية'),trailing:const Icon(Icons.swap_horiz),onTap:_toggleLanguage)),
     Card(child:ListTile(leading:const Icon(Icons.link),title:Text(_tx('موقع العملاء الرئيسي','Main customer website')),subtitle:const Text(apiBase),trailing:const Icon(Icons.open_in_new),onTap:()=>launchUrl(Uri.parse(apiBase)))),
    Card(child:ListTile(leading:const Icon(Icons.phonelink_lock),title:Text(_tx('قفل التطبيق برقم PIN','Lock app with PIN')),subtitle:Text(_tx('اختيار 4 أو 6 أو 8 أرقام','Choose 4, 6, or 8 digits')),onTap:_setPin)),
    Card(child:ListTile(leading:const Icon(Icons.devices),title:Text(_tx('الأجهزة المسجل منها الدخول','Signed-in devices')),subtitle:Text('${devices.length} جهاز مسجل'),trailing:const Icon(Icons.chevron_right),onTap:_showDevices)),
    Card(child:ListTile(leading:const Icon(Icons.history),title:Text(_tx('سجل تسجيلات الدخول','Login history')),subtitle:Text(_tx('عرض آخر نشاط دخول للإدارة','View recent admin sign-in activity')),onTap:_showLoginEvents)),
    Card(child:ListTile(leading:const Icon(Icons.notifications_active_outlined),title:Text(_tx('الإشعارات','Notifications')),subtitle:Text(_ui('الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.')))),
    Card(child:ListTile(
      leading:Icon(updateAvailable?Icons.system_update_alt:Icons.verified_outlined,color:updateAvailable?Colors.lightGreenAccent:Colors.white70),
      title:Text(updateAvailable?_ui('يتوفر تحديث جديد'):_ui('فحص تحديثات التطبيق')),
      subtitle:Text(updateChecking?_ui('جاري فحص الإصدار...'):updateAvailable?'${_ui('يتوفر الإصدار ')}${updateVersion??''} · ${_ui('اضغط لعرض طريقة التحديث')}':_ui('التطبيق محدث إلى آخر إصدار.')),
      trailing:FilledButton.tonal(onPressed:updateChecking?null:()=>updateAvailable?openAppUpdate():checkForAppUpdate(),child:Text(updateAvailable?_ui('تحديث'):_ui('فحص'))),
      onTap:updateAvailable?openAppUpdate:()=>checkForAppUpdate(),
    )),
    const SizedBox(height:12),OutlinedButton.icon(onPressed:widget.onLogout,icon:const Icon(Icons.logout),label:Text(_tx('تسجيل الخروج','Sign out'))),
    const SizedBox(height:18),
    Center(child:Text('BAYNZO ADMIN · v$appVersion',style:TextStyle(color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent.withValues(alpha:.72),fontSize:11,fontWeight:FontWeight.w700,letterSpacing:.5)))
  ]);
  Future<void> _saveBackdropSpeed(ValueNotifier<double> target,String key,double value) async {
    final speed=value.clamp(.35,2.5).toDouble();
    target.value=speed;
    await storage.write(key:key,value:speed.toStringAsFixed(2));
  }
  Future<void> _saveTheme(int index) async {selectedThemeIndex.value=index;await storage.write(key:'app_theme_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _saveEmblem(int index) async {selectedEmblemIndex.value=index;await storage.write(key:'app_emblem_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _showDevices() async {
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(sheet)=>StatefulBuilder(builder:(context,setSheet)=>SafeArea(child:Padding(padding:const EdgeInsets.all(16),child:Column(mainAxisSize:MainAxisSize.min,children:[
      Text(_ui('الأجهزة المسجل منها الدخول'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.bold)),const SizedBox(height:12),
      if(devices.isEmpty)Text(_tx('لا توجد أجهزة مسجلة','No registered devices')),
      ...devices.map((d)=>ListTile(leading:const Icon(Icons.devices),title:Text(d['device_name']?.toString()??_ui('جهاز')),subtitle:Text('${d['platform']??''} · ${_ui('آخر نشاط:')} ${d['last_seen_at']??''}'),trailing:IconButton(icon:const Icon(Icons.logout,color:Colors.redAccent),onPressed:()async{try{await Api.request('/api/admin/devices/${Uri.encodeComponent(d['device_id'].toString())}',method:'DELETE',cookie:widget.cookie);devices.remove(d);setSheet((){});}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}}))),
      const SizedBox(height:8),TextButton(onPressed:()=>Navigator.pop(sheet),child:Text(_ui('إغلاق')))
    ])))));
  }
  Future<void> _showLoginEvents() async {
    try {
      final result=await Api.request('/api/admin/login-events',cookie:widget.cookie);
      final events=(result['events'] as List?)??[];
      if(!mounted)return;
      await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(c)=>SafeArea(child:ListView(padding:const EdgeInsets.all(16),shrinkWrap:true,children:[
        Text(_ui('سجل تسجيلات الدخول'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.bold)),
        if(events.isEmpty)Text(_tx('لا توجد تسجيلات دخول مسجلة','No login records')),
        ...events.map((e)=>ListTile(leading:const Icon(Icons.login),title:Text(e['email']?.toString()??''),subtitle:Text('${e['device_name']??''} · ${e['platform']??''} · ${e['created_at']??''}')))
      ])));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}
  }
  Future<void> _setPin() async {
    final length=await showModalBottomSheet<int>(context:context,builder:(c)=>SafeArea(child:Column(mainAxisSize:MainAxisSize.min,children:[for(final n in [4,6,8])ListTile(title:Text('$n ${_ui('أرقام')}'),onTap:()=>Navigator.pop(c,n)),ListTile(title:Text(_ui('إلغاء القفل')),onTap:()=>Navigator.pop(c,0))])));
    if(!mounted)return;
    if(length==null)return;
    if(length==0){await storage.delete(key:'app_pin');if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم إيقاف PIN'))));return;}
    final ctrl=TextEditingController();
    final pin=await showDialog<String>(context:context,builder:(c)=>AlertDialog(title:Text('${_ui('إنشاء PIN من ')}$length ${_ui('أرقام')}'),content:TextField(controller:ctrl,keyboardType:TextInputType.number,maxLength:length,obscureText:true,decoration:const InputDecoration(hintText:'PIN')),actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_ui('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,ctrl.text),child:Text(_ui('حفظ')))]));
    if(pin!=null&&RegExp(r'^[0-9]{' + length.toString() + r'}$').hasMatch(pin)){await storage.write(key:'app_pin',value:pin);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم حفظ PIN بأمان على الجهاز'))));}
  }
}

class SubscriptionEditorPage extends StatefulWidget {
  final Map<String,dynamic> store;
  final String cookie;
  final bool english;
  const SubscriptionEditorPage({super.key,required this.store,required this.cookie,required this.english});
  @override State<SubscriptionEditorPage> createState()=>_SubscriptionEditorPageState();
}
class _SubscriptionEditorPageState extends State<SubscriptionEditorPage> {
  late DateTime start,end;
  late TextEditingController durationController;
  late String cycle;
  bool saving=false;
  @override void initState(){
    super.initState();
    final now=DateTime.now();
    final rawStart=_readDateTime(widget.store['subscription_started_at']);
    final rawEnd=_readDateTime(widget.store['subscription_ends_at']);
    start=rawStart==null?DateTime(now.year,now.month,now.day):DateTime(rawStart.year,rawStart.month,rawStart.day);
    end=rawEnd==null?start.add(const Duration(days:30)):DateTime(rawEnd.year,rawEnd.month,rawEnd.day);
    if(!end.isAfter(start))end=start.add(const Duration(days:30));
    cycle=widget.store['subscription_cycle']=='yearly'?'yearly':'monthly';
    final elapsedDays=rawStart!=null&&rawEnd!=null&&rawEnd.isAfter(rawStart)?(rawEnd.difference(rawStart).inMilliseconds/Duration.millisecondsPerDay).ceil():end.difference(start).inDays;
    durationController=TextEditingController(text:'${elapsedDays.clamp(1,1825)}');
  }
  DateTime? _readDateTime(dynamic value){
    final ms=int.tryParse(value?.toString()??'');
    if(ms==null||ms<=0)return null;
    return DateTime.fromMillisecondsSinceEpoch(ms);
  }
  String _fmt(DateTime d)=>'${d.day.toString().padLeft(2,'0')}/${d.month.toString().padLeft(2,'0')}/${d.year}';
  void _syncEndFromDuration(){
    final days=int.tryParse(durationController.text);
    if(days==null||days<1||days>1825)return;
    setState(()=>end=DateTime(start.year,start.month,start.day).add(Duration(days:days-1,hours:23,minutes:59,seconds:59)));
  }
  Future<void> _pickStart() async {
    final picked=await showDatePicker(context:context,initialDate:start,firstDate:DateTime(2000),lastDate:DateTime(2100));
    if(picked==null)return;
    setState(()=>start=picked);
    _syncEndFromDuration();
  }
  Future<void> _pickEnd() async {
    final picked=await showDatePicker(context:context,initialDate:end.isBefore(start)?start:end,firstDate:start,lastDate:DateTime(2100));
    if(picked==null)return;
    setState((){
      end=DateTime(picked.year,picked.month,picked.day,23,59,59);
      durationController.text='${end.difference(DateTime(start.year,start.month,start.day)).inDays+1}';
    });
  }
  void _setCycle(String value){
    final months=value=='yearly'?12:1;
    final targetMonth=DateTime(start.year,start.month+months,1);
    final lastDay=DateTime(targetMonth.year,targetMonth.month+1,0).day;
    final anniversary=DateTime(targetMonth.year,targetMonth.month,start.day>lastDay?lastDay:start.day);
    final nextEnd=anniversary.subtract(const Duration(seconds:1));
    setState((){
      cycle=value;
      end=nextEnd;
      durationController.text='${nextEnd.difference(DateTime(start.year,start.month,start.day)).inDays+1}';
    });
  }
  Future<void> _save() async {
    if(saving)return;
    final days=int.tryParse(durationController.text);
    if(days==null||days<1||days>1825||!end.isAfter(start)){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('راجع مدة الاشتراك والتواريخ','Check the subscription duration and dates'))));
      return;
    }
    setState(()=>saving=true);
    try{
      await Api.request('/api/admin/${Uri.encodeComponent(widget.store['store_id'].toString())}',method:'PATCH',cookie:widget.cookie,body:{
        'subscription_started_at':DateTime(start.year,start.month,start.day).millisecondsSinceEpoch,
        'subscription_ends_at':DateTime(end.year,end.month,end.day,23,59,59).millisecondsSinceEpoch,
        'subscription_cycle':cycle,
        'reactivate':true,
      });
      if(mounted)Navigator.of(context).pop(true);
    }catch(e){
      if(mounted){
        setState(()=>saving=false);
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));
      }
    }
  }
  String _tx(String ar,String en)=>widget.english?en:ar;
  @override void dispose(){durationController.dispose();super.dispose();}
  @override Widget build(BuildContext context){
    final accent=themePresets[selectedThemeIndex.value].accent;
    return Directionality(textDirection:widget.english?TextDirection.ltr:TextDirection.rtl,child:Scaffold(
      appBar:AppBar(title:Text(_tx('إدارة مدة الاشتراك','Subscription term management'))),
      body:SafeArea(child:ListView(padding:const EdgeInsets.all(18),children:[
        Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
          Text(widget.store['store_name']?.toString()??_tx('المتجر','Store'),style:const TextStyle(fontSize:19,fontWeight:FontWeight.w900)),
          Text(widget.store['owner_email']?.toString()??'',style:const TextStyle(color:Colors.white60)),
          const SizedBox(height:16),
          Text(_tx('نوع الاشتراك','Billing cycle'),style:const TextStyle(color:Colors.white70)),
          const SizedBox(height:8),
          SegmentedButton<String>(segments:[
            ButtonSegment(value:'monthly',label:Text(_tx('شهري','Monthly')),icon:const Icon(Icons.calendar_view_month)),
            ButtonSegment(value:'yearly',label:Text(_tx('سنوي','Yearly')),icon:const Icon(Icons.calendar_month)),
          ],selected:{cycle},onSelectionChanged:(v)=>_setCycle(v.first)),
          const SizedBox(height:18),
          ListTile(contentPadding:EdgeInsets.zero,leading:Icon(Icons.event_available,color:accent),title:Text(_tx('بداية الاشتراك','Subscription start')),subtitle:Text(_fmt(start)),trailing:const Icon(Icons.edit_calendar),onTap:_pickStart),
          const Divider(),
          ListTile(contentPadding:EdgeInsets.zero,leading:Icon(Icons.event_busy,color:accent),title:Text(_tx('نهاية الاشتراك','Subscription end')),subtitle:Text(_fmt(end)),trailing:const Icon(Icons.edit_calendar),onTap:_pickEnd),
          const SizedBox(height:8),
          TextField(controller:durationController,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_tx('مدة الاشتراك بالأيام','Duration in days'),helperText:_tx('تعديل المدة يحدّث تاريخ الانتهاء تلقائيًا','Changing the duration recalculates the end date'),prefixIcon:const Icon(Icons.timelapse)),onChanged:(_)=>_syncEndFromDuration()),
          const SizedBox(height:12),
          Builder(builder:(context){
            final monthly=double.tryParse(widget.store['monthly_price_egp']?.toString()??'')??0;
            final billed=cycle=='yearly'?(monthly*12*0.7).round():monthly.round();
            return Container(padding:const EdgeInsets.all(12),decoration:BoxDecoration(color:accent.withValues(alpha:.10),borderRadius:BorderRadius.circular(12),border:Border.all(color:accent.withValues(alpha:.35))),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
              Text(_tx('قيمة الاشتراك حسب النوع المختار','Subscription amount for selected cycle'),style:const TextStyle(fontWeight:FontWeight.w700)),
              const SizedBox(height:5),
              Text(cycle=='yearly'?_tx('خصم 30% مطبق على إجمالي 12 شهرًا','30% discount applied to the 12-month total'):_tx('السعر الشهري دون خصم سنوي','Monthly price, no annual discount'),style:const TextStyle(color:Colors.white60,fontSize:12)),
              const SizedBox(height:5),
              Text('${billed.toString()} ${_tx('جنيه','EGP')}',style:TextStyle(fontSize:22,fontWeight:FontWeight.w900,color:accent)),
            ]));
          }),
        ]))),
        const SizedBox(height:12),
        FilledButton.icon(onPressed:saving?null:_save,icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.save_outlined),label:Text(saving?_tx('جاري الحفظ...','Saving...'):_tx('حفظ التعديلات','Save changes'))),
      ])),
    ));
  }
}
// Annual subscription editor: calendar-aware term selection and discounted price preview.
).hasMatch(expectedDigest)){
        throw Exception('UPDATE_CHECKSUM_MISSING: تعذر التحقق من بصمة حزمة التحديث المنشورة.');
      }
      final actualDigest=await sha256.bind(archive.openRead()).first;
      if(actualDigest.toString()!=expectedDigest){
        throw Exception('UPDATE_CHECKSUM_MISMATCH: الحزمة التي تم تنزيلها لا تطابق الإصدار المنشور؛ أُوقف التثبيت لحماية النسخة الحالية.');
      }
      if(mounted&&Navigator.of(context,rootNavigator:true).canPop())Navigator.of(context,rootNavigator:true).pop();
      await progressDialog;
      if(!mounted)return;

      final sizeMb=(downloadedLength/1048576).toStringAsFixed(1);
      final installNow=await showDialog<bool>(
        context:context,barrierDismissible:false,
        builder:(dialogContext)=>AlertDialog(
          title:Row(children:[const Icon(Icons.verified_rounded,color:Colors.lightGreenAccent,size:28),const SizedBox(width:10),Expanded(child:Text(_tx('الملفات جاهزة للتثبيت','Files ready to install')))]),
          content:Text('${_tx('تم تنزيل ملفات الإصدار','Version files downloaded')} ${updateVersion??''} ($sizeMb MB).\n\n${_tx('التطبيق لم يُغلق حتى الآن. اضغط بدء التثبيت عندما تكون جاهزًا.','The app is still open. Choose Install now when you are ready.')}'),
          actions:[
            TextButton(onPressed:()=>Navigator.pop(dialogContext,false),child:Text(_tx('تأجيل','Later'))),
            FilledButton.icon(onPressed:()=>Navigator.pop(dialogContext,true),icon:const Icon(Icons.system_update_alt),label:Text(_tx('بدء التثبيت','Install now'))),
          ],
        ),
      );
      if(installNow!=true){
        await temp.delete(recursive:true);
        if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم تجهيز التحديث ويمكنك تثبيته لاحقًا.','The update is ready and can be installed later.'))));
        return;
      }

      final installDir=File(Platform.resolvedExecutable).parent.path;
      final exeName=Platform.resolvedExecutable.split(Platform.pathSeparator).last;
      final script=File('${temp.path}\\install-update.ps1');
      final statusPath=_updateStatusPath;
      final installerScriptText=await rootBundle.loadString('assets/install-update.ps1');
      // Windows PowerShell 5.1 reliably reads UTF-16LE scripts with a BOM.
      // Writing UTF-8 without a BOM can be decoded using the active ANSI code page.
      final installerScriptBytes=BytesBuilder(copy:false)..add([0xFF,0xFE]);
      for(final unit in installerScriptText.codeUnits){
        installerScriptBytes.add([unit&0xFF,(unit>>8)&0xFF]);
      }
      final expectedInstallerBytes=installerScriptBytes.takeBytes();
      await script.writeAsBytes(expectedInstallerBytes,flush:true);
      final actualInstallerBytes=await script.readAsBytes();
      // Compare each byte at its actual offset; byte values are not array indices.
      final installerBytesMatch =
          actualInstallerBytes.length == expectedInstallerBytes.length &&
          expectedInstallerBytes.asMap().entries.every(
            (entry) => actualInstallerBytes[entry.key] == entry.value,
          );
      if (!installerBytesMatch) {
        throw Exception('INSTALLER_SCRIPT_WRITE_MISMATCH: تعذر التحقق من سلامة ملف التثبيت بعد كتابته.');
      }
      final readyFile=File('${temp.path}\\installer-ready.flag');
      final logFile=File('${temp.path}\\installer.log');
      await logFile.writeAsString('[DART] Preparing installer process.\r\n',flush:true);
      final windowsRoot=Platform.environment['WINDIR']??r'C:\Windows';
      final powershellPath='$windowsRoot\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
      if(!await File(powershellPath).exists()){
        throw Exception('POWERSHELL_NOT_FOUND: تعذر العثور على Windows PowerShell في المسار الافتراضي.');
      }
      final installer=await Process.start(powershellPath,[
        '-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',script.path,
        '-ProcessId',pid.toString(),'-Archive',archive.path,'-InstallDir',installDir,'-ExeName',exeName,
        '-WorkDir',temp.path,'-StatusPath',statusPath,'-Version',updateVersion??'','-Notes',updateNotes??'',
        '-ReadyPath',readyFile.path,'-LogPath',logFile.path
      ],workingDirectory:temp.path,mode:ProcessStartMode.normal);
      final stdoutBuffer=StringBuffer(),stderrBuffer=StringBuffer();
      installer.stdout.transform(utf8.decoder).listen(stdoutBuffer.write);
      installer.stderr.transform(utf8.decoder).listen(stderrBuffer.write);
      int? installerExitCode;
      unawaited(installer.exitCode.then((value){installerExitCode=value;}));
      if(installer.pid<=0)throw Exception('INSTALLER_START_FAILED: تعذر تشغيل أداة تثبيت التحديث.');
      await logFile.writeAsString('[DART] PowerShell started with PID ${installer.pid}.\r\n',mode:FileMode.append,flush:true);
      var installerReady=false;
      for(var attempt=0;attempt<75;attempt++){
        if(await readyFile.exists()){installerReady=true;break;}
        if(installerExitCode!=null)break;
        await Future<void>.delayed(const Duration(milliseconds:200));
      }
      if(!installerReady){
        final logDetail=await logFile.exists()?await logFile.readAsString().catchError((_)=>''):'';
        final diagnostics=[
          if(logDetail.trim().isNotEmpty)logDetail.trim(),
          if(stdoutBuffer.toString().trim().isNotEmpty)'STDOUT: ${stdoutBuffer.toString().trim()}',
          if(stderrBuffer.toString().trim().isNotEmpty)'STDERR: ${stderrBuffer.toString().trim()}',
          if(installerExitCode!=null)'PowerShell exit code: $installerExitCode',
          if(installerExitCode==null)'لم تظهر إشارة الجاهزية خلال 15 ثانية.'
        ].join('\n');
        throw Exception('INSTALLER_NOT_READY: تعذر تأكيد بدء أداة التثبيت. $diagnostics');
      }
      await logFile.writeAsString('[DART] Installer ready handshake received.\r\n',mode:FileMode.append,flush:true);
      exit(0);
    }catch(e){
      final message=e.toString().replaceFirst('Exception: ','');
      final code=message.startsWith('DOWNLOAD_HTTP_')||message.startsWith('DOWNLOAD_TOO_SMALL')||message.startsWith('DOWNLOAD_INVALID_ZIP')?'DOWNLOAD_FAILED':'UPDATE_PREPARATION_FAILED';
      if(mounted&&Navigator.of(context,rootNavigator:true).canPop())Navigator.of(context,rootNavigator:true).pop();
      await progressDialog;
      final logFile=File('${temp.path}\\installer.log');
      final logDetail=await logFile.exists()?await logFile.readAsString().catchError((_)=>''):'';
      await temp.delete(recursive:true).catchError((_)=>temp);
      await _showUpdateFailure(code,logDetail.isEmpty?message:'$message\n\n$logDetail');
    }
  }
  void _showDynamicIslandNotification(Map<String,dynamic> item){
    if(!mounted)return;_playNotification();_notificationOverlay?.remove();
    final accent=themePresets[selectedThemeIndex.value].accent,title=item['title']?.toString()??_tx('إشعار جديد','New notification');
    final subtitle=[item['store_name']?.toString()??'',item['detail']?.toString()??''].where((x)=>x.trim().isNotEmpty).join(' · ');
    late OverlayEntry entry;
    entry=OverlayEntry(builder:(overlayContext)=>Positioned(top:MediaQuery.paddingOf(overlayContext).top+8,left:0,right:0,child:Material(color:Colors.transparent,child:Center(child:_DynamicIslandToast(title:title,detail:subtitle.isEmpty?_tx('لديك نشاط جديد','You have a new update'):subtitle,icon:_notificationIcon(item['type']?.toString()??''),accent:accent,onDismiss:(){if(identical(_notificationOverlay,entry)){entry.remove();_notificationOverlay=null;}})))));
    _notificationOverlay=entry;Overlay.of(context,rootOverlay:true).insert(entry);
  }
  Future<void> _pollNotifications() async {
    try{
      final n=await Api.request('/api/admin/notifications',cookie:widget.cookie),chatResult=await Api.request('/api/admin/chat',cookie:widget.cookie);
      if(mounted)setState(()=>chats=(chatResult['chats'] as List?)??[]);
      final fresh=(n['notifications'] as List?)??[];
      if(!notificationsPrimed){seenNotificationIds.addAll(fresh.map((x)=>x['id'].toString()));notificationsPrimed=true;}
      else{final unseen=fresh.where((x)=>!seenNotificationIds.contains(x['id'].toString())).toList();seenNotificationIds.addAll(unseen.map((x)=>x['id'].toString()));if(unseen.isNotEmpty&&mounted){setState(()=>notifications=fresh);_showDynamicIslandNotification(Map<String,dynamic>.from(unseen.first as Map));}}
    }catch(_){}
  }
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
      final controls=await Api.request('/api/admin/settings',cookie:widget.cookie);
      final cp=await Api.request('/api/admin/call-permissions',cookie:widget.cookie);
      final ba=await Api.request('/api/admin/ban-appeals',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final ar=await Api.request('/api/admin/archived-accounts',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final tr=await Api.request('/api/admin/support-trash',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final insightData=await Api.request('/api/admin/insights',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final automationData=await Api.request('/api/admin/automation-rules',cookie:widget.cookie).catchError((_)=> <String,dynamic>{});
      final controlSettings=Map<String,dynamic>.from(controls['settings']??{});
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
      callPermissions=(cp['customers'] as List?)??[];
      banAppeals=(ba['appeals'] as List?)??[];
      archivedAccounts=(ar['archives'] as List?)??[];
      supportTrashTickets=(tr['tickets'] as List?)??[];
      supportTrashMessages=(tr['messages'] as List?)??[];
      automationSummary=Map<String,dynamic>.from(insightData['summary']??{});
      healthCustomers=(insightData['customers'] as List?)??[];
      slaTickets=(insightData['sla_tickets'] as List?)??[];
      automationRules=(automationData['rules'] as List?)??[];
      automationEvents=(automationData['events'] as List?)??[];
      chatAvailable=controlSettings['chat_availability']!='unavailable';
      voiceCallsEnabled=controlSettings['voice_calls_enabled']=='1'||controlSettings['voice_calls_enabled']==1||controlSettings['voice_calls_enabled']==true;
      videoCallsEnabled=controlSettings['video_calls_enabled']=='1'||controlSettings['video_calls_enabled']==1||controlSettings['video_calls_enabled']==true;
      if(!notificationsPrimed){seenNotificationIds.addAll(notifications.map((x)=>x['id'].toString()));notificationsPrimed=true;}
    }catch(e){error=e.toString().replaceFirst('Exception: ','');}
    if(mounted)setState(()=>busy=false);
  }
  Widget _pageTransition(Widget child,Animation<double> animation){
    final curved=CurvedAnimation(parent:animation,curve:Curves.easeOutCubic,reverseCurve:Curves.easeInCubic);
    return FadeTransition(opacity:curved,child:SlideTransition(
      position:Tween<Offset>(begin:const Offset(0,.035),end:Offset.zero).animate(curved),
      child:ScaleTransition(scale:Tween<double>(begin:.985,end:1).animate(curved),child:child),
    ));
  }
  @override Widget build(BuildContext context){
    final pages=[_overview(),_finance(),_chatInbox(),_requests(),_notifications(),_settings(),_automationHub()];
    return Directionality(textDirection:english?TextDirection.ltr:TextDirection.rtl,child:Scaffold(
      appBar:AppBar(title:Row(mainAxisSize:MainAxisSize.min,children:[Container(
  width:38,
  height:38,
  decoration:BoxDecoration(
    shape:BoxShape.circle,
    color:themePresets[selectedThemeIndex.value].surface,
    border:Border.all(color:themePresets[selectedThemeIndex.value].accent.withValues(alpha:.65)),
  ),
  child:Stack(
    fit:StackFit.expand,
    children:[
      ClipOval(
        child:SvgPicture.asset('assets/baynzo-mark.svg',fit:BoxFit.contain),
      ),
      Positioned(
        right:0,
        bottom:0,
        child:Container(
          width:14,
          height:14,
          decoration:BoxDecoration(
            color:themePresets[selectedThemeIndex.value].surface,
            shape:BoxShape.circle,
            border:Border.all(color:themePresets[selectedThemeIndex.value].accent),
          ),
          child:Icon(
            emblemIcons[selectedEmblemIndex.value.clamp(0,emblemIcons.length-1).toInt()],
            size:9,
            color:themePresets[selectedThemeIndex.value].accent,
          ),
        ),
      ),
    ],
  ),
),const SizedBox(width:9),const Flexible(child:Text('BAYNZO ADMIN',overflow:TextOverflow.ellipsis,style:TextStyle(fontWeight:FontWeight.w900,letterSpacing:1.1)))]),actions:[IconButton(tooltip:_tx('محادثات العملاء','Customer chats'),onPressed:(){_playMenuClick();setState(()=>tab=2);},icon:Badge(isLabelVisible:chats.isNotEmpty,label:Text('${chats.length}'),child:const Icon(Icons.forum_outlined))),IconButton(tooltip:_tx('تغيير اللغة','Change language'),onPressed:_toggleLanguage,icon:Text(english?'ع':'EN',style:const TextStyle(fontWeight:FontWeight.w900))),if(updateAvailable)IconButton(tooltip:_tx('تحديث التطبيق متاح','App update available'),onPressed:openAppUpdate,icon:const Icon(Icons.system_update_alt,color:Colors.lightGreenAccent)),IconButton(tooltip:_tx('فحص تحديث التطبيق','Check for app updates'),onPressed:()=>checkForAppUpdate(),icon:const Icon(Icons.update)),IconButton(tooltip:_tx('الإعدادات','Settings'),onPressed:(){_playMenuClick();setState(()=>tab=5);},icon:const Icon(Icons.settings_outlined)),IconButton(tooltip:_tx('تحديث البيانات','Refresh data'),onPressed:load,icon:const Icon(Icons.refresh))]),
      body:SafeArea(child:LayoutBuilder(builder:(context,constraints){
        if(busy)return const Center(child:CircularProgressIndicator());
        if(error!=null)return Center(child:Padding(padding:const EdgeInsets.all(20),child:Text(error!,textAlign:TextAlign.center)));
        final content=AnimatedSwitcher(
          duration:const Duration(milliseconds:420),reverseDuration:const Duration(milliseconds:280),
          switchInCurve:Curves.easeOutCubic,switchOutCurve:Curves.easeInCubic,
          transitionBuilder:_pageTransition,
          child:Stack(key:ValueKey<int>(tab),children:[
            const Positioned.fill(child:_LightningBackdrop()),
            Center(child:ConstrainedBox(constraints:const BoxConstraints(maxWidth:1180),child:pages[tab])),
          ]),
        );
        if(constraints.maxWidth<900)return content;
        return Row(children:[
          NavigationRail(
            backgroundColor:themePresets[selectedThemeIndex.value].surface,
            selectedIndex:tab,
            onDestinationSelected:(v){_playMenuClick();setState(()=>tab=v);},
            labelType:NavigationRailLabelType.all,
            destinations:[
              NavigationRailDestination(icon:Icon(Icons.dashboard_outlined),label:Text(_tx('الرئيسية','Home'))),
              NavigationRailDestination(icon:Icon(Icons.insights_outlined),label:Text(_tx('التحليل','Analytics'))),
              NavigationRailDestination(icon:Icon(Icons.forum_outlined),label:Text(_tx('الشات','Chats'))),
              NavigationRailDestination(icon:Icon(Icons.receipt_long_outlined),label:Text(_tx('الطلبات','Requests'))),
              NavigationRailDestination(icon:Icon(Icons.notifications_outlined),label:Text(_tx('الإشعارات','Alerts'))),
              NavigationRailDestination(icon:Icon(Icons.settings_outlined),label:Text(_tx('الإعدادات','Settings'))),
              NavigationRailDestination(icon:Icon(Icons.auto_awesome_outlined),label:Text(_tx('الذكاء والأتمتة','Automation'))),
            ],
          ),
          const VerticalDivider(width:1),
          Expanded(child:content),
        ]);
      })),
      bottomNavigationBar:MediaQuery.of(context).size.width<900?NavigationBar(selectedIndex:tab,onDestinationSelected:(v){_playMenuClick();setState(()=>tab=v);},destinations:[
        NavigationDestination(icon:Icon(Icons.dashboard_outlined),label:_tx('الرئيسية','Home')),
        NavigationDestination(icon:Icon(Icons.insights_outlined),label:_tx('التحليل','Analytics')),
        NavigationDestination(icon:Icon(Icons.forum_outlined),label:_tx('الشات','Chats')),
        NavigationDestination(icon:Icon(Icons.receipt_long_outlined),label:_tx('الطلبات','Requests')),
        NavigationDestination(icon:Icon(Icons.notifications_outlined),label:_tx('الإشعارات','Alerts')),
        NavigationDestination(icon:Icon(Icons.settings_outlined),label:_tx('الإعدادات','Settings')),
        NavigationDestination(icon:Icon(Icons.auto_awesome_outlined),label:_tx('الذكاء','Automation')),
      ]):null,
    ));
  }

  String _money(dynamic value)=>(english?'EGP ':'ج.م ')+(double.tryParse(value?.toString()??'0')??0).toStringAsFixed(0);
  String _trend(dynamic value){final n=double.tryParse(value?.toString()??'');if(n==null)return _ui('لا توجد مقارنة');return (n>=0?'↑ ':'↓ ')+n.abs().toStringAsFixed(1)+'%';}
  Future<void> _saveAutomationRule(String key,bool enabled) async {
    final rules=automationRules.map((x)=>Map<String,dynamic>.from(x as Map)).map((x)=>x['key']==key?{...x,'enabled':enabled}:x).toList();
    try{
      await Api.request('/api/admin/automation-rules',method:'PATCH',body:{'rules':rules.map((x)=>{'key':x['key'],'enabled':x['enabled']==true}).toList()},cookie:widget.cookie);
      if(mounted)setState(()=>automationRules=rules);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم تحديث قاعدة التشغيل التلقائي','Automation rule updated'))));
      await load();
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Widget _automationHub(){
    final accent=themePresets[selectedThemeIndex.value].accent;
    Widget metric(String label,dynamic value,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>760?235:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:accent),const SizedBox(height:7),Text(label,style:const TextStyle(color:Colors.white60,fontSize:12)),Text(value?.toString()??'0',style:const TextStyle(fontSize:23,fontWeight:FontWeight.w900))]))));
    String riskLabel(dynamic v)=>v=='high'?_tx('مرتفع','High'):v=='medium'?_tx('متوسط','Medium'):_tx('منخفض','Low');
    return RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
      Row(children:[Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(_tx('الذكاء والأتمتة','Automation & intelligence'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.w900)),Text(_tx('متابعة صحة العملاء وتشغيل قواعد النظام تلقائيًا.','Customer health monitoring and automatic system rules.'),style:const TextStyle(color:Colors.white60,fontSize:12))])),IconButton(onPressed:load,icon:const Icon(Icons.refresh))]),
      const SizedBox(height:14),
      Wrap(spacing:10,runSpacing:10,children:[
        metric(_tx('العملاء النشطون','Active customers'),automationSummary['active'],Icons.verified_user_outlined),
        metric(_tx('عملاء عاليي المخاطر','High-risk customers'),automationSummary['high_risk'],Icons.warning_amber_rounded),
        metric(_tx('اشتراكات تنتهي خلال 30 يوم','Expiring in 30 days'),automationSummary['expiring_30d'],Icons.event_busy_outlined),
        metric(_tx('الإيراد الشهري المتكرر التقديري','Estimated monthly recurring revenue'),_money(automationSummary['estimated_mrr']),Icons.trending_up),
        metric(_tx('تجاوزات وقت استجابة الدعم','Support SLA breaches'),automationSummary['sla_breached'],Icons.timer_off_outlined),
        metric(_tx('إيرادات الطلبات آخر 30 يوم','Order revenue · 30 days'),_money(automationSummary['orders_revenue_30d']),Icons.payments_outlined),
      ]),
      const SizedBox(height:16),
      Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Text(_tx('قواعد التشغيل التلقائي','Automation rules'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)),
        Text(_tx('النظام ينفذ الإشعارات عند وقوع الحدث، من غير متابعة يدوية منك.','The system runs notifications when their events occur, without manual follow-up.'),style:const TextStyle(color:Colors.white60,fontSize:11)),
        const SizedBox(height:8),
        ...automationRules.map((rule)=>SwitchListTile(contentPadding:EdgeInsets.zero,value:rule['enabled']==true,title:Text(rule['label']?.toString()??rule['key']?.toString()??''),onChanged:(v)=>_saveAutomationRule(rule['key'].toString(),v))),
      ]))),
      const SizedBox(height:16),
      Text(_tx('صحة العملاء ومخاطر فقدهم','Customer health & churn risk'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)),
      if(healthCustomers.isEmpty)Text(_tx('لا توجد بيانات كافية حتى الآن.','No customer data yet.'),style:const TextStyle(color:Colors.white60)),
      ...healthCustomers.take(100).map((customer){
        final score=double.tryParse(customer['health_score']?.toString()??'0')??0;
        final risk=customer['churn_risk']?.toString()??'low';
        return Card(child:ListTile(
          leading:CircleAvatar(backgroundColor:(risk=='high'?Colors.redAccent:risk=='medium'?Colors.orangeAccent:Colors.greenAccent).withValues(alpha:.15),child:Text(score.toInt().toString(),style:TextStyle(color:risk=='high'?Colors.redAccent:risk=='medium'?Colors.orangeAccent:Colors.greenAccent,fontWeight:FontWeight.w900))),
          title:Text(customer['store_name']?.toString()??''),
          subtitle:Text('${customer['owner_email']??''} · ${_tx('مخاطر','Risk')}: ${riskLabel(risk)} · ${_tx('آخر طلب','Last order')}: ${customer['last_order_at']??'—'}',maxLines:2,overflow:TextOverflow.ellipsis),
          trailing:Text('${customer['days_to_expiry']??'—'} ${_tx('يوم','days')}',style:const TextStyle(fontSize:11)),
        ));
      }),
      const SizedBox(height:16),
      Text(_tx('متابعة وقت استجابة الدعم','Support response SLA'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)),
      Text(_tx('الهدف: عاجل 30 دقيقة، مرتفع ساعتان، عادي 8 ساعات.','Targets: urgent 30m, high 2h, normal 8h.'),style:const TextStyle(color:Colors.white60,fontSize:11)),
      if(slaTickets.isEmpty)Text(_tx('لا توجد تذاكر مفتوحة.','No open tickets.'),style:const TextStyle(color:Colors.white60)),
      ...slaTickets.take(50).map((ticket)=>Card(child:ListTile(
        leading:Icon(ticket['sla_breached']==true?Icons.warning_amber_rounded:Icons.support_agent,color:ticket['sla_breached']==true?Colors.redAccent:accent),
        title:Text(ticket['subject']?.toString()??''),
        subtitle:Text('${ticket['store_name']??''} · ${ticket['response_minutes']??0}/${ticket['sla_minutes']??0} ${_tx('دقيقة','min')}'),
        trailing:Text(ticket['sla_breached']==true?_tx('متأخر','Overdue'):_tx('ضمن الوقت','On time'),style:TextStyle(color:ticket['sla_breached']==true?Colors.redAccent:Colors.greenAccent,fontSize:10)),
      ))),
      const SizedBox(height:16),
      Text(_tx('سجل التشغيل الآلي','Automation event log'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)),
      if(automationEvents.isEmpty)Text(_tx('سيظهر سجل الإشعارات الآلية هنا بعد تنفيذها.','Automated notification events will appear here.'),style:const TextStyle(color:Colors.white60)),
      ...automationEvents.take(30).map((event)=>ListTile(dense:true,leading:Icon(Icons.bolt,color:accent),title:Text(event['rule_key']?.toString()??''),subtitle:Text('${event['entity_type']??''} · ${event['entity_id']??''} · ${event['created_at']??''}',maxLines:2,overflow:TextOverflow.ellipsis))),
    ]));
  }
  Widget _finance()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('التحليل المالي','Financial analytics'),style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),
    Text(_tx('الإيرادات المحصلة فعليًا والمصروفات المسجلة وصافي الربح مقارنة بالشهر السابق.','Collected revenue, recorded expenses, and net profit compared with the previous month.'),style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Wrap(spacing:10,runSpacing:10,children:[
      _financeStat(_tx('الإيرادات','Revenue'),financeSummary['revenue'],_trend(financeSummary['revenue_change_pct']),Icons.south_west),
      _financeStat(_tx('المصروفات','Expenses'),financeSummary['expenses'],_trend(financeSummary['expense_change_pct']),Icons.north_east),
      _financeStat(_tx('صافي الربح','Net profit'),financeSummary['profit'],_trend(financeSummary['profit_change_pct']),Icons.account_balance_wallet_outlined),
      _marginStat(),
    ]),
    const SizedBox(height:18),
    Row(mainAxisAlignment:MainAxisAlignment.spaceBetween,children:[Text(_tx('السجل الشهري','Monthly ledger'),style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),FilledButton.tonalIcon(onPressed:_addExpense,icon:const Icon(Icons.add),label:Text(_tx('مصروف','Expense')))]),
    ...financeMonthly.map((m){final rev=double.tryParse(m['revenue'].toString())??0,exp=double.tryParse(m['expenses'].toString())??0,profit=rev-exp,maxv=[rev,exp,profit.abs(),1.0].reduce((a,b)=>a>b?a:b);return Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(m['month']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.bold)),
      Text(_tx('إيرادات: ','Revenue: ')+_money(rev)),LinearProgressIndicator(value:(rev/maxv).clamp(0,1),minHeight:7),
      Text(_tx('مصروفات: ','Expenses: ')+_money(exp)),LinearProgressIndicator(value:(exp/maxv).clamp(0,1),minHeight:7),
      Text(_tx('صافي الربح: ','Net profit: ')+_money(profit),style:TextStyle(fontWeight:FontWeight.bold,color:profit>=0?Colors.greenAccent:Colors.redAccent)),
    ])));}),
    const SizedBox(height:12),Text(_tx('آخر الحركات','Recent transactions'),style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    ...financeEntries.take(35).map((e)=>ListTile(dense:true,leading:Icon(e['source_type']=='expense'?Icons.remove_circle_outline:Icons.add_circle_outline,color:e['source_type']=='expense'?Colors.redAccent:Colors.greenAccent),title:Text(e['description']?.toString()??_ui('حركة مالية')),subtitle:Text((e['created_at']??'').toString()+' · '+_ui((e['category']??e['source_type']??'').toString())),trailing:Text((e['source_type']=='expense'?'-':'+')+_money(e['amount_egp'])))),
  ]));
  Widget _financeStat(String title,dynamic value,String note,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Icon(icon,color:themePresets[selectedThemeIndex.value].accent),Text(title,style:const TextStyle(color:Colors.white60)),Text(_money(value),style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(note,style:const TextStyle(fontSize:11,color:Colors.white60))]))));
  Widget _marginStat(){
    final value=double.tryParse(financeSummary['profit_margin_pct']?.toString()??'');
    final shown=value==null?'—':value.toStringAsFixed(1)+'%';
    return SizedBox(width:MediaQuery.of(context).size.width>720?290:MediaQuery.of(context).size.width-52,child:Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[const Icon(Icons.percent,color:Color(0xFFD6AE6D)),Text(_tx('هامش الربح','Profit margin'),style:TextStyle(color:Colors.white60)),Text(shown,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(_tx('من إجمالي الإيرادات','of total revenue'),style:TextStyle(fontSize:11,color:Colors.white60))]))));
  }
  Future<void> _addExpense() async {
    final amount=TextEditingController(),description=TextEditingController();String category='تشغيل';
    final ok=await showDialog<bool>(context:context,builder:(c)=>StatefulBuilder(builder:(c,setDialog)=>AlertDialog(title:Text(_tx('تسجيل مصروف','Record expense')),content:Column(mainAxisSize:MainAxisSize.min,children:[
      TextField(controller:amount,keyboardType:const TextInputType.numberWithOptions(decimal:true),decoration:InputDecoration(labelText:_tx('القيمة بالجنيه','Amount in EGP'))),
      DropdownButtonFormField<String>(initialValue:category,items:const ['استضافة وخدمات','تسويق وإعلانات','عمولات ورسوم','تشغيل','أخرى'].map((x)=>DropdownMenuItem(value:x,child:Text(_ui(x)))).toList(),onChanged:(v)=>setDialog(()=>category=v??'تشغيل')),
      TextField(controller:description,decoration:InputDecoration(labelText:_tx('وصف المصروف','Expense description'))),
    ]),actions:[TextButton(onPressed:()=>Navigator.pop(c,false),child:Text(_ui('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,true),child:Text(_ui('حفظ')))])));
    if(ok!=true)return;
    try{await Api.request('/api/admin/finance',method:'POST',body:{'amount_egp':double.tryParse(amount.text),'category':category,'description':description.text},cookie:widget.cookie);await load();}
    catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _setChatControl(String key,Object value) async {
    try{
      final payload=<String,dynamic>{key:value};
      if(key=='video_calls_enabled'&&value==true)payload['voice_calls_enabled']=true;
      if(key=='voice_calls_enabled'&&value==false)payload['video_calls_enabled']=false;
      await Api.request('/api/admin/settings',method:'PATCH',body:payload,cookie:widget.cookie);
      if(key=='chat_availability')chatAvailable=value=='available';
      if(key=='voice_calls_enabled'){voiceCallsEnabled=value==true;if(value==false)videoCallsEnabled=false;}
      if(key=='video_calls_enabled'){videoCallsEnabled=value==true;if(value==true)voiceCallsEnabled=true;}
      if(mounted)setState((){});
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم تحديث إتاحة التواصل للعملاء'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _setCustomerCallPermission(dynamic customer,String key,bool value) async {
    final storeId=customer['store_id'].toString();
    var voice=customer['voice_enabled']==1||customer['voice_enabled']==true;
    var video=customer['video_enabled']==1||customer['video_enabled']==true;
    if(key=='voice_enabled'){voice=value;if(!voice)video=false;}
    if(key=='video_enabled'){video=value;if(video)voice=true;}
    try{
      final result=await Api.request('/api/admin/call-permissions',method:'PATCH',body:{'store_id':storeId,'voice_enabled':voice,'video_enabled':video},cookie:widget.cookie);
      final index=callPermissions.indexWhere((x)=>x['store_id'].toString()==storeId);
      if(index>=0)callPermissions[index]={...Map<String,dynamic>.from(callPermissions[index]),'voice_enabled':result['voice_enabled']==true?1:0,'video_enabled':result['video_enabled']==true?1:0};
      if(mounted)setState((){});
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم تحديث صلاحيات مكالمات العميل','Customer call permissions updated'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Widget _chatInbox()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    SizedBox(width:double.infinity,child:FilledButton.icon(style:FilledButton.styleFrom(padding:const EdgeInsets.symmetric(vertical:16)),onPressed:()=>_setChatControl('chat_availability',chatAvailable?'unavailable':'available'),icon:Icon(chatAvailable?Icons.wifi_tethering:Icons.do_not_disturb_on),label:Text(chatAvailable?_ui('متاح للعملاء · إيقاف الشات بالكامل'): _ui('غير متاح حاليًا · إعادة فتح الشات')))),
    const SizedBox(height:8),
    Wrap(spacing:8,runSpacing:8,children:[
      OutlinedButton.icon(onPressed:()=>_setChatControl('voice_calls_enabled',!voiceCallsEnabled),icon:Icon(voiceCallsEnabled?Icons.call:Icons.call_end),label:Text(_ui(voiceCallsEnabled?'الصوت متاح':'الصوت مغلق'))),
      OutlinedButton.icon(onPressed:()=>_setChatControl('video_calls_enabled',!videoCallsEnabled),icon:Icon(videoCallsEnabled?Icons.videocam:Icons.videocam_off),label:Text(_ui(videoCallsEnabled?'الفيديو متاح':'الفيديو مغلق'))),
    ]),
    const SizedBox(height:18),
    Text(_tx('اعتراضات حظر الحسابات','Account ban appeals'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(banAppeals.where((a)=>a['status']=='pending').isEmpty)Text(_tx('لا توجد اعتراضات معلقة.','No pending appeals.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    ...banAppeals.where((a)=>a['status']=='pending').take(30).map((a)=>Card(child:Padding(padding:const EdgeInsets.all(12),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(a['owner_name']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.w800)),
      Text(a['owner_email']?.toString()??'',style:const TextStyle(color:Colors.white60,fontSize:11)),
      const SizedBox(height:6),
      Text(a['message']?.toString()??''),
      Text('${_tx('سبب الحظر','Ban reason')}: ${a['ban_reason']??_tx('غير مسجل','Not recorded')}',style:const TextStyle(color:Colors.white60,fontSize:11)),
      const SizedBox(height:8),
      Wrap(spacing:8,children:[
        FilledButton(onPressed:()=>_reviewBanAppeal(a,'approved'),child:Text(_tx('قبول وفك الحظر','Approve & unban'))),
        OutlinedButton(onPressed:()=>_reviewBanAppeal(a,'rejected'),child:Text(_tx('رفض الاعتراض','Reject appeal'))),
      ]),
    ])))),
    const SizedBox(height:18),
    Text(_tx('أرشيف الحسابات المحذوفة','Archived customer accounts'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(archivedAccounts.isEmpty)Text(_tx('لا توجد حسابات مؤرشفة.','No archived accounts.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    ...archivedAccounts.take(30).map((a)=>Card(child:ListTile(
      leading:const Icon(Icons.archive_outlined),
      title:Text(a['owner_name']?.toString()??''),
      subtitle:Text('${a['owner_email']??''} · ${a['deleted_at']??''}',maxLines:2,overflow:TextOverflow.ellipsis),
      trailing:const Icon(Icons.chevron_right),
      onTap:()=>_openArchivedAccount(a),
    ))),
    const SizedBox(height:18),
    Text(_tx('سلة محذوفات المحادثات والرسائل','Conversation and message recycle bin'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(supportTrashTickets.isEmpty&&supportTrashMessages.isEmpty)Text(_tx('سلة المحذوفات فارغة.','Recycle bin is empty.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    ...supportTrashTickets.take(40).map((x)=>Card(child:ListTile(
      leading:const Icon(Icons.delete_outline,color:Colors.orangeAccent),
      title:Text(x['subject']?.toString()??_tx('محادثة محذوفة','Deleted conversation')),
      subtitle:Text('${x['owner_email']??''} · ${x['deleted_at']??''}',maxLines:2,overflow:TextOverflow.ellipsis),
      trailing:TextButton(onPressed:()=>_restoreSupportTrash(x,message:false),child:Text(_tx('استعادة','Restore'))),
    ))),
    ...supportTrashMessages.take(40).map((x)=>Card(child:ListTile(
      leading:const Icon(Icons.message_outlined,color:Colors.orangeAccent),
      title:Text(x['subject']?.toString()??_tx('رسالة محذوفة','Deleted message')),
      subtitle:Text('${x['message']??''} · ${x['owner_email']??''}',maxLines:2,overflow:TextOverflow.ellipsis),
      trailing:TextButton(onPressed:()=>_restoreSupportTrash(x,message:true),child:Text(_tx('استعادة','Restore'))),
    ))),
    const SizedBox(height:18),
    Text(_tx('صلاحيات المكالمات لكل عميل','Call permissions per customer'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    Text(_tx('تقدر تسمح أو تمنع المكالمات الصوتية والفيديو لكل متجر بشكل مستقل.','Allow or deny audio and video calls for each customer separately.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    if(callPermissions.isEmpty)Text(_tx('لا توجد حسابات عملاء.','No customer accounts yet.')),
    ...callPermissions.map((customer)=>Card(child:Padding(padding:const EdgeInsets.symmetric(horizontal:12,vertical:6),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Text(customer['store_name']?.toString()??_ui('عميل'),style:const TextStyle(fontWeight:FontWeight.w800)),
      Text(customer['owner_email']?.toString()??'',style:const TextStyle(color:Colors.white60,fontSize:11)),
      SwitchListTile(dense:true,contentPadding:EdgeInsets.zero,title:Text(_tx('مكالمة صوتية','Audio call')),value:customer['voice_enabled']==1||customer['voice_enabled']==true,onChanged:voiceCallsEnabled?(v)=>_setCustomerCallPermission(customer,'voice_enabled',v):null),
      SwitchListTile(dense:true,contentPadding:EdgeInsets.zero,title:Text(_tx('مكالمة فيديو','Video call')),value:customer['video_enabled']==1||customer['video_enabled']==true,onChanged:videoCallsEnabled?(v)=>_setCustomerCallPermission(customer,'video_enabled',v):null),
    ])))),
    const SizedBox(height:14),
    Row(children:[
      Expanded(child:Text(_tx('محادثات العملاء','Customer conversations'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold))),
      FilledButton.icon(onPressed:_startCustomerConversation,icon:const Icon(Icons.add_comment_outlined),label:Text(_tx('ابدأ محادثة','Start chat'))),
    ]),
    const SizedBox(height:8),
    Text(_tx('تقدر ترد على رسائل العملاء أو تبدأ محادثة جديدة من طرف الإدارة.','Reply to customer messages or start a new conversation as admin.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:14),
    Text(_tx('رسائل زوار الموقع','Website visitor chats'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    if(chats.isEmpty)Text(_tx('لا توجد محادثات زوار حتى الآن.','No visitor chats yet.')),
    ...chats.map((c)=>Card(child:ListTile(leading:Icon(c['needs_human']==1?Icons.priority_high:Icons.chat_bubble_outline,color:c['needs_human']==1?Colors.orangeAccent:themePresets[selectedThemeIndex.value].accent),title:Text(c['guest_name']?.toString()??_ui('زائر')),subtitle:Text((c['guest_email']??_ui('بدون بريد')).toString()+' · '+(c['last_message']??'').toString(),maxLines:2,overflow:TextOverflow.ellipsis),trailing:Text(_statusLabel(c['status'])),onTap:()=>_openChat(c)))),
    const SizedBox(height:18),
    Text(_tx('محادثات بدأتها الإدارة','Admin-initiated conversations'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
    const SizedBox(height:8),TextField(decoration:InputDecoration(prefixIcon:const Icon(Icons.search),hintText:_tx('ابحث في محادثات العملاء','Search customer conversations')),onChanged:(v)=>setState(()=>supportSearch=v.trim().toLowerCase())),
    if(supportTickets.isEmpty)Text(_tx('لم تبدأ أي محادثات مع العملاء بعد.','No admin-initiated conversations yet.')),
    ...supportTickets.where((t)=>supportSearch.isEmpty||('${t['subject']??''} ${t['store_name']??''} ${t['owner_email']??''} ${t['last_message']??''}').toLowerCase().contains(supportSearch)).map((t)=>Card(child:ListTile(leading:CircleAvatar(backgroundColor:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent.withValues(alpha:.14),child:Icon(t['is_pinned']==1?Icons.push_pin:t['is_muted']==1?Icons.notifications_off_outlined:Icons.person_outline,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent)),title:Text(t['store_name']?.toString()??_ui('عميل'),style:const TextStyle(fontWeight:FontWeight.w900)),subtitle:Text('${t['subject']??_ui('محادثة')} · ${t['owner_email']??''}\n${t['last_message']??''}',maxLines:2,overflow:TextOverflow.ellipsis),trailing:Row(mainAxisSize:MainAxisSize.min,children:[Column(mainAxisAlignment:MainAxisAlignment.center,children:[Text(_statusLabel(t['status'])),Text('${t['message_count']??0} ${_tx('رسالة','messages')}',style:const TextStyle(fontSize:9,color:Colors.white54))]),PopupMenuButton<String>(tooltip:_tx('إدارة المحادثة','Manage conversation'),onSelected:(v){if(v=='block'||v=='unblock')_toggleSupportConversationBlock(t,v=='unblock');if(v=='trash')_trashSupportConversation(t);},itemBuilder:(c)=>[PopupMenuItem(value:t['is_blocked']==1||t['is_blocked']==true?'unblock':'block',child:Text(t['is_blocked']==1||t['is_blocked']==true?_tx('إعادة فتح المحادثة','Unblock conversation'):_tx('إيقاف المحادثة فقط','Block conversation'))),PopupMenuItem(value:'trash',child:Text(_tx('نقل المحادثة لسلة المحذوفات','Move conversation to recycle bin')))])]),onTap:()=>_openSupportConversation(t)))),
  ]));
  Future<void> _startCustomerConversation() async {
    final activeStores=stores.where((s)=>s['status']?.toString()=='active').toList();
    if(activeStores.isEmpty){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('لا توجد متاجر نشطة لبدء محادثة معها.'))));return;}
    String selected=activeStores.first['store_id'].toString();
    final subject=TextEditingController(text:_ui('رسالة من إدارة المنصة'));
    final message=TextEditingController();
    bool sending=false;
    await showDialog<void>(context:context,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('ابدأ محادثة مع عميل','Start a customer conversation')),
      content:SizedBox(width:480,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        DropdownButtonFormField<String>(initialValue:selected,decoration:InputDecoration(labelText:_tx('اختار المتجر / العميل','Select store / customer')),items:activeStores.map((st)=>DropdownMenuItem<String>(value:st['store_id'].toString(),child:Text('${st['store_name']??'متجر'} · ${st['owner_email']??''}',overflow:TextOverflow.ellipsis))).toList(),onChanged:(v){if(v!=null)setDialog(()=>selected=v);}),
        const SizedBox(height:10),
        TextField(controller:subject,decoration:InputDecoration(labelText:_tx('عنوان المحادثة','Conversation subject'))),
        const SizedBox(height:10),
        TextField(controller:message,minLines:3,maxLines:5,decoration:InputDecoration(labelText:_tx('اكتب أول رسالة للعميل','Write your first message'))),
      ]))),
      actions:[
        TextButton(onPressed:sending?null:()=>Navigator.pop(dialog),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:sending?null:()async{
          if(message.text.trim().length<5||subject.text.trim().length<4){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('اكتب عنوانًا ورسالة لا تقل عن 5 أحرف.'))));return;}
          setDialog(()=>sending=true);
          try{
            await Api.request('/api/admin/support',method:'POST',body:{'store_id':selected,'subject':subject.text.trim(),'message':message.text.trim()},cookie:widget.cookie);
            if(dialog.mounted)Navigator.pop(dialog);
            await load();
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم إرسال أول رسالة للعميل وفتح المحادثة في حسابه.'))));
          }catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },child:Text(sending?_tx('جاري الإرسال...','Sending...'):_tx('إرسال وبدء المحادثة','Send and start chat'))),
      ],
    )));
    subject.dispose();message.dispose();
  }
  Future<void> _openSupportConversation(dynamic ticket) async {
    final path='/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}';
    final callPath='$path/call';
    final input=TextEditingController();
    final scroll=ScrollController();
    Timer? timer;
    var messages=<dynamic>[],reactions=<dynamic>[];
    var preferences=<String,dynamic>{'is_pinned':0,'is_muted':0};
    var callState=<String,dynamic>{'history':<dynamic>[]};
    var sending=false,loading=true,initialScrollDone=false;
    Future<void> refresh() async {
      final results=await Future.wait([Api.request(path,cookie:widget.cookie),Api.request(callPath,cookie:widget.cookie)]);
      final fresh=results[0],calls=results[1];
      if(ticket is Map)ticket.addAll(Map<String,dynamic>.from(fresh['ticket']??{}));
      messages=(fresh['messages'] as List?)??[];
      reactions=(fresh['reactions'] as List?)??[];
      preferences=Map<String,dynamic>.from(fresh['preferences']??{});
      callState=calls;loading=false;
    }
    try{await refresh();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));input.dispose();scroll.dispose();return;}
    if(!mounted){input.dispose();scroll.dispose();return;}
    await showDialog<void>(
      context:context,barrierDismissible:false,
      builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog){
        if(!initialScrollDone){initialScrollDone=true;WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.jumpTo(scroll.position.maxScrollExtent);});}
        timer??=Timer.periodic(const Duration(seconds:3),(_)async{
          try{
            final nearBottom=!scroll.hasClients||scroll.position.maxScrollExtent-scroll.position.pixels<130;
            await refresh();
            if(dialog.mounted){setDialog((){});if(nearBottom)WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.animateTo(scroll.position.maxScrollExtent,duration:const Duration(milliseconds:220),curve:Curves.easeOut);});}
          }catch(_){}
        });
        final preset=themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()];
        final activeCall=callState['active_call'] as Map?;
        final history=(callState['history'] as List?)??[];
        Future<void> action(String name,{bool? enabled,String? messageId,String? emoji}) async {
          try{await Api.request(path,method:'PATCH',body:{'action':name,'enabled':enabled,'message_id':messageId,'emoji':emoji},cookie:widget.cookie);await refresh();if(dialog.mounted)setDialog((){});await load();}
          catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        }
        Future<void> resolveConversation() async {
          try{await Api.request(path,method:'PATCH',body:{'status':'resolved'},cookie:widget.cookie);ticket['status']='resolved';if(dialog.mounted)setDialog((){});await load();}
          catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        }
        Future<void> sendMessage() async {
          final text=input.text.trim();if(text.length<2||sending)return;
          setDialog(()=>sending=true);
          try{
            await Api.request(path,method:'PATCH',body:{'message':text},cookie:widget.cookie);
            input.clear();await refresh();
            if(dialog.mounted){setDialog(()=>sending=false);WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.animateTo(scroll.position.maxScrollExtent,duration:const Duration(milliseconds:260),curve:Curves.easeOut);});}
            await load();
          }catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        }
        Widget messageBubble(dynamic msg){
          final mine=msg['sender_type']=='admin';
          final related=reactions.where((r)=>r['message_id']==msg['id']).toList();
          final created=DateTime.tryParse(msg['created_at']?.toString()??'');
          final time=created==null?'':TimeOfDay.fromDateTime(created.toLocal()).format(dialog);
          final read=mine&&(msg['read_at']!=null&&msg['read_at'].toString().isNotEmpty);
          return Align(alignment:mine?Alignment.centerRight:Alignment.centerLeft,child:ConstrainedBox(
            constraints:BoxConstraints(maxWidth:MediaQuery.sizeOf(dialog).width*.72),
            child:Container(
              margin:EdgeInsets.only(left:mine?48:0,right:mine?0:48,top:5,bottom:5),
              padding:const EdgeInsets.fromLTRB(13,9,13,7),
              decoration:BoxDecoration(
                color:mine?Color.lerp(preset.surface,preset.accent,.19):preset.surface.withValues(alpha:.96),
                border:Border.all(color:mine?preset.accent.withValues(alpha:.55):Colors.white.withValues(alpha:.09)),
                borderRadius:BorderRadius.only(topLeft:const Radius.circular(17),topRight:const Radius.circular(17),bottomLeft:Radius.circular(mine?17:4),bottomRight:Radius.circular(mine?4:17)),
                boxShadow:mine?[BoxShadow(color:preset.accent.withValues(alpha:.07),blurRadius:15)]:null,
              ),
              child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
                Text(mine?_tx('أنت · الإدارة','You · Admin'):_tx('العميل','Customer'),style:TextStyle(color:mine?preset.accent:Colors.white70,fontSize:10,fontWeight:FontWeight.w800)),
                const SizedBox(height:4),SelectableText(msg['message']?.toString()??'',style:const TextStyle(fontSize:14,height:1.4,color:Colors.white)),
                const SizedBox(height:4),
                Row(mainAxisSize:MainAxisSize.min,mainAxisAlignment:MainAxisAlignment.end,children:[
                  if(time.isNotEmpty)Text(time,style:const TextStyle(fontSize:9,color:Colors.white54)),
                  if(mine)Padding(padding:const EdgeInsets.only(left:4),child:Icon(read?Icons.done_all:Icons.done,size:14,color:read?themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent:Colors.white54)),
                ]),
                if(related.isNotEmpty)Padding(padding:const EdgeInsets.only(top:4),child:Wrap(spacing:4,children:[for(final emoji in ['👍','❤️','😂','👏','🔥'])if(related.any((r)=>r['emoji']==emoji))Container(padding:const EdgeInsets.symmetric(horizontal:7,vertical:3),decoration:BoxDecoration(color:Colors.black.withValues(alpha:.18),borderRadius:BorderRadius.circular(20)),child:Text('$emoji ${related.where((r)=>r['emoji']==emoji).length}',style:const TextStyle(fontSize:11)))])),
                Align(alignment:Alignment.centerRight,child:PopupMenuButton<String>(
                  tooltip:_tx('تفاعل مع الرسالة','React to message'),padding:EdgeInsets.zero,constraints:const BoxConstraints(minWidth:42),
                  icon:const Icon(Icons.add_reaction_outlined,size:16,color:Colors.white54),
                  onSelected:(value){
                    if(value=='delete'||value=='restore'){action(value=='delete'?'delete_message':'restore_message',messageId:msg['id'].toString());}
                    else{action('react',messageId:msg['id'].toString(),emoji:value);}
                  },
                  itemBuilder:(_)=>[
                    for(final emoji in ['👍','❤️','😂','👏','🔥'])PopupMenuItem(value:emoji,child:Text(emoji)),
                    PopupMenuItem(value:msg['is_deleted']==1||msg['is_deleted']==true?'restore':'delete',child:Text(msg['is_deleted']==1||msg['is_deleted']==true?_tx('استعادة الرسالة','Restore message'):_tx('حذف الرسالة إلى السلة','Move message to trash'))),
                  ],
                )),
              ]),
            ),
          ));
        }
        return Dialog(insetPadding:EdgeInsets.zero,backgroundColor:preset.background,shape:const RoundedRectangleBorder(borderRadius:BorderRadius.zero),
          child:SizedBox(width:MediaQuery.sizeOf(dialog).width,height:MediaQuery.sizeOf(dialog).height,child:Column(children:[
            Container(padding:EdgeInsets.only(left:12,right:12,top:MediaQuery.paddingOf(dialog).top+8,bottom:12),decoration:BoxDecoration(color:preset.surface,border:Border(bottom:BorderSide(color:preset.accent.withValues(alpha:.25)))),child:Row(children:[
              IconButton(onPressed:()=>Navigator.pop(dialog),icon:const Icon(Icons.arrow_back)),
              Container(width:42,height:42,decoration:BoxDecoration(shape:BoxShape.circle,color:preset.accent.withValues(alpha:.15),border:Border.all(color:preset.accent.withValues(alpha:.5))),child:Icon(Icons.person_outline,color:preset.accent)),
              const SizedBox(width:10),
              Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
                Text(ticket['store_name']?.toString()??_tx('العميل','Customer'),maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(fontWeight:FontWeight.w900,fontSize:15)),
                Text(ticket['owner_email']?.toString()??ticket['subject']?.toString()??'',maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(color:Colors.white54,fontSize:10)),
                Text(_statusLabel(ticket['status']),style:TextStyle(color:preset.accent,fontSize:10,fontWeight:FontWeight.w700)),
              ])),
              PopupMenuButton<String>(
                tooltip:_tx('إعدادات المحادثة','Conversation options'),
                onSelected:(v){if(v=='pin')action('pin',enabled:preferences['is_pinned']!=1);if(v=='mute')action('mute',enabled:preferences['is_muted']!=1);if(v=='archive')action('archive',enabled:true);if(v=='resolve')resolveConversation();},
                itemBuilder:(_)=>[
                  PopupMenuItem(value:'pin',child:Text(preferences['is_pinned']==1?_tx('إلغاء التثبيت','Unpin'):_tx('تثبيت المحادثة','Pin chat'))),
                  PopupMenuItem(value:'mute',child:Text(preferences['is_muted']==1?_tx('إلغاء الكتم','Unmute'):_tx('كتم الإشعارات','Mute'))),
                  PopupMenuItem(value:'archive',child:Text(_tx('أرشفة المحادثة','Archive chat'))),
                  PopupMenuItem(value:'resolve',child:Text(_tx('إنهاء المحادثة','Resolve conversation'))),
                ],
              ),
              IconButton(tooltip:_tx('مكالمة صوتية','Audio call'),onPressed:()=>showDialog<void>(context:context,builder:(_)=>SupportCallDialog(ticketId:ticket['id'].toString(),cookie:widget.cookie,mediaType:'audio')),icon:const Icon(Icons.call_outlined)),
              IconButton(tooltip:_tx('مكالمة فيديو','Video call'),onPressed:()=>showDialog<void>(context:context,builder:(_)=>SupportCallDialog(ticketId:ticket['id'].toString(),cookie:widget.cookie,mediaType:'video')),icon:const Icon(Icons.videocam_outlined)),
            ])),
            Container(width:double.infinity,padding:const EdgeInsets.symmetric(horizontal:14,vertical:9),decoration:BoxDecoration(color:preset.surface.withValues(alpha:.7),border:Border(bottom:BorderSide(color:preset.accent.withValues(alpha:.12)))),child:Wrap(spacing:14,runSpacing:6,children:[Text('${_tx('الباقة','Plan')}: ${ticket['store_plan']??'—'}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('المنتجات','Products')}: ${ticket['products_count']??0}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('الطلبات','Orders')}: ${ticket['orders_count']??0}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('مبيعات 30 يوم','Sales · 30d')}: ${_money(ticket['revenue_30d'])}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('تذاكر مفتوحة','Open tickets')}: ${ticket['open_support_tickets_count']??0}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('آخر طلب','Last order')}: ${ticket['last_order_at']??'—'}',style:const TextStyle(fontSize:10,color:Colors.white70)),Text('${_tx('الحساب','Account')}: ${ticket['store_status']??'—'}',style:const TextStyle(fontSize:10,color:Colors.white70))])),
            if(activeCall!=null&&activeCall['status']=='ringing'&&activeCall['caller_type']=='customer')
              Container(width:double.infinity,padding:const EdgeInsets.all(9),color:preset.accent.withValues(alpha:.12),child:FilledButton.icon(onPressed:()=>showDialog<void>(context:context,builder:(_)=>SupportCallDialog(ticketId:ticket['id'].toString(),cookie:widget.cookie,mediaType:activeCall['media_type']?.toString()??'audio',incomingCallId:activeCall['id']?.toString())),icon:const Icon(Icons.call_received),label:Text(_tx('مكالمة واردة · رد الآن','Incoming call · Answer now')))),
            if(history.isNotEmpty)SizedBox(height:42,child:ListView(scrollDirection:Axis.horizontal,padding:const EdgeInsets.symmetric(horizontal:12,vertical:4),children:[for(final call in history)Padding(padding:const EdgeInsets.only(right:6),child:Chip(avatar:Icon(call['media_type']=='video'?Icons.videocam:Icons.call,size:15),label:Text('${call['status']} · ${call['created_at']}',style:const TextStyle(fontSize:10))))])),
            Padding(padding:const EdgeInsets.fromLTRB(12,6,12,2),child:SingleChildScrollView(scrollDirection:Axis.horizontal,child:Row(children:[
              for(final quick in (english?['Thanks, we are checking this.','Your request is being reviewed.','Please send your order number.']:['شكرًا ليك، بنراجع طلبك.','طلبك قيد المراجعة وهنتابع معاك.','ابعتلنا رقم الطلب لو سمحت.']))Padding(padding:const EdgeInsetsDirectional.only(end:6),child:ActionChip(label:Text(quick,style:const TextStyle(fontSize:10)),onPressed:()=>setDialog((){input.text=quick;input.selection=TextSelection.collapsed(offset:input.text.length);}))),
            ]))),
            Expanded(child:Container(
              decoration:BoxDecoration(gradient:LinearGradient(begin:Alignment.topCenter,end:Alignment.bottomCenter,colors:[preset.background,preset.background,preset.surface.withValues(alpha:.32)])),
              child:loading?const Center(child:CircularProgressIndicator()):messages.isEmpty
                ?Center(child:Column(mainAxisSize:MainAxisSize.min,children:[Icon(Icons.waving_hand_outlined,size:42,color:preset.accent),const SizedBox(height:10),Text(_tx('ابدأ المحادثة برسالة جديدة','Start the conversation with a message'),style:const TextStyle(color:Colors.white60))]))
                :ListView.builder(controller:scroll,padding:const EdgeInsets.fromLTRB(14,14,14,18),itemCount:messages.length,itemBuilder:(_,index)=>messageBubble(messages[index])),
            )),
            Container(padding:EdgeInsets.fromLTRB(10,9,10,MediaQuery.paddingOf(dialog).bottom+9),decoration:BoxDecoration(color:preset.surface,border:Border(top:BorderSide(color:preset.accent.withValues(alpha:.22)))),child:Row(crossAxisAlignment:CrossAxisAlignment.end,children:[
              Expanded(child:Container(decoration:BoxDecoration(color:preset.background,borderRadius:BorderRadius.circular(24),border:Border.all(color:preset.accent.withValues(alpha:.24))),child:TextField(controller:input,minLines:1,maxLines:5,textCapitalization:TextCapitalization.sentences,onSubmitted:(_)=>sendMessage(),decoration:InputDecoration(hintText:_tx('اكتب رسالتك...','Type a message...'),border:InputBorder.none,contentPadding:const EdgeInsets.symmetric(horizontal:17,vertical:12),isDense:true)))),
              const SizedBox(width:8),Container(decoration:BoxDecoration(shape:BoxShape.circle,color:preset.accent),child:IconButton(onPressed:sending?null:sendMessage,color:preset.background,icon:sending?const SizedBox(width:19,height:19,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.send_rounded))),
            ])),
          ])),
        );
      }),
    );
    timer?.cancel();input.dispose();scroll.dispose();
  }
  Future<void> _openChat(dynamic chat) async {
    final data=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);
    if(!mounted)return;
    var messages=(data['messages'] as List?)??[];
    final input=TextEditingController();final scroll=ScrollController();Timer? chatTimer;var sending=false;
    await showDialog<void>(context:context,barrierDismissible:false,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog){
      chatTimer??=Timer.periodic(const Duration(seconds:5),(_)async{
        try{final nearBottom=!scroll.hasClients||scroll.position.maxScrollExtent-scroll.position.pixels<130;final fresh=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);messages=(fresh['messages'] as List?)??[];if(dialog.mounted){setDialog((){});if(nearBottom)WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.animateTo(scroll.position.maxScrollExtent,duration:const Duration(milliseconds:220),curve:Curves.easeOut);});}}catch(_){}
      });
      final preset=themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()];
      Future<void> send()async{
        final message=input.text.trim();if(message.length<2||sending)return;setDialog(()=>sending=true);
        try{await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'message':message},cookie:widget.cookie);input.clear();final fresh=await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),cookie:widget.cookie);messages=(fresh['messages'] as List?)??[];if(dialog.mounted){setDialog(()=>sending=false);WidgetsBinding.instance.addPostFrameCallback((_){if(scroll.hasClients)scroll.animateTo(scroll.position.maxScrollExtent,duration:const Duration(milliseconds:250),curve:Curves.easeOut);});}await load();}
        catch(e){if(dialog.mounted)setDialog(()=>sending=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
      }
      Widget bubble(dynamic message){
        final mine=message['sender_type']=='admin',assistant=message['sender_type']=='assistant';final created=DateTime.tryParse(message['created_at']?.toString()??'');final time=created==null?'':TimeOfDay.fromDateTime(created.toLocal()).format(dialog);
        return Align(alignment:mine?Alignment.centerRight:Alignment.centerLeft,child:ConstrainedBox(constraints:BoxConstraints(maxWidth:MediaQuery.sizeOf(dialog).width*.72),child:Container(
          margin:EdgeInsets.only(left:mine?48:0,right:mine?0:48,top:5,bottom:5),padding:const EdgeInsets.fromLTRB(13,9,13,7),
          decoration:BoxDecoration(color:mine?Color.lerp(preset.surface,preset.accent,.19):preset.surface,border:Border.all(color:mine?preset.accent.withValues(alpha:.5):Colors.white12),borderRadius:BorderRadius.only(topLeft:const Radius.circular(17),topRight:const Radius.circular(17),bottomLeft:Radius.circular(mine?17:4),bottomRight:Radius.circular(mine?4:17))),
          child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
            Text(mine?_tx('أنت · الإدارة','You · Admin'):assistant?_tx('مساعد KHOFASH','KHOFASH assistant'):_tx('الزائر','Visitor'),style:TextStyle(color:mine?preset.accent:assistant?preset.accent:Colors.white70,fontSize:10,fontWeight:FontWeight.w800)),
            const SizedBox(height:4),SelectableText(message['message']?.toString()??'',style:const TextStyle(fontSize:14,height:1.4)),
            if(time.isNotEmpty)Align(alignment:Alignment.centerRight,child:Padding(padding:const EdgeInsets.only(top:4),child:Text(time,style:const TextStyle(fontSize:9,color:Colors.white54)))),
          ]),
        )));
      }
      return Dialog(insetPadding:EdgeInsets.zero,backgroundColor:preset.background,shape:const RoundedRectangleBorder(borderRadius:BorderRadius.zero),child:SizedBox(width:MediaQuery.sizeOf(dialog).width,height:MediaQuery.sizeOf(dialog).height,child:Column(children:[
        Container(padding:EdgeInsets.only(left:12,right:12,top:MediaQuery.paddingOf(dialog).top+8,bottom:12),decoration:BoxDecoration(color:preset.surface,border:Border(bottom:BorderSide(color:preset.accent.withValues(alpha:.25)))),child:Row(children:[
          IconButton(onPressed:()=>Navigator.pop(dialog),icon:const Icon(Icons.arrow_back)),
          Container(width:42,height:42,decoration:BoxDecoration(shape:BoxShape.circle,color:preset.accent.withValues(alpha:.15),border:Border.all(color:preset.accent.withValues(alpha:.5))),child:Icon(Icons.person_outline,color:preset.accent)),
          const SizedBox(width:10),
          Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[Text(chat['guest_name']?.toString()??_tx('زائر الموقع','Website visitor'),maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(fontWeight:FontWeight.w900,fontSize:15)),Text(chat['guest_email']?.toString()??_tx('بدون بريد إلكتروني','No email address'),maxLines:1,overflow:TextOverflow.ellipsis,style:const TextStyle(color:Colors.white54,fontSize:10)),Text(_statusLabel(chat['status']),style:TextStyle(color:preset.accent,fontSize:10,fontWeight:FontWeight.w700))])),
          IconButton(tooltip:_tx('إنهاء المحادثة','End conversation'),onPressed:()async{try{await Api.request('/api/admin/chat/'+Uri.encodeComponent(chat['id'].toString()),method:'POST',body:{'status':'resolved'},cookie:widget.cookie);if(dialog.mounted)Navigator.pop(dialog);await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}},icon:const Icon(Icons.check_circle_outline)),
        ])),
        Expanded(child:Container(decoration:BoxDecoration(gradient:LinearGradient(begin:Alignment.topCenter,end:Alignment.bottomCenter,colors:[preset.background,preset.surface.withValues(alpha:.28)])),child:messages.isEmpty?Center(child:Text(_tx('لا توجد رسائل بعد','No messages yet'),style:const TextStyle(color:Colors.white54))):ListView.builder(controller:scroll,padding:const EdgeInsets.all(14),itemCount:messages.length,itemBuilder:(_,index)=>bubble(messages[index])))),
        Container(padding:EdgeInsets.fromLTRB(10,9,10,MediaQuery.paddingOf(dialog).bottom+9),decoration:BoxDecoration(color:preset.surface,border:Border(top:BorderSide(color:preset.accent.withValues(alpha:.22)))),child:Row(crossAxisAlignment:CrossAxisAlignment.end,children:[
          Expanded(child:Container(decoration:BoxDecoration(color:preset.background,borderRadius:BorderRadius.circular(24),border:Border.all(color:preset.accent.withValues(alpha:.24))),child:TextField(controller:input,minLines:1,maxLines:5,textCapitalization:TextCapitalization.sentences,onSubmitted:(_)=>send(),decoration:InputDecoration(hintText:_tx('اكتب رسالتك...','Type a message...'),border:InputBorder.none,contentPadding:const EdgeInsets.symmetric(horizontal:17,vertical:12),isDense:true)))),
          const SizedBox(width:8),Container(decoration:BoxDecoration(shape:BoxShape.circle,color:preset.accent),child:IconButton(onPressed:sending?null:send,color:preset.background,icon:sending?const SizedBox(width:19,height:19,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.send_rounded))),
        ])),
      ])));
    }));
    chatTimer?.cancel();input.dispose();scroll.dispose();
  }

  Widget _overview(){
    final activeStores=stores.where((s)=>s['status']=='active').length;
    final suspendedStores=stores.where((s)=>s['status']=='suspended').length;
    final openTickets=supportTickets.where((t)=>t['status']!='resolved').length;
    final urgentTickets=supportTickets.where((t)=>t['priority']=='urgent'||t['priority']=='high').toList();
    final pendingPayments=requests.where((r)=>r['status']=='pending'||r['status']=='awaiting_payment').length;
    final pendingPlanChanges=planRequests.where((r)=>r['status']=='pending').length;
    final pendingRenewals=renewals.where((r)=>r['status']=='pending').length;
    final pendingTotal=pendingPayments+pendingPlanChanges+pendingRenewals;
    final followUpStores=stores.where((s)=>(int.tryParse(s['open_support_tickets_count']?.toString()??'0')??0)>0).take(6).toList();
    return RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
      Row(children:[Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Text(_tx('مركز القيادة','Command center'),style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),
        Text(_tx('ملخص مباشر لحالة العملاء والاشتراكات والدعم والإيرادات.','Live view of customers, subscriptions, support, and revenue.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
      ])),IconButton(onPressed:load,tooltip:_tx('تحديث البيانات','Refresh data'),icon:const Icon(Icons.refresh))]),
      const SizedBox(height:14),
      Wrap(spacing:10,runSpacing:10,children:[
        _overviewMetric(_tx('إجمالي العملاء','Total customers'),stores.length.toString(),Icons.storefront),
        _overviewMetric(_tx('عملاء نشطون','Active customers'),activeStores.toString(),Icons.verified_user_outlined),
        _overviewMetric(_tx('حسابات موقوفة','Suspended accounts'),suspendedStores.toString(),Icons.pause_circle_outline),
        _overviewMetric(_tx('طلبات تحتاج مراجعة','Pending reviews'),pendingTotal.toString(),Icons.pending_actions),
        _overviewMetric(_tx('محادثات مفتوحة','Open support chats'),openTickets.toString(),Icons.forum_outlined),
        _overviewMetric(_tx('أجهزة الإدارة','Admin devices'),devices.length.toString(),Icons.devices),
      ]),
      const SizedBox(height:14),
      Wrap(spacing:10,runSpacing:10,children:[
        _financeStat(_tx('إيرادات الشهر','Monthly revenue'),financeSummary['revenue'],_trend(financeSummary['revenue_change_pct']),Icons.south_west),
        _financeStat(_tx('صافي الربح','Net profit'),financeSummary['profit'],_trend(financeSummary['profit_change_pct']),Icons.account_balance_wallet_outlined),
      ]),
      const SizedBox(height:16),
      Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Text(_tx('اختصارات سريعة','Quick actions'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.w800)),
        const SizedBox(height:10),
        Wrap(spacing:8,runSpacing:8,children:[
          OutlinedButton.icon(onPressed:()=>setState(()=>tab=1),icon:const Icon(Icons.insights_outlined),label:Text(_tx('التحليل المالي','Financial analytics'))),
          OutlinedButton.icon(onPressed:()=>setState(()=>tab=2),icon:const Icon(Icons.forum_outlined),label:Text(_tx('محادثات العملاء','Customer chats'))),
          OutlinedButton.icon(onPressed:()=>setState(()=>tab=3),icon:const Icon(Icons.receipt_long_outlined),label:Text(_tx('الطلبات','Requests'))),
          OutlinedButton.icon(onPressed:()=>setState(()=>tab=4),icon:const Icon(Icons.notifications_outlined),label:Text(_tx('سجل النشاط','Activity log'))),
        ]),
      ]))),
      const SizedBox(height:16),
      Row(mainAxisAlignment:MainAxisAlignment.spaceBetween,children:[
        Text(_tx('عملاء يحتاجون متابعة','Customers needing follow-up'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
        if(urgentTickets.isNotEmpty)Chip(avatar:const Icon(Icons.priority_high,size:16),label:Text('${urgentTickets.length} ${_tx('عاجل','urgent')}')),
      ]),
      if(followUpStores.isEmpty)Padding(padding:const EdgeInsets.symmetric(vertical:10),child:Text(_tx('لا توجد محادثات دعم مفتوحة مرتبطة بالعملاء حاليًا.','No open support conversations are linked to customers.'),style:const TextStyle(color:Colors.white60))),
      ...followUpStores.map((s)=>Card(child:ListTile(
        onTap:()=>_showStoreDetails(s),
        leading:const Icon(Icons.support_agent,color:Color(0xFFD6AE6D)),
        title:Text(s['store_name']?.toString()??_ui('متجر')),
        subtitle:Text('${s['owner_name']??''} · ${s['open_support_tickets_count']??0} ${_tx('محادثة مفتوحة','open conversations')}\n${s['last_support_subject']??_tx('لا يوجد عنوان','No subject')}',maxLines:2,overflow:TextOverflow.ellipsis),
        trailing:const Icon(Icons.chevron_right),
      ))),
      const SizedBox(height:14),
      Text(_tx('أحدث نشاط','Recent activity'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
      if(notifications.isEmpty)Text(_tx('لا توجد أنشطة مسجلة حاليًا.','No recent activity.'),style:const TextStyle(color:Colors.white60)),
      ...notifications.take(5).map((n)=>ListTile(dense:true,contentPadding:EdgeInsets.zero,leading:Icon(_notificationIcon(n['type']?.toString()??''),color:themePresets[selectedThemeIndex.value].accent),title:Text(n['title']?.toString()??_ui('نشاط جديد')),subtitle:Text('${n['store_name']??''} · ${n['detail']??''}',maxLines:1,overflow:TextOverflow.ellipsis),trailing:Text(n['created_at']?.toString().split(' ').first??'',style:const TextStyle(fontSize:10)))),
      const SizedBox(height:16),
      Text(_tx('حسابات العملاء','Customer accounts'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
      ...stores.take(20).map((s)=>Card(child:ListTile(
        onTap:()=>_showStoreDetails(s),
        leading:const Icon(Icons.storefront_outlined),
        title:Text('${s['store_name']??_ui('متجر')}'),
        subtitle:Text('${s['owner_name']??''} · ${s['owner_email']??''}',maxLines:2,overflow:TextOverflow.ellipsis),
        trailing:Wrap(spacing:4,children:[
          Chip(label:Text('${s['plan']??''}')),
          PopupMenuButton<String>(tooltip:_tx('تغيير الباقة','Change plan'),onSelected:(v)=>_changePlan(s,v),itemBuilder:(c)=>const [PopupMenuItem(value:'free',child:Text('التجربة')),PopupMenuItem(value:'starter',child:Text('Starter')),PopupMenuItem(value:'pro',child:Text('Pro')),PopupMenuItem(value:'business',child:Text('Business'))]),
        ]),
      ))),
    ]));
  }
  Widget _overviewMetric(String title,String value,IconData icon)=>SizedBox(width:MediaQuery.of(context).size.width>720?220:(MediaQuery.of(context).size.width-52)/2,child:Card(child:Padding(padding:const EdgeInsets.all(14),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
    Icon(icon,color:themePresets[selectedThemeIndex.value].accent),const SizedBox(height:8),Text(value,style:const TextStyle(fontSize:25,fontWeight:FontWeight.w900)),Text(title,style:const TextStyle(color:Colors.white60,fontSize:12)),
  ]))));

  Widget _storeDetailRow(String label,dynamic value,{IconData icon=Icons.info_outline,VoidCallback? onTap}) {
    final text=(value==null||value.toString().trim().isEmpty)?_tx('غير مسجل','Not recorded'):value.toString();
    return ListTile(dense:true,onTap:onTap,leading:Icon(icon,color:themePresets[selectedThemeIndex.value].accent),title:Text(label,style:const TextStyle(color:Colors.white60,fontSize:12)),subtitle:Text(text,style:const TextStyle(fontWeight:FontWeight.w600)),trailing:onTap==null?null:const Icon(Icons.chevron_right,color:Colors.white54));
  }
  Future<void> _showCustomerTimeline(Map<String,dynamic> customer,BuildContext sheetContext) async {
    final userId=customer['owner_id']?.toString()??'';
    if(userId.isEmpty)return;
    try{
      final result=await Api.request('/api/admin/customers/${Uri.encodeComponent(userId)}/timeline',cookie:widget.cookie);
      final events=(result['events'] as List?)??[];
      if(!sheetContext.mounted)return;
      await showDialog<void>(context:sheetContext,builder:(d)=>AlertDialog(
        title:Text(_tx('السجل الزمني الموحد للعميل','Unified customer timeline')),
        content:SizedBox(width:560,height:500,child:events.isEmpty
          ?Center(child:Text(_tx('لا يوجد نشاط مسجل بعد.','No activity recorded yet.')))
          :ListView.separated(itemCount:events.length,separatorBuilder:(_,__)=>const Divider(height:12),itemBuilder:(context,index){
            final e=Map<String,dynamic>.from(events[index] as Map);
            final type=e['type']?.toString()??'';
            final icon=switch(type){'order'=>Icons.shopping_bag_outlined,'support'=>Icons.forum_outlined,'invoice'=>Icons.receipt_long_outlined,'feedback'=>Icons.star_outline,'notification'=>Icons.notifications_none,_=>Icons.person_outline};
            return ListTile(dense:true,contentPadding:EdgeInsets.zero,leading:Icon(icon,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),title:Text(e['title']?.toString()??''),subtitle:Text('${e['detail']??''}\n${e['created_at']??''}',maxLines:3,overflow:TextOverflow.ellipsis));
          })),
        actions:[TextButton(onPressed:()=>Navigator.pop(d),child:Text(_tx('إغلاق','Close')))],
      ));
    }catch(e){if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _showStoreDetails(dynamic store) async {
    final s=Map<String,dynamic>.from(store as Map);
    await showModalBottomSheet<void>(
      context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].surface,
      builder:(sheetContext)=>SafeArea(child:FractionallySizedBox(heightFactor:.88,child:Column(children:[
        Padding(padding:const EdgeInsets.fromLTRB(18,18,18,10),child:Row(children:[
          Icon(Icons.manage_accounts_outlined,color:themePresets[selectedThemeIndex.value].accent,size:26),
          const SizedBox(width:10),
          Expanded(child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
            Text(_tx('تفاصيل حساب العميل','Customer account details'),style:const TextStyle(fontSize:19,fontWeight:FontWeight.w900)),
            Text((s['store_name']??_ui('متجر')).toString(),style:const TextStyle(color:Colors.white60)),
          ])),
          IconButton(onPressed:()=>Navigator.pop(sheetContext),icon:const Icon(Icons.close)),
        ])),
        const Divider(height:1),
        Padding(padding:const EdgeInsets.fromLTRB(16,12,16,4),child:SizedBox(width:double.infinity,child:FilledButton.icon(
          onPressed:()=>_openSubscriptionEditor(s,sheetContext),
          icon:const Icon(Icons.edit_calendar),
          label:Text(_tx('تعديل مدة وتاريخ الاشتراك','Edit subscription dates and term')),
        ))),
        Padding(padding:const EdgeInsets.fromLTRB(16,4,16,8),child:SizedBox(width:double.infinity,child:OutlinedButton.icon(
          onPressed:()=>_manageCustomerBan(s,sheetContext),
          icon:Icon(s['is_active']==0||s['ban_reason']!=null?Icons.lock_open:Icons.block),
          label:Text(s['is_active']==0||s['ban_reason']!=null?_tx('فك حظر الحساب','Unban account'):_tx('إيقاف / حظر الحساب','Suspend / ban account')),
        ))),
        Padding(padding:const EdgeInsets.fromLTRB(16,0,16,8),child:SizedBox(width:double.infinity,child:OutlinedButton.icon(
          onPressed:()=>_archiveCustomer(s,sheetContext),
          icon:const Icon(Icons.archive_outlined),
          label:Text(_tx('أرشفة الحساب مع الاحتفاظ بالسجلات','Archive account and retain records')),
        ))),
        Padding(padding:const EdgeInsets.fromLTRB(16,0,16,8),child:SizedBox(width:double.infinity,child:OutlinedButton.icon(
          onPressed:()=>_manageCustomerDevices(s,sheetContext),
          icon:const Icon(Icons.devices_other),
          label:Text(_tx('إدارة الأجهزة وحظر جهاز محدد','Manage devices and block a device')),
        ))),
        Padding(padding:const EdgeInsets.fromLTRB(16,0,16,8),child:SizedBox(width:double.infinity,child:OutlinedButton.icon(
          onPressed:()=>_showCustomerTimeline(s,sheetContext),
          icon:const Icon(Icons.timeline),
          label:Text(_tx('السجل الزمني الموحد للعميل','Unified customer timeline')),
        ))),
        Expanded(child:ListView(padding:const EdgeInsets.symmetric(vertical:8),children:[
          _storeDetailRow(_tx('اسم صاحب الحساب','Account owner'),s['owner_name'],icon:Icons.person_outline),
          _storeDetailRow(_tx('البريد الإلكتروني','Email'),s['owner_email'],icon:Icons.email_outlined),
          _storeDetailRow(_tx('رقم التواصل للمتجر','Store contact phone'),s['phone'],icon:Icons.phone_outlined),
          _storeDetailRow(_tx('اسم المتجر','Store name'),s['store_name'],icon:Icons.storefront_outlined),
          _storeDetailRow(_tx('معرّف المتجر','Store slug'),s['slug'],icon:Icons.link),
          _storeDetailRow(_tx('حالة الحساب','Account status'),_statusLabel(s['status']),icon:Icons.verified_user_outlined),
          _storeDetailRow(_tx('الباقة الحالية','Current plan'),s['plan'],icon:Icons.workspace_premium_outlined),
          _storeDetailRow(_tx('السعر الشهري','Monthly price'),s['monthly_price_egp']==null?null:'${s['monthly_price_egp']} ${_ui('جنيه')}',icon:Icons.payments_outlined),
          _storeDetailRow(_tx('تاريخ إنشاء الحساب','Account created'),s['created_at'],icon:Icons.calendar_today_outlined),
          _storeDetailRow(_tx('بداية الاشتراك · اضغط للتعديل','Subscription start · Tap to edit'),_subscriptionDateLabel(s['subscription_started_at']),icon:Icons.event_available_outlined,onTap:()=>_openSubscriptionEditor(s,sheetContext)),
          _storeDetailRow(_tx('نهاية الاشتراك · اضغط للتعديل','Subscription end · Tap to edit'),_subscriptionDateLabel(s['subscription_ends_at']),icon:Icons.event_busy_outlined,onTap:()=>_openSubscriptionEditor(s,sheetContext)),
          _storeDetailRow(_tx('نوع الاشتراك','Billing cycle'),s['subscription_cycle']=='yearly'?_tx('سنوي','Yearly'):_tx('شهري','Monthly'),icon:Icons.autorenew),
          _storeDetailRow(_tx('المبلغ المحصل','Billed amount'),s['subscription_amount_egp']==null?null:'${s['subscription_amount_egp']} ${_ui('جنيه')}',icon:Icons.payments_outlined),
          _storeDetailRow(_tx('عدد المنتجات','Products'),s['products_count'],icon:Icons.inventory_2_outlined),
          _storeDetailRow(_tx('عدد الطلبات','Orders'),s['orders_count'],icon:Icons.shopping_bag_outlined),
          _storeDetailRow(_tx('عدد محادثات الدعم','Support conversations'),s['support_tickets_count'],icon:Icons.forum_outlined),
          _storeDetailRow(_tx('محادثات تحتاج متابعة','Open support conversations'),s['open_support_tickets_count'],icon:Icons.support_agent),
          _storeDetailRow(_tx('آخر موضوع دعم','Latest support subject'),s['last_support_subject'],icon:Icons.chat_bubble_outline),
          _storeDetailRow(_tx('آخر نشاط دعم','Latest support activity'),s['last_support_at'],icon:Icons.history),
          _storeDetailRow(_tx('آخر طلب متجر','Latest store order'),s['last_order_at'],icon:Icons.shopping_bag_outlined),
        ])),
        Padding(padding:const EdgeInsets.all(14),child:SizedBox(width:double.infinity,child:FilledButton.icon(onPressed:()=>Navigator.pop(sheetContext),icon:const Icon(Icons.check),label:Text(_tx('تم','Done'))))),
      ]))),
    );
  }
  Future<void> _manageCustomerBan(Map<String,dynamic> customer,BuildContext sheetContext) async {
    final userId=customer['owner_id']?.toString()??'';
    if(userId.isEmpty)return;
    final reason=TextEditingController();
    final days=TextEditingController(text:'7');
    var permanent=false,saving=false;
    final isBanned=customer['is_active']==0||customer['is_active']==false||customer['ban_reason']!=null;
    if(isBanned){
      final confirm=await showDialog<bool>(context:sheetContext,builder:(d)=>AlertDialog(
        title:Text(_tx('فك حظر الحساب؟','Unban this account?')),
        content:Text(_tx('سيتمكن العميل من تسجيل الدخول مرة أخرى.','The customer will be able to sign in again.')),
        actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('فك الحظر','Unban')))],
      ));
      if(confirm!=true)return;
      try{
        await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}',method:'PATCH',body:{'action':'unban'},cookie:widget.cookie);
        await load();
        if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(_tx('تم فك حظر الحساب','Account unbanned'))));
      }catch(e){if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
      return;
    }
    await showDialog<void>(context:sheetContext,builder:(d)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('إيقاف حساب العميل','Suspend customer account')),
      content:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        TextField(controller:reason,minLines:2,maxLines:4,decoration:InputDecoration(labelText:_tx('سبب الإيقاف','Reason for suspension'))),
        const SizedBox(height:12),
        TextField(controller:days,enabled:!permanent,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_tx('مدة الإيقاف بالأيام','Duration in days'))),
        CheckboxListTile(contentPadding:EdgeInsets.zero,value:permanent,title:Text(_tx('إيقاف دائم','Permanent suspension')),onChanged:(v)=>setDialog(()=>permanent=v??false)),
      ])),
      actions:[
        TextButton(onPressed:saving?null:()=>Navigator.pop(d),child:Text(_tx('إلغاء','Cancel'))),
        FilledButton(onPressed:saving?null:()async{
          final duration=int.tryParse(days.text.trim());
          if(reason.text.trim().length<3||(!permanent&&(duration==null||duration<1||duration>3650))){ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(_tx('اكتب السبب ومدة صحيحة من 1 إلى 3650 يومًا.','Enter a reason and a duration from 1 to 3650 days.'))));return;}
          setDialog(()=>saving=true);
          try{
            await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}',method:'PATCH',body:{'action':'ban','reason':reason.text.trim(),'duration_days':permanent?null:duration},cookie:widget.cookie);
            if(d.mounted)Navigator.pop(d);
            await load();
            if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(_tx('تم إيقاف حساب العميل','Customer account suspended'))));
          }catch(e){if(d.mounted)setDialog(()=>saving=false);if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },child:Text(saving?_tx('جاري الحفظ...','Saving...'):_tx('تأكيد الإيقاف','Confirm suspension'))),
      ],
    )));
    reason.dispose();days.dispose();
  }
  Future<void> _manageCustomerDevices(Map<String,dynamic> customer,BuildContext sheetContext) async {
    final userId=customer['owner_id']?.toString()??'';
    if(userId.isEmpty)return;
    List<dynamic> devices=[];
    try{final result=await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',cookie:widget.cookie);devices=(result['devices'] as List?)??[];}
    catch(e){if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));return;}
    if(!sheetContext.mounted)return;
    await showDialog<void>(context:sheetContext,builder:(dialog)=>StatefulBuilder(builder:(dialog,setDialog)=>AlertDialog(
      title:Text(_tx('أجهزة العميل المسجلة','Customer registered devices')),
      content:SizedBox(width:520,height:360,child:devices.isEmpty?Center(child:Text(_tx('لم يتم تسجيل أجهزة بعد. ستظهر الأجهزة بعد تسجيل دخول العميل من إصدار الموقع المحدّث.','No devices registered yet. Devices appear after sign-in from the updated website.'))):ListView(children:devices.map((device){
        final blocked=device['ban_reason']!=null;
        final hash=device['device_hash']?.toString()??'';
        return ListTile(
          contentPadding:EdgeInsets.zero,
          leading:Icon(blocked?Icons.phonelink_erase:Icons.devices_other,color:blocked?Colors.redAccent:themePresets[selectedThemeIndex.value].accent),
          title:Text(device['device_label']?.toString()??_tx('جهاز متصفح','Browser device'),maxLines:1,overflow:TextOverflow.ellipsis),
          subtitle:Text('${_tx('آخر ظهور','Last seen')}: ${device['last_seen_at']??'—'}${blocked?' · '+_tx('محظور','Blocked'):''}',maxLines:2,overflow:TextOverflow.ellipsis),
          trailing:TextButton(onPressed:()async{
            if(blocked){
              try{await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',method:'PATCH',body:{'action':'unban','device_hash':hash},cookie:widget.cookie);final r=await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',cookie:widget.cookie);setDialog(()=>devices=(r['devices'] as List?)??[]);}
              catch(e){if(dialog.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString())));}
            }else{
              final reason=TextEditingController(text:_tx('حظر الجهاز بقرار من الإدارة','Device blocked by platform administration'));
              final days=TextEditingController(text:'30');
              var permanent=false;
              final choice=await showDialog<bool>(context:dialog,builder:(d)=>StatefulBuilder(builder:(d,setD)=>AlertDialog(
                title:Text(_tx('حظر الجهاز','Block device')),
                content:Column(mainAxisSize:MainAxisSize.min,children:[
                  TextField(controller:reason,decoration:InputDecoration(labelText:_tx('السبب','Reason'))),
                  TextField(controller:days,enabled:!permanent,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_tx('المدة بالأيام','Duration in days'))),
                  CheckboxListTile(contentPadding:EdgeInsets.zero,value:permanent,title:Text(_tx('دائم','Permanent')),onChanged:(v)=>setD(()=>permanent=v??false)),
                ]),
                actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('حظر','Block')))],
              )));
              if(choice==true){
                final count=int.tryParse(days.text.trim());
                if(reason.text.trim().length>=3&&(permanent||(count!=null&&count>0&&count<=3650))){
                  try{await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',method:'PATCH',body:{'action':'ban','device_hash':hash,'reason':reason.text.trim(),'duration_days':permanent?null:count},cookie:widget.cookie);final r=await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}/devices',cookie:widget.cookie);setDialog(()=>devices=(r['devices'] as List?)??[]);}
                  catch(e){if(dialog.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString())));}
                }
              }
              reason.dispose();days.dispose();
            }
          },child:Text(blocked?_tx('فك الحظر','Unblock'):_tx('حظر','Block'))),
        );
      }).toList())),
      actions:[TextButton(onPressed:()=>Navigator.pop(dialog),child:Text(_tx('إغلاق','Close')))],
    )));
  }
  Future<void> _restoreSupportTrash(dynamic item,{required bool message}) async {
    final ticketId=item['ticket_id']?.toString()??'';
    if(ticketId.isEmpty)return;
    try{
      await Api.request('/api/admin/support/${Uri.encodeComponent(ticketId)}',method:'PATCH',body:{
        'action':message?'restore_message':'restore_conversation',
        if(message)'message_id':item['message_id']?.toString()??'',
      },cookie:widget.cookie);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تمت الاستعادة من سلة المحذوفات','Restored from recycle bin'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _trashSupportConversation(dynamic ticket) async {
    final confirm=await showDialog<bool>(context:context,builder:(d)=>AlertDialog(
      title:Text(_tx('نقل المحادثة لسلة المحذوفات؟','Move conversation to recycle bin?')),
      content:Text(_tx('ستختفي من صندوق المحادثات النشطة، ويمكن استعادتها من سلة المحذوفات.','It will leave the active inbox and can be restored from the recycle bin.')),
      actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('نقل للسلة','Move to trash')))],
    ));
    if(confirm!=true)return;
    try{
      await Api.request('/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}',method:'PATCH',body:{'action':'delete_conversation','reason':'Moved to recycle bin by administrator'},cookie:widget.cookie);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم نقل المحادثة إلى سلة المحذوفات','Conversation moved to recycle bin'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _toggleSupportConversationBlock(dynamic ticket,bool currentlyBlocked) async {
    final reason=TextEditingController(text:_tx('إيقاف المحادثة بقرار من الإدارة','Conversation paused by platform administration'));
    if(!currentlyBlocked){
      final accepted=await showDialog<bool>(context:context,builder:(d)=>AlertDialog(
        title:Text(_tx('إيقاف هذه المحادثة فقط؟','Block this conversation only?')),
        content:TextField(controller:reason,minLines:2,maxLines:3,decoration:InputDecoration(labelText:_tx('سبب الإيقاف','Block reason'))),
        actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('إيقاف المحادثة','Block conversation')))],
      ));
      if(accepted!=true){reason.dispose();return;}
    }else{
      final accepted=await showDialog<bool>(context:context,builder:(d)=>AlertDialog(
        title:Text(_tx('إعادة فتح المحادثة؟','Unblock conversation?')),
        content:Text(_tx('سيتمكن العميل من إرسال رسائل جديدة في هذه المحادثة.','The customer will be able to send messages in this conversation again.')),
        actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('إعادة الفتح','Unblock')))],
      ));
      if(accepted!=true){reason.dispose();return;}
    }
    try{
      await Api.request('/api/admin/support/${Uri.encodeComponent(ticket['id'].toString())}',method:'PATCH',body:{'action':currentlyBlocked?'unblock':'block','reason':reason.text.trim()},cookie:widget.cookie);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx(currentlyBlocked?'تمت إعادة فتح المحادثة':'تم إيقاف المحادثة فقط','Conversation setting updated'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
    reason.dispose();
  }
  Future<void> _archiveCustomer(Map<String,dynamic> customer,BuildContext sheetContext) async {
    final userId=customer['owner_id']?.toString()??'';
    if(userId.isEmpty)return;
    final confirm=await showDialog<bool>(context:sheetContext,builder:(d)=>AlertDialog(
      title:Text(_tx('أرشفة حساب العميل؟','Archive customer account?')),
      content:Text(_tx('سيختفي الحساب من قائمة العملاء ولن يستطيع تسجيل الدخول. ستظل المحادثات والطلبات والفواتير محفوظة في الأرشيف الإداري.','The account will leave the customer list and sign-in will be disabled. Conversations, orders, and invoices remain preserved in the admin archive.')),
      actions:[TextButton(onPressed:()=>Navigator.pop(d,false),child:Text(_tx('إلغاء','Cancel'))),FilledButton(onPressed:()=>Navigator.pop(d,true),child:Text(_tx('أرشفة الحساب','Archive account')))],
    ));
    if(confirm!=true)return;
    try{
      await Api.request('/api/admin/users/${Uri.encodeComponent(userId)}',method:'PATCH',body:{'action':'archive'},cookie:widget.cookie);
      if(sheetContext.mounted)Navigator.pop(sheetContext);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تمت أرشفة الحساب والاحتفاظ بسجلاته','Account archived with records preserved'))));
    }catch(e){if(sheetContext.mounted)ScaffoldMessenger.of(sheetContext).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _openArchivedAccount(dynamic item) async {
    try{
      final result=await Api.request('/api/admin/archived-accounts/${Uri.encodeComponent(item['id'].toString())}',cookie:widget.cookie);
      final archive=Map<String,dynamic>.from(result['archive']??{}),snapshot=Map<String,dynamic>.from(archive['snapshot']??{});
      final products=(snapshot['products'] as List?)??[],orders=(snapshot['orders'] as List?)??[],tickets=(snapshot['support_tickets'] as List?)??[],invoices=(snapshot['subscription_invoices'] as List?)??[],messages=(snapshot['support_messages'] as List?)??[];
      if(!mounted)return;
      await showDialog<void>(context:context,builder:(d)=>AlertDialog(
        title:Text(_tx('سجل الحساب المؤرشف','Archived account record')),
        content:SizedBox(width:520,height:420,child:ListView(children:[
          Text('${archive['owner_name']??''} · ${archive['owner_email']??''}',style:const TextStyle(fontWeight:FontWeight.w900)),
          Text('${_tx('تاريخ الأرشفة','Archived')}: ${archive['deleted_at']??'—'}',style:const TextStyle(color:Colors.white60,fontSize:11)),
          const Divider(),
          Wrap(spacing:8,runSpacing:8,children:[
            _overviewMetric(_tx('المنتجات','Products'),products.length.toString(),Icons.inventory_2_outlined),
            _overviewMetric(_tx('الطلبات','Orders'),orders.length.toString(),Icons.shopping_bag_outlined),
            _overviewMetric(_tx('المحادثات','Conversations'),tickets.length.toString(),Icons.forum_outlined),
            _overviewMetric(_tx('الفواتير','Invoices'),invoices.length.toString(),Icons.receipt_long_outlined),
          ]),
          const SizedBox(height:10),
          Text(_tx('الفواتير المحفوظة','Preserved invoices'),style:const TextStyle(fontWeight:FontWeight.w800)),
          ...invoices.take(30).map((x)=>ListTile(dense:true,title:Text(x['description']?.toString()??''),subtitle:Text('${x['created_at']??''} · ${x['status']??''}'),trailing:Text('${x['amount_egp']??0} ${_ui('جنيه')}'))),
          Text(_tx('محادثات الدعم المحفوظة','Preserved support conversations'),style:const TextStyle(fontWeight:FontWeight.w800)),
          ...tickets.take(30).map((x)=>ListTile(dense:true,title:Text(x['subject']?.toString()??''),subtitle:Text('${x['created_at']??''} · ${x['status']??''}'))),
          Text('${_tx('عدد الرسائل المحفوظة','Preserved messages')}: ${messages.length}',style:const TextStyle(color:Colors.white60,fontSize:12)),
        ])),
        actions:[TextButton(onPressed:()=>Navigator.pop(d),child:Text(_tx('إغلاق','Close')))],
      ));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  Future<void> _reviewBanAppeal(dynamic appeal,String status) async {
    final id=appeal['id']?.toString()??'';
    if(id.isEmpty)return;
    try{
      await Api.request('/api/admin/ban-appeals/${Uri.encodeComponent(id)}',method:'PATCH',body:{'status':status},cookie:widget.cookie);
      await load();
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx(status=='approved'?'تم قبول الاعتراض وفك الحظر':'تم رفض الاعتراض','Appeal reviewed'))));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
  }
  String _subscriptionDateLabel(dynamic value){
    final ms=int.tryParse(value?.toString()??'');
    if(ms==null||ms<=0)return _tx('غير مسجل','Not recorded');
    final d=DateTime.fromMillisecondsSinceEpoch(ms);
    return '${d.day.toString().padLeft(2,'0')}/${d.month.toString().padLeft(2,'0')}/${d.year}';
  }
  Future<void> _openSubscriptionEditor(Map<String,dynamic> store,BuildContext sheetContext) async {
    try {
      final saved=await Navigator.of(sheetContext).push<bool>(MaterialPageRoute(builder:(_)=>SubscriptionEditorPage(store:store,cookie:widget.cookie,english:english)));
      if(saved==true&&mounted){
        if(sheetContext.mounted)Navigator.of(sheetContext).pop();
        await load();
        final refreshed=stores.firstWhere((x)=>x['store_id']==store['store_id'],orElse:()=>store);
        if(mounted)_showStoreDetails(refreshed);
      }
    } catch(e) {
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تعذر فتح إدارة الاشتراك')+': '+e.toString().replaceFirst('Exception: ',''))));
    }
  }
  Future<void> _changePlan(dynamic store,String plan) async {
    if(store['plan']==plan)return;
    try {
      await Api.request('/api/admin/${Uri.encodeComponent(store['store_id'].toString())}',method:'PATCH',body:{'plan':plan},cookie:widget.cookie);
      if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم تغيير الباقة وتحديث السعر والثيم'))));
      await load();
    } catch(e) { if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ','')))); }
  }
  Widget _requests()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('الطلبات والمدفوعات','Requests & payments'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:16),
    Text(_tx('طلبات تغيير الباقة','Plan change requests'),style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(planRequests.isEmpty)Text(_tx('لا توجد طلبات تغيير باقة','No plan change requests')),
    ...planRequests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:const Icon(Icons.workspace_premium_outlined,color:Color(0xFFD6AE6D)),title:Text('${r['display_requested_plan']??r['requested_plan']??_ui('باقة')} · ${r['store_name']??''}'),subtitle:Text('${r['owner_email']??''} · ${_ui(r['billing_cycle']=='yearly'?'سنوي · 12 شهرًا':'شهري · شهر واحد')} · ${_ui('حالة الطلب:')} ${_statusLabel(r['status'])} · ${_ui('الدفع:')} ${_ui(r['payment_status']??'غير مطلوب/غير مسجل')}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewPlan(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_ui('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_ui('رفض')))]):Text(_statusLabel(r['status']))))),
    const SizedBox(height:18),Text(_tx('طلبات التجديد','Renewal requests'),style:TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(renewals.isEmpty)Text(_tx('لا توجد طلبات تجديد','No renewal requests')),
    ...renewals.take(50).map((r)=>Card(child:ListTile(leading:const Icon(Icons.autorenew,color:Color(0xFFD6AE6D)),title:Text('${r['store_name']??_ui('متجر')} · ${r['amount_egp']??0} ${_ui('جنيه')}'),subtitle:Text('${r['owner_email']??''} · ${_ui(r['billing_cycle']=='yearly'?'سنوي · 12 شهرًا':'شهري · شهر واحد')} · ${_statusLabel(r['status'])}'),trailing:r['status']=='pending'?PopupMenuButton<String>(onSelected:(v)=>_reviewRenewal(r['id'].toString(),v),itemBuilder:(c)=>[PopupMenuItem(value:'approved',child:Text(_ui('موافقة'))),PopupMenuItem(value:'rejected',child:Text(_ui('رفض')))]):Text(_statusLabel(r['status']))))),
    const SizedBox(height:18),Text(_tx('مراجعة عمليات الدفع','Payment review'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
    if(requests.isEmpty)Text(_tx('لا توجد عمليات دفع','No payment transactions')),
    ...requests.take(50).map((r)=>Card(child:ListTile(isThreeLine:true,leading:Icon(r['payment_status']=='completed'?Icons.verified:Icons.hourglass_top,color:r['payment_status']=='completed'?Colors.greenAccent:Colors.orangeAccent),title:Text('${r['requested_plan']??_ui('طلب')} · ${r['amount_egp']??0} ${_ui('جنيه')}'),subtitle:Text('${r['store_name']??''} · ${r['owner_email']??''}\n${_ui(r['billing_cycle']=='yearly'?'سنوي · 12 شهرًا':'شهري · شهر واحد')} · ${_ui(r['payment_status']=='completed'?'تم التحقق من الدفع':'بانتظار التحقق من الدفع')} · ${_ui('حالة الطلب:')} ${_statusLabel(r['request_status']??'لم يُنشأ بعد')}'),trailing:r['request_status']=='pending'&&r['payment_status']=='completed'?Wrap(spacing:4,children:[IconButton(tooltip:_tx('موافقة على الباقة','Approve plan'),onPressed:()=>_reviewPlan(r['id'].toString(),'approved'),icon:const Icon(Icons.check_circle,color:Colors.greenAccent)),IconButton(tooltip:_tx('رفض الطلب','Reject request'),onPressed:()=>_reviewPlan(r['id'].toString(),'rejected'),icon:const Icon(Icons.cancel_outlined,color:Colors.redAccent))]):Text(_statusLabel(r['payment_status'])))))
  ]));
  Future<void> _reviewPlan(String id,String decision) async {try{await Api.request('/api/admin/plan-requests/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui(decision=='approved'?'تمت الموافقة على تغيير الباقة':'تم رفض طلب تغيير الباقة'))));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Future<void> _reviewRenewal(String id,String decision) async {try{await Api.request('/api/admin/renewals/${Uri.encodeComponent(id)}',method:'PATCH',body:{'decision':decision},cookie:widget.cookie);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui(decision=='approved'?'تم اعتماد التجديد':'تم رفض التجديد'))));await load();}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}}
  Widget _notifications()=>RefreshIndicator(onRefresh:load,child:ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('الإشعارات والنشاط','Notifications and activity'),style:TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:12),
    if(notifications.isEmpty)Text(_tx('لا توجد أنشطة مسجلة حاليًا','No activity recorded yet.')),
    ...notifications.map((n)=>Card(child:ListTile(leading:Icon(_notificationIcon(n['type']?.toString()??''),color:const Color(0xFFD6AE6D)),title:Text(n['title']?.toString()??_ui('نشاط جديد')),subtitle:Text('${n['store_name']??''} · ${n['detail']??''}'),trailing:Text(n['created_at']?.toString().split(' ').first??''))))
  ]));
  IconData _notificationIcon(String type)=>switch(type){'payment'=>Icons.payments_outlined,'renewal'=>Icons.autorenew,'plan'=>Icons.workspace_premium_outlined,'order'=>Icons.shopping_bag_outlined,'support'=>Icons.support_agent,'login'=>Icons.login,_=>Icons.notifications_outlined};
  Future<void> _showPlatformControls() async {
    Map<String,dynamic> planData,settingsData;
    try{
      planData=await Api.request('/api/admin/plans',cookie:widget.cookie);
      settingsData=await Api.request('/api/admin/settings',cookie:widget.cookie);
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));return;}
    final plans=(planData['plans'] as List? ?? []).map((x)=>Map<String,dynamic>.from(x as Map)).toList();
    final discounts=Map<String,dynamic>.from(planData['discounts']??{'discount_monthly_percent':0,'discount_yearly_percent':30});
    final discountControllers={'discount_monthly_percent':TextEditingController(text:discounts['discount_monthly_percent'].toString()),'discount_yearly_percent':TextEditingController(text:discounts['discount_yearly_percent'].toString())};
    final settings=Map<String,dynamic>.from(settingsData['settings']??{});
    final editors=<String,Map<String,TextEditingController>>{};
    final levels=<String,Map<String,String>>{};
    final active=<String,bool>{};
    for(final p in plans){
      final code=p['code'].toString();
      editors[code]={
        'name':TextEditingController(text:p['name']?.toString()??''),
        'price':TextEditingController(text:p['monthly_price']?.toString()??'0'),
        'description':TextEditingController(text:p['description']?.toString()??''),
        'products':TextEditingController(text:p['products_limit']?.toString()??'10'),
        'orders':TextEditingController(text:p['monthly_orders_limit']?.toString()??'30'),
        'themes':TextEditingController(text:p['theme_count']?.toString()??'3'),
        'sort':TextEditingController(text:p['sort_order']?.toString()??'0'),
      };
      levels[code]={'inventory':p['inventory_level']?.toString()??'basic','analytics':p['analytics_level']?.toString()??'basic','customization':p['customization_level']?.toString()??'limited','support':p['priority_support']?.toString()??'0'};
      active[code]=p['is_active']==1||p['is_active']==true;
    }
    final paymentControllers={
      'wallet':TextEditingController(text:settings['payment_wallet_number']?.toString()??''),
      'instapay':TextEditingController(text:settings['payment_instapay_username']?.toString()??''),
      'telda':TextEditingController(text:settings['payment_telda_username']?.toString()??''),
      'whatsapp':TextEditingController(text:settings['support_whatsapp_number']?.toString()??''),
    };
    var walletEnabled=settings['payment_wallet_enabled']!='0';
    var instaEnabled=settings['payment_instapay_enabled']!='0';
    var teldaEnabled=settings['payment_telda_enabled']!='0';
    var callMode=(settings['video_calls_enabled']=='1'||settings['video_calls_enabled']==1||settings['video_calls_enabled']==true)?'audio_video':(settings['voice_calls_enabled']=='1'||settings['voice_calls_enabled']==1||settings['voice_calls_enabled']==true)?'audio':'off';
    var saving=false;
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
        return SafeArea(child:Padding(
      padding:EdgeInsets.only(left:16,right:16,top:18,bottom:MediaQuery.viewInsetsOf(ctx).bottom+12),
      child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.9,child:Column(children:[
        Row(children:[const Icon(Icons.tune,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_ui('مركز التحكم في الباقات والدفع'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        Expanded(child:ListView(children:[
          Text(_ui('نسب الخصم'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold)),
          Text(_ui('كل نسبة مستقلة. اكتب 0% لإلغاء الخصم تمامًا.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
          Row(children:[
            Expanded(child:TextField(keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('خصم الشهري %')),controller:discountControllers['discount_monthly_percent'],onChanged:(v)=>discounts['discount_monthly_percent']=int.tryParse(v)??0)),
            const SizedBox(width:10),
            Expanded(child:TextField(keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('خصم السنوي %')),controller:discountControllers['discount_yearly_percent'],onChanged:(v)=>discounts['discount_yearly_percent']=int.tryParse(v)??0)),
          ]),
          const SizedBox(height:16),Text(_ui('إعداد كل باقة'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
          ...plans.map((p){final code=p['code'].toString(),e=editors[code]!,l=levels[code]!;return Card(child:Padding(padding:const EdgeInsets.all(12),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
            Row(children:[Expanded(child:Text(_ui(code.toUpperCase()),style:const TextStyle(fontWeight:FontWeight.w900,color:Color(0xFFD6AE6D)))),Switch(value:active[code]??true,onChanged:code=='free'?null:(v)=>setSheet(()=>active[code]=v)),Text(_ui('متاحة'))]),
            TextField(controller:e['name'],decoration:InputDecoration(labelText:_ui('اسم الباقة'))),
            TextField(controller:e['price'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('السعر الأساسي الشهري بالجنيه')),enabled:code!='free'),
            TextField(controller:e['description'],maxLines:2,decoration:InputDecoration(labelText:_ui('وصف الباقة'))),
            TextField(controller:e['sort'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('ترتيب الظهور'))),
            Row(children:[Expanded(child:TextField(controller:e['products'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('حد المنتجات · -1 غير محدود')))),const SizedBox(width:8),Expanded(child:TextField(controller:e['orders'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('حد الطلبات · -1 غير محدود'))))]),
            Row(children:[Expanded(child:TextField(controller:e['themes'],keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('عدد الثيمات')))),const SizedBox(width:8),Expanded(child:DropdownButtonFormField<String>(initialValue:l['inventory'],decoration:InputDecoration(labelText:_ui('المخزون')),items:[DropdownMenuItem(value:'basic',child:Text(_ui('أساسي'))),DropdownMenuItem(value:'advanced',child:Text(_ui('متقدم')))],onChanged:(v)=>setSheet(()=>l['inventory']=v??'basic')))]),
            Row(children:[Expanded(child:DropdownButtonFormField<String>(initialValue:l['analytics'],decoration:InputDecoration(labelText:_ui('التحليلات')),items:[DropdownMenuItem(value:'basic',child:Text(_ui('أساسي'))),DropdownMenuItem(value:'advanced',child:Text(_ui('متقدم')))],onChanged:(v)=>setSheet(()=>l['analytics']=v??'basic'))),const SizedBox(width:8),Expanded(child:DropdownButtonFormField<String>(initialValue:l['customization'],decoration:InputDecoration(labelText:_ui('التخصيص')),items:[DropdownMenuItem(value:'limited',child:Text(_ui('محدود'))),DropdownMenuItem(value:'enhanced',child:Text(_ui('محسن'))),DropdownMenuItem(value:'full',child:Text(_ui('كامل')))],onChanged:(v)=>setSheet(()=>l['customization']=v??'limited')))]),
            DropdownButtonFormField<String>(initialValue:l['support'],decoration:InputDecoration(labelText:_ui('مستوى الدعم')),items:[DropdownMenuItem(value:'0',child:Text(_ui('عادي'))),DropdownMenuItem(value:'1',child:Text(_ui('أولوية'))),DropdownMenuItem(value:'2',child:Text(_ui('أولوية قصوى')))],onChanged:(v)=>setSheet(()=>l['support']=v??'0')),
          ])));}),
          const SizedBox(height:18),Text(_ui('إتاحة المكالمات للعملاء'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
          Text(_ui('تحكم مركزي في ظهور خيارات الاتصال داخل واجهة العملاء.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
          const SizedBox(height:8),
          DropdownButtonFormField<String>(initialValue:callMode,decoration:InputDecoration(labelText:_ui('وضع المكالمات')),items:[
            DropdownMenuItem(value:'off',child:Text(_ui('إيقاف كل المكالمات وإخفاء الخيار'))),
            DropdownMenuItem(value:'audio',child:Text(_ui('مكالمات صوتية فقط'))),
            DropdownMenuItem(value:'audio_video',child:Text(_ui('مكالمات صوت وفيديو'))),
          ],onChanged:(v)=>setSheet(()=>callMode=v??'off')),
          const SizedBox(height:18),Text(_ui('وسائل الدفع لتجديد الاشتراكات'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.bold)),
          TextField(controller:paymentControllers['wallet'],decoration:InputDecoration(labelText:_ui('رقم المحفظة'))),
          SwitchListTile(contentPadding:EdgeInsets.zero,value:walletEnabled,title:Text(_ui('تفعيل المحفظة')),onChanged:(v)=>setSheet(()=>walletEnabled=v)),
          TextField(controller:paymentControllers['instapay'],decoration:InputDecoration(labelText:_ui('عنوان InstaPay'))),
          SwitchListTile(contentPadding:EdgeInsets.zero,value:instaEnabled,title:Text(_ui('تفعيل InstaPay')),onChanged:(v)=>setSheet(()=>instaEnabled=v)),
          TextField(controller:paymentControllers['telda'],decoration:InputDecoration(labelText:_ui('اسم مستخدم Telda'))),
          SwitchListTile(contentPadding:EdgeInsets.zero,value:teldaEnabled,title:Text(_ui('تفعيل Telda')),onChanged:(v)=>setSheet(()=>teldaEnabled=v)),
          TextField(controller:paymentControllers['whatsapp'],decoration:InputDecoration(labelText:_ui('رقم واتساب الدعم (اختياري)'))),
        ])),
        SizedBox(width:double.infinity,child:FilledButton.icon(onPressed:saving?null:()async{
          setSheet(()=>saving=true);
          try{
            final payload=plans.map((p){final code=p['code'].toString(),e=editors[code]!,l=levels[code]!;return {'code':code,'name':e['name']!.text.trim(),'monthly_price':code=='free'?0:(int.tryParse(e['price']!.text)??-1),'description':e['description']!.text.trim(),'is_active':active[code]??true,'products_limit':int.tryParse(e['products']!.text)??0,'monthly_orders_limit':int.tryParse(e['orders']!.text)??0,'theme_count':int.tryParse(e['themes']!.text)??0,'sort_order':int.tryParse(e['sort']!.text)??0,'inventory_level':l['inventory'],'analytics_level':l['analytics'],'customization_level':l['customization'],'priority_support':int.tryParse(l['support']??'0')??0};}).toList();
            await Api.request('/api/admin/plans',method:'PATCH',body:{'plans':payload,'discounts':discounts},cookie:widget.cookie);
            await Api.request('/api/admin/settings',method:'PATCH',body:{'payment_wallet_number':paymentControllers['wallet']!.text.trim(),'payment_instapay_username':paymentControllers['instapay']!.text.trim(),'payment_telda_username':paymentControllers['telda']!.text.trim(),'support_whatsapp_number':paymentControllers['whatsapp']!.text.trim(),'payment_wallet_enabled':walletEnabled,'payment_instapay_enabled':instaEnabled,'payment_telda_enabled':teldaEnabled,'call_mode':callMode,'voice_calls_enabled':callMode!='off','video_calls_enabled':callMode=='audio_video'},cookie:widget.cookie);
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم حفظ إعدادات الباقات والخصومات ووسائل الدفع'))));
            if(ctx.mounted)Navigator.pop(ctx);
          }catch(e){setSheet(()=>saving=false);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
        },icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.save),label:Text(_ui('حفظ كل الإعدادات')))),
      ]))),
      );}));
    for(final group in editors.values){for(final controller in group.values){controller.dispose();}}
    for(final controller in paymentControllers.values){controller.dispose();}
    for(final controller in discountControllers.values){controller.dispose();}
  }
  void _previewSound(String key) {
    switch (key) {
      case 'sound_menu_click':
        _playMenuClick();
        break;
      case 'sound_success':
        _playFeedback(true);
        break;
      case 'sound_error':
        _playFeedback(false);
        break;
      case 'sound_notification':
        _playNotification();
        break;
    }
  }

  Future<void> _restoreDefaultSoundLevels() async {
    const defaults = <String, String>{
      'sound_menu_click': '.18',
      'sound_success': '.62',
      'sound_error': '.82',
      'sound_notification': '.24',
    };
    try {
      await Future.wait(defaults.entries.map((entry) => storage.write(key: entry.key, value: entry.value)));
      _menuClickVolume = .18;
      _successFeedbackVolume = .62;
      _errorFeedbackVolume = .82;
      _notificationVolume = .24;
      if (mounted) setState(() {});
    } catch (error, stackTrace) {
      debugPrint('KHOFASH audio settings reset failed: $error');
      debugPrintStack(stackTrace: stackTrace);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(_ui('تعذر استعادة مستويات الصوت'))),
        );
      }
    }
  }

  Widget _soundSlider(String label,double value,String key)=>Padding(
    padding:const EdgeInsets.only(top:10),
    child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[
        Expanded(child:Text(label)),
        Text('${(value*100).round()}%'),
        IconButton(
          tooltip:_ui('تجربة الصوت'),
          onPressed:()=>_previewSound(key),
          icon:const Icon(Icons.play_arrow_rounded),
        ),
      ]),
      Slider(value:value.clamp(0.0,1.0).toDouble(),min:0,max:1,onChanged:(v)=>_saveSoundLevel(key,v)),
    ]),
  );
  Future<void> _saveSoundLevel(String key,double value) async {
    final v=value.clamp(0.0,1.0).toDouble();
    if(key=='sound_menu_click')_menuClickVolume=v;
    if(key=='sound_success')_successFeedbackVolume=v;
    if(key=='sound_error')_errorFeedbackVolume=v;
    if(key=='sound_notification')_notificationVolume=v;
    await storage.write(key:key,value:v.toStringAsFixed(2));
    if(mounted)setState((){});
  }
  Future<void> _showSystemHealth() async {
    var loading=true,started=false;
    final checks=<Map<String,dynamic>>[];
    Future<void> refresh(StateSetter setSheet) async {
      loading=true;
      checks.clear();
      setSheet((){});
      const probes=<({String label,String path})>[
        (label:'تسجيل الإدارة',path:'/api/admin/auth/me'),
        (label:'إعدادات المنصة',path:'/api/admin/settings'),
        (label:'بيانات العملاء',path:'/api/admin/stores'),
        (label:'البيانات المالية',path:'/api/admin/finance'),
        (label:'الإشعارات',path:'/api/admin/notifications'),
      ];
      final results=await Future.wait(probes.map((probe) async {
        final watch=Stopwatch()..start();
        try {
          await Api.request(probe.path,cookie:widget.cookie).timeout(const Duration(seconds:12));
          watch.stop();
          return <String,dynamic>{'label':probe.label,'ok':true,'ms':watch.elapsedMilliseconds,'error':''};
        } catch(e) {
          watch.stop();
          return <String,dynamic>{'label':probe.label,'ok':false,'ms':watch.elapsedMilliseconds,'error':e.toString().replaceFirst('Exception: ','')};
        }
      }));
      checks.addAll(results);
      loading=false;
      if(mounted)setSheet((){});
    }
    await showModalBottomSheet<void>(
      context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,
      builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
        if(!started){started=true;Future.microtask(()=>refresh(setSheet));}
        final healthy=checks.where((x)=>x['ok']==true).length;
        return SafeArea(child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.78,child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
          Row(children:[
            Icon(Icons.monitor_heart_outlined,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),
            const SizedBox(width:9),
            Expanded(child:Text(_tx('صحة النظام','System health'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),
            IconButton(onPressed:loading?null:()=>refresh(setSheet),icon:const Icon(Icons.refresh)),
            IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close)),
          ]),
          Text(loading?_tx('جاري فحص خدمات المنصة...','Checking platform services...'):'$healthy / ${checks.length} ${_tx('خدمات تعمل','services operational')}',style:TextStyle(color:!loading&&healthy==checks.length?Colors.lightGreenAccent:Colors.white70,fontWeight:FontWeight.w700)),
          const SizedBox(height:12),
          if(loading)const LinearProgressIndicator(minHeight:3),
          Expanded(child:loading?const Center(child:CircularProgressIndicator()):ListView.separated(
            itemCount:checks.length,separatorBuilder:(_,__)=>const Divider(height:1),
            itemBuilder:(context,index){
              final item=checks[index],ok=item['ok']==true;
              return ListTile(
                contentPadding:EdgeInsets.zero,
                leading:Icon(ok?Icons.check_circle_rounded:Icons.error_outline_rounded,color:ok?Colors.lightGreenAccent:Colors.redAccent),
                title:Text(item['label'].toString(),style:const TextStyle(fontWeight:FontWeight.w800)),
                subtitle:Text(ok?'${item['ms']} ms':item['error'].toString(),maxLines:2,overflow:TextOverflow.ellipsis,style:TextStyle(fontSize:11,color:ok?Colors.white54:Colors.orangeAccent)),
                trailing:Text(ok?_tx('يعمل','Online'):_tx('تعطل','Issue'),style:TextStyle(fontSize:11,fontWeight:FontWeight.w800,color:ok?Colors.lightGreenAccent:Colors.redAccent)),
              );
            },
          )),
          Text(_tx('الفحص يقيس استجابة واجهات API الأساسية باستخدام جلسة الإدارة الحالية.','Checks core API response using the current admin session.'),style:const TextStyle(color:Colors.white38,fontSize:10)),
        ]))));
      }),
    );
  }

  Future<void> _showServiceStatus() async {
    Map<String,dynamic> settings={};
    try{
      final result=await Api.request('/api/admin/settings',cookie:widget.cookie);
      settings=Map<String,dynamic>.from(result['settings']??{});
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));return;}
    var status=(settings['service_status']??'operational').toString();
    final message=TextEditingController(text:settings['service_message']?.toString()??'');
    var saving=false;
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet)=>SafeArea(child:Padding(
      padding:EdgeInsets.fromLTRB(16,18,16,MediaQuery.viewInsetsOf(ctx).bottom+14),
      child:Column(mainAxisSize:MainAxisSize.min,crossAxisAlignment:CrossAxisAlignment.stretch,children:[
        Row(children:[const Icon(Icons.health_and_safety_outlined,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_tx('حالة الخدمة والصيانة','Service status & maintenance'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        DropdownButtonFormField<String>(initialValue:status,decoration:InputDecoration(labelText:_tx('حالة المنصة','Platform status')),items:[
          DropdownMenuItem(value:'operational',child:Text(_tx('تعمل بشكل طبيعي','Operational'))),
          DropdownMenuItem(value:'degraded',child:Text(_tx('أداء أبطأ من المعتاد','Degraded performance'))),
          DropdownMenuItem(value:'maintenance',child:Text(_tx('صيانة','Maintenance'))),
        ],onChanged:(v)=>setSheet(()=>status=v??'operational')),
        const SizedBox(height:12),
        TextField(controller:message,maxLength:240,maxLines:3,decoration:InputDecoration(labelText:_tx('رسالة تظهر للعملاء','Customer-facing message'),hintText:_tx('اكتب تفاصيل الحالة أو موعد الصيانة','Describe the service status or maintenance window'))),
        const SizedBox(height:10),
        FilledButton.icon(onPressed:saving?null:()async{
          setSheet(()=>saving=true);
          try{
            await Api.request('/api/admin/settings',method:'PATCH',body:{'service_status':status,'service_message':message.text.trim()},cookie:widget.cookie);
            if(ctx.mounted)Navigator.pop(ctx);
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم تحديث حالة الخدمة','Service status updated'))));
          }catch(e){
            if(ctx.mounted)setSheet(()=>saving=false);
            if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));
          }
        },icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.save),label:Text(_tx('حفظ حالة الخدمة','Save service status'))),
      ]),
    ))));
    message.dispose();
  }

  Future<void> _showAutomationRules() async {
    var loading=true,saving=false,started=false;
    List<Map<String,dynamic>> rules=[];
    String? error;
    Future<void> refresh(StateSetter setSheet) async {
      try{
        final result=await Api.request('/api/admin/automation-rules',cookie:widget.cookie);
        rules=(result['rules'] as List? ?? []).map((x)=>Map<String,dynamic>.from(x as Map)).toList();
        error=null;
      }catch(e){error=e.toString().replaceFirst('Exception: ','');}
      loading=false;
      if(mounted)setSheet((){});
    }
    await showModalBottomSheet<void>(
      context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,
      builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
        if(loading&&!started){started=true;unawaited(refresh(setSheet));}
        return SafeArea(child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.72,child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
          Row(children:[const Icon(Icons.auto_awesome,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_tx('الأتمتة الذكية','Automation rules'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
          Text(_tx('تحكم في الرسائل والتنبيهات التي ينفذها النظام تلقائيًا للعملاء.','Control the messages and reminders the platform sends automatically.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
          const Divider(height:22),
          Expanded(child:loading?const Center(child:CircularProgressIndicator()):error!=null?Center(child:Text(error!)):ListView(children:[
            for(final rule in rules)SwitchListTile(
              contentPadding:EdgeInsets.zero,
              title:Text(rule['label']?.toString()??''),
              subtitle:Text(rule['key']?.toString()??'',style:const TextStyle(fontSize:10,color:Colors.white38)),
              value:rule['enabled']==true,
              onChanged:saving?null:(value)async{
                final previous=rule['enabled']==true;
                setSheet(()=>rule['enabled']=value);
                saving=true;
                try{
                  await Api.request('/api/admin/automation-rules',method:'PATCH',body:{'rules':[{'key':rule['key'],'enabled':value}]},cookie:widget.cookie);
                  if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('تم حفظ قاعدة الأتمتة','Automation rule saved'))));
                }catch(e){
                  setSheet(()=>rule['enabled']=previous);
                  if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));
                }
                saving=false;
                if(ctx.mounted)setSheet((){});
              },
            ),
          ])),
          OutlinedButton.icon(onPressed:loading?null:()=>refresh(setSheet),icon:const Icon(Icons.refresh),label:Text(_tx('تحديث القواعد','Refresh rules'))),
        ]))));
      }),
    );
  }

  Future<void> _showAuditLog() async {
    var loading=true;
    List<dynamic> logs=[];
    String error='';
    Future<void> refresh(StateSetter setSheet) async {
      try{final result=await Api.request('/api/admin/audit?limit=150',cookie:widget.cookie);logs=(result['logs'] as List?)??[];error='';}
      catch(e){error=e.toString().replaceFirst('Exception: ','');}
      loading=false;
      setSheet((){});
    }
    var started=false;
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
      if(!started){started=true;Future.microtask(()=>refresh(setSheet));}
      return SafeArea(child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.82,child:Padding(padding:const EdgeInsets.all(16),child:Column(children:[
        Row(children:[const Icon(Icons.history,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_tx('سجل نشاط الإدارة','Admin activity log'),style:const TextStyle(fontSize:19,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>refresh(setSheet),icon:const Icon(Icons.refresh)),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        const Divider(),
        Expanded(child:loading?const Center(child:CircularProgressIndicator()):error.isNotEmpty?Center(child:Text(error)):logs.isEmpty?Center(child:Text(_tx('لا توجد أنشطة مسجلة بعد.','No activity recorded yet.'))):ListView.separated(itemCount:logs.length,separatorBuilder:(_,__)=>const Divider(height:1),itemBuilder:(context,index){
          final item=Map<String,dynamic>.from(logs[index] as Map),details=Map<String,dynamic>.from(item['details']??{});
          final detailText=details.entries.map((e)=>'${e.key}: ${e.value}').join(' · ');
          return ListTile(dense:true,leading:const Icon(Icons.shield_outlined,color:Color(0xFFD6AE6D)),title:Text(item['action']?.toString()??'',style:const TextStyle(fontWeight:FontWeight.w800)),subtitle:Text([item['actor_email']?.toString()??'',item['entity_type']?.toString()??'',detailText,item['created_at']?.toString()??''].where((x)=>x.isNotEmpty).join('\n'),style:const TextStyle(fontSize:11)),isThreeLine:true);
        })),
      ]))));
    }));
  }

  Future<void> _showTelegramSettings() async {
    final token=TextEditingController();
    var connected=false,managed=false,saving=false,username='';
    String? status;
    try{
      final r=await Api.request('/api/admin/telegram/config',cookie:widget.cookie);
      connected=r['connected']==true;
      managed=r['managed_by_environment']==true;
      username=r['username']?.toString()??'';
      status=connected?_tx('البوت متصل','Bot connected'):_tx('غير متصل','Not connected');
    }catch(e){status=e.toString().replaceFirst('Exception: ','');}
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet)=>SafeArea(child:Padding(
      padding:EdgeInsets.fromLTRB(16,18,16,MediaQuery.viewInsetsOf(ctx).bottom+14),
      child:Column(mainAxisSize:MainAxisSize.min,crossAxisAlignment:CrossAxisAlignment.stretch,children:[
        Row(children:[const Icon(Icons.telegram,color:Color(0xFF55B8E8),size:28),const SizedBox(width:10),Expanded(child:Text(_tx('ربط بوت تيليجرام','Connect Telegram bot'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        const SizedBox(height:8),
        Text(status??'',style:TextStyle(color:connected?Colors.lightGreenAccent:Colors.white70,fontWeight:FontWeight.w700)),
        if(username.isNotEmpty)Text('@$username',style:const TextStyle(color:Colors.white60)),
        if(managed)Padding(padding:const EdgeInsets.only(top:8),child:Text(_tx('التوكن مُدار من أسرار Cloudflare ولا يمكن تغييره من التطبيق.','This token is managed by Cloudflare secrets and cannot be changed here.'),style:const TextStyle(color:Colors.white60,fontSize:12))),
        if(!managed) ...[
          const SizedBox(height:12),
          TextField(controller:token,obscureText:true,autocorrect:false,enableSuggestions:false,decoration:InputDecoration(labelText:_tx('Bot Token','Bot Token'),hintText:'123456:ABC...',prefixIcon:const Icon(Icons.key_outlined))),
          const SizedBox(height:10),
          FilledButton.icon(onPressed:saving?null:()async{
            if(token.text.trim().isEmpty)return;
            setSheet(()=>saving=true);
            try{
              final result=await Api.request('/api/admin/telegram/config',method:'POST',body:{'token':token.text.trim()},cookie:widget.cookie);
              connected=true;username=result['username']?.toString()??'';token.clear();
              status=_tx('تم التحقق من البوت وحفظ التوكن بشكل مشفر','Bot verified and token stored encrypted');
            }catch(e){status=e.toString().replaceFirst('Exception: ','');}
            if(ctx.mounted)setSheet((){saving=false;});
          },icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.verified_user_outlined),label:Text(_tx('تحقق واحفظ بأمان','Verify and save securely'))),
        ],
        const SizedBox(height:8),
        OutlinedButton.icon(onPressed:!connected||saving?null:()async{
          setSheet(()=>saving=true);
          try{await Api.request('/api/admin/telegram/setup',method:'POST',body:{},cookie:widget.cookie);status=_tx('تم ربط Webhook بنجاح','Webhook connected successfully');}
          catch(e){status=e.toString().replaceFirst('Exception: ','');}
          if(ctx.mounted)setSheet((){saving=false;});
        },icon:const Icon(Icons.link),label:Text(_tx('اختبار الربط وتفعيل Webhook','Test connection and enable webhook'))),
        if(connected&&!managed)TextButton.icon(onPressed:saving?null:()async{
          setSheet(()=>saving=true);
          try{await Api.request('/api/admin/telegram/config',method:'DELETE',cookie:widget.cookie);connected=false;username='';status=_tx('تم فصل البوت','Bot disconnected');}
          catch(e){status=e.toString().replaceFirst('Exception: ','');}
          if(ctx.mounted)setSheet((){saving=false;});
        },icon:const Icon(Icons.link_off,color:Colors.redAccent),label:Text(_tx('فصل البوت','Disconnect bot'))),
        if(status!=null)Padding(padding:const EdgeInsets.only(top:8),child:Text(status!,style:const TextStyle(color:Colors.white70,fontSize:12))),
      ]),
    ))));
    token.dispose();
  }
  Future<void> _showCoupons() async {
    final code=TextEditingController(),discount=TextEditingController(text:'10'),limit=TextEditingController(text:'100');
    var loading=true,creating=false;List<dynamic> coupons=[];
    Future<void> refresh(StateSetter setSheet) async {try{final r=await Api.request('/api/admin/coupons',cookie:widget.cookie);coupons=(r['coupons'] as List?)??[];}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}loading=false;setSheet((){});}
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,backgroundColor:themePresets[selectedThemeIndex.value].background,builder:(sheet)=>StatefulBuilder(builder:(ctx,setSheet){
      if(loading)unawaited(refresh(setSheet));
      return SafeArea(child:Padding(padding:EdgeInsets.fromLTRB(16,16,16,MediaQuery.viewInsetsOf(ctx).bottom+12),child:SizedBox(height:MediaQuery.sizeOf(ctx).height*.88,child:Column(children:[
        Row(children:[const Icon(Icons.confirmation_number_outlined,color:Color(0xFFD6AE6D)),const SizedBox(width:9),Expanded(child:Text(_ui('إدارة كوبونات الاشتراك'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.w900))),IconButton(onPressed:()=>Navigator.pop(ctx),icon:const Icon(Icons.close))]),
        const SizedBox(height:10),
        TextField(controller:code,decoration:InputDecoration(labelText:_ui('كود الخصم'),hintText:'KHOFASH10',suffixIcon:IconButton(tooltip:_ui('توليد كود'),onPressed:()=>setSheet(()=>code.text='KH'+DateTime.now().millisecondsSinceEpoch.toRadixString(36).toUpperCase()),icon:const Icon(Icons.auto_awesome)))),
        Row(children:[Expanded(child:TextField(controller:discount,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('نسبة الخصم %')))),const SizedBox(width:10),Expanded(child:TextField(controller:limit,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_ui('الحد الأقصى للاستخدام'))))]),
        const SizedBox(height:10),
        SizedBox(width:double.infinity,child:FilledButton.icon(onPressed:creating?null:()async{
          final pct=int.tryParse(discount.text.trim()),max=int.tryParse(limit.text.trim());
          if(code.text.trim().length<4||pct==null||max==null){ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('راجع الكود ونسبة الخصم وحد الاستخدام'))));return;}
          setSheet(()=>creating=true);
          try{await Api.request('/api/admin/coupons',method:'POST',body:{'code':code.text.trim(),'discount_percent':pct,'max_uses':max},cookie:widget.cookie);code.clear();await refresh(setSheet);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم إنشاء الكوبون'))));}
          catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));}
          if(ctx.mounted)setSheet(()=>creating=false);
        },icon:creating?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.add),label:Text(_ui('إنشاء كوبون')))),
        const Divider(height:24),
        Expanded(child:loading?const Center(child:CircularProgressIndicator()):coupons.isEmpty?Center(child:Text(_ui('لا توجد كوبونات حتى الآن'))):ListView(children:coupons.map((raw){final c=Map<String,dynamic>.from(raw as Map);final used=int.tryParse('${c['used_count']??0}')??0,reserved=int.tryParse('${c['reserved_count']??0}')??0;return Card(child:ListTile(leading:const Icon(Icons.local_offer_outlined,color:Color(0xFFD6AE6D)),title:Text('${c['code']} · ${c['discount_percent']}%'),subtitle:Text('${_ui('استخدام')} $used / ${c['max_uses']} · ${_ui('محجوز')} $reserved'),trailing:Switch(value:c['is_active']==1||c['is_active']==true,onChanged:(v)async{try{await Api.request('/api/admin/coupons',method:'PATCH',body:{'id':c['id'],'is_active':v},cookie:widget.cookie);await refresh(setSheet);}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}})));}).toList())),
      ]))));
    }));
    code.dispose();discount.dispose();limit.dispose();
  }
  Widget _websiteSeasonalSettings()=>FutureBuilder<Map<String,dynamic>>(
    future:Api.request('/api/admin/settings',cookie:widget.cookie),
    builder:(context,snapshot){
      if(snapshot.connectionState==ConnectionState.waiting)return const Card(child:Padding(padding:EdgeInsets.all(18),child:Center(child:CircularProgressIndicator())));
      if(snapshot.hasError)return Card(child:ListTile(leading:const Icon(Icons.cloud_off_outlined),title:Text(_tx('تعذر تحميل ثيمات الموقع','Could not load website themes')),subtitle:Text(snapshot.error.toString()),trailing:IconButton(icon:const Icon(Icons.refresh),onPressed:()=>setState((){}))));
      final settings=Map<String,dynamic>.from(snapshot.data?['settings'] as Map? ?? {});
      bool enabled=settings['seasonal_theme_enabled']?.toString()!='0';
      bool offerEnabled=settings['seasonal_offer_enabled']?.toString()!='0';
      String selected=(settings['seasonal_theme']??'christmas').toString();
      String offerTitle=(settings['seasonal_offer_title']??'عروض الكريسماس من BAYNZO 🎄').toString();
      String offerText=(settings['seasonal_offer_text']??'من 25 إلى 29 ديسمبر: عروض خاصة، ومعاها أول 30 يومًا مجانًا لتجربة متجرك.').toString();
      const themes=<Map<String,String>>[
        {'id':'none','ar':'بدون ثيم · الوضع الطبيعي','en':'No theme · Original site'},
        {'id':'christmas','ar':'الكريسماس 🎄','en':'Christmas 🎄'},
        {'id':'new_year','ar':'رأس السنة ✨','en':'New Year ✨'},
        {'id':'valentines','ar':'عيد الحب 💗','en':"Valentine's Day 💗"},
        {'id':'ramadan','ar':'رمضان 🌙','en':'Ramadan 🌙'},
        {'id':'eid_fitr','ar':'عيد الفطر 🌙','en':'Eid al-Fitr 🌙'},
        {'id':'eid_adha','ar':'عيد الأضحى ✨','en':'Eid al-Adha ✨'},
        {'id':'mothers_day','ar':'عيد الأم 🌷','en':"Mother's Day 🌷"},
        {'id':'summer','ar':'الصيف ☀️','en':'Summer ☀️'},
        {'id':'back_to_school','ar':'العودة للمدارس 📚','en':'Back to school 📚'},
        {'id':'black_friday','ar':'Black Friday ⚡','en':'Black Friday ⚡'},
      ];
      bool saving=false;
      return StatefulBuilder(builder:(ctx,setCard)=>Card(
        child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
          Row(children:[Icon(Icons.auto_awesome,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),const SizedBox(width:9),Expanded(child:Text(_tx('مواسم الموقع والعروض','Website seasons & offers'),style:const TextStyle(fontSize:18,fontWeight:FontWeight.w900)))]),
          const SizedBox(height:5),
          Text(_tx('الثيمات دي بتظهر على الموقع والمتاجر العامة فقط، ومش بتغيّر شكل تطبيق الإدارة. الحركة خفيفة وسلسة.','These themes affect the public website and storefronts only, never the admin app. Motion is subtle and smooth.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
          const SizedBox(height:12),
          SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('تفعيل أجواء الموسم على الموقع','Enable seasonal effects on website')),subtitle:Text(_tx('تقدر توقفها وترجع الموقع لشكله الطبيعي في أي وقت.','Turn this off to restore the original website appearance.')),value:enabled,onChanged:(v)=>setCard(()=>enabled=v)),
          DropdownButtonFormField<String>(
            initialValue:themes.any((x)=>x['id']==selected)?selected:'christmas',
            decoration:InputDecoration(labelText:_tx('اختار المناسبة','Choose an occasion')),
            items:themes.map((x)=>DropdownMenuItem<String>(value:x['id'],child:Text(english?x['en']!:x['ar']!))).toList(),
            onChanged:(v)=>setCard(()=>selected=v??'none'),
          ),
          const SizedBox(height:8),
          SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('إظهار شريط العروض على الموقع','Show promotional banner on website')),subtitle:Text(_tx('يظهر في الصفحة الرئيسية وصفحات المتاجر، ويتلوّن تلقائيًا حسب الثيم المختار.','Appears on the landing page and storefronts, styled to match the selected theme.')),value:offerEnabled,onChanged:(v)=>setCard(()=>offerEnabled=v)),
          TextFormField(initialValue:offerTitle,maxLength:100,decoration:InputDecoration(labelText:_tx('عنوان العرض','Offer headline')),onChanged:(v)=>offerTitle=v),
          const SizedBox(height:8),
          TextFormField(initialValue:offerText,maxLength:240,minLines:2,maxLines:3,decoration:InputDecoration(labelText:_tx('تفاصيل العرض','Offer details')),onChanged:(v)=>offerText=v),
          const SizedBox(height:12),
          SizedBox(width:double.infinity,child:FilledButton.icon(
            onPressed:saving?null:()async{
              setCard(()=>saving=true);
              try{
                await Api.request('/api/admin/settings',method:'PATCH',cookie:widget.cookie,body:{
                  'seasonal_theme_enabled':enabled,
                  'seasonal_theme':selected,
                  'seasonal_offer_enabled':offerEnabled,
                  'seasonal_offer_title':offerTitle.trim(),
                  'seasonal_offer_text':offerText.trim(),
                });
                if(ctx.mounted)ScaffoldMessenger.of(ctx).showSnackBar(SnackBar(content:Text(_tx('تم تحديث ثيمات وعروض الموقع. افتح الموقع أو حدّثه لمشاهدة التغيير.','Website themes and offers saved. Refresh the website to see the changes.'))));
              }catch(e){
                if(ctx.mounted)ScaffoldMessenger.of(ctx).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));
              }
              if(ctx.mounted)setCard(()=>saving=false);
            },
            icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.save_outlined),
            label:Text(_tx('حفظ إعدادات الموقع','Save website settings')),
          )),
        ])),
      ));
    },
  );

  Widget _settings()=>ListView(padding:const EdgeInsets.all(16),children:[
    Text(_tx('إعدادات التطبيق','App settings'),style:const TextStyle(fontSize:24,fontWeight:FontWeight.bold)),const SizedBox(height:6),
    Text(_tx('خصص شكل BAYNZO ADMIN من مكان واحد. الاختيارات محفوظة على هذا الجهاز.','Customize BAYNZO ADMIN in one place. Your choices are saved on this device.'),style:TextStyle(color:Colors.white60,fontSize:12)),
    const SizedBox(height:16),
    _websiteSeasonalSettings(),
    const SizedBox(height:12),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.palette_outlined),SizedBox(width:9),Text(_tx('اختيار الثيم','Choose theme'),style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),Text(_tx('6 ثيمات مختلفة مع معاينة مباشرة.','Six themes with live preview.'),style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:8,runSpacing:8,children:[for(var i=0;i<themePresets.length;i++)ChoiceChip(label:Text(_themeLabel(themePresets[i])),selected:selectedThemeIndex.value==i,avatar:CircleAvatar(radius:7,backgroundColor:themePresets[i].accent),onSelected:(_)=>_saveTheme(i))]),
    ]))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.nights_stay_outlined,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),const SizedBox(width:9),Text(_tx('أجواء الخلفية السينمائية','Cinematic background effects'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),Text(_tx('تحكم مستقل في المطر والخفافيش والبرق، مع خيارات للحركة والأداء.','Control rain, bats and lightning independently, with motion and performance options.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:12),
      Text(_tx('اختيار خلفية متحركة','Choose an animated background'),style:const TextStyle(fontWeight:FontWeight.w800)),
      const SizedBox(height:7),
      ValueListenableBuilder<int>(valueListenable:selectedBackdropScene,builder:(context,value,_){
        const arabic=['المدينة الأصلية','القصر القوطي','الغابة المسكونة','المدينة السيبرانية','الشفق فوق الجبال','بحر منتصف الليل','كثبان القمر','المجرة','أسطح ممطرة','الآثار المتوهجة','مدينة الضباب'];
        const english=['Original city','Gothic castle','Haunted forest','Cyber city','Mountain aurora','Midnight ocean','Moonlit dunes','Galaxy','Rainy rooftops','Ember ruins','Fog city'];
        return Wrap(spacing:7,runSpacing:7,children:[for(var i=0;i<arabic.length;i++)ChoiceChip(label:Text(_tx(arabic[i],english[i])),selected:value==i,onSelected:(_)=>_saveBackdropScene(i))]);
      }),

      const SizedBox(height:10),
      OutlinedButton.icon(onPressed:_pickCustomBackdrop,icon:const Icon(Icons.wallpaper_outlined),label:Text(_tx('اختيار خلفية من الجهاز','Choose a background from this device'))),
      ValueListenableBuilder<String?>(valueListenable:customBackdropPath,builder:(context,path,_)=>
        path==null?Text(_tx('الخلفية الافتراضية قيد الاستخدام.','Using the built-in background.'),style:const TextStyle(color:Colors.white54,fontSize:11)):
        Row(children:[Expanded(child:Text(_tx('خلفية مخصصة نشطة (تدعم GIF المتحرك)','Custom background active (animated GIF supported)'),style:const TextStyle(color:Colors.white70,fontSize:11))),TextButton(onPressed:_clearCustomBackdrop,child:Text(_tx('إزالة','Clear')))])),

      ValueListenableBuilder<bool>(valueListenable:backdropRainEnabled,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('المطر المائل','Slanted rain')),value:v,onChanged:(x)=>_saveBackdropOption(backdropRainEnabled,'backdrop_rain',x))),
      ValueListenableBuilder<bool>(valueListenable:backdropBatsEnabled,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('الخفافيش المتحركة','Animated bats')),value:v,onChanged:(x)=>_saveBackdropOption(backdropBatsEnabled,'backdrop_bats',x))),
      ValueListenableBuilder<bool>(valueListenable:backdropLightningEnabled,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('ضربات البرق','Lightning flashes')),value:v,onChanged:(x)=>_saveBackdropOption(backdropLightningEnabled,'backdrop_lightning',x))),
      const SizedBox(height:8),
      ValueListenableBuilder<double>(valueListenable:backdropBatSpeed,builder:(c,v,_)=>Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Row(children:[Expanded(child:Text(_tx('سرعة الخفافيش','Bat speed'))),Text('${v.toStringAsFixed(1)}×')]),
        Slider(value:v,min:.35,max:2.5,divisions:43,onChanged:(x)=>_saveBackdropSpeed(backdropBatSpeed,'backdrop_bat_speed',x)),
      ])),
      ValueListenableBuilder<double>(valueListenable:backdropRainSpeed,builder:(c,v,_)=>Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Row(children:[Expanded(child:Text(_tx('سرعة المطر','Rain speed'))),Text('${v.toStringAsFixed(1)}×')]),
        Slider(value:v,min:.35,max:2.5,divisions:43,onChanged:(x)=>_saveBackdropSpeed(backdropRainSpeed,'backdrop_rain_speed',x)),
      ])),
      const Divider(height:12),
      ValueListenableBuilder<bool>(valueListenable:backdropReducedMotion,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('تقليل الحركة والوميض','Reduce motion and flashes')),subtitle:Text(_tx('إيقاف حركة المطر والخفافيش والبرق.','Stop animated rain, bats and lightning.')),value:v,onChanged:(x)=>_saveBackdropOption(backdropReducedMotion,'backdrop_reduced_motion',x))),
      ValueListenableBuilder<bool>(valueListenable:backdropAdaptivePerformance,builder:(c,v,_)=>SwitchListTile(contentPadding:EdgeInsets.zero,title:Text(_tx('توفير الأداء','Performance saver')),subtitle:Text(_tx('شغّل الخيار عند الحاجة لتقليل كثافة المؤثرات وتخفيف الحمل، وأوقفه للعودة للجودة الكاملة.','Turn this on when you want fewer effects and lower device load; turn it off for full effects.')),value:v,onChanged:(x)=>_saveBackdropOption(backdropAdaptivePerformance,'backdrop_adaptive',x))),
    ]))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:ValueListenableBuilder<double>(valueListenable:selectedSurfaceOpacity,builder:(ctx,opacity,_){
      final preset=themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()];
      return Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Row(children:[const Icon(Icons.opacity),const SizedBox(width:9),Expanded(child:Text(_tx('شفافية الواجهة','Interface transparency'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold))),Text('${(opacity*100).round()}%',style:TextStyle(color:preset.accent,fontWeight:FontWeight.w900))]),
        const SizedBox(height:5),Text(_tx('اسحب المؤشر وشاهد المعاينة تتغير لحظيًا قبل حفظ الدرجة.','Drag the slider and preview the transparency live.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
        Slider(value:opacity,min:.35,max:.96,divisions:61,label:'${(opacity*100).round()}%',onChanged:_saveSurfaceOpacity),
        const SizedBox(height:6),
        Container(height:104,width:double.infinity,decoration:BoxDecoration(borderRadius:BorderRadius.circular(17),gradient:LinearGradient(colors:[preset.background,Color.lerp(preset.background,preset.accent,.24)!,preset.background],begin:Alignment.topLeft,end:Alignment.bottomRight),border:Border.all(color:preset.accent.withValues(alpha:.35))),child:Center(child:Container(width:230,padding:const EdgeInsets.all(14),decoration:BoxDecoration(color:preset.surface.withValues(alpha:opacity),borderRadius:BorderRadius.circular(14),border:Border.all(color:preset.accent.withValues(alpha:.7)),boxShadow:[BoxShadow(color:preset.accent.withValues(alpha:.13),blurRadius:18)]),child:Text(_tx('معاينة شفافية المربعات','Panel transparency preview'),textAlign:TextAlign.center,style:const TextStyle(fontWeight:FontWeight.w800))))),
      ]);
    }))),
    Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[Icon(Icons.interests_outlined),SizedBox(width:9),Text(_tx('اختيار أيقونة الواجهة','Choose app icon'),style:TextStyle(fontSize:17,fontWeight:FontWeight.bold))]),
      const SizedBox(height:5),Text(_tx('اختار الرمز اللي يظهر داخل التطبيق بجوار اسمه.','Choose the emblem shown beside the app name.'),style:TextStyle(color:Colors.white60,fontSize:12)),
      const SizedBox(height:13),
      Wrap(spacing:10,runSpacing:10,children:[for(var i=0;i<emblemIcons.length;i++)ChoiceChip(label:Icon(emblemIcons[i]),selected:selectedEmblemIndex.value==i,onSelected:(_)=>_saveEmblem(i))]),
    ]))),

        Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
      Row(children:[const Icon(Icons.volume_up_outlined),const SizedBox(width:9),Expanded(child:Text(_ui('التحكم في الأصوات'),style:const TextStyle(fontSize:17,fontWeight:FontWeight.bold))),IconButton(tooltip:_ui('استعادة الافتراضي'),onPressed:_restoreDefaultSoundLevels,icon:const Icon(Icons.restart_alt))]),
      Text(_ui('تحكم مستقل في مستوى كل مؤثر صوتي، والتغييرات محفوظة على الجهاز.'),style:const TextStyle(color:Colors.white60,fontSize:12)),
      _soundSlider(_ui('صوت الضغط على أيقونات القائمة'),_menuClickVolume,'sound_menu_click'),
      _soundSlider(_ui('صوت النجاح والتأكيد'),_successFeedbackVolume,'sound_success'),
      _soundSlider(_ui('صوت الخطأ والتنبيه'),_errorFeedbackVolume,'sound_error'),
      _soundSlider(_ui('صوت الإشعارات'),_notificationVolume,'sound_notification'),
    ]))),
    Card(child:ListTile(leading:const Icon(Icons.tune,color:Color(0xFFD6AE6D)),title:Text(_ui('إدارة الباقات ووسائل الدفع')),subtitle:Text(_ui('الأسعار والخصومات ومميزات كل باقة وطرق الدفع وتفعيلها')),trailing:const Icon(Icons.chevron_right),onTap:_showPlatformControls)),
    Card(child:ListTile(leading:const Icon(Icons.confirmation_number_outlined,color:Color(0xFFD6AE6D)),title:Text(_ui('إدارة كوبونات الخصم')),subtitle:Text(_ui('إنشاء أكواد خصم وتحديد النسبة وعدد مرات الاستخدام')),trailing:const Icon(Icons.chevron_right),onTap:_showCoupons)),
    Card(child:ListTile(leading:const Icon(Icons.telegram,color:Color(0xFF55B9E8)),title:Text(_tx('ربط بوت تيليجرام','Connect Telegram bot')),subtitle:Text(_tx('إدخال التوكن والتحقق من الاتصال وإدارة Webhook','Enter token, verify connection and manage webhook')),trailing:const Icon(Icons.chevron_right),onTap:_showTelegramSettings)),
    Card(child:ListTile(leading:const Icon(Icons.history,color:Color(0xFFD6AE6D)),title:Text(_tx('سجل نشاط الإدارة','Admin activity log')),subtitle:Text(_tx('مراجعة تغييرات الباقات والكوبونات والإعدادات والمكالمات','Review plan, coupon, settings and call-permission changes')),trailing:const Icon(Icons.chevron_right),onTap:_showAuditLog)),
    Card(child:ListTile(leading:Icon(Icons.auto_awesome,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),title:Text(_tx('الأتمتة الذكية','Automation rules')),subtitle:Text(_tx('الترحيب بالعملاء وتنبيهات الاشتراك وردود الدعم','Welcome messages, subscription reminders and support updates')),trailing:const Icon(Icons.chevron_right),onTap:_showAutomationRules)),
    Card(child:ListTile(leading:Icon(Icons.health_and_safety_outlined,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),title:Text(_tx('حالة الخدمة والصيانة','Service status & maintenance')),subtitle:Text(_tx('إظهار تنبيه حالة المنصة للعملاء','Show platform status notices to customers')),trailing:const Icon(Icons.chevron_right),onTap:_showServiceStatus)),
    Card(child:ListTile(leading:Icon(Icons.monitor_heart_outlined,color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent),title:Text(_tx('مراقبة صحة النظام','System health monitor')),subtitle:Text(_tx('فحص اتصال خدمات الإدارة وزمن استجابتها','Check admin service connectivity and response time')),trailing:const Icon(Icons.chevron_right),onTap:_showSystemHealth)),
 
    Card(child:ListTile(leading:const Icon(Icons.translate),title:Text(_tx('لغة التطبيق','App language')),subtitle:Text(english?'English':'العربية'),trailing:const Icon(Icons.swap_horiz),onTap:_toggleLanguage)),
     Card(child:ListTile(leading:const Icon(Icons.link),title:Text(_tx('موقع العملاء الرئيسي','Main customer website')),subtitle:const Text(apiBase),trailing:const Icon(Icons.open_in_new),onTap:()=>launchUrl(Uri.parse(apiBase)))),
    Card(child:ListTile(leading:const Icon(Icons.phonelink_lock),title:Text(_tx('قفل التطبيق برقم PIN','Lock app with PIN')),subtitle:Text(_tx('اختيار 4 أو 6 أو 8 أرقام','Choose 4, 6, or 8 digits')),onTap:_setPin)),
    Card(child:ListTile(leading:const Icon(Icons.devices),title:Text(_tx('الأجهزة المسجل منها الدخول','Signed-in devices')),subtitle:Text('${devices.length} جهاز مسجل'),trailing:const Icon(Icons.chevron_right),onTap:_showDevices)),
    Card(child:ListTile(leading:const Icon(Icons.history),title:Text(_tx('سجل تسجيلات الدخول','Login history')),subtitle:Text(_tx('عرض آخر نشاط دخول للإدارة','View recent admin sign-in activity')),onTap:_showLoginEvents)),
    Card(child:ListTile(leading:const Icon(Icons.notifications_active_outlined),title:Text(_tx('الإشعارات','Notifications')),subtitle:Text(_ui('الإشعارات داخل التطبيق تعمل أثناء فتحه؛ إشعارات الخلفية تحتاج إعداد APNs.')))),
    Card(child:ListTile(
      leading:Icon(updateAvailable?Icons.system_update_alt:Icons.verified_outlined,color:updateAvailable?Colors.lightGreenAccent:Colors.white70),
      title:Text(updateAvailable?_ui('يتوفر تحديث جديد'):_ui('فحص تحديثات التطبيق')),
      subtitle:Text(updateChecking?_ui('جاري فحص الإصدار...'):updateAvailable?'${_ui('يتوفر الإصدار ')}${updateVersion??''} · ${_ui('اضغط لعرض طريقة التحديث')}':_ui('التطبيق محدث إلى آخر إصدار.')),
      trailing:FilledButton.tonal(onPressed:updateChecking?null:()=>updateAvailable?openAppUpdate():checkForAppUpdate(),child:Text(updateAvailable?_ui('تحديث'):_ui('فحص'))),
      onTap:updateAvailable?openAppUpdate:()=>checkForAppUpdate(),
    )),
    const SizedBox(height:12),OutlinedButton.icon(onPressed:widget.onLogout,icon:const Icon(Icons.logout),label:Text(_tx('تسجيل الخروج','Sign out'))),
    const SizedBox(height:18),
    Center(child:Text('BAYNZO ADMIN · v$appVersion',style:TextStyle(color:themePresets[selectedThemeIndex.value.clamp(0,themePresets.length-1).toInt()].accent.withValues(alpha:.72),fontSize:11,fontWeight:FontWeight.w700,letterSpacing:.5)))
  ]);
  Future<void> _saveBackdropSpeed(ValueNotifier<double> target,String key,double value) async {
    final speed=value.clamp(.35,2.5).toDouble();
    target.value=speed;
    await storage.write(key:key,value:speed.toStringAsFixed(2));
  }
  Future<void> _saveTheme(int index) async {selectedThemeIndex.value=index;await storage.write(key:'app_theme_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _saveEmblem(int index) async {selectedEmblemIndex.value=index;await storage.write(key:'app_emblem_index',value:index.toString());if(mounted)setState((){});}
  Future<void> _showDevices() async {
    await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(sheet)=>StatefulBuilder(builder:(context,setSheet)=>SafeArea(child:Padding(padding:const EdgeInsets.all(16),child:Column(mainAxisSize:MainAxisSize.min,children:[
      Text(_ui('الأجهزة المسجل منها الدخول'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.bold)),const SizedBox(height:12),
      if(devices.isEmpty)Text(_tx('لا توجد أجهزة مسجلة','No registered devices')),
      ...devices.map((d)=>ListTile(leading:const Icon(Icons.devices),title:Text(d['device_name']?.toString()??_ui('جهاز')),subtitle:Text('${d['platform']??''} · ${_ui('آخر نشاط:')} ${d['last_seen_at']??''}'),trailing:IconButton(icon:const Icon(Icons.logout,color:Colors.redAccent),onPressed:()async{try{await Api.request('/api/admin/devices/${Uri.encodeComponent(d['device_id'].toString())}',method:'DELETE',cookie:widget.cookie);devices.remove(d);setSheet((){});}catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}}))),
      const SizedBox(height:8),TextButton(onPressed:()=>Navigator.pop(sheet),child:Text(_ui('إغلاق')))
    ])))));
  }
  Future<void> _showLoginEvents() async {
    try {
      final result=await Api.request('/api/admin/login-events',cookie:widget.cookie);
      final events=(result['events'] as List?)??[];
      if(!mounted)return;
      await showModalBottomSheet<void>(context:context,isScrollControlled:true,builder:(c)=>SafeArea(child:ListView(padding:const EdgeInsets.all(16),shrinkWrap:true,children:[
        Text(_ui('سجل تسجيلات الدخول'),style:const TextStyle(fontSize:20,fontWeight:FontWeight.bold)),
        if(events.isEmpty)Text(_tx('لا توجد تسجيلات دخول مسجلة','No login records')),
        ...events.map((e)=>ListTile(leading:const Icon(Icons.login),title:Text(e['email']?.toString()??''),subtitle:Text('${e['device_name']??''} · ${e['platform']??''} · ${e['created_at']??''}')))
      ])));
    }catch(e){if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString())));}
  }
  Future<void> _setPin() async {
    final length=await showModalBottomSheet<int>(context:context,builder:(c)=>SafeArea(child:Column(mainAxisSize:MainAxisSize.min,children:[for(final n in [4,6,8])ListTile(title:Text('$n ${_ui('أرقام')}'),onTap:()=>Navigator.pop(c,n)),ListTile(title:Text(_ui('إلغاء القفل')),onTap:()=>Navigator.pop(c,0))])));
    if(!mounted)return;
    if(length==null)return;
    if(length==0){await storage.delete(key:'app_pin');if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم إيقاف PIN'))));return;}
    final ctrl=TextEditingController();
    final pin=await showDialog<String>(context:context,builder:(c)=>AlertDialog(title:Text('${_ui('إنشاء PIN من ')}$length ${_ui('أرقام')}'),content:TextField(controller:ctrl,keyboardType:TextInputType.number,maxLength:length,obscureText:true,decoration:const InputDecoration(hintText:'PIN')),actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_ui('إلغاء'))),FilledButton(onPressed:()=>Navigator.pop(c,ctrl.text),child:Text(_ui('حفظ')))]));
    if(pin!=null&&RegExp(r'^[0-9]{' + length.toString() + r'}$').hasMatch(pin)){await storage.write(key:'app_pin',value:pin);if(mounted)ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_ui('تم حفظ PIN بأمان على الجهاز'))));}
  }
}

class SubscriptionEditorPage extends StatefulWidget {
  final Map<String,dynamic> store;
  final String cookie;
  final bool english;
  const SubscriptionEditorPage({super.key,required this.store,required this.cookie,required this.english});
  @override State<SubscriptionEditorPage> createState()=>_SubscriptionEditorPageState();
}
class _SubscriptionEditorPageState extends State<SubscriptionEditorPage> {
  late DateTime start,end;
  late TextEditingController durationController;
  late String cycle;
  bool saving=false;
  @override void initState(){
    super.initState();
    final now=DateTime.now();
    final rawStart=_readDateTime(widget.store['subscription_started_at']);
    final rawEnd=_readDateTime(widget.store['subscription_ends_at']);
    start=rawStart==null?DateTime(now.year,now.month,now.day):DateTime(rawStart.year,rawStart.month,rawStart.day);
    end=rawEnd==null?start.add(const Duration(days:30)):DateTime(rawEnd.year,rawEnd.month,rawEnd.day);
    if(!end.isAfter(start))end=start.add(const Duration(days:30));
    cycle=widget.store['subscription_cycle']=='yearly'?'yearly':'monthly';
    final elapsedDays=rawStart!=null&&rawEnd!=null&&rawEnd.isAfter(rawStart)?(rawEnd.difference(rawStart).inMilliseconds/Duration.millisecondsPerDay).ceil():end.difference(start).inDays;
    durationController=TextEditingController(text:'${elapsedDays.clamp(1,1825)}');
  }
  DateTime? _readDateTime(dynamic value){
    final ms=int.tryParse(value?.toString()??'');
    if(ms==null||ms<=0)return null;
    return DateTime.fromMillisecondsSinceEpoch(ms);
  }
  String _fmt(DateTime d)=>'${d.day.toString().padLeft(2,'0')}/${d.month.toString().padLeft(2,'0')}/${d.year}';
  void _syncEndFromDuration(){
    final days=int.tryParse(durationController.text);
    if(days==null||days<1||days>1825)return;
    setState(()=>end=DateTime(start.year,start.month,start.day).add(Duration(days:days-1,hours:23,minutes:59,seconds:59)));
  }
  Future<void> _pickStart() async {
    final picked=await showDatePicker(context:context,initialDate:start,firstDate:DateTime(2000),lastDate:DateTime(2100));
    if(picked==null)return;
    setState(()=>start=picked);
    _syncEndFromDuration();
  }
  Future<void> _pickEnd() async {
    final picked=await showDatePicker(context:context,initialDate:end.isBefore(start)?start:end,firstDate:start,lastDate:DateTime(2100));
    if(picked==null)return;
    setState((){
      end=DateTime(picked.year,picked.month,picked.day,23,59,59);
      durationController.text='${end.difference(DateTime(start.year,start.month,start.day)).inDays+1}';
    });
  }
  void _setCycle(String value){
    final months=value=='yearly'?12:1;
    final targetMonth=DateTime(start.year,start.month+months,1);
    final lastDay=DateTime(targetMonth.year,targetMonth.month+1,0).day;
    final anniversary=DateTime(targetMonth.year,targetMonth.month,start.day>lastDay?lastDay:start.day);
    final nextEnd=anniversary.subtract(const Duration(seconds:1));
    setState((){
      cycle=value;
      end=nextEnd;
      durationController.text='${nextEnd.difference(DateTime(start.year,start.month,start.day)).inDays+1}';
    });
  }
  Future<void> _save() async {
    if(saving)return;
    final days=int.tryParse(durationController.text);
    if(days==null||days<1||days>1825||!end.isAfter(start)){
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(_tx('راجع مدة الاشتراك والتواريخ','Check the subscription duration and dates'))));
      return;
    }
    setState(()=>saving=true);
    try{
      await Api.request('/api/admin/${Uri.encodeComponent(widget.store['store_id'].toString())}',method:'PATCH',cookie:widget.cookie,body:{
        'subscription_started_at':DateTime(start.year,start.month,start.day).millisecondsSinceEpoch,
        'subscription_ends_at':DateTime(end.year,end.month,end.day,23,59,59).millisecondsSinceEpoch,
        'subscription_cycle':cycle,
        'reactivate':true,
      });
      if(mounted)Navigator.of(context).pop(true);
    }catch(e){
      if(mounted){
        setState(()=>saving=false);
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content:Text(e.toString().replaceFirst('Exception: ',''))));
      }
    }
  }
  String _tx(String ar,String en)=>widget.english?en:ar;
  @override void dispose(){durationController.dispose();super.dispose();}
  @override Widget build(BuildContext context){
    final accent=themePresets[selectedThemeIndex.value].accent;
    return Directionality(textDirection:widget.english?TextDirection.ltr:TextDirection.rtl,child:Scaffold(
      appBar:AppBar(title:Text(_tx('إدارة مدة الاشتراك','Subscription term management'))),
      body:SafeArea(child:ListView(padding:const EdgeInsets.all(18),children:[
        Card(child:Padding(padding:const EdgeInsets.all(16),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
          Text(widget.store['store_name']?.toString()??_tx('المتجر','Store'),style:const TextStyle(fontSize:19,fontWeight:FontWeight.w900)),
          Text(widget.store['owner_email']?.toString()??'',style:const TextStyle(color:Colors.white60)),
          const SizedBox(height:16),
          Text(_tx('نوع الاشتراك','Billing cycle'),style:const TextStyle(color:Colors.white70)),
          const SizedBox(height:8),
          SegmentedButton<String>(segments:[
            ButtonSegment(value:'monthly',label:Text(_tx('شهري','Monthly')),icon:const Icon(Icons.calendar_view_month)),
            ButtonSegment(value:'yearly',label:Text(_tx('سنوي','Yearly')),icon:const Icon(Icons.calendar_month)),
          ],selected:{cycle},onSelectionChanged:(v)=>_setCycle(v.first)),
          const SizedBox(height:18),
          ListTile(contentPadding:EdgeInsets.zero,leading:Icon(Icons.event_available,color:accent),title:Text(_tx('بداية الاشتراك','Subscription start')),subtitle:Text(_fmt(start)),trailing:const Icon(Icons.edit_calendar),onTap:_pickStart),
          const Divider(),
          ListTile(contentPadding:EdgeInsets.zero,leading:Icon(Icons.event_busy,color:accent),title:Text(_tx('نهاية الاشتراك','Subscription end')),subtitle:Text(_fmt(end)),trailing:const Icon(Icons.edit_calendar),onTap:_pickEnd),
          const SizedBox(height:8),
          TextField(controller:durationController,keyboardType:TextInputType.number,decoration:InputDecoration(labelText:_tx('مدة الاشتراك بالأيام','Duration in days'),helperText:_tx('تعديل المدة يحدّث تاريخ الانتهاء تلقائيًا','Changing the duration recalculates the end date'),prefixIcon:const Icon(Icons.timelapse)),onChanged:(_)=>_syncEndFromDuration()),
          const SizedBox(height:12),
          Builder(builder:(context){
            final monthly=double.tryParse(widget.store['monthly_price_egp']?.toString()??'')??0;
            final billed=cycle=='yearly'?(monthly*12*0.7).round():monthly.round();
            return Container(padding:const EdgeInsets.all(12),decoration:BoxDecoration(color:accent.withValues(alpha:.10),borderRadius:BorderRadius.circular(12),border:Border.all(color:accent.withValues(alpha:.35))),child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
              Text(_tx('قيمة الاشتراك حسب النوع المختار','Subscription amount for selected cycle'),style:const TextStyle(fontWeight:FontWeight.w700)),
              const SizedBox(height:5),
              Text(cycle=='yearly'?_tx('خصم 30% مطبق على إجمالي 12 شهرًا','30% discount applied to the 12-month total'):_tx('السعر الشهري دون خصم سنوي','Monthly price, no annual discount'),style:const TextStyle(color:Colors.white60,fontSize:12)),
              const SizedBox(height:5),
              Text('${billed.toString()} ${_tx('جنيه','EGP')}',style:TextStyle(fontSize:22,fontWeight:FontWeight.w900,color:accent)),
            ]));
          }),
        ]))),
        const SizedBox(height:12),
        FilledButton.icon(onPressed:saving?null:_save,icon:saving?const SizedBox(width:18,height:18,child:CircularProgressIndicator(strokeWidth:2)):const Icon(Icons.save_outlined),label:Text(saving?_tx('جاري الحفظ...','Saving...'):_tx('حفظ التعديلات','Save changes'))),
      ])),
    ));
  }
}
// Annual subscription editor: calendar-aware term selection and discounted price preview.
