import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "./index.ts";
import {
  adminBookDrafts,
  bookChapters,
  conversionJobs,
  publishedBooks,
} from "./schema.ts";

export type ChapterScope = "draft" | "published";

export interface BookChapterRecord {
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
  publishedAt?: string;
}

export interface ConversionJobRecord {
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

function makeChapterPk(scope: ChapterScope, bookId: string, chapterId: string): string {
  return `${scope}__${bookId}__${chapterId}`;
}

function cleanStr(val: unknown, maxLen = 500): string {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

function safeInt(val: unknown, fallback = 0): number {
  const n = Math.round(Number(val));
  return Number.isFinite(n) ? n : fallback;
}

function serializeDraftRow(row: typeof adminBookDrafts.$inferSelect): Record<string, unknown> {
  const raw =
    row.rawPayload && typeof row.rawPayload === "object" && !Array.isArray(row.rawPayload)
      ? row.rawPayload
      : {};
  return {
    ...raw,
    id: row.id,
    title: row.title,
    author: row.author ?? "",
    description: row.description ?? "",
    category: row.category ?? "Văn học kinh điển",
    language: row.language ?? "vi",
    rightsBasis: row.rightsBasis ?? "public_domain",
    coverUrl: row.coverUrl ?? "",
    status: row.status,
    totalPages: row.totalPages,
    totalChapters: row.totalChapters,
    totalWords: row.totalWords,
    warningsCount: row.warningsCount,
    version: row.version,
    hasOriginalPdf: row.hasOriginalPdf,
    originalPdfUrl: row.originalPdfUrl || null,
    originalPdfSize: row.originalPdfSize,
    currentJobId: row.currentJobId || undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializePublishedBookRow(
  row: typeof publishedBooks.$inferSelect
): Record<string, unknown> {
  const raw =
    row.rawPayload && typeof row.rawPayload === "object" && !Array.isArray(row.rawPayload)
      ? row.rawPayload
      : {};
  return {
    ...raw,
    id: row.id,
    title: row.title,
    author: row.author ?? "",
    category: row.category ?? "Văn học kinh điển",
    coverUrl: row.coverUrl ?? "",
    fileType: row.fileType ?? "text",
    isPublic: row.isPublic,
    publishedAt:
      typeof (raw as Record<string, unknown>).publishedAt === "string"
        ? (raw as Record<string, unknown>).publishedAt
        : row.createdAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeChapterRow(
  row: typeof bookChapters.$inferSelect,
  includeContent = true
): BookChapterRecord {
  const base: BookChapterRecord = {
    id: row.chapterId,
    order: row.order,
    chapterTitle: row.chapterTitle,
    content: includeContent ? row.content : "",
    wordCount: row.wordCount,
    pageNumberStart: row.pageNumberStart,
    pageNumberEnd: row.pageNumberEnd,
    hasWarning: row.hasWarning || undefined,
    warningMessage: row.warningMessage || undefined,
    updatedAt: row.updatedAt.toISOString(),
  };
  return base;
}

// ===== ADMIN BOOK DRAFTS =====

export async function listAdminBookDrafts(): Promise<Record<string, unknown>[]> {
  const rows = await db
    .select()
    .from(adminBookDrafts)
    .orderBy(desc(adminBookDrafts.updatedAt));
  return rows.map(serializeDraftRow);
}

export async function getAdminBookDraft(bookId: string): Promise<Record<string, unknown> | null> {
  const rows = await db
    .select()
    .from(adminBookDrafts)
    .where(eq(adminBookDrafts.id, bookId))
    .limit(1);
  return rows[0] ? serializeDraftRow(rows[0]) : null;
}

export async function upsertAdminBookDraft(
  bookId: string,
  patch: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const existingRows = await db
    .select()
    .from(adminBookDrafts)
    .where(eq(adminBookDrafts.id, bookId))
    .limit(1);
  const existing = existingRows[0] ?? null;
  const existingRaw =
    existing?.rawPayload && typeof existing.rawPayload === "object"
      ? (existing.rawPayload as Record<string, unknown>)
      : {};

  const mergedRaw: Record<string, unknown> = {
    ...existingRaw,
    ...patch,
    id: bookId,
  };

  const now = new Date();
  const values: typeof adminBookDrafts.$inferInsert = {
    id: bookId,
    title:
      patch.title !== undefined
        ? cleanStr(patch.title, 500)
        : existing?.title ?? cleanStr(mergedRaw.title, 500),
    author:
      patch.author !== undefined
        ? cleanStr(patch.author, 240)
        : existing?.author ?? cleanStr(mergedRaw.author, 240),
    description:
      patch.description !== undefined
        ? cleanStr(patch.description, 4000)
        : existing?.description ?? "",
    category:
      patch.category !== undefined
        ? cleanStr(patch.category, 160)
        : existing?.category ?? "Văn học kinh điển",
    language:
      patch.language !== undefined
        ? cleanStr(patch.language, 32)
        : existing?.language ?? "vi",
    rightsBasis:
      patch.rightsBasis !== undefined
        ? cleanStr(patch.rightsBasis, 80)
        : existing?.rightsBasis ?? "public_domain",
    coverUrl:
      patch.coverUrl !== undefined
        ? cleanStr(patch.coverUrl, 1200)
        : existing?.coverUrl ?? "",
    status:
      patch.status !== undefined
        ? cleanStr(patch.status, 60)
        : existing?.status ?? "uploading",
    totalPages:
      patch.totalPages !== undefined ? safeInt(patch.totalPages, 0) : existing?.totalPages ?? 0,
    totalChapters:
      patch.totalChapters !== undefined
        ? safeInt(patch.totalChapters, 0)
        : existing?.totalChapters ?? 0,
    totalWords:
      patch.totalWords !== undefined ? safeInt(patch.totalWords, 0) : existing?.totalWords ?? 0,
    warningsCount:
      patch.warningsCount !== undefined
        ? safeInt(patch.warningsCount, 0)
        : existing?.warningsCount ?? 0,
    version:
      patch.version !== undefined ? Math.max(1, safeInt(patch.version, 1)) : existing?.version ?? 1,
    hasOriginalPdf:
      patch.hasOriginalPdf !== undefined
        ? Boolean(patch.hasOriginalPdf)
        : existing?.hasOriginalPdf ?? false,
    originalPdfUrl:
      patch.originalPdfUrl !== undefined
        ? cleanStr(patch.originalPdfUrl, 1200)
        : existing?.originalPdfUrl ?? "",
    originalPdfSize:
      patch.originalPdfSize !== undefined
        ? safeInt(patch.originalPdfSize, 0)
        : existing?.originalPdfSize ?? 0,
    currentJobId:
      patch.currentJobId !== undefined
        ? cleanStr(patch.currentJobId, 200)
        : existing?.currentJobId ?? "",
    rawPayload: mergedRaw,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  await db
    .insert(adminBookDrafts)
    .values(values)
    .onConflictDoUpdate({
      target: adminBookDrafts.id,
      set: {
        title: values.title,
        author: values.author,
        description: values.description,
        category: values.category,
        language: values.language,
        rightsBasis: values.rightsBasis,
        coverUrl: values.coverUrl,
        status: values.status,
        totalPages: values.totalPages,
        totalChapters: values.totalChapters,
        totalWords: values.totalWords,
        warningsCount: values.warningsCount,
        version: values.version,
        hasOriginalPdf: values.hasOriginalPdf,
        originalPdfUrl: values.originalPdfUrl,
        originalPdfSize: values.originalPdfSize,
        currentJobId: values.currentJobId,
        rawPayload: values.rawPayload,
        updatedAt: now,
      },
    });

  return (await getAdminBookDraft(bookId))!;
}

export async function deleteAdminBookDraft(bookId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .delete(bookChapters)
      .where(and(eq(bookChapters.scope, "draft"), eq(bookChapters.bookId, bookId)));
    await tx.delete(adminBookDrafts).where(eq(adminBookDrafts.id, bookId));
  });
}

// ===== BOOK CHAPTERS (DRAFT & PUBLISHED) =====

export async function listBookChapters(
  scope: ChapterScope,
  bookId: string,
  includeContent = true
): Promise<BookChapterRecord[]> {
  const rows = await db
    .select()
    .from(bookChapters)
    .where(and(eq(bookChapters.scope, scope), eq(bookChapters.bookId, bookId)))
    .orderBy(asc(bookChapters.order), asc(bookChapters.chapterId));
  return rows.map((row) => serializeChapterRow(row, includeContent));
}

export async function getBookChapter(
  scope: ChapterScope,
  bookId: string,
  chapterId: string
): Promise<BookChapterRecord | null> {
  const rows = await db
    .select()
    .from(bookChapters)
    .where(eq(bookChapters.id, makeChapterPk(scope, bookId, chapterId)))
    .limit(1);
  return rows[0] ? serializeChapterRow(rows[0], true) : null;
}

export async function upsertBookChapter(
  scope: ChapterScope,
  bookId: string,
  chapter: {
    id: string;
    order: number;
    chapterTitle: string;
    content: string;
    wordCount?: number;
    pageNumberStart?: number;
    pageNumberEnd?: number;
    hasWarning?: boolean;
    warningMessage?: string;
  }
): Promise<BookChapterRecord> {
  const chapterId = cleanStr(chapter.id, 160);
  const pk = makeChapterPk(scope, bookId, chapterId);
  const now = new Date();
  const content = typeof chapter.content === "string" ? chapter.content : "";
  const wordCount =
    chapter.wordCount !== undefined
      ? safeInt(chapter.wordCount, 0)
      : content.split(/\s+/).filter(Boolean).length;

  const values: typeof bookChapters.$inferInsert = {
    id: pk,
    scope,
    bookId,
    chapterId,
    order: Math.max(1, safeInt(chapter.order, 1)),
    chapterTitle: cleanStr(chapter.chapterTitle, 400) || `Chương ${chapter.order || 1}`,
    content,
    wordCount,
    pageNumberStart: Math.max(1, safeInt(chapter.pageNumberStart, 1)),
    pageNumberEnd: Math.max(1, safeInt(chapter.pageNumberEnd, 1)),
    hasWarning: Boolean(chapter.hasWarning),
    warningMessage: cleanStr(chapter.warningMessage, 500),
    updatedAt: now,
  };

  await db
    .insert(bookChapters)
    .values(values)
    .onConflictDoUpdate({
      target: bookChapters.id,
      set: {
        order: values.order,
        chapterTitle: values.chapterTitle,
        content: values.content,
        wordCount: values.wordCount,
        pageNumberStart: values.pageNumberStart,
        pageNumberEnd: values.pageNumberEnd,
        hasWarning: values.hasWarning,
        warningMessage: values.warningMessage,
        updatedAt: now,
      },
    });

  return (await getBookChapter(scope, bookId, chapterId))!;
}

export async function replaceAllBookChapters(
  scope: ChapterScope,
  bookId: string,
  chapters: Array<{
    id: string;
    order: number;
    chapterTitle: string;
    content: string;
    wordCount?: number;
    pageNumberStart?: number;
    pageNumberEnd?: number;
    hasWarning?: boolean;
    warningMessage?: string;
  }>
): Promise<void> {
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .delete(bookChapters)
      .where(and(eq(bookChapters.scope, scope), eq(bookChapters.bookId, bookId)));

    for (const ch of chapters) {
      const chapterId = cleanStr(ch.id, 160) || `ch-${ch.order || 1}`;
      const content = typeof ch.content === "string" ? ch.content : "";
      const wordCount =
        ch.wordCount !== undefined
          ? safeInt(ch.wordCount, 0)
          : content.split(/\s+/).filter(Boolean).length;
      await tx.insert(bookChapters).values({
        id: makeChapterPk(scope, bookId, chapterId),
        scope,
        bookId,
        chapterId,
        order: Math.max(1, safeInt(ch.order, 1)),
        chapterTitle: cleanStr(ch.chapterTitle, 400) || `Chương ${ch.order || 1}`,
        content,
        wordCount,
        pageNumberStart: Math.max(1, safeInt(ch.pageNumberStart, 1)),
        pageNumberEnd: Math.max(1, safeInt(ch.pageNumberEnd, 1)),
        hasWarning: Boolean(ch.hasWarning),
        warningMessage: cleanStr(ch.warningMessage, 500),
        updatedAt: now,
      });
    }
  });
}

export async function deleteBookChapterAndReorder(
  scope: ChapterScope,
  bookId: string,
  chapterId: string
): Promise<number> {
  return await db.transaction(async (tx) => {
    await tx
      .delete(bookChapters)
      .where(eq(bookChapters.id, makeChapterPk(scope, bookId, chapterId)));

    const remaining = await tx
      .select()
      .from(bookChapters)
      .where(and(eq(bookChapters.scope, scope), eq(bookChapters.bookId, bookId)))
      .orderBy(asc(bookChapters.order), asc(bookChapters.chapterId));

    const now = new Date();
    for (let i = 0; i < remaining.length; i++) {
      await tx
        .update(bookChapters)
        .set({ order: i + 1, updatedAt: now })
        .where(eq(bookChapters.id, remaining[i].id));
    }

    return remaining.length;
  });
}

export async function deleteAllBookChapters(scope: ChapterScope, bookId: string): Promise<void> {
  await db
    .delete(bookChapters)
    .where(and(eq(bookChapters.scope, scope), eq(bookChapters.bookId, bookId)));
}

// ===== PUBLISHED BOOKS (CMS) =====

export async function listPublishedBooksCms(): Promise<Record<string, unknown>[]> {
  const rows = await db
    .select()
    .from(publishedBooks)
    .orderBy(desc(publishedBooks.updatedAt));
  return rows.map(serializePublishedBookRow);
}

export async function getPublishedBookCms(
  bookId: string
): Promise<Record<string, unknown> | null> {
  const rows = await db
    .select()
    .from(publishedBooks)
    .where(eq(publishedBooks.id, bookId))
    .limit(1);
  return rows[0] ? serializePublishedBookRow(rows[0]) : null;
}

export async function upsertPublishedBookCms(
  bookId: string,
  data: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const now = new Date();
  const title = cleanStr(data.title, 500) || "Sách chưa đặt tên";
  const author = cleanStr(data.author, 240);
  const category = cleanStr(data.category, 160) || "Văn học kinh điển";
  const coverUrl = cleanStr(data.coverUrl, 1200);
  const fileType = cleanStr(data.fileType, 40) || "text";
  const isPublic = data.isPublic !== false;
  const rawPayload = { ...data, id: bookId };

  await db
    .insert(publishedBooks)
    .values({
      id: bookId,
      title,
      author,
      category,
      coverUrl,
      fileType,
      isPublic,
      rawPayload,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: publishedBooks.id,
      set: {
        title,
        author,
        category,
        coverUrl,
        fileType,
        isPublic,
        rawPayload,
        updatedAt: now,
      },
    });

  return (await getPublishedBookCms(bookId))!;
}

export async function deletePublishedBookCms(bookId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .delete(bookChapters)
      .where(and(eq(bookChapters.scope, "published"), eq(bookChapters.bookId, bookId)));
    await tx.delete(publishedBooks).where(eq(publishedBooks.id, bookId));
  });
}

// ===== CONVERSION JOBS =====

export async function getConversionJobRecord(
  jobId: string
): Promise<ConversionJobRecord | null> {
  const rows = await db
    .select()
    .from(conversionJobs)
    .where(eq(conversionJobs.id, jobId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    bookId: row.bookId,
    status: row.status as ConversionJobRecord["status"],
    progress: row.progress,
    stage: row.stage ?? "",
    currentPage: row.currentPage,
    totalPages: row.totalPages,
    warnings: Array.isArray(row.warnings) ? row.warnings : [],
    error: row.error || undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    completedAt: row.completedAt || undefined,
  };
}

export async function upsertConversionJobRecord(
  job: Partial<ConversionJobRecord> & { id: string; bookId: string }
): Promise<void> {
  const existing = await getConversionJobRecord(job.id);
  const now = new Date();
  const values: typeof conversionJobs.$inferInsert = {
    id: job.id,
    bookId: job.bookId,
    status: job.status ?? existing?.status ?? "queued",
    progress: job.progress !== undefined ? safeInt(job.progress, 0) : existing?.progress ?? 0,
    stage: job.stage !== undefined ? cleanStr(job.stage, 600) : existing?.stage ?? "",
    currentPage:
      job.currentPage !== undefined ? safeInt(job.currentPage, 0) : existing?.currentPage ?? 0,
    totalPages:
      job.totalPages !== undefined ? safeInt(job.totalPages, 0) : existing?.totalPages ?? 0,
    warnings: job.warnings ?? existing?.warnings ?? [],
    error: job.error !== undefined ? cleanStr(job.error, 1000) : existing?.error ?? "",
    completedAt:
      job.completedAt !== undefined ? cleanStr(job.completedAt, 64) : existing?.completedAt ?? "",
    createdAt: existing?.createdAt ? new Date(existing.createdAt) : now,
    updatedAt: now,
  };

  await db
    .insert(conversionJobs)
    .values(values)
    .onConflictDoUpdate({
      target: conversionJobs.id,
      set: {
        status: values.status,
        progress: values.progress,
        stage: values.stage,
        currentPage: values.currentPage,
        totalPages: values.totalPages,
        warnings: values.warnings,
        error: values.error,
        completedAt: values.completedAt,
        updatedAt: now,
      },
    });
}
