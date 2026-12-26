/// The store file: facts the console derives from a row instead of reading from
/// one column, so the list and the file can never disagree about a store.
library;

/// A moment as the platform stores it, in milliseconds.
///
/// Two writers produce these: the app stores epoch milliseconds, SQLite stores
/// `YYYY-MM-DD HH:MM:SS` in UTC. They are compared as moments and never as
/// strings, and a bare SQL timestamp is read as UTC the way the server reads it,
/// so a product added this morning cannot look older than an order from
/// yesterday.
int _momentMs(String? raw) {
  final text = (raw ?? '').trim();
  if (text.isEmpty) return 0;
  final numeric = int.tryParse(text);
  if (numeric != null) return text.length >= 12 ? numeric : numeric * 1000;
  final iso = text.contains('T') ? text : text.replaceFirst(' ', 'T');
  final zoned = RegExp(r'[zZ]|[+-]\d{2}:?\d{2}$').hasMatch(iso) ? iso : '${iso}Z';
  return DateTime.tryParse(zoned)?.millisecondsSinceEpoch ?? 0;
}

/// The status a store is really in.
///
/// A pause is stored as `suspended` plus the window it was paused for, so a row
/// has to be read before it can be labelled: a suspension that still carries a
/// future pause window is a pause, and a suspension without one is a suspension.
/// An archived account never reaches this list (it has its own screen), but the
/// value is passed through so a row from an older server is not mislabelled.
String storeStatus(Map<String, dynamic> store, {DateTime? now}) {
  final status = (store['status']?.toString() ?? '').trim().toLowerCase();
  switch (status) {
    case 'paused':
      return 'paused';
    case 'archived':
      return 'archived';
    case 'suspended':
      final until = _momentMs(store['subscription_pause_until']?.toString());
      final at = (now ?? DateTime.now()).millisecondsSinceEpoch;
      return until > at ? 'paused' : 'suspended';
    default:
      return status;
  }
}

/// The moment a store last did something: an order or a new product, whichever
/// came later. The server sends both raw values and the winner; the console
/// compares them itself too, so a list answered by an older server (no
/// `last_activity_at`) still shows one instead of a blank.
String? lastActivityAt(Map<String, dynamic> store) {
  final given = store['last_activity_at']?.toString().trim() ?? '';
  if (given.isNotEmpty) return given;
  final order = store['last_order_at']?.toString();
  final product = store['last_product_at']?.toString();
  final orderAt = _momentMs(order);
  final productAt = _momentMs(product);
  if (orderAt == 0 && productAt == 0) return null;
  return productAt > orderAt ? product : order;
}

/// `order` or `product`: which of the two produced [lastActivityAt].
String? lastActivityKind(Map<String, dynamic> store) {
  final given = store['last_activity_kind']?.toString() ?? '';
  if (given == 'order' || given == 'product') return given;
  final orderAt = _momentMs(store['last_order_at']?.toString());
  final productAt = _momentMs(store['last_product_at']?.toString());
  if (orderAt == 0 && productAt == 0) return null;
  if (orderAt == 0) return 'product';
  if (productAt == 0) return 'order';
  return productAt > orderAt ? 'product' : 'order';
}

/// The public address of a store, built from the stored slug: the platform serves
/// storefronts at `/s/<slug>`, so the link the owner opens is the address the
/// storefront router answers, never a guess from the store name.
String storefrontPath(String slug) => '/s/${Uri.encodeComponent(slug.trim())}';
