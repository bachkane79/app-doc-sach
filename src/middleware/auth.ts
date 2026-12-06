import { Request, Response, NextFunction } from "express";
import { adminAuth } from "../lib/firebase-admin.ts";
import { extractAuthenticatedUser, OWNER_ADMIN_EMAIL } from "../../server/auth/authService.ts";
import { isEmailAuthorizedAdmin } from "../../server/admin/adminAuth.ts";

export interface AuthUser {
  uid: string;
  email: string | null;
  isAdmin: boolean;
  provider: "firebase" | "session";
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

export async function resolveRequestUser(req: Request): Promise<AuthUser | null> {
  // 1. Check server-signed HMAC session token first
  const localUser = (await extractAuthenticatedUser(req));
  if (localUser) {
    const email = localUser.email ? localUser.email.toLowerCase().trim() : null;
    const isAdmin =
      localUser.role === "admin" ||
      email === OWNER_ADMIN_EMAIL.toLowerCase() ||
      isEmailAuthorizedAdmin(email);
    return {
      uid: localUser.id,
      email,
      isAdmin,
      provider: "session",
    };
  }

  // 2. Verify Firebase Auth ID token from Authorization: Bearer <token>
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) return null;

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    const email = decodedToken.email ? decodedToken.email.toLowerCase().trim() : null;
    const isVerifiedEmail = decodedToken.email_verified === true;
    const isAdmin = Boolean(
      decodedToken.admin === true || (isVerifiedEmail && isEmailAuthorizedAdmin(email))
    );
    return {
      uid: decodedToken.uid,
      email: isVerifiedEmail ? email : null,
      isAdmin,
      provider: "firebase",
    };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code !== "auth/id-token-expired") {
      console.warn(
        "[Auth] Firebase verifyIdToken failed:",
        err instanceof Error ? err.message : String(err)
      );
    }
    return null;
  }
}

export async function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  req.user = (await resolveRequestUser(req)) ?? undefined;
  next();
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const user = await resolveRequestUser(req);
  if (!user) {
    res.status(401).json({ error: "Yêu cầu đăng nhập hợp lệ." });
    return;
  }
  req.user = user;
  next();
}

export async function requireAdminAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const user = await resolveRequestUser(req);
  if (!user) {
    res.status(401).json({ error: "Yêu cầu đăng nhập quản trị viên." });
    return;
  }
  if (!user.isAdmin) {
    res.status(403).json({ error: "Từ chối quyền truy cập quản trị viên." });
    return;
  }
  req.user = user;
  next();
}
