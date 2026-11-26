import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  BookOpen,
  Upload,
  FileText,
  CheckCircle,
  AlertTriangle,
  Play,
  RotateCw,
  Search,
  Replace,
  Trash2,
  Plus,
  Eye,
  Globe,
  Lock,
  ArrowLeft,
  Save,
  Check,
  Undo2,
  FileCode,
  ShieldCheck,
  LogIn,
  LogOut,
  ExternalLink,
  Layers,
  Sparkles,
  HelpCircle,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import {
  adminApiClient,
  AdminDraft,
  AdminChapter,
  ConversionJobResponse,
  FindReplacePreview,
} from "../api/adminApi";
import { Book } from "../types";

interface AdminBooksStudioProps {
  onBackToDashboard: () => void;
  onPreviewBookInReader: (previewBook: Book) => void;
  onRefreshSharedLibrary: () => void;
}

export const AdminBooksStudio: React.FC<AdminBooksStudioProps> = ({
  onBackToDashboard,
  onPreviewBookInReader,
  onRefreshSharedLibrary,
}) => {
  const { user, isAdmin, isLoading: authLoading, signInWithGoogle, signOut } = useAuth();

  const [activeTab, setActiveTab] = useState<"list" | "new" | "editor">("list");
  const [drafts, setDrafts] = useState<AdminDraft[]>([]);
  const [publishedBooks, setPublishedBooks] = useState<AdminDraft[]>([]);
  const [loadingData, setLoadingData] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Form thêm sách mới
  const [newTitle, setNewTitle] = useState("");
  const [newAuthor, setNewAuthor] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newCategory, setNewCategory] = useState("Văn học kinh điển");
  const [newLanguage, setNewLanguage] = useState("vi");
  const [newRightsBasis, setNewRightsBasis] = useState("public_domain");
  const [newCustomId, setNewCustomId] = useState("");
  const [selectedPdfFile, setSelectedPdfFile] = useState<File | null>(null);
  const [selectedCoverFile, setSelectedCoverFile] = useState<File | null>(null);
  const [isSubmittingNew, setIsSubmittingNew] = useState(false);

  // Chi tiết sách đang biên tập
  const [currentDraft, setCurrentDraft] = useState<AdminDraft | null>(null);
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null);
  const [chapterTitleInput, setChapterTitleInput] = useState("");
  const [chapterContentInput, setChapterContentInput] = useState("");
  const [isSavingChapter, setIsSavingChapter] = useState(false);
  const [undoStack, setUndoStack] = useState<string[]>([]);

  // Split-screen đối chiếu PDF
  const [showPdfSplit, setShowPdfSplit] = useState(false);

  // Tìm kiếm & Thay thế
  const [showFindReplace, setShowFindReplace] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [frScopeAll, setFrScopeAll] = useState(true);
  const [frMatchCase, setFrMatchCase] = useState(false);
  const [frIsRegex, setFrIsRegex] = useState(false);
  const [frPreviews, setFrPreviews] = useState<FindReplacePreview[]>([]);
  const [isFinding, setIsFinding] = useState(false);

  // Nhập từ TXT / Markdown
  const [showImportTextModal, setShowImportTextModal] = useState(false);
  const [importRawText, setImportRawText] = useState("");
  const [importSplitHeading, setImportSplitHeading] = useState(true);
  const [isImporting, setIsImporting] = useState(false);

  // Job chuyển đổi PDF đang theo dõi
  const [activeJob, setActiveJob] = useState<ConversionJobResponse | null>(null);
  const jobPollIntervalRef = useRef<any>(null);

  const showNotification = (msg: string) => {
    setSuccessToast(msg);
    setTimeout(() => setSuccessToast(null), 4000);
  };

  // Tải danh sách sách nháp và sách đã xuất bản
  const loadBooksData = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingData(true);
    setErrorMessage(null);
    try {
      const [dList, pList] = await Promise.all([
        adminApiClient.getDrafts(),
        adminApiClient.getPublishedBooks(),
      ]);
      setDrafts(dList);
      setPublishedBooks(pList);
    } catch (err: any) {
      console.error("Lỗi nạp dữ liệu:", err);
      setErrorMessage(err.message || "Không thể tải danh sách sách.");
    } finally {
      setLoadingData(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) {
      loadBooksData();
    }
  }, [isAdmin, loadBooksData]);

  // Polling trạng thái Job chuyển đổi
  const startPollingJob = useCallback((jobId: string, bookId: string) => {
    if (jobPollIntervalRef.current) {
      clearInterval(jobPollIntervalRef.current);
    }

    jobPollIntervalRef.current = setInterval(async () => {
      try {
        const job = await adminApiClient.getJobStatus(jobId);
        setActiveJob(job);

        if (job.status === "ready" || job.status === "needs_review" || job.status === "failed") {
          clearInterval(jobPollIntervalRef.current);
          jobPollIntervalRef.current = null;
          // Nạp lại chi tiết bản nháp
          const updated = await adminApiClient.getDraftDetails(bookId);
          setCurrentDraft(updated);
          if (updated.chapters && updated.chapters.length > 0) {
            setSelectedChapterId(updated.chapters[0].id);
            setChapterTitleInput(updated.chapters[0].chapterTitle);
            setChapterContentInput(updated.chapters[0].content);
          }
          loadBooksData();
        }
      } catch (e) {
        console.warn("Lỗi poll job:", e);
      }
    }, 2000);
  }, [loadBooksData]);

  useEffect(() => {
    return () => {
      if (jobPollIntervalRef.current) {
        clearInterval(jobPollIntervalRef.current);
      }
    };
  }, []);

  // Chọn một bản nháp để vào màn hình biên tập
  const openDraftEditor = async (draft: AdminDraft) => {
    setErrorMessage(null);
    setLoadingData(true);
    try {
      const fullDraft = await adminApiClient.getDraftDetails(draft.id);
      setCurrentDraft(fullDraft);
      if (fullDraft.chapters && fullDraft.chapters.length > 0) {
        const firstCh = fullDraft.chapters[0];
        setSelectedChapterId(firstCh.id);
        setChapterTitleInput(firstCh.chapterTitle);
        setChapterContentInput(firstCh.content);
        setUndoStack([firstCh.content]);
      } else {
        setSelectedChapterId(null);
        setChapterTitleInput("");
        setChapterContentInput("");
        setUndoStack([]);
      }

      if (fullDraft.currentJobId && (fullDraft.status === "processing" || fullDraft.status === "queued")) {
        startPollingJob(fullDraft.currentJobId, fullDraft.id);
      } else {
        setActiveJob(null);
      }

      setActiveTab("editor");
    } catch (err: any) {
      setErrorMessage("Không thể mở bản nháp: " + err.message);
    } finally {
      setLoadingData(false);
    }
  };

  // Chuyển sang chương khác trong danh sách
  const selectChapter = (ch: AdminChapter) => {
    setSelectedChapterId(ch.id);
    setChapterTitleInput(ch.chapterTitle);
    setChapterContentInput(ch.content);
    setUndoStack([ch.content]);
  };

  // Lưu chỉnh sửa chương hiện tại
  const handleSaveCurrentChapter = async () => {
    if (!currentDraft || !selectedChapterId) return;
    setIsSavingChapter(true);
    try {
      await adminApiClient.updateChapter(
        currentDraft.id,
        selectedChapterId,
        chapterTitleInput,
        chapterContentInput
      );
      showNotification("Đã lưu nội dung chương thành công!");

      // Cập nhật lại state local
      if (currentDraft.chapters) {
        const updatedChapters = currentDraft.chapters.map((ch) =>
          ch.id === selectedChapterId
            ? {
                ...ch,
                chapterTitle: chapterTitleInput,
                content: chapterContentInput,
                wordCount: chapterContentInput.split(/\s+/).filter(Boolean).length,
              }
            : ch
        );
        setCurrentDraft({ ...currentDraft, chapters: updatedChapters });
      }
    } catch (err: any) {
      setErrorMessage("Lỗi khi lưu chương: " + err.message);
    } finally {
      setIsSavingChapter(false);
    }
  };

  // Thêm chương mới
  const handleAddNewChapter = async () => {
    if (!currentDraft) return;
    try {
      const res = await adminApiClient.addChapter(
        currentDraft.id,
        `Chương ${(currentDraft.chapters?.length || 0) + 1}`,
        "Nhập nội dung mới vào đây..."
      );
      showNotification("Đã tạo chương mới!");
      // Tải lại chi tiết
      const updated = await adminApiClient.getDraftDetails(currentDraft.id);
      setCurrentDraft(updated);
      if (res.chapter) {
        selectChapter(res.chapter);
      }
    } catch (err: any) {
      setErrorMessage("Lỗi thêm chương: " + err.message);
    }
  };

  // Xóa chương
  const handleDeleteChapter = async (chapterId: string) => {
    if (!currentDraft) return;
    if (!window.confirm("Bạn có chắc chắn muốn xóa chương này không?")) return;

    try {
      await adminApiClient.deleteChapter(currentDraft.id, chapterId);
      showNotification("Đã xóa chương thành công.");
      const updated = await adminApiClient.getDraftDetails(currentDraft.id);
      setCurrentDraft(updated);
      if (updated.chapters && updated.chapters.length > 0) {
        selectChapter(updated.chapters[0]);
      } else {
        setSelectedChapterId(null);
        setChapterTitleInput("");
        setChapterContentInput("");
      }
    } catch (err: any) {
      setErrorMessage("Lỗi xóa chương: " + err.message);
    }
  };

  // Tìm kiếm & Thay thế (Preview & Apply)
  const handleFindReplace = async (previewOnly: boolean) => {
    if (!currentDraft || !findText) return;
    setIsFinding(true);
    try {
      const res = await adminApiClient.findAndReplace(currentDraft.id, {
        searchText: findText,
        replaceText,
        chapterId: frScopeAll ? null : selectedChapterId,
        matchCase: frMatchCase,
        isRegex: frIsRegex,
        previewOnly,
      });

      if (previewOnly) {
        setFrPreviews(res.previewResults || []);
        showNotification(`Tìm thấy ${res.totalMatches} vị trí phù hợp.`);
      } else {
        showNotification(`Đã thay thế thành công ${res.totalMatches} vị trí.`);
        setFrPreviews([]);
        // Tải lại chi tiết
        const updated = await adminApiClient.getDraftDetails(currentDraft.id);
        setCurrentDraft(updated);
        if (selectedChapterId && updated.chapters) {
          const curr = updated.chapters.find((c) => c.id === selectedChapterId);
          if (curr) {
            setChapterContentInput(curr.content);
            setUndoStack((prev) => [...prev, curr.content]);
          }
        }
      }
    } catch (err: any) {
      setErrorMessage("Lỗi tìm kiếm thay thế: " + err.message);
    } finally {
      setIsFinding(false);
    }
  };

  // Hoàn tác (Undo) cho nội dung chương
  const handleUndoChapter = () => {
    if (undoStack.length > 1) {
      const newStack = [...undoStack];
      newStack.pop(); // loại bỏ state hiện tại
      const prevContent = newStack[newStack.length - 1];
      setChapterContentInput(prevContent);
      setUndoStack(newStack);
      showNotification("Đã hoàn tác thao tác gần nhất.");
    }
  };

  // Chuyển đổi lại (Re-conversion) từ file PDF gốc đã lưu
  const handleTriggerReconversion = async () => {
    if (!currentDraft) return;
    if (
      !window.confirm(
        "Bạn có chắc muốn chạy lại pipeline chuyển đổi PDF? Các phân đoạn chương sẽ được tạo lại theo bộ bóc tách mới nhất."
      )
    ) {
      return;
    }

    try {
      const jobId = await adminApiClient.startConversion(currentDraft.id);
      showNotification("Đã bắt đầu chuyển đổi lại PDF...");
      startPollingJob(jobId, currentDraft.id);
    } catch (err: any) {
      setErrorMessage("Lỗi chạy lại chuyển đổi: " + err.message);
    }
  };

  // Nhập nội dung từ tệp TXT / Markdown
  const handleImportTextSubmit = async () => {
    if (!currentDraft || !importRawText.trim()) return;
    setIsImporting(true);
    try {
      const res = await adminApiClient.importText(
        currentDraft.id,
        importRawText,
        importSplitHeading
      );
      showNotification(`Đã nhập thành công ${res.importedChapters} chương (~${res.totalWords} từ).`);
      setShowImportTextModal(false);
      setImportRawText("");
      const updated = await adminApiClient.getDraftDetails(currentDraft.id);
      setCurrentDraft(updated);
      if (updated.chapters && updated.chapters.length > 0) {
        selectChapter(updated.chapters[0]);
      }
    } catch (err: any) {
      setErrorMessage("Lỗi nhập văn bản: " + err.message);
    } finally {
      setIsImporting(false);
    }
  };

  // Xuất bản sách ra Thư viện chung (Publish)
  const handlePublish = async () => {
    if (!currentDraft) return;
    if (
      !window.confirm(
        `Xác nhận xuất bản "${currentDraft.title}" vào Thư viện chung? Tất cả độc giả READ+ sẽ đọc được tác phẩm này.`
      )
    ) {
      return;
    }

    try {
      await adminApiClient.publishBook(currentDraft.id);
      showNotification(`Đã xuất bản tác phẩm "${currentDraft.title}" thành công!`);
      const updated = await adminApiClient.getDraftDetails(currentDraft.id);
      setCurrentDraft(updated);
      loadBooksData();
      onRefreshSharedLibrary();
    } catch (err: any) {
      setErrorMessage("Không thể xuất bản: " + err.message);
    }
  };

  // Gỡ xuất bản sách khỏi Thư viện chung (Unpublish)
  const handleUnpublish = async (bookId: string) => {
    if (
      !window.confirm(
        "Bạn có chắc muốn gỡ tác phẩm này khỏi Thư viện chung? Sách sẽ quay lại trạng thái bản nháp riêng tư."
      )
    ) {
      return;
    }

    try {
      await adminApiClient.unpublishBook(bookId);
      showNotification("Đã gỡ sách khỏi Thư viện chung.");
      loadBooksData();
      onRefreshSharedLibrary();
      if (currentDraft && currentDraft.id === bookId) {
        const updated = await adminApiClient.getDraftDetails(bookId);
        setCurrentDraft(updated);
      }
    } catch (err: any) {
      setErrorMessage("Lỗi khi gỡ xuất bản: " + err.message);
    }
  };

  // Xóa hoàn toàn bản nháp
  const handleDeleteDraft = async (bookId: string) => {
    if (!window.confirm("CẢNH BÁO: Bạn có chắc muốn xóa vĩnh viễn bản nháp này cùng toàn bộ các chương?")) {
      return;
    }
    try {
      await adminApiClient.deleteDraft(bookId);
      showNotification("Đã xóa bản nháp.");
      if (currentDraft && currentDraft.id === bookId) {
        setCurrentDraft(null);
        setActiveTab("list");
      }
      loadBooksData();
    } catch (err: any) {
      setErrorMessage("Lỗi xóa bản nháp: " + err.message);
    }
  };

  // Xem trước trong giao diện Native Reader của READ+
  const handlePreviewInReader = () => {
    if (!currentDraft) return;

    // Chuyển đổi chapters sang cấu trúc pages mà Reader mong muốn
    const pages = (currentDraft.chapters || []).map((ch, idx) => ({
      pageNumber: idx + 1,
      chapterTitle: ch.chapterTitle,
      content: ch.content,
    }));

    if (pages.length === 0) {
      alert("Bản nháp chưa có chương nào để xem trước.");
      return;
    }

    const previewBook: Book = {
      id: currentDraft.id,
      title: currentDraft.title,
      author: currentDraft.author,
      description: currentDraft.description,
      category: currentDraft.category,
      coverUrl: currentDraft.coverUrl,
      totalPages: pages.length,
      currentPage: 1,
      progressPercentage: 0,
      fileType: "pdf",
      lastReadAt: "Xem trước quản trị",
      pages,
      isUnabridged: true,
      originalSource: currentDraft.hasOriginalPdf ? `/api/storage/pdf/${currentDraft.id}` : undefined,
    };

    onPreviewBookInReader(previewBook);
  };

  // Xử lý tạo sách mới + tải PDF
  const handleCreateNewBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      alert("Vui lòng nhập tên sách");
      return;
    }

    setIsSubmittingNew(true);
    setErrorMessage(null);

    try {
      // 1. Tạo bản nháp sách trong Firestore
      const draft = await adminApiClient.createDraft({
        title: newTitle.trim(),
        author: newAuthor.trim() || "Nhiều tác giả",
        description: newDescription.trim(),
        category: newCategory,
        language: newLanguage,
        rightsBasis: newRightsBasis,
        customId: newCustomId.trim() || undefined,
      });

      // 2. Nếu có ảnh bìa, tải lên
      if (selectedCoverFile) {
        await adminApiClient.uploadCoverFile(draft.id, selectedCoverFile);
      }

      // 3. Nếu có tệp PDF gốc, tải lên máy chủ và khởi chạy chuyển đổi
      if (selectedPdfFile) {
        await adminApiClient.uploadPdfFile(draft.id, selectedPdfFile);
        const jobId = await adminApiClient.startConversion(draft.id);
        startPollingJob(jobId, draft.id);
      }

      showNotification(`Đã tạo bản nháp "${draft.title}" thành công!`);

      // Reset form
      setNewTitle("");
      setNewAuthor("");
      setNewDescription("");
      setSelectedPdfFile(null);
      setSelectedCoverFile(null);
      setNewCustomId("");

      // Mở ngay màn hình biên tập
      openDraftEditor(draft);
      loadBooksData();
    } catch (err: any) {
      console.error("Lỗi tạo sách:", err);
      setErrorMessage("Không thể tạo sách: " + err.message);
    } finally {
      setIsSubmittingNew(false);
    }
  };

  // MÀN HÌNH XÁC THỰC: Nếu chưa đăng nhập hoặc không phải admin
  if (authLoading) {
    return (
      <div className="min-h-screen bg-stone-900 text-stone-200 flex flex-col items-center justify-center p-6">
        <RotateCw className="w-8 h-8 text-amber-500 animate-spin mb-4" />
        <p className="text-stone-400 font-medium">Đang xác thực quyền Quản trị viên...</p>
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen bg-stone-950 text-stone-100 flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full bg-stone-900/90 border border-stone-800 rounded-2xl p-8 shadow-2xl backdrop-blur-md">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mb-6 text-amber-400">
            <Lock className="w-7 h-7" />
          </div>

          <h2 className="text-2xl font-bold font-serif mb-2 text-stone-100">
            Khu Vực Quản Trị Thư Viện
          </h2>
          <p className="text-stone-400 text-sm mb-6 leading-relaxed">
            Chức năng này được bảo vệ nghiêm ngặt trên cả giao diện, API, cơ sở dữ liệu Firestore và Object Storage. Chỉ tài khoản chủ sở hữu đã được ủy quyền mới có quyền thêm sách, biên tập và xuất bản.
          </p>

          {!user ? (
            <button
              onClick={signInWithGoogle}
              className="w-full flex items-center justify-center gap-3 px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold shadow-lg shadow-amber-500/20 transition-all cursor-pointer"
            >
              <LogIn className="w-5 h-5" />
              Đăng nhập với Google Admin
            </button>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-red-950/40 border border-red-800/40 text-red-300 text-sm">
                <p className="font-semibold mb-1">Từ chối truy cập:</p>
                <p>
                  Tài khoản <span className="font-mono text-xs">{user.email}</span> không nằm trong danh sách Quản trị viên của hệ thống.
                </p>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={signOut}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-sm font-medium transition cursor-pointer"
                >
                  Đăng xuất tài khoản này
                </button>
                <button
                  onClick={onBackToDashboard}
                  className="flex-1 px-4 py-2.5 rounded-xl border border-stone-700 hover:bg-stone-800 text-stone-300 text-sm font-medium transition cursor-pointer"
                >
                  Quay lại Thư viện
                </button>
              </div>
            </div>
          )}

          <div className="mt-8 pt-6 border-t border-stone-800/80 flex items-center justify-between text-xs text-stone-500">
            <span>READ+ Studio v4.0</span>
            <button
              onClick={onBackToDashboard}
              className="text-stone-400 hover:text-stone-200 underline cursor-pointer"
            >
              Về trang chủ
            </button>
          </div>
        </div>
      </div>
    );
  }

  // GIAO DIỆN CHÍNH QUẢN TRỊ VIÊN
  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 flex flex-col">
      {/* Toast thông báo */}
      {successToast && (
        <div className="fixed top-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-xl bg-emerald-900/90 border border-emerald-500/50 text-emerald-100 shadow-2xl backdrop-blur-md animate-fade-in text-sm font-medium">
          <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{successToast}</span>
        </div>
      )}

      {/* Thông báo lỗi */}
      {errorMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-5 py-3 rounded-xl bg-red-900/90 border border-red-500/50 text-red-100 shadow-2xl backdrop-blur-md text-sm font-medium">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{errorMessage}</span>
          <button
            onClick={() => setErrorMessage(null)}
            className="ml-3 text-red-300 hover:text-white text-xs underline cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Thanh Header Quản Trị */}
      <header className="sticky top-0 z-40 bg-stone-900/95 border-b border-stone-800 backdrop-blur-md px-4 sm:px-8 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button
            onClick={onBackToDashboard}
            className="flex items-center gap-2 text-stone-400 hover:text-stone-100 text-sm font-medium transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Về Thư viện chung</span>
          </button>
          <div className="h-4 w-px bg-stone-700" />
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-400" />
            <h1 className="text-base font-bold text-stone-100 font-serif">
              Quản Trị Thư Viện Sách (READ+)
            </h1>
          </div>
        </div>

        {/* User bar & Tabs */}
        <div className="flex items-center gap-3">
          <nav className="flex items-center p-1 bg-stone-950/70 border border-stone-800 rounded-xl text-xs font-medium">
            <button
              onClick={() => setActiveTab("list")}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                activeTab === "list"
                  ? "bg-amber-500 text-stone-950 font-bold shadow-sm"
                  : "text-stone-400 hover:text-stone-200"
              }`}
            >
              Danh mục ({drafts.length + publishedBooks.length})
            </button>
            <button
              onClick={() => setActiveTab("new")}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1 ${
                activeTab === "new"
                  ? "bg-amber-500 text-stone-950 font-bold shadow-sm"
                  : "text-stone-400 hover:text-stone-200"
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm sách mới
            </button>
            {currentDraft && (
              <button
                onClick={() => setActiveTab("editor")}
                className={`px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1 ${
                  activeTab === "editor"
                    ? "bg-amber-500 text-stone-950 font-bold shadow-sm"
                    : "text-stone-400 hover:text-stone-200"
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Đang sửa: {currentDraft.title.slice(0, 16)}...
              </button>
            )}
          </nav>

          <div className="hidden md:flex items-center gap-2 pl-2 border-l border-stone-800 text-xs text-stone-400">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span className="font-mono text-stone-300">{user.email}</span>
            <button
              onClick={signOut}
              title="Đăng xuất"
              className="p-1.5 text-stone-400 hover:text-stone-200 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* NỘI DUNG TỪNG TAB */}
      <main className="flex-1 p-4 sm:p-8 max-w-7xl mx-auto w-full">
        {/* ======================================================== */}
        {/* TAB 1: DANH MỤC SÁCH (BẢN NHÁP & ĐÃ XUẤT BẢN) */}
        {/* ======================================================== */}
        {activeTab === "list" && (
          <div className="space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold font-serif text-stone-100">
                  Quản lý Tác Phẩm Thư Viện
                </h2>
                <p className="text-stone-400 text-sm">
                  Theo dõi trạng thái các bản thảo chuyển đổi PDF và các sách đã xuất bản ra Thư viện chung cho cộng đồng độc giả.
                </p>
              </div>
              <button
                onClick={() => setActiveTab("new")}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-sm transition cursor-pointer shadow-lg shadow-amber-500/20"
              >
                <Plus className="w-4 h-4" />
                Thêm sách mới từ PDF
              </button>
            </div>

            {loadingData && (
              <div className="p-8 text-center text-stone-400 flex items-center justify-center gap-2">
                <RotateCw className="w-5 h-5 animate-spin text-amber-500" />
                <span>Đang tải danh sách tác phẩm từ cơ sở dữ liệu...</span>
              </div>
            )}

            {/* SÁCH ĐÃ XUẤT BẢN (PUBLISHED) */}
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-emerald-400 font-semibold text-sm">
                <Globe className="w-4 h-4" />
                <h3>SÁCH ĐÃ XUẤT BẢN RA THƯ VIỆN CHUNG ({publishedBooks.length})</h3>
              </div>

              {publishedBooks.length === 0 ? (
                <div className="p-6 rounded-2xl bg-stone-900/40 border border-stone-800 text-center text-stone-400 text-sm">
                  Chưa có cuốn sách nào được xuất bản công khai. Hãy thêm sách từ bản nháp bên dưới.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {publishedBooks.map((book, idx) => (
                    <div
                      key={`${book.id}-${idx}`}
                      className="p-4 rounded-2xl bg-stone-900/70 border border-stone-800 hover:border-emerald-500/50 transition-all flex flex-col justify-between"
                    >
                      <div className="flex gap-3">
                        <img
                          src={book.coverUrl}
                          alt={book.title}
                          className="w-16 h-22 object-cover rounded-lg border border-stone-800 shrink-0 shadow-md"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[11px] font-medium mb-1">
                            <Check className="w-3 h-3" />
                            Đang hiển thị công khai
                          </div>
                          <h4 className="font-bold text-stone-100 truncate text-sm">
                            {book.title}
                          </h4>
                          <p className="text-stone-400 text-xs truncate">{book.author}</p>
                          <div className="mt-2 text-[11px] text-stone-400 flex items-center gap-2">
                            <span>{book.totalChapters || 0} chương</span>
                            <span>•</span>
                            <span>~{(book.totalWords || 0).toLocaleString()} từ</span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-stone-800 flex items-center justify-between text-xs">
                        <button
                          onClick={() => openDraftEditor(book)}
                          className="text-amber-400 hover:text-amber-300 font-medium transition cursor-pointer"
                        >
                          Biên tập lại
                        </button>
                        <button
                          onClick={() => handleUnpublish(book.id)}
                          className="text-stone-400 hover:text-red-400 transition cursor-pointer"
                          title="Gỡ khỏi thư viện chung"
                        >
                          Gỡ xuất bản
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* BẢN NHÁP & SÁCH ĐANG XỬ LÝ (DRAFTS) */}
            <div className="space-y-4 pt-4 border-t border-stone-800">
              <div className="flex items-center gap-2 text-amber-400 font-semibold text-sm">
                <FileText className="w-4 h-4" />
                <h3>BẢN NHÁP RIÊNG TƯ ĐANG BIÊN TẬP ({drafts.length})</h3>
              </div>

              {drafts.length === 0 ? (
                <div className="p-8 rounded-2xl bg-stone-900/40 border border-stone-800 text-center text-stone-400 text-sm">
                  Chưa có bản nháp nào. Bấm nút <b>"Thêm sách mới từ PDF"</b> ở trên để bắt đầu!
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {drafts.map((draft) => {
                    const isProcessing =
                      draft.status === "processing" || draft.status === "queued";
                    const isReady = draft.status === "ready";
                    const isNeedsReview = draft.status === "needs_review";

                    return (
                      <div
                        key={draft.id}
                        className="p-4 rounded-2xl bg-stone-900/60 border border-stone-800 hover:border-amber-500/50 transition-all flex flex-col justify-between"
                      >
                        <div className="flex gap-3">
                          <img
                            src={draft.coverUrl}
                            alt={draft.title}
                            className="w-16 h-22 object-cover rounded-lg border border-stone-800 shrink-0 shadow-md"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="mb-1">
                              {isProcessing && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-400 border border-amber-500/20 text-[11px] font-medium animate-pulse">
                                  <RotateCw className="w-3 h-3 animate-spin" />
                                  Đang chuyển đổi PDF
                                </span>
                              )}
                              {isReady && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[11px] font-medium">
                                  <Check className="w-3 h-3" />
                                  Sẵn sàng xuất bản
                                </span>
                              )}
                              {isNeedsReview && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-300 border border-amber-500/20 text-[11px] font-medium">
                                  <AlertTriangle className="w-3 h-3" />
                                  Cần rà soát ({draft.warningsCount || 0} cảnh báo)
                                </span>
                              )}
                              {draft.status === "uploading" && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-stone-700 text-stone-300 text-[11px] font-medium">
                                  Chờ nạp nội dung
                                </span>
                              )}
                            </div>

                            <h4 className="font-bold text-stone-100 truncate text-sm">
                              {draft.title}
                            </h4>
                            <p className="text-stone-400 text-xs truncate">{draft.author}</p>

                            <div className="mt-2 text-[11px] text-stone-400 flex items-center gap-2">
                              <span>{draft.totalChapters || 0} chương</span>
                              <span>•</span>
                              <span>{draft.totalPages || 0} trang</span>
                            </div>
                          </div>
                        </div>

                        <div className="mt-4 pt-3 border-t border-stone-800 flex items-center justify-between text-xs">
                          <button
                            onClick={() => openDraftEditor(draft)}
                            className="px-3 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 font-medium transition cursor-pointer"
                          >
                            Vào biên tập &rarr;
                          </button>
                          <button
                            onClick={() => handleDeleteDraft(draft.id)}
                            className="text-stone-400 hover:text-red-400 transition p-1 cursor-pointer"
                            title="Xóa bản nháp"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 2: MÀN HÌNH THÊM SÁCH MỚI (YÊU CẦU D) */}
        {/* ======================================================== */}
        {activeTab === "new" && (
          <div className="max-w-2xl mx-auto space-y-6">
            <div>
              <h2 className="text-xl font-bold font-serif text-stone-100">
                Thêm Tác Phẩm Mới Vào Thư Viện
              </h2>
              <p className="text-stone-400 text-sm">
                Nhập thông tin siêu dữ liệu, tải ảnh bìa và tải tệp PDF gốc để hệ thống tự động bóc tách thành các chương có cấu trúc reflow. Sách sẽ được lưu dưới dạng Bản nháp và <b>KHÔNG</b> tự động công khai cho đến khi bạn duyệt và xuất bản.
              </p>
            </div>

            <form onSubmit={handleCreateNewBook} className="space-y-5 bg-stone-900/60 border border-stone-800 rounded-2xl p-6">
              <div>
                <label className="block text-xs font-semibold text-stone-300 uppercase tracking-wider mb-1.5">
                  Tên Sách / Tiêu Đề Tác Phẩm *
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Ví dụ: Số Đỏ, Tắt Đèn, Truyện Kiều..."
                  className="w-full px-4 py-2.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500 text-stone-100 text-sm focus:outline-none transition"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-300 uppercase tracking-wider mb-1.5">
                    Tác Giả *
                  </label>
                  <input
                    type="text"
                    required
                    value={newAuthor}
                    onChange={(e) => setNewAuthor(e.target.value)}
                    placeholder="Ví dụ: Vũ Trọng Phụng"
                    className="w-full px-4 py-2.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500 text-stone-100 text-sm focus:outline-none transition"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-300 uppercase tracking-wider mb-1.5">
                    Thể Loại
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500 text-stone-100 text-sm focus:outline-none transition"
                  >
                    <option value="Văn học kinh điển">Văn học kinh điển</option>
                    <option value="Tiểu thuyết & Truyện ngắn">Tiểu thuyết & Truyện ngắn</option>
                    <option value="Triết học & Tư tưởng">Triết học & Tư tưởng</option>
                    <option value="Lịch sử & Địa lý">Lịch sử & Địa lý</option>
                    <option value="Khoa học & Kỹ thuật">Khoa học & Kỹ thuật</option>
                    <option value="Phát triển bản thân">Phát triển bản thân</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-300 uppercase tracking-wider mb-1.5">
                  Mô Tả Tóm Tắt Tác Phẩm
                </label>
                <textarea
                  rows={3}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Giới thiệu đôi nét về hoàn cảnh ra đời, bối cảnh và giá trị nghệ thuật..."
                  className="w-full px-4 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500 text-stone-100 text-sm focus:outline-none transition resize-none"
                />
              </div>

              {/* Căn cứ bản quyền / Quyền phân phối (Yêu cầu D) */}
              <div>
                <label className="block text-xs font-semibold text-stone-300 uppercase tracking-wider mb-1.5">
                  Căn Cứ Bản Quyền / Quyền Phân Phối *
                </label>
                <select
                  value={newRightsBasis}
                  onChange={(e) => setNewRightsBasis(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500 text-stone-100 text-sm focus:outline-none transition"
                >
                  <option value="public_domain">
                    Thuộc phạm vi công cộng (Public Domain - Tác giả qua đời trên 50 năm)
                  </option>
                  <option value="author_permission">
                    Được sự cho phép bằng văn bản từ tác giả hoặc đơn vị nắm giữ bản quyền
                  </option>
                  <option value="open_access">
                    Tài liệu mở học thuật (Creative Commons / Open Access)
                  </option>
                  <option value="educational_fair_use">
                    Trích đoạn phục vụ nghiên cứu & giảng dạy phi thương mại
                  </option>
                </select>
              </div>

              {/* Tải tệp PDF gốc */}
              <div>
                <label className="block text-xs font-semibold text-stone-300 uppercase tracking-wider mb-1.5">
                  Tệp PDF Gốc (Lưu trữ an toàn trên máy chủ)
                </label>
                <div className="border-2 border-dashed border-stone-800 hover:border-amber-500/60 rounded-xl p-4 text-center cursor-pointer transition">
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={(e) => setSelectedPdfFile(e.target.files?.[0] || null)}
                    className="hidden"
                    id="pdf-upload-input"
                  />
                  <label htmlFor="pdf-upload-input" className="cursor-pointer block">
                    <Upload className="w-8 h-8 text-amber-500 mx-auto mb-2" />
                    {selectedPdfFile ? (
                      <div>
                        <p className="text-sm font-semibold text-stone-200">
                          {selectedPdfFile.name}
                        </p>
                        <p className="text-xs text-stone-400">
                          {(selectedPdfFile.size / (1024 * 1024)).toFixed(2)} MB • Bấm để chọn tệp khác
                        </p>
                      </div>
                    ) : (
                      <div>
                        <p className="text-sm text-stone-300">
                          Kéo thả hoặc bấm để chọn tệp PDF (.pdf)
                        </p>
                        <p className="text-xs text-stone-400 mt-1">
                          Hỗ trợ sách nhiều trang, tự động phân tích và khử lỗi chèn khoảng trắng
                        </p>
                      </div>
                    )}
                  </label>
                </div>
              </div>

              {/* Tải ảnh bìa tùy chọn */}
              <div>
                <label className="block text-xs font-semibold text-stone-300 uppercase tracking-wider mb-1.5">
                  Ảnh Bìa Sách (Tùy chọn)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setSelectedCoverFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-stone-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-stone-800 file:text-stone-200 hover:file:bg-stone-700 cursor-pointer"
                />
              </div>

              <div className="pt-4 flex items-center justify-end gap-3 border-t border-stone-800">
                <button
                  type="button"
                  onClick={() => setActiveTab("list")}
                  className="px-4 py-2.5 rounded-xl border border-stone-800 hover:bg-stone-800 text-stone-300 text-sm font-medium transition cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingNew}
                  className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-stone-950 font-semibold text-sm transition cursor-pointer shadow-lg shadow-amber-500/20 flex items-center gap-2"
                >
                  {isSubmittingNew ? (
                    <>
                      <RotateCw className="w-4 h-4 animate-spin" />
                      Đang xử lý tải lên...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      Tạo Bản Nháp & Bắt Đầu
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 3: MÀN HÌNH BIÊN TẬP BẢN NHÁP (YÊU CẦU F & G) */}
        {/* ======================================================== */}
        {activeTab === "editor" && currentDraft && (
          <div className="space-y-6">
            {/* Thanh công cụ đỉnh của Bản Nháp */}
            <div className="bg-stone-900/80 border border-stone-800 rounded-2xl p-4 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 font-medium">
                    Bản nháp v{currentDraft.version} • {currentDraft.status}
                  </span>
                  {currentDraft.status === "published" && (
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium flex items-center gap-1">
                      <Globe className="w-3 h-3" /> Đã xuất bản
                    </span>
                  )}
                </div>
                <h2 className="text-xl font-bold font-serif text-stone-100">
                  {currentDraft.title}
                </h2>
                <p className="text-stone-400 text-xs mt-0.5">
                  Tác giả: <span className="text-stone-200">{currentDraft.author}</span> • Tổng số:{" "}
                  <span className="text-stone-200">{currentDraft.chapters?.length || 0} chương</span> • ~
                  <span className="text-stone-200">{(currentDraft.totalWords || 0).toLocaleString()} từ</span>
                </p>
              </div>

              {/* Nhóm nút hành động chính */}
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  onClick={handlePreviewInReader}
                  className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
                  title="Xem trước trên giao diện Reader của độc giả"
                >
                  <Eye className="w-4 h-4 text-amber-400" />
                  Xem trước với Reader
                </button>

                <button
                  onClick={() => setShowPdfSplit(!showPdfSplit)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                    showPdfSplit
                      ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                      : "bg-stone-800 hover:bg-stone-700 text-stone-300"
                  }`}
                  title="Mở song song tệp PDF gốc để so sánh từng trang"
                >
                  <Layers className="w-4 h-4" />
                  {showPdfSplit ? "Đóng đối chiếu PDF" : "Đối chiếu PDF gốc"}
                </button>

                <button
                  onClick={() => setShowFindReplace(!showFindReplace)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                    showFindReplace
                      ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                      : "bg-stone-800 hover:bg-stone-700 text-stone-300"
                  }`}
                  title="Tìm kiếm và thay thế văn bản"
                >
                  <Search className="w-4 h-4" />
                  Tìm & Thay thế
                </button>

                <button
                  onClick={() => setShowImportTextModal(true)}
                  className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
                  title="Nhập văn bản sạch từ tệp TXT / Markdown"
                >
                  <FileCode className="w-4 h-4" />
                  Nhập TXT / MD
                </button>

                {currentDraft.hasOriginalPdf && (
                  <button
                    onClick={handleTriggerReconversion}
                    className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
                    title="Chuyển đổi lại toàn bộ trang từ PDF gốc"
                  >
                    <RotateCw className="w-4 h-4" />
                    Chuyển đổi lại
                  </button>
                )}

                {/* Nút Xuất Bản / Gỡ Xuất Bản */}
                {currentDraft.status === "published" ? (
                  <button
                    onClick={() => handleUnpublish(currentDraft.id)}
                    className="px-4 py-2 rounded-xl bg-red-950/80 hover:bg-red-900 border border-red-700 text-red-200 text-xs font-semibold transition cursor-pointer"
                  >
                    Gỡ khỏi Thư viện
                  </button>
                ) : (
                  <button
                    onClick={handlePublish}
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer shadow-lg shadow-emerald-600/20 flex items-center gap-1.5"
                  >
                    <Globe className="w-4 h-4" />
                    Xuất bản ra Thư viện chung
                  </button>
                )}
              </div>
            </div>

            {/* Tiến trình Job chuyển đổi nếu có */}
            {activeJob && (
              <div className="p-4 rounded-2xl bg-amber-950/30 border border-amber-700/50 space-y-2">
                <div className="flex items-center justify-between text-xs text-amber-300 font-medium">
                  <div className="flex items-center gap-2">
                    <RotateCw className="w-3.5 h-3.5 animate-spin" />
                    <span>{activeJob.stage}</span>
                  </div>
                  <span>{activeJob.progress}%</span>
                </div>
                <div className="w-full bg-stone-800 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-amber-500 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${activeJob.progress}%` }}
                  />
                </div>
                {activeJob.warnings && activeJob.warnings.length > 0 && (
                  <div className="text-[11px] text-amber-400/80 pt-1">
                    Lưu ý: Có {activeJob.warnings.length} trang cần xem xét lại bố cục/chất lượng ảnh.
                  </div>
                )}
              </div>
            )}

            {/* Panel Tìm kiếm & Thay thế (khi bấm toggle) */}
            {showFindReplace && (
              <div className="p-4 rounded-2xl bg-stone-900 border border-stone-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                    <Replace className="w-4 h-4" /> Tìm kiếm & Thay thế hàng loạt
                  </span>
                  <button
                    onClick={() => setShowFindReplace(false)}
                    className="text-stone-400 hover:text-stone-200 text-xs cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={findText}
                    onChange={(e) => setFindText(e.target.value)}
                    placeholder="Chuỗi cần tìm..."
                    className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 focus:outline-none focus:border-amber-500"
                  />
                  <input
                    type="text"
                    value={replaceText}
                    onChange={(e) => setReplaceText(e.target.value)}
                    placeholder="Thay thế bằng..."
                    className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-stone-300 pt-1">
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={frScopeAll}
                        onChange={(e) => setFrScopeAll(e.target.checked)}
                      />
                      Toàn bộ sách ({currentDraft.chapters?.length || 0} chương)
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={frMatchCase}
                        onChange={(e) => setFrMatchCase(e.target.checked)}
                      />
                      Phân biệt HOA / thường
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={frIsRegex}
                        onChange={(e) => setFrIsRegex(e.target.checked)}
                      />
                      Regular Expression
                    </label>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleFindReplace(true)}
                      disabled={isFinding || !findText}
                      className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-medium cursor-pointer"
                    >
                      Xem trước (Preview)
                    </button>
                    <button
                      onClick={() => handleFindReplace(false)}
                      disabled={isFinding || !findText}
                      className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs cursor-pointer"
                    >
                      Thay thế tất cả
                    </button>
                  </div>
                </div>

                {/* Previews kết quả tìm kiếm */}
                {frPreviews.length > 0 && (
                  <div className="mt-3 p-3 rounded-xl bg-stone-950 border border-stone-800 text-xs space-y-2 max-h-48 overflow-y-auto">
                    <p className="font-semibold text-amber-400">
                      Tìm thấy tại các chương sau:
                    </p>
                    {frPreviews.map((p) => (
                      <div key={p.chapterId} className="border-b border-stone-800/60 pb-1.5">
                        <span className="font-bold text-stone-200">{p.chapterTitle}: </span>
                        <span className="text-amber-400 font-mono">({p.matchCount} lần)</span>
                        <div className="text-stone-400 italic text-[11px] mt-0.5">
                          {p.snippets.join(" • ")}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* KHÔNG GIAN BIÊN TẬP CHÍNH (2 hoặc 3 cột: Danh sách chương + Soạn thảo + [PDF đối chiếu]) */}
            <div
              className={`grid gap-6 ${
                showPdfSplit
                  ? "grid-cols-1 lg:grid-cols-12"
                  : "grid-cols-1 lg:grid-cols-4"
              }`}
            >
              {/* CỘT 1: DANH SÁCH CHƯƠNG */}
              <div
                className={`${
                  showPdfSplit ? "lg:col-span-3" : "lg:col-span-1"
                } bg-stone-900/60 border border-stone-800 rounded-2xl p-4 flex flex-col max-h-[720px]`}
              >
                <div className="flex items-center justify-between pb-3 border-b border-stone-800 mb-3">
                  <span className="text-xs font-bold uppercase tracking-wider text-stone-400">
                    Mục Lục ({currentDraft.chapters?.length || 0})
                  </span>
                  <button
                    onClick={handleAddNewChapter}
                    className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-amber-400 transition cursor-pointer"
                    title="Thêm chương mới"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
                  {(!currentDraft.chapters || currentDraft.chapters.length === 0) && (
                    <div className="p-4 text-center text-stone-400 text-xs">
                      Chưa có chương nào. Hãy bấm "+" để thêm.
                    </div>
                  )}
                  {currentDraft.chapters?.map((ch, idx) => {
                    const isSelected = ch.id === selectedChapterId;
                    return (
                      <div
                        key={ch.id}
                        onClick={() => selectChapter(ch)}
                        className={`group p-2.5 rounded-xl text-xs transition cursor-pointer flex items-center justify-between ${
                          isSelected
                            ? "bg-amber-500 text-stone-950 font-bold shadow-md"
                            : "bg-stone-950/60 hover:bg-stone-800 text-stone-300"
                        }`}
                      >
                        <div className="min-w-0 flex-1 pr-2">
                          <p className="truncate">{ch.chapterTitle || `Chương ${idx + 1}`}</p>
                          <p
                            className={`text-[10px] ${
                              isSelected ? "text-stone-900" : "text-stone-400"
                            }`}
                          >
                            ~{(ch.wordCount || 0).toLocaleString()} từ
                          </p>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteChapter(ch.id);
                          }}
                          className={`opacity-0 group-hover:opacity-100 transition p-1 hover:text-red-500 cursor-pointer ${
                            isSelected ? "text-stone-900" : "text-stone-400"
                          }`}
                          title="Xóa chương này"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* CỘT 2: TRÌNH SOẠN THẢO VĂN BẢN UNICODE TIẾNG VIỆT */}
              <div
                className={`${
                  showPdfSplit ? "lg:col-span-5" : "lg:col-span-3"
                } bg-stone-900/60 border border-stone-800 rounded-2xl p-4 sm:p-6 flex flex-col max-h-[720px]`}
              >
                {selectedChapterId ? (
                  <div className="flex flex-col h-full space-y-4">
                    {/* Header chương */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-800">
                      <input
                        type="text"
                        value={chapterTitleInput}
                        onChange={(e) => setChapterTitleInput(e.target.value)}
                        placeholder="Tiêu đề chương..."
                        className="text-base font-bold font-serif text-stone-100 bg-transparent border-b border-stone-700 focus:border-amber-500 px-1 py-0.5 focus:outline-none flex-1"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          onClick={handleUndoChapter}
                          disabled={undoStack.length <= 1}
                          className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-stone-300 transition cursor-pointer"
                          title="Hoàn tác (Undo)"
                        >
                          <Undo2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={handleSaveCurrentChapter}
                          disabled={isSavingChapter}
                          className="px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs transition cursor-pointer flex items-center gap-1.5 shadow-md shadow-amber-500/10"
                        >
                          {isSavingChapter ? (
                            <RotateCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          Lưu chương
                        </button>
                      </div>
                    </div>

                    {/* Vùng soạn thảo văn bản Unicode */}
                    <div className="flex-1 min-h-[360px] flex flex-col">
                      <textarea
                        value={chapterContentInput}
                        onChange={(e) => {
                          const val = e.target.value;
                          setChapterContentInput(val);
                        }}
                        placeholder="Nội dung toàn văn chương (Unicode UTF-8 chuẩn)..."
                        className="w-full flex-1 p-4 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 text-stone-200 text-sm leading-relaxed font-serif focus:outline-none resize-none overflow-y-auto"
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs text-stone-400 pt-1">
                      <span>
                        Số từ:{" "}
                        <strong className="text-stone-200">
                          {chapterContentInput.split(/\s+/).filter(Boolean).length.toLocaleString()}
                        </strong>{" "}
                        từ
                      </span>
                      <span className="text-[11px] text-stone-400">
                        Văn bản tự động được chuẩn hóa NFC, bảo toàn dấu tiếng Việt khi lưu
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-stone-400">
                    <BookOpen className="w-12 h-12 text-stone-700 mb-3" />
                    <p className="text-sm font-medium">Chọn một chương ở danh sách bên trái để biên tập</p>
                  </div>
                )}
              </div>

              {/* CỘT 3: ĐỐI CHIẾU TRANG PDF GỐC (KHI BẬT) */}
              {showPdfSplit && (
                <div className="lg:col-span-4 bg-stone-900/60 border border-stone-800 rounded-2xl p-4 flex flex-col max-h-[720px]">
                  <div className="flex items-center justify-between pb-3 border-b border-stone-800 mb-3">
                    <span className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                      <Layers className="w-4 h-4" /> PDF Gốc Đối Chiếu
                    </span>
                    <button
                      onClick={() => setShowPdfSplit(false)}
                      className="text-stone-400 hover:text-stone-200 text-xs cursor-pointer"
                    >
                      Đóng
                    </button>
                  </div>

                  <div className="flex-1 rounded-xl bg-stone-950 overflow-hidden border border-stone-800 flex flex-col">
                    <iframe
                      src={`/api/storage/pdf/${currentDraft.id}#toolbar=1&navpanes=1`}
                      className="w-full flex-1 border-0"
                      title="Đối chiếu PDF gốc"
                    />
                  </div>
                  <p className="text-[11px] text-stone-400 mt-2 text-center">
                    Xem song song để rà soát lỗi chính tả hoặc bảng biểu từ tài liệu gốc.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* MODAL NHẬP TỪ TỆP TXT / MARKDOWN */}
      {showImportTextModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-stone-900 border border-stone-800 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-800 pb-3">
              <h3 className="font-bold text-base font-serif text-stone-100 flex items-center gap-2">
                <FileCode className="w-5 h-5 text-amber-400" />
                Nhập Văn Bản Sạch (TXT / Markdown)
              </h3>
              <button
                onClick={() => setShowImportTextModal(false)}
                className="text-stone-400 hover:text-stone-200 text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-stone-400 text-xs leading-relaxed">
              Dán nội dung sách từ tệp .txt hoặc .md. Bạn có thể chọn tự động chia chương theo các tiêu đề (# Chương 1, Chương 2, Hồi...).
            </p>

            <textarea
              rows={10}
              value={importRawText}
              onChange={(e) => setImportRawText(e.target.value)}
              placeholder="Dán toàn bộ văn bản hoặc nội dung sách vào đây..."
              className="w-full p-3 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500 text-stone-200 text-xs font-mono focus:outline-none resize-none"
            />

            <label className="flex items-center gap-2 text-xs text-stone-300 cursor-pointer">
              <input
                type="checkbox"
                checked={importSplitHeading}
                onChange={(e) => setImportSplitHeading(e.target.checked)}
              />
              Tự động nhận diện và chia thành các chương theo tiêu đề
            </label>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-stone-800">
              <button
                onClick={() => setShowImportTextModal(false)}
                className="px-4 py-2 rounded-xl border border-stone-800 hover:bg-stone-800 text-stone-300 text-xs cursor-pointer"
              >
                Hủy
              </button>
              <button
                onClick={handleImportTextSubmit}
                disabled={isImporting || !importRawText.trim()}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-stone-950 font-bold text-xs cursor-pointer flex items-center gap-1.5"
              >
                {isImporting ? <RotateCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Xác Nhận Nhập
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminBooksStudio;
