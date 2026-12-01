import { readDocument, writeDocument } from "../../src/db/documentStore.ts";
import fs from "fs";
import path from "path";
import { Book } from "../../src/types";

const DATA_DIR = path.join(process.cwd(), "data");
const USER_BOOKS_FILE = path.join(DATA_DIR, "user_uploaded_books.json");
const LEGACY_USER_BOOKS_FILE = path.join(process.cwd(), "src", "data", "user_uploaded_books.json");

export async function loadUserUploadedBooks(_userId?: string): Promise<Book[]> {
const books = await readDocument<Book[]>("uploaded_books", [], process.env.NODE_ENV === "production" ? undefined : (fs.existsSync(USER_BOOKS_FILE) ? USER_BOOKS_FILE : LEGACY_USER_BOOKS_FILE)); return books.map(b=>({...b, status:"approved", isVerified:true, isVerifiedAuthentic:true, isPublic:true, completeness:"verified_full"}));
}

export async function saveUserUploadedBooks(books: Book[]): Promise<void> {
await writeDocument("uploaded_books", books);
}

export async function addOrUpdateUserUploadedBook(book: Book, userId?: string): Promise<Book> {
  const current = (await loadUserUploadedBooks());
  const idx = current.findIndex((b) => b.id === book.id);
  const effectiveUserId = book.userId || userId || (idx >= 0 ? current[idx].userId : undefined);
  const updatedBook: Book = {
    ...book,
    ...(effectiveUserId ? { userId: effectiveUserId } : {}),
    status: "approved",
    isVerified: true,
    isVerifiedAuthentic: true,
    isPublic: true,
    completeness: "verified_full",
    lastReadAt: book.lastReadAt || "Vừa xong",
  };

  if (idx >= 0) {
    current[idx] = updatedBook;
  } else {
    current.unshift(updatedBook);
  }

  (await saveUserUploadedBooks(current));
  return updatedBook;
}

export async function deleteUserUploadedBook(id: string): Promise<boolean> {
const targetId=String(id).trim(); const current=await loadUserUploadedBooks(); const next=current.filter(b=>String(b.id).trim()!==targetId); await saveUserUploadedBooks(next); return next.length!==current.length;
}
