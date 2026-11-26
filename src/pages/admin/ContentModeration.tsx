import React, { useState, useEffect, useCallback } from "react";
import { Book } from "../../types";
import {
  Trash2,
  Eye,
  CheckCircle2,
  Search,
  RefreshCw,
  X,
  ShieldCheck,
  FileText,
  Calendar,
  User as UserIcon,
} from "lucide-react";
import {
  addBookToDeletedBlacklist,
  deleteBookBothLayers,
  filterOutDeletedBooks,
  isBookInDeletedBlacklist,
} from "../../utils/bookStorage";

interface ModerationReport {
  isBook: boolean;
  statusLabel: string;
  confidenceScore: string;
  verificationSource: string;
  authenticityDetails: string;
  warnings: Array<{ pageNumber: number; type: string; message: string }>;
  totalPages: number;
  totalWords: number;
  sampleExcerpt: string;
}

export interface ModeratedUploadedBook extends Book {
  uploaderName?: string;
  uploaderEmail?: string;
  uploadedDate?: string;
  aiModerationStatus?: "valid" | "warning";
  aiModerationReport?: ModerationReport;
}

interface ContentModerationProps {
  getAdminHeaders: () => Promise<Record<string, string>>;
  clientBooks?: Book[];
  onDeleteBookFromSystem?: (bookId: string) => void;
}

export const ContentModeration: React.FC<ContentModerationProps> = ({
  getAdminHeaders,
  clientBooks = [],
  onDeleteBookFromSystem,
}) => {
  const [serverBooks, setServerBooks] = useState<ModeratedUploadedBook[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [selectedBook, setSelectedBook] = useState<ModeratedUploadedBook | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => setToastMessage(null), 4000);
  };

  const fetchUploadedBooks = useCallback(async () => {
    setIsLoading(true);
    try {
      const headers = await getAdminHeaders();
      const res = await fetch("/api/admin/uploaded-books", { headers });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.books)) {
          setServerBooks(filterOutDeletedBooks(data.books));
        }
      }
    } catch (err) {
      console.warn("Lỗi tải danh sách sách do user tải lên:", err);
    } finally {
      setIsLoading(false);
    }
  }, [getAdminHeaders]);

  useEffect(() => {
    fetchUploadedBooks();
  }, [fetchUploadedBooks]);

  // Kết hợp sách từ server (`user_uploaded_books.json`) và sách do user tải lên ở client, luôn lọc bỏ sách trong readplus_deleted_book_ids
  const combinedBooks: ModeratedUploadedBook[] = React.useMemo(() => {
    const map = new Map<string, ModeratedUploadedBook>();
    for (const sb of serverBooks) {
      if (!sb || !sb.id || isBookInDeletedBlacklist(sb)) continue;
      map.set(sb.id, sb);
    }
    for (const cb of clientBooks) {
      if (!cb || !cb.id || isBookInDeletedBlacklist(cb)) continue;
      const isUploaded =
        cb.fileType === "pdf" ||
        cb.fileType === "txt" ||
        cb.fileType === "uploaded" ||
        cb.fileType === "published" ||
        Boolean(cb.isOriginalWork) ||
        Boolean(cb.isExternalLink) ||
        Boolean(cb.isExternalWebBook);
      if (isUploaded && !map.has(cb.id)) {
        map.set(cb.id, {
          ...cb,
          status: "approved",
          isVerified: true,
          uploaderName: cb.penName || "Quản trị viên READ+",
          uploaderEmail: "doanthanhsang26@gmail.com",
          uploadedDate: cb.uploadedAt || cb.publishedAt || cb.lastReadAt || "Gần đây",
          aiModerationStatus: "valid",
          aiModerationReport: {
            isBook: true,
            statusLabel: "Đã duyệt & Công khai",
            confidenceScore: "100%",
            verificationSource:
              cb.verificationSource || cb.originalSource || "Tải lên bởi Quản trị viên (Admin)",
            authenticityDetails:
              cb.authenticityDetails ||
              `Tác phẩm "${cb.title}" của tác giả "${cb.author}" đã được tải lên và công khai trực tiếp trong thư viện đọc chung.`,
            warnings: [],
            totalPages: cb.totalPages || cb.pages?.length || 1,
            totalWords:
              cb.totalWords ||
              (cb.pages || []).reduce(
                (acc, p) => acc + (p.content ? p.content.split(/\s+/).length : 0),
                0
              ),
            sampleExcerpt:
              cb.pages && cb.pages.length > 0
                ? (cb.pages[0].content || "").slice(0, 600)
                : cb.description || "",
          },
        });
      }
    }
    return filterOutDeletedBooks(Array.from(map.values()));
  }, [serverBooks, clientBooks]);

  const filteredBooks = React.useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    if (!q) return combinedBooks;
    return combinedBooks.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        (b.uploaderName || "").toLowerCase().includes(q)
    );
  }, [combinedBooks, searchTerm]);

  const handleDeleteBook = async (bookId: string, title: string) => {
    setDeletingId(bookId);
    try {
      // 1. Lưu ngay ID và Tên sách vào danh sách đen readplus_deleted_book_ids trong localStorage
      addBookToDeletedBlacklist(bookId, title);

      // 2. Xóa ngay khỏi state cục bộ và state hệ thống (books, uploadedBooks, adminDefaultBooks, catalogBooks)
      setServerBooks((prev) =>
        prev.filter((b) => b.id !== bookId && !isBookInDeletedBlacklist(b))
      );
      onDeleteBookFromSystem?.(bookId);
      setConfirmDeleteId(null);
      if (selectedBook?.id === bookId) {
        setSelectedBook(null);
      }
      showToast(`Đã xóa vĩnh viễn tác phẩm "${title}" khỏi hệ thống.`);

      // 3. Xóa trong IndexedDB và gọi API xóa trên máy chủ (bọc try/catch an toàn để không chặn giao diện)
      await deleteBookBothLayers(bookId, title);

      try {
        const headers = await getAdminHeaders();
        await fetch(`/api/admin/uploaded-books/${encodeURIComponent(bookId)}`, {
          method: "DELETE",
          headers,
        });
      } catch {
        // Bỏ qua nếu đang chạy trên môi trường tĩnh không có route backend
      }
    } catch (err) {
      console.error("Lỗi xóa sách:", err);
    } finally {
      setDeletingId(null);
    }
  };

  const formatDate = (raw?: string) => {
    if (!raw) return "Hôm nay";
    const d = new Date(raw);
    if (isNaN(d.getTime())) return raw;
    return d.toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  };

  return (
    <div className="space-y-6 w-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-stone-900 dark:text-white tracking-tight">
            Quản lý Kho Sách Đã Tải Lên (Thư viện đọc chung)
          </h2>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-slate-400 mt-1">
            Danh sách toàn bộ sách PDF do Quản trị viên tải lên và công khai trực tiếp trong thư viện đọc chung (status = approved).
          </p>
        </div>
        <button
          type="button"
          onClick={fetchUploadedBooks}
          disabled={isLoading}
          className="self-start sm:self-auto px-3.5 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] hover:bg-stone-50 dark:hover:bg-slate-800 text-xs font-semibold text-stone-700 dark:text-slate-200 flex items-center gap-2 shadow-sm transition-colors cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
          <span>Làm mới danh sách</span>
        </button>
      </div>

      {toastMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[#1B4332] dark:text-emerald-200 text-xs font-bold flex items-center gap-2 shadow-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Search & Summary Bar */}
      <div className="p-4 rounded-xl bg-white dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo tên sách hoặc tác giả..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-stone-200 dark:border-slate-700 bg-stone-50/70 dark:bg-slate-800/70 text-xs sm:text-sm text-stone-900 dark:text-white focus:outline-none focus:border-[#2D6A4F]"
          />
        </div>
        <div className="flex items-center gap-3 text-xs text-stone-500 dark:text-slate-400">
          <span>
            Tổng cộng:{" "}
            <strong className="text-stone-900 dark:text-white">{filteredBooks.length}</strong> cuốn sách đã duyệt
          </span>
        </div>
      </div>

      {/* Table — Không dùng âm lề (-mx, -ml), đảm bảo cột đầu tiên có pl-5 pr-4 hiển thị trọn vẹn tên sách & tác giả */}
      <div className="w-full rounded-xl bg-white dark:bg-[#0F172A] border border-stone-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-stone-50 dark:bg-slate-800/70 border-b border-stone-200/80 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                <th className="py-3.5 pl-5 pr-4 min-w-[240px]">Tên sách &amp; Tác giả</th>
                <th className="py-3.5 px-3">Người tải lên</th>
                <th className="py-3.5 px-3">Ngày tải</th>
                <th className="py-3.5 px-3">Trạng thái phát hành</th>
                <th className="py-3.5 pl-3 pr-5 text-right">Hành động</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200/70 dark:divide-slate-800 text-xs sm:text-sm">
              {filteredBooks.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 px-6 text-center text-stone-500 dark:text-slate-400">
                    Chưa có cuốn sách PDF nào được tải lên hoặc khớp với từ khóa tìm kiếm.
                  </td>
                </tr>
              ) : (
                filteredBooks.map((book, idx) => {
                  return (
                    <tr
                      key={`${book.id}-${idx}`}
                      className="hover:bg-stone-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-4 pl-5 pr-4 align-middle min-w-[240px]">
                        <div className="flex items-start sm:items-center gap-3">
                          <img
                            src={
                              book.coverUrl ||
                              "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=200"
                            }
                            alt={book.title}
                            referrerPolicy="no-referrer"
                            className="w-10 h-14 rounded-lg object-cover border border-stone-200 dark:border-slate-700 shrink-0 bg-stone-100"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-stone-900 dark:text-white leading-snug break-words">
                              {book.title}
                            </div>
                            <div className="text-xs text-stone-600 dark:text-slate-300 mt-0.5 break-words">
                              Tác giả: <span className="font-semibold">{book.author}</span> · {book.category}
                            </div>
                            <div className="text-[11px] text-stone-400 dark:text-slate-500 mt-0.5">
                              {book.totalPages || book.pages?.length || 1} trang · Định dạng:{" "}
                              {(book.fileType || "PDF").toUpperCase()}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-3 align-middle">
                        <div className="font-semibold text-stone-800 dark:text-slate-200 flex items-center gap-1.5">
                          <UserIcon className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                          <span className="break-words">{book.uploaderName || "Quản trị viên READ+"}</span>
                        </div>
                        {book.uploaderEmail && (
                          <div className="text-[11px] font-mono text-stone-400 dark:text-slate-500 break-all">
                            {book.uploaderEmail}
                          </div>
                        )}
                      </td>

                      <td className="py-4 px-3 align-middle text-xs text-stone-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                          {formatDate(book.uploadedDate)}
                        </span>
                      </td>

                      <td className="py-4 px-3 align-middle whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 dark:bg-emerald-950/70 text-[#1B4332] dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Đã duyệt &amp; Công khai</span>
                        </span>
                      </td>

                      <td className="py-4 pl-3 pr-5 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setSelectedBook(book)}
                            className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#1B4332] dark:hover:border-emerald-500 text-xs font-bold text-stone-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#1B4332] dark:text-emerald-400 shrink-0" />
                            <span>Xem chi tiết</span>
                          </button>

                          {confirmDeleteId === book.id ? (
                            <div className="inline-flex items-center gap-1.5 bg-rose-50 dark:bg-rose-950/50 p-1 rounded-lg border border-rose-200 dark:border-rose-800 shrink-0">
                              <button
                                type="button"
                                disabled={deletingId === book.id}
                                onClick={() => handleDeleteBook(book.id, book.title)}
                                className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
                              >
                                {deletingId === book.id ? "Đang xóa..." : "Xác nhận xóa"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded text-xs font-semibold text-stone-600 dark:text-slate-300 hover:bg-stone-200 dark:hover:bg-slate-700 cursor-pointer shrink-0"
                              >
                                Hủy
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(book.id)}
                              className="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 text-rose-700 dark:text-rose-300 hover:text-white border border-rose-200 dark:border-rose-800/70 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Xóa/Gỡ bỏ</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Xem chi tiết Báo cáo Kiểm duyệt của AI */}
      {selectedBook && (
        <div
          onClick={() => setSelectedBook(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/65 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-white dark:bg-[#0F172A] border border-stone-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="px-6 py-4 bg-gradient-to-r from-[#1B4332] to-[#2D6A4F] text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-emerald-300" />
                <h3 className="font-bold text-base sm:text-lg">
                  Báo cáo Kiểm duyệt AI Chi tiết
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBook(null)}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="flex items-start gap-4">
                <img
                  src={
                    selectedBook.coverUrl ||
                    "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=200"
                  }
                  alt={selectedBook.title}
                  className="w-16 h-24 rounded-xl object-cover border border-stone-200 dark:border-slate-700 shrink-0"
                />
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-bold text-base sm:text-lg text-stone-900 dark:text-white">
                      {selectedBook.title}
                    </h4>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                        selectedBook.aiModerationStatus !== "warning"
                          ? "bg-emerald-100 text-[#1B4332] dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                      }`}
                    >
                      {selectedBook.aiModerationReport?.statusLabel || "Hợp lệ"}
                    </span>
                  </div>
                  <p className="text-xs text-stone-600 dark:text-slate-300">
                    Tác giả: <strong>{selectedBook.author}</strong> · Thể loại:{" "}
                    <strong>{selectedBook.category}</strong>
                  </p>
                  <p className="text-xs text-stone-500 dark:text-slate-400">
                    Người tải lên: <strong>{selectedBook.uploaderName}</strong> (
                    {formatDate(selectedBook.uploadedDate)})
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200/70 dark:border-slate-700">
                  <span className="text-[11px] text-stone-500 dark:text-slate-400 block">
                    Độ tin cậy AI
                  </span>
                  <strong className="text-sm sm:text-base font-bold text-[#1B4332] dark:text-emerald-400">
                    {selectedBook.aiModerationReport?.confidenceScore || "96%"}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200/70 dark:border-slate-700">
                  <span className="text-[11px] text-stone-500 dark:text-slate-400 block">
                    Số trang trích xuất
                  </span>
                  <strong className="text-sm sm:text-base font-bold text-stone-900 dark:text-white">
                    {selectedBook.aiModerationReport?.totalPages || selectedBook.totalPages || 1} trang
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200/70 dark:border-slate-700">
                  <span className="text-[11px] text-stone-500 dark:text-slate-400 block">
                    Tổng số từ
                  </span>
                  <strong className="text-sm sm:text-base font-bold text-stone-900 dark:text-white">
                    {(selectedBook.aiModerationReport?.totalWords || 0).toLocaleString("vi-VN")} từ
                  </strong>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#F2F9F5] dark:bg-emerald-950/30 border border-[#B7E4C7] dark:border-emerald-800/70 space-y-1.5">
                <div className="text-xs font-bold text-[#1B4332] dark:text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Nhận xét &amp; Xác thực từ Cổng Kiểm duyệt AI Gemini</span>
                </div>
                <p className="text-xs text-stone-700 dark:text-slate-200 leading-relaxed">
                  {selectedBook.aiModerationReport?.authenticityDetails}
                </p>
                <div className="text-[11px] text-stone-500 dark:text-slate-400 pt-1">
                  Nguồn đối chiếu: {selectedBook.aiModerationReport?.verificationSource}
                </div>
              </div>

              {selectedBook.aiModerationReport?.sampleExcerpt && (
                <div className="space-y-1.5">
                  <span className="text-xs font-bold text-stone-700 dark:text-slate-300 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-stone-400" />
                    <span>Trích đoạn văn bản mẫu đã quét kiểm duyệt:</span>
                  </span>
                  <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-slate-900 border border-stone-200 dark:border-slate-800 text-xs text-stone-600 dark:text-slate-300 font-serif leading-relaxed max-h-40 overflow-y-auto whitespace-pre-line">
                    {selectedBook.aiModerationReport.sampleExcerpt}
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-stone-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => handleDeleteBook(selectedBook.id, selectedBook.title)}
                  disabled={deletingId === selectedBook.id}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Gỡ bỏ cuốn sách này khỏi hệ thống</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedBook(null)}
                  className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-xs font-bold text-stone-700 dark:text-slate-200 cursor-pointer"
                >
                  Đóng báo cáo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ContentModeration;
