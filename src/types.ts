export interface BookPage {
  pageNumber: number;
  chapterTitle?: string;
  content: string;
  imageUrl?: string;
  pageImages?: string[];
}

export type BlockType =
  | 'heading'
  | 'paragraph'
  | 'verse'
  | 'image'
  | 'list'
  | 'table'
  | 'footnote';

export type BlockReviewStatus = 'ok' | 'needs_review' | 'corrected';

export interface Block {
  id: string;
  type: BlockType;
  text?: string;
  rawText?: string; // Văn bản thô trước khi xử lý khoảng trắng/typography
  assetKey?: string;
  imageUrl?: string;
  sourcePage?: number;
  sourceBounds?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  reviewStatus?: BlockReviewStatus;
  headingLevel?: 1 | 2 | 3;
}

export interface Chapter {
  id: string;
  title: string;
  blocks: Block[];
  rawText?: string;
  sourcePageStart?: number;
  sourcePageEnd?: number;
}

export interface ConversionWarning {
  pageNumber: number;
  type: 'scanned_image' | 'ocr_used' | 'low_confidence' | 'multi_column' | 'skipped_header';
  message: string;
}

export interface BookHighlight {
  id: string;
  pageNumber: number;
  text: string;
  note?: string;
  color?: 'yellow' | 'green' | 'blue' | 'purple' | 'pink';
  createdAt: string;
  bookId?: string;
  bookTitle?: string;
}

export type ContentKind =
  | 'full_text'       // Toàn văn nguyên tác đầy đủ
  | 'excerpt'         // Trích đoạn tác phẩm (phải gắn nhãn Trích đoạn)
  | 'summary'         // Tóm tắt (chỉ xem ở tab Giới thiệu, không mở canvas đọc)
  | 'metadata_only'   // Chỉ có thông tin thư mục, chưa có bản đọc
  | 'unknown';        // Chưa xác định

export type ContentOrigin =
  | 'source_file'     // Tệp gốc tải về (.epub, .pdf, .txt, .html)
  | 'source_text'     // Văn bản nguyên tác đã đối chiếu và xác thực
  | 'ai_generated'    // Do AI sinh ra
  | 'unknown';        // Nguồn gốc chưa xác minh

export type ImportStatus =
  | 'not_started'     // Chưa tải / chưa nhập
  | 'downloading'     // Đang tải từ nguồn
  | 'imported'        // Đã nhập thành công nội dung thật
  | 'failed';         // Tải hoặc nhập thất bại

export type RightsStatus =
  | 'public_domain'    // Phạm vi công cộng (hết thời hạn bảo hộ)
  | 'licensed'         // Đã có giấy phép / ủy quyền sử dụng hợp lệ
  | 'copyrighted'      // Có bản quyền thương mại (cần bảo vệ)
  | 'unknown'          // Chưa xác định / chưa có căn cứ
  | 'creative_commons' // Giấy phép mở CC
  | 'undetermined';    // Tương đương unknown

export type SourceType =
  | 'uploaded_pdf'
  | 'uploaded_txt'
  | 'builtin'
  | 'online'
  | 'published';

export type ReaderMode =
  | 'original_pdf'
  | 'text'
  | 'epub';

export interface Book {
  id: string;
  title: string;
  author: string;
  category: string;
  coverUrl: string;
  description: string;
  totalPages: number;
  currentPage: number;
  progressPercentage: number;
  pages: BookPage[];
  lastReadAt: string;
  fileType: 'pdf' | 'txt' | 'builtin' | 'published' | 'online' | 'uploaded';
  fileUrl?: string;
  readUrl?: string;
  highlights?: BookHighlight[];
  isOriginalWork?: boolean;
  isUnabridged?: boolean;
  isVerifiedAuthentic?: boolean;
  verificationSource?: string;
  completenessScore?: string;
  authenticityDetails?: string;
  originalSource?: string;
  totalWords?: number;
  publishedAt?: string;
  penName?: string;
  summary?: string;
  copyrightStatus?: 'free_public_domain' | 'copyrighted';
  copyrightNotice?: string;
  officialPurchaseNotice?: string;

  // Structured Content Fields (Requirement 3)
  chapters?: Chapter[];
  conversionWarnings?: ConversionWarning[];
  conversionVersion?: number;
  conversionHistory?: Array<{
    version: number;
    createdAt: string;
    summary: string;
    chapters: Chapter[];
  }>;
  activeChapterId?: string;
  activeBlockId?: string;

  // Original File & PDF Storage fields
  sourceType?: SourceType;
  readerMode?: ReaderMode;
  originalFileKey?: string;
  originalFileName?: string;
  mimeType?: string;
  fileSize?: number;
  pageCount?: number;
  uploadedAt?: string;
  extractedText?: string;
  ocrText?: string;
  content?: string;
  fullText?: string;
  pdfUrl?: string;
  pdfDataUrl?: string;

  // Exact fields required by Diagnostic & Strict Content Rules
  contentKind?: ContentKind;
  contentOrigin?: ContentOrigin;
  importStatus?: ImportStatus;
  originalFileUrl?: string;
  sourceUrl?: string;
  verifiedAt?: string;

  rightsStatus?: RightsStatus;
  rightsJurisdiction?: string;
  rightsEvidenceUrl?: string;
  license?: string;
  rightsReviewedAt?: string;
  importError?: string;

  // Gutenberg & Source Text exact fields
  originalText?: string;
  completeness?: 'verified_full' | 'unverified';
  status?: 'approved' | 'published' | 'AVAILABLE' | 'BORROWED';
  isVerified?: boolean;
  isPublic?: boolean;
  provider?: string;
  providerId?: number;
  authors?: string[];
  contentUrl?: string;
  languages?: string[];
  userId?: string;

  // School Library Physical Book & Borrowing Management fields
  isLibraryBook?: boolean;
  borrowerName?: string | null;
  borrowedAt?: string | null;
  dueDate?: string | null;

  // External Web Link Book (Admin-managed book read via external URL / iframe)
  isExternalLink?: boolean;
  externalUrl?: string;
  isExternalWebBook?: boolean;
  externalWebUrl?: string;
}

export interface PublishDraft {
  id?: string;
  title: string;
  author: string;
  category: string;
  coverUrl: string;
  description: string;
  chapters: {
    id: string;
    title: string;
    content: string;
  }[];
  updatedAt: string;
}

export type ReaderTheme = 'light' | 'dark' | 'sepia' | 'nordic' | 'alabaster' | 'oled';
export type ReaderFont = 'serif' | 'sans' | 'lora' | 'merriweather' | 'notoserif';
export type ReadingMode = 'paged' | 'scroll';

export interface TerminologyItem {
  id: string;
  term: string;
  category?:
    | 'văn học'
    | 'hán việt'
    | 'từ Hán-Việt'
    | 'địa danh'
    | 'điển tích'
    | 'nhân vật'
    | 'triết học'
    | 'lịch sử'
    | 'nghệ thuật'
    | 'tâm lý'
    | 'chuyên ngành'
    | 'thành ngữ'
    | 'khác';
  definition: string;
  contextUsage?: string;
  exampleSentence?: string;
  etymology?: string; // Nguồn gốc từ ngữ (Hán-Việt, điển cố, tiếng Pháp...)
  synonyms?: string[];
  bookId?: string;
  bookTitle?: string;
  pageNumber?: number;
  savedAt?: string;
}

export interface AIMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  type?: 'general' | 'summary' | 'explanation';
}

export interface JournalEntry {
  id: string;
  bookId: string;
  bookTitle: string;
  author: string;
  quote: string;
  note: string;
  pageNumber?: number;
  createdAt: string;
  readingDate?: string;
  readingFormat?: 'Sách giấy' | 'Sách điện tử';
  readingMinutes?: number;
  durationSeconds?: number;
  evidenceImageUrl?: string;
  contentRead?: string;
  nextPlan?: 'Đọc tiếp' | 'Tìm sách khác' | 'Đọc lại';
  tag?: string;
  // 4 câu hỏi suy ngẫm thực nghiệm KHKT
  sectionRead?: string;
  impressiveDetail?: string;
  lessonLearned?: string;
  continueDesire?: 'Có, rất muốn đọc tiếp' | 'Muốn đọc lại sâu hơn' | 'Đã hoàn thành, tìm sách mới';
  // Thông tin xác minh đọc sách giấy mượn thư viện (Camera + AI Verification)
  fromPage?: number;
  toPage?: number;
  libraryBookCode?: string;
  verificationScore?: number;
  verificationFeedback?: string;
  q1Summary?: string;
  q2Detail?: string;
  q3Reflection?: string;
}

export interface PaperVerificationQuestion {
  id: string;
  question: string;
  options?: string[];
  correctOptionIndex?: number;
  studentAnswer?: string;
  selectedOptionIndex?: number;
  explanation?: string;
}

export interface PaperReadingSession {
  id: string;
  bookId?: string;
  bookTitle: string;
  author: string;
  fromPage?: number;
  toPage?: number;
  pagesReadCount?: number;
  libraryBookCode?: string;
  studentName?: string;
  studentClass?: string;
  studentEmail?: string;
  uid?: string;
  cccdNumber?: string;
  sectionRead?: string;
  durationSeconds: number;
  durationMinutes: number;
  completedAt: string;
  readingDate: string;
  snapshotDataUrl?: string;
  pageSnapshotDataUrl?: string;
  videoRecorded?: boolean;
  note?: string;
  // Bước 3: Phiếu Xác Minh Đọc Sách Thực Tế & Điểm AI (0% - 100%)
  q1Summary?: string;
  q2Detail?: string;
  q3Reflection?: string;
  aiQuestions?: PaperVerificationQuestion[];
  verificationScore?: number;
  verificationPassed?: boolean;
  verificationFeedback?: string;
  updatedAtMs?: number;
}

export interface ReadingChallenge {
  id: string;
  title: string;
  target: number;
  current: number;
  unit: string;
  iconName: string;
  description: string;
  completed: boolean;
  badgeTitle?: string;
}

export interface ManualStreakBase {
  streak: number;
  baseDate: string; // YYYY-MM-DD (Vietnam timezone UTC+7)
  updatedAt: number;
  reason?: string;
}

export interface AdminProfileOverrideMetadata {
  totalMinutes: number;
  totalPages: number;
  streak: number;
  baseDate: string;
  updatedAt: number;
}

export interface DeviceRescueMeta {
  rescuedAt: number;
  rescuedDateKey: string; // YYYY-MM-DD (Vietnam timezone UTC+7)
  addedMinutes: number;
  addedDays: number;
  sourceCount: number;
}

export interface ReadingStats {
  totalMinutes?: number;
  totalMinutesRead?: number;
  totalMinutesToday: number;
  totalSecondsToday?: number;
  totalMinutesWeek?: number;
  totalMinutesThisMonth?: number;
  totalPagesToday?: number;
  totalPagesWeek?: number;
  totalPagesRead: number;
  currentStreak: number;
  streak?: number;
  longestStreak?: number;
  totalBooksFinished: number;
  lastReadDate?: string;
  lastSessionDate?: string;
  activeDates?: string[];
  dailyHistory?: Record<string, number>;
  readingHistoryByDate?: Record<string, { minutes: number; pages: number }>;
  manualStreakBase?: ManualStreakBase;
  adminOverride?: AdminProfileOverrideMetadata;
  bridgedOutageDates?: string[];
  deviceRescueMeta?: DeviceRescueMeta;
}

export type ReadingJournalMood = 'inspired' | 'happy' | 'thoughtful' | 'relaxed';

export interface ReadingJournalDoc {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userClass: string;
  cccdNumber?: string;
  readingMinutes?: number;
  dateKey: string; // YYYY-MM-DD (Vietnam timezone UTC+7)
  bookTitle: string;
  title: string;
  content: string;
  mood: ReadingJournalMood;
  favoriteQuote?: string;
  createdAt: number;
  updatedAt: number;
  adminRead: boolean;
  adminNote?: string;
}

export interface CommunityComment {
  id: string;
  postId: string;
  authorUid: string;
  authorName: string;
  authorClass?: string;
  authorAvatar?: string;
  provider?: "google" | "facebook" | "email" | "guest";
  content: string;
  createdAt: string;
}

export interface CommunityPost {
  id: string;
  bookId: string;
  bookTitle: string;
  bookAuthor: string;
  authorUid: string;
  authorName: string;
  authorClass?: string;
  isVerifiedStudent?: boolean;
  authorAvatar?: string;
  provider?: "google" | "facebook" | "email" | "guest";
  postType?: "review" | "nomination" | "discussion";
  title: string;
  content: string;
  favoriteQuote?: string;
  rating?: number;
  likes: number;
  likedBy?: string[];
  comments: CommunityComment[];
  createdAt: string;
}

export interface BookNomination {
  id: string;
  bookId: string;
  bookTitle: string;
  bookAuthor: string;
  coverUrl: string;
  category: string;
  nominatedBy: string;
  nominatorClass: string;
  reason: string;
  votes: number;
  votedBy: string[];
}

export type RegistrationStatus = "pending" | "approved" | "rejected";

export interface StudentExperimentRegistration {
  id: string;
  studentName: string;
  className: string;
  cccdNumber: string;
  schoolCode: string;
  email?: string;
  uid?: string;
  readingGoalMinutes?: number;
  commitmentAccepted: boolean;
  status: RegistrationStatus;
  submittedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNote?: string;
  updatedAtMs?: number;
}

export type GoalPeriod = 'daily' | 'monthly';

export interface ReadingGoal {
  period: GoalPeriod;
  dailyMinutes: number;
  monthlyHours: number;
}

// Student Reading & Quiz Types
export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctAnswerIndex: number;
  explanation: string;
  sourceChapter?: string;
}

export interface BookQuiz {
  bookId: string;
  bookTitle: string;
  author: string;
  timeLimitMinutes: number;
  maxViolationsAllowed: number;
  questions: QuizQuestion[];
}

export interface QuizViolation {
  id: string;
  timestamp: string;
  type:
    | 'blur'
    | 'visibility_hidden'
    | 'tab_switch'
    | 'key_shortcut'
    | 'camera_absence'
    | 'looking_away'
    | 'camera_obscured'
    | 'camera_disconnected';
  message: string;
  snapshotUrl?: string;
}

export interface QuizResult {
  bookId: string;
  bookTitle: string;
  score: number;
  totalQuestions: number;
  correctAnswers: number;
  percentage: number;
  passed: boolean;
  violations: QuizViolation[];
  completedAt: string;
  timeTakenSeconds: number;
  disqualified: boolean;
  disqualifiedReason?: string;
  userAnswers: { [questionId: string]: number };
  cameraEnabled?: boolean;
  cameraCheckSummary?: {
    totalChecks: number;
    validChecks: number;
    lookAwayChecks: number;
    absenceChecks: number;
  };
}

export interface StudentVocabularyWord {
  id: string;
  word: string;
  phonetic?: string;
  meaning: string;
  exampleInBook?: string;
  category: 'Hán Việt' | 'Từ cổ' | 'Thành ngữ' | 'Thuật ngữ nghệ thuật' | 'Từ ngữ địa phương';
}

export interface StudentCornellNote {
  id: string;
  bookId: string;
  pageNumber: number;
  chapterTitle?: string;
  cues: string[]; // Từ khóa, câu hỏi ôn tập
  notes: string; // Nội dung ghi chép bài học
  summary: string; // Tóm tắt ngắn gọn 2-3 câu
  createdAt: string;
}

// ==========================================
// THƯ VIỆN TÌM KIẾM DỮ LIỆU THẬT (WORK, EDITION, SOURCE)
// ==========================================

export type AccessLevel =
  | 'full_text'        // Có bản đọc (100% nội dung truy cập được)
  | 'preview'          // Có bản xem trước (Google Books preview, trích đoạn)
  | 'external_source'  // Đọc tại nguồn (Project Gutenberg, Wikisource, Internet Archive)
  | 'metadata_only'    // Chỉ có thông tin (Chưa có bản đọc trong kho)
  | 'not_found';       // Chưa tìm thấy

export interface Source {
  id: string;
  workId?: string;
  editionId?: string;
  provider: 'local_catalog' | 'google_books' | 'gutendex' | 'wikisource' | 'admin_imported';
  providerId?: string;
  sourceUrl?: string;
  accessLevel: AccessLevel;
  rightsStatus: RightsStatus;
  rightsEvidenceUrl?: string;
  verifiedAt?: string;
}

// Flat item representing a search result or unified catalog entry
export interface UnifiedCatalogItem {
  id: string;
  title: string;
  authors: string[];
  language: string; // 'vi' | 'en' | ...
  alternateTitles?: string[];
  translator?: string;
  publisher?: string;
  publishedYear?: number | string;
  isbn?: string;
  description?: string;
  coverUrl?: string;
  provider: 'local_catalog' | 'google_books' | 'gutendex' | 'wikisource' | 'admin_imported';
  providerId?: string;
  sourceUrl?: string;
  originalFileUrl?: string;
  accessLevel: AccessLevel;
  rightsStatus: RightsStatus;
  rightsJurisdiction?: string;
  rightsEvidenceUrl?: string;
  license?: string;
  rightsReviewedAt?: string;
  verifiedAt?: string;

  // Strict content taxonomy
  contentKind?: ContentKind;
  contentOrigin?: ContentOrigin;
  importStatus?: ImportStatus;
  importError?: string;

  // Full-text payload if available
  totalPages?: number;
  totalWords?: number;
  pages?: BookPage[];
  downloadCount?: number;
}

