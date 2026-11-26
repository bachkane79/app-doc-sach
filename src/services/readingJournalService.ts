import { sqlApiClient } from './sqlApiClient';
import { safeSetLocalStorage } from '../utils/safeStorage';
import { ReadingJournalDoc, ReadingJournalMood } from '../types';
import { getVietnamDateKey, sanitizeFirestoreDocId, stripUndefined } from '../utils/readingAnalytics';

export const READING_JOURNALS_COLLECTION = 'reading_journals';
const LOCAL_READING_JOURNALS_KEY = 'readplus_reading_journals_v1';

export interface MoodConfig {
  id: ReadingJournalMood;
  label: string;
  shortLabel: string;
  badgeClass: string;
  activeBtnClass: string;
}

export const READING_JOURNAL_MOODS: MoodConfig[] = [
  {
    id: 'inspired',
    label: 'Truyền cảm hứng',
    shortLabel: 'Truyền cảm hứng',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    activeBtnClass: 'bg-amber-600 text-white border-amber-600 shadow-sm',
  },
  {
    id: 'happy',
    label: 'Vui vẻ / Hào hứng',
    shortLabel: 'Vui vẻ',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    activeBtnClass: 'bg-emerald-600 text-white border-emerald-600 shadow-sm',
  },
  {
    id: 'thoughtful',
    label: 'Suy ngẫm sâu sắc',
    shortLabel: 'Suy ngẫm',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    activeBtnClass: 'bg-indigo-600 text-white border-indigo-600 shadow-sm',
  },
  {
    id: 'relaxed',
    label: 'Thư giãn / Nhẹ nhàng',
    shortLabel: 'Thư giãn',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
    activeBtnClass: 'bg-teal-600 text-white border-teal-600 shadow-sm',
  },
];

export const getMoodConfig = (mood?: ReadingJournalMood): MoodConfig => {
  return (
    READING_JOURNAL_MOODS.find((m) => m.id === mood) || READING_JOURNAL_MOODS[0]
  );
};

const readLocalJournalsCache = (): ReadingJournalDoc[] => {
  try {
    const raw = localStorage.getItem(LOCAL_READING_JOURNALS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.id === 'string');
  } catch {
    return [];
  }
};

const writeLocalJournalsCache = (items: ReadingJournalDoc[]): void => {
  safeSetLocalStorage(LOCAL_READING_JOURNALS_KEY, JSON.stringify(items.slice(0, 40)));
};

const upsertIntoLocalCache = (entry: ReadingJournalDoc): ReadingJournalDoc[] => {
  const existing = readLocalJournalsCache();
  const filtered = existing.filter((j) => j.id !== entry.id);
  const next = [entry, ...filtered].sort(
    (a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)
  );
  writeLocalJournalsCache(next);
  return next;
};

const removeFromLocalCache = (journalId: string): ReadingJournalDoc[] => {
  const existing = readLocalJournalsCache().filter((j) => j.id !== journalId);
  writeLocalJournalsCache(existing);
  return existing;
};

const normalizeJournalDoc = (
  id: string,
  data: Record<string, any>
): ReadingJournalDoc => {
  const parseTs = (val: unknown, fallback: number): number => {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
    if (val && typeof (val as any).toMillis === 'function') return (val as any).toMillis();
    if (typeof val === 'string' && val.trim()) {
      const parsed = Date.parse(val);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    return fallback;
  };
  const createdAt = parseTs(data.createdAt, Date.now());
  const updatedAt = parseTs(data.updatedAt, createdAt);

  const validMoods: ReadingJournalMood[] = [
    'inspired',
    'happy',
    'thoughtful',
    'relaxed',
  ];
  const mood: ReadingJournalMood = validMoods.includes(data.mood)
    ? data.mood
    : 'inspired';

  return {
    id,
    userId: String(data.userId || data.studentId || data.uid || '').trim(),
    userName: String(data.userName || data.studentName || 'Độc giả READ+').trim(),
    userEmail: String(data.userEmail || data.studentEmail || data.email || '').trim(),
    userClass: data.userClass
      ? String(data.userClass).trim()
      : data.studentClass
      ? String(data.studentClass).trim()
      : '',
    bookTitle: String(data.bookTitle || 'Sách tự chọn').trim(),
    title: String(data.title || '').trim(),
    content: String(data.content || '').trim(),
    favoriteQuote: data.favoriteQuote ? String(data.favoriteQuote).trim() : '',
    mood,
    dateKey: data.dateKey
      ? getVietnamDateKey(data.dateKey)
      : getVietnamDateKey(createdAt),
    createdAt,
    updatedAt,
    adminRead: Boolean(data.adminRead),
    adminNote: data.adminNote ? String(data.adminNote).trim() : '',
  };
};

const mergeAndSortJournals = (
  remoteList: ReadingJournalDoc[],
  localList: ReadingJournalDoc[]
): ReadingJournalDoc[] => {
  const byId = new Map<string, ReadingJournalDoc>();
  for (const item of localList) {
    if (item && item.id) {
      byId.set(item.id, item);
    }
  }
  for (const item of remoteList) {
    if (item && item.id) {
      const existing = byId.get(item.id);
      if (!existing || (item.updatedAt || 0) >= (existing.updatedAt || 0)) {
        byId.set(item.id, item);
      }
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)
  );
};

export const matchesStudentIdentity = (
  journal: ReadingJournalDoc,
  params: { userId?: string; userEmail?: string; userName?: string }
): boolean => {
  const targetUid = String(params.userId || '').trim();
  const targetEmail = String(params.userEmail || '').trim().toLowerCase();
  const targetName = String(params.userName || '').trim().toLowerCase();

  if (targetUid && journal.userId && journal.userId === targetUid) {
    return true;
  }
  if (
    targetEmail &&
    journal.userEmail &&
    journal.userEmail.trim().toLowerCase() === targetEmail
  ) {
    return true;
  }
  if (
    !targetUid &&
    !targetEmail &&
    targetName &&
    journal.userName.trim().toLowerCase() === targetName
  ) {
    return true;
  }
  return false;
};

export const getCachedReadingJournals = (): ReadingJournalDoc[] => {
  return readLocalJournalsCache();
};

export const subscribeToAllReadingJournals = (
  onUpdate: (journals: ReadingJournalDoc[]) => void
): (() => void) => {
  let cancelled = false;
  const initialLocal = readLocalJournalsCache();
  onUpdate(initialLocal);

  fetchAllReadingJournalsOnce()
    .then((merged) => {
      if (!cancelled) onUpdate(merged);
    })
    .catch(() => {});

  return () => {
    cancelled = true;
  };
};

/**
 * Tải nhật ký của riêng 1 học sinh từ Cloud SQL theo userId / userEmail.
 */
export const fetchStudentReadingJournalsOnce = async (params: {
  userId?: string;
  userEmail?: string;
  userName?: string;
}): Promise<ReadingJournalDoc[]> => {
  const localFiltered = readLocalJournalsCache().filter((j) =>
    matchesStudentIdentity(j, params)
  );
  const cleanUid = String(params.userId || '').trim();
  const cleanEmail = String(params.userEmail || '').trim().toLowerCase();

  if (!cleanUid && !cleanEmail) {
    return localFiltered;
  }

  try {
    const rawItems = await sqlApiClient.listReadingJournals({
      userId: cleanUid && cleanUid !== 'guest' && cleanUid !== 'guest_reader' ? cleanUid : undefined,
      email: cleanEmail && cleanEmail.includes('@') ? cleanEmail : undefined,
    });
    const remoteItems = rawItems.map((raw) =>
      normalizeJournalDoc(String(raw.id || ''), raw)
    );
    return mergeAndSortJournals(remoteItems, localFiltered);
  } catch (err) {
    console.warn('Failed to fetch student reading_journals from server:', err);
    return localFiltered;
  }
};

export const subscribeToStudentReadingJournals = (
  params: { userId?: string; userEmail?: string; userName?: string },
  onUpdate: (journals: ReadingJournalDoc[]) => void
): (() => void) => {
  let cancelled = false;
  const localFiltered = readLocalJournalsCache().filter((j) =>
    matchesStudentIdentity(j, params)
  );
  onUpdate(localFiltered);

  fetchStudentReadingJournalsOnce(params)
    .then((items) => {
      if (!cancelled) onUpdate(items);
    })
    .catch(() => {});

  return () => {
    cancelled = true;
  };
};

export const fetchAllReadingJournalsOnce = async (): Promise<ReadingJournalDoc[]> => {
  try {
    const rawItems = await sqlApiClient.listReadingJournals({ all: true });
    const remoteItems = rawItems.map((raw) =>
      normalizeJournalDoc(String(raw.id || ''), raw)
    );
    const merged = mergeAndSortJournals(remoteItems, readLocalJournalsCache());
    writeLocalJournalsCache(merged);
    return merged;
  } catch (err) {
    console.warn('Failed to fetch reading_journals from server, using cache:', err);
    return readLocalJournalsCache();
  }
};

export interface SaveStudentReadingJournalInput {
  id?: string;
  userId: string;
  userName: string;
  userEmail: string;
  userClass?: string;
  cccdNumber?: string;
  bookTitle: string;
  title: string;
  content: string;
  favoriteQuote?: string;
  mood: ReadingJournalMood;
  dateKey?: string;
  readingMinutes?: number;
}

export interface SavedReadingJournalResult extends ReadingJournalDoc {
  syncedToCloud: boolean;
  cloudError?: string;
}

export const saveStudentReadingJournal = async (
  input: SaveStudentReadingJournalInput
): Promise<SavedReadingJournalResult> => {
  const now = Date.now();
  const existingList = readLocalJournalsCache();
  const existingDoc = input.id
    ? existingList.find((j) => j.id === input.id)
    : undefined;

  const rawId =
    input.id || `rj_${now}_${Math.random().toString(36).substring(2, 8)}`;
  const id =
    sanitizeFirestoreDocId(rawId) ||
    `rj_${now}_${Math.random().toString(36).substring(2, 8)}`;

  const cleanEmail = String(input.userEmail || '').trim().toLowerCase();
  const cleanCccd = String(input.cccdNumber || '').replace(/\D+/g, '').trim();

  const entry: ReadingJournalDoc = {
    id,
    userId: String(input.userId || '').trim(),
    userName: String(input.userName || 'Độc giả READ+').trim(),
    userEmail: cleanEmail,
    userClass: input.userClass ? String(input.userClass).trim() : '',
    bookTitle: String(input.bookTitle || 'Sách tự chọn').trim(),
    title: String(input.title || '').trim(),
    content: String(input.content || '').trim(),
    favoriteQuote: input.favoriteQuote ? String(input.favoriteQuote).trim() : '',
    mood: input.mood || 'inspired',
    dateKey: input.dateKey
      ? getVietnamDateKey(input.dateKey)
      : getVietnamDateKey(now),
    createdAt: existingDoc?.createdAt || now,
    updatedAt: now,
    adminRead: existingDoc?.adminRead ?? false,
    adminNote: existingDoc?.adminNote || '',
  };

  // Update local cache immediately for responsive UI
  upsertIntoLocalCache(entry);

  const cloudPayload = stripUndefined({
    ...entry,
    ...(cleanCccd ? { cccdNumber: cleanCccd } : {}),
    ...(typeof input.readingMinutes === 'number' && input.readingMinutes > 0
      ? { readingMinutes: Math.round(input.readingMinutes) }
      : {}),
  });

  try {
    await sqlApiClient.saveReadingJournal(cloudPayload);
    return {
      ...entry,
      syncedToCloud: true,
    };
  } catch (err) {
    const errMsg =
      err instanceof Error ? err.message : 'Không thể lưu nhật ký lên máy chủ';
    console.error('[readingJournalService] Lỗi lưu nhật ký lên máy chủ:', err);
    return {
      ...entry,
      syncedToCloud: false,
      cloudError: errMsg,
    };
  }
};

export const deleteStudentReadingJournal = async (
  journalId: string,
  userId?: string
): Promise<void> => {
  removeFromLocalCache(journalId);
  try {
    await sqlApiClient.deleteReadingJournal(journalId, userId);
  } catch (err) {
    console.warn('deleteStudentReadingJournal error:', err);
  }
};

export const markReadingJournalReadByAdmin = async (
  journalId: string,
  adminNote?: string
): Promise<ReadingJournalDoc | null> => {
  const now = Date.now();
  const list = readLocalJournalsCache();
  const target = list.find((j) => j.id === journalId);

  const updates: Partial<ReadingJournalDoc> = {
    adminRead: true,
    updatedAt: now,
  };
  if (typeof adminNote === 'string') {
    updates.adminNote = adminNote.trim();
  }

  let updatedEntry: ReadingJournalDoc | null = null;
  if (target) {
    updatedEntry = {
      ...target,
      ...updates,
    };
    upsertIntoLocalCache(updatedEntry);
  }

  try {
    await sqlApiClient.updateReadingJournal(journalId, stripUndefined(updates));
  } catch (err) {
    console.error('markReadingJournalReadByAdmin failed:', err);
  }

  return updatedEntry;
};
