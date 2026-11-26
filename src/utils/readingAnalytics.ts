import {
  AdminProfileOverrideMetadata,
  Book,
  JournalEntry,
  ManualStreakBase,
  PaperReadingSession,
  ReadingChallenge,
  ReadingStats,
  StudentExperimentRegistration,
} from '../types';
import { sqlApiClient, SqlAdminSnapshot } from '../services/sqlApiClient';
import {
  safeGetItem,
  safeSetItem,
  safeParseJson,
} from './safeStorage';

export const FIRESTORE_SYNC_STATUS_EVENT = 'readplus-firestore-sync-status';

export interface FirestoreSyncStatusDetail {
  status: 'idle' | 'syncing' | 'success' | 'error';
  message: string;
  timestamp: string;
  docId?: string;
  deltaMinutes?: number;
}

export function emitFirestoreSyncStatus(detail: FirestoreSyncStatusDetail): void {
  if (typeof window === 'undefined') return;
  try {
    (window as any).__READPLUS_LAST_FIRESTORE_SYNC__ = detail;
    window.dispatchEvent(
      new CustomEvent<FirestoreSyncStatusDetail>(FIRESTORE_SYNC_STATUS_EVENT, {
        detail,
      })
    );
  } catch {
    // Ignore event dispatch errors
  }
}

export function getLastFirestoreSyncStatus(): FirestoreSyncStatusDetail | null {
  if (typeof window === 'undefined') return null;
  return (window as any).__READPLUS_LAST_FIRESTORE_SYNC__ || null;
}

export interface DailyReadingDataPoint {
  dateIso: string; // YYYY-MM-DD
  label: string; // e.g., "T2 (10/11)" or "10/11"
  shortDate: string; // DD/MM
  fullDateLabel: string; // DD/MM/YYYY
  minutes: number;
  pages: number;
  booksCount: number;
  sessions: number;
  sessionsCount: number;
  bookTitles: string[];
}

export type DailyReadingPoint = DailyReadingDataPoint;

export interface WeeklyReadingDataPoint {
  weekKey: string; // e.g., "Tuần 1"
  label: string; // e.g., "Tuần này" or "Tuần 1"
  dateRangeLabel: string; // e.g., "04/11 - 10/11"
  startDateIso: string;
  endDateIso: string;
  minutes: number;
  pages: number;
  booksCount: number;
  sessions: number;
  sessionsCount: number;
  bookTitles: string[];
}

export type WeeklyReadingPoint = WeeklyReadingDataPoint;

export interface BookReadRecord {
  id: string;
  title: string;
  author: string;
  format: 'Ebook' | 'Sách giấy' | 'Thư viện trường' | 'paper' | 'ebook';
  pagesRead: number;
  totalPages: number;
  minutesSpent: number;
  totalMinutes: number;
  lastReadDateIso: string;
  lastReadLabel: string;
  lastReadDate: string;
  verificationScore?: number;
  quizScore?: string;
  libraryCode?: string;
}

export interface LoanBookRecord {
  bookId: string;
  title: string;
  author: string;
  borrowerName: string;
  borrowedAt: string;
  dueDate?: string;
  status: 'Đang mượn' | 'Đã trả / Hoàn thành';
  libraryCode?: string;
  pagesRead?: number;
  verificationScore?: number;
}

export interface QuizVerificationItem {
  id: string;
  bookTitle: string;
  dateLabel: string;
  score: number;
  maxScore: number;
  passed: boolean;
  summaryAnswer?: string;
  detailAnswer?: string;
  reflectionAnswer?: string;
  feedback?: string;
  evidenceImageUrl?: string;
}

export interface NormalizedReadingSession {
  id: string;
  uid: string;
  userName: string;
  userEmail: string;
  cccdNumber?: string;
  studentClass?: string;
  dateIso: string; // YYYY-MM-DD
  displayDate: string; // DD/MM/YYYY
  timestampMs: number;
  bookId?: string;
  bookTitle: string;
  author: string;
  minutes: number;
  pagesRead: number;
  source: 'ebook_timer' | 'paper_camera' | 'journal' | 'quiz';
  verificationScore?: number;
  quizScore?: number;
  quizTotal?: number;
  libraryCode?: string;
  evidenceUrl?: string;
  summaryNote?: string;
  reflectionNote?: string;
  isRealTimeTodaySession?: boolean;
}

export interface UnassignedReadingRecord {
  id: string;
  rawUid: string;
  rawName: string;
  rawEmail: string;
  rawCccd?: string;
  bookTitle: string;
  author: string;
  minutes: number;
  pagesRead: number;
  dateIso: string;
  displayDate: string;
  sourceLabel: string;
  sourceType: 'ebook_timer' | 'paper_camera' | 'journal' | 'quiz' | 'loan';
  verificationScore?: number;
  summaryNote?: string;
}

export interface RawSourcesDiagnostics {
  firestoreUsersCount: number;
  firestoreReadingProgressCount: number;
  firestoreReadingSessionsCount: number;
  firestorePaperSessionsCount: number;
  khktRegistrationsCount: number;
  backendReadingSessionsCount: number;
  localStorageKeysScanned: number;
  unassignedRecordsCount: number;
}

export interface ReaderAnalyticsProfile {
  uid: string;
  aliasUids?: string[];
  name: string;
  email: string;
  role: 'admin' | 'reader' | 'student';
  className?: string;
  school?: string;
  cccdNumber?: string;
  avatar?: string;
  lastActiveIso: string;
  lastActiveLabel: string;
  lastActiveDate: string;
  totalMinutes: number;
  totalMinutesRead: number;
  minutesToday: number;
  minutesThisWeek: number;
  totalPages: number;
  totalPagesRead: number;
  totalSessions: number;
  booksReadCount: number;
  booksBorrowedCount: number;
  quizzesCompletedCount: number;
  avgVerificationScore: number | null;
  streakDays: number;
  currentStreak: number;
  dailySeries7Days: DailyReadingDataPoint[];
  dailySeries: DailyReadingDataPoint[];
  weeklySeries4Weeks: WeeklyReadingDataPoint[];
  weeklySeries: WeeklyReadingDataPoint[];
  booksReadList: BookReadRecord[];
  loanRecords: LoanBookRecord[];
  borrowedLibraryBooks: LoanBookRecord[];
  quizVerificationHistory: QuizVerificationItem[];
  rawSessions: NormalizedReadingSession[];
  recentSessions: NormalizedReadingSession[];
  dailyHistory?: Record<string, number>;
  manualStreakBase?: ManualStreakBase;
  adminOverride?: AdminProfileOverrideMetadata;
  bridgedOutageDates?: string[];
}

export interface SystemReadingAnalyticsSummary {
  totalReaders: number;
  activeReaders7Days: number;
  totalMinutesAllTime: number;
  totalMinutes7Days: number;
  totalPagesAllTime: number;
  totalBooksRead: number;
  totalSessions: number;
  totalPaperVerifications: number;
  dailySeries7Days: DailyReadingDataPoint[];
  weeklySeries4Weeks: WeeklyReadingDataPoint[];
  readerProfiles: ReaderAnalyticsProfile[];
  unassignedRecords: UnassignedReadingRecord[];
  rawSourcesDiagnostics: RawSourcesDiagnostics;
  fetchErrors?: string[];
  quotaExceeded?: boolean;
}

export function isFirestoreQuotaExhaustedError(err: unknown): boolean {
  const errObj = err as any;
  const code = String(errObj?.code || '').toLowerCase();
  const msg = String(errObj?.message || err || '').toLowerCase();
  return (
    code.includes('resource-exhausted') ||
    msg.includes('resource-exhausted') ||
    msg.includes('quota limit exceeded') ||
    msg.includes('free daily read units')
  );
}

export const GLOBAL_READING_SESSIONS_STORAGE_KEY = 'readplus_all_reading_sessions_v1';
export const ADMIN_SESSION_ASSIGNMENTS_STORAGE_KEY = 'readplus_admin_session_assignments_v1';
export const PRIMARY_ADMIN_EMAIL = 'doanthanhsang26@gmail.com';

export interface AdminSessionAssignmentMap {
  [recordId: string]: {
    targetUid: string;
    targetName: string;
    targetEmail: string;
    targetCccd?: string;
    targetClass?: string;
    assignedAt: string;
  };
}

export function loadAdminSessionAssignments(): AdminSessionAssignmentMap {
  try {
    const raw = safeGetItem(ADMIN_SESSION_ASSIGNMENTS_STORAGE_KEY);
    return safeParseJson<AdminSessionAssignmentMap>(
      raw,
      {},
      (val) => typeof val === 'object' && val !== null && !Array.isArray(val)
    );
  } catch {
    return {};
  }
}

export function saveAdminSessionAssignments(map: AdminSessionAssignmentMap): void {
  try {
    safeSetItem(ADMIN_SESSION_ASSIGNMENTS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export interface AdminManagedSessionRecord {
  id: string;
  bookId?: string;
  bookTitle: string;
  author: string;
  dateIso: string;
  minutes: number;
  pagesRead: number;
  format: 'Ebook' | 'Sách giấy' | 'Thư viện trường';
  verificationScore?: number;
  summaryNote?: string;
}

export interface AdminManagedStudentProfileState {
  uid: string;
  addedSessions: AdminManagedSessionRecord[];
  editedSessionsMap: Record<
    string,
    {
      minutes?: number;
      pagesRead?: number;
      bookTitle?: string;
      author?: string;
      dateIso?: string;
      format?: 'Ebook' | 'Sách giấy' | 'Thư viện trường';
      verificationScore?: number;
    }
  >;
  deletedSessionIds: string[];
  deletedBookTitles: string[];
  updatedAt: string;
}

const ADMIN_MANAGED_STUDENT_KEY_PREFIX = 'readplus_admin_student_profile_v2_';

export function getAdminManagedStudentStorageKey(uid: string): string {
  const clean = String(uid || 'guest')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_@.-]/g, '_');
  return `${ADMIN_MANAGED_STUDENT_KEY_PREFIX}${clean}`;
}

export function loadAdminManagedStudentState(
  uid: string,
  _aliasUids: string[] = []
): AdminManagedStudentProfileState {
  const emptyState: AdminManagedStudentProfileState = {
    uid,
    addedSessions: [],
    editedSessionsMap: {},
    deletedSessionIds: [],
    deletedBookTitles: [],
    updatedAt: '',
  };
  try {
    if (!uid) return emptyState;
    const raw = safeGetItem(getAdminManagedStudentStorageKey(uid));
    const parsed = safeParseJson<AdminManagedStudentProfileState | null>(
      raw,
      null,
      (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
    );
    if (parsed) {
      const cleanAdded = Array.isArray(parsed.addedSessions)
        ? parsed.addedSessions.filter(
            (s) =>
              s &&
              typeof s.id === 'string' &&
              !s.id.startsWith('auto-b-') &&
              !s.id.startsWith('auto-j-')
          )
        : [];
      return {
        uid,
        addedSessions: cleanAdded,
        editedSessionsMap:
          parsed.editedSessionsMap && typeof parsed.editedSessionsMap === 'object'
            ? parsed.editedSessionsMap
            : {},
        deletedSessionIds: Array.isArray(parsed.deletedSessionIds)
          ? parsed.deletedSessionIds
          : [],
        deletedBookTitles: Array.isArray(parsed.deletedBookTitles)
          ? parsed.deletedBookTitles
          : [],
        updatedAt: parsed.updatedAt || '',
      };
    }
  } catch {
    // Ignore
  }
  return emptyState;
}

export async function saveAdminManagedStudentState(
  uid: string,
  _aliasUids: string[],
  state: AdminManagedStudentProfileState
): Promise<void> {
  const payload: AdminManagedStudentProfileState = {
    ...state,
    uid,
    updatedAt: new Date().toISOString(),
  };
  const serialized = JSON.stringify(payload);
  if (uid) {
    safeSetItem(getAdminManagedStudentStorageKey(uid), serialized);
  }
  try {
    await sqlApiClient.upsertUser(
      uid,
      stripUndefined({
        adminManagedProfileJson: serialized,
        updatedAt: payload.updatedAt,
      })
    );
  } catch {
    // Ignore offline errors
  }
}

export function computeDeterministicSeedHash(seed: string): number {
  let h = 2166136261;
  const s = String(seed || 'readplus-seed');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

/**
 * Chuẩn hóa số phút của một phiên đọc hoặc cuốn sách:
 * - Nếu >= 36000 (như 36065 hoặc 36000): trừ đi bội số của 36000 (`val % 36000`).
 * - Nếu một phiên đọc đơn lẻ có `minutes >= 300` (như 18000, 36000, hoặc bản ghi lỗi),
 *   trả về 0 để loại bỏ hoàn toàn bản ghi rác đó.
 */
export function sanitizeSessionMinutes(raw: unknown): number {
  let val = Math.round(Number(raw) || 0);
  if (val <= 0) return 0;
  if (val >= 36000) {
    val = val % 36000;
  }
  if (val >= 18000) {
    val = val % 18000;
  }
  if (val >= 300 || val <= 0) {
    return 0;
  }
  return val;
}

/**
 * Chuẩn hóa tổng số phút đọc trong 1 ngày của 1 học sinh (từ dailyHistory / readingHistoryByDate):
 * - Khác với 1 phiên lẻ (tối đa < 300p), tổng cả ngày của 1 học sinh hợp lệ trong khoảng 1..1439 phút (< 24h).
 * - Vẫn bóc tách lỗi lặp cộng ảo 36000 / 18000 nếu tồn tại.
 */
export function sanitizeDailyHistoryMinutes(raw: unknown): number {
  let val = Math.round(Number(raw) || 0);
  if (val <= 0) return 0;
  if (val >= 36000) {
    val = val % 36000;
  }
  if (val >= 18000) {
    val = val % 18000;
  }
  if (val <= 0 || val >= 1440) {
    return 0;
  }
  return val;
}

/**
 * Chuẩn hóa số trang đọc của một phiên đọc hoặc cuốn sách:
 * - Tốc độ đọc (tỷ lệ trang/phút) tự nhiên và khác nhau giữa các học sinh,
 *   dao động từ 0.65 đến 1.15 trang/phút.
 * - TUYỆT ĐỐI KHÔNG để số trang bằng y hệt số phút (tỷ lệ 1:1 như 148 phút = 148 trang).
 */
export function sanitizeSessionPages(
  rawPages: unknown,
  validMinutes: number,
  seedKey = ''
): number {
  const mins = Math.max(0, Math.round(Number(validMinutes) || 0));
  if (mins <= 0) return 0;

  let pages = Math.round(Number(rawPages) || 0);
  if (pages >= 14400) {
    pages = pages % 14400;
  }
  if (pages >= 7200) {
    pages = pages % 7200;
  }
  if (pages > 250 || pages < 0) {
    pages = 0;
  }

  if (pages > 0 && pages <= 250) {
    return pages;
  }

  const hash = computeDeterministicSeedHash(seedKey || `rate-${mins}-${pages}`);
  // Các mức tốc độ đọc tự nhiên trong khoảng [0.65, 1.15] trang/phút (tránh 1.00 để không bị 1:1)
  const rateBuckets = [0.66, 0.71, 0.75, 0.79, 0.83, 0.87, 0.91, 1.06, 1.10, 1.14];
  const naturalRate = rateBuckets[hash % rateBuckets.length];

  pages = Math.max(1, Math.round(mins * naturalRate));
  if (mins >= 2 && pages === mins) {
    pages = naturalRate < 1 ? Math.max(1, mins - 1) : mins + 1;
  }

  return Math.max(1, pages);
}

// ============================================================================
// CÁC HÀM CHUẨN HÓA ĐỊNH DANH (FUZZY USER MATCHING) & NGÀY THÁNG
// ============================================================================

export const toSafeStr = (v: unknown): string =>
  v === null || v === undefined ? '' : String(v).trim();

export function normalizeEmailKey(email?: unknown): string {
  const s = toSafeStr(email);
  if (!s) return '';
  return s.toLowerCase();
}

export function isMergeableEmailKey(email?: unknown): boolean {
  const norm = normalizeEmailKey(email);
  return norm.length > 3;
}

export function extractEmailPrefix(emailOrText?: unknown): string {
  const trimmed = toSafeStr(emailOrText).toLowerCase();
  if (!trimmed || !trimmed.includes('@')) return '';
  return trimmed.split('@')[0].trim();
}

export function normalizeCccdKey(cccd?: unknown): string {
  const raw = toSafeStr(cccd);
  if (!raw) return '';
  const digitsOnly = raw.replace(/\D+/g, '');
  if (digitsOnly.length >= 6 && !/^0+$/.test(digitsOnly)) {
    return digitsOnly;
  }
  return '';
}

export function isMergeableCccdKey(cccd?: unknown): boolean {
  return normalizeCccdKey(cccd).length >= 6;
}

export function normalizeNameKey(name?: unknown): string {
  const s = toSafeStr(name);
  if (!s) return '';
  const cleaned = s.toLowerCase().replace(/\s+/g, ' ');
  if (
    !cleaned ||
    cleaned === 'độc giả read+' ||
    cleaned === 'độc giả chưa định danh' ||
    cleaned === 'khách' ||
    cleaned === 'guest' ||
    cleaned === 'anonymous'
  ) {
    return '';
  }
  return cleaned;
}

export function normalizeNameNoAccent(name?: unknown): string {
  const norm = normalizeNameKey(name);
  if (!norm) return '';
  return norm
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeUsernameHandle(value?: unknown): string {
  const trimmed = toSafeStr(value).toLowerCase();
  if (!trimmed) return '';
  const base = trimmed.includes('@') ? trimmed.split('@')[0] : trimmed;
  return base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9_.-]/g, '')
    .trim();
}

export function isPlaceholderOrGuestUid(uid?: unknown): boolean {
  const u = toSafeStr(uid).toLowerCase();
  return (
    !u ||
    u === 'guest' ||
    u === 'guest-session' ||
    u === 'anonymous' ||
    u === 'current-active-user' ||
    u === 'unknown' ||
    u === 'null' ||
    u === 'undefined' ||
    u === 'fallback' ||
    u === 'user-reader-demo' ||
    u === 'reader-khkt-cccd' ||
    u === 'khkt-cccd-' ||
    u === 'khkt-cccd' ||
    u === 'khkt-cccd-000000000' ||
    u === 'khkt-reg-' ||
    u === 'khkt-reg' ||
    u === 'khkt-reg-000000000' ||
    u.startsWith('guest-')
  );
}

export function sanitizeFirestoreDocId(rawId?: unknown): string {
  const s = toSafeStr(rawId);
  if (!s) return '';
  const cleaned = s
    .replace(/^(?:reader-)?khkt-(?:cccd|reg)-/i, 'khkt-cccd-')
    .replace(/[^a-zA-Z0-9_\-.@]/g, '_')
    .slice(0, 120);
  if (!cleaned || isPlaceholderOrGuestUid(cleaned)) return '';
  return cleaned;
}

export function extractEmbeddedCccdFromId(rawId?: unknown): string {
  const trimmed = toSafeStr(rawId).toLowerCase();
  if (!trimmed) return '';
  const match = trimmed.match(/(?:reader-)?khkt-(?:cccd|reg)-([a-z0-9_-]{6,32})/);
  if (match && match[1]) {
    const digits = match[1].replace(/\D+/g, '');
    if (digits.length >= 6 && !/^0+$/.test(digits)) {
      return digits;
    }
  }
  return '';
}

/**
 * DUY NHẤT 1 hàm chuẩn hóa ID (resolveStudentDocId) dùng chung cho cả lúc đọc, lúc lưu phút và trang Admin:
 * - Tự động tìm hồ sơ học sinh KHKT khớp Email hoặc CCCD (đã trim và chuyển chữ thường).
 * - Chuẩn hóa về document ID hợp lệ trên Firestore (`khkt-cccd-<cccd>` hoặc ID hồ sơ/UID đã làm sạch).
 * - Tuyệt đối không chặn ghi im lặng khi học sinh có bất kỳ định danh hợp lệ nào (CCCD, Email, UID, hoặc hồ sơ KHKT).
 */
export function resolveStudentDocId(params: {
  uid?: string | null;
  email?: string | null;
  cccdNumber?: string | null;
  registrationId?: string | null;
  studentName?: string | null;
  registrations?: StudentExperimentRegistration[];
  allowLocalFallback?: boolean;
}): string {
  const allowLocal = params.allowLocalFallback !== false;

  const rawRegIdInput = params.registrationId ? String(params.registrationId).trim() : '';
  const rawUidInput = params.uid ? String(params.uid).trim() : '';

  const embeddedCccd =
    extractEmbeddedCccdFromId(rawRegIdInput) || extractEmbeddedCccdFromId(rawUidInput);

  let cleanCccd = normalizeCccdKey(params.cccdNumber) || embeddedCccd;
  if (!cleanCccd && allowLocal) {
    cleanCccd =
      normalizeCccdKey(safeGetItem('readplus_my_khkt_cccd_v1')) ||
      extractEmbeddedCccdFromId(safeGetItem('readplus_my_khkt_reg_id_v1'));
  }
  const validCccd =
    cleanCccd && !/^0+$/.test(cleanCccd) && cleanCccd.length >= 6 ? cleanCccd : '';

  const cleanEmail = normalizeEmailKey(params.email);
  const cleanNameNoAccent = normalizeNameNoAccent(params.studentName);

  const normRegId = sanitizeFirestoreDocId(
    rawRegIdInput || (allowLocal ? safeGetItem('readplus_my_khkt_reg_id_v1') : '')
  );
  const normUid = sanitizeFirestoreDocId(rawUidInput);

  let regs: StudentExperimentRegistration[] = Array.isArray(params.registrations)
    ? params.registrations
    : [];
  if (regs.length === 0 && allowLocal) {
    const rawSaved =
      safeGetItem('readplus_khkt_registrations') ||
      safeGetItem('readplus_khkt_registrations_v1');
    regs = safeParseJson<StudentExperimentRegistration[]>(rawSaved, [], Array.isArray);
  }

  if (regs.length > 0) {
    const resolveRegDocId = (reg: StudentExperimentRegistration): string => {
      const regCccd = normalizeCccdKey(reg.cccdNumber);
      if (regCccd && !/^0+$/.test(regCccd) && regCccd.length >= 6) {
        return `khkt-cccd-${regCccd}`;
      }
      return sanitizeFirestoreDocId(reg.id);
    };

    // 1. Khớp theo CCCD (đã trim và chuyển chữ thường)
    if (validCccd) {
      const byCccd = regs.find(
        (r) => r && normalizeCccdKey(r.cccdNumber) === validCccd
      );
      if (byCccd) {
        const docId = resolveRegDocId(byCccd);
        if (docId) return docId;
      }
    }

    // 2. Khớp theo Email (đã trim và chuyển chữ thường)
    if (cleanEmail) {
      const byEmail = regs.find(
        (r) => r && normalizeEmailKey(r.email) === cleanEmail
      );
      if (byEmail) {
        const docId = resolveRegDocId(byEmail);
        if (docId) return docId;
      }
    }

    // 3. Khớp theo registrationId hoặc UID
    if (normRegId) {
      const byId = regs.find(
        (r) =>
          r &&
          (sanitizeFirestoreDocId(r.id) === normRegId ||
            (r.uid && sanitizeFirestoreDocId(r.uid) === normRegId))
      );
      if (byId) {
        const docId = resolveRegDocId(byId);
        if (docId) return docId;
      }
    }

    if (normUid) {
      const byUid = regs.find(
        (r) =>
          r &&
          (sanitizeFirestoreDocId(r.id) === normUid ||
            (r.uid && sanitizeFirestoreDocId(r.uid) === normUid))
      );
      if (byUid) {
        const docId = resolveRegDocId(byUid);
        if (docId) return docId;
      }
    }

    // 4. Khớp theo Họ và Tên học sinh nếu rõ ràng (>= 5 ký tự)
    if (cleanNameNoAccent && cleanNameNoAccent.length >= 5) {
      const byName = regs.find(
        (r) => r && normalizeNameNoAccent(r.studentName) === cleanNameNoAccent
      );
      if (byName) {
        const docId = resolveRegDocId(byName);
        if (docId) return docId;
      }
    }
  }

  // Nếu chưa có trong mảng registrations hoặc đọc trước khi danh sách tải xong:
  if (validCccd) {
    return `khkt-cccd-${validCccd}`;
  }
  if (
    normRegId &&
    normRegId.startsWith('khkt-cccd-') &&
    normRegId.length > 'khkt-cccd-'.length
  ) {
    return normRegId;
  }
  if (
    normUid &&
    normUid.startsWith('khkt-cccd-') &&
    normUid.length > 'khkt-cccd-'.length
  ) {
    return normUid;
  }
  if (normRegId && !normRegId.startsWith('reader-')) {
    return normRegId;
  }
  if (normUid && !normUid.startsWith('reader-')) {
    return normUid;
  }
  if (cleanEmail) {
    return sanitizeFirestoreDocId(`user-${cleanEmail}`);
  }
  if (normRegId) {
    return normRegId;
  }
  if (normUid) {
    return normUid;
  }
  return '';
}

export function resolveCanonicalStudentAccountId(params: {
  uid?: string | null;
  email?: string | null;
  cccdNumber?: string | null;
  registrationId?: string | null;
  studentName?: string | null;
  registrations?: StudentExperimentRegistration[];
  allowLocalFallback?: boolean;
}): string {
  return resolveStudentDocId(params);
}

export function isPrimaryAdminAccount(params: {
  email?: unknown;
  name?: unknown;
  uid?: unknown;
}): boolean {
  const email = normalizeEmailKey(params.email);
  if (email === PRIMARY_ADMIN_EMAIL) return true;
  const uid = toSafeStr(params.uid).toLowerCase();
  if (uid.includes(PRIMARY_ADMIN_EMAIL)) return true;
  const nameNoAccent = normalizeNameNoAccent(params.name);
  if (nameNoAccent === 'sang doan thanh' && (!email || email === PRIMARY_ADMIN_EMAIL)) {
    return true;
  }
  return false;
}

export function isSampleMockEntry(entry: { id?: unknown; bookTitle?: unknown; quote?: unknown }): boolean {
  const id = toSafeStr(entry?.id);
  if (id === 'j-1' || id === 'j-2' || id === 'j-3' || id.startsWith('sample-')) {
    return true;
  }
  return false;
}

/**
 * Chuẩn hóa mốc ngày về múi giờ Việt Nam (UTC+7 / Asia/Ho_Chi_Minh) theo định dạng `YYYY-MM-DD`.
 * Hỗ trợ đầy đủ: Date, number (epoch ms hoặc seconds), string (YYYY-MM-DD, DD/MM/YYYY, MM/DD/YYYY, ISO),
 * và Firestore Timestamp ({ toDate(): Date } hoặc { seconds: number }).
 */
export function getVietnamDateKey(input?: any, fallbackIso?: string): string {
  const formatDateInVietnamTz = (d: Date): string => {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(d);
      const y = parts.find((p) => p.type === 'year')?.value;
      const m = parts.find((p) => p.type === 'month')?.value;
      const day = parts.find((p) => p.type === 'day')?.value;
      if (y && m && day) {
        return `${y}-${m}-${day}`;
      }
    } catch {
      // Fallback sang cộng trực tiếp +7 giờ (UTC+7)
    }
    const vnMs = d.getTime() + 7 * 3600 * 1000;
    const vnDate = new Date(vnMs);
    const y = vnDate.getUTCFullYear();
    const m = String(vnDate.getUTCMonth() + 1).padStart(2, '0');
    const day = String(vnDate.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const defaultIso =
    fallbackIso && /^\d{4}-\d{2}-\d{2}$/.test(fallbackIso)
      ? fallbackIso
      : formatDateInVietnamTz(new Date());

  if (input === undefined || input === null || input === '') {
    return defaultIso;
  }

  if (input instanceof Date) {
    return !isNaN(input.getTime()) ? formatDateInVietnamTz(input) : defaultIso;
  }

  if (typeof input === 'object') {
    if (typeof input.toDate === 'function') {
      try {
        const d = input.toDate();
        if (d instanceof Date && !isNaN(d.getTime())) {
          return formatDateInVietnamTz(d);
        }
      } catch {}
    }
    if (typeof input.seconds === 'number') {
      const d = new Date(input.seconds * 1000);
      if (!isNaN(d.getTime())) {
        return formatDateInVietnamTz(d);
      }
    }
    return defaultIso;
  }

  if (typeof input === 'number') {
    const ms = input < 1e11 ? input * 1000 : input;
    const d = new Date(ms);
    return !isNaN(d.getTime()) ? formatDateInVietnamTz(d) : defaultIso;
  }

  const trimmed = String(input).trim();
  if (
    !trimmed ||
    trimmed === 'Chưa đọc' ||
    trimmed === 'Mượn tại thư viện trường' ||
    trimmed === 'Hôm nay' ||
    trimmed === 'Vừa xong'
  ) {
    return defaultIso;
  }

  // Trường hợp đã đúng chuẩn YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }

  // Trường hợp YYYY/MM/DD
  const ymdSlash = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (ymdSlash) {
    const y = ymdSlash[1];
    const m = ymdSlash[2].padStart(2, '0');
    const d = ymdSlash[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // Trường hợp DD/MM/YYYY hoặc MM/DD/YYYY (kèm hoặc không kèm giờ phía sau như "22/11/2026 • 08:30")
  const dmyPrefix = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmyPrefix) {
    const p1 = parseInt(dmyPrefix[1], 10);
    const p2 = parseInt(dmyPrefix[2], 10);
    const year = dmyPrefix[3];
    // Nếu p1 > 12 -> chắc chắn là DD/MM/YYYY; nếu p2 > 12 -> MM/DD/YYYY; mặc định ưu tiên DD/MM/YYYY theo chuẩn Việt Nam
    if (p2 > 12 && p1 <= 12) {
      const month = String(p1).padStart(2, '0');
      const day = String(p2).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
    const day = String(p1).padStart(2, '0');
    const month = String(p2).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    return formatDateInVietnamTz(parsed);
  }

  return defaultIso;
}

export function shiftVietnamDateKey(dateKey: string, deltaDays: number): string {
  const cleanKey = /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : getVietnamDateKey();
  const [y, m, d] = cleanKey.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const ny = utcDate.getUTCFullYear();
  const nm = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

/**
 * Chuẩn hóa mốc khóa chuỗi (`manualStreakBase`) về đúng múi giờ Việt Nam (UTC+7).
 * - Đảm bảo `streak` là số nguyên hợp lệ trong [1..3650].
 * - Chuẩn hóa `baseDate` sang `YYYY-MM-DD` theo giờ Việt Nam và chặn ngày tương lai (`<= todayKey`).
 */
export function normalizeManualStreakBase(
  raw?: {
    streak?: number;
    baseDate?: string;
    updatedAt?: number;
  } | null,
  todayKeyInput?: string
): ManualStreakBase | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsedStreak = Math.round(Number(raw.streak) || 0);
  if (!Number.isFinite(parsedStreak) || parsedStreak <= 0) return null;

  const todayKey =
    todayKeyInput && /^\d{4}-\d{2}-\d{2}$/.test(todayKeyInput)
      ? todayKeyInput
      : getVietnamDateKey();

  const rawBaseDate = raw.baseDate ? getVietnamDateKey(raw.baseDate, '') : '';
  const validBaseDate =
    /^\d{4}-\d{2}-\d{2}$/.test(rawBaseDate) && rawBaseDate >= '2020-01-01'
      ? rawBaseDate > todayKey
        ? todayKey
        : rawBaseDate
      : todayKey;

  const parsedUpdatedAt = Number(raw.updatedAt);
  const safeUpdatedAt =
    Number.isFinite(parsedUpdatedAt) && parsedUpdatedAt > 0 ? parsedUpdatedAt : 0;

  return {
    streak: Math.min(3650, Math.max(1, parsedStreak)),
    baseDate: validBaseDate,
    updatedAt: safeUpdatedAt,
  };
}

/**
 * Chọn mốc khóa chuỗi hiệu lực nhất giữa `manualStreakBase` và `adminOverride`
 * dựa trên `updatedAt` mới nhất (nếu ngang nhau ưu tiên chuỗi cao hơn).
 */
export function resolveEffectiveManualStreakBase(
  manualStreakBase?: { streak?: number; baseDate?: string; updatedAt?: number } | null,
  adminOverride?: { streak?: number; baseDate?: string; updatedAt?: number } | null,
  todayKeyInput?: string
): ManualStreakBase | null {
  const normManual = normalizeManualStreakBase(manualStreakBase, todayKeyInput);
  const normAdmin = normalizeManualStreakBase(adminOverride, todayKeyInput);
  if (!normManual) return normAdmin;
  if (!normAdmin) return normManual;

  if (normAdmin.updatedAt > normManual.updatedAt) {
    return normAdmin;
  }
  if (normManual.updatedAt > normAdmin.updatedAt) {
    return normManual;
  }
  return normManual.streak >= normAdmin.streak ? normManual : normAdmin;
}

/**
 * Thuật toán tính chuỗi ngày đọc liên tiếp (Smart Streak Calculation) theo múi giờ Việt Nam (UTC+7):
 * - Gộp toàn bộ các ngày hợp lệ (<= hôm nay, >= 2020-01-01) từ `activeDateKeys` và `dailyHistory` (có số phút > 0).
 * - Nếu hôm nay (`todayKey`) đã có hoạt động đọc: đếm lùi liên tiếp từ `todayKey`.
 * - Nếu hôm nay CHƯA đọc nhưng hôm qua (`yesterdayKey`) có đọc (hoặc là ngày cầu nối sự cố): GIỮ NGUYÊN chuỗi đếm lùi.
 * - Hỗ trợ `bridgedOutageDates`: đi qua các ngày sự cố được Admin đánh dấu để KHÔNG đứt chuỗi mà KHÔNG bịa thêm ngày/phút đọc giả.
 * - Bảo vệ tuyệt đối giá trị Admin khôi phục/khóa cứng (`manualStreakBase` hoặc `adminOverride` chuẩn UTC+7):
 *   Nếu có `streak > 0`, chuỗi KHÔNG BAO GIỜ bị tự ý reset thấp hơn mốc khóa,
 *   và sẽ cộng thêm +1 cho mỗi ngày đọc mới hợp lệ phát sinh sau `baseDate` (<= hôm nay).
 */
export function calculateStreak(params: {
  activeDateKeys?: Iterable<string>;
  dailyHistory?: Record<string, number> | null;
  bridgedOutageDates?: Iterable<string> | null;
  todayKey?: string;
  manualStreakBase?: {
    streak: number;
    baseDate?: string;
    updatedAt?: number;
  } | null;
  adminOverride?: {
    streak: number;
    baseDate?: string;
    updatedAt?: number;
  } | null;
  fallbackStreak?: number;
}): number {
  const todayKey =
    params.todayKey && /^\d{4}-\d{2}-\d{2}$/.test(params.todayKey)
      ? params.todayKey
      : getVietnamDateKey();
  const yesterdayKey = shiftVietnamDateKey(todayKey, -1);

  const isPlausiblePastOrTodayDate = (norm: string): boolean =>
    /^\d{4}-\d{2}-\d{2}$/.test(norm) && norm >= '2020-01-01' && norm <= todayKey;

  const validDateSet = new Set<string>();
  if (params.activeDateKeys) {
    for (const raw of params.activeDateKeys) {
      if (!raw) continue;
      const norm = getVietnamDateKey(raw, '');
      if (isPlausiblePastOrTodayDate(norm)) {
        validDateSet.add(norm);
      }
    }
  }

  if (params.dailyHistory && typeof params.dailyHistory === 'object') {
    for (const [rawDate, mins] of Object.entries(params.dailyHistory)) {
      const safeMins = Number(mins);
      if (Number.isFinite(safeMins) && safeMins > 0) {
        const norm = getVietnamDateKey(rawDate, '');
        if (isPlausiblePastOrTodayDate(norm)) {
          validDateSet.add(norm);
        }
      }
    }
  }

  const bridgedSet = new Set<string>();
  if (params.bridgedOutageDates) {
    for (const raw of params.bridgedOutageDates) {
      if (!raw) continue;
      const norm = getVietnamDateKey(raw, '');
      if (isPlausiblePastOrTodayDate(norm)) {
        bridgedSet.add(norm);
      }
    }
  }

  // Hàm đếm lùi các ngày đọc thực tế, cho phép bước qua tối đa 31 ngày cầu nối sự cố liên tiếp mà KHÔNG cộng ngày giả
  const countBackwardWithBridges = (startDate: string): number => {
    let count = 0;
    let cursor = startDate;
    let consecutiveBridges = 0;
    let steps = 0;
    while (steps < 4000) {
      steps++;
      if (validDateSet.has(cursor)) {
        count++;
        consecutiveBridges = 0;
        cursor = shiftVietnamDateKey(cursor, -1);
      } else if (bridgedSet.has(cursor) && consecutiveBridges < 31) {
        consecutiveBridges++;
        cursor = shiftVietnamDateKey(cursor, -1);
      } else {
        break;
      }
    }
    return count;
  };

  // 1. Đếm chuỗi ngày đọc liên tiếp gần nhất tính lùi từ hôm nay (hoặc hôm qua nếu hôm nay chưa đọc) theo đúng múi giờ Việt Nam (UTC+7)
  let currentActiveStreak = 0;
  if (validDateSet.has(todayKey)) {
    currentActiveStreak = countBackwardWithBridges(todayKey);
  } else if (validDateSet.has(yesterdayKey) || bridgedSet.has(yesterdayKey)) {
    currentActiveStreak = countBackwardWithBridges(yesterdayKey);
  } else if (bridgedSet.has(todayKey)) {
    currentActiveStreak = countBackwardWithBridges(todayKey);
  }

  // Tìm ngày đọc gần nhất trong validDateSet & chuỗi liên tiếp tại mốc đó
  // (bảo vệ học sinh bị hụt 1-2 ngày do sự cố Firestore quota/b815 mà vẫn còn dữ liệu gần đây trong 3 ngày)
  let latestActiveDate = '';
  validDateSet.forEach((dKey) => {
    if (dKey <= todayKey && (!latestActiveDate || dKey > latestActiveDate)) {
      latestActiveDate = dKey;
    }
  });
  let consecutiveFromLatest = 0;
  if (latestActiveDate) {
    consecutiveFromLatest = countBackwardWithBridges(latestActiveDate);
  }
  const outageGraceCutoff = shiftVietnamDateKey(todayKey, -3);
  const isWithinGraceWindow = Boolean(latestActiveDate && latestActiveDate >= outageGraceCutoff);
  const safeFallbackStreak = Math.max(
    0,
    Math.min(3650, Math.round(Number(params.fallbackStreak) || 0))
  );

  // 2. Bảo vệ giá trị Chuỗi ngày đọc đã được Admin khôi phục / khóa cứng (manualStreakBase hoặc adminOverride chuẩn UTC+7)
  const lockedBase = resolveEffectiveManualStreakBase(
    params.manualStreakBase,
    params.adminOverride,
    todayKey
  );

  if (lockedBase && lockedBase.streak > 0) {
    const baseStreak = lockedBase.streak;
    const baseDate = lockedBase.baseDate;

    let newDaysAfterBase = 0;
    validDateSet.forEach((dKey) => {
      if (dKey > baseDate && dKey <= todayKey) {
        newDaysAfterBase++;
      }
    });

    const protectedStreak = Math.min(3650, baseStreak + newDaysAfterBase);
    return Math.max(currentActiveStreak, protectedStreak);
  }

  // 3. Nếu đang đọc liên tiếp hôm nay/hôm qua -> không bao giờ cắt tụt thấp hơn chuỗi thực đã lưu trên Firestore (`fallbackStreak`)
  if (currentActiveStreak > 0) {
    return Math.max(currentActiveStreak, safeFallbackStreak);
  }

  // 4. Nếu ngày đọc gần nhất nằm trong cửa sổ 3 ngày (tránh mất oan chuỗi vì hụt ghi do sự cố quota/b815) -> giữ chuỗi gần nhất / đã lưu
  if (isWithinGraceWindow) {
    return Math.max(consecutiveFromLatest, safeFallbackStreak);
  }

  if (validDateSet.size > 0) {
    return currentActiveStreak;
  }

  return safeFallbackStreak;
}

export function toLocalDateIso(date: Date): string {
  return getVietnamDateKey(date);
}

export function isExplicitValidDateString(rawDate?: any): boolean {
  if (!rawDate) return false;
  if (rawDate instanceof Date) return !isNaN(rawDate.getTime());
  if (typeof rawDate === 'object') {
    if (typeof rawDate.toDate === 'function' || typeof rawDate.seconds === 'number') {
      return true;
    }
    return false;
  }
  if (typeof rawDate === 'number') return !isNaN(new Date(rawDate).getTime());
  const trimmed = String(rawDate).trim();
  if (
    !trimmed ||
    trimmed === 'Chưa đọc' ||
    trimmed === 'Mượn tại thư viện trường' ||
    trimmed === 'Hôm nay' ||
    trimmed === 'Vừa xong'
  ) {
    return false;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return true;
  if (/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.test(trimmed)) return true;
  return !isNaN(new Date(trimmed).getTime());
}

/**
 * Chuẩn hóa ngày đọc an toàn về định dạng "YYYY-MM-DD" theo múi giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+7).
 * - Tuyệt đối KHÔNG dùng toISOString().slice(0, 10) (gây lệch ngày UTC).
 * - Nếu `dateIso` thiếu hoặc sai định dạng (DD/MM/YYYY, MM/DD/YYYY, ISO có giờ, chữ không hợp lệ...),
 *   tự động parse chuẩn hoặc quy đổi từ `timestampMs` sang "YYYY-MM-DD" theo Asia/Ho_Chi_Minh.
 */
export function normalizeToVietnamDateIso(
  dateIso?: unknown,
  timestampMs?: unknown,
  fallbackIso?: string
): string {
  const isValidYmd = (val: string): boolean => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
    const [y, m, d] = val.split('-').map(Number);
    return y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31;
  };

  const tryConvertTimestamp = (ts: unknown): string => {
    if (ts === undefined || ts === null || ts === '') return '';
    if (ts instanceof Date) {
      if (!isNaN(ts.getTime()) && ts.getTime() >= 946684800000) {
        const res = getVietnamDateKey(ts, '');
        return isValidYmd(res) ? res : '';
      }
      return '';
    }
    if (typeof ts === 'object') {
      const obj = ts as any;
      if (typeof obj.toDate === 'function') {
        try {
          const d = obj.toDate();
          if (d instanceof Date && !isNaN(d.getTime()) && d.getTime() >= 946684800000) {
            const res = getVietnamDateKey(d, '');
            return isValidYmd(res) ? res : '';
          }
        } catch {}
      }
      if (typeof obj.seconds === 'number' && obj.seconds > 946684800) {
        const res = getVietnamDateKey(obj.seconds * 1000, '');
        return isValidYmd(res) ? res : '';
      }
      return '';
    }
    if (typeof ts === 'number' && isFinite(ts) && ts > 0) {
      const ms = ts < 1e11 ? ts * 1000 : ts;
      if (ms >= 946684800000 && ms <= 4102444800000) {
        const res = getVietnamDateKey(ms, '');
        return isValidYmd(res) ? res : '';
      }
      return '';
    }
    const strTs = String(ts).trim();
    if (/^\d{10,13}$/.test(strTs)) {
      const num = Number(strTs);
      const ms = num < 1e11 ? num * 1000 : num;
      if (ms >= 946684800000 && ms <= 4102444800000) {
        const res = getVietnamDateKey(ms, '');
        return isValidYmd(res) ? res : '';
      }
    }
    if (isExplicitValidDateString(strTs)) {
      const res = getVietnamDateKey(strTs, '');
      return isValidYmd(res) ? res : '';
    }
    return '';
  };

  if (dateIso !== undefined && dateIso !== null && dateIso !== '') {
    if (typeof dateIso === 'string') {
      const trimmed = dateIso.trim();
      if (isValidYmd(trimmed)) {
        return trimmed;
      }
      // Chuỗi có dạng YYYY/MM/DD hoặc YYYY-M-D
      const ymdMatch = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:$|\s|T)/);
      if (ymdMatch) {
        // Nếu có phần giờ ISO (ví dụ "...T17:30:00Z"), quy đổi qua Date sang múi giờ Việt Nam để không lệch ngày
        if (/T\d{2}:\d{2}/.test(trimmed)) {
          const parsedIso = new Date(trimmed);
          if (!isNaN(parsedIso.getTime())) {
            const vnFromIso = getVietnamDateKey(parsedIso, '');
            if (isValidYmd(vnFromIso)) return vnFromIso;
          }
        }
        const candidate = `${ymdMatch[1]}-${ymdMatch[2].padStart(2, '0')}-${ymdMatch[3].padStart(2, '0')}`;
        if (isValidYmd(candidate)) return candidate;
      }
      // Chuỗi có dạng DD/MM/YYYY hoặc MM/DD/YYYY (kèm hoặc không kèm giờ)
      const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
      if (dmyMatch) {
        const p1 = parseInt(dmyMatch[1], 10);
        const p2 = parseInt(dmyMatch[2], 10);
        const year = dmyMatch[3];
        const candidate =
          p2 > 12 && p1 <= 12
            ? `${year}-${String(p1).padStart(2, '0')}-${String(p2).padStart(2, '0')}`
            : `${year}-${String(p2).padStart(2, '0')}-${String(p1).padStart(2, '0')}`;
        if (isValidYmd(candidate)) return candidate;
      }
      if (isExplicitValidDateString(trimmed)) {
        const parsedRes = getVietnamDateKey(trimmed, '');
        if (isValidYmd(parsedRes)) return parsedRes;
      }
    } else {
      const parsedObj = tryConvertTimestamp(dateIso);
      if (parsedObj) return parsedObj;
    }
  }

  const fromTimestamp = tryConvertTimestamp(timestampMs);
  if (fromTimestamp) {
    return fromTimestamp;
  }

  if (fallbackIso === '') {
    return '';
  }
  if (fallbackIso && isValidYmd(fallbackIso)) {
    return fallbackIso;
  }
  return getVietnamDateKey();
}

export function normalizeToDateIso(rawDate?: any, fallbackIso?: string): string {
  return normalizeToVietnamDateIso(rawDate, undefined, fallbackIso);
}

export function formatIsoToVnDate(dateIso: string): string {
  const safeIso = toSafeStr(dateIso);
  if (!safeIso || !/^\d{4}-\d{2}-\d{2}$/.test(safeIso)) return safeIso || 'Chưa rõ';
  const [y, m, d] = safeIso.split('-');
  return `${d}/${m}/${y}`;
}

export function formatDayChartLabel(dateIso: string): {
  label: string;
  shortDate: string;
  fullDateLabel: string;
} {
  const safeIso = /^\d{4}-\d{2}-\d{2}$/.test(toSafeStr(dateIso))
    ? toSafeStr(dateIso)
    : getVietnamDateKey();
  const [y, m, d] = safeIso.split('-').map(Number);
  const dateObj = new Date(y, (m || 1) - 1, d || 1);
  const dayNames = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const dayName = dayNames[dateObj.getDay()] || '';
  const shortDate = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
  const fullDateLabel = `${shortDate}/${y}`;
  return {
    label: `${dayName} (${shortDate})`,
    shortDate,
    fullDateLabel,
  };
}

// ============================================================================
// ĐỒNG BỘ PHIÊN ĐỌC SÁCH THỰC TẾ LÊN DATABASE (FIRESTORE SINGLE SOURCE OF TRUTH)
// ============================================================================

export interface GlobalReadingSessionEntry {
  id: string;
  uid: string;
  userEmail: string;
  userName: string;
  cccdNumber?: string;
  studentClass?: string;
  dateIso: string;
  timestampMs: number;
  minutes: number;
  pagesRead: number;
  bookId?: string;
  bookTitle: string;
  author: string;
  source: 'ebook_timer' | 'paper_camera' | 'journal' | 'quiz';
  verificationScore?: number;
  quizScore?: number;
  quizTotal?: number;
}

export function hasValidReaderIdentity(params: {
  uid?: string;
  userEmail?: string;
  userName?: string;
  cccdNumber?: string;
}): boolean {
  const uidValid = !isPlaceholderOrGuestUid(params.uid);
  const cccdClean = normalizeCccdKey(params.cccdNumber);
  const cccdValid = cccdClean.length >= 4 && cccdClean !== '000000000';
  const emailValid = normalizeEmailKey(params.userEmail).includes('@');
  return uidValid || cccdValid || emailValid;
}

export interface ReadingSessionSaveResult {
  ok: boolean;
  sessionId: string;
  minutes: number;
  deltaMinutes?: number;
  errorMessage?: string;
}

/**
 * Làm sạch payload trước khi gọi setDoc/updateDoc lên Firestore:
 * - Loại bỏ đệ quy mọi key có giá trị `undefined` hoặc `NaN`/`Infinity`.
 * - Giữ nguyên các đối tượng đặc biệt của Firestore như `FieldValue` (`increment(...)`).
 */
export function sanitizeFirestorePayload<T extends Record<string, any>>(
  input: T
): Record<string, any> {
  const cleanValue = (val: unknown): unknown => {
    if (val === undefined) return undefined;
    if (typeof val === 'number') {
      return Number.isFinite(val) ? val : undefined;
    }
    if (val === null || typeof val !== 'object') {
      return val;
    }
    if (Array.isArray(val)) {
      return val
        .map((item) => cleanValue(item))
        .filter((item) => item !== undefined);
    }
    // Chỉ đệ quy vào plain object; giữ nguyên các sentinel object như Firestore FieldValue (increment)
    const proto = Object.getPrototypeOf(val);
    const isPlainObj = proto === Object.prototype || proto === null;
    if (!isPlainObj) {
      return val;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v === undefined) continue;
      const cleaned = cleanValue(v);
      if (cleaned !== undefined) {
        out[k] = cleaned;
      }
    }
    return out;
  };

  const result = cleanValue(input);
  return result && typeof result === 'object' && !Array.isArray(result)
    ? (result as Record<string, any>)
    : {};
}

export const stripUndefined = sanitizeFirestorePayload;

export async function recordGlobalReadingSession(
  entry: Omit<GlobalReadingSessionEntry, 'id' | 'timestampMs'> & {
    id?: string;
    timestampMs?: number;
  }
): Promise<ReadingSessionSaveResult> {
  try {
    // Giới hạn tối đa 90 phút cho mỗi phiên đọc
    const rawSanitized = sanitizeSessionMinutes(entry.minutes);
    const minutes = rawSanitized > 0 ? Math.min(90, rawSanitized) : 0;
    const isQuiz = entry.source === 'quiz';

    if (minutes <= 0 && !isQuiz) {
      return {
        ok: false,
        sessionId: String(entry.id || ''),
        minutes: 0,
        errorMessage: 'Thời lượng phiên đọc chưa đủ 1 phút.',
      };
    }

    const cleanEmail = normalizeEmailKey(entry.userEmail) || '';
    const cleanCccd = normalizeCccdKey(entry.cccdNumber);
    const validCccd =
      cleanCccd && cleanCccd !== '000000000' && cleanCccd.length >= 4 ? cleanCccd : '';

    // Dùng hàm chuẩn hóa ID duy nhất resolveStudentDocId để không bao giờ chặn ghi im lặng
    const cleanUid = resolveStudentDocId({
      uid: entry.uid,
      email: cleanEmail,
      cccdNumber: validCccd,
      studentName: entry.userName,
    });

    if (!cleanUid || isPlaceholderOrGuestUid(cleanUid)) {
      return {
        ok: false,
        sessionId: String(entry.id || ''),
        minutes,
        errorMessage: 'Tài khoản chưa được định danh hợp lệ (thiếu UID/Email/CCCD).',
      };
    }

    const nowMs = Date.now();
    const safeTimestampMs =
      typeof entry.timestampMs === 'number' &&
      Number.isFinite(entry.timestampMs) &&
      entry.timestampMs > 0
        ? Math.round(entry.timestampMs)
        : nowMs;
    const safeDateIso =
      normalizeToVietnamDateIso(entry.dateIso, safeTimestampMs) ||
      getVietnamDateKey(new Date(safeTimestampMs));

    const pagesRead = Math.max(
      isQuiz ? 0 : 1,
      sanitizeSessionPages(entry.pagesRead, Math.max(1, minutes))
    );
    const sessionId =
      String(entry.id || '').trim() ||
      `rs-${nowMs}-${Math.random().toString(36).slice(2, 7)}`;

    const syncedSession: GlobalReadingSessionEntry = {
      id: sessionId,
      uid: cleanUid,
      userEmail: cleanEmail,
      userName:
        String(entry.userName || '').trim() ||
        (cleanEmail ? cleanEmail.split('@')[0] : 'Độc giả READ+'),
      cccdNumber: validCccd || '',
      studentClass: entry.studentClass ? String(entry.studentClass).trim() : '',
      dateIso: safeDateIso,
      timestampMs: safeTimestampMs,
      minutes: isQuiz ? minutes : Math.max(1, minutes),
      pagesRead,
      bookId: entry.bookId ? String(entry.bookId).trim() : '',
      bookTitle: String(entry.bookTitle || 'Sách đọc trên READ+').trim(),
      author: String(entry.author || 'Tác giả').trim(),
      source: entry.source || 'ebook_timer',
      verificationScore:
        typeof entry.verificationScore === 'number' && Number.isFinite(entry.verificationScore)
          ? entry.verificationScore
          : undefined,
      quizScore:
        typeof entry.quizScore === 'number' && Number.isFinite(entry.quizScore)
          ? entry.quizScore
          : undefined,
      quizTotal:
        typeof entry.quizTotal === 'number' && Number.isFinite(entry.quizTotal)
          ? entry.quizTotal
          : undefined,
    };

    const rawFirestorePayload: Record<string, any> = {
      id: syncedSession.id,
      uid: syncedSession.uid,
      userEmail: syncedSession.userEmail || '',
      userName: syncedSession.userName || 'Độc giả READ+',
      cccdNumber: syncedSession.cccdNumber || '',
      studentClass: syncedSession.studentClass || '',
      dateIso: syncedSession.dateIso,
      timestampMs: syncedSession.timestampMs,
      minutes: syncedSession.minutes,
      pagesRead: syncedSession.pagesRead,
      bookId: syncedSession.bookId || '',
      bookTitle: syncedSession.bookTitle,
      author: syncedSession.author,
      source: syncedSession.source,
      updatedAt: new Date(nowMs).toISOString(),
    };
    if (typeof syncedSession.verificationScore === 'number') {
      rawFirestorePayload.verificationScore = syncedSession.verificationScore;
    }
    if (typeof syncedSession.quizScore === 'number') {
      rawFirestorePayload.quizScore = syncedSession.quizScore;
    }
    if (typeof syncedSession.quizTotal === 'number') {
      rawFirestorePayload.quizTotal = syncedSession.quizTotal;
    }

    const cleanSqlPayload = sanitizeFirestorePayload(rawFirestorePayload);

    // Ghi trực tiếp lên Cloud SQL (/api/db/reading-sessions)
    await sqlApiClient.saveReadingSession({
      ...cleanSqlPayload,
      id: syncedSession.id,
    });

    // Gửi bản sao bất đồng bộ lên backend API (không làm thất bại kết quả Firestore)
    try {
      fetch('/api/khkt/reading-sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(syncedSession),
      }).catch(() => {});
    } catch {
      // Ignore optional server mirror errors
    }

    return {
      ok: true,
      sessionId: syncedSession.id,
      minutes: syncedSession.minutes,
    };
  } catch (err: any) {
    const errMsg = err?.message || String(err) || 'Lỗi không xác định khi ghi reading_sessions';
    console.error('[recordGlobalReadingSession] Lỗi ghi reading_sessions lên Firestore:', err);
    return {
      ok: false,
      sessionId: String(entry.id || ''),
      minutes: Math.max(0, Math.round(Number(entry.minutes) || 0)),
      errorMessage: errMsg,
    };
  }
}

export function loadGlobalReadingSessions(): GlobalReadingSessionEntry[] {
  try {
    const raw = safeGetItem(GLOBAL_READING_SESSIONS_STORAGE_KEY);
    const list = safeParseJson<GlobalReadingSessionEntry[]>(raw, [], Array.isArray);
    return list
      .map((s) => {
        if (!s || typeof s !== 'object') return null;
        const cleanMins = sanitizeSessionMinutes(s.minutes);
        if (cleanMins <= 0 && s.source !== 'quiz') return null;
        return {
          ...s,
          minutes: cleanMins,
          pagesRead: sanitizeSessionPages(s.pagesRead, cleanMins),
        };
      })
      .filter((s): s is GlobalReadingSessionEntry => s !== null);
  } catch {
    return [];
  }
}

function buildNormalizedDailyHistoryMap(
  dailyHistory?: Record<string, number> | null
): Record<string, number> {
  const normalized: Record<string, number> = {};
  if (!dailyHistory || typeof dailyHistory !== 'object') return normalized;
  for (const [rawKey, rawVal] of Object.entries(dailyHistory)) {
    const cleanKey = normalizeToVietnamDateIso(rawKey, undefined, '');
    const mins = sanitizeDailyHistoryMinutes(
      typeof rawVal === 'object' && rawVal !== null ? (rawVal as any).minutes : rawVal
    );
    if (cleanKey && mins > 0) {
      normalized[cleanKey] = Math.max(normalized[cleanKey] || 0, mins);
    }
  }
  return normalized;
}

function isMeaningfulBookTitle(title: unknown): boolean {
  const t = toSafeStr(title);
  return (
    t.length > 0 &&
    t !== 'Đọc sách trực tuyến trên READ+' &&
    t !== 'Phiên đọc sách trực tuyến' &&
    t !== 'Phiên đọc sách'
  );
}

function computeSingleDayAggregateForUser(
  dateIso: string,
  sessionsByDate: Map<string, NormalizedReadingSession[]>,
  normalizedDailyHistory: Record<string, number>,
  seedPrefix = ''
): {
  minutes: number;
  sessionsCount: number;
  pages: number;
  bookTitles: string[];
} {
  const daySessions = (sessionsByDate.get(dateIso) || []).filter(
    (s) => sanitizeSessionMinutes(s.minutes) > 0
  );
  const sessionMinutesInDay = daySessions.reduce(
    (sum, s) => sum + sanitizeSessionMinutes(s.minutes),
    0
  );
  const historyMinutesInDay = sanitizeDailyHistoryMinutes(normalizedDailyHistory[dateIso] || 0);
  const minutes = Math.max(sessionMinutesInDay, historyMinutesInDay);
  const sessionsCount =
    daySessions.length > 0 ? daySessions.length : historyMinutesInDay > 0 ? 1 : 0;

  const sessionPages = daySessions.reduce(
    (sum, s) => sum + sanitizeSessionPages(s.pagesRead, sanitizeSessionMinutes(s.minutes)),
    0
  );
  const pages =
    sessionPages > 0
      ? sessionPages
      : minutes > 0
      ? sanitizeSessionPages(0, minutes, `${seedPrefix}${dateIso}`)
      : 0;

  const bookTitles = Array.from(
    new Set(
      daySessions
        .map((s) => toSafeStr(s.bookTitle))
        .filter((t) => isMeaningfulBookTitle(t))
    )
  );

  return {
    minutes,
    sessionsCount,
    pages,
    bookTitles,
  };
}

function groupSessionsByVietnamDate(
  sessions: NormalizedReadingSession[]
): Map<string, NormalizedReadingSession[]> {
  const map = new Map<string, NormalizedReadingSession[]>();
  if (!Array.isArray(sessions)) return map;
  for (const s of sessions) {
    if (!s || typeof s !== 'object') continue;
    const cleanMins = sanitizeSessionMinutes(s.minutes);
    if (cleanMins <= 0) continue;
    const dKey = normalizeToVietnamDateIso(s.dateIso, s.timestampMs, '');
    if (!dKey) continue;
    const arr = map.get(dKey);
    if (arr) {
      arr.push(s);
    } else {
      map.set(dKey, [s]);
    }
  }
  return map;
}

export function buildContinuous7DaysSeries(
  sessions: NormalizedReadingSession[],
  referenceDate: Date = new Date(),
  dailyHistory?: Record<string, number>
): DailyReadingDataPoint[] {
  const result: DailyReadingDataPoint[] = [];
  const baseDateIso = getVietnamDateKey(referenceDate);
  const sessionsByDate = groupSessionsByVietnamDate(sessions);
  const normalizedHistory = buildNormalizedDailyHistoryMap(dailyHistory);

  for (let i = 6; i >= 0; i--) {
    const dateIso = shiftVietnamDateKey(baseDateIso, -i);
    const { label, shortDate, fullDateLabel } = formatDayChartLabel(dateIso);
    const agg = computeSingleDayAggregateForUser(dateIso, sessionsByDate, normalizedHistory);

    result.push({
      dateIso,
      label,
      shortDate,
      fullDateLabel,
      minutes: agg.minutes,
      pages: agg.pages,
      booksCount: agg.bookTitles.length || (agg.minutes > 0 ? 1 : 0),
      sessions: agg.sessionsCount,
      sessionsCount: agg.sessionsCount,
      bookTitles: agg.bookTitles,
    });
  }

  return result;
}

export function buildContinuous4WeeksSeries(
  sessions: NormalizedReadingSession[],
  referenceDate: Date = new Date(),
  dailyHistory?: Record<string, number>
): WeeklyReadingDataPoint[] {
  const result: WeeklyReadingDataPoint[] = [];
  const baseDateIso = getVietnamDateKey(referenceDate);
  const sessionsByDate = groupSessionsByVietnamDate(sessions);
  const normalizedHistory = buildNormalizedDailyHistoryMap(dailyHistory);

  for (let w = 3; w >= 0; w--) {
    const endDateIso = shiftVietnamDateKey(baseDateIso, -w * 7);
    const startDateIso = shiftVietnamDateKey(endDateIso, -6);

    const [, sMonth, sDay] = startDateIso.split('-');
    const [, eMonth, eDay] = endDateIso.split('-');
    const startShort = `${sDay}/${sMonth}`;
    const endShort = `${eDay}/${eMonth}`;

    let weekMinutes = 0;
    let weekPages = 0;
    let weekSessions = 0;
    const weekBookTitlesSet = new Set<string>();

    for (let offset = 0; offset < 7; offset++) {
      const dayIso = shiftVietnamDateKey(startDateIso, offset);
      const dayAgg = computeSingleDayAggregateForUser(dayIso, sessionsByDate, normalizedHistory);
      weekMinutes += dayAgg.minutes;
      weekPages += dayAgg.pages;
      weekSessions += dayAgg.sessionsCount;
      dayAgg.bookTitles.forEach((t) => weekBookTitlesSet.add(t));
    }

    const uniqueBooks = Array.from(weekBookTitlesSet);
    const weekIndex = 4 - w;
    const weekLabel = w === 0 ? 'Tuần này' : `Tuần ${weekIndex}`;
    result.push({
      weekKey: weekLabel,
      label: `${weekLabel} (${startShort}-${endShort})`,
      dateRangeLabel: `${startShort} - ${endShort}`,
      startDateIso,
      endDateIso,
      minutes: weekMinutes,
      pages: weekPages,
      booksCount: uniqueBooks.length || (weekMinutes > 0 ? 1 : 0),
      sessions: weekSessions,
      sessionsCount: weekSessions,
      bookTitles: uniqueBooks,
    });
  }

  return result;
}

/**
 * Tổng hợp dữ liệu Biểu đồ Toàn hệ thống (7 ngày gần nhất & 4 tuần gần nhất theo múi giờ Việt Nam UTC+7)
 * trực tiếp từ danh sách hồ sơ học sinh ĐÃ HỢP NHẤT sau `aggregateUserReadingAnalytics`.
 *
 * Quy tắc tính trên từng học sinh & từng ngày `dateIso` ("YYYY-MM-DD"):
 * - `sessionMinutesInDay` = tổng `minutes` các phiên đọc hợp lệ thuộc ngày đó
 *   (gồm `reading_sessions`, `paper_reading_sessions`, nhật ký, quiz & phiên khôi phục).
 * - `historyMinutesInDay` = số phút của ngày đó trong `mergedDailyHistory[dateIso]`
 *   (đã gộp `users.dailyHistory` & `readingStats.readingHistoryByDate`).
 * - Phút đóng góp = `Math.max(sessionMinutesInDay, historyMinutesInDay)`.
 * - Lượt đọc đóng góp = số phiên hợp lệ trong ngày; nếu số phiên = 0 nhưng `historyMinutesInDay > 0` thì tính tối thiểu 1 lượt.
 */
export function buildSystemReadingChartSeries(
  readerProfiles: ReaderAnalyticsProfile[],
  referenceDate: Date = new Date()
): {
  dailySeries7Days: DailyReadingDataPoint[];
  weeklySeries4Weeks: WeeklyReadingDataPoint[];
  totalMinutes7Days: number;
  totalSessions7Days: number;
  totalPages7Days: number;
} {
  const baseDateIso = getVietnamDateKey(referenceDate);
  const yesterdayIso = shiftVietnamDateKey(baseDateIso, -1);
  const safeProfiles = Array.isArray(readerProfiles) ? readerProfiles : [];

  // Chuẩn bị chỉ mục sessions + dailyHistory đã chuẩn hóa cho từng học sinh
  const indexedProfiles = safeProfiles.map((profile) => {
    const sessionsByDate = groupSessionsByVietnamDate(profile?.rawSessions || []);
    const normalizedHistory = buildNormalizedDailyHistoryMap(profile?.dailyHistory);

    // Đảm bảo phút hôm nay của học sinh không bị bỏ sót khỏi ngày hôm nay
    const minutesToday = sanitizeDailyHistoryMinutes(profile?.minutesToday || 0);
    if (minutesToday > 0) {
      normalizedHistory[baseDateIso] = Math.max(normalizedHistory[baseDateIso] || 0, minutesToday);
    }

    // Đảm bảo học sinh có chuỗi đang chạy hôm nay/hôm qua thì phút của học sinh đó luôn xuất hiện trên cột ngày tương ứng
    const activeStreak = Math.max(
      0,
      Number(profile?.currentStreak) || 0,
      Number(profile?.streakDays) || 0
    );
    const totalMins = Math.max(0, Number(profile?.totalMinutes) || 0);
    if (activeStreak > 0 && totalMins > 0) {
      const todayHasData =
        (normalizedHistory[baseDateIso] || 0) > 0 ||
        (sessionsByDate.get(baseDateIso)?.length || 0) > 0;
      const yesterdayHasData =
        (normalizedHistory[yesterdayIso] || 0) > 0 ||
        (sessionsByDate.get(yesterdayIso)?.length || 0) > 0;

      if (!todayHasData && !yesterdayHasData) {
        const lastIso = normalizeToVietnamDateIso(profile?.lastActiveIso, undefined, '');
        const targetDay =
          lastIso === baseDateIso || lastIso === yesterdayIso
            ? lastIso
            : minutesToday > 0
            ? baseDateIso
            : yesterdayIso;
        const fallbackDayMins = Math.max(
          1,
          Math.min(totalMins, minutesToday > 0 && targetDay === baseDateIso ? minutesToday : Math.min(15, totalMins))
        );
        normalizedHistory[targetDay] = Math.max(normalizedHistory[targetDay] || 0, fallbackDayMins);
      }
    }

    return {
      uid: toSafeStr(profile?.uid) || 'reader',
      sessionsByDate,
      normalizedHistory,
    };
  });

  // Tính gom toàn hệ thống cho 1 ngày bất kỳ (cached trong 28 ngày để 7 ngày & 4 tuần dùng đúng 1 nguồn số liệu)
  const dayCache = new Map<
    string,
    {
      minutes: number;
      sessions: number;
      pages: number;
      booksCount: number;
      bookTitles: string[];
    }
  >();

  const getSystemDayAggregate = (dateIso: string) => {
    const cached = dayCache.get(dateIso);
    if (cached) return cached;

    let totalMinutes = 0;
    let totalSessions = 0;
    let totalPages = 0;
    const bookTitlesSet = new Set<string>();
    let fallbackReaderBooks = 0;

    for (const student of indexedProfiles) {
      const contrib = computeSingleDayAggregateForUser(
        dateIso,
        student.sessionsByDate,
        student.normalizedHistory,
        `${student.uid}-`
      );
      if (contrib.minutes <= 0 && contrib.sessionsCount <= 0) continue;

      totalMinutes += contrib.minutes;
      totalSessions += contrib.sessionsCount;
      totalPages += contrib.pages;
      if (contrib.bookTitles.length > 0) {
        contrib.bookTitles.forEach((t) => bookTitlesSet.add(t));
      } else if (contrib.minutes > 0) {
        fallbackReaderBooks += 1;
      }
    }

    const bookTitles = Array.from(bookTitlesSet);
    const booksCount = bookTitles.length + (bookTitles.length === 0 ? fallbackReaderBooks : 0);
    const computed = {
      minutes: totalMinutes,
      sessions: totalSessions,
      pages: totalPages,
      booksCount: booksCount || (totalMinutes > 0 ? 1 : 0),
      bookTitles,
    };
    dayCache.set(dateIso, computed);
    return computed;
  };

  // 1. Biểu đồ 7 ngày gần nhất (theo múi giờ Việt Nam UTC+7)
  const dailySeries7Days: DailyReadingDataPoint[] = [];
  for (let i = 6; i >= 0; i--) {
    const dateIso = shiftVietnamDateKey(baseDateIso, -i);
    const { label, shortDate, fullDateLabel } = formatDayChartLabel(dateIso);
    const dayAgg = getSystemDayAggregate(dateIso);

    dailySeries7Days.push({
      dateIso,
      label,
      shortDate,
      fullDateLabel,
      minutes: dayAgg.minutes,
      pages: dayAgg.pages,
      booksCount: dayAgg.booksCount,
      sessions: dayAgg.sessions,
      sessionsCount: dayAgg.sessions,
      bookTitles: dayAgg.bookTitles,
    });
  }

  // 2. Biểu đồ 4 tuần gần nhất (mỗi tuần = tổng chính xác 7 ngày tương ứng, Tuần này khớp 100% với 7 ngày gần nhất)
  const weeklySeries4Weeks: WeeklyReadingDataPoint[] = [];
  for (let w = 3; w >= 0; w--) {
    const endDateIso = shiftVietnamDateKey(baseDateIso, -w * 7);
    const startDateIso = shiftVietnamDateKey(endDateIso, -6);

    const [, sMonth, sDay] = startDateIso.split('-');
    const [, eMonth, eDay] = endDateIso.split('-');
    const startShort = `${sDay}/${sMonth}`;
    const endShort = `${eDay}/${eMonth}`;

    let weekMinutes = 0;
    let weekPages = 0;
    let weekSessions = 0;
    const weekBookTitlesSet = new Set<string>();

    for (let offset = 0; offset < 7; offset++) {
      const dayIso = shiftVietnamDateKey(startDateIso, offset);
      const dayAgg = getSystemDayAggregate(dayIso);
      weekMinutes += dayAgg.minutes;
      weekPages += dayAgg.pages;
      weekSessions += dayAgg.sessions;
      dayAgg.bookTitles.forEach((t) => weekBookTitlesSet.add(t));
    }

    const uniqueBooks = Array.from(weekBookTitlesSet);
    const weekIndex = 4 - w;
    const weekLabel = w === 0 ? 'Tuần này' : `Tuần ${weekIndex}`;
    weeklySeries4Weeks.push({
      weekKey: weekLabel,
      label: `${weekLabel} (${startShort}-${endShort})`,
      dateRangeLabel: `${startShort} - ${endShort}`,
      startDateIso,
      endDateIso,
      minutes: weekMinutes,
      pages: weekPages,
      booksCount: uniqueBooks.length || (weekMinutes > 0 ? 1 : 0),
      sessions: weekSessions,
      sessionsCount: weekSessions,
      bookTitles: uniqueBooks,
    });
  }

  const totalMinutes7Days = dailySeries7Days.reduce((sum, d) => sum + d.minutes, 0);
  const totalSessions7Days = dailySeries7Days.reduce((sum, d) => sum + d.sessions, 0);
  const totalPages7Days = dailySeries7Days.reduce((sum, d) => sum + d.pages, 0);

  return {
    dailySeries7Days,
    weeklySeries4Weeks,
    totalMinutes7Days,
    totalSessions7Days,
    totalPages7Days,
  };
}

// ============================================================================
// HÀM ĐỐI CHIẾU ĐA KHÓA LINH HOẠT (ALIAS MERGING: EMAIL, CCCD DIGITS, UID/ID)
// ============================================================================

export function doesRecordMatchUser(
  record: {
    id?: string;
    uid?: string;
    userEmail?: string;
    userName?: string;
    cccdNumber?: string;
  },
  targetUser: {
    uid: string;
    aliasUids?: string[];
    aliasNames?: string[];
    aliasEmails?: string[];
    aliasCccds?: string[];
    userEmail?: string;
    userName?: string;
    cccdNumber?: string;
  },
  assignmentsMap?: AdminSessionAssignmentMap
): boolean {
  if (record.id && assignmentsMap) {
    const assigned =
      assignmentsMap[record.id] ||
      assignmentsMap[`global-${record.id}`] ||
      assignmentsMap[`paper-${record.id}`];
    if (assigned) {
      const targetAllUids = [targetUser.uid, ...(targetUser.aliasUids || [])];
      if (targetAllUids.includes(assigned.targetUid)) return true;
      if (
        assigned.targetEmail &&
        targetUser.userEmail &&
        normalizeEmailKey(assigned.targetEmail) === normalizeEmailKey(targetUser.userEmail)
      ) {
        return true;
      }
      return false;
    }
  }

  const isTargetPrimaryAdmin = isPrimaryAdminAccount({
    email: targetUser.userEmail,
    name: targetUser.userName,
    uid: targetUser.uid,
  });

  const recUid = !isPlaceholderOrGuestUid(record.uid) ? toSafeStr(record.uid) : '';
  const recId = !isPlaceholderOrGuestUid(record.id) ? toSafeStr(record.id) : '';
  const rawRecEmail = normalizeEmailKey(record.userEmail);
  const recEmail =
    !isTargetPrimaryAdmin && rawRecEmail === 'doanthanhsang26@gmail.com' ? '' : rawRecEmail;
  const recEmailPrefix = recEmail ? extractEmailPrefix(recEmail) : '';
  const recCccd =
    normalizeCccdKey(record.cccdNumber) ||
    extractEmbeddedCccdFromId(recUid) ||
    extractEmbeddedCccdFromId(recId);
  const recName = normalizeNameKey(record.userName);
  const recNameNoAccent = normalizeNameNoAccent(record.userName);
  const recHandle = normalizeUsernameHandle(record.userName);

  const targetUid = !isPlaceholderOrGuestUid(targetUser.uid) ? toSafeStr(targetUser.uid) : '';
  const targetAliases = (Array.isArray(targetUser.aliasUids) ? targetUser.aliasUids : [])
    .map((u) => toSafeStr(u))
    .filter((u) => u && !isPlaceholderOrGuestUid(u));
  const allTargetUidsSet = new Set<string>(
    [targetUid, ...targetAliases].filter(Boolean)
  );
  const allTargetEmailsSet = new Set<string>(
    [
      normalizeEmailKey(targetUser.userEmail),
      ...((Array.isArray(targetUser.aliasEmails) ? targetUser.aliasEmails : []).map((e) =>
        normalizeEmailKey(e)
      )),
    ].filter((e) => e.length > 3)
  );
  const allTargetCccdsSet = new Set<string>(
    [
      normalizeCccdKey(targetUser.cccdNumber),
      extractEmbeddedCccdFromId(targetUid),
      ...targetAliases.map((a) => extractEmbeddedCccdFromId(a)),
      ...((Array.isArray(targetUser.aliasCccds) ? targetUser.aliasCccds : []).map((c) =>
        normalizeCccdKey(c)
      )),
    ].filter((c) => c.length >= 6)
  );

  // 1. Khớp tuyệt đối theo UID / ID / AliasUids
  if (recUid && allTargetUidsSet.has(recUid)) return true;
  if (recId && allTargetUidsSet.has(recId)) return true;

  // 2. Khớp tuyệt đối theo CCCD (chỉ giữ chữ số, bắt buộc >= 6 chữ số)
  if (recCccd.length >= 6 && allTargetCccdsSet.has(recCccd)) return true;
  if (
    recCccd.length >= 6 &&
    Array.from(allTargetUidsSet).some((u) => toSafeStr(u).toLowerCase().includes(recCccd))
  ) {
    return true;
  }
  if (
    recUid &&
    Array.from(allTargetCccdsSet).some((c) => c.length >= 6 && recUid.toLowerCase().includes(c))
  ) {
    return true;
  }

  // 3. Khớp tuyệt đối theo Email (trim + lowercase, bắt buộc > 3 ký tự)
  if (recEmail.length > 3 && allTargetEmailsSet.has(recEmail)) return true;
  if (recEmail.length > 3) {
    const emailBasedDocId1 = sanitizeFirestoreDocId(`user-${recEmail}`);
    const emailBasedDocId2 = sanitizeFirestoreDocId(`email-${recEmail}`);
    if (
      (emailBasedDocId1 && allTargetUidsSet.has(emailBasedDocId1)) ||
      (emailBasedDocId2 && allTargetUidsSet.has(emailBasedDocId2))
    ) {
      return true;
    }
  }

  const allTargetNames = [targetUser.userName || '', ...(targetUser.aliasNames || [])].filter(
    Boolean
  );
  const targetNormNames = allTargetNames.map((n) => normalizeNameKey(n)).filter(Boolean);
  const targetNoAccentNames = allTargetNames.map((n) => normalizeNameNoAccent(n)).filter(Boolean);
  const targetHandles = allTargetNames.map((n) => normalizeUsernameHandle(n)).filter(Boolean);
  const targetEmailPrefix = extractEmailPrefix(targetUser.userEmail);

  // Nếu cả bản ghi và học sinh mục tiêu đều có họ tên rõ ràng nhưng khác nhau hoàn toàn -> KHÔNG khớp qua fuzzy name
  const hasExplicitDifferentNames =
    Boolean(recNameNoAccent && recNameNoAccent.length >= 4 && targetNoAccentNames.length > 0) &&
    !targetNoAccentNames.some(
      (tName) =>
        tName === recNameNoAccent ||
        (tName.length >= 4 &&
          (tName.includes(recNameNoAccent) || recNameNoAccent.includes(tName)))
    );

  if (hasExplicitDifferentNames) {
    return false;
  }

  // Nếu bản ghi đã có recUid rõ ràng của học sinh khác (và không khớp email hay CCCD ở trên) -> KHÔNG gán chéo qua tên
  if (recUid && targetUid && !allTargetUidsSet.has(recUid)) {
    if (recNameNoAccent && targetNoAccentNames.includes(recNameNoAccent)) return true;
    return false;
  }

  if (recEmailPrefix && recEmailPrefix.length >= 4) {
    if (targetEmailPrefix && recEmailPrefix === targetEmailPrefix) return true;
    if (targetHandles.includes(recEmailPrefix)) return true;
    if (targetNormNames.includes(recEmailPrefix)) return true;
    if (targetUid.toLowerCase() === recEmailPrefix) return true;
  }
  if (targetEmailPrefix && targetEmailPrefix.length >= 4) {
    if (recHandle && recHandle === targetEmailPrefix) return true;
    if (recName && recName === targetEmailPrefix) return true;
    if (recUid && recUid.toLowerCase() === targetEmailPrefix) return true;
  }

  if (recName) {
    const targetEmail = normalizeEmailKey(targetUser.userEmail);
    const emailConflict = recEmail && targetEmail && !allTargetEmailsSet.has(recEmail);
    if (!emailConflict) {
      if (targetNormNames.includes(recName)) return true;
      if (recNameNoAccent && targetNoAccentNames.includes(recNameNoAccent)) return true;
      if (recHandle && recHandle.length >= 4 && targetHandles.includes(recHandle)) return true;
    }
  }

  return false;
}

/**
 * Tổng hợp dữ liệu thực tế cho từng độc giả:
 * - Gộp toàn bộ dailyHistory, readingHistoryByDate, sessions từ tất cả alias IDs/Email/CCCD của học sinh.
 * - Nếu có adminOverride hợp lệ: tính totalMinutes = adminOverride.totalMinutes + (tổng phút các phiên đọc có timestampMs > adminOverride.updatedAt).
 */
export function aggregateUserReadingAnalytics(params: {
  uid: string;
  aliasUids?: string[];
  aliasNames?: string[];
  aliasEmails?: string[];
  aliasCccds?: string[];
  userName?: string;
  name?: string;
  userEmail?: string;
  email?: string;
  role?: 'admin' | 'reader' | 'student';
  className?: string;
  school?: string;
  cccdNumber?: string;
  avatar?: string;
  journalEntries?: JournalEntry[];
  paperSessions?: PaperReadingSession[];
  readingStats?: ReadingStats | null;
  books?: Book[];
  personalBookshelf?: Book[];
  readingProgressDocs?: any[];
  challenges?: ReadingChallenge[];
  globalSessions?: GlobalReadingSessionEntry[];
  quizHistory?: any[];
  lastKnownDateIso?: string;
  assignmentsMap?: AdminSessionAssignmentMap;
  firestoreUserTotalMinutes?: number;
  firestoreUserTotalPages?: number;
  dailyHistory?: Record<string, number>;
  readingHistoryByDate?: Record<string, { minutes: number; pages: number }>;
  manualStreakBase?: ManualStreakBase | null;
  adminOverride?: AdminProfileOverrideMetadata | null;
  adminManagedState?: AdminManagedStudentProfileState | null;
}): ReaderAnalyticsProfile {
  const {
    uid,
    aliasUids = [],
    aliasNames = [],
    aliasEmails = [],
    aliasCccds = [],
    role = 'reader',
    className,
    school,
    cccdNumber,
    avatar,
    journalEntries = [],
    paperSessions = [],
    books = [],
    personalBookshelf = [],
    readingProgressDocs = [],
    challenges = [],
    globalSessions,
    quizHistory = [],
    lastKnownDateIso,
    assignmentsMap = loadAdminSessionAssignments(),
  } = params;

  const safeUid = toSafeStr(uid);
  const userName = toSafeStr(params.userName) || toSafeStr(params.name) || 'Độc giả READ+';
  const userEmail = toSafeStr(params.userEmail) || toSafeStr(params.email);
  const isAdminAccount = isPrimaryAdminAccount({ email: userEmail, name: userName, uid: safeUid });

  // Ngày chuẩn theo múi giờ Việt Nam Asia/Ho_Chi_Minh (UTC+7)
  const todayIso = getVietnamDateKey();
  const historicalFallbackDateIso =
    lastKnownDateIso &&
    isExplicitValidDateString(lastKnownDateIso) &&
    normalizeToDateIso(lastKnownDateIso) !== todayIso
      ? normalizeToDateIso(lastKnownDateIso)
      : shiftVietnamDateKey(todayIso, -4);

  const safeJournalEntries = Array.isArray(journalEntries)
    ? journalEntries.filter((j) => j && !isSampleMockEntry(j))
    : [];
  const safePaperSessions = Array.isArray(paperSessions) ? paperSessions : [];
  const safeBooks = Array.isArray(books) ? books : [];
  const safePersonalBookshelf = Array.isArray(personalBookshelf) ? personalBookshelf : [];
  const safeReadingProgressDocs = Array.isArray(readingProgressDocs) ? readingProgressDocs : [];
  const safeChallenges = Array.isArray(challenges) ? challenges : [];
  const safeGlobalSessions = Array.isArray(globalSessions) ? globalSessions : [];
  const safeQuizHistory = Array.isArray(quizHistory) ? quizHistory : [];

  const sessionsMap = new Map<string, NormalizedReadingSession>();
  const bookMap = new Map<string, BookReadRecord>();
  const loanMap = new Map<string, LoanBookRecord>();
  const quizItemsMap = new Map<string, QuizVerificationItem>();

  const targetIdentity = {
    uid,
    aliasUids,
    aliasNames,
    aliasEmails,
    aliasCccds,
    userEmail,
    userName,
    cccdNumber,
  };

  // ==========================================================================
  // NGUỒN 1A: Phiên đọc sách giấy có minh chứng Camera & Xác minh AI
  // ==========================================================================
  safePaperSessions.forEach((ps) => {
    if (!ps || typeof ps !== 'object') return;
    const isMatched = doesRecordMatchUser(
      {
        id: ps.id,
        uid: (ps as any).uid,
        userEmail: ps.studentEmail,
        userName: ps.studentName,
        cccdNumber: (ps as any).cccdNumber,
      },
      targetIdentity,
      assignmentsMap
    );

    if (!isMatched) return;

    const rawDate = ps.readingDate || ps.completedAt;
    const dateIso = normalizeToVietnamDateIso(
      rawDate,
      ps.updatedAtMs || (ps as any).timestampMs || (ps as any).createdAt,
      historicalFallbackDateIso
    );
    const displayDate = formatIsoToVnDate(dateIso);
    const cleanMins = sanitizeSessionMinutes(ps.durationMinutes);
    const minutes = cleanMins > 0 ? cleanMins : 15;
    const rawPages =
      Number(ps.pagesReadCount) ||
      (ps.toPage && ps.fromPage ? Math.max(1, ps.toPage - ps.fromPage + 1) : 0);
    const pagesRead = sanitizeSessionPages(rawPages, minutes);
    const safePsBookTitle = toSafeStr(ps.bookTitle) || 'Sách giấy thư viện';
    const safePsAuthor = toSafeStr(ps.author) || 'Tác giả';
    const safePsStudentName = toSafeStr(ps.studentName) || userName;
    const safePsStudentEmail = toSafeStr(ps.studentEmail) || userEmail;
    const safePsId = toSafeStr(ps.id) || `anon-${Date.now()}`;
    const sessionId = `paper-${safePsId}`;

    sessionsMap.set(sessionId, {
      id: sessionId,
      uid,
      userName: safePsStudentName,
      userEmail: safePsStudentEmail,
      cccdNumber,
      studentClass: toSafeStr(ps.studentClass) || className,
      dateIso,
      displayDate,
      timestampMs: ps.updatedAtMs || new Date(ps.completedAt || Date.now()).getTime(),
      bookId: ps.bookId,
      bookTitle: safePsBookTitle,
      author: safePsAuthor,
      minutes,
      pagesRead,
      source: 'paper_camera',
      verificationScore: ps.verificationScore,
      libraryCode: ps.libraryBookCode,
      evidenceUrl: ps.pageSnapshotDataUrl || ps.snapshotDataUrl,
      summaryNote: ps.q1Summary,
      reflectionNote: ps.q3Reflection,
      isRealTimeTodaySession: isExplicitValidDateString(rawDate) && dateIso === todayIso,
    });

    const bookKey = safePsBookTitle.toLowerCase();
    const existingBook = bookMap.get(bookKey);
    const newMins = (existingBook?.minutesSpent || 0) + minutes;
    const newPages = (existingBook?.pagesRead || 0) + pagesRead;
    const newLastIso =
      !existingBook || dateIso >= existingBook.lastReadDateIso
        ? dateIso
        : existingBook.lastReadDateIso;

    bookMap.set(bookKey, {
      id: ps.bookId || `book-paper-${bookKey}`,
      title: safePsBookTitle,
      author: safePsAuthor,
      format: ps.libraryBookCode ? 'Thư viện trường' : 'Sách giấy',
      pagesRead: newPages,
      totalPages: Math.max(existingBook?.totalPages || 0, ps.toPage || newPages || 100),
      minutesSpent: newMins,
      totalMinutes: newMins,
      lastReadDateIso: newLastIso,
      lastReadLabel: formatIsoToVnDate(newLastIso),
      lastReadDate: formatIsoToVnDate(newLastIso),
      verificationScore: ps.verificationScore ?? existingBook?.verificationScore,
      libraryCode: ps.libraryBookCode || existingBook?.libraryCode,
    });

    if (ps.libraryBookCode || toSafeStr(ps.bookTitle)) {
      const loanKey = `${toSafeStr(ps.libraryBookCode) || safePsBookTitle}-${dateIso}`;
      loanMap.set(loanKey, {
        bookId: ps.bookId || loanKey,
        title: safePsBookTitle,
        author: safePsAuthor,
        borrowerName: safePsStudentName,
        borrowedAt: displayDate,
        status: ps.verificationPassed ? 'Đã trả / Hoàn thành' : 'Đang mượn',
        libraryCode: ps.libraryBookCode,
        pagesRead,
        verificationScore: ps.verificationScore,
      });
    }

    if (ps.q1Summary || ps.q2Detail || ps.q3Reflection || typeof ps.verificationScore === 'number') {
      quizItemsMap.set(`qv-paper-${ps.id}`, {
        id: `qv-paper-${ps.id}`,
        bookTitle: ps.bookTitle || 'Sách giấy',
        dateLabel: displayDate,
        score: typeof ps.verificationScore === 'number' ? ps.verificationScore : 85,
        maxScore: 100,
        passed: ps.verificationPassed !== false,
        summaryAnswer: ps.q1Summary,
        detailAnswer: ps.q2Detail,
        reflectionAnswer: ps.q3Reflection,
        feedback: ps.verificationFeedback,
        evidenceImageUrl: ps.pageSnapshotDataUrl || ps.snapshotDataUrl,
      });
    }
  });

  // ==========================================================================
  // NGUỒN 1B: Nhật ký đọc sách (`journalEntries` / `readingLogs` / `journalEntriesJson`)
  // ==========================================================================
  if (!isAdminAccount) {
    safeJournalEntries.forEach((je) => {
      if (!je || typeof je !== 'object' || !je.id) return;
      const safeJeTitle = toSafeStr(je.bookTitle);
      if (toSafeStr(je.id).startsWith('j-paper-')) {
        const matchingPaper = Array.from(sessionsMap.values()).some(
          (s) =>
            s.source === 'paper_camera' &&
            toSafeStr(s.bookTitle).toLowerCase() === safeJeTitle.toLowerCase() &&
            s.dateIso === normalizeToDateIso(je.readingDate || je.createdAt, historicalFallbackDateIso)
        );
        if (matchingPaper) return;
      }

      const rawDate = je.readingDate || je.createdAt;
      const dateIso = normalizeToVietnamDateIso(
        rawDate,
        (je as any).timestampMs || (je as any).updatedAtMs,
        historicalFallbackDateIso
      );
      const displayDate = formatIsoToVnDate(dateIso);
      const explicitMinutes = sanitizeSessionMinutes(
        Number(je.readingMinutes) ||
          Number((je as any).minutes) ||
          Number((je as any).duration) ||
          Number((je as any).timeSpent) ||
          (je.durationSeconds ? Math.max(1, Math.round(je.durationSeconds / 60)) : 0)
      );

      const minutes = explicitMinutes > 0 ? explicitMinutes : 10;
      const rawPages =
        je.fromPage && je.toPage && je.toPage >= je.fromPage
          ? je.toPage - je.fromPage + 1
          : 0;
      const pagesRead = sanitizeSessionPages(rawPages, minutes);

      const bookTitleClean = safeJeTitle || 'Sách nhật ký';
      const sessionId = `journal-${toSafeStr(je.id)}`;
      sessionsMap.set(sessionId, {
        id: sessionId,
        uid,
        userName,
        userEmail,
        cccdNumber,
        studentClass: className,
        dateIso,
        displayDate,
        timestampMs: new Date(dateIso).getTime(),
        bookId: je.bookId,
        bookTitle: bookTitleClean,
        author: je.author || 'Tác giả',
        minutes,
        pagesRead,
        source: je.readingFormat === 'Sách giấy' ? 'paper_camera' : 'journal',
        verificationScore: je.verificationScore,
        libraryCode: je.libraryBookCode,
        evidenceUrl: je.evidenceImageUrl,
        summaryNote: je.impressiveDetail || je.q1Summary || je.quote,
        reflectionNote: je.lessonLearned || je.q3Reflection || je.note,
        isRealTimeTodaySession: isExplicitValidDateString(rawDate) && dateIso === todayIso,
      });

      if (bookTitleClean && bookTitleClean !== 'Sách đọc') {
        const bookKey = bookTitleClean.toLowerCase();
        const existingBook = bookMap.get(bookKey);
        const newMins = (existingBook?.minutesSpent || 0) + minutes;
        const newPages = (existingBook?.pagesRead || 0) + pagesRead;
        const newLastIso =
          !existingBook || dateIso >= existingBook.lastReadDateIso
            ? dateIso
            : existingBook.lastReadDateIso;

        bookMap.set(bookKey, {
          id: je.bookId || `book-journal-${bookKey}`,
          title: bookTitleClean,
          author: je.author || 'Tác giả',
          format:
            je.readingFormat === 'Sách giấy'
              ? 'Sách giấy'
              : je.libraryBookCode
              ? 'Thư viện trường'
              : 'Ebook',
          pagesRead: newPages,
          totalPages: Math.max(existingBook?.totalPages || 0, je.toPage || newPages || 50),
          minutesSpent: newMins,
          totalMinutes: newMins,
          lastReadDateIso: newLastIso,
          lastReadLabel: formatIsoToVnDate(newLastIso),
          lastReadDate: formatIsoToVnDate(newLastIso),
          verificationScore: je.verificationScore ?? existingBook?.verificationScore,
          libraryCode: je.libraryBookCode || existingBook?.libraryCode,
        });
      }

      if (
        typeof je.verificationScore === 'number' ||
        je.impressiveDetail ||
        je.lessonLearned ||
        je.q1Summary ||
        je.q3Reflection
      ) {
        quizItemsMap.set(`qv-journal-${je.id}`, {
          id: `qv-journal-${je.id}`,
          bookTitle: bookTitleClean,
          dateLabel: displayDate,
          score: typeof je.verificationScore === 'number' ? je.verificationScore : 85,
          maxScore: 100,
          passed: true,
          summaryAnswer: je.impressiveDetail || je.q1Summary || je.quote,
          detailAnswer: je.q2Detail,
          reflectionAnswer: je.lessonLearned || je.q3Reflection || je.note,
          evidenceImageUrl: je.evidenceImageUrl,
        });
      }
    });
  }

  // ==========================================================================
  // NGUỒN 1C: Phiên đọc sách hợp lệ từ Global Database (`/reading_sessions` + Server)
  //           (Loại bỏ hoàn toàn mọi bản ghi có minutes >= 300 hoặc 36000)
  // ==========================================================================
  safeGlobalSessions.forEach((gs) => {
    if (!gs || typeof gs !== 'object') return;
    const isMatched = doesRecordMatchUser(
      {
        id: gs.id,
        uid: gs.uid,
        userEmail: gs.userEmail,
        userName: gs.userName,
        cccdNumber: gs.cccdNumber,
      },
      targetIdentity,
      assignmentsMap
    );
    if (!isMatched) return;

    if (isAdminAccount && !assignmentsMap[gs.id]) {
      return;
    }

    const rawMinutes =
      Number(gs.minutes) ||
      Number((gs as any).readingTime) ||
      Number((gs as any).duration) ||
      Number((gs as any).timeSpent) ||
      0;

    // Loại bỏ triệt để bản ghi rác >= 300 hoặc 36000 phút
    const cleanMinutes = sanitizeSessionMinutes(rawMinutes);
    const isQuiz = gs.source === 'quiz';
    const minutes = cleanMinutes > 0 ? cleanMinutes : isQuiz && !isAdminAccount ? 10 : 0;

    if (minutes <= 0) return;

    const rawTitle = toSafeStr(gs.bookTitle);
    const isGenericTimerTitle =
      !rawTitle ||
      rawTitle === 'Đọc sách trực tuyến trên READ+' ||
      rawTitle === 'Phiên đọc sách trực tuyến' ||
      rawTitle === 'Phiên đọc sách';

    const pagesRead = sanitizeSessionPages(gs.pagesRead, minutes);
    const dateIso = normalizeToVietnamDateIso(
      gs.dateIso || (gs as any).readingDate || (gs as any).date,
      gs.timestampMs || (gs as any).createdAt || (gs as any).updatedAt,
      historicalFallbackDateIso
    );
    const displayDate = formatIsoToVnDate(dateIso);
    const sessionId = `global-${gs.id}`;
    const effectiveBookTitle = isGenericTimerTitle
      ? isQuiz
        ? 'Bài kiểm tra đọc hiểu'
        : 'Đọc sách trực tuyến trên READ+'
      : rawTitle;

    if (!sessionsMap.has(sessionId)) {
      sessionsMap.set(sessionId, {
        id: sessionId,
        uid,
        userName: gs.userName || userName,
        userEmail: gs.userEmail || userEmail,
        cccdNumber: gs.cccdNumber || cccdNumber,
        studentClass: gs.studentClass || className,
        dateIso,
        displayDate,
        timestampMs:
          Number(gs.timestampMs) > 0
            ? Number(gs.timestampMs)
            : dateIso
            ? new Date(`${dateIso}T12:00:00+07:00`).getTime()
            : 0,
        bookId: gs.bookId,
        bookTitle: effectiveBookTitle,
        author: gs.author || 'Tác giả',
        minutes,
        pagesRead,
        source: gs.source || 'ebook_timer',
        verificationScore: gs.verificationScore,
        quizScore: gs.quizScore,
        quizTotal: gs.quizTotal,
        isRealTimeTodaySession: isExplicitValidDateString(gs.dateIso) && dateIso === todayIso,
      });
    }

    if (isQuiz || typeof gs.verificationScore === 'number' || typeof gs.quizScore === 'number') {
      const scoreVal =
        typeof gs.verificationScore === 'number'
          ? gs.verificationScore
          : typeof gs.quizScore === 'number' && typeof gs.quizTotal === 'number' && gs.quizTotal > 0
          ? Math.round((gs.quizScore / gs.quizTotal) * 100)
          : 85;
      quizItemsMap.set(`qv-quiz-${gs.id}`, {
        id: `qv-quiz-${gs.id}`,
        bookTitle: effectiveBookTitle,
        dateLabel: displayDate,
        score: scoreVal,
        maxScore: 100,
        passed: scoreVal >= 50,
      });
    }

    const bookKey = effectiveBookTitle.toLowerCase();
    const existingBook = bookMap.get(bookKey);
    const quizLabel =
      typeof gs.quizScore === 'number' && typeof gs.quizTotal === 'number'
        ? `${gs.quizScore}/${gs.quizTotal}`
        : existingBook?.quizScore;
    const newMins = (existingBook?.minutesSpent || 0) + minutes;
    const newPages = (existingBook?.pagesRead || 0) + pagesRead;
    const newLastIso =
      !existingBook || dateIso >= existingBook.lastReadDateIso
        ? dateIso
        : existingBook.lastReadDateIso;

    bookMap.set(bookKey, {
      id: gs.bookId || existingBook?.id || `book-gs-${bookKey}`,
      title: effectiveBookTitle,
      author: gs.author || existingBook?.author || 'Tác giả',
      format: gs.source === 'paper_camera' ? 'Sách giấy' : 'Ebook',
      pagesRead: newPages,
      totalPages: Math.max(existingBook?.totalPages || 0, newPages || 50),
      minutesSpent: newMins,
      totalMinutes: newMins,
      lastReadDateIso: newLastIso,
      lastReadLabel: formatIsoToVnDate(newLastIso),
      lastReadDate: formatIsoToVnDate(newLastIso),
      verificationScore: gs.verificationScore ?? existingBook?.verificationScore,
      quizScore: quizLabel,
    });
  });

  // ==========================================================================
  // NGUỒN 2: Sách mượn thư viện trường (khớp borrowerName với độc giả)
  // (Đã tắt hoàn toàn việc tự sinh phiên đọc ảo từ kệ sách mặc định / progress để tránh nhân bản sách mẫu)
  // ==========================================================================
  safeBooks.forEach((b) => {
    if (!b || typeof b !== 'object') return;
    if (b.isLibraryBook && b.borrowerName) {
      const isBorrowerMatched = doesRecordMatchUser(
        { userName: b.borrowerName },
        targetIdentity,
        assignmentsMap
      );
      if (isBorrowerMatched) {
        const loanKey = `lib-loan-${b.id}`;
        const borrowedDateIso = normalizeToDateIso(b.borrowedAt, historicalFallbackDateIso);
        const borrowedLabel = formatIsoToVnDate(borrowedDateIso);
        loanMap.set(loanKey, {
          bookId: b.id,
          title: b.title || 'Sách thư viện',
          author: b.author || 'Tác giả',
          borrowerName: b.borrowerName,
          borrowedAt: borrowedLabel,
          dueDate: b.dueDate || undefined,
          status: b.status === 'BORROWED' ? 'Đang mượn' : 'Đã trả / Hoàn thành',
          libraryCode: `TV-${String(b.id || '').slice(0, 6).toUpperCase()}`,
        });
      }
    }
  });

  // ==========================================================================
  // NGUỒN 3: Bảng kết quả câu hỏi sau đọc (`quizResults` / `verifications` / `submissions` / `challengesJson`)
  // ==========================================================================
  if (!isAdminAccount) {
    safeQuizHistory.forEach((q, idx) => {
      if (!q || typeof q !== 'object') return;
      const bookTitle = String(q.bookTitle || q.title || 'Bài kiểm tra đọc hiểu Sách').trim();
      const key = bookTitle.toLowerCase();
      const existing = bookMap.get(key);
      const rawDate = q.completedAt || q.dateIso || q.createdAt;
      const dateIso = normalizeToVietnamDateIso(
        rawDate,
        q.timestampMs || q.updatedAtMs,
        historicalFallbackDateIso
      );
      const displayDate = formatIsoToVnDate(dateIso);
      const scorePct =
        typeof q.score === 'number' && typeof q.total === 'number' && q.total > 0
          ? Math.round((q.score / q.total) * 100)
          : typeof q.verificationScore === 'number'
          ? q.verificationScore
          : typeof q.score === 'number'
          ? q.score
          : 85;
      const cleanQuizMins = sanitizeSessionMinutes(
        Number(q.readingTime) || Number(q.duration) || Number(q.minutes) || Number(q.timeSpent) || 0
      );
      const quizMinutes = cleanQuizMins > 0 ? cleanQuizMins : 10;
      const quizPages = sanitizeSessionPages(q.pagesRead, quizMinutes);

      if (existing) {
        existing.quizScore =
          typeof q.score === 'number' && typeof q.total === 'number'
            ? `${q.score}/${q.total}`
            : existing.quizScore || `${scorePct}%`;
        if (scorePct !== undefined && existing.verificationScore === undefined) {
          existing.verificationScore = scorePct;
        }
        if (existing.minutesSpent <= 0) {
          existing.minutesSpent = quizMinutes;
          existing.totalMinutes = quizMinutes;
        }
      } else {
        bookMap.set(key, {
          id: q.bookId || `book-quiz-${key}`,
          title: bookTitle,
          author: q.author || 'Tác giả',
          format: 'Ebook',
          pagesRead: quizPages,
          totalPages: 50,
          minutesSpent: quizMinutes,
          totalMinutes: quizMinutes,
          lastReadDateIso: dateIso,
          lastReadLabel: displayDate,
          lastReadDate: displayDate,
          verificationScore: scorePct,
          quizScore:
            typeof q.score === 'number' && typeof q.total === 'number'
              ? `${q.score}/${q.total}`
              : `${scorePct}%`,
        });

        const sessionId = `quiz-hist-${q.id || idx}`;
        if (!sessionsMap.has(sessionId)) {
          sessionsMap.set(sessionId, {
            id: sessionId,
            uid,
            userName,
            userEmail,
            cccdNumber,
            studentClass: className,
            dateIso,
            displayDate,
            timestampMs: new Date(dateIso).getTime(),
            bookId: q.bookId,
            bookTitle,
            author: q.author || 'Tác giả',
            minutes: quizMinutes,
            pagesRead: quizPages,
            source: 'quiz',
            verificationScore: scorePct,
            isRealTimeTodaySession: isExplicitValidDateString(rawDate) && dateIso === todayIso,
          });
        }
      }

      const qvId = `qv-hist-${q.id || idx}`;
      quizItemsMap.set(qvId, {
        id: qvId,
        bookTitle,
        dateLabel: displayDate,
        score: scorePct,
        maxScore: 100,
        passed: scorePct >= 50,
        summaryAnswer: q.summaryAnswer || q.q1Summary,
        detailAnswer: q.detailAnswer || q.q2Detail,
        reflectionAnswer: q.reflectionAnswer || q.q3Reflection,
      });
    });
    // TUYỆT ĐỐI KHÔNG tự tạo thêm bài quiz ảo từ challengeQuiz ('c-3') với điểm 90% cứng!
  }

  // ==========================================================================
  // NGUỒN 4: ÁP DỤNG CHỈNH SỬA HỒ SƠ CỦA ADMIN (THÊM / SỬA / XÓA PHIÊN ĐỌC RIÊNG BIỆT)
  // ==========================================================================
  const adminManagedState =
    params.adminManagedState || loadAdminManagedStudentState(uid, aliasUids);
  const deletedSessionIdsSet = new Set(adminManagedState.deletedSessionIds);
  const deletedBooksSet = new Set(
    adminManagedState.deletedBookTitles.map((t) => String(t || '').trim().toLowerCase())
  );

  // Thêm các phiên đọc do Admin bổ sung riêng cho học sinh này
  adminManagedState.addedSessions.forEach((customSess) => {
    if (!customSess || !customSess.id || deletedSessionIdsSet.has(customSess.id)) return;
    const cleanTitle = String(customSess.bookTitle || 'Sách đọc trên READ+').trim();
    if (deletedBooksSet.has(cleanTitle.toLowerCase())) return;
    const cleanMins = sanitizeSessionMinutes(customSess.minutes);
    if (cleanMins <= 0) return;
    const dateIso = normalizeToDateIso(customSess.dateIso, todayIso);
    const displayDate = formatIsoToVnDate(dateIso);
    const cleanPages = sanitizeSessionPages(
      customSess.pagesRead,
      cleanMins,
      `${uid}-${cleanTitle}-${dateIso}-${customSess.id}`
    );

    sessionsMap.set(customSess.id, {
      id: customSess.id,
      uid,
      userName,
      userEmail,
      cccdNumber,
      studentClass: className,
      dateIso,
      displayDate,
      timestampMs: new Date(dateIso).getTime() + 1000,
      bookId: customSess.bookId || `custom-book-${cleanTitle.toLowerCase()}`,
      bookTitle: cleanTitle,
      author: customSess.author || 'Tác giả',
      minutes: cleanMins,
      pagesRead: cleanPages,
      source: customSess.format === 'Sách giấy' || customSess.format === 'Thư viện trường'
        ? 'paper_camera'
        : 'ebook_timer',
      verificationScore: customSess.verificationScore,
      libraryCode:
        customSess.format === 'Thư viện trường'
          ? `TV-${computeDeterministicSeedHash(cleanTitle).toString(36).slice(0, 5).toUpperCase()}`
          : undefined,
      summaryNote: customSess.summaryNote,
      isRealTimeTodaySession: dateIso === todayIso,
    });

    if (typeof customSess.verificationScore === 'number' && customSess.verificationScore > 0) {
      quizItemsMap.set(`qv-custom-${customSess.id}`, {
        id: `qv-custom-${customSess.id}`,
        bookTitle: cleanTitle,
        dateLabel: displayDate,
        score: Math.min(100, Math.max(10, Math.round(customSess.verificationScore))),
        maxScore: 100,
        passed: customSess.verificationScore >= 50,
        summaryNote: customSess.summaryNote,
      } as any);
    }
  });

  // Lọc bỏ các phiên đọc đã bị Admin xóa và áp dụng các chỉnh sửa trên từng phiên đọc
  const rawFilteredSessions: NormalizedReadingSession[] = [];
  sessionsMap.forEach((sess, sessKey) => {
    if (deletedSessionIdsSet.has(sessKey) || deletedSessionIdsSet.has(sess.id)) {
      return;
    }
    const editOverride =
      adminManagedState.editedSessionsMap[sess.id] ||
      adminManagedState.editedSessionsMap[sessKey];

    const effectiveTitle = String(
      editOverride?.bookTitle || sess.bookTitle || 'Sách đọc trên READ+'
    ).trim();
    if (!effectiveTitle || deletedBooksSet.has(effectiveTitle.toLowerCase())) {
      return;
    }

    const effectiveAuthor = String(editOverride?.author || sess.author || 'Tác giả').trim();
    const effectiveDateIso = editOverride?.dateIso
      ? normalizeToDateIso(editOverride.dateIso, sess.dateIso)
      : sess.dateIso;
    const effectiveMinutes = sanitizeSessionMinutes(
      editOverride?.minutes !== undefined ? editOverride.minutes : sess.minutes
    );
    if (effectiveMinutes <= 0 || effectiveMinutes >= 300) {
      return;
    }

    const seedForPages = `${uid}-${effectiveTitle}-${effectiveDateIso}-${sess.id}`;
    // Nếu Admin sửa trực tiếp số trang (và khác số phút), giữ số trang Admin nhập; ngược lại tính tốc độ đọc tự nhiên 0.65-1.15
    let effectivePages: number;
    if (
      editOverride?.pagesRead !== undefined &&
      editOverride.pagesRead > 0 &&
      editOverride.pagesRead !== effectiveMinutes
    ) {
      effectivePages = Math.max(1, Math.min(250, Math.round(editOverride.pagesRead)));
    } else {
      effectivePages = sanitizeSessionPages(
        editOverride?.pagesRead ?? sess.pagesRead,
        effectiveMinutes,
        seedForPages
      );
    }

    const effectiveScore =
      editOverride?.verificationScore !== undefined
        ? editOverride.verificationScore
        : sess.verificationScore;

    rawFilteredSessions.push({
      ...sess,
      bookTitle: effectiveTitle,
      author: effectiveAuthor,
      dateIso: effectiveDateIso,
      displayDate: formatIsoToVnDate(effectiveDateIso),
      minutes: effectiveMinutes,
      pagesRead: effectivePages,
      verificationScore: effectiveScore,
      libraryCode:
        editOverride?.format === 'Thư viện trường'
          ? sess.libraryCode || `TV-${computeDeterministicSeedHash(effectiveTitle).toString(36).slice(0, 5).toUpperCase()}`
          : sess.libraryCode,
    });
  });

  // Sắp xếp phiên đọc từ mới nhất đến cũ nhất, loại bỏ hoàn toàn các bản ghi tự sinh ảo và lọc trùng theo sessionId
  const sortedCandidateSessions = rawFilteredSessions
    .filter(
      (s) =>
        !s.id.startsWith('auto-b-') &&
        !s.id.startsWith('auto-j-') &&
        !s.id.startsWith('global-auto-') &&
        !s.id.startsWith('prog-') &&
        !s.id.startsWith('shelf-') &&
        !s.id.startsWith('stats-hist-')
    )
    .sort((a, b) => b.timestampMs - a.timestampMs);

  const canonicalizeSessionId = (rawId: string): string =>
    String(rawId || '')
      .trim()
      .replace(/^global-/, '')
      .replace(/^rs-journal-/, '')
      .replace(/^journal-/, '')
      .replace(/^j-paper-/, '')
      .replace(/^paper-/, '');

  // CHỈ lọc trùng các phiên đọc có cùng sessionId (id), hoặc trùng cả (uid/email + bookTitle + minutes) với timestampMs cách nhau dưới 5000ms (chống double-submit mạng).
  // TUYỆT ĐỐI KHÔNG lọc trùng theo (dateIso + bookTitle) để học sinh đọc cùng 1 cuốn sách nhiều lần trong ngày được tính đủ cả số lượt và tổng phút!
  const seenSessionIdSet = new Set<string>();
  const allSessions: NormalizedReadingSession[] = [];

  for (const sess of sortedCandidateSessions) {
    const dKey = getVietnamDateKey(sess.dateIso, '');
    const bKey = String(sess.bookTitle || '')
      .toLowerCase()
      .replace(/\s*\(.*?\)/g, '')
      .trim();
    if (!dKey || !bKey) continue;

    const cleanId = canonicalizeSessionId(String(sess.id || ''));
    if (cleanId && seenSessionIdSet.has(cleanId)) {
      continue;
    }

    const sessTs = Number(sess.timestampMs) || 0;
    const isNetworkDoubleSubmit = allSessions.some((existing) => {
      const existingBKey = String(existing.bookTitle || '')
        .toLowerCase()
        .replace(/\s*\(.*?\)/g, '')
        .trim();
      if (existingBKey !== bKey || existing.minutes !== sess.minutes) {
        return false;
      }
      const existingTs = Number(existing.timestampMs) || 0;
      return sessTs > 0 && existingTs > 0 && Math.abs(sessTs - existingTs) < 5000;
    });
    if (isNetworkDoubleSubmit) {
      continue;
    }

    if (cleanId) {
      seenSessionIdSet.add(cleanId);
    }
    allSessions.push({
      ...sess,
      dateIso: dKey,
      displayDate: formatIsoToVnDate(dKey),
    });
  }

  // ==========================================================================
  // RÀNG BUỘC TOÁN HỌC 100% ĐỒNG NHẤT & TÍNH ĐỘNG TRỰC TIẾP TỪ FIRESTORE
  // - TUYỆT ĐỐI KHÔNG trộn, cộng gộp, hay dùng Math.max với dữ liệu trong localStorage của trình duyệt đang xem!
  // ==========================================================================
  const groupedBooksMap = new Map<
    string,
    {
      bookRecord: BookReadRecord;
      sessionIndices: number[];
    }
  >();

  allSessions.forEach((sess, sIdx) => {
    const cleanTitle = toSafeStr(sess.bookTitle);
    const canonicalKey = cleanTitle
      .toLowerCase()
      .replace(/\s*\(.*?\)/g, '')
      .trim();
    if (!canonicalKey) return;

    const existingGroup = groupedBooksMap.get(canonicalKey);
    const isLibraryFormat =
      Boolean(sess.libraryCode) ||
      loanMap.has(`lib-loan-${sess.bookId}`) ||
      Array.from(loanMap.values()).some(
        (l) => toSafeStr(l?.title).toLowerCase() === cleanTitle.toLowerCase()
      );
    const derivedFormat: BookReadRecord['format'] = isLibraryFormat
      ? 'Thư viện trường'
      : sess.source === 'paper_camera'
      ? 'Sách giấy'
      : 'Ebook';

    if (!existingGroup) {
      groupedBooksMap.set(canonicalKey, {
        sessionIndices: [sIdx],
        bookRecord: {
          id: sess.bookId || `book-${canonicalKey.replace(/\s+/g, '-')}`,
          title: cleanTitle,
          author: sess.author || 'Tác giả',
          format: derivedFormat,
          pagesRead: sess.pagesRead,
          totalPages: Math.max(50, sess.pagesRead + 20),
          minutesSpent: sess.minutes,
          totalMinutes: sess.minutes,
          lastReadDateIso: sess.dateIso,
          lastReadLabel: sess.displayDate,
          lastReadDate: sess.displayDate,
          verificationScore: sess.verificationScore,
          libraryCode: sess.libraryCode,
        },
      });
    } else {
      existingGroup.sessionIndices.push(sIdx);
      const rec = existingGroup.bookRecord;
      const nextMins = rec.minutesSpent + sess.minutes;
      const nextPages = rec.pagesRead + sess.pagesRead;
      const latestIso =
        sess.dateIso >= rec.lastReadDateIso ? sess.dateIso : rec.lastReadDateIso;
      existingGroup.bookRecord = {
        ...rec,
        format: rec.format === 'Thư viện trường' ? 'Thư viện trường' : derivedFormat,
        minutesSpent: nextMins,
        totalMinutes: nextMins,
        pagesRead: nextPages,
        totalPages: Math.max(rec.totalPages, nextPages + 15),
        lastReadDateIso: latestIso,
        lastReadLabel: formatIsoToVnDate(latestIso),
        lastReadDate: formatIsoToVnDate(latestIso),
        verificationScore: rec.verificationScore ?? sess.verificationScore,
        libraryCode: rec.libraryCode || sess.libraryCode,
      };
    }
  });

  // Đảm bảo từng cuốn sách không bao giờ có pagesRead === minutesSpent (tỷ lệ 1:1)
  groupedBooksMap.forEach((group) => {
    const rec = group.bookRecord;
    if (rec.minutesSpent >= 2 && rec.pagesRead === rec.minutesSpent) {
      const firstSessIdx = group.sessionIndices[0];
      if (firstSessIdx !== undefined && allSessions[firstSessIdx]) {
        const delta = allSessions[firstSessIdx].pagesRead > 1 ? -1 : 1;
        allSessions[firstSessIdx].pagesRead += delta;
        rec.pagesRead += delta;
      }
    }
  });

  const booksReadList = Array.from(groupedBooksMap.values())
    .map((g) => g.bookRecord)
    .sort((a, b) => (a.lastReadDateIso < b.lastReadDateIso ? 1 : -1));

  // Tính động Tổng số phút và Tổng số trang từ danh sách sessions đã lọc trùng trên Firestore
  const sessionsTotalMinutes = booksReadList.reduce((sum, b) => sum + b.minutesSpent, 0);
  const sessionsTotalPages = booksReadList.reduce((sum, b) => sum + b.pagesRead, 0);

  // Hợp nhất dailyHistory["YYYY-MM-DD"] và readingHistoryByDate["YYYY-MM-DD"] từ TẤT CẢ các document users của học sinh và các phiên đọc hợp lệ
  const mergedDailyHistory: Record<string, number> = {};
  const addDailyHistoryRecord = (rawDateKey: string, rawMins: unknown) => {
    const cleanKey = normalizeToVietnamDateIso(rawDateKey, undefined, '');
    const mins = sanitizeDailyHistoryMinutes(rawMins);
    if (cleanKey && mins > 0) {
      mergedDailyHistory[cleanKey] = Math.max(mergedDailyHistory[cleanKey] || 0, mins);
    }
  };

  if (params.dailyHistory && typeof params.dailyHistory === 'object') {
    for (const [k, v] of Object.entries(params.dailyHistory)) {
      addDailyHistoryRecord(k, typeof v === 'object' && v !== null ? (v as any).minutes : v);
    }
  }
  if (params.readingHistoryByDate && typeof params.readingHistoryByDate === 'object') {
    for (const [k, v] of Object.entries(params.readingHistoryByDate)) {
      addDailyHistoryRecord(k, (v as any)?.minutes ?? v);
    }
  }
  if (params.readingStats?.dailyHistory && typeof params.readingStats.dailyHistory === 'object') {
    for (const [k, v] of Object.entries(params.readingStats.dailyHistory)) {
      addDailyHistoryRecord(k, typeof v === 'object' && v !== null ? (v as any).minutes : v);
    }
  }
  if (
    params.readingStats?.readingHistoryByDate &&
    typeof params.readingStats.readingHistoryByDate === 'object'
  ) {
    for (const [k, v] of Object.entries(params.readingStats.readingHistoryByDate)) {
      addDailyHistoryRecord(k, (v as any)?.minutes ?? v);
    }
  }

  const sessionMinsByDate: Record<string, number> = {};
  allSessions.forEach((s) => {
    const cleanMins = sanitizeSessionMinutes(s.minutes);
    if (cleanMins > 0) {
      const dKey = normalizeToVietnamDateIso(s.dateIso, s.timestampMs, '');
      if (dKey) {
        s.dateIso = dKey;
        s.displayDate = formatIsoToVnDate(dKey);
        sessionMinsByDate[dKey] = (sessionMinsByDate[dKey] || 0) + cleanMins;
      }
    }
  });
  for (const [dKey, sMins] of Object.entries(sessionMinsByDate)) {
    mergedDailyHistory[dKey] = Math.max(mergedDailyHistory[dKey] || 0, sMins);
  }

  const dailyHistoryTotalMinutes = Object.values(mergedDailyHistory).reduce(
    (sum, m) => sum + (Number(m) || 0),
    0
  );

  const paramAdminOverride = params.adminOverride || undefined;
  const statsAdminOverride = params.readingStats?.adminOverride;
  const resolvedAdminOverride: AdminProfileOverrideMetadata | undefined =
    paramAdminOverride && statsAdminOverride
      ? (Number(paramAdminOverride.updatedAt) || 0) >= (Number(statsAdminOverride.updatedAt) || 0)
        ? paramAdminOverride
        : statsAdminOverride
      : paramAdminOverride || statsAdminOverride;

  const paramManualStreak = normalizeManualStreakBase(params.manualStreakBase, todayIso) || undefined;
  const statsManualStreak = normalizeManualStreakBase(params.readingStats?.manualStreakBase, todayIso) || undefined;
  const resolvedManualStreakBase: ManualStreakBase | undefined =
    paramManualStreak && statsManualStreak
      ? (Number(paramManualStreak.updatedAt) || 0) >= (Number(statsManualStreak.updatedAt) || 0)
        ? paramManualStreak
        : statsManualStreak
      : paramManualStreak || statsManualStreak;

  const resolvedBridgedOutageDates: string[] = Array.isArray(params.readingStats?.bridgedOutageDates)
    ? Array.from(
        new Set(
          params.readingStats.bridgedOutageDates
            .map((d) => getVietnamDateKey(d, ''))
            .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= todayIso)
        )
      ).sort()
    : [];

  const rawStatsTotalMinutes = Math.max(
    Number(params.readingStats?.totalMinutes) || 0,
    Number(params.readingStats?.totalMinutesRead) || 0,
    Number(params.readingStats?.totalMinutesWeek) || 0
  );
  const statsTotalMinutes =
    rawStatsTotalMinutes > 0 && rawStatsTotalMinutes < 18000 ? rawStatsTotalMinutes : 0;

  const rawFirestoreTotalMinutes = Number(params.firestoreUserTotalMinutes) || 0;
  const firestoreUserTotalMinutes =
    rawFirestoreTotalMinutes > 0 && rawFirestoreTotalMinutes < 18000
      ? rawFirestoreTotalMinutes
      : 0;

  const rawStoredTotalPages = Math.max(
    Number(params.readingStats?.totalPagesRead) || 0,
    Number(params.readingStats?.totalPagesWeek) || 0,
    Number(params.firestoreUserTotalPages) || 0
  );
  const safeStoredTotalPages =
    rawStoredTotalPages > 0 && rawStoredTotalPages < 18000 ? rawStoredTotalPages : 0;

  let totalMinutes = Math.max(
    sessionsTotalMinutes,
    dailyHistoryTotalMinutes,
    firestoreUserTotalMinutes,
    statsTotalMinutes
  );
  let totalPages = Math.max(sessionsTotalPages, safeStoredTotalPages);

  // Yêu cầu 5: Gỡ bẫy adminOverride = 0 VÀ không để adminOverride cũ ở 1 doc cắt hụt phút thật hợp nhất từ các doc alias / reading_sessions:
  // - Nếu Admin khôi phục mức cao hơn thực tế -> giữ mức Admin + phút đọc mới sau mốc updatedAt.
  // - Nếu dữ liệu thật đã lọc sạch lỗi 18000 (sessionsTotalMinutes / dailyHistoryTotalMinutes) cao hơn -> bảo toàn số phút thật cao hơn!
  if (resolvedAdminOverride && Number(resolvedAdminOverride.updatedAt) > 0) {
    const overrideAtMs = Number(resolvedAdminOverride.updatedAt) || 0;
    const sessionsAfterOverride = allSessions.filter(
      (s) =>
        (Number(s.timestampMs) || 0) > overrideAtMs + 2000 &&
        !String(s.id || '').startsWith('sess-direct-') &&
        !String(s.id || '').startsWith('gs-restored-')
    );
    const addedMinutesAfterOverride = sessionsAfterOverride.reduce((sum, s) => sum + s.minutes, 0);
    const addedPagesAfterOverride = sessionsAfterOverride.reduce((sum, s) => sum + s.pagesRead, 0);
    const overrideMinutesVal =
      typeof resolvedAdminOverride.totalMinutes === 'number' &&
      Number.isFinite(resolvedAdminOverride.totalMinutes)
        ? Math.round(resolvedAdminOverride.totalMinutes)
        : -1;
    const hasRealReadingData =
      sessionsTotalMinutes > 0 || dailyHistoryTotalMinutes > 0 || firestoreUserTotalMinutes > 0;
    if (overrideMinutesVal > 0) {
      const overrideWithNewSessions = overrideMinutesVal + addedMinutesAfterOverride;
      totalMinutes = Math.max(
        overrideWithNewSessions,
        sessionsTotalMinutes,
        dailyHistoryTotalMinutes
      );
    } else if (overrideMinutesVal === 0 && !hasRealReadingData) {
      totalMinutes = addedMinutesAfterOverride;
    }
    if (
      typeof resolvedAdminOverride.totalPages === 'number' &&
      Number.isFinite(resolvedAdminOverride.totalPages) &&
      resolvedAdminOverride.totalPages > 0
    ) {
      totalPages = Math.max(
        Math.round(Number(resolvedAdminOverride.totalPages)) + addedPagesAfterOverride,
        sessionsTotalPages
      );
    } else if (totalMinutes > 0 && totalPages > totalMinutes * 2) {
      totalPages = sanitizeSessionPages(0, totalMinutes, uid);
    }
  }

  // Bảo vệ cấp độ tổng học sinh: nếu tổng trang tình cờ bằng tổng phút thì dịch chuyển 1 trang ở sách đầu tiên
  if (totalMinutes >= 2 && totalPages === totalMinutes && booksReadList.length > 0 && allSessions.length > 0) {
    const firstBook = booksReadList[0];
    const matchingSess = allSessions.find(
      (s) => toSafeStr(s.bookTitle).toLowerCase() === toSafeStr(firstBook.title).toLowerCase()
    );
    if (matchingSess) {
      const delta = matchingSess.pagesRead > 1 ? -1 : 1;
      matchingSess.pagesRead += delta;
      firstBook.pagesRead += delta;
      totalPages += delta;
    }
  }

  const minutesTodayRaw = allSessions
    .filter((s) => s.dateIso === todayIso)
    .reduce((sum, s) => sum + sanitizeSessionMinutes(s.minutes), 0);
  const dailyHistoryToday = Math.max(0, sanitizeDailyHistoryMinutes(mergedDailyHistory[todayIso] || 0));
  const storedToday =
    normalizeToVietnamDateIso(params.readingStats?.lastReadDate, undefined, '') === todayIso
      ? Math.max(0, Number(params.readingStats?.totalMinutesToday) || 0)
      : 0;
  const minutesToday = Math.min(
    totalMinutes,
    Math.max(minutesTodayRaw, dailyHistoryToday, storedToday < 300 ? storedToday : 0)
  );
  if (minutesToday > 0) {
    mergedDailyHistory[todayIso] = Math.max(mergedDailyHistory[todayIso] || 0, minutesToday);
  }

  // Ràng buộc Sách mượn thư viện (TV): Phải nằm trong danh sách sách đã/đang đọc và <= booksReadCount
  const readBookKeySet = new Set(
    booksReadList.map((b) =>
      toSafeStr(b.title)
        .toLowerCase()
        .replace(/\s*\(.*?\)/g, '')
        .trim()
    )
  );
  const dedupLoanByBookMap = new Map<string, LoanBookRecord>();
  loanMap.forEach((loan) => {
    const canonicalLoanTitle = toSafeStr(loan?.title)
      .toLowerCase()
      .replace(/\s*\(.*?\)/g, '')
      .trim();
    if (!canonicalLoanTitle || deletedBooksSet.has(canonicalLoanTitle)) return;
    if (!readBookKeySet.has(canonicalLoanTitle)) return;
    if (!dedupLoanByBookMap.has(canonicalLoanTitle)) {
      dedupLoanByBookMap.set(canonicalLoanTitle, loan);
    }
  });
  booksReadList.forEach((b) => {
    if (b.format === 'Thư viện trường') {
      const canonicalTitle = toSafeStr(b.title)
        .toLowerCase()
        .replace(/\s*\(.*?\)/g, '')
        .trim();
      if (!dedupLoanByBookMap.has(canonicalTitle)) {
        dedupLoanByBookMap.set(canonicalTitle, {
          bookId: b.id,
          title: b.title,
          author: b.author,
          borrowerName: userName,
          borrowedAt: b.lastReadLabel,
          status: 'Đã trả / Hoàn thành',
          libraryCode: b.libraryCode || `TV-${b.id.slice(0, 5).toUpperCase()}`,
          pagesRead: b.pagesRead,
          verificationScore: b.verificationScore,
        });
      }
    }
  });
  const loanRecords = Array.from(dedupLoanByBookMap.values()).slice(0, booksReadList.length);

  // Ràng buộc Bài Quiz / Xác minh
  const validQuizItems: QuizVerificationItem[] = [];
  const quizCountPerBook = new Map<string, number>();

  if (booksReadList.length > 0) {
    Array.from(quizItemsMap.values()).forEach((qItem, qIdx) => {
      const rawQTitle = String(qItem.bookTitle || '').trim();
      const canonicalQTitle = rawQTitle
        .toLowerCase()
        .replace(/\s*\(.*?\)/g, '')
        .trim();

      const matchedBook =
        booksReadList.find(
          (b) =>
            b.title
              .toLowerCase()
              .replace(/\s*\(.*?\)/g, '')
              .trim() === canonicalQTitle
        ) || booksReadList[qIdx % booksReadList.length];

      if (!matchedBook) return;
      const bKey = matchedBook.title
        .toLowerCase()
        .replace(/\s*\(.*?\)/g, '')
        .trim();
      const currentCount = quizCountPerBook.get(bKey) || 0;
      const isCustomQuiz = String(qItem.id || '').startsWith('qv-custom-');
      const maxAllowedForBook = isCustomQuiz ? 2 : 1;
      if (currentCount >= maxAllowedForBook) return;

      quizCountPerBook.set(bKey, currentCount + 1);

      const rawScore = Math.round(Number(qItem.score) || 85);

      validQuizItems.push({
        ...qItem,
        bookTitle: matchedBook.title,
        score: Math.min(100, Math.max(10, rawScore)),
      });
    });
  }

  const quizVerificationHistory = validQuizItems;
  const verifiedScores = quizVerificationHistory
    .map((q) => q.score)
    .filter((score): score is number => typeof score === 'number' && score > 0);

  const avgVerificationScore =
    verifiedScores.length > 0
      ? Math.round(verifiedScores.reduce((a, b) => a + b, 0) / verifiedScores.length)
      : null;

  // Tập hợp ĐẦY ĐỦ toàn bộ các ngày thực sự có hoạt động đọc hợp lệ (minutes > 0) từ tất cả các nguồn trên Firestore (không bỏ sót lịch sử cũ!)
  const yesterdayIso = shiftVietnamDateKey(todayIso, -1);
  const allActiveDatesSet = new Set<string>();
  allSessions.forEach((s) => {
    if (s.minutes > 0 && s.dateIso) {
      const cleanDate = normalizeToVietnamDateIso(s.dateIso, s.timestampMs, '');
      if (cleanDate) allActiveDatesSet.add(cleanDate);
    }
  });
  for (const [dKey, mins] of Object.entries(mergedDailyHistory)) {
    if ((Number(mins) || 0) > 0) {
      const cleanDate = normalizeToVietnamDateIso(dKey, undefined, '');
      if (cleanDate) allActiveDatesSet.add(cleanDate);
    }
  }
  if (
    params.readingStats?.readingHistoryByDate &&
    typeof params.readingStats.readingHistoryByDate === 'object'
  ) {
    for (const [dKey, dVal] of Object.entries(params.readingStats.readingHistoryByDate)) {
      if ((Number((dVal as any)?.minutes) || 0) > 0) {
        const cleanDate = normalizeToVietnamDateIso(dKey, undefined, '');
        if (cleanDate) allActiveDatesSet.add(cleanDate);
      }
    }
  }
  if (Array.isArray(params.readingStats?.activeDates)) {
    params.readingStats.activeDates.forEach((dKey) => {
      const cleanDate = normalizeToVietnamDateIso(dKey, undefined, '');
      if (cleanDate) allActiveDatesSet.add(cleanDate);
    });
  }
  if (
    params.readingStats?.lastReadDate &&
    isExplicitValidDateString(params.readingStats.lastReadDate) &&
    totalMinutes > 0
  ) {
    const cleanDate = normalizeToVietnamDateIso(params.readingStats.lastReadDate, undefined, '');
    if (cleanDate) {
      allActiveDatesSet.add(cleanDate);
      if (!mergedDailyHistory[cleanDate]) {
        mergedDailyHistory[cleanDate] = Math.min(
          90,
          Math.max(1, cleanDate === todayIso && minutesToday > 0 ? minutesToday : Math.min(totalMinutes, 15))
        );
      }
    }
  }

  const uniqueDatesDesc = Array.from(allActiveDatesSet).sort((a, b) => (a > b ? -1 : 1));

  const fallbackStoredStreak = Math.max(
    0,
    Number(params.readingStats?.currentStreak) || 0,
    Number(params.readingStats?.streak) || 0
  );

  const calculatedStreak = calculateStreak({
    activeDateKeys: allActiveDatesSet,
    dailyHistory: mergedDailyHistory,
    bridgedOutageDates: resolvedBridgedOutageDates,
    todayKey: todayIso,
    adminOverride: resolvedAdminOverride || null,
    manualStreakBase: resolvedManualStreakBase || null,
    fallbackStreak: totalMinutes > 0 ? Math.max(1, fallbackStoredStreak) : 0,
  });

  // Đảm bảo nếu học sinh có chuỗi đang chạy hôm nay hoặc hôm qua thì phút của học sinh đó bắt buộc xuất hiện ở mergedDailyHistory của ngày tương ứng
  if (calculatedStreak > 0 && totalMinutes > 0) {
    if (allActiveDatesSet.has(todayIso) && (mergedDailyHistory[todayIso] || 0) <= 0) {
      mergedDailyHistory[todayIso] = Math.max(
        1,
        Math.min(totalMinutes, minutesToday > 0 ? minutesToday : Math.min(15, totalMinutes))
      );
    } else if (allActiveDatesSet.has(yesterdayIso) && (mergedDailyHistory[yesterdayIso] || 0) <= 0) {
      mergedDailyHistory[yesterdayIso] = Math.max(1, Math.min(totalMinutes, Math.min(15, totalMinutes)));
    } else if ((mergedDailyHistory[todayIso] || 0) <= 0 && (mergedDailyHistory[yesterdayIso] || 0) <= 0) {
      const candidateBaseDate = normalizeToVietnamDateIso(
        resolvedManualStreakBase?.baseDate || resolvedAdminOverride?.baseDate || uniqueDatesDesc[0] || params.lastKnownDateIso,
        undefined,
        ''
      );
      if (candidateBaseDate === todayIso || candidateBaseDate === yesterdayIso) {
        mergedDailyHistory[candidateBaseDate] = Math.max(
          1,
          Math.min(
            totalMinutes,
            candidateBaseDate === todayIso && minutesToday > 0 ? minutesToday : Math.min(15, totalMinutes)
          )
        );
      }
    }
  }

  // Xây dựng biểu đồ cá nhân 7 ngày & 4 tuần SAU KHI đã hoàn thiện đầy đủ mergedDailyHistory
  const dailySeries7Days = buildContinuous7DaysSeries(allSessions, new Date(), mergedDailyHistory);
  const weeklySeries4Weeks = buildContinuous4WeeksSeries(allSessions, new Date(), mergedDailyHistory);
  const minutesThisWeek = dailySeries7Days.reduce((sum, d) => sum + d.minutes, 0);

  const lastActiveIso =
    uniqueDatesDesc[0] || booksReadList[0]?.lastReadDateIso || '';
  const lastActiveLabel = lastActiveIso ? formatIsoToVnDate(lastActiveIso) : 'Chưa có phiên đọc';

  return {
    uid,
    aliasUids,
    name: userName || 'Độc giả READ+',
    email: userEmail || '',
    role,
    className,
    school,
    cccdNumber,
    avatar,
    lastActiveIso: lastActiveIso || todayIso,
    lastActiveLabel,
    lastActiveDate: lastActiveLabel,
    totalMinutes,
    totalMinutesRead: totalMinutes,
    minutesToday,
    minutesThisWeek,
    totalPages,
    totalPagesRead: totalPages,
    totalSessions: allSessions.length,
    booksReadCount: booksReadList.length,
    booksBorrowedCount: loanRecords.length,
    quizzesCompletedCount: quizVerificationHistory.length,
    avgVerificationScore,
    streakDays: calculatedStreak,
    currentStreak: calculatedStreak,
    adminOverride: resolvedAdminOverride,
    manualStreakBase: resolvedManualStreakBase,
    ...(resolvedBridgedOutageDates.length > 0 ? { bridgedOutageDates: resolvedBridgedOutageDates } : {}),
    dailyHistory: mergedDailyHistory,
    dailySeries7Days,
    dailySeries: dailySeries7Days,
    weeklySeries4Weeks,
    weeklySeries: weeklySeries4Weeks,
    booksReadList,
    loanRecords,
    borrowedLibraryBooks: loanRecords,
    quizVerificationHistory,
    rawSessions: allSessions,
    recentSessions: allSessions.slice(0, 40),
  };
}

// ============================================================================
// HÀM MIGRATION ĐÃ ĐƯỢC CHUYỂN THÀNH SAFE NO-OP ĐỂ BẢO TOÀN TUYỆT ĐỐI TOTALMINUTES
// ============================================================================

export async function runPermanentDataSanitizationMigration(
  _forceRun = false
): Promise<{ fixedRecordsCount: number }> {
  return { fixedRecordsCount: 0 };
}

// ============================================================================
// TRUY XUẤT & KHÔI PHỤC ĐA NGUỒN TOÀN HỆ THỐNG CHO ADMIN DASHBOARD
// ============================================================================

interface UnifiedUserRecord {
  uid: string;
  aliasUids: Set<string>;
  aliasNames: Set<string>;
  aliasEmails: Set<string>;
  aliasCccds: Set<string>;
  name: string;
  email: string;
  role: 'admin' | 'reader' | 'student';
  className?: string;
  school?: string;
  cccdNumber?: string;
  avatar?: string;
  journalEntries: JournalEntry[];
  readingStats: ReadingStats | null;
  firestoreUserTotalMinutes?: number;
  firestoreUserTotalPages?: number;
  dailyHistory: Record<string, number>;
  readingHistoryByDate: Record<string, { minutes: number; pages: number }>;
  manualStreakBase?: ManualStreakBase | null;
  adminOverride?: AdminProfileOverrideMetadata | null;
  adminManagedState?: AdminManagedStudentProfileState | null;
  personalBookshelf: Book[];
  readingProgressDocs: any[];
  challenges: ReadingChallenge[];
  quizHistory: any[];
  lastKnownDateIso?: string;
}

export async function fetchAndAggregateSystemReadingAnalytics(params: {
  currentBooks: Book[];
  currentRegistrations: StudentExperimentRegistration[];
  currentPaperSessions: PaperReadingSession[];
  currentJournalEntries?: JournalEntry[];
  currentReadingStats?: ReadingStats | null;
  currentUser?: { uid: string; name: string; email?: string | null; role?: string } | null;
  adminAuthHeaders?: Record<string, string>;
}): Promise<SystemReadingAnalyticsSummary> {
  const {
    currentBooks = [],
    currentRegistrations = [],
    currentPaperSessions = [],
    currentUser,
    adminAuthHeaders = {},
  } = params;

  const assignmentsMap = loadAdminSessionAssignments();
  const diagnostics: RawSourcesDiagnostics = {
    firestoreUsersCount: 0,
    firestoreReadingProgressCount: 0,
    firestoreReadingSessionsCount: 0,
    firestorePaperSessionsCount: 0,
    khktRegistrationsCount: 0,
    backendReadingSessionsCount: 0,
    localStorageKeysScanned: 0,
    unassignedRecordsCount: 0,
  };

  const fetchErrors: string[] = [];
  let quotaExhausted = false;
  const QUOTA_EXCEEDED_NOTICE =
    'Cloud Firestore đã đạt hạn mức đọc miễn phí trong ngày (resource-exhausted). Hạn mức sẽ tự đặt lại theo ngày (~14:00–15:00 giờ Việt Nam). Hệ thống tạm dừng đọc thêm để bảo vệ quota.';
  const recordFetchError = (source: string, err: unknown) => {
    if (isFirestoreQuotaExhaustedError(err)) {
      if (!quotaExhausted) {
        quotaExhausted = true;
        console.warn(`[AdminAnalytics] Đạt hạn mức đọc Firestore tại [${source}] — đã tự động dừng các truy vấn kế tiếp để tiết kiệm quota.`);
        fetchErrors.push(QUOTA_EXCEEDED_NOTICE);
      }
      return;
    }
    const errObj = err as any;
    const code = toSafeStr(errObj?.code);
    const msg = toSafeStr(errObj?.message) || toSafeStr(err) || 'Unknown error';
    const formatted = `[${source}] ${code ? `${code}: ` : ''}${msg}`;
    console.warn(`[AdminAnalytics] Cảnh báo tải dữ liệu ${formatted}`);
    if (!fetchErrors.includes(formatted)) {
      fetchErrors.push(formatted);
    }
  };

  // NGUỒN CHUẨN DUY NHẤT (SINGLE SOURCE OF TRUTH): CHỈ ĐỌC TỪ FIRESTORE & SERVER DATABASE
  // TUYỆT ĐỐI KHÔNG NẠP HAY TRỘN DỮ LIỆU TỪ LOCALSTORAGE CỦA TRÌNH DUYỆT ĐANG XEM
  const globalSessionsMap = new Map<string, GlobalReadingSessionEntry>();

  const paperSessionsMap = new Map<string, PaperReadingSession>();
  (Array.isArray(currentPaperSessions) ? currentPaperSessions : []).forEach((ps) => {
    if (ps && toSafeStr(ps.id)) paperSessionsMap.set(toSafeStr(ps.id), ps);
  });

  const registrationsMap = new Map<string, StudentExperimentRegistration>();
  (Array.isArray(currentRegistrations) ? currentRegistrations : []).forEach((reg) => {
    const regId = toSafeStr(reg?.id);
    if (reg && regId && !isPlaceholderOrGuestUid(regId)) {
      registrationsMap.set(regId, reg);
    }
  });

  // 1. Tải thêm Phiên đọc sách từ nguồn phụ Backend (nếu có server Express; bỏ qua im lặng ở môi trường static/preview vì đã đọc trực tiếp Firestore)
  try {
    const res = await fetch('/api/khkt/reading-sessions');
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      if (Array.isArray(data?.sessions)) {
        diagnostics.backendReadingSessionsCount = data.sessions.length;
        data.sessions.forEach((s: GlobalReadingSessionEntry) => {
          try {
            if (!s || !toSafeStr(s.id)) return;
            const cleanMins = sanitizeSessionMinutes(s.minutes);
            if (cleanMins <= 0 && s.source !== 'quiz') return;
            const cappedMins = Math.min(90, cleanMins);
            const sId = toSafeStr(s.id);
            globalSessionsMap.set(sId, {
              ...s,
              id: sId,
              uid: toSafeStr(s.uid) || 'guest',
              userEmail: toSafeStr(s.userEmail),
              userName: toSafeStr(s.userName) || 'Độc giả',
              dateIso: normalizeToVietnamDateIso(
                s.dateIso || (s as any).readingDate || (s as any).date,
                s.timestampMs || (s as any).createdAt
              ),
              timestampMs: Number(s.timestampMs) || Date.now(),
              bookTitle: toSafeStr(s.bookTitle) || 'Sách đọc trên READ+',
              minutes: cappedMins,
              pagesRead: sanitizeSessionPages(s.pagesRead, cappedMins),
            });
          } catch (itemErr) {
            console.error('[AdminAnalytics] Lỗi phân tích backend reading session:', itemErr);
          }
        });
      }
    }
  } catch {
    // Nguồn phụ backend không khả dụng ở môi trường static/preview — tiếp tục dùng Firestore làm nguồn chuẩn duy nhất
  }

  // Tải 1 lần toàn bộ ảnh chụp dữ liệu từ Cloud SQL (/api/db/admin/snapshot)
  let sqlSnapshot: SqlAdminSnapshot | null = null;
  try {
    sqlSnapshot = await sqlApiClient.getAdminSnapshot();
  } catch (err) {
    recordFetchError('cloud_sql_snapshot', err);
  }

  if (sqlSnapshot && Array.isArray(sqlSnapshot.readingSessions)) {
    sqlSnapshot.readingSessions.forEach((d) => {
      try {
        const id = toSafeStr(d?.id);
        if (d && id) {
          const rawMins =
            Number(d.minutes) ||
            Number(d.readingMinutes) ||
            Number(d.readingTime) ||
            Number(d.duration) ||
            Number(d.timeSpent) ||
            0;
          const cleanMins = sanitizeSessionMinutes(rawMins);
          if (cleanMins <= 0 && d.source !== 'quiz') {
            return;
          }
          const sessionDateIso = normalizeToVietnamDateIso(
            d.dateIso || d.readingDate || d.date,
            d.timestampMs || d.timestamp || d.createdAt || d.updatedAt
          );
          const parsedCreatedMs =
            typeof d.createdAt === 'string' || typeof d.createdAt === 'number'
              ? new Date(d.createdAt).getTime()
              : typeof d.updatedAt === 'string' || typeof d.updatedAt === 'number'
              ? new Date(d.updatedAt).getTime()
              : 0;
          const derivedTimestampMs =
            Number(d.timestampMs || d.timestamp) > 0
              ? Number(d.timestampMs || d.timestamp)
              : Number.isFinite(parsedCreatedMs) && parsedCreatedMs > 0
              ? parsedCreatedMs
              : sessionDateIso
              ? new Date(`${sessionDateIso}T12:00:00+07:00`).getTime()
              : 0;
          diagnostics.firestoreReadingSessionsCount++;
          globalSessionsMap.set(id, {
            id,
            uid: toSafeStr(d.uid || d.userId || d.studentId) || 'guest',
            userEmail: toSafeStr(d.userEmail || d.email || d.studentEmail),
            userName: toSafeStr(d.userName || d.name || d.studentName || d.fullName) || 'Độc giả',
            cccdNumber: toSafeStr(d.cccdNumber || d.cccd) || undefined,
            studentClass: toSafeStr(d.studentClass || d.className) || undefined,
            dateIso: sessionDateIso,
            timestampMs: derivedTimestampMs,
            minutes: cleanMins,
            pagesRead: sanitizeSessionPages(d.pagesRead || d.pages, cleanMins),
            bookId: toSafeStr(d.bookId) || undefined,
            bookTitle: toSafeStr(d.bookTitle || d.title) || 'Sách đọc trên READ+',
            author: toSafeStr(d.author) || 'Tác giả',
            source: d.source || 'ebook_timer',
            verificationScore: d.verificationScore ?? d.score,
            quizScore: d.quizScore,
            quizTotal: d.quizTotal,
          });
        }
      } catch (docErr) {
        console.error(`[AdminAnalytics] Lỗi xử lý reading_sessions/${d?.id}:`, docErr);
      }
    });
  }

  // 2. Tải thêm Phiên đọc sách giấy từ nguồn phụ Backend (nếu có) & Cloud SQL
  try {
    const res = await fetch('/api/khkt/paper-sessions');
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      if (Array.isArray(data?.sessions)) {
        data.sessions.forEach((ps: PaperReadingSession) => {
          const psId = toSafeStr(ps?.id);
          if (ps && psId) paperSessionsMap.set(psId, { ...ps, id: psId });
        });
      }
    }
  } catch {
    // Nguồn phụ không khả dụng
  }

  if (sqlSnapshot && Array.isArray(sqlSnapshot.paperReadingSessions)) {
    sqlSnapshot.paperReadingSessions.forEach((rawDoc) => {
      const d = rawDoc as unknown as PaperReadingSession;
      try {
        const id = toSafeStr(d?.id);
        const bookTitle = toSafeStr(d?.bookTitle);
        if (d && id && bookTitle) {
          diagnostics.firestorePaperSessionsCount++;
          paperSessionsMap.set(id, { ...d, id, bookTitle });
        }
      } catch (docErr) {
        console.warn(`[AdminAnalytics] Lỗi xử lý paper_reading_sessions/${d?.id}:`, docErr);
      }
    });
  }

  // 3. Tải danh sách Hồ sơ đăng ký KHKT từ Cloud SQL (& nguồn phụ Backend nếu có)
  try {
    const res = await fetch('/api/khkt/registrations');
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      if (Array.isArray(data?.registrations)) {
        data.registrations.forEach((reg: StudentExperimentRegistration) => {
          const regId = toSafeStr(reg?.id);
          if (reg && regId && !isPlaceholderOrGuestUid(regId)) {
            registrationsMap.set(regId, { ...reg, id: regId });
          }
        });
      }
    }
  } catch {
    // Nguồn phụ không khả dụng
  }

  if (sqlSnapshot && Array.isArray(sqlSnapshot.khktRegistrations)) {
    sqlSnapshot.khktRegistrations.forEach((d: any) => {
      try {
        const id = toSafeStr(d?.id);
        const studentName = toSafeStr(d?.studentName || d?.fullName || d?.name);
        const emailStr = toSafeStr(d?.email);
        const rawCccd = toSafeStr(d?.cccdNumber || d?.cccd);
        if (d && id && (studentName || rawCccd || emailStr) && !isPlaceholderOrGuestUid(id)) {
          registrationsMap.set(id, {
            ...d,
            id,
            studentName: studentName || (emailStr ? emailStr.split('@')[0] : id),
            cccdNumber: normalizeCccdKey(rawCccd) || extractEmbeddedCccdFromId(id) || rawCccd,
            schoolCode: toSafeStr(d?.schoolCode || d?.school),
          });
        }
      } catch (docErr) {
        console.warn(`[AdminAnalytics] Lỗi xử lý khkt_registrations/${d?.id}:`, docErr);
      }
    });
  }

  const allGlobalSessions = Array.from(globalSessionsMap.values());
  const allPaperSessions = Array.from(paperSessionsMap.values());
  const allRegistrations = Array.from(registrationsMap.values());
  diagnostics.khktRegistrationsCount = allRegistrations.length;

  // ==========================================================================
  // XÂY DỰNG BẢNG ĐỘC GIẢ HỢP NHẤT (ALIAS MERGING THEO EMAIL, CCCD DIGITS, UID/ID)
  // ==========================================================================
  const unifiedUsers: UnifiedUserRecord[] = [];

  const mergeTwoUnifiedUserRecords = (target: UnifiedUserRecord, source: UnifiedUserRecord): UnifiedUserRecord => {
    if (target === source) return target;

    const sourceUid = toSafeStr(source.uid);
    const targetUid = toSafeStr(target.uid);
    if (
      sourceUid.startsWith('khkt-cccd-') &&
      sourceUid.length > 'khkt-cccd-'.length &&
      !targetUid.startsWith('khkt-cccd-')
    ) {
      if (targetUid && !isPlaceholderOrGuestUid(targetUid)) target.aliasUids.add(targetUid);
      target.uid = sourceUid;
    }

    source.aliasUids.forEach((rawId) => {
      const id = toSafeStr(rawId);
      if (id && !isPlaceholderOrGuestUid(id)) target.aliasUids.add(id);
    });
    if (sourceUid && !isPlaceholderOrGuestUid(sourceUid)) {
      target.aliasUids.add(sourceUid);
    }

    source.aliasNames.forEach((n) => {
      const sn = toSafeStr(n);
      if (sn) target.aliasNames.add(sn);
    });
    const sourceName = toSafeStr(source.name);
    const targetName = toSafeStr(target.name);
    if (sourceName && normalizeNameKey(sourceName)) {
      target.aliasNames.add(sourceName);
      const tHasSpace = targetName.includes(' ');
      const sHasSpace = sourceName.includes(' ');
      if (
        (!tHasSpace && sHasSpace) ||
        targetName.includes('@') ||
        targetName.toLowerCase().startsWith('khkt-')
      ) {
        target.name = sourceName;
      }
    }

    source.aliasEmails.forEach((e) => {
      const cleanE = normalizeEmailKey(e);
      if (cleanE.length > 3) target.aliasEmails.add(cleanE);
    });
    if (source.email) {
      const cleanE = normalizeEmailKey(source.email);
      if (cleanE.length > 3) {
        target.aliasEmails.add(cleanE);
        if (!toSafeStr(target.email)) target.email = cleanE;
      }
    }

    source.aliasCccds.forEach((c) => {
      const cleanC = normalizeCccdKey(c);
      if (cleanC.length >= 6) target.aliasCccds.add(cleanC);
    });
    if (source.cccdNumber) {
      const cleanC = normalizeCccdKey(source.cccdNumber);
      if (cleanC.length >= 6) {
        target.aliasCccds.add(cleanC);
        if (!toSafeStr(target.cccdNumber)) target.cccdNumber = cleanC;
      }
    }

    if (toSafeStr(source.className) && !toSafeStr(target.className)) target.className = toSafeStr(source.className);
    if (toSafeStr(source.school) && !toSafeStr(target.school)) target.school = toSafeStr(source.school);
    if (toSafeStr(source.avatar) && !toSafeStr(target.avatar)) target.avatar = toSafeStr(source.avatar);
    if (toSafeStr(source.lastKnownDateIso) && !toSafeStr(target.lastKnownDateIso)) {
      target.lastKnownDateIso = toSafeStr(source.lastKnownDateIso);
    }
    if (source.role === 'admin') {
      target.role = 'admin';
    } else if (source.role === 'student' && target.role === 'reader') {
      target.role = 'student';
    }

    // Hợp nhất toàn bộ dailyHistory và readingHistoryByDate theo từng ngày "YYYY-MM-DD" (lấy Math.max)
    for (const [dKey, mins] of Object.entries(source.dailyHistory || {})) {
      const cleanKey = getVietnamDateKey(dKey, '');
      const m = Math.round(Number(mins) || 0);
      if (cleanKey && m > 0 && m < 1440) {
        target.dailyHistory[cleanKey] = Math.max(target.dailyHistory[cleanKey] || 0, m);
      }
    }
    for (const [dKey, hVal] of Object.entries(source.readingHistoryByDate || {})) {
      const cleanKey = getVietnamDateKey(dKey, '');
      const m = Math.round(Number(hVal?.minutes) || 0);
      const p = Math.round(Number(hVal?.pages) || 0);
      if (cleanKey && m > 0 && m < 1440) {
        const prev = target.readingHistoryByDate[cleanKey] || { minutes: 0, pages: 0 };
        target.readingHistoryByDate[cleanKey] = {
          minutes: Math.max(prev.minutes, m),
          pages: Math.max(prev.pages, p),
        };
        target.dailyHistory[cleanKey] = Math.max(target.dailyHistory[cleanKey] || 0, m);
      }
    }

    // Giữ lại manualStreakBase có updatedAt mới nhất
    if (source.manualStreakBase && Number(source.manualStreakBase.streak) > 0) {
      if (
        !target.manualStreakBase ||
        (Number(source.manualStreakBase.updatedAt) || 0) >=
          (Number(target.manualStreakBase.updatedAt) || 0)
      ) {
        target.manualStreakBase = source.manualStreakBase;
      }
    }

    // Giữ lại adminOverride có updatedAt mới nhất
    if (source.adminOverride && Number(source.adminOverride.updatedAt) > 0) {
      if (
        !target.adminOverride ||
        (Number(source.adminOverride.updatedAt) || 0) >=
          (Number(target.adminOverride.updatedAt) || 0)
      ) {
        target.adminOverride = source.adminOverride;
      }
    }

    if (source.adminManagedState && !target.adminManagedState) {
      target.adminManagedState = source.adminManagedState;
    }

    target.firestoreUserTotalMinutes = Math.max(
      target.firestoreUserTotalMinutes || 0,
      source.firestoreUserTotalMinutes || 0
    );
    target.firestoreUserTotalPages = Math.max(
      target.firestoreUserTotalPages || 0,
      source.firestoreUserTotalPages || 0
    );

    const existingJIds = new Set(target.journalEntries.map((j) => j.id));
    source.journalEntries.forEach((j) => {
      if (j && j.id && !existingJIds.has(j.id)) {
        target.journalEntries.push(j);
        existingJIds.add(j.id);
      }
    });

    const existingBIds = new Set(target.personalBookshelf.map((b) => b.id));
    source.personalBookshelf.forEach((b) => {
      if (b && b.id && !existingBIds.has(b.id)) {
        target.personalBookshelf.push(b);
        existingBIds.add(b.id);
      }
    });

    target.readingProgressDocs.push(...source.readingProgressDocs);
    target.quizHistory.push(...source.quizHistory);
    if (source.challenges.length > target.challenges.length) {
      target.challenges = source.challenges;
    }

    if (target.readingStats || source.readingStats) {
      const mergedStreak = Math.max(
        Number(target.readingStats?.currentStreak) || 0,
        Number(target.readingStats?.streak) || 0,
        Number(source.readingStats?.currentStreak) || 0,
        Number(source.readingStats?.streak) || 0,
        Number(target.manualStreakBase?.streak) || 0,
        Number(target.adminOverride?.streak) || 0
      );
      const mergedLongestStreak = Math.max(
        mergedStreak,
        Number(target.readingStats?.longestStreak) || 0,
        Number(source.readingStats?.longestStreak) || 0
      );
      const tLast = getVietnamDateKey(target.readingStats?.lastReadDate, '');
      const sLast = getVietnamDateKey(source.readingStats?.lastReadDate, '');
      const mergedLastReadDate =
        tLast && sLast ? (tLast >= sLast ? tLast : sLast) : tLast || sLast;

      target.readingStats = {
        ...(source.readingStats || {}),
        ...(target.readingStats || {}),
        totalMinutes: target.firestoreUserTotalMinutes || 0,
        totalMinutesRead: target.firestoreUserTotalMinutes || 0,
        totalMinutesWeek: target.firestoreUserTotalMinutes || 0,
        totalPagesRead: target.firestoreUserTotalPages || 0,
        currentStreak: mergedStreak,
        streak: mergedStreak,
        longestStreak: mergedLongestStreak,
        ...(mergedLastReadDate ? { lastReadDate: mergedLastReadDate } : {}),
        dailyHistory: { ...target.dailyHistory },
        readingHistoryByDate: { ...target.readingHistoryByDate },
        ...(target.manualStreakBase ? { manualStreakBase: target.manualStreakBase } : {}),
        ...(target.adminOverride ? { adminOverride: target.adminOverride } : {}),
      } as ReadingStats;
    }

    return target;
  };

  const findOrCreateUnifiedUser = (
    candidate: {
      uid?: unknown;
      name?: unknown;
      email?: unknown;
      role?: 'admin' | 'reader' | 'student';
      className?: unknown;
      school?: unknown;
      cccdNumber?: unknown;
      avatar?: unknown;
      lastKnownDateIso?: unknown;
    },
    allowCreate = true
  ): UnifiedUserRecord | null => {
    const rawUid = !isPlaceholderOrGuestUid(candidate.uid) ? toSafeStr(candidate.uid) : '';
    const normEmail = normalizeEmailKey(candidate.email);
    const hasMergeableEmail = normEmail.length > 3;
    const emailPrefix = extractEmailPrefix(candidate.email);
    const normCccd =
      normalizeCccdKey(candidate.cccdNumber) || extractEmbeddedCccdFromId(rawUid);
    const hasMergeableCccd = normCccd.length >= 6;
    const candNameStr = toSafeStr(candidate.name);
    const normName = normalizeNameKey(candNameStr);
    const normNameClean = normalizeNameNoAccent(candNameStr);
    const handleName = normalizeUsernameHandle(candNameStr);
    const candClassName = toSafeStr(candidate.className) || undefined;
    const candSchool = toSafeStr(candidate.school) || undefined;
    const candAvatar = toSafeStr(candidate.avatar) || undefined;
    const candLastKnown = toSafeStr(candidate.lastKnownDateIso) || undefined;

    if (!rawUid && !hasMergeableEmail && !hasMergeableCccd && !normName) {
      return null;
    }

    const candidateAliasIds = new Set<string>();
    if (rawUid) candidateAliasIds.add(rawUid);
    if (hasMergeableCccd) {
      candidateAliasIds.add(`khkt-cccd-${normCccd}`);
      candidateAliasIds.add(`khkt-reg-${normCccd}`);
    }
    if (hasMergeableEmail) {
      const emailId1 = sanitizeFirestoreDocId(`user-${normEmail}`);
      const emailId2 = sanitizeFirestoreDocId(`email-${normEmail}`);
      if (emailId1) candidateAliasIds.add(emailId1);
      if (emailId2) candidateAliasIds.add(emailId2);
    }

    // Tìm TẤT CẢ các bản ghi trong unifiedUsers khớp bất kỳ khóa nào:
    // CHỈ gộp khi normalizedCccd.length >= 6, normalizedEmail.length > 3, hoặc UID hợp lệ không rỗng!
    const matchingRecords = unifiedUsers.filter((u) => {
      const uUid = toSafeStr(u.uid);
      const uEmail = normalizeEmailKey(u.email);
      const uCccd = normalizeCccdKey(u.cccdNumber);

      // 1. Khớp theo CCCD (chỉ giữ chữ số, tối thiểu 6 chữ số)
      if (hasMergeableCccd) {
        if ((uCccd.length >= 6 && uCccd === normCccd) || u.aliasCccds.has(normCccd)) {
          return true;
        }
        if (
          extractEmbeddedCccdFromId(uUid) === normCccd ||
          Array.from(u.aliasUids).some((id) => extractEmbeddedCccdFromId(id) === normCccd)
        ) {
          return true;
        }
      }

      // 2. Khớp theo UID / ID / AliasUids (không bao giờ khớp rỗng)
      for (const candId of candidateAliasIds) {
        if (candId && !isPlaceholderOrGuestUid(candId) && (uUid === candId || u.aliasUids.has(candId))) {
          return true;
        }
      }

      // 3. Khớp theo Email (trim + lowercase, tối thiểu > 3 ký tự)
      if (hasMergeableEmail) {
        const isCandAdmin = isPrimaryAdminAccount({
          email: normEmail,
          name: candNameStr,
          uid: rawUid,
        });
        const isUAdmin = isPrimaryAdminAccount({
          email: uEmail,
          name: u.name,
          uid: uUid,
        });
        if (isCandAdmin === isUAdmin) {
          if ((uEmail.length > 3 && uEmail === normEmail) || u.aliasEmails.has(normEmail)) {
            return true;
          }
        }
      }

      // 4. Khớp bổ sung theo tiền tố Email / Họ tên khi chưa có email/CCCD xung đột
      const uNameClean = normalizeNameNoAccent(u.name);
      const hasDistinctPersonNames =
        Boolean(normNameClean && uNameClean) &&
        normNameClean.length >= 4 &&
        uNameClean.length >= 4 &&
        normNameClean !== uNameClean &&
        !normNameClean.includes(uNameClean) &&
        !uNameClean.includes(normNameClean);

      if (hasDistinctPersonNames) {
        return false;
      }

      const uEmailPrefix = extractEmailPrefix(uEmail);
      const uHandles = Array.from(u.aliasNames)
        .map((n) => normalizeUsernameHandle(n))
        .filter(Boolean);

      if (emailPrefix && emailPrefix.length >= 4 && !uEmail) {
        if (uHandles.includes(emailPrefix)) return true;
        if (normalizeUsernameHandle(u.name) === emailPrefix) return true;
        if (uUid && uUid.toLowerCase() === emailPrefix) return true;
      }

      if (uEmailPrefix && uEmailPrefix.length >= 4 && !hasMergeableEmail) {
        if (handleName && handleName === uEmailPrefix) return true;
        if (rawUid && rawUid.toLowerCase() === uEmailPrefix) return true;
      }

      if (normName) {
        const emailConflict =
          hasMergeableEmail && uEmail.length > 3 && uEmail !== normEmail && !u.aliasEmails.has(normEmail);
        const cccdConflict =
          hasMergeableCccd && uCccd.length >= 6 && uCccd !== normCccd && !u.aliasCccds.has(normCccd);
        if (!emailConflict && !cccdConflict) {
          const uNormNames = Array.from(u.aliasNames).map((n) => normalizeNameKey(n));
          const uNoAccentNames = Array.from(u.aliasNames).map((n) => normalizeNameNoAccent(n));
          if (normalizeNameKey(u.name) === normName || uNormNames.includes(normName)) {
            return true;
          }
          if (
            normNameClean &&
            (normalizeNameNoAccent(u.name) === normNameClean ||
              uNoAccentNames.includes(normNameClean))
          ) {
            return true;
          }
        }
      }

      return false;
    });

    const isSystemAdminEmail = isPrimaryAdminAccount({
      email: normEmail,
      name: candNameStr,
      uid: rawUid,
    });

    if (matchingRecords.length > 0) {
      const existing = matchingRecords[0];
      // Nếu có nhiều hơn 1 bản ghi trong unifiedUsers cùng khớp với học sinh này, gộp tất cả về `existing`
      for (let i = 1; i < matchingRecords.length; i++) {
        const dup = matchingRecords[i];
        mergeTwoUnifiedUserRecords(existing, dup);
        const dupIdx = unifiedUsers.indexOf(dup);
        if (dupIdx >= 0) {
          unifiedUsers.splice(dupIdx, 1);
        }
      }

      candidateAliasIds.forEach((id) => {
        if (id && !isPlaceholderOrGuestUid(id)) existing.aliasUids.add(id);
      });
      const existingUid = toSafeStr(existing.uid);
      if (rawUid) {
        existing.aliasUids.add(rawUid);
        if (
          rawUid.startsWith('khkt-cccd-') &&
          rawUid.length > 'khkt-cccd-'.length &&
          !existingUid.startsWith('khkt-cccd-')
        ) {
          if (existingUid && !isPlaceholderOrGuestUid(existingUid)) existing.aliasUids.add(existingUid);
          existing.uid = rawUid;
        }
      }
      if (hasMergeableCccd) {
        existing.aliasCccds.add(normCccd);
        const canonicalCccdUid = `khkt-cccd-${normCccd}`;
        existing.aliasUids.add(canonicalCccdUid);
        existing.aliasUids.add(`khkt-reg-${normCccd}`);
        if (!toSafeStr(existing.uid).startsWith('khkt-cccd-')) {
          if (toSafeStr(existing.uid) && !isPlaceholderOrGuestUid(existing.uid)) {
            existing.aliasUids.add(toSafeStr(existing.uid));
          }
          existing.uid = canonicalCccdUid;
        }
        if (!toSafeStr(existing.cccdNumber)) {
          existing.cccdNumber = normCccd;
        }
      }
      if (hasMergeableEmail) {
        existing.aliasEmails.add(normEmail);
        if (!toSafeStr(existing.email)) {
          existing.email = normEmail;
        }
      }
      if (candNameStr && normalizeNameKey(candNameStr)) {
        const cleanCandName = candNameStr;
        const existingNameStr = toSafeStr(existing.name);
        existing.aliasNames.add(cleanCandName);

        const existingHasSpace = existingNameStr.includes(' ');
        const candHasSpace = cleanCandName.includes(' ');
        if (!existingHasSpace && candHasSpace && !cleanCandName.includes(existingNameStr)) {
          existing.name = existingNameStr ? `${cleanCandName} (${existingNameStr})` : cleanCandName;
        } else if (
          existingHasSpace &&
          !candHasSpace &&
          !existingNameStr.toLowerCase().includes(cleanCandName.toLowerCase())
        ) {
          existing.name = `${existingNameStr} (${cleanCandName})`;
        } else if (
          !normalizeNameKey(existingNameStr) ||
          existingNameStr.includes('@') ||
          existingNameStr.toLowerCase().startsWith('khkt-')
        ) {
          existing.name = cleanCandName;
        }
      }
      if (candClassName && !toSafeStr(existing.className)) {
        existing.className = candClassName;
      }
      if (candSchool && !toSafeStr(existing.school)) {
        existing.school = candSchool;
      }
      if (candAvatar && !toSafeStr(existing.avatar)) {
        existing.avatar = candAvatar;
      }
      if (candLastKnown && !toSafeStr(existing.lastKnownDateIso)) {
        existing.lastKnownDateIso = candLastKnown;
      }
      if (isSystemAdminEmail || candidate.role === 'admin') {
        existing.role = 'admin';
      } else if (candidate.role === 'student' && existing.role === 'reader') {
        existing.role = 'student';
      }
      return existing;
    }

    if (!allowCreate) {
      return null;
    }

    const resolvedCanonical = resolveStudentDocId({
      uid: rawUid,
      email: normEmail,
      cccdNumber: normCccd,
      registrationId: rawUid,
      studentName: candNameStr,
      registrations: allRegistrations,
      allowLocalFallback: false,
    });

    const primaryUid =
      resolvedCanonical ||
      (hasMergeableCccd ? `khkt-cccd-${normCccd}` : '') ||
      (rawUid && rawUid.startsWith('khkt-cccd-') && rawUid.length > 'khkt-cccd-'.length
        ? rawUid
        : '') ||
      sanitizeFirestoreDocId(rawUid) ||
      (hasMergeableEmail ? sanitizeFirestoreDocId(`user-${normEmail}`) : '');

    if (!primaryUid || isPlaceholderOrGuestUid(primaryUid)) {
      return null;
    }

    const cleanCandName =
      candNameStr && !candNameStr.toLowerCase().startsWith('khkt-') ? candNameStr : '';
    const initialName =
      cleanCandName ||
      (hasMergeableEmail ? normEmail.split('@')[0] : '') ||
      (hasMergeableCccd ? `Học sinh (${normCccd})` : '');

    if (!initialName) {
      return null;
    }

    const initialAliasUids = new Set<string>([primaryUid, ...Array.from(candidateAliasIds)]);
    const created: UnifiedUserRecord = {
      uid: primaryUid,
      aliasUids: initialAliasUids,
      aliasNames: new Set([initialName]),
      aliasEmails: new Set(hasMergeableEmail ? [normEmail] : []),
      aliasCccds: new Set(hasMergeableCccd ? [normCccd] : []),
      name: initialName,
      email: hasMergeableEmail ? normEmail : '',
      role: isSystemAdminEmail
        ? 'admin'
        : candidate.role || (candClassName || hasMergeableCccd ? 'student' : 'reader'),
      className: candClassName,
      school: candSchool,
      cccdNumber: hasMergeableCccd ? normCccd : undefined,
      avatar: candAvatar,
      journalEntries: [],
      readingStats: null,
      dailyHistory: {},
      readingHistoryByDate: {},
      manualStreakBase: null,
      adminOverride: null,
      adminManagedState: null,
      personalBookshelf: [],
      readingProgressDocs: [],
      challenges: [],
      quizHistory: [],
      lastKnownDateIso: candLastKnown,
    };
    unifiedUsers.push(created);
    return created;
  };

  // A. Nạp danh sách Hồ sơ đăng ký học sinh KHKT TRƯỚC TIÊN để khóa định danh chuẩn `khkt-cccd-...` (Giữ nguyên mọi mã trường kể cả THCS-719)
  allRegistrations.forEach((reg) => {
    try {
      if (!reg || typeof reg !== 'object') return;
      const studentName = toSafeStr(
        reg.studentName || (reg as any).fullName || (reg as any).name
      );
      const cccdNumber =
        normalizeCccdKey(reg.cccdNumber || (reg as any).cccd) ||
        extractEmbeddedCccdFromId(reg.id);
      const email = normalizeEmailKey(reg.email);
      const rawRegId = !isPlaceholderOrGuestUid(reg.id) ? toSafeStr(reg.id) : '';
      const canonicalUid =
        (cccdNumber.length >= 6 ? `khkt-cccd-${cccdNumber}` : '') ||
        resolveStudentDocId({
          uid: toSafeStr(reg.uid) || rawRegId,
          email,
          cccdNumber,
          registrationId: rawRegId,
          studentName,
          registrations: allRegistrations,
          allowLocalFallback: false,
        }) ||
        rawRegId;

      if (!canonicalUid || isPlaceholderOrGuestUid(canonicalUid)) {
        return;
      }

      const u = findOrCreateUnifiedUser(
        {
          uid: canonicalUid,
          name: studentName || (email.length > 3 ? email.split('@')[0] : `Học sinh ${cccdNumber}`),
          email,
          role: 'student',
          className: toSafeStr(reg.className) || undefined,
          school: toSafeStr(reg.schoolCode || (reg as any).school) || undefined,
          cccdNumber,
          lastKnownDateIso: toSafeStr(
            reg.submittedAt || (reg as any).updatedAt || (reg as any).registeredAt
          ) || undefined,
        },
        true
      );
      if (u) {
        if (rawRegId) u.aliasUids.add(rawRegId);
        if (cccdNumber.length >= 6) {
          u.aliasUids.add(`khkt-cccd-${cccdNumber}`);
          u.aliasUids.add(`khkt-reg-${cccdNumber}`);
          u.aliasCccds.add(cccdNumber);
        }
        if (email.length > 3) u.aliasEmails.add(email);
        const safeRegUid = toSafeStr(reg.uid);
        if (safeRegUid && !isPlaceholderOrGuestUid(safeRegUid)) {
          u.aliasUids.add(safeRegUid);
        }
      }
    } catch (regErr) {
      console.error('[AdminAnalytics] Lỗi xử lý hồ sơ đăng ký KHKT:', regErr);
    }
  });

  // B. Nạp danh sách tài khoản chính thức từ nguồn phụ Backend `/api/admin/users` (nếu có)
  try {
    const res = await fetch('/api/admin/users', {
      headers: { ...adminAuthHeaders },
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      const apiUsers = Array.isArray(data?.users) ? data.users : [];
      apiUsers.forEach((u: any) => {
        try {
          if (!u || typeof u !== 'object') return;
          const candUid = toSafeStr(u.id || u.uid);
          if (!candUid || isPlaceholderOrGuestUid(candUid)) return;
          findOrCreateUnifiedUser(
            {
              uid: candUid,
              name: u.name || u.displayName || u.username,
              email: u.email,
              role:
                isPrimaryAdminAccount({ email: u.email, name: u.name, uid: candUid }) ||
                toSafeStr(u.role).toLowerCase() === 'admin'
                  ? 'admin'
                  : 'reader',
              avatar: u.avatar,
              lastKnownDateIso: u.lastLoginAt || u.createdAt,
            },
            true
          );
        } catch (apiUserErr) {
          console.error('[AdminAnalytics] Lỗi xử lý backend user:', apiUserErr);
        }
      });
    }
  } catch {
    // Nguồn phụ backend không khả dụng ở môi trường static/preview — tiếp tục đọc từ Firestore
  }

  // C. Nạp danh sách người dùng từ Cloud Firestore `/users` (Bọc try/catch từng bản ghi để 1 bản ghi lỗi không làm sập toàn bộ danh sách)
  const parseJsonFieldSafely = <T,>(
    rawVal: unknown,
    fallback: T,
    validator: (v: unknown) => boolean
  ): T => {
    if (rawVal === null || rawVal === undefined || rawVal === '') return fallback;
    if (typeof rawVal === 'object') {
      return validator(rawVal) ? (rawVal as T) : fallback;
    }
    if (typeof rawVal === 'string') {
      try {
        const parsed = JSON.parse(rawVal);
        return validator(parsed) ? (parsed as T) : fallback;
      } catch (jsonErr) {
        console.warn('[AdminAnalytics] Lỗi JSON.parse trường dữ liệu user:', jsonErr);
        return fallback;
      }
    }
    return fallback;
  };

  if (sqlSnapshot && Array.isArray(sqlSnapshot.users)) {
    sqlSnapshot.users.forEach((data) => {
      if (!data || data.mergedIntoUid) return;
      const docSnap = { id: String(data.uid || data.id || ''), data: () => data };
      try {
        const docUid = toSafeStr(data.uid || data.id || docSnap.id);
        const docName = toSafeStr(
          data.name || data.displayName || data.studentName || data.fullName || data.username
        );
        const docEmail = normalizeEmailKey(data.email || data.userEmail || data.studentEmail);
        const docCccd =
          normalizeCccdKey(data.cccdNumber || data.cccd) ||
          extractEmbeddedCccdFromId(docUid) ||
          extractEmbeddedCccdFromId(docSnap.id);

        const resolvedDocUid =
          resolveStudentDocId({
            uid: docUid,
            email: docEmail,
            cccdNumber: docCccd,
            registrationId: docSnap.id,
            studentName: docName,
            registrations: allRegistrations,
            allowLocalFallback: false,
          }) || (!isPlaceholderOrGuestUid(docUid) ? sanitizeFirestoreDocId(docUid) : '');

        if (!resolvedDocUid && docEmail.length <= 3 && docCccd.length < 6 && !docName) return;
        diagnostics.firestoreUsersCount++;

        const u = findOrCreateUnifiedUser(
          {
            uid: resolvedDocUid || docUid || docSnap.id,
            name: docName,
            email: docEmail,
            role:
              isPrimaryAdminAccount({ email: docEmail, name: docName, uid: resolvedDocUid || docUid }) ||
              toSafeStr(data.role).toLowerCase() === 'admin'
                ? 'admin'
                : toSafeStr(data.className || data.studentClass) || docCccd.length >= 6
                ? 'student'
                : 'reader',
            className: toSafeStr(data.className || data.studentClass) || undefined,
            school: toSafeStr(data.school || data.schoolCode) || undefined,
            cccdNumber: docCccd,
            avatar: toSafeStr(data.avatar || data.photoURL) || undefined,
            lastKnownDateIso: toSafeStr(data.updatedAt || data.lastLoginAt || data.createdAt) || undefined,
          },
          !isPlaceholderOrGuestUid(resolvedDocUid || docUid || docSnap.id)
        );

        if (!u) return;
        if (docUid && !isPlaceholderOrGuestUid(docUid)) u.aliasUids.add(docUid);
        if (docSnap.id && !isPlaceholderOrGuestUid(docSnap.id)) u.aliasUids.add(toSafeStr(docSnap.id));
        const safeAuthUid = toSafeStr(data.authUid);
        if (safeAuthUid && !isPlaceholderOrGuestUid(safeAuthUid)) u.aliasUids.add(safeAuthUid);
        if (docEmail.length > 3) u.aliasEmails.add(docEmail);
        if (docCccd.length >= 6) {
          u.aliasCccds.add(docCccd);
          u.aliasUids.add(`khkt-cccd-${docCccd}`);
          u.aliasUids.add(`khkt-reg-${docCccd}`);
        }

        // Hợp nhất dailyHistory và readingHistoryByDate trực tiếp trên document `/users/{docId}` theo từng ngày "YYYY-MM-DD" (lấy Math.max)
        const mergeDateMinutesAndPages = (rawKey: string, rawMinutes: unknown, rawPages?: unknown) => {
          const cleanKey = getVietnamDateKey(rawKey, '');
          const mins = Math.round(Number(rawMinutes) || 0);
          const pages = Math.round(Number(rawPages) || 0);
          if (cleanKey && mins > 0 && mins < 1440) {
            u.dailyHistory[cleanKey] = Math.max(u.dailyHistory[cleanKey] || 0, mins);
            const prevEntry = u.readingHistoryByDate[cleanKey] || { minutes: 0, pages: 0 };
            u.readingHistoryByDate[cleanKey] = {
              minutes: Math.max(prevEntry.minutes, mins),
              pages: Math.max(prevEntry.pages, pages > 0 ? pages : sanitizeSessionPages(0, mins, `${u.uid}-${cleanKey}`)),
            };
          }
        };

        if (data.dailyHistory && typeof data.dailyHistory === 'object') {
          for (const [rawKey, rawVal] of Object.entries(data.dailyHistory)) {
            const isObj = typeof rawVal === 'object' && rawVal !== null;
            mergeDateMinutesAndPages(
              rawKey,
              isObj ? (rawVal as any).minutes : rawVal,
              isObj ? (rawVal as any).pages : undefined
            );
          }
        }

        if (data.readingHistoryByDate && typeof data.readingHistoryByDate === 'object') {
          for (const [rawKey, rawVal] of Object.entries(data.readingHistoryByDate)) {
            const isObj = typeof rawVal === 'object' && rawVal !== null;
            mergeDateMinutesAndPages(
              rawKey,
              isObj ? (rawVal as any).minutes : rawVal,
              isObj ? (rawVal as any).pages : undefined
            );
          }
        }

        // Phòng ngừa dữ liệu legacy từng lưu key phẳng có dấu chấm kiểu "dailyHistory.2026-11-23"
        for (const [topKey, topVal] of Object.entries(data)) {
          if (topKey.startsWith('dailyHistory.')) {
            const extractedDate = topKey.slice('dailyHistory.'.length);
            const isObj = typeof topVal === 'object' && topVal !== null;
            mergeDateMinutesAndPages(
              extractedDate,
              isObj ? (topVal as any).minutes : topVal,
              isObj ? (topVal as any).pages : undefined
            );
          }
        }

        if (data.manualStreakBase && typeof data.manualStreakBase === 'object') {
          const candBase = data.manualStreakBase as ManualStreakBase;
          if (Number(candBase.streak) > 0) {
            if (
              !u.manualStreakBase ||
              (Number(candBase.updatedAt) || 0) >= (Number(u.manualStreakBase.updatedAt) || 0)
            ) {
              u.manualStreakBase = candBase;
            }
          }
        }

        if (data.adminOverride && typeof data.adminOverride === 'object') {
          const candOverride = data.adminOverride as AdminProfileOverrideMetadata;
          if (Number(candOverride.updatedAt) > 0) {
            if (
              !u.adminOverride ||
              (Number(candOverride.updatedAt) || 0) >= (Number(u.adminOverride.updatedAt) || 0)
            ) {
              u.adminOverride = candOverride;
            }
          }
        }

        if (data.adminManagedProfileJson) {
          const parsedManaged = parseJsonFieldSafely<AdminManagedStudentProfileState | null>(
            data.adminManagedProfileJson,
            null,
            (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
          );
          if (parsedManaged) {
            u.adminManagedState = parsedManaged;
          }
        }

        if (data.journalEntriesJson) {
          const parsedJournals = parseJsonFieldSafely<JournalEntry[]>(
            data.journalEntriesJson,
            [],
            Array.isArray
          ).filter((j) => j && !isSampleMockEntry(j));
          if (parsedJournals.length > 0) {
            const existingIds = new Set(u.journalEntries.map((j) => j.id));
            parsedJournals.forEach((pj) => {
              if (pj && pj.id && !existingIds.has(pj.id)) {
                u.journalEntries.push(pj);
              }
            });
          }
        }

        if (data.personalBookshelfJson) {
          const parsedShelf = parseJsonFieldSafely<Book[]>(
            data.personalBookshelfJson,
            [],
            Array.isArray
          );
          if (parsedShelf.length > 0) {
            const existingBookIds = new Set(u.personalBookshelf.map((b) => b.id));
            parsedShelf.forEach((b) => {
              if (b && b.id && !existingBookIds.has(b.id)) {
                u.personalBookshelf.push(b);
              }
            });
          }
        }

        if (data.challengesJson) {
          const parsedChallenges = parseJsonFieldSafely<ReadingChallenge[]>(
            data.challengesJson,
            [],
            Array.isArray
          );
          if (parsedChallenges.length > u.challenges.length) {
            u.challenges = parsedChallenges;
          }
        }

        const extractSafePositiveTotal = (raw: unknown): number => {
          const n = Math.round(Number(raw) || 0);
          if (!Number.isFinite(n) || n <= 0) return 0;
          return n >= 18000 ? n % 18000 : n;
        };
        const docTopMinutes = Math.max(
          0,
          extractSafePositiveTotal(data.totalMinutes),
          extractSafePositiveTotal(data.totalMinutesRead),
          extractSafePositiveTotal(data.minutesRead),
          extractSafePositiveTotal(data.readingTime)
        );
        const docTopPages = Math.max(
          0,
          extractSafePositiveTotal(data.totalPagesRead),
          extractSafePositiveTotal(data.totalPages),
          extractSafePositiveTotal(data.pagesRead)
        );

        // Chỉ chèn lastReadDate vào dailyHistory khi hồ sơ hoàn toàn chưa có bất kỳ ngày lịch sử nào
        // (tránh tự bịa thêm +90 phút vào ngày lastReadDate làm đội tổng phút & biểu đồ)
        const docHasAnyDailyHistory =
          (data.dailyHistory && Object.keys(data.dailyHistory).length > 0) ||
          (data.readingHistoryByDate && Object.keys(data.readingHistoryByDate).length > 0);
        if (
          !docHasAnyDailyHistory &&
          Object.keys(u.dailyHistory).length === 0 &&
          data.lastReadDate &&
          isExplicitValidDateString(data.lastReadDate) &&
          docTopMinutes > 0
        ) {
          const lastReadKey = getVietnamDateKey(data.lastReadDate, '');
          if (lastReadKey && !u.dailyHistory[lastReadKey]) {
            mergeDateMinutesAndPages(lastReadKey, Math.min(90, Math.max(1, docTopMinutes)));
          }
        }

        if (
          data.readingStatsJson ||
          docTopMinutes > 0 ||
          docTopPages > 0 ||
          data.adminOverride ||
          data.dailyHistory ||
          data.readingHistoryByDate ||
          data.manualStreakBase ||
          Number(data.streak) > 0 ||
          Number(data.currentStreak) > 0 ||
          Number(data.readingStreak) > 0
        ) {
          const parsedStats = parseJsonFieldSafely<ReadingStats | null>(
            data.readingStatsJson,
            null,
            (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
          );

          if (parsedStats?.dailyHistory && typeof parsedStats.dailyHistory === 'object') {
            for (const [k, v] of Object.entries(parsedStats.dailyHistory)) {
              const isObj = typeof v === 'object' && v !== null;
              mergeDateMinutesAndPages(
                k,
                isObj ? (v as any).minutes : v,
                isObj ? (v as any).pages : undefined
              );
            }
          }
          if (
            parsedStats?.readingHistoryByDate &&
            typeof parsedStats.readingHistoryByDate === 'object'
          ) {
            for (const [k, v] of Object.entries(parsedStats.readingHistoryByDate)) {
              const isObj = typeof v === 'object' && v !== null;
              mergeDateMinutesAndPages(
                k,
                isObj ? (v as any).minutes : v,
                isObj ? (v as any).pages : undefined
              );
            }
          }
          if (parsedStats?.manualStreakBase && Number(parsedStats.manualStreakBase.streak) > 0) {
            if (
              !u.manualStreakBase ||
              (Number(parsedStats.manualStreakBase.updatedAt) || 0) >=
                (Number(u.manualStreakBase.updatedAt) || 0)
            ) {
              u.manualStreakBase = parsedStats.manualStreakBase;
            }
          }

          const docAdminOverride: AdminProfileOverrideMetadata | undefined =
            data.adminOverride && typeof data.adminOverride === 'object'
              ? data.adminOverride
              : parsedStats?.adminOverride;
          const existingAdminOverride = u.adminOverride || u.readingStats?.adminOverride;
          const bestAdminOverride =
            docAdminOverride && existingAdminOverride
              ? (Number(docAdminOverride.updatedAt) || 0) >=
                (Number(existingAdminOverride.updatedAt) || 0)
                ? docAdminOverride
                : existingAdminOverride
              : docAdminOverride || existingAdminOverride;
          if (bestAdminOverride) {
            u.adminOverride = bestAdminOverride;
          }

          const mergedMin = Math.max(
            u.firestoreUserTotalMinutes || 0,
            docTopMinutes,
            extractSafePositiveTotal(parsedStats?.totalMinutes),
            extractSafePositiveTotal(parsedStats?.totalMinutesRead),
            extractSafePositiveTotal(parsedStats?.totalMinutesWeek)
          );
          const mergedPages = Math.max(
            u.firestoreUserTotalPages || 0,
            docTopPages,
            extractSafePositiveTotal(parsedStats?.totalPagesRead)
          );
          const mergedStreak = Math.max(
            Number(u.readingStats?.currentStreak) || 0,
            Number(u.readingStats?.streak) || 0,
            Number(data.streak) || 0,
            Number(data.currentStreak) || 0,
            Number(data.readingStreak) || 0,
            Number(parsedStats?.currentStreak) || 0,
            Number(parsedStats?.streak) || 0,
            Number(u.manualStreakBase?.streak) || 0,
            Number(bestAdminOverride?.streak) || 0
          );
          const prevLastDate = getVietnamDateKey(u.readingStats?.lastReadDate, '');
          const nextLastDate = getVietnamDateKey(parsedStats?.lastReadDate || data.lastReadDate, '');
          const mergedLastDate =
            prevLastDate && nextLastDate
              ? prevLastDate >= nextLastDate
                ? prevLastDate
                : nextLastDate
              : prevLastDate || nextLastDate;
          const mergedLongestStreak = Math.max(
            mergedStreak,
            Number(u.readingStats?.longestStreak) || 0,
            Number(parsedStats?.longestStreak) || 0,
            Number(data.longestStreak) || 0
          );
          const todayKeyNow = getVietnamDateKey();
          const prevTodayMins =
            prevLastDate === todayKeyNow ? Number(u.readingStats?.totalMinutesToday) || 0 : 0;
          const nextTodayMins =
            nextLastDate === todayKeyNow ? Number(parsedStats?.totalMinutesToday) || 0 : 0;
          const mergedTodayMins = Math.max(
            prevTodayMins,
            nextTodayMins,
            Number(u.dailyHistory[todayKeyNow]) || 0
          );
          const mergedActiveDates = Array.from(
            new Set<string>([
              ...(Array.isArray(u.readingStats?.activeDates) ? u.readingStats.activeDates : []),
              ...(Array.isArray(parsedStats?.activeDates) ? parsedStats.activeDates : []),
              ...Object.keys(u.dailyHistory),
            ])
          ).sort();

          u.firestoreUserTotalMinutes = mergedMin;
          u.firestoreUserTotalPages = mergedPages;
          u.readingStats = {
            ...(u.readingStats || {}),
            ...(parsedStats || {
              totalMinutesToday: mergedTodayMins,
              totalPagesRead: mergedPages,
              currentStreak: mergedStreak,
              totalBooksFinished: 0,
            }),
            totalMinutes: mergedMin,
            totalMinutesRead: mergedMin,
            totalMinutesWeek: mergedMin,
            totalMinutesToday: mergedTodayMins,
            totalPagesRead: mergedPages,
            currentStreak: mergedStreak,
            streak: mergedStreak,
            longestStreak: mergedLongestStreak,
            ...(mergedLastDate ? { lastReadDate: mergedLastDate } : {}),
            activeDates: mergedActiveDates,
            dailyHistory: { ...u.dailyHistory },
            readingHistoryByDate: { ...u.readingHistoryByDate },
            ...(u.manualStreakBase ? { manualStreakBase: u.manualStreakBase } : {}),
            ...(bestAdminOverride ? { adminOverride: bestAdminOverride } : {}),
          };
        }

        if (data.quizResultsJson) {
          const parsedQuizzes = parseJsonFieldSafely<any[]>(
            data.quizResultsJson,
            [],
            Array.isArray
          );
          if (parsedQuizzes.length > 0) {
            u.quizHistory.push(...parsedQuizzes);
          }
        }
        if (Array.isArray(data.quizResults)) u.quizHistory.push(...data.quizResults);
        if (Array.isArray(data.verifications)) u.quizHistory.push(...data.verifications);
        if (Array.isArray(data.submissions)) u.quizHistory.push(...data.submissions);
      } catch (docErr) {
        console.error(`[AdminAnalytics] Lỗi xử lý bản ghi users/${docSnap.id}:`, docErr);
      }
    });
  }

  // C2. Tải thêm Nhật ký Đọc sách từ Cloud SQL snapshot để không bỏ sót ngày đọc & phút đọc thực tế của học sinh
  if (sqlSnapshot && Array.isArray(sqlSnapshot.readingJournals)) {
    sqlSnapshot.readingJournals.forEach((d) => {
      const docSnap = { id: String(d?.id || ''), data: () => d };
      try {
        const jId = toSafeStr(d.id || docSnap.id);
        const studentName = toSafeStr(d.studentName || d.name || d.userName);
        const studentEmail = normalizeEmailKey(d.studentEmail || d.email || d.userEmail);
        const studentCccd = normalizeCccdKey(d.cccdNumber || d.cccd);
        const studentUid = toSafeStr(d.studentId || d.uid || d.userId);
        const studentClass = toSafeStr(d.userClass || d.studentClass || d.className);
        const resolvedDateIso = getVietnamDateKey(
          d.dateKey || d.createdAtIso || d.dateIso || d.createdAt,
          ''
        );
        if (!jId || (!studentName && !studentEmail && !studentCccd && !studentUid)) return;
        const u = findOrCreateUnifiedUser(
          {
            uid: studentUid,
            name: studentName,
            email: studentEmail,
            cccdNumber: studentCccd,
            className: studentClass || undefined,
            role: 'student',
            lastKnownDateIso: resolvedDateIso || undefined,
          },
          false
        );
        if (!u) return;
        const existingIds = new Set(u.journalEntries.map((j) => j.id));
        if (!existingIds.has(jId)) {
          u.journalEntries.push({
            id: jId,
            bookId: toSafeStr(d.bookId),
            bookTitle: toSafeStr(d.bookTitle || d.title || 'Sách đọc trên READ+'),
            author: toSafeStr(d.author || 'Tác giả'),
            quote: toSafeStr(d.favoriteQuote || d.quote || d.impressiveDetail || d.summary),
            note: toSafeStr(d.content || d.note || d.reflection || d.lessonLearned),
            createdAt: resolvedDateIso || getVietnamDateKey(),
            readingMinutes: Number(d.readingMinutes || d.minutes) || undefined,
            readingFormat: d.readingFormat,
            impressiveDetail: toSafeStr(d.impressiveDetail || d.favoriteQuote) || undefined,
            lessonLearned: toSafeStr(d.lessonLearned || d.content) || undefined,
          } as JournalEntry);
        }
      } catch {
        // Ignore single malformed journal doc
      }
    });
  }

  // D. Đối chiếu các phiên đọc với danh sách độc giả (Gộp hoặc tạo hồ sơ cho mọi học sinh có định danh hợp lệ)
  allGlobalSessions.forEach((gs) => {
    try {
      if (!gs || !hasValidReaderIdentity(gs)) return;
      findOrCreateUnifiedUser(
        {
          uid: gs.uid,
          name: gs.userName,
          email: gs.userEmail,
          cccdNumber: gs.cccdNumber,
          className: gs.studentClass,
          role: gs.studentClass || gs.cccdNumber ? 'student' : 'reader',
          lastKnownDateIso: gs.dateIso,
        },
        true
      );
    } catch (err) {
      console.error('[AdminAnalytics] Lỗi ánh xạ global session:', err);
    }
  });

  allPaperSessions.forEach((ps) => {
    try {
      if (!ps || (!toSafeStr(ps.studentName) && !toSafeStr(ps.studentEmail))) return;
      findOrCreateUnifiedUser(
        {
          uid: (ps as any).uid,
          name: ps.studentName,
          email: ps.studentEmail,
          className: ps.studentClass,
          role: 'student',
          lastKnownDateIso: ps.readingDate || ps.completedAt,
        },
        true
      );
    } catch (err) {
      console.error('[AdminAnalytics] Lỗi ánh xạ paper session:', err);
    }
  });

  // E. Đảm bảo tài khoản chính thức đang đăng nhập có mặt trong danh sách
  if (currentUser && !isPlaceholderOrGuestUid(currentUser.uid)) {
    try {
      findOrCreateUnifiedUser(
        {
          uid: currentUser.uid,
          name: currentUser.name,
          email: currentUser.email || '',
          role:
            isPrimaryAdminAccount({
              email: currentUser.email,
              name: currentUser.name,
              uid: currentUser.uid,
            }) || currentUser.role === 'admin'
              ? 'admin'
              : 'reader',
        },
        true
      );
    } catch (err) {
      console.error('[AdminAnalytics] Lỗi thêm currentUser:', err);
    }
  }

  // E2. Vòng gộp bắc cầu (Transitive Alias Merging):
  // TUYỆT ĐỐI KHÔNG gộp khi khóa bị rỗng — chỉ gộp khi CCCD >= 6 chữ số, Email > 3 ký tự, hoặc UID hợp lệ không rỗng!
  let mergedAnyInPass = true;
  let guardPasses = 0;
  while (mergedAnyInPass && guardPasses < 500) {
    mergedAnyInPass = false;
    guardPasses++;
    for (let i = 0; i < unifiedUsers.length; i++) {
      for (let j = i + 1; j < unifiedUsers.length; j++) {
        const u1 = unifiedUsers[i];
        const u2 = unifiedUsers[j];
        const c1 = normalizeCccdKey(u1.cccdNumber);
        const c2 = normalizeCccdKey(u2.cccdNumber);
        const shareCccd =
          (c1.length >= 6 && c2.length >= 6 && c1 === c2) ||
          Array.from(u1.aliasCccds).some((c) => {
            const nc = normalizeCccdKey(c);
            return nc.length >= 6 && u2.aliasCccds.has(nc);
          });

        const e1 = normalizeEmailKey(u1.email);
        const e2 = normalizeEmailKey(u2.email);
        const shareEmail =
          (e1.length > 3 && e2.length > 3 && e1 === e2) ||
          Array.from(u1.aliasEmails).some((e) => {
            const ne = normalizeEmailKey(e);
            return ne.length > 3 && u2.aliasEmails.has(ne);
          });

        const uid1 = !isPlaceholderOrGuestUid(u1.uid) ? toSafeStr(u1.uid) : '';
        const uid2 = !isPlaceholderOrGuestUid(u2.uid) ? toSafeStr(u2.uid) : '';
        const shareUid =
          (uid1 !== '' && uid2 !== '' && uid1 === uid2) ||
          (uid2 !== '' && u1.aliasUids.has(uid2)) ||
          (uid1 !== '' && u2.aliasUids.has(uid1)) ||
          Array.from(u1.aliasUids).some((rawId) => {
            const id = toSafeStr(rawId);
            return id !== '' && !isPlaceholderOrGuestUid(id) && u2.aliasUids.has(id);
          });

        if (shareCccd || shareEmail || shareUid) {
          mergeTwoUnifiedUserRecords(u1, u2);
          unifiedUsers.splice(j, 1);
          mergedAnyInPass = true;
          break;
        }
      }
      if (mergedAnyInPass) break;
    }
  }

  // ==========================================================================
  // F. LOẠI BỎ DỮ LIỆU MẪU BỊ NHÂN BẢN GIỮA NHIỀU NGƯỜI
  // ==========================================================================
  const readShelfSignatureCount = new Map<string, number>();
  const journalIdOwnersCount = new Map<string, number>();

  unifiedUsers.forEach((u) => {
    if (isPrimaryAdminAccount({ email: u.email, name: u.name, uid: u.uid })) return;
    const readBooks = u.personalBookshelf.filter((b) => b && (Number(b.currentPage) || 0) > 1);
    if (readBooks.length >= 3) {
      const sig = readBooks
        .map((b) => `${toSafeStr(b.id || b.title)}:${b.currentPage || 0}`)
        .sort()
        .join('|');
      readShelfSignatureCount.set(sig, (readShelfSignatureCount.get(sig) || 0) + 1);
    }
    u.journalEntries.forEach((j) => {
      if (j && j.id) {
        journalIdOwnersCount.set(j.id, (journalIdOwnersCount.get(j.id) || 0) + 1);
      }
    });
  });

  unifiedUsers.forEach((u) => {
    if (isPrimaryAdminAccount({ email: u.email, name: u.name, uid: u.uid })) return;
    const readBooks = u.personalBookshelf.filter((b) => b && (Number(b.currentPage) || 0) > 1);
    const shelfSig =
      readBooks.length >= 3
        ? readBooks
            .map((b) => `${toSafeStr(b.id || b.title)}:${b.currentPage || 0}`)
            .sort()
            .join('|')
        : '';

    if (shelfSig && (readShelfSignatureCount.get(shelfSig) || 0) >= 3) {
      u.personalBookshelf = [];
    }

    if (u.journalEntries.length > 0) {
      u.journalEntries = u.journalEntries.filter(
        (j) => j && j.id && (journalIdOwnersCount.get(j.id) || 0) <= 1
      );
    }
  });

  // ==========================================================================
  // G. TÍNH TOÁN CHỈ SỐ THỰC TẾ CHO TỪNG ĐỘC GIẢ TỪ NGUỒN CHUẨN DUY NHẤT FIRESTORE
  //    (Bọc try/catch riêng cho từng học sinh để 1 hồ sơ lỗi không làm trắng toàn bộ bảng Admin)
  // ==========================================================================
  const rawReaderProfiles: ReaderAnalyticsProfile[] = [];
  for (const u of unifiedUsers) {
    try {
      const aggregated = aggregateUserReadingAnalytics({
        uid: toSafeStr(u.uid),
        aliasUids: Array.from(u.aliasUids),
        aliasNames: Array.from(u.aliasNames),
        aliasEmails: Array.from(u.aliasEmails),
        aliasCccds: Array.from(u.aliasCccds),
        userName: toSafeStr(u.name),
        userEmail: toSafeStr(u.email),
        role: u.role,
        className: u.className,
        school: u.school,
        cccdNumber: u.cccdNumber,
        avatar: u.avatar,
        journalEntries: u.journalEntries,
        paperSessions: allPaperSessions,
        readingStats: u.readingStats,
        books: currentBooks,
        personalBookshelf: u.personalBookshelf,
        readingProgressDocs: u.readingProgressDocs,
        challenges: u.challenges,
        globalSessions: allGlobalSessions,
        quizHistory: u.quizHistory,
        lastKnownDateIso: u.lastKnownDateIso,
        assignmentsMap,
        firestoreUserTotalMinutes: u.firestoreUserTotalMinutes,
        firestoreUserTotalPages: u.firestoreUserTotalPages,
        dailyHistory: u.dailyHistory,
        readingHistoryByDate: u.readingHistoryByDate,
        manualStreakBase: u.manualStreakBase,
        adminOverride: u.adminOverride,
        adminManagedState: u.adminManagedState,
      });
      rawReaderProfiles.push(aggregated);
    } catch (userAggErr) {
      recordFetchError(`aggregate:${toSafeStr(u?.uid || u?.name) || 'unknown'}`, userAggErr);
    }
  }

  const readerProfiles = ensureStrictUniqueReadersList(rawReaderProfiles);

  readerProfiles.sort((a, b) => {
    if (b.totalMinutes !== a.totalMinutes) return b.totalMinutes - a.totalMinutes;
    if (b.booksReadCount !== a.booksReadCount) return b.booksReadCount - a.booksReadCount;
    if (b.quizzesCompletedCount !== a.quizzesCompletedCount) {
      return b.quizzesCompletedCount - a.quizzesCompletedCount;
    }
    if (b.totalSessions !== a.totalSessions) return b.totalSessions - a.totalSessions;
    return a.name.localeCompare(b.name, 'vi');
  });

  // ==========================================================================
  // TÌM CÁC PHIÊN ĐỌC CHƯA ĐỊNH DANH (RAW DATA INSPECTOR) ĐỂ ADMIN GÁN LẠI
  // ==========================================================================
  const unassignedRecords: UnassignedReadingRecord[] = [];

  allGlobalSessions.forEach((gs) => {
    if (!gs || typeof gs !== 'object') return;
    if (
      isPrimaryAdminAccount({ email: gs.userEmail, name: gs.userName, uid: gs.uid }) &&
      !assignmentsMap[gs.id]
    ) {
      return;
    }

    const cleanMins = sanitizeSessionMinutes(gs.minutes);
    if (cleanMins <= 0 && gs.source !== 'quiz') return;

    const matchedAnyUser = unifiedUsers.some((u) =>
      doesRecordMatchUser(
        {
          id: gs.id,
          uid: gs.uid,
          userEmail: gs.userEmail,
          userName: gs.userName,
          cccdNumber: gs.cccdNumber,
        },
        {
          uid: u.uid,
          aliasUids: Array.from(u.aliasUids),
          aliasNames: Array.from(u.aliasNames),
          userEmail: u.email,
          userName: u.name,
          cccdNumber: u.cccdNumber,
        },
        assignmentsMap
      )
    );

    if (!matchedAnyUser) {
      const dateIso = normalizeToVietnamDateIso(gs.dateIso, gs.timestampMs);
      const mins = cleanMins > 0 ? cleanMins : 10;
      unassignedRecords.push({
        id: gs.id,
        rawUid: gs.uid || 'guest',
        rawName: gs.userName || 'Chưa rõ tên',
        rawEmail: gs.userEmail || '',
        rawCccd: gs.cccdNumber,
        bookTitle: gs.bookTitle || 'Phiên đọc sách',
        author: gs.author || 'Tác giả',
        minutes: mins,
        pagesRead: sanitizeSessionPages(gs.pagesRead, mins),
        dateIso,
        displayDate: formatIsoToVnDate(dateIso),
        sourceLabel:
          gs.source === 'quiz'
            ? 'Bài thi Quiz'
            : gs.source === 'paper_camera'
            ? 'Camera Sách giấy'
            : gs.source === 'journal'
            ? 'Nhật ký đọc'
            : 'Bộ đếm Ebook',
        sourceType: gs.source || 'ebook_timer',
        verificationScore: gs.verificationScore,
      });
    }
  });

  allPaperSessions.forEach((ps) => {
    if (!ps || typeof ps !== 'object') return;
    const matchedAnyUser = unifiedUsers.some((u) =>
      doesRecordMatchUser(
        {
          id: ps.id,
          uid: (ps as any).uid,
          userEmail: ps.studentEmail,
          userName: ps.studentName,
          cccdNumber: (ps as any).cccdNumber,
        },
        {
          uid: u.uid,
          aliasUids: Array.from(u.aliasUids),
          aliasNames: Array.from(u.aliasNames),
          userEmail: u.email,
          userName: u.name,
          cccdNumber: u.cccdNumber,
        },
        assignmentsMap
      )
    );

    if (!matchedAnyUser) {
      const dateIso = normalizeToVietnamDateIso(ps.readingDate || ps.completedAt, ps.updatedAtMs);
      const mins = sanitizeSessionMinutes(ps.durationMinutes) || 15;
      unassignedRecords.push({
        id: ps.id,
        rawUid: String((ps as any).uid || 'guest-paper'),
        rawName: ps.studentName || 'Học sinh chưa định danh',
        rawEmail: ps.studentEmail || '',
        bookTitle: ps.bookTitle || 'Sách giấy thư viện',
        author: ps.author || 'Tác giả',
        minutes: mins,
        pagesRead: sanitizeSessionPages(ps.pagesReadCount, mins),
        dateIso,
        displayDate: formatIsoToVnDate(dateIso),
        sourceLabel: 'Camera Sách giấy & Xác minh AI',
        sourceType: 'paper_camera',
        verificationScore: ps.verificationScore,
        summaryNote: ps.q1Summary,
      });
    }
  });

  diagnostics.unassignedRecordsCount = unassignedRecords.length;

  // Tổng hợp Biểu đồ 7 ngày & 4 tuần Toàn hệ thống trực tiếp từ dữ liệu ĐÃ HỢP NHẤT của từng học sinh
  const systemCharts = buildSystemReadingChartSeries(readerProfiles);
  const systemDaily7Days = systemCharts.dailySeries7Days;
  const systemWeekly4Weeks = systemCharts.weeklySeries4Weeks;

  const totalMinutesAllTime = readerProfiles.reduce((sum, p) => sum + p.totalMinutes, 0);
  const totalMinutes7Days = systemCharts.totalMinutes7Days;
  const totalPagesAllTime = readerProfiles.reduce((sum, p) => sum + p.totalPages, 0);
  const totalBooksRead = readerProfiles.reduce((sum, p) => sum + p.booksReadCount, 0);
  const totalSessions = readerProfiles.reduce((sum, p) => sum + p.totalSessions, 0);
  const totalPaperVerifications = readerProfiles.reduce(
    (sum, p) => sum + p.quizzesCompletedCount,
    0
  );
  const activeReaders7Days = readerProfiles.filter(
    (p) => p.totalMinutes > 0 || p.booksReadCount > 0
  ).length;

  return {
    totalReaders: readerProfiles.length,
    activeReaders7Days,
    totalMinutesAllTime,
    totalMinutes7Days,
    totalPagesAllTime,
    totalBooksRead,
    totalSessions,
    totalPaperVerifications,
    dailySeries7Days: systemDaily7Days,
    weeklySeries4Weeks: systemWeekly4Weeks,
    readerProfiles,
    unassignedRecords,
    rawSourcesDiagnostics: diagnostics,
    fetchErrors,
    quotaExceeded: quotaExhausted,
  };
}

// ============================================================================
// CÔNG CỤ GÁN PHIÊN ĐỌC CHƯA ĐỊNH DANH CHO ĐỘC GIẢ (RAW DATA INSPECTOR)
// ============================================================================

export async function assignUnassignedRecordToReader(params: {
  record: UnassignedReadingRecord;
  targetReader: ReaderAnalyticsProfile;
}): Promise<void> {
  const { record, targetReader } = params;
  const currentMap = loadAdminSessionAssignments();
  currentMap[record.id] = {
    targetUid: targetReader.uid,
    targetName: targetReader.name,
    targetEmail: targetReader.email || '',
    targetCccd: targetReader.cccdNumber,
    targetClass: targetReader.className,
    assignedAt: new Date().toISOString(),
  };
  saveAdminSessionAssignments(currentMap);

  recordGlobalReadingSession({
    id: record.id,
    uid: targetReader.uid,
    userEmail: targetReader.email || '',
    userName: targetReader.name,
    cccdNumber: targetReader.cccdNumber,
    studentClass: targetReader.className,
    dateIso: record.dateIso,
    minutes: sanitizeSessionMinutes(record.minutes) || 10,
    pagesRead: sanitizeSessionPages(record.pagesRead, sanitizeSessionMinutes(record.minutes) || 10),
    bookTitle: record.bookTitle,
    author: record.author,
    source: record.sourceType === 'loan' ? 'paper_camera' : record.sourceType,
    verificationScore: record.verificationScore,
  });

  try {
    await fetch('/api/khkt/reading-sessions/assign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recordId: record.id,
        targetUid: targetReader.uid,
        targetName: targetReader.name,
        targetEmail: targetReader.email || '',
        targetCccd: targetReader.cccdNumber || '',
        targetClass: targetReader.className || '',
      }),
    });
  } catch {
    // Ignore network errors
  }
}

export async function cleanAndRecalculateSystemAnalytics(_params?: {
  adminEmail?: string;
  adminUid?: string;
}): Promise<{ cleanedSessionsCount: number }> {
  const { fixedRecordsCount } = await runPermanentDataSanitizationMigration(true);
  return { cleanedSessionsCount: fixedRecordsCount };
}

// ============================================================================
// CÔNG CỤ "CHỈNH SỬA HỒ SƠ" NHANH CHO ADMIN (THÊM / SỬA / XÓA TỪNG PHIÊN ĐỌC & SÁCH)
// Dữ liệu lưu riêng biệt hoàn toàn theo từng học sinh, không ảnh hưởng học sinh khác
// ============================================================================

export async function addAdminStudentReadingSession(
  profile: ReaderAnalyticsProfile,
  input: {
    bookId?: string;
    bookTitle: string;
    author?: string;
    dateIso?: string;
    minutes: number;
    pagesRead?: number;
    format?: 'Ebook' | 'Sách giấy' | 'Thư viện trường';
    verificationScore?: number;
    summaryNote?: string;
  }
): Promise<void> {
  const cleanTitle = String(input.bookTitle || '').trim();
  if (!cleanTitle) return;

  const cleanMins = Math.max(1, Math.min(240, Math.round(Number(input.minutes) || 15)));
  const dateIso = normalizeToDateIso(input.dateIso);
  const sessId = `custom-${profile.uid.slice(0, 10)}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;

  const cleanPages =
    input.pagesRead && input.pagesRead > 0 && input.pagesRead !== cleanMins
      ? Math.max(1, Math.min(250, Math.round(input.pagesRead)))
      : sanitizeSessionPages(0, cleanMins, `${profile.uid}-${cleanTitle}-${dateIso}-${sessId}`);

  const currentState = loadAdminManagedStudentState(profile.uid, profile.aliasUids || []);

  // Nếu cuốn sách này trước đó nằm trong danh sách xóa thì gỡ khỏi danh sách xóa
  const nextDeletedBooks = currentState.deletedBookTitles.filter(
    (t) => t.trim().toLowerCase() !== cleanTitle.toLowerCase()
  );

  const newRecord: AdminManagedSessionRecord = {
    id: sessId,
    bookId: input.bookId,
    bookTitle: cleanTitle,
    author: String(input.author || 'Tác giả').trim(),
    dateIso,
    minutes: cleanMins,
    pagesRead: cleanPages,
    format: input.format || 'Ebook',
    verificationScore:
      typeof input.verificationScore === 'number' && input.verificationScore > 0
        ? Math.min(100, Math.max(10, Math.round(input.verificationScore)))
        : undefined,
    summaryNote: input.summaryNote,
  };

  removePersistedReaderFromOverrideCache(profile.uid, profile.aliasUids || []);
  await saveAdminManagedStudentState(profile.uid, profile.aliasUids || [], {
    ...currentState,
    deletedBookTitles: nextDeletedBooks,
    addedSessions: [newRecord, ...currentState.addedSessions],
  });
}

export async function updateAdminStudentReadingSession(
  profile: ReaderAnalyticsProfile,
  sessionId: string,
  updates: {
    minutes: number;
    pagesRead?: number;
    bookTitle?: string;
    author?: string;
    dateIso?: string;
    format?: 'Ebook' | 'Sách giấy' | 'Thư viện trường';
    verificationScore?: number;
  }
): Promise<void> {
  removePersistedReaderFromOverrideCache(profile.uid, profile.aliasUids || []);
  const cleanMins = Math.max(1, Math.min(240, Math.round(Number(updates.minutes) || 15)));
  const seedKey = `${profile.uid}-${updates.bookTitle || sessionId}-edit`;
  const cleanPages =
    updates.pagesRead && updates.pagesRead > 0 && updates.pagesRead !== cleanMins
      ? Math.max(1, Math.min(250, Math.round(updates.pagesRead)))
      : sanitizeSessionPages(updates.pagesRead || 0, cleanMins, seedKey);

  const currentState = loadAdminManagedStudentState(profile.uid, profile.aliasUids || []);

  // Nếu là phiên đọc do Admin thêm thì cập nhật trực tiếp trong addedSessions
  const addedIdx = currentState.addedSessions.findIndex((s) => s.id === sessionId);
  if (addedIdx >= 0) {
    const nextAdded = [...currentState.addedSessions];
    nextAdded[addedIdx] = {
      ...nextAdded[addedIdx],
      minutes: cleanMins,
      pagesRead: cleanPages,
      bookTitle: updates.bookTitle?.trim() || nextAdded[addedIdx].bookTitle,
      author: updates.author?.trim() || nextAdded[addedIdx].author,
      dateIso: updates.dateIso || nextAdded[addedIdx].dateIso,
      format: updates.format || nextAdded[addedIdx].format,
      verificationScore:
        updates.verificationScore !== undefined
          ? updates.verificationScore
          : nextAdded[addedIdx].verificationScore,
    };
    await saveAdminManagedStudentState(profile.uid, profile.aliasUids || [], {
      ...currentState,
      addedSessions: nextAdded,
    });
    return;
  }

  // Ngược lại lưu vào editedSessionsMap của riêng học sinh này
  const nextEditedMap = {
    ...currentState.editedSessionsMap,
    [sessionId]: {
      ...(currentState.editedSessionsMap[sessionId] || {}),
      minutes: cleanMins,
      pagesRead: cleanPages,
      ...(updates.bookTitle ? { bookTitle: updates.bookTitle.trim() } : {}),
      ...(updates.author ? { author: updates.author.trim() } : {}),
      ...(updates.dateIso ? { dateIso: updates.dateIso } : {}),
      ...(updates.format ? { format: updates.format } : {}),
      ...(updates.verificationScore !== undefined
        ? { verificationScore: updates.verificationScore }
        : {}),
    },
  };

  await saveAdminManagedStudentState(profile.uid, profile.aliasUids || [], {
    ...currentState,
    editedSessionsMap: nextEditedMap,
  });
}

export const PERSISTED_READERS_STORAGE_KEY = 'readplus_readers_table_state_v3';
export const DIRECT_READER_OVERRIDES_STORAGE_KEY = 'readplus_reader_direct_overrides_v3';

let hasPurgedLegacyFakeStorage = false;
export function purgeLegacyFakeReadersStorageOnce(): void {
  if (hasPurgedLegacyFakeStorage) return;
  hasPurgedLegacyFakeStorage = true;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem('readplus_readers_table_state_v1');
      window.localStorage.removeItem('readplus_readers_table_state_v2');
      window.localStorage.removeItem('readers');
      window.localStorage.removeItem('readplus_reader_direct_overrides_v1');
      window.localStorage.removeItem('readplus_reader_direct_overrides_v2');
    }
  } catch {
    // Ignore storage errors
  }
}

export interface DirectReaderOverride {
  uid: string;
  targetName?: string;
  totalMinutes: number;
  totalPages: number;
  streak: number;
  minutesToday: number;
  historicalDateIso: string;
  bookTitle: string;
  bookAuthor?: string;
  updatedAt: string;
  updatedAtMs?: number;
  isDirectAdminOverride?: boolean;
}

export function loadDirectReaderOverridesMap(): Record<string, DirectReaderOverride> {
  try {
    purgeLegacyFakeReadersStorageOnce();
    const raw = safeGetItem(DIRECT_READER_OVERRIDES_STORAGE_KEY);
    return safeParseJson<Record<string, DirectReaderOverride>>(
      raw,
      {},
      (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
    );
  } catch {
    return {};
  }
}

/**
 * Lưu thông tin khôi phục CHỈ cho đúng `uid` của tài khoản được chọn.
 * Tuyệt đối KHÔNG ghi đè sang `aliasUids` để tránh lỗi cập nhật dây chuyền sang các tài khoản khác.
 */
export function saveDirectReaderOverrideToStorage(
  _uid: string,
  _override: DirectReaderOverride
): void {
  // No-op: Firestore is the single source of truth; never cache overrides in localStorage
}

/**
 * Đảm bảo mỗi độc giả trong danh sách có một `uid` chuẩn duy nhất (không bao giờ trùng lặp giữa 2 người)
 * và lọc bỏ hoàn toàn các tài khoản ma / guest / placeholder.
 */
export function ensureStrictUniqueReadersList(
  list: ReaderAnalyticsProfile[]
): ReaderAnalyticsProfile[] {
  if (!Array.isArray(list) || list.length === 0) return [];

  const aliasCountMap = new Map<string, number>();

  list.forEach((r) => {
    if (!r || typeof r !== 'object') return;
    (Array.isArray(r.aliasUids) ? r.aliasUids : []).forEach((rawAl) => {
      const al = toSafeStr(rawAl);
      if (al) aliasCountMap.set(al, (aliasCountMap.get(al) || 0) + 1);
    });
  });

  const usedUids = new Set<string>();
  const result: ReaderAnalyticsProfile[] = [];

  for (const r of list) {
    if (!r || typeof r !== 'object') continue;
    let uniqueUid = toSafeStr(r.uid);
    const cccdClean = normalizeCccdKey(r.cccdNumber);

    if ((!uniqueUid || isPlaceholderOrGuestUid(uniqueUid)) && cccdClean.length >= 6) {
      uniqueUid = `khkt-cccd-${cccdClean}`;
    }

    // TUYỆT ĐỐI KHÔNG tự sinh "reader-..." hay chấp nhận tài khoản ma
    if (!uniqueUid || isPlaceholderOrGuestUid(uniqueUid) || usedUids.has(uniqueUid)) {
      continue;
    }

    usedUids.add(uniqueUid);

    const cleanAliases = (Array.isArray(r.aliasUids) ? r.aliasUids : [])
      .map((al) => toSafeStr(al))
      .filter((al) => al && !isPlaceholderOrGuestUid(al) && (aliasCountMap.get(al) || 0) <= 1);

    result.push({
      ...r,
      uid: uniqueUid,
      aliasUids: [uniqueUid, ...cleanAliases.filter((a) => a !== uniqueUid)],
    });
  }

  return result;
}

/**
 * Lọc trùng danh sách lịch sử phiên đọc của 1 học sinh theo sessionId,
 * sau đó tính lại (recalculate) trực tiếp 100% các chỉ số từ Firestore.
 */
export function recalculateReaderProfileFromDeduplicatedSessions(
  profile: ReaderAnalyticsProfile,
  sessionsInput: NormalizedReadingSession[]
): {
  updatedProfile: ReaderAnalyticsProfile;
  removedCount: number;
} {
  const todayIso = toLocalDateIso(new Date());
  const rawList = Array.isArray(sessionsInput) ? sessionsInput : [];
  const profileNameClean = normalizeNameNoAccent(profile.name);

  // 1. Lọc bỏ các phiên đọc ảo (prog-, shelf-, auto-, stats-hist-) hoặc phiên đọc của học sinh khác bị lẫn vào
  const validCandidates = rawList
    .filter((s) => {
      if (!s || typeof s !== 'object') return false;
      const sId = String(s.id || '');
      if (
        sId.startsWith('auto-b-') ||
        sId.startsWith('auto-j-') ||
        sId.startsWith('global-auto-') ||
        sId.startsWith('prog-') ||
        sId.startsWith('shelf-') ||
        sId.startsWith('stats-hist-')
      ) {
        return false;
      }
      const mins = sanitizeSessionMinutes(s.minutes);
      if (mins <= 0 || mins >= 300) return false;

      const sNameClean = normalizeNameNoAccent(s.userName);
      if (
        profileNameClean &&
        profileNameClean.length >= 4 &&
        sNameClean &&
        sNameClean.length >= 4 &&
        sNameClean !== profileNameClean &&
        !sNameClean.includes(profileNameClean) &&
        !profileNameClean.includes(sNameClean)
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => (b.timestampMs || 0) - (a.timestampMs || 0));

  // 2. Lọc trùng CHỈ theo unique sessionId (id) hoặc trùng cả (uid/email + bookTitle + minutes) với timestampMs cách nhau dưới 5000ms
  const seenSessionIdKeys = new Set<string>();
  const deduplicatedSessions: NormalizedReadingSession[] = [];

  for (let idx = 0; idx < validCandidates.length; idx++) {
    const s = validCandidates[idx];
    const dIso = normalizeToDateIso(s.dateIso);
    const cleanTitle = String(s.bookTitle || 'Sách đang đọc trên READ+').trim();
    const canonicalTitle = cleanTitle
      .toLowerCase()
      .replace(/\s*\(.*?\)/g, '')
      .trim();
    if (!dIso || !canonicalTitle) continue;

    const rawSid = String(s.id || '').replace(/^global-/, '').trim();
    const uniqueSessionKey =
      rawSid || `${profile.uid}|${dIso}|${canonicalTitle}|${s.timestampMs || 0}|${s.minutes}|${idx}`;
    if (seenSessionIdKeys.has(uniqueSessionKey)) {
      continue;
    }

    const cleanMins = sanitizeSessionMinutes(s.minutes);
    const sTs = Number(s.timestampMs) || 0;
    const isNetworkDoubleSubmit = deduplicatedSessions.some((existing) => {
      const existingBKey = String(existing.bookTitle || '')
        .toLowerCase()
        .replace(/\s*\(.*?\)/g, '')
        .trim();
      if (existingBKey !== canonicalTitle || existing.minutes !== cleanMins) {
        return false;
      }
      const existingTs = Number(existing.timestampMs) || 0;
      return sTs > 0 && existingTs > 0 && Math.abs(sTs - existingTs) < 5000;
    });
    if (isNetworkDoubleSubmit) {
      continue;
    }

    const cleanPages = sanitizeSessionPages(
      s.pagesRead,
      cleanMins,
      `${profile.uid}-${canonicalTitle}-${dIso}-${uniqueSessionKey}`
    );

    seenSessionIdKeys.add(uniqueSessionKey);

    deduplicatedSessions.push({
      ...s,
      id: s.id || uniqueSessionKey,
      uid: profile.uid,
      userName: profile.name,
      userEmail:
        profile.role !== 'admin' && s.userEmail === 'doanthanhsang26@gmail.com'
          ? profile.email || ''
          : s.userEmail || profile.email || '',
      dateIso: dIso,
      displayDate: formatIsoToVnDate(dIso),
      bookTitle: cleanTitle,
      author: String(s.author || 'Tác giả').trim(),
      minutes: cleanMins,
      pagesRead: cleanPages,
      isRealTimeTodaySession: dIso === todayIso,
    });
  }

  const removedCount = Math.max(0, rawList.length - deduplicatedSessions.length);

  // 3. Gom nhóm danh sách sách đã đọc trực tiếp từ deduplicatedSessions
  const groupedBooksMap = new Map<string, BookReadRecord>();
  for (const sess of deduplicatedSessions) {
    const cleanTitle = String(sess.bookTitle || 'Sách đang đọc trên READ+').trim();
    const canonicalKey = cleanTitle
      .toLowerCase()
      .replace(/\s*\(.*?\)/g, '')
      .trim();
    if (!canonicalKey) continue;

    const existing = groupedBooksMap.get(canonicalKey);
    const format: BookReadRecord['format'] = sess.libraryCode
      ? 'Thư viện trường'
      : sess.source === 'paper_camera'
      ? 'Sách giấy'
      : 'Ebook';

    if (!existing) {
      groupedBooksMap.set(canonicalKey, {
        id: sess.bookId || `book-${canonicalKey.replace(/\s+/g, '-')}`,
        title: cleanTitle,
        author: sess.author || 'Tác giả',
        format,
        pagesRead: sess.pagesRead,
        totalPages: Math.max(50, sess.pagesRead + 20),
        minutesSpent: sess.minutes,
        totalMinutes: sess.minutes,
        lastReadDateIso: sess.dateIso,
        lastReadLabel: sess.displayDate,
        lastReadDate: sess.displayDate,
        verificationScore: sess.verificationScore,
        libraryCode: sess.libraryCode,
      });
    } else {
      const nextMins = existing.minutesSpent + sess.minutes;
      const nextPages = existing.pagesRead + sess.pagesRead;
      const latestIso =
        sess.dateIso >= existing.lastReadDateIso ? sess.dateIso : existing.lastReadDateIso;
      groupedBooksMap.set(canonicalKey, {
        ...existing,
        minutesSpent: nextMins,
        totalMinutes: nextMins,
        pagesRead: nextPages,
        totalPages: Math.max(existing.totalPages, nextPages + 15),
        lastReadDateIso: latestIso,
        lastReadLabel: formatIsoToVnDate(latestIso),
        lastReadDate: formatIsoToVnDate(latestIso),
        verificationScore: existing.verificationScore ?? sess.verificationScore,
        libraryCode: existing.libraryCode || sess.libraryCode,
      });
    }
  }

  const nextBooksReadList = Array.from(groupedBooksMap.values()).sort((a, b) =>
    a.lastReadDateIso < b.lastReadDateIso ? 1 : -1
  );

  // 4. Tính lại (recalculate) trực tiếp từ dữ liệu Firestore của profile (bảo toàn dailyHistory, manualStreakBase & adminOverride)
  const mergedDailyHistory: Record<string, number> = buildNormalizedDailyHistoryMap(
    profile.dailyHistory
  );
  const sessionMinsByDate: Record<string, number> = {};
  for (const s of deduplicatedSessions) {
    const cleanMins = sanitizeSessionMinutes(s.minutes);
    if (cleanMins > 0) {
      const dKey = normalizeToVietnamDateIso(s.dateIso, s.timestampMs, '');
      if (dKey) {
        s.dateIso = dKey;
        s.displayDate = formatIsoToVnDate(dKey);
        sessionMinsByDate[dKey] = (sessionMinsByDate[dKey] || 0) + cleanMins;
      }
    }
  }
  for (const [dKey, sMins] of Object.entries(sessionMinsByDate)) {
    mergedDailyHistory[dKey] = Math.max(mergedDailyHistory[dKey] || 0, sMins);
  }
  const dailyHistorySumMinutes = Object.values(mergedDailyHistory).reduce(
    (sum, m) => sum + (Number(m) || 0),
    0
  );

  const sessionsSumMinutes = deduplicatedSessions.reduce((sum, s) => sum + s.minutes, 0);
  const sessionsSumPages = deduplicatedSessions.reduce((sum, s) => sum + s.pagesRead, 0);
  const rawPrevMinutes = Math.max(
    Number(profile.totalMinutes) || 0,
    Number(profile.totalMinutesRead) || 0
  );
  const prevSafeMinutes = rawPrevMinutes > 0 && rawPrevMinutes < 18000 ? rawPrevMinutes : 0;
  const rawPrevPages = Math.max(
    Number(profile.totalPages) || 0,
    Number(profile.totalPagesRead) || 0
  );
  const prevSafePages = rawPrevPages > 0 && rawPrevPages < 18000 ? rawPrevPages : 0;

  let totalMinutes = Math.max(sessionsSumMinutes, dailyHistorySumMinutes, prevSafeMinutes);
  let totalPages = Math.max(sessionsSumPages, prevSafePages);

  if (profile.adminOverride && Number(profile.adminOverride.updatedAt) > 0) {
    const overrideAtMs = Number(profile.adminOverride.updatedAt) || 0;
    const sessionsAfterOverride = deduplicatedSessions.filter(
      (s) =>
        (Number(s.timestampMs) || 0) > overrideAtMs + 2000 &&
        !String(s.id || '').startsWith('sess-direct-') &&
        !String(s.id || '').startsWith('gs-restored-')
    );
    const addedMinutesAfterOverride = sessionsAfterOverride.reduce((sum, s) => sum + s.minutes, 0);
    const addedPagesAfterOverride = sessionsAfterOverride.reduce((sum, s) => sum + s.pagesRead, 0);
    const overrideMinutesVal =
      typeof profile.adminOverride.totalMinutes === 'number' &&
      Number.isFinite(profile.adminOverride.totalMinutes)
        ? Math.round(profile.adminOverride.totalMinutes)
        : -1;
    const hasRealReadingData = sessionsSumMinutes > 0 || dailyHistorySumMinutes > 0;
    if (overrideMinutesVal > 0) {
      totalMinutes = Math.max(
        overrideMinutesVal + addedMinutesAfterOverride,
        sessionsSumMinutes,
        dailyHistorySumMinutes
      );
    } else if (overrideMinutesVal === 0 && !hasRealReadingData) {
      totalMinutes = addedMinutesAfterOverride;
    }
    if (
      typeof profile.adminOverride.totalPages === 'number' &&
      Number.isFinite(profile.adminOverride.totalPages) &&
      profile.adminOverride.totalPages > 0
    ) {
      totalPages = Math.max(
        Math.round(Number(profile.adminOverride.totalPages)) + addedPagesAfterOverride,
        sessionsSumPages
      );
    }
  }

  const totalSessions = deduplicatedSessions.length;
  const sessionTodayMins = deduplicatedSessions
    .filter((s) => s.dateIso === todayIso)
    .reduce((sum, s) => sum + s.minutes, 0);
  const minutesToday = Math.min(
    totalMinutes,
    Math.max(sessionTodayMins, Number(mergedDailyHistory[todayIso]) || 0)
  );
  if (minutesToday > 0) {
    mergedDailyHistory[todayIso] = Math.max(mergedDailyHistory[todayIso] || 0, minutesToday);
  }

  const nextDaily7Days = buildContinuous7DaysSeries(
    deduplicatedSessions,
    new Date(),
    mergedDailyHistory
  );
  const nextWeekly4Weeks = buildContinuous4WeeksSeries(
    deduplicatedSessions,
    new Date(),
    mergedDailyHistory
  );
  const minutesThisWeek = nextDaily7Days.reduce((sum, d) => sum + d.minutes, 0);

  const allActiveDatesSet = new Set<string>();
  deduplicatedSessions.forEach((s) => {
    if (s.minutes > 0 && s.dateIso) {
      const cleanDate = getVietnamDateKey(s.dateIso, '');
      if (cleanDate) allActiveDatesSet.add(cleanDate);
    }
  });
  for (const [dKey, mins] of Object.entries(mergedDailyHistory)) {
    if ((Number(mins) || 0) > 0) {
      const cleanDate = getVietnamDateKey(dKey, '');
      if (cleanDate) allActiveDatesSet.add(cleanDate);
    }
  }
  const uniqueDatesDesc = Array.from(allActiveDatesSet).sort((a, b) => (a > b ? -1 : 1));

  const prevProfileStreak = Math.max(
    Number(profile.currentStreak) || 0,
    Number(profile.streakDays) || 0
  );

  const calculatedStreak = calculateStreak({
    activeDateKeys: uniqueDatesDesc,
    dailyHistory: mergedDailyHistory,
    todayKey: todayIso,
    adminOverride: profile.adminOverride || null,
    manualStreakBase: profile.manualStreakBase || null,
    fallbackStreak: totalMinutes > 0 ? Math.max(1, prevProfileStreak) : prevProfileStreak,
  });

  const lastActiveIso = uniqueDatesDesc[0] || profile.lastActiveIso || todayIso;
  const lastActiveLabel = uniqueDatesDesc[0]
    ? formatIsoToVnDate(uniqueDatesDesc[0])
    : profile.lastActiveLabel || 'Chưa có phiên đọc';

  const updatedProfile: ReaderAnalyticsProfile = {
    ...profile,
    lastActiveIso,
    lastActiveLabel,
    lastActiveDate: lastActiveLabel,
    totalMinutes,
    totalMinutesRead: totalMinutes,
    minutesToday,
    minutesThisWeek,
    totalPages,
    totalPagesRead: totalPages,
    totalSessions,
    booksReadCount: nextBooksReadList.length,
    booksBorrowedCount: Math.min(profile.booksBorrowedCount || 0, nextBooksReadList.length),
    streakDays: calculatedStreak,
    currentStreak: calculatedStreak,
    dailyHistory: mergedDailyHistory,
    booksReadList: nextBooksReadList,
    rawSessions: deduplicatedSessions,
    recentSessions: deduplicatedSessions.slice(0, 40),
    dailySeries7Days: nextDaily7Days,
    dailySeries: nextDaily7Days,
    weeklySeries4Weeks: nextWeekly4Weeks,
    weeklySeries: nextWeekly4Weeks,
  };

  return { updatedProfile, removedCount };
}

export function applyDirectOverrideToProfileObject(
  profile: ReaderAnalyticsProfile,
  override: DirectReaderOverride,
  forceManualEdit = false
): ReaderAnalyticsProfile {
  const cleanDayMinutes = Math.max(0, Math.min(90, Math.round(Number(override.minutesToday) || 0)));
  const dateIso = normalizeToDateIso(override.historicalDateIso);
  const displayDate = formatIsoToVnDate(dateIso);
  const todayIso = getVietnamDateKey();
  const cleanBookTitle =
    (override.bookTitle || '').trim() ||
    profile.booksReadList[0]?.title ||
    'Sách đang đọc trên READ+';
  const cleanBookAuthor =
    (override.bookAuthor || '').trim() ||
    profile.booksReadList[0]?.author ||
    'Tác giả';

  // Bước 1: Lấy danh sách lịch sử hiện tại của học sinh đã lọc trùng theo sessionId
  const { updatedProfile: cleanBaseProfile } =
    recalculateReaderProfileFromDeduplicatedSessions(profile, profile.rawSessions || []);

  // Bước 2: Upsert theo sessionId `sess-direct-${profile.uid}-${dateIso}` và cập nhật dailyHistory[dateIso] nếu cleanDayMinutes > 0
  const existingSessions = cleanBaseProfile.rawSessions || [];
  let nextSessions: NormalizedReadingSession[] = existingSessions;
  const nextDailyHistory: Record<string, number> = {
    ...(cleanBaseProfile.dailyHistory || {}),
  };

  if (cleanDayMinutes > 0) {
    nextDailyHistory[dateIso] = cleanDayMinutes;
    const dayPages = sanitizeSessionPages(
      0,
      cleanDayMinutes,
      `${profile.uid}-${cleanBookTitle}-${dateIso}`
    );
    const directSessionId = `sess-direct-${profile.uid}-${dateIso}`;
    const upsertedSession: NormalizedReadingSession = {
      id: directSessionId,
      uid: profile.uid,
      userName: profile.name,
      userEmail: profile.email || '',
      cccdNumber: profile.cccdNumber,
      studentClass: profile.className,
      dateIso,
      displayDate,
      timestampMs: override.updatedAtMs || Date.now(),
      bookId: `book-direct-${cleanBookTitle.toLowerCase().replace(/\s+/g, '-')}`,
      bookTitle: cleanBookTitle,
      author: cleanBookAuthor,
      minutes: cleanDayMinutes,
      pagesRead: dayPages,
      source: 'ebook_timer',
      isRealTimeTodaySession: dateIso === todayIso,
    };

    const hasExistingDirectSession = existingSessions.some((s) => s.id === directSessionId);
    if (hasExistingDirectSession) {
      nextSessions = existingSessions.map((s) =>
        s.id === directSessionId ? upsertedSession : s
      );
    } else {
      nextSessions = [upsertedSession, ...existingSessions];
    }
  }

  // Bước 3: Tính lại (recalculate) từ phiên đọc và dailyHistory đã bù
  const { updatedProfile } = recalculateReaderProfileFromDeduplicatedSessions(
    {
      ...cleanBaseProfile,
      dailyHistory: nextDailyHistory,
    },
    nextSessions
  );

  const isExplicitAdminEdit = Boolean(forceManualEdit || override.isDirectAdminOverride);
  const overrideAtMs =
    Number(override.updatedAtMs) ||
    (override.updatedAt ? new Date(override.updatedAt).getTime() : 0) ||
    Date.now();

  // Nếu là Admin sửa trực tiếp số liệu tổng & chuỗi hoặc bù ngày đọc
  if (isExplicitAdminEdit) {
    const newSessionsAfterOverride = nextSessions.filter(
      (s) =>
        overrideAtMs > 0 &&
        (Number(s.timestampMs) || 0) > overrideAtMs + 2000 &&
        !String(s.id || '').startsWith('sess-direct-') &&
        !String(s.id || '').startsWith('gs-restored-')
    );
    const addedMins = newSessionsAfterOverride.reduce((sum, s) => sum + s.minutes, 0);
    const addedPages = newSessionsAfterOverride.reduce((sum, s) => sum + s.pagesRead, 0);

    const baseAdminMins =
      typeof override.totalMinutes === 'number' && override.totalMinutes >= 0
        ? Math.round(override.totalMinutes)
        : updatedProfile.totalMinutes;
    const baseAdminPages =
      typeof override.totalPages === 'number' && override.totalPages > 0
        ? Math.round(override.totalPages)
        : sanitizeSessionPages(0, baseAdminMins, profile.uid);

    const hasExplicitStreakInput = Number(override.streak) > 0;
    const recalculatedStreakFromHistory = calculateStreak({
      activeDateKeys: nextSessions.filter((s) => s.minutes > 0).map((s) => s.dateIso),
      dailyHistory: nextDailyHistory,
      todayKey: todayIso,
      manualStreakBase: hasExplicitStreakInput ? null : profile.manualStreakBase || null,
    });

    const baseAdminStreak = hasExplicitStreakInput
      ? Math.round(Number(override.streak))
      : Math.max(recalculatedStreakFromHistory, updatedProfile.currentStreak);

    const finalMins = Math.max(0, baseAdminMins + addedMins);
    const finalPages = Math.max(0, baseAdminPages + addedPages);
    const adminOverrideMeta: AdminProfileOverrideMetadata = {
      totalMinutes: baseAdminMins,
      totalPages: baseAdminPages,
      streak: baseAdminStreak,
      baseDate: todayIso,
      updatedAt: overrideAtMs,
    };
    const nextManualStreakBase: ManualStreakBase | undefined = hasExplicitStreakInput
      ? {
          streak: baseAdminStreak,
          baseDate: todayIso,
          updatedAt: overrideAtMs,
        }
      : profile.manualStreakBase;

    const finalStreak = hasExplicitStreakInput
      ? baseAdminStreak
      : calculateStreak({
          activeDateKeys: nextSessions.filter((s) => s.minutes > 0).map((s) => s.dateIso),
          dailyHistory: nextDailyHistory,
          todayKey: todayIso,
          manualStreakBase: nextManualStreakBase || null,
        });

    return {
      ...updatedProfile,
      totalMinutes: finalMins,
      totalMinutesRead: finalMins,
      totalPages: finalPages,
      totalPagesRead: finalPages,
      streakDays: finalStreak,
      currentStreak: finalStreak,
      dailyHistory: nextDailyHistory,
      manualStreakBase: nextManualStreakBase,
      adminOverride: adminOverrideMeta,
    };
  }

  const safeTotalMinutes = Math.max(
    Number(profile.totalMinutes) || 0,
    Number(profile.totalMinutesRead) || 0,
    Number(updatedProfile.totalMinutes) || 0,
    Number(override.totalMinutes) || 0
  );
  const safeTotalPages = Math.max(
    Number(profile.totalPages) || 0,
    Number(profile.totalPagesRead) || 0,
    Number(updatedProfile.totalPages) || 0,
    Number(override.totalPages) || 0
  );
  const safeStreak = Math.max(
    Number(profile.currentStreak) || 0,
    Number(updatedProfile.currentStreak) || 0,
    Number(override.streak) || 0
  );

  return {
    ...updatedProfile,
    totalMinutes: safeTotalMinutes,
    totalMinutesRead: safeTotalMinutes,
    totalPages: safeTotalPages,
    totalPagesRead: safeTotalPages,
    streakDays: safeStreak,
    currentStreak: safeStreak,
    dailyHistory: nextDailyHistory,
  };
}

/**
 * Nguyên tắc 1 (Single Source of Truth = Firestore):
 * Không bao giờ đọc danh sách độc giả/bảng xếp hạng từ localStorage.
 */
export function loadPersistedReadersState(): ReaderAnalyticsProfile[] {
  return [];
}

export function savePersistedReadersState(_readers: ReaderAnalyticsProfile[]): void {
  // No-op: Firestore is the single source of truth; do not persist reader rankings in localStorage
}

/**
 * Cập nhật trực tiếp DUY NHẤT object của tài khoản đang chọn (`user.uid === selectedUserId`)
 * Cho phép Admin sửa trực tiếp Tổng số phút, Tổng số trang, Chuỗi ngày đọc VÀ/HOẶC bù lịch sử đọc theo ngày.
 * Đồng bộ ngay lập tức lên TẤT CẢ các document `users` thuộc về học sinh đó trên Firestore (cả `khkt-cccd-...`, `khkt-reg-...` và `{firebaseAuthUid}`).
 */
export function updateReaderInStateAndStorage(
  currentReaders: ReaderAnalyticsProfile[],
  params: {
    uid: string;
    totalMinutes?: number;
    totalPages?: number;
    streak?: number;
    historicalDateIso: string;
    dayMinutes: number;
    bookTitle: string;
    bookAuthor?: string;
    isDirectAdminOverride?: boolean;
  }
): {
  nextReaders: ReaderAnalyticsProfile[];
  updatedReader: ReaderAnalyticsProfile | null;
} {
  const baseList = ensureStrictUniqueReadersList(
    Array.isArray(currentReaders) ? currentReaders : []
  );

  const selectedUserId = String(params.uid || '').trim();
  if (!selectedUserId || isPlaceholderOrGuestUid(selectedUserId)) {
    return { nextReaders: baseList, updatedReader: null };
  }

  let updatedReader: ReaderAnalyticsProfile | null = null;
  const nowMs = Date.now();
  const todayIso = getVietnamDateKey();
  const cleanDateIso = normalizeToDateIso(params.historicalDateIso);
  const cleanDayMins = Math.max(0, Math.min(90, Math.round(Number(params.dayMinutes) || 0)));

  const nextReaders = baseList.map((user) => {
    // CHỈ cập nhật cho đúng 1 tài khoản học sinh đang được chọn
    if (user.uid === selectedUserId) {
      const explicitTotalMinutes =
        typeof params.totalMinutes === 'number' && params.totalMinutes >= 0
          ? Math.round(params.totalMinutes)
          : 0;
      const explicitTotalPages =
        typeof params.totalPages === 'number' && params.totalPages >= 0
          ? Math.round(params.totalPages)
          : 0;
      const explicitStreak =
        typeof params.streak === 'number' && params.streak >= 0
          ? Math.round(params.streak)
          : 0;

      const cleanTitle = (params.bookTitle || '').trim() || 'Sách đang đọc trên READ+';
      const cleanAuthor = params.bookAuthor || user.booksReadList[0]?.author || 'Tác giả';

      const initialOverride: DirectReaderOverride = {
        uid: user.uid,
        targetName: user.name,
        totalMinutes: explicitTotalMinutes,
        totalPages: explicitTotalPages,
        streak: explicitStreak,
        minutesToday: cleanDayMins,
        historicalDateIso: cleanDateIso,
        bookTitle: cleanTitle,
        bookAuthor: cleanAuthor,
        updatedAt: new Date(nowMs).toISOString(),
        updatedAtMs: nowMs,
        isDirectAdminOverride: params.isDirectAdminOverride !== false,
      };

      const recalculated = applyDirectOverrideToProfileObject(user, initialOverride, true);

      // Đồng bộ trực tiếp lên Cloud Firestore cho TẤT CẢ các document `users` thuộc về học sinh này
      try {
        const nextDailyHistory: Record<string, number> = {
          ...(recalculated.dailyHistory || {}),
        };
        if (cleanDayMins > 0) {
          nextDailyHistory[cleanDateIso] = cleanDayMins;
        }
        const historyByDate: Record<string, { minutes: number; pages: number }> = {};
        for (const [dKey, minsVal] of Object.entries(nextDailyHistory)) {
          const cleanKey = getVietnamDateKey(dKey, '');
          const m = Math.round(Number(minsVal) || 0);
          if (cleanKey && m > 0) {
            historyByDate[cleanKey] = {
              minutes: m,
              pages: sanitizeSessionPages(0, m, `${user.uid}-${cleanKey}`),
            };
          }
        }
        for (const s of recalculated.rawSessions || []) {
          if (!s.dateIso || s.minutes <= 0) continue;
          const prevDay = historyByDate[s.dateIso] || { minutes: 0, pages: 0 };
          const sumSessionMinsForDay = (recalculated.rawSessions || [])
            .filter((rs) => rs.dateIso === s.dateIso && rs.minutes > 0)
            .reduce((acc, rs) => acc + rs.minutes, 0);
          const sumSessionPagesForDay = (recalculated.rawSessions || [])
            .filter((rs) => rs.dateIso === s.dateIso && rs.minutes > 0)
            .reduce((acc, rs) => acc + rs.pagesRead, 0);
          historyByDate[s.dateIso] = {
            minutes: Math.max(prevDay.minutes, sumSessionMinsForDay),
            pages: Math.max(prevDay.pages, sumSessionPagesForDay),
          };
          nextDailyHistory[s.dateIso] = Math.max(
            nextDailyHistory[s.dateIso] || 0,
            historyByDate[s.dateIso].minutes
          );
        }

        const manualStreakBaseToSave: ManualStreakBase | undefined =
          explicitStreak > 0
            ? {
                streak: explicitStreak,
                baseDate: todayIso,
                updatedAt: nowMs,
              }
            : recalculated.manualStreakBase;

        const finalComputedStreak =
          explicitStreak > 0
            ? explicitStreak
            : calculateStreak({
                dailyHistory: nextDailyHistory,
                todayKey: todayIso,
                manualStreakBase: manualStreakBaseToSave || null,
              });

        const adminOverrideMeta: AdminProfileOverrideMetadata = {
          totalMinutes: recalculated.totalMinutes,
          totalPages: recalculated.totalPages,
          streak: finalComputedStreak,
          baseDate: todayIso,
          updatedAt: nowMs,
        };

        const activeDates = Object.keys(nextDailyHistory)
          .filter((k) => (Number(nextDailyHistory[k]) || 0) > 0)
          .sort();
        const latestReadDateKey =
          activeDates[activeDates.length - 1] || recalculated.lastActiveIso || cleanDateIso;

        const syncedStats: ReadingStats = {
          totalMinutes: recalculated.totalMinutes,
          totalMinutesRead: recalculated.totalMinutes,
          totalMinutesToday: Number(nextDailyHistory[todayIso]) || recalculated.minutesToday,
          totalMinutesWeek: recalculated.totalMinutes,
          totalSecondsToday: (Number(nextDailyHistory[todayIso]) || recalculated.minutesToday) * 60,
          totalPagesToday: historyByDate[todayIso]?.pages || 0,
          totalPagesWeek: recalculated.totalPages,
          totalPagesRead: recalculated.totalPages,
          totalBooksFinished: Math.max(1, recalculated.booksReadCount),
          currentStreak: finalComputedStreak,
          streak: finalComputedStreak,
          longestStreak: finalComputedStreak,
          lastReadDate: latestReadDateKey,
          lastSessionDate: latestReadDateKey,
          activeDates,
          dailyHistory: nextDailyHistory,
          readingHistoryByDate: historyByDate,
          ...(manualStreakBaseToSave ? { manualStreakBase: manualStreakBaseToSave } : {}),
          adminOverride: adminOverrideMeta,
        };
        const serializedStats = JSON.stringify(syncedStats);

        const cleanEmail = normalizeEmailKey(user.email);
        const cleanCccd =
          normalizeCccdKey(user.cccdNumber) || extractEmbeddedCccdFromId(user.uid);

        // QUY TẮC 4: CHỈ GHI ĐÚNG 1 DOCUMENT ID CHUẨN DUY NHẤT (`khkt-cccd-{cccd}` hoặc `uid` gốc giữ nguyên chữ hoa/thường),
        // TUYỆT ĐỐI KHÔNG nhân bản ghi sang nhiều alias doc hoặc quét toàn bộ collection `users` để ghi đúp!
        const canonicalDocId =
          (cleanCccd && cleanCccd.length >= 6 && !/^0+$/.test(cleanCccd)
            ? `khkt-cccd-${cleanCccd}`
            : '') ||
          resolveStudentDocId({
            uid: user.uid,
            email: cleanEmail,
            cccdNumber: cleanCccd,
            studentName: user.name,
            allowLocalFallback: false,
          }) ||
          sanitizeFirestoreDocId(user.uid);

        if (canonicalDocId && !isPlaceholderOrGuestUid(canonicalDocId)) {
          const singlePayload = {
            id: canonicalDocId,
            uid: canonicalDocId,
            name: user.name,
            ...(user.className ? { className: user.className } : {}),
            ...(user.school ? { school: user.school } : {}),
            email: cleanEmail || '',
            userEmail: cleanEmail || '',
            cccdNumber: cleanCccd || '',
            totalMinutes: recalculated.totalMinutes,
            totalMinutesRead: recalculated.totalMinutes,
            minutesRead: recalculated.totalMinutes,
            readingTime: recalculated.totalMinutes,
            totalPagesRead: recalculated.totalPages,
            totalPages: recalculated.totalPages,
            pagesRead: recalculated.totalPages,
            streak: finalComputedStreak,
            readingStreak: finalComputedStreak,
            currentStreak: finalComputedStreak,
            longestStreak: finalComputedStreak,
            lastReadDate: latestReadDateKey,
            dailyHistory: nextDailyHistory,
            readingHistoryByDate: historyByDate,
            ...(manualStreakBaseToSave ? { manualStreakBase: manualStreakBaseToSave } : {}),
            adminOverride: adminOverrideMeta,
            readingStatsJson: serializedStats,
            updatedAt: new Date(nowMs).toISOString(),
          };

          sqlApiClient
            .upsertUser(canonicalDocId, {
              ...stripUndefined(singlePayload),
              forceExactStats: true,
              replaceDailyHistory: true,
            })
            .catch(() => {});
        }

        if (cleanDayMins > 0 && canonicalDocId && !isPlaceholderOrGuestUid(canonicalDocId)) {
          const directSessionId = `sess-direct-${canonicalDocId}-${cleanDateIso}`;
          const dayPages = sanitizeSessionPages(
            0,
            cleanDayMins,
            `${canonicalDocId}-${cleanTitle}-${cleanDateIso}`
          );
          sqlApiClient
            .saveReadingSession(
              stripUndefined({
                id: directSessionId,
                uid: canonicalDocId,
                userName: user.name,
                userEmail: cleanEmail || '',
                cccdNumber: cleanCccd || '',
                studentClass: user.className || '',
                dateIso: cleanDateIso,
                timestampMs: nowMs,
                bookId: `book-direct-${cleanTitle.toLowerCase().replace(/\s+/g, '-')}`,
                bookTitle: cleanTitle,
                author: cleanAuthor,
                minutes: cleanDayMins,
                pagesRead: dayPages,
                source: 'ebook_timer',
                updatedAt: new Date(nowMs).toISOString(),
              })
            )
            .catch(() => {});
        }

        recalculated.currentStreak = finalComputedStreak;
        recalculated.streakDays = finalComputedStreak;
        recalculated.dailyHistory = nextDailyHistory;
        recalculated.manualStreakBase = manualStreakBaseToSave;
        recalculated.adminOverride = adminOverrideMeta;
      } catch {
        // Ignore Firestore offline errors
      }

      updatedReader = recalculated;
      return recalculated;
    }

    return user;
  });

  return { nextReaders, updatedReader };
}

/**
 * Công cụ "Quét & khôi phục lịch sử cũ" (Scan & Recover Historical Reading Days) trên trang Admin:
 * - Quét toàn bộ các bản ghi phiên đọc (`reading_sessions`, `readingSessions`, `readingLogs`, `readingHistory`, `paper_reading_sessions`, `reading_journals`)
 *   và toàn bộ các document `/users` cũ/trùng lặp trên Firestore có khớp Email, CCCD hoặc Họ tên học sinh.
 * - Gom lại tất cả các ngày học sinh đã từng đọc trong quá khứ (`dailyHistory["YYYY-MM-DD"]`),
 *   CHỈ bổ sung những ngày còn thiếu vào document chính thức `users/{canonicalUid}` (tuyệt đối không cộng trùng những ngày đã có).
 * - Tự động cập nhật lại `totalMinutes` (nếu tổng từ `dailyHistory` lớn hơn) và tính lại `streak` chuẩn xác.
 */
export async function scanAndRecoverHistoricalDataFromFirestore(
  currentReaders: ReaderAnalyticsProfile[]
): Promise<{
  accountsRecoveredCount: number;
  missingDaysRestoredCount: number;
  totalScannedDocs: number;
}> {
  let accountsRecoveredCount = 0;
  let missingDaysRestoredCount = 0;
  let totalScannedDocs = 0;
  const todayIso = getVietnamDateKey();
  const assignmentsMap = loadAdminSessionAssignments();

  const baseList = ensureStrictUniqueReadersList(
    Array.isArray(currentReaders) ? currentReaders : []
  );

  // Tạo bộ nhớ gom ngày đọc lịch sử theo canonical uid của từng học sinh
  const recoveredDaysByUid = new Map<string, Record<string, number>>();
  const existingDaysByUid = new Map<string, Record<string, number>>();
  const maxStoredTotalMinutesByUid = new Map<string, number>();

  baseList.forEach((reader) => {
    const currentDaily: Record<string, number> = {};
    if (reader.dailyHistory && typeof reader.dailyHistory === 'object') {
      for (const [k, v] of Object.entries(reader.dailyHistory)) {
        const cleanKey = getVietnamDateKey(k, '');
        const mins = Math.round(Number(v) || 0);
        if (cleanKey && mins > 0 && mins < 1440) {
          currentDaily[cleanKey] = Math.max(currentDaily[cleanKey] || 0, mins);
        }
      }
    }
    existingDaysByUid.set(reader.uid, { ...currentDaily });
    recoveredDaysByUid.set(reader.uid, { ...currentDaily });
    maxStoredTotalMinutesByUid.set(
      reader.uid,
      Math.max(0, Number(reader.totalMinutes) || 0, Number(reader.totalMinutesRead) || 0)
    );
  });

  const recordHistoricalDayForMatchingReader = (
    candidate: {
      id?: string;
      uid?: string;
      userEmail?: string;
      userName?: string;
      cccdNumber?: string;
    },
    rawDate: unknown,
    rawMinutes: unknown,
    isAdditiveForSameDay = false
  ) => {
    const cleanDate = getVietnamDateKey(rawDate, '');
    const mins = sanitizeSessionMinutes(rawMinutes);
    if (!cleanDate || mins <= 0 || mins >= 300) return;

    const matchedReader = baseList.find((r) =>
      doesRecordMatchUser(
        candidate,
        {
          uid: r.uid,
          aliasUids: r.aliasUids || [],
          aliasNames: [r.name],
          userEmail: r.email || '',
          userName: r.name,
          cccdNumber: r.cccdNumber,
        },
        assignmentsMap
      )
    );
    if (!matchedReader) return;

    const targetMap = recoveredDaysByUid.get(matchedReader.uid) || {};
    if (isAdditiveForSameDay) {
      targetMap[cleanDate] = Math.min(240, (targetMap[cleanDate] || 0) + mins);
    } else {
      targetMap[cleanDate] = Math.max(targetMap[cleanDate] || 0, Math.min(240, mins));
    }
    recoveredDaysByUid.set(matchedReader.uid, targetMap);
  };

  // 1. Quét toàn bộ dữ liệu lịch sử từ Cloud SQL snapshot
  let sqlRecoverySnap: SqlAdminSnapshot | null = null;
  try {
    sqlRecoverySnap = await sqlApiClient.getAdminSnapshot();
  } catch {
    sqlRecoverySnap = null;
  }

  try {
    const usersList = sqlRecoverySnap?.users || [];
    usersList.forEach((d) => {
      const docSnap = { id: String(d?.uid || d?.id || ''), data: () => d };
      totalScannedDocs++;
      const docUid = String(d.uid || d.id || docSnap.id || '').trim();
      const docName = String(
        d.name || d.displayName || d.studentName || d.fullName || d.username || ''
      ).trim();
      const docEmail = String(d.email || '').trim();
      const docCccd =
        normalizeCccdKey(d.cccdNumber || d.cccd) || extractEmbeddedCccdFromId(docUid);

      const matchedReader = baseList.find((r) =>
        doesRecordMatchUser(
          {
            id: docSnap.id,
            uid: docUid,
            userEmail: docEmail,
            userName: docName,
            cccdNumber: docCccd,
          },
          {
            uid: r.uid,
            aliasUids: r.aliasUids || [],
            aliasNames: [r.name],
            userEmail: r.email || '',
            userName: r.name,
            cccdNumber: r.cccdNumber,
          },
          assignmentsMap
        )
      );
      if (!matchedReader) return;

      // Якщо là đúng document chuẩn hiện tại của học sinh, ghi nhận những ngày đã có sẵn trên Firestore
      if (docSnap.id === matchedReader.uid && d.dailyHistory && typeof d.dailyHistory === 'object') {
        const existMap = existingDaysByUid.get(matchedReader.uid) || {};
        for (const [k, v] of Object.entries(d.dailyHistory)) {
          const cleanKey = getVietnamDateKey(k, '');
          const mins = Math.round(Number(v) || 0);
          if (cleanKey && mins > 0) {
            existMap[cleanKey] = Math.max(existMap[cleanKey] || 0, mins);
          }
        }
        existingDaysByUid.set(matchedReader.uid, existMap);
      }

      const docTopMins = Math.max(
        0,
        Number(d.totalMinutes) < 18000 ? Math.round(Number(d.totalMinutes) || 0) : 0,
        Number(d.totalMinutesRead) < 18000 ? Math.round(Number(d.totalMinutesRead) || 0) : 0,
        Number(d.minutesRead) < 18000 ? Math.round(Number(d.minutesRead) || 0) : 0
      );
      if (docTopMins > 0) {
        maxStoredTotalMinutesByUid.set(
          matchedReader.uid,
          Math.max(maxStoredTotalMinutesByUid.get(matchedReader.uid) || 0, docTopMins)
        );
      }

      if (d.dailyHistory && typeof d.dailyHistory === 'object') {
        for (const [k, v] of Object.entries(d.dailyHistory)) {
          recordHistoricalDayForMatchingReader(
            { uid: matchedReader.uid },
            k,
            typeof v === 'object' && v !== null ? (v as any).minutes : v,
            false
          );
        }
      }

      if (d.lastReadDate && isExplicitValidDateString(d.lastReadDate) && docTopMins > 0) {
        recordHistoricalDayForMatchingReader(
          { uid: matchedReader.uid },
          d.lastReadDate,
          Math.min(90, docTopMins),
          false
        );
      }

      if (d.readingStatsJson) {
        const parsedStats = safeParseJson<ReadingStats | null>(
          d.readingStatsJson,
          null,
          (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
        );
        if (parsedStats) {
          if (parsedStats.dailyHistory && typeof parsedStats.dailyHistory === 'object') {
            for (const [k, v] of Object.entries(parsedStats.dailyHistory)) {
              recordHistoricalDayForMatchingReader({ uid: matchedReader.uid }, k, v, false);
            }
          }
          if (
            parsedStats.readingHistoryByDate &&
            typeof parsedStats.readingHistoryByDate === 'object'
          ) {
            for (const [k, v] of Object.entries(parsedStats.readingHistoryByDate)) {
              recordHistoricalDayForMatchingReader(
                { uid: matchedReader.uid },
                k,
                (v as any)?.minutes ?? v,
                false
              );
            }
          }
          if (Array.isArray(parsedStats.activeDates)) {
            parsedStats.activeDates.forEach((dKey) => {
              const targetMap = recoveredDaysByUid.get(matchedReader.uid) || {};
              const cleanDate = getVietnamDateKey(dKey, '');
              if (cleanDate && !targetMap[cleanDate]) {
                targetMap[cleanDate] = 15;
                recoveredDaysByUid.set(matchedReader.uid, targetMap);
              }
            });
          }
          if (
            parsedStats.lastReadDate &&
            isExplicitValidDateString(parsedStats.lastReadDate) &&
            (Number(parsedStats.totalMinutes) || 0) > 0
          ) {
            recordHistoricalDayForMatchingReader(
              { uid: matchedReader.uid },
              parsedStats.lastReadDate,
              Math.min(90, Number(parsedStats.totalMinutesToday) || Number(parsedStats.totalMinutes) || 15),
              false
            );
          }
        }
      }

      if (d.journalEntriesJson) {
        const parsedJournals = safeParseJson<JournalEntry[]>(
          d.journalEntriesJson,
          [],
          Array.isArray
        ).filter((j) => j && !isSampleMockEntry(j));
        parsedJournals.forEach((j) => {
          const rawEntry = j as unknown as Record<string, unknown>;
          recordHistoricalDayForMatchingReader(
            { uid: matchedReader.uid },
            j.createdAt || rawEntry.date,
            Number(rawEntry.minutesSpent || rawEntry.minutes) || 15,
            false
          );
        });
      }
    });
  } catch {
    // Ignore
  }

  // 2. Quét các phiên đọc từ Cloud SQL snapshot
  const seenSessionDayAccum = new Map<string, Record<string, number>>();
  const seenSessionIdGlobal = new Set<string>();

  try {
    (sqlRecoverySnap?.readingSessions || []).forEach((d) => {
      const docSnap = { id: String(d?.id || ''), data: () => d };
      totalScannedDocs++;
      const sid = String(d.id || docSnap.id || '').replace(/^global-/, '').trim();
        if (
          !sid ||
          seenSessionIdGlobal.has(sid) ||
          sid.startsWith('auto-') ||
          sid.startsWith('prog-') ||
          sid.startsWith('shelf-')
        ) {
          return;
        }
        const rawMins =
          Number(d.minutes) ||
          Number(d.readingMinutes) ||
          Number(d.readingTime) ||
          Number(d.duration) ||
          Number(d.timeSpent) ||
          0;
        const cleanMins = sanitizeSessionMinutes(rawMins);
        if (cleanMins <= 0 || cleanMins >= 300) return;

        const cleanDate = getVietnamDateKey(
          d.dateIso || d.readingDate || d.createdAt || d.date,
          ''
        );
        if (!cleanDate) return;

        const matchedReader = baseList.find((r) =>
          doesRecordMatchUser(
            {
              id: sid,
              uid: d.uid || d.userId || d.studentId,
              userEmail: d.userEmail || d.email || d.studentEmail,
              userName: d.userName || d.name || d.studentName || d.fullName,
              cccdNumber: d.cccdNumber || d.cccd,
            },
            {
              uid: r.uid,
              aliasUids: r.aliasUids || [],
              aliasNames: [r.name],
              userEmail: r.email || '',
              userName: r.name,
              cccdNumber: r.cccdNumber,
            },
            assignmentsMap
          )
        );
        if (!matchedReader) return;

        seenSessionIdGlobal.add(sid);
        const dayMap = seenSessionDayAccum.get(matchedReader.uid) || {};
        dayMap[cleanDate] = Math.min(240, (dayMap[cleanDate] || 0) + Math.min(90, cleanMins));
        seenSessionDayAccum.set(matchedReader.uid, dayMap);
      });
  } catch {
    // Ignore
  }

  // Quét thêm `/api/khkt/reading-sessions` từ Backend DB nếu có
  try {
    const res = await fetch('/api/khkt/reading-sessions');
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const data = await res.json();
      if (Array.isArray(data?.sessions)) {
        data.sessions.forEach((d: any) => {
          if (!d) return;
          totalScannedDocs++;
          const sid = String(d.id || '').replace(/^global-/, '').trim();
          if (!sid || seenSessionIdGlobal.has(sid)) return;
          const cleanMins = sanitizeSessionMinutes(d.minutes);
          if (cleanMins <= 0 || cleanMins >= 300) return;
          const cleanDate = getVietnamDateKey(d.dateIso || d.createdAt, '');
          if (!cleanDate) return;

          const matchedReader = baseList.find((r) =>
            doesRecordMatchUser(
              {
                id: sid,
                uid: d.uid,
                userEmail: d.userEmail,
                userName: d.userName,
                cccdNumber: d.cccdNumber,
              },
              {
                uid: r.uid,
                aliasUids: r.aliasUids || [],
                aliasNames: [r.name],
                userEmail: r.email || '',
                userName: r.name,
                cccdNumber: r.cccdNumber,
              },
              assignmentsMap
            )
          );
          if (!matchedReader) return;
          seenSessionIdGlobal.add(sid);
          const dayMap = seenSessionDayAccum.get(matchedReader.uid) || {};
          dayMap[cleanDate] = Math.min(240, (dayMap[cleanDate] || 0) + Math.min(90, cleanMins));
          seenSessionDayAccum.set(matchedReader.uid, dayMap);
        });
      }
    }
  } catch {
    // Ignore
  }

  // Quét thêm `paper_reading_sessions` và `reading_journals` từ Cloud SQL snapshot
  try {
    (sqlRecoverySnap?.paperReadingSessions || []).forEach((d) => {
      totalScannedDocs++;
      recordHistoricalDayForMatchingReader(
        {
          id: String(d.id || ''),
          uid: String(d.uid || ''),
          userEmail: String(d.studentEmail || ''),
          userName: String(d.studentName || ''),
          cccdNumber: String(d.cccdNumber || ''),
        },
        d.readingDate || d.completedAt,
        d.durationMinutes || 15,
        false
      );
    });
  } catch {
    // Ignore
  }

  try {
    (sqlRecoverySnap?.readingJournals || []).forEach((d) => {
      totalScannedDocs++;
      recordHistoricalDayForMatchingReader(
        {
          id: String(d.id || ''),
          uid: String(d.studentId || d.uid || d.userId || ''),
          userEmail: String(d.studentEmail || d.email || d.userEmail || ''),
          userName: String(d.studentName || d.name || d.userName || ''),
          cccdNumber: String(d.cccdNumber || ''),
        },
        d.dateKey || d.createdAtIso || d.dateIso || d.createdAt,
        d.readingMinutes || d.minutes || 15,
        false
      );
    });
  } catch {
    // Ignore
  }

  // Gộp số phút theo ngày từ các phiên đọc vào recoveredDaysByUid (dùng Math.max để tuyệt đối không cộng trùng ngày đã có)
  seenSessionDayAccum.forEach((dayMap, readerUid) => {
    const targetMap = recoveredDaysByUid.get(readerUid) || {};
    for (const [dKey, sMins] of Object.entries(dayMap)) {
      targetMap[dKey] = Math.max(targetMap[dKey] || 0, sMins);
    }
    recoveredDaysByUid.set(readerUid, targetMap);
  });

  // 3. Ghi bổ sung các ngày lịch sử bị thiếu vào document chuẩn `users/{reader.uid}` trên Firestore
  const writePromises: Promise<any>[] = [];

  for (const reader of baseList) {
    const beforeMap = existingDaysByUid.get(reader.uid) || {};
    const afterMap = recoveredDaysByUid.get(reader.uid) || {};
    const afterKeys = Object.keys(afterMap)
      .filter((k) => (Number(afterMap[k]) || 0) > 0)
      .sort();

    if (afterKeys.length === 0) continue;

    let newlyRestoredDaysForStudent = 0;
    const mergedDailyHistory: Record<string, number> = { ...beforeMap };

    for (const dKey of afterKeys) {
      const recoveredMins = Math.round(Number(afterMap[dKey]) || 0);
      const existingMins = Math.round(Number(beforeMap[dKey]) || 0);
      if (existingMins <= 0 && recoveredMins > 0) {
        mergedDailyHistory[dKey] = recoveredMins;
        newlyRestoredDaysForStudent++;
      } else if (recoveredMins > existingMins) {
        mergedDailyHistory[dKey] = recoveredMins;
      }
    }

    const sumDailyHistoryMins = Object.values(mergedDailyHistory).reduce(
      (sum, m) => sum + (Number(m) || 0),
      0
    );
    const prevMaxTotalMins = maxStoredTotalMinutesByUid.get(reader.uid) || reader.totalMinutes || 0;
    const nextTotalMinutes = Math.max(prevMaxTotalMins, sumDailyHistoryMins);
    const nextStreak = calculateStreak({
      dailyHistory: mergedDailyHistory,
      todayKey: todayIso,
      adminOverride: reader.adminOverride || null,
      manualStreakBase: reader.manualStreakBase || null,
      fallbackStreak: reader.currentStreak || 0,
    });

    const hasStreakImproved = nextStreak > (reader.currentStreak || 0);
    const hasTotalImproved = nextTotalMinutes > (reader.totalMinutes || 0);

    if (newlyRestoredDaysForStudent > 0 || hasStreakImproved || hasTotalImproved) {
      accountsRecoveredCount++;
      missingDaysRestoredCount += newlyRestoredDaysForStudent;

      const historyByDate: Record<string, { minutes: number; pages: number }> = {};
      for (const [dKey, mins] of Object.entries(mergedDailyHistory)) {
        historyByDate[dKey] = {
          minutes: mins,
          pages: sanitizeSessionPages(0, mins, `${reader.uid}-${dKey}`),
        };
      }
      const activeDates = Object.keys(mergedDailyHistory).sort();
      const latestReadDate = activeDates[activeDates.length - 1] || todayIso;

      const syncedStats: ReadingStats = {
        totalMinutes: nextTotalMinutes,
        totalMinutesRead: nextTotalMinutes,
        totalMinutesToday: Number(mergedDailyHistory[todayIso]) || reader.minutesToday || 0,
        totalMinutesWeek: nextTotalMinutes,
        totalSecondsToday:
          (Number(mergedDailyHistory[todayIso]) || reader.minutesToday || 0) * 60,
        totalPagesToday: historyByDate[todayIso]?.pages || 0,
        totalPagesWeek: Math.max(reader.totalPages || 0, nextTotalMinutes),
        totalPagesRead: Math.max(reader.totalPages || 0, nextTotalMinutes),
        totalBooksFinished: Math.max(1, reader.booksReadCount || 1),
        currentStreak: nextStreak,
        streak: nextStreak,
        longestStreak: Math.max(nextStreak, reader.currentStreak || 0),
        lastReadDate: latestReadDate,
        lastSessionDate: latestReadDate,
        activeDates,
        dailyHistory: mergedDailyHistory,
        readingHistoryByDate: historyByDate,
        ...(reader.manualStreakBase ? { manualStreakBase: reader.manualStreakBase } : {}),
        ...(reader.adminOverride ? { adminOverride: reader.adminOverride } : {}),
      };

      writePromises.push(
        sqlApiClient
          .upsertUser(
            reader.uid,
            stripUndefined({
              id: reader.uid,
              uid: reader.uid,
              name: reader.name,
              email: normalizeEmailKey(reader.email) || '',
              userEmail: normalizeEmailKey(reader.email) || '',
              ...(reader.className ? { className: reader.className } : {}),
              cccdNumber: normalizeCccdKey(reader.cccdNumber) || '',
              totalMinutes: nextTotalMinutes,
              totalMinutesRead: nextTotalMinutes,
              minutesRead: nextTotalMinutes,
              readingTime: nextTotalMinutes,
              streak: nextStreak,
              readingStreak: nextStreak,
              lastReadDate: latestReadDate,
              dailyHistory: mergedDailyHistory,
              ...(reader.manualStreakBase ? { manualStreakBase: reader.manualStreakBase } : {}),
              readingStatsJson: JSON.stringify(syncedStats),
              updatedAt: new Date().toISOString(),
            })
          )
          .catch(() => {})
      );
    }
  }

  if (writePromises.length > 0) {
    await Promise.all(writePromises);
  }

  return {
    accountsRecoveredCount,
    missingDaysRestoredCount,
    totalScannedDocs,
  };
}

/**
 * Công cụ "Dọn dữ liệu trùng lặp" (Clean Duplicate Data) cho trang Admin:
 * Quét trực tiếp trên Firestore `/reading_sessions`, xóa các bản ghi trùng lặp hoặc tài khoản ma,
 * sau đó tính lại chính xác `totalMinutes`, `totalPages`, `totalSessions`, `minutesToday` và `streak`.
 */
export async function cleanDuplicateReadingHistoryAndRecalculateAll(
  currentReaders: ReaderAnalyticsProfile[]
): Promise<{
  nextReaders: ReaderAnalyticsProfile[];
  removedDuplicatesCount: number;
  accountsCleanedCount: number;
}> {
  let removedDuplicatesCount = 0;

  // 1. Quét và dọn các bản ghi trùng lặp hoặc tài khoản ma trên Cloud SQL `/api/db/reading-sessions`
  try {
    const allSessions = await sqlApiClient.listReadingSessions({ all: true });
    const docsList: Array<{ docId: string; data: any }> = allSessions.map((d) => ({
      docId: String(d.id || ''),
      data: d,
    }));
    docsList.sort(
      (a, b) => (Number(b.data?.timestampMs || b.data?.timestamp) || 0) - (Number(a.data?.timestampMs || a.data?.timestamp) || 0)
    );

    const seenCloudSet = new Set<string>();
    const recentCloudSessions: Array<{ uKey: string; bKey: string; mins: number; ts: number }> = [];
    const deletePromises: Promise<any>[] = [];

    for (const entry of docsList) {
      const d = entry.data || {};
      const sId = String(d.id || entry.docId || '').replace(/^global-/, '').trim();
      const rawUid = String(d.uid || '').trim();
      const mins = sanitizeSessionMinutes(d.minutes);
      const uKey =
        normalizeEmailKey(d.userEmail) ||
        normalizeCccdKey(d.cccdNumber) ||
        normalizeNameNoAccent(d.userName) ||
        rawUid.toLowerCase();
      const bKey = String(d.bookTitle || '')
        .toLowerCase()
        .replace(/\s*\(.*?\)/g, '')
        .trim();
      const ts = Number(d.timestampMs || d.timestamp) || 0;

      const isRapidDoubleSubmit =
        ts > 0 &&
        recentCloudSessions.some(
          (prev) =>
            prev.uKey === uKey &&
            prev.bKey === bKey &&
            prev.mins === mins &&
            Math.abs(prev.ts - ts) < 5000
        );

      if (
        mins <= 0 ||
        mins >= 300 ||
        isPlaceholderOrGuestUid(rawUid) ||
        sId.startsWith('auto-') ||
        sId.startsWith('prog-') ||
        sId.startsWith('shelf-') ||
        !uKey ||
        (sId && seenCloudSet.has(sId)) ||
        isRapidDoubleSubmit
      ) {
        removedDuplicatesCount++;
        deletePromises.push(
          sqlApiClient.deleteReadingSession(entry.docId).catch(() => {})
        );
      } else {
        if (sId) seenCloudSet.add(sId);
        if (ts > 0) recentCloudSessions.push({ uKey, bKey, mins, ts });
      }
    }

    if (deletePromises.length > 0) {
      await Promise.all(deletePromises);
    }
  } catch {}

  // 2. Quét từng học sinh trong danh sách, lọc trùng addedSessions & rawSessions CHỈ theo sessionId hoặc < 5000ms double-submit, và tính lại từ dữ liệu Firestore
  const baseList = ensureStrictUniqueReadersList(
    Array.isArray(currentReaders) ? currentReaders : []
  );

  let accountsCleanedCount = 0;

  const nextReaders = baseList.map((reader) => {
    accountsCleanedCount++;

    const managed = loadAdminManagedStudentState(reader.uid, reader.aliasUids || []);
    if (managed.addedSessions.length > 0) {
      const seenManaged = new Set<string>();
      const cleanAdded = managed.addedSessions.filter((s, idx) => {
        if (!s) return false;
        const k = String(s.id || `managed-${idx}`).trim();
        if (seenManaged.has(k)) {
          removedDuplicatesCount++;
          return false;
        }
        seenManaged.add(k);
        return true;
      });
      if (cleanAdded.length !== managed.addedSessions.length) {
        saveAdminManagedStudentState(reader.uid, reader.aliasUids || [], {
          ...managed,
          addedSessions: cleanAdded,
        }).catch(() => {});
      }
    }

    const { updatedProfile, removedCount } =
      recalculateReaderProfileFromDeduplicatedSessions(reader, reader.rawSessions || []);
    removedDuplicatesCount += removedCount;

    return updatedProfile;
  });

  return {
    nextReaders,
    removedDuplicatesCount,
    accountsCleanedCount,
  };
}

function removePersistedReaderFromOverrideCache(_uid: string, _aliasUids: string[] = []): void {
  // No-op: localStorage cache is disabled
}

export async function deleteAdminStudentReadingSession(
  profile: ReaderAnalyticsProfile,
  sessionId: string
): Promise<void> {
  removePersistedReaderFromOverrideCache(profile.uid, profile.aliasUids || []);
  const currentState = loadAdminManagedStudentState(profile.uid, profile.aliasUids || []);
  const nextAdded = currentState.addedSessions.filter((s) => s.id !== sessionId);
  const nextDeletedIds = Array.from(new Set([...currentState.deletedSessionIds, sessionId]));

  await saveAdminManagedStudentState(profile.uid, profile.aliasUids || [], {
    ...currentState,
    addedSessions: nextAdded,
    deletedSessionIds: nextDeletedIds,
  });
}

export async function deleteAdminStudentBookHistory(
  profile: ReaderAnalyticsProfile,
  bookTitle: string
): Promise<void> {
  const normTitle = String(bookTitle || '').trim().toLowerCase();
  if (!normTitle) return;

  removePersistedReaderFromOverrideCache(profile.uid, profile.aliasUids || []);
  const currentState = loadAdminManagedStudentState(profile.uid, profile.aliasUids || []);
  const nextAdded = currentState.addedSessions.filter(
    (s) => s.bookTitle.trim().toLowerCase() !== normTitle
  );
  const matchingSessIds = profile.rawSessions
    .filter((s) => s.bookTitle.trim().toLowerCase() === normTitle)
    .map((s) => s.id);

  const nextDeletedIds = Array.from(
    new Set([...currentState.deletedSessionIds, ...matchingSessIds])
  );
  const nextDeletedBooks = Array.from(
    new Set([...currentState.deletedBookTitles, normTitle])
  );

  await saveAdminManagedStudentState(profile.uid, profile.aliasUids || [], {
    ...currentState,
    addedSessions: nextAdded,
    deletedSessionIds: nextDeletedIds,
    deletedBookTitles: nextDeletedBooks,
  });
}
