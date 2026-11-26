/** Preserve a saved streak when a session continues it, even with partial history.
 * Dates are normalized Vietnam calendar keys (YYYY-MM-DD).
 * Older backfilled sessions must not advance the current streak.
 */
export function sessionStreakFloor(
  previousStreak: number,
  lastReadDate: string,
  sessionDate: string,
  today: string
): number {
  const previous = Math.max(0, Math.round(Number(previousStreak) || 0));
  if (sessionDate !== today) return previous;
  if (lastReadDate === sessionDate) return Math.max(1, previous);

  const yesterday = new Date(`${sessionDate}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  if (lastReadDate === yesterday.toISOString().slice(0, 10)) {
    return Math.max(1, previous + 1);
  }
  return 1;
}
