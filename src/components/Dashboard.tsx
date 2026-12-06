import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { Book, ReadingStats, StudentExperimentRegistration } from "../types";
import { getVietnamWeekDays } from "../utils/vietnamTime";
import {
  BookOpen,
  Upload,
  Sparkles,
  CheckCircle2,
  Flame,
  ChevronRight,
  BookMarked,
  Trash2,
  RotateCcw,
  Globe,
  Bookmark,
  QrCode,
  MessageSquare,
  Search,
  Clock,
  Calendar,
  Award,
  Compass,
  FlaskConical,
  HeartHandshake,
  Landmark,
  GraduationCap,
  Star,
  Smartphone,
  ShieldCheck,
  Repeat,
  ArrowLeftRight,
  ClipboardList,
  Trophy,
  ArrowRight,
  X,
  Check,
  MapPin,
  Users,
  Library,
  Image as ImageIcon,
  UserCheck,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { useAuth, ADMIN_EMAIL } from "../contexts/AuthContext";
import { getLibraryBorrowStatusText } from "../utils/libraryBorrowUtils";
import { WeeklyReadingChart } from "./WeeklyReadingChart";
import { MyReadingCornerStats } from "./MyReadingCornerStats";
import { BookQuizModal } from "./BookQuizModal";
import { LibraryBookAdminModal } from "./LibraryBookAdminModal";
import { isExternalWebLinkBook } from "./ExternalWebLinkReader";

interface DashboardProps {
  books: Book[];
  stats?: ReadingStats;
  onSelectBook: (book: Book) => void;
  onOpenUpload: () => void;
  onOpenQrScanner?: () => void;
  onOpenBookForum?: (bookId: string) => void;
  onRecordReadingSession?: (
    minutesAdded: number,
    pagesAdded: number,
    bookInfo?: { id?: string; title?: string; author?: string },
    secondsAdded?: number,
    recoveredStreakDays?: number
  ) => void;
  onOpenPublish?: () => void;
  onOpenJournal?: () => void;
  onOpenChallenges?: () => void;
  onOpenCommunity?: () => void;
  onOpenOnlineLibrary?: (query?: string) => void;
  onAddBookToLibrary?: (book: Book) => void;
  onAddWithAI?: (bookTitle: string) => Promise<void>;
  onDeleteBook?: (bookId: string) => void;
  onUpdateLibraryBook?: (
    bookId: string,
    updates: Partial<
      Pick<Book, "coverUrl" | "status" | "borrowerName" | "borrowedAt" | "dueDate" | "isLibraryBook">
    >
  ) => Promise<void> | void;
  onOpenFinder: () => void;
  readingStreak: number;
  readingMinutesToday?: number;
  onReadingTimeChange?: (minutes: number) => void;
  onRestoreSampleBooks?: () => void;
  onOpenDefaultLibrary?: () => void;
  onOpenKhktPortal?: (subTab?: "student" | "admin") => void;
  onOpenPaperBookCamera?: () => void;
  onOpenExternalWebReader?: () => void;
  myRegistration?: StudentExperimentRegistration | null;
  pendingRegistrationsCount?: number;
}

interface ExploreCategoryItem {
  id: string;
  label: string;
  shortLabel: string;
  keywords: string[];
  icon: React.FC<{ className?: string }>;
  tileBg: string;
  iconBg: string;
  iconColor: string;
  badgeBg: string;
  badgeText: string;
}

const EXPLORE_8_CATEGORIES: ExploreCategoryItem[] = [
  {
    id: "Văn học Việt Nam",
    label: "Văn học Việt Nam",
    shortLabel: "Văn học Việt Nam",
    keywords: ["việt", "kinh điển", "hiện thực", "tô hoài", "vũ trọng phụng", "ngô tất tố", "nam cao"],
    icon: Landmark,
    tileBg: "bg-emerald-50/90 dark:bg-emerald-950/30 border-emerald-200/70 dark:border-emerald-800/50",
    iconBg: "bg-emerald-500/15 dark:bg-emerald-500/20",
    iconColor: "text-emerald-700 dark:text-emerald-300",
    badgeBg: "bg-emerald-100/90 dark:bg-emerald-900/50",
    badgeText: "text-emerald-800 dark:text-emerald-300",
  },
  {
    id: "Văn học nước ngoài",
    label: "Văn học nước ngoài",
    shortLabel: "Văn học nước ngoài",
    keywords: ["nước ngoài", "thế giới", "tiểu thuyết", "antoine", "hoàng tử bé", "nhà giả kim"],
    icon: Globe,
    tileBg: "bg-orange-50/90 dark:bg-orange-950/30 border-orange-200/70 dark:border-orange-800/50",
    iconBg: "bg-orange-500/15 dark:bg-orange-500/20",
    iconColor: "text-orange-600 dark:text-orange-300",
    badgeBg: "bg-orange-100/90 dark:bg-orange-900/50",
    badgeText: "text-orange-800 dark:text-orange-300",
  },
  {
    id: "Khoa học",
    label: "Khoa học",
    shortLabel: "Khoa học",
    keywords: ["khoa học", "vũ trụ", "tự nhiên", "sinh học", "vật lý", "carl sagan", "công nghệ"],
    icon: FlaskConical,
    tileBg: "bg-purple-50/90 dark:bg-purple-950/30 border-purple-200/70 dark:border-purple-800/50",
    iconBg: "bg-purple-500/15 dark:bg-purple-500/20",
    iconColor: "text-purple-600 dark:text-purple-300",
    badgeBg: "bg-purple-100/90 dark:bg-purple-900/50",
    badgeText: "text-purple-800 dark:text-purple-300",
  },
  {
    id: "Kỹ năng sống",
    label: "Kỹ năng sống",
    shortLabel: "Kỹ năng sống",
    keywords: ["kỹ năng", "tư duy", "phát triển", "sống", "tâm lý", "thói quen"],
    icon: HeartHandshake,
    tileBg: "bg-pink-50/90 dark:bg-pink-950/30 border-pink-200/70 dark:border-pink-800/50",
    iconBg: "bg-pink-500/15 dark:bg-pink-500/20",
    iconColor: "text-pink-600 dark:text-pink-300",
    badgeBg: "bg-pink-100/90 dark:bg-pink-900/50",
    badgeText: "text-pink-800 dark:text-pink-300",
  },
  {
    id: "Lịch sử - Văn hóa",
    label: "Lịch sử - Văn hóa",
    shortLabel: "Lịch sử - Văn hóa",
    keywords: ["lịch sử", "văn hóa", "cổ đại", "truyền thống", "đại việt", "di sản"],
    icon: BookOpen,
    tileBg: "bg-blue-50/90 dark:bg-blue-950/30 border-blue-200/70 dark:border-blue-800/50",
    iconBg: "bg-blue-500/15 dark:bg-blue-500/20",
    iconColor: "text-blue-600 dark:text-blue-300",
    badgeBg: "bg-blue-100/90 dark:bg-blue-900/50",
    badgeText: "text-blue-800 dark:text-blue-300",
  },
  {
    id: "Kiến thức học đường",
    label: "Kiến thức học đường",
    shortLabel: "Kiến thức học đường",
    keywords: ["học đường", "giáo khoa", "ngữ văn", "học tập", "nghiên cứu", "bản gốc"],
    icon: GraduationCap,
    tileBg: "bg-teal-50/90 dark:bg-teal-950/30 border-teal-200/70 dark:border-teal-800/50",
    iconBg: "bg-teal-500/15 dark:bg-teal-500/20",
    iconColor: "text-teal-700 dark:text-teal-300",
    badgeBg: "bg-teal-100/90 dark:bg-teal-900/50",
    badgeText: "text-teal-800 dark:text-teal-300",
  },
  {
    id: "Gương sáng",
    label: "Gương sáng",
    shortLabel: "Gương sáng",
    keywords: ["gương sáng", "danh nhân", "hồi ký", "nhật ký", "truyền cảm hứng"],
    icon: Star,
    tileBg: "bg-amber-50/90 dark:bg-amber-950/30 border-amber-200/70 dark:border-amber-800/50",
    iconBg: "bg-amber-500/15 dark:bg-amber-500/20",
    iconColor: "text-amber-600 dark:text-amber-300",
    badgeBg: "bg-amber-100/90 dark:bg-amber-900/50",
    badgeText: "text-amber-800 dark:text-amber-300",
  },
  {
    id: "Sách mới/Thử thách",
    label: "Sách mới/Thử thách",
    shortLabel: "Sách mới/Thử thách",
    keywords: ["mới", "thử thách", "đề cử", "khám phá"],
    icon: Sparkles,
    tileBg: "bg-rose-50/90 dark:bg-rose-950/30 border-rose-200/70 dark:border-rose-800/50",
    iconBg: "bg-rose-500/15 dark:bg-rose-500/20",
    iconColor: "text-rose-600 dark:text-rose-300",
    badgeBg: "bg-rose-100/90 dark:bg-rose-900/50",
    badgeText: "text-rose-800 dark:text-rose-300",
  },
];

// Curated showcase books matching image_0.png ("Dế Mèn phiêu lưu ký", "Hoàng tử bé", "Vũ trụ")
const SHOWCASE_SUGGESTED_BOOKS: Book[] = [
  {
    id: "showcase-de-men-phieu-luu-ky",
    title: "Dế Mèn phiêu lưu ký",
    author: "Tô Hoài",
    category: "Văn học Việt Nam",
    coverUrl:
      "https://images.unsplash.com/photo-1544947950-fa07a98d237f?auto=format&fit=crop&q=80&w=600",
    description:
      "Tác phẩm văn học thiếu nhi kinh điển của nhà văn Tô Hoài kể về hành trình trưởng thành, vượt qua tính kiêu ngạo và kết tình huynh đệ của chú Dế Mèn cùng Dế Trũi qua khắp thế giới loài vật.",
    totalPages: 3,
    currentPage: 1,
    progressPercentage: 0,
    fileType: "online",
    isUnabridged: true,
    lastReadAt: "Chưa đọc",
    pages: [
      {
        pageNumber: 1,
        chapterTitle: "Chương I: Tôi sống độc lập từ thuở bé — Bài học đường đời đầu tiên",
        content:
          "Tôi sống độc lập từ thuở bé. Ấy là tục lệ lâu đời trong họ nhà dế chúng tôi...\n\nBởi tôi ăn uống điều độ và làm việc có chừng mực nên tôi chóng lớn lắm. Chẳng bao lâu, tôi đã trở thành một chàng dế thanh niên cường tráng. Đôi càng tôi mẫm bóng. Những cái vuốt ở chân, ở khoeo cứ cứng dần và nhọn hoắt...\n\nNhưng tính hung hăng, hống hách của tuổi trẻ đã khiến tôi trêu chọc chị Cốc, dẫn đến cái chết thương tâm của Dế Choắt và để lại cho tôi bài học đường đời đầu tiên không bao giờ quên.",
      },
      {
        pageNumber: 2,
        chapterTitle: "Chương II: Cuộc phiêu lưu bắt đầu — Kết nghĩa anh em với Dế Trũi",
        content:
          "Rời chiếc hang cũ, tôi quyết tâm đi khắp thế giới để mở rộng tầm mắt. Trên đường đi, tôi gặp Dế Trũi — một người bạn hiền lành, nghĩa khí và dũng cảm.\n\nHai anh em chúng tôi kết nghĩa sinh tử, cùng nhau vượt qua đầm lầy, đồng cỏ, mùa đông giá rét để tìm đến những vùng đất mới.",
      },
      {
        pageNumber: 3,
        chapterTitle: "Chương III: Muôn loài cùng kết tình thân ái",
        content:
          "Trải qua bao biến cố nơi xóm Lầy Lội, vương quốc Kiến và những miền đất xa xôi, Dế Mèn nhận ra ước vọng lớn lao nhất: Muôn loài trên thế gian cùng đoàn kết, yêu thương và sống hòa bình dưới bầu trời chung.",
      },
    ],
  },
  {
    id: "showcase-hoang-tu-be",
    title: "Hoàng tử bé",
    author: "Antoine de Saint-Exupéry",
    category: "Văn học nước ngoài",
    coverUrl:
      "https://images.unsplash.com/photo-1512820790803-83ca734da794?auto=format&fit=crop&q=80&w=600",
    description:
      "Kiệt tác văn học thế giới giàu chất thơ về cậu bé đến từ tiểu hành tinh B-612, bông hồng kiêu kỳ và con cáo nhỏ với thông điệp bất hủ: 'Người ta chỉ nhìn thấy rõ bằng trái tim'.",
    totalPages: 3,
    currentPage: 1,
    progressPercentage: 0,
    fileType: "online",
    isUnabridged: true,
    lastReadAt: "Chưa đọc",
    pages: [
      {
        pageNumber: 1,
        chapterTitle: "Chương I: Bức vẽ con trăn và cuộc gặp gỡ giữa sa mạc",
        content:
          "Khi lên sáu tuổi, tôi có nhìn thấy một bức tranh tuyệt đẹp trong cuốn sách kể về Rừng Nguyên Sinh...\n\nGiữa sa mạc Sahara mênh mông khi máy bay bị hỏng động cơ, một giọng nói trong trẻo vang lên: 'Xin bạn... hãy vẽ giúp tôi một con cừu!' Đó là cuộc gặp gỡ kỳ diệu của tôi với Hoàng tử bé.",
      },
      {
        pageNumber: 2,
        chapterTitle: "Chương II: Tiểu hành tinh B-612 và Bông hồng duy nhất",
        content:
          "Trên tiểu hành tinh B-612 bé nhỏ, Hoàng tử bé mỗi ngày đều dọn sạch các mầm cây bao báp, ngắm hoàng hôn và chăm sóc một đóa hoa hồng kiêu hãnh nhưng yếu đuối.",
      },
      {
        pageNumber: 3,
        chapterTitle: "Chương III: Bí mật của Cáo — Điều cốt lõi vô hình trước mắt thường",
        content:
          "Cáo nói với Hoàng tử bé: 'Đây là bí mật của mình. Nó rất giản dị: Người ta chỉ nhìn thấy thật rõ bằng trái tim. Cái cốt yếu thì mắt thường không thể nhìn thấy được. Chính thời gian bạn dành cho bông hồng của bạn đã khiến bông hồng ấy trở nên quan trọng đến thế.'",
      },
    ],
  },
  {
    id: "showcase-vu-tru-cosmos",
    title: "Vũ trụ",
    author: "Carl Sagan",
    category: "Khoa học",
    coverUrl:
      "https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&q=80&w=600",
    description:
      "Chuyến du hành vĩ đại xuyên qua 14 tỷ năm tiến hóa của Vũ trụ, từ những hạt bụi sao đầu tiên đến sự sống trên Trái Đất và khát vọng khám phá các thiên hà xa xôi của nhân loại.",
    totalPages: 3,
    currentPage: 1,
    progressPercentage: 0,
    fileType: "online",
    isUnabridged: true,
    lastReadAt: "Chưa đọc",
    pages: [
      {
        pageNumber: 1,
        chapterTitle: "Chương I: Bên bờ Đại dương Vũ trụ",
        content:
          "Vũ trụ là tất cả những gì đã, đang và sẽ tồn tại. Chỉ cần chiêm ngưỡng Vũ trụ thôi cũng đủ làm chúng ta rung động: một cảm giác râm ran dọc sống lưng, giọng nói nghẹn lại, và một cảm thức mong manh như đang rơi từ trên cao xuống...\n\nChúng ta được tạo nên từ bụi sao (starstuff). Chúng ta là cách để Vũ trụ tự nhận thức về chính mình.",
      },
      {
        pageNumber: 2,
        chapterTitle: "Chương II: Một giọng nói trong bản hòa ca Vũ trụ",
        content:
          "Sự sống trên Trái Đất đã tiến hóa suốt 4 tỷ năm qua từ những phân tử hữu cơ đơn giản nhất đến những bộ não có khả năng đặt câu hỏi về nguồn gốc của các vì sao.",
      },
      {
        pageNumber: 3,
        chapterTitle: "Chương III: Đốm xanh mờ (Pale Blue Dot)",
        content:
          "Hãy nhìn lại chấm sáng nhỏ bé kia. Đó là nhà. Đó là chúng ta. Trên chấm xanh ấy, mọi người bạn từng yêu thương, mọi người bạn từng biết, mọi con người từng tồn tại đã sống trọn cuộc đời của họ.",
      },
    ],
  },
];

const getCategoryBadgeStyle = (category: string) => {
  const lower = (category || "").toLowerCase();
  if (lower.includes("việt") || lower.includes("kinh điển")) {
    return "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200/60 dark:border-emerald-800/50";
  }
  if (lower.includes("nước ngoài") || lower.includes("thế giới")) {
    return "bg-orange-50 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300 border-orange-200/60 dark:border-orange-800/50";
  }
  if (lower.includes("khoa học")) {
    return "bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300 border-purple-200/60 dark:border-purple-800/50";
  }
  return "bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300 border-teal-200/60 dark:border-teal-800/50";
};

interface SuggestedBookCardProps {
  book: Book;
  isAuthorizedAdmin: boolean;
  canUpdateLibraryBook: boolean;
  canDeleteBook: boolean;
  canOpenForum: boolean;
  onSelect: (book: Book) => void;
  onEditCover: (book: Book) => void;
  onEditBorrow: (book: Book) => void;
  onOpenForum: (bookId: string) => void;
  onRequestDelete: (book: Book) => void;
}

const SuggestedBookCard: React.FC<SuggestedBookCardProps> = React.memo(
  ({
    book,
    isAuthorizedAdmin,
    canUpdateLibraryBook,
    canDeleteBook,
    canOpenForum,
    onSelect,
    onEditCover,
    onEditBorrow,
    onOpenForum,
    onRequestDelete,
  }) => {
    const isShowcaseOnly = book.id.startsWith("showcase-");
    const isBorrowed = book.status === "BORROWED" && Boolean(book.borrowerName);
    const borrowStatusText = useMemo(() => getLibraryBorrowStatusText(book), [book]);

    return (
      <div
        onClick={() => onSelect(book)}
        className="snap-start shrink-0 w-[210px] sm:w-auto group bg-[#F8FAFC] dark:bg-slate-900/90 rounded-2xl border border-slate-200/80 dark:border-slate-800 hover:border-[#2E7D4E] p-3 sm:p-3.5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between cursor-pointer"
      >
        <div className="space-y-2.5">
          <div className="w-full aspect-[3/4] rounded-xl overflow-hidden shadow-sm border border-slate-200/80 dark:border-slate-700 bg-slate-200 relative">
            <img
              src={book.coverUrl}
              alt={book.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />

            {book.isLibraryBook ? (
              <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-amber-500/95 text-white text-[10px] font-bold flex items-center gap-1 shadow-xs backdrop-blur-xs">
                <Library className="w-3 h-3 shrink-0" />
                <span>Mượn từ thư viện trường</span>
              </div>
            ) : isExternalWebLinkBook(book) ? (
              <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-[#1E5E3A]/95 text-white text-[10px] font-bold flex items-center gap-1 shadow-xs backdrop-blur-xs">
                <Globe className="w-3 h-3 shrink-0 text-emerald-200" />
                <span>Đọc trực tuyến</span>
              </div>
            ) : null}

            {isAuthorizedAdmin && canUpdateLibraryBook && !isShowcaseOnly && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEditCover(book);
                }}
                className="absolute bottom-2 left-2 px-2 py-1 rounded-lg bg-black/75 hover:bg-black text-white text-[10px] font-bold flex items-center gap-1 backdrop-blur-xs shadow-xs cursor-pointer transition-colors"
                title="Admin: Đổi ảnh bìa sách"
              >
                <ImageIcon className="w-3 h-3 text-emerald-300" />
                <span>Đổi bìa</span>
              </button>
            )}

            {book.progressPercentage > 0 && !book.isLibraryBook && (
              <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/70 backdrop-blur-xs text-[10px] font-bold text-white tabular-nums">
                {book.progressPercentage}%
              </div>
            )}
          </div>

          <div className="space-y-1">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-[#1E5E3A] dark:group-hover:text-emerald-400 line-clamp-1 leading-snug">
              {book.title}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
              {book.author}
            </p>
          </div>

          {book.isLibraryBook && (
            <div
              className={`p-2 rounded-xl border text-[11px] font-semibold leading-snug ${
                isBorrowed
                  ? "bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200"
                  : "bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-[#1E5E3A] dark:text-emerald-300"
              }`}
            >
              {borrowStatusText}
            </div>
          )}
        </div>

        <div className="pt-2.5 mt-2 border-t border-slate-200/60 dark:border-slate-800 flex items-center justify-between gap-1.5">
          <span
            className={`inline-block px-2 py-1 rounded-lg text-[10px] font-bold border truncate ${getCategoryBadgeStyle(
              book.category
            )}`}
          >
            {book.category}
          </span>

          <div className="flex items-center gap-1 shrink-0">
            {isAuthorizedAdmin && canUpdateLibraryBook && book.isLibraryBook && !isShowcaseOnly && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEditBorrow(book);
                }}
                className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                  isBorrowed
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                    : "bg-amber-600 hover:bg-amber-700 text-white"
                }`}
                title={
                  isBorrowed
                    ? "Admin: Xác nhận học sinh đã trả sách"
                    : "Admin: Báo đang mượn (14 ngày)"
                }
              >
                <UserCheck className="w-3 h-3" />
                <span>{isBorrowed ? "Đã trả" : "Báo mượn"}</span>
              </button>
            )}

            {canOpenForum && !isShowcaseOnly && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenForum(book.id);
                }}
                className="p-1.5 rounded-lg hover:bg-emerald-100/60 dark:hover:bg-slate-800 text-slate-500 hover:text-[#1E5E3A] cursor-pointer"
                title="Thảo luận sách"
              >
                <MessageSquare className="w-3.5 h-3.5" />
              </button>
            )}
            {isAuthorizedAdmin && canDeleteBook && !isShowcaseOnly && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRequestDelete(book);
                }}
                className="p-1.5 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/50 text-slate-400 hover:text-rose-600 cursor-pointer"
                title="Xóa sách (Admin)"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
);

SuggestedBookCard.displayName = "SuggestedBookCard";

export const Dashboard: React.FC<DashboardProps> = React.memo(({
  books,
  stats,
  onSelectBook,
  onOpenUpload,
  onOpenQrScanner,
  onOpenBookForum,
  onRecordReadingSession,
  onOpenPublish,
  onOpenJournal,
  onOpenChallenges,
  onOpenCommunity,
  onOpenOnlineLibrary,
  onAddBookToLibrary,
  onDeleteBook,
  onUpdateLibraryBook,
  onOpenFinder,
  readingStreak,
  readingMinutesToday = 0,
  onRestoreSampleBooks,
  onOpenDefaultLibrary,
  onOpenKhktPortal,
  onOpenPaperBookCamera,
  onOpenExternalWebReader,
  myRegistration,
  pendingRegistrationsCount = 0,
}) => {
  const { currentUser, user, isAdmin } = useAuth();
  const isAuthorizedAdmin = Boolean(
    isAdmin ||
      user?.role === "admin" ||
      (user?.email && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) ||
      (currentUser && currentUser.email === ADMIN_EMAIL)
  );

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const booksSectionRef = useRef<HTMLElement | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("Tất cả");
  const [selectedSpecialFilter, setSelectedSpecialFilter] = useState<
    "all" | "unabridged" | "reading" | "published" | "uploaded"
  >("all");
  const [showRestoreToast, setShowRestoreToast] = useState(false);
  const [quizBook, setQuizBook] = useState<Book | null>(null);
  const [bookToDelete, setBookToDelete] = useState<Book | null>(null);
  const [deleteToastMessage, setDeleteToastMessage] = useState<string | null>(null);
  const [showTimerPanel, setShowTimerPanel] = useState<boolean>(true);
  const [adminLibraryModal, setAdminLibraryModal] = useState<{
    book: Book | null;
    mode: "borrow" | "cover";
  }>({ book: null, mode: "borrow" });

  // Desktop feature modals ("Chuyền tay cuốn sách", "Mượn - trả sách", "Khảo sát sở thích")
  const [activeDesktopFeatureModal, setActiveDesktopFeatureModal] = useState<
    null | "handoff" | "borrow" | "survey"
  >(null);
  const [featureSuccessToast, setFeatureSuccessToast] = useState<string | null>(null);

  // Keyboard shortcut Ctrl + K / Cmd + K to focus Search Bar
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleRestore = () => {
    if (onRestoreSampleBooks) {
      onRestoreSampleBooks();
      setShowRestoreToast(true);
      setTimeout(() => setShowRestoreToast(false), 3000);
    }
  };

  // Merge user's catalog books with the 3 showcase classics from image_0.png so "Sách gợi ý cho bạn" is always rich
  const combinedBooks = useMemo(() => {
    const adminOrUploadedBooks = books.filter(
      (b) =>
        Boolean(b?.isExternalLink || b?.isExternalWebBook) ||
        b?.fileType === "pdf" ||
        b?.fileType === "uploaded" ||
        b?.fileType === "published"
    );
    const list: Book[] = [...adminOrUploadedBooks, ...SHOWCASE_SUGGESTED_BOOKS, ...books];
    const seen = new Set<string>();
    return list.filter((b) => {
      if (!b || !b.id) return false;
      const cleanId = String(b.id).trim();
      const key = (b.title || "")
        .toLowerCase()
        .replace(/\s*\(.*?\)/g, "")
        .trim();
      if (!cleanId || seen.has(cleanId) || (key && seen.has(key))) return false;
      seen.add(cleanId);
      if (key) seen.add(key);
      return true;
    });
  }, [books]);

  const bookMatchesCategory = (book: Book, catId: string): boolean => {
    if (catId === "Tất cả") return true;
    const rawCat = (book.category || "").toLowerCase();
    const rawTitle = (book.title || "").toLowerCase();
    const rawDesc = (book.description || "").toLowerCase();
    const rawAuthor = (book.author || "").toLowerCase();

    if (rawCat.includes(catId.toLowerCase())) return true;

    if (catId === "Văn học Việt Nam" || catId === "Văn học Việt") {
      return (
        rawCat.includes("việt") ||
        rawAuthor.includes("vũ trọng phụng") ||
        rawAuthor.includes("ngô tất tố") ||
        rawAuthor.includes("nam cao") ||
        rawAuthor.includes("tô hoài") ||
        rawAuthor.includes("nguyễn du")
      );
    }
    if (catId === "Văn học nước ngoài") {
      return (
        rawCat.includes("nước ngoài") ||
        rawCat.includes("thế giới") ||
        rawTitle.includes("hoàng tử bé") ||
        rawTitle.includes("nhà giả kim") ||
        rawAuthor.includes("antoine") ||
        rawAuthor.includes("paulo")
      );
    }
    if (catId === "Khoa học") {
      return (
        rawCat.includes("khoa học") ||
        rawTitle.includes("vũ trụ") ||
        rawAuthor.includes("carl sagan") ||
        rawDesc.includes("vũ trụ")
      );
    }
    if (catId === "Lịch sử - Văn hóa") {
      return (
        rawCat.includes("lịch sử") ||
        rawCat.includes("văn hóa") ||
        rawTitle.includes("bình ngô") ||
        rawAuthor.includes("nguyễn trãi") ||
        rawDesc.includes("lịch sử")
      );
    }
    if (catId === "Kiến thức học đường") {
      return (
        rawCat.includes("học đường") ||
        rawCat.includes("kinh điển") ||
        Boolean(book.isUnabridged)
      );
    }
    if (catId === "Sách mới/Thử thách") {
      return true;
    }

    const foundCat = EXPLORE_8_CATEGORIES.find((c) => c.id === catId);
    if (foundCat && foundCat.keywords.length > 0) {
      return foundCat.keywords.some(
        (kw) => rawCat.includes(kw) || rawTitle.includes(kw) || rawDesc.includes(kw)
      );
    }
    return false;
  };

  const filteredBooks = useMemo(() => {
    const seenIds = new Set<string>();
    return combinedBooks.filter((book) => {
      if (!book || !book.id || seenIds.has(book.id)) return false;

      const matchesSearch =
        !searchQuery.trim() ||
        book.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        book.author.toLowerCase().includes(searchQuery.toLowerCase()) ||
        book.category.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesCat = bookMatchesCategory(book, selectedCategory);

      let matchesSpecial = true;
      if (selectedSpecialFilter === "unabridged") {
        matchesSpecial = !!book.isUnabridged;
      } else if (selectedSpecialFilter === "reading") {
        matchesSpecial = book.progressPercentage > 0 && book.progressPercentage < 100;
      } else if (selectedSpecialFilter === "published") {
        matchesSpecial = book.isOriginalWork || book.fileType === "published";
      } else if (selectedSpecialFilter === "uploaded") {
        matchesSpecial =
          book.fileType === "pdf" ||
          book.fileType === "txt" ||
          book.fileType === "uploaded" ||
          Boolean(book.isExternalLink || book.isExternalWebBook);
      }

      if (matchesSearch && matchesCat && matchesSpecial) {
        seenIds.add(book.id);
        return true;
      }
      return false;
    });
  }, [combinedBooks, searchQuery, selectedCategory, selectedSpecialFilter]);

  const weeklyChartData = useMemo(() => {
    const todayMins = Math.max(0, stats?.totalMinutesToday ?? readingMinutesToday ?? 0);
    return getVietnamWeekDays().map(({ day, dateStr, isToday }) => {
      const historyMins = Math.max(
        0,
        Number(stats?.readingHistoryByDate?.[dateStr]?.minutes) || 0,
        Number(stats?.dailyHistory?.[dateStr]) || 0
      );
      const minutes = isToday ? Math.max(historyMins, todayMins) : historyMins;
      return {
        day,
        minutes,
      };
    });
  }, [stats?.totalMinutesToday, stats?.readingHistoryByDate, stats?.dailyHistory, readingMinutesToday]);

  // Stats display values: Hiển thị số liệu thực tế của từng tài khoản (mặc định là 0 cho tài khoản mới / tài khoản khách)
  const weeklyChartSum = weeklyChartData.reduce((sum, item) => sum + item.minutes, 0);
  const hasAnyDailyMap =
    Object.keys(stats?.dailyHistory || {}).length > 0 ||
    Object.keys(stats?.readingHistoryByDate || {}).length > 0;
  const displayMinutesWeek = hasAnyDailyMap
    ? weeklyChartSum
    : Math.max(0, stats?.totalMinutesWeek ?? readingMinutesToday ?? weeklyChartSum);

  const rawCompletedBooks =
    stats?.totalBooksFinished ?? books.filter((b) => b.progressPercentage >= 100).length;
  const displayCompletedBooks = Math.max(0, rawCompletedBooks);

  const rawDaysRead = stats?.currentStreak ?? readingStreak ?? 0;
  const displayDaysRead = Math.max(0, rawDaysRead);

  const handleOpenSuggestedBook = useCallback(
    (book: Book) => {
      const existingInCatalog = books.find((b) => b.id === book.id || b.title === book.title);
      if (existingInCatalog) {
        onSelectBook(existingInCatalog);
      } else if (onAddBookToLibrary) {
        onAddBookToLibrary(book);
      } else {
        onSelectBook(book);
      }
    },
    [books, onSelectBook, onAddBookToLibrary]
  );

  const handleEditCover = useCallback((book: Book) => {
    setAdminLibraryModal({ book, mode: "cover" });
  }, []);

  const handleEditBorrow = useCallback((book: Book) => {
    setAdminLibraryModal({ book, mode: "borrow" });
  }, []);

  const handleOpenForumById = useCallback(
    (bookId: string) => {
      onOpenBookForum?.(bookId);
    },
    [onOpenBookForum]
  );

  const handleRequestDeleteBook = useCallback((book: Book) => {
    setBookToDelete(book);
  }, []);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-28 md:pb-12">
      {/* =====================================================================
          A. THANH TÌM KIẾM (SEARCH BAR) NGAY DƯỚI HEADER
             Khung trắng, bo tròn cực đại (rounded-full), icon kính lúp bên trái,
             placeholder "Tìm sách, tác giả, thể loại..." & phím tắt Ctrl + K
         ===================================================================== */}
      <div className="mb-5 sm:mb-7 -mt-6 sm:mt-0 relative z-20">
        <div className="max-w-3xl mx-auto">
          <div className="flex items-center gap-3 bg-white dark:bg-slate-800/95 rounded-full px-4 sm:px-5 py-2.5 sm:py-3 shadow-md border border-slate-200/80 dark:border-slate-700/80 focus-within:ring-2 focus-within:ring-[#1E5E3A] dark:focus-within:ring-emerald-500 transition-all min-h-[48px]">
            <Search className="w-5 h-5 text-[#1E5E3A] dark:text-emerald-400 shrink-0" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm sách, tác giả, thể loại..."
              className="w-full bg-transparent text-sm sm:text-base text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-400 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 cursor-pointer"
                title="Xóa tìm kiếm"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <kbd className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-700 text-[11px] font-semibold text-slate-500 dark:text-slate-300 border border-slate-200 dark:border-slate-600 shrink-0">
              Ctrl + K
            </kbd>
            <button
              type="button"
              onClick={onOpenFinder}
              className="min-h-[38px] px-3.5 sm:px-4 py-1.5 rounded-full bg-[#1E5E3A] hover:bg-[#164E2F] text-white text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shrink-0 shadow-xs"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Gợi ý AI</span>
            </button>
          </div>
        </div>
      </div>

      {featureSuccessToast && (
        <div className="mb-5 p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs sm:text-sm font-semibold text-[#1E5E3A] dark:text-emerald-300 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{featureSuccessToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeatureSuccessToast(null)}
            className="text-xs underline ml-3 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* =====================================================================
          RESPONSIVE GRID:
          - Trên Di động: 1 cột dọc liền mạch như Native App
          - Trên Máy tính: Đa cột (Sidebar bên trái + Khu vực Khám phá ở giữa + Góc đọc/Thống kê bên phải)
         ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* =================================================================
            CỘT TRÁI (DESKTOP SIDEBAR - 2 CỘT): CÁC TÍNH NĂNG MỞ RỘNG TRÊN PC
           ================================================================= */}
        <aside className="hidden lg:flex lg:col-span-3 xl:col-span-2 flex-col gap-4 sticky top-20">
          <div className="bg-white dark:bg-[#0F172A] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-4 shadow-sm space-y-2">
            <div className="px-2 pb-1.5 border-b border-slate-100 dark:border-slate-800">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#1E5E3A] dark:text-emerald-400">
                Không gian đọc
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedCategory("Tất cả");
                setSelectedSpecialFilter("all");
              }}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-[#1E5E3A] text-white text-xs font-bold flex items-center gap-2.5 transition-all cursor-pointer shadow-xs"
            >
              <Compass className="w-4 h-4 shrink-0" />
              <span>Khám phá Trang chủ</span>
            </button>

            {onOpenDefaultLibrary && (
              <button
                type="button"
                onClick={onOpenDefaultLibrary}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl hover:bg-emerald-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-2.5 transition-all cursor-pointer"
              >
                <BookOpen className="w-4 h-4 text-[#1E5E3A] dark:text-emerald-400 shrink-0" />
                <span>Tủ sách số</span>
              </button>
            )}

            {onOpenJournal && (
              <button
                type="button"
                onClick={onOpenJournal}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl hover:bg-emerald-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-2.5 transition-all cursor-pointer"
              >
                <Bookmark className="w-4 h-4 text-[#2E7D4E] dark:text-emerald-400 shrink-0" />
                <span>Nhật ký đọc sách</span>
              </button>
            )}

            {onOpenPaperBookCamera && (
              <button
                type="button"
                onClick={onOpenPaperBookCamera}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/50 text-[#1E5E3A] dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 text-xs font-bold flex items-center gap-2 transition-all cursor-pointer"
              >
                <span>📷 Bật Camera Đọc Sách Giấy</span>
              </button>
            )}

            {onOpenChallenges && (
              <button
                type="button"
                onClick={onOpenChallenges}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl hover:bg-emerald-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-2.5 transition-all cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Thử thách đọc sách</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveDesktopFeatureModal("handoff")}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl hover:bg-emerald-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-2.5 transition-all cursor-pointer"
            >
              <Repeat className="w-4 h-4 text-teal-600 shrink-0" />
              <span>Chuyền tay cuốn sách</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveDesktopFeatureModal("borrow")}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl hover:bg-emerald-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-2.5 transition-all cursor-pointer"
            >
              <ArrowLeftRight className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Mượn - trả sách</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveDesktopFeatureModal("survey")}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl hover:bg-emerald-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-2.5 transition-all cursor-pointer"
            >
              <ClipboardList className="w-4 h-4 text-purple-600 shrink-0" />
              <span>Khảo sát sở thích</span>
            </button>
          </div>

          {/* Thẻ Thực nghiệm KHKT & Tải sách trên Sidebar */}
          <div className="bg-emerald-50/80 dark:bg-emerald-950/20 rounded-3xl border border-emerald-200/70 dark:border-emerald-800/50 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#1E5E3A] dark:text-emerald-300">
              <GraduationCap className="w-4 h-4 shrink-0" />
              <span>Văn hóa đọc học đường</span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              Số hóa tài liệu học tập hoặc đăng ký tham gia nhóm học sinh thực nghiệm KHKT.
            </p>
            <div className="space-y-2">
              {isAuthorizedAdmin && (
                <button
                  type="button"
                  onClick={onOpenUpload}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-emerald-100/60 text-[#1E5E3A] dark:text-emerald-300 border border-emerald-200 dark:border-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Thêm sách PDF / Link Web</span>
                </button>
              )}
              {onOpenKhktPortal && (
                <button
                  type="button"
                  onClick={() => onOpenKhktPortal("student")}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#1E5E3A] hover:bg-[#164E2F] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                >
                  <GraduationCap className="w-3.5 h-3.5" />
                  <span>
                    {myRegistration
                      ? `Hồ sơ Lớp ${myRegistration.className}`
                      : "Thực nghiệm KHKT"}
                  </span>
                </button>
              )}
            </div>
          </div>
        </aside>

        {/* =================================================================
            KHU VỰC TRUNG TÂM: NỘI DUNG / KHÁM PHÁ (6 CỘT TRÊN XL, 5 CỘT TRÊN LG)
           ================================================================= */}
        <div className="lg:col-span-5 xl:col-span-6 space-y-6">
          {/* ===============================================================
              B. KHỐI "HÔM NAY ĐỌC GÌ?" (HERO SECTION - DỰA TRÊN IMAGE_0.PNG)
                 Thẻ banner lớn màu xanh nhạt (bg-emerald-50 / dark:bg-emerald-950/20),
                 tranh minh họa học sinh đang say sưa đọc sách,
                 tiêu đề "HÔM NAY ĐỌC GÌ?", nút "Khám phá ngay →"
             =============================================================== */}
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="rounded-3xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/50 p-5 sm:p-7 shadow-sm relative overflow-hidden"
          >
            <div className="flex flex-row items-center justify-between gap-4 sm:gap-6 relative z-10">
              <div className="space-y-2.5 sm:space-y-3.5 flex-1">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1E5E3A]/10 dark:bg-emerald-500/20 text-[#1E5E3A] dark:text-emerald-300 text-[11px] font-bold">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Góc khám phá mỗi ngày</span>
                </span>

                <h2 className="font-extrabold text-xl sm:text-2xl lg:text-3xl tracking-tight text-[#1E5E3A] dark:text-emerald-300 uppercase">
                  HÔM NAY ĐỌC GÌ?
                </h2>

                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-md">
                  Để READ+ gợi ý cho bạn những cuốn sách thú vị!
                </p>

                <div className="pt-1 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (booksSectionRef.current) {
                        booksSectionRef.current.scrollIntoView({ behavior: "smooth" });
                      } else {
                        onOpenFinder();
                      }
                    }}
                    className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#1E5E3A] hover:bg-[#164E2F] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-sm hover:scale-105 active:scale-95 transition-all cursor-pointer"
                  >
                    <span>Khám phá ngay</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={onOpenFinder}
                    className="min-h-[44px] px-4 py-2.5 rounded-full bg-white/90 dark:bg-slate-800 hover:bg-white text-[#1E5E3A] dark:text-emerald-300 border border-emerald-200 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Trợ lý chọn sách</span>
                  </button>

                  {onOpenPaperBookCamera && (
                    <button
                      type="button"
                      onClick={onOpenPaperBookCamera}
                      className="min-h-[44px] px-4 py-2.5 rounded-full bg-[#1B4332] hover:bg-[#143325] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-all active:scale-95 cursor-pointer"
                    >
                      <span>📷 Bật Camera Đọc Sách Giấy</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Tranh minh họa Vector một bạn học sinh đang say sưa đọc sách */}
              <div className="w-28 h-28 sm:w-36 sm:h-36 shrink-0 flex items-center justify-center relative">
                <svg
                  viewBox="0 0 200 200"
                  className="w-full h-full drop-shadow-sm"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  aria-label="Minh họa học sinh say sưa đọc sách"
                >
                  {/* Vòng tròn nền xanh dịu */}
                  <circle cx="105" cy="105" r="78" fill="#D1FAE5" />
                  <circle cx="105" cy="105" r="62" fill="#A7F3D0" fillOpacity="0.6" />
                  {/* Những ngôi sao & lá cây trang trí */}
                  <path
                    d="M42 58C42 58 48 52 54 58C48 64 42 58 42 58Z"
                    fill="#2E7D4E"
                  />
                  <circle cx="162" cy="52" r="5" fill="#F59E0B" />
                  <circle cx="48" cy="135" r="4" fill="#10B981" />
                  {/* Thân áo học sinh */}
                  <path
                    d="M62 156C62 128 80 114 105 114C130 114 148 128 148 156V172H62V156Z"
                    fill="#2E7D4E"
                  />
                  {/* Cổ áo trắng học sinh */}
                  <path d="M90 114L105 132L120 114H90Z" fill="#FFFFFF" />
                  {/* Khăn quàng đỏ / Điểm nhấn */}
                  <path d="M96 122L105 140L114 122L105 126L96 122Z" fill="#EF4444" />
                  {/* Khuôn mặt & Tóc bạn học sinh */}
                  <circle cx="105" cy="82" r="25" fill="#FDE68A" />
                  <path
                    d="M80 78C80 61 91 52 106 52C121 52 132 61 130 78C124 70 114 67 104 68C92 69 84 73 80 78Z"
                    fill="#1E293B"
                  />
                  {/* Đôi mắt chăm chú đọc sách & Nụ cười */}
                  <path
                    d="M93 83C95 85 98 85 100 83"
                    stroke="#1E293B"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <path
                    d="M110 83C112 85 115 85 117 83"
                    stroke="#1E293B"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <path
                    d="M100 94C103 97 107 97 110 94"
                    stroke="#1E293B"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  {/* Cuốn sách mở rộng trên tay */}
                  <path
                    d="M58 134L105 144L152 134V170L105 180L58 170V134Z"
                    fill="#FFFFFF"
                    stroke="#1E5E3A"
                    strokeWidth="3"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M58 138L105 148L152 138V172L105 182L58 172V138Z"
                    fill="#F59E0B"
                  />
                  <path
                    d="M62 132L105 142L148 132V165L105 175L62 165V132Z"
                    fill="#FFFFFF"
                    stroke="#1E5E3A"
                    strokeWidth="2.5"
                  />
                  <line
                    x1="105"
                    y1="142"
                    x2="105"
                    y2="175"
                    stroke="#1E5E3A"
                    strokeWidth="2.5"
                  />
                  {/* Đôi bàn tay cầm sách */}
                  <circle cx="64" cy="152" r="7" fill="#FDE68A" stroke="#1E5E3A" strokeWidth="2" />
                  <circle cx="146" cy="152" r="7" fill="#FDE68A" stroke="#1E5E3A" strokeWidth="2" />
                </svg>
              </div>
            </div>
          </motion.section>

          {/* ===============================================================
              C (DI ĐỘNG & TABLET): KHỐI "GÓC ĐỌC CỦA TÔI"
                 Hiển thị ngay dưới Hero trên thiết bị di động đúng theo image_0.png
                 (Trên Desktop lg+, khối này nằm ở Cột Phải kèm biểu đồ Recharts)
             =============================================================== */}
          <section className="lg:hidden bg-white dark:bg-[#0F172A] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#1E5E3A]/10 dark:bg-emerald-500/20 text-[#1E5E3A] dark:text-emerald-400 flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </div>
                <h2 className="font-bold text-base sm:text-lg text-slate-900 dark:text-white">
                  Góc đọc của tôi
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowTimerPanel((prev) => !prev)}
                className="min-h-[36px] px-2.5 py-1 text-xs font-bold text-[#1E5E3A] dark:text-emerald-400 flex items-center gap-0.5 hover:underline cursor-pointer"
              >
                <span>Xem chi tiết</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* 3 Thẻ nhỏ nằm ngang (grid-cols-3) chuẩn image_0.png */}
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              {/* Thẻ 1: 120 phút - Thời lượng đọc tuần này (Nền xanh dương nhạt) */}
              <div className="p-3 sm:p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800/50 flex flex-col justify-between space-y-1.5">
                <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-300 flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {displayMinutesWeek} phút
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-tight font-medium">
                    Thời lượng đọc tuần này
                  </div>
                </div>
              </div>

              {/* Thẻ 2: 3 cuốn - Sách hoàn thành (Nền cam nhạt) */}
              <div className="p-3 sm:p-3.5 rounded-2xl bg-orange-50 dark:bg-orange-950/30 border border-orange-200/70 dark:border-orange-800/50 flex flex-col justify-between space-y-1.5">
                <div className="w-8 h-8 rounded-xl bg-orange-500/15 text-orange-600 dark:text-orange-300 flex items-center justify-center">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {displayCompletedBooks} cuốn
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-tight font-medium">
                    Sách hoàn thành
                  </div>
                </div>
              </div>

              {/* Thẻ 3: 5 ngày - Ngày đã đọc (Nền tím nhạt) */}
              <div className="p-3 sm:p-3.5 rounded-2xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200/70 dark:border-purple-800/50 flex flex-col justify-between space-y-1.5">
                <div className="w-8 h-8 rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-300 flex items-center justify-center">
                  <Calendar className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {displayDaysRead} ngày
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-tight font-medium">
                    Ngày đã đọc
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Bộ đếm phiên đọc thời gian thực & Khung đọc sách tích hợp */}
          {showTimerPanel && stats && onRecordReadingSession && (
            <MyReadingCornerStats
              stats={stats}
              books={books}
              onRecordReadingSession={onRecordReadingSession}
              onSelectBook={handleOpenSuggestedBook}
              title="Đồng hồ bấm giờ đọc sách — Đồng bộ vào Góc đọc của tôi"
            />
          )}

          {/* ===============================================================
              D. KHỐI "KHÁM PHÁ TỦ SÁCH" (8 DANH MỤC MÀU SẮC CHUẨN IMAGE_0.PNG)
                 Tiêu đề "Khám phá tủ sách" + nút "Xem tất cả >"
                 Grid 4 cột x 2 hàng (8 danh mục)
             =============================================================== */}
          <section className="bg-white dark:bg-[#0F172A] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookMarked className="w-5 h-5 text-[#1E5E3A] dark:text-emerald-400" />
                <h2 className="font-bold text-base sm:text-lg text-slate-900 dark:text-white">
                  Khám phá tủ sách
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory("Tất cả");
                  if (onOpenDefaultLibrary) onOpenDefaultLibrary();
                }}
                className="min-h-[36px] px-2.5 py-1 text-xs font-bold text-[#1E5E3A] dark:text-emerald-400 flex items-center gap-0.5 hover:underline cursor-pointer"
              >
                <span>Xem tất cả</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2.5 sm:gap-3.5">
              {EXPLORE_8_CATEGORIES.map((cat) => {
                const IconComp = cat.icon;
                const isSelected = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() =>
                      setSelectedCategory((prev) => (prev === cat.id ? "Tất cả" : cat.id))
                    }
                    className={`min-h-[88px] sm:min-h-[96px] p-2.5 sm:p-3.5 rounded-2xl border flex flex-col items-center justify-center text-center gap-2 transition-all active:scale-95 hover:shadow-sm cursor-pointer ${
                      isSelected
                        ? "bg-[#1E5E3A] text-white border-[#1E5E3A] shadow-md ring-2 ring-[#1E5E3A]/30"
                        : `${cat.tileBg} hover:border-[#2E7D4E]`
                    }`}
                  >
                    <div
                      className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center transition-transform ${
                        isSelected ? "bg-white/20 text-white" : `${cat.iconBg} ${cat.iconColor}`
                      }`}
                    >
                      <IconComp className="w-5 h-5 sm:w-5.5 sm:h-5.5" />
                    </div>
                    <span
                      className={`text-[11px] sm:text-xs font-bold leading-tight line-clamp-2 ${
                        isSelected ? "text-white" : "text-slate-800 dark:text-slate-100"
                      }`}
                    >
                      {cat.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* ===============================================================
              E. KHỐI "SÁCH GỢI Ý CHO BẠN" (RECOMMENDED BOOKS - VERTICAL CARDS)
                 Carousel vuốt ngang trên di động, Grid đa cột trên máy tính.
                 Hiển thị "Dế Mèn phiêu lưu ký", "Hoàng tử bé", "Vũ trụ", "Số Đỏ", "Tắt Đèn"...
             =============================================================== */}
          <section
            ref={booksSectionRef}
            className="bg-white dark:bg-[#0F172A] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-500" />
                <div>
                  <h2 className="font-bold text-base sm:text-lg text-slate-900 dark:text-white">
                    {selectedCategory === "Tất cả"
                      ? "Sách gợi ý cho bạn"
                      : `Sách: ${selectedCategory}`}
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {selectedCategory !== "Tất cả" && (
                  <button
                    type="button"
                    onClick={() => setSelectedCategory("Tất cả")}
                    className="px-3 py-1 rounded-full bg-emerald-50 dark:bg-slate-800 text-[#1E5E3A] dark:text-emerald-400 text-xs font-bold cursor-pointer"
                  >
                    Bỏ lọc
                  </button>
                )}
                {isAuthorizedAdmin && onRestoreSampleBooks && (
                  <button
                    type="button"
                    onClick={handleRestore}
                    className="px-3 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#1E5E3A] flex items-center gap-1 cursor-pointer"
                    title="Khôi phục danh mục sách gốc"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Khôi phục</span>
                  </button>
                )}
              </div>
            </div>

            {showRestoreToast && (
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-[#1E5E3A]">
                Đã khôi phục đầy đủ danh mục sách mặc định!
              </div>
            )}

            {deleteToastMessage && (
              <div className="p-3 rounded-2xl bg-slate-900 text-white text-xs font-medium">
                {deleteToastMessage}
              </div>
            )}

            {filteredBooks.length === 0 ? (
              <div className="p-8 text-center space-y-3 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/60 dark:border-slate-800">
                <BookMarked className="w-8 h-8 text-[#1E5E3A] mx-auto" />
                <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  Chưa tìm thấy cuốn sách phù hợp với "{searchQuery || selectedCategory}"
                </p>
                <div className="flex items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory("Tất cả");
                      setSelectedSpecialFilter("all");
                      setSearchQuery("");
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-full bg-[#1E5E3A] text-white text-xs font-bold cursor-pointer"
                  >
                    Xem tất cả sách
                  </button>
                  {isAuthorizedAdmin && (
                    <button
                      type="button"
                      onClick={onOpenUpload}
                      className="min-h-[44px] px-4 py-2 rounded-full border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Tải sách PDF lên
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* Carousel ngang trên Mobile (flex overflow-x-auto snap-x), Grid 3 cột trên Desktop */
              <div className="flex sm:grid sm:grid-cols-3 gap-4 overflow-x-auto sm:overflow-visible snap-x snap-mandatory pb-2 -mx-1 px-1">
                {filteredBooks.map((book, idx) => (
                  <SuggestedBookCard
                    key={`${book.id}-${idx}`}
                    book={book}
                    isAuthorizedAdmin={isAuthorizedAdmin}
                    canUpdateLibraryBook={Boolean(onUpdateLibraryBook)}
                    canDeleteBook={Boolean(onDeleteBook)}
                    canOpenForum={Boolean(onOpenBookForum)}
                    onSelect={handleOpenSuggestedBook}
                    onEditCover={handleEditCover}
                    onEditBorrow={handleEditBorrow}
                    onOpenForum={handleOpenForumById}
                    onRequestDelete={handleRequestDeleteBook}
                  />
                ))}
              </div>
            )}
          </section>

          {/* ===============================================================
              F. KHỐI "KẾT NỐI SÁCH GIẤY VÀ SÁCH SỐ" (FEATURE HIGHLIGHT)
                 2 nút bấm lớn dạng thẻ bo tròn:
                 - "Đọc sách số": Khám phá nguồn sách trực tuyến hợp pháp (Icon điện thoại)
                 - "Quét QR thư viện": Tìm sách thật, xem vị trí, đọc cảm nhận (Icon mã QR)
             =============================================================== */}
          <section className="bg-white dark:bg-[#0F172A] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <QrCode className="w-5 h-5 text-[#1E5E3A] dark:text-emerald-400" />
              <h2 className="font-bold text-base sm:text-lg text-slate-900 dark:text-white">
                Kết nối sách giấy và sách số
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Nút 1: Đọc sách số */}
              <button
                type="button"
                onClick={() => {
                  if (onOpenOnlineLibrary) {
                    onOpenOnlineLibrary("");
                  } else if (onOpenDefaultLibrary) {
                    onOpenDefaultLibrary();
                  }
                }}
                className="min-h-[84px] p-4 rounded-2xl bg-emerald-50/90 hover:bg-emerald-100/80 dark:bg-emerald-950/30 dark:hover:bg-emerald-900/40 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center gap-4 text-left transition-all active:scale-98 shadow-2xs cursor-pointer group"
              >
                <div className="w-12 h-12 rounded-2xl bg-[#1E5E3A] text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
                  <Smartphone className="w-6 h-6" />
                </div>
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="font-bold text-sm sm:text-base text-[#1E5E3A] dark:text-emerald-300 flex items-center justify-between">
                    <span>Đọc sách số</span>
                    <ChevronRight className="w-4 h-4 opacity-70 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                    Khám phá nguồn sách trực tuyến hợp pháp
                  </p>
                </div>
              </button>

              {/* Nút 2: Quét QR thư viện */}
              <button
                type="button"
                onClick={() => {
                  if (onOpenQrScanner) onOpenQrScanner();
                }}
                className="min-h-[84px] p-4 rounded-2xl bg-teal-50/90 hover:bg-teal-100/80 dark:bg-teal-950/30 dark:hover:bg-teal-900/40 border border-teal-200/80 dark:border-teal-800/60 flex items-center gap-4 text-left transition-all active:scale-98 shadow-2xs cursor-pointer group"
              >
                <div className="w-12 h-12 rounded-2xl bg-[#2E7D4E] text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
                  <QrCode className="w-6 h-6" />
                </div>
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="font-bold text-sm sm:text-base text-[#1E5E3A] dark:text-teal-300 flex items-center justify-between">
                    <span>Quét QR thư viện</span>
                    <ChevronRight className="w-4 h-4 opacity-70 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                    Tìm sách thật, xem vị trí, đọc cảm nhận
                  </p>
                </div>
              </button>
            </div>
          </section>
        </div>

        {/* =================================================================
            CỘT PHẢI (TRÊN DESKTOP LG+ - 4 CỘT):
            KHỐI "GÓC ĐỌC CỦA TÔI" + BIỂU ĐỒ TIẾN ĐỘ ĐỌC RECHARTS
           ================================================================= */}
        <aside className="hidden lg:flex lg:col-span-4 flex-col gap-6 sticky top-20">
          <div className="bg-white dark:bg-[#0F172A] rounded-3xl border border-slate-200/80 dark:border-slate-800 p-6 shadow-sm space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#1E5E3A]/10 dark:bg-emerald-500/20 text-[#1E5E3A] dark:text-emerald-400 flex items-center justify-center">
                  <Clock className="w-4.5 h-4.5" />
                </div>
                <h2 className="font-bold text-lg text-slate-900 dark:text-white">
                  Góc đọc của tôi
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowTimerPanel((prev) => !prev)}
                className="text-xs font-bold text-[#1E5E3A] dark:text-emerald-400 hover:underline flex items-center gap-0.5 cursor-pointer"
              >
                <span>Xem chi tiết</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* 3 Thẻ nhỏ nằm ngang chuẩn thiết kế image_0.png */}
            <div className="grid grid-cols-3 gap-3">
              {/* Thẻ 1: 120 phút - Thời lượng đọc tuần này */}
              <div className="p-3.5 rounded-2xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800/50 space-y-2">
                <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-300 flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {displayMinutesWeek} phút
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-tight font-medium">
                    Thời lượng đọc tuần này
                  </div>
                </div>
              </div>

              {/* Thẻ 2: 3 cuốn - Sách hoàn thành */}
              <div className="p-3.5 rounded-2xl bg-orange-50 dark:bg-orange-950/30 border border-orange-200/70 dark:border-orange-800/50 space-y-2">
                <div className="w-8 h-8 rounded-xl bg-orange-500/15 text-orange-600 dark:text-orange-300 flex items-center justify-center">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {displayCompletedBooks} cuốn
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-tight font-medium">
                    Sách hoàn thành
                  </div>
                </div>
              </div>

              {/* Thẻ 3: 5 ngày - Ngày đã đọc */}
              <div className="p-3.5 rounded-2xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200/70 dark:border-purple-800/50 space-y-2">
                <div className="w-8 h-8 rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-300 flex items-center justify-center">
                  <Calendar className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {displayDaysRead} ngày
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-tight font-medium">
                    Ngày đã đọc
                  </div>
                </div>
              </div>
            </div>

            {/* Biểu đồ tiến độ đọc sách theo tuần bằng Recharts (Dành cho Máy tính) */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  Biểu đồ thời lượng đọc trong tuần (phút)
                </span>
                <span className="text-[11px] font-semibold text-[#1E5E3A] dark:text-emerald-400">
                  Mục tiêu: 20p/ngày
                </span>
              </div>

              <WeeklyReadingChart data={weeklyChartData} />
            </div>

            {/* Nút hành động nhanh tới Nhật ký & Cộng đồng */}
            <div className="pt-1 flex items-center gap-2.5">
              {onOpenJournal && (
                <button
                  type="button"
                  onClick={onOpenJournal}
                  className="flex-1 min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-[#1E5E3A] hover:bg-[#164E2F] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-xs"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>Ghi nhật ký đọc</span>
                </button>
              )}
              {onOpenCommunity && (
                <button
                  type="button"
                  onClick={onOpenCommunity}
                  className="min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-emerald-50 dark:bg-slate-800 hover:bg-emerald-100 text-[#1E5E3A] dark:text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Cộng đồng</span>
                </button>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* =====================================================================
          MODAL TRẮC NGHIỆM SÁCH & XÁC NHẬN XÓA SÁCH (ADMIN)
         ===================================================================== */}
      {quizBook && (
        <BookQuizModal
          book={quizBook}
          isOpen={!!quizBook}
          onClose={() => setQuizBook(null)}
        />
      )}

      {isAuthorizedAdmin && bookToDelete && onDeleteBook && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => setBookToDelete(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-[#0F172A] rounded-3xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-800 shadow-xl space-y-4"
          >
            <h3 className="font-bold text-lg text-slate-900 dark:text-white">
              Xóa "{bookToDelete.title}"?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Cuốn sách sẽ được gỡ bỏ khỏi danh mục hiện tại. Bạn có chắc chắn muốn xóa?
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setBookToDelete(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  const deletedTitle = bookToDelete.title;
                  onDeleteBook(bookToDelete.id);
                  setBookToDelete(null);
                  setDeleteToastMessage(`Đã xóa sách "${deletedTitle}" khỏi tủ sách.`);
                  setTimeout(() => setDeleteToastMessage(null), 4000);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Xác nhận xóa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL TÍNH NĂNG MỞ RỘNG TRÊN DESKTOP SIDEBAR:
          "Chuyền tay cuốn sách", "Mượn - trả sách", "Khảo sát sở thích"
         ===================================================================== */}
      <AnimatePresence>
        {activeDesktopFeatureModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
            onClick={() => setActiveDesktopFeatureModal(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-[#0F172A] rounded-3xl max-w-lg w-full p-6 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-[#1E5E3A] dark:text-emerald-400 flex items-center justify-center">
                    {activeDesktopFeatureModal === "handoff" && <Repeat className="w-5 h-5" />}
                    {activeDesktopFeatureModal === "borrow" && (
                      <ArrowLeftRight className="w-5 h-5" />
                    )}
                    {activeDesktopFeatureModal === "survey" && (
                      <ClipboardList className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <h3 className="font-bold text-base sm:text-lg text-slate-900 dark:text-white">
                      {activeDesktopFeatureModal === "handoff" &&
                        "Chuyền tay cuốn sách yêu thích"}
                      {activeDesktopFeatureModal === "borrow" &&
                        "Mượn - Trả sách Thư viện Học đường"}
                      {activeDesktopFeatureModal === "survey" &&
                        "Khảo sát Sở thích Đọc sách Học sinh"}
                    </h3>
                    <p className="text-xs text-slate-500">
                      READ+ Không Gian Đọc · Kết nối sách giấy & sách số
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveDesktopFeatureModal(null)}
                  className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {activeDesktopFeatureModal === "handoff" && (
                <div className="space-y-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  <p>
                    Gửi tặng hoặc chuyền tay cuốn sách giấy bạn vừa đọc xong cho một người bạn cùng lớp kèm lời nhắn khích lệ:
                  </p>
                  <input
                    type="text"
                    placeholder="Tên cuốn sách muốn chuyền tay (VD: Dế Mèn phiêu lưu ký)..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs sm:text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Họ tên & Lớp người nhận (VD: Nguyễn Minh Anh - 9A5)..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs sm:text-sm"
                  />
                  <textarea
                    rows={3}
                    placeholder="Lời nhắn gửi bạn đọc tiếp theo..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs sm:text-sm"
                  />
                </div>
              )}

              {activeDesktopFeatureModal === "borrow" && (
                <div className="space-y-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 flex items-center gap-3">
                    <MapPin className="w-5 h-5 text-[#1E5E3A] shrink-0" />
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        Kệ sách Thư viện & Góc đọc Lớp học
                      </div>
                      <div className="text-xs text-slate-500">
                        Đăng ký mượn sách giấy hoặc quét mã QR trực tiếp trên bìa sách.
                      </div>
                    </div>
                  </div>
                  <select className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs sm:text-sm">
                    <option>Đăng ký mượn: Dế Mèn phiêu lưu ký (Kệ A1 - Văn học Việt Nam)</option>
                    <option>Đăng ký mượn: Hoàng tử bé (Kệ B2 - Văn học nước ngoài)</option>
                    <option>Đăng ký mượn: Vũ trụ - Carl Sagan (Kệ C1 - Khoa học)</option>
                    <option>Đăng ký mượn: Số Đỏ - Vũ Trọng Phụng (Kệ A2 - Kinh điển)</option>
                    <option>Đăng ký mượn: Tắt Đèn - Ngô Tất Tố (Kệ A2 - Kinh điển)</option>
                  </select>
                  <input
                    type="date"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs sm:text-sm"
                  />
                </div>
              )}

              {activeDesktopFeatureModal === "survey" && (
                <div className="space-y-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  <p>
                    Chọn các thể loại và thời điểm đọc sách yêu thích để READ+ cá nhân hóa gợi ý cho bạn:
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {EXPLORE_8_CATEGORIES.slice(0, 6).map((c) => (
                      <label
                        key={c.id}
                        className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-emerald-50/50"
                      >
                        <input type="checkbox" defaultChecked className="accent-[#1E5E3A]" />
                        <span className="text-xs font-semibold">{c.shortLabel}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveDesktopFeatureModal(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const label =
                      activeDesktopFeatureModal === "handoff"
                        ? "Đã ghi nhận phiếu Chuyền tay cuốn sách thành công!"
                        : activeDesktopFeatureModal === "borrow"
                        ? "Đã đăng ký Mượn - Trả sách thư viện thành công!"
                        : "Đã lưu Khảo sát sở thích đọc sách để cá nhân hóa gợi ý!";
                    setActiveDesktopFeatureModal(null);
                    setFeatureSuccessToast(label);
                    setTimeout(() => setFeatureSuccessToast(null), 4000);
                  }}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1E5E3A] hover:bg-[#164E2F] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Hoàn tất</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal Admin chỉnh sửa Ảnh bìa & Quản lý Mượn - Trả (14 ngày) */}
      {isAuthorizedAdmin && onUpdateLibraryBook && adminLibraryModal.book && (
        <LibraryBookAdminModal
          book={adminLibraryModal.book}
          isOpen={Boolean(adminLibraryModal.book)}
          initialMode={adminLibraryModal.mode}
          onClose={() => setAdminLibraryModal({ book: null, mode: "borrow" })}
          onSaveBookUpdates={onUpdateLibraryBook}
        />
      )}
    </div>
  );
});

Dashboard.displayName = "Dashboard";

export default Dashboard;

