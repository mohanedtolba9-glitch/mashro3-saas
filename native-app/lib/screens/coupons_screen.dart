/// Coupons: subscription discount codes the admin creates and switches off.
///
/// Codes are created on the platform and redeemed by merchants at checkout, so
/// this screen owns three things only: create a code, see how many times it was
/// used or is currently reserved, and stop or resume it.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

class CouponsScreen extends StatefulWidget {
  const CouponsScreen({super.key, required this.snapshot, required this.l10n, required this.repository});

  final AdminSnapshot snapshot;
  final L10n l10n;
  final AdminRepository repository;

  @override
  State<CouponsScreen> createState() => _CouponsScreenState();
}

class _CouponsScreenState extends State<CouponsScreen> {
  final _codeController = TextEditingController();
  final _percentController = TextEditingController();
  final _usesController = TextEditingController();

  List<Map<String, dynamic>> _coupons = const [];
  bool _loading = true;
  bool _creating = false;
  String? _busyId;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _codeController.dispose();
    _percentController.dispose();
    _usesController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final response = await widget.repository.get(AdminEndpoints.coupons);
      final rows = response['coupons'];
      if (!mounted) return;
      setState(() {
        _coupons = rows is List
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

  int _int(dynamic value) => int.tryParse(value?.toString() ?? '') ?? 0;

  Future<void> _create() async {
    final l10n = widget.l10n;
    final code = _codeController.text.trim().toUpperCase();
    final percent = int.tryParse(_percentController.text.trim()) ?? 0;
    final uses = int.tryParse(_usesController.text.trim()) ?? 0;
    if (code.isEmpty || percent <= 0 || percent > 100 || uses <= 0) {
      setState(() => _error = l10n.t('coupons.invalid'));
      return;
    }
    setState(() {
      _creating = true;
      _error = null;
    });
    try {
      await widget.repository.post(
        AdminEndpoints.coupons,
        body: {'code': code, 'discount_percent': percent, 'max_uses': uses},
      );
      _codeController.clear();
      _percentController.clear();
      _usesController.clear();
      await _load();
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _creating = false);
    }
  }

  Future<void> _toggle(Map<String, dynamic> coupon, bool active) async {
    final id = coupon['id']?.toString() ?? '';
    if (id.isEmpty) return;
    setState(() => _busyId = id);
    try {
      await widget.repository.patch(AdminEndpoints.coupons, body: {'id': id, 'is_active': active});
      await _load();
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error.toString());
    } finally {
      if (mounted) setState(() => _busyId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    return PageScaffold(
      title: l10n.t('coupons.title'),
      subtitle: l10n.t('coupons.subtitle'),
      onRefresh: _load,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: Space.md),
              child: AppCard(
                danger: true,
                child: Text(_error!, style: Type.bodyStrong.copyWith(color: StatusColors.danger)),
              ),
            ),
          AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SectionHeader(title: l10n.t('coupons.create'), description: l10n.t('coupons.createHint')),
                const SizedBox(height: Space.md),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      flex: 3,
                      child: TextField(
                        controller: _codeController,
                        enabled: !_creating,
                        textCapitalization: TextCapitalization.characters,
                        decoration: InputDecoration(labelText: l10n.t('coupons.code')),
                      ),
                    ),
                    const SizedBox(width: Space.md),
                    Expanded(
                      flex: 2,
                      child: TextField(
                        controller: _percentController,
                        enabled: !_creating,
                        keyboardType: TextInputType.number,
                        decoration: InputDecoration(labelText: l10n.t('coupons.percent')),
                      ),
                    ),
                    const SizedBox(width: Space.md),
                    Expanded(
                      flex: 2,
                      child: TextField(
                        controller: _usesController,
                        enabled: !_creating,
                        keyboardType: TextInputType.number,
                        decoration: InputDecoration(labelText: l10n.t('coupons.maxUses')),
                      ),
                    ),
                    const SizedBox(width: Space.md),
                    Padding(
                      padding: const EdgeInsets.only(top: Space.xs),
                      child: PrimaryButton(
                        label: _creating ? l10n.t('coupons.creating') : l10n.t('coupons.createAction'),
                        icon: Icons.add,
                        onPressed: _creating ? null : _create,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: Space.md),
          if (_loading)
            const AppCard(child: LoadingState())
          else
            DataTableCard(
              columns: [
                (label: l10n.t('coupons.code'), flex: 3, numeric: false),
                (label: l10n.t('coupons.percent'), flex: 2, numeric: true),
                (label: l10n.t('coupons.usage'), flex: 3, numeric: true),
                (label: l10n.t('coupons.expires'), flex: 3, numeric: false),
                (label: l10n.t('coupons.active'), flex: 2, numeric: false),
              ],
              empty: AppCard(
                child: EmptyState(
                  title: l10n.t('coupons.empty'),
                  hint: l10n.t('coupons.emptyHint'),
                  icon: Icons.confirmation_number_outlined,
                ),
              ),
              rows: [
                for (final coupon in _coupons)
                  [
                    Text(
                      (coupon['code'] ?? '').toString(),
                      style: Type.bodyStrong,
                    ),
                    Text('${_int(coupon['discount_percent'])}%', style: Type.mono),
                    Text(
                      '${_int(coupon['used_count'])} / ${_int(coupon['max_uses'])}'
                      '${_int(coupon['reserved_count']) > 0 ? ' · ${l10n.f('coupons.reserved', [_int(coupon['reserved_count'])])}' : ''}',
                      style: Type.mono,
                    ),
                    Text(
                      coupon['expires_at'] == null || coupon['expires_at'].toString().isEmpty
                          ? l10n.t('coupons.noExpiry')
                          : formatDate(l10n, coupon['expires_at'].toString()),
                      style: Type.caption,
                    ),
                    Switch(
                      value: coupon['is_active'] == 1 || coupon['is_active'] == true || coupon['is_active'] == '1',
                      onChanged: _busyId == coupon['id']?.toString()
                          ? null
                          : (value) => _toggle(coupon, value),
                    ),
                  ],
              ],
            ),
        ],
      ),
    );
  }
}
