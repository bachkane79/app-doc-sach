import React, { useState } from "react";
import { BookItem, DEFAULT_BOOKS } from "../data/defaultBooks";
import { Book } from "../types";
import {
  BookOpen,
  FileText,
  ArrowRight,
  BookMarked,
  Trash2,
  Library,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  UserCheck,
  RotateCcw,
  Globe,
} from "lucide-react";
import { useAuth, ADMIN_EMAIL } from "../contexts/AuthContext";
import { getLibraryBorrowStatusText } from "../utils/libraryBorrowUtils";
import { LibraryBookAdminModal } from "./LibraryBookAdminModal";
import { isExternalWebLinkBook, getBookExternalWebUrl } from "./ExternalWebLinkReader";

interface BookLibraryProps {
  books?: Book[];
  onOpenBook?: (bookItem: BookItem) => void;
  onOpenDefaultPdf?: (pdfUrl: string, title: string, author: string) => void;
  onDeleteBook?: (bookId: string) => void;
  onUpdateLibraryBook?: (
    bookId: string,
    updates: Partial<
      Pick<Book, "coverUrl" | "status" | "borrowerName" | "borrowedAt" | "dueDate" | "isLibraryBook">
    >
  ) => Promise<void> | void;
  onRecordReadingSession?: (
    minutesAdded: number,
    pagesAdded: number,
    bookInfo?: { id?: string; title?: string; author?: string },
    secondsAdded?: number
  ) => void;
}

export default function BookLibrary({
  books: externalBooks,
  onOpenBook,
  onOpenDefaultPdf,
  onDeleteBook,
  onUpdateLibraryBook,
  onRecordReadingSession,
}: BookLibraryProps) {
  const { currentUser, user, isAdmin } = useAuth();
  const isAuthorizedAdmin = Boolean(
    isAdmin ||
      user?.role === "admin" ||
      (user?.email && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) ||
      (currentUser && currentUser.email === ADMIN_EMAIL)
  );

  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [bookTypeFilter, setBookTypeFilter] = useState<"all" | "library_physical" | "digital_pdf">(
    "all"
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [adminModalState, setAdminModalState] = useState<{
    book: Book | null;
    mode: "borrow" | "cover";
  }>({ book: null, mode: "borrow" });

  const rawBookItems: BookItem[] =
    externalBooks && externalBooks.length > 0
      ? externalBooks.map((b) => ({
          id: b.id,
          title: b.title,
          author: b.author,
          category: b.category,
          description: b.description || b.summary || "",
          fileUrl: b.isLibraryBook ? undefined : b.fileUrl || b.readUrl,
          coverUrl: b.coverUrl,
          isLibraryBook: Boolean(b.isLibraryBook),
          isExternalLink: isExternalWebLinkBook(b),
          externalUrl: getBookExternalWebUrl(b) || undefined,
          isExternalWebBook: isExternalWebLinkBook(b),
          externalWebUrl: getBookExternalWebUrl(b) || undefined,
          status: b.status || "AVAILABLE",
          borrowerName: b.borrowerName ?? null,
          borrowedAt: b.borrowedAt ?? null,
          dueDate: b.dueDate ?? null,
        }))
      : DEFAULT_BOOKS;

  const bookItems: BookItem[] = React.useMemo(() => {
    const seen = new Set<string>();
    return rawBookItems.filter((item) => {
      if (!item || !item.id) return false;
      const idStr = String(item.id).trim();
      if (!idStr || seen.has(idStr)) return false;
      seen.add(idStr);
      return true;
    });
  }, [rawBookItems]);

  const categories = [
    "all",
    ...Array.from(new Set(bookItems.map((b) => b.category).filter(Boolean))),
  ];

  const filteredBooks = bookItems.filter((b) => {
    const matchesCat = selectedCategory === "all" || b.category === selectedCategory;
    const matchesType =
      bookTypeFilter === "all"
        ? true
        : bookTypeFilter === "library_physical"
        ? Boolean(b.isLibraryBook)
        : !b.isLibraryBook;
    return matchesCat && matchesType;
  });

  const handleRead = (book: BookItem) => {
    if (onOpenBook) {
      onOpenBook(book);
    } else if (onOpenDefaultPdf && book.fileUrl) {
      onOpenDefaultPdf(book.fileUrl, book.title, book.author);
    }
  };

  const openAdminModalForBook = (item: BookItem, mode: "borrow" | "cover") => {
    const foundFullBook = externalBooks?.find((b) => b.id === item.id);
    const targetBook: Book = foundFullBook || {
      id: item.id,
      title: item.title,
      author: item.author,
      category: item.category,
      coverUrl:
        item.coverUrl ||
        "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=600",
      description: item.description,
      isLibraryBook: Boolean(item.isLibraryBook),
      status: item.status || "AVAILABLE",
      borrowerName: item.borrowerName ?? null,
      borrowedAt: item.borrowedAt ?? null,
      dueDate: item.dueDate ?? null,
      totalPages: 1,
      currentPage: 1,
      progressPercentage: 0,
      fileType: item.isLibraryBook ? "builtin" : "pdf",
      lastReadAt: "Mượn tại thư viện trường",
      pages: [
        {
          pageNumber: 1,
          chapterTitle: item.title,
          content: item.description,
        },
      ],
    };
    setAdminModalState({ book: targetBook, mode });
  };

  const libraryBookCount = bookItems.filter((b) => b.isLibraryBook).length;
  const availableLibraryCount = bookItems.filter(
    (b) => b.isLibraryBook && b.status !== "BORROWED"
  ).length;
  const borrowedLibraryCount = bookItems.filter(
    (b) => b.isLibraryBook && b.status === "BORROWED"
  ).length;

  return (
    <section className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="p-1.5 rounded-lg bg-[#1B4332]/10 dark:bg-emerald-950/60 text-[#1B4332] dark:text-emerald-400">
              <BookMarked className="w-5 h-5" />
            </span>
            <h2 className="font-serif font-bold text-xl sm:text-2xl text-stone-900 dark:text-stone-100">
              Kho Sách Thư Viện Trường & Sách Mặc Định
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-[#1B4332] dark:text-emerald-300">
              Tổng cộng: {bookItems.length} đầu sách
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
              Thư viện trường: {libraryBookCount} cuốn ({availableLibraryCount} có sẵn •{" "}
              {borrowedLibraryCount} đang mượn)
            </span>
          </div>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">
            Kết hợp Sách số PDF toàn văn và Sách bản quyền mượn vật lý trực tiếp tại Thư viện trường (thời hạn mượn 14 ngày)
          </p>
        </div>

        {/* Type Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 bg-stone-100 dark:bg-stone-800/80 p-1 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setBookTypeFilter("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              bookTypeFilter === "all"
                ? "bg-[#1B4332] text-white shadow-xs"
                : "text-stone-600 dark:text-stone-300 hover:text-stone-900"
            }`}
          >
            Tất cả ({bookItems.length})
          </button>
          <button
            type="button"
            onClick={() => setBookTypeFilter("library_physical")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer ${
              bookTypeFilter === "library_physical"
                ? "bg-[#1B4332] text-white shadow-xs"
                : "text-stone-600 dark:text-stone-300 hover:text-stone-900"
            }`}
          >
            <Library className="w-3.5 h-3.5" />
            <span>Mượn từ thư viện trường ({libraryBookCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setBookTypeFilter("digital_pdf")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              bookTypeFilter === "digital_pdf"
                ? "bg-[#1B4332] text-white shadow-xs"
                : "text-stone-600 dark:text-stone-300 hover:text-stone-900"
            }`}
          >
            Sách số PDF & Trực tuyến ({bookItems.length - libraryBookCount})
          </button>
        </div>
      </div>

      {/* Category Filters */}
      {categories.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                selectedCategory === cat
                  ? "bg-[#1B4332] text-white shadow-xs font-bold"
                  : "bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700"
              }`}
            >
              {cat === "all" ? "Tất cả thể loại" : cat}
            </button>
          ))}
        </div>
      )}

      {/* Book Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filteredBooks.map((book, idx) => {
          const isBorrowed = book.status === "BORROWED" && Boolean(book.borrowerName);
          const borrowStatusMessage = getLibraryBorrowStatusText(book);

          return (
            <div
              key={`${book.id}-${idx}`}
              className="group relative flex flex-col sm:flex-row rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/90 shadow-sm hover:shadow-md hover:border-[#2D6A4F]/60 transition-all overflow-hidden p-4 sm:p-5 gap-4"
            >
              {/* Book Cover */}
              <div className="w-full sm:w-36 h-52 sm:h-auto shrink-0 relative rounded-xl overflow-hidden bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700/80 shadow-xs">
                {book.coverUrl ? (
                  <img
                    src={book.coverUrl}
                    alt={book.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = "none";
                    }}
                  />
                ) : null}

                {/* Admin Quick Cover Edit Button */}
                {isAuthorizedAdmin && onUpdateLibraryBook && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openAdminModalForBook(book, "cover");
                    }}
                    className="absolute top-2 right-2 px-2 py-1 rounded-lg bg-black/75 hover:bg-black text-white text-[10px] font-bold flex items-center gap-1 backdrop-blur-xs shadow-sm cursor-pointer transition-all"
                    title="Admin: Đổi ảnh bìa sách"
                  >
                    <ImageIcon className="w-3 h-3 text-emerald-300" />
                    <span>Đổi bìa</span>
                  </button>
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent flex flex-col justify-end p-2.5 sm:hidden pointer-events-none">
                  <span className="text-white text-xs font-bold font-serif line-clamp-1">
                    {book.title}
                  </span>
                  <span className="text-white/80 text-[10px]">{book.author}</span>
                </div>
              </div>

              {/* Book Information */}
              <div className="flex-1 flex flex-col justify-between space-y-2.5">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300">
                      {book.category}
                    </span>

                    {book.isLibraryBook ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300/80 dark:border-amber-800 flex items-center gap-1">
                        <Library className="w-3 h-3" />
                        <span>Mượn từ thư viện trường</span>
                      </span>
                    ) : book.isExternalWebBook ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-[#1B4332] dark:text-emerald-300 border border-emerald-300/80 dark:border-emerald-800 flex items-center gap-1">
                        <Globe className="w-3 h-3" />
                        <span>Đọc trực tuyến</span>
                      </span>
                    ) : (
                      <span className="text-[11px] text-[#1B4332] dark:text-emerald-400 font-mono font-medium flex items-center gap-1">
                        <FileText className="w-3 h-3" />
                        <span>PDF Native</span>
                      </span>
                    )}
                  </div>

                  <h3 className="font-serif font-bold text-lg text-stone-900 dark:text-stone-100 group-hover:text-[#1B4332] dark:group-hover:text-emerald-400 transition-colors line-clamp-1">
                    {book.title}
                  </h3>
                  <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
                    Tác giả:{" "}
                    <span className="text-stone-700 dark:text-stone-300 font-semibold">
                      {book.author}
                    </span>
                  </p>

                  <p className="text-xs text-stone-600 dark:text-stone-300 line-clamp-2 leading-relaxed">
                    {book.description}
                  </p>

                  {/* Trạng thái mượn sách thư viện trường cho Học sinh / User */}
                  {book.isLibraryBook && (
                    <div
                      className={`mt-2 p-2.5 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
                        isBorrowed
                          ? "bg-amber-50/90 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200"
                          : "bg-emerald-50/90 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 text-[#1B4332] dark:text-emerald-300"
                      }`}
                    >
                      {isBorrowed ? (
                        <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      )}
                      <span className="leading-snug">{borrowStatusMessage}</span>
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="pt-3 border-t border-stone-100 dark:border-stone-800/80 flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleRead(book)}
                    className="flex-1 min-w-[130px] px-4 py-2 bg-[#1B4332] hover:bg-[#2D6A4F] text-white font-semibold rounded-xl text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer"
                    id={`read-default-book-${book.id}`}
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>
                      {book.isLibraryBook
                        ? "Xem chi tiết & Mượn"
                        : book.isExternalWebBook
                        ? "Mở trang đọc & Tính giờ"
                        : "Đọc ngay"}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 ml-0.5" />
                  </button>

                  {!book.isLibraryBook && !book.isExternalWebBook && book.fileUrl && (
                    <a
                      href={book.fileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-medium transition-colors"
                      title="Mở tệp PDF gốc trong tab mới"
                    >
                      Tệp PDF
                    </a>
                  )}

                  {/* Admin Exclusive Borrowing & Cover Controls */}
                  {isAuthorizedAdmin && onUpdateLibraryBook && book.isLibraryBook && (
                    <>
                      {isBorrowed ? (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateLibraryBook(book.id, {
                              isLibraryBook: true,
                              status: "AVAILABLE",
                              borrowerName: null,
                              borrowedAt: null,
                              dueDate: null,
                            })
                          }
                          className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
                          title="Admin: Xác nhận học sinh đã trả sách về thư viện"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Xác nhận đã trả</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openAdminModalForBook(book, "borrow")}
                          className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
                          title="Admin: Nhập tên học sinh và báo đang mượn (14 ngày)"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Báo đang mượn</span>
                        </button>
                      )}
                    </>
                  )}

                  {isAuthorizedAdmin && onDeleteBook && (
                    confirmDeleteId === book.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteBook(book.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-2.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                        >
                          Xác nhận xóa
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 text-xs font-semibold cursor-pointer"
                        >
                          Hủy
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(book.id)}
                        className="px-2.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                        title="Xóa sách khỏi Tủ sách Mặc định (Chỉ Admin)"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal Admin chỉnh sửa Ảnh bìa & Quản lý Mượn - Trả (14 ngày) */}
      {isAuthorizedAdmin && onUpdateLibraryBook && (
        <LibraryBookAdminModal
          book={adminModalState.book}
          isOpen={Boolean(adminModalState.book)}
          initialMode={adminModalState.mode}
          onClose={() => setAdminModalState({ book: null, mode: "borrow" })}
          onSaveBookUpdates={onUpdateLibraryBook}
        />
      )}
    </section>
  );
}

export { BookLibrary };
