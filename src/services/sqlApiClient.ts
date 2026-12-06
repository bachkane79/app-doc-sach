import { auth } from "../firebase";

const STORAGE_KEY_AUTH_TOKEN = "readplus_auth_token";

export function getStoredAuthHeader(): Record<string, string> {
  try {
    const token = window.localStorage.getItem(STORAGE_KEY_AUTH_TOKEN);
    if (token && token.split(".").length === 2) {
      return { Authorization: `Bearer ${token}` };
    }
  } catch {}
  return {};
}

export async function buildAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY_AUTH_TOKEN);
    const token = stored?.split(".").length === 2 ? stored : await auth.currentUser?.getIdToken();
    if (token) headers.Authorization = "Bearer " + token;
  } catch {
    // Requests without a session are handled by the server.
  }
  return headers;
}

async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; allowNotFound?: boolean; keepalive?: boolean } = {}
): Promise<T> {
  const executeFetch = async (forceRefresh: boolean) => {
    const headers = await buildAuthHeaders();
    return fetch(path, {
      method: options.method || "GET",
      headers,
      credentials: "include",
      ...(options.keepalive ? { keepalive: true } : {}),
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
  };

  let res = await executeFetch(false);

  if (options.allowNotFound && res.status === 404) {
    return null as unknown as T;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path.includes("/admin/")) {
      throw new Error(
        "Phiên đăng nhập quản trị viên đã hết hạn hoặc chưa được xác thực trên máy chủ. Vui lòng bấm Đăng xuất rồi đăng nhập lại bằng tài khoản/mật khẩu quản trị viên."
      );
    }
    const errMsg =
      (data && typeof data.error === "string" && data.error) ||
      `Yêu cầu dữ liệu thất bại (HTTP ${res.status}).`;
    throw new Error(errMsg);
  }

  return data as T;
}

export interface SqlAdminSnapshot {
  users: Record<string, any>[];
  readingSessions: Record<string, any>[];
  paperReadingSessions: Record<string, any>[];
  readingJournals: Record<string, any>[];
  khktRegistrations: Record<string, any>[];
  readingProgress: Record<string, any>[];
}

export interface SqlForensicCommitPayload {
  userUpdates: Array<{
    uid: string;
    name?: string;
    email?: string;
    cccdNumber?: string;
    className?: string;
    totalMinutes: number;
    totalPages?: number;
    readingStreak: number;
    longestStreak: number;
    lastReadDate: string;
    dailyHistory: Record<string, number>;
    manualStreakBase: {
      streak: number;
      baseDate: string;
      reason?: string;
      updatedAt?: number | string;
    } | null;
    bridgedOutageDates: string[];
    adminOverride?: Record<string, unknown> | null;
    mergedOrphanUserUids?: string[];
  }>;
  orphanReassignments: Array<{
    collection:
      | "users"
      | "reading_sessions"
      | "paper_reading_sessions"
      | "reading_journals"
      | "reading_progress";
    id: string;
    targetUid: string;
    targetName?: string;
    targetEmail?: string;
    targetCccd?: string;
  }>;
}

export const sqlApiClient = {
  // ===== USERS =====
  async getUser(uid: string): Promise<Record<string, any> | null> {
    if (!uid) return null;
    const data = await apiRequest<{ user: Record<string, any> | null } | null>(
      `/api/db/users/${encodeURIComponent(uid)}`,
      { allowNotFound: true }
    );
    return data?.user ?? null;
  },

  async lookupUsers(params: {
    uid?: string;
    email?: string;
    cccdNumber?: string;
  }): Promise<Record<string, any>[]> {
    const data = await apiRequest<{ users: Record<string, any>[] }>(
      "/api/db/users/lookup",
      { method: "POST", body: params }
    );
    return Array.isArray(data?.users) ? data.users : [];
  },

  async upsertUser(
    uid: string,
    payload: Record<string, unknown>
  ): Promise<Record<string, any>> {
    const data = await apiRequest<{ user: Record<string, any> }>(
      `/api/db/users/${encodeURIComponent(uid)}`,
      { method: "PUT", body: payload }
    );
    return data.user;
  },

  // ===== READING SESSIONS =====
  async listReadingSessions(params: {
    uid?: string;
    email?: string;
    cccdNumber?: string;
    all?: boolean;
  }): Promise<Record<string, any>[]> {
    const qs = new URLSearchParams();
    if (params.uid) qs.set("uid", params.uid);
    if (params.email) qs.set("email", params.email);
    if (params.cccdNumber) qs.set("cccdNumber", params.cccdNumber);
    if (params.all) qs.set("all", "true");
    const data = await apiRequest<{ sessions: Record<string, any>[] }>(
      `/api/db/reading-sessions?${qs.toString()}`
    );
    return Array.isArray(data?.sessions) ? data.sessions : [];
  },

  async saveReadingSession(
    payload: Record<string, unknown>,
    options: { keepalive?: boolean } = {}
  ): Promise<Record<string, any>> {
    const data = await apiRequest<{ session: Record<string, any> }>(
      "/api/db/reading-sessions",
      { method: "POST", body: payload, keepalive: options.keepalive }
    );
    return data.session;
  },

  async deleteReadingSession(id: string): Promise<void> {
    await apiRequest(`/api/db/reading-sessions/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  // ===== PAPER SESSIONS =====
  async listPaperSessions(params: {
    uid?: string;
    email?: string;
    cccdNumber?: string;
    all?: boolean;
  }): Promise<Record<string, any>[]> {
    const qs = new URLSearchParams();
    if (params.uid) qs.set("uid", params.uid);
    if (params.email) qs.set("email", params.email);
    if (params.cccdNumber) qs.set("cccdNumber", params.cccdNumber);
    if (params.all) qs.set("all", "true");
    const data = await apiRequest<{ sessions: Record<string, any>[] }>(
      `/api/db/paper-sessions?${qs.toString()}`
    );
    return Array.isArray(data?.sessions) ? data.sessions : [];
  },

  async savePaperSession(payload: Record<string, unknown>): Promise<Record<string, any>> {
    const data = await apiRequest<{ session: Record<string, any> }>(
      "/api/db/paper-sessions",
      { method: "POST", body: payload }
    );
    return data.session;
  },

  async deletePaperSession(id: string): Promise<void> {
    await apiRequest(`/api/db/paper-sessions/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  // ===== READING JOURNALS =====
  async listReadingJournals(params: {
    userId?: string;
    email?: string;
    cccdNumber?: string;
    all?: boolean;
  }): Promise<Record<string, any>[]> {
    const qs = new URLSearchParams();
    if (params.userId) qs.set("userId", params.userId);
    if (params.email) qs.set("email", params.email);
    if (params.cccdNumber) qs.set("cccdNumber", params.cccdNumber);
    if (params.all) qs.set("all", "true");
    const data = await apiRequest<{ journals: Record<string, any>[] }>(
      `/api/db/reading-journals?${qs.toString()}`
    );
    return Array.isArray(data?.journals) ? data.journals : [];
  },

  async saveReadingJournal(payload: Record<string, unknown>): Promise<Record<string, any>> {
    const data = await apiRequest<{ journal: Record<string, any> }>(
      "/api/db/reading-journals",
      { method: "POST", body: payload }
    );
    return data.journal;
  },

  async updateReadingJournal(
    id: string,
    updates: Record<string, unknown>
  ): Promise<Record<string, any>> {
    const data = await apiRequest<{ journal: Record<string, any> }>(
      `/api/db/reading-journals/${encodeURIComponent(id)}`,
      { method: "PATCH", body: updates }
    );
    return data.journal;
  },

  async deleteReadingJournal(id: string, userId?: string): Promise<void> {
    const qs = userId ? `?userId=${encodeURIComponent(userId)}` : "";
    await apiRequest(`/api/db/reading-journals/${encodeURIComponent(id)}${qs}`, {
      method: "DELETE",
    });
  },

  // ===== KHKT REGISTRATIONS =====
  async listRegistrations(params?: {
    cccdNumber?: string;
    uid?: string;
    email?: string;
  }): Promise<Record<string, any>[]> {
    const qs = new URLSearchParams();
    if (params?.cccdNumber) qs.set("cccdNumber", params.cccdNumber);
    if (params?.uid) qs.set("uid", params.uid);
    if (params?.email) qs.set("email", params.email);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    const data = await apiRequest<{ registrations: Record<string, any>[] }>(
      `/api/db/registrations${suffix}`
    );
    return Array.isArray(data?.registrations) ? data.registrations : [];
  },

  async saveRegistration(payload: Record<string, unknown>): Promise<Record<string, any>> {
    const data = await apiRequest<{ registration: Record<string, any> }>(
      "/api/db/registrations",
      { method: "POST", body: payload }
    );
    return data.registration;
  },

  async deleteRegistration(id: string): Promise<void> {
    await apiRequest(`/api/db/registrations/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  // ===== PUBLISHED BOOKS =====
  async listPublishedBooks(): Promise<Record<string, any>[]> {
    const data = await apiRequest<{ books: Record<string, any>[] }>(
      "/api/db/published-books"
    );
    return Array.isArray(data?.books) ? data.books : [];
  },

  async savePublishedBook(payload: Record<string, unknown>): Promise<Record<string, any>> {
    const data = await apiRequest<{ book: Record<string, any> }>(
      "/api/db/published-books",
      { method: "POST", body: payload }
    );
    return data.book;
  },

  async deletePublishedBook(id: string): Promise<void> {
    await apiRequest(`/api/db/published-books/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  // ===== READING PROGRESS =====
  async listReadingProgress(uid: string): Promise<Record<string, any>[]> {
    if (!uid) return [];
    const data = await apiRequest<{ items: Record<string, any>[] }>(
      `/api/db/reading-progress/${encodeURIComponent(uid)}`
    );
    return Array.isArray(data?.items) ? data.items : [];
  },

  async saveReadingProgress(
    uid: string,
    bookId: string,
    payload: Record<string, unknown>
  ): Promise<Record<string, any>> {
    const data = await apiRequest<{ item: Record<string, any> }>(
      `/api/db/reading-progress/${encodeURIComponent(uid)}/${encodeURIComponent(bookId)}`,
      { method: "PUT", body: payload }
    );
    return data.item;
  },

  // ===== ADMIN SNAPSHOT, FORENSIC COMMIT & IMPORT =====
  async getAdminSnapshot(): Promise<SqlAdminSnapshot> {
    return await apiRequest<SqlAdminSnapshot>("/api/db/admin/snapshot");
  },

  async commitForensicRecovery(
    payload: SqlForensicCommitPayload
  ): Promise<{ updatedUsers: number; reassignedOrphans: number }> {
    return await apiRequest<{ updatedUsers: number; reassignedOrphans: number }>(
      "/api/db/admin/forensic-commit",
      { method: "POST", body: payload }
    );
  },

  async importBackup(
    bundle: Record<string, unknown>
  ): Promise<{ imported: Record<string, number> }> {
    return await apiRequest<{ imported: Record<string, number> }>(
      "/api/db/admin/import-backup",
      { method: "POST", body: bundle }
    );
  },
};
