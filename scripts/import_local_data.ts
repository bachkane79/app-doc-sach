import path from "node:path";
import { readDocument } from "../src/db/documentStore.ts";
import { pool } from "../src/db/index.ts";
import { upsertRegistration, upsertPublishedBook } from "../src/db/repository.ts";

try {
  const registrations = await readDocument<any[]>("khkt_registrations_legacy", [], path.resolve("data/khkt_registrations.json"));
  const books = await readDocument<any[]>("uploaded_books", [], path.resolve("data/user_uploaded_books.json"));
  for (const item of registrations) if (item?.id) await upsertRegistration(item);
  for (const item of books) if (item?.id) await upsertPublishedBook(item);
  console.log(`Imported local data: ${registrations.length} registrations, ${books.length} books. Existing IDs are updated, not duplicated.`);
} catch {
  console.error("Local import failed. Original local files have been retained.");
  process.exitCode = 1;
} finally {
  await pool.end();
}
