import React, { useState, useRef } from "react";
import { Book, Block } from "../types";
import { analyzeAndPreparePdfBook, parseUploadedBook } from "../utils/fileParser";
import {
  configurePdfJsWorker,
  cleanAndSplitPdfFilename,
  extractPdfMetadataAndCover,
  recognizePdfMetadataWithAI,
  inferBookCategoryFromText,
} from "../utils/pdfStructuredExtractor";
import { useAuth, ADMIN_EMAIL } from "../contexts/AuthContext";
import {
  Upload,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
  FileText as FileType,
  ShieldCheck,
  BookOpen,
  ArrowLeft,
  Settings as Edit3,
  Check,
  Eye,
  BookOpen as Layers,
  Sparkles,
  Image as ImageIcon,
  Globe,
  Link2,
} from "lucide-react";
import { PdfDiagnosticModal } from "./PdfDiagnosticModal";
import { isValidHttpUrl } from "./ExternalWebLinkReader";

interface UploadBookModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBookUploaded: (newBook: Book, openReaderImmediately?: boolean) => void | Promise<void>;
}

const SUGGESTED_CATEGORIES = [
  "Văn học",
  "Khoa học",
  "Kỹ năng",
  "Lịch sử",
  "Thiếu nhi",
  "Triết học",
  "Kinh tế",
  "Khác",
];

export const UploadBookModal: React.FC<UploadBookModalProps> = ({
  isOpen,
  onClose,
  onBookUploaded,
}) => {
  const { user, isAdmin, currentUser, isLoading: isAuthLoading } = useAuth();
  const isAuthorizedAdmin = Boolean(
    user?.role === "admin" ||
      isAdmin ||
      (user?.email && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) ||
      (currentUser?.email && currentUser.email.toLowerCase() === ADMIN_EMAIL.toLowerCase())
  );

  const [bookSourceMode, setBookSourceMode] = useState<"pdf_file" | "external_url">("pdf_file");
  const [externalWebUrl, setExternalWebUrl] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState<string>("");
  const [author, setAuthor] = useState<string>("");
  const [category, setCategory] = useState<string>("Văn học");
  const [description, setDescription] = useState<string>("");
  const [coverUrl, setCoverUrl] = useState<string>("");
  const [sampleFirstPagesText, setSampleFirstPagesText] = useState<string>("");

  const [isAutoInspecting, setIsAutoInspecting] = useState<boolean>(false);
  const [isAiRecognizing, setIsAiRecognizing] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [processingStage, setProcessingStage] = useState<string>("");
  const [processingProgress, setProcessingProgress] = useState<number>(0);
  const [, setPageStats] = useState<{ current: number; total: number }>({
    current: 0,
    total: 0,
  });

  // Modal Step: 'select' | 'preview'
  const [step, setStep] = useState<"select" | "preview">("select");
  const [preparedBook, setPreparedBook] = useState<Book | null>(null);
  const [activePreviewChapterIndex, setActivePreviewChapterIndex] = useState<number>(0);
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState<string>("");
  const [isDiagnosticModalOpen, setIsDiagnosticModalOpen] = useState<boolean>(false);
  const [moderationInfo, setModerationInfo] = useState<{
    isBook: boolean;
    bookTitleFound: string;
    authorFound: string;
    category: string;
    confidenceScore: number;
    reason: string;
  } | null>(null);
  const [showModerationJson, setShowModerationJson] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverFileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen || (!isAuthorizedAdmin && !isAuthLoading)) return null;

  const handleCoverFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const imgFile = e.target.files?.[0];
    if (!imgFile) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!rawDataUrl) return;
      const img = new Image();
      img.onload = () => {
        try {
          const maxW = 420;
          const maxH = 580;
          let w = img.width || maxW;
          let h = img.height || maxH;
          if (w > maxW) {
            h = Math.round((h * maxW) / w);
            w = maxW;
          }
          if (h > maxH) {
            w = Math.round((w * maxH) / h);
            h = maxH;
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(img, 0, 0, w, h);
            const compressed = canvas.toDataURL("image/jpeg", 0.82);
            setCoverUrl(compressed);
            return;
          }
        } catch {}
        setCoverUrl(rawDataUrl);
      };
      img.onerror = () => setCoverUrl(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(imgFile);
  };

  /**
   * Tự động nhận diện Tên sách, Tác giả, Thể loại và trích xuất Trang 1 làm Ảnh bìa ngay khi chọn file
   */
  const autoExtractFileMetadataAndCover = async (selectedFile: File) => {
    setFile(selectedFile);
    setError(null);

    const parsedName = cleanAndSplitPdfFilename(selectedFile.name);
    if (parsedName.title) setTitle(parsedName.title);
    if (parsedName.author) setAuthor(parsedName.author);

    const lower = selectedFile.name.toLowerCase();
    const isPdf =
      lower.endsWith(".pdf") ||
      selectedFile.type.includes("pdf") ||
      selectedFile.type === "application/pdf";

    if (!isPdf) {
      setCategory(
        inferBookCategoryFromText("", parsedName.title || selectedFile.name)
      );
      if (!parsedName.author) setAuthor("Tác giả khuyết danh");
      return;
    }

    setIsAutoInspecting(true);
    setProcessingStage("Đang tự động nhận diện thông tin sách & trích xuất trang...");
    setProcessingProgress(15);

    try {
      const quickMeta = await extractPdfMetadataAndCover(
        selectedFile,
        selectedFile.name,
        (stage, pct) => {
          setProcessingStage(stage);
          setProcessingProgress(pct);
        }
      );

      setTitle(quickMeta.title || parsedName.title || "Tác phẩm PDF");
      setAuthor(quickMeta.author || parsedName.author || "Tác giả khuyết danh");
      setCategory(quickMeta.category || "Văn học");
      setDescription(quickMeta.description || "");
      setSampleFirstPagesText(quickMeta.sampleText || "");
      if (quickMeta.coverDataUrl) {
        setCoverUrl(quickMeta.coverDataUrl);
      }

      // Nếu có văn bản ở 2 trang đầu, tự động nhờ Gemini AI tinh chỉnh Tên sách, Tác giả, Thể loại & Tóm tắt
      if (quickMeta.sampleText && quickMeta.sampleText.trim().length > 20) {
        setIsAiRecognizing(true);
        const aiResult = await recognizePdfMetadataWithAI({
          sampleText: quickMeta.sampleText,
          filename: selectedFile.name,
          currentTitle: quickMeta.title,
          currentAuthor: quickMeta.author,
          currentCategory: quickMeta.category,
        });
        setIsAiRecognizing(false);

        if (aiResult) {
          if (aiResult.title) setTitle(aiResult.title);
          if (aiResult.author) setAuthor(aiResult.author);
          if (aiResult.category) setCategory(aiResult.category);
          if (aiResult.summary) setDescription(aiResult.summary);
        }
      }
    } catch (err: any) {
      console.warn("Không thể trích xuất nhanh metadata PDF:", err);
      if (!parsedName.author) {
        setAuthor("Tác giả khuyết danh");
      }
    } finally {
      setIsAutoInspecting(false);
      setIsAiRecognizing(false);
      setProcessingStage("");
      setProcessingProgress(0);
    }
  };

  const handleManualAiRecognize = async () => {
    if (!file) return;
    setIsAiRecognizing(true);
    setError(null);
    try {
      const aiResult = await recognizePdfMetadataWithAI({
        sampleText: sampleFirstPagesText || `${title} - ${author}`,
        filename: file.name,
        currentTitle: title,
        currentAuthor: author,
        currentCategory: category,
      });
      if (aiResult) {
        if (aiResult.title) setTitle(aiResult.title);
        if (aiResult.author) setAuthor(aiResult.author);
        if (aiResult.category) setCategory(aiResult.category);
        if (aiResult.summary) setDescription(aiResult.summary);
      }
    } catch {
      // Ignore AI fallback errors
    } finally {
      setIsAiRecognizing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.target.files && e.target.files[0]) {
      void autoExtractFileMetadataAndCover(e.target.files[0]);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      void autoExtractFileMetadataAndCover(e.dataTransfer.files[0]);
    }
  };

  const handleSaveExternalUrlBook = async (e?: React.FormEvent | React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!isAuthorizedAdmin) {
      setError("Chỉ tài khoản Quản trị viên (Admin) mới được phép thêm sách vào hệ thống.");
      return;
    }
    const cleanTitle = title.trim();
    const cleanAuthor = author.trim();
    const cleanCategory = category.trim() || "Văn học";
    const cleanUrl = externalWebUrl.trim();

    if (!cleanTitle) {
      setError("Vui lòng nhập Tên sách.");
      return;
    }
    if (!cleanAuthor) {
      setError("Vui lòng nhập Tên tác giả.");
      return;
    }
    if (!cleanUrl || !isValidHttpUrl(cleanUrl)) {
      setError(
        "Vui lòng nhập Đường dẫn đọc sách (URL) hợp lệ (bắt buộc đúng định dạng http:// hoặc https://)."
      );
      return;
    }

    setIsProcessing(true);
    setError(null);
    try {
      const bookId = `ext-url-book-${Date.now()}`;
      const newExternalBook: Book = {
        id: bookId,
        title: cleanTitle,
        author: cleanAuthor,
        category: cleanCategory,
        coverUrl:
          coverUrl.trim() ||
          "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=600",
        description:
          description.trim() ||
          `Sách đọc trực tuyến "${cleanTitle}" của tác giả ${cleanAuthor}. Nhấn vào sách để mở trình đọc trực tuyến ngay trên READ+ và tự động tính giờ.`,
        totalPages: 1,
        currentPage: 1,
        progressPercentage: 0,
        fileType: "online",
        sourceType: "online",
        isExternalLink: true,
        externalUrl: cleanUrl,
        isExternalWebBook: true,
        externalWebUrl: cleanUrl,
        readUrl: cleanUrl,
        fileUrl: cleanUrl,
        status: "approved",
        isVerified: true,
        isVerifiedAuthentic: true,
        isPublic: true,
        completeness: "verified_full",
        uploadedAt: new Date().toISOString(),
        lastReadAt: "Đọc trực tuyến",
        pages: [
          {
            pageNumber: 1,
            chapterTitle: cleanTitle,
            content:
              description.trim() ||
              `Tác phẩm "${cleanTitle}" (${cleanAuthor}) được Quản trị viên cấu hình đọc trực tuyến tại địa chỉ: ${cleanUrl}`,
          },
        ],
      };

      await onBookUploaded(newExternalBook, false);
      onClose();
    } catch (err: any) {
      setError(err?.message || "Không thể lưu sách bằng Link trực tuyến. Vui lòng thử lại.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleStartAnalysis = async (e?: React.FormEvent | React.MouseEvent) => {
    if (bookSourceMode === "external_url") {
      await handleSaveExternalUrlBook(e);
      return;
    }
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!isAuthorizedAdmin) {
      setError("Chỉ tài khoản Quản trị viên (Admin) mới được phép tải sách lên hệ thống.");
      return;
    }
    if (!file) {
      setError("Vui lòng chọn tệp sách (PDF, TXT hoặc DOCX) cần tải lên.");
      return;
    }

    setIsProcessing(true);
    setProcessingStage("Đang tự động nhận diện thông tin sách & trích xuất trang...");
    setProcessingProgress(5);
    setError(null);

    const isPdf =
      file.name.toLowerCase().endsWith(".pdf") ||
      file.type.includes("pdf") ||
      file.type === "application/pdf";

    try {
      if (isPdf) {
        configurePdfJsWorker(0);
        const result = await analyzeAndPreparePdfBook(
          file,
          { title, author, category, coverUrl, description },
          (stage, pct, cur, tot) => {
            setProcessingStage(stage);
            if (pct !== undefined) setProcessingProgress(pct);
            if (cur !== undefined && tot !== undefined)
              setPageStats({ current: cur, total: tot });
          }
        );

        // Đồng bộ lại các ô input từ kết quả nhận diện của tệp PDF
        if (result.book.title) setTitle((prev) => prev.trim() || result.book.title);
        if (result.book.author) setAuthor((prev) => prev.trim() || result.book.author);
        if (result.book.category) setCategory((prev) => prev.trim() || result.book.category);
        if (result.book.description)
          setDescription((prev) => prev.trim() || result.book.description || "");
        if (result.book.coverUrl) setCoverUrl((prev) => prev || result.book.coverUrl);

        result.book.status = "approved";
        result.book.isVerified = true;
        result.book.isVerifiedAuthentic = true;
        result.book.isPublic = true;
        result.book.completeness = "verified_full";

        setModerationInfo({
          isBook: true,
          bookTitleFound: result.book.title,
          authorFound: result.book.author,
          category: result.book.category,
          confidenceScore: 1,
          reason:
            "Tải lên bởi Quản trị viên (Admin) — Đã tự động nhận diện thông tin sách, trích xuất bìa Trang 1 và công khai trực tiếp vào thư viện đọc chung.",
        });

        setPreparedBook(result.book);
        setStep("preview");
      } else {
        const book = await parseUploadedBook(
          file,
          { title, author, category, coverUrl, description },
          (stage) => {
            setProcessingStage(stage);
          }
        );

        book.status = "approved";
        book.isVerified = true;
        book.isVerifiedAuthentic = true;
        book.isPublic = true;
        book.completeness = "verified_full";

        setModerationInfo({
          isBook: true,
          bookTitleFound: book.title,
          authorFound: book.author,
          category: book.category,
          confidenceScore: 1,
          reason:
            "Tải lên bởi Quản trị viên (Admin) — Đã duyệt và công khai trực tiếp vào thư viện đọc chung.",
        });

        setPreparedBook(book);
        setStep("preview");
      }
    } catch (err: any) {
      console.error("Lỗi phân tích tệp:", err);
      setError(
        err?.message || "Không thể xử lý tệp này. Vui lòng kiểm tra lại định dạng tệp."
      );
    } finally {
      setIsProcessing(false);
      setProcessingStage("");
    }
  };

  const handleConfirmSave = async (
    openReaderImmediately: boolean = false,
    e?: React.MouseEvent
  ) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!preparedBook || !isAuthorizedAdmin) return;
    try {
      const approvedBook: Book = {
        ...preparedBook,
        title: title.trim() || preparedBook.title,
        author: author.trim() || preparedBook.author,
        category: category.trim() || preparedBook.category,
        coverUrl: coverUrl || preparedBook.coverUrl,
        description: description.trim() || preparedBook.description,
        status: "approved",
        isVerified: true,
        isVerifiedAuthentic: true,
        isPublic: true,
        completeness: "verified_full",
      };
      await onBookUploaded(approvedBook, openReaderImmediately);
      onClose();
    } catch (err: any) {
      console.error("Lỗi khi lưu sách:", err);
      setError(err?.message || "Không thể lưu sách vào thư viện. Vui lòng thử lại.");
    }
  };

  const handleSaveBlockEdit = (chapterIndex: number, blockId: string) => {
    if (!preparedBook || !preparedBook.chapters) return;

    const updatedChapters = [...preparedBook.chapters];
    const targetChapter = { ...updatedChapters[chapterIndex] };
    targetChapter.blocks = targetChapter.blocks.map((b) => {
      if (b.id === blockId) {
        return {
          ...b,
          text: editingText,
          reviewStatus: "corrected",
        };
      }
      return b;
    });

    updatedChapters[chapterIndex] = targetChapter;

    const updatedPages = updatedChapters
      .map((ch, idx) => {
        const content = ch.blocks
          .filter((b) => b.type !== "image" && b.text)
          .map((b) => b.text || "")
          .filter(Boolean)
          .join("\n\n");
        const pageImages = ch.blocks
          .filter((b) => b.type === "image" && (b.imageUrl || b.assetKey))
          .map((b) => (b.imageUrl || b.assetKey)!);
        return {
          pageNumber: idx + 1,
          chapterTitle: ch.title,
          content,
          imageUrl: pageImages[0],
          pageImages: pageImages.length > 0 ? pageImages : undefined,
        };
      })
      .filter((p) => p.content.trim().length >= 15 || (p.pageImages && p.pageImages.length > 0))
      .map((p, idx) => ({ ...p, pageNumber: idx + 1 }));

    setPreparedBook({
      ...preparedBook,
      chapters: updatedChapters,
      pages: updatedPages,
    });

    setEditingBlockId(null);
    setEditingText("");
  };

  const handleLoadSamplePdf = async () => {
    setError(null);
    setIsProcessing(true);
    setProcessingStage("Đang tự động nhận diện thông tin sách & trích xuất trang...");
    try {
      const res = await fetch("/sample_vietnamese_doc.pdf");
      if (!res.ok) throw new Error("Không thể tải tệp PDF mẫu.");
      const blob = await res.blob();
      const samplePdfFile = new File(
        [blob],
        "Tài Liệu Kiểm Định Tiếng Việt READ+ - Đặng Nguyễn Hoài An.pdf",
        {
          type: "application/pdf",
        }
      );

      setIsProcessing(false);
      setProcessingStage("");
      await autoExtractFileMetadataAndCover(samplePdfFile);
    } catch (err: any) {
      setIsProcessing(false);
      setProcessingStage("");
      setError("Không thể tải tệp PDF mẫu: " + err.message);
    }
  };

  const handleLoadCorruptPdf = () => {
    const corruptBlob = new Blob(
      ["%PDF-1.4\nBROKEN_CORRUPT_BYTES_XYZ_INVALID_HEADER_FOOTER"],
      {
        type: "application/pdf",
      }
    );
    const corruptFile = new File([corruptBlob], "Tep_PDF_Hong_Kiem_Thu.pdf", {
      type: "application/pdf",
    });
    setFile(corruptFile);
    setTitle("Tệp PDF Hỏng Kiểm Thử");
    setAuthor("Kiểm thử viên");
    setCategory("Khác");
    setError(null);
  };

  const handleLoadSampleTxt = () => {
    const sampleContent = `CHƯƠNG 1: CẨM NANG SỐNG KHẮC KỶ
Tác giả: Epictetus (Chủ nghĩa Khắc Kỷ - Stoicism)

Trong mọi việc trên cõi đời này, có những điều nằm trong tầm kiểm soát của chúng ta, và có những điều hoàn toàn nằm ngoài tầm kiểm soát của chúng ta.

Nằm trong tầm kiểm soát của chúng ta là: suy nghĩ, khát vọng, ác cảm, và nói tóm lại là mọi hành động của chính tâm trí ta.
Nằm ngoài tầm kiểm soát của chúng ta là: thân thể, của cải, danh vọng, địa vị xã hội, và mọi thứ không do ý chí ta quyết định.

Những điều thuộc quyền năng của ta thì tự do tự tại, không bị ngăn trở hay cản trở. Ngược lại, những điều không thuộc quyền năng của ta thì yếu ớt, nô lệ, phụ thuộc và không thuộc về ta.`;

    const blob = new Blob([sampleContent], { type: "text/plain;charset=utf-8" });
    const sampleFile = new File(
      [blob],
      "Cẩm Nang Sống Khắc Kỷ - Epictetus.txt",
      { type: "text/plain" }
    );
    setFile(sampleFile);
    setTitle("Cẩm Nang Sống Khắc Kỷ");
    setAuthor("Epictetus");
    setCategory("Triết học");
    setDescription(
      "Những nguyên tắc cốt lõi của Chủ nghĩa Khắc kỷ (Stoicism) giúp làm chủ tâm trí và tìm thấy sự bình thản nội tâm."
    );
    setError(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className={`bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 w-full ${
          step === "preview" ? "max-w-3xl max-h-[92vh]" : "max-w-2xl"
        } rounded-2xl shadow-2xl overflow-hidden flex flex-col transition-all duration-200`}
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between bg-stone-50/70 dark:bg-stone-900/70 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-600 text-white flex items-center justify-center shadow-xs">
              {step === "preview" ? (
                <Eye className="w-5 h-5" />
              ) : (
                <Upload className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="font-serif font-bold text-base sm:text-lg text-stone-900 dark:text-stone-100">
                {step === "preview"
                  ? "Xem trước bản chuyển đổi cấu trúc READ+"
                  : "Thêm sách PDF thông minh (Tự động nhận diện & Tạo bìa)"}
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                {step === "preview"
                  ? "Đã lọc bỏ trang trống • Tự động tạo ảnh bìa Trang 1 • Chữ xuống dòng mượt mà"
                  : "Tự động điền Tên sách, Tác giả, Thể loại & trích xuất Trang 1 làm Ảnh bìa"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onClose();
            }}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* STEP 1: FORM CHỌN LOẠI SÁCH (FILE PDF HOẶC LINK WEB NGOÀI) */}
        {step === "select" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleStartAnalysis(e);
            }}
            className="p-4 sm:p-5 space-y-4 overflow-y-auto max-h-[82vh]"
          >
            {/* Tùy chọn/Tab thêm sách dành cho Admin: Tải file sách lên HOẶC Thêm sách bằng Link trực tuyến */}
            <div className="p-1.5 rounded-2xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setBookSourceMode("pdf_file");
                  setError(null);
                }}
                className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  bookSourceMode === "pdf_file"
                    ? "bg-[#1B4332] text-white shadow-xs"
                    : "text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-700/60"
                }`}
              >
                <FileType className="w-4 h-4" />
                <span>Tải file sách lên (PDF/TXT)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBookSourceMode("external_url");
                  setError(null);
                }}
                className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  bookSourceMode === "external_url"
                    ? "bg-[#1B4332] text-white shadow-xs"
                    : "text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-stone-700/60"
                }`}
              >
                <Globe className="w-4 h-4" />
                <span>Thêm sách bằng Link trực tuyến</span>
              </button>
            </div>

            {bookSourceMode === "pdf_file" ? (
              <>
                {/* Dropzone */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-2xl p-5 text-center cursor-pointer transition-all ${
                    isDragging
                      ? "border-amber-500 bg-amber-50/50 dark:bg-amber-950/20"
                      : file
                      ? "border-emerald-500 bg-emerald-50/30 dark:bg-emerald-950/20"
                      : "border-stone-300 dark:border-stone-700 hover:border-amber-400 hover:bg-stone-50 dark:hover:bg-stone-800/40"
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.txt,.docx,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    onChange={handleFileChange}
                    className="hidden"
                  />

                  {file ? (
                    <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                      {coverUrl && (
                        <div className="w-16 h-22 rounded-lg overflow-hidden border border-emerald-300 shadow-sm shrink-0 bg-white">
                          <img
                            src={coverUrl}
                            alt="Ảnh bìa tự động trích xuất từ Trang 1"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      <div className="text-center sm:text-left">
                        <div className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 text-xs font-bold mb-1">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Đã nạp tệp & tự động trích xuất thông tin sách</span>
                        </div>
                        <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
                          {file.name}
                        </p>
                        <p className="text-xs text-stone-500">
                          {(file.size / 1024).toFixed(1)} KB{" "}
                          {coverUrl ? "• Đã tạo ảnh bìa từ Trang 1 PDF" : ""}
                        </p>
                        <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium hover:underline">
                          Nhấn để chọn tệp khác từ máy tính
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-12 h-12 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-500 flex items-center justify-center">
                        <FileType className="w-6 h-6" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                          Kéo thả tệp PDF, TXT hoặc DOCX vào đây
                        </p>
                        <p className="text-xs text-stone-400 pt-0.5">
                          Tự động đọc Metadata, phân tích 2 trang đầu, chọn Thể loại & tạo Ảnh bìa từ Trang 1
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* Chế độ Thêm sách bằng Link trực tuyến (URL) */
              <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-stone-800/70 border border-emerald-200 dark:border-stone-700 space-y-3.5">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-[#1B4332] dark:text-emerald-400" />
                    <span>Đường dẫn đọc sách (URL - Ví dụ link Heyzine flipbook) *</span>
                  </label>
                  <input
                    type="url"
                    required
                    value={externalWebUrl}
                    onChange={(e) => {
                      setExternalWebUrl(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="https://heyzine.com/flip-book/..."
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm font-mono rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-2 focus:ring-[#1B4332]"
                  />
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    Độc giả sẽ đọc trực tiếp trong khung đọc Iframe toàn màn hình ngay trên READ+ với bộ đếm giờ chống gian lận.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-[#1B4332] dark:text-emerald-400" />
                      <span>Ảnh bìa sách (Tải ảnh lên từ máy hoặc dán link ảnh)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => coverFileInputRef.current?.click()}
                      className="px-2.5 py-1 rounded-lg bg-[#1B4332] hover:bg-[#143325] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Tải ảnh bìa lên</span>
                    </button>
                  </label>
                  <input
                    ref={coverFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleCoverFileSelect}
                    className="hidden"
                  />
                  <div className="flex items-center gap-3">
                    {coverUrl && (
                      <img
                        src={coverUrl}
                        alt="Xem trước ảnh bìa"
                        referrerPolicy="no-referrer"
                        className="w-12 h-16 rounded-lg object-cover border border-emerald-400 shrink-0 bg-white"
                      />
                    )}
                    <input
                      type="text"
                      value={coverUrl}
                      onChange={(e) => setCoverUrl(e.target.value)}
                      placeholder="Dán link ảnh bìa https://... hoặc bấm 'Tải ảnh bìa lên'"
                      className="w-full px-3.5 py-2 text-xs sm:text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-2 focus:ring-[#1B4332]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Thanh tiến trình tự động nhận diện thông tin sách & trích xuất trang */}
            {(isAutoInspecting || isProcessing || isAiRecognizing) && (
              <div className="space-y-2 p-3.5 bg-amber-50/80 dark:bg-stone-800/70 rounded-xl border border-amber-200 dark:border-stone-700">
                <div className="flex items-center justify-between text-xs font-semibold text-amber-800 dark:text-amber-300">
                  <span className="flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-amber-600" />
                    {processingStage ||
                      (isAiRecognizing
                        ? "AI Gemini đang nhận diện nhanh Tên sách, Tác giả, Thể loại & Tóm tắt..."
                        : "Đang tự động nhận diện thông tin sách & trích xuất trang...")}
                  </span>
                  <span>{processingProgress > 0 ? `${processingProgress}%` : "AI"}</span>
                </div>
                <div className="w-full h-2 bg-amber-200/60 dark:bg-stone-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 to-emerald-500 transition-all duration-300"
                    style={{
                      width: `${
                        processingProgress > 0 ? processingProgress : isAiRecognizing ? 85 : 40
                      }%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Quick preset buttons */}
            <div className="bg-stone-50 dark:bg-stone-800/40 p-3 rounded-xl border border-stone-200 dark:border-stone-800 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="text-[11px] font-semibold text-stone-600 dark:text-stone-300 flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-amber-600" />
                  Kiểm thử nhanh hoặc dùng AI nhận diện lại thông tin:
                </div>
                {file && (
                  <button
                    type="button"
                    onClick={handleManualAiRecognize}
                    disabled={isAiRecognizing || isProcessing}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>
                      {isAiRecognizing
                        ? "Đang nhận diện bằng AI..."
                        : "✨ Nhận diện nhanh bằng Gemini AI"}
                    </span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleLoadSamplePdf}
                  disabled={isProcessing || isAutoInspecting}
                  className="text-xs text-amber-800 dark:text-amber-300 font-bold hover:underline bg-amber-100/70 dark:bg-amber-950/60 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 flex items-center gap-1 cursor-pointer"
                >
                  + Tải PDF Tiếng Việt mẫu (Tự động điền & Tạo bìa)
                </button>
                <button
                  type="button"
                  onClick={handleLoadCorruptPdf}
                  disabled={isProcessing || isAutoInspecting}
                  className="text-xs text-rose-700 dark:text-rose-400 font-medium hover:underline bg-rose-50 dark:bg-rose-950/30 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 cursor-pointer"
                >
                  + Thử nghiệm tệp PDF hỏng
                </button>
                <button
                  type="button"
                  onClick={handleLoadSampleTxt}
                  disabled={isProcessing || isAutoInspecting}
                  className="text-xs text-stone-700 dark:text-stone-300 font-medium hover:underline px-2.5 py-1.5 cursor-pointer"
                >
                  + Văn bản TXT
                </button>
              </div>
            </div>

            {/* Book Metadata Fields (Auto-filled) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 flex items-center justify-between">
                  <span>Tên tác phẩm (Tự động điền)</span>
                  {title && (
                    <span className="text-[10px] text-emerald-600 font-bold">Đã điền</span>
                  )}
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.preventDefault();
                  }}
                  placeholder="Tự động điền khi chọn file PDF..."
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-1 focus:ring-amber-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 flex items-center justify-between">
                  <span>Tác giả (Tự động điền)</span>
                  {author && (
                    <span className="text-[10px] text-emerald-600 font-bold">Đã điền</span>
                  )}
                </label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.preventDefault();
                  }}
                  placeholder="Tự động nhận diện từ PDF..."
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-1 focus:ring-amber-500"
                />
              </div>
            </div>

            {/* Thể loại tự động gợi ý */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Thể loại (Tự động gợi ý theo từ khóa nội dung)
              </label>
              <div className="flex flex-wrap gap-1.5 pb-1">
                {SUGGESTED_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      category === cat
                        ? "bg-amber-600 text-white border-amber-600"
                        : "bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:bg-stone-200"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
                placeholder="Văn học, Khoa học, Kỹ năng, Lịch sử, Thiếu nhi..."
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-1 focus:ring-amber-500"
              />
            </div>

            {/* Tóm tắt ngắn (Tự động trích xuất / AI tạo) */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                Tóm tắt ngắn (Tự động trích xuất từ trang đầu / AI)
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tóm tắt ngắn nội dung cuốn sách..."
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-hidden focus:ring-1 focus:ring-amber-500"
              />
            </div>

            {/* Cam kết cấu trúc chuyển đổi chuẩn */}
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-stone-700 dark:text-stone-300 text-[11px] leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <strong className="text-stone-900 dark:text-stone-100">
                  Trích xuất thông minh & Bỏ qua trang lót trống:
                </strong>{" "}
                Trang 1 được tự động render làm Ảnh bìa sách. Các trang lót trống (&lt; 15 ký tự) được tự động lọc bỏ và các trang minh họa được giữ nguyên dưới dạng hình ảnh sắc nét.
              </div>
            </div>

            {error && (
              <div className="p-3.5 rounded-xl bg-rose-100 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 text-xs flex items-center gap-2 border border-rose-300 dark:border-rose-900">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            {/* Actions */}
            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onClose();
                }}
                className="px-4 py-2 text-xs sm:text-sm font-medium text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-xl transition-colors cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleStartAnalysis(e);
                }}
                disabled={isProcessing || isAutoInspecting}
                id="start-analyze-pdf-btn"
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs sm:text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang xử lý & lưu...</span>
                  </>
                ) : bookSourceMode === "external_url" ? (
                  <>
                    <Globe className="w-4 h-4" />
                    <span>Lưu & Đồng Bộ Sách Link Trực Tuyến Lên Thư Viện Chung</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Trích xuất trang & Xem trước bản đọc</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* STEP 2: PREVIEW BẢN CHUYỂN ĐỔI CẤU TRÚC */}
        {step === "preview" && preparedBook && (
          <div className="flex-1 flex flex-col overflow-hidden">
            {moderationInfo && moderationInfo.isBook && (
              <div className="px-6 py-2.5 bg-emerald-50/95 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-800 dark:text-emerald-300">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start gap-3">
                    {preparedBook.coverUrl && (
                      <img
                        src={preparedBook.coverUrl}
                        alt={preparedBook.title}
                        className="w-10 h-14 object-cover rounded-md border border-emerald-300 shrink-0"
                      />
                    )}
                    <div>
                      <span className="font-bold">
                        Đã tự động nhận diện thông tin sách & trích xuất ảnh bìa:
                      </span>{" "}
                      <strong>"{preparedBook.title}"</strong> — Tác giả:{" "}
                      <strong>{preparedBook.author}</strong> • Thể loại:{" "}
                      <strong>{preparedBook.category}</strong>
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                        {moderationInfo.reason}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowModerationJson((prev) => !prev)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/30 text-[11px] font-semibold text-emerald-900 dark:text-emerald-200 shrink-0 cursor-pointer transition-colors"
                  >
                    {showModerationJson ? "Ẩn JSON" : "Xem JSON"}
                  </button>
                </div>
                {showModerationJson && (
                  <pre className="mt-2 p-2.5 rounded-xl bg-slate-950 text-emerald-300 font-mono text-[11px] overflow-x-auto border border-emerald-500/30">
                    {JSON.stringify(
                      {
                        title: preparedBook.title,
                        author: preparedBook.author,
                        category: preparedBook.category,
                        totalPages: preparedBook.totalPages,
                        hasAutoCover: preparedBook.coverUrl?.startsWith("data:image/"),
                      },
                      null,
                      2
                    )}
                  </pre>
                )}
              </div>
            )}

            {/* Top statistics bar */}
            <div className="px-6 py-3 border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/40 flex items-center justify-between flex-wrap gap-2 text-xs">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Đã trích xuất: {preparedBook.chapters?.length || preparedBook.pages.length} phần đọc sạch
                </span>
                <span className="text-stone-600 dark:text-stone-400 font-medium">
                  {(preparedBook.totalWords || 0).toLocaleString("vi-VN")} từ • Đã tự động lọc trang trống
                </span>
              </div>

              <div className="flex items-center gap-2">
                {file &&
                  (file.type.includes("pdf") ||
                    file.name.toLowerCase().endsWith(".pdf")) && (
                    <button
                      type="button"
                      onClick={() => setIsDiagnosticModalOpen(true)}
                      className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 font-semibold flex items-center gap-1.5 cursor-pointer shadow-2xs transition-colors"
                      title="Mở chế độ Chẩn đoán 4 cột đối chiếu: Ảnh PDF gốc / Raw text / Processed / Reader"
                    >
                      <Layers className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>Chẩn đoán 4 cột</span>
                    </button>
                  )}
              </div>
            </div>

            {/* Chapter selector tabs */}
            {preparedBook.chapters && preparedBook.chapters.length > 1 && (
              <div className="px-6 py-2.5 border-b border-stone-200 dark:border-stone-800 flex items-center gap-2 overflow-x-auto bg-stone-100/50 dark:bg-stone-800/30">
                <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider shrink-0">
                  Mục lục chương:
                </span>
                {preparedBook.chapters.map((ch, idx) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setActivePreviewChapterIndex(idx);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      activePreviewChapterIndex === idx
                        ? "bg-amber-600 text-white shadow-2xs"
                        : "bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700"
                    }`}
                  >
                    {ch.title}
                  </button>
                ))}
              </div>
            )}

            {/* Blocks content preview container */}
            <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-4 bg-stone-50/50 dark:bg-stone-950/20">
              {(() => {
                const currentChapter = preparedBook.chapters
                  ? preparedBook.chapters[activePreviewChapterIndex]
                  : null;

                const blocksToRender: Block[] = currentChapter
                  ? currentChapter.blocks
                  : preparedBook.pages[activePreviewChapterIndex]?.content
                      ?.split("\n\n")
                      .filter(Boolean)
                      .map((p, pIdx) => ({
                        id: `p-${pIdx}`,
                        type: "paragraph" as const,
                        text: p,
                        sourcePage: activePreviewChapterIndex + 1,
                      })) || [];

                return (
                  <div className="max-w-2xl mx-auto space-y-5 bg-white dark:bg-stone-900 p-6 sm:p-8 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-sm">
                    <div className="border-b border-stone-200 dark:border-stone-800 pb-3 flex items-center justify-between">
                      <h4 className="font-serif font-bold text-lg text-stone-900 dark:text-stone-100">
                        {currentChapter?.title || `Chương ${activePreviewChapterIndex + 1}`}
                      </h4>
                      {currentChapter?.sourcePageStart && (
                        <span className="text-[11px] text-stone-500 font-medium bg-stone-100 dark:bg-stone-800 px-2 py-0.5 rounded">
                          Trang gốc: {currentChapter.sourcePageStart}
                          {currentChapter.sourcePageEnd &&
                          currentChapter.sourcePageEnd !== currentChapter.sourcePageStart
                            ? ` - ${currentChapter.sourcePageEnd}`
                            : ""}
                        </span>
                      )}
                    </div>

                    <div className="space-y-4">
                      {blocksToRender.map((block) => (
                        <div
                          key={block.id}
                          className="group relative p-2.5 rounded-xl hover:bg-stone-50 dark:hover:bg-stone-800/40 transition-colors border border-transparent hover:border-stone-200 dark:hover:border-stone-700"
                        >
                          {editingBlockId === block.id ? (
                            <div className="space-y-2">
                              <textarea
                                value={editingText}
                                onChange={(e) => setEditingText(e.target.value)}
                                rows={4}
                                className="w-full p-2.5 text-xs sm:text-sm rounded-lg border border-amber-500 bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 font-serif leading-relaxed"
                              />
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingBlockId(null)}
                                  className="px-2.5 py-1 text-xs text-stone-500 hover:text-stone-700 cursor-pointer"
                                >
                                  Hủy
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSaveBlockEdit(
                                      activePreviewChapterIndex,
                                      block.id
                                    )
                                  }
                                  className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>Lưu đoạn sửa</span>
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              {block.type === "image" &&
                                (block.imageUrl || block.assetKey) && (
                                  <div className="my-2 flex flex-col items-center">
                                    <img
                                      src={block.imageUrl || block.assetKey}
                                      alt={`Trang ${block.sourcePage}`}
                                      className="mx-auto max-h-[75vh] w-auto rounded-lg shadow-md object-contain my-4"
                                      loading="lazy"
                                    />
                                    <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-stone-500">
                                      <ImageIcon className="w-3 h-3" />
                                      Trang hình ảnh / minh họa gốc (Trang {block.sourcePage})
                                    </span>
                                  </div>
                                )}

                              {block.type === "heading" && (
                                <h3 className="font-serif font-bold text-base sm:text-lg text-amber-900 dark:text-amber-200 mt-2 mb-1">
                                  {block.text}
                                </h3>
                              )}

                              {block.type === "verse" && (
                                <div className="font-serif italic pl-5 border-l-2 border-amber-400 dark:border-amber-600 text-stone-800 dark:text-stone-200 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">
                                  {block.text}
                                </div>
                              )}

                              {block.type === "list" && (
                                <div className="font-serif text-stone-800 dark:text-stone-200 text-xs sm:text-sm leading-relaxed pl-2">
                                  {block.text}
                                </div>
                              )}

                              {block.type === "paragraph" && block.text && (
                                <p className="font-serif text-stone-800 dark:text-stone-200 text-xs sm:text-sm leading-relaxed">
                                  {block.text}
                                </p>
                              )}

                              {block.type !== "image" && (
                                <div className="mt-1 flex items-center justify-between text-[11px] opacity-60 group-hover:opacity-100 transition-opacity">
                                  <span className="text-stone-500 font-medium">
                                    {block.sourcePage &&
                                      `[Đối chiếu trang ${block.sourcePage}]`}
                                    {block.reviewStatus === "corrected" &&
                                      " • (Đã chỉnh sửa)"}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingBlockId(block.id);
                                      setEditingText(block.text || "");
                                    }}
                                    className="text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1 cursor-pointer font-medium"
                                    title="Chỉnh sửa nội dung đoạn này nếu cần"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                    <span>Sửa đoạn</span>
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Footer action buttons */}
            <div className="p-4 border-t border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setStep("select");
                }}
                className="px-4 py-2 text-xs sm:text-sm font-semibold text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-800 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Quay lại tệp</span>
              </button>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onClose();
                  }}
                  className="px-4 py-2 text-xs sm:text-sm font-medium text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-xl transition-colors cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={(e) => handleConfirmSave(false, e)}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white font-semibold text-xs sm:text-sm shadow-sm transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Lưu vào thư viện chung</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => handleConfirmSave(true, e)}
                  id="confirm-upload-book-btn"
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs sm:text-sm shadow-sm transition-colors cursor-pointer"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>Lưu & Mở đọc ngay</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* MODAL CHẨN ĐOÁN 4 CỘT ĐỐI CHIẾU TỪNG TRANG */}
      {isDiagnosticModalOpen && preparedBook && (
        <PdfDiagnosticModal
          isOpen={isDiagnosticModalOpen}
          onClose={() => setIsDiagnosticModalOpen(false)}
          book={preparedBook}
          pdfFileOrBlob={file || undefined}
          initialPage={1}
        />
      )}
    </div>
  );
};

export default UploadBookModal;
