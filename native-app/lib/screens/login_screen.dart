/// Sign-in. One column, one primary action, and the recovery path tucked under
/// it so it can never be mistaken for the main button.
library;

// ignore: deprecated_member_use
import 'dart:io';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'dart:convert';

import '../i18n/l10n.dart';
import '../ui/brand.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({
    super.key,
    required this.l10n,
    required this.baseUrl,
    required this.onSignedIn,
    this.onRecoveryRequest,
  });

  final L10n l10n;
  final String baseUrl;
  final ValueChanged<String> onSignedIn;
  final Future<void> Function()? onRecoveryRequest;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _remember = true;
  bool _obscure = true;
  bool _busy = false;
  String? _error;
  String? _recoveryMessage;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final l10n = widget.l10n;
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final response = await http.post(
        Uri.parse('${widget.baseUrl}/api/admin/auth/login'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'email': _email.text.trim(),
          'password': _password.text,
          'device_name': Platform.isWindows ? 'Windows PC' : (Platform.isIOS ? 'iPhone' : 'Admin device'),
          'device_platform': Platform.isWindows ? 'windows' : (Platform.isIOS ? 'ios' : 'other'),
          'remember': _remember,
        }),
      );
      final data = response.body.isEmpty ? <String, dynamic>{} : jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw Exception(data['error'] ?? l10n.t('login.failed'));
      }
      final cookie = response.headers['set-cookie'];
      if (cookie == null) throw Exception(l10n.t('login.noSession'));
      widget.onSignedIn(cookie.split(';').first);
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _requestRecovery() async {
    final l10n = widget.l10n;
    setState(() => _recoveryMessage = null);
    try {
      await widget.onRecoveryRequest?.call();
      if (!mounted) return;
      setState(() => _recoveryMessage = l10n.t('login.recoverySent'));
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
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(Space.xl),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Container(
                    width: 76,
                    height: 76,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: brand.panel,
                      border: Border.all(color: brand.accent.withValues(alpha: 0.55)),
                    ),
                    alignment: Alignment.center,
                    child: Icon(Icons.shield_moon, size: 32, color: brand.accent),
                  ),
                ),
                const SizedBox(height: Space.lg),
                Text(l10n.t('app.name'), style: Type.title, textAlign: TextAlign.center),
                const SizedBox(height: Space.xs),
                Text(
                  l10n.t('app.tagline'),
                  style: Type.caption.copyWith(color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.62)),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: Space.xl),
                TextField(
                  controller: _email,
                  keyboardType: TextInputType.emailAddress,
                  autofillHints: const [AutofillHints.email],
                  decoration: InputDecoration(
                    labelText: l10n.t('login.email'),
                    prefixIcon: const Icon(Icons.mail_outline, size: Sizes.iconSm),
                  ),
                ),
                const SizedBox(height: Space.md),
                TextField(
                  controller: _password,
                  obscureText: _obscure,
                  onSubmitted: (_) => _submit(),
                  decoration: InputDecoration(
                    labelText: l10n.t('login.password'),
                    prefixIcon: const Icon(Icons.lock_outline, size: Sizes.iconSm),
                    suffixIcon: IconButton(
                      onPressed: () => setState(() => _obscure = !_obscure),
                      icon: Icon(_obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined, size: Sizes.iconSm),
                    ),
                  ),
                ),
                const SizedBox(height: Space.sm),
                CheckboxListTile(
                  value: _remember,
                  onChanged: (value) => setState(() => _remember = value ?? true),
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  title: Text(l10n.t('login.remember'), style: Type.body),
                ),
                if (_error != null) ...[
                  const SizedBox(height: Space.sm),
                  Text(_error!, style: Type.caption.copyWith(color: StatusColors.danger)),
                ],
                if (_recoveryMessage != null) ...[
                  const SizedBox(height: Space.sm),
                  Text(_recoveryMessage!, style: Type.caption.copyWith(color: StatusColors.positive)),
                ],
                const SizedBox(height: Space.md),
                PrimaryButton(
                  label: l10n.t('login.submit'),
                  onPressed: _busy ? null : _submit,
                ),
                const SizedBox(height: Space.sm),
                TextButton(
                  onPressed: _busy ? null : _requestRecovery,
                  child: Text(l10n.t('login.recovery')),
                ),
                Text(
                  l10n.t('login.recoveryHint'),
                  style: Type.caption.copyWith(color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.5)),
                  textAlign: TextAlign.center,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
