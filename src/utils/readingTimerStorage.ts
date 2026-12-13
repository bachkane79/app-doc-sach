import { sqlApiClient } from "../services/sqlApiClient";
import { safeGetItem, safeSetItem, safeParseJson } from "./safeStorage";
import {
  completedReadingMinutes,
  MIN_STREAK_MINUTES_PER_DAY,
  minStreakMinutesForDate,
} from "./activeReadingTime";
import { isStreakUnbrokenAsOf } from "./sessionStreak";
import { getStoredVietnamWeekMinutes, getVietnamWeekDays, shiftVietnamDateKey } from "./vietnamTime";

export const READING_TIMER_SESSION_KEY = "readplus_active_reading_timer_v1";
export const PENDING_UNLOAD_SESSIONS_KEY = "readplus_pending_unload_sessions_v1";
export const UNSYNCED_BEACON_SESSIONS_KEY = "readplus_unsynced_beacon_sessions_v1";
export const ACTIVE_ACCOUNT_ID_STORAGE_KEY = "readplus_active_account_key_v1";
export const READING_TIMER_SYNC_EVENT = "readplus-timer-sync";
export const ACCOUNT_DATA_RESTORED_EVENT = "readplus-account-data-restored";

export const SESSION_CREDITED_MINUTES_MAP_KEY = "readplus_session_credited_minutes_v1";

// Khóa đồng hồ toàn cục (Global Active Reading Timer Lock) để tuyệt đối KHÔNG BAO GIỜ có 2 bộ đếm chạy song song cùng lúc
let activeReadingTimerOwnerId: string | null = null;

export function acquireGlobalReadingTimerLock(ownerId: string): void {
  if (!ownerId) return;
  activeReadingTimerOwnerId = ownerId;
}

export function releaseGlobalReadingTimerLock(ownerId: string): void {
  if (activeReadingTimerOwnerId === ownerId) {
    activeReadingTimerOwnerId = null;
  }
}

export function isGlobalReadingTimerOwner(ownerId: string): boolean {
  if (!activeReadingTimerOwnerId) {
    activeReadingTimerOwnerId = ownerId;
    return true;
  }
  return activeReadingTimerOwnerId === ownerId;
}

export interface PersistedReadingTimerState {
  sessionId?: string;
  isReading: boolean;
  isPaused: boolean;
  startTime?: number | null;
  pendingSeconds?: number;
  lastSavedTimestamp?: number | null;
  elapsedSeconds: number;
  accumulatedMs?: number;
  lastTickAt: number | null;
  sessionPages: number;
  bookId: string;
  bookTitle: string;
  bookAuthor: string;
  userId?: string;
  dateStr?: string;
}

export interface PendingUncommittedReadingSession {
  id: string;
  sessionId?: string;
  userId: string;
  dateStr: string;
  elapsedSeconds: number;
  deltaMinutes?: number;
  minutesToCredit: number;
  pagesToCredit: number;
  bookId: string;
  bookTitle: string;
  bookAuthor: string;
  savedAt: number;
}

export function generateReadingSessionId(userId?: string): string {
  const norm = normalizeAccountStorageId(userId || getCurrentActiveAccountStorageId());
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `rs-${norm}-${Date.now()}-${rand}`;
}

export function getCreditedMinutesForSession(sessionId: string): {
  creditedMinutes: number;
  creditedPages: number;
  lastSavedTimestamp: number;
} {
  if (!sessionId || typeof window === "undefined") {
    return { creditedMinutes: 0, creditedPages: 0, lastSavedTimestamp: 0 };
  }
  const map = safeParseJson<
    Record<string, { minutes: number; pages: number; lastSavedTimestamp: number }>
  >(
    safeGetItem(SESSION_CREDITED_MINUTES_MAP_KEY),
    {},
    (v) => typeof v === "object" && v !== null && !Array.isArray(v)
  );
  const entry = map[sessionId];
  return {
    creditedMinutes: Math.max(0, Math.round(Number(entry?.minutes) || 0)),
    creditedPages: Math.max(0, Math.round(Number(entry?.pages) || 0)),
    lastSavedTimestamp: Math.max(0, Number(entry?.lastSavedTimestamp) || 0),
  };
}

export function markSessionMinutesCredited(
  sessionId: string,
  totalSessionMinutes: number,
  totalSessionPages: number
): {
  deltaMinutes: number;
  deltaPages: number;
  lastSavedTimestamp: number;
} {
  const now = Date.now();
  if (!sessionId || typeof window === "undefined") {
    const safeDelta = Math.max(0, Math.min(180, Math.round(Number(totalSessionMinutes) || 0)));
    const safePages = Math.max(0, Math.min(500, Math.round(Number(totalSessionPages) || 0)));
    return { deltaMinutes: safeDelta, deltaPages: safePages, lastSavedTimestamp: now };
  }

  const map = safeParseJson<
    Record<string, { minutes: number; pages: number; lastSavedTimestamp: number }>
  >(
    safeGetItem(SESSION_CREDITED_MINUTES_MAP_KEY),
    {},
    (v) => typeof v === "object" && v !== null && !Array.isArray(v)
  );

  const prev = map[sessionId] || { minutes: 0, pages: 0, lastSavedTimestamp: 0 };
  const prevMinutes = Math.max(0, Math.round(Number(prev.minutes) || 0));
  const prevPages = Math.max(0, Math.round(Number(prev.pages) || 0));

  const targetMinutes = Math.max(
    prevMinutes,
    Math.min(180, Math.round(Number(totalSessionMinutes) || 0))
  );
  const targetPages = Math.max(
    prevPages,
    Math.min(500, Math.round(Number(totalSessionPages) || 0))
  );

  const rawDeltaMinutes = Math.max(0, targetMinutes - prevMinutes);
  const deltaMinutes = rawDeltaMinutes > 0 && rawDeltaMinutes <= 180 ? rawDeltaMinutes : 0;
  const deltaPages = Math.max(0, targetPages - prevPages);

  map[sessionId] = {
    minutes: prevMinutes + deltaMinutes,
    pages: prevPages + deltaPages,
    lastSavedTimestamp: now,
  };

  // Giữ tối đa 250 phiên gần nhất trong map
  const keys = Object.keys(map);
  if (keys.length > 250) {
    const sortedKeys = keys.sort(
      (a, b) => (map[a]?.lastSavedTimestamp || 0) - (map[b]?.lastSavedTimestamp || 0)
    );
    for (let i = 0; i < sortedKeys.length - 250; i++) {
      delete map[sortedKeys[i]];
    }
  }

  safeSetItem(SESSION_CREDITED_MINUTES_MAP_KEY, JSON.stringify(map));

  return {
    deltaMinutes,
    deltaPages,
    lastSavedTimestamp: now,
  };
}

export interface AccountOptionForRestore {
  accountId: string;
  displayName: string;
  className?: string;
  email?: string;
  currentStreak: number;
  longestStreak: number;
  minutesToday: number;
  minutesWeek: number;
  pagesToday: number;
  pagesTotal?: number;
}

export interface RestoreAllAccountsResult {
  restoredCount: number;
  totalScanned: number;
  currentUserRestored: boolean;
  restoredCurrentAccountStats: Record<string, any> | null;
  accounts: AccountOptionForRestore[];
}

export interface HistoricalSessionInput {
  dateIso: string;
  minutes: number;
  pagesRead: number;
  bookId?: string;
  bookTitle: string;
  bookAuthor?: string;
}

export function getLocalTodayDateStr(): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) {
      return `${y}-${m}-${d}`;
    }
  } catch {}
  const vnMs = Date.now() + 7 * 3600 * 1000;
  const vnDate = new Date(vnMs);
  const y = vnDate.getUTCFullYear();
  const m = String(vnDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(vnDate.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getPastDateIso(daysAgo: number): string {
  const safeDays = Math.max(0, Math.floor(daysAgo));
  const todayIso = getLocalTodayDateStr();
  const [y, m, d] = todayIso.split("-").map(Number);
  const utcDate = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) - safeDays));
  const ny = utcDate.getUTCFullYear();
  const nm = String(utcDate.getUTCMonth() + 1).padStart(2, "0");
  const nd = String(utcDate.getUTCDate()).padStart(2, "0");
  return `${ny}-${nm}-${nd}`;
}

export function normalizeAccountStorageId(rawId?: string | null): string {
  const cleaned = String(rawId || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_@.-]/g, "_");
  if (
    !cleaned ||
    cleaned === "guest" ||
    cleaned === "guest-session" ||
    cleaned === "guest_session" ||
    cleaned === "anonymous" ||
    cleaned === "unknown" ||
    cleaned === "null" ||
    cleaned === "undefined"
  ) {
    return "guest";
  }
  return cleaned;
}

export function getPerUserStatsKey(userId?: string | null): string {
  const norm = normalizeAccountStorageId(userId);
  return `readplus_stats_${norm}`;
}

export function getPerUserHistoryKey(userId?: string | null): string {
  const norm = normalizeAccountStorageId(userId);
  return `readplus_history_${norm}`;
}

export function getPerUserBookProgressKey(userId?: string | null): string {
  const norm = normalizeAccountStorageId(userId);
  return `readplus_book_progress_${norm}`;
}

const ACTIVE_RAW_ACCOUNT_UID_KEY = "readplus_active_account_raw_uid_v1";

export function setCurrentActiveAccountStorageId(accountId?: string | null): void {
  const normalized = normalizeAccountStorageId(accountId);
  safeSetItem(ACTIVE_ACCOUNT_ID_STORAGE_KEY, normalized);
  const rawTrimmed = String(accountId || "").trim();
  safeSetItem(
    ACTIVE_RAW_ACCOUNT_UID_KEY,
    normalized === "guest" ? "guest" : rawTrimmed || normalized
  );
}

export function getCurrentActiveAccountStorageId(): string {
  const stored = safeGetItem(ACTIVE_ACCOUNT_ID_STORAGE_KEY);
  return normalizeAccountStorageId(stored);
}

export function getCurrentActiveRawAccountUid(): string {
  const raw = String(safeGetItem(ACTIVE_RAW_ACCOUNT_UID_KEY) || "").trim();
  if (raw && normalizeAccountStorageId(raw) !== "guest") {
    return raw;
  }
  return getCurrentActiveAccountStorageId();
}

export const DEFAULT_READING_TIMER_STATE: PersistedReadingTimerState = {
  sessionId: "",
  isReading: false,
  isPaused: false,
  startTime: null,
  pendingSeconds: 0,
  lastSavedTimestamp: null,
  elapsedSeconds: 0,
  accumulatedMs: 0,
  lastTickAt: null,
  sessionPages: 1,
  bookId: "",
  bookTitle: "",
  bookAuthor: "",
  userId: "guest",
  dateStr: getLocalTodayDateStr(),
};

function getPerUserTimerKey(userId?: string): string {
  const effectiveUser = normalizeAccountStorageId(
    userId || getCurrentActiveAccountStorageId()
  );
  return `${READING_TIMER_SESSION_KEY}_${effectiveUser}`;
}

export function saveUserBookProgressRecord(
  userId: string | null | undefined,
  bookId: string,
  currentPage: number,
  totalPages: number
): void {
  if (typeof window === "undefined" || !bookId) return;
  const effectiveUser = normalizeAccountStorageId(
    userId || getCurrentActiveAccountStorageId()
  );
  const key = getPerUserBookProgressKey(effectiveUser);
  const existing = safeParseJson<
    Record<string, { currentPage: number; totalPages: number; updatedAt: string }>
  >(
    safeGetItem(key),
    {},
    (v) => typeof v === "object" && v !== null && !Array.isArray(v)
  );
  existing[bookId] = {
    currentPage: Math.max(1, Math.floor(Number(currentPage) || 1)),
    totalPages: Math.max(1, Math.floor(Number(totalPages) || 1)),
    updatedAt: getLocalTodayDateStr(),
  };
  safeSetItem(key, JSON.stringify(existing));
}

export function loadUserBookProgressMap(
  userId?: string | null
): Record<string, { currentPage: number; totalPages: number; updatedAt: string }> {
  const effectiveUser = normalizeAccountStorageId(
    userId || getCurrentActiveAccountStorageId()
  );
  const key = getPerUserBookProgressKey(effectiveUser);
  return safeParseJson<
    Record<string, { currentPage: number; totalPages: number; updatedAt: string }>
  >(
    safeGetItem(key),
    {},
    (v) => typeof v === "object" && v !== null && !Array.isArray(v)
  );
}

/**
 * Lưu / cập nhật (Upsert) phiên đọc theo đúng `sessionId` duy nhất.
 * - Tuyệt đối KHÔNG ghi đè lên các phiên trước đó trong cùng ngày hoặc của cùng cuốn sách.
 * - Tính toán `deltaMinutes` (số phút mới tăng thêm kể từ lần lưu trước, giới hạn 1..180 phút).
 * - Hỗ trợ gửi ngay qua `navigator.sendBeacon` khi người dùng thoát ngang (`pagehide` / `visibilitychange`)
 *   đồng thời xếp vào hàng đợi `localStorage` để tự động đồng bộ lại lên server ở lần mở tiếp theo.
 */
export function getStoredReadingSessionDate(userId: string, sessionId: string): string {
  const key = getPerUserHistoryKey(normalizeAccountStorageId(userId));
  const history = safeParseJson<{ id?: string; sessionId?: string; dateIso?: string }[]>(safeGetItem(key), [], Array.isArray);
  const date = history.find((item) => item && (item.id === sessionId || item.sessionId === sessionId))?.dateIso;
  return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "";
}

export function upsertReadingSessionById(params: {
  sessionId: string;
  userId?: string;
  userName?: string;
  userEmail?: string;
  studentClass?: string;
  dateStr?: string;
  elapsedSeconds: number;
  sessionPages: number;
  bookId?: string;
  bookTitle?: string;
  bookAuthor?: string;
  useBeacon?: boolean;
}): {
  sessionId: string;
  minutes: number;
  deltaMinutes: number;
  deltaPages: number;
  seconds: number;
  pagesRead: number;
  dateIso: string;
} | null {
  if (typeof window === "undefined") return null;
  const sec = Math.max(0, Math.floor(Number(params.elapsedSeconds) || 0));
  if (sec < 60) return null;

  const effectiveUser = normalizeAccountStorageId(
    params.userId || getCurrentActiveAccountStorageId()
  );
  const rawUid = String(
    params.userId || getCurrentActiveRawAccountUid() || effectiveUser || "guest"
  ).trim();
  // Sanity cap per single session/save: max 90 minutes, strictly completed 60-second minutes (Math.floor)
  const minutesToCredit = Math.min(90, Math.floor(sec / 60));
  if (minutesToCredit <= 0) return null;
  const pagesToCredit = Math.min(
    300,
    Math.max(1, Math.floor(Number(params.sessionPages) || 1))
  );
  const bookId = String(params.bookId || "");
  const bookTitle = String(params.bookTitle || "Sách đang đọc trên READ+").trim();
  const bookAuthor = String(params.bookAuthor || "Thư viện READ+").trim();
  const sessionId = String(
    params.sessionId || `rs-${effectiveUser}-${Date.now()}`
  ).trim();
  const now = Date.now();
  const dateStr = getStoredReadingSessionDate(effectiveUser, sessionId) || params.dateStr || getLocalTodayDateStr();

  const prevCredited = getCreditedMinutesForSession(sessionId);
  const rawDeltaMinutes = Math.max(0, minutesToCredit - prevCredited.creditedMinutes);
  const deltaMinutes =
    rawDeltaMinutes > 0 && rawDeltaMinutes <= 180 ? rawDeltaMinutes : 0;
  const deltaPages = Math.max(0, pagesToCredit - prevCredited.creditedPages);

  const sessionPayload = {
    id: sessionId,
    sessionId,
    uid: rawUid,
    userName: params.userName || rawUid,
    userEmail: params.userEmail || "",
    studentClass: params.studentClass || "",
    dateIso: dateStr,
    displayDate: dateStr.split("-").reverse().join("/"),
    timestampMs: now,
    elapsedSeconds: sec,
    minutes: minutesToCredit,
    deltaMinutes,
    pagesRead: pagesToCredit,
    bookId,
    bookTitle,
    author: bookAuthor,
    source: sessionId.startsWith("paper-") ? "paper_camera" : "ebook_timer",
  };

  try {
    // 1. Upsert theo đúng `id === sessionId` trong `readplus_history_${effectiveUser}`
    const histKey = getPerUserHistoryKey(effectiveUser);
    const userHistory = safeParseJson<any[]>(safeGetItem(histKey), [], Array.isArray);
    const existingHistIdx = userHistory.findIndex(
      (item) => item && String(item.id || item.sessionId || "") === sessionId
    );
    const histEntry = {
      id: sessionId,
      sessionId,
      uid: rawUid,
      dateIso: dateStr,
      elapsedSeconds: sec,
      minutes: minutesToCredit,
      pagesRead: pagesToCredit,
      bookId,
      bookTitle,
      bookAuthor,
      savedAt: now,
    };
    if (existingHistIdx >= 0) {
      userHistory[existingHistIdx] = {
        ...userHistory[existingHistIdx],
        ...histEntry,
        elapsedSeconds: Math.max(
          Number(userHistory[existingHistIdx].elapsedSeconds) || 0,
          sec
        ),
        minutes: Math.max(
          Number(userHistory[existingHistIdx].minutes) || 0,
          minutesToCredit
        ),
        pagesRead: Math.max(
          Number(userHistory[existingHistIdx].pagesRead) || 0,
          pagesToCredit
        ),
      };
    } else {
      userHistory.unshift(histEntry);
    }
    safeSetItem(histKey, JSON.stringify(userHistory.slice(0, 300)));

    // 2. Upsert theo đúng `id === sessionId` trong Global Reading Sessions (KHÔNG ghi đè các phiên khác trong ngày!)
    for (const gKey of [
      "readplus_global_reading_sessions_v1",
      "readplus_all_reading_sessions_v1",
    ]) {
      const list = safeParseJson<any[]>(safeGetItem(gKey), [], Array.isArray);
      const idx = list.findIndex(
        (item) => item && String(item.id || item.sessionId || "") === sessionId
      );
      if (idx >= 0) {
        list[idx] = {
          ...list[idx],
          ...sessionPayload,
          elapsedSeconds: Math.max(
            Number(list[idx].elapsedSeconds) || 0,
            sec
          ),
          minutes: Math.max(
            Number(list[idx].minutes) || 0,
            minutesToCredit
          ),
          pagesRead: Math.max(
            Number(list[idx].pagesRead) || 0,
            pagesToCredit
          ),
        };
      } else {
        list.unshift(sessionPayload);
      }
      safeSetItem(gKey, JSON.stringify(list.slice(0, 800)));
    }

    // 3. Lưu vào hàng đợi `UNSYNCED_BEACON_SESSIONS_KEY` để đảm bảo đồng bộ 100% lên server ở lần mở tiếp theo
    const unsyncedList = safeParseJson<any[]>(
      safeGetItem(UNSYNCED_BEACON_SESSIONS_KEY),
      [],
      Array.isArray
    );
    const uIdx = unsyncedList.findIndex(
      (item) => item && String(item.id || "") === sessionId
    );
    if (uIdx >= 0) {
      unsyncedList[uIdx] = {
        ...unsyncedList[uIdx],
        ...sessionPayload,
        minutes: Math.max(Number(unsyncedList[uIdx].minutes) || 0, minutesToCredit),
        pagesRead: Math.max(Number(unsyncedList[uIdx].pagesRead) || 0, pagesToCredit),
      };
    } else {
      unsyncedList.push(sessionPayload);
    }
    safeSetItem(
      UNSYNCED_BEACON_SESSIONS_KEY,
      JSON.stringify(unsyncedList.slice(-80))
    );

    // Keep the durable queue even when an unload request succeeds: the next flush
    // acknowledges the exact payload. Use the authenticated SQL API, not the old JSON store.
    if (params.useBeacon) {
      void sqlApiClient.saveReadingSession(sessionPayload, { keepalive: true }).catch(() => {});
    }
  } catch {}

  return {
    sessionId,
    minutes: minutesToCredit,
    deltaMinutes,
    deltaPages,
    seconds: sec,
    pagesRead: pagesToCredit,
    dateIso: dateStr,
  };
}

/**
 * Đồng bộ tự động các phiên đọc được lưu khi thoát ngang (trong `UNSYNCED_BEACON_SESSIONS_KEY`)
 * lên Cloud SQL qua `/api/db/reading-sessions` khi mở lại ứng dụng hoặc khi có mạng trở lại.
 */
let sessionFlushInFlight: Promise<number> | null = null;

export function flushUnsyncedReadingSessionsToServer(): Promise<number> {
  if (sessionFlushInFlight) return sessionFlushInFlight;
  sessionFlushInFlight = flushSessionQueue().finally(() => {
    sessionFlushInFlight = null;
  });
  return sessionFlushInFlight;
}

async function flushSessionQueue(): Promise<number> {
  if (typeof window === "undefined") return 0;
  const unsyncedList = safeParseJson<any[]>(
    safeGetItem(UNSYNCED_BEACON_SESSIONS_KEY), [], Array.isArray
  );
  const acknowledged = new Set<string>();

  for (const item of unsyncedList) {
    if (!item || !item.id) continue;
    try {
      await sqlApiClient.saveReadingSession(item);
      acknowledged.add(JSON.stringify(item));
    } catch {
      // Leave failures queued for the next online event or app launch.
    }
  }

  // A newer checkpoint may have been queued while awaiting the server. Remove
  // only the exact versions acknowledged, never replace the queue with an old snapshot.
  const latest = safeParseJson<any[]>(
    safeGetItem(UNSYNCED_BEACON_SESSIONS_KEY), [], Array.isArray
  );
  safeSetItem(UNSYNCED_BEACON_SESSIONS_KEY, JSON.stringify(
    latest.filter((item) => !acknowledged.has(JSON.stringify(item)))
  ));
  return acknowledged.size;
}

/**
 * Tính tổng thời gian đọc trong ngày và lịch sử các ngày của người dùng
 * bằng TỔNG (`SUM`) của tất cả các phiên đọc hợp lệ (`sessionId` khác nhau) trong ngày đó.
 * Tuyệt đối KHÔNG dùng một biến tổng cố định dễ bị ghi đè.
 */
export async function flushPendingPaperSessionsToServer(): Promise<void> {
  const key = "readplus_pending_paper_sessions_v1";
  const pending = safeParseJson<any[]>(safeGetItem(key), [], Array.isArray);
  for (const item of pending) {
    try {
      await sqlApiClient.savePaperSession(item);
      const latest = safeParseJson<any[]>(safeGetItem(key), [], Array.isArray);
      safeSetItem(key, JSON.stringify(latest.filter(entry => JSON.stringify(entry) !== JSON.stringify(item))));
    } catch { /* Keep the exact failed version for the next retry. */ }
  }
}

export function computeUserReadingTotalsFromSessions(
  candidateUserIds: (string | undefined | null)[],
  existingHistoryByDate?: Record<string, { minutes: number; pages: number }>
): {
  minutesToday: number;
  secondsToday: number;
  pagesToday: number;
  totalMinutesAllTime: number;
  totalPagesAllTime: number;
  readingHistoryByDate: Record<string, { minutes: number; pages: number }>;
  distinctDatesCount: number;
} {
  const todayStr = getLocalTodayDateStr();
  const normalizedSet = new Set<string>();
  for (const raw of candidateUserIds) {
    const n = normalizeAccountStorageId(raw);
    if (n && n !== "guest") normalizedSet.add(n);
  }
  if (normalizedSet.size === 0) {
    normalizedSet.add(getCurrentActiveAccountStorageId());
  }

  // Gom tất cả phiên đọc hợp lệ của người dùng theo `sessionId` duy nhất
  const sessionMapById = new Map<
    string,
    { dateIso: string; minutes: number; seconds: number; pages: number }
  >();

  if (typeof window !== "undefined") {
    const globalA = safeParseJson<any[]>(
      safeGetItem("readplus_global_reading_sessions_v1"),
      [],
      Array.isArray
    );
    const globalB = safeParseJson<any[]>(
      safeGetItem("readplus_all_reading_sessions_v1"),
      [],
      Array.isArray
    );
    const perUserSessions: any[] = [];
    for (const normUid of normalizedSet) {
      const hist = safeParseJson<any[]>(
        safeGetItem(getPerUserHistoryKey(normUid)),
        [],
        Array.isArray
      );
      perUserSessions.push(...hist);
    }

    for (const s of [...globalA, ...globalB, ...perUserSessions]) {
      if (!s || typeof s !== "object") continue;
      if (s.source === "quiz") continue;

      const sUid = normalizeAccountStorageId(s.uid || s.userId);
      const sEmail = normalizeAccountStorageId(s.userEmail);
      const isMatch =
        normalizedSet.has(sUid) ||
        (sEmail !== "guest" && normalizedSet.has(sEmail));
      if (!isMatch) continue;

      const dIso = String(s.dateIso || s.readingDate || "").slice(0, 10);
      if (!dIso) continue;
      const mins = Math.max(0, Math.round(Number(s.minutes) || 0));
      if (mins <= 0 || mins >= 300) continue;
      const secs = Math.max(
        mins * 60,
        Math.round(Number(s.elapsedSeconds) || mins * 60)
      );
      const pages = Math.max(
        1,
        Math.min(300, Math.round(Number(s.pagesRead || s.pages) || 1))
      );

      const sId = String(
        s.id ||
          s.sessionId ||
          `legacy-${sUid}-${dIso}-${String(s.bookTitle || "").trim().toLowerCase()}-${s.timestampMs || s.savedAt || mins}`
      );

      const prev = sessionMapById.get(sId);
      if (!prev) {
        sessionMapById.set(sId, {
          dateIso: dIso,
          minutes: mins,
          seconds: secs,
          pages,
        });
      } else {
        sessionMapById.set(sId, {
          dateIso: dIso,
          minutes: Math.max(prev.minutes, mins),
          seconds: Math.max(prev.seconds, secs),
          pages: Math.max(prev.pages, pages),
        });
      }
    }
  }

  // Tính SUM của tất cả các phiên đọc hợp lệ theo từng ngày (dateIso)
  const summedByDate: Record<
    string,
    { minutes: number; seconds: number; pages: number }
  > = {};

  // Nếu một ngày có bản ghi khôi phục trực tiếp của Admin (`gs-restored-`), kiểm tra các phiên đọc thực tế khác trong ngày
  for (const [, sess] of sessionMapById.entries()) {
    const curr = summedByDate[sess.dateIso] || {
      minutes: 0,
      seconds: 0,
      pages: 0,
    };
    curr.minutes = Math.min(299, curr.minutes + sess.minutes);
    curr.seconds = Math.min(299 * 60, curr.seconds + sess.seconds);
    curr.pages = Math.min(500, curr.pages + sess.pages);
    summedByDate[sess.dateIso] = curr;
  }

  const finalHistoryByDate: Record<string, { minutes: number; pages: number }> =
    {};

  // Giữ lại lịch sử các ngày cũ từ `existingHistoryByDate` nếu ngày đó không có phiên chi tiết trong localStorage
  if (existingHistoryByDate && typeof existingHistoryByDate === "object") {
    for (const [dKey, val] of Object.entries(existingHistoryByDate)) {
      if (!val || typeof val !== "object") continue;
      const m = Math.max(0, Math.round(Number(val.minutes) || 0));
      const p = Math.max(0, Math.round(Number(val.pages) || 0));
      if (m > 0 && m < 300) {
        finalHistoryByDate[dKey] = { minutes: m, pages: Math.max(1, p) };
      }
    }
  }

  // Ghi nhận tổng SUM của tất cả các phiên đọc trong từng ngày
  for (const [dKey, summed] of Object.entries(summedByDate)) {
    const existingDay = finalHistoryByDate[dKey];
    if (dKey === todayStr || !existingDay) {
      // Ngày hôm nay luôn lấy đúng SUM của tất cả các phiên đọc trong ngày (hoặc max nếu đã đồng bộ từ cloud cao hơn)
      finalHistoryByDate[dKey] = {
        minutes: Math.max(summed.minutes, existingDay?.minutes || 0),
        pages: Math.max(summed.pages, existingDay?.pages || 0),
      };
    } else {
      finalHistoryByDate[dKey] = {
        minutes: Math.max(summed.minutes, existingDay.minutes),
        pages: Math.max(summed.pages, existingDay.pages),
      };
    }
  }

  const todaySummed = summedByDate[todayStr];
  const todayHistory = finalHistoryByDate[todayStr];
  const minutesToday = todaySummed
    ? Math.max(todaySummed.minutes, todayHistory?.minutes || 0)
    : todayHistory?.minutes || 0;
  const secondsToday = todaySummed
    ? Math.max(todaySummed.seconds, minutesToday * 60)
    : minutesToday * 60;
  const pagesToday = todaySummed
    ? Math.max(todaySummed.pages, todayHistory?.pages || 0)
    : todayHistory?.pages || 0;

  let totalMinutesAllTime = 0;
  let totalPagesAllTime = 0;
  for (const dayVal of Object.values(finalHistoryByDate)) {
    totalMinutesAllTime += Math.max(0, Number(dayVal.minutes) || 0);
    totalPagesAllTime += Math.max(0, Number(dayVal.pages) || 0);
  }

  return {
    minutesToday,
    secondsToday,
    pagesToday,
    totalMinutesAllTime,
    totalPagesAllTime,
    readingHistoryByDate: finalHistoryByDate,
    distinctDatesCount: Object.keys(finalHistoryByDate).length,
  };
}

export function savePendingUnloadSession(params: {
  sessionId?: string;
  userId?: string;
  dateStr?: string;
  elapsedSeconds: number;
  sessionPages: number;
  bookId?: string;
  bookTitle?: string;
  bookAuthor?: string;
}): PendingUncommittedReadingSession | null {
  if (typeof window === "undefined") return null;
  const sec = Math.max(0, Math.floor(Number(params.elapsedSeconds) || 0));
  const minutesToCredit = completedReadingMinutes(sec);
  if (minutesToCredit < 1) return null;

  const effectiveUser = normalizeAccountStorageId(
    params.userId || getCurrentActiveAccountStorageId()
  );
  const dateStr = params.dateStr || getLocalTodayDateStr();
  const pagesToCredit = Math.max(1, Math.floor(Number(params.sessionPages) || 1));
  const bookId = String(params.bookId || "");
  const bookTitle = String(params.bookTitle || "Sách đang đọc trên READ+");
  const bookAuthor = String(params.bookAuthor || "Thư viện READ+");
  const now = Date.now();
  const sessionId =
    params.sessionId || `rs-${effectiveUser}-${now}`;

  // Đồng thời upsert ngay vào danh sách phiên đọc theo đúng sessionId và gửi sendBeacon
  upsertReadingSessionById({
    sessionId,
    userId: params.userId || effectiveUser,
    dateStr,
    elapsedSeconds: sec,
    sessionPages: pagesToCredit,
    bookId,
    bookTitle,
    bookAuthor,
    useBeacon: true,
  });

  try {
    const rawList = safeGetItem(PENDING_UNLOAD_SESSIONS_KEY);
    const existingList = safeParseJson<PendingUncommittedReadingSession[]>(
      rawList,
      [],
      Array.isArray
    );

    const duplicateIdx = existingList.findIndex(
      (item) =>
        item &&
        (item.id === sessionId ||
          item.sessionId === sessionId ||
          (item.userId === effectiveUser &&
            item.dateStr === dateStr &&
            item.bookId === bookId &&
            Math.abs(now - (Number(item.savedAt) || 0)) < 4000))
    );

    const record: PendingUncommittedReadingSession = {
      id: sessionId,
      sessionId,
      userId: effectiveUser,
      dateStr,
      elapsedSeconds: sec,
      minutesToCredit,
      pagesToCredit,
      bookId,
      bookTitle,
      bookAuthor,
      savedAt: now,
    };

    if (duplicateIdx >= 0) {
      existingList[duplicateIdx] = {
        ...existingList[duplicateIdx],
        id: sessionId,
        sessionId,
        elapsedSeconds: Math.max(existingList[duplicateIdx].elapsedSeconds, sec),
        minutesToCredit: Math.max(
          existingList[duplicateIdx].minutesToCredit,
          minutesToCredit
        ),
        pagesToCredit: Math.max(
          existingList[duplicateIdx].pagesToCredit,
          pagesToCredit
        ),
        savedAt: now,
      };
    } else {
      existingList.push(record);
    }

    safeSetItem(
      PENDING_UNLOAD_SESSIONS_KEY,
      JSON.stringify(existingList.slice(-50))
    );

    const resetState: PersistedReadingTimerState = {
      sessionId: "",
      isReading: false,
      isPaused: false,
      elapsedSeconds: 0,
      accumulatedMs: 0,
      lastTickAt: null,
      sessionPages: 1,
      bookId,
      bookTitle,
      bookAuthor,
      userId: effectiveUser,
      dateStr,
    };
    safeSetItem(getPerUserTimerKey(effectiveUser), JSON.stringify(resetState));

    return record;
  } catch {
    return null;
  }
}

export function consumePendingUnloadSessionsForUser(
  candidateUserIds: string[]
): PendingUncommittedReadingSession[] {
  if (typeof window === "undefined") return [];
  try {
    const rawList = safeGetItem(PENDING_UNLOAD_SESSIONS_KEY);
    const allPending = safeParseJson<PendingUncommittedReadingSession[]>(
      rawList,
      [],
      Array.isArray
    );
    if (allPending.length === 0) return [];

    const normalizedCandidates = new Set(
      candidateUserIds
        .filter(Boolean)
        .map((id) => normalizeAccountStorageId(id))
    );
    if (normalizedCandidates.size === 0) {
      normalizedCandidates.add(getCurrentActiveAccountStorageId());
    }

    const matched: PendingUncommittedReadingSession[] = [];
    const remaining: PendingUncommittedReadingSession[] = [];

    for (const item of allPending) {
      if (!item || typeof item !== "object") continue;
      const itemUser = normalizeAccountStorageId(item.userId);
      if (normalizedCandidates.has(itemUser)) {
        matched.push(item);
      } else {
        remaining.push(item);
      }
    }

    if (matched.length > 0) {
      safeSetItem(PENDING_UNLOAD_SESSIONS_KEY, JSON.stringify(remaining));
    }

    return matched;
  } catch {
    return [];
  }
}

export function loadReadingTimerState(
  userId?: string
): PersistedReadingTimerState {
  if (typeof window === "undefined") {
    return { ...DEFAULT_READING_TIMER_STATE };
  }

  const effectiveUser = normalizeAccountStorageId(
    userId || getCurrentActiveAccountStorageId()
  );
  const todayStr = getLocalTodayDateStr();

  try {
    const perUserKey = getPerUserTimerKey(effectiveUser);
    let raw = safeGetItem(perUserKey);

    if (!raw) {
      const globalRaw = safeGetItem(READING_TIMER_SESSION_KEY);
      if (globalRaw) {
        const parsedGlobal = safeParseJson<Record<string, any> | null>(
          globalRaw,
          null,
          (v) => typeof v === "object" && v !== null
        );
        if (
          parsedGlobal &&
          parsedGlobal.userId &&
          normalizeAccountStorageId(parsedGlobal.userId) === effectiveUser
        ) {
          raw = globalRaw;
        }
      }
    }

    if (!raw) {
      return {
        ...DEFAULT_READING_TIMER_STATE,
        userId: effectiveUser,
        dateStr: todayStr,
      };
    }

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return {
        ...DEFAULT_READING_TIMER_STATE,
        userId: effectiveUser,
        dateStr: todayStr,
      };
    }

    if (
      parsed.userId &&
      normalizeAccountStorageId(parsed.userId) !== effectiveUser
    ) {
      return {
        ...DEFAULT_READING_TIMER_STATE,
        userId: effectiveUser,
        dateStr: todayStr,
      };
    }

    const savedDateStr = String(parsed.dateStr || todayStr);
    const isReading = Boolean(parsed.isReading);
    const isPaused = Boolean(parsed.isPaused);
    const rawElapsedSeconds = Math.max(
      0,
      Math.floor(Number(parsed.elapsedSeconds) || 0)
    );
    const accumulatedMs =
      typeof parsed.accumulatedMs === "number" && parsed.accumulatedMs >= 0
        ? Math.max(rawElapsedSeconds * 1000, Math.floor(parsed.accumulatedMs))
        : rawElapsedSeconds * 1000;
    const elapsedSeconds = Math.floor(accumulatedMs / 1000);
    const lastTickAt =
      typeof parsed.lastTickAt === "number" && parsed.lastTickAt > 0
        ? parsed.lastTickAt
        : null;
    const startTime =
      typeof parsed.startTime === "number" && parsed.startTime > 0
        ? parsed.startTime
        : lastTickAt;
    const pendingSeconds =
      typeof parsed.pendingSeconds === "number" && parsed.pendingSeconds >= 0
        ? Math.floor(parsed.pendingSeconds)
        : 0;
    const lastSavedTimestamp =
      typeof parsed.lastSavedTimestamp === "number" && parsed.lastSavedTimestamp > 0
        ? parsed.lastSavedTimestamp
        : null;
    const sessionPages = Math.max(
      1,
      Math.floor(Number(parsed.sessionPages) || 1)
    );
    const bookId = String(parsed.bookId || "");
    const bookTitle = String(parsed.bookTitle || "");
    const bookAuthor = String(parsed.bookAuthor || "");
    const sessionId = String(parsed.sessionId || "");

    if (savedDateStr !== todayStr) {
      if (elapsedSeconds >= 5) {
        savePendingUnloadSession({
          sessionId: sessionId || undefined,
          userId: effectiveUser,
          dateStr: savedDateStr,
          elapsedSeconds,
          sessionPages,
          bookId,
          bookTitle,
          bookAuthor,
        });
      }
      return {
        ...DEFAULT_READING_TIMER_STATE,
        bookId,
        bookTitle,
        bookAuthor,
        userId: effectiveUser,
        dateStr: todayStr,
      };
    }

    // TUYỆT ĐỐI KHÔNG cộng bù (Date.now() - lastTickAt) khi load từ localStorage
    // vì thời gian đọc thực tế đã được lưu định kỳ và ngay khi ẩn tab/tạm dừng.
    return {
      sessionId,
      isReading,
      isPaused,
      startTime,
      pendingSeconds,
      lastSavedTimestamp,
      elapsedSeconds,
      accumulatedMs,
      lastTickAt,
      sessionPages,
      bookId,
      bookTitle,
      bookAuthor,
      userId: effectiveUser,
      dateStr: todayStr,
    };
  } catch {
    return {
      ...DEFAULT_READING_TIMER_STATE,
      userId: effectiveUser,
      dateStr: todayStr,
    };
  }
}

export function saveReadingTimerState(
  state: PersistedReadingTimerState,
  emitSyncEvent = true
): void {
  if (typeof window === "undefined") return;
  try {
    const effectiveUser = normalizeAccountStorageId(
      state.userId || getCurrentActiveAccountStorageId()
    );
    const todayStr = state.dateStr || getLocalTodayDateStr();
    const safeElapsedSec = Math.max(0, Math.floor(Number(state.elapsedSeconds) || 0));
    const safeAccumulatedMs =
      typeof state.accumulatedMs === "number" && state.accumulatedMs >= 0
        ? Math.floor(state.accumulatedMs)
        : safeElapsedSec * 1000;
    const totalSec = Math.floor(safeAccumulatedMs / 1000);
    const activeSessionId = state.sessionId || "";
    const creditedInfo = activeSessionId
      ? getCreditedMinutesForSession(activeSessionId)
      : { creditedMinutes: 0, creditedPages: 0, lastSavedTimestamp: 0 };
    const safePendingSeconds =
      typeof state.pendingSeconds === "number" && state.pendingSeconds >= 0
        ? Math.floor(state.pendingSeconds)
        : Math.max(0, totalSec - creditedInfo.creditedMinutes * 60);
    // localStorage ONLY stores the active session timer state (startTime, pendingSeconds, lastSavedTimestamp, etc.), NEVER totalMinutes
    const enrichedState: PersistedReadingTimerState = {
      sessionId: activeSessionId,
      isReading: Boolean(state.isReading),
      isPaused: Boolean(state.isPaused),
      startTime: state.startTime ?? state.lastTickAt ?? null,
      pendingSeconds: safePendingSeconds,
      lastSavedTimestamp:
        state.lastSavedTimestamp ?? (creditedInfo.lastSavedTimestamp || null),
      elapsedSeconds: totalSec,
      accumulatedMs: safeAccumulatedMs,
      lastTickAt: state.lastTickAt ?? null,
      sessionPages: Math.max(1, Math.floor(Number(state.sessionPages) || 1)),
      bookId: String(state.bookId || ""),
      bookTitle: String(state.bookTitle || ""),
      bookAuthor: String(state.bookAuthor || ""),
      userId: effectiveUser,
      dateStr: todayStr,
    };
    const serialized = JSON.stringify(enrichedState);

    safeSetItem(getPerUserTimerKey(effectiveUser), serialized);

    if (emitSyncEvent) {
      window.dispatchEvent(
        new CustomEvent(READING_TIMER_SYNC_EVENT, { detail: enrichedState })
      );
    }
  } catch {}
}

export function formatTimerHHMMSS(totalSec: number): string {
  const safeSec = Math.max(0, Math.floor(Number(totalSec) || 0));
  const hrs = Math.floor(safeSec / 3600);
  const mins = Math.floor((safeSec % 3600) / 60);
  const secs = safeSec % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, "0")).join(":");
}

export function formatTimerMMSSOrHHMMSS(totalSec: number): string {
  const safeSec = Math.max(0, Math.floor(Number(totalSec) || 0));
  const hrs = Math.floor(safeSec / 3600);
  const mins = Math.floor((safeSec % 3600) / 60);
  const secs = safeSec % 60;
  if (hrs > 0) {
    return [hrs, mins, secs].map((v) => String(v).padStart(2, "0")).join(":");
  }
  return [mins, secs].map((v) => String(v).padStart(2, "0")).join(":");
}

/**
 * 1. AUTO-MIGRATION: Quét toàn bộ tất cả các key đang tồn tại trong `localStorage` của trình duyệt.
 * Nếu phát hiện dữ liệu người dùng, sách, lịch sử đọc (logs/sessions), số phút đọc hoặc streak
 * ở các key phiên bản cũ (`reading_stats`, `reading_logs`, `readplus_reading_time_v1`, `readplus_reading_stats_v1`, v.v.),
 * tự động gộp (merge) và khôi phục sang cấu trúc state hiện tại mà không làm mất dữ liệu hôm nay!
 */
export function scanAndMergeAllLegacyLocalStorageData(activeUserId?: string): {
  mergedStats: Record<string, any> | null;
  mergedJournals: any[];
  mergedSessionsCount: number;
} {
  if (typeof window === "undefined" || !window.localStorage) {
    return { mergedStats: null, mergedJournals: [], mergedSessionsCount: 0 };
  }

  const todayStr = getLocalTodayDateStr();
  const activeNorm = normalizeAccountStorageId(
    activeUserId || getCurrentActiveAccountStorageId()
  );

  const allKeys: string[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k) allKeys.push(k);
    }
  } catch {}

  const globalSessionsA = safeParseJson<any[]>(
    safeGetItem("readplus_global_reading_sessions_v1"),
    [],
    Array.isArray
  );
  const globalSessionsB = safeParseJson<any[]>(
    safeGetItem("readplus_all_reading_sessions_v1"),
    [],
    Array.isArray
  );
  const globalSessions: any[] = [];
  const seenSessionIds = new Set<string>();
  for (const s of [...globalSessionsA, ...globalSessionsB]) {
    if (!s || typeof s !== "object") continue;
    const sId = String(s.id || "");
    if (sId && seenSessionIds.has(sId)) continue;
    if (sId) seenSessionIds.add(sId);
    globalSessions.push(s);
  }

  const legacyStatsCandidates: Record<string, any>[] = [];
  const mergedJournalsMap = new Map<string, any>();

  // Quét mọi key trong localStorage
  for (const key of allKeys) {
    const raw = safeGetItem(key);
    if (!raw) continue;

    // A. Các key chứa thống kê / thời gian đọc / streak của đúng tài khoản hiện tại (không lấy từ guest chung)
    const isStatsKey =
      activeNorm !== "guest" &&
      (key === `reading_stats_${activeNorm}` ||
        key === `readplus_stats_${activeNorm}` ||
        key === `readplus_reading_stats_v1_${activeNorm}` ||
        key === `readplus_reading_time_v1_${activeNorm}` ||
        (activeUserId &&
          (key === `reading_stats_${activeUserId}` ||
            key === `readplus_stats_${activeUserId}` ||
            key === `readplus_reading_stats_v1_${activeUserId}`)));

    if (isStatsKey) {
      const parsed = safeParseJson<Record<string, any> | null>(
        raw,
        null,
        (v) => typeof v === "object" && v !== null && !Array.isArray(v)
      );
      if (parsed) {
        legacyStatsCandidates.push(parsed);
      }
    }

    // B. Chỉ đọc key Nhật ký đọc riêng của đúng tài khoản hiện tại (không copy reading_logs dùng chung)
    const isJournalKey =
      activeNorm !== "guest" &&
      (key === `reading_logs_${activeNorm}` ||
        key === `readplus_journal_entries_v1_${activeNorm}` ||
        (activeUserId &&
          (key === `reading_logs_${activeUserId}` ||
            key === `readplus_journal_entries_v1_${activeUserId}`)));

    if (isJournalKey) {
      const arr = safeParseJson<any[]>(raw, [], Array.isArray);
      for (const item of arr) {
        if (item && typeof item === "object" && item.id) {
          if (!String(item.id).startsWith("j-sample-")) {
            mergedJournalsMap.set(String(item.id), item);
          }
        }
      }
    }

    // C. Các key chứa danh sách phiên đọc (CHỈ lọc trùng theo unique sessionId để bảo toàn mọi phiên đọc trong cùng một ngày!)
    if (
      key === "readplus_all_reading_sessions_v1" ||
      key === "readplus_global_reading_sessions_v1" ||
      key === "reading_sessions" ||
      key.startsWith("readplus_history_")
    ) {
      const arr = safeParseJson<any[]>(raw, [], Array.isArray);
      const extractedUser = key.startsWith("readplus_history_")
        ? key.replace("readplus_history_", "")
        : "";
      for (let idx = 0; idx < arr.length; idx++) {
        const s = arr[idx];
        if (!s || typeof s !== "object") continue;
        const mins = Math.max(0, Math.round(Number(s.minutes || s.readingMinutes || s.duration) || 0));
        if (mins <= 0 || mins >= 300) continue;
        const resolvedUid = String(s.uid || extractedUser || "").trim();
        const normUid = normalizeAccountStorageId(resolvedUid);
        if (!resolvedUid || normUid === "guest") continue;
        const dIso = String(s.dateIso || s.readingDate || "").slice(0, 10);
        const cleanBook = String(s.bookTitle || "Sách đọc trên READ+").trim();
        const sId = String(
          s.id ||
            s.sessionId ||
            `gs-legacy-${normUid}-${dIso}-${cleanBook}-${s.timestampMs || s.savedAt || mins}-${idx}`
        );

        if (!seenSessionIds.has(sId)) {
          seenSessionIds.add(sId);
          globalSessions.push({
            id: sId,
            uid: resolvedUid,
            userName: s.userName || s.studentName || resolvedUid,
            userEmail: s.userEmail || "",
            studentClass: s.studentClass || "",
            dateIso: dIso,
            displayDate: dIso.split("-").reverse().join("/"),
            timestampMs: s.timestampMs || s.savedAt || 0,
            bookId: s.bookId || "",
            bookTitle: cleanBook,
            author: s.author || s.bookAuthor || "Thư viện READ+",
            minutes: mins,
            pagesRead: Math.max(1, Math.round(Number(s.pagesRead || s.pages) || Math.ceil(mins * 0.8))),
            source: s.source || "ebook_timer",
          });
        }
      }
    }
  }

  // Hợp nhất toàn bộ legacyStatsCandidates cho tài khoản hiện tại
  let mergedStats: Record<string, any> | null = null;
  if (legacyStatsCandidates.length > 0) {
    const combinedHistoryByDate: Record<string, { minutes: number; pages: number }> = {};
    let maxMinsToday = 0;
    let maxMinsWeek = 0;
    let maxLifetimeMinutes = 0;
    const weekStart = getVietnamWeekDays()[0].dateStr;
    let maxSecsToday = 0;
    let maxPagesToday = 0;
    let maxPagesWeek = 0;
    let maxPagesRead = 0;
    let maxBooksFinished = 0;
    let maxCurrentStreak = 0;
    let maxLongestStreak = 0;
    let latestReadDate = "";

    for (const st of legacyStatsCandidates) {
      const mToday = Number(st.totalMinutesToday || st.minutesToday) || 0;
      const lifetimeMinutes = Math.max(
        Number(st.totalMinutes) || 0,
        Number(st.totalMinutesRead) || 0,
        Number(st.totalMinutesWeek) || 0,
        Number(st.readingTime) || 0
      );
      const sToday = Number(st.totalSecondsToday) || 0;
      const pToday = Number(st.totalPagesToday || st.pagesToday) || 0;
      const pWeek = Number(st.totalPagesWeek) || 0;
      const pRead = Number(st.totalPagesRead || st.totalPages || st.pagesRead) || 0;
      const bFin = Number(st.totalBooksFinished || st.booksFinished) || 0;
      const cStreak = Number(st.currentStreak || st.streak || st.readingStreak) || 0;
      const lStreak = Number(st.longestStreak || st.maxStreak) || 0;
      const rDate = String(st.lastReadDate || st.lastSessionDate || "").slice(0, 10);

      if (rDate === todayStr) {
        if (mToday > 0 && mToday < 300) maxMinsToday = Math.max(maxMinsToday, Math.round(mToday));
        if (sToday > 0 && sToday < 18000) maxSecsToday = Math.max(maxSecsToday, Math.round(sToday));
        if (pToday > 0 && pToday < 1000) maxPagesToday = Math.max(maxPagesToday, Math.round(pToday));
      }
      if (Number.isFinite(lifetimeMinutes)) {
        maxLifetimeMinutes = Math.max(maxLifetimeMinutes, Math.round(lifetimeMinutes));
      }
      maxMinsWeek = Math.max(
        maxMinsWeek,
        getStoredVietnamWeekMinutes(Number(st.totalMinutesWeek), rDate, weekStart, todayStr)
      );
      if (pWeek > 0 && pWeek < 3000) maxPagesWeek = Math.max(maxPagesWeek, Math.round(pWeek));
      if (pRead > 0 && pRead < 10000) maxPagesRead = Math.max(maxPagesRead, Math.round(pRead));
      if (bFin > 0 && bFin < 500) maxBooksFinished = Math.max(maxBooksFinished, Math.round(bFin));
      if (cStreak > 0 && cStreak < 366) maxCurrentStreak = Math.max(maxCurrentStreak, Math.round(cStreak));
      if (lStreak > 0 && lStreak < 366) maxLongestStreak = Math.max(maxLongestStreak, Math.round(lStreak));
      if (rDate && rDate > latestReadDate) latestReadDate = rDate;

      if (st.readingHistoryByDate && typeof st.readingHistoryByDate === "object") {
        for (const [dKey, dVal] of Object.entries(st.readingHistoryByDate)) {
          if (!dVal || typeof dVal !== "object") continue;
          const dm = Math.max(0, Math.round(Number((dVal as any).minutes) || 0));
          const dp = Math.max(0, Math.round(Number((dVal as any).pages) || 0));
          if (dm > 0 && dm < 300) {
            const prev = combinedHistoryByDate[dKey] || { minutes: 0, pages: 0 };
            combinedHistoryByDate[dKey] = {
              minutes: Math.max(prev.minutes, dm),
              pages: Math.max(prev.pages, dp),
            };
          }
        }
      }
    }

    const historyDatesCount = Object.keys(combinedHistoryByDate).length;
    const sumHistoryMinutes = Object.values(combinedHistoryByDate).reduce(
      (sum, item) => sum + (Number(item.minutes) || 0),
      0
    );
    const sumHistoryPages = Object.values(combinedHistoryByDate).reduce(
      (sum, item) => sum + (Number(item.pages) || 0),
      0
    );

    const existingRawStats =
      safeGetItem(getPerUserStatsKey(activeNorm)) ||
      safeGetItem(`reading_stats_${activeNorm}`) ||
      (activeUserId ? safeGetItem(`readplus_stats_${activeUserId}`) : null);
    const existingParsedStats = safeParseJson<Record<string, any>>(
      existingRawStats,
      {},
      (v) => typeof v === "object" && v !== null && !Array.isArray(v)
    );
    const existingStoredMinutes = Math.max(
      0,
      Number(existingParsedStats.totalMinutes) || 0,
      Number(existingParsedStats.totalMinutesRead) || 0,
      Number(existingParsedStats.totalMinutesWeek) || 0
    );

    const datedWeekMinutes = Object.entries(combinedHistoryByDate).reduce(
      (sum, [date, item]) => sum + getStoredVietnamWeekMinutes(item.minutes, date, weekStart, todayStr),
      0
    );
    maxMinsWeek = Math.max(maxMinsWeek, maxMinsToday, datedWeekMinutes);
    const totalMinutes = Math.max(existingStoredMinutes, maxLifetimeMinutes, maxMinsWeek, sumHistoryMinutes);
    maxPagesRead = Math.max(maxPagesRead, maxPagesToday, sumHistoryPages);
    maxPagesWeek = Math.max(maxPagesWeek, maxPagesToday, sumHistoryPages);
    maxCurrentStreak = Math.max(maxCurrentStreak, maxLongestStreak, historyDatesCount);
    maxLongestStreak = Math.max(maxLongestStreak, maxCurrentStreak);

    mergedStats = {
      ...existingParsedStats,
      totalMinutes,
      totalMinutesRead: totalMinutes,
      totalMinutesToday: maxMinsToday,
      totalMinutesWeek: maxMinsWeek,
      totalSecondsToday: Math.max(maxSecsToday, maxMinsToday * 60),
      totalPagesToday: maxPagesToday,
      totalPagesWeek: maxPagesWeek,
      totalPagesRead: maxPagesRead,
      totalBooksFinished: maxBooksFinished,
      currentStreak: maxCurrentStreak,
      longestStreak: maxLongestStreak,
      lastReadDate: latestReadDate,
      lastSessionDate: latestReadDate,
      readingHistoryByDate: combinedHistoryByDate,
    };

    const serializedStats = JSON.stringify(mergedStats);
    safeSetItem(getPerUserStatsKey(activeNorm), serializedStats);
    safeSetItem(`reading_stats_${activeNorm}`, serializedStats);
    if (activeUserId) {
      safeSetItem(`reading_stats_${activeUserId}`, serializedStats);
      safeSetItem(`readplus_stats_${activeUserId}`, serializedStats);
    }
  }

  const mergedJournals = Array.from(mergedJournalsMap.values());
  if (mergedJournals.length > 0) {
    const serializedJournals = JSON.stringify(mergedJournals);
    safeSetItem(`reading_logs_${activeNorm}`, serializedJournals);
    if (activeUserId) {
      safeSetItem(`reading_logs_${activeUserId}`, serializedJournals);
    }
  }

  if (globalSessions.length > 0) {
    const serializedGlobal = JSON.stringify(globalSessions.slice(0, 800));
    safeSetItem("readplus_global_reading_sessions_v1", serializedGlobal);
    safeSetItem("readplus_all_reading_sessions_v1", serializedGlobal);
  }

  return {
    mergedStats,
    mergedJournals,
    mergedSessionsCount: globalSessions.length,
  };
}

/**
 * Quét toàn bộ danh sách tài khoản người dùng / học sinh trong hệ thống (`users`, `students`, `accounts`, `registrations`)
 * và toàn bộ các key trong `localStorage` để tự động khôi phục dữ liệu hôm nay và các ngày trước.
 */
export function restoreAllAccountsTodayDataAndStreak(options?: {
  forceCreditTodayIfDropped?: boolean;
  activeUserId?: string;
}): RestoreAllAccountsResult {
  const todayStr = getLocalTodayDateStr();
  const activeUserNorm = normalizeAccountStorageId(
    options?.activeUserId || getCurrentActiveAccountStorageId()
  );

  if (typeof window === "undefined") {
    return {
      restoredCount: 0,
      totalScanned: 0,
      currentUserRestored: false,
      restoredCurrentAccountStats: null,
      accounts: [],
    };
  }

  // Chạy quét và gộp các key cũ trước tiên
  scanAndMergeAllLegacyLocalStorageData(options?.activeUserId);

  const accountMap = new Map<
    string,
    {
      accountId: string;
      aliases: Set<string>;
      displayName: string;
      className?: string;
      email?: string;
    }
  >();

  const registerCandidate = (
    rawId: string | undefined | null,
    displayName?: string,
    className?: string,
    email?: string,
    extraAliases: (string | undefined | null)[] = []
  ) => {
    const norm = normalizeAccountStorageId(rawId);
    if (!norm) return;
    if (norm === "doanthanhsang26@gmail.com") return;
    const existing = accountMap.get(norm);
    const aliasSet = existing ? existing.aliases : new Set<string>([norm]);
    for (const al of extraAliases) {
      const nAl = normalizeAccountStorageId(al);
      if (nAl && nAl !== "guest") aliasSet.add(nAl);
    }
    if (email) {
      const nEm = normalizeAccountStorageId(email);
      if (nEm && nEm !== "guest") aliasSet.add(nEm);
    }
    accountMap.set(norm, {
      accountId: norm,
      aliases: aliasSet,
      displayName:
        displayName ||
        existing?.displayName ||
        (norm === "guest" ? "Tài khoản trên trình duyệt này" : norm),
      className: className || existing?.className,
      email: email || existing?.email,
    });
  };

  try {
    const rawRegs =
      safeGetItem("readplus_khkt_registrations") ||
      safeGetItem("readplus_khkt_registrations_v1");
    const regs = safeParseJson<any[]>(rawRegs, [], Array.isArray);
    for (const r of regs) {
      if (!r || typeof r !== "object") continue;
      const primaryId = r.uid || r.id || (r.cccdNumber ? `khkt-cccd-${r.cccdNumber}` : "");
      registerCandidate(
        primaryId,
        r.studentName || "Học sinh",
        r.className,
        r.email,
        [r.id, r.uid, r.email, r.studentName, r.cccdNumber ? `khkt-cccd-${r.cccdNumber}` : ""]
      );
    }
  } catch {}

  const globalSessionsRawA = safeParseJson<any[]>(
    safeGetItem("readplus_global_reading_sessions_v1"),
    [],
    Array.isArray
  );
  const globalSessionsRawB = safeParseJson<any[]>(
    safeGetItem("readplus_all_reading_sessions_v1"),
    [],
    Array.isArray
  );
  const seenGlobalIds = new Set<string>();
  const globalSessions: any[] = [];
  for (const s of [...globalSessionsRawA, ...globalSessionsRawB]) {
    if (!s || typeof s !== "object") continue;
    const sId = String(s.id || "");
    if (sId && seenGlobalIds.has(sId)) continue;
    if (sId) seenGlobalIds.add(sId);
    globalSessions.push(s);
  }
  for (const s of globalSessions) {
    if (!s || typeof s !== "object") continue;
    const uid = s.uid || s.userEmail || s.userName;
    if (uid) {
      registerCandidate(uid, s.userName || uid, s.studentClass, s.userEmail, [
        s.uid,
        s.userEmail,
        s.userName,
      ]);
    }
  }

  const paperSessions = safeParseJson<any[]>(
    safeGetItem("readplus_paper_reading_sessions_v1"),
    [],
    Array.isArray
  );
  for (const ps of paperSessions) {
    if (!ps || typeof ps !== "object") continue;
    const uid = ps.uid || ps.studentEmail || ps.studentName;
    if (uid) {
      registerCandidate(uid, ps.studentName || uid, ps.studentClass, ps.studentEmail, [
        ps.uid,
        ps.studentEmail,
        ps.studentName,
      ]);
    }
  }

  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if (k.startsWith("readplus_stats_")) {
        registerCandidate(k.replace("readplus_stats_", ""));
      } else if (k.startsWith("reading_stats_")) {
        registerCandidate(k.replace("reading_stats_", ""));
      } else if (k.startsWith("readplus_reading_stats_v1_")) {
        registerCandidate(k.replace("readplus_reading_stats_v1_", ""));
      }
    }
  } catch {}

  registerCandidate(activeUserNorm);

  const pendingSessions = safeParseJson<PendingUncommittedReadingSession[]>(
    safeGetItem(PENDING_UNLOAD_SESSIONS_KEY),
    [],
    Array.isArray
  );

  let restoredCount = 0;
  let currentUserRestored = false;
  let restoredCurrentAccountStats: Record<string, any> | null = null;
  const restoredAccountsSummary: AccountOptionForRestore[] = [];

  for (const [accId, info] of accountMap.entries()) {
    const statsKey1 = getPerUserStatsKey(accId);
    const statsKey2 = `reading_stats_${accId}`;
    const statsKey3 = `readplus_reading_stats_v1_${accId}`;
    const rawSaved =
      safeGetItem(statsKey1) ||
      safeGetItem(statsKey2) ||
      safeGetItem(statsKey3);

    const savedStats = safeParseJson<Record<string, any>>(
      rawSaved,
      {},
      (v) => typeof v === "object" && v !== null && !Array.isArray(v)
    );
    const hasExistingPersonalStats = Boolean(
      rawSaved &&
        ((Number(savedStats.totalMinutesWeek) || 0) > 0 ||
          (Number(savedStats.totalMinutesToday) || 0) > 0 ||
          (Number(savedStats.totalPagesRead) || 0) > 0 ||
          (Number(savedStats.currentStreak) || 0) > 0)
    );
    if (hasExistingPersonalStats && !options?.forceCreditTodayIfDropped) {
      if (accId === activeUserNorm) {
        restoredCurrentAccountStats = savedStats;
      }
      continue;
    }

    let sessionMinsToday = 0;
    let sessionMinsTotal = 0;
    let sessionPagesToday = 0;
    let sessionPagesTotal = 0;
    const distinctDates = new Set<string>();
    const historyRecords: any[] = [];
    const summedSessionsByDate: Record<string, { minutes: number; pages: number }> = {};
    const historyByDate: Record<string, { minutes: number; pages: number }> = {
      ...(savedStats.readingHistoryByDate &&
      typeof savedStats.readingHistoryByDate === "object"
        ? savedStats.readingHistoryByDate
        : {}),
    };

    for (const s of globalSessions) {
      if (!s || typeof s !== "object") continue;
      if (s.source === "quiz") continue;
      const sUid = normalizeAccountStorageId(s.uid);
      const sEmail = normalizeAccountStorageId(s.userEmail);
      const sName = normalizeAccountStorageId(s.userName);
      const matched =
        info.aliases.has(sUid) ||
        (sEmail !== "guest" && info.aliases.has(sEmail)) ||
        (sName !== "guest" && info.aliases.has(sName));
      if (!matched) continue;

      const m = Math.max(0, Math.round(Number(s.minutes) || 0));
      const p = Math.max(0, Math.round(Number(s.pagesRead) || 0));
      const dIso = String(s.dateIso || "").slice(0, 10);
      if (m > 0 && m < 300) {
        sessionMinsTotal += m;
        if (dIso === todayStr) {
          sessionMinsToday += m;
        }
        if (dIso) {
          distinctDates.add(dIso);
          const prevSum = summedSessionsByDate[dIso] || { minutes: 0, pages: 0 };
          summedSessionsByDate[dIso] = {
            minutes: Math.min(299, prevSum.minutes + m),
            pages: Math.min(500, prevSum.pages + (p || Math.ceil(m * 0.5))),
          };
          const prevDay = historyByDate[dIso] || { minutes: 0, pages: 0 };
          historyByDate[dIso] = {
            minutes: Math.max(prevDay.minutes, summedSessionsByDate[dIso].minutes),
            pages: Math.max(prevDay.pages, summedSessionsByDate[dIso].pages),
          };
        }
        historyRecords.push({
          id: s.id,
          dateIso: dIso,
          minutes: m,
          pagesRead: p,
          bookId: s.bookId,
          bookTitle: s.bookTitle,
        });
      }
      if (p > 0 && p < 1000) {
        sessionPagesTotal += p;
        if (dIso === todayStr) {
          sessionPagesToday += p;
        }
      }
    }

    for (const ps of paperSessions) {
      if (!ps || typeof ps !== "object") continue;
      const pUid = normalizeAccountStorageId(ps.uid);
      const pEmail = normalizeAccountStorageId(ps.studentEmail);
      const pName = normalizeAccountStorageId(ps.studentName);
      const matched =
        info.aliases.has(pUid) ||
        (pEmail !== "guest" && info.aliases.has(pEmail)) ||
        (pName !== "guest" && info.aliases.has(pName));
      if (!matched) continue;

      const m = Math.max(1, Math.round(Number(ps.durationMinutes) || 15));
      const p = Math.max(1, Math.round(Number(ps.pagesReadCount) || 5));
      const dIso = String(ps.readingDate || ps.completedAt || "").slice(0, 10);
      if (m > 0 && m < 300) {
        sessionMinsTotal += m;
        if (dIso === todayStr) sessionMinsToday += m;
        if (dIso) {
          distinctDates.add(dIso);
          const prevSum = summedSessionsByDate[dIso] || { minutes: 0, pages: 0 };
          summedSessionsByDate[dIso] = {
            minutes: Math.min(299, prevSum.minutes + m),
            pages: Math.min(500, prevSum.pages + p),
          };
          const prevDay = historyByDate[dIso] || { minutes: 0, pages: 0 };
          historyByDate[dIso] = {
            minutes: Math.max(prevDay.minutes, summedSessionsByDate[dIso].minutes),
            pages: Math.max(prevDay.pages, summedSessionsByDate[dIso].pages),
          };
        }
      }
      if (p > 0 && p < 1000) {
        sessionPagesTotal += p;
        if (dIso === todayStr) sessionPagesToday += p;
      }
    }

    const rawJournal =
      safeGetItem(`reading_logs_${accId}`) ||
      safeGetItem(`readplus_journal_entries_v1_${accId}`);
    const userJournals = safeParseJson<any[]>(rawJournal, [], Array.isArray);
    for (const j of userJournals) {
      if (!j || typeof j !== "object") continue;
      const m = Math.max(0, Math.round(Number(j.readingMinutes) || 0));
      const p =
        j.fromPage && j.toPage && j.toPage >= j.fromPage
          ? j.toPage - j.fromPage + 1
          : 0;
      const dIso = String(j.readingDate || j.createdAt || "").slice(0, 10);
      if (m > 0 && m < 300) {
        sessionMinsTotal += m;
        if (dIso === todayStr) sessionMinsToday += m;
        if (dIso) distinctDates.add(dIso);
      }
      if (p > 0 && p < 1000) {
        sessionPagesTotal += p;
        if (dIso === todayStr) sessionPagesToday += p;
      }
    }

    for (const pend of pendingSessions) {
      if (pend && info.aliases.has(normalizeAccountStorageId(pend.userId))) {
        const m = Math.max(1, Number(pend.minutesToCredit) || 1);
        const p = Math.max(1, Number(pend.pagesToCredit) || 1);
        sessionMinsTotal += m;
        sessionPagesTotal += p;
        if (pend.dateStr === todayStr) {
          sessionMinsToday += m;
          sessionPagesToday += p;
        }
        if (pend.dateStr) distinctDates.add(pend.dateStr);
      }
    }

    const activeTimerRaw = safeGetItem(getPerUserTimerKey(accId));
    const activeTimer = safeParseJson<PersistedReadingTimerState | null>(
      activeTimerRaw,
      null,
      (v) => typeof v === "object" && v !== null
    );
    if (activeTimer && activeTimer.elapsedSeconds > 0) {
      const timerMins = completedReadingMinutes(activeTimer.elapsedSeconds);
      const timerPages = Math.max(1, Number(activeTimer.sessionPages) || 1);
      if (timerMins > 0) {
        if (activeTimer.dateStr === todayStr) {
          sessionMinsToday = Math.max(sessionMinsToday, timerMins);
          sessionPagesToday = Math.max(sessionPagesToday, timerPages);
        }
        distinctDates.add(activeTimer.dateStr || todayStr);
      }
    }

    const dailyHistoryMap: Record<string, number> = {
      ...(savedStats.dailyHistory && typeof savedStats.dailyHistory === "object"
        ? savedStats.dailyHistory
        : {}),
    };
    for (const [dKey, val] of Object.entries(historyByDate)) {
      if (val && (Number(val.minutes) > 0 || Number(val.pages) > 0)) {
        distinctDates.add(dKey);
        const m = Math.max(0, Math.round(Number(val.minutes) || 0));
        if (m > 0) {
          dailyHistoryMap[dKey] = Math.max(Number(dailyHistoryMap[dKey]) || 0, m);
        }
      }
    }

    const prevCurrentStreak = Math.max(0, Math.round(Number(savedStats.currentStreak) || 0));
    const prevLongestStreak = Math.max(0, Math.round(Number(savedStats.longestStreak) || 0));
    const savedLastRead = String(savedStats.lastReadDate || savedStats.lastSessionDate || "").trim();
    const savedStatsAreFromToday = savedLastRead === todayStr;
    const prevMinsToday =
      savedStatsAreFromToday &&
      Number(savedStats.totalMinutesToday) > 0 && Number(savedStats.totalMinutesToday) < 300
        ? Math.round(Number(savedStats.totalMinutesToday))
        : 0;
    const prevMinsAllTime = Math.max(
      Number(savedStats.totalMinutes) || 0,
      Number(savedStats.totalMinutesRead) || 0,
      Number(savedStats.totalMinutesWeek) > 0 && Number(savedStats.totalMinutesWeek) < 3000
        ? Math.round(Number(savedStats.totalMinutesWeek))
        : 0
    );
    const prevPagesToday =
      savedStatsAreFromToday &&
      Number(savedStats.totalPagesToday) > 0 && Number(savedStats.totalPagesToday) < 1000
        ? Math.round(Number(savedStats.totalPagesToday))
        : 0;
    const prevPagesRead =
      Number(savedStats.totalPagesRead) > 0 && Number(savedStats.totalPagesRead) < 10000
        ? Math.round(Number(savedStats.totalPagesRead))
        : 0;

    const restoredMinsToday = Math.max(
      prevMinsToday,
      sessionMinsToday,
      Number(dailyHistoryMap[todayStr]) || 0,
      Number(historyByDate[todayStr]?.minutes) || 0
    );
    const restoredTotalAllTime = Math.max(
      prevMinsAllTime,
      restoredMinsToday,
      sessionMinsTotal
    );
    const restoredPagesToday = Math.max(prevPagesToday, sessionPagesToday);
    const restoredPagesRead = Math.max(
      prevPagesRead,
      restoredPagesToday,
      sessionPagesTotal
    );

    if (restoredMinsToday > 0 || restoredPagesToday > 0) {
      const prevTodayEntry = historyByDate[todayStr] || { minutes: 0, pages: 0 };
      historyByDate[todayStr] = {
        minutes: Math.max(Number(prevTodayEntry.minutes) || 0, restoredMinsToday),
        pages: Math.max(Number(prevTodayEntry.pages) || 0, restoredPagesToday),
      };
      if (restoredMinsToday > 0) {
        dailyHistoryMap[todayStr] = Math.max(
          Number(dailyHistoryMap[todayStr]) || 0,
          restoredMinsToday
        );
      }
      distinctDates.add(todayStr);
    }

    const qualifiedDates = new Set<string>(
      Object.keys(dailyHistoryMap).filter(
        (dKey) => (Number(dailyHistoryMap[dKey]) || 0) >= minStreakMinutesForDate(dKey)
      )
    );
    const countBack = (startKey: string): number => {
      let count = 0;
      let cursor = startKey;
      for (let i = 0; i < 4000 && qualifiedDates.has(cursor); i += 1) {
        count += 1;
        cursor = shiftVietnamDateKey(cursor, -1);
      }
      return count;
    };
    const yesterdayStr = shiftVietnamDateKey(todayStr, -1);
    const computedStreak = qualifiedDates.has(todayStr)
      ? countBack(todayStr)
      : qualifiedDates.has(yesterdayStr)
        ? countBack(yesterdayStr)
        : 0;

    const preservedPrevStreak = isStreakUnbrokenAsOf(savedLastRead, todayStr)
      ? prevCurrentStreak
      : 0;
    const nextStreak = Math.max(computedStreak, preservedPrevStreak);
    const nextLongest = Math.max(prevLongestStreak, nextStreak);

    let calendarWeekMins = 0;
    const weekDays = getVietnamWeekDays();
    for (const dayItem of weekDays) {
      const dKey = dayItem.dateStr;
      calendarWeekMins += Math.max(
        Number(dailyHistoryMap[dKey]) || 0,
        Number(historyByDate[dKey]?.minutes) || 0,
        dKey === todayStr ? restoredMinsToday : 0
      );
    }
    const restoredMinsWeek = Math.min(
      restoredTotalAllTime,
      Math.max(
        restoredMinsToday,
        calendarWeekMins,
        getStoredVietnamWeekMinutes(
          Number(savedStats.totalMinutesWeek), savedLastRead, weekDays[0].dateStr, todayStr
        )
      )
    );

    const hasEverRead =
      restoredMinsToday > 0 ||
      restoredTotalAllTime > 0 ||
      restoredPagesRead > 0 ||
      prevLongestStreak > 0 ||
      prevCurrentStreak > 0 ||
      distinctDates.size > 0;

    const nextLastReadDate =
      restoredMinsToday >= MIN_STREAK_MINUTES_PER_DAY
        ? savedLastRead > todayStr
          ? savedLastRead
          : todayStr
        : savedLastRead;

    const wasRestored =
      nextStreak > prevCurrentStreak ||
      restoredMinsToday > prevMinsToday ||
      restoredPagesToday > prevPagesToday ||
      restoredTotalAllTime > prevMinsAllTime;

    const nextStatsObj = {
      ...savedStats,
      totalMinutes: restoredTotalAllTime,
      totalMinutesRead: restoredTotalAllTime,
      totalMinutesToday: restoredMinsToday,
      totalMinutesWeek: restoredMinsWeek,
      totalSecondsToday: Math.max(
        savedStatsAreFromToday ? Number(savedStats.totalSecondsToday) || 0 : 0,
        restoredMinsToday * 60
      ),
      totalPagesToday: restoredPagesToday,
      totalPagesWeek: Math.max(
        Number(savedStats.totalPagesWeek) || 0,
        restoredPagesToday,
        restoredPagesRead
      ),
      totalPagesRead: restoredPagesRead,
      totalBooksFinished: Math.max(0, Number(savedStats.totalBooksFinished) || 0),
      currentStreak: nextStreak,
      longestStreak: nextLongest,
      lastReadDate: nextLastReadDate,
      lastSessionDate: nextLastReadDate,
      dailyHistory: dailyHistoryMap,
      readingHistoryByDate: historyByDate,
    };

    if (hasEverRead || rawSaved) {
      const serialized = JSON.stringify(nextStatsObj);
      safeSetItem(statsKey1, serialized);
      safeSetItem(statsKey2, serialized);
      safeSetItem(statsKey3, serialized);
      if (historyRecords.length > 0) {
        safeSetItem(
          getPerUserHistoryKey(accId),
          JSON.stringify(historyRecords.slice(0, 200))
        );
      }
    }

    if (wasRestored) {
      restoredCount++;
      if (accId === activeUserNorm || info.aliases.has(activeUserNorm)) {
        currentUserRestored = true;
      }
    }

    if (accId === activeUserNorm || info.aliases.has(activeUserNorm)) {
      restoredCurrentAccountStats = nextStatsObj;
    }

    restoredAccountsSummary.push({
      accountId: accId,
      displayName: info.displayName,
      className: info.className,
      email: info.email,
      currentStreak: nextStreak,
      longestStreak: nextLongest,
      minutesToday: restoredMinsToday,
      minutesWeek: restoredMinsWeek,
      pagesToday: restoredPagesToday,
      pagesTotal: restoredPagesRead,
    });
  }

  return {
    restoredCount,
    totalScanned: accountMap.size,
    currentUserRestored,
    restoredCurrentAccountStats,
    accounts: restoredAccountsSummary,
  };
}

/**
 * Khôi phục trực tiếp Chuỗi ngày đọc, Tổng số phút/trang & Bổ sung bản ghi lịch sử các ngày trước
 * cho 1 tài khoản cụ thể và lưu bền vững vào `localStorage` + global sessions.
 */
export function restoreSingleAccountDataAndStreak(params: {
  accountId: string;
  displayName?: string;
  className?: string;
  email?: string;
  streakDays: number;
  minutesToday: number;
  pagesToday: number;
  totalMinutesRead?: number;
  totalPagesRead?: number;
  bookId?: string;
  bookTitle?: string;
  bookAuthor?: string;
  historicalDateIso?: string;
  isDirectAdminOverride?: boolean;
}): Record<string, any> {
  const rawAccountId = String(params.accountId || "").trim();
  if (!rawAccountId) {
    return {};
  }
  const normId = normalizeAccountStorageId(rawAccountId);
  const todayStr = getLocalTodayDateStr();
  const targetDateIso =
    params.historicalDateIso && /^\d{4}-\d{2}-\d{2}$/.test(params.historicalDateIso)
      ? params.historicalDateIso
      : todayStr;

  const validMinutes = Math.max(0, Math.min(240, Math.round(Number(params.minutesToday) || 0)));
  const validPages =
    validMinutes > 0
      ? Math.max(
          1,
          Math.min(
            500,
            Math.round(Number(params.pagesToday) || Math.max(1, Math.round(validMinutes * 0.8)))
          )
        )
      : Math.max(0, Math.round(Number(params.pagesToday) || 0));

  const now = Date.now();
  const bookTitle = (params.bookTitle || "Sách đang đọc trên READ+").trim();
  const bookAuthor = (params.bookAuthor || "Thư viện READ+").trim();
  const canonicalSessionId = `gs-restored-${normId}-${targetDateIso}`;

  // 1. Lọc trùng CHỈ theo unique sessionId trong readplus_history_${normId} (TUYỆT ĐỐI KHÔNG gộp/xóa các phiên đọc khác nhau trong cùng một ngày)
  const histKey = getPerUserHistoryKey(normId);
  const rawExistingHist = safeParseJson<any[]>(safeGetItem(histKey), [], Array.isArray);
  const dedupBySessionIdMap = new Map<string, any>();

  for (let idx = 0; idx < rawExistingHist.length; idx++) {
    const item = rawExistingHist[idx];
    if (!item || typeof item !== "object") continue;
    const dIso = String(item.dateIso || "").slice(0, 10);
    const m = Math.max(0, Math.round(Number(item.minutes) || 0));
    if (!dIso || m <= 0 || m >= 300) continue;
    const itemSessionId = String(
      item.id ||
        item.sessionId ||
        `hist-${normId}-${dIso}-${item.bookTitle || ""}-${item.savedAt || idx}`
    );
    if (!dedupBySessionIdMap.has(itemSessionId)) {
      dedupBySessionIdMap.set(itemSessionId, {
        ...item,
        id: itemSessionId,
        dateIso: dIso,
        minutes: m,
        pagesRead: Math.max(1, Math.round(Number(item.pagesRead) || Math.ceil(m * 0.8))),
      });
    }
  }

  // Chỉ Upsert phiên đọc ngày nếu validMinutes > 0 (nếu Admin chỉ sửa tổng phút/chuỗi mà để trống phút ngày = 0 thì không tạo phiên 0 phút)
  if (validMinutes > 0) {
    dedupBySessionIdMap.set(canonicalSessionId, {
      id: canonicalSessionId,
      uid: rawAccountId,
      dateIso: targetDateIso,
      minutes: validMinutes,
      pagesRead: validPages,
      bookId: params.bookId || "",
      bookTitle,
      bookAuthor,
      savedAt: now,
    });
  }

  // 2. Upsert vào global reading sessions chỉ theo canonicalSessionId cho đúng học sinh này
  try {
    for (const gKey of ["readplus_global_reading_sessions_v1", "readplus_all_reading_sessions_v1"]) {
      const rawGlobal = safeGetItem(gKey);
      const rawList = safeParseJson<any[]>(rawGlobal, [], Array.isArray);
      const nextGlobalList: any[] = [];
      let replacedInPlace = false;

      const upsertedGlobalEntry =
        validMinutes > 0
          ? {
              id: canonicalSessionId,
              uid: rawAccountId,
              userName: params.displayName || rawAccountId,
              userEmail: params.email || "",
              studentClass: params.className || "",
              dateIso: targetDateIso,
              displayDate: targetDateIso.split("-").reverse().join("/"),
              timestampMs: now,
              bookId: params.bookId || "restored-book",
              bookTitle,
              author: bookAuthor,
              minutes: validMinutes,
              pagesRead: validPages,
              source: "ebook_timer",
            }
          : null;

      for (let idx = 0; idx < rawList.length; idx++) {
        const item = rawList[idx];
        if (!item || typeof item !== "object") continue;
        const isSameAccount =
          String(item.uid || "").trim() === rawAccountId ||
          normalizeAccountStorageId(item.uid) === normId;
        const itemDateIso = String(item.dateIso || "").slice(0, 10);
        const itemSid = String(
          item.id ||
            item.sessionId ||
            `gs-${normId}-${itemDateIso}-${item.bookTitle || ""}-${item.timestampMs || idx}`
        );

        if (isSameAccount) {
          const itemMins = Math.max(0, Math.round(Number(item.minutes) || 0));
          if (itemDateIso && itemSid !== canonicalSessionId && itemMins > 0 && itemMins < 300) {
            if (!dedupBySessionIdMap.has(itemSid)) {
              dedupBySessionIdMap.set(itemSid, {
                id: itemSid,
                uid: rawAccountId,
                dateIso: itemDateIso,
                minutes: itemMins,
                pagesRead: Math.max(1, Math.round(Number(item.pagesRead) || Math.ceil(itemMins * 0.8))),
                bookId: item.bookId || "",
                bookTitle: item.bookTitle || bookTitle,
                bookAuthor: item.author || bookAuthor,
                savedAt: item.timestampMs || now,
              });
            }
          }
          if (itemSid === canonicalSessionId && upsertedGlobalEntry) {
            if (!replacedInPlace) {
              nextGlobalList.push(upsertedGlobalEntry);
              replacedInPlace = true;
            }
            continue;
          }
        }
        nextGlobalList.push(item);
      }

      if (!replacedInPlace && upsertedGlobalEntry) {
        nextGlobalList.unshift(upsertedGlobalEntry);
      }
      safeSetItem(gKey, JSON.stringify(nextGlobalList.slice(0, 800)));
    }
  } catch {}

  const updatedHist = Array.from(dedupBySessionIdMap.values()).sort((a, b) =>
    String(b.dateIso).localeCompare(String(a.dateIso))
  );
  safeSetItem(histKey, JSON.stringify(updatedHist.slice(0, 200)));

  // 3. Tính lại (Recalculate) tổng phút/trang từ các phiên đọc
  const historyByDate: Record<string, { minutes: number; pages: number }> = {};
  let recalculatedTotalMinutes = 0;
  let recalculatedTotalPages = 0;
  let recalculatedMinutesToday = 0;
  let recalculatedPagesToday = 0;

  for (const rec of updatedHist) {
    const dIso = String(rec.dateIso || "").slice(0, 10);
    const m = Math.max(0, Math.round(Number(rec.minutes) || 0));
    const p = Math.max(1, Math.round(Number(rec.pagesRead) || 1));
    if (!dIso || m <= 0) continue;
    const prevDay = historyByDate[dIso] || { minutes: 0, pages: 0 };
    historyByDate[dIso] = {
      minutes: prevDay.minutes + m,
      pages: prevDay.pages + p,
    };
    recalculatedTotalMinutes += m;
    recalculatedTotalPages += p;
    if (dIso === todayStr) {
      recalculatedMinutesToday += m;
      recalculatedPagesToday += p;
    }
  }

  const sortedUniqueDatesDesc = Object.keys(historyByDate).sort((a, b) =>
    b.localeCompare(a)
  );
  let recalculatedStreak = 0;
  if (sortedUniqueDatesDesc.length > 0) {
    recalculatedStreak = 1;
    for (let i = 0; i < sortedUniqueDatesDesc.length - 1; i++) {
      const curr = new Date(sortedUniqueDatesDesc[i]);
      const prev = new Date(sortedUniqueDatesDesc[i + 1]);
      const diffDays = Math.round((curr.getTime() - prev.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays === 1) {
        recalculatedStreak++;
      } else {
        break;
      }
    }
  }

  const statsKey1 = getPerUserStatsKey(normId);
  const statsKey2 = `reading_stats_${normId}`;
  const statsKey3 = `readplus_reading_stats_v1_${normId}`;
  const rawSaved =
    safeGetItem(statsKey1) || safeGetItem(statsKey2) || safeGetItem(statsKey3);
  const prevStats = safeParseJson<Record<string, any>>(
    rawSaved,
    {},
    (v) => typeof v === "object" && v !== null && !Array.isArray(v)
  );

  const isDirectAdmin = params.isDirectAdminOverride !== false;
  const explicitTotalMins = Math.max(0, Math.round(Number(params.totalMinutesRead) || 0));
  const explicitTotalPages = Math.max(0, Math.round(Number(params.totalPagesRead) || 0));
  const explicitStreak = Math.max(0, Math.round(Number(params.streakDays) || 0));

  const existingStoredMinutes = Math.max(
    0,
    Number(prevStats.totalMinutes) || 0,
    Number(prevStats.totalMinutesRead) || 0,
    Number(prevStats.totalMinutesWeek) || 0,
    explicitTotalMins
  );
  const existingStoredPages = Math.max(
    0,
    Number(prevStats.totalPages) || 0,
    Number(prevStats.totalPagesRead) || 0,
    Number(prevStats.totalPagesWeek) || 0,
    explicitTotalPages
  );

  const safeTotalMinutes =
    isDirectAdmin && explicitTotalMins > 0
      ? explicitTotalMins
      : Math.max(existingStoredMinutes, recalculatedTotalMinutes);
  const safeTotalPages =
    isDirectAdmin && explicitTotalPages > 0
      ? explicitTotalPages
      : Math.max(existingStoredPages, recalculatedTotalPages);
  const safeStreak =
    isDirectAdmin && explicitStreak > 0
      ? explicitStreak
      : Math.max(
          Number(prevStats.currentStreak) || 0,
          explicitStreak,
          recalculatedStreak
        );

  const adminOverrideMeta = isDirectAdmin
    ? {
        totalMinutes: safeTotalMinutes,
        totalPages: safeTotalPages,
        streak: safeStreak,
        baseDate: targetDateIso,
        updatedAt: now,
      }
    : prevStats.adminOverride;

  const nextStats = {
    ...prevStats,
    totalMinutes: safeTotalMinutes,
    totalMinutesRead: safeTotalMinutes,
    totalMinutesToday: Math.max(Number(prevStats.totalMinutesToday) || 0, recalculatedMinutesToday),
    totalMinutesWeek: safeTotalMinutes,
    totalSecondsToday:
      Math.max(Number(prevStats.totalMinutesToday) || 0, recalculatedMinutesToday) * 60,
    totalPages: safeTotalPages,
    totalPagesToday: Math.max(Number(prevStats.totalPagesToday) || 0, recalculatedPagesToday),
    totalPagesWeek: safeTotalPages,
    totalPagesRead: safeTotalPages,
    totalBooksFinished: Math.max(Number(prevStats.totalBooksFinished) || 0, 1, updatedHist.length),
    streak: safeStreak,
    currentStreak: safeStreak,
    longestStreak: Math.max(Number(prevStats.longestStreak) || 0, safeStreak),
    lastReadDate: sortedUniqueDatesDesc[0] || targetDateIso,
    lastSessionDate: sortedUniqueDatesDesc[0] || targetDateIso,
    activeDates: Object.keys(historyByDate).sort(),
    readingHistoryByDate: historyByDate,
    ...(adminOverrideMeta ? { adminOverride: adminOverrideMeta } : {}),
  };

  const serialized = JSON.stringify(nextStats);
  safeSetItem(statsKey1, serialized);
  safeSetItem(statsKey2, serialized);
  safeSetItem(statsKey3, serialized);
  if (rawAccountId) {
    safeSetItem(`reading_stats_${rawAccountId}`, serialized);
    safeSetItem(`readplus_stats_${rawAccountId}`, serialized);
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(ACCOUNT_DATA_RESTORED_EVENT, {
        detail: { accountId: normId, stats: nextStats },
      })
    );
  }

  return nextStats;
}

/**
 * Đã vô hiệu hóa bơm dữ liệu mẫu 7 ngày để bảo đảm 100% tính xác thực của dữ liệu đọc thực tế.
 */
export function quickGenerate7DaysReadingHistory(params: {
  accountId: string;
  displayName?: string;
  className?: string;
  email?: string;
  streakDays?: number;
  books?: Array<{ id?: string; title: string; author?: string }>;
}): {
  restoredStats: Record<string, any>;
  daysGenerated: number;
  streakDays: number;
  totalMinutesAdded: number;
  totalPagesAdded: number;
} {
  const normId = normalizeAccountStorageId(params.accountId);
  const rawSaved = safeGetItem(getPerUserStatsKey(normId));
  const savedStats = safeParseJson<Record<string, any>>(
    rawSaved,
    {},
    (v) => typeof v === "object" && v !== null && !Array.isArray(v)
  );
  return {
    restoredStats: savedStats,
    daysGenerated: 0,
    streakDays: Math.max(0, Number(savedStats.currentStreak) || 0),
    totalMinutesAdded: Math.max(0, Number(savedStats.totalMinutesWeek) || 0),
    totalPagesAdded: Math.max(0, Number(savedStats.totalPagesRead) || 0),
  };
}

/**
 * 3. CƠ CHẾ BẢO VỆ DỮ LIỆU (BACKUP & RESTORE JSON):
 * Xuất toàn bộ dữ liệu đọc sách, thống kê, chuỗi ngày đọc, tủ sách và hồ sơ người dùng ra file `.json`
 */
export function exportFullLocalStorageBackupJson(): {
  filename: string;
  keysCount: number;
} {
  if (typeof window === "undefined" || !window.localStorage) {
    return { filename: "", keysCount: 0 };
  }

  const storageDump: Record<string, any> = {};
  let keysCount = 0;

  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (!key) continue;
    const rawVal = window.localStorage.getItem(key);
    if (rawVal === null) continue;
    keysCount++;
    try {
      storageDump[key] = JSON.parse(rawVal);
    } catch {
      storageDump[key] = rawVal;
    }
  }

  const todayStr = getLocalTodayDateStr();
  const payload = {
    app: "READ+ Không Gian Đọc",
    backupVersion: "2026.11.14-v1",
    exportedAt: new Date().toISOString(),
    dateStr: todayStr,
    keysCount,
    storage: storageDump,
  };

  const jsonString = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonString], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const filename = `readplus-backup-${todayStr}.json`;

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);

  return { filename, keysCount };
}

/**
 * Nhập và gộp (merge) file sao lưu `.json` vào `localStorage` mà không làm mất dữ liệu hiện tại
 */
export function importFullLocalStorageBackupJson(jsonText: string): {
  success: boolean;
  restoredKeysCount: number;
  message: string;
} {
  if (typeof window === "undefined" || !window.localStorage) {
    return {
      success: false,
      restoredKeysCount: 0,
      message: "Trình duyệt không hỗ trợ bộ nhớ localStorage.",
    };
  }

  try {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== "object") {
      return {
        success: false,
        restoredKeysCount: 0,
        message: "File JSON không đúng định dạng sao lưu của READ+.",
      };
    }

    const storageObj: Record<string, any> =
      parsed.storage && typeof parsed.storage === "object"
        ? parsed.storage
        : parsed;

    let restoredKeysCount = 0;

    for (const [key, incomingVal] of Object.entries(storageObj)) {
      if (
        key === "app" ||
        key === "backupVersion" ||
        key === "exportedAt" ||
        key === "dateStr" ||
        key === "keysCount"
      ) {
        continue;
      }

      const existingRaw = safeGetItem(key);

      // Nếu cả hai là mảng (ví dụ: phiên đọc, nhật ký, danh sách học sinh), gộp không trùng ID
      if (Array.isArray(incomingVal) && existingRaw) {
        const existingArr = safeParseJson<any[]>(existingRaw, [], Array.isArray);
        const mergedMap = new Map<string, any>();
        for (const item of [...incomingVal, ...existingArr]) {
          if (item && typeof item === "object") {
            const itemKey = String(
              item.id ||
                item.uid ||
                item.cccdNumber ||
                `${item.dateIso || ""}-${item.bookTitle || ""}-${item.minutes || ""}`
            );
            mergedMap.set(itemKey, item);
          } else {
            mergedMap.set(String(item), item);
          }
        }
        safeSetItem(key, JSON.stringify(Array.from(mergedMap.values())));
        restoredKeysCount++;
        continue;
      }

      // Nếu là object thống kê stats, gộp theo giá trị lớn nhất để không mất tiến độ hôm nay
      if (
        incomingVal &&
        typeof incomingVal === "object" &&
        !Array.isArray(incomingVal) &&
        (key.startsWith("readplus_stats") ||
          key.startsWith("reading_stats") ||
          key.startsWith("readplus_reading_stats"))
      ) {
        const existingStats = safeParseJson<Record<string, any>>(
          existingRaw,
          {},
          (v) => typeof v === "object" && v !== null && !Array.isArray(v)
        );
        const mergedHist = {
          ...(incomingVal.readingHistoryByDate || {}),
          ...(existingStats.readingHistoryByDate || {}),
        };
        const mergedStats = {
          ...incomingVal,
          ...existingStats,
          totalMinutesToday: Math.max(
            Number(incomingVal.totalMinutesToday) || 0,
            Number(existingStats.totalMinutesToday) || 0
          ),
          totalMinutesWeek: Math.max(
            Number(incomingVal.totalMinutesWeek) || 0,
            Number(existingStats.totalMinutesWeek) || 0
          ),
          totalPagesToday: Math.max(
            Number(incomingVal.totalPagesToday) || 0,
            Number(existingStats.totalPagesToday) || 0
          ),
          totalPagesWeek: Math.max(
            Number(incomingVal.totalPagesWeek) || 0,
            Number(existingStats.totalPagesWeek) || 0
          ),
          totalPagesRead: Math.max(
            Number(incomingVal.totalPagesRead) || 0,
            Number(existingStats.totalPagesRead) || 0
          ),
          currentStreak: Math.max(
            Number(incomingVal.currentStreak) || 0,
            Number(existingStats.currentStreak) || 0
          ),
          longestStreak: Math.max(
            Number(incomingVal.longestStreak) || 0,
            Number(existingStats.longestStreak) || 0
          ),
          readingHistoryByDate: mergedHist,
        };
        safeSetItem(key, JSON.stringify(mergedStats));
        restoredKeysCount++;
        continue;
      }

      const serialized =
        typeof incomingVal === "string"
          ? incomingVal
          : JSON.stringify(incomingVal);
      safeSetItem(key, serialized);
      restoredKeysCount++;
    }

    // Quét gộp lại toàn bộ dữ liệu sau khi nạp file sao lưu
    const scanRes = restoreAllAccountsTodayDataAndStreak({
      forceCreditTodayIfDropped: false,
    });

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent(ACCOUNT_DATA_RESTORED_EVENT, {
          detail: {
            accountId: getCurrentActiveAccountStorageId(),
            stats: scanRes.restoredCurrentAccountStats,
          },
        })
      );
    }

    return {
      success: true,
      restoredKeysCount,
      message: `Đã khôi phục thành công ${restoredKeysCount} phân vùng dữ liệu từ file sao lưu JSON!`,
    };
  } catch (err: any) {
    return {
      success: false,
      restoredKeysCount: 0,
      message: `Lỗi đọc file sao lưu JSON: ${err?.message || "Định dạng không hợp lệ"}`,
    };
  }
}
