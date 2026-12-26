import 'package:timezone/data/latest.dart' as tzdata;
import 'package:timezone/timezone.dart' as tz;

bool _initialized = false;
late final tz.Location _cairoLocation;

void initializeSeasonalTimeZones() {
  if (_initialized) return;
  tzdata.initializeTimeZones();
  _cairoLocation = tz.getLocation('Africa/Cairo');
  _initialized = true;
}

String normalizeSeasonalScheduleValue(String value) {
  final input = value.trim();
  if (input.isEmpty) return '';
  initializeSeasonalTimeZones();

  if (RegExp(r'^\d{4}-\d{2}-\d{2}).hasMatch(input)) {
    final parts = input.split('-').map(int.parse).toList();
    final cairoMidnight = tz.TZDateTime(
      _cairoLocation,
      parts[0],
      parts[1],
      parts[2],
    );
    return cairoMidnight.toUtc().toIso8601String();
  }

  if (!RegExp(r'(?:Z|[+-]\d{2}:\d{2}), caseSensitive: false)
      .hasMatch(input)) {
    throw const FormatException(
      'Use YYYY-MM-DD or RFC3339 with an explicit timezone.',
    );
  }
  return DateTime.parse(input).toUtc().toIso8601String();
}

DateTime? parseSeasonalScheduleValue(String value) {
  if (value.trim().isEmpty) return null;
  try {
    return DateTime.parse(normalizeSeasonalScheduleValue(value)).toUtc();
  } catch (_) {
    return null;
  }
}

String formatSeasonalScheduleValue(DateTime? value) {
  if (value == null) return '—';
  initializeSeasonalTimeZones();
  final cairo = tz.TZDateTime.from(value.toUtc(), _cairoLocation);
  String two(int part) => part.toString().padLeft(2, '0');
  return '${two(cairo.day)}/${two(cairo.month)}/${cairo.year} '
      '${two(cairo.hour)}:${two(cairo.minute)}';
}
).hasMatch(input)) {
    final parts = input.split('-').map(int.parse).toList();
    final cairoMidnight = tz.TZDateTime(
      _cairoLocation,
      parts[0],
      parts[1],
      parts[2],
    );
    return cairoMidnight.toUtc().toIso8601String();
  }

  if (!RegExp(r'(?:Z|[+-]\\d{2}:\\d{2})$', caseSensitive: false)
      .hasMatch(input)) {
    throw const FormatException(
      'Use YYYY-MM-DD or RFC3339 with an explicit timezone.',
    );
  }
  return DateTime.parse(input).toUtc().toIso8601String();
}

DateTime? parseSeasonalScheduleValue(String value) {
  if (value.trim().isEmpty) return null;
  try {
    return DateTime.parse(normalizeSeasonalScheduleValue(value)).toUtc();
  } catch (_) {
    return null;
  }
}

String formatSeasonalScheduleValue(DateTime? value) {
  if (value == null) return '—';
  initializeSeasonalTimeZones();
  final cairo = tz.TZDateTime.from(value.toUtc(), _cairoLocation);
  String two(int part) => part.toString().padLeft(2, '0');
  return '${two(cairo.day)}/${two(cairo.month)}/${cairo.year} '
      '${two(cairo.hour)}:${two(cairo.minute)}';
}
, caseSensitive: false)
      .hasMatch(input)) {
    throw const FormatException(
      'Use YYYY-MM-DD or RFC3339 with an explicit timezone.',
    );
  }
  return DateTime.parse(input).toUtc().toIso8601String();
}

DateTime? parseSeasonalScheduleValue(String value) {
  if (value.trim().isEmpty) return null;
  try {
    return DateTime.parse(normalizeSeasonalScheduleValue(value)).toUtc();
  } catch (_) {
    return null;
  }
}

String formatSeasonalScheduleValue(DateTime? value) {
  if (value == null) return '—';
  initializeSeasonalTimeZones();
  final cairo = tz.TZDateTime.from(value.toUtc(), _cairoLocation);
  String two(int part) => part.toString().padLeft(2, '0');
  return '${two(cairo.day)}/${two(cairo.month)}/${cairo.year} '
      '${two(cairo.hour)}:${two(cairo.minute)}';
}
).hasMatch(input)) {
    final parts = input.split('-').map(int.parse).toList();
    final cairoMidnight = tz.TZDateTime(
      _cairoLocation,
      parts[0],
      parts[1],
      parts[2],
    );
    return cairoMidnight.toUtc().toIso8601String();
  }

  if (!RegExp(r'(?:Z|[+-]\\d{2}:\\d{2})$', caseSensitive: false)
      .hasMatch(input)) {
    throw const FormatException(
      'Use YYYY-MM-DD or RFC3339 with an explicit timezone.',
    );
  }
  return DateTime.parse(input).toUtc().toIso8601String();
}

DateTime? parseSeasonalScheduleValue(String value) {
  if (value.trim().isEmpty) return null;
  try {
    return DateTime.parse(normalizeSeasonalScheduleValue(value)).toUtc();
  } catch (_) {
    return null;
  }
}

String formatSeasonalScheduleValue(DateTime? value) {
  if (value == null) return '—';
  initializeSeasonalTimeZones();
  final cairo = tz.TZDateTime.from(value.toUtc(), _cairoLocation);
  String two(int part) => part.toString().padLeft(2, '0');
  return '${two(cairo.day)}/${two(cairo.month)}/${cairo.year} '
      '${two(cairo.hour)}:${two(cairo.minute)}';
}
