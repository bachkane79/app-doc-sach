import * as XLSX from 'xlsx';
import { collection, getDocs } from 'firebase/firestore';
import { getLegacyFirestore } from '../firebase';
import { sqlApiClient, type SqlForensicCommitPayload } from '../services/sqlApiClient';
import type { JournalEntry, ManualStreakBase, ReadingStats } from '../types';
import { isStreakUnbrokenAsOf } from './sessionStreak';
import {
  type ReaderAnalyticsProfile,
  calculateStreak,
  doesRecordMatchUser,
  ensureStrictUniqueReadersList,
  extractEmbeddedCccdFromId,
  getVietnamDateKey,
  isExplicitValidDateString,
  isFirestoreQuotaExhaustedError,
  isPlaceholderOrGuestUid,
  isSampleMockEntry,
  loadAdminSessionAssignments,
  normalizeCccdKey,
  normalizeEmailKey,
  normalizeNameNoAccent,
  sanitizeDailyHistoryMinutes,
  sanitizeSessionMinutes,
  sanitizeSessionPages,
  stripUndefined,
  toSafeStr,
} from './readingAnalytics';

export type RecoverySourceId =
  | 'firestore_core'
  | 'firestore_subcollections'
  | 'browser_storage'
  | 'backup_file';

export interface RecoverySourceSummary {
  id: RecoverySourceId;
  label: string;
  status: 'idle' | 'scanning' | 'done' | 'error' | 'skipped';
  scannedCount: number;
  matchedStudentsCount: number;
  detailNote: string;
  errorMessage?: string;
}

export interface RecoveredDayDetail {
  dateIso: string;
  beforeMinutes: number;
  afterMinutes: number;
  deltaMinutes: number;
  sources: string[];
}

export interface BackupImportRecord {
  id: string;
  fileName: string;
  rawName: string;
  rawEmail: string;
  rawCccd: string;
  rawUid: string;
  rawClassName: string;
  totalMinutes: number;
  totalPages: number;
  streak: number;
  dailyHistory: Record<string, number>;
  lastReadDate: string;
}

export interface StudentForensicEvidence {
  uid: string;
  existingDailyHistory: Record<string, number>;
  recoveredDailyHistory: Record<string, number>;
  daySources: Record<string, string[]>;
  sessionDayAccum: Record<string, number>;
  maxTotalMinutes: number;
  maxTotalPages: number;
  maxStreak: number;
  maxLongestStreak: number;
  maxBooksReadCount: number;
  latestReadDate: string;
  mergedDocIds: string[];
  provenanceSources: string[];
}

export type OrphanCloudCollection =
  | 'users'
  | 'reading_sessions'
  | 'paper_reading_sessions'
  | 'reading_journals'
  | 'reading_progress';

export interface OrphanCloudRecord {
  key: string; // `${collection}:${id}`
  id: string;
  collection: OrphanCloudCollection;
  rawName: string;
  rawEmail: string;
  rawCccd: string;
  rawUid: string;
  totalMinutes: number;
  activeDates: string[];
  dailyHistory: Record<string, number>;
  lastReadDate: string;
  bookHint: string;
}

export interface OutageDateRange {
  from: string; // YYYY-MM-DD (UTC+7)
  to: string; // YYYY-MM-DD (UTC+7)
}

export interface AdminManualStudentEdit {
  totalMinutes?: number;
  currentStreak?: number;
  note?: string;
}

export interface ForensicStudentCandidate {
  uid: string;
  aliasUids: string[];
  mergedDocIds: string[];
  name: string;
  email: string;
  cccdNumber: string;
  className: string;
  role: string;
  before: {
    totalMinutes: number;
    totalPages: number;
    currentStreak: number;
    activeDaysCount: number;
    dailyHistory: Record<string, number>;
    lastReadDate: string;
  };
  after: {
    totalMinutes: number;
    totalPages: number;
    currentStreak: number;
    activeDaysCount: number;
    dailyHistory: Record<string, number>;
    lastReadDate: string;
    longestStreak: number;
    booksReadCount: number;
  };
  deltaMinutes: number;
  deltaPages: number;
  deltaStreak: number;
  restoredDaysCount: number;
  improvedDaysCount: number;
  restoredDaysDetail: RecoveredDayDetail[];
  provenanceSources: string[];
  hasRecoverableChanges: boolean;
  bridgedOutageDates: string[];
  isStreakBridged: boolean;
  isManuallyEdited: boolean;
  manualEditNote?: string;
  assignedOrphans: OrphanCloudRecord[];
  manualStreakBase?: ReaderAnalyticsProfile['manualStreakBase'];
  adminOverride?: ReaderAnalyticsProfile['adminOverride'];
}

export interface ForensicRecoveryReport {
  scannedAtIso: string;
  sourceSummaries: RecoverySourceSummary[];
  candidates: ForensicStudentCandidate[];
  allBackupRows: BackupImportRecord[];
  unmatchedBackupRows: BackupImportRecord[];
  manualBackupAssignments: Record<string, string>; // backupRow.id -> reader.uid
  allOrphanCloudRecords: OrphanCloudRecord[];
  unmatchedOrphanCloudRecords: OrphanCloudRecord[];
  manualOrphanAssignments: Record<string, string>; // orphan.key -> reader.uid
  outageDateRange: OutageDateRange | null;
  manualStudentEdits: Record<string, AdminManualStudentEdit>;
  rawUsersSnapshot: Record<string, any>[];
  totalScannedRecords: number;
  recoverableStudentsCount: number;
  totalRecoverableMinutes: number;
  totalRestoredDays: number;
  rawEvidenceByUid: Record<string, StudentForensicEvidence>;
}

export interface ForensicCommitResult {
  attemptedCount: number;
  succeededCount: number;
  reassignedOrphansCount?: number;
  failedItems: Array<{ uid: string; name: string; error: string }>;
  totalMinutesRestored: number;
  totalDaysRestored: number;
}

export function expandVietnamDateRange(
  range: OutageDateRange | null | undefined,
  maxDays = 31
): string[] {
  if (!range || !range.from || !range.to) return [];
  const fromKey = getVietnamDateKey(range.from, '');
  const toKey = getVietnamDateKey(range.to, '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromKey) || !/^\d{4}-\d{2}-\d{2}$/.test(toKey)) return [];
  const start = fromKey <= toKey ? fromKey : toKey;
  const end = fromKey <= toKey ? toKey : fromKey;
  const todayIso = getVietnamDateKey();
  const cappedEnd = end > todayIso ? todayIso : end;
  if (start > cappedEnd) return [];

  const result: string[] = [];
  const startMs = Date.parse(`${start}T12:00:00+07:00`);
  const endMs = Date.parse(`${cappedEnd}T12:00:00+07:00`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return [];
  for (let ms = startMs; ms <= endMs && result.length < maxDays; ms += 86_400_000) {
    const key = getVietnamDateKey(ms, '');
    if (key) result.push(key);
  }
  return result;
}

function safeParseJsonObject<T>(raw: unknown, fallback: T): T {
  if (raw && typeof raw === 'object') return raw as T;
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function extractSafePositiveTotal(raw: unknown): number {
  const n = Math.round(Number(raw) || 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n >= 18000) {
    const recovered = n % 18000;
    return recovered > 0 && recovered < 18000 ? recovered : 0;
  }
  return n;
}

function addUnique(arr: string[], value: string): void {
  const clean = value.trim();
  if (clean && !arr.includes(clean)) {
    arr.push(clean);
  }
}

function compareDateIsoMax(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  return b > a ? b : a;
}

function createInitialEvidence(reader: ReaderAnalyticsProfile): StudentForensicEvidence {
  const existingDailyHistory: Record<string, number> = {};
  if (reader.dailyHistory && typeof reader.dailyHistory === 'object') {
    for (const [k, v] of Object.entries(reader.dailyHistory)) {
      const cleanDate = getVietnamDateKey(k, '');
      const cleanMins = sanitizeDailyHistoryMinutes(v);
      if (cleanDate && cleanMins > 0) {
        existingDailyHistory[cleanDate] = Math.max(existingDailyHistory[cleanDate] || 0, cleanMins);
      }
    }
  }
  const existingKeys = Object.keys(existingDailyHistory).sort();
  return {
    uid: reader.uid,
    existingDailyHistory: { ...existingDailyHistory },
    recoveredDailyHistory: { ...existingDailyHistory },
    daySources: {},
    sessionDayAccum: {},
    maxTotalMinutes: Math.max(0, Math.round(Number(reader.totalMinutes) || 0)),
    maxTotalPages: Math.max(0, Math.round(Number(reader.totalPages) || 0)),
    maxStreak: Math.max(0, Math.round(Number(reader.currentStreak) || 0)),
    maxLongestStreak: Math.max(0, Math.round(Number(reader.currentStreak) || 0)),
    maxBooksReadCount: Math.max(0, Math.round(Number(reader.booksReadCount) || 0)),
    latestReadDate: existingKeys[existingKeys.length - 1] || '',
    mergedDocIds: [],
    provenanceSources: [],
  };
}

function cloneEvidenceMap(
  source: Record<string, StudentForensicEvidence>
): Record<string, StudentForensicEvidence> {
  const cloned: Record<string, StudentForensicEvidence> = {};
  for (const [uid, ev] of Object.entries(source)) {
    const daySourcesCopy: Record<string, string[]> = {};
    for (const [d, sList] of Object.entries(ev.daySources)) {
      daySourcesCopy[d] = [...sList];
    }
    cloned[uid] = {
      ...ev,
      existingDailyHistory: { ...ev.existingDailyHistory },
      recoveredDailyHistory: { ...ev.recoveredDailyHistory },
      daySources: daySourcesCopy,
      sessionDayAccum: { ...ev.sessionDayAccum },
      mergedDocIds: [...ev.mergedDocIds],
      provenanceSources: [...ev.provenanceSources],
    };
  }
  return cloned;
}

function recordDayEvidence(
  ev: StudentForensicEvidence,
  rawDate: unknown,
  rawMinutes: unknown,
  sourceLabel: string,
  options?: { additiveSession?: boolean; capPerEntry?: number }
): boolean {
  const cleanDate = getVietnamDateKey(rawDate, '');
  if (!cleanDate) return false;
  const todayIso = getVietnamDateKey();
  if (cleanDate > todayIso || cleanDate < '2024-01-01') return false;

  const num = Math.round(Number(rawMinutes) || 0);
  if (!Number.isFinite(num) || num <= 0) return false;
  const cleanMins = Math.min(options?.capPerEntry || 240, sanitizeDailyHistoryMinutes(num));
  if (cleanMins <= 0) return false;

  if (options?.additiveSession) {
    ev.sessionDayAccum[cleanDate] = Math.min(
      240,
      (ev.sessionDayAccum[cleanDate] || 0) + Math.min(90, cleanMins)
    );
  } else {
    ev.recoveredDailyHistory[cleanDate] = Math.max(
      ev.recoveredDailyHistory[cleanDate] || 0,
      cleanMins
    );
  }

  if (!ev.daySources[cleanDate]) ev.daySources[cleanDate] = [];
  addUnique(ev.daySources[cleanDate], sourceLabel);
  addUnique(ev.provenanceSources, sourceLabel);
  ev.latestReadDate = compareDateIsoMax(ev.latestReadDate, cleanDate);
  return true;
}

interface EnrichedReaderMatcher {
  reader: ReaderAnalyticsProfile;
  aliasUids: string[];
  aliasNames: string[];
  emails: string[];
  cccds: string[];
}

function matchRecordToReader(
  record: {
    id?: unknown;
    uid?: unknown;
    userEmail?: unknown;
    userName?: unknown;
    cccdNumber?: unknown;
  },
  matchers: EnrichedReaderMatcher[],
  assignmentsMap: ReturnType<typeof loadAdminSessionAssignments>
): EnrichedReaderMatcher | undefined {
  const recEmail = normalizeEmailKey(record.userEmail);
  const recCccd =
    normalizeCccdKey(record.cccdNumber) || extractEmbeddedCccdFromId(record.uid || record.id);
  const recUid = toSafeStr(record.uid || record.id);
  const recNameNoAccent = normalizeNameNoAccent(record.userName);

  // Fast exact checks first
  for (const m of matchers) {
    if (recUid && (m.reader.uid === recUid || m.aliasUids.includes(recUid))) {
      return m;
    }
    if (recEmail && recEmail.length > 3 && m.emails.includes(recEmail)) {
      return m;
    }
    if (recCccd && recCccd.length >= 6 && m.cccds.includes(recCccd)) {
      return m;
    }
  }

  // Fallback to full flexible matcher
  const safeRecordForMatch = {
    id: toSafeStr(record.id) || undefined,
    uid: toSafeStr(record.uid) || undefined,
    userEmail: toSafeStr(record.userEmail) || undefined,
    userName: toSafeStr(record.userName) || undefined,
    cccdNumber: toSafeStr(record.cccdNumber) || undefined,
  };
  for (const m of matchers) {
    if (
      doesRecordMatchUser(
        safeRecordForMatch,
        {
          uid: m.reader.uid,
          aliasUids: m.aliasUids,
          aliasNames: m.aliasNames,
          userEmail: m.emails[0] || '',
          userName: m.reader.name,
          cccdNumber: m.cccds[0] || '',
        },
        assignmentsMap
      )
    ) {
      return m;
    }
  }

  // Exact full Vietnamese name match (no-accent, >= 2 words) when unique
  if (recNameNoAccent && recNameNoAccent.split(' ').length >= 2) {
    const nameMatches = matchers.filter((m) =>
      m.aliasNames.some((n) => normalizeNameNoAccent(n) === recNameNoAccent)
    );
    if (nameMatches.length === 1) {
      return nameMatches[0];
    }
  }

  return undefined;
}

function extractStatsObjectEvidence(
  ev: StudentForensicEvidence,
  statsObj: Record<string, any> | null,
  sourceLabel: string
): boolean {
  if (!statsObj || typeof statsObj !== 'object' || Array.isArray(statsObj)) return false;
  let foundAny = false;

  const mins = Math.max(
    extractSafePositiveTotal(statsObj.totalMinutes),
    extractSafePositiveTotal(statsObj.totalMinutesRead),
    extractSafePositiveTotal(statsObj.minutesRead),
    extractSafePositiveTotal(statsObj.readingTime)
  );
  if (mins > ev.maxTotalMinutes) {
    ev.maxTotalMinutes = mins;
    addUnique(ev.provenanceSources, sourceLabel);
    foundAny = true;
  }

  const pages = Math.max(
    extractSafePositiveTotal(statsObj.totalPagesRead),
    extractSafePositiveTotal(statsObj.totalPages),
    extractSafePositiveTotal(statsObj.pagesRead)
  );
  if (pages > ev.maxTotalPages) {
    ev.maxTotalPages = pages;
    addUnique(ev.provenanceSources, sourceLabel);
    foundAny = true;
  }

  const streakVal = Math.max(
    0,
    Math.round(Number(statsObj.currentStreak) || 0),
    Math.round(Number(statsObj.streak) || 0),
    Math.round(Number(statsObj.readingStreak) || 0)
  );
  if (streakVal > 0 && streakVal <= 3650) {
    if (streakVal > ev.maxStreak) {
      ev.maxStreak = streakVal;
      addUnique(ev.provenanceSources, sourceLabel);
      foundAny = true;
    }
  }

  const longestVal = Math.max(0, Math.round(Number(statsObj.longestStreak) || 0));
  if (longestVal > 0 && longestVal <= 3650 && longestVal > ev.maxLongestStreak) {
    ev.maxLongestStreak = longestVal;
  }

  const booksFinished = Math.max(0, Math.round(Number(statsObj.totalBooksFinished) || 0));
  if (booksFinished > ev.maxBooksReadCount && booksFinished < 2000) {
    ev.maxBooksReadCount = booksFinished;
  }

  if (statsObj.dailyHistory && typeof statsObj.dailyHistory === 'object') {
    for (const [k, v] of Object.entries(statsObj.dailyHistory)) {
      const val = typeof v === 'object' && v !== null ? (v as any).minutes : v;
      if (recordDayEvidence(ev, k, val, sourceLabel)) foundAny = true;
    }
  }

  if (statsObj.readingHistoryByDate && typeof statsObj.readingHistoryByDate === 'object') {
    for (const [k, v] of Object.entries(statsObj.readingHistoryByDate)) {
      const val = typeof v === 'object' && v !== null ? (v as any).minutes : v;
      if (recordDayEvidence(ev, k, val, sourceLabel)) foundAny = true;
    }
  }

  if (Array.isArray(statsObj.activeDates)) {
    for (const dKey of statsObj.activeDates) {
      const cleanDate = getVietnamDateKey(dKey, '');
      if (cleanDate && !ev.recoveredDailyHistory[cleanDate]) {
        if (recordDayEvidence(ev, cleanDate, 10, sourceLabel)) foundAny = true;
      }
    }
  }

  for (const [topKey, topVal] of Object.entries(statsObj)) {
    if (topKey.startsWith('dailyHistory.')) {
      const dk = topKey.slice('dailyHistory.'.length);
      const val = typeof topVal === 'object' && topVal !== null ? (topVal as any).minutes : topVal;
      if (recordDayEvidence(ev, dk, val, sourceLabel)) foundAny = true;
    }
  }

  if (statsObj.lastReadDate && isExplicitValidDateString(statsObj.lastReadDate)) {
    const cleanLast = getVietnamDateKey(statsObj.lastReadDate, '');
    if (cleanLast) {
      ev.latestReadDate = compareDateIsoMax(ev.latestReadDate, cleanLast);
      // Only backfill lastReadDate when no dailyHistory dates exist yet (avoid fabricating extra minutes)
      if (mins > 0 && Object.keys(ev.recoveredDailyHistory).length === 0) {
        if (
          recordDayEvidence(
            ev,
            cleanLast,
            Math.min(60, Number(statsObj.totalMinutesToday) || mins),
            sourceLabel
          )
        ) {
          foundAny = true;
        }
      }
    }
  }

  return foundAny;
}

/**
 * Scan browser IndexedDB databases read-only (including legacy Firestore cache DBs & app DBs)
 * and localStorage keys for any surviving reading statistics, pending sessions, or dailyHistory.
 */
async function scanBrowserStorageReadOnly(
  matchers: EnrichedReaderMatcher[],
  evidenceByUid: Record<string, StudentForensicEvidence>,
  assignmentsMap: ReturnType<typeof loadAdminSessionAssignments>
): Promise<{ scannedCount: number; matchedUids: Set<string>; note: string; error?: string }> {
  let scannedCount = 0;
  const matchedUids = new Set<string>();
  let localStorageHits = 0;
  let idbHits = 0;

  const inspectUnknownRecord = (
    payload: unknown,
    sourceLabel: string,
    hintKey?: string
  ): void => {
    if (!payload) return;
    if (Array.isArray(payload)) {
      for (const item of payload.slice(0, 500)) {
        inspectUnknownRecord(item, sourceLabel, hintKey);
      }
      return;
    }
    if (typeof payload !== 'object') return;
    const obj = payload as Record<string, any>;

    // Check if object itself is a map of bookId -> { currentPage, lastReadAt }
    const keys = Object.keys(obj);
    if (
      hintKey &&
      hintKey.includes('reading_progress_') &&
      keys.length > 0 &&
      typeof obj[keys[0]] === 'object' &&
      obj[keys[0]] !== null &&
      ('currentPage' in obj[keys[0]] || 'lastReadAt' in obj[keys[0]])
    ) {
      const hintUid = hintKey.replace(/^.*reading_progress_/, '').trim();
      const matched = matchRecordToReader({ uid: hintUid }, matchers, assignmentsMap);
      if (matched) {
        const ev = evidenceByUid[matched.reader.uid];
        if (ev) {
          let totalProgPages = 0;
          for (const prog of Object.values(obj)) {
            if (!prog || typeof prog !== 'object') continue;
            const p = prog as Record<string, any>;
            const pages = Math.max(0, Math.round(Number(p.currentPage) || 0));
            totalProgPages += pages;
            const dt = p.lastReadAt || p.updatedAt;
            if (dt && pages > 0) {
              const estMins = Math.min(45, Math.max(5, Math.round(pages * 1.1)));
              if (recordDayEvidence(ev, dt, estMins, sourceLabel)) {
                matchedUids.add(matched.reader.uid);
              }
            }
          }
          if (totalProgPages > ev.maxTotalPages) {
            ev.maxTotalPages = totalProgPages;
            addUnique(ev.provenanceSources, sourceLabel);
            matchedUids.add(matched.reader.uid);
          }
        }
      }
      return;
    }

    const hintUid =
      hintKey &&
      (hintKey.includes('khkt-') ||
        hintKey.includes('reading_stats_') ||
        hintKey.includes('admin_managed_student_'))
        ? hintKey
            .replace(/^readplus_reading_stats_/, '')
            .replace(/^readplus_admin_managed_student_/, '')
            .trim()
        : '';

    const matched = matchRecordToReader(
      {
        id: obj.id || obj.sessionId,
        uid: obj.uid || obj.userId || obj.studentId || hintUid,
        userEmail: obj.userEmail || obj.email || obj.studentEmail,
        userName: obj.userName || obj.name || obj.studentName || obj.displayName || obj.fullName,
        cccdNumber: obj.cccdNumber || obj.cccd,
      },
      matchers,
      assignmentsMap
    );

    if (!matched) {
      // Check nested known arrays (e.g. backup wrapper { data: ... } or { sessions: [...] })
      if (Array.isArray(obj.sessions)) {
        inspectUnknownRecord(obj.sessions, sourceLabel);
      }
      if (Array.isArray(obj.addedSessions)) {
        inspectUnknownRecord(obj.addedSessions, sourceLabel, hintKey);
      }
      return;
    }

    const ev = evidenceByUid[matched.reader.uid];
    if (!ev) return;

    let touched = false;
    if (extractStatsObjectEvidence(ev, obj, sourceLabel)) touched = true;

    if (obj.readingStatsJson) {
      const parsedStats = safeParseJsonObject<Record<string, any> | null>(
        obj.readingStatsJson,
        null
      );
      if (extractStatsObjectEvidence(ev, parsedStats, sourceLabel)) touched = true;
    }

    // Session-shaped object (e.g. pending unload / beacon / global reading session)
    const sessionMins = sanitizeSessionMinutes(
      obj.minutes ??
        obj.durationMinutes ??
        obj.readingMinutes ??
        (Number(obj.elapsedSeconds) > 0 ? Math.floor(Number(obj.elapsedSeconds) / 60) : 0)
    );
    const sessionDate =
      obj.dateIso || obj.readingDate || obj.completedAt || obj.createdAt || obj.startedAt;
    if (sessionMins > 0 && sessionMins < 300 && sessionDate) {
      if (
        recordDayEvidence(ev, sessionDate, sessionMins, sourceLabel, {
          additiveSession: true,
        })
      ) {
        touched = true;
      }
    }

    if (Array.isArray(obj.addedSessions)) {
      for (const s of obj.addedSessions) {
        if (!s || typeof s !== 'object') continue;
        const m = sanitizeSessionMinutes(s.minutes);
        if (m > 0 && (s.dateIso || s.createdAt)) {
          if (recordDayEvidence(ev, s.dateIso || s.createdAt, m, sourceLabel)) {
            touched = true;
          }
        }
      }
    }

    if (touched) {
      matchedUids.add(matched.reader.uid);
    }
  };

  // 3A. Scan localStorage keys (read-only)
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (!key) continue;
        const lower = key.toLowerCase();
        if (
          !lower.includes('readplus') &&
          !lower.includes('khkt') &&
          !lower.includes('reading') &&
          !lower.includes('streak') &&
          !lower.includes('history') &&
          !lower.includes('user')
        ) {
          continue;
        }
        // Skip heavy book catalogs/covers
        if (
          lower.includes('catalog') ||
          lower.includes('cover') ||
          lower.includes('pdf') ||
          lower.includes('epub')
        ) {
          continue;
        }
        scannedCount++;
        const raw = window.localStorage.getItem(key);
        if (!raw || raw.length > 2_000_000) continue;
        const parsed = safeParseJsonObject<unknown>(raw, null);
        if (parsed) {
          const prevSize = matchedUids.size;
          inspectUnknownRecord(parsed, 'Bộ nhớ localStorage', key);
          if (matchedUids.size >= prevSize) {
            localStorageHits++;
          }
        }
      }
    }
  } catch {
    // Ignore restricted storage access
  }

  // 3B. Scan IndexedDB databases (read-only, never creates/upgrades DBs)
  try {
    if (typeof window !== 'undefined' && window.indexedDB) {
      const dbNames = new Set<string>();
      const idbAny = window.indexedDB as IDBFactory & {
        databases?: () => Promise<Array<{ name?: string; version?: number }>>;
      };
      if (typeof idbAny.databases === 'function') {
        try {
          const list = await idbAny.databases();
          for (const item of list) {
            if (item?.name) dbNames.add(item.name);
          }
        } catch {
          // Ignore if browser blocks databases() enumeration
        }
      }

      const textDecoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8', { fatal: false }) : null;

      for (const dbName of dbNames) {
        const lowerName = dbName.toLowerCase();
        if (
          !lowerName.includes('firestore') &&
          !lowerName.includes('readplus') &&
          !lowerName.includes('khkt') &&
          !lowerName.includes('firebase')
        ) {
          continue;
        }

        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (!settled) {
              settled = true;
              resolve();
            }
          };

          try {
            const openReq = window.indexedDB.open(dbName);
            const timeout = window.setTimeout(finish, 2500);

            openReq.onerror = () => {
              window.clearTimeout(timeout);
              finish();
            };
            openReq.onblocked = () => {
              window.clearTimeout(timeout);
              finish();
            };
            openReq.onsuccess = () => {
              const idb = openReq.result;
              try {
                const storeNames = Array.from(idb.objectStoreNames).filter((name) => {
                  const ln = name.toLowerCase();
                  return (
                    ln.includes('document') ||
                    ln.includes('mutation') ||
                    ln.includes('user') ||
                    ln.includes('session') ||
                    ln.includes('reading') ||
                    ln.includes('progress') ||
                    ln.includes('stat')
                  );
                });

                if (storeNames.length === 0) {
                  idb.close();
                  window.clearTimeout(timeout);
                  finish();
                  return;
                }

                let pendingStores = storeNames.length;
                const doneOneStore = () => {
                  pendingStores--;
                  if (pendingStores <= 0) {
                    try {
                      idb.close();
                    } catch {}
                    window.clearTimeout(timeout);
                    finish();
                  }
                };

                for (const storeName of storeNames) {
                  try {
                    const tx = idb.transaction(storeName, 'readonly');
                    const store = tx.objectStore(storeName);
                    const cursorReq = store.openCursor();
                    let storeCount = 0;

                    cursorReq.onerror = () => doneOneStore();
                    cursorReq.onsuccess = () => {
                      const cursor = cursorReq.result;
                      if (!cursor || storeCount >= 800) {
                        doneOneStore();
                        return;
                      }
                      storeCount++;
                      scannedCount++;

                      const val = cursor.value;
                      try {
                        if (val && typeof val === 'object' && !(val instanceof Uint8Array)) {
                          inspectUnknownRecord(val, 'Bộ nhớ IndexedDB cũ', String(cursor.key || ''));
                        }
                        // Extract embedded JSON stats inside legacy Firestore protobuf bytes if present
                        const maybeBytes =
                          val instanceof Uint8Array
                            ? val
                            : val?.unknownDocument ||
                              val?.document ||
                              val?.baseMutations ||
                              val?.mutations;
                        if (maybeBytes && textDecoder) {
                          const rawBytes =
                            maybeBytes instanceof Uint8Array
                              ? maybeBytes
                              : maybeBytes?.buffer instanceof ArrayBuffer
                              ? new Uint8Array(maybeBytes.buffer)
                              : null;
                          if (rawBytes && rawBytes.byteLength > 20 && rawBytes.byteLength < 250_000) {
                            const decoded = textDecoder.decode(rawBytes);
                            if (
                              decoded.includes('dailyHistory') ||
                              decoded.includes('totalMinutes') ||
                              decoded.includes('readingHistoryByDate')
                            ) {
                              // Look for embedded readingStatsJson block
                              const jsonMatches = decoded.match(
                                /\{"totalMinutes":[^}]{0,12000}?"dailyHistory":\{[^}]*\}[^{]{0,3000}?\}/g
                              );
                              const emailMatch = decoded.match(
                                /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
                              );
                              const cccdMatch = decoded.match(/khkt-cccd-(\d{6,15})/);
                              if (emailMatch || cccdMatch) {
                                const matched = matchRecordToReader(
                                  {
                                    userEmail: emailMatch?.[0] || '',
                                    cccdNumber: cccdMatch?.[1] || '',
                                  },
                                  matchers,
                                  assignmentsMap
                                );
                                if (matched && jsonMatches) {
                                  const ev = evidenceByUid[matched.reader.uid];
                                  for (const rawJson of jsonMatches) {
                                    const parsed = safeParseJsonObject<Record<string, any> | null>(
                                      rawJson,
                                      null
                                    );
                                    if (
                                      ev &&
                                      extractStatsObjectEvidence(
                                        ev,
                                        parsed,
                                        'Bộ đệm IndexedDB Firestore cũ'
                                      )
                                    ) {
                                      matchedUids.add(matched.reader.uid);
                                      idbHits++;
                                    }
                                  }
                                }
                              }
                            }
                          }
                        }
                      } catch {
                        // Ignore malformed store record
                      }
                      cursor.continue();
                    };
                  } catch {
                    doneOneStore();
                  }
                }
              } catch {
                try {
                  idb.close();
                } catch {}
                window.clearTimeout(timeout);
                finish();
              }
            };
          } catch {
            finish();
          }
        });
      }
    }
  } catch {
    // Ignore IDB failures gracefully
  }

  return {
    scannedCount,
    matchedUids,
    note:
      scannedCount > 0
        ? `Đã kiểm tra ${scannedCount} mục bộ nhớ cục bộ (${localStorageHits} khóa localStorage, ${idbHits} mẫu IndexedDB)`
        : 'Không có dữ liệu cũ còn lưu trong trình duyệt này',
  };
}

/**
 * Rebuild candidates list, orphan assignments, outage streak bridges & inline edits 100% on RAM.
 */
export function buildForensicReportFromEvidence(params: {
  readers: ReaderAnalyticsProfile[];
  rawEvidenceByUid: Record<string, StudentForensicEvidence>;
  sourceSummaries: RecoverySourceSummary[];
  allBackupRows: BackupImportRecord[];
  manualBackupAssignments: Record<string, string>;
  allOrphanCloudRecords?: OrphanCloudRecord[];
  manualOrphanAssignments?: Record<string, string>;
  outageDateRange?: OutageDateRange | null;
  manualStudentEdits?: Record<string, AdminManualStudentEdit>;
  rawUsersSnapshot?: Record<string, any>[];
  scannedAtIso?: string;
}): ForensicRecoveryReport {
  const {
    readers,
    rawEvidenceByUid,
    sourceSummaries,
    allBackupRows,
    manualBackupAssignments,
    allOrphanCloudRecords = [],
    manualOrphanAssignments = {},
    outageDateRange = null,
    manualStudentEdits = {},
    rawUsersSnapshot = [],
    scannedAtIso = new Date().toISOString(),
  } = params;

  const baseList = ensureStrictUniqueReadersList(Array.isArray(readers) ? readers : []);
  const assignmentsMap = loadAdminSessionAssignments();
  const todayIso = getVietnamDateKey();
  const outageBridgeDates = expandVietnamDateRange(outageDateRange);

  const matchers: EnrichedReaderMatcher[] = baseList.map((r) => ({
    reader: r,
    aliasUids: Array.from(new Set([r.uid, ...(r.aliasUids || [])].filter(Boolean))),
    aliasNames: [r.name].filter(Boolean),
    emails: [normalizeEmailKey(r.email)].filter(Boolean),
    cccds: [normalizeCccdKey(r.cccdNumber), extractEmbeddedCccdFromId(r.uid)].filter(Boolean),
  }));

  const workingEvidence = cloneEvidenceMap(rawEvidenceByUid);
  for (const reader of baseList) {
    if (!workingEvidence[reader.uid]) {
      workingEvidence[reader.uid] = createInitialEvidence(reader);
    }
  }

  // Merge manually-assigned Orphan Cloud Records on RAM
  const unmatchedOrphanCloudRecords: OrphanCloudRecord[] = [];
  const assignedOrphansByUid = new Map<string, OrphanCloudRecord[]>();

  for (const orphan of allOrphanCloudRecords) {
    const targetUid = manualOrphanAssignments[orphan.key];
    const targetReader = targetUid ? baseList.find((r) => r.uid === targetUid) : undefined;
    if (!targetReader) {
      unmatchedOrphanCloudRecords.push(orphan);
      continue;
    }

    const ev = workingEvidence[targetReader.uid];
    if (!ev) continue;

    const list = assignedOrphansByUid.get(targetReader.uid) || [];
    list.push(orphan);
    assignedOrphansByUid.set(targetReader.uid, list);

    const colLabel =
      orphan.collection === 'users'
        ? 'Ghép hồ sơ mồ côi'
        : orphan.collection === 'reading_sessions'
        ? 'Ghép phiên đọc mồ côi'
        : orphan.collection === 'paper_reading_sessions'
        ? 'Ghép sách giấy mồ côi'
        : orphan.collection === 'reading_journals'
        ? 'Ghép nhật ký mồ côi'
        : 'Ghép tiến độ mồ côi';

    if (orphan.collection === 'users') {
      addUnique(ev.mergedDocIds, orphan.id);
    }
    if (orphan.totalMinutes > 0) {
      const hasDailyEntries = Object.keys(orphan.dailyHistory).length > 0;
      if (hasDailyEntries) {
        for (const [dKey, mins] of Object.entries(orphan.dailyHistory)) {
          recordDayEvidence(ev, dKey, mins, colLabel, {
            additiveSession:
              orphan.collection === 'reading_sessions' ||
              orphan.collection === 'paper_reading_sessions',
          });
        }
      } else {
        ev.maxTotalMinutes = Math.max(ev.maxTotalMinutes, ev.maxTotalMinutes + orphan.totalMinutes);
        addUnique(ev.provenanceSources, colLabel);
      }
    }
    if (orphan.lastReadDate) {
      ev.latestReadDate = compareDateIsoMax(ev.latestReadDate, orphan.lastReadDate);
    }
    addUnique(ev.provenanceSources, colLabel);
  }

  // Merge backup rows into working evidence
  const unmatchedBackupRows: BackupImportRecord[] = [];
  const backupMatchedUids = new Set<string>();

  for (const row of allBackupRows) {
    const manualUid = manualBackupAssignments[row.id];
    let matchedReader = manualUid ? baseList.find((r) => r.uid === manualUid) : undefined;

    if (!matchedReader) {
      const autoMatched = matchRecordToReader(
        {
          uid: row.rawUid,
          userEmail: row.rawEmail,
          userName: row.rawName,
          cccdNumber: row.rawCccd,
        },
        matchers,
        assignmentsMap
      );
      matchedReader = autoMatched?.reader;
    }

    if (!matchedReader) {
      unmatchedBackupRows.push(row);
      continue;
    }

    const ev = workingEvidence[matchedReader.uid];
    if (!ev) continue;

    const label = `Tệp sao lưu (${row.fileName})`;
    let touched = false;

    if (row.totalMinutes > ev.maxTotalMinutes) {
      ev.maxTotalMinutes = row.totalMinutes;
      addUnique(ev.provenanceSources, label);
      touched = true;
    }
    if (row.totalPages > ev.maxTotalPages) {
      ev.maxTotalPages = row.totalPages;
      addUnique(ev.provenanceSources, label);
      touched = true;
    }
    if (row.streak > ev.maxStreak && row.streak <= 3650) {
      ev.maxStreak = row.streak;
      addUnique(ev.provenanceSources, label);
      touched = true;
    }
    if (row.lastReadDate) {
      ev.latestReadDate = compareDateIsoMax(ev.latestReadDate, row.lastReadDate);
    }
    for (const [dKey, mins] of Object.entries(row.dailyHistory)) {
      if (recordDayEvidence(ev, dKey, mins, label)) {
        touched = true;
      }
    }
    if (touched || row.totalMinutes > 0 || row.streak > 0) {
      backupMatchedUids.add(matchedReader.uid);
    }
  }

  // Update backup_file source summary dynamically
  const nextSummaries: RecoverySourceSummary[] = sourceSummaries.map((s) => {
    if (s.id !== 'backup_file') return s;
    if (allBackupRows.length === 0) {
      return {
        ...s,
        status: 'idle',
        scannedCount: 0,
        matchedStudentsCount: 0,
        detailNote: 'Chưa nạp tệp sao lưu (hỗ trợ .json, .csv, .xlsx, .xls)',
      };
    }
    return {
      ...s,
      status: 'done',
      scannedCount: allBackupRows.length,
      matchedStudentsCount: backupMatchedUids.size,
      detailNote: `Đã nạp ${allBackupRows.length} dòng (${backupMatchedUids.size} học sinh khớp, ${unmatchedBackupRows.length} dòng chưa khớp)`,
    };
  });

  // Compute before vs after candidates for every reader
  const candidates: ForensicStudentCandidate[] = [];
  let recoverableStudentsCount = 0;
  let totalRecoverableMinutes = 0;
  let totalRestoredDays = 0;

  for (const reader of baseList) {
    const ev = workingEvidence[reader.uid] || createInitialEvidence(reader);
    const assignedOrphans = assignedOrphansByUid.get(reader.uid) || [];
    const manualEdit = manualStudentEdits[reader.uid];

    const beforeDaily: Record<string, number> = { ...ev.existingDailyHistory };
    const afterDaily: Record<string, number> = { ...beforeDaily };

    // Merge recovered days + session day sums using Math.max (monotonic, never double-counts)
    const allDateKeys = new Set<string>([
      ...Object.keys(beforeDaily),
      ...Object.keys(ev.recoveredDailyHistory),
      ...Object.keys(ev.sessionDayAccum),
    ]);

    const restoredDaysDetail: RecoveredDayDetail[] = [];
    let restoredDaysCount = 0;
    let improvedDaysCount = 0;

    for (const dKey of Array.from(allDateKeys).sort()) {
      const beforeM = Math.max(0, Math.round(Number(beforeDaily[dKey]) || 0));
      const candidateM = Math.max(
        beforeM,
        Math.round(Number(ev.recoveredDailyHistory[dKey]) || 0),
        Math.round(Number(ev.sessionDayAccum[dKey]) || 0)
      );
      if (candidateM > 0) {
        afterDaily[dKey] = candidateM;
        if (beforeM <= 0 && candidateM > 0) {
          restoredDaysCount++;
          restoredDaysDetail.push({
            dateIso: dKey,
            beforeMinutes: 0,
            afterMinutes: candidateM,
            deltaMinutes: candidateM,
            sources: ev.daySources[dKey] || ['Lịch sử tổng hợp'],
          });
        } else if (candidateM > beforeM) {
          improvedDaysCount++;
          restoredDaysDetail.push({
            dateIso: dKey,
            beforeMinutes: beforeM,
            afterMinutes: candidateM,
            deltaMinutes: candidateM - beforeM,
            sources: ev.daySources[dKey] || ['Lịch sử tổng hợp'],
          });
        }
      }
    }

    const beforeTotalMinutes = Math.max(0, Math.round(Number(reader.totalMinutes) || 0));
    const beforeTotalPages = Math.max(0, Math.round(Number(reader.totalPages) || 0));
    const beforeStreak = Math.max(0, Math.round(Number(reader.currentStreak) || 0));

    const sumAfterDailyMins = Object.values(afterDaily).reduce(
      (sum, m) => sum + (Number(m) || 0),
      0
    );
    const autoAfterMinutes = Math.max(beforeTotalMinutes, ev.maxTotalMinutes, sumAfterDailyMins);

    const existingBridged = Array.isArray(reader.bridgedOutageDates)
      ? reader.bridgedOutageDates
      : [];
    const combinedBridgedOutageDates = Array.from(
      new Set([...existingBridged, ...outageBridgeDates])
    ).sort();
    const combinedBridgedSet = new Set(combinedBridgedOutageDates);

    const beforeActiveDates = Object.keys(beforeDaily).sort();
    const afterActiveDates = Object.keys(afterDaily).sort();
    const beforeLastDate = beforeActiveDates[beforeActiveDates.length - 1] || '';
    const rawAfterLastDate = compareDateIsoMax(
      ev.latestReadDate,
      afterActiveDates[afterActiveDates.length - 1] || beforeLastDate
    );
    const hasUnbrokenEvidence = isStreakUnbrokenAsOf(
      rawAfterLastDate,
      todayIso,
      combinedBridgedSet
    );

    // Raw streak WITHOUT outage bridge (to see whether the outage bridge actually rescued a broken streak)
    const rawUnbridgedStreak = calculateStreak({
      dailyHistory: afterDaily,
      todayKey: todayIso,
      lastReadDate: rawAfterLastDate || null,
      adminOverride: reader.adminOverride || null,
      manualStreakBase: reader.manualStreakBase || null,
      fallbackStreak: 0,
    });

    const bridgedCalculatedStreak = calculateStreak({
      dailyHistory: afterDaily,
      bridgedOutageDates: combinedBridgedOutageDates,
      todayKey: todayIso,
      lastReadDate: rawAfterLastDate || null,
      adminOverride: reader.adminOverride || null,
      manualStreakBase: reader.manualStreakBase || null,
      fallbackStreak: hasUnbrokenEvidence ? Math.max(beforeStreak, ev.maxStreak) : 0,
    });

    const isStreakBridged =
      outageBridgeDates.length > 0 && bridgedCalculatedStreak > Math.max(beforeStreak, rawUnbridgedStreak);
    if (isStreakBridged) {
      addUnique(
        ev.provenanceSources,
        `Nối cầu lỗi app (${outageDateRange?.from} → ${outageDateRange?.to})`
      );
    }

    const autoAfterStreak = hasUnbrokenEvidence
      ? Math.max(beforeStreak, ev.maxStreak, bridgedCalculatedStreak)
      : bridgedCalculatedStreak;

    // Apply Admin direct inline edits (100% on RAM)
    const hasManualMinutes =
      manualEdit && typeof manualEdit.totalMinutes === 'number' && Number.isFinite(manualEdit.totalMinutes);
    const hasManualStreak =
      manualEdit && typeof manualEdit.currentStreak === 'number' && Number.isFinite(manualEdit.currentStreak);
    const isManuallyEdited = Boolean(hasManualMinutes || hasManualStreak);

    const afterTotalMinutes = hasManualMinutes
      ? Math.max(0, Math.round(manualEdit!.totalMinutes!))
      : autoAfterMinutes;

    const afterStreak = hasManualStreak
      ? Math.max(0, Math.min(3650, Math.round(manualEdit!.currentStreak!)))
      : autoAfterStreak;

    if (isManuallyEdited) {
      addUnique(ev.provenanceSources, 'Admin chỉnh tay');
    }

    const afterTotalPages = Math.max(
      beforeTotalPages,
      ev.maxTotalPages,
      afterTotalMinutes > beforeTotalMinutes
        ? beforeTotalPages + Math.round((afterTotalMinutes - beforeTotalMinutes) * 0.8)
        : beforeTotalPages
    );
    const afterLongestStreak = Math.max(afterStreak, ev.maxLongestStreak);

    const afterLastDate =
      hasManualStreak && afterStreak > 0
        ? compareDateIsoMax(rawAfterLastDate, todayIso)
        : rawAfterLastDate;

    const deltaMinutes = afterTotalMinutes - beforeTotalMinutes;
    const deltaPages = Math.max(0, afterTotalPages - beforeTotalPages);
    const deltaStreak = afterStreak - beforeStreak;

    // Build durable UTC+7 manualStreakBase whenever recovered/bridged/edited streak exceeds raw unbridged dailyHistory streak
    let nextManualStreakBase: ManualStreakBase | undefined = reader.manualStreakBase;
    if (hasManualStreak) {
      if (afterStreak <= 0) {
        nextManualStreakBase = undefined;
      } else {
        nextManualStreakBase = {
          streak: afterStreak,
          baseDate: todayIso,
          updatedAt: Date.now(),
          reason: manualEdit?.note?.trim() || 'Khôi phục chuỗi bởi Quản trị viên',
        };
      }
    } else if (
      afterStreak > 0 &&
      (afterStreak > rawUnbridgedStreak || isStreakBridged)
    ) {
      const baseDate = hasUnbrokenEvidence ? afterLastDate || todayIso : todayIso;
      nextManualStreakBase = {
        streak: afterStreak,
        baseDate,
        updatedAt: Date.now(),
        reason:
          manualEdit?.note?.trim() ||
          (isStreakBridged
            ? `Nối cầu chuỗi đợt lỗi app (${outageDateRange?.from} → ${outageDateRange?.to})`
            : 'Khôi phục chuỗi bởi Quản trị viên'),
      };
    }

    const hasRecoverableChanges =
      deltaMinutes !== 0 ||
      deltaPages > 0 ||
      deltaStreak !== 0 ||
      restoredDaysCount > 0 ||
      improvedDaysCount > 0 ||
      isStreakBridged ||
      isManuallyEdited ||
      assignedOrphans.length > 0;

    if (hasRecoverableChanges) {
      recoverableStudentsCount++;
      totalRecoverableMinutes += Math.max(0, deltaMinutes);
      totalRestoredDays += restoredDaysCount;
    }

    candidates.push({
      uid: reader.uid,
      aliasUids: reader.aliasUids || [],
      mergedDocIds: ev.mergedDocIds,
      name: reader.name || 'Độc giả READ+',
      email: reader.email || '',
      cccdNumber: reader.cccdNumber || '',
      className: reader.className || '',
      role: reader.role || 'reader',
      before: {
        totalMinutes: beforeTotalMinutes,
        totalPages: beforeTotalPages,
        currentStreak: beforeStreak,
        activeDaysCount: beforeActiveDates.length,
        dailyHistory: beforeDaily,
        lastReadDate: beforeLastDate,
      },
      after: {
        totalMinutes: afterTotalMinutes,
        totalPages: afterTotalPages,
        currentStreak: afterStreak,
        activeDaysCount: afterActiveDates.length,
        dailyHistory: afterDaily,
        lastReadDate: afterLastDate,
        longestStreak: afterLongestStreak,
        booksReadCount: Math.max(reader.booksReadCount || 0, ev.maxBooksReadCount),
      },
      deltaMinutes,
      deltaPages,
      deltaStreak,
      restoredDaysCount,
      improvedDaysCount,
      restoredDaysDetail: restoredDaysDetail.sort((a, b) => b.dateIso.localeCompare(a.dateIso)),
      provenanceSources: ev.provenanceSources,
      hasRecoverableChanges,
      bridgedOutageDates: isStreakBridged ? combinedBridgedOutageDates : existingBridged,
      isStreakBridged,
      isManuallyEdited,
      manualEditNote: manualEdit?.note,
      assignedOrphans,
      manualStreakBase: nextManualStreakBase,
      adminOverride: reader.adminOverride,
    });
  }

  // Sort: recoverable students first (by deltaMinutes + deltaStreak + restoredDays desc), then alphabetical
  candidates.sort((a, b) => {
    if (a.hasRecoverableChanges !== b.hasRecoverableChanges) {
      return a.hasRecoverableChanges ? -1 : 1;
    }
    const scoreA =
      Math.abs(a.deltaMinutes) * 2 +
      Math.abs(a.deltaStreak) * 30 +
      a.restoredDaysCount * 20 +
      a.assignedOrphans.length * 50;
    const scoreB =
      Math.abs(b.deltaMinutes) * 2 +
      Math.abs(b.deltaStreak) * 30 +
      b.restoredDaysCount * 20 +
      b.assignedOrphans.length * 50;
    if (scoreB !== scoreA) return scoreB - scoreA;
    return a.name.localeCompare(b.name, 'vi');
  });

  const totalScannedRecords = nextSummaries.reduce((sum, s) => sum + s.scannedCount, 0);

  return {
    scannedAtIso,
    sourceSummaries: nextSummaries,
    candidates,
    allBackupRows,
    unmatchedBackupRows,
    manualBackupAssignments,
    allOrphanCloudRecords,
    unmatchedOrphanCloudRecords,
    manualOrphanAssignments,
    outageDateRange,
    manualStudentEdits,
    rawUsersSnapshot,
    totalScannedRecords,
    recoverableStudentsCount,
    totalRecoverableMinutes,
    totalRestoredDays,
    rawEvidenceByUid,
  };
}

/**
 * Full 4-source Read-Only Forensic Scan backed by Cloud SQL snapshot (1 single DB round-trip!).
 */
export async function runMultiSourceForensicScan(
  currentReaders: ReaderAnalyticsProfile[],
  onProgress?: (summaries: RecoverySourceSummary[]) => void
): Promise<ForensicRecoveryReport> {
  const baseList = ensureStrictUniqueReadersList(
    Array.isArray(currentReaders) ? currentReaders : []
  );
  const assignmentsMap = loadAdminSessionAssignments();

  const summaries: RecoverySourceSummary[] = [
    {
      id: 'firestore_core',
      label: 'Cơ sở dữ liệu Cloud & API',
      status: 'scanning',
      scannedCount: 0,
      matchedStudentsCount: 0,
      detailNote: 'Đang tải ảnh chụp 1 lần từ users, phiên đọc, sách giấy, nhật ký & KHKT...',
    },
    {
      id: 'firestore_subcollections',
      label: 'Tiến độ đọc từng cuốn sách',
      status: 'idle',
      scannedCount: 0,
      matchedStudentsCount: 0,
      detailNote: 'Chờ đối chiếu dữ liệu reading_progress...',
    },
    {
      id: 'browser_storage',
      label: 'Bộ nhớ trình duyệt máy này',
      status: 'idle',
      scannedCount: 0,
      matchedStudentsCount: 0,
      detailNote: 'Chờ quét chỉ đọc localStorage & IndexedDB...',
    },
    {
      id: 'backup_file',
      label: 'Tệp sao lưu nhập thêm (JSON / CSV / Excel)',
      status: 'idle',
      scannedCount: 0,
      matchedStudentsCount: 0,
      detailNote: 'Chưa nạp tệp sao lưu (hỗ trợ .json, .csv, .xlsx, .xls)',
    },
  ];

  const notify = () => {
    if (onProgress) onProgress(summaries.map((s) => ({ ...s })));
  };
  notify();

  const evidenceByUid: Record<string, StudentForensicEvidence> = {};
  const matchers: EnrichedReaderMatcher[] = baseList.map((r) => {
    evidenceByUid[r.uid] = createInitialEvidence(r);
    return {
      reader: r,
      aliasUids: Array.from(new Set([r.uid, ...(r.aliasUids || [])].filter(Boolean))),
      aliasNames: [r.name].filter(Boolean),
      emails: [normalizeEmailKey(r.email)].filter(Boolean),
      cccds: [normalizeCccdKey(r.cccdNumber), extractEmbeddedCccdFromId(r.uid)].filter(Boolean),
    };
  });

  let coreScanned = 0;
  const coreMatchedUids = new Set<string>();
  const coreErrors: string[] = [];
  const allOrphanCloudRecords: OrphanCloudRecord[] = [];
  const orphanKeysSeen = new Set<string>();
  let rawUsersSnapshot: Record<string, any>[] = [];

  const pushOrphan = (record: OrphanCloudRecord) => {
    if (!record.id || orphanKeysSeen.has(record.key)) return;
    if (record.totalMinutes <= 0 && record.activeDates.length === 0) return;
    orphanKeysSeen.add(record.key);
    allOrphanCloudRecords.push(record);
  };

  let snapshot: Awaited<ReturnType<typeof sqlApiClient.getAdminSnapshot>> | null = null;
  try {
    snapshot = await sqlApiClient.getAdminSnapshot();
  } catch (err) {
    coreErrors.push(err instanceof Error ? err.message : 'Không thể tải ảnh chụp dữ liệu hệ thống.');
  }

  // 1A. khkt_registrations to enrich identity bridges
  for (const d of snapshot?.khktRegistrations || []) {
    coreScanned++;
    const regId = toSafeStr(d.id);
    const regEmail = normalizeEmailKey(d.email || d.studentEmail);
    const regCccd = normalizeCccdKey(d.cccdNumber || d.cccd);
    const regName = toSafeStr(d.studentName || d.name || d.fullName);
    const regUid = toSafeStr(d.uid || d.studentId || regId);

    const matched = matchRecordToReader(
      { id: regId, uid: regUid, userEmail: regEmail, userName: regName, cccdNumber: regCccd },
      matchers,
      assignmentsMap
    );
    if (matched) {
      if (regEmail) addUnique(matched.emails, regEmail);
      if (regCccd) addUnique(matched.cccds, regCccd);
      if (regName) addUnique(matched.aliasNames, regName);
      if (regUid) addUnique(matched.aliasUids, regUid);
      if (regId) addUnique(matched.aliasUids, regId);
    }
  }

  // 1B. users table (preserve RAM snapshot for 0-read JSON backup + collect unmatched orphans)
  rawUsersSnapshot = Array.isArray(snapshot?.users) ? snapshot!.users : [];
  for (const d of rawUsersSnapshot) {
    if (!d || d.mergedIntoUid) continue;
    coreScanned++;
    const docId = toSafeStr(d.uid || d.id);
    const docName = toSafeStr(d.name || d.displayName || d.studentName || d.fullName || d.username);
    const docEmail = normalizeEmailKey(d.email || d.userEmail);
    const docCccd = normalizeCccdKey(d.cccdNumber || d.cccd) || extractEmbeddedCccdFromId(docId);

    const matched = matchRecordToReader(
      { id: docId, uid: docId, userEmail: docEmail, userName: docName, cccdNumber: docCccd },
      matchers,
      assignmentsMap
    );

    if (!matched) {
      const orphanDaily: Record<string, number> = {};
      const collectMap = (m: unknown) => {
        if (!m || typeof m !== 'object' || Array.isArray(m)) return;
        for (const [k, v] of Object.entries(m as Record<string, unknown>)) {
          const dk = getVietnamDateKey(k, '');
          const mins = sanitizeDailyHistoryMinutes(
            v && typeof v === 'object' ? (v as any).minutes : v
          );
          if (dk && mins > 0) orphanDaily[dk] = Math.max(orphanDaily[dk] || 0, mins);
        }
      };
      collectMap(d.dailyHistory);
      if (d.readingStats && typeof d.readingStats === 'object') {
        collectMap((d.readingStats as any).dailyHistory);
      }
      const dailySum = Object.values(orphanDaily).reduce((a, b) => a + b, 0);
      const totalMins = Math.max(
        dailySum,
        extractSafePositiveTotal(d.totalMinutes),
        extractSafePositiveTotal(d.totalMinutesRead)
      );
      const dates = Object.keys(orphanDaily).sort();
      pushOrphan({
        key: `users:${docId}`,
        id: docId,
        collection: 'users',
        rawName: docName || docEmail || docId,
        rawEmail: docEmail,
        rawCccd: docCccd,
        rawUid: docId,
        totalMinutes: totalMins,
        activeDates: dates,
        dailyHistory: orphanDaily,
        lastReadDate: dates[dates.length - 1] || getVietnamDateKey(d.lastReadDate, ''),
        bookHint: `Hồ sơ tài khoản (${dates.length} ngày đọc)`,
      });
      continue;
    }

    const ev = evidenceByUid[matched.reader.uid];
    addUnique(ev.mergedDocIds, docId);
    if (docEmail) addUnique(matched.emails, docEmail);
    if (docCccd) addUnique(matched.cccds, docCccd);
    if (docId) addUnique(matched.aliasUids, docId);

    const sourceLabel =
      docId === matched.reader.uid
        ? 'Hồ sơ hệ thống chính'
        : `Hồ sơ trùng (${docId.slice(0, 18)})`;

    let touched = extractStatsObjectEvidence(ev, d, sourceLabel);
    if (d.readingStats && typeof d.readingStats === 'object') {
      if (extractStatsObjectEvidence(ev, d.readingStats as any, sourceLabel)) touched = true;
    }
    if (d.readingStatsJson) {
      const parsedStats = safeParseJsonObject<ReadingStats | null>(d.readingStatsJson, null);
      if (extractStatsObjectEvidence(ev, parsedStats as any, sourceLabel)) touched = true;
    }
    if (d.journalEntriesJson) {
      const parsedJournals = safeParseJsonObject<JournalEntry[]>(d.journalEntriesJson, []);
      if (Array.isArray(parsedJournals)) {
        for (const j of parsedJournals) {
          if (!j || isSampleMockEntry(j)) continue;
          const rawEntry = j as unknown as Record<string, unknown>;
          const journalMins =
            Number(j.readingMinutes || rawEntry.minutesSpent || rawEntry.minutes) || 0;
          if (
            journalMins > 0 &&
            recordDayEvidence(
              ev,
              j.readingDate || j.createdAt || rawEntry.date,
              journalMins,
              'Nhật ký nhúng trong hồ sơ'
            )
          ) {
            touched = true;
          }
        }
      }
    }
    if (touched) coreMatchedUids.add(matched.reader.uid);
  }

  // 1C. reading_sessions
  const seenSessionIdGlobal = new Set<string>();
  for (const d of snapshot?.readingSessions || []) {
    coreScanned++;
    const sid = toSafeStr(d.id).replace(/^global-/, '');
    if (
      !sid ||
      seenSessionIdGlobal.has(sid) ||
      sid.startsWith('auto-') ||
      sid.startsWith('prog-') ||
      sid.startsWith('shelf-')
    ) {
      continue;
    }
    const cleanMins = sanitizeSessionMinutes(
      Number(d.minutes) || Number(d.readingMinutes) || Number(d.duration) || 0
    );
    if (cleanMins <= 0 || cleanMins >= 300) continue;
    const cleanDate = getVietnamDateKey(d.dateIso || d.readingDate || d.createdAt || d.date, '');
    if (!cleanDate) continue;

    const matched = matchRecordToReader(
      {
        id: sid,
        uid: d.uid || d.userId,
        userEmail: d.userEmail || d.email,
        userName: d.userName || d.name,
        cccdNumber: d.cccdNumber || d.cccd,
      },
      matchers,
      assignmentsMap
    );

    if (!matched) {
      pushOrphan({
        key: `reading_sessions:${sid}`,
        id: sid,
        collection: 'reading_sessions',
        rawName: toSafeStr(d.userName || d.name || d.userEmail || d.uid || 'Phiên ẩn danh'),
        rawEmail: normalizeEmailKey(d.userEmail || d.email),
        rawCccd: normalizeCccdKey(d.cccdNumber || d.cccd),
        rawUid: toSafeStr(d.uid || d.userId),
        totalMinutes: cleanMins,
        activeDates: [cleanDate],
        dailyHistory: { [cleanDate]: cleanMins },
        lastReadDate: cleanDate,
        bookHint: toSafeStr(d.bookTitle) || 'Phiên đọc trực tuyến',
      });
      continue;
    }

    seenSessionIdGlobal.add(sid);
    const ev = evidenceByUid[matched.reader.uid];
    if (recordDayEvidence(ev, cleanDate, cleanMins, 'Phiên đọc trực tuyến', { additiveSession: true })) {
      coreMatchedUids.add(matched.reader.uid);
    }
  }

  // 1D. paper_reading_sessions
  for (const d of snapshot?.paperReadingSessions || []) {
    coreScanned++;
    const psId = toSafeStr(d.id);
    const mins = sanitizeSessionMinutes(d.durationMinutes || d.minutes || 15);
    const cleanDate = getVietnamDateKey(d.readingDate || d.completedAt || d.createdAt, '');
    const matched = matchRecordToReader(
      {
        id: psId,
        uid: d.uid || d.userId,
        userEmail: d.studentEmail || d.email || d.userEmail,
        userName: d.studentName || d.userName || d.name,
        cccdNumber: d.cccdNumber || d.cccd,
      },
      matchers,
      assignmentsMap
    );
    if (!matched) {
      if (cleanDate && mins > 0) {
        pushOrphan({
          key: `paper_reading_sessions:${psId}`,
          id: psId,
          collection: 'paper_reading_sessions',
          rawName: toSafeStr(d.studentName || d.studentEmail || d.uid || 'Sách giấy ẩn danh'),
          rawEmail: normalizeEmailKey(d.studentEmail || d.email),
          rawCccd: normalizeCccdKey(d.cccdNumber || d.cccd),
          rawUid: toSafeStr(d.uid),
          totalMinutes: mins,
          activeDates: [cleanDate],
          dailyHistory: { [cleanDate]: mins },
          lastReadDate: cleanDate,
          bookHint: toSafeStr(d.bookTitle) || 'Sách giấy',
        });
      }
      continue;
    }
    const ev = evidenceByUid[matched.reader.uid];
    if (recordDayEvidence(ev, cleanDate, mins, 'Phiên sách giấy', { additiveSession: true })) {
      coreMatchedUids.add(matched.reader.uid);
    }
  }

  // 1E. reading_journals
  for (const d of snapshot?.readingJournals || []) {
    coreScanned++;
    const jId = toSafeStr(d.id);
    const cleanDate = getVietnamDateKey(d.dateKey || d.createdAtIso || d.dateIso || d.createdAt, '');
    const mins = Number(d.readingMinutes || d.minutes) || 15;
    const matched = matchRecordToReader(
      {
        id: jId,
        uid: d.studentId || d.uid || d.userId,
        userEmail: d.studentEmail || d.email || d.userEmail,
        userName: d.studentName || d.name || d.userName,
        cccdNumber: d.cccdNumber || d.cccd,
      },
      matchers,
      assignmentsMap
    );
    if (!matched) {
      if (cleanDate) {
        pushOrphan({
          key: `reading_journals:${jId}`,
          id: jId,
          collection: 'reading_journals',
          rawName: toSafeStr(d.userName || d.userEmail || d.userId || 'Nhật ký ẩn danh'),
          rawEmail: normalizeEmailKey(d.userEmail || d.email),
          rawCccd: normalizeCccdKey(d.cccdNumber || d.cccd),
          rawUid: toSafeStr(d.userId || d.uid),
          totalMinutes: mins,
          activeDates: [cleanDate],
          dailyHistory: { [cleanDate]: mins },
          lastReadDate: cleanDate,
          bookHint: toSafeStr(d.bookTitle || d.title) || 'Nhật ký đọc sách',
        });
      }
      continue;
    }
    const ev = evidenceByUid[matched.reader.uid];
    if (recordDayEvidence(ev, cleanDate, mins, 'Nhật ký đọc sách')) {
      coreMatchedUids.add(matched.reader.uid);
    }
  }

  summaries[0] = {
    ...summaries[0],
    status: coreErrors.length > 0 && coreScanned === 0 ? 'error' : 'done',
    scannedCount: coreScanned,
    matchedStudentsCount: coreMatchedUids.size,
    detailNote:
      coreErrors.length > 0
        ? `Quét ${coreScanned} bản ghi (cảnh báo: ${coreErrors[0]})`
        : `Đã quét ${coreScanned} bản ghi (phát hiện ${allOrphanCloudRecords.length} bản ghi mồ côi)`,
    errorMessage: coreErrors.length > 0 ? coreErrors.join(' | ') : undefined,
  };

  // LAYER 2: reading_progress from snapshot
  summaries[1] = { ...summaries[1], status: 'scanning' };
  notify();

  let subScanned = 0;
  const subMatchedUids = new Set<string>();
  for (const d of snapshot?.readingProgress || []) {
    subScanned++;
    const rpId = toSafeStr(d.id);
    const rpUid = toSafeStr(d.uid);
    const curPage = Math.max(0, Math.round(Number(d.currentPage) || 0));
    const explicitMins = sanitizeSessionMinutes(d.minutesRead || d.minutes || 0);
    const cleanDate = getVietnamDateKey(d.lastReadAt || d.updatedAt, '');
    const estMins =
      explicitMins > 0 ? explicitMins : Math.min(45, Math.max(5, Math.round(curPage * 1.1) || 5));

    const matched = matchRecordToReader(
      { uid: rpUid, cccdNumber: extractEmbeddedCccdFromId(rpUid) },
      matchers,
      assignmentsMap
    );

    if (!matched) {
      if (cleanDate && (curPage > 0 || explicitMins > 0)) {
        pushOrphan({
          key: `reading_progress:${rpId}`,
          id: rpId,
          collection: 'reading_progress',
          rawName: rpUid || 'Tiến độ ẩn danh',
          rawEmail: '',
          rawCccd: extractEmbeddedCccdFromId(rpUid),
          rawUid: rpUid,
          totalMinutes: estMins,
          activeDates: [cleanDate],
          dailyHistory: { [cleanDate]: estMins },
          lastReadDate: cleanDate,
          bookHint: toSafeStr(d.bookTitle || d.bookId) || 'Tiến độ sách',
        });
      }
      continue;
    }

    const ev = evidenceByUid[matched.reader.uid];
    if (cleanDate && (curPage > 0 || explicitMins > 0)) {
      if (recordDayEvidence(ev, cleanDate, estMins, 'Tiến độ sách (reading_progress)', { capPerEntry: 60 })) {
        subMatchedUids.add(matched.reader.uid);
      }
    }
    if (curPage > ev.maxTotalPages) {
      ev.maxTotalPages = curPage;
    }
  }

  summaries[1] = {
    ...summaries[1],
    status: 'done',
    scannedCount: subScanned,
    matchedStudentsCount: subMatchedUids.size,
    detailNote:
      subScanned > 0
        ? `Tìm thấy ${subScanned} bản ghi tiến độ đọc sách thuộc ${subMatchedUids.size} học sinh`
        : 'Đã rà soát tiến độ sách, không có bản ghi bổ sung',
  };

  // LAYER 3: Browser localStorage & IndexedDB (Read-Only)
  summaries[2] = {
    ...summaries[2],
    status: 'scanning',
    detailNote: 'Đang kiểm tra localStorage và bộ nhớ IndexedDB trên trình duyệt...',
  };
  notify();

  const browserRes = await scanBrowserStorageReadOnly(matchers, evidenceByUid, assignmentsMap);
  summaries[2] = {
    ...summaries[2],
    status: browserRes.error ? 'error' : 'done',
    scannedCount: browserRes.scannedCount,
    matchedStudentsCount: browserRes.matchedUids.size,
    detailNote: browserRes.note,
    errorMessage: browserRes.error,
  };
  notify();

  return buildForensicReportFromEvidence({
    readers: baseList,
    rawEvidenceByUid: evidenceByUid,
    sourceSummaries: summaries,
    allBackupRows: [],
    manualBackupAssignments: {},
    allOrphanCloudRecords,
    manualOrphanAssignments: {},
    outageDateRange: null,
    manualStudentEdits: {},
    rawUsersSnapshot,
  });
}

function normalizeHeaderCell(header: unknown): string {
  return normalizeNameNoAccent(toSafeStr(header))
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseNumberLoose(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.max(0, Math.round(raw));
  const str = toSafeStr(raw).replace(/[^\d.,-]/g, '');
  if (!str) return 0;
  // Handle Vietnamese thousands separators like "1.250" or "1,250"
  const normalized = /^\d{1,3}([.,]\d{3})+$/.test(str) ? str.replace(/[.,]/g, '') : str.replace(',', '.');
  const num = Number(normalized);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
}

function parseTabularRowsToBackupRecords(
  rows: Array<Record<string, unknown>>,
  fileName: string
): BackupImportRecord[] {
  const results: BackupImportRecord[] = [];

  rows.forEach((rawRow, idx) => {
    if (!rawRow || typeof rawRow !== 'object') return;
    const entries = Object.entries(rawRow);
    if (entries.length === 0) return;

    let rawName = '';
    let rawEmail = '';
    let rawCccd = '';
    let rawUid = '';
    let rawClassName = '';
    let totalMinutes = 0;
    let totalPages = 0;
    let streak = 0;
    let lastReadDate = '';
    const dailyHistory: Record<string, number> = {};

    for (const [colName, cellVal] of entries) {
      const h = normalizeHeaderCell(colName);
      const strVal = toSafeStr(cellVal);
      if (!strVal) continue;

      // Direct date column header (e.g. "2026-11-20" or "20/11/2026")
      const headerDateKey = getVietnamDateKey(colName, '');
      if (headerDateKey && headerDateKey >= '2024-01-01') {
        const dayMins = parseNumberLoose(cellVal);
        if (dayMins > 0 && dayMins <= 240) {
          dailyHistory[headerDateKey] = Math.max(dailyHistory[headerDateKey] || 0, dayMins);
        }
        continue;
      }

      if (
        !rawName &&
        (h.includes('ho va ten') ||
          h.includes('ho ten') ||
          h.includes('ten hoc sinh') ||
          h.includes('ten doc gia') ||
          h === 'name' ||
          h === 'ten')
      ) {
        rawName = strVal;
      } else if (
        !rawEmail &&
        (h.includes('email') || h.includes('dinh danh') || h.includes('tai khoan'))
      ) {
        if (strVal.includes('@')) {
          rawEmail = normalizeEmailKey(strVal);
        } else if (!rawUid) {
          rawUid = strVal;
        }
      } else if (!rawCccd && (h.includes('cccd') || h.includes('ma hs') || h.includes('ma hoc sinh'))) {
        rawCccd = normalizeCccdKey(strVal);
      } else if (!rawUid && (h === 'uid' || h === 'id' || h === 'userid')) {
        rawUid = strVal;
      } else if (!rawClassName && (h.includes('lop') || h === 'class' || h === 'classname')) {
        rawClassName = strVal;
      } else if (
        (h.includes('tong phut') ||
          h === 'totalminutes' ||
          h === 'minutes' ||
          h.includes('thoi gian doc') ||
          h.includes('so phut')) &&
        !h.includes('7 ngay') &&
        !h.includes('hom nay')
      ) {
        totalMinutes = Math.max(totalMinutes, extractSafePositiveTotal(parseNumberLoose(cellVal)));
      } else if (
        h.includes('tong trang') ||
        h === 'totalpages' ||
        h === 'pages' ||
        h.includes('so trang')
      ) {
        totalPages = Math.max(totalPages, parseNumberLoose(cellVal));
      } else if (
        h.includes('chuoi') ||
        h.includes('streak') ||
        h.includes('lien tiep')
      ) {
        streak = Math.max(streak, parseNumberLoose(cellVal));
      } else if (
        h.includes('hoat dong gan nhat') ||
        h.includes('lastreaddate') ||
        h.includes('ngay gan nhat')
      ) {
        const dt = getVietnamDateKey(strVal, '');
        if (dt) lastReadDate = dt;
      } else if (h.includes('dailyhistory') || h.includes('lich su ngay')) {
        const parsed = safeParseJsonObject<Record<string, unknown> | null>(strVal, null);
        if (parsed && typeof parsed === 'object') {
          for (const [dk, dv] of Object.entries(parsed)) {
            const cleanD = getVietnamDateKey(dk, '');
            const cleanM = sanitizeDailyHistoryMinutes(dv);
            if (cleanD && cleanM > 0) {
              dailyHistory[cleanD] = Math.max(dailyHistory[cleanD] || 0, cleanM);
            }
          }
        }
      }
    }

    const hasIdentity = Boolean(rawName || rawEmail || rawCccd || rawUid);
    const hasMetrics =
      totalMinutes > 0 || totalPages > 0 || streak > 0 || Object.keys(dailyHistory).length > 0;
    if (!hasIdentity || !hasMetrics) return;

    results.push({
      id: `backup-${fileName}-${idx}-${Date.now()}`,
      fileName,
      rawName: rawName || rawEmail || rawCccd || rawUid,
      rawEmail,
      rawCccd,
      rawUid,
      rawClassName,
      totalMinutes,
      totalPages,
      streak,
      dailyHistory,
      lastReadDate,
    });
  });

  return results;
}

/**
 * Parse uploaded backup files (.json, .csv, .xlsx, .xls) into normalized BackupImportRecord items.
 */
export async function parseBackupFilesForForensicRecovery(
  files: File[]
): Promise<{ records: BackupImportRecord[]; warnings: string[] }> {
  const allRecords: BackupImportRecord[] = [];
  const warnings: string[] = [];

  for (const file of files) {
    const lowerName = file.name.toLowerCase();
    try {
      if (lowerName.endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const extractedRows: BackupImportRecord[] = [];

        const tryExtractFromJsonItem = (item: any, idxKey: string) => {
          if (!item || typeof item !== 'object') return;
          const statsNested =
            typeof item.readingStatsJson === 'string'
              ? safeParseJsonObject<Record<string, any> | null>(item.readingStatsJson, null)
              : item.readingStats && typeof item.readingStats === 'object'
              ? item.readingStats
              : null;

          const mergedDaily: Record<string, number> = {};
          const ingestDaily = (obj: any) => {
            if (!obj || typeof obj !== 'object') return;
            for (const [k, v] of Object.entries(obj)) {
              const dk = getVietnamDateKey(k, '');
              const val = typeof v === 'object' && v !== null ? (v as any).minutes : v;
              const dm = sanitizeDailyHistoryMinutes(val);
              if (dk && dm > 0) mergedDaily[dk] = Math.max(mergedDaily[dk] || 0, dm);
            }
          };
          ingestDaily(item.dailyHistory);
          ingestDaily(item.readingHistoryByDate);
          if (statsNested) {
            ingestDaily(statsNested.dailyHistory);
            ingestDaily(statsNested.readingHistoryByDate);
          }

          const totalMinutes = Math.max(
            extractSafePositiveTotal(item.totalMinutes),
            extractSafePositiveTotal(item.totalMinutesRead),
            extractSafePositiveTotal(item.minutesRead),
            extractSafePositiveTotal(statsNested?.totalMinutes),
            extractSafePositiveTotal(statsNested?.totalMinutesRead)
          );
          const totalPages = Math.max(
            extractSafePositiveTotal(item.totalPages),
            extractSafePositiveTotal(item.totalPagesRead),
            extractSafePositiveTotal(statsNested?.totalPagesRead)
          );
          const streak = Math.max(
            0,
            Math.round(Number(item.currentStreak) || 0),
            Math.round(Number(item.streak) || 0),
            Math.round(Number(statsNested?.currentStreak) || 0),
            Math.round(Number(statsNested?.streak) || 0)
          );

          const rawName = toSafeStr(
            item.name || item.studentName || item.displayName || item.userName || item.fullName
          );
          const rawEmail = normalizeEmailKey(item.email || item.userEmail || item.studentEmail);
          const rawCccd = normalizeCccdKey(item.cccdNumber || item.cccd);
          const rawUid = toSafeStr(item.uid || item.id || item.userId);
          const lastReadDate = getVietnamDateKey(
            item.lastReadDate || statsNested?.lastReadDate,
            ''
          );

          // Single session entry
          const singleMins = sanitizeSessionMinutes(item.minutes || item.durationMinutes);
          const singleDate = getVietnamDateKey(
            item.dateIso || item.readingDate || item.createdAt,
            ''
          );
          if (singleMins > 0 && singleDate) {
            mergedDaily[singleDate] = Math.max(mergedDaily[singleDate] || 0, singleMins);
          }

          if (
            (rawName || rawEmail || rawCccd || rawUid) &&
            (totalMinutes > 0 || totalPages > 0 || streak > 0 || Object.keys(mergedDaily).length > 0)
          ) {
            extractedRows.push({
              id: `json-${file.name}-${idxKey}-${Date.now()}`,
              fileName: file.name,
              rawName: rawName || rawEmail || rawCccd || rawUid,
              rawEmail,
              rawCccd,
              rawUid,
              rawClassName: toSafeStr(item.className || item.class),
              totalMinutes,
              totalPages,
              streak,
              dailyHistory: mergedDaily,
              lastReadDate,
            });
          }
        };

        if (Array.isArray(parsed)) {
          parsed.forEach((item, i) => tryExtractFromJsonItem(item, String(i)));
        } else if (parsed && typeof parsed === 'object') {
          // Format exported by exportFullLocalStorageBackupJson(): { data: { [storageKey]: jsonString } }
          const dataBag = parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
          if (Array.isArray(parsed.readerProfiles)) {
            parsed.readerProfiles.forEach((item: any, i: number) =>
              tryExtractFromJsonItem(item, `profile-${i}`)
            );
          }
          if (Array.isArray(parsed.sessions)) {
            parsed.sessions.forEach((item: any, i: number) =>
              tryExtractFromJsonItem(item, `session-${i}`)
            );
          }
          for (const [k, rawVal] of Object.entries(dataBag)) {
            const inner =
              typeof rawVal === 'string' ? safeParseJsonObject<unknown>(rawVal, null) : rawVal;
            if (Array.isArray(inner)) {
              inner.forEach((item, i) => tryExtractFromJsonItem(item, `${k}-${i}`));
            } else if (inner && typeof inner === 'object') {
              const maybeHintUid = k
                .replace(/^readplus_reading_stats_/, '')
                .replace(/^readplus_admin_managed_student_/, '');
              tryExtractFromJsonItem(
                { ...(inner as Record<string, any>), uid: (inner as any).uid || maybeHintUid },
                k
              );
            }
          }
        }

        if (extractedRows.length === 0) {
          warnings.push(`Tệp "${file.name}" không chứa bản ghi số liệu đọc sách hợp lệ nào.`);
        } else {
          allRecords.push(...extractedRows);
        }
      } else if (
        lowerName.endsWith('.csv') ||
        lowerName.endsWith('.xlsx') ||
        lowerName.endsWith('.xls')
      ) {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: 'array', codepage: 65001 });
        let fileCount = 0;

        for (const sheetName of workbook.SheetNames) {
          const sheet = workbook.Sheets[sheetName];
          if (!sheet) continue;
          const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
            defval: '',
            raw: false,
          });
          const parsedRows = parseTabularRowsToBackupRecords(jsonRows, file.name);
          fileCount += parsedRows.length;
          allRecords.push(...parsedRows);
        }

        if (fileCount === 0) {
          warnings.push(
            `Không nhận diện được cột số liệu trong "${file.name}" (cần ít nhất cột Họ tên/Email/CCCD và Tổng phút/Chuỗi/Ngày đọc).`
          );
        }
      } else {
        warnings.push(`Định dạng tệp "${file.name}" chưa được hỗ trợ (chỉ nhận .json, .csv, .xlsx, .xls).`);
      }
    } catch (err) {
      warnings.push(
        `Không thể đọc tệp "${file.name}": ${err instanceof Error ? err.message : 'Lỗi định dạng'}`
      );
    }
  }

  return { records: allRecords, warnings };
}

/**
 * Commit ONLY the selected student candidates that actually changed (+ their assigned orphan records)
 * in a SINGLE atomic Cloud SQL transaction.
 */
export async function commitSelectedForensicRecovery(
  selectedCandidates: ForensicStudentCandidate[],
  onProgress?: (done: number, total: number, currentName: string) => void
): Promise<ForensicCommitResult> {
  const changedCandidates = selectedCandidates.filter(
    (c) => c.hasRecoverableChanges || c.assignedOrphans.length > 0
  );
  const total = changedCandidates.length;
  if (total === 0) {
    return {
      attemptedCount: 0,
      succeededCount: 0,
      reassignedOrphansCount: 0,
      failedItems: [],
      totalMinutesRestored: 0,
      totalDaysRestored: 0,
    };
  }

  const todayIso = getVietnamDateKey();
  if (onProgress) onProgress(0, total, 'Đang đóng gói giao dịch nguyên tử...');

  const userUpdates: SqlForensicCommitPayload['userUpdates'] = [];
  const orphanReassignments: SqlForensicCommitPayload['orphanReassignments'] = [];

  let totalMinutesRestored = 0;
  let totalDaysRestored = 0;

  for (const c of changedCandidates) {
    const activeDates = Object.keys(c.after.dailyHistory).sort();
    const latestReadDate =
      c.after.lastReadDate || activeDates[activeDates.length - 1] || todayIso;

    const mergedOrphanUserUids: string[] = [];
    for (const orphan of c.assignedOrphans) {
      if (orphan.collection === 'users') {
        mergedOrphanUserUids.push(orphan.id);
      } else {
        orphanReassignments.push({
          collection: orphan.collection,
          id: orphan.id,
          targetUid: c.uid,
          targetName: c.name,
          targetEmail: normalizeEmailKey(c.email),
          targetCccd: normalizeCccdKey(c.cccdNumber),
        });
      }
    }

    const nextAdminOverride = {
      ...(c.adminOverride || {}),
      totalMinutes: c.after.totalMinutes,
      totalPages: c.after.totalPages,
      streak: c.after.currentStreak,
      baseDate: c.manualStreakBase?.baseDate || latestReadDate,
      manualTotalMinutes: c.after.totalMinutes,
      manualCurrentStreak: c.after.currentStreak,
      manualLongestStreak: Math.max(c.after.longestStreak, c.after.currentStreak),
      note:
        c.manualEditNote ||
        c.manualStreakBase?.reason ||
        'Khôi phục & đối soát bởi Quản trị viên',
      updatedAt: Date.now(),
    };

    userUpdates.push({
      uid: c.uid,
      name: c.name,
      email: normalizeEmailKey(c.email),
      cccdNumber: normalizeCccdKey(c.cccdNumber),
      className: c.className,
      totalMinutes: c.after.totalMinutes,
      totalPages: c.after.totalPages,
      readingStreak: c.after.currentStreak,
      longestStreak: Math.max(c.after.longestStreak, c.after.currentStreak),
      lastReadDate: latestReadDate,
      dailyHistory: c.after.dailyHistory,
      manualStreakBase: c.manualStreakBase
        ? {
            streak: c.manualStreakBase.streak,
            baseDate: c.manualStreakBase.baseDate,
            reason: c.manualStreakBase.reason,
            updatedAt: c.manualStreakBase.updatedAt || Date.now(),
          }
        : null,
      bridgedOutageDates: c.bridgedOutageDates || [],
      adminOverride: nextAdminOverride,
      mergedOrphanUserUids,
    });

    totalMinutesRestored += Math.max(0, c.deltaMinutes);
    totalDaysRestored += c.restoredDaysCount;
  }

  try {
    const res = await sqlApiClient.commitForensicRecovery({
      userUpdates,
      orphanReassignments,
    });
    if (onProgress) onProgress(total, total, 'Hoàn tất');
    return {
      attemptedCount: total,
      succeededCount: res.updatedUsers || total,
      reassignedOrphansCount: res.reassignedOrphans || orphanReassignments.length,
      failedItems: [],
      totalMinutesRestored,
      totalDaysRestored,
    };
  } catch (err) {
    return {
      attemptedCount: total,
      succeededCount: 0,
      reassignedOrphansCount: 0,
      failedItems: [
        {
          uid: 'transaction',
          name: 'Giao dịch ghi khôi phục',
          error: err instanceof Error ? err.message : 'Lỗi ghi dữ liệu lên máy chủ',
        },
      ],
      totalMinutesRestored: 0,
      totalDaysRestored: 0,
    };
  }
}

/**
 * Download RAM snapshot of `users` as a timestamped JSON backup (ZERO extra DB reads!).
 */
export function exportUsersSnapshotBackupJson(
  rawUsersSnapshot: Record<string, any>[],
  readers: ReaderAnalyticsProfile[]
): void {
  const now = new Date();
  const vnDate = getVietnamDateKey(now);
  const hhmm = now.toTimeString().slice(0, 5).replace(':', '');
  const payload = {
    exportedAt: now.toISOString(),
    vietnamDate: vnDate,
    usersCount: rawUsersSnapshot.length > 0 ? rawUsersSnapshot.length : readers.length,
    users:
      rawUsersSnapshot.length > 0
        ? rawUsersSnapshot
        : readers.map((r) => ({
            uid: r.uid,
            name: r.name,
            email: r.email || '',
            cccdNumber: r.cccdNumber || '',
            className: r.className || '',
            totalMinutes: r.totalMinutes,
            totalPages: r.totalPages,
            readingStreak: r.currentStreak,
            dailyHistory: r.dailyHistory || {},
            manualStreakBase: r.manualStreakBase || null,
            bridgedOutageDates: r.bridgedOutageDates || [],
          })),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `READPLUS_Backup_Users_${vnDate}_${hhmm}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * One-click migration helper: pulls legacy collections from Cloud Firestore (once daily quota resets)
 * and imports everything directly into Cloud SQL PostgreSQL.
 */
export async function migrateLegacyFirestoreToSql(
  onStatus?: (msg: string) => void
): Promise<{
  ok: boolean;
  importedCounts: Record<string, number>;
  quotaExhausted?: boolean;
  errorMessage?: string;
}> {
  const db = getLegacyFirestore();
  if (!db) {
    return {
      ok: false,
      importedCounts: {},
      errorMessage: 'Chưa khởi tạo kết nối nguồn cũ.',
    };
  }

  try {
    const readCol = async (name: string) => {
      if (onStatus) onStatus(`Đang đọc bảng cũ ${name}...`);
      const snap = await getDocs(collection(db, name));
      return snap.docs.map((d) => ({ ...d.data(), id: (d.data() as any)?.id || d.id }));
    };

    const readColSafe = async (name: string) => {
      try {
        return await readCol(name);
      } catch (err) {
        if (isFirestoreQuotaExhaustedError(err)) throw err;
        return [];
      }
    };

    const usersDocs = await readCol('users');
    const sessionsDocs = await readCol('reading_sessions');
    const paperDocs = await readCol('paper_reading_sessions');
    const journalDocs = await readCol('reading_journals');
    const regDocs = await readCol('khkt_registrations');
    const bookDocs = await readCol('published_books');
    const draftDocs = await readColSafe('admin_book_drafts');

    // Pull users/{uid}/reading_progress subcollections in batches of 6
    const readingProgressDocs: Record<string, unknown>[] = [];
    const uidsToScan = Array.from(
      new Set(
        usersDocs
          .map((u) => String((u as any)?.uid || (u as any)?.id || '').trim())
          .filter((uid) => uid.length > 0 && uid.length <= 128 && !uid.includes('/'))
      )
    );

    if (uidsToScan.length > 0) {
      if (onStatus) {
        onStatus(`Đang đọc tiến độ đọc chi tiết (reading_progress) của ${uidsToScan.length} hồ sơ...`);
      }
      const BATCH_SIZE = 6;
      for (let i = 0; i < uidsToScan.length; i += BATCH_SIZE) {
        const batch = uidsToScan.slice(i, i + BATCH_SIZE);
        const results = await Promise.all(
          batch.map(async (uid) => {
            try {
              const subSnap = await getDocs(collection(db, 'users', uid, 'reading_progress'));
              return subSnap.docs.map((d) => ({
                ...d.data(),
                uid,
                userId: uid,
                bookId: (d.data() as any)?.bookId || d.id,
                id: `${uid}__${(d.data() as any)?.bookId || d.id}`,
              }));
            } catch (subErr) {
              if (isFirestoreQuotaExhaustedError(subErr)) throw subErr;
              return [];
            }
          })
        );
        for (const list of results) {
          readingProgressDocs.push(...list);
        }
      }
    }

    // Pull published_books/{bookId}/chapters and admin_book_drafts/{bookId}/chapters
    const bookChaptersDocs: Record<string, unknown>[] = [];
    for (const book of bookDocs) {
      const bookId = String((book as any)?.id || '').trim();
      if (!bookId || bookId.includes('/')) continue;
      try {
        const chSnap = await getDocs(collection(db, 'published_books', bookId, 'chapters'));
        for (const ch of chSnap.docs) {
          bookChaptersDocs.push({
            ...ch.data(),
            scope: 'published',
            bookId,
            chapterId: (ch.data() as any)?.id || ch.id,
          });
        }
      } catch (chErr) {
        if (isFirestoreQuotaExhaustedError(chErr)) throw chErr;
      }
    }

    for (const draft of draftDocs) {
      const bookId = String((draft as any)?.id || '').trim();
      if (!bookId || bookId.includes('/')) continue;
      try {
        const chSnap = await getDocs(collection(db, 'admin_book_drafts', bookId, 'chapters'));
        for (const ch of chSnap.docs) {
          bookChaptersDocs.push({
            ...ch.data(),
            scope: 'draft',
            bookId,
            chapterId: (ch.data() as any)?.id || ch.id,
          });
        }
      } catch (chErr) {
        if (isFirestoreQuotaExhaustedError(chErr)) throw chErr;
      }
    }

    if (onStatus) onStatus('Đang ghi toàn bộ dữ liệu vào hệ thống lưu trữ mới...');
    const res = await sqlApiClient.importBackup({
      users: usersDocs,
      readingSessions: sessionsDocs,
      paperReadingSessions: paperDocs,
      readingJournals: journalDocs,
      khktRegistrations: regDocs,
      publishedBooks: bookDocs,
      readingProgress: readingProgressDocs,
      adminBookDrafts: draftDocs,
      bookChapters: bookChaptersDocs,
    });

    return {
      ok: true,
      importedCounts: res.imported || {},
    };
  } catch (err) {
    if (isFirestoreQuotaExhaustedError(err)) {
      return {
        ok: false,
        importedCounts: {},
        quotaExhausted: true,
        errorMessage:
          'Nguồn Firestore cũ vẫn đang hết hạn mức đọc miễn phí hôm nay. Hạn mức của Google sẽ tự đặt lại vào khoảng 14:00–15:00 (giờ VN) — khi đó bạn chỉ cần bấm nút này 1 lần để chuyển toàn bộ dữ liệu cũ sang hệ thống mới.',
      };
    }
    return {
      ok: false,
      importedCounts: {},
      errorMessage: err instanceof Error ? err.message : 'Không thể kéo dữ liệu từ nguồn cũ.',
    };
  }
}

/**
 * Import a previously downloaded READ+ JSON backup directly into Cloud SQL PostgreSQL.
 */
export async function importJsonBackupDirectlyToSql(file: File): Promise<{
  ok: boolean;
  importedCounts: Record<string, number>;
  errorMessage?: string;
}> {
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const bundle = Array.isArray(parsed) ? { users: parsed } : parsed;
    const res = await sqlApiClient.importBackup(bundle);
    return {
      ok: true,
      importedCounts: res.imported || {},
    };
  } catch (err) {
    return {
      ok: false,
      importedCounts: {},
      errorMessage: err instanceof Error ? err.message : 'Tệp JSON không hợp lệ.',
    };
  }
}

/**
 * Export the Before <-> After comparison report as a UTF-8 BOM CSV file.
 */
export function exportForensicDiffCsv(candidates: ForensicStudentCandidate[]): void {
  const headers = [
    'STT',
    'Họ và Tên',
    'Email',
    'CCCD',
    'Lớp',
    'Phút hiện tại',
    'Phút sau khôi phục',
    'Phút tăng thêm',
    'Trang hiện tại',
    'Trang sau khôi phục',
    'Chuỗi hiện tại',
    'Chuỗi sau khôi phục',
    'Số ngày bổ sung',
    'Nguồn dữ liệu tìm thấy',
  ];

  const rows = candidates.map((c, idx) => [
    idx + 1,
    `"${(c.name || '').replace(/"/g, '""')}"`,
    `"${(c.email || c.uid || '').replace(/"/g, '""')}"`,
    `"${(c.cccdNumber || '').replace(/"/g, '""')}"`,
    `"${(c.className || '').replace(/"/g, '""')}"`,
    c.before.totalMinutes,
    c.after.totalMinutes,
    c.deltaMinutes,
    c.before.totalPages,
    c.after.totalPages,
    c.before.currentStreak,
    c.after.currentStreak,
    c.restoredDaysCount,
    `"${c.provenanceSources.join(' · ').replace(/"/g, '""')}"`,
  ]);

  const csvContent =
    '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `READPLUS_Doi_Chieu_Khoi_Phuc_${getVietnamDateKey()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
