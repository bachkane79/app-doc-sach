import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "../src/db/index.ts";
import { upsertUserProfile, getUserByUid, upsertReadingSession, upsertReadingProgress, saveReadingCheckpoint, upsertPaperSession } from "../src/db/repository.ts";
import { readDocument, writeDocument, withDocumentTransaction } from "../src/db/documentStore.ts";

const uid = `readplus-test-${randomUUID()}`;
const sid = `${uid}-session`;
const day = "2026-11-27";
const credit = (minutes: number, id = sid) => upsertUserProfile(uid, {
  creditSessionId: id, sessionTotalMinutes: minutes, sessionTotalPages: minutes,
  deltaDateKey: day, lastReadDate: day, readingStreak: 12,
}, { isAdmin: false });

try {
  await Promise.all([credit(5), credit(5)]);
  assert.equal((await getUserByUid(uid))?.totalMinutes, 5);
  await Promise.all([credit(10), credit(7), credit(10), credit(5, `${sid}-other`)]);
  assert.equal((await getUserByUid(uid))?.totalMinutes, 15);
  await upsertReadingSession({ id: sid, uid, dateIso: day, minutes: 5, pagesRead: 5 });
  await credit(10);
  assert.equal((await getUserByUid(uid))?.totalMinutes, 15);
  await upsertReadingSession({ id: `${sid}-queued`, uid, dateIso: day, minutes: 3, pagesRead: 3 });
  await credit(3, `${sid}-queued`);
  assert.equal((await getUserByUid(uid))?.totalMinutes, 18);
  const profile = await getUserByUid(uid);
  assert.equal((profile?.dailyHistory as Record<string, number>)[day], 18);
  await Promise.all([5, 3, 5].map(minutes => saveReadingCheckpoint({
    id: `${sid}-checkpoint`, uid, dateIso: day, minutes, pagesRead: minutes,
  })));
  assert.equal((await getUserByUid(uid))?.totalMinutes, 23);
  await saveReadingCheckpoint({ id: `${sid}-checkpoint`, uid, dateIso: day, minutes: 5, pagesRead: 5 });
  assert.equal((await getUserByUid(uid))?.totalMinutes, 23);
  await assert.rejects(saveReadingCheckpoint({ id: sid + "-invalid", uid, dateIso: "2026-02-30", minutes: 6 }));
  const secondDay = "2026-11-28";
  await saveReadingCheckpoint({ id: sid + "-checkpoint", uid, dateIso: secondDay, minutes: 6, pagesRead: 6 });
  const retried = await getUserByUid(uid);
  assert.equal(retried?.totalMinutes, 24);
  assert.equal((retried?.dailyHistory as Record<string, number>)[day], 24);
  assert.equal((retried?.dailyHistory as Record<string, number>)[secondDay], undefined);
  const paper = await upsertPaperSession({ id: `${sid}-paper`, uid, readingDate: day,
    durationSeconds: 119, durationMinutes: 99, verificationPassed: true });
  assert.equal(paper.durationMinutes, 1);
  const latePaper = await upsertPaperSession({ id: `${sid}-paper`, uid, readingDate: day,
    durationSeconds: 60, durationMinutes: 1, verificationPassed: true });
  assert.equal(latePaper.durationSeconds, 119);
  assert.equal(latePaper.durationMinutes, 1);
  await upsertUserProfile(uid, { readingStreak: 1, lastReadDate: day }, { isAdmin: false });
  assert.equal((await getUserByUid(uid))?.readingStreak, 12);
  await upsertReadingProgress(uid, "test-book", { currentPage: 10, lastReadAt: "2026-11-27T08:00:00Z" });
  const progress = await upsertReadingProgress(uid, "test-book", { currentPage: 5, lastReadAt: "2026-11-27T07:00:00Z" });
  assert.equal(progress.currentPage, 10);
  await writeDocument(uid, { count: 3 });
  assert.deepEqual(await readDocument(uid, {}), { count: 3 });
  await Promise.all([1, 2].map(() => withDocumentTransaction(async () => {
    const value = await readDocument(uid, { count: 0 });
    await writeDocument(uid, { count: value.count + 1 });
  })));
  assert.deepEqual(await readDocument(uid, {}), { count: 5 });
  await assert.rejects(withDocumentTransaction(async () => {
    await writeDocument(uid, { count: 999 });
    throw new Error("Test rollback");
  }));
  assert.deepEqual(await readDocument(uid, {}), { count: 5 });
  console.log("PASS: Neon transactions, concurrent/repeated credits, queued session recovery, stale streak/progress, document persistence.");
} catch (error) {
  console.error("Database integration test failed:", error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
} finally {
  // Delete only records created under this unique test account/key.
  await pool.query("delete from reading_progress where uid=$1", [uid]);
  await pool.query("delete from reading_sessions where uid=$1", [uid]);
  await pool.query("delete from paper_reading_sessions where uid=$1", [uid]);
  await pool.query("delete from users where uid=$1", [uid]);
  await pool.query("delete from app_documents where key=$1", [uid]);
  await pool.end();
}
