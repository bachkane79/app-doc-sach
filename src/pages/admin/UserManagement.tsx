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
} from "lucide-react";
import { ADMIN_EMAIL, useAuth } from "../../contexts/AuthContext";
import {
  AdminPasswordModal,
  AdminPasswordUpdatedUser,
} from "../../components/admin/AdminPasswordModal";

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

  const isViewerOwner =
    String(authUser?.email || "").trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();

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
    const cleanEmail = String(user.email || "").trim().toLowerCase();
    if (cleanEmail === ADMIN_EMAIL.toLowerCase()) {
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
    const cleanEmail = String(user.email || "").trim().toLowerCase();
    if (cleanEmail === ADMIN_EMAIL.toLowerCase()) {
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

  const handlePasswordModalSuccess = (result: {
    message: string;
    user?: AdminPasswordUpdatedUser;
  }) => {
    const targetSnapshot = passwordModalUser;
    if (result.user) {
      const updatedUser = result.user;
      const updatedEmail = String(updatedUser.email || "").trim().toLowerCase();
      setUsers((prev) => {
        let matched = false;
        const next = prev.map((u) => {
          const uEmail = String(u.email || "").trim().toLowerCase();
          if (
            u.id === updatedUser.id ||
            (targetSnapshot && u.id === targetSnapshot.id) ||
            (updatedEmail && uEmail === updatedEmail)
          ) {
            matched = true;
            return { ...u, ...updatedUser };
          }
          return u;
        });
        return matched ? next : prev;
      });
    } else {
      void fetchUsers();
    }
    showFeedback("ok", result.message);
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
      const safeName = String(u.name || "").toLowerCase();
      const safeEmail = String(u.email || "").toLowerCase();
      const safeId = String(u.id || "").toLowerCase();
      return (
        safeName.includes(q) ||
        safeEmail.includes(q) ||
        safeId.includes(q)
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
            Danh sách tài khoản đã đăng ký, đổi hoặc đặt lại mật khẩu, phân quyền (Reader ↔ Admin) và khóa tài khoản (Ban/Unban).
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

      {/* Users List / Table */}
      <div className="rounded-xl bg-white dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
        {isLoading && users.length === 0 ? (
          <div className="p-10 text-center text-xs sm:text-sm font-semibold text-stone-500 dark:text-slate-400">
            Đang tải danh sách tài khoản...
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-10 text-center text-xs sm:text-sm font-semibold text-stone-500 dark:text-slate-400">
            {loadError
              ? "Chưa thể tải danh sách tài khoản. Vui lòng bấm Thử lại ở trên."
              : "Không tìm thấy tài khoản nào khớp với bộ lọc hiện tại."}
          </div>
        ) : (
          <>
            {/* Mobile / Tablet Card View */}
            <div className="md:hidden divide-y divide-stone-200/70 dark:divide-slate-800">
              {filteredUsers.map((u) => {
                const isOwner =
                  String(u.email || "").trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();
                const canChangePassword = !isOwner || isViewerOwner;
                return (
                  <div
                    key={u.id}
                    className={`p-4 space-y-3 ${
                      u.isBanned
                        ? "bg-rose-50/40 dark:bg-rose-950/20"
                        : "hover:bg-stone-50/60 dark:hover:bg-slate-800/30"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <img
                        src={
                          u.avatar ||
                          `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(u.name || "reader")}`
                        }
                        alt={u.name}
                        className="w-10 h-10 rounded-full object-cover border border-stone-200 dark:border-slate-700 bg-stone-100 shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm text-stone-900 dark:text-white break-words">
                            {u.name}
                          </span>
                          {u.role === "admin" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#1B4332] text-white dark:bg-emerald-500 dark:text-slate-950">
                              <ShieldCheck className="w-3 h-3" />
                              <span>Admin</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-100 dark:bg-slate-800 text-stone-700 dark:text-slate-300 border border-stone-200 dark:border-slate-700">
                              Reader
                            </span>
                          )}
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
                        <div className="text-xs font-mono text-stone-600 dark:text-slate-300 break-all">
                          {u.email}
                        </div>
                        <div className="text-[11px] text-stone-400 dark:text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                          <span className="font-mono truncate max-w-[160px]" title={u.id}>
                            ID: {u.id}
                          </span>
                          <span>Tham gia: {formatDate(u.createdAt)}</span>
                          <span>Streak: {u.readingStreak || 1} ngày</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {canChangePassword && (
                        <button
                          type="button"
                          disabled={processingId === u.id}
                          onClick={() => setPasswordModalUser(u)}
                          className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 hover:bg-amber-500 text-amber-900 hover:text-white dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-600 dark:hover:text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                          title="Đổi hoặc đặt lại mật khẩu cho tài khoản này"
                        >
                          <KeyRound className="w-3.5 h-3.5 shrink-0" />
                          <span>Đổi mật khẩu</span>
                        </button>
                      )}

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
                            <UserCog className="w-3.5 h-3.5 text-[#1B4332] dark:text-emerald-400 shrink-0" />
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
                                <Unlock className="w-3.5 h-3.5 shrink-0" />
                                <span>Mở khóa (Unban)</span>
                              </>
                            ) : (
                              <>
                                <Ban className="w-3.5 h-3.5 shrink-0" />
                                <span>Khóa tài khoản</span>
                              </>
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Compact Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-stone-50 dark:bg-slate-800/70 border-b border-stone-200/80 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                    <th className="py-3.5 px-4">Độc giả</th>
                    <th className="py-3.5 px-4">Email</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">Vai trò &amp; Tham gia</th>
                    <th className="py-3.5 px-4 text-right">Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200/70 dark:divide-slate-800 text-xs sm:text-sm">
                  {filteredUsers.map((u) => {
                    const isOwner =
                      String(u.email || "").trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();
                    const canChangePassword = !isOwner || isViewerOwner;
                    return (
                      <tr
                        key={u.id}
                        className={`transition-colors ${
                          u.isBanned
                            ? "bg-rose-50/40 dark:bg-rose-950/20"
                            : "hover:bg-stone-50/80 dark:hover:bg-slate-800/40"
                        }`}
                      >
                        <td className="py-3.5 px-4 align-middle">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={
                                u.avatar ||
                                `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(u.name || "reader")}`
                              }
                              alt={u.name}
                              className="w-8 h-8 rounded-full object-cover border border-stone-200 dark:border-slate-700 bg-stone-100 shrink-0"
                            />
                            <div className="min-w-0">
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
                              <div className="text-[11px] text-stone-400 dark:text-slate-500 flex flex-wrap items-center gap-x-2">
                                <span
                                  className="font-mono truncate max-w-[140px]"
                                  title={u.id}
                                >
                                  ID: {u.id}
                                </span>
                                <span>• Streak: {u.readingStreak || 1} ngày</span>
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-middle font-mono text-xs text-stone-700 dark:text-slate-300">
                          <span
                            className="block truncate max-w-[220px]"
                            title={u.email}
                          >
                            {u.email}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            {u.role === "admin" ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#1B4332] text-white dark:bg-emerald-500 dark:text-slate-950">
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>Admin</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-stone-100 dark:bg-slate-800 text-stone-700 dark:text-slate-300 border border-stone-200 dark:border-slate-700">
                                <span>Reader</span>
                              </span>
                            )}
                            <span className="text-[11px] text-stone-500 dark:text-slate-400 tabular-nums">
                              {formatDate(u.createdAt)}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-middle text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-2">
                            {canChangePassword && (
                              <button
                                type="button"
                                disabled={processingId === u.id}
                                onClick={() => setPasswordModalUser(u)}
                                className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 hover:bg-amber-500 text-amber-900 hover:text-white dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-600 dark:hover:text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                                title="Đổi hoặc đặt lại mật khẩu cho tài khoản này"
                              >
                                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                                <span>Đổi mật khẩu</span>
                              </button>
                            )}

                            {isOwner ? (
                              <span className="text-xs font-bold text-[#1B4332] dark:text-emerald-400 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 whitespace-nowrap">
                                Chủ sở hữu hệ thống
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={processingId === u.id}
                                  onClick={() => handleToggleRole(u)}
                                  className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#1B4332] dark:hover:border-emerald-400 text-xs font-bold text-stone-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                                  title="Đổi vai trò giữa Reader và Admin"
                                >
                                  <UserCog className="w-3.5 h-3.5 text-[#1B4332] dark:text-emerald-400 shrink-0" />
                                  <span>
                                    {u.role === "admin" ? "Chuyển thành Reader" : "Cấp quyền Admin"}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  disabled={processingId === u.id}
                                  onClick={() => handleToggleBan(u)}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                                    u.isBanned
                                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                                      : "bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-200 dark:border-rose-800/70"
                                  }`}
                                >
                                  {u.isBanned ? (
                                    <>
                                      <Unlock className="w-3.5 h-3.5 shrink-0" />
                                      <span>Mở khóa (Unban)</span>
                                    </>
                                  ) : (
                                    <>
                                      <Ban className="w-3.5 h-3.5 shrink-0" />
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
          </>
        )}
      </div>

      <AdminPasswordModal
        target={passwordModalUser}
        currentAdminEmail={authUser?.email}
        getAdminHeaders={getAdminHeaders}
        onClose={() => setPasswordModalUser(null)}
        onSuccess={handlePasswordModalSuccess}
      />
    </div>
  );
};

export default UserManagement;
