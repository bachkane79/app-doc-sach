import React, { useState, useMemo } from "react";
import {
  ReadingChallenge,
  ReadingStats,
  Book,
  StudentExperimentRegistration,
  RegistrationStatus,
  CommunityPost,
  BookNomination,
} from "../types";
import {
  Award,
  Flame,
  CheckCircle2,
  Clock,
  BookOpen,
  Trophy,
  Calendar,
  GraduationCap,
  ShieldCheck,
  LogIn,
  LogOut,
} from "lucide-react";
import confetti from "canvas-confetti";
import { MyReadingCornerStats } from "./MyReadingCornerStats";
import {
  MIN_STREAK_MINUTES_PER_DAY,
  minStreakMinutesForDate,
} from "../utils/activeReadingTime";
import { StudentExperimentPortal } from "./StudentExperimentPortal";
import { LoginCard } from "./LoginModal";
import { useAuth, ADMIN_EMAIL } from "../contexts/AuthContext";
import { getVietnamDateOffsetKey, getVietnamWeekDays } from "../utils/vietnamTime";

interface ChallengesViewProps {
  challenges: ReadingChallenge[];
  stats: ReadingStats;
  books: Book[];
  onCompleteChallenge: (id: string) => void;
  onRecordReadingSession?: (
    minutesAdded: number,
    pagesAdded: number,
    bookInfo?: { id?: string; title?: string; author?: string },
    secondsAdded?: number,
    recoveredStreakDays?: number
  ) => void;
  onSelectBook?: (book: Book) => void;
  registrations?: StudentExperimentRegistration[];
  myRegistration?: StudentExperimentRegistration | null;
  onSubmitRegistration?: (
    data: Omit<StudentExperimentRegistration, "id" | "status" | "submittedAt">
  ) => Promise<void>;
  onReviewRegistration?: (
    id: string,
    status: RegistrationStatus,
    reviewNote?: string
  ) => Promise<void>;
  onDeleteRegistration?: (id: string) => Promise<void>;
  onRefreshRegistrations?: () => Promise<void>;
  isSyncingRegistrations?: boolean;
  lastSyncedAt?: string | null;
  communityPosts?: CommunityPost[];
  communityNominations?: BookNomination[];
  onDeleteCommunityPost?: (postId: string) => Promise<void>;
  onDeleteCommunityComment?: (postId: string, commentId: string) => Promise<void>;
  onClearAllCommunity?: () => Promise<void>;
  isCatalogLocked?: boolean;
  onToggleCatalogLock?: (locked: boolean) => Promise<void>;
  onResetDefaultBookshelf?: () => void;
  onAddDefaultBook?: (newBook: Book) => Promise<void>;
  onDeleteBook?: (bookId: string) => void;
  initialKhktSubTab?: "student" | "admin";
  onOpenAdminPanel?: () => void;
}

export const ChallengesView: React.FC<ChallengesViewProps> = ({
  challenges,
  stats,
  books,
  onCompleteChallenge,
  onRecordReadingSession,
  onSelectBook,
  registrations = [],
  myRegistration = null,
  onSubmitRegistration,
  onReviewRegistration,
  onDeleteRegistration,
  onRefreshRegistrations,
  isSyncingRegistrations,
  lastSyncedAt,
  communityPosts = [],
  communityNominations = [],
  onDeleteCommunityPost,
  onDeleteCommunityComment,
  onClearAllCommunity,
  isCatalogLocked = true,
  onToggleCatalogLock,
  onResetDefaultBookshelf,
  onAddDefaultBook,
  onDeleteBook,
  initialKhktSubTab = "student",
  onOpenAdminPanel,
}) => {
  const {
    user,
    currentUser,
    isAdmin,
    isAuthProcessing,
    openLoginModal,
    loginAsDemoReader,
    loginAsDemoAdmin,
    signOut,
  } = useAuth();
  const resolvedChallenges = useMemo(() => {
    return challenges.map((c) => {
      const unitLower = (c.unit || "").toLowerCase();
      let derivedCurrent = Number(c.current) || 0;
      if (unitLower.includes("ngày")) {
        derivedCurrent = Math.max(derivedCurrent, Number(stats.currentStreak) || 0);
      } else if (unitLower.includes("phút")) {
        derivedCurrent =
          c.id === "c-1"
            ? Math.max(0, Number(stats.totalMinutesToday) || 0)
            : Math.max(
                derivedCurrent,
                Number(stats.totalMinutesToday) || 0,
                Number(stats.totalMinutesWeek) || 0
              );
      } else if (unitLower.includes("trang")) {
        derivedCurrent = Math.max(derivedCurrent, Number(stats.totalPagesRead) || 0);
      } else if (unitLower.includes("cuốn") || unitLower.includes("sách")) {
        derivedCurrent = Math.max(derivedCurrent, Number(stats.totalBooksFinished) || 0);
      }
      const isQualified = derivedCurrent >= c.target;
      return {
        ...c,
        current: derivedCurrent,
        completed: Boolean(c.completed && isQualified) || isQualified,
      };
    });
  }, [
    challenges,
    stats.currentStreak,
    stats.totalMinutesToday,
    stats.totalMinutesWeek,
    stats.totalPagesRead,
    stats.totalBooksFinished,
  ]);

  const [completedIds, setCompletedIds] = useState<string[]>(
    resolvedChallenges.filter((c) => c.completed && c.current >= c.target).map((c) => c.id)
  );

  React.useEffect(() => {
    setCompletedIds(
      resolvedChallenges.filter((c) => c.completed && c.current >= c.target).map((c) => c.id)
    );
  }, [resolvedChallenges]);

  const handleToggle = (id: string) => {
    const targetChallenge = resolvedChallenges.find((c) => c.id === id);
    if (!targetChallenge || targetChallenge.current < targetChallenge.target) {
      return;
    }
    if (!completedIds.includes(id)) {
      setCompletedIds((prev) => [...prev, id]);
      onCompleteChallenge(id);
      confetti({
        particleCount: 70,
        spread: 65,
        origin: { y: 0.65 },
        colors: ["#1B4332", "#2D6A4F", "#52B788", "#D97706"],
      });
    }
  };

  const completedCount = completedIds.length;
  const challengeProgress = Math.round((completedCount / (resolvedChallenges.length || 1)) * 100);

  // Lịch đọc theo ngày (28 ngày gần nhất theo múi giờ Việt Nam từ stats.readingHistoryByDate & stats.dailyHistory)
  const calendarDays = useMemo(() => {
    const todayMins = Math.max(0, Number(stats.totalMinutesToday) || 0);
    return Array.from({ length: 28 }, (_, idx) => {
      const dateStr = getVietnamDateOffsetKey(27 - idx);
      const dayNumber = Number(dateStr.split("-")[2]);
      const historyMins = Math.max(
        0,
        Number(stats.readingHistoryByDate?.[dateStr]?.minutes) || 0,
        Number(stats.dailyHistory?.[dateStr]) || 0
      );
      const isToday = idx === 27;
      const mins = isToday ? Math.max(historyMins, todayMins) : historyMins;
      return {
        dateStr,
        dayNumber,
        minutes: mins,
        isRead: mins >= minStreakMinutesForDate(dateStr),
        isToday,
      };
    });
  }, [stats.totalMinutesToday, stats.readingHistoryByDate, stats.dailyHistory]);

  const weekData = useMemo(() => {
    const todayMins = Math.max(0, Number(stats.totalMinutesToday) || 0);
    return getVietnamWeekDays().map(({ day, dateStr, isToday }) => {
      const historyMins = Math.max(
        0,
        Number(stats.readingHistoryByDate?.[dateStr]?.minutes) || 0,
        Number(stats.dailyHistory?.[dateStr]) || 0
      );
      const minutes = isToday ? Math.max(historyMins, todayMins) : historyMins;
      return {
        day,
        minutes,
        isToday,
      };
    });
  }, [stats.totalMinutesToday, stats.readingHistoryByDate, stats.dailyHistory]);
  const maxMinutes = Math.max(...weekData.map((d) => d.minutes), 30);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 space-y-8">
      {/* Header Góc Cá Nhân & Hành Trình Đọc + Nút Đăng nhập trực tiếp */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200/80 dark:border-stone-800 pb-4">
        <div>
          <h1 className="font-serif font-bold text-2xl sm:text-3xl text-stone-900 dark:text-stone-100 flex items-center gap-2.5">
            <Trophy className="w-7 h-7 text-[#1B4332]" />
            <span>Cá Nhân — Hành Trình Đọc, Thử Thách & Thực Nghiệm KHKT</span>
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 pt-1">
            Đăng nhập tài khoản để đồng bộ hành trình đọc, kích hoạt quyền Quản trị (nếu là Chủ nhân) hoặc tra cứu trạng thái phê duyệt Học sinh Thực nghiệm.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!currentUser ? (
            <button
              type="button"
              onClick={() => openLoginModal()}
              disabled={Boolean(isAuthProcessing)}
              id="personal-page-login-btn"
              className="px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-xs transition-all cursor-pointer disabled:opacity-60"
            >
              <LogIn className="w-4 h-4" />
              <span>Đăng nhập / Đăng ký</span>
            </button>
          ) : (
            <>
              {(isAdmin || user?.role === "admin") && onOpenAdminPanel && (
                <button
                  type="button"
                  onClick={onOpenAdminPanel}
                  className="px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-xs transition-all cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Mở Bảng Quản Trị (Admin Panel)</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => openLoginModal()}
                className="px-3.5 py-2.5 rounded-xl border border-[#74C69D] bg-[#F2F9F5] text-[#1B4332] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{user?.name || currentUser.email}</span>
              </button>
              <button
                type="button"
                onClick={() => signOut()}
                className="px-3.5 py-2.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Đăng xuất</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* =====================================================================
          0. KHỐI ĐĂNG NHẬP & TRẠNG THÁI XÁC THỰC ("FOREST GREEN ACADEMIC" GLASSMORPHISM)
         ===================================================================== */}
      <LoginCard
        onOpenAdminPanel={onOpenAdminPanel}
        onOpenStudentPortal={() => {
          const el = document.getElementById("khkt-portal-section");
          if (el) el.scrollIntoView({ behavior: "smooth" });
        }}
      />

      {/* =====================================================================
          1. MODULE HỌC SINH THAM GIA THỰC NGHIỆM & ADMIN PANEL (KHKT)
         ===================================================================== */}
      <div id="khkt-portal-section">
      {onSubmitRegistration && onReviewRegistration && (
        <StudentExperimentPortal
          registrations={registrations}
          myRegistration={myRegistration}
          onSubmitRegistration={onSubmitRegistration}
          onReviewRegistration={onReviewRegistration}
          onDeleteRegistration={onDeleteRegistration}
          onRefreshRegistrations={onRefreshRegistrations}
          isSyncingRegistrations={isSyncingRegistrations}
          lastSyncedAt={lastSyncedAt}
          communityPosts={communityPosts}
          communityNominations={communityNominations}
          onDeleteCommunityPost={onDeleteCommunityPost}
          onDeleteCommunityComment={onDeleteCommunityComment}
          onClearAllCommunity={onClearAllCommunity}
          books={books}
          isCatalogLocked={isCatalogLocked}
          onToggleCatalogLock={onToggleCatalogLock}
          onResetDefaultBookshelf={onResetDefaultBookshelf}
          onAddDefaultBook={onAddDefaultBook}
          onDeleteBook={onDeleteBook}
          initialTab={initialKhktSubTab}
        />
      )}
      </div>

      {/* =====================================================================
          2. BỘ ĐẾM PHIÊN ĐỌC & ĐỒNG BỘ THỐNG KÊ THỜI GIAN THỰC
         ===================================================================== */}
      {onRecordReadingSession && (
        <MyReadingCornerStats
          stats={stats}
          books={books}
          onRecordReadingSession={onRecordReadingSession}
          onSelectBook={onSelectBook}
          title="Theo dõi Hành trình đọc — Đồng bộ Phút đọc, Trang đọc & Sách hoàn thành"
        />
      )}

      {/* =====================================================================
          3. 4 CHỈ SỐ HÀNH TRÌNH ĐỌC (PHÚT, NGÀY, TRANG, SÁCH HOÀN THÀNH)
         ===================================================================== */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/90 dark:border-stone-800 shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between text-stone-500 text-xs">
            <span>Thời gian đọc hôm nay</span>
            <Clock className="w-4 h-4 text-[#1B4332]" />
          </div>
          <div className="text-2xl font-bold text-stone-900 dark:text-stone-100 tabular-nums">
            {stats.totalMinutesToday} phút
          </div>
          <p className="text-[11px] text-[#2D6A4F] font-semibold">
            Mục tiêu: Đọc tối thiểu 20 phút/ngày để giữ chuỗi
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/90 dark:border-stone-800 shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between text-stone-500 text-xs">
            <span>Chuỗi ngày đọc liên tiếp</span>
            <Flame className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-stone-900 dark:text-stone-100 tabular-nums">
            {stats.currentStreak} ngày
          </div>
          <p className="text-[11px] text-[#2D6A4F] font-semibold">
            Tiến tới mốc 7 ngày đọc liên tiếp
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/90 dark:border-stone-800 shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between text-stone-500 text-xs">
            <span>Tổng số trang đã đọc</span>
            <BookOpen className="w-4 h-4 text-[#1B4332]" />
          </div>
          <div className="text-2xl font-bold text-stone-900 dark:text-stone-100 tabular-nums">
            {stats.totalPagesRead} trang
          </div>
          <p className="text-[11px] text-stone-500 tabular-nums">
            Tuần này: {stats.totalPagesWeek ?? 0} trang
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200/90 dark:border-stone-800 shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between text-stone-500 text-xs">
            <span>Đầu sách hoàn thành</span>
            <Award className="w-4 h-4 text-[#2D6A4F]" />
          </div>
          <div className="text-2xl font-bold text-stone-900 dark:text-stone-100 tabular-nums">
            {stats.totalBooksFinished} cuốn
          </div>
          <p className="text-[11px] text-stone-500 tabular-nums">
            Mở khóa {completedCount}/{challenges.length} huy hiệu
          </p>
        </div>
      </div>

      {/* =====================================================================
          4. LỊCH ĐỌC THEO NGÀY (READING CALENDAR) & THỬ THÁCH ĐỌC SÁCH
         ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Cột Trái (5 Cột): Lịch đọc theo ngày & Biểu đồ tuần */}
        <div className="lg:col-span-5 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/90 dark:border-stone-800 p-6 shadow-2xs space-y-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-[#1B4332]">
              <Calendar className="w-4 h-4" />
              <span>LỊCH ĐỌC SÁCH THEO NGÀY (THÁNG 10/2026)</span>
            </div>
            <h3 className="font-serif font-bold text-base text-stone-900 dark:text-stone-100">
              Bản đồ Duy trì Thói quen Đọc Mỗi Ngày
            </h3>
            <p className="text-xs text-stone-500">
              Các ô màu xanh lá đậm biểu thị ngày đã hoàn thành mục tiêu đọc từ 10 phút trở lên.
            </p>
          </div>

          {/* Lưới Lịch Đọc 28 Ngày */}
          <div className="space-y-2">
            <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-bold text-stone-400">
              <span>T2</span>
              <span>T3</span>
              <span>T4</span>
              <span>T5</span>
              <span>T6</span>
              <span>T7</span>
              <span>CN</span>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {calendarDays.map((d, idx) => (
                <div
                  key={`${d.dateStr || idx}`}
                  title={`Ngày ${d.dayNumber}: ${d.minutes} phút`}
                  className={`p-2 rounded-xl border text-center transition-colors ${
                    d.isToday
                      ? "bg-[#1B4332] text-white border-[#1B4332] font-bold"
                      : d.isRead
                      ? "bg-[#D8F3DC] dark:bg-emerald-950/60 text-[#1B4332] dark:text-emerald-300 border-[#B7E4C7] font-semibold"
                      : "bg-[#FAFAFA] dark:bg-stone-800 text-stone-400 border-stone-200/70 dark:border-stone-700"
                  }`}
                >
                  <div className="text-[11px] tabular-nums">{d.dayNumber}</div>
                  <div className="text-[9px] opacity-85 tabular-nums">{d.minutes}p</div>
                </div>
              ))}
            </div>
          </div>

          {/* Biểu đồ Thời gian đọc 7 ngày trong tuần */}
          <div className="pt-4 border-t border-stone-100 dark:border-stone-800 space-y-3">
            <div className="text-xs font-bold text-stone-700 dark:text-stone-300">
              Thời lượng đọc 7 ngày gần nhất (Phút)
            </div>
            <div className="h-36 flex items-end justify-between gap-2.5 pt-2">
              {weekData.map((d) => {
                const heightPct = Math.round((d.minutes / maxMinutes) * 100);
                const isToday = d.isToday;
                return (
                  <div key={d.day} className="flex-1 flex flex-col items-center gap-1.5">
                    <span className="text-[10px] font-bold text-stone-500 tabular-nums">
                      {d.minutes}p
                    </span>
                    <div className="w-full bg-stone-100 dark:bg-stone-800 rounded-t-lg h-24 flex items-end overflow-hidden">
                      <div
                        className={`w-full rounded-t-lg transition-all duration-300 ${
                          isToday ? "bg-[#1B4332]" : "bg-[#52B788]"
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span
                      className={`text-[11px] font-semibold ${
                        isToday ? "text-[#1B4332] font-bold" : "text-stone-500"
                      }`}
                    >
                      {d.day}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Cột Phải (7 Cột): Thử thách Đọc sách & Hệ thống Huy hiệu */}
        <div className="lg:col-span-7 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/90 dark:border-stone-800 p-6 shadow-2xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-100 dark:border-stone-800 pb-4">
            <div>
              <span className="text-xs font-bold text-[#2D6A4F]">
                THỬ THÁCH ĐỌC SÁCH & HUY HIỆU CÁ NHÂN
              </span>
              <h3 className="font-serif font-bold text-lg text-stone-900 dark:text-stone-100">
                Các Mốc Thử Thách Văn Hóa Đọc ({completedCount}/{resolvedChallenges.length} Hoàn thành)
              </h3>
            </div>
            <span className="text-xs font-bold text-[#1B4332] tabular-nums">
              Tiến độ chung: {challengeProgress}%
            </span>
          </div>

          {/* Thanh tiến độ tổng thể */}
          <div className="w-full h-2.5 bg-stone-100 dark:bg-stone-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#1B4332] rounded-full transition-all duration-300"
              style={{ width: `${Math.max(8, challengeProgress)}%` }}
            />
          </div>

          <div className="space-y-3">
            {resolvedChallenges.map((c) => {
              const isDone = completedIds.includes(c.id) && c.current >= c.target;
              const pct = isDone
                ? 100
                : Math.min(100, Math.round((c.current / Math.max(1, c.target)) * 100));
              return (
                <div
                  key={c.id}
                  onClick={() => handleToggle(c.id)}
                  className={`p-4 rounded-xl border transition-all cursor-pointer space-y-3 ${
                    isDone
                      ? "bg-[#F2F9F5] dark:bg-emerald-950/30 border-[#B7E4C7]"
                      : "bg-[#FAFAFA] dark:bg-stone-800/60 border-stone-200/90 dark:border-stone-700 hover:border-[#2D6A4F]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          isDone
                            ? "bg-[#1B4332] text-white"
                            : "bg-white dark:bg-stone-900 border border-stone-200 text-[#1B4332]"
                        }`}
                      >
                        <Award className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-serif font-bold text-sm sm:text-base text-stone-900 dark:text-stone-100">
                            {c.title}
                          </h4>
                          {isDone && (
                            <span className="text-xs font-bold text-[#1B4332]">
                              · Đã nhận Huy hiệu
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-stone-600 dark:text-stone-300">
                          {c.description}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-xs font-bold text-[#1B4332] tabular-nums block">
                        {isDone ? c.target : c.current} / {c.target} {c.unit}
                      </span>
                      <span className="text-[11px] text-stone-400">
                        {isDone
                          ? "Hoàn thành"
                          : c.current >= c.target
                          ? "Nhấn để xác nhận"
                          : "Đang thực hiện"}
                      </span>
                    </div>
                  </div>

                  {/* Thanh tiến độ cá nhân từng thử thách */}
                  <div className="w-full h-1.5 bg-stone-200/80 dark:bg-stone-700 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#2D6A4F] rounded-full transition-all duration-300"
                      style={{ width: `${Math.max(6, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChallengesView;
