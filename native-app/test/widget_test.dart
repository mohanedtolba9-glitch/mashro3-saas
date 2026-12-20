import 'package:flutter_test/flutter_test.dart';
import 'package:khofash_admin/main.dart';

void main() {
  test('production API endpoint is configured', () {
    expect(apiBase, 'https://mashro3-saas.pages.dev');
  });
}
