import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useAuth } from "../contexts/AuthContext";
import {
  BookOpen,
  ShieldCheck,
  X,
  Loader2,
  AlertCircle,
  Info,
  CheckCircle2,
  Clock,
  LogOut,
  GraduationCap,
  Mail,
  Lock,
  User as UserIcon,
  Flame,
  Target,
  Eye,
  EyeOff,
  UserCheck,
  Compass,
  Check,
  Upload,
  Link2,
  KeyRound,
  Camera,
  Send,
} from "lucide-react";

export const GoogleBrandIcon: React.FC<{ className?: string }> = ({
  className = "w-5 h-5",
}) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

export const FacebookBrandIcon: React.FC<{ className?: string }> = ({
  className = "w-5 h-5",
}) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
  </svg>
);

// Bộ 8 Avatar học thuật / đọc sách đẹp mắt có sẵn
export const ACADEMIC_AVATAR_PRESETS: { url: string; label: string }[] = [
  {
    url: "https://api.dicebear.com/7.x/notionists/svg?seed=ReaderA&backgroundColor=d8f3dc",
    label: "Học giả Tri thức",
  },
  {
    url: "https://api.dicebear.com/7.x/notionists/svg?seed=ScholarB&backgroundColor=fef3c7",
    label: "Mọt sách Cổ điển",
  },
  {
    url: "https://api.dicebear.com/7.x/notionists/svg?seed=PoetC&backgroundColor=e0e7ff",
    label: "Tâm hồn Văn chương",
  },
  {
    url: "https://api.dicebear.com/7.x/notionists/svg?seed=ExplorerD&backgroundColor=fce7f3",
    label: "Nhà Khám phá KHKT",
  },
  {
    url: "https://api.dicebear.com/7.x/notionists/svg?seed=MentorE&backgroundColor=ccfbf1",
    label: "Cố vấn Học thuật",
  },
  {
    url: "https://api.dicebear.com/7.x/notionists/svg?seed=LibrarianF&backgroundColor=ede9fe",
    label: "Thủ thư Điềm tĩnh",
  },
  {
    url: "https://api.dicebear.com/7.x/notionists/svg?seed=ResearcherG&backgroundColor=ffedd5",
    label: "Nghiên cứu sinh",
  },
  {
    url: "https://api.dicebear.com/7.x/notionists/svg?seed=PhilosopherH&backgroundColor=dbeafe",
    label: "Độc giả Suy ngẫm",
  },
];

const AVATAR_PRESETS = ACADEMIC_AVATAR_PRESETS.map((item) => item.url);

/**
 * Nén ảnh từ thiết bị thành chuỗi Base64 vừa gọn (tối đa 220x220px, JPEG 0.82)
 * để lưu mượt mà vào Firestore và state người dùng.
 */
function compressImageFileToBase64(file: File, maxSize = 220): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Không thể đọc tệp ảnh từ thiết bị."));
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          let width = img.width || maxSize;
          let height = img.height || maxSize;
          if (width > height) {
            if (width > maxSize) {
              height = Math.round((height * maxSize) / width);
              width = maxSize;
            }
          } else {
            if (height > maxSize) {
              width = Math.round((width * maxSize) / height);
              height = maxSize;
            }
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(dataUrl);
            return;
          }
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL("image/jpeg", 0.82);
          resolve(compressed);
        } catch {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export interface AuthCardProps {
  onSuccess?: () => void;
  onOpenAdminPanel?: () => void;
  onOpenStudentPortal?: () => void;
  showCloseButton?: boolean;
  onClose?: () => void;
}

export const LoginCard: React.FC<AuthCardProps> = ({
  onSuccess,
  onOpenAdminPanel,
  onOpenStudentPortal,
  showCloseButton = false,
  onClose,
}) => {
  const {
    user,
    isAuthenticated,
    isAdmin,
    isAuthProcessing,
    authError,
    authNotice,
    studentApprovalState,
    login,
    register,
    loginAsGuest,
    updateProfile,
    changePassword,
    sendPasswordReset,
    handleGoogleLogin,
    handleFacebookLogin,
    completeOAuthFallbackLogin,
    signOut,
    clearAuthMessages,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<"login" | "register" | "profile">("login");

  // Login Form State
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Forgot Password State (at Login Screen)
  const [isForgotPasswordOpen, setIsForgotPasswordOpen] = useState(false);
  const [resetEmailInput, setResetEmailInput] = useState("");
  const [resetStatusMsg, setResetStatusMsg] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Register Form State
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regAvatar, setRegAvatar] = useState(AVATAR_PRESETS[0]);

  // Profile Edit State (Modal "Hồ sơ cá nhân & Cài đặt tài khoản")
  const [profileName, setProfileName] = useState(user?.name || "");
  const [profileGoal, setProfileGoal] = useState<number>(user?.dailyReadingGoalMinutes || 25);
  const [profileTheme, setProfileTheme] = useState<"light" | "dark" | "sepia">(
    user?.preferredTheme || "light"
  );
  const [profileAvatar, setProfileAvatar] = useState<string>(user?.avatar || AVATAR_PRESETS[0]);
  const [avatarUrlInput, setAvatarUrlInput] = useState<string>("");
  const [showUrlInputBox, setShowUrlInputBox] = useState<boolean>(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileSaveMsg, setProfileSaveMsg] = useState<string | null>(null);
  const avatarFileInputRef = useRef<HTMLInputElement>(null);

  // Change Password State (in Profile & Account Settings Modal)
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Luồng xác thực Google thay thế cho giao thức file:// (Electron / APK local)
  const [isGoogleFallbackOpen, setIsGoogleFallbackOpen] = useState(false);
  const [googleFallbackEmail, setGoogleFallbackEmail] = useState("");
  const [googleFallbackName, setGoogleFallbackName] = useState("");

  useEffect(() => {
    if (user) {
      setProfileName(user.name || "");
      setProfileGoal(user.dailyReadingGoalMinutes || 25);
      setProfileTheme(user.preferredTheme || "light");
      setProfileAvatar(user.avatar || AVATAR_PRESETS[0]);
    }
  }, [user]);

  useEffect(() => {
    const handleOpenGoogleFallback = () => {
      setIsGoogleFallbackOpen(true);
    };
    window.addEventListener("readplus:open-google-fallback", handleOpenGoogleFallback);
    return () => {
      window.removeEventListener("readplus:open-google-fallback", handleOpenGoogleFallback);
    };
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthMessages();
    setResetStatusMsg(null);
    const res = await login(loginEmail, loginPassword);
    if (res.success) {
      onSuccess?.();
    }
  };

  // Xử lý bấm nút "Quên mật khẩu?" ở màn hình Đăng nhập
  const handleForgotPasswordClick = async () => {
    clearAuthMessages();
    setResetStatusMsg(null);
    const targetEmail = (resetEmailInput || loginEmail).trim();

    if (!isForgotPasswordOpen) {
      setIsForgotPasswordOpen(true);
      setResetEmailInput(loginEmail);
    }

    if (targetEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      const res = await sendPasswordReset(targetEmail);
      if (res.success) {
        setResetStatusMsg({
          type: "success",
          text:
            res.message ||
            `Đã gửi email khôi phục mật khẩu tới ${targetEmail}. Vui lòng kiểm tra hộp thư của bạn.`,
        });
      } else if (res.error) {
        setResetStatusMsg({
          type: "error",
          text: res.error,
        });
      }
    } else {
      setResetStatusMsg({
        type: "error",
        text: "Vui lòng nhập địa chỉ email của bạn bên dưới để nhận liên kết khôi phục mật khẩu.",
      });
    }
  };

  const handleSendResetEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthMessages();
    setResetStatusMsg(null);
    const targetEmail = (resetEmailInput || loginEmail).trim();
    const res = await sendPasswordReset(targetEmail);
    if (res.success) {
      setResetStatusMsg({
        type: "success",
        text:
          res.message ||
          `Đã gửi email khôi phục mật khẩu tới ${targetEmail}. Vui lòng kiểm tra hộp thư của bạn.`,
      });
    } else if (res.error) {
      setResetStatusMsg({
        type: "error",
        text: res.error,
      });
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthMessages();
    const res = await register({
      name: regName,
      email: regEmail,
      password: regPassword,
      avatar: regAvatar,
    });
    if (res.success) {
      onSuccess?.();
    }
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const base64Avatar = await compressImageFileToBase64(file, 220);
      setProfileAvatar(base64Avatar);
      setProfileSaveMsg("Đã tải ảnh lên. Bấm 'Lưu hồ sơ' để cập nhật.");
    } catch {
      setProfileSaveMsg("Không thể đọc tệp ảnh này. Vui lòng thử ảnh khác.");
    } finally {
      if (avatarFileInputRef.current) {
        avatarFileInputRef.current.value = "";
      }
    }
  };

  const handleApplyAvatarUrl = () => {
    const trimmed = avatarUrlInput.trim();
    if (!trimmed) return;
    setProfileAvatar(trimmed);
    setShowUrlInputBox(false);
    setAvatarUrlInput("");
    setProfileSaveMsg("Đã áp dụng link ảnh URL. Bấm 'Lưu hồ sơ' để hoàn tất.");
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthMessages();
    setProfileSaveMsg(null);
    const res = await updateProfile({
      name: profileName,
      dailyReadingGoalMinutes: profileGoal,
      preferredTheme: profileTheme,
      avatar: profileAvatar,
    });
    if (res.success) {
      setProfileSaved(true);
      setProfileSaveMsg(
        "Đã cập nhật Ảnh đại diện & Tên hiển thị đồng bộ lên Firebase Auth và Firestore!"
      );
      window.setTimeout(() => {
        setProfileSaved(false);
      }, 4000);
    } else if (res.error) {
      setProfileSaveMsg(res.error);
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthMessages();
    setPasswordFeedback(null);

    if (!currentPassword) {
      setPasswordFeedback({
        type: "error",
        text: "Vui lòng nhập mật khẩu hiện tại.",
      });
      return;
    }

    if (newPassword.length < 6) {
      setPasswordFeedback({
        type: "error",
        text: "Mật khẩu mới phải có ít nhất 6 ký tự.",
      });
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setPasswordFeedback({
        type: "error",
        text: "Xác nhận mật khẩu mới không khớp. Vui lòng kiểm tra lại.",
      });
      return;
    }

    const res = await changePassword(currentPassword, newPassword);
    if (res.success) {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordFeedback({
        type: "success",
        text:
          res.message ||
          "Đã đổi mật khẩu thành công! Mật khẩu mới đã được cập nhật an toàn.",
      });
    } else {
      setPasswordFeedback({
        type: "error",
        text: res.error || "Không thể đổi mật khẩu. Vui lòng kiểm tra lại mật khẩu hiện tại.",
      });
    }
  };

  const handleGoogleFallbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await completeOAuthFallbackLogin({
      email: googleFallbackEmail,
      displayName: googleFallbackName || googleFallbackEmail.split("@")[0] || "Độc giả Google",
      provider: "google",
    });
    if (ok) {
      setIsGoogleFallbackOpen(false);
      onSuccess?.();
    }
  };

  const handleQuickGuest = () => {
    clearAuthMessages();
    loginAsGuest();
    onSuccess?.();
  };

  const roleBadgeLabel =
    user?.role === "admin"
      ? "Quản trị viên"
      : user?.role === "guest"
      ? "Khách (Guest)"
      : "Độc giả";

  return (
    <div
      style={{ fontFamily: "'Plus Jakarta Sans', 'Inter', sans-serif" }}
      className="relative w-full max-w-xl mx-auto rounded-3xl backdrop-blur-xl bg-white/95 dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-2xl overflow-hidden transition-all text-stone-900 dark:text-slate-100"
    >
      {/* Top Accent Bar */}
      <div className="h-2 w-full bg-gradient-to-r from-[#143d29] via-[#1B4332] to-amber-600" />

      {showCloseButton && onClose && (
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 z-10 p-2 rounded-full text-stone-400 hover:text-stone-700 dark:hover:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          aria-label="Đóng cửa sổ"
        >
          <X className="w-5 h-5" />
        </button>
      )}

      <div className="p-6 sm:p-7 space-y-5 max-h-[88vh] overflow-y-auto">
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-[#143d29] text-white flex items-center justify-center mx-auto shadow-md">
            <BookOpen className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <span className="text-[11px] font-bold tracking-wider uppercase text-[#2D6A4F] dark:text-emerald-400">
              {isAuthenticated
                ? "HỒ SƠ CÁ NHÂN & CÀI ĐẶT TÀI KHOẢN"
                : "READ+ KHÔNG GIAN ĐỌC · HỆ THỐNG TÀI KHOẢN"}
            </span>
            <h2 className="font-serif font-bold text-xl sm:text-2xl text-stone-900 dark:text-white leading-tight">
              {isAuthenticated
                ? "Hồ sơ cá nhân & Cài đặt tài khoản"
                : "Chào mừng đến Không Gian Đọc READ+"}
            </h2>
            <p className="text-xs text-stone-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
              {isAuthenticated
                ? `Xin chào ${user?.name || "Độc giả"}! Quản lý ảnh đại diện, tên hiển thị, mật khẩu và mục tiêu đọc sách đồng bộ trên mọi thiết bị.`
                : "Đồng bộ tủ sách cá nhân, tiến độ đọc, nhật ký suy ngẫm và phân quyền quản trị trên mọi thiết bị."}
            </p>
          </div>
        </div>

        {/* Status / Error / Notice Banners */}
        <AnimatePresence mode="wait">
          {authNotice && (
            <motion.div
              key="notice"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="p-3 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-[#1B4332] dark:text-emerald-200 text-xs font-medium flex items-start gap-2"
            >
              <Info className="w-4 h-4 text-[#2D6A4F] dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>{authNotice}</span>
            </motion.div>
          )}

          {authError && (
            <motion.div
              key="error"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="p-3 rounded-xl bg-rose-50/90 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200 text-xs font-medium flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ===================================================================
            CASE 1: ĐÃ ĐĂNG NHẬP — MODAL "HỒ SƠ CÁ NHÂN & CÀI ĐẶT TÀI KHOẢN"
           =================================================================== */}
        {isAuthenticated && user ? (
          <div className="space-y-4">
            {/* User Summary Card */}
            <div className="p-4 rounded-2xl bg-[#F2F9F5] dark:bg-slate-800/90 border border-[#74C69D]/60 dark:border-emerald-700/50 space-y-3">
              <div className="flex items-center gap-3.5">
                {profileAvatar || user.avatar ? (
                  <img
                    src={profileAvatar || user.avatar || ""}
                    alt={profileName || user.name}
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-full object-cover border-2 border-[#1B4332] dark:border-emerald-400 bg-white shrink-0 shadow-xs"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-[#1B4332] text-white font-bold text-lg flex items-center justify-center shrink-0">
                    {(profileName || user.name).slice(0, 1).toUpperCase()}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm sm:text-base text-stone-900 dark:text-white truncate">
                      {user.name}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                        user.role === "admin"
                          ? "bg-[#1B4332] text-white dark:bg-emerald-500 dark:text-slate-950"
                          : user.role === "guest"
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300"
                          : "bg-emerald-100 text-[#1B4332] dark:bg-emerald-900/50 dark:text-emerald-300"
                      }`}
                    >
                      {roleBadgeLabel}
                    </span>
                  </div>
                  <div className="text-xs font-mono text-stone-600 dark:text-slate-300 truncate mt-0.5">
                    {user.email || "Phiên đọc Khách (Guest)"}
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-stone-500 dark:text-slate-400 mt-1">
                    <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                      <Flame className="w-3.5 h-3.5" />
                      Streak: {user.readingStreak || 1} ngày
                    </span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1">
                      <Target className="w-3.5 h-3.5 text-[#2D6A4F] dark:text-emerald-400" />
                      Mục tiêu: {user.dailyReadingGoalMinutes || 25} phút/ngày
                    </span>
                  </div>
                </div>
              </div>

              {/* Role Details & Quick Actions */}
              {isAdmin ? (
                <div className="p-3 rounded-xl bg-[#1B4332] text-white text-xs space-y-2">
                  <div className="flex items-center gap-2 font-bold">
                    <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
                    <span>Đã kích hoạt quyền Quản trị viên (Admin)</span>
                  </div>
                  <p className="text-emerald-100 leading-relaxed text-[11px]">
                    Bạn có toàn quyền duyệt học sinh thực nghiệm KHKT, kiểm duyệt bài viết Cộng đồng và quản lý Tủ sách mặc định.
                  </p>
                  {onOpenAdminPanel && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose?.();
                        onOpenAdminPanel();
                      }}
                      className="w-full py-2 px-3 rounded-lg bg-white text-[#1B4332] font-bold text-xs flex items-center justify-center gap-1.5 hover:bg-emerald-50 transition-colors cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>Mở Bảng Quản Trị (Admin Panel) ngay</span>
                    </button>
                  )}
                </div>
              ) : studentApprovalState === "approved" ? (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[#1B4332] dark:text-emerald-200 text-xs flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#2D6A4F] dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">Độc giả & Học sinh thực nghiệm đã duyệt</div>
                    <p className="text-stone-600 dark:text-slate-300 text-[11px] mt-0.5">
                      Không gian đọc cá nhân, tiến độ đọc và quyền thảo luận Cộng đồng đã sẵn sàng.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs space-y-2">
                  <div className="flex items-center gap-2 font-bold">
                    <Clock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                    <span>Không gian Độc giả cá nhân đang hoạt động</span>
                  </div>
                  {onOpenStudentPortal && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose?.();
                        onOpenStudentPortal();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#1B4332] text-white font-bold text-xs inline-flex items-center gap-1.5 hover:bg-[#2D6A4F] transition-colors cursor-pointer"
                    >
                      <GraduationCap className="w-3.5 h-3.5" />
                      <span>Mở Phiếu Đăng ký Thực nghiệm KHKT</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* ===============================================================
                PHẦN 1: ĐỔI ẢNH ĐẠI DIỆN (AVATAR) & TÊN HIỂN THỊ
               =============================================================== */}
            <form
              onSubmit={handleProfileSave}
              className="p-4 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200/80 dark:border-slate-700/80 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-stone-800 dark:text-slate-100 flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-[#2D6A4F] dark:text-emerald-400" />
                  <span>1. Đổi Ảnh đại diện (Avatar) & Tên hiển thị</span>
                </span>
                {profileSaved && (
                  <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" /> Đã lưu đồng bộ
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-slate-300 mb-1">
                    Tên hiển thị
                  </label>
                  <input
                    type="text"
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    required
                    placeholder="Nhập tên hiển thị..."
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 dark:text-slate-300 mb-1">
                    Mục tiêu đọc / ngày (phút)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={240}
                    value={profileGoal}
                    onChange={(e) => setProfileGoal(Number(e.target.value) || 20)}
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#1B4332] dark:text-emerald-400 focus:outline-none focus:border-[#2D6A4F]"
                  />
                </div>
              </div>

              {/* Bộ 8 Avatar học thuật / đọc sách đẹp mắt */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-[11px] font-semibold text-stone-600 dark:text-slate-300">
                    Chọn nhanh từ 8 Avatar học thuật / đọc sách:
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={avatarFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleAvatarFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => avatarFileInputRef.current?.click()}
                      className="px-2.5 py-1 rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-[#1B4332] text-[11px] font-semibold text-stone-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5 text-[#1B4332] dark:text-emerald-400" />
                      <span>Tải ảnh từ thiết bị</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowUrlInputBox((prev) => !prev)}
                      className="px-2.5 py-1 rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-[#1B4332] text-[11px] font-semibold text-stone-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5 text-[#1B4332] dark:text-emerald-400" />
                      <span>Nhập link URL</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 pt-0.5">
                  {ACADEMIC_AVATAR_PRESETS.map((item, idx) => {
                    const isSelected = profileAvatar === item.url;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setProfileAvatar(item.url);
                          setProfileSaveMsg(null);
                        }}
                        title={item.label}
                        className={`group flex flex-col items-center gap-1 p-1 rounded-xl border transition-all cursor-pointer ${
                          isSelected
                            ? "border-[#1B4332] dark:border-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/40 scale-105 shadow-xs"
                            : "border-transparent hover:border-stone-200 dark:hover:border-slate-700 opacity-80 hover:opacity-100"
                        }`}
                      >
                        <img
                          src={item.url}
                          alt={item.label}
                          className="w-9 h-9 rounded-full object-cover bg-white border border-stone-200/80 dark:border-slate-700"
                        />
                        <span className="text-[9px] font-medium text-stone-600 dark:text-slate-400 truncate max-w-full">
                          {item.label.split(" ")[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Ô nhập link ảnh URL */}
                {showUrlInputBox && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="url"
                      value={avatarUrlInput}
                      onChange={(e) => setAvatarUrlInput(e.target.value)}
                      placeholder="Dán đường dẫn ảnh (https://...) vào đây..."
                      className="flex-1 px-3 py-1.5 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
                    />
                    <button
                      type="button"
                      onClick={handleApplyAvatarUrl}
                      className="px-3 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
                    >
                      Áp dụng
                    </button>
                  </div>
                )}
              </div>

              {profileSaveMsg && (
                <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-[11px] font-semibold text-[#1B4332] dark:text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{profileSaveMsg}</span>
                </div>
              )}

              <div className="flex items-center justify-end pt-1">
                <button
                  type="submit"
                  disabled={Boolean(isAuthProcessing)}
                  className="px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5 shadow-xs"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isAuthProcessing === "email" ? "Đang lưu..." : "Lưu hồ sơ"}</span>
                </button>
              </div>
            </form>

            {/* ===============================================================
                PHẦN 2: ĐỔI MẬT KHẨU (EmailAuthProvider + reauthenticateWithCredential + updatePassword)
               =============================================================== */}
            {user.role !== "guest" && (
              <form
                onSubmit={handleChangePasswordSubmit}
                className="p-4 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200/80 dark:border-slate-700/80 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-stone-800 dark:text-slate-100 flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-[#2D6A4F] dark:text-emerald-400" />
                    <span>2. Đổi Mật khẩu bảo mật</span>
                  </span>
                  <span className="text-[10px] font-medium text-stone-500 dark:text-slate-400">
                    Xác thực lại qua Firebase Auth
                  </span>
                </div>

                <div className="space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-600 dark:text-slate-300 mb-1">
                      Mật khẩu hiện tại
                    </label>
                    <div className="relative">
                      <Lock className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showCurrentPassword ? "text" : "password"}
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Nhập mật khẩu hiện tại..."
                        className="w-full pl-9 pr-9 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 cursor-pointer"
                      >
                        {showCurrentPassword ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 dark:text-slate-300 mb-1">
                        Mật khẩu mới
                      </label>
                      <div className="relative">
                        <Lock className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type={showNewPassword ? "text" : "password"}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Từ 6 ký tự trở lên..."
                          className="w-full pl-9 pr-9 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword((prev) => !prev)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 cursor-pointer"
                        >
                          {showNewPassword ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 dark:text-slate-300 mb-1">
                        Xác nhận mật khẩu mới
                      </label>
                      <div className="relative">
                        <Lock className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type={showNewPassword ? "text" : "password"}
                          value={confirmNewPassword}
                          onChange={(e) => setConfirmNewPassword(e.target.value)}
                          placeholder="Nhập lại mật khẩu mới..."
                          className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {passwordFeedback && (
                  <div
                    className={`p-2.5 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 ${
                      passwordFeedback.type === "success"
                        ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-[#1B4332] dark:text-emerald-300"
                        : "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300"
                    }`}
                  >
                    {passwordFeedback.type === "success" ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{passwordFeedback.text}</span>
                  </div>
                )}

                <div className="flex items-center justify-end">
                  <button
                    type="submit"
                    disabled={Boolean(isAuthProcessing)}
                    className="px-4 py-2 rounded-xl bg-stone-800 dark:bg-emerald-700 hover:bg-[#1B4332] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>
                      {isAuthProcessing === "email" ? "Đang cập nhật..." : "Đổi mật khẩu"}
                    </span>
                  </button>
                </div>
              </form>
            )}

            <div className="flex items-center justify-between gap-3 pt-1">
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                >
                  Tiếp tục đọc sách
                </button>
              )}
              <button
                type="button"
                onClick={() => signOut()}
                className="py-2.5 px-4 rounded-xl border border-rose-200 dark:border-rose-800/80 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </div>
        ) : (
          /* ===================================================================
              CASE 2: CHƯA ĐĂNG NHẬP — TABS "ĐĂNG NHẬP" & "ĐĂNG KÝ" + KHÁCH
             =================================================================== */
          <div className="space-y-4">
            {/* Smooth Animated Tab Switcher */}
            <div className="grid grid-cols-2 p-1 rounded-2xl bg-stone-100 dark:bg-slate-800/90 border border-stone-200/70 dark:border-slate-700/70 relative">
              <button
                type="button"
                id="auth-tab-login-btn"
                onClick={() => {
                  clearAuthMessages();
                  setResetStatusMsg(null);
                  setActiveTab("login");
                }}
                className={`relative z-10 py-2.5 text-xs sm:text-sm font-bold rounded-xl transition-colors cursor-pointer ${
                  activeTab === "login"
                    ? "text-white"
                    : "text-stone-600 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white"
                }`}
              >
                {activeTab === "login" && (
                  <motion.div
                    layoutId="authActiveTabBg"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-[#1B4332] shadow-sm -z-10"
                  />
                )}
                <span>Đăng nhập</span>
              </button>

              <button
                type="button"
                id="auth-tab-register-btn"
                onClick={() => {
                  clearAuthMessages();
                  setResetStatusMsg(null);
                  setActiveTab("register");
                }}
                className={`relative z-10 py-2.5 text-xs sm:text-sm font-bold rounded-xl transition-colors cursor-pointer ${
                  activeTab === "register"
                    ? "text-white"
                    : "text-stone-600 dark:text-slate-300 hover:text-stone-900 dark:hover:text-white"
                }`}
              >
                {activeTab === "register" && (
                  <motion.div
                    layoutId="authActiveTabBg"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-[#1B4332] shadow-sm -z-10"
                  />
                )}
                <span>Đăng ký tài khoản</span>
              </button>
            </div>

            {/* Animated Forms: Login vs Register */}
            <AnimatePresence mode="wait">
              {activeTab === "login" ? (
                <motion.div
                  key="login-form-wrapper"
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 12 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-3"
                >
                  <form onSubmit={handleLoginSubmit} className="space-y-3.5">
                    <div>
                      <label className="block text-xs font-bold text-stone-700 dark:text-slate-300 mb-1.5">
                        Tên đăng nhập hoặc Địa chỉ Email
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          value={loginEmail}
                          onChange={(e) => {
                            setLoginEmail(e.target.value);
                            if (isForgotPasswordOpen) {
                              setResetEmailInput(e.target.value);
                            }
                          }}
                          placeholder="Nhập email hoặc tên đăng nhập (vd: admin2, sang_admin)..."
                          className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-800/80 text-xs sm:text-sm text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-stone-700 dark:text-slate-300 mb-1.5">
                        Mật khẩu
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type={showPassword ? "text" : "password"}
                          required
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="Nhập mật khẩu..."
                          className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-800/80 text-xs sm:text-sm text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>

                      {/* Nút "Quên mật khẩu?" ngay dưới ô nhập mật khẩu */}
                      <div className="flex items-center justify-end mt-1.5">
                        <button
                          type="button"
                          id="forgot-password-btn"
                          onClick={handleForgotPasswordClick}
                          className="text-xs font-semibold text-[#1B4332] dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          Quên mật khẩu?
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      id="submit-login-btn"
                      disabled={Boolean(isAuthProcessing)}
                      className="w-full py-3 px-4 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer disabled:opacity-60"
                    >
                      {isAuthProcessing === "email" ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Đang xác thực...</span>
                        </>
                      ) : (
                        <span>Đăng nhập vào Không Gian Đọc</span>
                      )}
                    </button>
                  </form>

                  {/* Khung khôi phục mật khẩu qua sendPasswordResetEmail(auth, email) */}
                  {isForgotPasswordOpen && (
                    <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-slate-800/80 border border-emerald-200 dark:border-slate-700 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#1B4332] dark:text-emerald-300 flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Khôi phục mật khẩu qua Email</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setIsForgotPasswordOpen(false);
                            setResetStatusMsg(null);
                          }}
                          className="text-[11px] text-stone-500 hover:text-stone-800 dark:hover:text-white cursor-pointer"
                        >
                          Đóng
                        </button>
                      </div>
                      <form onSubmit={handleSendResetEmailSubmit} className="flex items-center gap-2">
                        <input
                          type="email"
                          required
                          value={resetEmailInput}
                          onChange={(e) => setResetEmailInput(e.target.value)}
                          placeholder="Nhập email cần đặt lại mật khẩu..."
                          className="flex-1 px-3 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
                        />
                        <button
                          type="submit"
                          disabled={Boolean(isAuthProcessing)}
                          className="px-3.5 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Gửi email</span>
                        </button>
                      </form>
                      {resetStatusMsg && (
                        <p
                          className={`text-[11px] font-medium leading-relaxed ${
                            resetStatusMsg.type === "success"
                              ? "text-[#1B4332] dark:text-emerald-300"
                              : "text-rose-600 dark:text-rose-300"
                          }`}
                        >
                          {resetStatusMsg.text}
                        </p>
                      )}
                    </div>
                  )}
                </motion.div>
              ) : (
                <motion.form
                  key="register-form"
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -12 }}
                  transition={{ duration: 0.18 }}
                  onSubmit={handleRegisterSubmit}
                  className="space-y-3.5"
                >
                  <div>
                    <label className="block text-xs font-bold text-stone-700 dark:text-slate-300 mb-1">
                      Họ và tên độc giả
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="Ví dụ: Nguyễn Minh Anh"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-800/80 text-xs sm:text-sm text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-stone-700 dark:text-slate-300 mb-1">
                      Địa chỉ Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="email@domain.com"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-800/80 text-xs sm:text-sm text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-stone-700 dark:text-slate-300 mb-1">
                      Mật khẩu (tối thiểu 6 ký tự)
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={6}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Tạo mật khẩu an toàn..."
                        className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-800/80 text-xs sm:text-sm text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:hover:text-slate-200 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Avatar Picker (8 Academic Avatars) */}
                  <div>
                    <label className="block text-[11px] font-bold text-stone-600 dark:text-slate-300 mb-1.5">
                      Chọn ảnh đại diện học thuật yêu thích
                    </label>
                    <div className="grid grid-cols-8 gap-1.5">
                      {ACADEMIC_AVATAR_PRESETS.map((av, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setRegAvatar(av.url)}
                          title={av.label}
                          className={`w-9 h-9 rounded-full overflow-hidden border-2 transition-all cursor-pointer mx-auto ${
                            regAvatar === av.url
                              ? "border-[#1B4332] dark:border-emerald-400 scale-110 shadow-sm"
                              : "border-stone-200 dark:border-slate-700 opacity-70 hover:opacity-100"
                          }`}
                        >
                          <img src={av.url} alt={av.label} className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    id="submit-register-btn"
                    disabled={Boolean(isAuthProcessing)}
                    className="w-full py-3 px-4 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer disabled:opacity-60"
                  >
                    {isAuthProcessing === "email" ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Đang khởi tạo tài khoản...</span>
                      </>
                    ) : (
                      <span>Tạo tài khoản Độc giả mới</span>
                    )}
                  </button>
                </motion.form>
              )}
            </AnimatePresence>

            {/* Luồng xác thực Google thay thế mượt mà khi chạy trên giao thức file:// (Electron / APK local) */}
            {isGoogleFallbackOpen && (
              <form
                onSubmit={handleGoogleFallbackSubmit}
                className="p-3.5 rounded-2xl bg-sky-50/80 dark:bg-slate-800/90 border border-sky-200 dark:border-sky-800/60 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-stone-800 dark:text-white flex items-center gap-1.5">
                    <GoogleBrandIcon className="w-4 h-4" />
                    <span>Kết nối tài khoản Google nhanh</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsGoogleFallbackOpen(false)}
                    className="text-[11px] text-stone-500 hover:text-stone-800 cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="email"
                    required
                    value={googleFallbackEmail}
                    onChange={(e) => setGoogleFallbackEmail(e.target.value)}
                    placeholder="Nhập Gmail của bạn (vd: ten@gmail.com)..."
                    className="px-3 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
                  />
                  <input
                    type="text"
                    value={googleFallbackName}
                    onChange={(e) => setGoogleFallbackName(e.target.value)}
                    placeholder="Tên hiển thị Google..."
                    className="px-3 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2 px-3 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold cursor-pointer"
                >
                  Tiếp tục với tài khoản Google này
                </button>
              </form>
            )}

            {/* 1-Click Guest Mode & OAuth Options */}
            <div className="pt-2 border-t border-stone-200/80 dark:border-slate-800 space-y-2.5">
              <button
                type="button"
                id="continue-as-guest-btn"
                onClick={handleQuickGuest}
                className="w-full py-2.5 px-4 rounded-xl border border-stone-300 dark:border-slate-700 bg-stone-50 dark:bg-slate-800/70 hover:bg-stone-100 dark:hover:bg-slate-800 text-stone-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Compass className="w-4 h-4 text-amber-600" />
                <span>Tiếp tục với tư cách Khách (Guest) — Đọc sách ngay</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={Boolean(isAuthProcessing)}
                  onClick={async () => {
                    const ok = await handleGoogleLogin();
                    if (ok) onSuccess?.();
                  }}
                  className="py-2 px-3 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-stone-50 dark:hover:bg-slate-700 text-xs font-semibold text-stone-700 dark:text-slate-200 flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <GoogleBrandIcon className="w-4 h-4" />
                  <span>Google</span>
                </button>
                <button
                  type="button"
                  disabled={Boolean(isAuthProcessing)}
                  onClick={async () => {
                    const ok = await handleFacebookLogin();
                    if (ok) onSuccess?.();
                  }}
                  className="py-2 px-3 rounded-xl bg-[#1877F2] hover:bg-[#166FE5] text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <FacebookBrandIcon className="w-4 h-4" />
                  <span>Facebook</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAdminPanel?: () => void;
  onOpenStudentPortal?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onOpenAdminPanel,
  onOpenStudentPortal,
}) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/65 backdrop-blur-sm overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Hồ sơ cá nhân & Cài đặt tài khoản READ+"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ type: "spring", stiffness: 360, damping: 30 }}
            className="w-full max-w-xl my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <LoginCard
              showCloseButton={true}
              onClose={onClose}
              onSuccess={onClose}
              onOpenAdminPanel={onOpenAdminPanel}
              onOpenStudentPortal={onOpenStudentPortal}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export const LoginModal = AuthModal;
export default AuthModal;

