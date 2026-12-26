/// Automation: the health summary, the automation rules and what they did.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

class AutomationScreen extends StatefulWidget {
  const AutomationScreen({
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
  State<AutomationScreen> createState() => _AutomationScreenState();
}

class _AutomationScreenState extends State<AutomationScreen> {
  String? _busyRule;

  num _num(dynamic value) => num.tryParse(value?.toString() ?? '') ?? 0;

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    final summary = widget.snapshot.automationSummary;
    return PageScaffold(
      title: l10n.t('automation.title'),
      subtitle: l10n.t('automation.subtitle'),
      onRefresh: widget.onRefresh,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          StatGrid(
            children: [
              StatTile(
                label: l10n.t('automation.mrr'),
                value: formatMoney(l10n, _num(summary['estimated_mrr'])),
                icon: Icons.trending_up,
              ),
              StatTile(
                label: l10n.t('automation.expiring'),
                value: formatCount(l10n, _num(summary['expiring_30d'])),
                icon: Icons.event_busy_outlined,
                tone: _num(summary['expiring_30d']) > 0 ? StatusColors.warning : null,
              ),
              StatTile(
                label: l10n.t('automation.churn'),
                value: formatCount(l10n, _num(summary['churn_risk'])),
                icon: Icons.person_off_outlined,
              ),
              StatTile(
                label: l10n.t('automation.highRisk'),
                value: formatCount(l10n, _num(summary['high_risk'])),
                icon: Icons.warning_amber_outlined,
                tone: _num(summary['high_risk']) > 0 ? StatusColors.danger : null,
              ),
            ],
          ),
          const SizedBox(height: Space.xl),
          SectionHeader(title: l10n.t('automation.rules')),
          if (widget.snapshot.automationRules.isEmpty)
            AppCard(child: EmptyState(title: l10n.t('automation.noRules'), icon: Icons.auto_awesome_outlined))
          else
            AppCard(
              padding: EdgeInsets.zero,
              child: Column(
                children: [
                  for (var i = 0; i < widget.snapshot.automationRules.length; i++) ...[
                    if (i > 0) const Divider(height: 1),
                    _RuleRow(
                      rule: widget.snapshot.automationRules[i],
                      l10n: l10n,
                      busy: _busyRule != null,
                      onToggle: (value) => _toggle(widget.snapshot.automationRules[i], value),
                    ),
                  ],
                ],
              ),
            ),
          const SizedBox(height: Space.xl),
          SectionHeader(title: l10n.t('automation.atRisk')),
          _AtRisk(customers: widget.snapshot.healthCustomers, l10n: l10n),
          const SizedBox(height: Space.xl),
          SectionHeader(title: l10n.t('automation.sla')),
          _SlaTable(tickets: widget.snapshot.slaTickets, l10n: l10n),
          const SizedBox(height: Space.xl),
          SectionHeader(title: l10n.t('automation.events')),
          _Events(events: widget.snapshot.automationEvents, l10n: l10n),
        ],
      ),
    );
  }

  Future<void> _toggle(Map<String, dynamic> rule, bool enabled) async {
    setState(() => _busyRule = (rule['rule_key'] ?? rule['key'])?.toString());
    try {
      await widget.repository.patch(AdminEndpoints.automation, body: {
        'rule_key': rule['rule_key'] ?? rule['key'],
        'enabled': enabled ? 1 : 0,
      });
      await widget.onRefresh();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${widget.l10n.t('common.error')}: ${error.toString().replaceFirst('Exception: ', '')}')),
      );
    } finally {
      if (mounted) setState(() => _busyRule = null);
    }
  }
}

class _RuleRow extends StatelessWidget {
  const _RuleRow({required this.rule, required this.l10n, required this.onToggle, required this.busy});

  final Map<String, dynamic> rule;
  final L10n l10n;
  final ValueChanged<bool> onToggle;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final enabled = rule['enabled'] == 1 || rule['enabled'] == true || rule['enabled'] == '1';
    final key = (rule['rule_key'] ?? rule['key'])?.toString() ?? '';
    final label = kRuleKeys.contains(key) ? l10n.t('automation.rule.$key') : (rule['label']?.toString() ?? key);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.sm),
      child: Row(
        children: [
          Expanded(child: Text(label, style: Type.body)),
          StatusPill(
            label: l10n.t(enabled ? 'automation.on' : 'automation.off'),
            tone: enabled ? StatusColors.positive : StatusColors.neutral,
          ),
          const SizedBox(width: Space.md),
          Switch(value: enabled, onChanged: busy ? null : onToggle),
        ],
      ),
    );
  }
}

const kRuleKeys = {'auto_reply', 'sla_alert', 'renewal_reminder'};

class _AtRisk extends StatelessWidget {
  const _AtRisk({required this.customers, required this.l10n});

  final List<Map<String, dynamic>> customers;
  final L10n l10n;

  @override
  Widget build(BuildContext context) {
    if (customers.isEmpty) {
      return AppCard(child: EmptyState(title: l10n.t('automation.noRisk'), icon: Icons.check_circle_outline));
    }
    return DataTableCard(
      columns: [
        (label: l10n.t('automation.store'), flex: 3, numeric: false),
        (label: l10n.t('automation.health'), flex: 2, numeric: true),
        (label: l10n.t('automation.expiry'), flex: 2, numeric: true),
        (label: l10n.t('automation.revenue30'), flex: 2, numeric: true),
      ],
      rows: [
        for (final customer in customers)
          [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(customer['store_name']?.toString() ?? '', style: Type.bodyStrong),
                MetaRow(parts: [customer['owner_email']?.toString()]),
              ],
            ),
            Text(formatCount(l10n, num.tryParse('${customer['health_score'] ?? 0}') ?? 0), style: Type.mono),
            Text(
              l10n.f('automation.days', [formatCount(l10n, num.tryParse('${customer['days_to_expiry'] ?? 0}') ?? 0)]),
              style: Type.mono,
            ),
            Text(formatMoney(l10n, num.tryParse('${customer['orders_revenue_30d'] ?? 0}') ?? 0), style: Type.mono),
          ],
      ],
    );
  }
}

class _SlaTable extends StatelessWidget {
  const _SlaTable({required this.tickets, required this.l10n});

  final List<Map<String, dynamic>> tickets;
  final L10n l10n;

  @override
  Widget build(BuildContext context) {
    if (tickets.isEmpty) {
      return AppCard(child: EmptyState(title: l10n.t('automation.noSla'), icon: Icons.timer_off_outlined));
    }
    return DataTableCard(
      columns: [
        (label: l10n.t('support.tickets'), flex: 4, numeric: false),
        (label: l10n.t('automation.waited'), flex: 2, numeric: true),
        (label: l10n.t('automation.target'), flex: 2, numeric: true),
        (label: l10n.t('customers.column.status'), flex: 2, numeric: false),
      ],
      rows: [
        for (final ticket in tickets)
          [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(ticket['subject']?.toString() ?? '', style: Type.bodyStrong, maxLines: 1, overflow: TextOverflow.ellipsis),
                MetaRow(parts: [ticket['store_name']?.toString()]),
              ],
            ),
            Text(
              l10n.f('automation.minutes', [formatCount(l10n, num.tryParse('${ticket['response_minutes'] ?? 0}') ?? 0)]),
              style: Type.mono,
            ),
            Text(
              l10n.f('automation.minutes', [formatCount(l10n, num.tryParse('${ticket['sla_minutes'] ?? 0}') ?? 0)]),
              style: Type.mono,
            ),
            StatusPill(
              label: l10n.t(ticket['sla_breached'] == 1 ? 'automation.overdue' : 'automation.onTime'),
              tone: ticket['sla_breached'] == 1 ? StatusColors.danger : StatusColors.positive,
            ),
          ],
      ],
    );
  }
}

class _Events extends StatelessWidget {
  const _Events({required this.events, required this.l10n});

  final List<Map<String, dynamic>> events;
  final L10n l10n;

  @override
  Widget build(BuildContext context) {
    if (events.isEmpty) {
      return AppCard(child: EmptyState(title: l10n.t('automation.noEvents'), icon: Icons.history));
    }
    return DataTableCard(
      columns: [
        (label: l10n.t('automation.eventWhen'), flex: 3, numeric: false),
        (label: l10n.t('automation.eventAction'), flex: 3, numeric: false),
        (label: l10n.t('automation.eventTarget'), flex: 3, numeric: false),
      ],
      rows: [
        for (final event in events)
          [
            Text(formatDateTime(l10n, event['created_at']?.toString()), style: Type.caption),
            Text(event['action']?.toString() ?? '', style: Type.body),
            Text('${event['entity_type'] ?? ''} · ${event['entity_id'] ?? ''}', style: Type.caption),
          ],
      ],
    );
  }
}
