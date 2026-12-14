import 'package:flutter_test/flutter_test.dart';
import 'package:rms_app/main.dart';

void main() {
  test('staff go to the staff screens, everyone else to admin', () {
    for (final role in ['waiter', 'cook', 'packer']) {
      expect(Session(token: 't', role: role, name: '').home, workerUrl);
    }
    for (final role in ['owner', 'manager', 'cashier', 'super_admin']) {
      expect(Session(token: 't', role: role, name: '').home, adminUrl);
    }
  });
}
