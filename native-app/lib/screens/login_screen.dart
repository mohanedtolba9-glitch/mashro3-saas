/// Sign-in. One column, one primary action, and the recovery path tucked under
/// it so it can never be mistaken for the main button.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'dart:convert';

import '../data/admin_auth.dart';
import '../i18n/l10n.dart';
import '../ui/brand.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';
import '../ui/web_scrub.dart';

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
      final device = AdminLoginRequest.currentDevice();
      final response = await http.post(
        AdminLoginRequest.uri(widget.baseUrl),
        headers: AdminLoginRequest.headers,
        body: AdminLoginRequest.encode(
          email: _email.text,
          password: _password.text,
          deviceName: device.name,
          devicePlatform: device.platform,
          remember: _remember,
        ),
      );
      final data = response.body.isEmpty ? <String, dynamic>{} : jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw Exception(data['error'] ?? l10n.t('login.failed'));
      }
      if (kIsWeb) {
        // A browser hides Set-Cookie, so that header is always null there even when the server
        // did set the session. The cookie is already stored by the browser; prove it by asking
        // the API who we are, same-origin, so the browser attaches it.
        final me = await http.get(
          Uri.parse('${widget.baseUrl}/api/admin/auth/me'),
          headers: const {'Accept': 'application/json'},
        );
        if (me.statusCode < 200 || me.statusCode >= 300) {
          // Not signed in, whatever the login 200 said. Plain sentence, never a raw exception.
          throw Exception(l10n.t('login.noSession'));
        }
        _releasePassword();
        widget.onSignedIn(webCookieSession);
      } else {
        final cookie = response.headers['set-cookie'];
        if (cookie == null) throw Exception(l10n.t('login.noSession'));
        _releasePassword();
        widget.onSignedIn(cookie.split(';').first);
      }
    } catch (error) {
      if (!mounted) return;
      // A raw exception is never shown: the person gets the server's own
      // sentence when it is a credential problem, and a plain one otherwise.
      setState(() => _error = _plainError(error, l10n.t('login.failed')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Drops the password the moment it is no longer needed.
  ///
  /// The field is about to be replaced by the console, and a browser keeps a
  /// text field's `<input>` element - with its value - after the widget is gone.
  /// The controller is cleared and the field released here, before the console
  /// takes over, and the page's leftovers are emptied as well.
  void _releasePassword() {
    _password.clear();
    FocusManager.instance.primaryFocus?.unfocus();
    if (kIsWeb) scrubTextEditingElements();
  }

  /// Only messages written for a person are shown. Anything else - a socket
  /// error, an unsupported operation, a parse failure - becomes one sentence.
  String _plainError(Object error, String fallback) {
    final text = error.toString().replaceFirst('Exception: ', '').trim();
    const safePrefixes = ['Incorrect admin email', 'Too many login attempts', 'Admin authentication is not configured'];
    for (final prefix in safePrefixes) {
      if (text.startsWith(prefix)) return text;
    }
    return fallback;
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

  /// Completes a recovery: the Telegram code plus the new email and password.
  Future<void> _resetWithCode() async {
    final l10n = widget.l10n;
    final code = TextEditingController();
    final email = TextEditingController(text: _email.text.trim());
    final password = TextEditingController();
    void release() {
      code.dispose();
      email.dispose();
      password.dispose();
      if (kIsWeb) scrubTextEditingElements();
    }

    final submitted = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.t('login.resetTitle')),
        content: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(
                controller: code,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(labelText: l10n.t('login.code')),
              ),
              const SizedBox(height: Space.md),
              TextField(
                controller: email,
                keyboardType: TextInputType.emailAddress,
                decoration: InputDecoration(labelText: l10n.t('login.newEmail')),
              ),
              const SizedBox(height: Space.md),
              TextField(
                controller: password,
                obscureText: true,
                decoration: InputDecoration(labelText: l10n.t('login.newPassword')),
              ),
            ],
          ),
        ),
        actions: [
          SecondaryButton(label: l10n.t('action.cancel'), onPressed: () => Navigator.of(context).pop(false)),
          const SizedBox(width: Space.sm),
          PrimaryButton(label: l10n.t('login.resetSubmit'), onPressed: () => Navigator.of(context).pop(true)),
        ],
      ),
    );
    if (submitted != true) {
      release();
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final response = await http.post(
        Uri.parse('${widget.baseUrl}/api/admin/auth/recovery/reset'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'code': code.text.trim(),
          'email': email.text.trim(),
          'password': password.text,
        }),
      );
      final data = response.body.isEmpty ? <String, dynamic>{} : jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw Exception(data['error'] ?? l10n.t('login.resetFailed'));
      }
      if (!mounted) return;
      setState(() {
        _recoveryMessage = l10n.t('login.resetDone');
        _email.text = email.text.trim();
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _busy = false);
      release();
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
                TextButton(
                  onPressed: _busy ? null : _resetWithCode,
                  child: Text(l10n.t('login.resetWithCode')),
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
