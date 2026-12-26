/// Local session and preference storage.
///
/// One place owns the secure-storage keys, so a rename cannot leave a stale
/// value behind and the app always reads and writes the same names.
library;

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class SessionStore {
  const SessionStore([this._storage = const FlutterSecureStorage()]);

  final FlutterSecureStorage _storage;

  static const _cookieKey = 'admin_cookie';
  static const _pinKey = 'app_pin';
  static const _languageKey = 'app_language';
  static const _brandKey = 'app_theme_index';
  static const _emblemKey = 'app_emblem_index';
  static const _opacityKey = 'app_surface_opacity';

  Future<String?> readCookie() => _storage.read(key: _cookieKey);

  Future<void> writeCookie(String value) => _storage.write(key: _cookieKey, value: value);

  Future<void> clearCookie() => _storage.delete(key: _cookieKey);

  Future<String?> readPin() => _storage.read(key: _pinKey);

  Future<void> writePin(String value) => _storage.write(key: _pinKey, value: value);

  Future<void> clearPin() => _storage.delete(key: _pinKey);

  Future<String> readLanguage() async => (await _storage.read(key: _languageKey)) == 'en' ? 'en' : 'ar';

  Future<void> writeLanguage(String value) => _storage.write(key: _languageKey, value: value);

  Future<String> readBrandId() async {
    final raw = await _storage.read(key: _brandKey);
    const ids = ['gold', 'violet', 'crimson', 'green', 'ice', 'rose'];
    final index = int.tryParse(raw ?? '0') ?? 0;
    return ids[index.clamp(0, ids.length - 1)];
  }

  Future<void> writeBrandIndex(int value) => _storage.write(key: _brandKey, value: '$value');

  Future<int> readEmblemIndex() async => int.tryParse(await _storage.read(key: _emblemKey) ?? '0') ?? 0;

  Future<void> writeEmblemIndex(int value) => _storage.write(key: _emblemKey, value: '$value');

  Future<double> readSurfaceOpacity() async =>
      double.tryParse(await _storage.read(key: _opacityKey) ?? '0.78') ?? 0.78;

  Future<void> writeSurfaceOpacity(double value) => _storage.write(key: _opacityKey, value: '$value');

  /// Free-form device preference (backdrop, sound levels and sound paths).
  Future<String?> readValue(String key) => _storage.read(key: key);

  Future<void> writeValue(String key, String value) => _storage.write(key: key, value: value);
}
