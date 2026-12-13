import React, { useEffect, useState } from "react";
import { AlertCircle, Eye, EyeOff, KeyRound, Sparkles, X } from "lucide-react";
import { ADMIN_EMAIL, STORAGE_KEY_AUTH_TOKEN } from "../../contexts/AuthContext";
import { safeSetStorageItem } from "../../utils/safeStorage";

export interface AdminPasswordTargetUser {
  id: string;
  name: string;
  email: string;
  usesDefaultPassword?: boolean;
  mustChangePassword?: boolean;
  hasLocalAuthAccount?: boolean;
}

export interface AdminPasswordUpdatedUser {
  id: string;
  uid?: string;
  name: string;
  email: string;
  role: "admin" | "reader" | "guest";
  avatar: string;
  readingStreak: number;
  isBanned: boolean;
  mustChangePassword?: boolean;
  usesDefaultPassword?: boolean;
  hasLocalAuthAccount?: boolean;
  createdAt: string;
  lastLoginAt: string;
}

export interface AdminPasswordModalProps {
  target: AdminPasswordTargetUser | null;
  currentAdminEmail?: string | null;
  getAdminHeaders: () => Promise<Record<string, string>>;
  onClose: () => void;
  onSuccess: (result: {
    message: string;
    user?: AdminPasswordUpdatedUser;
    action: "change" | "reset";
  }) => void;
}

function generateStrongPassword(length = 10): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#$";
  let result = "";
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    const randomValues = new Uint32Array(length);
    window.crypto.getRandomValues(randomValues);
    for (let i = 0; i < length; i++) {
      result += chars.charAt(randomValues[i] % chars.length);
    }
    return result;
  }
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export const AdminPasswordModal: React.FC<AdminPasswordModalProps> = ({
  target,
  currentAdminEmail,
  getAdminHeaders,
  onClose,
  onSuccess,
}) => {
  const [newPassword, setNewPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [mustChange, setMustChange] = useState<boolean>(true);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const targetId = target?.id || "";
  const targetEmail = target?.email || "";

  useEffect(() => {
    if (!target) return;
    const isSelf =
      Boolean(currentAdminEmail) &&
      String(target.email || "").trim().toLowerCase() ===
        String(currentAdminEmail || "").trim().toLowerCase();
    setNewPassword("");
    setConfirmPassword("");
    setMustChange(!isSelf);
    setShowPassword(false);
    setError(null);
  }, [targetId, targetEmail, currentAdminEmail]);

  useEffect(() => {
    if (!target) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSaving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [target, isSaving, onClose]);

  if (!target) return null;

  const cleanEmail = String(target.email || "").trim().toLowerCase();
  const isOwnerTarget = cleanEmail === ADMIN_EMAIL.toLowerCase();
  const isViewerOwner =
    String(currentAdminEmail || "").trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();
  const blockedByOwnerRule = isOwnerTarget && !isViewerOwner;
  const canManagePassword =
    !blockedByOwnerRule &&
    (target.hasLocalAuthAccount === true ||
      (cleanEmail.includes("@") && !cleanEmail.endsWith("@readplus.local")));

  const handleClose = () => {
    if (isSaving) return;
    setError(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManagePassword || isSaving) return;
    setError(null);

    if (newPassword.length < 8) {
      setError("Mật khẩu mới phải có ít nhất 8 ký tự.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Xác nhận mật khẩu mới không khớp.");
      return;
    }

    setIsSaving(true);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(target.id)}/password`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            ...headers,
          },
          body: JSON.stringify({
            newPassword,
            mustChangePassword: mustChange,
            email: target.email,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.user) {
        if (typeof data.token === "string" && data.token.split(".").length === 2) {
          safeSetStorageItem(STORAGE_KEY_AUTH_TOKEN, data.token);
        }
        const message =
          data.message || `Đã đổi mật khẩu cho ${data.user.email || target.email || target.name}.`;
        onSuccess({ message, user: data.user, action: "change" });
        onClose();
      } else {
        setError(data.error || "Không thể đổi mật khẩu.");
      }
    } catch {
      setError("Lỗi kết nối máy chủ khi đổi mật khẩu.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetToDefaultPassword = async () => {
    if (!canManagePassword || isOwnerTarget || isSaving) return;
    setError(null);
    setIsSaving(true);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch("/api/admin/users/reset-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          id: target.id,
          email: target.email,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const message =
          data.message || `Đã đặt lại mật khẩu cho ${target.email || target.name}.`;
        onSuccess({ message, user: data.user, action: "reset" });
        onClose();
      } else {
        setError(data.error || "Không thể đặt lại mật khẩu mặc định.");
      }
    } catch {
      setError("Lỗi kết nối máy chủ khi đặt lại mật khẩu.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-change-password-title"
      onClick={handleClose}
      className="fixed inset-0 z-[90] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F172A] border border-stone-200 dark:border-slate-700 shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 bg-stone-50 dark:bg-slate-800/70 border-b border-stone-200 dark:border-slate-700 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span>Quản lý mật khẩu tài khoản</span>
            </div>
            <h3
              id="admin-change-password-title"
              className="text-base font-bold text-stone-900 dark:text-white mt-0.5 truncate"
            >
              Đổi mật khẩu: {target.name}
            </h3>
            <p className="text-xs font-mono text-stone-500 dark:text-slate-400 mt-0.5 truncate">
              {target.email || `ID: ${target.id}`}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isSaving}
            aria-label="Đóng"
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-slate-200 cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {blockedByOwnerRule && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 font-semibold">
              Chỉ tài khoản Chủ sở hữu hệ thống ({ADMIN_EMAIL}) mới có quyền đổi hoặc đặt lại mật khẩu cho tài khoản này.
            </div>
          )}

          {!blockedByOwnerRule && !canManagePassword && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 font-medium">
              Hồ sơ này chưa có email đăng nhập hợp lệ (ví dụ tài khoản chỉ tạo bằng CCCD hoặc chưa đăng ký mật khẩu), nên chưa thể đặt mật khẩu lúc này.
            </div>
          )}

          {target.usesDefaultPassword && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 font-medium">
              Tài khoản này hiện đang dùng mật khẩu chung <code>readplus2026</code>. Nên đặt mật khẩu mới ngay để bảo mật.
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-stone-700 dark:text-slate-300">
                Mật khẩu mới (tối thiểu 8 ký tự)
              </label>
              <button
                type="button"
                disabled={!canManagePassword || isSaving}
                onClick={() => {
                  const generated = generateStrongPassword(10);
                  setNewPassword(generated);
                  setConfirmPassword(generated);
                  setShowPassword(true);
                }}
                className="text-[11px] font-bold text-[#1B4332] dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3 h-3" />
                <span>Tạo MK ngẫu nhiên</span>
              </button>
            </div>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                disabled={!canManagePassword || isSaving}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Nhập mật khẩu mới..."
                className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-800/80 text-xs sm:text-sm text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F] disabled:opacity-50"
              />
              <button
                type="button"
                disabled={!canManagePassword || isSaving}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 cursor-pointer disabled:opacity-50"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-stone-700 dark:text-slate-300 mb-1.5">
              Xác nhận mật khẩu mới
            </label>
            <input
              type={showPassword ? "text" : "password"}
              required
              minLength={8}
              disabled={!canManagePassword || isSaving}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Nhập lại mật khẩu mới..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-800/80 text-xs sm:text-sm text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F] disabled:opacity-50"
            />
          </div>

          <label className="flex items-start gap-2.5 text-xs text-stone-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={!canManagePassword || isSaving}
              checked={mustChange}
              onChange={(e) => setMustChange(e.target.checked)}
              className="mt-0.5 rounded border-stone-300 text-[#1B4332] focus:ring-[#2D6A4F] disabled:opacity-50"
            />
            <span>
              Yêu cầu người dùng tự đổi mật khẩu riêng ở lần đăng nhập kế tiếp
            </span>
          </label>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col gap-2 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={!canManagePassword || isSaving}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSaving ? "Đang cập nhật..." : "Lưu mật khẩu mới"}
              </button>
              <button
                type="button"
                onClick={handleClose}
                disabled={isSaving}
                className="px-4 py-2.5 rounded-xl border border-stone-200 dark:border-slate-700 text-xs font-semibold text-stone-700 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                Hủy
              </button>
            </div>

            {!isOwnerTarget && canManagePassword && (
              <button
                type="button"
                disabled={isSaving}
                onClick={handleResetToDefaultPassword}
                className="w-full py-2 px-3 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-950/60 text-amber-800 dark:text-amber-200 text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                Đặt lại về MK mặc định (readplus2026) &amp; bắt buộc đổi
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};

export default AdminPasswordModal;
