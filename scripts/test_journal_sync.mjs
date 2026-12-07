import assert from "node:assert/strict";
import {
  LEGACY_READING_JOURNALS_CACHE_KEY,
  MAX_PENDING_READING_JOURNALS,
  drainPendingJournalQueue,
  getScopedJournalCacheKey,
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
