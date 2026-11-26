import { Book } from "../types";

export interface ParsedBookDeepLink {
  bookParam: string;
  pageParam: number | null;
}

/**
 * Chuẩn hóa chuỗi tiếng Việt thành slug không dấu để hỗ trợ khớp link theo ID hoặc tiêu đề sách.
 */
export function slugifyBookIdentifier(value: string): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Đọc tham số `?book=...&page=...` an toàn từ URL hiện tại.
 */
export function parseBookDeepLinkFromUrl(search?: string): ParsedBookDeepLink {
  try {
    const rawSearch =
      typeof search === "string"
        ? search
        : typeof window !== "undefined"
        ? window.location.search
        : "";
    const params = new URLSearchParams(rawSearch);
    const bookParam = (params.get("book") || "").trim();
    const rawPage = params.get("page");
    let pageParam: number | null = null;
    if (rawPage !== null && rawPage.trim() !== "") {
      const parsed = Number.parseInt(rawPage.trim(), 10);
      if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 100000) {
        pageParam = parsed;
      }
    }
    return { bookParam, pageParam };
  } catch {
    return { bookParam: "", pageParam: null };
  }
}

/**
 * Tạo đường dẫn tương đối `/?book=...&page=...` tương thích 100% Netlify (không 404).
 */
export function buildBookDeepLinkPath(bookId: string, page?: number): string {
  const safeId = String(bookId || "").trim();
  if (!safeId) return "/";
  const safePage =
    typeof page === "number" && Number.isFinite(page) && page >= 1
      ? Math.floor(page)
      : 1;
  return `/?book=${encodeURIComponent(safeId)}&page=${safePage}`;
}

/**
 * Tạo đường dẫn chia sẻ đầy đủ (origin + /?book=...&page=...).
 */
export function buildBookShareUrl(bookId: string, page?: number): string {
  const path = buildBookDeepLinkPath(bookId, page);
  if (typeof window === "undefined") return path;
  return `${window.location.origin}${path}`;
}

/**
 * Đẩy URL sách mới vào History stack khi mở sách (hỗ trợ nút Back của trình duyệt).
 */
export function pushBookDeepLinkUrl(bookId: string, page?: number): void {
  if (typeof window === "undefined" || !bookId) return;
  try {
    const safePage =
      typeof page === "number" && Number.isFinite(page) && page >= 1
        ? Math.floor(page)
        : 1;
    const nextPath = buildBookDeepLinkPath(bookId, safePage);
    const currentPath = `${window.location.pathname}${window.location.search}`;
    if (currentPath === nextPath) return;

    const currentParsed = parseBookDeepLinkFromUrl(window.location.search);
    if (currentParsed.bookParam === bookId) {
      window.history.replaceState({ bookId, page: safePage }, "", nextPath);
    } else {
      window.history.pushState({ bookId, page: safePage }, "", nextPath);
    }
  } catch {
    // Ignore history errors in restricted sandboxes
  }
}

/**
 * Cập nhật tham số `page` trên URL bằng replaceState khi lật trang (không làm rối lịch sử nút Back).
 */
export function replaceBookDeepLinkPage(bookId: string, page?: number): void {
  if (typeof window === "undefined" || !bookId) return;
  try {
    const safePage =
      typeof page === "number" && Number.isFinite(page) && page >= 1
        ? Math.floor(page)
        : 1;
    const nextPath = buildBookDeepLinkPath(bookId, safePage);
    const currentPath = `${window.location.pathname}${window.location.search}`;
    if (currentPath === nextPath) return;
    window.history.replaceState({ bookId, page: safePage }, "", nextPath);
  } catch {
    // Ignore history errors
  }
}

/**
 * Xóa tham số `?book` và `&page` khỏi URL về lại đường dẫn sạch `/` khi đóng trình đọc.
 */
export function clearBookDeepLinkUrl(): void {
  if (typeof window === "undefined") return;
  try {
    const params = new URLSearchParams(window.location.search);
    if (!params.has("book") && !params.has("page")) return;
    params.delete("book");
    params.delete("page");
    const remaining = params.toString();
    const cleanUrl = remaining ? `/?${remaining}` : "/";
    window.history.replaceState({}, "", cleanUrl);
  } catch {
    // Ignore history errors
  }
}

/**
 * Tìm sách khớp với tham số `?book=...` (ưu tiên khớp chính xác `book.id`, sau đó tới slug/tiêu đề không dấu).
 */
export function findBookMatchingDeepLink(
  books: Book[],
  rawBookParam: string
): Book | undefined {
  const target = String(rawBookParam || "").trim();
  if (!target || !Array.isArray(books) || books.length === 0) return undefined;

  // 1. Khớp chính xác ID
  const exactId = books.find((b) => b && b.id === target);
  if (exactId) return exactId;

  // 2. Khớp ID không phân biệt hoa/thường
  const targetLower = target.toLowerCase();
  const ciId = books.find(
    (b) => b && typeof b.id === "string" && b.id.trim().toLowerCase() === targetLower
  );
  if (ciId) return ciId;

  // 3. Khớp theo slug không dấu của ID hoặc tiêu đề sách (VD: ?book=chu-be-rac-roi)
  const targetSlug = slugifyBookIdentifier(target);
  if (!targetSlug) return undefined;

  const byIdSlug = books.find(
    (b) => b && slugifyBookIdentifier(b.id) === targetSlug
  );
  if (byIdSlug) return byIdSlug;

  return books.find(
    (b) => b && slugifyBookIdentifier(b.title) === targetSlug
  );
}

/**
 * Sao chép chuỗi vào clipboard kèm fallback `<textarea>` + `execCommand("copy")` nếu trình duyệt chặn Clipboard API.
 */
export async function copyTextWithFallback(text: string): Promise<boolean> {
  if (typeof window === "undefined") return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand("copy");
    document.body.removeChild(textarea);
    return Boolean(copied);
  } catch {
    return false;
  }
}
