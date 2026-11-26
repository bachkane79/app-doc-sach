/** Ignore late snapshots for older days, but allow a real gap to start a new streak. */
export function resolveProfileStreak(input: {
  previous: number;
  previousDate: string;
  incoming: number;
  incomingDate: string;
  hasIncoming: boolean;
  forceExact: boolean;
}): number {
  if (input.forceExact) return input.incoming;
  if (!input.hasIncoming) return input.previous;
  const validDate = /^\d{4}-\d{2}-\d{2}$/;
  if (!validDate.test(input.incomingDate)) {
    return Math.max(input.previous, input.incoming);
  }
  if (validDate.test(input.previousDate)) {
    if (input.incomingDate < input.previousDate) return input.previous;
    if (input.incomingDate === input.previousDate) {
      return Math.max(input.previous, input.incoming);
    }
  }
  return input.incoming;
}

/** A missing marker means a legacy row; its saved total is already credited.
 * New queued sessions carry an explicit zero marker until their profile is credited.
 */
export function sessionCreditDelta(input: {
  minutes: number;
  pages: number;
  stored: unknown;
  legacyMinutes: number;
  legacyPages: number;
}): { minutes: number; pages: number; deltaMinutes: number; deltaPages: number } {
  const stored = input.stored && typeof input.stored === "object"
    ? input.stored as Record<string, unknown> : null;
  const previousMinutes = Math.max(0, Number(stored?.minutes ?? input.legacyMinutes) || 0);
  const previousPages = Math.max(0, Number(stored?.pages ?? input.legacyPages) || 0);
  const minutes = Math.max(previousMinutes, input.minutes);
  const pages = Math.max(previousPages, input.pages);
  return { minutes, pages, deltaMinutes: minutes - previousMinutes, deltaPages: pages - previousPages };
}
