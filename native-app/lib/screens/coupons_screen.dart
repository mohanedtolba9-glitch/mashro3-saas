/// Coupons: subscription discount codes the admin creates, corrects and removes.
///
/// Codes are created on the platform and redeemed by merchants at checkout, so
/// this screen owns four things: create a code, see how many times it was used
/// or is currently reserved, correct a code after it exists (the percentage, the
/// number of uses, the end date, the active switch) and delete one.
///
/// A correction matters most for the personal codes: a code made for one
/// customer with the default 100 uses is a code that can be spent a hundred
/// times until someone can cut it down to one.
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

  Future<void> _create() async {
    final l10n = widget.l10n;
    final code = _codeController.text.trim().toUpperCase();
    final percent = int.tryParse(_percentController.text.trim()) ?? 0;
    final uses = int.tryParse(_usesController.text.trim()) ?? 0;
    if (code.isEmpty || percent <= 0 || percent > 99 || uses <= 0) {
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

  /// Opens the correction sheet for one code and writes whatever comes back.
  /// The dialog only collects values; the write, the reload and the error stay
  /// here so a refused edit lands in the same place as every other failure.
  Future<void> _edit(Map<String, dynamic> coupon) async {
    final id = coupon['id']?.toString() ?? '';
    if (id.isEmpty) return;
    final result = await showDialog<CouponEditResult>(
      context: context,
      builder: (context) => CouponEditDialog(coupon: coupon, l10n: widget.l10n),
    );
    if (result == null || !mounted) return;
    setState(() {
      _busyId = id;
      _error = null;
    });
    try {
      if (result.delete) {
        await widget.repository.delete('${AdminEndpoints.coupons}?id=${Uri.encodeComponent(id)}&force=1');
      } else {
        await widget.repository.patch(AdminEndpoints.coupons, body: {
          'id': id,
          'discount_percent': result.discountPercent,
          'max_uses': result.maxUses,
          'expires_at': result.expiresAt,
          'is_active': result.active,
        });
      }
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
              minWidth: 760,
              columns: [
                (label: l10n.t('coupons.code'), flex: 3, numeric: false),
                (label: l10n.t('coupons.percent'), flex: 2, numeric: true),
                (label: l10n.t('coupons.usage'), flex: 3, numeric: true),
                (label: l10n.t('coupons.expires'), flex: 3, numeric: false),
                (label: l10n.t('coupons.active'), flex: 2, numeric: false),
                (label: l10n.t('coupons.actions'), flex: 2, numeric: false),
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
                    Text('${couponInt(coupon['discount_percent'])}%', style: Type.mono),
                    Text(
                      '${couponInt(coupon['used_count'])} / ${couponInt(coupon['max_uses'])}'
                      '${couponInt(coupon['reserved_count']) > 0 ? ' · ${l10n.f('coupons.reserved', [couponInt(coupon['reserved_count'])])}' : ''}',
                      // The counts are Latin digits around a slash. Inside an Arabic row the
                      // bidi algorithm flips them, so "0 / 1" was read as "1 / 0" - the
                      // opposite of what the column means. Numbers keep their own order.
                      textDirection: TextDirection.ltr,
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
                    Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: TextButton.icon(
                        onPressed: _busyId == coupon['id']?.toString() ? null : () => _edit(coupon),
                        icon: const Icon(Icons.edit_outlined, size: Sizes.iconSm),
                        label: Text(l10n.t('coupons.edit')),
                      ),
                    ),
                  ],
              ],
            ),
        ],
      ),
    );
  }
}

/// A whole number out of a JSON value that may arrive as an int or a string.
int couponInt(dynamic value) => int.tryParse(value?.toString() ?? '') ?? 0;

/// A coupon row's end date. Rows carry epoch milliseconds; a stored ISO string
/// is read the same way so an older row still shows the right day.
DateTime? couponDate(dynamic raw) {
  if (raw == null) return null;
  final text = raw.toString().trim();
  if (text.isEmpty) return null;
  final numeric = int.tryParse(text);
  if (numeric != null) {
    return DateTime.fromMillisecondsSinceEpoch(text.length >= 12 ? numeric : numeric * 1000);
  }
  return DateTime.tryParse(text.replaceFirst(' ', 'T'));
}

/// What the correction sheet returns: either the four values to write, or a
/// confirmed deletion. `expiresAt` is null when the code should never expire.
class CouponEditResult {
  const CouponEditResult.save({
    required this.discountPercent,
    required this.maxUses,
    required this.expiresAt,
    required this.active,
  }) : delete = false;

  const CouponEditResult.remove()
      : delete = true,
        discountPercent = 0,
        maxUses = 0,
        expiresAt = null,
        active = false;

  final bool delete;
  final int discountPercent;
  final int maxUses;
  final int? expiresAt;
  final bool active;
}

/// The correction sheet: percentage, use limit, end date and the active switch,
/// with the delete action behind its own confirmation.
class CouponEditDialog extends StatefulWidget {
  const CouponEditDialog({super.key, required this.coupon, required this.l10n});

  final Map<String, dynamic> coupon;
  final L10n l10n;

  @override
  State<CouponEditDialog> createState() => _CouponEditDialogState();
}

class _CouponEditDialogState extends State<CouponEditDialog> {
  late final TextEditingController _percentController;
  late final TextEditingController _usesController;
  late final TextEditingController _expiryController;
  late bool _active;
  String? _problem;

  String get _code => (widget.coupon['code'] ?? '').toString();

  @override
  void initState() {
    super.initState();
    _percentController = TextEditingController(text: couponInt(widget.coupon['discount_percent']).toString());
    _usesController = TextEditingController(text: couponInt(widget.coupon['max_uses']).toString());
    final expiry = couponDate(widget.coupon['expires_at']);
    _expiryController = TextEditingController(text: expiry == null ? '' : _dayText(expiry));
    _active = widget.coupon['is_active'] == 1 || widget.coupon['is_active'] == true || widget.coupon['is_active'] == '1';
  }

  @override
  void dispose() {
    _percentController.dispose();
    _usesController.dispose();
    _expiryController.dispose();
    super.dispose();
  }

  static String _dayText(DateTime date) =>
      '${date.year.toString().padLeft(4, '0')}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';

  /// The end date the merchant will actually meet: the last second of the chosen
  /// day, so a code set to end today still works all of today.
  int? _expiryStamp() {
    final text = _expiryController.text.trim();
    if (text.isEmpty) return null;
    final match = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(text);
    if (match == null) return null;
    final year = int.parse(match.group(1)!);
    final month = int.parse(match.group(2)!);
    final day = int.parse(match.group(3)!);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    final date = DateTime(year, month, day);
    if (date.year != year || date.month != month || date.day != day) return null;
    return DateTime(year, month, day, 23, 59, 59).millisecondsSinceEpoch;
  }

  void _save() {
    final l10n = widget.l10n;
    final percent = int.tryParse(_percentController.text.trim());
    final uses = int.tryParse(_usesController.text.trim());
    if (percent == null || percent < 1 || percent > 99 || uses == null || uses < 1 || uses > 1000000) {
      setState(() => _problem = l10n.t('coupons.editInvalid'));
      return;
    }
    final expiryText = _expiryController.text.trim();
    final expiresAt = _expiryStamp();
    if (expiryText.isNotEmpty && expiresAt == null) {
      setState(() => _problem = l10n.t('coupons.expiryInvalid'));
      return;
    }
    Navigator.of(context).pop(CouponEditResult.save(
      discountPercent: percent,
      maxUses: uses,
      expiresAt: expiresAt,
      active: _active,
    ));
  }

  Future<void> _delete() async {
    final l10n = widget.l10n;
    final uses = couponInt(widget.coupon['used_count']) + couponInt(widget.coupon['reserved_count']);
    final confirmed = await confirmDestructive(
      context,
      title: l10n.t('coupons.deleteTitle'),
      message: l10n.f('coupons.deleteMessage', [_code]),
      confirmLabel: l10n.t('coupons.deleteAction'),
      cancelLabel: l10n.t('common.cancel'),
      consequence: uses > 0 ? l10n.f('coupons.deleteConsequence', [uses]) : null,
    );
    if (!confirmed || !mounted) return;
    Navigator.of(context).pop(const CouponEditResult.remove());
  }

  @override
  Widget build(BuildContext context) {
    final l10n = widget.l10n;
    return AlertDialog(
      title: Text(l10n.f('coupons.editTitle', [_code])),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: Sizes.dialogMaxWidth),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(l10n.t('coupons.editHint'), style: Type.caption),
              const SizedBox(height: Space.md),
              TextField(
                controller: _percentController,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(labelText: l10n.t('coupons.percent')),
              ),
              const SizedBox(height: Space.md),
              TextField(
                controller: _usesController,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(
                  labelText: l10n.t('coupons.maxUses'),
                  helperText: l10n.f('coupons.usageNow', [couponInt(widget.coupon['used_count'])]),
                ),
              ),
              const SizedBox(height: Space.md),
              TextField(
                controller: _expiryController,
                textDirection: TextDirection.ltr,
                decoration: InputDecoration(
                  labelText: l10n.t('coupons.expiryDate'),
                  hintText: '2027-01-31',
                  helperText: l10n.t('coupons.expiryHint'),
                  suffixIcon: IconButton(
                    tooltip: l10n.t('coupons.clearExpiry'),
                    icon: const Icon(Icons.event_busy_outlined, size: Sizes.iconSm),
                    onPressed: () => setState(() => _expiryController.text = ''),
                  ),
                ),
              ),
              const SizedBox(height: Space.sm),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                value: _active,
                onChanged: (value) => setState(() => _active = value),
                title: Text(l10n.t('coupons.active'), style: Type.body),
                subtitle: Text(l10n.t('coupons.activeHint'), style: Type.caption),
              ),
              if (_problem != null) ...[
                const SizedBox(height: Space.sm),
                Text(_problem!, style: Type.caption.copyWith(color: StatusColors.danger)),
              ],
            ],
          ),
        ),
      ),
      actionsPadding: const EdgeInsets.fromLTRB(Space.lg, 0, Space.lg, Space.lg),
      actions: [
        DangerButton(label: l10n.t('coupons.deleteAction'), icon: Icons.delete_outline, onPressed: _delete),
        SecondaryButton(label: l10n.t('common.cancel'), onPressed: () => Navigator.of(context).pop()),
        PrimaryButton(label: l10n.t('coupons.saveAction'), icon: Icons.check, onPressed: _save),
      ],
    );
  }
}
