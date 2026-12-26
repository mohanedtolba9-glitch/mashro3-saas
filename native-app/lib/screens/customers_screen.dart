/// Customer accounts: every store with its status, plan and subscription, plus
/// the account actions (term, suspend, unban, archive, restore) in one detail
/// sheet. Destructive actions are separated and always confirmed.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import 'customer_devices_dialog.dart';
import 'customer_timeline_dialog.dart';
import '../i18n/l10n.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

class CustomersScreen extends StatefulWidget {
  const CustomersScreen({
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
  State<CustomersScreen> createState() => _CustomersScreenState();
}

class _CustomersScreenState extends State<CustomersScreen> {
  String _query = '';
  String _filter = 'all';

  List<Map<String, dynamic>> get _filtered {
    final query = _query.trim().toLowerCase();
    return widget.snapshot.stores.where((store) {
      final status = store['status']?.toString() ?? '';
      final matchesFilter = switch (_filter) {
        'active' => status == 'active',
        'stopped' => status != 'active',
        _ => true,
      };
      if (!matchesFilter) return false;
      if (query.isEmpty) return true;
      final haystack = [
        store['name'],
        store['owner_name'],
        store['owner_email'],
        store['slug'],
        store['phone'],
      ].map((e) => e?.toString().toLowerCase() ?? '').join(' ');
      return haystack.contains(query);
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    final rows = _filtered;
    return PageScaffold(
      title: l10n.t('customers.title'),
      subtitle: l10n.t('customers.subtitle'),
      onRefresh: widget.onRefresh,
      actions: [
        SizedBox(
          width: 260,
          child: TextField(
            onChanged: (value) => setState(() => _query = value),
            decoration: InputDecoration(
              hintText: l10n.t('customers.search'),
              prefixIcon: const Icon(Icons.search, size: Sizes.iconSm),
            ),
          ),
        ),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            spacing: Space.sm,
            children: [
              for (final key in const ['all', 'active', 'stopped'])
                ChoiceChip(
                  label: Text(l10n.t('customers.filter.$key')),
                  selected: _filter == key,
                  showCheckmark: false,
                  onSelected: (_) => setState(() => _filter = key),
                ),
            ],
          ),
          const SizedBox(height: Space.lg),
          if (rows.isEmpty)
            AppCard(child: EmptyState(title: l10n.t('customers.empty'), icon: Icons.person_search_outlined))
          else
            DataTableCard(
              minWidth: 860,
              columns: [
                (label: l10n.t('customers.column.store'), flex: 3, numeric: false),
                (label: l10n.t('customers.column.owner'), flex: 3, numeric: false),
                (label: l10n.t('customers.column.plan'), flex: 2, numeric: false),
                (label: l10n.t('customers.column.status'), flex: 2, numeric: false),
                (label: l10n.t('customers.column.orders'), flex: 1, numeric: true),
                (label: l10n.t('customers.column.expiry'), flex: 2, numeric: false),
              ],
              rows: [
                for (final store in rows)
                  [
                    InkWell(
                      onTap: () => _openDetail(store),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(store['name']?.toString() ?? '', style: Type.bodyStrong),
                          MetaRow(parts: [store['slug']?.toString()]),
                        ],
                      ),
                    ),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(store['owner_name']?.toString() ?? '', style: Type.body),
                        MetaRow(parts: [store['owner_email']?.toString()]),
                      ],
                    ),
                    Text(store['plan']?.toString() ?? '', style: Type.body),
                    StatusPill(label: _statusLabel(l10n, store['status']?.toString()), tone: _statusTone(store['status']?.toString())),
                    Text(formatCount(l10n, num.tryParse('${store['orders_count'] ?? 0}') ?? 0), style: Type.mono),
                    Text(formatDate(l10n, store['subscription_ends_at']?.toString()), style: Type.caption),
                  ],
              ],
            ),
        ],
      ),
    );
  }

  Future<void> _openDetail(Map<String, dynamic> store) async {
    await showDialog<void>(
      context: context,
      builder: (context) => _AccountDetail(
        store: store,
        l10n: widget.l10n,
        repository: widget.repository,
        onChanged: widget.onRefresh,
      ),
    );
  }
}

String _statusLabel(L10n l10n, String? status) => switch (status) {
  'active' => l10n.t('status.active'),
  'suspended' => l10n.t('status.suspended'),
  'paused' => l10n.t('status.paused'),
  'archived' => l10n.t('status.archived'),
  'expired' => l10n.t('status.expired'),
  _ => status ?? l10n.t('common.unknown'),
};

Color _statusTone(String? status) => switch (status) {
  'active' => StatusColors.positive,
  'suspended' => StatusColors.danger,
  'paused' => StatusColors.warning,
  'archived' => StatusColors.neutral,
  'expired' => StatusColors.warning,
  _ => StatusColors.neutral,
};

class _AccountDetail extends StatefulWidget {
  const _AccountDetail({
    required this.store,
    required this.l10n,
    required this.repository,
    required this.onChanged,
  });

  final Map<String, dynamic> store;
  final L10n l10n;
  final AdminRepository repository;
  final Future<void> Function() onChanged;

  @override
  State<_AccountDetail> createState() => _AccountDetailState();
}

class _AccountDetailState extends State<_AccountDetail> {
  bool _busy = false;
  /// The last failed action, shown inside this dialog and left there until the next
  /// attempt. A snackbar behind a modal dialog is easy to miss, and an action that
  /// closed on a refusal while the account stayed as it was read as "nothing happened".
  String? _error;

  Map<String, dynamic> get _store => widget.store;

  /// The contact number is optional at sign-up, so an empty one is said out loud
  /// instead of leaving a labelled row with nothing beside it.
  String _phone(L10n l10n) {
    final value = _store['phone']?.toString().trim() ?? '';
    return value.isEmpty ? l10n.t('customers.phoneMissing') : value;
  }

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    final status = _store['status']?.toString() ?? '';
    final stopped = status != 'active';
    return AlertDialog(
      title: Row(
        children: [
          Expanded(child: Text(_store['name']?.toString() ?? l10n.t('customers.detail'))),
          StatusPill(label: _statusLabel(l10n, status), tone: _statusTone(status)),
        ],
      ),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 640, maxHeight: 520),
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              DetailRow(label: l10n.t('customers.owner'), value: _store['owner_name']?.toString() ?? '—'),
              DetailRow(label: l10n.t('login.email'), value: _store['owner_email']?.toString() ?? '—'),
              DetailRow(label: l10n.t('customers.phone'), value: _phone(l10n)),
              DetailRow(label: l10n.t('customers.slug'), value: _store['slug']?.toString() ?? '—'),
              DetailRow(label: l10n.t('customers.created'), value: formatDateTime(l10n, _store['created_at']?.toString())),
              const Divider(height: Space.xl),
              DetailRow(label: l10n.t('customers.plan'), value: planName(l10n, _store['plan']?.toString())),
              DetailRow(
                label: l10n.t('customers.cycle'),
                value: l10n.t(_store['subscription_cycle'] == 'yearly' ? 'customers.cycle.yearly' : 'customers.cycle.monthly'),
              ),
              DetailRow(label: l10n.t('customers.started'), value: formatDate(l10n, _store['subscription_started_at']?.toString())),
              DetailRow(label: l10n.t('customers.ends'), value: formatDate(l10n, _store['subscription_ends_at']?.toString())),
              DetailRow(
                label: l10n.t('customers.products'),
                value: formatCount(l10n, num.tryParse('${_store['products_count'] ?? 0}') ?? 0),
              ),
              DetailRow(
                label: l10n.t('customers.tickets'),
                value: formatCount(l10n, num.tryParse('${_store['open_support_tickets_count'] ?? 0}') ?? 0),
              ),
              DetailRow(label: l10n.t('customers.lastOrder'), value: formatDateTime(l10n, _store['last_order_at']?.toString())),
              if (stopped && (_store['ban_reason']?.toString().isNotEmpty ?? false))
                DetailRow(label: l10n.t('stopped.reason.ban'), value: _store['ban_reason'].toString(), tone: StatusColors.danger),
              const SizedBox(height: Space.lg),
              Wrap(
                spacing: Space.sm,
                runSpacing: Space.sm,
                children: [
                  SecondaryButton(
                    label: l10n.t('customers.editTerm'),
                    icon: Icons.event_repeat,
                    onPressed: _busy ? null : _editTerm,
                  ),
                  if (stopped)
                    PrimaryButton(
                      label: l10n.t('customers.restore'),
                      icon: Icons.restore,
                      onPressed: _busy ? null : _restore,
                    )
                  else
                    SecondaryButton(
                      label: l10n.t('customers.suspend'),
                      icon: Icons.pause_circle_outline,
                      onPressed: _busy ? null : _suspend,
                    ),
                  if (status == 'suspended' || status == 'archived')
                    SecondaryButton(
                      label: l10n.t('customers.unban'),
                      icon: Icons.lock_open,
                      onPressed: _busy ? null : _unban,
                    ),
                  SecondaryButton(
                    label: l10n.t('customers.devices'),
                    icon: Icons.devices_other,
                    onPressed: () => showCustomerDevicesDialog(
                      context,
                      repository: widget.repository,
                      l10n: l10n,
                      ownerId: _store['owner_id']?.toString() ?? '',
                    ),
                  ),
                  SecondaryButton(
                    label: l10n.t('customers.timeline'),
                    icon: Icons.timeline,
                    onPressed: () => showCustomerTimelineDialog(
                      context,
                      repository: widget.repository,
                      l10n: l10n,
                      ownerId: _store['owner_id']?.toString() ?? '',
                    ),
                  ),
                ],
              ),
              if (_error != null) ...[
                const SizedBox(height: Space.md),
                Container(
                  padding: const EdgeInsets.all(Space.md),
                  decoration: BoxDecoration(
                    color: StatusColors.danger.withValues(alpha: 0.12),
                    borderRadius: Radii.controlR,
                    border: Border.all(color: StatusColors.danger.withValues(alpha: 0.5)),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Icon(Icons.error_outline, size: Sizes.iconSm, color: StatusColors.danger),
                      const SizedBox(width: Space.sm),
                      Expanded(child: Text(_error!, style: Type.body.copyWith(color: StatusColors.danger))),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: Space.lg),
              Container(
                padding: const EdgeInsets.all(Space.md),
                decoration: BoxDecoration(
                  color: StatusColors.danger.withValues(alpha: 0.06),
                  borderRadius: Radii.controlR,
                  border: Border.all(color: StatusColors.danger.withValues(alpha: 0.28)),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        l10n.t('customers.archiveMessage'),
                        style: Type.caption.copyWith(color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.7)),
                      ),
                    ),
                    const SizedBox(width: Space.md),
                    DangerButton(
                      label: l10n.t('customers.archive'),
                      icon: Icons.archive_outlined,
                      onPressed: _busy || status == 'archived' ? null : _archive,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
      actions: [
        SecondaryButton(label: l10n.t('action.close'), onPressed: () => Navigator.of(context).pop()),
      ],
    );
  }

  Future<void> _editTerm() async {
    final l10n = widget.l10n;
    final start = DateTime.tryParse(_store['subscription_started_at']?.toString().replaceFirst(' ', 'T') ?? '') ?? DateTime.now();
    var cycle = _store['subscription_cycle'] == 'yearly' ? 'yearly' : 'monthly';
    var startDate = DateTime(start.year, start.month, start.day);
    final days = TextEditingController(text: cycle == 'yearly' ? '365' : '30');
    final saved = await showDialog<bool>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialog) => AlertDialog(
          title: Text(l10n.t('customers.termTitle')),
          content: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SegmentedButton<String>(
                  segments: [
                    ButtonSegment(value: 'monthly', label: Text(l10n.t('customers.cycle.monthly'))),
                    ButtonSegment(value: 'yearly', label: Text(l10n.t('customers.cycle.yearly'))),
                  ],
                  selected: {cycle},
                  onSelectionChanged: (value) {
                    setDialog(() {
                      cycle = value.first;
                      days.text = cycle == 'yearly' ? '365' : '30';
                    });
                  },
                ),
                const SizedBox(height: Space.md),
                TextField(
                  controller: days,
                  keyboardType: TextInputType.number,
                  decoration: InputDecoration(labelText: l10n.t('customers.termDays')),
                ),
                const SizedBox(height: Space.sm),
                Text(l10n.t('customers.termHint'), style: Type.caption),
                const SizedBox(height: Space.md),
                Text(
                  '${l10n.t('customers.termStart')}: ${formatDate(l10n, startDate.toIso8601String())}',
                  style: Type.caption,
                ),
              ],
            ),
          ),
          actions: [
            SecondaryButton(label: l10n.t('action.cancel'), onPressed: () => Navigator.of(context).pop(false)),
            const SizedBox(width: Space.sm),
            PrimaryButton(label: l10n.t('action.save'), onPressed: () => Navigator.of(context).pop(true)),
          ],
        ),
      ),
    );
    if (saved != true) return;
    final duration = int.tryParse(days.text.trim());
    if (duration == null || duration < 1 || duration > 1825) {
      _snack(l10n.t('customers.termInvalid'));
      return;
    }
    final end = startDate.add(Duration(days: duration));
    await _run(() async {
      await widget.repository.patch(AdminEndpoints.store(_store['id']?.toString() ?? ''), body: {
        'subscription_started_at': startDate.millisecondsSinceEpoch,
        'subscription_ends_at': DateTime(end.year, end.month, end.day, 23, 59, 59).millisecondsSinceEpoch,
        'subscription_cycle': cycle,
        'reactivate': true,
      });
      _snack(l10n.t('customers.termSaved'));
    });
  }

  Future<void> _suspend() async {
    final l10n = widget.l10n;
    final reason = TextEditingController();
    final days = TextEditingController(text: '7');
    final saved = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.t('customers.suspendTitle')),
        content: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(controller: reason, decoration: InputDecoration(labelText: l10n.t('customers.suspendReason'))),
              const SizedBox(height: Space.md),
              TextField(
                controller: days,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(
                  labelText: l10n.t('customers.suspendDays'),
                  helperText: l10n.t('customers.suspendPermanent'),
                ),
              ),
            ],
          ),
        ),
        actions: [
          SecondaryButton(label: l10n.t('action.cancel'), onPressed: () => Navigator.of(context).pop(false)),
          const SizedBox(width: Space.sm),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: StatusColors.danger,
              foregroundColor: Colors.black,
              minimumSize: const Size(0, Sizes.controlHeight),
              shape: const RoundedRectangleBorder(borderRadius: Radii.controlR),
            ),
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(l10n.t('customers.suspendConfirm')),
          ),
        ],
      ),
    );
    if (saved != true) return;
    final duration = int.tryParse(days.text.trim());
    if (reason.text.trim().isEmpty || duration == null || duration < 1 || duration > 3650) {
      _snack(l10n.t('customers.suspendInvalid'));
      return;
    }
    await _run(() async {
      final result = await widget.repository.patch(AdminEndpoints.user(_store['owner_id']?.toString() ?? ''), body: {
        'action': 'suspend',
        'reason': reason.text.trim(),
        'days': duration,
      });
      // The API answers what it actually did. A reply that confirms nothing (or says the
      // account was not stopped) is reported as a failure here instead of a success
      // message over an account that is still running.
      final applied = result['banned'] ?? result['ok'];
      if (applied != true) {
        throw Exception(l10n.t('customers.suspendNotApplied'));
      }
      _snack(l10n.t('customers.suspended'));
    });
  }

  Future<void> _unban() async {
    await _run(() async {
      await widget.repository.patch(AdminEndpoints.user(_store['owner_id']?.toString() ?? ''), body: {'action': 'unban'});
      _snack(widget.l10n.t('customers.unbanned'));
    });
  }

  Future<void> _restore() async {
    await _run(() async {
      final result = await widget.repository.post(AdminEndpoints.restore(_store['id']?.toString() ?? ''));
      final applied = result['restored'] ?? result['ok'];
      if (applied != true) {
        throw Exception(widget.l10n.t('stopped.restoreNotApplied'));
      }
      _snack(widget.l10n.t('stopped.restored'));
    });
  }

  Future<void> _archive() async {
    final l10n = widget.l10n;
    final confirmed = await confirmDestructive(
      context,
      title: l10n.t('customers.archiveTitle'),
      message: l10n.t('customers.archiveMessage'),
      confirmLabel: l10n.t('customers.archive'),
      cancelLabel: l10n.t('action.cancel'),
    );
    if (!confirmed) return;
    await _run(() async {
      await widget.repository.patch(AdminEndpoints.user(_store['owner_id']?.toString() ?? ''), body: {'action': 'archive'});
      _snack(l10n.t('customers.archived'));
    });
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
      await widget.onChanged();
    } catch (error) {
      final message = '${widget.l10n.t('common.error')}: ${error.toString().replaceFirst('Exception: ', '')}';
      _snack(message);
      if (mounted) setState(() => _error = message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _snack(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }
}
