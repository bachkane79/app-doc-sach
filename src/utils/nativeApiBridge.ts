/**
 * Cầu nối mạng thông minh (Native Runtime Bridge) cho ứng dụng READ+
 * Đảm bảo khi đóng gói ra file .exe (Tauri Desktop) hoặc .apk (Capacitor Android),
 * mọi lời gọi fetch('/api/...') đều tự động định tuyến về máy chủ Cloud của ứng dụng,
 * giúp 100% tính năng (AI Gemini, tìm sách, đồng bộ, quản trị) hoạt động nguyên vẹn.
 */

function sanitizeEnvUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (
    !trimmed ||
    trimmed === "undefined" ||
    trimmed === "null" ||
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(trimmed)
  ) {
    return "";
  }
  return trimmed.replace(/\/+$/, "");
}

export const DEFAULT_CLOUD_BACKEND_URL =
  sanitizeEnvUrl(import.meta.env?.VITE_API_BASE_URL) ||
  "https://ais-pre-vlpauyxy2poqzhgua3x7zf-346439495378.asia-east1.run.app";

export function isStandaloneNativeBuild(): boolean {
  if (typeof window === "undefined") return false;

  const protocol = window.location.protocol;
  const hostname = window.location.hostname;

  // Nhận diện môi trường Tauri (.exe) hoặc Capacitor (.apk)
  if (
    protocol === "tauri:" ||
    protocol === "capacitor:" ||
    protocol === "file:" ||
    hostname === "tauri.localhost" ||
    Boolean((window as any).__TAURI_INTERNALS__) ||
    Boolean((window as any).Capacitor?.isNativePlatform?.())
  ) {
    return true;
  }

  return false;
}

export function resolveApiUrl(path: string): string {
  if (!path) return "";
  const cleanPath = path.replace(/^undefined/i, "").trim();
  if (/^https?:\/\//i.test(cleanPath)) {
    // Chặn lỗi dính localhost trên môi trường production thực tế
    if (
      typeof window !== "undefined" &&
      window.location.hostname !== "localhost" &&
      window.location.hostname !== "127.0.0.1" &&
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(cleanPath)
    ) {
      return cleanPath.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, "");
    }
    return cleanPath;
  }
  if (!cleanPath.startsWith("/api/")) return cleanPath;
  if (isStandaloneNativeBuild()) {
    const baseUrl = DEFAULT_CLOUD_BACKEND_URL.replace(/\/+$/, "");
    return `${baseUrl}${cleanPath}`;
  }
  return cleanPath;
}

export function installNativeApiBridge(): void {
  if (typeof window === "undefined" || typeof window.fetch !== "function") return;

  // Chỉ định tuyến lại fetch khi chạy trong bản đóng gói độc lập (.apk / .exe)
  if (!isStandaloneNativeBuild()) return;

  try {
    const descriptor = Object.getOwnPropertyDescriptor(window, "fetch");
    if (descriptor && !descriptor.writable && !descriptor.configurable) {
      return;
    }

    const originalFetch = window.fetch.bind(window);
    const baseUrl = DEFAULT_CLOUD_BACKEND_URL.replace(/\/+$/, "");

    const bridgedFetch = async (
      input: RequestInfo | URL,
      init?: RequestInit
    ): Promise<Response> => {
      if (typeof input === "string" && input.startsWith("/api/")) {
        return originalFetch(`${baseUrl}${input}`, init);
      }
      return originalFetch(input, init);
    };

    Object.defineProperty(window, "fetch", {
      value: bridgedFetch,
      configurable: true,
      writable: true,
    });
  } catch {
    // Bỏ qua an toàn nếu môi trường khóa thuộc tính window.fetch
  }
}
