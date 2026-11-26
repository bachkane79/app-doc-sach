import React, { useState, useEffect, useMemo } from "react";
import { Book, TerminologyItem } from "../types";
import {
  BookOpen as BookA,
  Search,
  Sparkles,
  Bookmark,
  Check as BookmarkCheck,
  Copy,
  Check,
  Loader2,
  BookOpen,
  Bookmark as Tag,
  ShieldCheck as GraduationCap,
  BookOpen as MapPin,
  FileText as Quote,
} from "lucide-react";
import Markdown from "react-markdown";
import { getGlossaryForBook } from "../data/defaultGlossaries";
import { safeSetLocalStorage } from "../utils/safeStorage";

interface TerminologyPanelProps {
  book: Book;
  currentPage: number;
  currentPageContent?: string;
  themeStyles: any;
  onSaveToJournal?: (quote: string, note?: string) => void;
  initialTermToExplain?: string | null;
  onClearInitialTerm?: () => void;
}

const STORAGE_SAVED_TERMS = "readplus_saved_terms_v1";

interface BuiltinKnownTerm {
  patterns: RegExp[];
  term: string;
  category: "địa danh" | "điển tích" | "từ Hán-Việt" | "nhân vật" | "văn học" | "lịch sử";
  definition: string;
  etymology?: string;
}

const BUILTIN_LITERARY_AND_GEO_TERMS: BuiltinKnownTerm[] = [
  {
    patterns: [/Piugít\s*Xao/i, /Puget\s*Sound/i],
    term: "Vịnh Piugít Xao (Puget Sound)",
    category: "địa danh",
    definition:
      "Eo biển và vịnh lớn ở vùng Tây Bắc Thái Bình Dương (bang Washington, Hoa Kỳ), cửa ngõ hàng hải dẫn lên vùng đào vàng Alaska và Bắc Cực.",
    etymology: "Phiên âm tiếng Việt từ địa danh tiếng Anh: Puget Sound.",
  },
  {
    patterns: [/Xan\s*Điêgô/i, /San\s*Diego/i],
    term: "Xan Điêgô (San Diego)",
    category: "địa danh",
    definition:
      "Thành phố cảng miền Nam bang California (Hoa Kỳ), khí hậu nắng ấm quanh năm, đối lập hoàn toàn với vùng băng tuyết Bắc Cực.",
    etymology: "Phiên âm tiếng Việt từ địa danh San Diego (California).",
  },
  {
    patterns: [/Santa\s*Clara/i, /Kanta\s*Clara/i],
    term: "Thung lũng Santa Clara",
    category: "địa danh",
    definition:
      "Thung lũng trù phú ngập tràn ánh nắng ở miền Bắc California, nơi có dinh thự của Chánh án Miller — quê hương êm ấm của chú chó Buck trước khi bị bắt cóc.",
    etymology: "Santa Clara Valley (bang California, Hoa Kỳ).",
  },
  {
    patterns: [/kim\s*loại\s*màu\s*vàng/i, /cơn\s*sốt\s*vàng/i, /Bắc\s*Cực/i, /Klondike/i],
    term: "Cơn sốt vàng vùng Bắc Cực (Klondike Gold Rush)",
    category: "lịch sử",
    definition:
      "Làn sóng hàng trăm nghìn người đổ xô về vùng Klondike (Yukon, Canada) và Alaska cuối thế kỷ 19 khi phát hiện mỏ vàng dưới lớp băng giá, làm bùng nổ nhu cầu săn lùng những con chó khỏe mạnh kéo xe trượt tuyết.",
    etymology: "Sự kiện lịch sử Klondike Gold Rush (1896–1899).",
  },
  {
    patterns: [/bạch\s*dương/i, /thông\s*rụng\s*lá/i],
    term: "Cây bạch dương (Birch)",
    category: "văn học",
    definition:
      "Loài cây thân gỗ vỏ trắng đặc trưng của miền ôn đới và hàn đới, trồng dọc lối đi quanh trang viên rộng lớn của Chánh án Miller.",
  },
  {
    patterns: [/Chánh\s*án\s*Miller/i, /thẩm\s*phán\s*Miller/i, /\bMiller\b/i],
    term: "Chánh án Miller (Judge Miller)",
    category: "nhân vật",
    definition:
      "Vị thẩm phán giàu có, điền chủ đáng kính tại Thung lũng Santa Clara, chủ nhân đầu tiên hết mực yêu thương và tôn trọng chú chó Buck.",
  },
  {
    patterns: [/\bBuck\b/i, /\bBấc\b/i],
    term: "Chú chó Buck (Nhân vật trung tâm)",
    category: "nhân vật",
    definition:
      "Chú chó lai giữa giống Xanh Bécna (St. Bernard) khổng lồ và giống chó chăn cừu Scotland thông minh, mang cốt cách vương giả, trải qua hành trình sinh tồn khắc nghiệt nơi hoang dã.",
  },
  {
    patterns: [/Xanh\s*Bécna/i, /St\.\s*Bernard/i, /Saint\s*Bernard/i],
    term: "Giống chó Xanh Bécna (St. Bernard)",
    category: "văn học",
    definition:
      "Giống chó cứu hộ vùng núi tuyết Alps nổi tiếng với thân hình đồ sộ, sức vóc phi thường và lòng trung thành (bố của Buck là con chó Elmo thuộc giống này).",
  },
  {
    patterns: [/\bManuel\b/i, /Manuen/i],
    term: "Manuel (Người phụ việc làm vườn)",
    category: "nhân vật",
    definition:
      "Người phụ tá làm vườn tại trang viên Chánh án Miller vì đam mê cờ bạc (xổ số Trung Hoa) nên đã lén bắt trộm và bán Buck cho bọn buôn chó.",
  },
  {
    patterns: [/bản\s*năng/i, /hoang\s*dã/i, /tiếng\s*gọi/i],
    term: "Bản năng nguyên thủy (Primordial Instinct)",
    category: "văn học",
    definition:
      "Sức sống tiềm tàng và ký ức tổ tiên hoang dã thức tỉnh bên trong sinh vật khi rời bỏ thế giới văn minh để đối mặt với quy luật sinh tồn khắc nghiệt của tự nhiên.",
  },
  {
    patterns: [/tha\s*hóa/i],
    term: "Tha hóa (Từ Hán-Việt)",
    category: "từ Hán-Việt",
    definition:
      "Sự biến chất, đánh mất bản chất tốt đẹp ban đầu của con người dưới sức ép của hoàn cảnh xã hội hoặc lòng tham.",
  },
  {
    patterns: [/điển\s*hình/i, /hiện\s*thực/i],
    term: "Hình tượng điển hình văn học",
    category: "văn học",
    definition:
      "Nhân vật hoặc chi tiết nghệ thuật vừa mang cá tính sống động riêng biệt, vừa khái quát bản chất của một tầng lớp hay thời đại lịch sử.",
  },
];

function extractSentenceSnippet(fullText: string, keywordOrRegex: RegExp | string): string {
  if (!fullText) return "";
  const sentences = fullText
    .replace(/\n+/g, ". ")
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const s of sentences) {
    if (typeof keywordOrRegex === "string") {
      if (s.toLowerCase().includes(keywordOrRegex.toLowerCase())) {
        return s.length > 180 ? s.slice(0, 180).trim() + "..." : s;
      }
    } else if (keywordOrRegex.test(s)) {
      return s.length > 180 ? s.slice(0, 180).trim() + "..." : s;
    }
  }
  return fullText.slice(0, 140).trim() + (fullText.length > 140 ? "..." : "");
}

/**
 * Tự động quét nội dung trang hiện tại để trích xuất Địa danh phiên âm, Danh từ riêng,
 * Từ Hán-Việt và Khái niệm khó xuất hiện ngay trong trang đó.
 */
function scanPageTermsAutomatically(
  pageContent: string,
  book: Book,
  currentPage: number
): TerminologyItem[] {
  if (!pageContent || !pageContent.trim()) return [];

  const foundTerms: TerminologyItem[] = [];
  const seenKeys = new Set<string>();

  // 1. Quét từ bộ từ điển Địa danh phiên âm, Nhân vật, Lịch sử & Văn học chuẩn
  for (const entry of BUILTIN_LITERARY_AND_GEO_TERMS) {
    const matchedRegex = entry.patterns.find((rgx) => rgx.test(pageContent));
    if (matchedRegex) {
      const key = entry.term.toLowerCase();
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        const snippet = extractSentenceSnippet(pageContent, matchedRegex);
        foundTerms.push({
          id: `auto-page-${currentPage}-${foundTerms.length}`,
          term: entry.term,
          category: entry.category,
          definition: entry.definition,
          etymology: entry.etymology,
          contextUsage: snippet ? `"${snippet}"` : undefined,
          bookTitle: book.title,
          bookId: book.id,
          pageNumber: currentPage,
        });
      }
    }
  }

  // 2. Quét từ bộ Glossary của cuốn sách nếu từ đó xuất hiện trên trang hiện tại
  const bookGlossary = getGlossaryForBook(book.id);
  for (const gItem of bookGlossary) {
    const rawTerm = gItem.term.split("(")[0].trim();
    if (rawTerm.length >= 3 && pageContent.toLowerCase().includes(rawTerm.toLowerCase())) {
      const key = gItem.term.toLowerCase();
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        const snippet = extractSentenceSnippet(pageContent, rawTerm);
        foundTerms.push({
          ...gItem,
          id: `glossary-page-${currentPage}-${foundTerms.length}`,
          contextUsage: snippet ? `"${snippet}"` : gItem.contextUsage,
          pageNumber: currentPage,
        });
      }
    }
  }

  // 3. Phát hiện tự động các Danh từ riêng / Địa danh viết hoa nhiều âm tiết xuất hiện trong trang
  const properNounRegex =
    /\b([A-ZÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ][a-zà-ỹ]+(?:\s+[A-ZÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ][a-zà-ỹ]+){1,2})\b/g;

  const stopProperPhrases = new Set([
    "Chương Một",
    "Chương Hai",
    "Chương Ba",
    "Trong Khi",
    "Nhưng Mà",
    "Tuy Nhiên",
    "Bởi Vì",
    "Thế Nhưng",
  ]);

  let match: RegExpExecArray | null;
  while ((match = properNounRegex.exec(pageContent)) !== null && foundTerms.length < 8) {
    const candidate = match[1].trim();
    if (stopProperPhrases.has(candidate) || candidate.length < 5) continue;
    const lowerCandidate = candidate.toLowerCase();
    const alreadyCovered = Array.from(seenKeys).some(
      (k) => k.includes(lowerCandidate) || lowerCandidate.includes(k)
    );
    if (!alreadyCovered) {
      seenKeys.add(lowerCandidate);
      const snippet = extractSentenceSnippet(pageContent, candidate);
      foundTerms.push({
        id: `proper-${currentPage}-${foundTerms.length}`,
        term: candidate,
        category: "văn học",
        definition: `Danh từ riêng / Địa danh hoặc tên nhân vật xuất hiện tại trang ${currentPage} của tác phẩm "${book.title}". Đóng vai trò xác lập bối cảnh không gian và mạch tự sự.`,
        contextUsage: snippet ? `"${snippet}"` : undefined,
        bookTitle: book.title,
        bookId: book.id,
        pageNumber: currentPage,
      });
    }
  }

  return foundTerms;
}

export const TerminologyPanel: React.FC<TerminologyPanelProps> = ({
  book,
  currentPage,
  currentPageContent = "",
  themeStyles,
  onSaveToJournal,
  initialTermToExplain,
  onClearInitialTerm,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [activeTab, setActiveTab] = useState<"book_terms" | "saved_terms" | "lookup">("book_terms");

  // Saved terms in localStorage
  const [savedTerms, setSavedTerms] = useState<TerminologyItem[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_SAVED_TERMS);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  // Current selected term detail
  const [selectedTerm, setSelectedTerm] = useState<TerminologyItem | null>(null);

  // Extracted terms for the current page by AI
  const [aiPageTerms, setAiPageTerms] = useState<TerminologyItem[]>([]);
  const [isExtractingPageTerms, setIsExtractingPageTerms] = useState<boolean>(false);

  // Automatic local scan of the current page's text
  const autoScannedPageTerms = useMemo(
    () => scanPageTermsAutomatically(currentPageContent, book, currentPage),
    [currentPageContent, book, currentPage]
  );

  // Reset AI page terms when page changes
  useEffect(() => {
    setAiPageTerms([]);
  }, [currentPage, book.id]);

  // On-demand AI Term Explanation state
  const [lookupTermInput, setLookupTermInput] = useState<string>("");
  const [isExplaining, setIsExplaining] = useState<boolean>(false);
  const [aiExplanationResult, setAiExplanationResult] = useState<{
    term: string;
    explanation: string;
  } | null>(null);

  const [copied, setCopied] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const bookDefaultGlossary = useMemo(() => getGlossaryForBook(book.id), [book.id]);

  // Sync initial term from parent if provided
  useEffect(() => {
    if (initialTermToExplain && initialTermToExplain.trim()) {
      setActiveTab("lookup");
      setLookupTermInput(initialTermToExplain.trim());
      handleLookupTerm(initialTermToExplain.trim());
      onClearInitialTerm?.();
    }
  }, [initialTermToExplain]);

  const toggleSaveTerm = (termItem: TerminologyItem) => {
    setSavedTerms((prev) => {
      const exists = prev.some((t) => t.term.toLowerCase() === termItem.term.toLowerCase());
      let updated: TerminologyItem[];
      if (exists) {
        updated = prev.filter((t) => t.term.toLowerCase() !== termItem.term.toLowerCase());
        showToast(`Đã gỡ "${termItem.term}" khỏi Sổ tay thuật ngữ`);
      } else {
        const toAdd: TerminologyItem = {
          ...termItem,
          id: termItem.id || `term-${Date.now()}`,
          savedAt: new Date().toLocaleDateString("vi-VN"),
          bookTitle: termItem.bookTitle || book.title,
        };
        updated = [toAdd, ...prev];
        showToast(`Đã lưu "${termItem.term}" vào Sổ tay thuật ngữ!`);
      }
      safeSetLocalStorage(STORAGE_SAVED_TERMS, JSON.stringify(updated));
      return updated;
    });
  };

  const isTermSaved = (termName: string) =>
    savedTerms.some((t) => t.term.toLowerCase() === termName.toLowerCase());

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  const handleLookupTerm = async (termToLookup?: string) => {
    const term = (termToLookup || lookupTermInput).trim();
    if (!term || isExplaining) return;

    setIsExplaining(true);
    setAiExplanationResult(null);

    try {
      const res = await fetch("/api/ai/explain-term", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          term,
          contextSentence: currentPageContent ? currentPageContent.slice(0, 1200) : "",
          bookTitle: book.title,
          author: book.author,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.explanation) {
        throw new Error(data.error || "Fallback");
      }

      setAiExplanationResult({
        term,
        explanation: data.explanation,
      });
    } catch {
      const snippet = extractSentenceSnippet(currentPageContent, term);
      const fallbackExplanation = `**1. Giải thích ngắn gọn:**\nThuật ngữ hoặc cụm từ **"${term}"** xuất hiện tại trang ${currentPage} trong tác phẩm *"${book.title}"* (${book.author}). Cụm từ này góp phần khắc họa bối cảnh, hình tượng nhân vật và sắc thái biểu đạt của đoạn văn.\n\n**2. Ngữ cảnh trong trang sách:**\n> "${snippet || "Xuất hiện trong mạch trần thuật của trang đang đọc."}"\n\n**3. Giá trị biểu đạt:**\nGiúp người đọc hình dung rõ nét không gian nghệ thuật và chiều sâu tư tưởng mà tác giả gửi gắm.`;
      setAiExplanationResult({
        term,
        explanation: fallbackExplanation,
      });
    } finally {
      setIsExplaining(false);
    }
  };

  const handleExtractPageTermsWithAI = async () => {
    if (!currentPageContent.trim() || isExtractingPageTerms) return;
    setIsExtractingPageTerms(true);

    try {
      const res = await fetch("/api/ai/extract-page-terms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: currentPageContent,
          bookTitle: book.title,
          chapterTitle: `Trang ${currentPage}`,
        }),
      });

      const data = await res.json();
      if (res.ok && data.terms && Array.isArray(data.terms) && data.terms.length > 0) {
        const converted: TerminologyItem[] = data.terms.map((t: any, idx: number) => ({
          id: `extracted-${currentPage}-${idx}-${Date.now()}`,
          term: t.term,
          category: t.category || "văn học",
          definition: t.shortDefinition,
          contextUsage: t.contextSnippet ? `"${t.contextSnippet}"` : undefined,
          bookTitle: book.title,
          bookId: book.id,
          pageNumber: currentPage,
        }));
        setAiPageTerms(converted);
        showToast(`Đã quét ${converted.length} thuật ngữ trên trang ${currentPage}!`);
      } else {
        showToast(`Đã cập nhật ${autoScannedPageTerms.length} thuật ngữ trên trang ${currentPage}!`);
      }
    } catch {
      showToast(`Đã trích xuất ${autoScannedPageTerms.length} thuật ngữ trong trang ${currentPage}!`);
    } finally {
      setIsExtractingPageTerms(false);
    }
  };

  // Merge AI extracted terms + Auto-scanned current page terms
  const combinedCurrentPageTerms = useMemo(() => {
    const map = new Map<string, TerminologyItem>();
    for (const item of [...aiPageTerms, ...autoScannedPageTerms]) {
      const key = item.term.toLowerCase();
      if (!map.has(key)) {
        map.set(key, item);
      }
    }
    return Array.from(map.values()).filter((item) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.term.toLowerCase().includes(q) ||
        item.definition.toLowerCase().includes(q) ||
        (item.contextUsage && item.contextUsage.toLowerCase().includes(q))
      );
    });
  }, [aiPageTerms, autoScannedPageTerms, searchQuery]);

  const displayBookGlossary = useMemo(() => {
    const pageKeys = new Set(combinedCurrentPageTerms.map((t) => t.term.toLowerCase()));
    return bookDefaultGlossary.filter((item) => {
      if (pageKeys.has(item.term.toLowerCase())) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.term.toLowerCase().includes(q) ||
        (item.definition && item.definition.toLowerCase().includes(q))
      );
    });
  }, [bookDefaultGlossary, combinedCurrentPageTerms, searchQuery]);

  const displaySavedTerms = savedTerms.filter((item) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.term.toLowerCase().includes(q) ||
      (item.definition && item.definition.toLowerCase().includes(q))
    );
  });

  const handleCopyText = (content: string) => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    showToast("Đã sao chép vào bộ nhớ tạm!");
  };

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden text-xs">
      {toastMessage && (
        <div className="bg-amber-600 text-white text-[11px] font-semibold py-1.5 px-3 text-center animate-in fade-in slide-in-from-top-1 z-30">
          {toastMessage}
        </div>
      )}

      {/* Search & Scan Header */}
      <div className="p-3 border-b border-black/10 dark:border-white/10 space-y-2 bg-black/[0.03] dark:bg-white/[0.03]">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 opacity-50" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Lọc địa danh, từ Hán-Việt, điển tích..."
              className={`w-full pl-8 pr-3 py-1.5 rounded-lg border text-xs ${themeStyles.input} focus:outline-none focus:ring-1 focus:ring-amber-500`}
            />
          </div>
          <button
            onClick={handleExtractPageTermsWithAI}
            disabled={isExtractingPageTerms || !currentPageContent.trim()}
            className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold flex items-center gap-1.5 shrink-0 transition-colors disabled:opacity-40 cursor-pointer"
            title="Quét chuyên sâu các từ khó, địa danh & điển tích xuất hiện trong trang này"
          >
            {isExtractingPageTerms ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-amber-200" />
            )}
            <span>Quét trang {currentPage}</span>
          </button>
        </div>

        <div className="flex rounded-lg bg-black/5 dark:bg-white/5 p-0.5 text-[11px] font-semibold">
          <button
            onClick={() => {
              setActiveTab("book_terms");
              setSelectedTerm(null);
            }}
            className={`flex-1 py-1 text-center rounded-md transition-all cursor-pointer ${
              activeTab === "book_terms"
                ? "bg-white dark:bg-stone-800 text-amber-700 dark:text-amber-400 shadow-2xs font-bold"
                : "opacity-70 hover:opacity-100"
            }`}
          >
            Trang {currentPage} ({combinedCurrentPageTerms.length})
          </button>
          <button
            onClick={() => {
              setActiveTab("saved_terms");
              setSelectedTerm(null);
            }}
            className={`flex-1 py-1 text-center rounded-md transition-all cursor-pointer ${
              activeTab === "saved_terms"
                ? "bg-white dark:bg-stone-800 text-amber-700 dark:text-amber-400 shadow-2xs font-bold"
                : "opacity-70 hover:opacity-100"
            }`}
          >
            Sổ tay ({savedTerms.length})
          </button>
          <button
            onClick={() => {
              setActiveTab("lookup");
              setSelectedTerm(null);
            }}
            className={`flex-1 py-1 text-center rounded-md transition-all cursor-pointer ${
              activeTab === "lookup"
                ? "bg-white dark:bg-stone-800 text-amber-700 dark:text-amber-400 shadow-2xs font-bold"
                : "opacity-70 hover:opacity-100"
            }`}
          >
            Tra cứu sâu
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {activeTab === "book_terms" && (
          <>
            {/* Terms automatically detected in Current Page */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-amber-800 dark:text-amber-400 uppercase tracking-wider">
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Thuật ngữ & Địa danh tại Trang {currentPage}</span>
                </div>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300">
                  {combinedCurrentPageTerms.length} mục
                </span>
              </div>

              {combinedCurrentPageTerms.length > 0 ? (
                <div className="space-y-2.5">
                  {combinedCurrentPageTerms.map((termItem) => (
                    <div
                      key={termItem.id}
                      onClick={() => setSelectedTerm(termItem)}
                      className={`p-3 rounded-xl border transition-all cursor-pointer hover:border-amber-500/60 space-y-2 ${
                        selectedTerm?.term === termItem.term
                          ? "border-amber-600 bg-amber-500/10 shadow-xs"
                          : `${themeStyles.card}`
                      }`}
                    >
                      {/* 1. Từ gốc trong sách */}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider opacity-60 block">
                            Từ gốc trong sách:
                          </span>
                          <span className="font-serif font-bold text-sm text-amber-900 dark:text-amber-300">
                            {termItem.term}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {termItem.category && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold capitalize">
                              {termItem.category}
                            </span>
                          )}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSaveTerm(termItem);
                            }}
                            className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
                            title={
                              isTermSaved(termItem.term)
                                ? "Đã lưu vào Sổ tay"
                                : "Lưu vào Sổ tay"
                            }
                          >
                            {isTermSaved(termItem.term) ? (
                              <BookmarkCheck className="w-3.5 h-3.5 text-amber-600" />
                            ) : (
                              <Bookmark className="w-3.5 h-3.5 opacity-60" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* 2. Giải thích ngắn gọn */}
                      <div className="space-y-0.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider opacity-60 block">
                          Giải thích ngắn gọn:
                        </span>
                        <p className="text-stone-700 dark:text-stone-200 text-xs leading-relaxed">
                          {termItem.definition}
                        </p>
                      </div>

                      {/* 3. Ngữ cảnh xuất hiện */}
                      {termItem.contextUsage && (
                        <div className="p-2 rounded-lg bg-black/[0.04] dark:bg-white/[0.04] border-l-2 border-amber-500 space-y-0.5">
                          <span className="text-[10px] font-bold text-amber-800 dark:text-amber-400 flex items-center gap-1">
                            <Quote className="w-2.5 h-2.5" />
                            <span>Ngữ cảnh xuất hiện (Trang {currentPage}):</span>
                          </span>
                          <p className="text-[11px] italic font-serif opacity-85 leading-relaxed">
                            {termItem.contextUsage}
                          </p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 rounded-xl border border-dashed border-black/15 dark:border-white/15 text-center space-y-2">
                  <p className="text-xs opacity-75">
                    Bấm nút <strong>"Quét trang {currentPage}"</strong> để AI trích xuất toàn bộ từ khó, địa danh và điển tích trên trang này.
                  </p>
                </div>
              )}
            </div>

            {/* Book-wide Glossary */}
            {displayBookGlossary.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-black/10 dark:border-white/10">
                <div className="flex items-center justify-between text-[11px] font-bold opacity-75 uppercase tracking-wider">
                  <div className="flex items-center gap-1.5">
                    <BookA className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                    <span>Từ điển thuật ngữ toàn tác phẩm ({displayBookGlossary.length})</span>
                  </div>
                </div>

                {displayBookGlossary.map((termItem) => (
                  <div
                    key={termItem.id}
                    onClick={() => setSelectedTerm(termItem)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer hover:border-amber-500/50 space-y-1.5 ${
                      selectedTerm?.term === termItem.term
                        ? "border-amber-600 bg-amber-500/10 shadow-xs"
                        : `${themeStyles.card}`
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-stone-900 dark:text-stone-100 text-xs">
                        {termItem.term}
                      </span>
                      <div className="flex items-center gap-1">
                        {termItem.category && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-stone-200/60 dark:bg-stone-800 text-stone-700 dark:text-stone-300 font-medium capitalize">
                            {termItem.category}
                          </span>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSaveTerm(termItem);
                          }}
                          className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
                        >
                          {isTermSaved(termItem.term) ? (
                            <BookmarkCheck className="w-3.5 h-3.5 text-amber-600" />
                          ) : (
                            <Bookmark className="w-3.5 h-3.5 opacity-60" />
                          )}
                        </button>
                      </div>
                    </div>
                    <p className="text-stone-600 dark:text-stone-300 text-[11px] leading-relaxed">
                      {termItem.definition}
                    </p>
                    {termItem.contextUsage && (
                      <p className="text-[11px] italic opacity-75 border-l-2 border-amber-500/50 pl-2">
                        Ngữ cảnh: {termItem.contextUsage}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* TAB 2: SAVED TERMS NOTEBOOK */}
        {activeTab === "saved_terms" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-[11px] font-semibold opacity-75">
              <span>Sổ tay thuật ngữ đã lưu ({displaySavedTerms.length})</span>
              {displaySavedTerms.length > 0 && (
                <button
                  onClick={() => {
                    const text = displaySavedTerms
                      .map(
                        (t) =>
                          `• ${t.term}: ${t.definition}\n  (Nguồn: ${t.bookTitle || book.title})`
                      )
                      .join("\n\n");
                    handleCopyText(text);
                  }}
                  className="hover:underline flex items-center gap-1 text-amber-700 dark:text-amber-400 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>Sao chép tất cả</span>
                </button>
              )}
            </div>

            {displaySavedTerms.length > 0 ? (
              displaySavedTerms.map((termItem) => (
                <div
                  key={termItem.id}
                  onClick={() => setSelectedTerm(termItem)}
                  className={`p-3 rounded-xl border transition-all cursor-pointer space-y-1.5 ${themeStyles.card}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-stone-900 dark:text-stone-100 text-xs">
                      {termItem.term}
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSaveTerm(termItem);
                      }}
                      className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
                    >
                      <BookmarkCheck className="w-4 h-4 text-amber-600" />
                    </button>
                  </div>
                  <p className="text-stone-600 dark:text-stone-300 text-[11px] leading-relaxed">
                    {termItem.definition}
                  </p>
                  <div className="flex items-center justify-between text-[10px] opacity-60 pt-1.5 border-t border-black/5 dark:border-white/5">
                    <span>{termItem.bookTitle}</span>
                    <span>{termItem.savedAt || "Đã lưu"}</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="p-8 text-center opacity-60 space-y-2">
                <Bookmark className="w-8 h-8 mx-auto text-amber-700/60" />
                <p className="text-xs font-semibold">
                  Chưa có thuật ngữ nào được lưu trong sổ tay.
                </p>
                <p className="text-[11px] max-w-xs mx-auto">
                  Nhấn vào biểu tượng dấu trang cạnh bất kỳ thuật ngữ nào để lưu lại ôn tập.
                </p>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: ON-DEMAND AI LOOKUP */}
        {activeTab === "lookup" && (
          <div className="space-y-3">
            <div className={`p-3.5 rounded-xl ${themeStyles.card} space-y-2.5`}>
              <div className="flex items-center gap-1.5 font-bold text-amber-800 dark:text-amber-400 text-xs uppercase tracking-wider">
                <GraduationCap className="w-4 h-4" />
                <span>Tra cứu Điển tích & Địa danh chuyên sâu</span>
              </div>
              <p className="text-[11px] opacity-75 leading-relaxed">
                Nhập bất kỳ địa danh phiên âm, từ Hán-Việt, khái niệm văn học hoặc điển tích để phân tích nguồn gốc và ngữ cảnh xuất hiện.
              </p>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleLookupTerm();
                }}
                className="flex gap-1.5"
              >
                <input
                  type="text"
                  value={lookupTermInput}
                  onChange={(e) => setLookupTermInput(e.target.value)}
                  placeholder="Nhập thuật ngữ hoặc địa danh..."
                  className={`flex-1 px-3 py-1.5 rounded-lg border text-xs ${themeStyles.input} focus:outline-none focus:ring-1 focus:ring-amber-500`}
                />
                <button
                  type="submit"
                  disabled={!lookupTermInput.trim() || isExplaining}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40 shrink-0"
                >
                  {isExplaining ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>Tra cứu</span>
                </button>
              </form>
            </div>

            {isExplaining && (
              <div className="py-10 flex flex-col items-center justify-center space-y-3 opacity-70">
                <Loader2 className="w-6 h-6 animate-spin text-amber-600" />
                <p className="text-xs font-medium">Đang phân tích từ nguyên và ngữ cảnh...</p>
              </div>
            )}

            {aiExplanationResult && !isExplaining && (
              <div className={`p-4 rounded-xl border ${themeStyles.card} space-y-3 animate-in fade-in`}>
                <div className="flex items-center justify-between border-b border-black/10 dark:border-white/10 pb-2">
                  <span className="font-serif font-bold text-sm text-amber-800 dark:text-amber-300">
                    "{aiExplanationResult.term}"
                  </span>
                  <button
                    onClick={() =>
                      toggleSaveTerm({
                        id: `lookup-${Date.now()}`,
                        term: aiExplanationResult.term,
                        definition: aiExplanationResult.explanation,
                        bookTitle: book.title,
                        pageNumber: currentPage,
                      })
                    }
                    className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <Bookmark className="w-3 h-3" />
                    <span>{isTermSaved(aiExplanationResult.term) ? "Đã lưu" : "Lưu sổ tay"}</span>
                  </button>
                </div>

                <div className="text-xs prose prose-stone dark:prose-invert max-w-none leading-relaxed space-y-2">
                  <Markdown>{aiExplanationResult.explanation}</Markdown>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Selected Term Detail Modal */}
        {selectedTerm && activeTab !== "lookup" && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in">
            <div
              className={`w-full max-w-lg p-5 rounded-2xl border shadow-2xl ${themeStyles.sheet} space-y-4 max-h-[85vh] overflow-y-auto animate-in zoom-in-95`}
            >
              <div className="flex items-center justify-between border-b border-black/10 dark:border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center shadow-xs">
                    <BookA className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-serif font-bold text-base text-stone-900 dark:text-stone-100">
                      {selectedTerm.term}
                    </h3>
                    {selectedTerm.category && (
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400 capitalize">
                        {selectedTerm.category}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => setSelectedTerm(null)}
                  className="p-1 rounded-lg opacity-60 hover:opacity-100 text-sm cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {selectedTerm.etymology && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-stone-800 dark:text-stone-200 space-y-1">
                  <span className="font-bold text-[11px] text-amber-900 dark:text-amber-300 flex items-center gap-1">
                    <Tag className="w-3 h-3" />
                    <span>Nguồn gốc & Phiên âm:</span>
                  </span>
                  <p className="text-[11px] leading-relaxed">{selectedTerm.etymology}</p>
                </div>
              )}

              <div className="space-y-1.5">
                <span className="font-bold text-[11px] text-stone-700 dark:text-stone-300 uppercase tracking-wider">
                  Giải thích ngắn gọn:
                </span>
                <p className="text-xs sm:text-sm leading-relaxed text-stone-900 dark:text-stone-100 font-serif">
                  {selectedTerm.definition}
                </p>
              </div>

              {selectedTerm.contextUsage && (
                <div className="space-y-1 p-3 rounded-xl bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5">
                  <span className="font-bold text-[11px] text-amber-800 dark:text-amber-400">
                    Ngữ cảnh xuất hiện trong sách:
                  </span>
                  <p className="text-xs italic text-stone-700 dark:text-stone-300 leading-relaxed font-serif">
                    {selectedTerm.contextUsage}
                  </p>
                </div>
              )}

              <div className="pt-3 border-t border-black/10 dark:border-white/10 flex items-center justify-between gap-2">
                <button
                  onClick={() => toggleSaveTerm(selectedTerm)}
                  className="px-3 py-1.5 rounded-xl border border-amber-600/30 text-amber-800 dark:text-amber-300 font-semibold flex items-center gap-1.5 hover:bg-amber-500/10 cursor-pointer text-xs"
                >
                  {isTermSaved(selectedTerm.term) ? (
                    <>
                      <BookmarkCheck className="w-4 h-4 text-amber-600" />
                      <span>Đã lưu sổ tay</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className="w-4 h-4" />
                      <span>Lưu vào sổ tay</span>
                    </>
                  )}
                </button>

                {onSaveToJournal && (
                  <button
                    onClick={() => {
                      onSaveToJournal(
                        `Thuật ngữ: ${selectedTerm.term}\n\n${selectedTerm.definition}`,
                        `Trang ${currentPage} • "${book.title}"`
                      );
                      showToast("Đã lưu vào Nhật ký đọc!");
                    }}
                    className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold flex items-center gap-1.5 cursor-pointer text-xs"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Lưu vào Nhật ký</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default TerminologyPanel;
