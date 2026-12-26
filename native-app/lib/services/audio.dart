/// Sound feedback: the synthesized wave builders and the players that use them.
library;

import 'dart:async';
import 'dart:math' as math;

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/foundation.dart';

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

/// Plays the app's short interface sounds. Volumes and custom sound paths are
/// settable so the settings screen can tune them.
class AudioFeedback {
  AudioFeedback();

  AudioPlayer? _menu;
  AudioPlayer? _notification;
  AudioPlayer? _feedback;

  double menuVolume = 0.18;
  double successVolume = 0.62;
  double errorVolume = 0.82;
  double notificationVolume = 0.24;

  final Map<String, String> customPaths = {};

  bool _ready = false;

  /// Builds the players. A failure here never blocks the interface: the app
  /// simply stays silent.
  Future<void> initialize() async {
    if (_ready) return;
    try {
      _menu = AudioPlayer();
      _notification = AudioPlayer();
      _feedback = AudioPlayer();
      _ready = true;
    } catch (error) {
      debugPrint('BAYNZO audio unavailable: $error');
    }
  }

  void menuClick() => _play(
    _menu,
    buildMenuClickWave(),
    menuVolume,
    'menu click',
    restart: true,
    customPath: customPaths['sound_menu_click'],
  );

  void notification() => _play(
    _notification,
    buildNotificationWave(),
    notificationVolume,
    'notification',
    customPath: customPaths['sound_notification'],
  );

  void feedback(bool success) => _play(
    _feedback,
    buildFeedbackWave(success),
    success ? successVolume : errorVolume,
    success ? 'success feedback' : 'error feedback',
    customPath: customPaths[success ? 'sound_success' : 'sound_error'],
  );

  void _play(
    AudioPlayer? player,
    Uint8List wave,
    double volume,
    String label, {
    bool restart = false,
    String? customPath,
  }) {
    if (player == null || volume <= 0) return;
    unawaited(() async {
      try {
        await player.setVolume(volume.clamp(0.0, 1.0));
        if (customPath != null && customPath.isNotEmpty) {
          await player.play(DeviceFileSource(customPath));
        } else {
          await player.play(BytesSource(wave), mode: PlayerMode.lowLatency);
        }
      } catch (error, stackTrace) {
        debugPrint('BAYNZO audio playback failed [$label]: $error');
        debugPrintStack(stackTrace: stackTrace);
      }
    }());
  }

  Future<void> dispose() async {
    await _menu?.dispose();
    await _notification?.dispose();
    await _feedback?.dispose();
  }
}
