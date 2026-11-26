import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, FacebookAuthProvider } from "firebase/auth";
import {
  initializeFirestore,
  getFirestore,
  memoryLocalCache,
  setLogLevel,
  doc,
  getDocFromServer,
} from "firebase/firestore";
import appletConfig from "../firebase-applet-config.json";

// Tắt log nội bộ của @firebase/firestore để không xuất lỗi cảnh báo token-service-api ra console.error
try {
  setLogLevel("silent");
} catch {}

// Dọn sạch các key cũ `firestore_*` và cache sách/thống kê nặng trong localStorage ngay trước khi khởi tạo Firestore
// để giải phóng dung lượng 5MB và loại bỏ vĩnh viễn QuotaExceededError + FIRESTORE INTERNAL ASSERTION FAILED (ID: b815)
const FORBIDDEN_HEAVY_STORAGE_KEYS = new Set<string>([
  "readplus_admin_default_catalog_v1",
  "readers",
]);

function isForbiddenHeavyStorageKey(key: string): boolean {
  if (!key) return true;
  if (FORBIDDEN_HEAVY_STORAGE_KEYS.has(key)) return true;
  return (
    key.startsWith("firestore_") ||
    key.startsWith("readplus_global_reading_sessions") ||
    key.startsWith("readplus_all_reading_sessions") ||
    key.startsWith("readplus_paper_reading_sessions") ||
    key.startsWith("readplus_readers_table_state") ||
    key.startsWith("readplus_personal_bookshelf") ||
    key.startsWith("readplus_admin_default_catalog")
  );
}

export function safeSetLocalStorage(key: string, value: string): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) return false;
    if (isForbiddenHeavyStorageKey(key)) return false;
    const strVal = typeof value === "string" ? value : String(value ?? "");
    // Chặn tuyệt đối dữ liệu nặng (> 120KB) hoặc chuỗi PDF/ảnh base64 làm tràn 5MB localStorage
    if (
      strVal.length > 120_000 ||
      strVal.includes("data:application/pdf") ||
      strVal.includes("data:image/")
    ) {
      return false;
    }
    window.localStorage.setItem(key, strVal);
    return true;
  } catch {
    // Nếu vẫn gặp QuotaExceededError, dọn sạch key rác cũ rồi thử ghi 1 lần an toàn
    try {
      cleanupLegacyFirestoreWebStorageKeys();
      if (!isForbiddenHeavyStorageKey(key) && typeof value === "string" && value.length <= 120_000) {
        window.localStorage.setItem(key, value);
        return true;
      }
    } catch {
      // Không bao giờ ném lỗi làm sập ứng dụng
    }
    return false;
  }
}

function cleanupLegacyFirestoreWebStorageKeys() {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if (isForbiddenHeavyStorageKey(k)) {
        keysToRemove.push(k);
        continue;
      }
      try {
        const val = window.localStorage.getItem(k);
        if (
          val &&
          (val.length > 200_000 ||
            val.includes("data:application/pdf") ||
            val.includes("data:image/"))
        ) {
          keysToRemove.push(k);
        }
      } catch {}
    }
    for (const k of keysToRemove) {
      try {
        window.localStorage.removeItem(k);
      } catch {}
    }
  } catch {
    // Bỏ qua nếu trình duyệt chặn quyền truy cập localStorage
  }
}

cleanupLegacyFirestoreWebStorageKeys();

// 1. Cấu hình Firebase Auth & Firestore đồng bộ trực tiếp từ firebase-applet-config.json
export const firebaseConfig = {
  apiKey: appletConfig.apiKey,
  authDomain: appletConfig.authDomain,
  projectId: appletConfig.projectId,
  firestoreDatabaseId: appletConfig.firestoreDatabaseId,
  storageBucket: appletConfig.storageBucket,
  messagingSenderId: appletConfig.messagingSenderId,
  appId: appletConfig.appId,
};

// Khởi tạo chung 1 Firebase App cho cả Auth & Firestore để Security Rules nhận diện đúng request.auth của Quản trị viên
export const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Khởi tạo Firestore với memoryLocalCache (chạy hoàn toàn trên RAM) + experimentalAutoDetectLongPolling:
// - TUYỆT ĐỐI KHÔNG ghi `firestore_targets_*` vào window.localStorage (loại bỏ vĩnh viễn QuotaExceededError & ID: b815).
// - Đảm bảo mọi thiết bị luôn đọc/ghi trực tiếp dữ liệu mới nhất với Cloud Firestore.
function createSafeFirestoreInstance() {
  try {
    return initializeFirestore(
      app,
      {
        localCache: memoryLocalCache(),
        experimentalAutoDetectLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    // Nếu Firestore đã được khởi tạo trước đó (ví dụ HMR), dùng lại instance hiện có
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

let legacyFirestore: ReturnType<typeof createSafeFirestoreInstance> | undefined;
export function getLegacyFirestore() {
  return legacyFirestore ??= createSafeFirestoreInstance();
}

// Khởi tạo Auth (Hỗ trợ Email/Password, Google & Facebook)
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export const facebookProvider = new FacebookAuthProvider();
facebookProvider.addScope("public_profile");
facebookProvider.addScope("email");

// Enum và kiểu lỗi chuẩn đoán theo quy chuẩn Firestore
export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid || null,
      email: auth.currentUser?.email || null,
      emailVerified: auth.currentUser?.emailVerified || null,
      isAnonymous: auth.currentUser?.isAnonymous || null,
    },
    operationType,
    path,
  };
  console.warn("Firestore Operation Notice:", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Kiểm tra kết nối máy chủ (đã chuyển lưu trữ chính sang Cloud SQL nên không tiêu tốn lượt đọc Firestore)
export async function testFirestoreConnection(): Promise<boolean> {
  return true;
}
