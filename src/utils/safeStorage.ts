/**
 * Hệ thống bảo vệ dữ liệu localStorage, chống mất dữ liệu khi cập nhật phiên bản,
 * chống tràn bộ nhớ QuotaExceededError (loại bỏ Base64 nặng) & fetchWithTimeout (AbortController 15s)
 * giúp READ+ hoạt động ổn định trên iOS Safari, Android Chrome, Zalo/Messenger WebView và PC.
 */

export const APP_VERSION = "2026.11.23-v8";
export const APP_VERSION_KEY = "readplus_app_schema_version_v1";
export const STORAGE_VERSION = "v2026_11_23_clean";
export const STORAGE_VERSION_KEY = "readplus_storage_version";

const STALE_CACHE_KEY_PREFIXES = [
  "reading_stats",
  "readplus_stats",
  "readplus_reading_stats",
  "readplus_reading_time",
  "reading_logs",
  "readplus_journal",
  "readplus_history",
  "readplus_book_progress",
  "readplus_reading_progress",
  "readplus_personal_bookshelf",
  "readplus_global_reading_sessions",
  "readplus_all_reading_sessions",
  "readplus_paper_reading_sessions",
  "readplus_readers_table_state",
  "readplus_reader_direct_overrides",
  "readplus_admin_student_profile",
  "readplus_admin_session_assignments",
  "readplus_active_reading_timer",
  "readplus_external_web_reading_session",
  "readplus_session_credited_minutes",
  "readplus_pending_unload_sessions",
  "readplus_unsynced_beacon_sessions",
  "readplus_admin_default_catalog",
  "readers",
  "firestore_",
];

const PROTECTED_AUTH_KEY_SUBSTRINGS = [
  "auth",
  "current_user",
  "social_user",
  "local_accounts",
  "isadmin",
  "my_khkt_reg_id",
  "my_khkt_cccd",
  "storage_version",
  "app_schema_version",
  "theme",
  "appearance",
  "deleted_book_ids",
];

/**
 * Tự động giải phóng dung lượng localStorage lúc khởi động và khi phát hiện tràn bộ nhớ (QuotaExceededError):
 * - Luôn xóa các key rác `firestore_*` do tab manager cũ sinh ra.
 * - Luôn xóa cache danh sách sách nặng (`readplus_admin_default_catalog_v1`, sách đã chuyển sang IndexedDB)
 *   và các key thống kê/phiên đọc hệ thống nặng.
 * - Xóa mọi key cache nặng (> 50KB) không thuộc nhóm thông tin đăng nhập/định danh.
 */
export function pruneOversizedLocalStorageCache(aggressive = false): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const sizeLimit = aggressive ? 20000 : 50000;
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if (
        k.startsWith("firestore_") ||
        k === "readplus_admin_default_catalog_v1" ||
        k.startsWith("readplus_global_reading_sessions") ||
        k.startsWith("readplus_all_reading_sessions") ||
        k.startsWith("readplus_paper_reading_sessions") ||
        k.startsWith("readplus_readers_table_state") ||
        k.startsWith("readplus_personal_bookshelf")
      ) {
        keysToRemove.push(k);
        continue;
      }
      const lower = k.toLowerCase();
      const isProtected = PROTECTED_AUTH_KEY_SUBSTRINGS.some((sub) => lower.includes(sub));
      if (isProtected) continue;
      const val = window.localStorage.getItem(k);
      if (val && (val.length > sizeLimit || val.includes(";base64,"))) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      try {
        window.localStorage.removeItem(k);
      } catch {}
    }
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Loại bỏ các chuỗi Base64 quá lớn (> 45KB) khỏi object/array trước khi ghi vào localStorage
 * để tránh lỗi QuotaExceededError (5MB limit trên trình duyệt di động)
 */
function stripHeavyBase64ForLocalStorage(rawValue: string): string {
  if (!rawValue || rawValue.length < 48000) {
    return rawValue;
  }
  try {
    return rawValue.replace(
      /"data:(?:image|application)\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]{45000,}"/g,
      '""'
    );
  } catch {
    return rawValue;
  }
}

/**
 * Đọc giá trị từ localStorage an toàn (không bao giờ ném lỗi kể cả khi Safari bật Private Browsing
 * hoặc WebView chặn quyền truy cập bộ nhớ)
 */
export function safeGetItem(key: string): string | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Ghi giá trị vào localStorage an toàn (tự động xử lý QuotaExceededError và cắt bỏ Base64 nặng)
 */
export function safeSetItem(key: string, value: string): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) return false;
    const safePayload = stripHeavyBase64ForLocalStorage(value);
    // Không bao giờ cho phép 1 key đơn lẻ chiếm quá 350KB trong localStorage (dữ liệu lớn lưu IndexedDB / Firestore)
    if (safePayload.length > 350000) {
      return false;
    }
    window.localStorage.setItem(key, safePayload);
    return true;
  } catch {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        pruneOversizedLocalStorageCache(true);
        const compactPayload = stripHeavyBase64ForLocalStorage(value);
        if (compactPayload.length > 350000) {
          return false;
        }
        window.localStorage.setItem(key, compactPayload);
        return true;
      }
    } catch {
      // Bỏ qua an toàn để không làm văng ứng dụng
    }
    return false;
  }
}

/**
 * Hàm xóa key khỏi localStorage an toàn
 */
export function safeRemoveItem(key: string): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.removeItem(key);
  } catch {}
}

// Giữ nguyên các tên hàm tương thích ngược với các module khác trong dự án
export const safeGetStorageItem = safeGetItem;
export const safeSetStorageItem = safeSetItem;
export const safeSetLocalStorage = safeSetItem;
export const safeRemoveStorageItem = safeRemoveItem;

/**
 * Giải mã JSON an toàn với giá trị fallback mặc định và hàm kiểm tra kiểu dữ liệu
 */
export function safeParseJson<T>(
  raw: string | null | undefined,
  fallback: T,
  validator?: (parsed: any) => boolean
): T {
  if (
    raw === null ||
    raw === undefined ||
    raw === "" ||
    raw === "undefined" ||
    raw === "null"
  ) {
    return fallback;
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed === null || parsed === undefined) {
      return fallback;
    }
    if (validator && !validator(parsed)) {
      return fallback;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

/**
 * Đọc và parse JSON trực tiếp từ localStorage với fallback an toàn ([] hoặc {})
 * KHÔNG ghi đè xóa dữ liệu gốc trong localStorage.
 */
export function safeGetJson<T>(
  key: string,
  fallback: T,
  validator?: (parsed: any) => boolean
): T {
  const raw = safeGetItem(key);
  return safeParseJson<T>(raw, fallback, validator);
}

/**
 * Hàm gọi API với bộ đếm ngược AbortController (mặc định 15 giây)
 * Chống treo giao diện khi mạng yếu hoặc Gemini API phản hồi chậm
 */
export async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs: number = 15000
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    try {
      controller.abort();
    } catch {}
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    return response;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Tự động dọn rác localStorage cũ bằng phiên bản (Storage Versioning):
 * Khi khởi động app, nếu localStorage chưa khớp STORAGE_VERSION ("v2026_11_23_clean")
 * thì xóa toàn bộ các key cache dữ liệu đọc/thống kê/phiên đọc cũ để mọi thiết bị (PC và điện thoại)
 * đồng bộ sạch 100% từ nguồn chuẩn duy nhất là Firestore.
 */
export function verifyAndMigrateStorageVersion(): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const currentVersion = window.localStorage.getItem(STORAGE_VERSION_KEY);
    if (currentVersion !== STORAGE_VERSION) {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        if (!key) continue;
        if (
          STALE_CACHE_KEY_PREFIXES.some(
            (prefix) => key === prefix || key.startsWith(`${prefix}_`) || key.startsWith(prefix)
          )
        ) {
          keysToRemove.push(key);
        }
      }
      for (const k of keysToRemove) {
        try {
          window.localStorage.removeItem(k);
        } catch {}
      }
      if (window.sessionStorage) {
        const sessionKeysToRemove: string[] = [];
        for (let i = 0; i < window.sessionStorage.length; i++) {
          const sKey = window.sessionStorage.key(i);
          if (!sKey) continue;
          if (
            STALE_CACHE_KEY_PREFIXES.some(
              (prefix) => sKey === prefix || sKey.startsWith(`${prefix}_`) || sKey.startsWith(prefix)
            )
          ) {
            sessionKeysToRemove.push(sKey);
          }
        }
        for (const sk of sessionKeysToRemove) {
          try {
            window.sessionStorage.removeItem(sk);
          } catch {}
        }
      }
      safeSetItem(STORAGE_VERSION_KEY, STORAGE_VERSION);
    }
    // Luôn dọn sạch key rác firestore_* và cache quá lớn trên mỗi lần khởi động
    pruneOversizedLocalStorageCache();
    safeSetItem(APP_VERSION_KEY, APP_VERSION);
  } catch (err) {
    console.warn("Đã xử lý an toàn quá trình kiểm tra phiên bản bộ nhớ:", err);
  }
}

export const sanitizeReadPlusStorageOnBoot = verifyAndMigrateStorageVersion;

/**
 * Xóa sạch cache dữ liệu đọc cũ và tải lại trang để đồng bộ từ Firestore
 */
export function clearCorruptedReadPlusCacheAndReload(): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem(STORAGE_VERSION_KEY);
      verifyAndMigrateStorageVersion();
    }
  } catch {}
  if (typeof window !== "undefined") {
    window.location.reload();
  }
}

/**
 * Kiểm tra xem người dùng có đang mở web bên trong trình duyệt nhúng của Zalo / Messenger / Facebook hay không
 */
export function detectEmbeddedInAppBrowser(): {
  isEmbedded: boolean;
  appName: string;
} {
  try {
    if (typeof navigator === "undefined" || !navigator.userAgent) {
      return { isEmbedded: false, appName: "" };
    }
    const ua = navigator.userAgent;
    if (/Zalo/i.test(ua)) {
      return { isEmbedded: true, appName: "Zalo" };
    }
    if (/FBAN|FBAV|Messenger|Instagram/i.test(ua)) {
      return { isEmbedded: true, appName: "Messenger / Facebook" };
    }
    return { isEmbedded: false, appName: "" };
  } catch {
    return { isEmbedded: false, appName: "" };
  }
}
