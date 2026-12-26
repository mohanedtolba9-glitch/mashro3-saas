/// Application root: restores the session, gates on sign-in and the device PIN,
/// and hands the shell a repository bound to the current cookie.
library;

// ignore: deprecated_member_use
import 'dart:convert';

// ignore: deprecated_member_use
import 'package:flutter/foundation.dart';
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import '../data/http_repository.dart';
import '../i18n/l10n.dart';
import '../screens/login_screen.dart';
import '../screens/pin_screen.dart';
import '../services/audio.dart';
import '../services/session.dart';
import '../ui/backdrop.dart';
import '../services/updater.dart';
import '../ui/brand.dart';
import '../ui/theme.dart';
import '../ui/web_scrub.dart';
import 'admin_shell.dart';
import 'app_services.dart';
import 'update_coordinator.dart';

class AppRoot extends StatefulWidget {
  const AppRoot({
    super.key,
    required this.baseUrl,
    required this.version,
    this.store = const SessionStore(),
    this.onCheckUpdates,
    this.onCheckUpdateResult,
  });

  final String baseUrl;
  final String version;
  final SessionStore store;
  final Future<void> Function()? onCheckUpdates;
  final ValueChanged<String>? onCheckUpdateResult;

  @override
  State<AppRoot> createState() => _AppRootState();
}

class _AppRootState extends State<AppRoot> with WidgetsBindingObserver {
  String _language = 'ar';
  String _brandId = 'gold';
  final _audio = AudioFeedback();
  final _surfaceOpacity = ValueNotifier<double>(0.78);
  final _backdrop = BackdropController();
  final _emblem = ValueNotifier<int>(0);
  late final AppServices _services = AppServices(
    audio: _audio,
    store: widget.store,
    surfaceOpacity: _surfaceOpacity,
    backdrop: _backdrop,
    emblem: _emblem,
    onPinChanged: (pin) {
      setState(() => _pin = pin);
      if (pin == null) {
        widget.store.clearPin();
      } else {
        widget.store.writePin(pin);
      }
    },
  );
  late final UpdateController _updates = UpdateController(
    service: UpdateService(baseUrl: widget.baseUrl, currentVersion: widget.version),
    currentVersion: widget.version,
  );
  String? _cookie;
  String? _pin;
  bool _pinLocked = false;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _audio.initialize();
    _restore();
    // Silent check at start-up: the top bar shows a badge only when there is
    // something to install.
    WidgetsBinding.instance.addPostFrameCallback((_) => _updates.check());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.inactive || state == AppLifecycleState.paused) {
      if (_pin != null && _cookie != null && mounted) setState(() => _pinLocked = true);
    }
  }

  /// Backdrop, emblem and sound preferences live on the device only.
  Future<void> _restoreAppearance() async {
    Future<bool> flag(String key, bool fallback) async =>
        ((await widget.store.readValue(key)) ?? (fallback ? '1' : '0')) == '1';
    final scene = int.tryParse((await widget.store.readValue('backdrop_scene')) ?? '0') ?? 0;
    final rainSpeed = double.tryParse((await widget.store.readValue('backdrop_rain_speed')) ?? '1') ?? 1;
    final batSpeed = double.tryParse((await widget.store.readValue('backdrop_bat_speed')) ?? '1') ?? 1;
    final imagePath = (await widget.store.readValue('custom_backdrop_path')) ?? '';
    _backdrop.update(
      BackdropSettings(
        scene: scene.clamp(0, 10),
        rain: await flag('backdrop_rain', true),
        bats: await flag('backdrop_bats', true),
        lightning: await flag('backdrop_lightning', true),
        reducedMotion: await flag('backdrop_reduced_motion', false),
        performanceSaver: await flag('backdrop_adaptive', false),
        rainSpeed: rainSpeed.clamp(.35, 2.5),
        batSpeed: batSpeed.clamp(.35, 2.5),
        customImagePath: imagePath.isEmpty ? null : imagePath,
      ),
    );
    _emblem.value = await widget.store.readEmblemIndex();
    final menu = double.tryParse((await widget.store.readValue('vol_sound_menu_click')) ?? '');
    final success = double.tryParse((await widget.store.readValue('vol_sound_success')) ?? '');
    final failure = double.tryParse((await widget.store.readValue('vol_sound_error')) ?? '');
    final notice = double.tryParse((await widget.store.readValue('vol_sound_notification')) ?? '');
    if (menu != null) _audio.menuVolume = menu;
    if (success != null) _audio.successVolume = success;
    if (failure != null) _audio.errorVolume = failure;
    if (notice != null) _audio.notificationVolume = notice;
    for (final key in ['sound_menu_click', 'sound_success', 'sound_error', 'sound_notification']) {
      final path = (await widget.store.readValue('path_$key')) ?? '';
      if (path.isNotEmpty) _audio.customPaths[key] = path;
    }
  }

  Future<void> _restore() async {
    final language = await widget.store.readLanguage();
    final brandId = await widget.store.readBrandId();
    final opacity = await widget.store.readSurfaceOpacity();
    _surfaceOpacity.value = opacity;
    await _restoreAppearance();
    final pin = await widget.store.readPin();
    final saved = await widget.store.readCookie();
    var cookie = saved;
    if (saved != null) {
      try {
        final response = await http.get(
          Uri.parse('${widget.baseUrl}/api/admin/auth/me'),
          headers: {'Cookie': saved, 'Accept': 'application/json'},
        );
        if (response.statusCode < 200 || response.statusCode >= 300) cookie = null;
      } catch (_) {
        // Offline start: keep the saved session so the app can retry.
      }
      if (cookie == null) await widget.store.clearCookie();
    }
    if (!mounted) return;
    setState(() {
      _language = language;
      _brandId = brandId;
      _pin = pin;
      _cookie = cookie;
      _pinLocked = pin != null && cookie != null;
      _loading = false;
    });
  }

  Future<void> _signIn(String cookie) async {
    await widget.store.writeCookie(cookie);
    if (!mounted) return;
    setState(() {
      _cookie = cookie;
      _pinLocked = _pin != null;
    });
    _releaseTypedSecrets();
  }

  /// Empties the browser's copy of anything typed into a field that is now gone.
  ///
  /// A web text field keeps its `<input>` element after the widget is disposed,
  /// and the browser reports that element - value included - to the accessibility
  /// tree. Sign-in and PIN entry are where a secret is typed, so both scrub once
  /// the screen that held it has been replaced. The delayed pass catches the
  /// element the engine releases after the frame that disposes the field.
  void _releaseTypedSecrets() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      scrubTextEditingElements();
      Future<void>.delayed(const Duration(milliseconds: 400), scrubTextEditingElements);
    });
  }

  Future<void> _signOut() async {
    await widget.store.clearCookie();
    if (!mounted) return;
    setState(() {
      _cookie = null;
      _pinLocked = false;
    });
  }

  Future<void> _setLanguage(String value) async {
    await widget.store.writeLanguage(value);
    if (mounted) setState(() => _language = value);
  }

  Future<void> _setBrand(String id) async {
    final index = Brand.presets.indexWhere((b) => b.id == id);
    await widget.store.writeBrandIndex(index < 0 ? 0 : index);
    if (mounted) setState(() => _brandId = id);
  }

  Future<void> _requestRecovery() async {
    final response = await http.post(
      Uri.parse('${widget.baseUrl}/api/admin/auth/recovery/request'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode(const {}),
    );
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final data = response.body.isEmpty ? <String, dynamic>{} : jsonDecode(response.body) as Map<String, dynamic>;
      throw Exception(data['error'] ?? 'HTTP ${response.statusCode}');
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = L10n(_language);
    final theme = buildAdminTheme(Brand.byId(_brandId));
    Widget body;
    if (_loading) {
      body = const Center(child: SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4)));
    } else if (_cookie == null) {
      body = LoginScreen(
        l10n: l10n,
        baseUrl: widget.baseUrl,
        onSignedIn: _signIn,
        onRecoveryRequest: _requestRecovery,
      );
    } else if (_pinLocked && _pin != null) {
      body = PinScreen(
        l10n: l10n,
        pin: _pin!,
        onUnlocked: () {
          setState(() => _pinLocked = false);
          _releaseTypedSecrets();
        },
        onSignOut: _signOut,
        baseUrl: widget.baseUrl,
      );
    } else {
      body = AdminApp(
        repository: HttpAdminRepository(cookie: _cookie!, baseUrl: widget.baseUrl),
        initialLanguage: _language,
        initialBrandId: _brandId,
        version: widget.version,
        onLanguageChanged: _setLanguage,
        onBrandChanged: _setBrand,
        // The updater installs a Windows executable; in a browser there is
        // nothing to install, so the action is simply absent there.
        onCheckUpdates: kIsWeb ? null : () => runUpdateFlow(context, _updates, l10n),
        onSignOut: _signOut,
        updates: _updates,
        services: _services,
      );
    }
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'BAYNZO ADMIN',
      theme: theme,
      builder: (context, child) => Directionality(
        textDirection: l10n.direction,
        child: L10nScope(l10n: l10n, child: child ?? const SizedBox.shrink()),
      ),
      home: body,
    );
  }
}
