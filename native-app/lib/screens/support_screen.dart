/// Support: the ticket queue, SLA breaches, the support team and the audit
/// trail. Blocking a ticket is destructive and sits behind a confirmation.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../ui/components.dart';
import 'support_call_dialog.dart';
import '../ui/tokens.dart';

class SupportScreen extends StatefulWidget {
  const SupportScreen({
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
  State<SupportScreen> createState() => _SupportScreenState();
}

class _SupportScreenState extends State<SupportScreen> {
  bool _showResolved = false;
  String? _busyId;

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    final tickets = widget.snapshot.tickets
        .where((t) => _showResolved ? t['status'] == 'resolved' : t['status'] != 'resolved')
        .toList();
    final breached = widget.snapshot.slaTickets
        .where((t) => t['sla_breached'] == 1 || t['sla_breached'] == true)
        .toList();

    return PageScaffold(
      title: l10n.t('support.title'),
      subtitle: l10n.t('support.subtitle'),
      onRefresh: widget.onRefresh,
      actions: [
        SecondaryButton(
          label: l10n.t('support.addAgent'),
          icon: Icons.person_add_alt,
          onPressed: _busyId != null ? null : _addAgent,
        ),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SectionHeader(
            title: l10n.t('support.tickets'),
            actions: [
              ChoiceChip(
                label: Text(l10n.t(_showResolved ? 'support.showOpen' : 'support.showResolved')),
                selected: false,
                showCheckmark: false,
                onSelected: (_) => setState(() => _showResolved = !_showResolved),
              ),
            ],
          ),
          if (tickets.isEmpty)
            AppCard(
              child: EmptyState(
                title: l10n.t(_showResolved ? 'support.noResolved' : 'support.noOpen'),
                icon: Icons.check_circle_outline,
              ),
            )
          else
            AppCard(
              padding: EdgeInsets.zero,
              child: Column(
                children: [
                  for (var i = 0; i < tickets.length; i++) ...[
                    if (i > 0) const Divider(height: 1),
                    _TicketRow(
                      ticket: tickets[i],
                      l10n: l10n,
                      busy: _busyId != null,
                      onResolve: () => _resolve(tickets[i]),
                      onBlock: () => _block(tickets[i]),
                      onCall: (video) => _call(tickets[i], video: video),
                    ),
                  ],
                ],
              ),
            ),
          const SizedBox(height: Space.xl),
          SectionHeader(title: l10n.t('support.sla')),
          if (breached.isEmpty)
            AppCard(child: EmptyState(title: l10n.t('support.noSla'), icon: Icons.timer_off_outlined))
          else
            AppCard(
              padding: EdgeInsets.zero,
              child: Column(
                children: [
                  for (var i = 0; i < breached.length; i++) ...[
                    if (i > 0) const Divider(height: 1),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(breached[i]['subject']?.toString() ?? '', style: Type.bodyStrong),
                                Text(
                                  breached[i]['store_name']?.toString() ?? '',
                                  style: Type.caption.copyWith(
                                    color: Theme.of(context).colorScheme.onSurface.withValues(alpha: 0.6),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          StatusPill(
                            label: l10n.f('support.waited', [
                              formatCount(l10n, num.tryParse('${breached[i]['response_minutes'] ?? 0}') ?? 0),
                            ]),
                            tone: StatusColors.danger,
                          ),
                        ],
                      ),
                    ),
                  ],
                ],
              ),
            ),
          const SizedBox(height: Space.xl),
          SectionHeader(title: l10n.t('support.team')),
          _Agents(agents: widget.snapshot.supportAgents, l10n: l10n),
          const SizedBox(height: Space.xl),
          SectionHeader(title: l10n.t('support.approvals')),
          _Approvals(
            requests: widget.snapshot.supportRequests,
            l10n: l10n,
            onDecide: (id, decision) => _decideSupportRequest(id, decision),
          ),
          const SizedBox(height: Space.xl),
          SectionHeader(title: l10n.t('support.audit')),
          _Audit(events: widget.snapshot.auditEvents, l10n: l10n),
        ],
      ),
    );
  }

  Future<void> _addAgent() async {
    final l10n = widget.l10n;
    final name = TextEditingController();
    final email = TextEditingController();
    final password = TextEditingController();
    final saved = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.t('support.addAgentTitle')),
        content: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(controller: name, decoration: InputDecoration(labelText: l10n.t('support.agentName'))),
              const SizedBox(height: Space.md),
              TextField(
                controller: email,
                keyboardType: TextInputType.emailAddress,
                decoration: InputDecoration(labelText: l10n.t('login.email')),
              ),
              const SizedBox(height: Space.md),
              TextField(
                controller: password,
                obscureText: true,
                decoration: InputDecoration(
                  labelText: l10n.t('login.password'),
                  helperText: l10n.t('support.agentPasswordHint'),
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
    if (name.text.trim().isEmpty || email.text.trim().isEmpty || password.text.length < 10) return;
    try {
      await widget.repository.post(AdminEndpoints.supportAgents, body: {
        'name': name.text.trim(),
        'email': email.text.trim(),
        'password': password.text,
      });
      await widget.onRefresh();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(l10n.t('support.agentCreated'))));
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${l10n.t('common.error')}: ${error.toString().replaceFirst('Exception: ', '')}')),
      );
    }
  }

  Future<void> _call(Map<String, dynamic> ticket, {required bool video}) async {
    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (context) => SupportCallDialog(
        ticketId: ticket['id'].toString(),
        l10n: widget.l10n,
        repository: widget.repository,
        mediaType: video ? 'video' : 'audio',
      ),
    );
  }

  Future<void> _resolve(Map<String, dynamic> ticket) async {
    await _patch(AdminEndpoints.supportTicket(ticket['id'].toString()), {'status': 'resolved'});
  }

  Future<void> _block(Map<String, dynamic> ticket) async {
    final l10n = widget.l10n;
    final confirmed = await confirmDestructive(
      context,
      title: l10n.t('support.blockTitle'),
      message: l10n.t('support.blockMessage'),
      consequence: l10n.t('support.blockConsequence'),
      confirmLabel: l10n.t('support.blockConfirm'),
      cancelLabel: l10n.t('action.cancel'),
    );
    if (!confirmed) return;
    await _patch(AdminEndpoints.supportTicket(ticket['id'].toString()), {'blocked': true});
  }

  Future<void> _decideSupportRequest(String id, String decision) async {
    final l10n = widget.l10n;
    final reason = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l10n.t(decision == 'approved' ? 'support.confirmApprove' : 'support.confirmReject')),
        content: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
          child: TextField(
            controller: reason,
            minLines: 1,
            maxLines: 3,
            decoration: InputDecoration(labelText: l10n.t('support.decisionReason')),
          ),
        ),
        actions: [
          SecondaryButton(label: l10n.t('action.cancel'), onPressed: () => Navigator.of(context).pop(false)),
          const SizedBox(width: Space.sm),
          PrimaryButton(label: l10n.t('action.confirm'), onPressed: () => Navigator.of(context).pop(true)),
        ],
      ),
    );
    if (confirmed != true) return;
    await _patch(AdminEndpoints.supportRequest(id), {'decision': decision, 'reason': reason.text.trim()});
  }

  Future<void> _patch(String path, Map<String, dynamic> body) async {
    setState(() => _busyId = path);
    try {
      await widget.repository.patch(path, body: body);
      await widget.onRefresh();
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

class _TicketRow extends StatelessWidget {
  const _TicketRow({
    required this.ticket,
    required this.l10n,
    required this.onResolve,
    required this.onBlock,
    required this.onCall,
    required this.busy,
  });

  final Map<String, dynamic> ticket;
  final L10n l10n;
  final VoidCallback onResolve;
  final VoidCallback onBlock;
  final ValueChanged<bool> onCall;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final urgent = ticket['priority'] == 'urgent' || ticket['priority'] == 'high';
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
                        ticket['subject']?.toString() ?? '',
                        style: Type.bodyStrong,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    if (urgent) ...[
                      const SizedBox(width: Space.sm),
                      StatusPill(label: l10n.t('support.urgent'), tone: StatusColors.danger),
                    ],
                  ],
                ),
                const SizedBox(height: 2),
                MetaRow(parts: [
                  ticket['store_name']?.toString(),
                  ticket['owner_email']?.toString(),
                  formatDate(l10n, ticket['created_at']?.toString()),
                ]),
              ],
            ),
          ),
          const SizedBox(width: Space.md),
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              SecondaryButton(label: l10n.t('support.resolve'), onPressed: busy ? null : onResolve),
              const SizedBox(width: Space.sm),
              IconButton(
                tooltip: l10n.t('chats.voiceCall'),
                onPressed: busy ? null : () => onCall(false),
                icon: const Icon(Icons.call_outlined),
              ),
              IconButton(
                tooltip: l10n.t('chats.videoCall'),
                onPressed: busy ? null : () => onCall(true),
                icon: const Icon(Icons.videocam_outlined),
              ),
              PopupMenuButton<String>(
                tooltip: l10n.t('action.more'),
                onSelected: (value) {
                  if (value == 'block') onBlock();
                },
                itemBuilder: (context) => [
                  PopupMenuItem(value: 'block', child: Text(l10n.t('support.block'))),
                ],
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Agents extends StatelessWidget {
  const _Agents({required this.agents, required this.l10n});

  final List<Map<String, dynamic>> agents;
  final L10n l10n;

  @override
  Widget build(BuildContext context) {
    if (agents.isEmpty) {
      return AppCard(child: EmptyState(title: l10n.t('support.noAgents'), icon: Icons.group_outlined));
    }
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          for (var i = 0; i < agents.length; i++) ...[
            if (i > 0) const Divider(height: 1),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
              child: Row(
                children: [
                  Expanded(child: Text(agents[i]['name']?.toString() ?? '', style: Type.bodyStrong)),
                  Expanded(child: Text(agents[i]['email']?.toString() ?? '', style: Type.caption)),
                  StatusPill(
                    label: l10n.t(agents[i]['is_active'] == 1 ? 'status.active' : 'status.paused'),
                    tone: agents[i]['is_active'] == 1 ? StatusColors.positive : StatusColors.neutral,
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

class _Approvals extends StatelessWidget {
  const _Approvals({required this.requests, required this.l10n, required this.onDecide});

  final List<Map<String, dynamic>> requests;
  final L10n l10n;
  final void Function(String id, String decision) onDecide;

  @override
  Widget build(BuildContext context) {
    if (requests.isEmpty) {
      return AppCard(child: EmptyState(title: l10n.t('support.noApprovals'), icon: Icons.verified_outlined));
    }
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          for (var i = 0; i < requests.length; i++) ...[
            if (i > 0) const Divider(height: 1),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${requests[i]['store_name'] ?? ''} · ${l10n.t('support.request.${requests[i]['request_type'] ?? 'suspend'}')}',
                          style: Type.bodyStrong,
                        ),
                        MetaRow(parts: [
                          requests[i]['reason']?.toString(),
                          requests[i]['requested_by_email']?.toString(),
                        ]),
                      ],
                    ),
                  ),
                  PrimaryButton(
                    label: l10n.t('action.approve'),
                    onPressed: () => onDecide(requests[i]['id'].toString(), 'approved'),
                  ),
                  const SizedBox(width: Space.sm),
                  SecondaryButton(
                    label: l10n.t('action.reject'),
                    onPressed: () => onDecide(requests[i]['id'].toString(), 'rejected'),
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

class _Audit extends StatelessWidget {
  const _Audit({required this.events, required this.l10n});

  final List<Map<String, dynamic>> events;
  final L10n l10n;

  @override
  Widget build(BuildContext context) {
    if (events.isEmpty) {
      return AppCard(child: EmptyState(title: l10n.t('support.noAudit'), icon: Icons.history));
    }
    return DataTableCard(
      columns: [
        (label: l10n.t('support.auditWhen'), flex: 3, numeric: false),
        (label: l10n.t('support.auditActor'), flex: 3, numeric: false),
        (label: l10n.t('support.auditAction'), flex: 4, numeric: false),
      ],
      rows: [
        for (final event in events)
          [
            Text(formatDateTime(l10n, event['created_at']?.toString()), style: Type.caption),
            Text(event['agent_email']?.toString() ?? '', style: Type.caption),
            Text(_actionLabel(l10n, event['action']?.toString()), style: Type.body),
          ],
      ],
    );
  }

  String _actionLabel(L10n l10n, String? action) => switch (action) {
    'suspend_store' => l10n.t('support.action.suspendStore'),
    'approve_plan_change' => l10n.t('support.action.approvePlan'),
    'restore_store' => l10n.t('support.action.restoreStore'),
    _ => action ?? l10n.t('common.unknown'),
  };
}
