import 'package:flutter_test/flutter_test.dart';
import 'package:khofash_admin/seasonal_schedule.dart';

void main() {
  setUpAll(initializeSeasonalTimeZones);

  test('date-only schedule is interpreted as Cairo midnight in winter', () {
    expect(normalizeSeasonalScheduleValue('2026-03-21'), '2026-03-20T22:00:00.000Z');
  });

  test('date-only schedule follows Cairo daylight-saving rules', () {
    expect(normalizeSeasonalScheduleValue('2026-05-01'), '2026-04-30T21:00:00.000Z');
  });

  test('invalid calendar dates are rejected instead of rolling into next month', () {
    expect(() => normalizeSeasonalScheduleValue('2027-02-29'), throwsFormatException);
    expect(() => normalizeSeasonalScheduleValue('2028-02-30'), throwsFormatException);
    expect(() => normalizeSeasonalScheduleValue('2028-02-29'), returnsNormally);
  });

  test('RFC3339 offsets are normalized to UTC', () {
    expect(normalizeSeasonalScheduleValue('2027-01-07T00:00:00+02:00'), '2027-01-06T22:00:00.000Z');
  });

  test('date-time without an explicit timezone is rejected', () {
    expect(() => normalizeSeasonalScheduleValue('2027-01-07T00:00:00'), throwsFormatException);
  });

  test('schedule preview displays the Cairo local date and time', () {
    expect(formatSeasonalScheduleValue(DateTime.utc(2026, 3, 20, 22)), '21/03/2026 00:00');
  });
}
