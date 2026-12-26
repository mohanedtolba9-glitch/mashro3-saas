/* The merchant's day and week, counted the way the merchant counts them.
 *
 * created_at is stored as UTC text. "Orders today" that used UTC would be wrong for
 * every merchant east or west of it, so the browser sends its offset in minutes
 * (the same offset it uses to print the dates on screen) and the window is worked
 * out here. The offset only decides which of the merchant's own orders fall inside
 * their own day; it cannot widen or narrow what they are allowed to see.
 *
 * The week starts on Saturday, which is the first working day of the week here.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export function merchantWindow(rawOffset, now = Date.now()) {
  const offset = Number(rawOffset);
  const minutes = Number.isFinite(offset) && Math.abs(offset) <= 840 ? Math.round(offset) : 0;
  const local = new Date(now + minutes * 60000);
  const localMidnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const dayStart = localMidnight - minutes * 60000;
  const daysSinceSaturday = (local.getUTCDay() + 1) % 7;
  const weekStart = dayStart - daysSinceSaturday * DAY_MS;
  return {
    offset: minutes,
    dayStart,
    dayEnd: dayStart + DAY_MS,
    weekStart,
    weekEnd: weekStart + 7 * DAY_MS
  };
}

/* The shape SQLite compares against: created_at is 'YYYY-MM-DD HH:MM:SS' in UTC. */
export function statText(ms) {
  return new Date(ms).toISOString().slice(0, 19).replace("T", " ");
}
