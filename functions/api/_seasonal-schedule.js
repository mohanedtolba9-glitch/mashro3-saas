const SCHEDULE_PATTERN = /^(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2})(?::(\\d{2})(?:\\.(\\d{1,3}))?)?(Z|([+-])(\\d{2}):(\\d{2}))$/i;

function parseSchedule(value) {
  const input = String(value ?? "").trim();
  if (!input) return { value: "", time: null };
  const match = input.match(SCHEDULE_PATTERN);
  if (!match) return null;

  const [, year, month, day, hour, minute, second = "0", , zone, sign, offsetHour, offsetMinute] = match;
  const y = Number(year), m = Number(month), d = Number(day);
  const hh = Number(hour), mm = Number(minute), ss = Number(second);
  const calendarDate = new Date(Date.UTC(y, m - 1, d));
  if (calendarDate.getUTCFullYear() !== y || calendarDate.getUTCMonth() !== m - 1 ||
      calendarDate.getUTCDate() !== d || hh > 23 || mm > 59 || ss > 59) return null;

  if (sign && (Number(offsetHour) > 23 || Number(offsetMinute) > 59)) return null;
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
