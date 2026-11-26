import React, { useState, useEffect } from "react";
import { Book } from "../types";
import {
  X,
  Image as ImageIcon,
  Upload,
  UserCheck,
  RotateCcw,
  Calendar,
  CheckCircle2,
  BookMarked,
  AlertCircle,
} from "lucide-react";
import {
  createLibraryBorrowTimestamps,
  formatDateDDMMYYYY,
  calculateRemainingBorrowDays,
  getLibraryBorrowStatusText,
  readAndCompressCoverImage,
} from "../utils/libraryBorrowUtils";

interface LibraryBookAdminModalProps {
  book: Book | null;
  isOpen: boolean;
  initialMode?: "borrow" | "cover";
  onClose: () => void;
  onSaveBookUpdates: (
    bookId: string,
    updates: Partial<
      Pick<Book, "coverUrl" | "status" | "borrowerName" | "borrowedAt" | "dueDate" | "isLibraryBook">
    >
  ) => Promise<void> | void;
}

export const LibraryBookAdminModal: React.FC<LibraryBookAdminModalProps> = ({
  book,
  isOpen,
  initialMode = "borrow",
  onClose,
  onSaveBookUpdates,
}) => {
  const [activeTab, setActiveTab] = useState<"borrow" | "cover">(initialMode);
  const [coverUrlInput, setCoverUrlInput] = useState<string>("");
  const [borrowerNameInput, setBorrowerNameInput] = useState<string>("");
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    if (book && isOpen) {
      setActiveTab(initialMode);
      setCoverUrlInput(book.coverUrl || "");
      setBorrowerNameInput(book.borrowerName || "");
      setErrorMsg(null);
      setToastMsg(null);
    }
  }, [book, isOpen, initialMode]);

  if (!isOpen || !book) return null;

  const isBorrowed = book.status === "BORROWED" && Boolean(book.borrowerName);

  const handleCoverFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrorMsg("Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WEBP).");
      return;
    }
    try {
      setErrorMsg(null);
      const compressedDataUrl = await readAndCompressCoverImage(file);
      setCoverUrlInput(compressedDataUrl);
      setToastMsg("Đã tải ảnh bìa mới lên. Nhấn 'Lưu ảnh bìa' để áp dụng.");
    } catch (err: any) {
      setErrorMsg(err?.message || "Không thể đọc tệp ảnh bìa.");
    }
  };

  const handleSaveCover = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const trimmed = coverUrlInput.trim();
    if (!trimmed) {
      setErrorMsg("Vui lòng nhập URL ảnh bìa hoặc tải ảnh từ máy tính.");
      return;
    }
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await onSaveBookUpdates(book.id, { coverUrl: trimmed });
      setToastMsg("Đã cập nhật ảnh bìa sách thành công!");
      setTimeout(() => {
        onClose();
      }, 600);
    } catch (err: any) {
      setErrorMsg(err?.message || "Không thể lưu ảnh bìa mới.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleMarkBorrowed = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isBorrowed) {
      setErrorMsg(
        `Sách này đang được mượn bởi "${book.borrowerName}". Mỗi sách chỉ cho phép 1 học sinh mượn tại một thời điểm.`
      );
      return;
    }
    const cleanName = borrowerNameInput.trim();
    if (!cleanName) {
      setErrorMsg("Vui lòng nhập họ tên học sinh mượn sách.");
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const { borrowedAt, dueDate } = createLibraryBorrowTimestamps(new Date());
      await onSaveBookUpdates(book.id, {
        isLibraryBook: true,
        status: "BORROWED",
        borrowerName: cleanName,
        borrowedAt,
        dueDate,
      });
      setToastMsg(
        `Đã ghi nhận "${cleanName}" mượn sách (Hạn trả 14 ngày: ${formatDateDDMMYYYY(dueDate)})!`
      );
      setTimeout(() => {
        onClose();
      }, 700);
    } catch (err: any) {
      setErrorMsg(err?.message || "Lỗi khi cập nhật trạng thái mượn sách.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmReturned = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await onSaveBookUpdates(book.id, {
        isLibraryBook: true,
        status: "AVAILABLE",
        borrowerName: null,
        borrowedAt: null,
        dueDate: null,
      });
      setBorrowerNameInput("");
      setToastMsg("Đã xác nhận học sinh trả sách. Sách hiện có sẵn tại thư viện trường!");
      setTimeout(() => {
        onClose();
      }, 700);
    } catch (err: any) {
      setErrorMsg(err?.message || "Lỗi khi xác nhận trả sách.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-[#0F172A] rounded-3xl max-w-lg w-full border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-[#1E5E3A] to-[#2E7D4E] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <BookMarked className="w-5 h-5 text-emerald-200" />
            </div>
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-200 block">
                Quản trị Thư viện Trường (Admin)
              </span>
              <h3 className="font-bold text-base sm:text-lg truncate">{book.title}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="px-5 pt-4 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <button
            type="button"
            onClick={() => {
              setActiveTab("borrow");
              setErrorMsg(null);
            }}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === "borrow"
                ? "bg-[#1E5E3A] text-white shadow-xs"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
            }`}
          >
            <UserCheck className="w-4 h-4" />
            <span>Quản lý Mượn - Trả (14 ngày)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("cover");
              setErrorMsg(null);
            }}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === "cover"
                ? "bg-[#1E5E3A] text-white shadow-xs"
                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200"
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            <span>Đổi ảnh bìa sách</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {toastMsg && (
            <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[#1E5E3A] dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{toastMsg}</span>
            </div>
          )}

          {activeTab === "borrow" ? (
            <div className="space-y-4">
              {/* Current Status Banner */}
              <div
                className={`p-4 rounded-2xl border ${
                  isBorrowed
                    ? "bg-amber-50/90 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200"
                    : "bg-emerald-50/90 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-[#1E5E3A] dark:text-emerald-200"
                }`}
              >
                <div className="text-[11px] font-bold uppercase tracking-wider opacity-80 mb-1">
                  Trạng thái hiển thị cho Học sinh:
                </div>
                <div className="text-xs sm:text-sm font-bold leading-snug">
                  {getLibraryBorrowStatusText(book)}
                </div>
                {isBorrowed && (
                  <div className="mt-2 pt-2 border-t border-amber-200/60 dark:border-amber-800/60 flex flex-wrap items-center gap-3 text-[11px]">
                    <span>
                      Ngày mượn: <strong>{formatDateDDMMYYYY(book.borrowedAt)}</strong>
                    </span>
                    <span>•</span>
                    <span>
                      Hạn trả (14 ngày): <strong>{formatDateDDMMYYYY(book.dueDate)}</strong>
                    </span>
                    <span>•</span>
                    <span>
                      Còn lại: <strong>{calculateRemainingBorrowDays(book.dueDate)} ngày</strong>
                    </span>
                  </div>
                )}
              </div>

              {isBorrowed ? (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Cuốn sách hiện đang được mượn bởi học sinh{" "}
                    <strong className="text-slate-900 dark:text-white">{book.borrowerName}</strong>.
                    Mỗi sách chỉ cho phép <strong>1 học sinh mượn tại một thời điểm</strong>. Khi học
                    sinh mang trả sách tại thư viện trường, hãy bấm nút bên dưới để mở khóa mượn cho
                    học sinh khác.
                  </p>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={handleConfirmReturned}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-2xl bg-[#1E5E3A] hover:bg-[#164E2F] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>{isSaving ? "Đang xử lý..." : "Xác nhận đã trả"}</span>
                  </button>
                </div>
              ) : (
                <form onSubmit={handleMarkBorrowed} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      Họ tên học sinh mượn sách (Tối đa 01 học sinh / lượt) *
                    </label>
                    <input
                      type="text"
                      required
                      value={borrowerNameInput}
                      onChange={(e) => setBorrowerNameInput(e.target.value)}
                      placeholder="VD: Nguyễn Minh Khôi (Lớp 9A5)"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1E5E3A]"
                    />
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                    <Calendar className="w-4 h-4 text-[#1E5E3A] dark:text-emerald-400 shrink-0" />
                    <span>
                      Thời hạn mượn tự động: <strong>14 ngày</strong> kể từ ngày hôm nay (Hạn trả dự
                      kiến:{" "}
                      <strong>
                        {formatDateDDMMYYYY(createLibraryBorrowTimestamps().dueDate)}
                      </strong>
                      ).
                    </span>
                  </div>

                  <div className="flex items-center justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      Đóng
                    </button>
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="min-h-[42px] px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50"
                    >
                      <UserCheck className="w-4 h-4" />
                      <span>{isSaving ? "Đang lưu..." : "Báo đang mượn"}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            <form onSubmit={handleSaveCover} className="space-y-4">
              <div className="flex items-start gap-4">
                <div className="w-24 aspect-[3/4] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0 shadow-sm">
                  {coverUrlInput ? (
                    <img
                      src={coverUrlInput}
                      alt={book.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[10px] text-slate-400 text-center p-2">
                      Chưa có ảnh
                    </div>
                  )}
                </div>

                <div className="flex-1 space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Nhập URL ảnh bìa mới
                    </label>
                    <input
                      type="text"
                      value={coverUrlInput}
                      onChange={(e) => setCoverUrlInput(e.target.value)}
                      placeholder="https://... hoặc /covers/ten-sach.jpg"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1E5E3A]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      Hoặc tải tệp ảnh bìa trực tiếp từ thiết bị
                    </label>
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 border border-emerald-300 dark:border-emerald-800 text-[#1E5E3A] dark:text-emerald-300 text-xs font-bold cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Tải ảnh bìa lên (JPG / PNG / WEBP)</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleCoverFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#1E5E3A] hover:bg-[#164E2F] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isSaving ? "Đang lưu..." : "Lưu ảnh bìa"}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export default LibraryBookAdminModal;
