/// Requests: plan changes, renewals and payments waiting for a decision.
/// Approvals are the primary action; rejection is a separate, quieter control
/// so the two can never be hit by mistake.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

class RequestsScreen extends StatefulWidget {
  const RequestsScreen({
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
  State<RequestsScreen> createState() => _RequestsScreenState();
}

class _RequestsScreenState extends State<RequestsScreen> {
  String? _busyId;

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    return PageScaffold(
      title: l10n.t('requests.title'),
      subtitle: l10n.t('requests.subtitle'),
      onRefresh: widget.onRefresh,
      actions: [
        SecondaryButton(
          label: l10n.t('requests.createTest'),
          icon: Icons.science_outlined,
          onPressed: _busyId != null ? null : _createTestPayment,
        ),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SectionHeader(title: l10n.t('requests.planChanges')),
          _RequestTable(
            l10n: l10n,
            busy: _busyId != null,
            emptyLabel: l10n.t('requests.noPlanChanges'),
            rows: [
              for (final r in widget.snapshot.planRequests)
                _RequestRow(
                  id: r['id']?.toString() ?? '',
                  title: '${r['display_requested_plan'] ?? r['requested_plan'] ?? ''} · ${r['store_name'] ?? ''}',
                  subtitle: '${r['owner_email'] ?? ''} · ${_cycle(l10n, r['billing_cycle'])}',
                  status: r['status']?.toString() ?? '',
                  date: r['created_at']?.toString(),
                  onApprove: () => _decide(AdminEndpoints.planRequest(r['id'].toString()), 'approved'),
                  onReject: () => _decide(AdminEndpoints.planRequest(r['id'].toString()), 'rejected'),
                ),
            ],
          ),
          const SizedBox(height: Space.xl),
          SectionHeader(title: l10n.t('requests.renewals')),
          _RequestTable(
            l10n: l10n,
            busy: _busyId != null,
            emptyLabel: l10n.t('requests.noRenewals'),
            rows: [
              for (final r in widget.snapshot.renewals)
                _RequestRow(
                  id: r['id']?.toString() ?? '',
                  title: '${r['store_name'] ?? ''} · ${formatMoney(l10n, num.tryParse(r['amount_egp']?.toString() ?? '') ?? 0)}',
                  subtitle: '${r['owner_email'] ?? ''} · ${_cycle(l10n, r['billing_cycle'])}',
                  status: r['status']?.toString() ?? '',
                  date: r['created_at']?.toString(),
                  onApprove: () => _decide(AdminEndpoints.renewal(r['id'].toString()), 'approved'),
                  onReject: () => _decide(AdminEndpoints.renewal(r['id'].toString()), 'rejected'),
                ),
            ],
          ),
          const SizedBox(height: Space.xl),
          SectionHeader(title: l10n.t('requests.payments')),
          _RequestTable(
            l10n: l10n,
            busy: _busyId != null,
            emptyLabel: l10n.t('requests.noPayments'),
            rows: [
              for (final r in widget.snapshot.paymentIntents)
                _RequestRow(
                  id: r['id']?.toString() ?? '',
                  title: '${r['store_name'] ?? ''} · ${formatMoney(l10n, num.tryParse(r['amount_egp']?.toString() ?? '') ?? 0)}',
                  subtitle: r['owner_email']?.toString() ?? '',
                  status: r['status']?.toString() ?? '',
                  date: r['created_at']?.toString(),
                  onApprove: () => _decide(AdminEndpoints.paymentIntent(r['id'].toString()), 'confirmed'),
                  onReject: () => _decide(AdminEndpoints.paymentIntent(r['id'].toString()), 'rejected'),
                ),
            ],
          ),
        ],
      ),
    );
  }

  String _cycle(L10n l10n, dynamic value) =>
      value?.toString() == 'yearly' ? l10n.t('requests.cycle.yearly') : l10n.t('requests.cycle.monthly');

  Future<void> _createTestPayment() async {
    final l10n = widget.l10n;
    try {
      final result = await widget.repository.post('/api/admin/plan-requests/test', body: const {});
      await widget.onRefresh();
      if (!mounted) return;
      await showDialog<void>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text(l10n.t('requests.testCreated')),
          content: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                DetailRow(label: l10n.t('login.email'), value: result['email']?.toString() ?? '—'),
                DetailRow(label: l10n.t('customers.column.store'), value: result['store_name']?.toString() ?? '—'),
                DetailRow(
                  label: l10n.t('requests.testAmount'),
                  value: formatMoney(l10n, num.tryParse('${result['amount_egp'] ?? 0}') ?? 0),
                ),
                const SizedBox(height: Space.sm),
                Text(l10n.t('requests.testHint'), style: Type.caption),
              ],
            ),
          ),
          actions: [PrimaryButton(label: l10n.t('action.close'), onPressed: () => Navigator.of(context).pop())],
        ),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${l10n.t('common.error')}: ${error.toString().replaceFirst('Exception: ', '')}')),
      );
    }
  }

  Future<void> _decide(String path, String decision) async {
    setState(() => _busyId = path);
    try {
      await widget.repository.patch(path, body: {'decision': decision});
      await widget.onRefresh();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            widget.l10n.t(decision == 'rejected' ? 'requests.rejected' : 'requests.approved'),
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${widget.l10n.t('common.error')}: ${error.toString().replaceFirst('Exception: ', '')}')),
      );
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }
}

class _RequestRow {
  const _RequestRow({
    required this.id,
    required this.title,
    required this.subtitle,
    required this.status,
    required this.date,
    required this.onApprove,
    required this.onReject,
  });

  final String id;
  final String title;
  final String subtitle;
  final String status;
  final String? date;
  final VoidCallback onApprove;
  final VoidCallback onReject;
}

class _RequestTable extends StatelessWidget {
  const _RequestTable({required this.rows, required this.l10n, required this.emptyLabel, this.busy = false});

  final List<_RequestRow> rows;
  final L10n l10n;
  final String emptyLabel;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    if (rows.isEmpty) {
      return AppCard(child: EmptyState(title: emptyLabel, icon: Icons.check_circle_outline));
    }
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          for (var i = 0; i < rows.length; i++) ...[
            if (i > 0) const Divider(height: 1),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(rows[i].title, style: Type.bodyStrong, maxLines: 1, overflow: TextOverflow.ellipsis),
                        const SizedBox(height: 2),
                        MetaRow(parts: [rows[i].subtitle, formatDate(l10n, rows[i].date)]),
                      ],
                    ),
                  ),
                  const SizedBox(width: Space.md),
                  StatusPill(label: _statusLabel(l10n, rows[i].status), tone: _statusTone(rows[i].status)),
                  const SizedBox(width: Space.md),
                  if (rows[i].status == 'pending')
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        PrimaryButton(label: l10n.t('action.approve'), onPressed: busy ? null : rows[i].onApprove),
                        const SizedBox(width: Space.sm),
                        SecondaryButton(label: l10n.t('action.reject'), onPressed: busy ? null : rows[i].onReject),
                      ],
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

String _statusLabel(L10n l10n, String status) => switch (status) {
  'approved' || 'confirmed' => l10n.t('status.approved'),
  'rejected' => l10n.t('status.rejected'),
  'awaiting_payment' => l10n.t('requests.awaitingPayment'),
  'pending' => l10n.t('status.pending'),
  _ => status,
};

Color _statusTone(String status) => switch (status) {
  'approved' || 'confirmed' => StatusColors.positive,
  'rejected' => StatusColors.danger,
  'awaiting_payment' => StatusColors.warning,
  'pending' => StatusColors.warning,
  _ => StatusColors.neutral,
};
