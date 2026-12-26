/// Stopped accounts: every store that is suspended, paused or archived, why it
/// was stopped, and one restore action that brings it back.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

class StoppedAccountsScreen extends StatefulWidget {
  const StoppedAccountsScreen({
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
  State<StoppedAccountsScreen> createState() => _StoppedAccountsScreenState();
}

class _StoppedAccountsScreenState extends State<StoppedAccountsScreen> {
  String? _busyId;

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    final stopped = widget.snapshot.stoppedAccounts;
    final archived = widget.snapshot.archivedAccounts;
    final appeals = widget.snapshot.banAppeals;

    return PageScaffold(
      title: l10n.t('stopped.title'),
      subtitle: l10n.t('stopped.subtitle'),
      onRefresh: widget.onRefresh,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          StatGrid(
            children: [
              StatTile(
                label: l10n.t('stopped.metric.suspended'),
                // A stopped account is either a plain suspension or a ban with a reason and
                // an expiry; both come from the same «إيقاف / حظر الحساب» action.
                value: formatCount(l10n, stopped.where((s) => s['stop_reason'] == 'suspend' || s['stop_reason'] == 'ban').length),
                icon: Icons.pause_circle_outline,
              ),
              StatTile(
                label: l10n.t('stopped.metric.paused'),
                value: formatCount(l10n, stopped.where((s) => s['stop_reason'] == 'pause').length),
                icon: Icons.pause_presentation_outlined,
              ),
              StatTile(
                label: l10n.t('stopped.metric.archived'),
                value: formatCount(l10n, archived.length),
                icon: Icons.archive_outlined,
              ),
              StatTile(
                label: l10n.t('stopped.metric.appeals'),
                value: formatCount(l10n, appeals.where((a) => a['status'] == 'pending').length),
                icon: Icons.gavel_outlined,
                tone: appeals.any((a) => a['status'] == 'pending') ? StatusColors.warning : null,
              ),
            ],
          ),
          const SizedBox(height: Space.xl),
          SectionHeader(
            title: l10n.t('stopped.list'),
            description: l10n.t('stopped.listHint'),
          ),
          if (stopped.isEmpty)
            AppCard(child: EmptyState(title: l10n.t('stopped.none'), icon: Icons.check_circle_outline))
          else
            AppCard(
              padding: EdgeInsets.zero,
              child: Column(
                children: [
                  for (var i = 0; i < stopped.length; i++) ...[
                    if (i > 0) const Divider(height: 1),
                    _StoppedRow(
                      account: stopped[i],
                      l10n: l10n,
                      busy: _busyId != null,
                      onRestore: () => _restore(stopped[i]['id']?.toString() ?? stopped[i]['store_id']?.toString() ?? ''),
                    ),
                  ],
                ],
              ),
            ),
          if (archived.isNotEmpty) ...[
            const SizedBox(height: Space.xl),
            SectionHeader(title: l10n.t('stopped.archived')),
            AppCard(
              padding: EdgeInsets.zero,
              child: Column(
                children: [
                  for (var i = 0; i < archived.length; i++) ...[
                    if (i > 0) const Divider(height: 1),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(archived[i]['store_name']?.toString() ?? '', style: Type.bodyStrong),
                                MetaRow(parts: [
                                  archived[i]['owner_email']?.toString(),
                                  formatDateTime(l10n, archived[i]['deleted_at']?.toString()),
                                ]),
                              ],
                            ),
                          ),
                          PrimaryButton(
                            label: l10n.t('action.restore'),
                            onPressed: _busyId != null
                                ? null
                                : () => _restore(archived[i]['store_id']?.toString() ?? archived[i]['id']?.toString() ?? ''),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
          if (appeals.isNotEmpty) ...[
            const SizedBox(height: Space.xl),
            SectionHeader(title: l10n.t('stopped.appeals')),
            AppCard(
              padding: EdgeInsets.zero,
              child: Column(
                children: [
                  for (var i = 0; i < appeals.length; i++) ...[
                    if (i > 0) const Divider(height: 1),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(appeals[i]['owner_name']?.toString() ?? '', style: Type.bodyStrong),
                                Text(
                                  appeals[i]['reason']?.toString() ?? '',
                                  style: Type.caption.copyWith(
                                    color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.7),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          StatusPill(
                            label: l10n.t(appeals[i]['status'] == 'pending' ? 'status.pending' : 'status.resolved'),
                            tone: appeals[i]['status'] == 'pending' ? StatusColors.warning : StatusColors.positive,
                          ),
                          const SizedBox(width: Space.md),
                          PrimaryButton(
                            label: l10n.t('stopped.appealAccept'),
                            onPressed: _busyId != null
                                ? null
                                : () => _restore(appeals[i]['store_id']?.toString() ?? ''),
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Future<void> _restore(String storeId) async {
    final l10n = widget.l10n;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.t('stopped.restoreTitle')),
        content: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
          child: Text(l10n.t('stopped.restoreMessage')),
        ),
        actions: [
          SecondaryButton(label: l10n.t('action.cancel'), onPressed: () => Navigator.of(context).pop(false)),
          const SizedBox(width: Space.sm),
          PrimaryButton(label: l10n.t('action.restore'), onPressed: () => Navigator.of(context).pop(true)),
        ],
      ),
    );
    if (confirmed != true) return;
    setState(() => _busyId = storeId);
    try {
      await widget.repository.post(AdminEndpoints.restore(storeId));
      await widget.onRefresh();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(l10n.t('stopped.restored'))));
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${l10n.t('common.error')}: ${error.toString().replaceFirst('Exception: ', '')}')),
      );
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }
}

class _StoppedRow extends StatelessWidget {
  const _StoppedRow({
    required this.account,
    required this.l10n,
    required this.onRestore,
    required this.busy,
  });

  final Map<String, dynamic> account;
  final L10n l10n;
  final VoidCallback onRestore;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.6);
    final reason = account['stop_reason']?.toString() ?? 'suspend';
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Flexible(
                      child: Text(
                        account['store_name']?.toString() ?? '',
                        style: Type.bodyStrong,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    const SizedBox(width: Space.sm),
                    StatusPill(label: l10n.t('stopped.reason.$reason'), tone: _tone(reason)),
                  ],
                ),
                const SizedBox(height: 2),
                Text(
                  account['reason_text']?.toString() ?? '',
                  style: Type.caption.copyWith(color: muted),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 2),
                MetaRow(parts: [
                  account['owner_email']?.toString(),
                  formatDateTime(l10n, account['stopped_at']?.toString()),
                ]),
              ],
            ),
          ),
          const SizedBox(width: Space.md),
          PrimaryButton(label: l10n.t('action.restore'), onPressed: busy ? null : onRestore),
        ],
      ),
    );
  }

  Color _tone(String reason) => switch (reason) {
    'ban' => StatusColors.danger,
    'pause' => StatusColors.warning,
    'archive' => StatusColors.neutral,
    _ => StatusColors.warning,
  };
}
