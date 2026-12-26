/// The production repository: one place that talks HTTP to the admin API.
library;

import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import 'admin_repository.dart';
import 'store_overview.dart';

class HttpAdminRepository implements AdminRepository {
  HttpAdminRepository({required this.cookie, this.baseUrl = 'https://mashro3-saas.pages.dev'});

  final String cookie;
  final String baseUrl;

  Map<String, String> get _headers => {
    'Accept': 'application/json',
    'Content-Type': 'application/json',
    // On the web the session is an HttpOnly cookie the browser attaches itself: a Cookie header
    // set from Dart is ignored there, and the marker is meaningless to the server.
    if (!kIsWeb) 'Cookie': cookie,
  };

  Future<Map<String, dynamic>> _send(String path, String method, Map<String, dynamic>? body) async {
    final uri = Uri.parse('$baseUrl$path');
    late final http.Response response;
    switch (method) {
      case 'POST':
        response = await http.post(uri, headers: _headers, body: jsonEncode(body ?? const {}));
      case 'PATCH':
        response = await http.patch(uri, headers: _headers, body: jsonEncode(body ?? const {}));
      case 'DELETE':
        response = await http.delete(uri, headers: _headers);
      default:
        response = await http.get(uri, headers: _headers);
    }
    final decoded = response.body.isEmpty
        ? <String, dynamic>{}
        : Map<String, dynamic>.from(jsonDecode(response.body) as Map);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw Exception(decoded['error'] ?? 'HTTP ${response.statusCode}');
    }
    return decoded;
  }

  @override
  Future<Map<String, dynamic>> get(String path) => _send(path, 'GET', null);

  @override
  Future<Map<String, dynamic>> post(String path, {Map<String, dynamic>? body}) => _send(path, 'POST', body);

  @override
  Future<Map<String, dynamic>> patch(String path, {Map<String, dynamic>? body}) => _send(path, 'PATCH', body);

  @override
  String seasonalArtwork(String themeId) => '$baseUrl/seasonal-artwork/$themeId.svg';

  /// The storefront is served from the same origin as the console, so the link
  /// the owner opens is the address this deployment actually answers.
  @override
  String storefront(String slug) => '$baseUrl${storefrontPath(slug)}';

  @override
  Future<Map<String, dynamic>> delete(String path) => _send(path, 'DELETE', null);

  /// Loads every dashboard endpoint in parallel; a failing secondary endpoint
  /// degrades to an empty list instead of blanking the whole screen.
  @override
  Future<AdminSnapshot> load() async {
    Future<Map<String, dynamic>> soft(String path) async {
      try {
        return await get(path);
      } catch (_) {
        return <String, dynamic>{};
      }
    }

    final results = await Future.wait([
      get(AdminEndpoints.stores),
      get(AdminEndpoints.planRequests),
      get(AdminEndpoints.notifications),
      get(AdminEndpoints.devices),
      get(AdminEndpoints.renewals),
      get(AdminEndpoints.finance),
      get(AdminEndpoints.chat),
      get(AdminEndpoints.support),
      get(AdminEndpoints.settings),
      soft(AdminEndpoints.paymentIntents),
      soft(AdminEndpoints.banAppeals),
      soft(AdminEndpoints.stoppedAccounts),
      soft(AdminEndpoints.archivedAccounts),
      soft(AdminEndpoints.insights),
      soft(AdminEndpoints.automation),
      soft(AdminEndpoints.acquisition),
      soft(AdminEndpoints.supportAgents),
      soft(AdminEndpoints.supportRequests),
      soft(AdminEndpoints.supportAudit),
      soft(AdminEndpoints.plans),
      soft(AdminEndpoints.supportTrash),
    ]);

    List<Map<String, dynamic>> list(Map<String, dynamic> source, String key) =>
        (source[key] as List? ?? const []).map((e) => Map<String, dynamic>.from(e as Map)).toList();

    final stores = results[0];
    final planRequests = results[1];
    final notifications = results[2];
    final devices = results[3];
    final renewals = results[4];
    final finance = results[5];
    final chat = results[6];
    final support = results[7];
    final settings = results[8];
    final insights = results[13];
    final automation = results[14];
    final acquisition = results[15];

    return AdminSnapshot(
      stores: list(stores, 'stores'),
      planRequests: list(planRequests, 'requests'),
      paymentIntents: list(results[9], 'payment_intents'),
      renewals: list(renewals, 'requests'),
      notifications: list(notifications, 'notifications'),
      devices: list(devices, 'devices'),
      tickets: list(support, 'tickets'),
      chats: list(chat, 'chats'),
      banAppeals: list(results[10], 'appeals'),
      stoppedAccounts: list(results[11], 'accounts'),
      archivedAccounts: list(results[12], 'archives'),
      healthCustomers: list(insights, 'customers'),
      slaTickets: list(insights, 'sla_tickets'),
      automationRules: list(automation, 'rules'),
      automationEvents: list(automation, 'events'),
      supportAgents: list(results[16], 'agents'),
      supportRequests: list(results[17], 'requests'),
      auditEvents: list(results[18], 'events'),
      trashConversations: list(results[20], 'tickets'),
      trashMessages: list(results[20], 'messages'),
      financeMonthly: list(finance, 'monthly'),
      financeEntries: list(finance, 'entries'),
      adminStats: Map<String, dynamic>.from(stores['stats'] ?? const {}),
      financeSummary: Map<String, dynamic>.from(finance['summary'] ?? const {}),
      automationSummary: Map<String, dynamic>.from(insights['summary'] ?? const {}),
      settings: Map<String, dynamic>.from(settings['settings'] ?? const {}),
      seasonalCatalog: Map<String, dynamic>.from(settings['seasonal_theme_catalog'] ?? const {}),
      acquisition: acquisition,
      plans: list(results[19], 'plans'),
    );
  }
}
