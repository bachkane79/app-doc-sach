import { Request, Response, NextFunction } from "express";
import fs from "fs";
import path from "path";
import { getAdminAuth } from "./firebaseAdmin";
import { extractAuthenticatedUser, OWNER_ADMIN_EMAIL } from "../auth/authService";

const CONFIG_PATH = path.join(process.cwd(), "data", "admin_config.json");

interface AdminConfig {
  authorizedEmails: string[];
  lastUpdated: string;
}

// Khởi tạo danh sách email quản trị viên mặc định (bao gồm cả Admin thứ 2)
const DEFAULT_AUTHORIZED_EMAILS = [
  "doanthanhsang26@gmail.com",
  "admin@readplus.vn",
  "admin2@readplus.vn",
  "sang_admin@readplus.vn",
  "admin2",
  "sang_admin",
];

export function getAuthorizedAdminEmails(): string[] { return Array.from(new Set([...DEFAULT_AUTHORIZED_EMAILS, ...(process.env.ADMIN_AUTHORIZED_EMAILS || "").split(",").map(e=>e.trim().toLowerCase()).filter(Boolean)])); }

export function isEmailAuthorizedAdmin(email?: string | null): boolean {
  if (!email) return false;
  const list = getAuthorizedAdminEmails();
  return list.includes(email.toLowerCase().trim());
}

export interface AuthenticatedUser {
  uid: string;
  email: string | null;
  isAdmin: boolean;
}

export interface AdminRequest extends Request {
  adminUser?: AuthenticatedUser;
}

/**
 * Xác thực token từ request và đồng bộ hóa quyền admin vào Firestore & Custom Claims
 */
export async function authenticateToken(req: Request): Promise<AuthenticatedUser | null> {
  // 1. Kiểm tra qua session token đã ký HMAC hợp lệ trên máy chủ
  const localUser = (await extractAuthenticatedUser(req));
  if (localUser) {
    const email = localUser.email.toLowerCase().trim();
    const isAdmin =
      localUser.role === "admin" ||
      email === OWNER_ADMIN_EMAIL.toLowerCase() ||
      isEmailAuthorizedAdmin(email);
    return {
      uid: localUser.id,
      email,
      isAdmin,
    };
  }

  // 2. Xác minh Firebase ID Token từ Authorization: Bearer <token>
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }

  const token = authHeader.split("Bearer ")[1].trim();
  if (!token) return null;

  try {
    const auth = getAdminAuth();
    const decodedToken = await auth.verifyIdToken(token);
    const email = decodedToken.email ? decodedToken.email.toLowerCase().trim() : null;
    const isVerifiedEmail = decodedToken.email_verified !== false;
    const isAuthorized = Boolean(
      decodedToken.admin === true || (isVerifiedEmail && isEmailAuthorizedAdmin(email))
    );

    return {
      uid: decodedToken.uid,
      email,
      isAdmin: isAuthorized,
    };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code !== "auth/id-token-expired") {
      console.warn("Lỗi xác minh token Firebase:", err);
    }
    return null;
  }
}

/**
 * Express Middleware chặn mọi truy cập không phải quản trị viên
 */
export async function requireAdmin(req: AdminRequest, res: Response, next: NextFunction) {
  try {
    const user = await authenticateToken(req);
    if (!user) {
      return res.status(401).json({
        error: "Yêu cầu đăng nhập quản trị viên (Thiếu Authorization Bearer token hợp lệ).",
        isAdmin: false,
      });
    }

    if (!user.isAdmin) {
      return res.status(403).json({
        error:
          "Từ chối quyền truy cập: Tài khoản không nằm trong danh sách Quản trị viên của hệ thống.",
        email: user.email,
        isAdmin: false,
      });
    }

    req.adminUser = user;
    next();
  } catch (err: any) {
    return res
      .status(500)
      .json({ error: "Lỗi nội bộ khi kiểm tra quyền quản trị: " + err.message });
  }
}
