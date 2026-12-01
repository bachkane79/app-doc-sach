/** Credit only observed activity; a suspended tab must never catch up wall time. */
export const READING_IDLE_TIMEOUT_MS = 180_000;
export const MAX_READING_SECONDS = 90 * 60;
export function activeSegmentMs(start: number | null, now: number, lastTick: number | null, lastInteraction: number): number {
  if (start === null) return 0;
  const end = Math.min(now, lastInteraction + READING_IDLE_TIMEOUT_MS, (lastTick ?? start) + 2_000);
  return Math.max(0, end - start);
}
export function completedReadingMinutes(seconds: number): number {
  return Number.isFinite(seconds) ? Math.min(90, Math.max(0, Math.floor(seconds / 60))) : 0;
}
