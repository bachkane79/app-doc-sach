export const VIETNAM_TIME_ZONE = "Asia/Ho_Chi_Minh";

const WEEK_DAY_LABELS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;
const WEEKDAY_TO_INDEX: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

function toValidDate(input?: Date | number): Date {
  if (input instanceof Date && !Number.isNaN(input.getTime())) return input;
  if (typeof input === "number" && Number.isFinite(input)) {
    const d = new Date(input);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

export function getVietnamDateKey(input?: Date | number): string {
  const date = toValidDate(input);
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: VIETNAM_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {}
  const vnDate = new Date(date.getTime() + 7 * 3600 * 1000);
  const y = vnDate.getUTCFullYear();
  const m = String(vnDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(vnDate.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftVietnamDateKey(baseDateKey: string, deltaDays: number): string {
  const [y, m, d] = baseDateKey.split("-").map(Number);
  const utc = new Date(Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + Math.trunc(deltaDays)));
  const ny = utc.getUTCFullYear();
  const nm = String(utc.getUTCMonth() + 1).padStart(2, "0");
  const nd = String(utc.getUTCDate()).padStart(2, "0");
  return `${ny}-${nm}-${nd}`;
}

export function getVietnamDateOffsetKey(daysAgo: number): string {
  return shiftVietnamDateKey(getVietnamDateKey(), -Math.max(0, Math.floor(daysAgo)));
}

export function getVietnamWeekdayIndex(input?: Date | number): number {
  const date = toValidDate(input);
  try {
    const shortName = new Intl.DateTimeFormat("en-US", {
      timeZone: VIETNAM_TIME_ZONE,
      weekday: "short",
    }).format(date);
    if (shortName in WEEKDAY_TO_INDEX) {
      return WEEKDAY_TO_INDEX[shortName];
    }
  } catch {}
  const vnDate = new Date(date.getTime() + 7 * 3600 * 1000);
  return (vnDate.getUTCDay() + 6) % 7;
}

export function getVietnamWeekDays(
  input?: Date | number
): Array<{ day: string; dateStr: string; isToday: boolean }> {
  const date = toValidDate(input);
  const todayKey = getVietnamDateKey(date);
  const todayIdx = getVietnamWeekdayIndex(date);
  const mondayKey = shiftVietnamDateKey(todayKey, -todayIdx);
  return WEEK_DAY_LABELS.map((day, idx) => ({
    day,
    dateStr: shiftVietnamDateKey(mondayKey, idx),
    isToday: idx === todayIdx,
  }));
}

export function getStoredVietnamWeekMinutes(
  minutes: number | undefined,
  savedDate: string,
  weekStart: string,
  today: string
): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(savedDate) || savedDate < weekStart || savedDate > today) {
    return 0;
  }
  return Number.isFinite(minutes) ? Math.max(0, Number(minutes)) : 0;
}

export function formatVietnamDateTimeLabel(input?: Date | number): string {
  const date = toValidDate(input);
  const datePart = date.toLocaleDateString("vi-VN", { timeZone: VIETNAM_TIME_ZONE });
  const timePart = date.toLocaleTimeString("en-GB", {
    timeZone: VIETNAM_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return `${datePart} • ${timePart}`;
}

export function formatVietnamTimeAndDate(input?: Date | number): string {
  const date = toValidDate(input);
  const timePart = date.toLocaleTimeString("vi-VN", {
    timeZone: VIETNAM_TIME_ZONE,
    hourCycle: "h23",
  });
  const datePart = date.toLocaleDateString("vi-VN", { timeZone: VIETNAM_TIME_ZONE });
  return `${timePart} - ${datePart}`;
}
