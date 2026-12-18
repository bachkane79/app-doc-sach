import { asyncRoute } from "../http.ts";
import { readDocument, writeDocument } from "../../src/db/documentStore.ts";
import { Router, Request, Response } from "express";
import fs from "fs";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import {
  authenticateToken,
  requireAdmin,
  AdminRequest,
  getAuthorizedAdminEmails,
} from "./adminAuth";
import {
  listAdminBookDrafts,
  getAdminBookDraft,
  upsertAdminBookDraft,
  deleteAdminBookDraft,
  listPublishedBooksCms,
  upsertPublishedBookCms,
  deletePublishedBookCms,
  listBookChapters,
  getBookChapter,
  upsertBookChapter,
  replaceAllBookChapters,
  deleteBookChapterAndReorder,
} from "../../src/db/bookCmsRepository.ts";
import {
  listAllUsers as listAllSqlUsers,
  listRegistrations as listSqlRegistrations,
} from "../../src/db/repository.ts";
import {
  saveOriginalPdfFile,
  saveCoverImage,
} from "./storageService";
import {
  startPdfConversionJob,
  getConversionJobStatus,
  DraftChapterData,
} from "./conversionService";
import { cleanAndNormalizeVietnamese } from "../catalog/pdfExtractor";
import {
  loadUserUploadedBooks,
  deleteUserUploadedBook,
} from "../catalog/userBookStore";
import {
  loadUsers,
  saveUsers,
  hashPassword,
  bumpPasswordVersion,
  createSessionToken,
  toPublicUser,
  isUsingDefaultPassword,
  SHARED_DEFAULT_PASSWORD,
  OWNER_ADMIN_EMAIL,
  StoredUser,
  UserRole,
} from "../auth/authService";
import { INITIAL_BOOKS } from "../../src/data/sampleBooks";
import { UNABRIDGED_BOOKS } from "../../src/data/unabridgedBooks";
import { pool } from "../../src/db/index.ts";
import { getVietnamDateKey, shiftVietnamDateKey } from "../../src/utils/vietnamTime.ts";
import type { Book } from "../../src/types";

export const adminRouter = Router();

const DATA_DIR = path.join(process.cwd(), "data");
const NOTIFICATIONS_FILE = path.join(DATA_DIR, "global_notifications.json");

export type NotificationCategory = "info" | "warning" | "urgent";

export interface GlobalNotificationItem {
  id: string;
  title: string;
  content: string;
  category: NotificationCategory;
  isActive: boolean;
  createdAt: string;
  createdBy?: string;
}

function createInitialNotifications(): GlobalNotificationItem[] {
  const now = new Date().toISOString();
  return [
    {
      id: "notif-welcome-readplus",
      title: "Chào mừng bạn đến với Không Gian Đọc READ+ AI SPACE",
      content:
        "Khám phá kho tàng tác phẩm văn học kinh điển nguyên bản, tải sách PDF cá nhân với bộ kiểm duyệt AI thông minh và cùng lan tỏa văn hóa đọc mỗi ngày.",
      category: "info",
      isActive: true,
      createdAt: now,
      createdBy: OWNER_ADMIN_EMAIL,
    },
    {
      id: "notif-challenge-week",
      title: "Phát động Thử thách Đọc sách 20 phút mỗi ngày",
      content:
        "Hãy duy trì chuỗi ngày đọc sách liên tiếp (Reading Streak) và ghi chép cảm nhận vào Nhật ký đọc để rèn luyện tư duy phản biện sâu sắc.",
      category: "info",
      isActive: true,
      createdAt: now,
      createdBy: OWNER_ADMIN_EMAIL,
    },
  ];
}

export async function loadGlobalNotifications(): Promise<GlobalNotificationItem[]> {
return await readDocument<GlobalNotificationItem[]>("notifications", createInitialNotifications(), NOTIFICATIONS_FILE);
}

export async function saveGlobalNotifications(items: GlobalNotificationItem[]): Promise<void> {
await writeDocument("notifications", items);
}

export interface GlobalReadingSettings {
  afkEnabled: boolean;
  updatedAt: string;
  updatedBy?: string;
}

export async function loadGlobalReadingSettings(): Promise<GlobalReadingSettings> {
  const now = new Date().toISOString();
  const stored = await readDocument<Partial<GlobalReadingSettings>>("reading_settings", {
    afkEnabled: true,
    updatedAt: now,
  });
  return {
    afkEnabled: typeof stored?.afkEnabled === "boolean" ? stored.afkEnabled : true,
    updatedAt: typeof stored?.updatedAt === "string" && stored.updatedAt ? stored.updatedAt : now,
    updatedBy: typeof stored?.updatedBy === "string" ? stored.updatedBy : undefined,
  };
}

export async function saveGlobalReadingSettings(
  afkEnabled: boolean,
  updatedBy?: string
): Promise<GlobalReadingSettings> {
  const next: GlobalReadingSettings = {
    afkEnabled: Boolean(afkEnabled),
    updatedAt: new Date().toISOString(),
    updatedBy,
  };
  await writeDocument("reading_settings", next);
  return next;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

export async function generateWithFallback(
  ai: GoogleGenAI,
  contents: string,
  systemInstruction?: string
): Promise<string> {
  const models = ["gemini-4-hydrogen", "gemini-3.1-flash-lite"];
  let lastError: any = null;

  for (const model of models) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents,
        ...(systemInstruction
          ? {
              config: {
                systemInstruction,
              },
            }
          : {}),
      });
      if (response && response.text) {
        return response.text;
      }
    } catch (err: any) {
      lastError = err;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw lastError || new Error("Không thể kết nối tới Gemini AI lúc này.");
}

// ==========================================
// 1. KIỂM TRA QUYỀN QUẢN TRỊ VIÊN
// ==========================================
adminRouter.get("/check", asyncRoute(async (req: Request, res: Response) => {
  const user = await authenticateToken(req);
  if (!user) {
    return res.json({
      authenticated: false,
      isAdmin: false,
      message: "Chưa đăng nhập hoặc token không hợp lệ",
    });
  }

  return res.json({
    authenticated: true,
    uid: user.uid,
    email: user.email,
    isAdmin: user.isAdmin,
    authorizedEmailsCount: getAuthorizedAdminEmails().length,
  });
}));

// ============================================================================
// MODULE 1: DASHBOARD THỐNG KÊ (TỔNG QUAN) — GET /api/admin/overview
// ============================================================================
adminRouter.get("/overview", requireAdmin, asyncRoute(async (_req: AdminRequest, res: Response) => {
  try {
    const users = (await loadUsers());
    const uploadedBooks = (await loadUserUploadedBooks());
    const notifications = (await loadGlobalNotifications());
    const defaultBooks = await readDocument<Book[]>("default_catalog", INITIAL_BOOKS);
    const publishedBooks = await listPublishedBooksCms();

    const defaultIds = new Set(defaultBooks.map((b) => b.id));
    UNABRIDGED_BOOKS.forEach((b) => defaultIds.add(b.id));
    uploadedBooks.forEach((b) => defaultIds.add(b.id));
    publishedBooks.forEach((b) => { if (b.isPublic !== false) defaultIds.add(String(b.id)); });

    const daysOfWeek = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
    const today = getVietnamDateKey();
    const firstDay = shiftVietnamDateKey(today, -6);
    const { rows } = await pool.query<{ date_iso: string; reads: number }>(`
      select date_iso, count(*)::int as reads from (
        select date_iso from reading_sessions where minutes > 0 and date_iso between $1 and $2
        union all
        select reading_date from paper_reading_sessions where duration_minutes > 0 and reading_date between $1 and $2
      ) matches group by date_iso`, [firstDay, today]);
    const readsByDate = new Map(rows.map(row => [row.date_iso, row.reads]));
    const uploadsByDate = new Map<string, number>();
    for (const book of uploadedBooks) {
      const timestamp = book.uploadedAt || book.publishedAt;
      const date = timestamp ? new Date(timestamp) : null;
      if (!date || Number.isNaN(date.getTime())) continue;
      const dateIso = getVietnamDateKey(date);
      uploadsByDate.set(dateIso, (uploadsByDate.get(dateIso) || 0) + 1);
    }

    const chartData = Array.from({ length: 7 }, (_, i) => {
      const dateIso = shiftVietnamDateKey(today, i - 6);
      const [, month, day] = dateIso.split("-");
      const dayLabel = daysOfWeek[new Date(`${dateIso}T00:00:00Z`).getUTCDay()];
      const dateStr = `${day}/${month}`;
      return {
        name: `${dayLabel} (${dateStr})`,
        dateIso,
        date: dateStr,
        uploads: uploadsByDate.get(dateIso) || 0,
        reads: readsByDate.get(dateIso) || 0,
      };
    });

    return res.json({
      stats: {
        totalReaders: users.filter(user => user.role !== "admin" && user.role !== "guest").length,
        totalBooks: defaultIds.size,
        userUploadedBooksCount: uploadedBooks.length,
        notificationsSentCount: notifications.length,
      },
      chartData,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// ============================================================================
// MODULE 2: QUẢN LÝ KHO SÁCH ĐÃ TẢI LÊN (DIRECT APPROVED ADMIN BOOKS)
// ============================================================================
adminRouter.get("/uploaded-books", requireAdmin, asyncRoute(async (_req: AdminRequest, res: Response) => {
  try {
    const uploadedBooks = (await loadUserUploadedBooks());
    const users = (await loadUsers());
    const userMap = new Map(users.map((u) => [u.id, u]));

    const enrichedBooks = uploadedBooks.map((book) => {
      const uploader = book.userId ? userMap.get(book.userId) : undefined;

      return {
        ...book,
        status: "approved",
        isVerified: true,
        isVerifiedAuthentic: true,
        isPublic: true,
        uploaderName: uploader ? uploader.name : book.penName || "Quản trị viên READ+",
        uploaderEmail: uploader ? uploader.email : OWNER_ADMIN_EMAIL,
        uploadedDate: book.uploadedAt || book.publishedAt || book.lastReadAt || new Date().toISOString(),
        aiModerationStatus: "valid" as const,
        aiModerationReport: {
          isBook: true,
          statusLabel: "Đã duyệt & Công khai",
          confidenceScore: "100%",
          verificationSource:
            book.verificationSource ||
            book.originalSource ||
            "Tải lên bởi Quản trị viên (Admin) — Công khai trực tiếp",
          authenticityDetails:
            book.authenticityDetails ||
            `Tác phẩm "${book.title}" của tác giả "${book.author}" được Quản trị viên tải lên và hiển thị trực tiếp trong thư viện đọc chung (status = 'approved', isVerified = true).`,
          warnings: [],
          totalPages: book.totalPages || book.pages?.length || 1,
          totalWords:
            book.totalWords ||
            (book.pages || []).reduce(
              (acc, p) => acc + (p.content ? p.content.split(/\s+/).length : 0),
              0
            ),
          sampleExcerpt:
            book.pages && book.pages.length > 0
              ? (book.pages[0].content || "").slice(0, 600)
              : book.description || "",
        },
      };
    });

    return res.json({ books: enrichedBooks });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

adminRouter.delete("/uploaded-books/:id", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const bookId = String(req.params.id || "").trim();
    if (!bookId) {
      return res.status(400).json({ error: "Thiếu ID sách cần xóa." });
    }
    const deleted = (await deleteUserUploadedBook(bookId));
    const remaining = (await loadUserUploadedBooks());
    return res.json({
      success: true,
      deleted,
      bookId,
      remainingCount: remaining.length,
      message: "Đã xóa/gỡ bỏ sách khỏi hệ thống thành công.",
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// ============================================================================
// MODULE 3: QUẢN LÝ ĐỘC GIẢ (USER MANAGEMENT)
// ============================================================================
function toAdminUserView(user: StoredUser) {
  return {
    ...toPublicUser(user),
    usesDefaultPassword: isUsingDefaultPassword(user),
    hasLocalAuthAccount: true,
  };
}

adminRouter.get("/users", requireAdmin, asyncRoute(async (_req: AdminRequest, res: Response) => {
  try {
    const localUsers = (await loadUsers()).map(toAdminUserView);
    const byKey = new Map<string, ReturnType<typeof toAdminUserView>>();

    for (const u of localUsers) {
      const key = (u.email || u.id).toLowerCase().trim();
      byKey.set(key, u);
    }

    try {
      const sqlUsers = await listAllSqlUsers();
      for (const row of sqlUsers) {
        if (!row || row.mergedIntoUid) continue;
        const uid = String(row.uid || row.id || "").trim();
        if (!uid) continue;
        const email = String(row.email || "").trim().toLowerCase();
        const key = email || uid.toLowerCase();
        if (byKey.has(key)) {
          const existing = byKey.get(key)!;
          existing.readingStreak = Math.max(
            Number(existing.readingStreak) || 0,
            Number(row.readingStreak) || 0
          );
          continue;
        }
        const rawRole = String(row.role || "reader").toLowerCase();
        const normalizedRole: UserRole =
          rawRole === "admin" ? "admin" : rawRole === "guest" ? "guest" : "reader";
        byKey.set(key, {
          id: uid,
          uid,
          name: String(row.name || email || uid),
          displayName: String(row.name || email || uid),
          email: email || `${uid}@readplus.local`,
          role: normalizedRole,
          avatar: String(row.avatar || ""),
          photoURL: String(row.avatar || ""),
          readingStreak: Number(row.readingStreak) || 0,
          dailyReadingGoalMinutes: 20,
          preferredTheme: "light",
          mustChangePassword: Boolean(row.mustChangePassword),
          usesDefaultPassword: false,
          hasLocalAuthAccount: false,
          isBanned: false,
          createdAt: String(row.createdAt || new Date().toISOString()),
          lastLoginAt: String(row.updatedAt || row.createdAt || new Date().toISOString()),
        });
      }
    } catch (sqlErr) {
      console.warn("[AdminUsers] Không thể đọc thêm users từ Cloud SQL:", sqlErr);
    }

    try {
      const khktRegs = await listSqlRegistrations();
      for (const reg of khktRegs) {
        if (!reg) continue;
        const regEmail = String(reg.email || "").trim().toLowerCase();
        if (!regEmail.includes("@") || regEmail.endsWith("@readplus.local")) continue;
        if (byKey.has(regEmail)) continue;
        const regCccd = String(reg.cccdNumber || "").replace(/\D/g, "");
        const regUid = String(
          reg.uid || (regCccd.length >= 6 ? `khkt-cccd-${regCccd}` : reg.id) || ""
        ).trim();
        if (!regUid) continue;
        const regName = String(reg.studentName || reg.name || regEmail).trim() || regEmail;
        byKey.set(regEmail, {
          id: regUid,
          uid: regUid,
          name: regName,
          displayName: regName,
          email: regEmail,
          role: "reader",
          avatar: "",
          photoURL: "",
          readingStreak: 1,
          dailyReadingGoalMinutes: 20,
          preferredTheme: "light",
          mustChangePassword: false,
          usesDefaultPassword: false,
          hasLocalAuthAccount: false,
          isBanned: false,
          createdAt: String(reg.submittedAt || reg.createdAt || new Date().toISOString()),
          lastLoginAt: String(reg.updatedAt || reg.submittedAt || new Date().toISOString()),
        });
      }
    } catch (regErr) {
      console.warn("[AdminUsers] Không thể đọc thêm khkt_registrations từ Cloud SQL:", regErr);
    }

    const users = Array.from(byKey.values());
    const defaultPasswordCount = users.filter((u) => u.usesDefaultPassword).length;
    return res.json({ users, defaultPasswordCount });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

adminRouter.put("/users/:id/role", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const targetId = String(req.params.id || "").trim();
    const { role } = req.body || {};
    const users = (await loadUsers());
    const idx = users.findIndex((u) => u.id === targetId);
    if (idx === -1) {
      return res.status(404).json({ error: "Không tìm thấy người dùng." });
    }

    const user = users[idx];
    if (user.email.toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase() && role !== "admin") {
      return res.status(400).json({
        error: "Không thể hạ quyền Quản trị viên của tài khoản Chủ sở hữu hệ thống.",
      });
    }

    const nextRole: UserRole =
      role === "admin" || role === "reader"
        ? role
        : user.role === "admin"
        ? "reader"
        : "admin";

    user.role = nextRole;
    users[idx] = user;
    (await saveUsers(users));

    return res.json({
      success: true,
      user: toAdminUserView(user),
      message: `Đã cập nhật vai trò của ${user.name} thành ${
        nextRole === "admin" ? "Quản trị viên (Admin)" : "Độc giả (Reader)"
      }.`,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

adminRouter.put("/users/:id/ban", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const targetId = String(req.params.id || "").trim();
    const { isBanned } = req.body || {};
    const users = (await loadUsers());
    const idx = users.findIndex((u) => u.id === targetId);
    if (idx === -1) {
      return res.status(404).json({ error: "Không tìm thấy người dùng." });
    }

    const user = users[idx];
    if (user.email.toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase()) {
      return res.status(400).json({
        error: "Không thể khóa tài khoản Chủ sở hữu hệ thống.",
      });
    }

    const nextBanned = typeof isBanned === "boolean" ? isBanned : !Boolean(user.isBanned);
    user.isBanned = nextBanned;
    users[idx] = user;
    (await saveUsers(users));

    return res.json({
      success: true,
      user: toAdminUserView(user),
      message: nextBanned
        ? `Đã khóa tài khoản ${user.name} (${user.email}). Người dùng này sẽ không thể đăng nhập.`
        : `Đã mở khóa tài khoản ${user.name} (${user.email}).`,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// ============================================================================
// MODULE 4: HỆ THỐNG THÔNG BÁO TOÀN CỤC AI (AI GLOBAL NOTIFICATION)
// ============================================================================
adminRouter.get("/notifications", requireAdmin, asyncRoute(async (_req: AdminRequest, res: Response) => {
  try {
    const notifications = (await loadGlobalNotifications());
    return res.json({ notifications });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

async function findOrProvisionAuthUser(
  users: StoredUser[],
  opts: { targetId?: string; email?: string; defaultMustChange: boolean }
): Promise<StoredUser | null> {
  const cleanId = String(opts.targetId || "").trim();
  const cleanEmail = String(opts.email || "").trim().toLowerCase();

  const existing = users.find(
    (u) =>
      (cleanId && u.id === cleanId) ||
      (cleanEmail && String(u.email || "").trim().toLowerCase() === cleanEmail)
  );
  if (existing) {
    return existing;
  }

  let sqlMatch: Record<string, unknown> | undefined;
  try {
    const sqlUsers = await listAllSqlUsers();
    sqlMatch = sqlUsers.find((row) => {
      if (!row || row.mergedIntoUid) return false;
      const rowUid = String(row.uid || row.id || "").trim();
      const rowEmail = String(row.email || "").trim().toLowerCase();
      return (
        (cleanId && rowUid === cleanId) ||
        (cleanEmail && rowEmail === cleanEmail)
      );
    });
  } catch {
    // Ignore SQL lookup error if local auth user is missing
  }

  const sqlEmail = String(sqlMatch?.email || "").trim().toLowerCase();
  if (sqlMatch) {
    const resolvedSqlEmail = (sqlEmail || cleanEmail).trim().toLowerCase();
    if (!resolvedSqlEmail.includes("@") || resolvedSqlEmail.endsWith("@readplus.local")) {
      return null;
    }
    const now = new Date().toISOString();
    const sqlName = String(sqlMatch.name || resolvedSqlEmail).trim() || resolvedSqlEmail;
    const provisioned: StoredUser = {
      id:
        String(sqlMatch.uid || sqlMatch.id || cleanId).trim() ||
        cleanId ||
        `user-${Date.now()}`,
      name: sqlName,
      email: resolvedSqlEmail,
      passwordHash: "",
      passwordSalt: "",
      role: "reader",
      avatar:
        String(sqlMatch.avatar || "").trim() ||
        `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(sqlName)}&backgroundColor=e0e7ff`,
      readingStreak: Number(sqlMatch.readingStreak) || 1,
      dailyReadingGoalMinutes: 20,
      preferredTheme: "sepia",
      isBanned: false,
      mustChangePassword: opts.defaultMustChange,
      createdAt: String(sqlMatch.createdAt || now),
      lastLoginAt: String(sqlMatch.updatedAt || now),
    };
    users.push(provisioned);
    return provisioned;
  }

  let regMatch: Record<string, unknown> | undefined;
  try {
    const embeddedDigits =
      cleanId.startsWith("khkt-cccd-") || cleanId.startsWith("khkt-reg-")
        ? cleanId.replace(/^khkt-(?:cccd|reg)-/, "").replace(/\D/g, "")
        : "";
    const regs = await listSqlRegistrations();
    regMatch = regs.find((row) => {
      if (!row) return false;
      const rowUid = String(row.uid || "").trim();
      const rowId = String(row.id || "").trim();
      const rowEmail = String(row.email || "").trim().toLowerCase();
      const rowCccd = String(row.cccdNumber || "").replace(/\D/g, "");
      return (
        (cleanId && (rowUid === cleanId || rowId === cleanId)) ||
        (embeddedDigits.length >= 6 && rowCccd === embeddedDigits) ||
        (cleanEmail && rowEmail === cleanEmail)
      );
    });
  } catch {
    // Ignore SQL lookup error if KHKT registrations lookup fails
  }

  if (!regMatch) {
    return null;
  }

  const regEmail = String(regMatch.email || cleanEmail || "").trim().toLowerCase();
  if (!regEmail.includes("@") || regEmail.endsWith("@readplus.local")) {
    return null;
  }

  const now = new Date().toISOString();
  const regCccd = String(regMatch.cccdNumber || "").replace(/\D/g, "");
  const regName = String(regMatch.studentName || regMatch.name || regEmail).trim() || regEmail;
  const regId =
    String(
      regMatch.uid ||
        (regCccd.length >= 6 ? `khkt-cccd-${regCccd}` : regMatch.id) ||
        cleanId
    ).trim() ||
    cleanId ||
    `user-${Date.now()}`;
  const provisioned: StoredUser = {
    id: regId,
    name: regName,
    email: regEmail,
    passwordHash: "",
    passwordSalt: "",
    role: "reader",
    avatar: `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(regName)}&backgroundColor=e0e7ff`,
    readingStreak: 1,
    dailyReadingGoalMinutes: 20,
    preferredTheme: "sepia",
    isBanned: false,
    mustChangePassword: opts.defaultMustChange,
    createdAt: String(regMatch.submittedAt || regMatch.createdAt || now),
    lastLoginAt: String(regMatch.updatedAt || regMatch.submittedAt || now),
  };
  users.push(provisioned);
  return provisioned;
}

// Reset a user's password back to the shared initial password and force a change.
adminRouter.post("/users/reset-password", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  const { email, id } = (req.body || {}) as { email?: unknown; id?: unknown };
  const cleanEmail = String(email || "").trim().toLowerCase();
  const targetId = String(id || "").trim();
  if (!cleanEmail && !targetId) {
    return res.status(400).json({ error: "Thiếu email hoặc mã người dùng." });
  }
  if (
    cleanEmail === OWNER_ADMIN_EMAIL.toLowerCase() &&
    req.adminUser?.email?.toLowerCase() !== OWNER_ADMIN_EMAIL.toLowerCase()
  ) {
    return res.status(403).json({
      error: "Chỉ Chủ sở hữu hệ thống mới được đặt lại mật khẩu của tài khoản này.",
    });
  }

  const users = await loadUsers();
  const user = await findOrProvisionAuthUser(users, {
    targetId,
    email: cleanEmail,
    defaultMustChange: true,
  });
  if (!user) {
    return res.status(404).json({ error: "Không tìm thấy tài khoản có email hợp lệ để đặt lại mật khẩu." });
  }
  if (
    user.email.toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase() &&
    req.adminUser?.email?.toLowerCase() !== OWNER_ADMIN_EMAIL.toLowerCase()
  ) {
    return res.status(403).json({
      error: "Chỉ Chủ sở hữu hệ thống mới được đặt lại mật khẩu của tài khoản này.",
    });
  }
  const { hash, salt } = hashPassword(SHARED_DEFAULT_PASSWORD);
  user.passwordHash = hash;
  user.passwordSalt = salt;
  user.mustChangePassword = true;
  bumpPasswordVersion(user);
  await saveUsers(users);
  return res.json({
    success: true,
    email: user.email,
    user: toAdminUserView(user),
    message: `Đã đặt lại mật khẩu của ${user.email} về mật khẩu chung và yêu cầu đổi ngay khi đăng nhập.`,
  });
}));

// Change a user's password directly by Admin (supports local auth users or provisioning password for SQL-only/KHKT email users).
adminRouter.put("/users/:id/password", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  const targetId = String(req.params.id || "").trim();
  const { newPassword, mustChangePassword, email } = (req.body || {}) as {
    newPassword?: unknown;
    mustChangePassword?: unknown;
    email?: unknown;
  };
  if (typeof newPassword !== "string" || newPassword.length < 8) {
    return res.status(400).json({ error: "Mật khẩu mới phải có ít nhất 8 ký tự." });
  }
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (
    cleanEmail === OWNER_ADMIN_EMAIL.toLowerCase() &&
    req.adminUser?.email?.toLowerCase() !== OWNER_ADMIN_EMAIL.toLowerCase()
  ) {
    return res.status(403).json({
      error: "Chỉ Chủ sở hữu hệ thống mới được đổi mật khẩu của tài khoản này.",
    });
  }

  const users = await loadUsers();
  const target = await findOrProvisionAuthUser(users, {
    targetId,
    email: cleanEmail,
    defaultMustChange: Boolean(mustChangePassword),
  });
  if (!target) {
    return res.status(404).json({
      error: "Không tìm thấy tài khoản có email hợp lệ để đặt mật khẩu.",
    });
  }

  if (
    target.email.toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase() &&
    req.adminUser?.email?.toLowerCase() !== OWNER_ADMIN_EMAIL.toLowerCase()
  ) {
    return res.status(403).json({
      error: "Chỉ Chủ sở hữu hệ thống mới được đổi mật khẩu của tài khoản này.",
    });
  }

  const { hash, salt } = hashPassword(newPassword);
  target.passwordHash = hash;
  target.passwordSalt = salt;
  target.mustChangePassword = Boolean(mustChangePassword);
  bumpPasswordVersion(target);
  await saveUsers(users);

  const isEditingSelf =
    req.adminUser?.uid === target.id ||
    (Boolean(req.adminUser?.email) &&
      req.adminUser!.email!.toLowerCase() === target.email.toLowerCase());

  return res.json({
    success: true,
    ...(isEditingSelf ? { token: createSessionToken(target) } : {}),
    user: toAdminUserView(target),
    message: `Đã đổi mật khẩu cho ${target.email} thành công.`,
  });
}));

// Lấy và cập nhật trạng thái bật/tắt AFK toàn hệ thống cho mọi tài khoản
adminRouter.get("/settings/afk", requireAdmin, asyncRoute(async (_req: AdminRequest, res: Response) => {
  try {
    const settings = await loadGlobalReadingSettings();
    return res.json({ success: true, settings });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

adminRouter.put("/settings/afk", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    if (typeof req.body?.afkEnabled !== "boolean") {
      return res.status(400).json({ error: "Giá trị afkEnabled không hợp lệ." });
    }
    const settings = await saveGlobalReadingSettings(
      req.body.afkEnabled,
      req.adminUser?.email || OWNER_ADMIN_EMAIL
    );
    return res.json({
      success: true,
      settings,
      message: settings.afkEnabled
        ? "Đã BẬT tính năng tự động tạm dừng AFK cho mọi tài khoản."
        : "Đã TẮT tính năng AFK cho mọi tài khoản.",
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

adminRouter.post("/notifications", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const { title, content, category, isActive } = req.body || {};
    const cleanTitle = String(title || "").trim();
    const cleanContent = String(content || "").trim();
    if (!cleanTitle || !cleanContent) {
      return res.status(400).json({ error: "Vui lòng nhập đầy đủ Tiêu đề và Nội dung thông báo." });
    }

    const validCategory: NotificationCategory =
      category === "warning" || category === "urgent" || category === "info"
        ? category
        : "info";

    const newItem: GlobalNotificationItem = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle,
      content: cleanContent,
      category: validCategory,
      isActive: isActive !== undefined ? Boolean(isActive) : true,
      createdAt: new Date().toISOString(),
      createdBy: req.adminUser?.email || OWNER_ADMIN_EMAIL,
    };

    const current = (await loadGlobalNotifications());
    current.unshift(newItem);
    (await saveGlobalNotifications(current));

    return res.status(201).json({
      success: true,
      notification: newItem,
      notifications: current,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

adminRouter.put("/notifications/:id/toggle", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const targetId = String(req.params.id || "").trim();
    const current = (await loadGlobalNotifications());
    const idx = current.findIndex((n) => n.id === targetId);
    if (idx === -1) {
      return res.status(404).json({ error: "Không tìm thấy thông báo." });
    }

    const item = current[idx];
    item.isActive =
      typeof req.body?.isActive === "boolean" ? req.body.isActive : !item.isActive;
    current[idx] = item;
    (await saveGlobalNotifications(current));

    return res.json({
      success: true,
      notification: item,
      notifications: current,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

adminRouter.delete("/notifications/:id", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const targetId = String(req.params.id || "").trim();
    const current = (await loadGlobalNotifications());
    const next = current.filter((n) => n.id !== targetId);
    (await saveGlobalNotifications(next));

    return res.json({
      success: true,
      notifications: next,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// POST /api/admin/ai/draft-notification — AI Notification Writer
adminRouter.post("/ai/draft-notification", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const { rawIdea, category } = req.body || {};
    const idea = String(rawIdea || "").trim();
    if (!idea) {
      return res.status(400).json({ error: "Vui lòng nhập ý chính để AI soạn thông báo." });
    }

    const systemPrompt = `
Bạn là Chuyên gia Truyền thông & Biên tập viên Văn hóa Đọc của nền tảng học thuật "READ+ Không Gian Đọc".
Nhiệm vụ của bạn là nhận một ý tưởng ngắn gọn từ Quản trị viên và viết lại thành một thông báo toàn cục thật chuyên nghiệp, truyền cảm hứng, mượt mà, lịch sự và giàu tinh thần văn hóa đọc.

Yêu cầu bắt buộc trả về ĐÚNG định dạng JSON thuần túy (không bọc trong markdown \`\`\`json):
{
  "title": "Tiêu đề thông báo trang trọng, thu hút (tối đa 90 ký tự)",
  "content": "Nội dung thông báo chi tiết, rõ ràng, thân thiện với độc giả (2-4 câu văn mượt mà)",
  "category": "info" hoặc "warning" hoặc "urgent"
}
`.trim();

    const userPrompt = `Ý chính của Admin: "${idea}". Phân loại gợi ý: "${category || "tự động chọn"}". Hãy soạn thảo thông báo JSON.`;

    const ai = getGeminiClient();
    if (ai) {
      try {
        const rawText = await generateWithFallback(ai, userPrompt, systemPrompt);
        const cleaned = rawText
          .replace(/```json/gi, "")
          .replace(/```/g, "")
          .trim();
        const firstBrace = cleaned.indexOf("{");
        const lastBrace = cleaned.lastIndexOf("}");
        if (firstBrace !== -1 && lastBrace !== -1) {
          const parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
          return res.json({
            success: true,
            draft: {
              title: parsed.title || `Thông báo: ${idea}`,
              content:
                parsed.content ||
                `Kính gửi cộng đồng độc giả READ+, hệ thống xin thông báo: ${idea}. Trân trọng cảm ơn sự đồng hành của quý độc giả trên hành trình tri thức!`,
              category:
                parsed.category === "warning" || parsed.category === "urgent" || parsed.category === "info"
                  ? parsed.category
                  : category || "info",
            },
          });
        }
      } catch (aiErr: any) {
        console.warn("AI Notification Writer fallback triggered:", aiErr?.message);
      }
    }

    // Fallback thông minh nếu hết hạn mức Gemini API
    const lower = idea.toLowerCase();
    const detectedCat: NotificationCategory =
      lower.includes("khẩn") || lower.includes("ngay lập tức") || lower.includes("sự cố")
        ? "urgent"
        : lower.includes("bảo trì") || lower.includes("nâng cấp") || lower.includes("lưu ý")
        ? "warning"
        : (category as NotificationCategory) || "info";

    const fallbackTitle =
      detectedCat === "warning"
        ? `Thông báo Nâng cấp & Bảo trì Không Gian Đọc: ${idea}`
        : detectedCat === "urgent"
        ? `Thông báo Quan trọng từ Ban Quản trị READ+: ${idea}`
        : `Bản tin Không Gian Đọc READ+: ${idea}`;

    const fallbackContent =
      detectedCat === "warning"
        ? `Kính gửi quý độc giả yêu sách, nhằm mang lại trải nghiệm đọc mượt mà và ổn định hơn, hệ thống READ+ xin thông báo kế hoạch: ${idea}. Tiến độ đọc và tủ sách cá nhân của bạn luôn được lưu trữ an toàn. Trân trọng cảm ơn sự đồng hành của bạn!`
        : `Thân gửi cộng đồng bạn đọc READ+ Không Gian Đọc, Ban Quản trị xin trân trọng thông báo: ${idea}. Chúc bạn có những giờ phút thưởng thức tác phẩm thật sâu lắng và giàu cảm hứng tri thức!`;

    return res.json({
      success: true,
      draft: {
        title: fallbackTitle,
        content: fallbackContent,
        category: detectedCat,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// ==========================================
// 2. QUẢN LÝ BẢN NHÁP & SÁCH (CHỈ DÀNH CHO ADMIN)
// ==========================================

// Lấy danh sách tất cả bản nháp
adminRouter.get("/books/drafts", requireAdmin, asyncRoute(async (_req: AdminRequest, res: Response) => {
  try {
    const drafts = await listAdminBookDrafts();
    return res.json({ drafts });
  } catch (err: any) {
    console.error("Lỗi lấy danh sách drafts:", err);
    return res.status(500).json({ error: err.message });
  }
}));

// Lấy danh sách sách đã xuất bản
adminRouter.get("/books/published", requireAdmin, asyncRoute(async (_req: AdminRequest, res: Response) => {
  try {
    const published = await listPublishedBooksCms();
    return res.json({ published });
  } catch (err: any) {
    console.error("Lỗi lấy danh sách published books:", err);
    return res.status(500).json({ error: err.message });
  }
}));

// Tạo một bản nháp sách mới
adminRouter.post("/books/create-draft", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const { title, author, description, category, language, rightsBasis, customId } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ error: "Tiêu đề sách là bắt buộc." });
    }

    const bookId =
      customId && customId.trim()
        ? customId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "-")
        : `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    const existing = await getAdminBookDraft(bookId);
    if (existing) {
      return res.status(400).json({ error: "Mã định danh sách (ID) này đã tồn tại." });
    }

    const draftData = {
      id: bookId,
      title: title.trim(),
      author: (author || "Nhiều tác giả").trim(),
      description: (description || "").trim(),
      category: category || "Văn học kinh điển",
      language: language || "vi",
      rightsBasis: rightsBasis || "public_domain",
      coverUrl: "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800",
      status: "uploading",
      totalPages: 0,
      totalChapters: 0,
      totalWords: 0,
      version: 1,
      hasOriginalPdf: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const saved = await upsertAdminBookDraft(bookId, draftData);
    return res.json({ success: true, draft: saved });
  } catch (err: any) {
    console.error("Lỗi tạo bản nháp:", err);
    return res.status(500).json({ error: err.message });
  }
}));

// Cập nhật thông tin siêu dữ liệu (Metadata) của bản nháp
adminRouter.put("/books/:id/metadata", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const bookId = req.params.id;
    const { title, author, description, category, language, rightsBasis, coverUrl } = req.body;

    const existing = await getAdminBookDraft(bookId);
    if (!existing) {
      return res.status(404).json({ error: "Không tìm thấy bản nháp sách." });
    }

    const patch: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };
    if (title !== undefined) patch.title = String(title).trim();
    if (author !== undefined) patch.author = String(author).trim();
    if (description !== undefined) patch.description = String(description).trim();
    if (category !== undefined) patch.category = category;
    if (language !== undefined) patch.language = language;
    if (rightsBasis !== undefined) patch.rightsBasis = rightsBasis;
    if (coverUrl !== undefined) patch.coverUrl = coverUrl;

    await upsertAdminBookDraft(bookId, patch);
    return res.json({ success: true, patch });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// Tải file PDF gốc lên máy chủ và lưu trữ an toàn trong object storage
adminRouter.post("/books/:id/upload-pdf", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const bookId = req.params.id;
    const draft = await getAdminBookDraft(bookId);

    if (!draft) {
      return res.status(404).json({ error: "Không tìm thấy bản nháp sách." });
    }

    const version = (Number(draft.version) || 0) + 1;

    let buffer: Buffer;
    if (Buffer.isBuffer(req.body)) {
      buffer = req.body;
    } else if (req.body?.base64) {
      const b64 = String(req.body.base64).replace(/^data:application\/pdf;base64,/, "");
      buffer = Buffer.from(b64, "base64");
    } else {
      return res.status(400).json({ error: "Dữ liệu tệp PDF không hợp lệ (cần binary hoặc base64)." });
    }

    if (buffer.length === 0) {
      return res.status(400).json({ error: "Tệp PDF tải lên trống rỗng." });
    }

    const saved = await saveOriginalPdfFile(bookId, version, buffer);

    await upsertAdminBookDraft(bookId, {
      hasOriginalPdf: true,
      originalPdfUrl: saved.relativeUrl,
      originalPdfSize: saved.fileSize,
      version,
      status: "ready_for_conversion",
      updatedAt: new Date().toISOString(),
    });

    return res.json({
      success: true,
      message: `Đã lưu tệp PDF gốc an toàn (${(saved.fileSize / (1024 * 1024)).toFixed(2)} MB).`,
      version,
      fileSize: saved.fileSize,
    });
  } catch (err: any) {
    console.error("Lỗi upload PDF:", err);
    return res.status(500).json({ error: err.message });
  }
}));

// Tải ảnh bìa sách
adminRouter.post("/books/:id/upload-cover", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const bookId = req.params.id;
    const { base64, extension } = req.body;

    if (!base64) {
      return res.status(400).json({ error: "Thiếu dữ liệu ảnh bìa base64." });
    }

    const cleanB64 = String(base64).replace(/^data:image\/\w+;base64,/, "");
    const buffer = Buffer.from(cleanB64, "base64");

    const saved = await saveCoverImage(bookId, extension || "jpg", buffer);

    await upsertAdminBookDraft(bookId, {
      coverUrl: saved.url,
      updatedAt: new Date().toISOString(),
    });

    return res.json({ success: true, coverUrl: saved.url });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// Khởi chạy tiến trình chuyển đổi PDF sang các chương văn bản Reflow
adminRouter.post("/books/:id/start-conversion", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const bookId = req.params.id;
    const draft = await getAdminBookDraft(bookId);

    if (!draft) {
      return res.status(404).json({ error: "Không tìm thấy bản nháp sách." });
    }

    const version = Number(draft.version) || 1;
    const jobId = await startPdfConversionJob(bookId, version);

    return res.json({
      success: true,
      jobId,
      message: "Tiến trình chuyển đổi PDF đã được đưa vào hàng đợi.",
    });
  } catch (err: any) {
    console.error("Lỗi khởi chạy chuyển đổi:", err);
    return res.status(500).json({ error: err.message });
  }
}));

// Tra cứu tiến độ Job chuyển đổi
adminRouter.get("/jobs/:jobId", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const status = await getConversionJobStatus(req.params.jobId);
    if (!status) {
      return res.status(404).json({ error: "Không tìm thấy Job chuyển đổi." });
    }
    return res.json({ job: status });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// Lấy chi tiết bản nháp kèm danh sách chương
adminRouter.get("/books/:id/draft", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const bookId = req.params.id;
    const draft = await getAdminBookDraft(bookId);

    if (!draft) {
      return res.status(404).json({ error: "Không tìm thấy bản nháp sách." });
    }

    const chapters = await listBookChapters("draft", bookId, true);

    return res.json({
      draft: {
        ...draft,
        chapters,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// Cập nhật nội dung một chương cụ thể
adminRouter.put("/books/:id/chapters/:chapterId", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const { id: bookId, chapterId } = req.params;
    const { chapterTitle, content } = req.body;

    const chDoc = await getBookChapter("draft", bookId, chapterId);
    if (!chDoc) {
      return res.status(404).json({ error: "Không tìm thấy chương này." });
    }

    const normalizedContent = cleanAndNormalizeVietnamese(content || "");
    const wordCount = normalizedContent.split(/\s+/).filter(Boolean).length;

    await upsertBookChapter("draft", bookId, {
      ...chDoc,
      chapterTitle: chapterTitle ? String(chapterTitle).trim() : chDoc.chapterTitle,
      content: normalizedContent,
      wordCount,
    });

    const allChapters = await listBookChapters("draft", bookId, false);
    const totalWords = allChapters.reduce((acc, doc) => acc + (doc.wordCount || 0), 0);

    await upsertAdminBookDraft(bookId, {
      totalWords,
      updatedAt: new Date().toISOString(),
    });

    return res.json({ success: true, wordCount });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// Thêm một chương mới vào bản nháp
adminRouter.post("/books/:id/chapters", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const bookId = req.params.id;
    const { chapterTitle, content } = req.body;

    const existingChapters = await listBookChapters("draft", bookId, false);
    const nextOrder = existingChapters.length + 1;
    const newChId = `ch-${nextOrder}-${Date.now().toString(36).slice(-4)}`;

    const normalizedContent = cleanAndNormalizeVietnamese(content || "");
    const wordCount = normalizedContent.split(/\s+/).filter(Boolean).length;

    const newChapter: DraftChapterData = {
      id: newChId,
      order: nextOrder,
      chapterTitle: (chapterTitle || `Chương ${nextOrder}`).trim(),
      content: normalizedContent,
      wordCount,
      pageNumberStart: 1,
      pageNumberEnd: 1,
      updatedAt: new Date().toISOString(),
    };

    const savedChapter = await upsertBookChapter("draft", bookId, newChapter);

    await upsertAdminBookDraft(bookId, {
      totalChapters: nextOrder,
      updatedAt: new Date().toISOString(),
    });

    return res.json({ success: true, chapter: savedChapter });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// Xóa một chương khỏi bản nháp
adminRouter.delete("/books/:id/chapters/:chapterId", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const { id: bookId, chapterId } = req.params;
    const remaining = await deleteBookChapterAndReorder("draft", bookId, chapterId);

    await upsertAdminBookDraft(bookId, {
      totalChapters: remaining,
      updatedAt: new Date().toISOString(),
    });

    return res.json({ success: true, remaining });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// Tìm kiếm & Thay thế (Find & Replace) trên một chương hoặc toàn bộ cuốn sách
adminRouter.post("/books/:id/find-replace", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const bookId = req.params.id;
    const {
      searchText,
      replaceText,
      chapterId,
      isRegex,
      matchCase,
      previewOnly,
    } = req.body;

    if (!searchText || typeof searchText !== "string") {
      return res.status(400).json({ error: "Cần cung cấp từ khóa tìm kiếm." });
    }
    if (searchText.length > 200) {
      return res.status(400).json({ error: "Từ khóa tìm kiếm tối đa 200 ký tự." });
    }

    let queryChapters: DraftChapterData[];
    if (chapterId) {
      const singleDoc = await getBookChapter("draft", bookId, String(chapterId));
      if (!singleDoc) {
        return res.status(404).json({ error: "Không tìm thấy chương chỉ định." });
      }
      queryChapters = [singleDoc];
    } else {
      queryChapters = await listBookChapters("draft", bookId, true);
    }

    let regex: RegExp;
    try {
      if (isRegex) {
        regex = new RegExp(searchText, matchCase ? "g" : "gi");
      } else {
        const escaped = searchText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        regex = new RegExp(escaped, matchCase ? "g" : "gi");
      }
    } catch (e: any) {
      return res.status(400).json({ error: "Biểu thức Regular Expression không hợp lệ: " + e.message });
    }

    const previewResults: Array<{
      chapterId: string;
      chapterTitle: string;
      matchCount: number;
      snippets: string[];
    }> = [];

    let totalMatches = 0;
    const updates: Array<{ chapter: DraftChapterData; newContent: string; newWordCount: number }> = [];

    for (const data of queryChapters) {
      const content = data.content || "";
      const matches = content.match(regex);

      if (matches && matches.length > 0) {
        totalMatches += matches.length;
        const replacedContent = content.replace(regex, replaceText ?? "");

        const snippets: string[] = [];
        let m: RegExpExecArray | null;
        const regexClone = new RegExp(regex.source, regex.flags);
        while ((m = regexClone.exec(content)) !== null && snippets.length < 3) {
          const start = Math.max(0, m.index - 40);
          const end = Math.min(content.length, m.index + m[0].length + 40);
          snippets.push("..." + content.slice(start, end).replace(/\n/g, " ") + "...");
          if (m[0].length === 0) regexClone.lastIndex++;
          if (snippets.length >= 3) break;
        }

        previewResults.push({
          chapterId: data.id,
          chapterTitle: data.chapterTitle,
          matchCount: matches.length,
          snippets,
        });

        if (!previewOnly) {
          updates.push({
            chapter: data,
            newContent: cleanAndNormalizeVietnamese(replacedContent),
            newWordCount: replacedContent.split(/\s+/).filter(Boolean).length,
          });
        }
      }
    }

    if (!previewOnly && updates.length > 0) {
      for (const item of updates) {
        await upsertBookChapter("draft", bookId, {
          ...item.chapter,
          content: item.newContent,
          wordCount: item.newWordCount,
        });
      }
    }

    return res.json({
      success: true,
      totalMatches,
      previewResults,
      applied: !previewOnly,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// Nhập nội dung sạch từ TXT hoặc Markdown
adminRouter.post("/books/:id/import-text", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const bookId = req.params.id;
    const { text, splitByHeading } = req.body;

    if (!text || !String(text).trim()) {
      return res.status(400).json({ error: "Nội dung văn bản trống." });
    }

    const rawText = String(text);
    const newChapters: DraftChapterData[] = [];

    if (splitByHeading) {
      const parts = rawText.split(/(?:^|\n)(?=#+\s+|Chương\s+[0-9IVXLCDMivxlcdm]+|Hồi\s+[0-9]+)/i);
      let order = 1;
      for (const part of parts) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        const lines = trimmed.split("\n");
        const titleLine = lines[0].replace(/^#+\s*/, "").trim();
        const contentLines = lines.slice(1).join("\n").trim();

        newChapters.push({
          id: `ch-${order}`,
          order,
          chapterTitle: titleLine || `Chương ${order}`,
          content: cleanAndNormalizeVietnamese(contentLines || titleLine),
          wordCount: trimmed.split(/\s+/).filter(Boolean).length,
          pageNumberStart: order,
          pageNumberEnd: order,
          updatedAt: new Date().toISOString(),
        });
        order++;
      }
    }

    if (newChapters.length === 0) {
      newChapters.push({
        id: "ch-1",
        order: 1,
        chapterTitle: "Nội dung toàn văn",
        content: cleanAndNormalizeVietnamese(rawText),
        wordCount: rawText.split(/\s+/).filter(Boolean).length,
        pageNumberStart: 1,
        pageNumberEnd: 1,
        updatedAt: new Date().toISOString(),
      });
    }

    await replaceAllBookChapters("draft", bookId, newChapters);

    const totalWords = newChapters.reduce((acc, c) => acc + c.wordCount, 0);

    await upsertAdminBookDraft(bookId, {
      totalChapters: newChapters.length,
      totalWords,
      status: "ready",
      updatedAt: new Date().toISOString(),
    });

    return res.json({
      success: true,
      importedChapters: newChapters.length,
      totalWords,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));

// XUẤT BẢN SÁCH RA THƯ VIỆN CHUNG (PUBLISH)
adminRouter.post("/books/:id/publish", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const bookId = req.params.id;
    const draft = await getAdminBookDraft(bookId);

    if (!draft) {
      return res.status(404).json({ error: "Không tìm thấy bản nháp để xuất bản." });
    }

    const draftTitle = String(draft.title || "").trim();
    if (!draftTitle) {
      return res.status(400).json({ error: "Không thể xuất bản: Sách chưa có tiêu đề." });
    }
    if (!draft.rightsBasis) {
      return res.status(400).json({ error: "Cần khai báo căn cứ bản quyền/phân phối trước khi xuất bản." });
    }

    const draftChapters = await listBookChapters("draft", bookId, true);
    if (draftChapters.length === 0) {
      return res.status(400).json({ error: "Không thể xuất bản: Sách chưa có bất kỳ chương nội dung nào." });
    }

    const publishedBookData = {
      id: bookId,
      title: draftTitle,
      author: String(draft.author || "Nhiều tác giả"),
      description: String(draft.description || ""),
      category: String(draft.category || "Văn học kinh điển"),
      language: String(draft.language || "vi"),
      coverUrl: String(
        draft.coverUrl ||
          "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800"
      ),
      rightsBasis: draft.rightsBasis,
      hasOriginalPdf: Boolean(draft.hasOriginalPdf),
      originalPdfUrl: draft.originalPdfUrl || null,
      totalPages: Number(draft.totalPages) || draftChapters.length,
      totalChapters: draftChapters.length,
      totalWords: Number(draft.totalWords) || 0,
      status: "published",
      publishedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      publishedBy: req.adminUser?.email || "admin",
      version: Number(draft.version) || 1,
    };

    await upsertPublishedBookCms(bookId, publishedBookData);
    await replaceAllBookChapters("published", bookId, draftChapters);

    await upsertAdminBookDraft(bookId, {
      status: "published",
      publishedAt: new Date().toISOString(),
      publishedVersion: Number(draft.version) || 1,
      updatedAt: new Date().toISOString(),
    });

    return res.json({
      success: true,
      message: `Tác phẩm "${draftTitle}" đã được xuất bản thành công vào Thư viện chung!`,
      bookId,
    });
  } catch (err: any) {
    console.error("Lỗi xuất bản sách:", err);
    return res.status(500).json({ error: err.message });
  }
}));

// GỠ XUẤT BẢN SÁCH KHỎI THƯ VIỆN CHUNG (UNPUBLISH)
adminRouter.post("/books/:id/unpublish", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const bookId = req.params.id;
    await deletePublishedBookCms(bookId);

    const existingDraft = await getAdminBookDraft(bookId);
    if (existingDraft) {
      await upsertAdminBookDraft(bookId, {
        status: "ready",
        unpublishedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }

    return res.json({
      success: true,
      message: "Đã gỡ sách khỏi Thư viện chung. Độc giả bình thường không còn quyền xem cuốn sách này.",
    });
  } catch (err: any) {
    console.error("Lỗi gỡ xuất bản:", err);
    return res.status(500).json({ error: err.message });
  }
}));

// XÓA HOÀN TOÀN BẢN NHÁP
adminRouter.delete("/books/:id", requireAdmin, asyncRoute(async (req: AdminRequest, res: Response) => {
  try {
    const bookId = req.params.id;
    await deleteAdminBookDraft(bookId);

    return res.json({ success: true, message: "Đã xóa bản nháp sách." });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
}));
