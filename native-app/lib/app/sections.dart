/// Navigation model and the page router for the admin shell.
library;

// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import '../data/admin_repository.dart';
import '../i18n/l10n.dart';
import '../ui/components.dart';
import '../screens/acquisition_screen.dart';
import '../screens/assistant_screen.dart';
import '../screens/appearance_screen.dart';
import '../screens/automation_screen.dart';
import 'app_services.dart';
import '../screens/chats_screen.dart';
import '../screens/coupons_screen.dart';
import '../screens/customers_screen.dart';
import '../screens/finance_screen.dart';
import '../screens/notifications_screen.dart';
import '../screens/overview_screen.dart';
import '../screens/requests_screen.dart';
import '../screens/settings_screen.dart';
import '../screens/stopped_accounts_screen.dart';
import '../screens/support_screen.dart';
import '../screens/website_screen.dart';

enum AdminSectionGroup {
  operations('nav.section.operations'),
  customers('nav.section.customers'),
  platform('nav.section.platform');

  const AdminSectionGroup(this.labelKey);
  final String labelKey;
}

enum AdminSection {
  overview('nav.overview', Icons.dashboard_outlined, AdminSectionGroup.operations),
  chats('nav.chats', Icons.forum_outlined, AdminSectionGroup.operations),
  requests('nav.requests', Icons.receipt_long_outlined, AdminSectionGroup.operations),
  notifications('nav.notifications', Icons.notifications_outlined, AdminSectionGroup.operations),
  finance('nav.finance', Icons.insights_outlined, AdminSectionGroup.operations),
  customers('nav.customers', Icons.people_outline, AdminSectionGroup.customers),
  support('nav.support', Icons.support_agent_outlined, AdminSectionGroup.customers),
  stopped('nav.stopped', Icons.pause_circle_outline, AdminSectionGroup.customers),
  acquisition('nav.acquisition', Icons.troubleshoot_outlined, AdminSectionGroup.customers),
  automation('nav.automation', Icons.auto_awesome_outlined, AdminSectionGroup.platform),
  assistant('nav.assistant', Icons.smart_toy_outlined, AdminSectionGroup.platform),
  website('nav.website', Icons.public_outlined, AdminSectionGroup.platform),
  coupons('nav.coupons', Icons.confirmation_number_outlined, AdminSectionGroup.platform),
  appearance('nav.appearance', Icons.palette_outlined, AdminSectionGroup.platform),
  settings('nav.settings', Icons.settings_outlined, AdminSectionGroup.platform);

  const AdminSection(this.labelKey, this.icon, this.group);
  final String labelKey;
  final IconData icon;
  final AdminSectionGroup group;
}

/// Renders the selected section. Each screen owns its own file and layout.
class SectionBody extends StatelessWidget {
  const SectionBody({
    super.key,
    required this.section,
    required this.snapshot,
    required this.l10n,
    required this.onRefresh,
    required this.onLanguageChanged,
    required this.brandId,
    required this.onBrandChanged,
    required this.repository,
    required this.onOpenSection,
    this.version = '',
    this.onCheckUpdates,
    this.onSignOut,
    this.services,
  });

  final AdminSection section;
  final AdminSnapshot snapshot;
  final L10n l10n;
  final Future<void> Function() onRefresh;
  final ValueChanged<String> onLanguageChanged;
  final String brandId;
  final ValueChanged<String> onBrandChanged;
  final AdminRepository repository;
  final ValueChanged<AdminSection> onOpenSection;
  final String version;
  final VoidCallback? onCheckUpdates;
  final VoidCallback? onSignOut;
  final AppServices? services;

  @override
  Widget build(BuildContext context) => switch (section) {
    AdminSection.overview => OverviewScreen(
      snapshot: snapshot,
      l10n: l10n,
      onRefresh: onRefresh,
      onOpenSection: onOpenSection,
    ),
    AdminSection.chats => ChatsScreen(
      snapshot: snapshot,
      l10n: l10n,
      onRefresh: onRefresh,
      repository: repository,
    ),
    AdminSection.finance => FinanceScreen(
      snapshot: snapshot,
      l10n: l10n,
      onRefresh: onRefresh,
      repository: repository,
    ),
    AdminSection.requests => RequestsScreen(
      snapshot: snapshot,
      l10n: l10n,
      onRefresh: onRefresh,
      repository: repository,
    ),
    AdminSection.notifications => NotificationsScreen(
      snapshot: snapshot,
      l10n: l10n,
      onRefresh: onRefresh,
    ),
    AdminSection.customers => CustomersScreen(
      snapshot: snapshot,
      l10n: l10n,
      onRefresh: onRefresh,
      repository: repository,
    ),
    AdminSection.support => SupportScreen(
      snapshot: snapshot,
      l10n: l10n,
      onRefresh: onRefresh,
      repository: repository,
    ),
    AdminSection.stopped => StoppedAccountsScreen(
      snapshot: snapshot,
      l10n: l10n,
      onRefresh: onRefresh,
      repository: repository,
    ),
    AdminSection.automation => AutomationScreen(
      snapshot: snapshot,
      l10n: l10n,
      onRefresh: onRefresh,
      repository: repository,
    ),
    AdminSection.acquisition => AcquisitionScreen(snapshot: snapshot, l10n: l10n, onRefresh: onRefresh),
    AdminSection.assistant => AssistantScreen(snapshot: snapshot, l10n: l10n, repository: repository),
    AdminSection.coupons => CouponsScreen(
      snapshot: snapshot,
      l10n: l10n,
      repository: repository,
    ),
    AdminSection.website => WebsiteScreen(
      snapshot: snapshot,
      l10n: l10n,
      onRefresh: onRefresh,
      repository: repository,
    ),
    AdminSection.appearance => services == null
        ? EmptyState(title: l10n.t('appearance.title'), icon: Icons.palette_outlined)
        : AppearanceScreen(snapshot: snapshot, l10n: l10n, services: services!),
    AdminSection.settings => SettingsScreen(
      snapshot: snapshot,
      l10n: l10n,
      onRefresh: onRefresh,
      repository: repository,
      brandId: brandId,
      onBrandChanged: onBrandChanged,
      onLanguageChanged: onLanguageChanged,
      version: version,
      onCheckUpdates: onCheckUpdates,
      onSignOut: onSignOut,
      services: services,
    ),
  };
}
