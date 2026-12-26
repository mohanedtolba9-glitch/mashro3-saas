/// The device PIN gate shown when the app comes back from the background.
library;

// ignore: deprecated_member_use
<<<<<<< HEAD

// ignore: deprecated_member_use
=======
>>>>>>> 803a9ef (Sign-in works without dart:io, errors read as sentences, device pickers stay on desktop)
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import '../data/admin_auth.dart';
import '../i18n/l10n.dart';
import '../ui/brand.dart';
import '../ui/tokens.dart';

class PinScreen extends StatefulWidget {
  const PinScreen({
    super.key,
    required this.l10n,
    required this.pin,
    required this.onUnlocked,
    this.onSignOut,
    this.baseUrl,
  });

  final L10n l10n;
  final String pin;
  final VoidCallback onUnlocked;
  final VoidCallback? onSignOut;
  final String? baseUrl;

  @override
  State<PinScreen> createState() => _PinScreenState();
}

class _PinScreenState extends State<PinScreen> {
  final _controller = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _check(String value) {
    if (value.length != widget.pin.length) return;
    if (value == widget.pin) {
      widget.onUnlocked();
      return;
    }
    setState(() => _error = widget.l10n.t('pin.wrong'));
    _controller.clear();
  }

  /// PIN recovery: proving the admin credentials unlocks the device and clears
  /// the forgotten PIN.
  Future<void> _recoverWithCredentials() async {
    final l10n = widget.l10n;
    final baseUrl = widget.baseUrl;
    if (baseUrl == null) return;
    final email = TextEditingController();
    final password = TextEditingController();
    final submitted = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.t('pin.recover')),
        content: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(l10n.t('pin.recoverHint'), style: Type.caption),
              const SizedBox(height: Space.md),
              TextField(
                controller: email,
                keyboardType: TextInputType.emailAddress,
                decoration: InputDecoration(labelText: l10n.t('login.email')),
              ),
              const SizedBox(height: Space.md),
              TextField(
                controller: password,
                obscureText: true,
                decoration: InputDecoration(labelText: l10n.t('login.password')),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: Text(l10n.t('action.cancel'))),
          const SizedBox(width: Space.sm),
          FilledButton(onPressed: () => Navigator.of(context).pop(true), child: Text(l10n.t('pin.verify'))),
        ],
      ),
    );
    if (submitted != true) return;
    try {
<<<<<<< HEAD
      final device = AdminLoginRequest.currentDevice();
=======
      final device = AdminLoginRequest.currentDevice();
>>>>>>> 803a9ef (Sign-in works without dart:io, errors read as sentences, device pickers stay on desktop)
      final response = await http.post(
        AdminLoginRequest.uri(baseUrl),
        headers: AdminLoginRequest.headers,
        body: AdminLoginRequest.encode(
          email: email.text,
          password: password.text,
          deviceName: '${device.name} (PIN recovery)',
          devicePlatform: device.platform,
          remember: false,
        ),
      );
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw Exception(l10n.t('pin.wrongCredentials'));
      }
      widget.onUnlocked();
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString().replaceFirst('Exception: ', ''));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    final brand = Theme.of(context).extension<Brand>()!;
    return Scaffold(
      backgroundColor: brand.background,
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 320),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Icon(Icons.lock_outline, size: 28, color: brand.accent),
              const SizedBox(height: Space.md),
              Text(l10n.t('pin.title'), style: Type.title, textAlign: TextAlign.center),
              const SizedBox(height: Space.xs),
              Text(
                l10n.t('pin.hint'),
                style: Type.caption.copyWith(color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.6)),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: Space.lg),
              TextField(
                controller: _controller,
                autofocus: true,
                obscureText: true,
                textAlign: TextAlign.center,
                keyboardType: TextInputType.number,
                maxLength: widget.pin.length,
                onChanged: _check,
                style: Type.title.copyWith(letterSpacing: 8),
                decoration: const InputDecoration(counterText: ''),
              ),
              if (_error != null) ...[
                const SizedBox(height: Space.sm),
                Text(_error!, style: Type.caption.copyWith(color: StatusColors.danger), textAlign: TextAlign.center),
              ],
              const SizedBox(height: Space.lg),
              TextButton(
                onPressed: _recoverWithCredentials,
                child: Text(l10n.t('pin.forgot')),
              ),
              if (widget.onSignOut != null)
                TextButton(onPressed: widget.onSignOut, child: Text(l10n.t('action.signOut'))),
            ],
          ),
        ),
      ),
    );
  }
}
