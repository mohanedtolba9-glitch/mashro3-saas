/// The devices one customer has signed in from, and blocking one of them.
///
/// Blocking is per device rather than per account: a shared phone, a reseller
/// laptop or an abusive browser can be stopped without taking the merchant's
/// whole account down.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

Future<void> showCustomerDevicesDialog(
  BuildContext context, {
  required AdminRepository repository,
  required L10n l10n,
  required String ownerId,
}) {
  return showDialog<void>(
    context: context,
    builder: (_) => _DevicesDialog(repository: repository, l10n: l10n, ownerId: ownerId),
  );
}

class _DevicesDialog extends StatefulWidget {
  const _DevicesDialog({required this.repository, required this.l10n, required this.ownerId});

  final AdminRepository repository;
  final L10n l10n;
  final String ownerId;

  @override
  State<_DevicesDialog> createState() => _DevicesDialogState();
}

class _DevicesDialogState extends State<_DevicesDialog> {
  List<Map<String, dynamic>> _devices = const [];
  bool _loading = true;
  String? _error;
  String? _busyHash;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final response = await widget.repository.get(AdminEndpoints.userDevices(widget.ownerId));
      final rows = response['devices'];
      if (!mounted) return;
      setState(() {
        _devices = rows is List
            ? rows.whereType<Map>().map((row) => Map<String, dynamic>.from(row)).toList()
            : const [];
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = error.toString();
        _loading = false;
      });
    }
  }

  bool _isBlocked(Map<String, dynamic> device) => device['ban_reason'] != null;

  Future<void> _unblock(Map<String, dynamic> device) async {
    final hash = device['device_hash']?.toString() ?? '';
    if (hash.isEmpty) return;
    setState(() => _busyHash = hash);
    try {
      await widget.repository.patch(
        AdminEndpoints.userDevices(widget.ownerId),
        body: {'action': 'unban', 'device_hash': hash},
      );
      await _load();
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _busyHash = null);
    }
  }

  Future<void> _block(Map<String, dynamic> device) async {
    final l10n = widget.l10n;
    final hash = device['device_hash']?.toString() ?? '';
    if (hash.isEmpty) return;
    final reason = TextEditingController(text: l10n.t('devices.defaultReason'));
    final days = TextEditingController(text: '30');
    var permanent = false;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (dialogContext, setDialog) => AlertDialog(
          title: Text(l10n.t('devices.block')),
          content: SizedBox(
            width: 420,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextField(
                  controller: reason,
                  decoration: InputDecoration(labelText: l10n.t('devices.reason')),
                ),
                const SizedBox(height: Space.md),
                TextField(
                  controller: days,
                  enabled: !permanent,
                  keyboardType: TextInputType.number,
                  decoration: InputDecoration(labelText: l10n.t('devices.days')),
                ),
                const SizedBox(height: Space.sm),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: permanent,
                  title: Text(l10n.t('devices.permanent')),
                  onChanged: (value) => setDialog(() => permanent = value ?? false),
                ),
              ],
            ),
          ),
          actions: [
            SecondaryButton(
              label: l10n.t('action.cancel'),
              onPressed: () => Navigator.of(dialogContext).pop(false),
            ),
            DangerButton(
              label: l10n.t('devices.block'),
              onPressed: () => Navigator.of(dialogContext).pop(true),
            ),
          ],
        ),
      ),
    );
    final count = int.tryParse(days.text.trim());
    final reasonText = reason.text.trim();
    reason.dispose();
    days.dispose();
    if (confirmed != true) return;
    if (reasonText.length < 3 || (!permanent && (count == null || count <= 0 || count > 3650))) {
      setState(() => _error = l10n.t('devices.invalid'));
      return;
    }
    setState(() => _busyHash = hash);
    try {
      await widget.repository.patch(
        AdminEndpoints.userDevices(widget.ownerId),
        body: {
          'action': 'ban',
          'device_hash': hash,
          'reason': reasonText,
          'duration_days': permanent ? null : count,
        },
      );
      await _load();
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _busyHash = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    return AlertDialog(
      title: Text(l10n.t('devices.title')),
      content: SizedBox(
        width: 560,
        height: 400,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(bottom: Space.md),
                child: Text(_error!, style: Type.bodyStrong.copyWith(color: StatusColors.danger)),
              ),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator())
                  : _devices.isEmpty
                      ? EmptyState(
                          title: l10n.t('devices.empty'),
                          hint: l10n.t('devices.emptyHint'),
                          icon: Icons.devices_other,
                        )
                      : ListView.separated(
                          itemCount: _devices.length,
                          separatorBuilder: (_, __) => const Divider(height: 1),
                          itemBuilder: (context, index) {
                            final device = _devices[index];
                            final blocked = _isBlocked(device);
                            final hash = device['device_hash']?.toString() ?? '';
                            return ListTile(
                              contentPadding: EdgeInsets.zero,
                              leading: Icon(
                                blocked ? Icons.phonelink_erase : Icons.devices_other,
                                color: blocked ? StatusColors.danger : null,
                              ),
                              title: Text(
                                device['device_label']?.toString() ?? l10n.t('devices.browserDevice'),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                              subtitle: Text(
                                '${l10n.t('devices.lastSeen')}: '
                                '${formatDateTime(l10n, device['last_seen_at']?.toString())}'
                                '${blocked ? ' · ${l10n.t('devices.blocked')}' : ''}',
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                              ),
                              trailing: _busyHash == hash
                                  ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
                                  : blocked
                                      ? SecondaryButton(
                                          label: l10n.t('devices.unblock'),
                                          onPressed: () => _unblock(device),
                                        )
                                      : DangerButton(
                                          label: l10n.t('devices.block'),
                                          onPressed: () => _block(device),
                                        ),
                            );
                          },
                        ),
            ),
          ],
        ),
      ),
      actions: [
        SecondaryButton(label: l10n.t('action.close'), onPressed: () => Navigator.of(context).pop()),
      ],
    );
  }
}
