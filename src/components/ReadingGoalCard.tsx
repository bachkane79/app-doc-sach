import React, { useState, useEffect, useRef } from "react";
import { 
  Target, 
  Clock, 
  Calendar, 
  Sparkles, 
  Settings2, 
  Plus, 
  Minus, 
  CheckCircle2, 
  Flame, 
  Trophy, 
  RotateCcw,
  ChevronRight,
  TrendingUp
} from "lucide-react";
import { 
  ResponsiveContainer, 
  PieChart, 
  Pie, 
  Cell, 
  Tooltip 
} from "recharts";
import confetti from "canvas-confetti";
import { GoalPeriod, ReadingGoal } from "../types";
import { useAuth } from "../contexts/AuthContext";
import { safeSetLocalStorage } from "../utils/safeStorage";
import { getVietnamDateKey } from "../utils/readingAnalytics";

const STORAGE_KEY_GOAL = "readplus_reading_goal_v1";
const STORAGE_KEY_TIME = "readplus_reading_time_v1";

interface ReadingGoalCardProps {
  readingStreak?: number;
  initialMinutesToday?: number;
  onReadingTimeChange?: (minutesToday: number) => void;
}

export const ReadingGoalCard: React.FC<ReadingGoalCardProps> = ({
  readingStreak = 0,
  initialMinutesToday = 0,
  onReadingTimeChange,
}) => {
  const { user } = useAuth();
  const accountKeySuffix =
    user?.uid && user.role !== "guest" ? `_${user.uid}` : "_guest";
  const goalStorageKey = `${STORAGE_KEY_GOAL}${accountKeySuffix}`;
  const timeStorageKey = `${STORAGE_KEY_TIME}${accountKeySuffix}`;

  const onReadingTimeChangeRef = useRef(onReadingTimeChange);
  useEffect(() => {
    onReadingTimeChangeRef.current = onReadingTimeChange;
  }, [onReadingTimeChange]);

  // Goal Settings State (Persisted in localStorage per account)
  const [goal, setGoal] = useState<ReadingGoal>(() => {
    try {
      const saved = localStorage.getItem(goalStorageKey);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.error(e);
    }
    return {
      period: "daily" as GoalPeriod,
      dailyMinutes: 45,
      monthlyHours: 20,
    };
  });

  // Reading Time Logs State (Persisted in localStorage per account, defaults to 0)
  const [readingTime, setReadingTime] = useState<{
    todayMinutes: number;
    monthMinutes: number;
    lastUpdatedDate: string;
  }>(() => {
    const todayStr = getVietnamDateKey();
    if (!user?.uid || user.role === "guest") {
      return {
        todayMinutes: initialMinutesToday,
        monthMinutes: initialMinutesToday,
        lastUpdatedDate: todayStr,
      };
    }
    try {
      const saved = localStorage.getItem(timeStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.lastUpdatedDate === todayStr) {
          return parsed;
        } else {
          return {
            todayMinutes: initialMinutesToday,
            monthMinutes: Math.max(0, parsed.monthMinutes || 0),
            lastUpdatedDate: todayStr,
          };
        }
      }
    } catch (e) {
      console.error(e);
    }
    return {
      todayMinutes: initialMinutesToday,
      monthMinutes: initialMinutesToday,
      lastUpdatedDate: todayStr,
    };
  });

  useEffect(() => {
    const todayStr = getVietnamDateKey();
    if (!user?.uid || user.role === "guest") {
      setReadingTime({
        todayMinutes: initialMinutesToday,
        monthMinutes: initialMinutesToday,
        lastUpdatedDate: todayStr,
      });
      return;
    }
    try {
      const saved = localStorage.getItem(timeStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        const cachedToday =
          parsed.lastUpdatedDate === todayStr && typeof parsed.todayMinutes === "number"
            ? parsed.todayMinutes
            : 0;
        const resolvedToday = Math.max(initialMinutesToday, cachedToday);
        setReadingTime({
          todayMinutes: resolvedToday,
          monthMinutes: Math.max(resolvedToday, Number(parsed.monthMinutes) || 0),
          lastUpdatedDate: todayStr,
        });
        return;
      }
    } catch {}
    setReadingTime({
      todayMinutes: initialMinutesToday,
      monthMinutes: initialMinutesToday,
      lastUpdatedDate: todayStr,
    });
  }, [timeStorageKey, user?.uid, user?.role, initialMinutesToday]);

  // Modal / Drawer state for configuring goals
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [tempDailyGoal, setTempDailyGoal] = useState(goal.dailyMinutes);
  const [tempMonthlyGoal, setTempMonthlyGoal] = useState(goal.monthlyHours);
  const [hasCelebrated, setHasCelebrated] = useState(false);

  // Sync to localStorage per account
  useEffect(() => {
    if (user?.uid && user.role !== "guest") {
      safeSetLocalStorage(goalStorageKey, JSON.stringify(goal));
    }
  }, [goal, goalStorageKey, user?.uid, user?.role]);

  useEffect(() => {
    if (user?.uid && user.role !== "guest") {
      safeSetLocalStorage(timeStorageKey, JSON.stringify(readingTime));
    }
  }, [readingTime, timeStorageKey, user?.uid, user?.role]);

  // Current calculations based on selected period
  const isDaily = goal.period === "daily";
  const currentMinutes = isDaily ? readingTime.todayMinutes : readingTime.monthMinutes;
  const targetMinutes = isDaily ? goal.dailyMinutes : goal.monthlyHours * 60;
  
  const percentage = Math.min(100, Math.round((currentMinutes / Math.max(targetMinutes, 1)) * 100));
  const rawPercentage = Math.round((currentMinutes / Math.max(targetMinutes, 1)) * 100);
  const isAchieved = currentMinutes >= targetMinutes;
  const remainingMinutes = Math.max(0, targetMinutes - currentMinutes);

  // Trigger celebratory confetti upon achieving the goal
  const fireConfetti = () => {
    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
      colors: ["#f59e0b", "#10b981", "#3b82f6", "#ec4899", "#8b5cf6"],
    });
  };

  useEffect(() => {
    if (isAchieved && !hasCelebrated && currentMinutes > 0) {
      fireConfetti();
      setHasCelebrated(true);
    } else if (!isAchieved && hasCelebrated) {
      setHasCelebrated(false);
    }
  }, [isAchieved, hasCelebrated, currentMinutes]);

  // Recharts Progress Ring Data
  const progressValue = Math.max(0.1, percentage);
  const remainingValue = Math.max(0, 100 - progressValue);

  const ringData = [
    {
      name: "Đã hoàn thành",
      value: progressValue,
      color: isAchieved ? "#10b981" : "var(--theme-ring-color, #2563EB)",
    },
    {
      name: "Chưa hoàn thành",
      value: remainingValue,
      color: "#e2e8f0",
    },
  ];

  // Handlers for quick time logging
  const handleAdjustTime = (deltaMinutes: number) => {
    setReadingTime((prev) => {
      const newToday = Math.max(0, prev.todayMinutes + deltaMinutes);
      const newMonth = Math.max(0, prev.monthMinutes + deltaMinutes);
      onReadingTimeChangeRef.current?.(newToday);
      return {
        ...prev,
        todayMinutes: newToday,
        monthMinutes: newMonth,
      };
    });
  };

  const handleResetToday = () => {
    setReadingTime((prev) => {
      onReadingTimeChangeRef.current?.(0);
      return {
        ...prev,
        todayMinutes: 0,
      };
    });
    setHasCelebrated(false);
  };

  const handleSaveGoalSettings = () => {
    setGoal((prev) => ({
      ...prev,
      dailyMinutes: Math.max(5, tempDailyGoal),
      monthlyHours: Math.max(1, tempMonthlyGoal),
    }));
    setIsSettingsOpen(false);
  };

  // Presets
  const dailyPresets = [15, 30, 45, 60, 90];
  const monthlyPresets = [10, 15, 20, 30, 40];

  return (
    <div 
      id="reading-goal-card"
      className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 p-6 shadow-xs transition-all"
    >
      {/* Card Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-stone-100 dark:border-stone-800/80">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 border border-amber-500/20">
            <Target className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-serif font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <span>Mục Tiêu Đọc Sách</span>
              {isAchieved && (
                <span className="inline-flex items-center gap-1 text-[11px] font-sans font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                  <CheckCircle2 className="w-3 h-3" />
                  Đạt mục tiêu
                </span>
              )}
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Biểu đồ vòng tròn Recharts trực quan hóa tiến độ đọc theo ngày và tháng
            </p>
          </div>
        </div>

        {/* Controls: Period Switcher & Settings */}
        <div className="flex items-center gap-2 self-start sm:self-center">
          {/* Daily vs Monthly Switcher */}
          <div className="inline-flex p-1 rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700/80">
            <button
              type="button"
              id="goal-period-daily-btn"
              onClick={() => setGoal((prev) => ({ ...prev, period: "daily" }))}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                isDaily
                  ? "bg-white dark:bg-stone-900 text-amber-600 dark:text-amber-400 shadow-xs"
                  : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200"
              }`}
            >
              Hàng ngày
            </button>
            <button
              type="button"
              id="goal-period-monthly-btn"
              onClick={() => setGoal((prev) => ({ ...prev, period: "monthly" }))}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                !isDaily
                  ? "bg-white dark:bg-stone-900 text-amber-600 dark:text-amber-400 shadow-xs"
                  : "text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200"
              }`}
            >
              Hàng tháng
            </button>
          </div>

          {/* Settings / Adjust Goal Button */}
          <button
            type="button"
            id="goal-settings-btn"
            onClick={() => {
              setTempDailyGoal(goal.dailyMinutes);
              setTempMonthlyGoal(goal.monthlyHours);
              setIsSettingsOpen(true);
            }}
            className="p-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:text-amber-600 dark:hover:text-amber-400 hover:border-amber-300 transition-colors cursor-pointer"
            title="Điều chỉnh mục tiêu thời gian"
          >
            <Settings2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Content: Progress Ring Chart + Stats & Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center pt-6">
        {/* Recharts Progress Ring Chart (5 Columns) */}
        <div className="md:col-span-5 flex flex-col items-center justify-center relative">
          <div className="relative w-52 h-52 sm:w-56 sm:h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Tooltip
                  formatter={(val: any, name: any) => [
                    `${val}%`,
                    name === "Đã hoàn thành" ? "Tiến độ đạt" : "Còn lại",
                  ]}
                  contentStyle={{
                    backgroundColor: "#1c1917",
                    borderColor: "#44403c",
                    borderRadius: "0.75rem",
                    color: "#f5f5f4",
                    fontSize: "0.75rem",
                  }}
                />
                <Pie
                  data={ringData}
                  cx="50%"
                  cy="50%"
                  innerRadius="72%"
                  outerRadius="92%"
                  startAngle={90}
                  endAngle={-270}
                  dataKey="value"
                  stroke="none"
                  animationDuration={1000}
                >
                  {ringData.map((entry, index) => (
                    <Cell 
                      key={`cell-${index}`} 
                      fill={index === 1 ? (isAchieved ? "transparent" : entry.color) : entry.color} 
                    />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>

            {/* Centered Achievement Information */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none select-none text-center">
              <span className="text-3xl sm:text-4xl font-serif font-black tracking-tight text-stone-900 dark:text-stone-100">
                {rawPercentage}%
              </span>
              <span className="text-xs font-semibold text-stone-500 dark:text-stone-400 mt-0.5">
                {isDaily ? (
                  `${currentMinutes} / ${targetMinutes} phút`
                ) : (
                  `${(currentMinutes / 60).toFixed(1)} / ${goal.monthlyHours} giờ`
                )}
              </span>
              <span className={`text-[11px] font-bold mt-1 px-2 py-0.5 rounded-full ${
                isAchieved 
                  ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                  : "bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300"
              }`}>
                {isAchieved ? "Hoàn thành" : `Còn ${isDaily ? `${remainingMinutes}p` : `${(remainingMinutes / 60).toFixed(1)}h`}`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 mt-2 text-xs font-medium text-stone-500 dark:text-stone-400">
            <div className="flex items-center gap-1.5">
              <span className={`w-2.5 h-2.5 rounded-full ${isAchieved ? "bg-emerald-500" : "bg-amber-500"}`} />
              <span>Đã đọc</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-stone-200 dark:bg-stone-700" />
              <span>Mục tiêu</span>
            </div>
          </div>
        </div>

        {/* Milestone Breakdown & Quick Time Logging (7 Columns) */}
        <div className="md:col-span-7 space-y-4">
          {/* Achievement Status Card */}
          <div className={`p-4 rounded-xl border transition-all ${
            isAchieved
              ? "bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/60 text-emerald-950 dark:text-emerald-100"
              : "bg-stone-50 dark:bg-stone-800/50 border-stone-200 dark:border-stone-800 text-stone-800 dark:text-stone-200"
          }`}>
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {isAchieved ? (
                    <Trophy className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  )}
                  <h4 className="text-sm font-semibold">
                    {isAchieved
                      ? `Chúc mừng! Bạn đã hoàn thành mục tiêu đọc ${isDaily ? "hôm nay" : "tháng này"}!`
                      : `Mục tiêu ${isDaily ? "ngày" : "tháng"}: Còn ${isDaily ? `${remainingMinutes} phút` : `${(remainingMinutes / 60).toFixed(1)} giờ`} nữa`}
                  </h4>
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {isAchieved
                    ? `Bạn đã đọc được ${isDaily ? `${currentMinutes} phút` : `${(currentMinutes / 60).toFixed(1)} giờ`} (vượt ${rawPercentage - 100}% kế hoạch ban đầu). Hãy duy trì chuỗi đọc sách tuyệt vời này!`
                    : `Dành thêm ${isDaily ? `${remainingMinutes} phút` : `${(remainingMinutes / 60).toFixed(1)} giờ`} để tiếp tục thói quen và duy trì chuỗi ${readingStreak} ngày đọc chuyên cần.`}
                </p>
              </div>

              {isAchieved && (
                <button
                  type="button"
                  id="celebrate-confetti-btn"
                  onClick={fireConfetti}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1 shadow-2xs transition-colors shrink-0 cursor-pointer"
                  title="Ăn mừng thành tựu"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Ăn mừng</span>
                </button>
              )}
            </div>
          </div>

          {/* Quick Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200/80 dark:border-stone-800">
              <div className="flex items-center gap-1.5 text-stone-500 dark:text-stone-400 text-xs mb-1">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
                <span>Hôm nay</span>
              </div>
              <p className="text-base font-bold text-stone-900 dark:text-stone-100">
                {readingTime.todayMinutes} <span className="text-xs font-normal text-stone-500">phút</span>
              </p>
            </div>

            <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200/80 dark:border-stone-800">
              <div className="flex items-center gap-1.5 text-stone-500 dark:text-stone-400 text-xs mb-1">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                <span>Tháng này</span>
              </div>
              <p className="text-base font-bold text-stone-900 dark:text-stone-100">
                {(readingTime.monthMinutes / 60).toFixed(1)} <span className="text-xs font-normal text-stone-500">giờ</span>
              </p>
            </div>

            <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200/80 dark:border-stone-800 col-span-2 sm:col-span-1">
              <div className="flex items-center gap-1.5 text-stone-500 dark:text-stone-400 text-xs mb-1">
                <Flame className="w-3.5 h-3.5 text-rose-500" />
                <span>Chuỗi đọc</span>
              </div>
              <p className="text-base font-bold text-stone-900 dark:text-stone-100">
                {readingStreak} <span className="text-xs font-normal text-stone-500">ngày</span>
              </p>
            </div>
          </div>

          {/* Real-Time Session Timer Sync Notice (Không nhập phút thủ công) */}
          <div className="pt-2 border-t border-stone-100 dark:border-stone-800">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
              <span>
                Thời gian đọc hôm nay được tự động đồng bộ từ Bộ đếm phiên đọc sách trực tiếp.
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Modal / Settings Dialog for Editing Goals */}
      {isSettingsOpen && (
        <div 
          id="goal-settings-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
        >
          <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 max-w-md w-full p-6 space-y-5 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
              <div className="flex items-center gap-2">
                <Target className="w-5 h-5 text-amber-600" />
                <h3 className="font-serif font-bold text-lg text-stone-900 dark:text-stone-100">
                  Cài Đặt Mục Tiêu Đọc Sách
                </h3>
              </div>
              <button
                type="button"
                id="close-goal-settings-btn"
                onClick={() => setIsSettingsOpen(false)}
                className="text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Daily Goal Configuration */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block">
                Mục tiêu hàng ngày (phút/ngày):
              </label>
              <div className="flex items-center gap-2 flex-wrap">
                {dailyPresets.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setTempDailyGoal(m)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      tempDailyGoal === m
                        ? "bg-amber-600 text-white shadow-2xs"
                        : "bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200"
                    }`}
                  >
                    {m} phút
                  </button>
                ))}
              </div>
              <input
                type="number"
                min="5"
                max="300"
                value={tempDailyGoal}
                onChange={(e) => setTempDailyGoal(Number(e.target.value) || 0)}
                className="w-full mt-1.5 px-3 py-2 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
            </div>

            {/* Monthly Goal Configuration */}
            <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
              <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block">
                Mục tiêu hàng tháng (giờ/tháng):
              </label>
              <div className="flex items-center gap-2 flex-wrap">
                {monthlyPresets.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setTempMonthlyGoal(h)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      tempMonthlyGoal === h
                        ? "bg-amber-600 text-white shadow-2xs"
                        : "bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200"
                    }`}
                  >
                    {h} giờ
                  </button>
                ))}
              </div>
              <input
                type="number"
                min="1"
                max="100"
                value={tempMonthlyGoal}
                onChange={(e) => setTempMonthlyGoal(Number(e.target.value) || 0)}
                className="w-full mt-1.5 px-3 py-2 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-xl focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-4 border-t border-stone-100 dark:border-stone-800">
              <button
                type="button"
                id="cancel-goal-settings-btn"
                onClick={() => setIsSettingsOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                id="save-goal-settings-btn"
                onClick={handleSaveGoalSettings}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
              >
                Lưu Thay Đổi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ReadingGoalCard;
