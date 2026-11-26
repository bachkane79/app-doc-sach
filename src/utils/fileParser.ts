import type * as pdfjsLib from "pdfjs-dist";
import { Book, BookPage } from "../types";
import { normalizeVietnameseText } from "./vietnameseTypography";
import {
  savePdfBlobToIndexedDB,
  uploadPdfBlobToServer,
} from "./bookStorage";
import {
  extractStructuredPdf,
  StructuredExtractionResult,
  loadPdfDocumentWithWorkerFallback,
  configurePdfJsWorker,
  cleanAndSplitPdfFilename,
  inferBookCategoryFromText,
} from "./pdfExtractor";

// Clean neutral document placeholder cover (dự phòng khi không thể render canvas)
export const NEUTRAL_DOCUMENT_COVER =
  "https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?auto=format&fit=crop&q=80&w=800";

export interface ParseProgressCallback {
  (stage: string, progress?: number, current?: number, total?: number): void;
}

export interface PreparedPdfResult {
  book: Book;
  structuredResult: StructuredExtractionResult;
}

/**
 * Kiểm tra tính hợp lệ và cấu trúc của tệp PDF bằng thư viện PDF.js
 */
export async function validateAndInspectPdf(
  file: File,
  onProgress?: ParseProgressCallback
): Promise<{
  numPages: number;
  isScannedInitialGuess: boolean;
}> {
  onProgress?.("Đang tự động nhận diện thông tin sách & trích xuất trang...", 10);
  configurePdfJsWorker(0);

  if (!file || file.size < 32) {
    throw new Error("Tệp rỗng hoặc kích thước quá nhỏ, không thể là tệp PDF hợp lệ.");
  }

  // 1. Kiểm tra magic bytes %PDF- an toàn bằng slice nhỏ
  const headerSlice = await file.slice(0, 8).arrayBuffer();
  if (headerSlice.byteLength < 5) {
    throw new Error("Tệp rỗng hoặc kích thước quá nhỏ, không thể là tệp PDF hợp lệ.");
  }

  const headerBytes = new Uint8Array(headerSlice);
  const isPdfHeader =
    headerBytes[0] === 0x25 && // %
    headerBytes[1] === 0x50 && // P
    headerBytes[2] === 0x44 && // D
    headerBytes[3] === 0x46 && // F
    headerBytes[4] === 0x2d; // -

  if (!isPdfHeader) {
    throw new Error(
      "Tệp không đúng cấu trúc PDF hợp lệ (thiếu chữ ký %PDF- ở phần đầu tệp)."
    );
  }

  onProgress?.("Đang kiểm tra cấu trúc trang và đọc Metadata tài liệu...", 25);

  const objectUrl = URL.createObjectURL(file);
  let pdfDoc: pdfjsLib.PDFDocumentProxy;
  try {
    pdfDoc = await loadPdfDocumentWithWorkerFallback(() => ({
      url: objectUrl,
    }));
  } catch (err: any) {
    console.error("PDF.js loading error:", err);
    if (err?.name === "PasswordException" || /password/i.test(err?.message || "")) {
      throw new Error(
        "Tệp PDF được bảo vệ bằng mật khẩu. Vui lòng gỡ mật khẩu trước khi tải lên hoặc cung cấp bản không khóa."
      );
    }
    if (
      err?.name === "InvalidPDFException" ||
      /corrupted|format|invalid/i.test(err?.message || "")
    ) {
      throw new Error(
        "Tệp PDF bị hỏng hoặc cấu trúc dữ liệu không hợp lệ. Vui lòng kiểm tra lại tệp nguồn."
      );
    }
    throw new Error(`Không thể khởi tạo tài liệu PDF: ${err?.message || "Lỗi không xác định"}`);
  } finally {
    try {
      URL.revokeObjectURL(objectUrl);
    } catch {}
  }

  const numPages = pdfDoc.numPages;
  if (!numPages || numPages < 1) {
    throw new Error("Tệp PDF hợp lệ nhưng không tìm thấy trang nào bên trong.");
  }

  onProgress?.(`Đã xác thực ${numPages} trang PDF nguyên bản...`, 50);

  let isScannedInitialGuess = false;
  try {
    const page1 = await pdfDoc.getPage(1);
    const textContent = await page1.getTextContent();
    const hasText = textContent.items.some(
      (item: any) => item.str && item.str.trim().length > 0
    );
    isScannedInitialGuess = !hasText;
  } catch {
    isScannedInitialGuess = true;
  }

  return {
    numPages,
    isScannedInitialGuess,
  };
}

/**
 * Phân tích và chuyển đổi PDF sang dạng cấu trúc trước khi lưu:
 * - Tự động điền Tên sách, Tác giả, Thể loại từ Metadata + Tên file + 2 trang đầu
 * - Tự động gán ảnh bìa render từ Trang 1 (Base64 JPEG)
 * - Lọc bỏ các trang trống (< 15 ký tự) và giữ nguyên trang ảnh đối với trang minh họa/scan
 */
export async function analyzeAndPreparePdfBook(
  file: File,
  metadata: {
    title?: string;
    author?: string;
    category?: string;
    coverUrl?: string;
    description?: string;
  },
  onProgress?: ParseProgressCallback
): Promise<PreparedPdfResult> {
  const { title: parsedFileTitle, author: parsedFileAuthor } = cleanAndSplitPdfFilename(
    file.name
  );
  const initialTitleHint = metadata.title?.trim() || parsedFileTitle || "Tác phẩm PDF";
  const bookId = `pdf-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

  // 1. Kiểm tra cấu trúc tệp PDF
  const { numPages } = await validateAndInspectPdf(file, onProgress);

  onProgress?.(
    "Đang lưu trữ tệp PDF nguyên bản vào bộ nhớ an toàn (IndexedDB)...",
    20,
    0,
    numPages
  );

  // 2. Lưu trực tiếp file Blob vào IndexedDB
  await savePdfBlobToIndexedDB(bookId, file, {
    fileName: file.name,
    fileSize: file.size,
    mimeType: "application/pdf",
  });

  // 3. Đồng bộ tệp lên máy chủ không chặn
  uploadPdfBlobToServer(bookId, file, file.name).catch((err) => {
    console.warn("Đồng bộ PDF lên máy chủ (đã lưu an toàn trong IndexedDB):", err);
  });

  // 4. Trích xuất cấu trúc văn bản chi tiết + Metadata + Ảnh bìa Trang 1
  const structuredResult = await extractStructuredPdf(
    file,
    normalizeVietnameseText(initialTitleHint),
    (stage, pct, cur, tot) => {
      onProgress?.(stage, 20 + Math.round((pct / 100) * 75), cur, tot);
    }
  );

  const detected = structuredResult.detectedMetadata;
  const finalTitle = normalizeVietnameseText(
    metadata.title?.trim() || detected?.title || parsedFileTitle || "Tác phẩm PDF"
  );
  const finalAuthor = normalizeVietnameseText(
    metadata.author?.trim() ||
      parsedFileAuthor ||
      detected?.author ||
      "Tác giả khuyết danh"
  );
  const finalCategory =
    metadata.category?.trim() && metadata.category.trim() !== "Tài liệu PDF"
      ? metadata.category.trim()
      : detected?.category ||
        inferBookCategoryFromText(structuredResult.fullText.slice(0, 3000), finalTitle);

  const finalCoverUrl =
    metadata.coverUrl?.trim() ||
    structuredResult.coverDataUrl ||
    NEUTRAL_DOCUMENT_COVER;

  // 5. Tạo các trang BookPage[] (lọc bỏ trang trống, bảo toàn ảnh trang minh họa/scan)
  const rawPages: BookPage[] = structuredResult.chapters
    .map((ch, idx) => {
      const chapterContent = ch.blocks
        .filter((b) => b.type !== "image" && b.text && b.text.trim().length > 0)
        .map((b) => b.text!.trim())
        .join("\n\n");

      const pageImages = ch.blocks
        .filter((b) => b.type === "image" && (b.imageUrl || b.assetKey))
        .map((b) => (b.imageUrl || b.assetKey)!);

      return {
        pageNumber: idx + 1,
        chapterTitle: ch.title,
        content: chapterContent,
        imageUrl: pageImages[0],
        pageImages: pageImages.length > 0 ? pageImages : undefined,
      };
    })
    .filter((p) => p.content.trim().length >= 15 || (p.pageImages && p.pageImages.length > 0));

  const pages: BookPage[] =
    rawPages.length > 0
      ? rawPages.map((p, idx) => ({ ...p, pageNumber: idx + 1 }))
      : [
          {
            pageNumber: 1,
            chapterTitle: finalTitle,
            content: structuredResult.fullText.trim(),
            imageUrl: structuredResult.coverDataUrl || undefined,
            pageImages: structuredResult.coverDataUrl
              ? [structuredResult.coverDataUrl]
              : undefined,
          },
        ];

  const totalWords = structuredResult.allBlocks.reduce(
    (sum, b) => sum + (b.text ? b.text.split(/\s+/).filter(Boolean).length : 0),
    0
  );

  onProgress?.("Hoàn tất nhận diện thông tin sách & trích xuất trang!", 100, numPages, numPages);

  const isMostlyScanned =
    totalWords < Math.max(25, numPages * 15) &&
    pages.every((p) => p.content.trim().length < 30);

  const finalDescription =
    metadata.description?.trim() ||
    detected?.description ||
    (isMostlyScanned
      ? `Tác phẩm "${finalTitle}" của ${finalAuthor} (${numPages} trang minh họa / bản in gốc).`
      : `Sách điện tử chuyển đổi từ tệp PDF "${file.name}" (${(file.size / 1024).toFixed(
          1
        )} KB) gồm ${pages.length} phần đọc (${totalWords.toLocaleString(
          "vi-VN"
        )} từ).`);

  const pdfBook: Book = {
    id: bookId,
    title: finalTitle,
    author: finalAuthor,
    category: finalCategory,
    coverUrl: finalCoverUrl,
    description: finalDescription,
    totalPages: pages.length > 0 ? pages.length : numPages,
    currentPage: 1,
    progressPercentage: 0,
    fileType: "pdf",
    sourceType: "uploaded_pdf",
    readerMode: isMostlyScanned ? "original_pdf" : "text",
    originalFileKey: bookId,
    originalFileName: file.name,
    mimeType: "application/pdf",
    fileSize: file.size,
    pageCount: numPages,
    uploadedAt: new Date().toISOString(),
    lastReadAt: "Vừa tải lên",
    contentKind: "full_text",
    contentOrigin: "source_file",
    importStatus: "imported",
    completeness: "verified_full",
    status: "approved",
    isVerified: true,
    isVerifiedAuthentic: true,
    isPublic: true,
    conversionVersion: 2,
    chapters: structuredResult.chapters,
    conversionWarnings: structuredResult.warnings,
    extractedText: structuredResult.fullText,
    content: structuredResult.fullText,
    fullText: structuredResult.fullText,
    totalWords,
    pages,
  };

  try {
    if (file.size <= 15 * 1024 * 1024) {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          resolve(typeof reader.result === "string" ? reader.result : "");
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      if (dataUrl) {
        pdfBook.pdfDataUrl = dataUrl;
        pdfBook.pdfUrl = dataUrl;
      }
    }
    const { saveBookToIndexedDB } = await import("./bookStorage");
    await saveBookToIndexedDB(pdfBook);
  } catch (e) {
    console.warn("Không thể lưu sớm pdfBook vào IndexedDB:", e);
  }

  return {
    book: pdfBook,
    structuredResult,
  };
}

/**
 * Chuyển đổi lại cuốn sách từ tệp PDF gốc lưu trữ trong IndexedDB hoặc Máy chủ (Pipeline Reflow v2)
 */
export async function reconvertPdfBookFromOriginal(
  book: Book,
  onProgress?: ParseProgressCallback
): Promise<Book> {
  const fileKey = book.originalFileKey || book.id;
  onProgress?.("Đang nạp lại tệp PDF nguyên bản từ kho lưu trữ...", 10);

  const { getPdfBlobWithFallback, persistBookBothLayers } = await import("./bookStorage");
  const blob = await getPdfBlobWithFallback(fileKey);

  if (!blob || blob.size === 0) {
    throw new Error(
      `Không tìm thấy tệp PDF gốc của "${book.title}" trong bộ nhớ cục bộ hoặc máy chủ. Vui lòng tải lại tệp PDF này để thực hiện chuyển đổi mới.`
    );
  }

  onProgress?.(
    "Đang tự động nhận diện thông tin sách & trích xuất trang...",
    30
  );

  const structuredResult = await extractStructuredPdf(
    blob,
    book.title,
    (stage, pct, cur, tot) => {
      onProgress?.(stage, 30 + Math.round((pct / 100) * 60), cur, tot);
    }
  );

  const newPages: BookPage[] = structuredResult.chapters
    .map((ch, idx) => {
      const chapterContent = ch.blocks
        .filter((b) => b.type !== "image" && b.text && b.text.trim().length > 0)
        .map((b) => b.text!.trim())
        .join("\n\n");
      const pageImages = ch.blocks
        .filter((b) => b.type === "image" && (b.imageUrl || b.assetKey))
        .map((b) => (b.imageUrl || b.assetKey)!);

      return {
        pageNumber: idx + 1,
        chapterTitle: ch.title,
        content: chapterContent,
        imageUrl: pageImages[0],
        pageImages: pageImages.length > 0 ? pageImages : undefined,
      };
    })
    .filter((p) => p.content.trim().length >= 15 || (p.pageImages && p.pageImages.length > 0))
    .map((p, idx) => ({ ...p, pageNumber: idx + 1 }));

  const totalWords = structuredResult.allBlocks.reduce(
    (sum, b) => sum + (b.text ? b.text.split(/\s+/).filter(Boolean).length : 0),
    0
  );

  const prevVersion = book.conversionVersion || 1;
  const historyEntry = {
    version: prevVersion,
    createdAt: new Date().toISOString(),
    summary: `Phiên bản chuyển đổi v${prevVersion} (${
      book.chapters?.length || book.pages.length
    } phần)`,
    chapters: book.chapters || [],
  };

  const newTotalPages = Math.max(newPages.length, 1);
  const safeCurrentPage = Math.min(book.currentPage || 1, newTotalPages);

  const updatedBook: Book = {
    ...book,
    coverUrl: structuredResult.coverDataUrl || book.coverUrl,
    conversionVersion: 2,
    conversionHistory: [...(book.conversionHistory || []), historyEntry],
    chapters: structuredResult.chapters,
    conversionWarnings: structuredResult.warnings,
    extractedText: structuredResult.fullText,
    totalWords,
    totalPages: newTotalPages,
    currentPage: safeCurrentPage,
    status: "approved",
    isVerified: true,
    isVerifiedAuthentic: true,
    isPublic: true,
    completeness: "verified_full",
    pages:
      newPages.length > 0
        ? newPages
        : [
            {
              pageNumber: 1,
              chapterTitle: book.title,
              content: structuredResult.fullText,
              imageUrl: structuredResult.coverDataUrl || book.coverUrl,
            },
          ],
  };

  onProgress?.("Đang lưu trữ phiên bản chuyển đổi mới vào hệ thống...", 95);
  await persistBookBothLayers(updatedBook);

  onProgress?.("Hoàn tất chuyển đổi lại sang Reflow V2!", 100);
  return updatedBook;
}

/**
 * Nhập tệp sách do người dùng / Admin tải lên
 */
export async function parseUploadedBook(
  file: File,
  metadata: {
    title?: string;
    author?: string;
    category?: string;
    coverUrl?: string;
    description?: string;
  },
  onProgress?: ParseProgressCallback
): Promise<Book> {
  const lowerName = file.name.toLowerCase();
  const isPdf =
    lowerName.endsWith(".pdf") ||
    file.type.includes("pdf") ||
    file.type === "application/pdf";

  if (isPdf) {
    const { book } = await analyzeAndPreparePdfBook(file, metadata, onProgress);
    return book;
  }

  const isDocx =
    lowerName.endsWith(".docx") ||
    file.type.includes("wordprocessingml") ||
    file.type.includes("msword");

  const { title: parsedTitle, author: parsedAuthor } = cleanAndSplitPdfFilename(file.name);
  const bookTitle = metadata.title?.trim() || parsedTitle || "Tác phẩm tải lên";
  const bookAuthor = metadata.author?.trim() || parsedAuthor || "Tác giả khuyết danh";
  const defaultCover = metadata.coverUrl?.trim() || NEUTRAL_DOCUMENT_COVER;
  const normalizedTitle = normalizeVietnameseText(bookTitle);
  const normalizedAuthor = normalizeVietnameseText(bookAuthor);

  let fullText = "";
  if (isDocx) {
    onProgress?.("Đang giải nén và trích xuất cấu trúc văn bản DOCX...", 40);
    fullText = await readDocxFile(file);
  } else {
    onProgress?.("Đang giải mã văn bản TXT theo chuẩn UTF-8...", 40);
    fullText = await readTxtFile(file);
  }

  const bookCategory =
    metadata.category?.trim() ||
    inferBookCategoryFromText(fullText.slice(0, 3000), normalizedTitle);

  const pages = chunkTextIntoPages(
    fullText,
    metadata.title || parsedTitle || file.name.replace(/\.[^/.]+$/, "")
  );

  const finalPages: BookPage[] = pages.map((p) => ({
    ...p,
    chapterTitle: p.chapterTitle ? normalizeVietnameseText(p.chapterTitle) : p.chapterTitle,
    content: normalizeVietnameseText(p.content),
  }));

  const totalWords = (fullText || finalPages.map((p) => p.content).join(" "))
    .split(/\s+/)
    .filter(Boolean).length;

  onProgress?.("Hoàn tất!", 100);

  const txtBook: Book = {
    id: `txt-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    title: normalizedTitle,
    author: normalizedAuthor,
    category: bookCategory,
    coverUrl: defaultCover,
    description:
      metadata.description?.trim() ||
      `Tác phẩm tải lên từ tệp ${isDocx ? "DOCX" : "văn bản"} ${file.name} (${(
        file.size / 1024
      ).toFixed(1)} KB) gồm ${finalPages.length} trang (${totalWords.toLocaleString(
        "vi-VN"
      )} từ).`,
    totalPages: finalPages.length,
    currentPage: 1,
    progressPercentage: 0,
    fileType: "txt",
    sourceType: "uploaded_txt",
    readerMode: "text",
    originalFileName: file.name,
    fileSize: file.size,
    pageCount: finalPages.length,
    uploadedAt: new Date().toISOString(),
    lastReadAt: "Vừa tải lên",
    contentKind: "full_text",
    contentOrigin: "source_text",
    importStatus: "imported",
    completeness: "verified_full",
    status: "approved",
    isVerified: true,
    isVerifiedAuthentic: true,
    isPublic: true,
    pages: finalPages,
  };

  return txtBook;
}

async function readDocxFile(file: File): Promise<string> {
  try {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);

    if (bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
      let offset = 0;
      const decoder = new TextDecoder("utf-8");
      while (offset + 30 < bytes.length) {
        const sig = view.getUint32(offset, true);
        if (sig !== 0x04034b50) break;
        const compression = view.getUint16(offset + 8, true);
        const compressedSize = view.getUint32(offset + 18, true);
        const fileNameLen = view.getUint16(offset + 26, true);
        const extraLen = view.getUint16(offset + 28, true);
        const nameBytes = bytes.subarray(offset + 30, offset + 30 + fileNameLen);
        const entryName = decoder.decode(nameBytes);
        const dataStart = offset + 30 + fileNameLen + extraLen;
        const dataEnd = dataStart + compressedSize;

        if (entryName === "word/document.xml" && dataEnd <= bytes.length) {
          const entryData = bytes.subarray(dataStart, dataEnd);
          let xmlText = "";
          if (compression === 0) {
            xmlText = decoder.decode(entryData);
          } else if (compression === 8 && typeof DecompressionStream !== "undefined") {
            const ds = new DecompressionStream("deflate-raw");
            const writer = ds.writable.getWriter();
            writer.write(entryData);
            writer.close();
            const decompressedBuf = await new Response(ds.readable).arrayBuffer();
            xmlText = decoder.decode(new Uint8Array(decompressedBuf));
          }
          if (xmlText) {
            const paragraphs = xmlText
              .split(/<\/w:p>/i)
              .map((p) => {
                const matches = Array.from(
                  p.matchAll(/<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t>/gi)
                );
                return matches
                  .map((m) =>
                    m[1]
                      .replace(/&amp;/g, "&")
                      .replace(/&lt;/g, "<")
                      .replace(/&gt;/g, ">")
                      .replace(/&quot;/g, '"')
                      .replace(/&apos;/g, "'")
                  )
                  .join("");
              })
              .map((line) => line.trim())
              .filter(Boolean);
            if (paragraphs.length > 0) {
              return paragraphs.join("\n\n").normalize("NFC");
            }
          }
        }
        if (compressedSize === 0) break;
        offset = dataEnd;
      }
    }
  } catch (e) {
    console.warn("DOCX ZIP parse fallback:", e);
  }
  return readTxtFile(file);
}

async function readTxtFile(file: File): Promise<string> {
  try {
    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    let text = "";
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      const decoder = new TextDecoder("utf-16le");
      text = decoder.decode(bytes.slice(2));
    } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      const decoder = new TextDecoder("utf-16be");
      text = decoder.decode(bytes.slice(2));
    } else {
      const decoder = new TextDecoder("utf-8");
      text = decoder.decode(bytes);
    }

    text = text.normalize("NFC");

    text = text
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .replace(/\u00A0/g, " ")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    return text;
  } catch (err) {
    console.warn("ArrayBuffer decode error, fallback to FileReader:", err);
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const raw = event.target?.result as string;
        resolve((raw || "").normalize("NFC"));
      };
      reader.onerror = reject;
      reader.readAsText(file, "UTF-8");
    });
  }
}

export function chunkTextIntoPages(text: string, titleHint?: string): BookPage[] {
  if (!text || text.trim().length === 0) {
    return [
      {
        pageNumber: 1,
        chapterTitle: titleHint || "Trang 1",
        content: "",
      },
    ];
  }

  const normalized = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .normalize("NFC")
    .trim();

  const pageTagRegex = /\[(?:Trang|Page|Chương|Chapter)\s*(\d+)[^\]]*\]/gi;
  if (pageTagRegex.test(normalized)) {
    const rawParts = normalized.split(
      /(?=\[(?:Trang|Page|Chương|Chapter)\s*\d+[^\]]*\])/i
    );
    const taggedPages = rawParts
      .map((part, idx) => {
        const clean = part
          .replace(/^\[(?:Trang|Page|Chương|Chapter)\s*\d+[^\]]*\]\s*/i, "")
          .trim();
        return {
          pageNumber: idx + 1,
          chapterTitle: `Trang ${idx + 1}`,
          content: clean,
        };
      })
      .filter((p) => p.content.length >= 15);

    if (taggedPages.length > 0) return taggedPages;
  }

  if (normalized.length <= 2000) {
    return [
      {
        pageNumber: 1,
        chapterTitle: titleHint ? `${titleHint}` : "Trang 1",
        content: normalized,
      },
    ];
  }

  const paragraphs = normalized.split(/\n\s*\n/);
  const pages: BookPage[] = [];
  const TARGET_CHARS_PER_PAGE = 1800;

  let currentPageNumber = 1;
  let currentBuffer = "";
  let currentChapterTitle = `${titleHint || "Phần"} - Trang ${currentPageNumber}`;

  for (let i = 0; i < paragraphs.length; i++) {
    const p = paragraphs[i].trim();
    if (!p) continue;

    if (
      /^(Chương\s+[0-9IVXLCDM]+|Chapter\s+[0-9IVXLCDM]+|Phần\s+[0-9IVXLCDM]+|Hồi\s+[0-9IVXLCDM]+)/i.test(
        p
      )
    ) {
      if (currentBuffer.trim().length > 0) {
        pages.push({
          pageNumber: currentPageNumber++,
          chapterTitle: currentChapterTitle,
          content: currentBuffer.trim(),
        });
        currentBuffer = "";
      }
      currentChapterTitle = p.slice(0, 80);
    }

    if (
      currentBuffer.length + p.length > TARGET_CHARS_PER_PAGE &&
      currentBuffer.length > 500
    ) {
      pages.push({
        pageNumber: currentPageNumber++,
        chapterTitle: currentChapterTitle,
        content: currentBuffer.trim(),
      });
      currentBuffer = p;
    } else {
      currentBuffer = currentBuffer ? `${currentBuffer}\n\n${p}` : p;
    }
  }

  if (currentBuffer.trim().length > 0) {
    pages.push({
      pageNumber: currentPageNumber,
      chapterTitle: currentChapterTitle,
      content: currentBuffer.trim(),
    });
  }

  return pages.length > 0
    ? pages
    : [
        {
          pageNumber: 1,
          chapterTitle: "Trang 1",
          content: normalized,
        },
      ];
}
