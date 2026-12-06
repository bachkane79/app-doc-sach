import { MIN_STREAK_MINUTES_PER_DAY } from './activeReadingTime.ts';

function shiftIsoDateKey(dateKey: string, deltaDays: number): string {
  const dt = new Date(`${dateKey}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

/**
 * Checks whether a saved streak with `lastReadDate` is still unbroken as of `today`.
 * Missing 1 unbridged day (e.g. yesterday < 20 min and not in bridgedDates) breaks the streak.
 */
export function isStreakUnbrokenAsOf(
  lastReadDate: string,
  today: string,
  bridgedDates?: ReadonlySet<string>
): boolean {
  if (
    !lastReadDate ||
    !/^\d{4}-\d{2}-\d{2}$/.test(lastReadDate) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(today)
  ) {
    return false;
  }
  if (lastReadDate >= today) return true;

  let cursor = shiftIsoDateKey(today, -1);
  if (lastReadDate === cursor) return true;

  for (let i = 0; i < 60 && cursor > lastReadDate; i += 1) {
    if (!bridgedDates?.has(cursor)) {
      return false;
    }
    cursor = shiftIsoDateKey(cursor, -1);
    if (cursor === lastReadDate) return true;
  }
  return false;
}

/**
 * Returns `savedStreak` if unbroken as of `today`, otherwise 0.
 */
export function preserveUnbrokenStreak(
  savedStreak: number,
  lastReadDate: string,
  today: string,
  bridgedDates?: ReadonlySet<string>
): number {
  const previous = Math.max(0, Math.round(Number(savedStreak) || 0));
  if (previous <= 0) return 0;
  return isStreakUnbrokenAsOf(lastReadDate, today, bridgedDates) ? previous : 0;
}

/**
 * Computes the streak floor after a session on `sessionDate` given cumulative `dailyTotalMinutes`
 * (defaults to MIN_STREAK_MINUTES_PER_DAY when omitted).
 * A day earns a streak point only once cumulative reading reaches MIN_STREAK_MINUTES_PER_DAY (20 min).
 */
export function sessionStreakFloor(
  previousStreak: number,
  lastReadDate: string,
  sessionDate: string,
  today: string,
  dailyTotalMinutes: number = MIN_STREAK_MINUTES_PER_DAY,
  bridgedDates?: ReadonlySet<string>
): number {
  const previous = Math.max(0, Math.round(Number(previousStreak) || 0));
  const mins = Math.max(0, Number(dailyTotalMinutes) || 0);

  if (sessionDate !== today) {
    return preserveUnbrokenStreak(previous, lastReadDate, today, bridgedDates);
  }

  if (mins < MIN_STREAK_MINUTES_PER_DAY) {
    return preserveUnbrokenStreak(previous, lastReadDate, today, bridgedDates);
  }

  if (lastReadDate > sessionDate) {
    return previous;
  }

  if (lastReadDate === sessionDate) {
    return Math.max(1, previous);
  }

  if (previous > 0 && isStreakUnbrokenAsOf(lastReadDate, sessionDate, bridgedDates)) {
    return Math.max(1, previous + 1);
  }

  return 1;
}
