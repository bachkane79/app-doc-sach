import React, { useState, useEffect, useCallback } from "react";
import {
  Users,
  ShieldCheck,
  Ban,
  Unlock,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertCircle,
  UserCog,
  KeyRound,
  Eye,
  EyeOff,
  X,
  Sparkles,
} from "lucide-react";
import { ADMIN_EMAIL, useAuth } from "../../contexts/AuthContext";

interface ManagedUser {
  id: string;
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

interface UserManagementProps {
  getAdminHeaders: () => Promise<Record<string, string>>;
}

function generateStrongPassword(length = 10): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#$";
  let result = "";
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export const UserManagement: React.FC<UserManagementProps> = ({ getAdminHeaders }) => {
  const { user: authUser } = useAuth();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [passwordFilter, setPasswordFilter] = useState<"all" | "default_pwd" | "must_change">("all");
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [passwordModalUser, setPasswordModalUser] = useState<ManagedUser | null>(null);
  const [modalNewPassword, setModalNewPassword] = useState<string>("");
  const [modalConfirmPassword, setModalConfirmPassword] = useState<string>("");
  const [modalMustChange, setModalMustChange] = useState<boolean>(true);
  const [showModalPassword, setShowModalPassword] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSavingPassword, setIsSavingPassword] = useState<boolean>(false);

  const showFeedback = (type: "ok" | "err", text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 5000);
  };

  const fetchUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch("/api/admin/users", { headers });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.users)) {
        setUsers(data.users);
        setLoadError(null);
      } else {
        setLoadError(data.error || `Không thể tải danh sách tài khoản (HTTP ${res.status}).`);
      }
    } catch (err) {
      console.warn("Lỗi tải danh sách độc giả:", err);
      setLoadError("Lỗi kết nối máy chủ khi tải danh sách tài khoản.");
    } finally {
      setIsLoading(false);
    }
  }, [getAdminHeaders]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleToggleRole = async (user: ManagedUser) => {
    if (user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
      showFeedback("err", "Tài khoản Chủ sở hữu hệ thống luôn giữ vai trò Quản trị viên (Admin).");
      return;
    }
    const nextRole = user.role === "admin" ? "reader" : "admin";
    setProcessingId(user.id);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}/role`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ role: nextRole }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        setUsers((prev) => prev.map((u) => (u.id === user.id ? data.user : u)));
        showFeedback("ok", data.message || "Đã cập nhật vai trò thành công.");
      } else {
        showFeedback("err", data.error || "Không thể thay đổi vai trò.");
      }
    } catch (err) {
      showFeedback("err", "Lỗi kết nối máy chủ khi đổi vai trò.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleToggleBan = async (user: ManagedUser) => {
    if (user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
      showFeedback("err", "Không thể khóa tài khoản Chủ sở hữu hệ thống.");
      return;
    }
    const nextBanned = !user.isBanned;
    setProcessingId(user.id);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}/ban`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ isBanned: nextBanned }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        setUsers((prev) => prev.map((u) => (u.id === user.id ? data.user : u)));
        showFeedback("ok", data.message || "Đã cập nhật trạng thái tài khoản.");
      } else {
        showFeedback("err", data.error || "Không thể cập nhật trạng thái khóa.");
      }
    } catch (err) {
      showFeedback("err", "Lỗi kết nối máy chủ khi khóa/mở khóa tài khoản.");
    } finally {
      setProcessingId(null);
    }
  };

  const openPasswordModal = (target: ManagedUser) => {
    const isSelf =
      Boolean(authUser?.email) &&
      target.email.toLowerCase() === String(authUser?.email || "").toLowerCase();
    setPasswordModalUser(target);
    setModalNewPassword("");
    setModalConfirmPassword("");
    setModalMustChange(!isSelf);
    setShowModalPassword(false);
    setModalError(null);
  };

  const closePasswordModal = () => {
    if (isSavingPassword) return;
    setPasswordModalUser(null);
    setModalError(null);
  };

  const handleSaveUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordModalUser) return;
    setModalError(null);

    if (modalNewPassword.length < 8) {
      setModalError("Mật khẩu mới phải có ít nhất 8 ký tự.");
      return;
    }
    if (modalNewPassword !== modalConfirmPassword) {
      setModalError("Xác nhận mật khẩu mới không khớp.");
      return;
    }

    setIsSavingPassword(true);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(passwordModalUser.id)}/password`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            ...headers,
          },
          body: JSON.stringify({
            newPassword: modalNewPassword,
            mustChangePassword: modalMustChange,
            email: passwordModalUser.email,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.user) {
        setUsers((prev) =>
          prev.map((u) =>
            u.id === passwordModalUser.id ||
            u.email.toLowerCase() === passwordModalUser.email.toLowerCase()
              ? data.user
              : u
          )
        );
        setPasswordModalUser(null);
        showFeedback("ok", data.message || `Đã đổi mật khẩu cho ${passwordModalUser.email}.`);
      } else {
        setModalError(data.error || "Không thể đổi mật khẩu.");
      }
    } catch {
      setModalError("Lỗi kết nối máy chủ khi đổi mật khẩu.");
    } finally {
      setIsSavingPassword(false);
    }
  };

  const handleResetToDefaultPassword = async () => {
    if (!passwordModalUser) return;
    setModalError(null);
    setIsSavingPassword(true);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch("/api/admin/users/reset-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ email: passwordModalUser.email }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (data.user) {
          setUsers((prev) =>
            prev.map((u) =>
              u.id === passwordModalUser.id ||
              u.email.toLowerCase() === passwordModalUser.email.toLowerCase()
                ? data.user
                : u
            )
          );
        } else {
          void fetchUsers();
        }
        setPasswordModalUser(null);
        showFeedback("ok", data.message || `Đã đặt lại mật khẩu cho ${passwordModalUser.email}.`);
      } else {
        setModalError(data.error || "Không thể đặt lại mật khẩu mặc định.");
      }
    } catch {
      setModalError("Lỗi kết nối máy chủ khi đặt lại mật khẩu.");
    } finally {
      setIsSavingPassword(false);
    }
  };

  const defaultPwdCount = React.useMemo(
    () => users.filter((u) => Boolean(u.usesDefaultPassword)).length,
    [users]
  );
  const mustChangeCount = React.useMemo(
    () => users.filter((u) => Boolean(u.mustChangePassword)).length,
    [users]
  );

  const filteredUsers = React.useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return users.filter((u) => {
      if (passwordFilter === "default_pwd" && !u.usesDefaultPassword) return false;
      if (passwordFilter === "must_change" && !u.mustChangePassword) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, passwordFilter]);

  const formatDate = (iso?: string) => {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-stone-900 dark:text-white tracking-tight">
            Quản lý Độc giả (User Management)
          </h2>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-slate-400 mt-1">
            Danh sách tài khoản đã đăng ký, phân quyền Quản trị viên (Reader ↔ Admin) và khóa tài khoản vi phạm (Ban/Unban).
          </p>
        </div>
        <button
          type="button"
          onClick={fetchUsers}
          disabled={isLoading}
          className="self-start sm:self-auto px-3.5 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] hover:bg-stone-50 dark:hover:bg-slate-800 text-xs font-semibold text-stone-700 dark:text-slate-200 flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {loadError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs font-bold flex items-center justify-between gap-2 shadow-sm"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={fetchUsers}
            className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-bold flex items-center gap-2 shadow-sm ${
            feedback.type === "ok"
              ? "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-[#1B4332] dark:text-emerald-200"
              : "bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Search Bar & Password Status Filter */}
      <div className="p-4 rounded-xl bg-white dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo ID, họ tên hoặc địa chỉ email..."
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-800/70 text-xs sm:text-sm text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
            />
          </div>
          <div className="flex items-center gap-3 text-xs text-stone-500 dark:text-slate-400">
            <Users className="w-4 h-4 text-[#1B4332] dark:text-emerald-400" />
            <span>
              Hiển thị: <strong className="text-stone-900 dark:text-white">{filteredUsers.length}</strong>{" "}
              / {users.length} tài khoản
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => setPasswordFilter("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              passwordFilter === "all"
                ? "bg-[#1B4332] text-white"
                : "bg-stone-100 dark:bg-slate-800 text-stone-700 dark:text-slate-300 hover:bg-stone-200 dark:hover:bg-slate-700"
            }`}
          >
            Tất cả ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setPasswordFilter("default_pwd")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              passwordFilter === "default_pwd"
                ? "bg-rose-600 text-white"
                : defaultPwdCount > 0
                ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100"
                : "bg-stone-100 dark:bg-slate-800 text-stone-500 dark:text-slate-400"
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Còn MK readplus2026 ({defaultPwdCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setPasswordFilter("must_change")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              passwordFilter === "must_change"
                ? "bg-amber-600 text-white"
                : mustChangeCount > 0
                ? "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100"
                : "bg-stone-100 dark:bg-slate-800 text-stone-500 dark:text-slate-400"
            }`}
          >
            <AlertCircle className="w-3.5 h-3.5" />
            <span>Chờ đổi MK ({mustChangeCount})</span>
          </button>
        </div>
      </div>

      {/* Users Table */}
      <div className="rounded-xl bg-white dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-50 dark:bg-slate-800/70 border-b border-stone-200/80 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                <th className="py-3.5 px-4">ID</th>
                <th className="py-3.5 px-4">Tên độc giả</th>
                <th className="py-3.5 px-4">Email</th>
                <th className="py-3.5 px-4">Vai trò</th>
                <th className="py-3.5 px-4">Ngày tham gia</th>
                <th className="py-3.5 px-4 text-right">Hành động</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200/70 dark:divide-slate-800 text-xs sm:text-sm">
              {filteredUsers.map((u) => {
                const isOwner = u.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
                return (
                  <tr
                    key={u.id}
                    className={`transition-colors ${
                      u.isBanned
                        ? "bg-rose-50/40 dark:bg-rose-950/20"
                        : "hover:bg-stone-50/80 dark:hover:bg-slate-800/40"
                    }`}
                  >
                    <td className="py-4 px-4 align-middle font-mono text-xs text-stone-500 dark:text-slate-400">
                      {u.id}
                    </td>

                    <td className="py-4 px-4 align-middle">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={
                            u.avatar ||
                            `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(u.name)}`
                          }
                          alt={u.name}
                          className="w-8 h-8 rounded-full object-cover border border-stone-200 dark:border-slate-700 bg-stone-100 shrink-0"
                        />
                        <div>
                          <div className="font-bold text-stone-900 dark:text-white flex flex-wrap items-center gap-1.5">
                            <span>{u.name}</span>
                            {u.isBanned && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">
                                Đã khóa
                              </span>
                            )}
                            {u.usesDefaultPassword && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-700">
                                Còn MK readplus2026
                              </span>
                            )}
                            {u.mustChangePassword && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                                Chờ đổi MK
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-stone-400 dark:text-slate-500">
                            Streak: {u.readingStreak || 1} ngày
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-4 px-4 align-middle font-mono text-xs text-stone-700 dark:text-slate-300">
                      {u.email}
                    </td>

                    <td className="py-4 px-4 align-middle">
                      {u.role === "admin" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-[#1B4332] text-white dark:bg-emerald-500 dark:text-slate-950">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Admin</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-stone-100 dark:bg-slate-800 text-stone-700 dark:text-slate-300 border border-stone-200 dark:border-slate-700">
                          <span>Reader</span>
                        </span>
                      )}
                    </td>

                    <td className="py-4 px-4 align-middle text-xs text-stone-600 dark:text-slate-400 tabular-nums">
                      {formatDate(u.createdAt)}
                    </td>

                    <td className="py-4 px-4 align-middle text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={processingId === u.id}
                          onClick={() => openPasswordModal(u)}
                          className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#1B4332] dark:hover:border-emerald-400 text-xs font-bold text-stone-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                          title="Đổi hoặc đặt lại mật khẩu cho tài khoản này"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          <span>Đổi mật khẩu</span>
                        </button>

                        {isOwner ? (
                          <span className="text-xs font-bold text-[#1B4332] dark:text-emerald-400 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800">
                            Chủ sở hữu hệ thống
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={processingId === u.id}
                              onClick={() => handleToggleRole(u)}
                              className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#1B4332] dark:hover:border-emerald-400 text-xs font-bold text-stone-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                              title="Đổi vai trò giữa Reader và Admin"
                            >
                              <UserCog className="w-3.5 h-3.5 text-[#1B4332] dark:text-emerald-400" />
                              <span>
                                {u.role === "admin" ? "Chuyển thành Reader" : "Cấp quyền Admin"}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={processingId === u.id}
                              onClick={() => handleToggleBan(u)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                                u.isBanned
                                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                                  : "bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-200 dark:border-rose-800/70"
                              }`}
                            >
                              {u.isBanned ? (
                                <>
                                  <Unlock className="w-3.5 h-3.5" />
                                  <span>Mở khóa (Unban)</span>
                                </>
                              ) : (
                                <>
                                  <Ban className="w-3.5 h-3.5" />
                                  <span>Khóa tài khoản</span>
                                </>
                              )}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Đổi mật khẩu tài khoản */}
      {passwordModalUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-change-password-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F172A] border border-stone-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-stone-50 dark:bg-slate-800/70 border-b border-stone-200 dark:border-slate-700 flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Quản lý mật khẩu tài khoản</span>
                </div>
                <h3
                  id="admin-change-password-title"
                  className="text-base font-bold text-stone-900 dark:text-white mt-0.5"
                >
                  Đổi mật khẩu: {passwordModalUser.name}
                </h3>
                <p className="text-xs font-mono text-stone-500 dark:text-slate-400 mt-0.5">
                  {passwordModalUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={closePasswordModal}
                disabled={isSavingPassword}
                aria-label="Đóng"
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUserPassword} className="p-5 space-y-4">
              {passwordModalUser.usesDefaultPassword && (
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
                    onClick={() => {
                      const generated = generateStrongPassword(10);
                      setModalNewPassword(generated);
                      setModalConfirmPassword(generated);
                      setShowModalPassword(true);
                    }}
                    className="text-[11px] font-bold text-[#1B4332] dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Tạo MK ngẫu nhiên</span>
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showModalPassword ? "text" : "password"}
                    required
                    minLength={8}
                    value={modalNewPassword}
                    onChange={(e) => setModalNewPassword(e.target.value)}
                    placeholder="Nhập mật khẩu mới..."
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-800/80 text-xs sm:text-sm text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowModalPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 cursor-pointer"
                  >
                    {showModalPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 dark:text-slate-300 mb-1.5">
                  Xác nhận mật khẩu mới
                </label>
                <input
                  type={showModalPassword ? "text" : "password"}
                  required
                  minLength={8}
                  value={modalConfirmPassword}
                  onChange={(e) => setModalConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu mới..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-800/80 text-xs sm:text-sm text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
                />
              </div>

              <label className="flex items-start gap-2.5 text-xs text-stone-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={modalMustChange}
                  onChange={(e) => setModalMustChange(e.target.checked)}
                  className="mt-0.5 rounded border-stone-300 text-[#1B4332] focus:ring-[#2D6A4F]"
                />
                <span>
                  Yêu cầu người dùng tự đổi mật khẩu riêng ở lần đăng nhập kế tiếp
                </span>
              </label>

              {modalError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="flex flex-col gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={isSavingPassword}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isSavingPassword ? "Đang cập nhật..." : "Lưu mật khẩu mới"}
                  </button>
                  <button
                    type="button"
                    onClick={closePasswordModal}
                    disabled={isSavingPassword}
                    className="px-4 py-2.5 rounded-xl border border-stone-200 dark:border-slate-700 text-xs font-semibold text-stone-700 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Hủy
                  </button>
                </div>

                {passwordModalUser.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase() &&
                  passwordModalUser.hasLocalAuthAccount !== false && (
                    <button
                      type="button"
                      disabled={isSavingPassword}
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
      )}
    </div>
  );
};

export default UserManagement;
