/** Credit only observed activity; a suspended tab must never catch up wall time. */
export const READING_IDLE_TIMEOUT_MS = 300_000;
export const READING_AFK_WARNING_LEAD_MS = 30_000;
export const MAX_READING_SECONDS = 90 * 60;
/** Minimum cumulative reading minutes on a Vietnam calendar day to earn a streak day. */
export const MIN_STREAK_MINUTES_PER_DAY = 20;
/** Date (UTC+7 YYYY-MM-DD) from which the 20-minute daily streak threshold applies. */
export const STREAK_20_MIN_EFFECTIVE_DATE = "2026-12-06";

export type AfkPauseReason = "idle" | "visibility" | "suspended";

/**
 * Returns remaining whole seconds during the pre-AFK warning window before auto-pause,
 * or null when user is active or already past the timeout.
 */
export function getAfkWarningRemainingSeconds(
  now: number,
  lastInteraction: number,
  timeoutMs: number = READING_IDLE_TIMEOUT_MS,
  warningLeadMs: number = READING_AFK_WARNING_LEAD_MS
): number | null {
  if (!Number.isFinite(now) || !Number.isFinite(lastInteraction)) return null;
  const idleMs = Math.max(0, now - lastInteraction);
  if (idleMs >= timeoutMs - warningLeadMs && idleMs < timeoutMs) {
    return Math.max(1, Math.ceil((timeoutMs - idleMs) / 1000));
  }
  return null;
}

export function classifyAfkPauseReason(params: {
  isHidden: boolean;
  isIdle: boolean;
  isSuspended: boolean;
}): AfkPauseReason {
  if (params.isHidden) return "visibility";
  if (params.isIdle) return "idle";
  return "suspended";
}

/**
 * Preserves legacy (>= 1 min) streak qualification for calendar days strictly before `effectiveDate`,
 * while enforcing `minMinutesPerDay` (default 20 min) from `effectiveDate` onward.
 */
export function minStreakMinutesForDate(
  dateKey: string,
  effectiveDate: string = STREAK_20_MIN_EFFECTIVE_DATE,
  minMinutesPerDay: number = MIN_STREAK_MINUTES_PER_DAY
): number {
  const safeMin = Math.max(1, Number(minMinutesPerDay) || MIN_STREAK_MINUTES_PER_DAY);
  if (
    /^\d{4}-\d{2}-\d{2}$/.test(dateKey) &&
    /^\d{4}-\d{2}-\d{2}$/.test(effectiveDate) &&
    dateKey < effectiveDate
  ) {
    return 1;
  }
  return safeMin;
}
export function activeSegmentMs(
  start: number | null,
  now: number,
  lastTick: number | null,
  lastInteraction: number,
  enforceIdleTimeout: boolean = true,
  enforceAfk: boolean = true
): number {
  if (start === null) return 0;
  if (!enforceAfk) {
    return Math.max(0, now - start);
  }
  const idleCap = enforceIdleTimeout ? lastInteraction + READING_IDLE_TIMEOUT_MS : now;
  const end = Math.min(now, idleCap, (lastTick ?? start) + 2_000);
  return Math.max(0, end - start);
}
export function completedReadingMinutes(seconds: number): number {
  return Number.isFinite(seconds) ? Math.min(90, Math.max(0, Math.floor(seconds / 60))) : 0;
}
