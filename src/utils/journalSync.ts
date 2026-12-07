export const MAX_CACHED_READING_JOURNALS = 200;
export const MAX_PENDING_READING_JOURNALS = 100;
export const MAX_DELETED_JOURNAL_IDS = 100;
export const LEGACY_READING_JOURNALS_CACHE_KEY = "readplus_reading_journals_v1";
export const SCOPED_READING_JOURNALS_CACHE_PREFIX = "readplus_reading_journals_v2_";

export interface PendingJournalQueueItem {
  id: string;
  payload: Record<string, unknown>;
  queuedAt: number;
}

function normalizeId(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function getScopedJournalCacheKey(userId?: string): string {
  const clean = normalizeId(userId);
  if (!clean || clean === "guest" || clean === "guest_reader") {
    return LEGACY_READING_JOURNALS_CACHE_KEY;
  }
  const safeId = clean.replace(/[^a-zA-Z0-9._-]/g, "_");
  return safeId ? `${SCOPED_READING_JOURNALS_CACHE_PREFIX}${safeId}` : LEGACY_READING_JOURNALS_CACHE_KEY;
}

export function mergeJournalEntries<T extends { id?: string }>(
  cloudEntries: T[],
  localEntries: T[],
  deletedIds?: ReadonlySet<string>,
  limit: number = MAX_CACHED_READING_JOURNALS
): T[] {
  const safeLimit = Math.max(1, Math.floor(Number(limit) || MAX_CACHED_READING_JOURNALS));
  const cloudById = new Map<string, T>();
  const orderedCloudIds: string[] = [];

  for (const item of cloudEntries || []) {
    const id = normalizeId(item?.id);
    if (!id || deletedIds?.has(id)) continue;
    if (!cloudById.has(id)) orderedCloudIds.push(id);
    cloudById.set(id, item);
  }

  const localOnly: T[] = [];
  const seenLocalOnlyIds = new Set<string>();
  for (const item of localEntries || []) {
    const id = normalizeId(item?.id);
    if (!id || deletedIds?.has(id) || cloudById.has(id) || seenLocalOnlyIds.has(id)) continue;
    seenLocalOnlyIds.add(id);
    localOnly.push(item);
  }

  const merged: T[] = [...localOnly];
  for (const id of orderedCloudIds) {
    const item = cloudById.get(id);
    if (item) merged.push(item);
  }

  return merged.slice(0, safeLimit);
}

export function mergeCloudJournalSnapshots<T extends { id?: string }>(
  snapshots: Array<T[] | null | undefined>,
  limit: number = MAX_CACHED_READING_JOURNALS
): T[] {
  const safeLimit = Math.max(1, Math.floor(Number(limit) || MAX_CACHED_READING_JOURNALS));
  const seenIds = new Set<string>();
  const merged: T[] = [];

  for (const list of snapshots || []) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const id = normalizeId(item?.id);
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      merged.push(item);
    }
  }

  return merged.slice(0, safeLimit);
}

export function upsertPendingJournalQueue(
  queue: PendingJournalQueueItem[],
  id: string,
  payload: Record<string, unknown>,
  now: number = Date.now()
): PendingJournalQueueItem[] {
  const cleanId = normalizeId(id);
  if (!cleanId) return Array.isArray(queue) ? queue.slice(0, MAX_PENDING_READING_JOURNALS) : [];
  const nextItem: PendingJournalQueueItem = {
    id: cleanId,
    payload: { ...payload, id: cleanId },
    queuedAt: Number.isFinite(now) && now > 0 ? now : Date.now(),
  };
  const rest = (Array.isArray(queue) ? queue : []).filter(
    (item) => item && normalizeId(item.id) !== cleanId
  );
  return [nextItem, ...rest].slice(0, MAX_PENDING_READING_JOURNALS);
}

export function removePendingJournalQueueItem(
  queue: PendingJournalQueueItem[],
  id: string
): PendingJournalQueueItem[] {
  const cleanId = normalizeId(id);
  if (!cleanId || !Array.isArray(queue)) return [];
  return queue.filter((item) => item && normalizeId(item.id) !== cleanId);
}

export async function drainPendingJournalQueue(deps: {
  readQueue: () => PendingJournalQueueItem[];
  writeQueue: (items: PendingJournalQueueItem[]) => void;
  send: (payload: Record<string, unknown>) => Promise<unknown>;
}): Promise<{ flushed: number; remaining: number }> {
  const snapshot = (deps.readQueue() || []).filter(
    (item) => item && normalizeId(item.id) && item.payload && typeof item.payload === "object"
  );
  if (snapshot.length === 0) {
    return { flushed: 0, remaining: 0 };
  }

  let flushed = 0;
  for (const item of snapshot) {
    try {
      await deps.send(item.payload);
      flushed++;
      const latestQueue = deps.readQueue() || [];
      const nextQueue = latestQueue.filter(
        (cur) =>
          cur &&
          !(normalizeId(cur.id) === normalizeId(item.id) && cur.queuedAt === item.queuedAt)
      );
      deps.writeQueue(nextQueue);
    } catch {
      // Keep item in queue for next retry and continue draining remaining items
    }
  }

  const remaining = (deps.readQueue() || []).filter(
    (item) => item && normalizeId(item.id) && item.payload && typeof item.payload === "object"
  ).length;
  return { flushed, remaining };
}

export function canonicalJournalId(id?: unknown): string {
  const clean = normalizeId(id);
  if (!clean) return "";
  return clean.startsWith("rj_") ? clean.slice(3).trim() : clean;
}

export function isLegacySampleJournalId(id?: unknown): boolean {
  const canonical = canonicalJournalId(id);
  if (!canonical) return false;
  return (
    canonical === "j-1" ||
    canonical === "j-2" ||
    canonical === "j-3" ||
    canonical.startsWith("sample-")
  );
}

interface DeduplicableJournal {
  id?: string;
  userId?: string;
  userEmail?: string;
  bookTitle?: string;
  title?: string;
  content?: string;
  dateKey?: string;
  createdAt?: number;
  updatedAt?: number;
  adminRead?: boolean;
  adminNote?: string;
}

function journalRecordRichness<T extends DeduplicableJournal>(item: T): number {
  let score = 0;
  if (typeof item.adminNote === "string" && item.adminNote.trim()) score += 1000;
  if (item.adminRead) score += 100;
  if (normalizeId(item.id).startsWith("rj_")) score += 10;
  return score;
}

function pickPreferredJournal<T extends DeduplicableJournal>(a: T, b: T): T {
  const scoreA = journalRecordRichness(a);
  const scoreB = journalRecordRichness(b);
  if (scoreA !== scoreB) {
    return scoreB > scoreA ? b : a;
  }
  const timeA = Number(a.updatedAt || a.createdAt || 0) || 0;
  const timeB = Number(b.updatedAt || b.createdAt || 0) || 0;
  return timeB >= timeA ? b : a;
}

function normText(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase().replace(/\s+/g, " ") : "";
}

export function deduplicateReadingJournals<T extends DeduplicableJournal>(items: T[]): T[] {
  const byCanonical = new Map<string, T>();
  for (const item of items || []) {
    const rawId = normalizeId(item?.id);
    if (!rawId || isLegacySampleJournalId(rawId)) continue;
    const canonId = canonicalJournalId(rawId) || rawId;
    const existing = byCanonical.get(canonId);
    byCanonical.set(canonId, existing ? pickPreferredJournal(existing, item) : item);
  }

  const byContentSig = new Map<string, T>();
  const finalList: T[] = [];
  for (const item of byCanonical.values()) {
    const owner = normText(item.userEmail) || normText(item.userId);
    const dateKey = normText(item.dateKey);
    const book = normText(item.bookTitle);
    const content = normText(item.content);
    if (owner && dateKey && book && content) {
      const sig = `${owner}|${dateKey}|${book}|${normText(item.title)}|${content}`;
      const prev = byContentSig.get(sig);
      if (prev) {
        const chosen = pickPreferredJournal(prev, item);
        const idx = finalList.indexOf(prev);
        if (idx !== -1) finalList[idx] = chosen;
        byContentSig.set(sig, chosen);
        continue;
      }
      byContentSig.set(sig, item);
    }
    finalList.push(item);
  }

  return finalList.sort(
    (a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)
  );
}

export function computeUnifiedJournalStats(
  cloudJournals: Array<{ id?: string; bookTitle?: string; readingMinutes?: number }>,
  localEntries: Array<{ id?: string; bookTitle?: string; readingMinutes?: number }>
): { totalSessions: number; uniqueBooksCount: number; totalMinutesLogged: number } {
  const byCanon = new Map<string, { bookTitle: string; readingMinutes: number }>();

  const ingest = (list: Array<{ id?: string; bookTitle?: string; readingMinutes?: number }>) => {
    for (const item of list || []) {
      const rawId = normalizeId(item?.id);
      if (!rawId || isLegacySampleJournalId(rawId)) continue;
      const canonId = canonicalJournalId(rawId) || rawId;
      const mins = Math.max(0, Math.round(Number(item?.readingMinutes) || 0));
      const book = typeof item?.bookTitle === "string" ? item.bookTitle.trim() : "";
      const prev = byCanon.get(canonId);
      if (!prev) {
        byCanon.set(canonId, { bookTitle: book, readingMinutes: mins });
      } else {
        byCanon.set(canonId, {
          bookTitle: prev.bookTitle || book,
          readingMinutes: Math.max(prev.readingMinutes, mins),
        });
      }
    }
  };

  ingest(localEntries);
  ingest(cloudJournals);

  const uniqueBooks = new Set<string>();
  let totalMinutesLogged = 0;
  for (const rec of byCanon.values()) {
    const cleanBook = normText(rec.bookTitle);
    if (cleanBook) uniqueBooks.add(cleanBook);
    totalMinutesLogged += rec.readingMinutes;
  }

  return {
    totalSessions: byCanon.size,
    uniqueBooksCount: uniqueBooks.size,
    totalMinutesLogged,
  };
}

export interface GroupableJournal {
  id: string;
  userId?: string;
  userName?: string;
  userEmail?: string;
  userClass?: string;
  cccdNumber?: string;
  bookTitle?: string;
  dateKey?: string;
  createdAt?: number;
  adminRead?: boolean;
  adminNote?: string;
}

export interface ReaderJournalGroup<T extends GroupableJournal> {
  readerKey: string;
  userName: string;
  userEmail: string;
  userClass: string;
  userIds: string[];
  bookTitles: string[];
  totalCount: number;
  unreadCount: number;
  readCount: number;
  repliedCount: number;
  latestDateKey: string;
  latestCreatedAt: number;
  journals: T[];
}

function normalizeEmailForGroup(email: unknown): string {
  const clean = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!clean || !clean.includes("@") || clean.endsWith("@readplus.local")) return "";
  return clean;
}

function extractCccdForGroup(cccd: unknown, userId: unknown): string {
  const cleanDirect = typeof cccd === "string" ? cccd.replace(/\D+/g, "").trim() : "";
  if (cleanDirect && cleanDirect.length >= 6 && !/^0+$/.test(cleanDirect)) {
    return cleanDirect;
  }
  const uid = typeof userId === "string" ? userId.trim() : "";
  const match = uid.match(/^khkt-cccd-(\d{6,})$/);
  if (match && !/^0+$/.test(match[1])) {
    return match[1];
  }
  return "";
}

function isPlaceholderReaderName(name: string): boolean {
  const lower = normText(name);
  return (
    !lower ||
    lower === "độc giả read+" ||
    lower === "doc gia read+" ||
    lower === "học sinh read+" ||
    lower === "hoc sinh read+"
  );
}

export function groupJournalsByReader<T extends GroupableJournal>(
  journals: T[]
): ReaderJournalGroup<T>[] {
  const items = (journals || []).filter((j) => j && normalizeId(j.id));
  const n = items.length;
  if (n === 0) return [];

  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => {
    let root = x;
    while (parent[root] !== root) root = parent[root];
    while (parent[x] !== root) {
      const next = parent[x];
      parent[x] = root;
      x = next;
    }
    return root;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const byEmail = new Map<string, number>();
  const byCccd = new Map<string, number>();
  const byUid = new Map<string, number>();

  const meta = items.map((item) => {
    const email = normalizeEmailForGroup(item.userEmail);
    const cccd = extractCccdForGroup(item.cccdNumber, item.userId);
    const rawUid = normalizeId(item.userId);
    const uid =
      rawUid && rawUid !== "guest" && rawUid !== "guest_reader" ? rawUid : "";
    const name = typeof item.userName === "string" ? item.userName.trim() : "";
    const normName = isPlaceholderReaderName(name) ? "" : normText(name);
    const normClass = normText(item.userClass);
    return { email, cccd, uid, name, normName, normClass };
  });

  // 1. Merge transitively on email, CCCD, and userId
  for (let i = 0; i < n; i++) {
    const m = meta[i];
    if (m.email) {
      const prev = byEmail.get(m.email);
      if (prev !== undefined) union(prev, i);
      else byEmail.set(m.email, i);
    }
    if (m.cccd) {
      const prev = byCccd.get(m.cccd);
      if (prev !== undefined) union(prev, i);
      else byCccd.set(m.cccd, i);
    }
    if (m.uid) {
      const prev = byUid.get(m.uid);
      if (prev !== undefined) union(prev, i);
      else byUid.set(m.uid, i);
    }
  }

  // 2. Merge by exact (name, class) or fallback name-only when identities do not conflict
  const collectRootInfo = () => {
    const emailsByRoot = new Map<number, Set<string>>();
    const cccdsByRoot = new Map<number, Set<string>>();
    const uidsByRoot = new Map<number, Set<string>>();
    for (let i = 0; i < n; i++) {
      const r = find(i);
      const m = meta[i];
      if (!emailsByRoot.has(r)) emailsByRoot.set(r, new Set());
      if (!cccdsByRoot.has(r)) cccdsByRoot.set(r, new Set());
      if (!uidsByRoot.has(r)) uidsByRoot.set(r, new Set());
      if (m.email) emailsByRoot.get(r)!.add(m.email);
      if (m.cccd) cccdsByRoot.get(r)!.add(m.cccd);
      if (m.uid) uidsByRoot.get(r)!.add(m.uid);
    }
    return { emailsByRoot, cccdsByRoot, uidsByRoot };
  };

  const setsConflict = (a: Set<string>, b: Set<string>): boolean => {
    if (a.size === 0 || b.size === 0) return false;
    for (const val of a) {
      if (b.has(val)) return false;
    }
    return true;
  };

  const { emailsByRoot, cccdsByRoot, uidsByRoot } = collectRootInfo();
  const byNameClass = new Map<string, number[]>();
  const byNameFallback = new Map<string, number[]>();

  for (let i = 0; i < n; i++) {
    const m = meta[i];
    if (m.normName && m.normClass) {
      const key = `${m.normName}|${m.normClass}`;
      const list = byNameClass.get(key) || [];
      list.push(i);
      byNameClass.set(key, list);
    } else if (m.normName && !m.email && !m.cccd && !m.uid) {
      const list = byNameFallback.get(m.normName) || [];
      list.push(i);
      byNameFallback.set(m.normName, list);
    }
  }

  for (const indices of byNameClass.values()) {
    const anchor = indices[0];
    for (let k = 1; k < indices.length; k++) {
      const rA = find(anchor);
      const rB = find(indices[k]);
      if (rA === rB) continue;
      if (
        !setsConflict(emailsByRoot.get(rA)!, emailsByRoot.get(rB)!) &&
        !setsConflict(cccdsByRoot.get(rA)!, cccdsByRoot.get(rB)!)
      ) {
        union(rA, rB);
      }
    }
  }

  for (const indices of byNameFallback.values()) {
    const anchor = indices[0];
    for (let k = 1; k < indices.length; k++) {
      const rA = find(anchor);
      const rB = find(indices[k]);
      if (rA === rB) continue;
      if (
        emailsByRoot.get(rA)!.size === 0 &&
        emailsByRoot.get(rB)!.size === 0 &&
        cccdsByRoot.get(rA)!.size === 0 &&
        cccdsByRoot.get(rB)!.size === 0 &&
        uidsByRoot.get(rA)!.size === 0 &&
        uidsByRoot.get(rB)!.size === 0
      ) {
        union(rA, rB);
      }
    }
  }

  const buckets = new Map<number, number[]>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    const arr = buckets.get(r) || [];
    arr.push(i);
    buckets.set(r, arr);
  }

  const groups: ReaderJournalGroup<T>[] = [];
  for (const indices of buckets.values()) {
    const groupItems = indices
      .map((i) => items[i])
      .sort((a, b) => {
        const dA = typeof a.dateKey === "string" ? a.dateKey : "";
        const dB = typeof b.dateKey === "string" ? b.dateKey : "";
        if (dA !== dB) return dB.localeCompare(dA);
        return Number(b.createdAt || 0) - Number(a.createdAt || 0);
      });

    let bestName = "";
    let bestEmail = "";
    let bestClass = "";
    let bestCccd = "";
    const uidSet = new Set<string>();
    const bookSet = new Set<string>();
    const bookTitles: string[] = [];
    let unreadCount = 0;
    let repliedCount = 0;
    let latestDateKey = "";
    let latestCreatedAt = 0;

    for (const i of indices) {
      const item = items[i];
      const m = meta[i];
      if (!isPlaceholderReaderName(m.name) && m.name.length > bestName.length) {
        bestName = m.name;
      }
      if (!bestEmail && m.email) bestEmail = m.email;
      if (!bestClass && typeof item.userClass === "string" && item.userClass.trim()) {
        bestClass = item.userClass.trim();
      }
      if (!bestCccd && m.cccd) bestCccd = m.cccd;
      if (m.uid) uidSet.add(m.uid);

      const cleanBook = typeof item.bookTitle === "string" ? item.bookTitle.trim() : "";
      const normBook = normText(cleanBook);
      if (cleanBook && normBook && !bookSet.has(normBook)) {
        bookSet.add(normBook);
        bookTitles.push(cleanBook);
      }

      if (!item.adminRead) unreadCount++;
      if (typeof item.adminNote === "string" && item.adminNote.trim()) repliedCount++;
      const dKey = typeof item.dateKey === "string" ? item.dateKey.trim() : "";
      if (dKey && dKey > latestDateKey) latestDateKey = dKey;
      const ts = Number(item.createdAt || 0) || 0;
      if (ts > latestCreatedAt) latestCreatedAt = ts;
    }

    if (!bestName) {
      bestName = bestEmail || Array.from(uidSet)[0] || "Độc giả READ+";
    }
    const readerKey =
      bestEmail
        ? `email:${bestEmail}`
        : bestCccd
        ? `cccd:${bestCccd}`
        : uidSet.size > 0
        ? `uid:${Array.from(uidSet).sort()[0]}`
        : `name:${normText(bestName)}|${normText(bestClass)}`;

    groups.push({
      readerKey,
      userName: bestName,
      userEmail: bestEmail,
      userClass: bestClass,
      userIds: Array.from(uidSet),
      bookTitles,
      totalCount: groupItems.length,
      unreadCount,
      readCount: groupItems.length - unreadCount,
      repliedCount,
      latestDateKey,
      latestCreatedAt,
      journals: groupItems,
    });
  }

  return groups.sort((a, b) => {
    if (b.latestCreatedAt !== a.latestCreatedAt) {
      return b.latestCreatedAt - a.latestCreatedAt;
    }
    return b.latestDateKey.localeCompare(a.latestDateKey);
  });
}
