import React, { useState, useEffect, useRef, useMemo } from "react";
import { Book, BookPage, ReadingStats } from "../types";
import {
  Flame,
  Clock,
  BookOpen,
  Award,
  Camera,
  Sparkles,
  CheckCircle2,
  Play,
  Pause,
  RotateCcw,
  CameraOff,
  Plus,
  Minus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Type,
  X,
  ShieldCheck,
  RefreshCw,
  Download,
  Upload,
  Globe,
} from "lucide-react";
import { ExternalWebLinkReader, loadActiveExternalWebSession, EXTERNAL_WEB_SESSION_SYNC_EVENT } from "./ExternalWebLinkReader";
import { ensureBookHasReadableContent } from "../utils/bookStorage";
import {
  loadReadingTimerState,
  saveReadingTimerState,
  generateReadingSessionId,
  upsertReadingSessionById,
  formatTimerHHMMSS,
  READING_TIMER_SYNC_EVENT,
  PersistedReadingTimerState,
  restoreAllAccountsTodayDataAndStreak,
  restoreSingleAccountDataAndStreak,
  quickGenerate7DaysReadingHistory,
  exportFullLocalStorageBackupJson,
  importFullLocalStorageBackupJson,
  getCurrentActiveAccountStorageId,
  flushUnsyncedReadingSessionsToServer,
  AccountOptionForRestore,
  acquireGlobalReadingTimerLock,
  releaseGlobalReadingTimerLock,
  isGlobalReadingTimerOwner,
} from "../utils/readingTimerStorage";
import {
  FIRESTORE_SYNC_STATUS_EVENT,
  FirestoreSyncStatusDetail,
  getLastFirestoreSyncStatus,
  getVietnamDateKey,
} from "../utils/readingAnalytics";
import {
  AfkPauseReason,
  activeSegmentMs,
  classifyAfkPauseReason,
  completedReadingMinutes,
  getAfkWarningRemainingSeconds,
  READING_IDLE_TIMEOUT_MS,
  MAX_READING_SECONDS,
} from "../utils/activeReadingTime";
import {
  getAfkAlertCopy,
  notifyBrowserAfk,
  playGentleAfkChime,
} from "../utils/afkNotifier";
import { AfkReadingAlert } from "./AfkReadingAlert";
import { useGlobalAfkSettings } from "../utils/afkSettings";

export interface MyReadingCornerStatsProps {
  stats?: ReadingStats;
  readingStreak?: number;
  readingMinutesToday?: number;
  books?: Book[];
  onRecordReadingSession?: (
    minutesAdded: number,
    pagesAdded: number,
    bookInfo?: {
      id?: string;
      title?: string;
      author?: string;
      sessionId?: string;
      silent?: boolean;
      finalizeOnly?: boolean;
      deltaMinutes?: number;
      sessionTotalMinutes?: number;
    },
    secondsAdded?: number,
    recoveredStreakDays?: number
  ) => Promise<{ ok: boolean; sessionId: string; minutes: number; errorMessage?: string } | void> | void;
  onSelectBook?: (book: Book) => void;
  onOpenPaperBookCamera?: () => void;
  onOpenChallenges?: () => void;
  onOpenJournal?: () => void;
  compact?: boolean;
  title?: string;
  subtitle?: string;
}

const DAILY_GOAL_MINUTES = 10;

export const MyReadingCornerStats: React.FC<MyReadingCornerStatsProps> = ({
  stats,
  readingStreak = 0,
  readingMinutesToday = 0,
  books = [],
  onRecordReadingSession,
  onSelectBook,
  onOpenPaperBookCamera,
  onOpenChallenges,
  onOpenJournal,
  compact = false,
  title,
  subtitle,
}) => {
  // ============================================================================
  // 1. PERSISTED READING TIMER & SESSION STATE (localStorage + Date.now() delta)
  // ============================================================================
  const initialPersisted = useMemo(() => loadReadingTimerState(), []);
  const [isReading, setIsReading] = useState<boolean>(false);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [sessionPages, setSessionPages] = useState<number>(1);
  const [hasActiveExternalWebSession, setHasActiveExternalWebSession] = useState<boolean>(() =>
    Boolean(loadActiveExternalWebSession(getCurrentActiveAccountStorageId()))
  );

  useEffect(() => {
    const syncExternal = () => {
      setHasActiveExternalWebSession(
        Boolean(loadActiveExternalWebSession(getCurrentActiveAccountStorageId()))
      );
    };
    window.addEventListener(EXTERNAL_WEB_SESSION_SYNC_EVENT, syncExternal);
    window.addEventListener("storage", syncExternal);
    return () => {
      window.removeEventListener(EXTERNAL_WEB_SESSION_SYNC_EVENT, syncExternal);
      window.removeEventListener("storage", syncExternal);
    };
  }, []);
  const [selectedBookId, setSelectedBookId] = useState<string>(() => {
    if (
      initialPersisted.bookId &&
      books.some((b) => b.id === initialPersisted.bookId)
    ) {
      return initialPersisted.bookId;
    }
    const recentlyReadBook = books.find((b) => (b.currentPage || 1) > 1);
    return recentlyReadBook?.id || books[0]?.id || "";
  });

  // Integrated Book Reader state (Chỉ mở và đếm giờ khi người dùng chủ động bấm Mở khung đọc / Bắt đầu đọc ngay)
  const [isIntegratedReaderOpen, setIsIntegratedReaderOpen] = useState<boolean>(false);
  const [readerPageIndex, setReaderPageIndex] = useState<number>(0);
  const [readerFontSize, setReaderFontSize] = useState<number>(17);

  // Quick Streak & Session Recovery Modal state ("Khôi phục Chuỗi & Thời gian đọc")
  const [isRecoveryModalOpen, setIsRecoveryModalOpen] = useState<boolean>(false);
  const [recoveryAccountList, setRecoveryAccountList] = useState<AccountOptionForRestore[]>([]);
  const [selectedRecoveryAccountId, setSelectedRecoveryAccountId] = useState<string>(() =>
    getCurrentActiveAccountStorageId()
  );
  const [recoveryBookId, setRecoveryBookId] = useState<string>("");
  const [recoveryPages, setRecoveryPages] = useState<number>(5);
  const [recoveryMinutes, setRecoveryMinutes] = useState<number>(15);
  const [recoveryStreakDays, setRecoveryStreakDays] = useState<number>(1);

  // Optional Camera Mode with automatic fallback
  const [useCameraTracking, setUseCameraTracking] = useState<boolean>(false);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraFallbackNotice, setCameraFallbackNotice] = useState<string | null>(null);

  // Local optimistic accumulator so UI updates immediately even before parent state syncs
  const [localAddedMinutes, setLocalAddedMinutes] = useState<number>(0);
  const [localAddedPages, setLocalAddedPages] = useState<number>(0);
  const [localAddedSessions, setLocalAddedSessions] = useState<number>(0);
  const [localRecoveredStreak, setLocalRecoveredStreak] = useState<number>(0);
  const [sessionToast, setSessionToast] = useState<string | null>(null);
  const [afkWarningSeconds, setAfkWarningSeconds] = useState<number | null>(null);
  const afkWarningSecondsRef = useRef<number | null>(null);
  const [afkAlert, setAfkAlert] = useState<{
    reason: AfkPauseReason;
    pausedAtMs: number;
  } | null>(null);

  const updateAfkWarning = (next: number | null) => {
    if (afkWarningSecondsRef.current !== next) {
      afkWarningSecondsRef.current = next;
      setAfkWarningSeconds(next);
    }
  };

  const { afkEnabled } = useGlobalAfkSettings();
  const afkEnabledRef = useRef<boolean>(afkEnabled);
  useEffect(() => {
    afkEnabledRef.current = afkEnabled;
    if (!afkEnabled) {
      setAfkAlert(null);
      updateAfkWarning(null);
    }
  }, [afkEnabled]);

  const triggerAfkAlert = (reason: AfkPauseReason, nowMs: number) => {
    if (!afkEnabledRef.current) return;
    updateAfkWarning(null);
    setAfkAlert({ reason, pausedAtMs: nowMs });
    if (reason !== "visibility") {
      playGentleAfkChime();
    }
    const copy = getAfkAlertCopy(reason);
    notifyBrowserAfk(
      copy.title,
      `${selectedBookRef.current?.title ? `${selectedBookRef.current.title}: ` : ""}${copy.description}`
    );
  };
  const [firestoreSyncStatus, setFirestoreSyncStatus] =
    useState<FirestoreSyncStatusDetail | null>(() => getLastFirestoreSyncStatus());

  useEffect(() => {
    const handleSyncStatus = (event: Event) => {
      const customEvent = event as CustomEvent<FirestoreSyncStatusDetail>;
      if (customEvent.detail) {
        setFirestoreSyncStatus(customEvent.detail);
      }
    };
    window.addEventListener(FIRESTORE_SYNC_STATUS_EVENT, handleSyncStatus);
    return () => {
      window.removeEventListener(FIRESTORE_SYNC_STATUS_EVENT, handleSyncStatus);
    };
  }, []);

  const sessionIdRef = useRef<string>(generateReadingSessionId());
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isIntervalTickingRef = useRef<boolean>(false);
  const CLOUD_SYNC_BATCH_MINUTES = 1;
  const creditedMinutesRef = useRef<number>(0);
  const lastTickAtRef = useRef<number | null>(null);
  const lastInteractionAtRef = useRef<number>(Date.now());
  const sessionDateKeyRef = useRef<string>(getVietnamDateKey());
  const lastPeriodicSaveAtRef = useRef<number>(Date.now());
  const lastAutoCheckpointAtRef = useRef<number>(Date.now());
  const sessionStartMsRef = useRef<number>(0);
  const accumulatedMsRef = useRef<number>(0);
  const activeStartTimeRef = useRef<number | null>(null);
  const elapsedSecondsRef = useRef<number>(0);
  const sessionPagesRef = useRef<number>(1);
  const isReadingRef = useRef<boolean>(false);
  const isPausedRef = useRef<boolean>(false);
  const isManuallyPausedRef = useRef<boolean>(false);
  const isAutoPausedByVisibilityRef = useRef<boolean>(false);
  const isAutoPausedByAfkRef = useRef<boolean>(false);
  const isIntegratedReaderOpenRef = useRef<boolean>(false);
  const hasCommittedCurrentSessionRef = useRef<boolean>(false);
  const isCommittingSessionRef = useRef<boolean>(false);

  const computeExactCornerElapsedMs = (): number => {
    const activeSegMs =
      isReadingRef.current &&
      !isPausedRef.current &&
      activeStartTimeRef.current !== null &&
      (!afkEnabledRef.current || typeof document === "undefined" || document.visibilityState === "visible")
        ? activeSegmentMs(
            activeStartTimeRef.current,
            Date.now(),
            lastTickAtRef.current,
            lastInteractionAtRef.current,
            isIntegratedReaderOpenRef.current,
            afkEnabledRef.current
          )
        : 0;
    return Math.min(
      MAX_READING_SECONDS * 1000,
      Math.max(0, accumulatedMsRef.current + activeSegMs)
    );
  };

  const computeExactCornerElapsedSeconds = (): number => {
    return Math.floor(computeExactCornerElapsedMs() / 1000);
  };

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const integratedReaderScrollRef = useRef<HTMLDivElement | null>(null);

  const onRecordReadingSessionRef = useRef(onRecordReadingSession);
  useEffect(() => {
    onRecordReadingSessionRef.current = onRecordReadingSession;
  }, [onRecordReadingSession]);

  useEffect(() => {
    elapsedSecondsRef.current = elapsedSeconds;
  }, [elapsedSeconds]);

  useEffect(() => {
    sessionPagesRef.current = sessionPages;
  }, [sessionPages]);

  useEffect(() => {
    isReadingRef.current = isReading;
    isPausedRef.current = isPaused;
  }, [isReading, isPaused]);

  useEffect(() => {
    isIntegratedReaderOpenRef.current = isIntegratedReaderOpen;
    lastInteractionAtRef.current = Date.now();
    updateAfkWarning(null);
  }, [isIntegratedReaderOpen, readerPageIndex]);

  // Keep selectedBookId valid when books list updates
  useEffect(() => {
    if (!selectedBookId && books.length > 0) {
      const recentlyReadBook = books.find((b) => (b.currentPage || 1) > 1);
      setSelectedBookId(recentlyReadBook?.id || books[0].id);
    }
  }, [books, selectedBookId]);

  const uniqueBooks = useMemo(() => {
    if (!Array.isArray(books)) return [];
    const seen = new Set<string>();
    return books.filter((b) => {
      if (!b || !b.id) return false;
      const idKey = String(b.id).trim();
      if (!idKey || seen.has(idKey)) return false;
      seen.add(idKey);
      return true;
    });
  }, [books]);

  const selectedBook = useMemo(() => {
    if (!uniqueBooks || uniqueBooks.length === 0) return undefined;
    const found = uniqueBooks.find((b) => b.id === selectedBookId) || uniqueBooks[0];
    return found ? ensureBookHasReadableContent(found) : undefined;
  }, [uniqueBooks, selectedBookId]);

  const selectedBookRef = useRef<Book | undefined>(selectedBook);
  useEffect(() => {
    selectedBookRef.current = selectedBook;
  }, [selectedBook]);

  // Danh sách các trang nội dung đã được chuẩn hóa của cuốn sách đang chọn
  const readablePages = useMemo<BookPage[]>(() => {
    if (!selectedBook) return [];
    const safeBook = ensureBookHasReadableContent(selectedBook);
    if (Array.isArray(safeBook.pages) && safeBook.pages.length > 0) {
      return safeBook.pages.filter(
        (p: BookPage) => p && typeof p.content === "string"
      );
    }
    return [
      {
        pageNumber: 1,
        content:
          safeBook.content ||
          safeBook.description ||
          `Nội dung tác phẩm "${safeBook.title}" đang sẵn sàng để bạn đọc và suy ngẫm.`,
      },
    ];
  }, [selectedBook]);

  // Reset trang đang hiển thị khi đổi cuốn sách
  useEffect(() => {
    if (selectedBook) {
      const initialIdx = Math.max(
        0,
        Math.min((selectedBook.currentPage || 1) - 1, readablePages.length - 1)
      );
      setReaderPageIndex(initialIdx);
    } else {
      setReaderPageIndex(0);
    }
  }, [selectedBook?.id, readablePages.length]);

  // Tự động tạm dừng (pause) & cộng dồn bằng activeSegmentMs khi chuyển tab / thu nhỏ app / mất focus hoặc AFK.
  // Không tự chạy lại khi quay tab (người dùng chủ động bấm Tiếp tục).
  useEffect(() => {
    const markInteraction = () => {
      lastInteractionAtRef.current = Date.now();
      updateAfkWarning(null);
    };
    const pauseCornerForBackground = () => {
      if (!isReadingRef.current || !afkEnabledRef.current) return;
      const wasActivelyRunning = !isPausedRef.current && !isManuallyPausedRef.current;
      const now = Date.now();
      if (!isPausedRef.current && activeStartTimeRef.current !== null) {
        accumulatedMsRef.current = Math.min(
          MAX_READING_SECONDS * 1000,
          accumulatedMsRef.current +
            activeSegmentMs(
              activeStartTimeRef.current,
              now,
              lastTickAtRef.current,
              lastInteractionAtRef.current,
              isIntegratedReaderOpenRef.current,
              afkEnabledRef.current
            )
        );
      }
      activeStartTimeRef.current = null;
      lastTickAtRef.current = null;
      lastPeriodicSaveAtRef.current = now;
      const exactSec = Math.min(
        MAX_READING_SECONDS,
        Math.floor(accumulatedMsRef.current / 1000)
      );
      elapsedSecondsRef.current = exactSec;
      if (!isManuallyPausedRef.current) {
        isAutoPausedByVisibilityRef.current = true;
      }
      isPausedRef.current = true;
      setElapsedSeconds(exactSec);
      setIsPaused(true);
      if (wasActivelyRunning) {
        triggerAfkAlert("visibility", now);
      }
      saveReadingTimerState(
        {
          sessionId: sessionIdRef.current,
          isReading: true,
          isPaused: true,
          elapsedSeconds: exactSec,
          accumulatedMs: accumulatedMsRef.current,
          lastTickAt: null,
          sessionPages: sessionPagesRef.current,
          bookId: selectedBookRef.current?.id || "",
          bookTitle: selectedBookRef.current?.title || "",
          bookAuthor: selectedBookRef.current?.author || "",
        },
        false
      );
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        pauseCornerForBackground();
      }
    };

    const handleWindowBlur = () => {
      window.setTimeout(() => {
        if (typeof document !== "undefined" && !document.hasFocus()) {
          pauseCornerForBackground();
        }
      }, 40);
    };

    const interactionEvents = ["mousemove", "pointermove", "mousedown", "click", "keydown", "touchstart", "touchmove", "wheel", "pointerdown"];
    interactionEvents.forEach((ev) => window.addEventListener(ev, markInteraction, { passive: true }));
    document.addEventListener("scroll", markInteraction, { passive: true, capture: true });
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    return () => {
      interactionEvents.forEach((ev) => window.removeEventListener(ev, markInteraction));
      document.removeEventListener("scroll", markInteraction, { capture: true });
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, []);

  // ============================================================================
  // 2. ACCURATE READING TIMER INTERVAL WITH activeSegmentMs & AFK / MIDNIGHT GUARD
  // ============================================================================
  useEffect(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    isIntervalTickingRef.current = false;

    if (isReading && !isPaused) {
      const startNow = Date.now();
      if (activeStartTimeRef.current === null) {
        activeStartTimeRef.current = startNow;
      }
      lastTickAtRef.current = startNow;
      lastInteractionAtRef.current = startNow;
      acquireGlobalReadingTimerLock("corner-reader");
      timerRef.current = setInterval(() => {
        if (isIntervalTickingRef.current) return;
        if (!isGlobalReadingTimerOwner("corner-reader")) return;
        isIntervalTickingRef.current = true;
        try {
          const now = Date.now();
          if (afkEnabledRef.current && typeof document !== "undefined" && document.visibilityState !== "visible") {
            if (activeStartTimeRef.current !== null) {
              accumulatedMsRef.current = Math.min(
                MAX_READING_SECONDS * 1000,
                accumulatedMsRef.current +
                  activeSegmentMs(
                    activeStartTimeRef.current,
                    now,
                    lastTickAtRef.current,
                    lastInteractionAtRef.current,
                    isIntegratedReaderOpenRef.current,
                    afkEnabledRef.current
                  )
              );
              activeStartTimeRef.current = null;
            }
            lastTickAtRef.current = null;
            const pausedSec = Math.min(
              MAX_READING_SECONDS,
              Math.floor(accumulatedMsRef.current / 1000)
            );
            elapsedSecondsRef.current = pausedSec;
            isAutoPausedByVisibilityRef.current = !isManuallyPausedRef.current;
            isPausedRef.current = true;
            setElapsedSeconds(pausedSec);
            setIsPaused(true);
            triggerAfkAlert("visibility", now);
            saveReadingTimerState(
              {
                sessionId: sessionIdRef.current,
                isReading: true,
                isPaused: true,
                elapsedSeconds: pausedSec,
                accumulatedMs: accumulatedMsRef.current,
                lastTickAt: null,
                sessionPages: sessionPagesRef.current,
                bookId: selectedBookRef.current?.id || selectedBookId || "",
                bookTitle: selectedBookRef.current?.title || "",
                bookAuthor: selectedBookRef.current?.author || "",
              },
              false
            );
            return;
          }

          // AFK không tương tác chỉ áp dụng khi đang mở khung đọc sách online trong app
          const enforceIdleAfk = afkEnabledRef.current && isIntegratedReaderOpenRef.current;
          const isIdleAfk =
            enforceIdleAfk && now - lastInteractionAtRef.current >= READING_IDLE_TIMEOUT_MS;
          const isSuspendedGap =
            afkEnabledRef.current && lastTickAtRef.current !== null && now - lastTickAtRef.current > 2000;
          if (isIdleAfk || isSuspendedGap) {
            if (activeStartTimeRef.current !== null) {
              accumulatedMsRef.current = Math.min(
                MAX_READING_SECONDS * 1000,
                accumulatedMsRef.current +
                  activeSegmentMs(
                    activeStartTimeRef.current,
                    now,
                    lastTickAtRef.current,
                    lastInteractionAtRef.current,
                    enforceIdleAfk,
                    afkEnabledRef.current
                  )
              );
              activeStartTimeRef.current = null;
            }
            lastTickAtRef.current = null;
            const afkSec = Math.min(
              MAX_READING_SECONDS,
              Math.floor(accumulatedMsRef.current / 1000)
            );
            elapsedSecondsRef.current = afkSec;
            isAutoPausedByAfkRef.current = true;
            isPausedRef.current = true;
            setElapsedSeconds(afkSec);
            setIsPaused(true);
            saveReadingTimerState(
              {
                sessionId: sessionIdRef.current,
                isReading: true,
                isPaused: true,
                elapsedSeconds: afkSec,
                accumulatedMs: accumulatedMsRef.current,
                lastTickAt: null,
                sessionPages: sessionPagesRef.current,
                bookId: selectedBookRef.current?.id || selectedBookId || "",
                bookTitle: selectedBookRef.current?.title || "",
                bookAuthor: selectedBookRef.current?.author || "",
              },
              false
            );
            triggerAfkAlert(
              classifyAfkPauseReason({
                isHidden: false,
                isIdle: isIdleAfk,
                isSuspended: isSuspendedGap,
              }),
              now
            );
            return;
          }

          updateAfkWarning(
            enforceIdleAfk
              ? getAfkWarningRemainingSeconds(
                  now,
                  lastInteractionAtRef.current,
                  READING_IDLE_TIMEOUT_MS
                )
              : null
          );

          // Qua nửa đêm theo giờ Việt Nam (UTC+7): tách sang mã phiên mới cho ngày mới
          const currentDateKey = getVietnamDateKey(new Date(now));
          if (currentDateKey !== sessionDateKeyRef.current) {
            sessionDateKeyRef.current = currentDateKey;
            sessionIdRef.current = generateReadingSessionId();
            accumulatedMsRef.current = 0;
            creditedMinutesRef.current = 0;
            activeStartTimeRef.current = now;
            elapsedSecondsRef.current = 0;
            setElapsedSeconds(0);
          }

          const startAnchor = activeStartTimeRef.current ?? now;
          const totalElapsedMs = Math.min(
            MAX_READING_SECONDS * 1000,
            Math.max(
              0,
              accumulatedMsRef.current +
                activeSegmentMs(
                  startAnchor,
                  now,
                  lastTickAtRef.current,
                  lastInteractionAtRef.current,
                  enforceIdleAfk,
                  afkEnabledRef.current
                )
            )
          );
          const nextSec = Math.min(
            MAX_READING_SECONDS,
            Math.floor(totalElapsedMs / 1000)
          );
          lastTickAtRef.current = now;

          if (nextSec !== elapsedSecondsRef.current) {
            elapsedSecondsRef.current = nextSec;
            setElapsedSeconds(nextSec);
          }

          // Tự động lưu trạng thái đồng hồ định kỳ mỗi 10 giây
          if (now - lastPeriodicSaveAtRef.current >= 10000) {
            lastPeriodicSaveAtRef.current = now;
            saveReadingTimerState(
              {
                sessionId: sessionIdRef.current,
                isReading: true,
                isPaused: false,
                elapsedSeconds: nextSec,
                accumulatedMs: totalElapsedMs,
                lastTickAt: now,
                sessionPages: sessionPagesRef.current,
                bookId: selectedBookRef.current?.id || selectedBookId || "",
                bookTitle: selectedBookRef.current?.title || "",
                bookAuthor: selectedBookRef.current?.author || "",
              },
              false
            );
          }

          // Đồng bộ theo từng phút hoàn thành lên máy chủ
          const completedWholeMinutes = completedReadingMinutes(nextSec);
          const uncreditedMinutes = completedWholeMinutes - creditedMinutesRef.current;
          if (uncreditedMinutes >= CLOUD_SYNC_BATCH_MINUTES) {
            const deltaToPush =
              Math.floor(uncreditedMinutes / CLOUD_SYNC_BATCH_MINUTES) *
              CLOUD_SYNC_BATCH_MINUTES;
            creditedMinutesRef.current += deltaToPush;
            lastAutoCheckpointAtRef.current = now;
            const currentBookObj = selectedBookRef.current;
            const pagesCount = Math.max(1, sessionPagesRef.current);
            upsertReadingSessionById({
              sessionId: sessionIdRef.current,
              elapsedSeconds: nextSec,
              sessionPages: pagesCount,
              bookId: currentBookObj?.id || "",
              bookTitle: currentBookObj?.title || "Phiên đọc sách trực tiếp",
              bookAuthor: currentBookObj?.author || "Góc đọc của tôi",
            });
            if (onRecordReadingSessionRef.current) {
              Promise.resolve(
                onRecordReadingSessionRef.current(
                  completedWholeMinutes,
                  pagesCount,
                  {
                    id: currentBookObj?.id,
                    title: currentBookObj?.title || "Phiên đọc sách trực tiếp",
                    author: currentBookObj?.author || "Góc đọc của tôi",
                    sessionId: sessionIdRef.current,
                    silent: true,
                    finalizeOnly: false,
                    deltaMinutes: deltaToPush,
                    sessionTotalMinutes: completedWholeMinutes,
                  },
                  nextSec
                )
              ).then((res) => {
                if (res && res.ok === false) {
                  creditedMinutesRef.current = Math.max(
                    0,
                    creditedMinutesRef.current - deltaToPush
                  );
                }
              });
            }
          }

          if (nextSec >= MAX_READING_SECONDS) {
            accumulatedMsRef.current = MAX_READING_SECONDS * 1000;
            activeStartTimeRef.current = null;
            lastTickAtRef.current = null;
            isManuallyPausedRef.current = true;
            isPausedRef.current = true;
            setIsPaused(true);
            saveReadingTimerState(
              {
                sessionId: sessionIdRef.current,
                isReading: true,
                isPaused: true,
                elapsedSeconds: MAX_READING_SECONDS,
                accumulatedMs: MAX_READING_SECONDS * 1000,
                lastTickAt: null,
                sessionPages: sessionPagesRef.current,
                bookId: selectedBookRef.current?.id || selectedBookId || "",
                bookTitle: selectedBookRef.current?.title || "",
                bookAuthor: selectedBookRef.current?.author || "",
              },
              false
            );
            setSessionToast(
              "Phiên đọc đã đạt giới hạn tối đa 90 phút/phiên và đã được lưu!"
            );
            window.setTimeout(() => setSessionToast(null), 5500);
          }
        } finally {
          isIntervalTickingRef.current = false;
        }
      }, 250);
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      isIntervalTickingRef.current = false;
      releaseGlobalReadingTimerLock("corner-reader");
    };
  }, [isReading, isPaused, selectedBookId]);

  // Stop camera stream helper
  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  // ============================================================================
  // 3. BEFOREUNLOAD, PAGEHIDE & UNMOUNT AUTO-SAVE (CHỐNG CỘNG TRÙNG KHI ĐÓNG TRANG)
  // ============================================================================
  useEffect(() => {
    const flushUncommittedSessionOnExit = () => {
      if (!isIntegratedReaderOpenRef.current) {
        return;
      }
      if (hasCommittedCurrentSessionRef.current || isCommittingSessionRef.current) {
        return;
      }
      const uncommittedSec = computeExactCornerElapsedSeconds();
      if (uncommittedSec <= 0) {
        return;
      }
      const currentBookObj = selectedBookRef.current;
      saveReadingTimerState(
        {
          sessionId: sessionIdRef.current,
          isReading: true,
          isPaused: true,
          elapsedSeconds: uncommittedSec,
          accumulatedMs: uncommittedSec * 1000,
          lastTickAt: null,
          sessionPages: sessionPagesRef.current,
          bookId: currentBookObj?.id || "",
          bookTitle: currentBookObj?.title || "",
          bookAuthor: currentBookObj?.author || "",
        },
        false
      );
    };

    window.addEventListener("beforeunload", flushUncommittedSessionOnExit);
    window.addEventListener("pagehide", flushUncommittedSessionOnExit);

    return () => {
      window.removeEventListener("beforeunload", flushUncommittedSessionOnExit);
      window.removeEventListener("pagehide", flushUncommittedSessionOnExit);
      stopCameraStream();
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      isIntervalTickingRef.current = false;
      releaseGlobalReadingTimerLock("corner-reader");
      flushUncommittedSessionOnExit();
    };
  }, []);

  // Attach stream to video element when cameraActive becomes true
  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {
        // ignore play interruption
      });
    }
  }, [cameraActive]);

  // ============================================================================
  // 4. CAMERA OPTIONAL MODE WITH GRACEFUL FALLBACK TO STANDARD TIMER
  // ============================================================================
  const startCameraOptional = async () => {
    try {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        throw new Error("Trình duyệt không hỗ trợ Camera API");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 320 }, height: { ideal: 240 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setCameraFallbackNotice(null);
    } catch {
      stopCameraStream();
      setUseCameraTracking(false);
      setCameraFallbackNotice(
        "Thiết bị không có Camera hoặc chưa cấp quyền. Đã tự động chuyển sang Bộ đếm thời gian tiêu chuẩn."
      );
      window.setTimeout(() => {
        setCameraFallbackNotice(null);
      }, 6000);
    }
  };

  const handleToggleCameraMode = async () => {
    if (useCameraTracking) {
      stopCameraStream();
      setUseCameraTracking(false);
      setCameraFallbackNotice(null);
    } else {
      setUseCameraTracking(true);
      if (isReading && !isPaused) {
        await startCameraOptional();
      }
    }
  };

  // ============================================================================
  // 5. READING SESSION CONTROLS (START, PAUSE, RESUME, RESET, FINISH & SAVE)
  // ============================================================================
  const handleStartReading = async () => {
    const now = Date.now();
    if (!sessionIdRef.current || accumulatedMsRef.current === 0) {
      sessionIdRef.current = generateReadingSessionId();
      creditedMinutesRef.current = 0;
    }
    sessionDateKeyRef.current = getVietnamDateKey(new Date(now));
    activeStartTimeRef.current = now;
    lastTickAtRef.current = now;
    lastInteractionAtRef.current = now;
    lastPeriodicSaveAtRef.current = now;
    lastAutoCheckpointAtRef.current = now;
    if (sessionStartMsRef.current === 0) {
      sessionStartMsRef.current = now;
    }
    hasCommittedCurrentSessionRef.current = false;
    isCommittingSessionRef.current = false;
    isManuallyPausedRef.current = false;
    isAutoPausedByVisibilityRef.current = false;
    isAutoPausedByAfkRef.current = false;
    isReadingRef.current = true;
    isPausedRef.current = false;
    isIntegratedReaderOpenRef.current = true;
    setAfkAlert(null);
    updateAfkWarning(null);
    setIsReading(true);
    setIsPaused(false);
    setIsIntegratedReaderOpen(true);

    const exactSec = Math.floor(accumulatedMsRef.current / 1000);
    saveReadingTimerState(
      {
        sessionId: sessionIdRef.current,
        isReading: true,
        isPaused: false,
        elapsedSeconds: exactSec,
        accumulatedMs: accumulatedMsRef.current,
        lastTickAt: now,
        sessionPages: Math.max(1, sessionPagesRef.current),
        bookId: selectedBook?.id || selectedBookId || "",
        bookTitle: selectedBook?.title || "",
        bookAuthor: selectedBook?.author || "",
      },
      false
    );

    if (useCameraTracking && !cameraActive) {
      await startCameraOptional();
    }
  };

  // KHI HỌC SINH BẤM "KẾT THÚC ĐỌC":
  // KHI HỌC SINH BẤM "KẾT THÚC & LƯU":
  // Đẩy đủ số phút lẻ còn lại (remainingDelta = totalWholeMinutes - creditedMinutesRef.current) và BẮT BUỘC tạo bản ghi reading_sessions trên Cloud!
  const commitActiveReadingSession = async (
    _forceMinOneSecond: boolean,
    customRecoveredStreak?: number
  ): Promise<number> => {
    if (hasCommittedCurrentSessionRef.current || isCommittingSessionRef.current) {
      return 0;
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    isIntervalTickingRef.current = false;
    releaseGlobalReadingTimerLock("corner-reader");
    stopCameraStream();
    setAfkAlert(null);
    updateAfkWarning(null);

    const totalSec = Math.min(5400, computeExactCornerElapsedSeconds());
    const totalWholeMinutes = Math.min(90, Math.floor(totalSec / 60));
    if (totalWholeMinutes < 1) {
      setSessionToast(
        `Bạn mới đọc được ${totalSec} giây. Đọc đủ ít nhất 1 phút (60 giây) để lưu lên Cloud!`
      );
      window.setTimeout(() => {
        setSessionToast(null);
      }, 4500);
      return 0;
    }

    const activeSessionId = sessionIdRef.current || generateReadingSessionId();
    const remainingDelta = Math.max(0, totalWholeMinutes - creditedMinutesRef.current);

    hasCommittedCurrentSessionRef.current = true;
    isCommittingSessionRef.current = true;
    sessionStartMsRef.current = 0;
    accumulatedMsRef.current = 0;
    activeStartTimeRef.current = null;
    elapsedSecondsRef.current = 0;
    creditedMinutesRef.current = totalWholeMinutes;
    isManuallyPausedRef.current = false;
    isAutoPausedByVisibilityRef.current = false;
    isReadingRef.current = false;
    isPausedRef.current = false;

    const recordedPages = Math.max(1, Math.round(sessionPagesRef.current));

    setLocalAddedMinutes((prev) => prev + totalWholeMinutes);
    setLocalAddedPages((prev) => prev + recordedPages);
    setLocalAddedSessions((prev) => prev + 1);
    if (customRecoveredStreak && customRecoveredStreak > 0) {
      setLocalRecoveredStreak((prev) => Math.max(prev, customRecoveredStreak));
    }

    setSessionToast(`Đang lưu ${totalWholeMinutes} phút lên Cloud...`);

    let saveResult:
      | { ok: boolean; sessionId: string; minutes: number; errorMessage?: string }
      | void = undefined;
    try {
      upsertReadingSessionById({
        sessionId: activeSessionId,
        elapsedSeconds: totalSec,
        sessionPages: recordedPages,
        bookId: selectedBook?.id || "",
        bookTitle: selectedBook?.title || "Phiên đọc sách trực tiếp",
        bookAuthor: selectedBook?.author || "Góc đọc của tôi",
      });

      if (onRecordReadingSessionRef.current) {
        saveResult = await onRecordReadingSessionRef.current(
          totalWholeMinutes,
          recordedPages,
          selectedBook
            ? {
                id: selectedBook.id,
                title: selectedBook.title,
                author: selectedBook.author,
                sessionId: activeSessionId,
                silent: false,
                finalizeOnly: false,
                deltaMinutes: remainingDelta,
                sessionTotalMinutes: totalWholeMinutes,
              }
            : {
                title: "Phiên đọc sách trực tiếp",
                author: "Góc đọc của tôi",
                sessionId: activeSessionId,
                silent: false,
                finalizeOnly: false,
                deltaMinutes: remainingDelta,
                sessionTotalMinutes: totalWholeMinutes,
              },
          totalSec,
          customRecoveredStreak
        );
      }
    } catch (err: any) {
      saveResult = {
        ok: false,
        sessionId: activeSessionId,
        minutes: totalWholeMinutes,
        errorMessage: err?.message || String(err),
      };
    } finally {
      isCommittingSessionRef.current = false;
      creditedMinutesRef.current = 0;
    }

    if (saveResult && saveResult.ok === false) {
      setSessionToast(
        `LỖI LƯU CLOUD: ${saveResult.errorMessage || "Không thể ghi dữ liệu lên Firestore"}`
      );
      window.setTimeout(() => {
        setSessionToast(null);
      }, 8000);
    } else {
      const savedId = (saveResult && saveResult.sessionId) || activeSessionId;
      setSessionToast(
        `Đã lưu ${totalWholeMinutes} phút lên Cloud (Mã phiên: ${savedId})`
      );
      window.setTimeout(() => {
        setSessionToast(null);
      }, 6000);
    }

    lastTickAtRef.current = null;
    setIsReading(false);
    setIsPaused(false);
    setElapsedSeconds(0);
    sessionPagesRef.current = 1;
    setSessionPages(1);

    saveReadingTimerState(
      {
        sessionId: "",
        isReading: false,
        isPaused: false,
        elapsedSeconds: 0,
        accumulatedMs: 0,
        lastTickAt: null,
        sessionPages: 1,
        bookId: selectedBook?.id || selectedBookId || "",
        bookTitle: selectedBook?.title || "",
        bookAuthor: selectedBook?.author || "",
      },
      false
    );

    return totalWholeMinutes;
  };

  // Khi chuyển từ Khung đọc tích hợp sang Modal đọc sách toàn màn hình:
  // Lưu ngay thời gian đã đọc ở khung tích hợp (nếu có) trước khi mở Modal toàn màn hình để không mất giây đọc nào!
  const handleOpenFullReaderModal = () => {
    if (!selectedBook || !onSelectBook) return;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const uncommittedSec = computeExactCornerElapsedSeconds();
    if (!hasCommittedCurrentSessionRef.current && uncommittedSec > 0) {
      commitActiveReadingSession(false);
    }

    isIntegratedReaderOpenRef.current = false;
    isReadingRef.current = false;
    isPausedRef.current = false;
    setIsIntegratedReaderOpen(false);
    setIsReading(false);
    setIsPaused(false);

    stopCameraStream();
    onSelectBook({
      ...selectedBook,
      currentPage: readerPageIndex + 1,
    });
  };

  // Lật trang Trước / Sau ngay trong khung đọc tích hợp
  const handleFlipBookPage = (direction: "prev" | "next") => {
    if (readablePages.length === 0) return;
    const targetIdx =
      direction === "next"
        ? Math.min(readablePages.length - 1, readerPageIndex + 1)
        : Math.max(0, readerPageIndex - 1);

    const now = Date.now();
    if (!isReadingRef.current || isPausedRef.current) {
      isReadingRef.current = true;
      isPausedRef.current = false;
      isManuallyPausedRef.current = false;
      isAutoPausedByVisibilityRef.current = false;
      activeStartTimeRef.current = now;
      lastTickAtRef.current = now;
      if (sessionStartMsRef.current === 0) {
        sessionStartMsRef.current = now;
      }
      hasCommittedCurrentSessionRef.current = false;
      isCommittingSessionRef.current = false;
      setIsReading(true);
      setIsPaused(false);
    }

    if (targetIdx !== readerPageIndex) {
      setReaderPageIndex(targetIdx);
      if (integratedReaderScrollRef.current) {
        integratedReaderScrollRef.current.scrollTo({ top: 0, behavior: "smooth" });
      }
    }

    const nextPages =
      direction === "next"
        ? sessionPagesRef.current + 1
        : Math.max(1, sessionPagesRef.current);
    sessionPagesRef.current = nextPages;
    setSessionPages(nextPages);

    const currentExactMs = computeExactCornerElapsedMs();
    saveReadingTimerState(
      {
        isReading: true,
        isPaused: false,
        elapsedSeconds: Math.floor(currentExactMs / 1000),
        accumulatedMs: currentExactMs,
        lastTickAt: lastTickAtRef.current || now,
        sessionPages: nextPages,
        bookId: selectedBook?.id || selectedBookId || "",
        bookTitle: selectedBook?.title || "",
        bookAuthor: selectedBook?.author || "",
      },
      false
    );
  };

  const handlePauseOrResume = async () => {
    if (!isReading) return;
    if (isPaused) {
      const now = Date.now();
      activeStartTimeRef.current = now;
      lastTickAtRef.current = now;
      lastInteractionAtRef.current = now;
      lastPeriodicSaveAtRef.current = now;
      if (sessionStartMsRef.current === 0) {
        sessionStartMsRef.current = now;
      }
      isManuallyPausedRef.current = false;
      isAutoPausedByVisibilityRef.current = false;
      isAutoPausedByAfkRef.current = false;
      isPausedRef.current = false;
      setAfkAlert(null);
      updateAfkWarning(null);
      setIsPaused(false);
      const exactSec = Math.floor(accumulatedMsRef.current / 1000);
      saveReadingTimerState(
        {
          sessionId: sessionIdRef.current,
          isReading: true,
          isPaused: false,
          elapsedSeconds: exactSec,
          accumulatedMs: accumulatedMsRef.current,
          lastTickAt: now,
          sessionPages: sessionPagesRef.current,
          bookId: selectedBook?.id || selectedBookId || "",
          bookTitle: selectedBook?.title || "",
          bookAuthor: selectedBook?.author || "",
        },
        false
      );
      if (useCameraTracking && !cameraActive) {
        await startCameraOptional();
      }
    } else {
      const now = Date.now();
      if (activeStartTimeRef.current !== null) {
        accumulatedMsRef.current = Math.min(
          MAX_READING_SECONDS * 1000,
          accumulatedMsRef.current +
            activeSegmentMs(
              activeStartTimeRef.current,
              now,
              lastTickAtRef.current,
              lastInteractionAtRef.current,
              isIntegratedReaderOpenRef.current,
              afkEnabledRef.current
            )
        );
      }
      activeStartTimeRef.current = null;
      lastTickAtRef.current = null;
      lastPeriodicSaveAtRef.current = now;
      const exactSec = Math.min(
        MAX_READING_SECONDS,
        Math.floor(accumulatedMsRef.current / 1000)
      );
      elapsedSecondsRef.current = exactSec;
      isManuallyPausedRef.current = true;
      isAutoPausedByVisibilityRef.current = false;
      isPausedRef.current = true;
      setAfkAlert(null);
      updateAfkWarning(null);
      setElapsedSeconds(exactSec);
      setIsPaused(true);
      saveReadingTimerState(
        {
          sessionId: sessionIdRef.current,
          isReading: true,
          isPaused: true,
          elapsedSeconds: exactSec,
          accumulatedMs: accumulatedMsRef.current,
          lastTickAt: null,
          sessionPages: sessionPagesRef.current,
          bookId: selectedBook?.id || selectedBookId || "",
          bookTitle: selectedBook?.title || "",
          bookAuthor: selectedBook?.author || "",
        },
        false
      );
      stopCameraStream();
    }
  };

  const handleResetTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    stopCameraStream();
    setAfkAlert(null);
    updateAfkWarning(null);
    lastTickAtRef.current = null;
    activeStartTimeRef.current = null;
    accumulatedMsRef.current = 0;
    sessionStartMsRef.current = 0;
    hasCommittedCurrentSessionRef.current = false;
    isCommittingSessionRef.current = false;
    isManuallyPausedRef.current = false;
    isAutoPausedByVisibilityRef.current = false;
    isReadingRef.current = false;
    isPausedRef.current = false;
    elapsedSecondsRef.current = 0;
    sessionPagesRef.current = 1;
    setIsReading(false);
    setIsPaused(false);
    setElapsedSeconds(0);
    setSessionPages(1);
    saveReadingTimerState(
      {
        isReading: false,
        isPaused: false,
        elapsedSeconds: 0,
        accumulatedMs: 0,
        lastTickAt: null,
        sessionPages: 1,
        bookId: selectedBook?.id || selectedBookId || "",
        bookTitle: selectedBook?.title || "",
        bookAuthor: selectedBook?.author || "",
      },
      false
    );
  };

  const handleFinishAndSave = () => {
    commitActiveReadingSession(true);
  };

  // Khi người dùng bấm nút Đóng (X) hoặc Thu gọn khung đọc sách: TỰ ĐỘNG LƯU phiên đọc nếu đã có thời gian đọc
  const handleCloseIntegratedReader = () => {
    const totalSec = computeExactCornerElapsedSeconds();
    if (!hasCommittedCurrentSessionRef.current && totalSec > 0) {
      commitActiveReadingSession(false);
    }
    isIntegratedReaderOpenRef.current = false;
    setIsIntegratedReaderOpen(false);
  };

  // Mở khung đọc tích hợp và tự động bấm giờ ngay lập tức
  const handleToggleIntegratedReader = async () => {
    if (isIntegratedReaderOpen) {
      handleCloseIntegratedReader();
    } else {
      await handleStartReading();
    }
  };

  // ============================================================================
  // 6. QUICK STREAK & READING TIME RECOVERY HANDLERS (SINGLE ACCOUNT UPSERT)
  // ============================================================================
  const handleOpenRecoveryModal = () => {
    const scanRes = restoreAllAccountsTodayDataAndStreak({
      forceCreditTodayIfDropped: false,
    });
    const activeAccId = getCurrentActiveAccountStorageId();
    setRecoveryAccountList(scanRes.accounts);
    setSelectedRecoveryAccountId(activeAccId);

    const actuallyReadBook =
      uniqueBooks.find(
        (b) =>
          (b.currentPage || 1) > 1 &&
          b.lastReadAt &&
          b.lastReadAt !== "Chưa đọc" &&
          b.lastReadAt !== "Mượn tại thư viện trường"
      ) ||
      selectedBook ||
      uniqueBooks[0];
    const targetBookId = actuallyReadBook?.id || "";
    const detectedPagesFromBook = Math.max(
      1,
      actuallyReadBook &&
        (actuallyReadBook.currentPage || 1) > 1 &&
        actuallyReadBook.lastReadAt &&
        actuallyReadBook.lastReadAt !== "Chưa đọc"
        ? actuallyReadBook.currentPage - 1
        : sessionPagesRef.current || 5
    );
    const suggestedMins = Math.max(
      10,
      Math.ceil(computeExactCornerElapsedSeconds() / 60),
      Number(stats?.totalMinutesToday || 0) > 0 ? Number(stats?.totalMinutesToday) : 15
    );
    const suggestedStreak = Math.max(
      1,
      Number(stats?.currentStreak || 0),
      Number(stats?.longestStreak || 0),
      Number(readingStreak || 0),
      1
    );

    setRecoveryBookId(targetBookId);
    setRecoveryPages(detectedPagesFromBook);
    setRecoveryMinutes(suggestedMins);
    setRecoveryStreakDays(suggestedStreak);
    setIsRecoveryModalOpen(true);
  };

  const handleRestoreAllAccountsToday = () => {
    // Chỉ khôi phục (Upsert) cho đúng 1 tài khoản đang được chọn, tuyệt đối không áp dụng cho toàn bộ tài khoản khác
    const currentActiveId = getCurrentActiveAccountStorageId();
    const targetAccId = (selectedRecoveryAccountId || currentActiveId).trim();
    if (!targetAccId) return;

    const matchedAcc = recoveryAccountList.find((a) => a.accountId === targetAccId);
    const targetBook =
      uniqueBooks.find((b) => b.id === recoveryBookId) || selectedBook || uniqueBooks[0];
    const safeMins = Math.max(1, Math.min(180, Math.round(Number(recoveryMinutes) || 15)));
    const safePages = Math.max(1, Math.min(500, Math.round(Number(recoveryPages) || 5)));

    const res = restoreSingleAccountDataAndStreak({
      accountId: targetAccId,
      displayName: matchedAcc?.displayName,
      className: matchedAcc?.className,
      email: matchedAcc?.email,
      streakDays: Math.max(1, Math.round(Number(recoveryStreakDays) || 1)),
      minutesToday: safeMins,
      pagesToday: safePages,
      bookId: targetBook?.id,
      bookTitle: targetBook?.title || "Phiên đọc sách khôi phục",
      bookAuthor: targetBook?.author || "Thư viện READ+",
    });
    const restoredStats = (res as any)?.nextStats ?? res;
    const restoredStreak = Math.max(1, Number(restoredStats?.currentStreak) || 1);
    void flushUnsyncedReadingSessionsToServer().catch(() => {});

    if (targetAccId === currentActiveId) {
      setLocalRecoveredStreak((prev) => Math.max(prev, restoredStreak));
    }
    setSessionToast(
      `Đã ghi đè (Upsert) dữ liệu hôm nay cho tài khoản ${
        matchedAcc?.displayName || targetAccId
      }: ${safeMins} phút, Chuỗi ${restoredStreak} ngày!`
    );
    window.setTimeout(() => {
      setSessionToast(null);
    }, 5500);
  };

  const cornerBackupFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleQuickRestore7DaysSample = () => {
    const currentActiveId = getCurrentActiveAccountStorageId();
    const targetAccId = (selectedRecoveryAccountId || currentActiveId).trim();
    if (!targetAccId) return;
    const matchedAcc = recoveryAccountList.find((a) => a.accountId === targetAccId);
    const res = quickGenerate7DaysReadingHistory({
      accountId: targetAccId,
      displayName: matchedAcc?.displayName,
      className: matchedAcc?.className,
      email: matchedAcc?.email,
      streakDays: Math.max(1, recoveryStreakDays || 1),
    });
    setRecoveryStreakDays(res.streakDays);
    if (targetAccId === currentActiveId) {
      setLocalRecoveredStreak((prev) => Math.max(prev, res.streakDays));
    }
    setSessionToast(
      `Đã tính lại lịch sử đọc thực tế cho tài khoản ${
        matchedAcc?.displayName || targetAccId
      }: Chuỗi ${res.streakDays} ngày, Tổng ${res.totalMinutesAdded} phút & ${res.totalPagesAdded} trang!`
    );
    window.setTimeout(() => {
      setSessionToast(null);
    }, 5500);
    setIsRecoveryModalOpen(false);
  };

  const handleCornerExportJsonBackup = () => {
    try {
      const info = exportFullLocalStorageBackupJson();
      setSessionToast(
        `Đã xuất file sao lưu "${info.filename}" (${info.keysCount} phân vùng dữ liệu) thành công!`
      );
      window.setTimeout(() => setSessionToast(null), 5000);
    } catch {}
  };

  const handleCornerImportJsonBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = importFullLocalStorageBackupJson(text);
      setSessionToast(result.message);
      window.setTimeout(() => setSessionToast(null), 6000);
    } catch {
      setSessionToast("Không thể đọc file sao lưu (.json). Vui lòng kiểm tra lại định dạng file.");
      window.setTimeout(() => setSessionToast(null), 5000);
    } finally {
      if (cornerBackupFileInputRef.current) {
        cornerBackupFileInputRef.current.value = "";
      }
    }
  };

  const handleConfirmStreakAndSessionRecovery = (e: React.FormEvent) => {
    e.preventDefault();
    const currentActiveId = getCurrentActiveAccountStorageId();
    const targetAccId = (selectedRecoveryAccountId || currentActiveId).trim();
    if (!targetAccId) return;

    const targetBook =
      uniqueBooks.find((b) => b.id === recoveryBookId) || selectedBook || uniqueBooks[0];
    const safeMins = Math.max(1, Math.min(180, Math.round(Number(recoveryMinutes) || 15)));
    const safePages = Math.max(1, Math.min(500, Math.round(Number(recoveryPages) || 5)));
    const safeStreak = Math.max(1, Math.min(365, Math.round(Number(recoveryStreakDays) || 1)));

    const matchedAcc = recoveryAccountList.find((a) => a.accountId === targetAccId);

    // Cơ chế Ghi đè (Upsert) chỉ cập nhật đúng `targetAccId` được chọn, không cộng dồn thêm qua onRecordReadingSession
    const res = restoreSingleAccountDataAndStreak({
      accountId: targetAccId,
      displayName: matchedAcc?.displayName,
      className: matchedAcc?.className,
      email: matchedAcc?.email,
      streakDays: safeStreak,
      minutesToday: safeMins,
      pagesToday: safePages,
      bookId: targetBook?.id,
      bookTitle: targetBook?.title || "Phiên đọc sách khôi phục",
      bookAuthor: targetBook?.author || "Thư viện READ+",
    });
    const restoredStats = (res as any)?.nextStats ?? res;
    const restoredStreak = Math.max(safeStreak, Number(restoredStats?.currentStreak) || 0);
    void flushUnsyncedReadingSessionsToServer().catch(() => {});

    if (targetAccId === currentActiveId) {
      setLocalRecoveredStreak((prev) => Math.max(prev, restoredStreak));
    }

    setSessionToast(
      `Đã ghi đè (Upsert) phiên đọc hôm nay (${safeMins} phút • ${safePages} trang • Chuỗi ${restoredStreak} ngày) cho đúng tài khoản ${matchedAcc?.displayName || targetAccId}!`
    );
    window.setTimeout(() => {
      setSessionToast(null);
    }, 5500);
    setIsRecoveryModalOpen(false);
  };

  // ============================================================================
  // 7. COMPUTED STATS (SYNCED WITH PARENT + LIVE OPTIMISTIC SESSION)
  // ============================================================================
  const baseMinutesToday = Math.max(
    0,
    Number(stats?.totalMinutesToday ?? readingMinutesToday ?? 0)
  );
  const baseMinutesWeek = Math.max(
    baseMinutesToday,
    Number(stats?.totalMinutesWeek ?? baseMinutesToday)
  );
  const basePagesToday = Math.max(0, Number(stats?.totalPagesToday ?? 0));
  const basePagesRead = Math.max(
    basePagesToday,
    Number(stats?.totalPagesRead ?? basePagesToday)
  );
  const baseStreak = Math.max(
    0,
    Number(stats?.currentStreak ?? readingStreak ?? 0)
  );

  // Reset optimistic counters whenever parent stats catch up
  const prevParentMinutesRef = useRef<number>(baseMinutesToday);
  const prevParentPagesRef = useRef<number>(basePagesRead);
  useEffect(() => {
    if (baseMinutesToday > prevParentMinutesRef.current) {
      const diff = baseMinutesToday - prevParentMinutesRef.current;
      setLocalAddedMinutes((prev) => Math.max(0, prev - diff));
      prevParentMinutesRef.current = baseMinutesToday;
    }
    if (basePagesRead > prevParentPagesRef.current) {
      const diff = basePagesRead - prevParentPagesRef.current;
      setLocalAddedPages((prev) => Math.max(0, prev - diff));
      prevParentPagesRef.current = basePagesRead;
    }
  }, [baseMinutesToday, basePagesRead]);

  // Live preview of uncredited completed minutes while timer is running
  const liveRunningMinutes = isReading
    ? Math.max(0, completedReadingMinutes(elapsedSeconds) - creditedMinutesRef.current)
    : 0;

  const minutesToday = baseMinutesToday + liveRunningMinutes;
  const minutesWeek = baseMinutesWeek + liveRunningMinutes;
  const pagesToday = basePagesToday;
  const pagesReadTotal = basePagesRead;
  const streak = Math.max(localRecoveredStreak, baseStreak);

  const dailyGoalPct = Math.min(
    100,
    Math.round((minutesToday / DAILY_GOAL_MINUTES) * 100)
  );
  const isGoalReached = minutesToday >= DAILY_GOAL_MINUTES;

  const currentReadablePageObj =
    readablePages[readerPageIndex] || readablePages[0] || null;

  return (
    <section
      aria-label="Góc đọc của tôi - Thống kê đọc sách"
      className={`rounded-3xl bg-white dark:bg-[#111C2D] border border-emerald-900/15 dark:border-emerald-500/20 shadow-md overflow-hidden transition-all ${
        compact ? "p-4 sm:p-5" : "p-5 sm:p-6"
      }`}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-[#1E5E3A] text-white flex items-center justify-center shadow-sm shrink-0">
            <Sparkles className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#1E5E3A] dark:text-emerald-400">
                {title || "GÓC ĐỌC CỦA TÔI"}
              </span>
              {isReading ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300/60 dark:border-amber-700/60 animate-pulse">
                  <Clock className="w-3 h-3" />
                  Đang bấm giờ đọc sách: {formatTimerHHMMSS(elapsedSeconds)}
                </span>
              ) : isGoalReached ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-[#1E5E3A] dark:text-emerald-300 border border-emerald-300/50 dark:border-emerald-700/50">
                  <CheckCircle2 className="w-3 h-3" />
                  Đạt mục tiêu hôm nay
                </span>
              ) : null}
              {firestoreSyncStatus && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    firestoreSyncStatus.status === "success"
                      ? "bg-emerald-50 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700"
                      : firestoreSyncStatus.status === "syncing"
                      ? "bg-amber-50 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700 animate-pulse"
                      : "bg-rose-50 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700"
                  }`}
                  title={firestoreSyncStatus.message}
                >
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  <span>{firestoreSyncStatus.message}</span>
                </span>
              )}
            </div>
            <h3 className="font-serif font-bold text-base sm:text-lg text-slate-900 dark:text-white leading-snug">
              {subtitle || "Theo dõi Phiên đọc sách & Bộ đếm thời gian trực tiếp"}
            </h3>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {!isReading ? (
            <button
              type="button"
              onClick={handleStartReading}
              className="px-3.5 py-2 rounded-xl bg-[#1E5E3A] hover:bg-[#17492D] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Bắt đầu đọc ngay</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinishAndSave}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Hoàn thành & Lưu ({formatTimerHHMMSS(elapsedSeconds)})</span>
            </button>
          )}

          {selectedBook && (
            <button
              type="button"
              onClick={handleToggleIntegratedReader}
              className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer border ${
                isIntegratedReaderOpen
                  ? "bg-emerald-700 text-white border-emerald-600"
                  : "bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/70 text-[#1E5E3A] dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{isIntegratedReaderOpen ? "Ẩn trang sách" : "Mở khung đọc"}</span>
            </button>
          )}

          {/* Nút Khôi phục Chuỗi & Thời gian đọc bị sót */}
          <button
            type="button"
            onClick={handleOpenRecoveryModal}
            className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 dark:hover:bg-amber-900/70 text-amber-800 dark:text-amber-300 border border-amber-300/70 dark:border-amber-700/60 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Khôi phục lại chuỗi ngày đọc và đồng bộ bù thời gian đọc từ trang sách đã lật"
          >
            <RefreshCw className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Khôi phục Chuỗi & Thời gian đọc</span>
          </button>

          {onOpenPaperBookCamera && (
            <button
              type="button"
              onClick={onOpenPaperBookCamera}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-amber-500" />
              <span>Đọc sách giấy AI</span>
            </button>
          )}

          {onOpenJournal && (
            <button
              type="button"
              onClick={onOpenJournal}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#1E5E3A] dark:text-emerald-400" />
              <span>Nhật ký đọc</span>
            </button>
          )}
        </div>
      </div>

      {/* ========================================================================
          KHUNG ĐỌC SÁCH QUA LINK WEB NGOÀI ĐANG DIỄN RA
         ======================================================================== */}
      {hasActiveExternalWebSession && (
        <div className="mb-5 animate-in fade-in duration-150">
          <ExternalWebLinkReader
            inline
            userId={getCurrentActiveAccountStorageId()}
            onRecordReadingSession={(mins, pages, bookInfo, secs) => {
              onRecordReadingSession?.(mins, pages, bookInfo, secs);
            }}
          />
        </div>
      )}

      {/* ========================================================================
          MODAL KHÔI PHỤC CHUỖI & ĐỒNG BỘ PHIÊN ĐỌC BỊ SÓT
         ======================================================================== */}
      {isRecoveryModalOpen && (
        <div className="mb-5 p-4 sm:p-5 rounded-2xl bg-amber-50/90 dark:bg-slate-900/95 border-2 border-amber-400/70 dark:border-amber-600/60 shadow-lg animate-in fade-in duration-150">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-serif font-bold text-sm sm:text-base text-slate-900 dark:text-white">
                  Khôi phục Nhanh Chuỗi & Thời gian đọc Hôm nay
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Phục hồi chuỗi ngày đọc liên tiếp và thời gian đọc thực tế hôm nay cho tài khoản của bạn hoặc toàn bộ học sinh.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleQuickRestore7DaysSample}
                className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>Khôi phục nhanh dữ liệu mẫu 7 ngày qua</span>
              </button>
              <button
                type="button"
                onClick={handleRestoreAllAccountsToday}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Khôi phục Toàn bộ Chuỗi & Thời gian đọc Hôm nay</span>
              </button>
              <button
                type="button"
                onClick={handleCornerExportJsonBackup}
                className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                <span>Xuất file sao lưu (.json)</span>
              </button>
              <button
                type="button"
                onClick={() => cornerBackupFileInputRef.current?.click()}
                className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Nhập file sao lưu (.json)</span>
              </button>
              <input
                ref={cornerBackupFileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleCornerImportJsonBackup}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => setIsRecoveryModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-amber-200/60 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                title="Đóng hộp thoại"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <form onSubmit={handleConfirmStreakAndSessionRecovery} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              {/* Chọn tài khoản cần khôi phục */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Tài khoản cần khôi phục
                </label>
                <select
                  value={selectedRecoveryAccountId}
                  onChange={(e) => {
                    const nextAccId = e.target.value;
                    setSelectedRecoveryAccountId(nextAccId);
                    const foundAcc = recoveryAccountList.find(
                      (a) => a.accountId === nextAccId
                    );
                    if (foundAcc) {
                      setRecoveryStreakDays(
                        Math.max(1, foundAcc.currentStreak, foundAcc.longestStreak)
                      );
                      if (foundAcc.minutesToday > 0) {
                        setRecoveryMinutes(foundAcc.minutesToday);
                      }
                      if (foundAcc.pagesToday > 0) {
                        setRecoveryPages(foundAcc.pagesToday);
                      }
                    }
                  }}
                  className="w-full rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white"
                >
                  <option value={getCurrentActiveAccountStorageId()}>
                    👤 Tài khoản đang đăng nhập ({getCurrentActiveAccountStorageId()})
                  </option>
                  {recoveryAccountList
                    .filter((a) => a.accountId !== getCurrentActiveAccountStorageId())
                    .map((acc, idx) => (
                      <option key={`${acc.accountId}-${idx}`} value={acc.accountId}>
                        🎓 {acc.displayName}
                        {acc.className ? ` (${acc.className})` : ""} — Chuỗi: {acc.currentStreak} ngày
                      </option>
                    ))}
                </select>
              </div>

              {/* Chọn cuốn sách vừa đọc */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Cuốn sách vừa đọc
                </label>
                <select
                  value={recoveryBookId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setRecoveryBookId(nextId);
                    const b = uniqueBooks.find((item) => item.id === nextId);
                    if (
                      b &&
                      (b.currentPage || 1) > 1 &&
                      b.lastReadAt &&
                      b.lastReadAt !== "Chưa đọc"
                    ) {
                      setRecoveryPages(Math.max(1, b.currentPage - 1));
                    }
                  }}
                  className="w-full rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white"
                >
                  {uniqueBooks.map((b, idx) => (
                    <option key={`${b.id}-${idx}`} value={b.id}>
                      {b.title}{" "}
                      {b.currentPage > 1 && b.lastReadAt !== "Chưa đọc"
                        ? `(Đang ở trang ${b.currentPage})`
                        : ""}
                    </option>
                  ))}
                </select>
              </div>

              {/* Số phút đọc thực tế cần cộng bù */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Thời gian đọc hôm nay (phút)
                </label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={recoveryMinutes}
                  onChange={(e) =>
                    setRecoveryMinutes(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="w-full rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                />
              </div>

              {/* Số trang đã lật & Số ngày chuỗi cần khôi phục */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Số trang đã đọc
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={recoveryPages}
                    onChange={(e) =>
                      setRecoveryPages(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="w-full rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Chuỗi (ngày)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={recoveryStreakDays}
                    onChange={(e) =>
                      setRecoveryStreakDays(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="w-full rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-2.5 py-2 text-xs font-bold text-amber-700 dark:text-amber-400"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsRecoveryModalOpen(false)}
                className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-[#1E5E3A] hover:bg-[#16492D] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Xác nhận Khôi phục & Lưu bền vững</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ========================================================================
          LIVE READING TIMER & SESSION CONTROLLER BAR
         ======================================================================== */}
      <div className="mb-4 rounded-2xl bg-gradient-to-r from-[#133829] via-[#1B4D36] to-[#1E5E3A] text-white p-4 sm:p-5 shadow-md border border-emerald-400/20">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Left: Prominent Digital Reading Clock */}
          <div className="flex items-center gap-3.5">
            <div
              className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center shrink-0 border transition-all ${
                isReading && !isPaused
                  ? "bg-amber-400/20 border-amber-300 text-amber-300 shadow-lg shadow-amber-500/10"
                  : "bg-white/10 border-white/15 text-emerald-200"
              }`}
            >
              <Clock
                className={`w-6 h-6 sm:w-7 sm:h-7 ${
                  isReading && !isPaused ? "animate-spin" : ""
                }`}
                style={{ animationDuration: "8s" }}
              />
            </div>

            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-200/90">
                  BỘ ĐẾM THỜI GIAN ĐỌC SÁCH (READING TIMER)
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                    !isReading
                      ? "bg-white/15 text-emerald-100"
                      : isPaused
                      ? "bg-amber-500/30 text-amber-200 border border-amber-400/40"
                      : "bg-emerald-400/25 text-emerald-200 border border-emerald-300/40"
                  }`}
                >
                  {!isReading ? "Sẵn sàng" : isPaused ? "Tạm dừng" : "Đang tính giờ"}
                </span>
              </div>

              <div className="flex items-baseline gap-3 mt-0.5">
                <span
                  aria-live="polite"
                  className="font-mono font-black text-2xl sm:text-3xl tracking-wider text-white drop-shadow-sm"
                >
                  {formatTimerHHMMSS(elapsedSeconds)}
                </span>
                <span className="text-xs text-emerald-100/85 font-medium">
                  ({Math.max(1, Math.ceil(Math.max(1, elapsedSeconds) / 60))} phút quy đổi)
                </span>
              </div>
            </div>
          </div>

          {/* Middle: Book Selector & Pages Read Counter */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
            {books.length > 0 && (
              <div className="relative min-w-[180px] max-w-[260px] flex-1">
                <label htmlFor="reading-corner-book-select" className="sr-only">
                  Chọn sách đang đọc
                </label>
                <select
                  id="reading-corner-book-select"
                  value={selectedBookId}
                  onChange={(e) => {
                    const newId = e.target.value;
                    setSelectedBookId(newId);
                    const found = books.find((b) => b.id === newId);
                    saveReadingTimerState(
                      {
                        isReading: isReadingRef.current,
                        isPaused: isPausedRef.current,
                        elapsedSeconds: elapsedSecondsRef.current,
                        lastTickAt:
                          isReadingRef.current && !isPausedRef.current
                            ? Date.now()
                            : null,
                        sessionPages: sessionPagesRef.current,
                        bookId: newId || "",
                        bookTitle: found?.title || "",
                        bookAuthor: found?.author || "",
                      },
                      true
                    );
                  }}
                  className="w-full appearance-none rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white text-xs font-semibold pl-3 pr-8 py-2 focus:outline-none focus:ring-2 focus:ring-amber-400 cursor-pointer truncate"
                >
                  {uniqueBooks.map((b, idx) => (
                    <option key={`${b.id}-${idx}`} value={b.id} className="text-slate-900 bg-white">
                      📖 {b.title}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-emerald-200 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            )}

            {/* Pages read stepper */}
            <div className="inline-flex items-center gap-1.5 bg-white/10 border border-white/20 rounded-xl px-2.5 py-1.5">
              <span className="text-[11px] font-semibold text-emerald-100">Trang đọc:</span>
              <button
                type="button"
                onClick={() =>
                  setSessionPages((p) => {
                    const nextP = Math.max(1, p - 1);
                    sessionPagesRef.current = nextP;
                    return nextP;
                  })
                }
                className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
                title="Giảm số trang"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="font-mono font-bold text-xs min-w-[24px] text-center text-amber-300">
                {sessionPages}
              </span>
              <button
                type="button"
                onClick={() =>
                  setSessionPages((p) => {
                    const nextP = p + 1;
                    sessionPagesRef.current = nextP;
                    return nextP;
                  })
                }
                className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
                title="Tăng số trang"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Right: Timer Controls & Optional Camera Switch */}
          <div className="flex flex-wrap items-center gap-2">
            {!isReading ? (
              <button
                type="button"
                onClick={handleStartReading}
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs inline-flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Bắt đầu đọc</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handlePauseOrResume}
                  className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {isPaused ? (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current text-amber-300" />
                      <span>Tiếp tục</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-3.5 h-3.5 text-amber-300" />
                      <span>Tạm dừng</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleFinishAndSave}
                  className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Hoàn thành & Lưu</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetTimer}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-emerald-100 transition-colors cursor-pointer"
                  title="Đặt lại đồng hồ"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            {/* Optional Camera toggle button */}
            <button
              type="button"
              onClick={handleToggleCameraMode}
              className={`px-2.5 py-2 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                useCameraTracking
                  ? "bg-emerald-500/30 border-emerald-300/60 text-white"
                  : "bg-white/5 hover:bg-white/15 border-white/15 text-emerald-100/90"
              }`}
              title="Tùy chọn bật/tắt Camera AI (Không bắt buộc)"
            >
              {useCameraTracking ? (
                <>
                  <Camera className="w-3.5 h-3.5 text-amber-300" />
                  <span>Camera: Bật</span>
                </>
              ) : (
                <>
                  <CameraOff className="w-3.5 h-3.5 text-emerald-200/80" />
                  <span>Không dùng Camera</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Optional Live Camera Preview or Fallback Notice */}
        {(cameraActive || cameraFallbackNotice || sessionToast) && (
          <div className="mt-3 pt-3 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
            {cameraActive && (
              <div className="flex items-center gap-2.5">
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  className="w-16 h-12 rounded-lg object-cover border border-emerald-300/50 bg-black"
                />
                <span className="text-xs text-emerald-100 font-medium">
                  Camera đang hỗ trợ ghi nhận sự tập trung khi đọc sách.
                </span>
              </div>
            )}

            {cameraFallbackNotice && (
              <p className="text-xs text-amber-200 font-semibold">
                ℹ️ {cameraFallbackNotice}
              </p>
            )}

            {sessionToast && (
              <div className="px-3 py-1.5 rounded-xl bg-emerald-500/30 border border-emerald-300/50 text-xs font-bold text-white flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-amber-300 shrink-0" />
                <span>{sessionToast}</span>
              </div>
            )}
          </div>
        )}

        <AfkReadingAlert
          variant="banner"
          warningSeconds={afkWarningSeconds}
          pausedReason={afkAlert?.reason ?? null}
          pausedAtMs={afkAlert?.pausedAtMs ?? null}
          elapsedSeconds={elapsedSeconds}
          bookTitle={selectedBook?.title}
          onConfirmActive={() => {
            lastInteractionAtRef.current = Date.now();
            updateAfkWarning(null);
          }}
          onResume={() => {
            if (isPaused) {
              handlePauseOrResume();
            } else {
              setAfkAlert(null);
            }
          }}
          onDismiss={() => setAfkAlert(null)}
          className="mt-3"
        />
      </div>

      {/* ========================================================================
          INTEGRATED BOOK CONTENT READER (KHUNG ĐỌC NỘI DUNG SÁCH TRỰC TIẾP)
         ======================================================================== */}
      {isIntegratedReaderOpen && selectedBook && (
        <div className="mb-5 rounded-3xl border-2 border-[#1E5E3A]/25 dark:border-emerald-500/30 bg-[#FDFBF7] dark:bg-[#0B1320] shadow-inner overflow-hidden transition-all animate-in fade-in duration-200">
          {/* Reader Top Toolbar */}
          <div className="px-4 sm:px-6 py-3 bg-[#F4EFE6] dark:bg-slate-900/90 border-b border-stone-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#1E5E3A] text-white flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h4 className="font-serif font-bold text-sm sm:text-base text-stone-900 dark:text-white truncate">
                  {selectedBook.title}
                </h4>
                <p className="text-[11px] text-stone-500 dark:text-slate-400 truncate">
                  {selectedBook.author} • Trang {readerPageIndex + 1} /{" "}
                  {Math.max(1, readablePages.length)}
                </p>
              </div>
            </div>

            {/* Right Toolbar: Live Timer Pill + Font Size + Fullscreen Reader Modal */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-950 text-amber-300 font-mono text-xs font-extrabold border border-emerald-700">
                <Clock className="w-3.5 h-3.5 text-emerald-400" />
                <span>{formatTimerHHMMSS(elapsedSeconds)}</span>
              </div>

              <div className="inline-flex items-center gap-1 bg-white dark:bg-slate-800 border border-stone-200 dark:border-slate-700 rounded-xl px-2 py-1">
                <Type className="w-3.5 h-3.5 text-stone-500 dark:text-slate-400" />
                <button
                  type="button"
                  onClick={() => setReaderFontSize((s) => Math.max(14, s - 1))}
                  className="px-1.5 text-xs font-bold text-stone-700 dark:text-slate-200 hover:text-[#1E5E3A] cursor-pointer"
                  title="Giảm cỡ chữ"
                >
                  A-
                </button>
                <span className="text-[11px] font-mono text-stone-500 dark:text-slate-400">
                  {readerFontSize}
                </span>
                <button
                  type="button"
                  onClick={() => setReaderFontSize((s) => Math.min(26, s + 1))}
                  className="px-1.5 text-xs font-bold text-stone-700 dark:text-slate-200 hover:text-[#1E5E3A] cursor-pointer"
                  title="Tăng cỡ chữ"
                >
                  A+
                </button>
              </div>

              {onSelectBook && (
                <button
                  type="button"
                  onClick={handleOpenFullReaderModal}
                  className="px-3 py-1.5 rounded-xl bg-[#1E5E3A] hover:bg-[#16492D] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                  title="Mở chế độ đọc sách toàn màn hình kèm Trợ lý AI"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Mở toàn màn hình</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleCloseIntegratedReader}
                className="p-1.5 rounded-xl bg-stone-200/70 hover:bg-stone-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-stone-600 dark:text-slate-300 cursor-pointer"
                title="Đóng khung đọc và tự động lưu thời gian đọc"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Book Page Content Body */}
          <div
            ref={integratedReaderScrollRef}
            className="max-h-[420px] overflow-y-auto px-5 sm:px-10 py-6 sm:py-8 font-serif text-stone-800 dark:text-slate-100 leading-relaxed select-text"
            style={{ fontSize: `${readerFontSize}px`, lineHeight: 1.85 }}
          >
            {currentReadablePageObj ? (
              <div className="max-w-3xl mx-auto space-y-4">
                {currentReadablePageObj.content
                  .split(/\n+/)
                  .map((p: string) => p.trim())
                  .filter(Boolean)
                  .map((paragraph: string, idx: number) => (
                    <p key={idx} className="indent-6 text-justify">
                      {paragraph}
                    </p>
                  ))}
              </div>
            ) : (
              <p className="text-center text-sm text-stone-500 py-8">
                Đang tải nội dung trang sách...
              </p>
            )}
          </div>

          {/* Reader Bottom Pagination Bar */}
          <div className="px-4 sm:px-6 py-3 bg-[#F4EFE6] dark:bg-slate-900/90 border-t border-stone-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => handleFlipBookPage("prev")}
              disabled={readerPageIndex <= 0}
              className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-stone-300 dark:border-slate-700 text-xs font-bold text-stone-700 dark:text-slate-200 inline-flex items-center gap-1.5 disabled:opacity-40 hover:bg-stone-100 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Trang trước</span>
            </button>

            <div className="flex items-center gap-2 text-xs font-semibold text-stone-600 dark:text-slate-300">
              <span>
                Trang <strong>{readerPageIndex + 1}</strong> /{" "}
                <strong>{Math.max(1, readablePages.length)}</strong>
              </span>
              <span className="text-stone-400">•</span>
              <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                Đã đọc {sessionPages} trang trong phiên này
              </span>
            </div>

            <button
              type="button"
              onClick={() => handleFlipBookPage("next")}
              disabled={readerPageIndex >= readablePages.length - 1}
              className="px-3.5 py-1.5 rounded-xl bg-[#1E5E3A] hover:bg-[#16492D] text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <span>Trang tiếp (+1 trang)</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Daily Progress Bar */}
      <div className="mb-4 p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-900/10 dark:border-emerald-500/20">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            Mục tiêu đọc sách mỗi ngày ({DAILY_GOAL_MINUTES} phút)
          </span>
          <span className="font-extrabold text-[#1E5E3A] dark:text-emerald-400">
            {minutesToday}/{DAILY_GOAL_MINUTES} phút ({dailyGoalPct}%)
          </span>
        </div>
        <div className="w-full h-2.5 rounded-full bg-emerald-900/10 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#1E5E3A] via-[#2E7D4E] to-emerald-400 transition-all duration-500"
            style={{ width: `${dailyGoalPct}%` }}
          />
        </div>
      </div>

      {/* 4 Key Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Card 1: Phút đọc hôm nay */}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/80 text-[#1E5E3A] dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
              Hôm nay đã đọc
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white leading-tight">
              {minutesToday}{" "}
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                phút
              </span>
            </p>
          </div>
        </div>

        {/* Card 2: Chuỗi ngày đọc liên tiếp */}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/80 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Flame className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
              Chuỗi đọc liên tiếp
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white leading-tight">
              {streak}{" "}
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                ngày
              </span>
            </p>
          </div>
        </div>

        {/* Card 3: Trang đọc tích lũy */}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-950/80 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
              Tổng trang đã đọc
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white leading-tight">
              {pagesReadTotal}{" "}
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                trang {pagesToday > 0 ? `(+${pagesToday} hôm nay)` : ""}
              </span>
            </p>
          </div>
        </div>

        {/* Card 4: Tổng phút tuần này */}
        <div
          onClick={onOpenChallenges}
          className={`p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 flex items-center gap-3 ${
            onOpenChallenges
              ? "cursor-pointer hover:border-emerald-500/40 transition-colors"
              : ""
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-400 flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
              Tích lũy trong tuần
            </p>
            <p className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white leading-tight">
              {minutesWeek}{" "}
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                phút
              </span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
