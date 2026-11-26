export type AccessLevel =
  | 'full_text'        // Có bản đọc
  | 'preview'          // Có bản xem trước
  | 'external_source'  // Đọc tại nguồn
  | 'metadata_only'    // Chỉ có thông tin
  | 'not_found';       // Chưa tìm thấy

export type ContentKind =
  | 'full_text'       // Toàn văn nguyên tác đầy đủ
  | 'excerpt'         // Trích đoạn tác phẩm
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
  | 'public_domain'
  | 'licensed'
  | 'copyrighted'
  | 'unknown'
  | 'creative_commons'
  | 'undetermined';

export interface Work {
  id: string;
  title: string;
  authors: string[];
  language: string;
  alternateTitles?: string[];
  originalYear?: number | string;
  description?: string;
  category?: string;
}

export interface Edition {
  id: string;
  workId: string;
  translator?: string;
  publisher?: string;
  publishedYear?: number | string;
  isbn?: string;
  language: string;
  coverUrl?: string;
}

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

export interface UnifiedCatalogItem {
  id: string;
  title: string;
  authors: string[];
  language: string;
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

  totalPages?: number;
  totalWords?: number;
  pages?: { pageNumber: number; chapterTitle?: string; content: string }[];
  downloadCount?: number;
}

export interface CatalogSearchResponse {
  query: string;
  normalizedQuery: string;
  total: number;
  results: UnifiedCatalogItem[];
  suggestions: string[];
  sourcesSearched: string[];
  errors: string[];
}
