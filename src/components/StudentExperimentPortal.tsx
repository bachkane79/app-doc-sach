import React, { useState, useMemo, useEffect, useRef } from "react";
import {
  StudentExperimentRegistration,
  RegistrationStatus,
  CommunityPost,
  BookNomination,
  Book,
  PaperReadingSession,
} from "../types";
import {
  fetchAllPaperReadingSessionsFromCloud,
  loadPaperReadingSessionsFromStorage,
  deletePaperReadingSessionEverywhere,
} from "./PaperBookCameraModal";
import { DEFAULT_BOOKS } from "../data/defaultBooks";
import { useAuth, ADMIN_EMAIL } from "../contexts/AuthContext";
import { getVietnamDateKey } from "../utils/readingAnalytics";
import {
  ShieldCheck,
  User as UserCheck,
  Clock,
  CheckCircle2,
  X as XCircle,
  Search,
  ShieldCheck as GraduationCap,
  User as IdCard,
  BookOpen as School,
  FileText as FileCheck2,
  Lock,
  ShieldCheck as Unlock,
  Check,
  Check as CheckCheck,
  X,
  Eye,
  Eye as EyeOff,
  Trash2,
  MessageSquare,
  Bookmark as BookMarked,
  FileText,
  RefreshCw,
  AlertCircle as AlertTriangle,
  LogIn,
  Plus,
  Upload,
  Download,
  RefreshCw as RotateCcw,
  Settings as Edit3,
  Camera,
  Globe,
  Link2,
} from "lucide-react";

import { analyzeAndPreparePdfBook } from "../utils/fileParser";
import {
  cleanAndSplitPdfFilename,
  recognizePdfMetadataWithAI,
} from "../utils/pdfStructuredExtractor";
import { isValidHttpUrl, isExternalWebLinkBook } from "./ExternalWebLinkReader";
import { safeSetLocalStorage } from "../utils/safeStorage";

const ADMIN_STANDARD_8_CATEGORIES = [
  "Văn học Việt",
  "Văn học nước ngoài",
  "Khoa học",
  "Kỹ năng sống",
  "Lịch sử - Văn hóa",
  "Kiến thức học đường",
  "Gương sáng",
  "Tài liệu chuyên đề",
];

interface AdminModerationReport {
  isBook: boolean;
  bookTitleFound: string;
  authorFound: string;
  category: string;
  confidenceScore: number;
  reason: string;
  publishYear?: string | number | null;
  isbn13?: string | null;
}

interface StudentExperimentPortalProps {
  registrations: StudentExperimentRegistration[];
  myRegistration: StudentExperimentRegistration | null;
  onSubmitRegistration: (
    data: Omit<StudentExperimentRegistration, "id" | "status" | "submittedAt">
  ) => Promise<void>;
  onReviewRegistration: (
    id: string,
    status: RegistrationStatus,
    reviewNote?: string
  ) => Promise<void>;
  onDeleteRegistration?: (id: string) => Promise<void>;
  onRefreshRegistrations?: () => Promise<void>;
  isSyncingRegistrations?: boolean;
  lastSyncedAt?: string | null;
  communityPosts?: CommunityPost[];
  communityNominations?: BookNomination[];
  onDeleteCommunityPost?: (postId: string) => Promise<void>;
  onDeleteCommunityComment?: (postId: string, commentId: string) => Promise<void>;
  onClearAllCommunity?: () => Promise<void>;
  books?: Book[];
  isCatalogLocked?: boolean;
  onToggleCatalogLock?: (locked: boolean) => Promise<void>;
  onResetDefaultBookshelf?: () => void;
  onAddDefaultBook?: (newBook: Book) => Promise<void>;
  onDeleteBook?: (bookId: string) => void;
  initialTab?: "student" | "admin";
  onReturnHome?: () => void;
}

function getFriendlyVietnameseErrorMessage(err: unknown): string {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "Không thể kết nối máy chủ, vui lòng kiểm tra mạng hoặc thử lại sau.";
  }
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === "string"
      ? err
      : "";
  const cleaned = rawMessage.trim();

  if (
    !cleaned ||
    /failed to fetch|networkerror|load failed|network request failed|fetch|cors|typeerror/i.test(
      cleaned
    )
  ) {
    return "Không thể kết nối máy chủ, vui lòng kiểm tra mạng hoặc thử lại sau.";
  }

  return cleaned;
}

const KHKT_REGISTRATIONS_STORAGE_KEY = "readplus_khkt_registrations";

function readLocalKhktRegistrations(): StudentExperimentRegistration[] {
  try {
    const raw =
      localStorage.getItem(KHKT_REGISTRATIONS_STORAGE_KEY) ||
      localStorage.getItem("readplus_khkt_registrations_v1");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const StudentExperimentPortal: React.FC<StudentExperimentPortalProps> = ({
  registrations,
  myRegistration,
  onSubmitRegistration,
  onReviewRegistration,
  onDeleteRegistration,
  onRefreshRegistrations,
  isSyncingRegistrations = false,
  lastSyncedAt = null,
  communityPosts = [],
  communityNominations = [],
  onDeleteCommunityPost,
  onDeleteCommunityComment,
  onClearAllCommunity,
  books = [],
  isCatalogLocked = true,
  onToggleCatalogLock,
  onResetDefaultBookshelf,
  onAddDefaultBook,
  onDeleteBook,
  initialTab = "student",
  onReturnHome,
}) => {
  const { currentUser, user, isAdmin, loginAsDemoAdmin, openLoginModal } = useAuth();

  // Kiểm tra bảo mật nghiêm ngặt: Chỉ tài khoản có vai trò Quản trị viên (role === 'admin' hoặc Chủ nhân) mới có quyền Quản trị
  const isOwnerAccount = Boolean(isAdmin || user?.role === "admin" || (currentUser && currentUser.email === ADMIN_EMAIL));

  const [activeSubTab, setActiveSubTab] = useState<"student" | "admin">(
    initialTab === "admin" ? "admin" : "student"
  );
  const [adminControlTab, setAdminControlTab] = useState<
    "tab1_students" | "tab2_community" | "tab3_bookshelf"
  >("tab1_students");

  // Local fallback state để đảm bảo khi offline hoặc khi onSubmitRegistration bị lỗi mạng, dữ liệu vẫn cập nhật tại chỗ ngay lập tức
  const [localFallbackRegistrations, setLocalFallbackRegistrations] = useState<
    StudentExperimentRegistration[]
  >(() => readLocalKhktRegistrations());
  const [localSubmittedRegistration, setLocalSubmittedRegistration] =
    useState<StudentExperimentRegistration | null>(null);
  const [isManualReset, setIsManualReset] = useState<boolean>(false);
  const [isEditingApproved, setIsEditingApproved] = useState<boolean>(false);
  const [studentStatusNotice, setStudentStatusNotice] = useState<string | null>(null);
  const [paperSessions, setPaperSessions] = useState<PaperReadingSession[]>(() =>
    loadPaperReadingSessionsFromStorage()
  );
  const [isSyncingPaperSessions, setIsSyncingPaperSessions] = useState<boolean>(false);
  const studentNameInputRef = useRef<HTMLInputElement | null>(null);
  const formBoxRef = useRef<HTMLDivElement | null>(null);

  const refreshPaperSessions = async () => {
    setIsSyncingPaperSessions(true);
    try {
      const merged = await fetchAllPaperReadingSessionsFromCloud({
        isAdmin: isOwnerAccount,
        uid: currentUser?.uid || user?.id,
        email: currentUser?.email || user?.email || myRegistration?.email,
        cccdNumber: myRegistration?.cccdNumber,
      });
      setPaperSessions(merged);
    } catch {
      setPaperSessions(loadPaperReadingSessionsFromStorage());
    } finally {
      setIsSyncingPaperSessions(false);
    }
  };

  useEffect(() => {
    setPaperSessions(loadPaperReadingSessionsFromStorage());
  }, [activeSubTab, adminControlTab]);

  const handleExportPaperSessionsCsv = () => {
    if (paperSessions.length === 0) return;
    const escapeCsv = (val: unknown) => {
      const str = String(val ?? "").replace(/"/g, '""');
      return `"${str}"`;
    };
    const headers = [
      "STT",
      "Học sinh",
      "Lớp",
      "Tên sách giấy",
      "Tác giả",
      "Mã sách thư viện",
      "Từ trang",
      "Đến trang",
      "Số trang đọc",
      "Số phút đọc",
      "Điểm xác minh AI (%)",
      "Câu 1 (Tóm tắt tình tiết)",
      "Câu 2 (Chi tiết trang cuối)",
      "Câu 3 (Bài học rút ra)",
      "Nhận xét AI",
      "Thời gian hoàn thành",
    ];
    const rows = paperSessions.map((s, idx) =>
      [
        idx + 1,
        s.studentName || "Học sinh thực nghiệm",
        s.studentClass || "",
        s.bookTitle,
        s.author,
        s.libraryBookCode || "",
        s.fromPage || 1,
        s.toPage || 1,
        s.pagesReadCount || 1,
        s.durationMinutes || 1,
        typeof s.verificationScore === "number" ? `${s.verificationScore}%` : "Đã xác minh",
        s.q1Summary || "",
        s.q2Detail || "",
        s.q3Reflection || s.note || "",
        s.verificationFeedback || "",
        s.completedAt || "",
      ]
        .map(escapeCsv)
        .join(",")
    );
    const csvContent = "\uFEFF" + [headers.map(escapeCsv).join(","), ...rows].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bao-cao-xac-minh-doc-sach-giay-khkt-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const effectiveRegistrations = useMemo(() => {
    let deletedIds = new Set<string>();
    try {
      const rawDeleted = localStorage.getItem("readplus_khkt_deleted_ids_v1");
      if (rawDeleted) {
        const parsed = JSON.parse(rawDeleted);
        if (Array.isArray(parsed)) {
          deletedIds = new Set(parsed.map(String));
        }
      }
    } catch {}

    const byKey = new Map<string, StudentExperimentRegistration>();
    const getDedupKey = (item: StudentExperimentRegistration) => {
      const cleanCccd = String(item.cccdNumber || "").replace(/\s+/g, "").trim();
      return cleanCccd ? `cccd:${cleanCccd}` : `id:${item.id}`;
    };

    // Ưu tiên dữ liệu thời gian thực từ Cloud Firestore & Backend Server (registrations từ App.tsx)
    for (const item of registrations) {
      if (!item || !item.id) continue;
      const cleanCccd = String(item.cccdNumber || "").replace(/\s+/g, "").trim();
      if (deletedIds.has(item.id) || (cleanCccd && deletedIds.has(cleanCccd))) {
        continue;
      }
      byKey.set(getDedupKey(item), item);
    }

    // Chỉ lấy bản ghi từ localFallbackRegistrations nếu nó vừa được tạo cục bộ (< 10 giây) và chưa bị Admin xóa
    const nowMs = Date.now();
    for (const item of localFallbackRegistrations) {
      if (!item || !item.id) continue;
      const cleanCccd = String(item.cccdNumber || "").replace(/\s+/g, "").trim();
      if (deletedIds.has(item.id) || (cleanCccd && deletedIds.has(cleanCccd))) {
        continue;
      }
      const key = getDedupKey(item);
      const existing = byKey.get(key);
      if (!existing) {
        const isVeryRecent = nowMs - (Number(item.updatedAtMs) || 0) < 10000;
        if (registrations.length === 0 || isVeryRecent) {
          byKey.set(key, item);
        }
      } else if (
        existing.status === "pending" &&
        item.status !== "pending" &&
        (item.updatedAtMs || 0) > (existing.updatedAtMs || 0)
      ) {
        byKey.set(key, item);
      }
    }
    return Array.from(byKey.values());
  }, [registrations, localFallbackRegistrations]);

  // Student Registration Form State
  const [studentName, setStudentName] = useState<string>(
    myRegistration?.studentName || user?.displayName || ""
  );
  const [className, setClassName] = useState<string>(
    myRegistration?.className || "9A5"
  );
  const [cccdNumber, setCccdNumber] = useState<string>(
    myRegistration?.cccdNumber || ""
  );
  const [schoolCode, setSchoolCode] = useState<string>(
    myRegistration?.schoolCode || "THCS-KHKT-2026"
  );
  const [readingGoalMinutes, setReadingGoalMinutes] = useState<number>(
    myRegistration?.readingGoalMinutes || 25
  );
  const [commitmentAccepted, setCommitmentAccepted] = useState<boolean>(
    myRegistration?.commitmentAccepted ?? true
  );

  // Yêu cầu 1 & 3: Tính toán effectiveMyRegistration — kiểm tra hồ sơ còn tồn tại trong effectiveRegistrations hay không và tự động khôi phục theo CCCD / Email
  const effectiveMyRegistration = useMemo(() => {
    if (effectiveRegistrations.length === 0) {
      return null;
    }

    // Nếu người dùng vừa bấm "Nhập lại hồ sơ mới", chỉ khôi phục khi người dùng gõ đủ số CCCD (9-12 số) khớp với hồ sơ có sẵn
    const typedCleanCccd = cccdNumber.replace(/\s+/g, "").trim();
    if (isManualReset) {
      if (/^\d{9,12}$/.test(typedCleanCccd)) {
        const matchedByTypedCccd = effectiveRegistrations.find(
          (r) => r.cccdNumber.replace(/\s+/g, "").trim() === typedCleanCccd
        );
        if (matchedByTypedCccd) return matchedByTypedCccd;
      }
      return null;
    }

    // 1. Kiểm tra myRegistration truyền từ App.tsx có thực sự tồn tại trong danh sách hiện tại không
    if (myRegistration) {
      const updatedInList = effectiveRegistrations.find(
        (r) =>
          r.id === myRegistration.id ||
          (r.cccdNumber &&
            myRegistration.cccdNumber &&
            r.cccdNumber.replace(/\s+/g, "").trim() ===
              myRegistration.cccdNumber.replace(/\s+/g, "").trim())
      );
      if (updatedInList) {
        return updatedInList;
      }
    }

    // 2. Kiểm tra bản ghi vừa nộp cục bộ (nếu còn trong danh sách)
    if (localSubmittedRegistration) {
      const updatedInList = effectiveRegistrations.find(
        (r) =>
          r.id === localSubmittedRegistration.id ||
          r.cccdNumber === localSubmittedRegistration.cccdNumber
      );
      if (updatedInList) {
        return updatedInList;
      }
    }

    // 3. Kiểm tra theo ID / CCCD lưu trong localStorage
    try {
      const savedId = localStorage.getItem("readplus_my_khkt_reg_id_v1");
      const savedCccd = localStorage.getItem("readplus_my_khkt_cccd_v1");
      if (savedId) {
        const byId = effectiveRegistrations.find((r) => r.id === savedId);
        if (byId) return byId;
      }
      if (savedCccd) {
        const byCccd = effectiveRegistrations.find(
          (r) => r.cccdNumber.replace(/\s+/g, "").trim() === savedCccd.trim()
        );
        if (byCccd) return byCccd;
      }
    } catch {
      // ignore storage errors
    }

    // 4. Tự động khôi phục nếu học sinh nhập đúng số CCCD (9-12 chữ số) đã có trong danh sách registrations
    if (/^\d{9,12}$/.test(typedCleanCccd)) {
      const byTypedCccd = effectiveRegistrations.find(
        (r) => r.cccdNumber.replace(/\s+/g, "").trim() === typedCleanCccd
      );
      if (byTypedCccd) return byTypedCccd;
    }

    // 5. Tự động khôi phục nếu học sinh đăng nhập cùng Email hoặc UID
    if (user) {
      const byUser = effectiveRegistrations.find(
        (r) =>
          (user.role !== "guest" && r.uid && r.uid === user.uid) ||
          (r.email &&
            user.email &&
            r.email.toLowerCase().trim() === user.email.toLowerCase().trim())
      );
      if (byUser) return byUser;
    }

    return null;
  }, [
    myRegistration,
    localSubmittedRegistration,
    effectiveRegistrations,
    isManualReset,
    cccdNumber,
    user,
  ]);

  // Đồng bộ tự động: Nếu hồ sơ đã bị Admin xóa (effectiveMyRegistration === null), xóa sạch cache ID cũ để mở khóa form đăng ký lại.
  // Ngược lại, nếu tìm thấy hồ sơ qua CCCD hoặc Email, tự động liên kết lại readplus_my_khkt_reg_id_v1 và điền thông tin vào form.
  useEffect(() => {
    if (effectiveMyRegistration) {
      try {
        const currentSavedId = localStorage.getItem("readplus_my_khkt_reg_id_v1");
        if (currentSavedId !== effectiveMyRegistration.id) {
          safeSetLocalStorage("readplus_my_khkt_reg_id_v1", effectiveMyRegistration.id);
          safeSetLocalStorage(
            "readplus_my_khkt_cccd_v1",
            effectiveMyRegistration.cccdNumber
          );
          window.dispatchEvent(
            new CustomEvent("readplus:khkt-restore-my-reg", {
              detail: {
                id: effectiveMyRegistration.id,
                cccdNumber: effectiveMyRegistration.cccdNumber,
              },
            })
          );
        }
      } catch {}

      // Cập nhật các ô thông tin nếu chưa khớp hoặc khi khôi phục hồ sơ
      setStudentName((prev) => prev.trim() || effectiveMyRegistration.studentName);
      setClassName((prev) => prev.trim() || effectiveMyRegistration.className);
      setCccdNumber((prev) => prev.trim() || effectiveMyRegistration.cccdNumber);
      setSchoolCode((prev) => prev.trim() || effectiveMyRegistration.schoolCode);
      if (effectiveMyRegistration.status !== "approved") {
        setIsEditingApproved(false);
      }
    } else if (!isManualReset) {
      // Nếu không còn tồn tại trong danh sách -> Xóa cache ID cũ để cho phép đăng ký lại
      try {
        const savedId = localStorage.getItem("readplus_my_khkt_reg_id_v1");
        if (savedId && !effectiveRegistrations.some((r) => r.id === savedId)) {
          localStorage.removeItem("readplus_my_khkt_reg_id_v1");
          localStorage.removeItem("readplus_my_khkt_cccd_v1");
          setLocalSubmittedRegistration(null);
          setSubmitSuccess(false);
          setIsEditingApproved(false);
        }
      } catch {}
    }
  }, [effectiveMyRegistration, effectiveRegistrations, isManualReset]);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<boolean>(false);

  // Xóa mọi state báo lỗi khởi tạo (nếu có) và đồng bộ dữ liệu từ localStorage khi mở trang / chuyển tab
  useEffect(() => {
    setFormError(null);
    setLocalFallbackRegistrations(readLocalKhktRegistrations());
  }, [activeSubTab, registrations]);

  // Admin Panel Filter & Search State
  const [filterStatus, setFilterStatus] = useState<"all" | RegistrationStatus>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [showFullCccd, setShowFullCccd] = useState<boolean>(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [isBatchApproving, setIsBatchApproving] = useState<boolean>(false);
  const [adminToast, setAdminToast] = useState<string | null>(null);

  // State cho tính năng [+ Thêm sách mới vào kho] & [Xóa sách] ở Tab 3
  const [isAddBookFormOpen, setIsAddBookFormOpen] = useState<boolean>(false);
  const [newBookTypeMode, setNewBookTypeMode] = useState<"pdf_file" | "external_url">("pdf_file");
  const [newBookExternalUrl, setNewBookExternalUrl] = useState<string>("");
  const [newBookTitle, setNewBookTitle] = useState<string>("");
  const [newBookAuthor, setNewBookAuthor] = useState<string>("");
  const [newBookCategory, setNewBookCategory] = useState<string>("Văn học Việt");
  const [newBookDescription, setNewBookDescription] = useState<string>("");
  const [newBookCoverUrl, setNewBookCoverUrl] = useState<string>("");
  const [newBookFileUrl, setNewBookFileUrl] = useState<string>("");
  const [newBookFileName, setNewBookFileName] = useState<string>("");
  const [newBookOriginalFileKey, setNewBookOriginalFileKey] = useState<string>("");
  const [newBookExtractedText, setNewBookExtractedText] = useState<string>("");
  const [isAddingDefaultBook, setIsAddingDefaultBook] = useState<boolean>(false);
  const [adminModerationStage, setAdminModerationStage] = useState<string>("");
  const [adminModerationError, setAdminModerationError] = useState<string | null>(null);
  const [adminModerationReport, setAdminModerationReport] = useState<AdminModerationReport | null>(
    null
  );
  const [confirmDeleteBookId, setConfirmDeleteBookId] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setAdminToast(msg);
    window.setTimeout(() => setAdminToast(null), 4000);
  };

  const handleAdminBookFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.target.files?.[0];
    if (!file) return;
    setAdminModerationError(null);
    setAdminModerationReport(null);
    setNewBookFileName(file.name);

    const parsedName = cleanAndSplitPdfFilename(file.name);
    if (parsedName.title) setNewBookTitle(parsedName.title);
    if (parsedName.author) setNewBookAuthor(parsedName.author);

    try {
      if (file.name.toLowerCase().endsWith(".txt")) {
        const text = await file.text();
        setNewBookExtractedText(text);
        if (!parsedName.author) setNewBookAuthor("Tác giả khuyết danh");
        if (!newBookDescription.trim()) {
          setNewBookDescription(text.slice(0, 260).trim());
        }
        showToast(`Đã nạp văn bản từ tệp "${file.name}" thành công.`);
      } else if (file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf") {
        setAdminModerationStage("Đang tự động nhận diện thông tin sách & trích xuất trang...");
        const parsedPdf = await analyzeAndPreparePdfBook(
          file,
          {
            title: parsedName.title,
            author: parsedName.author,
            category: newBookCategory,
          },
          (stage) => setAdminModerationStage(stage)
        );
        setNewBookOriginalFileKey(parsedPdf.book.id);
        setNewBookFileUrl(`/api/books/pdf-file/${encodeURIComponent(parsedPdf.book.id)}`);

        if (parsedPdf.book.title) setNewBookTitle(parsedPdf.book.title);
        if (parsedPdf.book.author) setNewBookAuthor(parsedPdf.book.author);
        if (parsedPdf.book.coverUrl) setNewBookCoverUrl(parsedPdf.book.coverUrl);
        if (parsedPdf.book.description) setNewBookDescription(parsedPdf.book.description);

        // Ánh xạ thể loại sang 8 thể loại chuẩn của Admin
        const catLower = (parsedPdf.book.category || "").toLowerCase();
        if (catLower.includes("khoa học")) setNewBookCategory("Khoa học");
        else if (catLower.includes("kỹ năng")) setNewBookCategory("Kỹ năng sống");
        else if (catLower.includes("lịch sử")) setNewBookCategory("Lịch sử - Văn hóa");
        else if (catLower.includes("thiếu nhi")) setNewBookCategory("Kiến thức học đường");
        else setNewBookCategory("Văn học Việt");

        const joinedPages = parsedPdf.book.pages
          .map((p) => p.content)
          .filter(Boolean)
          .join("\n\n");
        if (joinedPages.trim().length > 0) {
          setNewBookExtractedText(joinedPages);
        }

        // Gọi AI nhận diện nhanh từ nội dung trang đầu nếu có văn bản
        if (joinedPages.trim().length > 25) {
          const aiMeta = await recognizePdfMetadataWithAI({
            sampleText: joinedPages.slice(0, 4000),
            filename: file.name,
            currentTitle: parsedPdf.book.title,
            currentAuthor: parsedPdf.book.author,
            currentCategory: parsedPdf.book.category,
          });
          if (aiMeta) {
            if (aiMeta.title) setNewBookTitle(aiMeta.title);
            if (aiMeta.author) setNewBookAuthor(aiMeta.author);
            if (aiMeta.summary) setNewBookDescription(aiMeta.summary);
          }
        }

        showToast(
          `Đã tự động điền thông tin sách, trích xuất ảnh bìa Trang 1 & ${parsedPdf.book.totalPages} phần đọc!`
        );
      }
    } catch (err: any) {
      console.error("Lỗi đọc tệp PDF/TXT trong trang Quản trị:", err);
      const errMsg =
        err?.message ||
        "Không thể trích xuất nội dung từ tệp này. Bạn vẫn có thể nhập thông tin sách thủ công.";
      setAdminModerationError(errMsg);
      showToast(errMsg);
    } finally {
      setAdminModerationStage("");
    }
  };

  /**
   * Hàm thêm sách mới của Admin (handleAdminAddBook):
   * Khi Admin tải file PDF lên, sách được gán trực tiếp trạng thái đã duyệt/công khai
   * (status = 'approved', isVerified = true) và hiển thị ngay lập tức trong thư viện đọc chung.
   */
  const handleAdminAddBook = async (e?: React.FormEvent | React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!isOwnerAccount) {
      return;
    }
    setAdminModerationError(null);
    setAdminModerationReport(null);

    const declaredTitle = newBookTitle.trim();
    const declaredAuthor = newBookAuthor.trim();

    if (!declaredTitle || !declaredAuthor) {
      setAdminModerationError("Vui lòng điền đầy đủ Tên sách và Tác giả.");
      showToast("Vui lòng điền đầy đủ Tên sách và Tác giả.");
      return;
    }

    const isExternalUrlMode = newBookTypeMode === "external_url";
    const cleanExternalUrl = newBookExternalUrl.trim();
    if (isExternalUrlMode && (!cleanExternalUrl || !isValidHttpUrl(cleanExternalUrl))) {
      const urlErr =
        "Vui lòng nhập Đường dẫn URL đích hợp lệ (bắt buộc đúng định dạng http:// hoặc https://).";
      setAdminModerationError(urlErr);
      showToast(urlErr);
      return;
    }

    setIsAddingDefaultBook(true);
    try {
      const finalVerifiedTitle = declaredTitle;
      const finalVerifiedAuthor = declaredAuthor;

      const report: AdminModerationReport = {
        isBook: true,
        bookTitleFound: finalVerifiedTitle,
        authorFound: finalVerifiedAuthor,
        category: newBookCategory,
        confidenceScore: 1,
        reason: isExternalUrlMode
          ? "Sách đọc trực tuyến qua Link web ngoài (URL) được thêm bởi Quản trị viên (Admin)."
          : "Tải lên bởi Quản trị viên (Admin) — Đã duyệt trực tiếp (status = 'approved') và công khai ngay trong thư viện đọc chung.",
        publishYear: null,
        isbn13: null,
      };
      setAdminModerationReport(report);

      // XÂY DỰNG DỮ LIỆU TRANG SÁCH & LƯU VÀO THƯ VIỆN ĐỌC CHUNG
      const rawText =
        newBookExtractedText.trim() ||
        newBookDescription.trim() ||
        `Tác phẩm "${finalVerifiedTitle}" của tác giả ${finalVerifiedAuthor} (Đã công khai trực tiếp vào thư viện đọc chung).`;

      const paragraphs = rawText.split(/\n\s*\n/).filter(Boolean);
      const pages: { pageNumber: number; chapterTitle: string; content: string }[] = [];
      let currentChunk = "";
      let pageNum = 1;

      for (const p of paragraphs) {
        if ((currentChunk + "\n\n" + p).length > 1800 && currentChunk.trim().length > 0) {
          pages.push({
            pageNumber: pageNum,
            chapterTitle: `Trang ${pageNum} — ${finalVerifiedTitle}`,
            content: currentChunk.trim(),
          });
          pageNum++;
          currentChunk = p;
        } else {
          currentChunk = currentChunk ? `${currentChunk}\n\n${p}` : p;
        }
      }
      if (currentChunk.trim().length > 0 || pages.length === 0) {
        pages.push({
          pageNumber: pageNum,
          chapterTitle: `Trang ${pageNum} — ${finalVerifiedTitle}`,
          content: currentChunk.trim() || rawText,
        });
      }

      const bookId = isExternalUrlMode
        ? `ext-url-book-${Date.now()}`
        : newBookOriginalFileKey || `default-book-${Date.now()}`;
      const createdBook: Book = {
        id: bookId,
        title: finalVerifiedTitle,
        author: finalVerifiedAuthor,
        category: newBookCategory,
        coverUrl:
          newBookCoverUrl.trim() ||
          "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800",
        fileUrl: isExternalUrlMode ? cleanExternalUrl : newBookFileUrl.trim() || undefined,
        readUrl: isExternalUrlMode ? cleanExternalUrl : undefined,
        isExternalLink: isExternalUrlMode ? true : undefined,
        externalUrl: isExternalUrlMode ? cleanExternalUrl : undefined,
        isExternalWebBook: isExternalUrlMode ? true : undefined,
        externalWebUrl: isExternalUrlMode ? cleanExternalUrl : undefined,
        originalFileKey: isExternalUrlMode ? undefined : newBookOriginalFileKey || undefined,
        originalFileName: isExternalUrlMode ? undefined : newBookFileName || undefined,
        description:
          newBookDescription.trim() ||
          `${report.reason}${
            report.publishYear ? ` • Năm xuất bản: ${report.publishYear}` : ""
          }${report.isbn13 ? ` • ISBN-13: ${report.isbn13}` : ""}`,
        totalPages: isExternalUrlMode ? 1 : pages.length,
        currentPage: 1,
        progressPercentage: 0,
        fileType: isExternalUrlMode ? "online" : "pdf",
        sourceType: isExternalUrlMode ? "online" : "uploaded_pdf",
        status: "approved",
        isVerified: true,
        isVerifiedAuthentic: true,
        isPublic: true,
        completeness: "verified_full",
        isUnabridged: true,
        verificationSource: `Đã duyệt trực tiếp bởi Admin: ${report.bookTitleFound} — ${report.authorFound}`,
        originalSource: isExternalUrlMode
          ? cleanExternalUrl
          : report.isbn13
          ? `ISBN-13: ${report.isbn13}`
          : "Kho Sách Thư Viện Chung (Admin)",
        lastReadAt: isExternalUrlMode ? "Đọc trực tuyến" : "Chưa đọc",
        pages,
      };

      if (onAddDefaultBook) {
        await onAddDefaultBook(createdBook);
      }

      setNewBookTitle("");
      setNewBookAuthor("");
      setNewBookCategory("Văn học Việt");
      setNewBookDescription("");
      setNewBookCoverUrl("");
      setNewBookFileUrl("");
      setNewBookExternalUrl("");
      setNewBookFileName("");
      setNewBookOriginalFileKey("");
      setNewBookExtractedText("");
      showToast(
        `Đã tải lên và công khai "${createdBook.title}" vào thư viện đọc chung!`
      );
    } catch (err: any) {
      const errMsg = getFriendlyVietnameseErrorMessage(err);
      setAdminModerationError(errMsg);
      showToast(errMsg);
    } finally {
      setAdminModerationStage("");
      setIsAddingDefaultBook(false);
    }
  };

  const handleConfirmAddDefaultBook = handleAdminAddBook;

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setFormError(null);
    setSubmitSuccess(false);

    const cleanName = studentName.trim();
    const cleanClass = className.trim().toUpperCase();
    const cleanCccd = cccdNumber.replace(/\s+/g, "").trim();
    const cleanSchool = schoolCode.trim().toUpperCase();

    if (!cleanName || cleanName.length < 3) {
      setFormError("Vui lòng nhập đầy đủ Họ và tên học sinh.");
      return;
    }
    if (!cleanClass) {
      setFormError("Vui lòng nhập Lớp (Ví dụ: 9A5).");
      return;
    }
    if (!/^\d{9,12}$/.test(cleanCccd)) {
      setFormError("Số định danh cá nhân / CCCD phải gồm từ 9 đến 12 chữ số.");
      return;
    }
    if (!cleanSchool) {
      setFormError("Vui lòng nhập Mã trường hoặc Mã xác nhận tham gia thực nghiệm.");
      return;
    }
    if (!commitmentAccepted) {
      setFormError("Vui lòng tích chọn xác nhận cam kết tham gia thực nghiệm.");
      return;
    }

    const payload = {
      studentName: cleanName,
      className: cleanClass,
      cccdNumber: cleanCccd,
      schoolCode: cleanSchool,
      email: user?.email || undefined,
      uid: user?.uid || undefined,
      readingGoalMinutes,
      commitmentAccepted: true,
    };

    const saveFallbackRegistrationLocally = () => {
      const nowFormatted =
        new Date().toLocaleDateString("vi-VN") +
        " • " +
        new Date().toTimeString().slice(0, 5);
      const deterministicId = `khkt-cccd-${payload.cccdNumber}`;
      const fallbackRecord: StudentExperimentRegistration = {
        id: deterministicId,
        studentName: payload.studentName,
        className: payload.className,
        cccdNumber: payload.cccdNumber,
        schoolCode: payload.schoolCode,
        email: payload.email,
        uid: payload.uid,
        readingGoalMinutes: payload.readingGoalMinutes,
        commitmentAccepted: payload.commitmentAccepted,
        status: "pending",
        submittedAt: nowFormatted,
        updatedAtMs: Date.now(),
      };

      const existingList = readLocalKhktRegistrations();
      const baseList = existingList.length > 0 ? existingList : registrations;
      const alreadyExists = baseList.some(
        (item) => item.cccdNumber === fallbackRecord.cccdNumber
      );
      const updatedList = alreadyExists
        ? baseList.map((item) =>
            item.cccdNumber === fallbackRecord.cccdNumber
              ? { ...fallbackRecord, id: item.id }
              : item
          )
        : [fallbackRecord, ...baseList];

      const savedRecord =
        updatedList.find((item) => item.cccdNumber === fallbackRecord.cccdNumber) ||
        fallbackRecord;

      safeSetLocalStorage(
        KHKT_REGISTRATIONS_STORAGE_KEY,
        JSON.stringify(updatedList)
      );
      safeSetLocalStorage(
        "readplus_khkt_registrations_v1",
        JSON.stringify(updatedList)
      );
      safeSetLocalStorage("readplus_my_khkt_reg_id_v1", savedRecord.id);
      safeSetLocalStorage("readplus_my_khkt_cccd_v1", savedRecord.cccdNumber);

      setLocalFallbackRegistrations(updatedList);
      setLocalSubmittedRegistration(savedRecord);
    };

    setIsSubmitting(true);
    try {
      setIsManualReset(false);
      setIsEditingApproved(false);
      await onSubmitRegistration(payload);
      setLocalFallbackRegistrations(readLocalKhktRegistrations());
      setFormError(null);
      setSubmitSuccess(true);
      setStudentStatusNotice(
        "Đã gửi / cập nhật hồ sơ thực nghiệm thành công! Hệ thống đang chờ Admin phê duyệt."
      );
    } catch {
      // Nếu onSubmitRegistration ném lỗi mạng hoặc Failed to fetch, tự động lưu vào localStorage
      // (key: "readplus_khkt_registrations"), cập nhật state tại chỗ và vẫn báo thành công
      setIsManualReset(false);
      setIsEditingApproved(false);
      saveFallbackRegistrationLocally();
      setFormError(null);
      setSubmitSuccess(true);
      setStudentStatusNotice(
        "Đã lưu và gửi hồ sơ đăng ký thực nghiệm thành công!"
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // Nút phụ "Nhập lại hồ sơ mới" (Reset form & xóa cache ID cũ trên máy học sinh)
  const handleResetStudentForm = () => {
    try {
      localStorage.removeItem("readplus_my_khkt_reg_id_v1");
      localStorage.removeItem("readplus_my_khkt_cccd_v1");
    } catch {}
    window.dispatchEvent(new CustomEvent("readplus:khkt-reset-my-reg"));
    setLocalSubmittedRegistration(null);
    setIsManualReset(true);
    setIsEditingApproved(false);
    setSubmitSuccess(false);
    setFormError(null);
    setStudentStatusNotice(
      "Đã làm mới biểu mẫu và xóa mã hồ sơ cũ trên thiết bị. Em có thể nhập hồ sơ đăng ký mới."
    );
    setStudentName(user?.displayName || "");
    setClassName("9A5");
    setCccdNumber("");
    setSchoolCode("THCS-KHKT-2026");
    setCommitmentAccepted(true);
    window.setTimeout(() => {
      studentNameInputRef.current?.focus();
    }, 50);
  };

  // Nút "Kiểm tra trạng thái duyệt" cho Học sinh
  const handleCheckApprovalStatus = async () => {
    setStudentStatusNotice(null);
    if (onRefreshRegistrations) {
      await onRefreshRegistrations();
    }
    const freshLocal = readLocalKhktRegistrations();
    setLocalFallbackRegistrations(freshLocal);
    const timeStr = new Date().toTimeString().slice(0, 8);
    setStudentStatusNotice(
      `Đã đồng bộ trạng thái mới nhất từ máy chủ lúc ${timeStr}.`
    );
  };

  // Khi học sinh nhập số CCCD đủ 9-12 số khớp với hồ sơ sẵn có -> Tự động khôi phục & điền thông tin
  const handleCccdInputChange = (rawVal: string) => {
    const digits = rawVal.replace(/[^\d]/g, "");
    setCccdNumber(digits);
    if (/^\d{9,12}$/.test(digits)) {
      const existingMatch = effectiveRegistrations.find(
        (r) => r.cccdNumber.replace(/\s+/g, "").trim() === digits
      );
      if (existingMatch) {
        setIsManualReset(false);
        setStudentName(existingMatch.studentName);
        setClassName(existingMatch.className);
        setSchoolCode(existingMatch.schoolCode);
        safeSetLocalStorage("readplus_my_khkt_reg_id_v1", existingMatch.id);
        safeSetLocalStorage("readplus_my_khkt_cccd_v1", existingMatch.cccdNumber);
        window.dispatchEvent(
          new CustomEvent("readplus:khkt-restore-my-reg", {
            detail: {
              id: existingMatch.id,
              cccdNumber: existingMatch.cccdNumber,
            },
          })
        );
        setStudentStatusNotice(
          `Đã tự động tìm thấy và khôi phục hồ sơ của "${existingMatch.studentName}" (Lớp ${existingMatch.className}) theo số CCCD!`
        );
      }
    }
  };

  const handleAdminAction = async (id: string, status: RegistrationStatus) => {
    if (!isOwnerAccount) {
      return;
    }
    setReviewingId(id);
    const nowFormatted =
      new Date().toLocaleDateString("vi-VN") +
      " • " +
      new Date().toTimeString().slice(0, 5);
    const reviewNote =
      status === "approved"
        ? `Chủ nhân hệ thống (${ADMIN_EMAIL}) đã phê duyệt danh tính CCCD & Lớp. Đã cấp quyền đăng nhập và tương tác Cộng đồng.`
        : "Hồ sơ định danh CCCD hoặc Lớp chưa khớp với danh sách thực nghiệm. Vui lòng kiểm tra và gửi duyệt lại.";
    try {
      await onReviewRegistration(id, status, reviewNote);
    } catch {
      // Vẫn cập nhật cục bộ nếu mạng ngoại tuyến
    } finally {
      setLocalFallbackRegistrations((prev) => {
        const source = prev.length > 0 ? prev : effectiveRegistrations;
        const next = source.map((item) =>
          item.id === id
            ? {
                ...item,
                status,
                reviewNote,
                reviewedAt: nowFormatted,
                reviewedBy: user?.email || ADMIN_EMAIL,
                updatedAtMs: Date.now(),
              }
            : item
        );
        safeSetLocalStorage(KHKT_REGISTRATIONS_STORAGE_KEY, JSON.stringify(next));
        safeSetLocalStorage("readplus_khkt_registrations_v1", JSON.stringify(next));
        return next;
      });
      showToast(
        status === "approved"
          ? "Đã PHÊ DUYỆT học sinh! Học sinh đã có quyền đăng bài, thả tim và bình luận."
          : "Đã TỪ CHỐI hồ sơ đăng ký của học sinh."
      );
      setReviewingId(null);
    }
  };

  // Yêu cầu 4.1: Nút "Duyệt tất cả hồ sơ chờ (pending)"
  const handleApproveAllPending = async () => {
    if (!isOwnerAccount) return;
    const pendingList = effectiveRegistrations.filter((r) => r.status === "pending");
    if (pendingList.length === 0) {
      showToast("Hiện không có hồ sơ nào đang ở trạng thái Chờ duyệt (Pending).");
      return;
    }
    setIsBatchApproving(true);
    const nowFormatted =
      new Date().toLocaleDateString("vi-VN") +
      " • " +
      new Date().toTimeString().slice(0, 5);
    const reviewNote = `Chủ nhân hệ thống (${ADMIN_EMAIL}) đã phê duyệt danh tính CCCD & Lớp. Đã cấp quyền đăng nhập và tương tác Cộng đồng.`;

    try {
      for (const reg of pendingList) {
        try {
          await onReviewRegistration(reg.id, "approved", reviewNote);
        } catch {
          // Tiếp tục duyệt các hồ sơ tiếp theo kể cả khi mạng chập chờn
        }
      }
      setLocalFallbackRegistrations((prev) => {
        const source = prev.length > 0 ? prev : effectiveRegistrations;
        const next = source.map((item) =>
          item.status === "pending"
            ? {
                ...item,
                status: "approved" as RegistrationStatus,
                reviewNote,
                reviewedAt: nowFormatted,
                reviewedBy: user?.email || ADMIN_EMAIL,
                updatedAtMs: Date.now(),
              }
            : item
        );
        safeSetLocalStorage(KHKT_REGISTRATIONS_STORAGE_KEY, JSON.stringify(next));
        safeSetLocalStorage("readplus_khkt_registrations_v1", JSON.stringify(next));
        return next;
      });
      showToast(
        `Đã phê duyệt nhanh toàn bộ ${pendingList.length} hồ sơ học sinh đang chờ!`
      );
    } finally {
      setIsBatchApproving(false);
    }
  };

  // Yêu cầu 4.2: Nút "Xuất danh sách Excel (CSV)" có BOM \uFEFF hiển thị chuẩn tiếng Việt
  const handleExportExcelCsv = () => {
    if (effectiveRegistrations.length === 0) {
      showToast("Chưa có hồ sơ học sinh nào để xuất file Excel (CSV).");
      return;
    }

    const escapeCsvCell = (val: unknown): string => {
      const str = String(val ?? "").replace(/"/g, '""');
      return `"${str}"`;
    };

    const statusToVietnamese = (st: RegistrationStatus): string => {
      if (st === "approved") return "Đã duyệt (Approved)";
      if (st === "rejected") return "Từ chối (Rejected)";
      return "Chờ duyệt (Pending)";
    };

    const headers = [
      "STT",
      "Mã hồ sơ",
      "Họ và tên học sinh",
      "Lớp",
      "Số CCCD",
      "Mã trường",
      "Email",
      "Thời gian đăng ký",
      "Trạng thái",
      "Thời gian duyệt",
      "Ghi chú phê duyệt",
    ];

    const rows = effectiveRegistrations.map((reg, idx) => [
      escapeCsvCell(idx + 1),
      escapeCsvCell(reg.id),
      escapeCsvCell(reg.studentName),
      escapeCsvCell(reg.className),
      // Giữ nguyên số 0 ở đầu dãy 12 số CCCD khi mở bằng Excel
      `"=""${String(reg.cccdNumber || "").replace(/"/g, "")}"""`,
      escapeCsvCell(reg.schoolCode),
      escapeCsvCell(reg.email || ""),
      escapeCsvCell(reg.submittedAt),
      escapeCsvCell(statusToVietnamese(reg.status)),
      escapeCsvCell(reg.reviewedAt || ""),
      escapeCsvCell(reg.reviewNote || ""),
    ]);

    const csvContent =
      "\uFEFF" +
      [headers.map(escapeCsvCell).join(","), ...rows.map((r) => r.join(","))].join(
        "\r\n"
      );

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const dateStamp = getVietnamDateKey();
    link.href = url;
    link.setAttribute(
      "download",
      `Danh_Sach_Hoc_Sinh_Thuc_Nghiem_KHKT_${dateStamp}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(
      `Đã xuất danh sách ${effectiveRegistrations.length} học sinh ra file Excel (CSV) chuẩn tiếng Việt!`
    );
  };

  // Yêu cầu 4.4: Khi Admin bấm Xóa (onDeleteRegistration) -> Xóa sạch trên server/cloud lẫn localStorage và xóa luôn readplus_my_khkt_reg_id_v1 nếu trùng
  const handleAdminDeleteRegistration = async (reg: StudentExperimentRegistration) => {
    if (!isOwnerAccount) return;
    const targetId = reg.id;
    const cleanCccd = String(reg.cccdNumber || "").replace(/\s+/g, "").trim();

    // Xóa trong localFallbackRegistrations và localStorage
    setLocalFallbackRegistrations((prev) => {
      const source = prev.length > 0 ? prev : effectiveRegistrations;
      const next = source.filter(
        (item) =>
          item.id !== targetId &&
          (!cleanCccd || item.cccdNumber.replace(/\s+/g, "").trim() !== cleanCccd)
      );
      safeSetLocalStorage(KHKT_REGISTRATIONS_STORAGE_KEY, JSON.stringify(next));
      safeSetLocalStorage("readplus_khkt_registrations_v1", JSON.stringify(next));
      return next;
    });

    // Kiểm tra nếu trùng ID hoặc CCCD đang lưu trên máy hiện tại -> xóa ngay readplus_my_khkt_reg_id_v1 để test đăng ký lại trên cùng 1 máy
    try {
      const savedMyId = localStorage.getItem("readplus_my_khkt_reg_id_v1");
      const savedMyCccd = localStorage.getItem("readplus_my_khkt_cccd_v1");
      if (
        savedMyId === targetId ||
        (cleanCccd &&
          (savedMyCccd === cleanCccd || savedMyId === `khkt-cccd-${cleanCccd}`)) ||
        localSubmittedRegistration?.id === targetId ||
        (cleanCccd && localSubmittedRegistration?.cccdNumber === cleanCccd)
      ) {
        localStorage.removeItem("readplus_my_khkt_reg_id_v1");
        localStorage.removeItem("readplus_my_khkt_cccd_v1");
        setLocalSubmittedRegistration(null);
        setIsManualReset(true);
        setIsEditingApproved(false);
        setSubmitSuccess(false);
        window.dispatchEvent(new CustomEvent("readplus:khkt-reset-my-reg"));
      }
    } catch {}

    if (onDeleteRegistration) {
      await onDeleteRegistration(targetId);
    }

    showToast(
      `Đã xóa hồ sơ của học sinh "${reg.studentName}" (Lớp ${reg.className}). Học sinh có thể đăng ký lại ngay.`
    );
  };

  const filteredRegistrations = useMemo(() => {
    return effectiveRegistrations.filter((r) => {
      if (filterStatus !== "all" && r.status !== filterStatus) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        r.studentName.toLowerCase().includes(q) ||
        r.className.toLowerCase().includes(q) ||
        r.cccdNumber.includes(q) ||
        r.schoolCode.toLowerCase().includes(q)
      );
    });
  }, [effectiveRegistrations, filterStatus, searchQuery]);

  const counts = useMemo(() => {
    return {
      total: effectiveRegistrations.length,
      pending: effectiveRegistrations.filter((r) => r.status === "pending").length,
      approved: effectiveRegistrations.filter((r) => r.status === "approved").length,
      rejected: effectiveRegistrations.filter((r) => r.status === "rejected").length,
    };
  }, [effectiveRegistrations]);

  const totalCommentsCount = useMemo(() => {
    return communityPosts.reduce(
      (sum, p) => sum + (Array.isArray(p.comments) ? p.comments.length : 0),
      0
    );
  }, [communityPosts]);

  const formatCccd = (cccd: string) => {
    if (showFullCccd) return cccd;
    if (cccd.length <= 6) return cccd;
    return `${cccd.slice(0, 4)}•••••${cccd.slice(-3)}`;
  };

  return (
    <div className="space-y-6">
      {/* =====================================================================
          HEADER BANNER & CHUYỂN ĐỔI CỔNG HỌC SINH / BẢNG QUẢN TRỊ ADMIN
         ===================================================================== */}
      <div className="rounded-2xl bg-gradient-to-r from-[#1B4332] via-[#23533D] to-[#2D6A4F] text-white p-6 sm:p-7 shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-emerald-200">
              <GraduationCap className="w-4 h-4" />
              <span>HỆ THỐNG QUẢN TRỊ & PHÊ DUYỆT THỰC NGHIỆM KHKT</span>
            </div>
            <h2 className="font-serif font-bold text-2xl sm:text-3xl tracking-tight text-white">
              {activeSubTab === "admin"
                ? "Bảng Quản Trị Hệ Thống (Admin Control Panel)"
                : "Cổng Đăng Ký Học Sinh Tham Gia Thực Nghiệm"}
            </h2>
            <p className="text-xs sm:text-sm text-emerald-50/90 leading-relaxed">
              {activeSubTab === "admin"
                ? "Quyền kiểm soát tuyệt đối dành riêng cho Chủ nhân hệ thống (doanthanhsang26@gmail.com): Phê duyệt học sinh thực nghiệm, Kiểm duyệt bài viết/bình luận Cộng đồng và Khóa cứng Tủ sách mặc định."
                : "Học sinh điền thông tin định danh (Họ tên, Lớp, Số CCCD) để gửi lên Bảng Quản Trị chờ Admin phê duyệt quyền tương tác Cộng đồng."}
            </p>
          </div>

          {/* Chuyển đổi giữa Form Học sinh và Bảng Quản Trị (Chỉ hiển thị mục Quản trị khi currentUser && currentUser.email === ADMIN_EMAIL) */}
          <div className="flex flex-wrap items-center gap-2 bg-[#081C15]/40 p-1.5 rounded-xl border border-white/15 self-start lg:self-center">
            <button
              type="button"
              onClick={() => setActiveSubTab("student")}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeSubTab === "student"
                  ? "bg-white text-[#1B4332] shadow-xs"
                  : "text-emerald-100 hover:text-white"
              }`}
            >
              <IdCard className="w-4 h-4" />
              <span>Form Đăng ký Học sinh</span>
            </button>

            {isOwnerAccount && (
              <button
                type="button"
                onClick={() => setActiveSubTab("admin")}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  activeSubTab === "admin"
                    ? "bg-white text-[#1B4332] shadow-xs"
                    : "text-emerald-100 hover:text-white"
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Bảng Quản Trị (Admin)</span>
                {counts.pending > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 rounded-md bg-amber-400 text-stone-950 text-[10px] font-extrabold">
                    {counts.pending}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {adminToast && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-[#1B4332] dark:text-emerald-200 text-xs sm:text-sm font-bold flex items-center gap-2 shadow-sm">
          <CheckCircle2 className="w-4 h-4 text-[#1B4332] shrink-0" />
          <span>{adminToast}</span>
        </div>
      )}

      {/* =====================================================================
          CHẾ ĐỘ 1: FORM ĐĂNG KÝ HỌC SINH THỰC NGHIỆM & TRẠNG THÁI XÁC THỰC
         ===================================================================== */}
      {activeSubTab === "student" && (
        <div className="space-y-5">
          {/* YÊU CẦU 2: BANNER TRẠNG THÁI RÕ RÀNG CHO HỌC SINH SAU KHI GỬI */}
          {effectiveMyRegistration?.status === "pending" && (
            <div className="p-5 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border-2 border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-100 shadow-xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-400/30 text-amber-900 dark:text-amber-200 flex items-center justify-center shrink-0 mt-0.5">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-serif font-bold text-base sm:text-lg text-amber-950 dark:text-amber-100">
                        Hồ sơ đang chờ Admin phê duyệt...
                      </h4>
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-200/80 text-amber-900 text-[11px] font-extrabold">
                        Mã hồ sơ: {effectiveMyRegistration.id}
                      </span>
                    </div>
                    <p className="text-xs text-amber-900/90 dark:text-amber-200/90 leading-relaxed">
                      Hồ sơ của <strong>{effectiveMyRegistration.studentName}</strong> (Lớp{" "}
                      <strong>{effectiveMyRegistration.className}</strong> · CCCD:{" "}
                      <strong className="font-mono">
                        {effectiveMyRegistration.cccdNumber}
                      </strong>
                      ) đã được gửi lên Bảng Quản Trị lúc{" "}
                      <strong>{effectiveMyRegistration.submittedAt}</strong>. Em có thể bấm nút bên phải để kiểm tra kết quả duyệt ngay mà không cần tải lại trang, hoặc sửa lại thông tin nếu nhập sai.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCheckApprovalStatus}
                    disabled={isSyncingRegistrations}
                    className="px-3.5 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        isSyncingRegistrations ? "animate-spin" : ""
                      }`}
                    />
                    <span>
                      {isSyncingRegistrations
                        ? "Đang kiểm tra..."
                        : "Kiểm tra trạng thái duyệt"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      formBoxRef.current?.scrollIntoView({
                        behavior: "smooth",
                        block: "center",
                      });
                      window.setTimeout(() => {
                        studentNameInputRef.current?.focus();
                      }, 150);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-white dark:bg-stone-800 border border-amber-400 text-amber-900 dark:text-amber-200 hover:bg-amber-100/60 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Chỉnh sửa / Gửi lại hồ sơ</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {effectiveMyRegistration?.status === "rejected" && (
            <div className="p-5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border-2 border-rose-300 dark:border-rose-800 text-rose-950 dark:text-rose-100 shadow-xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-rose-200 text-rose-800 flex items-center justify-center shrink-0 mt-0.5">
                    <XCircle className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-serif font-bold text-base sm:text-lg text-rose-900 dark:text-rose-100">
                        Hồ sơ chưa được duyệt — Vui lòng kiểm tra và gửi duyệt lại
                      </h4>
                      <span className="px-2.5 py-0.5 rounded-full bg-rose-200 text-rose-900 text-[11px] font-extrabold">
                        Từ chối (Rejected)
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-rose-800 dark:text-rose-200">
                      Lý do từ Admin:{" "}
                      <span className="underline decoration-rose-400">
                        {effectiveMyRegistration.reviewNote ||
                          "Hồ sơ định danh CCCD hoặc Lớp chưa khớp với danh sách thực nghiệm."}
                      </span>
                    </p>
                    <p className="text-xs text-rose-700 dark:text-rose-300">
                      Biểu mẫu bên dưới đã được mở sẵn. Em hãy kiểm tra lại chính xác Họ tên, Lớp, Số CCCD rồi bấm <strong>[Gửi duyệt lại]</strong>.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    studentNameInputRef.current?.focus();
                  }}
                  className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Sửa thông tin ngay</span>
                </button>
              </div>
            </div>
          )}

          {effectiveMyRegistration?.status === "approved" && (
            <div className="p-5 rounded-2xl bg-[#F2F9F5] dark:bg-emerald-950/40 border-2 border-[#52B788] text-[#1B4332] dark:text-emerald-100 shadow-xs space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#1B4332] text-white flex items-center justify-center shrink-0 mt-0.5">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-serif font-bold text-base sm:text-lg text-[#1B4332] dark:text-emerald-200">
                        Chúc mừng! Hồ sơ Học sinh Thực nghiệm đã được phê duyệt chính thức
                      </h4>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#1B4332] text-white text-[11px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        Tích xanh xác thực
                      </span>
                    </div>
                    <p className="text-xs text-stone-700 dark:text-emerald-100/90 leading-relaxed">
                      Mã hồ sơ: <strong className="font-mono">{effectiveMyRegistration.id}</strong> · Thời gian duyệt:{" "}
                      <strong>
                        {effectiveMyRegistration.reviewedAt ||
                          effectiveMyRegistration.submittedAt}
                      </strong>
                      . Toàn bộ quyền đăng bài cảm nhận, đề cử sách, thả tim và bình luận Cộng đồng của em đã được mở khóa!
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsEditingApproved((prev) => !prev)}
                    className="px-3.5 py-2 rounded-xl bg-white dark:bg-stone-800 border border-[#74C69D] text-[#1B4332] dark:text-emerald-200 hover:bg-[#D8F3DC]/60 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>
                      {isEditingApproved
                        ? "Khóa lại thông tin"
                        : "Xin cập nhật lại thông tin"}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {studentStatusNotice && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-[#1B4332] dark:text-emerald-200 text-xs font-semibold flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1B4332] shrink-0" />
                <span>{studentStatusNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setStudentStatusNotice(null)}
                className="text-stone-400 hover:text-stone-700 text-xs font-bold cursor-pointer"
              >
                Đóng
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Cột Trái (7 cột): Biểu mẫu Đăng ký Học sinh Thực nghiệm */}
            <div
              ref={formBoxRef}
              className="lg:col-span-7 bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/90 dark:border-stone-800 p-6 shadow-2xs space-y-5"
            >
              <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-4">
                <div>
                  <h3 className="font-serif font-bold text-lg text-stone-900 dark:text-stone-100">
                    Phiếu Đăng Ký Học Sinh Thực Nghiệm KHKT
                  </h3>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Điền chính xác thông tin (hoặc nhập số CCCD đã đăng ký để tự động khôi phục hồ sơ)
                  </p>
                </div>
                <span className="text-xs font-semibold text-[#1B4332] bg-[#F2F9F5] px-2.5 py-1 rounded-lg border border-[#B7E4C7]">
                  {effectiveMyRegistration?.status === "approved" && !isEditingApproved
                    ? "Đã khóa bảo vệ"
                    : "Bắt buộc"}
                </span>
              </div>

              {formError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                  <XCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {submitSuccess && (
                <div className="p-4 rounded-xl bg-[#F2F9F5] border border-[#74C69D] text-[#1B4332] text-xs space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#2D6A4F]" />
                    <span>Đã gửi hồ sơ đăng ký thực nghiệm thành công!</span>
                  </div>
                  <p className="text-stone-600">
                    Hồ sơ của em đang ở trạng thái <strong>Chờ duyệt (Pending)</strong>. Sau khi Chủ nhân hệ thống bấm <strong>[Phê duyệt]</strong> ở Tab 1 Bảng Quản Trị, em sẽ được mở khóa quyền đăng bài, thả tim và bình luận Cộng đồng.
                  </p>
                </div>
              )}

              {(() => {
                const isInputLocked =
                  effectiveMyRegistration?.status === "approved" && !isEditingApproved;
                return (
                  <form onSubmit={handleStudentSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                      <div className="sm:col-span-8 space-y-1.5">
                        <label className="block text-xs font-bold text-stone-700 dark:text-stone-300">
                          1. Họ và tên học sinh <span className="text-rose-500">*</span>
                        </label>
                        <input
                          ref={studentNameInputRef}
                          type="text"
                          value={studentName}
                          onChange={(e) => setStudentName(e.target.value)}
                          placeholder="Ví dụ: Nguyễn Minh Khôi"
                          required
                          disabled={isInputLocked}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-[#FAFAFA] dark:bg-stone-800 text-sm font-medium text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#2D6A4F] disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                      </div>

                      <div className="sm:col-span-4 space-y-1.5">
                        <label className="block text-xs font-bold text-stone-700 dark:text-stone-300">
                          2. Lớp <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={className}
                          onChange={(e) => setClassName(e.target.value)}
                          placeholder="Ví dụ: 9A5"
                          required
                          disabled={isInputLocked}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-[#FAFAFA] dark:bg-stone-800 text-sm font-bold text-[#1B4332] dark:text-emerald-400 focus:outline-none focus:border-[#2D6A4F] disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                      <div className="sm:col-span-7 space-y-1.5">
                        <label className="block text-xs font-bold text-stone-700 dark:text-stone-300">
                          3. Số định danh cá nhân / Căn cước công dân (CCCD){" "}
                          <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative">
                          <IdCard className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={12}
                            value={cccdNumber}
                            onChange={(e) => handleCccdInputChange(e.target.value)}
                            placeholder="Nhập 12 chữ số định danh / CCCD..."
                            required
                            disabled={isInputLocked}
                            className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-[#FAFAFA] dark:bg-stone-800 text-sm font-mono font-semibold text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#2D6A4F] disabled:opacity-60 disabled:cursor-not-allowed"
                          />
                        </div>
                      </div>

                      <div className="sm:col-span-5 space-y-1.5">
                        <label className="block text-xs font-bold text-stone-700 dark:text-stone-300">
                          4. Mã trường / Xác nhận <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative">
                          <School className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={schoolCode}
                            onChange={(e) => setSchoolCode(e.target.value)}
                            placeholder="THCS-KHKT-2026"
                            required
                            disabled={isInputLocked}
                            className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-[#FAFAFA] dark:bg-stone-800 text-sm font-semibold text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#2D6A4F] disabled:opacity-60 disabled:cursor-not-allowed"
                          />
                        </div>
                      </div>
                    </div>

                    <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#F2F9F5]/80 dark:bg-stone-800/70 border border-[#B7E4C7] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={commitmentAccepted}
                        onChange={(e) => setCommitmentAccepted(e.target.checked)}
                        disabled={isInputLocked}
                        className="mt-0.5 rounded border-stone-300 text-[#1B4332] focus:ring-[#1B4332]"
                      />
                      <span className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
                        Em xác nhận thông tin Họ tên, Lớp <strong>{className || "9A5"}</strong> và Số CCCD là hoàn toàn chính xác, cam kết tham gia đọc sách và thảo luận văn minh.
                      </span>
                    </label>

                    <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={handleResetStudentForm}
                        className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                        title="Xóa mã hồ sơ cũ lưu trên máy và làm mới biểu mẫu để đăng ký mới"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Nhập lại hồ sơ mới</span>
                      </button>

                      {isInputLocked ? (
                        <button
                          type="button"
                          onClick={() => setIsEditingApproved(true)}
                          className="px-5 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-[#1B4332] text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                          <span>Mở khóa để xin cập nhật lại</span>
                        </button>
                      ) : (
                        <button
                          type="submit"
                          disabled={isSubmitting}
                          className="px-6 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs sm:text-sm font-bold flex items-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <FileCheck2 className="w-4 h-4" />
                          <span>
                            {isSubmitting
                              ? "Đang gửi hồ sơ..."
                              : effectiveMyRegistration?.status === "rejected"
                              ? "Gửi duyệt lại"
                              : effectiveMyRegistration
                              ? "Gửi lại / Cập nhật hồ sơ"
                              : "Gửi Đăng ký Tham gia Thực nghiệm"}
                          </span>
                        </button>
                      )}
                    </div>
                  </form>
                );
              })()}
            </div>

            {/* Cột Phải (5 cột): Thẻ Định Danh Học Sinh Thực Nghiệm chính thức */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/90 dark:border-stone-800 p-6 shadow-2xs space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-stone-400">
                    THẺ ĐỊNH DANH HỌC SINH KHKT
                  </span>
                  <div className="flex items-center gap-1.5">
                    {onRefreshRegistrations && (
                      <button
                        type="button"
                        onClick={handleCheckApprovalStatus}
                        disabled={isSyncingRegistrations}
                        title="Làm mới trạng thái phê duyệt từ máy chủ"
                        className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-500 hover:text-[#1B4332] hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            isSyncingRegistrations ? "animate-spin text-[#1B4332]" : ""
                          }`}
                        />
                      </button>
                    )}
                    {effectiveMyRegistration?.status === "approved" && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1B4332] bg-[#D8F3DC] px-2.5 py-1 rounded-lg">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Đã duyệt (Approved)
                      </span>
                    )}
                    {effectiveMyRegistration?.status === "pending" && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 bg-amber-100 px-2.5 py-1 rounded-lg">
                        <Clock className="w-3.5 h-3.5" />
                        Chờ duyệt (Pending)
                      </span>
                    )}
                    {effectiveMyRegistration?.status === "rejected" && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-800 bg-rose-100 px-2.5 py-1 rounded-lg">
                        <XCircle className="w-3.5 h-3.5" />
                        Từ chối (Rejected)
                      </span>
                    )}
                    {!effectiveMyRegistration && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-stone-500 bg-stone-100 px-2.5 py-1 rounded-lg">
                        Chưa gửi hồ sơ
                      </span>
                    )}
                  </div>
                </div>

                {effectiveMyRegistration ? (
                  <div
                    className={`p-4 rounded-xl border space-y-3 ${
                      effectiveMyRegistration.status === "approved"
                        ? "bg-gradient-to-br from-[#F2F9F5] to-[#D8F3DC]/40 dark:from-stone-800 dark:to-emerald-950/30 border-[#74C69D]"
                        : "bg-[#FAFAFA] dark:bg-stone-800/80 border-stone-200/80 dark:border-stone-700"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-base font-bold text-stone-900 dark:text-stone-100">
                            {effectiveMyRegistration.studentName}
                          </span>
                          {effectiveMyRegistration.status === "approved" && (
                            <span
                              title="Tích xanh xác thực Học sinh Thực nghiệm KHKT"
                              className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-[#1B4332] text-white"
                            >
                              <Check className="w-3 h-3 stroke-[3]" />
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-[#2D6A4F]">
                          Lớp: {effectiveMyRegistration.className} · Mã trường:{" "}
                          {effectiveMyRegistration.schoolCode}
                        </div>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-[#1B4332] text-white font-serif font-bold flex items-center justify-center text-sm">
                        {effectiveMyRegistration.className}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-stone-200/70 dark:border-stone-700 text-xs">
                      <div>
                        <span className="text-stone-400 block">Mã hồ sơ KHKT:</span>
                        <strong className="font-mono text-[#1B4332] dark:text-emerald-300">
                          {effectiveMyRegistration.id}
                        </strong>
                      </div>
                      <div>
                        <span className="text-stone-400 block">Số CCCD:</span>
                        <strong className="font-mono text-stone-800 dark:text-stone-200">
                          {effectiveMyRegistration.cccdNumber.slice(0, 4)}•••••
                          {effectiveMyRegistration.cccdNumber.slice(-3)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-stone-400 block">Thời gian đăng ký:</span>
                        <strong className="text-stone-800 dark:text-stone-200">
                          {effectiveMyRegistration.submittedAt}
                        </strong>
                      </div>
                      <div>
                        <span className="text-stone-400 block">Thời gian duyệt:</span>
                        <strong className="text-stone-800 dark:text-stone-200">
                          {effectiveMyRegistration.reviewedAt ||
                            (effectiveMyRegistration.status === "approved"
                              ? effectiveMyRegistration.submittedAt
                              : "Đang chờ duyệt")}
                        </strong>
                      </div>
                    </div>

                    {effectiveMyRegistration.status === "approved" && (
                      <div className="p-3 rounded-lg bg-white/90 dark:bg-stone-900/80 border border-[#74C69D] text-[#1B4332] dark:text-emerald-200 text-xs space-y-1">
                        <div className="font-bold flex items-center gap-1.5">
                          <Unlock className="w-3.5 h-3.5 shrink-0" />
                          <span>Thẻ Định Danh Chính Thức · Đã mở khóa Cộng đồng</span>
                        </div>
                        <p className="text-[11px] text-stone-700 dark:text-stone-300 leading-relaxed">
                          {effectiveMyRegistration.reviewNote ||
                            "Hồ sơ của em đã được Admin phê duyệt. Em có thể đăng bài cảm nhận, đề cử sách, thả tim và bình luận."}
                        </p>
                      </div>
                    )}

                    {effectiveMyRegistration.status === "pending" && (
                      <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-2">
                        <div className="font-bold flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>Đang chờ Admin phê duyệt trực tuyến</span>
                        </div>
                        <p className="text-[11px] text-amber-800 leading-relaxed">
                          Ngay khi Admin bấm <strong>[Phê duyệt]</strong> trên Bảng Quản Trị, trạng thái tại đây sẽ tự động chuyển sang <strong>Đã duyệt (Approved)</strong>.
                        </p>
                        <button
                          type="button"
                          onClick={handleCheckApprovalStatus}
                          disabled={isSyncingRegistrations}
                          className="w-full py-1.5 rounded-lg bg-amber-200/80 hover:bg-amber-300/80 text-amber-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              isSyncingRegistrations ? "animate-spin" : ""
                            }`}
                          />
                          <span>Kiểm tra trạng thái duyệt ngay</span>
                        </button>
                      </div>
                    )}

                    {effectiveMyRegistration.status === "rejected" && (
                      <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-1.5">
                        <div className="font-bold flex items-center gap-1.5">
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>Lý do từ chối phê duyệt:</span>
                        </div>
                        <p className="text-[11px] text-rose-800 font-medium leading-relaxed">
                          {effectiveMyRegistration.reviewNote ||
                            "Thông tin Họ tên, Lớp hoặc CCCD chưa khớp với danh sách thực nghiệm. Em hãy chỉnh sửa ở biểu mẫu bên trái và bấm Gửi duyệt lại."}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-6 rounded-xl bg-[#FAFAFA] dark:bg-stone-800/50 border border-dashed border-stone-300 dark:border-stone-700 text-center space-y-2">
                    <UserCheck className="w-7 h-7 text-stone-400 mx-auto" />
                    <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                      Bạn chưa đăng ký danh tính Học sinh Thực nghiệm
                    </p>
                    <p className="text-[11px] text-stone-500">
                      Hãy điền biểu mẫu bên trái để gửi thông tin lên Bảng Quản Trị chờ Admin phê duyệt (hoặc nhập số CCCD đã đăng ký để khôi phục).
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          CHẾ ĐỘ 2: BẢNG QUẢN TRỊ (ADMIN CONTROL PANEL) - 3 TAB KIỂM SOÁT TUYỆT ĐỐI
         ===================================================================== */}
      {activeSubTab === "admin" && (
        <div className="space-y-6">
          {/* Cổng Bảo mật Quản trị viên Hệ thống (Route/Component Security Guard) */}
          {!isOwnerAccount ? (
            <div className="bg-white dark:bg-stone-900 rounded-2xl border-2 border-amber-300 dark:border-amber-800 p-8 text-center max-w-2xl mx-auto space-y-5 shadow-sm">
              <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                <Lock className="w-7 h-7" />
              </div>
              <div className="space-y-2">
                <h3 className="font-serif font-bold text-xl text-stone-900 dark:text-stone-100">
                  Yêu cầu quyền Quản trị viên (Admin)
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                  Trang Quản trị hệ thống chỉ cho phép tài khoản Quản trị viên (Admin) thao tác. Vui lòng đăng nhập bằng tài khoản Quản trị viên của bạn.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => openLoginModal()}
                  className="px-5 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Đăng nhập tài khoản Quản trị</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSubTab("student");
                    if (onReturnHome) {
                      onReturnHome();
                    }
                  }}
                  className="px-4 py-2.5 rounded-xl text-stone-500 hover:text-stone-800 text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  <span>Quay về Trang chủ</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200/90 dark:border-stone-800 shadow-2xs overflow-hidden">
              {/* Thanh trạng thái Chủ nhân Hệ thống & 3 Tab Quản lý chính */}
              <div className="p-5 sm:p-6 border-b border-stone-200/80 dark:border-stone-800 bg-[#F4F7F5] dark:bg-stone-800/50 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-[#1B4332] text-white flex items-center justify-center">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-serif font-bold text-lg text-stone-900 dark:text-stone-100">
                          Admin Control Panel · Quyền Kiểm Soát Hệ Thống
                        </h3>
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#1B4332] text-[11px] font-bold">
                          {user?.email || ADMIN_EMAIL}
                        </span>
                      </div>
                      <p className="text-xs text-stone-500">
                        Quản lý tập trung Học sinh thực nghiệm, Kiểm duyệt Cộng đồng & Khóa cứng Tủ sách mặc định
                      </p>
                    </div>
                  </div>
                </div>

                {/* 3 TAB QUẢN LÝ CHÍNH */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setAdminControlTab("tab1_students")}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                      adminControlTab === "tab1_students"
                        ? "bg-[#1B4332] text-white border-[#1B4332] shadow-sm"
                        : "bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:border-[#2D6A4F]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <GraduationCap className="w-5 h-5 shrink-0" />
                      <div>
                        <div className="text-xs font-bold">
                          Tab 1: Phê duyệt học sinh thực nghiệm
                        </div>
                        <div
                          className={`text-[11px] ${
                            adminControlTab === "tab1_students"
                              ? "text-emerald-100"
                              : "text-stone-500"
                          }`}
                        >
                          Duyệt Họ tên, Lớp, CCCD ({counts.total} hồ sơ)
                        </div>
                      </div>
                    </div>
                    {counts.pending > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-400 text-stone-950 text-xs font-extrabold">
                        {counts.pending} chờ
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setAdminControlTab("tab2_community")}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                      adminControlTab === "tab2_community"
                        ? "bg-[#1B4332] text-white border-[#1B4332] shadow-sm"
                        : "bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:border-[#2D6A4F]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <MessageSquare className="w-5 h-5 shrink-0" />
                      <div>
                        <div className="text-xs font-bold">
                          Tab 2: Kiểm duyệt Bài viết & Bình luận
                        </div>
                        <div
                          className={`text-[11px] ${
                            adminControlTab === "tab2_community"
                              ? "text-emerald-100"
                              : "text-stone-500"
                          }`}
                        >
                          {communityPosts.length} bài viết · {totalCommentsCount} bình luận
                        </div>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAdminControlTab("tab3_bookshelf")}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                      adminControlTab === "tab3_bookshelf"
                        ? "bg-[#1B4332] text-white border-[#1B4332] shadow-sm"
                        : "bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 border-stone-200 dark:border-stone-700 hover:border-[#2D6A4F]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <BookMarked className="w-5 h-5 shrink-0" />
                      <div>
                        <div className="text-xs font-bold">
                          Tab 3: Quản lý Tủ sách mặc định
                        </div>
                        <div
                          className={`text-[11px] ${
                            adminControlTab === "tab3_bookshelf"
                              ? "text-emerald-100"
                              : "text-stone-500"
                          }`}
                        >
                          {isCatalogLocked ? "Đã khóa cứng (Chặn AI)" : "Đang mở"}
                        </div>
                      </div>
                    </div>
                    <Lock className="w-4 h-4 shrink-0" />
                  </button>
                </div>
              </div>

              {/* =================================================================
                  NỘI DUNG TAB 1: PHÊ DUYỆT HỌC SINH THỰC NGHIỆM
                 ================================================================= */}
              {adminControlTab === "tab1_students" && (
                <div className="p-5 sm:p-6 space-y-5">
                  {/* Thống kê nhanh 4 thẻ */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl bg-[#FAFAFA] dark:bg-stone-800 border border-stone-200/80 dark:border-stone-700">
                      <span className="text-[11px] font-semibold text-stone-500 block">
                        Tổng số đăng ký
                      </span>
                      <strong className="text-xl font-bold text-stone-900 dark:text-stone-100 tabular-nums">
                        {counts.total} học sinh
                      </strong>
                    </div>
                    <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
                      <span className="text-[11px] font-semibold text-amber-800 block">
                        Chờ duyệt (Pending)
                      </span>
                      <strong className="text-xl font-bold text-amber-900 tabular-nums">
                        {counts.pending} hồ sơ
                      </strong>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#F2F9F5] border border-[#B7E4C7]">
                      <span className="text-[11px] font-semibold text-[#1B4332] block">
                        Đã duyệt (Approved)
                      </span>
                      <strong className="text-xl font-bold text-[#1B4332] tabular-nums">
                        {counts.approved} học sinh
                      </strong>
                    </div>
                    <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200">
                      <span className="text-[11px] font-semibold text-rose-800 block">
                        Từ chối (Rejected)
                      </span>
                      <strong className="text-xl font-bold text-rose-900 tabular-nums">
                        {counts.rejected} hồ sơ
                      </strong>
                    </div>
                  </div>

                  {/* Bộ lọc, Tìm kiếm & Thanh công cụ KHKT (Duyệt tất cả, Xuất Excel CSV, Làm mới) */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: "all", label: `Tất cả (${counts.total})` },
                          { id: "pending", label: `Chờ duyệt (${counts.pending})` },
                          { id: "approved", label: `Đã duyệt (${counts.approved})` },
                          { id: "rejected", label: `Từ chối (${counts.rejected})` },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setFilterStatus(tab.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            filterStatus === tab.id
                              ? "bg-[#1B4332] text-white"
                              : "bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Nút 1: Duyệt tất cả hồ sơ chờ (pending) */}
                      <button
                        type="button"
                        onClick={handleApproveAllPending}
                        disabled={isBatchApproving || counts.pending === 0}
                        className="px-3 py-1.5 rounded-lg bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Phê duyệt nhanh toàn bộ hồ sơ đang ở trạng thái chờ duyệt"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>
                          {isBatchApproving
                            ? "Đang duyệt tất cả..."
                            : `Duyệt tất cả hồ sơ chờ (${counts.pending})`}
                        </span>
                      </button>

                      {/* Nút 2: Xuất danh sách Excel (CSV) chuẩn tiếng Việt có BOM */}
                      <button
                        type="button"
                        onClick={handleExportExcelCsv}
                        disabled={counts.total === 0}
                        className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Xuất bảng danh sách học sinh thực nghiệm ra file Excel (CSV UTF-8 có BOM)"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Xuất danh sách Excel (CSV)</span>
                      </button>

                      {/* Nút 3: Làm mới danh sách */}
                      {onRefreshRegistrations && (
                        <button
                          type="button"
                          onClick={async () => {
                            await onRefreshRegistrations();
                            showToast("Đã đồng bộ danh sách hồ sơ mới nhất từ Cloud & Server!");
                          }}
                          disabled={isSyncingRegistrations}
                          className="px-3 py-1.5 rounded-lg bg-[#F2F9F5] hover:bg-[#D8F3DC] border border-[#74C69D] text-xs font-bold text-[#1B4332] flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              isSyncingRegistrations ? "animate-spin" : ""
                            }`}
                          />
                          <span>
                            {isSyncingRegistrations ? "Đang đồng bộ..." : "Làm mới danh sách"}
                          </span>
                          {lastSyncedAt && (
                            <span className="text-[10px] font-medium text-[#2D6A4F] hidden md:inline">
                              ({lastSyncedAt})
                            </span>
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowFullCccd(!showFullCccd)}
                        className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-300 flex items-center gap-1.5 hover:bg-stone-50 cursor-pointer"
                      >
                        {showFullCccd ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                        <span>{showFullCccd ? "Ẩn bớt CCCD" : "Hiện đủ 12 số CCCD"}</span>
                      </button>

                      <div className="relative w-52">
                        <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Tìm tên, lớp 9A5, CCCD..."
                          className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-[#FAFAFA] dark:bg-stone-800 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#2D6A4F]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Bảng Danh sách Học sinh đăng ký */}
                  <div className="overflow-x-auto border border-stone-200/80 dark:border-stone-800 rounded-xl">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#F4F7F5] dark:bg-stone-800/60 border-b border-stone-200 dark:border-stone-800 text-[11px] font-bold text-[#1B4332] dark:text-emerald-400 uppercase tracking-wider">
                          <th className="py-3.5 px-4">Họ và tên học sinh</th>
                          <th className="py-3.5 px-4">Lớp</th>
                          <th className="py-3.5 px-4">Số CCCD / Định danh</th>
                          <th className="py-3.5 px-4">Thời gian đăng ký</th>
                          <th className="py-3.5 px-4">Trạng thái</th>
                          <th className="py-3.5 px-4 text-right">Hành động Phê duyệt</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-200/70 dark:divide-stone-800 text-xs sm:text-sm">
                        {filteredRegistrations.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-10 px-6 text-center text-stone-500">
                              Chưa có hồ sơ học sinh nào trong danh sách này. Khi học sinh điền Form Đăng ký Thực nghiệm, thông tin sẽ lập tức xuất hiện tại đây để bạn duyệt.
                            </td>
                          </tr>
                        ) : (
                          filteredRegistrations.map((reg) => (
                            <tr
                              key={reg.id}
                              className="hover:bg-stone-50/80 dark:hover:bg-stone-800/40 transition-colors"
                            >
                              <td className="py-4 px-4 align-middle">
                                <div className="font-bold text-stone-900 dark:text-stone-100">
                                  {reg.studentName}
                                </div>
                                <div className="text-[11px] text-stone-500">
                                  Mã trường: {reg.schoolCode}
                                </div>
                              </td>

                              <td className="py-4 px-4 align-middle">
                                <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#F2F9F5] text-[#1B4332] font-bold text-xs border border-[#B7E4C7]">
                                  Lớp {reg.className}
                                </span>
                              </td>

                              <td className="py-4 px-4 align-middle font-mono font-semibold text-stone-800 dark:text-stone-200 tabular-nums">
                                {formatCccd(reg.cccdNumber)}
                              </td>

                              <td className="py-4 px-4 align-middle text-xs text-stone-600 dark:text-stone-400 tabular-nums">
                                {reg.submittedAt}
                              </td>

                              <td className="py-4 px-4 align-middle">
                                {reg.status === "approved" && (
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1B4332] bg-[#D8F3DC] px-2.5 py-1 rounded-lg">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Đã duyệt (Approved)
                                  </span>
                                )}
                                {reg.status === "pending" && (
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 bg-amber-100 px-2.5 py-1 rounded-lg">
                                    <Clock className="w-3.5 h-3.5" />
                                    Chờ duyệt (Pending)
                                  </span>
                                )}
                                {reg.status === "rejected" && (
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-800 bg-rose-100 px-2.5 py-1 rounded-lg">
                                    <XCircle className="w-3.5 h-3.5" />
                                    Từ chối (Rejected)
                                  </span>
                                )}
                              </td>

                              <td className="py-4 px-4 align-middle text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={
                                      reviewingId === reg.id || reg.status === "approved"
                                    }
                                    onClick={() => handleAdminAction(reg.id, "approved")}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer ${
                                      reg.status === "approved"
                                        ? "bg-stone-100 text-stone-400 cursor-not-allowed"
                                        : "bg-[#1B4332] hover:bg-[#2D6A4F] text-white shadow-2xs"
                                    }`}
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Phê duyệt</span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={
                                      reviewingId === reg.id || reg.status === "rejected"
                                    }
                                    onClick={() => handleAdminAction(reg.id, "rejected")}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all cursor-pointer ${
                                      reg.status === "rejected"
                                        ? "bg-stone-100 text-stone-400 cursor-not-allowed"
                                        : "bg-white border border-rose-300 text-rose-700 hover:bg-rose-50"
                                    }`}
                                  >
                                    <X className="w-3.5 h-3.5" />
                                    <span>Từ chối</span>
                                  </button>

                                  {onDeleteRegistration && (
                                    <button
                                      type="button"
                                      onClick={() => handleAdminDeleteRegistration(reg)}
                                      className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                      title="Xóa sạch hồ sơ này (trên Server, Cloud và LocalStorage)"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* =================================================================
                      BIÊN BẢN XÁC MINH ĐỌC SÁCH GIẤY QUA CAMERA & AI (MINH CHỨNG KHKT)
                     ================================================================= */}
                  <div className="pt-4 border-t border-stone-200 dark:border-stone-800 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-[#1B4332] text-white flex items-center justify-center shrink-0">
                          <Camera className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-serif font-bold text-sm sm:text-base text-stone-900 dark:text-stone-100">
                              Biên Bản Xác Minh Đọc Sách Giấy Mượn Thư Viện (Camera & Chấm Điểm AI)
                            </h4>
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#1B4332] text-xs font-extrabold">
                              {paperSessions.length} phiên đọc
                            </span>
                          </div>
                          <p className="text-xs text-stone-500">
                            Kiểm tra minh chứng ảnh chụp trang sách, 3 câu trả lời xác minh nội dung và Điểm tin cậy AI của học sinh
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={refreshPaperSessions}
                          disabled={isSyncingPaperSessions}
                          className="px-3 py-1.5 rounded-lg bg-[#F2F9F5] hover:bg-[#D8F3DC] border border-[#74C69D] text-xs font-bold text-[#1B4332] flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              isSyncingPaperSessions ? "animate-spin" : ""
                            }`}
                          />
                          <span>Đồng bộ minh chứng</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleExportPaperSessionsCsv}
                          disabled={paperSessions.length === 0}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Xuất Báo Cáo Đọc Sách Giấy (CSV)</span>
                        </button>
                      </div>
                    </div>

                    {paperSessions.length === 0 ? (
                      <div className="p-6 rounded-xl bg-[#FAFAFA] dark:bg-stone-800/50 border border-dashed border-stone-200 dark:border-stone-700 text-center text-xs text-stone-500">
                        Chưa có biên bản xác minh đọc sách giấy nào. Khi học sinh đọc sách mượn thư viện qua Camera và hoàn thành 3 câu hỏi xác minh AI (&gt;= 60%), hồ sơ sẽ tự động hiển thị tại đây.
                      </div>
                    ) : (
                      <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
                        {paperSessions.map((session) => (
                          <div
                            key={session.id}
                            className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-stone-800/60 border border-stone-200/90 dark:border-stone-700 space-y-3"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="flex items-start gap-3">
                                {session.pageSnapshotDataUrl || session.snapshotDataUrl ? (
                                  <img
                                    src={session.pageSnapshotDataUrl || session.snapshotDataUrl}
                                    alt={session.bookTitle}
                                    className="w-20 h-14 object-cover rounded-lg border border-emerald-300 shrink-0"
                                  />
                                ) : (
                                  <div className="w-14 h-14 rounded-lg bg-emerald-50 text-[#1B4332] flex items-center justify-center shrink-0">
                                    <School className="w-5 h-5" />
                                  </div>
                                )}
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-bold text-sm text-stone-900 dark:text-stone-100">
                                      {session.bookTitle}
                                    </span>
                                    <span className="text-xs text-stone-500">
                                      — {session.author}
                                    </span>
                                    {typeof session.verificationScore === "number" && (
                                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#1B4332] text-xs font-extrabold">
                                        Điểm xác minh AI: {session.verificationScore}%
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600 dark:text-stone-300">
                                    <span className="font-semibold text-[#1B4332] dark:text-emerald-400">
                                      Học sinh: {session.studentName || "Học sinh thực nghiệm"}{" "}
                                      {session.studentClass ? `(Lớp ${session.studentClass})` : ""}
                                    </span>
                                    <span>•</span>
                                    <span>
                                      Đọc:{" "}
                                      <strong>
                                        Trang {session.fromPage || 1} → Trang {session.toPage || 1}
                                      </strong>{" "}
                                      ({session.pagesReadCount || 1} trang)
                                    </span>
                                    {session.libraryBookCode && (
                                      <>
                                        <span>•</span>
                                        <span className="font-mono font-semibold">
                                          Mã TV: {session.libraryBookCode}
                                        </span>
                                      </>
                                    )}
                                    <span>•</span>
                                    <strong className="text-emerald-700 dark:text-emerald-400">
                                      +{session.durationMinutes} phút
                                    </strong>
                                    <span className="text-stone-400">({session.completedAt})</span>
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5">
                                {(session.pageSnapshotDataUrl || session.snapshotDataUrl) && (
                                  <a
                                    href={session.pageSnapshotDataUrl || session.snapshotDataUrl}
                                    download={`minh-chung-trang-sach-${session.id}.jpg`}
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#1B4332] text-xs font-bold flex items-center gap-1"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>Tải ảnh trang sách</span>
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await deletePaperReadingSessionEverywhere(session.id);
                                    setPaperSessions((prev) =>
                                      prev.filter((s) => s.id !== session.id)
                                    );
                                    showToast("Đã xóa biên bản đọc sách giấy.");
                                  }}
                                  className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 cursor-pointer"
                                  title="Xóa biên bản này"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            {/* 3 Câu trả lời xác minh của học sinh */}
                            {(session.q1Summary || session.q2Detail || session.q3Reflection) && (
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-2 border-t border-stone-200/80 dark:border-stone-700 text-xs">
                                <div className="p-2.5 rounded-lg bg-white dark:bg-stone-900 border border-stone-200/70 dark:border-stone-700">
                                  <strong className="text-[#1B4332] dark:text-emerald-400 block mb-0.5">
                                    Câu 1 (Tóm tắt Tr.{session.fromPage || 1}–{session.toPage || 1}):
                                  </strong>
                                  <p className="text-stone-700 dark:text-stone-300 leading-relaxed">
                                    {session.q1Summary || "—"}
                                  </p>
                                </div>
                                <div className="p-2.5 rounded-lg bg-white dark:bg-stone-900 border border-stone-200/70 dark:border-stone-700">
                                  <strong className="text-[#1B4332] dark:text-emerald-400 block mb-0.5">
                                    Câu 2 (Chi tiết xác thực Tr.{session.toPage || "cuối"}):
                                  </strong>
                                  <p className="text-stone-700 dark:text-stone-300 leading-relaxed">
                                    {session.q2Detail || "—"}
                                  </p>
                                </div>
                                <div className="p-2.5 rounded-lg bg-white dark:bg-stone-900 border border-stone-200/70 dark:border-stone-700">
                                  <strong className="text-[#1B4332] dark:text-emerald-400 block mb-0.5">
                                    Câu 3 (Bài học / Cảm nhận):
                                  </strong>
                                  <p className="text-stone-700 dark:text-stone-300 leading-relaxed">
                                    {session.q3Reflection || "—"}
                                  </p>
                                </div>
                              </div>
                            )}

                            {session.verificationFeedback && (
                              <div className="px-3 py-1.5 rounded-lg bg-emerald-50/80 dark:bg-emerald-950/40 text-[#1B4332] dark:text-emerald-300 text-xs">
                                <strong>Đánh giá AI:</strong> {session.verificationFeedback}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* =================================================================
                  NỘI DUNG TAB 2: KIỂM DUYỆT BÀI VIẾT & BÌNH LUẬN CỘNG ĐỒNG
                 ================================================================= */}
              {adminControlTab === "tab2_community" && (
                <div className="p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200/80 dark:border-stone-800 pb-4">
                    <div>
                      <h4 className="font-serif font-bold text-base sm:text-lg text-stone-900 dark:text-stone-100">
                        Kiểm duyệt Bài viết Cảm nhận, Đề cử & Bình luận Cộng đồng
                      </h4>
                      <p className="text-xs text-stone-500">
                        Toàn bộ bài đăng và bình luận của học sinh đều được liệt kê tại đây. Bấm [Xóa bài viết] hoặc [Xóa bình luận] để xử lý ngay lập tức.
                      </p>
                    </div>

                    {onClearAllCommunity &&
                      (communityPosts.length > 0 || communityNominations.length > 0) && (
                        <button
                          type="button"
                          onClick={async () => {
                            await onClearAllCommunity();
                            showToast(
                              "Đã xóa sạch toàn bộ dữ liệu Cộng đồng về trạng thái trống ([])."
                            );
                          }}
                          className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Xóa sạch toàn bộ Cộng đồng (Reset `[]`)</span>
                        </button>
                      )}
                  </div>

                  {communityPosts.length === 0 ? (
                    <div className="p-10 rounded-xl bg-[#FAFAFA] dark:bg-stone-800/50 border border-dashed border-stone-200 dark:border-stone-700 text-center space-y-2">
                      <CheckCircle2 className="w-8 h-8 text-[#1B4332] mx-auto" />
                      <p className="text-sm font-bold text-stone-800 dark:text-stone-200">
                        Diễn đàn Cộng đồng hiện đang trống hoàn toàn (`[]`)
                      </p>
                      <p className="text-xs text-stone-500 max-w-md mx-auto">
                        Không có bài viết hay bình luận mẫu nào. Khi học sinh đã được duyệt đăng bài mới, nội dung sẽ xuất hiện tại đây để bạn kiểm duyệt.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {communityPosts.map((post) => (
                        <div
                          key={post.id}
                          className="p-4 sm:p-5 rounded-xl bg-[#FAFAFA] dark:bg-stone-800/60 border border-stone-200/90 dark:border-stone-700 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2 text-xs">
                                <strong className="text-stone-900 dark:text-stone-100 font-bold">
                                  {post.authorName}
                                </strong>
                                {post.authorClass && (
                                  <span className="px-2 py-0.5 rounded bg-[#D8F3DC] text-[#1B4332] font-bold text-[11px]">
                                    Lớp {post.authorClass}
                                  </span>
                                )}
                                <span className="text-stone-400">·</span>
                                <span className="text-stone-500">{post.createdAt}</span>
                              </div>
                              <div className="text-xs font-semibold text-[#2D6A4F] mt-0.5">
                                Sách: {post.bookTitle} ({post.bookAuthor})
                              </div>
                            </div>

                            {onDeleteCommunityPost && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteCommunityPost(post.id);
                                  showToast(`Đã xóa bài viết "${post.title}".`);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Xóa bài viết</span>
                              </button>
                            )}
                          </div>

                          <div className="space-y-1">
                            <h5 className="font-serif font-bold text-sm sm:text-base text-stone-900 dark:text-stone-100">
                              {post.title}
                            </h5>
                            <p className="text-xs sm:text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
                              {post.content}
                            </p>
                          </div>

                          {/* Danh sách bình luận thuộc bài viết này */}
                          {(post.comments || []).length > 0 && (
                            <div className="pt-3 border-t border-stone-200/80 dark:border-stone-700 space-y-2">
                              <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider block">
                                Bình luận trong bài viết ({post.comments.length}):
                              </span>
                              {post.comments.map((cmt) => (
                                <div
                                  key={cmt.id}
                                  className="p-3 rounded-lg bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-700 flex items-center justify-between gap-3 text-xs"
                                >
                                  <div className="space-y-0.5">
                                    <div className="flex items-center gap-2">
                                      <strong className="text-stone-900 dark:text-stone-100">
                                        {cmt.authorName}
                                      </strong>
                                      {cmt.authorClass && (
                                        <span className="text-[#1B4332] font-semibold">
                                          (Lớp {cmt.authorClass})
                                        </span>
                                      )}
                                      <span className="text-stone-400">{cmt.createdAt}</span>
                                    </div>
                                    <p className="text-stone-700 dark:text-stone-300">
                                      {cmt.content}
                                    </p>
                                  </div>

                                  {onDeleteCommunityComment && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await onDeleteCommunityComment(post.id, cmt.id);
                                        showToast("Đã xóa bình luận vi phạm.");
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>Xóa bình luận</span>
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* =================================================================
                  NỘI DUNG TAB 3: QUẢN LÝ & KHÓA CỨNG TỦ SÁCH MẶC ĐỊNH
                 ================================================================= */}
              {adminControlTab === "tab3_bookshelf" && (
                <div className="p-5 sm:p-6 space-y-6">
                  {/* Thanh công cụ Quản lý Kho Sách Mặc Định: Nút [+ Thêm sách mới vào kho] & Khóa cứng */}
                  <div className="p-5 rounded-2xl bg-[#F2F9F5] dark:bg-stone-800 border border-[#74C69D] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="w-11 h-11 rounded-xl bg-[#1B4332] text-white flex items-center justify-center shrink-0">
                        {isCatalogLocked ? (
                          <Lock className="w-5 h-5" />
                        ) : (
                          <Unlock className="w-5 h-5" />
                        )}
                      </div>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-serif font-bold text-base sm:text-lg text-[#1B4332] dark:text-emerald-300">
                            Quản lý Kho Sách Mặc Định (Quyền Tuyệt Đối của Admin)
                          </h4>
                          <span className="px-2.5 py-0.5 rounded-full bg-[#1B4332] text-white text-[10px] font-bold uppercase">
                            {isCatalogLocked ? "ĐÃ KHÓA CHẶN AI" : "ĐANG MỞ"}
                          </span>
                        </div>
                        <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed max-w-2xl">
                          Chỉ giữ lại duy nhất các tác phẩm PDF mặc định do Chủ nhân cấu hình. Bạn có toàn quyền <strong>[+ Thêm sách mới vào kho]</strong> hoặc <strong>[Xóa sách]</strong> vĩnh viễn khỏi hệ thống.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setIsAddBookFormOpen((prev) => !prev)}
                        className="px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>+ Thêm sách mới vào kho</span>
                      </button>

                      {onToggleCatalogLock && (
                        <button
                          type="button"
                          onClick={async () => {
                            await onToggleCatalogLock(!isCatalogLocked);
                            showToast(
                              !isCatalogLocked
                                ? "Đã KHÓA CỨNG Tủ sách mặc định: Chặn tuyệt đối AI tự chèn sách."
                                : "Đã tạm mở khóa Tủ sách."
                            );
                          }}
                          className={`px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border ${
                            isCatalogLocked
                              ? "bg-white border-[#1B4332] text-[#1B4332]"
                              : "bg-amber-600 border-amber-600 text-white"
                          }`}
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>
                            {isCatalogLocked ? "Đang Khóa AI" : "Bật Khóa AI"}
                          </span>
                        </button>
                      )}

                      {onResetDefaultBookshelf && (
                        <button
                          type="button"
                          onClick={() => {
                            onResetDefaultBookshelf();
                            showToast(
                              "Đã khôi phục Kho sách về 2 file PDF gốc mặc định (Số Đỏ & Tắt Đèn)!"
                            );
                          }}
                          className="px-3.5 py-2.5 rounded-xl bg-white border border-stone-300 text-stone-700 hover:bg-stone-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Khôi phục 2 PDF gốc</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* KHUNG NHẬP LIỆU / MODAL THÊM SÁCH MẶC ĐỊNH MỚI VÀO KHO */}
                  {isAddBookFormOpen && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleAdminAddBook(e);
                      }}
                      className="p-5 sm:p-6 rounded-2xl bg-[#FAFAFA] dark:bg-stone-800/90 border-2 border-[#1B4332] space-y-4 shadow-md"
                    >
                      <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-700 pb-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-[#1B4332] text-white flex items-center justify-center shrink-0">
                            <ShieldCheck className="w-4 h-4" />
                          </div>
                          <div>
                            <h5 className="font-serif font-bold text-base text-stone-900 dark:text-stone-100">
                              Thêm Sách Mới Vào Thư Viện Đọc Chung (Dành riêng cho Admin)
                            </h5>
                            <p className="text-[11px] text-stone-500">
                              Khi Quản trị viên tải tệp PDF lên, sách sẽ được trích xuất văn bản, gán trực tiếp trạng thái đã duyệt (status = approved) và hiển thị ngay trong thư viện đọc chung.
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setIsAddBookFormOpen(false);
                          }}
                          className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {adminModerationStage && (
                        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center gap-2.5">
                          <RefreshCw className="w-4 h-4 text-amber-700 animate-spin shrink-0" />
                          <span>{adminModerationStage}</span>
                        </div>
                      )}

                      {adminModerationError && (
                        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs space-y-1">
                          <div className="font-bold flex items-center gap-1.5 text-rose-900">
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                            <span>Thông báo xử lý tệp / dữ liệu:</span>
                          </div>
                          <p className="leading-relaxed">{adminModerationError}</p>
                        </div>
                      )}

                      {adminModerationReport && adminModerationReport.isBook && (
                        <div className="p-4 rounded-xl bg-[#F2F9F5] border border-[#74C69D] text-[#1B4332] text-xs space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold flex items-center gap-1.5">
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              <span>
                                Đã Duyệt & Công Khai Trực Tiếp (status = approved)
                              </span>
                            </span>
                            {adminModerationReport.isbn13 && (
                              <span className="px-2 py-0.5 rounded bg-[#1B4332] text-white font-mono text-[10px] font-bold">
                                ISBN-13: {adminModerationReport.isbn13}
                              </span>
                            )}
                          </div>
                          <p className="text-stone-700 dark:text-stone-300">
                            <strong>Tên sách:</strong> {adminModerationReport.bookTitleFound} ·{" "}
                            <strong>Tác giả:</strong> {adminModerationReport.authorFound}
                            {adminModerationReport.publishYear
                              ? ` · Năm XB: ${adminModerationReport.publishYear}`
                              : ""}
                          </p>
                          <p className="text-[11px] text-stone-600">{adminModerationReport.reason}</p>
                        </div>
                      )}

                      {/* Tùy chọn loại sách dành riêng cho Admin: "Tải file sách lên" hoặc "Thêm sách bằng Link trực tuyến" */}
                      <div className="p-1.5 rounded-2xl bg-stone-200/70 dark:bg-stone-900 border border-stone-300 dark:border-stone-700 grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setNewBookTypeMode("pdf_file");
                            setAdminModerationError(null);
                          }}
                          className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                            newBookTypeMode === "pdf_file"
                              ? "bg-[#1B4332] text-white shadow-xs"
                              : "text-stone-700 dark:text-stone-300 hover:bg-white/60 dark:hover:bg-stone-800"
                          }`}
                        >
                          <FileText className="w-4 h-4" />
                          <span>Tải file sách lên (PDF/TXT)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setNewBookTypeMode("external_url");
                            setAdminModerationError(null);
                          }}
                          className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                            newBookTypeMode === "external_url"
                              ? "bg-[#1B4332] text-white shadow-xs"
                              : "text-stone-700 dark:text-stone-300 hover:bg-white/60 dark:hover:bg-stone-800"
                          }`}
                        >
                          <Globe className="w-4 h-4" />
                          <span>Thêm sách bằng Link trực tuyến</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-stone-700 dark:text-stone-300">
                            Tên sách *
                          </label>
                          <input
                            type="text"
                            required
                            value={newBookTitle}
                            onChange={(e) => setNewBookTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                              }
                            }}
                            placeholder="VD: Dế Mèn Phiêu Lưu Ký"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B4332]"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-stone-700 dark:text-stone-300">
                            Tác giả *
                          </label>
                          <input
                            type="text"
                            required
                            value={newBookAuthor}
                            onChange={(e) => setNewBookAuthor(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                              }
                            }}
                            placeholder="VD: Tô Hoài"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B4332]"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-stone-700 dark:text-stone-300">
                            Thể loại (8 thể loại chuẩn) *
                          </label>
                          <select
                            value={newBookCategory}
                            onChange={(e) => setNewBookCategory(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B4332]"
                          >
                            {ADMIN_STANDARD_8_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-stone-700 dark:text-stone-300">
                          Ảnh bìa sách (Tải ảnh lên từ máy hoặc dán link ảnh)
                        </label>
                        <div className="flex items-center gap-2">
                          <label className="px-3.5 py-2.5 rounded-xl bg-[#F2F9F5] hover:bg-[#D8F3DC] border border-[#74C69D] text-[#1B4332] text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0">
                            <Upload className="w-3.5 h-3.5" />
                            <span>Tải ảnh bìa</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => {
                                const imgFile = e.target.files?.[0];
                                if (!imgFile) return;
                                const reader = new FileReader();
                                reader.onload = () => {
                                  const raw = typeof reader.result === "string" ? reader.result : "";
                                  if (raw) setNewBookCoverUrl(raw);
                                };
                                reader.readAsDataURL(imgFile);
                              }}
                              className="hidden"
                            />
                          </label>
                          <input
                            type="text"
                            value={newBookCoverUrl}
                            onChange={(e) => setNewBookCoverUrl(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                              }
                            }}
                            placeholder="https://images.unsplash.com/... hoặc tải ảnh bìa từ máy"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B4332]"
                          />
                        </div>
                      </div>

                      {newBookTypeMode === "pdf_file" ? (
                        <>
                          <div className="space-y-1.5">
                            <label className="block text-xs font-bold text-stone-700 dark:text-stone-300">
                              Tải tệp sách lên (PDF / TXT) hoặc Đường dẫn File PDF
                            </label>
                            <div className="flex items-center gap-2">
                              <label className="px-3.5 py-2.5 rounded-xl bg-[#F2F9F5] hover:bg-[#D8F3DC] border border-[#74C69D] text-[#1B4332] text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0">
                                <Upload className="w-3.5 h-3.5" />
                                <span>Chọn tệp PDF/TXT</span>
                                <input
                                  type="file"
                                  accept=".pdf,.txt"
                                  onChange={handleAdminBookFileUpload}
                                  className="hidden"
                                />
                              </label>
                              <input
                                type="text"
                                value={newBookFileName || newBookFileUrl}
                                onChange={(e) => setNewBookFileUrl(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                  }
                                }}
                                placeholder="Hoặc dán link /books/ten-file.pdf"
                                className="w-full px-3 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B4332]"
                              />
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <label className="block text-xs font-bold text-stone-700 dark:text-stone-300">
                              Tóm tắt / Mô tả tác phẩm *
                            </label>
                            <textarea
                              rows={2}
                              required
                              value={newBookDescription}
                              onChange={(e) => setNewBookDescription(e.target.value)}
                              placeholder="Nhập giới thiệu ngắn gọn hoặc tóm tắt giá trị nội dung của cuốn sách..."
                              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B4332]"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label className="block text-xs font-bold text-stone-700 dark:text-stone-300">
                              Nội dung toàn văn / Trích đoạn (Tự động trích xuất từ PDF/TXT hoặc dán trực tiếp)
                            </label>
                            <textarea
                              rows={3}
                              value={newBookExtractedText}
                              onChange={(e) => setNewBookExtractedText(e.target.value)}
                              placeholder="Khi tải tệp PDF hoặc TXT, nội dung các trang sẽ tự động nạp vào đây..."
                              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B4332]"
                            />
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="space-y-1.5">
                            <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                              <Link2 className="w-3.5 h-3.5 text-[#1B4332]" />
                              <span>Đường dẫn đọc sách (URL - Ví dụ link Heyzine flipbook) *</span>
                            </label>
                            <input
                              type="url"
                              required
                              value={newBookExternalUrl}
                              onChange={(e) => setNewBookExternalUrl(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                }
                              }}
                              placeholder="https://heyzine.com/flip-book/..."
                              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs sm:text-sm font-mono text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B4332]"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label className="block text-xs font-bold text-stone-700 dark:text-stone-300">
                              Mô tả ngắn
                            </label>
                            <textarea
                              rows={2}
                              value={newBookDescription}
                              onChange={(e) => setNewBookDescription(e.target.value)}
                              placeholder="Nhập mô tả ngắn gọn về cuốn sách đọc trực tuyến..."
                              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-[#1B4332]"
                            />
                          </div>
                        </>
                      )}

                      <div className="flex items-center justify-end gap-2.5 pt-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setIsAddBookFormOpen(false);
                          }}
                          className="px-4 py-2.5 rounded-xl border border-stone-300 text-stone-700 text-xs font-bold hover:bg-stone-100 cursor-pointer"
                        >
                          Đóng
                        </button>
                        <button
                          type="submit"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleAdminAddBook(e);
                          }}
                          disabled={isAddingDefaultBook}
                          className="px-5 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          <span>
                            {isAddingDefaultBook
                              ? "Đang xử lý & Lưu vào Thư viện..."
                              : "Duyệt trực tiếp & Lưu vào Thư viện đọc chung"}
                          </span>
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Danh sách Tác phẩm trong Kho Sách Mặc Định (Có nút [Xóa sách] vĩnh viễn) */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h5 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                        Danh sách Kho Sách Mặc Định đang hiển thị ({books.length} cuốn)
                      </h5>
                    </div>

                    {books.length === 0 ? (
                      <div className="p-8 rounded-xl bg-[#FAFAFA] dark:bg-stone-800/50 border border-dashed border-stone-300 text-center space-y-2">
                        <BookMarked className="w-7 h-7 text-stone-400 mx-auto" />
                        <p className="text-sm font-bold text-stone-700 dark:text-stone-300">
                          Kho sách mặc định hiện đang trống
                        </p>
                        <p className="text-xs text-stone-500">
                          Bấm nút <strong>[+ Thêm sách mới vào kho]</strong> hoặc <strong>[Khôi phục 2 PDF gốc]</strong> ở trên để thêm sách.
                        </p>
                      </div>
                    ) : (
                      <div className="w-full overflow-x-auto border border-stone-200 dark:border-stone-800 rounded-xl">
                        <table className="w-full text-left border-collapse text-xs sm:text-sm">
                          <thead>
                            <tr className="bg-[#F4F7F5] dark:bg-stone-800 border-b border-stone-200 dark:border-stone-700 text-[11px] font-bold text-[#1B4332]">
                              <th className="py-3.5 pl-5 pr-4 min-w-[230px]">Ảnh bìa & Tên sách</th>
                              <th className="py-3.5 px-4">Tác giả</th>
                              <th className="py-3.5 px-4">Thể loại</th>
                              <th className="py-3.5 px-4">Tệp nguồn</th>
                              <th className="py-3.5 pl-4 pr-5 text-right">Quyền Xóa Sách Mặc Định</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-200/70 dark:divide-stone-800">
                            {books.map((b, idx) => (
                              <tr key={`${b.id}-${idx}`} className="hover:bg-stone-50/80 dark:hover:bg-stone-800/40">
                                <td className="py-3.5 pl-5 pr-4 min-w-[230px]">
                                  <div className="flex items-center gap-3 min-w-0">
                                    <img
                                      src={b.coverUrl}
                                      alt={b.title}
                                      referrerPolicy="no-referrer"
                                      className="w-9 h-12 object-cover rounded-lg border border-stone-200 shrink-0 bg-stone-100"
                                    />
                                    <div className="min-w-0">
                                      <div className="font-bold text-stone-900 dark:text-stone-100 break-words">
                                        {b.title}
                                      </div>
                                      <div className="text-[11px] text-stone-500 line-clamp-1 max-w-xs">
                                        {b.description}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 font-semibold text-stone-700 dark:text-stone-300">
                                  {b.author}
                                </td>
                                <td className="py-3.5 px-4">
                                  <span className="px-2.5 py-1 rounded-lg bg-[#F2F9F5] text-[#1B4332] text-xs font-bold">
                                    {b.category}
                                  </span>
                                </td>
                                <td className="py-3.5 px-4 font-mono text-xs text-stone-500">
                                  {isExternalWebLinkBook(b) ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-[#1B4332] font-sans font-bold text-[11px]">
                                      <Globe className="w-3 h-3" />
                                      <span>Đọc trực tuyến (URL)</span>
                                    </span>
                                  ) : b.fileUrl && !b.fileUrl.startsWith("data:") ? (
                                    b.fileUrl
                                  ) : (
                                    b.originalFileName || "PDF Mặc định"
                                  )}
                                </td>
                                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                  {onDeleteBook && (
                                    confirmDeleteBookId === b.id ? (
                                      <div className="inline-flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onDeleteBook(b.id);
                                            setConfirmDeleteBookId(null);
                                            showToast(
                                              `Đã xóa vĩnh viễn cuốn sách "${b.title}" khỏi Kho sách mặc định!`
                                            );
                                          }}
                                          className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                                        >
                                          Xác nhận xóa
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteBookId(null)}
                                          className="px-2.5 py-1.5 rounded-lg border border-stone-300 text-stone-600 text-xs font-semibold cursor-pointer"
                                        >
                                          Hủy
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteBookId(b.id)}
                                        className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>Xóa sách</span>
                                      </button>
                                    )
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default StudentExperimentPortal;
