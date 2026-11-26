import fs from "fs";
import path from "path";

const STORAGE_ROOT = path.join(process.cwd(), "data", "storage");
const PDF_DIR = path.join(STORAGE_ROOT, "pdf_originals");
const COVERS_DIR = path.join(STORAGE_ROOT, "covers");

// Khởi tạo thư mục lưu trữ
export function ensureStorageDirs() {
  if (!fs.existsSync(PDF_DIR)) {
    fs.mkdirSync(PDF_DIR, { recursive: true });
  }
  if (!fs.existsSync(COVERS_DIR)) {
    fs.mkdirSync(COVERS_DIR, { recursive: true });
  }
}

ensureStorageDirs();

/**
 * Lưu file PDF gốc an toàn vào object storage cục bộ
 */
export async function saveOriginalPdfFile(
  bookId: string,
  version: number,
  buffer: Buffer
): Promise<{ filePath: string; relativeUrl: string; fileSize: number }> {
  ensureStorageDirs();
  const safeId = bookId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const fileName = `${safeId}_v${version}.pdf`;
  const fullPath = path.join(PDF_DIR, fileName);

  await fs.promises.writeFile(fullPath, buffer);
  return {
    filePath: fullPath,
    relativeUrl: `/api/storage/pdf/${safeId}`,
    fileSize: buffer.length,
  };
}

/**
 * Lấy đường dẫn file PDF gốc
 */
export function getOriginalPdfPath(bookId: string, version?: number): string | null {
  ensureStorageDirs();
  const safeId = bookId.replace(/[^a-zA-Z0-9_-]/g, "_");
  
  if (version !== undefined) {
    const specificPath = path.join(PDF_DIR, `${safeId}_v${version}.pdf`);
    if (fs.existsSync(specificPath)) return specificPath;
  }

  // Tìm phiên bản mới nhất
  const files = fs.readdirSync(PDF_DIR).filter((f) => f.startsWith(`${safeId}_v`) && f.endsWith(".pdf"));
  if (files.length === 0) return null;

  // Sắp xếp theo version giảm dần
  files.sort().reverse();
  return path.join(PDF_DIR, files[0]);
}

/**
 * Lưu ảnh bìa sách
 */
export async function saveCoverImage(
  bookId: string,
  extension: string,
  buffer: Buffer
): Promise<{ fileName: string; url: string }> {
  ensureStorageDirs();
  const safeExt = extension.replace(/[^a-zA-Z0-9]/g, "") || "jpg";
  const safeId = bookId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const fileName = `${safeId}_cover_${Date.now()}.${safeExt}`;
  const fullPath = path.join(COVERS_DIR, fileName);

  await fs.promises.writeFile(fullPath, buffer);
  return {
    fileName,
    url: `/api/storage/covers/${fileName}`,
  };
}

/**
 * Lấy đường dẫn ảnh bìa
 */
export function getCoverPath(fileName: string): string | null {
  ensureStorageDirs();
  const safeName = path.basename(fileName);
  const fullPath = path.join(COVERS_DIR, safeName);
  if (fs.existsSync(fullPath)) return fullPath;
  return null;
}
