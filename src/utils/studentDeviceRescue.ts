import { sqlApiClient } from '../services/sqlApiClient';
import {
  AdminProfileOverrideMetadata,
  DeviceRescueMeta,
  ManualStreakBase,
  ReadingStats,
} from '../types';
import {
  calculateStreak,
  getVietnamDateKey,
  isFirestoreQuotaExhaustedError,
  normalizeManualStreakBase,
  normalizeToVietnamDateIso,
} from './readingAnalytics';
import {
  normalizeAccountStorageId,
  PENDING_UNLOAD_SESSIONS_KEY,
  READING_TIMER_SESSION_KEY,
  UNSYNCED_BEACON_SESSIONS_KEY,
} from './readingTimerStorage';

export const MAX_SAFE_MINUTES_PER_DAY = 720; // 12 giờ/ngày — chống lỗi bộ đếm cũ hoặc sửa tay localStorage
const MIN_PLAUSIBLE_DATE_KEY = '2020-01-01';
const FIRESTORE_DOC_ID_REGEX = /^[a-zA-Z0-9_\-.@]{1,128}$/;

export interface StudentRescueIdentity {
  canonicalUid: string;
  uid?: string;
  name?: string;
  email?: string;
  cccdNumber?: string;
}

export interface CappedDayNotice {
  dateKey: string;
  rawMinutes: number;
  cappedMinutes: number;
}

export interface RescuedDayDetail {
  dateKey: string;
  cloudMinutes: number;
  localMinutes: number;
  mergedMinutes: number;
  deltaMinutes: number;
}

export interface StudentDeviceRescuePreview {
  targetUid: string;
  scannedAtIso: string;
  todayKey: string;
  isSharedDevice: boolean;
  distinctLocalAccountsCount: number;
  skippedAnonymousKeysCount: number;
  skippedOtherAccountKeysCount: number;
  ignoredFutureOrInvalidDaysCount: number;
  cappedDays: CappedDayNotice[];
  matchedSources: string[];
  cloudDocExists: boolean;
  cloud: {
    totalMinutes: number;
    activeDaysCount: number;
    currentStreak: number;
    dailyHistory: Record<string, number>;
    manualStreakBase: ManualStreakBase | null;
    adminOverride: AdminProfileOverrideMetadata | null;
    bridgedOutageDates: string[];
    totalPagesRead: number;
    totalBooksFinished: number;
    longestStreak: number;
    lastReadDate: string;
    existingReadingStats: Partial<ReadingStats>;
  };
  merged: {
    totalMinutes: number;
    activeDaysCount: number;
    currentStreak: number;
    dailyHistory: Record<string, number>;
    lastReadDate: string;
  };
  deltaMinutes: number;
  deltaStreak: number;
  addedOrIncreasedDays: RescuedDayDetail[];
  hasRecoverableData: boolean;
}

export interface CommitStudentDeviceRescueResult {
  ok: boolean;
  targetUid: string;
  updatedStats?: ReadingStats;
  addedMinutes: number;
  addedDaysCount: number;
  newStreak: number;
  errorMessage?: string;
}

function isValidFirestoreDocId(id: string): boolean {
  return typeof id === 'string' && FIRESTORE_DOC_ID_REGEX.test(id.trim());
}

function normalizeEmailToken(email?: string): string {
  return String(email || '').trim().toLowerCase();
}

function normalizeCccdToken(cccd?: string): string {
  return String(cccd || '').replace(/\D+/g, '').trim();
}

function safeParseJson<T>(raw: string | null): T | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function deepStripUndefined<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => deepStripUndefined(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      if (typeof v === 'number' && !Number.isFinite(v)) continue;
      out[k] = deepStripUndefined(v);
    }
    return out as T;
  }
  return value;
}

function isGuestLikeToken(raw: string): boolean {
  const clean = raw.trim().toLowerCase();
  return (
    !clean ||
    clean === 'guest' ||
    clean === 'anonymous' ||
    clean === 'current-active-user' ||
    clean === 'default' ||
    clean === 'unknown' ||
    clean === 'null' ||
    clean === 'undefined'
  );
}

function extractCccdFromString(raw: string): string {
  const m = String(raw || '').match(/khkt-cccd-(\d{6,15})/i);
  return m ? m[1] : '';
}

function buildCurrentIdentityTokens(identity: StudentRescueIdentity): Set<string> {
  const tokens = new Set<string>();
  const addToken = (raw?: string) => {
    const trimmed = String(raw || '').trim();
    if (!trimmed || isGuestLikeToken(trimmed)) return;
    tokens.add(trimmed.toLowerCase());
    const norm = normalizeAccountStorageId(trimmed);
    if (norm && !isGuestLikeToken(norm)) {
      tokens.add(norm.toLowerCase());
    }
    const embeddedCccd = extractCccdFromString(trimmed);
    if (embeddedCccd) {
      tokens.add(embeddedCccd);
      tokens.add(`khkt-cccd-${embeddedCccd}`);
    }
  };

  addToken(identity.canonicalUid);
  addToken(identity.uid);
  const email = normalizeEmailToken(identity.email);
  if (email) {
    addToken(email);
  }
  const cccd = normalizeCccdToken(identity.cccdNumber);
  if (cccd.length >= 6) {
    tokens.add(cccd);
    tokens.add(`khkt-cccd-${cccd}`);
  }
  return tokens;
}

const GENERIC_ANONYMOUS_KEYS = new Set<string>([
  'reading_stats',
  'readplus_reading_stats_v1',
  'readplus_reading_time_v1',
  READING_TIMER_SESSION_KEY,
  PENDING_UNLOAD_SESSIONS_KEY,
  UNSYNCED_BEACON_SESSIONS_KEY,
  'reading_logs',
]);

const USER_SUFFIX_PREFIXES = [
  'readplus_stats_',
  'reading_stats_',
  'readplus_reading_stats_v1_',
  'readplus_reading_stats_',
  'readplus_per_user_history_',
  'readplus_reading_time_v1_',
  'readplus_reading_timer_state_',
  'reading_logs_',
  'readplus_challenges_clean_v1_',
  'readplus_admin_managed_student_',
];

function extractAccountSuffixFromKey(key: string): string {
  for (const prefix of USER_SUFFIX_PREFIXES) {
    if (key.startsWith(prefix)) {
      return key.slice(prefix.length).trim();
    }
  }
  return '';
}

/**
 * Phát hiện xem trình duyệt này có từng đăng nhập nhiều tài khoản khác nhau hay không.
 * Mọi alias (uid, email, cccd) khớp với học sinh hiện tại sẽ gom chung thành 1 nhóm ("__self__")
 * để tránh báo nhầm máy dùng chung cho 1 học sinh có cả key theo uid và key theo email.
 */
function detectDistinctLocalAccounts(
  currentTokens: Set<string>
): { distinctCount: number; isSharedDevice: boolean } {
  const buckets = new Set<string>();
  if (currentTokens.size > 0) {
    buckets.add('__self__');
  }

  const registerExternalAccount = (rawId?: string, rawEmail?: string, rawCccd?: string) => {
    const candidates = [
      String(rawId || '').trim(),
      normalizeEmailToken(rawEmail),
      normalizeCccdToken(rawCccd),
    ].filter((c) => c && !isGuestLikeToken(c));

    if (candidates.length === 0) return;

    for (const c of candidates) {
      const lower = c.toLowerCase();
      const norm = normalizeAccountStorageId(c).toLowerCase();
      const embCccd = extractCccdFromString(c);
      if (
        currentTokens.has(lower) ||
        (norm && currentTokens.has(norm)) ||
        (embCccd && currentTokens.has(embCccd))
      ) {
        buckets.add('__self__');
        return;
      }
    }

    // Đại diện nhất quán cho tài khoản ngoài (ưu tiên CCCD -> Email -> ID chuẩn hóa)
    const cccd = normalizeCccdToken(rawCccd) || extractCccdFromString(String(rawId || ''));
    if (cccd.length >= 6) {
      buckets.add(`cccd:${cccd}`);
      return;
    }
    const email = normalizeEmailToken(rawEmail);
    if (email && email.includes('@')) {
      buckets.add(`email:${email}`);
      return;
    }
    const primary = candidates[0];
    if (primary.includes('@')) {
      buckets.add(`email:${primary.toLowerCase()}`);
    } else {
      buckets.add(`id:${normalizeAccountStorageId(primary).toLowerCase()}`);
    }
  };

  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { distinctCount: buckets.size, isSharedDevice: false };
    }

    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key) continue;

      const suffix = extractAccountSuffixFromKey(key);
      if (suffix && !isGuestLikeToken(suffix)) {
        registerExternalAccount(suffix);
      }

      if (key === 'readplus_all_reading_sessions_v1') {
        const arr = safeParseJson<unknown[]>(window.localStorage.getItem(key));
        if (Array.isArray(arr)) {
          for (const item of arr) {
            if (!item || typeof item !== 'object') continue;
            const obj = item as Record<string, unknown>;
            registerExternalAccount(
              String(obj.uid || obj.userId || ''),
              String(obj.userEmail || obj.email || ''),
              String(obj.cccdNumber || obj.cccd || '')
            );
          }
        }
      }

      if (key === 'readplus_paper_reading_sessions_v1') {
        const arr = safeParseJson<unknown[]>(window.localStorage.getItem(key));
        if (Array.isArray(arr)) {
          for (const item of arr) {
            if (!item || typeof item !== 'object') continue;
            const obj = item as Record<string, unknown>;
            registerExternalAccount(
              String(obj.uid || obj.userId || ''),
              String(obj.studentEmail || obj.userEmail || ''),
              String(obj.cccdNumber || '')
            );
          }
        }
      }
    }
  } catch {
    // Ignore storage enumeration failure
  }

  return {
    distinctCount: buckets.size,
    isSharedDevice: buckets.size >= 2,
  };
}

type OwnershipClassification = 'exact_owner' | 'anonymous_generic' | 'other_account';

function classifyRecordOwnership(
  record: Record<string, unknown> | null,
  keySuffix: string,
  currentTokens: Set<string>
): OwnershipClassification {
  const foundIdentifiers: string[] = [];

  const pushId = (val: unknown) => {
    const s = String(val || '').trim();
    if (s && !isGuestLikeToken(s)) {
      foundIdentifiers.push(s);
    }
  };

  if (keySuffix && !isGuestLikeToken(keySuffix)) {
    foundIdentifiers.push(keySuffix);
  }
  if (record) {
    pushId(record.uid);
    pushId(record.userId);
    pushId(record.studentId);
    pushId(record.email);
    pushId(record.userEmail);
    pushId(record.studentEmail);
    pushId(record.cccdNumber);
    pushId(record.cccd);
  }

  if (foundIdentifiers.length === 0) {
    return 'anonymous_generic';
  }

  for (const id of foundIdentifiers) {
    const lower = id.toLowerCase();
    const norm = normalizeAccountStorageId(id).toLowerCase();
    const embCccd = extractCccdFromString(id);
    const digitsOnly = normalizeCccdToken(id);
    if (
      currentTokens.has(lower) ||
      (norm && currentTokens.has(norm)) ||
      (embCccd && currentTokens.has(embCccd)) ||
      (digitsOnly.length >= 6 && currentTokens.has(digitsOnly))
    ) {
      return 'exact_owner';
    }
  }

  return 'other_account';
}

interface LocalAccumulator {
  snapshotDailyMax: Record<string, number>;
  sessionDailySum: Record<string, number>;
  seenSessionIds: Set<string>;
  ignoredFutureOrInvalidDaysCount: number;
  rawOverCapByDate: Record<string, number>;
  matchedSources: Set<string>;
}

function recordDateMinutes(
  acc: LocalAccumulator,
  rawDate: unknown,
  rawMinutes: unknown,
  todayKey: string,
  sourceLabel: string,
  options?: { additiveSession?: boolean; sessionKey?: string }
): boolean {
  const numMins = Number(rawMinutes);
  if (!Number.isFinite(numMins) || numMins <= 0) return false;
  const roundedMins = Math.round(numMins);
  if (roundedMins <= 0) return false;

  const dateKey = normalizeToVietnamDateIso(rawDate, undefined, '');
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(dateKey) ||
    dateKey < MIN_PLAUSIBLE_DATE_KEY ||
    dateKey > todayKey
  ) {
    acc.ignoredFutureOrInvalidDaysCount++;
    return false;
  }

  if (options?.additiveSession) {
    if (options.sessionKey) {
      if (acc.seenSessionIds.has(options.sessionKey)) {
        return false;
      }
      acc.seenSessionIds.add(options.sessionKey);
    }
    const nextSum = (acc.sessionDailySum[dateKey] || 0) + roundedMins;
    if (nextSum > MAX_SAFE_MINUTES_PER_DAY) {
      acc.rawOverCapByDate[dateKey] = Math.max(acc.rawOverCapByDate[dateKey] || 0, nextSum);
    }
    acc.sessionDailySum[dateKey] = Math.min(MAX_SAFE_MINUTES_PER_DAY, nextSum);
    acc.matchedSources.add(sourceLabel);
    return true;
  }

  if (roundedMins > MAX_SAFE_MINUTES_PER_DAY) {
    acc.rawOverCapByDate[dateKey] = Math.max(acc.rawOverCapByDate[dateKey] || 0, roundedMins);
  }
  const safeMins = Math.min(MAX_SAFE_MINUTES_PER_DAY, roundedMins);
  acc.snapshotDailyMax[dateKey] = Math.max(acc.snapshotDailyMax[dateKey] || 0, safeMins);
  acc.matchedSources.add(sourceLabel);
  return true;
}

function extractStatsBlobIntoAccumulator(
  acc: LocalAccumulator,
  obj: Record<string, unknown>,
  todayKey: string,
  sourceLabel: string
): void {
  // 1. dailyHistory: Record<string, number>
  if (obj.dailyHistory && typeof obj.dailyHistory === 'object' && !Array.isArray(obj.dailyHistory)) {
    for (const [dKey, val] of Object.entries(obj.dailyHistory as Record<string, unknown>)) {
      recordDateMinutes(acc, dKey, val, todayKey, sourceLabel);
    }
  }

  // 2. readingHistoryByDate: Record<string, { minutes: number; pages?: number } | number>
  if (
    obj.readingHistoryByDate &&
    typeof obj.readingHistoryByDate === 'object' &&
    !Array.isArray(obj.readingHistoryByDate)
  ) {
    for (const [dKey, entry] of Object.entries(
      obj.readingHistoryByDate as Record<string, unknown>
    )) {
      const mins =
        entry && typeof entry === 'object'
          ? (entry as Record<string, unknown>).minutes
          : entry;
      recordDateMinutes(acc, dKey, mins, todayKey, sourceLabel);
    }
  }

  // 3. totalMinutesToday gắn với lastReadDate / lastSessionDate / dateStr
  const explicitDate = obj.lastReadDate || obj.lastSessionDate || obj.dateStr;
  const minsToday = Number(obj.totalMinutesToday);
  if (explicitDate && Number.isFinite(minsToday) && minsToday > 0) {
    recordDateMinutes(acc, explicitDate, minsToday, todayKey, sourceLabel);
  }

  // 4. Timer đang lưu dở (elapsedSeconds / pendingSeconds)
  const elapsedSec = Number(obj.elapsedSeconds);
  const timerDate = obj.dateStr || obj.lastReadDate || (obj.lastTickAt ? Number(obj.lastTickAt) : null);
  if (Number.isFinite(elapsedSec) && elapsedSec >= 60 && timerDate) {
    const mins = Math.floor(elapsedSec / 60);
    recordDateMinutes(acc, timerDate, mins, todayKey, sourceLabel, {
      additiveSession: true,
      sessionKey: obj.sessionId ? `timer:${String(obj.sessionId)}` : undefined,
    });
  }

  // 5. Nested readingStatsJson string
  if (typeof obj.readingStatsJson === 'string') {
    const nested = safeParseJson<Record<string, unknown>>(obj.readingStatsJson);
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      extractStatsBlobIntoAccumulator(acc, nested, todayKey, sourceLabel);
    }
  }
}

async function scanIndexedDbForCurrentStudentOnly(
  acc: LocalAccumulator,
  currentTokens: Set<string>,
  todayKey: string
): Promise<void> {
  if (typeof window === 'undefined' || !window.indexedDB) return;
  const idbAny = window.indexedDB as IDBFactory & {
    databases?: () => Promise<Array<{ name?: string }>>;
  };
  if (typeof idbAny.databases !== 'function') return;

  let dbList: Array<{ name?: string }> = [];
  try {
    dbList = await idbAny.databases();
  } catch {
    return;
  }

  const textDecoder =
    typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8', { fatal: false }) : null;

  for (const dbInfo of dbList) {
    const dbName = dbInfo?.name || '';
    const lower = dbName.toLowerCase();
    if (
      !dbName ||
      (!lower.includes('firestore') && !lower.includes('readplus') && !lower.includes('khkt'))
    ) {
      continue;
    }

    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      const timer = window.setTimeout(done, 1500);
      try {
        const req = window.indexedDB.open(dbName);
        req.onerror = () => {
          window.clearTimeout(timer);
          done();
        };
        req.onblocked = () => {
          window.clearTimeout(timer);
          done();
        };
        req.onsuccess = () => {
          const idb = req.result;
          try {
            const stores = Array.from(idb.objectStoreNames).filter((name) => {
              const ln = name.toLowerCase();
              return (
                ln.includes('document') ||
                ln.includes('mutation') ||
                ln.includes('user') ||
                ln.includes('session') ||
                ln.includes('stat')
              );
            });
            if (stores.length === 0) {
              idb.close();
              window.clearTimeout(timer);
              done();
              return;
            }
            let remaining = stores.length;
            const finishStore = () => {
              remaining--;
              if (remaining <= 0) {
                try {
                  idb.close();
                } catch {}
                window.clearTimeout(timer);
                done();
              }
            };
            for (const storeName of stores) {
              try {
                const tx = idb.transaction(storeName, 'readonly');
                const store = tx.objectStore(storeName);
                const cursorReq = store.openCursor();
                let count = 0;
                cursorReq.onerror = () => finishStore();
                cursorReq.onsuccess = () => {
                  const cursor = cursorReq.result;
                  if (!cursor || count >= 400) {
                    finishStore();
                    return;
                  }
                  count++;
                  const val = cursor.value;
                  try {
                    // Chỉ nhận bản ghi có định danh khớp CHÍNH XÁC học sinh hiện tại (tuyệt đối không nhận vô danh)
                    if (val && typeof val === 'object' && !(val instanceof Uint8Array)) {
                      const obj = val as Record<string, unknown>;
                      const ownership = classifyRecordOwnership(obj, '', currentTokens);
                      if (ownership === 'exact_owner') {
                        extractStatsBlobIntoAccumulator(
                          acc,
                          obj,
                          todayKey,
                          'Bộ đệm trình duyệt (IndexedDB)'
                        );
                      }
                    } else if (textDecoder) {
                      const maybeBytes =
                        val instanceof Uint8Array
                          ? val
                          : val?.unknownDocument || val?.document || val?.baseMutations;
                      const rawBytes =
                        maybeBytes instanceof Uint8Array
                          ? maybeBytes
                          : maybeBytes?.buffer instanceof ArrayBuffer
                          ? new Uint8Array(maybeBytes.buffer)
                          : null;
                      if (rawBytes && rawBytes.byteLength > 20 && rawBytes.byteLength < 200_000) {
                        const decoded = textDecoder.decode(rawBytes);
                        if (decoded.includes('dailyHistory')) {
                          const emailMatch = decoded.match(
                            /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
                          );
                          const cccdMatch = decoded.match(/khkt-cccd-(\d{6,15})/);
                          const candidateOwner = classifyRecordOwnership(
                            {
                              email: emailMatch?.[0] || '',
                              cccdNumber: cccdMatch?.[1] || '',
                            },
                            '',
                            currentTokens
                          );
                          if (candidateOwner === 'exact_owner') {
                            const jsonMatches = decoded.match(
                              /\{"totalMinutes":[^}]{0,10000}?"dailyHistory":\{[^}]*\}[^{]{0,2000}?\}/g
                            );
                            if (jsonMatches) {
                              for (const rawJson of jsonMatches) {
                                const parsed = safeParseJson<Record<string, unknown>>(rawJson);
                                if (parsed) {
                                  extractStatsBlobIntoAccumulator(
                                    acc,
                                    parsed,
                                    todayKey,
                                    'Bộ đệm Firestore cũ (IndexedDB)'
                                  );
                                }
                              }
                            }
                          }
                        }
                      }
                    }
                  } catch {
                    // Ignore malformed IDB record
                  }
                  cursor.continue();
                };
              } catch {
                finishStore();
              }
            }
          } catch {
            try {
              idb.close();
            } catch {}
            window.clearTimeout(timer);
            done();
          }
        };
      } catch {
        window.clearTimeout(timer);
        done();
      }
    });
  }
}

/**
 * Quét chỉ đọc dữ liệu cục bộ trên thiết bị học sinh và đối chiếu với đúng 1 tài liệu Cloud `users/{canonicalUid}`.
 * - KHÔNG dùng `onSnapshot`, KHÔNG gọi `getDocs`/`list`.
 * - Chặn tự động gộp key vô danh nếu phát hiện thiết bị đã từng đăng nhập nhiều tài khoản.
 * - Giới hạn tối đa 720 phút/ngày & loại bỏ ngày tương lai/lỗi.
 */
export async function scanStudentDeviceForRescue(
  identity: StudentRescueIdentity
): Promise<StudentDeviceRescuePreview> {
  const targetUid = String(identity.canonicalUid || identity.uid || '').trim();
  if (!targetUid || isGuestLikeToken(targetUid) || !isValidFirestoreDocId(targetUid)) {
    throw new Error('Bạn cần đăng nhập tài khoản học sinh hợp lệ để kiểm tra và khôi phục dữ liệu.');
  }

  const todayKey = getVietnamDateKey();
  const currentTokens = buildCurrentIdentityTokens(identity);
  const { distinctCount, isSharedDevice } = detectDistinctLocalAccounts(currentTokens);

  const acc: LocalAccumulator = {
    snapshotDailyMax: {},
    sessionDailySum: {},
    seenSessionIds: new Set<string>(),
    ignoredFutureOrInvalidDaysCount: 0,
    rawOverCapByDate: {},
    matchedSources: new Set<string>(),
  };

  let skippedAnonymousKeysCount = 0;
  let skippedOtherAccountKeysCount = 0;

  // 1. Quét localStorage (chỉ đọc)
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (!key) continue;
        const lower = key.toLowerCase();
        if (
          lower.includes('catalog') ||
          lower.includes('cover') ||
          lower.includes('pdf') ||
          lower.includes('epub') ||
          lower.includes('draft')
        ) {
          continue;
        }
        if (
          !lower.includes('readplus') &&
          !lower.includes('reading') &&
          !lower.includes('khkt') &&
          !lower.includes('streak')
        ) {
          continue;
        }

        const raw = window.localStorage.getItem(key);
        if (!raw || raw.length > 2_000_000) continue;
        const parsed = safeParseJson<unknown>(raw);
        if (!parsed || typeof parsed !== 'object') continue;

        const keySuffix = extractAccountSuffixFromKey(key);
        const isKnownGenericKey = GENERIC_ANONYMOUS_KEYS.has(key);

        // Trường hợp mảng phiên đọc / nhật ký (readplus_all_reading_sessions_v1, pending unload, paper sessions, reading_logs_*)
        if (Array.isArray(parsed)) {
          const isArrayScopedToOwner =
            keySuffix &&
            classifyRecordOwnership(null, keySuffix, currentTokens) === 'exact_owner';
          const isArrayScopedToOther =
            keySuffix &&
            classifyRecordOwnership(null, keySuffix, currentTokens) === 'other_account';

          if (isArrayScopedToOther) {
            skippedOtherAccountKeysCount++;
            continue;
          }

          let foundAnonInArray = false;
          for (const item of parsed) {
            if (!item || typeof item !== 'object') continue;
            const rec = item as Record<string, unknown>;
            const ownership = isArrayScopedToOwner
              ? 'exact_owner'
              : classifyRecordOwnership(rec, keySuffix, currentTokens);

            if (ownership === 'other_account') {
              skippedOtherAccountKeysCount++;
              continue;
            }
            if (ownership === 'anonymous_generic') {
              if (isSharedDevice) {
                foundAnonInArray = true;
                continue;
              }
            }

            const mins =
              rec.minutes ??
              rec.durationMinutes ??
              rec.readingMinutes ??
              rec.minutesToCredit ??
              (Number(rec.elapsedSeconds) >= 60
                ? Math.floor(Number(rec.elapsedSeconds) / 60)
                : 0);
            const dateVal =
              rec.dateIso ||
              rec.dateStr ||
              rec.readingDate ||
              rec.completedAt ||
              rec.createdAt ||
              rec.savedAt;
            const sessionKey = String(rec.sessionId || rec.id || '').trim() || undefined;
            recordDateMinutes(
              acc,
              dateVal,
              mins,
              todayKey,
              key === 'readplus_paper_reading_sessions_v1'
                ? 'Phiên đọc sách giấy trên máy'
                : key.startsWith('reading_logs')
                ? 'Nhật ký đọc trên máy'
                : 'Lịch sử phiên đọc cục bộ',
              { additiveSession: true, sessionKey }
            );
          }

          if (foundAnonInArray) {
            skippedAnonymousKeysCount++;
          }
          continue;
        }

        // Trường hợp object (readplus_stats_*, reading_stats, active timer, ...)
        const obj = parsed as Record<string, unknown>;
        const ownership = classifyRecordOwnership(obj, keySuffix, currentTokens);

        if (ownership === 'other_account') {
          skippedOtherAccountKeysCount++;
          continue;
        }
        if (ownership === 'anonymous_generic') {
          if (isSharedDevice || (!isKnownGenericKey && !keySuffix)) {
            if (isKnownGenericKey) {
              skippedAnonymousKeysCount++;
            }
            continue;
          }
        }

        extractStatsBlobIntoAccumulator(
          acc,
          obj,
          todayKey,
          keySuffix ? 'Hồ sơ thống kê cục bộ của bạn' : 'Bộ nhớ thống kê thiết bị'
        );
      }
    }
  } catch {
    // Ignore storage read error
  }

  // 2. Quét IndexedDB chỉ đọc (chỉ lấy bản ghi khớp chính xác tài khoản hiện tại)
  await scanIndexedDbForCurrentStudentOnly(acc, currentTokens, todayKey);

  // Hợp nhất dữ liệu cục bộ theo từng ngày (đã chặn trần 720 phút/ngày)
  const localDaily: Record<string, number> = {};
  const allLocalDateKeys = new Set<string>([
    ...Object.keys(acc.snapshotDailyMax),
    ...Object.keys(acc.sessionDailySum),
  ]);
  for (const dKey of allLocalDateKeys) {
    const val = Math.min(
      MAX_SAFE_MINUTES_PER_DAY,
      Math.max(acc.snapshotDailyMax[dKey] || 0, acc.sessionDailySum[dKey] || 0)
    );
    if (val > 0) {
      localDaily[dKey] = val;
    }
  }

  const cappedDays: CappedDayNotice[] = Object.entries(acc.rawOverCapByDate)
    .sort(([a], [b]) => (a > b ? -1 : 1))
    .map(([dateKey, rawMinutes]) => ({
      dateKey,
      rawMinutes,
      cappedMinutes: MAX_SAFE_MINUTES_PER_DAY,
    }));

  // 3. Đọc duy nhất hồ sơ người dùng từ máy chủ Cloud SQL
  let cloudUserDoc: Record<string, unknown> | null = null;
  try {
    cloudUserDoc = await sqlApiClient.getUser(targetUid);
  } catch (err) {
    throw err instanceof Error
      ? err
      : new Error('Không thể tải dữ liệu tài khoản từ máy chủ. Vui lòng thử lại.');
  }
  const cloudDocExists = Boolean(cloudUserDoc);
  const cloudData = (cloudUserDoc || {}) as Record<string, unknown>;

  const existingReadingStatsFromJson =
    typeof cloudData.readingStatsJson === 'string'
      ? safeParseJson<Partial<ReadingStats>>(cloudData.readingStatsJson) || {}
      : {};
  const existingReadingStatsObj =
    cloudData.readingStats && typeof cloudData.readingStats === 'object'
      ? (cloudData.readingStats as Partial<ReadingStats>)
      : {};
  const existingReadingStats: Partial<ReadingStats> = {
    ...existingReadingStatsFromJson,
    ...existingReadingStatsObj,
  };

  const cloudDaily: Record<string, number> = {};
  const mergeCloudDailySource = (rawMap: unknown) => {
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return;
    for (const [rawKey, rawVal] of Object.entries(rawMap as Record<string, unknown>)) {
      const dateKey = normalizeToVietnamDateIso(rawKey, undefined, '');
      const mins = Math.round(
        Number(
          rawVal && typeof rawVal === 'object'
            ? (rawVal as Record<string, unknown>).minutes
            : rawVal
        ) || 0
      );
      if (
        /^\d{4}-\d{2}-\d{2}$/.test(dateKey) &&
        dateKey >= MIN_PLAUSIBLE_DATE_KEY &&
        dateKey <= todayKey &&
        Number.isFinite(mins) &&
        mins > 0 &&
        mins < 1440
      ) {
        cloudDaily[dateKey] = Math.max(cloudDaily[dateKey] || 0, mins);
      }
    }
  };

  mergeCloudDailySource(cloudData.dailyHistory);
  mergeCloudDailySource(existingReadingStats.dailyHistory);
  mergeCloudDailySource(existingReadingStats.readingHistoryByDate);

  const cloudDailySum = Object.values(cloudDaily).reduce((sum, v) => sum + v, 0);
  const extractSafeCloudTotal = (v: unknown): number => {
    const n = Math.round(Number(v) || 0);
    return Number.isFinite(n) && n > 0 && n < 18000 ? n : 0;
  };
  const cloudTotalMinutes = Math.max(
    cloudDailySum,
    extractSafeCloudTotal(cloudData.totalMinutesRead),
    extractSafeCloudTotal(cloudData.totalMinutes),
    extractSafeCloudTotal(existingReadingStats.totalMinutesRead),
    extractSafeCloudTotal(existingReadingStats.totalMinutes)
  );

  const cloudManualStreakBase =
    normalizeManualStreakBase(
      (cloudData.manualStreakBase as ManualStreakBase | undefined) ||
        existingReadingStats.manualStreakBase ||
        null,
      todayKey
    ) || null;

  const cloudAdminOverride =
    (cloudData.adminOverride as AdminProfileOverrideMetadata | undefined) ||
    existingReadingStats.adminOverride ||
    null;

  const rawBridged = Array.isArray(cloudData.bridgedOutageDates)
    ? cloudData.bridgedOutageDates
    : Array.isArray(existingReadingStats.bridgedOutageDates)
    ? existingReadingStats.bridgedOutageDates
    : [];
  const cloudBridgedOutageDates = Array.from(
    new Set(
      rawBridged
        .map((d) => getVietnamDateKey(String(d || ''), ''))
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= todayKey)
    )
  ).sort();

  const cloudStoredStreak = Math.max(
    0,
    Math.round(Number(cloudData.readingStreak) || 0),
    Math.round(Number(cloudData.currentStreak) || 0),
    Math.round(Number(existingReadingStats.currentStreak) || 0),
    Math.round(Number(existingReadingStats.streak) || 0)
  );

  const cloudStreak = calculateStreak({
    dailyHistory: cloudDaily,
    bridgedOutageDates: cloudBridgedOutageDates,
    todayKey,
    manualStreakBase: cloudManualStreakBase,
    adminOverride: cloudAdminOverride,
    fallbackStreak: cloudTotalMinutes > 0 ? Math.max(1, cloudStoredStreak) : 0,
  });

  // 4. Hợp nhất tăng dần một chiều (Monotonic Merge): KHÔNG BAO GIỜ giảm dữ liệu Cloud
  const mergedDailyHistory: Record<string, number> = { ...cloudDaily };
  const addedOrIncreasedDays: RescuedDayDetail[] = [];

  for (const [dateKey, localMins] of Object.entries(localDaily)) {
    const prevCloudMins = cloudDaily[dateKey] || 0;
    if (localMins > prevCloudMins) {
      mergedDailyHistory[dateKey] = localMins;
      addedOrIncreasedDays.push({
        dateKey,
        cloudMinutes: prevCloudMins,
        localMinutes: localMins,
        mergedMinutes: localMins,
        deltaMinutes: localMins - prevCloudMins,
      });
    }
  }

  addedOrIncreasedDays.sort((a, b) => (a.dateKey > b.dateKey ? -1 : 1));

  const mergedDailySum = Object.values(mergedDailyHistory).reduce((sum, v) => sum + v, 0);
  const mergedTotalMinutes = Math.max(cloudTotalMinutes, mergedDailySum);

  const mergedStreak = calculateStreak({
    dailyHistory: mergedDailyHistory,
    bridgedOutageDates: cloudBridgedOutageDates,
    todayKey,
    manualStreakBase: cloudManualStreakBase,
    adminOverride: cloudAdminOverride,
    fallbackStreak: mergedTotalMinutes > 0 ? Math.max(1, cloudStreak) : 0,
  });

  const sortedCloudDates = Object.keys(cloudDaily).sort();
  const sortedMergedDates = Object.keys(mergedDailyHistory).sort();

  const cloudLastReadDate =
    normalizeToVietnamDateIso(
      cloudData.lastReadDate || existingReadingStats.lastReadDate || sortedCloudDates[sortedCloudDates.length - 1],
      undefined,
      ''
    ) || '';
  const mergedLastReadDate =
    [cloudLastReadDate, sortedMergedDates[sortedMergedDates.length - 1] || '']
      .filter(Boolean)
      .sort()
      .pop() || '';

  const deltaMinutes = Math.max(0, mergedTotalMinutes - cloudTotalMinutes);
  const deltaStreak = Math.max(0, mergedStreak - cloudStreak);
  const hasRecoverableData =
    deltaMinutes > 0 || addedOrIncreasedDays.length > 0 || deltaStreak > 0;

  return {
    targetUid,
    scannedAtIso: new Date().toISOString(),
    todayKey,
    isSharedDevice,
    distinctLocalAccountsCount: distinctCount,
    skippedAnonymousKeysCount,
    skippedOtherAccountKeysCount,
    ignoredFutureOrInvalidDaysCount: acc.ignoredFutureOrInvalidDaysCount,
    cappedDays,
    matchedSources: Array.from(acc.matchedSources),
    cloudDocExists,
    cloud: {
      totalMinutes: cloudTotalMinutes,
      activeDaysCount: Object.keys(cloudDaily).length,
      currentStreak: cloudStreak,
      dailyHistory: cloudDaily,
      manualStreakBase: cloudManualStreakBase,
      adminOverride: cloudAdminOverride,
      bridgedOutageDates: cloudBridgedOutageDates,
      totalPagesRead: Math.max(
        0,
        Math.round(Number(cloudData.totalPagesRead) || 0),
        Math.round(Number(existingReadingStats.totalPagesRead) || 0)
      ),
      totalBooksFinished: Math.max(
        0,
        Math.round(Number(cloudData.booksReadCount) || 0),
        Math.round(Number(existingReadingStats.totalBooksFinished) || 0)
      ),
      longestStreak: Math.max(
        cloudStreak,
        Math.round(Number(existingReadingStats.longestStreak) || 0)
      ),
      lastReadDate: cloudLastReadDate,
      existingReadingStats,
    },
    merged: {
      totalMinutes: mergedTotalMinutes,
      activeDaysCount: Object.keys(mergedDailyHistory).length,
      currentStreak: mergedStreak,
      dailyHistory: mergedDailyHistory,
      lastReadDate: mergedLastReadDate,
    },
    deltaMinutes,
    deltaStreak,
    addedOrIncreasedDays,
    hasRecoverableData,
  };
}

/**
 * Ghi phần dữ liệu tự cứu tăng thêm lên DUY NHẤT tài liệu `users/{targetUid}` với `merge: true`.
 * - Tuyệt đối KHÔNG ghi trường `role` (tuân thủ chặt `isValidUserPayload` trong Firestore Rules).
 * - Bảo toàn nguyên vẹn `manualStreakBase` / `adminOverride` / `bridgedOutageDates` hiện có trên Cloud.
 */
export async function commitStudentDeviceRescue(
  identity: StudentRescueIdentity,
  preview: StudentDeviceRescuePreview
): Promise<CommitStudentDeviceRescueResult> {
  const targetUid = String(preview.targetUid || identity.canonicalUid || '').trim();
  if (!isValidFirestoreDocId(targetUid)) {
    return {
      ok: false,
      targetUid,
      addedMinutes: 0,
      addedDaysCount: 0,
      newStreak: preview.cloud.currentStreak,
      errorMessage: 'Mã tài khoản không hợp lệ để đồng bộ lên Cloud.',
    };
  }

  if (!preview.hasRecoverableData) {
    return {
      ok: true,
      targetUid,
      addedMinutes: 0,
      addedDaysCount: 0,
      newStreak: preview.cloud.currentStreak,
    };
  }

  const nowMs = Date.now();
  const todayKey = getVietnamDateKey();
  const mergedTodayMinutes = Math.max(
    0,
    Math.round(preview.merged.dailyHistory[todayKey] || 0)
  );
  const longestStreak = Math.max(
    preview.cloud.longestStreak,
    preview.merged.currentStreak
  );

  const rescueMeta: DeviceRescueMeta = {
    rescuedAt: nowMs,
    rescuedDateKey: todayKey,
    addedMinutes: preview.deltaMinutes,
    addedDays: preview.addedOrIncreasedDays.length,
    sourceCount: preview.matchedSources.length,
  };

  const mergedReadingHistoryByDate: Record<string, { minutes: number; pages: number }> = {
    ...(preview.cloud.existingReadingStats.readingHistoryByDate || {}),
  };
  for (const [dKey, mins] of Object.entries(preview.merged.dailyHistory)) {
    const prevEntry = mergedReadingHistoryByDate[dKey];
    mergedReadingHistoryByDate[dKey] = {
      minutes: Math.max(Math.round(Number(prevEntry?.minutes) || 0), mins),
      pages: Math.max(0, Math.round(Number(prevEntry?.pages) || 0)),
    };
  }

  const nextReadingStats: ReadingStats = deepStripUndefined({
    ...preview.cloud.existingReadingStats,
    totalMinutes: preview.merged.totalMinutes,
    totalMinutesRead: preview.merged.totalMinutes,
    totalMinutesToday: mergedTodayMinutes,
    totalSecondsToday: mergedTodayMinutes * 60,
    totalMinutesWeek: preview.merged.totalMinutes,
    totalPagesRead: preview.cloud.totalPagesRead,
    totalPagesWeek: preview.cloud.totalPagesRead,
    totalBooksFinished: preview.cloud.totalBooksFinished,
    currentStreak: preview.merged.currentStreak,
    streak: preview.merged.currentStreak,
    longestStreak,
    lastReadDate: preview.merged.lastReadDate || todayKey,
    lastSessionDate: preview.merged.lastReadDate || todayKey,
    activeDates: Object.keys(preview.merged.dailyHistory).sort(),
    dailyHistory: preview.merged.dailyHistory,
    readingHistoryByDate: mergedReadingHistoryByDate,
    ...(preview.cloud.manualStreakBase
      ? { manualStreakBase: preview.cloud.manualStreakBase }
      : {}),
    ...(preview.cloud.adminOverride ? { adminOverride: preview.cloud.adminOverride } : {}),
    ...(preview.cloud.bridgedOutageDates.length > 0
      ? { bridgedOutageDates: preview.cloud.bridgedOutageDates }
      : {}),
    deviceRescueMeta: rescueMeta,
  });

  // Tuyệt đối KHÔNG gửi trường `role` — tuân thủ đúng bảng đối chiếu Firestore Security Rules
  const payload: Record<string, unknown> = deepStripUndefined({
    dailyHistory: preview.merged.dailyHistory,
    totalMinutesRead: preview.merged.totalMinutes,
    totalMinutes: preview.merged.totalMinutes,
    readingStreak: preview.merged.currentStreak,
    currentStreak: preview.merged.currentStreak,
    lastReadDate: preview.merged.lastReadDate || todayKey,
    lastActiveIso: preview.merged.lastReadDate || todayKey,
    ...(preview.cloud.manualStreakBase
      ? { manualStreakBase: preview.cloud.manualStreakBase }
      : {}),
    readingStats: nextReadingStats,
    readingStatsJson: JSON.stringify(nextReadingStats),
    deviceRescueMeta: rescueMeta,
    updatedAt: new Date(nowMs).toISOString(),
  });

  // Chỉ bổ sung name/email (đã cắt đúng giới hạn Rules) nếu doc users chưa tồn tại
  if (!preview.cloudDocExists) {
    const safeName = String(identity.name || '').trim().slice(0, 200);
    const safeEmail = normalizeEmailToken(identity.email).slice(0, 254);
    if (safeName) payload.name = safeName;
    if (safeEmail) payload.email = safeEmail;
  }

  try {
    await sqlApiClient.upsertUser(targetUid, payload);
    return {
      ok: true,
      targetUid,
      updatedStats: nextReadingStats,
      addedMinutes: preview.deltaMinutes,
      addedDaysCount: preview.addedOrIncreasedDays.length,
      newStreak: preview.merged.currentStreak,
    };
  } catch (err: any) {
    return {
      ok: false,
      targetUid,
      addedMinutes: 0,
      addedDaysCount: 0,
      newStreak: preview.cloud.currentStreak,
      errorMessage:
        err?.message || 'Không thể đồng bộ dữ liệu lên máy chủ. Vui lòng kiểm tra mạng và thử lại.',
    };
  }
}
