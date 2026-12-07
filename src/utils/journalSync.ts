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
