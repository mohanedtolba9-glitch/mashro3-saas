/// Temporary scaffold for a section that has not been ported yet. It keeps the
/// navigation complete while the screens are rebuilt one by one.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../i18n/l10n.dart';
import '../ui/components.dart';

class SectionPlaceholder extends StatelessWidget {
  const SectionPlaceholder({super.key, required this.title, required this.l10n});

  final String title;
  final L10n l10n;

  @override
  Widget build(BuildContext context) => PageScaffold(
    title: title,
    child: AppCard(child: EmptyState(title: l10n.t('common.empty'), hint: l10n.t('common.loading'))),
  );
}
