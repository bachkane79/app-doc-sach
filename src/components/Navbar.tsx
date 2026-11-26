import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  BookOpen,
  Sparkles,
  Bookmark,
  Share2,
  Upload,
  Feather,
  Globe,
  ShieldCheck,
  LogIn,
  LogOut,
  Palette,
  BookMarked,
  Check,
  Sliders,
  Home,
  User,
  QrCode,
  MessageSquare,
  GraduationCap,
  Bell,
  Info,
  AlertTriangle,
  AlertOctagon,
  BarChart3,
} from "lucide-react";
import { useAuth, ADMIN_EMAIL, isEmailSystemAdmin } from "../contexts/AuthContext";
import {
  AccentColorId,
  THEME_COLOR_PRESETS,
  applyAccentColorToDOM,
} from "./AppearanceSettings";
import { RegistrationStatus } from "../types";

export interface ActiveGlobalNotification {
  id: string;
  title: string;
  content: string;
  category: "Info" | "Warning" | "Urgent";
  isActive: boolean;
  createdAt: string;
}

export type NavTab =
  | "library"
  | "default_library"
  | "finder"
  | "companion"
  | "journal"
  | "progress"
  | "share"
  | "challenges"
  | "community"
  | "publish"
  | "admin"
  | "khkt";

interface NavbarProps {
  readingStreak?: number;
  currentTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenUpload: () => void;
  onOpenQrScanner?: () => void;
  onOpenOnlineLibrary?: () => void;
  onOpenAppearance?: () => void;
  onQuickSearch?: () => void;
  accentColor?: AccentColorId;
  customAccentHex?: string;
  onSelectAccentColor?: (color: AccentColorId, customHex?: string) => void;
  isAiConfigured: boolean;
  activeBookTitle?: string;
  onBackToReader?: () => void;
  pendingRegistrationsCount?: number;
  studentStatus?: RegistrationStatus | null;
  onOpenKhktPortal?: (subTab?: "student" | "admin") => void;
  onOpenExternalWebReader?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  readingStreak,
  currentTab,
  onSelectTab,
  onOpenUpload,
  onOpenQrScanner,
  onOpenOnlineLibrary,
  onOpenAppearance,
  onQuickSearch,
  accentColor = "emerald",
  customAccentHex = "#1E5E3A",
  onSelectAccentColor,
  activeBookTitle,
  onBackToReader,
  pendingRegistrationsCount = 0,
  onOpenKhktPortal,
  onOpenExternalWebReader,
}) => {
  const {
    user,
    currentUser,
    isAuthenticated,
    isAdmin,
    authStatusBanner,
    studentApprovalState,
    loginAsGuest,
    openLoginModal,
    signOut,
  } = useAuth();

  // Mục Quản trị xuất hiện khi đăng nhập bằng email Chủ nhân, Admin thứ 2, hoặc role === 'admin'
  const isAuthorizedAdmin = Boolean(
    user &&
      (user.email?.toLowerCase().trim() === ADMIN_EMAIL.toLowerCase() ||
        isEmailSystemAdmin(user.email) ||
        user.role === "admin" ||
        isAdmin)
  );

  const roleLabel =
    isAuthorizedAdmin || user?.role === "admin"
      ? "QUẢN TRỊ VIÊN"
      : user?.role === "guest"
      ? "KHÁCH"
      : "ĐỘC GIẢ";

  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isThemePopoverOpen, setIsThemePopoverOpen] = useState(false);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [activeNotifications, setActiveNotifications] = useState<ActiveGlobalNotification[]>([]);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const themePopoverRef = useRef<HTMLDivElement>(null);
  const notificationPopoverRef = useRef<HTMLDivElement>(null);

  const fetchActiveNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications/active");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.notifications)) {
          setActiveNotifications(data.notifications);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    fetchActiveNotifications();
    const handleRefresh = () => {
      fetchActiveNotifications();
    };
    window.addEventListener("readplus:notifications-updated", handleRefresh);
    return () => {
      window.removeEventListener("readplus:notifications-updated", handleRefresh);
    };
  }, [fetchActiveNotifications]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setIsProfileMenuOpen(false);
      }
      if (themePopoverRef.current && !themePopoverRef.current.contains(event.target as Node)) {
        setIsThemePopoverOpen(false);
      }
      if (
        notificationPopoverRef.current &&
        !notificationPopoverRef.current.contains(event.target as Node)
      ) {
        setIsNotificationOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (onQuickSearch) {
          onQuickSearch();
        } else {
          const searchInput = document.querySelector<HTMLInputElement>(
            'input[placeholder*="Tìm"], input[type="search"]'
          );
          if (searchInput) {
            searchInput.focus();
            searchInput.scrollIntoView({ behavior: "smooth", block: "center" });
          } else {
            onSelectTab("finder");
          }
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onQuickSearch, onSelectTab]);

  const handleQuickColorChange = (colorId: AccentColorId, hex?: string) => {
    const targetHex = hex || customAccentHex;
    applyAccentColorToDOM(colorId, targetHex);
    onSelectAccentColor?.(colorId, targetHex);
  };

  const isPersonalTabActive = [
    "challenges",
    "publish",
    "share",
    "finder",
    "khkt",
  ].includes(currentTab);

  return (
    <>
      {/* =====================================================================
          1. TOP HEADER (3-PART FLEXBOX LAYOUT - KHÔNG TRÀN / ĐÈ NÚT KHI LÀ ADMIN)
             - Cụm 1 (Trái): Logo & Tên ứng dụng (flex-shrink-0)
             - Cụm 2 (Giữa): Danh sách các tab điều hướng (flex-1 min-w-0 flex items-center justify-center gap-1 sm:gap-2 overflow-x-auto no-scrollbar)
             - Cụm 3 (Phải): Nút "Tải sách PDF", Chuông thông báo, Chế độ Sáng/Tối, User/Admin badge & Avatar (flex-shrink-0 flex items-center gap-2 sm:gap-3)
         ===================================================================== */}
      <header
        style={{ fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif" }}
        className="sticky top-0 z-40 bg-[#1E5E3A] md:bg-white/95 md:dark:bg-[#0F172A]/95 text-white md:text-slate-900 md:dark:text-slate-100 rounded-b-3xl md:rounded-none shadow-md md:shadow-xs md:backdrop-blur-md md:border-b md:border-slate-200/80 md:dark:border-slate-800 transition-all duration-200"
      >
        <div className="max-w-7xl mx-auto px-2.5 sm:px-4 lg:px-6">
          <div className="flex items-center justify-between py-2.5 md:py-0 md:h-16 gap-1.5 lg:gap-3">
            {/* ===============================================================
                CỤM BÊN TRÁI: Logo & Tên ứng dụng (shrink-0)
               =============================================================== */}
            <div className="shrink-0 flex items-center">
              <button
                type="button"
                onClick={() => onSelectTab("library")}
                className="flex items-center gap-2 text-left group cursor-pointer focus:outline-none min-h-[40px] shrink-0"
                id="brand-logo-btn"
              >
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-2xl bg-white/15 md:bg-[#1E5E3A] text-white flex items-center justify-center shadow-xs transition-transform duration-200 group-hover:scale-105 shrink-0 border border-white/20 md:border-transparent">
                  <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div className="shrink-0">
                  <div className="flex items-center gap-1 whitespace-nowrap">
                    <span className="font-extrabold text-base sm:text-lg tracking-tight text-white md:text-[#1E5E3A] md:dark:text-emerald-400">
                      READ<span className="text-emerald-300 md:text-[#2E7D4E]">+</span>
                    </span>
                  </div>
                  <p className="md:hidden text-[10px] text-emerald-100/95 truncate max-w-[180px] leading-tight">
                    Mỗi ngày một trang sách, thêm một chân trời
                  </p>
                </div>
              </button>
            </div>

            {/* ===============================================================
                CỤM Ở GIỮA: Danh sách các tab điều hướng (Desktop)
                Tuyệt đối không dùng overflow-hidden hay justify-center trực tiếp
                trên flex container có overflow-x-auto để không bao giờ cắt chữ đầu
                của "Tủ sách" hay "Nhật ký đọc"
               =============================================================== */}
            <nav
              aria-label="Điều hướng chính"
              className="hidden md:flex flex-1 min-w-0 items-center overflow-x-auto no-scrollbar px-1"
            >
              <div className="flex items-center gap-1 lg:gap-1.5 mx-auto shrink-0">
                <button
                  type="button"
                  onClick={() => onSelectTab("library")}
                  id="nav-library-btn"
                  className={`min-h-[34px] px-2.5 py-1.5 rounded-xl text-xs lg:text-[13px] font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                    currentTab === "library"
                      ? "bg-[#1E5E3A] text-white shadow-xs"
                      : "text-slate-700 dark:text-slate-300 hover:text-[#1E5E3A] hover:bg-emerald-50/80 dark:hover:bg-slate-800"
                  }`}
                >
                  Trang chủ
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTab("default_library")}
                  id="nav-default-library-btn"
                  className={`min-h-[34px] px-2.5 py-1.5 rounded-xl text-xs lg:text-[13px] font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                    currentTab === "default_library"
                      ? "bg-[#1E5E3A] text-white shadow-xs"
                      : "text-slate-700 dark:text-slate-300 hover:text-[#1E5E3A] hover:bg-emerald-50/80 dark:hover:bg-slate-800"
                  }`}
                >
                  Tủ sách
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTab("journal")}
                  id="nav-journal-btn"
                  className={`min-h-[34px] px-2.5 py-1.5 rounded-xl text-xs lg:text-[13px] font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                    currentTab === "journal"
                      ? "bg-[#1E5E3A] text-white shadow-xs"
                      : "text-slate-700 dark:text-slate-300 hover:text-[#1E5E3A] hover:bg-emerald-50/80 dark:hover:bg-slate-800"
                  }`}
                >
                  Nhật ký đọc
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTab("progress")}
                  id="nav-progress-btn"
                  className={`min-h-[34px] px-2.5 py-1.5 rounded-xl text-xs lg:text-[13px] font-bold flex items-center gap-1 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                    currentTab === "progress"
                      ? "bg-[#1E5E3A] text-white shadow-xs"
                      : "text-slate-700 dark:text-slate-300 hover:text-[#1E5E3A] hover:bg-emerald-50/80 dark:hover:bg-slate-800"
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                  <span>Tiến trình đọc</span>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTab("community")}
                  id="nav-community-btn"
                  className={`min-h-[34px] px-2.5 py-1.5 rounded-xl text-xs lg:text-[13px] font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                    currentTab === "community"
                      ? "bg-[#1E5E3A] text-white shadow-xs"
                      : "text-slate-700 dark:text-slate-300 hover:text-[#1E5E3A] hover:bg-emerald-50/80 dark:hover:bg-slate-800"
                  }`}
                >
                  Cộng đồng
                </button>

                {onOpenQrScanner && (
                  <button
                    type="button"
                    onClick={onOpenQrScanner}
                    id="header-qr-scanner-btn"
                    className="min-h-[34px] px-2.5 py-1.5 rounded-xl text-xs lg:text-[13px] font-bold text-slate-700 dark:text-slate-300 hover:text-[#1E5E3A] hover:bg-emerald-50/80 dark:hover:bg-slate-800 flex items-center gap-1 transition-all cursor-pointer shrink-0 whitespace-nowrap"
                    title="Quét mã QR Sách để mở thẳng Trang thảo luận Cộng đồng"
                  >
                    <QrCode className="w-3.5 h-3.5 text-[#1E5E3A] dark:text-emerald-400 shrink-0" />
                    <span>Quét QR</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onSelectTab("challenges")}
                  id="nav-challenges-btn"
                  className={`min-h-[34px] px-2.5 py-1.5 rounded-xl text-xs lg:text-[13px] font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                    isPersonalTabActive
                      ? "bg-[#1E5E3A] text-white shadow-xs"
                      : "text-slate-700 dark:text-slate-300 hover:text-[#1E5E3A] hover:bg-emerald-50/80 dark:hover:bg-slate-800"
                  }`}
                >
                  Cá nhân
                </button>

                {/* Mục "Quản trị" chỉ xuất hiện khi người dùng đăng nhập bằng email Chủ nhân / Admin */}
                {isAuthorizedAdmin && (
                  <button
                    type="button"
                    onClick={() => onSelectTab("admin")}
                    id="nav-admin-btn"
                    className={`min-h-[34px] px-2.5 py-1.5 rounded-xl text-xs lg:text-[13px] font-bold flex items-center gap-1 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                      currentTab === "admin"
                        ? "bg-[#1E5E3A] text-white shadow-xs"
                        : "text-[#1E5E3A] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100"
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Quản trị</span>
                    {pendingRegistrationsCount > 0 && (
                      <span className="px-1.5 py-0.5 text-[10px] font-extrabold rounded-md bg-amber-500 text-white tabular-nums">
                        {pendingRegistrationsCount}
                      </span>
                    )}
                  </button>
                )}
              </div>
            </nav>

            {/* ===============================================================
                CỤM BÊN PHẢI: Nút "Đọc tiếp", "Tải sách PDF", Chuông, Giao diện & User/Admin
                Thu gọn nhẹ kích thước để nhường tối đa không gian cho các tab giữa
               =============================================================== */}
            <div className="shrink-0 flex items-center gap-1.5 sm:gap-2">
              {activeBookTitle && onBackToReader && (
                <button
                  type="button"
                  onClick={onBackToReader}
                  id="return-to-reader-btn"
                  className="hidden 2xl:flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-xl bg-white/15 md:bg-emerald-50 md:dark:bg-slate-800 border border-white/20 md:border-emerald-200 md:dark:border-slate-700 text-white md:text-[#1E5E3A] md:dark:text-emerald-300 transition-all cursor-pointer whitespace-nowrap shrink-0"
                  title={`Tiếp tục đọc "${activeBookTitle}"`}
                >
                  <BookOpen className="w-3 h-3 shrink-0" />
                  <span>Đọc tiếp</span>
                </button>
              )}

              {/* Upload Book Trigger (Chỉ hiển thị cho Admin) */}
              {isAuthorizedAdmin && (
                <button
                  type="button"
                  onClick={onOpenUpload}
                  id="upload-book-btn"
                  className="hidden sm:flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-xl bg-white/15 md:bg-[#1E5E3A] hover:bg-white/25 md:hover:bg-[#2E7D4E] text-white font-semibold shadow-xs transition-all cursor-pointer whitespace-nowrap shrink-0"
                  title="Thêm sách File PDF hoặc Link web ngoài vào thư viện chung (Quyền Admin)"
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>Thêm sách PDF / Link</span>
                </button>
              )}

              {/* Global Notification Bell Popover */}
              <div className="relative flex-shrink-0" ref={notificationPopoverRef}>
                <button
                  type="button"
                  onClick={() => {
                    const nextOpen = !isNotificationOpen;
                    setIsNotificationOpen(nextOpen);
                    if (nextOpen) {
                      fetchActiveNotifications();
                    }
                  }}
                  id="header-notification-bell-btn"
                  className="relative min-w-[40px] min-h-[40px] p-2 rounded-full md:rounded-xl border border-white/20 md:border-slate-200 md:dark:border-slate-700 bg-white/10 md:bg-white md:dark:bg-slate-800 text-white md:text-slate-700 md:dark:text-slate-200 hover:bg-white/20 md:hover:border-[#1E5E3A] transition-all cursor-pointer flex items-center justify-center flex-shrink-0"
                  title="Thông báo từ Ban quản trị READ+"
                  aria-label="Thông báo"
                >
                  <Bell className="w-5 h-5 md:w-4 md:h-4 text-white md:text-[#1E5E3A] md:dark:text-emerald-400" />
                  {activeNotifications.length > 0 && (
                    <span className="absolute top-0.5 right-0.5 md:-top-1 md:-right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums shadow-xs">
                      {activeNotifications.length}
                    </span>
                  )}
                </button>

                {isNotificationOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 shadow-xl z-50 overflow-hidden text-slate-900 dark:text-slate-100">
                    <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/80 dark:bg-slate-900/70">
                      <div className="flex items-center gap-2">
                        <Bell className="w-4 h-4 text-[#1E5E3A] dark:text-emerald-400" />
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          Thông báo Không Gian Đọc
                        </span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-[#1E5E3A] dark:text-emerald-300 text-[10px] font-bold">
                        {activeNotifications.length} đang hiện
                      </span>
                    </div>

                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {activeNotifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                          Hiện chưa có thông báo mới nào từ Ban quản trị.
                        </div>
                      ) : (
                        activeNotifications.map((item) => {
                          const badge =
                            item.category === "Urgent"
                              ? {
                                  label: "Khẩn cấp",
                                  cls: "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
                                  Icon: AlertOctagon,
                                }
                              : item.category === "Warning"
                              ? {
                                  label: "Lưu ý",
                                  cls: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
                                  Icon: AlertTriangle,
                                }
                              : {
                                  label: "Thông tin",
                                  cls: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300",
                                  Icon: Info,
                                };
                          const BadgeIcon = badge.Icon;
                          return (
                            <div
                              key={item.id}
                              className="p-3.5 hover:bg-slate-50/80 dark:hover:bg-slate-900/50 transition-colors space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${badge.cls}`}
                                >
                                  <BadgeIcon className="w-3 h-3" />
                                  {badge.label}
                                </span>
                                <span className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums">
                                  {new Date(item.createdAt).toLocaleDateString("vi-VN")}
                                </span>
                              </div>
                              <p className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                                {item.title}
                              </p>
                              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                                {item.content}
                              </p>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Theme Customizer / Chế độ Sáng-Tối (Desktop) */}
              <div className="hidden sm:block relative flex-shrink-0" ref={themePopoverRef}>
                <button
                  type="button"
                  onClick={() => {
                    if (window.innerWidth < 768 && onOpenAppearance) {
                      onOpenAppearance();
                    } else {
                      setIsThemePopoverOpen((prev) => !prev);
                    }
                  }}
                  id="header-theme-customizer-btn"
                  className="min-w-[40px] min-h-[40px] p-2 rounded-xl border border-white/20 md:border-slate-200 md:dark:border-slate-700 bg-white/10 md:bg-white md:dark:bg-slate-800 text-white md:text-slate-600 md:dark:text-slate-300 hover:border-[#1E5E3A] transition-colors cursor-pointer flex items-center justify-center flex-shrink-0"
                  title="Tùy biến giao diện & Màu chủ đạo"
                >
                  <Palette className="w-4 h-4 text-white md:text-[#1E5E3A] md:dark:text-emerald-400" />
                </button>

                {isThemePopoverOpen && (
                  <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 shadow-xl p-4 z-50 space-y-3 text-slate-900 dark:text-slate-100">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        Hệ màu Không Gian Đọc
                      </span>
                      <span className="text-[11px] text-slate-400">Tự động lưu</span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {THEME_COLOR_PRESETS.map((preset) => {
                        const isSelected = accentColor === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            id={`quick-color-${preset.id}-btn`}
                            onClick={() => handleQuickColorChange(preset.id, preset.primaryHex)}
                            className={`p-2 rounded-lg border text-left flex items-center gap-2 transition-colors cursor-pointer ${
                              isSelected
                                ? "border-[#1E5E3A] bg-emerald-50/70 dark:bg-slate-800 font-semibold"
                                : "border-slate-200/80 dark:border-slate-800 hover:bg-slate-50"
                            }`}
                          >
                            <span
                              className="w-4 h-4 rounded-full shrink-0 flex items-center justify-center text-white"
                              style={{ backgroundColor: preset.primaryHex }}
                            >
                              {isSelected && <Check className="w-2.5 h-2.5 text-white" />}
                            </span>
                            <span className="text-[11px] text-slate-800 dark:text-slate-200 truncate">
                              {preset.name.replace(" (Mặc định)", "")}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {onOpenAppearance && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsThemePopoverOpen(false);
                          onOpenAppearance();
                        }}
                        className="w-full py-2 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-[#1E5E3A] hover:text-white text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        <span>Tùy chỉnh kiểu chữ & chế độ Sáng/Tối</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Desktop User / Admin Badge (Thu gọn nhẹ để nhường chỗ cho các tab menu giữa) */}
              {isAuthenticated && user && (
                <button
                  type="button"
                  onClick={() => openLoginModal()}
                  id="header-account-badge-btn"
                  className={`hidden xl:flex items-center gap-1.5 px-2 py-1 rounded-xl border text-[11px] transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    isAuthorizedAdmin
                      ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-[#1E5E3A] dark:text-emerald-200"
                      : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
                  }`}
                  title="Xem hồ sơ cá nhân & tùy chỉnh tài khoản"
                >
                  <span className="max-w-[105px] truncate font-bold">{user.name}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 font-semibold rounded-md whitespace-nowrap shrink-0 ${
                      isAuthorizedAdmin
                        ? "bg-[#1E5E3A] text-white"
                        : user.role === "guest"
                        ? "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200"
                        : "bg-emerald-100 text-[#1E5E3A] dark:bg-emerald-900/50 dark:text-emerald-200"
                    }`}
                  >
                    {roleLabel}
                  </span>
                </button>
              )}

              {/* Circular Profile Avatar Button — Mở thẳng Modal "Hồ sơ cá nhân & Cài đặt tài khoản" */}
              <div className="relative flex-shrink-0" ref={profileMenuRef}>
                <button
                  type="button"
                  onClick={() => openLoginModal()}
                  id="header-profile-menu-btn"
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center p-1 rounded-full border-2 border-white/40 md:border-slate-200 md:dark:border-slate-700 hover:border-white md:hover:border-[#1E5E3A] transition-all cursor-pointer flex-shrink-0"
                  title="Hồ sơ cá nhân & Cài đặt tài khoản"
                  aria-label="Hồ sơ cá nhân & Cài đặt tài khoản"
                >
                  {user?.avatar || currentUser?.photoURL ? (
                    <img
                      src={user?.avatar || currentUser?.photoURL || ""}
                      alt={user?.name || currentUser?.displayName || "Avatar"}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-full object-cover bg-white"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-white md:bg-[#1E5E3A] text-[#1E5E3A] md:text-white flex items-center justify-center text-xs font-extrabold shadow-xs">
                      {user?.name
                        ? user.name.slice(0, 1).toUpperCase()
                        : currentUser?.email
                        ? currentUser.email.slice(0, 1).toUpperCase()
                        : <User className="w-4 h-4" />}
                    </div>
                  )}
                </button>

                {isProfileMenuOpen && (
                  <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-800 shadow-xl py-2 z-50 text-slate-900 dark:text-slate-100">
                    <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900 dark:text-slate-100 max-w-[140px] truncate">
                          {user?.name || currentUser?.displayName || "Khách (Chưa đăng nhập)"}
                        </p>
                        {user && (
                          <span
                            className={`text-xs px-2 py-0.5 font-medium rounded-full shrink-0 ${
                              isAuthorizedAdmin
                                ? "bg-[#1E5E3A] text-white"
                                : user.role === "guest"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-[#1E5E3A]"
                            }`}
                          >
                            {roleLabel}
                          </span>
                        )}
                      </div>
                      {user?.email && (
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                          {user.email}
                        </p>
                      )}
                      <p className="text-[11px] font-semibold text-[#1E5E3A] dark:text-emerald-400 pt-0.5">
                        {isAuthorizedAdmin
                          ? "Quản trị viên hệ thống (Toàn quyền)"
                          : user
                          ? studentApprovalState === "approved"
                            ? "Độc giả & Học sinh thực nghiệm đã duyệt"
                            : `Chuỗi đọc sách: ${readingStreak ?? user.readingStreak ?? 0} ngày liên tiếp`
                          : "Đăng nhập để đồng bộ tủ sách cá nhân"}
                      </p>
                    </div>

                    <div className="py-1">
                      {isAuthorizedAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsProfileMenuOpen(false);
                            onSelectTab("admin");
                          }}
                          className="w-full px-4 py-2.5 text-left text-xs font-bold text-[#1E5E3A] dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-slate-800 flex items-center justify-between cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5">
                            <ShieldCheck className="w-4 h-4 text-[#1E5E3A] dark:text-emerald-400" />
                            <span>Bảng điều khiển Quản trị (Admin)</span>
                          </span>
                          {pendingRegistrationsCount > 0 && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-[#1E5E3A] text-white">
                              {pendingRegistrationsCount}
                            </span>
                          )}
                        </button>
                      )}

                      {onOpenKhktPortal && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsProfileMenuOpen(false);
                            onOpenKhktPortal("student");
                          }}
                          className="w-full px-4 py-2.5 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                        >
                          <GraduationCap className="w-4 h-4 text-[#1E5E3A] dark:text-emerald-400" />
                          <span>Hồ sơ Học sinh Thực nghiệm KHKT</span>
                        </button>
                      )}

                      {isAuthorizedAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsProfileMenuOpen(false);
                            onOpenUpload();
                          }}
                          className="w-full px-4 py-2.5 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                        >
                          <Upload className="w-4 h-4 text-[#2E7D4E]" />
                          <span>Tải sách mới lên (PDF/TXT/DOCX)</span>
                        </button>
                      )}

                      {onOpenQrScanner && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsProfileMenuOpen(false);
                            onOpenQrScanner();
                          }}
                          className="w-full px-4 py-2.5 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                        >
                          <QrCode className="w-4 h-4 text-[#1E5E3A] dark:text-emerald-400" />
                          <span>Quét mã QR Sách</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onSelectTab("finder");
                        }}
                        className="w-full px-4 py-2.5 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Sparkles className="w-4 h-4 text-amber-600" />
                        <span>Trợ lý AI Gợi ý sách</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onSelectTab("publish");
                        }}
                        className="w-full px-4 py-2.5 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Feather className="w-4 h-4 text-[#1E5E3A]" />
                        <span>Sáng tác & Xuất bản</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onSelectTab("share");
                        }}
                        className="w-full px-4 py-2.5 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Share2 className="w-4 h-4 text-[#2E7D4E]" />
                        <span>Thẻ chia sẻ trích dẫn</span>
                      </button>

                      {onOpenOnlineLibrary && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsProfileMenuOpen(false);
                            onOpenOnlineLibrary();
                          }}
                          className="w-full px-4 py-2.5 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                        >
                          <Globe className="w-4 h-4 text-sky-600" />
                          <span>Kho sách số trực tuyến hợp pháp</span>
                        </button>
                      )}

                      {onOpenAppearance && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsProfileMenuOpen(false);
                            onOpenAppearance();
                          }}
                          className="w-full px-4 py-2.5 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                        >
                          <Palette className="w-4 h-4 text-purple-600" />
                          <span>Giao diện Sáng / Tối & Cỡ chữ</span>
                        </button>
                      )}
                    </div>

                    <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                      {isAuthenticated && user ? (
                        <div className="space-y-1 py-1">
                          <button
                            type="button"
                            onClick={() => {
                              setIsProfileMenuOpen(false);
                              openLoginModal();
                            }}
                            className="w-full px-4 py-2 text-left text-xs font-semibold text-[#1E5E3A] dark:text-emerald-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                          >
                            <User className="w-4 h-4" />
                            <span>Hồ sơ cá nhân & Cài đặt tài khoản</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsProfileMenuOpen(false);
                              signOut();
                            }}
                            className="w-full px-4 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2.5 cursor-pointer"
                          >
                            <LogOut className="w-4 h-4" />
                            <span className="truncate">Đăng xuất ({user.name})</span>
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-1 py-1">
                          <button
                            type="button"
                            onClick={() => {
                              setIsProfileMenuOpen(false);
                              openLoginModal();
                            }}
                            className="w-full px-4 py-2.5 text-left text-xs font-bold text-[#1E5E3A] dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                          >
                            <LogIn className="w-4 h-4" />
                            <span>Đăng nhập / Đăng ký tài khoản</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsProfileMenuOpen(false);
                              loginAsGuest();
                            }}
                            className="w-full px-4 py-2 text-left text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                          >
                            <User className="w-4 h-4" />
                            <span>Tiếp tục với tư cách Khách (Guest)</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Thanh thông báo trạng thái xác thực trên Desktop */}
        {currentUser && authStatusBanner && (
          <div
            className={`hidden md:block border-t px-4 py-1.5 text-xs font-semibold transition-colors ${
              isAuthorizedAdmin
                ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-[#1E5E3A] dark:text-emerald-200"
                : studentApprovalState === "approved"
                ? "bg-emerald-50/90 border-emerald-200 text-emerald-900"
                : "bg-amber-50/95 border-amber-200 text-amber-900"
            }`}
          >
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{authStatusBanner}</span>
              </div>
              {isAuthorizedAdmin && (
                <button
                  type="button"
                  onClick={() => onSelectTab("admin")}
                  className="px-2.5 py-0.5 rounded-lg bg-[#1E5E3A] hover:bg-[#2E7D4E] text-white text-[11px] font-bold cursor-pointer whitespace-nowrap flex-shrink-0"
                >
                  Mở Bảng Quản Trị ngay
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* =====================================================================
          2. BOTTOM TAB NAVIGATION (DÀNH CHO DI ĐỘNG: md:hidden)
             - Cố định dưới cùng (fixed bottom-0)
             - 5 nút chuẩn: Trang chủ, Tủ sách, Nhật ký đọc, Cộng đồng, Cá nhân
               (+ Quản trị nếu đăng nhập bằng email Admin)
         ===================================================================== */}
      <nav
        aria-label="Thanh điều hướng di động"
        style={{ fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif" }}
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md border-t border-slate-200/90 dark:border-slate-800 pb-safe-bottom shadow-[0_-4px_20px_rgba(0,0,0,0.06)]"
      >
        <div
          className={`max-w-md mx-auto grid ${
            isAuthorizedAdmin ? "grid-cols-6" : "grid-cols-5"
          } h-16 px-1`}
        >
          {/* 1. Trang chủ */}
          <button
            type="button"
            id="bottom-nav-home-btn"
            onClick={() => onSelectTab("library")}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
              currentTab === "library"
                ? "text-[#1E5E3A] dark:text-emerald-400 font-bold"
                : "text-slate-400 dark:text-slate-500 hover:text-slate-700"
            }`}
          >
            <Home className="w-5 h-5 stroke-[2]" />
            <span className="text-[10px] leading-none">Trang chủ</span>
            {currentTab === "library" && (
              <span className="w-1.5 h-1.5 rounded-full bg-[#1E5E3A] dark:bg-emerald-400 mt-0.5" />
            )}
          </button>

          {/* 2. Tủ sách */}
          <button
            type="button"
            id="bottom-nav-library-btn"
            onClick={() => onSelectTab("default_library")}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
              currentTab === "default_library"
                ? "text-[#1E5E3A] dark:text-emerald-400 font-bold"
                : "text-slate-400 dark:text-slate-500 hover:text-slate-700"
            }`}
          >
            <BookMarked className="w-5 h-5 stroke-[2]" />
            <span className="text-[10px] leading-none">Tủ sách</span>
            {currentTab === "default_library" && (
              <span className="w-1.5 h-1.5 rounded-full bg-[#1E5E3A] dark:bg-emerald-400 mt-0.5" />
            )}
          </button>

          {/* 3. Nhật ký đọc */}
          <button
            type="button"
            id="bottom-nav-journal-btn"
            onClick={() => onSelectTab("journal")}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
              currentTab === "journal"
                ? "text-[#1E5E3A] dark:text-emerald-400 font-bold"
                : "text-slate-400 dark:text-slate-500 hover:text-slate-700"
            }`}
          >
            <Bookmark className="w-5 h-5 stroke-[2]" />
            <span className="text-[10px] leading-none">Nhật ký</span>
            {currentTab === "journal" && (
              <span className="w-1.5 h-1.5 rounded-full bg-[#1E5E3A] dark:bg-emerald-400 mt-0.5" />
            )}
          </button>

          {/* 4. Tiến trình đọc */}
          <button
            type="button"
            id="bottom-nav-progress-btn"
            onClick={() => onSelectTab("progress")}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
              currentTab === "progress"
                ? "text-[#1E5E3A] dark:text-emerald-400 font-bold"
                : "text-slate-400 dark:text-slate-500 hover:text-slate-700"
            }`}
          >
            <BarChart3 className="w-5 h-5 stroke-[2]" />
            <span className="text-[10px] leading-none">Tiến trình</span>
            {currentTab === "progress" && (
              <span className="w-1.5 h-1.5 rounded-full bg-[#1E5E3A] dark:bg-emerald-400 mt-0.5" />
            )}
          </button>

          {/* 5. Cá nhân */}
          <button
            type="button"
            id="bottom-nav-profile-btn"
            onClick={() => onSelectTab("challenges")}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
              isPersonalTabActive
                ? "text-[#1E5E3A] dark:text-emerald-400 font-bold"
                : "text-slate-400 dark:text-slate-500 hover:text-slate-700"
            }`}
          >
            <User className="w-5 h-5 stroke-[2]" />
            <span className="text-[10px] leading-none">Cá nhân</span>
            {isPersonalTabActive && (
              <span className="w-1.5 h-1.5 rounded-full bg-[#1E5E3A] dark:bg-emerald-400 mt-0.5" />
            )}
          </button>

          {/* 6. Quản trị (Chỉ xuất hiện khi đăng nhập bằng email Chủ nhân / Admin) */}
          {isAuthorizedAdmin && (
            <button
              type="button"
              id="bottom-nav-admin-btn"
              onClick={() => onSelectTab("admin")}
              className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                currentTab === "admin"
                  ? "text-[#1E5E3A] dark:text-emerald-400 font-bold"
                  : "text-slate-400 dark:text-slate-500 hover:text-slate-700"
              }`}
            >
              <ShieldCheck className="w-5 h-5 stroke-[2]" />
              <span className="text-[10px] leading-none">Quản trị</span>
              {currentTab === "admin" && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#1E5E3A] dark:bg-emerald-400 mt-0.5" />
              )}
            </button>
          )}
        </div>
      </nav>
    </>
  );
};

export default Navbar;
