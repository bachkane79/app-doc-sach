import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Book,
  JournalEntry,
  PaperReadingSession,
  ReadingJournalDoc,
  ReadingStats,
  StudentExperimentRegistration,
} from '../../types';
import {
  fetchAndAggregateSystemReadingAnalytics,
  cleanAndRecalculateSystemAnalytics,
  cleanDuplicateReadingHistoryAndRecalculateAll,
  assignUnassignedRecordToReader,
  addAdminStudentReadingSession,
  updateAdminStudentReadingSession,
  deleteAdminStudentReadingSession,
  deleteAdminStudentBookHistory,
  sanitizeSessionPages,
  persistAdminSingleAccountRestore,
  scanAndRecoverHistoricalDataFromFirestore,
  buildSystemReadingChartSeries,
  buildContinuousWeeksSeries,
  getVietnamDateKey,
  getReadingDayAudit,
  toSafeStr,
  ReaderAnalyticsProfile,
  SystemReadingAnalyticsSummary,
  UnassignedReadingRecord,
  isFirestoreQuotaExhaustedError,
  loadPersistedReadersState,
} from '../../utils/readingAnalytics';
import {
  fetchAllReadingJournalsOnce,
  getCachedReadingJournals,
  getMoodConfig,
  markReadingJournalReadByAdmin,
  matchesStudentIdentity,
} from '../../services/readingJournalService';
import { InteractiveReadingChart } from '../../components/ReadingProgressView';
import { ForensicRecoveryModal } from '../../components/admin/ForensicRecoveryModal';
import {
  AdminPasswordModal,
  AdminPasswordTargetUser,
} from '../../components/admin/AdminPasswordModal';
import type { ForensicCommitResult } from '../../utils/forensicRecovery';
import {
  exportFullLocalStorageBackupJson,
  importFullLocalStorageBackupJson,
} from '../../utils/readingTimerStorage';
import { ADMIN_EMAIL, useAuth } from '../../contexts/AuthContext';
import {
  BarChart3,
  Users,
  Clock,
  BookOpen,
  ShieldCheck,
  Search,
  RefreshCw,
  Eye,
  Award,
  CheckCircle2,
  Library,
  FileSpreadsheet,
  Sparkles,
  Flame,
  X,
  Calendar,
  Download,
  Upload,
  History,
  Pencil,
  Plus,
  Trash2,
  Save,
  MessageSquare,
  Quote,
  Send,
  AlertTriangle,
  KeyRound,
} from 'lucide-react';

interface AdminReadingAnalyticsProps {
  books?: Book[];
  currentBooks?: Book[];
  registrations?: StudentExperimentRegistration[];
  paperSessions?: PaperReadingSession[];
  currentPaperSessions?: PaperReadingSession[];
  currentJournalEntries?: JournalEntry[];
  currentReadingStats?: ReadingStats | null;
  currentUserId?: string;
  currentUserEmail?: string;
  currentUserName?: string;
  externalReaders?: ReaderAnalyticsProfile[];
  readersVersion?: number;
  onRestoreData?: (input: {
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
  }) => ReaderAnalyticsProfile[];
  onOpenUserManagement?: () => void;
}

export const AdminReadingAnalytics: React.FC<AdminReadingAnalyticsProps> = ({
  books,
  currentBooks,
  registrations = [],
  paperSessions,
  currentPaperSessions,
  currentJournalEntries = [],
  currentReadingStats,
  externalReaders,
  readersVersion,
  onRestoreData,
  onOpenUserManagement,
}) => {
  const effectiveBooks = useMemo(
    () => currentBooks || books || [],
    [currentBooks, books]
  );
  const effectivePaperSessions = useMemo(
    () => currentPaperSessions || paperSessions || [],
    [currentPaperSessions, paperSessions]
  );
  const { user, getAdminAuthHeaders } = useAuth();
  const [readers, setReaders] = useState<ReaderAnalyticsProfile[]>(() => {
    if (externalReaders && externalReaders.length > 0) return externalReaders;
    return loadPersistedReadersState();
  });

  useEffect(() => {
    if (externalReaders && externalReaders.length > 0) {
      setReaders(externalReaders);
    }
  }, [externalReaders, readersVersion]);

  const buildLocalSummaryFromReaders = useCallback(
    (list: ReaderAnalyticsProfile[]): SystemReadingAnalyticsSummary => {
      const syncedCharts = buildSystemReadingChartSeries(list);
      return {
        totalReaders: list.length,
        activeReaders7Days: list.filter(
          (p) => p.totalMinutes > 0 || p.booksReadCount > 0
        ).length,
        totalMinutesAllTime: list.reduce((s, p) => s + (Number(p.totalMinutes) || 0), 0),
        totalMinutes7Days: syncedCharts.totalMinutes7Days,
        totalPagesAllTime: list.reduce((s, p) => s + (Number(p.totalPages) || 0), 0),
        totalBooksRead: list.reduce((s, p) => s + (Number(p.booksReadCount) || 0), 0),
        totalSessions: list.reduce((s, p) => s + (Number(p.totalSessions) || 0), 0),
        totalPaperVerifications: list.reduce(
          (s, p) => s + (Number(p.quizzesCompletedCount) || 0),
          0
        ),
        dailySeries7Days: syncedCharts.dailySeries7Days,
        weeklySeries4Weeks: syncedCharts.weeklySeries4Weeks,
        weeklySeries6Weeks: syncedCharts.weeklySeries6Weeks,
        readerProfiles: list,
        unassignedRecords: [],
        rawSourcesDiagnostics: {
          firestoreUsersCount: list.length,
          firestoreReadingProgressCount: 0,
          firestoreReadingSessionsCount: 0,
          firestorePaperSessionsCount: 0,
          khktRegistrationsCount: registrations.length,
          backendReadingSessionsCount: 0,
          localStorageKeysScanned: 0,
          unassignedRecordsCount: 0,
        },
      };
    },
    [registrations.length]
  );

  const [summary, setSummary] = useState<SystemReadingAnalyticsSummary | null>(() => {
    const initial =
      externalReaders && externalReaders.length > 0
        ? externalReaders
        : loadPersistedReadersState();
    return initial.length > 0 ? buildLocalSummaryFromReaders(initial) : null;
  });
  const [hasLoadedFromCloud, setHasLoadedFromCloud] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [isQuotaExceededNotice, setIsQuotaExceededNotice] = useState<boolean>(false);
  const [isCleaning, setIsCleaning] = useState<boolean>(false);
  const [isDeduplicating, setIsDeduplicating] = useState<boolean>(false);
  const [isScanningLegacyHistory, setIsScanningLegacyHistory] = useState<boolean>(false);
  const [isSavingRestore, setIsSavingRestore] = useState<boolean>(false);
  const [cleanSuccessBanner, setCleanSuccessBanner] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterRole, setFilterRole] = useState<'all' | 'active' | 'student' | 'admin'>('all');
  const [selectedProfile, setSelectedProfile] = useState<ReaderAnalyticsProfile | null>(null);
  const [passwordModalTarget, setPasswordModalTarget] = useState<AdminPasswordTargetUser | null>(
    null
  );
  const [detailTab, setDetailTab] = useState<
    'overview' | 'books' | 'sessions' | 'quizzes' | 'journals' | 'edit'
  >('overview');

  const isViewerOwner =
    String(user?.email || '').trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();
  const canShowPasswordButton = useCallback(
    (email?: string | null) =>
      String(email || '').trim().toLowerCase() !== ADMIN_EMAIL.toLowerCase() || isViewerOwner,
    [isViewerOwner]
  );
  const openReaderPasswordModal = useCallback((reader: ReaderAnalyticsProfile) => {
    setPasswordModalTarget({
      id: reader.uid,
      name: reader.name || reader.email || reader.uid,
      email: reader.email || '',
    });
  }, []);
  const [allReadingJournals, setAllReadingJournals] = useState<ReadingJournalDoc[]>(() =>
    getCachedReadingJournals()
  );
  const [journalNoteDrafts, setJournalNoteDrafts] = useState<Record<string, string>>({});
  const [savingJournalNoteId, setSavingJournalNoteId] = useState<string | null>(null);
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState<string>('');
  const [selectedTargetByRecord, setSelectedTargetByRecord] = useState<Record<string, string>>({});
  const [assigningRecordId, setAssigningRecordId] = useState<string | null>(null);
  const [showReadingDayAudit, setShowReadingDayAudit] = useState(false);
  const [readingAuditDate, setReadingAuditDate] = useState("");
  const [adminRestoreUid, setAdminRestoreUid] = useState<string>('');
  const [adminRestoreStreak, setAdminRestoreStreak] = useState<number>(0);
  const [adminRestoreMinutes, setAdminRestoreMinutes] = useState<number>(0);
  const [adminRestoreTotalMinutes, setAdminRestoreTotalMinutes] = useState<number>(0);
  const [adminRestoreTotalPages, setAdminRestoreTotalPages] = useState<number>(0);
  const [adminRestoreDateIso, setAdminRestoreDateIso] = useState<string>(() =>
    getVietnamDateKey()
  );
  const [adminRestoreBookTitle, setAdminRestoreBookTitle] = useState<string>('');
  // State cho tính năng Chỉnh sửa hồ sơ riêng từng học sinh (Admin Profile Editor)
  const [newSessionBookTitle, setNewSessionBookTitle] = useState<string>('');
  const [newSessionAuthor, setNewSessionAuthor] = useState<string>('Tác giả');
  const [newSessionFormat, setNewSessionFormat] = useState<'Ebook' | 'Sách giấy' | 'Thư viện trường'>('Ebook');
  const [newSessionMinutes, setNewSessionMinutes] = useState<number>(25);
  const [newSessionPages, setNewSessionPages] = useState<number>(21);
  const [newSessionDateIso, setNewSessionDateIso] = useState<string>(() =>
    getVietnamDateKey()
  );
  const [newSessionQuizScore, setNewSessionQuizScore] = useState<string>('');
  const [newSessionNote, setNewSessionNote] = useState<string>('');
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editMinutesVal, setEditMinutesVal] = useState<number>(20);
  const [editPagesVal, setEditPagesVal] = useState<number>(17);
  const [editQuizVal, setEditQuizVal] = useState<string>('');
  const [isSavingProfileEdit, setIsSavingProfileEdit] = useState<boolean>(false);
  const [profileEditMessage, setProfileEditMessage] = useState<string | null>(null);
  const [showForensicRecoveryModal, setShowForensicRecoveryModal] = useState<boolean>(false);
  const backupFileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Nạp bộ nhớ đệm trước rồi đồng bộ toàn bộ nhật ký thực tế từ máy chủ
  useEffect(() => {
    let active = true;
    setAllReadingJournals(getCachedReadingJournals());
    fetchAllReadingJournalsOnce()
      .then((items) => {
        if (active) setAllReadingJournals(items);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const selectedStudentJournals = useMemo(() => {
    if (!selectedProfile) return [];
    return allReadingJournals.filter((j) =>
      matchesStudentIdentity(j, {
        userId: selectedProfile.uid,
        aliasUids: selectedProfile.aliasUids,
        userEmail: selectedProfile.email,
        userName: selectedProfile.name,
        cccdNumber: selectedProfile.cccdNumber,
      })
    );
  }, [allReadingJournals, selectedProfile]);

  // Lưu props mới nhất vào ref để loadSystemAnalytics giữ tham chiếu ổn định,
  // TUYỆT ĐỐI KHÔNG gây vòng lặp hủy/đăng ký lại onSnapshot và re-fetch liên tục khi App.tsx cập nhật state
  const latestPropsRef = useRef({
    effectiveBooks,
    registrations,
    effectivePaperSessions,
    currentJournalEntries,
    currentReadingStats,
    user,
    getAdminAuthHeaders,
  });
  latestPropsRef.current = {
    effectiveBooks,
    registrations,
    effectivePaperSessions,
    currentJournalEntries,
    currentReadingStats,
    user,
    getAdminAuthHeaders,
  };

  const isFetchingRef = useRef<boolean>(false);
  const lastFetchCompletedAtRef = useRef<number>(0);

  const loadSystemAnalytics = useCallback(async (silent = false) => {
    if (isFetchingRef.current) {
      return;
    }
    if (silent && Date.now() - lastFetchCompletedAtRef.current < 1500) {
      return;
    }

    isFetchingRef.current = true;
    if (!silent) {
      setIsLoading(true);
      setAnalyticsError(null);
      setIsQuotaExceededNotice(false);
    }

    try {
      const props = latestPropsRef.current;
      let headers: Record<string, string> = {};
      try {
        headers = await props.getAdminAuthHeaders();
      } catch (authHeaderErr) {
        console.warn('[AdminReadingAnalytics] Không lấy được adminAuthHeaders:', authHeaderErr);
      }

      const result = await fetchAndAggregateSystemReadingAnalytics({
        currentBooks: props.effectiveBooks,
        currentRegistrations: props.registrations,
        currentPaperSessions: props.effectivePaperSessions,
        currentJournalEntries: props.currentJournalEntries,
        currentReadingStats: props.currentReadingStats,
        currentUser: props.user
          ? {
              uid: props.user.uid,
              name: props.user.name,
              email: props.user.email || '',
              role: props.user.role,
            }
          : null,
        adminAuthHeaders: headers,
      });

      const finalReaders = Array.isArray(result.readerProfiles) ? result.readerProfiles : [];

      // Nếu cạn hạn mức Firestore mà kết quả trả về rỗng -> giữ nguyên danh sách cached đang hiển thị
      if (result.quotaExceeded && finalReaders.length === 0) {
        setIsQuotaExceededNotice(true);
        setAnalyticsError(
          result.fetchErrors?.[0] ||
            'Cloud Firestore đã đạt hạn mức đọc miễn phí trong ngày (resource-exhausted). Hạn mức sẽ tự đặt lại theo ngày (~14:00–15:00 giờ Việt Nam).'
        );
        return;
      }

      const syncedCharts = buildSystemReadingChartSeries(finalReaders);

      setReaders(finalReaders);
      setSummary({
        ...result,
        readerProfiles: finalReaders,
        totalReaders: finalReaders.length,
        activeReaders7Days: finalReaders.filter(
          (p) => p.totalMinutes > 0 || p.booksReadCount > 0
        ).length,
        totalMinutesAllTime: finalReaders.reduce((s, p) => s + (Number(p.totalMinutes) || 0), 0),
        totalMinutes7Days: syncedCharts.totalMinutes7Days,
        dailySeries7Days: syncedCharts.dailySeries7Days,
        weeklySeries4Weeks: syncedCharts.weeklySeries4Weeks,
        weeklySeries6Weeks: syncedCharts.weeklySeries6Weeks,
        totalPagesAllTime: finalReaders.reduce((s, p) => s + (Number(p.totalPages) || 0), 0),
        totalBooksRead: finalReaders.reduce((s, p) => s + (Number(p.booksReadCount) || 0), 0),
        totalSessions: finalReaders.reduce((s, p) => s + (Number(p.totalSessions) || 0), 0),
      });
      setSelectedProfile((prev) => {
        if (!prev) return null;
        const updated = finalReaders.find((r) => r.uid === prev.uid);
        return updated || null;
      });
      setAllReadingJournals(getCachedReadingJournals());
      void fetchAllReadingJournalsOnce()
        .then((items) => setAllReadingJournals(items))
        .catch(() => {});
      setHasLoadedFromCloud(true);
      setLastUpdatedLabel(new Date().toLocaleTimeString('vi-VN'));

      if (Array.isArray(result.fetchErrors) && result.fetchErrors.length > 0) {
        const joinedErrors = result.fetchErrors.join(' | ');
        const isQuota = Boolean(result.quotaExceeded) || isFirestoreQuotaExhaustedError(joinedErrors);
        setIsQuotaExceededNotice(isQuota);
        console.warn('[AdminReadingAnalytics] Cảnh báo tải dữ liệu Firestore:', joinedErrors);
        setAnalyticsError(joinedErrors);
      } else {
        setIsQuotaExceededNotice(false);
        setAnalyticsError(null);
      }
    } catch (err) {
      const isQuota = isFirestoreQuotaExhaustedError(err);
      setIsQuotaExceededNotice(isQuota);
      if (isQuota) {
        console.warn('[AdminReadingAnalytics] Cloud Firestore đã đạt hạn mức đọc miễn phí trong ngày.');
        setAnalyticsError(
          'Cloud Firestore đã đạt hạn mức đọc miễn phí trong ngày (resource-exhausted). Hạn mức sẽ tự đặt lại theo ngày (~14:00–15:00 giờ Việt Nam).'
        );
      } else {
        const errObj = err as any;
        const errCode = toSafeStr(errObj?.code);
        const errMsg =
          toSafeStr(errObj?.message) || toSafeStr(err) || 'Lỗi không xác định khi tải dữ liệu phân tích';
        const displayErr = errCode ? `${errCode}: ${errMsg}` : errMsg;
        console.warn('[AdminReadingAnalytics] Cảnh báo khi tải dữ liệu phân tích đọc sách:', displayErr);
        setAnalyticsError(displayErr);
      }
    } finally {
      lastFetchCompletedAtRef.current = Date.now();
      isFetchingRef.current = false;
      if (!silent) setIsLoading(false);
    }
  }, []);

  // Tự động tải dữ liệu mới nhất từ Cloud SQL ngay khi mở trang Phân tích (không còn giới hạn hạn mức Firestore)
  const hasAutoLoadedRef = useRef<boolean>(false);
  useEffect(() => {
    if (hasAutoLoadedRef.current) return;
    if (!user) return;
    hasAutoLoadedRef.current = true;
    void loadSystemAnalytics(false);
  }, [user, loadSystemAnalytics]);

  useEffect(() => {
    if (!user) return;
    const refreshOnFocus = () => { void loadSystemAnalytics(true); };
    window.addEventListener('focus', refreshOnFocus);
    return () => window.removeEventListener('focus', refreshOnFocus);
  }, [user, loadSystemAnalytics]);

  // Each load reads the full system snapshot. Refresh only on opening the page,
  // explicit requests, or completed data edits so an open report can stay idle.

  // Nút công cụ Quét & Khôi phục dữ liệu lịch sử thực tế (Không bơm dữ liệu mẫu)
  const handleCleanAndRecalculateRealData = async () => {
    setIsCleaning(true);
    setCleanSuccessBanner(null);
    try {
      await cleanDuplicateReadingHistoryAndRecalculateAll(readers);
      await cleanAndRecalculateSystemAnalytics({
        adminEmail: user?.email || 'doanthanhsang26@gmail.com',
        adminUid: user?.uid || '',
      });
      await loadSystemAnalytics(false);
      setCleanSuccessBanner(
        'Đã làm sạch dữ liệu mẫu/trùng lặp và tính lại chính xác 100% dữ liệu đọc thực tế cho từng tài khoản!'
      );
    } catch (err) {
      console.warn('Lỗi khi đồng bộ và khôi phục dữ liệu lịch sử:', err);
    } finally {
      setIsCleaning(false);
    }
  };

  // Nút "Dọn dữ liệu trùng lặp": Quét toàn bộ tài khoản, gộp/xóa các bản ghi trùng ngày & trùng tên sách, tính lại totalMinutes, minutesToday, streak
  const handleCleanDuplicateData = async () => {
    if (isDeduplicating) return;
    setIsDeduplicating(true);
    setCleanSuccessBanner(null);
    try {
      const res = await cleanDuplicateReadingHistoryAndRecalculateAll(readers);
      const cleanedReaders = res.nextReaders;
      const syncedCharts = buildSystemReadingChartSeries(cleanedReaders);
      setReaders(cleanedReaders);
      setSummary((prev) =>
        prev
          ? {
              ...prev,
              readerProfiles: cleanedReaders,
              totalReaders: cleanedReaders.length,
              activeReaders7Days: cleanedReaders.filter(
                (p) => p.totalMinutes > 0 || p.booksReadCount > 0
              ).length,
              totalMinutesAllTime: cleanedReaders.reduce((s, p) => s + p.totalMinutes, 0),
              totalMinutes7Days: syncedCharts.totalMinutes7Days,
              dailySeries7Days: syncedCharts.dailySeries7Days,
              weeklySeries4Weeks: syncedCharts.weeklySeries4Weeks,
              weeklySeries6Weeks: syncedCharts.weeklySeries6Weeks,
              totalPagesAllTime: cleanedReaders.reduce((s, p) => s + p.totalPages, 0),
              totalBooksRead: cleanedReaders.reduce((s, p) => s + p.booksReadCount, 0),
              totalSessions: cleanedReaders.reduce((s, p) => s + p.totalSessions, 0),
            }
          : prev
      );
      if (selectedProfile) {
        const updatedSelected = cleanedReaders.find((r) => r.uid === selectedProfile.uid);
        if (updatedSelected) {
          setSelectedProfile(updatedSelected);
        }
      }
      if (adminRestoreUid) {
        const currentSelected = cleanedReaders.find((r) => r.uid === adminRestoreUid);
        if (currentSelected) {
          setAdminRestoreTotalMinutes(currentSelected.totalMinutes);
          setAdminRestoreTotalPages(currentSelected.totalPages);
          setAdminRestoreStreak(currentSelected.currentStreak);
        }
      }
      setLastUpdatedLabel(new Date().toLocaleTimeString('vi-VN'));
      setCleanSuccessBanner(
        `Đã dọn dữ liệu trùng lặp thành công cho ${res.accountsCleanedCount} tài khoản (loại bỏ ${res.removedDuplicatesCount} bản ghi trùng ngày/trùng sách) và tính lại chính xác Tổng số phút, Số lượt đọc, Hôm nay & Chuỗi ngày đọc!`
      );
    } catch (err) {
      console.warn('Lỗi khi dọn dữ liệu trùng lặp:', err);
    } finally {
      setIsDeduplicating(false);
    }
  };

  // Nút "Quét & khôi phục lịch sử cũ": Mở cửa sổ Đối chiếu & Khôi phục Đa nguồn (quét chỉ đọc 4 nguồn + nhập JSON/CSV/Excel -> xem bảng so sánh trước -> duyệt ghi chọn lọc lên Firestore)
  const handleScanAndRecoverLegacyHistory = () => {
    setCleanSuccessBanner(null);
    setShowForensicRecoveryModal(true);
  };

  const handleForensicCommitComplete = async (result: ForensicCommitResult) => {
    await loadSystemAnalytics(false);
    setLastUpdatedLabel(new Date().toLocaleTimeString('vi-VN'));
    if (result.failedItems.length === 0) {
      setCleanSuccessBanner(
        `Đã khôi phục và ghi đồng bộ thành công ${result.succeededCount}/${result.attemptedCount} học sinh lên Cloud Firestore (+${result.totalMinutesRestored.toLocaleString('vi-VN')} phút đọc, +${result.totalDaysRestored} ngày lịch sử & cập nhật lại Chuỗi ngày đọc)!`
      );
    } else {
      setCleanSuccessBanner(
        `Đã ghi khôi phục ${result.succeededCount}/${result.attemptedCount} học sinh lên Cloud Firestore (${result.failedItems.length} tài khoản gặp lỗi: ${result.failedItems[0]?.name} - ${result.failedItems[0]?.error}).`
      );
    }
  };

  const allRecoverableReaders = useMemo(() => {
    return readers;
  }, [readers]);

  const assignableReaders = useMemo(() => {
    return readers.filter((r) => r.role !== 'admin');
  }, [readers]);

  const handleAdminSingleAccountRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedUserId = adminRestoreUid.trim();
    // 1. Bắt buộc phải chọn đúng 1 học sinh cụ thể và khóa chống bấm đúp
    if (!selectedUserId || isSavingRestore) return;

    const targetReader = allRecoverableReaders.find((r) => r.uid === selectedUserId);
    if (!targetReader) return;

    setIsSavingRestore(true);
    setAnalyticsError(null);
    setCleanSuccessBanner(null);
    try {
      const targetName = targetReader.name || 'Độc giả READ+';
      const targetClass = targetReader.className || '';
      // TUYỆT ĐỐI KHÔNG fallback sang email của Admin đang đăng nhập để tránh nhân bản dữ liệu sang tài khoản khác
      const targetEmail = targetReader.email || '';
      const cleanDayMinutes = Math.max(0, Math.round(Number(adminRestoreMinutes) || 0));
      const cleanDateIso = getVietnamDateKey(adminRestoreDateIso || getVietnamDateKey());
      const cleanBookTitle =
        adminRestoreBookTitle.trim() ||
        targetReader.booksReadList[0]?.title ||
        'Sách đang đọc trên READ+';
      const cleanBookAuthor =
        targetReader.booksReadList[0]?.author || 'Thư viện READ+';

      const directTotalMinutes = Math.max(0, Math.round(Number(adminRestoreTotalMinutes) || 0));
      const directTotalPages = Math.max(0, Math.round(Number(adminRestoreTotalPages) || 0));
      const directStreak = Math.max(0, Math.round(Number(adminRestoreStreak) || 0));

      // 2. Lưu tuần tự & await lên Cloud SQL cho đúng 1 học sinh được chọn (selectedUserId)
      const { nextReaders, updatedReader } = await persistAdminSingleAccountRestore(readers, {
        uid: selectedUserId,
        historicalDateIso: cleanDateIso,
        dayMinutes: cleanDayMinutes,
        bookTitle: cleanBookTitle,
        bookAuthor: cleanBookAuthor,
        totalMinutes: directTotalMinutes,
        totalPages: directTotalPages,
        streak: directStreak,
        isDirectAdminOverride: true,
      });

      const finalTotalMinutes = updatedReader.totalMinutes;
      const finalTotalPages = updatedReader.totalPages;
      const finalStreak = updatedReader.currentStreak;

      // 3. Đồng bộ state cục bộ ở App.tsx (không bắn request mạng trùng lặp)
      if (onRestoreData) {
        onRestoreData({
          uid: selectedUserId,
          displayName: targetName,
          className: targetClass,
          email: targetEmail,
          totalMinutes: finalTotalMinutes,
          totalPages: finalTotalPages,
          streak: finalStreak,
          historicalDateIso: cleanDateIso,
          dayMinutes: cleanDayMinutes,
          bookTitle: cleanBookTitle,
          bookAuthor: cleanBookAuthor,
        });
      }

      // 4. Cập nhật state hiển thị ngay lập tức trên UI rồi tải lại từ Cloud SQL để kiểm chứng
      setAdminRestoreTotalMinutes(finalTotalMinutes);
      setAdminRestoreTotalPages(finalTotalPages);
      setAdminRestoreStreak(finalStreak);

      const syncedCharts = buildSystemReadingChartSeries(nextReaders);
      setReaders(nextReaders);
      setSummary((prev) =>
        prev
          ? {
              ...prev,
              readerProfiles: nextReaders,
              totalReaders: nextReaders.length,
              activeReaders7Days: nextReaders.filter(
                (p) => p.totalMinutes > 0 || p.booksReadCount > 0
              ).length,
              totalMinutesAllTime: nextReaders.reduce((s, p) => s + p.totalMinutes, 0),
              totalMinutes7Days: syncedCharts.totalMinutes7Days,
              dailySeries7Days: syncedCharts.dailySeries7Days,
              weeklySeries4Weeks: syncedCharts.weeklySeries4Weeks,
              weeklySeries6Weeks: syncedCharts.weeklySeries6Weeks,
              totalPagesAllTime: nextReaders.reduce((s, p) => s + p.totalPages, 0),
              totalBooksRead: nextReaders.reduce((s, p) => s + p.booksReadCount, 0),
              totalSessions: nextReaders.reduce((s, p) => s + p.totalSessions, 0),
            }
          : prev
      );
      if (selectedProfile?.uid === selectedUserId) {
        setSelectedProfile(updatedReader);
      }

      await loadSystemAnalytics(true);
      setLastUpdatedLabel(new Date().toLocaleTimeString('vi-VN'));
      setCleanSuccessBanner(
        `Đã lưu & khôi phục thành công cho ${targetName}: ${finalTotalMinutes} phút, ${finalTotalPages} trang, chuỗi ${finalStreak} ngày${
          cleanDayMinutes > 0
            ? ` (Đã ghi đè ngày ${cleanDateIso}: ${cleanDayMinutes} phút — ${cleanBookTitle})`
            : ''
        }!`
      );
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : 'Lỗi kết nối hoặc máy chủ từ chối ghi dữ liệu.';
      setAnalyticsError(`Không thể lưu khôi phục lên máy chủ: ${errMsg}`);
    } finally {
      setIsSavingRestore(false);
    }
  };

  const handleExportJsonBackup = () => {
    try {
      const info = exportFullLocalStorageBackupJson();
      setCleanSuccessBanner(
        `Đã xuất file sao lưu "${info.filename}" (${info.keysCount} phân vùng dữ liệu) thành công! Bạn có thể dùng file này để khôi phục bất cứ lúc nào.`
      );
    } catch (err) {
      console.warn('Lỗi khi xuất file sao lưu JSON:', err);
    }
  };

  const handleImportJsonBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = importFullLocalStorageBackupJson(text);
      await loadSystemAnalytics(false);
      setCleanSuccessBanner(result.message);
    } catch (err) {
      console.warn('Lỗi khi nhập file sao lưu JSON:', err);
      setCleanSuccessBanner('Không thể đọc file sao lưu (.json). Vui lòng kiểm tra lại định dạng file.');
    } finally {
      if (backupFileInputRef.current) {
        backupFileInputRef.current.value = '';
      }
    }
  };

  const handleAssignRecord = async (record: UnassignedReadingRecord) => {
    if (!readers.length) return;
    const targetUid = selectedTargetByRecord[record.id];
    const targetReader = readers.find((r) => r.uid === targetUid);
    if (!targetReader) return;

    setAssigningRecordId(record.id);
    try {
      await assignUnassignedRecordToReader({
        record,
        targetReader,
      });
      await loadSystemAnalytics(false);
      setCleanSuccessBanner(
        `Đã gán thành công phiên đọc "${record.bookTitle}" (${record.minutes} phút) cho độc giả ${targetReader.name}!`
      );
    } catch (err) {
      console.warn('Lỗi khi gán phiên đọc:', err);
    } finally {
      setAssigningRecordId(null);
    }
  };

  // Nguồn chuẩn duy nhất cho Biểu đồ 7 ngày / 6 tuần & KPI "7 ngày qua" (đồng bộ 100% từ danh sách học sinh đã hợp nhất)
  const syncedSystemCharts = useMemo(() => {
    if (Array.isArray(readers) && readers.length > 0) {
      return buildSystemReadingChartSeries(readers);
    }
    const fallbackDaily = summary?.dailySeries7Days || [];
    const fallbackWeekly4 = summary?.weeklySeries4Weeks || [];
    const fallbackWeekly6 = summary?.weeklySeries6Weeks || fallbackWeekly4;
    return {
      dailySeries7Days: fallbackDaily,
      weeklySeries4Weeks: fallbackWeekly4,
      weeklySeries6Weeks: fallbackWeekly6,
      totalMinutes7Days: fallbackDaily.reduce((sum, d) => sum + (Number(d?.minutes) || 0), 0),
      totalSessions7Days: fallbackDaily.reduce((sum, d) => sum + (Number(d?.sessions) || 0), 0),
      totalPages7Days: fallbackDaily.reduce((sum, d) => sum + (Number(d?.pages) || 0), 0),
    };
  }, [readers, summary]);

  const selectedProfileWeeklySeries6Weeks = useMemo(() => {
    if (!selectedProfile) return [];
    if (
      Array.isArray(selectedProfile.weeklySeries6Weeks) &&
      selectedProfile.weeklySeries6Weeks.length === 6
    ) {
      return selectedProfile.weeklySeries6Weeks;
    }
    return buildContinuousWeeksSeries(
      selectedProfile.rawSessions || [],
      new Date(),
      selectedProfile.dailyHistory,
      6
    );
  }, [selectedProfile]);

  const overviewReaders = readers.filter((reader) => reader.role !== 'admin');
  const overviewAdmins = readers.length - overviewReaders.length;

  const filteredReaders = useMemo(() => {
    if (!Array.isArray(readers) || readers.length === 0) return [];
    const q = toSafeStr(searchQuery).toLowerCase();
    return readers.filter((profile) => {
      if (!profile || typeof profile !== 'object') return false;
      const roleStr = toSafeStr(profile.role).toLowerCase();

      if (
        filterRole === 'active' &&
        (Number(profile.totalMinutes) || 0) <= 0 &&
        (Number(profile.totalSessions) || 0) <= 0 &&
        (Number(profile.booksReadCount) || 0) <= 0 &&
        (Number(profile.quizzesCompletedCount) || 0) <= 0
      ) {
        return false;
      }
      // Ở tab 'all' (mặc định): TUYỆT ĐỐI KHÔNG lọc bỏ bản ghi có role rỗng hoặc role === 'user' / 'reader' / 'student' / 'admin'.
      // Ở tab 'student': bao gồm học sinh, user, reader hoặc bản ghi chưa gán role (miễn không phải admin).
      if (filterRole === 'student' && roleStr === 'admin') return false;
      if (filterRole === 'admin' && roleStr !== 'admin') return false;

      if (!q) return true;
      const matchName = toSafeStr(profile.name).toLowerCase().includes(q);
      const matchEmail = toSafeStr(profile.email).toLowerCase().includes(q);
      const matchClass = toSafeStr(profile.className).toLowerCase().includes(q);
      const matchCccd = toSafeStr(profile.cccdNumber).toLowerCase().includes(q);
      const matchBook =
        Array.isArray(profile.booksReadList) &&
        profile.booksReadList.some((b) => toSafeStr(b?.title).toLowerCase().includes(q));
      return matchName || matchEmail || matchClass || matchCccd || matchBook;
    });
  }, [readers, searchQuery, filterRole]);

  const handleExportCsv = () => {
    if (!filteredReaders.length) return;
    const headers = [
      'STT',
      'Họ và Tên Độc giả',
      'Email / Định danh',
      'Số CCCD / Mã HS',
      'Vai trò',
      'Lớp / Trường',
      'Tổng phút đã đọc',
      'Phút đọc 7 ngày qua',
      'Tổng trang đã đọc',
      'Số sách đã đọc thực tế',
      'Số sách mượn thư viện',
      'Số bài xác minh / Quiz',
      'Điểm xác minh TB (%)',
      'Hoạt động gần nhất',
      'Danh sách sách đã đọc',
    ];

    const rows = filteredReaders.map((r, idx) => [
      idx + 1,
      `"${(r.name || '').replace(/"/g, '""')}"`,
      `"${(r.email || r.uid || '').replace(/"/g, '""')}"`,
      `"${(r.cccdNumber || '').replace(/"/g, '""')}"`,
      r.role === 'admin' ? 'Quản trị viên' : r.role === 'student' ? 'Học sinh KHKT' : 'Độc giả',
      `"${[r.className, r.school].filter(Boolean).join(' - ')}"`,
      r.totalMinutes,
      r.minutesThisWeek,
      r.totalPages,
      r.booksReadCount,
      r.booksBorrowedCount,
      r.quizzesCompletedCount,
      r.avgVerificationScore !== null ? `${r.avgVerificationScore}%` : 'Chưa có',
      r.lastActiveLabel,
      `"${r.booksReadList
        .map((b) => `${b.title} (${b.minutesSpent}p)`)
        .join('; ')
        .replace(/"/g, '""')}"`,
    ]);

    const csvContent =
      '\uFEFF' + [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `READPLUS_Thong_Ke_Doc_Sach_${getVietnamDateKey()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-[#1B4332] via-[#1E5E3A] to-emerald-900 rounded-3xl p-5 sm:p-7 text-white shadow-lg relative overflow-hidden">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-xs text-[11px] font-bold uppercase tracking-wider text-emerald-200">
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Trung tâm Phân tích & Khôi phục Lịch sử Đọc sách Đa nguồn</span>
            </div>
            <h2 className="font-serif font-bold text-xl sm:text-2xl text-white">
              Thống kê Tiến trình Đọc sách & Hồ sơ Độc giả Thực tế
            </h2>
            <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed">
              Bảo toàn tuyệt đối 100% dữ liệu lịch sử: Tự động quét và cộng gộp từ tất cả các nguồn
              (Phiên đọc trực tuyến, Camera sách giấy, Tủ sách cá nhân, Tiến trình đọc, Bài Quiz &
              Nhật ký đọc) với cơ chế khớp danh tính linh hoạt (UID, Email, Username, Họ tên không dấu,
              CCCD).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleScanAndRecoverLegacyHistory}
              disabled={isScanningLegacyHistory || isDeduplicating || isCleaning || isLoading}
              className="px-4 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-extrabold inline-flex items-center gap-2 transition-all cursor-pointer shadow-md disabled:opacity-60"
              title="Quét toàn bộ các bản ghi phiên đọc và document phụ trên Firestore khớp Email/CCCD, gom tất cả các ngày học sinh đã từng đọc trong quá khứ để gộp vào dailyHistory và tự động tính lại streak"
            >
              <History className={`w-4 h-4 ${isScanningLegacyHistory ? 'animate-spin' : ''}`} />
              <span>
                {isScanningLegacyHistory
                  ? 'Đang quét lịch sử cũ...'
                  : 'Quét & khôi phục lịch sử cũ'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleCleanDuplicateData}
              disabled={isDeduplicating || isCleaning || isLoading}
              className="px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-extrabold inline-flex items-center gap-2 transition-all cursor-pointer shadow-md disabled:opacity-60"
              title="Quét toàn bộ tài khoản, gộp/xóa các bản ghi lịch sử đọc bị trùng ngày & trùng tên sách, sau đó tính lại chính xác totalMinutes, minutesToday và streak"
            >
              <Trash2 className={`w-4 h-4 ${isDeduplicating ? 'animate-spin' : ''}`} />
              <span>
                {isDeduplicating
                  ? 'Đang dọn trùng lặp...'
                  : 'Dọn dữ liệu trùng lặp'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleCleanAndRecalculateRealData}
              disabled={isCleaning || isDeduplicating || isLoading}
              className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-2 transition-all cursor-pointer shadow-md disabled:opacity-60"
              title="Quét và tính lại toàn bộ dữ liệu lịch sử thực tế của từng tài khoản"
            >
              <Sparkles className={`w-4 h-4 ${isCleaning ? 'animate-spin' : ''}`} />
              <span>
                {isCleaning
                  ? 'Đang quét & tính lại...'
                  : 'Đồng bộ & Tính lại dữ liệu thực'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => loadSystemAnalytics(false)}
              disabled={isLoading || isCleaning || isDeduplicating}
              className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer backdrop-blur-xs border border-white/20"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Làm mới</span>
            </button>

            <button
              type="button"
              onClick={handleExportJsonBackup}
              className="px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer backdrop-blur-xs border border-white/25"
              title="Tải toàn bộ dữ liệu đọc sách trong localStorage về máy dưới dạng file .json"
            >
              <Download className="w-4 h-4 text-amber-300" />
              <span>Xuất file sao lưu (.json)</span>
            </button>

            <button
              type="button"
              onClick={() => backupFileInputRef.current?.click()}
              className="px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer backdrop-blur-xs border border-white/25"
              title="Tải file sao lưu .json lên để khôi phục dữ liệu đọc sách trong 1 giây"
            >
              <Upload className="w-4 h-4 text-emerald-300" />
              <span>Nhập file sao lưu (.json)</span>
            </button>
            <input
              ref={backupFileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportJsonBackupFile}
              className="hidden"
            />

            <button
              type="button"
              onClick={handleExportCsv}
              className="px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-2 transition-colors cursor-pointer shadow-sm"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Xuất Báo cáo CSV</span>
            </button>
          </div>
        </div>

        <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-100/90">
          <span>
            {hasLoadedFromCloud
              ? 'Đã nạp dữ liệu mới nhất trực tiếp từ Cloud SQL PostgreSQL.'
              : isLoading
              ? 'Đang tải dữ liệu độc giả từ Cloud SQL PostgreSQL...'
              : 'Dữ liệu độc giả được lưu trực tiếp trên Cloud SQL PostgreSQL. Bấm "Làm mới" bất cứ lúc nào để cập nhật.'}
          </span>
          {lastUpdatedLabel && <span>Cập nhật lúc: {lastUpdatedLabel}</span>}
          <span>Bấm “Làm mới” để xem dữ liệu mới nhất.</span>
        </div>
      </div>

      {/* Thông báo sau khi bấm "Đồng bộ & Khôi phục lịch sử đọc" */}
      {cleanSuccessBanner && (
        <div className="bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold text-emerald-900 dark:text-emerald-200 shadow-xs">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{cleanSuccessBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setCleanSuccessBanner(null)}
            className="text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:underline shrink-0 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-stone-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center gap-1.5 text-stone-500 dark:text-slate-400 text-[11px] font-bold uppercase">
            <Users className="w-3.5 h-3.5 text-emerald-600" />
            <span>Tổng học sinh & độc giả</span>
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-black text-stone-900 dark:text-white">
            {summary ? overviewReaders.length : '—'}
          </p>
          <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
            {overviewReaders.filter((reader) => reader.totalMinutes > 0 || reader.booksReadCount > 0).length} có dữ liệu đọc · {overviewAdmins} quản trị viên
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-stone-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center gap-1.5 text-stone-500 dark:text-slate-400 text-[11px] font-bold uppercase">
            <Clock className="w-3.5 h-3.5 text-emerald-600" />
            <span>Tổng phút đọc</span>
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-black text-emerald-700 dark:text-emerald-400">
            {summary?.totalMinutesAllTime ?? 0}{' '}
            <span className="text-xs font-semibold">phút</span>
          </p>
          <span className="text-[11px] text-stone-500 dark:text-slate-400">
            7 ngày qua: <strong>{syncedSystemCharts.totalMinutes7Days} phút</strong>
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-stone-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center gap-1.5 text-stone-500 dark:text-slate-400 text-[11px] font-bold uppercase">
            <BookOpen className="w-3.5 h-3.5 text-blue-600" />
            <span>Sách đã đọc</span>
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-black text-stone-900 dark:text-white">
            {summary?.totalBooksRead ?? 0}{' '}
            <span className="text-xs font-semibold text-stone-500">lượt sách</span>
          </p>
          <span className="text-[11px] text-stone-500 dark:text-slate-400">
            Gom từ mọi nguồn lịch sử
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-stone-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center gap-1.5 text-stone-500 dark:text-slate-400 text-[11px] font-bold uppercase">
            <Library className="w-3.5 h-3.5 text-indigo-600" />
            <span>Tổng trang đọc</span>
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-black text-stone-900 dark:text-white">
            {summary?.totalPagesAllTime ?? 0}{' '}
            <span className="text-xs font-semibold text-stone-500">trang</span>
          </p>
          <span className="text-[11px] text-stone-500 dark:text-slate-400">
            Sách điện tử & Sách giấy
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-stone-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center gap-1.5 text-stone-500 dark:text-slate-400 text-[11px] font-bold uppercase">
            <Flame className="w-3.5 h-3.5 text-amber-500" />
            <span>Tổng phiên đọc</span>
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-black text-stone-900 dark:text-white">
            {summary?.totalSessions ?? 0}{' '}
            <span className="text-xs font-semibold text-stone-500">phiên</span>
          </p>
          <span className="text-[11px] text-stone-500 dark:text-slate-400">
            Ghi nhận tự động & Khôi phục
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-stone-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center gap-1.5 text-stone-500 dark:text-slate-400 text-[11px] font-bold uppercase">
            <Award className="w-3.5 h-3.5 text-purple-600" />
            <span>Xác minh & Quiz</span>
          </div>
          <p className="mt-1.5 text-xl sm:text-2xl font-black text-purple-700 dark:text-purple-400">
            {summary?.totalPaperVerifications ?? 0}{' '}
            <span className="text-xs font-semibold">bài</span>
          </p>
          <span className="text-[11px] text-stone-500 dark:text-slate-400">
            Quiz, Camera & Nhật ký đọc
          </span>
        </div>
      </div>

      {/* System-wide Interactive Charts (7 Days & 6 Weeks) */}
      {(summary || readers.length > 0) && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h3 className="font-serif font-bold text-base sm:text-lg text-stone-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[#1B4332] dark:text-emerald-400" />
              <span>1. Biểu đồ Tổng thời gian & Sách đọc Toàn hệ thống (Theo Ngày & Tuần)</span>
            </h3>
          </div>
          <InteractiveReadingChart
            dailySeries={syncedSystemCharts.dailySeries7Days}
            weeklySeries={syncedSystemCharts.weeklySeries6Weeks}
            title="Biểu đồ Thời gian đọc Toàn hệ thống"
            subtitle="Tổng hợp số phút đọc, số trang và số đầu sách của toàn bộ độc giả theo 7 ngày gần nhất và 6 tuần gần nhất"
          />
          <details onToggle={(event) => setShowReadingDayAudit(event.currentTarget.open)} className="rounded-xl border border-stone-200 p-3 dark:border-stone-700">
            <summary className="cursor-pointer font-semibold">Đối soát phút đọc theo ngày</summary>
            {showReadingDayAudit && (() => {
              const days = syncedSystemCharts.dailySeries7Days;
              const selectedDay = days.some((day) => day.dateIso === readingAuditDate)
                ? readingAuditDate : days.at(-1)?.dateIso || getVietnamDateKey();
              const rows = getReadingDayAudit(readers, selectedDay);
              return (
                <div className="mt-3 space-y-3 overflow-x-auto">
                  <label className="flex items-center gap-2 text-sm">
                    Ngày đọc
                    <select value={selectedDay} onChange={(event) => setReadingAuditDate(event.target.value)} className="rounded border border-stone-300 bg-transparent p-1">
                      {days.map((day) => <option key={day.dateIso} value={day.dateIso}>{day.dateIso}</option>)}
                    </select>
                  </label>
                  {!rows.length ? <p className="text-sm">Không có phút đọc được ghi nhận cho ngày này.</p> : (
                    <table className="w-full text-left text-sm">
                      <thead><tr><th>Độc giả và phiên đọc</th><th>Phút theo phiên</th><th>Phút trong hồ sơ</th><th>Phút lên biểu đồ</th></tr></thead>
                      <tbody>{rows.map((row) => (
                        <tr key={row.uid} className="border-t border-stone-200 align-top dark:border-stone-700">
                          <td className="py-2 pr-4">
                            <details>
                              <summary>{row.name} · {row.sessions.length} phiên</summary>
                              {row.sessions.length ? <ul className="pl-4">{row.sessions.map((session) => (
                                <li key={session.id}>{session.bookTitle} · {session.minutes} phút · {session.source} · {session.id}</li>
                              ))}</ul> : <p>Chỉ có lịch sử theo ngày trong hồ sơ.</p>}
                            </details>
                          </td>
                          <td>{row.sessionMinutes}</td><td>{row.historyMinutes}</td><td>{row.minutes}</td>
                        </tr>
                      ))}</tbody>
                      <tfoot><tr className="border-t font-semibold"><td>Tổng</td>
                        <td>{rows.reduce((sum, row) => sum + row.sessionMinutes, 0)}</td>
                        <td>{rows.reduce((sum, row) => sum + row.historyMinutes, 0)}</td>
                        <td>{rows.reduce((sum, row) => sum + row.minutes, 0)}</td>
                      </tr></tfoot>
                    </table>
                  )}
                </div>
              );
            })()}
          </details>
        </div>
      )}

      {/* Banner cảnh báo Quota hoặc lỗi tải dữ liệu Firestore */}
      {analyticsError && (
        <div
          role="alert"
          className={`rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm shadow-sm border ${
            isQuotaExceededNotice
              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-100'
              : 'bg-red-50 dark:bg-red-950/70 border-2 border-red-400 dark:border-red-700 text-red-900 dark:text-red-100'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                isQuotaExceededNotice
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            />
            <div className="min-w-0">
              <p
                className={`font-extrabold ${
                  isQuotaExceededNotice
                    ? 'text-amber-900 dark:text-amber-200'
                    : 'text-red-800 dark:text-red-200'
                }`}
              >
                {isQuotaExceededNotice
                  ? 'Cloud Firestore tạm thời đạt giới hạn lượt đọc miễn phí trong ngày'
                  : 'Cảnh báo tải dữ liệu Thống kê Đọc sách từ Firestore:'}
              </p>
              <p
                className={`mt-0.5 text-[11px] sm:text-xs break-words ${
                  isQuotaExceededNotice
                    ? 'text-amber-800 dark:text-amber-200/90'
                    : 'font-mono text-red-700 dark:text-red-300'
                }`}
              >
                {analyticsError}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadSystemAnalytics(false)}
              disabled={isLoading}
              className={`px-3 py-1.5 rounded-xl text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                isQuotaExceededNotice
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-red-600 hover:bg-red-700'
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Thử tải lại</span>
            </button>
            <button
              type="button"
              onClick={() => setAnalyticsError(null)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                isQuotaExceededNotice
                  ? 'bg-amber-100 dark:bg-amber-900/60 hover:bg-amber-200 text-amber-900 dark:text-amber-200'
                  : 'bg-red-100 dark:bg-red-900/60 hover:bg-red-200 text-red-800 dark:text-red-200'
              }`}
            >
              Đóng
            </button>
          </div>
        </div>
      )}

      {/* Individual Readers Table Section */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-stone-200/90 dark:border-slate-800 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-6 border-b border-stone-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="font-serif font-bold text-base sm:text-lg text-stone-900 dark:text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-[#1B4332] dark:text-emerald-400" />
                <span>2. Thống kê từng Độc giả ({filteredReaders.length})</span>
              </h3>
              <button
                type="button"
                onClick={handleCleanDuplicateData}
                disabled={isDeduplicating || isCleaning || isLoading}
                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shadow-xs"
              >
                <Trash2 className={`w-3.5 h-3.5 ${isDeduplicating ? 'animate-spin' : ''}`} />
                <span>
                  {isDeduplicating
                    ? 'Đang dọn dữ liệu trùng lặp...'
                    : 'Dọn dữ liệu trùng lặp & Tính lại toàn bộ'}
                </span>
              </button>
              {onOpenUserManagement && (
                <button
                  type="button"
                  onClick={onOpenUserManagement}
                  className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-500 text-amber-900 hover:text-white dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-600 dark:hover:text-white border border-amber-300 dark:border-amber-700 text-[11px] font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                  title="Mở tab Quản lý Độc giả để lọc tài khoản còn mật khẩu readplus2026 và quản lý quyền"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Quản lý tài khoản &amp; MK</span>
                </button>
              )}
            </div>
            <p className="text-xs text-stone-500 dark:text-slate-400 mt-1">
              Nhấn vào một độc giả bất kỳ để xem <strong>Biểu đồ cá nhân (Ngày/Tuần)</strong>, danh
              sách sách đã đọc, sách mượn thư viện và lịch sử từng phiên đọc.
            </p>
            {allRecoverableReaders.length > 0 && (
              <form
                onSubmit={handleAdminSingleAccountRestore}
                className="mt-3 p-4 rounded-2xl bg-amber-50/90 dark:bg-slate-800/90 border border-amber-200 dark:border-slate-700 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-amber-200/70 dark:border-slate-700">
                  <div className="flex items-center gap-2">
                    <History className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                    <span className="text-xs font-extrabold uppercase tracking-wide text-stone-800 dark:text-slate-100">
                      Khôi phục dữ liệu (Recovery) & Bù lịch sử đọc (Chế độ Ghi đè Upsert 1 Học sinh)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleScanAndRecoverLegacyHistory}
                      disabled={isScanningLegacyHistory || isDeduplicating || isCleaning || isLoading}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shadow-xs"
                      title="Quét toàn bộ các bản ghi phiên đọc và document phụ trên Firestore khớp Email/CCCD, gộp các ngày bị thiếu vào dailyHistory và tính lại streak"
                    >
                      <History className={`w-3.5 h-3.5 ${isScanningLegacyHistory ? 'animate-spin' : ''}`} />
                      <span>
                        {isScanningLegacyHistory
                          ? 'Đang quét lịch sử cũ...'
                          : 'Quét & khôi phục lịch sử cũ'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCleanDuplicateData}
                      disabled={isDeduplicating || isCleaning || isLoading}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shadow-xs"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>
                        {isDeduplicating ? 'Đang dọn trùng...' : 'Dọn dữ liệu trùng lặp'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportJsonBackup}
                      className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-stone-100 text-stone-800 dark:text-slate-200 border border-stone-200 dark:border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      <span>Xuất file sao lưu (.json)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => backupFileInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-stone-100 text-stone-800 dark:text-slate-200 border border-stone-200 dark:border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span>Nhập file sao lưu (.json)</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                  <div className="sm:col-span-2 min-w-0">
                    <label className="block text-[10px] font-bold uppercase leading-tight text-stone-600 dark:text-slate-300 mb-1">
                      Chọn đúng 1 học sinh cụ thể cần chỉnh sửa / khôi phục (*)
                    </label>
                    <select
                      value={adminRestoreUid}
                      onChange={(e) => {
                        const uid = e.target.value;
                        setAdminRestoreUid(uid);
                        if (!uid) {
                          setAdminRestoreStreak(0);
                          setAdminRestoreTotalMinutes(0);
                          setAdminRestoreTotalPages(0);
                          setAdminRestoreBookTitle('');
                          return;
                        }
                        const r = allRecoverableReaders.find((item) => item.uid === uid);
                        if (r) {
                          setAdminRestoreStreak(r.currentStreak || 0);
                          setAdminRestoreTotalMinutes(r.totalMinutes || 0);
                          setAdminRestoreTotalPages(r.totalPages || 0);
                          setAdminRestoreMinutes(0);
                          setAdminRestoreBookTitle(r.booksReadList[0]?.title || '');
                        }
                      }}
                      className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs font-semibold text-stone-800 dark:text-slate-100"
                    >
                      <option value="">-- Bắt buộc: Chọn 1 học sinh cụ thể --</option>
                      {allRecoverableReaders.map((r, rIdx) => (
                        <option key={`${r.uid}-${rIdx}`} value={r.uid}>
                          {r.name} {r.className ? `(${r.className})` : ''} — Tổng: {r.totalMinutes}p • {r.totalPages} trang • Chuỗi: {r.currentStreak} ngày
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold uppercase leading-tight text-stone-600 dark:text-slate-300 mb-1">
                      Tổng số phút (Sửa trực tiếp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={adminRestoreTotalMinutes}
                      onChange={(e) =>
                        setAdminRestoreTotalMinutes(Math.max(0, Number(e.target.value) || 0))
                      }
                      title="Admin có thể sửa trực tiếp tổng số phút tích lũy cho học sinh được chọn"
                      className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-xs font-bold text-emerald-700 dark:text-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold uppercase leading-tight text-stone-600 dark:text-slate-300 mb-1">
                      Tổng số trang (Sửa trực tiếp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={adminRestoreTotalPages}
                      onChange={(e) =>
                        setAdminRestoreTotalPages(Math.max(0, Number(e.target.value) || 0))
                      }
                      title="Admin có thể sửa trực tiếp tổng số trang đã đọc cho học sinh được chọn"
                      className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700 text-xs font-bold text-indigo-700 dark:text-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold uppercase leading-tight text-stone-600 dark:text-slate-300 mb-1">
                      Chuỗi ngày đọc (Sửa trực tiếp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={3650}
                      value={adminRestoreStreak}
                      onChange={(e) =>
                        setAdminRestoreStreak(Math.max(0, Number(e.target.value) || 0))
                      }
                      title="Admin có thể sửa trực tiếp chuỗi ngày đọc (Streak) cho học sinh được chọn"
                      className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs font-bold text-amber-700 dark:text-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold uppercase leading-tight text-stone-600 dark:text-slate-300 mb-1">
                      Ngày lịch sử cần ghi đè / bù
                    </label>
                    <input
                      type="date"
                      value={adminRestoreDateIso}
                      onChange={(e) => setAdminRestoreDateIso(e.target.value)}
                      className="w-full min-w-[140px] px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs font-semibold text-stone-800 dark:text-slate-100"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold uppercase leading-tight text-stone-600 dark:text-slate-300 mb-1">
                      Số phút ngày đó (0 = không bù ngày)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={240}
                      value={adminRestoreMinutes}
                      onChange={(e) =>
                        setAdminRestoreMinutes(Math.max(0, Number(e.target.value) || 0))
                      }
                      className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs font-bold text-stone-800 dark:text-slate-100"
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold uppercase leading-tight text-stone-600 dark:text-slate-300 mb-1">
                      Tên sách đã đọc
                    </label>
                    <input
                      type="text"
                      value={adminRestoreBookTitle}
                      onChange={(e) => setAdminRestoreBookTitle(e.target.value)}
                      placeholder="Nhập tên sách..."
                      className="w-full px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs font-semibold text-stone-800 dark:text-slate-100"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={!adminRestoreUid || isSavingRestore}
                    title={
                      !adminRestoreUid
                        ? 'Vui lòng chọn 1 học sinh cụ thể trước khi bấm Lưu & Khôi phục'
                        : 'Cập nhật trực tiếp Tổng số phút, Tổng số trang, Chuỗi ngày đọc và lịch sử ngày cho đúng học sinh này'
                    }
                    className="w-full px-3.5 py-2 rounded-xl bg-[#1B4332] hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{isSavingRestore ? 'Đang lưu...' : 'Lưu & Khôi phục'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Search input */}
            <div className="relative min-w-[230px] flex-1 sm:flex-initial">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên, email, CCCD, lớp, tên sách..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs text-stone-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            {/* Filter tabs */}
            <div className="inline-flex items-center p-1 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200/70 dark:border-slate-700">
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 'active', label: 'Có đọc sách' },
                  { id: 'student', label: 'Học sinh KHKT' },
                  { id: 'admin', label: 'Quản trị' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterRole(tab.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    filterRole === tab.id
                      ? 'bg-[#1B4332] text-white shadow-xs'
                      : 'text-stone-600 dark:text-slate-300 hover:text-stone-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Readers Table */}
        <div className="overflow-x-auto w-full">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-50/90 dark:bg-slate-800/60 border-b border-stone-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                <th className="py-3 px-2.5 sm:px-3">Độc giả / Tài khoản</th>
                <th className="py-3 px-2">Lớp / Vai trò</th>
                <th className="py-3 px-2 text-right whitespace-nowrap">Tổng thời gian đọc</th>
                <th className="py-3 px-2 text-center whitespace-nowrap">Sách đã đọc</th>
                <th className="py-3 px-2 text-center whitespace-nowrap">Sách mượn TV</th>
                <th className="py-3 px-2 text-center whitespace-nowrap">Xác minh / Quiz</th>
                <th className="py-3 px-2">Sách đọc gần đây</th>
                <th className="py-3 px-2.5 sm:px-3 text-right whitespace-nowrap">Chi tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200/70 dark:divide-slate-800 text-xs">
              {filteredReaders.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-12 px-3 text-center text-stone-500 dark:text-slate-400"
                  >
                    Không tìm thấy độc giả nào khớp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                filteredReaders.map((reader) => {
                  const recentBooks = reader.booksReadList.slice(0, 2);
                  return (
                    <tr
                      key={reader.uid}
                      onClick={() => {
                        setSelectedProfile(reader);
                        setDetailTab('overview');
                      }}
                      className="hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20 transition-colors cursor-pointer group"
                    >
                      <td className="py-3 px-2.5 sm:px-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#1B4332] to-emerald-600 text-white font-serif font-bold text-sm flex items-center justify-center shrink-0 shadow-xs">
                            {(reader.name || 'Đ').charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-stone-900 dark:text-white group-hover:text-[#1B4332] dark:group-hover:text-emerald-400 transition-colors flex items-center gap-1.5">
                              <span className="truncate max-w-[170px]">{reader.name}</span>
                              {reader.role === 'admin' && (
                                <ShieldCheck className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                              )}
                            </div>
                            <div className="text-[11px] text-stone-500 dark:text-slate-400 truncate max-w-[190px]">
                              {reader.email ||
                                (reader.cccdNumber
                                  ? `CCCD: ${reader.cccdNumber}`
                                  : `ID: ${reader.uid.slice(0, 16)}`)}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-2 whitespace-nowrap">
                        <div className="flex flex-col gap-0.5">
                          <span
                            className={`inline-flex items-center w-fit px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              reader.role === 'admin'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                : reader.role === 'student'
                                ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300'
                                : 'bg-stone-100 text-stone-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {reader.role === 'admin'
                              ? 'Quản trị viên'
                              : reader.role === 'student'
                              ? 'Học sinh KHKT'
                              : 'Độc giả'}
                          </span>
                          {(reader.className || reader.school) && (
                            <span className="text-[11px] text-stone-500 dark:text-slate-400 truncate max-w-[140px]">
                              {[reader.className, reader.school].filter(Boolean).join(' • ')}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-2 text-right whitespace-nowrap">
                        <span className="font-black text-sm text-emerald-700 dark:text-emerald-400">
                          {reader.totalMinutes}
                        </span>{' '}
                        <span className="text-[11px] text-stone-500">phút</span>
                        <div className="text-[10px] text-stone-400">
                          {reader.totalPages} trang • {reader.totalSessions} lượt
                        </div>
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5 flex items-center justify-end gap-1">
                          {reader.minutesToday > 0 && (
                            <span>Hôm nay: +{reader.minutesToday}p</span>
                          )}
                          {reader.currentStreak > 0 && (
                            <span className="text-amber-600 dark:text-amber-400">
                              • Chuỗi: {reader.currentStreak} ngày
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-2 text-center whitespace-nowrap">
                        <span className="inline-flex items-center justify-center px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold">
                          {reader.booksReadCount} cuốn
                        </span>
                      </td>

                      <td className="py-3 px-2 text-center whitespace-nowrap">
                        {reader.booksBorrowedCount > 0 ? (
                          <span className="inline-flex items-center justify-center px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 font-bold">
                            {reader.booksBorrowedCount} cuốn
                          </span>
                        ) : (
                          <span className="text-stone-400 dark:text-slate-600">0</span>
                        )}
                      </td>

                      <td className="py-3 px-2 text-center whitespace-nowrap">
                        {reader.avgVerificationScore !== null ? (
                          <div className="inline-flex flex-col items-center">
                            <span className="px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950/70 text-purple-800 dark:text-purple-300 font-bold text-[11px]">
                              {reader.avgVerificationScore}% TB
                            </span>
                            <span className="text-[10px] text-stone-400 mt-0.5">
                              {reader.quizzesCompletedCount} bài
                            </span>
                          </div>
                        ) : reader.quizzesCompletedCount > 0 ? (
                          <span className="px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950/70 text-purple-800 dark:text-purple-300 font-bold text-[11px]">
                            {reader.quizzesCompletedCount} bài
                          </span>
                        ) : (
                          <span className="text-stone-400 dark:text-slate-600">Chưa có</span>
                        )}
                      </td>

                      <td className="py-3 px-2 max-w-[190px]">
                        {recentBooks.length > 0 ? (
                          <div className="space-y-1">
                            {recentBooks.map((b, bIdx) => (
                              <div
                                key={`${b.id}-${bIdx}`}
                                className="flex items-center gap-1 text-[11px] text-stone-700 dark:text-slate-300 truncate"
                              >
                                <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                                <span className="truncate font-medium">{b.title}</span>
                                <span className="text-[10px] text-stone-400 shrink-0">
                                  ({b.minutesSpent}p)
                                </span>
                              </div>
                            ))}
                            {reader.booksReadList.length > 2 && (
                              <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">
                                +{reader.booksReadList.length - 2} cuốn khác
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-stone-400 italic">
                            Chưa ghi nhận sách
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-2.5 sm:px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                          {canShowPasswordButton(reader.email) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openReaderPasswordModal(reader);
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-500 text-amber-900 hover:text-white dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-600 dark:hover:text-white text-[11px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer border border-amber-300 dark:border-amber-700 whitespace-nowrap shrink-0"
                              title="Đổi hoặc đặt lại mật khẩu cho tài khoản này"
                            >
                              <KeyRound className="w-3 h-3 shrink-0" />
                              <span>Đổi MK</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedProfile(reader);
                              setProfileEditMessage(null);
                              setEditingSessionId(null);
                              setNewSessionBookTitle(
                                reader.booksReadList[0]?.title ||
                                  effectiveBooks[0]?.title ||
                                  'Đắc Nhân Tâm'
                              );
                              setNewSessionAuthor(
                                reader.booksReadList[0]?.author ||
                                  effectiveBooks[0]?.author ||
                                  'Dale Carnegie'
                              );
                              setDetailTab('edit');
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-600 text-amber-900 hover:text-white dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-600 dark:hover:text-white text-[11px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer border border-amber-300/70 dark:border-amber-800/60 whitespace-nowrap shrink-0"
                            title="Chỉnh sửa hồ sơ đọc sách, thêm/xóa phiên đọc hoặc cuốn sách của riêng học sinh này"
                          >
                            <Pencil className="w-3 h-3 shrink-0" />
                            <span>Chỉnh sửa hồ sơ</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedProfile(reader);
                              setProfileEditMessage(null);
                              setDetailTab('overview');
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-stone-100 group-hover:bg-[#1B4332] text-stone-700 group-hover:text-white dark:bg-slate-800 dark:text-slate-200 dark:group-hover:bg-emerald-600 text-[11px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5 shrink-0" />
                            <span>Chi tiết</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Raw Data Inspector & Unassigned Sessions Reassignment Panel (Dành riêng cho Admin) */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-amber-300/80 dark:border-amber-800/70 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-6 bg-amber-50/60 dark:bg-amber-950/25 border-b border-amber-200/80 dark:border-amber-800/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-md bg-amber-200/80 dark:bg-amber-900/70 text-amber-950 dark:text-amber-200 text-[10px] font-extrabold uppercase tracking-wider">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Raw Data Inspector • Công cụ Kiểm tra & Khôi phục Dữ liệu Thô</span>
            </div>
            <h3 className="font-serif font-bold text-base sm:text-lg text-stone-900 dark:text-white">
              3. Phiên đọc chưa định danh (Cần gán lại) & Trạng thái Quét Đa nguồn
            </h3>
            <p className="text-xs text-stone-600 dark:text-slate-400">
              Hiển thị mọi phiên đọc sách, bài Quiz hoặc nhật ký đọc trong Database/LocalStorage chưa
              khớp tự động với tài khoản nào để Admin gán trực tiếp cho học sinh tương ứng.
            </p>
          </div>

          {summary?.rawSourcesDiagnostics && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] shrink-0">
              <div className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-stone-200 dark:border-slate-700">
                <div className="text-stone-500 dark:text-slate-400">Tài khoản /users</div>
                <div className="font-black text-stone-900 dark:text-white">
                  {summary.rawSourcesDiagnostics.firestoreUsersCount} hồ sơ
                </div>
              </div>
              <div className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-stone-200 dark:border-slate-700">
                <div className="text-stone-500 dark:text-slate-400">Hồ sơ KHKT</div>
                <div className="font-black text-stone-900 dark:text-white">
                  {summary.rawSourcesDiagnostics.khktRegistrationsCount} học sinh
                </div>
              </div>
              <div className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-stone-200 dark:border-slate-700">
                <div className="text-stone-500 dark:text-slate-400">Tiến trình sách</div>
                <div className="font-black text-emerald-700 dark:text-emerald-400">
                  {summary.rawSourcesDiagnostics.firestoreReadingProgressCount} bản ghi
                </div>
              </div>
              <div className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-stone-200 dark:border-slate-700">
                <div className="text-stone-500 dark:text-slate-400">Khóa LocalStorage</div>
                <div className="font-black text-blue-700 dark:text-blue-400">
                  {summary.rawSourcesDiagnostics.localStorageKeysScanned} khóa
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="p-4 sm:p-6">
          {!summary?.unassignedRecords || summary.unassignedRecords.length === 0 ? (
            <div className="p-6 rounded-2xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200/70 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                <div>
                  <div className="font-bold text-xs sm:text-sm text-stone-900 dark:text-white">
                    100% bản ghi lịch sử đọc sách đã được đối chiếu và khớp vào đúng hồ sơ độc giả!
                  </div>
                  <div className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
                    Hiện không có phiên đọc hay bài Quiz nào bị bỏ sót hoặc thiếu định danh.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCleanAndRecalculateRealData}
                disabled={isCleaning || isLoading}
                className="px-3.5 py-2 rounded-xl bg-[#1B4332] hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isCleaning ? 'animate-spin' : ''}`} />
                <span>Quét lại toàn bộ nguồn dữ liệu</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {summary.unassignedRecords.map((rec) => {
                const selectedUid =
                  selectedTargetByRecord[rec.id] || assignableReaders[0]?.uid || '';
                return (
                  <div
                    key={rec.id}
                    className="p-4 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md bg-amber-200 dark:bg-amber-900/70 text-amber-950 dark:text-amber-200 text-[10px] font-bold">
                          {rec.sourceLabel}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-stone-200 dark:bg-slate-700 text-stone-800 dark:text-slate-200 text-[10px] font-bold">
                          Ngày: {rec.displayDate}
                        </span>
                        <span className="font-bold text-xs sm:text-sm text-stone-900 dark:text-white">
                          {rec.bookTitle}
                        </span>
                        <span className="text-xs font-black text-emerald-700 dark:text-emerald-400">
                          • {rec.minutes} phút ({rec.pagesRead} trang)
                        </span>
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-slate-400">
                        Định danh gốc trong bản ghi: <strong>{rec.rawName}</strong>{' '}
                        {rec.rawEmail ? `(${rec.rawEmail})` : ''} • Mã ID: {rec.rawUid}
                      </div>
                      {rec.summaryNote && (
                        <p className="text-xs text-stone-600 dark:text-slate-300 italic line-clamp-1">
                          &ldquo;{rec.summaryNote}&rdquo;
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        value={selectedUid}
                        onChange={(e) =>
                          setSelectedTargetByRecord((prev) => ({
                            ...prev,
                            [rec.id]: e.target.value,
                          }))
                        }
                        className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-300 dark:border-slate-700 text-xs font-semibold text-stone-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      >
                        {assignableReaders.map((r) => (
                          <option key={r.uid} value={r.uid}>
                            {r.name} {r.className ? `(${r.className})` : ''}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={assigningRecordId === rec.id || !selectedUid}
                        onClick={() => {
                          if (!selectedTargetByRecord[rec.id] && assignableReaders[0]?.uid) {
                            setSelectedTargetByRecord((prev) => ({
                              ...prev,
                              [rec.id]: assignableReaders[0].uid,
                            }));
                          }
                          handleAssignRecord({
                            ...rec,
                          });
                        }}
                        className="px-3.5 py-2 rounded-xl bg-[#1B4332] hover:bg-emerald-800 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {assigningRecordId === rec.id
                          ? 'Đang gán...'
                          : 'Gán cho độc giả này'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Individual Reader Detail Modal */}
      {selectedProfile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200"
          onClick={() => setSelectedProfile(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 rounded-3xl w-full max-w-5xl max-h-[92vh] overflow-hidden shadow-2xl flex flex-col my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-stone-200 dark:border-slate-800 flex items-center justify-between gap-4 bg-gradient-to-r from-[#1B4332] to-emerald-900 text-white shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-white/15 text-white font-serif font-bold text-lg flex items-center justify-center shrink-0">
                  {(selectedProfile.name || 'Đ').charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-serif font-bold text-base sm:text-lg text-white truncate">
                      {selectedProfile.name}
                    </h3>
                    <span className="px-2 py-0.5 rounded-md bg-white/20 text-[10px] font-bold uppercase">
                      {selectedProfile.role === 'admin'
                        ? 'Quản trị viên'
                        : selectedProfile.role === 'student'
                        ? 'Học sinh KHKT'
                        : 'Độc giả'}
                    </span>
                  </div>
                  <p className="text-xs text-emerald-100/90 truncate">
                    {[
                      selectedProfile.email,
                      selectedProfile.cccdNumber ? `CCCD: ${selectedProfile.cccdNumber}` : '',
                      selectedProfile.className ? `Lớp: ${selectedProfile.className}` : '',
                      selectedProfile.school ? `Trường: ${selectedProfile.school}` : '',
                    ]
                      .filter(Boolean)
                      .join(' • ') || `Mã định danh: ${selectedProfile.uid}`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {canShowPasswordButton(selectedProfile.email) && (
                  <button
                    type="button"
                    onClick={() => openReaderPasswordModal(selectedProfile)}
                    className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-xs"
                    title="Đổi hoặc đặt lại mật khẩu cho tài khoản này"
                  >
                    <KeyRound className="w-3.5 h-3.5 shrink-0" />
                    <span>Đổi mật khẩu</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedProfile(null)}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Sub-navigation Tabs */}
            <div className="px-5 py-2.5 bg-stone-50 dark:bg-slate-800/70 border-b border-stone-200 dark:border-slate-800 flex items-center gap-2 overflow-x-auto shrink-0">
              {(
                [
                  { id: 'overview', label: 'Biểu đồ Cá nhân (Ngày / Tuần)' },
                  {
                    id: 'books',
                    label: `Sách đã đọc (${selectedProfile.booksReadCount}) & Mượn TV (${selectedProfile.booksBorrowedCount})`,
                  },
                  {
                    id: 'sessions',
                    label: `Lịch sử Phiên đọc (${selectedProfile.rawSessions.length})`,
                  },
                  {
                    id: 'quizzes',
                    label: `Bài Xác minh / Quiz (${selectedProfile.quizVerificationHistory.length})`,
                  },
                  {
                    id: 'journals',
                    label: `📖 Nhật ký đọc sách (${selectedStudentJournals.length})`,
                  },
                  {
                    id: 'edit',
                    label: '✏️ Chỉnh sửa hồ sơ',
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDetailTab(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                    detailTab === tab.id
                      ? 'bg-[#1B4332] text-white shadow-xs'
                      : 'text-stone-600 dark:text-slate-300 hover:bg-stone-200/70 dark:hover:bg-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Modal Body */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-6 flex-1">
              {/* Quick KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/60">
                  <div className="text-[11px] font-bold text-stone-500 dark:text-slate-400">
                    Tổng phút đọc
                  </div>
                  <div className="text-xl font-black text-[#1B4332] dark:text-emerald-400 mt-0.5">
                    {selectedProfile.totalMinutes} phút
                  </div>
                  <div className="text-[10px] text-stone-500">
                    7 ngày qua: {selectedProfile.minutesThisWeek} phút
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/60">
                  <div className="text-[11px] font-bold text-stone-500 dark:text-slate-400">
                    Sách đã đọc thực tế
                  </div>
                  <div className="text-xl font-black text-blue-700 dark:text-blue-400 mt-0.5">
                    {selectedProfile.booksReadCount} cuốn
                  </div>
                  <div className="text-[10px] text-stone-500">
                    Tổng trang: {selectedProfile.totalPages} trang
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/60">
                  <div className="text-[11px] font-bold text-stone-500 dark:text-slate-400">
                    Chuỗi ngày đọc (Streak)
                  </div>
                  <div className="text-xl font-black text-amber-700 dark:text-amber-400 mt-0.5">
                    {selectedProfile.streakDays} ngày
                  </div>
                  <div className="text-[10px] text-stone-500">
                    Gần nhất: {selectedProfile.lastActiveLabel}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-purple-50/70 dark:bg-purple-950/30 border border-purple-200/70 dark:border-purple-800/60">
                  <div className="text-[11px] font-bold text-stone-500 dark:text-slate-400">
                    Điểm Xác minh / Quiz
                  </div>
                  <div className="text-xl font-black text-purple-700 dark:text-purple-400 mt-0.5">
                    {selectedProfile.avgVerificationScore !== null
                      ? `${selectedProfile.avgVerificationScore}%`
                      : 'Chưa có'}
                  </div>
                  <div className="text-[10px] text-stone-500">
                    {selectedProfile.quizzesCompletedCount} bài hoàn thành
                  </div>
                </div>
              </div>

              {detailTab === 'overview' && (
                <InteractiveReadingChart
                  dailySeries={selectedProfile.dailySeries7Days}
                  weeklySeries={selectedProfileWeeklySeries6Weeks}
                  title={`Biểu đồ Tiến trình Đọc sách của ${selectedProfile.name}`}
                  subtitle="Thống kê chi tiết số phút đọc và số lượt đọc theo 7 Ngày gần nhất và 6 Tuần gần nhất"
                />
              )}

              {detailTab === 'books' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="space-y-3">
                    <h4 className="font-bold text-sm text-stone-900 dark:text-white flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-emerald-600" />
                      <span>Danh sách Sách đã đọc ({selectedProfile.booksReadList.length})</span>
                    </h4>
                    {selectedProfile.booksReadList.length === 0 ? (
                      <div className="p-6 rounded-2xl bg-stone-50 dark:bg-slate-800/60 text-center text-xs text-stone-500">
                        Độc giả này chưa có phiên đọc sách thực tế nào.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {selectedProfile.booksReadList.map((b, bIdx) => (
                          <div
                            key={`${b.id}-${bIdx}`}
                            className="p-3.5 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200/80 dark:border-slate-700 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-xs text-stone-900 dark:text-white truncate">
                                {b.title}
                              </div>
                              <div className="text-[11px] text-stone-500 dark:text-slate-400">
                                {b.author} • {b.format} • Đọc ngày {b.lastReadLabel}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-black text-xs text-emerald-700 dark:text-emerald-400">
                                {b.minutesSpent} phút
                              </div>
                              <div className="text-[10px] text-stone-500">{b.pagesRead} trang</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <h4 className="font-bold text-sm text-stone-900 dark:text-white flex items-center gap-2">
                      <Library className="w-4 h-4 text-amber-600" />
                      <span>Sách Mượn Thư viện Trường ({selectedProfile.loanRecords.length})</span>
                    </h4>
                    {selectedProfile.loanRecords.length === 0 ? (
                      <div className="p-6 rounded-2xl bg-stone-50 dark:bg-slate-800/60 text-center text-xs text-stone-500">
                        Chưa có hồ sơ mượn sách thư viện trường.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {selectedProfile.loanRecords.map((loan, lIdx) => (
                          <div
                            key={`${loan.bookId}-${lIdx}`}
                            className="p-3.5 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/60 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-xs text-stone-900 dark:text-white truncate">
                                {loan.title}
                              </div>
                              <div className="text-[11px] text-stone-500">
                                Ngày mượn: {loan.borrowedAt}{' '}
                                {loan.libraryCode ? `• Mã TV: ${loan.libraryCode}` : ''}
                              </div>
                            </div>
                            <span className="px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 text-[10px] font-bold shrink-0">
                              {loan.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {detailTab === 'sessions' && (
                <div className="space-y-3">
                  <h4 className="font-bold text-sm text-stone-900 dark:text-white flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-emerald-600" />
                    <span>Chi tiết từng Phiên đọc ({selectedProfile.rawSessions.length})</span>
                  </h4>
                  {selectedProfile.rawSessions.length === 0 ? (
                    <div className="p-8 rounded-2xl bg-stone-50 dark:bg-slate-800/60 text-center text-xs text-stone-500">
                      Chưa có phiên đọc nào được ghi nhận cho tài khoản này.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {selectedProfile.rawSessions.map((sess) => (
                        <div
                          key={sess.id}
                          className="p-3.5 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200/80 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2 py-0.5 rounded-md bg-[#1B4332] text-white text-[10px] font-bold">
                                {sess.displayDate}
                              </span>
                              <span className="font-bold text-xs text-stone-900 dark:text-white">
                                {sess.bookTitle}
                              </span>
                              <span className="text-[10px] px-2 py-0.5 rounded-md bg-stone-200 dark:bg-slate-700 text-stone-700 dark:text-slate-300 font-semibold">
                                {sess.source === 'paper_camera'
                                  ? 'Camera Sách giấy'
                                  : sess.source === 'journal'
                                  ? 'Nhật ký đọc'
                                  : sess.source === 'quiz'
                                  ? 'Bài thi Quiz'
                                  : 'Đọc Ebook trực tuyến'}
                              </span>
                            </div>
                            {sess.summaryNote && (
                              <p className="text-[11px] text-stone-600 dark:text-slate-300 line-clamp-2">
                                {sess.summaryNote}
                              </p>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <span className="font-black text-xs text-emerald-700 dark:text-emerald-400">
                              {sess.minutes} phút
                            </span>
                            <div className="text-[10px] text-stone-500">
                              {sess.pagesRead} trang
                              {typeof sess.verificationScore === 'number'
                                ? ` • Xác minh: ${sess.verificationScore}%`
                                : ''}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {detailTab === 'quizzes' && (
                <div className="space-y-3">
                  <h4 className="font-bold text-sm text-stone-900 dark:text-white flex items-center gap-2">
                    <Award className="w-4 h-4 text-purple-600" />
                    <span>
                      Hồ sơ Xác minh AI & Bài thi Quiz ({selectedProfile.quizVerificationHistory.length})
                    </span>
                  </h4>
                  {selectedProfile.quizVerificationHistory.length === 0 ? (
                    <div className="p-8 rounded-2xl bg-stone-50 dark:bg-slate-800/60 text-center text-xs text-stone-500">
                      Chưa có bài xác minh đọc sách giấy hoặc bài thi Quiz nào.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {selectedProfile.quizVerificationHistory.map((q) => (
                        <div
                          key={q.id}
                          className="p-4 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200/80 dark:border-slate-700 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <span className="font-bold text-xs text-stone-900 dark:text-white">
                                {q.bookTitle}
                              </span>
                              <span className="text-[11px] text-stone-500 ml-2">
                                ({q.dateLabel})
                              </span>
                            </div>
                            <span className="px-2.5 py-1 rounded-lg bg-purple-100 dark:bg-purple-950/80 text-purple-800 dark:text-purple-300 text-xs font-extrabold">
                              Điểm xác minh: {q.score}%
                            </span>
                          </div>
                          {q.summaryAnswer && (
                            <p className="text-xs text-stone-700 dark:text-slate-300">
                              <strong>Tóm tắt:</strong> {q.summaryAnswer}
                            </p>
                          )}
                          {q.detailAnswer && (
                            <p className="text-xs text-stone-700 dark:text-slate-300">
                              <strong>Chi tiết trang cuối:</strong> {q.detailAnswer}
                            </p>
                          )}
                          {q.reflectionAnswer && (
                            <p className="text-xs text-stone-700 dark:text-slate-300">
                              <strong>Bài học / Cảm nhận:</strong> {q.reflectionAnswer}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {detailTab === 'journals' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h4 className="font-bold text-sm text-stone-900 dark:text-white flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-emerald-600" />
                      <span>
                        Nhật ký Đọc sách của {selectedProfile.name} (
                        {selectedStudentJournals.length} bài viết)
                      </span>
                    </h4>
                    <span className="text-xs text-stone-500">
                      Đồng bộ trực tiếp từ bảng reading_journals
                    </span>
                  </div>

                  {selectedStudentJournals.length === 0 ? (
                    <div className="p-8 rounded-2xl bg-stone-50 dark:bg-slate-800/60 text-center text-xs text-stone-500">
                      Độc giả này chưa gửi bài nhật ký đọc sách nào lên hệ thống.
                    </div>
                  ) : (
                    <div className="space-y-3.5">
                      {selectedStudentJournals.map((journal) => {
                        const moodCfg = getMoodConfig(journal.mood);
                        const draftNote =
                          journalNoteDrafts[journal.id] !== undefined
                            ? journalNoteDrafts[journal.id]
                            : journal.adminNote || '';
                        return (
                          <div
                            key={journal.id}
                            className="p-4 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200/90 dark:border-slate-700 space-y-3"
                          >
                            <div className="flex items-start justify-between gap-2 flex-wrap">
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="px-2 py-0.5 rounded-md bg-[#1B4332] text-white text-[10px] font-bold">
                                    {journal.dateKey}
                                  </span>
                                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                                    Sách: {journal.bookTitle}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded border text-[10px] font-bold ${moodCfg.badgeClass}`}
                                  >
                                    {moodCfg.shortLabel}
                                  </span>
                                </div>
                                <h5 className="font-bold text-sm text-stone-900 dark:text-white mt-1">
                                  {journal.title || 'Nhật ký đọc sách'}
                                </h5>
                              </div>

                              {journal.adminRead ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Đã đọc
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const updated = await markReadingJournalReadByAdmin(journal.id);
                                    if (updated) {
                                      setAllReadingJournals((prev) =>
                                        prev.map((j) => (j.id === updated.id ? updated : j))
                                      );
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-800 text-[11px] font-bold cursor-pointer"
                                >
                                  Đánh dấu Đã đọc
                                </button>
                              )}
                            </div>

                            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-stone-200/80 dark:border-slate-700 text-xs sm:text-sm text-stone-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                              {journal.content}
                            </div>

                            {journal.favoriteQuote && (
                              <blockquote className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border-l-4 border-amber-500 text-xs italic text-stone-700 dark:text-slate-300 flex items-start gap-2">
                                <Quote className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                <span>&ldquo;{journal.favoriteQuote}&rdquo;</span>
                              </blockquote>
                            )}

                            <div className="pt-2 border-t border-stone-200/70 dark:border-slate-700 space-y-2">
                              <label className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>Nhận xét / Phản hồi của Giáo viên / Admin:</span>
                              </label>
                              <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                  type="text"
                                  value={draftNote}
                                  onChange={(e) =>
                                    setJournalNoteDrafts((prev) => ({
                                      ...prev,
                                      [journal.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Nhập nhận xét gửi tới học sinh..."
                                  className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-300 dark:border-slate-700 text-xs"
                                />
                                <button
                                  type="button"
                                  disabled={savingJournalNoteId === journal.id}
                                  onClick={async () => {
                                    setSavingJournalNoteId(journal.id);
                                    try {
                                      const updated = await markReadingJournalReadByAdmin(
                                        journal.id,
                                        draftNote
                                      );
                                      if (updated) {
                                        setAllReadingJournals((prev) =>
                                          prev.map((j) => (j.id === updated.id ? updated : j))
                                        );
                                      }
                                    } finally {
                                      setSavingJournalNoteId(null);
                                    }
                                  }}
                                  className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-[#1B4332] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  <span>
                                    {savingJournalNoteId === journal.id
                                      ? 'Đang lưu...'
                                      : 'Lưu nhận xét'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {detailTab === 'edit' && (
                <div className="space-y-6">
                  {profileEditMessage && (
                    <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-bold flex items-center justify-between gap-2">
                      <span>{profileEditMessage}</span>
                      <button
                        type="button"
                        onClick={() => setProfileEditMessage(null)}
                        className="text-emerald-700 hover:underline text-[11px]"
                      >
                        Đóng
                      </button>
                    </div>
                  )}

                  {canShowPasswordButton(selectedProfile.email) && (
                    <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/25 border border-amber-300/80 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h4 className="font-bold text-sm text-stone-900 dark:text-white flex items-center gap-2">
                          <KeyRound className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span>Đổi / Đặt lại mật khẩu tài khoản</span>
                        </h4>
                        <p className="text-[11px] text-stone-600 dark:text-slate-400 mt-0.5 truncate">
                          {selectedProfile.email &&
                          selectedProfile.email.includes('@') &&
                          !selectedProfile.email.endsWith('@readplus.local')
                            ? `Tài khoản: ${selectedProfile.email}`
                            : 'Hồ sơ này chưa có email đăng nhập hợp lệ.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openReaderPasswordModal(selectedProfile)}
                        className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-xs"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Đổi / Đặt lại mật khẩu</span>
                      </button>
                    </div>
                  )}

                  {/* Form thêm phiên đọc / cuốn sách riêng cho học sinh này */}
                  <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/60 space-y-4">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <h4 className="font-bold text-sm text-stone-900 dark:text-white flex items-center gap-2">
                          <Plus className="w-4 h-4 text-emerald-700" />
                          <span>
                            Thêm Phiên đọc / Sách đã đọc cho riêng {selectedProfile.name}
                          </span>
                        </h4>
                        <p className="text-[11px] text-stone-600 dark:text-slate-400 mt-0.5">
                          Mọi thay đổi tại đây chỉ lưu vào định danh riêng (ID: {selectedProfile.uid})
                          và tự động tính lại Tổng phút, Số trang (tốc độ tự nhiên 0.65–1.15 trang/phút), Số sách & Điểm Quiz.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold text-stone-700 dark:text-slate-300 mb-1">
                          Tên cuốn sách (Chọn nhanh hoặc tự nhập)
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={newSessionBookTitle}
                            onChange={(e) => setNewSessionBookTitle(e.target.value)}
                            placeholder="Nhập tên sách..."
                            className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-300 dark:border-slate-700 text-xs font-semibold"
                          />
                          {effectiveBooks.length > 0 && (
                            <select
                              value=""
                              onChange={(e) => {
                                const found = effectiveBooks.find((b) => b.id === e.target.value);
                                if (found) {
                                  setNewSessionBookTitle(found.title);
                                  setNewSessionAuthor(found.author || 'Tác giả');
                                }
                              }}
                              className="px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-300 dark:border-slate-700 text-xs font-semibold max-w-[160px]"
                            >
                              <option value="">-- Chọn từ Tủ sách --</option>
                              {effectiveBooks.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.title}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 dark:text-slate-300 mb-1">
                          Tác giả & Hình thức
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={newSessionAuthor}
                            onChange={(e) => setNewSessionAuthor(e.target.value)}
                            placeholder="Tác giả"
                            className="w-1/2 px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-300 dark:border-slate-700 text-xs"
                          />
                          <select
                            value={newSessionFormat}
                            onChange={(e) =>
                              setNewSessionFormat(
                                e.target.value as 'Ebook' | 'Sách giấy' | 'Thư viện trường'
                              )
                            }
                            className="w-1/2 px-2 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-300 dark:border-slate-700 text-xs font-semibold"
                          >
                            <option value="Ebook">Ebook</option>
                            <option value="Sách giấy">Sách giấy</option>
                            <option value="Thư viện trường">Mượn TV</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 dark:text-slate-300 mb-1">
                          Thời gian đọc (phút)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={240}
                          value={newSessionMinutes}
                          onChange={(e) => {
                            const m = Math.max(1, Number(e.target.value) || 1);
                            setNewSessionMinutes(m);
                            setNewSessionPages(
                              sanitizeSessionPages(
                                0,
                                m,
                                `${selectedProfile.uid}_${newSessionBookTitle}_${m}`
                              )
                            );
                          }}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-300 dark:border-slate-700 text-xs font-bold"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 dark:text-slate-300 mb-1">
                          Số trang (tự nhiên ≠ phút)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={400}
                          value={newSessionPages}
                          onChange={(e) =>
                            setNewSessionPages(Math.max(1, Number(e.target.value) || 1))
                          }
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-300 dark:border-slate-700 text-xs font-bold"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 dark:text-slate-300 mb-1">
                          Ngày đọc
                        </label>
                        <input
                          type="date"
                          value={newSessionDateIso}
                          onChange={(e) => setNewSessionDateIso(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-300 dark:border-slate-700 text-xs font-semibold"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 dark:text-slate-300 mb-1">
                          Điểm Quiz % (Tùy chọn)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          placeholder="VD: 88"
                          value={newSessionQuizScore}
                          onChange={(e) => setNewSessionQuizScore(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-300 dark:border-slate-700 text-xs font-semibold"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                      <input
                        type="text"
                        value={newSessionNote}
                        onChange={(e) => setNewSessionNote(e.target.value)}
                        placeholder="Ghi chú tóm tắt nội dung đã đọc (không bắt buộc)..."
                        className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-stone-300 dark:border-slate-700 text-xs"
                      />
                      <button
                        type="button"
                        disabled={isSavingProfileEdit || !newSessionBookTitle.trim()}
                        onClick={async () => {
                          if (!selectedProfile || !newSessionBookTitle.trim()) return;
                          setIsSavingProfileEdit(true);
                          try {
                            const parsedQuiz =
                              newSessionQuizScore.trim() !== ''
                                ? Math.max(0, Math.min(100, Number(newSessionQuizScore)))
                                : null;
                            await addAdminStudentReadingSession(selectedProfile, {
                              bookTitle: newSessionBookTitle.trim(),
                              author: newSessionAuthor.trim() || 'Tác giả',
                              format: newSessionFormat,
                              minutes: newSessionMinutes,
                              pagesRead: newSessionPages,
                              dateIso: newSessionDateIso,
                              verificationScore: parsedQuiz ?? undefined,
                              summaryNote: newSessionNote.trim(),
                            });
                            setNewSessionNote('');
                            setProfileEditMessage(
                              `Đã thêm phiên đọc "${newSessionBookTitle.trim()}" (${newSessionMinutes} phút) cho học sinh ${selectedProfile.name}!`
                            );
                            await loadSystemAnalytics(true);
                          } finally {
                            setIsSavingProfileEdit(false);
                          }
                        }}
                        className="px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Thêm vào hồ sơ học sinh</span>
                      </button>
                    </div>
                  </div>

                  {/* Danh sách Sách đã đọc & nút Xóa sách */}
                  <div className="space-y-3">
                    <h4 className="font-bold text-sm text-stone-900 dark:text-white flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-blue-600" />
                      <span>
                        Quản lý Danh sách Sách của {selectedProfile.name} (
                        {selectedProfile.booksReadList.length} cuốn = Tổng{' '}
                        {selectedProfile.booksReadList.reduce((s, b) => s + b.minutesSpent, 0)} phút)
                      </span>
                    </h4>

                    {selectedProfile.booksReadList.length === 0 ? (
                      <div className="p-4 rounded-2xl bg-stone-50 dark:bg-slate-800/50 text-xs text-stone-500">
                        Chưa có cuốn sách nào trong hồ sơ.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {selectedProfile.booksReadList.map((b, idx) => (
                          <div
                            key={`${b.id}-${idx}`}
                            className="p-3 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-xs text-stone-900 dark:text-white truncate">
                                {b.title}
                              </div>
                              <div className="text-[11px] text-stone-500">
                                {b.minutesSpent} phút • {b.pagesRead} trang • {b.format}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={isSavingProfileEdit}
                              onClick={async () => {
                                if (!selectedProfile) return;
                                setIsSavingProfileEdit(true);
                                try {
                                  await deleteAdminStudentBookHistory(selectedProfile, b.title);
                                  setProfileEditMessage(
                                    `Đã xóa cuốn sách "${b.title}" khỏi hồ sơ của ${selectedProfile.name}.`
                                  );
                                  await loadSystemAnalytics(true);
                                } finally {
                                  setIsSavingProfileEdit(false);
                                }
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-600 text-red-700 hover:text-white dark:bg-red-950/50 dark:text-red-300 text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Xóa sách</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Danh sách từng Phiên đọc (Sửa phút/trang/Quiz hoặc Xóa phiên) */}
                  <div className="space-y-3">
                    <h4 className="font-bold text-sm text-stone-900 dark:text-white flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-emerald-600" />
                      <span>
                        Chỉnh sửa / Xóa từng Phiên đọc ({selectedProfile.rawSessions.length} lượt)
                      </span>
                    </h4>

                    {selectedProfile.rawSessions.length === 0 ? (
                      <div className="p-4 rounded-2xl bg-stone-50 dark:bg-slate-800/50 text-xs text-stone-500">
                        Chưa có phiên đọc nào.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {selectedProfile.rawSessions.map((sess) => {
                          const isEditingThis = editingSessionId === sess.id;
                          return (
                            <div
                              key={sess.id}
                              className="p-3 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="px-2 py-0.5 rounded-md bg-[#1B4332] text-white text-[10px] font-bold">
                                    {sess.displayDate}
                                  </span>
                                  <span className="font-bold text-xs text-stone-900 dark:text-white">
                                    {sess.bookTitle}
                                  </span>
                                </div>
                                <div className="text-[11px] text-stone-500 mt-0.5">
                                  Hiện tại: <strong>{sess.minutes} phút</strong> •{' '}
                                  <strong>{sess.pagesRead} trang</strong>
                                  {typeof sess.verificationScore === 'number'
                                    ? ` • Điểm Quiz: ${sess.verificationScore}%`
                                    : ''}
                                </div>
                              </div>

                              {isEditingThis ? (
                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  <div className="flex items-center gap-1 text-[11px]">
                                    <span>Phút:</span>
                                    <input
                                      type="number"
                                      min={1}
                                      max={240}
                                      value={editMinutesVal}
                                      onChange={(e) => {
                                        const m = Math.max(1, Number(e.target.value) || 1);
                                        setEditMinutesVal(m);
                                        setEditPagesVal(
                                          sanitizeSessionPages(
                                            0,
                                            m,
                                            `${selectedProfile.uid}_${sess.bookTitle}_${m}`
                                          )
                                        );
                                      }}
                                      className="w-16 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-stone-300 text-xs font-bold"
                                    />
                                  </div>
                                  <div className="flex items-center gap-1 text-[11px]">
                                    <span>Trang:</span>
                                    <input
                                      type="number"
                                      min={1}
                                      max={400}
                                      value={editPagesVal}
                                      onChange={(e) =>
                                        setEditPagesVal(Math.max(1, Number(e.target.value) || 1))
                                      }
                                      className="w-16 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-stone-300 text-xs font-bold"
                                    />
                                  </div>
                                  <div className="flex items-center gap-1 text-[11px]">
                                    <span>Quiz%:</span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      placeholder="-"
                                      value={editQuizVal}
                                      onChange={(e) => setEditQuizVal(e.target.value)}
                                      className="w-16 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-stone-300 text-xs font-bold"
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    disabled={isSavingProfileEdit}
                                    onClick={async () => {
                                      if (!selectedProfile) return;
                                      setIsSavingProfileEdit(true);
                                      try {
                                        await updateAdminStudentReadingSession(
                                          selectedProfile,
                                          sess.id,
                                          {
                                            minutes: editMinutesVal,
                                            pagesRead: editPagesVal,
                                            verificationScore:
                                              editQuizVal.trim() !== ''
                                                ? Math.max(0, Math.min(100, Number(editQuizVal)))
                                                : undefined,
                                          }
                                        );
                                        setEditingSessionId(null);
                                        setProfileEditMessage(
                                          `Đã cập nhật phiên đọc "${sess.bookTitle}" thành ${editMinutesVal} phút (${editPagesVal} trang).`
                                        );
                                        await loadSystemAnalytics(true);
                                      } finally {
                                        setIsSavingProfileEdit(false);
                                      }
                                    }}
                                    className="px-2.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Save className="w-3 h-3" />
                                    <span>Lưu</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingSessionId(null)}
                                    className="px-2 py-1.5 rounded-xl bg-stone-200 dark:bg-slate-700 text-stone-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Hủy
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingSessionId(sess.id);
                                      setEditMinutesVal(sess.minutes);
                                      setEditPagesVal(sess.pagesRead);
                                      setEditQuizVal(
                                        typeof sess.verificationScore === 'number'
                                          ? String(sess.verificationScore)
                                          : ''
                                      );
                                    }}
                                    className="px-2.5 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-600 text-amber-900 hover:text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    <span>Sửa</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isSavingProfileEdit}
                                    onClick={async () => {
                                      if (!selectedProfile) return;
                                      setIsSavingProfileEdit(true);
                                      try {
                                        await deleteAdminStudentReadingSession(
                                          selectedProfile,
                                          sess.id
                                        );
                                        setProfileEditMessage(
                                          `Đã xóa phiên đọc "${sess.bookTitle}" (${sess.minutes} phút) của ${selectedProfile.name}.`
                                        );
                                        await loadSystemAnalytics(true);
                                      } finally {
                                        setIsSavingProfileEdit(false);
                                      }
                                    }}
                                    className="px-2.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-600 text-red-700 hover:text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>Xóa</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ForensicRecoveryModal
        isOpen={showForensicRecoveryModal}
        onClose={() => setShowForensicRecoveryModal(false)}
        readers={readers}
        onCommitComplete={handleForensicCommitComplete}
      />

      <AdminPasswordModal
        target={passwordModalTarget}
        currentAdminEmail={user?.email}
        getAdminHeaders={getAdminAuthHeaders}
        onClose={() => setPasswordModalTarget(null)}
        onSuccess={({ message }) => {
          setCleanSuccessBanner(message);
          if (selectedProfile) {
            setProfileEditMessage(message);
          }
        }}
      />
    </div>
  );
};

export default AdminReadingAnalytics;
