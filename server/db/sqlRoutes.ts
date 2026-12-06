import { Router, Response } from "express";
import {
  AuthRequest,
  optionalAuth,
  requireAuth,
  requireAdminAuth,
} from "../../src/middleware/auth.ts";
import {
  getUserByUid,
  lookupUsers,
  upsertUserProfile,
  listReadingSessions,
  upsertReadingSession,
  saveReadingCheckpoint,
  deleteReadingSession,
  listPaperSessions,
  upsertPaperSession,
  deletePaperSession,
  listReadingJournals,
  upsertReadingJournal,
  patchReadingJournal,
  deleteReadingJournal,
  getReadingJournalById,
  listRegistrations,
  upsertRegistration,
  deleteRegistration,
  listPublishedBooks,
  upsertPublishedBook,
  deletePublishedBook,
  listReadingProgressByUid,
  upsertReadingProgress,
  getAdminSystemSnapshot,
  commitForensicRecoveryTransaction,
  importBackupBundle,
  ForensicCommitUserItem,
  ForensicOrphanReassignment,
} from "../../src/db/repository.ts";

export const sqlDbRouter = Router();

async function canAccessReader(req: AuthRequest, uid: string): Promise<boolean> {
  if (req.user?.isAdmin || req.user?.uid === uid) return true;
  if (!req.user?.email) return false;
  const profile = await getUserByUid(uid);
  if (String(profile?.email || "").trim().toLowerCase() === req.user.email) return true;
  const registrations = await listRegistrations({ email: req.user.email });
  return registrations.some((registration) =>
    String(registration.email || "").trim().toLowerCase() === req.user?.email &&
    registration.status === "approved" &&
    (registration.uid === uid || (registration.cccdNumber &&
      uid === "khkt-cccd-" + registration.cccdNumber))
  );
}

function getQueryStr(val: unknown): string | undefined {
  return typeof val === "string" && val.trim() ? val.trim() : undefined;
}

// ===== USERS & READING STATS =====
sqlDbRouter.get("/users/:uid", requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = String(req.params.uid || "").trim();
    if (!uid) {
      res.status(400).json({ error: "Thiếu mã định danh người dùng." });
      return;
    }
    if (!(await canAccessReader(req, uid))) {
      res.status(403).json({ error: "Bạn không có quyền xem hồ sơ này." });
      return;
    }
    const user = await getUserByUid(uid);
    if (!user) {
      res.status(404).json({ error: "Không tìm thấy hồ sơ người dùng.", user: null });
      return;
    }
    res.json({ status: "success", user });
  } catch (err) {
    console.error("[SQL API] GET /users/:uid failed:", err);
    res.status(500).json({ error: "Không thể tải hồ sơ người dùng." });
  }
});

sqlDbRouter.post("/users/lookup", requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { uid, email, cccdNumber } = (req.body || {}) as Record<string, string | undefined>;
    const matches = await lookupUsers(req.user?.isAdmin ? { uid, email, cccdNumber } : {
      uid: req.user?.uid, email: req.user?.email ?? undefined,
    });
    res.json({ status: "success", users: matches });
  } catch (err) {
    console.error("[SQL API] POST /users/lookup failed:", err);
    res.status(500).json({ error: "Không thể tra cứu hồ sơ người dùng." });
  }
});

sqlDbRouter.put("/users/:uid", requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = String(req.params.uid || "").trim();
    if (!uid || uid.length > 160) {
      res.status(400).json({ error: "Mã người dùng không hợp lệ." });
      return;
    }
    const payload =
      req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {};
    const isAdmin = Boolean(req.user?.isAdmin);

    if (!(await canAccessReader(req, uid))) {
      res.status(403).json({ error: "Bạn không có quyền ghi dữ liệu của tài khoản này." });
      return;
    }
    const saved = await upsertUserProfile(uid, isAdmin ? payload : {
      ...payload, email: req.user?.email ?? "", userEmail: req.user?.email ?? "",
    }, { isAdmin });
    res.json({ status: "success", user: saved });
  } catch (err) {
    console.error("[SQL API] PUT /users/:uid failed:", err);
    res.status(500).json({ error: "Không thể lưu dữ liệu đọc sách." });
  }
});

// ===== READING SESSIONS =====
sqlDbRouter.get("/reading-sessions", requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const isAdmin = Boolean(req.user?.isAdmin);
    const wantAll = req.query.all === "true";
    if (wantAll && !req.user?.isAdmin) {
      res.status(403).json({ error: "Chỉ quản trị viên mới được xem toàn bộ phiên đọc." });
      return;
    }
    const sessions = await listReadingSessions({
      uid: isAdmin ? (getQueryStr(req.query.uid)) : req.user?.uid,
      email: isAdmin ? getQueryStr(req.query.email) : req.user?.email ?? undefined,
      cccdNumber: isAdmin ? getQueryStr(req.query.cccdNumber) : undefined,
      all: wantAll,
    });
    res.json({ status: "success", sessions });
  } catch (err) {
    console.error("[SQL API] GET /reading-sessions failed:", err);
    res.status(500).json({ error: "Không thể tải danh sách phiên đọc." });
  }
});

sqlDbRouter.post("/reading-sessions", requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const payload =
      req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : null;
    if (!payload) {
      res.status(400).json({ error: "Thiếu dữ liệu phiên đọc." });
      return;
    }
    if (!(await canAccessReader(req, String(payload.uid ?? payload.userId ?? "").trim()))) {
      res.status(403).json({ error: "Bạn không có quyền ghi dữ liệu của tài khoản này." });
      return;
    }
    const saved = await saveReadingCheckpoint(req.user?.isAdmin ? payload : {
      ...payload, userEmail: req.user?.email ?? "", reassignedByAdmin: false,
    });
    res.json({ status: "success", session: saved });
  } catch (err) {
    console.error("[SQL API] POST /reading-sessions failed:", err);
    res.status(500).json({ error: "Không thể lưu phiên đọc." });
  }
});

sqlDbRouter.patch(
  "/reading-sessions/:id",
  requireAdminAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const id = String(req.params.id || "").trim();
      const payload =
        req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {};
      const saved = await upsertReadingSession({ ...payload, id });
      res.json({ status: "success", session: saved });
    } catch (err) {
      console.error("[SQL API] PATCH /reading-sessions/:id failed:", err);
      res.status(500).json({ error: "Không thể cập nhật phiên đọc." });
    }
  }
);

sqlDbRouter.delete(
  "/reading-sessions/:id",
  requireAdminAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const id = String(req.params.id || "").trim();
      if (!id) {
        res.status(400).json({ error: "Thiếu mã phiên đọc." });
        return;
      }
      await deleteReadingSession(id);
      res.json({ status: "success" });
    } catch (err) {
      console.error("[SQL API] DELETE /reading-sessions/:id failed:", err);
      res.status(500).json({ error: "Không thể xóa phiên đọc." });
    }
  }
);

// ===== PAPER READING SESSIONS =====
sqlDbRouter.get("/paper-sessions", requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const isAdmin = Boolean(req.user?.isAdmin);
    const wantAll = req.query.all === "true";
    if (wantAll && !req.user?.isAdmin) {
      res.status(403).json({ error: "Chỉ quản trị viên mới được xem toàn bộ phiên đọc sách giấy." });
      return;
    }
    const sessions = await listPaperSessions({
      uid: isAdmin ? (getQueryStr(req.query.uid)) : req.user?.uid,
      email: isAdmin ? getQueryStr(req.query.email) : req.user?.email ?? undefined,
      cccdNumber: isAdmin ? getQueryStr(req.query.cccdNumber) : undefined,
      all: wantAll,
    });
    res.json({ status: "success", sessions });
  } catch (err) {
    console.error("[SQL API] GET /paper-sessions failed:", err);
    res.status(500).json({ error: "Không thể tải phiên đọc sách giấy." });
  }
});

sqlDbRouter.post("/paper-sessions", requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const payload =
      req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : null;
    if (!payload) {
      res.status(400).json({ error: "Thiếu dữ liệu phiên đọc sách giấy." });
      return;
    }
    if (!(await canAccessReader(req, String(payload.uid ?? payload.userId ?? "").trim()))) {
      res.status(403).json({ error: "Bạn không có quyền ghi dữ liệu của tài khoản này." });
      return;
    }
    const saved = await upsertPaperSession(req.user?.isAdmin ? payload : {
      ...payload, studentEmail: req.user?.email ?? "", reassignedByAdmin: false,
    }, !req.user?.isAdmin);
    if (saved.verificationPassed && Number(saved.durationMinutes) > 0) {
      await saveReadingCheckpoint({
        id: saved.id, uid: saved.uid, dateIso: saved.readingDate,
        minutes: saved.durationMinutes, elapsedSeconds: saved.durationSeconds,
        pagesRead: saved.pagesReadCount, userName: saved.studentName,
        userEmail: saved.studentEmail, studentClass: saved.studentClass,
        cccdNumber: saved.cccdNumber, bookId: saved.bookId,
        bookTitle: saved.bookTitle, author: saved.author, source: "paper_camera",
      });
    }
    res.json({ status: "success", session: saved });
  } catch (err) {
    console.error("[SQL API] POST /paper-sessions failed:", err);
    res.status(500).json({ error: "Không thể lưu phiên đọc sách giấy." });
  }
});

sqlDbRouter.patch(
  "/paper-sessions/:id",
  requireAdminAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const id = String(req.params.id || "").trim();
      const payload =
        req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {};
      const saved = await upsertPaperSession({ ...payload, id });
      res.json({ status: "success", session: saved });
    } catch (err) {
      console.error("[SQL API] PATCH /paper-sessions/:id failed:", err);
      res.status(500).json({ error: "Không thể cập nhật phiên đọc sách giấy." });
    }
  }
);

sqlDbRouter.delete(
  "/paper-sessions/:id",
  requireAdminAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const id = String(req.params.id || "").trim();
      if (!id) {
        res.status(400).json({ error: "Thiếu mã phiên đọc sách giấy." });
        return;
      }
      await deletePaperSession(id);
      res.json({ status: "success" });
    } catch (err) {
      console.error("[SQL API] DELETE /paper-sessions/:id failed:", err);
      res.status(500).json({ error: "Không thể xóa phiên đọc sách giấy." });
    }
  }
);

// ===== READING JOURNALS =====
sqlDbRouter.get("/reading-journals", requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const isAdmin = Boolean(req.user?.isAdmin);
    const wantAll = req.query.all === "true";
    if (wantAll && !req.user?.isAdmin) {
      res.status(403).json({ error: "Chỉ quản trị viên mới được xem toàn bộ nhật ký đọc sách." });
      return;
    }
    const journals = await listReadingJournals({
      userId: isAdmin ? (getQueryStr(req.query.userId) ?? getQueryStr(req.query.uid)) : req.user?.uid,
      email: isAdmin ? getQueryStr(req.query.email) : req.user?.email ?? undefined,
      cccdNumber: isAdmin ? getQueryStr(req.query.cccdNumber) : undefined,
      all: wantAll,
    });
    res.json({ status: "success", journals });
  } catch (err) {
    console.error("[SQL API] GET /reading-journals failed:", err);
    res.status(500).json({ error: "Không thể tải nhật ký đọc sách." });
  }
});

sqlDbRouter.post("/reading-journals", requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const payload =
      req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : null;
    if (!payload) {
      res.status(400).json({ error: "Thiếu nội dung nhật ký đọc sách." });
      return;
    }
    if (!(await canAccessReader(req, String(payload.userId ?? payload.uid ?? "").trim()))) {
      res.status(403).json({ error: "Bạn không có quyền ghi dữ liệu của tài khoản này." });
      return;
    }
    const safePayload = { ...payload };
    if (!req.user?.isAdmin) safePayload.userEmail = req.user?.email ?? "";
    if (!req.user?.isAdmin) {
      delete safePayload.adminRead;
      delete safePayload.adminNote;
      delete safePayload.reassignedByAdmin;
    }
    const saved = await upsertReadingJournal(safePayload, !req.user?.isAdmin);
    res.json({ status: "success", journal: saved });
  } catch (err) {
    console.error("[SQL API] POST /reading-journals failed:", err);
    res.status(500).json({ error: "Không thể lưu nhật ký đọc sách." });
  }
});

sqlDbRouter.patch(
  "/reading-journals/:id",
  requireAdminAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const id = String(req.params.id || "").trim();
      const updates =
        req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {};
      const saved = await patchReadingJournal(id, updates);
      if (!saved) {
        res.status(404).json({ error: "Không tìm thấy nhật ký đọc sách." });
        return;
      }
      res.json({ status: "success", journal: saved });
    } catch (err) {
      console.error("[SQL API] PATCH /reading-journals/:id failed:", err);
      res.status(500).json({ error: "Không thể cập nhật nhật ký đọc sách." });
    }
  }
);

sqlDbRouter.delete(
  "/reading-journals/:id",
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const id = String(req.params.id || "").trim();
      const existing = await getReadingJournalById(id);
      if (!existing) {
        res.json({ status: "success" });
        return;
      }
      if (!(await canAccessReader(req, String(existing.userId || "")))) {
        res.status(403).json({ error: "Bạn không có quyền xóa nhật ký này." });
        return;
      }
      await deleteReadingJournal(id);
      res.json({ status: "success" });
    } catch (err) {
      console.error("[SQL API] DELETE /reading-journals/:id failed:", err);
      res.status(500).json({ error: "Không thể xóa nhật ký đọc sách." });
    }
  }
);

// ===== KHKT REGISTRATIONS =====
sqlDbRouter.get("/registrations", requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user?.isAdmin) {
      const registrations = await listRegistrations({ uid: req.user?.uid, email: req.user?.email ?? undefined });
      res.json({ status: "success", registrations });
      return;
    }
    const cccdNumber = getQueryStr(req.query.cccdNumber);
    const uid = getQueryStr(req.query.uid);
    const email = getQueryStr(req.query.email);
    const hasFilter = Boolean(cccdNumber || uid || email);

    if (!hasFilter && !req.user?.isAdmin) {
      res.status(403).json({ error: "Cần cung cấp tiêu chí tra cứu hoặc đăng nhập quản trị viên." });
      return;
    }

    const registrations = await listRegistrations(
      hasFilter ? { cccdNumber, uid, email } : undefined
    );
    res.json({ status: "success", registrations });
  } catch (err) {
    console.error("[SQL API] GET /registrations failed:", err);
    res.status(500).json({ error: "Không thể tải danh sách đăng ký." });
  }
});

sqlDbRouter.post("/registrations", optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const payload =
      req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : null;
    if (!payload) {
      res.status(400).json({ error: "Thiếu thông tin đăng ký." });
      return;
    }
    const saved = await upsertRegistration(req.user?.isAdmin ? payload : {
      ...payload, uid: req.user?.uid ?? "", status: "pending",
    }, !req.user?.isAdmin);
    res.json({ status: "success", registration: saved });
  } catch (err) {
    console.error("[SQL API] POST /registrations failed:", err);
    res.status(500).json({ error: "Không thể lưu hồ sơ đăng ký." });
  }
});

sqlDbRouter.patch(
  "/registrations/:id",
  requireAdminAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const id = String(req.params.id || "").trim();
      const payload =
        req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {};
      const saved = await upsertRegistration({ ...payload, id });
      res.json({ status: "success", registration: saved });
    } catch (err) {
      console.error("[SQL API] PATCH /registrations/:id failed:", err);
      res.status(500).json({ error: "Không thể cập nhật đăng ký." });
    }
  }
);

sqlDbRouter.delete(
  "/registrations/:id",
  requireAdminAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const id = String(req.params.id || "").trim();
      await deleteRegistration(id);
      res.json({ status: "success" });
    } catch (err) {
      console.error("[SQL API] DELETE /registrations/:id failed:", err);
      res.status(500).json({ error: "Không thể xóa đăng ký." });
    }
  }
);

// ===== PUBLISHED BOOKS =====
sqlDbRouter.get("/published-books", async (_req: AuthRequest, res: Response) => {
  try {
    const books = await listPublishedBooks();
    res.json({ status: "success", books });
  } catch (err) {
    console.error("[SQL API] GET /published-books failed:", err);
    res.status(500).json({ error: "Không thể tải danh sách sách xuất bản." });
  }
});

sqlDbRouter.post(
  "/published-books",
  requireAdminAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const payload =
        req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : null;
      if (!payload) {
        res.status(400).json({ error: "Thiếu dữ liệu sách." });
        return;
      }
      const saved = await upsertPublishedBook(payload);
      res.json({ status: "success", book: saved });
    } catch (err) {
      console.error("[SQL API] POST /published-books failed:", err);
      res.status(500).json({ error: "Không thể lưu sách xuất bản." });
    }
  }
);

sqlDbRouter.delete(
  "/published-books/:id",
  requireAdminAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const id = String(req.params.id || "").trim();
      await deletePublishedBook(id);
      res.json({ status: "success" });
    } catch (err) {
      console.error("[SQL API] DELETE /published-books/:id failed:", err);
      res.status(500).json({ error: "Không thể xóa sách xuất bản." });
    }
  }
);

// ===== READING PROGRESS =====
sqlDbRouter.get(
  "/reading-progress/:uid",
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const uid = String(req.params.uid || "").trim();
      if (!uid) {
        res.status(400).json({ error: "Thiếu mã người dùng." });
        return;
      }
      if (!(await canAccessReader(req, uid))) {
        res.status(403).json({ error: "Bạn không có quyền tải tiến độ của tài khoản này." });
        return;
      }
      const items = await listReadingProgressByUid(uid);
      res.json({ status: "success", items });
    } catch (err) {
      console.error("[SQL API] GET /reading-progress/:uid failed:", err);
      res.status(500).json({ error: "Không thể tải tiến độ đọc sách." });
    }
  }
);

sqlDbRouter.put(
  "/reading-progress/:uid/:bookId",
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const uid = String(req.params.uid || "").trim();
      const bookId = String(req.params.bookId || "").trim();
      if (!uid || !bookId) {
        res.status(400).json({ error: "Thiếu thông tin người dùng hoặc sách." });
        return;
      }
      if (!(await canAccessReader(req, uid))) {
        res.status(403).json({ error: "Bạn không có quyền lưu tiến độ của tài khoản này." });
        return;
      }
      const payload =
        req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {};
      const saved = await upsertReadingProgress(uid, bookId, payload);
      res.json({ status: "success", item: saved });
    } catch (err) {
      console.error("[SQL API] PUT /reading-progress/:uid/:bookId failed:", err);
      res.status(500).json({ error: "Không thể lưu tiến độ đọc sách." });
    }
  }
);

// ===== ADMIN SNAPSHOT, FORENSIC COMMIT & BACKUP IMPORT =====
sqlDbRouter.get(
  "/admin/snapshot",
  requireAdminAuth,
  async (_req: AuthRequest, res: Response) => {
    try {
      const snapshot = await getAdminSystemSnapshot();
      res.json({ status: "success", ...snapshot });
    } catch (err) {
      console.error("[SQL API] GET /admin/snapshot failed:", err);
      res.status(500).json({ error: "Không thể tải toàn bộ dữ liệu thống kê." });
    }
  }
);

sqlDbRouter.post(
  "/admin/forensic-commit",
  requireAdminAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body || {}) as {
        userUpdates?: ForensicCommitUserItem[];
        orphanReassignments?: ForensicOrphanReassignment[];
      };
      const userUpdates = Array.isArray(body.userUpdates) ? body.userUpdates : [];
      const orphanReassignments = Array.isArray(body.orphanReassignments)
        ? body.orphanReassignments
        : [];

      if (userUpdates.length === 0 && orphanReassignments.length === 0) {
        res.status(400).json({ error: "Không có thay đổi nào cần ghi." });
        return;
      }

      const result = await commitForensicRecoveryTransaction({
        userUpdates,
        orphanReassignments,
        adminEmail: req.user?.email || "admin",
      });
      res.json({ status: "success", ...result });
    } catch (err) {
      console.error("[SQL API] POST /admin/forensic-commit failed:", err);
      res.status(500).json({ error: "Không thể ghi bản khôi phục lên máy chủ." });
    }
  }
);

sqlDbRouter.post(
  "/admin/import-backup",
  requireAdminAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      // Support both { users: [...] } and full bundle { users, readingSessions, ... }
      const bundle = {
        users: Array.isArray(body.users)
          ? (body.users as Record<string, unknown>[])
          : undefined,
        readingSessions: Array.isArray(body.readingSessions)
          ? (body.readingSessions as Record<string, unknown>[])
          : Array.isArray(body.reading_sessions)
          ? (body.reading_sessions as Record<string, unknown>[])
          : undefined,
        paperReadingSessions: Array.isArray(body.paperReadingSessions)
          ? (body.paperReadingSessions as Record<string, unknown>[])
          : Array.isArray(body.paper_reading_sessions)
          ? (body.paper_reading_sessions as Record<string, unknown>[])
          : undefined,
        readingJournals: Array.isArray(body.readingJournals)
          ? (body.readingJournals as Record<string, unknown>[])
          : Array.isArray(body.reading_journals)
          ? (body.reading_journals as Record<string, unknown>[])
          : undefined,
        khktRegistrations: Array.isArray(body.khktRegistrations)
          ? (body.khktRegistrations as Record<string, unknown>[])
          : Array.isArray(body.khkt_registrations)
          ? (body.khkt_registrations as Record<string, unknown>[])
          : undefined,
        publishedBooks: Array.isArray(body.publishedBooks)
          ? (body.publishedBooks as Record<string, unknown>[])
          : Array.isArray(body.published_books)
          ? (body.published_books as Record<string, unknown>[])
          : undefined,
        readingProgress: Array.isArray(body.readingProgress)
          ? (body.readingProgress as Record<string, unknown>[])
          : Array.isArray(body.reading_progress)
          ? (body.reading_progress as Record<string, unknown>[])
          : undefined,
        adminBookDrafts: Array.isArray(body.adminBookDrafts)
          ? (body.adminBookDrafts as Record<string, unknown>[])
          : Array.isArray(body.admin_book_drafts)
          ? (body.admin_book_drafts as Record<string, unknown>[])
          : undefined,
        bookChapters: Array.isArray(body.bookChapters)
          ? (body.bookChapters as Record<string, unknown>[])
          : Array.isArray(body.book_chapters)
          ? (body.book_chapters as Record<string, unknown>[])
          : undefined,
      };

      const counts = await importBackupBundle(bundle);
      res.json({ status: "success", imported: counts });
    } catch (err) {
      console.error("[SQL API] POST /admin/import-backup failed:", err);
      res.status(500).json({ error: "Không thể nhập tệp sao lưu vào hệ thống." });
    }
  }
);
