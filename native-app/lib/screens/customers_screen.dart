/// Customer accounts: every store with its status, plan and subscription, and
/// the customer file behind a row - the store link, the owner, the counts, the
/// newest orders and products, the plan change and the account actions.
///
/// The row is the target: clicking anywhere on it opens the file, so the owner
/// reads one store in one place instead of hunting for the right icon.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../data/admin_repository.dart';
import '../data/store_overview.dart';
import 'customer_devices_dialog.dart';
import 'customer_timeline_dialog.dart';
import '../i18n/l10n.dart';
import '../ui/brand.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

/// The width the six-column table needs before it stops scrolling sideways.
const double _tableMinWidth = 860;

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
      final status = storeStatus(store);
      final matchesFilter = switch (_filter) {
        'active' => status == 'active',
        'paused' => status == 'paused',
        'suspended' => status == 'suspended',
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
              for (final key in const ['all', 'active', 'paused', 'suspended'])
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
            LayoutBuilder(
              builder: (context, constraints) {
                // The table needs 860 logical pixels for six columns. Below that
                // it scrolled sideways, and on a 360px phone it opened on the
                // right edge with the store names and emails cut off at the
                // left. Narrow windows get the same facts as stacked cards.
                if (constraints.maxWidth < _tableMinWidth) {
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      for (final store in rows)
                        Padding(
                          padding: Space.betweenCards,
                          child: _CustomerCard(
                            store: store,
                            l10n: l10n,
                            onTap: () => _openDetail(store),
                          ),
                        ),
                    ],
                  );
                }
                return DataTableCard(
                  minWidth: _tableMinWidth,
                  onRowTap: (index) => _openDetail(rows[index]),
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
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(store['name']?.toString() ?? '', style: Type.bodyStrong),
                            MetaRow(parts: [storefrontPath(store['slug']?.toString() ?? '')]),
                          ],
                        ),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(store['owner_name']?.toString() ?? '', style: Type.body),
                            MetaRow(parts: [store['owner_email']?.toString()]),
                          ],
                        ),
                        Text(planName(l10n, store['plan']?.toString()), style: Type.body),
                        StatusPill(
                          label: _statusLabel(l10n, storeStatus(store)),
                          tone: _statusTone(storeStatus(store)),
                        ),
                        Text(formatCount(l10n, num.tryParse('${store['orders_count'] ?? 0}') ?? 0), style: Type.mono),
                        Text(formatDate(l10n, store['subscription_ends_at']?.toString()), style: Type.caption),
                      ],
                  ],
                );
              },
            ),
        ],
      ),
    );
  }

  Future<void> _openDetail(Map<String, dynamic> store) async {
    await showDialog<void>(
      context: context,
      builder: (context) => _StoreFileDialog(
        store: store,
        l10n: widget.l10n,
        repository: widget.repository,
        plans: widget.snapshot.plans,
        onChanged: widget.onRefresh,
      ),
    );
  }
}

/// One store as a card, for windows too narrow to hold the table: the store and
/// its public link, the owner and the email, then the plan, the order count and
/// the subscription end as labelled facts. The whole card is the target, the
/// same as a table row.
class _CustomerCard extends StatelessWidget {
  const _CustomerCard({required this.store, required this.l10n, required this.onTap});

  final Map<String, dynamic> store;
  final L10n l10n;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final brand = Theme.of(context).extension<Brand>()!;
    final status = storeStatus(store);
    final name = (store['name']?.toString() ?? '').trim();
    final owner = (store['owner_name']?.toString() ?? '').trim();
    return AppCard(
      onTap: onTap,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(name.isEmpty ? l10n.t('common.unknown') : name, style: Type.subtitle),
                    const SizedBox(height: Space.xs),
                    MetaRow(parts: [storefrontPath(store['slug']?.toString() ?? '')]),
                  ],
                ),
              ),
              const SizedBox(width: Space.sm),
              StatusPill(label: _statusLabel(l10n, status), tone: _statusTone(status)),
            ],
          ),
          const SizedBox(height: Space.md),
          Divider(height: 1, thickness: 1, color: brand.hairline),
          const SizedBox(height: Space.md),
          Text(owner.isEmpty ? l10n.t('common.unknown') : owner, style: Type.bodyStrong),
          MetaRow(parts: [store['owner_email']?.toString()]),
          const SizedBox(height: Space.md),
          Wrap(
            spacing: Space.lg,
            runSpacing: Space.sm,
            children: [
              _CardFact(
                label: l10n.t('customers.column.plan'),
                value: planName(l10n, store['plan']?.toString()),
              ),
              _CardFact(
                label: l10n.t('customers.column.orders'),
                value: formatCount(l10n, num.tryParse('${store['orders_count'] ?? 0}') ?? 0),
              ),
              _CardFact(
                label: l10n.t('customers.column.expiry'),
                value: formatDate(l10n, store['subscription_ends_at']?.toString()),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// One labelled fact inside a customer card. The label sits above the value so
/// a narrow card keeps reading as a set of fields instead of a run of text.
class _CardFact extends StatelessWidget {
  const _CardFact({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.6);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(label, style: Type.label.copyWith(color: muted)),
        const SizedBox(height: Space.xs),
        Text(value, style: Type.bodyStrong),
      ],
    );
  }
}

String _statusLabel(L10n l10n, String? status) => switch (status) {
  'active' => l10n.t('status.active'),
  'suspended' => l10n.t('status.suspended'),
  'paused' => l10n.t('status.paused'),
  'archived' => l10n.t('status.archived'),
  'expired' => l10n.t('status.expired'),
  _ => (status ?? '').isEmpty ? l10n.t('common.unknown') : status!,
};

Color _statusTone(String? status) => switch (status) {
  'active' => StatusColors.positive,
  'suspended' => StatusColors.danger,
  'paused' => StatusColors.warning,
  'archived' => StatusColors.neutral,
  'expired' => StatusColors.warning,
  _ => StatusColors.neutral,
};

String _orderStatusLabel(L10n l10n, String? status) {
  final key = 'customers.orderStatus.${(status ?? '').trim().toLowerCase()}';
  final label = l10n.t(key);
  return label == key ? (status ?? '') : label;
}

/// One store, opened. The facts come from the row the list already had, and the
/// file refreshes itself from the store's own endpoint so the newest orders, the
/// newest products and a plan change are never a reload behind.
class _StoreFileDialog extends StatefulWidget {
  const _StoreFileDialog({
    required this.store,
    required this.l10n,
    required this.repository,
    required this.plans,
    required this.onChanged,
  });

  final Map<String, dynamic> store;
  final L10n l10n;
  final AdminRepository repository;
  final List<Map<String, dynamic>> plans;
  final Future<void> Function() onChanged;

  @override
  State<_StoreFileDialog> createState() => _StoreFileDialogState();
}

class _StoreFileDialogState extends State<_StoreFileDialog> {
  late Map<String, dynamic> _store = widget.store;
  List<Map<String, dynamic>> _orders = const [];
  List<Map<String, dynamic>> _products = const [];
  bool _busy = false;
  bool _loading = true;
  String? _error;

  /// The list answers `store_id`; the file answers the same key. Reading both
  /// keeps an older response usable instead of pointing an action at no store.
  String get _storeId => (_store['store_id'] ?? _store['id'] ?? '').toString();

  String get _slug => (_store['slug'] ?? '').toString().trim();

  String get _link => widget.repository.storefront(_slug);

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (_storeId.isEmpty) {
      setState(() => _loading = false);
      return;
    }
    try {
      final response = await widget.repository.get(AdminEndpoints.storeOverview(_storeId));
      if (!mounted) return;
      final store = response['store'];
      setState(() {
        if (store is Map) _store = Map<String, dynamic>.from(store);
        _orders = _rows(response['orders']);
        _products = _rows(response['products']);
        _loading = false;
        _error = null;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = error.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  List<Map<String, dynamic>> _rows(Object? value) => value is List
      ? value.whereType<Map>().map((row) => Map<String, dynamic>.from(row)).toList()
      : const [];

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    final brand = Theme.of(context).extension<Brand>()!;
    final status = storeStatus(_store);
    final name = (_store['name'] ?? '').toString();
    return Dialog(
      insetPadding: const EdgeInsets.all(Space.lg),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: 900,
          maxHeight: MediaQuery.of(context).size.height * 0.92,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(Space.lg, Space.lg, Space.sm, Space.md),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(name.isEmpty ? l10n.t('customers.file') : name, style: Type.title),
                        const SizedBox(height: Space.xs),
                        MetaRow(parts: [
                          _slug.isEmpty ? null : storefrontPath(_slug),
                          planName(l10n, _store['plan']?.toString()),
                          (_store['owner_email'] ?? '').toString(),
                        ]),
                      ],
                    ),
                  ),
                  const SizedBox(width: Space.md),
                  StatusPill(label: _statusLabel(l10n, status), tone: _statusTone(status)),
                  const SizedBox(width: Space.xs),
                  IconButton(
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close, size: Sizes.iconMd),
                    tooltip: l10n.t('action.close'),
                  ),
                ],
              ),
            ),
            Divider(height: 1, color: brand.hairline),
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(Space.lg),
                child: LayoutBuilder(
                  builder: (context, constraints) {
                    final wide = constraints.maxWidth >= 720;
                    final facts = _facts(l10n);
                    final activity = _activity(l10n);
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (wide)
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(child: facts),
                              const SizedBox(width: Space.xl),
                              Expanded(child: activity),
                            ],
                          )
                        else ...[
                          activity,
                          const SizedBox(height: Space.lg),
                          facts,
                        ],
                        const SizedBox(height: Space.lg),
                        _danger(l10n),
                      ],
                    );
                  },
                ),
              ),
            ),
            Divider(height: 1, color: brand.hairline),
            Padding(
              padding: const EdgeInsets.all(Space.md),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  SecondaryButton(label: l10n.t('action.close'), onPressed: () => Navigator.of(context).pop()),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _sectionTitle(String text) => Padding(
    padding: const EdgeInsets.only(bottom: Space.xs),
    child: Text(text, style: Type.label.copyWith(color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.72))),
  );

  Widget _facts(L10n l10n) {
    final status = storeStatus(_store);
    final banReason = (_store['ban_reason'] ?? '').toString().trim();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _sectionTitle(l10n.t('customers.ownerSection')),
        _FactRow(label: l10n.t('customers.owner'), value: (_store['owner_name'] ?? '').toString().trim().isEmpty ? l10n.t('common.none') : _store['owner_name'].toString()),
        _FactRow(label: l10n.t('login.email'), value: (_store['owner_email'] ?? '').toString().trim().isEmpty ? l10n.t('common.none') : _store['owner_email'].toString()),
        _FactRow(label: l10n.t('customers.phone'), value: _phone(l10n)),
        const SizedBox(height: Space.md),
        _sectionTitle(l10n.t('customers.storeSection')),
        _FactRow(label: l10n.t('customers.productsCount'), value: formatCount(l10n, num.tryParse('${_store['products_count'] ?? 0}') ?? 0)),
        _FactRow(label: l10n.t('customers.ordersCount'), value: formatCount(l10n, num.tryParse('${_store['orders_count'] ?? 0}') ?? 0)),
        _FactRow(label: l10n.t('customers.newOrders'), value: formatCount(l10n, num.tryParse('${_store['new_orders_count'] ?? 0}') ?? 0)),
        _FactRow(label: l10n.t('customers.lastActivity'), value: _activityLabel(l10n)),
        _FactRow(label: l10n.t('customers.created'), value: formatDateTime(l10n, _store['created_at']?.toString())),
        const SizedBox(height: Space.md),
        _sectionTitle(l10n.t('customers.subscriptionSection')),
        _FactRow(label: l10n.t('customers.plan'), value: planName(l10n, _store['plan']?.toString())),
        _FactRow(label: l10n.t('customers.status'), value: _statusLabel(l10n, status), tone: _statusTone(status)),
        _FactRow(label: l10n.t('customers.started'), value: formatDate(l10n, _store['subscription_started_at']?.toString())),
        _FactRow(label: l10n.t('customers.subscriptionEnd'), value: formatDate(l10n, _store['subscription_ends_at']?.toString())),
        _FactRow(
          label: l10n.t('customers.cycle'),
          value: _billingLabel(l10n),
        ),
        if (banReason.isNotEmpty) _FactRow(label: l10n.t('stopped.reason.ban'), value: banReason, tone: StatusColors.danger),
      ],
    );
  }

  /// How this store pays. The platform sells a tier once, so a store that carries
  /// no recurring amount and no end date is a one-time purchase and is said that
  /// way - the stored `subscription_cycle` still reads `monthly` from the older
  /// model, and printing it would describe a payment that does not exist. A row
  /// that really does carry a monthly or yearly amount keeps that wording.
  String _billingLabel(L10n l10n) {
    final ends = parseMoment(_store['subscription_ends_at']?.toString());
    final monthly = num.tryParse('${_store['monthly_price_egp'] ?? 0}') ?? 0;
    if (ends != null && monthly > 0) {
      return l10n.t(_store['subscription_cycle'] == 'yearly' ? 'customers.cycle.yearly' : 'customers.cycle.monthly');
    }
    return l10n.t(_store['plan'] == 'free' ? 'customers.cycle.free' : 'customers.cycle.oneTime');
  }

  String _activityLabel(L10n l10n) {
    final at = lastActivityAt(_store);
    if (at == null) return l10n.t('customers.noActivity');
    final kind = lastActivityKind(_store) == 'product' ? 'customers.lastActivityProduct' : 'customers.lastActivityOrder';
    return '${formatDateTime(l10n, at)} · ${l10n.t(kind)}';
  }

  Widget _activity(L10n l10n) {
    final brand = Theme.of(context).extension<Brand>()!;
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.62);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (_slug.isNotEmpty) ...[
          Container(
            padding: const EdgeInsets.all(Space.md),
            decoration: BoxDecoration(
              color: brand.panelRaised,
              borderRadius: Radii.controlR,
              border: Border.all(color: brand.hairline),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(l10n.t('customers.storeLink'), style: Type.label.copyWith(color: muted)),
                const SizedBox(height: Space.xs),
                Directionality(
                  textDirection: TextDirection.ltr,
                  child: Text(_link, style: Type.bodyStrong, maxLines: 2, overflow: TextOverflow.ellipsis),
                ),
                const SizedBox(height: Space.sm),
                Wrap(
                  spacing: Space.sm,
                  runSpacing: Space.sm,
                  children: [
                    SecondaryButton(label: l10n.t('customers.copyLink'), icon: Icons.link, onPressed: _copyLink),
                    PrimaryButton(label: l10n.t('customers.openStore'), icon: Icons.open_in_new, onPressed: _openStore),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: Space.md),
        ],
        _sectionTitle(l10n.t('customers.actions')),
        Wrap(
          spacing: Space.sm,
          runSpacing: Space.sm,
          children: [
            PrimaryButton(
              label: l10n.t('customers.changePlan'),
              icon: Icons.swap_horiz,
              onPressed: _busy ? null : _changePlan,
            ),
            SecondaryButton(
              label: l10n.t('customers.editTerm'),
              icon: Icons.event_repeat,
              onPressed: _busy ? null : _editTerm,
            ),
            if (storeStatus(_store) == 'active')
              SecondaryButton(
                label: l10n.t('customers.suspend'),
                icon: Icons.pause_circle_outline,
                onPressed: _busy ? null : _suspend,
              )
            else
              SecondaryButton(
                label: l10n.t('customers.restore'),
                icon: Icons.restore,
                onPressed: _busy ? null : _restore,
              ),
            if (storeStatus(_store) == 'suspended' || storeStatus(_store) == 'archived')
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
                ownerId: (_store['owner_id'] ?? '').toString(),
              ),
            ),
            SecondaryButton(
              label: l10n.t('customers.timeline'),
              icon: Icons.timeline,
              onPressed: () => showCustomerTimelineDialog(
                context,
                repository: widget.repository,
                l10n: l10n,
                ownerId: (_store['owner_id'] ?? '').toString(),
              ),
            ),
          ],
        ),
        const SizedBox(height: Space.lg),
        if (_loading) const LinearProgressIndicator(minHeight: 2),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.only(bottom: Space.sm),
            child: Container(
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
          ),
        _sectionTitle(l10n.t('customers.recentOrders')),
        if (_orders.isEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: Space.sm),
            child: Text(l10n.t('customers.noOrders'), style: Type.caption.copyWith(color: muted)),
          )
        else
          for (final order in _orders)
            _ItemRow(
              title: _orderTitle(l10n, order),
              subtitle: (order['customer_name'] ?? '').toString(),
              meta: [
                formatDateTime(l10n, order['created_at']?.toString()),
                _orderStatusLabel(l10n, order['status']?.toString()),
                formatMoney(l10n, num.tryParse('${order['total'] ?? 0}') ?? 0),
              ],
            ),
        const SizedBox(height: Space.md),
        _sectionTitle(l10n.t('customers.recentProducts')),
        if (_products.isEmpty)
          Text(l10n.t('customers.noProducts'), style: Type.caption.copyWith(color: muted))
        else
          for (final product in _products)
            _ItemRow(
              title: (product['name'] ?? '').toString(),
              meta: [
                formatMoney(l10n, num.tryParse('${product['price'] ?? 0}') ?? 0),
                '${l10n.t('customers.stock')}: ${formatCount(l10n, num.tryParse('${product['stock'] ?? 0}') ?? 0)}',
                formatDate(l10n, product['created_at']?.toString()),
              ],
            ),
      ],
    );
  }

  String _orderTitle(L10n l10n, Map<String, dynamic> order) {
    final number = (order['order_number'] ?? '').toString().trim();
    final id = (order['id'] ?? '').toString();
    final label = number.isNotEmpty && number != '0' ? number : (id.length > 8 ? id.substring(0, 8) : id);
    return label.isEmpty ? l10n.t('customers.recentOrders') : '#$label';
  }

  Widget _danger(L10n l10n) {
    return Container(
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
            label: l10n.t('customers.archiveRemove'),
            icon: Icons.archive_outlined,
            onPressed: _busy || storeStatus(_store) == 'archived' ? null : _archive,
          ),
        ],
      ),
    );
  }

  /// The contact number is optional at sign-up, so an empty one is said out loud
  /// instead of leaving a labelled row with nothing beside it.
  String _phone(L10n l10n) {
    final value = (_store['phone'] ?? '').toString().trim();
    return value.isEmpty ? l10n.t('customers.phoneMissing') : value;
  }

  Future<void> _copyLink() async {
    await Clipboard.setData(ClipboardData(text: _link));
    _snack(widget.l10n.t('customers.linkCopied'));
  }

  Future<void> _openStore() async {
    final l10n = widget.l10n;
    var opened = false;
    final uri = Uri.tryParse(_link);
    if (uri != null) {
      try {
        opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
      } catch (_) {
        opened = false;
      }
    }
    if (!opened) _snack(l10n.t('customers.openStoreFailed'));
  }

  /// Moves the store to another plan now. The list behind the file refreshes with
  /// it, so the row and the file can never show two different plans.
  Future<void> _changePlan() async {
    final l10n = widget.l10n;
    final brand = Theme.of(context).extension<Brand>()!;
    final current = (_store['plan'] ?? '').toString();
    const options = ['free', 'starter', 'pro', 'business'];
    var selected = current;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialog) => AlertDialog(
          title: Text(l10n.t('customers.changePlanTitle')),
          content: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(l10n.t('customers.changePlanHint'), style: Type.caption),
                  const SizedBox(height: Space.md),
                  for (final code in options)
                    InkWell(
                      onTap: () => setDialog(() => selected = code),
                      borderRadius: Radii.controlR,
                      child: Container(
                        margin: const EdgeInsets.only(bottom: Space.sm),
                        padding: const EdgeInsets.all(Space.md),
                        decoration: BoxDecoration(
                          borderRadius: Radii.controlR,
                          color: selected == code ? brand.accent.withValues(alpha: 0.10) : Colors.transparent,
                          border: Border.all(
                            color: selected == code ? brand.accent : brand.hairline,
                            width: selected == code ? 1.4 : 1,
                          ),
                        ),
                        child: Row(
                          children: [
                            Icon(
                              selected == code ? Icons.radio_button_checked : Icons.radio_button_unchecked,
                              size: Sizes.iconSm,
                              color: selected == code ? brand.accent : Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.55),
                            ),
                            const SizedBox(width: Space.sm),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(planName(l10n, code), style: Type.bodyStrong),
                                  if (_planPrice(l10n, code).isNotEmpty)
                                    Text(_planPrice(l10n, code), style: Type.caption),
                                ],
                              ),
                            ),
                            if (code == current)
                              StatusPill(label: l10n.t('customers.changePlanCurrent'), tone: StatusColors.neutral),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
          actions: [
            SecondaryButton(label: l10n.t('action.cancel'), onPressed: () => Navigator.of(context).pop(false)),
            const SizedBox(width: Space.sm),
            PrimaryButton(
              label: l10n.t('customers.changePlanConfirm'),
              onPressed: selected == current ? null : () => Navigator.of(context).pop(true),
            ),
          ],
        ),
      ),
    );
    if (confirmed != true || selected == current || selected.isEmpty) return;
    final target = selected;
    final done = await _run(() async {
      await widget.repository.post(AdminEndpoints.storeOverview(_storeId), body: {'plan': target});
    });
    if (!done) return;
    _snack(l10n.f('customers.changePlanDone', [planName(l10n, target)]));
    await _load();
  }

  String _planPrice(L10n l10n, String code) {
    if (code == 'free') return '';
    Map<String, dynamic>? row;
    for (final plan in widget.plans) {
      if ((plan['code'] ?? '').toString() == code) {
        row = plan;
        break;
      }
    }
    final oneTime = num.tryParse('${row?['one_time_price'] ?? 0}') ?? 0;
    final monthly = num.tryParse('${row?['monthly_price'] ?? 0}') ?? 0;
    final amount = oneTime > 0 ? oneTime : monthly;
    if (amount <= 0) return l10n.t('common.none');
    return '${formatMoney(l10n, amount)} · ${l10n.t('customers.oneTime')}';
  }

  Future<void> _editTerm() async {
    final l10n = widget.l10n;
    final start = parseMoment(_store['subscription_started_at']?.toString()) ?? DateTime.now();
    var cycle = _store['subscription_cycle'] == 'yearly' ? 'yearly' : 'monthly';
    final startDate = DateTime(start.year, start.month, start.day);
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
      await widget.repository.patch(AdminEndpoints.store(_storeId), body: {
        'subscription_started_at': startDate.millisecondsSinceEpoch,
        'subscription_ends_at': DateTime(end.year, end.month, end.day, 23, 59, 59).millisecondsSinceEpoch,
        'subscription_cycle': cycle,
        'reactivate': true,
      });
      _snack(l10n.t('customers.termSaved'));
    });
    await _load();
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
      final result = await widget.repository.patch(AdminEndpoints.user((_store['owner_id'] ?? '').toString()), body: {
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
    await _load();
  }

  Future<void> _unban() async {
    await _run(() async {
      await widget.repository.patch(AdminEndpoints.user((_store['owner_id'] ?? '').toString()), body: {'action': 'unban'});
      _snack(widget.l10n.t('customers.unbanned'));
    });
    await _load();
  }

  Future<void> _restore() async {
    await _run(() async {
      final result = await widget.repository.post(AdminEndpoints.restore(_storeId));
      final applied = result['restored'] ?? result['ok'];
      if (applied != true) {
        throw Exception(widget.l10n.t('stopped.restoreNotApplied'));
      }
      _snack(widget.l10n.t('stopped.restored'));
    });
    await _load();
  }

  Future<void> _archive() async {
    final l10n = widget.l10n;
    final confirmed = await confirmDestructive(
      context,
      title: l10n.t('customers.archiveTitle'),
      message: l10n.t('customers.archiveMessage'),
      confirmLabel: l10n.t('customers.archiveRemove'),
      cancelLabel: l10n.t('action.cancel'),
    );
    if (!confirmed) return;
    await _run(() async {
      await widget.repository.patch(AdminEndpoints.user((_store['owner_id'] ?? '').toString()), body: {'action': 'archive'});
      _snack(l10n.t('customers.archived'));
    });
    if (mounted) Navigator.of(context).pop();
  }

  Future<bool> _run(Future<void> Function() action) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    var ok = false;
    try {
      await action();
      await widget.onChanged();
      ok = true;
    } catch (error) {
      _snack('${widget.l10n.t('common.error')}: ${error.toString().replaceFirst('Exception: ', '')}');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    return ok;
  }

  void _snack(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }
}

/// A label and its value that stack instead of squeezing when the file is opened
/// on a phone, so a long email is never cut off beside a label column.
class _FactRow extends StatelessWidget {
  const _FactRow({required this.label, required this.value, this.tone});

  final String label;
  final String value;
  final Color? tone;

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.62);
    final labelText = Text(label, style: Type.caption.copyWith(color: muted));
    final valueText = Text(value, style: Type.body.copyWith(color: tone));
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: Space.xs),
      child: LayoutBuilder(
        builder: (context, constraints) {
          if (constraints.maxWidth < 380) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [labelText, const SizedBox(height: 2), valueText],
            );
          }
          return Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SizedBox(width: 132, child: labelText),
              const SizedBox(width: Space.md),
              Expanded(child: valueText),
            ],
          );
        },
      ),
    );
  }
}

/// One line of a short list: a title, an optional second line, and facts that
/// keep their own direction (a date beside a Latin email never reorders).
class _ItemRow extends StatelessWidget {
  const _ItemRow({required this.title, this.subtitle, required this.meta});

  final String title;
  final String? subtitle;
  final List<String?> meta;

  @override
  Widget build(BuildContext context) {
    final brand = Theme.of(context).extension<Brand>()!;
    return Container(
      padding: const EdgeInsets.symmetric(vertical: Space.sm),
      decoration: BoxDecoration(border: Border(bottom: BorderSide(color: brand.hairline))),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: Type.bodyStrong, maxLines: 1, overflow: TextOverflow.ellipsis),
          if (subtitle != null && subtitle!.trim().isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text(subtitle!, style: Type.caption, maxLines: 1, overflow: TextOverflow.ellipsis),
            ),
          const SizedBox(height: 2),
          MetaRow(parts: meta, maxLines: 2),
        ],
      ),
    );
  }
}
