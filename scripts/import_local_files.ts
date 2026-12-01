import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { putFile } from "../server/storage/fileStore.ts";
import { pool } from "../src/db/index.ts";
let imported = 0;
try {
  for (const [directory,prefix] of [["data/pdf_files","pdf-files"],["data/storage/pdf_originals","pdf-originals"],["data/storage/covers","covers"]]) {
    const files = await readdir(directory).catch((err) => { if (err.code === "ENOENT") return []; throw err; });
    for (const file of files) {
      const ext = path.extname(file).toLowerCase();
      const mime: Record<string,string> = { ".pdf": "application/pdf", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif" };
      if (!mime[ext]) continue;
      await putFile(`${prefix}/${file}`,await readFile(path.join(directory,file)),mime[ext],true);
      imported++;
    }
  }
  console.log(`Imported ${imported} local files without overwriting existing database objects.`);
} finally { await pool.end(); }
