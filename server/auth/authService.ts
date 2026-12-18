import { asyncRoute } from "../http.ts";
import { readDocument, writeDocument } from "../../src/db/documentStore.ts";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { Request, Response } from "express";
import { APP_ADMIN_ONLY, APP_ADMIN_ONLY_MESSAGE } from "../../src/utils/appAccess.ts";

export type UserRole = "admin" | "reader" | "guest";

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
  role: UserRole;
  avatar: string;
  readingStreak: number;
  dailyReadingGoalMinutes: number;
  preferredTheme: "light" | "dark" | "sepia";
  isBanned?: boolean;
  mustChangePassword?: boolean;
  passwordChangedAt?: number;
  createdAt: string;
  lastLoginAt: string;
}

export function bumpPasswordVersion(user: StoredUser): number {
  const next = Math.max(Date.now(), (Number(user.passwordChangedAt) || 0) + 1);
  user.passwordChangedAt = next;
  return next;
}

export interface PublicUserProfile {
  id: string;
  uid: string;
  name: string;
  displayName: string;
  email: string;
  role: UserRole;
  avatar: string;
  photoURL: string;
  readingStreak: number;
  dailyReadingGoalMinutes: number;
  preferredTheme: "light" | "dark" | "sepia";
  isBanned: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  lastLoginAt: string;
}

const DATA_DIR = path.join(process.cwd(), "data");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const PROGRESS_FILE = path.join(DATA_DIR, "user_reading_progress.json");
const TOKEN_SECRET =
  process.env.AUTH_TOKEN_SECRET || crypto.randomBytes(32).toString("hex");
const SESSION_COOKIE = "readplus_admin_session";

function sessionCookieOptions(req: Request) {
  return { httpOnly: true, secure: req.secure, sameSite: "strict" as const, path: "/" };
}

function setAdminSessionCookie(req: Request, res: Response, token: string) {
  res.cookie(SESSION_COOKIE, token, {
    ...sessionCookieOptions(req),
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

function cookieSessionToken(req: Request): string {
  const cookie = (req.headers.cookie || "").split(";").map(value => value.trim())
    .find(value => value.startsWith(`${SESSION_COOKIE}=`));
  return cookie?.slice(SESSION_COOKIE.length + 1) || "";
}

export const DEFAULT_ADMIN_EMAIL = "doanthanhsang26@gmail.com";
export const OWNER_ADMIN_EMAIL = "doanthanhsang26@gmail.com";
export const SECONDARY_ADMIN_EMAIL = "admin2@readplus.vn";
export const DEFAULT_READER_EMAIL = "reader@readplus.vn";
export const SHARED_DEFAULT_PASSWORD = "readplus2026";

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString("hex");
  const derivedKey = crypto.scryptSync(password, actualSalt, 64);
  return {
    hash: derivedKey.toString("hex"),
    salt: actualSalt,
  };
}

export function verifyPassword(password: string, storedHash: string, storedSalt: string): boolean {
  try {
    const { hash } = hashPassword(password, storedSalt);
    const hashBuf = Buffer.from(hash, "hex");
    const storedBuf = Buffer.from(storedHash, "hex");
    if (hashBuf.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(hashBuf, storedBuf);
  } catch {
    return false;
  }
}

const defaultPwdCheckCache = new Map<string, boolean>();

export function isUsingDefaultPassword(
  user: Pick<StoredUser, "passwordHash" | "passwordSalt">
): boolean {
  if (!user.passwordHash || !user.passwordSalt) return false;
  const cacheKey = `${user.passwordSalt}:${user.passwordHash}`;
  const cached = defaultPwdCheckCache.get(cacheKey);
  if (cached !== undefined) return cached;
  const matched = verifyPassword(SHARED_DEFAULT_PASSWORD, user.passwordHash, user.passwordSalt);
  if (defaultPwdCheckCache.size > 2000) {
    defaultPwdCheckCache.clear();
  }
  defaultPwdCheckCache.set(cacheKey, matched);
  return matched;
}

export function createSessionToken(user: StoredUser): string {
  const payload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    pwdAt: Number(user.passwordChangedAt) || 0,
    iat: Date.now(),
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", TOKEN_SECRET)
    .update(payloadB64)
    .digest("base64url");
  return `${payloadB64}.${signature}`;
}

export function verifySessionToken(
  token: string
): { sub: string; email: string; role: UserRole; pwdAt: number } | null {
  try {
    if (!token || !token.includes(".")) return null;
    const [payloadB64, signature] = token.split(".");
    const expectedSig = crypto
      .createHmac("sha256", TOKEN_SECRET)
      .update(payloadB64)
      .digest("base64url");
    const sigBuf = Buffer.from(signature, "utf-8");
    const expBuf = Buffer.from(expectedSig, "utf-8");
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf-8"));
    if (payload.exp && Date.now() > payload.exp) return null;
    return {
      sub: payload.sub,
      email: payload.email,
      role: payload.role,
      pwdAt: Number(payload.pwdAt) || 0,
    };
  } catch {
    return null;
  }
}

export function toPublicUser(user: StoredUser): PublicUserProfile {
  return {
    id: user.id,
    uid: user.id,
    name: user.name,
    displayName: user.name,
    email: user.email,
    role: user.role,
    avatar: user.avatar,
    photoURL: user.avatar,
    readingStreak: user.readingStreak ?? 1,
    dailyReadingGoalMinutes: user.dailyReadingGoalMinutes ?? 20,
    preferredTheme: user.preferredTheme || "sepia",
    isBanned: Boolean(user.isBanned),
    mustChangePassword: Boolean(user.mustChangePassword),
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

function createDefaultUsers(): StoredUser[] {
  const now = new Date().toISOString();
  // Đọc mật khẩu quản trị từ biến môi trường; nếu chưa cấu hình thì sinh khóa ngẫu nhiên không đoán được (khuyến nghị đăng nhập Google)
  const ownerPwd = hashPassword(
    process.env.ADMIN_OWNER_PASSCODE || crypto.randomBytes(24).toString("hex")
  );
  const admin2Pwd = hashPassword(
    process.env.ADMIN_SECONDARY_PASSCODE || crypto.randomBytes(24).toString("hex")
  );
  const readerPwd = hashPassword(
    process.env.DEFAULT_READER_PASSCODE || crypto.randomBytes(24).toString("hex")
  );

  return [
    {
      id: "admin-doanthanhsang26",
      name: "Đoàn Thanh Sang",
      email: OWNER_ADMIN_EMAIL,
      passwordHash: ownerPwd.hash,
      passwordSalt: ownerPwd.salt,
      role: "admin",
      avatar: "https://api.dicebear.com/7.x/notionists/svg?seed=DoanThanhSang&backgroundColor=fde68a",
      readingStreak: 28,
      dailyReadingGoalMinutes: 45,
      preferredTheme: "sepia",
      isBanned: false,
      createdAt: "2026-09-01T08:00:00.000Z",
      lastLoginAt: now,
    },
    {
      id: "user-admin-2",
      name: "Quản trị viên 2 (Admin)",
      email: SECONDARY_ADMIN_EMAIL,
      passwordHash: admin2Pwd.hash,
      passwordSalt: admin2Pwd.salt,
      role: "admin",
      avatar: "https://api.dicebear.com/7.x/notionists/svg?seed=Admin2ReadPlus&backgroundColor=d1fae5",
      readingStreak: 15,
      dailyReadingGoalMinutes: 30,
      preferredTheme: "sepia",
      isBanned: false,
      createdAt: "2026-09-01T08:00:00.000Z",
      lastLoginAt: now,
    },
    {
      id: "user-reader-01",
      name: "Nguyễn Minh Khôi",
      email: "minhkhoi.9a5@thcs.edu.vn",
      passwordHash: readerPwd.hash,
      passwordSalt: readerPwd.salt,
      role: "reader",
      avatar: "https://api.dicebear.com/7.x/notionists/svg?seed=MinhKhoi&backgroundColor=d8f3dc",
      readingStreak: 12,
      dailyReadingGoalMinutes: 25,
      preferredTheme: "light",
      isBanned: false,
      createdAt: "2026-10-12T09:30:00.000Z",
      lastLoginAt: now,
    },
    {
      id: "user-reader-02",
      name: "Trần Lê Bảo Ngọc",
      email: "baongoc.9a5@thcs.edu.vn",
      passwordHash: readerPwd.hash,
      passwordSalt: readerPwd.salt,
      role: "reader",
      avatar: "https://api.dicebear.com/7.x/notionists/svg?seed=BaoNgoc&backgroundColor=fce7f3",
      readingStreak: 9,
      dailyReadingGoalMinutes: 30,
      preferredTheme: "sepia",
      isBanned: false,
      createdAt: "2026-10-15T14:20:00.000Z",
      lastLoginAt: now,
    },
    {
      id: "user-reader-03",
      name: "Lê Hoàng Nam",
      email: "hoangnam.reader@gmail.com",
      passwordHash: readerPwd.hash,
      passwordSalt: readerPwd.salt,
      role: "reader",
      avatar: "https://api.dicebear.com/7.x/notionists/svg?seed=HoangNam&backgroundColor=e0e7ff",
      readingStreak: 4,
      dailyReadingGoalMinutes: 20,
      preferredTheme: "dark",
      isBanned: false,
      createdAt: "2026-10-19T19:10:00.000Z",
      lastLoginAt: now,
    },
  ];
}

export async function loadUsers(): Promise<StoredUser[]> {
const stored = await readDocument<StoredUser[]>("auth_users", createDefaultUsers(), USERS_FILE); const cleaned = stored.filter(u=>u.email.toLowerCase()!=="admin@readplus.vn" && u.email.toLowerCase()!=="reader@readplus.vn"); const defaults=createDefaultUsers(); for(const user of defaults) {if(!cleaned.some(u=>u.email.toLowerCase()===user.email.toLowerCase())) cleaned.push(user);} if(JSON.stringify(cleaned)!==JSON.stringify(stored)) await writeDocument("auth_users",cleaned); return cleaned;
}

export async function saveUsers(users: StoredUser[]): Promise<void> {
await writeDocument("auth_users", users);
}

export async function extractAuthenticatedUser(req: Request): Promise<StoredUser | null> {
  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : String(req.headers["x-auth-token"] || "").trim() || cookieSessionToken(req);

    if (token) {
      const decoded = verifySessionToken(token);
      if (decoded) {
        const users = (await loadUsers());
        const found = users.find(
          (u) => u.id === decoded.sub || u.email.toLowerCase() === decoded.email.toLowerCase()
        );
        if (found && !found.isBanned) {
          const userPwdAt = Number(found.passwordChangedAt) || 0;
          if (userPwdAt > 0 && decoded.pwdAt !== userPwdAt) {
            return null;
          }
          return found;
        }
      }
    }
  } catch {}
  return null;
}

// Lưu tiến độ đọc cá nhân của từng người dùng cho cả sách chung và sách riêng
export interface UserBookProgressMap {
  [userId: string]: {
    [bookId: string]: {
      currentPage: number;
      progressPercentage: number;
      lastReadAt: string;
    };
  };
}

export async function loadUserReadingProgress(): Promise<UserBookProgressMap> {
return await readDocument<UserBookProgressMap>("legacy_reading_progress", {}, PROGRESS_FILE);
}

export async function saveUserBookProgress(
  userId: string,
  bookId: string,
  currentPage: number,
  progressPercentage: number
): Promise<void> {
if(!userId || !bookId) return; const all=await loadUserReadingProgress(); if(!all[userId]) all[userId]={}; all[userId][bookId]={currentPage,progressPercentage,lastReadAt:new Date().toISOString()}; await writeDocument("legacy_reading_progress",all);
}

export function registerAuthRoutes(app: any): void {
  // Khởi tạo file users.json ngay khi server chạy

  // 1. POST /api/auth/register
  app.post("/api/auth/register", asyncRoute(async (req: Request, res: Response) => {
    if (APP_ADMIN_ONLY) return res.status(403).json({ success: false, error: APP_ADMIN_ONLY_MESSAGE });
    try {
      const { name, email, password, avatar, dailyReadingGoalMinutes, preferredTheme } = req.body || {};
      const cleanEmail = String(email || "").toLowerCase().trim();
      const cleanName = String(name || "").trim();
      const rawPassword = String(password || "");

      if (!cleanName || cleanName.length < 2) {
        return res.status(400).json({
          success: false,
          error: "Vui lòng nhập họ và tên hợp lệ (tối thiểu 2 ký tự).",
        });
      }

      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({
          success: false,
          error: "Địa chỉ Email không hợp lệ.",
        });
      }

      if (!rawPassword || rawPassword.length < 6) {
        return res.status(400).json({
          success: false,
          error: "Mật khẩu phải có ít nhất 6 ký tự.",
        });
      }

      const users = (await loadUsers());
      const existingIdx = users.findIndex((u) => u.email.toLowerCase() === cleanEmail);
      if (existingIdx !== -1) {
        return res.status(409).json({
          success: false,
          error: "Địa chỉ Email này đã được đăng ký. Vui lòng chuyển sang tab Đăng nhập.",
        });
      }

      const { hash, salt } = hashPassword(rawPassword);
      const isSystemAdmin = cleanEmail === OWNER_ADMIN_EMAIL;
      const now = new Date().toISOString();
      const seedName = encodeURIComponent(cleanName);

      const newUser: StoredUser = {
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: cleanName,
        email: cleanEmail,
        passwordHash: hash,
        passwordSalt: salt,
        role: "reader",
        avatar:
          avatar && String(avatar).trim()
            ? String(avatar).trim()
            : `https://api.dicebear.com/7.x/notionists/svg?seed=${seedName}&backgroundColor=e0e7ff`,
        readingStreak: 1,
        dailyReadingGoalMinutes: Number(dailyReadingGoalMinutes) || 20,
        preferredTheme:
          preferredTheme === "dark" || preferredTheme === "light" || preferredTheme === "sepia"
            ? preferredTheme
            : "sepia",
        isBanned: false,
        createdAt: now,
        lastLoginAt: now,
      };

      users.push(newUser);
      (await saveUsers(users));

      const token = createSessionToken(newUser);
      return res.status(201).json({
        success: true,
        token,
        user: toPublicUser(newUser),
      });
    } catch (err: any) {
      console.error("Register error:", err);
      return res.status(500).json({
        success: false,
        error: "Đã xảy ra lỗi khi tạo tài khoản mới.",
      });
    }
  }));

  // 2. POST /api/auth/login
  app.post("/api/auth/login", asyncRoute(async (req: Request, res: Response) => {
    try {
      const { email, password } = req.body || {};
      const cleanEmail = String(email || "").toLowerCase().trim();
      const rawPassword = String(password || "");

      if (!cleanEmail || !rawPassword) {
        return res.status(400).json({
          success: false,
          error: "Vui lòng nhập đầy đủ Email và Mật khẩu.",
        });
      }

      const users = (await loadUsers());
      const userIdx = users.findIndex((u) => u.email.toLowerCase() === cleanEmail);
      if (userIdx === -1) {
        return res.status(401).json({
          success: false,
          error: "Không tìm thấy tài khoản với địa chỉ Email này.",
        });
      }

      const user = users[userIdx];
      if (user.isBanned) {
        return res.status(403).json({
          success: false,
          error: "Tài khoản của bạn đã bị khóa bởi Quản trị viên. Vui lòng liên hệ quản trị hệ thống.",
        });
      }

      let isValid = verifyPassword(rawPassword, user.passwordHash, user.passwordSalt);

      if (!isValid) {
        return res.status(401).json({
          success: false,
          error: "Mật khẩu không chính xác. Vui lòng kiểm tra lại.",
        });
      }

      if (cleanEmail === OWNER_ADMIN_EMAIL) {
        user.role = "admin";
      }

      if (APP_ADMIN_ONLY && user.role !== "admin") {
        return res.status(403).json({ success: false, error: APP_ADMIN_ONLY_MESSAGE });
      }

      user.lastLoginAt = new Date().toISOString();
      users[userIdx] = user;
      (await saveUsers(users));

      const token = createSessionToken(user);
      if (user.role === "admin") setAdminSessionCookie(req, res, token);
      return res.json({
        success: true,
        token,
        user: toPublicUser(user),
      });
    } catch (err: any) {
      console.error("Login error:", err);
      return res.status(500).json({
        success: false,
        error: "Đã xảy ra lỗi khi đăng nhập.",
      });
    }
  }));

  // 2b. POST /api/auth/change-password-required
  // Lets a signed-in user who was flagged replace the shared initial password.
  app.post("/api/auth/change-password-required", asyncRoute(async (req: Request, res: Response) => {
    const authenticated = (await extractAuthenticatedUser(req));
    if (!authenticated) return res.status(401).json({ success: false, error: "Vui lòng đăng nhập." });
    const { newPassword } = req.body || {};
    if (typeof newPassword !== "string" || newPassword.length < 8) {
      return res.status(400).json({ success: false, error: "Mật khẩu mới phải có ít nhất 8 ký tự." });
    }
    const users = (await loadUsers());
    const user = users.find((item) => item.id === authenticated.id);
    if (!user) return res.status(404).json({ success: false, error: "Không tìm thấy tài khoản." });
    if (verifyPassword(newPassword, user.passwordHash, user.passwordSalt)) {
      return res.status(400).json({ success: false, error: "Mật khẩu mới phải khác mật khẩu hiện tại." });
    }
    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    user.mustChangePassword = false;
    bumpPasswordVersion(user);
    await saveUsers(users);
    const token = createSessionToken(user);
    if (user.role === "admin") setAdminSessionCookie(req, res, token);
    return res.json({ success: true, token, user: toPublicUser(user) });
  }));

  // 3. GET /api/auth/me
  app.get("/api/auth/me", asyncRoute(async (req: Request, res: Response) => {
    const user = (await extractAuthenticatedUser(req));
    if (!user) {
      return res.status(401).json({
        success: false,
        error: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn.",
      });
    }
    const progress = (await loadUserReadingProgress())[user.id] || {};
    const bearerToken = req.headers.authorization?.startsWith("Bearer ")
      ? req.headers.authorization.slice(7).trim() : "";
    if (user.role === "admin" && bearerToken) setAdminSessionCookie(req, res, bearerToken);
    return res.json({
      success: true,
      user: toPublicUser(user),
      readingProgress: progress,
    });
  }));

  app.post("/api/auth/logout", (req: Request, res: Response) => {
    res.clearCookie(SESSION_COOKIE, sessionCookieOptions(req));
    return res.json({ success: true });
  });

  app.post("/api/auth/change-password", asyncRoute(async (req: Request,res: Response) => {
    const authenticated = await extractAuthenticatedUser(req);
    if (!authenticated) return res.status(401).json({success:false,error:"Vui lòng đăng nhập."});
    const {currentPassword,newPassword} = req.body || {};
    if (typeof newPassword !== "string" || newPassword.length < 8) return res.status(400).json({success:false,error:"Mật khẩu mới phải có ít nhất 8 ký tự."});
    const users=await loadUsers();
    const user=users.find(item=>item.id === authenticated.id);
    if (!user || !verifyPassword(String(currentPassword || ""),user.passwordHash,user.passwordSalt)) return res.status(403).json({success:false,error:"Mật khẩu hiện tại không chính xác."});
    if (verifyPassword(newPassword,user.passwordHash,user.passwordSalt)) return res.status(400).json({success:false,error:"Mật khẩu mới phải khác mật khẩu hiện tại."});
    const {hash,salt}=hashPassword(newPassword);user.passwordHash=hash;user.passwordSalt=salt;
    user.mustChangePassword=false;
    bumpPasswordVersion(user);
    await saveUsers(users);
    const token = createSessionToken(user);
    if (user.role === "admin") setAdminSessionCookie(req, res, token);
    return res.json({success:true,token,user:toPublicUser(user)});
  }));

  // 4. POST /api/auth/profile
  app.post("/api/auth/profile", asyncRoute(async (req: Request, res: Response) => {
    try {
      const authUser = (await extractAuthenticatedUser(req));
      const { userId, name, dailyReadingGoalMinutes, preferredTheme, avatar, readingStreak } =
        req.body || {};

      if (!authUser) return res.status(401).json({success:false,error:"Vui lòng đăng nhập."});
      const users = (await loadUsers());
      const targetId = authUser.id;
      const idx = users.findIndex((u) => u.id === targetId);

      if (idx === -1) {
        return res.status(404).json({
          success: false,
          error: "Không tìm thấy hồ sơ người dùng để cập nhật.",
        });
      }

      const current = users[idx];
      if (typeof name === "string" && name.trim().length >= 2) {
        current.name = name.trim();
      }
      if (typeof dailyReadingGoalMinutes === "number" && dailyReadingGoalMinutes >= 5) {
        current.dailyReadingGoalMinutes = Math.min(300, Math.round(dailyReadingGoalMinutes));
      }
      if (
        preferredTheme === "light" ||
        preferredTheme === "dark" ||
        preferredTheme === "sepia"
      ) {
        current.preferredTheme = preferredTheme;
      }
      if (typeof avatar === "string" && avatar.trim()) {
        current.avatar = avatar.trim();
      }
      if (typeof readingStreak === "number" && readingStreak >= 0) {
        current.readingStreak = readingStreak;
      }

      users[idx] = current;
      (await saveUsers(users));

      return res.json({
        success: true,
        user: toPublicUser(current),
      });
    } catch (err: any) {
      console.error("Profile update error:", err);
      return res.status(500).json({
        success: false,
        error: "Không thể cập nhật thông tin cá nhân.",
      });
    }
  }));

  // 5. Đồng bộ tiến độ đọc sách theo User
  app.post("/api/auth/reading-progress", asyncRoute(async (req: Request, res: Response) => {
    const authUser = (await extractAuthenticatedUser(req));
    const { userId, bookId, currentPage, progressPercentage } = req.body || {};
    if (!authUser) return res.status(401).json({success:false,error:"Vui lòng đăng nhập."});
    const targetUserId = authUser.id;
    if (!targetUserId || !bookId) {
      return res.status(400).json({ success: false, error: "Thiếu userId hoặc bookId." });
    }
    (await saveUserBookProgress(
      String(targetUserId),
      String(bookId),
      Number(currentPage) || 1,
      Number(progressPercentage) || 0
    ));
    return res.json({
      success: true,
      readingProgress: (await loadUserReadingProgress())[String(targetUserId)] || {},
    });
  }));

  app.get("/api/auth/reading-progress", asyncRoute(async (req: Request, res: Response) => {
    const authUser = (await extractAuthenticatedUser(req));
    if (!authUser) return res.status(401).json({success:false,error:"Vui lòng đăng nhập."});
    const targetUserId = authUser.id;
    if (!targetUserId) {
      return res.json({ success: true, readingProgress: {} });
    }
    return res.json({
      success: true,
      readingProgress: (await loadUserReadingProgress())[targetUserId] || {},
    });
  }));
}
