/// Overview: one screen that answers "is the business healthy, and what needs me
/// right now". Every block is a deliberate card on the shared grid.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../app/sections.dart';
import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../ui/brand.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

class OverviewScreen extends StatelessWidget {
  const OverviewScreen({
    super.key,
    required this.snapshot,
    required this.l10n,
    required this.onRefresh,
    required this.onOpenSection,
  });

  final AdminSnapshot snapshot;
  final L10n l10n;
  final Future<void> Function() onRefresh;
  final ValueChanged<AdminSection> onOpenSection;

  @override
  Widget build(BuildContext context) {
    final pendingPlanChanges = snapshot.planRequests.where((r) => r['status'] == 'pending').length;
    final pendingRenewals = snapshot.renewals.where((r) => r['status'] == 'pending').length;
    final pendingPayments = snapshot.paymentIntents
        .where((r) => r['status'] == 'pending' || r['status'] == 'awaiting_payment')
        .length;
    final breached = snapshot.slaTickets.where((t) => t['sla_breached'] == 1 || t['sla_breached'] == true).length;
    final appeals = snapshot.banAppeals.where((a) => a['status'] == 'pending').length;
    final stoppedCount = snapshot.stores
        .where((s) => s['status'] == 'suspended' || s['status'] == 'paused' || s['status'] == 'archived')
        .length;

    return PageScaffold(
      title: l10n.t('overview.title'),
      subtitle: l10n.t('overview.subtitle'),
      onRefresh: onRefresh,
      actions: [
        SecondaryButton(label: l10n.t('action.refresh'), icon: Icons.refresh, onPressed: () => onRefresh()),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          StatGrid(
            children: [
              StatTile(
                label: l10n.t('overview.metric.stores'),
                value: formatCount(l10n, snapshot.stores.length),
                icon: Icons.storefront_outlined,
              ),
              StatTile(
                label: l10n.t('overview.metric.active'),
                value: formatCount(l10n, snapshot.activeStores.length),
                icon: Icons.verified_user_outlined,
                tone: StatusColors.positive,
              ),
              StatTile(
                label: l10n.t('overview.metric.stopped'),
                value: formatCount(l10n, stoppedCount),
                icon: Icons.pause_circle_outline,
                tone: stoppedCount == 0 ? null : StatusColors.warning,
              ),
              StatTile(
                label: l10n.t('overview.metric.chats'),
                value: formatCount(l10n, snapshot.openTickets.length),
                icon: Icons.forum_outlined,
              ),
              StatTile(
                label: l10n.t('overview.metric.orders'),
                value: formatCount(l10n, _num(snapshot.adminStats['orders_count'])),
                icon: Icons.shopping_bag_outlined,
              ),
              StatTile(
                label: l10n.t('overview.metric.tickets'),
                value: formatCount(l10n, snapshot.tickets.length),
                icon: Icons.confirmation_number_outlined,
              ),
              StatTile(
                label: l10n.t('overview.metric.revenue'),
                value: formatMoney(l10n, _num(snapshot.adminStats['revenue_egp'])),
                icon: Icons.payments_outlined,
              ),
              StatTile(
                label: l10n.t('overview.metric.pendingPayments'),
                value: formatCount(l10n, _num(snapshot.adminStats['pending_payments'])),
                icon: Icons.hourglass_bottom,
                tone: _num(snapshot.adminStats['pending_payments']) > 0 ? StatusColors.warning : null,
              ),
            ],
          ),
          const SizedBox(height: Space.xl),
          SectionHeader(title: l10n.t('overview.quickActions')),
          AppCard(
            child: Wrap(
              spacing: Space.sm,
              runSpacing: Space.sm,
              children: [
                SecondaryButton(
                  label: l10n.t('nav.chats'),
                  icon: Icons.forum_outlined,
                  onPressed: () => onOpenSection(AdminSection.chats),
                ),
                SecondaryButton(
                  label: l10n.t('nav.requests'),
                  icon: Icons.receipt_long_outlined,
                  onPressed: () => onOpenSection(AdminSection.requests),
                ),
                SecondaryButton(
                  label: l10n.t('nav.customers'),
                  icon: Icons.people_outline,
                  onPressed: () => onOpenSection(AdminSection.customers),
                ),
                SecondaryButton(
                  label: l10n.t('nav.stopped'),
                  icon: Icons.pause_circle_outline,
                  onPressed: () => onOpenSection(AdminSection.stopped),
                ),
                SecondaryButton(
                  label: l10n.t('nav.support'),
                  icon: Icons.support_agent_outlined,
                  onPressed: () => onOpenSection(AdminSection.support),
                ),
              ],
            ),
          ),
          const SizedBox(height: Space.xl),
          _FreeTierCard(l10n: l10n, stats: snapshot.adminStats),
          const SizedBox(height: Space.xl),
          SectionHeader(title: l10n.t('overview.section.needsAttention')),
          AppCard(
            padding: EdgeInsets.zero,
            child: Column(
              children: [
                _AttentionRow(
                  icon: Icons.workspace_premium_outlined,
                  label: l10n.t('overview.attention.planChanges'),
                  count: pendingPlanChanges,
                  l10n: l10n,
                  onOpen: () => onOpenSection(AdminSection.requests),
                ),
                _AttentionRow(
                  icon: Icons.autorenew,
                  label: l10n.t('overview.attention.renewals'),
                  count: pendingRenewals,
                  l10n: l10n,
                  onOpen: () => onOpenSection(AdminSection.requests),
                ),
                _AttentionRow(
                  icon: Icons.payments_outlined,
                  label: l10n.t('overview.attention.payments'),
                  count: pendingPayments,
                  l10n: l10n,
                  onOpen: () => onOpenSection(AdminSection.requests),
                ),
                _AttentionRow(
                  icon: Icons.timer_outlined,
                  label: l10n.t('overview.attention.sla'),
                  count: breached,
                  l10n: l10n,
                  danger: true,
                  onOpen: () => onOpenSection(AdminSection.support),
                ),
                _AttentionRow(
                  icon: Icons.gavel_outlined,
                  label: l10n.t('overview.attention.appeals'),
                  count: appeals,
                  l10n: l10n,
                  onOpen: () => onOpenSection(AdminSection.stopped),
                ),
              ],
            ),
          ),
          const SizedBox(height: Space.xl),
          SectionHeader(
            title: l10n.t('overview.section.followUp'),
            actions: [
              TextButton(
                onPressed: () => onOpenSection(AdminSection.support),
                child: Text(l10n.t('action.viewAll')),
              ),
            ],
          ),
          _FollowUpList(snapshot: snapshot, l10n: l10n),
          const SizedBox(height: Space.xl),
          SectionHeader(
            title: l10n.t('overview.section.latest'),
            actions: [
              TextButton(
                onPressed: () => onOpenSection(AdminSection.notifications),
                child: Text(l10n.t('action.viewAll')),
              ),
            ],
          ),
          _LatestActivity(snapshot: snapshot, l10n: l10n),
        ],
      ),
    );
  }
}

num _num(dynamic value) => num.tryParse(value?.toString() ?? '') ?? 0;

class _FreeTierCard extends StatelessWidget {
  const _FreeTierCard({required this.l10n, required this.stats});

  final L10n l10n;
  final Map<String, dynamic> stats;

  @override
  Widget build(BuildContext context) {
    final used = _num(stats['free_tier_used']);
    // Twenty only when the server did not answer. A cap of zero is a real setting: it means
    // the free tier is closed, and it must not be drawn as twenty places still open.
    final cap = stats['free_tier_cap'] == null ? 20 : _num(stats['free_tier_cap']);
    final remaining = (cap - used).clamp(0, cap);
    final full = remaining <= 0;
    final ratio = cap == 0 ? 0.0 : (used / cap).clamp(0.0, 1.0);
    final brand = Theme.of(context).extension<Brand>()!;
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(Icons.card_giftcard, size: Sizes.iconMd, color: brand.accent),
              const SizedBox(width: Space.sm),
              Expanded(child: Text(l10n.t('overview.freeTier'), style: Type.subtitle)),
              StatusPill(
                label: full ? l10n.t('overview.freeTier.full') : l10n.f('overview.freeTier.remainingCount', [formatCount(l10n, remaining)]),
                tone: full ? StatusColors.warning : StatusColors.positive,
              ),
            ],
          ),
          const SizedBox(height: Space.md),
          ClipRRect(
            borderRadius: Radii.chipR,
            child: LinearProgressIndicator(value: ratio.toDouble(), minHeight: 8),
          ),
          const SizedBox(height: Space.sm),
          Text(
            l10n.f('overview.freeTier.usedCount', [formatCount(l10n, used), formatCount(l10n, cap)]),
            style: Type.caption.copyWith(color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.62)),
          ),
        ],
      ),
    );
  }
}

class _AttentionRow extends StatelessWidget {
  const _AttentionRow({
    required this.icon,
    required this.label,
    required this.count,
    required this.l10n,
    required this.onOpen,
    this.danger = false,
  });

  final IconData icon;
  final String label;
  final int count;
  final L10n l10n;
  final VoidCallback onOpen;
  final bool danger;

  @override
  Widget build(BuildContext context) {
    final brand = Theme.of(context).extension<Brand>()!;
    final tone = count == 0 ? StatusColors.neutral : (danger ? StatusColors.danger : brand.accent);
    return InkWell(
      onTap: onOpen,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
        child: Row(
          children: [
            Icon(icon, size: Sizes.iconSm, color: tone),
            const SizedBox(width: Space.md),
            Expanded(child: Text(label, style: Type.body)),
            StatusPill(label: formatCount(l10n, count), tone: tone),
            const SizedBox(width: Space.sm),
            Icon(
              Directionality.of(context) == TextDirection.rtl ? Icons.chevron_left : Icons.chevron_right,
              size: Sizes.iconSm,
              color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.4),
            ),
          ],
        ),
      ),
    );
  }
}

class _FollowUpList extends StatelessWidget {
  const _FollowUpList({required this.snapshot, required this.l10n});

  final AdminSnapshot snapshot;
  final L10n l10n;

  @override
  Widget build(BuildContext context) {
    final stores = snapshot.stores
        .where((s) => _num(s['open_support_tickets_count']) > 0)
        .take(6)
        .toList();
    if (stores.isEmpty) {
      return AppCard(child: EmptyState(title: l10n.t('overview.noFollowUp'), icon: Icons.check_circle_outline));
    }
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          for (var i = 0; i < stores.length; i++) ...[
            if (i > 0) const Divider(height: 1),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
              child: Row(
                children: [
                  Expanded(
                    flex: 3,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(stores[i]['name']?.toString() ?? l10n.t('common.unknown'), style: Type.bodyStrong),
                        Text(
                          stores[i]['last_support_subject']?.toString() ?? l10n.t('common.none'),
                          style: Type.caption.copyWith(
                            color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.6),
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: Space.md),
                  StatusPill(
                    label: l10n.f('overview.openTickets', [formatCount(l10n, _num(stores[i]['open_support_tickets_count']))]),
                    tone: StatusColors.warning,
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _LatestActivity extends StatelessWidget {
  const _LatestActivity({required this.snapshot, required this.l10n});

  final AdminSnapshot snapshot;
  final L10n l10n;

  @override
  Widget build(BuildContext context) {
    final items = snapshot.notifications.take(5).toList();
    if (items.isEmpty) {
      return AppCard(child: EmptyState(title: l10n.t('overview.noActivity'), icon: Icons.notifications_none));
    }
    final brand = Theme.of(context).extension<Brand>()!;
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          for (var i = 0; i < items.length; i++) ...[
            if (i > 0) const Divider(height: 1),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
              child: Row(
                children: [
                  Icon(_icon(items[i]['type']?.toString()), size: Sizes.iconSm, color: brand.accent),
                  const SizedBox(width: Space.md),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(items[i]['title']?.toString() ?? '', style: Type.body, maxLines: 1, overflow: TextOverflow.ellipsis),
                        Text(
                          '${items[i]['store_name'] ?? ''} · ${items[i]['detail'] ?? ''}',
                          style: Type.caption.copyWith(
                            color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.6),
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: Space.md),
                  Text(
                    formatDate(l10n, items[i]['created_at']?.toString()),
                    style: Type.caption.copyWith(color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.5)),
                  ),
                ],
              ),
            ),
          ],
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
