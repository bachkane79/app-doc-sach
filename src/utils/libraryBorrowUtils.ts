import { Book } from "../types";
import { BookItem } from "../data/defaultBooks";

export const LIBRARY_BORROW_DAYS = 14;

/**
 * Tính toán borrowedAt (ISO) và dueDate (borrowedAt + 14 ngày)
 */
export function createLibraryBorrowTimestamps(now: Date = new Date()): {
  borrowedAt: string;
  dueDate: string;
} {
  const borrowedDate = new Date(now.getTime());
  const due = new Date(borrowedDate.getTime() + LIBRARY_BORROW_DAYS * 24 * 60 * 60 * 1000);
  return {
    borrowedAt: borrowedDate.toISOString(),
    dueDate: due.toISOString(),
  };
}

/**
 * Định dạng chuỗi ngày sang chuẩn DD/MM/YYYY
 */
export function formatDateDDMMYYYY(dateInput?: string | null): string {
  if (!dateInput) return "";
  // Nếu đã ở dạng DD/MM/YYYY
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(dateInput.trim())) {
    return dateInput.trim();
  }
  const parsed = new Date(dateInput);
  if (Number.isNaN(parsed.getTime())) {
    return dateInput;
  }
  const day = String(parsed.getDate()).padStart(2, "0");
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const year = parsed.getFullYear();
  return `${day}/${month}/${year}`;
}

/**
 * Tính số ngày còn lại đến hạn trả (dueDate)
 */
export function calculateRemainingBorrowDays(dueDateInput?: string | null): number {
  if (!dueDateInput) return LIBRARY_BORROW_DAYS;
  let dueTime: number;

  if (/^\d{2}\/\d{2}\/\d{4}$/.test(dueDateInput.trim())) {
    const [d, m, y] = dueDateInput.trim().split("/").map(Number);
    dueTime = new Date(y, m - 1, d, 23, 59, 59).getTime();
  } else {
    const parsed = new Date(dueDateInput);
    if (Number.isNaN(parsed.getTime())) return LIBRARY_BORROW_DAYS;
    dueTime = parsed.getTime();
  }

  const now = Date.now();
  const diffMs = dueTime - now;
  const days = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  return Math.max(0, days);
}

/**
 * Trả về thông điệp trạng thái mượn sách hiển thị cho Học sinh / User:
 * - Nếu status === 'AVAILABLE': "Sách đang có sẵn tại thư viện trường"
 * - Nếu status === 'BORROWED': "Sách đang được mượn bởi [Tên học sinh] - Hạn trả: [DD/MM/YYYY] (Còn X ngày)"
 */
export function getLibraryBorrowStatusText(
  book: Pick<Book | BookItem, "status" | "borrowerName" | "borrowedAt" | "dueDate">
): string {
  if (book.status === "BORROWED" && book.borrowerName) {
    const formattedDue = formatDateDDMMYYYY(book.dueDate);
    const remainingDays = calculateRemainingBorrowDays(book.dueDate);
    return `Sách đang được mượn bởi ${book.borrowerName} - Hạn trả: ${formattedDue} (Còn ${remainingDays} ngày)`;
  }
  return "Sách đang có sẵn tại thư viện trường";
}

/**
 * Nén file ảnh bìa tải lên thành chuỗi Data URL gọn nhẹ để lưu bền vững vào Server & LocalStorage
 */
export function readAndCompressCoverImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Không thể đọc tệp ảnh bìa."));
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        try {
          const maxWidth = 600;
          const maxHeight = 840;
          let { width, height } = img;
          if (width > maxWidth || height > maxHeight) {
            const ratio = Math.min(maxWidth / width, maxHeight / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(dataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL("image/jpeg", 0.85);
          resolve(compressed);
        } catch {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}
