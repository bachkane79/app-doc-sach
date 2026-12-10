import {
  AfkPauseReason,
  READING_IDLE_TIMEOUT_MS,
  activeSegmentMs,
  classifyAfkPauseReason,
  getAfkWarningRemainingSeconds,
} from "../utils/activeReadingTime";
import {
  getAfkAlertCopy,
  notifyBrowserAfk,
  playGentleAfkChime,
} from "../utils/afkNotifier";
import { AfkReadingAlert, useAfkDocumentTitle } from "./AfkReadingAlert";
import { useGlobalAfkSettings } from "../utils/afkSettings";
import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  Book,
  ReaderTheme,
  ReaderFont,
  ReadingMode,
  AIMessage,
  BookHighlight,
} from "../types";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Sun,
  Moon,
  Clock as Coffee,
  Sparkles,
  Settings as Type,
  BookOpen,
  Send,
  Loader2,
  MessageSquare as HelpCircle,
  FileText,
  Bookmark,
  Check,
  Copy,
  ChevronRight as Minimize2,
  Settings as ListFilter,
  RefreshCw as RotateCcw,
  ShieldCheck as GraduationCap,
  ShieldCheck as ShieldAlert,
  Eye,
  CheckCircle2,
  Download as ExternalLink,
  BookOpen as BookA,
  Settings as Sliders,
  FileText as AlignJustify,
  FileText as AlignLeft,
  Sparkles as Wand2,
  BookOpen as Layers,
  Settings as Palette,
  X,
  BookOpen as Library,
  Camera as ImageIcon,
  User as UserCheck,
  Clock,
  Trash2,
  Download,
  Clock as History,
  Plus,
  ChevronLeft as Maximize2,
  Play,
  Pause,
  Square,
  Camera,
  Link2,
} from "lucide-react";
import {
  buildBookShareUrl,
  copyTextWithFallback,
  replaceBookDeepLinkPage,
} from "../utils/bookDeepLink";
import Markdown from "react-markdown";
import { AppearanceSettings } from "./AppearanceSettings";
import {
  normalizeBookPages,
  normalizeVietnameseText,
} from "../utils/vietnameseTypography";
import { useAuth, ADMIN_EMAIL } from "../contexts/AuthContext";
import {
  getLibraryBorrowStatusText,
  formatDateDDMMYYYY,
  calculateRemainingBorrowDays,
} from "../utils/libraryBorrowUtils";
import { StudentReadingFeatures } from "./StudentReadingFeatures";
import { BookQuizModal } from "./BookQuizModal";
import { TerminologyPanel } from "./TerminologyPanel";
import { OriginalPdfReader } from "./OriginalPdfReader";
import { PdfDiagnosticModal } from "./PdfDiagnosticModal";
import { LibraryBookAdminModal } from "./LibraryBookAdminModal";
import {
  ensureBookHasReadableContent,
  getBookFromIndexedDB,
} from "../utils/bookStorage";
import {
  safeGetItem,
  safeSetItem,
  safeParseJson,
  fetchWithTimeout,
} from "../utils/safeStorage";
import {
  loadReadingTimerState,
  saveReadingTimerState,
  generateReadingSessionId,
  upsertReadingSessionById,
  formatTimerHHMMSS,
  READING_TIMER_SYNC_EVENT,
  PersistedReadingTimerState,
  acquireGlobalReadingTimerLock,
  releaseGlobalReadingTimerLock,
  isGlobalReadingTimerOwner,
} from "../utils/readingTimerStorage";
import {
  FIRESTORE_SYNC_STATUS_EVENT,
  FirestoreSyncStatusDetail,
  getLastFirestoreSyncStatus,
  getVietnamDateKey,
  ReadingSessionSaveResult,
} from "../utils/readingAnalytics";

interface ReaderProps {
  book: Book;
  onUpdateBookProgress: (bookId: string, page: number) => void;
  onBackToLibrary: () => void;
  onSaveToJournal: (quote: string, note?: string) => void;
  isAiConfigured: boolean;
  onAddReadingMinutes?: (minutes: number) => void;
  onRecordReadingSession?: (
    minutesAdded: number,
    pagesAdded: number,
    bookInfo?: {
      id?: string;
      title?: string;
      author?: string;
      sessionId?: string;
      silent?: boolean;
      finalizeOnly?: boolean;
      deltaMinutes?: number;
      sessionTotalMinutes?: number;
    },
    secondsAdded?: number,
    recoveredStreakDays?: number
  ) => Promise<ReadingSessionSaveResult | void> | void;
  onUpdateBook?: (updatedBook: Book) => void;
  onUpdateLibraryBook?: (
    bookId: string,
    updates: Partial<
      Pick<
        Book,
        | "coverUrl"
        | "status"
        | "borrowerName"
        | "borrowedAt"
        | "dueDate"
        | "isLibraryBook"
      >
    >
  ) => Promise<void> | void;
}

const formatReadingTimerClock = (totalSeconds: number): string =>
  formatTimerHHMMSS(totalSeconds);

interface ExplainHistoryItem {
  id: string;
  phrase: string;
  result: string;
  pageNumber: number;
  bookTitle: string;
  timestamp: string;
}

const STORAGE_EXPLAIN_HISTORY_KEY = "readplus_explain_history_v1";
const STORAGE_READER_NOTES_PREFIX = "readplus_reader_notes_v2_";

/**
 * Xây dựng bản tóm tắt thông minh 3 phần cho trang hiện tại hoặc toàn chương
 */
function buildStructuredThreePartSummary(
  pageText: string,
  bookTitle: string,
  author: string,
  pageNumber: number,
  scope: "page" | "chapter"
): string {
  const cleanText = normalizeVietnameseText(pageText || "");
  const sentences = cleanText
    .replace(/\n+/g, " ")
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);

  const firstPart =
    sentences.slice(0, 2).join(" ") ||
    `Trích đoạn tại ${scope === "chapter" ? "chương này" : `trang ${pageNumber}`} của tác phẩm "${bookTitle}".`;
  const midPart =
    sentences.slice(2, 5).join(" ") ||
    sentences[0] ||
    `Khắc họa bối cảnh không gian và tâm lý nhân vật trung tâm trong mạch truyện của ${author}.`;

  const scopeLabel =
    scope === "chapter" ? `Toàn bộ chương (Trang ${pageNumber})` : `Trang ${pageNumber}`;

  return `### 1. Nội dung chính ${scope === "chapter" ? "toàn chương" : "trang đang đọc"} (${scopeLabel})
- Đoạn văn tại **${scopeLabel}** thuộc tác phẩm *"${bookTitle}"* (${author}) tập trung khắc họa bối cảnh và mạch dẫn nhập quan trọng: ${firstPart}

### 2. Diễn biến nhân vật / Sự kiện nổi bật
- **Sự kiện & Chi tiết trọng tâm:** ${midPart}
- Qua từng chi tiết miêu tả, tác giả làm nổi bật sự chuyển biến trong hoàn cảnh sống và phản ứng tâm lý của nhân vật trước bước ngoặt của câu chuyện.

### 3. Thông điệp / Ý nghĩa nghệ thuật
- **Nghệ thuật tự sự:** Ngôn từ giàu sức gợi hình, kết hợp miêu tả không gian đối lập và nhịp điệu câu văn sinh động.
- **Thông điệp nhân văn:** Gợi mở bài học sâu sắc về nghị lực thích nghi, quy luật cuộc sống và sự thức tỉnh bản năng/phẩm chất tiềm ẩn bên trong mỗi cá thể.`;
}

/**
 * Xây dựng câu trả lời phân tích văn học sâu sắc khi hỏi đáp về trang sách
 */
function buildLiteraryFallbackAnswer(
  question: string,
  pageText: string,
  bookTitle: string,
  author: string,
  pageNumber: number
): string {
  const cleanText = normalizeVietnameseText(pageText || "");
  const sentences = cleanText
    .replace(/\n+/g, " ")
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 15);

  const quoteEvidence =
    sentences[0] ||
    cleanText.slice(0, 180) ||
    `Nội dung trang ${pageNumber} của tác phẩm "${bookTitle}"`;
  const secondEvidence = sentences[1] || sentences[sentences.length - 1] || "";

  const qLower = question.toLowerCase();
  if (qLower.includes("tâm lý") || qLower.includes("nhân vật")) {
    return `**Phân tích tâm lý & hình tượng nhân vật tại Trang ${pageNumber} (*${bookTitle}*):**\n\n- **Trạng thái & hành động:** Ở trang ${pageNumber}, nhân vật được đặt trong bối cảnh cụ thể qua chi tiết: *"${quoteEvidence}"*\n- **Chiều sâu nội tâm:** ${
      secondEvidence ? `Chi tiết *"${secondEvidence}"* cho thấy ` : ""
    }tác giả **${author}** đã khéo léo khắc họa nét tính cách vừa sống động vừa mang tính biểu tượng, chuẩn bị cho những thử thách lớn hơn ở các chương tiếp theo.\n- **Ý nghĩa:** Giúp người đọc đồng cảm sâu sắc với số phận và hành trình trưởng thành của nhân vật.`;
  }

  if (qLower.includes("bối cảnh") || qLower.includes("không gian")) {
    return `**Ý nghĩa bối cảnh không gian tại Trang ${pageNumber} (*${bookTitle}*):**\n\n- **Không gian nghệ thuật:** Trang ${pageNumber} mở ra bức tranh không gian đặc trưng: *"${quoteEvidence}"*\n- **Tác dụng nghệ thuật:** Bối cảnh không chỉ làm nền cho sự kiện mà còn tạo nên sự tương phản mạnh mẽ giữa sự bình yên và những biến động sắp ập tới.\n- **Bút pháp của ${author}:** Sử dụng nhiều danh từ chỉ địa danh và hình ảnh giàu tính thị giác để dẫn dắt trí tưởng tượng của người đọc.`;
  }

  return `**Phân tích chi tiết tại Trang ${pageNumber} — *"${bookTitle}"* (${author}):**\n\n- **Trọng tâm đoạn trích:** Trả lời cho câu hỏi *"${question}"*, đoạn văn trên trang ${pageNumber} nhấn mạnh: *"${quoteEvidence}"*\n- **Luận điểm văn học:** ${
    secondEvidence ? `Qua dẫn chứng *"${secondEvidence}"*, ` : ""
  }đây là mắt xích quan trọng thúc đẩy mạch truyện phát triển và làm sáng tỏ chủ đề tư tưởng của toàn tác phẩm.\n- **Bài học rút ra:** Khuyến khích người đọc quan sát kỹ từng chi tiết nhỏ để cảm nhận trọn vẹn thông điệp nhân sinh của nhà văn.`;
}

/**
 * Xây dựng kết quả Giải nghĩa 4 phần chuẩn: Nghĩa gốc, Nghĩa trong văn cảnh trang sách, Từ đồng nghĩa và Ví dụ
 */
function buildStructuredExplanation(
  phrase: string,
  pageText: string,
  bookTitle: string,
  pageNumber: number
): string {
  const cleanPhrase = phrase.trim();
  const cleanPage = normalizeVietnameseText(pageText || "");
  const sentences = cleanPage
    .replace(/\n+/g, " ")
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const matchedSentence =
    sentences.find((s) => s.toLowerCase().includes(cleanPhrase.toLowerCase())) ||
    sentences[0] ||
    `Xuất hiện tại trang ${pageNumber} trong tác phẩm "${bookTitle}".`;

  return `- **1. Nghĩa gốc (Từ điển):** Cụm từ **"${cleanPhrase}"** biểu thị khái niệm, trạng thái hoặc hình ảnh sự vật/hiện tượng được sử dụng để miêu tả chính xác đặc điểm của đối tượng trong ngôn ngữ văn chương.
- **2. Nghĩa trong văn cảnh trang sách (Trang ${pageNumber}):** Trong câu văn *"${matchedSentence}"* của cuốn **${bookTitle}**, cụm từ này nhấn mạnh sắc thái biểu cảm và làm nổi bật hoàn cảnh thực tế mà nhân vật đang trải qua.
- **3. Từ đồng nghĩa / Gần nghĩa:** Tương đồng về sắc thái biểu đạt trong ngữ cảnh tự sự và miêu tả văn học.
- **4. Ví dụ minh họa:** *"Qua cách dùng cụm từ '${cleanPhrase}', người đọc cảm nhận rõ hơn nhịp điệu và không khí của câu chuyện."*`;
}

export const Reader: React.FC<ReaderProps> = React.memo(
  ({
    book,
    onUpdateBookProgress,
    onBackToLibrary,
    onSaveToJournal,
    isAiConfigured,
    onAddReadingMinutes,
    onRecordReadingSession,
    onUpdateBook,
    onUpdateLibraryBook,
  }) => {
    const { currentUser, user, isAdmin } = useAuth();
    const isAuthorizedAdmin = Boolean(
      isAdmin ||
        user?.role === "admin" ||
        (user?.email && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) ||
        (currentUser && currentUser.email === ADMIN_EMAIL)
    );
    const [adminLibraryModalMode, setAdminLibraryModalMode] = useState<
      "borrow" | "cover" | null
    >(null);

    // Reading state
    const [currentPage, setCurrentPage] = useState<number>(book.currentPage || 1);

    // ============================================================================
    // READING SESSION & LIVE TIMER STATE (Persisted in sessionStorage with Date.now())
    // ============================================================================
    const initialPersistedTimer = useMemo(() => loadReadingTimerState(), []);
    const [isReading, setIsReading] = useState<boolean>(false);
    const [isPaused, setIsPaused] = useState<boolean>(true);
    const [elapsedSeconds, setElapsedSeconds] = useState<number>(
      initialPersistedTimer.elapsedSeconds
    );
    const [sessionPages, setSessionPages] = useState<number>(
      Math.max(1, initialPersistedTimer.sessionPages || 1)
    );
    const [savedSessionMinutes, setSavedSessionMinutes] = useState<number>(0);
    const [sessionSaveToast, setSessionSaveToast] = useState<string | null>(null);
    const [afkWarningSeconds, setAfkWarningSeconds] = useState<number | null>(null);
    const afkWarningSecondsRef = useRef<number | null>(null);
    const [afkAlert, setAfkAlert] = useState<{
      reason: AfkPauseReason;
      pausedAtMs: number;
    } | null>(null);
    useAfkDocumentTitle(Boolean(afkAlert), afkWarningSeconds);

    const updateAfkWarning = useCallback((next: number | null) => {
      if (afkWarningSecondsRef.current !== next) {
        afkWarningSecondsRef.current = next;
        setAfkWarningSeconds(next);
      }
    }, []);

    const { afkEnabled } = useGlobalAfkSettings();
    const afkEnabledRef = useRef<boolean>(afkEnabled);
    useEffect(() => {
      afkEnabledRef.current = afkEnabled;
      if (!afkEnabled) {
        setAfkAlert(null);
        updateAfkWarning(null);
      }
    }, [afkEnabled, updateAfkWarning]);

    const triggerAfkAlert = useCallback(
      (reason: AfkPauseReason, nowMs: number) => {
        if (!afkEnabledRef.current) return;
        updateAfkWarning(null);
        setAfkAlert({ reason, pausedAtMs: nowMs });
        if (reason !== "visibility") {
          playGentleAfkChime();
        }
        const copy = getAfkAlertCopy(reason);
        notifyBrowserAfk(
          copy.title,
          `${bookRef.current?.title ? `${bookRef.current.title}: ` : ""}${copy.description}`
        );
      },
      [updateAfkWarning]
    );
    const [linkCopied, setLinkCopied] = useState<boolean>(false);
    const linkCopiedTimerRef = useRef<number | null>(null);
    const [firestoreSyncStatus, setFirestoreSyncStatus] =
      useState<FirestoreSyncStatusDetail | null>(() => getLastFirestoreSyncStatus());

    // Đồng bộ tham số ?book=...&page=... bằng replaceState mỗi khi người dùng lật sang trang khác
    useEffect(() => {
      if (book?.id) {
        replaceBookDeepLinkPage(book.id, Math.max(1, currentPage));
      }
    }, [book?.id, currentPage]);

    useEffect(() => {
      return () => {
        if (linkCopiedTimerRef.current) {
          window.clearTimeout(linkCopiedTimerRef.current);
        }
      };
    }, []);

    const handleCopyBookShareLink = useCallback(async () => {
      const shareUrl = buildBookShareUrl(book.id, Math.max(1, currentPage));
      await copyTextWithFallback(shareUrl);
      setLinkCopied(true);
      setSessionSaveToast("Đã sao chép link sách!");
      if (linkCopiedTimerRef.current) {
        window.clearTimeout(linkCopiedTimerRef.current);
      }
      linkCopiedTimerRef.current = window.setTimeout(() => {
        setLinkCopied(false);
        setSessionSaveToast((prev) =>
          prev === "Đã sao chép link sách!" ? null : prev
        );
      }, 2800);
    }, [book.id, currentPage]);

    useEffect(() => {
      const handleSyncStatus = (event: Event) => {
        const customEvent = event as CustomEvent<FirestoreSyncStatusDetail>;
        if (customEvent.detail) {
          setFirestoreSyncStatus(customEvent.detail);
        }
      };
      window.addEventListener(FIRESTORE_SYNC_STATUS_EVENT, handleSyncStatus);
      return () => {
        window.removeEventListener(FIRESTORE_SYNC_STATUS_EVENT, handleSyncStatus);
      };
    }, []);

    // Optional Camera tracking state with automatic fallback
    const [isCameraTracking, setIsCameraTracking] = useState<boolean>(false);
    const [isCameraFallback, setIsCameraFallback] = useState<boolean>(false);
    const [cameraFallbackMessage, setCameraFallbackMessage] = useState<string | null>(null);
    const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
    const cameraStreamRef = useRef<MediaStream | null>(null);

    const initialAccumulatedMs =
      initialPersistedTimer.bookId === book.id
        ? typeof initialPersistedTimer.accumulatedMs === "number" &&
          initialPersistedTimer.accumulatedMs >= 0
          ? initialPersistedTimer.accumulatedMs
          : initialPersistedTimer.elapsedSeconds * 1000
        : 0;
    const initialElapsedSec = Math.floor(initialAccumulatedMs / 1000);
    const initialSessionId =
      initialPersistedTimer.bookId === book.id && initialPersistedTimer.sessionId
        ? initialPersistedTimer.sessionId
        : generateReadingSessionId(user?.uid);

    const MAX_READER_SESSION_MINUTES = 90;
    const MAX_READER_SESSION_SECONDS = MAX_READER_SESSION_MINUTES * 60; // 5400 giây (90 phút)
    const READER_AFK_TIMEOUT_MS = READING_IDLE_TIMEOUT_MS; // 5 phút (300 giây) không tương tác -> Tự động tạm dừng

    const sessionIdRef = useRef<string>(initialSessionId);
    const sessionDateKeyRef = useRef<string>(getVietnamDateKey());
    const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const isIntervalTickingRef = useRef<boolean>(false);
    const lastTickAtRef = useRef<number | null>(Date.now());
    const lastSavedToStorageAtRef = useRef<number>(Date.now());
    const lastAutoCheckpointAtRef = useRef<number>(Date.now());
    const lastInteractionAtRef = useRef<number>(Date.now());
    const CLOUD_SYNC_BATCH_MINUTES = 1;
    // Lưu chính xác số phút ĐÃ đẩy lên Cloud trong phiên này (bắt đầu từ 0)
    const creditedMinutesRef = useRef<number>(0);
    const sessionStartMsRef = useRef<number>(Date.now());
    const accumulatedMsRef = useRef<number>(
      Math.min(MAX_READER_SESSION_SECONDS * 1000, initialAccumulatedMs)
    );
    const activeStartTimeRef = useRef<number | null>(Date.now());
    const elapsedSecondsRef = useRef<number>(
      Math.min(MAX_READER_SESSION_SECONDS, initialElapsedSec)
    );
    const sessionPagesRef = useRef<number>(
      Math.max(1, initialPersistedTimer.sessionPages || 1)
    );
    const isReadingRef = useRef<boolean>(false);
    const isPausedRef = useRef<boolean>(true);
    const isManuallyPausedRef = useRef<boolean>(false);
    const isAutoPausedByVisibilityRef = useRef<boolean>(false);
    const isAutoPausedByAfkRef = useRef<boolean>(false);
    const hasCommittedRef = useRef<boolean>(false);
    const isCommittingRef = useRef<boolean>(false);
    const bookRef = useRef<Book>(book);
    const pagesVisitedRef = useRef<Set<number>>(new Set([book.currentPage || 1]));

    const computeExactElapsedMs = useCallback((): number => {
      const segmentMs =
        isReadingRef.current &&
        !isPausedRef.current &&
        activeStartTimeRef.current !== null &&
        (!afkEnabledRef.current || typeof document === "undefined" || document.visibilityState === "visible")
          ? activeSegmentMs(
              activeStartTimeRef.current,
              Date.now(),
              lastTickAtRef.current,
              lastInteractionAtRef.current,
              true,
              afkEnabledRef.current
            )
          : 0;
      return Math.min(
        MAX_READER_SESSION_SECONDS * 1000,
        Math.max(0, accumulatedMsRef.current + segmentMs)
      );
    }, [MAX_READER_SESSION_SECONDS]);

    const computeExactElapsedSeconds = useCallback((): number => {
      return Math.min(
        MAX_READER_SESSION_SECONDS,
        Math.floor(computeExactElapsedMs() / 1000)
      );
    }, [computeExactElapsedMs, MAX_READER_SESSION_SECONDS]);

    const onAddReadingMinutesRef = useRef(onAddReadingMinutes);
    const onRecordReadingSessionRef = useRef(onRecordReadingSession);
    useEffect(() => {
      onAddReadingMinutesRef.current = onAddReadingMinutes;
      onRecordReadingSessionRef.current = onRecordReadingSession;
    }, [onAddReadingMinutes, onRecordReadingSession]);

    useEffect(() => {
      elapsedSecondsRef.current = elapsedSeconds;
    }, [elapsedSeconds]);

    useEffect(() => {
      sessionPagesRef.current = sessionPages;
    }, [sessionPages]);

    useEffect(() => {
      isReadingRef.current = isReading;
      isPausedRef.current = isPaused;
    }, [isReading, isPaused]);

    useEffect(() => {
      bookRef.current = book;
    }, [book]);

    // Chiếm quyền khóa đồng hồ toàn cục khi mở Reader và nhả khóa khi đóng Reader
    useEffect(() => {
      acquireGlobalReadingTimerLock("pdf-reader");
      return () => {
        releaseGlobalReadingTimerLock("pdf-reader");
      };
    }, []);

    // Trong lúc đang đọc: cứ mỗi 5 phút chưa ghi thì gửi deltaMinutes = 5 lên Cloud và tăng creditedMinutesRef += 5.
    // Khi forceFlush = true (rời tab / đóng trang): đẩy nốt toàn bộ phút lẻ >= 1 phút.
    const syncCompletedMinutesToFirestore = useCallback(
      (exactSecInput: number, forceFlush = false) => {
        const clampedSec = Math.min(
          MAX_READER_SESSION_SECONDS,
          Math.max(0, Math.floor(exactSecInput))
        );
        const completedWholeMinutes = Math.min(
          MAX_READER_SESSION_MINUTES,
          Math.floor(clampedSec / 60)
        );
        if (completedWholeMinutes <= 0) {
          return;
        }
        const uncreditedMinutes = completedWholeMinutes - creditedMinutesRef.current;
        if (uncreditedMinutes <= 0) {
          return;
        }
        if (!forceFlush && uncreditedMinutes < CLOUD_SYNC_BATCH_MINUTES) {
          return;
        }
        const deltaToPush = forceFlush
          ? uncreditedMinutes
          : Math.floor(uncreditedMinutes / CLOUD_SYNC_BATCH_MINUTES) *
            CLOUD_SYNC_BATCH_MINUTES;
        if (deltaToPush <= 0) {
          return;
        }

        creditedMinutesRef.current += deltaToPush;
        const pagesCount = Math.max(
          1,
          sessionPagesRef.current,
          pagesVisitedRef.current.size
        );
        upsertReadingSessionById({
          sessionId: sessionIdRef.current,
          elapsedSeconds: clampedSec,
          sessionPages: pagesCount,
          bookId: bookRef.current.id,
          bookTitle: bookRef.current.title,
          bookAuthor: bookRef.current.author,
          useBeacon: forceFlush,
        });
        if (onRecordReadingSessionRef.current) {
          Promise.resolve(
            onRecordReadingSessionRef.current(
              completedWholeMinutes,
              pagesCount,
              {
                id: bookRef.current.id,
                title: bookRef.current.title,
                author: bookRef.current.author,
                sessionId: sessionIdRef.current,
                silent: true,
                finalizeOnly: false,
                deltaMinutes: deltaToPush,
                sessionTotalMinutes: completedWholeMinutes,
              },
              clampedSec
            )
          ).then((res) => {
            if (res && res.ok === false) {
              // Nếu ghi Cloud lỗi thì trả lại creditedMinutesRef để lần bấm Kết thúc & Lưu đẩy lại đủ
              creditedMinutesRef.current = Math.max(
                0,
                creditedMinutesRef.current - deltaToPush
              );
            }
          });
        }
      },
      [MAX_READER_SESSION_MINUTES, MAX_READER_SESSION_SECONDS]
    );

    const stopCameraStream = () => {
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // ignore track stop errors
          }
        });
        cameraStreamRef.current = null;
      }
      if (cameraVideoRef.current) {
        cameraVideoRef.current.srcObject = null;
      }
      setIsCameraTracking(false);
    };

    // Khi mở Reader, tự động bắt đầu đếm giờ đọc sách ngay lập tức theo mốc timestamp thực tế Date.now()
    useEffect(() => {
      const restored = loadReadingTimerState();
      const now = Date.now();
      const isSameBook = Boolean(restored.bookId && restored.bookId === book.id);
      const rawRestoredMs = isSameBook
        ? typeof restored.accumulatedMs === "number" && restored.accumulatedMs >= 0
          ? restored.accumulatedMs
          : restored.elapsedSeconds * 1000
        : 0;
      // Nếu phiên cũ đã chạm ngưỡng 90 phút thì khởi tạo phiên mới
      const restoredMs =
        rawRestoredMs >= MAX_READER_SESSION_SECONDS * 1000 ? 0 : rawRestoredMs;
      const initialSec = Math.floor(restoredMs / 1000);

      sessionIdRef.current =
        isSameBook && restored.sessionId && restoredMs > 0
          ? restored.sessionId
          : generateReadingSessionId(user?.uid);
      sessionDateKeyRef.current = getVietnamDateKey(new Date(now));
      accumulatedMsRef.current = restoredMs;
      activeStartTimeRef.current = null;
      lastTickAtRef.current = null;
      lastSavedToStorageAtRef.current = now;
      lastAutoCheckpointAtRef.current = now;
      lastInteractionAtRef.current = now;
      creditedMinutesRef.current = 0;
      sessionStartMsRef.current = now;
      hasCommittedRef.current = false;
      isCommittingRef.current = false;
      isManuallyPausedRef.current = false;
      isAutoPausedByVisibilityRef.current = false;
      isAutoPausedByAfkRef.current = false;
      setAfkAlert(null);
      updateAfkWarning(null);
      isReadingRef.current = restoredMs > 0;
      isPausedRef.current = true;
      elapsedSecondsRef.current = initialSec;
      sessionPagesRef.current =
        isSameBook && restoredMs > 0 ? Math.max(1, restored.sessionPages || 1) : 1;

      setElapsedSeconds(initialSec);
      setSessionPages(sessionPagesRef.current);
      setIsReading(restoredMs > 0);
      setIsPaused(true);
      setAfkAlert(null);
      updateAfkWarning(null);

      saveReadingTimerState(
        {
          sessionId: sessionIdRef.current,
          isReading: restoredMs > 0,
          isPaused: true,
          elapsedSeconds: initialSec,
          accumulatedMs: restoredMs,
          lastTickAt: null,
          sessionPages: sessionPagesRef.current,
          bookId: book.id,
          bookTitle: book.title,
          bookAuthor: book.author,
        },
        false
      );
    }, [
      book.id,
      book.title,
      book.author,
      user?.uid,
      MAX_READER_SESSION_MINUTES,
      MAX_READER_SESSION_SECONDS,
    ]);

    // Tự động tạm dừng (pause) ngay khi chuyển tab / khóa màn hình (visibilitychange) và theo dõi tương tác chống AFK 5 phút
    useEffect(() => {
      const pauseForBackground = (sendBeaconOnHide = false) => {
        if (!isReadingRef.current || !afkEnabledRef.current) return;
        const wasActivelyRunning = !isPausedRef.current && !isManuallyPausedRef.current;
        const now = Date.now();
        if (!isPausedRef.current && activeStartTimeRef.current !== null) {
          accumulatedMsRef.current = Math.min(
            MAX_READER_SESSION_SECONDS * 1000,
            accumulatedMsRef.current +
              activeSegmentMs(
                activeStartTimeRef.current,
                now,
                lastTickAtRef.current,
                lastInteractionAtRef.current,
                true,
                afkEnabledRef.current
              )
          );
        }
        activeStartTimeRef.current = null;
        lastTickAtRef.current = null;
        lastSavedToStorageAtRef.current = now;
        const exactSec = Math.min(
          MAX_READER_SESSION_SECONDS,
          Math.floor(accumulatedMsRef.current / 1000)
        );
        elapsedSecondsRef.current = exactSec;

        if (!isManuallyPausedRef.current) {
          isAutoPausedByVisibilityRef.current = true;
        }
        isPausedRef.current = true;
        setElapsedSeconds(exactSec);
        setIsPaused(true);
        syncCompletedMinutesToFirestore(exactSec, true);

        if (wasActivelyRunning) {
          triggerAfkAlert("visibility", now);
        }

        saveReadingTimerState(
          {
            sessionId: sessionIdRef.current,
            isReading: true,
            isPaused: true,
            elapsedSeconds: exactSec,
            accumulatedMs: accumulatedMsRef.current,
            lastTickAt: null,
            sessionPages: sessionPagesRef.current,
            bookId: bookRef.current.id,
            bookTitle: bookRef.current.title,
            bookAuthor: bookRef.current.author,
          },
          false
        );
      };

      const handleUserInteraction = () => {
        lastInteractionAtRef.current = Date.now();
        updateAfkWarning(null);
      };

      const handleVisibilityChange = () => {
        if (document.visibilityState === "hidden") {
          pauseForBackground(true);
        } else if (document.visibilityState === "visible") {
          // Resume only through the explicit Tiếp tục action.
        }
      };

      const handleWindowBlur = () => {
        window.setTimeout(() => {
          if (typeof document === "undefined") return;
          if (document.visibilityState === "hidden") {
            pauseForBackground(true);
            return;
          }
          const activeEl = document.activeElement;
          const isInsideIframe = Boolean(activeEl && activeEl.tagName === "IFRAME");
          if (!isInsideIframe && !document.hasFocus()) {
            pauseForBackground(false);
          }
        }, 40);
      };


      document.addEventListener("visibilitychange", handleVisibilityChange);
      document.addEventListener("scroll", handleUserInteraction, { passive: true, capture: true });
      window.addEventListener("blur", handleWindowBlur);
      window.addEventListener("mousemove", handleUserInteraction, { passive: true });
      window.addEventListener("pointermove", handleUserInteraction, { passive: true });
      window.addEventListener("mousedown", handleUserInteraction, { passive: true });
      window.addEventListener("click", handleUserInteraction, { passive: true });
      window.addEventListener("keydown", handleUserInteraction, { passive: true });
      window.addEventListener("wheel", handleUserInteraction, { passive: true });
      window.addEventListener("touchstart", handleUserInteraction, { passive: true });
      window.addEventListener("touchmove", handleUserInteraction, { passive: true });
      window.addEventListener("pointerdown", handleUserInteraction, { passive: true });

      return () => {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
        document.removeEventListener("scroll", handleUserInteraction, { capture: true });
        window.removeEventListener("blur", handleWindowBlur);
        window.removeEventListener("mousemove", handleUserInteraction);
        window.removeEventListener("pointermove", handleUserInteraction);
        window.removeEventListener("mousedown", handleUserInteraction);
        window.removeEventListener("click", handleUserInteraction);
        window.removeEventListener("keydown", handleUserInteraction);
        window.removeEventListener("wheel", handleUserInteraction);
        window.removeEventListener("touchstart", handleUserInteraction);
        window.removeEventListener("touchmove", handleUserInteraction);
        window.removeEventListener("pointerdown", handleUserInteraction);
      };
    }, [MAX_READER_SESSION_SECONDS, syncCompletedMinutesToFirestore]);

    // Lật trang (nút, mục lục, PDF) cũng được tính là tương tác để reset bộ đếm AFK
    useEffect(() => {
      lastInteractionAtRef.current = Date.now();
      updateAfkWarning(null);
    }, [currentPage]);

    // Quản lý bộ đếm thời gian bằng mốc timestamp thực tế: elapsed = accumulatedTime + (Date.now() - startTime)
    // Tự động tạm dừng khi AFK quá 5 phút, giới hạn tối đa 90 phút/phiên, và cứ mỗi 60 giây gửi lệnh increment(1) lên Firestore.
    useEffect(() => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }

      if (isReading && !isPaused) {
        if (activeStartTimeRef.current === null) {
          activeStartTimeRef.current = Date.now();
        }
        lastTickAtRef.current = Date.now();

        acquireGlobalReadingTimerLock("pdf-reader");
        timerIntervalRef.current = setInterval(() => {
          if (isIntervalTickingRef.current) return;
          if (!isGlobalReadingTimerOwner("pdf-reader")) return;
          isIntervalTickingRef.current = true;
          try {
            const now = Date.now();

            // 1. Kiểm tra Page Visibility (chuyển tab / khóa màn hình)
            if (afkEnabledRef.current && typeof document !== "undefined" && document.visibilityState !== "visible") {
              if (activeStartTimeRef.current !== null) {
                accumulatedMsRef.current = Math.min(
                  MAX_READER_SESSION_SECONDS * 1000,
                  accumulatedMsRef.current +
                    activeSegmentMs(
                      activeStartTimeRef.current,
                      now,
                      lastTickAtRef.current,
                      lastInteractionAtRef.current,
                      true,
                      afkEnabledRef.current
                    )
                );
                activeStartTimeRef.current = null;
              }
              const pausedSec = Math.min(
                MAX_READER_SESSION_SECONDS,
                Math.floor(accumulatedMsRef.current / 1000)
              );
              elapsedSecondsRef.current = pausedSec;
              isAutoPausedByVisibilityRef.current = !isManuallyPausedRef.current;
              isPausedRef.current = true;
              setElapsedSeconds(pausedSec);
              setIsPaused(true);
              triggerAfkAlert("visibility", now);
              saveReadingTimerState(
                {
                  sessionId: sessionIdRef.current,
                  isReading: true,
                  isPaused: true,
                  elapsedSeconds: pausedSec,
                  accumulatedMs: accumulatedMsRef.current,
                  lastTickAt: null,
                  sessionPages: sessionPagesRef.current,
                  bookId: bookRef.current.id,
                  bookTitle: bookRef.current.title,
                  bookAuthor: bookRef.current.author,
                },
                false
              );
              return;
            }

            // 2. Kiểm tra AFK 5 phút (300 giây không tương tác) -> Tự động tạm dừng để chống cộng phút ảo
            const isIdleAfk =
              afkEnabledRef.current &&
              now - lastInteractionAtRef.current >= READER_AFK_TIMEOUT_MS;
            const isSuspendedGap =
              afkEnabledRef.current &&
              lastTickAtRef.current !== null &&
              now - lastTickAtRef.current > 2000;
            if (isIdleAfk || isSuspendedGap) {
              if (activeStartTimeRef.current !== null) {
                accumulatedMsRef.current = Math.min(
                  MAX_READER_SESSION_SECONDS * 1000,
                  accumulatedMsRef.current +
                    activeSegmentMs(
                      activeStartTimeRef.current,
                      now,
                      lastTickAtRef.current,
                      lastInteractionAtRef.current,
                      true,
                      afkEnabledRef.current
                    )
                );
                activeStartTimeRef.current = null;
              }
              const afkSec = Math.min(
                MAX_READER_SESSION_SECONDS,
                Math.floor(accumulatedMsRef.current / 1000)
              );
              elapsedSecondsRef.current = afkSec;
              isAutoPausedByAfkRef.current = true;
              isPausedRef.current = true;
              setElapsedSeconds(afkSec);
              setIsPaused(true);
              saveReadingTimerState(
                {
                  sessionId: sessionIdRef.current,
                  isReading: true,
                  isPaused: true,
                  elapsedSeconds: afkSec,
                  accumulatedMs: accumulatedMsRef.current,
                  lastTickAt: null,
                  sessionPages: sessionPagesRef.current,
                  bookId: bookRef.current.id,
                  bookTitle: bookRef.current.title,
                  bookAuthor: bookRef.current.author,
                },
                false
              );
              triggerAfkAlert(
                classifyAfkPauseReason({
                  isHidden: false,
                  isIdle: isIdleAfk,
                  isSuspended: isSuspendedGap,
                }),
                now
              );
              return;
            }

            updateAfkWarning(
              afkEnabledRef.current
                ? getAfkWarningRemainingSeconds(
                    now,
                    lastInteractionAtRef.current,
                    READER_AFK_TIMEOUT_MS
                  )
                : null
            );

            const currentDateKey = getVietnamDateKey(new Date(now));
            if (currentDateKey !== sessionDateKeyRef.current) {
              if (Math.floor(elapsedSecondsRef.current / 60) > creditedMinutesRef.current) {
                syncCompletedMinutesToFirestore(elapsedSecondsRef.current, true);
              }
              sessionDateKeyRef.current = currentDateKey;
              sessionIdRef.current = generateReadingSessionId(user?.uid);
              accumulatedMsRef.current = 0;
              creditedMinutesRef.current = 0;
              activeStartTimeRef.current = now;
              elapsedSecondsRef.current = 0;
              setElapsedSeconds(0);
              saveReadingTimerState(
                {
                  sessionId: sessionIdRef.current,
                  isReading: true,
                  isPaused: false,
                  elapsedSeconds: 0,
                  accumulatedMs: 0,
                  lastTickAt: now,
                  sessionPages: sessionPagesRef.current,
                  bookId: bookRef.current.id,
                  bookTitle: bookRef.current.title,
                  bookAuthor: bookRef.current.author,
                },
                false
              );
              lastTickAtRef.current = now;
              return;
            }

          const startAnchor = activeStartTimeRef.current ?? now;
          const totalElapsedMs = Math.min(
            MAX_READER_SESSION_SECONDS * 1000,
            Math.max(
              0,
              accumulatedMsRef.current +
                activeSegmentMs(
                  startAnchor,
                  now,
                  lastTickAtRef.current,
                  lastInteractionAtRef.current,
                  true,
                  afkEnabledRef.current
                )
            )
          );
          const nextSec = Math.min(
            MAX_READER_SESSION_SECONDS,
            Math.floor(totalElapsedMs / 1000)
          );
          lastTickAtRef.current = now;
          if (nextSec !== elapsedSecondsRef.current) {
            elapsedSecondsRef.current = nextSec;
            setElapsedSeconds(nextSec);
          }

          // 3. Cứ mỗi 5 phút đọc thực tế chưa đẩy Cloud -> Gửi deltaMinutes = 5 lên Firestore
          const completedMinutes = Math.min(
            MAX_READER_SESSION_MINUTES,
            Math.floor(nextSec / 60)
          );
          if (completedMinutes - creditedMinutesRef.current >= CLOUD_SYNC_BATCH_MINUTES) {
            syncCompletedMinutesToFirestore(nextSec, false);
          }

          // 4. Giới hạn tối đa mỗi phiên đọc hợp lệ là 90 phút (5400 giây)
          if (nextSec >= MAX_READER_SESSION_SECONDS) {
            accumulatedMsRef.current = MAX_READER_SESSION_SECONDS * 1000;
            activeStartTimeRef.current = null;
            isManuallyPausedRef.current = true;
            isPausedRef.current = true;
            setIsPaused(true);
            saveReadingTimerState(
              {
                sessionId: sessionIdRef.current,
                isReading: true,
                isPaused: true,
                elapsedSeconds: MAX_READER_SESSION_SECONDS,
                accumulatedMs: MAX_READER_SESSION_SECONDS * 1000,
                lastTickAt: null,
                sessionPages: sessionPagesRef.current,
                bookId: bookRef.current.id,
                bookTitle: bookRef.current.title,
                bookAuthor: bookRef.current.author,
              },
              false
            );
            setSessionSaveToast(
              "Phiên đọc đã đạt giới hạn tối đa 90 phút/phiên và đã được lưu tự động lên hệ thống!"
            );
            window.setTimeout(() => setSessionSaveToast(null), 6000);
            return;
          }

          // 5. Tự động lưu trạng thái đồng hồ của phiên hiện tại vào localStorage định kỳ mỗi 10 giây
          if (now - lastSavedToStorageAtRef.current >= 10000) {
            lastSavedToStorageAtRef.current = now;
            saveReadingTimerState(
              {
                sessionId: sessionIdRef.current,
                isReading: true,
                isPaused: false,
                elapsedSeconds: nextSec,
                accumulatedMs: totalElapsedMs,
                lastTickAt: now,
                sessionPages: sessionPagesRef.current,
                bookId: bookRef.current.id,
                bookTitle: bookRef.current.title,
                bookAuthor: bookRef.current.author,
              },
              false
            );
          }
          } finally {
            isIntervalTickingRef.current = false;
          }
        }, 250);
      }

      return () => {
        if (timerIntervalRef.current) {
          clearInterval(timerIntervalRef.current);
          timerIntervalRef.current = null;
        }
        isIntervalTickingRef.current = false;
      };
    }, [
      isReading,
      isPaused,
      book.id,
      MAX_READER_SESSION_MINUTES,
      MAX_READER_SESSION_SECONDS,
      READER_AFK_TIMEOUT_MS,
      syncCompletedMinutesToFirestore,
    ]);

    // Cleanup camera stream and auto-save active reading timer state on beforeunload, pagehide, or unmount
    // TUYỆT ĐỐI KHÔNG cộng lại totalMinutes khi đóng trang (vì mỗi 60 giây đã gửi increment(1) lên Firestore)
    useEffect(() => {
      const flushReaderSession = (_useBeacon = false) => {
        if (hasCommittedRef.current || isCommittingRef.current) {
          return;
        }
        const uncommittedSec = computeExactElapsedSeconds();
        if (uncommittedSec <= 0) {
          return;
        }

        const currentBookObj = bookRef.current;
        saveReadingTimerState(
          {
            sessionId: sessionIdRef.current,
            isReading: true,
            isPaused: true,
            elapsedSeconds: uncommittedSec,
            accumulatedMs: uncommittedSec * 1000,
            lastTickAt: null,
            sessionPages: sessionPagesRef.current,
            bookId: currentBookObj.id,
            bookTitle: currentBookObj.title,
            bookAuthor: currentBookObj.author,
          },
          false
        );
      };

      const handleBeforeUnloadOrPageHide = () => {
        if (hasCommittedRef.current || isCommittingRef.current) {
          return;
        }
        const now = Date.now();
        if (isReadingRef.current && !isPausedRef.current && activeStartTimeRef.current !== null) {
          accumulatedMsRef.current = Math.min(
            MAX_READER_SESSION_SECONDS * 1000,
            accumulatedMsRef.current +
              activeSegmentMs(
                activeStartTimeRef.current,
                now,
                lastTickAtRef.current,
                lastInteractionAtRef.current,
                true,
                afkEnabledRef.current
              )
          );
          activeStartTimeRef.current = null;
        }
        const uncommittedSec = computeExactElapsedSeconds();
        if (uncommittedSec >= 60) {
          syncCompletedMinutesToFirestore(uncommittedSec, true);
        }
        flushReaderSession(true);
      };

      window.addEventListener("beforeunload", handleBeforeUnloadOrPageHide);
      window.addEventListener("pagehide", handleBeforeUnloadOrPageHide);

      return () => {
        window.removeEventListener("beforeunload", handleBeforeUnloadOrPageHide);
        window.removeEventListener("pagehide", handleBeforeUnloadOrPageHide);
        stopCameraStream();
        if (timerIntervalRef.current) {
          clearInterval(timerIntervalRef.current);
          timerIntervalRef.current = null;
        }
        handleBeforeUnloadOrPageHide();
      };
    }, [
      computeExactElapsedSeconds,
      MAX_READER_SESSION_MINUTES,
      MAX_READER_SESSION_SECONDS,
      syncCompletedMinutesToFirestore,
    ]);

    // Gắn stream vào thẻ video khi bật camera thành công
    useEffect(() => {
      if (isCameraTracking && cameraVideoRef.current && cameraStreamRef.current) {
        cameraVideoRef.current.srcObject = cameraStreamRef.current;
        cameraVideoRef.current.play().catch(() => {
          // ignore autoplay warning
        });
      }
    }, [isCameraTracking]);

    const handleToggleCameraTracking = async () => {
      if (isCameraTracking) {
        stopCameraStream();
        setIsCameraFallback(false);
        setCameraFallbackMessage(null);
        return;
      }

      try {
        if (
          typeof navigator === "undefined" ||
          !navigator.mediaDevices ||
          typeof navigator.mediaDevices.getUserMedia !== "function"
        ) {
          throw new Error("Thiết bị hoặc trình duyệt không hỗ trợ Camera.");
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 320 },
            height: { ideal: 240 },
          },
          audio: false,
        });

        cameraStreamRef.current = stream;
        setIsCameraTracking(true);
        setIsCameraFallback(false);
        setCameraFallbackMessage(null);

        if (!isReading || isPaused) {
          handleStartReadingSession();
        }
      } catch {
        stopCameraStream();
        setIsCameraFallback(true);
        setCameraFallbackMessage(
          "Không thể mở Camera (thiết bị không có camera hoặc chưa cấp quyền). Đã tự động chuyển sang Bộ đếm thời gian tiêu chuẩn."
        );
        if (!isReading || isPaused) {
          handleStartReadingSession();
        }
        window.setTimeout(() => {
          setCameraFallbackMessage(null);
        }, 6000);
      }
    };

    const handleStartReadingSession = () => {
      const now = Date.now();
      if (
        !sessionIdRef.current ||
        accumulatedMsRef.current === 0 ||
        accumulatedMsRef.current >= MAX_READER_SESSION_SECONDS * 1000
      ) {
        sessionIdRef.current = generateReadingSessionId(user?.uid);
        accumulatedMsRef.current = 0;
        elapsedSecondsRef.current = 0;
        creditedMinutesRef.current = 0;
        setElapsedSeconds(0);
      }
      lastInteractionAtRef.current = now;
      activeStartTimeRef.current = now;
      lastTickAtRef.current = now;
      lastSavedToStorageAtRef.current = now;
      lastAutoCheckpointAtRef.current = now;
      if (sessionStartMsRef.current === 0) {
        sessionStartMsRef.current = now;
      }
      hasCommittedRef.current = false;
      isCommittingRef.current = false;
      isManuallyPausedRef.current = false;
      isAutoPausedByVisibilityRef.current = false;
      isAutoPausedByAfkRef.current = false;
      isReadingRef.current = true;
      isPausedRef.current = false;
      setAfkAlert(null);
      updateAfkWarning(null);
      setIsReading(true);
      setIsPaused(false);
      const exactSec = Math.floor(accumulatedMsRef.current / 1000);
      saveReadingTimerState(
        {
          sessionId: sessionIdRef.current,
          isReading: true,
          isPaused: false,
          elapsedSeconds: exactSec,
          accumulatedMs: accumulatedMsRef.current,
          lastTickAt: now,
          sessionPages: sessionPagesRef.current,
          bookId: book.id,
          bookTitle: book.title,
          bookAuthor: book.author,
        },
        false
      );
    };

    const handlePauseReadingSession = () => {
      if (!isReading) return;
      const now = Date.now();
      if (!isPausedRef.current && activeStartTimeRef.current !== null) {
        accumulatedMsRef.current = Math.min(
          MAX_READER_SESSION_SECONDS * 1000,
          accumulatedMsRef.current +
            activeSegmentMs(
              activeStartTimeRef.current,
              now,
              lastTickAtRef.current,
              lastInteractionAtRef.current,
              true,
              afkEnabledRef.current
            )
        );
      }
      activeStartTimeRef.current = null;
      lastTickAtRef.current = null;
      lastSavedToStorageAtRef.current = now;
      const exactSec = Math.min(
        MAX_READER_SESSION_SECONDS,
        Math.floor(accumulatedMsRef.current / 1000)
      );
      elapsedSecondsRef.current = exactSec;
      isManuallyPausedRef.current = true;
      isAutoPausedByVisibilityRef.current = false;
      isAutoPausedByAfkRef.current = false;
      isPausedRef.current = true;
      setAfkAlert(null);
      updateAfkWarning(null);
      setElapsedSeconds(exactSec);
      setIsPaused(true);
      saveReadingTimerState(
        {
          sessionId: sessionIdRef.current,
          isReading: true,
          isPaused: true,
          elapsedSeconds: exactSec,
          accumulatedMs: accumulatedMsRef.current,
          lastTickAt: null,
          sessionPages: sessionPagesRef.current,
          bookId: book.id,
          bookTitle: book.title,
          bookAuthor: book.author,
        },
        false
      );
    };

    const handleResumeReadingSession = () => {
      const now = Date.now();
      if (
        !sessionIdRef.current ||
        accumulatedMsRef.current >= MAX_READER_SESSION_SECONDS * 1000
      ) {
        sessionIdRef.current = generateReadingSessionId(user?.uid);
        accumulatedMsRef.current = 0;
        elapsedSecondsRef.current = 0;
        creditedMinutesRef.current = 0;
        setElapsedSeconds(0);
      }
      lastInteractionAtRef.current = now;
      activeStartTimeRef.current = now;
      lastTickAtRef.current = now;
      lastSavedToStorageAtRef.current = now;
      lastAutoCheckpointAtRef.current = now;
      if (sessionStartMsRef.current === 0) {
        sessionStartMsRef.current = now;
      }
      hasCommittedRef.current = false;
      isCommittingRef.current = false;
      isManuallyPausedRef.current = false;
      isAutoPausedByVisibilityRef.current = false;
      isAutoPausedByAfkRef.current = false;
      isReadingRef.current = true;
      isPausedRef.current = false;
      setAfkAlert(null);
      updateAfkWarning(null);
      setIsReading(true);
      setIsPaused(false);
      const exactSec = Math.floor(accumulatedMsRef.current / 1000);
      saveReadingTimerState(
        {
          sessionId: sessionIdRef.current,
          isReading: true,
          isPaused: false,
          elapsedSeconds: exactSec,
          accumulatedMs: accumulatedMsRef.current,
          lastTickAt: now,
          sessionPages: sessionPagesRef.current,
          bookId: book.id,
          bookTitle: book.title,
          bookAuthor: book.author,
        },
        false
      );
    };

    // KHI HỌC SINH BẤM "KẾT THÚC & LƯU" HOẶC QUAY VỀ THƯ VIỆN:
    // - Tính totalWholeMinutes = Math.floor(clampedSec / 60) và remainingDelta = Math.max(0, totalWholeMinutes - creditedMinutesRef.current).
    // - Nếu totalWholeMinutes >= 1: BẮT BUỘC await handleRecordReadingSession với deltaMinutes = remainingDelta và sessionTotalMinutes = totalWholeMinutes
    //   để luôn đẩy đủ phút lẻ và tạo bản ghi trong collection `reading_sessions` trên Firestore, rồi hiện thông báo thật!
    const commitReadingSessionStats = async (
      secondsToCommit: number,
      showFeedback: boolean
    ): Promise<number> => {
      if (hasCommittedRef.current || isCommittingRef.current) {
        return 0;
      }
      const clampedSec = Math.min(
        MAX_READER_SESSION_SECONDS,
        Math.max(0, Math.floor(secondsToCommit))
      );
      const totalWholeMinutes = Math.min(
        MAX_READER_SESSION_MINUTES,
        Math.floor(clampedSec / 60)
      );
      if (totalWholeMinutes < 1) {
        if (showFeedback) {
          setSessionSaveToast(
            `Bạn mới đọc được ${clampedSec} giây. Đọc đủ ít nhất 1 phút (60 giây) để lưu lên Cloud!`
          );
          window.setTimeout(() => setSessionSaveToast(null), 4000);
        }
        return 0;
      }

      const activeSessionId =
        sessionIdRef.current || generateReadingSessionId(user?.uid);
      const remainingDelta = Math.max(0, totalWholeMinutes - creditedMinutesRef.current);

      hasCommittedRef.current = true;
      isCommittingRef.current = true;
      accumulatedMsRef.current = 0;
      activeStartTimeRef.current = null;
      elapsedSecondsRef.current = 0;
      sessionStartMsRef.current = 0;
      creditedMinutesRef.current = totalWholeMinutes;
      isManuallyPausedRef.current = false;
      isAutoPausedByVisibilityRef.current = false;
      isAutoPausedByAfkRef.current = false;
      setAfkAlert(null);
      updateAfkWarning(null);

      const pagesReadCount = Math.max(
        1,
        sessionPagesRef.current,
        pagesVisitedRef.current.size
      );

      saveReadingTimerState(
        {
          sessionId: "",
          isReading: false,
          isPaused: false,
          elapsedSeconds: 0,
          accumulatedMs: 0,
          lastTickAt: null,
          sessionPages: 1,
          bookId: book.id,
          bookTitle: book.title,
          bookAuthor: book.author,
        },
        false
      );

      if (showFeedback) {
        setSessionSaveToast(`Đang lưu ${totalWholeMinutes} phút lên Cloud...`);
      }

      let saveResult: ReadingSessionSaveResult | void = undefined;
      try {
        upsertReadingSessionById({
          sessionId: activeSessionId,
          elapsedSeconds: clampedSec,
          sessionPages: pagesReadCount,
          bookId: book.id,
          bookTitle: book.title,
          bookAuthor: book.author,
        });

        if (onRecordReadingSessionRef.current) {
          saveResult = await onRecordReadingSessionRef.current(
            totalWholeMinutes,
            pagesReadCount,
            {
              id: book.id,
              title: book.title,
              author: book.author,
              sessionId: activeSessionId,
              silent: false,
              finalizeOnly: false,
              deltaMinutes: remainingDelta,
              sessionTotalMinutes: totalWholeMinutes,
            },
            clampedSec
          );
        }
      } catch (err: any) {
        saveResult = {
          ok: false,
          sessionId: activeSessionId,
          minutes: totalWholeMinutes,
          errorMessage: err?.message || String(err),
        };
      } finally {
        isCommittingRef.current = false;
        creditedMinutesRef.current = 0;
      }

      setSavedSessionMinutes((prev) => prev + totalWholeMinutes);
      pagesVisitedRef.current = new Set([currentPage]);
      sessionPagesRef.current = 1;
      setSessionPages(1);

      if (showFeedback) {
        if (saveResult && saveResult.ok === false) {
          setSessionSaveToast(
            `LỖI LƯU CLOUD: ${saveResult.errorMessage || "Không thể ghi dữ liệu lên Firestore"}`
          );
          window.setTimeout(() => setSessionSaveToast(null), 8000);
        } else {
          const finalId = (saveResult && saveResult.sessionId) || activeSessionId;
          setSessionSaveToast(
            `Đã lưu ${totalWholeMinutes} phút lên Cloud (Mã phiên: ${finalId})`
          );
          window.setTimeout(() => setSessionSaveToast(null), 6000);
        }
      }

      return totalWholeMinutes;
    };

    const handleFinishReadingSession = async () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      const snapshotSeconds = computeExactElapsedSeconds();
      lastTickAtRef.current = null;
      activeStartTimeRef.current = null;
      accumulatedMsRef.current = 0;
      isManuallyPausedRef.current = false;
      isAutoPausedByVisibilityRef.current = false;
      isReadingRef.current = false;
      isPausedRef.current = false;
      setIsReading(false);
      setIsPaused(false);
      setElapsedSeconds(0);
      stopCameraStream();
      await commitReadingSessionStats(snapshotSeconds, true);
    };

    // Khi bấm nút "Quay lại" (← Thư viện) hoặc đóng khung đọc sách: TỰ ĐỘNG LƯU phiên đọc hiện tại lên Cloud trước khi đóng
    const handleBackToLibraryWithSave = async () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      const effectiveSeconds = computeExactElapsedSeconds();
      if (!hasCommittedRef.current && effectiveSeconds >= 60) {
        await commitReadingSessionStats(effectiveSeconds, false);
      } else {
        accumulatedMsRef.current = 0;
        activeStartTimeRef.current = null;
        elapsedSecondsRef.current = 0;
        saveReadingTimerState(
          {
            sessionId: "",
            isReading: false,
            isPaused: false,
            elapsedSeconds: 0,
            accumulatedMs: 0,
            lastTickAt: null,
            sessionPages: 1,
            bookId: book.id,
            bookTitle: book.title,
            bookAuthor: book.author,
          },
          false
        );
      }
      stopCameraStream();
      onBackToLibrary();
    };

    const [currentBook, setCurrentBook] = useState<Book>(() =>
      ensureBookHasReadableContent(book)
    );

    useEffect(() => {
      const immediateBook = ensureBookHasReadableContent(book);
      setCurrentBook(immediateBook);

      let cancelled = false;
      getBookFromIndexedDB(book.id)
        .then((idbBook) => {
          if (!cancelled && idbBook) {
            setCurrentBook((prev) =>
              ensureBookHasReadableContent({
                ...prev,
                ...idbBook,
                currentPage: prev.currentPage || book.currentPage || 1,
                chapters:
                  idbBook.chapters && idbBook.chapters.length > 0
                    ? idbBook.chapters
                    : prev.chapters,
                pages:
                  idbBook.pages && idbBook.pages.some((p) => p?.content?.trim())
                    ? idbBook.pages
                    : prev.pages,
                content: idbBook.content || prev.content,
                fullText: idbBook.fullText || prev.fullText,
                extractedText: idbBook.extractedText || prev.extractedText,
                originalText: idbBook.originalText || prev.originalText,
                pdfDataUrl: idbBook.pdfDataUrl || prev.pdfDataUrl,
                pdfUrl: idbBook.pdfUrl || prev.pdfUrl || prev.fileUrl,
              })
            );
          }
        })
        .catch(() => {});

      return () => {
        cancelled = true;
      };
    }, [book]);

    const [theme, setTheme] = useState<ReaderTheme>("sepia");
    const [font, setFont] = useState<ReaderFont>("serif");
    const [fontSize, setFontSize] = useState<number>(18);
    const [lineHeight, setLineHeight] = useState<number>(1.85);
    const [pageWidth, setPageWidth] = useState<"standard" | "wide">("standard");
    const [textAlign, setTextAlign] = useState<"justify" | "left">("left");
    const [isIndentActive, setIsIndentActive] = useState<boolean>(true);
    const [showTypographyModal, setShowTypographyModal] = useState<boolean>(false);
    const [showAppearanceModal, setShowAppearanceModal] = useState<boolean>(false);
    const [isNormalizing, setIsNormalizing] = useState<boolean>(false);
    const [isReconverting, setIsReconverting] = useState<boolean>(false);
    const [reconvertProgress, setReconvertProgress] = useState<string>("");

    const [isFocusMode, setIsFocusMode] = useState<boolean>(false);
    const [readingMode] = useState<ReadingMode>("paged");
    // Mặc định ĐÓNG trên điện thoại & máy tính bảng (< 1024px), mở trên máy tính (>= 1024px)
    const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(() =>
      typeof window !== "undefined" ? window.innerWidth >= 1024 : false
    );
    const [isBookIntroCollapsed, setIsBookIntroCollapsed] = useState<boolean>(false);
    const [activeSidebarTab, setActiveSidebarTab] = useState<
      "summary" | "chat" | "terms" | "explain" | "notes"
    >("summary");
    const [initialTermToExplain, setInitialTermToExplain] = useState<string | null>(
      null
    );

    // Popover "Aa Tùy chọn hiển thị" trên Top Toolbar
    const [showDisplayPopover, setShowDisplayPopover] = useState<boolean>(false);

    // AI Feature 1: Summary state (Page & Chapter)
    const [summary, setSummary] = useState<string>("");
    const [summaryScope, setSummaryScope] = useState<"page" | "chapter">("page");
    const [isSummarizing, setIsSummarizing] = useState<boolean>(false);

    // AI Feature 2: Q&A Chat state
    const [chatMessages, setChatMessages] = useState<AIMessage[]>([
      {
        id: "welcome-chat",
        role: "assistant",
        content: `Xin chào! Tôi là **Trợ lý AI Đọc sách (Gemini 2.5 Flash)** đồng hành cùng cuốn **"${book.title}"** của tác giả **${book.author}**.\n\nBạn có thể bấm vào các gợi ý bên dưới hoặc đặt bất kỳ câu hỏi nào về nội dung trang đang đọc!`,
        timestamp: "Bây giờ",
      },
    ]);
    const [inputQuestion, setInputQuestion] = useState<string>("");
    const [isAsking, setIsAsking] = useState<boolean>(false);

    // AI Feature 4: Quick selection explain & Lookup history state
    const [selectedText, setSelectedText] = useState<string>("");
    const [explainInputText, setExplainInputText] = useState<string>("");
    const [selectionPosition, setSelectionPosition] = useState<{
      x: number;
      y: number;
    } | null>(null);
    const [explanation, setExplanation] = useState<{
      phrase: string;
      result: string;
    } | null>(null);
    const [isExplaining, setIsExplaining] = useState<boolean>(false);
    const [explainHistory, setExplainHistory] = useState<ExplainHistoryItem[]>(() =>
      safeParseJson<ExplainHistoryItem[]>(
        safeGetItem(STORAGE_EXPLAIN_HISTORY_KEY),
        [],
        Array.isArray
      )
    );

    // Tab 5: Notes & Highlights (persisted in localStorage per book)
    const notesStorageKey = `${STORAGE_READER_NOTES_PREFIX}${book.id}`;
    const [highlights, setHighlights] = useState<BookHighlight[]>(() => {
      const parsed = safeParseJson<BookHighlight[]>(
        safeGetItem(notesStorageKey),
        [],
        Array.isArray
      );
      if (parsed.length > 0) return parsed;
      return Array.isArray(book?.highlights) ? book.highlights : [];
    });
    const [newNoteText, setNewNoteText] = useState<string>("");
    const [newNotePersonalComment, setNewNotePersonalComment] = useState<string>("");
    const [selectedNoteColor, setSelectedNoteColor] = useState<
      "yellow" | "green" | "blue" | "pink"
    >("yellow");
    const [copiedHighlightId, setCopiedHighlightId] = useState<string | null>(null);
    const [showToast, setShowToast] = useState<string | null>(null);

    // Persist highlights/notes whenever updated
    useEffect(() => {
      safeSetItem(notesStorageKey, JSON.stringify(highlights ?? []));
    }, [highlights, notesStorageKey]);

    // Table of Contents & Page Jumper
    const [showTocModal, setShowTocModal] = useState<boolean>(false);
    const [tocFilter, setTocFilter] = useState<string>("");
    const [showPageJumper, setShowPageJumper] = useState<boolean>(false);
    const [jumperInput, setJumperInput] = useState<string>("");

    // PDF Original Page Comparison Modal & Inline Scanned PDF Mode State
    const [showComparePdfModal, setShowComparePdfModal] = useState<boolean>(false);
    const [comparePdfPage, setComparePdfPage] = useState<number>(1);
    const [showDiagnosticModal, setShowDiagnosticModal] = useState<boolean>(false);
    // Mặc định hiển thị văn bản số hóa (isInlinePdfMode = false) để 100% sách luôn đọc được ngay lập tức
    const [isInlinePdfMode, setIsInlinePdfMode] = useState<boolean>(false);

    // Student Study Features & Anti-Cheat Quiz State
    const [isStudentFeaturesOpen, setIsStudentFeaturesOpen] =
      useState<boolean>(false);
    const [isQuizModalOpen, setIsQuizModalOpen] = useState<boolean>(false);
    const [isReadingRulerActive, setIsReadingRulerActive] =
      useState<boolean>(false);
    const [rulerY, setRulerY] = useState<number>(180);
    const [isBionicReadingActive, setIsBionicReadingActive] =
      useState<boolean>(false);

    const readingPaneRef = useRef<HTMLDivElement>(null);
    const chatBottomRef = useRef<HTMLDivElement>(null);

    const totalPages = Math.max(
      currentBook?.chapters && currentBook.chapters.length > 0
        ? currentBook.chapters.length
        : currentBook?.pages?.length ?? 1,
      1
    );
    const currentChapter = currentBook?.chapters?.[currentPage - 1];
    const currentPageData =
      currentBook?.pages?.[currentPage - 1] || currentBook?.pages?.[0];

    // Normalized current page text with automatic OCR & capitalization fixes
    const currentPageNormalizedText = useMemo(() => {
      if (currentChapter?.blocks && currentChapter.blocks.length > 0) {
        return normalizeVietnameseText(
          currentChapter.blocks.map((b) => b.text || "").join("\n\n")
        );
      }
      const rawContent =
        currentPageData?.content ||
        currentBook.content ||
        currentBook.fullText ||
        currentBook.extractedText ||
        currentBook.originalText ||
        currentBook.description ||
        "";
      return normalizeVietnameseText(rawContent);
    }, [currentChapter, currentPageData, currentBook]);

    const pageWordCount = useMemo(() => {
      return currentPageNormalizedText
        ? currentPageNormalizedText.trim().split(/\s+/).filter(Boolean).length
        : 0;
    }, [currentPageNormalizedText]);

    const readingTimeEst = Math.max(1, Math.ceil(pageWordCount / 220));

    // Auto-generate structured 3-part summary when switching pages so Tab 1 is always ready
    useEffect(() => {
      setSummaryScope("page");
      setSummary(
        buildStructuredThreePartSummary(
          currentPageNormalizedText,
          currentBook.title,
          currentBook.author,
          currentPage,
          "page"
        )
      );
    }, [currentPage, currentPageNormalizedText, currentBook.title, currentBook.author]);

    // Dynamic smart question suggestions for Tab 2 based on currentPage
    const dynamicSuggestedQuestions = useMemo(() => {
      const pageMod = currentPage % 3;
      if (pageMod === 1) {
        return [
          `Phân tích tâm lý nhân vật trong trang ${currentPage}`,
          `Chi tiết nào quan trọng nhất ở đoạn này?`,
          `Bối cảnh không gian ở trang ${currentPage} có ý nghĩa gì?`,
        ];
      }
      if (pageMod === 2) {
        return [
          `Sự kiện nổi bật nhất ở trang ${currentPage} là gì?`,
          `Phân tích nghệ thuật miêu tả của tác giả ở đoạn này`,
          `Thông điệp nhân sinh rút ra từ trang ${currentPage}?`,
        ];
      }
      return [
        `Phân tích tâm lý nhân vật trong trang này`,
        `Chi tiết nào quan trọng nhất ở đoạn này?`,
        `Bối cảnh không gian ở đây có ý nghĩa gì?`,
      ];
    }, [currentPage]);

    const getFontClass = (f: ReaderFont) => {
      switch (f) {
        case "serif":
          return "font-literata-reading";
        case "sans":
          return "font-bevietnam-reading";
        case "lora":
          return "font-lora-reading";
        case "merriweather":
          return "font-merriweather-reading";
        case "notoserif":
          return "font-notoserif-reading";
        default:
          return "font-literata-reading";
      }
    };

    const getFontDisplayName = (f: ReaderFont) => {
      switch (f) {
        case "serif":
          return "Literata";
        case "sans":
          return "Be Vietnam";
        case "lora":
          return "Lora";
        case "merriweather":
          return "Merriweather";
        case "notoserif":
          return "Noto Serif";
        default:
          return "Literata";
      }
    };

    const handleNormalizeBookVietnamese = () => {
      setIsNormalizing(true);
      try {
        const fixed = normalizeBookPages(currentBook);
        setCurrentBook(fixed);
        triggerToast(
          "✓ Đã chuẩn hóa toàn bộ font chữ, dấu câu và lỗi OCR tiếng Việt!"
        );
      } catch (err) {
        console.error("Lỗi chuẩn hóa font tiếng Việt:", err);
        triggerToast("Không thể chuẩn hóa font, vui lòng thử lại.");
      } finally {
        setIsNormalizing(false);
      }
    };

    const handleReconvertPdfFromOriginal = async () => {
      if (isReconverting) return;
      setIsReconverting(true);
      setReconvertProgress("Đang nạp tệp PDF gốc để chuyển đổi lại...");
      try {
        const { reconvertPdfBookFromOriginal } = await import(
          "../utils/fileParser"
        );
        const updated = await reconvertPdfBookFromOriginal(
          currentBook,
          (stage) => {
            setReconvertProgress(stage);
          }
        );
        setCurrentBook(updated);
        onUpdateBook?.(updated);
        triggerToast(
          "✓ Đã chuyển đổi lại thành công từ tệp PDF gốc bằng Reflow Pipeline v2!"
        );
      } catch (err: any) {
        console.error("Lỗi chuyển đổi lại PDF:", err);
        triggerToast(err?.message || "Không thể chuyển đổi lại từ PDF gốc.");
      } finally {
        setIsReconverting(false);
        setReconvertProgress("");
      }
    };

    // Sync page changes with parent, localStorage, and auto +1 page in localStorage timer
    const handlePageChange = (newPage: number) => {
      if (newPage < 1 || newPage > totalPages) return;
      pagesVisitedRef.current.add(newPage);
      setCurrentPage(newPage);
      onUpdateBookProgress(book.id, newPage);
      setSelectionPosition(null);
      setSelectedText("");

      const now = Date.now();
      if (!isReadingRef.current || isPausedRef.current) {
        isReadingRef.current = true;
        isPausedRef.current = false;
        isManuallyPausedRef.current = false;
        isAutoPausedByVisibilityRef.current = false;
        activeStartTimeRef.current = now;
        lastTickAtRef.current = now;
        if (sessionStartMsRef.current === 0) {
          sessionStartMsRef.current = now;
        }
        hasCommittedRef.current = false;
        setIsReading(true);
        setIsPaused(false);
      }

      // Tự động +1 trang vào phiên đọc mỗi khi lật trang mà không làm mất phần lẻ mili-giây đang đếm
      const currentExactMs = computeExactElapsedMs();
      const currentExactSec = Math.floor(currentExactMs / 1000);
      setSessionPages((prevPages) => {
        const nextPages = prevPages + 1;
        sessionPagesRef.current = nextPages;
        saveReadingTimerState(
          {
            isReading: true,
            isPaused: false,
            elapsedSeconds: currentExactSec,
            accumulatedMs: currentExactMs,
            lastTickAt: lastTickAtRef.current || now,
            sessionPages: nextPages,
            bookId: book.id,
            bookTitle: book.title,
            bookAuthor: book.author,
          },
          false
        );
        return nextPages;
      });

      if (readingPaneRef.current) {
        readingPaneRef.current.scrollTo({ top: 0, behavior: "smooth" });
      }
    };

    // Keyboard navigation & Zen Focus shortcuts
    useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (
          document.activeElement?.tagName === "INPUT" ||
          document.activeElement?.tagName === "TEXTAREA"
        ) {
          return;
        }
        if (e.key === "ArrowLeft") {
          handlePageChange(currentPage - 1);
        } else if (e.key === "ArrowRight") {
          handlePageChange(currentPage + 1);
        } else if (e.key === "f" || e.key === "F") {
          if (!e.metaKey && !e.ctrlKey) {
            setIsFocusMode((prev) => !prev);
          }
        } else if (e.key === "Escape") {
          setIsFocusMode(false);
          setShowDisplayPopover(false);
        }
      };
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }, [currentPage, totalPages]);

    // Auto scroll chat to bottom
    useEffect(() => {
      if (activeSidebarTab === "chat" && chatBottomRef.current) {
        chatBottomRef.current.scrollIntoView({ behavior: "smooth" });
      }
    }, [chatMessages, activeSidebarTab]);

    // Text selection detection for Floating Selection Menu
    const handleMouseUp = () => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed) {
        setSelectionPosition(null);
        return;
      }

      const text = selection.toString().trim();
      if (text.length > 1 && text.length < 350) {
        const range = selection.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        setSelectedText(text);
        setSelectionPosition({
          x: rect.left + rect.width / 2,
          y: rect.top - 10,
        });
      } else {
        setSelectionPosition(null);
      }
    };

    // Tab 1: Summarize current page or entire chapter (With 15s AbortController timeout)
    const handleSummarizeScope = async (scope: "page" | "chapter" = "page") => {
      setIsSummarizing(true);
      setSummaryScope(scope);
      setIsSidebarOpen(true);
      setActiveSidebarTab("summary");

      const contentToSummarize =
        scope === "chapter"
          ? (currentBook?.pages ?? [])
              .slice(Math.max(0, currentPage - 2), Math.min(totalPages, currentPage + 2))
              .map((p) => p?.content ?? "")
              .join("\n\n") || currentPageNormalizedText
          : currentPageNormalizedText;

      try {
        const res = await fetchWithTimeout(
          "/api/ai/summarize",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              content: contentToSummarize,
              bookTitle: currentBook.title,
              chapterTitle:
                scope === "chapter"
                  ? `Toàn bộ chương (${currentPageData?.chapterTitle || `Trang ${currentPage}`})`
                  : currentPageData?.chapterTitle || `Trang ${currentPage}`,
              pageNumber: currentPage,
            }),
          },
          15000
        );

        const data = await res.json();
        if (res.ok && data.summary) {
          setSummary(data.summary);
        } else {
          setSummary(
            buildStructuredThreePartSummary(
              contentToSummarize,
              currentBook.title,
              currentBook.author,
              currentPage,
              scope
            )
          );
        }
      } catch {
        setSummary(
          buildStructuredThreePartSummary(
            contentToSummarize,
            currentBook.title,
            currentBook.author,
            currentPage,
            scope
          )
        );
      } finally {
        setIsSummarizing(false);
      }
    };

    // Copy summary directly to Tab 5 Notes with 1 click
    const handleCopySummaryToNotes = () => {
      const cleanSummary = summary
        .replace(/###\s*/g, "")
        .replace(/\*\*/g, "")
        .trim();
      const newNote: BookHighlight = {
        id: `note-summary-${Date.now()}`,
        pageNumber: currentPage,
        text: cleanSummary,
        note: `Bản tóm tắt ${
          summaryScope === "chapter" ? "toàn chương" : `trang ${currentPage}`
        } do Trợ lý AI tạo`,
        color: "yellow",
        createdAt: new Date().toLocaleDateString("vi-VN"),
        bookId: currentBook.id,
        bookTitle: currentBook.title,
      };
      setHighlights((prev) => [newNote, ...(prev ?? [])]);
      navigator.clipboard?.writeText(cleanSummary).catch(() => {});
      triggerToast(`✓ Đã sao chép tóm tắt Trang ${currentPage} vào Sổ tay Ghi chú!`);
    };

    // Tab 2: Ask questions with currentPageText context & offline literary fallback (15s AbortController timeout)
    const handleAskQuestion = async (customQuestion?: string) => {
      const q = (customQuestion || inputQuestion).trim();
      if (!q || isAsking) return;

      const userMsg: AIMessage = {
        id: `user-${Date.now()}`,
        role: "user",
        content: q,
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      };

      setChatMessages((prev) => [...(prev ?? []), userMsg]);
      setInputQuestion("");
      setIsAsking(true);
      setIsSidebarOpen(true);
      setActiveSidebarTab("chat");
      setSelectionPosition(null);

      try {
        const res = await fetchWithTimeout(
          "/api/ai/ask",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              question: q,
              context: currentPageNormalizedText,
              fullBookContent:
                (currentBook?.pages ?? [])
                  .map(
                    (p) =>
                      `[${p?.chapterTitle || `Trang ${p?.pageNumber ?? 1}`}]:\n${p?.content ?? ""}`
                  )
                  .join("\n\n") || currentPageNormalizedText,
              bookTitle: currentBook.title,
              history: (chatMessages ?? []).slice(-4),
            }),
          },
          15000
        );

        const data = await res.json();
        const answerText =
          res.ok && data.answer
            ? data.answer
            : buildLiteraryFallbackAnswer(
                q,
                currentPageNormalizedText,
                currentBook.title,
                currentBook.author,
                currentPage
              );

        const aiMsg: AIMessage = {
          id: `ai-${Date.now()}`,
          role: "assistant",
          content: answerText,
          timestamp: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        };
        setChatMessages((prev) => [...(prev ?? []), aiMsg]);
      } catch {
        const fallbackMsg: AIMessage = {
          id: `ai-fallback-${Date.now()}`,
          role: "assistant",
          content: buildLiteraryFallbackAnswer(
            q,
            currentPageNormalizedText,
            currentBook.title,
            currentBook.author,
            currentPage
          ),
          timestamp: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          }),
        };
        setChatMessages((prev) => [...(prev ?? []), fallbackMsg]);
      } finally {
        setIsAsking(false);
      }
    };

    // Tab 4: Quick Explain with 4 structured sections & recent lookup history (15s AbortController timeout)
    const handleQuickExplain = async (textToExplain?: string) => {
      const target = (textToExplain ?? explainInputText ?? selectedText).trim();
      if (!target) return;

      setExplainInputText(target);
      setIsExplaining(true);
      setSelectionPosition(null);
      setIsSidebarOpen(true);
      setActiveSidebarTab("explain");

      let resolvedExplanation = "";

      try {
        const res = await fetchWithTimeout(
          "/api/ai/explain",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              selectedText: target,
              contextSentence: currentPageNormalizedText.slice(0, 1500),
              bookTitle: currentBook.title,
            }),
          },
          15000
        );

        const data = await res.json();
        if (res.ok && data.explanation) {
          resolvedExplanation = data.explanation;
        } else {
          resolvedExplanation = buildStructuredExplanation(
            target,
            currentPageNormalizedText,
            currentBook.title,
            currentPage
          );
        }
      } catch {
        resolvedExplanation = buildStructuredExplanation(
          target,
          currentPageNormalizedText,
          currentBook.title,
          currentPage
        );
      } finally {
        setExplanation({
          phrase: target,
          result: resolvedExplanation,
        });

        const historyItem: ExplainHistoryItem = {
          id: `exp-${Date.now()}`,
          phrase: target,
          result: resolvedExplanation,
          pageNumber: currentPage,
          bookTitle: currentBook.title,
          timestamp: new Date().toLocaleTimeString("vi-VN", {
            hour: "2-digit",
            minute: "2-digit",
          }),
        };

        setExplainHistory((prev) => {
          const filtered = (prev ?? []).filter(
            (item) => item?.phrase?.toLowerCase() !== target.toLowerCase()
          );
          const next = [historyItem, ...filtered].slice(0, 20);
          safeSetItem(STORAGE_EXPLAIN_HISTORY_KEY, JSON.stringify(next));
          return next;
        });

        setIsExplaining(false);
      }
    };

    // Save selected text to Tab 5 Notes & Journal
    const handleSaveSelectionToNotes = (
      textToSave?: string,
      color: "yellow" | "green" | "blue" | "pink" = selectedNoteColor,
      customNote?: string
    ) => {
      const quote = (textToSave || selectedText).trim();
      if (!quote) return;

      const newHighlight: BookHighlight = {
        id: `hl-${Date.now()}`,
        pageNumber: currentPage,
        text: quote,
        note: customNote || `Ghi chú tại trang ${currentPage}`,
        color,
        createdAt: new Date().toLocaleDateString("vi-VN"),
        bookId: currentBook.id,
        bookTitle: currentBook.title,
      };
      setHighlights((prev) => [newHighlight, ...prev]);
      onSaveToJournal(quote, `Trích từ trang ${currentPage} của "${currentBook.title}"`);
      setSelectionPosition(null);
      setIsSidebarOpen(true);
      setActiveSidebarTab("notes");
      triggerToast(`✓ Đã lưu vào Sổ tay Ghi chú (Trang ${currentPage})!`);
    };

    // Export Notes Notebook (.TXT / .CSV)
    const handleExportNotes = (format: "txt" | "csv") => {
      if (highlights.length === 0) {
        triggerToast("Chưa có ghi chú nào để xuất file!");
        return;
      }

      if (format === "txt") {
        const lines = [
          `==========================================================`,
          `SỔ TAY GHI CHÚ ĐỌC SÁCH READ+`,
          `Tác phẩm: ${currentBook.title} — Tác giả: ${currentBook.author}`,
          `Ngày xuất: ${new Date().toLocaleString("vi-VN")}`,
          `==========================================================\n`,
          ...highlights.map(
            (h, idx) =>
              `#${idx + 1} [Trang ${h.pageNumber} • Ngày ${h.createdAt} • Thẻ màu: ${
                h.color || "yellow"
              }]\nTrích dẫn: "${h.text}"\nCảm nhận: ${h.note || "Không có"}\n----------------------------------------------------------`
          ),
        ];
        const blob = new Blob([lines.join("\n")], {
          type: "text/plain;charset=utf-8",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `so-tay-ghi-chu-${currentBook.id}.txt`;
        a.click();
        URL.revokeObjectURL(url);
        triggerToast("✓ Đã xuất Sổ tay Ghi chú (.TXT) thành công!");
      } else {
        const escapeCsv = (val: string) =>
          `"${String(val || "").replace(/"/g, '""')}"`;
        const rows = [
          ["STT", "Tên sách", "Trang", "Trích dẫn", "Ghi chú cá nhân", "Màu thẻ", "Ngày tạo"].join(","),
          ...highlights.map((h, idx) =>
            [
              idx + 1,
              escapeCsv(h.bookTitle || currentBook.title),
              h.pageNumber,
              escapeCsv(h.text),
              escapeCsv(h.note || ""),
              escapeCsv(h.color || "yellow"),
              escapeCsv(h.createdAt),
            ].join(",")
          ),
        ];
        const blob = new Blob(["\uFEFF" + rows.join("\n")], {
          type: "text/csv;charset=utf-8",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `so-tay-ghi-chu-${currentBook.id}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        triggerToast("✓ Đã xuất Sổ tay Ghi chú (.CSV) thành công!");
      }
    };

    const triggerToast = (msg: string) => {
      setShowToast(msg);
      setTimeout(() => setShowToast(null), 3000);
    };

    // Theme style mappings
    const themeStyles =
      {
        sepia: {
          container: "bg-[#F2ECE0] text-[#342A22]",
          toolbar: "bg-[#E9DFCE] border-[#DCCEBA] text-[#342A22]",
          card: "bg-[#E9DFCE]/80 border-[#DCCEBA]",
          sidebar: "bg-[#E9DFCE] border-[#DCCEBA] text-[#342A22]",
          input:
            "bg-[#F2ECE0] border-[#DCCEBA] text-[#342A22] placeholder-[#8C7A6A]",
          button: "bg-[#DDD0BC] hover:bg-[#D2C3AD] text-[#342A22]",
          accent: "text-amber-900",
          sheet: "bg-[#FAF5ED] border-[#E5DAC6] text-[#342A22]",
        },
        light: {
          container: "bg-[#FAF7F2] text-[#24211D]",
          toolbar: "bg-[#F3ECE2] border-[#E6DDD0] text-[#2E2822]",
          card: "bg-[#F3ECE2]/80 border-[#E6DDD0]",
          sidebar: "bg-[#F3ECE2] border-[#E6DDD0] text-[#2E2822]",
          input:
            "bg-[#FAF7F2] border-[#E0D6C6] text-[#24211D] placeholder-[#9A8D7E]",
          button: "bg-[#E8DFCF] hover:bg-[#DED2C0] text-[#2E2822]",
          accent: "text-amber-800",
          sheet: "bg-white border-[#E8E1D5] text-[#24211D]",
        },
        dark: {
          container: "bg-[#141417] text-[#E0DCD3]",
          toolbar: "bg-[#1C1C20] border-[#2B2B30] text-[#E0DCD3]",
          card: "bg-[#1C1C20] border-[#2B2B30]",
          sidebar: "bg-[#18181C] border-[#2B2B30] text-[#E0DCD3]",
          input:
            "bg-[#141417] border-[#36363E] text-[#EAE6DE] placeholder-[#787882]",
          button: "bg-[#24242A] hover:bg-[#2F2F36] text-[#EAE6DE]",
          accent: "text-amber-400",
          sheet: "bg-[#19191D] border-[#2B2B32] text-[#E0DCD3]",
        },
        nordic: {
          container: "bg-[#0E1420] text-[#DCE4EE]",
          toolbar: "bg-[#162030] border-[#223046] text-[#DCE4EE]",
          card: "bg-[#162030] border-[#223046]",
          sidebar: "bg-[#121B29] border-[#223046] text-[#DCE4EE]",
          input:
            "bg-[#0E1420] border-[#25364E] text-[#EAF0F8] placeholder-[#6E8199]",
          button: "bg-[#1C293E] hover:bg-[#25364E] text-[#EAF0F8]",
          accent: "text-sky-400",
          sheet: "bg-[#131C2C] border-[#223046] text-[#DCE4EE]",
        },
        alabaster: {
          container: "bg-[#FBF9F5] text-[#2C2A29]",
          toolbar: "bg-[#F3EFEA] border-[#E8DFD4] text-[#2C2A29]",
          card: "bg-[#F3EFEA]/80 border-[#E8DFD4]",
          sidebar: "bg-[#F3EFEA] border-[#E8DFD4] text-[#2C2A29]",
          input:
            "bg-[#FBF9F5] border-[#E8DFD4] text-[#2C2A29] placeholder-[#8F877F]",
          button: "bg-[#EAE4DB] hover:bg-[#DDD6CC] text-[#2C2A29]",
          accent: "text-amber-800",
          sheet: "bg-[#FBF9F5] border-[#E8DFD4] text-[#2C2A29]",
        },
        oled: {
          container: "bg-black text-[#E5E7EB]",
          toolbar: "bg-[#0A0A0A] border-[#1F1F1F] text-[#E5E7EB]",
          card: "bg-[#0F0F0F] border-[#1F1F1F]",
          sidebar: "bg-[#080808] border-[#1F1F1F] text-[#E5E7EB]",
          input:
            "bg-black border-[#262626] text-[#E5E7EB] placeholder-[#666666]",
          button: "bg-[#171717] hover:bg-[#262626] text-[#E5E7EB]",
          accent: "text-amber-400",
          sheet: "bg-black border-[#1F1F1F] text-[#E5E7EB]",
        },
      }[theme] || {
        container: "bg-[#FBF9F5] text-[#2C2A29]",
        toolbar: "bg-[#F3EFEA] border-[#E8DFD4] text-[#2C2A29]",
        card: "bg-[#F3EFEA]/80 border-[#E8DFD4]",
        sidebar: "bg-[#F3EFEA] border-[#E8DFD4] text-[#2C2A29]",
        input:
          "bg-[#FBF9F5] border-[#E8DFD4] text-[#2C2A29] placeholder-[#8F877F]",
        button: "bg-[#EAE4DB] hover:bg-[#DDD6CC] text-[#2C2A29]",
        accent: "text-amber-800",
        sheet: "bg-[#FBF9F5] border-[#E8DFD4] text-[#2C2A29]",
      };

    // Bionic reading text formatter
    const renderBionicText = (rawText: string) => {
      const normalized = normalizeVietnameseText(rawText);
      return normalized.split("\n").map((para, pIdx) => {
        if (!para.trim()) return <br key={pIdx} />;
        return (
          <p key={pIdx} className="mb-4">
            {para.split(" ").map((word, wIdx) => {
              if (!word) return " ";
              const mid = Math.min(
                word.length,
                Math.max(1, Math.ceil(word.length * 0.45))
              );
              return (
                <span key={wIdx} className="inline-block mr-1">
                  <strong className="font-extrabold text-amber-950 dark:text-amber-200">
                    {word.slice(0, mid)}
                  </strong>
                  <span>{word.slice(mid)}</span>
                </span>
              );
            })}
          </p>
        );
      });
    };

    const noteColorStyles: Record<
      "yellow" | "green" | "blue" | "pink" | "purple",
      { badge: string; border: string; bg: string; label: string }
    > = {
      yellow: {
        badge: "bg-amber-400",
        border: "border-l-4 border-l-amber-500 border-amber-300/60",
        bg: "bg-amber-50/70 dark:bg-amber-950/25",
        label: "Vàng",
      },
      green: {
        badge: "bg-emerald-500",
        border: "border-l-4 border-l-emerald-500 border-emerald-300/60",
        bg: "bg-emerald-50/70 dark:bg-emerald-950/25",
        label: "Xanh lá",
      },
      blue: {
        badge: "bg-sky-500",
        border: "border-l-4 border-l-sky-500 border-sky-300/60",
        bg: "bg-sky-50/70 dark:bg-sky-950/25",
        label: "Xanh dương",
      },
      pink: {
        badge: "bg-pink-500",
        border: "border-l-4 border-l-pink-500 border-pink-300/60",
        bg: "bg-pink-50/70 dark:bg-pink-950/25",
        label: "Hồng",
      },
      purple: {
        badge: "bg-purple-500",
        border: "border-l-4 border-l-purple-500 border-purple-300/60",
        bg: "bg-purple-50/70 dark:bg-purple-950/25",
        label: "Hồng",
      },
    };

    const hasSourceText = Boolean(
      (currentBook.chapters && currentBook.chapters.length > 0) ||
        (currentBook.pages && currentBook.pages.length > 0) ||
        currentBook.content ||
        currentBook.fullText ||
        currentBook.pdfUrl ||
        currentBook.pdfDataUrl ||
        currentBook.fileUrl ||
        currentBook.originalText?.trim() ||
        currentBook.extractedText?.trim()
    );

    if (!hasSourceText) {
      return (
        <div
          className={`flex flex-col min-h-[calc(100vh-4rem)] ${themeStyles.container}`}
        >
          <div
            className={`h-14 px-4 flex items-center justify-between border-b ${themeStyles.toolbar} shrink-0`}
          >
            <button
              onClick={onBackToLibrary}
              id="reader-back-to-library-btn"
              className={`p-2 rounded-lg ${themeStyles.button} transition-colors flex items-center gap-1.5 text-xs font-semibold cursor-pointer`}
              title="Quay về Thư viện"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Thư viện</span>
            </button>
            <span className="font-serif font-bold text-sm truncate max-w-xs">
              {book.title}
            </span>
            <div className="w-16" />
          </div>

          <section className="flex-1 flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shadow-xs">
              <BookOpen className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-serif font-bold text-stone-900 dark:text-stone-100">
              {book.title}
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-400">
              Chưa có bản đọc từ nguồn. Hiện chỉ có thông tin giới thiệu.
            </p>
            <button
              onClick={onBackToLibrary}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold cursor-pointer shadow-xs transition-colors"
            >
              Quay về Thư viện
            </button>
          </section>
        </div>
      );
    }

    return (
      <div
        className={`flex flex-col ${
          isFocusMode ? "fixed inset-0 z-50 h-screen" : "flex-1 min-h-0 h-full"
        } overflow-hidden ${themeStyles.container} transition-colors duration-200`}
      >
        {/* Zen Focus Mode Exit Button + Live Timer Badge */}
        {isFocusMode && (
          <div className="fixed top-4 right-5 z-50 flex items-center gap-2 animate-in fade-in slide-in-from-top-2">
            <div className="px-3 py-1.5 rounded-full bg-stone-900/90 text-white text-xs font-mono font-bold backdrop-blur-md shadow-lg border border-amber-500/30 flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  isReading && !isPaused
                    ? "bg-emerald-400 animate-pulse"
                    : isPaused
                    ? "bg-amber-400"
                    : "bg-stone-400"
                }`}
              />
              <span className="text-amber-300 tabular-nums">
                {formatReadingTimerClock(elapsedSeconds)}
              </span>
              {isReading && !isPaused ? (
                <button
                  type="button"
                  onClick={handlePauseReadingSession}
                  className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-[11px] font-sans font-semibold cursor-pointer"
                >
                  Tạm dừng
                </button>
              ) : (
                <button
                  type="button"
                  onClick={
                    isReading && isPaused
                      ? handleResumeReadingSession
                      : handleStartReadingSession
                  }
                  className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 text-[11px] font-sans font-semibold cursor-pointer"
                >
                  {isReading && isPaused ? "Tiếp tục" : "Bắt đầu"}
                </button>
              )}
            </div>
            <button
              onClick={() => setIsFocusMode(false)}
              className="px-3.5 py-1.5 rounded-full bg-stone-900/85 hover:bg-stone-950 text-white text-xs font-semibold backdrop-blur-md shadow-lg transition-all flex items-center gap-1.5 cursor-pointer border border-white/10"
              title="Thoát chế độ đọc tập trung (Phím Esc hoặc F)"
            >
              <Minimize2 className="w-3.5 h-3.5 text-amber-400" />
              <span>Thoát tập trung (Esc)</span>
            </button>
          </div>
        )}

        {/* 1. TOP TOOLBAR THU GỌN THANH LỊCH (sticky top-0 z-30 trong luồng flex-col chuẩn, không đè lên nội dung) */}
        {!isFocusMode && (
          <div
            className={`sticky top-0 z-30 border-b ${themeStyles.toolbar} shrink-0 shadow-2xs relative`}
          >
            <div className="min-h-14 py-2 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 overflow-x-auto no-scrollbar whitespace-nowrap">
              {/* NHÓM TRÁI: Thư viện + Mục lục + Điều hướng Trang */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  onClick={handleBackToLibraryWithSave}
                  id="reader-back-to-library-btn"
                  className={`px-2.5 sm:px-3 py-1.5 rounded-xl ${themeStyles.button} transition-colors flex items-center gap-1.5 text-xs font-semibold cursor-pointer shrink-0 whitespace-nowrap`}
                  title="Quay về Thư viện (Tự động lưu thời gian đọc)"
                >
                  <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                  <span>Thư viện</span>
                </button>

                <button
                  onClick={() => setShowTocModal(true)}
                  id="reader-toc-btn"
                  className={`px-2.5 sm:px-3 py-1.5 rounded-xl ${themeStyles.button} transition-colors flex items-center gap-1.5 text-xs font-semibold cursor-pointer shrink-0 whitespace-nowrap`}
                  title={`Mở mục lục sách "${book.title}" (${totalPages} phần)`}
                >
                  <ListFilter className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span>Mục lục ({totalPages})</span>
                </button>

                {/* Cụm chuyển trang: Prev | Số trang | Next */}
                <div className="flex items-center gap-1 bg-black/[0.04] dark:bg-white/[0.04] p-0.5 rounded-xl border border-black/5 dark:border-white/5 shrink-0">
                  <button
                    onClick={() => handlePageChange(currentPage - 1)}
                    disabled={currentPage <= 1}
                    id="prev-page-top-btn"
                    className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    title="Trang trước (Phím ←)"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>

                  <button
                    onClick={() => {
                      setShowPageJumper(!showPageJumper);
                      setShowDisplayPopover(false);
                      setJumperInput(String(currentPage));
                    }}
                    id="page-jumper-trigger-btn"
                    className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
                    title="Bấm để nhảy nhanh đến trang bất kỳ"
                  >
                    <span className="font-bold">{currentPage}</span>
                    <span className="opacity-50">/</span>
                    <span>{totalPages}</span>
                  </button>

                  <button
                    onClick={() => handlePageChange(currentPage + 1)}
                    disabled={currentPage >= totalPages}
                    id="next-page-top-btn"
                    className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    title="Trang sau (Phím →)"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* NHÓM GIỮA: BỘ ĐẾM THỜI GIAN ĐỌC SÁCH TRỰC TIẾP (READING SESSION TIMER UI) */}
              <div
                id="reader-live-timer-bar"
                className="flex items-center gap-1.5 sm:gap-2 px-2.5 py-1 rounded-xl bg-amber-950/90 dark:bg-stone-900 border border-amber-500/40 text-white shadow-sm shrink-0"
              >
                <div className="flex items-center gap-1.5 pr-1 border-r border-white/15">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isReading && !isPaused
                        ? "bg-emerald-400 animate-pulse"
                        : isPaused
                        ? "bg-amber-400"
                        : "bg-stone-400"
                    }`}
                  />
                  <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span
                    id="reader-timer-clock-display"
                    className="font-mono text-xs sm:text-sm font-extrabold tracking-wider text-amber-300 tabular-nums"
                  >
                    {formatReadingTimerClock(elapsedSeconds)}
                  </span>
                </div>

                {/* Các nút điều khiển Phiên đọc: Bắt đầu / Tạm dừng / Tiếp tục / Kết thúc */}
                {!isReading ? (
                  <button
                    type="button"
                    id="reader-timer-start-btn"
                    onClick={handleStartReadingSession}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                    title="Bắt đầu phiên đọc sách mới"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>Bắt đầu đọc</span>
                  </button>
                ) : (
                  <>
                    {!isPaused ? (
                      <button
                        type="button"
                        id="reader-timer-pause-btn"
                        onClick={handlePauseReadingSession}
                        className="px-2 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                        title="Tạm dừng bộ đếm thời gian đọc"
                      >
                        <Pause className="w-3 h-3 fill-current" />
                        <span className="hidden md:inline">Tạm dừng</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        id="reader-timer-resume-btn"
                        onClick={handleResumeReadingSession}
                        className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                        title="Tiếp tục đếm thời gian đọc"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Tiếp tục</span>
                      </button>
                    )}

                    <button
                      type="button"
                      id="reader-timer-finish-btn"
                      onClick={handleFinishReadingSession}
                      className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                      title="Kết thúc phiên đọc và lưu số phút thực tế vào thống kê"
                    >
                      <Square className="w-2.5 h-2.5 fill-current" />
                      <span>Kết thúc & Lưu</span>
                    </button>
                  </>
                )}

                {/* Nút Bật/Tắt Camera đồng bộ bộ đếm (tự động fallback nếu không có camera) */}
                <button
                  type="button"
                  id="reader-timer-camera-btn"
                  onClick={handleToggleCameraTracking}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer border ${
                    isCameraTracking
                      ? "bg-emerald-500/25 border-emerald-400 text-emerald-200"
                      : isCameraFallback
                      ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                      : "bg-white/10 hover:bg-white/20 border-white/15 text-stone-200"
                  }`}
                  title={
                    isCameraTracking
                      ? "Đang bật Camera xác thực phiên đọc (Bấm để tắt)"
                      : "Bật Camera đồng bộ bộ đếm đọc sách (Tự động chuyển sang bộ đếm chuẩn nếu thiết bị không có camera)"
                  }
                >
                  <Camera className="w-3 h-3 shrink-0" />
                  <span className="hidden xl:inline">
                    {isCameraTracking
                      ? "Camera: Bật"
                      : isCameraFallback
                      ? "Chế độ Chuẩn"
                      : "Camera"}
                  </span>
                </button>

                {savedSessionMinutes > 0 && (
                  <span
                    className="hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-400/30"
                    title="Tổng số phút đã lưu trong lần mở sách này"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Đã lưu +{savedSessionMinutes}p</span>
                  </span>
                )}

                {firestoreSyncStatus && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors ${
                      firestoreSyncStatus.status === "success"
                        ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                        : firestoreSyncStatus.status === "syncing"
                        ? "bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40 animate-pulse"
                        : "bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/40"
                    }`}
                    title={firestoreSyncStatus.message}
                  >
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                    <span className="max-w-[200px] sm:max-w-[260px] truncate">
                      {firestoreSyncStatus.message}
                    </span>
                  </span>
                )}
              </div>

              {/* NHÓM PHẢI: Nút "Sao chép link" + Nút "Aa Tùy chọn hiển thị" + Nút Thuật ngữ/Tóm tắt (Chỉ hiện khi đóng Sidebar AI) + Nút đóng/mở Trợ lý AI */}
              <div className="flex items-center gap-1.5 sm:gap-2 ml-auto shrink-0">
                <button
                  type="button"
                  onClick={handleCopyBookShareLink}
                  id="reader-copy-link-btn"
                  className={`px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                    linkCopied
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                      : `${themeStyles.button} border-black/10 dark:border-white/10`
                  }`}
                  title="Sao chép đường dẫn dẫn thẳng tới cuốn sách và trang đang đọc"
                >
                  {linkCopied ? (
                    <Check className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="hidden sm:inline">
                    {linkCopied ? "Đã sao chép!" : "Sao chép link"}
                  </span>
                  <span className="sm:hidden">
                    {linkCopied ? "Đã chép" : "Link"}
                  </span>
                </button>

                <button
                  onClick={() => {
                    setShowDisplayPopover((prev) => !prev);
                    setShowPageJumper(false);
                  }}
                  id="reader-display-options-btn"
                  className={`px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                    showDisplayPopover
                      ? "bg-amber-600 text-white border-amber-600 shadow-xs"
                      : `${themeStyles.button} border-black/10 dark:border-white/10`
                  }`}
                  title="Tùy chỉnh Cỡ chữ, Phông chữ, Giãn dòng, Khổ trang, Màu nền và Công cụ đọc"
                >
                  <span className="font-serif font-extrabold text-sm leading-none">
                    Aa
                  </span>
                  <span className="hidden sm:inline">Tùy chọn hiển thị</span>
                  <span className="sm:hidden">Hiển thị</span>
                  <Sliders className="w-3.5 h-3.5 opacity-75 shrink-0" />
                </button>

                {/* Ẩn 2 nút Thuật ngữ và Tóm tắt bị trùng lặp trên thanh công cụ khi bảng Trợ lý AI Đọc sách đang mở */}
                {!isSidebarOpen && (
                  <>
                    <button
                      onClick={() => {
                        setIsSidebarOpen(true);
                        setActiveSidebarTab("terms");
                      }}
                      id="reader-terminology-btn"
                      className={`hidden md:flex px-3 py-1.5 rounded-xl border text-xs font-semibold items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${themeStyles.button} border-black/10 dark:border-white/10`}
                      title="Mở bảng giải thích thuật ngữ & điển tích tác phẩm"
                    >
                      <BookA className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>Thuật ngữ</span>
                    </button>

                    <button
                      onClick={() => handleSummarizeScope("page")}
                      id="toolbar-summarize-btn"
                      disabled={isSummarizing}
                      className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-2xs transition-transform active:scale-95 cursor-pointer shrink-0 whitespace-nowrap"
                      title="Tóm tắt trang này bằng Gemini AI"
                    >
                      {isSummarizing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>Tóm tắt</span>
                    </button>
                  </>
                )}

                {/* Nút Đóng/Mở Sidebar Trợ lý AI */}
                <button
                  onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                  id="toggle-ai-sidebar-btn"
                  className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                    isSidebarOpen
                      ? "bg-amber-600 text-white shadow-2xs"
                      : `${themeStyles.button} border border-black/10 dark:border-white/10`
                  }`}
                  title={isSidebarOpen ? "Ẩn Trợ lý AI" : "Mở Trợ lý AI Đọc sách"}
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>✨ Trợ lý AI</span>
                </button>
              </div>
            </div>

            {/* Thông báo lưu phiên đọc hoặc thông báo Fallback Camera */}
            {(sessionSaveToast || cameraFallbackMessage) && (() => {
              const displayMsg = sessionSaveToast || cameraFallbackMessage || "";
              const isCloudError = displayMsg.startsWith("LỖI LƯU CLOUD");
              return (
                <div
                  className={`px-4 py-1.5 border-t text-xs font-medium flex items-center justify-between gap-2 ${
                    isCloudError
                      ? "bg-rose-950/95 text-rose-100 border-rose-500/50"
                      : "bg-emerald-950/90 text-emerald-100 border-emerald-500/30"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isCloudError ? "text-rose-400" : "text-emerald-400"
                      }`}
                    />
                    <span>{displayMsg}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSessionSaveToast(null);
                      setCameraFallbackMessage(null);
                    }}
                    className={`text-[11px] font-bold cursor-pointer ${
                      isCloudError
                        ? "text-rose-300 hover:text-white"
                        : "text-emerald-300 hover:text-white"
                    }`}
                  >
                    Đóng
                  </button>
                </div>
              );
            })()}

            {/* Khung Camera thu nhỏ (PiP) khi người dùng bật Camera trong phiên đọc */}
            {isCameraTracking && (
              <div className="fixed bottom-16 left-4 z-40 w-36 sm:w-44 rounded-2xl overflow-hidden bg-stone-950 border-2 border-emerald-500/80 shadow-2xl">
                <div className="relative aspect-video bg-black">
                  <video
                    ref={cameraVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover scale-x-[-1]"
                  />
                  <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[10px] font-bold text-emerald-300 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>{formatReadingTimerClock(elapsedSeconds)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={stopCameraStream}
                    className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/70 text-white hover:bg-rose-600 transition-colors cursor-pointer"
                    title="Tắt Camera"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}

            {/* POPOVER NHẢY TRANG (Đặt ngoài khối overflow-x-auto để không bị cắt) */}
            {showPageJumper && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowPageJumper(false)}
                />
                <div className="absolute top-full mt-2 left-28 sm:left-48 w-52 p-3 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-150">
                  <p className="text-[11px] font-semibold text-stone-700 dark:text-stone-300 mb-2">
                    Nhảy đến trang (1 - {totalPages}):
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const pageNum = parseInt(jumperInput, 10);
                      if (
                        !isNaN(pageNum) &&
                        pageNum >= 1 &&
                        pageNum <= totalPages
                      ) {
                        handlePageChange(pageNum);
                        setShowPageJumper(false);
                      }
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      type="number"
                      min={1}
                      max={totalPages}
                      value={jumperInput}
                      onChange={(e) => setJumperInput(e.target.value)}
                      autoFocus
                      className="w-full px-2 py-1 text-xs rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100 text-center font-bold"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-500 cursor-pointer"
                    >
                      Đi
                    </button>
                  </form>
                </div>
              </>
            )}

            {/* POPOVER "Aa TÙY CHỌN HIỂN THỊ" (Đặt ngoài khối overflow-x-auto để không bị cắt trên mobile & desktop) */}
            {showDisplayPopover && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowDisplayPopover(false)}
                />
                <div className="absolute right-3 sm:right-6 top-full mt-2 w-80 sm:w-96 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 shadow-2xl p-4 z-50 text-xs animate-in fade-in zoom-in-95 duration-150 space-y-4 text-stone-800 dark:text-stone-100">
                  <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-800 pb-2.5">
                    <span className="font-bold text-xs uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                      <Type className="w-3.5 h-3.5" />
                      <span>Tùy chọn hiển thị trang sách</span>
                    </span>
                    <button
                      onClick={() => setShowDisplayPopover(false)}
                      className="p-1 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-400 hover:text-stone-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* 1. Cỡ chữ (A- 18 A+) */}
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-semibold text-stone-600 dark:text-stone-300">
                      Cỡ chữ đọc sách
                    </span>
                    <div className="flex items-center rounded-xl overflow-hidden border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800">
                      <button
                        onClick={() =>
                          setFontSize((prev) => Math.max(14, prev - 2))
                        }
                        className="px-3 py-1.5 font-bold hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
                        title="Giảm cỡ chữ"
                      >
                        A-
                      </button>
                      <span className="px-3 py-1.5 font-mono font-bold text-amber-700 dark:text-amber-400 border-x border-stone-200 dark:border-stone-700">
                        {fontSize}
                      </span>
                      <button
                        onClick={() =>
                          setFontSize((prev) => Math.min(28, prev + 2))
                        }
                        className="px-3 py-1.5 font-bold hover:bg-stone-200 dark:hover:bg-stone-700 cursor-pointer"
                        title="Tăng cỡ chữ"
                      >
                        A+
                      </button>
                    </div>
                  </div>

                  {/* 2. Phông chữ (Literata / Be Vietnam / Lora / Merriweather / Noto Serif) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-stone-600 dark:text-stone-300">
                        Phông chữ ({getFontDisplayName(font)})
                      </span>
                      <button
                        onClick={() => {
                          setShowDisplayPopover(false);
                          setShowTypographyModal(true);
                        }}
                        className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                      >
                        Nâng cao & Chuẩn hóa NFC →
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: "serif", label: "Literata" },
                          { id: "sans", label: "Be Vietnam" },
                          { id: "lora", label: "Lora" },
                          { id: "merriweather", label: "Merriweather" },
                          { id: "notoserif", label: "Noto Serif" },
                        ] as { id: ReaderFont; label: string }[]
                      ).map((fItem) => (
                        <button
                          key={fItem.id}
                          onClick={() => setFont(fItem.id)}
                          className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer truncate ${
                            font === fItem.id
                              ? "bg-amber-600 text-white border-amber-600 shadow-2xs"
                              : "border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800"
                          }`}
                        >
                          {fItem.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 3. Giãn dòng (1.85) & Khổ trang (Khổ chuẩn / Khổ rộng) */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <span className="text-[11px] font-semibold text-stone-500 dark:text-stone-400 block">
                        Giãn dòng ({lineHeight})
                      </span>
                      <div className="flex rounded-xl border border-stone-200 dark:border-stone-700 p-0.5 bg-stone-50 dark:bg-stone-800">
                        {[1.7, 1.85, 2.05].map((lh) => (
                          <button
                            key={lh}
                            onClick={() => setLineHeight(lh)}
                            className={`flex-1 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                              lineHeight === lh
                                ? "bg-amber-600 text-white"
                                : "hover:bg-stone-200/60 dark:hover:bg-stone-700"
                            }`}
                          >
                            {lh}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[11px] font-semibold text-stone-500 dark:text-stone-400 block">
                        Khổ trang đọc
                      </span>
                      <div className="flex rounded-xl border border-stone-200 dark:border-stone-700 p-0.5 bg-stone-50 dark:bg-stone-800">
                        <button
                          onClick={() => setPageWidth("standard")}
                          className={`flex-1 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                            pageWidth === "standard"
                              ? "bg-amber-600 text-white"
                              : "hover:bg-stone-200/60 dark:hover:bg-stone-700"
                          }`}
                        >
                          Khổ chuẩn
                        </button>
                        <button
                          onClick={() => setPageWidth("wide")}
                          className={`flex-1 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                            pageWidth === "wide"
                              ? "bg-amber-600 text-white"
                              : "hover:bg-stone-200/60 dark:hover:bg-stone-700"
                          }`}
                        >
                          Khổ rộng
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 4. 5 Nút màu nền đọc sách */}
                  <div className="space-y-1.5">
                    <span className="font-semibold text-stone-600 dark:text-stone-300 block">
                      Màu nền trang giấy (5 chế độ dịu mắt)
                    </span>
                    <div className="grid grid-cols-5 gap-2">
                      <button
                        onClick={() => setTheme("sepia")}
                        className={`h-9 rounded-xl bg-[#F2ECE0] border text-[#342A22] flex items-center justify-center gap-1 text-[11px] font-bold cursor-pointer ${
                          theme === "sepia"
                            ? "ring-2 ring-amber-600 border-amber-600"
                            : "border-amber-900/20 opacity-80 hover:opacity-100"
                        }`}
                        title="Giấy ấm Sepia"
                      >
                        <Coffee className="w-3.5 h-3.5 text-amber-900" />
                      </button>

                      <button
                        onClick={() => setTheme("light")}
                        className={`h-9 rounded-xl bg-[#FAF7F2] border text-[#24211D] flex items-center justify-center gap-1 text-[11px] font-bold cursor-pointer ${
                          theme === "light"
                            ? "ring-2 ring-amber-600 border-amber-600"
                            : "border-stone-300 opacity-80 hover:opacity-100"
                        }`}
                        title="Giấy kem Sáng"
                      >
                        <Sun className="w-3.5 h-3.5 text-amber-600" />
                      </button>

                      <button
                        onClick={() => setTheme("alabaster")}
                        className={`h-9 rounded-xl bg-[#FBF9F5] border text-[#2C2A29] flex items-center justify-center gap-1 text-[11px] font-bold cursor-pointer ${
                          theme === "alabaster"
                            ? "ring-2 ring-amber-600 border-amber-600"
                            : "border-stone-300 opacity-80 hover:opacity-100"
                        }`}
                        title="Trắng ngà Alabaster"
                      >
                        <span className="text-[10px]">Kem</span>
                      </button>

                      <button
                        onClick={() => setTheme("dark")}
                        className={`h-9 rounded-xl bg-[#141417] border text-[#E0DCD3] flex items-center justify-center gap-1 text-[11px] font-bold cursor-pointer ${
                          theme === "dark"
                            ? "ring-2 ring-amber-500 border-amber-500"
                            : "border-stone-700 opacity-80 hover:opacity-100"
                        }`}
                        title="Than nhung Ban đêm"
                      >
                        <Moon className="w-3.5 h-3.5 text-amber-300" />
                      </button>

                      <button
                        onClick={() => setTheme("nordic")}
                        className={`h-9 rounded-xl bg-[#0E1420] border text-[#DCE4EE] flex items-center justify-center gap-1 text-[11px] font-bold cursor-pointer ${
                          theme === "nordic"
                            ? "ring-2 ring-sky-400 border-sky-400"
                            : "border-slate-700 opacity-80 hover:opacity-100"
                        }`}
                        title="Chàm đêm Bắc Âu"
                      >
                        <span className="text-sky-300">❄</span>
                      </button>
                    </div>
                  </div>

                  {/* 5. Công cụ Học tập & Kiểm thử */}
                  <div className="pt-2 border-t border-stone-200 dark:border-stone-800 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400 block mb-1">
                      Công cụ học tập & Kiểm thử
                    </span>

                    <button
                      onClick={() => {
                        setIsFocusMode((prev) => !prev);
                        setShowDisplayPopover(false);
                      }}
                      className="w-full px-3 py-2 rounded-xl text-left flex items-center justify-between hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <Maximize2 className="w-3.5 h-3.5 text-amber-600" />
                        <span>Chế độ Tập trung (Toàn màn hình)</span>
                      </span>
                      <span className="text-[10px] opacity-60 font-mono">
                        Phím F
                      </span>
                    </button>

                    <button
                      onClick={() => {
                        setIsStudentFeaturesOpen((prev) => !prev);
                        setShowDisplayPopover(false);
                      }}
                      className="w-full px-3 py-2 rounded-xl text-left flex items-center justify-between hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <GraduationCap className="w-3.5 h-3.5 text-amber-600" />
                        <span>Thước đọc & Bionic Reading</span>
                      </span>
                      {isStudentFeaturesOpen && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                          Đang bật
                        </span>
                      )}
                    </button>

                    <button
                      onClick={() => {
                        setShowDisplayPopover(false);
                        setIsQuizModalOpen(true);
                      }}
                      id="reader-open-quiz-btn"
                      className="w-full px-3 py-2 rounded-xl text-left flex items-center justify-between hover:bg-stone-100 dark:hover:bg-stone-800 text-rose-700 dark:text-rose-400 font-semibold transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>Kiểm thử kiến thức (Test sách)</span>
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60">
                        Quiz AI
                      </span>
                    </button>

                    {Boolean(
                      currentBook.originalFileKey ||
                        currentBook.fileType === "pdf" ||
                        currentBook.sourceType === "uploaded_pdf" ||
                        currentBook.fileUrl
                    ) && (
                      <>
                        <button
                          onClick={() => {
                            setIsInlinePdfMode((prev) => !prev);
                            setShowDisplayPopover(false);
                          }}
                          className="w-full px-3 py-2 rounded-xl text-left flex items-center justify-between hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2 font-medium">
                            <BookOpen className="w-3.5 h-3.5 text-amber-600" />
                            <span>
                              {isInlinePdfMode
                                ? "Chuyển về Văn bản số (Reflow)"
                                : "Đọc trang PDF Scan gốc"}
                            </span>
                          </span>
                        </button>

                        {!isInlinePdfMode && (
                          <button
                            onClick={() => {
                              const targetPage =
                                currentChapter?.sourcePageStart ||
                                currentChapter?.blocks?.[0]?.sourcePage ||
                                currentPage;
                              setComparePdfPage(targetPage);
                              setShowComparePdfModal(true);
                              setShowDisplayPopover(false);
                            }}
                            className="w-full px-3 py-2 rounded-xl text-left flex items-center gap-2 hover:bg-stone-100 dark:hover:bg-stone-800 font-medium transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 text-amber-600" />
                            <span>Xem trang gốc PDF đối chiếu</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* 2. MAIN READING CONTAINER (SPLIT: CENTERED BOOK PAGE ON LEFT, 5-TAB AI ASSISTANT ON RIGHT / MOBILE BOTTOM SHEET) */}
        <div className="flex-1 flex overflow-hidden relative">
          {isInlinePdfMode ? (
            <div className="flex-1 h-full overflow-hidden">
              <OriginalPdfReader
                book={currentBook}
                initialPage={currentPage}
                onUpdateBookProgress={(bookId, newPage) => {
                  onUpdateBookProgress(bookId, newPage);
                  if (newPage !== currentPage) {
                    setCurrentPage(newPage);
                    pagesVisitedRef.current.add(newPage);
                    const currentExactMs = computeExactElapsedMs();
                    const currentExactSec = Math.floor(currentExactMs / 1000);
                    setSessionPages((prev) => {
                      const nextPages = prev + 1;
                      sessionPagesRef.current = nextPages;
                      saveReadingTimerState(
                        {
                          isReading: isReadingRef.current,
                          isPaused: isPausedRef.current,
                          elapsedSeconds: currentExactSec,
                          accumulatedMs: currentExactMs,
                          lastTickAt:
                            isReadingRef.current && !isPausedRef.current
                              ? Date.now()
                              : null,
                          sessionPages: nextPages,
                          bookId: book.id,
                          bookTitle: book.title,
                          bookAuthor: book.author,
                        },
                        false
                      );
                      return nextPages;
                    });
                  }
                }}
                onSaveToJournal={onSaveToJournal}
                isAiConfigured={isAiConfigured}
                theme={theme}
              />
            </div>
          ) : (
            /* VÙNG CUỘN TRANG SÁCH BÊN TRÁI: flex-1 overflow-y-auto px-4 sm:px-8 pt-6 sm:pt-8 pb-24 */
            <div
              ref={readingPaneRef}
              onMouseUp={handleMouseUp}
              onTouchEnd={handleMouseUp}
              onMouseMove={(e) => {
                if (isReadingRulerActive && readingPaneRef.current) {
                  const rect = readingPaneRef.current.getBoundingClientRect();
                  setRulerY(
                    e.clientY - rect.top + readingPaneRef.current.scrollTop - 40
                  );
                }
              }}
              className="flex-1 overflow-y-auto px-4 sm:px-8 pt-6 sm:pt-8 pb-24 select-text relative"
            >
              {/* FLOATING TEXT SELECTION TOOLBAR: ✨ Giải nghĩa AI | 💡 Hỏi AI đoạn này | 📝 Lưu vào Ghi chú */}
              {selectionPosition && selectedText && (
                <div
                  style={{
                    position: "fixed",
                    left: `${Math.min(
                      Math.max(selectionPosition.x - 165, 12),
                      window.innerWidth - 350
                    )}px`,
                    top: `${Math.max(selectionPosition.y - 48, 64)}px`,
                  }}
                  className="z-50 flex items-center gap-1.5 p-1.5 rounded-2xl bg-stone-900/95 backdrop-blur-md text-white shadow-2xl border border-stone-700 text-xs animate-in fade-in zoom-in-95 duration-150"
                >
                  <button
                    onClick={() => handleQuickExplain(selectedText)}
                    id="floating-ai-explain-btn"
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer transition-colors"
                  >
                    <span>✨ Giải nghĩa AI</span>
                  </button>

                  <button
                    onClick={() =>
                      handleAskQuestion(
                        `Hãy phân tích ý nghĩa của đoạn trích này ở trang ${currentPage}: "${selectedText}"`
                      )
                    }
                    id="floating-ask-ai-btn"
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-amber-200 font-semibold cursor-pointer transition-colors"
                  >
                    <span>💡 Hỏi AI đoạn này</span>
                  </button>

                  <button
                    onClick={() => handleSaveSelectionToNotes(selectedText)}
                    id="floating-save-note-btn"
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-emerald-300 font-semibold cursor-pointer transition-colors"
                  >
                    <span>📝 Lưu vào Ghi chú</span>
                  </button>
                </div>
              )}

              {/* KHUNG GIẤY ĐỌC SÁCH CĂN GIỮA TRÊN MÁY TÍNH & ĐIỆN THOẠI: mx-auto max-w-3xl w-full */}
              <div
                className={`${
                  pageWidth === "wide" ? "max-w-4xl" : "max-w-3xl"
                } mx-auto w-full space-y-6 pb-20 transition-all duration-300`}
              >
                {isStudentFeaturesOpen && (
                  <StudentReadingFeatures
                    book={book}
                    currentPage={currentPage}
                    totalPages={totalPages}
                    onPageChange={handlePageChange}
                    onOpenQuiz={() => setIsQuizModalOpen(true)}
                    isReadingRulerActive={isReadingRulerActive}
                    onToggleReadingRuler={() =>
                      setIsReadingRulerActive(!isReadingRulerActive)
                    }
                    isBionicReadingActive={isBionicReadingActive}
                    onToggleBionicReading={() =>
                      setIsBionicReadingActive(!isBionicReadingActive)
                    }
                  />
                )}

                {/* KHỐI CHI TIẾT SÁCH THƯ VIỆN TRƯỜNG: CHỈ HIỆN TRÊN TRANG 1 (currentPage === 1) VÀ CÓ NÚT THU GỌN */}
                {currentBook.isLibraryBook && currentPage === 1 && (
                  <div className="p-4 sm:p-6 rounded-3xl bg-white dark:bg-[#0F172A] border border-emerald-200/80 dark:border-slate-800 shadow-sm space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300/80 dark:border-amber-800 text-xs font-bold">
                          <Library className="w-3.5 h-3.5" />
                          <span>Mượn từ thư viện trường</span>
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-[#1E5E3A] dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60 text-xs font-semibold">
                          {currentBook.category}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setIsBookIntroCollapsed((prev) => !prev)
                        }
                        className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer shrink-0 transition-colors"
                      >
                        {isBookIntroCollapsed
                          ? "Hiện thông tin bìa"
                          : "Thu gọn bìa"}
                      </button>
                    </div>

                    {!isBookIntroCollapsed && (
                      <div className="flex flex-col sm:flex-row gap-4 sm:gap-5 items-start pt-1">
                        <div className="w-24 sm:w-28 aspect-[3/4] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0 shadow-md relative mx-auto sm:mx-0">
                          <img
                            src={currentBook.coverUrl}
                            alt={currentBook.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>

                        <div className="flex-1 space-y-2.5 min-w-0 w-full">
                          <h2 className="font-serif font-bold text-lg sm:text-xl text-slate-900 dark:text-white leading-snug">
                            {normalizeVietnameseText(currentBook.title)}
                          </h2>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            Tác giả:{" "}
                            <strong className="font-semibold">
                              {currentBook.author}
                            </strong>
                          </p>

                          <div
                            className={`p-3 rounded-2xl border flex items-start gap-2.5 ${
                              currentBook.status === "BORROWED" &&
                              currentBook.borrowerName
                                ? "bg-amber-50/90 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200"
                                : "bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-[#1E5E3A] dark:text-emerald-200"
                            }`}
                          >
                            {currentBook.status === "BORROWED" &&
                            currentBook.borrowerName ? (
                              <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                            ) : (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                            )}
                            <div className="space-y-1 text-xs">
                              <div className="font-bold leading-snug">
                                {getLibraryBorrowStatusText(currentBook)}
                              </div>
                              {currentBook.status === "BORROWED" &&
                                currentBook.borrowerName && (
                                  <div className="text-[11px] opacity-85">
                                    Ngày mượn:{" "}
                                    {formatDateDDMMYYYY(currentBook.borrowedAt)}{" "}
                                    • Hạn trả:{" "}
                                    {formatDateDDMMYYYY(currentBook.dueDate)}{" "}
                                    (Còn{" "}
                                    {calculateRemainingBorrowDays(
                                      currentBook.dueDate
                                    )}{" "}
                                    ngày)
                                  </div>
                                )}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TĂNG KHOẢNG ĐỆM TRÊN VÀ DƯỚI CỦA TRANG SÁCH: pt-10 pb-14 px-8 sm:px-14 shadow-sm rounded-2xl */}
                <div
                  className={`pt-10 pb-14 px-6 sm:px-14 shadow-sm rounded-2xl border ${themeStyles.sheet} book-page-elevation transition-all relative overflow-hidden`}
                >
                  {/* Ribbon Bookmark aesthetic */}
                  <div className="absolute -top-1.5 right-8 w-6 h-10 bg-amber-700/80 dark:bg-amber-600/80 rounded-b-sm shadow-sm hidden sm:block pointer-events-none" />

                  {/* Reading Ruler Guide when active */}
                  {isReadingRulerActive && (
                    <div
                      style={{ top: `${Math.max(120, rulerY)}px` }}
                      className="absolute left-0 right-0 h-10 bg-amber-400/25 dark:bg-amber-300/20 border-y-2 border-amber-500/50 pointer-events-none transition-all duration-75 z-20 shadow-xs"
                    />
                  )}

                  {/* Article containing normalized & OCR-corrected Vietnamese text */}
                  <article className="space-y-6">
                    {currentPage === 1 ? (
                      <div className="text-center pb-6 border-b border-black/10 dark:border-white/10 space-y-2">
                        <h1 className="font-serif font-bold text-2xl sm:text-3xl tracking-tight leading-snug text-stone-900 dark:text-stone-100">
                          {normalizeVietnameseText(book.title)}
                        </h1>
                        <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
                          Tác giả:{" "}
                          <span className="font-semibold text-stone-700 dark:text-stone-200">
                            {book.author}
                          </span>
                        </p>
                        <div className="flex items-center justify-center gap-2 text-xs opacity-75 pt-1 font-medium flex-wrap">
                          <span className="px-2.5 py-0.5 rounded-full bg-black/5 dark:bg-white/10">
                            {pageWordCount.toLocaleString("vi-VN")} từ trang này
                          </span>
                          <span>•</span>
                          <span className="px-2.5 py-0.5 rounded-full bg-black/5 dark:bg-white/10">
                            {totalPages} trang
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between pb-4 border-b border-black/10 dark:border-white/10 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-amber-600 shrink-0" />
                          <span className="font-bold text-stone-900 dark:text-stone-100 uppercase tracking-wide">
                            {normalizeVietnameseText(
                              currentPageData?.chapterTitle ||
                                `Trang ${currentPage}`
                            )}
                          </span>
                        </div>
                        <span className="font-medium text-stone-500 dark:text-stone-400">
                          Trang {currentPage} / {totalPages} • {pageWordCount} từ
                        </span>
                      </div>
                    )}

                    {/* Page Content Canvas */}
                    {currentChapter &&
                    currentChapter.blocks &&
                    currentChapter.blocks.length > 0 ? (
                      <div
                        style={{
                          lineHeight,
                          fontSize: `${fontSize}px`,
                        }}
                        className={`${getFontClass(font)} ${
                          textAlign === "justify"
                            ? "reading-justify"
                            : "text-left"
                        } ${
                          isIndentActive ? "reading-indent" : ""
                        } vietnamese-typeset text-stone-900 dark:text-stone-100 transition-all duration-150 space-y-4`}
                      >
                        {currentChapter.blocks.map((block) => {
                          const rawBlockText = (block.text || "").trim();
                          const normalizedBlockText = normalizeVietnameseText(
                            rawBlockText
                          );
                          const blockImgSrc = block.imageUrl || block.assetKey;

                          if (
                            block.type !== "image" &&
                            !normalizedBlockText &&
                            !blockImgSrc
                          ) {
                            return null;
                          }

                          return (
                            <div key={block.id} className="relative group">
                              {block.type === "image" &&
                                (block.imageUrl || block.assetKey) && (
                                  <img
                                    src={block.imageUrl || block.assetKey}
                                    alt={`Trang ${block.sourcePage}`}
                                    className="mx-auto max-h-[75vh] w-auto rounded-lg shadow-md object-contain my-4"
                                    loading="lazy"
                                  />
                                )}
                              {block.type === "heading" && normalizedBlockText && (
                                <h2
                                  style={{
                                    whiteSpace: "normal",
                                    wordBreak: "normal",
                                    overflowWrap: "break-word",
                                  }}
                                  className="font-serif font-bold text-xl sm:text-2xl mt-4 mb-2 text-amber-950 dark:text-amber-200"
                                >
                                  {normalizedBlockText}
                                </h2>
                              )}
                              {block.type === "verse" && normalizedBlockText && (
                                <div
                                  style={{
                                    whiteSpace: "pre-wrap",
                                    wordBreak: "normal",
                                    overflowWrap: "break-word",
                                  }}
                                  className="font-serif italic pl-6 my-5 py-1 border-l-2 border-amber-400 dark:border-amber-600 text-stone-800 dark:text-stone-200"
                                >
                                  {normalizedBlockText}
                                </div>
                              )}
                              {block.type === "list" && normalizedBlockText && (
                                <div
                                  style={{
                                    whiteSpace: "normal",
                                    wordBreak: "normal",
                                    overflowWrap: "break-word",
                                  }}
                                  className="font-serif pl-3 my-2 text-stone-800 dark:text-stone-200"
                                >
                                  • {normalizedBlockText}
                                </div>
                              )}
                              {block.type === "table" && normalizedBlockText && (
                                <div className="overflow-x-auto my-3 p-3 rounded-xl bg-black/5 dark:bg-white/5 font-mono text-xs">
                                  {normalizedBlockText}
                                </div>
                              )}
                              {block.type === "paragraph" && normalizedBlockText && (
                                <p
                                  style={{
                                    whiteSpace: "normal",
                                    wordBreak: "normal",
                                    overflowWrap: "break-word",
                                  }}
                                  className="mb-4 leading-relaxed"
                                >
                                  {isBionicReadingActive
                                    ? renderBionicText(normalizedBlockText)
                                    : normalizedBlockText}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div
                        style={{
                          whiteSpace: "pre-wrap",
                          wordBreak: "normal",
                          overflowWrap: "break-word",
                          lineHeight,
                          fontSize: `${fontSize}px`,
                        }}
                        className={`${getFontClass(font)} ${
                          textAlign === "justify"
                            ? "reading-justify"
                            : "text-left"
                        } ${
                          isIndentActive ? "reading-indent" : ""
                        } vietnamese-typeset text-stone-900 dark:text-stone-100 transition-all duration-150 space-y-4`}
                      >
                        {(currentPageData?.pageImages &&
                          currentPageData.pageImages.length > 0
                          ? currentPageData.pageImages
                          : currentPageData?.imageUrl
                          ? [currentPageData.imageUrl]
                          : []
                        ).map((imgSrc, imgIdx) => (
                          <img
                            key={imgIdx}
                            src={imgSrc}
                            alt={`Trang ${currentPage}`}
                            className="mx-auto max-h-[75vh] w-auto rounded-lg shadow-md object-contain my-4"
                            loading="lazy"
                          />
                        ))}
                        {(() => {
                          const cleanedPageText = currentPageNormalizedText.trim();
                          if (!cleanedPageText) return null;
                          return isBionicReadingActive
                            ? renderBionicText(cleanedPageText)
                            : cleanedPageText;
                        })()}
                      </div>
                    )}
                  </article>
                </div>

                {/* Bottom Page Navigation Buttons */}
                <div className="pt-6 flex items-center justify-between gap-4">
                  <button
                    onClick={() => handlePageChange(currentPage - 1)}
                    disabled={currentPage <= 1}
                    id="prev-page-bottom-btn"
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl ${themeStyles.button} font-semibold text-xs sm:text-sm disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors shadow-xs`}
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Trang trước</span>
                  </button>

                  <div className="flex flex-col items-center">
                    <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                      Trang {currentPage} trên tổng số {totalPages}
                    </span>
                    <span className="text-[11px] text-stone-500 dark:text-stone-400">
                      {pageWordCount} từ • ước tính {readingTimeEst} phút đọc
                    </span>
                  </div>

                  <button
                    onClick={() => handlePageChange(currentPage + 1)}
                    disabled={currentPage >= totalPages}
                    id="next-page-bottom-btn"
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-xl ${themeStyles.button} font-semibold text-xs sm:text-sm disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors shadow-xs`}
                  >
                    <span>Trang sau</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* NÚT TRÒN NỔI (FLOATING ACTION BUTTON ✨ AI) Ở GÓC DƯỚI BÊN PHẢI ĐIỆN THOẠI KHI BẢNG AI ĐANG ĐÓNG */}
          {!isFocusMode && !isSidebarOpen && (
            <button
              type="button"
              onClick={() => setIsSidebarOpen(true)}
              id="mobile-floating-ai-btn"
              className="lg:hidden fixed bottom-20 right-4 z-30 flex items-center gap-1.5 px-4 py-3 rounded-full bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-2xl border border-amber-300/40 active:scale-95 transition-all cursor-pointer"
              title="Mở Trợ lý AI Đọc sách"
            >
              <Sparkles className="w-4 h-4" />
              <span>✨ AI</span>
            </button>
          )}

          {/* LỚP NỀN MỜ TRÊN ĐIỆN THOẠI KHI BẢNG TRỢ LÝ AI MỞ DẠNG BOTTOM SHEET */}
          {!isFocusMode && isSidebarOpen && (
            <div
              onClick={() => setIsSidebarOpen(false)}
              className="fixed inset-0 bg-black/40 z-40 lg:hidden backdrop-blur-[1px] animate-in fade-in duration-200"
              aria-hidden="true"
            />
          )}

          {/* RIGHT / BOTTOM SHEET: BẢNG "TRỢ LÝ AI ĐỌC SÁCH" (5 TAB CHỨC NĂNG)
              - Trên điện thoại (< 1024px): fixed inset-x-0 bottom-0 z-50 max-h-[80vh] rounded-t-3xl shadow-2xl
              - Trên máy tính (>= 1024px): lg:static lg:w-[380px] lg:border-l */}
          {!isFocusMode && isSidebarOpen && (
            <aside
              className={`flex flex-col shrink-0 transition-all duration-300 ease-in-out ${themeStyles.sidebar} fixed inset-x-0 bottom-0 z-50 max-h-[80vh] h-[78vh] rounded-t-3xl shadow-2xl border-t border-black/15 dark:border-white/15 lg:static lg:z-20 lg:w-[380px] lg:max-h-none lg:h-auto lg:rounded-none lg:shadow-none lg:border-t-0 lg:border-l`}
            >
              {/* Thanh ngang nhỏ kéo ở trên cùng cho Bottom Sheet trên điện thoại */}
              <div
                onClick={() => setIsSidebarOpen(false)}
                className="lg:hidden pt-2.5 pb-1 flex flex-col items-center justify-center cursor-pointer shrink-0"
                title="Chạm để đóng bảng Trợ lý AI"
              >
                <div className="w-12 h-1.5 rounded-full bg-stone-400/60 dark:bg-stone-600" />
              </div>

              {/* Header của Trợ lý AI */}
              <div className="px-4 py-3 border-b border-black/10 dark:border-white/10 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-amber-600 text-white flex items-center justify-center shadow-xs shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-serif font-bold text-sm leading-tight truncate">
                      Trợ lý AI Đọc sách
                    </h3>
                    <p className="text-[11px] opacity-75 font-medium mt-0.5 truncate">
                      Gemini 2.5 Flash • Đồng hành cùng trang {currentPage}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsSidebarOpen(false)}
                  id="close-ai-sidebar-btn"
                  className="px-3 py-1.5 rounded-xl bg-black/10 dark:bg-white/10 hover:bg-rose-600 hover:text-white text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                  title="Đóng bảng Trợ lý AI"
                >
                  <X className="w-4 h-4" />
                  <span>Đóng</span>
                </button>
              </div>

            {/* Thanh chọn 5 Tab vừa khít chiều rộng, không bị tràn hay khuất chữ */}
            <div className="grid grid-cols-5 border-b border-black/10 dark:border-white/10 text-[11px] font-semibold bg-black/[0.04] dark:bg-white/[0.04] shrink-0 overflow-x-auto scrollbar-none">
              <button
                onClick={() => setActiveSidebarTab("summary")}
                id="sidebar-tab-summary"
                className={`py-2.5 px-1 flex flex-col sm:flex-row items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeSidebarTab === "summary"
                    ? "border-amber-600 text-amber-800 dark:text-amber-400 font-bold bg-white/50 dark:bg-black/20"
                    : "border-transparent opacity-70 hover:opacity-100"
                }`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span>Tóm tắt</span>
              </button>

              <button
                onClick={() => setActiveSidebarTab("chat")}
                id="sidebar-tab-chat"
                className={`py-2.5 px-1 flex flex-col sm:flex-row items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeSidebarTab === "chat"
                    ? "border-amber-600 text-amber-800 dark:text-amber-400 font-bold bg-white/50 dark:bg-black/20"
                    : "border-transparent opacity-70 hover:opacity-100"
                }`}
              >
                <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                <span>Hỏi đáp</span>
              </button>

              <button
                onClick={() => setActiveSidebarTab("terms")}
                id="sidebar-tab-terms"
                className={`py-2.5 px-1 flex flex-col sm:flex-row items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeSidebarTab === "terms"
                    ? "border-amber-600 text-amber-800 dark:text-amber-400 font-bold bg-white/50 dark:bg-black/20"
                    : "border-transparent opacity-70 hover:opacity-100"
                }`}
              >
                <BookA className="w-3.5 h-3.5 shrink-0" />
                <span>Thuật ngữ</span>
              </button>

              <button
                onClick={() => setActiveSidebarTab("explain")}
                id="sidebar-tab-explain"
                className={`py-2.5 px-1 flex flex-col sm:flex-row items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeSidebarTab === "explain"
                    ? "border-amber-600 text-amber-800 dark:text-amber-400 font-bold bg-white/50 dark:bg-black/20"
                    : "border-transparent opacity-70 hover:opacity-100"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Giải nghĩa</span>
              </button>

              <button
                onClick={() => setActiveSidebarTab("notes")}
                id="sidebar-tab-notes"
                className={`py-2.5 px-1 flex flex-col sm:flex-row items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeSidebarTab === "notes"
                    ? "border-amber-600 text-amber-800 dark:text-amber-400 font-bold bg-white/50 dark:bg-black/20"
                    : "border-transparent opacity-70 hover:opacity-100"
                }`}
              >
                <Bookmark className="w-3.5 h-3.5 shrink-0" />
                <span>Ghi chú</span>
              </button>
            </div>

            {/* ==============================================================
                TAB 1: TÓM TẮT (Tóm tắt thông minh theo Trang & Chương)
               ============================================================== */}
            {activeSidebarTab === "summary" && (
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <div className={`p-3.5 rounded-2xl border ${themeStyles.card} space-y-3`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-amber-600" />
                      <span className="font-bold text-xs uppercase tracking-wider">
                        Tóm tắt thông minh • Trang {currentPage}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                      3 phần cốt lõi
                    </span>
                  </div>

                  {/* 2 Nút Tóm tắt nhanh trang này & Tóm tắt toàn bộ chương */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => handleSummarizeScope("page")}
                      disabled={isSummarizing}
                      className={`py-2 px-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        summaryScope === "page"
                          ? "bg-amber-600 text-white shadow-xs"
                          : "bg-black/5 dark:bg-white/10 hover:bg-black/10"
                      }`}
                    >
                      {isSummarizing && summaryScope === "page" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>Tóm tắt nhanh trang này</span>
                    </button>

                    <button
                      onClick={() => handleSummarizeScope("chapter")}
                      disabled={isSummarizing}
                      className={`py-2 px-2.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        summaryScope === "chapter"
                          ? "bg-amber-600 text-white shadow-xs"
                          : "bg-black/5 dark:bg-white/10 hover:bg-black/10"
                      }`}
                    >
                      {isSummarizing && summaryScope === "chapter" ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <BookOpen className="w-3.5 h-3.5" />
                      )}
                      <span>Tóm tắt toàn bộ chương</span>
                    </button>
                  </div>
                </div>

                {isSummarizing ? (
                  <div className={`p-5 rounded-2xl border ${themeStyles.card} space-y-3 animate-pulse`}>
                    <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 text-xs font-bold">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Gemini 2.5 Flash đang phân tích 3 phần nội dung...</span>
                    </div>
                    <div className="h-3 bg-black/10 dark:bg-white/10 rounded w-3/4" />
                    <div className="h-3 bg-black/10 dark:bg-white/10 rounded w-full" />
                    <div className="h-3 bg-black/10 dark:bg-white/10 rounded w-5/6" />
                  </div>
                ) : (
                  summary && (
                    <div className={`p-4 rounded-2xl border ${themeStyles.card} space-y-3`}>
                      <div className="flex items-center justify-between border-b border-black/10 dark:border-white/10 pb-2.5">
                        <span className="text-[11px] font-bold text-amber-800 dark:text-amber-300">
                          {summaryScope === "chapter"
                            ? `Bản đúc kết Toàn chương (Trang ${currentPage})`
                            : `Bản đúc kết Trang ${currentPage}`}
                        </span>

                        <button
                          onClick={handleCopySummaryToNotes}
                          className="px-2.5 py-1 rounded-lg bg-amber-600/15 hover:bg-amber-600/25 text-amber-900 dark:text-amber-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                          title="Sao chép và lưu ngay vào Sổ tay Ghi chú của trang này"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Sao chép vào Ghi chú</span>
                        </button>
                      </div>

                      <div className="text-xs sm:text-sm prose prose-stone dark:prose-invert max-w-none leading-relaxed space-y-2.5">
                        <Markdown>{summary}</Markdown>
                      </div>
                    </div>
                  )
                )}
              </div>
            )}

            {/* ==============================================================
                TAB 2: HỎI ĐÁP (Chat trực tiếp với nội dung trang sách)
               ============================================================== */}
            {activeSidebarTab === "chat" && (
              <div className="flex-1 flex flex-col overflow-hidden">
                {/* Context banner */}
                <div className="px-4 py-2 bg-amber-500/10 border-b border-black/5 dark:border-white/5 text-[11px] flex items-center justify-between shrink-0">
                  <span className="font-semibold text-amber-900 dark:text-amber-300 truncate">
                    📖 Ngữ cảnh: Trang {currentPage} • {currentBook.title}
                  </span>
                  <span className="opacity-65 shrink-0">{pageWordCount} từ</span>
                </div>

                {/* Messages list */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {chatMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        msg.role === "user" ? "items-end" : "items-start"
                      }`}
                    >
                      <div
                        className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-2xs ${
                          msg.role === "user"
                            ? "bg-amber-600 text-white rounded-br-xs"
                            : `border ${themeStyles.card} rounded-bl-xs`
                        }`}
                      >
                        <Markdown>{msg.content}</Markdown>
                      </div>
                      <span className="text-[10px] opacity-45 px-1 pt-0.5">
                        {msg.timestamp}
                      </span>
                    </div>
                  ))}

                  {/* Loading skeleton */}
                  {isAsking && (
                    <div
                      className={`p-3.5 rounded-2xl border ${themeStyles.card} space-y-2 max-w-[88%] animate-pulse`}
                    >
                      <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Trợ lý AI đang phân tích văn bản trang {currentPage}...</span>
                      </div>
                      <div className="h-2.5 bg-black/10 dark:bg-white/10 rounded w-4/5" />
                      <div className="h-2.5 bg-black/10 dark:bg-white/10 rounded w-3/5" />
                    </div>
                  )}
                  <div ref={chatBottomRef} />
                </div>

                {/* 3 Nút gợi ý câu hỏi thông minh tự động đổi theo trang */}
                <div className="px-3 py-2 border-t border-black/10 dark:border-white/10 space-y-1.5 bg-black/[0.02] dark:bg-white/[0.02] shrink-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider opacity-60 block px-1">
                    Gợi ý câu hỏi thông minh (Trang {currentPage}):
                  </span>
                  <div className="flex flex-col gap-1.5">
                    {dynamicSuggestedQuestions.map((qText, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleAskQuestion(qText)}
                        disabled={isAsking}
                        className="text-left px-3 py-1.5 rounded-xl bg-black/[0.05] dark:bg-white/[0.06] hover:bg-amber-500/15 hover:text-amber-900 dark:hover:text-amber-300 text-[11px] font-medium transition-colors cursor-pointer truncate"
                      >
                        💡 {qText}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Chat input form */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleAskQuestion();
                  }}
                  className="p-3 border-t border-black/10 dark:border-white/10 flex items-center gap-2 shrink-0"
                >
                  <input
                    type="text"
                    value={inputQuestion}
                    onChange={(e) => setInputQuestion(e.target.value)}
                    placeholder={`Hỏi về nội dung trang ${currentPage}...`}
                    className={`flex-1 px-3 py-2 text-xs rounded-xl border focus:outline-none focus:ring-1 focus:ring-amber-500 ${themeStyles.input}`}
                  />
                  <button
                    type="submit"
                    disabled={!inputQuestion.trim() || isAsking}
                    id="send-chat-btn"
                    className="p-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            )}

            {/* ==============================================================
                TAB 3: THUẬT NGỮ (Trích xuất Từ khó, Địa danh & Điển tích tự động)
               ============================================================== */}
            {activeSidebarTab === "terms" && (
              <TerminologyPanel
                book={currentBook}
                currentPage={currentPage}
                currentPageContent={currentPageNormalizedText}
                themeStyles={themeStyles}
                onSaveToJournal={onSaveToJournal}
                initialTermToExplain={initialTermToExplain}
                onClearInitialTerm={() => setInitialTermToExplain(null)}
              />
            )}

            {/* ==============================================================
                TAB 4: GIẢI NGHĨA (Tra cứu tức thì & Bôi đen văn bản)
               ============================================================== */}
            {activeSidebarTab === "explain" && (
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <div className={`p-4 rounded-2xl border ${themeStyles.card} space-y-2.5`}>
                  <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-bold text-xs uppercase tracking-wider">
                    <Sparkles className="w-4 h-4" />
                    <span>Giải nghĩa từ vựng & Điển tích</span>
                  </div>
                  <p className="text-xs opacity-80 leading-relaxed">
                    Bôi đen bất kỳ từ hoặc cụm từ nào trong trang sách để giải nghĩa nhanh, hoặc nhập trực tiếp từ vựng cần tra cứu vào ô bên dưới.
                  </p>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleQuickExplain(explainInputText);
                    }}
                    className="flex gap-2 pt-1"
                  >
                    <input
                      type="text"
                      value={explainInputText}
                      onChange={(e) => setExplainInputText(e.target.value)}
                      placeholder="Nhập từ hoặc cụm từ cần tra..."
                      className={`flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border focus:outline-none focus:ring-1 focus:ring-amber-500 ${themeStyles.input}`}
                    />
                    <button
                      type="submit"
                      disabled={!explainInputText.trim() || isExplaining}
                      className="px-3.5 py-2 bg-amber-600 text-white text-xs font-bold rounded-xl hover:bg-amber-700 disabled:opacity-40 cursor-pointer shrink-0 transition-colors"
                    >
                      {isExplaining ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        "Tra cứu"
                      )}
                    </button>
                  </form>
                </div>

                {isExplaining && (
                  <div className={`p-5 rounded-2xl border ${themeStyles.card} space-y-3 animate-pulse`}>
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Đang phân tích nghĩa gốc và nghĩa trong văn cảnh...</span>
                    </div>
                    <div className="h-2.5 bg-black/10 dark:bg-white/10 rounded w-3/4" />
                    <div className="h-2.5 bg-black/10 dark:bg-white/10 rounded w-full" />
                  </div>
                )}

                {explanation && !isExplaining && (
                  <div className={`p-4 rounded-2xl border ${themeStyles.card} space-y-3 animate-in fade-in`}>
                    <div className="flex items-center justify-between border-b border-black/10 dark:border-white/10 pb-2">
                      <span className="font-serif font-bold text-sm text-amber-800 dark:text-amber-300">
                        "{explanation.phrase}"
                      </span>
                      <button
                        onClick={() =>
                          handleSaveSelectionToNotes(
                            `${explanation.phrase}: ${explanation.result.replace(/\*\*/g, "")}`,
                            "blue",
                            `Từ vựng tra cứu tại Trang ${currentPage}`
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-amber-600/15 hover:bg-amber-600/25 text-amber-900 dark:text-amber-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Bookmark className="w-3 h-3" />
                        <span>Lưu vào Ghi chú</span>
                      </button>
                    </div>
                    <div className="text-xs prose prose-stone dark:prose-invert max-w-none leading-relaxed space-y-2">
                      <Markdown>{explanation.result}</Markdown>
                    </div>
                  </div>
                )}

                {/* Lịch sử các từ đã tra cứu gần đây */}
                <div className="space-y-2.5 pt-2">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider opacity-75">
                    <span className="flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-amber-600" />
                      <span>Lịch sử từ đã tra cứu gần đây ({explainHistory.length})</span>
                    </span>
                    {explainHistory.length > 0 && (
                      <button
                        onClick={() => {
                          setExplainHistory([]);
                          try {
                            localStorage.removeItem(STORAGE_EXPLAIN_HISTORY_KEY);
                          } catch {}
                        }}
                        className="text-[10px] text-rose-600 hover:underline cursor-pointer font-semibold"
                      >
                        Xóa lịch sử
                      </button>
                    )}
                  </div>

                  {explainHistory.length > 0 ? (
                    <div className="space-y-2">
                      {explainHistory.map((item) => (
                        <div
                          key={item.id}
                          onClick={() => {
                            setExplainInputText(item.phrase);
                            setExplanation({
                              phrase: item.phrase,
                              result: item.result,
                            });
                          }}
                          className={`p-3 rounded-xl border ${themeStyles.card} hover:border-amber-500/60 transition-all cursor-pointer space-y-1`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs text-amber-800 dark:text-amber-300">
                              {item.phrase}
                            </span>
                            <span className="text-[10px] opacity-60">
                              Trang {item.pageNumber} • {item.timestamp}
                            </span>
                          </div>
                          <p className="text-[11px] line-clamp-2 opacity-80 leading-relaxed">
                            {item.result.replace(/[-*#]/g, "").trim()}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-5 rounded-2xl border border-dashed border-black/15 dark:border-white/15 text-center opacity-70 space-y-1.5">
                      <Type className="w-5 h-5 mx-auto text-amber-600" />
                      <p className="text-xs font-medium">
                        Chưa có từ vựng nào trong lịch sử tra cứu.
                      </p>
                      <p className="text-[11px]">
                        Các từ bạn bôi đen hoặc nhập tra cứu sẽ tự động lưu tại đây để ôn tập nhanh.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==============================================================
                TAB 5: GHI CHÚ (Sổ tay Đọc sách cá nhân theo trang)
               ============================================================== */}
            {activeSidebarTab === "notes" && (
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {/* Form tạo ghi chú / trích dẫn mới tại trang hiện tại */}
                <div className={`p-3.5 rounded-2xl border ${themeStyles.card} space-y-3`}>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <Bookmark className="w-3.5 h-3.5" />
                      <span>Thêm ghi chú • Trang {currentPage}</span>
                    </span>
                    <span className="text-[10px] opacity-65 truncate max-w-[140px]">
                      {currentBook.title}
                    </span>
                  </div>

                  <textarea
                    rows={2}
                    value={newNoteText}
                    onChange={(e) => setNewNoteText(e.target.value)}
                    placeholder={`Nhập đoạn trích dẫn hoặc ý chính tại Trang ${currentPage}...`}
                    className={`w-full px-3 py-2 rounded-xl border text-xs resize-none focus:outline-none focus:ring-1 focus:ring-amber-500 ${themeStyles.input}`}
                  />

                  <input
                    type="text"
                    value={newNotePersonalComment}
                    onChange={(e) => setNewNotePersonalComment(e.target.value)}
                    placeholder="Cảm nhận cá nhân / Bài học tâm đắc của bạn..."
                    className={`w-full px-3 py-1.5 rounded-xl border text-xs focus:outline-none focus:ring-1 focus:ring-amber-500 ${themeStyles.input}`}
                  />

                  {/* Chọn màu thẻ ghi chú (Vàng, Xanh lá, Xanh dương, Hồng) */}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold opacity-75">
                        Màu thẻ:
                      </span>
                      {(
                        [
                          { id: "yellow", label: "Vàng", cls: "bg-amber-400" },
                          { id: "green", label: "Xanh lá", cls: "bg-emerald-500" },
                          { id: "blue", label: "Xanh dương", cls: "bg-sky-500" },
                          { id: "pink", label: "Hồng", cls: "bg-pink-500" },
                        ] as const
                      ).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedNoteColor(c.id)}
                          className={`w-5 h-5 rounded-full ${c.cls} cursor-pointer transition-transform ${
                            selectedNoteColor === c.id
                              ? "ring-2 ring-offset-1 ring-stone-900 dark:ring-white scale-110"
                              : "opacity-60 hover:opacity-100"
                          }`}
                          title={`Thẻ màu ${c.label}`}
                        />
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (!newNoteText.trim() && !newNotePersonalComment.trim())
                          return;
                        const entry: BookHighlight = {
                          id: `note-${Date.now()}`,
                          pageNumber: currentPage,
                          text:
                            newNoteText.trim() ||
                            `Ghi chú cảm nhận tại Trang ${currentPage}`,
                          note: newNotePersonalComment.trim() || undefined,
                          color: selectedNoteColor,
                          createdAt: new Date().toLocaleDateString("vi-VN"),
                          bookId: currentBook.id,
                          bookTitle: currentBook.title,
                        };
                        setHighlights((prev) => [entry, ...prev]);
                        setNewNoteText("");
                        setNewNotePersonalComment("");
                        triggerToast(`✓ Đã lưu ghi chú Trang ${currentPage}!`);
                      }}
                      disabled={!newNoteText.trim() && !newNotePersonalComment.trim()}
                      className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Lưu ghi chú</span>
                    </button>
                  </div>
                </div>

                {/* Thanh Xuất Sổ tay Ghi chú (.TXT / .CSV) */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">
                    Sổ tay của bạn ({highlights.length})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleExportNotes("txt")}
                      className="px-2.5 py-1 rounded-lg bg-black/5 dark:bg-white/10 hover:bg-amber-600 hover:text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                      title="Xuất Sổ tay Ghi chú ra file văn bản (.TXT)"
                    >
                      <Download className="w-3 h-3" />
                      <span>Xuất .TXT</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportNotes("csv")}
                      className="px-2.5 py-1 rounded-lg bg-black/5 dark:bg-white/10 hover:bg-emerald-600 hover:text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                      title="Xuất Sổ tay Ghi chú ra bảng tính (.CSV)"
                    >
                      <Download className="w-3 h-3" />
                      <span>Xuất .CSV</span>
                    </button>
                  </div>
                </div>

                {/* Danh sách thẻ ghi chú */}
                {highlights.length > 0 ? (
                  <div className="space-y-2.5">
                    {highlights.map((h) => {
                      const style =
                        noteColorStyles[h.color || "yellow"] ||
                        noteColorStyles.yellow;
                      return (
                        <div
                          key={h.id}
                          className={`p-3.5 rounded-2xl border ${style.border} ${style.bg} space-y-2 text-xs transition-all`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => handlePageChange(h.pageNumber)}
                              className="px-2 py-0.5 rounded-md bg-amber-600/15 hover:bg-amber-600 text-amber-900 dark:text-amber-300 hover:text-white font-bold text-[10px] transition-colors cursor-pointer"
                              title={`Nhảy tới Trang ${h.pageNumber}`}
                            >
                              Trang {h.pageNumber} →
                            </button>
                            <span className="text-[10px] opacity-65">
                              {h.createdAt}
                            </span>
                          </div>

                          <p className="italic leading-relaxed font-serif text-stone-900 dark:text-stone-100">
                            "{h.text}"
                          </p>

                          {h.note && (
                            <p className="text-[11px] font-medium text-stone-700 dark:text-stone-300 bg-black/[0.03] dark:bg-white/[0.03] p-2 rounded-lg">
                              💡 {h.note}
                            </p>
                          )}

                          <div className="flex items-center justify-between pt-1 border-t border-black/5 dark:border-white/5 text-[11px]">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(
                                  `${h.text}${h.note ? `\nGhi chú: ${h.note}` : ""}`
                                );
                                setCopiedHighlightId(h.id);
                                setTimeout(
                                  () => setCopiedHighlightId(null),
                                  2000
                                );
                              }}
                              className="flex items-center gap-1 opacity-75 hover:opacity-100 cursor-pointer"
                            >
                              {copiedHighlightId === h.id ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>
                                {copiedHighlightId === h.id
                                  ? "Đã chép"
                                  : "Sao chép"}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setHighlights((prev) =>
                                  prev.filter((item) => item.id !== h.id)
                                );
                                triggerToast("Đã xóa ghi chú khỏi sổ tay.");
                              }}
                              className="flex items-center gap-1 text-rose-600 dark:text-rose-400 opacity-75 hover:opacity-100 cursor-pointer"
                              title="Xóa ghi chú này"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Xóa</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-8 opacity-65 space-y-2 border border-dashed border-black/15 dark:border-white/15 rounded-2xl p-4">
                    <Bookmark className="w-7 h-7 mx-auto text-amber-600/70" />
                    <p className="text-xs font-semibold">
                      Chưa có ghi chú nào cho cuốn sách này.
                    </p>
                    <p className="text-[11px]">
                      Bôi đen đoạn văn bất kỳ trên trang sách hoặc nhập trực tiếp vào khung trên để lưu lại.
                    </p>
                  </div>
                )}
              </div>
            )}
          </aside>
          )}
        </div>

        {/* Typography & Vietnamese Standard Font Settings Modal */}
        {showTypographyModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 w-full max-w-lg rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-150">
              <div className="p-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between bg-stone-50 dark:bg-stone-900/50">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center shadow-xs">
                    <Type className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-serif font-bold text-sm text-stone-900 dark:text-stone-100">
                      Phông Chữ & Trình Bày Tiếng Việt Chuẩn
                    </h3>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      Tối ưu độ cân đối dấu thanh, chống mỏi mắt và chuẩn W3C Unicode
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowTypographyModal(false)}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-5 overflow-y-auto max-h-[75vh] text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setTextAlign("justify")}
                    className={`p-2.5 rounded-xl border flex items-center justify-center gap-2 cursor-pointer ${
                      textAlign === "justify"
                        ? "border-amber-600 bg-amber-500/10 text-amber-900 dark:text-amber-200 font-bold"
                        : "border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400"
                    }`}
                  >
                    <AlignJustify className="w-4 h-4" />
                    <span>Căn đều hai bên</span>
                  </button>
                  <button
                    onClick={() => setTextAlign("left")}
                    className={`p-2.5 rounded-xl border flex items-center justify-center gap-2 cursor-pointer ${
                      textAlign === "left"
                        ? "border-amber-600 bg-amber-500/10 text-amber-900 dark:text-amber-200 font-bold"
                        : "border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400"
                    }`}
                  >
                    <AlignLeft className="w-4 h-4" />
                    <span>Căn lề trái tự nhiên</span>
                  </button>
                </div>

                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                      <Wand2 className="w-4 h-4 text-amber-600" />
                      <span>Chuẩn Hóa Font & Sửa Lỗi OCR Tiếng Việt</span>
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-600 dark:text-stone-300 leading-relaxed">
                    Tự động viết hoa chữ cái đầu câu sau dấu chấm và sửa toàn bộ lỗi chính tả quét OCR trong sách.
                  </p>
                  <button
                    onClick={handleNormalizeBookVietnamese}
                    disabled={isNormalizing}
                    className="w-full py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-colors disabled:opacity-50"
                  >
                    {isNormalizing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    <span>Chuẩn hóa & Sửa lỗi toàn bộ trang sách ngay</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Table of Contents Modal Drawer */}
        {showTocModal && (
          <div className="fixed inset-0 z-50 flex justify-start bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
            <div className="bg-white dark:bg-stone-900 border-r border-stone-200 dark:border-stone-800 w-full max-w-md h-full flex flex-col shadow-2xl animate-in slide-in-from-left duration-200">
              <div className="p-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between bg-stone-50 dark:bg-stone-900/50">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center shadow-xs">
                    <ListFilter className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-serif font-bold text-sm text-stone-900 dark:text-stone-100">
                      Mục Lục Tác Phẩm
                    </h3>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">
                      {book.title} ({totalPages} phần)
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowTocModal(false)}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="p-3 border-b border-stone-200 dark:border-stone-800">
                <input
                  type="text"
                  value={tocFilter}
                  onChange={(e) => setTocFilter(e.target.value)}
                  placeholder="Tìm chương, phần, tiêu đề..."
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-1 focus:ring-amber-500"
                />
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-1">
                {book.pages
                  .map((page, idx) => ({ page, pageNumber: idx + 1 }))
                  .filter(({ page, pageNumber }) => {
                    if (!tocFilter.trim()) return true;
                    const query = tocFilter.toLowerCase();
                    return (
                      (page.chapterTitle &&
                        page.chapterTitle.toLowerCase().includes(query)) ||
                      `trang ${pageNumber}`.includes(query) ||
                      (page.content &&
                        page.content.toLowerCase().includes(query))
                    );
                  })
                  .map(({ page, pageNumber }) => {
                    const isCurrent = pageNumber === currentPage;
                    const words = page.content
                      ? page.content.trim().split(/\s+/).filter(Boolean).length
                      : 0;

                    return (
                      <button
                        key={pageNumber}
                        onClick={() => {
                          handlePageChange(pageNumber);
                          setShowTocModal(false);
                        }}
                        className={`w-full text-left p-2.5 rounded-xl text-xs transition-colors flex items-center justify-between cursor-pointer ${
                          isCurrent
                            ? "bg-amber-100/80 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 font-bold border border-amber-300 dark:border-amber-800"
                            : "hover:bg-stone-100 dark:hover:bg-stone-800/60 text-stone-700 dark:text-stone-300 border border-transparent"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 pr-2">
                          <span
                            className={`w-6 h-6 rounded-md flex items-center justify-center text-[10px] shrink-0 ${
                              isCurrent
                                ? "bg-amber-600 text-white font-bold"
                                : "bg-stone-200 dark:bg-stone-800 text-stone-600 dark:text-stone-400 font-semibold"
                            }`}
                          >
                            {pageNumber}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium">
                              {page.chapterTitle || `Trang số ${pageNumber}`}
                            </p>
                            <p className="text-[10px] opacity-60">
                              ~{words.toLocaleString("vi-VN")} từ
                            </p>
                          </div>
                        </div>

                        {isCurrent && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] bg-amber-600 text-white font-bold shrink-0">
                            Đang đọc
                          </span>
                        )}
                      </button>
                    );
                  })}
              </div>
            </div>
            <div className="flex-1" onClick={() => setShowTocModal(false)} />
          </div>
        )}

        {/* Pre-AFK Countdown & Persistent AFK Auto-Pause Alert */}
        <AfkReadingAlert
          variant="modal"
          warningSeconds={afkWarningSeconds}
          pausedReason={afkAlert?.reason ?? null}
          pausedAtMs={afkAlert?.pausedAtMs ?? null}
          elapsedSeconds={elapsedSeconds}
          bookTitle={book.title}
          onConfirmActive={() => {
            lastInteractionAtRef.current = Date.now();
            updateAfkWarning(null);
          }}
          onResume={() => {
            handleResumeReadingSession();
          }}
          onDismiss={() => setAfkAlert(null)}
        />

        {/* Floating toast notification */}
        {showToast && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-stone-900 text-white text-xs font-semibold shadow-lg flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2">
            <Check className="w-3.5 h-3.5 text-emerald-400" />
            <span>{showToast}</span>
          </div>
        )}

        {isQuizModalOpen && (
          <BookQuizModal
            isOpen={isQuizModalOpen}
            onClose={() => setIsQuizModalOpen(false)}
            book={book}
          />
        )}

        {showComparePdfModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-xs animate-in fade-in duration-200">
            <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 w-full max-w-5xl h-[92vh] rounded-2xl shadow-2xl overflow-hidden flex flex-col">
              <div className="px-5 py-3 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between bg-stone-50 dark:bg-stone-900 shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-amber-600 text-white flex items-center justify-center">
                    <Eye className="w-4 h-4" />
                  </div>
                  <h3 className="font-serif font-bold text-sm text-stone-900 dark:text-stone-100">
                    Đối chiếu trang gốc PDF — Trang {comparePdfPage}
                  </h3>
                </div>
                <button
                  onClick={() => setShowComparePdfModal(false)}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-hidden">
                <OriginalPdfReader
                  book={book}
                  initialPage={comparePdfPage}
                  onUpdateBookProgress={onUpdateBookProgress}
                  onSaveToJournal={onSaveToJournal}
                  isAiConfigured={isAiConfigured}
                  theme={theme}
                  onClose={() => setShowComparePdfModal(false)}
                />
              </div>
            </div>
          </div>
        )}

        {showDiagnosticModal && (
          <PdfDiagnosticModal
            isOpen={showDiagnosticModal}
            onClose={() => setShowDiagnosticModal(false)}
            book={currentBook}
            initialPage={comparePdfPage}
          />
        )}

        {showAppearanceModal && (
          <AppearanceSettings
            isOpen={showAppearanceModal}
            onClose={() => setShowAppearanceModal(false)}
            config={{
              theme: (theme as any) || "alabaster",
              fontSize,
              fontFamily: (font === "serif"
                ? "Merriweather"
                : "Be Vietnam Pro") as any,
              lineHeight: String(lineHeight) as any,
              textAlign,
              layoutMode: "reflow",
              focusMode: isFocusMode,
            }}
            onChangeConfig={(newCfg) => {
              setTheme(newCfg.theme as any);
              setFontSize(newCfg.fontSize);
              if (newCfg.lineHeight)
                setLineHeight(parseFloat(newCfg.lineHeight));
              if (newCfg.textAlign) setTextAlign(newCfg.textAlign);
              if (newCfg.focusMode !== undefined)
                setIsFocusMode(newCfg.focusMode);
            }}
          />
        )}

        {isAuthorizedAdmin &&
          onUpdateLibraryBook &&
          adminLibraryModalMode !== null && (
            <LibraryBookAdminModal
              book={currentBook}
              isOpen={adminLibraryModalMode !== null}
              initialMode={adminLibraryModalMode || "borrow"}
              onClose={() => setAdminLibraryModalMode(null)}
              onSaveBookUpdates={async (bookId, updates) => {
                await onUpdateLibraryBook(bookId, updates);
                setCurrentBook((prev) => ({ ...prev, ...updates }));
              }}
            />
          )}

        {/* FLOATING READING TIMER BAR TRONG BOOK READER MODAL (LUÔN HIỂN THỊ TRÊN MÀN HÌNH ĐỌC SÁCH) */}
        <div
          id="reader-floating-timer-widget"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-6 z-50 flex items-center gap-2 sm:gap-2.5 px-3.5 py-2 rounded-2xl bg-stone-950/95 text-white border border-amber-500/50 shadow-2xl backdrop-blur-md"
        >
          <div className="flex items-center gap-2 pr-2 border-r border-white/15">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                isReading && !isPaused
                  ? "bg-emerald-400 animate-pulse"
                  : isPaused
                  ? "bg-amber-400"
                  : "bg-stone-500"
              }`}
            />
            <Clock className="w-4 h-4 text-amber-400 shrink-0" />
            <span
              id="reader-floating-timer-clock"
              className="font-mono text-sm sm:text-base font-extrabold tracking-wider text-amber-300 tabular-nums"
            >
              {formatReadingTimerClock(elapsedSeconds)}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[11px] font-bold tabular-nums">
              +{sessionPages} trang
            </span>
          </div>

          {!isReading ? (
            <button
              type="button"
              onClick={handleStartReadingSession}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Bắt đầu</span>
            </button>
          ) : (
            <>
              {!isPaused ? (
                <button
                  type="button"
                  onClick={handlePauseReadingSession}
                  className="px-2.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span>Tạm dừng</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleResumeReadingSession}
                  className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Tiếp tục</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleFinishReadingSession}
                className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1 shadow-sm cursor-pointer transition-colors"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Kết thúc &amp; Lưu</span>
              </button>
            </>
          )}
        </div>
      </div>
    );
  }
);

Reader.displayName = "Reader";

export default Reader;
