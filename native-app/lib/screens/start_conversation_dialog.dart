/// Starting a conversation with a merchant from the admin side.
///
/// The platform opens the thread in the merchant's own account, so the first
/// message has to read as a real message from support, not a system notice.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

/// Returns true when a conversation was created.
Future<bool> showStartConversationDialog(
  BuildContext context, {
  required AdminRepository repository,
  required L10n l10n,
  required List<Map<String, dynamic>> stores,
}) async {
  final created = await showDialog<bool>(
    context: context,
    builder: (_) => _StartConversationDialog(repository: repository, l10n: l10n, stores: stores),
  );
  return created ?? false;
}

class _StartConversationDialog extends StatefulWidget {
  const _StartConversationDialog({required this.repository, required this.l10n, required this.stores});

  final AdminRepository repository;
  final L10n l10n;
  final List<Map<String, dynamic>> stores;

  @override
  State<_StartConversationDialog> createState() => _StartConversationDialogState();
}

class _StartConversationDialogState extends State<_StartConversationDialog> {
  late List<Map<String, dynamic>> _stores;
  late String _storeId;
  final _subjectController = TextEditingController();
  final _messageController = TextEditingController();
  bool _sending = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    // One entry per store id: a repeated or missing id would make the dropdown
    // ambiguous, and the server would get the wrong store.
    final seen = <String>{};
    _stores = [
      for (final store in widget.stores)
        if (_storeIdOf(store).isNotEmpty && seen.add(_storeIdOf(store))) store,
    ];
    _storeId = _storeIdOf(_stores.first);
    _subjectController.text = widget.l10n.t('chats.defaultSubject');
  }

  /// The server sends `store_id` on the chat endpoints and `id` on the store
  /// list, so accept either.
  static String _storeIdOf(Map<String, dynamic> store) {
    final id = store['store_id'] ?? store['id'];
    return id?.toString() ?? '';
  }

  @override
  void dispose() {
    _subjectController.dispose();
    _messageController.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final l10n = widget.l10n;
    final subject = _subjectController.text.trim();
    final message = _messageController.text.trim();
    if (subject.length < 4 || message.length < 5) {
      setState(() => _error = l10n.t('chats.startInvalid'));
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await widget.repository.post(
        AdminEndpoints.support,
        body: {'store_id': _storeId, 'subject': subject, 'message': message},
      );
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _sending = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    return AlertDialog(
      title: Text(l10n.t('chats.newTitle')),
      content: SizedBox(
        width: 480,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (_error != null) ...[
                Text(_error!, style: Type.bodyStrong.copyWith(color: StatusColors.danger)),
                const SizedBox(height: Space.md),
              ],
              DropdownButtonFormField<String>(
                initialValue: _storeId,
                decoration: InputDecoration(labelText: l10n.t('chats.store')),
                items: [
                  for (final store in _stores)
                    DropdownMenuItem<String>(
                      value: _storeIdOf(store),
                      child: Text(
                        '${store['store_name'] ?? ''} · ${store['owner_email'] ?? ''}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
                onChanged: _sending ? null : (value) => setState(() => _storeId = value ?? _storeId),
              ),
              const SizedBox(height: Space.md),
              TextField(
                controller: _subjectController,
                enabled: !_sending,
                decoration: InputDecoration(labelText: l10n.t('chats.subject')),
              ),
              const SizedBox(height: Space.md),
              TextField(
                controller: _messageController,
                enabled: !_sending,
                minLines: 3,
                maxLines: 5,
                decoration: InputDecoration(labelText: l10n.t('chats.firstMessage')),
              ),
            ],
          ),
        ),
      ),
      actions: [
        SecondaryButton(
          label: l10n.t('action.cancel'),
          onPressed: _sending ? null : () => Navigator.of(context).pop(false),
        ),
        PrimaryButton(
          label: _sending ? l10n.t('chats.sending') : l10n.t('chats.sendStart'),
          onPressed: _sending ? null : _send,
        ),
      ],
    );
  }
}
