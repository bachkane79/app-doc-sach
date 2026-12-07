import assert from "node:assert/strict";
import {
  LEGACY_READING_JOURNALS_CACHE_KEY,
  MAX_PENDING_READING_JOURNALS,
  canonicalJournalId,
  computeUnifiedJournalStats,
  deduplicateReadingJournals,
  drainPendingJournalQueue,
  getScopedJournalCacheKey,
  groupJournalsByReader,
  isLegacySampleJournalId,
  mergeCloudJournalSnapshots,
  mergeJournalEntries,
  removePendingJournalQueueItem,
  upsertPendingJournalQueue,
} from "../src/utils/journalSync.ts";

// 1. Scoped cache keys isolate students while preserving legacy fallback for guests.
assert.equal(getScopedJournalCacheKey("khkt-cccd-012345678901"), "readplus_reading_journals_v2_khkt-cccd-012345678901");
assert.equal(getScopedJournalCacheKey("user-abc"), "readplus_reading_journals_v2_user-abc");
assert.notEqual(getScopedJournalCacheKey("student-a"), getScopedJournalCacheKey("student-b"));
assert.equal(getScopedJournalCacheKey("guest"), LEGACY_READING_JOURNALS_CACHE_KEY);
assert.equal(getScopedJournalCacheKey("guest_reader"), LEGACY_READING_JOURNALS_CACHE_KEY);
assert.equal(getScopedJournalCacheKey(""), LEGACY_READING_JOURNALS_CACHE_KEY);

// 2. Cloud hydration with stale server snapshot preserves newly added local entries,
//    collapses duplicate IDs, respects deleted IDs, and enforces the limit cap.
const cloudList = [
  { id: "j-2", title: "Cloud entry 2" },
  { id: "j-1", title: "Cloud entry 1" },
  { id: "j-1", title: "Duplicate cloud entry 1" },
  { id: "j-deleted", title: "Should stay deleted" },
];
const localList = [
  { id: "j-3", title: "Unsynced local entry 3" },
  { id: "j-2", title: "Local stale 2" },
  { id: "j-deleted", title: "Local deleted copy" },
];
const deletedIds = new Set(["j-deleted"]);
const merged = mergeJournalEntries(cloudList, localList, deletedIds, 200);
assert.deepEqual(
  merged.map((x) => x.id),
  ["j-3", "j-2", "j-1"]
);
assert.equal(merged.find((x) => x.id === "j-2")?.title, "Cloud entry 2");
assert.equal(mergeJournalEntries(cloudList, localList, deletedIds, 2).length, 2);

// 3. Multi-doc snapshot merge combines entries across primary & secondary docs without duplicates.
const multiMerged = mergeCloudJournalSnapshots([
  [{ id: "j-2", title: "Primary" }, { id: "j-1", title: "Old" }],
  null,
  [{ id: "j-1", title: "Secondary dup" }, { id: "j-0", title: "Secondary unique" }],
]);
assert.deepEqual(
  multiMerged.map((x) => x.id),
  ["j-2", "j-1", "j-0"]
);

// 4. Pending queue upsert/remove, mid-flight edit preservation, failure tolerance, and 100-item cap.
let queue = upsertPendingJournalQueue([], "rj_1", { id: "rj_1", content: "v1" }, 1000);
queue = upsertPendingJournalQueue(queue, "rj_2", { id: "rj_2", content: "v1" }, 2000);
assert.deepEqual(queue.map((i) => i.id), ["rj_2", "rj_1"]);

let sentCount = 0;
const drainResult = await drainPendingJournalQueue({
  readQueue: () => queue,
  writeQueue: (next) => {
    queue = next;
  },
  send: async (payload) => {
    sentCount++;
    if (payload.id === "rj_2") {
      // Simulate user editing rj_2 again while initial sync is in flight.
      queue = upsertPendingJournalQueue(queue, "rj_2", { id: "rj_2", content: "v2" }, 3000);
      return;
    }
    throw new Error("network error");
  },
});
assert.equal(sentCount, 2);
assert.equal(drainResult.flushed, 1);
assert.equal(drainResult.remaining, 2);
assert.equal(queue.find((i) => i.id === "rj_2")?.payload.content, "v2");
assert.equal(queue.find((i) => i.id === "rj_1")?.payload.content, "v1");

queue = removePendingJournalQueueItem(queue, "rj_1");
assert.deepEqual(queue.map((i) => i.id), ["rj_2"]);

let bigQueue = [];
for (let i = 0; i < 120; i++) {
  bigQueue = upsertPendingJournalQueue(bigQueue, `rj_${i}`, { id: `rj_${i}` }, 5000 + i);
}
assert.equal(bigQueue.length, MAX_PENDING_READING_JOURNALS);
assert.equal(bigQueue[0].id, "rj_119");

console.log("PASS: journal merge, deleted tombstones, scoped cache keys, and offline queue invariants.");

// 5. Canonical IDs, sample entry filtering, deduplication, unified KPI stats, and transitive reader grouping.
assert.equal(canonicalJournalId("rj_j-123"), "j-123");
assert.equal(canonicalJournalId("j-123"), "j-123");
assert.equal(isLegacySampleJournalId("rj_j-1"), true);
assert.equal(isLegacySampleJournalId("sample-abc"), true);
assert.equal(isLegacySampleJournalId("rj_j-999"), false);

const rawMixedJournals = [
  {
    id: "j-1",
    userId: "u-1",
    userName: "Sample",
    bookTitle: "Sample Book",
    content: "Mock",
    dateKey: "2026-12-01",
    createdAt: 100,
  },
  {
    id: "j-100",
    userId: "u-1",
    userName: "An",
    userEmail: "an@school.vn",
    bookTitle: "Tắt Đèn",
    title: "Cảm nhận 1",
    content: "Rất hay",
    dateKey: "2026-12-05",
    createdAt: 1000,
    adminRead: false,
  },
  {
    id: "rj_j-100",
    userId: "u-1",
    userName: "An",
    userEmail: "an@school.vn",
    bookTitle: "Tắt Đèn",
    title: "Cảm nhận 1",
    content: "Rất hay",
    dateKey: "2026-12-05",
    createdAt: 1000,
    adminRead: true,
    adminNote: "Viết tốt",
  },
  {
    id: "rj_200",
    userId: "khkt-cccd-012345678901",
    userName: "Nguyễn Văn An",
    userEmail: "an@school.vn",
    userClass: "9A1",
    bookTitle: "Số Đỏ",
    title: "Cảm nhận 2",
    content: "Châm biếm sâu sắc",
    dateKey: "2026-12-06",
    createdAt: 2000,
    adminRead: false,
  },
  {
    id: "rj_300",
    userId: "u-other",
    userName: "Nguyễn Văn An",
    userEmail: "an.khac@school.vn",
    userClass: "9A2",
    bookTitle: "Lão Hạc",
    title: "Cảm nhận khác",
    content: "Xúc động",
    dateKey: "2026-12-07",
    createdAt: 3000,
    adminRead: false,
  },
];

const deduped = deduplicateReadingJournals(rawMixedJournals);
assert.equal(deduped.length, 3);
assert.equal(deduped.find((x) => canonicalJournalId(x.id) === "j-100")?.adminNote, "Viết tốt");

const stats = computeUnifiedJournalStats(
  [
    { id: "rj_j-100", bookTitle: "Tắt Đèn", readingMinutes: 0 },
    { id: "rj_200", bookTitle: "Số Đỏ", readingMinutes: 25 },
  ],
  [
    { id: "j-100", bookTitle: "Tắt Đèn", readingMinutes: 15 },
    { id: "j-400", bookTitle: "Dế Mèn Phiêu Lưu Ký", readingMinutes: 0 },
  ]
);
assert.deepEqual(stats, {
  totalSessions: 3,
  uniqueBooksCount: 3,
  totalMinutesLogged: 40,
});

const grouped = groupJournalsByReader(deduped);
assert.equal(grouped.length, 2);
const anGroup = grouped.find((g) => g.userEmail === "an@school.vn");
assert.ok(anGroup);
assert.equal(anGroup.totalCount, 2);
assert.equal(anGroup.unreadCount, 1);
assert.equal(anGroup.repliedCount, 1);
assert.deepEqual(anGroup.bookTitles, ["Số Đỏ", "Tắt Đèn"]);
console.log("PASS: journal deduplication, unified KPI stats, and transitive reader grouping.");
