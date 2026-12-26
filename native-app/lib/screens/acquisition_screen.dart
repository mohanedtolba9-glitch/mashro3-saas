/// Acquisition: how visitors become merchants.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../ui/components.dart';
import '../ui/tokens.dart';

class AcquisitionScreen extends StatelessWidget {
  const AcquisitionScreen({super.key, required this.snapshot, required this.l10n, required this.onRefresh});

  final AdminSnapshot snapshot;
  final L10n l10n;
  final Future<void> Function() onRefresh;

  num _num(dynamic value) => num.tryParse(value?.toString() ?? '') ?? 0;

  @override
  Widget build(BuildContext context) {
    final data = snapshot.acquisition;
    final funnel = Map<String, dynamic>.from(data['funnel'] ?? const {});
    final visitors = _num(funnel['visitors']);
    final signups = _num(funnel['signups']);
    final conversion = visitors == 0 ? 0.0 : (signups / visitors) * 100;
    final daily = (data['daily'] as List? ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    final sources = (data['sources'] as List? ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    final pages = (data['pages'] as List? ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();

    return PageScaffold(
      title: l10n.t('acquisition.title'),
      subtitle: l10n.t('acquisition.subtitle'),
      onRefresh: onRefresh,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          StatGrid(
            children: [
              StatTile(label: l10n.t('acquisition.visitors'), value: formatCount(l10n, visitors), icon: Icons.groups_outlined),
              StatTile(
                label: l10n.t('acquisition.signupViews'),
                value: formatCount(l10n, _num(funnel['signup_views'])),
                icon: Icons.visibility_outlined,
              ),
              StatTile(
                label: l10n.t('acquisition.signups'),
                value: formatCount(l10n, signups),
                icon: Icons.person_add_alt_1_outlined,
                tone: StatusColors.positive,
              ),
              StatTile(
                label: l10n.t('acquisition.conversion'),
                value: '${conversion.toStringAsFixed(1)}%',
                icon: Icons.percent,
              ),
            ],
          ),
          const SizedBox(height: Space.xl),
          SectionHeader(title: l10n.t('acquisition.daily')),
          daily.isEmpty
              ? AppCard(child: EmptyState(title: l10n.t('acquisition.noData'), icon: Icons.show_chart))
              : DataTableCard(
                  columns: [
                    (label: l10n.t('acquisition.day'), flex: 3, numeric: false),
                    (label: l10n.t('acquisition.visitors'), flex: 2, numeric: true),
                    (label: l10n.t('acquisition.signups'), flex: 2, numeric: true),
                  ],
                  rows: [
                    for (final row in daily)
                      [
                        Text(formatDate(l10n, row['day']?.toString()), style: Type.body),
                        Text(formatCount(l10n, _num(row['visitors'])), style: Type.mono),
                        Text(formatCount(l10n, _num(row['signups'])), style: Type.mono),
                      ],
                  ],
                ),
          const SizedBox(height: Space.xl),
          SectionHeader(title: l10n.t('acquisition.sources')),
          sources.isEmpty
              ? AppCard(child: EmptyState(title: l10n.t('acquisition.noData'), icon: Icons.hub_outlined))
              : DataTableCard(
                  columns: [
                    (label: l10n.t('acquisition.source'), flex: 3, numeric: false),
                    (label: l10n.t('acquisition.visitors'), flex: 2, numeric: true),
                    (label: l10n.t('acquisition.signups'), flex: 2, numeric: true),
                  ],
                  rows: [
                    for (final row in sources)
                      [
                        Text('${row['source'] ?? ''} · ${row['medium'] ?? ''}', style: Type.body),
                        Text(formatCount(l10n, _num(row['visitors'])), style: Type.mono),
                        Text(formatCount(l10n, _num(row['signups'])), style: Type.mono),
                      ],
                  ],
                ),
          if (pages.isNotEmpty) ...[
            const SizedBox(height: Space.xl),
            SectionHeader(title: l10n.t('acquisition.pages')),
            DataTableCard(
              columns: [
                (label: l10n.t('acquisition.page'), flex: 4, numeric: false),
                (label: l10n.t('acquisition.visitors'), flex: 2, numeric: true),
                (label: l10n.t('acquisition.signups'), flex: 2, numeric: true),
              ],
              rows: [
                for (final row in pages)
                  [
                    Text(row['page_path']?.toString() ?? '', style: Type.body),
                    Text(formatCount(l10n, _num(row['visitors'])), style: Type.mono),
                    Text(formatCount(l10n, _num(row['signups'])), style: Type.mono),
                  ],
              ],
            ),
          ],
        ],
      ),
    );
  }
}
