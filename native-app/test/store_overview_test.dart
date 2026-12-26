/// The store file's derived facts: the status a paused store is really in, the
/// newer of its last order and its last product, and the public link built from
/// the slug the storefront router serves.
library;
import 'package:flutter_test/flutter_test.dart';
import 'package:khofash_admin/data/store_overview.dart';

void main() {
  group('storeStatus', () {
    test('an active store is active', () {
      expect(storeStatus({'status': 'active'}), 'active');
    });

    test('a suspension with a future pause window is a pause', () {
      final until = DateTime.now().toUtc().add(const Duration(days: 3)).millisecondsSinceEpoch;
      expect(storeStatus({'status': 'suspended', 'subscription_pause_until': '$until'}), 'paused');
    });

    test('a suspension whose pause window has passed is a suspension', () {
      final until = DateTime.now().toUtc().subtract(const Duration(days: 1)).millisecondsSinceEpoch;
      expect(storeStatus({'status': 'suspended', 'subscription_pause_until': '$until'}), 'suspended');
    });

    test('a suspension with no pause window is a suspension', () {
      expect(storeStatus({'status': 'suspended', 'subscription_pause_until': null}), 'suspended');
    });

    test('an archived row keeps its own label', () {
      expect(storeStatus({'status': 'archived'}), 'archived');
    });
  });

  group('lastActivityAt', () {
    test('the newer of the order and the product wins', () {
      final store = {
        'last_order_at': '2026-12-25 18:40:00',
        'last_product_at': '2026-12-26 11:05:00',
      };
      expect(lastActivityAt(store), '2026-12-26 11:05:00');
      expect(lastActivityKind(store), 'product');
    });

    test('an order later than the product wins', () {
      final store = {
        'last_order_at': '2026-12-26 20:10:00',
        'last_product_at': '2026-12-26 11:05:00',
      };
      expect(lastActivityAt(store), '2026-12-26 20:10:00');
      expect(lastActivityKind(store), 'order');
    });

    test('epoch milliseconds and a SQL timestamp are compared as moments', () {
      // 26 December 2026, 12:00 UTC, written by the app as epoch milliseconds.
      final epoch = DateTime.utc(2026, 12, 26, 12).millisecondsSinceEpoch;
      final store = {
        'last_order_at': '2026-12-26 11:00:00',
        'last_product_at': '$epoch',
      };
      expect(lastActivityAt(store), '$epoch');
      expect(lastActivityKind(store), 'product');
    });

    test('a store with neither is empty', () {
      expect(lastActivityAt({'last_order_at': null, 'last_product_at': null}), isNull);
      expect(lastActivityKind({}), isNull);
    });

    test('the moment the server chose is used as it is', () {
      final store = {
        'last_activity_at': '2026-12-26 11:05:00',
        'last_activity_kind': 'product',
        'last_order_at': '2026-12-26 20:10:00',
      };
      expect(lastActivityAt(store), '2026-12-26 11:05:00');
      expect(lastActivityKind(store), 'product');
    });
  });

  test('the storefront link is built from the stored slug', () {
    expect(storefrontPath('hanoudi-demo'), '/s/hanoudi-demo');
    expect(storefrontPath(' store-4 '), '/s/store-4');
  });
}
