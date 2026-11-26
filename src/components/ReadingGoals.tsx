import React, { useState, useEffect, useRef } from "react";
import {
  Target,
  Clock,
  Sparkles,
  CheckCircle2,
  Flame,
  Plus,
  Minus,
  RotateCcw,
  Sliders,
  Award,
  ArrowUpRight,
} from "lucide-react";
import confetti from "canvas-confetti";

interface ReadingGoalsProps {
  readingStreak?: number;
  initialMinutesToday?: number;
  onReadingTimeChange?: (minutesToday: number) => void;
  className?: string;
  onOpenStudentMode?: () => void;
}

const STORAGE_KEY_DAILY_TARGET = "readplus_reading_goal_daily_target_v1";
const STORAGE_KEY_TIME = "readplus_reading_time_v1";

import { useAuth } from "../contexts/AuthContext";
import { safeSetLocalStorage } from "../utils/safeStorage";
import { getVietnamDateKey } from "../utils/readingAnalytics";

export const ReadingGoals: React.FC<ReadingGoalsProps> = ({
  readingStreak = 0,
  initialMinutesToday = 0,
  onReadingTimeChange,
  className = "",
  onOpenStudentMode,
}) => {
  const { user } = useAuth();
  const accountKeySuffix =
    user?.uid && user.role !== "guest" ? `_${user.uid}` : "_guest";
  const targetStorageKey = `${STORAGE_KEY_DAILY_TARGET}${accountKeySuffix}`;
  const timeStorageKey = `${STORAGE_KEY_TIME}${accountKeySuffix}`;

  const onReadingTimeChangeRef = useRef(onReadingTimeChange);
  useEffect(() => {
    onReadingTimeChangeRef.current = onReadingTimeChange;
  }, [onReadingTimeChange]);

  const [dailyTarget, setDailyTarget] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(targetStorageKey);
      if (saved) {
        const val = parseInt(saved, 10);
        if (!isNaN(val) && val > 0) return val;
      }
    } catch (_) {}
    return 30;
  });

  const [todayMinutes, setTodayMinutes] = useState<number>(() => {
    const todayStr = getVietnamDateKey();
    if (!user?.uid || user.role === "guest") return initialMinutesToday;
    try {
      const saved = localStorage.getItem(timeStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.lastUpdatedDate === todayStr && typeof parsed.todayMinutes === "number") {
          return parsed.todayMinutes;
        }
      }
    } catch (_) {}
    return initialMinutesToday;
  });

  useEffect(() => {
    setTodayMinutes(initialMinutesToday);
  }, [initialMinutesToday, user?.uid, user?.role]);

  const [isEditingTarget, setIsEditingTarget] = useState<boolean>(false);
  const [tempTarget, setTempTarget] = useState<number>(dailyTarget);
  const [hasCelebrated, setHasCelebrated] = useState<boolean>(false);

  useEffect(() => {
    if (user?.uid && user.role !== "guest") {
      safeSetLocalStorage(targetStorageKey, dailyTarget.toString());
    }
  }, [dailyTarget, targetStorageKey, user?.uid, user?.role]);

  useEffect(() => {
    if (!user?.uid || user.role === "guest") return;
    const todayStr = getVietnamDateKey();
    try {
      const saved = localStorage.getItem(timeStorageKey);
      let monthMinutes = todayMinutes;
      if (saved) {
        const parsed = JSON.parse(saved);
        monthMinutes = Math.max(todayMinutes, parsed.monthMinutes || 0);
      }
      safeSetLocalStorage(
        timeStorageKey,
        JSON.stringify({
          todayMinutes,
          monthMinutes,
          lastUpdatedDate: todayStr,
        })
      );
    } catch (_) {}
  }, [todayMinutes, timeStorageKey, user?.uid, user?.role]);

  const percentage = Math.min(100, Math.round((todayMinutes / Math.max(dailyTarget, 1)) * 100));
  const rawPercentage = Math.round((todayMinutes / Math.max(dailyTarget, 1)) * 100);
  const isAchieved = todayMinutes >= dailyTarget;
  const remainingMinutes = Math.max(0, dailyTarget - todayMinutes);

  const fireConfetti = () => {
    confetti({
      particleCount: 70,
      spread: 70,
      origin: { y: 0.6 },
      colors: ["#1E3A8A", "#2563EB", "#60A5FA", "#0F172A"],
    });
  };

  useEffect(() => {
    if (isAchieved && !hasCelebrated && todayMinutes > 0) {
      fireConfetti();
      setHasCelebrated(true);
    } else if (!isAchieved && hasCelebrated) {
      setHasCelebrated(false);
    }
  }, [isAchieved, hasCelebrated, todayMinutes]);

  const handleAdjustMinutes = (delta: number) => {
    setTodayMinutes((prev) => {
      const next = Math.max(0, prev + delta);
      onReadingTimeChangeRef.current?.(next);
      return next;
    });
  };

  const handleResetMinutes = () => {
    setTodayMinutes(0);
    onReadingTimeChangeRef.current?.(0);
    setHasCelebrated(false);
  };

  const handleSaveTarget = () => {
    const val = Math.max(5, Math.min(300, tempTarget));
    setDailyTarget(val);
    setIsEditingTarget(false);
  };

  const targetPresets = [15, 20, 30, 45, 60, 90];

  return (
    <div
      id="reading-goals-component"
      className={`rounded-2xl backdrop-blur-xl bg-white/80 dark:bg-stone-900/80 border border-white/60 dark:border-stone-700/60 shadow-xl shadow-slate-200/50 dark:shadow-black/40 p-5 sm:p-6 transition-all duration-300 hover:shadow-2xl hover:border-blue-300/60 ${className}`}
    >
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200/60 dark:border-stone-800">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl shadow-md shadow-blue-500/20 bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shrink-0">
            <Target className="w-4.5 h-4.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="typo-card-title text-stone-900 dark:text-stone-100">
                Tiến độ đọc sách hàng ngày
              </h3>
              <span className="text-xs font-sans text-stone-500 dark:text-stone-400">
                · {isAchieved ? "Đã hoàn thành mục tiêu" : `Còn ${remainingMinutes} phút`}
              </span>
            </div>
            <p className="typo-caption-meta text-stone-500 dark:text-stone-400">
              Theo dõi thời lượng tập trung đọc sâu mỗi ngày
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 font-sans">
          <span className="typo-caption-meta text-blue-700 dark:text-blue-300 flex items-center gap-1 px-2.5 py-1 rounded-xl bg-blue-50/90 dark:bg-blue-950/60 border border-blue-200/60 dark:border-blue-800/60">
            <Flame className="w-3.5 h-3.5 text-blue-600 animate-pulse" />
            <span>Chuỗi {readingStreak} ngày</span>
          </span>

          <button
            type="button"
            id="toggle-target-settings-btn"
            onClick={() => {
              setTempTarget(dailyTarget);
              setIsEditingTarget((prev) => !prev);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-200/80 dark:border-stone-700 bg-white/85 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:border-blue-300/70 text-xs font-semibold transition-all cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5 text-blue-600" />
            <span className="tabular-nums">Mục tiêu: {dailyTarget}p</span>
          </button>
        </div>
      </div>

      {/* Target Setting Drawer */}
      {isEditingTarget && (
        <div className="mt-4 p-4 rounded-xl bg-stone-50/80 dark:bg-stone-800/60 border border-stone-200/80 dark:border-stone-700 space-y-3 font-sans">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-stone-900 dark:text-stone-100">
              Thiết lập số phút đọc mục tiêu mỗi ngày
            </span>
            <span className="text-stone-500">Khuyến nghị: 20 – 30 phút</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {targetPresets.map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => setTempTarget(mins)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer tabular-nums ${
                  tempTarget === mins
                    ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm"
                    : "bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-stone-700"
                }`}
              >
                {mins} phút
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 pt-1">
            <input
              type="range"
              min="5"
              max="180"
              step="5"
              value={tempTarget}
              onChange={(e) => setTempTarget(Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
            />
            <span className="text-xs font-bold text-stone-900 dark:text-stone-100 min-w-[55px] text-right tabular-nums">
              {tempTarget} phút
            </span>
            <button
              type="button"
              id="save-daily-target-btn"
              onClick={handleSaveTarget}
              className="px-4 py-1.5 text-xs font-medium rounded-xl shadow-md shadow-blue-500/25 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white transition-all cursor-pointer shrink-0"
            >
              Lưu
            </button>
          </div>
        </div>
      )}

      {/* Subtle Glow Progress Bar Section (Blue to Cyan Gradient + Tabular Numerals) */}
      <div className="pt-4 space-y-3 font-sans">
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-stone-900 dark:text-stone-100 tabular-nums">
              {todayMinutes}
            </span>
            <span className="text-xs font-medium text-stone-500 dark:text-stone-400 tabular-nums">
              / {dailyTarget} phút hôm nay
            </span>
          </div>

          <div className="flex items-baseline gap-1.5">
            <span className="text-xs text-stone-500 dark:text-stone-400">Hoàn thành</span>
            <span className="text-sm font-bold bg-gradient-to-r from-blue-600 to-cyan-500 bg-clip-text text-transparent tabular-nums">
              {rawPercentage}%
            </span>
          </div>
        </div>

        {/* Subtle Glow Progress Bar */}
        <div
          id="daily-reading-progress-bar-track"
          className="w-full h-2 bg-slate-200/70 dark:bg-stone-800 rounded-full overflow-hidden p-[1px]"
        >
          <div
            id="daily-reading-progress-bar-fill"
            className="h-full rounded-full bg-gradient-to-r from-blue-600 via-indigo-500 to-cyan-400 shadow-[0_0_12px_rgba(37,99,235,0.48)] transition-all duration-500 ease-out"
            style={{ width: `${Math.min(100, Math.max(3, percentage))}%` }}
          />
        </div>

        {/* Real-time Reading Timer Synchronization Notice (Không nhập phút thủ công) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
            <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>
              Tự động đồng bộ thời gian thực từ Bộ đếm phiên đọc sách &amp; Camera đọc sách
            </span>
          </div>

          {onOpenStudentMode && (
            <button
              type="button"
              onClick={onOpenStudentMode}
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 hover:underline cursor-pointer"
            >
              <span>Góc học thuật</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default ReadingGoals;
