import React, { useState, useEffect } from "react";
import {
  Globe,
  Search,
  BookOpen,
  Sparkles,
  X,
  Loader2,
  Plus,
  Check,
  Flame,
  Layers,
  BookMarked,
  ArrowRight,
  RefreshCw,
  Library,
  Download,
  ExternalLink,
  Link,
  FileText,
  ShieldCheck,
  ShieldAlert,
  AlertCircle,
  Bookmark,
  Compass,
  ShoppingBag,
} from "lucide-react";
import { Book } from "../types";
import { UNABRIDGED_BOOKS } from "../data/unabridgedBooks";
import { CURATED_ONLINE_CATALOG } from "../data/onlineBooks";

interface OnlineLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddBookToLibrary: (book: Book) => void;
  existingBookTitles: string[];
  isAiConfigured: boolean;
  initialSearchQuery?: string;
  onReadImmediately?: (book: Book) => void;
}

interface GutenbergSearchResult {
  gutenbergId: number;
  providerId?: number;
  title: string;
  author: string;
  authors?: string[];
  subjects?: string[];
  downloadCount?: number;
  coverUrl?: string;
  textUrl?: string;
  sourceUrl?: string;
}

interface PopularGutenbergItem {
  gutenbergId: number;
  title: string;
  author: string;
  category: string;
  coverUrl: string;
  description: string;
  estimatedPages: number;
  estimatedWords: number;
}

export const OnlineLibraryModal: React.FC<OnlineLibraryModalProps> = ({
  isOpen,
  onClose,
  onAddBookToLibrary,
  existingBookTitles,
  isAiConfigured,
  initialSearchQuery = "",
  onReadImmediately,
}) => {
  const [activeTab, setActiveTab] = useState<"universal" | "unabridged" | "gutenberg" | "direct" | "curated" | "custom">("universal");

  // Universal Search state (Kho Sách Trực Tuyến Toàn Cầu)
  const [universalQuery, setUniversalQuery] = useState(initialSearchQuery);
  const [universalResults, setUniversalResults] = useState<any[]>([]);
  const [isSearchingUniversal, setIsSearchingUniversal] = useState(false);
  const [hasSearchedUniversal, setHasSearchedUniversal] = useState(false);
  const [universalError, setUniversalError] = useState<string | null>(null);

  // AI Deep Find Original state (AI Thẩm định bản quyền & Tìm bản gốc)
  const [isAiFinding, setIsAiFinding] = useState(false);
  const [aiFindingTarget, setAiFindingTarget] = useState<string | null>(null);
  const [aiFindResult, setAiFindResult] = useState<{
    book: Book;
    copyrightStatus: string;
    isUnabridged: boolean;
    message: string;
    isVerifiedAuthentic?: boolean;
    completenessScore?: string;
    verificationSource?: string;
    authenticityDetails?: string;
  } | null>(null);
  const [aiFindError, setAiFindError] = useState<string | null>(null);

  // Gutenberg Popular List
  const [popularGutenberg, setPopularGutenberg] = useState<PopularGutenbergItem[]>([]);
  const [loadingPopular, setLoadingPopular] = useState(false);

  // Gutenberg Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [gutenbergResults, setGutenbergResults] = useState<GutenbergSearchResult[]>([]);
  const [isSearchingGutenberg, setIsSearchingGutenberg] = useState(false);
  const [hasSearchedGutenberg, setHasSearchedGutenberg] = useState(false);
  const [gutenbergSearchError, setGutenbergSearchError] = useState<string | null>(null);

  // Direct URL / Wikisource state
  const [directSourceType, setDirectSourceType] = useState<"wikisource" | "gutenberg" | "url">("wikisource");
  const [directInput, setDirectInput] = useState("");
  const [directTitle, setDirectTitle] = useState("");
  const [directAuthor, setDirectAuthor] = useState("");
  const [isFetchingDirect, setIsFetchingDirect] = useState(false);
  const [directError, setDirectError] = useState<string | null>(null);

  // Custom AI Generator state
  const [customTitle, setCustomTitle] = useState("");
  const [customAuthor, setCustomAuthor] = useState("");
  const [customCategory, setCustomCategory] = useState("Tri thức & Văn học");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatingBookTitle, setGeneratingBookTitle] = useState<string | null>(null);
  const [generateError, setGenerateError] = useState<string | null>(null);

  // Loading indicator for fetching a book
  const [fetchingBookId, setFetchingBookId] = useState<string | number | null>(null);

  // Success toast
  const [addedBookTitle, setAddedBookTitle] = useState<string | null>(null);

  // Project Gutenberg direct reading state
  const [loadingSourceBookId, setLoadingSourceBookId] = useState<number | null>(null);
  const [sourceBookError, setSourceBookError] = useState<string>("");
  const [_selectedBook, setSelectedBook] = useState<Book | null>(null);

  // Quick suggestion chips
  const quickSearchSuggestions = [
    "Chí Phèo",
    "Số Đỏ",
    "Dế Mèn Phiêu Lưu Ký",
    "Truyện Kiều",
    "Tắt Đèn",
    "Harry Potter",
    "Nhà Giả Kim",
    "Frankenstein",
    "Sherlock Holmes",
    "Dracula",
    "Bố Già",
    "Hoàng Tử Bé",
  ];

  // Initialize or react to search query
  useEffect(() => {
    if (isOpen) {
      if (initialSearchQuery && initialSearchQuery.trim()) {
        setUniversalQuery(initialSearchQuery.trim());
        setActiveTab("universal");
        handleSearchUniversal(initialSearchQuery.trim());
      } else if (universalResults.length === 0) {
        // Load initial catalog
        handleSearchUniversal("");
      }

      // Load popular Gutenberg books
      setLoadingPopular(true);
      fetch("/api/books/gutenberg/popular")
        .then((r) => r.json())
        .then((data) => {
          if (data.books) setPopularGutenberg(data.books);
        })
        .catch(console.error)
        .finally(() => setLoadingPopular(false));
    }
  }, [isOpen, initialSearchQuery]);

  // Universal Search Handler
  const handleSearchUniversal = async (queryText: string) => {
    setIsSearchingUniversal(true);
    setUniversalError(null);
    setHasSearchedUniversal(true);
    try {
      const res = await fetch(
        `/api/books/universal-search?q=${encodeURIComponent(queryText.trim())}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể tìm kiếm sách trực tuyến.");
      setUniversalResults(data.results || []);
    } catch (err: any) {
      setUniversalError(err.message || "Lỗi khi tìm kiếm sách trực tuyến toàn cầu.");
    } finally {
      setIsSearchingUniversal(false);
    }
  };

  // AI Deep Find Original Handler
  const handleAiFindOriginal = async (customTarget?: string) => {
    const target = (customTarget || universalQuery).trim();
    if (!target) return;
    setIsAiFinding(true);
    setAiFindingTarget(target);
    setAiFindError(null);
    setAiFindResult(null);

    try {
      const res = await fetch("/api/books/ai-find-original", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: target }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "AI không thể tìm bản gốc cuốn sách này lúc này.");
      }
      let normalizedData = data;
      if (!data.book && (data.title || data.chapters)) {
        const pages = (data.chapters || []).map((c: any, i: number) => ({
          pageNumber: i + 1,
          chapterTitle: c.chapterTitle,
          content: c.content,
        }));
        normalizedData = {
          ...data,
          book: {
            id: `ai-find-${Date.now()}`,
            title: data.title,
            author: data.author || "Tác giả",
            category: data.category || "Văn học",
            coverUrl: data.coverUrl || "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800",
            description: data.summary || "",
            totalPages: pages.length || 1,
            currentPage: 1,
            progressPercentage: 0,
            fileType: "online" as const,
            isUnabridged: data.copyrightStatus === "free_public_domain",
            originalSource: data.copyrightStatus === "free_public_domain" ? "Toàn văn bản gốc nguyên tác" : "Bản đọc thử & nghiên cứu",
            copyrightStatus: data.copyrightStatus,
            copyrightNotice: data.copyrightNotice,
            officialPurchaseNotice: data.officialPurchaseNotice,
            pages,
          },
        };
      }
      setAiFindResult(normalizedData);
    } catch (err: any) {
      setAiFindError(err.message || "Đã xảy ra lỗi khi AI tìm kiếm và thẩm định sách.");
    } finally {
      setIsAiFinding(false);
    }
  };

  // Fetch item from Universal search
  const handleFetchUniversalItem = async (item: any) => {
    setFetchingBookId(item.id);
    setUniversalError(null);
    try {
      let bookToAdd: Book | null = null;
      if (item.source === "catalog" || (item.source === "wikisource" && item.wikisourceTitle)) {
        const res = await fetch("/api/books/fetch-internet", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: item.id,
            wikisourceTitle: item.wikisourceTitle,
            title: item.title,
            author: item.author,
            category: item.category,
            coverUrl: item.coverUrl,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Không thể tải từ kho bản gốc.");
        bookToAdd = data.book;
      } else if (item.source === "gutenberg" && item.gutenbergId) {
        const res = await fetch("/api/books/fetch-internet", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            gutenbergId: item.gutenbergId,
            title: item.title,
            author: item.author,
            category: item.category,
            coverUrl: item.coverUrl,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Không thể tải từ Gutenberg.");
        bookToAdd = data.book;
      } else {
        // Open Library or unknown: Ask AI to find official original and evaluate copyright
        const res = await fetch("/api/books/ai-find-original", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: `${item.title} ${item.author || ""}` }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Không thể tìm bản gốc tác phẩm.");
        bookToAdd = data.book || (data.chapters ? {
          id: `ai-find-${Date.now()}`,
          title: data.title || item.title,
          author: data.author || item.author || "Tác giả",
          category: data.category || item.category || "Văn học",
          coverUrl: item.coverUrl || "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800",
          description: data.summary || item.description || "",
          totalPages: (data.chapters || []).length || 1,
          currentPage: 1,
          progressPercentage: 0,
          fileType: "online" as const,
          isUnabridged: data.copyrightStatus === "free_public_domain",
          originalSource: data.copyrightStatus === "free_public_domain" ? "Toàn văn bản gốc nguyên tác" : "Bản đọc thử & nghiên cứu",
          pages: (data.chapters || []).map((c: any, i: number) => ({
            pageNumber: i + 1,
            chapterTitle: c.chapterTitle,
            content: c.content,
          })),
        } : null);
      }

      if (bookToAdd) {
        onAddBookToLibrary(bookToAdd);
        setAddedBookTitle(bookToAdd.title);
        setTimeout(() => setAddedBookTitle(null), 3500);
      }
    } catch (err: any) {
      setUniversalError(err.message || "Lỗi khi tải bản gốc tác phẩm.");
    } finally {
      setFetchingBookId(null);
    }
  };

  const isBookAlreadyAdded = (title: string) => {
    return existingBookTitles.some(
      (t) => t.trim().toLowerCase() === title.trim().toLowerCase()
    );
  };

  // 1. Add an existing Unabridged Book directly
  const handleAddUnabridgedBook = (book: Book) => {
    onAddBookToLibrary(book);
    setAddedBookTitle(book.title);
    setTimeout(() => setAddedBookTitle(null), 3000);
  };

  // 2. Fetch and add an unabridged book from Project Gutenberg via ID
  const handleFetchGutenbergBook = async (item: {
    gutenbergId: number;
    title: string;
    author: string;
    category?: string;
    coverUrl?: string;
  }) => {
    setFetchingBookId(item.gutenbergId);
    setGutenbergSearchError(null);

    try {
      const res = await fetch("/api/books/fetch-internet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gutenbergId: item.gutenbergId,
          title: item.title,
          author: item.author,
          category: item.category || "Văn học cổ điển thế giới",
          coverUrl: item.coverUrl,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể tải sách từ Project Gutenberg.");
      }

      onAddBookToLibrary(data.book);
      setAddedBookTitle(data.book.title);
      setTimeout(() => setAddedBookTitle(null), 3000);
    } catch (err: any) {
      setGutenbergSearchError(err.message || "Lỗi khi tải bản gốc sách từ Gutenberg.");
    } finally {
      setFetchingBookId(null);
    }
  };

  // Mở và tải bản văn từ nguồn thật theo API /api/books/gutenberg/:id/text
  async function openSourceBook(providerId: number) {
    setLoadingSourceBookId(providerId);
    setSourceBookError("");
    try {
      const response = await fetch(
        `/api/books/gutenberg/${providerId}/text`
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Không tải được nội dung.");
      }
      if (
        data.contentOrigin !== "source_text" ||
        !data.originalText?.trim()
      ) {
        throw new Error("Không có nội dung từ nguồn thật.");
      }
      setSelectedBook(data);

      const authorName = Array.isArray(data.authors) ? data.authors.join(", ") : (data.author || "Tác giả Project Gutenberg");
      const bookToSave: Book = {
        id: data.id || `gutenberg-${providerId}`,
        provider: data.provider || "gutenberg",
        providerId: data.providerId || providerId,
        title: data.title,
        author: authorName,
        authors: data.authors,
        originalText: data.originalText,
        contentOrigin: "source_text",
        completeness: data.completeness || "unverified",
        sourceUrl: data.sourceUrl || `https://www.gutenberg.org/ebooks/${providerId}`,
        contentUrl: data.contentUrl,
        category: "Văn học cổ điển (Gutenberg)",
        coverUrl: "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800",
        description: `Bản gốc nguyên văn từ Project Gutenberg (eBook #${providerId}). Tác phẩm: ${data.title}. Tác giả: ${authorName}.`,
        totalPages: 1,
        currentPage: 1,
        progressPercentage: 0,
        fileType: "online",
        isUnabridged: true,
        lastReadAt: "Vừa xong",
        pages: [
          {
            pageNumber: 1,
            chapterTitle: data.title,
            content: data.originalText,
          }
        ]
      };

      // Lưu metadata và nội dung vào kho lưu trữ thực tế của dự án
      onAddBookToLibrary(bookToSave);
      setAddedBookTitle(bookToSave.title);
      setTimeout(() => setAddedBookTitle(null), 3000);

      if (onReadImmediately) {
        onReadImmediately(bookToSave);
        onClose();
      }
    } catch (error) {
      setSourceBookError(
        error instanceof Error ? error.message : "Lỗi không xác định"
      );
    } finally {
      setLoadingSourceBookId(null);
    }
  }

  // 3. Search Project Gutenberg (Gutendex API)
  const handleSearchGutenberg = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchQuery.trim()) return;

    setIsSearchingGutenberg(true);
    setGutenbergSearchError(null);
    setSourceBookError("");
    setHasSearchedGutenberg(true);

    try {
      const response = await fetch(
        `/api/books/search?q=${encodeURIComponent(searchQuery.trim())}`
      );
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || "Không thể kết nối đến Project Gutenberg.");
      }
      const data = await response.json();
      const items = (data.results || []).map((b: any) => ({
        gutenbergId: b.providerId || Number(String(b.id).replace(/\D/g, "")),
        providerId: b.providerId || Number(String(b.id).replace(/\D/g, "")),
        title: b.title,
        author: Array.isArray(b.authors) ? b.authors.join(", ") : (b.author || "Khuyết danh"),
        authors: b.authors || [],
        sourceUrl: b.sourceUrl,
        coverUrl: "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800",
        downloadCount: b.downloadCount,
        subjects: b.languages ? [`Ngôn ngữ: ${b.languages.join(", ")}`] : [],
      }));
      setGutenbergResults(items);
    } catch (err: any) {
      setGutenbergSearchError(err.message || "Lỗi khi tìm kiếm trên Project Gutenberg.");
    } finally {
      setIsSearchingGutenberg(false);
    }
  };

  // 4. Fetch from Direct URL / Wikisource
  const handleFetchDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directInput.trim()) return;

    setIsFetchingDirect(true);
    setDirectError(null);

    try {
      const payload: any = {
        title: directTitle.trim() || undefined,
        author: directAuthor.trim() || undefined,
      };

      if (directSourceType === "wikisource") {
        let pageTitle = directInput.trim();
        // If full URL was pasted, extract page title
        if (pageTitle.includes("wikisource.org/wiki/")) {
          pageTitle = decodeURIComponent(pageTitle.split("wikisource.org/wiki/")[1].split("#")[0]);
        }
        payload.wikisourceTitle = pageTitle;
      } else if (directSourceType === "gutenberg") {
        const idMatch = directInput.match(/\d+/);
        if (!idMatch) throw new Error("Vui lòng nhập mã số eBook ID của Project Gutenberg (ví dụ: 1661).");
        payload.gutenbergId = parseInt(idMatch[0], 10);
      } else {
        payload.url = directInput.trim();
      }

      const res = await fetch("/api/books/fetch-internet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể tải tác phẩm từ đường dẫn.");

      onAddBookToLibrary(data.book);
      setAddedBookTitle(data.book.title);
      setDirectInput("");
      setDirectTitle("");
      setDirectAuthor("");
      setTimeout(() => setAddedBookTitle(null), 3000);
    } catch (err: any) {
      setDirectError(err.message || "Đã xảy ra lỗi khi tải sách từ internet.");
    } finally {
      setIsFetchingDirect(false);
    }
  };

  // 5. Add a curated book
  const handleAddCuratedBook = (item: (typeof CURATED_ONLINE_CATALOG)[0]) => {
    const newBook: Book = {
      ...item,
      id: `online-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      currentPage: 1,
      progressPercentage: 0,
      lastReadAt: new Date().toLocaleDateString("vi-VN"),
      fileType: "online",
    };

    onAddBookToLibrary(newBook);
    setAddedBookTitle(newBook.title);
    setTimeout(() => setAddedBookTitle(null), 3000);
  };

  // 6. AI Generate book
  const handleGenerateAndAddBook = async (bookTitle: string, authorName?: string, subject?: string) => {
    setIsGenerating(true);
    setGeneratingBookTitle(bookTitle);
    setGenerateError(null);

    try {
      const res = await fetch("/api/ai/generate-book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: bookTitle,
          author: authorName || "Tác giả uy tín",
          category: subject || "Văn học & Tri thức",
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể tạo nội dung sách lúc này.");
      }

      const generated = data.book;
      const newBook: Book = {
        id: `ai-gen-${Date.now()}`,
        title: generated.title || bookTitle,
        author: generated.author || authorName || "Tác giả",
        category: generated.category || subject || "Tri thức",
        coverUrl:
          "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800",
        description: generated.description || `Tác phẩm ${bookTitle}.`,
        totalPages: generated.pages ? generated.pages.length : 4,
        currentPage: 1,
        progressPercentage: 0,
        fileType: "online",
        pages: generated.pages || [],
        lastReadAt: new Date().toLocaleDateString("vi-VN"),
      };

      onAddBookToLibrary(newBook);
      setAddedBookTitle(newBook.title);
      setTimeout(() => setAddedBookTitle(null), 3000);
    } catch (err: any) {
      setGenerateError(err.message || "Đã xảy ra lỗi khi tạo sách trực tuyến.");
    } finally {
      setIsGenerating(false);
      setGeneratingBookTitle(null);
    }
  };

  // Kiểm tra điều kiện hiển thị: chỉ render modal khi isOpen = true (sau tất cả các hooks)
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 w-full max-w-5xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="p-5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between bg-stone-50/70 dark:bg-stone-900/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-700 text-white flex items-center justify-center shadow-xs">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-serif font-bold text-lg sm:text-xl text-stone-900 dark:text-stone-100">
                  Kho Sách Toàn Cầu & Bản Gốc Nguyên Vẹn (Internet)
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-950/60 text-violet-800 dark:text-violet-300 text-[10px] font-bold uppercase tracking-wider">
                  100% Unabridged
                </span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Đọc nguyên tác tác phẩm từ Wikisource & Project Gutenberg — không tóm tắt, trọn vẹn từng trang & câu thơ
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Strip */}
        <div className="flex items-center gap-2 px-5 pt-3 border-b border-stone-200 dark:border-stone-800 bg-stone-50/40 dark:bg-stone-900/40 overflow-x-auto scrollbar-none">
          <button
            onClick={() => setActiveTab("universal")}
            className={`flex items-center gap-2 pb-3 px-3 border-b-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === "universal"
                ? "border-amber-600 text-amber-700 dark:text-amber-400"
                : "border-transparent text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100"
            }`}
          >
            <Globe className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>Kho Sách Trực Tuyến & AI Tìm Bản Gốc</span>
            <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[10px] font-bold">Toàn cầu</span>
          </button>

          <button
            onClick={() => setActiveTab("unabridged")}
            className={`flex items-center gap-2 pb-3 px-3 border-b-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === "unabridged"
                ? "border-violet-700 text-violet-700 dark:text-violet-400"
                : "border-transparent text-stone-600 dark:text-stone-400 hover:text-stone-900"
            }`}
          >
            <BookMarked className="w-4 h-4 text-violet-600" />
            <span>Kiệt tác Bản gốc sẵn sàng ({UNABRIDGED_BOOKS.length})</span>
          </button>

          <button
            onClick={() => setActiveTab("gutenberg")}
            className={`flex items-center gap-2 pb-3 px-3 border-b-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === "gutenberg"
                ? "border-violet-700 text-violet-700 dark:text-violet-400"
                : "border-transparent text-stone-600 dark:text-stone-400 hover:text-stone-900"
            }`}
          >
            <Search className="w-4 h-4 text-amber-600" />
            <span>Tìm kiếm Project Gutenberg (70.000+ sách)</span>
          </button>

          <button
            onClick={() => setActiveTab("direct")}
            className={`flex items-center gap-2 pb-3 px-3 border-b-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === "direct"
                ? "border-violet-700 text-violet-700 dark:text-violet-400"
                : "border-transparent text-stone-600 dark:text-stone-400 hover:text-stone-900"
            }`}
          >
            <Link className="w-4 h-4 text-sky-600" />
            <span>Tải từ Link Internet / Wikisource</span>
          </button>

          <button
            onClick={() => setActiveTab("curated")}
            className={`flex items-center gap-2 pb-3 px-3 border-b-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === "curated"
                ? "border-violet-700 text-violet-700 dark:text-violet-400"
                : "border-transparent text-stone-600 dark:text-stone-400 hover:text-stone-900"
            }`}
          >
            <Library className="w-4 h-4 text-emerald-600" />
            <span>Sách chọn lọc khác ({CURATED_ONLINE_CATALOG.length})</span>
          </button>

          <button
            onClick={() => setActiveTab("custom")}
            className={`flex items-center gap-2 pb-3 px-3 border-b-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === "custom"
                ? "border-violet-700 text-violet-700 dark:text-violet-400"
                : "border-transparent text-stone-600 dark:text-stone-400 hover:text-stone-900"
            }`}
          >
            <Sparkles className="w-4 h-4 text-pink-600" />
            <span>Sinh sách bằng AI</span>
          </button>
        </div>

        {/* Toast Notification */}
        {addedBookTitle && (
          <div className="mx-5 mt-4 p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl text-emerald-800 dark:text-emerald-300 text-xs font-medium flex items-center justify-between shadow-xs animate-in fade-in duration-200">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-600" />
              <span>Đã thêm thành công kiệt tác "{addedBookTitle}" vào Thư viện của bạn!</span>
            </div>
            <button
              onClick={onClose}
              className="underline hover:text-emerald-900 font-bold ml-2 cursor-pointer"
            >
              Đóng và Đọc ngay
            </button>
          </div>
        )}

        {/* Error notifications */}
        {gutenbergSearchError && (
          <div className="mx-5 mt-4 p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl text-rose-800 dark:text-rose-300 text-xs font-medium">
            {gutenbergSearchError}
          </div>
        )}
        {directError && (
          <div className="mx-5 mt-4 p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl text-rose-800 dark:text-rose-300 text-xs font-medium">
            {directError}
          </div>
        )}

        {/* Content Area */}
        <div className="p-5 overflow-y-auto flex-1 space-y-6">
          {/* TAB: UNIVERSAL ONLINE SEARCH & AI DEEP FIND (Kho Sách Trực Tuyến Toàn Cầu) */}
          {activeTab === "universal" && (
            <div className="space-y-6">
              {/* Search Hero Box */}
              <div className="p-5 rounded-2xl bg-gradient-to-br from-amber-500/10 via-stone-100 to-violet-500/10 dark:from-amber-950/20 dark:via-stone-900/60 dark:to-violet-950/20 border border-amber-200/80 dark:border-amber-900/40 space-y-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center shadow-xs">
                    <Compass className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-serif font-bold text-base text-stone-900 dark:text-stone-100">
                      Kho Sách Trực Tuyến Toàn Cầu & AI Tìm Bản Gốc
                    </h3>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      Tra cứu bất kỳ cuốn sách nào. Nếu tác phẩm thuộc phạm vi công cộng (miễn phí bản quyền), AI sẽ tìm bản gốc chính thức 100% nguyên tác. Nếu là sách bản quyền thương mại, AI sẽ chuẩn bị bản đọc thử & nghiên cứu hợp pháp.
                    </p>
                  </div>
                </div>

                {/* Search Form */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (universalQuery.trim()) {
                      handleSearchUniversal(universalQuery.trim());
                    }
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={universalQuery}
                      onChange={(e) => setUniversalQuery(e.target.value)}
                      placeholder="Nhập tên bất kỳ cuốn sách nào (VD: Chí Phèo, Số Đỏ, Dế Mèn, Harry Potter, Frankenstein...)"
                      className="w-full pl-10 pr-10 py-2.5 text-xs sm:text-sm bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 dark:text-stone-100 placeholder-stone-400 shadow-2xs"
                    />
                    {universalQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setUniversalQuery("");
                          handleSearchUniversal("");
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={isSearchingUniversal || !universalQuery.trim()}
                      className="px-4 py-2.5 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 font-semibold text-xs sm:text-sm hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center justify-center gap-1.5 shadow-xs cursor-pointer shrink-0"
                    >
                      {isSearchingUniversal ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Search className="w-4 h-4" />
                      )}
                      <span>Tìm kiếm</span>
                    </button>

                    <button
                      type="button"
                      disabled={isAiFinding || !universalQuery.trim()}
                      onClick={() => handleAiFindOriginal()}
                      className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs sm:text-sm transition-colors shadow-xs disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                      title="Yêu cầu AI thẩm định bản quyền và trích xuất bản gốc chính thức"
                    >
                      {isAiFinding ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Sparkles className="w-4 h-4" />
                      )}
                      <span>AI Tìm Bản Gốc</span>
                    </button>
                  </div>
                </form>

                {/* Quick search suggestions */}
                <div className="flex items-center gap-1.5 flex-wrap pt-1">
                  <span className="text-[11px] text-stone-500 dark:text-stone-400 font-medium mr-1">
                    Gợi ý tra cứu nhanh:
                  </span>
                  {quickSearchSuggestions.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        setUniversalQuery(tag);
                        handleSearchUniversal(tag);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 text-[11px] text-stone-700 dark:text-stone-300 hover:border-amber-400 hover:text-amber-700 dark:hover:text-amber-300 transition-colors cursor-pointer"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>

              {/* AI DEEP FINDING & COPYRIGHT APPRAISAL STATE */}
              {isAiFinding && (
                <div className="p-6 rounded-2xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 flex flex-col items-center justify-center text-center space-y-3 animate-in fade-in duration-200">
                  <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center animate-pulse">
                    <Sparkles className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="font-serif font-bold text-base text-amber-900 dark:text-amber-200">
                      AI đang tìm kiếm bản gốc tác phẩm "{aiFindingTarget}"
                    </h4>
                    <p className="text-xs text-amber-700 dark:text-amber-300 mt-1 max-w-lg">
                      Đang tra cứu cơ sở dữ liệu mở toàn cầu, phân tích tình trạng bản quyền theo luật sở hữu trí tuệ và chuẩn bị toàn văn bản gốc chính thức...
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-amber-800/80 dark:text-amber-300/80 font-medium">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
                    <span>Thẩm định tác giả & kiểm tra phạm vi công cộng...</span>
                  </div>
                </div>
              )}

              {/* AI FIND RESULT SPOTLIGHT */}
              {aiFindResult && !isAiFinding && (
                <div className="rounded-2xl border border-amber-300 dark:border-amber-800/80 bg-white dark:bg-stone-900/90 p-5 shadow-md space-y-4 animate-in fade-in duration-300">
                  <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-800 pb-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-600" />
                      <h4 className="font-serif font-bold text-sm sm:text-base text-stone-900 dark:text-stone-100">
                        Kết quả Thẩm định & Bản Gốc từ Gemini AI
                      </h4>
                    </div>
                    <button
                      onClick={() => setAiFindResult(null)}
                      className="text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 text-xs flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Đóng</span>
                    </button>
                  </div>

                  {/* Copyright status banner */}
                  {aiFindResult.copyrightStatus === "free_public_domain" ? (
                    <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs flex items-start gap-2.5">
                      <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-bold text-emerald-800 dark:text-emerald-300 text-sm">
                          ✓ BẢN GỐC CHÍNH THỨC 100% NGUYÊN TÁC (Phạm vi công cộng / Public Domain)
                        </p>
                        <p className="leading-relaxed">
                          {aiFindResult.book.copyrightNotice ||
                            "Tác phẩm thuộc phạm vi công cộng (đã hết thời hạn bảo hộ bản quyền). Bạn có thể đọc toàn văn bản gốc chính thức 100% miễn phí hợp pháp mà không bị cắt xén hay tóm tắt."}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5">
                      <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-bold text-amber-800 dark:text-amber-300 text-sm">
                          🔒 TÁC PHẨM CÓ BẢN QUYỀN THƯƠNG MẠI
                        </p>
                        <p className="leading-relaxed">
                          {aiFindResult.book.copyrightNotice ||
                            "Tác phẩm này thuộc bản quyền thương mại của tác giả và các đơn vị xuất bản được ủy quyền. Theo luật sở hữu trí tuệ, hệ thống tôn trọng bản quyền và KHÔNG cung cấp bản sao chép lậu toàn văn miễn phí trên Internet. Dưới đây là Bản Đọc Thử & Nghiên Cứu Chuyên Sâu Hợp Pháp gồm chương mở đầu, tóm lược cốt lõi và hệ thống phân tích giá trị tác phẩm."}
                        </p>
                        {aiFindResult.book.officialPurchaseNotice && (
                          <div className="mt-2 pt-2 border-t border-amber-200/60 dark:border-amber-800/60 flex items-center gap-1.5 text-amber-800 dark:text-amber-300 font-medium">
                            <ShoppingBag className="w-3.5 h-3.5" />
                            <span>{aiFindResult.book.officialPurchaseNotice}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Book Card Preview */}
                  <div className="flex flex-col sm:flex-row gap-4 pt-1">
                    <img
                      src={aiFindResult.book.coverUrl}
                      alt={aiFindResult.book.title}
                      className="w-24 h-36 object-cover rounded-xl shadow-xs shrink-0 self-center sm:self-start"
                    />
                    <div className="flex-1 space-y-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        {aiFindResult.isVerifiedAuthentic && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-700 text-white flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3" />
                            Đã Thẩm Định Chính Thống 100%
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            aiFindResult.copyrightStatus === "free_public_domain"
                              ? "bg-emerald-600 text-white"
                              : "bg-amber-600 text-white"
                          }`}
                        >
                          {aiFindResult.copyrightStatus === "free_public_domain"
                            ? "Bản Gốc 100% Toàn Văn (Không Tóm Tắt)"
                            : "Bản Đọc Thử & Nghiên Cứu"}
                        </span>
                        {aiFindResult.completenessScore && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300">
                            {aiFindResult.completenessScore}
                          </span>
                        )}
                        <span className="text-xs text-stone-500 dark:text-stone-400">
                          {aiFindResult.book.category}
                        </span>
                      </div>
                      <h3 className="text-base sm:text-lg font-serif font-bold text-stone-900 dark:text-stone-100">
                        {aiFindResult.book.title}
                      </h3>
                      <p className="text-xs text-stone-600 dark:text-stone-300">
                        Tác giả: <strong className="text-stone-900 dark:text-stone-100">{aiFindResult.book.author}</strong>
                        {aiFindResult.book.totalWords && (
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold"> • {aiFindResult.book.totalWords.toLocaleString()} từ</span>
                        )}
                        <span> • {aiFindResult.book.totalPages} chương/phần toàn văn</span>
                      </p>
                      {aiFindResult.verificationSource && (
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center gap-1">
                          <span className="font-medium text-stone-700 dark:text-stone-300">Nguồn thẩm định:</span> {aiFindResult.verificationSource}
                        </p>
                      )}
                      <p className="text-xs text-stone-600 dark:text-stone-300 line-clamp-3 leading-relaxed">
                        {aiFindResult.book.description}
                      </p>

                      <div className="pt-2 flex flex-wrap items-center gap-2.5">
                        <button
                          onClick={() => {
                            onAddBookToLibrary(aiFindResult.book);
                            setAddedBookTitle(aiFindResult.book.title);
                            setTimeout(() => setAddedBookTitle(null), 3000);
                          }}
                          disabled={isBookAlreadyAdded(aiFindResult.book.title)}
                          className="px-4 py-2 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-1.5 shadow-xs cursor-pointer"
                        >
                          {isBookAlreadyAdded(aiFindResult.book.title) ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Đã có trong Tủ sách</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3.5 h-3.5" />
                              <span>Thêm vào Tủ sách</span>
                            </>
                          )}
                        </button>

                        {onReadImmediately && (
                          <button
                            onClick={() => {
                              onAddBookToLibrary(aiFindResult.book);
                              onReadImmediately(aiFindResult.book);
                              onClose();
                            }}
                            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>Đọc ngay tác phẩm</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* UNIVERSAL SEARCH RESULTS */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-amber-600" />
                    <span>
                      {universalQuery.trim()
                        ? `Kết quả tra cứu trực tuyến (${universalResults.length} tác phẩm)`
                        : `Tác phẩm kinh điển trực tuyến tiêu biểu (${universalResults.length})`}
                    </span>
                  </h4>
                  {isSearchingUniversal && (
                    <div className="flex items-center gap-1.5 text-xs text-amber-600">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Đang tra cứu Wikisource & Gutenberg...</span>
                    </div>
                  )}
                </div>

                {universalResults.length === 0 && !isSearchingUniversal && hasSearchedUniversal && (
                  <div className="p-8 text-center rounded-2xl border border-dashed border-stone-300 dark:border-stone-700 space-y-3">
                    <BookMarked className="w-8 h-8 text-stone-400 mx-auto" />
                    <p className="text-sm text-stone-600 dark:text-stone-300 font-medium">
                      Chưa tìm thấy sách phù hợp trong kho mở cho từ khóa "{universalQuery}"
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400 max-w-md mx-auto">
                      Đừng lo! Hãy để Gemini AI tìm kiếm bản gốc chính thức và thẩm định tình trạng bản quyền cuốn sách này cho bạn.
                    </p>
                    <button
                      onClick={() => handleAiFindOriginal(universalQuery)}
                      disabled={isAiFinding || !universalQuery.trim()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs transition-colors shadow-xs cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Nhờ AI Tìm Bản Gốc "{universalQuery}" Ngay</span>
                    </button>
                  </div>
                )}

                {/* Results Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {universalResults.map((item, idx) => {
                    const isAdded = isBookAlreadyAdded(item.title);
                    const isCurrentlyFetching = fetchingBookId === item.id;
                    const isPublicDomain = item.copyrightStatus === "free_public_domain" || item.isUnabridged;

                    return (
                      <div
                        key={`universal-${item.id || item.title}-${idx}`}
                        className="flex gap-4 p-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/70 hover:border-amber-400 dark:hover:border-amber-600 transition-all shadow-xs"
                      >
                        <img
                          src={item.coverUrl}
                          alt={item.title}
                          className="w-20 h-28 object-cover rounded-lg shrink-0 shadow-xs"
                        />
                        <div className="flex-1 flex flex-col justify-between min-w-0">
                          <div>
                            <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                              {item.isVerifiedAuthentic && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-700 text-white flex items-center gap-1">
                                  <ShieldCheck className="w-3 h-3" />
                                  100% Nguyên Tác
                                </span>
                              )}
                              {item.source === "wikisource" && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-violet-700 text-white">
                                  Wikisource 100% Bản Gốc
                                </span>
                              )}
                              {item.source === "gutenberg" && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-700 text-white">
                                  Gutenberg Unabridged
                                </span>
                              )}
                              {item.source === "openlibrary" && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-700 text-white">
                                  Thư Viện Mở
                                </span>
                              )}
                              {item.source === "catalog" && !item.isVerifiedAuthentic && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-700 text-white">
                                  Nguyên Bản Sẵn Sàng
                                </span>
                              )}

                              {isPublicDomain ? (
                                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                                  Toàn văn không tóm tắt
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                                  Bản quyền thương mại
                                </span>
                              )}
                            </div>

                            <h4 className="font-serif font-bold text-sm text-stone-900 dark:text-stone-100 truncate">
                              {item.title}
                            </h4>
                            <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                              {item.author} {item.year ? `(${item.year})` : ""}
                              {item.totalWords ? (
                                <span className="text-emerald-700 dark:text-emerald-400 font-medium"> • {item.totalWords.toLocaleString()} từ</span>
                              ) : null}
                              {item.totalPages ? (
                                <span> • {item.totalPages} hồi/chương</span>
                              ) : null}
                            </p>
                            <p className="text-[11px] text-stone-600 dark:text-stone-300 line-clamp-2 mt-1 leading-relaxed">
                              {item.description}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 mt-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                            {isAdded ? (
                              <div className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400 font-semibold py-1">
                                <Check className="w-4 h-4" />
                                <span>Đã có trong tủ sách</span>
                              </div>
                            ) : (
                              <button
                                onClick={() => handleFetchUniversalItem(item)}
                                disabled={isCurrentlyFetching}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:opacity-90 transition-opacity text-xs font-semibold shadow-xs disabled:opacity-50 cursor-pointer"
                              >
                                {isCurrentlyFetching ? (
                                  <>
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    <span>Đang tải bản gốc...</span>
                                  </>
                                ) : (
                                  <>
                                    <Download className="w-3.5 h-3.5 text-amber-500" />
                                    <span>
                                      {item.source === "openlibrary"
                                        ? "AI Thẩm Định & Tải"
                                        : "Tải toàn văn bản gốc"}
                                    </span>
                                  </>
                                )}
                              </button>
                            )}

                            <button
                              onClick={() => handleAiFindOriginal(`${item.title} ${item.author || ""}`)}
                              disabled={isAiFinding}
                              className="px-2 py-1.5 rounded-lg text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-[11px] font-medium transition-colors cursor-pointer ml-auto flex items-center gap-1"
                              title="Yêu cầu AI thẩm định sâu và trích xuất bản gốc chính thức"
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>Hỏi AI về bản này</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Policy Footer Note */}
              <div className="p-3.5 rounded-xl bg-stone-100/70 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed flex items-start gap-2">
                <Bookmark className="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-stone-700 dark:text-stone-300 font-semibold">Chính sách Bản quyền & Văn hóa Đọc của READ+: </strong>
                  Đối với các tác phẩm đã thuộc phạm vi công cộng (Public Domain), hệ thống luôn tải toàn văn bản gốc chính thức 100% không cắt xén từ Wikisource, Gutenberg và kho mở. Đối với các tác phẩm có bản quyền thương mại, hệ thống tuân thủ nghiêm ngặt luật sở hữu trí tuệ, không cung cấp bản đọc lậu miễn phí mà chuẩn bị bản đọc thử và tài liệu nghiên cứu chuyên sâu hợp pháp nhằm tôn trọng công sức của tác giả và nhà xuất bản.
                </div>
              </div>
            </div>
          )}

          {/* TAB 1: UNABRIDGED CLASSICS */}
          {activeTab === "unabridged" && (
            <div className="space-y-6">
              {/* Info Callout */}
              <div className="p-4 rounded-xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-900/50 flex items-start gap-3">
                <BookMarked className="w-5 h-5 text-violet-700 dark:text-violet-400 shrink-0 mt-0.5" />
                <div className="text-xs text-violet-900 dark:text-violet-200 space-y-1">
                  <p className="font-semibold text-sm">
                    Tất cả tác phẩm tại đây là BẢN GỐC NGUYÊN TÁC TOÀN VĂN (100% Full Unabridged)
                  </p>
                  <p className="text-violet-700 dark:text-violet-300">
                    Được tải trực tiếp từ nguồn tư liệu mở Wikisource Việt Nam và Project Gutenberg quốc tế. Hoàn toàn nguyên vẹn, không cắt xén, không phải bản tóm tắt.
                  </p>
                </div>
              </div>

              {/* Ready-to-read Unabridged Works */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 mb-3 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-violet-600" />
                  Bản gốc nguyên vẹn đã được tải sẵn (Đầy đủ hàng ngàn câu thơ và chương sách)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {UNABRIDGED_BOOKS.map((book, idx) => {
                    const isAdded = isBookAlreadyAdded(book.title);
                    return (
                      <div
                        key={`unabridged-${book.id}-${idx}`}
                        className="flex gap-4 p-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/70 hover:border-violet-400 dark:hover:border-violet-600 transition-all shadow-xs"
                      >
                        <img
                          src={book.coverUrl}
                          alt={book.title}
                          className="w-20 h-28 object-cover rounded-lg shrink-0 shadow-xs"
                        />
                        <div className="flex-1 flex flex-col justify-between min-w-0">
                          <div>
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-violet-700 text-white">
                                100% Nguyên tác
                              </span>
                              <span className="text-[10px] text-stone-500 dark:text-stone-400">
                                {book.category}
                              </span>
                            </div>
                            <h4 className="font-serif font-bold text-sm text-stone-900 dark:text-stone-100 truncate" title={book.title}>
                              {book.title}
                            </h4>
                            <p className="text-xs text-stone-500 dark:text-stone-400 mb-1.5">
                              {book.author}
                            </p>
                            <p className="text-[11px] text-stone-600 dark:text-stone-400 line-clamp-2 leading-relaxed">
                              {book.description}
                            </p>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-stone-100 dark:border-stone-800 mt-2">
                            <span className="text-[10px] text-violet-700 dark:text-violet-400 font-semibold">
                              {book.totalPages} trang • ~{book.totalWords?.toLocaleString("vi-VN")} từ
                            </span>

                            {isAdded ? (
                              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                                <Check className="w-3.5 h-3.5" /> Đã có trong thư viện
                              </span>
                            ) : (
                              <button
                                onClick={() => handleAddUnabridgedBook(book)}
                                className="px-3 py-1 rounded-lg bg-violet-700 hover:bg-violet-600 text-white text-xs font-semibold flex items-center gap-1 shadow-xs transition-colors cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" /> Thêm vào thư viện
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Popular Gutenberg Full-Text Classics with 1-Click Download */}
              <div className="pt-4 border-t border-stone-200 dark:border-stone-800">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-amber-600" />
                    Kiệt tác Văn học Thế giới trên Project Gutenberg (1-Click Tải Toàn Văn)
                  </h3>
                  {loadingPopular && (
                    <Loader2 className="w-4 h-4 animate-spin text-stone-400" />
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {popularGutenberg.map((pBook) => {
                    const isAdded = isBookAlreadyAdded(pBook.title);
                    const isFetchingThis = fetchingBookId === pBook.gutenbergId;

                    return (
                      <div
                        key={pBook.gutenbergId}
                        className="flex gap-4 p-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/70 hover:border-amber-400 dark:hover:border-amber-600 transition-all shadow-xs"
                      >
                        <img
                          src={pBook.coverUrl}
                          alt={pBook.title}
                          className="w-20 h-28 object-cover rounded-lg shrink-0 shadow-xs"
                        />
                        <div className="flex-1 flex flex-col justify-between min-w-0">
                          <div>
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-600 text-white">
                                eBook #{pBook.gutenbergId}
                              </span>
                              <span className="text-[10px] text-stone-500 dark:text-stone-400">
                                {pBook.category}
                              </span>
                            </div>
                            <h4 className="font-serif font-bold text-sm text-stone-900 dark:text-stone-100 truncate" title={pBook.title}>
                              {pBook.title}
                            </h4>
                            <p className="text-xs text-stone-500 dark:text-stone-400 mb-1">
                              {pBook.author}
                            </p>
                            <p className="text-[11px] text-stone-600 dark:text-stone-400 line-clamp-2 leading-relaxed">
                              {pBook.description}
                            </p>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-stone-100 dark:border-stone-800 mt-2">
                            <span className="text-[10px] text-stone-500 font-medium">
                              Ước tính: ~{pBook.estimatedWords.toLocaleString()} từ
                            </span>

                            {isAdded ? (
                              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                                <Check className="w-3.5 h-3.5" /> Đã có trong thư viện
                              </span>
                            ) : (
                              <button
                                disabled={isFetchingThis}
                                onClick={() => handleFetchGutenbergBook(pBook)}
                                className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1 shadow-xs transition-colors cursor-pointer"
                              >
                                {isFetchingThis ? (
                                  <>
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Tải về...
                                  </>
                                ) : (
                                  <>
                                    <Download className="w-3.5 h-3.5" /> Tải bản gốc toàn văn
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: GUTENBERG LIVE SEARCH */}
          {activeTab === "gutenberg" && (
            <div className="space-y-6">
              <form onSubmit={handleSearchGutenberg} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Nhập tên sách tiếng Anh hoặc tác giả (ví dụ: Dracula, Charles Dickens, Sherlock Holmes, Jane Austen)..."
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-sm focus:outline-hidden focus:ring-2 focus:ring-violet-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSearchingGutenberg || !searchQuery.trim()}
                  className="px-5 py-2.5 rounded-xl bg-violet-700 hover:bg-violet-600 disabled:opacity-50 text-white font-semibold text-sm flex items-center gap-2 cursor-pointer shadow-xs transition-colors shrink-0"
                >
                  {isSearchingGutenberg ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Đang tìm...</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4" />
                      <span>Tìm bản gốc</span>
                    </>
                  )}
                </button>
              </form>

              {sourceBookError && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{sourceBookError}</span>
                </div>
              )}

              {isSearchingGutenberg && (
                <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
                  <Loader2 className="w-8 h-8 animate-spin text-violet-600" />
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Đang tìm kiếm trong kho 70.000+ đầu sách mở Project Gutenberg...
                  </p>
                </div>
              )}

              {!isSearchingGutenberg && hasSearchedGutenberg && gutenbergResults.length === 0 && (
                <div className="py-12 text-center text-stone-500 text-sm">
                  Không tìm thấy kết quả phù hợp cho "{searchQuery}". Thử từ khóa tiếng Anh phổ biến như "Pride and Prejudice", "Frankenstein", "Homer", "Dostoevsky"...
                </div>
              )}

              {!isSearchingGutenberg && gutenbergResults.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {gutenbergResults.map((result) => {
                    const isAdded = isBookAlreadyAdded(result.title);
                    const isThisLoading = loadingSourceBookId === (result.providerId || result.gutenbergId);

                    return (
                      <div
                        key={result.gutenbergId}
                        className="flex gap-4 p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/60 hover:border-violet-400 dark:hover:border-violet-600 transition-all shadow-xs"
                      >
                        <img
                          src={result.coverUrl}
                          alt={result.title}
                          className="w-20 h-28 object-cover rounded-lg shrink-0 shadow-xs"
                        />
                        <div className="flex-1 flex flex-col justify-between min-w-0">
                          <div>
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-violet-100 dark:bg-violet-950/60 text-violet-800 dark:text-violet-300">
                                eBook #{result.gutenbergId}
                              </span>
                              {result.downloadCount ? (
                                <span className="text-[10px] text-stone-400 font-medium">
                                  {result.downloadCount?.toLocaleString()} lượt tải
                                </span>
                              ) : null}
                            </div>
                            <h4 className="font-serif font-bold text-sm text-stone-900 dark:text-stone-100 truncate" title={result.title}>
                              {result.title}
                            </h4>
                            <p className="text-xs text-stone-500 dark:text-stone-400 mb-1 truncate">
                              {result.author}
                            </p>
                            {result.subjects && result.subjects.length > 0 && (
                              <p className="text-[10px] text-stone-400 line-clamp-1">
                                {result.subjects.slice(0, 2).join(" • ")}
                              </p>
                            )}
                          </div>

                          <div className="pt-2 border-t border-stone-100 dark:border-stone-800 mt-2 flex items-center justify-between">
                            <span className="text-[10px] text-emerald-600 font-medium">
                              Văn bản nguồn gốc
                            </span>

                            <div className="flex items-center gap-2">
                              {isAdded && (
                                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                                  <Check className="w-3.5 h-3.5" /> Đã lưu
                                </span>
                              )}
                              <button
                                disabled={isThisLoading}
                                onClick={() => openSourceBook(result.providerId || result.gutenbergId)}
                                className="px-3 py-1.5 rounded-lg bg-violet-700 hover:bg-violet-600 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1 shadow-xs transition-colors cursor-pointer"
                              >
                                {isThisLoading ? (
                                  <>
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                    <span>Đang tải bản đọc...</span>
                                  </>
                                ) : (
                                  <>
                                    <BookOpen className="w-3 h-3" />
                                    <span>Mở bản từ nguồn</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: DIRECT URL OR WIKISOURCE */}
          {activeTab === "direct" && (
            <div className="space-y-6 max-w-2xl mx-auto">
              <div className="p-4 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 text-xs text-sky-900 dark:text-sky-200 space-y-1">
                <p className="font-semibold text-sm flex items-center gap-2">
                  <Link className="w-4 h-4 text-sky-600" /> Tải bản gốc toàn văn từ bất kỳ nguồn nào trên Internet
                </p>
                <p className="text-sky-700 dark:text-sky-300 leading-relaxed">
                  Hệ thống sẽ tải toàn bộ văn bản gốc, làm sạch mã nguồn HTML / wikitext, tự động phân chia chương hồi và tạo trang đọc hoàn hảo cho bạn.
                </p>
              </div>

              <form onSubmit={handleFetchDirect} className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                    Nguồn tải dữ liệu
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setDirectSourceType("wikisource")}
                      className={`p-2.5 rounded-xl border text-xs font-semibold text-center cursor-pointer transition-colors ${
                        directSourceType === "wikisource"
                          ? "border-sky-600 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300"
                          : "border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400"
                      }`}
                    >
                      Wikisource Việt Nam
                    </button>
                    <button
                      type="button"
                      onClick={() => setDirectSourceType("gutenberg")}
                      className={`p-2.5 rounded-xl border text-xs font-semibold text-center cursor-pointer transition-colors ${
                        directSourceType === "gutenberg"
                          ? "border-sky-600 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300"
                          : "border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400"
                      }`}
                    >
                      Project Gutenberg ID
                    </button>
                    <button
                      type="button"
                      onClick={() => setDirectSourceType("url")}
                      className={`p-2.5 rounded-xl border text-xs font-semibold text-center cursor-pointer transition-colors ${
                        directSourceType === "url"
                          ? "border-sky-600 bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300"
                          : "border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400"
                      }`}
                    >
                      Link trực tiếp (.txt, URL)
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                    {directSourceType === "wikisource"
                      ? "Tên bài hoặc URL trên Wikisource Việt Nam (ví dụ: Chí_Phèo, Tắt_đèn, Bình_Ngô_đại_cáo, Lão_Hạc)"
                      : directSourceType === "gutenberg"
                      ? "Mã số eBook Project Gutenberg (ví dụ: 1661 cho Sherlock Holmes, 84 cho Frankenstein)"
                      : "Đường dẫn URL trực tiếp đến văn bản trên Internet"}
                  </label>
                  <input
                    type="text"
                    required
                    value={directInput}
                    onChange={(e) => setDirectInput(e.target.value)}
                    placeholder={
                      directSourceType === "wikisource"
                        ? "Ví dụ: Chí_Phèo hoặc https://vi.wikisource.org/wiki/Chí_Phèo"
                        : directSourceType === "gutenberg"
                        ? "Ví dụ: 1661"
                        : "https://example.com/book.txt"
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-sm focus:outline-hidden focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-stone-600 dark:text-stone-400">
                      Tên sách (Tùy chọn ghi đè)
                    </label>
                    <input
                      type="text"
                      value={directTitle}
                      onChange={(e) => setDirectTitle(e.target.value)}
                      placeholder="Để trống để tự động lấy từ nguồn"
                      className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-stone-600 dark:text-stone-400">
                      Tác giả (Tùy chọn)
                    </label>
                    <input
                      type="text"
                      value={directAuthor}
                      onChange={(e) => setDirectAuthor(e.target.value)}
                      placeholder="Ví dụ: Nam Cao, Arthur Conan Doyle"
                      className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-xs"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isFetchingDirect || !directInput.trim()}
                  className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-colors"
                >
                  {isFetchingDirect ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Đang kết nối và tải toàn văn bản gốc từ Internet...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      <span>Tải Toàn Văn Nguyên Tác Về Thư Viện</span>
                    </>
                  )}
                </button>
              </form>
            </div>
          )}

          {/* TAB 4: CURATED ONLINE CATALOG */}
          {activeTab === "curated" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {CURATED_ONLINE_CATALOG.map((book, idx) => {
                  const isAdded = isBookAlreadyAdded(book.title);
                  return (
                    <div
                      key={idx}
                      className="flex gap-4 p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/60 hover:border-emerald-400 dark:hover:border-emerald-600 transition-all shadow-xs"
                    >
                      <img
                        src={book.coverUrl}
                        alt={book.title}
                        className="w-20 h-28 object-cover rounded-lg shrink-0 shadow-xs"
                      />
                      <div className="flex-1 flex flex-col justify-between min-w-0">
                        <div>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                            {book.category}
                          </span>
                          <h4 className="font-serif font-bold text-sm text-stone-900 dark:text-stone-100 truncate mt-1">
                            {book.title}
                          </h4>
                          <p className="text-xs text-stone-500 dark:text-stone-400 mb-1">
                            {book.author}
                          </p>
                          <p className="text-xs text-stone-600 dark:text-stone-400 line-clamp-2">
                            {book.description}
                          </p>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-stone-100 dark:border-stone-800 mt-2">
                          <span className="text-[10px] text-stone-400">
                            {book.totalPages} trang đọc
                          </span>

                          {isAdded ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 text-xs font-semibold">
                              <Check className="w-3.5 h-3.5" /> Đã thêm
                            </span>
                          ) : (
                            <button
                              onClick={() => handleAddCuratedBook(book)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1 shadow-xs transition-colors cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" /> Thêm vào thư viện
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 5: AI CUSTOM GENERATOR */}
          {activeTab === "custom" && (
            <div className="max-w-xl mx-auto space-y-5">
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                <p className="font-semibold text-sm flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  Sáng tác hoặc Tái hiện sách bằng Trí tuệ nhân tạo Gemini
                </p>
                <p className="text-amber-700 dark:text-amber-300">
                  Nhập bất kỳ tựa sách, chủ đề hoặc ý tưởng nào bạn muốn đọc. Gemini sẽ biên soạn nhiều chương hoàn chỉnh với văn phong sâu sắc.
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                    Tựa sách bạn muốn tạo
                  </label>
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Ví dụ: Chiến binh cầu vồng, Nghĩ giàu làm giàu, Lược sử thời gian..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-sm focus:outline-hidden focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                      Tác giả (Tùy chọn)
                    </label>
                    <input
                      type="text"
                      value={customAuthor}
                      onChange={(e) => setCustomAuthor(e.target.value)}
                      placeholder="Ví dụ: Andrea Hirata"
                      className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                      Thể loại
                    </label>
                    <input
                      type="text"
                      value={customCategory}
                      onChange={(e) => setCustomCategory(e.target.value)}
                      placeholder="Ví dụ: Văn học, Phát triển bản thân"
                      className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 text-xs"
                    />
                  </div>
                </div>

                <button
                  onClick={() => handleGenerateAndAddBook(customTitle, customAuthor, customCategory)}
                  disabled={isGenerating || !customTitle.trim()}
                  className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-colors"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Gemini đang soạn thảo nội dung nhiều chương...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Tạo sách và Đọc ngay</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default OnlineLibraryModal;
