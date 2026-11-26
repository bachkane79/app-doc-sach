import React, { useState, useEffect } from "react";
import {
  Feather,
  Plus,
  Trash2,
  Sparkles,
  BookOpen,
  CheckCircle2,
  Layers,
  Clock,
  RotateCcw,
  Palette,
  Send,
  Eye,
  AlertCircle,
  FileText,
  Wand2,
  ChevronRight,
  BookMarked
} from "lucide-react";
import confetti from "canvas-confetti";
import { Book, PublishDraft } from "../types";
import { safeSetLocalStorage } from "../utils/safeStorage";

interface PublishStudioProps {
  onPublishBook: (book: Book) => void;
  publishedBooks: Book[];
  onOpenBook: (book: Book) => void;
  onDeleteBook?: (bookId: string) => void;
  isAiConfigured: boolean;
}

const SAMPLE_COVERS = [
  {
    id: "cover-1",
    url: "https://images.unsplash.com/photo-1512820790803-83ca734da794?auto=format&fit=crop&q=80&w=800",
    label: "Kinh điển u hoài"
  },
  {
    id: "cover-2",
    url: "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800",
    label: "Ánh sáng nghệ thuật"
  },
  {
    id: "cover-3",
    url: "https://images.unsplash.com/photo-1534447677768-be436bb09401?auto=format&fit=crop&q=80&w=800",
    label: "Thành phố đêm"
  },
  {
    id: "cover-4",
    url: "https://images.unsplash.com/photo-1457369804613-52c61a468e7d?auto=format&fit=crop&q=80&w=800",
    label: "Bụi vàng tri thức"
  },
  {
    id: "cover-5",
    url: "https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&q=80&w=800",
    label: "Thiên nhiên tĩnh mịch"
  },
  {
    id: "cover-6",
    url: "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&q=80&w=800",
    label: "Viễn tưởng tương lai"
  }
];

const GENRES = [
  "Tiểu thuyết",
  "Truyện ngắn",
  "Tản văn & Tự sự",
  "Khoa học viễn tưởng",
  "Trinh thám & Ly kỳ",
  "Phát triển bản thân",
  "Triết học & Chiêm nghiệm",
  "Thơ ca"
];

const STORAGE_KEY_DRAFT = "readplus_author_draft_v1";

export const PublishStudio: React.FC<PublishStudioProps> = ({
  onPublishBook,
  publishedBooks,
  onOpenBook,
  onDeleteBook,
  isAiConfigured
}) => {
  const [activeTab, setActiveTab] = useState<"write" | "my-books">("write");

  // Book Metadata
  const [title, setTitle] = useState("");
  const [penName, setPenName] = useState("");
  const [category, setCategory] = useState("Tiểu thuyết");
  const [description, setDescription] = useState("");
  const [coverUrl, setCoverUrl] = useState(SAMPLE_COVERS[0].url);
  const [customCoverInput, setCustomCoverInput] = useState("");

  // Chapters
  const [chapters, setChapters] = useState<Array<{ id: string; title: string; content: string }>>([
    {
      id: "ch-1",
      title: "Chương 1: Khởi đầu mới",
      content: ""
    }
  ]);
  const [activeChapterIndex, setActiveChapterIndex] = useState(0);

  // AI Co-author state
  const [aiPromptModal, setAiPromptModal] = useState<"continue" | "polish" | "brainstorm" | null>(null);
  const [aiAuthorNotes, setAiAuthorNotes] = useState("");
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiResultText, setAiResultText] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [bookToDelete, setBookToDelete] = useState<Book | null>(null);

  // Status
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const [publishSuccessBook, setPublishSuccessBook] = useState<Book | null>(null);

  // Load draft from localStorage
  useEffect(() => {
    try {
      const savedDraft = localStorage.getItem(STORAGE_KEY_DRAFT);
      if (savedDraft) {
        const parsed: PublishDraft = JSON.parse(savedDraft);
        if (parsed.title) setTitle(parsed.title);
        if (parsed.author) setPenName(parsed.author);
        if (parsed.category) setCategory(parsed.category);
        if (parsed.description) setDescription(parsed.description);
        if (parsed.coverUrl) setCoverUrl(parsed.coverUrl);
        if (Array.isArray(parsed.chapters) && parsed.chapters.length > 0) {
          setChapters(parsed.chapters);
        }
        if (parsed.updatedAt) setLastSavedTime(parsed.updatedAt);
      }
    } catch (e) {
      console.error("Failed to load author draft:", e);
    }
  }, []);

  // Auto-save draft
  const saveDraft = (showIndicator = true) => {
    const draft: PublishDraft = {
      title,
      author: penName,
      category,
      coverUrl,
      description,
      chapters,
      updatedAt: new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })
    };
    const savedOk = safeSetLocalStorage(STORAGE_KEY_DRAFT, JSON.stringify(draft));
    if (savedOk && showIndicator) {
      setLastSavedTime(draft.updatedAt);
    }
  };

  const handleAddChapter = () => {
    const newIndex = chapters.length + 1;
    const newChapter = {
      id: `ch-${Date.now()}`,
      title: `Chương ${newIndex}: Tiếp nối`,
      content: ""
    };
    const updated = [...chapters, newChapter];
    setChapters(updated);
    setActiveChapterIndex(updated.length - 1);
  };

  const handleDeleteChapter = (indexToDelete: number) => {
    if (chapters.length <= 1) {
      alert("Tác phẩm cần có ít nhất một chương hoặc trang sách.");
      return;
    }
    if (confirm(`Bạn có chắc muốn xóa "${chapters[indexToDelete].title}"?`)) {
      const updated = chapters.filter((_, idx) => idx !== indexToDelete);
      setChapters(updated);
      setActiveChapterIndex(Math.max(0, Math.min(activeChapterIndex, updated.length - 1)));
    }
  };

  const updateCurrentChapterContent = (newContent: string) => {
    setChapters((prev) => {
      const copy = [...prev];
      if (copy[activeChapterIndex]) {
        copy[activeChapterIndex] = { ...copy[activeChapterIndex], content: newContent };
      }
      return copy;
    });
  };

  const updateCurrentChapterTitle = (newTitle: string) => {
    setChapters((prev) => {
      const copy = [...prev];
      if (copy[activeChapterIndex]) {
        copy[activeChapterIndex] = { ...copy[activeChapterIndex], title: newTitle };
      }
      return copy;
    });
  };

  // Word counts
  const currentChapter = chapters[activeChapterIndex] || chapters[0];
  const currentChapterWordCount = currentChapter?.content
    ? currentChapter.content.trim().split(/\s+/).filter(Boolean).length
    : 0;

  const totalWords = chapters.reduce((sum, ch) => {
    return sum + (ch.content ? ch.content.trim().split(/\s+/).filter(Boolean).length : 0);
  }, 0);

  const readingTimeEst = Math.max(1, Math.ceil(totalWords / 220));

  // AI Co-author call
  const handleRunAiCoAuthor = async (action: "continue" | "polish" | "brainstorm") => {
    setIsAiLoading(true);
    setAiError(null);
    setAiResultText(null);

    try {
      const res = await fetch("/api/ai/coauthor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          bookTitle: title || "Chưa đặt tên",
          genre: category,
          chapterTitle: currentChapter?.title || "Chương hiện tại",
          currentText: currentChapter?.content || "",
          authorNotes: aiAuthorNotes
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể xử lý yêu cầu sáng tác AI.");
      }

      setAiResultText(data.result);
    } catch (err: any) {
      setAiError(err.message || "Đã xảy ra lỗi với Gemini AI.");
    } finally {
      setIsAiLoading(false);
    }
  };

  // Insert AI Result into current chapter
  const handleApplyAiText = (mode: "append" | "replace") => {
    if (!aiResultText) return;
    if (mode === "append") {
      const updated = currentChapter.content
        ? `${currentChapter.content}\n\n${aiResultText}`
        : aiResultText;
      updateCurrentChapterContent(updated);
    } else {
      updateCurrentChapterContent(aiResultText);
    }
    setAiPromptModal(null);
    setAiResultText(null);
  };

  // Publish Book
  const handlePublish = () => {
    if (!title.trim()) {
      alert("Vui lòng nhập Tựa đề cuốn sách trước khi xuất bản.");
      return;
    }
    if (!penName.trim()) {
      alert("Vui lòng nhập Bút danh hoặc Tên tác giả.");
      return;
    }
    if (totalWords < 50) {
      alert("Tác phẩm còn quá ngắn. Hãy viết tối thiểu 50 từ để người đọc có trải nghiệm đọc sách đầy đủ.");
      return;
    }

    const newBook: Book = {
      id: `pub-${Date.now()}`,
      title: title.trim(),
      author: penName.trim(),
      category: category || "Tiểu thuyết",
      coverUrl: coverUrl || SAMPLE_COVERS[0].url,
      description: description.trim() || `Tác phẩm tự sáng tác của tác giả ${penName.trim()}.`,
      totalPages: chapters.length,
      currentPage: 1,
      progressPercentage: 0,
      fileType: "published",
      isOriginalWork: true,
      publishedAt: new Date().toLocaleDateString("vi-VN"),
      pages: chapters.map((ch, idx) => ({
        pageNumber: idx + 1,
        chapterTitle: ch.title || `Chương ${idx + 1}`,
        content: ch.content || "(Chương chưa có nội dung)"
      })),
      lastReadAt: new Date().toLocaleDateString("vi-VN")
    };

    onPublishBook(newBook);
    setPublishSuccessBook(newBook);

    try {
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 }
      });
    } catch (_) {}
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex-1 flex flex-col">
      {/* Top Header & Tab Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-stone-200 dark:border-stone-800">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-amber-600 text-white flex items-center justify-center shadow-xs">
              <Feather className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-serif font-bold text-2xl text-stone-900 dark:text-stone-100">
                Xưởng Sáng Tác & Đăng Sách
              </h1>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Tự tay viết sách, sáng tạo chương hồi và xuất bản trực tiếp lên thư viện READ+
              </p>
            </div>
          </div>
        </div>

        {/* View Switcher & Action buttons */}
        <div className="flex items-center gap-2.5">
          <div className="flex items-center bg-stone-100 dark:bg-stone-800 p-1 rounded-xl">
            <button
              onClick={() => setActiveTab("write")}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                activeTab === "write"
                  ? "bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs"
                  : "text-stone-600 dark:text-stone-400 hover:text-stone-900"
              }`}
            >
              Soạn thảo tác phẩm
            </button>
            <button
              onClick={() => setActiveTab("my-books")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                activeTab === "my-books"
                  ? "bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs"
                  : "text-stone-600 dark:text-stone-400 hover:text-stone-900"
              }`}
            >
              <BookMarked className="w-3.5 h-3.5 text-amber-600" />
              <span>Sách của tôi ({publishedBooks.length})</span>
            </button>
          </div>

          {activeTab === "write" && (
            <button
              onClick={handlePublish}
              id="publish-book-primary-btn"
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>Xuất bản ngay</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Studio View */}
      {activeTab === "write" ? (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1">
          {/* Left Column: Metadata & Chapter Outline (4 cols) */}
          <div className="lg:col-span-4 flex flex-col gap-6">
            {/* Book Info Card */}
            <div className="p-5 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-xs space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-amber-600" />
                Thông tin tác phẩm
              </h3>

              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Tựa đề sách *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    saveDraft(false);
                  }}
                  placeholder="Ví dụ: Ánh Sáng Nơi Chân Trời"
                  className="w-full px-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50/50 dark:bg-stone-800 text-stone-900 dark:text-stone-100 text-sm font-medium focus:ring-2 focus:ring-amber-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Bút danh tác giả *
                  </label>
                  <input
                    type="text"
                    value={penName}
                    onChange={(e) => {
                      setPenName(e.target.value);
                      saveDraft(false);
                    }}
                    placeholder="Bút danh của bạn"
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50/50 dark:bg-stone-800 text-stone-900 dark:text-stone-100 text-sm focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                    Thể loại
                  </label>
                  <select
                    value={category}
                    onChange={(e) => {
                      setCategory(e.target.value);
                      saveDraft(false);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50/50 dark:bg-stone-800 text-stone-900 dark:text-stone-100 text-sm focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  >
                    {GENRES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Lời tựa / Giới thiệu tác phẩm
                </label>
                <textarea
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    saveDraft(false);
                  }}
                  rows={2}
                  placeholder="Tóm tắt ngắn gọn câu chuyện hoặc thông điệp của cuốn sách..."
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50/50 dark:bg-stone-800 text-stone-900 dark:text-stone-100 text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none resize-none"
                />
              </div>

              {/* Cover selector */}
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5 flex items-center justify-between">
                  <span>Ảnh bìa sách</span>
                  <span className="text-[11px] text-stone-400">Chọn mẫu hoặc dán link ảnh</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {SAMPLE_COVERS.map((cov) => (
                    <button
                      key={cov.id}
                      type="button"
                      onClick={() => {
                        setCoverUrl(cov.url);
                        saveDraft(false);
                      }}
                      className={`relative aspect-3/4 rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                        coverUrl === cov.url
                          ? "border-amber-600 ring-2 ring-amber-500/20 shadow-xs"
                          : "border-transparent opacity-75 hover:opacity-100"
                      }`}
                    >
                      <img
                        src={cov.url}
                        alt={cov.label}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Chapters Navigation */}
            <div className="p-5 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-xs flex flex-col flex-1 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-amber-600" />
                  Mục lục chương hồi ({chapters.length})
                </h3>
                <button
                  type="button"
                  onClick={handleAddChapter}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm chương</span>
                </button>
              </div>

              <div className="space-y-1.5 overflow-y-auto max-h-[280px] pr-1">
                {chapters.map((ch, idx) => {
                  const words = ch.content ? ch.content.trim().split(/\s+/).filter(Boolean).length : 0;
                  const isActive = idx === activeChapterIndex;
                  return (
                    <div
                      key={ch.id}
                      onClick={() => setActiveChapterIndex(idx)}
                      className={`group flex items-center justify-between p-2.5 rounded-xl text-xs font-medium cursor-pointer transition-all ${
                        isActive
                          ? "bg-amber-100/70 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-300/50 dark:border-amber-800/50"
                          : "bg-stone-50 dark:bg-stone-800/40 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
                      }`}
                    >
                      <div className="flex items-center gap-2 truncate pr-2">
                        <span className="w-5 h-5 rounded-full bg-stone-200 dark:bg-stone-700 text-stone-700 dark:text-stone-300 flex items-center justify-center text-[10px] font-bold shrink-0">
                          {idx + 1}
                        </span>
                        <span className="truncate">{ch.title || `Chương ${idx + 1}`}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] text-stone-400 font-normal">
                          {words} từ
                        </span>
                        {chapters.length > 1 && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteChapter(idx);
                            }}
                            className="opacity-0 group-hover:opacity-100 text-stone-400 hover:text-rose-500 transition-opacity p-1"
                            title="Xóa chương này"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Total Stats Bar */}
              <div className="pt-3 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400 font-medium">
                <span>Tổng cộng: {totalWords.toLocaleString("vi-VN")} từ</span>
                <span>~{readingTimeEst} phút đọc</span>
              </div>
            </div>
          </div>

          {/* Right Column: Writing Area & AI Co-Author Toolbar (8 cols) */}
          <div className="lg:col-span-8 flex flex-col gap-4">
            {/* Chapter Header & AI Toolbar */}
            <div className="p-4 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex-1">
                <input
                  type="text"
                  value={currentChapter?.title || ""}
                  onChange={(e) => updateCurrentChapterTitle(e.target.value)}
                  placeholder="Tên chương / hồi..."
                  className="font-serif font-bold text-lg text-stone-900 dark:text-stone-100 w-full bg-transparent border-none focus:outline-none focus:ring-0 placeholder:text-stone-400"
                />
                <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                  Đang soạn thảo • {currentChapterWordCount} từ trong chương này
                </p>
              </div>

              {/* AI Co-author buttons */}
              <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setAiPromptModal("continue");
                    handleRunAiCoAuthor("continue");
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 border border-amber-200 dark:border-amber-800 text-xs font-medium transition-colors cursor-pointer"
                  title="Để AI viết tiếp đoạn tiếp theo dựa theo mạch truyện của bạn"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  <span>Viết tiếp với AI</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAiPromptModal("polish");
                    handleRunAiCoAuthor("polish");
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200 text-xs font-medium transition-colors cursor-pointer"
                  title="Trau chuốt câu từ và nhịp điệu văn chương"
                >
                  <Wand2 className="w-3.5 h-3.5 text-stone-500" />
                  <span>Trau chuốt văn phong</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAiPromptModal("brainstorm");
                    handleRunAiCoAuthor("brainstorm");
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200 text-xs font-medium transition-colors cursor-pointer"
                  title="Gợi ý 3 hướng phát triển cốt truyện bất ngờ"
                >
                  <span>💡 Gợi ý ý tưởng</span>
                </button>
              </div>
            </div>

            {/* Writing Textarea */}
            <div className="relative flex-1 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-xs flex flex-col overflow-hidden min-h-[480px]">
              <textarea
                value={currentChapter?.content || ""}
                onChange={(e) => {
                  updateCurrentChapterContent(e.target.value);
                  saveDraft(false);
                }}
                placeholder="Bắt đầu viết những dòng đầu tiên của tác phẩm tại đây...
Thế giới sáng tạo nằm trong tầm tay bạn. Bạn có thể sử dụng các công cụ AI ở trên để hỗ trợ viết tiếp, gợi ý ý tưởng hoặc trau chuốt từng đoạn văn."
                className="w-full flex-1 p-6 text-stone-800 dark:text-stone-200 text-base leading-relaxed font-serif bg-transparent border-none focus:outline-none focus:ring-0 resize-none"
              />

              {/* Bottom status bar */}
              <div className="p-3 bg-stone-50/70 dark:bg-stone-800/50 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                <div className="flex items-center gap-2">
                  <span className="inline-block w-2 h-2 rounded-full bg-emerald-500" />
                  <span>
                    {lastSavedTime ? `Đã lưu bản thảo lúc ${lastSavedTime}` : "Tự động lưu vào trình duyệt"}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => saveDraft(true)}
                    className="hover:text-amber-600 transition-colors cursor-pointer"
                  >
                    Lưu thủ công
                  </button>
                  <span>•</span>
                  <span>Chương {activeChapterIndex + 1}/{chapters.length}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* My Authored Books Tab */
        <div className="mt-6 space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-serif font-bold text-xl text-stone-900 dark:text-stone-100">
                Tủ sách do bạn sáng tác & xuất bản
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Các tác phẩm bạn đã hoàn thành và đăng tải trực tuyến trên nền tảng READ+
              </p>
            </div>
            <button
              onClick={() => setActiveTab("write")}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Viết tác phẩm mới</span>
            </button>
          </div>

          {publishedBooks.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
              {publishedBooks.map((book, idx) => {
                const totalWords = book.pages.reduce((acc, p) => {
                  return acc + (p.content ? p.content.trim().split(/\s+/).filter(Boolean).length : 0);
                }, 0);

                return (
                  <div
                    key={`published-${book.id}-${idx}`}
                    className="group flex flex-col bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 overflow-hidden shadow-xs hover:shadow-lg transition-all"
                  >
                    <div
                      onClick={() => onOpenBook(book)}
                      className="relative aspect-3/4 bg-stone-100 dark:bg-stone-800 overflow-hidden cursor-pointer"
                    >
                      <img
                        src={book.coverUrl}
                        alt={book.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute top-2.5 left-2.5">
                        <span className="px-2 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-bold tracking-wide flex items-center gap-1 shadow-xs">
                          <Feather className="w-3 h-3" />
                          Tự sáng tác
                        </span>
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                      <div>
                        <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                          {book.category}
                        </span>
                        <h3
                          onClick={() => onOpenBook(book)}
                          className="font-serif font-bold text-base text-stone-900 dark:text-stone-100 group-hover:text-amber-600 transition-colors line-clamp-1 cursor-pointer"
                        >
                          {book.title}
                        </h3>
                        <p className="text-xs text-stone-500 dark:text-stone-400">
                          Bút danh: {book.author}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between text-xs text-stone-500">
                        <span>{book.totalPages} chương • ~{totalWords.toLocaleString("vi-VN")} từ</span>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => onOpenBook(book)}
                            className="p-1 text-stone-600 hover:text-amber-600 transition-colors"
                            title="Đọc sách"
                          >
                            <BookOpen className="w-4 h-4" />
                          </button>
                          {onDeleteBook && (
                            <button
                              onClick={() => setBookToDelete(book)}
                              className="p-1 text-stone-400 hover:text-rose-500 transition-colors cursor-pointer"
                              title="Xóa tác phẩm"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-12 text-center bg-stone-50 dark:bg-stone-900/30 rounded-2xl border-2 border-dashed border-stone-200 dark:border-stone-800 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto">
                <Feather className="w-6 h-6" />
              </div>
              <h3 className="font-serif font-bold text-base text-stone-900 dark:text-stone-100">
                Chưa có tác phẩm nào được xuất bản
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400 max-w-sm mx-auto">
                Hãy bắt đầu viết chương truyện đầu tiên của bạn tại tab "Soạn thảo tác phẩm" và xuất bản để thưởng thức tác phẩm trên trình đọc chuyên nghiệp.
              </p>
              <button
                onClick={() => setActiveTab("write")}
                className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors cursor-pointer"
              >
                Bắt đầu viết tác phẩm đầu tay
              </button>
            </div>
          )}
        </div>
      )}

      {/* Modal: AI Co-author Result / Prompt Dialog */}
      {aiPromptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="p-5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between bg-stone-50/50 dark:bg-stone-900/50">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-600 text-white flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-serif font-bold text-base text-stone-900 dark:text-stone-100">
                    {aiPromptModal === "continue" && "Trợ lý viết tiếp với Gemini AI"}
                    {aiPromptModal === "polish" && "Trau chuốt văn phong văn học"}
                    {aiPromptModal === "brainstorm" && "Gợi ý ý tưởng & Cốt truyện"}
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Tác phẩm: {title || "Chưa đặt tên"} • {category}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setAiPromptModal(null)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 text-xs font-medium"
              >
                Đóng
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {/* Optional author notes for fine-tuning */}
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Định hướng cho AI (tùy chọn):
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={aiAuthorNotes}
                    onChange={(e) => setAiAuthorNotes(e.target.value)}
                    placeholder="Ví dụ: Đoạn này hãy tập trung vào cảm xúc nội tâm, hoặc xuất hiện một nhân vật bất ngờ..."
                    className="flex-1 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleRunAiCoAuthor(aiPromptModal)}
                    disabled={isAiLoading}
                    className="px-3.5 py-2 rounded-xl bg-stone-900 dark:bg-stone-100 text-stone-100 dark:text-stone-900 text-xs font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    {isAiLoading ? "Đang xử lý..." : "Chạy lại"}
                  </button>
                </div>
              </div>

              {/* AI Content Preview */}
              <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700/60 min-h-[160px]">
                {isAiLoading ? (
                  <div className="flex flex-col items-center justify-center py-10 space-y-2 text-stone-500">
                    <Sparkles className="w-6 h-6 text-amber-600 animate-spin" />
                    <p className="text-xs">Gemini AI đang sáng tạo nội dung văn học...</p>
                  </div>
                ) : aiError ? (
                  <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg text-rose-700 text-xs">
                    {aiError}
                  </div>
                ) : aiResultText ? (
                  <div className="font-serif text-sm leading-relaxed whitespace-pre-line text-stone-800 dark:text-stone-200">
                    {aiResultText}
                  </div>
                ) : null}
              </div>
            </div>

            {/* Action Footer */}
            <div className="p-4 border-t border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-900/50 flex items-center justify-between">
              <span className="text-[11px] text-stone-500">
                {aiResultText ? `${aiResultText.split(/\s+/).filter(Boolean).length} từ tạo mới` : ""}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAiPromptModal(null)}
                  className="px-3 py-1.5 text-xs text-stone-600 dark:text-stone-400 hover:text-stone-900"
                >
                  Hủy bỏ
                </button>
                {aiResultText && aiPromptModal !== "brainstorm" && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleApplyAiText("replace")}
                      className="px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-medium hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                    >
                      Thay thế đoạn cũ
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyAiText("append")}
                      className="px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-xs cursor-pointer"
                    >
                      Nối tiếp vào chương
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Success Publish Celebration Modal */}
      {publishSuccessBook && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 w-full max-w-md rounded-2xl shadow-2xl p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto shadow-xs">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <span className="text-[11px] font-bold text-amber-600 uppercase tracking-wider">
                Xuất bản thành công
              </span>
              <h3 className="font-serif font-bold text-xl text-stone-900 dark:text-stone-100 mt-1">
                "{publishSuccessBook.title}"
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                Tác phẩm của tác giả {publishSuccessBook.author} đã được niêm yết trực tuyến trên thư viện READ+!
              </p>
            </div>

            <div className="p-3 bg-stone-50 dark:bg-stone-800 rounded-xl text-xs text-stone-600 dark:text-stone-300 flex justify-around">
              <span>{publishSuccessBook.totalPages} chương</span>
              <span>•</span>
              <span>Thể loại: {publishSuccessBook.category}</span>
              <span>•</span>
              <span>Tự sáng tác</span>
            </div>

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setPublishSuccessBook(null);
                  setActiveTab("my-books");
                }}
                className="flex-1 py-2.5 px-4 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer"
              >
                Xem danh sách sách
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = publishSuccessBook;
                  setPublishSuccessBook(null);
                  onOpenBook(target);
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <BookOpen className="w-4 h-4" />
                <span>Đọc tác phẩm ngay</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-app Delete Confirmation Modal for Published Books */}
      {bookToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 w-full max-w-md rounded-2xl shadow-2xl p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto shadow-xs">
              <Trash2 className="w-7 h-7" />
            </div>

            <div>
              <h3 className="font-serif font-bold text-lg text-stone-900 dark:text-stone-100">
                Xác nhận gỡ tác phẩm?
              </h3>
              <p className="text-sm font-semibold text-amber-700 dark:text-amber-400 mt-1 line-clamp-1">
                "{bookToDelete.title}"
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-2 leading-relaxed">
                Tác phẩm sáng tác này sẽ được xóa hoàn toàn khỏi danh mục và bộ nhớ của bạn.
              </p>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setBookToDelete(null)}
                className="flex-1 py-2.5 px-4 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-300 text-xs sm:text-sm font-semibold hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteBook?.(bookToDelete.id);
                  setBookToDelete(null);
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Xác nhận xóa</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PublishStudio;
