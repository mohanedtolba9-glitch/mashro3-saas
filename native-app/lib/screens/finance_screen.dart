/// Finance: revenue, expenses and profit, plus the monthly ledger and the
/// recorded entries. Read-only apart from recording an expense.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import '../i18n/dictionary.dart';
import '../i18n/l10n.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

class FinanceScreen extends StatefulWidget {
  const FinanceScreen({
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
  State<FinanceScreen> createState() => _FinanceScreenState();
}

class _FinanceScreenState extends State<FinanceScreen> {
  bool _busy = false;

  num _num(dynamic value) => num.tryParse(value?.toString() ?? '') ?? 0;

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    final summary = widget.snapshot.financeSummary;
    final revenue = _num(summary['revenue']);
    final expenses = _num(summary['expenses']);
    final profit = _num(summary['profit']);
    final margin = revenue == 0 ? 0 : (profit / revenue) * 100;

    return PageScaffold(
      title: l10n.t('finance.title'),
      subtitle: l10n.t('finance.subtitle'),
      onRefresh: widget.onRefresh,
      actions: [
        SecondaryButton(
          label: l10n.t('finance.addExpense'),
          icon: Icons.add,
          onPressed: _busy ? null : _recordExpense,
        ),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          StatGrid(
            children: [
              StatTile(
                label: l10n.t('finance.revenue'),
                value: formatMoney(l10n, revenue),
                hint: _deltaText(l10n, summary['revenue_change_pct']),
                icon: Icons.south_west,
              ),
              StatTile(
                label: l10n.t('finance.expenses'),
                value: formatMoney(l10n, expenses),
                hint: _deltaText(l10n, summary['expense_change_pct']),
                icon: Icons.north_east,
              ),
              StatTile(
                label: l10n.t('finance.profit'),
                value: formatMoney(l10n, profit),
                hint: _deltaText(l10n, summary['profit_change_pct']),
                icon: Icons.account_balance_wallet_outlined,
                tone: profit < 0 ? StatusColors.danger : StatusColors.positive,
              ),
              StatTile(
                label: l10n.t('finance.margin'),
                value: '${margin.toStringAsFixed(1)}%',
                hint: l10n.t('finance.marginHint'),
                icon: Icons.percent,
              ),
            ],
          ),
          const SizedBox(height: Space.xl),
          SectionHeader(title: l10n.t('finance.ledger')),
          _Ledger(months: widget.snapshot.financeMonthly, l10n: l10n, numOf: _num),
          const SizedBox(height: Space.xl),
          SectionHeader(title: l10n.t('finance.entries')),
          _Entries(entries: widget.snapshot.financeEntries, l10n: l10n),
        ],
      ),
    );
  }

  String? _deltaText(L10n l10n, dynamic value) {
    if (value == null) return null;
    final pct = num.tryParse(value.toString());
    if (pct == null) return null;
    final sign = pct > 0 ? '+' : '';
    return l10n.f('finance.change', ['$sign${pct.toStringAsFixed(1)}%']);
  }

  Future<void> _recordExpense() async {
    final amount = TextEditingController();
    final description = TextEditingController();
    final category = ValueNotifier<String>('operations');
    final l10n = widget.l10n;
    final saved = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.t('finance.addExpense')),
        content: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(
                controller: amount,
                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                decoration: InputDecoration(labelText: l10n.t('finance.amount')),
              ),
              const SizedBox(height: Space.md),
              TextField(
                controller: description,
                decoration: InputDecoration(labelText: l10n.t('finance.description')),
              ),
              const SizedBox(height: Space.md),
              ValueListenableBuilder<String>(
                valueListenable: category,
                builder: (context, value, _) => DropdownButtonFormField<String>(
                  initialValue: value,
                  decoration: InputDecoration(labelText: l10n.t('finance.category')),
                  items: [
                    for (final key in const ['operations', 'hosting', 'marketing', 'fees', 'other'])
                      DropdownMenuItem(value: key, child: Text(l10n.t('finance.category.$key'))),
                  ],
                  onChanged: (next) => category.value = next ?? value,
                ),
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
    );
    if (saved != true) return;
    final value = num.tryParse(amount.text.trim());
    if (value == null || value <= 0) return;
    setState(() => _busy = true);
    try {
      await widget.repository.post(AdminEndpoints.finance, body: {
        'type': 'expense',
        'amount_egp': value,
        'description': description.text.trim(),
        'category': category.value,
      });
      await widget.onRefresh();
    } catch (error) {
      // The dialog is already closed at this point, so the failure has to be said here:
      // without this the form closed and the expense silently never appeared.
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${l10n.t('common.error')}: ${error.toString().replaceFirst('Exception: ', '')}')),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }
}

class _Ledger extends StatelessWidget {
  const _Ledger({required this.months, required this.l10n, required this.numOf});

  final List<Map<String, dynamic>> months;
  final L10n l10n;
  final num Function(dynamic) numOf;

  @override
  Widget build(BuildContext context) {
    if (months.isEmpty) {
      return AppCard(child: EmptyState(title: l10n.t('finance.noLedger'), icon: Icons.table_chart_outlined));
    }
    final maxValue = months
        .map((m) => [numOf(m['revenue']), numOf(m['expenses'])].reduce((a, b) => a > b ? a : b))
        .fold<num>(1, (a, b) => a > b ? a : b);
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          for (var i = 0; i < months.length; i++) ...[
            if (i > 0) const Divider(height: 1),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(child: Text(_monthLabel(l10n, months[i]['month']?.toString()), style: Type.bodyStrong)),
                      Text(
                        formatMoney(l10n, numOf(months[i]['revenue']) - numOf(months[i]['expenses'])),
                        style: Type.bodyStrong.copyWith(color: StatusColors.positive),
                      ),
                    ],
                  ),
                  const SizedBox(height: Space.sm),
                  _Bar(label: l10n.t('finance.revenue'), value: numOf(months[i]['revenue']), max: maxValue, l10n: l10n),
                  const SizedBox(height: Space.xs),
                  _Bar(label: l10n.t('finance.expenses'), value: numOf(months[i]['expenses']), max: maxValue, l10n: l10n),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

String _monthLabel(L10n l10n, String? raw) {
  if (raw == null) return '';
  final parsed = DateTime.tryParse('$raw-01');
  if (parsed == null) return raw;
  final months = l10n.isArabic ? kArabicMonths : kEnglishMonths;
  return '${months[parsed.month - 1]} ${parsed.year}';
}

class _Bar extends StatelessWidget {
  const _Bar({required this.label, required this.value, required this.max, required this.l10n});

  final String label;
  final num value;
  final num max;
  final L10n l10n;

  @override
  Widget build(BuildContext context) {
    final ratio = max == 0 ? 0.0 : (value / max).clamp(0.0, 1.0);
    final muted = Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.62);
    return Row(
      children: [
        SizedBox(width: 90, child: Text(label, style: Type.caption.copyWith(color: muted))),
        Expanded(
          child: ClipRRect(
            borderRadius: Radii.chipR,
            child: LinearProgressIndicator(value: ratio.toDouble(), minHeight: 6),
          ),
        ),
        const SizedBox(width: Space.md),
        SizedBox(
          width: 110,
          child: Text(formatMoney(l10n, value), style: Type.caption, textAlign: TextAlign.end),
        ),
      ],
    );
  }
}

const _categoryKeys = {'operations', 'hosting', 'marketing', 'fees', 'other'};

String _categoryLabel(L10n l10n, String? value) {
  if (value == null || value.isEmpty) return l10n.t('finance.categoryLabel.other');
  if (_categoryKeys.contains(value)) return l10n.t('finance.categoryLabel.$value');
  // Older rows store the Arabic label itself; show it as recorded.
  return value;
}

class _Entries extends StatelessWidget {
  const _Entries({required this.entries, required this.l10n});

  final List<Map<String, dynamic>> entries;
  final L10n l10n;

  @override
  Widget build(BuildContext context) {
    if (entries.isEmpty) {
      return AppCard(child: EmptyState(title: l10n.t('finance.noEntries'), icon: Icons.receipt_long_outlined));
    }
    return DataTableCard(
      columns: [
        (label: l10n.t('finance.date'), flex: 2, numeric: false),
        (label: l10n.t('finance.category'), flex: 2, numeric: false),
        (label: l10n.t('finance.description'), flex: 4, numeric: false),
        (label: l10n.t('finance.amount'), flex: 2, numeric: true),
      ],
      rows: [
        for (final entry in entries)
          [
            Text(formatDate(l10n, entry['created_at']?.toString()), style: Type.caption),
            Text(_categoryLabel(l10n, entry['category']?.toString()), style: Type.body),
            Text(entry['description']?.toString() ?? '', style: Type.body, maxLines: 2, overflow: TextOverflow.ellipsis),
            Text(formatMoney(l10n, num.tryParse(entry['amount']?.toString() ?? '') ?? 0), style: Type.mono),
          ],
      ],
    );
  }
}
