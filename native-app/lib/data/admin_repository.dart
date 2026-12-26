/// Data access for the admin app.
///
/// Screens never build URLs: every endpoint lives here as a named constant, so
/// an API rename is a one-line change and the UI cannot drift from the server.
library;

/// One snapshot of everything the dashboard needs, loaded in parallel.
class AdminSnapshot {
  AdminSnapshot({
    this.stores = const [],
    this.planRequests = const [],
    this.paymentIntents = const [],
    this.renewals = const [],
    this.notifications = const [],
    this.devices = const [],
    this.tickets = const [],
    this.chats = const [],
    this.stoppedAccounts = const [],
    this.archivedAccounts = const [],
    this.banAppeals = const [],
    this.supportAgents = const [],
    this.supportRequests = const [],
    this.auditEvents = const [],
    this.trashConversations = const [],
    this.trashMessages = const [],
    this.healthCustomers = const [],
    this.slaTickets = const [],
    this.automationRules = const [],
    this.automationEvents = const [],
    this.financeMonthly = const [],
    this.financeEntries = const [],
    this.adminStats = const {},
    this.financeSummary = const {},
    this.automationSummary = const {},
    this.settings = const {},
    this.acquisition = const {},
    this.plans = const [],
    this.seasonalCatalog = const {},
  });

  final List<Map<String, dynamic>> stores;
  final List<Map<String, dynamic>> planRequests;
  final List<Map<String, dynamic>> paymentIntents;
  final List<Map<String, dynamic>> renewals;
  final List<Map<String, dynamic>> notifications;
  final List<Map<String, dynamic>> devices;
  final List<Map<String, dynamic>> tickets;
  final List<Map<String, dynamic>> chats;
  final List<Map<String, dynamic>> stoppedAccounts;
  final List<Map<String, dynamic>> archivedAccounts;
  final List<Map<String, dynamic>> banAppeals;
  final List<Map<String, dynamic>> supportAgents;
  final List<Map<String, dynamic>> supportRequests;
  final List<Map<String, dynamic>> auditEvents;
  final List<Map<String, dynamic>> trashConversations;
  final List<Map<String, dynamic>> trashMessages;
  final List<Map<String, dynamic>> healthCustomers;
  final List<Map<String, dynamic>> slaTickets;
  final List<Map<String, dynamic>> automationRules;
  final List<Map<String, dynamic>> automationEvents;
  final List<Map<String, dynamic>> financeMonthly;
  final List<Map<String, dynamic>> financeEntries;
  final Map<String, dynamic> adminStats;
  final Map<String, dynamic> financeSummary;
  final Map<String, dynamic> automationSummary;
  final Map<String, dynamic> settings;
  final Map<String, dynamic> acquisition;
  final List<Map<String, dynamic>> plans;

  /// `seasonal_theme_catalog` from the settings endpoint: the seasons the public
  /// site can dress itself in. Empty when an older server does not send it.
  final Map<String, dynamic> seasonalCatalog;

  List<Map<String, dynamic>> get activeStores => stores.where((s) => s['status'] == 'active').toList();
  List<Map<String, dynamic>> get openTickets => tickets.where((t) => t['status'] != 'resolved').toList();
}

abstract class AdminRepository {
  Future<AdminSnapshot> load();

  /// Action endpoint used by approval, restore and destructive flows.
  Future<Map<String, dynamic>> post(String path, {Map<String, dynamic>? body});

  /// Partial update (approve/reject a request, toggle a setting).
  Future<Map<String, dynamic>> patch(String path, {Map<String, dynamic>? body});

  /// Read one endpoint that is not part of the dashboard snapshot.
  Future<Map<String, dynamic>> get(String path);

  /// Removes a platform-level integration (for example the Telegram bot).
  Future<Map<String, dynamic>> delete(String path);

  /// Absolute URL of a season's artwork on the public site.
  String seasonalArtwork(String themeId);

  /// The public address of a store's storefront, built from its stored slug.
  String storefront(String slug);
}

/// Chat endpoints, kept next to the dashboard ones so a rename stays one line.
abstract final class AdminChatEndpoints {
  /// One endpoint carries the whole conversation: reading it, sending a
  /// message, and the per-conversation actions (pin, mute, archive, block,
  /// trash, resolve).
  static String thread(String id) => '/api/admin/chat/${Uri.encodeComponent(id)}';
  static String call(String ticketId) => '/api/admin/support/${Uri.encodeComponent(ticketId)}/call';
}

/// Every admin endpoint the app uses, in one place.
abstract final class AdminEndpoints {
  static const stores = '/api/admin/stores';
  static const planRequests = '/api/admin/plan-requests';
  static const paymentIntents = '/api/admin/payment-intents';
  static const renewals = '/api/admin/renewals';
  static const notifications = '/api/admin/notifications';
  static const devices = '/api/admin/devices';
  static const support = '/api/admin/support';
  static const chat = '/api/admin/chat';
  static const stoppedAccounts = '/api/admin/stopped-accounts';
  static const archivedAccounts = '/api/admin/archived-accounts';
  static const banAppeals = '/api/admin/ban-appeals';
  static const supportAgents = '/api/admin/support/agents';
  static const supportRequests = '/api/admin/support/requests';
  static const supportAudit = '/api/admin/support/audit';
  static const supportTrash = '/api/admin/support-trash';
  static const insights = '/api/admin/insights';
  static const automation = '/api/admin/automation-rules';
  static const finance = '/api/admin/finance';
  static const settings = '/api/admin/settings';
  static const plans = '/api/admin/plans';
  static const acquisition = '/api/admin/acquisition';
  static const ai = '/api/admin/ai';
  static const coupons = '/api/admin/coupons';

  /// One restore action covers archive, ban, suspend and pause.
  static String restore(String storeId) => '/api/admin/archived-accounts/$storeId/restore';

  static String planRequest(String id) => '/api/admin/plan-requests/${Uri.encodeComponent(id)}';
  static String renewal(String id) => '/api/admin/renewals/${Uri.encodeComponent(id)}';
  static String paymentIntent(String id) => '/api/admin/payment-intents/${Uri.encodeComponent(id)}';
  static String store(String id) => '/api/admin/${Uri.encodeComponent(id)}';

  /// One store's file: the facts the list carries plus its newest orders and
  /// products, and the endpoint a plan change is posted to.
  static String storeOverview(String id) => '/api/admin/stores/${Uri.encodeComponent(id)}';
  static String user(String ownerId) => '/api/admin/users/${Uri.encodeComponent(ownerId)}';
  static String userDevices(String ownerId) => '/api/admin/users/${Uri.encodeComponent(ownerId)}/devices';
  static String customerTimeline(String ownerId) =>
      '/api/admin/customers/${Uri.encodeComponent(ownerId)}/timeline';
  static String supportTicket(String id) => '/api/admin/support/${Uri.encodeComponent(id)}';
  static String supportRequest(String id) => '/api/admin/support/requests/${Uri.encodeComponent(id)}';
}
