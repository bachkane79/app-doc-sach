import React, { useState, useEffect, useRef } from "react";
import { Book } from "../types";
import {
  QrCode,
  Camera,
  X,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  MessageSquare,
  ArrowRight,
  BookOpen,
  RefreshCw,
  Keyboard,
} from "lucide-react";

interface QrBookScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  books: Book[];
  onBookScanned: (book: Book) => void;
  onOpenPaperBookCamera?: () => void;
}

/**
 * Tạo hình ảnh SVG Mã QR trực quan dựa trên mã định danh cuốn sách
 */
export const BookQrSvg: React.FC<{ code: string; size?: number }> = ({
  code,
  size = 112,
}) => {
  // Sinh ma trận 9x9 tất định từ chuỗi code
  const hash = Array.from(code).reduce(
    (acc, ch, idx) => (acc * 31 + ch.charCodeAt(0) + idx) % 104729,
    7
  );
  const cells: boolean[][] = [];
  for (let r = 0; r < 9; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < 9; c++) {
      const isCorner =
        (r < 3 && c < 3) || (r < 3 && c > 5) || (r > 5 && c < 3);
      if (isCorner) {
        row.push(true);
      } else {
        const bit = ((hash >> ((r * 9 + c) % 16)) + r * 3 + c * 7) % 2 === 0;
        row.push(bit);
      }
    }
    cells.push(row);
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 110 110"
      className="bg-white p-2 rounded-xl border border-stone-200 shadow-xs shrink-0"
      aria-label={`QR Code ${code}`}
    >
      <rect width="110" height="110" rx="8" fill="#FFFFFF" />
      {/* 3 góc định vị chuẩn QR */}
      <rect x="8" y="8" width="26" height="26" rx="4" fill="none" stroke="#0F172A" strokeWidth="4" />
      <rect x="15" y="15" width="12" height="12" rx="2" fill="#1E3A8A" />

      <rect x="76" y="8" width="26" height="26" rx="4" fill="none" stroke="#0F172A" strokeWidth="4" />
      <rect x="83" y="15" width="12" height="12" rx="2" fill="#1E3A8A" />

      <rect x="8" y="76" width="26" height="26" rx="4" fill="none" stroke="#0F172A" strokeWidth="4" />
      <rect x="15" y="83" width="12" height="12" rx="2" fill="#1E3A8A" />

      {/* Các điểm dữ liệu */}
      {cells.map((row, rIdx) =>
        row.map((active, cIdx) => {
          const isFinderArea =
            (rIdx < 3 && cIdx < 3) ||
            (rIdx < 3 && cIdx > 5) ||
            (rIdx > 5 && cIdx < 3);
          if (isFinderArea || !active) return null;
          return (
            <rect
              key={`${rIdx}-${cIdx}`}
              x={10 + cIdx * 10}
              y={10 + rIdx * 10}
              width="7.5"
              height="7.5"
              rx="1.5"
              fill={(rIdx + cIdx) % 3 === 0 ? "#2563EB" : "#0F172A"}
            />
          );
        })
      )}
    </svg>
  );
};

export const QrBookScannerModal: React.FC<QrBookScannerModalProps> = ({
  isOpen,
  onClose,
  books,
  onBookScanned,
  onOpenPaperBookCamera,
}) => {
  const [mode, setMode] = useState<"camera" | "simulate">("camera");
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualQrInput, setManualQrInput] = useState<string>("");
  const [scanSuccessBook, setScanSuccessBook] = useState<Book | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (scanIntervalRef.current) {
      window.clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setScanSuccessBook(null);
      setScanError(null);
      return;
    }
    if (mode === "camera") {
      startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [isOpen, mode]);

  const resolveBookFromQrPayload = (rawPayload: string): Book | null => {
    const cleaned = rawPayload.trim();
    if (!cleaned) return null;

    // Cú pháp chuẩn: READPLUS:BOOK:<bookId> hoặc URL chứa bookId hoặc tên sách
    const prefixMatch = cleaned.match(/READPLUS:BOOK:([a-zA-Z0-9_-]+)/i);
    const extractedKey = prefixMatch ? prefixMatch[1].toLowerCase() : cleaned.toLowerCase();

    const exactById = books.find(
      (b) =>
        b.id.toLowerCase() === extractedKey ||
        b.id.toLowerCase().includes(extractedKey) ||
        extractedKey.includes(b.id.toLowerCase())
    );
    if (exactById) return exactById;

    const byTitle = books.find(
      (b) =>
        b.title.toLowerCase().includes(extractedKey) ||
        extractedKey.includes(b.title.toLowerCase())
    );
    return byTitle || null;
  };

  const triggerMatchedBook = (matched: Book) => {
    stopCamera();
    setScanError(null);
    setScanSuccessBook(matched);
    window.setTimeout(() => {
      onBookScanned(matched);
      onClose();
    }, 650);
  };

  const startCamera = async () => {
    setCameraError(null);
    setScanError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        "Trình duyệt hoặc môi trường hiện tại không hỗ trợ truy cập Camera trực tiếp. Bạn có thể chuyển sang tab 'Quét QR Giả lập / Demo' ngay bên cạnh."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "environment",
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      // Sử dụng BarcodeDetector API chuẩn nếu trình duyệt hỗ trợ
      const AnyWindow = window as any;
      if ("BarcodeDetector" in AnyWindow) {
        try {
          const detector = new AnyWindow.BarcodeDetector({ formats: ["qr_code"] });
          scanIntervalRef.current = window.setInterval(async () => {
            if (!videoRef.current || videoRef.current.readyState < 2) return;
            try {
              const barcodes = await detector.detect(videoRef.current);
              if (barcodes && barcodes.length > 0) {
                const rawValue = barcodes[0].rawValue;
                const found = resolveBookFromQrPayload(rawValue);
                if (found) {
                  triggerMatchedBook(found);
                }
              }
            } catch {}
          }, 500);
        } catch {}
      }
    } catch (err: any) {
      setCameraActive(false);
      setCameraError(
        "Không thể mở Camera thiết bị (Quyền truy cập bị từ chối hoặc thiết bị không có camera). Hãy sử dụng chế độ 'Nhập mã / Quét QR Giả lập Demo' bên dưới."
      );
    }
  };

  const handleManualQrSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setScanError(null);
    const found = resolveBookFromQrPayload(manualQrInput);
    if (found) {
      triggerMatchedBook(found);
    } else {
      setScanError(
        `Không tìm thấy cuốn sách nào khớp với mã QR "${manualQrInput}". Hãy thử mã dạng READPLUS:BOOK:tat-den-toan-van-goc hoặc chọn trực tiếp thẻ QR sách bên dưới.`
      );
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-2xl rounded-2xl backdrop-blur-xl bg-white/95 dark:bg-stone-900/95 border border-white/50 dark:border-stone-700/80 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-stone-200/80 dark:border-stone-800 flex items-center justify-between bg-gradient-to-r from-blue-950 via-indigo-950 to-slate-900 text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-400/40 flex items-center justify-center text-blue-300 shadow-inner">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-serif font-bold text-base sm:text-lg text-white flex items-center gap-2">
                <span>Quét Mã QR Sách & Kết Nối Diễn Đàn</span>
                <span className="text-[10px] font-sans font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  QR Book Link
                </span>
              </h3>
              <p className="text-xs text-blue-200/80">
                Quét mã QR in trên bìa sách hoặc thẻ thư viện để mở thẳng Trang Thảo Luận Cộng Đồng của tác phẩm
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-4 flex items-center gap-2 border-b border-stone-200/70 dark:border-stone-800 pb-3 bg-stone-50/70 dark:bg-stone-900/50">
          <button
            type="button"
            id="qr-mode-camera-btn"
            onClick={() => setMode("camera")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              mode === "camera"
                ? "bg-blue-600 text-white shadow-md shadow-blue-500/25"
                : "bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700"
            }`}
          >
            <Camera className="w-4 h-4" />
            <span>Quét bằng Camera Thiết bị</span>
          </button>

          <button
            type="button"
            id="qr-mode-simulate-btn"
            onClick={() => setMode("simulate")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              mode === "simulate"
                ? "bg-blue-600 text-white shadow-md shadow-blue-500/25"
                : "bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700"
            }`}
          >
            <Keyboard className="w-4 h-4" />
            <span>Nhập Mã QR / Quét Giả Lập (Demo)</span>
          </button>

          {onOpenPaperBookCamera && (
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
                onOpenPaperBookCamera();
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#1B4332] hover:bg-[#143325] text-white shadow-xs transition-all cursor-pointer ml-auto"
            >
              <span>📷 Bật Camera Đọc Sách Giấy</span>
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {scanSuccessBook && (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 flex items-center justify-between gap-4 animate-in zoom-in-95 duration-200">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    Đã nhận diện Mã QR Sách thành công!
                  </p>
                  <p className="text-sm font-serif font-bold text-stone-900 dark:text-white">
                    {scanSuccessBook.title} — {scanSuccessBook.author}
                  </p>
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    Đang điều hướng tự động tới Trang Thảo Luận Cộng Đồng của cuốn sách...
                  </p>
                </div>
              </div>
            </div>
          )}

          {mode === "camera" && (
            <div className="space-y-4">
              <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-stone-300 dark:border-stone-700 aspect-video flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className={`w-full h-full object-cover ${cameraActive ? "block" : "hidden"}`}
                />

                {/* Khung ngắm лазер QR */}
                {cameraActive && (
                  <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
                    <div className="w-48 h-48 sm:w-56 sm:h-56 border-2 border-blue-400/90 rounded-2xl relative shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]">
                      <div className="absolute -top-1 -left-1 w-6 h-6 border-t-4 border-l-4 border-cyan-400 rounded-tl-lg" />
                      <div className="absolute -top-1 -right-1 w-6 h-6 border-t-4 border-r-4 border-cyan-400 rounded-tr-lg" />
                      <div className="absolute -bottom-1 -left-1 w-6 h-6 border-b-4 border-l-4 border-cyan-400 rounded-bl-lg" />
                      <div className="absolute -bottom-1 -right-1 w-6 h-6 border-b-4 border-r-4 border-cyan-400 rounded-br-lg" />
                      <div className="w-full h-0.5 bg-gradient-to-r from-transparent via-cyan-400 to-transparent absolute top-1/2 animate-pulse shadow-[0_0_12px_#22d3ee]" />
                    </div>
                    <span className="mt-3 px-3 py-1 rounded-full bg-slate-900/85 text-blue-200 text-xs font-medium border border-blue-400/30">
                      Đưa mã QR của cuốn sách vào khung ngắm...
                    </span>
                  </div>
                )}

                {!cameraActive && (
                  <div className="p-6 text-center space-y-3 max-w-md">
                    <div className="w-12 h-12 rounded-2xl bg-blue-500/15 border border-blue-400/30 text-blue-400 flex items-center justify-center mx-auto">
                      <Camera className="w-6 h-6" />
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                      {cameraError ||
                        "Đang khởi tạo Camera thiết bị để quét mã QR..."}
                    </p>
                    <div className="flex items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={startCamera}
                        className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Thử mở lại Camera</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode("simulate")}
                        className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Dùng Quét Giả Lập Demo</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Input Mã QR hoặc Chọn Nhanh Thẻ QR Sách (Luôn hiển thị ở cả 2 chế độ để demo thuận tiện) */}
          <div className="space-y-4">
            <form onSubmit={handleManualQrSubmit} className="space-y-2">
              <label className="text-xs font-bold text-stone-700 dark:text-stone-300 flex items-center justify-between">
                <span>Nhập mã định danh QR của sách (Dành cho Demo / Kiểm thử nhanh):</span>
                <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
                  Cú pháp: READPLUS:BOOK:&lt;id&gt;
                </span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  id="manual-qr-code-input"
                  value={manualQrInput}
                  onChange={(e) => setManualQrInput(e.target.value)}
                  placeholder="Ví dụ: READPLUS:BOOK:tat-den-toan-van-goc hoặc nhập tên sách..."
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  id="submit-manual-qr-btn"
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs sm:text-sm font-semibold shadow-md shadow-blue-500/20 flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <QrCode className="w-4 h-4" />
                  <span>Kích hoạt QR</span>
                </button>
              </div>
            </form>

            {scanError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{scanError}</span>
              </div>
            )}

            {/* Danh sách Thẻ QR Sách mẫu để bấm Quét thử 1-chạm */}
            <div className="space-y-2.5 pt-2 border-t border-stone-200/70 dark:border-stone-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                  <span>Chạm để Quét giả lập Mã QR của các tác phẩm trong thư viện:</span>
                </span>
                <span className="text-[11px] text-stone-500">
                  Tự động mở phòng thảo luận của sách
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-64 overflow-y-auto pr-1">
                {(books ?? []).slice(0, 8).map((book, idx) => {
                  const qrCodeString = `READPLUS:BOOK:${book.id}`;
                  return (
                    <div
                      key={`${book.id}-${idx}`}
                      onClick={() => triggerMatchedBook(book)}
                      id={`demo-qr-book-${book.id}`}
                      className="group p-3 rounded-xl border border-stone-200/80 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/40 hover:bg-blue-50/60 dark:hover:bg-blue-950/30 hover:border-blue-400/60 transition-all duration-200 flex items-center gap-3 cursor-pointer shadow-2xs"
                    >
                      <BookQrSvg code={qrCodeString} size={58} />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs font-serif font-bold text-stone-900 dark:text-stone-100 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400">
                          {book.title}
                        </p>
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                          {book.author}
                        </p>
                        <div className="flex items-center justify-between pt-0.5">
                          <code className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-stone-200/70 dark:bg-stone-700 text-stone-700 dark:text-stone-300 truncate max-w-[140px]">
                            {qrCodeString}
                          </code>
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-400">
                            <span>Quét ngay</span>
                            <ArrowRight className="w-3 h-3" />
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default QrBookScannerModal;
