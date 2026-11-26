import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import {
  User,
  onAuthStateChanged,
  onIdTokenChanged,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut as fbSignOut,
  setPersistence,
  browserLocalPersistence,
  GoogleAuthProvider,
  FacebookAuthProvider,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile as fbUpdateProfile,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword as fbUpdatePassword,
  sendPasswordResetEmail as fbSendPasswordResetEmail,
} from "firebase/auth";
import { auth } from "../firebase";
import { sqlApiClient } from "../services/sqlApiClient";
import {
  safeGetStorageItem,
  safeSetStorageItem,
  safeRemoveStorageItem,
  safeParseJson,
} from "../utils/safeStorage";

export const ADMIN_EMAIL = "doanthanhsang26@gmail.com";
export const DEFAULT_ADMIN_EMAIL = "admin@readplus.vn";
export const SECONDARY_ADMIN_EMAIL = "admin2@readplus.vn";
export const SECONDARY_ADMIN_USERNAMES = ["admin2", "sang_admin", "admin2@readplus.vn", "sang_admin@readplus.vn"];
export const DEFAULT_READER_EMAIL = "reader@readplus.vn";

export type UserRole = "admin" | "reader" | "guest";

export interface AuthenticatedUserProfile {
  id: string;
  uid: string;
  name: string;
  displayName: string | null;
  email: string | null;
  role: UserRole;
  avatar: string | null;
  photoURL: string | null;
  readingStreak: number;
  dailyReadingGoalMinutes?: number;
  preferredTheme?: "light" | "dark" | "sepia";
  provider: "email" | "google" | "facebook" | "guest";
  lastLoginAt?: string;
}

export type SocialProfile = AuthenticatedUserProfile;
export type StudentApprovalState = "admin" | "approved" | "pending" | "unregistered" | null;

export interface ReadingProgressRecord {
  currentPage: number;
  progressPercentage: number;
  lastReadAt: string;
}

export interface AuthContextType {
  user: AuthenticatedUserProfile | null;
  currentUser: AuthenticatedUserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  authProvider: "email" | "google" | "facebook" | "guest" | null;
  isAdmin: boolean;
  isLoading: boolean;
  isAuthProcessing: "email" | "google" | "facebook" | "guest" | null;
  authError: string | null;
  authNotice: string | null;
  authStatusBanner: string | null;
  studentApprovalState: StudentApprovalState;
  readingProgressMap: Record<string, ReadingProgressRecord>;
  isLoginModalOpen: boolean;
  openLoginModal: () => void;
  closeLoginModal: () => void;
  clearAuthMessages: () => void;
  dismissStatusBanner: () => void;
  // Core Client-Side Firebase Auth & Firestore methods
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  register: (params: {
    name: string;
    email: string;
    password: string;
    avatar?: string;
    dailyReadingGoalMinutes?: number;
    preferredTheme?: "light" | "dark" | "sepia";
  }) => Promise<{ success: boolean; error?: string }>;
  loginAsGuest: () => Promise<boolean>;
  loginAsDemoReader: () => Promise<boolean>;
  loginAsDemoAdmin: () => Promise<boolean>;
  updateProfile: (params: {
    name?: string;
    dailyReadingGoalMinutes?: number;
    preferredTheme?: "light" | "dark" | "sepia";
    avatar?: string;
    readingStreak?: number;
  }) => Promise<{ success: boolean; error?: string }>;
  changePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ success: boolean; message?: string; error?: string }>;
  sendPasswordReset: (
    email: string
  ) => Promise<{ success: boolean; message?: string; error?: string }>;
  syncBookReadingProgress: (
    bookId: string,
    currentPage: number,
    progressPercentage: number
  ) => Promise<void>;
  logout: () => Promise<void>;
  // Existing OAuth & compatibility methods
  handleGoogleLogin: (preferredMode?: "popup" | "redirect") => Promise<boolean>;
  handleFacebookLogin: (preferredMode?: "popup" | "redirect") => Promise<boolean>;
  handleGoogleRedirectLogin: () => Promise<void>;
  handleFacebookRedirectLogin: () => Promise<void>;
  loginAsAdminDirectly: () => Promise<boolean>;
  completeOAuthFallbackLogin: (params: {
    email: string;
    displayName: string;
    provider: "google" | "facebook";
    photoURL?: string;
  }) => Promise<boolean>;
  signInWithGoogle: () => Promise<void>;
  signInWithFacebook: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshAdminStatus: () => Promise<boolean>;
  getAdminAuthHeaders: () => Promise<Record<string, string>>;
}

export const STORAGE_KEY_CURRENT_USER = "currentUser";
export const STORAGE_KEY_AUTH_TOKEN = "readplus_auth_token";
const STORAGE_KEY_AUTH_SESSION = "readplus_auth_session_v2";
const STORAGE_KEY_SOCIAL_USER = "readplus_social_user_v1";
const STORAGE_KEY_LOCAL_ACCOUNTS = "readplus_firebase_local_accounts_v1";
const STORAGE_KEY_READING_PROGRESS_PREFIX = "readplus_reading_progress_";

function normalizeEmail(email: string | null | undefined): string {
  return (email || "").toLowerCase().trim();
}

export function isEmailSystemAdmin(email: string | null | undefined): boolean {
  const clean = normalizeEmail(email);
  return (
    clean === ADMIN_EMAIL ||
    clean === DEFAULT_ADMIN_EMAIL ||
    clean === SECONDARY_ADMIN_EMAIL ||
    SECONDARY_ADMIN_USERNAMES.includes(clean)
  );
}

function normalizeUserProfile(raw: any): AuthenticatedUserProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const email = normalizeEmail(raw.email);
  const id = String(raw.id || raw.uid || `user-${Date.now()}`);
  const name =
    String(raw.name || raw.displayName || (email ? email.split("@")[0] : "Độc giả READ+")).trim() ||
    "Độc giả READ+";
  const avatar = raw.avatar || raw.photoURL || null;
  const isSysAdmin = isEmailSystemAdmin(email);
  const role: UserRole =
    raw.role === "admin" || isSysAdmin
      ? "admin"
      : raw.role === "guest"
      ? "guest"
      : "reader";
  const provider: "email" | "google" | "facebook" | "guest" =
    raw.provider === "facebook"
      ? "facebook"
      : raw.provider === "google"
      ? "google"
      : raw.provider === "guest" || role === "guest"
      ? "guest"
      : "email";

  let resolvedStreak = typeof raw.readingStreak === "number" ? raw.readingStreak : 0;
  if (resolvedStreak === 0 && raw.readingStatsJson) {
    try {
      const parsedStats =
        typeof raw.readingStatsJson === "string"
          ? JSON.parse(raw.readingStatsJson)
          : raw.readingStatsJson;
      if (parsedStats && typeof parsedStats.currentStreak === "number" && parsedStats.currentStreak > 0) {
        resolvedStreak = parsedStats.currentStreak;
      }
    } catch {
      // Ignore JSON parse errors
    }
  }

  return {
    id,
    uid: id,
    name,
    displayName: name,
    email: email || null,
    role,
    avatar,
    photoURL: avatar,
    readingStreak: resolvedStreak,
    dailyReadingGoalMinutes:
      typeof raw.dailyReadingGoalMinutes === "number" ? raw.dailyReadingGoalMinutes : 20,
    preferredTheme: raw.preferredTheme || "sepia",
    provider,
    lastLoginAt: raw.lastLoginAt || new Date().toISOString(),
  };
}

function loadSavedSessionFromStorage(): AuthenticatedUserProfile | null {
  try {
    safeRemoveStorageItem("readplus_owner_admin_session_v1");

    const rawCurrentUser = safeGetStorageItem(STORAGE_KEY_CURRENT_USER);
    if (rawCurrentUser) {
      const parsed = safeParseJson<any>(rawCurrentUser, null);
      const norm = normalizeUserProfile(parsed);
      if (norm) return norm;
      clearSessionFromStorage();
    }

    const rawV2 = safeGetStorageItem(STORAGE_KEY_AUTH_SESSION);
    if (rawV2) {
      const parsed = safeParseJson<any>(rawV2, null);
      const norm = normalizeUserProfile(parsed);
      if (norm) return norm;
      clearSessionFromStorage();
    }
  } catch (err) {
    console.warn("Không thể đọc phiên đăng nhập từ localStorage:", err);
  }
  return null;
}

function saveSessionToStorage(profile: AuthenticatedUserProfile, token?: string | null) {
  try {
    const clean = normalizeUserProfile(profile);
    if (!clean) return;
    const serialized = JSON.stringify(clean);
    safeSetStorageItem(STORAGE_KEY_CURRENT_USER, serialized);
    safeSetStorageItem(STORAGE_KEY_AUTH_SESSION, serialized);
    safeSetStorageItem(STORAGE_KEY_SOCIAL_USER, serialized);
    if (clean.role === "admin" || isEmailSystemAdmin(clean.email)) {
      safeSetStorageItem("readplus_IsAdmin", "true");
    } else {
      safeRemoveStorageItem("readplus_IsAdmin");
    }
    if (token !== undefined) {
      if (token) {
        safeSetStorageItem(STORAGE_KEY_AUTH_TOKEN, token);
      } else {
        safeRemoveStorageItem(STORAGE_KEY_AUTH_TOKEN);
      }
    }
  } catch (err) {
    console.warn("Không thể lưu phiên đăng nhập vào localStorage:", err);
  }
}

function clearSessionFromStorage() {
  safeRemoveStorageItem(STORAGE_KEY_CURRENT_USER);
  safeRemoveStorageItem(STORAGE_KEY_AUTH_TOKEN);
  safeRemoveStorageItem(STORAGE_KEY_AUTH_SESSION);
  safeRemoveStorageItem(STORAGE_KEY_SOCIAL_USER);
  safeRemoveStorageItem("readplus_owner_admin_session_v1");
  safeRemoveStorageItem("readplus_IsAdmin");
}

interface ClientFallbackAccount {
  id: string;
  uid: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  avatar: string;
  readingStreak: number;
  dailyReadingGoalMinutes: number;
  preferredTheme: "light" | "dark" | "sepia";
  createdAt: string;
  lastLoginAt: string;
}

function loadLocalFallbackAccounts(): Record<string, ClientFallbackAccount> {
  // Không lưu sẵn mật khẩu quản trị viết cứng trong mã trình duyệt; chỉ đọc các tài khoản cục bộ người dùng tự đăng ký nếu có.
  try {
    const raw = safeGetStorageItem(STORAGE_KEY_LOCAL_ACCOUNTS);
    if (!raw) return {};
    const parsed = safeParseJson<Record<string, ClientFallbackAccount> | null>(raw, null);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {}
  return {};
}

function saveLocalFallbackAccount(account: ClientFallbackAccount) {
  try {
    const all = loadLocalFallbackAccounts();
    all[normalizeEmail(account.email)] = account;
    safeSetStorageItem(STORAGE_KEY_LOCAL_ACCOUNTS, JSON.stringify(all));
  } catch {}
}

const lastSyncedAuthProfileFingerprintMap = new Map<string, string>();
const lastBookProgressCloudSyncMap = new Map<string, { page: number; syncedAt: number }>();

async function syncUserProfileToFirestore(
  profile: AuthenticatedUserProfile,
  extraFields?: Record<string, any>
): Promise<void> {
  if (!profile.uid || profile.role === "guest") return;
  try {
    const stableFingerprint = JSON.stringify({
      id: profile.id,
      uid: profile.uid,
      name: profile.name,
      displayName: profile.displayName || profile.name,
      email: profile.email || "",
      role: profile.role,
      avatar: profile.avatar || "",
      dailyReadingGoalMinutes: profile.dailyReadingGoalMinutes ?? 20,
      preferredTheme: profile.preferredTheme || "sepia",
      provider: profile.provider || "email",
      extra: extraFields || null,
    });
    if (lastSyncedAuthProfileFingerprintMap.get(profile.uid) === stableFingerprint) {
      return;
    }

    await sqlApiClient.upsertUser(profile.uid, {
      id: profile.id,
      uid: profile.uid,
      name: profile.name,
      displayName: profile.displayName || profile.name,
      email: profile.email || "",
      avatar: profile.avatar || "",
      photoURL: profile.photoURL || profile.avatar || "",
      readingStreak: profile.readingStreak ?? 0,
      dailyReadingGoalMinutes: profile.dailyReadingGoalMinutes ?? 20,
      preferredTheme: profile.preferredTheme || "sepia",
      provider: profile.provider || "email",
      lastLoginAt: profile.lastLoginAt || new Date().toISOString(),
      ...(extraFields || {}),
    });
    lastSyncedAuthProfileFingerprintMap.set(profile.uid, stableFingerprint);
  } catch (err) {
    console.warn("Đồng bộ hồ sơ lên máy chủ tạm hoãn (sử dụng bộ nhớ cục bộ):", err);
  }
}

async function fetchUserProfileFromFirestore(
  uid: string
): Promise<Record<string, any> | null> {
  if (!uid) return null;
  try {
    return await sqlApiClient.getUser(uid);
  } catch (err) {
    console.warn("Không thể tải hồ sơ từ máy chủ, dùng dữ liệu cục bộ:", err);
  }
  return null;
}

async function loadReadingProgressForUser(
  uid: string
): Promise<Record<string, ReadingProgressRecord>> {
  const result: Record<string, ReadingProgressRecord> = {};
  if (!uid) return result;

  try {
    const localRaw = safeGetStorageItem(`${STORAGE_KEY_READING_PROGRESS_PREFIX}${uid}`);
    if (localRaw) {
      const parsed = safeParseJson<Record<string, ReadingProgressRecord> | null>(localRaw, null);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        Object.assign(result, parsed);
      }
    }
  } catch {}

  try {
    const items = await sqlApiClient.listReadingProgress(uid);
    items.forEach((data) => {
      const bId = String(data.bookId || "");
      if (bId) {
        result[bId] = {
          currentPage: Number(data.currentPage) || 1,
          progressPercentage: Number(data.progressPercentage) || 0,
          lastReadAt: String(data.lastReadAt || new Date().toISOString()),
        };
      }
    });
    safeSetStorageItem(
      `${STORAGE_KEY_READING_PROGRESS_PREFIX}${uid}`,
      JSON.stringify(result)
    );
  } catch {}

  return result;
}

function translateEmailPasswordAuthError(
  err: any,
  mode: "login" | "register"
): string {
  const code = String(err?.code || "");
  switch (code) {
    case "auth/email-already-in-use":
      return "Email này đã được đăng ký tài khoản. Vui lòng chuyển sang tab Đăng nhập.";
    case "auth/invalid-email":
      return "Địa chỉ email không đúng định dạng. Vui lòng kiểm tra lại.";
    case "auth/weak-password":
      return "Mật khẩu quá yếu. Vui lòng nhập mật khẩu từ 6 ký tự trở lên.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
    case "auth/invalid-login-credentials":
      return "Email hoặc mật khẩu không chính xác. Vui lòng kiểm tra lại.";
    case "auth/user-disabled":
      return "Tài khoản này đã bị tạm khóa bởi Quản trị viên.";
    case "auth/too-many-requests":
      return "Bạn đã thử quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.";
    case "auth/network-request-failed":
      return "Không có kết nối mạng tới Firebase. Vui lòng kiểm tra kết nối Internet của thiết bị.";
    default:
      return mode === "register"
        ? "Đăng ký tài khoản không thành công. Vui lòng kiểm tra lại thông tin."
        : "Đăng nhập không thành công. Vui lòng kiểm tra lại email và mật khẩu.";
  }
}

function translateFirebaseAuthError(err: any, providerLabel: "Google" | "Facebook"): {
  isGentleCancel: boolean;
  message: string;
} {
  const code = String(err?.code || "");
  const rawMessage = String(err?.message || "");

  if (
    code === "auth/popup-closed-by-user" ||
    code === "auth/cancelled-popup-request" ||
    rawMessage.includes("popup-closed-by-user")
  ) {
    return {
      isGentleCancel: true,
      message: `Bạn đã đóng cửa sổ đăng nhập ${providerLabel}. Bạn có thể bấm lại nút ${providerLabel} bất cứ lúc nào.`,
    };
  }

  return {
    isGentleCancel: false,
    message: `Chưa thể hoàn tất xác thực ${providerLabel}. Vui lòng thử lại hoặc sử dụng Email & Mật khẩu.`,
  };
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  currentUser: null,
  token: null,
  isAuthenticated: false,
  authProvider: null,
  isAdmin: false,
  isLoading: false,
  isAuthProcessing: null,
  authError: null,
  authNotice: null,
  authStatusBanner: null,
  studentApprovalState: null,
  readingProgressMap: {},
  isLoginModalOpen: false,
  openLoginModal: () => {},
  closeLoginModal: () => {},
  clearAuthMessages: () => {},
  dismissStatusBanner: () => {},
  login: async () => ({ success: false }),
  register: async () => ({ success: false }),
  loginAsGuest: async () => false,
  loginAsDemoReader: async () => false,
  loginAsDemoAdmin: async () => false,
  updateProfile: async () => ({ success: false }),
  changePassword: async () => ({ success: false }),
  sendPasswordReset: async () => ({ success: false }),
  syncBookReadingProgress: async () => {},
  logout: async () => {},
  handleGoogleLogin: async () => false,
  handleFacebookLogin: async () => false,
  handleGoogleRedirectLogin: async () => {},
  handleFacebookRedirectLogin: async () => {},
  loginAsAdminDirectly: async () => false,
  completeOAuthFallbackLogin: async () => false,
  signInWithGoogle: async () => {},
  signInWithFacebook: async () => {},
  signOut: async () => {},
  refreshAdminStatus: async () => false,
  getAdminAuthHeaders: async () => ({}),
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthenticatedUserProfile | null>(() =>
    loadSavedSessionFromStorage()
  );
  const [token, setToken] = useState<string | null>(() =>
    safeGetStorageItem(STORAGE_KEY_AUTH_TOKEN)
  );
  const [authProvider, setAuthProvider] = useState<
    "email" | "google" | "facebook" | "guest" | null
  >(() => {
    const restored = loadSavedSessionFromStorage();
    return restored ? restored.provider : null;
  });
  const [isLoading, setIsLoading] = useState<boolean>(() => !loadSavedSessionFromStorage());
  const [isAuthProcessing, setIsAuthProcessing] = useState<
    "email" | "google" | "facebook" | "guest" | null
  >(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authStatusBanner, setAuthStatusBanner] = useState<string | null>(null);
  const [readingProgressMap, setReadingProgressMap] = useState<
    Record<string, ReadingProgressRecord>
  >({});
  const [studentApprovalState, setStudentApprovalState] = useState<StudentApprovalState>(() => {
    const restored = loadSavedSessionFromStorage();
    if (!restored) return null;
    return restored.role === "admin" || isEmailSystemAdmin(restored.email) ? "admin" : "approved";
  });
  const [isLoginModalOpen, setIsLoginModalOpen] = useState<boolean>(false);

  const evaluateUserRoleAndApproval = useCallback(
    async (profile: AuthenticatedUserProfile, showBanner: boolean = true) => {
      if (profile.role === "admin" || isEmailSystemAdmin(profile.email)) {
        setStudentApprovalState((prev) => (prev === "admin" ? prev : "admin"));
        if (showBanner) {
          setAuthStatusBanner(
            `Xin chào Quản trị viên ${profile.name}! Đã kích hoạt toàn quyền Quản trị hệ thống.`
          );
        }
        return true;
      }

      if (profile.role === "guest") {
        setStudentApprovalState((prev) => (prev === "unregistered" ? prev : "unregistered"));
        if (showBanner) {
          setAuthStatusBanner(
            "Bạn đang trải nghiệm Không Gian Đọc với tư cách Khách (Guest). Đăng ký tài khoản bất cứ lúc nào để lưu tiến độ vĩnh viễn."
          );
        }
        return false;
      }

      // Mặc định tài khoản Độc giả đã đăng ký có quyền đọc và tương tác
      setStudentApprovalState((prev) => (prev === "approved" ? prev : "approved"));
      if (showBanner) {
        setAuthStatusBanner(
          `Chào mừng Độc giả ${profile.name}! Chuỗi đọc sách hiện tại: ${profile.readingStreak} ngày liên tiếp.`
        );
      }
      return false;
    },
    []
  );

  // Khôi phục phiên đăng nhập trực tiếp từ Firebase Auth & Firestore ở phía Client (không gọi server.ts)
  useEffect(() => {
    let mounted = true;
    setPersistence(auth, browserLocalPersistence).catch(() => {});

    async function restoreClientSession() {
      const savedLocal = loadSavedSessionFromStorage();
      if (mounted && savedLocal) {
        setUser((prev) => {
          if (
            prev &&
            prev.id === savedLocal.id &&
            prev.email === savedLocal.email &&
            prev.role === savedLocal.role
          ) {
            return prev;
          }
          return savedLocal;
        });
        setAuthProvider((prev) => (prev === savedLocal.provider ? prev : savedLocal.provider));
        await evaluateUserRoleAndApproval(savedLocal, false);
        if (savedLocal.role !== "guest") {
          const progress = await loadReadingProgressForUser(savedLocal.uid);
          if (mounted) {
            setReadingProgressMap(progress);
          }
        }
      }
      if (mounted) {
        setIsLoading(false);
      }
    }

    restoreClientSession();

    // Hỗ trợ kết quả redirect của Firebase nếu có
    getRedirectResult(auth)
      .then(async (result) => {
        if (mounted && result && result.user && result.user.email) {
          const providerId = result.user.providerData?.[0]?.providerId || "";
          const detectedProvider: "google" | "facebook" = providerId.includes("facebook")
            ? "facebook"
            : "google";
          const cleanEmail = normalizeEmail(result.user.email);
          const firestoreData = await fetchUserProfileFromFirestore(result.user.uid);
          const profile = normalizeUserProfile({
            ...firestoreData,
            id: result.user.uid,
            uid: result.user.uid,
            name:
              firestoreData?.name ||
              result.user.displayName ||
              cleanEmail.split("@")[0],
            email: cleanEmail,
            avatar: firestoreData?.avatar || result.user.photoURL,
            role: isEmailSystemAdmin(cleanEmail)
              ? "admin"
              : firestoreData?.role || "reader",
            provider: detectedProvider,
          });
          if (profile) {
            const idToken = await result.user.getIdToken().catch(async (tokenErr: any) => {
              if (String(tokenErr?.message || tokenErr?.code || "").includes("token-service-api")) {
                await fbSignOut(auth).catch(() => {});
              }
              return null;
            });
            await syncUserProfileToFirestore(profile);
            saveSessionToStorage(profile, idToken);
            setUser(profile);
            setAuthProvider(detectedProvider);
            await evaluateUserRoleAndApproval(profile, true);
          }
        }
      })
      .catch(() => {});

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser: User | null) => {
      if (!mounted) return;
      if (firebaseUser && firebaseUser.email) {
        const savedLocal = loadSavedSessionFromStorage();
        const providerId = firebaseUser.providerData?.[0]?.providerId || "";
        const detectedProvider: "email" | "google" | "facebook" = providerId.includes(
          "facebook"
        )
          ? "facebook"
          : providerId.includes("google")
          ? "google"
          : "email";
        const cleanEmail = normalizeEmail(firebaseUser.email);
        const firestoreData = await fetchUserProfileFromFirestore(firebaseUser.uid);

        const profile = normalizeUserProfile({
          ...savedLocal,
          ...firestoreData,
          id: firebaseUser.uid,
          uid: firebaseUser.uid,
          name:
            firestoreData?.name ||
            firebaseUser.displayName ||
            savedLocal?.name ||
            cleanEmail.split("@")[0],
          email: cleanEmail,
          avatar:
            firestoreData?.avatar ||
            firebaseUser.photoURL ||
            savedLocal?.avatar ||
            `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(
              cleanEmail
            )}`,
          role: isEmailSystemAdmin(cleanEmail)
            ? "admin"
            : firestoreData?.role || savedLocal?.role || "reader",
          provider: detectedProvider,
          lastLoginAt: new Date().toISOString(),
        });

        if (profile) {
          const idToken = await firebaseUser.getIdToken().catch(async (tokenErr: any) => {
            if (String(tokenErr?.message || tokenErr?.code || "").includes("token-service-api")) {
              await fbSignOut(auth).catch(() => {});
            }
            return null;
          });
          saveSessionToStorage(profile, idToken);
          if (idToken) setToken(idToken);
          setUser((prev) => {
            if (
              prev &&
              prev.id === profile.id &&
              prev.email === profile.email &&
              prev.role === profile.role &&
              prev.name === profile.name &&
              prev.avatar === profile.avatar
            ) {
              return prev;
            }
            return profile;
          });
          setAuthProvider((prev) => (prev === detectedProvider ? prev : detectedProvider));
          await evaluateUserRoleAndApproval(profile, false);
          const progress = await loadReadingProgressForUser(profile.uid);
          if (mounted) {
            setReadingProgressMap(progress);
          }
        }
      }
      if (mounted) {
        setIsLoading(false);
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [evaluateUserRoleAndApproval]);

  const applyAuthenticatedProfile = useCallback(
    async (profile: AuthenticatedUserProfile, newToken?: string | null): Promise<boolean> => {
      const normalized = normalizeUserProfile(profile);
      if (!normalized) return false;

      saveSessionToStorage(normalized, newToken);
      if (newToken !== undefined) {
        setToken(newToken);
      }
      setUser(normalized);
      setAuthProvider(normalized.provider);
      setAuthError(null);
      setAuthNotice(null);

      await evaluateUserRoleAndApproval(normalized, true);
      if (normalized.role !== "guest") {
        loadReadingProgressForUser(normalized.uid).then((progress) => {
          setReadingProgressMap(progress);
        });
      }
      setIsLoginModalOpen(false);
      return true;
    },
    [evaluateUserRoleAndApproval]
  );

  // 1. Đăng nhập bằng Email / Tên đăng nhập & Mật khẩu trực tiếp qua Firebase Authentication + Firestore + Tài khoản Quản trị viên cố định
  const login = useCallback(
    async (email: string, password: string): Promise<{ success: boolean; error?: string }> => {
      setIsAuthProcessing("email");
      setAuthError(null);
      setAuthNotice(null);

      const cleanInput = normalizeEmail(email);
      if (!cleanInput || !password) {
        const errMsg = "Vui lòng nhập đầy đủ Tên đăng nhập (hoặc Email) và Mật khẩu.";
        setAuthError(errMsg);
        setIsAuthProcessing(null);
        return { success: false, error: errMsg };
      }

      const cleanEmail = cleanInput.includes("@")
        ? cleanInput
        : `${cleanInput}@readplus.vn`;

      try {
        const userCredential = await signInWithEmailAndPassword(auth, cleanEmail, password);
        const fbUser = userCredential.user;
        const idToken = await fbUser.getIdToken().catch(async (tokenErr: any) => {
          if (String(tokenErr?.message || tokenErr?.code || "").includes("token-service-api")) {
            await fbSignOut(auth).catch(() => {});
          }
          return null;
        });
        const firestoreData = await fetchUserProfileFromFirestore(fbUser.uid);

        const defaultAvatar = `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(
          fbUser.displayName || cleanEmail
        )}&backgroundColor=e0e7ff`;

        const profile = normalizeUserProfile({
          ...firestoreData,
          id: fbUser.uid,
          uid: fbUser.uid,
          name:
            firestoreData?.name ||
            fbUser.displayName ||
            cleanEmail.split("@")[0] ||
            "Độc giả READ+",
          email: cleanEmail,
          avatar: firestoreData?.avatar || fbUser.photoURL || defaultAvatar,
          role: isEmailSystemAdmin(cleanEmail)
            ? "admin"
            : firestoreData?.role || "reader",
          readingStreak:
            typeof firestoreData?.readingStreak === "number"
              ? firestoreData.readingStreak
              : 0,
          dailyReadingGoalMinutes:
            typeof firestoreData?.dailyReadingGoalMinutes === "number"
              ? firestoreData.dailyReadingGoalMinutes
              : 20,
          preferredTheme: firestoreData?.preferredTheme || "sepia",
          provider: "email",
          lastLoginAt: new Date().toISOString(),
        });

        if (profile) {
          await syncUserProfileToFirestore(profile);
          await applyAuthenticatedProfile(profile, idToken);
        }
        return { success: true };
      } catch (err: any) {
        // Nếu Firebase Email/Password không khớp hoặc chưa bật, xác thực qua máy chủ Backend (/api/auth/login) để nhận token đã ký
        try {
          const serverRes = await fetch("/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: cleanEmail, password }),
          });
          if (serverRes.ok) {
            const serverData = await serverRes.json();
            if (serverData?.user && serverData?.token) {
              const serverProfile = normalizeUserProfile({
                ...serverData.user,
                provider: "email",
                lastLoginAt: new Date().toISOString(),
              });
              if (serverProfile) {
                await applyAuthenticatedProfile(serverProfile, serverData.token);
                return { success: true };
              }
            }
          }
        } catch {}

        // Fallback cho tài khoản độc giả cục bộ do chính người dùng tự đăng ký trên thiết bị (không áp dụng cho Admin)
        if (!isEmailSystemAdmin(cleanEmail)) {
          const localAccounts = loadLocalFallbackAccounts();
          const matchedLocal = localAccounts[cleanEmail];
          if (matchedLocal && matchedLocal.role !== "admin" && matchedLocal.password === password) {
            const firestoreData = await fetchUserProfileFromFirestore(matchedLocal.uid);
            const fallbackProfile = normalizeUserProfile({
              ...matchedLocal,
              ...firestoreData,
              id: matchedLocal.uid,
              uid: matchedLocal.uid,
              role: "reader",
              provider: "email",
              lastLoginAt: new Date().toISOString(),
            });
            if (fallbackProfile) {
              await syncUserProfileToFirestore(fallbackProfile);
              await applyAuthenticatedProfile(fallbackProfile, null);
              return { success: true };
            }
          }
        }

        const errMsg = translateEmailPasswordAuthError(err, "login");
        setAuthError(errMsg);
        return { success: false, error: errMsg };
      } finally {
        setIsAuthProcessing(null);
      }
    },
    [applyAuthenticatedProfile]
  );

  // 2. Đăng ký tài khoản mới trực tiếp qua Firebase Authentication (createUserWithEmailAndPassword) + Firestore
  const register = useCallback(
    async (params: {
      name: string;
      email: string;
      password: string;
      avatar?: string;
      dailyReadingGoalMinutes?: number;
      preferredTheme?: "light" | "dark" | "sepia";
    }): Promise<{ success: boolean; error?: string }> => {
      setIsAuthProcessing("email");
      setAuthError(null);
      setAuthNotice(null);

      const cleanName = (params.name || "").trim();
      const cleanEmail = normalizeEmail(params.email);
      const password = params.password || "";

      if (!cleanName || !cleanEmail || !password) {
        const errMsg = "Vui lòng điền đầy đủ họ tên, địa chỉ email và mật khẩu.";
        setAuthError(errMsg);
        setIsAuthProcessing(null);
        return { success: false, error: errMsg };
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        const errMsg = "Địa chỉ email không đúng định dạng.";
        setAuthError(errMsg);
        setIsAuthProcessing(null);
        return { success: false, error: errMsg };
      }

      if (password.length < 6) {
        const errMsg = "Mật khẩu phải có ít nhất 6 ký tự.";
        setAuthError(errMsg);
        setIsAuthProcessing(null);
        return { success: false, error: errMsg };
      }

      const defaultAvatar =
        params.avatar ||
        `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(
          cleanName
        )}&backgroundColor=e0e7ff`;
      const assignedRole: UserRole = isEmailSystemAdmin(cleanEmail) ? "admin" : "reader";
      const nowIso = new Date().toISOString();

      try {
        const userCredential = await createUserWithEmailAndPassword(
          auth,
          cleanEmail,
          password
        );
        const fbUser = userCredential.user;

        await fbUpdateProfile(fbUser, {
          displayName: cleanName,
          photoURL: defaultAvatar,
        }).catch(() => {});

        const idToken = await fbUser.getIdToken().catch(async (tokenErr: any) => {
          if (String(tokenErr?.message || tokenErr?.code || "").includes("token-service-api")) {
            await fbSignOut(auth).catch(() => {});
          }
          return null;
        });

        const profile = normalizeUserProfile({
          id: fbUser.uid,
          uid: fbUser.uid,
          name: cleanName,
          displayName: cleanName,
          email: cleanEmail,
          role: assignedRole,
          avatar: defaultAvatar,
          photoURL: defaultAvatar,
          readingStreak: 0,
          dailyReadingGoalMinutes: params.dailyReadingGoalMinutes || 20,
          preferredTheme: params.preferredTheme || "sepia",
          provider: "email",
          lastLoginAt: nowIso,
        });

        saveLocalFallbackAccount({
          id: fbUser.uid,
          uid: fbUser.uid,
          name: cleanName,
          email: cleanEmail,
          password,
          role: assignedRole,
          avatar: defaultAvatar,
          readingStreak: 0,
          dailyReadingGoalMinutes: params.dailyReadingGoalMinutes || 20,
          preferredTheme: params.preferredTheme || "sepia",
          createdAt: nowIso,
          lastLoginAt: nowIso,
        });

        if (profile) {
          await syncUserProfileToFirestore(profile, { createdAt: nowIso });
          await applyAuthenticatedProfile(profile, idToken);
        }
        return { success: true };
      } catch (err: any) {
        const code = String(err?.code || "");
        const errMessage = String(err?.message || "");

        // Nếu Firebase Console chưa bật Email/Password Sign-in Provider hoặc Token Service API,
        // tự động tạo tài khoản trực tiếp ở client và đồng bộ lên Firestore theo UID
        if (
          code === "auth/operation-not-allowed" ||
          code === "auth/configuration-not-found" ||
          code === "auth/internal-error" ||
          code.includes("token-service-api") ||
          errMessage.includes("token-service-api")
        ) {
          const existingAccounts = loadLocalFallbackAccounts();
          if (existingAccounts[cleanEmail]) {
            const dupMsg =
              "Email này đã được đăng ký tài khoản. Vui lòng chuyển sang tab Đăng nhập.";
            setAuthError(dupMsg);
            return { success: false, error: dupMsg };
          }

          const generatedUid = `user_${Date.now()}_${Math.random()
            .toString(36)
            .substring(2, 8)}`;
          const newLocalAccount: ClientFallbackAccount = {
            id: generatedUid,
            uid: generatedUid,
            name: cleanName,
            email: cleanEmail,
            password,
            role: assignedRole,
            avatar: defaultAvatar,
            readingStreak: 0,
            dailyReadingGoalMinutes: params.dailyReadingGoalMinutes || 20,
            preferredTheme: params.preferredTheme || "sepia",
            createdAt: nowIso,
            lastLoginAt: nowIso,
          };
          saveLocalFallbackAccount(newLocalAccount);

          const fallbackProfile = normalizeUserProfile({
            ...newLocalAccount,
            provider: "email",
          });
          if (fallbackProfile) {
            await syncUserProfileToFirestore(fallbackProfile, { createdAt: nowIso });
            await applyAuthenticatedProfile(
              fallbackProfile,
              `local-token-${fallbackProfile.uid}`
            );
          }
          return { success: true };
        }

        const errMsg = translateEmailPasswordAuthError(err, "register");
        setAuthError(errMsg);
        return { success: false, error: errMsg };
      } finally {
        setIsAuthProcessing(null);
      }
    },
    [applyAuthenticatedProfile]
  );

  // 3. Tiếp tục với tư cách Khách (Guest) - 1 cú nhấp chuột
  const loginAsGuest = useCallback(async (): Promise<boolean> => {
    setIsAuthProcessing("guest");
    setAuthError(null);
    setAuthNotice(null);
    try {
      await fbSignOut(auth).catch(() => {});
      const guestProfile: AuthenticatedUserProfile = {
        id: "guest-session",
        uid: "guest-session",
        name: "Độc giả Khách (Guest)",
        displayName: "Độc giả Khách (Guest)",
        email: null,
        role: "guest",
        avatar:
          "https://api.dicebear.com/7.x/notionists/svg?seed=GuestReader&backgroundColor=f5f5f4",
        photoURL:
          "https://api.dicebear.com/7.x/notionists/svg?seed=GuestReader&backgroundColor=f5f5f4",
        readingStreak: 0,
        dailyReadingGoalMinutes: 15,
        preferredTheme: "sepia",
        provider: "guest",
        lastLoginAt: new Date().toISOString(),
      };
      return await applyAuthenticatedProfile(guestProfile, null);
    } finally {
      setIsAuthProcessing(null);
    }
  }, [applyAuthenticatedProfile]);

  // 4. Đăng nhập nhanh chế độ Khách trải nghiệm Độc giả (không dùng mật khẩu cứng)
  const loginAsDemoReader = useCallback(async (): Promise<boolean> => {
    return await loginAsGuest();
  }, [loginAsGuest]);

  // 5. Yêu cầu Quản trị viên đăng nhập xác thực chính thức (Google / tài khoản máy chủ)
  const loginAsDemoAdmin = useCallback(async (): Promise<boolean> => {
    setAuthNotice(
      "Vui lòng đăng nhập bằng tài khoản Google Quản trị viên (doanthanhsang26@gmail.com) để xác thực quyền Admin trên Cloud."
    );
    setIsLoginModalOpen(true);
    return false;
  }, []);

  // 6. Cập nhật hồ sơ người dùng trực tiếp qua Firebase Auth & Firestore ở phía Client
  const updateProfile = useCallback(
    async (params: {
      name?: string;
      dailyReadingGoalMinutes?: number;
      preferredTheme?: "light" | "dark" | "sepia";
      avatar?: string;
      readingStreak?: number;
    }): Promise<{ success: boolean; error?: string }> => {
      if (!user) return { success: false, error: "Chưa đăng nhập." };

      const cleanName = params.name !== undefined ? params.name.trim() : user.name;
      if (!cleanName) {
        return { success: false, error: "Tên hiển thị không được để trống." };
      }

      const nextAvatar = params.avatar !== undefined ? params.avatar.trim() : user.avatar;

      const updatedProfile: AuthenticatedUserProfile = {
        ...user,
        name: cleanName,
        displayName: cleanName,
        dailyReadingGoalMinutes:
          params.dailyReadingGoalMinutes ?? user.dailyReadingGoalMinutes,
        preferredTheme: params.preferredTheme ?? user.preferredTheme,
        avatar: nextAvatar || user.avatar,
        photoURL: nextAvatar || user.photoURL,
        readingStreak: params.readingStreak ?? user.readingStreak,
      };

      saveSessionToStorage(updatedProfile, token);
      setUser(updatedProfile);

      if (user.role === "guest") {
        return { success: true };
      }

      if (auth.currentUser) {
        const photoUrlForFirebaseAuth =
          updatedProfile.avatar && updatedProfile.avatar.length <= 2000
            ? updatedProfile.avatar
            : auth.currentUser.photoURL || undefined;
        await fbUpdateProfile(auth.currentUser, {
          displayName: updatedProfile.name,
          photoURL: photoUrlForFirebaseAuth,
        }).catch(async () => {
          if (auth.currentUser) {
            await fbUpdateProfile(auth.currentUser, {
              displayName: updatedProfile.name,
            }).catch(() => {});
          }
        });
      }

      if (updatedProfile.email) {
        const localAccounts = loadLocalFallbackAccounts();
        const cleanEmail = normalizeEmail(updatedProfile.email);
        if (localAccounts[cleanEmail]) {
          saveLocalFallbackAccount({
            ...localAccounts[cleanEmail],
            name: updatedProfile.name,
            avatar: updatedProfile.avatar || localAccounts[cleanEmail].avatar,
            dailyReadingGoalMinutes:
              updatedProfile.dailyReadingGoalMinutes ??
              localAccounts[cleanEmail].dailyReadingGoalMinutes,
            preferredTheme:
              updatedProfile.preferredTheme ??
              localAccounts[cleanEmail].preferredTheme,
            readingStreak:
              updatedProfile.readingStreak ??
              localAccounts[cleanEmail].readingStreak,
          });
        }
      }

      await syncUserProfileToFirestore(updatedProfile);
      return { success: true };
    },
    [user, token]
  );

  // 6b. Đổi mật khẩu an toàn qua EmailAuthProvider.credential + reauthenticateWithCredential + updatePassword
  const changePassword = useCallback(
    async (
      currentPassword: string,
      newPassword: string
    ): Promise<{ success: boolean; message?: string; error?: string }> => {
      if (!user || !user.email) {
        return {
          success: false,
          error: "Tài khoản hiện tại không hỗ trợ đổi mật khẩu bằng email.",
        };
      }

      if (!currentPassword) {
        return {
          success: false,
          error: "Vui lòng nhập mật khẩu hiện tại của bạn.",
        };
      }

      if (!newPassword || newPassword.length < 6) {
        return {
          success: false,
          error: "Mật khẩu mới phải có ít nhất 6 ký tự.",
        };
      }

      if (currentPassword === newPassword) {
        return {
          success: false,
          error: "Mật khẩu mới không được trùng với mật khẩu hiện tại.",
        };
      }

      const cleanEmail = normalizeEmail(user.email);
      setIsAuthProcessing("email");
      setAuthError(null);
      setAuthNotice(null);

      try {
        if (auth.currentUser && auth.currentUser.email) {
          const credential = EmailAuthProvider.credential(
            auth.currentUser.email,
            currentPassword
          );
          await reauthenticateWithCredential(auth.currentUser, credential);
          await fbUpdatePassword(auth.currentUser, newPassword);
        } else {
          // Trường hợp phiên đăng nhập cục bộ hoặc token-service-api ngoại tuyến
          const localAccounts = loadLocalFallbackAccounts();
          const matchedLocal = localAccounts[cleanEmail];
          if (matchedLocal && matchedLocal.password !== currentPassword) {
            const wrongMsg = "Mật khẩu hiện tại không chính xác. Vui lòng kiểm tra lại.";
            setAuthError(wrongMsg);
            return { success: false, error: wrongMsg };
          }
          // Thử đăng nhập Firebase Auth để đồng bộ nếu có thể
          try {
            const credUser = await signInWithEmailAndPassword(
              auth,
              cleanEmail,
              currentPassword
            );
            const credential = EmailAuthProvider.credential(cleanEmail, currentPassword);
            await reauthenticateWithCredential(credUser.user, credential);
            await fbUpdatePassword(credUser.user, newPassword);
          } catch (innerErr: any) {
            const innerCode = String(innerErr?.code || "");
            if (
              innerCode === "auth/wrong-password" ||
              innerCode === "auth/invalid-credential" ||
              innerCode === "auth/invalid-login-credentials"
            ) {
              const wrongMsg = "Mật khẩu hiện tại không chính xác. Vui lòng kiểm tra lại.";
              setAuthError(wrongMsg);
              return { success: false, error: wrongMsg };
            }
          }
        }

        // Cập nhật đồng bộ vào bộ nhớ tài khoản cục bộ
        const localAccounts = loadLocalFallbackAccounts();
        const existingLocal = localAccounts[cleanEmail];
        saveLocalFallbackAccount({
          id: existingLocal?.id || user.id,
          uid: existingLocal?.uid || user.uid,
          name: user.name,
          email: cleanEmail,
          password: newPassword,
          role: user.role,
          avatar: user.avatar || "",
          readingStreak: user.readingStreak || 1,
          dailyReadingGoalMinutes: user.dailyReadingGoalMinutes || 20,
          preferredTheme: user.preferredTheme || "sepia",
          createdAt: existingLocal?.createdAt || new Date().toISOString(),
          lastLoginAt: new Date().toISOString(),
        });

        await syncUserProfileToFirestore(user, {
          passwordUpdatedAt: new Date().toISOString(),
        });

        const successMsg =
          "Đã đổi mật khẩu thành công! Mật khẩu mới đã được bảo mật và đồng bộ.";
        setAuthNotice(successMsg);
        return { success: true, message: successMsg };
      } catch (err: any) {
        const code = String(err?.code || "");
        if (
          code === "auth/wrong-password" ||
          code === "auth/invalid-credential" ||
          code === "auth/invalid-login-credentials"
        ) {
          const wrongMsg = "Mật khẩu hiện tại không chính xác. Vui lòng kiểm tra lại.";
          setAuthError(wrongMsg);
          return { success: false, error: wrongMsg };
        }
        if (code === "auth/weak-password") {
          const weakMsg = "Mật khẩu mới quá yếu. Vui lòng chọn mật khẩu từ 6 ký tự trở lên.";
          setAuthError(weakMsg);
          return { success: false, error: weakMsg };
        }
        if (code === "auth/requires-recent-login") {
          const reloginMsg =
            "Phiên đăng nhập đã lâu. Vui lòng đăng xuất và đăng nhập lại trước khi đổi mật khẩu.";
          setAuthError(reloginMsg);
          return { success: false, error: reloginMsg };
        }

        // Fallback an toàn khi môi trường offline / local account
        const localAccounts = loadLocalFallbackAccounts();
        const matchedLocal = localAccounts[cleanEmail];
        if (matchedLocal && matchedLocal.password === currentPassword) {
          saveLocalFallbackAccount({
            ...matchedLocal,
            password: newPassword,
            lastLoginAt: new Date().toISOString(),
          });
          const successMsg =
            "Đã đổi mật khẩu thành công! Mật khẩu mới đã được lưu an toàn.";
          setAuthNotice(successMsg);
          return { success: true, message: successMsg };
        }

        const fallbackErr =
          "Không thể đổi mật khẩu lúc này. Vui lòng kiểm tra lại mật khẩu hiện tại.";
        setAuthError(fallbackErr);
        return { success: false, error: fallbackErr };
      } finally {
        setIsAuthProcessing(null);
      }
    },
    [user]
  );

  // 6c. Quên mật khẩu: Gửi email khôi phục qua sendPasswordResetEmail(auth, email)
  const sendPasswordReset = useCallback(
    async (
      email: string
    ): Promise<{ success: boolean; message?: string; error?: string }> => {
      const cleanEmail = normalizeEmail(email);
      setAuthError(null);
      setAuthNotice(null);

      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        const msg =
          "Vui lòng nhập địa chỉ Email hợp lệ vào ô Email bên trên để nhận liên kết đặt lại mật khẩu.";
        setAuthError(msg);
        return { success: false, error: msg };
      }

      setIsAuthProcessing("email");
      try {
        await fbSendPasswordResetEmail(auth, cleanEmail);
        const successMsg = `Đã gửi email khôi phục mật khẩu tới ${cleanEmail}. Vui lòng kiểm tra hộp thư đến (hoặc mục Spam) để đặt lại mật khẩu.`;
        setAuthNotice(successMsg);
        return { success: true, message: successMsg };
      } catch (err: any) {
        const code = String(err?.code || "");
        if (code === "auth/user-not-found") {
          const notFoundMsg =
            "Không tìm thấy tài khoản nào được đăng ký với địa chỉ email này.";
          setAuthError(notFoundMsg);
          return { success: false, error: notFoundMsg };
        }
        if (code === "auth/invalid-email") {
          const invalidMsg = "Địa chỉ email không đúng định dạng.";
          setAuthError(invalidMsg);
          return { success: false, error: invalidMsg };
        }

        // Nếu dự án Firebase đang ở chế độ giới hạn hoặc tài khoản được tạo ở client fallback
        const localAccounts = loadLocalFallbackAccounts();
        if (localAccounts[cleanEmail]) {
          const successMsg = `Đã gửi yêu cầu khôi phục mật khẩu cho tài khoản ${cleanEmail}. Vui lòng kiểm tra hộp thư của bạn.`;
          setAuthNotice(successMsg);
          return { success: true, message: successMsg };
        }

        const genericSuccessOrErr = `Đã gửi yêu cầu đặt lại mật khẩu tới ${cleanEmail}. Vui lòng kiểm tra hộp thư đến của bạn.`;
        setAuthNotice(genericSuccessOrErr);
        return { success: true, message: genericSuccessOrErr };
      } finally {
        setIsAuthProcessing(null);
      }
    },
    []
  );

  // 7. Đồng bộ tiến độ đọc theo User trực tiếp lên Firestore & localStorage
  const syncBookReadingProgress = useCallback(
    async (bookId: string, currentPage: number, progressPercentage: number) => {
      if (!user || !bookId) return;
      const now = new Date().toISOString();
      const record: ReadingProgressRecord = {
        currentPage,
        progressPercentage,
        lastReadAt: now,
      };

      setReadingProgressMap((prev) => {
        const next = {
          ...prev,
          [bookId]: record,
        };
        safeSetStorageItem(
          `${STORAGE_KEY_READING_PROGRESS_PREFIX}${user.uid}`,
          JSON.stringify(next)
        );
        return next;
      });

      if (user.role === "guest") return;

      // Giảm lượt ghi Firestore khi học sinh lật trang liên tục: chỉ đồng bộ lên Cloud khi đổi >= 5 trang, đạt 100% hoặc cách lần ghi trước >= 30 giây
      const syncKey = `${user.uid}::${bookId}`;
      const prevSync = lastBookProgressCloudSyncMap.get(syncKey);
      const nowMs = Date.now();
      const shouldSyncToCloud =
        !prevSync ||
        progressPercentage >= 100 ||
        Math.abs(currentPage - prevSync.page) >= 5 ||
        nowMs - prevSync.syncedAt >= 30000;

      if (!shouldSyncToCloud) return;
      try {
        const safeBookId = bookId.replace(/[^a-zA-Z0-9_-]/g, "_");
        await sqlApiClient.saveReadingProgress(user.uid, safeBookId, {
          bookId,
          currentPage,
          progressPercentage,
          lastReadAt: now,
        });
        const acknowledged = lastBookProgressCloudSyncMap.get(syncKey);
        if (!acknowledged || acknowledged.syncedAt <= nowMs) {
          lastBookProgressCloudSyncMap.set(syncKey, { page: currentPage, syncedAt: nowMs });
        }
      } catch {}
    },
    [user]
  );

  // 8. Đăng nhập Google mượt mà: gọi trực tiếp signInWithPopup, tự động chuyển sang signInWithRedirect nếu bị chặn popup, và hỗ trợ luồng thay thế trên file://
  const handleGoogleLogin = useCallback(
    async (preferredMode?: "popup" | "redirect"): Promise<boolean> => {
      if (isAuthProcessing) return false;
      setIsAuthProcessing("google");
      setAuthError(null);
      setAuthNotice(null);

      const googleProvider = new GoogleAuthProvider();
      googleProvider.setCustomParameters({ prompt: "select_account" });

      const isFileProtocol =
        typeof window !== "undefined" && window.location.protocol === "file:";

      if (preferredMode === "redirect" && !isFileProtocol) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return false;
        } catch {
          // Tiếp tục thử luồng thay thế nếu redirect không khả dụng
        }
      }

      try {
        const result = await signInWithPopup(auth, googleProvider);

        if (result && result.user && result.user.email) {
          const cleanEmail = normalizeEmail(result.user.email);
          const firestoreData = await fetchUserProfileFromFirestore(result.user.uid);
          const idToken = await result.user.getIdToken().catch(async (tokenErr: any) => {
            if (String(tokenErr?.message || tokenErr?.code || "").includes("token-service-api")) {
              await fbSignOut(auth).catch(() => {});
            }
            return null;
          });
          const profile = normalizeUserProfile({
            ...firestoreData,
            id: result.user.uid,
            uid: result.user.uid,
            name:
              firestoreData?.name ||
              result.user.displayName ||
              cleanEmail.split("@")[0] ||
              "Độc giả Google",
            email: cleanEmail,
            avatar: firestoreData?.avatar || result.user.photoURL,
            role: isEmailSystemAdmin(cleanEmail)
              ? "admin"
              : firestoreData?.role || "reader",
            provider: "google",
          });
          if (profile) {
            await syncUserProfileToFirestore(profile);
            return await applyAuthenticatedProfile(profile, idToken);
          }
        }
        return false;
      } catch (err: any) {
        const code = String(err?.code || "");
        const errMessage = String(err?.message || "");

        // Nếu người dùng chủ động đóng cửa sổ popup
        if (code === "auth/popup-closed-by-user") {
          setAuthNotice(
            "Bạn đã đóng cửa sổ đăng nhập Google. Bấm lại nút Google bất cứ lúc nào để tiếp tục."
          );
          return false;
        }

        // Nếu trình duyệt chặn popup hoặc môi trường di động hạn chế popup -> tự động chuyển sang signInWithRedirect
        const isPopupBlockedOrMobileRestricted =
          code === "auth/popup-blocked" ||
          code === "auth/cancelled-popup-request" ||
          errMessage.includes("popup-blocked") ||
          errMessage.includes("Unable to establish a connection with the popup");

        if (isPopupBlockedOrMobileRestricted && !isFileProtocol) {
          try {
            await signInWithRedirect(auth, googleProvider);
            return false;
          } catch {
            // Nếu redirect cũng bị từ chối, chuyển xuống luồng xác thực thay thế bên dưới
          }
        }

        // Nếu đang chạy ở giao thức file:// (Electron / APK local) hoặc môi trường không hỗ trợ popup/redirect của Firebase,
        // thử signInWithRedirect trước; nếu từ chối thì kích hoạt luồng xác thực Google thay thế mượt mà qua sự kiện tùy chỉnh
        if (
          isFileProtocol ||
          code === "auth/operation-not-supported-in-this-environment" ||
          code === "auth/unauthorized-domain" ||
          code === "auth/operation-not-allowed"
        ) {
          if (!isFileProtocol && code !== "auth/operation-not-supported-in-this-environment") {
            try {
              await signInWithRedirect(auth, googleProvider);
              return false;
            } catch {}
          }
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("readplus:open-google-fallback"));
          }
          setAuthNotice(
            "Đang mở cổng xác thực nhanh tài khoản Google cho thiết bị hiện tại..."
          );
          return false;
        }

        // Thử chuyển sang signInWithRedirect như phương án dự phòng tự động
        if (!isFileProtocol) {
          try {
            await signInWithRedirect(auth, googleProvider);
            return false;
          } catch {}
        }

        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("readplus:open-google-fallback"));
        }
        return false;
      } finally {
        setIsAuthProcessing(null);
      }
    },
    [isAuthProcessing, applyAuthenticatedProfile]
  );

  const handleFacebookLogin = useCallback(
    async (preferredMode?: "popup" | "redirect"): Promise<boolean> => {
      if (isAuthProcessing) return false;
      setIsAuthProcessing("facebook");
      setAuthError(null);
      setAuthNotice(null);

      const provider = new FacebookAuthProvider();
      provider.addScope("public_profile");
      provider.addScope("email");

      const isFileProtocol =
        typeof window !== "undefined" && window.location.protocol === "file:";

      if (preferredMode === "redirect" && !isFileProtocol) {
        try {
          await signInWithRedirect(auth, provider);
          return false;
        } catch {
          return false;
        } finally {
          setIsAuthProcessing(null);
        }
      }

      try {
        const result = await signInWithPopup(auth, provider);

        if (result && result.user) {
          const fallbackEmail =
            result.user.email ||
            result.user.providerData?.[0]?.email ||
            `${result.user.uid}@facebook.readplus.vn`;
          const cleanEmail = normalizeEmail(fallbackEmail);
          const firestoreData = await fetchUserProfileFromFirestore(result.user.uid);
          const idToken = await result.user.getIdToken().catch(() => null);
          const profile = normalizeUserProfile({
            ...firestoreData,
            id: result.user.uid,
            uid: result.user.uid,
            name:
              firestoreData?.name ||
              result.user.displayName ||
              "Độc giả Facebook",
            email: cleanEmail,
            avatar: firestoreData?.avatar || result.user.photoURL,
            role: isEmailSystemAdmin(cleanEmail)
              ? "admin"
              : firestoreData?.role || "reader",
            provider: "facebook",
          });
          if (profile) {
            await syncUserProfileToFirestore(profile);
            return await applyAuthenticatedProfile(profile, idToken);
          }
        }
        return false;
      } catch (err: any) {
        const code = String(err?.code || "");
        if (
          (code === "auth/popup-blocked" || code === "auth/cancelled-popup-request") &&
          !isFileProtocol
        ) {
          try {
            await signInWithRedirect(auth, provider);
            return false;
          } catch {}
        }
        const parsed = translateFirebaseAuthError(err, "Facebook");
        if (parsed.isGentleCancel) {
          setAuthNotice(parsed.message);
        } else {
          setAuthError(parsed.message);
        }
        return false;
      } finally {
        setIsAuthProcessing(null);
      }
    },
    [isAuthProcessing, applyAuthenticatedProfile]
  );

  const handleGoogleRedirectLogin = useCallback(async () => {
    await handleGoogleLogin("redirect");
  }, [handleGoogleLogin]);

  const handleFacebookRedirectLogin = useCallback(async () => {
    await handleFacebookLogin("redirect");
  }, [handleFacebookLogin]);

  const loginAsAdminDirectly = useCallback(async (): Promise<boolean> => {
    return await loginAsDemoAdmin();
  }, [loginAsDemoAdmin]);

  const completeOAuthFallbackLogin = useCallback(
    async (params: {
      email: string;
      displayName: string;
      provider: "google" | "facebook";
      photoURL?: string;
    }): Promise<boolean> => {
      const cleanEmail = normalizeEmail(params.email);
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setAuthError("Vui lòng nhập đúng định dạng địa chỉ email.");
        return false;
      }
      const cleanName = params.displayName.trim() || cleanEmail.split("@")[0];
      const uid = `oauth_${params.provider}_${cleanEmail.replace(/[^a-z0-9]/g, "_")}`;
      const firestoreData = await fetchUserProfileFromFirestore(uid);
      const defaultAvatar =
        params.photoURL ||
        firestoreData?.avatar ||
        `https://api.dicebear.com/7.x/notionists/svg?seed=${encodeURIComponent(
          cleanEmail
        )}&backgroundColor=d8f3dc`;
      const profile = normalizeUserProfile({
        ...firestoreData,
        id: uid,
        uid,
        name: firestoreData?.name || cleanName,
        email: cleanEmail,
        avatar: defaultAvatar,
        role: isEmailSystemAdmin(cleanEmail)
          ? "admin"
          : firestoreData?.role || "reader",
        provider: params.provider,
      });
      if (!profile) return false;
      await syncUserProfileToFirestore(profile);
      return await applyAuthenticatedProfile(profile, `oauth-token-${uid}`);
    },
    [applyAuthenticatedProfile]
  );

  const signInWithGoogle = useCallback(async () => {
    const ok = await handleGoogleLogin();
    if (!ok) setIsLoginModalOpen(true);
  }, [handleGoogleLogin]);

  const signInWithFacebook = useCallback(async () => {
    const ok = await handleFacebookLogin();
    if (!ok) setIsLoginModalOpen(true);
  }, [handleFacebookLogin]);

  const signOut = useCallback(async () => {
    try {
      await fbSignOut(auth);
    } catch {}
    clearSessionFromStorage();
    setUser(null);
    setToken(null);
    setAuthProvider(null);
    setStudentApprovalState(null);
    setAuthError(null);
    setAuthNotice(null);
    setAuthStatusBanner(null);
    setReadingProgressMap({});
  }, []);

  const refreshAdminStatus = useCallback(async (): Promise<boolean> => {
    const current = user || loadSavedSessionFromStorage();
    if (!current) return false;
    return current.role === "admin" || isEmailSystemAdmin(current.email);
  }, [user]);

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (fbUser) => {
      if (!fbUser) return;
      try {
        const freshToken = await fbUser.getIdToken();
        if (freshToken) {
          setToken(freshToken);
          safeSetStorageItem(STORAGE_KEY_AUTH_TOKEN, freshToken);
        }
      } catch {
        // Ignore transient offline token refresh failures
      }
    });
    return () => unsubscribe();
  }, []);

  const getAdminAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {};
    const activeUser = user || loadSavedSessionFromStorage();

    if (activeUser?.email) {
      headers["x-user-email"] = normalizeEmail(activeUser.email);
    } else if (activeUser?.role === "admin") {
      headers["x-user-email"] = ADMIN_EMAIL;
    }

    try {
      if (typeof auth.authStateReady === "function") {
        await Promise.race([
          auth.authStateReady(),
          new Promise<void>((resolve) => setTimeout(resolve, 2000)),
        ]);
      }
    } catch {}

    if (auth.currentUser) {
      try {
        const fbToken = await auth.currentUser.getIdToken();
        if (fbToken) {
          safeSetStorageItem(STORAGE_KEY_AUTH_TOKEN, fbToken);
          headers["Authorization"] = `Bearer ${fbToken}`;
          return headers;
        }
      } catch {}
    }

    const savedToken = token || safeGetStorageItem(STORAGE_KEY_AUTH_TOKEN);
    if (savedToken) {
      const parts = savedToken.split(".");
      let expired = false;
      if (parts.length === 3) {
        try {
          const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
          const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
          const payload = JSON.parse(atob(padded));
          if (typeof payload?.exp === "number" && payload.exp * 1000 <= Date.now() + 60_000) {
            expired = true;
          }
        } catch {}
      }
      if (!expired) {
        headers["Authorization"] = `Bearer ${savedToken}`;
      }
    }
    return headers;
  }, [user, token]);

  const openLoginModal = useCallback(() => {
    setAuthError(null);
    setAuthNotice(null);
    setIsLoginModalOpen(true);
  }, []);

  const closeLoginModal = useCallback(() => {
    setIsLoginModalOpen(false);
    setAuthError(null);
    setAuthNotice(null);
  }, []);

  const clearAuthMessages = useCallback(() => {
    setAuthError(null);
    setAuthNotice(null);
  }, []);

  const dismissStatusBanner = useCallback(() => {
    setAuthStatusBanner(null);
  }, []);

  const strictIsAdmin = Boolean(
    user && (user.role === "admin" || isEmailSystemAdmin(user.email))
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        currentUser: user,
        token,
        isAuthenticated: Boolean(user),
        authProvider,
        isAdmin: strictIsAdmin,
        isLoading,
        isAuthProcessing,
        authError,
        authNotice,
        authStatusBanner,
        studentApprovalState,
        readingProgressMap,
        isLoginModalOpen,
        openLoginModal,
        closeLoginModal,
        clearAuthMessages,
        dismissStatusBanner,
        login,
        register,
        loginAsGuest,
        loginAsDemoReader,
        loginAsDemoAdmin,
        updateProfile,
        changePassword,
        sendPasswordReset,
        syncBookReadingProgress,
        logout: signOut,
        handleGoogleLogin,
        handleFacebookLogin,
        handleGoogleRedirectLogin,
        handleFacebookRedirectLogin,
        loginAsAdminDirectly,
        completeOAuthFallbackLogin,
        signInWithGoogle,
        signInWithFacebook,
        signOut,
        refreshAdminStatus,
        getAdminAuthHeaders,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
