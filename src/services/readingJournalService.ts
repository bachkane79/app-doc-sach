import { sqlApiClient } from './sqlApiClient';
import { safeSetLocalStorage } from '../utils/safeStorage';
import { ReadingJournalDoc, ReadingJournalMood } from '../types';
import { getVietnamDateKey, sanitizeFirestoreDocId, stripUndefined } from '../utils/readingAnalytics';
import {
  LEGACY_READING_JOURNALS_CACHE_KEY,
  MAX_CACHED_READING_JOURNALS,
  PendingJournalQueueItem,
  drainPendingJournalQueue,
  getScopedJournalCacheKey,
  removePendingJournalQueueItem,
  upsertPendingJournalQueue,
} from '../utils/journalSync';

export const READING_JOURNALS_COLLECTION = 'reading_journals';
const LOCAL_READING_JOURNALS_KEY = LEGACY_READING_JOURNALS_CACHE_KEY;
const PENDING_READING_JOURNALS_KEY = 'readplus_pending_reading_journals_v1';

let journalFlushInFlight: Promise<{ flushed: number; remaining: number }> | null = null;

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

const readJournalCacheByKey = (storageKey: string): ReadingJournalDoc[] => {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.id === 'string');
  } catch {
    return [];
  }
};

const readPendingJournalQueue = (): PendingJournalQueueItem[] => {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(PENDING_READING_JOURNALS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        item.payload &&
        typeof item.payload === 'object'
    );
  } catch {
    return [];
  }
};

const writePendingJournalQueue = (items: PendingJournalQueueItem[]): void => {
  if (typeof localStorage === 'undefined') return;
  if (!items || items.length === 0) {
    try {
      localStorage.removeItem(PENDING_READING_JOURNALS_KEY);
    } catch {
      safeSetLocalStorage(PENDING_READING_JOURNALS_KEY, '[]');
    }
    return;
  }
  safeSetLocalStorage(PENDING_READING_JOURNALS_KEY, JSON.stringify(items));
};

const readLocalJournalsCache = (userId?: string): ReadingJournalDoc[] => {
  const scopedKey = getScopedJournalCacheKey(userId);
  const scopedItems = readJournalCacheByKey(scopedKey);
  if (scopedKey === LOCAL_READING_JOURNALS_KEY) {
    return scopedItems;
  }
  const legacyItems = readJournalCacheByKey(LOCAL_READING_JOURNALS_KEY);
  const pendingDocs = readPendingJournalQueue().map((item) =>
    normalizeJournalDoc(String(item.id || ''), item.payload)
  );
  return mergeAndSortJournals(
    [...scopedItems, ...pendingDocs],
    legacyItems
  );
};

const writeLocalJournalsCache = (items: ReadingJournalDoc[], userId?: string): void => {
  const storageKey = getScopedJournalCacheKey(userId);
  safeSetLocalStorage(
    storageKey,
    JSON.stringify(items.slice(0, MAX_CACHED_READING_JOURNALS))
  );
};

const upsertIntoLocalCache = (entry: ReadingJournalDoc, userId?: string): ReadingJournalDoc[] => {
  const targetUserId = userId ?? entry.userId;
  const scopedKey = getScopedJournalCacheKey(targetUserId);
  const existing = readJournalCacheByKey(scopedKey);
  const filtered = existing.filter((j) => j.id !== entry.id);
  const next = [entry, ...filtered].sort(
    (a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)
  );
  writeLocalJournalsCache(next, targetUserId);
  return next;
};

const upsertIntoAdminGlobalCache = (entry: ReadingJournalDoc): ReadingJournalDoc[] => {
  const existing = readJournalCacheByKey(LOCAL_READING_JOURNALS_KEY);
  const filtered = existing.filter((j) => j.id !== entry.id);
  const next = [entry, ...filtered]
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
    .slice(0, MAX_CACHED_READING_JOURNALS);
  writeLocalJournalsCache(next);
  return next;
};

const removeFromLocalCache = (journalId: string, userId?: string): ReadingJournalDoc[] => {
  const scopedKey = getScopedJournalCacheKey(userId);
  const existing = readJournalCacheByKey(scopedKey).filter((j) => j.id !== journalId);
  writeLocalJournalsCache(existing, userId);
  if (scopedKey !== LOCAL_READING_JOURNALS_KEY) {
    const legacy = readJournalCacheByKey(LOCAL_READING_JOURNALS_KEY);
    if (legacy.some((j) => j.id === journalId)) {
      writeLocalJournalsCache(legacy.filter((j) => j.id !== journalId));
    }
  }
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
    dateKey: getVietnamDateKey(data.dateKey, ''),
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
  journal: ReadingJournalDoc & { cccdNumber?: string },
  params: { userId?: string; userEmail?: string; userName?: string; cccdNumber?: string }
): boolean => {
  const targetUid = String(params.userId || '').trim();
  const targetEmail = String(params.userEmail || '').trim().toLowerCase();
  const targetName = String(params.userName || '').trim().toLowerCase();
  const targetCccd = String(params.cccdNumber || '').replace(/\D+/g, '').trim();
  const journalCccd = String(journal.cccdNumber || '').replace(/\D+/g, '').trim();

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
    targetCccd &&
    ((journalCccd && journalCccd === targetCccd) ||
      journal.userId === `khkt-cccd-${targetCccd}`)
  ) {
    return true;
  }
  if (
    !targetUid &&
    !targetEmail &&
    !targetCccd &&
    targetName &&
    journal.userName.trim().toLowerCase() === targetName
  ) {
    return true;
  }
  return false;
};

export const flushPendingReadingJournalsToServer = async (): Promise<{
  flushed: number;
  remaining: number;
}> => {
  if (journalFlushInFlight) return journalFlushInFlight;
  journalFlushInFlight = (async () => {
    try {
      return await drainPendingJournalQueue({
        readQueue: readPendingJournalQueue,
        writeQueue: writePendingJournalQueue,
        send: (payload) => sqlApiClient.saveReadingJournal(payload),
      });
    } finally {
      journalFlushInFlight = null;
    }
  })();
  return journalFlushInFlight;
};

export const getCachedReadingJournals = (userId?: string): ReadingJournalDoc[] => {
  return readLocalJournalsCache(userId);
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
 * Tải nhật ký của riêng 1 học sinh từ Cloud SQL theo userId / userEmail / cccdNumber.
 */
export const fetchStudentReadingJournalsOnce = async (params: {
  userId?: string;
  userEmail?: string;
  userName?: string;
  cccdNumber?: string;
}): Promise<ReadingJournalDoc[]> => {
  await flushPendingReadingJournalsToServer().catch(() => {});
  const cleanUid = String(params.userId || '').trim();
  const cleanEmail = String(params.userEmail || '').trim().toLowerCase();
  const cleanCccd = String(params.cccdNumber || '').replace(/\D+/g, '').trim();
  const localFiltered = readLocalJournalsCache(cleanUid).filter((j) =>
    matchesStudentIdentity(j, params)
  );

  if (!cleanUid && !cleanEmail && !cleanCccd) {
    return localFiltered;
  }

  try {
    const rawItems = await sqlApiClient.listReadingJournals({
      userId: cleanUid && cleanUid !== 'guest' && cleanUid !== 'guest_reader' ? cleanUid : undefined,
      email: cleanEmail && cleanEmail.includes('@') ? cleanEmail : undefined,
      cccdNumber: cleanCccd || undefined,
    });
    const remoteItems = rawItems.map((raw) =>
      normalizeJournalDoc(String(raw.id || ''), raw)
    );
    const merged = mergeAndSortJournals(remoteItems, localFiltered);
    if (cleanUid && cleanUid !== 'guest' && cleanUid !== 'guest_reader') {
      writeLocalJournalsCache(merged, cleanUid);
    }
    return merged;
  } catch (err) {
    console.warn('Failed to fetch student reading_journals from server:', err);
    return localFiltered;
  }
};

export const subscribeToStudentReadingJournals = (
  params: { userId?: string; userEmail?: string; userName?: string; cccdNumber?: string },
  onUpdate: (journals: ReadingJournalDoc[]) => void
): (() => void) => {
  let cancelled = false;
  const localFiltered = readLocalJournalsCache(params.userId).filter((j) =>
    matchesStudentIdentity(j, params)
  );
  onUpdate(localFiltered);

  const refreshFromServer = () => {
    fetchStudentReadingJournalsOnce(params)
      .then((items) => {
        if (!cancelled) onUpdate(items);
      })
      .catch(() => {});
  };

  refreshFromServer();
  if (typeof window !== 'undefined') {
    window.addEventListener('online', refreshFromServer);
  }

  return () => {
    cancelled = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', refreshFromServer);
    }
  };
};

export const fetchAllReadingJournalsOnce = async (options?: {
  throwOnError?: boolean;
}): Promise<ReadingJournalDoc[]> => {
  try {
    const rawItems = await sqlApiClient.listReadingJournals({ all: true });
    const sortedRemote = rawItems
      .map((raw) => normalizeJournalDoc(String(raw.id || ''), raw))
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    writeLocalJournalsCache(sortedRemote);
    return sortedRemote;
  } catch (err) {
    if (options?.throwOnError) {
      throw err;
    }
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
  const cleanUid = String(input.userId || '').trim();
  const existingList = readLocalJournalsCache(cleanUid);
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
  upsertIntoLocalCache(entry, entry.userId);

  const cloudPayload = stripUndefined({
    ...entry,
    ...(cleanCccd ? { cccdNumber: cleanCccd } : {}),
    ...(typeof input.readingMinutes === 'number' && input.readingMinutes > 0
      ? { readingMinutes: Math.round(input.readingMinutes) }
      : {}),
  });

  try {
    const savedRemote = await sqlApiClient.saveReadingJournal(cloudPayload);
    writePendingJournalQueue(
      removePendingJournalQueueItem(readPendingJournalQueue(), id)
    );
    const normalizedSaved = savedRemote
      ? normalizeJournalDoc(String(savedRemote.id || id), savedRemote)
      : entry;
    upsertIntoLocalCache(normalizedSaved, normalizedSaved.userId || entry.userId);
    return {
      ...normalizedSaved,
      syncedToCloud: true,
    };
  } catch (err) {
    writePendingJournalQueue(
      upsertPendingJournalQueue(readPendingJournalQueue(), id, cloudPayload, now)
    );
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
  writePendingJournalQueue(
    removePendingJournalQueueItem(readPendingJournalQueue(), journalId)
  );
  removeFromLocalCache(journalId, userId);
  try {
    await sqlApiClient.deleteReadingJournal(journalId, userId);
  } catch (err) {
    console.warn('deleteStudentReadingJournal error:', err);
  }
};

export const markReadingJournalReadByAdmin = async (
  journalId: string,
  adminNote?: string,
  options?: { throwOnError?: boolean }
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

  try {
    const savedRemote = await sqlApiClient.updateReadingJournal(
      journalId,
      stripUndefined(updates)
    );
    const updatedEntry: ReadingJournalDoc | null = savedRemote
      ? normalizeJournalDoc(String(savedRemote.id || journalId), savedRemote)
      : target
        ? { ...target, ...updates }
        : null;
    if (updatedEntry) {
      upsertIntoAdminGlobalCache(updatedEntry);
    }
    return updatedEntry;
  } catch (err) {
    console.error('markReadingJournalReadByAdmin failed:', err);
    if (options?.throwOnError) {
      throw err;
    }
    return null;
  }
};
