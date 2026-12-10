import React, { useState, useEffect, useRef, useMemo } from "react";
import { Book, JournalEntry, ReadingJournalDoc, ReadingJournalMood } from "../types";
import { DEFAULT_BOOKS } from "../data/defaultBooks";
import { getVietnamDateKey } from "../utils/readingAnalytics";
import {
  AfkPauseReason,
  activeSegmentMs,
  classifyAfkPauseReason,
  completedReadingMinutes,
  MAX_READING_SECONDS,
} from "../utils/activeReadingTime";
import {
  getAfkAlertCopy,
  notifyBrowserAfk,
  playGentleAfkChime,
} from "../utils/afkNotifier";
import { AfkReadingAlert } from "./AfkReadingAlert";
import { useGlobalAfkSettings } from "../utils/afkSettings";
import {
  acquireGlobalReadingTimerLock,
  releaseGlobalReadingTimerLock,
  isGlobalReadingTimerOwner,
} from "../utils/readingTimerStorage";
import {
  READING_JOURNAL_MOODS,
  getMoodConfig,
  subscribeToStudentReadingJournals,
  saveStudentReadingJournal,
  deleteStudentReadingJournal,
} from "../services/readingJournalService";
import { computeUnifiedJournalStats } from "../utils/journalSync";
import {
  Bookmark,
  Share2,
  Copy,
  Check,
  Quote,
  Trash2,
  Calendar,
  BookOpen,
  Clock,
  Play,
  Pause,
  Square,
  RotateCcw,
  FileText,
  Smartphone,
  BookMarked,
  ArrowRight,
  RefreshCw,
  Compass,
  CheckCircle2,
  Search,
  PenLine,
  X,
  Plus,
  Sparkles,
  Lightbulb,
  Camera,
  Download,
  Edit3,
  Eye,
  MessageSquare,
  Send,
} from "lucide-react";

interface JournalViewProps {
  entries: JournalEntry[];
  books?: Book[];
  onAddEntry: (entry: Omit<JournalEntry, "id" | "createdAt">) => void;
  onDeleteEntry: (id: string) => void;
  activeMode: "journal" | "share";
  onAddReadingMinutes?: (minutes: number) => void;
  onOpenPaperBookCamera?: () => void;
  userId?: string;
  userName?: string;
  userEmail?: string;
  userClass?: string;
  cccdNumber?: string;
}

interface ReadingCycle {
  resumeAt: number;
  pauseAt: number;
}

const formatTimerClock = (totalSec: number) => {
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
};

interface JournalStopwatchWidgetProps {
  readingMinutes: string;
  onChangeReadingMinutes: (minutes: string) => void;
  resetSignal: number;
  onOpenPaperBookCamera?: () => void;
}

/**
 * Tách riêng bộ đếm thời gian bằng React.memo để khi đồng hồ chạy từng giây
 * không làm render lại biểu mẫu 4 câu hỏi suy ngẫm hay bảng lịch sử nhật ký.
 */
const JournalStopwatchWidget: React.FC<JournalStopwatchWidgetProps> = React.memo(
  ({ readingMinutes, onChangeReadingMinutes, resetSignal, onOpenPaperBookCamera }) => {
    const [isReading, setIsReading] = useState<boolean>(false);
    const [isPaused, setIsPaused] = useState<boolean>(false);
    const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
    const [completedCycles, setCompletedCycles] = useState<ReadingCycle[]>([]);
    const currentResumeTimestampRef = useRef<number | null>(null);
    const lastTickAtRef = useRef<number | null>(null);
    const lastInteractionAtRef = useRef<number>(Date.now());
    const accumulatedMsRef = useRef<number>(0);
    const elapsedSecondsRef = useRef<number>(0);
    const isManuallyPausedRef = useRef<boolean>(false);
    const isAutoPausedByVisibilityRef = useRef<boolean>(false);
    const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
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
      notifyBrowserAfk(copy.title, copy.description);
    };

    const computeMinutesFromSeconds = (sec: number): number => {
      return completedReadingMinutes(sec);
    };

    const computeExactElapsedMs = (now: number = Date.now()): number => {
      const activeDelta =
        currentResumeTimestampRef.current !== null &&
        (!afkEnabledRef.current || typeof document === "undefined" || document.visibilityState === "visible")
          ? activeSegmentMs(
              currentResumeTimestampRef.current,
              now,
              lastTickAtRef.current,
              lastInteractionAtRef.current,
              false,
              afkEnabledRef.current
            )
          : 0;
      return Math.min(MAX_READING_SECONDS * 1000, Math.max(0, accumulatedMsRef.current + activeDelta));
    };

    useEffect(() => {
      const markInteraction = () => {
        lastInteractionAtRef.current = Date.now();
        updateAfkWarning(null);
      };
      const events = ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "wheel", "pointerdown"];
      events.forEach((ev) => window.addEventListener(ev, markInteraction, { passive: true }));
      return () => {
        events.forEach((ev) => window.removeEventListener(ev, markInteraction));
      };
    }, []);

    useEffect(() => {
      if (resetSignal > 0) {
        if (timerIntervalRef.current) {
          clearInterval(timerIntervalRef.current);
          timerIntervalRef.current = null;
        }
        releaseGlobalReadingTimerLock("journal-stopwatch");
        setCompletedCycles([]);
        currentResumeTimestampRef.current = null;
        lastTickAtRef.current = null;
        lastInteractionAtRef.current = Date.now();
        accumulatedMsRef.current = 0;
        elapsedSecondsRef.current = 0;
        isManuallyPausedRef.current = false;
        isAutoPausedByVisibilityRef.current = false;
        setElapsedSeconds(0);
        setIsReading(false);
        setIsPaused(false);
        setAfkAlert(null);
        updateAfkWarning(null);
        onChangeReadingMinutes("0");
      }
    }, [resetSignal, onChangeReadingMinutes]);

    // Tự động tạm dừng khi chuyển tab / thu nhỏ app (không tự chạy lại khi quay lại; học sinh bấm Tiếp tục)
    useEffect(() => {
      const handleVisibilityChange = () => {
        if (afkEnabledRef.current && document.visibilityState === "hidden") {
          if (currentResumeTimestampRef.current !== null) {
            const now = Date.now();
            const startAt = currentResumeTimestampRef.current;
            const gained = activeSegmentMs(
              startAt,
              now,
              lastTickAtRef.current,
              lastInteractionAtRef.current,
              false,
              afkEnabledRef.current
            );
            accumulatedMsRef.current = Math.min(
              MAX_READING_SECONDS * 1000,
              accumulatedMsRef.current + gained
            );
            currentResumeTimestampRef.current = null;
            lastTickAtRef.current = null;
            setCompletedCycles((prev) => [...prev, { resumeAt: startAt, pauseAt: now }]);
            const nextSec = Math.min(
              MAX_READING_SECONDS,
              Math.floor(accumulatedMsRef.current / 1000)
            );
            elapsedSecondsRef.current = nextSec;
            setElapsedSeconds(nextSec);
            if (!isManuallyPausedRef.current) {
              isAutoPausedByVisibilityRef.current = true;
            }
            setIsPaused(true);
            onChangeReadingMinutes(String(computeMinutesFromSeconds(nextSec)));
            if (!isManuallyPausedRef.current) {
              triggerAfkAlert("visibility", now);
            }
          }
        }
      };

      document.addEventListener("visibilitychange", handleVisibilityChange);
      return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
    }, [isReading, onChangeReadingMinutes]);

    useEffect(() => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }

      if (isReading && !isPaused) {
        const startNow = Date.now();
        if (currentResumeTimestampRef.current === null) {
          currentResumeTimestampRef.current = startNow;
        }
        lastTickAtRef.current = startNow;
        lastInteractionAtRef.current = startNow;
        acquireGlobalReadingTimerLock("journal-stopwatch");
        timerIntervalRef.current = setInterval(() => {
          if (!isGlobalReadingTimerOwner("journal-stopwatch")) return;
          const now = Date.now();

          if (afkEnabledRef.current && typeof document !== "undefined" && document.visibilityState !== "visible") {
            return;
          }

          // AFK không tương tác chỉ áp dụng cho sách online trên app, không áp dụng cho đồng hồ bấm giờ thủ công / sách giấy
          const isIdleAfk = false;
          const isSuspendedGap =
            afkEnabledRef.current && lastTickAtRef.current !== null && now - lastTickAtRef.current > 2000;
          if (isIdleAfk || isSuspendedGap) {
            if (currentResumeTimestampRef.current !== null) {
              const startAt = currentResumeTimestampRef.current;
              const gained = activeSegmentMs(
                startAt,
                now,
                lastTickAtRef.current,
                lastInteractionAtRef.current,
                false,
                afkEnabledRef.current
              );
              accumulatedMsRef.current = Math.min(
                MAX_READING_SECONDS * 1000,
                accumulatedMsRef.current + gained
              );
              setCompletedCycles((prev) => [...prev, { resumeAt: startAt, pauseAt: now }]);
              currentResumeTimestampRef.current = null;
            }
            lastTickAtRef.current = null;
            const pausedSec = Math.min(
              MAX_READING_SECONDS,
              Math.floor(accumulatedMsRef.current / 1000)
            );
            elapsedSecondsRef.current = pausedSec;
            setElapsedSeconds(pausedSec);
            onChangeReadingMinutes(String(computeMinutesFromSeconds(pausedSec)));
            isAutoPausedByVisibilityRef.current = true;
            setIsPaused(true);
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

          updateAfkWarning(null);

          const totalMs = computeExactElapsedMs(now);
          const nextSec = Math.min(MAX_READING_SECONDS, Math.floor(totalMs / 1000));
          lastTickAtRef.current = now;
          if (nextSec !== elapsedSecondsRef.current) {
            elapsedSecondsRef.current = nextSec;
            setElapsedSeconds(nextSec);
            const autoMins = computeMinutesFromSeconds(nextSec);
            onChangeReadingMinutes(String(autoMins));
          }

          if (nextSec >= MAX_READING_SECONDS) {
            accumulatedMsRef.current = MAX_READING_SECONDS * 1000;
            currentResumeTimestampRef.current = null;
            lastTickAtRef.current = null;
            isManuallyPausedRef.current = true;
            setIsPaused(true);
          }
        }, 250);
      }

      return () => {
        if (timerIntervalRef.current) {
          clearInterval(timerIntervalRef.current);
          timerIntervalRef.current = null;
        }
        releaseGlobalReadingTimerLock("journal-stopwatch");
      };
    }, [isReading, isPaused, onChangeReadingMinutes]);

    const handleStartTimer = () => {
      const now = Date.now();
      currentResumeTimestampRef.current = now;
      lastTickAtRef.current = now;
      lastInteractionAtRef.current = now;
      isManuallyPausedRef.current = false;
      isAutoPausedByVisibilityRef.current = false;
      setAfkAlert(null);
      updateAfkWarning(null);
      setIsReading(true);
      setIsPaused(false);
    };

    const handlePauseTimer = () => {
      if (isReading && !isPaused) {
        if (currentResumeTimestampRef.current !== null) {
          const now = Date.now();
          const startAt = currentResumeTimestampRef.current;
          const gained = activeSegmentMs(
            startAt,
            now,
            lastTickAtRef.current,
            lastInteractionAtRef.current,
            false,
            afkEnabledRef.current
          );
          accumulatedMsRef.current = Math.min(
            MAX_READING_SECONDS * 1000,
            accumulatedMsRef.current + gained
          );
          setCompletedCycles((prev) => [
            ...prev,
            { resumeAt: startAt, pauseAt: now },
          ]);
          currentResumeTimestampRef.current = null;
        }
        lastTickAtRef.current = null;
        const exactSec = Math.min(
          MAX_READING_SECONDS,
          Math.floor(accumulatedMsRef.current / 1000)
        );
        elapsedSecondsRef.current = exactSec;
        setElapsedSeconds(exactSec);
        isManuallyPausedRef.current = true;
        isAutoPausedByVisibilityRef.current = false;
        setAfkAlert(null);
        updateAfkWarning(null);
        setIsPaused(true);
        const autoMins = computeMinutesFromSeconds(exactSec);
        onChangeReadingMinutes(String(autoMins));
      }
    };

    const handleResumeTimer = () => {
      if (isReading && isPaused) {
        const now = Date.now();
        currentResumeTimestampRef.current = now;
        lastTickAtRef.current = now;
        lastInteractionAtRef.current = now;
        isManuallyPausedRef.current = false;
        isAutoPausedByVisibilityRef.current = false;
        setAfkAlert(null);
        updateAfkWarning(null);
        setIsPaused(false);
      }
    };

    const handleFinishTimer = () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      releaseGlobalReadingTimerLock("journal-stopwatch");
      if (isReading && !isPaused && currentResumeTimestampRef.current !== null) {
        const now = Date.now();
        const startAt = currentResumeTimestampRef.current;
        const gained = activeSegmentMs(
          startAt,
          now,
          lastTickAtRef.current,
          lastInteractionAtRef.current,
          false,
          afkEnabledRef.current
        );
        accumulatedMsRef.current = Math.min(
          MAX_READING_SECONDS * 1000,
          accumulatedMsRef.current + gained
        );
        setCompletedCycles((prev) => [
          ...prev,
          { resumeAt: startAt, pauseAt: now },
        ]);
      }
      currentResumeTimestampRef.current = null;
      lastTickAtRef.current = null;
      const finalSec = Math.min(
        MAX_READING_SECONDS,
        Math.floor(accumulatedMsRef.current / 1000)
      );
      elapsedSecondsRef.current = finalSec;
      setElapsedSeconds(finalSec);
      isManuallyPausedRef.current = false;
      isAutoPausedByVisibilityRef.current = false;
      setIsReading(false);
      setIsPaused(false);
      setAfkAlert(null);
      updateAfkWarning(null);

      const finalMinutes = computeMinutesFromSeconds(finalSec);
      onChangeReadingMinutes(String(finalMinutes));
    };

    const handleResetTimer = () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      releaseGlobalReadingTimerLock("journal-stopwatch");
      setCompletedCycles([]);
      currentResumeTimestampRef.current = null;
      lastTickAtRef.current = null;
      lastInteractionAtRef.current = Date.now();
      accumulatedMsRef.current = 0;
      elapsedSecondsRef.current = 0;
      isManuallyPausedRef.current = false;
      isAutoPausedByVisibilityRef.current = false;
      setAfkAlert(null);
      updateAfkWarning(null);
      setElapsedSeconds(0);
      setIsReading(false);
      setIsPaused(false);
      onChangeReadingMinutes("0");
    };

    const syncedMinutes = Number(readingMinutes) || computeMinutesFromSeconds(elapsedSeconds);

    return (
      <div className="p-4 rounded-2xl bg-[#F4F7F5] dark:bg-stone-800/60 border border-emerald-900/15 dark:border-stone-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                isReading && !isPaused
                  ? "bg-[#1B4332] text-white"
                  : "bg-white dark:bg-stone-900 text-[#1B4332] dark:text-emerald-400 border border-emerald-900/15 dark:border-stone-700"
              }`}
            >
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-stone-500 dark:text-stone-400">
                  Đồng hồ bấm giờ đọc sách
                </span>
                <span className="text-[11px] font-bold text-[#2D6A4F] dark:text-emerald-400">
                  ·{" "}
                  {!isReading && elapsedSeconds === 0
                    ? "Sẵn sàng"
                    : isReading && !isPaused
                    ? "Đang tính giờ thực tế"
                    : isReading && isPaused
                    ? "Đang tạm dừng"
                    : `Đã chốt phiên (${completedCycles.length || 1} chu kỳ)`}
                </span>
              </div>
              <div className="text-2xl sm:text-3xl font-mono font-bold tracking-tight text-stone-900 dark:text-stone-100 tabular-nums">
                {formatTimerClock(elapsedSeconds)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isReading ? (
              <button
                type="button"
                id="timer-start-btn"
                onClick={handleStartTimer}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl shadow-md bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold transition-all cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{elapsedSeconds > 0 ? "Đọc tiếp phiên này" : "Bắt đầu đọc"}</span>
              </button>
            ) : null}

            {isReading && !isPaused && (
              <button
                type="button"
                id="timer-pause-btn"
                onClick={handlePauseTimer}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-900 text-stone-800 dark:text-stone-200 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5 fill-current" />
                <span>Tạm dừng</span>
              </button>
            )}

            {isReading && isPaused && (
              <button
                type="button"
                id="timer-resume-btn"
                onClick={handleResumeTimer}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-[#2D6A4F] hover:bg-[#1B4332] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Tiếp tục</span>
              </button>
            )}

            {isReading && (
              <button
                type="button"
                id="timer-finish-btn"
                onClick={handleFinishTimer}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Kết thúc phiên</span>
              </button>
            )}

            {elapsedSeconds > 0 && (
              <button
                type="button"
                onClick={handleResetTimer}
                className="p-2 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors cursor-pointer"
                title="Đặt lại đồng hồ"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}

            {onOpenPaperBookCamera && (
              <button
                type="button"
                onClick={onOpenPaperBookCamera}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-xl bg-emerald-700 hover:bg-[#1B4332] text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>📷 Bật Camera Đọc Sách Giấy</span>
              </button>
            )}
          </div>
        </div>

        <AfkReadingAlert
          variant="banner"
          warningSeconds={afkWarningSeconds}
          pausedReason={afkAlert?.reason ?? null}
          pausedAtMs={afkAlert?.pausedAtMs ?? null}
          elapsedSeconds={elapsedSeconds}
          onConfirmActive={() => {
            lastInteractionAtRef.current = Date.now();
            updateAfkWarning(null);
          }}
          onResume={() => {
            handleResumeTimer();
          }}
          onDismiss={() => setAfkAlert(null)}
        />

        {/* Auto-Synced Real-Time Reading Minutes Row (Không cho phép nhập thủ công) */}
        <div className="pt-3 border-t border-emerald-900/10 dark:border-stone-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <span className="text-xs font-medium text-stone-600 dark:text-stone-300">
            Số phút đọc thực tế được ghi nhận tự động từ Bộ đếm thời gian (Không nhập thủ công):
          </span>
          <div className="flex items-center gap-2">
            <span
              id="journal-reading-minutes-display"
              className="px-3 py-1 rounded-xl bg-[#1B4332]/10 dark:bg-emerald-950/60 border border-[#1B4332]/25 dark:border-emerald-700 text-[#1B4332] dark:text-emerald-300 text-xs font-extrabold tabular-nums"
            >
              {syncedMinutes} phút thực tế ({formatTimerClock(elapsedSeconds)})
            </span>
          </div>
        </div>
      </div>
    );
  }
);

JournalStopwatchWidget.displayName = "JournalStopwatchWidget";

export const JournalView: React.FC<JournalViewProps> = React.memo(({
  entries,
  books = [],
  onAddEntry,
  onDeleteEntry,
  activeMode,
  onAddReadingMinutes,
  onOpenPaperBookCamera,
  userId,
  userName,
  userEmail,
  userClass,
  cccdNumber,
}) => {
  const availableBooks = useMemo(() => {
    const map = new Map<string, { id: string; title: string; author: string }>();
    DEFAULT_BOOKS.forEach((b) => {
      map.set(b.title.toLowerCase(), { id: b.id, title: b.title, author: b.author });
    });
    books.forEach((b) => {
      if (b.title) {
        map.set(b.title.toLowerCase(), {
          id: b.id,
          title: b.title,
          author: b.author || "Khuyết danh",
        });
      }
    });
    return Array.from(map.values());
  }, [books]);

  const getTodayIso = () => getVietnamDateKey();

  // --- STATE NHẬT KÝ ĐỌC SÁCH ĐỒNG BỘ CLOUD (HỌC SINH VIẾT - GIÁO VIÊN/ADMIN ĐỌC) ---
  const [cloudJournals, setCloudJournals] = useState<ReadingJournalDoc[]>([]);
  const [editingJournalId, setEditingJournalId] = useState<string | null>(null);
  const [rjDateKey, setRjDateKey] = useState<string>(() => getVietnamDateKey());
  const [rjBookMode, setRjBookMode] = useState<"catalog" | "manual">("catalog");
  const [rjBookTitle, setRjBookTitle] = useState<string>(
    availableBooks[0]?.title || ""
  );
  const [rjTitle, setRjTitle] = useState<string>("");
  const [rjContent, setRjContent] = useState<string>("");
  const [rjFavoriteQuote, setRjFavoriteQuote] = useState<string>("");
  const [rjMood, setRjMood] = useState<ReadingJournalMood>("inspired");
  const [isSavingRj, setIsSavingRj] = useState<boolean>(false);
  const [rjToast, setRjToast] = useState<string | null>(null);
  const [rjError, setRjError] = useState<string | null>(null);
  const [viewingCloudJournal, setViewingCloudJournal] =
    useState<ReadingJournalDoc | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeToStudentReadingJournals(
      {
        userId: userId || "",
        userEmail: userEmail || "",
        userName: userName || "",
        cccdNumber: cccdNumber || "",
      },
      (list) => {
        setCloudJournals(list);
      }
    );
    return () => unsub();
  }, [userId, userEmail, userName, cccdNumber]);

  const handleSaveCloudJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    setRjError(null);
    const cleanBook = rjBookTitle.trim();
    const cleanTitle = rjTitle.trim();
    const cleanContent = rjContent.trim();

    if (!cleanBook) {
      setRjError("Vui lòng chọn hoặc nhập tên sách bạn đang đọc.");
      return;
    }
    if (!cleanTitle) {
      setRjError("Vui lòng nhập tiêu đề ngắn cho bài nhật ký.");
      return;
    }
    if (!cleanContent) {
      setRjError("Vui lòng viết cảm nhận hoặc bài học rút ra từ cuốn sách.");
      return;
    }

    if (!rjDateKey) {
      setRjError("Vui lòng chọn ngày đọc trước khi lưu nhật ký.");
      return;
    }
    setIsSavingRj(true);
    try {
      const saved = await saveStudentReadingJournal({
        id: editingJournalId || undefined,
        userId: userId || "guest_reader",
        userName: userName || "Độc giả READ+",
        userEmail: userEmail || "",
        userClass: userClass || "",
        cccdNumber: cccdNumber || undefined,
        bookTitle: cleanBook,
        title: cleanTitle,
        content: cleanContent,
        favoriteQuote: rjFavoriteQuote.trim(),
        mood: rjMood,
        dateKey: rjDateKey,
      });

      setCloudJournals((prev) =>
        [saved, ...prev.filter((item) => item.id !== saved.id)].sort(
          (a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)
        )
      );

      if (saved.syncedToCloud) {
        setRjTitle("");
        setRjContent("");
        setRjFavoriteQuote("");
        setEditingJournalId(null);
        setRjToast(
          editingJournalId
            ? "Đã cập nhật bài nhật ký đọc sách lên Cloud thành công!"
            : "Đã lưu lên Cloud và gửi nhật ký đọc sách tới Giáo viên / Admin!"
        );
        setTimeout(() => setRjToast(null), 4500);
      } else {
        setRjError(
          `Đã lưu tạm vào hàng đợi trên thiết bị và sẽ tự gửi lại khi có mạng (${saved.cloudError || "lỗi kết nối"}). Bạn cũng có thể bấm lưu lại ngay nếu đã có kết nối ổn định.`
        );
      }
    } finally {
      setIsSavingRj(false);
    }
  };

  const handleStartEditCloudJournal = (docItem: ReadingJournalDoc) => {
    setEditingJournalId(docItem.id);
    setRjDateKey(docItem.dateKey || "");
    setRjBookTitle(docItem.bookTitle);
    const inCatalog = availableBooks.some(
      (b) => b.title.toLowerCase() === docItem.bookTitle.toLowerCase()
    );
    setRjBookMode(inCatalog ? "catalog" : "manual");
    setRjTitle(docItem.title);
    setRjContent(docItem.content);
    setRjFavoriteQuote(docItem.favoriteQuote || "");
    setRjMood(docItem.mood || "inspired");
    setRjError(null);
  };

  const handleCancelEditCloudJournal = () => {
    setEditingJournalId(null);
    setRjTitle("");
    setRjContent("");
    setRjFavoriteQuote("");
    setRjError(null);
  };

  const handleConfirmDeleteCloudJournal = async (journalId: string) => {
    await deleteStudentReadingJournal(journalId, userId);
    setCloudJournals((prev) => prev.filter((item) => item.id !== journalId));
    setConfirmDeleteId(null);
    if (viewingCloudJournal?.id === journalId) {
      setViewingCloudJournal(null);
    }
    setRjToast("Đã xóa bài nhật ký đọc sách.");
    setTimeout(() => setRjToast(null), 3000);
  };

  const formatDisplayDate = (isoOrDateStr?: string, fallback?: string) => {
    const raw = isoOrDateStr || fallback || "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      const [y, m, d] = raw.split("-");
      return `${d}/${m}/${y}`;
    }
    return raw || new Date().toLocaleDateString("vi-VN");
  };

  // --- STATE PHẦN A: FORM GHI NHẬT KÝ CẢM NHẬN (4 CÂU HỎI KHKT) ---
  const [bookSelectionMode, setBookSelectionMode] = useState<"catalog" | "manual">("catalog");
  const [selectedCatalogBookId, setSelectedCatalogBookId] = useState<string>(
    availableBooks[0]?.id || ""
  );
  const [bookTitle, setBookTitle] = useState<string>(availableBooks[0]?.title || "");
  const [author, setAuthor] = useState<string>(availableBooks[0]?.author || "");
  const [readingDate, setReadingDate] = useState<string>(getTodayIso());
  const [readingFormat, setReadingFormat] = useState<"Sách giấy" | "Sách điện tử">("Sách điện tử");
  const [readingMinutes, setReadingMinutes] = useState<string>("0");

  // 4 Câu hỏi suy ngẫm chuẩn thực nghiệm KHKT:
  // 1. Đọc phần nào?
  const [contentRead, setContentRead] = useState<string>("");
  // 2. Chi tiết ấn tượng?
  const [impressiveDetail, setImpressiveDetail] = useState<string>("");
  // 3. Học được gì?
  const [lessonLearned, setLessonLearned] = useState<string>("");
  // 4. Có muốn đọc tiếp không?
  const [nextPlan, setNextPlan] = useState<"Đọc tiếp" | "Tìm sách khác" | "Đọc lại">("Đọc tiếp");

  const [saveSuccessToast, setSaveSuccessToast] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Mobile Bottom Sheet Drawer state
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState<boolean>(false);
  const touchStartYRef = useRef<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState<number>(0);

  // Tín hiệu reset cho bộ đếm thời gian độc lập
  const [timerResetSignal, setTimerResetSignal] = useState<number>(0);

  const handleResetTimer = () => {
    setTimerResetSignal((prev) => prev + 1);
  };

  const handleSelectCatalogBook = (bookId: string) => {
    setSelectedCatalogBookId(bookId);
    const found = availableBooks.find((b) => b.id === bookId);
    if (found) {
      setBookTitle(found.title);
      setAuthor(found.author);
    }
  };

  // --- STATE PHẦN B: LỊCH SỬ & CHIA SẺ ---
  const [historySearch, setHistorySearch] = useState<string>("");
  const [selectedEntry, setSelectedEntry] = useState<JournalEntry | null>(entries[0] || null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [cardTheme, setCardTheme] = useState<"editorial" | "warm" | "dark" | "nordic">("editorial");

  const handleSaveJournal = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const finalTitle = bookTitle.trim();
    if (!finalTitle) {
      setFormError("Vui lòng chọn hoặc nhập tên tác phẩm đã đọc.");
      return;
    }

    if (!lessonLearned.trim() && !impressiveDetail.trim()) {
      setFormError("Vui lòng trả lời ít nhất chi tiết ấn tượng hoặc bài học rút ra sau khi đọc.");
      return;
    }

    const parsedMinutes = Math.max(0, parseInt(readingMinutes, 10) || 0);
    const matchedBook = availableBooks.find(
      (b) => b.title.toLowerCase() === finalTitle.toLowerCase()
    );

    const sectionVal = contentRead.trim() || "Chương 1 (Trang 1–15)";
    const detailVal = impressiveDetail.trim() || lessonLearned.trim();
    const lessonVal = lessonLearned.trim() || impressiveDetail.trim();
    const desireLabel: JournalEntry["continueDesire"] =
      nextPlan === "Đọc tiếp"
        ? "Có, rất muốn đọc tiếp"
        : nextPlan === "Đọc lại"
        ? "Muốn đọc lại sâu hơn"
        : "Đã hoàn thành, tìm sách mới";

    const newEntryData: Omit<JournalEntry, "id" | "createdAt"> = {
      bookId: matchedBook ? matchedBook.id : `custom-${Date.now()}`,
      bookTitle: finalTitle,
      author: author.trim() || "Khuyết danh",
      quote: detailVal,
      note: lessonVal,
      tag: readingFormat,
      readingDate: readingDate || getTodayIso(),
      readingFormat,
      readingMinutes: parsedMinutes,
      contentRead: sectionVal,
      nextPlan,
      sectionRead: sectionVal,
      impressiveDetail: detailVal,
      lessonLearned: lessonVal,
      continueDesire: desireLabel,
    };

    onAddEntry(newEntryData);

    setLessonLearned("");
    setImpressiveDetail("");
    setContentRead("");
    setReadingMinutes("0");
    handleResetTimer();
    setIsMobileDrawerOpen(false);
    setSaveSuccessToast(true);
    setTimeout(() => setSaveSuccessToast(false), 4000);
  };

  const handleCopyQuote = (entry: JournalEntry) => {
    const text = `Nhật ký đọc sách: ${entry.bookTitle} (${entry.author})\n- Phần đã đọc: ${
      entry.sectionRead || entry.contentRead || "Chương 1"
    }\n- Chi tiết ấn tượng: "${entry.impressiveDetail || entry.quote}"\n- Bài học rút ra: ${
      entry.lessonLearned || entry.note
    }\n- Dự định: ${entry.continueDesire || entry.nextPlan || "Đọc tiếp"}`;
    navigator.clipboard.writeText(text);
    setCopiedId(entry.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filteredEntries = useMemo(() => {
    if (!historySearch.trim()) return entries;
    const q = historySearch.toLowerCase();
    return entries.filter(
      (e) =>
        e.bookTitle.toLowerCase().includes(q) ||
        e.author.toLowerCase().includes(q) ||
        (e.note && e.note.toLowerCase().includes(q)) ||
        (e.quote && e.quote.toLowerCase().includes(q)) ||
        (e.contentRead && e.contentRead.toLowerCase().includes(q)) ||
        (e.impressiveDetail && e.impressiveDetail.toLowerCase().includes(q)) ||
        (e.lessonLearned && e.lessonLearned.toLowerCase().includes(q))
    );
  }, [entries, historySearch]);

  const { totalSessions, totalMinutesLogged, uniqueBooksCount } = useMemo(
    () => computeUnifiedJournalStats(cloudJournals, entries),
    [cloudJournals, entries]
  );

  // Touch handlers for Mobile Bottom Sheet Drawer
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0].clientY;
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null) return;
    const delta = e.touches[0].clientY - touchStartYRef.current;
    if (delta > 0) setDragOffsetY(Math.min(delta, 250));
  };
  const handleTouchEnd = () => {
    if (dragOffsetY > 90) {
      setIsMobileDrawerOpen(false);
    }
    setDragOffsetY(0);
    touchStartYRef.current = null;
  };

  // Render the Journal Form content (reused in Desktop Card and Mobile Bottom Sheet Drawer)
  const renderJournalFormFields = () => (
    <form onSubmit={handleSaveJournal} className="space-y-5">
      {formError && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
          {formError}
        </div>
      )}

      {/* 1. ACTIVE READING TIMER (ISOLATED WITH REACT.MEMO) */}
      <JournalStopwatchWidget
        readingMinutes={readingMinutes}
        onChangeReadingMinutes={setReadingMinutes}
        resetSignal={timerResetSignal}
        onOpenPaperBookCamera={onOpenPaperBookCamera}
      />

      {/* 2. BOOK TITLE, AUTHOR, DATE, FORMAT */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
        <div className="md:col-span-5 space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-stone-700 dark:text-stone-300">
              Tên tác phẩm <span className="text-rose-500">*</span>
            </label>
            <div className="inline-flex p-0.5 rounded-lg bg-stone-100 dark:bg-stone-800 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setBookSelectionMode("catalog");
                  if (availableBooks.length > 0) {
                    const current =
                      availableBooks.find((b) => b.id === selectedCatalogBookId) ||
                      availableBooks[0];
                    setSelectedCatalogBookId(current.id);
                    setBookTitle(current.title);
                    setAuthor(current.author);
                  }
                }}
                className={`px-2 py-0.5 rounded-md font-bold transition-colors cursor-pointer ${
                  bookSelectionMode === "catalog"
                    ? "bg-white dark:bg-stone-900 text-[#1B4332] dark:text-emerald-400 shadow-2xs"
                    : "text-stone-500"
                }`}
              >
                Chọn từ tủ sách
              </button>
              <button
                type="button"
                onClick={() => setBookSelectionMode("manual")}
                className={`px-2 py-0.5 rounded-md font-bold transition-colors cursor-pointer ${
                  bookSelectionMode === "manual"
                    ? "bg-white dark:bg-stone-900 text-[#1B4332] dark:text-emerald-400 shadow-2xs"
                    : "text-stone-500"
                }`}
              >
                Nhập tay
              </button>
            </div>
          </div>

          {bookSelectionMode === "catalog" ? (
            <select
              id="journal-book-select"
              value={selectedCatalogBookId}
              onChange={(e) => handleSelectCatalogBook(e.target.value)}
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-sm font-semibold focus:outline-none focus:border-[#1B4332] cursor-pointer"
            >
              {availableBooks.map((b, idx) => (
                <option key={`${b.id}-${idx}`} value={b.id}>
                  {b.title} — {b.author}
                </option>
              ))}
            </select>
          ) : (
            <input
              id="journal-book-manual-input"
              type="text"
              value={bookTitle}
              onChange={(e) => setBookTitle(e.target.value)}
              placeholder="Nhập tên tác phẩm đã đọc..."
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-sm font-semibold focus:outline-none focus:border-[#1B4332]"
            />
          )}
        </div>

        <div className="md:col-span-3 space-y-1.5">
          <label className="text-xs font-bold text-stone-700 dark:text-stone-300 block">
            Tác giả
          </label>
          <input
            id="journal-author-input"
            type="text"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            readOnly={bookSelectionMode === "catalog"}
            placeholder="Tên tác giả..."
            className={`w-full px-3.5 py-2.5 min-h-[42px] rounded-xl border text-sm transition-colors focus:outline-none ${
              bookSelectionMode === "catalog"
                ? "border-stone-200/70 dark:border-stone-800 bg-stone-50 dark:bg-stone-800/50 text-stone-500 dark:text-stone-400"
                : "border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:border-[#1B4332]"
            }`}
          />
        </div>

        <div className="md:col-span-2 space-y-1.5">
          <label
            htmlFor="journal-date-input"
            className="text-xs font-bold text-stone-700 dark:text-stone-300 flex items-center gap-1"
          >
            <Calendar className="w-3.5 h-3.5 text-[#1B4332]" />
            <span>Ngày đọc</span>
          </label>
          <input
            id="journal-date-input"
            type="date"
            value={readingDate}
            onChange={(e) => setReadingDate(e.target.value)}
            className="w-full px-2.5 py-2 min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-xs font-semibold focus:outline-none focus:border-[#1B4332] cursor-pointer"
          />
        </div>

        <div className="md:col-span-2 space-y-1.5">
          <label className="text-xs font-bold text-stone-700 dark:text-stone-300 block">
            Hình thức
          </label>
          <div className="grid grid-cols-2 gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-xl min-h-[42px]">
            {(["Sách giấy", "Sách điện tử"] as const).map((fmt) => {
              const isSelected = readingFormat === fmt;
              return (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setReadingFormat(fmt)}
                  className={`rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-[#1B4332] text-white shadow-2xs"
                      : "text-stone-500 dark:text-stone-400 hover:text-stone-800"
                  }`}
                >
                  {fmt === "Sách giấy" ? (
                    <BookMarked className="w-3 h-3" />
                  ) : (
                    <Smartphone className="w-3 h-3" />
                  )}
                  <span>{fmt === "Sách điện tử" ? "Sách điện tử" : "Sách giấy"}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. BỘ 4 CÂU HỎI CẢM NHẬN SAU KHI ĐỌC (CHUẨN THỰC NGHIỆM KHKT) */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[#FAFAFA] dark:bg-stone-800/40 border border-emerald-900/15 dark:border-stone-800 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#1B4332] text-white text-xs font-bold">
              4
            </span>
            <h3 className="text-xs sm:text-sm font-bold text-[#1B4332] dark:text-emerald-400">
              Phiếu Nhật Ký Cảm Nhận Sau Khi Đọc (Đánh giá chất lượng đọc hiểu)
            </h3>
          </div>
          <span className="text-[11px] font-medium text-stone-500 hidden sm:inline">
            Ghi nhanh 4 câu hỏi suy ngẫm
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Câu hỏi 1: Đọc phần nào? */}
          <div className="space-y-1.5">
            <label
              htmlFor="journal-content-read-input"
              className="text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5"
            >
              <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-[#1B4332] dark:text-emerald-300 text-[10px] font-bold">
                Câu 1
              </span>
              <span>Hôm nay em đã đọc phần nào? (Chương / Trang)</span>
            </label>
            <input
              id="journal-content-read-input"
              type="text"
              value={contentRead}
              onChange={(e) => setContentRead(e.target.value)}
              placeholder="VD: Chương 1 – Chương 3 (Trang 5 đến Trang 28)"
              className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-xs sm:text-sm focus:outline-none focus:border-[#1B4332]"
            />
          </div>

          {/* Câu hỏi 4: Có muốn đọc tiếp không? */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-[#1B4332] dark:text-emerald-300 text-[10px] font-bold">
                Câu 4
              </span>
              <span>Em có muốn đọc tiếp cuốn sách này không?</span>
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { value: "Đọc tiếp", label: "Có, đọc tiếp", icon: ArrowRight },
                  { value: "Đọc lại", label: "Muốn đọc lại", icon: RefreshCw },
                  { value: "Tìm sách khác", label: "Đổi sách mới", icon: Compass },
                ] as const
              ).map((plan) => {
                const Icon = plan.icon;
                const isSelected = nextPlan === plan.value;
                return (
                  <button
                    key={plan.value}
                    type="button"
                    onClick={() => setNextPlan(plan.value)}
                    className={`px-2.5 py-2 min-h-[42px] rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      isSelected
                        ? "border-[#1B4332] bg-[#1B4332] text-white shadow-xs"
                        : "border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 hover:bg-stone-50"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{plan.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Câu hỏi 2: Chi tiết ấn tượng? */}
          <div className="space-y-1.5">
            <label
              htmlFor="journal-quote-textarea"
              className="text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5"
            >
              <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-[#1B4332] dark:text-emerald-300 text-[10px] font-bold">
                Câu 2
              </span>
              <span>Chi tiết, nhân vật hoặc câu trích dẫn nào làm em ấn tượng nhất?</span>
            </label>
            <textarea
              id="journal-quote-textarea"
              rows={3}
              value={impressiveDetail}
              onChange={(e) => setImpressiveDetail(e.target.value)}
              placeholder="Ghi lại chi tiết đắt giá, hình ảnh nhân vật hoặc câu nói em tâm đắc nhất..."
              className="w-full p-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-sm font-serif italic focus:outline-none focus:border-[#1B4332] leading-relaxed"
            />
          </div>

          {/* Câu hỏi 3: Học được gì? */}
          <div className="space-y-1.5">
            <label
              htmlFor="journal-takeaway-textarea"
              className="text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5"
            >
              <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-[#1B4332] dark:text-emerald-300 text-[10px] font-bold">
                Câu 3
              </span>
              <span>
                Em học được bài học hay điều gì bổ ích qua phần vừa đọc?{" "}
                <span className="text-rose-500">*</span>
              </span>
            </label>
            <textarea
              id="journal-takeaway-textarea"
              rows={3}
              value={lessonLearned}
              onChange={(e) => setLessonLearned(e.target.value)}
              placeholder="Chia sẻ bài học cuộc sống, kiến thức mới hoặc thông điệp nhân văn em rút ra..."
              className="w-full p-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-sm font-serif focus:outline-none focus:border-[#1B4332] leading-relaxed"
            />
          </div>
        </div>
      </div>

      {/* 4. SUBMIT ROW */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
        <p className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#2D6A4F]" />
          <span>
            Mỗi phiếu nhật ký sẽ tự động cộng dồn số phút đọc vào{" "}
            <strong className="text-[#1B4332] dark:text-emerald-400">Hành trình đọc & Lịch đọc theo ngày</strong>.
          </span>
        </p>

        <button
          type="submit"
          id="submit-save-journal-btn"
          className="px-6 py-2.5 min-h-[44px] rounded-xl shadow-md bg-[#1B4332] hover:bg-[#2D6A4F] text-white font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer shrink-0"
        >
          <Bookmark className="w-4 h-4" />
          <span>LƯU NHẬT KÝ CẢM NHẬN</span>
        </button>
      </div>
    </form>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 md:pb-12 space-y-6 sm:space-y-8 overflow-x-hidden">
      {/* Header & Summary Bento Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-2xl bg-gradient-to-br from-[#1B4332] via-[#23533D] to-[#2D6A4F] text-white p-6 flex flex-col justify-between shadow-lg">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-emerald-100 text-[11px] font-bold tracking-wide">
              <PenLine className="w-3.5 h-3.5" />
              <span>NHẬT KÝ CẢM NHẬN SAU KHI ĐỌC · MÔ HÌNH KHKT</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-serif font-bold text-white leading-snug">
              Suy ngẫm 4 câu hỏi & Đánh giá chất lượng đọc sách
            </h1>
            <p className="text-xs sm:text-sm text-emerald-50/90 leading-relaxed">
              Không chỉ ghi nhận số phút đọc tự động, phiếu nhật ký cảm nhận giúp học sinh rèn luyện tư duy phân tích qua 4 câu hỏi cốt lõi: Đọc phần nào? Chi tiết ấn tượng? Học được gì? Có muốn đọc tiếp không?
            </p>
          </div>

          <div className="pt-4 flex flex-wrap items-center gap-2.5">
            {onOpenPaperBookCamera && (
              <button
                type="button"
                onClick={onOpenPaperBookCamera}
                className="py-2.5 px-4 rounded-xl bg-white text-[#1B4332] hover:bg-emerald-50 text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer shadow-sm transition-all"
              >
                <Camera className="w-4 h-4 text-[#1B4332]" />
                <span>📷 Bật Camera Đọc Sách Giấy</span>
              </button>
            )}

            <button
              type="button"
              id="open-mobile-journal-drawer-btn"
              onClick={() => setIsMobileDrawerOpen(true)}
              className="md:hidden py-2.5 px-4 rounded-xl bg-emerald-800/80 border border-white/25 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Ghi nhật ký cảm nhận mới</span>
            </button>
          </div>
        </div>

        {/* 3 Academic Metric Cards */}
        <div className="lg:col-span-5 grid grid-cols-3 gap-3 sm:gap-4 font-sans">
          <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs p-4 flex flex-col justify-between">
            <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">
              Phiếu nhật ký
            </span>
            <div className="pt-2">
              <strong className="text-2xl font-bold text-[#1B4332] dark:text-emerald-400 tabular-nums">
                {totalSessions}
              </strong>
              <span className="text-xs text-stone-500 block">lần suy ngẫm</span>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs p-4 flex flex-col justify-between">
            <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">
              Thời lượng
            </span>
            <div className="pt-2">
              <strong className="text-2xl font-bold text-[#2D6A4F] dark:text-emerald-400 tabular-nums">
                {totalMinutesLogged}
              </strong>
              <span className="text-xs text-stone-500 block">phút tích lũy</span>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-xs p-4 flex flex-col justify-between">
            <span className="text-xs font-semibold text-stone-500 dark:text-stone-400">
              Đầu sách
            </span>
            <div className="pt-2">
              <strong className="text-2xl font-bold text-stone-900 dark:text-stone-100 tabular-nums">
                {uniqueBooksCount}
              </strong>
              <span className="text-xs text-stone-500 block">tác phẩm</span>
            </div>
          </div>
        </div>
      </div>

      {/* Save Success Notification */}
      {saveSuccessToast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[#1B4332] dark:text-emerald-200 text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-sm">
          <CheckCircle2 className="w-4 h-4 text-[#1B4332] dark:text-emerald-400 shrink-0" />
          <span>Đã lưu phiếu nhật ký cảm nhận vào hồ sơ đọc sách thành công!</span>
        </div>
      )}

      {/* =====================================================================
          NHẬT KÝ ĐỌC SÁCH ĐỒNG BỘ CLOUD (HỌC SINH VIẾT – GIÁO VIÊN / ADMIN ĐỌC)
         ===================================================================== */}
      <section
        aria-labelledby="cloud-reading-journal-heading"
        className="rounded-2xl bg-white dark:bg-stone-900 border-2 border-emerald-600/25 dark:border-emerald-800/60 shadow-sm p-5 sm:p-7 space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/80 dark:border-stone-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0 shadow-xs">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="cloud-reading-journal-heading"
                  className="text-base sm:text-lg font-bold text-stone-900 dark:text-stone-100"
                >
                  {editingJournalId
                    ? "Chỉnh sửa Nhật ký Đọc sách"
                    : "Viết Nhật ký Đọc sách (Gửi Giáo viên / Admin)"}
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold">
                  Đồng bộ Thời gian thực
                </span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                Ghi lại suy nghĩ, cảm nhận và câu trích dẫn yêu thích. Giáo viên / Admin sẽ đọc và gửi phản hồi trực tiếp tại đây.
              </p>
            </div>
          </div>

          <div className="text-xs font-semibold text-stone-500 dark:text-stone-400">
            Đã viết:{" "}
            <strong className="text-emerald-700 dark:text-emerald-400">
              {cloudJournals.length} bài nhật ký
            </strong>
          </div>
        </div>

        {rjToast && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs sm:text-sm font-semibold flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{rjToast}</span>
            </div>
            <button
              type="button"
              onClick={() => setRjToast(null)}
              className="text-emerald-700 hover:text-emerald-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {rjError && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
            {rjError}
          </div>
        )}

        <form onSubmit={handleSaveCloudJournal} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            {/* Ngày viết */}
            <div className="md:col-span-3 space-y-1.5">
              <label className="text-xs font-bold text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-700" />
                <span>Ngày viết nhật ký</span>
              </label>
              <input
                type="date"
                value={rjDateKey}
                onChange={(e) => setRjDateKey(e.target.value)}
                className="w-full px-3 py-2.5 min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-xs sm:text-sm font-semibold focus:outline-none focus:border-emerald-700"
              />
            </div>

            {/* Tên sách đang đọc */}
            <div className="md:col-span-5 space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-stone-700 dark:text-stone-300">
                  Tên sách đang đọc <span className="text-rose-500">*</span>
                </label>
                <div className="inline-flex p-0.5 rounded-lg bg-stone-100 dark:bg-stone-800 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      setRjBookMode("catalog");
                      if (availableBooks.length > 0 && !rjBookTitle) {
                        setRjBookTitle(availableBooks[0].title);
                      }
                    }}
                    className={`px-2 py-0.5 rounded-md font-bold transition-colors ${
                      rjBookMode === "catalog"
                        ? "bg-white dark:bg-stone-900 text-emerald-700 shadow-2xs"
                        : "text-stone-500"
                    }`}
                  >
                    Tủ sách
                  </button>
                  <button
                    type="button"
                    onClick={() => setRjBookMode("manual")}
                    className={`px-2 py-0.5 rounded-md font-bold transition-colors ${
                      rjBookMode === "manual"
                        ? "bg-white dark:bg-stone-900 text-emerald-700 shadow-2xs"
                        : "text-stone-500"
                    }`}
                  >
                    Tự nhập
                  </button>
                </div>
              </div>

              {rjBookMode === "catalog" ? (
                <select
                  value={rjBookTitle}
                  onChange={(e) => setRjBookTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-sm font-semibold focus:outline-none focus:border-emerald-700"
                >
                  {availableBooks.map((b, i) => (
                    <option key={`${b.id}-${i}`} value={b.title}>
                      {b.title} — {b.author}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={rjBookTitle}
                  onChange={(e) => setRjBookTitle(e.target.value)}
                  placeholder="Nhập tên cuốn sách bạn đang đọc..."
                  className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-sm font-semibold focus:outline-none focus:border-emerald-700"
                />
              )}
            </div>

            {/* Cảm xúc khi đọc */}
            <div className="md:col-span-4 space-y-1.5">
              <label className="text-xs font-bold text-stone-700 dark:text-stone-300 block">
                Cảm xúc sau khi đọc
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {READING_JOURNAL_MOODS.map((m) => {
                  const active = rjMood === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setRjMood(m.id)}
                      className={`px-2.5 py-2 rounded-xl border text-xs font-bold transition-all truncate ${
                        active
                          ? m.activeBtnClass
                          : "border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/70 text-stone-600 dark:text-stone-300 hover:bg-stone-100"
                      }`}
                    >
                      {m.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            {/* Tiêu đề nhật ký */}
            <div className="md:col-span-6 space-y-1.5">
              <label className="text-xs font-bold text-stone-700 dark:text-stone-300 block">
                Tiêu đề bài nhật ký <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={rjTitle}
                onChange={(e) => setRjTitle(e.target.value)}
                placeholder="VD: Bài học về lòng kiên trì từ chương 3..."
                className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-sm focus:outline-none focus:border-emerald-700"
              />
            </div>

            {/* Câu trích dẫn yêu thích */}
            <div className="md:col-span-6 space-y-1.5">
              <label className="text-xs font-bold text-stone-700 dark:text-stone-300 block">
                Câu trích dẫn yêu thích (Tùy chọn)
              </label>
              <input
                type="text"
                value={rjFavoriteQuote}
                onChange={(e) => setRjFavoriteQuote(e.target.value)}
                placeholder="Ghi lại một câu nói hay trong sách..."
                className="w-full px-3.5 py-2.5 min-h-[42px] rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-sm italic focus:outline-none focus:border-emerald-700"
              />
            </div>
          </div>

          {/* Nội dung cảm nhận */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-stone-700 dark:text-stone-300 block">
              Nội dung nhật ký / Cảm nhận / Bài học rút ra{" "}
              <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={4}
              value={rjContent}
              onChange={(e) => setRjContent(e.target.value)}
              placeholder="Chia sẻ suy nghĩ, cảm nhận của em về nội dung vừa đọc, nhân vật yêu thích hoặc điều em muốn áp dụng vào cuộc sống..."
              className="w-full p-3.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-sm leading-relaxed focus:outline-none focus:border-emerald-700"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            {editingJournalId && (
              <button
                type="button"
                onClick={handleCancelEditCloudJournal}
                className="px-4 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 text-xs font-bold hover:bg-stone-100"
              >
                Hủy chỉnh sửa
              </button>
            )}
            <button
              type="submit"
              disabled={isSavingRj}
              className="px-6 py-2.5 min-h-[44px] rounded-xl bg-emerald-700 hover:bg-[#1B4332] text-white font-bold text-xs sm:text-sm shadow-sm transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span>
                {isSavingRj
                  ? "Đang lưu..."
                  : editingJournalId
                  ? "Cập nhật Nhật ký"
                  : "Lưu nhật ký"}
              </span>
            </button>
          </div>
        </form>

        {/* Danh sách các bài Nhật ký cá nhân đã viết */}
        <div className="pt-5 border-t border-stone-200/80 dark:border-stone-800 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-700" />
              <span>Danh sách Nhật ký Đọc sách của tôi ({cloudJournals.length})</span>
            </h3>
            <span className="text-[11px] text-stone-500">
              Sắp xếp từ mới nhất
            </span>
          </div>

          {cloudJournals.length === 0 ? (
            <div className="p-6 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-dashed border-stone-200 dark:border-stone-700 text-center">
              <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400">
                Bạn chưa có bài nhật ký đọc sách nào. Hãy viết bài nhật ký đầu tiên ở khung phía trên nhé!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {cloudJournals.map((item) => {
                const moodCfg = getMoodConfig(item.mood);
                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl bg-stone-50/70 dark:bg-stone-800/50 border border-stone-200/90 dark:border-stone-700 flex flex-col justify-between gap-3 hover:border-emerald-500/50 transition-all"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-stone-600 dark:text-stone-300 bg-white dark:bg-stone-900 px-2.5 py-1 rounded-md border border-stone-200 dark:border-stone-700">
                          <Calendar className="w-3.5 h-3.5 text-emerald-700" />
                          {formatDisplayDate(item.dateKey)}
                        </span>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded border text-[11px] font-bold ${moodCfg.badgeClass}`}
                          >
                            {moodCfg.shortLabel}
                          </span>
                          {item.adminRead ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              Giáo viên/Admin đã đọc
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-200/70 text-stone-600 text-[11px] font-semibold">
                              Đang chờ duyệt
                            </span>
                          )}
                        </div>
                      </div>

                      <div>
                        <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                          Sách: {item.bookTitle}
                        </p>
                        <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100 mt-0.5">
                          {item.title}
                        </h4>
                        <p className="text-xs text-stone-600 dark:text-stone-300 line-clamp-3 mt-1 leading-relaxed whitespace-pre-wrap">
                          {item.content}
                        </p>
                      </div>

                      {item.favoriteQuote && (
                        <div className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border-l-2 border-amber-500 text-xs italic text-stone-700 dark:text-stone-300">
                          &ldquo;{item.favoriteQuote}&rdquo;
                        </div>
                      )}

                      {item.adminNote && (
                        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs space-y-1">
                          <p className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                            <MessageSquare className="w-3.5 h-3.5" />
                            Nhận xét của Giáo viên / Admin:
                          </p>
                          <p className="text-emerald-900 dark:text-emerald-100">
                            {item.adminNote}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-stone-200/70 dark:border-stone-700 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setViewingCloudJournal(item)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Xem chi tiết
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleStartEditCloudJournal(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:bg-stone-100 text-xs font-semibold"
                        >
                          <Edit3 className="w-3 h-3" />
                          Sửa
                        </button>

                        {confirmDeleteId === item.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                handleConfirmDeleteCloudJournal(item.id)
                              }
                              className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold"
                            >
                              Xác nhận xóa
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded-lg bg-stone-200 text-stone-700 text-[11px] font-bold"
                            >
                              Hủy
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold"
                          >
                            <Trash2 className="w-3 h-3" />
                            Xóa
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Modal Xem chi tiết Nhật ký của Học sinh */}
      {viewingCloudJournal && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setViewingCloudJournal(null)}
        >
          <div
            className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 max-w-xl w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-stone-200 dark:border-stone-800 pb-3">
              <div>
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  {viewingCloudJournal.bookTitle} •{" "}
                  {formatDisplayDate(viewingCloudJournal.dateKey)}
                </span>
                <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 mt-0.5">
                  {viewingCloudJournal.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setViewingCloudJournal(null)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/60 text-sm text-stone-800 dark:text-stone-200 whitespace-pre-wrap leading-relaxed max-h-[50vh] overflow-y-auto">
              {viewingCloudJournal.content}
            </div>

            {viewingCloudJournal.favoriteQuote && (
              <blockquote className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border-l-4 border-amber-500 text-xs sm:text-sm italic text-stone-700 dark:text-stone-300">
                &ldquo;{viewingCloudJournal.favoriteQuote}&rdquo;
              </blockquote>
            )}

            {viewingCloudJournal.adminNote && (
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs sm:text-sm space-y-1">
                <p className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                  <MessageSquare className="w-4 h-4" />
                  Nhận xét từ Giáo viên / Admin:
                </p>
                <p className="text-emerald-900 dark:text-emerald-100">
                  {viewingCloudJournal.adminNote}
                </p>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setViewingCloudJournal(null)}
                className="px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-bold"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          PHẦN A: BIỂU MẪU GHI NHẬT KÝ CẢM NHẬN MỚI
         ===================================================================== */}
      <section
        aria-labelledby="new-journal-heading"
        className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-sm p-5 sm:p-7"
      >
        <div className="flex items-center justify-between pb-4 mb-5 border-b border-stone-200/80 dark:border-stone-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#1B4332] text-white flex items-center justify-center shrink-0">
              <PenLine className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="new-journal-heading"
                className="text-base sm:text-lg font-bold text-stone-900 dark:text-stone-100"
              >
                Phần A · Ghi nhật ký cảm nhận sau khi đọc
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Bấm giờ đọc sách và hoàn thành 4 câu hỏi suy ngẫm ngắn gọn
              </p>
            </div>
          </div>
        </div>

        {renderJournalFormFields()}
      </section>

      {/* =====================================================================
          MOBILE BOTTOM SHEET DRAWER FOR "GHI NHẬT KÝ MỚI" (<768px)
         ===================================================================== */}
      {isMobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-stone-950/45 backdrop-blur-xs flex items-end animate-in fade-in duration-150"
          onClick={() => setIsMobileDrawerOpen(false)}
        >
          <div
            className="w-full h-[85vh] bg-white dark:bg-stone-900 rounded-t-3xl border-t border-stone-200 dark:border-stone-800 p-5 pb-8 flex flex-col overflow-hidden transition-transform duration-150"
            style={{
              transform: dragOffsetY > 0 ? `translateY(${dragOffsetY}px)` : undefined,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drag Handle */}
            <div
              className="pb-3 pt-1 cursor-grab active:cursor-grabbing shrink-0"
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
            >
              <div className="w-12 h-1.5 rounded-full bg-stone-300 dark:bg-stone-700 mx-auto" />
            </div>

            <div className="flex items-center justify-between pb-3 mb-3 border-b border-stone-200/80 dark:border-stone-800 shrink-0">
              <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                Ghi nhật ký cảm nhận mới
              </h3>
              <button
                type="button"
                onClick={() => setIsMobileDrawerOpen(false)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 pr-1">{renderJournalFormFields()}</div>
          </div>
        </div>
      )}

      {/* =====================================================================
          PHẦN B: BẢNG LỊCH SỬ NHẬT KÝ CẢM NHẬN
         ===================================================================== */}
      <section
        aria-labelledby="history-table-heading"
        className="rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-800 shadow-sm overflow-hidden"
      >
        <div className="p-5 sm:p-6 border-b border-stone-200/80 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2
              id="history-table-heading"
              className="text-base sm:text-lg font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2"
            >
              <span>Phần B · Hồ sơ nhật ký cảm nhận đã lưu</span>
              <span className="text-xs font-normal text-stone-500 tabular-nums">
                ({filteredEntries.length} bản ghi)
              </span>
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              Lưu trữ toàn bộ tiến trình đọc, chi tiết ấn tượng và bài học rút ra của học sinh
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Lọc theo tên sách, bài học..."
              className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B4332]"
            />
          </div>
        </div>

        {filteredEntries.length > 0 ? (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-200/80 dark:border-stone-800 bg-[#F4F7F5] dark:bg-stone-800/40 text-[11px] font-bold text-[#1B4332] dark:text-emerald-400">
                    <th className="py-3.5 px-6 w-28">Ngày đọc</th>
                    <th className="py-3.5 px-6 w-64">Tác phẩm & Phần đã đọc (Câu 1)</th>
                    <th className="py-3.5 px-6 w-28">Thời lượng</th>
                    <th className="py-3.5 px-6">Chi tiết ấn tượng (Câu 2) & Bài học rút ra (Câu 3, 4)</th>
                    <th className="py-3.5 px-6 w-24 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200/60 dark:divide-stone-800 text-sm">
                  {filteredEntries.map((entry) => (
                    <tr
                      key={entry.id}
                      onClick={() => setSelectedEntry(entry)}
                      className={`transition-colors cursor-pointer ${
                        selectedEntry?.id === entry.id
                          ? "bg-emerald-50/40 dark:bg-emerald-950/20"
                          : "hover:bg-stone-50/70 dark:hover:bg-stone-800/40"
                      }`}
                    >
                      {/* Ngày đọc */}
                      <td className="py-4 px-6 align-top whitespace-nowrap">
                        <span className="text-xs font-semibold text-stone-700 dark:text-stone-300 tabular-nums">
                          {formatDisplayDate(entry.readingDate, entry.createdAt)}
                        </span>
                      </td>

                      {/* Tên tác phẩm & Câu 1: Đọc phần nào */}
                      <td className="py-4 px-6 align-top">
                        <div className="space-y-1">
                          <div className="font-sans font-bold text-[14px] text-stone-900 dark:text-stone-100 leading-snug">
                            {entry.bookTitle}
                          </div>
                          <div className="font-sans font-normal text-xs text-stone-500 dark:text-stone-400">
                            {entry.author}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 border border-stone-200/70 dark:border-stone-700 text-stone-600 dark:text-stone-300 text-[11px] font-medium">
                              {entry.readingFormat || "Sách điện tử"}
                            </span>
                            {typeof entry.verificationScore === "number" && (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-[#1B4332] text-[11px] font-extrabold">
                                Xác minh AI: {entry.verificationScore}%
                              </span>
                            )}
                            {(entry.sectionRead || entry.contentRead) && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B4332] dark:text-emerald-400">
                                <FileText className="w-3 h-3" />
                                <span>{entry.sectionRead || entry.contentRead}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Thời gian đọc */}
                      <td className="py-4 px-6 align-top whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-[#1B4332] dark:text-emerald-300 text-xs font-bold tabular-nums">
                          <Clock className="w-3 h-3" />
                          <span>{entry.readingMinutes || 20} phút</span>
                        </span>
                      </td>

                      {/* Chi tiết ấn tượng & Bài học */}
                      <td className="py-4 px-6 align-top">
                        <div className="space-y-1.5">
                          {entry.q1Summary && (
                            <p className="text-stone-800 dark:text-stone-200 text-xs leading-relaxed">
                              <strong className="font-sans text-[11px] text-[#1B4332] dark:text-emerald-400 mr-1">
                                [Câu 1 - Tóm tắt trang {entry.fromPage || 1}–{entry.toPage || 1}]:
                              </strong>
                              {entry.q1Summary}
                            </p>
                          )}
                          {(entry.impressiveDetail || entry.quote) && (
                            <p className="font-serif italic text-stone-700 dark:text-stone-300 text-xs sm:text-sm leading-relaxed">
                              <strong className="not-italic font-sans text-[11px] text-[#1B4332] dark:text-emerald-400 mr-1">
                                {entry.q2Detail
                                  ? `[Câu 2 - Chi tiết trang ${entry.toPage || "cuối"}]:`
                                  : "[Ấn tượng]:"}
                              </strong>
                              "{entry.q2Detail || entry.impressiveDetail || entry.quote}"
                            </p>
                          )}
                          {(entry.lessonLearned || entry.note) && (
                            <p className="text-stone-800 dark:text-stone-200 text-xs sm:text-sm leading-relaxed flex items-start gap-1.5">
                              <Lightbulb className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                              <span>
                                <strong className="text-[11px] text-stone-600 dark:text-stone-400 mr-1">
                                  {entry.q3Reflection ? "[Câu 3 - Bài học]:" : "Bài học:"}
                                </strong>
                                {entry.q3Reflection || entry.lessonLearned || entry.note}
                              </span>
                            </p>
                          )}
                          {entry.verificationFeedback && (
                            <div className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/40 px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800">
                              <strong>Nhận xét AI:</strong> {entry.verificationFeedback}
                            </div>
                          )}
                          {(entry.continueDesire || entry.nextPlan) && (
                            <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                              Mong muốn đọc tiếp:{" "}
                              <strong className="text-[#1B4332] dark:text-emerald-400">
                                {entry.continueDesire || entry.nextPlan}
                              </strong>
                            </div>
                          )}
                          {entry.evidenceImageUrl && (
                            <div className="pt-2 flex items-center gap-3">
                              <img
                                src={entry.evidenceImageUrl}
                                alt={`Minh chứng đọc sách ${entry.bookTitle}`}
                                className="w-20 h-14 object-cover rounded-lg border border-stone-200 dark:border-stone-700 shrink-0"
                              />
                              <a
                                href={entry.evidenceImageUrl}
                                download={`minh-chung-${entry.id}.jpg`}
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-[#1B4332] dark:text-emerald-300 text-xs font-bold hover:underline"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Tải ảnh trang sách minh chứng</span>
                              </a>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Thao tác */}
                      <td className="py-4 px-6 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopyQuote(entry);
                            }}
                            className="p-1.5 rounded-lg text-stone-400 hover:text-[#1B4332] hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                            title="Sao chép nhật ký"
                          >
                            {copiedId === entry.id ? (
                              <Check className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <Copy className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteEntry(entry.id);
                              if (selectedEntry?.id === entry.id) {
                                setSelectedEntry(null);
                              }
                            }}
                            className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                            title="Xóa dòng nhật ký"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Vertical Card List (<768px) */}
            <div className="md:hidden divide-y divide-stone-200/70 dark:divide-stone-800">
              {filteredEntries.map((entry) => (
                <div
                  key={entry.id}
                  onClick={() => setSelectedEntry(entry)}
                  className="p-4 space-y-2.5 hover:bg-stone-50/60 dark:hover:bg-stone-800/30 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-500 tabular-nums">
                      {formatDisplayDate(entry.readingDate, entry.createdAt)}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-[#1B4332] dark:text-emerald-300 text-xs font-bold tabular-nums">
                      <Clock className="w-3 h-3" />
                      <span>{entry.readingMinutes || 20} phút</span>
                    </span>
                  </div>

                  <div>
                    <h4 className="font-sans font-bold text-[14px] text-stone-900 dark:text-stone-100">
                      {entry.bookTitle}
                    </h4>
                    <p className="text-xs text-stone-500 dark:text-stone-400">{entry.author}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 border border-stone-200/70 dark:border-stone-700 text-stone-600 dark:text-stone-300 font-medium">
                      {entry.readingFormat || "Sách điện tử"}
                    </span>
                    {(entry.sectionRead || entry.contentRead) && (
                      <span className="text-[#1B4332] dark:text-emerald-400 font-semibold">
                        · {entry.sectionRead || entry.contentRead}
                      </span>
                    )}
                  </div>

                  <p className="font-serif italic text-sm text-stone-800 dark:text-stone-200 leading-relaxed">
                    "{entry.lessonLearned || entry.note || entry.quote}"
                  </p>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-stone-600 dark:text-stone-400">
                      Dự định: <strong>{entry.nextPlan || "Đọc tiếp"}</strong>
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopyQuote(entry);
                        }}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-[#1B4332]"
                      >
                        {copiedId === entry.id ? (
                          <Check className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteEntry(entry.id);
                        }}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="p-12 text-center space-y-2">
            <BookOpen className="w-7 h-7 text-stone-400 mx-auto" />
            <p className="text-sm font-bold text-stone-800 dark:text-stone-200">
              Chưa có bản ghi nhật ký phù hợp
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Hãy điền biểu mẫu 4 câu hỏi ở Phần A để lưu phiên đọc đầu tiên của bạn.
            </p>
          </div>
        )}
      </section>

      {/* Quote Card Preview */}
      {(activeMode === "share" || selectedEntry) && selectedEntry && (
        <section className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/80 dark:border-stone-800 p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <Share2 className="w-4 h-4 text-[#1B4332]" />
              <span>Thẻ trích dẫn & Cảm nhận đọc sách</span>
            </h3>
            <div className="flex items-center gap-1.5">
              {(["editorial", "warm", "dark", "nordic"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setCardTheme(t)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    cardTheme === t
                      ? "bg-[#1B4332] text-white"
                      : "bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400"
                  }`}
                >
                  {t === "editorial"
                    ? "Forest Green"
                    : t === "warm"
                    ? "Giấy kem"
                    : t === "dark"
                    ? "Slate tối"
                    : "Nordic"}
                </button>
              ))}
            </div>
          </div>

          <div
            className={`p-6 sm:p-8 rounded-2xl border transition-all ${
              cardTheme === "editorial"
                ? "bg-[#F4F7F5] text-[#1B4332] border-emerald-900/15"
                : cardTheme === "warm"
                ? "bg-[#FAF7F2] text-[#2C2A29] border-stone-200"
                : cardTheme === "dark"
                ? "bg-[#0F172A] text-stone-100 border-stone-800"
                : "bg-[#0E1420] text-[#DCE4EE] border-sky-950"
            }`}
          >
            <Quote className="w-6 h-6 text-[#2D6A4F] mb-3 opacity-70" />
            <blockquote className="font-serif text-base sm:text-lg italic leading-relaxed mb-4">
              "{selectedEntry.lessonLearned || selectedEntry.note || selectedEntry.quote}"
            </blockquote>
            <div className="flex items-center justify-between pt-4 border-t border-current/10 text-xs">
              <div>
                <div className="font-bold">{selectedEntry.bookTitle}</div>
                <div className="opacity-70">{selectedEntry.author}</div>
              </div>
              <div className="text-right opacity-75 tabular-nums">
                <div>{formatDisplayDate(selectedEntry.readingDate, selectedEntry.createdAt)}</div>
                <div>{selectedEntry.readingMinutes || 20} phút đọc</div>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
});

JournalView.displayName = "JournalView";

export default JournalView;

