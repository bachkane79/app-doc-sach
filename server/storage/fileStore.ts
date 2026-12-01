import { createHash } from "node:crypto";
import { pool } from "../../src/db/index.ts";
export interface StoredFile { key: string; body: Buffer; contentType: string; etag: string; size: number }
export const MAX_FILE_BYTES = 100 * 1024 * 1024;
export async function putFile(key: string, body: Buffer, contentType: string, onlyIfNew = false): Promise<void> {
  if (!key || key.length > 500 || body.length === 0 || body.length > MAX_FILE_BYTES) throw new Error("Tên hoặc dung lượng tệp không hợp lệ (tối đa 100 MB).");
  const etag = '"' + createHash("sha256").update(body).digest("hex") + '"';
  await pool.query(`insert into app_files (key,body,content_type,etag,size) values ($1,$2,$3,$4,$5)
    on conflict(key) ${onlyIfNew ? "do nothing" : "do update set body=excluded.body, content_type=excluded.content_type, etag=excluded.etag, size=excluded.size, updated_at=now()"}`,
    [key, body, contentType, etag, body.length]);
}
export async function getFile(key: string): Promise<StoredFile | null> {
  const { rows } = await pool.query("select key,body,content_type,etag,size from app_files where key=$1", [key]);
  const row = rows[0];
  return row ? { key: row.key, body: row.body, contentType: row.content_type, etag: row.etag, size: row.size } : null;
}
export async function deleteFile(key: string): Promise<void> { await pool.query("delete from app_files where key=$1", [key]); }
export async function listFileKeys(prefix: string): Promise<string[]> {
  const { rows } = await pool.query("select key from app_files where starts_with(key,$1) order by key", [prefix]);
  return rows.map(row => row.key);
}
export function pdfFileKey(id: string): string | null { return /^[a-zA-Z0-9_-]{1,128}$/.test(id) ? `pdf-files/${id}.pdf` : null; }
