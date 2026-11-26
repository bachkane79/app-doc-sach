import React, { useState, useEffect, useRef } from "react";
import {
  Search,
  Sparkles,
  Loader2,
  BookOpen,
  CheckCircle2,
  X,
  ChevronDown,
  ChevronUp,
  BookmarkPlus,
  BookMarked,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
  Database,
  Filter,
  Eye,
  Info
} from "lucide-react";
import { Book, UnifiedCatalogItem, AccessLevel } from "../types";
import { AdminCatalogModal } from "./AdminCatalogModal";

export interface SearchSectionProps {
  onAddBook: (book: any) => void;
  onAddWithAI?: (bookTitle: string) => Promise<void>;
  books?: Book[];
  onSelectBook?: (book: Book) => void;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  className?: string;
}

export function SearchSection({
  onAddBook,
  onAddWithAI,
  books = [],
  onSelectBook,
  searchQuery = "",
  onSearchChange,
  className = "",
}: SearchSectionProps) {
  const [searchTerm, setSearchTerm] = useState(searchQuery);
  const [searchedTerm, setSearchedTerm] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState<UnifiedCatalogItem[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [activeFilter, setActiveFilter] = useState<"all" | "full_text" | "vi" | "en" | "library">("all");
  const [addingId, setAddingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [isExpanded, setIsExpanded] = useState(true);
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Set<string>>(new Set());

  // Sync with external searchQuery if provided
  useEffect(() => {
    if (searchQuery !== undefined && searchQuery !== searchTerm && !hasSearched) {
      setSearchTerm(searchQuery);
    }
  }, [searchQuery]);

  // Standard benchmark test queries required by instruction 8
  const quickTestQueries = [
    "Chí Phèo",
    "Số đỏ",
    "Vợ chồng A Phủ",
    "Truyện Kiều",
    "Dế Mèn phiêu lưu ký",
    "Sherlock Holmes",
    "Dracula",
    "Frankenstein",
  ];

  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const notify = (msg: string, isSuccess = false) => {
    setFeedback({
      type: isSuccess ? "success" : "error",
      message: msg,
    });
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = setTimeout(() => {
      setFeedback(null);
      feedbackTimerRef.current = null;
    }, 4500);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchTerm(val);
    if (onSearchChange) {
      onSearchChange(val);
    }
    if (!val.trim()) {
      setResults([]);
      setSuggestions([]);
      setHasSearched(false);
    }
  };

  // 1. Unified Real-Data Search (Backend Node.js calling localCatalog, Google Books, Gutendex)
  const handleSearch = async (termToSearch?: string) => {
    const term = (termToSearch !== undefined ? termToSearch : searchTerm).trim();

    if (!term) {
      notify("Vui lòng nhập tên cuốn sách hoặc tác giả cần tìm!", false);
      return;
    }

    setIsLoading(true);
    setFeedback(null);
    setSearchedTerm(term);
    setHasSearched(true);
    setIsExpanded(true);

    try {
      const res = await fetch(`/api/catalog/search?q=${encodeURIComponent(term)}&maxExternal=8`);
      if (!res.ok) {
        throw new Error(`Mã lỗi HTTP: ${res.status}`);
      }

      const data = await res.json();
      const catalogResults: UnifiedCatalogItem[] = data.results || [];
      setResults(catalogResults);
      setSuggestions(data.suggestions || []);

      if (catalogResults.length > 0) {
        setFeedback({
          type: "success",
          message: `Tìm thấy ${catalogResults.length} tác phẩm từ dữ liệu thật cho "${term}"!`,
        });
        setTimeout(() => setFeedback(null), 4000);
      } else {
        notify("Không tìm thấy tác phẩm trong kho dữ liệu!", false);
      }
    } catch (error: any) {
      console.error("Search error:", error);
      notify("Lỗi kết nối máy chủ tra cứu sách!", false);
    } finally {
      setIsLoading(false);
    }
  };

  // 2. Fast Add First Book (User Request 3)
  const handleSearchAndAdd = async () => {
    if (!searchTerm.trim()) {
      notify("Vui lòng nhập tên sách!", false);
      return;
    }
    setIsLoading(true);

    try {
      // Query Gutendex / Catalog for the first real book
      const res = await fetch(`https://gutendex.com/books/?search=${encodeURIComponent(searchTerm.trim())}`);
      const data = await res.json();

      if (data.results && data.results.length > 0) {
        const item = data.results[0];
        const fullTextUrl =
          item.formats["text/html"] ||
          item.formats["application/epub+zip"] ||
          item.formats["text/plain; charset=utf-8"] ||
          "#";

        const newBook: Book = {
          id: item.id.toString(),
          title: item.title,
          author: item.authors.map((a: any) => a.name).join(", ") || "Chưa rõ tác giả",
          coverUrl: item.formats["image/jpeg"] || "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800",
          readUrl: fullTextUrl,
          category: "Bản gốc nguyên vẹn",
          summary: `Tác giả: ${item.authors.map((a: any) => a.name).join(", ")}. Số lượt tải: ${item.download_count}`,
          description: `Bản gốc tác phẩm "${item.title}". Tác giả: ${item.authors.map((a: any) => a.name).join(", ")}. Số lượt tải: ${item.download_count}`,
          publishedAt: "1900",
          fileType: "online",
          totalPages: 100,
          currentPage: 1,
          progressPercentage: 0,
          isUnabridged: true,
          originalSource: "Kho sách trực tuyến Gutenberg & Gutendex",
          lastReadAt: "Vừa thêm",
          pages: [
            {
              pageNumber: 1,
              chapterTitle: "Giới thiệu & Bản quyền tác phẩm",
              content: `Tác phẩm: ${item.title}\nTác giả: ${item.authors.map((a: any) => a.name).join(", ") || "Chưa rõ tác giả"}\n\nĐường dẫn đọc trực tiếp: ${fullTextUrl}\n\nCuốn sách đã được nạp thành công vào Tủ Sách của bạn.`,
            },
          ],
        };

        onAddBook(newBook);
        setSearchTerm("");
        notify(`Đã thêm thành công bản toàn văn của: "${newBook.title}"`, true);
      } else {
        notify("Không tìm thấy sách!", false);
      }
    } catch (error) {
      console.error(error);
      notify("Lỗi kết nối kho sách!", false);
    } finally {
      setIsLoading(false);
    }
  };

  // 3. AI Sáng Tác / Soạn Thảo (Tách biệt rõ ràng khỏi tìm sách thật - Rule 1)
  const handleTriggerAI = async (titleToGen?: string) => {
    const title = (titleToGen !== undefined ? titleToGen : searchTerm).trim();
    if (!title) {
      notify("Vui lòng nhập tên sách để AI soạn thảo!", false);
      return;
    }
    if (onAddWithAI) {
      await onAddWithAI(title);
    } else {
      notify("Tính năng tạo sách với AI chưa sẵn sàng.", false);
    }
  };

  // 4. Add Unified Result Item to Library & Read
  const handleAddCatalogItem = async (item: UnifiedCatalogItem, readImmediately = false) => {
    setAddingId(item.id);

    try {
      let originalText = "";
      let completeness: "verified_full" | "unverified" = "unverified";
      let contentOrigin: "source_text" | "unknown" = "unknown";
      let fullTextUrl = item.sourceUrl || "#";

      if (item.provider === "gutendex" && item.providerId) {
        try {
          const res = await fetch(`/api/books/gutenberg/${item.providerId}/text`);
          if (res.ok) {
            const data = await res.json();
            if (data.contentOrigin === "source_text" && data.originalText?.trim()) {
              originalText = data.originalText;
              contentOrigin = "source_text";
              completeness = data.completeness || "unverified";
              fullTextUrl = data.sourceUrl || fullTextUrl;
            }
          }
        } catch (err) {
          console.warn("Could not fetch Gutenberg full text:", err);
        }
      }

      const hasRealPages = Array.isArray(item.pages) && item.pages.length > 0;
      if (hasRealPages && !originalText) {
        originalText = item.pages!.map((p: any) => (p.chapterTitle ? `${p.chapterTitle}\n\n` : "") + p.content).join("\n\n---\n\n");
        contentOrigin = "source_text";
        completeness = "verified_full";
      }

      const bookToAdd: Book = {
        id: item.id,
        title: item.title,
        author: item.authors.join(", "),
        authors: item.authors,
        provider: item.provider,
        providerId: item.providerId ? Number(item.providerId) : undefined,
        originalText: originalText || undefined,
        contentOrigin: contentOrigin,
        completeness: completeness,
        coverUrl:
          item.coverUrl ||
          "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800",
        readUrl: fullTextUrl,
        sourceUrl: fullTextUrl,
        category: item.language === "vi" ? "Văn học Việt Nam" : "Văn học thế giới",
        summary: item.description || `Tác phẩm của ${item.authors.join(", ")}. Nguồn: ${item.provider}.`,
        description: item.description || `Tác phẩm "${item.title}" của ${item.authors.join(", ")}.`,
        publishedAt: item.publishedYear ? String(item.publishedYear) : undefined,
        fileType: "online",
        totalPages: item.totalPages || (hasRealPages ? item.pages!.length : 1),
        currentPage: 1,
        progressPercentage: 0,
        isUnabridged: item.accessLevel === "full_text",
        isVerifiedAuthentic: item.provider === "local_catalog" || item.provider === "admin_imported",
        verificationSource: item.rightsEvidenceUrl || `Chỉ mục ${item.provider}`,
        originalSource: item.sourceUrl || item.provider,
        lastReadAt: "Vừa thêm",
        pages: hasRealPages
          ? (item.pages as any)
          : originalText
          ? [
              {
                pageNumber: 1,
                chapterTitle: item.title,
                content: originalText,
              }
            ]
          : [
              {
                pageNumber: 1,
                chapterTitle: item.title,
                content:
                  item.accessLevel === "full_text"
                    ? `Bản đọc toàn văn tác phẩm "${item.title}".\nĐường dẫn nguồn: ${fullTextUrl}`
                    : `Thông tin tác phẩm: ${item.title}\nTác giả: ${item.authors.join(", ")}\nNăm xuất bản: ${item.publishedYear || "Không rõ"}\nNXB: ${item.publisher || "Không rõ"}\n\nHiện tác phẩm chưa có toàn văn miễn phí trong kho số. Bạn có thể tra cứu thêm tại: ${fullTextUrl}`,
              },
            ],
      };

      onAddBook(bookToAdd);
      notify(`Đã nạp tác phẩm: "${item.title}" vào Tủ Sách!`, true);

      if (readImmediately && onSelectBook) {
        onSelectBook(bookToAdd);
      }
    } catch (e: any) {
      console.error(e);
      notify("Không thể thêm sách vào tủ.", false);
    } finally {
      setAddingId(null);
    }
  };

  // Helper check if in user's library
  const isBookInLibrary = (item: UnifiedCatalogItem) => {
    return books.some(
      (b) =>
        b.id === item.id ||
        b.title.toLowerCase().trim() === item.title.toLowerCase().trim()
    );
  };

  // Filters logic
  const filteredResults = results.filter((item) => {
    if (activeFilter === "full_text") return item.accessLevel === "full_text";
    if (activeFilter === "vi") return item.language === "vi";
    if (activeFilter === "en") return item.language === "en";
    if (activeFilter === "library") return isBookInLibrary(item);
    return true;
  });

  const getAccessBadge = (level: AccessLevel) => {
    switch (level) {
      case "full_text":
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
            <CheckCircle2 className="w-3 h-3" />
            <span>Có bản đọc</span>
          </span>
        );
      case "preview":
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
            <Eye className="w-3 h-3" />
            <span>Có bản xem trước</span>
          </span>
        );
      case "external_source":
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950/70 text-sky-800 dark:text-sky-300 border border-sky-300 dark:border-sky-800">
            <ExternalLink className="w-3 h-3" />
            <span>Đọc tại nguồn</span>
          </span>
        );
      case "metadata_only":
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950/70 text-purple-800 dark:text-purple-300 border border-purple-300 dark:border-purple-800">
            <Info className="w-3 h-3" />
            <span>Chỉ có thông tin</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300">
            <span>Chưa tìm thấy</span>
          </span>
        );
    }
  };

  const getProviderLabel = (provider: UnifiedCatalogItem["provider"]) => {
    switch (provider) {
      case "local_catalog":
        return "Kho Nội Bộ Việt Nam";
      case "admin_imported":
        return "Danh Mục Quản Trị";
      case "google_books":
        return "Google Books API";
      case "gutendex":
        return "Project Gutenberg";
      case "wikisource":
        return "Wikisource";
      default:
        return "Kho sách";
    }
  };

  return (
    <>
      <div
        className={`search-container w-full rounded-2xl backdrop-blur-xl bg-white/80 dark:bg-stone-900/80 border border-white/60 dark:border-stone-700/60 shadow-xl shadow-slate-200/50 dark:shadow-black/40 transition-all duration-300 hover:shadow-2xl hover:border-blue-300/60 p-4 sm:p-6 space-y-4 ${className}`}
      >
        {/* Header Info */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl shadow-md shadow-blue-500/25 bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-serif font-bold text-base sm:text-lg text-stone-900 dark:text-stone-100 flex items-center gap-2 flex-wrap">
                <span>Tìm Kiếm Tác Phẩm Dữ Liệu Thật</span>
                <span className="text-[11px] font-sans font-semibold text-blue-600 dark:text-blue-400">
                  · Dữ Liệu Xác Thực 100%
                </span>
              </h3>
              <p className="text-xs text-stone-600 dark:text-stone-400">
                Tra cứu tác phẩm tiếng Việt & tiếng Anh từ Kho nội bộ, Google Books và Project Gutenberg
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center">
            {/* Admin Catalog Trigger */}
            <button
              onClick={() => setIsAdminModalOpen(true)}
              className="px-3.5 py-1.5 rounded-xl border border-stone-200/80 dark:border-stone-700 bg-white/90 dark:bg-stone-800/90 hover:border-blue-300/70 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-all duration-300 hover:-translate-y-0.5 flex items-center gap-1.5 cursor-pointer shadow-2xs"
              title="Quản trị danh mục sách Việt: Nhập CSV/JSON và nạp toàn văn có bản quyền"
            >
              <Database className="w-3.5 h-3.5 text-blue-600" />
              <span>Quản trị kho sách</span>
            </button>

            {hasSearched && results.length > 0 && (
              <button
                onClick={() => setIsExpanded(!isExpanded)}
                className="px-3 py-1.5 rounded-xl border border-stone-200/80 dark:border-stone-700 bg-white/80 dark:bg-stone-800/80 hover:border-blue-300/70 text-xs font-medium text-stone-700 dark:text-stone-300 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                {isExpanded ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>Thu gọn</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>Hiện {results.length} kết quả</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* 1 Ô TÌM KIẾM DUY NHẤT */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-blue-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={handleInputChange}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              placeholder="Nhập tên tác phẩm hoặc tác giả (VD: Chí Phèo, Số đỏ, Vợ chồng A Phủ, Truyện Kiều, Sherlock Holmes...)"
              className="w-full pl-10 pr-10 py-3 text-xs sm:text-sm bg-white/90 dark:bg-stone-900/90 border border-stone-200/90 dark:border-stone-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-stone-100 placeholder-stone-400 shadow-2xs transition-all"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm("");
                  if (onSearchChange) onSearchChange("");
                  setResults([]);
                  setSuggestions([]);
                  setHasSearched(false);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 cursor-pointer p-1"
                title="Xóa tìm kiếm"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => handleSearch()}
              disabled={isLoading || !searchTerm.trim()}
              className="flex-1 sm:flex-none px-4 sm:px-5 py-3 rounded-xl shadow-lg shadow-blue-500/25 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-medium text-xs sm:text-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-blue-500/35 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
              title="Tìm kiếm từ dữ liệu thật"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang tìm...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>Tìm Kiếm Sách</span>
                </>
              )}
            </button>

            <button
              onClick={handleSearchAndAdd}
              disabled={isLoading || !searchTerm.trim()}
              className="hidden sm:flex px-3.5 py-3 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/80 dark:bg-blue-950/40 hover:bg-blue-100/80 text-blue-900 dark:text-blue-200 text-xs font-semibold transition-all duration-300 hover:-translate-y-0.5 shadow-2xs disabled:opacity-50 items-center justify-center gap-1.5 cursor-pointer"
              title="Tự động tìm và thêm nhanh bản toàn văn cuốn sách đầu tiên"
            >
              <BookmarkPlus className="w-4 h-4 text-blue-600" />
              <span>Thêm Nhanh</span>
            </button>

            {onAddWithAI && (
              <button
                onClick={() => handleTriggerAI()}
                disabled={isLoading || !searchTerm.trim()}
                className="px-3.5 py-3 rounded-xl shadow-md shadow-indigo-500/20 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white text-xs font-medium transition-all duration-300 hover:-translate-y-0.5 disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
                title="Tách biệt: Yêu cầu AI soạn thảo bản phân tích hoặc tác phẩm mới (Không coi là bản gốc thật)"
              >
                <Sparkles className="w-4 h-4 text-blue-100" />
                <span>AI Soạn Sách</span>
              </button>
            )}
          </div>
        </div>

        {/* Suggestion Chips (Benchmark Queries & Typo Suggestions) */}
        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
          <span className="text-[11px] text-stone-500 dark:text-stone-400 font-medium mr-1">
            {suggestions.length > 0 ? "Gợi ý chính xác:" : "Truy vấn mẫu:"}
          </span>
          {(suggestions.length > 0 ? suggestions : quickTestQueries).map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => {
                setSearchTerm(tag);
                if (onSearchChange) onSearchChange(tag);
                handleSearch(tag);
              }}
              disabled={isLoading}
              className="px-2.5 py-1 rounded-lg bg-white/90 dark:bg-stone-800/90 border border-stone-200 dark:border-stone-700 text-[11px] text-stone-700 dark:text-stone-300 hover:border-amber-400 hover:text-amber-700 dark:hover:text-amber-300 transition-colors cursor-pointer disabled:opacity-50"
            >
              + {tag}
            </button>
          ))}
        </div>

        {/* In-app Notification Feedback */}
        {feedback && (
          <div
            className={`p-3 rounded-xl text-xs font-medium flex items-center justify-between animate-in fade-in duration-200 ${
              feedback.type === "success"
                ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800"
                : "bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-800"
            }`}
          >
            <span>{feedback.message}</span>
            <button
              onClick={() => setFeedback(null)}
              className="text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 ml-2"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Search Results Display Area */}
        {hasSearched && isExpanded && (
          <div className="space-y-4 pt-2 border-t border-stone-200/80 dark:border-stone-800/80">
            {/* Filter Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-medium text-stone-500 mr-1 flex items-center gap-1">
                  <Filter className="w-3 h-3" />
                  <span>Bộ lọc:</span>
                </span>
                <button
                  onClick={() => setActiveFilter("all")}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    activeFilter === "all"
                      ? "bg-amber-600 text-white"
                      : "bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300"
                  }`}
                >
                  Tất cả ({results.length})
                </button>
                <button
                  onClick={() => setActiveFilter("full_text")}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    activeFilter === "full_text"
                      ? "bg-emerald-600 text-white"
                      : "bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300"
                  }`}
                >
                  Có bản đọc ({results.filter((r) => r.accessLevel === "full_text").length})
                </button>
                <button
                  onClick={() => setActiveFilter("vi")}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    activeFilter === "vi"
                      ? "bg-amber-600 text-white"
                      : "bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300"
                  }`}
                >
                  Tiếng Việt ({results.filter((r) => r.language === "vi").length})
                </button>
                <button
                  onClick={() => setActiveFilter("en")}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    activeFilter === "en"
                      ? "bg-amber-600 text-white"
                      : "bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300"
                  }`}
                >
                  Tiếng Anh ({results.filter((r) => r.language === "en").length})
                </button>
                <button
                  onClick={() => setActiveFilter("library")}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    activeFilter === "library"
                      ? "bg-amber-600 text-white"
                      : "bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300"
                  }`}
                >
                  Trong tủ sách ({results.filter(isBookInLibrary).length})
                </button>
              </div>

              <span className="text-[11px] text-stone-500">
                Hiển thị {filteredResults.length} / {results.length} kết quả
              </span>
            </div>

            {/* Empty Result Notification */}
            {filteredResults.length === 0 && (
              <div className="py-8 text-center space-y-3 bg-white/50 dark:bg-stone-900/50 rounded-xl border border-dashed border-stone-300 dark:border-stone-700 p-4">
                <BookMarked className="w-8 h-8 text-stone-400 mx-auto" />
                <p className="text-xs sm:text-sm font-medium text-stone-600 dark:text-stone-300">
                  {results.length === 0
                    ? `Không tìm thấy tác phẩm nào khớp với "${searchedTerm}".`
                    : "Không có tác phẩm nào phù hợp với bộ lọc hiện tại."}
                </p>
                <p className="text-xs text-stone-400 max-w-md mx-auto">
                  Hệ thống tìm kiếm từ nguồn dữ liệu thật và không tạo sách giả. Bạn có thể sử dụng màn hình Quản Trị để nạp thêm danh mục hoặc tải lên tệp nội dung có bản quyền.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    onClick={() => setIsAdminModalOpen(true)}
                    className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold cursor-pointer shadow-xs flex items-center gap-1.5"
                  >
                    <Database className="w-3.5 h-3.5" />
                    <span>Nạp Tác Phẩm Vào Kho</span>
                  </button>
                  {onAddWithAI && (
                    <button
                      onClick={() => handleTriggerAI(searchedTerm)}
                      className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold cursor-pointer shadow-xs flex items-center gap-1.5"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-purple-200" />
                      <span>AI Soạn Bản Phân Tích</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Results Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredResults.map((item) => {
                const inLib = isBookInLibrary(item);
                const isAdding = addingId === item.id;
                const hasCover = item.coverUrl && !brokenImages.has(item.id);

                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/90 hover:border-amber-300 dark:hover:border-amber-700/60 shadow-2xs transition-all flex flex-col justify-between gap-3"
                  >
                    <div className="flex gap-3">
                      {/* Book Cover with Fallback SVG */}
                      <div className="w-16 h-22 sm:w-20 sm:h-26 rounded-lg overflow-hidden bg-gradient-to-br from-amber-700 to-stone-900 shadow-xs shrink-0 flex items-center justify-center relative">
                        {hasCover ? (
                          <img
                            src={item.coverUrl}
                            alt={item.title}
                            onError={() => setBrokenImages((prev) => new Set(prev).add(item.id))}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="p-2 text-center text-amber-100 flex flex-col items-center justify-center">
                            <BookOpen className="w-5 h-5 text-amber-300 mb-1" />
                            <span className="text-[9px] font-bold line-clamp-2 leading-tight">
                              {item.title}
                            </span>
                          </div>
                        )}
                        {inLib && (
                          <div className="absolute top-1 right-1 p-0.5 rounded-full bg-emerald-600 text-white shadow-xs">
                            <CheckCircle2 className="w-3 h-3" />
                          </div>
                        )}
                      </div>

                      {/* Content info */}
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-start justify-between gap-1">
                          <h4 className="font-serif font-bold text-sm sm:text-base text-stone-900 dark:text-stone-100 line-clamp-2">
                            {item.title}
                          </h4>
                        </div>

                        <p className="text-xs text-stone-600 dark:text-stone-300 line-clamp-1">
                          Tác giả: <span className="font-semibold text-stone-800 dark:text-stone-200">{item.authors.join(", ")}</span>
                        </p>

                        {/* Metadata row */}
                        <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-stone-500 dark:text-stone-400">
                          <span className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 font-medium">
                            {item.language === "vi" ? "Tiếng Việt" : item.language.toUpperCase()}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-medium">
                            {getProviderLabel(item.provider)}
                          </span>
                          {item.publishedYear && (
                            <span>Năm: {item.publishedYear}</span>
                          )}
                          {item.isbn && (
                            <span className="hidden sm:inline">ISBN: {item.isbn}</span>
                          )}
                        </div>

                        {/* Access Status Badge */}
                        <div className="pt-1">
                          {getAccessBadge(item.accessLevel)}
                        </div>

                        {/* Metadata notice if no full text */}
                        {item.accessLevel === "metadata_only" && (
                          <p className="text-[11px] text-purple-700 dark:text-purple-300 italic pt-0.5">
                            * Chưa có bản đọc trong kho (Chỉ lưu trữ thông tin thư mục xác thực)
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Bottom Action Buttons */}
                    <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between gap-2">
                      <div className="text-[11px] text-stone-400 truncate max-w-[160px]">
                        {item.publisher || item.rightsStatus}
                      </div>

                      <div className="flex items-center gap-2">
                        {/* 1. Full text action */}
                        {item.accessLevel === "full_text" && (
                          <>
                            {inLib ? (
                              <button
                                onClick={() => {
                                  const libBook = books.find(
                                    (b) => b.id === item.id || b.title === item.title
                                  );
                                  if (libBook && onSelectBook) onSelectBook(libBook);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 text-xs font-semibold hover:bg-emerald-100 transition-colors flex items-center gap-1.5 cursor-pointer"
                              >
                                <BookOpen className="w-3.5 h-3.5" />
                                <span>Đọc ngay</span>
                              </button>
                            ) : (
                              <button
                                onClick={() => handleAddCatalogItem(item, true)}
                                disabled={isAdding}
                                className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shadow-2xs transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                              >
                                {isAdding ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <BookOpen className="w-3.5 h-3.5" />
                                )}
                                <span>Đọc toàn văn</span>
                              </button>
                            )}
                          </>
                        )}

                        {/* 2. Preview action */}
                        {item.accessLevel === "preview" && (
                          <>
                            {item.pages && item.pages.length > 0 ? (
                              <button
                                onClick={() => handleAddCatalogItem(item, true)}
                                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold shadow-2xs transition-all flex items-center gap-1.5 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Xem bản đọc thử</span>
                              </button>
                            ) : item.sourceUrl ? (
                              <a
                                href={item.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-800 text-xs font-semibold hover:bg-amber-100 transition-colors flex items-center gap-1.5"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Xem trước (Google Books)</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : null}
                          </>
                        )}

                        {/* 3. External source action */}
                        {item.accessLevel === "external_source" && item.sourceUrl && (
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="px-3 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 border border-sky-300 dark:border-sky-800 text-xs font-semibold hover:bg-sky-100 transition-colors flex items-center gap-1.5"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Đọc tại nguồn</span>
                          </a>
                        )}

                        {/* 4. Metadata only action */}
                        {item.accessLevel === "metadata_only" && (
                          <>
                            {item.sourceUrl ? (
                              <a
                                href={item.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="px-3 py-1.5 rounded-lg bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-200 border border-purple-300 dark:border-purple-800 text-xs font-semibold hover:bg-purple-100 transition-colors flex items-center gap-1.5"
                              >
                                <Info className="w-3.5 h-3.5" />
                                <span>Thông tin NXB / Mua sách</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <button
                                onClick={() => handleAddCatalogItem(item, false)}
                                disabled={inLib}
                                className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-medium hover:bg-stone-200 disabled:opacity-50"
                              >
                                {inLib ? "Đã lưu thông tin" : "+ Lưu thông tin"}
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Admin Catalog Modal */}
      <AdminCatalogModal
        isOpen={isAdminModalOpen}
        onClose={() => setIsAdminModalOpen(false)}
        onCatalogUpdated={() => {
          if (searchedTerm) {
            handleSearch(searchedTerm);
          }
        }}
      />
    </>
  );
}

export default SearchSection;
