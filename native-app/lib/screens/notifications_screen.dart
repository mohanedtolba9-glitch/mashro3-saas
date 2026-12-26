/// Alerts: the platform activity feed, filterable by kind.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../ui/brand.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key, required this.snapshot, required this.l10n, required this.onRefresh});

  final AdminSnapshot snapshot;
  final L10n l10n;
  final Future<void> Function() onRefresh;

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  String _filter = 'all';

  static const _kinds = ['all', 'payment', 'support', 'order', 'login'];

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    final items = widget.snapshot.notifications
        .where((n) => _filter == 'all' || n['type']?.toString() == _filter)
        .toList();
    final brand = Theme.of(context).extension<Brand>()!;

    return PageScaffold(
      title: l10n.t('alerts.title'),
      subtitle: l10n.t('alerts.subtitle'),
      onRefresh: widget.onRefresh,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            spacing: Space.sm,
            runSpacing: Space.sm,
            children: [
              for (final kind in _kinds)
                ChoiceChip(
                  label: Text(l10n.t('alerts.filter.$kind')),
                  selected: _filter == kind,
                  onSelected: (_) => setState(() => _filter = kind),
                  selectedColor: brand.accentSoft,
                  labelStyle: Type.label.copyWith(color: _filter == kind ? brand.accent : null),
                  showCheckmark: false,
                ),
            ],
          ),
          const SizedBox(height: Space.lg),
          if (items.isEmpty)
            AppCard(child: EmptyState(title: l10n.t('alerts.empty'), icon: Icons.notifications_none))
          else
            AppCard(
              padding: EdgeInsets.zero,
              child: Column(
                children: [
                  for (var i = 0; i < items.length; i++) ...[
                    if (i > 0) const Divider(height: 1),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Container(
                            width: 32,
                            height: 32,
                            decoration: BoxDecoration(
                              color: brand.accentSoft,
                              borderRadius: Radii.controlR,
                            ),
                            alignment: Alignment.center,
                            child: Icon(_icon(items[i]['type']?.toString()), size: Sizes.iconSm, color: brand.accent),
                          ),
                          const SizedBox(width: Space.md),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(items[i]['title']?.toString() ?? '', style: Type.bodyStrong),
                                const SizedBox(height: 2),
                                Text(
                                  '${items[i]['store_name'] ?? ''} · ${items[i]['detail'] ?? ''}',
                                  style: Type.caption.copyWith(
                                    color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.62),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: Space.md),
                          Text(
                            formatDateTime(l10n, items[i]['created_at']?.toString()),
                            style: Type.caption.copyWith(
                              color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.5),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
        ],
      ),
    );
  }

  IconData _icon(String? type) => switch (type) {
    'payment' => Icons.payments_outlined,
    'renewal' => Icons.autorenew,
    'plan' => Icons.workspace_premium_outlined,
    'order' => Icons.shopping_bag_outlined,
    'support' => Icons.support_agent,
    'login' => Icons.login,
    _ => Icons.notifications_outlined,
  };
}
