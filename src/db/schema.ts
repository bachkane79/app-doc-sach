import {
  customType,
  pgTable,
  text,
  integer,
  bigint,
  boolean,
  jsonb,
  timestamp,
} from "drizzle-orm/pg-core";

// Compatibility storage for settings/catalog/community data formerly kept in JSON files.
export const appDocuments = pgTable("app_documents", {
  key: text("key").primaryKey(),
  payload: jsonb("payload").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const users = pgTable("users", {
  uid: text("uid").primaryKey(),
  name: text("name").default(""),
  email: text("email").default(""),
  cccdNumber: text("cccd_number").default(""),
  className: text("class_name").default(""),
  school: text("school").default(""),
  role: text("role").notNull().default("reader"),
  totalMinutes: integer("total_minutes").notNull().default(0),
  totalPages: integer("total_pages").notNull().default(0),
  readingStreak: integer("reading_streak").notNull().default(0),
  longestStreak: integer("longest_streak").notNull().default(0),
  lastReadDate: text("last_read_date").default(""),
  dailyHistory: jsonb("daily_history").$type<Record<string, number>>().default({}),
  manualStreakBase: jsonb("manual_streak_base").$type<{
    streak: number;
    baseDate: string;
    reason?: string;
    updatedAt: number;
  } | null>().default(null),
  adminOverride: jsonb("admin_override").$type<Record<string, unknown> | null>().default(null),
  bridgedOutageDates: jsonb("bridged_outage_dates").$type<string[]>().default([]),
  readingStats: jsonb("reading_stats").$type<Record<string, unknown> | null>().default(null),
  deviceRescueMeta: jsonb("device_rescue_meta").$type<Record<string, unknown> | null>().default(null),
  mergedIntoUid: text("merged_into_uid").default(""),
  rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const readingSessions = pgTable("reading_sessions", {
  id: text("id").primaryKey(),
  uid: text("uid").notNull().default(""),
  userName: text("user_name").default(""),
  userEmail: text("user_email").default(""),
  cccdNumber: text("cccd_number").default(""),
  studentClass: text("student_class").default(""),
  dateIso: text("date_iso").notNull().default(""),
  timestampMs: bigint("timestamp_ms", { mode: "number" }).notNull().default(0),
  bookId: text("book_id").default(""),
  bookTitle: text("book_title").default(""),
  author: text("author").default(""),
  minutes: integer("minutes").notNull().default(0),
  pagesRead: integer("pages_read").notNull().default(0),
  source: text("source").default("ebook"),
  reassignedByAdmin: boolean("reassigned_by_admin").notNull().default(false),
  rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const paperReadingSessions = pgTable("paper_reading_sessions", {
  id: text("id").primaryKey(),
  uid: text("uid").notNull().default(""),
  studentName: text("student_name").default(""),
  studentEmail: text("student_email").default(""),
  studentClass: text("student_class").default(""),
  cccdNumber: text("cccd_number").default(""),
  bookId: text("book_id").default(""),
  bookTitle: text("book_title").default(""),
  author: text("author").default(""),
  readingDate: text("reading_date").notNull().default(""),
  durationSeconds: integer("duration_seconds").notNull().default(0),
  durationMinutes: integer("duration_minutes").notNull().default(0),
  pagesReadCount: integer("pages_read_count").notNull().default(0),
  verificationScore: integer("verification_score").notNull().default(0),
  verificationPassed: boolean("verification_passed").notNull().default(false),
  pageSnapshotDataUrl: text("page_snapshot_data_url").default(""),
  reassignedByAdmin: boolean("reassigned_by_admin").notNull().default(false),
  rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const readingJournals = pgTable("reading_journals", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().default(""),
  userName: text("user_name").default(""),
  userEmail: text("user_email").default(""),
  userClass: text("user_class").default(""),
  cccdNumber: text("cccd_number").default(""),
  dateKey: text("date_key").notNull().default(""),
  bookTitle: text("book_title").default(""),
  title: text("title").default(""),
  content: text("content").notNull().default(""),
  mood: text("mood").default(""),
  favoriteQuote: text("favorite_quote").default(""),
  adminRead: boolean("admin_read").notNull().default(false),
  adminNote: text("admin_note").default(""),
  reassignedByAdmin: boolean("reassigned_by_admin").notNull().default(false),
  rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const khktRegistrations = pgTable("khkt_registrations", {
  id: text("id").primaryKey(),
  uid: text("uid").default(""),
  studentName: text("student_name").notNull().default(""),
  className: text("class_name").default(""),
  cccdNumber: text("cccd_number").default(""),
  schoolCode: text("school_code").default(""),
  email: text("email").default(""),
  status: text("status").notNull().default("approved"),
  readingGoalMinutes: integer("reading_goal_minutes").notNull().default(20),
  rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const publishedBooks = pgTable("published_books", {
  id: text("id").primaryKey(),
  title: text("title").notNull().default(""),
  author: text("author").default(""),
  category: text("category").default(""),
  coverUrl: text("cover_url").default(""),
  fileType: text("file_type").default("text"),
  isPublic: boolean("is_public").notNull().default(true),
  rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const readingProgress = pgTable("reading_progress", {
  id: text("id").primaryKey(),
  uid: text("uid").notNull().default(""),
  bookId: text("book_id").notNull().default(""),
  bookTitle: text("book_title").default(""),
  currentPage: integer("current_page").notNull().default(1),
  totalPages: integer("total_pages").notNull().default(1),
  progressPercentage: integer("progress_percentage").notNull().default(0),
  minutesRead: integer("minutes_read").notNull().default(0),
  lastReadAt: text("last_read_at").default(""),
  rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const adminBookDrafts = pgTable("admin_book_drafts", {
  id: text("id").primaryKey(),
  title: text("title").notNull().default(""),
  author: text("author").default(""),
  description: text("description").default(""),
  category: text("category").default("Văn học kinh điển"),
  language: text("language").default("vi"),
  rightsBasis: text("rights_basis").default("public_domain"),
  coverUrl: text("cover_url").default(""),
  status: text("status").notNull().default("uploading"),
  totalPages: integer("total_pages").notNull().default(0),
  totalChapters: integer("total_chapters").notNull().default(0),
  totalWords: integer("total_words").notNull().default(0),
  warningsCount: integer("warnings_count").notNull().default(0),
  version: integer("version").notNull().default(1),
  hasOriginalPdf: boolean("has_original_pdf").notNull().default(false),
  originalPdfUrl: text("original_pdf_url").default(""),
  originalPdfSize: integer("original_pdf_size").notNull().default(0),
  currentJobId: text("current_job_id").default(""),
  rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const bookChapters = pgTable("book_chapters", {
  id: text("id").primaryKey(),
  scope: text("scope").notNull().default("draft"),
  bookId: text("book_id").notNull(),
  chapterId: text("chapter_id").notNull(),
  order: integer("order").notNull().default(1),
  chapterTitle: text("chapter_title").notNull().default(""),
  content: text("content").notNull().default(""),
  wordCount: integer("word_count").notNull().default(0),
  pageNumberStart: integer("page_number_start").notNull().default(1),
  pageNumberEnd: integer("page_number_end").notNull().default(1),
  hasWarning: boolean("has_warning").notNull().default(false),
  warningMessage: text("warning_message").default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const conversionJobs = pgTable("conversion_jobs", {
  id: text("id").primaryKey(),
  bookId: text("book_id").notNull(),
  status: text("status").notNull().default("queued"),
  progress: integer("progress").notNull().default(0),
  stage: text("stage").default(""),
  currentPage: integer("current_page").notNull().default(0),
  totalPages: integer("total_pages").notNull().default(0),
  warnings: jsonb("warnings")
    .$type<Array<{ page: number; code: string; message: string }>>()
    .default([]),
  error: text("error").default(""),
  completedAt: text("completed_at").default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});


const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });
export const appFiles = pgTable("app_files", {
  key: text("key").primaryKey(), body: bytea("body").notNull(),
  contentType: text("content_type").notNull(), etag: text("etag").notNull(), size: integer("size").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
