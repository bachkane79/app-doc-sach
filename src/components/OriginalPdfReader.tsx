import React, { useState, useEffect, useRef, useCallback } from "react";
import type * as pdfjsLib from "pdfjs-dist";
import { Book, ReaderTheme } from "../types";
import { getPdfBlobFromIndexedDB, savePdfBlobToIndexedDB } from "../utils/bookStorage";
import {
  extractCleanPageText,
  loadPdfDocumentWithWorkerFallback,
  loadPdfJsLib,
} from "../utils/pdfExtractor";
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  FileText as Maximize2,
  FileText as Minimize2,
  RefreshCw as RotateCw,
  FileText,
  Sparkles,
  Copy,
  Check,
  Loader2,
  AlertCircle,
  RefreshCw,
  Upload,
  BookOpen,
  Eye,
  FileText as ScanText,
  Settings as Sliders,
  Send,
  Settings as Move,
  BookOpen as Layers,
  Sun,
  Moon,
  Sparkles as Sparkle,
  BookOpen as Columns2,
  FileText as Square,
} from "lucide-react";

export type ScanFilterMode = "normal" | "enhanced-contrast" | "clean-paper" | "warm-sepia" | "dark-invert" | "grayscale";

interface OriginalPdfReaderProps {
  book: Book;
  onUpdateBookProgress: (bookId: string, page: number) => void;
  onSaveToJournal?: (quote: string, note?: string) => void;
  isAiConfigured: boolean;
  theme?: ReaderTheme;
  initialPage?: number;
  onClose?: () => void;
}

export const OriginalPdfReader: React.FC<OriginalPdfReaderProps> = ({
  book,
  onUpdateBookProgress,
  onSaveToJournal,
  isAiConfigured,
  theme = "sepia",
  initialPage,
  onClose,
}) => {
  // Document state
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(book.totalPages || 1);
  const [currentPage, setCurrentPage] = useState<number>(initialPage || book.currentPage || 1);

  useEffect(() => {
    if (initialPage && initialPage >= 1) {
      setCurrentPage(initialPage);
      setJumpInput(String(initialPage));
    }
  }, [initialPage]);

  const [isLoadingDoc, setIsLoadingDoc] = useState<boolean>(true);
  const [docError, setDocError] = useState<string | null>(null);
  const [isPasswordProtected, setIsPasswordProtected] = useState<boolean>(false);

  // Viewport & Scale state
  const [scaleMode, setScaleMode] = useState<"auto" | "page-width" | "page-fit" | "custom">("page-width");
  const [customScale, setCustomScale] = useState<number>(1.2);
  const [rotation, setRotation] = useState<number>(0);
  const [isRenderingPage, setIsRenderingPage] = useState<boolean>(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  // Chế độ hiển thị: 1 trang đơn hoặc 2 trang song đôi (Book Spread)
  const [viewMode, setViewMode] = useState<"single" | "dual">("single");

  // Bộ lọc xử lý hình ảnh cho tài liệu scan (Image-based PDF Filter)
  const [scanFilter, setScanFilter] = useState<ScanFilterMode>("normal");
  const [showFilterMenu, setShowFilterMenu] = useState<boolean>(false);

  // Chế độ kéo rê di chuyển trang khi zoom (Hand / Pan tool)
  const [isPanActive, setIsPanActive] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [scrollStart, setScrollStart] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  // Page input jump state
  const [jumpInput, setJumpInput] = useState<string>(String(book.currentPage || 1));

  // Sidebar Tabs
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<"text" | "summary" | "chat" | "ocr">("text");

  // Page Extracted Text State
  const [extractedPageText, setExtractedPageText] = useState<string>("");
  const [isExtractingText, setIsExtractingText] = useState<boolean>(false);
  const [isCurrentPageScanned, setIsCurrentPageScanned] = useState<boolean>(false);
  const [hasCopiedText, setHasCopiedText] = useState<boolean>(false);

  // AI Summary State
  const [pageSummary, setPageSummary] = useState<string>("");
  const [isSummarizing, setIsSummarizing] = useState<boolean>(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  // AI Q&A Chat State
  const [chatMessages, setChatMessages] = useState<Array<{ role: "user" | "assistant"; content: string }>>([
    {
      role: "assistant",
      content: `Xin chào! Tôi có thể hỗ trợ giải đáp thắc mắc hoặc phân tích ngữ nghĩa về nội dung các trang trong cuốn tài liệu **"${book.title}"**.`,
    },
  ]);
  const [chatInput, setChatInput] = useState<string>("");
  const [isChatting, setIsChatting] = useState<boolean>(false);

  // DOM Refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasSecondaryRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const currentRenderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const secondaryRenderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const pdfLoadRef = useRef<AbortController | null>(null);
  const pdfDocumentRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const reUploadInputRef = useRef<HTMLInputElement | null>(null);
  const pageCacheRef = useRef<Map<number, pdfjsLib.PDFPageProxy>>(new Map());

  // Clean up khi unmount
  useEffect(() => {
    return () => {
      pdfLoadRef.current?.abort();
      if (currentRenderTaskRef.current) {
        try {
          currentRenderTaskRef.current.cancel();
        } catch {
          // ignore
        }
      }
      if (secondaryRenderTaskRef.current) {
        try {
          secondaryRenderTaskRef.current.cancel();
        } catch {
          // ignore
        }
      }
      pageCacheRef.current.clear();
      void pdfDocumentRef.current?.loadingTask.destroy().catch(() => {});
      pdfDocumentRef.current = null;
    };
  }, []);

  const onUpdateBookProgressRef = useRef(onUpdateBookProgress);
  useEffect(() => {
    onUpdateBookProgressRef.current = onUpdateBookProgress;
  }, [onUpdateBookProgress]);

  const currentPageRef = useRef(currentPage);
  useEffect(() => {
    currentPageRef.current = currentPage;
  }, [currentPage]);

  const totalPagesRef = useRef(book.totalPages);
  useEffect(() => {
    totalPagesRef.current = book.totalPages;
  }, [book.totalPages]);

  // 1. Tải tài liệu PDF từ IndexedDB (hoặc Server Disk)
  const loadPdfDocument = useCallback(async () => {
    pdfLoadRef.current?.abort();
    const controller = new AbortController();
    pdfLoadRef.current = controller;
    const { signal } = controller;
    setIsLoadingDoc(true);
    setDocError(null);
    setIsPasswordProtected(false);

    try {
      const blob = await getPdfBlobFromIndexedDB(book.id);
      signal.throwIfAborted();

      let doc: pdfjsLib.PDFDocumentProxy;
      if (blob?.size) {
        const data = await blob.arrayBuffer();
        doc = await loadPdfDocumentWithWorkerFallback(() => ({
          data: new Uint8Array(data.slice(0)),
          enableXfa: false,
        }), signal);
      } else {
        const serverUrl = `/api/books/pdf-file/${encodeURIComponent(book.id)}`;
        const fallbackUrl = book.fileUrl ||
          (book.id.includes("so-do") ? "/books/so-do.pdf" : null) ||
          (book.id.includes("tat-den") ? "/books/tat-den.pdf" : null);
        const openUrl = (url: string) => loadPdfDocumentWithWorkerFallback(() => ({
          url,
          enableXfa: false,
          disableStream: true,
          disableAutoFetch: true,
        }), signal);

        try {
          doc = await openUrl(serverUrl);
        } catch (err: any) {
          signal.throwIfAborted();
          const responseError = ["ResponseException", "MissingPDFException", "UnexpectedResponseException"]
            .includes(err?.name);
          const hasDistinctFallback = fallbackUrl &&
            new URL(fallbackUrl, location.href).href !== new URL(serverUrl, location.href).href;
          if (!responseError || !hasDistinctFallback) throw err;
          doc = await openUrl(fallbackUrl);
        }
      }

      if (signal.aborted) {
        await doc.loadingTask.destroy();
        return;
      }
      void pdfDocumentRef.current?.loadingTask.destroy().catch(() => {});
      pdfDocumentRef.current = doc;
      setPdfDoc(doc);
      setNumPages(doc.numPages);
      pageCacheRef.current.clear();

      if (doc.numPages !== totalPagesRef.current) {
        onUpdateBookProgressRef.current(
          book.id,
          Math.min(currentPageRef.current, doc.numPages)
        );
      }

      setIsLoadingDoc(false);
    } catch (err: any) {
      if (signal.aborted) return;
      console.error("Lỗi nạp tệp PDF:", err);
      setIsLoadingDoc(false);
      if (err?.name === "PasswordException" || /password/i.test(err?.message || "")) {
        setIsPasswordProtected(true);
        setDocError("Tệp PDF có mật khẩu bảo vệ. Vui lòng gỡ mật khẩu trước khi tải lên để đọc.");
      } else if (err?.name === "InvalidPDFException") {
        setDocError("Tệp PDF bị hỏng hoặc cấu trúc dữ liệu không hợp lệ.");
      } else {
        setDocError(err?.message || "Không thể tải tệp PDF gốc để đọc.");
      }
    }
  }, [book.id, book.fileUrl]);

  useEffect(() => {
    loadPdfDocument();
  }, [loadPdfDocument]);

  useEffect(() => {
    setJumpInput(String(currentPage));
  }, [currentPage]);

  // Bộ nhớ đệm lấy proxy trang & nạp trước trang liền kề
  const getPageWithCache = useCallback(
    async (pageNumber: number): Promise<pdfjsLib.PDFPageProxy | null> => {
      if (!pdfDoc || pageNumber < 1 || pageNumber > numPages) return null;
      if (pageCacheRef.current.has(pageNumber)) {
        return pageCacheRef.current.get(pageNumber)!;
      }
      try {
        const page = await pdfDoc.getPage(pageNumber);
        // Lưu cache tối đa 10 trang gần nhất để tiết kiệm RAM trên thiết bị yếu
        if (pageCacheRef.current.size >= 10) {
          const firstKey = pageCacheRef.current.keys().next().value;
          if (firstKey !== undefined) {
            pageCacheRef.current.delete(firstKey);
          }
        }
        pageCacheRef.current.set(pageNumber, page);
        return page;
      } catch (e) {
        console.warn(`Lỗi lấy trang ${pageNumber}:`, e);
        return null;
      }
    },
    [pdfDoc, numPages]
  );

  // 2. Render trang đơn hoặc trang đôi với tối ưu hóa hình ảnh Scan
  const renderCurrentPage = useCallback(async () => {
    if (!pdfDoc || !canvasRef.current || !containerRef.current) return;

    // Hủy render task đang chạy để tránh xung đột GPU
    if (currentRenderTaskRef.current) {
      try {
        currentRenderTaskRef.current.cancel();
      } catch {
        // Bỏ qua lỗi cancel
      }
      currentRenderTaskRef.current = null;
    }
    if (secondaryRenderTaskRef.current) {
      try {
        secondaryRenderTaskRef.current.cancel();
      } catch {
        // Bỏ qua lỗi cancel
      }
      secondaryRenderTaskRef.current = null;
    }

    setIsRenderingPage(true);
    setRenderError(null);

    try {
      const page1 = await getPageWithCache(currentPage);
      if (!page1) return;

      const isDual = viewMode === "dual" && currentPage < numPages;
      const page2 = isDual ? await getPageWithCache(currentPage + 1) : null;

      // Tính kích thước viewport
      const baseViewport1 = page1.getViewport({ scale: 1.0, rotation });
      const containerWidth = containerRef.current.clientWidth - 48;
      const containerHeight = containerRef.current.clientHeight - 48;

      let effectiveWidth = baseViewport1.width * (isDual && page2 ? 2.05 : 1.0);

      let actualScale = customScale;
      if (scaleMode === "page-width") {
        actualScale = Math.max(0.4, (containerWidth / effectiveWidth) * 0.96);
      } else if (scaleMode === "page-fit") {
        const scaleW = (containerWidth / effectiveWidth) * 0.96;
        const scaleH = (containerHeight / baseViewport1.height) * 0.96;
        actualScale = Math.max(0.4, Math.min(scaleW, scaleH));
      }

      const viewport1 = page1.getViewport({ scale: actualScale, rotation });

      // GIẢI PHÁP TỐI ƯU HÓA HIỂN THỊ ẢNH SCAN (IMAGE-BASED PDF):
      // Giới hạn devicePixelRatio ở mức an toàn (tối đa 2.0) để chống tràn bộ nhớ Canvas (Canvas Memory Limit)
      // đối với các trang sách scan độ phân giải cao (300 - 600 DPI), đồng thời bật imageSmoothingQuality cao.
      const dpr = window.devicePixelRatio || 1;
      const outputScale = Math.min(dpr, 2.0);

      // Render trang chính
      const canvas1 = canvasRef.current;
      const ctx1 = canvas1.getContext("2d", { alpha: false, willReadFrequently: false });
      if (!ctx1) throw new Error("Không thể khởi tạo Canvas 2D Context");

      canvas1.width = Math.floor(viewport1.width * outputScale);
      canvas1.height = Math.floor(viewport1.height * outputScale);
      canvas1.style.width = Math.floor(viewport1.width) + "px";
      canvas1.style.height = Math.floor(viewport1.height) + "px";

      ctx1.save();
      ctx1.scale(outputScale, outputScale);
      ctx1.imageSmoothingEnabled = true;
      ctx1.imageSmoothingQuality = "high";

      const renderContext1 = {
        canvas: canvas1,
        canvasContext: ctx1,
        viewport: viewport1,
        intent: "display",
      };

      const renderTask1 = page1.render(renderContext1);
      currentRenderTaskRef.current = renderTask1;
      await renderTask1.promise;
      ctx1.restore();

      // Render trang thứ 2 nếu đang ở chế độ xem 2 trang (Dual Page Spread)
      if (isDual && page2 && canvasSecondaryRef.current) {
        const viewport2 = page2.getViewport({ scale: actualScale, rotation });
        const canvas2 = canvasSecondaryRef.current;
        const ctx2 = canvas2.getContext("2d", { alpha: false, willReadFrequently: false });
        if (ctx2) {
          canvas2.width = Math.floor(viewport2.width * outputScale);
          canvas2.height = Math.floor(viewport2.height * outputScale);
          canvas2.style.width = Math.floor(viewport2.width) + "px";
          canvas2.style.height = Math.floor(viewport2.height) + "px";

          ctx2.save();
          ctx2.scale(outputScale, outputScale);
          ctx2.imageSmoothingEnabled = true;
          ctx2.imageSmoothingQuality = "high";

          const renderContext2 = {
            canvas: canvas2,
            canvasContext: ctx2,
            viewport: viewport2,
            intent: "display",
          };
          const renderTask2 = page2.render(renderContext2);
          secondaryRenderTaskRef.current = renderTask2;
          await renderTask2.promise;
          ctx2.restore();
        }
      }

      // Xử lý TextLayer cho trang 1 (Nếu có lớp OCR sẵn)
      if (textLayerRef.current) {
        textLayerRef.current.replaceChildren();
        textLayerRef.current.style.width = Math.floor(viewport1.width) + "px";
        textLayerRef.current.style.height = Math.floor(viewport1.height) + "px";

        try {
          const textContent = await page1.getTextContent();
          if (textContent.items.length > 0) {
            const pdfLibLoaded = await loadPdfJsLib();
            if ((pdfLibLoaded as any)?.TextLayer) {
              const textLayer = new (pdfLibLoaded as any).TextLayer({
                textContentSource: textContent,
                container: textLayerRef.current,
                viewport: viewport1,
              });
              await textLayer.render();
            }
          }
        } catch {
          // Bỏ qua lỗi textLayer đối với trang scan thuần ảnh
        }
      }

      setIsRenderingPage(false);

      // Preload ngầm trang kế tiếp (Next page) để lật trang tức thì
      if (currentPage + (isDual ? 2 : 1) <= numPages) {
        getPageWithCache(currentPage + (isDual ? 2 : 1));
      }
    } catch (err: any) {
      if (err?.name === "RenderingCancelledException") {
        return;
      }
      console.error("Lỗi vẽ trang PDF Scan:", err);
      setIsRenderingPage(false);
      setRenderError("Không thể hiển thị trang này. Bạn có thể thử chuyển sang trang kế tiếp.");
    }
  }, [pdfDoc, currentPage, scaleMode, customScale, rotation, viewMode, numPages, getPageWithCache]);

  useEffect(() => {
    renderCurrentPage();
  }, [renderCurrentPage]);

  // Tự động co dãn khi thay đổi kích thước cửa sổ
  useEffect(() => {
    const handleResize = () => {
      if (scaleMode === "page-width" || scaleMode === "page-fit") {
        renderCurrentPage();
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [scaleMode, renderCurrentPage]);

  // Bắt phím tắt bàn phím
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }

      if (e.key === "ArrowLeft" || e.key === "PageUp") {
        goToPrevPage();
      } else if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") {
        goToNextPage();
      } else if (e.key === "+" || e.key === "=") {
        handleZoomIn();
      } else if (e.key === "-") {
        handleZoomOut();
      } else if (e.key === "0") {
        setScaleMode("page-fit");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentPage, numPages, viewMode]);

  // Trích xuất văn bản trang phục vụ AI & Trích dẫn
  const extractCurrentPageText = useCallback(async () => {
    if (!pdfDoc) return;
    setIsExtractingText(true);
    try {
      const page = await getPageWithCache(currentPage);
      if (!page) throw new Error("Không thể nạp trang");
      const viewport = page.getViewport({ scale: 1.0 });
      const textContent = await page.getTextContent();

      if (!textContent.items || textContent.items.length === 0) {
        setExtractedPageText("");
        setIsCurrentPageScanned(true);
      } else {
        const text = extractCleanPageText(textContent, viewport);
        const isScanned = text.replace(/\s+/g, "").length < 5;
        setExtractedPageText(text);
        setIsCurrentPageScanned(isScanned);
      }
    } catch (err) {
      console.warn("Lỗi trích xuất chữ trang scan:", err);
      setExtractedPageText("");
      setIsCurrentPageScanned(true);
    } finally {
      setIsExtractingText(false);
    }
  }, [pdfDoc, currentPage, getPageWithCache]);

  useEffect(() => {
    if (isSidebarOpen && (activeTab === "text" || activeTab === "summary")) {
      extractCurrentPageText();
    }
  }, [currentPage, isSidebarOpen, activeTab, extractCurrentPageText]);

  // Điều hướng trang
  const goToPage = (page: number) => {
    const target = Math.max(1, Math.min(page, numPages));
    setCurrentPage(target);
    onUpdateBookProgress(book.id, target);
    setPageSummary("");
    setSummaryError(null);
  };

  const goToPrevPage = () => {
    const step = viewMode === "dual" ? 2 : 1;
    if (currentPage > 1) {
      goToPage(Math.max(1, currentPage - step));
    }
  };

  const goToNextPage = () => {
    const step = viewMode === "dual" ? 2 : 1;
    if (currentPage < numPages) {
      goToPage(Math.min(numPages, currentPage + step));
    }
  };

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseInt(jumpInput, 10);
    if (!isNaN(val)) {
      goToPage(val);
    }
  };

  // Zoom controls
  const handleZoomIn = () => {
    setScaleMode("custom");
    setCustomScale((prev) => Math.min(3.5, Number((prev + 0.2).toFixed(2))));
  };

  const handleZoomOut = () => {
    setScaleMode("custom");
    setCustomScale((prev) => Math.max(0.4, Number((prev - 0.2).toFixed(2))));
  };

  const handleResetZoom = () => {
    setScaleMode("page-fit");
  };

  // Kéo chuột di chuyển trang (Hand / Pan tool)
  const handleMouseDown = (e: React.MouseEvent) => {
    if (!isPanActive || !containerRef.current) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX, y: e.clientY });
    setScrollStart({
      left: containerRef.current.scrollLeft,
      top: containerRef.current.scrollTop,
    });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !containerRef.current) return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    containerRef.current.scrollLeft = scrollStart.left - dx;
    containerRef.current.scrollTop = scrollStart.top - dy;
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // CSS Filter cho các chế độ tăng cường hình ảnh Scan
  const getFilterStyle = (): string => {
    switch (scanFilter) {
      case "enhanced-contrast":
        return "contrast(135%) brightness(96%)";
      case "clean-paper":
        return "contrast(115%) brightness(108%) grayscale(25%)";
      case "warm-sepia":
        return "sepia(45%) contrast(105%) brightness(95%)";
      case "dark-invert":
        return "invert(92%) hue-rotate(180deg) contrast(125%)";
      case "grayscale":
        return "grayscale(100%) contrast(115%)";
      case "normal":
      default:
        return "none";
    }
  };

  const handleReUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || !e.target.files[0]) return;
    const file = e.target.files[0];

    try {
      setIsLoadingDoc(true);
      setDocError(null);
      const arrayBuffer = await file.arrayBuffer();
      await savePdfBlobToIndexedDB(book.id, arrayBuffer, {
        fileName: file.name,
        fileSize: file.size,
        mimeType: "application/pdf",
      });
      await loadPdfDocument();
    } catch (err: any) {
      setDocError("Không thể nạp tệp PDF mới: " + (err?.message || "Lỗi không xác định"));
      setIsLoadingDoc(false);
    }
  };

  // Tóm tắt AI
  const handleGeneratePageSummary = async () => {
    if (!isAiConfigured) {
      setSummaryError("Trợ lý AI chưa được kích hoạt trên hệ thống (thiếu API Key).");
      return;
    }

    setIsSummarizing(true);
    setSummaryError(null);

    try {
      let textToSummarize = extractedPageText;
      if (!textToSummarize) {
        if (!pdfDoc) throw new Error("Chưa nạp tài liệu PDF.");
        const page = await getPageWithCache(currentPage);
        if (page) {
          const viewport = page.getViewport({ scale: 1.0 });
          const textContent = await page.getTextContent();
          textToSummarize = extractCleanPageText(textContent, viewport);
        }
      }

      if (!textToSummarize || textToSummarize.replace(/\s+/g, "").length < 10) {
        throw new Error(
          "Trang hiện tại là trang hình ảnh minh họa. Bạn hãy đọc trực tiếp nội dung trên trang ảnh."
        );
      }

      const res = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookTitle: book.title,
          bookAuthor: book.author,
          currentPage: currentPage,
          question: `Hãy tóm tắt ngắn gọn 3-4 ý chính nổi bật nhất của trang ${currentPage} từ nội dung văn bản gốc dưới đây. Lưu ý: Chỉ tóm tắt trung thực theo đúng dữ liệu được cung cấp:\n\n"""\n${textToSummarize.slice(
            0,
            4000
          )}\n"""`,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Không thể kết nối tới dịch vụ AI tóm tắt.");
      }

      const data = await res.json();
      setPageSummary(data.answer || "Không nhận được phản hồi tóm tắt.");
    } catch (err: any) {
      setSummaryError(err?.message || "Đã xảy ra lỗi khi tạo tóm tắt.");
    } finally {
      setIsSummarizing(false);
    }
  };

  // Chat Q&A
  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || isChatting) return;

    const userQ = chatInput.trim();
    setChatInput("");
    setChatMessages((prev) => [...prev, { role: "user", content: userQ }]);
    setIsChatting(true);

    try {
      const res = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookTitle: book.title,
          bookAuthor: book.author,
          currentPage,
          question: userQ,
          context: extractedPageText ? extractedPageText.slice(0, 3500) : "",
          pageContent: extractedPageText ? extractedPageText.slice(0, 3000) : undefined,
        }),
      });

      if (!res.ok) {
        throw new Error("Lỗi kết nối tới Trợ lý AI.");
      }

      const data = await res.json();
      setChatMessages((prev) => [
        ...prev,
        { role: "assistant", content: data.answer || "Không thể trả lời lúc này." },
      ]);
    } catch (err: any) {
      setChatMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `Xin lỗi, không thể xử lý câu hỏi: ${err?.message || "Lỗi không xác định"}.`,
        },
      ]);
    } finally {
      setIsChatting(false);
    }
  };

  const handleCopyExtractedText = () => {
    if (!extractedPageText) return;
    navigator.clipboard.writeText(extractedPageText);
    setHasCopiedText(true);
    setTimeout(() => setHasCopiedText(false), 2000);
  };

  const getThemeBgClass = () => {
    switch (theme) {
      case "sepia":
        return "bg-[#EFE7D8] text-stone-900";
      case "dark":
        return "bg-[#18181B] text-stone-100";
      case "nordic":
        return "bg-[#0F172A] text-slate-100";
      case "light":
      default:
        return "bg-stone-100 text-stone-900";
    }
  };

  return (
    <div className={`relative flex flex-col h-full w-full overflow-hidden select-none ${getThemeBgClass()}`}>
      {/* 1. Header Toolbar của Trình đọc PDF Scan */}
      <div className="flex-none h-14 border-b border-stone-200/80 dark:border-stone-800 bg-white/90 dark:bg-stone-900/90 backdrop-blur-md px-4 flex items-center justify-between z-20 gap-2">
        {/* Nhóm trái: Tiêu đề & Tag PDF Scan */}
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 shrink-0">
            <ScanText className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            PDF SCAN NGUYÊN BẢN
          </span>
          <span className="text-sm font-bold truncate max-w-[180px] sm:max-w-[280px] text-stone-900 dark:text-stone-100">
            {book.title}
          </span>
        </div>

        {/* Nhóm giữa: Điều hướng trang & Nhập số trang */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={goToPrevPage}
            disabled={currentPage <= 1 || isLoadingDoc}
            title="Trang trước (Phím mũi tên trái)"
            className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <form onSubmit={handleJumpSubmit} className="flex items-center gap-1 text-xs font-medium">
            <input
              type="text"
              value={jumpInput}
              onChange={(e) => setJumpInput(e.target.value)}
              onBlur={handleJumpSubmit}
              disabled={isLoadingDoc}
              className="w-12 text-center py-1 px-1 rounded-md border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-900 dark:text-stone-100 font-bold focus:outline-hidden focus:ring-2 focus:ring-amber-500"
            />
            <span className="text-stone-500 dark:text-stone-400">
              {viewMode === "dual" && currentPage < numPages ? `-${currentPage + 1} ` : " "}
              / {numPages}
            </span>
          </form>

          <button
            onClick={goToNextPage}
            disabled={currentPage >= numPages || isLoadingDoc}
            title="Trang tiếp theo (Phím mũi tên phải hoặc Phím cách)"
            className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Nhóm phải: Công cụ Zoom, Bộ lọc Scan & Chế độ xem */}
        <div className="flex items-center gap-1 shrink-0">
          {/* Nút Pan / Hand Tool */}
          <button
            onClick={() => setIsPanActive(!isPanActive)}
            title={isPanActive ? "Tắt công cụ kéo trang (Hand Tool)" : "Bật công cụ kéo trang (Hand Tool)"}
            className={`p-1.5 rounded-lg transition-colors ${
              isPanActive
                ? "bg-amber-600 text-white"
                : "text-stone-600 dark:text-stone-400 hover:bg-stone-200/60 dark:hover:bg-stone-800"
            }`}
          >
            <Move className="w-4 h-4" />
          </button>

          {/* Toggle 1 trang / 2 trang */}
          <button
            onClick={() => setViewMode(viewMode === "single" ? "dual" : "single")}
            title={viewMode === "single" ? "Chuyển sang xem 2 trang (Sách mở)" : "Chuyển sang xem 1 trang đơn"}
            className={`p-1.5 rounded-lg transition-colors hidden sm:inline-flex ${
              viewMode === "dual"
                ? "bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-300 dark:border-amber-700"
                : "text-stone-600 dark:text-stone-400 hover:bg-stone-200/60 dark:hover:bg-stone-800"
            }`}
          >
            {viewMode === "dual" ? <Columns2 className="w-4 h-4" /> : <Square className="w-4 h-4" />}
          </button>

          {/* Menu Bộ lọc Scan (Filter) */}
          <div className="relative">
            <button
              onClick={() => setShowFilterMenu(!showFilterMenu)}
              title="Bộ lọc hình ảnh Scan (Tăng độ tương phản, tẩy vàng, chế độ đêm)"
              className={`p-1.5 rounded-lg transition-colors ${
                scanFilter !== "normal"
                  ? "bg-amber-500 text-white"
                  : "text-stone-600 dark:text-stone-400 hover:bg-stone-200/60 dark:hover:bg-stone-800"
              }`}
            >
              <Sliders className="w-4 h-4" />
            </button>

            {showFilterMenu && (
              <div className="absolute right-0 mt-2 w-56 rounded-xl bg-white dark:bg-stone-800 shadow-2xl border border-stone-200 dark:border-stone-700 py-1.5 z-50 text-xs">
                <div className="px-3 py-1 text-[11px] font-bold text-stone-400 uppercase tracking-wider">
                  Bộ lọc bản Scan
                </div>
                <button
                  onClick={() => {
                    setScanFilter("normal");
                    setShowFilterMenu(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-stone-100 dark:hover:bg-stone-700 ${
                    scanFilter === "normal" ? "font-bold text-amber-600 dark:text-amber-400" : ""
                  }`}
                >
                  <span>Bản in nguyên gốc (Tự nhiên)</span>
                  {scanFilter === "normal" && <Check className="w-3.5 h-3.5" />}
                </button>

                <button
                  onClick={() => {
                    setScanFilter("enhanced-contrast");
                    setShowFilterMenu(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-stone-100 dark:hover:bg-stone-700 ${
                    scanFilter === "enhanced-contrast" ? "font-bold text-amber-600 dark:text-amber-400" : ""
                  }`}
                >
                  <span>Đậm nét chữ (Tăng tương phản)</span>
                  {scanFilter === "enhanced-contrast" && <Check className="w-3.5 h-3.5" />}
                </button>

                <button
                  onClick={() => {
                    setScanFilter("clean-paper");
                    setShowFilterMenu(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-stone-100 dark:hover:bg-stone-700 ${
                    scanFilter === "clean-paper" ? "font-bold text-amber-600 dark:text-amber-400" : ""
                  }`}
                >
                  <span>Tẩy ố vàng (Làm sáng nền giấy)</span>
                  {scanFilter === "clean-paper" && <Check className="w-3.5 h-3.5" />}
                </button>

                <button
                  onClick={() => {
                    setScanFilter("warm-sepia");
                    setShowFilterMenu(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-stone-100 dark:hover:bg-stone-700 ${
                    scanFilter === "warm-sepia" ? "font-bold text-amber-600 dark:text-amber-400" : ""
                  }`}
                >
                  <span>Màu vàng dịu mắt (Sepia ấm)</span>
                  {scanFilter === "warm-sepia" && <Check className="w-3.5 h-3.5" />}
                </button>

                <button
                  onClick={() => {
                    setScanFilter("dark-invert");
                    setShowFilterMenu(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-stone-100 dark:hover:bg-stone-700 ${
                    scanFilter === "dark-invert" ? "font-bold text-amber-600 dark:text-amber-400" : ""
                  }`}
                >
                  <span>Chế độ đọc ban đêm (Đảo màu âm bản)</span>
                  {scanFilter === "dark-invert" && <Check className="w-3.5 h-3.5" />}
                </button>

                <button
                  onClick={() => {
                    setScanFilter("grayscale");
                    setShowFilterMenu(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-stone-100 dark:hover:bg-stone-700 ${
                    scanFilter === "grayscale" ? "font-bold text-amber-600 dark:text-amber-400" : ""
                  }`}
                >
                  <span>Trắng đen đơn sắc (Grayscale)</span>
                  {scanFilter === "grayscale" && <Check className="w-3.5 h-3.5" />}
                </button>
              </div>
            )}
          </div>

          <div className="h-5 w-px bg-stone-300 dark:bg-stone-700 mx-0.5" />

          {/* Phóng to / Thu nhỏ */}
          <button
            onClick={handleZoomOut}
            title="Thu nhỏ (-20%)"
            className="p-1.5 rounded-lg text-stone-600 dark:text-stone-400 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors"
          >
            <ZoomOut className="w-4 h-4" />
          </button>

          <button
            onClick={handleResetZoom}
            title="Vừa trang"
            className="hidden sm:inline-block px-2 py-1 text-xs font-medium rounded-md text-stone-700 dark:text-stone-300 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors"
          >
            {scaleMode === "page-width"
              ? "Vừa rộng"
              : scaleMode === "page-fit"
              ? "Vừa trang"
              : `${Math.round(customScale * 100)}%`}
          </button>

          <button
            onClick={handleZoomIn}
            title="Phóng to (+20%)"
            className="p-1.5 rounded-lg text-stone-600 dark:text-stone-400 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors"
          >
            <ZoomIn className="w-4 h-4" />
          </button>

          <button
            onClick={() => {
              setScaleMode((prev) => (prev === "page-width" ? "page-fit" : "page-width"));
            }}
            title={scaleMode === "page-width" ? "Chuyển sang Vừa vặn toàn trang" : "Chuyển sang Vừa vặn chiều rộng"}
            className="p-1.5 rounded-lg text-stone-600 dark:text-stone-400 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors"
          >
            {scaleMode === "page-width" ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            onClick={() => setRotation((r) => (r + 90) % 360)}
            title="Xoay trang 90 độ"
            className="p-1.5 rounded-lg text-stone-600 dark:text-stone-400 hover:bg-stone-200/60 dark:hover:bg-stone-800 transition-colors"
          >
            <RotateCw className="w-4 h-4" />
          </button>

          <div className="h-5 w-px bg-stone-300 dark:bg-stone-700 mx-0.5" />

          {/* Toggle Sidebar Công cụ / AI */}
          <button
            onClick={() => {
              setIsSidebarOpen(!isSidebarOpen);
              if (!isSidebarOpen) {
                extractCurrentPageText();
              }
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              isSidebarOpen
                ? "bg-amber-600 text-white shadow-xs"
                : "bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:border-amber-400"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Công cụ & AI</span>
          </button>
        </div>
      </div>

      {/* 2. Khung hiển thị trang Canvas & Sidebar */}
      <div className="relative flex-1 flex overflow-hidden">
        {/* Main Canvas Scroll Area với hỗ trợ Pan & Zoom */}
        <div
          ref={containerRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          className={`flex-1 overflow-auto flex items-center justify-center p-4 relative ${
            isPanActive ? (isDragging ? "cursor-grabbing" : "cursor-grab") : "cursor-default"
          }`}
        >
          {/* Trạng thái 1: Đang nạp tài liệu */}
          {isLoadingDoc && (
            <div className="flex flex-col items-center gap-3 p-8 rounded-2xl bg-white/90 dark:bg-stone-900/90 shadow-xl border border-stone-200 dark:border-stone-800">
              <Loader2 className="w-8 h-8 animate-spin text-amber-600" />
              <div className="text-center">
                <p className="text-sm font-bold text-stone-800 dark:text-stone-200">
                  Đang khởi tạo trình đọc PDF scan gốc...
                </p>
                <p className="text-xs text-stone-500 mt-1">
                  Tối ưu hóa bộ giải mã hình ảnh & bộ nhớ đệm
                </p>
              </div>
            </div>
          )}

          {/* Trạng thái 2: Lỗi nạp tài liệu */}
          {docError && !isLoadingDoc && (
            <div className="max-w-md w-full p-6 rounded-2xl bg-white dark:bg-stone-900 shadow-2xl border border-rose-300 dark:border-rose-900 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-600 mx-auto flex items-center justify-center">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-serif font-bold text-lg text-rose-700 dark:text-rose-400">
                  {isPasswordProtected ? "Tệp PDF có mật khẩu" : "Không thể mở tệp PDF gốc"}
                </h3>
                <p className="text-xs text-stone-600 dark:text-stone-400 mt-2 leading-relaxed">
                  {docError}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-2 justify-center">
                <button
                  onClick={loadPdfDocument}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Thử tải lại
                </button>

                <button
                  onClick={() => reUploadInputRef.current?.click()}
                  className="px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Chọn lại tệp PDF
                </button>
                <input
                  ref={reUploadInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handleReUploadFile}
                  className="hidden"
                />
              </div>
            </div>
          )}

          {/* Trạng thái 3: Hiển thị trang Canvas PDF Scan */}
          {!isLoadingDoc && !docError && (
            <div className="flex flex-col items-center">
              {/* Vùng chứa trang (hoặc 2 trang song đôi) */}
              <div className="flex items-center gap-3">
                {/* Trang 1 */}
                <div
                  className="pdf-page-wrapper bg-white rounded-xs shadow-2xl border border-stone-300/60 dark:border-stone-700 transition-all duration-150"
                  style={{ filter: getFilterStyle() }}
                >
                  <canvas ref={canvasRef} className="block" />
                  <div ref={textLayerRef} className="textLayer" />
                </div>

                {/* Trang 2 (Nếu đang mở chế độ Dual) */}
                {viewMode === "dual" && currentPage < numPages && (
                  <div
                    className="pdf-page-wrapper bg-white rounded-xs shadow-2xl border border-stone-300/60 dark:border-stone-700 transition-all duration-150"
                    style={{ filter: getFilterStyle() }}
                  >
                    <canvas ref={canvasSecondaryRef} className="block" />
                  </div>
                )}
              </div>

              {/* Thông báo đang vẽ trang */}
              {isRenderingPage && (
                <div className="mt-2 text-xs text-stone-500 flex items-center gap-1.5 bg-white/80 dark:bg-stone-900/80 px-3 py-1 rounded-full shadow-xs">
                  <Loader2 className="w-3 h-3 animate-spin text-amber-600" />
                  Đang nạp độ phân giải tối ưu...
                </div>
              )}

              {/* Lỗi vẽ trang (nếu có) */}
              {renderError && (
                <div className="mt-3 p-3 rounded-xl bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{renderError}</span>
                </div>
              )}

              {/* Footer thanh tiến độ nhanh */}
              <div className="mt-4 text-[11px] text-stone-500 font-medium">
                {viewMode === "dual" && currentPage < numPages ? (
                  <>
                    Trang {currentPage} - {currentPage + 1} / {numPages} trang gốc • Tiến độ:{" "}
                    {Math.round(((currentPage + 1) / numPages) * 100)}%
                  </>
                ) : (
                  <>
                    Trang {currentPage} trên tổng số {numPages} trang gốc • Tiến độ:{" "}
                    {Math.round((currentPage / numPages) * 100)}%
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 3. Sidebar Công cụ, Trích xuất chữ & Trợ lý AI */}
        {isSidebarOpen && (
          <aside className="w-80 sm:w-96 flex-none border-l border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 flex flex-col z-20 shadow-xl animate-in slide-in-from-right duration-200">
            {/* Header Tabs */}
            <div className="p-3 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-1 bg-stone-50/50 dark:bg-stone-900/50">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => {
                    setActiveTab("text");
                    extractCurrentPageText();
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    activeTab === "text"
                      ? "bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300"
                      : "text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
                  }`}
                >
                  Văn bản trang
                </button>

                <button
                  onClick={() => {
                    setActiveTab("summary");
                    extractCurrentPageText();
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    activeTab === "summary"
                      ? "bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300"
                      : "text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
                  }`}
                >
                  Tóm tắt AI
                </button>

                <button
                  onClick={() => setActiveTab("chat")}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    activeTab === "chat"
                      ? "bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300"
                      : "text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
                  }`}
                >
                  Hỏi đáp
                </button>

                <button
                  onClick={() => setActiveTab("ocr")}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    activeTab === "ocr"
                      ? "bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300"
                      : "text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
                  }`}
                >
                  Chi tiết Scan
                </button>
              </div>

              <button
                onClick={() => setIsSidebarOpen(false)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-600 dark:hover:text-stone-300"
              >
                ×
              </button>
            </div>

            {/* Body Tabs */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Tab 1: Văn bản trích xuất từ trang */}
              {activeTab === "text" && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-stone-500">
                      Lớp văn bản Trang {currentPage}
                    </span>
                    {extractedPageText && (
                      <button
                        onClick={handleCopyExtractedText}
                        className="text-xs font-medium text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1"
                      >
                        {hasCopiedText ? (
                          <>
                            <Check className="w-3.5 h-3.5" /> Đã sao chép
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" /> Sao chép chữ
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {isExtractingText ? (
                    <div className="py-8 flex flex-col items-center justify-center text-stone-400 gap-2">
                      <Loader2 className="w-5 h-5 animate-spin text-amber-600" />
                      <span className="text-xs">Đang kiểm tra lớp văn bản...</span>
                    </div>
                  ) : isCurrentPageScanned ? (
                    <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-stone-700 dark:text-stone-300 text-xs space-y-2 leading-relaxed">
                      <div className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                        <ScanText className="w-4 h-4" />
                        Trang hình ảnh quét (Image-based Scan)
                      </div>
                      <p>
                        Trang {currentPage} được số hóa dưới dạng hình ảnh quang học nguyên bản chất lượng cao.
                      </p>
                      <p className="text-stone-500 dark:text-stone-400">
                        Hệ thống đồ họa READ+ tự động khử răng cưa và căn chỉnh độ tương phản để hiển thị bản in gốc sắc nét mà không lo nhòe mờ.
                      </p>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 text-xs leading-relaxed font-sans select-text whitespace-pre-wrap text-stone-800 dark:text-stone-200 max-h-[480px] overflow-y-auto">
                      {extractedPageText}
                    </div>
                  )}

                  {onSaveToJournal && extractedPageText && (
                    <button
                      onClick={() => {
                        const snippet = extractedPageText.slice(0, 280);
                        onSaveToJournal(snippet, `Trích dẫn từ trang ${currentPage} tài liệu "${book.title}"`);
                      }}
                      className="w-full py-2 px-3 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 transition-colors"
                    >
                      Lưu đoạn trích vào Nhật ký đọc
                    </button>
                  )}
                </div>
              )}

              {/* Tab 2: Tóm tắt AI */}
              {activeTab === "summary" && (
                <div className="space-y-4">
                  <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-300 leading-relaxed">
                    <span className="font-bold">Lưu ý:</span> Tóm tắt AI hỗ trợ đối chiếu với các trang có lớp văn bản số. Đối với trang scan thuần hình ảnh, bạn đọc trực tiếp bản in trên canvas.
                  </div>

                  <button
                    onClick={handleGeneratePageSummary}
                    disabled={isSummarizing || isCurrentPageScanned}
                    className="w-full py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-colors"
                  >
                    {isSummarizing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Đang tạo tóm tắt Trang {currentPage}...
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        Tóm tắt Trang {currentPage} bằng AI
                      </>
                    )}
                  </button>

                  {summaryError && (
                    <div className="p-3 rounded-xl bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 text-xs flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{summaryError}</span>
                    </div>
                  )}

                  {pageSummary && (
                    <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 space-y-2">
                      <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-700 pb-2">
                        <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5" />
                          TÓM TẮT THAM KHẢO TRANG {currentPage}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-stone-800 dark:text-stone-200 whitespace-pre-wrap font-sans">
                        {pageSummary}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Tab 3: Hỏi đáp Q&A */}
              {activeTab === "chat" && (
                <div className="flex flex-col h-[460px]">
                  <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                    {chatMessages.map((m, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-xl text-xs leading-relaxed ${
                          m.role === "user"
                            ? "bg-amber-600 text-white ml-6"
                            : "bg-stone-100 dark:bg-stone-800 text-stone-900 dark:text-stone-100 mr-4"
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{m.content}</p>
                      </div>
                    ))}
                    {isChatting && (
                      <div className="p-3 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-500 text-xs flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
                        AI đang suy nghĩ câu trả lời...
                      </div>
                    )}
                  </div>

                  <form onSubmit={handleSendChat} className="pt-3 border-t border-stone-200 dark:border-stone-800 flex gap-1.5">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Hỏi về nội dung trang này..."
                      disabled={isChatting}
                      className="flex-1 py-1.5 px-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs focus:outline-hidden focus:ring-2 focus:ring-amber-500"
                    />
                    <button
                      type="submit"
                      disabled={!chatInput.trim() || isChatting}
                      className="p-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white transition-colors"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </div>
              )}

              {/* Tab 4: Thông tin Scan & Tệp */}
              {activeTab === "ocr" && (
                <div className="space-y-3 text-xs leading-relaxed">
                  <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 space-y-2">
                    <h4 className="font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                      <ScanText className="w-4 h-4 text-amber-600" />
                      Bộ xử lý hiển thị sách Scan READ+
                    </h4>
                    <p className="text-stone-600 dark:text-stone-400">
                      Đã kích hoạt cơ chế khử răng cưa và chống tràn bộ nhớ Canvas GPU khi đọc tài liệu scan có độ phân giải cao.
                    </p>
                    <div className="pt-1 flex flex-wrap gap-1.5 text-[10px]">
                      <span className="px-2 py-0.5 rounded-md bg-stone-200 dark:bg-stone-700 font-mono">
                        imageSmoothing: high
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-stone-200 dark:bg-stone-700 font-mono">
                        DPR Clamp: ≤ 2.0x
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-stone-200 dark:bg-stone-700 font-mono">
                        Preload Cache: Active
                      </span>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl border border-stone-200 dark:border-stone-700 space-y-1 text-stone-500 text-[11px]">
                    <div className="font-semibold text-stone-700 dark:text-stone-300">Thông số tệp:</div>
                    <div>Tên: {book.originalFileName || `${book.title}.pdf`}</div>
                    <div>Dung lượng: {book.fileSize ? `${(book.fileSize / 1024).toFixed(1)} KB` : "Bản gốc"}</div>
                    <div>Tổng số trang: {numPages} trang</div>
                    <div>Bộ lọc hiện tại: {scanFilter}</div>
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};

export default OriginalPdfReader;
