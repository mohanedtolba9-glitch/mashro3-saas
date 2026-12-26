import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:khofash_admin/services/audio.dart';

void verifyWave(Uint8List wave) {
  expect(wave.length, greaterThan(44));
  expect(ascii.decode(wave.sublist(0, 4)), 'RIFF');
  expect(ascii.decode(wave.sublist(8, 12)), 'WAVE');
  expect(ascii.decode(wave.sublist(12, 16)), 'fmt ');
  expect(ascii.decode(wave.sublist(36, 40)), 'data');
  final header = ByteData.sublistView(wave);
  expect(header.getUint16(20, Endian.little), 1);
  expect(header.getUint16(22, Endian.little), 1);
  expect(header.getUint32(24, Endian.little), 22050);
  expect(header.getUint16(34, Endian.little), 16);
  expect(header.getUint32(40, Endian.little), wave.length - 44);
  expect(wave.skip(44).any((sample) => sample != 0), isTrue);
}

void main() {
  test('menu click sound is valid non-silent PCM WAV', () {
    verifyWave(buildMenuClickWave());
  });

  test('success and error feedback are valid non-silent PCM WAV', () {
    final success = buildFeedbackWave(true);
    final error = buildFeedbackWave(false);
    verifyWave(success);
    verifyWave(error);
    expect(success.length, isNot(equals(error.length)));
  });

  test('notification sound is valid non-silent PCM WAV', () {
    verifyWave(buildNotificationWave());
  });
}
