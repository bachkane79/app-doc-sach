import { sendStoredFile } from "../storage/sendFile.ts";
import { asyncRoute } from "../http.ts";
import { Router, Request, Response } from "express";
import fs from "fs";
import path from "path";
import { getOriginalPdf, getCover } from "./storageService";
import { authenticateToken } from "./adminAuth";
import { loadGlobalNotifications, loadGlobalReadingSettings } from "./adminApi";
import {
  listPublishedBooksCms,
  getPublishedBookCms,
  listBookChapters,
  getBookChapter,
} from "../../src/db/bookCmsRepository.ts";

export const publicRouter = Router();

// Lấy danh sách các thông báo toàn cục đang Active cho Chuông thông báo (Bell) trên Header
publicRouter.get("/notifications/active", asyncRoute(async (_req: Request, res: Response) => {
  try {
    const all = (await loadGlobalNotifications());
    const active = all.filter((n) => n.isActive);
    return res.json({ notifications: active });
  } catch {
    return res.json({ notifications: [] });
  }
}));

// Lấy cấu hình đọc toàn cục (bao gồm trạng thái bật/tắt AFK cho mọi tài khoản)
publicRouter.get("/reading-settings", asyncRoute(async (_req: Request, res: Response) => {
  try {
    const settings = await loadGlobalReadingSettings();
    return res.json({
      afkEnabled: settings.afkEnabled,
      updatedAt: settings.updatedAt,
    });
  } catch {
    return res.json({
      afkEnabled: true,
      updatedAt: new Date().toISOString(),
    });
  }
}));

// Lấy danh sách tất cả sách đã được chủ app xuất bản chính thức
publicRouter.get("/books", asyncRoute(async (_req: Request, res: Response) => {
  try {
    const books = await listPublishedBooksCms();
    return res.json({ books });
  } catch (err: any) {
    console.error("Lỗi lấy danh sách sách xuất bản:", err);
    return res.json({ books: [] });
  }
}));

// Lấy thông tin chi tiết một cuốn sách đã xuất bản
publicRouter.get("/books/:id", asyncRoute(async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.id || "").trim();
    const book = await getPublishedBookCms(bookId);

    if (!book) {
      return res.status(404).json({ error: "Sách không tồn tại hoặc chưa được xuất bản." });
    }

    return res.json({ book });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// Lấy danh sách mục lục (các chương) của sách đã xuất bản
publicRouter.get("/books/:id/chapters", asyncRoute(async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.id || "").trim();
    const book = await getPublishedBookCms(bookId);
    if (!book) {
      return res.status(404).json({ error: "Sách chưa được xuất bản." });
    }

    const rawChapters = await listBookChapters("published", bookId, false);
    const chapters = rawChapters.map((data) => ({
      id: data.id,
      order: data.order,
      chapterTitle: data.chapterTitle,
      wordCount: data.wordCount,
      pageNumberStart: data.pageNumberStart,
      pageNumberEnd: data.pageNumberEnd,
    }));

    return res.json({ chapters });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// Tải nội dung của một chương cụ thể (lazy load chống nghẽn mạng)
publicRouter.get("/books/:id/chapters/:chapterId", asyncRoute(async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.id || "").trim();
    const chapterId = String(req.params.chapterId || "").trim();

    const chapter = await getBookChapter("published", bookId, chapterId);
    if (!chapter) {
      return res.status(404).json({ error: "Không tìm thấy chương này." });
    }

    return res.json({ chapter });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// Stream tệp PDF gốc: Cho phép nếu sách đã published, HOẶC nếu caller là Admin đã đăng nhập
publicRouter.get("/storage/pdf/:bookId", asyncRoute(async (req: Request, res: Response) => {
  try {
    const bookId = String(req.params.bookId || "").trim();
    const pubBook = await getPublishedBookCms(bookId);
    let isAllowed = Boolean(pubBook);

    if (!isAllowed) {
      const user = await authenticateToken(req);
      if (user && user.isAdmin) {
        isAllowed = true;
      }
    }

    if (!isAllowed) {
      return res.status(403).json({ error: "Bạn không có quyền truy cập file PDF gốc này." });
    }

    const file = await getOriginalPdf(bookId);
    if (!file) return res.status(404).json({ error: "Không tìm thấy file PDF gốc." });
    sendStoredFile(req,res,file);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// Stream ảnh bìa sách
publicRouter.get("/storage/covers/:filename", asyncRoute(async (req: Request, res: Response) => {
  const file = await getCover(req.params.filename);
  if (!file) return res.status(404).json({ error: "Không tìm thấy ảnh bìa." });
  sendStoredFile(req,res,file);
}));
