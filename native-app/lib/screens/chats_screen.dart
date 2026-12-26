/// Chats: the customer conversation inbox with a live conversation pane.
library;

// ignore: deprecated_member_use
import 'dart:async';

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import 'start_conversation_dialog.dart';
import '../i18n/l10n.dart';
import '../ui/brand.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';
import 'support_call_dialog.dart';

class ChatsScreen extends StatefulWidget {
  const ChatsScreen({
    super.key,
    required this.snapshot,
    required this.l10n,
    required this.onRefresh,
    required this.repository,
  });

  final AdminSnapshot snapshot;
  final L10n l10n;
  final Future<void> Function() onRefresh;
  final AdminRepository repository;

  @override
  State<ChatsScreen> createState() => _ChatsScreenState();
}

class _ChatsScreenState extends State<ChatsScreen> {
  String? _selectedId;
  List<Map<String, dynamic>> _messages = const [];
  bool _loadingThread = false;
  bool _sending = false;
  String? _error;
  Timer? _poll;
  final _input = TextEditingController();
  final _scroll = ScrollController();

  @override
  void dispose() {
    _poll?.cancel();
    _input.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Map<String, dynamic>? get _selected {
    for (final chat in widget.snapshot.chats) {
      if (chat['id']?.toString() == _selectedId) return chat;
    }
    return null;
  }

  Future<void> _open(String id) async {
    _poll?.cancel();
    setState(() {
      _selectedId = id;
      _loadingThread = true;
      _error = null;
      _messages = const [];
    });
    await _loadThread();
    _poll = Timer.periodic(const Duration(seconds: 5), (_) => _loadThread(silent: true));
  }

  Future<void> _loadThread({bool silent = false}) async {
    final id = _selectedId;
    if (id == null) return;
    try {
      final data = await widget.repository.get(AdminChatEndpoints.thread(id));
      if (!mounted || _selectedId != id) return;
      final messages = (data['messages'] as List? ?? const [])
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
      final atBottom = !_scroll.hasClients || _scroll.position.maxScrollExtent - _scroll.position.pixels < 120;
      setState(() {
        _messages = messages;
        _loadingThread = false;
      });
      if (atBottom) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (_scroll.hasClients) {
            _scroll.animateTo(_scroll.position.maxScrollExtent, duration: Motion.fast, curve: Curves.easeOut);
          }
        });
      }
    } catch (error) {
      if (!mounted || silent) return;
      setState(() {
        _loadingThread = false;
        _error = error.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  Future<void> _send() async {
    final id = _selectedId;
    final text = _input.text.trim();
    if (id == null || text.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      await widget.repository.patch(AdminChatEndpoints.thread(id), body: {'message': text});
      _input.clear();
      await _loadThread();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${widget.l10n.t('common.error')}: ${error.toString().replaceFirst('Exception: ', '')}')),
      );
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  bool get _isPinned => _selected?['is_pinned'] == 1;
  bool get _isMuted => _selected?['is_muted'] == 1;

  Future<void> _conversationAction(String action) async {
    final id = _selectedId;
    if (id == null) return;
    final l10n = widget.l10n;
    if (action == 'trash' || action == 'block') {
      final confirmed = await confirmDestructive(
        context,
        title: l10n.t(action == 'trash' ? 'chats.trashTitle' : 'chats.blockTitle'),
        message: l10n.t(action == 'trash' ? 'chats.trashMessage' : 'chats.blockMessage'),
        confirmLabel: l10n.t(action == 'trash' ? 'chats.trash' : 'chats.block'),
        cancelLabel: l10n.t('action.cancel'),
      );
      if (!confirmed) return;
    }
    try {
      await widget.repository.patch(AdminChatEndpoints.thread(id), body: {
        'action': action,
        'enabled': action == 'pin' ? !_isPinned : (action == 'mute' ? !_isMuted : true),
      });
      await widget.onRefresh();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${l10n.t('common.error')}: ${error.toString().replaceFirst('Exception: ', '')}')),
      );
    }
  }

  Future<void> _messageMenu(Map<String, dynamic> message) async {
    final l10n = widget.l10n;
    final deleted = message['is_deleted'] == 1 || message['is_deleted'] == true;
    final picked = await showModalBottomSheet<String>(
      context: context,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Wrap(
              spacing: Space.sm,
              children: [
                for (final emoji in const ['👍', '❤️', '🙏', '⚠️'])
                  TextButton(
                    onPressed: () => Navigator.of(context).pop('react:$emoji'),
                    child: Text(emoji, style: const TextStyle(fontSize: 20)),
                  ),
              ],
            ),
            ListTile(
              leading: Icon(deleted ? Icons.restore : Icons.delete_outline),
              title: Text(l10n.t(deleted ? 'chats.restoreMessage' : 'chats.deleteMessage')),
              onTap: () => Navigator.of(context).pop(deleted ? 'restore' : 'delete'),
            ),
          ],
        ),
      ),
    );
    if (picked == null || _selectedId == null) return;
    final body = picked.startsWith('react:')
        ? {'action': 'react', 'message_id': message['id'], 'emoji': picked.substring(6)}
        : {'action': picked, 'message_id': message['id']};
    try {
      await widget.repository.patch(AdminChatEndpoints.thread(_selectedId!), body: body);
      await _loadThread();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${l10n.t('common.error')}: ${error.toString().replaceFirst('Exception: ', '')}')),
      );
    }
  }

  Future<void> _restoreConversation(String id) async {
    try {
      await widget.repository.patch(AdminChatEndpoints.thread(id), body: {'action': 'restore'});
      await widget.onRefresh();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${widget.l10n.t('common.error')}: ${error.toString().replaceFirst('Exception: ', '')}')),
      );
    }
  }

  Future<void> _closeChat() async {
    final id = _selectedId;
    if (id == null) return;
    final l10n = widget.l10n;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.t('chats.closeTitle')),
        content: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
          child: Text(l10n.t('chats.closeMessage')),
        ),
        actions: [
          SecondaryButton(label: l10n.t('action.cancel'), onPressed: () => Navigator.of(context).pop(false)),
          const SizedBox(width: Space.sm),
          PrimaryButton(label: l10n.t('chats.close'), onPressed: () => Navigator.of(context).pop(true)),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await widget.repository.patch(AdminChatEndpoints.thread(id), body: {'status': 'resolved'});
      await widget.onRefresh();
      if (!mounted) return;
      setState(() => _selectedId = null);
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${l10n.t('common.error')}: ${error.toString().replaceFirst('Exception: ', '')}')),
      );
    }
  }

  Future<void> _startConversation(L10n l10n) async {
    final stores = widget.snapshot.activeStores;
    if (stores.isEmpty) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(l10n.t('chats.noActiveStores'))));
      return;
    }
    final created = await showStartConversationDialog(
      context,
      repository: widget.repository,
      l10n: l10n,
      stores: stores,
    );
    if (!created || !mounted) return;
    await widget.onRefresh();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    return PageScaffold(
      title: l10n.t('chats.title'),
      subtitle: l10n.t('chats.subtitle'),
      onRefresh: widget.onRefresh,
      actions: [
        PrimaryButton(
          label: l10n.t('chats.newConversation'),
          icon: Icons.add_comment_outlined,
          onPressed: () => _startConversation(l10n),
        ),
      ],
      fill: true,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final wide = constraints.maxWidth >= Breakpoints.narrow;
          final list = _ChatList(
            chats: widget.snapshot.chats,
            l10n: l10n,
            selectedId: _selectedId,
            onSelect: _open,
          );
          if (!wide) {
            return _selectedId == null ? list : _thread(l10n);
          }
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    SizedBox(width: 300, child: list),
                    const SizedBox(width: Space.md),
                    Expanded(
                      child: _selectedId == null
                          ? AppCard(
                              child: EmptyState(
                                title: l10n.t('chats.pickOne'),
                                hint: l10n.t('chats.pickOneHint'),
                                icon: Icons.forum_outlined,
                              ),
                            )
                          : _thread(l10n),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: Space.md),
              SizedBox(
                height: 140,
                child: SingleChildScrollView(child: _recycleBin(l10n)),
              ),
            ],
          );
        },
      ),
    );
  }

  /// The recycle bin keeps deleted conversations recoverable, so the trash
  /// action is never a one-way door.
  Widget _recycleBin(L10n l10n) {
    final items = widget.snapshot.trashConversations;
    if (items.isEmpty) {
      return AppCard(child: EmptyState(title: l10n.t('chats.trashEmpty'), icon: Icons.delete_sweep_outlined));
    }
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          for (var i = 0; i < items.length; i++) ...[
            if (i > 0) const Divider(height: 1),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.sm),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(items[i]['store_name']?.toString() ?? '', style: Type.bodyStrong),
                        MetaRow(parts: [
                          items[i]['last_message']?.toString(),
                          formatDateTime(l10n, items[i]['deleted_at']?.toString()),
                        ]),
                      ],
                    ),
                  ),
                  SecondaryButton(
                    label: l10n.t('action.restore'),
                    onPressed: () => _restoreConversation(items[i]['id'].toString()),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _thread(L10n l10n) {
    final chat = _selected;
    final brand = Theme.of(context).extension<Brand>()!;
    // A Material panel rather than AppCard: AppCard sizes to its content, so the
    // Column inside it has no height to hand the Expanded message list and the
    // conversation rendered zero pixels tall even after it loaded. The list needs
    // a bounded height, which the layout around this panel already provides.
    return Material(
      color: brand.panel,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: Radii.cardR,
        side: BorderSide(color: brand.hairline),
      ),
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(chat == null ? l10n.t('chats.visitor') : chatDisplayName(chat, l10n), style: Type.subtitle),
                      MetaRow(parts: [
                        chatEmail(chat),
                        l10n.f('chats.messagesCount', [formatCount(l10n, _messages.length)]),
                      ]),
                    ],
                  ),
                ),
                SecondaryButton(
                  label: l10n.t('chats.close'),
                  onPressed: _closeChat,
                ),
                const SizedBox(width: Space.sm),
                PopupMenuButton<String>(
                  tooltip: l10n.t('chats.options'),
                  onSelected: (value) => _conversationAction(value),
                  itemBuilder: (context) => [
                    PopupMenuItem(value: 'pin', child: Text(l10n.t(_isPinned ? 'chats.unpin' : 'chats.pin'))),
                    PopupMenuItem(value: 'mute', child: Text(l10n.t(_isMuted ? 'chats.unmute' : 'chats.mute'))),
                    PopupMenuItem(value: 'archive', child: Text(l10n.t('chats.archive'))),
                    PopupMenuItem(value: 'block', child: Text(l10n.t('chats.block'))),
                    PopupMenuItem(value: 'trash', child: Text(l10n.t('chats.trash'))),
                  ],
                ),
                const SizedBox(width: Space.sm),
                IconButton(
                  tooltip: l10n.t('chats.voiceCall'),
                  onPressed: () => _call(l10n, video: false),
                  icon: const Icon(Icons.call_outlined),
                ),
                IconButton(
                  tooltip: l10n.t('chats.videoCall'),
                  onPressed: () => _call(l10n, video: true),
                  icon: const Icon(Icons.videocam_outlined),
                ),
              ],
            ),
          ),
          const Divider(height: 1),
          Expanded(
            child: _loadingThread && _messages.isEmpty
                ? LoadingState(label: l10n.t('common.loading'))
                : _error != null
                ? ErrorState(message: _error!, onRetry: () => _loadThread())
                : _messages.isEmpty
                ? EmptyState(title: l10n.t('chats.noMessages'), icon: Icons.chat_bubble_outline)
                : ListView.separated(
                    controller: _scroll,
                    padding: const EdgeInsets.all(Space.lg),
                    itemCount: _messages.length,
                    separatorBuilder: (_, __) => const SizedBox(height: Space.sm),
                    itemBuilder: (context, index) {
                      final message = _messages[index];
                      final fromAdmin = message['sender_type'] == 'admin' || message['sender_type'] == 'assistant';
                      final deleted = message['is_deleted'] == 1 || message['is_deleted'] == true;
                      return Align(
                        alignment: fromAdmin ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
                        child: Container(
                          constraints: const BoxConstraints(maxWidth: 420),
                          padding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: Space.sm),
                          decoration: BoxDecoration(
                            color: fromAdmin ? brand.accentSoft : brand.panelRaised,
                            borderRadius: Radii.controlR,
                            border: Border.all(color: fromAdmin ? brand.accent.withValues(alpha: 0.3) : brand.hairline),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                message['message']?.toString() ?? '',
                                style: Type.body.copyWith(
                                  decoration: deleted ? TextDecoration.lineThrough : null,
                                  color: deleted ? Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.5) : null,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    formatDateTime(l10n, message['created_at']?.toString()),
                                    style: Type.caption.copyWith(
                                      color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.5),
                                    ),
                                  ),
                                  const SizedBox(width: Space.sm),
                                  InkWell(
                                    onTap: () => _messageMenu(message),
                                    child: Icon(
                                      Icons.more_horiz,
                                      size: 14,
                                      color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.5),
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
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
                    decoration: InputDecoration(hintText: l10n.t('chats.replyHint')),
                  ),
                ),
                const SizedBox(width: Space.sm),
                PrimaryButton(
                  label: l10n.t('action.send'),
                  icon: Icons.send_outlined,
                  onPressed: _sending ? null : _send,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _call(L10n l10n, {required bool video}) async {
    final chat = _selected;
    final ticketId = chat?['ticket_id'] ?? chat?['id'];
    if (ticketId == null) return;
    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (context) => SupportCallDialog(
        ticketId: ticketId.toString(),
        l10n: l10n,
        repository: widget.repository,
        mediaType: video ? 'video' : 'audio',
      ),
    );
  }
}

/// The name a conversation is listed and titled by.
///
/// A visitor conversation carries the guest's name, not a store's, so reading
/// only `store_name` left every row and the thread header blank.
String chatDisplayName(Map<String, dynamic> chat, L10n l10n) {
  for (final key in ['store_name', 'guest_name', 'name']) {
    final value = chat[key]?.toString().trim() ?? '';
    if (value.isNotEmpty) return value;
  }
  return l10n.t('chats.visitor');
}

/// The address a conversation shows, when the server sent one.
String? chatEmail(Map<String, dynamic>? chat) {
  if (chat == null) return null;
  for (final key in ['owner_email', 'guest_email']) {
    final value = chat[key]?.toString().trim() ?? '';
    if (value.isNotEmpty) return value;
  }
  return null;
}

class _ChatList extends StatelessWidget {
  const _ChatList({required this.chats, required this.l10n, required this.selectedId, required this.onSelect});

  final List<Map<String, dynamic>> chats;
  final L10n l10n;
  final String? selectedId;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) {
    final brand = Theme.of(context).extension<Brand>()!;
    if (chats.isEmpty) {
      return AppCard(child: EmptyState(title: l10n.t('chats.empty'), icon: Icons.forum_outlined));
    }
    // A plain Material surface rather than AppCard: the list needs a bounded
    // height for its own scroll, and AppCard sizes to its content.
    return Material(
      color: brand.panel,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: Radii.cardR,
        side: BorderSide(color: brand.hairline),
      ),
      child: ListView.separated(
        padding: const EdgeInsets.symmetric(vertical: Space.sm),
        itemCount: chats.length,
        separatorBuilder: (_, __) => const Divider(height: 1),
        itemBuilder: (context, index) {
          final chat = chats[index];
          final id = chat['id']?.toString() ?? '';
          final selected = id == selectedId;
          final needsHuman = chat['needs_human'] == 1 || chat['needs_human'] == true;
          return InkWell(
            onTap: () => onSelect(id),
            child: Container(
              color: selected ? brand.accentSoft : Colors.transparent,
              padding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: Space.sm),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            if (needsHuman) ...[
                              Container(
                                width: 6,
                                height: 6,
                                decoration: const BoxDecoration(
                                  color: StatusColors.danger,
                                  shape: BoxShape.circle,
                                ),
                              ),
                              const SizedBox(width: Space.xs),
                            ],
                            Expanded(
                              child: Text(
                                chatDisplayName(chat, l10n),
                                style: Type.bodyStrong,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                            if (chat['is_pinned'] == 1)
                              Icon(Icons.push_pin_outlined, size: 14, color: brand.accent),
                            if (chat['is_muted'] == 1)
                              Icon(Icons.notifications_off_outlined, size: 14, color: brand.accent),
                          ],
                        ),
                        const SizedBox(height: 2),
                        Text(
                          chat['last_message']?.toString() ?? '',
                          style: Type.caption.copyWith(
                            color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.6),
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: Space.sm),
                  Text(
                    formatCount(l10n, num.tryParse('${chat['message_count'] ?? 0}') ?? 0),
                    style: Type.caption.copyWith(
                      color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.45),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}
