const SCHEDULE_PATTERN = /^(?<year>\\d{4})-(?<month>\\d{2})-(?<day>\\d{2})T(?<hour>\\d{2}):(?<minute>\\d{2})(?::(?<second>\\d{2})(?:\\.(?<fraction>\\d{1,3}))?)?(?<zone>Z|(?<sign>[+-])(?<offsetHour>\\d{2}):(?<offsetMinute>\\d{2}))$/i;

function parseSchedule(value) {
  const input = String(value ?? "").trim();
  if (!input) return { value: "", time: null };

  const match = input.match(SCHEDULE_PATTERN);
  if (!match) return null;
  const parts = match.groups;
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  const second = Number(parts.second ?? "0");

  // Validate the calendar and clock before Date.parse, which may normalize
  // malformed dates differently across runtimes.
  const calendarDate = new Date(0);
  calendarDate.setUTCFullYear(year, month - 1, day);
  calendarDate.setUTCHours(0, 0, 0, 0);
  if (calendarDate.getUTCFullYear() !== year ||
      calendarDate.getUTCMonth() !== month - 1 ||
      calendarDate.getUTCDate() !== day ||
      hour > 23 || minute > 59 || second > 59) return null;

  if (parts.sign) {
    const offsetHour = Number(parts.offsetHour);
    const offsetMinute = Number(parts.offsetMinute);
    if (offsetHour > 14 || offsetMinute > 59 ||
        (offsetHour === 14 && offsetMinute !== 0)) return null;
  }

  const time = Date.parse(input);
  return Number.isFinite(time) ? { value: new Date(time).toISOString(), time } : null;
}

function parseStoredTime(value) {
  if (!String(value ?? "").trim()) return null;
  const time = Date.parse(String(value));
  return Number.isFinite(time) ? time : null;
}

export function validateSeasonalSchedule({
  startValue,
  endValue,
  currentStartValue,
  currentEndValue,
  enabled,
  theme,
  now = Date.now(),
}) {
  const start = parseSchedule(startValue);
  const end = parseSchedule(endValue);
  if (!start || !end) {
    return { ok: false, error: "Schedule dates must use RFC3339 with an explicit timezone, for example 2027-01-07T00:00:00+02:00" };
  }

  const currentStartTime = parseStoredTime(currentStartValue);
  const currentEndTime = parseStoredTime(currentEndValue);
  const effectiveStart = start.time ?? now;

  // Preserve an already-published or expired schedule when unrelated settings are edited.
  if (start.time !== null && start.time <= now && start.time !== currentStartTime) {
    return { ok: false, error: "Scheduled start must be in the future; leave it blank to publish now" };
  }
  if (end.time !== null && end.time <= effectiveStart && end.time !== currentEndTime) {
    return { ok: false, error: "The end date must be later than the start date" };
  }
  if (enabled && theme !== "none" && end.time !== null && end.time <= now && end.time !== currentEndTime) {
    return { ok: false, error: "The end date must be in the future" };
  }

  return { ok: true, startValue: start.value, endValue: end.value };
}
