import type { Request, Response } from "express";
import type { StoredFile } from "./fileStore.ts";
/** Serve identical durable bytes on all instances, including PDF.js ranges. */
export function sendStoredFile(req: Request, res: Response, file: StoredFile): void {
  res.set({ "Content-Type": file.contentType, "ETag": file.etag, "Accept-Ranges": "bytes", "Cache-Control": "private, no-cache, must-revalidate", "X-Content-Type-Options": "nosniff" });
  if (req.headers["if-none-match"] === file.etag) { res.status(304).end(); return; }
  const range = req.headers.range;
  if (range && (!req.headers["if-range"] || req.headers["if-range"] === file.etag)) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    let start = 0, end = file.size - 1;
    if (match && (match[1] || match[2])) {
      if (!match[1]) start = Math.max(0, file.size - Number(match[2]));
      else { start = Number(match[1]); if (match[2]) end = Math.min(end, Number(match[2])); }
    } else start = file.size;
    if (start > end || start >= file.size || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
      res.status(416).set("Content-Range", `bytes */${file.size}`).end(); return;
    }
    res.status(206).set({ "Content-Range": `bytes ${start}-${end}/${file.size}`, "Content-Length": String(end-start+1) });
    if (req.method === "HEAD") res.end(); else res.end(file.body.subarray(start,end+1));
    return;
  }
  res.set("Content-Length", String(file.size));
  if (req.method === "HEAD") res.end(); else res.end(file.body);
}
