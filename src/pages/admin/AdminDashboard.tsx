import React, { useState, useEffect } from "react";
import {
  LayoutDashboard,
  BarChart3,
  BookCheck,
  BookOpen,
  Users,
  Bell,
  ShieldCheck,
  GraduationCap,
  ArrowLeft,
} from "lucide-react";
import {
  Book,
  StudentExperimentRegistration,
  RegistrationStatus,
  CommunityPost,
  BookNomination,
  JournalEntry,
  PaperReadingSession,
  ReadingStats,
} from "../../types";
import { useAuth, ADMIN_EMAIL } from "../../contexts/AuthContext";
import { OverviewDashboard } from "./OverviewDashboard";
import { AdminReadingAnalytics } from "./AdminReadingAnalytics";
import { AdminReadingJournals } from "./AdminReadingJournals";
import { getCachedReadingJournals } from "../../services/readingJournalService";
import { ReaderAnalyticsProfile } from "../../utils/readingAnalytics";
import { ContentModeration } from "./ContentModeration";
import { UserManagement } from "./UserManagement";
import { NotificationManager } from "./NotificationManager";
import { StudentExperimentPortal } from "../../components/StudentExperimentPortal";

export type AdminModuleId =
  | "reading_analytics"
  | "reading_journals"
  | "overview"
  | "moderation"
  | "users"
  | "notifications"
  | "khkt";

interface AdminDashboardProps {
  books: Book[];
  onDeleteBook: (bookId: string) => void;
  onAddDefaultBook: (newBook: Book) => Promise<void>;
  onResetDefaultBookshelf: () => void;
  isCatalogLocked: boolean;
  onToggleCatalogLock: (locked: boolean) => Promise<void>;
  registrations: StudentExperimentRegistration[];
  myRegistration: StudentExperimentRegistration | null;
  onSubmitRegistration: (
    data: Omit<StudentExperimentRegistration, "id" | "status" | "submittedAt">
  ) => Promise<void>;
  onReviewRegistration: (
    id: string,
    status: RegistrationStatus,
    reviewNote?: string
  ) => Promise<void>;
  onDeleteRegistration: (id: string) => Promise<void>;
  onRefreshRegistrations?: () => Promise<void>;
  isSyncingRegistrations?: boolean;
  lastSyncedAt?: string | null;
  communityPosts: CommunityPost[];
  communityNominations: BookNomination[];
  onDeleteCommunityPost: (postId: string) => Promise<void>;
  onDeleteCommunityComment: (postId: string, commentId: string) => Promise<void>;
  onClearAllCommunity: () => Promise<void>;
  onReturnHome: () => void;
  journalEntries?: JournalEntry[];
  paperReadingSessions?: PaperReadingSession[];
  readingStats?: ReadingStats | null;
  readers?: ReaderAnalyticsProfile[];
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
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  books,
  onDeleteBook,
  onAddDefaultBook,
  onResetDefaultBookshelf,
  isCatalogLocked,
  onToggleCatalogLock,
  registrations,
  myRegistration,
  onSubmitRegistration,
  onReviewRegistration,
  onDeleteRegistration,
  onRefreshRegistrations,
  isSyncingRegistrations,
  lastSyncedAt,
  communityPosts,
  communityNominations,
  onDeleteCommunityPost,
  onDeleteCommunityComment,
  onClearAllCommunity,
  onReturnHome,
  journalEntries = [],
  paperReadingSessions = [],
  readingStats = null,
  readers,
  readersVersion,
  onRestoreData,
}) => {
  const { user, getAdminAuthHeaders } = useAuth();
  const [activeModule, setActiveModule] = useState<AdminModuleId>("reading_analytics");
  const [unreadJournalsCount, setUnreadJournalsCount] = useState<number>(() =>
    getCachedReadingJournals().filter((j) => !j.adminRead).length
  );

  useEffect(() => {
    const syncUnreadCount = () => {
      const items = getCachedReadingJournals();
      setUnreadJournalsCount(items.filter((j) => !j.adminRead).length);
    };
    window.addEventListener("storage", syncUnreadCount);
    return () => window.removeEventListener("storage", syncUnreadCount);
  }, []);

  const uploadedBooksCount = React.useMemo(
    () =>
      books.filter(
        (b) =>
          b.fileType === "pdf" ||
          b.fileType === "txt" ||
          b.fileType === "uploaded" ||
          b.fileType === "published" ||
          Boolean(b.isOriginalWork) ||
          Boolean(b.isExternalLink) ||
          Boolean(b.isExternalWebBook)
      ).length,
    [books]
  );

  const pendingKhktCount = React.useMemo(
    () => registrations.filter((r) => r.status === "pending").length,
    [registrations]
  );

  const navItems: Array<{
    id: AdminModuleId;
    label: string;
    subtitle: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }> = [
    {
      id: "reading_analytics",
      label: "Thống kê đọc",
      subtitle: "Biểu đồ tổng thể & Từng độc giả",
      icon: BarChart3,
    },
    {
      id: "reading_journals",
      label: "Nhật ký độc giả",
      subtitle: "Đọc & Nhận xét nhật ký học sinh",
      icon: BookOpen,
      badge: unreadJournalsCount > 0 ? unreadJournalsCount : undefined,
    },
    {
      id: "overview",
      label: "Dashboard Tổng quan",
      subtitle: "Tổng quan hệ thống & KHKT",
      icon: LayoutDashboard,
    },
    {
      id: "moderation",
      label: "Quản lý Sách Đã Tải Lên",
      subtitle: "Sách PDF công khai bởi Admin",
      icon: BookCheck,
      badge: uploadedBooksCount > 0 ? uploadedBooksCount : undefined,
    },
    {
      id: "users",
      label: "Quản lý Độc giả",
      subtitle: "Đổi mật khẩu, phân quyền & khóa",
      icon: Users,
    },
    {
      id: "notifications",
      label: "Thông báo Toàn cục AI",
      subtitle: "AI Notification Writer",
      icon: Bell,
    },
    {
      id: "khkt",
      label: "Thực nghiệm KHKT & Kho sách",
      subtitle: "Duyệt học sinh & Tủ sách gốc",
      icon: GraduationCap,
      badge: pendingKhktCount > 0 ? pendingKhktCount : undefined,
    },
  ];

  return (
    <div className="min-h-[calc(100vh-4rem)] w-full text-stone-900 dark:text-slate-100">
      <div className="w-full py-2 pb-24 md:pb-12">
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          {/* =================================================================
              LEFT SIDEBAR — SaaS Admin Navigation
             ================================================================= */}
          <aside className="w-full lg:w-64 shrink-0 rounded-xl bg-white dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-sm p-4 space-y-5 lg:sticky lg:top-20">
            {/* Admin Identity Header */}
            <div className="p-3.5 rounded-xl bg-gradient-to-br from-[#1B4332] to-[#2D6A4F] text-white space-y-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5 text-emerald-300" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-200">
                    ADMIN DASHBOARD
                  </div>
                  <div className="text-sm font-bold truncate">
                    {user?.name || "Quản trị viên"}
                  </div>
                </div>
              </div>
              <div className="text-[11px] font-mono text-emerald-100/90 truncate bg-black/20 px-2.5 py-1 rounded-lg">
                {user?.email || ADMIN_EMAIL}
              </div>
            </div>

            {/* Sidebar Modules */}
            <nav className="space-y-1.5" aria-label="Admin Sidebar">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    id={`admin-sidebar-${item.id}-btn`}
                    onClick={() => setActiveModule(item.id)}
                    className={`w-full p-3 rounded-xl text-left flex items-center justify-between gap-2.5 transition-all cursor-pointer ${
                      isActive
                        ? "bg-[#1B4332] text-white shadow-sm"
                        : "text-stone-700 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800/70"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={`w-4.5 h-4.5 shrink-0 ${
                          isActive ? "text-emerald-300" : "text-[#1B4332] dark:text-emerald-400"
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-bold truncate">
                          {item.label}
                        </div>
                        <div
                          className={`text-[11px] truncate ${
                            isActive ? "text-emerald-100/90" : "text-stone-400 dark:text-slate-500"
                          }`}
                        >
                          {item.subtitle}
                        </div>
                      </div>
                    </div>
                    {item.badge !== undefined && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                          isActive
                            ? "bg-amber-400 text-stone-950"
                            : "bg-emerald-100 dark:bg-emerald-950 text-[#1B4332] dark:text-emerald-300"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="pt-3 border-t border-stone-100 dark:border-slate-800">
              <button
                type="button"
                onClick={onReturnHome}
                className="w-full py-2.5 px-3 rounded-xl border border-stone-200 dark:border-slate-700 hover:bg-stone-50 dark:hover:bg-slate-800 text-xs font-bold text-stone-600 dark:text-slate-300 flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Quay về Không Gian Đọc</span>
              </button>
            </div>
          </aside>

          {/* =================================================================
              MAIN MODULE CONTENT PANEL
             ================================================================= */}
          <div className="flex-1 min-w-0 w-full">
            {activeModule === "reading_analytics" && (
              <AdminReadingAnalytics
                currentUserId={user?.uid}
                currentUserEmail={user?.email || ""}
                currentUserName={user?.name || ""}
                currentJournalEntries={journalEntries}
                currentPaperSessions={paperReadingSessions}
                currentReadingStats={readingStats}
                currentBooks={books}
                registrations={registrations}
                externalReaders={readers}
                readersVersion={readersVersion}
                onRestoreData={onRestoreData}
                onOpenUserManagement={() => setActiveModule("users")}
              />
            )}

            {activeModule === "reading_journals" && <AdminReadingJournals />}

            {activeModule === "overview" && (
              <OverviewDashboard
                getAdminHeaders={getAdminAuthHeaders}
                fallbackTotalBooks={books.length}
                fallbackUploadedCount={uploadedBooksCount}
                onNavigateModule={(mod) => setActiveModule(mod)}
              />
            )}

            {activeModule === "moderation" && (
              <ContentModeration
                getAdminHeaders={getAdminAuthHeaders}
                clientBooks={books}
                onDeleteBookFromSystem={onDeleteBook}
              />
            )}

            {activeModule === "users" && (
              <UserManagement getAdminHeaders={getAdminAuthHeaders} />
            )}

            {activeModule === "notifications" && (
              <NotificationManager getAdminHeaders={getAdminAuthHeaders} />
            )}

            {activeModule === "khkt" && (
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
                onDeleteBook={onDeleteBook}
                onAddDefaultBook={onAddDefaultBook}
                initialTab="admin"
                onReturnHome={onReturnHome}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
