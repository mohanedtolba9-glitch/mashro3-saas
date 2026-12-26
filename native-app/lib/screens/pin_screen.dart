/// The device PIN gate shown when the app comes back from the background.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../i18n/l10n.dart';
import '../ui/brand.dart';
import '../ui/tokens.dart';

class PinScreen extends StatefulWidget {
  const PinScreen({super.key, required this.l10n, required this.pin, required this.onUnlocked, this.onSignOut});

  final L10n l10n;
  final String pin;
  final VoidCallback onUnlocked;
  final VoidCallback? onSignOut;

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
              if (widget.onSignOut != null)
                TextButton(onPressed: widget.onSignOut, child: Text(l10n.t('action.signOut'))),
            ],
          ),
        ),
      ),
    );
  }
}
