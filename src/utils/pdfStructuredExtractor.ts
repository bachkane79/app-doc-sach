import type * as pdfjsLibTypes from "pdfjs-dist";
import { Block, Chapter, ConversionWarning } from "../types";
import { normalizeVietnameseText } from "./vietnameseTypography";

let cachedPdfJsLib: typeof pdfjsLibTypes | null = null;

/**
 * Dynamic Import cho pdfjs-dist:
 * Chỉ tải thư viện PDF.js khi người dùng thực sự chọn hoặc mở file PDF,
 * ngăn chặn lỗi treo màn hình đen/trắng lúc khởi động trên iOS Safari & Android.
 */
export async function loadPdfJsLib(): Promise<typeof pdfjsLibTypes> {
  if (cachedPdfJsLib) {
    return cachedPdfJsLib;
  }
  const mod: any = await import("pdfjs-dist");
  const resolved: typeof pdfjsLibTypes =
    mod && typeof mod.getDocument === "function"
      ? mod
      : mod?.default && typeof mod.default.getDocument === "function"
      ? mod.default
      : mod;
  cachedPdfJsLib = resolved;
  return resolved;
}

export function getPdfJsWorkerSources(explicitVersion?: string): string[] {
  let ver = explicitVersion || "4.4.168";
  try {
    if (!explicitVersion && cachedPdfJsLib && cachedPdfJsLib.version) {
      ver = cachedPdfJsLib.version;
    }
  } catch {}
  return [
    `https://unpkg.com/pdfjs-dist@${ver}/build/pdf.worker.min.mjs`,
    `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${ver}/pdf.worker.min.mjs`,
    `https://cdn.jsdelivr.net/npm/pdfjs-dist@${ver}/build/pdf.worker.min.mjs`,
    "/pdfjs/pdf.worker.min.mjs",
  ];
}

export function configurePdfJsWorker(workerIndex: number = 0): string {
  try {
    const sources = getPdfJsWorkerSources();
    const chosen = sources[Math.min(workerIndex, sources.length - 1)];
    if (typeof window !== "undefined") {
      if (cachedPdfJsLib?.GlobalWorkerOptions) {
        cachedPdfJsLib.GlobalWorkerOptions.workerSrc = chosen;
      } else {
        loadPdfJsLib()
          .then((lib) => {
            if (lib?.GlobalWorkerOptions && !lib.GlobalWorkerOptions.workerSrc) {
              lib.GlobalWorkerOptions.workerSrc = chosen;
            }
          })
          .catch(() => {});
      }
    }
    return chosen;
  } catch (err) {
    console.warn("Không thể cấu hình PDF.js worker:", err);
  }
  return "";
}

export async function loadPdfDocumentWithWorkerFallback(
  createSourceParams: () => Record<string, any>,
  signal?: AbortSignal
): Promise<pdfjsLibTypes.PDFDocumentProxy> {
  const pdfjsLib = await loadPdfJsLib();
  const ver = pdfjsLib.version || "4.4.168";
  const workerCandidates = getPdfJsWorkerSources(ver);
  let lastError: any = null;

  for (let i = 0; i < workerCandidates.length; i++) {
    signal?.throwIfAborted();
    let loadingTask: pdfjsLibTypes.PDFDocumentLoadingTask | undefined;
    const abort = () => { void loadingTask?.destroy().catch(() => {}); };
    try {
      if (typeof window !== "undefined" && pdfjsLib.GlobalWorkerOptions) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerCandidates[i];
      }
      const useCdnAssets = i < 3;
      const baseParams = createSourceParams();
      loadingTask = pdfjsLib.getDocument({
        cMapUrl: useCdnAssets
          ? `https://unpkg.com/pdfjs-dist@${ver}/cmaps/`
          : "/pdfjs/cmaps/",
        cMapPacked: true,
        standardFontDataUrl: useCdnAssets
          ? `https://unpkg.com/pdfjs-dist@${ver}/standard_fonts/`
          : "/pdfjs/standard_fonts/",
        ...baseParams,
      });
      signal?.addEventListener("abort", abort, { once: true });
      return await loadingTask.promise;
    } catch (err: any) {
      await loadingTask?.destroy().catch(() => {});
      signal?.throwIfAborted();
      lastError = err;
      const msg = String(err?.message || "");
      if (
        err?.name === "PasswordException" ||
        err?.name === "InvalidPDFException" ||
        err?.name === "ResponseException" ||
        err?.name === "MissingPDFException" ||
        err?.name === "UnexpectedResponseException" ||
        /password/i.test(msg)
      ) {
        throw err;
      }
      console.warn(
        `[PDF.js Worker Fallback] Nguồn worker #${i + 1} (${workerCandidates[i]}) gặp sự cố, đang chuyển sang nguồn dự phòng...`,
        msg
      );
    } finally {
      signal?.removeEventListener("abort", abort);
    }
  }

  throw lastError || new Error("Không thể khởi tạo PDF.js Worker.");
}

interface PDFItemRaw {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontName?: string;
  transform: number[];
  hasEOL?: boolean;
}

interface PageAnalysisResult {
  pageNumber: number;
  items: PDFItemRaw[];
  pageWidth: number;
  pageHeight: number;
  detectedHeaders: string[];
  detectedFooters: string[];
  columns: PDFItemRaw[][];
  blocks: Block[];
  isScanned: boolean;
  isSkippedBlank?: boolean;
  renderedImageUrl?: string;
  warnings: ConversionWarning[];
  rawText: string;
}

export interface PdfQuickMetadataResult {
  title: string;
  author: string;
  category: string;
  description: string;
  coverDataUrl: string;
  sampleText: string;
  numPages: number;
}

export interface StructuredExtractionResult {
  totalPages: number;
  processedPages: number;
  chapters: Chapter[];
  allBlocks: Block[];
  warnings: ConversionWarning[];
  fullText: string;
  outlineAvailable: boolean;
  rawPagesText?: Record<number, string>;
  conversionVersion: number;
  coverDataUrl?: string;
  detectedMetadata?: {
    title: string;
    author: string;
    category: string;
    description: string;
  };
}

export type ExtractionProgressCallback = (
  stage: string,
  progress: number,
  current?: number,
  total?: number
) => void;

/**
 * Làm sạch và phân tách tên file PDF:
 * - Bỏ đuôi .pdf / .txt / .docx
 * - Loại bỏ các thẻ rác như [vnthuquan], (ebook), [pdf]
 * - Thay dấu gạch dưới thành khoảng trắng
 * - Tách theo dấu '-' hoặc '–' nếu có dạng "Tên sách - Tác giả"
 */
export function cleanAndSplitPdfFilename(rawFilename: string): {
  title: string;
  author: string;
} {
  if (!rawFilename) {
    return { title: "", author: "" };
  }

  let cleaned = rawFilename
    .replace(/\.(pdf|txt|docx|epub)$/i, "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\((?:ebook|pdf|full|ban\s*dep|scan|vietnamese|tieng\s*viet)[^)]*\)/gi, " ")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Kiểm tra dạng "Tên sách - Tác giả"
  const dashParts = cleaned
    .split(/\s*[-–—]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (dashParts.length >= 2) {
    const first = dashParts[0];
    const last = dashParts[dashParts.length - 1];
    const middleAndFirst = dashParts.slice(0, -1).join(" - ");

    // Nếu phần cuối ngắn (2-5 từ) và không chứa số chương/tập -> khả năng cao là Tên tác giả
    const lastWords = last.split(/\s+/);
    const looksLikeAuthor =
      lastWords.length >= 1 &&
      lastWords.length <= 5 &&
      !/^(tập|chương|phần|quyển|vol|part|book|\d+)/i.test(last);

    if (looksLikeAuthor) {
      return {
        title: normalizeVietnameseText(middleAndFirst || first),
        author: normalizeVietnameseText(last),
      };
    }
  }

  // Nếu không có dấu gạch ngang phân tách rõ ràng, thay các dấu gạch ngang đơn lẻ bằng khoảng trắng
  cleaned = cleaned.replace(/[-–—]+/g, " ").replace(/\s+/g, " ").trim();

  return {
    title: normalizeVietnameseText(cleaned),
    author: "",
  };
}

/**
 * Tự động gợi ý Thể loại sách dựa trên từ khóa trong Subject metadata, tên sách và văn bản 2 trang đầu
 */
export function inferBookCategoryFromText(
  textSample: string,
  titleHint: string = "",
  subjectHint: string = ""
): string {
  const combined = `${titleHint} ${subjectHint} ${textSample}`.toLowerCase();

  const rules: Array<{ category: string; keywords: RegExp[]; weight: number }> = [
    {
      category: "Thiếu nhi",
      keywords: [
        /thiếu\s*nhi/i,
        /nhi\s*đồng/i,
        /cổ\s*tích/i,
        /đồng\s*thoại/i,
        /dế\s*mèn/i,
        /tuổi\s*thơ/i,
        /truyện\s*tranh/i,
        /chú\s*bé/i,
        /cô\s*bé/i,
        /ngụ\s*ngôn/i,
      ],
      weight: 3,
    },
    {
      category: "Lịch sử",
      keywords: [
        /lịch\s*sử/i,
        /triều\s*đại/i,
        /chiến\s*dịch/i,
        /kháng\s*chiến/i,
        /cách\s*mạng/i,
        /đại\s*việt/i,
        /sử\s*ký/i,
        /vua\s+/i,
        /hoàng\s*đế/i,
        /thế\s*chiến/i,
        /di\s*tích/i,
      ],
      weight: 3,
    },
    {
      category: "Khoa học",
      keywords: [
        /khoa\s*học/i,
        /vũ\s*trụ/i,
        /vật\s*lý/i,
        /sinh\s*học/i,
        /hóa\s*học/i,
        /công\s*nghệ/i,
        /trí\s*tuệ\s*nhân\s*tạo/i,
        /thiên\s*văn/i,
        /toán\s*học/i,
        /y\s*học/i,
        /tiến\s*hóa/i,
        /nghiên\s*cứu/i,
      ],
      weight: 3,
    },
    {
      category: "Kỹ năng",
      keywords: [
        /kỹ\s*năng/i,
        /đắc\s*nhân\s*tâm/i,
        /thói\s*quen/i,
        /thành\s*công/i,
        /giao\s*tiếp/i,
        /lãnh\s*đạo/i,
        /quản\s*lý\s*thời\s*gian/i,
        /phát\s*triển\s*bản\s*thân/i,
        /tư\s*duy/i,
        /hạt\s*giống\s*tâm\s*hồn/i,
        /sống\s*đẹp/i,
        /tự\s*học/i,
      ],
      weight: 3,
    },
    {
      category: "Triết học",
      keywords: [
        /triết\s*học/i,
        /khắc\s*kỷ/i,
        /nhân\s*sinh/i,
        /đạo\s*đức/i,
        /tư\s*tưởng/i,
        /thiền/i,
        /phật\s*giáo/i,
        /hiện\s*sinh/i,
      ],
      weight: 2,
    },
    {
      category: "Kinh tế",
      keywords: [
        /kinh\s*tế/i,
        /tài\s*chính/i,
        /đầu\s*tư/i,
        /khởi\s*nghiệp/i,
        /kinh\s*doanh/i,
        /quản\s*trị/i,
        /thị\s*trường/i,
        /làm\s*giàu/i,
      ],
      weight: 2,
    },
    {
      category: "Văn học",
      keywords: [
        /tiểu\s*thuyết/i,
        /truyện\s*ngắn/i,
        /tản\s*văn/i,
        /bút\s*ký/i,
        /hồi\s*ký/i,
        /văn\s*học/i,
        /tác\s*phẩm/i,
        /nhà\s*văn/i,
        /thi\s*sĩ/i,
        /chương\s+1/i,
        /chương\s+i\b/i,
      ],
      weight: 2,
    },
  ];

  let bestCategory = "Văn học";
  let bestScore = 0;

  for (const rule of rules) {
    let score = 0;
    for (const kw of rule.keywords) {
      if (kw.test(combined)) {
        score += rule.weight;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCategory = rule.category;
    }
  }

  return bestCategory;
}

function isMeaningfulPdfMetadataValue(val: unknown, filenameHint?: string): val is string {
  if (typeof val !== "string") return false;
  const trimmed = val.trim();
  if (trimmed.length < 2 || trimmed.length > 180) return false;
  if (
    /^(untitled|unknown|none|null|undefined|admin|administrator|user|author|microsoft\s*word|powerpoint|adobe|scanner|camscanner|wps\s*office|foxit|calibre)/i.test(
      trimmed
    )
  ) {
    return false;
  }
  if (/\.(pdf|doc|docx|txt|indd|pmd)$/i.test(trimmed)) {
    return false;
  }
  if (filenameHint && trimmed.toLowerCase() === filenameHint.toLowerCase()) {
    return false;
  }
  return true;
}

/**
 * Render một trang PDF qua <canvas> ẩn thành chuỗi ảnh data:image/jpeg;base64 gọn nhẹ
 * Đồng thời kiểm tra xem trang đó có phải trang hoàn toàn trắng (blank/flyleaf) hay không.
 */
export async function renderPdfPageToBase64Jpeg(
  page: pdfjsLibTypes.PDFPageProxy,
  maxWidth: number = 520,
  jpegQuality: number = 0.70
): Promise<{ dataUrl: string; isBlankCanvas: boolean }> {
  if (typeof document === "undefined") {
    return { dataUrl: "", isBlankCanvas: false };
  }

  try {
    const unscaledViewport = page.getViewport({ scale: 1.0 });
    const targetScale = Math.max(
      0.5,
      Math.min(1.5, maxWidth / Math.max(unscaledViewport.width, 1))
    );
    const viewport = page.getViewport({ scale: targetScale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      return { dataUrl: "", isBlankCanvas: false };
    }

    // Tô nền trắng chuẩn trước khi render trang PDF
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const renderTask = page.render({
      canvasContext: ctx,
      viewport,
    } as any);
    await renderTask.promise;

    // Kiểm tra xem canvas có hoàn toàn trắng (trang lót trống) hay có hình vẽ/chữ scan
    let isBlankCanvas = false;
    try {
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const totalPixels = canvas.width * canvas.height;
      const step = Math.max(4, Math.floor(totalPixels / 2500)) * 4;
      let nonWhiteCount = 0;
      let sampledCount = 0;

      for (let i = 0; i < imgData.length; i += step) {
        const r = imgData[i];
        const g = imgData[i + 1];
        const b = imgData[i + 2];
        sampledCount++;
        // Nếu điểm ảnh không phải màu trắng/xám nhạt (r, g, b < 240)
        if (r < 240 || g < 240 || b < 240) {
          nonWhiteCount++;
        }
      }

      const nonWhiteRatio = sampledCount > 0 ? nonWhiteCount / sampledCount : 0;
      isBlankCanvas = nonWhiteRatio < 0.008; // Dưới 0.8% điểm ảnh khác màu trắng -> trang trống
    } catch {
      isBlankCanvas = false;
    }

    const dataUrl = canvas.toDataURL("image/jpeg", jpegQuality);
    // Giải phóng bộ nhớ canvas ngay lập tức
    canvas.width = 1;
    canvas.height = 1;

    return { dataUrl, isBlankCanvas };
  } catch (err) {
    console.warn("Không thể render trang PDF sang ảnh Base64:", err);
    return { dataUrl: "", isBlankCanvas: false };
  }
}

/**
 * Phân tích văn bản 2 trang đầu tiên để tìm Tên sách, Tác giả và Tóm tắt ngắn khi Metadata PDF trống
 */
function inferMetadataFromFirstTwoPages(
  page1Lines: TextLine[],
  page2Lines: TextLine[],
  fallbackFilenameTitle: string,
  fallbackFilenameAuthor: string
): {
  title: string;
  author: string;
  summary: string;
} {
  const combinedLines = [...page1Lines, ...page2Lines];
  const fullFirstPagesText = combinedLines.map((l) => l.text).join("\n");

  let detectedTitle = fallbackFilenameTitle;
  let detectedAuthor = fallbackFilenameAuthor;

  const publisherNoise =
    /^(nhà\s*xuất\s*bản|nxb\b|tủ\s*sách|bộ\s*giáo\s*dục|thư\s*viện|www\.|http|trang\s*\d+|mục\s*lục|lời\s*nói\s*đầu|chương\s*\d+|phần\s*\d+)/i;

  // 1. Tìm Tác giả trong 2 trang đầu
  if (!detectedAuthor) {
    const explicitAuthorMatch = fullFirstPagesText.match(
      /(?:tác\s*giả|biên\s*soạn|chủ\s*biên|dịch\s*giả|người\s*dịch|author|by)\s*[:\-–]\s*([^\n\r,;()]{2,45})/i
    );
    if (explicitAuthorMatch && explicitAuthorMatch[1]) {
      detectedAuthor = normalizeVietnameseText(explicitAuthorMatch[1].trim());
    }
  }

  if (!detectedAuthor) {
    const famousAuthors = [
      "Nam Cao",
      "Ngô Tất Tố",
      "Vũ Trọng Phụng",
      "Tô Hoài",
      "Nguyễn Nhật Ánh",
      "Thạch Lam",
      "Kim Lân",
      "Nguyễn Tuân",
      "Xuân Diệu",
      "Hàn Mặc Tử",
      "Nguyễn Du",
      "Hồ Chí Minh",
      "Tố Hữu",
      "Nguyên Hồng",
      "Sơn Nam",
      "Nguyễn Huy Thiệp",
      "Bảo Ninh",
      "Nguyễn Ngọc Tư",
      "Dale Carnegie",
      "Paulo Coelho",
      "Haruki Murakami",
      "Victor Hugo",
      "Lev Tolstoy",
      "Fyodor Dostoevsky",
      "Ernest Hemingway",
      "Antoine de Saint-Exupéry",
      "Yuval Noah Harari",
      "Stephen Hawking",
    ];
    for (const fa of famousAuthors) {
      if (new RegExp(`\\b${fa}\\b`, "i").test(fullFirstPagesText)) {
        detectedAuthor = fa;
        break;
      }
    }
  }

  // 2. Tìm Tên sách từ dòng có font chữ lớn nhất trên trang 1 (nếu tên file chưa rõ ràng)
  if (page1Lines.length > 0) {
    const candidateLines = page1Lines.filter(
      (l) =>
        l.text.length >= 3 &&
        l.text.length <= 95 &&
        !publisherNoise.test(l.text.trim()) &&
        !/^\d+$/.test(l.text.trim())
    );

    if (candidateLines.length > 0) {
      const sortedByFont = [...candidateLines].sort((a, b) => b.fontSize - a.fontSize);
      const largestLine = sortedByFont[0];

      const filenameLooksGeneric =
        !detectedTitle ||
        /^(document|scan|book|file|tai\s*lieu|sach|untitled|ilovepdf|\d+)/i.test(detectedTitle) ||
        (!/[\u00C0-\u1EF9]/.test(detectedTitle) && /[\u00C0-\u1EF9]/.test(largestLine.text));

      if (filenameLooksGeneric && largestLine.text.length >= 3) {
        detectedTitle = normalizeVietnameseText(largestLine.text);
      }

      if (!detectedAuthor) {
        for (const line of page1Lines.slice(0, 8)) {
          const t = line.text.trim();
          if (
            t !== detectedTitle &&
            !publisherNoise.test(t) &&
            t.length >= 4 &&
            t.length <= 35
          ) {
            const words = t.split(/\s+/);
            const allCapWords =
              words.length >= 2 &&
              words.length <= 4 &&
              words.every((w) =>
                /^[A-ZÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/.test(w)
              );
            if (allCapWords) {
              detectedAuthor = normalizeVietnameseText(t);
              break;
            }
          }
        }
      }
    }
  }

  // 3. Tạo đoạn tóm tắt ngắn từ các câu văn xuôi đầu tiên
  const proseLines = combinedLines
    .map((l) => l.text.trim())
    .filter((t) => t.length > 35 && !publisherNoise.test(t));
  const rawSummary = proseLines.slice(0, 3).join(" ").slice(0, 280).trim();

  return {
    title: detectedTitle || "Tác phẩm PDF mới",
    author: detectedAuthor || "Tác giả khuyết danh",
    summary: rawSummary
      ? normalizeVietnameseText(rawSummary)
      : `Tác phẩm "${detectedTitle || "Sách PDF"}" của ${
          detectedAuthor || "Tác giả khuyết danh"
        } được trích xuất tự động từ tệp PDF nguyên bản.`,
  };
}

/**
 * Tự động trích xuất nhanh Metadata (Title, Author, Subject/Category),
 * văn bản 2 trang đầu tiên và ảnh bìa Trang 1 (Base64 JPEG) ngay khi chọn file PDF.
 */
export async function extractPdfMetadataAndCover(
  input: File | Blob | ArrayBuffer,
  fileNameHint: string = "",
  onProgress?: ExtractionProgressCallback
): Promise<PdfQuickMetadataResult> {
  onProgress?.("Đang tự động nhận diện thông tin sách & trích xuất trang...", 15);
  configurePdfJsWorker(0);

  let objectUrl: string | null = null;
  let pdfDoc: pdfjsLibTypes.PDFDocumentProxy | null = null;

  try {
    if (typeof Blob !== "undefined" && input instanceof Blob) {
      objectUrl = URL.createObjectURL(input);
      pdfDoc = await loadPdfDocumentWithWorkerFallback(() => ({
        url: objectUrl!,
      }));
    } else {
      const buffer = input as ArrayBuffer;
      pdfDoc = await loadPdfDocumentWithWorkerFallback(() => ({
        data: new Uint8Array(buffer.slice(0)),
      }));
    }

    const numPages = pdfDoc.numPages || 1;
    const { title: filenameTitle, author: filenameAuthor } =
      cleanAndSplitPdfFilename(fileNameHint);

    // 1. Đọc pdf.getMetadata() để lấy Title, Author, Subject
    onProgress?.("Đang đọc Metadata chuẩn từ tệp PDF (Title, Author, Subject)...", 35);
    let metaTitle = "";
    let metaAuthor = "";
    let metaSubject = "";

    try {
      const meta = await pdfDoc.getMetadata();
      const info: any = meta?.info || {};
      const xmp: any = meta?.metadata;

      const rawTitle =
        info.Title || (xmp && typeof xmp.get === "function" ? xmp.get("dc:title") : "");
      const rawAuthor =
        info.Author || (xmp && typeof xmp.get === "function" ? xmp.get("dc:creator") : "");
      const rawSubject =
        info.Subject ||
        info.Keywords ||
        (xmp && typeof xmp.get === "function" ? xmp.get("dc:subject") : "");

      if (isMeaningfulPdfMetadataValue(rawTitle, fileNameHint)) {
        metaTitle = normalizeVietnameseText(rawTitle.trim());
      }
      if (isMeaningfulPdfMetadataValue(rawAuthor, fileNameHint)) {
        metaAuthor = normalizeVietnameseText(rawAuthor.trim());
      }
      if (isMeaningfulPdfMetadataValue(rawSubject, fileNameHint)) {
        metaSubject = normalizeVietnameseText(rawSubject.trim());
      }
    } catch (metaErr) {
      console.warn("Không đọc được pdf.getMetadata():", metaErr);
    }

    // 2. Phân tích văn bản 2 trang đầu tiên + Render Trang 1 làm ảnh bìa (Auto PDF Cover)
    onProgress?.("Đang trích xuất ảnh bìa từ Trang 1 & phân tích văn bản 2 trang đầu...", 65);
    let coverDataUrl = "";
    const pageLinesByPage: TextLine[][] = [[], []];

    const pagesToInspect = Math.min(2, numPages);
    for (let p = 1; p <= pagesToInspect; p++) {
      let page: pdfjsLibTypes.PDFPageProxy | null = null;
      try {
        page = await pdfDoc.getPage(p);
        if (p === 1) {
          const renderedCover = await renderPdfPageToBase64Jpeg(page, 480, 0.75);
          if (renderedCover.dataUrl && !renderedCover.isBlankCanvas) {
            coverDataUrl = renderedCover.dataUrl;
          }
        }

        const vp = page.getViewport({ scale: 1.0 });
        const textContent = await page.getTextContent({ disableNormalization: false });
        const rawItems: PDFItemRaw[] = [];

        for (const rawItem of textContent.items) {
          if (!rawItem || typeof (rawItem as any).str !== "string") continue;
          const str = (rawItem as any).str;
          if (!str && str !== " ") continue;
          const transform = (rawItem as any).transform || [1, 0, 0, 1, 0, 0];
          const [vpX, vpY] = vp.convertToViewportPoint(transform[4], transform[5]);
          const fontHeight = Math.max(
            Math.hypot(transform[2], transform[3]) || (rawItem as any).height || 11,
            6
          );
          rawItems.push({
            str,
            x: Math.round(vpX * 10) / 10,
            y: Math.round(vpY * 10) / 10,
            width: Math.round(((rawItem as any).width || 0) * 10) / 10,
            height: Math.round(fontHeight * 10) / 10,
            fontSize: fontHeight,
            transform,
          });
        }

        pageLinesByPage[p - 1] = groupItemsIntoLines(rawItems);
      } catch (pageErr) {
        console.warn(`Lỗi phân tích nhanh trang ${p}:`, pageErr);
      } finally {
        if (page) {
          try {
            page.cleanup();
          } catch {}
        }
      }
    }

    const inferred = inferMetadataFromFirstTwoPages(
      pageLinesByPage[0] || [],
      pageLinesByPage[1] || [],
      filenameTitle,
      filenameAuthor
    );

    const finalTitle = metaTitle || inferred.title || filenameTitle || "Tác phẩm PDF mới";
    const finalAuthor = metaAuthor || filenameAuthor || inferred.author || "Tác giả khuyết danh";
    const sampleText = [...(pageLinesByPage[0] || []), ...(pageLinesByPage[1] || [])]
      .map((l) => l.text)
      .join("\n")
      .slice(0, 4000);

    const finalCategory = inferBookCategoryFromText(sampleText, finalTitle, metaSubject);
    const finalDescription = inferred.summary;

    onProgress?.("Đã tự động điền thông tin sách & trích xuất ảnh bìa!", 100);

    return {
      title: finalTitle,
      author: finalAuthor,
      category: finalCategory,
      description: finalDescription,
      coverDataUrl,
      sampleText,
      numPages,
    };
  } finally {
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {}
    }
    try {
      await (pdfDoc as any)?.destroy?.();
    } catch {}
  }
}

/**
 * Gọi Gemini AI trên máy chủ (/api/ai/cover-intelligence) để nhận diện nhanh
 * Tên sách, Tác giả, Thể loại và Tóm tắt ngắn từ nội dung trang đầu.
 */
export async function recognizePdfMetadataWithAI(params: {
  sampleText: string;
  filename: string;
  currentTitle?: string;
  currentAuthor?: string;
  currentCategory?: string;
}): Promise<{
  title: string;
  author: string;
  category: string;
  summary: string;
} | null> {
  try {
    const res = await fetch("/api/ai/cover-intelligence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || typeof data !== "object") return null;
    return {
      title: data.title ? normalizeVietnameseText(String(data.title).trim()) : params.currentTitle || "",
      author: data.author ? normalizeVietnameseText(String(data.author).trim()) : params.currentAuthor || "",
      category: data.category ? String(data.category).trim() : params.currentCategory || "Văn học",
      summary: data.summary ? normalizeVietnameseText(String(data.summary).trim()) : "",
    };
  } catch {
    return null;
  }
}

/**
 * Trích xuất cấu trúc văn bản PDF thành Chapters và Blocks:
 * - Tự động trích xuất Trang 1 làm ảnh bìa (coverDataUrl)
 * - Tự động lọc bỏ (skip) các trang hoàn toàn trống (< 15 ký tự và không có hình minh họa)
 * - Render các trang hình ảnh minh họa / PDF scan qua <canvas> thành ảnh Base64 gọn nhẹ (max 520px, quality 0.70)
 * - Giải phóng triệt để RAM bằng page.cleanup() và pdfDoc.destroy()
 */
export async function extractStructuredPdf(
  input: ArrayBuffer | Blob | File,
  documentTitleHint: string,
  onProgress?: ExtractionProgressCallback
): Promise<StructuredExtractionResult> {
  onProgress?.("Đang tự động nhận diện thông tin sách & trích xuất trang...", 5, 0, 0);

  let objectUrl: string | null = null;
  let pdfDoc: pdfjsLibTypes.PDFDocumentProxy | null = null;

  try {
    if (typeof Blob !== "undefined" && input instanceof Blob) {
      objectUrl = URL.createObjectURL(input);
      pdfDoc = await loadPdfDocumentWithWorkerFallback(() => ({
        url: objectUrl!,
      }));
    } else {
      const buffer = input as ArrayBuffer;
      if (!buffer || buffer.byteLength === 0) {
        throw new Error(
          "Không thể khởi tạo tài liệu PDF: Dữ liệu ArrayBuffer đã bị giải phóng (detached)."
        );
      }
      pdfDoc = await loadPdfDocumentWithWorkerFallback(() => ({
        data: new Uint8Array(buffer.slice(0)),
      }));
    }

    const numPages = pdfDoc.numPages;

    onProgress?.(
      `Đã xác thực ${numPages} trang. Đang đọc Metadata & trích xuất ảnh bìa trang 1...`,
      10,
      0,
      numPages
    );

    // 1. Đọc Metadata chuẩn từ PDF và Outline
    let pdfOutline: any[] = [];
    let metaTitle = "";
    let metaAuthor = "";
    let metaSubject = "";
    try {
      pdfOutline = (await pdfDoc.getOutline()) || [];
    } catch {}

    try {
      const meta = await pdfDoc.getMetadata();
      const info: any = meta?.info || {};
      if (isMeaningfulPdfMetadataValue(info.Title)) {
        metaTitle = normalizeVietnameseText(info.Title.trim());
      }
      if (isMeaningfulPdfMetadataValue(info.Author)) {
        metaAuthor = normalizeVietnameseText(info.Author.trim());
      }
      if (isMeaningfulPdfMetadataValue(info.Subject || info.Keywords)) {
        metaSubject = normalizeVietnameseText((info.Subject || info.Keywords).trim());
      }
    } catch {}

    // Render Trang 1 làm ảnh bìa (Auto PDF Cover)
    let coverDataUrl = "";
    try {
      const page1 = await pdfDoc.getPage(1);
      try {
        const renderedCover = await renderPdfPageToBase64Jpeg(page1, 480, 0.75);
        if (renderedCover.dataUrl && !renderedCover.isBlankCanvas) {
          coverDataUrl = renderedCover.dataUrl;
        }
      } finally {
        try {
          page1.cleanup();
        } catch {}
      }
    } catch {}

    const pageResults: PageAnalysisResult[] = [];
    const allWarnings: ConversionWarning[] = [];
    let renderedImagePagesCount = 0;
    const MAX_RENDERED_IMAGE_PAGES = 10;

    // 2. Phân tích từng trang theo lô
    const BATCH_SIZE = 6;
    for (let batchStart = 1; batchStart <= numPages; batchStart += BATCH_SIZE) {
      const batchEnd = Math.min(batchStart + BATCH_SIZE - 1, numPages);
      const progressPercent = Math.round(12 + (batchEnd / numPages) * 72);
      onProgress?.(
        `Đang tự động nhận diện thông tin sách & trích xuất trang ${batchStart}–${batchEnd}/${numPages}...`,
        progressPercent,
        batchEnd,
        numPages
      );

      const batchPromises = [];
      for (let p = batchStart; p <= batchEnd; p++) {
        const pageNum = p;
        batchPromises.push(
          (async () => {
            const page = await pdfDoc!.getPage(pageNum);
            try {
              const viewport = page.getViewport({ scale: 1.0 });
              const textContent = await page.getTextContent({
                disableNormalization: false,
              });

              const items: PDFItemRaw[] = [];
              for (const rawItem of textContent.items) {
                if (!rawItem || typeof (rawItem as any).str !== "string") continue;
                const str = (rawItem as any).str;
                if (!str && str !== " ") continue;

                const transform = (rawItem as any).transform || [1, 0, 0, 1, 0, 0];
                const [vpX, vpY] = viewport.convertToViewportPoint(transform[4], transform[5]);
                const fontHeight = Math.max(
                  Math.hypot(transform[2], transform[3]) || (rawItem as any).height || 11,
                  6
                );
                const fontWidth = (rawItem as any).width || 0;

                items.push({
                  str,
                  x: Math.round(vpX * 10) / 10,
                  y: Math.round(vpY * 10) / 10,
                  width: Math.round(fontWidth * 10) / 10,
                  height: Math.round(fontHeight * 10) / 10,
                  fontSize: fontHeight,
                  fontName: (rawItem as any).fontName,
                  transform,
                  hasEOL: (rawItem as any).hasEOL,
                });
              }

              // Lọc bỏ các phần tử nằm trong vùng Header/Footer trước khi tính meaningfulTextLength
              const bodyItemsPreview = items.filter(
                (it) => !(it.y <= viewport.height * 0.055 || it.y >= viewport.height * 0.945)
              );
              const meaningfulTextLength = bodyItemsPreview.reduce(
                (acc, it) => acc + it.str.trim().length,
                0
              );
              const isLowTextPage = bodyItemsPreview.length === 0 || meaningfulTextLength < 15;

              let renderedImageUrl = "";
              let isBlankPage = false;

              // Nếu phần thân trang có ít hơn 15 ký tự văn bản: kiểm tra xem là trang trống hay trang bìa / minh họa / scan
              if (isLowTextPage) {
                if (renderedImagePagesCount < MAX_RENDERED_IMAGE_PAGES) {
                  const rendered = await renderPdfPageToBase64Jpeg(page, 520, 0.70);
                  isBlankPage = rendered.isBlankCanvas;
                  if (!rendered.isBlankCanvas && rendered.dataUrl) {
                    renderedImageUrl = rendered.dataUrl;
                    renderedImagePagesCount++;
                  }
                } else {
                  isBlankPage = true;
                }
              }

              const analysis = analyzePageLayout(
                pageNum,
                items,
                viewport.width,
                viewport.height,
                isLowTextPage,
                isBlankPage,
                renderedImageUrl
              );

              return {
                pageNum,
                analysis,
                warnings: analysis.warnings,
              };
            } finally {
              try {
                page.cleanup();
              } catch {}
            }
          })()
        );
      }

      const batchOutputs = await Promise.all(batchPromises);
      batchOutputs.sort((a, b) => a.pageNum - b.pageNum);
      for (const out of batchOutputs) {
        pageResults.push(out.analysis);
        allWarnings.push(...out.warnings);
      }
    }

    // Kiểm tra xem tài liệu có các trang văn bản số thực sự hay không
    const pagesWithDigitalText = pageResults.filter(
      (p) => !p.isScanned && p.blocks.some((b) => b.type !== "image" && (b.text || "").trim().length >= 15)
    );

    // Nếu cuốn sách có các trang văn bản số và Trang 1 chỉ là trang bìa (< 15 ký tự chữ),
    // lọc bỏ trang 1 khỏi danh sách trang đọc vì Trang 1 đã được gán làm Ảnh bìa (coverUrl)
    const filteredPageResults = pageResults.filter((p) => {
      if (p.isSkippedBlank) return false;
      if (p.pageNumber === 1 && p.isScanned && pagesWithDigitalText.length > 0) {
        return false;
      }
      return p.blocks.length > 0;
    });

    const effectivePages =
      filteredPageResults.length > 0
        ? filteredPageResults
        : pageResults.filter((p) => p.blocks.length > 0);

    onProgress?.(
      "Đang tái cấu trúc đoạn văn, nhận diện thơ và phân chia chương...",
      88,
      numPages,
      numPages
    );

    // 3. Nối đoạn xuyên trang (cross-page paragraph continuity)
    reconcileCrossPageParagraphs(effectivePages);

    // 4. Tự động suy luận Metadata từ 2 trang đầu
    const page1Lines = pageResults[0] ? groupItemsIntoLines(pageResults[0].items) : [];
    const page2Lines = pageResults[1] ? groupItemsIntoLines(pageResults[1].items) : [];
    const { title: fallbackTitle, author: fallbackAuthor } =
      cleanAndSplitPdfFilename(documentTitleHint);
    const inferredMeta = inferMetadataFromFirstTwoPages(
      page1Lines,
      page2Lines,
      metaTitle || fallbackTitle || documentTitleHint,
      metaAuthor || fallbackAuthor
    );

    const detectedTitle = metaTitle || inferredMeta.title || documentTitleHint || "Tác phẩm PDF";
    const detectedAuthor = metaAuthor || inferredMeta.author || "Tác giả khuyết danh";

    // 5. Nhóm các block vào Chapters theo tiêu đề / outline
    const { chapters, allBlocks } = groupBlocksIntoChapters(
      effectivePages,
      pdfOutline,
      detectedTitle,
      coverDataUrl
    );

    const fullText = allBlocks
      .filter((b) => b.text && b.text.trim())
      .map((b) => b.text)
      .join("\n\n");

    const detectedCategory = inferBookCategoryFromText(
      fullText.slice(0, 4000),
      detectedTitle,
      metaSubject
    );

    const rawPagesText: Record<number, string> = {};
    for (const pr of pageResults) {
      if (pr.rawText && pr.rawText.trim()) {
        rawPagesText[pr.pageNumber] = pr.rawText;
      }
    }

    onProgress?.("Hoàn tất xử lý tài liệu cấu trúc!", 100, numPages, numPages);

    return {
      totalPages: numPages,
      processedPages: effectivePages.length || numPages,
      chapters,
      allBlocks,
      warnings: allWarnings,
      fullText,
      outlineAvailable: pdfOutline.length > 0,
      rawPagesText,
      conversionVersion: 2,
      coverDataUrl: coverDataUrl || undefined,
      detectedMetadata: {
        title: detectedTitle,
        author: detectedAuthor,
        category: detectedCategory,
        description: inferredMeta.summary,
      },
    };
  } finally {
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {}
    }
    try {
      await (pdfDoc as any)?.destroy?.();
    } catch {}
  }
}

/**
 * Phân tích bố cục một trang PDF:
 * - Nếu trang ít hơn 15 ký tự ở phần thân và là trang lót trống -> trả về blocks: [] (skip hoàn toàn)
 * - Nếu trang ít hơn 15 ký tự nhưng có hình minh họa / trang scan -> trả về Block kiểu 'image' với imageUrl Base64
 */
function analyzePageLayout(
  pageNumber: number,
  items: PDFItemRaw[],
  pageWidth: number,
  pageHeight: number,
  isScanned: boolean,
  isBlankPage: boolean = false,
  renderedImageUrl: string = ""
): PageAnalysisResult {
  const warnings: ConversionWarning[] = [];
  const detectedHeaders: string[] = [];
  const detectedFooters: string[] = [];

  const rawPageText = assembleTextFromItems(items);

  if (isScanned || items.length === 0) {
    // Nếu trang hoàn toàn trống hoặc không có hình ảnh -> lọc bỏ (skip) để không tạo trang rác
    if (isBlankPage || !renderedImageUrl) {
      return {
        pageNumber,
        items: [],
        pageWidth,
        pageHeight,
        detectedHeaders: [],
        detectedFooters: [],
        columns: [],
        blocks: [],
        isScanned: true,
        isSkippedBlank: true,
        warnings,
        rawText: "",
      };
    }

    // Nếu trang có hình ảnh minh họa / trang bìa / trang scan: tạo block ảnh trực tiếp
    const imageBlock: Block = {
      id: `blk-p${pageNumber}-img`,
      type: "image",
      text: "",
      rawText: rawPageText || "",
      imageUrl: renderedImageUrl,
      assetKey: renderedImageUrl,
      sourcePage: pageNumber,
      reviewStatus: "ok",
    };

    return {
      pageNumber,
      items: [],
      pageWidth,
      pageHeight,
      detectedHeaders: [],
      detectedFooters: [],
      columns: [],
      blocks: [imageBlock],
      isScanned: true,
      isSkippedBlank: false,
      renderedImageUrl,
      warnings,
      rawText: rawPageText,
    };
  }

  // 1. Nhận diện và loại trừ Header / Footer (chỉ lọc số trang chạy đơn thuần)
  const bodyItems: PDFItemRaw[] = [];
  const headerThreshold = pageHeight * 0.055;
  const footerThreshold = pageHeight * 0.945;

  for (const it of items) {
    const isHeaderZone = it.y <= headerThreshold;
    const isFooterZone = it.y >= footerThreshold;

    if (isHeaderZone || isFooterZone) {
      const trimmed = it.str.trim();
      const isStrictPageNumber = /^(?:trang\s*)?\d{1,5}(?:\s*[\/|\-]\s*\d{1,5})?$/i.test(trimmed);
      const isHeadingPattern =
        /^(Chương\s+[0-9IVXLCDM]+|Chapter\s+[0-9IVXLCDM]+|Phần\s+[0-9IVXLCDM]+|Hồi\s+[0-9IVXLCDM]+|Mục\s+lục|Lời\s+nói\s+đầu|Kết\s+luận|Lời\s+bạt)/i.test(
          trimmed
        );

      if (isStrictPageNumber && !isHeadingPattern) {
        if (isHeaderZone) detectedHeaders.push(trimmed);
        else detectedFooters.push(trimmed);
        continue;
      }
    }

    bodyItems.push(it);
  }

  // Kiểm tra lại độ dài văn bản sau khi lọc số trang: nếu dưới 15 ký tự thì kiểm tra ảnh hoặc lọc bỏ
  const remainingLength = bodyItems.reduce((acc, it) => acc + it.str.trim().length, 0);
  if (remainingLength < 15) {
    if (!isBlankPage && renderedImageUrl) {
      const imageBlock: Block = {
        id: `blk-p${pageNumber}-img`,
        type: "image",
        text: "",
        rawText: rawPageText || "",
        imageUrl: renderedImageUrl,
        assetKey: renderedImageUrl,
        sourcePage: pageNumber,
        reviewStatus: "ok",
      };
      return {
        pageNumber,
        items: bodyItems,
        pageWidth,
        pageHeight,
        detectedHeaders,
        detectedFooters,
        columns: [],
        blocks: [imageBlock],
        isScanned: true,
        isSkippedBlank: false,
        renderedImageUrl,
        warnings,
        rawText: rawPageText,
      };
    }

    return {
      pageNumber,
      items: bodyItems,
      pageWidth,
      pageHeight,
      detectedHeaders,
      detectedFooters,
      columns: [],
      blocks: [],
      isScanned: true,
      isSkippedBlank: true,
      warnings,
      rawText: "",
    };
  }

  // 2. Phát hiện tài liệu 2 cột (Multi-column detection)
  const columns = detectColumns(bodyItems, pageWidth);
  if (columns.length > 1) {
    warnings.push({
      pageNumber,
      type: "multi_column",
      message: `Phát hiện tài liệu 2 cột tại trang ${pageNumber}. Đã xử lý theo thứ tự đọc từng cột riêng biệt.`,
    });
  }

  // 3. Phân tích từng cột thành các khối nội dung (Blocks)
  const blocks: Block[] = [];
  let blockIndex = 1;

  for (const colItems of columns) {
    const lines = groupItemsIntoLines(colItems);
    if (lines.length === 0) continue;

    const fontSizes = lines.map((l) => l.fontSize).sort((a, b) => a - b);
    const medianFontSize = fontSizes[Math.floor(fontSizes.length / 2)] || 12;

    const colMinX = Math.min(...lines.map((l) => l.x));
    const colMaxX = Math.max(...lines.map((l) => l.x + l.width));
    const estimatedColWidth = Math.max(colMaxX - colMinX, 100);

    let currentParagraphLines: string[] = [];
    let currentBounds = { x: 0, y: 0, width: 0, height: 0 };
    let verseBuffer: string[] = [];

    const flushCurrentParagraph = () => {
      if (currentParagraphLines.length > 0) {
        const rawLines = currentParagraphLines.join("\n");
        const joinedText = currentParagraphLines.join(" ").trim();
        const processedText = normalizeVietnameseText(joinedText);
        if (processedText) {
          blocks.push({
            id: `blk-p${pageNumber}-${blockIndex++}`,
            type: "paragraph",
            text: processedText,
            rawText: rawLines,
            sourcePage: pageNumber,
            sourceBounds: { ...currentBounds },
            reviewStatus: "ok",
          });
        }
        currentParagraphLines = [];
      }
    };

    const flushVerse = () => {
      if (verseBuffer.length > 0) {
        const rawVerse = verseBuffer.join("\n");
        blocks.push({
          id: `blk-p${pageNumber}-${blockIndex++}`,
          type: "verse",
          text: normalizeVietnameseText(rawVerse),
          rawText: rawVerse,
          sourcePage: pageNumber,
          sourceBounds: { ...currentBounds },
          reviewStatus: "ok",
        });
        verseBuffer = [];
      }
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const nextLine = lines[i + 1];
      const prevLine = lines[i - 1];
      const cleanLineText = line.text.trim();

      // A. Nhận diện Tiêu đề (Heading)
      const isSignificantlyBigger = line.fontSize >= medianFontSize * 1.22;
      const isHeadingPattern =
        /^(Chương\s+[0-9IVXLCDM]+|CHƯƠN\s*G\s+[0-9IVXLCDM]+|Chapter\s+[0-9IVXLCDM]+|Phần\s+[0-9IVXLCDM]+|Hồi\s+[0-9IVXLCDM]+|Mục\s+lục|Lời\s+nói\s+đầu|Kết\s+luận|Lời\s+bạt)/i.test(
          cleanLineText
        );
      const isShortLine = cleanLineText.length <= 90;

      if ((isSignificantlyBigger && isShortLine) || isHeadingPattern) {
        flushCurrentParagraph();
        flushVerse();

        const level: 1 | 2 | 3 =
          isHeadingPattern || line.fontSize >= medianFontSize * 1.4 ? 1 : 2;
        blocks.push({
          id: `blk-p${pageNumber}-${blockIndex++}`,
          type: "heading",
          text: normalizeVietnameseText(cleanLineText),
          rawText: line.text,
          headingLevel: level,
          sourcePage: pageNumber,
          sourceBounds: { x: line.x, y: line.y, width: line.width, height: line.height },
          reviewStatus: "ok",
        });
        continue;
      }

      // Tiêu đề phụ (Subtitle): Dòng in hoa ngay sau tiêu đề chính
      const prevBlock = blocks[blocks.length - 1];
      const isDirectlyAfterHeading =
        prevBlock && prevBlock.type === "heading" && currentParagraphLines.length === 0;
      const isAllUpperLetters = (() => {
        const letters = cleanLineText.replace(/[^a-zA-Z\u00C0-\u1EF9]/g, "");
        return letters.length >= 4 && letters === letters.toUpperCase();
      })();

      if (isDirectlyAfterHeading && isAllUpperLetters && cleanLineText.length <= 110) {
        flushCurrentParagraph();
        flushVerse();
        blocks.push({
          id: `blk-p${pageNumber}-${blockIndex++}`,
          type: "heading",
          text: normalizeVietnameseText(cleanLineText),
          rawText: line.text,
          headingLevel: 2,
          sourcePage: pageNumber,
          sourceBounds: { x: line.x, y: line.y, width: line.width, height: line.height },
          reviewStatus: "ok",
        });
        continue;
      }

      // B. Nhận diện Lời thoại / Danh sách (Dialogue / List)
      const isDialogueLine = /^[-—–]\s+/.test(cleanLineText);
      if (isDialogueLine) {
        flushCurrentParagraph();
        flushVerse();
        currentParagraphLines.push(cleanLineText);

        const isNextLineDialogue = nextLine && /^[-—–]\s+/.test(nextLine.text.trim());
        const isEndOfDialog = /[.!?:"”»)]\s*$/.test(cleanLineText);
        if (isNextLineDialogue || isEndOfDialog) {
          flushCurrentParagraph();
        }
        continue;
      }

      const isListBullet = /^([•*+]|\d+[\.\)]|[a-zA-Z][\.\)])\s+/.test(cleanLineText);
      if (isListBullet) {
        flushCurrentParagraph();
        flushVerse();
        blocks.push({
          id: `blk-p${pageNumber}-${blockIndex++}`,
          type: "list",
          text: normalizeVietnameseText(cleanLineText),
          rawText: line.text,
          sourcePage: pageNumber,
          sourceBounds: { x: line.x, y: line.y, width: line.width, height: line.height },
          reviewStatus: "ok",
        });
        continue;
      }

      // C. Nhận diện Thơ (Verse)
      const isShortVerseCandidate =
        cleanLineText.length <= 58 &&
        !cleanLineText.endsWith(".") &&
        ((nextLine && nextLine.text.trim().length <= 58) ||
          (prevLine && prevLine.text.trim().length <= 58));

      if (isShortVerseCandidate) {
        flushCurrentParagraph();
        verseBuffer.push(cleanLineText);
        continue;
      } else if (verseBuffer.length > 0) {
        flushVerse();
      }

      // D. Đoạn văn xuôi thông thường (Paragraph)
      if (currentParagraphLines.length === 0) {
        currentBounds = { x: line.x, y: line.y, width: line.width, height: line.height };
      } else {
        currentBounds.width = Math.max(currentBounds.width, line.width);
        currentBounds.height += line.height;
      }

      const lastLine = currentParagraphLines[currentParagraphLines.length - 1];

      if (lastLine && lastLine.endsWith("-") && /^[a-zA-Z\u00C0-\u1EF9]/.test(cleanLineText)) {
        const combined = (
          lastLine.slice(0, -1).split(/\s+/).pop() + cleanLineText.split(/\s+/)[0]
        ).toLowerCase();
        const isSingleSyllable =
          /^(nghiêng|nghiệp|nguyện|nguyên|truyện|truyền|chuyện|khuyên|nghiên|nguyễn|trường|phương|thương|chương)$/i.test(
            combined
          );
        if (isSingleSyllable) {
          currentParagraphLines[currentParagraphLines.length - 1] =
            lastLine.slice(0, -1) + cleanLineText;
        } else {
          currentParagraphLines[currentParagraphLines.length - 1] =
            lastLine.slice(0, -1) + " " + cleanLineText;
        }
      } else {
        currentParagraphLines.push(cleanLineText);
      }

      const isEndOfSentence = /[.!?:"”»)]\s*$/.test(cleanLineText);
      const isShortLastLine = line.width < estimatedColWidth * 0.82;
      const isNextLineIndented = nextLine && nextLine.x > colMinX + line.fontSize * 0.75;
      const isNextLineDialogue = nextLine && /^[-—–]\s+/.test(nextLine.text.trim());
      const isBigGapToNext = nextLine
        ? nextLine.y - (line.y + line.height) > line.height * 0.4
        : true;

      if (
        isNextLineDialogue ||
        (isEndOfSentence && (isShortLastLine || isNextLineIndented || isBigGapToNext))
      ) {
        flushCurrentParagraph();
      }
    }

    flushCurrentParagraph();
    flushVerse();
  }

  return {
    pageNumber,
    items,
    pageWidth,
    pageHeight,
    detectedHeaders,
    detectedFooters,
    columns,
    blocks,
    isScanned: false,
    warnings,
    rawText: rawPageText,
  };
}

function detectColumns(items: PDFItemRaw[], pageWidth: number): PDFItemRaw[][] {
  if (items.length < 30) return [items];

  const sorted = [...items].sort((a, b) => a.y - b.y);
  const preliminaryLines: { y: number; minX: number; maxX: number; width: number }[] = [];

  for (const item of sorted) {
    let matched: (typeof preliminaryLines)[0] | null = null;
    const tol = Math.max(4.0, item.fontSize * 0.52);
    for (const l of preliminaryLines) {
      if (Math.abs(l.y - item.y) <= tol) {
        matched = l;
        break;
      }
    }
    const itemRight = item.x + (item.width > 0 ? item.width : item.fontSize * 0.5);
    if (matched) {
      matched.minX = Math.min(matched.minX, item.x);
      matched.maxX = Math.max(matched.maxX, itemRight);
      matched.width = matched.maxX - matched.minX;
    } else {
      preliminaryLines.push({
        y: item.y,
        minX: item.x,
        maxX: itemRight,
        width: itemRight - item.x,
      });
    }
  }

  if (preliminaryLines.length < 8) return [items];

  const wideLines = preliminaryLines.filter((l) => l.width > pageWidth * 0.45);
  if (wideLines.length >= Math.max(2, preliminaryLines.length * 0.1)) {
    return [items];
  }

  const midLeft = pageWidth * 0.35;
  const midRight = pageWidth * 0.65;
  const linesCrossingCenter = preliminaryLines.filter(
    (l) => l.minX < midLeft && l.maxX > midRight
  );
  if (linesCrossingCenter.length > 0) {
    return [items];
  }

  let gutterStart = -1;
  let gutterEnd = -1;
  const step = 4;
  for (let gx = midLeft; gx <= midRight - 15; gx += step) {
    const hasItemsInStrip = items.some((it) => {
      const itRight = it.x + (it.width > 0 ? it.width : it.fontSize * 0.5);
      return it.x < gx + 15 && itRight > gx;
    });
    if (!hasItemsInStrip) {
      gutterStart = gx;
      gutterEnd = gx + 15;
      break;
    }
  }

  if (gutterStart > 0 && gutterEnd > gutterStart) {
    const gutterMid = (gutterStart + gutterEnd) / 2;
    const leftItems = items.filter((it) => it.x + it.width <= gutterMid);
    const rightItems = items.filter((it) => it.x >= gutterMid);

    if (
      leftItems.length >= 15 &&
      rightItems.length >= 15 &&
      leftItems.length + rightItems.length >= items.length * 0.9
    ) {
      return [leftItems, rightItems];
    }
  }

  return [items];
}

interface TextLine {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
}

export function groupItemsIntoLines(items: PDFItemRaw[]): TextLine[] {
  if (items.length === 0) return [];

  const sorted = [...items].sort((a, b) => a.y - b.y);
  const linesMap: { y: number; height: number; fontSize: number; items: PDFItemRaw[] }[] = [];

  for (const item of sorted) {
    if (!item.str && item.str !== " ") continue;

    const isCombining = /^[\u0300-\u036F\u0323\u0309\u0303\u0306\u031B]/.test(item.str);
    let matchedLine: (typeof linesMap)[0] | null = null;
    let minDistance = Infinity;

    const baseTolerance = Math.max(3.0, item.fontSize * 0.45);
    const tolerance = isCombining ? Math.max(baseTolerance, item.fontSize * 0.75) : baseTolerance;

    for (const line of linesMap) {
      const dist = Math.abs(line.y - item.y);
      if (dist <= tolerance && dist < minDistance) {
        minDistance = dist;
        matchedLine = line;
      }
    }

    if (matchedLine) {
      matchedLine.items.push(item);
      matchedLine.height = Math.max(matchedLine.height, item.height);
      matchedLine.fontSize = Math.max(matchedLine.fontSize, item.fontSize);
    } else {
      linesMap.push({
        y: item.y,
        height: item.height,
        fontSize: item.fontSize,
        items: [item],
      });
    }
  }

  linesMap.sort((a, b) => a.y - b.y);

  const textLines: TextLine[] = [];

  for (const l of linesMap) {
    l.items.sort((a, b) => a.x - b.x);

    let lineText = "";
    let lastRight = -1;
    let minX = Infinity;
    let maxX = -Infinity;
    let maxFontSize = 0;

    for (let idx = 0; idx < l.items.length; idx++) {
      const it = l.items[idx];
      minX = Math.min(minX, it.x);
      maxFontSize = Math.max(maxFontSize, it.fontSize);

      const effectiveWidth =
        it.width > 0 ? it.width : Math.max(it.str.length * it.fontSize * 0.5, 1);
      maxX = Math.max(maxX, it.x + effectiveWidth);

      const isCombiningMark = /^[\u0300-\u036F\u0323\u0309\u0303\u0306\u031B]/.test(it.str);
      const isPunctuation = /^[.,:;!?%)\]”’»]/.test(it.str);
      const prevEndsWithOpening = /[\(\[\{"“‘«]$/.test(lineText);
      const alreadyHasSpace = lineText.endsWith(" ") || it.str.startsWith(" ");

      if (
        lastRight >= 0 &&
        !isCombiningMark &&
        !isPunctuation &&
        !prevEndsWithOpening &&
        !alreadyHasSpace
      ) {
        const gap = it.x - lastRight;
        const spaceThreshold = Math.max(1.4, it.fontSize * 0.23);

        if (gap >= spaceThreshold) {
          lineText += " ";
        }
      }

      lineText += it.str;
      lastRight = it.x + effectiveWidth;
    }

    lineText = lineText.replace(
      /([a-zA-Z\u00C0-\u024F\u1EA0-\u1EF9])[\t ]+([\u0300-\u036F\u0323\u0309\u0303\u0306\u031B])/g,
      "$1$2"
    );

    lineText = lineText.normalize("NFC");

    const trimmed = lineText.trim();
    if (trimmed.length > 0) {
      textLines.push({
        text: trimmed,
        x: minX === Infinity ? 0 : minX,
        y: l.y,
        width: Math.max(maxX - minX, 10),
        height: l.height,
        fontSize: maxFontSize,
      });
    }
  }

  return textLines;
}

export function assembleTextFromItems(items: PDFItemRaw[]): string {
  const lines = groupItemsIntoLines(items);
  return lines.map((l) => l.text).join("\n");
}

export function extractCleanPageText(textContent: any, viewport?: any): string {
  if (!textContent || !textContent.items || textContent.items.length === 0) {
    return "";
  }

  const items: PDFItemRaw[] = [];
  const vp = viewport || {
    convertToViewportPoint: (x: number, y: number) => [x, y],
    scale: 1.0,
  };

  for (const rawItem of textContent.items) {
    if (!rawItem || typeof rawItem.str !== "string") continue;
    const str = rawItem.str;
    if (!str && str !== " ") continue;

    const transform = rawItem.transform || [1, 0, 0, 1, 0, 0];
    const [vpX, vpY] = vp.convertToViewportPoint
      ? vp.convertToViewportPoint(transform[4], transform[5])
      : [transform[4], transform[5]];
    const fontHeight = Math.max(Math.hypot(transform[2], transform[3]) || rawItem.height || 11, 6);
    const fontWidth = rawItem.width || 0;

    items.push({
      str,
      x: Math.round(vpX * 10) / 10,
      y: Math.round(vpY * 10) / 10,
      width: Math.round(fontWidth * 10) / 10,
      height: Math.round(fontHeight * 10) / 10,
      fontSize: fontHeight,
      fontName: rawItem.fontName,
      transform,
      hasEOL: rawItem.hasEOL,
    });
  }

  return assembleTextFromItems(items);
}

function reconcileCrossPageParagraphs(pages: PageAnalysisResult[]): void {
  for (let i = 0; i < pages.length - 1; i++) {
    const currPage = pages[i];
    const nextPage = pages[i + 1];

    if (currPage.blocks.length === 0 || nextPage.blocks.length === 0) continue;

    const lastBlock = currPage.blocks[currPage.blocks.length - 1];
    const firstBlock = nextPage.blocks[0];

    if (lastBlock.type === "paragraph" && firstBlock.type === "paragraph") {
      const lastText = (lastBlock.text || "").trim();
      const firstText = (firstBlock.text || "").trim();

      const endsWithoutPunctuation = lastText.length > 0 && !/[.!?:"”»]$/.test(lastText);
      const startsWithLowercaseOrContinuation =
        firstText.length > 0 && (/^[a-zà-ỹ]/.test(firstText) || lastText.endsWith("-"));

      if (endsWithoutPunctuation || startsWithLowercaseOrContinuation) {
        let joinedText = "";
        if (lastText.endsWith("-") && /^[a-zA-Z\u00C0-\u1EF9]/.test(firstText)) {
          const combined = (
            lastText.slice(0, -1).split(/\s+/).pop() + firstText.split(/\s+/)[0]
          ).toLowerCase();
          const isSingleSyllable =
            /^(nghiêng|nghiệp|nguyện|nguyên|truyện|truyền|chuyện|khuyên|nghiên|nguyễn|trường|phương|thương|chương)$/i.test(
              combined
            );
          if (isSingleSyllable) {
            joinedText = lastText.slice(0, -1) + firstText;
          } else {
            joinedText = lastText.slice(0, -1) + " " + firstText;
          }
        } else {
          joinedText = lastText + " " + firstText;
        }

        lastBlock.text = joinedText;
        lastBlock.reviewStatus = "ok";
        nextPage.blocks.shift();
      }
    }
  }
}

function groupBlocksIntoChapters(
  pages: PageAnalysisResult[],
  _outline: any[],
  docTitleHint: string,
  fallbackCoverDataUrl?: string
): { chapters: Chapter[]; allBlocks: Block[] } {
  const allBlocks: Block[] = [];
  for (const p of pages) {
    allBlocks.push(...p.blocks);
  }

  if (allBlocks.length === 0) {
    const fallbackBlocks: Block[] = fallbackCoverDataUrl
      ? [
          {
            id: "blk-cover-1",
            type: "image",
            text: "",
            imageUrl: fallbackCoverDataUrl,
            assetKey: fallbackCoverDataUrl,
            sourcePage: 1,
            reviewStatus: "ok",
          },
        ]
      : [];
    const emptyChapter: Chapter = {
      id: "ch-1",
      title: docTitleHint || "Toàn văn tác phẩm",
      blocks: fallbackBlocks,
      sourcePageStart: 1,
      sourcePageEnd: 1,
    };
    return { chapters: [emptyChapter], allBlocks: emptyChapter.blocks };
  }

  const headingIndices: number[] = [];
  for (let idx = 0; idx < allBlocks.length; idx++) {
    const b = allBlocks[idx];
    if (b.type === "heading") {
      const isMajorChapterPattern =
        /^(Chương\s+[0-9IVXLCDM]+|CHƯƠN\s*G\s+[0-9IVXLCDM]+|Chapter\s+[0-9IVXLCDM]+|Phần\s+[0-9IVXLCDM]+|Hồi\s+[0-9IVXLCDM]+|Mục\s+lục|Lời\s+nói\s+đầu|Kết\s+luận|Lời\s+bạt)/i.test(
          (b.text || "").trim()
        );
      if (b.headingLevel === 1 || isMajorChapterPattern) {
        headingIndices.push(idx);
      }
    }
  }

  if (headingIndices.length === 0) {
    for (let idx = 0; idx < allBlocks.length; idx++) {
      if (allBlocks[idx].type === "heading") {
        headingIndices.push(idx);
      }
    }
  }

  if (headingIndices.length > 0) {
    const chapters: Chapter[] = [];

    if (headingIndices[0] > 0) {
      const prologueBlocks = allBlocks.slice(0, headingIndices[0]);
      const hasPrologueContent = prologueBlocks.some(
        (b) => (b.text && b.text.trim().length >= 15) || b.type === "image"
      );
      if (hasPrologueContent) {
        chapters.push({
          id: `ch-prologue`,
          title: "Lời mở đầu & Thông tin tác phẩm",
          blocks: prologueBlocks,
          sourcePageStart: prologueBlocks[0].sourcePage || 1,
          sourcePageEnd: prologueBlocks[prologueBlocks.length - 1].sourcePage || 1,
        });
      }
    }

    for (let h = 0; h < headingIndices.length; h++) {
      const startIdx = headingIndices[h];
      const endIdx = h < headingIndices.length - 1 ? headingIndices[h + 1] : allBlocks.length;
      const chapterBlocks = allBlocks.slice(startIdx, endIdx);
      const headingBlock = allBlocks[startIdx];
      let title = headingBlock.text || `Chương ${h + 1}`;

      const nextBlock = chapterBlocks[1];
      if (
        nextBlock &&
        nextBlock.type === "heading" &&
        nextBlock.headingLevel === 2 &&
        nextBlock.text
      ) {
        title = `${title} - ${nextBlock.text}`;
      }

      chapters.push({
        id: `ch-${h + 1}`,
        title: normalizeVietnameseText(title),
        blocks: chapterBlocks,
        sourcePageStart: chapterBlocks[0].sourcePage || 1,
        sourcePageEnd: chapterBlocks[chapterBlocks.length - 1].sourcePage || 1,
      });
    }

    return { chapters, allBlocks };
  }

  const totalPages = pages.length;
  if (totalPages <= 6) {
    const singleChapter: Chapter = {
      id: "ch-1",
      title: docTitleHint || "Toàn văn tác phẩm",
      blocks: allBlocks,
      sourcePageStart: pages[0]?.pageNumber || 1,
      sourcePageEnd: pages[totalPages - 1]?.pageNumber || totalPages,
    };
    return { chapters: [singleChapter], allBlocks };
  }

  const PAGES_PER_SECTION = 5;
  const chapters: Chapter[] = [];
  let currentChBlocks: Block[] = [];
  let sectionIndex = 1;
  let sectionStartPage = pages[0]?.pageNumber || 1;

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    const page = pages[pIdx];
    currentChBlocks.push(...page.blocks);

    const isLastPage = pIdx === pages.length - 1;
    const isSectionBoundary = (pIdx + 1) % PAGES_PER_SECTION === 0;

    if (isSectionBoundary || isLastPage) {
      if (currentChBlocks.length > 0) {
        chapters.push({
          id: `ch-${sectionIndex}`,
          title: `Phần ${sectionIndex}: Trang ${sectionStartPage} - ${page.pageNumber}`,
          blocks: [...currentChBlocks],
          sourcePageStart: sectionStartPage,
          sourcePageEnd: page.pageNumber,
        });
        sectionIndex++;
      }
      currentChBlocks = [];
      sectionStartPage = pages[pIdx + 1]?.pageNumber || page.pageNumber + 1;
    }
  }

  return { chapters, allBlocks };
}

export interface PageDiagnosticData {
  pageNumber: number;
  pageImageUrl: string;
  pageImageBase64: string;
  rawText: string;
  rawItems: Array<{
    str: string;
    x: number;
    y: number;
    width: number;
    height: number;
    fontSize: number;
  }>;
  processedText: string;
  blocks: Block[];
  isScanned: boolean;
  engineMetadata: {
    engine: string;
    cMapUrl: string;
    pageWidth: number;
    pageHeight: number;
    itemCount: number;
    hasTextLayer: boolean;
  };
}

export async function inspectSinglePdfPageDiagnostic(
  input: Blob | File | ArrayBuffer,
  pageNumber: number
): Promise<PageDiagnosticData> {
  const pdfjsLib = await loadPdfJsLib();
  let objectUrl: string | null = null;
  let pdfDoc: pdfjsLibTypes.PDFDocumentProxy | null = null;

  try {
    if (typeof Blob !== "undefined" && input instanceof Blob) {
      objectUrl = URL.createObjectURL(input);
      pdfDoc = await loadPdfDocumentWithWorkerFallback(() => ({
        url: objectUrl!,
      }));
    } else {
      const buffer = input as ArrayBuffer;
      pdfDoc = await loadPdfDocumentWithWorkerFallback(() => ({
        data: new Uint8Array(buffer.slice(0)),
      }));
    }

    const safePageNum = Math.max(1, Math.min(pageNumber, pdfDoc.numPages));
    const page = await pdfDoc.getPage(safePageNum);

    try {
      const viewport = page.getViewport({ scale: 1.5 });

      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Không thể khởi tạo Canvas 2D context");

      const renderTask = page.render({
        canvasContext: ctx,
        viewport,
      } as any);
      await renderTask.promise;

      const pageImageUrl = canvas.toDataURL("image/jpeg", 0.85);
      const pageImageBase64 = pageImageUrl.split(",")[1] || "";
      canvas.width = 1;
      canvas.height = 1;

      const textViewport = page.getViewport({ scale: 1.0 });
      const textContent = await page.getTextContent({ disableNormalization: false });
      const items: PDFItemRaw[] = [];

      for (const rawItem of textContent.items) {
        if (!rawItem || typeof (rawItem as any).str !== "string") continue;
        const str = (rawItem as any).str;
        if (!str && str !== " ") continue;

        const transform = (rawItem as any).transform || [1, 0, 0, 1, 0, 0];
        const [vpX, vpY] = textViewport.convertToViewportPoint(transform[4], transform[5]);
        const fontHeight = Math.max(
          Math.hypot(transform[2], transform[3]) || (rawItem as any).height || 11,
          6
        );
        const fontWidth = (rawItem as any).width || 0;

        items.push({
          str,
          x: Math.round(vpX * 10) / 10,
          y: Math.round(vpY * 10) / 10,
          width: Math.round(fontWidth * 10) / 10,
          height: Math.round(fontHeight * 10) / 10,
          fontSize: fontHeight,
          fontName: (rawItem as any).fontName,
          transform,
          hasEOL: (rawItem as any).hasEOL,
        });
      }

      const bodyItemsPreview = items.filter(
        (it) => !(it.y <= textViewport.height * 0.055 || it.y >= textViewport.height * 0.945)
      );
      const meaningfulLength = bodyItemsPreview.reduce(
        (acc, it) => acc + it.str.trim().length,
        0
      );
      const isScanned = bodyItemsPreview.length === 0 || meaningfulLength < 15;

      const analysis = analyzePageLayout(
        safePageNum,
        items,
        textViewport.width,
        textViewport.height,
        isScanned,
        false,
        pageImageUrl
      );
      const processedText = analysis.blocks
        .map((b) => b.text || "")
        .filter(Boolean)
        .join("\n\n");

      const ver = pdfjsLib.version || "4.4.168";

      return {
        pageNumber: safePageNum,
        pageImageUrl,
        pageImageBase64,
        rawText: analysis.rawText,
        rawItems: items.map((it) => ({
          str: it.str,
          x: it.x,
          y: it.y,
          width: it.width,
          height: it.height,
          fontSize: it.fontSize,
        })),
        processedText,
        blocks: analysis.blocks,
        isScanned,
        engineMetadata: {
          engine: `PDF.js v${ver} Web Worker`,
          cMapUrl: `https://unpkg.com/pdfjs-dist@${ver}/cmaps/`,
          pageWidth: Math.round(textViewport.width),
          pageHeight: Math.round(textViewport.height),
          itemCount: items.length,
          hasTextLayer: !isScanned && items.length > 0,
        },
      };
    } finally {
      try {
        page.cleanup();
      } catch {}
    }
  } finally {
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {}
    }
    try {
      await (pdfDoc as any)?.destroy?.();
    } catch {}
  }
}
