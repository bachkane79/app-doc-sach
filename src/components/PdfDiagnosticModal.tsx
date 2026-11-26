import React, { useState, useEffect } from "react";
import { Book, Block, Chapter } from "../types";
import { inspectSinglePdfPageDiagnostic, PageDiagnosticData } from "../utils/pdfStructuredExtractor";
import { getPdfBlobWithFallback } from "../utils/bookStorage";
import {
  X,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  Sparkles,
  Layers,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  ZoomIn,
  Copy,
  Check,
  Cpu,
  Info
} from "lucide-react";

interface PdfDiagnosticModalProps {
  isOpen: boolean;
  onClose: () => void;
  book: Book;
  pdfFileOrBlob?: Blob | File;
  initialPage?: number;
  onApplyPageCorrection?: (pageNumber: number, correctedText: string, blocks: Block[]) => void;
}

export const PdfDiagnosticModal: React.FC<PdfDiagnosticModalProps> = ({
  isOpen,
  onClose,
  book,
  pdfFileOrBlob,
  initialPage = 1,
  onApplyPageCorrection,
}) => {
  const [currentPage, setCurrentPage] = useState<number>(initialPage);
  const [activeTab, setActiveTab] = useState<"side_by_side" | "original" | "raw" | "processed" | "reader">("side_by_side");
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [diagnosticData, setDiagnosticData] = useState<PageDiagnosticData | null>(null);

  // OCR Test state
  const [isOcrLoading, setIsOcrLoading] = useState<boolean>(false);
  const [ocrResultText, setOcrResultText] = useState<string | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);

  // Copy toast state
  const [copiedSection, setCopiedSection] = useState<string | null>(null);
  const [sourceBlob, setSourceBlob] = useState<Blob | null>(pdfFileOrBlob || null);

  const totalPages = book.pageCount || book.totalPages || 1;

  // Lấy Blob tệp PDF gốc nếu chưa được truyền từ prop
  useEffect(() => {
    if (!isOpen) return;
    if (pdfFileOrBlob) {
      setSourceBlob(pdfFileOrBlob);
      return;
    }

    let isMounted = true;
    getPdfBlobWithFallback(book.id).then((blob) => {
      if (isMounted && blob) {
        setSourceBlob(blob);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [isOpen, book.id, pdfFileOrBlob]);

  // Nạp dữ liệu chẩn đoán cho trang hiện tại
  useEffect(() => {
    if (!isOpen || !sourceBlob) return;

    let isMounted = true;
    setIsLoading(true);
    setError(null);
    setOcrResultText(null);
    setOcrError(null);

    inspectSinglePdfPageDiagnostic(sourceBlob, currentPage)
      .then((data) => {
        if (isMounted) {
          setDiagnosticData(data);
          setIsLoading(false);
        }
      })
      .catch((err: any) => {
        if (isMounted) {
          console.error("Lỗi trích xuất chẩn đoán trang:", err);
          setError(err?.message || "Không thể phân tích dữ liệu trang PDF.");
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, sourceBlob, currentPage]);

  if (!isOpen) return null;

  // Xử lý chạy OCR thực tế cho trang đang chẩn đoán
  const handleRunOcrTest = async () => {
    if (!diagnosticData?.pageImageBase64) return;

    setIsOcrLoading(true);
    setOcrError(null);

    try {
      const res = await fetch("/api/pdf/ocr-page", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: diagnosticData.pageImageBase64,
          pageNumber: currentPage,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.requiresKey) {
          throw new Error("Chưa cấu hình biến môi trường GEMINI_API_KEY trên máy chủ để chạy OCR thực tế.");
        }
        throw new Error(data.error || "Lỗi xử lý OCR.");
      }

      setOcrResultText(data.text || "");
    } catch (err: any) {
      console.error("Lỗi chạy OCR chẩn đoán:", err);
      setOcrError(err?.message || "Không thể thực hiện OCR cho trang này.");
    } finally {
      setIsOcrLoading(false);
    }
  };

  const handleCopyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSection(label);
    setTimeout(() => setCopiedSection(null), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 w-full max-w-7xl h-[94vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-stone-800 dark:text-stone-200">
        
        {/* 1. Header: Tiêu đề & Chọn trang chẩn đoán */}
        <div className="px-5 py-3 border-b border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3 bg-stone-50/90 dark:bg-stone-900/90 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-amber-600 text-white flex items-center justify-center font-bold">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-serif font-bold text-sm text-stone-900 dark:text-stone-100">
                  Chẩn đoán chuyển đổi từng trang (Diagnostic Mode)
                </h3>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 font-bold border border-amber-300 dark:border-amber-800">
                  Đối chiếu 4 thành phần
                </span>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                {book.title} • Kiểm tra chính xác: Ảnh gốc / Raw text / Processed / Reader native
              </p>
            </div>
          </div>

          {/* Bộ chuyển trang */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1 || isLoading}
              className="p-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-30 cursor-pointer"
              title="Trang trước"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-semibold px-2 py-1 rounded bg-stone-200 dark:bg-stone-800 text-stone-900 dark:text-stone-100">
              Trang {currentPage} / {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages || isLoading}
              className="p-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-30 cursor-pointer"
              title="Trang kế tiếp"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <button
              onClick={onClose}
              className="ml-2 p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
              title="Đóng cửa sổ chẩn đoán"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 2. Specs & Metadata Bar: Thông số Engine và Pipeline */}
        <div className="px-5 py-2 bg-stone-100 dark:bg-stone-850 border-b border-stone-200 dark:border-stone-800 text-[11px] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1 text-stone-600 dark:text-stone-300">
              <Cpu className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span className="font-semibold">Engine:</span>
              <span>{diagnosticData?.engineMetadata.engine || "PDF.js TextContent + CMap"}</span>
            </div>
            <div className="h-3 w-px bg-stone-300 dark:bg-stone-700" />
            <div>
              <span className="font-semibold text-stone-600 dark:text-stone-300">Kích thước trang: </span>
              <span>{diagnosticData?.engineMetadata.pageWidth || 0} × {diagnosticData?.engineMetadata.pageHeight || 0} pt</span>
            </div>
            <div className="h-3 w-px bg-stone-300 dark:bg-stone-700" />
            <div>
              <span className="font-semibold text-stone-600 dark:text-stone-300">Text Items thô: </span>
              <span className="font-bold text-amber-700 dark:text-amber-300">{diagnosticData?.engineMetadata.itemCount || 0}</span>
            </div>
            <div className="h-3 w-px bg-stone-300 dark:bg-stone-700" />
            <div>
              <span className="font-semibold text-stone-600 dark:text-stone-300">Khối Block tạo ra: </span>
              <span className="font-bold">{diagnosticData?.blocks.length || 0}</span>
            </div>
          </div>

          {/* Nút chạy thử OCR thực tế */}
          <div className="flex items-center gap-2">
            <button
              onClick={handleRunOcrTest}
              disabled={isOcrLoading || !diagnosticData}
              className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-[11px] font-semibold flex items-center gap-1.5 shadow-2xs transition-all cursor-pointer"
              title="Chạy mô hình Gemini Vision OCR thực tế để đối chiếu khi lớp chữ PDF bị lỗi mã hóa font"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>{isOcrLoading ? "Đang chạy Gemini OCR..." : "Chạy thử OCR trang này"}</span>
            </button>
          </div>
        </div>

        {/* 3. Chuyển đổi chế độ xem (Chế độ xem 4 cột cạnh nhau hoặc chuyển Tab) */}
        <div className="px-5 py-2 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between text-xs bg-white dark:bg-stone-900 shrink-0">
          <div className="flex items-center gap-1">
            <button
              onClick={() => setActiveTab("side_by_side")}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                activeTab === "side_by_side"
                  ? "bg-amber-600 text-white"
                  : "hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-400"
              }`}
            >
              Xem 4 cột cạnh nhau (Đối chiếu đầy đủ)
            </button>
            <button
              onClick={() => setActiveTab("original")}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                activeTab === "original"
                  ? "bg-amber-600 text-white"
                  : "hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-400"
              }`}
            >
              1. Ảnh PDF gốc
            </button>
            <button
              onClick={() => setActiveTab("raw")}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                activeTab === "raw"
                  ? "bg-amber-600 text-white"
                  : "hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-400"
              }`}
            >
              2. Văn bản thô (Raw)
            </button>
            <button
              onClick={() => setActiveTab("processed")}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                activeTab === "processed"
                  ? "bg-amber-600 text-white"
                  : "hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-400"
              }`}
            >
              3. Sau xử lý
            </button>
            <button
              onClick={() => setActiveTab("reader")}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                activeTab === "reader"
                  ? "bg-amber-600 text-white"
                  : "hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-400"
              }`}
            >
              4. Reader Native
            </button>
          </div>

          <div className="text-[11px] text-stone-500">
            {diagnosticData?.isScanned ? (
              <span className="text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" /> Trang ảnh quét / Không có text layer
              </span>
            ) : (
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Có text layer chuẩn
              </span>
            )}
          </div>
        </div>

        {/* 4. Nội dung chẩn đoán chính */}
        <div className="flex-1 overflow-hidden p-3 bg-stone-100/60 dark:bg-stone-950/60">
          {isLoading ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-sm text-stone-500">
              <div className="w-8 h-8 border-3 border-amber-600 border-t-transparent rounded-full animate-spin" />
              <span>Đang phân tích và trích xuất dữ liệu trang {currentPage}...</span>
            </div>
          ) : error ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 max-w-md mx-auto text-center">
              <AlertTriangle className="w-8 h-8 text-rose-500" />
              <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">{error}</p>
              <button
                onClick={() => setCurrentPage((p) => p)}
                className="px-3.5 py-1.5 rounded-lg bg-stone-800 text-white text-xs font-semibold cursor-pointer"
              >
                Thử lại
              </button>
            </div>
          ) : diagnosticData ? (
            <div className="h-full">
              {/* Chế độ xem 4 cột cạnh nhau */}
              {activeTab === "side_by_side" && (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 h-full">
                  
                  {/* CỘT 1: Hình ảnh trang PDF gốc */}
                  <div className="flex flex-col bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 overflow-hidden shadow-2xs">
                    <div className="px-3 py-2 bg-stone-50 dark:bg-stone-850 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between text-xs font-bold">
                      <span className="flex items-center gap-1.5 text-stone-800 dark:text-stone-200">
                        <Eye className="w-3.5 h-3.5 text-rose-600" /> 1. Hình ảnh PDF gốc
                      </span>
                      <span className="text-[10px] text-stone-400 font-normal">Tỉ lệ 100% nguyên bản</span>
                    </div>
                    <div className="flex-1 overflow-auto p-2 flex items-start justify-center bg-stone-200/50 dark:bg-stone-950/50">
                      <img
                        src={diagnosticData.pageImageUrl}
                        alt={`Trang PDF ${currentPage}`}
                        className="max-w-full h-auto shadow-md rounded border border-stone-300 dark:border-stone-700"
                      />
                    </div>
                  </div>

                  {/* CỘT 2: Văn bản thô (Raw text & Items) */}
                  <div className="flex flex-col bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 overflow-hidden shadow-2xs">
                    <div className="px-3 py-2 bg-stone-50 dark:bg-stone-850 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between text-xs font-bold">
                      <span className="flex items-center gap-1.5 text-stone-800 dark:text-stone-200">
                        <FileText className="w-3.5 h-3.5 text-blue-600" /> 2. Văn bản thô (Raw text)
                      </span>
                      <button
                        onClick={() => handleCopyText(diagnosticData.rawText, "raw")}
                        className="text-[10px] text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer flex items-center gap-1"
                      >
                        {copiedSection === "raw" ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        <span>Sao chép</span>
                      </button>
                    </div>
                    <div className="flex-1 overflow-auto p-3 text-xs font-mono bg-stone-50/50 dark:bg-stone-900/50 whitespace-pre-wrap leading-relaxed text-stone-800 dark:text-stone-200 select-text">
                      {diagnosticData.rawText || (
                        <span className="text-stone-400 italic">Không có văn bản thô nào được trích xuất từ text layer.</span>
                      )}
                    </div>
                    {/* Collapsible inspect raw items details */}
                    <div className="px-3 py-1.5 bg-stone-100 dark:bg-stone-850 border-t border-stone-200 dark:border-stone-800 text-[10px] text-stone-500 flex justify-between">
                      <span>{diagnosticData.rawItems.length} text items</span>
                      <span>Chưa qua regex hoặc xử lý dòng</span>
                    </div>
                  </div>

                  {/* CỘT 3: Văn bản sau xử lý (Processed text) HOẶC Kết quả OCR */}
                  <div className="flex flex-col bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 overflow-hidden shadow-2xs">
                    <div className="px-3 py-2 bg-stone-50 dark:bg-stone-850 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between text-xs font-bold">
                      <span className="flex items-center gap-1.5 text-stone-800 dark:text-stone-200">
                        <Sparkles className="w-3.5 h-3.5 text-amber-600" /> 3. Văn bản sau xử lý
                      </span>
                      <button
                        onClick={() => handleCopyText(diagnosticData.processedText, "processed")}
                        className="text-[10px] text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer flex items-center gap-1"
                      >
                        {copiedSection === "processed" ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        <span>Sao chép</span>
                      </button>
                    </div>
                    <div className="flex-1 overflow-auto p-3 text-xs leading-relaxed text-stone-800 dark:text-stone-200 whitespace-pre-wrap select-text space-y-2">
                      {/* Hiển thị kết quả OCR nếu vừa chạy */}
                      {ocrResultText ? (
                        <div className="p-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 mb-3 text-xs">
                          <div className="flex items-center justify-between text-indigo-700 dark:text-indigo-300 font-bold text-[11px] mb-1">
                            <span>✓ Kết quả Gemini OCR (Trang ảnh):</span>
                            <button
                              onClick={() => handleCopyText(ocrResultText, "ocr")}
                              className="hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" /> Chép
                            </button>
                          </div>
                          <p className="whitespace-pre-wrap text-stone-900 dark:text-stone-100">{ocrResultText}</p>
                        </div>
                      ) : null}

                      {ocrError && (
                        <div className="p-2 rounded bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-600 dark:text-rose-300">
                          {ocrError}
                        </div>
                      )}

                      <div>{diagnosticData.processedText}</div>
                    </div>
                    <div className="px-3 py-1.5 bg-stone-100 dark:bg-stone-850 border-t border-stone-200 dark:border-stone-800 text-[10px] text-stone-500 flex justify-between">
                      <span>Chuẩn hóa NFC, khôi phục khoảng cách từ</span>
                      <span>Đã ghép {diagnosticData.blocks.length} block</span>
                    </div>
                  </div>

                  {/* CỘT 4: Kết quả hiển thị trong Reader Native */}
                  <div className="flex flex-col bg-[#FAF7F2] dark:bg-[#141417] rounded-xl border border-amber-900/10 dark:border-stone-800 overflow-hidden shadow-2xs">
                    <div className="px-3 py-2 bg-[#F3ECE2] dark:bg-[#1C1C20] border-b border-[#E6DDD0] dark:border-[#2B2B30] flex items-center justify-between text-xs font-bold">
                      <span className="flex items-center gap-1.5 text-amber-900 dark:text-amber-200">
                        <Layers className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" /> 4. Reader Native (HTML)
                      </span>
                      <span className="text-[10px] text-amber-800/60 dark:text-amber-300/60 font-normal">Font Literata • Căn trái</span>
                    </div>
                    <div className="flex-1 overflow-auto p-4 font-literata-reading vietnamese-typeset text-xs leading-relaxed text-[#24211D] dark:text-[#E0DCD3] select-text">
                      {diagnosticData.blocks.map((block) => (
                        <div key={block.id} className="mb-3">
                          {block.type === "image" && (block.imageUrl || block.assetKey) && (
                            <img
                              src={block.imageUrl || block.assetKey}
                              alt={`Trang ${block.sourcePage}`}
                              className="mx-auto max-h-[75vh] w-auto rounded-lg shadow-md object-contain my-4"
                              loading="lazy"
                            />
                          )}
                          {block.type === "heading" && (
                            <h3 className="font-serif font-bold text-sm my-2 text-amber-950 dark:text-amber-200">
                              {block.text}
                            </h3>
                          )}
                          {block.type === "verse" && (
                            <div className="italic pl-3 my-2 border-l-2 border-amber-400 dark:border-amber-600 whitespace-pre-wrap">
                              {block.text}
                            </div>
                          )}
                          {block.type === "list" && (
                            <div className="pl-2 my-1">
                              • {block.text}
                            </div>
                          )}
                          {block.type === "table" && (
                            <div className="overflow-x-auto my-2 p-2 rounded bg-black/5 dark:bg-white/5 font-mono text-[10px]">
                              {block.text}
                            </div>
                          )}
                          {block.type === "paragraph" && (
                            <p className="mb-2 leading-relaxed text-justify">
                              {block.text}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                    <div className="px-3 py-1.5 bg-[#E8DFCFC0] dark:bg-[#24242A] border-t border-[#E6DDD0] dark:border-[#2B2B30] text-[10px] text-stone-600 dark:text-stone-400 flex justify-between">
                      <span>Giao diện đọc chính của READ+</span>
                      <span>Reflow responsive</span>
                    </div>
                  </div>

                </div>
              )}

              {/* Các tab đơn lẻ khi mở trên màn hình nhỏ */}
              {activeTab === "original" && (
                <div className="h-full bg-stone-900 rounded-xl overflow-auto p-4 flex items-center justify-center">
                  <img
                    src={diagnosticData.pageImageUrl}
                    alt={`Trang PDF ${currentPage}`}
                    className="max-h-full max-w-full shadow-2xl rounded"
                  />
                </div>
              )}

              {activeTab === "raw" && (
                <div className="h-full bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 p-4 overflow-auto font-mono text-xs whitespace-pre-wrap leading-relaxed select-text">
                  <div className="flex justify-between items-center mb-3 pb-2 border-b text-stone-500">
                    <span>Văn bản thô trích xuất từ PDF Text Layer (chưa qua chuẩn hóa):</span>
                    <button
                      onClick={() => handleCopyText(diagnosticData.rawText, "raw")}
                      className="text-xs text-amber-600 font-semibold cursor-pointer"
                    >
                      Sao chép toàn bộ
                    </button>
                  </div>
                  {diagnosticData.rawText}
                </div>
              )}

              {activeTab === "processed" && (
                <div className="h-full bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 p-4 overflow-auto text-xs whitespace-pre-wrap leading-relaxed select-text">
                  <div className="flex justify-between items-center mb-3 pb-2 border-b text-stone-500">
                    <span>Văn bản sau xử lý bố cục, ranh giới từ & typography:</span>
                    <button
                      onClick={() => handleCopyText(diagnosticData.processedText, "processed")}
                      className="text-xs text-amber-600 font-semibold cursor-pointer"
                    >
                      Sao chép toàn bộ
                    </button>
                  </div>
                  {diagnosticData.processedText}
                </div>
              )}

              {activeTab === "reader" && (
                <div className="h-full max-w-2xl mx-auto bg-[#FAF7F2] dark:bg-[#141417] rounded-xl border border-[#E6DDD0] dark:border-stone-800 p-6 overflow-auto font-literata-reading vietnamese-typeset text-sm leading-relaxed text-[#24211D] dark:text-[#E0DCD3]">
                  {diagnosticData.blocks.map((block) => (
                    <div key={block.id} className="mb-4">
                      {block.type === "image" && (block.imageUrl || block.assetKey) && (
                        <img
                          src={block.imageUrl || block.assetKey}
                          alt={`Trang ${block.sourcePage}`}
                          className="mx-auto max-h-[75vh] w-auto rounded-lg shadow-md object-contain my-4"
                          loading="lazy"
                        />
                      )}
                      {block.type === "heading" && (
                        <h2 className="font-serif font-bold text-lg my-3 text-amber-950 dark:text-amber-200">
                          {block.text}
                        </h2>
                      )}
                      {block.type === "verse" && (
                        <div className="italic pl-4 my-3 border-l-2 border-amber-400 dark:border-amber-600 whitespace-pre-wrap">
                          {block.text}
                        </div>
                      )}
                      {block.type === "list" && (
                        <div className="pl-3 my-1.5">• {block.text}</div>
                      )}
                      {block.type === "paragraph" && (
                        <p className="mb-3 leading-relaxed text-justify">{block.text}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* 5. Footer: Hành động & Hướng dẫn */}
        <div className="px-5 py-2.5 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between text-xs bg-stone-50 dark:bg-stone-900 shrink-0">
          <div className="flex items-center gap-1.5 text-stone-500 dark:text-stone-400 text-[11px]">
            <Info className="w-3.5 h-3.5 text-amber-600" />
            <span>
              Chế độ đối chiếu dành riêng cho kiểm tra chất lượng chuyển đổi. Giao diện đọc chính của bạn luôn là sách reflow native.
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-semibold cursor-pointer"
            >
              Đóng chẩn đoán
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};

export default PdfDiagnosticModal;
