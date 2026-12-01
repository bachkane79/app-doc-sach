import { randomUUID } from "node:crypto";
import { putFile, getFile, listFileKeys, type StoredFile } from "../storage/fileStore.ts";
function safeBookId(id: string): string {
  if (!/^[a-zA-Z0-9_-]{1,160}$/.test(id)) throw new Error("Mã sách không hợp lệ.");
  return id;
}
export async function saveOriginalPdfFile(bookId: string, version: number, buffer: Buffer): Promise<{ filePath: string; relativeUrl: string; fileSize: number }> {
  const id = safeBookId(bookId);
  if (!Number.isSafeInteger(version) || version < 1) throw new Error("Phiên bản PDF không hợp lệ.");
  if (!buffer.subarray(0,1024).includes(Buffer.from("%PDF-"))) throw new Error("Tệp tải lên không phải PDF hợp lệ.");
  const key = `pdf-originals/${id}_v${version}.pdf`;
  await putFile(key,buffer,"application/pdf");
  return { filePath: key, relativeUrl: `/api/storage/pdf/${id}`, fileSize: buffer.length };
}
export async function getOriginalPdf(bookId: string, version?: number): Promise<StoredFile | null> {
  const id = safeBookId(bookId);
  if (version !== undefined) return getFile(`pdf-originals/${id}_v${version}.pdf`);
  const prefix = `pdf-originals/${id}_v`;
  const keys = (await listFileKeys(prefix)).filter(key => /^\d+\.pdf$/.test(key.slice(prefix.length)));
  keys.sort((a,b) => Number(b.slice(prefix.length,-4))-Number(a.slice(prefix.length,-4)));
  return keys[0] ? getFile(keys[0]) : null;
}
export async function saveCoverImage(bookId: string, extension: string, buffer: Buffer): Promise<{ fileName: string; url: string }> {
  const id = safeBookId(bookId), ext = extension.toLowerCase().replace(/^\./, "");
  const mime: Record<string,string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };
  if (!mime[ext]) throw new Error("Định dạng ảnh bìa không được hỗ trợ.");
  const fileName = `${id}_cover_${randomUUID()}.${ext}`;
  await putFile(`covers/${fileName}`, buffer, mime[ext]);
  return { fileName, url: `/api/storage/covers/${fileName}` };
}
export async function getCover(fileName: string): Promise<StoredFile | null> {
  if (!/^[a-zA-Z0-9_.-]+$/.test(fileName) || fileName.includes("..")) return null;
  return getFile(`covers/${fileName}`);
}
