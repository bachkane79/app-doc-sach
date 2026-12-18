import { preserveUnbrokenStreak, sessionStreakFloor } from "./utils/sessionStreak";
import {
  MIN_STREAK_MINUTES_PER_DAY,
  minStreakMinutesForDate,
} from "./utils/activeReadingTime";
import React, { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from "react";
import {
  Book,
  JournalEntry,
  ReadingChallenge,
  ReadingStats,
  StudentExperimentRegistration,
  RegistrationStatus,
  CommunityPost,
  CommunityComment,
  BookNomination,
  PaperReadingSession,
} from "./types";
import { INITIAL_BOOKS } from "./data/sampleBooks";
import { Navbar, NavTab } from "./components/Navbar";
import { Dashboard } from "./components/Dashboard";
import { SearchSection } from "./components/SearchSection";
import { BookItem } from "./data/defaultBooks";
import {
  AppearanceSettings,
  AppearanceConfig,
  DEFAULT_APPEARANCE_CONFIG,
  applyAccentColorToDOM,
} from "./components/AppearanceSettings";
import { SO_DO_FULL_CHAPTERS } from "./data/soDoText";
import { TAT_DEN_FULL_CHAPTERS } from "./data/tatDenText";
import {
  persistBookBothLayers,
  deleteBookBothLayers,
  fetchAllUserUploadedBooks,
  DELETED_BOOK_IDS_KEY,
  addBookToDeletedBlacklist,
  removeBookFromDeletedBlacklist,
  clearDeletedBookBlacklist,
  filterOutDeletedBooks,
  isBookInDeletedBlacklist,
  ensureBookHasReadableContent,
} from "./utils/bookStorage";
import {
  loadReadingTimerState,
  saveReadingTimerState,
  setCurrentActiveAccountStorageId,
  consumePendingUnloadSessionsForUser,
  normalizeAccountStorageId,
  restoreAllAccountsTodayDataAndStreak,
  scanAndMergeAllLegacyLocalStorageData,
  saveUserBookProgressRecord,
  loadUserBookProgressMap,
  getPerUserHistoryKey,
  restoreSingleAccountDataAndStreak,
  ACCOUNT_DATA_RESTORED_EVENT,
  getStoredReadingSessionDate,
  upsertReadingSessionById,
  computeUserReadingTotalsFromSessions,
  flushUnsyncedReadingSessionsToServer,
  flushPendingPaperSessionsToServer,
  markSessionMinutesCredited,
} from "./utils/readingTimerStorage";
import { useAuth, ADMIN_EMAIL, isEmailSystemAdmin } from "./contexts/AuthContext";
import { AuthModal, LoginCard } from "./components/AuthModal";
import { APP_ADMIN_ONLY } from "./utils/appAccess";
import {
  deleteStudentReadingJournal,
  flushPendingReadingJournalsToServer,
  saveStudentReadingJournal,
} from "./services/readingJournalService";
import {
  MAX_DELETED_JOURNAL_IDS,
  mergeCloudJournalSnapshots,
  mergeJournalEntries,
} from "./utils/journalSync";
import { Lock, ShieldCheck, LogIn, RefreshCw, AlertCircle, X, Copy, Check } from "lucide-react";
import { safeSetLocalStorage } from "./firebase";
import { buildAuthHeaders, sqlApiClient, getStoredAuthHeader } from "./services/sqlApiClient";
import { formatVietnamDateTimeLabel, getStoredVietnamWeekMinutes, getVietnamWeekDays } from "./utils/vietnamTime";
import BookLibrary from "./components/BookLibrary";
import {
  ExternalWebLinkReader,
  ActiveExternalReadingFloatingBar,
  isExternalWebLinkBook,
} from "./components/ExternalWebLinkReader";

const Reader = lazy(() => import("./components/Reader").then((m) => ({ default: m.Reader })));
const PublishStudio = lazy(() =>
  import("./components/PublishStudio").then((m) => ({ default: m.PublishStudio }))
);
const JournalView = lazy(() =>
  import("./components/JournalView").then((m) => ({ default: m.JournalView }))
);
const ReadingProgressView = lazy(() =>
  import("./components/ReadingProgressView").then((m) => ({ default: m.ReadingProgressView }))
);
const BookCommunityView = lazy(() =>
  import("./components/BookCommunityView").then((m) => ({ default: m.BookCommunityView }))
);
const ChallengesView = lazy(() =>
  import("./components/ChallengesView").then((m) => ({ default: m.ChallengesView }))
);
const StudentExperimentPortal = lazy(() =>
  import("./components/StudentExperimentPortal").then((m) => ({
    default: m.StudentExperimentPortal,
  }))
);
const AdminDashboard = lazy(() =>
  import("./pages/admin/AdminDashboard").then((m) => ({ default: m.AdminDashboard }))
);
const BookFinderModal = lazy(() =>
  import("./components/BookFinderModal").then((m) => ({ default: m.BookFinderModal }))
);
const UploadBookModal = lazy(() =>
  import("./components/UploadBookModal").then((m) => ({ default: m.UploadBookModal }))
);
const OnlineLibraryModal = lazy(() =>
  import("./components/OnlineLibraryModal").then((m) => ({ default: m.OnlineLibraryModal }))
);
const QrBookScannerModal = lazy(() =>
  import("./components/QrBookScannerModal").then((m) => ({ default: m.QrBookScannerModal }))
);
const PaperBookCameraModal = lazy(() =>
  import("./components/PaperBookCameraModal").then((m) => ({ default: m.PaperBookCameraModal }))
);

const LazyViewFallback: React.FC<{ label?: string }> = ({ label = "Đang tải không gian..." }) => (
  <div className="w-full py-16 flex flex-col items-center justify-center gap-3 text-center">
    <div className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center">
      <RefreshCw className="w-5 h-5 text-[#1B4332] dark:text-emerald-300 animate-spin" />
    </div>
    <p className="text-xs sm:text-sm font-semibold text-stone-600 dark:text-slate-300">{label}</p>
  </div>
);
import {
  recordGlobalReadingSession,
  runPermanentDataSanitizationMigration,
  GLOBAL_READING_SESSIONS_STORAGE_KEY,
  GlobalReadingSessionEntry,
  PERSISTED_READERS_STORAGE_KEY,
  loadPersistedReadersState,
  applyDirectOverrideToProfileObject,
  ensureStrictUniqueReadersList,
  ReaderAnalyticsProfile,
  getVietnamDateKey,
  calculateStreak,
  normalizeManualStreakBase,
  resolveStudentDocId,
  resolveCanonicalStudentAccountId,
  isPlaceholderOrGuestUid,
  sanitizeFirestoreDocId,
  emitFirestoreSyncStatus,
  stripUndefined,
  toSafeStr,
  ReadingSessionSaveResult,
} from "./utils/readingAnalytics";
import {
  parseBookDeepLinkFromUrl,
  pushBookDeepLinkUrl,
  replaceBookDeepLinkPage,
  clearBookDeepLinkUrl,
  findBookMatchingDeepLink,
} from "./utils/bookDeepLink";
import {
  safeGetItem,
  safeSetItem,
  safeRemoveItem,
  safeParseJson,
  fetchWithTimeout,
  clearCorruptedReadPlusCacheAndReload,
  verifyAndMigrateStorageVersion,
} from "./utils/safeStorage";

export { SearchSection, safeGetItem, safeSetItem, safeRemoveItem, safeParseJson, fetchWithTimeout };

// ============================================================================
// 1. CƠ CHẾ KIỂM TRA APP_VERSION & TRUY XUẤT LOCALSTORAGE AN TOÀN TUYỆT ĐỐI
// ============================================================================
export const APP_VERSION = "2026.11.11-v6";
const APP_VERSION_STORAGE_KEY = "readplus_app_schema_version_v1";

const STORAGE_KEY_BOOKS = "readplus_admin_default_catalog_v1";
const STORAGE_KEY_DELETED = DELETED_BOOK_IDS_KEY;
const STORAGE_KEY_JOURNAL = "reading_logs";
const STORAGE_KEY_CHALLENGES = "readplus_challenges_clean_v1";
const STORAGE_KEY_STATS = "reading_stats";
const KHKT_DELETED_IDS_KEY = "readplus_khkt_deleted_ids_v1";

const safeGetLocalStorage = safeGetItem;
const safeRemoveLocalStorage = safeRemoveItem;

function readDeletedJournalIds(uid: string): Set<string> {
  if (!uid) return new Set();
  const raw = safeGetLocalStorage(`${STORAGE_KEY_JOURNAL}_deleted_${uid}`);
  const parsed = safeParseJson<string[]>(raw, [], Array.isArray);
  return new Set(parsed.filter((id) => typeof id === "string" && id.trim().length > 0));
}

function markJournalDeleted(uid: string, id: string): void {
  if (!uid || !id) return;
  const current = Array.from(readDeletedJournalIds(uid)).filter((item) => item !== id);
  const next = [id, ...current].slice(0, MAX_DELETED_JOURNAL_IDS);
  safeSetLocalStorage(`${STORAGE_KEY_JOURNAL}_deleted_${uid}`, JSON.stringify(next));
}

function unmarkJournalDeleted(uid: string, id: string): void {
  if (!uid || !id) return;
  const current = readDeletedJournalIds(uid);
  if (!current.has(id)) return;
  current.delete(id);
  safeSetLocalStorage(
    `${STORAGE_KEY_JOURNAL}_deleted_${uid}`,
    JSON.stringify(Array.from(current))
  );
}

function ensureAppVersionStorageIntegrity(): void {
  try {
    safeSetLocalStorage(APP_VERSION_STORAGE_KEY, APP_VERSION);
  } catch (err) {
    console.warn("Đã xử lý an toàn kiểm tra phiên bản localStorage:", err);
  }
}

// Kích hoạt kiểm tra và di chuyển dữ liệu cũ ngay khi nạp module
ensureAppVersionStorageIntegrity();
verifyAndMigrateStorageVersion();

function detectInAppBrowser(): { isInApp: boolean; appName: string } {
  try {
    if (typeof navigator === "undefined" || !navigator.userAgent) {
      return { isInApp: false, appName: "" };
    }
    const ua = navigator.userAgent;
    if (/Zalo/i.test(ua)) {
      return { isInApp: true, appName: "Zalo" };
    }
    if (/FBAN|FBAV|Messenger/i.test(ua)) {
      return { isInApp: true, appName: "Messenger / Facebook" };
    }
    return { isInApp: false, appName: "" };
  } catch {
    return { isInApp: false, appName: "" };
  }
}

// ============================================================================
// 4. HỆ THỐNG LƯỚI BẢO VỆ ERROR BOUNDARY TOÀN CỤC & CỤC BỘ (CHỐNG TRẮNG MÀN HÌNH)
// ============================================================================
interface AppErrorBoundaryProps {
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: "",
    };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || "Lỗi khởi tạo giao diện",
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error("[READ+ AppErrorBoundary] Đã chặn lỗi làm sập trang:", error, errorInfo);
  }

  handleClearCacheAndReload = (): void => {
    this.setState({ hasError: false, errorMessage: "" });
    clearCorruptedReadPlusCacheAndReload();
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] bg-[#F8FAFC] dark:bg-[#0F172A] flex items-center justify-center p-4 font-sans">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-3xl border border-emerald-200 dark:border-slate-800 shadow-xl p-6 sm:p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950/80 text-[#1B4332] dark:text-emerald-300 flex items-center justify-center mx-auto">
              <RefreshCw className="w-7 h-7 animate-spin" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-serif font-bold text-lg sm:text-xl text-slate-900 dark:text-white">
                Bảo vệ ổn định giao diện READ+
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Hệ thống phát hiện dữ liệu lưu trữ tạm thời trên trình duyệt cần được đồng bộ lại. Tài khoản và lịch sử đọc sách của bạn vẫn được bảo toàn nguyên vẹn.
              </p>
            </div>
            <button
              type="button"
              onClick={this.handleClearCacheAndReload}
              className="w-full py-3 px-5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Khôi phục giao diện &amp; Tải lại</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

interface SectionErrorBoundaryProps {
  sectionName: string;
  onFallbackAction?: () => void;
  children: React.ReactNode;
}

interface SectionErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class SectionErrorBoundary extends React.Component<
  SectionErrorBoundaryProps,
  SectionErrorBoundaryState
> {
  constructor(props: SectionErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: "",
    };
  }

  static getDerivedStateFromError(error: Error): SectionErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || "Lỗi hiển thị phân khu",
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.warn(
      `[READ+ SectionErrorBoundary: ${this.props.sectionName}] Đã cô lập lỗi cục bộ:`,
      error,
      errorInfo
    );
  }

  handleSafeRecover = (): void => {
    this.setState({ hasError: false, errorMessage: "" });
    if (this.props.onFallbackAction) {
      try {
        this.props.onFallbackAction();
        return;
      } catch {}
    }
    clearCorruptedReadPlusCacheAndReload();
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="my-6 max-w-xl mx-auto bg-white dark:bg-slate-900 rounded-3xl border border-amber-200 dark:border-slate-800 shadow-lg p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="font-serif font-bold text-base sm:text-lg text-slate-900 dark:text-white">
              Khu vực "{this.props.sectionName}" đang được làm mới
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Đã xảy ra xung đột dữ liệu tạm thời tại khu vực này. Nhấn nút bên dưới để khôi phục an toàn mà không làm mất lịch sử đọc sách.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: "" })}
              className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Thử hiển thị lại ngay
            </button>
            <button
              type="button"
              onClick={this.handleSafeRecover}
              className="px-5 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold inline-flex items-center gap-2 shadow-sm cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Tải lại & Khôi phục dữ liệu an toàn</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

const INITIAL_JOURNAL: JournalEntry[] = [];

const DEFAULT_EMPTY_STATS: ReadingStats = {
  totalMinutes: 0,
  totalMinutesRead: 0,
  totalMinutesToday: 0,
  totalMinutesWeek: 0,
  totalSecondsToday: 0,
  totalPagesToday: 0,
  totalPagesWeek: 0,
  totalPagesRead: 0,
  currentStreak: 0,
  longestStreak: 0,
  totalBooksFinished: 0,
  lastReadDate: "",
  lastSessionDate: "",
  readingHistoryByDate: {},
};

function createEmptyReadingStats(): ReadingStats {
  return {
    ...DEFAULT_EMPTY_STATS,
    readingHistoryByDate: {},
  };
}

function getUserStatsStorageKey(userId?: string | null): string {
  const normalized = normalizeAccountStorageId(userId);
  return `readplus_stats_${normalized}`;
}

function hasPersonalReadingHistory(
  raw: Partial<ReadingStats> | null | undefined
): boolean {
  if (!raw || typeof raw !== "object") return false;
  const hasHistoryDates =
    raw.readingHistoryByDate &&
    typeof raw.readingHistoryByDate === "object" &&
    Object.keys(raw.readingHistoryByDate).length > 0;
  return Boolean(
    (Number(raw.totalMinutesToday) || 0) > 0 ||
      (Number(raw.totalMinutesWeek) || 0) > 0 ||
      (Number(raw.totalPagesToday) || 0) > 0 ||
      (Number(raw.totalPagesRead) || 0) > 0 ||
      (Number(raw.currentStreak) || 0) > 0 ||
      (Number(raw.longestStreak) || 0) > 0 ||
      (typeof raw.lastReadDate === "string" && raw.lastReadDate.trim().length > 0) ||
      hasHistoryDates
  );
}

function loadInitialUserStats(
  userObj?: { uid?: string; id?: string; email?: string | null; role?: string } | null,
  registrationId?: string | null
): { stats: ReadingStats; hasPersonalHistory: boolean; storageKey: string } {
  const isGuest = !userObj || userObj.role === "guest";
  const rawUid = !isGuest ? userObj?.uid || userObj?.id || "" : "";
  const rawEmail = !isGuest ? userObj?.email || "" : "";
  const primaryId =
    rawUid || rawEmail || (!isGuest && registrationId ? registrationId : "") || "guest";
  const storageKey = getUserStatsStorageKey(primaryId);

  try {
    const candidateKeys: string[] = [storageKey];
    if (rawUid) {
      candidateKeys.push(`readplus_stats_${rawUid}`);
      candidateKeys.push(`${STORAGE_KEY_STATS}_${rawUid}`);
      candidateKeys.push(`${STORAGE_KEY_STATS}_${normalizeAccountStorageId(rawUid)}`);
    }
    if (rawEmail) {
      const normEmail = normalizeAccountStorageId(rawEmail);
      if (normEmail && normEmail !== "guest") {
        candidateKeys.push(`readplus_stats_${normEmail}`);
        candidateKeys.push(`${STORAGE_KEY_STATS}_${normEmail}`);
      }
    }
    if (!isGuest && registrationId) {
      const normReg = normalizeAccountStorageId(registrationId);
      candidateKeys.push(`readplus_stats_${registrationId}`);
      candidateKeys.push(`readplus_stats_${normReg}`);
      candidateKeys.push(`${STORAGE_KEY_STATS}_${registrationId}`);
    }
    if (isGuest) {
      candidateKeys.push("readplus_stats_guest");
      candidateKeys.push(`${STORAGE_KEY_STATS}_guest`);
    }

    for (const key of candidateKeys) {
      const saved = safeGetLocalStorage(key);
      if (!saved) continue;
      const parsed = safeParseJson<Partial<ReadingStats> | null>(
        saved,
        null,
        (val) => typeof val === "object" && val !== null && !Array.isArray(val)
      );
      if (parsed) {
        const sanitized = sanitizeReadingStatsObject(parsed);
        return {
          stats: sanitized,
          hasPersonalHistory: hasPersonalReadingHistory(sanitized),
          storageKey,
        };
      }
    }
  } catch {}

  return {
    stats: createEmptyReadingStats(),
    hasPersonalHistory: false,
    storageKey,
  };
}

function getLocalTodayDateStr(): string {
  return getVietnamDateKey();
}

function sanitizeReadingStatsObject(raw: Partial<ReadingStats> | null | undefined): ReadingStats {
  const base: ReadingStats = { ...createEmptyReadingStats(), ...(raw || {}) };
  const todayStr = getLocalTodayDateStr();
  const cleanMinutes = (val: unknown): number => {
    let n = Math.round(Number(val) || 0);
    if (n <= 0) return 0;
    while (n >= 36000) n -= 36000;
    while (n >= 18000) n -= 18000;
    return Math.max(0, n);
  };
  const cleanPages = (val: unknown, validMin: number): number => {
    let p = Math.round(Number(val) || 0);
    if (p <= 0) return 0;
    while (p >= 14400) p -= 14400;
    while (p >= 7200) p -= 7200;
    if (p <= 0 && validMin > 0) return 0;
    return Math.max(0, p);
  };
  const savedLastDate = (base.lastReadDate || base.lastSessionDate || "").trim();
  const isSameDay = savedLastDate === todayStr;
  const todayHistory = base.readingHistoryByDate?.[todayStr];
  const todayRecordedMinutes = cleanMinutes(
    Math.max(Number(todayHistory?.minutes) || 0, Number(base.dailyHistory?.[todayStr]) || 0)
  );
  const minToday = isSameDay
    ? Math.max(cleanMinutes(base.totalMinutesToday), todayRecordedMinutes)
    : todayRecordedMinutes;
  const hasAdminOverride = Boolean(
    base.adminOverride &&
      typeof base.adminOverride.totalMinutes === "number" &&
      base.adminOverride.totalMinutes >= 0
  );
  const minWeek = hasAdminOverride
    ? Math.max(
        cleanMinutes(base.totalMinutes),
        cleanMinutes(base.adminOverride?.totalMinutes)
      )
    : Math.max(
        minToday,
        cleanMinutes(base.totalMinutesWeek),
        cleanMinutes(base.totalMinutes),
        cleanMinutes(base.totalMinutesRead)
      );
  const pagesToday = isSameDay
    ? Math.max(
        cleanPages(base.totalPagesToday, minToday),
        cleanPages(todayHistory?.pages ?? 0, minToday)
      )
    : cleanPages(todayHistory?.pages ?? 0, minToday);
  const pagesRead = hasAdminOverride
    ? Math.max(
        cleanPages(base.totalPagesRead, minWeek),
        cleanPages(base.adminOverride?.totalPages, minWeek)
      )
    : Math.max(
        pagesToday,
        cleanPages(base.totalPagesWeek, minWeek),
        cleanPages(base.totalPagesRead, minWeek)
      );
  const pagesWeek = pagesRead;

  const historyDates = Object.keys(base.readingHistoryByDate || {}).filter(
    (k) =>
      (Number(base.readingHistoryByDate?.[k]?.minutes) || 0) >=
      minStreakMinutesForDate(getVietnamDateKey(k))
  );
  const dailyDates = Object.keys(base.dailyHistory || {}).filter(
    (k) => (Number(base.dailyHistory?.[k]) || 0) >= minStreakMinutesForDate(getVietnamDateKey(k))
  );
  const activeDatesSet = new Set<string>([
    ...historyDates.map((d) => getVietnamDateKey(d)),
    ...dailyDates.map((d) => getVietnamDateKey(d)),
    ...(Array.isArray(base.activeDates)
      ? base.activeDates
          .map((d) => getVietnamDateKey(d))
          .filter((d) => {
            const minReq = minStreakMinutesForDate(d);
            const explicitDaily = base.dailyHistory?.[d];
            const explicitHist = base.readingHistoryByDate?.[d]?.minutes;
            if (explicitDaily !== undefined && Number(explicitDaily) < minReq) {
              return false;
            }
            if (explicitHist !== undefined && Number(explicitHist) < minReq) {
              return false;
            }
            return true;
          })
      : []),
  ]);
  if (minToday >= minStreakMinutesForDate(todayStr)) {
    activeDatesSet.add(todayStr);
  }

  const rawStreak = Math.max(
    0,
    Math.round(Number(base.currentStreak) || 0),
    Math.round(Number(base.streak) || 0),
    Math.round(Number(base.adminOverride?.streak) || 0)
  );
  const normalizedManualBase = normalizeManualStreakBase(base.manualStreakBase, todayStr);
  const healedStreak = calculateStreak({
    activeDateKeys: activeDatesSet,
    dailyHistory: base.dailyHistory,
    bridgedOutageDates: base.bridgedOutageDates,
    todayKey: todayStr,
    lastReadDate: savedLastDate || null,
    adminOverride: base.adminOverride || null,
    manualStreakBase: normalizedManualBase,
    fallbackStreak: rawStreak,
  });
  const longestStreak = Math.max(
    healedStreak,
    Math.round(Number(base.longestStreak) || 0)
  );
  const normalizedLastReadDate = (
    savedLastDate ||
    (minToday >= minStreakMinutesForDate(todayStr) ? todayStr : "")
  ).trim();
  const totalSecondsToday =
    Math.max(isSameDay ? Math.round(Number(base.totalSecondsToday) || 0) : 0, minToday * 60);

  let calendarWeekMinutes = 0;
  const weekDays = getVietnamWeekDays();
  for (const dayItem of weekDays) {
    const dayKey = dayItem.dateStr;
    calendarWeekMinutes += Math.max(
      Number(base.dailyHistory?.[dayKey]) || 0,
      Number(base.readingHistoryByDate?.[dayKey]?.minutes) || 0,
      dayKey === todayStr ? minToday : 0
    );
  }
  const storedWeekMinutes = getStoredVietnamWeekMinutes(
    base.totalMinutesWeek, savedLastDate, weekDays[0].dateStr, todayStr
  );
  const cleanWeekMinutes = Math.min(minWeek, Math.max(minToday, calendarWeekMinutes, storedWeekMinutes));

  return {
    ...base,
    totalMinutes: minWeek,
    totalMinutesRead: minWeek,
    totalMinutesToday: minToday,
    totalMinutesWeek: cleanWeekMinutes,
    totalSecondsToday,
    totalPagesToday: pagesToday,
    totalPagesWeek: pagesWeek,
    totalPagesRead: pagesRead,
    currentStreak: healedStreak,
    streak: healedStreak,
    longestStreak,
    lastReadDate: normalizedLastReadDate,
    lastSessionDate: normalizedLastReadDate,
    activeDates: Array.from(activeDatesSet).sort(),
    ...(normalizedManualBase ? { manualStreakBase: normalizedManualBase } : {}),
  };
}

function applyReadingSessionToStats(
  prev: ReadingStats,
  minutesAdded: number,
  pagesAdded: number,
  secondsAdded?: number,
  customDateStr?: string,
  recoveredStreakDays?: number
): {
  nextStats: ReadingStats;
  effectiveMinutesAdded: number;
  effectivePagesAdded: number;
} {
  const todayStr = getLocalTodayDateStr();
  const targetDateStr = customDateStr || todayStr;

  const rawSeconds = Math.max(0, Math.round(Number(secondsAdded) || 0));
  const savedLastDate = (prev.lastReadDate || prev.lastSessionDate || "").trim();
  const isSameDay = savedLastDate === todayStr;

  const prevHistory = prev.readingHistoryByDate || {};
  const todayHistory = prevHistory[todayStr];

  const prevSecondsToday = isSameDay
    ? Math.max(0, Math.round(Number(prev.totalSecondsToday) || 0))
    : Math.max(0, Math.round(Number(todayHistory?.minutes) || 0) * 60);
  const nextSecondsToday =
    targetDateStr === todayStr ? prevSecondsToday + rawSeconds : prevSecondsToday;

  // Quy chuẩn: chỉ tính phút đã hoàn thành (>= 60 giây => Math.floor, tối đa 90 phút/phiên)
  const minStreakThreshold =
    typeof MIN_STREAK_MINUTES_PER_DAY === "number" ? MIN_STREAK_MINUTES_PER_DAY : 20;
  const cappedSeconds = Math.min(90 * 60, rawSeconds);
  const computedMinutesFromSeconds =
    cappedSeconds >= 60 ? Math.floor(cappedSeconds / 60) : 0;
  const rawRequestedMinutes =
    rawSeconds > 0
      ? computedMinutesFromSeconds
      : Math.round(Number(minutesAdded) || 0);
  const effectiveMinutesAdded =
    rawRequestedMinutes > 0
      ? Math.max(1, Math.min(90, rawRequestedMinutes))
      : 0;
  const effectivePagesAdded =
    effectiveMinutesAdded > 0
      ? Math.max(1, Math.min(250, Math.round(Number(pagesAdded) || 0)))
      : rawSeconds === 0
        ? Math.max(0, Math.min(250, Math.round(Number(pagesAdded) || 0)))
        : 0;

  const prevMinutesToday = isSameDay
    ? Number(prev.totalMinutesToday) || 0
    : Math.max(
        Number(todayHistory?.minutes) || 0,
        Number(prev.dailyHistory?.[todayStr]) || 0
      );
  const prevPagesToday = isSameDay
    ? Number(prev.totalPagesToday) || 0
    : Number(todayHistory?.pages) || 0;

  const dateHistoryEntry = prevHistory[targetDateStr] || { minutes: 0, pages: 0 };
  const prevTargetMinutes =
    targetDateStr === todayStr
      ? prevMinutesToday
      : Math.max(
          Number(dateHistoryEntry.minutes) || 0,
          Number(prev.dailyHistory?.[targetDateStr]) || 0
        );
  const nextMinutesToday =
    targetDateStr === todayStr
      ? prevMinutesToday + effectiveMinutesAdded
      : prevMinutesToday;
  const nextTargetDateMinutes = prevTargetMinutes + effectiveMinutesAdded;
  const nextPagesToday =
    targetDateStr === todayStr
      ? prevPagesToday + effectivePagesAdded
      : prevPagesToday;

  const updatedHistory = {
    ...prevHistory,
    [targetDateStr]: {
      minutes: nextTargetDateMinutes,
      pages: (Number(dateHistoryEntry.pages) || 0) + effectivePagesAdded,
    },
  };
  const updatedDailyHistory: Record<string, number> = {
    ...(prev.dailyHistory || {}),
    [targetDateStr]: nextTargetDateMinutes,
  };

  // Tính Chuỗi ngày đọc: chỉ công nhận ngày đạt tối thiểu 20 phút tích lũy, bỏ 1 ngày là đứt chuỗi
  const prevCurrentStreak = Math.max(0, Number(prev.currentStreak) || 0);
  const prevLongestStreak = Math.max(0, Number(prev.longestStreak) || 0);
  const manualRecoveredStreak = Math.max(
    0,
    Math.round(Number(recoveredStreakDays) || 0)
  );
  const bridgedSet = new Set<string>(
    Array.isArray(prev.bridgedOutageDates) ? prev.bridgedOutageDates : []
  );
  let nextStreak = prevCurrentStreak;
  let nextLastReadDate = savedLastDate;

  if (manualRecoveredStreak > 0) {
    nextStreak = Math.max(prevCurrentStreak, manualRecoveredStreak);
    nextLastReadDate = todayStr;
  } else if (effectiveMinutesAdded > 0 || effectivePagesAdded > 0) {
    const requiredForDate = (dKey: string): number =>
      dKey !== todayStr && typeof minStreakMinutesForDate === "function"
        ? minStreakMinutesForDate(dKey)
        : minStreakThreshold;
    const candidateHistoryDates = new Set<string>([
      ...(prev.activeDates || []).filter((dKey) => {
        const dMin = updatedDailyHistory[dKey] ?? updatedHistory[dKey]?.minutes;
        return dMin === undefined || Number(dMin) >= requiredForDate(dKey);
      }),
      ...Object.keys(updatedHistory).filter(
        (dKey) => (Number(updatedHistory[dKey]?.minutes) || 0) >= requiredForDate(dKey)
      ),
      ...Object.keys(updatedDailyHistory).filter(
        (dKey) => (Number(updatedDailyHistory[dKey]) || 0) >= requiredForDate(dKey)
      ),
    ]);
    const computedConsecutiveStreak = calculateStreak({
      activeDateKeys: candidateHistoryDates,
      dailyHistory: updatedDailyHistory,
      bridgedOutageDates: prev.bridgedOutageDates,
      todayKey: todayStr,
      lastReadDate: savedLastDate || null,
      manualStreakBase: prev.manualStreakBase || null,
      adminOverride: prev.adminOverride || null,
    });
    const floorStreak = sessionStreakFloor(
      prevCurrentStreak,
      savedLastDate,
      targetDateStr,
      todayStr,
      nextTargetDateMinutes,
      bridgedSet
    );
    nextStreak = Math.max(computedConsecutiveStreak, floorStreak);
    if (nextTargetDateMinutes >= requiredForDate(targetDateStr)) {
      nextLastReadDate = savedLastDate > targetDateStr ? savedLastDate : targetDateStr;
    } else if (nextStreak === 0) {
      nextLastReadDate = savedLastDate;
    }
  } else {
    nextStreak =
      typeof preserveUnbrokenStreak === "function"
        ? preserveUnbrokenStreak(prevCurrentStreak, savedLastDate, todayStr, bridgedSet)
        : prevCurrentStreak;
  }

  const nextLongestStreak = Math.max(
    prevLongestStreak,
    nextStreak,
    manualRecoveredStreak
  );

  const prevTotalMinutes = Math.max(
    Number(prev.totalMinutes) || 0,
    Number(prev.totalMinutesRead) || 0,
    Number(prev.totalMinutesWeek) || 0
  );
  const nextTotalMinutes = Math.max(
    prevTotalMinutes,
    nextMinutesToday,
    prevTotalMinutes + effectiveMinutesAdded
  );

  let nextWeekMinutes = nextMinutesToday;
  if (typeof getVietnamWeekDays === "function") {
    let calendarWeek = 0;
    for (const dayItem of getVietnamWeekDays()) {
      const dayKey = dayItem.dateStr;
      calendarWeek += Math.max(
        Number(updatedDailyHistory[dayKey]) || 0,
        Number(updatedHistory[dayKey]?.minutes) || 0,
        dayKey === todayStr ? nextMinutesToday : 0
      );
    }
    nextWeekMinutes = Math.min(nextTotalMinutes, Math.max(nextMinutesToday, calendarWeek));
  }

  const nextStats: ReadingStats = {
    ...prev,
    totalMinutes: nextTotalMinutes,
    totalMinutesRead: nextTotalMinutes,
    totalMinutesToday: nextMinutesToday,
    totalMinutesWeek: nextWeekMinutes,
    totalSecondsToday: nextSecondsToday,
    totalPagesToday: nextPagesToday,
    totalPagesWeek: Math.max(
      nextPagesToday,
      (Number(prev.totalPagesWeek) || 0) + effectivePagesAdded
    ),
    totalPagesRead: Math.max(
      nextPagesToday,
      (Number(prev.totalPagesRead) || 0) + effectivePagesAdded
    ),
    currentStreak: nextStreak,
    longestStreak: nextLongestStreak,
    lastReadDate: nextLastReadDate,
    lastSessionDate: nextLastReadDate,
    dailyHistory: updatedDailyHistory,
    readingHistoryByDate: updatedHistory,
  };

  return {
    nextStats,
    effectiveMinutesAdded,
    effectivePagesAdded,
  };
}

function recoverAccountReadingStatsAndStreak(
  baseStats: ReadingStats,
  candidateAccountKeys: string[],
  userEmail: string,
  books: Book[],
  journalEntries: JournalEntry[]
): ReadingStats {
  const isPrimaryAdmin =
    (userEmail || "").trim().toLowerCase() === "doanthanhsang26@gmail.com";
  if (isPrimaryAdmin) {
    return sanitizeReadingStatsObject(baseStats);
  }

  const normalizedKeys = new Set(
    candidateAccountKeys
      .map((k) => normalizeAccountStorageId(k))
      .filter((k) => k && k !== "guest")
  );
  const todayStr = getLocalTodayDateStr();

  // 1. Quét lịch sử phiên đọc toàn cục của tài khoản này
  let matchedSessionMinutesTotal = 0;
  let matchedSessionMinutesToday = 0;
  let matchedSessionPagesTotal = 0;
  let matchedSessionPagesToday = 0;
  const distinctSessionDates = new Set<string>();

  try {
    const rawGlobal = safeGetLocalStorage(GLOBAL_READING_SESSIONS_STORAGE_KEY);
    const sessions = safeParseJson<GlobalReadingSessionEntry[]>(
      rawGlobal,
      [],
      Array.isArray
    );
    for (const s of sessions) {
      if (!s || typeof s !== "object") continue;
      const sUid = normalizeAccountStorageId(s.uid);
      const sEmail = normalizeAccountStorageId(s.userEmail);
      const sName = normalizeAccountStorageId(s.userName);
      const isMatch =
        (normalizedKeys.size > 0 &&
          (normalizedKeys.has(sUid) ||
            normalizedKeys.has(sEmail) ||
            normalizedKeys.has(sName))) ||
        (normalizedKeys.size === 0 && sUid === "guest");
      if (!isMatch) continue;

      const mins = Math.max(0, Math.round(Number(s.minutes) || 0));
      const pages = Math.max(0, Math.round(Number(s.pagesRead) || 0));
      if (mins > 0 && mins <= 600) {
        matchedSessionMinutesTotal += mins;
        if (s.dateIso === todayStr) {
          matchedSessionMinutesToday += mins;
        }
        if (s.dateIso) {
          distinctSessionDates.add(s.dateIso);
        }
      }
      if (pages > 0 && pages <= 2000) {
        matchedSessionPagesTotal += pages;
        if (s.dateIso === todayStr) {
          matchedSessionPagesToday += pages;
        }
      }
    }
  } catch {}

  // 2. Quét Nhật ký suy ngẫm của tài khoản hiện tại
  let journalMinutesTotal = 0;
  let journalPagesTotal = 0;
  for (const j of journalEntries || []) {
    if (!j) continue;
    const mins = Math.max(0, Math.round(Number(j.readingMinutes) || 0));
    const pages =
      j.fromPage && j.toPage && j.toPage >= j.fromPage
        ? j.toPage - j.fromPage + 1
        : mins > 0
        ? Math.max(1, Math.round(mins * 0.8))
        : 0;
    if (mins > 0 && mins <= 600) {
      journalMinutesTotal += mins;
      if (j.readingDate) distinctSessionDates.add(j.readingDate);
    }
    if (pages > 0 && pages <= 2000) {
      journalPagesTotal += pages;
    }
  }

  // 3. Quét lịch sử riêng của tài khoản (`readplus_history_${userId}`) và tiến độ sách riêng (`readplus_book_progress_${userId}`)
  // TUYỆT ĐỐI KHÔNG lấy `b.currentPage` của sách mẫu mặc định dùng chung để tránh lỗi nhiều tài khoản bị cộng trùng số phút!
  let booksProgressPages = 0;
  let booksEstimatedMinutes = 0;
  const primaryId =
    Array.from(normalizedKeys)[0] || "guest";

  try {
    const userHistRaw = safeGetLocalStorage(getPerUserHistoryKey(primaryId));
    const userHistList = safeParseJson<any[]>(userHistRaw, [], Array.isArray);
    for (const h of userHistList) {
      if (!h || typeof h !== "object") continue;
      const m = Math.max(0, Math.round(Number(h.minutes) || 0));
      const p = Math.max(0, Math.round(Number(h.pagesRead) || 0));
      if (m > 0 && m <= 300) {
        matchedSessionMinutesTotal = Math.max(matchedSessionMinutesTotal, m);
        if (h.dateIso === todayStr) {
          matchedSessionMinutesToday = Math.max(matchedSessionMinutesToday, m);
        }
        if (h.dateIso) distinctSessionDates.add(String(h.dateIso).slice(0, 10));
      }
      if (p > 0 && p <= 1000) {
        matchedSessionPagesTotal = Math.max(matchedSessionPagesTotal, p);
        if (h.dateIso === todayStr) {
          matchedSessionPagesToday = Math.max(matchedSessionPagesToday, p);
        }
      }
    }

    const userProgressMap = loadUserBookProgressMap(primaryId);
    for (const prog of Object.values(userProgressMap)) {
      if (!prog || typeof prog !== "object") continue;
      const curPage = Math.max(1, Number(prog.currentPage) || 1);
      if (curPage > 1) {
        const readPages = curPage - 1;
        booksProgressPages += readPages;
        booksEstimatedMinutes += Math.max(1, readPages);
        if (prog.updatedAt) {
          distinctSessionDates.add(String(prog.updatedAt).slice(0, 10));
        }
      }
    }
  } catch {}

  const historyMap = { ...(baseStats.readingHistoryByDate || {}) };
  for (const [dKey, val] of Object.entries(historyMap)) {
    if (val && (Number(val.minutes) > 0 || Number(val.pages) > 0)) {
      distinctSessionDates.add(dKey);
    }
  }

  const recoveredMinutesToday =
    (Number(baseStats.totalMinutesToday) || 0) > 0
      ? Number(baseStats.totalMinutesToday) || 0
      : matchedSessionMinutesToday > 0
      ? matchedSessionMinutesToday
      : booksEstimatedMinutes;

  const recoveredMinutesWeek = Math.max(
    Number(baseStats.totalMinutesWeek) || 0,
    recoveredMinutesToday,
    matchedSessionMinutesTotal,
    journalMinutesTotal,
    booksEstimatedMinutes
  );

  const recoveredPagesToday =
    (Number(baseStats.totalPagesToday) || 0) > 0
      ? Number(baseStats.totalPagesToday) || 0
      : matchedSessionPagesToday > 0
      ? matchedSessionPagesToday
      : booksProgressPages;

  const recoveredPagesRead = Math.max(
    Number(baseStats.totalPagesRead) || 0,
    recoveredPagesToday,
    matchedSessionPagesTotal,
    journalPagesTotal,
    booksProgressPages
  );

  const recoveredDailyHistory: Record<string, number> = {
    ...(baseStats.dailyHistory || {}),
  };
  for (const [dKey, val] of Object.entries(historyMap)) {
    const m = Math.max(0, Math.round(Number(val?.minutes) || 0));
    if (m > 0) {
      recoveredDailyHistory[dKey] = Math.max(recoveredDailyHistory[dKey] || 0, m);
    }
  }
  if (recoveredMinutesToday > 0) {
    recoveredDailyHistory[todayStr] = Math.max(
      recoveredDailyHistory[todayStr] || 0,
      recoveredMinutesToday
    );
  }

  const qualifiedRecoveredDates = Object.keys(recoveredDailyHistory).filter(
    (dKey) => (Number(recoveredDailyHistory[dKey]) || 0) >= minStreakMinutesForDate(dKey)
  );
  const recoveredStreak = calculateStreak({
    activeDateKeys: qualifiedRecoveredDates,
    dailyHistory: recoveredDailyHistory,
    bridgedOutageDates: baseStats.bridgedOutageDates,
    todayKey: todayStr,
    lastReadDate: baseStats.lastReadDate || null,
    manualStreakBase: baseStats.manualStreakBase || null,
    adminOverride: baseStats.adminOverride || null,
    fallbackStreak: Number(baseStats.currentStreak) || 0,
  });

  const recoveredLongestStreak = Math.max(
    Number(baseStats.longestStreak) || 0,
    recoveredStreak
  );
  const recoveredLastReadDate =
    recoveredMinutesToday >= minStreakMinutesForDate(todayStr)
      ? baseStats.lastReadDate && baseStats.lastReadDate > todayStr
        ? baseStats.lastReadDate
        : todayStr
      : baseStats.lastReadDate || "";

  return sanitizeReadingStatsObject({
    ...baseStats,
    totalMinutes: recoveredMinutesWeek,
    totalMinutesRead: recoveredMinutesWeek,
    totalMinutesToday: recoveredMinutesToday,
    totalMinutesWeek: recoveredMinutesWeek,
    totalPagesToday: recoveredPagesToday,
    totalPagesWeek: Math.max(Number(baseStats.totalPagesWeek) || 0, recoveredPagesToday),
    totalPagesRead: recoveredPagesRead,
    currentStreak: recoveredStreak,
    longestStreak: recoveredLongestStreak,
    lastReadDate: recoveredLastReadDate,
    lastSessionDate: recoveredLastReadDate,
    dailyHistory: recoveredDailyHistory,
    readingHistoryByDate: historyMap,
  });
}

const INITIAL_CHALLENGES: ReadingChallenge[] = [
  {
    id: "c-1",
    title: "Đọc 20 phút mỗi ngày",
    target: 20,
    current: 0,
    unit: "phút",
    iconName: "clock",
    description: "Duy trì thói quen đọc sách tối thiểu 20 phút mỗi ngày để giữ chuỗi đọc và phát triển tư duy",
    completed: false,
  },
  {
    id: "c-2",
    title: "7 ngày đọc liên tiếp",
    target: 7,
    current: 0,
    unit: "ngày",
    iconName: "flame",
    description: "Hoàn thành chuỗi 7 ngày đọc sách liên tục không gián đoạn và ghi nhật ký cảm nhận",
    completed: false,
  },
  {
    id: "c-3",
    title: "Chinh phục kiệt tác",
    target: 1,
    current: 0,
    unit: "cuốn",
    iconName: "book",
    description: "Đọc trọn vẹn 1 cuốn sách văn học kinh điển và trả lời đủ 4 câu hỏi suy ngẫm",
    completed: false,
  },
  {
    id: "c-4",
    title: "Đại sứ văn hóa đọc",
    target: 3,
    current: 0,
    unit: "lần",
    iconName: "sparkles",
    description: "Chia sẻ bài giới thiệu sách hoặc bình chọn sách yêu thích trong tháng tại Cộng đồng",
    completed: false,
  },
];

function deduplicateBooks(bookList: Book[]): Book[] {
  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();
  const result: Book[] = [];

  if (!Array.isArray(bookList)) return result;

  for (const book of bookList) {
    if (!book || !book.id) continue;
    const cleanId = String(book.id).trim();
    if (!cleanId || seenIds.has(cleanId)) {
      continue;
    }

    const titleKey = (book.title || "")
      .toLowerCase()
      .replace(/\s*\(.*?\)/g, "")
      .trim();

    const isUserCustomBook =
      book.fileType === "pdf" ||
      book.fileType === "txt" ||
      book.fileType === "uploaded" ||
      book.fileType === "published" ||
      Boolean(book.isOriginalWork);

    if (!isUserCustomBook && titleKey && seenTitles.has(titleKey)) {
      continue;
    }

    seenIds.add(cleanId);
    if (titleKey) {
      seenTitles.add(titleKey);
    }
    result.push(book);
  }

  return result;
}

function readDeletedKhktIds(): Set<string> {
  try {
    const raw = safeGetLocalStorage(KHKT_DELETED_IDS_KEY);
    const parsed = safeParseJson<string[]>(raw, [], Array.isArray);
    return new Set(parsed.map(String));
  } catch {
    return new Set();
  }
}

function markKhktIdDeleted(id: string, cccdNumber?: string) {
  try {
    const set = readDeletedKhktIds();
    if (id) set.add(id);
    if (cccdNumber) {
      const clean = String(cccdNumber).replace(/\s+/g, "").trim();
      if (clean) {
        set.add(clean);
        set.add(`khkt-cccd-${clean}`);
      }
    }
    safeSetLocalStorage(KHKT_DELETED_IDS_KEY, JSON.stringify(Array.from(set)));
  } catch {}
}

function unmarkKhktIdDeleted(id: string, cccdNumber?: string) {
  try {
    const set = readDeletedKhktIds();
    if (id) set.delete(id);
    if (cccdNumber) {
      const clean = String(cccdNumber).replace(/\s+/g, "").trim();
      if (clean) {
        set.delete(clean);
        set.delete(`khkt-cccd-${clean}`);
      }
    }
    safeSetLocalStorage(KHKT_DELETED_IDS_KEY, JSON.stringify(Array.from(set)));
  } catch {}
}

function sanitizeKhktRecordForFirestore(
  reg: StudentExperimentRegistration
): Record<string, any> {
  const cleanCccd = String(reg.cccdNumber || "").replace(/\D+/g, "").trim();
  const safeId =
    reg.id && /^[a-zA-Z0-9_-]{1,128}$/.test(reg.id)
      ? reg.id
      : `khkt-cccd-${cleanCccd || Date.now()}`;
  const docData: Record<string, any> = {
    id: safeId,
    studentName: String(reg.studentName || (reg as any).fullName || (reg as any).name || "Học sinh")
      .trim()
      .slice(0, 150),
    className: String(reg.className || (reg as any).studentClass || "9A5")
      .trim()
      .toUpperCase()
      .slice(0, 30),
    cccdNumber: (cleanCccd || "000000000").slice(0, 20),
    schoolCode: String(reg.schoolCode || (reg as any).school || "THCS-KHKT-2026")
      .trim()
      .toUpperCase()
      .slice(0, 60),
    readingGoalMinutes: Number(reg.readingGoalMinutes) || 25,
    commitmentAccepted: Boolean(reg.commitmentAccepted ?? true),
    status:
      reg.status === "approved" || reg.status === "rejected"
        ? reg.status
        : "pending",
    submittedAt: String(
      reg.submittedAt || new Date().toLocaleDateString("vi-VN")
    ).slice(0, 100),
    updatedAtMs: Number(reg.updatedAtMs) || Date.now(),
  };

  if (reg.email) docData.email = String(reg.email).toLowerCase().trim();
  if (reg.uid) docData.uid = String(reg.uid).trim();
  if (reg.reviewedAt) docData.reviewedAt = String(reg.reviewedAt);
  if (reg.reviewedBy) docData.reviewedBy = String(reg.reviewedBy);
  if (reg.reviewNote) docData.reviewNote = String(reg.reviewNote);

  return docData;
}

function mergeKhktRegistrationsList(
  lists: StudentExperimentRegistration[][],
  deletedSet: Set<string> = new Set()
): StudentExperimentRegistration[] {
  const byCccdOrId = new Map<string, StudentExperimentRegistration>();

  const shouldReplace = (
    existing: StudentExperimentRegistration,
    candidate: StudentExperimentRegistration
  ): boolean => {
    const existingTime = Number(existing.updatedAtMs) || 0;
    const candidateTime = Number(candidate.updatedAtMs) || 0;

    if (candidateTime > 0 && existingTime > 0 && candidateTime !== existingTime) {
      return candidateTime > existingTime;
    }
    if (candidateTime > 0 && existingTime === 0) {
      if (
        (existing.status === "approved" || existing.status === "rejected") &&
        candidate.status === "pending"
      ) {
        return false;
      }
      return true;
    }
    if (existingTime > 0 && candidateTime === 0) {
      if (
        (candidate.status === "approved" || candidate.status === "rejected") &&
        existing.status === "pending"
      ) {
        return true;
      }
      return false;
    }

    if (
      (candidate.status === "approved" || candidate.status === "rejected") &&
      existing.status === "pending"
    ) {
      return true;
    }
    return false;
  };

  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      if (!raw || typeof raw !== "object") continue;
      const rawName = String(
        raw.studentName || (raw as any).fullName || (raw as any).name || ""
      ).trim();
      if (!rawName && !raw.cccdNumber && !raw.email) continue;
      const cleanCccd = String(raw.cccdNumber || "").replace(/\D+/g, "").trim();
      const canonicalId =
        raw.id && /^[a-zA-Z0-9_-]+$/.test(raw.id)
          ? raw.id
          : `khkt-cccd-${cleanCccd || Date.now()}`;

      if (
        deletedSet.has(canonicalId) ||
        (raw.id && deletedSet.has(raw.id)) ||
        (cleanCccd && deletedSet.has(cleanCccd))
      ) {
        continue;
      }

      const normalized: StudentExperimentRegistration = {
        ...raw,
        id: canonicalId,
        studentName: rawName || "Học sinh READ+",
        className: String(raw.className || (raw as any).studentClass || "9A5")
          .trim()
          .toUpperCase(),
        cccdNumber: cleanCccd,
        schoolCode: String(raw.schoolCode || (raw as any).school || "THCS-KHKT-2026")
          .trim()
          .toUpperCase(),
        ...(raw.email ? { email: String(raw.email).toLowerCase().trim() } : {}),
        status:
          raw.status === "approved" || raw.status === "rejected"
            ? raw.status
            : "pending",
        commitmentAccepted: Boolean(raw.commitmentAccepted ?? true),
        readingGoalMinutes: Number(raw.readingGoalMinutes) || 25,
      };

      const key = cleanCccd || canonicalId;
      const existing = byCccdOrId.get(key);
      if (!existing) {
        byCccdOrId.set(key, normalized);
      } else if (shouldReplace(existing, normalized)) {
        byCccdOrId.set(key, {
          ...existing,
          ...normalized,
          id: existing.id.startsWith("khkt-cccd-")
            ? existing.id
            : normalized.id,
          email: normalized.email || existing.email,
          uid: normalized.uid || existing.uid,
        });
      } else {
        byCccdOrId.set(key, {
          ...normalized,
          ...existing,
          email: existing.email || normalized.email,
          uid: existing.uid || normalized.uid,
        });
      }
    }
  }

  return Array.from(byCccdOrId.values()).sort(
    (a, b) => (Number(b.updatedAtMs) || 0) - (Number(a.updatedAtMs) || 0)
  );
}

function AppContent() {
  const {
    user,
    currentUser,
    isAdmin,
    isLoading: isAuthLoading,
    readingProgressMap,
    syncBookReadingProgress,
    openLoginModal,
    getAdminAuthHeaders,
    isLoginModalOpen,
    closeLoginModal,
    refreshAdminStatus,
  } = useAuth();
  const hasAdminAccess = Boolean(
    isAdmin ||
      user?.role === "admin" ||
      isEmailSystemAdmin(user?.email) ||
      isEmailSystemAdmin(currentUser?.email)
  );

  // Phát hiện trình duyệt nhúng Zalo / Messenger để hiển thị Banner hướng dẫn mở bằng Chrome / Safari
  const [inAppBrowserInfo] = useState<{ isInApp: boolean; appName: string }>(() =>
    detectInAppBrowser()
  );
  const [dismissedInAppBanner, setDismissedInAppBanner] = useState<boolean>(false);
  const [copiedCurrentUrl, setCopiedCurrentUrl] = useState<boolean>(false);

  const handleCopyCurrentUrl = useCallback(() => {
    try {
      if (typeof window !== "undefined" && navigator.clipboard) {
        navigator.clipboard.writeText(window.location.href);
        setCopiedCurrentUrl(true);
        window.setTimeout(() => setCopiedCurrentUrl(false), 3000);
      }
    } catch {}
  }, []);

  // Books state: Khởi tạo Kho sách mặc định an toàn với try...catch & fallback (bắt buộc kiểm tra Array.isArray)
  const [books, setBooks] = useState<Book[]>(() => {
    try {
      const savedCatalog = safeGetLocalStorage(STORAGE_KEY_BOOKS);
      const parsed = safeParseJson<Book[]>(savedCatalog, [], Array.isArray);
      const safeParsed = Array.isArray(parsed) ? parsed : [];
      if (safeParsed.length > 0) {
        const validBooks = filterOutDeletedBooks(safeParsed).map((b: Book) =>
          ensureBookHasReadableContent(b)
        );
        const existingIds = new Set(validBooks.map((b: Book) => b.id));
        const missingDefaults = filterOutDeletedBooks(INITIAL_BOOKS)
          .filter((b) => !existingIds.has(b.id))
          .map((b) => ensureBookHasReadableContent(b));
        return deduplicateBooks([...validBooks, ...missingDefaults]);
      }
    } catch (e) {
      console.error(e);
    }
    return filterOutDeletedBooks(
      Array.isArray(INITIAL_BOOKS) ? INITIAL_BOOKS : []
    ).map((b) => ensureBookHasReadableContent(b));
  });

  // Active reading book
  const [activeBook, setActiveBook] = useState<Book | null>(null);
  const [isExternalWebModalOpen, setIsExternalWebModalOpen] = useState<boolean>(false);
  const [selectedExternalWebBook, setSelectedExternalWebBook] = useState<Book | null>(null);
  const [hasLoadedCloudBooks, setHasLoadedCloudBooks] = useState<boolean>(false);
  const previousActiveBookRef = useRef<Book | null>(null);
  const activeReaderOpenedAtRef = useRef<number | null>(null);

  // Deep Link refs: giữ tham số ?book=...&page=... ban đầu để tự mở đúng sách 1 lần (kể cả sau khi tải Firestore / đăng nhập)
  const initialDeepLinkRef = useRef(parseBookDeepLinkFromUrl());
  const hasHandledInitialDeepLinkRef = useRef<boolean>(false);
  const booksRef = useRef<Book[]>(books);
  booksRef.current = books;
  const activeBookRef = useRef<Book | null>(activeBook);
  activeBookRef.current = activeBook;
  const isExternalWebModalOpenRef = useRef<boolean>(isExternalWebModalOpen);
  isExternalWebModalOpenRef.current = isExternalWebModalOpen;

  // Mở sách an toàn: luôn đảm bảo sách có đầy đủ nội dung trang đọc (pages/chapters) và đồng bộ URL Deep Link (?book=...&page=...)
  const handleOpenBookReader = useCallback(
    (
      rawBook: Book | null,
      options?: { skipPushState?: boolean; initialPage?: number }
    ) => {
      if (!rawBook) {
        activeReaderOpenedAtRef.current = null;
        setActiveBook(null);
        clearBookDeepLinkUrl();
        return;
      }

      hasHandledInitialDeepLinkRef.current = true;

      // Nếu là Sách đọc qua Link web ngoài (do Admin cấu hình) -> Mở giao diện chi tiết phiên đọc & tính giờ
      if (isExternalWebLinkBook(rawBook)) {
        setSelectedExternalWebBook(rawBook);
        setIsExternalWebModalOpen(true);
        if (options?.skipPushState) {
          replaceBookDeepLinkPage(rawBook.id, 1);
        } else {
          pushBookDeepLinkUrl(rawBook.id, 1);
        }
        return;
      }

      const maxPages = Math.max(
        1,
        Number(rawBook.totalPages) ||
          (Array.isArray(rawBook.pages) ? rawBook.pages.length : 1) ||
          1
      );
      const requestedPage =
        typeof options?.initialPage === "number" && options.initialPage >= 1
          ? Math.min(options.initialPage, Math.max(maxPages, options.initialPage))
          : Math.max(1, rawBook.currentPage || 1);

      const readyBook = ensureBookHasReadableContent({
        ...rawBook,
        readerMode: "text",
        currentPage: requestedPage,
      });

      activeReaderOpenedAtRef.current = Date.now();
      setActiveBook(readyBook);
      if (options?.skipPushState) {
        replaceBookDeepLinkPage(readyBook.id, readyBook.currentPage || requestedPage);
      } else {
        pushBookDeepLinkUrl(readyBook.id, readyBook.currentPage || requestedPage);
      }
    },
    []
  );

  const [currentTab, setCurrentTab] = useState<NavTab>(() => {
    if (APP_ADMIN_ONLY) return "admin";
    try {
      const savedTab =
        typeof window !== "undefined" && window.sessionStorage
          ? (window.sessionStorage.getItem("readplus_active_nav_tab_v1") as NavTab | null)
          : null;
      if (
        savedTab &&
        [
          "library",
          "default_library",
          "publish",
          "journal",
          "progress",
          "share",
          "community",
          "challenges",
          "khkt",
          "admin",
        ].includes(savedTab)
      ) {
        return savedTab;
      }
    } catch {}
    return "library";
  });

  useEffect(() => {
    try {
      if (currentTab !== "finder" && typeof window !== "undefined" && window.sessionStorage) {
        window.sessionStorage.setItem("readplus_active_nav_tab_v1", currentTab);
      }
    } catch {}
  }, [currentTab]);

  // Chặn triệt để lỗi Unhandled Promise Rejection từ PDF.js worker hoặc mạng làm crash ứng dụng
  useEffect(() => {
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      console.warn("Đã bắt lỗi ngoại lệ bất đồng bộ (Unhandled Rejection):", event.reason);
      event.preventDefault();
    };
    window.addEventListener("unhandledrejection", handleUnhandledRejection);
    return () => {
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    };
  }, []);

  // Đánh dấu React App đã mount thành công cho Bootloader tự cứu hộ trong index.html
  useEffect(() => {
    if (typeof window !== "undefined") {
      (window as any).__READPLUS_MOUNTED__ = true;
    }
  }, []);

  // Đã tắt tự động chạy migration ghi đè dữ liệu khi khởi động App để bảo toàn tuyệt đối totalMinutes

  // Journal entries (readingLogs): Khởi tạo tách biệt hoàn toàn theo UID tài khoản
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>(() => {
    try {
      if (user?.uid && user.role !== "guest") {
        const saved = safeGetLocalStorage(`${STORAGE_KEY_JOURNAL}_${user.uid}`);
        if (saved) {
          return safeParseJson<JournalEntry[]>(saved, [], Array.isArray);
        }
        return [];
      }
    } catch {}
    return INITIAL_JOURNAL;
  });

  // Challenges: Khởi tạo tách biệt hoàn toàn theo UID tài khoản
  const [challenges, setChallenges] = useState<ReadingChallenge[]>(() => {
    const defaultChallenges = INITIAL_CHALLENGES.map((c) => ({
      ...c,
      current: 0,
      completed: false,
    }));
    try {
      if (user?.uid && user.role !== "guest") {
        const saved = safeGetLocalStorage(`${STORAGE_KEY_CHALLENGES}_${user.uid}`);
        if (saved) {
          return safeParseJson<ReadingChallenge[]>(
            saved,
            defaultChallenges,
            (arr) => Array.isArray(arr) && arr.length > 0
          );
        }
        return defaultChallenges;
      }
    } catch {}
    return defaultChallenges;
  });

  // Reading Stats (readingStats): Khởi tạo tách biệt hoàn toàn theo từng tài khoản (`readplus_stats_${userId}`)
  // Không dùng dữ liệu mặc định dùng chung và không ghi đè nếu người dùng đã có lịch sử cá nhân
  const [stats, setStats] = useState<ReadingStats>(() => {
    return loadInitialUserStats(user).stats;
  });

  // State danh sách độc giả của Bảng thống kê được đồng bộ với localStorage
  const [readersTableState, setReadersTableState] = useState<ReaderAnalyticsProfile[]>(() =>
    loadPersistedReadersState()
  );
  const [readersTableVersion, setReadersTableVersion] = useState<number>(0);

  /**
   * Hàm `handleRestoreData`: Đọc dữ liệu từ các ô input của khung
   * "KHÔI PHỤC DỮ LIỆU & BÙ LỊCH SỬ ĐỌC", cập nhật state `stats` của độc giả đang được chọn,
   * lưu mảng state đã cập nhật vào localStorage bằng `safeSetLocalStorage`,
   * và kích hoạt re-render bảng thống kê ngay lập tức.
   */
  const handleRestoreData = useCallback(
    (input: {
      uid: string;
      displayName?: string;
      className?: string;
      email?: string;
      totalMinutes: number;
      totalPages: number;
      streak: number;
      historicalDateIso: string;
      dayMinutes: number;
      bookTitle: string;
      bookAuthor?: string;
    }): ReaderAnalyticsProfile[] => {
      const targetUid = (input.uid || "").trim();
      // Bắt buộc phải có đúng 1 học sinh cụ thể (selectedUserId)
      if (!targetUid || targetUid === "guest") {
        return readersTableState;
      }

      const cleanDayMinutes = Math.max(0, Math.round(Number(input.dayMinutes) || 0));
      const cleanDateIso = getVietnamDateKey(input.historicalDateIso);
      const cleanBookTitle = (input.bookTitle || "Sách đang đọc trên READ+").trim();
      const cleanBookAuthor = (input.bookAuthor || "Thư viện READ+").trim();
      const cleanPagesForDay =
        cleanDayMinutes > 0 ? Math.max(1, Math.round(cleanDayMinutes * 0.8)) : 0;

      const explicitTotalMinutes = Math.max(0, Math.round(Number(input.totalMinutes) || 0));
      const explicitTotalPages = Math.max(0, Math.round(Number(input.totalPages) || 0));
      const explicitStreak = Math.max(0, Math.round(Number(input.streak) || 0));

      const selectedUserStatsKey = getUserStatsStorageKey(targetUid);
      const normTargetUid = normalizeAccountStorageId(targetUid);
      const nowMs = Date.now();
      const todayIso = getVietnamDateKey();

      // 1. Chỉ cập nhật state & cache cục bộ (việc ghi Cloud SQL đã được thực hiện tuần tự & await ở AdminReadingAnalytics)
      const shouldUpdateCurrentUserLocalCache = Boolean(
        user?.uid && (targetUid === user.uid || normTargetUid === normalizeAccountStorageId(user.uid))
      );

      let updatedReaderStats: ReadingStats | null = null;
      if (shouldUpdateCurrentUserLocalCache) {
        const restoreRes = restoreSingleAccountDataAndStreak({
          accountId: targetUid,
          displayName: input.displayName,
          className: input.className,
          email: input.email,
          streakDays: explicitStreak,
          minutesToday: cleanDayMinutes,
          pagesToday: cleanPagesForDay,
          totalMinutesRead: explicitTotalMinutes,
          totalPagesRead: explicitTotalPages,
          historicalDateIso: cleanDateIso,
          bookTitle: cleanBookTitle,
          bookAuthor: cleanBookAuthor,
          isDirectAdminOverride: true,
        });

        const rawRestored = (restoreRes as any)?.nextStats ?? restoreRes;
        const candidateStats =
          rawRestored && typeof rawRestored === "object"
            ? sanitizeReadingStatsObject(rawRestored)
            : createEmptyReadingStats();
        const finalAdminMinutes =
          explicitTotalMinutes > 0
            ? explicitTotalMinutes
            : Math.max(
                Number(candidateStats.totalMinutes) || 0,
                Number(candidateStats.totalMinutesRead) || 0,
                Number(candidateStats.totalMinutesWeek) || 0
              );
        const finalAdminPages =
          explicitTotalPages > 0
            ? explicitTotalPages
            : Math.max(Number(candidateStats.totalPagesRead) || 0, cleanPagesForDay);
        const finalAdminStreak = explicitStreak;

        updatedReaderStats = {
          ...candidateStats,
          totalMinutes: finalAdminMinutes,
          totalMinutesRead: finalAdminMinutes,
          totalMinutesWeek: finalAdminMinutes,
          totalPagesRead: finalAdminPages,
          totalPagesWeek: finalAdminPages,
          currentStreak: finalAdminStreak,
          streak: finalAdminStreak,
          longestStreak: Math.max(Number(candidateStats.longestStreak) || 0, finalAdminStreak),
          lastReadDate:
            finalAdminStreak > 0
              ? [String(candidateStats.lastReadDate || ""), cleanDateIso, todayIso]
                  .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
                  .sort()
                  .pop() || todayIso
              : String(candidateStats.lastReadDate || ""),
          ...(finalAdminStreak > 0
            ? {
                manualStreakBase: {
                  streak: finalAdminStreak,
                  baseDate: todayIso,
                  updatedAt: nowMs,
                },
              }
            : { manualStreakBase: undefined }),
          adminOverride: {
            totalMinutes: finalAdminMinutes,
            totalPages: finalAdminPages,
            streak: finalAdminStreak,
            baseDate: finalAdminStreak > 0 ? todayIso : cleanDateIso,
            updatedAt: nowMs,
          },
        };
        const serializedStats = JSON.stringify(updatedReaderStats);

        safeSetLocalStorage(selectedUserStatsKey, serializedStats);
        safeSetLocalStorage(`readplus_stats_${targetUid}`, serializedStats);
        safeSetLocalStorage(`${STORAGE_KEY_STATS}_${targetUid}`, serializedStats);
        if (normTargetUid && normTargetUid !== "guest") {
          safeSetLocalStorage(`${STORAGE_KEY_STATS}_${normTargetUid}`, serializedStats);
        }

        setStats(updatedReaderStats);
      }

      // 2. Cập nhật thuần trên RAM cho mảng state của bảng thống kê (không gọi ghi mạng trùng lặp)
      const latestReaders = loadPersistedReadersState();
      const sourceReaders = ensureStrictUniqueReadersList(
        latestReaders.length > 0 ? latestReaders : readersTableState
      );
      const nextReaders = sourceReaders.map((r) => {
        if (r.uid !== targetUid) return r;
        return applyDirectOverrideToProfileObject(
          r,
          {
            uid: targetUid,
            targetName: input.displayName || r.name,
            totalMinutes: explicitTotalMinutes,
            totalPages: explicitTotalPages,
            streak: explicitStreak,
            minutesToday: cleanDayMinutes,
            historicalDateIso: cleanDateIso,
            bookTitle: cleanBookTitle,
            bookAuthor: cleanBookAuthor,
            updatedAt: new Date(nowMs).toISOString(),
            updatedAtMs: nowMs,
            isDirectAdminOverride: true,
          },
          true
        );
      });

      // 3. Kích hoạt re-render bảng thống kê ngay lập tức
      setReadersTableState(nextReaders);
      setReadersTableVersion((v) => v + 1);

      return nextReaders;
    },
    [readersTableState, user?.uid]
  );

  const [syncedUid, setSyncedUid] = useState<string | null>(null);
  const [readingSessionToast, setReadingSessionToast] = useState<string | null>(null);
  const readingSessionToastTimeoutRef = useRef<number | null>(null);

  // Lắng nghe sự kiện khôi phục tài khoản từ Góc đọc hoặc Bảng Admin
  useEffect(() => {
    const handleRestoredEvent = (e: Event) => {
      const custom = e as CustomEvent<{ accountId?: string; stats?: Partial<ReadingStats> }>;
      const detail = custom.detail;
      if (!detail || !detail.stats) return;
      const activeKey = normalizeAccountStorageId(
        (user?.uid && user.role !== "guest" ? user.uid : "") ||
          user?.email ||
          "guest"
      );
      if (!detail.accountId || detail.accountId === activeKey) {
        setStats(sanitizeReadingStatsObject(detail.stats));
      }
    };
    window.addEventListener(ACCOUNT_DATA_RESTORED_EVENT, handleRestoredEvent);
    return () => {
      window.removeEventListener(ACCOUNT_DATA_RESTORED_EVENT, handleRestoredEvent);
    };
  }, [user?.uid, user?.email, user?.role]);

  // Modals state (Camera tuyệt đối không tự kích hoạt ngầm khi chưa mở modal đọc sách)
  const [isUploadModalOpen, setIsUploadModalOpen] = useState<boolean>(false);
  const [isFinderModalOpen, setIsFinderModalOpen] = useState<boolean>(false);
  const [isOnlineLibraryOpen, setIsOnlineLibraryOpen] = useState<boolean>(false);
  const [onlineLibraryQuery, setOnlineLibraryQuery] = useState<string>("");
  const [isAiConfigured, setIsAiConfigured] = useState<boolean>(true);
  const [isAppearanceOpen, setIsAppearanceOpen] = useState<boolean>(false);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState<boolean>(false);
  const [isPaperCameraOpen, setIsPaperCameraOpen] = useState<boolean>(false);
  const [selectedCommunityBookId, setSelectedCommunityBookId] = useState<string | null>(null);

  // 2. CHỐNG TRÀN BỘ NHỚ (OUT OF MEMORY) TRÊN ĐIỆN THOẠI KHI THOÁT TRANG ĐỌC SÁCH HOẶC ĐÓNG CAMERA
  useEffect(() => {
    const prevBook = previousActiveBookRef.current;
    if (prevBook && (!activeBook || activeBook.id !== prevBook.id)) {
      // Thu hồi các ObjectURL tạm của file PDF nếu có
      const candidateUrls = [prevBook.fileUrl, prevBook.pdfDataUrl, prevBook.readUrl];
      for (const u of candidateUrls) {
        if (typeof u === "string" && u.startsWith("blob:")) {
          try {
            URL.revokeObjectURL(u);
          } catch {}
        }
      }
    }
    previousActiveBookRef.current = activeBook;

    // Khi người dùng thoát khỏi trang đọc sách và không mở modal Camera đọc sách giấy / QR, đảm bảo tắt sạch mọi MediaStream còn sót
    return () => {
      if (!isPaperCameraOpen && !isQrScannerOpen && typeof document !== "undefined") {
        try {
          const videos = document.querySelectorAll("video");
          videos.forEach((videoEl) => {
            const mediaStream = videoEl.srcObject as MediaStream | null;
            if (mediaStream && typeof mediaStream.getTracks === "function") {
              mediaStream.getTracks().forEach((track) => {
                try {
                  track.stop();
                } catch {}
              });
              videoEl.srcObject = null;
            }
          });
        } catch {}
      }
    };
  }, [activeBook, isPaperCameraOpen, isQrScannerOpen]);

  // Danh sách học sinh thực nghiệm đăng ký (experimentalStudents)
  const [khktRegistrations, setKhktRegistrations] = useState<StudentExperimentRegistration[]>(() => {
    try {
      const deletedSet = readDeletedKhktIds();
      const saved =
        safeGetLocalStorage("readplus_khkt_registrations") ||
        safeGetLocalStorage("readplus_khkt_registrations_v1");
      const parsed = safeParseJson<StudentExperimentRegistration[]>(saved, [], Array.isArray);
      const safeList = Array.isArray(parsed) ? parsed : [];
      if (safeList.length > 0) {
        return mergeKhktRegistrationsList([safeList], deletedSet);
      }
    } catch {}
    return [];
  });
  const [myKhktRegistrationId, setMyKhktRegistrationId] = useState<string | null>(() =>
    safeGetLocalStorage("readplus_my_khkt_reg_id_v1")
  );
  const [myKhktCccd, setMyKhktCccd] = useState<string | null>(() =>
    safeGetLocalStorage("readplus_my_khkt_cccd_v1")
  );
  const [isSyncingKhkt, setIsSyncingKhkt] = useState<boolean>(false);
  const [lastKhktSyncedAt, setLastKhktSyncedAt] = useState<string | null>(null);
  const [khktPortalSubTab, setKhktPortalSubTab] = useState<"student" | "admin">("student");

  // Mảng bài viết cộng đồng (communityPosts)
  const [communityPosts, setCommunityPosts] = useState<CommunityPost[]>(() => {
    const saved = safeGetLocalStorage("readplus_khkt_community_posts");
    const parsed = safeParseJson<CommunityPost[]>(saved, [], Array.isArray);
    return Array.isArray(parsed) ? parsed : [];
  });
  const [communityNominations, setCommunityNominations] = useState<BookNomination[]>(() => {
    const saved = safeGetLocalStorage("readplus_khkt_community_nominations");
    const parsed = safeParseJson<BookNomination[]>(saved, [], Array.isArray);
    return Array.isArray(parsed) ? parsed : [];
  });

  // Default Bookshelf Hard-Lock State (Tab 3 Admin)
  const [isCatalogLocked, setIsCatalogLocked] = useState<boolean>(() => {
    const saved = safeGetLocalStorage("readplus_khkt_catalog_lock");
    const parsed = safeParseJson<boolean>(saved, true, (v) => typeof v === "boolean");
    return parsed !== false;
  });

  const buildSafeApiUrl = useCallback((endpointPath: string): string => {
    const rawEnvBase =
      import.meta.env?.VITE_KHKT_API_URL ||
      import.meta.env?.VITE_GOOGLE_SCRIPT_URL ||
      import.meta.env?.VITE_API_BASE_URL ||
      "";
    const cleanBase =
      typeof rawEnvBase === "string" &&
      rawEnvBase.trim() !== "" &&
      rawEnvBase.trim() !== "undefined" &&
      rawEnvBase.trim() !== "null" &&
      !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(rawEnvBase.trim())
        ? rawEnvBase.trim().replace(/\/+$/, "")
        : "";

    if (cleanBase && /^https?:\/\/script\.google\.com/i.test(cleanBase)) {
      return cleanBase;
    }
    return cleanBase ? `${cleanBase}${endpointPath}` : endpointPath;
  }, []);

  // Hàm đồng bộ 2 chiều danh sách Đăng ký Thực nghiệm KHKT giữa Cloud Firestore, Backend Server và LocalStorage
  const syncKhktRegistrationsFromCloud = useCallback(
    async (showIndicator: boolean = false) => {
      if (showIndicator) {
        setIsSyncingKhkt(true);
      }
      const deletedSet = readDeletedKhktIds();
      let serverList: StudentExperimentRegistration[] = [];
      let firestoreList: StudentExperimentRegistration[] = [];
      let serverReachable = false;
      let firestoreReachable = false;

      const authHeaders = await buildAuthHeaders();
      try {
        const res = await fetch(buildSafeApiUrl("/api/khkt/registrations"), {
          cache: "no-store", headers: authHeaders,
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.registrations)) {
            serverList = data.registrations;
            serverReachable = true;
          }
        }
      } catch {
        // The SQL and local sources remain available.
      }

      // B. Tải từ máy chủ Cloud SQL (/api/db/registrations)
      try {
        const cleanLookupCccd = String(myKhktCccd || "").replace(/\D+/g, "").trim();
        const cleanLookupEmail = String(user?.email || "").trim().toLowerCase();
        const cleanLookupUid =
          user?.uid && user.role !== "guest" ? String(user.uid).trim() : "";

        if (hasAdminAccess || cleanLookupCccd || cleanLookupEmail || cleanLookupUid) {
          const rows = await sqlApiClient.listRegistrations(
            hasAdminAccess
              ? undefined
              : {
                  cccdNumber: cleanLookupCccd || undefined,
                  email: cleanLookupEmail || undefined,
                  uid: cleanLookupUid || undefined,
                }
          );
          const docs: StudentExperimentRegistration[] = [];
          rows.forEach((d: any) => {
            if (
              d &&
              (d.studentName || d.fullName || d.name || d.cccdNumber || d.email)
            ) {
              docs.push({
                ...d,
                id: d.id,
              });
            }
          });
          firestoreList = docs;
          firestoreReachable = true;
        }
      } catch {
        // Âm thầm bỏ qua nếu tạm gián đoạn mạng
      }

      // C. Hợp nhất dữ liệu thông minh
      setKhktRegistrations((prev) => {
        if (hasAdminAccess && (firestoreReachable || serverReachable)) {
          const authoritative = mergeKhktRegistrationsList(
            [firestoreReachable ? firestoreList : serverList],
            new Set<string>()
          );
          safeSetLocalStorage("readplus_khkt_registrations", JSON.stringify(authoritative));
          safeSetLocalStorage("readplus_khkt_registrations_v1", JSON.stringify(authoritative));
          return authoritative;
        }
        const rawLocal =
          safeGetLocalStorage("readplus_khkt_registrations") ||
          safeGetLocalStorage("readplus_khkt_registrations_v1");
        const localStored = safeParseJson<StudentExperimentRegistration[]>(
          rawLocal,
          [],
          Array.isArray
        );

        const nowMs = Date.now();
        const remoteIds = new Set<string>();
        const remoteCccds = new Set<string>();
        for (const r of [...firestoreList, ...serverList]) {
          if (r?.id) remoteIds.add(r.id);
          if (r?.cccdNumber) remoteCccds.add(String(r.cccdNumber).replace(/\D+/g, "").trim());
        }

        const filterStaleDeletedLocal = (list: StudentExperimentRegistration[]) => {
          if (!serverReachable && !firestoreReachable) return list;
          return list.filter((item) => {
            if (!item) return false;
            const cccd = String(item.cccdNumber || "").replace(/\D+/g, "").trim();
            if (remoteIds.has(item.id) || (cccd && remoteCccds.has(cccd))) {
              return true;
            }
            const ageMs = nowMs - (Number(item.updatedAtMs) || 0);
            return ageMs >= 0 && ageMs < 12000;
          });
        };

        const filteredPrev = filterStaleDeletedLocal(prev);
        const filteredLocal = filterStaleDeletedLocal(localStored);

        const merged = mergeKhktRegistrationsList(
          [firestoreList, serverList, filteredPrev, filteredLocal],
          deletedSet
        );

        safeSetLocalStorage("readplus_khkt_registrations", JSON.stringify(merged));
        safeSetLocalStorage("readplus_khkt_registrations_v1", JSON.stringify(merged));

        // QUY TẮC 1: Tuyệt đối KHÔNG tự động gọi setDoc ghi ngược lên Firestore trong hàm đọc đồng bộ nền!
        // Mọi thao tác đăng ký/duyệt hồ sơ KHKT đều ghi trực tiếp từ handler của người dùng/Admin.

        if (serverReachable) {
          const serverByCccd = new Map(
            serverList.map((r) => [String(r.cccdNumber || "").replace(/\D+/g, "").trim(), r])
          );
          for (const item of merged) {
            const cleanItemCccd = String(item.cccdNumber || "").replace(/\D+/g, "").trim();
            const srvItem = serverByCccd.get(cleanItemCccd);
            if (
              !srvItem ||
              srvItem.status !== item.status ||
              (Number(item.updatedAtMs) || 0) > (Number(srvItem.updatedAtMs) || 0)
            ) {
              fetch(buildSafeApiUrl("/api/khkt/register"), {
                method: "POST",
                headers: { "Content-Type": "text/plain;charset=utf-8", ...authHeaders },
                body: JSON.stringify({
                  ...item,
                  isBackgroundSync: true,
                }),
              }).catch(() => {});
            }
          }
        }

        return merged;
      });

      setLastKhktSyncedAt(new Date().toTimeString().slice(0, 8));
      if (showIndicator) {
        setIsSyncingKhkt(false);
      }
    },
    [buildSafeApiUrl, hasAdminAccess, myKhktCccd, user?.email, user?.uid, user?.role, getAdminAuthHeaders]
  );

  // Lắng nghe thời gian thực trên Firestore (onSnapshot) + Polling 5 giây tự động
  useEffect(() => {
    let mounted = true;

    const loadInitialKhktDataSilently = async () => {
      // 1. Đồng bộ Kho sách mặc định từ máy chủ
      try {
        const resCatalog = await fetch(buildSafeApiUrl("/api/khkt/default-catalog"));
        if (resCatalog.ok) {
          const text = await resCatalog.text();
          const data = safeParseJson<{ books?: Book[] } | null>(text, null);
          if (mounted && data && Array.isArray(data.books)) {
            const synced = filterOutDeletedBooks(data.books as Book[]).map((b: Book) =>
              ensureBookHasReadableContent(b)
            );
            setBooks((prev) => {
              const filteredPrev = filterOutDeletedBooks(prev);
              const prevById = new Map(filteredPrev.map((p) => [p.id, p]));
              const enrichedSynced = synced.map((sb: Book) => {
                const existing = prevById.get(sb.id);
                if (existing) {
                  return ensureBookHasReadableContent({
                    ...sb,
                    chapters:
                      Array.isArray(sb.chapters) && sb.chapters.length > 1
                        ? sb.chapters
                        : existing.chapters || sb.chapters,
                    pages:
                      Array.isArray(sb.pages) && sb.pages.length > 1
                        ? sb.pages
                        : existing.pages || sb.pages,
                    content: sb.content || existing.content,
                    fullText: sb.fullText || existing.fullText,
                    pdfDataUrl: sb.pdfDataUrl || existing.pdfDataUrl,
                  });
                }
                return sb;
              });
              const merged = filterOutDeletedBooks(
                deduplicateBooks([...enrichedSynced, ...filteredPrev])
              );
              return merged;
            });
          }
        }
      } catch {}

      // 2. Đồng bộ danh sách Hồ sơ Học sinh Thực nghiệm KHKT
      await syncKhktRegistrationsFromCloud(false);

      // 3. Đồng bộ dữ liệu Cộng đồng
      try {
        const resComm = await fetch(buildSafeApiUrl("/api/khkt/community"));
        if (resComm.ok) {
          const text = await resComm.text();
          const data = safeParseJson<{
            posts?: CommunityPost[];
            nominations?: BookNomination[];
          } | null>(text, null);
          if (mounted && data) {
            if (Array.isArray(data.posts)) {
              setCommunityPosts(data.posts);
              safeSetLocalStorage(
                "readplus_khkt_community_posts",
                JSON.stringify(data.posts)
              );
            }
            if (Array.isArray(data.nominations)) {
              setCommunityNominations(data.nominations);
              safeSetLocalStorage(
                "readplus_khkt_community_nominations",
                JSON.stringify(data.nominations)
              );
            }
          }
        }
      } catch {}

      // 4. Đồng bộ trạng thái Khóa tủ sách mặc định
      try {
        const resLock = await fetch(buildSafeApiUrl("/api/khkt/catalog-lock"));
        if (resLock.ok) {
          const text = await resLock.text();
          const data = safeParseJson<{ isCatalogLocked?: boolean } | null>(text, null);
          if (mounted && data && typeof data.isCatalogLocked === "boolean") {
            setIsCatalogLocked(data.isCatalogLocked);
            safeSetLocalStorage(
              "readplus_khkt_catalog_lock",
              JSON.stringify(data.isCatalogLocked)
            );
          }
        }
      } catch {}
    };

    loadInitialKhktDataSilently();

    // Chỉ tải hồ sơ KHKT 1 lần lúc khởi động qua syncKhktRegistrationsFromCloud (không mở onSnapshot toàn bảng trên máy học sinh để tiết kiệm Quota Firestore)
    return () => {
      mounted = false;
    };
  }, [buildSafeApiUrl, syncKhktRegistrationsFromCloud]);

  // 3. TRÁNH VÒNG LẶP VÔ HẠN: Chỉ gọi refreshAdminStatus khi số lượng hồ sơ hoặc user thay đổi
  useEffect(() => {
    refreshAdminStatus();
  }, [khktRegistrations.length, user?.uid, refreshAdminStatus]);

  // Lắng nghe sự kiện "Nhập lại hồ sơ mới" (reset) hoặc "Khôi phục theo CCCD/Email" từ StudentExperimentPortal
  const [isManualResetMode, setIsManualResetMode] = useState<boolean>(false);

  useEffect(() => {
    const handleResetEvent = () => {
      setIsManualResetMode(true);
      setMyKhktRegistrationId(null);
      setMyKhktCccd(null);
      safeRemoveLocalStorage("readplus_my_khkt_reg_id_v1");
      safeRemoveLocalStorage("readplus_my_khkt_cccd_v1");
    };

    const handleRestoreEvent = (ev: Event) => {
      const customEv = ev as CustomEvent<{ id?: string; cccdNumber?: string }>;
      const detail = customEv.detail;
      if (detail && (detail.id || detail.cccdNumber)) {
        setIsManualResetMode(false);
        if (detail.id) {
          setMyKhktRegistrationId(detail.id);
          safeSetLocalStorage("readplus_my_khkt_reg_id_v1", detail.id);
        }
        if (detail.cccdNumber) {
          setMyKhktCccd(detail.cccdNumber);
          safeSetLocalStorage("readplus_my_khkt_cccd_v1", detail.cccdNumber);
        }
      }
    };

    window.addEventListener("readplus:khkt-reset-my-reg", handleResetEvent);
    window.addEventListener("readplus:khkt-restore-my-reg", handleRestoreEvent);
    return () => {
      window.removeEventListener("readplus:khkt-reset-my-reg", handleResetEvent);
      window.removeEventListener("readplus:khkt-restore-my-reg", handleRestoreEvent);
    };
  }, []);

  // Kiểm tra xem myKhktRegistrationId (hoặc CCCD / Email của user đang đăng nhập) có thực sự còn tồn tại trong khktRegistrations hay không
  const myRegistration = React.useMemo(() => {
    if (khktRegistrations.length === 0) {
      return null;
    }

    if (myKhktRegistrationId) {
      const foundById = khktRegistrations.find((r) => r.id === myKhktRegistrationId);
      if (foundById) {
        return foundById;
      }
      const embeddedCccd = String(myKhktRegistrationId).replace(/\D+/g, "").trim();
      if (embeddedCccd.length >= 4) {
        const foundByEmbeddedCccd = khktRegistrations.find(
          (r) => String(r.cccdNumber || "").replace(/\D+/g, "").trim() === embeddedCccd
        );
        if (foundByEmbeddedCccd) {
          return foundByEmbeddedCccd;
        }
      }
    }

    const cleanMyCccd = String(myKhktCccd || "").replace(/\D+/g, "").trim();
    if (cleanMyCccd) {
      const foundByCccd = khktRegistrations.find(
        (r) => String(r.cccdNumber || "").replace(/\D+/g, "").trim() === cleanMyCccd
      );
      if (foundByCccd) {
        return foundByCccd;
      }
    }

    if (isManualResetMode) {
      return null;
    }

    const cleanUserEmail = (user?.email || "").toLowerCase().trim();
    const foundByAccount = khktRegistrations.find(
      (r) =>
        (user?.uid && user.role !== "guest" && r.uid && r.uid === user.uid) ||
        (cleanUserEmail && r.email && r.email.toLowerCase().trim() === cleanUserEmail)
    );
    return foundByAccount || null;
  }, [
    khktRegistrations,
    myKhktRegistrationId,
    myKhktCccd,
    isManualResetMode,
    user?.uid,
    user?.role,
    user?.email,
  ]);

  // Nguyên tắc 3: Khóa chặt định danh tài khoản chuẩn duy nhất (resolveStudentDocId)
  // Chỉ dùng khkt-cccd-<CCCD> khi hồ sơ KHKT đã được duyệt; nếu đang chờ duyệt hoặc thiết bị dùng chung, ưu tiên UID đăng nhập để không bị 403.
  const canonicalAccountId = React.useMemo(() => {
    if (user?.uid && user.role !== "guest") {
      if (myRegistration?.status === "approved") {
        return resolveStudentDocId({
          uid: user.uid,
          email: user.email || myRegistration.email || "",
          cccdNumber: myRegistration.cccdNumber || myKhktCccd || "",
          registrationId: myRegistration.id || myKhktRegistrationId || "",
          studentName: myRegistration.studentName || user.name || "",
          registrations: khktRegistrations,
        });
      }
      return user.uid;
    }
    return resolveStudentDocId({
      uid: "",
      email: myRegistration?.email || "",
      cccdNumber: myRegistration?.cccdNumber || myKhktCccd || "",
      registrationId: myRegistration?.id || myKhktRegistrationId || "",
      studentName: myRegistration?.studentName || "",
      registrations: khktRegistrations,
    });
  }, [
    user?.uid,
    user?.role,
    user?.email,
    user?.name,
    myRegistration?.id,
    myRegistration?.status,
    myRegistration?.email,
    myRegistration?.cccdNumber,
    myRegistration?.studentName,
    myKhktRegistrationId,
    myKhktCccd,
    khktRegistrations,
  ]);

  // Tự động đồng bộ myKhktRegistrationId & myKhktCccd; CHỈ xóa khi hồ sơ bị Admin đưa vào danh sách đã xóa (tránh xóa nhầm khi khktRegistrations đang tải lúc mới mở trang)
  useEffect(() => {
    if (myRegistration) {
      if (myRegistration.id !== myKhktRegistrationId) {
        setMyKhktRegistrationId(myRegistration.id);
        safeSetLocalStorage("readplus_my_khkt_reg_id_v1", myRegistration.id);
      }
      if (myRegistration.cccdNumber && myRegistration.cccdNumber !== myKhktCccd) {
        setMyKhktCccd(myRegistration.cccdNumber);
        safeSetLocalStorage("readplus_my_khkt_cccd_v1", myRegistration.cccdNumber);
      }
    } else if (khktRegistrations.length > 0 && (myKhktRegistrationId || myKhktCccd)) {
      const deletedIds = readDeletedKhktIds();
      const cleanCccd = (myKhktCccd || "").replace(/\s+/g, "").trim();
      const isExplicitlyDeleted =
        (myKhktRegistrationId && deletedIds.has(myKhktRegistrationId)) ||
        (cleanCccd &&
          (deletedIds.has(cleanCccd) || deletedIds.has(`khkt-cccd-${cleanCccd}`)));
      if (isExplicitlyDeleted) {
        if (myKhktRegistrationId !== null) {
          setMyKhktRegistrationId(null);
        }
        if (myKhktCccd !== null) {
          setMyKhktCccd(null);
        }
        safeRemoveLocalStorage("readplus_my_khkt_reg_id_v1");
        safeRemoveLocalStorage("readplus_my_khkt_cccd_v1");
      }
    }
  }, [myRegistration, myKhktRegistrationId, myKhktCccd, khktRegistrations]);

  const pendingRegistrationsCount = React.useMemo(
    () => khktRegistrations.filter((r) => r.status === "pending").length,
    [khktRegistrations]
  );

  const handleSubmitKhktRegistration = useCallback(
    async (data: Omit<StudentExperimentRegistration, "id" | "status" | "submittedAt">) => {
      setIsManualResetMode(false);
      const apiUrl = buildSafeApiUrl("/api/khkt/register");
      const nowFormatted = formatVietnamDateTimeLabel();
      const nowMs = Date.now();
      const cleanCccd = String(data.cccdNumber || "").replace(/\s+/g, "").trim();
      const deterministicId = `khkt-cccd-${cleanCccd}`;

      unmarkKhktIdDeleted(deterministicId, cleanCccd);

      const payload: StudentExperimentRegistration = {
        id: deterministicId,
        studentName: String(data.studentName || "").trim(),
        className: String(data.className || "").trim().toUpperCase(),
        cccdNumber: cleanCccd,
        schoolCode: String(data.schoolCode || "").trim().toUpperCase(),
        email: data.email || user?.email || undefined,
        uid: data.uid || (user?.role !== "guest" ? user?.uid : undefined) || undefined,
        readingGoalMinutes: Number(data.readingGoalMinutes) || 25,
        commitmentAccepted: Boolean(data.commitmentAccepted ?? true),
        status: "pending",
        submittedAt: nowFormatted,
        updatedAtMs: nowMs,
      };

      let resolvedRegistration: StudentExperimentRegistration = payload;

      // 1. Đẩy trực tiếp lên Cloud SQL (/api/db/registrations)
      try {
        const sanitized = sanitizeKhktRecordForFirestore(payload);
        await sqlApiClient.saveRegistration(sanitized);
      } catch {}

      // 2. Đẩy đồng thời lên Backend Express API
      try {
        const response = await fetch(apiUrl, {
          method: "POST",
          headers: {
            "Content-Type": "text/plain;charset=utf-8",
          },
          body: JSON.stringify(payload),
        });

        if (response.ok) {
          const text = await response.text();
          const result = safeParseJson<{ registration?: StudentExperimentRegistration } | null>(
            text,
            null
          );
          if (result?.registration && result.registration.id) {
            resolvedRegistration = {
              ...payload,
              ...result.registration,
              updatedAtMs: Number(result.registration.updatedAtMs) || nowMs,
            };
            try {
              const sanitized = sanitizeKhktRecordForFirestore(resolvedRegistration);
              sqlApiClient.saveRegistration(sanitized).catch(() => {});
            } catch {}
          }
        }
      } catch {}

      // 3. Lưu vào State và LocalStorage
      setKhktRegistrations((prev) => {
        const existingMatch = prev.find(
          (item) =>
            item.id === resolvedRegistration.id ||
            item.cccdNumber === resolvedRegistration.cccdNumber
        );
        const recordToSave: StudentExperimentRegistration = existingMatch
          ? {
              ...existingMatch,
              ...resolvedRegistration,
              id: existingMatch.id.startsWith("khkt-cccd-")
                ? existingMatch.id
                : resolvedRegistration.id,
              status: "pending",
              updatedAtMs: nowMs,
            }
          : resolvedRegistration;

        const next = mergeKhktRegistrationsList(
          [[recordToSave], prev],
          readDeletedKhktIds()
        );

        setMyKhktRegistrationId(recordToSave.id);
        setMyKhktCccd(recordToSave.cccdNumber);

        safeSetLocalStorage("readplus_khkt_registrations", JSON.stringify(next));
        safeSetLocalStorage("readplus_khkt_registrations_v1", JSON.stringify(next));
        safeSetLocalStorage("readplus_my_khkt_reg_id_v1", recordToSave.id);
        safeSetLocalStorage("readplus_my_khkt_cccd_v1", recordToSave.cccdNumber);
        return next;
      });
    },
    [buildSafeApiUrl, user?.email, user?.uid, user?.role]
  );

  const handleReviewKhktRegistration = useCallback(
    async (id: string, status: RegistrationStatus, reviewNote?: string) => {
      if (!hasAdminAccess) {
        return;
      }
      const nowFormatted = formatVietnamDateTimeLabel();
      const nowMs = Date.now();
      const adminEmail = user?.email || ADMIN_EMAIL;
      const finalNote =
        reviewNote ||
        (status === "approved"
          ? `Chủ nhân hệ thống (${ADMIN_EMAIL}) đã phê duyệt danh tính CCCD & Lớp. Đã cấp quyền đăng nhập và tương tác Cộng đồng.`
          : "Hồ sơ định danh CCCD hoặc Lớp chưa khớp với danh sách thực nghiệm.");

      let targetRegistration: StudentExperimentRegistration | null = null;

      setKhktRegistrations((prev) => {
        const next = prev.map((item) => {
          if (item.id === id) {
            const updated: StudentExperimentRegistration = {
              ...item,
              status,
              reviewedAt: nowFormatted,
              reviewedBy: adminEmail,
              reviewNote: finalNote,
              updatedAtMs: nowMs,
            };
            targetRegistration = updated;
            return updated;
          }
          return item;
        });
        safeSetLocalStorage("readplus_khkt_registrations", JSON.stringify(next));
        safeSetLocalStorage("readplus_khkt_registrations_v1", JSON.stringify(next));
        return next;
      });

      const currentTarget =
        targetRegistration || khktRegistrations.find((item) => item.id === id) || null;
      const updatedRecord: StudentExperimentRegistration | null = currentTarget
        ? {
            ...currentTarget,
            status,
            reviewedAt: nowFormatted,
            reviewedBy: adminEmail,
            reviewNote: finalNote,
            updatedAtMs: nowMs,
          }
        : null;

      if (updatedRecord) {
        try {
          const sanitized = sanitizeKhktRecordForFirestore(updatedRecord);
          await sqlApiClient.saveRegistration(sanitized);
        } catch {}
      }

      const apiUrl = buildSafeApiUrl("/api/khkt/review");
      const adminHeaders = await getAdminAuthHeaders();
      try {
        const resp = await fetch(apiUrl, {
          method: "POST",
          headers: {
            "Content-Type": "text/plain;charset=utf-8",
            ...adminHeaders,
          },
          body: JSON.stringify({
            id,
            cccdNumber: updatedRecord?.cccdNumber,
            status,
            reviewNote: finalNote,
            reviewedBy: adminEmail,
            adminEmail,
            registration: updatedRecord,
          }),
        });
        if (resp.ok) {
          const result = await resp.json().catch(() => null);
          if (result?.registration) {
            const serverUpdated: StudentExperimentRegistration = {
              ...result.registration,
              updatedAtMs: Number(result.registration.updatedAtMs) || nowMs,
            };
            setKhktRegistrations((prev) => {
              const next = prev.map((item) =>
                item.id === id ||
                item.id === serverUpdated.id ||
                item.cccdNumber === serverUpdated.cccdNumber
                  ? serverUpdated
                  : item
              );
              safeSetLocalStorage("readplus_khkt_registrations", JSON.stringify(next));
              safeSetLocalStorage("readplus_khkt_registrations_v1", JSON.stringify(next));
              return next;
            });
          }
        }
      } catch {}
    },
    [hasAdminAccess, getAdminAuthHeaders, buildSafeApiUrl, user?.email, khktRegistrations]
  );

  const handleDeleteKhktRegistration = useCallback(
    async (id: string) => {
      if (!hasAdminAccess) {
        return;
      }
      const target = khktRegistrations.find((item) => item.id === id);
      const cleanCccd = target?.cccdNumber
        ? String(target.cccdNumber).replace(/\s+/g, "").trim()
        : "";
      markKhktIdDeleted(id, cleanCccd);

      try {
        const savedMyId = safeGetLocalStorage("readplus_my_khkt_reg_id_v1");
        const savedMyCccd = safeGetLocalStorage("readplus_my_khkt_cccd_v1");
        if (
          myKhktRegistrationId === id ||
          savedMyId === id ||
          (cleanCccd &&
            (myKhktCccd === cleanCccd ||
              savedMyCccd === cleanCccd ||
              savedMyId === `khkt-cccd-${cleanCccd}`))
        ) {
          safeRemoveLocalStorage("readplus_my_khkt_reg_id_v1");
          safeRemoveLocalStorage("readplus_my_khkt_cccd_v1");
          setMyKhktRegistrationId(null);
          setMyKhktCccd(null);
          setIsManualResetMode(true);
        }
      } catch {}

      setKhktRegistrations((prev) => {
        const next = prev.filter(
          (item) => item.id !== id && (!cleanCccd || item.cccdNumber !== cleanCccd)
        );
        safeSetLocalStorage("readplus_khkt_registrations", JSON.stringify(next));
        safeSetLocalStorage("readplus_khkt_registrations_v1", JSON.stringify(next));
        return next;
      });

      try {
        if (/^[a-zA-Z0-9_-]+$/.test(id)) {
          await sqlApiClient.deleteRegistration(id);
        }
        if (cleanCccd) {
          const deterministicId = `khkt-cccd-${cleanCccd}`;
          if (deterministicId !== id) {
            await sqlApiClient.deleteRegistration(deterministicId).catch(() => {});
          }
        }
      } catch {}

      const adminHeaders = await getAdminAuthHeaders();
      try {
        await fetch(buildSafeApiUrl("/api/khkt/delete"), {
          method: "POST",
          headers: {
            "Content-Type": "text/plain;charset=utf-8",
            ...adminHeaders,
          },
          body: JSON.stringify({
            id,
            cccdNumber: cleanCccd,
            adminEmail: user?.email || ADMIN_EMAIL,
          }),
        });
      } catch {}
      try {
        await fetch(buildSafeApiUrl(`/api/khkt/registrations/${encodeURIComponent(id)}`), {
          method: "DELETE",
          headers: {
            ...adminHeaders,
          },
        });
      } catch {}
    },
    [
      hasAdminAccess,
      getAdminAuthHeaders,
      buildSafeApiUrl,
      khktRegistrations,
      myKhktRegistrationId,
      myKhktCccd,
      user?.email,
    ]
  );

  // Community Handlers
  const handleCreateCommunityPost = useCallback(
    async (postData: Omit<CommunityPost, "id" | "likes" | "likedBy" | "comments" | "createdAt">) => {
      try {
        const resp = await fetch(buildSafeApiUrl("/api/khkt/community/posts"), {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify(postData),
        });
        if (resp.ok) {
          const result = await resp.json().catch(() => null);
          if (result?.post) {
            setCommunityPosts((prev) => {
              const next = [result.post, ...prev];
              safeSetLocalStorage("readplus_khkt_community_posts", JSON.stringify(next));
              return next;
            });
            return;
          }
        }
      } catch {}

      const fallbackPost: CommunityPost = {
        ...postData,
        id: `post-${Date.now()}`,
        likes: 0,
        likedBy: [],
        comments: [],
        createdAt: formatVietnamDateTimeLabel(),
      };
      setCommunityPosts((prev) => {
        const next = [fallbackPost, ...prev];
        safeSetLocalStorage("readplus_khkt_community_posts", JSON.stringify(next));
        return next;
      });
    },
    [buildSafeApiUrl]
  );

  const handleDeleteCommunityPost = useCallback(
    async (postId: string) => {
      if (!hasAdminAccess) {
        return;
      }
      try {
        const adminHeaders = await getAdminAuthHeaders();
        await fetch(buildSafeApiUrl(`/api/khkt/community/posts/${encodeURIComponent(postId)}`), {
          method: "DELETE",
          headers: {
            ...adminHeaders,
          },
        });
      } catch {}
      setCommunityPosts((prev) => {
        const next = prev.filter((p) => p.id !== postId);
        safeSetLocalStorage("readplus_khkt_community_posts", JSON.stringify(next));
        return next;
      });
    },
    [hasAdminAccess, getAdminAuthHeaders, buildSafeApiUrl]
  );

  const handleToggleCommunityLike = useCallback(
    async (postId: string, userUid: string) => {
      try {
        const resp = await fetch(
          buildSafeApiUrl(`/api/khkt/community/posts/${encodeURIComponent(postId)}/like`),
          {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({ voterId: userUid, userUid }),
          }
        );
        if (resp.ok) {
          const result = await resp.json().catch(() => null);
          if (result?.post) {
            setCommunityPosts((prev) => {
              const next = prev.map((p) => (p.id === postId ? result.post : p));
              safeSetLocalStorage("readplus_khkt_community_posts", JSON.stringify(next));
              return next;
            });
            return;
          } else if (Array.isArray(result?.posts)) {
            setCommunityPosts(result.posts);
            safeSetLocalStorage("readplus_khkt_community_posts", JSON.stringify(result.posts));
            return;
          }
        }
      } catch {}

      setCommunityPosts((prev) => {
        const next = prev.map((p) => {
          if (p.id !== postId) return p;
          const likedBy = Array.isArray(p.likedBy) ? p.likedBy : [];
          const hasLiked = likedBy.includes(userUid);
          const nextLikedBy = hasLiked
            ? likedBy.filter((id) => id !== userUid)
            : [...likedBy, userUid];
          return {
            ...p,
            likedBy: nextLikedBy,
            likes: nextLikedBy.length,
          };
        });
        safeSetLocalStorage("readplus_khkt_community_posts", JSON.stringify(next));
        return next;
      });
    },
    [buildSafeApiUrl]
  );

  const handleAddCommunityComment = useCallback(
    async (postId: string, commentData: Omit<CommunityComment, "id" | "postId" | "createdAt">) => {
      try {
        const resp = await fetch(
          buildSafeApiUrl(`/api/khkt/community/posts/${encodeURIComponent(postId)}/comments`),
          {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify(commentData),
          }
        );
        if (resp.ok) {
          const result = await resp.json().catch(() => null);
          if (result?.post) {
            setCommunityPosts((prev) => {
              const next = prev.map((p) => (p.id === postId ? result.post : p));
              safeSetLocalStorage("readplus_khkt_community_posts", JSON.stringify(next));
              return next;
            });
            return;
          } else if (Array.isArray(result?.posts)) {
            setCommunityPosts(result.posts);
            safeSetLocalStorage("readplus_khkt_community_posts", JSON.stringify(result.posts));
            return;
          }
        }
      } catch {}

      const fallbackComment: CommunityComment = {
        ...commentData,
        id: `cmt-${Date.now()}`,
        postId,
        createdAt: formatVietnamDateTimeLabel(),
      };
      setCommunityPosts((prev) => {
        const next = prev.map((p) =>
          p.id === postId
            ? { ...p, comments: [...(p.comments || []), fallbackComment] }
            : p
        );
        safeSetLocalStorage("readplus_khkt_community_posts", JSON.stringify(next));
        return next;
      });
    },
    [buildSafeApiUrl]
  );

  const handleDeleteCommunityComment = useCallback(
    async (postId: string, commentId: string) => {
      if (!hasAdminAccess) {
        return;
      }
      try {
        const adminHeaders = await getAdminAuthHeaders();
        await fetch(
          buildSafeApiUrl(
            `/api/khkt/community/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(
              commentId
            )}`
          ),
          {
            method: "DELETE",
            headers: {
              ...adminHeaders,
            },
          }
        );
      } catch {}
      setCommunityPosts((prev) => {
        const next = prev.map((p) =>
          p.id === postId
            ? { ...p, comments: (p.comments || []).filter((c) => c.id !== commentId) }
            : p
        );
        safeSetLocalStorage("readplus_khkt_community_posts", JSON.stringify(next));
        return next;
      });
    },
    [hasAdminAccess, getAdminAuthHeaders, buildSafeApiUrl]
  );

  const handleAddOrVoteNomination = useCallback(
    async (nomination: Partial<BookNomination> & { bookId: string; voterId: string }) => {
      try {
        const resp = await fetch(buildSafeApiUrl("/api/khkt/community/nominations"), {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({
            ...nomination,
            voterKey: nomination.voterId,
          }),
        });
        if (resp.ok) {
          const result = await resp.json().catch(() => null);
          if (Array.isArray(result?.nominations)) {
            setCommunityNominations(result.nominations);
            safeSetLocalStorage(
              "readplus_khkt_community_nominations",
              JSON.stringify(result.nominations)
            );
            return;
          }
        }
      } catch {}
    },
    [buildSafeApiUrl]
  );

  const handleClearAllCommunity = useCallback(async () => {
    if (!hasAdminAccess) {
      return;
    }
    try {
      const adminHeaders = await getAdminAuthHeaders();
      await fetch(buildSafeApiUrl("/api/khkt/community/clear"), {
        method: "POST",
        headers: {
          ...adminHeaders,
        },
      });
    } catch {}
    setCommunityPosts([]);
    setCommunityNominations([]);
    safeSetLocalStorage("readplus_khkt_community_posts", JSON.stringify([]));
    safeSetLocalStorage("readplus_khkt_community_nominations", JSON.stringify([]));
  }, [hasAdminAccess, getAdminAuthHeaders, buildSafeApiUrl]);

  const handleToggleCatalogLock = useCallback(
    async (locked: boolean) => {
      if (!hasAdminAccess) {
        return;
      }
      setIsCatalogLocked(locked);
      safeSetLocalStorage("readplus_khkt_catalog_lock", JSON.stringify(locked));
      try {
        const adminHeaders = await getAdminAuthHeaders();
        const resp = await fetch(buildSafeApiUrl("/api/khkt/catalog-lock"), {
          method: "POST",
          headers: {
            "Content-Type": "text/plain;charset=utf-8",
            ...adminHeaders,
          },
          body: JSON.stringify({ isCatalogLocked: locked }),
        });
        if (resp.ok) {
          const data = await resp.json().catch(() => null);
          if (data && typeof data.isCatalogLocked === "boolean") {
            setIsCatalogLocked(data.isCatalogLocked);
            safeSetLocalStorage(
              "readplus_khkt_catalog_lock",
              JSON.stringify(data.isCatalogLocked)
            );
          }
        }
      } catch {}
    },
    [hasAdminAccess, getAdminAuthHeaders, buildSafeApiUrl]
  );

  const handleOpenKhktPortal = useCallback(
    (subTab: "student" | "admin" = "student") => {
      if (subTab === "admin" && !hasAdminAccess) {
        setKhktPortalSubTab("student");
        setActiveBook(null);
        setCurrentTab("admin");
        return;
      }
      setKhktPortalSubTab(subTab);
      setActiveBook(null);
      setCurrentTab(subTab === "admin" ? "admin" : "khkt");
    },
    [hasAdminAccess]
  );

  const [appearanceConfig, setAppearanceConfig] = useState<AppearanceConfig>(() => {
    let baseConfig: AppearanceConfig = { ...DEFAULT_APPEARANCE_CONFIG };
    try {
      const savedConfig = safeGetLocalStorage("readplus_appearance_config_v2");
      const parsedConfig = safeParseJson<Partial<AppearanceConfig> | null>(
        savedConfig,
        null,
        (v) => typeof v === "object" && !Array.isArray(v)
      );
      if (parsedConfig) {
        baseConfig = { ...baseConfig, ...parsedConfig };
      }
      const savedAccent = safeGetLocalStorage("readplus_accent_color_v1");
      const parsedAccent = safeParseJson<{ accentColor?: any; customHex?: string } | null>(
        savedAccent,
        null,
        (v) => typeof v === "object" && !Array.isArray(v)
      );
      if (parsedAccent) {
        if (parsedAccent.accentColor) {
          baseConfig.accentColor = parsedAccent.accentColor;
        }
        if (parsedAccent.customHex) {
          baseConfig.customAccentHex = parsedAccent.customHex;
        }
      }
    } catch {}
    return baseConfig;
  });

  useEffect(() => {
    safeSetLocalStorage(
      "readplus_appearance_config_v2",
      JSON.stringify(appearanceConfig)
    );

    applyAccentColorToDOM(
      appearanceConfig.accentColor || "emerald",
      appearanceConfig.customAccentHex || "#1B4332"
    );

    const isDark =
      appearanceConfig.theme === "dark" ||
      appearanceConfig.theme === "oled" ||
      appearanceConfig.theme === "nordic";
    if (isDark) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }, [appearanceConfig]);

  const handleOpenDefaultBook = (bookItem: BookItem) => {
    const existing = books.find((b) => b.id === bookItem.id || b.title === bookItem.title);
    if (existing) {
      handleOpenBookReader({
        ...existing,
        ...(bookItem.fileUrl ? { fileUrl: bookItem.fileUrl } : {}),
        coverUrl: bookItem.coverUrl || existing.coverUrl,
        isLibraryBook: bookItem.isLibraryBook ?? existing.isLibraryBook,
        isExternalLink:
          bookItem.isExternalLink ??
          bookItem.isExternalWebBook ??
          existing.isExternalLink ??
          existing.isExternalWebBook,
        externalUrl:
          bookItem.externalUrl ||
          bookItem.externalWebUrl ||
          existing.externalUrl ||
          existing.externalWebUrl,
        isExternalWebBook:
          bookItem.isExternalWebBook ??
          bookItem.isExternalLink ??
          existing.isExternalWebBook ??
          existing.isExternalLink,
        externalWebUrl:
          bookItem.externalWebUrl ||
          bookItem.externalUrl ||
          existing.externalWebUrl ||
          existing.externalUrl,
        status: bookItem.status ?? existing.status,
        borrowerName:
          bookItem.borrowerName !== undefined ? bookItem.borrowerName : existing.borrowerName,
        borrowedAt:
          bookItem.borrowedAt !== undefined ? bookItem.borrowedAt : existing.borrowedAt,
        dueDate: bookItem.dueDate !== undefined ? bookItem.dueDate : existing.dueDate,
      });
      return;
    }

    let pages: any[] = [];
    if (bookItem.id.includes("so-do")) {
      pages = SO_DO_FULL_CHAPTERS.map((ch) => ({
        pageNumber: ch.pageNumber,
        chapterTitle: ch.chapterTitle,
        content: ch.content,
      }));
    } else if (bookItem.id.includes("tat-den")) {
      pages = TAT_DEN_FULL_CHAPTERS.map((ch) => ({
        pageNumber: ch.pageNumber,
        chapterTitle: ch.chapterTitle,
        content: ch.content,
      }));
    }

    const isLibBook = Boolean(bookItem.isLibraryBook);
    const resolvedExtUrl = bookItem.externalUrl || bookItem.externalWebUrl;
    const isExtBook = Boolean(
      bookItem.isExternalLink || bookItem.isExternalWebBook || resolvedExtUrl
    );
    const newBook: Book = ensureBookHasReadableContent({
      id: bookItem.id,
      title: bookItem.title,
      author: bookItem.author,
      category: bookItem.category,
      coverUrl:
        bookItem.coverUrl ||
        "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800",
      description: bookItem.description,
      isLibraryBook: isLibBook,
      status: bookItem.status || "AVAILABLE",
      borrowerName: bookItem.borrowerName ?? null,
      borrowedAt: bookItem.borrowedAt ?? null,
      dueDate: bookItem.dueDate ?? null,
      totalPages: pages.length > 0 ? pages.length : 1,
      currentPage: 1,
      progressPercentage: 0,
      fileType: isExtBook ? "online" : "builtin",
      readerMode: "text",
      fileUrl: isLibBook ? undefined : bookItem.fileUrl,
      isExternalLink: isExtBook,
      externalUrl: resolvedExtUrl,
      isExternalWebBook: isExtBook,
      externalWebUrl: resolvedExtUrl,
      readUrl: resolvedExtUrl,
      sourceType: isExtBook ? "online" : "builtin",
      lastReadAt: isLibBook ? "Mượn tại thư viện trường" : "Vừa xong",
      isUnabridged: !isLibBook,
      isVerifiedAuthentic: true,
      copyrightStatus: isLibBook ? "copyrighted" : "free_public_domain",
      pages: pages,
    });

    handleAddBookToLibrary(newBook);
    handleOpenBookReader(newBook);
  };

  const handleOpenOnlineLibrary = (query?: string) => {
    setOnlineLibraryQuery(query || "");
    setIsOnlineLibraryOpen(true);
  };

  // Check health and API key presence
  useEffect(() => {
    fetch("/api/health")
      .then((res) => res.json())
      .then((data) => {
        setIsAiConfigured(Boolean(data.aiConfigured));
      })
      .catch((err) => {
        console.warn("Could not reach /api/health", err);
      });
  }, []);

  // Load user uploaded books from IndexedDB, Server Disk, and Cloud Firestore on mount or when user changes
  useEffect(() => {
    fetchAllUserUploadedBooks(user?.id)
      .then((userBooks) => {
        const cleanUserBooks = filterOutDeletedBooks(userBooks || []).map((b) =>
          ensureBookHasReadableContent(b)
        );

        setBooks((prev) => {
          const baseCatalog = filterOutDeletedBooks(prev).map((b) =>
            ensureBookHasReadableContent(b)
          );

          if (!cleanUserBooks || cleanUserBooks.length === 0) {
            return deduplicateBooks(baseCatalog);
          }
          const userBookMap = new Map(cleanUserBooks.map((b) => [b.id, b]));
          const updatedExisting = baseCatalog.map((p) => {
            const ub = userBookMap.get(p.id);
            if (ub) {
              const hasMoreContent =
                Boolean(ub.isExternalLink || ub.isExternalWebBook) ||
                (ub.pages?.length || 0) >= (p.pages?.length || 0) ||
                (ub.chapters?.length || 0) >= (p.chapters?.length || 0) ||
                (ub.conversionVersion || 1) >= (p.conversionVersion || 1);
              if (hasMoreContent) {
                return ensureBookHasReadableContent({
                  ...p,
                  ...ub,
                  pages:
                    Array.isArray(ub.pages) && ub.pages.length >= (p.pages?.length || 0)
                      ? ub.pages
                      : p.pages,
                  chapters:
                    Array.isArray(ub.chapters) &&
                    ub.chapters.length >= (p.chapters?.length || 0)
                      ? ub.chapters
                      : p.chapters,
                });
              }
            }
            return p;
          });
          const newToAdd = cleanUserBooks.filter(
            (ub) =>
              !updatedExisting.some((p) => p.id === ub.id) &&
              !isBookInDeletedBlacklist(ub)
          );
          return filterOutDeletedBooks(deduplicateBooks([...newToAdd, ...updatedExisting]));
        });
      })
      .catch((err) => {
        console.warn("Lỗi đồng bộ sách người dùng:", err);
      });
  }, [user?.id]);

  // Tải thư viện sách công khai từ máy chủ Cloud SQL (/api/db/published-books) 1 lần khi mở ứng dụng
  useEffect(() => {
    let cancelled = false;
    sqlApiClient
      .listPublishedBooks()
      .then((rows) => {
        if (cancelled) return;
        const cloudPublished: Book[] = [];
        rows.forEach((raw) => {
          if (raw && raw.id && raw.title) {
            let parsedPages = Array.isArray(raw.pages) ? raw.pages : [];
            if (parsedPages.length === 0 && typeof raw.pagesJson === "string") {
              try {
                const p = JSON.parse(raw.pagesJson);
                if (Array.isArray(p)) parsedPages = p;
              } catch {
                // ignore
              }
            }
            const extUrl =
              typeof raw.externalUrl === "string" && raw.externalUrl.trim()
                ? raw.externalUrl.trim()
                : typeof raw.externalWebUrl === "string" && raw.externalWebUrl.trim()
                ? raw.externalWebUrl.trim()
                : "";
            const isExt = Boolean(raw.isExternalLink || raw.isExternalWebBook || extUrl);
            const candidate: Book = ensureBookHasReadableContent({
              ...(raw as unknown as Book),
              id: String(raw.id),
              title: String(raw.title),
              author: String(raw.author || "Nhiều tác giả"),
              category: String(raw.category || "Sách tải lên"),
              coverUrl:
                String(raw.coverUrl || "") ||
                "https://images.unsplash.com/photo-1544947950-fa07a98d237f?auto=format&fit=crop&q=80&w=600",
              description: String(raw.description || ""),
              isExternalLink: isExt,
              externalUrl: extUrl || undefined,
              isExternalWebBook: isExt,
              externalWebUrl: extUrl || undefined,
              readUrl: extUrl || raw.readUrl || undefined,
              pages: parsedPages,
            });
            if (!isBookInDeletedBlacklist(candidate)) {
              cloudPublished.push(candidate);
            }
          }
        });

        setHasLoadedCloudBooks(true);
        if (cloudPublished.length === 0) return;

        setBooks((prev) => {
          const baseCatalog = filterOutDeletedBooks(prev).map((b) =>
            ensureBookHasReadableContent(b)
          );
          const cloudMap = new Map(cloudPublished.map((b) => [b.id, b]));
          const updatedExisting = baseCatalog.map((p) => {
            const cb = cloudMap.get(p.id);
            if (cb) {
              return ensureBookHasReadableContent({
                ...p,
                ...cb,
                currentPage: p.currentPage || 1,
                progressPercentage: p.progressPercentage || 0,
                pages:
                  Array.isArray(cb.pages) && cb.pages.length >= (p.pages?.length || 0)
                    ? cb.pages
                    : p.pages,
              });
            }
            return p;
          });
          const newToAdd = cloudPublished.filter(
            (cb) =>
              !updatedExisting.some((p) => p.id === cb.id) &&
              !isBookInDeletedBlacklist(cb)
          );
          return filterOutDeletedBooks(deduplicateBooks([...newToAdd, ...updatedExisting]));
        });
      })
      .catch((err) => {
        console.warn("Lỗi tải thư viện sách chung từ Firestore:", err);
        if (!cancelled) setHasLoadedCloudBooks(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 3. TRÁNH VÒNG LẶP RE-RENDER VÔ HẠN: Chỉ cập nhật state books khi thực sự có thay đổi tiến độ đọc
  useEffect(() => {
    const hasProgressEntries =
      readingProgressMap && Object.keys(readingProgressMap).length > 0;

    setBooks((prev) => {
      let hasChanged = false;
      const next = prev.map((b) => {
        const prog = hasProgressEntries ? readingProgressMap[b.id] : undefined;
        const targetPage = prog ? prog.currentPage : 1;
        const targetPct = prog ? prog.progressPercentage : 0;
        const targetLastRead = prog
          ? prog.lastReadAt || b.lastReadAt
          : b.isLibraryBook
          ? "Mượn tại thư viện trường"
          : "Chưa đọc";

        if (
          b.currentPage !== targetPage ||
          b.progressPercentage !== targetPct ||
          b.lastReadAt !== targetLastRead
        ) {
          hasChanged = true;
          return {
            ...b,
            currentPage: targetPage,
            progressPercentage: targetPct,
            lastReadAt: targetLastRead,
          };
        }
        return b;
      });
      return hasChanged ? next : prev;
    });
  }, [readingProgressMap]);

  // Cờ chống vòng lặp tự ghi (Write Loop) giữa onSnapshot và useEffect đồng bộ hồ sơ
  const isHydratingFromCloudRef = useRef<boolean>(false);
  const lastSyncedUserProfileJsonRef = useRef<string>("");
  const profileSyncInitializedForUidRef = useRef<string | null>(null);
  const statsRef = useRef<ReadingStats>(stats);
  statsRef.current = stats;
  const displayedStatsAccountRef = useRef(canonicalAccountId);

  // Đồng bộ dữ liệu Tủ sách cá nhân, Nhật ký suy ngẫm, Thống kê & Thử thách trực tiếp từ Firestore (Single Source of Truth) theo canonicalAccountId
  useEffect(() => {
    const activeUid = canonicalAccountId;
    setCurrentActiveAccountStorageId(activeUid || "guest");
    setSyncedUid(null);
    if (displayedStatsAccountRef.current !== activeUid) {
      displayedStatsAccountRef.current = activeUid;
      setStats(createEmptyReadingStats());
      if (activeUid && !isPlaceholderOrGuestUid(activeUid)) {
        const savedLocalJournal = safeGetLocalStorage(`${STORAGE_KEY_JOURNAL}_${activeUid}`);
        const preloadedJournal = savedLocalJournal
          ? safeParseJson<JournalEntry[]>(savedLocalJournal, [], Array.isArray)
          : [];
        setJournalEntries(preloadedJournal);
      } else {
        setJournalEntries([]);
      }
      setChallenges(INITIAL_CHALLENGES.map((c) => ({ ...c, current: 0, completed: false })));
    }

    // Reset mốc khởi tạo so sánh payload mỗi khi đổi tài khoản
    profileSyncInitializedForUidRef.current = null;
    lastSyncedUserProfileJsonRef.current = "";

    // Nguyên tắc 3: Nếu chưa xác định tài khoản chuẩn (chưa đăng nhập & chưa liên kết hồ sơ KHKT), không lưu/đọc dữ liệu ảo
    if (!activeUid || isPlaceholderOrGuestUid(activeUid)) {
      setStats(createEmptyReadingStats());
      setSyncedUid(null);
      return;
    }

    let cancelled = false;
    const docSnapshotsById = new Map<string, Record<string, any>>();
    const sessionDocsById = new Map<string, Record<string, any>>();

    const recomputeAndApplyMergedSnapshots = () => {
      if (cancelled || (docSnapshotsById.size === 0 && sessionDocsById.size === 0)) return;

      isHydratingFromCloudRef.current = true;
      window.setTimeout(() => {
        isHydratingFromCloudRef.current = false;
      }, 150);

      const primaryData =
        docSnapshotsById.get(activeUid) ||
        Array.from(docSnapshotsById.values())[0] ||
        {};

      const primaryCloudJournal =
        typeof primaryData.journalEntriesJson === "string"
          ? safeParseJson<JournalEntry[] | null>(
              primaryData.journalEntriesJson,
              null,
              Array.isArray
            ) || []
          : [];
      const additionalCloudJournals = Array.from(docSnapshotsById.values())
        .filter((doc) => doc !== primaryData && typeof doc?.journalEntriesJson === "string")
        .map((doc) =>
          safeParseJson<JournalEntry[] | null>(doc.journalEntriesJson, null, Array.isArray)
        );
      const hasAnyCloudJournalField =
        typeof primaryData.journalEntriesJson === "string" ||
        additionalCloudJournals.some(Boolean);
      const cloudJournal = mergeCloudJournalSnapshots([
        primaryCloudJournal,
        ...additionalCloudJournals,
      ]);
      const localStoredJournal = safeParseJson<JournalEntry[]>(
        safeGetLocalStorage(`${STORAGE_KEY_JOURNAL}_${activeUid}`),
        [],
        Array.isArray
      );
      const deletedJournalIds = readDeletedJournalIds(activeUid);
      if (hasAnyCloudJournalField || localStoredJournal.length > 0) {
        let mergedForPersist = mergeJournalEntries(
          cloudJournal,
          localStoredJournal,
          deletedJournalIds,
          200
        );
        setJournalEntries((prev) => {
          const next = mergeJournalEntries(
            cloudJournal,
            [...prev, ...localStoredJournal],
            deletedJournalIds,
            200
          );
          mergedForPersist = next;
          return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
        });
        const mergedJson = JSON.stringify(mergedForPersist);
        safeSetLocalStorage(`${STORAGE_KEY_JOURNAL}_${activeUid}`, mergedJson);
        if (mergedJson !== JSON.stringify(primaryCloudJournal)) {
          void sqlApiClient
            .upsertUser(activeUid, {
              id: activeUid,
              uid: activeUid,
              journalEntriesJson: mergedJson,
              updatedAt: new Date().toISOString(),
            })
            .catch(() => {});
        }
      }

      const todayStr = getVietnamDateKey();
      const cloudHistory: Record<string, { minutes: number; pages: number }> = {};
      const mergedDailyHistory: Record<string, number> = {};
      let maxTopLevelMinutes = 0;
      let maxTopLevelPages = 0;
      let maxTopLevelStreak = 0;
      let maxStatsMinutes = 0;
      let maxStatsPages = 0;
      let maxStatsCurrentStreak = 0;
      let maxStatsLongestStreak = 0;
      let maxMinutesTodayFromDoc = 0;
      let maxWeekMinutesFromDoc = 0;
      const weekDays = getVietnamWeekDays();
      let maxPagesTodayFromDoc = 0;
      let latestReadDate = "";
      let newestAdminOverride: any = null;
      let newestManualStreakBase: any = null;
      const mergedBridgedOutageDates = new Set<string>();
      let baseCloudStatsRaw: Partial<ReadingStats> = {};

      const extractSafeStudentTotal = (raw: unknown): number => {
        const n = Math.round(Number(raw) || 0);
        if (!Number.isFinite(n) || n <= 0) return 0;
        return n >= 18000 ? n % 18000 : n;
      };

      for (const data of docSnapshotsById.values()) {
        if (!data || typeof data !== "object") continue;

        const docTopMins = Math.max(
          0,
          extractSafeStudentTotal(data.totalMinutes),
          extractSafeStudentTotal(data.totalMinutesRead),
          extractSafeStudentTotal(data.minutesRead),
          extractSafeStudentTotal(data.readingTime)
        );
        if (docTopMins > 0) {
          maxTopLevelMinutes = Math.max(maxTopLevelMinutes, docTopMins);
        }

        const docTopPages = Math.max(
          0,
          extractSafeStudentTotal(data.totalPagesRead),
          extractSafeStudentTotal(data.totalPages),
          extractSafeStudentTotal(data.pagesRead)
        );
        if (docTopPages > 0) {
          maxTopLevelPages = Math.max(maxTopLevelPages, docTopPages);
        }

        const docTopStreak = Math.max(
          0,
          Math.round(Number(data.streak) || 0),
          Math.round(Number(data.currentStreak) || 0),
          Math.round(Number(data.readingStreak) || 0)
        );
        maxTopLevelStreak = Math.max(maxTopLevelStreak, docTopStreak);

        if (typeof data.lastReadDate === "string" && data.lastReadDate.trim()) {
          const cleanLast = getVietnamDateKey(data.lastReadDate, "");
          if (cleanLast && (!latestReadDate || cleanLast > latestReadDate)) {
            latestReadDate = cleanLast;
          }
        }

        if (data.adminOverride && typeof data.adminOverride === "object") {
          if (
            !newestAdminOverride ||
            (Number(data.adminOverride.updatedAt) || 0) >=
              (Number(newestAdminOverride.updatedAt) || 0)
          ) {
            newestAdminOverride = data.adminOverride;
          }
        }

        if (data.manualStreakBase && typeof data.manualStreakBase === "object") {
          const normCand = normalizeManualStreakBase(data.manualStreakBase, todayStr);
          if (
            normCand &&
            (!newestManualStreakBase ||
              normCand.updatedAt >= (Number(newestManualStreakBase.updatedAt) || 0))
          ) {
            newestManualStreakBase = normCand;
          }
        }

        if (Array.isArray(data.bridgedOutageDates)) {
          for (const d of data.bridgedOutageDates) {
            const normD = getVietnamDateKey(String(d || ""), "");
            if (/^\d{4}-\d{2}-\d{2}$/.test(normD) && normD <= todayStr) {
              mergedBridgedOutageDates.add(normD);
            }
          }
        }

        const parsedJsonStats =
          typeof data.readingStatsJson === "string"
            ? safeParseJson<Partial<ReadingStats> | null>(
                data.readingStatsJson,
                null,
                (v) => typeof v === "object" && v !== null && !Array.isArray(v)
              )
            : null;
        const objectStats =
          data.readingStats &&
          typeof data.readingStats === "object" &&
          !Array.isArray(data.readingStats)
            ? (data.readingStats as Partial<ReadingStats>)
            : null;
        const cloudStatsRaw =
          parsedJsonStats || objectStats
            ? { ...(parsedJsonStats || {}), ...(objectStats || {}) }
            : null;

        if (cloudStatsRaw) {
          baseCloudStatsRaw = { ...baseCloudStatsRaw, ...cloudStatsRaw };
          maxWeekMinutesFromDoc = Math.max(
            maxWeekMinutesFromDoc,
            getStoredVietnamWeekMinutes(
              cloudStatsRaw.totalMinutesWeek,
              cloudStatsRaw.lastReadDate || cloudStatsRaw.lastSessionDate || "",
              weekDays[0].dateStr,
              todayStr
            )
          );
          const sMins = Math.max(
            extractSafeStudentTotal(cloudStatsRaw.totalMinutes),
            extractSafeStudentTotal(cloudStatsRaw.totalMinutesRead),
            extractSafeStudentTotal(cloudStatsRaw.totalMinutesWeek)
          );
          if (sMins > 0) {
            maxStatsMinutes = Math.max(maxStatsMinutes, sMins);
          }
          const sPages = Math.max(
            extractSafeStudentTotal(cloudStatsRaw.totalPagesRead),
            extractSafeStudentTotal(cloudStatsRaw.totalPagesWeek)
          );
          if (sPages > 0) {
            maxStatsPages = Math.max(maxStatsPages, sPages);
          }
          maxStatsCurrentStreak = Math.max(
            maxStatsCurrentStreak,
            Number(cloudStatsRaw.currentStreak) || 0,
            Number(cloudStatsRaw.streak) || 0
          );
          maxStatsLongestStreak = Math.max(
            maxStatsLongestStreak,
            Number(cloudStatsRaw.longestStreak) || 0,
            Number(cloudStatsRaw.currentStreak) || 0,
            Number(cloudStatsRaw.streak) || 0
          );

          if (
            cloudStatsRaw.lastReadDate === todayStr ||
            data.lastReadDate === todayStr ||
            (Number(cloudStatsRaw.dailyHistory?.[todayStr]) || 0) > 0 ||
            (Number(cloudStatsRaw.readingHistoryByDate?.[todayStr]?.minutes) || 0) > 0
          ) {
            maxMinutesTodayFromDoc = Math.max(
              maxMinutesTodayFromDoc,
              Math.round(Number(cloudStatsRaw.totalMinutesToday) || 0)
            );
            maxPagesTodayFromDoc = Math.max(
              maxPagesTodayFromDoc,
              Math.round(Number(cloudStatsRaw.totalPagesToday) || 0)
            );
          }

          if (
            cloudStatsRaw.adminOverride &&
            typeof cloudStatsRaw.adminOverride === "object"
          ) {
            if (
              !newestAdminOverride ||
              (Number(cloudStatsRaw.adminOverride.updatedAt) || 0) >=
                (Number(newestAdminOverride.updatedAt) || 0)
            ) {
              newestAdminOverride = cloudStatsRaw.adminOverride;
            }
          }

          if (
            cloudStatsRaw.manualStreakBase &&
            typeof cloudStatsRaw.manualStreakBase === "object"
          ) {
            const normCand = normalizeManualStreakBase(cloudStatsRaw.manualStreakBase, todayStr);
            if (
              normCand &&
              (!newestManualStreakBase ||
                normCand.updatedAt >= (Number(newestManualStreakBase.updatedAt) || 0))
            ) {
              newestManualStreakBase = normCand;
            }
          }

          if (Array.isArray(cloudStatsRaw.bridgedOutageDates)) {
            for (const d of cloudStatsRaw.bridgedOutageDates) {
              const normD = getVietnamDateKey(String(d || ""), "");
              if (/^\d{4}-\d{2}-\d{2}$/.test(normD) && normD <= todayStr) {
                mergedBridgedOutageDates.add(normD);
              }
            }
          }

          if (
            cloudStatsRaw.dailyHistory &&
            typeof cloudStatsRaw.dailyHistory === "object"
          ) {
            for (const [rawKey, rawVal] of Object.entries(cloudStatsRaw.dailyHistory)) {
              const cleanKey = getVietnamDateKey(rawKey, "");
              const mins = Math.round(Number(rawVal) || 0);
              if (cleanKey && mins > 0 && mins < 1440) {
                mergedDailyHistory[cleanKey] = Math.max(
                  mergedDailyHistory[cleanKey] || 0,
                  mins
                );
              }
            }
          }

          if (
            cloudStatsRaw.readingHistoryByDate &&
            typeof cloudStatsRaw.readingHistoryByDate === "object"
          ) {
            for (const [rawKey, entryVal] of Object.entries(
              cloudStatsRaw.readingHistoryByDate
            )) {
              const cleanKey = getVietnamDateKey(rawKey, "");
              const mins = Math.round(Number((entryVal as any)?.minutes ?? entryVal) || 0);
              const pages = Math.round(
                Number((entryVal as any)?.pages) || Math.max(1, Math.round(mins * 0.8))
              );
              if (cleanKey && mins > 0 && mins < 1440) {
                mergedDailyHistory[cleanKey] = Math.max(
                  mergedDailyHistory[cleanKey] || 0,
                  mins
                );
                const prevEntry = cloudHistory[cleanKey] || { minutes: 0, pages: 0 };
                cloudHistory[cleanKey] = {
                  minutes: Math.max(prevEntry.minutes, mins),
                  pages: Math.max(prevEntry.pages, pages),
                };
              }
            }
          }
        }

        if (data.dailyHistory && typeof data.dailyHistory === "object") {
          for (const [rawKey, rawVal] of Object.entries(data.dailyHistory)) {
            const cleanKey = getVietnamDateKey(rawKey, "");
            const mins = Math.round(
              Number(
                typeof rawVal === "object" && rawVal !== null
                  ? (rawVal as any).minutes
                  : rawVal
              ) || 0
            );
            if (cleanKey && mins > 0 && mins < 1440) {
              mergedDailyHistory[cleanKey] = Math.max(
                mergedDailyHistory[cleanKey] || 0,
                mins
              );
              const prevEntry = cloudHistory[cleanKey] || { minutes: 0, pages: 0 };
              cloudHistory[cleanKey] = {
                minutes: Math.max(prevEntry.minutes, mins),
                pages: Math.max(prevEntry.pages, Math.max(1, Math.round(mins * 0.8))),
              };
            }
          }
        }

        // Hỗ trợ khóa phẳng legacy kiểu "dailyHistory.2026-11-23"
        for (const [topKey, topVal] of Object.entries(data)) {
          if (topKey.startsWith("dailyHistory.")) {
            const cleanKey = getVietnamDateKey(topKey.slice("dailyHistory.".length), "");
            const mins = Math.round(
              Number(
                typeof topVal === "object" && topVal !== null
                  ? (topVal as any).minutes
                  : topVal
              ) || 0
            );
            if (cleanKey && mins > 0 && mins < 1440) {
              mergedDailyHistory[cleanKey] = Math.max(
                mergedDailyHistory[cleanKey] || 0,
                mins
              );
              const prevEntry = cloudHistory[cleanKey] || { minutes: 0, pages: 0 };
              cloudHistory[cleanKey] = {
                minutes: Math.max(prevEntry.minutes, mins),
                pages: Math.max(prevEntry.pages, Math.max(1, Math.round(mins * 0.8))),
              };
            }
          }
        }
      }

      // Hợp nhất các phiên đọc từ collection `reading_sessions` khớp uid / userEmail / cccdNumber (CHỈ ĐỌC, không ghi ngược)
      // CHỈ lọc trùng theo sessionId hoặc trùng (bookTitle + minutes) với timestampMs cách nhau < 5000ms (KHÔNG lọc trùng theo dateIso + bookTitle)
      const dedupStudentSessions: Array<{
        id: string;
        dateIso: string;
        bookTitle: string;
        minutes: number;
        pagesRead: number;
        timestampMs: number;
      }> = [];
      const seenStudentSessIds = new Set<string>();
      const rawSessionList = Array.from(sessionDocsById.entries())
        .map(([docId, raw]) => {
          const cleanId = toSafeStr(raw?.id || docId).replace(/^global-/, "");
          const mins = Math.round(Number(raw?.minutes ?? raw?.readingMinutes ?? raw?.durationMinutes) || 0);
          const pages = Math.round(Number(raw?.pagesRead ?? raw?.pages) || 0);
          const tsMs = Number(raw?.timestampMs) || 0;
          const dIso = getVietnamDateKey(raw?.dateIso || (tsMs > 0 ? new Date(tsMs) : undefined), "");
          const title = toSafeStr(raw?.bookTitle || raw?.title || "Sách đọc trên READ+");
          return {
            id: cleanId || docId,
            dateIso: dIso,
            bookTitle: title,
            minutes: mins > 0 && mins < 300 ? mins : 0,
            pagesRead: pages > 0 && pages < 500 ? pages : Math.max(1, Math.round(mins * 0.8)),
            timestampMs: tsMs,
          };
        })
        .filter((s) => s.minutes > 0 && s.dateIso)
        .sort((a, b) => b.timestampMs - a.timestampMs);

      for (const s of rawSessionList) {
        if (s.id && seenStudentSessIds.has(s.id)) continue;
        if (s.id) seenStudentSessIds.add(s.id);
        dedupStudentSessions.push(s);
      }

      const sessionMinsByDate: Record<string, number> = {};
      const sessionPagesByDate: Record<string, number> = {};
      let sessionsTotalMinutes = 0;
      let sessionsTotalPages = 0;
      for (const s of dedupStudentSessions) {
        sessionsTotalMinutes += s.minutes;
        sessionsTotalPages += s.pagesRead;
        sessionMinsByDate[s.dateIso] = (sessionMinsByDate[s.dateIso] || 0) + s.minutes;
        sessionPagesByDate[s.dateIso] = (sessionPagesByDate[s.dateIso] || 0) + s.pagesRead;
        if (!latestReadDate || s.dateIso > latestReadDate) {
          latestReadDate = s.dateIso;
        }
      }
      for (const [dKey, sMins] of Object.entries(sessionMinsByDate)) {
        mergedDailyHistory[dKey] = Math.max(mergedDailyHistory[dKey] || 0, sMins);
        const prevEntry = cloudHistory[dKey] || { minutes: 0, pages: 0 };
        cloudHistory[dKey] = {
          minutes: Math.max(prevEntry.minutes, sMins),
          pages: Math.max(prevEntry.pages, sessionPagesByDate[dKey] || Math.max(1, Math.round(sMins * 0.8))),
        };
      }

      for (const [cleanKey, mins] of Object.entries(mergedDailyHistory)) {
        if (cleanKey && mins > 0) {
          const prevEntry = cloudHistory[cleanKey] || { minutes: 0, pages: 0 };
          cloudHistory[cleanKey] = {
            minutes: Math.max(prevEntry.minutes, mins),
            pages: Math.max(prevEntry.pages, Math.max(1, Math.round(mins * 0.8))),
          };
        }
      }

      const todayEntry = cloudHistory[todayStr];
      const cloudMinutesToday = Math.max(
        0,
        Number(mergedDailyHistory[todayStr]) || 0,
        Number(todayEntry?.minutes) || 0,
        Number(sessionMinsByDate[todayStr]) || 0,
        maxMinutesTodayFromDoc
      );
      const cloudPagesToday = Math.max(
        0,
        Number(todayEntry?.pages) || 0,
        Number(sessionPagesByDate[todayStr]) || 0,
        maxPagesTodayFromDoc
      );
      const sumHistoryMinutes = Object.values(cloudHistory).reduce(
        (sum, item) => sum + (Number(item?.minutes) || 0),
        0
      );
      const sumDailyHistoryMinutes = Object.values(mergedDailyHistory).reduce(
        (sum, mins) => sum + (Number(mins) || 0),
        0
      );
      const sumHistoryPages = Object.values(cloudHistory).reduce(
        (sum, item) => sum + (Number(item?.pages) || 0),
        0
      );

      const primaryDocData = docSnapshotsById.get(activeUid);
      const primaryDocTopMins = primaryDocData
        ? Math.max(
            0,
            Math.round(Number(primaryDocData.totalMinutes) || 0),
            Math.round(Number(primaryDocData.totalMinutesRead) || 0)
          )
        : 0;
      const primaryDocTopPages = primaryDocData
        ? Math.max(
            0,
            Math.round(Number(primaryDocData.totalPages) || 0),
            Math.round(Number(primaryDocData.totalPagesRead) || 0)
          )
        : 0;

      // Yêu cầu 5: Gỡ bẫy adminOverride = 0 trên màn hình Học sinh (khớp 100% với Admin)
      const overrideMinsVal =
        newestAdminOverride &&
        typeof newestAdminOverride.totalMinutes === "number" &&
        Number.isFinite(newestAdminOverride.totalMinutes)
          ? Math.round(newestAdminOverride.totalMinutes)
          : -1;
      const hasRealReadingData =
        sessionsTotalMinutes > 0 ||
        sumDailyHistoryMinutes > 0 ||
        sumHistoryMinutes > 0 ||
        maxTopLevelMinutes > 0;
      const hasValidAdminOverride = Boolean(
        newestAdminOverride &&
          Number(newestAdminOverride.updatedAt) > 0 &&
          (overrideMinsVal > 0 || (overrideMinsVal === 0 && !hasRealReadingData))
      );

      const overrideAtMs = Number(newestAdminOverride?.updatedAt) || 0;
      const addedMinutesAfterOverride = hasValidAdminOverride
        ? dedupStudentSessions
            .filter(
              (s) =>
                s.timestampMs > overrideAtMs + 2000 &&
                !s.id.startsWith("sess-direct-") &&
                !s.id.startsWith("gs-restored-")
            )
            .reduce((sum, s) => sum + s.minutes, 0)
        : 0;
      const addedPagesAfterOverride = hasValidAdminOverride
        ? dedupStudentSessions
            .filter(
              (s) =>
                s.timestampMs > overrideAtMs + 2000 &&
                !s.id.startsWith("sess-direct-") &&
                !s.id.startsWith("gs-restored-")
            )
            .reduce((sum, s) => sum + s.pagesRead, 0)
        : 0;

      const realMergedTotalMinutes = Math.max(
        maxTopLevelMinutes,
        maxStatsMinutes,
        sessionsTotalMinutes,
        sumHistoryMinutes,
        sumDailyHistoryMinutes,
        cloudMinutesToday
      );
      const finalCloudTotalMinutes = hasValidAdminOverride
        ? overrideMinsVal > 0
          ? Math.max(
              overrideMinsVal + addedMinutesAfterOverride,
              primaryDocTopMins < 18000 ? primaryDocTopMins : primaryDocTopMins % 18000,
              sessionsTotalMinutes,
              sumDailyHistoryMinutes
            )
          : addedMinutesAfterOverride
        : realMergedTotalMinutes;

      const overridePagesVal =
        newestAdminOverride &&
        typeof newestAdminOverride.totalPages === "number" &&
        Number.isFinite(newestAdminOverride.totalPages) &&
        newestAdminOverride.totalPages > 0
          ? Math.round(newestAdminOverride.totalPages)
          : 0;

      const finalCloudTotalPages =
        hasValidAdminOverride && overridePagesVal > 0
          ? Math.max(
              overridePagesVal + addedPagesAfterOverride,
              primaryDocTopPages < 18000 ? primaryDocTopPages : primaryDocTopPages % 18000,
              sessionsTotalPages
            )
          : Math.max(
              maxTopLevelPages,
              maxStatsPages,
              sessionsTotalPages,
              sumHistoryPages,
              cloudPagesToday
            );

      const activeHistoryDates = Object.keys(mergedDailyHistory).filter(
        (k) => (Number(mergedDailyHistory[k]) || 0) >= minStreakMinutesForDate(k)
      );
      const qualifiedSortedDates = [...activeHistoryDates].sort();
      const latestQualifiedDate =
        qualifiedSortedDates[qualifiedSortedDates.length - 1] || "";

      const bridgedDatesArr = Array.from(mergedBridgedOutageDates).sort();
      const savedBaseLastReadDate = getVietnamDateKey(
        String(baseCloudStatsRaw.lastReadDate || baseCloudStatsRaw.lastSessionDate || "").trim(),
        ""
      );
      const bestLastReadDate =
        [latestQualifiedDate, latestReadDate, savedBaseLastReadDate]
          .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
          .sort()
          .pop() || "";

      const finalCloudStreak = calculateStreak({
        activeDateKeys: activeHistoryDates,
        dailyHistory: mergedDailyHistory,
        bridgedOutageDates: bridgedDatesArr,
        todayKey: todayStr,
        lastReadDate: bestLastReadDate || null,
        adminOverride: newestAdminOverride,
        manualStreakBase: newestManualStreakBase,
        fallbackStreak: Math.max(
          maxTopLevelStreak,
          maxStatsCurrentStreak
        ),
      });

      let calendarCloudWeekMinutes = 0;
      for (const dayItem of weekDays) {
        const dKey = dayItem.dateStr;
        calendarCloudWeekMinutes += Math.max(
          Number(mergedDailyHistory[dKey]) || 0,
          Number(cloudHistory[dKey]?.minutes) || 0,
          dKey === todayStr ? cloudMinutesToday : 0
        );
      }
      const resolvedCloudWeekMinutes = Math.min(
        finalCloudTotalMinutes,
        Math.max(cloudMinutesToday, calendarCloudWeekMinutes, maxWeekMinutesFromDoc)
      );
      const resolvedCloudLastReadDate =
        bestLastReadDate ||
        (cloudMinutesToday >= minStreakMinutesForDate(todayStr) ? todayStr : "");

      const cleanCloudStats = sanitizeReadingStatsObject({
        ...baseCloudStatsRaw,
        totalMinutes: finalCloudTotalMinutes,
        totalMinutesRead: finalCloudTotalMinutes,
        totalMinutesToday: cloudMinutesToday,
        totalMinutesWeek: resolvedCloudWeekMinutes,
        totalSecondsToday: cloudMinutesToday * 60,
        totalPagesToday: cloudPagesToday,
        totalPagesWeek: finalCloudTotalPages,
        totalPagesRead: finalCloudTotalPages,
        currentStreak: finalCloudStreak,
        streak: finalCloudStreak,
        longestStreak: Math.max(maxStatsLongestStreak, finalCloudStreak),
        lastReadDate: resolvedCloudLastReadDate,
        dailyHistory: mergedDailyHistory,
        ...(newestManualStreakBase ? { manualStreakBase: newestManualStreakBase } : {}),
        ...(newestAdminOverride ? { adminOverride: newestAdminOverride } : {}),
        ...(bridgedDatesArr.length > 0 ? { bridgedOutageDates: bridgedDatesArr } : {}),
        readingHistoryByDate: cloudHistory,
      });

      setStats(cleanCloudStats);

      if (typeof primaryData.challengesJson === "string") {
        const cloudChallenges = safeParseJson<ReadingChallenge[] | null>(
          primaryData.challengesJson,
          null,
          (arr) => Array.isArray(arr) && arr.length > 0
        );
        if (cloudChallenges) {
          setChallenges(cloudChallenges);
          safeSetLocalStorage(
            `${STORAGE_KEY_CHALLENGES}_${activeUid}`,
            JSON.stringify(cloudChallenges)
          );
        }
      }

      if (typeof primaryData.personalBookshelfJson === "string") {
        const cloudBooks = safeParseJson<Partial<Book>[] | null>(
          primaryData.personalBookshelfJson,
          null,
          (arr) => Array.isArray(arr) && arr.length > 0
        );
        if (cloudBooks) {
          setBooks((prev) => {
            const filteredPrev = filterOutDeletedBooks(prev);
            const cloudMap = new Map(
              cloudBooks
                .filter((b) => b && b.id && !isBookInDeletedBlacklist(b))
                .map((b) => [b.id as string, b])
            );
            const updatedExisting = filteredPrev.map((b) => {
              const cb = cloudMap.get(b.id);
              if (cb) {
                return ensureBookHasReadableContent({
                  ...b,
                  currentPage:
                    typeof cb.currentPage === "number" ? cb.currentPage : b.currentPage,
                  progressPercentage:
                    typeof cb.progressPercentage === "number"
                      ? cb.progressPercentage
                      : b.progressPercentage,
                  lastReadAt: cb.lastReadAt || b.lastReadAt,
                });
              }
              return b;
            });
            const missingCloudBooks = cloudBooks
              .filter(
                (cb): cb is Book =>
                  Boolean(
                    cb &&
                      cb.id &&
                      cb.title &&
                      !isBookInDeletedBlacklist(cb) &&
                      !updatedExisting.some((eb) => eb.id === cb.id)
                  )
              )
              .map((cb) => ensureBookHasReadableContent(cb));
            return filterOutDeletedBooks(
              deduplicateBooks([...missingCloudBooks, ...updatedExisting])
            );
          });
        }
      }
    };


    const cleanCccd = toSafeStr(myRegistration?.cccdNumber || myKhktCccd)
      .replace(/\D+/g, "")
      .trim();
    const cleanEmail = toSafeStr(user?.email || myRegistration?.email).toLowerCase();

    let retryHydration = false;
    const hydrateFromSql = async () => {
      const statsAtRequestStart = statsRef.current;
      try {
        const [matchedUsers, matchedSessions, matchedPaperSessions] = await Promise.all([
          sqlApiClient
            .lookupUsers({
              uid: activeUid,
              email: cleanEmail.length > 3 ? cleanEmail : undefined,
              cccdNumber: cleanCccd.length >= 4 && !/^0+$/.test(cleanCccd) ? cleanCccd : undefined,
            }),
          sqlApiClient
            .listReadingSessions({
              uid: activeUid,
              email: cleanEmail.length > 3 ? cleanEmail : undefined,
              cccdNumber: cleanCccd.length >= 4 && !/^0+$/.test(cleanCccd) ? cleanCccd : undefined,
            }),
          sqlApiClient
            .listPaperSessions({
              uid: activeUid,
              email: cleanEmail.length > 3 ? cleanEmail : undefined,
              cccdNumber: cleanCccd.length >= 4 && !/^0+$/.test(cleanCccd) ? cleanCccd : undefined,
            }),
        ]);

        if (cancelled) return;
        if (statsRef.current !== statsAtRequestStart) {
          retryHydration = true;
          return;
        }

        matchedUsers.forEach((uDoc) => {
          if (!uDoc || uDoc.mergedIntoUid) return;
          const docId = String(uDoc.uid || uDoc.id || "").trim();
          if (docId) docSnapshotsById.set(docId, uDoc);
        });

        matchedSessions.forEach((sDoc) => {
          const sId = String(sDoc?.id || "").trim();
          if (sId) {
            sessionDocsById.set(sId, sDoc);
            const localKey = `${activeUid}:${sId}`;
            const local = localCreditedBySessionRef.current.get(localKey);
            localCreditedBySessionRef.current.set(localKey, {
              minutes: Math.max(local?.minutes || 0, Number(sDoc.minutes) || 0),
              pages: Math.max(local?.pages || 0, Number(sDoc.pagesRead) || 0),
            });
            const credited = sDoc._profileCredit;
            cloudCreditedMinutesBySessionRef.current.set(sId, Math.max(
              cloudCreditedMinutesBySessionRef.current.get(sId) || 0,
              Number(credited?.minutes ?? sDoc.minutes) || 0
            ));
            cloudCreditedPagesBySessionRef.current.set(sId, Math.max(
              cloudCreditedPagesBySessionRef.current.get(sId) || 0,
              Number(credited?.pages ?? sDoc.pagesRead) || 0
            ));
          }
        });

        matchedPaperSessions.forEach((raw) => {
          const pDate = getVietnamDateKey(raw.readingDate || raw.completedAt || raw.createdAt, "");
          const pMins = Math.round(Number(raw.durationMinutes ?? raw.minutes) || 0);
          const pId = String(raw?.id || "").trim();
          if (pId && pDate && pMins > 0) {
            sessionDocsById.set(pId, {
              id: pId,
              dateIso: pDate,
              bookTitle: raw.bookTitle || "Sách giấy",
              minutes: pMins,
              pagesRead: Number(raw.pagesReadCount ?? raw.pagesRead) || Math.max(1, Math.round(pMins * 0.8)),
              timestampMs: raw.completedAt ? new Date(raw.completedAt).getTime() : 0,
            });
          }
        });

        if (docSnapshotsById.size === 0 && sessionDocsById.size === 0) {
          setStats(createEmptyReadingStats());
        } else {
          recomputeAndApplyMergedSnapshots();
        }
        if (!cancelled) setSyncedUid(activeUid);
      } catch (err) {
        if (!cancelled) {
          console.warn("Không thể tải dữ liệu đồng bộ từ máy chủ:", err);
          emitFirestoreSyncStatus({
            status: "error",
            message: "Chưa tải được dữ liệu đọc. Kết nối lại mạng để thử đồng bộ lại.",
            timestamp: new Date().toLocaleTimeString("vi-VN"),
            docId: activeUid,
          });
        }
      }
    };

    let loading = false;
    let retryTimer: number | undefined;
    const refresh = async () => {
      if (loading || cancelled) return;
      loading = true;
      retryHydration = false;
      try {
        await flushPendingReadingJournalsToServer();
        await flushPendingPaperSessionsToServer();
        await flushUnsyncedReadingSessionsToServer();
        if (!cancelled) await hydrateFromSql();
      } finally {
        loading = false;
        if (retryHydration && !cancelled) {
          retryTimer = window.setTimeout(refresh, 1000);
        }
      }
    };
    void refresh();
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);

    return () => {
      cancelled = true;
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      window.clearTimeout(retryTimer);
    };
  }, [
    canonicalAccountId,
    user?.uid,
    user?.role,
    user?.email,
    myRegistration?.id,
    myRegistration?.cccdNumber,
    myRegistration?.email,
    myKhktCccd,
  ]);

  // KHÔNG lưu danh sách sách nặng vào localStorage (chỉ lưu trên RAM & Firestore để tránh tràn 5MB)

  useEffect(() => {
    if (canonicalAccountId && syncedUid === canonicalAccountId) {
      safeSetLocalStorage(
        `${STORAGE_KEY_JOURNAL}_${canonicalAccountId}`,
        JSON.stringify(journalEntries)
      );
    }
  }, [journalEntries, canonicalAccountId, syncedUid]);

  useEffect(() => {
    if (canonicalAccountId && syncedUid === canonicalAccountId) {
      safeSetLocalStorage(
        `${STORAGE_KEY_CHALLENGES}_${canonicalAccountId}`,
        JSON.stringify(challenges)
      );
    }
  }, [challenges, canonicalAccountId, syncedUid]);

  // Đồng bộ thông tin hồ sơ phi bộ đếm (tủ sách, nhật ký, thử thách) lên Firestore (/users/{canonicalAccountId})
  // QUY TẮC 1: Diệt triệt để vòng lặp tự ghi (Write Loop):
  // - Không bao giờ gọi setDoc ngay sau khi onSnapshot hydrate dữ liệu hoặc vừa đăng nhập/tải trang mà người dùng chưa thay đổi gì.
  // - So sánh JSON payload ổn định (bỏ qua updatedAt & bộ đếm phút tạm): nếu giống hệt lần tải/ghi trước -> BỎ QUA, không ghi lên Firestore.
  useEffect(() => {
    const activeUid = canonicalAccountId;
    if (!activeUid || isPlaceholderOrGuestUid(activeUid)) {
      return;
    }
    if (syncedUid !== activeUid) {
      return;
    }

    const userProgressMap = loadUserBookProgressMap(activeUid);
    const compactBookshelf = deduplicateBooks(books)
      .slice(0, 60)
      .map((b) => {
        const userProg = userProgressMap[b.id];
        return {
          id: b.id,
          title: b.title,
          author: b.author,
          category: b.category,
          coverUrl: b.coverUrl,
          description: (b.description || "").slice(0, 300),
          totalPages: b.totalPages,
          currentPage: userProg ? userProg.currentPage : 1,
          progressPercentage: userProg
            ? Math.min(
                100,
                Math.round(
                  (Math.max(1, userProg.currentPage) /
                    Math.max(1, userProg.totalPages || b.totalPages || 100)) *
                    100
                )
              )
            : 0,
          fileType: b.fileType,
          sourceType: b.sourceType,
          readUrl: b.readUrl,
          isExternalLink: b.isExternalLink ?? b.isExternalWebBook,
          externalUrl: b.externalUrl || b.externalWebUrl,
          isExternalWebBook: b.isExternalWebBook ?? b.isExternalLink,
          externalWebUrl: b.externalWebUrl || b.externalUrl,
          isLibraryBook: b.isLibraryBook,
          status: b.status,
          lastReadAt: userProg?.updatedAt ? userProg.updatedAt : "Chưa đọc",
          pages:
            b.fileType === "online" && Array.isArray(b.pages) && b.pages.length <= 5
              ? b.pages
              : [],
        };
      });

    const cleanEmail = (user?.email || myRegistration?.email || "").toLowerCase().trim();
    const cleanCccd = String(myRegistration?.cccdNumber || myKhktCccd || "")
      .replace(/\D+/g, "")
      .trim();

    const journalJson = JSON.stringify(journalEntries.slice(0, 200));
    const challengesJson = JSON.stringify(challenges);
    // Bỏ qua các trường nhảy liên tục khi lật trang / đếm phút (lastReadAt, currentPage lẻ, c-1.current) trong khóa so sánh
    const stableComparableJson = JSON.stringify({
      id: activeUid,
      name: myRegistration?.studentName || user?.name || "Độc giả READ+",
      email: cleanEmail,
      role: hasAdminAccess ? "admin" : myRegistration ? "student" : "reader",
      className: myRegistration?.className || "",
      school: myRegistration?.schoolCode || "",
      cccdNumber: cleanCccd,
      journalEntriesJson: journalJson,
      challengesFingerprint: challenges.map((c) => ({
        id: c.id,
        completed: Boolean(c.completed),
        target: c.target,
      })),
      bookshelfFingerprint: compactBookshelf.map((b) => ({
        id: b.id,
        title: b.title,
        status: b.status,
        // Chỉ đồng bộ tủ sách khi bước tiến độ nhảy >= 10%
        progressBucket: Math.floor((b.progressPercentage || 0) / 10),
      })),
    });

    // Lần đầu tiên sau khi hydrate/đăng nhập cho tài khoản này: chỉ lưu mốc so sánh, TUYỆT ĐỐI KHÔNG tự ghi lên Firestore!
    if (
      isHydratingFromCloudRef.current ||
      profileSyncInitializedForUidRef.current !== activeUid
    ) {
      profileSyncInitializedForUidRef.current = activeUid;
      lastSyncedUserProfileJsonRef.current = stableComparableJson;
      return;
    }

    // Nếu người dùng không có thay đổi thực sự nào so với lần tải/ghi trước -> BỎ QUA
    if (stableComparableJson === lastSyncedUserProfileJsonRef.current) {
      return;
    }

    const timer = window.setTimeout(async () => {
      if (isHydratingFromCloudRef.current) return;
      if (stableComparableJson === lastSyncedUserProfileJsonRef.current) return;
      try {
        await sqlApiClient.upsertUser(
          activeUid,
          stripUndefined({
            id: activeUid,
            uid: activeUid,
            name: myRegistration?.studentName || user?.name || "Độc giả READ+",
            email: cleanEmail || "",
            userEmail: cleanEmail || "",
            className: myRegistration?.className || "",
            school: myRegistration?.schoolCode || "",
            cccdNumber: cleanCccd || "",
            journalEntriesJson: journalJson,
            challengesJson,
            personalBookshelfJson: JSON.stringify(compactBookshelf),
            updatedAt: new Date().toISOString(),
          })
        );
        if (displayedStatsAccountRef.current === activeUid) {
          lastSyncedUserProfileJsonRef.current = stableComparableJson;
        }
      } catch (err) {
        console.warn("Lỗi đồng bộ dữ liệu hồ sơ lên máy chủ:", err);
      }
    }, 2500);

    return () => window.clearTimeout(timer);
  }, [
    books,
    journalEntries,
    challenges,
    canonicalAccountId,
    user?.name,
    user?.email,
    syncedUid,
    myRegistration,
    myKhktCccd,
    hasAdminAccess,
  ]);

  // Handle book progress update
  const handleUpdateBookProgress = (bookId: string, newPage: number) => {
    setBooks((prevBooks) =>
      prevBooks.map((b) => {
        if (b.id === bookId) {
          const progressPercentage = Math.min(
            100,
            Math.round((newPage / Math.max(b.totalPages, 1)) * 100)
          );
          const updated = {
            ...b,
            currentPage: newPage,
            progressPercentage,
            lastReadAt: "Vừa xong",
          };
          syncBookReadingProgress(bookId, newPage, progressPercentage);
          saveUserBookProgressRecord(
            (user?.uid && user.role !== "guest" ? user.uid : "") ||
              user?.email ||
              myRegistration?.id ||
              "guest",
            bookId,
            newPage,
            b.totalPages
          );
          if (b.fileType === "pdf" || b.fileType === "txt" || b.fileType === "uploaded") {
            persistBookBothLayers(updated).catch(() => {});
          }
          return updated;
        }
        return b;
      })
    );

    if (activeBook && activeBook.id === bookId) {
      const progressPercentage = Math.min(
        100,
        Math.round((newPage / Math.max(activeBook.totalPages, 1)) * 100)
      );
      setActiveBook({
        ...activeBook,
        currentPage: newPage,
        progressPercentage,
        lastReadAt: "Vừa xong",
      });
      // Cập nhật tham số &page= trên URL bằng replaceState để không làm rối lịch sử nút Back
      replaceBookDeepLinkPage(bookId, Math.max(1, Math.round(newPage)));
    }

    setStats((prev) => ({
      ...prev,
      lastSessionDate: getLocalTodayDateStr(),
    }));
  };

  const handleUpdateBook = (updatedBook: Book) => {
    setActiveBook(updatedBook);
    setBooks((prev) => prev.map((b) => (b.id === updatedBook.id ? updatedBook : b)));
  };

  // Cập nhật thông tin sách thư viện trường (Chỉ Admin)
  const handleUpdateLibraryBook = useCallback(
    async (
      bookId: string,
      updates: Partial<
        Pick<
          Book,
          "coverUrl" | "status" | "borrowerName" | "borrowedAt" | "dueDate" | "isLibraryBook"
        >
      >
    ) => {
      if (!hasAdminAccess) return;

      setBooks((prev) => prev.map((b) => (b.id === bookId ? { ...b, ...updates } : b)));

      setActiveBook((curr) => (curr && curr.id === bookId ? { ...curr, ...updates } : curr));

      try {
        const adminHeaders = await getAdminAuthHeaders();
        await fetch(`/api/khkt/default-catalog/${encodeURIComponent(bookId)}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            ...adminHeaders,
          },
          body: JSON.stringify(updates),
        });
      } catch (err) {
        console.warn("Lỗi đồng bộ trạng thái mượn/trả hoặc ảnh bìa lên server:", err);
      }
    },
    [hasAdminAccess, getAdminAuthHeaders]
  );

  // Tải sách PDF lên thư viện chung (Chỉ dành cho Admin)
  const handleBookUploaded = async (newBook: Book, openReaderImmediately: boolean = false) => {
    if (!hasAdminAccess) {
      return;
    }
    removeBookFromDeletedBlacklist(newBook.id, newBook.title);
    const approvedBook: Book = ensureBookHasReadableContent({
      ...newBook,
      ...(user?.id ? { userId: user.id } : {}),
      status: "approved",
      isVerified: true,
      isVerifiedAuthentic: true,
      isPublic: true,
      completeness: "verified_full",
    });
    setBooks((prev) =>
      filterOutDeletedBooks(
        deduplicateBooks([
          approvedBook,
          ...prev.filter((b) => b.id !== approvedBook.id),
        ])
      )
    );
    if (openReaderImmediately) {
      setActiveBook(approvedBook);
    }
    try {
      await persistBookBothLayers(approvedBook);
    } catch (persistErr) {
      console.warn("Lỗi lưu sách vào bộ nhớ cục bộ / máy chủ:", persistErr);
    }
    try {
      const adminHeaders = await getAdminAuthHeaders();
      await fetch("/api/khkt/default-catalog", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...adminHeaders,
        },
        body: JSON.stringify(approvedBook),
      });
    } catch {}
  };

  // Add published book from Authoring Studio
  const handlePublishBook = async (newBook: Book) => {
    removeBookFromDeletedBlacklist(newBook.id, newBook.title);
    const bookWithUser: Book = ensureBookHasReadableContent({
      ...newBook,
      ...(user?.id ? { userId: user.id } : {}),
      status: "approved",
      isVerified: true,
      isPublic: true,
    });
    setBooks((prev) =>
      filterOutDeletedBooks(
        deduplicateBooks([bookWithUser, ...prev.filter((b) => b.id !== bookWithUser.id)])
      )
    );
    setActiveBook(bookWithUser);
    await persistBookBothLayers(bookWithUser);
  };

  // Thêm sách mới vào Kho sách Mặc định (Chỉ Admin)
  const handleAddDefaultBook = useCallback(
    async (newBook: Book) => {
      if (!hasAdminAccess) {
        return;
      }
      removeBookFromDeletedBlacklist(newBook.id, newBook.title);
      const approvedBook: Book = ensureBookHasReadableContent({
        ...newBook,
        status: "approved",
        isVerified: true,
        isVerifiedAuthentic: true,
        isPublic: true,
        completeness: "verified_full",
      });

      setBooks((prev) =>
        filterOutDeletedBooks(
          deduplicateBooks([
            approvedBook,
            ...prev.filter((b) => b.id !== approvedBook.id),
          ])
        )
      );

      try {
        const adminHeaders = await getAdminAuthHeaders();
        await fetch("/api/khkt/default-catalog", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...adminHeaders,
          },
          body: JSON.stringify(approvedBook),
        });
        await persistBookBothLayers(approvedBook);
      } catch (e) {
        console.warn("Lỗi đồng bộ sách mặc định mới:", e);
      }
    },
    [hasAdminAccess, getAdminAuthHeaders]
  );

  // Add book from Online Library Explorer or SearchSection
  const handleAddBookToLibrary = (rawBook: Book | any) => {
    const safeBook: Book = {
      id: rawBook.id ? String(rawBook.id) : `book-${Date.now()}`,
      title: rawBook.title || "Tác phẩm mới",
      author: rawBook.author || "Chưa rõ tác giả",
      category: rawBook.category || "Bản gốc nguyên vẹn",
      coverUrl:
        rawBook.coverUrl ||
        "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800",
      description:
        rawBook.description ||
        `Bản gốc tác phẩm "${rawBook.title}" của ${rawBook.author || "tác giả"}. Nạp trực tiếp từ kho sách mở toàn cầu.`,
      totalPages: rawBook.totalPages || rawBook.pages?.length || 3,
      currentPage: rawBook.currentPage || 1,
      progressPercentage: rawBook.progressPercentage || 0,
      readUrl: rawBook.readUrl,
      fileType: rawBook.fileType || "online",
      isUnabridged: rawBook.isUnabridged ?? true,
      originalSource: rawBook.originalSource || "Kho sách trực tuyến Gutendex & Gutenberg",
      lastReadAt: rawBook.lastReadAt || "Vừa thêm",
      pages:
        rawBook.pages && rawBook.pages.length > 0
          ? rawBook.pages
          : [
              {
                pageNumber: 1,
                chapterTitle: "Giới thiệu & Bản quyền tác phẩm",
                content: `Tác phẩm: ${rawBook.title}\nTác giả: ${rawBook.author || "Chưa rõ tác giả"}\nThể loại: ${rawBook.category || "Bản gốc nguyên vẹn"}\n\nĐường dẫn đọc trực tiếp: ${rawBook.readUrl || "Đang kết nối..."}\n\nCuốn sách đã được nạp thành công vào Tủ Sách của bạn. Bạn có thể sử dụng Trợ lý AI Gemini để đọc, tóm tắt và phân tích tác phẩm!`,
              },
              {
                pageNumber: 2,
                chapterTitle: "Chương I: Mở đầu tác phẩm",
                content: `Chào mừng bạn đến với "${rawBook.title}". Bản gốc đã sẵn sàng để nghiên cứu và thưởng thức.\n\nNhấn vào biểu tượng Trợ lý AI ở bên phải hoặc mở công cụ học sinh để kiểm tra kiến thức và ghi chú Cornell.`,
              },
              {
                pageNumber: 3,
                chapterTitle: "Chương II: Trích đoạn nội dung",
                content: `Nội dung bản gốc trọn vẹn của tác giả ${rawBook.author}.\n\nBạn có thể đánh dấu văn bản (Highlight), thêm trích dẫn vào Nhật ký đọc sách (Journal) hoặc làm bài thi kiểm tra kiến thức có giám sát Camera AI.`,
              },
            ],
    };

    const enrichedBook = ensureBookHasReadableContent(safeBook);
    setBooks((prev) =>
      deduplicateBooks([enrichedBook, ...prev.filter((b) => b.id !== enrichedBook.id)])
    );
    handleOpenBookReader(enrichedBook);

    if (/^\d+$/.test(safeBook.id) || safeBook.readUrl) {
      fetch("/api/books/fetch-internet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gutenbergId: /^\d+$/.test(safeBook.id) ? parseInt(safeBook.id, 10) : undefined,
          url: safeBook.readUrl,
          title: safeBook.title,
          author: safeBook.author,
          category: safeBook.category,
          coverUrl: safeBook.coverUrl,
        }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.book?.pages?.length) {
            setBooks((prev) =>
              prev.map((b) => (b.id === safeBook.id ? { ...b, ...data.book } : b))
            );
            setActiveBook((current) =>
              current && current.id === safeBook.id ? { ...current, ...data.book } : current
            );
          }
        })
        .catch(() => {});
    }
  };

  const [searchTerm, setSearchTerm] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSearchAndAdd = async (customQuery?: string) => {
    const term = (customQuery !== undefined ? customQuery : searchTerm).trim();
    if (!term) return;
    setIsLoading(true);

    try {
      const res = await fetchWithTimeout(
        `https://gutendex.com/books/?search=${encodeURIComponent(term)}`,
        {},
        15000
      );
      const data = await res.json();

      if (data?.results && data.results.length > 0) {
        const item = data.results[0];
        const fullTextUrl =
          item?.formats?.["text/html"] ||
          item?.formats?.["application/epub+zip"] ||
          item?.formats?.["text/plain; charset=utf-8"] ||
          "#";

        const authorNames =
          (item?.authors ?? []).map((a: any) => a?.name).filter(Boolean).join(", ") ||
          "Chưa rõ tác giả";

        const newBook: Book = {
          id: String(item?.id ?? Date.now()),
          title: item?.title || term,
          author: authorNames,
          coverUrl: item?.formats?.["image/jpeg"] || "https://via.placeholder.com/150",
          readUrl: fullTextUrl,
          category: "Bản gốc nguyên vẹn",
          summary: `Tác giả: ${authorNames}. Số lượt tải: ${item?.download_count ?? 0}`,
          description: `Bản gốc tác phẩm "${item?.title || term}". Tác giả: ${authorNames}. Số lượt tải: ${item?.download_count ?? 0}`,
          totalPages: 100,
          currentPage: 1,
          progressPercentage: 0,
          fileType: "online",
          isUnabridged: true,
          originalSource: "Kho sách trực tuyến Gutenberg & Gutendex",
          lastReadAt: "Vừa thêm",
          pages: [
            {
              pageNumber: 1,
              chapterTitle: "Giới thiệu & Bản quyền tác phẩm",
              content: `Tác phẩm: ${item?.title || term}\nTác giả: ${authorNames}\n\nĐường dẫn đọc trực tiếp toàn văn: ${fullTextUrl}\n\nCuốn sách đã được nạp thành công vào Tủ Sách của bạn.`,
            },
          ],
        };

        handleAddBookToLibrary(newBook);
        setSearchTerm("");
      }
    } catch (error) {
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  const callGeminiAPI = async (prompt: string): Promise<string> => {
    const res = await fetchWithTimeout(
      "/api/ai/call-gemini",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      },
      15000
    );
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || "Lỗi khi gọi API Gemini");
    }
    const data = await res.json();
    return data.text || "";
  };

  const tuSach = books;
  const setTuSach = (newBooks: Book[]) => {
    setBooks(newBooks);
  };

  const handleSearchAndAddWithAI = async (bookTitle: string) => {
    if (isCatalogLocked) {
      return;
    }
    if (!bookTitle || !bookTitle.trim()) {
      return;
    }

    setIsLoading(true);
    try {
      const prompt = `Hãy soạn nội dung chi tiết, các chương chính hoặc bản phân tích toàn diện bằng tiếng Việt cho cuốn sách: "${bookTitle}". Trình bày đẹp mắt, chia rõ các phần.`;

      let aiResponse = "";
      let pages: { pageNumber: number; chapterTitle: string; content: string }[] = [];

      try {
        const synthRes = await fetchWithTimeout(
          "/api/ai/synthesize-book",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ bookTitle, prompt }),
          },
          15000
        );
        if (synthRes.ok) {
          const synthData = await synthRes.json();
          aiResponse = synthData.text || "";
          pages = synthData.pages || [];
        } else {
          aiResponse = await callGeminiAPI(prompt);
        }
      } catch (geminiError) {
        console.warn("Chuyển sang cấu trúc bài viết dự phòng (timeout 15s hoặc offline):", geminiError);
      }

      if (!pages || pages.length === 0) {
        pages = [
          {
            pageNumber: 1,
            chapterTitle: `Giới thiệu & Tổng quan: ${bookTitle}`,
            content:
              aiResponse ||
              `Nội dung chi tiết và đầy đủ cho tác phẩm ${bookTitle} được tạo tự động bởi AI.\n\nTác phẩm mang giá trị văn học và tri thức sâu sắc, dẫn dắt độc giả qua những câu chuyện và triết lý nhân văn trường tồn.`,
          },
          {
            pageNumber: 2,
            chapterTitle: `Các chương chính & Phân tích chuyên sâu`,
            content: `Phân tích tác phẩm "${bookTitle}":\n\n1. Bối cảnh lịch sử và tư tưởng chủ đạo.\n2. Diễn biến số phận nhân vật và các nút thắt kịch tính.\n3. Những giá trị nhân văn và bài học rút ra cho cuộc sống hôm nay.`,
          },
        ];
      }

      const newBook: Book = {
        id: Date.now().toString(),
        title: bookTitle,
        author: "Tổng hợp từ Trí tuệ nhân tạo AI",
        coverUrl: "https://images.unsplash.com/photo-1543002588-bfa74002ed7e?w=500",
        category: "Sách tổng hợp AI",
        summary: `Nội dung chi tiết và đầy đủ cho tác phẩm ${bookTitle} được tạo tự động bởi AI.`,
        description: `Bản tổng hợp chi tiết và toàn diện cho tác phẩm "${bookTitle}" do AI Gemini biên soạn.`,
        fileType: "online",
        totalPages: pages.length,
        currentPage: 1,
        progressPercentage: 0,
        isUnabridged: true,
        originalSource: "Trí tuệ nhân tạo AI Gemini",
        lastReadAt: "Vừa thêm",
        pages,
      };

      setTuSach([newBook, ...(tuSach ?? [])]);
      setSearchTerm("");
    } catch (error) {
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  // Khôi phục Kho sách Mặc định (Chỉ Admin)
  const handleRestoreSampleBooks = useCallback(() => {
    if (!hasAdminAccess) {
      return;
    }
    clearDeletedBookBlacklist();

    setBooks(() =>
      deduplicateBooks(INITIAL_BOOKS.map((b) => ensureBookHasReadableContent(b)))
    );

    getAdminAuthHeaders()
      .then((adminHeaders) =>
        fetch("/api/khkt/default-catalog/reset", {
          method: "POST",
          headers: {
            ...adminHeaders,
          },
        })
      )
      .catch(() => {});
  }, [hasAdminAccess, getAdminAuthHeaders]);

  // Xóa vĩnh viễn sách khỏi toàn bộ hệ thống (Chỉ Admin)
  const handleDeleteBook = async (bookId: string) => {
    if (!hasAdminAccess) {
      return;
    }
    const targetBook = books.find((b) => b.id === bookId);
    const targetTitle = targetBook?.title;

    addBookToDeletedBlacklist(bookId, targetTitle);

    setBooks((prev) => filterOutDeletedBooks(prev.filter((b) => b.id !== bookId)));

    if (activeBook?.id === bookId) {
      setActiveBook(null);
    }

    try {
      await deleteBookBothLayers(bookId, targetTitle);
    } catch (e) {
      console.warn("Lỗi xóa sách khỏi lưu trữ cục bộ:", e);
    }

    try {
      const adminHeaders = await getAdminAuthHeaders();
      await fetch(`/api/khkt/default-catalog/${encodeURIComponent(bookId)}`, {
        method: "DELETE",
        headers: {
          ...adminHeaders,
        },
      });
    } catch {}
  };

  // Save quote to journal
  const handleSaveToJournal = (quote: string, note?: string) => {
    const newEntry: JournalEntry = {
      id: `j-${Date.now()}`,
      bookId: activeBook?.id || "general",
      bookTitle: activeBook?.title || "Sách đọc",
      author: activeBook?.author || "Tác giả",
      quote,
      note: note || "",
      createdAt: new Date().toLocaleDateString("vi-VN"),
    };
    setJournalEntries((prev) => [newEntry, ...prev]);
  };

  const persistStatsImmediate = useCallback((_nextStats: ReadingStats) => {
    // No-op: Firestore is the single source of truth; do not persist totalMinutes in localStorage
  }, []);

  const showReadingSessionToastMessage = useCallback(
    (minutesAdded: number, pagesAdded: number, currentStreakVal: number) => {
      if (minutesAdded <= 0 && pagesAdded <= 0) return;
      if (readingSessionToastTimeoutRef.current) {
        window.clearTimeout(readingSessionToastTimeoutRef.current);
      }
      setReadingSessionToast(
        `Đã cộng +${minutesAdded} phút, +${pagesAdded} trang & duy trì chuỗi ${Math.max(
          1,
          currentStreakVal
        )} ngày đọc sách!`
      );
      readingSessionToastTimeoutRef.current = window.setTimeout(() => {
        setReadingSessionToast(null);
      }, 5000);
    },
    []
  );

  const promptAccountIdentificationRequired = useCallback(() => {
    if (readingSessionToastTimeoutRef.current) {
      window.clearTimeout(readingSessionToastTimeoutRef.current);
    }
    setReadingSessionToast(
      "Vui lòng đăng nhập hoặc định danh hồ sơ học sinh KHKT (Email / CCCD) để lưu thời gian đọc lên hệ thống!"
    );
    readingSessionToastTimeoutRef.current = window.setTimeout(() => {
      setReadingSessionToast(null);
    }, 6000);
    openLoginModal();
  }, [openLoginModal]);

  const showCloudSaveResultToast = useCallback((message: string, isError = false) => {
    if (readingSessionToastTimeoutRef.current) {
      window.clearTimeout(readingSessionToastTimeoutRef.current);
    }
    setReadingSessionToast(message);
    readingSessionToastTimeoutRef.current = window.setTimeout(
      () => {
        setReadingSessionToast(null);
      },
      isError ? 8000 : 5500
    );
  }, []);

  // Bản đồ theo dõi số phút ĐÃ GHI THẬT lên Cloud Firestore cho từng mã phiên đọc (chống cộng kép nhưng không chặn phút lẻ)
  const cloudCreditedMinutesBySessionRef = useRef<Map<string, number>>(new Map());
  const cloudCreditedPagesBySessionRef = useRef<Map<string, number>>(new Map());
  const localCreditedBySessionRef = useRef<Map<string, { minutes: number; pages: number }>>(new Map());

  const flushPendingReadingBatchToFirestore = useCallback(
    (
      _reason:
        | "interval_5m"
        | "finalize"
        | "visibility_hidden"
        | "pagehide"
        | "close_reader"
        | "session_switch",
      _forceWriteSessionRecord = false
    ) => {
      // Các trình đọc hiện tự gom theo chu kỳ 5 phút qua creditedMinutesRef và gọi trực tiếp handleRecordReadingSession khi xả/kết thúc.
    },
    []
  );

  // Add manual journal entry
  const handleAddJournalEntry = (entry: Omit<JournalEntry, "id" | "createdAt">) => {
    const cleanInputEmail = (user?.email || myRegistration?.email || "").toLowerCase().trim();
    const cleanInputCccd = String(myRegistration?.cccdNumber || myKhktCccd || "")
      .replace(/\D+/g, "")
      .trim();
    const matchedReg =
      myRegistration ||
      khktRegistrations.find((r) => {
        const rCccd = String(r.cccdNumber || "").replace(/\D+/g, "").trim();
        const rEmail = String(r.email || "").toLowerCase().trim();
        return (
          (cleanInputCccd && rCccd === cleanInputCccd) ||
          (cleanInputEmail && rEmail === cleanInputEmail) ||
          (user?.uid && user.role !== "guest" && r.uid === user.uid)
        );
      }) ||
      null;

    const resolvedEmail = (
      cleanInputEmail ||
      (matchedReg?.email || "").toLowerCase().trim()
    ).trim();
    const resolvedCccd = (
      cleanInputCccd ||
      String(matchedReg?.cccdNumber || "").replace(/\D+/g, "").trim()
    ).trim();
    const resolvedName =
      matchedReg?.studentName || myRegistration?.studentName || user?.name || "Độc giả READ+";
    const resolvedClass = matchedReg?.className || myRegistration?.className || "";
    const resolvedSchool = matchedReg?.schoolCode || myRegistration?.schoolCode || "";

    const activeUid =
      canonicalAccountId ||
      resolveStudentDocId({
        uid: user?.role !== "guest" ? user?.uid : "",
        email: resolvedEmail,
        cccdNumber: resolvedCccd,
        registrationId: matchedReg?.id || myKhktRegistrationId || "",
        studentName: resolvedName,
        registrations: khktRegistrations,
      });
    if (!activeUid || isPlaceholderOrGuestUid(activeUid)) {
      promptAccountIdentificationRequired();
      return;
    }

    let formattedDate = new Date().toLocaleDateString("vi-VN");
    if (entry.readingDate && /^\d{4}-\d{2}-\d{2}$/.test(entry.readingDate)) {
      const [y, m, d] = entry.readingDate.split("-");
      formattedDate = `${d}/${m}/${y}`;
    }
    const newEntry: JournalEntry = {
      ...entry,
      id: `j-${Date.now()}`,
      createdAt: formattedDate,
    };
    unmarkJournalDeleted(activeUid, newEntry.id);
    setJournalEntries((prev) => {
      const next = [newEntry, ...prev];
      safeSetLocalStorage(`${STORAGE_KEY_JOURNAL}_${activeUid}`, JSON.stringify(next));
      return next;
    });

    // Đồng bộ trực tiếp bài Nhật ký Đọc (Form 4 câu hỏi KHKT) lên bảng `reading_journals` để Admin luôn nhận được ngay trong mục Quản lý Nhật ký Đọc sách
    const journalDateKey = getVietnamDateKey(entry.readingDate || new Date());
    const composedContent = [
      entry.contentRead || entry.sectionRead ? `Phần đã đọc: ${entry.contentRead || entry.sectionRead}` : "",
      entry.lessonLearned || entry.note ? `Bài học rút ra: ${entry.lessonLearned || entry.note}` : "",
      entry.continueDesire || entry.nextPlan ? `Dự định tiếp theo: ${entry.continueDesire || entry.nextPlan}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    saveStudentReadingJournal({
      id: `rj_${newEntry.id}`,
      userId: activeUid,
      userName: resolvedName,
      userEmail: resolvedEmail,
      userClass: resolvedClass,
      cccdNumber: resolvedCccd,
      bookTitle: entry.bookTitle || "Sách tự chọn",
      title: entry.sectionRead || entry.contentRead || `Nhật ký đọc: ${entry.bookTitle || "Sách"}`,
      content: composedContent || entry.note || entry.quote || "Hoàn thành phiên đọc sách",
      favoriteQuote: entry.impressiveDetail || entry.quote || "",
      mood: "inspired",
      dateKey: journalDateKey,
      readingMinutes: Math.max(0, Math.round(Number(entry.readingMinutes) || 0)),
    })
      .then((saved) => {
        if (!saved.syncedToCloud) {
          emitFirestoreSyncStatus({
            status: "error",
            message: `Nhật ký đã lưu tạm trên máy và sẽ tự đồng bộ khi có mạng (${saved.cloudError || "lỗi kết nối"})`,
            timestamp: new Date().toLocaleTimeString("vi-VN"),
            docId: activeUid,
          });
        }
      })
      .catch((err) => {
        console.warn("[App] Không thể đồng bộ nhật ký KHKT sang reading_journals:", err);
      });

    const entryMinutes = Math.min(
      90,
      Math.max(0, Math.round(Number(entry.readingMinutes) || 0))
    );
    const entryPages =
      entry.fromPage && entry.toPage && entry.toPage >= entry.fromPage
        ? entry.toPage - entry.fromPage + 1
        : entryMinutes > 0
        ? Math.max(1, Math.round(entryMinutes * 0.8))
        : 0;

    if (entryMinutes > 0 || entryPages > 0) {
      const todayIso = getVietnamDateKey(entry.readingDate || new Date());
      const journalSessionId = `rs-journal-${newEntry.id}`;
      const { nextStats: previewJournalStats } = applyReadingSessionToStats(
        statsRef.current,
        entryMinutes,
        entryPages,
        entryMinutes * 60,
        todayIso
      );
      setStats((prev) =>
        applyReadingSessionToStats(
          prev,
          entryMinutes,
          entryPages,
          entryMinutes * 60,
          todayIso
        ).nextStats
      );

      showReadingSessionToastMessage(
        entryMinutes,
        entryPages,
        previewJournalStats.currentStreak
      );

      recordGlobalReadingSession({
        id: journalSessionId,
        uid: activeUid,
        userEmail: resolvedEmail,
        userName: resolvedName,
        cccdNumber: resolvedCccd,
        studentClass: resolvedClass,
        dateIso: todayIso,
        minutes: entryMinutes,
        pagesRead: entryPages,
        bookId: entry.bookId,
        bookTitle: entry.bookTitle || "Sách nhật ký",
        author: entry.author || "Tác giả",
        source: "journal",
        verificationScore: entry.verificationScore,
      }).then((result) => {
        emitFirestoreSyncStatus({
          status: result.ok ? "success" : "error",
          message: result.ok ? `Đã đồng bộ +${result.minutes} phút (${todayIso})` : result.errorMessage || "Không thể lưu phiên đọc.",
          timestamp: new Date().toLocaleTimeString("vi-VN"),
          docId: activeUid,
        });
      });
    }
  };

  // Delete journal entry
  const handleDeleteJournalEntry = (id: string) => {
    const activeUid =
      canonicalAccountId && !isPlaceholderOrGuestUid(canonicalAccountId)
        ? canonicalAccountId
        : "";
    if (activeUid) {
      markJournalDeleted(activeUid, id);
    }
    setJournalEntries((prev) => {
      const next = prev.filter((item) => item.id !== id);
      if (activeUid) {
        safeSetLocalStorage(`${STORAGE_KEY_JOURNAL}_${activeUid}`, JSON.stringify(next));
      }
      return next;
    });
    void deleteStudentReadingJournal(`rj_${id}`, activeUid || undefined);
  };

  // Complete challenge
  const handleCompleteChallenge = (id: string) => {
    setChallenges((prev) =>
      prev.map((c) => (c.id === id ? { ...c, completed: true } : c))
    );
  };

  // Memoized reading time handlers to prevent re-render loops
  const handleReadingTimeChange = useCallback((minutes: number) => {
    const todayStr = getLocalTodayDateStr();
    const safeMinutes = Math.max(0, Math.round(Number(minutes) || 0));
    setStats((prev) => {
      if (prev.totalMinutesToday === safeMinutes) return prev;
      const diff = Math.max(0, safeMinutes - (Number(prev.totalMinutesToday) || 0));
      const prevHistEntry = prev.readingHistoryByDate?.[todayStr] || { minutes: 0, pages: 0 };
      const nextTodayHistMins = Math.max(Number(prevHistEntry.minutes) || 0, safeMinutes);
      return {
        ...prev,
        totalMinutesToday: safeMinutes,
        totalMinutesWeek: (prev.totalMinutesWeek ?? 0) + diff,
        dailyHistory: {
          ...(prev.dailyHistory || {}),
          [todayStr]: Math.max(Number(prev.dailyHistory?.[todayStr]) || 0, safeMinutes),
        },
        readingHistoryByDate: {
          ...(prev.readingHistoryByDate || {}),
          [todayStr]: {
            minutes: nextTodayHistMins,
            pages: Number(prevHistEntry.pages) || 0,
          },
        },
      };
    });
  }, []);

  const handleAddReadingMinutes = useCallback(
    (mins: number) => {
      const cleanInputEmail = (user?.email || myRegistration?.email || "").toLowerCase().trim();
      const cleanInputCccd = String(myRegistration?.cccdNumber || myKhktCccd || "")
        .replace(/\D+/g, "")
        .trim();
      const matchedReg =
        myRegistration ||
        khktRegistrations.find((r) => {
          const rCccd = String(r.cccdNumber || "").replace(/\D+/g, "").trim();
          const rEmail = String(r.email || "").toLowerCase().trim();
          return (
            (cleanInputCccd && rCccd === cleanInputCccd) ||
            (cleanInputEmail && rEmail === cleanInputEmail) ||
            (user?.uid && user.role !== "guest" && r.uid === user.uid)
          );
        }) ||
        null;

      const resolvedEmail = (
        cleanInputEmail ||
        (matchedReg?.email || "").toLowerCase().trim()
      ).trim();
      const resolvedCccd = (
        cleanInputCccd ||
        String(matchedReg?.cccdNumber || "").replace(/\D+/g, "").trim()
      ).trim();
      const resolvedName =
        matchedReg?.studentName || myRegistration?.studentName || user?.name || "Độc giả READ+";
      const resolvedClass = matchedReg?.className || myRegistration?.className || "";
      const resolvedSchool = matchedReg?.schoolCode || myRegistration?.schoolCode || "";

      const activeUid =
        canonicalAccountId ||
        (user?.uid && user.role !== "guest" && matchedReg?.status !== "approved"
          ? user.uid
          : resolveStudentDocId({
              uid: user?.role !== "guest" ? user?.uid : "",
              email: resolvedEmail,
              cccdNumber: resolvedCccd,
              registrationId: matchedReg?.id || myKhktRegistrationId || "",
              studentName: resolvedName,
              registrations: khktRegistrations,
            }));
      if (!activeUid || isPlaceholderOrGuestUid(activeUid)) {
        promptAccountIdentificationRequired();
        return;
      }

      const safeMins = Math.min(90, Math.max(0, Math.round(mins)));
      if (safeMins <= 0) return;
      const todayIso = getVietnamDateKey();
      const estimatedPages = Math.max(1, Math.round(safeMins * 0.7));
      const manualSessionId = `rs-manual-${normalizeAccountStorageId(activeUid)}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      const { nextStats: previewManualStats } = applyReadingSessionToStats(
        statsRef.current,
        safeMins,
        estimatedPages,
        safeMins * 60,
        todayIso
      );

      setStats((prev) =>
        applyReadingSessionToStats(
          prev,
          safeMins,
          estimatedPages,
          safeMins * 60,
          todayIso
        ).nextStats
      );

      showReadingSessionToastMessage(
        safeMins,
        estimatedPages,
        previewManualStats.currentStreak
      );

      recordGlobalReadingSession({
        id: manualSessionId,
        uid: activeUid,
        userEmail: resolvedEmail,
        userName: resolvedName,
        cccdNumber: resolvedCccd,
        studentClass: resolvedClass,
        dateIso: todayIso,
        minutes: safeMins,
        pagesRead: estimatedPages,
        bookId: activeBook?.id,
        bookTitle: activeBook?.title || "Đọc sách trực tuyến trên READ+",
        author: activeBook?.author || "Thư viện READ+",
        source: "ebook_timer",
      }).then((result) => {
        emitFirestoreSyncStatus({
          status: result.ok ? "success" : "error",
          message: result.ok ? `Đã đồng bộ +${result.minutes} phút (${todayIso})` : result.errorMessage || "Không thể lưu phiên đọc.",
          timestamp: new Date().toLocaleTimeString("vi-VN"),
          docId: activeUid,
        });
      });
    },
    [
      canonicalAccountId,
      user?.uid,
      user?.role,
      user?.email,
      user?.name,
      myRegistration,
      myKhktCccd,
      myKhktRegistrationId,
      khktRegistrations,
      activeBook?.id,
      activeBook?.title,
      activeBook?.author,
      promptAccountIdentificationRequired,
      showReadingSessionToastMessage,
    ]
  );

  const handleRecordReadingSession = useCallback(
    async (
      minutesAdded: number,
      pagesAdded: number,
      bookInfo?: {
        id?: string;
        title?: string;
        author?: string;
        sessionId?: string;
        readingDate?: string;
        silent?: boolean;
        finalizeOnly?: boolean;
        deltaMinutes?: number;
        sessionTotalMinutes?: number;
      },
      secondsAdded?: number,
      recoveredStreakDays?: number
    ): Promise<ReadingSessionSaveResult> => {
      activeReaderOpenedAtRef.current = null;

      // 1. Tra cứu hồ sơ học sinh KHKT khớp Email hoặc CCCD trước khi resolve activeUid
      const cleanInputEmail = (user?.email || myRegistration?.email || "").toLowerCase().trim();
      const cleanInputCccd = String(myRegistration?.cccdNumber || myKhktCccd || "")
        .replace(/\D+/g, "")
        .trim();
      const matchedReg =
        myRegistration ||
        khktRegistrations.find((r) => {
          const rCccd = String(r.cccdNumber || "").replace(/\D+/g, "").trim();
          const rEmail = String(r.email || "").toLowerCase().trim();
          return (
            (cleanInputCccd && rCccd === cleanInputCccd) ||
            (cleanInputEmail && rEmail === cleanInputEmail) ||
            (user?.uid && user.role !== "guest" && r.uid === user.uid)
          );
        }) ||
        null;

      const resolvedEmail = (
        cleanInputEmail ||
        (matchedReg?.email || "").toLowerCase().trim()
      ).trim();
      const resolvedCccd = (
        cleanInputCccd ||
        String(matchedReg?.cccdNumber || "").replace(/\D+/g, "").trim()
      ).trim();
      const resolvedName =
        matchedReg?.studentName || myRegistration?.studentName || user?.name || "Độc giả READ+";
      const resolvedClass = matchedReg?.className || myRegistration?.className || "";
      const resolvedSchool = matchedReg?.schoolCode || myRegistration?.schoolCode || "";

      const activeUid =
        canonicalAccountId ||
        (user?.uid && user.role !== "guest" && matchedReg?.status !== "approved"
          ? user.uid
          : resolveStudentDocId({
              uid: user?.role !== "guest" ? user?.uid : "",
              email: resolvedEmail,
              cccdNumber: resolvedCccd,
              registrationId: matchedReg?.id || myKhktRegistrationId || "",
              studentName: resolvedName,
              registrations: khktRegistrations,
            }));
      if (!activeUid || isPlaceholderOrGuestUid(activeUid)) {
        const authErrMsg =
          "Chưa định danh tài khoản (Vui lòng đăng nhập hoặc nhập Email/CCCD KHKT)";
        emitFirestoreSyncStatus({
          status: "error",
          message: `LỖI LƯU CLOUD: ${authErrMsg}`,
          timestamp: new Date().toLocaleTimeString("vi-VN"),
        });
        if (!bookInfo?.silent) {
          promptAccountIdentificationRequired();
        }
        return {
          ok: false,
          sessionId: String(bookInfo?.sessionId || ""),
          minutes: 0,
          deltaMinutes: 0,
          errorMessage: authErrMsg,
        };
      }

      const rawSeconds = Math.max(0, Math.round(Number(secondsAdded) || 0));
      const computedMinFromSec = rawSeconds >= 60 ? Math.floor(rawSeconds / 60) : 0;
      const explicitSessionTotal =
        typeof bookInfo?.sessionTotalMinutes === "number" &&
        Number.isFinite(bookInfo.sessionTotalMinutes)
          ? Math.round(bookInfo.sessionTotalMinutes)
          : 0;
      const rawMinutesInput = Math.max(
        explicitSessionTotal,
        rawSeconds > 0 ? computedMinFromSec : Math.max(0, Math.round(Number(minutesAdded) || 0))
      );

      // Giới hạn tối đa mỗi phiên đọc hợp lệ là 90 phút
      const sessionTotalMinutes =
        rawMinutesInput > 0 ? Math.max(1, Math.min(90, rawMinutesInput)) : 0;
      const safePages = Math.max(
        sessionTotalMinutes > 0 ? 1 : 0,
        Math.min(250, Math.round(Number(pagesAdded) || 0))
      );
      const safeRecoveredStreak = Math.max(0, Math.round(Number(recoveredStreakDays) || 0));
      if (sessionTotalMinutes <= 0 && safeRecoveredStreak <= 0) {
        return {
          ok: false,
          sessionId: String(bookInfo?.sessionId || ""),
          minutes: 0,
          deltaMinutes: 0,
          errorMessage: "Thời lượng đọc chưa đủ 1 phút.",
        };
      }

      // Luôn dùng múi giờ Việt Nam Asia/Ho_Chi_Minh (UTC+7)
      const nowMs = Date.now();
      const todayIso = getVietnamDateKey(new Date(nowMs));

      const explicitSessionId = bookInfo?.sessionId ? String(bookInfo.sessionId).trim() : "";
      const isSilentAutoCheckpoint = Boolean(bookInfo?.silent);
      const effectiveSessionId =
        explicitSessionId ||
        `rs-${normalizeAccountStorageId(activeUid)}-${nowMs}-${Math.random().toString(36).slice(2, 7)}`;

      const readingDate = getStoredReadingSessionDate(activeUid, effectiveSessionId) ||
        getVietnamDateKey(bookInfo?.readingDate, "") || todayIso;
      const resolvedBookId = String(bookInfo?.id || activeBook?.id || "").trim();
      const resolvedBookTitle = String(
        bookInfo?.title || activeBook?.title || "Phiên đọc sách trực tuyến"
      ).trim();
      const resolvedBookAuthor = String(
        bookInfo?.author || activeBook?.author || "Thư viện READ+"
      ).trim();

      // Tính số phút lẻ chưa đẩy lên Cloud cho mã phiên này (dựa trên cloudCreditedMinutesBySessionRef thực tế đã ghi thành công)
      const alreadyCloudCreditedMins =
        cloudCreditedMinutesBySessionRef.current.get(effectiveSessionId) || 0;
      const alreadyCloudCreditedPages =
        cloudCreditedPagesBySessionRef.current.get(effectiveSessionId) || 0;

      const maxRemainingCloudDelta = Math.max(0, sessionTotalMinutes - alreadyCloudCreditedMins);
      const requestedDelta =
        typeof bookInfo?.deltaMinutes === "number" && Number.isFinite(bookInfo.deltaMinutes)
          ? Math.max(0, Math.round(bookInfo.deltaMinutes))
          : maxRemainingCloudDelta;

      // Luôn bảo đảm không bao giờ cộng kép vượt quá tổng số phút thực đọc của phiên
      const deltaMinutes = Math.min(90, Math.min(requestedDelta, maxRemainingCloudDelta));
      const deltaPages = Math.max(0, safePages - alreadyCloudCreditedPages);
      const localCreditKey = `${activeUid}:${effectiveSessionId}`;
      const localCredit = localCreditedBySessionRef.current.get(localCreditKey) || { minutes: 0, pages: 0 };
      const localDeltaMinutes = Math.max(0, sessionTotalMinutes - localCredit.minutes);
      const localDeltaPages = Math.max(0, safePages - localCredit.pages);
      localCreditedBySessionRef.current.set(localCreditKey, {
        minutes: Math.max(localCredit.minutes, sessionTotalMinutes),
        pages: Math.max(localCredit.pages, safePages),
      });

      // Tính sẵn streak ước lượng mới nhất từ statsRef để đính kèm trong CÙNG 1 lệnh setDoc
      const prevStatsSnapshot = statsRef.current;
      const prevSnapshotLastDate = (
        prevStatsSnapshot?.lastReadDate ||
        prevStatsSnapshot?.lastSessionDate ||
        ""
      ).trim();
      const prevSnapshotMinutesToday =
        prevSnapshotLastDate === todayIso
          ? Number(prevStatsSnapshot?.totalMinutesToday) || 0
          : Math.max(
              Number(prevStatsSnapshot?.readingHistoryByDate?.[todayIso]?.minutes) || 0,
              Number(prevStatsSnapshot?.dailyHistory?.[todayIso]) || 0
            );
      const prevSnapshotMinutesForDate =
        readingDate === todayIso
          ? prevSnapshotMinutesToday
          : Math.max(
              Number(prevStatsSnapshot?.readingHistoryByDate?.[readingDate]?.minutes) || 0,
              Number(prevStatsSnapshot?.dailyHistory?.[readingDate]) || 0
            );
      const projectedTargetDateMinutes = Math.max(
        prevSnapshotMinutesForDate + localDeltaMinutes,
        sessionTotalMinutes
      );
      const projectedTodayMinutes =
        readingDate === todayIso
          ? projectedTargetDateMinutes
          : prevSnapshotMinutesToday;
      const estimatedDailyHistory: Record<string, number> = {
        ...(prevStatsSnapshot?.dailyHistory || {}),
        [readingDate]: projectedTargetDateMinutes,
      };
      const estimatedQualifiedDates = Array.from(
        new Set([
          ...(prevStatsSnapshot?.activeDates || []).filter((k) => {
            const m = estimatedDailyHistory[k];
            return m === undefined || Number(m) >= minStreakMinutesForDate(k);
          }),
          ...Object.keys(estimatedDailyHistory).filter(
            (k) => (Number(estimatedDailyHistory[k]) || 0) >= minStreakMinutesForDate(k)
          ),
        ])
      );
      const estimatedFloorStreak = sessionStreakFloor(
        Number(prevStatsSnapshot?.currentStreak) || 0,
        prevSnapshotLastDate,
        readingDate,
        todayIso,
        projectedTargetDateMinutes,
        new Set(prevStatsSnapshot?.bridgedOutageDates || [])
      );
      const estimatedComputedStreak = calculateStreak({
        activeDateKeys: estimatedQualifiedDates,
        dailyHistory: estimatedDailyHistory,
        todayKey: todayIso,
        lastReadDate: prevSnapshotLastDate || null,
        bridgedOutageDates: prevStatsSnapshot?.bridgedOutageDates,
        manualStreakBase: prevStatsSnapshot?.manualStreakBase || null,
        adminOverride: prevStatsSnapshot?.adminOverride || null,
      });
      const estimatedNextStreak = Math.max(
        safeRecoveredStreak,
        estimatedFloorStreak,
        estimatedComputedStreak
      );
      const estimatedNextLongestStreak = Math.max(
        estimatedNextStreak,
        Number(prevStatsSnapshot?.longestStreak) || 0
      );
      const projectedLastReadDate =
        projectedTargetDateMinutes >= minStreakMinutesForDate(readingDate)
          ? prevSnapshotLastDate > readingDate
            ? prevSnapshotLastDate
            : readingDate
          : prevSnapshotLastDate;

      // Lưu bản sao cục bộ trước để hiển thị ngay lập tức
      if (sessionTotalMinutes > 0) {
        upsertReadingSessionById({
          sessionId: effectiveSessionId,
          userId: activeUid,
          userName: resolvedName,
          userEmail: resolvedEmail,
          studentClass: resolvedClass,
          dateStr: readingDate,
          elapsedSeconds:
            rawSeconds > 0 ? Math.min(5400, rawSeconds) : sessionTotalMinutes * 60,
          sessionPages: safePages,
          bookId: resolvedBookId,
          bookTitle: resolvedBookTitle,
          bookAuthor: resolvedBookAuthor,
        });

        const creditedRes = markSessionMinutesCredited(
          effectiveSessionId,
          sessionTotalMinutes,
          safePages
        );
        const currentTimerState = loadReadingTimerState(activeUid);
        if (currentTimerState && currentTimerState.sessionId === effectiveSessionId) {
          saveReadingTimerState(
            {
              ...currentTimerState,
              pendingSeconds: 0,
              lastSavedTimestamp: creditedRes.lastSavedTimestamp,
            },
            false
          );
        }
      }

      // Cập nhật React state hiển thị tức thời theo deltaMinutes
      let updatedStreakVal = estimatedNextStreak;
      let latestTodayTotalMinutes = projectedTodayMinutes;

      setStats((prev) => {
        if (readingDate !== todayIso) {
          const { nextStats } = applyReadingSessionToStats(prev, localDeltaMinutes, localDeltaPages, 0, readingDate);
          updatedStreakVal = nextStats.currentStreak;
          latestTodayTotalMinutes = nextStats.totalMinutesToday;
          return nextStats;
        }
        const savedLastDate = (prev.lastReadDate || prev.lastSessionDate || "").trim();
        const isSameDay = savedLastDate === todayIso;
        const prevCurrentStreak = Math.max(0, Number(prev.currentStreak) || 0);
        const prevLongestStreak = Math.max(0, Number(prev.longestStreak) || 0);

        const prevMinutesToday = isSameDay
          ? Number(prev.totalMinutesToday) || 0
          : Math.max(
              Number(prev.readingHistoryByDate?.[todayIso]?.minutes) || 0,
              Number(prev.dailyHistory?.[todayIso]) || 0
            );
        const prevPagesToday = isSameDay
          ? Number(prev.totalPagesToday) || 0
          : Number(prev.readingHistoryByDate?.[todayIso]?.pages) || 0;

        const nextMinutesToday = Math.max(
          prevMinutesToday + localDeltaMinutes,
          sessionTotalMinutes
        );
        const nextSecondsToday = Math.max(
          rawSeconds > 0 ? Math.min(5400, rawSeconds) : sessionTotalMinutes * 60,
          nextMinutesToday * 60
        );
        const nextPagesToday = Math.max(prevPagesToday + localDeltaPages, safePages);

        const updatedHistory = {
          ...(prev.readingHistoryByDate || {}),
          [todayIso]: {
            minutes: nextMinutesToday,
            pages: nextPagesToday,
          },
        };
        const updatedDailyHistory: Record<string, number> = {
          ...(prev.dailyHistory || {}),
          [todayIso]: nextMinutesToday,
        };

        const bridgedSet = new Set<string>(
          Array.isArray(prev.bridgedOutageDates) ? prev.bridgedOutageDates : []
        );
        let nextStreak = prevCurrentStreak;
        if (safeRecoveredStreak > 0) {
          nextStreak = Math.max(prevCurrentStreak, safeRecoveredStreak);
        } else if (sessionTotalMinutes > 0) {
          const activeDatesFromHistory = Object.keys(updatedDailyHistory).filter(
            (dKey) =>
              Math.max(
                Number(updatedDailyHistory[dKey]) || 0,
                Number(updatedHistory[dKey]?.minutes) || 0
              ) >= minStreakMinutesForDate(dKey)
          );
          const computedStreak = calculateStreak({
            activeDateKeys: [
              ...(prev.activeDates || []).filter((dKey) => {
                const m = updatedDailyHistory[dKey] ?? updatedHistory[dKey]?.minutes;
                return m === undefined || Number(m) >= minStreakMinutesForDate(dKey);
              }),
              ...activeDatesFromHistory,
            ],
            dailyHistory: updatedDailyHistory,
            todayKey: todayIso,
            lastReadDate: savedLastDate || null,
            bridgedOutageDates: prev.bridgedOutageDates,
            manualStreakBase: prev.manualStreakBase || null,
            adminOverride: prev.adminOverride || null,
          });
          nextStreak = Math.max(
            computedStreak,
            sessionStreakFloor(
              prevCurrentStreak,
              savedLastDate,
              todayIso,
              todayIso,
              nextMinutesToday,
              bridgedSet
            )
          );
        } else {
          nextStreak = preserveUnbrokenStreak(
            prevCurrentStreak,
            savedLastDate,
            todayIso,
            bridgedSet
          );
        }
        const nextLongestStreak = Math.max(prevLongestStreak, nextStreak);
        const nextLastReadDate =
          nextMinutesToday >= MIN_STREAK_MINUTES_PER_DAY
            ? savedLastDate > todayIso
              ? savedLastDate
              : todayIso
            : savedLastDate;

        const prevTotalMinutes = Math.max(
          Number(prev.totalMinutes) || 0,
          Number(prev.totalMinutesRead) || 0,
          Number(prev.totalMinutesWeek) || 0
        );
        const prevTotalPages = Math.max(
          Number(prev.totalPagesRead) || 0,
          Number(prev.totalPagesWeek) || 0
        );

        const nextTotalMinutes = Math.max(
          prevTotalMinutes + localDeltaMinutes,
          nextMinutesToday
        );
        const nextTotalPages = Math.max(prevTotalPages + localDeltaPages, nextPagesToday);

        const priorWeekMinutes = getStoredVietnamWeekMinutes(
          prev.totalMinutesWeek, savedLastDate, getVietnamWeekDays()[0].dateStr, todayIso
        );
        const nextStats: ReadingStats = sanitizeReadingStatsObject({
          ...prev,
          totalMinutesWeek: priorWeekMinutes,
          totalMinutes: nextTotalMinutes,
          totalMinutesRead: nextTotalMinutes,
          totalMinutesToday: nextMinutesToday,
          totalSecondsToday: nextSecondsToday,
          totalPagesToday: nextPagesToday,
          totalPagesWeek: nextTotalPages,
          totalPagesRead: nextTotalPages,
          currentStreak: nextStreak,
          streak: nextStreak,
          longestStreak: nextLongestStreak,
          lastReadDate: nextLastReadDate,
          lastSessionDate: nextLastReadDate,
          dailyHistory: updatedDailyHistory,
          readingHistoryByDate: updatedHistory,
        });

        updatedStreakVal = nextStats.currentStreak;
        latestTodayTotalMinutes = nextStats.totalMinutesToday;
        return nextStats;
      });

      setChallenges((prev) =>
        prev.map((c) => {
          if (c.id === "c-1") {
            const nextCurrent = Math.min(
              c.target,
              Math.max(c.current || 0, latestTodayTotalMinutes)
            );
            return {
              ...c,
              current: nextCurrent,
              completed: c.completed || nextCurrent >= c.target,
            };
          }
          if (c.id === "c-2") {
            const nextStreakCur = Math.min(
              c.target,
              Math.max(c.current || 0, updatedStreakVal)
            );
            return {
              ...c,
              current: nextStreakCur,
              completed: c.completed || nextStreakCur >= c.target,
            };
          }
          return c;
        })
      );

      // 2. GHI THẬT LÊN MÁY CHỦ CLOUD SQL
      emitFirestoreSyncStatus({
        status: "syncing",
        message: `Đang lưu ${sessionTotalMinutes} phút lên máy chủ...`,
        timestamp: new Date().toLocaleTimeString("vi-VN"),
        docId: activeUid,
        deltaMinutes,
      });

      try {
        // A. Ghi cộng dồn vào hồ sơ người dùng (nếu có deltaMinutes > 0 hoặc deltaPages > 0)
        if (deltaMinutes > 0 || deltaPages > 0) {
          const rawUserPayload: Record<string, any> = {
            id: activeUid,
            uid: activeUid,
            creditSessionId: effectiveSessionId,
            sessionTotalMinutes,
            sessionTotalPages: safePages,
            deltaDateKey: readingDate,
            bookId: resolvedBookId,
            bookTitle: resolvedBookTitle,
            author: resolvedBookAuthor,
            name: resolvedName || "Độc giả READ+",
            email: resolvedEmail || "",
            userEmail: resolvedEmail || "",
            cccdNumber: resolvedCccd || "",
            className: resolvedClass || "",
            school: resolvedSchool || "",
            ...(projectedLastReadDate ? { lastReadDate: projectedLastReadDate } : {}),
            streak: estimatedNextStreak,
            currentStreak: estimatedNextStreak,
            readingStreak: estimatedNextStreak,
            longestStreak: estimatedNextLongestStreak,
            updatedAt: new Date(nowMs).toISOString(),
          };
          if (deltaMinutes > 0) {
            rawUserPayload.deltaMinutes = deltaMinutes;
            rawUserPayload.deltaDateKey = readingDate;
          }
          if (deltaPages > 0) {
            rawUserPayload.deltaPages = deltaPages;
          }

          const cleanUserPayload = stripUndefined(rawUserPayload);
          const savedUser = await sqlApiClient.upsertUser(activeUid, cleanUserPayload);

          if (savedUser && typeof savedUser === "object") {
            const serverTotalMinutes = Math.max(0, Math.round(Number(savedUser.totalMinutes) || 0));
            const serverTotalPages = Math.max(0, Math.round(Number(savedUser.totalPages) || 0));
            const serverStreak = Math.max(0, Math.round(Number(savedUser.readingStreak) || 0));
            const serverLongest = Math.max(serverStreak, Math.round(Number(savedUser.longestStreak) || 0));
            const serverLastReadDate = getVietnamDateKey(
              String(savedUser.lastReadDate || ""),
              ""
            );
            const serverDailyHistory: Record<string, number> =
              savedUser.dailyHistory &&
              typeof savedUser.dailyHistory === "object" &&
              !Array.isArray(savedUser.dailyHistory)
                ? savedUser.dailyHistory
                : {};
            const serverTargetDateMinutes = Math.max(
              0,
              Math.round(Number(serverDailyHistory[readingDate]) || 0)
            );
            const serverTodayMinutes = Math.max(
              0,
              Math.round(Number(serverDailyHistory[todayIso]) || 0)
            );

            setStats((prev) => {
              const prevStreak = Math.max(0, Number(prev.currentStreak) || 0);
              const prevTotal = Math.max(0, Number(prev.totalMinutes) || 0);
              const prevPages = Math.max(0, Number(prev.totalPagesRead) || 0);
              const prevToday = Math.max(0, Number(prev.totalMinutesToday) || 0);
              const prevTargetDaily = Math.max(0, Number(prev.dailyHistory?.[readingDate]) || 0);
              const prevLastRead = String(prev.lastReadDate || prev.lastSessionDate || "").trim();

              if (
                serverStreak <= prevStreak &&
                serverTotalMinutes <= prevTotal &&
                serverTotalPages <= prevPages &&
                serverTodayMinutes <= prevToday &&
                serverTargetDateMinutes <= prevTargetDaily &&
                (!serverLastReadDate || serverLastReadDate <= prevLastRead)
              ) {
                return prev;
              }

              const mergedDailyHistory: Record<string, number> = {
                ...(prev.dailyHistory || {}),
              };
              for (const [dKey, dMins] of Object.entries(serverDailyHistory)) {
                const safeM = Math.max(0, Math.round(Number(dMins) || 0));
                if (safeM > (mergedDailyHistory[dKey] || 0)) {
                  mergedDailyHistory[dKey] = safeM;
                }
              }

              const mergedTargetDaily = Math.max(prevTargetDaily, serverTargetDateMinutes);
              const mergedToday = Math.max(prevToday, serverTodayMinutes);
              const mergedStreak = Math.max(prevStreak, serverStreak);
              const mergedLongest = Math.max(
                Number(prev.longestStreak) || 0,
                serverLongest,
                mergedStreak
              );
              const mergedLastRead =
                serverLastReadDate && (!prevLastRead || serverLastReadDate > prevLastRead)
                  ? serverLastReadDate
                  : prevLastRead;

              const updatedHistory = {
                ...(prev.readingHistoryByDate || {}),
                [readingDate]: {
                  minutes: mergedTargetDaily,
                  pages: Math.max(
                    Number(prev.readingHistoryByDate?.[readingDate]?.pages) || 0,
                    readingDate === todayIso ? prev.totalPagesToday || 0 : 0
                  ),
                },
              };

              return sanitizeReadingStatsObject({
                ...prev,
                totalMinutes: Math.max(prevTotal, serverTotalMinutes),
                totalMinutesRead: Math.max(prevTotal, serverTotalMinutes),
                totalMinutesToday: mergedToday,
                totalPagesRead: Math.max(prevPages, serverTotalPages),
                totalPagesWeek: Math.max(prevPages, serverTotalPages),
                currentStreak: mergedStreak,
                streak: mergedStreak,
                longestStreak: mergedLongest,
                lastReadDate: mergedLastRead,
                lastSessionDate: mergedLastRead,
                dailyHistory: mergedDailyHistory,
                readingHistoryByDate: updatedHistory,
              });
            });
          }

          cloudCreditedMinutesBySessionRef.current.set(
            effectiveSessionId,
            Math.max(cloudCreditedMinutesBySessionRef.current.get(effectiveSessionId) || 0, sessionTotalMinutes)
          );
          cloudCreditedPagesBySessionRef.current.set(
            effectiveSessionId,
            Math.max(cloudCreditedPagesBySessionRef.current.get(effectiveSessionId) || 0, safePages)
          );
        }

        // B. BẮT BUỘC ghi bản ghi lịch sử phiên đọc vào collection `reading_sessions/{effectiveSessionId}`
        //    mọi lúc khi sessionTotalMinutes >= 1 (KHÔNG BAO GIỜ bỏ qua kể cả khi deltaMinutes === 0 hoặc finalizeOnly === true!)
        if (sessionTotalMinutes >= 1) {
          const sessionWriteResult = await recordGlobalReadingSession({
            id: effectiveSessionId,
            uid: activeUid,
            userEmail: resolvedEmail || "",
            userName: resolvedName || "Độc giả READ+",
            cccdNumber: resolvedCccd || "",
            studentClass: resolvedClass || "",
            dateIso: readingDate,
            timestampMs: nowMs,
            minutes: sessionTotalMinutes,
            pagesRead: Math.max(1, safePages),
            bookId: resolvedBookId || "",
            bookTitle: resolvedBookTitle,
            author: resolvedBookAuthor,
            source: effectiveSessionId.startsWith("paper-") ? "paper_camera" : "ebook_timer",
          });

          if (!sessionWriteResult.ok) {
            throw new Error(
              sessionWriteResult.errorMessage ||
                "Không thể tạo bản ghi trong collection reading_sessions"
            );
          }
        }

        const successMsg = `Đã lưu ${sessionTotalMinutes} phút lên Cloud (Mã phiên: ${effectiveSessionId})`;
        emitFirestoreSyncStatus({
          status: "success",
          message: successMsg,
          timestamp: new Date().toLocaleTimeString("vi-VN"),
          docId: activeUid,
          deltaMinutes,
        });
        if (!isSilentAutoCheckpoint) {
          showCloudSaveResultToast(successMsg, false);
        }

        return {
          ok: true,
          sessionId: effectiveSessionId,
          minutes: sessionTotalMinutes,
          deltaMinutes,
        };
      } catch (err: any) {
        const rawErrMsg = err?.message || String(err) || "Không thể ghi dữ liệu lên Firestore";
        const errDisplayMsg = `LỖI LƯU CLOUD: ${rawErrMsg}`;
        console.error("[handleRecordReadingSession] Lỗi lưu Cloud Firestore:", err);
        emitFirestoreSyncStatus({
          status: "error",
          message: errDisplayMsg,
          timestamp: new Date().toLocaleTimeString("vi-VN"),
          docId: activeUid,
          deltaMinutes: 0,
        });
        showCloudSaveResultToast(errDisplayMsg, true);
        return {
          ok: false,
          sessionId: effectiveSessionId,
          minutes: sessionTotalMinutes,
          deltaMinutes: 0,
          errorMessage: rawErrMsg,
        };
      }
    },
    [
      canonicalAccountId,
      user?.uid,
      user?.role,
      user?.email,
      user?.name,
      myRegistration,
      myKhktCccd,
      myKhktRegistrationId,
      khktRegistrations,
      activeBook?.id,
      activeBook?.title,
      activeBook?.author,
      promptAccountIdentificationRequired,
      showCloudSaveResultToast,
    ]
  );

  const handleCloseBookReader = useCallback(() => {
    hasHandledInitialDeepLinkRef.current = true;
    flushPendingReadingBatchToFirestore("close_reader", true);
    activeReaderOpenedAtRef.current = null;
    setActiveBook(null);
    setIsExternalWebModalOpen(false);
    setSelectedExternalWebBook(null);
    clearBookDeepLinkUrl();
  }, [flushPendingReadingBatchToFirestore]);

  // DEEP LINK (Yêu cầu 2): Tự động mở đúng sách & đúng trang khi truy cập từ link chia sẻ (?book=...&page=...)
  // - Chờ đăng nhập xong (nếu đang mở modal đăng nhập hoặc auth đang khởi tạo) mà vẫn giữ nguyên ?book=... trên URL.
  // - Chờ danh sách sách (kể cả sách tải bất đồng bộ từ Firestore `published_books`) có sách khớp rồi tự mở 1 lần duy nhất.
  useEffect(() => {
    if (hasHandledInitialDeepLinkRef.current) return;
    const { bookParam, pageParam } = initialDeepLinkRef.current;
    if (!bookParam) {
      hasHandledInitialDeepLinkRef.current = true;
      return;
    }
    // Giữ nguyên ?book=... trên URL trong lúc auth đang khởi tạo hoặc người dùng đang thao tác đăng nhập
    if (isAuthLoading || isLoginModalOpen) {
      return;
    }

    const matchedBook = findBookMatchingDeepLink(books, bookParam);
    if (matchedBook) {
      hasHandledInitialDeepLinkRef.current = true;
      handleOpenBookReader(matchedBook, {
        skipPushState: true,
        initialPage: pageParam ?? undefined,
      });
      return;
    }

    // Nếu sách chưa có trong danh sách mặc định, tiếp tục chờ Firestore `published_books` tải xong
    if (!hasLoadedCloudBooks) {
      return;
    }
  }, [
    books,
    hasLoadedCloudBooks,
    isAuthLoading,
    isLoginModalOpen,
    handleOpenBookReader,
  ]);

  // DEEP LINK (Yêu cầu 3): Lắng nghe nút Back / Forward của trình duyệt (`popstate`)
  useEffect(() => {
    const handlePopState = () => {
      const { bookParam, pageParam } = parseBookDeepLinkFromUrl(window.location.search);
      if (!bookParam) {
        hasHandledInitialDeepLinkRef.current = true;
        if (activeBookRef.current || isExternalWebModalOpenRef.current) {
          flushPendingReadingBatchToFirestore("close_reader", true);
          activeReaderOpenedAtRef.current = null;
          setActiveBook(null);
          setIsExternalWebModalOpen(false);
          setSelectedExternalWebBook(null);
        }
        return;
      }

      const matched = findBookMatchingDeepLink(booksRef.current, bookParam);
      if (matched) {
        handleOpenBookReader(matched, {
          skipPushState: true,
          initialPage: pageParam ?? undefined,
        });
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, [flushPendingReadingBatchToFirestore, handleOpenBookReader]);

  const handleCompletePaperReadingSession = useCallback(
    (session: PaperReadingSession) => {
      const minutesToRecord = Math.min(90, Math.max(0, Math.floor(Number(session.durationSeconds) / 60)));
      if (minutesToRecord < 1) return;
      const pagesToRecord = Math.max(1, Number(session.pagesReadCount) || 1);
      const canonicalPaperSessionId = session.id || `ps-${Date.now()}`;
      handleRecordReadingSession(
        minutesToRecord,
        pagesToRecord,
        {
          id: session.bookId || "paper-book",
          title: session.bookTitle,
          author: session.author || "Sách giấy thực tế",
          sessionId: canonicalPaperSessionId,
          readingDate: session.readingDate,
        },
        session.durationSeconds || minutesToRecord * 60
      );

      const readingDate = getVietnamDateKey(session.readingDate, "") || getLocalTodayDateStr();
      const formattedCreatedAt = new Date().toLocaleDateString("vi-VN");
      const pageRangeText =
        session.fromPage && session.toPage
          ? `Trang ${session.fromPage} – Trang ${session.toPage} (${pagesToRecord} trang)`
          : session.sectionRead || `Đọc sách giấy (${minutesToRecord} phút)`;
      const scoreBadge =
        typeof session.verificationScore === "number"
          ? `[Điểm xác minh AI: ${session.verificationScore}%] `
          : "";

      const newEntry: JournalEntry = {
        id: `j-paper-${canonicalPaperSessionId}`,
        bookId: session.bookId || "paper-book",
        bookTitle: session.bookTitle,
        author: session.author || "Sách giấy thực tế",
        readingDate,
        readingFormat: "Sách giấy",
        readingMinutes: minutesToRecord,
        durationSeconds: session.durationSeconds,
        fromPage: session.fromPage,
        toPage: session.toPage,
        libraryBookCode: session.libraryBookCode,
        verificationScore: session.verificationScore,
        verificationFeedback: session.verificationFeedback,
        q1Summary: session.q1Summary,
        q2Detail: session.q2Detail,
        q3Reflection: session.q3Reflection,
        sectionRead: `${pageRangeText}${
          session.libraryBookCode ? ` • Mã TV: ${session.libraryBookCode}` : ""
        }`,
        impressiveDetail:
          session.q2Detail ||
          session.q1Summary ||
          session.note ||
          `Hoàn thành phiên đọc sách giấy "${session.bookTitle}" (${pageRangeText}) trong ${minutesToRecord} phút.`,
        lessonLearned:
          session.q3Reflection ||
          session.note ||
          `Duy trì thói quen đọc sách giấy tập trung mỗi ngày (${minutesToRecord} phút).`,
        quote:
          session.q1Summary ||
          `${scoreBadge}Phiên đọc sách giấy: ${session.bookTitle} (${pageRangeText})`,
        note:
          `${scoreBadge}${
            session.q1Summary ? `Tóm tắt: ${session.q1Summary} | ` : ""
          }${session.q2Detail ? `Chi tiết trang cuối: ${session.q2Detail} | ` : ""}${
            session.q3Reflection ? `Bài học: ${session.q3Reflection}` : session.note || ""
          }`.trim(),
        createdAt: formattedCreatedAt,
        evidenceImageUrl: session.pageSnapshotDataUrl || session.snapshotDataUrl,
      };
      const cleanInputEmail = (user?.email || myRegistration?.email || "").toLowerCase().trim();
      const cleanInputCccd = String(myRegistration?.cccdNumber || myKhktCccd || "")
        .replace(/\D+/g, "")
        .trim();
      const resolvedName =
        myRegistration?.studentName || user?.name || user?.displayName || "Độc giả READ+";
      const resolvedClass = myRegistration?.className || "";
      const activeUid =
        canonicalAccountId ||
        (user?.role !== "guest" ? user?.uid : "") ||
        myRegistration?.id ||
        "";

      if (activeUid && !isPlaceholderOrGuestUid(activeUid)) {
        unmarkJournalDeleted(activeUid, newEntry.id);
      }
      setJournalEntries((prev) => {
        const next = [newEntry, ...prev.filter((item) => item.id !== newEntry.id)];
        if (activeUid && !isPlaceholderOrGuestUid(activeUid)) {
          safeSetLocalStorage(`${STORAGE_KEY_JOURNAL}_${activeUid}`, JSON.stringify(next));
        }
        return next;
      });
      if (activeUid && !isPlaceholderOrGuestUid(activeUid)) {
        void saveStudentReadingJournal({
          id: `rj_${newEntry.id}`,
          userId: activeUid,
          userName: resolvedName,
          userEmail: cleanInputEmail,
          userClass: resolvedClass,
          cccdNumber: cleanInputCccd,
          bookTitle: session.bookTitle || "Sách giấy",
          title: newEntry.sectionRead || `Đọc sách giấy: ${session.bookTitle || "Sách giấy"}`,
          content:
            newEntry.note ||
            newEntry.lessonLearned ||
            `Hoàn thành phiên đọc sách giấy (${minutesToRecord} phút)`,
          favoriteQuote: newEntry.impressiveDetail || newEntry.quote || "",
          mood: "inspired",
          dateKey: readingDate,
          readingMinutes: minutesToRecord,
        }).catch(() => {});
      }
    },
    [
      handleRecordReadingSession,
      canonicalAccountId,
      user?.uid,
      user?.role,
      user?.email,
      user?.name,
      user?.displayName,
      myRegistration?.id,
      myRegistration?.email,
      myRegistration?.cccdNumber,
      myRegistration?.studentName,
      myRegistration?.className,
      myKhktCccd,
    ]
  );

  // Navigation tab select
  const handleSelectTab = useCallback(
    (tab: NavTab) => {
      setCurrentTab(tab);
      if (tab === "finder") {
        setIsFinderModalOpen(true);
      } else {
        if (activeBook) {
          handleCloseBookReader();
        }
      }
    },
    [activeBook, handleCloseBookReader]
  );

  const existingBookTitles = useMemo(
    () => (books ?? []).map((b) => b?.title ?? ""),
    [books]
  );
  const publishedBooks = useMemo(
    () => (books ?? []).filter((b) => b?.isOriginalWork || b?.fileType === "published"),
    [books]
  );

  return (
    <div
      className={`relative bg-[#F8FAFC] dark:bg-[#0F172A] text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors duration-300 overflow-x-hidden ${
        activeBook ? "h-[100dvh] overflow-hidden" : "min-h-[100dvh]"
      }`}
    >
      {/* Banner thông báo khi mở từ trình duyệt nhúng Zalo hoặc Messenger */}
      {inAppBrowserInfo.isInApp && !dismissedInAppBanner && (
        <div className="relative z-50 bg-amber-500 text-slate-950 px-3 sm:px-5 py-2 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 shadow-sm shrink-0">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              Bạn đang mở READ+ trong <strong>{inAppBrowserInfo.appName}</strong>. Hãy chọn{" "}
              <strong>"Mở bằng trình duyệt" (Chrome / Safari)</strong> để đọc sách PDF & bật Camera ổn định nhất!
            </span>
          </div>
          <div className="flex items-center gap-1.5 ml-auto">
            <button
              type="button"
              onClick={handleCopyCurrentUrl}
              className="px-2.5 py-1 rounded-lg bg-slate-950 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedCurrentUrl ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span>Đã chép link</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Sao chép link</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setDismissedInAppBanner(true)}
              className="p-1 rounded-lg hover:bg-amber-600/30 text-slate-950 cursor-pointer"
              title="Đóng thông báo"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          1. ATMOSPHERIC BACKGROUND & BRAND GREEN GLOW BLOBS
         ===================================================================== */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <div
          className="ambient-blob-primary absolute -top-32 -left-24 w-[480px] h-[480px] sm:w-[620px] sm:h-[620px] rounded-full blur-3xl opacity-15 dark:opacity-20"
          style={{
            background: "radial-gradient(circle, #1E5E3A 0%, #2E7D4E 55%, transparent 75%)",
          }}
        />
        <div
          className="ambient-blob-secondary absolute top-16 -right-28 w-[420px] h-[420px] sm:w-[560px] sm:h-[560px] rounded-full blur-3xl opacity-15 dark:opacity-15"
          style={{
            background: "radial-gradient(circle, #2E7D4E 0%, #52B788 55%, transparent 75%)",
          }}
        />
      </div>

      {/* Global Navigation Bar */}
      <Navbar
        readingStreak={stats.currentStreak}
        currentTab={currentTab}
        onSelectTab={handleSelectTab}
        onOpenUpload={() => {
          if (hasAdminAccess) {
            setIsUploadModalOpen(true);
          }
        }}
        onOpenOnlineLibrary={() => handleOpenOnlineLibrary("")}
        onOpenAppearance={() => setIsAppearanceOpen(true)}
        onOpenQrScanner={() => setIsQrScannerOpen(true)}
        accentColor={appearanceConfig.accentColor || "emerald"}
        customAccentHex={appearanceConfig.customAccentHex || "#1E5E3A"}
        onSelectAccentColor={(accentColor, customHex) =>
          setAppearanceConfig((prev) => ({
            ...prev,
            accentColor,
            customAccentHex: customHex || prev.customAccentHex || "#1E5E3A",
          }))
        }
        isAiConfigured={isAiConfigured}
        activeBookTitle={activeBook ? activeBook.title : undefined}
        onBackToReader={activeBook ? () => {} : undefined}
        pendingRegistrationsCount={pendingRegistrationsCount}
        studentStatus={myRegistration?.status || null}
        onOpenKhktPortal={handleOpenKhktPortal}
      />

      {/* Thanh trạng thái "Đang đọc sách ngoài..." chạy ngầm toàn cục */}
      <ActiveExternalReadingFloatingBar
        userId={
          (user?.uid && user.role !== "guest" ? user.uid : "") ||
          myRegistration?.id ||
          "guest"
        }
        onOpenModal={() => setIsExternalWebModalOpen(true)}
        onRecordReadingSession={handleRecordReadingSession}
      />

      {/* Main Content Area */}
      <main
        className={`relative z-10 flex-1 flex flex-col ${
          activeBook ? "min-h-0 overflow-hidden" : ""
        }`}
      >
        {activeBook ? (
          /* 2. READER INTERFACE (Bọc trong SectionErrorBoundary cục bộ) */
          <SectionErrorBoundary
            sectionName="Trình đọc sách (Book Reader)"
            onFallbackAction={handleCloseBookReader}
          >
            <Suspense fallback={<LazyViewFallback label="Đang mở trình đọc sách..." />}>
              <Reader
                key={activeBook.id}
                book={activeBook}
                onUpdateBookProgress={handleUpdateBookProgress}
                onBackToLibrary={handleCloseBookReader}
                onSaveToJournal={handleSaveToJournal}
                isAiConfigured={isAiConfigured}
                onAddReadingMinutes={handleAddReadingMinutes}
                onRecordReadingSession={handleRecordReadingSession}
                onUpdateBook={handleUpdateBook}
                onUpdateLibraryBook={handleUpdateLibraryBook}
              />
            </Suspense>
          </SectionErrorBoundary>
        ) : (
          /* Tab Views */
          <>
            {currentTab === "library" && (
              <SectionErrorBoundary sectionName="Không gian Tủ sách">
                <Dashboard
                  books={books}
                  onSelectBook={handleOpenBookReader}
                  onOpenUpload={() => {
                    if (hasAdminAccess) {
                      setIsUploadModalOpen(true);
                    }
                  }}
                  onOpenPublish={() => handleSelectTab("publish")}
                  onOpenJournal={() => handleSelectTab("journal")}
                  onOpenChallenges={() => handleSelectTab("challenges")}
                  onOpenCommunity={() => handleSelectTab("community")}
                  onOpenOnlineLibrary={handleOpenOnlineLibrary}
                  onAddBookToLibrary={handleAddBookToLibrary}
                  onAddWithAI={handleSearchAndAddWithAI}
                  onDeleteBook={handleDeleteBook}
                  onUpdateLibraryBook={handleUpdateLibraryBook}
                  onOpenFinder={() => setIsFinderModalOpen(true)}
                  readingStreak={stats.currentStreak}
                  readingMinutesToday={stats.totalMinutesToday}
                  onReadingTimeChange={handleReadingTimeChange}
                  onRestoreSampleBooks={handleRestoreSampleBooks}
                  onOpenDefaultLibrary={() => handleSelectTab("default_library")}
                  stats={stats}
                  onRecordReadingSession={handleRecordReadingSession}
                  onOpenQrScanner={() => setIsQrScannerOpen(true)}
                  onOpenBookForum={(bookId) => {
                    setSelectedCommunityBookId(bookId);
                    setCurrentTab("community");
                  }}
                  onOpenKhktPortal={handleOpenKhktPortal}
                  onOpenPaperBookCamera={() => setIsPaperCameraOpen(true)}
                  myRegistration={myRegistration}
                  pendingRegistrationsCount={pendingRegistrationsCount}
                />
              </SectionErrorBoundary>
            )}

            {currentTab === "default_library" && (
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-24 w-full animate-in fade-in duration-200">
                <SectionErrorBoundary sectionName="Kho Sách Mặc Định">
                  <BookLibrary
                    books={books}
                    onOpenBook={handleOpenDefaultBook}
                    onDeleteBook={handleDeleteBook}
                    onUpdateLibraryBook={handleUpdateLibraryBook}
                    onRecordReadingSession={handleRecordReadingSession}
                  />
                </SectionErrorBoundary>
              </div>
            )}

            {currentTab === "publish" && (
              <SectionErrorBoundary sectionName="Xưởng Xuất Bản Tác Phẩm">
                <Suspense fallback={<LazyViewFallback label="Đang tải Xưởng xuất bản..." />}>
                  <PublishStudio
                    onPublishBook={handlePublishBook}
                    publishedBooks={publishedBooks}
                    onOpenBook={handleOpenBookReader}
                    onDeleteBook={handleDeleteBook}
                    isAiConfigured={isAiConfigured}
                  />
                </Suspense>
              </SectionErrorBoundary>
            )}

            {(currentTab === "journal" || currentTab === "share") && (
              <SectionErrorBoundary sectionName="Nhật Ký Đọc Sách">
                <Suspense fallback={<LazyViewFallback label="Đang tải Nhật ký đọc sách..." />}>
                  <JournalView
                    entries={journalEntries}
                    books={books}
                    onAddEntry={handleAddJournalEntry}
                    onDeleteEntry={handleDeleteJournalEntry}
                    onAddReadingMinutes={handleAddReadingMinutes}
                    onOpenPaperBookCamera={() => setIsPaperCameraOpen(true)}
                    activeMode={currentTab === "share" ? "share" : "journal"}
                    userId={
                      canonicalAccountId ||
                      (user?.uid && user.role !== "guest" ? user.uid : "") ||
                      myRegistration?.id ||
                      "guest"
                    }
                    userName={
                      myRegistration?.studentName || user?.name || "Học sinh READ+"
                    }
                    userEmail={user?.email || myRegistration?.email || ""}
                    userClass={myRegistration?.className || ""}
                    cccdNumber={myRegistration?.cccdNumber || myKhktCccd || ""}
                  />
                </Suspense>
              </SectionErrorBoundary>
            )}

            {currentTab === "progress" && (
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 md:pb-12 w-full animate-in fade-in duration-200">
                <SectionErrorBoundary sectionName="Biểu đồ Tiến trình & Thống kê Đọc sách">
                  <Suspense fallback={<LazyViewFallback label="Đang tải Biểu đồ tiến trình..." />}>
                    <ReadingProgressView
                      uid={canonicalAccountId || user?.uid || "guest"}
                      userName={myRegistration?.studentName || user?.name || "Độc giả READ+"}
                      userEmail={user?.email || myRegistration?.email || ""}
                      userCccd={myRegistration?.cccdNumber || ""}
                      journalEntries={journalEntries}
                      paperSessions={safeParseJson<PaperReadingSession[]>(
                        safeGetLocalStorage("readplus_paper_reading_sessions_v1"),
                        [],
                        Array.isArray
                      )}
                      readingStats={stats}
                      books={books}
                      onOpenCameraReading={() => setIsPaperCameraOpen(true)}
                      onOpenJournalTab={() => setCurrentTab("journal")}
                      onSelectBook={handleOpenBookReader}
                      onDeviceRescueApplied={(updatedStats) => {
                        const sanitized = sanitizeReadingStatsObject(updatedStats);
                        setStats(sanitized);
                        const targetUid = canonicalAccountId || user?.uid || "";
                        if (targetUid && targetUid !== "guest") {
                          const serialized = JSON.stringify(sanitized);
                          safeSetLocalStorage(`readplus_stats_${targetUid}`, serialized);
                          safeSetLocalStorage(`${STORAGE_KEY_STATS}_${targetUid}`, serialized);
                        }
                      }}
                    />
                  </Suspense>
                </SectionErrorBoundary>
              </div>
            )}

            {currentTab === "community" && (
              <SectionErrorBoundary sectionName="Diễn Đàn Cộng Đồng Sách">
                <Suspense fallback={<LazyViewFallback label="Đang tải Cộng đồng sách..." />}>
                  <BookCommunityView
                    books={books}
                    selectedBookId={selectedCommunityBookId}
                    onSelectBookId={(bookId) => setSelectedCommunityBookId(bookId)}
                    onOpenQrScanner={() => setIsQrScannerOpen(true)}
                    onReadBook={handleOpenBookReader}
                    myRegistration={myRegistration}
                    registrations={khktRegistrations}
                    onOpenKhktPortal={handleOpenKhktPortal}
                    posts={communityPosts}
                    nominations={communityNominations}
                    onCreatePost={handleCreateCommunityPost}
                    onDeletePost={handleDeleteCommunityPost}
                    onToggleLike={handleToggleCommunityLike}
                    onAddComment={handleAddCommunityComment}
                    onDeleteComment={handleDeleteCommunityComment}
                    onAddOrVoteNomination={handleAddOrVoteNomination}
                  />
                </Suspense>
              </SectionErrorBoundary>
            )}

            {currentTab === "challenges" && (
              <SectionErrorBoundary sectionName="Thử Thách Đọc Sách">
                <Suspense fallback={<LazyViewFallback label="Đang tải Thử thách đọc sách..." />}>
                  <ChallengesView
                    challenges={challenges}
                    stats={stats}
                    books={books}
                    onCompleteChallenge={handleCompleteChallenge}
                    onRecordReadingSession={handleRecordReadingSession}
                    onSelectBook={handleOpenBookReader}
                    registrations={khktRegistrations}
                    myRegistration={myRegistration}
                    onSubmitRegistration={handleSubmitKhktRegistration}
                    onReviewRegistration={handleReviewKhktRegistration}
                    onDeleteRegistration={handleDeleteKhktRegistration}
                    onRefreshRegistrations={() => syncKhktRegistrationsFromCloud(true)}
                    isSyncingRegistrations={isSyncingKhkt}
                    lastSyncedAt={lastKhktSyncedAt}
                    communityPosts={communityPosts}
                    communityNominations={communityNominations}
                    onDeleteCommunityPost={handleDeleteCommunityPost}
                    onDeleteCommunityComment={handleDeleteCommunityComment}
                    onClearAllCommunity={handleClearAllCommunity}
                    isCatalogLocked={isCatalogLocked}
                    onToggleCatalogLock={handleToggleCatalogLock}
                    onResetDefaultBookshelf={handleRestoreSampleBooks}
                    onDeleteBook={handleDeleteBook}
                    onAddDefaultBook={handleAddDefaultBook}
                    initialKhktSubTab={khktPortalSubTab}
                    onOpenAdminPanel={() => setCurrentTab("admin")}
                  />
                </Suspense>
              </SectionErrorBoundary>
            )}

            {currentTab === "khkt" && (
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 md:pb-12 w-full animate-in fade-in duration-200">
                <SectionErrorBoundary sectionName="Cổng Thực Nghiệm KHKT">
                  <Suspense fallback={<LazyViewFallback label="Đang tải Cổng thực nghiệm KHKT..." />}>
                    <StudentExperimentPortal
                      registrations={khktRegistrations}
                      myRegistration={myRegistration}
                      onSubmitRegistration={handleSubmitKhktRegistration}
                      onReviewRegistration={handleReviewKhktRegistration}
                      onDeleteRegistration={handleDeleteKhktRegistration}
                      onRefreshRegistrations={() => syncKhktRegistrationsFromCloud(true)}
                      isSyncingRegistrations={isSyncingKhkt}
                      lastSyncedAt={lastKhktSyncedAt}
                      communityPosts={communityPosts}
                      communityNominations={communityNominations}
                      onDeleteCommunityPost={handleDeleteCommunityPost}
                      onDeleteCommunityComment={handleDeleteCommunityComment}
                      onClearAllCommunity={handleClearAllCommunity}
                      books={books}
                      isCatalogLocked={isCatalogLocked}
                      onToggleCatalogLock={handleToggleCatalogLock}
                      onResetDefaultBookshelf={handleRestoreSampleBooks}
                      onDeleteBook={handleDeleteBook}
                      onAddDefaultBook={handleAddDefaultBook}
                      initialTab="student"
                      onReturnHome={() => setCurrentTab("library")}
                    />
                  </Suspense>
                </SectionErrorBoundary>
              </div>
            )}

            {currentTab === "admin" && (
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 md:pb-12 w-full animate-in fade-in duration-200">
                {isAuthLoading && !hasAdminAccess ? (
                  <div className="bg-white dark:bg-[#0F172A] rounded-3xl border border-stone-200 dark:border-slate-800 p-10 text-center max-w-xl mx-auto space-y-3 shadow-sm my-8">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-[#1B4332] dark:text-emerald-300 flex items-center justify-center mx-auto animate-pulse">
                      <ShieldCheck className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-bold text-stone-800 dark:text-slate-200">
                      Đang xác thực phiên Quản trị viên...
                    </p>
                  </div>
                ) : !hasAdminAccess ? (
                  <div className="bg-white dark:bg-[#0F172A] rounded-3xl border border-amber-300 dark:border-amber-800/80 p-8 text-center max-w-2xl mx-auto space-y-5 shadow-lg my-8">
                    <div className="w-14 h-14 rounded-2xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto">
                      <Lock className="w-7 h-7" />
                    </div>
                    <div className="space-y-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                        PHÂN QUYỀN TRUY CẬP · ADMIN DASHBOARD
                      </span>
                      <h2 className="font-serif font-bold text-xl sm:text-2xl text-stone-900 dark:text-white">
                        Yêu cầu quyền Quản trị viên (Admin)
                      </h2>
                      <p className="text-xs sm:text-sm text-stone-600 dark:text-slate-300 leading-relaxed max-w-lg mx-auto">
                        Bạn đang đăng nhập với vai trò{" "}
                        <strong>
                          {user?.role === "guest"
                            ? "Khách (Guest)"
                            : user
                            ? `Độc giả (${user.email})`
                            : "Chưa đăng nhập"}
                        </strong>
                        . Bảng điều khiển Quản trị viên chỉ xuất hiện và cho phép truy cập khi bạn đăng nhập bằng email Quản trị viên hệ thống.
                      </p>
                    </div>
                    <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => openLoginModal()}
                        className="px-5 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors shadow-sm"
                      >
                        <LogIn className="w-4 h-4" />
                        <span>Đăng nhập tài khoản Quản trị</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrentTab("library")}
                        className="px-4 py-2.5 rounded-xl text-stone-500 hover:text-stone-800 dark:text-slate-400 dark:hover:text-white text-xs sm:text-sm font-semibold cursor-pointer transition-colors"
                      >
                        Quay về Trang chủ
                      </button>
                    </div>
                  </div>
                ) : (
                  <SectionErrorBoundary sectionName="Bảng Điều Khiển Quản Trị & Thống Kê">
                    <Suspense fallback={<LazyViewFallback label="Đang tải Bảng điều khiển Quản trị..." />}>
                      <AdminDashboard
                        books={books}
                        registrations={khktRegistrations}
                        myRegistration={myRegistration}
                        onSubmitRegistration={handleSubmitKhktRegistration}
                        onReviewRegistration={handleReviewKhktRegistration}
                        onDeleteRegistration={handleDeleteKhktRegistration}
                        onRefreshRegistrations={() => syncKhktRegistrationsFromCloud(true)}
                        isSyncingRegistrations={isSyncingKhkt}
                        lastSyncedAt={lastKhktSyncedAt}
                        communityPosts={communityPosts}
                        communityNominations={communityNominations}
                        onDeleteCommunityPost={handleDeleteCommunityPost}
                        onDeleteCommunityComment={handleDeleteCommunityComment}
                        onClearAllCommunity={handleClearAllCommunity}
                        isCatalogLocked={isCatalogLocked}
                        onToggleCatalogLock={handleToggleCatalogLock}
                        onResetDefaultBookshelf={handleRestoreSampleBooks}
                        onDeleteBook={handleDeleteBook}
                        onAddDefaultBook={handleAddDefaultBook}
                        onReturnHome={() => setCurrentTab("library")}
                        journalEntries={journalEntries}
                        paperReadingSessions={safeParseJson<PaperReadingSession[]>(
                          safeGetLocalStorage("readplus_paper_reading_sessions_v1"),
                          [],
                          Array.isArray
                        )}
                        readingStats={stats}
                        readers={readersTableState}
                        readersVersion={readersTableVersion}
                        onRestoreData={handleRestoreData}
                      />
                    </Suspense>
                  </SectionErrorBoundary>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {/* Modals (tải theo nhu cầu khi mở để giảm dung lượng khởi động) */}
      <Suspense fallback={null}>
        {hasAdminAccess && isUploadModalOpen && (
          <UploadBookModal
            isOpen={isUploadModalOpen}
            onClose={() => setIsUploadModalOpen(false)}
            onBookUploaded={handleBookUploaded}
          />
        )}

        {isFinderModalOpen && (
          <BookFinderModal
            isOpen={isFinderModalOpen}
            onClose={() => setIsFinderModalOpen(false)}
          />
        )}

        {isOnlineLibraryOpen && (
          <OnlineLibraryModal
            isOpen={isOnlineLibraryOpen}
            onClose={() => setIsOnlineLibraryOpen(false)}
            onAddBookToLibrary={handleAddBookToLibrary}
            existingBookTitles={existingBookTitles}
            isAiConfigured={isAiConfigured}
            initialSearchQuery={onlineLibraryQuery}
            onReadImmediately={(book) => {
              setIsOnlineLibraryOpen(false);
              handleOpenBookReader(book);
            }}
          />
        )}

        {isQrScannerOpen && (
          <QrBookScannerModal
            isOpen={isQrScannerOpen}
            onClose={() => setIsQrScannerOpen(false)}
            books={books}
            onOpenPaperBookCamera={() => setIsPaperCameraOpen(true)}
            onBookScanned={(book) => {
              setSelectedCommunityBookId(book.id);
              handleCloseBookReader();
              setCurrentTab("community");
            }}
          />
        )}

        {isPaperCameraOpen && (
          <PaperBookCameraModal
            isOpen={isPaperCameraOpen}
            onClose={() => setIsPaperCameraOpen(false)}
            books={books}
            studentName={myRegistration?.studentName || user?.displayName || ""}
            studentClass={myRegistration?.className || ""}
            studentEmail={user?.email || myRegistration?.email || ""}
            studentUid={
              canonicalAccountId ||
              (user?.uid && user.role !== "guest" ? user.uid : "") ||
              myRegistration?.id ||
              ""
            }
            cccdNumber={myRegistration?.cccdNumber || myKhktCccd || ""}
            onCompleteSession={handleCompletePaperReadingSession}
          />
        )}
      </Suspense>

      {/* Modal Chi tiết phiên đọc & tính giờ cho Sách đọc từ Link web ngoài */}
      <ExternalWebLinkReader
        isOpen={isExternalWebModalOpen}
        onClose={handleCloseBookReader}
        book={selectedExternalWebBook}
        userId={
          canonicalAccountId ||
          (user?.uid && user.role !== "guest" ? user.uid : "") ||
          myRegistration?.id ||
          "guest"
        }
        onRecordReadingSession={handleRecordReadingSession}
      />

      {/* Quick Appearance Settings Modal */}
      <AppearanceSettings
        isOpen={isAppearanceOpen}
        onClose={() => setIsAppearanceOpen(false)}
        config={appearanceConfig}
        onChangeConfig={(newCfg) => setAppearanceConfig(newCfg)}
      />

      {/* READ+ Không Gian Đọc Auth Modal */}
      <AuthModal
        isOpen={isLoginModalOpen}
        onClose={closeLoginModal}
        onOpenAdminPanel={() => setCurrentTab("admin")}
        onOpenStudentPortal={() => handleOpenKhktPortal("student")}
      />

      {/* Thông báo Toast kết quả lưu Cloud thật (Thành công màu xanh, Lỗi Cloud màu đỏ nổi bật) */}
      {readingSessionToast && (() => {
        const isCloudErr = readingSessionToast.startsWith("LỖI LƯU CLOUD");
        return (
          <div
            role="status"
            aria-live="polite"
            className={`fixed bottom-5 right-4 sm:right-6 z-[95] max-w-md rounded-2xl px-4 py-3 shadow-2xl border flex items-center gap-3 animate-in fade-in slide-in-from-bottom-4 duration-200 ${
              isCloudErr
                ? "bg-rose-950 text-white border-rose-400/60"
                : "bg-[#133829] text-white border-emerald-400/40"
            }`}
          >
            <div
              className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                isCloudErr
                  ? "bg-rose-500/25 border-rose-300/60 text-rose-200"
                  : "bg-amber-400/20 border-amber-300/50 text-amber-300"
              }`}
            >
              {isCloudErr ? (
                <X className="w-4 h-4" />
              ) : (
                <Check className="w-4 h-4" />
              )}
            </div>
            <p
              className={`text-xs sm:text-sm font-bold leading-snug ${
                isCloudErr ? "text-rose-100" : "text-emerald-50"
              }`}
            >
              {readingSessionToast}
            </p>
            <button
              type="button"
              onClick={() => setReadingSessionToast(null)}
              className={`p-1 rounded-lg hover:bg-white/10 cursor-pointer ml-1 shrink-0 ${
                isCloudErr ? "text-rose-200" : "text-emerald-200"
              }`}
              title="Đóng thông báo"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })()}
    </div>
  );
}

export default function App() {
  const { user, isLoading } = useAuth();
  return (
    <AppErrorBoundary>
      {APP_ADMIN_ONLY && (isLoading || user?.role !== "admin") ? (
        <main className="min-h-[100dvh] bg-stone-50 dark:bg-slate-950 flex items-center justify-center p-4">
          {isLoading ? <LazyViewFallback label="Đang xác minh quyền quản trị..." /> : <LoginCard />}
        </main>
      ) : <AppContent />}
    </AppErrorBoundary>
  );
}

export { App };
