CREATE TABLE "admin_book_drafts" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"author" text DEFAULT '',
	"description" text DEFAULT '',
	"category" text DEFAULT 'Văn học kinh điển',
	"language" text DEFAULT 'vi',
	"rights_basis" text DEFAULT 'public_domain',
	"cover_url" text DEFAULT '',
	"status" text DEFAULT 'uploading' NOT NULL,
	"total_pages" integer DEFAULT 0 NOT NULL,
	"total_chapters" integer DEFAULT 0 NOT NULL,
	"total_words" integer DEFAULT 0 NOT NULL,
	"warnings_count" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"has_original_pdf" boolean DEFAULT false NOT NULL,
	"original_pdf_url" text DEFAULT '',
	"original_pdf_size" integer DEFAULT 0 NOT NULL,
	"current_job_id" text DEFAULT '',
	"raw_payload" jsonb DEFAULT '{}'::jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "book_chapters" (
	"id" text PRIMARY KEY NOT NULL,
	"scope" text DEFAULT 'draft' NOT NULL,
	"book_id" text NOT NULL,
	"chapter_id" text NOT NULL,
	"order" integer DEFAULT 1 NOT NULL,
	"chapter_title" text DEFAULT '' NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"word_count" integer DEFAULT 0 NOT NULL,
	"page_number_start" integer DEFAULT 1 NOT NULL,
	"page_number_end" integer DEFAULT 1 NOT NULL,
	"has_warning" boolean DEFAULT false NOT NULL,
	"warning_message" text DEFAULT '',
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversion_jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"book_id" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"stage" text DEFAULT '',
	"current_page" integer DEFAULT 0 NOT NULL,
	"total_pages" integer DEFAULT 0 NOT NULL,
	"warnings" jsonb DEFAULT '[]'::jsonb,
	"error" text DEFAULT '',
	"completed_at" text DEFAULT '',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "khkt_registrations" (
	"id" text PRIMARY KEY NOT NULL,
	"uid" text DEFAULT '',
	"student_name" text DEFAULT '' NOT NULL,
	"class_name" text DEFAULT '',
	"cccd_number" text DEFAULT '',
	"school_code" text DEFAULT '',
	"email" text DEFAULT '',
	"status" text DEFAULT 'approved' NOT NULL,
	"reading_goal_minutes" integer DEFAULT 20 NOT NULL,
	"raw_payload" jsonb DEFAULT '{}'::jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paper_reading_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"uid" text DEFAULT '' NOT NULL,
	"student_name" text DEFAULT '',
	"student_email" text DEFAULT '',
	"student_class" text DEFAULT '',
	"cccd_number" text DEFAULT '',
	"book_id" text DEFAULT '',
	"book_title" text DEFAULT '',
	"author" text DEFAULT '',
	"reading_date" text DEFAULT '' NOT NULL,
	"duration_seconds" integer DEFAULT 0 NOT NULL,
	"duration_minutes" integer DEFAULT 0 NOT NULL,
	"pages_read_count" integer DEFAULT 0 NOT NULL,
	"verification_score" integer DEFAULT 0 NOT NULL,
	"verification_passed" boolean DEFAULT false NOT NULL,
	"page_snapshot_data_url" text DEFAULT '',
	"reassigned_by_admin" boolean DEFAULT false NOT NULL,
	"raw_payload" jsonb DEFAULT '{}'::jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "published_books" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"author" text DEFAULT '',
	"category" text DEFAULT '',
	"cover_url" text DEFAULT '',
	"file_type" text DEFAULT 'text',
	"is_public" boolean DEFAULT true NOT NULL,
	"raw_payload" jsonb DEFAULT '{}'::jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reading_journals" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text DEFAULT '' NOT NULL,
	"user_name" text DEFAULT '',
	"user_email" text DEFAULT '',
	"user_class" text DEFAULT '',
	"cccd_number" text DEFAULT '',
	"date_key" text DEFAULT '' NOT NULL,
	"book_title" text DEFAULT '',
	"title" text DEFAULT '',
	"content" text DEFAULT '' NOT NULL,
	"mood" text DEFAULT '',
	"favorite_quote" text DEFAULT '',
	"admin_read" boolean DEFAULT false NOT NULL,
	"admin_note" text DEFAULT '',
	"reassigned_by_admin" boolean DEFAULT false NOT NULL,
	"raw_payload" jsonb DEFAULT '{}'::jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reading_progress" (
	"id" text PRIMARY KEY NOT NULL,
	"uid" text DEFAULT '' NOT NULL,
	"book_id" text DEFAULT '' NOT NULL,
	"book_title" text DEFAULT '',
	"current_page" integer DEFAULT 1 NOT NULL,
	"total_pages" integer DEFAULT 1 NOT NULL,
	"progress_percentage" integer DEFAULT 0 NOT NULL,
	"minutes_read" integer DEFAULT 0 NOT NULL,
	"last_read_at" text DEFAULT '',
	"raw_payload" jsonb DEFAULT '{}'::jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reading_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"uid" text DEFAULT '' NOT NULL,
	"user_name" text DEFAULT '',
	"user_email" text DEFAULT '',
	"cccd_number" text DEFAULT '',
	"student_class" text DEFAULT '',
	"date_iso" text DEFAULT '' NOT NULL,
	"timestamp_ms" bigint DEFAULT 0 NOT NULL,
	"book_id" text DEFAULT '',
	"book_title" text DEFAULT '',
	"author" text DEFAULT '',
	"minutes" integer DEFAULT 0 NOT NULL,
	"pages_read" integer DEFAULT 0 NOT NULL,
	"source" text DEFAULT 'ebook',
	"reassigned_by_admin" boolean DEFAULT false NOT NULL,
	"raw_payload" jsonb DEFAULT '{}'::jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"uid" text PRIMARY KEY NOT NULL,
	"name" text DEFAULT '',
	"email" text DEFAULT '',
	"cccd_number" text DEFAULT '',
	"class_name" text DEFAULT '',
	"school" text DEFAULT '',
	"role" text DEFAULT 'reader' NOT NULL,
	"total_minutes" integer DEFAULT 0 NOT NULL,
	"total_pages" integer DEFAULT 0 NOT NULL,
	"reading_streak" integer DEFAULT 0 NOT NULL,
	"longest_streak" integer DEFAULT 0 NOT NULL,
	"last_read_date" text DEFAULT '',
	"daily_history" jsonb DEFAULT '{}'::jsonb,
	"manual_streak_base" jsonb DEFAULT 'null'::jsonb,
	"admin_override" jsonb DEFAULT 'null'::jsonb,
	"bridged_outage_dates" jsonb DEFAULT '[]'::jsonb,
	"reading_stats" jsonb DEFAULT 'null'::jsonb,
	"device_rescue_meta" jsonb DEFAULT 'null'::jsonb,
	"merged_into_uid" text DEFAULT '',
	"raw_payload" jsonb DEFAULT '{}'::jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
