import { trackBackgroundTask } from "../runtime/backgroundTasks.ts";
import fs from "fs";
import path from "path";
import { extractPdfToPages, cleanAndNormalizeVietnamese } from "../catalog/pdfExtractor";
import { getOriginalPdf } from "./storageService";
import {
  getConversionJobRecord,
  upsertConversionJobRecord,
  upsertAdminBookDraft,
  replaceAllBookChapters,
} from "../../src/db/bookCmsRepository.ts";

export interface ConversionJob {
  id: string;
  bookId: string;
  status: "queued" | "processing" | "needs_review" | "ready" | "failed";
  progress: number;
  stage: string;
  currentPage: number;
  totalPages: number;
  warnings: Array<{ page: number; code: string; message: string }>;
  error?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface DraftChapterData {
  id: string;
  order: number;
  chapterTitle: string;
  content: string;
  wordCount: number;
  pageNumberStart: number;
  pageNumberEnd: number;
  hasWarning?: boolean;
  warningMessage?: string;
  updatedAt: string;
}

// Bộ nhớ đệm job đang chạy trong tiến trình Node
const activeJobProgress = new Map<string, ConversionJob>();

/**
 * Lấy trạng thái của Job (từ RAM hoặc Cloud SQL)
 */
export async function getConversionJobStatus(jobId: string): Promise<ConversionJob | null> {
  if (activeJobProgress.has(jobId)) {
    return activeJobProgress.get(jobId)!;
  }
  try {
    const record = await getConversionJobRecord(jobId);
    if (record) {
      return record;
    }
  } catch (err) {
    console.warn("Lỗi đọc conversion job từ Cloud SQL:", err);
  }
  return null;
}

/**
 * Khởi chạy tiến trình chuyển đổi PDF sang các chương có cấu trúc
 * Chạy bất đồng bộ trong background (không treo HTTP request)
 */
export async function startPdfConversionJob(bookId: string, version: number): Promise<string> {
  const jobId = `job_${bookId}_${Date.now()}`;
  const pdfFile = await getOriginalPdf(bookId, version);

  if (!pdfFile) {
    throw new Error(`Không tìm thấy file PDF gốc cho sách ${bookId} (version ${version})`);
  }

  const initialJob: ConversionJob = {
    id: jobId,
    bookId,
    status: "queued",
    progress: 0,
    stage: "Đang xếp hàng chuẩn bị phân tích tệp PDF...",
    currentPage: 0,
    totalPages: 0,
    warnings: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  activeJobProgress.set(jobId, initialJob);

  try {
    await upsertConversionJobRecord(initialJob);
    await upsertAdminBookDraft(bookId, {
      status: "queued",
      currentJobId: jobId,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn("Lỗi lưu job khởi đầu vào Cloud SQL:", err);
  }

  trackBackgroundTask(runBackgroundConversion(jobId, bookId, pdfFile.body).catch((err) => {
    console.error(`[ConversionJob ${jobId}] Lỗi không xử lý được:`, err);
  }));

  return jobId;
}

/**
 * Hàm thực thi việc chuyển đổi từng trang thực tế
 */
async function runBackgroundConversion(jobId: string, bookId: string, pdfBuffer: Buffer) {
  const job = activeJobProgress.get(jobId);
  if (!job) return;

  const updateJob = async (patch: Partial<ConversionJob>) => {
    Object.assign(job, patch, { updatedAt: new Date().toISOString() });
    activeJobProgress.set(jobId, job);
    try {
      await upsertConversionJobRecord({ ...job, ...patch, id: jobId, bookId });
    } catch {
      // ignore transient status persistence errors
    }
  };

  try {
    await updateJob({
      status: "processing",
      progress: 5,
      stage: "Đang nạp dữ liệu PDF và bộ phông chữ Unicode CMap...",
    });


    await updateJob({
      progress: 15,
      stage: "Đang bóc tách từng trang văn bản thực tế từ PDF gốc...",
    });

    const extractResult = await extractPdfToPages(pdfBuffer, `book-${bookId}.pdf`);
    const totalPages = extractResult.totalPages;

    await updateJob({
      totalPages,
      progress: 50,
      stage: `Đã trích xuất xong ${totalPages} trang. Đang phân đoạn chương và kiểm tra cảnh báo...`,
    });

    const chaptersData: DraftChapterData[] = [];
    const warnings: Array<{ page: number; code: string; message: string }> = [];

    let currentChapterTitle = "Phần 1: Mở đầu";
    let currentChapterPages: typeof extractResult.pages = [];
    let currentStartPage = 1;

    for (let i = 0; i < extractResult.pages.length; i++) {
      const page = extractResult.pages[i];
      const pageContent = page.content || "";
      const wordCount = pageContent.split(/\s+/).filter(Boolean).length;

      if (wordCount < 15 && pageContent.length < 50) {
        warnings.push({
          page: page.pageNumber,
          code: "LOW_TEXT_DENSITY",
          message: `Trang ${page.pageNumber} có mật độ ký tự thấp (${wordCount} từ). Có thể là trang ảnh hoặc bìa lót.`,
        });
      }

      const chapterMatch = pageContent.match(
        /(?:^|\n)\s*(chương\s+[0-9IVXLCDMivxlcdm]+|hồi\s+thứ\s+[0-9IVXLCDMivxlcdm]+|phần\s+[0-9IVXLCDMivxlcdm]+)[^\n]*/i
      );

      if (chapterMatch && currentChapterPages.length > 0) {
        const chIdx = chaptersData.length + 1;
        const fullContent = currentChapterPages.map((p) => p.content).join("\n\n");
        chaptersData.push({
          id: `ch-${chIdx}`,
          order: chIdx,
          chapterTitle: currentChapterTitle,
          content: cleanAndNormalizeVietnamese(fullContent),
          wordCount: fullContent.split(/\s+/).filter(Boolean).length,
          pageNumberStart: currentStartPage,
          pageNumberEnd: page.pageNumber - 1,
          hasWarning: false,
          updatedAt: new Date().toISOString(),
        });

        currentChapterTitle = chapterMatch[0].trim();
        currentChapterPages = [page];
        currentStartPage = page.pageNumber;
      } else {
        currentChapterPages.push(page);
      }
    }

    if (currentChapterPages.length > 0) {
      const chIdx = chaptersData.length + 1;
      const fullContent = currentChapterPages.map((p) => p.content).join("\n\n");
      chaptersData.push({
        id: `ch-${chIdx}`,
        order: chIdx,
        chapterTitle: currentChapterTitle,
        content: cleanAndNormalizeVietnamese(fullContent),
        wordCount: fullContent.split(/\s+/).filter(Boolean).length,
        pageNumberStart: currentStartPage,
        pageNumberEnd: totalPages,
        hasWarning: false,
        updatedAt: new Date().toISOString(),
      });
    }

    if (chaptersData.length <= 1 && totalPages > 12) {
      chaptersData.length = 0;
      const pageSize = 8;
      let chapterNum = 1;
      for (let i = 0; i < extractResult.pages.length; i += pageSize) {
        const slice = extractResult.pages.slice(i, i + pageSize);
        const fullContent = slice.map((p) => p.content).join("\n\n");
        const startPg = slice[0].pageNumber;
        const endPg = slice[slice.length - 1].pageNumber;
        chaptersData.push({
          id: `ch-${chapterNum}`,
          order: chapterNum,
          chapterTitle: `Phần ${chapterNum} (Trang ${startPg} - ${endPg})`,
          content: cleanAndNormalizeVietnamese(fullContent),
          wordCount: fullContent.split(/\s+/).filter(Boolean).length,
          pageNumberStart: startPg,
          pageNumberEnd: endPg,
          hasWarning: false,
          updatedAt: new Date().toISOString(),
        });
        chapterNum++;
      }
    }

    await updateJob({
      progress: 80,
      stage: `Đang lưu trữ ${chaptersData.length} chương vào cơ sở dữ liệu bản nháp...`,
    });

    await replaceAllBookChapters("draft", bookId, chaptersData);

    const totalWords = chaptersData.reduce((acc, c) => acc + c.wordCount, 0);
    const finalStatus = warnings.length > 0 ? "needs_review" : "ready";

    await upsertAdminBookDraft(bookId, {
      status: finalStatus,
      totalPages,
      totalChapters: chaptersData.length,
      totalWords,
      warningsCount: warnings.length,
      updatedAt: new Date().toISOString(),
    });

    await updateJob({
      status: finalStatus,
      progress: 100,
      stage:
        finalStatus === "ready"
          ? `Chuyển đổi thành công ${totalPages} trang và ${chaptersData.length} chương. Bản nháp đã sẵn sàng!`
          : `Hoàn tất chuyển đổi với ${warnings.length} lưu ý kiểm tra cần quản trị viên xem xét.`,
      warnings,
      completedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error(`[ConversionJob ${jobId}] Thất bại:`, err);
    await updateJob({
      status: "failed",
      progress: 100,
      stage: "Quá trình chuyển đổi thất bại: " + (err?.message || "Lỗi không xác định"),
      error: err?.message || "Lỗi không xác định",
      completedAt: new Date().toISOString(),
    });

    try {
      await upsertAdminBookDraft(bookId, {
        status: "failed",
        errorMessage: err?.message || "Lỗi chuyển đổi PDF",
        updatedAt: new Date().toISOString(),
      });
    } catch {
      // ignore
    }
  }
}
