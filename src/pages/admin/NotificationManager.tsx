import React, { useState, useEffect, useCallback } from "react";
import {
  Bell,
  Sparkles,
  Send,
  Eye,
  EyeOff,
  Trash2,
  Loader2,
  Info,
  AlertTriangle,
  Flame,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";

export type NotificationCategory = "info" | "warning" | "urgent";

export interface GlobalNotificationItem {
  id: string;
  title: string;
  content: string;
  category: NotificationCategory;
  isActive: boolean;
  createdAt: string;
  createdBy?: string;
}

interface NotificationManagerProps {
  getAdminHeaders: () => Promise<Record<string, string>>;
}

export const NotificationManager: React.FC<NotificationManagerProps> = ({
  getAdminHeaders,
}) => {
  const [notifications, setNotifications] = useState<GlobalNotificationItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // AI Notification Writer State
  const [rawIdea, setRawIdea] = useState<string>("");
  const [isDraftingAi, setIsDraftingAi] = useState<boolean>(false);

  // Notification Form State
  const [title, setTitle] = useState<string>("");
  const [content, setContent] = useState<string>("");
  const [category, setCategory] = useState<NotificationCategory>("info");
  const [isActive, setIsActive] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  };

  const notifyHeaderBell = () => {
    window.dispatchEvent(new CustomEvent("readplus:notifications-updated"));
  };

  const fetchNotifications = useCallback(async () => {
    setIsLoading(true);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch("/api/admin/notifications", { headers });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.notifications)) {
          setNotifications(data.notifications);
        }
      }
    } catch (err) {
      console.warn("Lỗi tải danh sách thông báo:", err);
    } finally {
      setIsLoading(false);
    }
  }, [getAdminHeaders]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  // Gọi API /api/admin/ai/draft-notification (AI Notification Writer)
  const handleAiDraft = async () => {
    const idea = rawIdea.trim() || title.trim();
    if (!idea) {
      showToast("Vui lòng nhập ý chính (ví dụ: 'Mai bảo trì server') trước khi nhờ AI viết.");
      return;
    }

    setIsDraftingAi(true);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch("/api/admin/ai/draft-notification", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({ rawIdea: idea, category }),
      });
      const data = await res.json();
      if (res.ok && data.draft) {
        setTitle(data.draft.title || "");
        setContent(data.draft.content || "");
        if (
          data.draft.category === "info" ||
          data.draft.category === "warning" ||
          data.draft.category === "urgent"
        ) {
          setCategory(data.draft.category);
        }
        showToast("✨ AI đã biên tập xong thông báo chuyên nghiệp! Bạn có thể duyệt và gửi ngay.");
      } else {
        showToast(data.error || "Không thể tạo bản nháp bằng AI lúc này.");
      }
    } catch (err) {
      showToast("Lỗi kết nối tới dịch vụ AI Notification Writer.");
    } finally {
      setIsDraftingAi(false);
    }
  };

  const handleCreateNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setIsSubmitting(true);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch("/api/admin/notifications", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...headers,
        },
        body: JSON.stringify({
          title: title.trim(),
          content: content.trim(),
          category,
          isActive,
        }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.notifications)) {
        setNotifications(data.notifications);
        setTitle("");
        setContent("");
        setRawIdea("");
        notifyHeaderBell();
        showToast("Đã phát hành thông báo toàn cục thành công!");
      }
    } catch (err) {
      showToast("Lỗi khi lưu thông báo.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (item: GlobalNotificationItem) => {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch(
        `/api/admin/notifications/${encodeURIComponent(item.id)}/toggle`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            ...headers,
          },
          body: JSON.stringify({ isActive: !item.isActive }),
        }
      );
      const data = await res.json();
      if (res.ok && Array.isArray(data.notifications)) {
        setNotifications(data.notifications);
        notifyHeaderBell();
        showToast(
          !item.isActive
            ? "Đã bật hiển thị thông báo trên Chuông Header."
            : "Đã ẩn thông báo khỏi Chuông Header."
        );
      }
    } catch (err) {
      showToast("Không thể đổi trạng thái hiển thị.");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch(`/api/admin/notifications/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers,
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.notifications)) {
        setNotifications(data.notifications);
        notifyHeaderBell();
        showToast("Đã xóa thông báo.");
      }
    } catch (err) {
      showToast("Không thể xóa thông báo.");
    }
  };

  const renderCategoryBadge = (cat: NotificationCategory) => {
    if (cat === "urgent") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
          <Flame className="w-3 h-3" />
          <span>Urgent (Khẩn cấp)</span>
        </span>
      );
    }
    if (cat === "warning") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
          <AlertTriangle className="w-3 h-3" />
          <span>Warning (Lưu ý)</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
        <Info className="w-3 h-3" />
        <span>Info (Thông tin)</span>
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-stone-900 dark:text-white tracking-tight">
            Hệ thống Thông báo Toàn cục AI (AI Global Notification)
          </h2>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-slate-400 mt-1">
            Soạn thảo thông báo chuyên nghiệp với trợ lý truyền thông AI và phát hành trực tiếp tới biểu tượng Chuông (Bell) trên Header của mọi độc giả.
          </p>
        </div>
        <button
          type="button"
          onClick={fetchNotifications}
          disabled={isLoading}
          className="self-start sm:self-auto px-3.5 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] hover:bg-stone-50 dark:hover:bg-slate-800 text-xs font-semibold text-stone-700 dark:text-slate-200 flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[#1B4332] dark:text-emerald-200 text-xs font-bold flex items-center gap-2 shadow-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (5 cols): AI Notification Writer & Create Form */}
        <div className="lg:col-span-5 rounded-xl bg-white dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-sm p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-stone-100 dark:border-slate-800 pb-3.5">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-[#1B4332] text-white flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-sm sm:text-base text-stone-900 dark:text-white">
                  Tạo Thông báo & AI Writer
                </h3>
                <p className="text-[11px] text-stone-500 dark:text-slate-400">
                  Nhập ý chính để Gemini AI biên tập tự động
                </p>
              </div>
            </div>
          </div>

          {/* AI Notification Writer Box */}
          <div className="p-4 rounded-xl bg-gradient-to-br from-[#F2F9F5] to-amber-50/40 dark:from-emerald-950/30 dark:to-slate-800/70 border border-[#74C69D]/60 dark:border-emerald-800/60 space-y-3">
            <label className="block text-xs font-bold text-[#1B4332] dark:text-emerald-300">
              Ý chính cần thông báo (AI Notification Writer)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={rawIdea}
                onChange={(e) => setRawIdea(e.target.value)}
                placeholder="VD: Mai bảo trì server lúc 22h, Ra mắt tủ sách mới..."
                className="flex-1 px-3.5 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
              />
              <button
                type="button"
                onClick={handleAiDraft}
                disabled={isDraftingAi}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#1B4332] to-[#2D6A4F] hover:opacity-95 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer shrink-0 disabled:opacity-60"
              >
                {isDraftingAi ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Đang viết...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    <span>✨ Nhờ AI viết</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Main Form */}
          <form onSubmit={handleCreateNotification} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-stone-700 dark:text-slate-300 mb-1">
                Tiêu đề thông báo *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Tiêu đề hiển thị trên Chuông thông báo..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-800/80 text-xs sm:text-sm font-semibold text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 dark:text-slate-300 mb-1">
                Nội dung chi tiết *
              </label>
              <textarea
                rows={4}
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Nội dung thông báo gửi đến toàn bộ độc giả..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-800/80 text-xs sm:text-sm text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F] leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-stone-700 dark:text-slate-300 mb-1">
                  Phân loại (Category)
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as NotificationCategory)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-800 text-xs sm:text-sm font-semibold text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
                >
                  <option value="info">Info (Thông tin)</option>
                  <option value="warning">Warning (Lưu ý / Bảo trì)</option>
                  <option value="urgent">Urgent (Khẩn cấp)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 dark:text-slate-300 mb-1">
                  Trạng thái ban đầu
                </label>
                <select
                  value={isActive ? "active" : "hidden"}
                  onChange={(e) => setIsActive(e.target.value === "active")}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-800 text-xs sm:text-sm font-semibold text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
                >
                  <option value="active">Đang hiện (Active)</option>
                  <option value="hidden">Đã ẩn (Hidden)</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 px-4 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span>{isSubmitting ? "Đang phát hành..." : "Duyệt & Gửi Thông báo Toàn cục"}</span>
            </button>
          </form>
        </div>

        {/* Right Column (7 cols): Notifications List */}
        <div className="lg:col-span-7 rounded-xl bg-white dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-stone-100 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#1B4332] dark:text-emerald-400" />
              <h3 className="font-bold text-sm sm:text-base text-stone-900 dark:text-white">
                Danh sách Thông báo Toàn cục ({notifications.length})
              </h3>
            </div>
            <span className="text-xs text-stone-500 dark:text-slate-400">
              Đang hiển thị:{" "}
              <strong className="text-emerald-600 dark:text-emerald-400">
                {notifications.filter((n) => n.isActive).length}
              </strong>
            </span>
          </div>

          <div className="divide-y divide-stone-200/70 dark:divide-slate-800">
            {notifications.length === 0 ? (
              <div className="p-12 text-center text-stone-500 dark:text-slate-400 text-xs sm:text-sm">
                Chưa có thông báo nào. Hãy sử dụng khung bên trái để tạo thông báo đầu tiên.
              </div>
            ) : (
              notifications.map((item) => (
                <div
                  key={item.id}
                  className="p-5 hover:bg-stone-50/70 dark:hover:bg-slate-800/40 transition-colors space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {renderCategoryBadge(item.category)}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            item.isActive
                              ? "bg-emerald-100 dark:bg-emerald-950/70 text-[#1B4332] dark:text-emerald-300"
                              : "bg-stone-200 dark:bg-slate-800 text-stone-600 dark:text-slate-400"
                          }`}
                        >
                          {item.isActive ? "Đang hiện" : "Đã ẩn"}
                        </span>
                      </div>
                      <h4 className="font-bold text-sm sm:text-base text-stone-900 dark:text-white pt-1">
                        {item.title}
                      </h4>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(item)}
                        className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#1B4332] text-xs font-semibold text-stone-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                        title={item.isActive ? "Ẩn thông báo này" : "Hiện thông báo này"}
                      >
                        {item.isActive ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Ẩn</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Hiện</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                        title="Xóa thông báo"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-stone-600 dark:text-slate-300 leading-relaxed">
                    {item.content}
                  </p>

                  <div className="text-[11px] text-stone-400 dark:text-slate-500 flex items-center justify-between pt-1">
                    <span>
                      Tạo lúc:{" "}
                      {new Date(item.createdAt).toLocaleString("vi-VN", {
                        hour: "2-digit",
                        minute: "2-digit",
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                      })}
                    </span>
                    {item.createdBy && <span>Bởi: {item.createdBy}</span>}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default NotificationManager;
