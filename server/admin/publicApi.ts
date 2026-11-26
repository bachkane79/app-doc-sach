import { asyncRoute } from "../http.ts";
import { Router, Request, Response } from "express";
import fs from "fs";
import path from "path";
import { getOriginalPdfPath, getCoverPath } from "./storageService";
import { authenticateToken } from "./adminAuth";
import { loadGlobalNotifications } from "./adminApi";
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

    const pdfPath = getOriginalPdfPath(bookId);
    if (!pdfPath || !fs.existsSync(pdfPath)) {
      return res.status(404).json({ error: "Không tìm thấy file PDF gốc." });
    }

    const stat = fs.statSync(pdfPath);
    res.writeHead(200, {
      "Content-Type": "application/pdf",
      "Content-Length": stat.size,
      "Content-Disposition": `inline; filename="${path.basename(pdfPath)}"`,
      "Cache-Control": "public, max-age=86400",
    });

    const stream = fs.createReadStream(pdfPath);
    stream.pipe(res);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// Stream ảnh bìa sách
publicRouter.get("/storage/covers/:filename", (req: Request, res: Response) => {
  const filePath = getCoverPath(req.params.filename);
  if (!filePath || !fs.existsSync(filePath)) {
    return res.status(404).send("Cover not found");
  }

  const ext = path.extname(filePath).toLowerCase();
  let contentType = "image/jpeg";
  if (ext === ".png") contentType = "image/png";
  if (ext === ".webp") contentType = "image/webp";

  res.setHeader("Content-Type", contentType);
  res.setHeader("Cache-Control", "public, max-age=604800");
  fs.createReadStream(filePath).pipe(res);
});
