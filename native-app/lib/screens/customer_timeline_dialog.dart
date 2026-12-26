/// One customer's activity in one place: orders, support, invoices, feedback
/// and notifications, newest first.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../ui/components.dart';

Future<void> showCustomerTimelineDialog(
  BuildContext context, {
  required AdminRepository repository,
  required L10n l10n,
  required String ownerId,
}) {
  return showDialog<void>(
    context: context,
    builder: (_) => _TimelineDialog(repository: repository, l10n: l10n, ownerId: ownerId),
  );
}

class _TimelineDialog extends StatefulWidget {
  const _TimelineDialog({required this.repository, required this.l10n, required this.ownerId});

  final AdminRepository repository;
  final L10n l10n;
  final String ownerId;

  @override
  State<_TimelineDialog> createState() => _TimelineDialogState();
}

class _TimelineDialogState extends State<_TimelineDialog> {
  List<Map<String, dynamic>> _events = const [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final response = await widget.repository.get(AdminEndpoints.customerTimeline(widget.ownerId));
      final rows = response['events'];
      if (!mounted) return;
      setState(() {
        _events = rows is List
            ? rows.whereType<Map>().map((row) => Map<String, dynamic>.from(row)).toList()
            : const [];
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _loading = false);
    }
  }

  IconData _icon(String type) => switch (type) {
    'order' => Icons.shopping_bag_outlined,
    'support' => Icons.forum_outlined,
    'invoice' => Icons.receipt_long_outlined,
    'feedback' => Icons.star_outline,
    'notification' => Icons.notifications_none,
    _ => Icons.person_outline,
  };

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    return AlertDialog(
      title: Text(l10n.t('timeline.title')),
      content: SizedBox(
        width: 620,
        height: 500,
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _events.isEmpty
                ? EmptyState(
                    title: l10n.t('timeline.empty'),
                    hint: l10n.t('timeline.emptyHint'),
                    icon: Icons.timeline,
                  )
                : ListView.separated(
                    itemCount: _events.length,
                    separatorBuilder: (_, __) => const Divider(height: 1),
                    itemBuilder: (context, index) {
                      final event = _events[index];
                      return ListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        leading: Icon(_icon(event['type']?.toString() ?? '')),
                        title: Text(event['title']?.toString() ?? ''),
                        subtitle: Text(
                          '${event['detail'] ?? ''}\n'
                          '${formatDateTime(l10n, event['created_at']?.toString())}',
                          maxLines: 3,
                          overflow: TextOverflow.ellipsis,
                        ),
                      );
                    },
                  ),
      ),
      actions: [
        SecondaryButton(label: l10n.t('action.close'), onPressed: () => Navigator.of(context).pop()),
      ],
    );
  }
}
