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
} from "lucide-react";
import { ADMIN_EMAIL } from "../../contexts/AuthContext";

interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: "admin" | "reader" | "guest";
  avatar: string;
  readingStreak: number;
  isBanned: boolean;
  createdAt: string;
  lastLoginAt: string;
}

interface UserManagementProps {
  getAdminHeaders: () => Promise<Record<string, string>>;
}

export const UserManagement: React.FC<UserManagementProps> = ({ getAdminHeaders }) => {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const showFeedback = (type: "ok" | "err", text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback(null), 4000);
  };

  const fetchUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch("/api/admin/users", { headers });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.users)) {
          setUsers(data.users);
        }
      }
    } catch (err) {
      console.warn("Lỗi tải danh sách độc giả:", err);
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

  const filteredUsers = React.useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
    );
  }, [users, searchQuery]);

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

      {/* Search Bar */}
      <div className="p-4 rounded-xl bg-white dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
            Tổng cộng: <strong className="text-stone-900 dark:text-white">{filteredUsers.length}</strong>{" "}
            tài khoản
          </span>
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
                          <div className="font-bold text-stone-900 dark:text-white flex items-center gap-1.5">
                            <span>{u.name}</span>
                            {u.isBanned && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">
                                Đã khóa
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
                      {isOwner ? (
                        <span className="text-xs font-bold text-[#1B4332] dark:text-emerald-400 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800">
                          Chủ sở hữu hệ thống
                        </span>
                      ) : (
                        <div className="inline-flex items-center justify-end gap-2">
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
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default UserManagement;
