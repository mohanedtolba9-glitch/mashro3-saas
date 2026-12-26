/// The admin AI assistant: a plain conversation with the platform data behind it.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../ui/brand.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

class AssistantScreen extends StatefulWidget {
  const AssistantScreen({
    super.key,
    required this.snapshot,
    required this.l10n,
    required this.repository,
  });

  final AdminSnapshot snapshot;
  final L10n l10n;
  final AdminRepository repository;

  @override
  State<AssistantScreen> createState() => _AssistantScreenState();
}

class _AssistantScreenState extends State<AssistantScreen> {
  final _input = TextEditingController();
  final _scroll = ScrollController();
  final List<({String role, String content})> _messages = [];
  bool _busy = false;
  int _remaining = 0, _limit = 0;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadUsage();
  }

  @override
  void dispose() {
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _loadUsage() async {
    try {
      final result = await widget.repository.get(AdminEndpoints.ai);
      final usage = Map<String, dynamic>.from(result['usage'] ?? const {});
      if (!mounted) return;
      setState(() {
        _remaining = num.tryParse('${usage['remaining'] ?? 0}')?.toInt() ?? 0;
        _limit = num.tryParse('${usage['limit'] ?? 0}')?.toInt() ?? 0;
      });
    } catch (_) {
      // Usage is informative only; a failure must not block the conversation.
    }
  }

  Future<void> _send() async {
    final question = _input.text.trim();
    if (question.isEmpty || _busy) return;
    _input.clear();
    setState(() {
      _messages.add((role: 'user', content: question));
      _busy = true;
      _error = null;
    });
    _scrollToEnd();
    try {
      final result = await widget.repository.post(AdminEndpoints.ai, body: {
        'messages': [for (final m in _messages) {'role': m.role, 'content': m.content}],
      });
      if (!mounted) return;
      setState(() => _messages.add((role: 'assistant', content: result['answer']?.toString() ?? '')));
      await _loadUsage();
      _scrollToEnd();
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _scrollToEnd() {
    if (!_scroll.hasClients) return;
    _scroll.animateTo(
      _scroll.position.maxScrollExtent,
      duration: Motion.fast,
      curve: Curves.easeOut,
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    final brand = Theme.of(context).extension<Brand>()!;
    return PageScaffold(
      title: l10n.t('assistant.title'),
      subtitle: l10n.t('assistant.subtitle'),
      actions: [
        if (_limit > 0)
          StatusPill(
            label: l10n.f('assistant.usage', [formatCount(l10n, _remaining), formatCount(l10n, _limit)]),
            tone: brand.accent,
          ),
      ],
      child: AppCard(
        padding: EdgeInsets.zero,
        child: Column(
          children: [
            SizedBox(
              height: 380,
              child: _messages.isEmpty
                  ? EmptyState(title: l10n.t('assistant.empty'), hint: l10n.t('assistant.emptyHint'), icon: Icons.smart_toy_outlined)
                  : ListView.separated(
                      controller: _scroll,
                      padding: const EdgeInsets.all(Space.lg),
                      itemCount: _messages.length,
                      separatorBuilder: (_, __) => const SizedBox(height: Space.md),
                      itemBuilder: (context, index) => _Bubble(message: _messages[index], l10n: l10n),
                    ),
            ),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: Space.lg),
                child: Text(_error!, style: Type.caption.copyWith(color: StatusColors.danger)),
              ),
            const Divider(height: 1),
            Padding(
              padding: const EdgeInsets.all(Space.md),
              child: Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _input,
                      minLines: 1,
                      maxLines: 3,
                      textInputAction: TextInputAction.send,
                      onSubmitted: (_) => _send(),
                      decoration: InputDecoration(hintText: l10n.t('assistant.placeholder')),
                    ),
                  ),
                  const SizedBox(width: Space.sm),
                  PrimaryButton(
                    label: l10n.t('action.send'),
                    icon: Icons.send_outlined,
                    onPressed: _busy ? null : _send,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble({required this.message, required this.l10n});

  final ({String role, String content}) message;
  final L10n l10n;

  @override
  Widget build(BuildContext context) {
    final brand = Theme.of(context).extension<Brand>()!;
    final isUser = message.role == 'user';
    return Align(
      alignment: isUser ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
      child: Container(
        constraints: const BoxConstraints(maxWidth: 520),
        padding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: Space.sm),
        decoration: BoxDecoration(
          color: isUser ? brand.accentSoft : brand.panelRaised,
          borderRadius: Radii.controlR,
          border: Border.all(color: isUser ? brand.accent.withValues(alpha: 0.35) : brand.hairline),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              l10n.t(isUser ? 'assistant.you' : 'assistant.bot'),
              style: Type.caption.copyWith(color: brand.accent),
            ),
            const SizedBox(height: 2),
            Text(message.content, style: Type.body),
          ],
        ),
      ),
    );
  }
}
