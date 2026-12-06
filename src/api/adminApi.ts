import { auth } from "../firebase";
import { getStoredAuthHeader } from "../services/sqlApiClient";

async function getAuthHeader(): Promise<HeadersInit> {
  const stored = getStoredAuthHeader();
  if (stored.Authorization) {
    return stored;
  }
  const user = auth.currentUser;
  if (!user) {
    return {};
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
  };
}

export interface AdminDraft {
  id: string;
  title: string;
  author: string;
  description: string;
  category: string;
  language: string;
  rightsBasis: string;
  coverUrl: string;
  hasOriginalPdf: boolean;
  originalPdfUrl?: string;
  originalPdfSize?: number;
  status: "uploading" | "queued" | "processing" | "ready_for_conversion" | "needs_review" | "ready" | "published" | "failed";
  totalPages: number;
  totalChapters: number;
  totalWords: number;
  version: number;
  currentJobId?: string;
  warningsCount?: number;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string;
  chapters?: AdminChapter[];
}

export interface AdminChapter {
  id: string;
  order: number;
  chapterTitle: string;
  content: string;
  wordCount: number;
  pageNumberStart?: number;
  pageNumberEnd?: number;
  hasWarning?: boolean;
  warningMessage?: string;
  updatedAt?: string;
}

export interface ConversionJobResponse {
  id: string;
  bookId: string;
  status: "queued" | "processing" | "needs_review" | "ready" | "failed";
  progress: number;
  stage: string;
  currentPage: number;
  totalPages: number;
  warnings: Array<{ page: number; code: string; message: string }>;
  error?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface FindReplacePreview {
  chapterId: string;
  chapterTitle: string;
  matchCount: number;
  snippets: string[];
}

export const adminApiClient = {
  async checkAdminStatus() {
    const authHeaders = await getAuthHeader();
    const res = await fetch("/api/admin/check", { headers: authHeaders });
    return await res.json();
  },

  async getDrafts(): Promise<AdminDraft[]> {
    const authHeaders = await getAuthHeader();
    const res = await fetch("/api/admin/books/drafts", { headers: authHeaders });
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    return data.drafts || [];
  },

  async getPublishedBooks(): Promise<AdminDraft[]> {
    const authHeaders = await getAuthHeader();
    const res = await fetch("/api/admin/books/published", { headers: authHeaders });
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    return data.published || [];
  },

  async createDraft(metadata: {
    title: string;
    author: string;
    description: string;
    category: string;
    language: string;
    rightsBasis: string;
    customId?: string;
  }): Promise<AdminDraft> {
    const authHeaders = await getAuthHeader();
    const res = await fetch("/api/admin/books/create-draft", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: JSON.stringify(metadata),
    });
    if (!res.ok) throw new Error((await res.json()).error || "Lỗi tạo bản nháp");
    const data = await res.json();
    return data.draft;
  },

  async updateMetadata(bookId: string, patch: Partial<AdminDraft>) {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`/api/admin/books/${bookId}/metadata`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: JSON.stringify(patch),
    });
    if (!res.ok) throw new Error((await res.json()).error || "Lỗi cập nhật metadata");
    return await res.json();
  },

  async uploadPdfFile(bookId: string, file: File): Promise<any> {
    const authHeaders = await getAuthHeader();
    const arrayBuffer = await file.arrayBuffer();

    const res = await fetch(`/api/admin/books/${bookId}/upload-pdf`, {
      method: "POST",
      headers: {
        "Content-Type": "application/pdf",
        ...authHeaders,
      },
      body: arrayBuffer,
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: "Lỗi tải PDF" }));
      throw new Error(err.error || "Lỗi tải PDF");
    }
    return await res.json();
  },

  async uploadCoverFile(bookId: string, file: File): Promise<string> {
    const authHeaders = await getAuthHeader();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const base64 = reader.result as string;
          const ext = file.name.split(".").pop() || "jpg";
          const res = await fetch(`/api/admin/books/${bookId}/upload-cover`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...authHeaders,
            },
            body: JSON.stringify({ base64, extension: ext }),
          });
          if (!res.ok) throw new Error((await res.json()).error || "Lỗi tải ảnh bìa");
          const data = await res.json();
          resolve(data.coverUrl);
        } catch (e) {
          reject(e);
        }
      };
      reader.onerror = (e) => reject(e);
      reader.readAsDataURL(file);
    });
  },

  async startConversion(bookId: string): Promise<string> {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`/api/admin/books/${bookId}/start-conversion`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
    });
    if (!res.ok) throw new Error((await res.json()).error || "Lỗi bắt đầu chuyển đổi");
    const data = await res.json();
    return data.jobId;
  },

  async getJobStatus(jobId: string): Promise<ConversionJobResponse> {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`/api/admin/jobs/${jobId}`, {
      headers: authHeaders,
    });
    if (!res.ok) throw new Error((await res.json()).error || "Lỗi lấy trạng thái job");
    const data = await res.json();
    return data.job;
  },

  async getDraftDetails(bookId: string): Promise<AdminDraft> {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`/api/admin/books/${bookId}/draft`, {
      headers: authHeaders,
    });
    if (!res.ok) throw new Error((await res.json()).error || "Lỗi lấy chi tiết bản nháp");
    const data = await res.json();
    return data.draft;
  },

  async updateChapter(bookId: string, chapterId: string, chapterTitle: string, content: string) {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`/api/admin/books/${bookId}/chapters/${chapterId}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: JSON.stringify({ chapterTitle, content }),
    });
    if (!res.ok) throw new Error((await res.json()).error || "Lỗi cập nhật chương");
    return await res.json();
  },

  async addChapter(bookId: string, chapterTitle: string, content: string) {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`/api/admin/books/${bookId}/chapters`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: JSON.stringify({ chapterTitle, content }),
    });
    if (!res.ok) throw new Error((await res.json()).error || "Lỗi thêm chương mới");
    return await res.json();
  },

  async deleteChapter(bookId: string, chapterId: string) {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`/api/admin/books/${bookId}/chapters/${chapterId}`, {
      method: "DELETE",
      headers: authHeaders,
    });
    if (!res.ok) throw new Error((await res.json()).error || "Lỗi xóa chương");
    return await res.json();
  },

  async findAndReplace(
    bookId: string,
    params: {
      searchText: string;
      replaceText: string;
      chapterId?: string | null;
      isRegex?: boolean;
      matchCase?: boolean;
      previewOnly?: boolean;
    }
  ) {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`/api/admin/books/${bookId}/find-replace`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: JSON.stringify(params),
    });
    if (!res.ok) throw new Error((await res.json()).error || "Lỗi tìm kiếm thay thế");
    return await res.json();
  },

  async importText(bookId: string, text: string, splitByHeading: boolean) {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`/api/admin/books/${bookId}/import-text`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
      body: JSON.stringify({ text, splitByHeading }),
    });
    if (!res.ok) throw new Error((await res.json()).error || "Lỗi nhập văn bản");
    return await res.json();
  },

  async publishBook(bookId: string) {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`/api/admin/books/${bookId}/publish`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
    });
    if (!res.ok) throw new Error((await res.json()).error || "Lỗi xuất bản sách");
    return await res.json();
  },

  async unpublishBook(bookId: string) {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`/api/admin/books/${bookId}/unpublish`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders,
      },
    });
    if (!res.ok) throw new Error((await res.json()).error || "Lỗi gỡ xuất bản");
    return await res.json();
  },

  async deleteDraft(bookId: string) {
    const authHeaders = await getAuthHeader();
    const res = await fetch(`/api/admin/books/${bookId}`, {
      method: "DELETE",
      headers: authHeaders,
    });
    if (!res.ok) throw new Error((await res.json()).error || "Lỗi xóa bản nháp");
    return await res.json();
  },
};
