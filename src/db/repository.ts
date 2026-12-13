import {
  completedReadingMinutes,
  MIN_STREAK_MINUTES_PER_DAY,
  minStreakMinutesForDate,
} from "../utils/activeReadingTime.ts";
import { isStreakUnbrokenAsOf, sessionStreakFloor } from "../utils/sessionStreak.ts";
import { canonicalJournalId, isLegacySampleJournalId } from "../utils/journalSync.ts";
import { resolveProfileStreak, sessionCreditDelta } from "./statsMerge.ts";
import { eq, or, desc, sql, inArray } from "drizzle-orm";
import { db } from "./index.ts";
import {
  users,
  readingSessions,
  paperReadingSessions,
  readingJournals,
  khktRegistrations,
  publishedBooks,
  readingProgress,
} from "./schema.ts";
import {
  upsertAdminBookDraft,
  upsertBookChapter,
  type ChapterScope,
} from "./bookCmsRepository.ts";

export interface ManualStreakBaseRecord {
  streak: number;
  baseDate: string;
  reason?: string;
  updatedAt: number;
}

function cleanStr(val: unknown, maxLen = 500): string {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

function cleanInt(val: unknown, min = 0, max = 10_000_000): number {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sanitizeDailyHistory(input: unknown): Record<string, number> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
    const mins = cleanInt(v, 0, 1440);
    if (mins > 0) result[k] = mins;
  }
  return result;
}

function sanitizeDateList(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const unique = new Set<string>();
  for (const item of input) {
    if (typeof item === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.trim())) {
      unique.add(item.trim());
    }
  }
  return Array.from(unique).sort();
}

function sanitizeManualStreakBase(input: unknown): ManualStreakBaseRecord | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const obj = input as Record<string, unknown>;
  const streak = cleanInt(obj.streak, 0, 3650);
  const baseDate = cleanStr(obj.baseDate ?? obj.anchorDate, 20);
  if (streak <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(baseDate)) return null;
  const rawReason = typeof obj.reason === "string" ? obj.reason : typeof obj.note === "string" ? obj.note : "";
  const parsedTs =
    typeof obj.updatedAt === "number" && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
      ? Math.round(obj.updatedAt)
      : typeof obj.updatedAt === "string" && Number.isFinite(Date.parse(obj.updatedAt))
      ? Date.parse(obj.updatedAt)
      : Date.now();
  return {
    streak,
    baseDate,
    ...(rawReason.trim() ? { reason: cleanStr(rawReason, 300) } : {}),
    updatedAt: parsedTs,
  };
}

function mergeDailyHistoryMax(
  base: Record<string, number>,
  incoming: Record<string, number>
): Record<string, number> {
  const merged: Record<string, number> = { ...base };
  for (const [k, v] of Object.entries(incoming)) {
    merged[k] = Math.max(merged[k] || 0, v);
  }
  return merged;
}

export function serializeUserRow(row: typeof users.$inferSelect): Record<string, unknown> {
  const raw = (row.rawPayload && typeof row.rawPayload === "object" ? row.rawPayload : {}) as Record<
    string,
    unknown
  >;
  const { readingStatsJson: _staleReadingStatsJson, ...safeRaw } = raw;
  const dailyHistory =
    row.dailyHistory && Object.keys(row.dailyHistory).length > 0
      ? row.dailyHistory
      : sanitizeDailyHistory((row.readingStats as Record<string, unknown> | null)?.dailyHistory);

  const existingReadingStats =
    row.readingStats && typeof row.readingStats === "object"
      ? { ...(row.readingStats as Record<string, unknown>) }
      : {};
  if (!row.manualStreakBase) {
    delete existingReadingStats.manualStreakBase;
  }
  if (!row.adminOverride) {
    delete existingReadingStats.adminOverride;
  }
  if (!row.bridgedOutageDates || row.bridgedOutageDates.length === 0) {
    delete existingReadingStats.bridgedOutageDates;
  }

  const readingStats: Record<string, unknown> = {
    ...existingReadingStats,
    totalMinutes: row.totalMinutes,
    totalMinutesRead: row.totalMinutes,
    totalPages: row.totalPages,
    totalPagesRead: row.totalPages,
    readingStreak: row.readingStreak,
    currentStreak: row.readingStreak,
    streak: row.readingStreak,
    longestStreak: row.longestStreak,
    lastReadDate: row.lastReadDate || "",
    dailyHistory,
    ...(row.manualStreakBase ? { manualStreakBase: row.manualStreakBase } : {}),
    ...(row.adminOverride ? { adminOverride: row.adminOverride } : {}),
    ...(row.bridgedOutageDates && row.bridgedOutageDates.length > 0
      ? { bridgedOutageDates: row.bridgedOutageDates }
      : {}),
    ...(row.deviceRescueMeta ? { deviceRescueMeta: row.deviceRescueMeta } : {}),
  };

  return {
    ...safeRaw,
    id: row.uid,
    uid: row.uid,
    name: row.name || (safeRaw.name as string) || "",
    displayName: row.name || (safeRaw.displayName as string) || "",
    email: row.email || (safeRaw.email as string) || "",
    cccdNumber: row.cccdNumber || (safeRaw.cccdNumber as string) || "",
    className: row.className || (safeRaw.className as string) || "",
    school: row.school || (safeRaw.school as string) || "",
    role: row.role || "reader",
    totalMinutes: row.totalMinutes,
    totalPages: row.totalPages,
    readingStreak: row.readingStreak,
    longestStreak: row.longestStreak,
    lastReadDate: row.lastReadDate || "",
    dailyHistory,
    manualStreakBase: row.manualStreakBase ?? null,
    adminOverride: row.adminOverride ?? null,
    bridgedOutageDates: row.bridgedOutageDates ?? [],
    deviceRescueMeta: row.deviceRescueMeta ?? null,
    readingStats,
    readingStatsJson: JSON.stringify(readingStats),
    mergedIntoUid: row.mergedIntoUid || "",
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeReadingSessionRow(
  row: typeof readingSessions.$inferSelect
): Record<string, unknown> {
  const raw = (row.rawPayload && typeof row.rawPayload === "object" ? row.rawPayload : {}) as Record<
    string,
    unknown
  >;
  return {
    ...raw,
    id: row.id,
    uid: row.uid,
    userId: row.uid,
    userName: row.userName || "",
    userEmail: row.userEmail || "",
    cccdNumber: row.cccdNumber || "",
    studentClass: row.studentClass || "",
    dateIso: row.dateIso,
    timestamp: row.timestampMs,
    bookId: row.bookId || "",
    bookTitle: row.bookTitle || "",
    author: row.author || "",
    minutes: row.minutes,
    pagesRead: row.pagesRead,
    source: row.source || "ebook",
    reassignedByAdmin: row.reassignedByAdmin,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializePaperSessionRow(
  row: typeof paperReadingSessions.$inferSelect
): Record<string, unknown> {
  const raw = (row.rawPayload && typeof row.rawPayload === "object" ? row.rawPayload : {}) as Record<
    string,
    unknown
  >;
  return {
    ...raw,
    id: row.id,
    uid: row.uid,
    studentName: row.studentName || "",
    studentEmail: row.studentEmail || "",
    studentClass: row.studentClass || "",
    cccdNumber: row.cccdNumber || "",
    bookId: row.bookId || "",
    bookTitle: row.bookTitle || "",
    author: row.author || "",
    readingDate: row.readingDate,
    durationSeconds: row.durationSeconds,
    durationMinutes: row.durationMinutes,
    pagesReadCount: row.pagesReadCount,
    verificationScore: row.verificationScore,
    verificationPassed: row.verificationPassed,
    pageSnapshotDataUrl: row.pageSnapshotDataUrl || "",
    reassignedByAdmin: row.reassignedByAdmin,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeJournalRow(
  row: typeof readingJournals.$inferSelect
): Record<string, unknown> {
  const raw = (row.rawPayload && typeof row.rawPayload === "object" ? row.rawPayload : {}) as Record<
    string,
    unknown
  >;
  return {
    ...raw,
    id: row.id,
    userId: row.userId,
    uid: row.userId,
    userName: row.userName || "",
    userEmail: row.userEmail || "",
    userClass: row.userClass || "",
    cccdNumber: row.cccdNumber || "",
    dateKey: row.dateKey,
    bookTitle: row.bookTitle || "",
    title: row.title || "",
    content: row.content,
    mood: row.mood || "",
    favoriteQuote: row.favoriteQuote || "",
    adminRead: row.adminRead,
    adminNote: row.adminNote || "",
    reassignedByAdmin: row.reassignedByAdmin,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeRegistrationRow(
  row: typeof khktRegistrations.$inferSelect
): Record<string, unknown> {
  const raw = (row.rawPayload && typeof row.rawPayload === "object" ? row.rawPayload : {}) as Record<
    string,
    unknown
  >;
  return {
    ...raw,
    id: row.id,
    uid: row.uid || "",
    studentName: row.studentName,
    className: row.className || "",
    cccdNumber: row.cccdNumber || "",
    schoolCode: row.schoolCode || "",
    email: row.email || "",
    status: row.status || "approved",
    readingGoalMinutes: row.readingGoalMinutes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializePublishedBookRow(
  row: typeof publishedBooks.$inferSelect
): Record<string, unknown> {
  const raw = (row.rawPayload && typeof row.rawPayload === "object" ? row.rawPayload : {}) as Record<
    string,
    unknown
  >;
  return {
    ...raw,
    id: row.id,
    title: row.title,
    author: row.author || "",
    category: row.category || "",
    coverUrl: row.coverUrl || "",
    fileType: row.fileType || "text",
    isPublic: row.isPublic,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeReadingProgressRow(
  row: typeof readingProgress.$inferSelect
): Record<string, unknown> {
  const raw = (row.rawPayload && typeof row.rawPayload === "object" ? row.rawPayload : {}) as Record<
    string,
    unknown
  >;
  return {
    ...raw,
    id: row.id,
    uid: row.uid,
    bookId: row.bookId,
    bookTitle: row.bookTitle || "",
    currentPage: row.currentPage,
    totalPages: row.totalPages,
    progressPercentage: row.progressPercentage,
    minutesRead: row.minutesRead,
    lastReadAt: row.lastReadAt || "",
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getUserByUid(uid: string): Promise<Record<string, unknown> | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ? serializeUserRow(rows[0]) : null;
  } catch (error) {
    throw new Error("Không thể tải thông tin người dùng.", { cause: error });
  }
}

export async function lookupUsers(params: {
  uid?: string;
  uids?: string[];
  email?: string;
  cccdNumber?: string;
  cccdNumbers?: string[];
}): Promise<Record<string, unknown>[]> {
  try {
    const conditions = [];
    const uid = cleanStr(params.uid, 160);
    const uidList = Array.from(
      new Set(
        [
          ...(uid ? [uid] : []),
          ...(Array.isArray(params.uids)
            ? params.uids.map((item) => cleanStr(item, 160)).filter(Boolean)
            : []),
        ].filter(Boolean)
      )
    );
    const email = cleanStr(params.email, 200).toLowerCase();
    const cccd = cleanStr(params.cccdNumber, 40).replace(/\D/g, "");
    const cccdList = Array.from(
      new Set(
        [
          ...(cccd ? [cccd] : []),
          ...(Array.isArray(params.cccdNumbers)
            ? params.cccdNumbers
                .map((item) => cleanStr(item, 40).replace(/\D/g, ""))
                .filter(Boolean)
            : []),
        ].filter(Boolean)
      )
    );

    if (uidList.length === 1) {
      conditions.push(eq(users.uid, uidList[0]));
    } else if (uidList.length > 1) {
      conditions.push(inArray(users.uid, uidList));
    }
    if (email) conditions.push(sql`lower(${users.email}) = lower(${email})`);
    if (cccdList.length === 1) {
      conditions.push(eq(users.cccdNumber, cccdList[0]));
    } else if (cccdList.length > 1) {
      conditions.push(inArray(users.cccdNumber, cccdList));
    }

    if (conditions.length === 0) return [];
    const rows = await db
      .select()
      .from(users)
      .where(conditions.length === 1 ? conditions[0] : or(...conditions))
      .limit(20);
    return rows.map(serializeUserRow);
  } catch (error) {
    throw new Error("Không thể tra cứu hồ sơ người dùng.", { cause: error });
  }
}

export async function upsertUserProfile(
  uid: string,
  payload: Record<string, unknown>,
  options: { isAdmin: boolean }
): Promise<Record<string, unknown>> {
  try {
    return await db.transaction(async (tx) => {
      const creditSessionId = cleanStr(payload.creditSessionId, 160);
      if (creditSessionId) {
        await tx.execute(sql `select pg_advisory_xact_lock(hashtextextended(${"readplus:session:" + creditSessionId}, 0))`);
      }
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`readplus:user:${uid}`}, 0))`);
      const existingRows = await tx.select().from(users).where(eq(users.uid, uid)).limit(1);
      const existing = existingRows[0];

      let incomingStats: Record<string, unknown> =
        payload.readingStats && typeof payload.readingStats === "object" && !Array.isArray(payload.readingStats)
          ? (payload.readingStats as Record<string, unknown>)
          : {};
      if (Object.keys(incomingStats).length === 0 && typeof payload.readingStatsJson === "string") {
        try {
          const parsedStats = JSON.parse(payload.readingStatsJson);
          if (parsedStats && typeof parsedStats === "object" && !Array.isArray(parsedStats)) {
            incomingStats = parsedStats as Record<string, unknown>;
          }
        } catch {
          // Ignore malformed incomingStats JSON
        }
      }

      const incomingDaily = sanitizeDailyHistory(
        payload.dailyHistory ?? incomingStats.dailyHistory
      );
      const existingDaily = sanitizeDailyHistory(existing?.dailyHistory);
      const replaceDaily = Boolean(options.isAdmin && payload.replaceDailyHistory === true);
      let mergedDaily = replaceDaily
        ? incomingDaily
        : mergeDailyHistoryMax(existingDaily, incomingDaily);

      // The server persists cumulative credit per session in the existing session
      // row, in the same transaction as the profile increment. Retries after a
      // lost response/reload cannot apply the same contribution a second time.
      let deltaDateKey = cleanStr(payload.deltaDateKey, 20);
      const hasSessionCredit = Boolean(creditSessionId &&
        Number.isFinite(Number(payload.sessionTotalMinutes)) &&
        /^\d{4}-\d{2}-\d{2}$/.test(deltaDateKey));
      const creditSession = hasSessionCredit
        ? (await tx.select().from(readingSessions).where(eq(readingSessions.id, creditSessionId)).limit(1))[0]
        : undefined;
      if (creditSession && creditSession.uid !== uid) {
        throw new Error("Mã phiên đọc đã thuộc tài khoản khác.");
      }
      if (creditSession?.dateIso) deltaDateKey = creditSession.dateIso;
      const credit = hasSessionCredit ? sessionCreditDelta({
        minutes: cleanInt(payload.sessionTotalMinutes, 0, 720),
        pages: cleanInt(payload.sessionTotalPages, 0, 2000),
        stored: creditSession?.rawPayload?._profileCredit,
        legacyMinutes: creditSession?.minutes ?? 0,
        legacyPages: creditSession?.pagesRead ?? 0,
      }) : null;
      const deltaMinutes = credit ? credit.deltaMinutes : cleanInt(payload.deltaMinutes, 0, 720);
      const deltaPages = credit ? credit.deltaPages : cleanInt(payload.deltaPages, 0, 2000);
      if (deltaMinutes > 0 && /^\d{4}-\d{2}-\d{2}$/.test(deltaDateKey)) {
        mergedDaily = {
          ...mergedDaily,
          [deltaDateKey]: Math.min(1440, (mergedDaily[deltaDateKey] || 0) + deltaMinutes),
        };
      }

      const dailySum = Object.values(mergedDaily).reduce((acc, v) => acc + v, 0);
      const incomingTotalMins = cleanInt(
        payload.totalMinutes ?? incomingStats.totalMinutes,
        0,
        10_000_000
      );
      const prevTotalMins = existing?.totalMinutes ?? 0;
      const nextTotalMinutes = options.isAdmin && payload.forceExactStats
        ? incomingTotalMins
        : Math.max(prevTotalMins + deltaMinutes, incomingTotalMins, dailySum);

      const incomingTotalPages = cleanInt(
        payload.totalPages ??
          payload.totalPagesRead ??
          incomingStats.totalPages ??
          incomingStats.totalPagesRead,
        0,
        10_000_000
      );
      const prevTotalPages = existing?.totalPages ?? 0;
      const nextTotalPages = options.isAdmin && payload.forceExactStats
        ? incomingTotalPages
        : Math.max(prevTotalPages + deltaPages, incomingTotalPages);

      const existingBridged = sanitizeDateList(existing?.bridgedOutageDates);
      const incomingBridged = sanitizeDateList(
        payload.bridgedOutageDates ?? incomingStats.bridgedOutageDates
      );
      const nextBridged =
        options.isAdmin && payload.bridgedOutageDates !== undefined
          ? incomingBridged
          : Array.from(new Set([...existingBridged, ...incomingBridged])).sort();

      const incomingStreak = cleanInt(
        payload.readingStreak ??
          payload.currentStreak ??
          payload.streak ??
          incomingStats.readingStreak ??
          incomingStats.currentStreak ??
          incomingStats.streak,
        0,
        3650
      );
      const incomingLongest = cleanInt(
        payload.longestStreak ?? incomingStats.longestStreak,
        0,
        3650
      );
      const incomingLastRead = cleanStr(
        payload.lastReadDate ?? incomingStats.lastReadDate,
        20
      );
      const hasIncomingStreak = [
        payload.readingStreak, payload.currentStreak, payload.streak,
        incomingStats.readingStreak, incomingStats.currentStreak, incomingStats.streak,
      ].some((value) => value !== undefined && value !== null);
      const existingLastRead = existing?.lastReadDate || "";
      const existingManualBase = sanitizeManualStreakBase(existing?.manualStreakBase);
      const existingAnchorDate =
        [existingLastRead, existingManualBase?.baseDate || ""]
          .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
          .sort()
          .pop() || "";
      const hasValidDeltaDate = /^\d{4}-\d{2}-\d{2}$/.test(deltaDateKey);
      const bridgedSetForProfile = new Set(nextBridged);
      const isExistingStreakUnbroken =
        !hasValidDeltaDate ||
        !existingAnchorDate ||
        isStreakUnbrokenAsOf(existingAnchorDate, deltaDateKey, bridgedSetForProfile);
      const basePrevStreak = Math.max(
        existing?.readingStreak ?? 0,
        existingManualBase && (!hasValidDeltaDate || existingManualBase.baseDate <= deltaDateKey)
          ? existingManualBase.streak
          : 0
      );
      const effectivePreviousStreak = isExistingStreakUnbroken ? basePrevStreak : 0;
      const effectivePreviousDate = isExistingStreakUnbroken ? existingAnchorDate : "";

      const deltaStreakFloor =
        hasValidDeltaDate && !(existingAnchorDate && deltaDateKey < existingAnchorDate)
          ? sessionStreakFloor(
              effectivePreviousStreak,
              effectivePreviousDate,
              deltaDateKey,
              deltaDateKey,
              mergedDaily[deltaDateKey] || 0,
              bridgedSetForProfile
            )
          : 0;
      const canTrustIncomingStreak =
        hasIncomingStreak && (options.isAdmin || isExistingStreakUnbroken);
      const baseReadingStreak =
        canTrustIncomingStreak || (options.isAdmin && payload.forceExactStats)
          ? resolveProfileStreak({
              previous: effectivePreviousStreak,
              previousDate: effectivePreviousDate,
              incoming: incomingStreak,
              incomingDate: incomingLastRead,
              hasIncoming: canTrustIncomingStreak,
              forceExact: Boolean(options.isAdmin && payload.forceExactStats),
            })
          : hasValidDeltaDate
            ? existingAnchorDate && deltaDateKey < existingAnchorDate && isExistingStreakUnbroken
              ? basePrevStreak
              : deltaStreakFloor
            : existing?.readingStreak ?? 0;
      const nextReadingStreak =
        options.isAdmin && payload.forceExactStats
          ? baseReadingStreak
          : Math.max(baseReadingStreak, deltaStreakFloor);

      const nextLongestStreak =
        options.isAdmin && payload.forceExactStats
          ? Math.max(incomingLongest, nextReadingStreak)
          : Math.max(existing?.longestStreak ?? 0, incomingLongest, nextReadingStreak);

      // manualStreakBase: only Admin can explicitly overwrite/clear; students preserve existing lock
      let nextManualStreakBase = existing?.manualStreakBase ?? null;
      if (options.isAdmin && (payload.manualStreakBase !== undefined || incomingStats.manualStreakBase !== undefined)) {
        const rawBase =
          payload.manualStreakBase !== undefined
            ? payload.manualStreakBase
            : incomingStats.manualStreakBase;
        nextManualStreakBase = rawBase === null ? null : sanitizeManualStreakBase(rawBase);
      }

      // adminOverride: only Admin can set/clear
      let nextAdminOverride = existing?.adminOverride ?? null;
      if (options.isAdmin && payload.adminOverride !== undefined) {
        nextAdminOverride =
          payload.adminOverride && typeof payload.adminOverride === "object"
            ? (payload.adminOverride as Record<string, unknown>)
            : null;
      }

      const qualifiedHistoryDates = Object.keys(mergedDaily)
        .filter((d) => (Number(mergedDaily[d]) || 0) >= minStreakMinutesForDate(d))
        .sort();
      const latestQualifiedHistoryDate =
        qualifiedHistoryDates[qualifiedHistoryDates.length - 1] || "";
      const qualifiedDateForDelta =
        /^\d{4}-\d{2}-\d{2}$/.test(deltaDateKey) &&
        (mergedDaily[deltaDateKey] || 0) >= minStreakMinutesForDate(deltaDateKey)
          ? deltaDateKey
          : "";
      const candidateDates = [
        existingAnchorDate,
        hasIncomingStreak || options.isAdmin ? incomingLastRead : "",
        latestQualifiedHistoryDate,
        qualifiedDateForDelta,
      ].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
      const nextLastReadDate =
        options.isAdmin && payload.forceExactStats
          ? incomingLastRead ||
            (nextReadingStreak > 0
              ? nextManualStreakBase?.baseDate || latestQualifiedHistoryDate
              : latestQualifiedHistoryDate)
          : candidateDates.sort().pop() || "";

      // role: non-admin can NEVER elevate to admin
      let nextRole = existing?.role || "reader";
      if (options.isAdmin && typeof payload.role === "string" && payload.role.trim()) {
        nextRole = cleanStr(payload.role, 32);
      }

      const nextDeviceRescueMeta =
        payload.deviceRescueMeta && typeof payload.deviceRescueMeta === "object"
          ? (payload.deviceRescueMeta as Record<string, unknown>)
          : incomingStats.deviceRescueMeta && typeof incomingStats.deviceRescueMeta === "object"
          ? (incomingStats.deviceRescueMeta as Record<string, unknown>)
          : existing?.deviceRescueMeta ?? null;

      const nextMergedIntoUid =
        options.isAdmin && typeof payload.mergedIntoUid === "string"
          ? cleanStr(payload.mergedIntoUid, 160)
          : existing?.mergedIntoUid || "";

      const nextName =
        cleanStr(payload.name ?? payload.displayName, 200) || existing?.name || "";
      const nextEmail =
        cleanStr(payload.email, 200).toLowerCase() || existing?.email || "";
      const nextCccd =
        cleanStr(payload.cccdNumber, 40).replace(/\D/g, "") || existing?.cccdNumber || "";
      const nextClass =
        cleanStr(payload.className ?? payload.studentClass, 100) || existing?.className || "";
      const nextSchool = cleanStr(payload.school, 200) || existing?.school || "";

      const prevRaw =
        existing?.rawPayload && typeof existing.rawPayload === "object"
          ? existing.rawPayload
          : {};
      const safePayloadCopy: Record<string, unknown> = { ...prevRaw, ...payload };
      delete safePayloadCopy.role;
      delete safePayloadCopy.deltaMinutes;
      delete safePayloadCopy.deltaPages;
      delete safePayloadCopy.deltaDateKey;
      delete safePayloadCopy.creditSessionId;
      delete safePayloadCopy.sessionTotalMinutes;
      delete safePayloadCopy.sessionTotalPages;
      delete safePayloadCopy.forceExactStats;
      delete safePayloadCopy.replaceDailyHistory;
      delete safePayloadCopy.readingStatsJson;
      if (!options.isAdmin) {
        delete safePayloadCopy.adminOverride;
        delete safePayloadCopy.manualStreakBase;
        delete safePayloadCopy.mergedIntoUid;
      }

      const prevReadingStats =
        existing?.readingStats && typeof existing.readingStats === "object"
          ? { ...(existing.readingStats as Record<string, unknown>) }
          : {};
      if (!nextManualStreakBase) {
        delete prevReadingStats.manualStreakBase;
      }
      if (!nextAdminOverride) {
        delete prevReadingStats.adminOverride;
      }
      if (nextBridged.length === 0) {
        delete prevReadingStats.bridgedOutageDates;
      }
      const nextReadingStats: Record<string, unknown> = {
        ...prevReadingStats,
        ...incomingStats,
        totalMinutes: nextTotalMinutes,
        totalMinutesRead: nextTotalMinutes,
        totalPages: nextTotalPages,
        totalPagesRead: nextTotalPages,
        readingStreak: nextReadingStreak,
        currentStreak: nextReadingStreak,
        streak: nextReadingStreak,
        longestStreak: nextLongestStreak,
        lastReadDate: nextLastReadDate,
        dailyHistory: mergedDaily,
        ...(nextManualStreakBase ? { manualStreakBase: nextManualStreakBase } : {}),
        ...(nextAdminOverride ? { adminOverride: nextAdminOverride } : {}),
        ...(nextBridged.length > 0 ? { bridgedOutageDates: nextBridged } : {}),
        ...(nextDeviceRescueMeta ? { deviceRescueMeta: nextDeviceRescueMeta } : {}),
      };

      const now = new Date();
      const values = {
        uid,
        name: nextName,
        email: nextEmail,
        cccdNumber: nextCccd,
        className: nextClass,
        school: nextSchool,
        role: nextRole,
        totalMinutes: nextTotalMinutes,
        totalPages: nextTotalPages,
        readingStreak: nextReadingStreak,
        longestStreak: nextLongestStreak,
        lastReadDate: nextLastReadDate,
        dailyHistory: mergedDaily,
        manualStreakBase: nextManualStreakBase,
        adminOverride: nextAdminOverride,
        bridgedOutageDates: nextBridged,
        readingStats: nextReadingStats,
        deviceRescueMeta: nextDeviceRescueMeta,
        mergedIntoUid: nextMergedIntoUid,
        rawPayload: safePayloadCopy,
        updatedAt: now,
      };

      const [saved] = await tx
        .insert(users)
        .values({ ...values, createdAt: now })
        .onConflictDoUpdate({
          target: users.uid,
          set: values,
        })
        .returning();

      if (credit) {
        const creditPayload = JSON.stringify({ _profileCredit: {
          minutes: credit.minutes, pages: credit.pages,
        } });
        await tx.insert(readingSessions).values({
          id: creditSessionId, uid,
          dateIso: deltaDateKey,
          minutes: credit.minutes, pagesRead: credit.pages,
          userName: nextName, userEmail: nextEmail,
          bookId: cleanStr(payload.bookId, 160),
          bookTitle: cleanStr(payload.bookTitle, 300),
          author: cleanStr(payload.author, 200),
          source: "ebook_timer",
          timestampMs: Date.now(),
          rawPayload: JSON.parse(creditPayload),
          updatedAt: now,
        }).onConflictDoUpdate({
          target: readingSessions.id,
          set: {
            minutes: sql`greatest(${readingSessions.minutes}, ${credit.minutes})`,
            pagesRead: sql`greatest(${readingSessions.pagesRead}, ${credit.pages})`,
            rawPayload: sql`${readingSessions.rawPayload} || ${creditPayload}::jsonb`,
            updatedAt: now,
          },
        });
      }
      return serializeUserRow(saved);
    });
  } catch (error) {
    throw new Error("Không thể lưu hồ sơ đọc sách vào cơ sở dữ liệu.", { cause: error });
  }
}

export async function listReadingSessions(filters: {
  uid?: string;
  uids?: string[];
  email?: string;
  cccdNumber?: string;
  cccdNumbers?: string[];
  all?: boolean;
}): Promise<Record<string, unknown>[]> {
  try {
    if (filters.all) {
      const rows = await db
        .select()
        .from(readingSessions)
        .orderBy(desc(readingSessions.timestampMs));
      return rows.map(serializeReadingSessionRow);
    }
    const conditions = [];
    const uidList = Array.from(
      new Set(
        [
          ...(filters.uid ? [cleanStr(filters.uid, 160)] : []),
          ...(Array.isArray(filters.uids)
            ? filters.uids.map((item) => cleanStr(item, 160))
            : []),
        ].filter(Boolean)
      )
    );
    const cccdList = Array.from(
      new Set(
        [
          ...(filters.cccdNumber
            ? [cleanStr(filters.cccdNumber, 40).replace(/\D/g, "")]
            : []),
          ...(Array.isArray(filters.cccdNumbers)
            ? filters.cccdNumbers.map((item) => cleanStr(item, 40).replace(/\D/g, ""))
            : []),
        ].filter(Boolean)
      )
    );
    if (uidList.length === 1) {
      conditions.push(eq(readingSessions.uid, uidList[0]));
    } else if (uidList.length > 1) {
      conditions.push(inArray(readingSessions.uid, uidList));
    }
    if (filters.email)
      conditions.push(sql`lower(${readingSessions.userEmail}) = lower(${cleanStr(filters.email, 200)})`);
    if (cccdList.length === 1) {
      conditions.push(eq(readingSessions.cccdNumber, cccdList[0]));
    } else if (cccdList.length > 1) {
      conditions.push(inArray(readingSessions.cccdNumber, cccdList));
    }
    if (conditions.length === 0) return [];
    const rows = await db
      .select()
      .from(readingSessions)
      .where(conditions.length === 1 ? conditions[0] : or(...conditions))
      .orderBy(desc(readingSessions.timestampMs));
    return rows.map(serializeReadingSessionRow);
  } catch (error) {
    throw new Error("Không thể tải lịch sử phiên đọc.", { cause: error });
  }
}

export async function upsertReadingSession(
  payload: Record<string, unknown>,
  preserveReadingDate = false
): Promise<Record<string, unknown>> {
  try {
    const id =
      cleanStr(payload.id, 160) ||
      `rs_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const now = new Date();
    const minutes = cleanInt(payload.minutes, 0, 720);
    const pagesRead = cleanInt(payload.pagesRead, 0, 2000);
    const timestampMs = cleanInt(payload.timestamp ?? payload.timestampMs ?? 0, 0, 9_999_999_999_999);
    const safeSessionPayload = { ...payload };
    delete safeSessionPayload._profileCredit;
    const values = {
      id,
      uid: cleanStr(payload.uid ?? payload.userId, 160),
      userName: cleanStr(payload.userName, 200),
      userEmail: cleanStr(payload.userEmail, 200).toLowerCase(),
      cccdNumber: cleanStr(payload.cccdNumber, 40).replace(/\D/g, ""),
      studentClass: cleanStr(payload.studentClass ?? payload.className, 100),
      dateIso: cleanStr(payload.dateIso, 20),
      timestampMs,
      bookId: cleanStr(payload.bookId, 160),
      bookTitle: cleanStr(payload.bookTitle, 300),
      author: cleanStr(payload.author, 200),
      minutes,
      pagesRead,
      source: cleanStr(payload.source, 60) || "ebook",
      reassignedByAdmin: Boolean(payload.reassignedByAdmin),
      rawPayload: { ...safeSessionPayload, _profileCredit: { minutes: 0, pages: 0 } },
      updatedAt: now,
    };

    const [saved] = await db
      .insert(readingSessions)
      .values({ ...values, createdAt: now })
      .onConflictDoUpdate({
        target: readingSessions.id,
        ...(preserveReadingDate ? { setWhere: eq(readingSessions.uid, values.uid) } : {}),
        set: {
          ...values,
          ...(preserveReadingDate ? {
            dateIso: sql`coalesce(nullif(${readingSessions.dateIso}, ''), ${values.dateIso})`,
          } : {}),
          rawPayload: sql`${readingSessions.rawPayload} || ${JSON.stringify(safeSessionPayload)}::jsonb`,
          minutes: sql`greatest(${readingSessions.minutes}, ${minutes})`,
          pagesRead: sql`greatest(${readingSessions.pagesRead}, ${pagesRead})`,
          timestampMs: sql`greatest(${readingSessions.timestampMs}, ${timestampMs})`,
        },
      })
      .returning();

    if (!saved) throw new Error("Phiên đọc đã thuộc tài khoản khác.");
    return serializeReadingSessionRow(saved);
  } catch (error) {
    throw new Error("Không thể lưu phiên đọc.", { cause: error });
  }
}

export async function saveReadingCheckpoint(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const uid = cleanStr(payload.uid ?? payload.userId, 160);
  const id = cleanStr(payload.id, 160);
  const date = cleanStr(payload.dateIso, 20);
  const calendarDate = new Date(date + "T00:00:00Z");
  if (!uid || !id || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== date) {
    throw new Error("Thiếu tài khoản, mã phiên hoặc ngày đọc hợp lệ.");
  }
  const minutes = payload.elapsedSeconds !== undefined
    ? completedReadingMinutes(Number(payload.elapsedSeconds)) : cleanInt(payload.minutes, 0, 90);
  const pages = cleanInt(payload.pagesRead, 0, 300);
  // This transaction also creates the session and its credit marker. A retry after
  // a lost response uses the same ID and cannot increment the profile twice.
  await upsertUserProfile(uid, {
    creditSessionId: id, sessionTotalMinutes: minutes, sessionTotalPages: pages,
    deltaDateKey: date,
    name: payload.userName, email: payload.userEmail,
    cccdNumber: payload.cccdNumber, className: payload.studentClass,
    bookId: payload.bookId, bookTitle: payload.bookTitle, author: payload.author,
  }, { isAdmin: false });
  return upsertReadingSession({ ...payload, id, uid, minutes, pagesRead: pages }, true);
}

export async function deleteReadingSession(id: string): Promise<void> {
  try {
    await db.delete(readingSessions).where(eq(readingSessions.id, id));
  } catch (error) {
    throw new Error("Không thể xóa phiên đọc.", { cause: error });
  }
}

export async function listPaperSessions(filters: {
  uid?: string;
  uids?: string[];
  email?: string;
  cccdNumber?: string;
  cccdNumbers?: string[];
  all?: boolean;
}): Promise<Record<string, unknown>[]> {
  try {
    if (filters.all) {
      const rows = await db
        .select()
        .from(paperReadingSessions)
        .orderBy(desc(paperReadingSessions.createdAt));
      return rows.map(serializePaperSessionRow);
    }
    const conditions = [];
    const uidList = Array.from(
      new Set(
        [
          ...(filters.uid ? [cleanStr(filters.uid, 160)] : []),
          ...(Array.isArray(filters.uids)
            ? filters.uids.map((item) => cleanStr(item, 160))
            : []),
        ].filter(Boolean)
      )
    );
    const cccdList = Array.from(
      new Set(
        [
          ...(filters.cccdNumber
            ? [cleanStr(filters.cccdNumber, 40).replace(/\D/g, "")]
            : []),
          ...(Array.isArray(filters.cccdNumbers)
            ? filters.cccdNumbers.map((item) => cleanStr(item, 40).replace(/\D/g, ""))
            : []),
        ].filter(Boolean)
      )
    );
    if (uidList.length === 1) {
      conditions.push(eq(paperReadingSessions.uid, uidList[0]));
    } else if (uidList.length > 1) {
      conditions.push(inArray(paperReadingSessions.uid, uidList));
    }
    if (filters.email)
      conditions.push(sql`lower(${paperReadingSessions.studentEmail}) = lower(${cleanStr(filters.email, 200)})`);
    if (cccdList.length === 1) {
      conditions.push(eq(paperReadingSessions.cccdNumber, cccdList[0]));
    } else if (cccdList.length > 1) {
      conditions.push(inArray(paperReadingSessions.cccdNumber, cccdList));
    }
    if (conditions.length === 0) return [];
    const rows = await db
      .select()
      .from(paperReadingSessions)
      .where(conditions.length === 1 ? conditions[0] : or(...conditions))
      .orderBy(desc(paperReadingSessions.createdAt));
    return rows.map(serializePaperSessionRow);
  } catch (error) {
    throw new Error("Không thể tải lịch sử đọc sách giấy.", { cause: error });
  }
}

export async function upsertPaperSession(
  payload: Record<string, unknown>,
  preserveOwner = false
): Promise<Record<string, unknown>> {
  try {
    const id =
      cleanStr(payload.id, 160) ||
      `ps_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const now = new Date();
    const durationSeconds = cleanInt(payload.durationSeconds, 0, 86400);
    const durationMinutes = payload.durationSeconds !== undefined
      ? completedReadingMinutes(durationSeconds)
      : cleanInt(payload.durationMinutes, 0, 90);

    const values = {
      id,
      uid: cleanStr(payload.uid ?? payload.userId, 160),
      studentName: cleanStr(payload.studentName ?? payload.userName, 200),
      studentEmail: cleanStr(payload.studentEmail ?? payload.userEmail, 200).toLowerCase(),
      studentClass: cleanStr(payload.studentClass ?? payload.className, 100),
      cccdNumber: cleanStr(payload.cccdNumber, 40).replace(/\D/g, ""),
      bookId: cleanStr(payload.bookId, 160),
      bookTitle: cleanStr(payload.bookTitle, 300),
      author: cleanStr(payload.author, 200),
      readingDate: cleanStr(payload.readingDate ?? payload.dateIso, 20),
      durationSeconds,
      durationMinutes,
      pagesReadCount: cleanInt(payload.pagesReadCount ?? payload.pagesRead, 0, 2000),
      verificationScore: cleanInt(payload.verificationScore, 0, 100),
      verificationPassed: Boolean(payload.verificationPassed),
      pageSnapshotDataUrl:
        typeof payload.pageSnapshotDataUrl === "string"
          ? payload.pageSnapshotDataUrl.slice(0, 2_000_000)
          : "",
      reassignedByAdmin: Boolean(payload.reassignedByAdmin),
      rawPayload: payload,
      updatedAt: now,
    };

    const [saved] = await db
      .insert(paperReadingSessions)
      .values({ ...values, createdAt: now })
      .onConflictDoUpdate({
        target: paperReadingSessions.id,
        ...(preserveOwner ? { setWhere: eq(paperReadingSessions.uid, values.uid) } : {}),
        set: {
          ...values,
          durationSeconds: sql`greatest(${paperReadingSessions.durationSeconds}, ${durationSeconds})`,
          durationMinutes: sql`greatest(${paperReadingSessions.durationMinutes}, ${durationMinutes})`,
          pagesReadCount: sql`greatest(${paperReadingSessions.pagesReadCount}, ${values.pagesReadCount})`,
        },
      })
      .returning();

    if (!saved) throw new Error("Bản ghi đã thuộc tài khoản khác.");
    return serializePaperSessionRow(saved);
  } catch (error) {
    throw new Error("Không thể lưu phiên đọc sách giấy.", { cause: error });
  }
}

export async function deletePaperSession(id: string): Promise<void> {
  try {
    await db.delete(paperReadingSessions).where(eq(paperReadingSessions.id, id));
  } catch (error) {
    throw new Error("Không thể xóa phiên đọc sách giấy.", { cause: error });
  }
}

function parseLegacyJournalDateIso(rawDate: unknown, fallbackDate: Date): string {
  const vnFormat = (d: Date) =>
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).format(d);
  if (typeof rawDate === "string" && rawDate.trim()) {
    const trimmed = rawDate.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const dmy = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (dmy) {
      return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    }
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed) && parsed > 0) {
      return vnFormat(new Date(parsed));
    }
  } else if (typeof rawDate === "number" && Number.isFinite(rawDate) && rawDate > 0) {
    return vnFormat(new Date(rawDate));
  }
  return vnFormat(fallbackDate);
}

function parseLegacyCreatedAtIso(rawEntry: Record<string, unknown>, dateKey: string, fallbackDate: Date): string {
  const idMatch = String(rawEntry.id || "").match(/(?:^|-)(\d{12,14})(?:$|[-_])/);
  if (idMatch) {
    const ts = Number(idMatch[1]);
    if (Number.isFinite(ts) && ts > 1_500_000_000_000) {
      return new Date(ts).toISOString();
    }
  }
  if (typeof rawEntry.readingDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawEntry.readingDate)) {
    return `${rawEntry.readingDate}T12:00:00.000Z`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    return `${dateKey}T12:00:00.000Z`;
  }
  return fallbackDate.toISOString();
}

function extractLegacyProfileJournals(
  userRows: Array<typeof users.$inferSelect>
): Record<string, unknown>[] {
  const extracted: Record<string, unknown>[] = [];
  for (const u of userRows) {
    if (!u || u.mergedIntoUid) continue;
    const rawPayload =
      u.rawPayload && typeof u.rawPayload === "object"
        ? (u.rawPayload as Record<string, unknown>)
        : null;
    if (!rawPayload || typeof rawPayload.journalEntriesJson !== "string") continue;

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawPayload.journalEntriesJson);
    } catch {
      continue;
    }
    if (!Array.isArray(parsed)) continue;

    for (const rawItem of parsed) {
      if (!rawItem || typeof rawItem !== "object") continue;
      const entry = rawItem as Record<string, unknown>;
      const rawEntryId = cleanStr(entry.id, 160);
      if (!rawEntryId || isLegacySampleJournalId(rawEntryId)) continue;

      const normalizedId = rawEntryId.startsWith("rj_") ? rawEntryId : `rj_${rawEntryId}`;
      const dateKey = parseLegacyJournalDateIso(
        entry.readingDate || entry.createdAt,
        u.updatedAt || u.createdAt || new Date()
      );
      const createdAtIso = parseLegacyCreatedAtIso(
        entry,
        dateKey,
        u.createdAt || new Date()
      );

      const composedParts = [
        cleanStr(entry.q1Summary, 4000)
          ? `Tóm tắt: ${cleanStr(entry.q1Summary, 4000)}`
          : cleanStr(entry.contentRead ?? entry.sectionRead, 4000)
          ? `Phần đã đọc: ${cleanStr(entry.contentRead ?? entry.sectionRead, 4000)}`
          : "",
        cleanStr(entry.q2Detail, 4000)
          ? `Chi tiết trang cuối: ${cleanStr(entry.q2Detail, 4000)}`
          : "",
        cleanStr(entry.q3Reflection ?? entry.lessonLearned ?? entry.note, 6000)
          ? `Bài học rút ra: ${cleanStr(entry.q3Reflection ?? entry.lessonLearned ?? entry.note, 6000)}`
          : "",
        cleanStr(entry.continueDesire ?? entry.nextPlan, 1000)
          ? `Dự định tiếp theo: ${cleanStr(entry.continueDesire ?? entry.nextPlan, 1000)}`
          : "",
      ].filter(Boolean);

      const content =
        composedParts.join("\n") ||
        cleanStr(entry.note, 10000) ||
        cleanStr(entry.quote, 4000) ||
        "Hoàn thành phiên đọc sách";
      const bookTitle = cleanStr(entry.bookTitle, 300) || "Sách tự chọn";
      const title =
        cleanStr(entry.sectionRead ?? entry.contentRead, 300) ||
        `Nhật ký đọc: ${bookTitle}`;
      const favoriteQuote = cleanStr(
        entry.impressiveDetail ?? entry.q2Detail ?? entry.quote,
        2000
      );
      const readingMinutes = Math.max(0, Math.round(Number(entry.readingMinutes) || 0));

      extracted.push({
        id: normalizedId,
        userId: u.uid,
        uid: u.uid,
        userName: u.name || "",
        userEmail: u.email || "",
        userClass: u.className || "",
        cccdNumber: u.cccdNumber || "",
        dateKey,
        bookTitle,
        title,
        content,
        mood: "inspired",
        favoriteQuote,
        ...(readingMinutes > 0 ? { readingMinutes } : {}),
        adminRead: false,
        adminNote: "",
        reassignedByAdmin: false,
        source: "profile_journal_legacy",
        createdAt: createdAtIso,
        updatedAt: createdAtIso,
      });
    }
  }
  return extracted;
}

export async function listReadingJournals(filters: {
  userId?: string;
  userIds?: string[];
  email?: string;
  cccdNumber?: string;
  cccdNumbers?: string[];
  all?: boolean;
}): Promise<Record<string, unknown>[]> {
  try {
    if (filters.all) {
      const [rows, userRows] = await Promise.all([
        db.select().from(readingJournals).orderBy(desc(readingJournals.createdAt)),
        db.select().from(users),
      ]);
      const primary = rows
        .filter((row) => !isLegacySampleJournalId(row.id))
        .map(serializeJournalRow);
      const seenCanonical = new Set<string>(
        primary.map((item) => canonicalJournalId(item.id)).filter(Boolean)
      );
      const combined = [...primary];
      for (const legacyItem of extractLegacyProfileJournals(userRows)) {
        const canon = canonicalJournalId(legacyItem.id);
        if (!canon || seenCanonical.has(canon)) continue;
        seenCanonical.add(canon);
        combined.push(legacyItem);
      }
      return combined.sort(
        (a, b) =>
          (Date.parse(String(b.createdAt || "")) || 0) -
          (Date.parse(String(a.createdAt || "")) || 0)
      );
    }
    const conditions = [];
    const allUserIds = Array.from(
      new Set(
        [filters.userId, ...(Array.isArray(filters.userIds) ? filters.userIds : [])]
          .map((id) => cleanStr(id, 160))
          .filter(Boolean)
      )
    );
    if (allUserIds.length === 1) {
      conditions.push(eq(readingJournals.userId, allUserIds[0]));
    } else if (allUserIds.length > 1) {
      conditions.push(inArray(readingJournals.userId, allUserIds));
    }
    if (filters.email) {
      conditions.push(sql`lower(${readingJournals.userEmail}) = lower(${cleanStr(filters.email, 200)})`);
    }
    const allCccds = Array.from(
      new Set(
        [filters.cccdNumber, ...(Array.isArray(filters.cccdNumbers) ? filters.cccdNumbers : [])]
          .map((c) => cleanStr(c, 40).replace(/\D/g, ""))
          .filter(Boolean)
      )
    );
    if (allCccds.length === 1) {
      conditions.push(eq(readingJournals.cccdNumber, allCccds[0]));
    } else if (allCccds.length > 1) {
      conditions.push(inArray(readingJournals.cccdNumber, allCccds));
    }
    if (conditions.length === 0) return [];
    const rows = await db
      .select()
      .from(readingJournals)
      .where(conditions.length === 1 ? conditions[0] : or(...conditions))
      .orderBy(desc(readingJournals.createdAt));
    const seenCanonical = new Set<string>();
    const deduped: Record<string, unknown>[] = [];
    for (const row of rows) {
      if (isLegacySampleJournalId(row.id)) continue;
      const canon = canonicalJournalId(row.id);
      if (!canon || seenCanonical.has(canon)) continue;
      seenCanonical.add(canon);
      deduped.push(serializeJournalRow(row));
    }
    return deduped;
  } catch (error) {
    throw new Error("Không thể tải nhật ký đọc sách.", { cause: error });
  }
}

export async function upsertReadingJournal(
  payload: Record<string, unknown>,
  preserveOwner = false,
  options?: { preserveAdminFields?: boolean; allowedOwnerIds?: string[] }
): Promise<Record<string, unknown>> {
  try {
    const id =
      cleanStr(payload.id, 160) ||
      `rj_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const now = new Date();
    const values = {
      id,
      userId: cleanStr(payload.userId ?? payload.uid, 160),
      userName: cleanStr(payload.userName, 200),
      userEmail: cleanStr(payload.userEmail, 200).toLowerCase(),
      userClass: cleanStr(payload.userClass ?? payload.studentClass, 100),
      cccdNumber: cleanStr(payload.cccdNumber, 40).replace(/\D/g, ""),
      dateKey: cleanStr(payload.dateKey, 20),
      bookTitle: cleanStr(payload.bookTitle, 300),
      title: cleanStr(payload.title, 300),
      content: cleanStr(payload.content, 20000),
      mood: cleanStr(payload.mood, 80),
      favoriteQuote: cleanStr(payload.favoriteQuote, 2000),
      adminRead: Boolean(payload.adminRead),
      adminNote: cleanStr(payload.adminNote, 2000),
      reassignedByAdmin: Boolean(payload.reassignedByAdmin),
      rawPayload: payload,
      updatedAt: now,
    };

    const preserveAdminFields = Boolean(preserveOwner || options?.preserveAdminFields);
    const updateSet: Record<string, unknown> = {
      id: values.id,
      userId: values.userId,
      userName: values.userName,
      userEmail: values.userEmail,
      userClass: values.userClass,
      cccdNumber: values.cccdNumber,
      dateKey: values.dateKey,
      bookTitle: values.bookTitle,
      title: values.title,
      content: values.content,
      mood: values.mood,
      favoriteQuote: values.favoriteQuote,
      rawPayload: values.rawPayload,
      updatedAt: values.updatedAt,
      ...(preserveAdminFields
        ? {}
        : {
            adminRead: values.adminRead,
            adminNote: values.adminNote,
            reassignedByAdmin: values.reassignedByAdmin,
          }),
    };

    const cleanAllowedOwners = Array.from(
      new Set(
        (options?.allowedOwnerIds || [])
          .map((ownerId) => cleanStr(ownerId, 160))
          .filter(Boolean)
      )
    );
    const ownerWhere =
      cleanAllowedOwners.length > 0
        ? inArray(readingJournals.userId, cleanAllowedOwners)
        : preserveOwner
          ? eq(readingJournals.userId, values.userId)
          : undefined;

    const [saved] = await db
      .insert(readingJournals)
      .values({ ...values, createdAt: now })
      .onConflictDoUpdate({
        target: readingJournals.id,
        ...(ownerWhere ? { setWhere: ownerWhere } : {}),
        set: updateSet,
      })
      .returning();

    if (!saved) throw new Error("Bản ghi đã thuộc tài khoản khác.");
    return serializeJournalRow(saved);
  } catch (error) {
    throw new Error("Không thể lưu nhật ký đọc sách.", { cause: error });
  }
}

export async function patchReadingJournal(
  id: string,
  updates: Record<string, unknown>
): Promise<Record<string, unknown> | null> {
  try {
    const existingRows = await db
      .select()
      .from(readingJournals)
      .where(eq(readingJournals.id, id))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      const userRows = await db.select().from(users);
      const targetCanon = canonicalJournalId(id);
      const legacyMatch = extractLegacyProfileJournals(userRows).find(
        (item) =>
          String(item.id || "") === id ||
          (targetCanon && canonicalJournalId(item.id) === targetCanon)
      );
      if (!legacyMatch) return null;
      return await upsertReadingJournal(
        {
          ...legacyMatch,
          id: cleanStr(id, 160) || String(legacyMatch.id),
          ...updates,
        },
        false
      );
    }

    const now = new Date();
    const nextRaw = {
      ...(existing.rawPayload && typeof existing.rawPayload === "object"
        ? existing.rawPayload
        : {}),
      ...updates,
    };

    const [saved] = await db
      .update(readingJournals)
      .set({
        ...(updates.adminRead !== undefined ? { adminRead: Boolean(updates.adminRead) } : {}),
        ...(updates.adminNote !== undefined
          ? { adminNote: cleanStr(updates.adminNote, 2000) }
          : {}),
        ...(updates.userId !== undefined ? { userId: cleanStr(updates.userId, 160) } : {}),
        ...(updates.userName !== undefined ? { userName: cleanStr(updates.userName, 200) } : {}),
        ...(updates.reassignedByAdmin !== undefined
          ? { reassignedByAdmin: Boolean(updates.reassignedByAdmin) }
          : {}),
        rawPayload: nextRaw,
        updatedAt: now,
      })
      .where(eq(readingJournals.id, id))
      .returning();

    return saved ? serializeJournalRow(saved) : null;
  } catch (error) {
    throw new Error("Không thể cập nhật nhật ký đọc sách.", { cause: error });
  }
}

export async function deleteReadingJournal(id: string): Promise<void> {
  try {
    await db.delete(readingJournals).where(eq(readingJournals.id, id));
  } catch (error) {
    throw new Error("Không thể xóa nhật ký đọc sách.", { cause: error });
  }
}

export async function getReadingJournalById(id: string): Promise<typeof readingJournals.$inferSelect | null> {
  try {
    const rows = await db
      .select()
      .from(readingJournals)
      .where(eq(readingJournals.id, id))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    throw new Error("Không thể kiểm tra nhật ký đọc sách.", { cause: error });
  }
}

export async function listRegistrations(filters?: {
  cccdNumber?: string;
  uid?: string;
  email?: string;
}): Promise<Record<string, unknown>[]> {
  try {
    const conditions = [];
    if (filters?.cccdNumber) {
      conditions.push(
        eq(khktRegistrations.cccdNumber, cleanStr(filters.cccdNumber, 40).replace(/\D/g, ""))
      );
    }
    if (filters?.uid) {
      conditions.push(eq(khktRegistrations.uid, cleanStr(filters.uid, 160)));
    }
    if (filters?.email) {
      conditions.push(sql`lower(${khktRegistrations.email}) = lower(${cleanStr(filters.email, 200)})`);
    }
    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(khktRegistrations)
            .where(conditions.length === 1 ? conditions[0] : or(...conditions))
            .orderBy(desc(khktRegistrations.createdAt))
        : await db
            .select()
            .from(khktRegistrations)
            .orderBy(desc(khktRegistrations.createdAt));
    return rows.map(serializeRegistrationRow);
  } catch (error) {
    throw new Error("Không thể tải danh sách đăng ký thực nghiệm.", { cause: error });
  }
}

export async function upsertRegistration(
  payload: Record<string, unknown>,
  insertOnly = false
): Promise<Record<string, unknown>> {
  try {
    const cccd = cleanStr(payload.cccdNumber, 40).replace(/\D/g, "");
    const id =
      cleanStr(payload.id, 160) ||
      (cccd ? `khkt-cccd-${cccd}` : `reg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
    const now = new Date();
    const values = {
      id,
      uid: cleanStr(payload.uid, 160) || id,
      studentName: cleanStr(payload.studentName ?? payload.fullName ?? payload.name, 200),
      className: cleanStr(payload.className ?? payload.studentClass, 100),
      cccdNumber: cccd,
      schoolCode: cleanStr(payload.schoolCode ?? payload.school, 200),
      email: cleanStr(payload.email, 200).toLowerCase(),
      status: cleanStr(payload.status, 40) || "approved",
      readingGoalMinutes: cleanInt(payload.readingGoalMinutes ?? 20, 5, 300),
      rawPayload: payload,
      updatedAt: now,
    };

    const insert = db.insert(khktRegistrations).values({ ...values, createdAt: now });
    const [saved] = await (insertOnly ? insert.onConflictDoNothing() : insert.onConflictDoUpdate({
      target: khktRegistrations.id, set: values,
    })).returning();
    if (!saved) throw new Error("Đăng ký đã tồn tại.");

    return serializeRegistrationRow(saved);
  } catch (error) {
    throw new Error("Không thể lưu hồ sơ đăng ký thực nghiệm.", { cause: error });
  }
}

export async function deleteRegistration(id: string): Promise<void> {
  try {
    await db.delete(khktRegistrations).where(eq(khktRegistrations.id, id));
  } catch (error) {
    throw new Error("Không thể xóa hồ sơ đăng ký.", { cause: error });
  }
}

export async function listPublishedBooks(): Promise<Record<string, unknown>[]> {
  try {
    const rows = await db
      .select()
      .from(publishedBooks)
      .orderBy(desc(publishedBooks.createdAt));
    return rows.map(serializePublishedBookRow);
  } catch (error) {
    throw new Error("Không thể tải danh sách sách đã xuất bản.", { cause: error });
  }
}

export async function upsertPublishedBook(
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  try {
    const id =
      cleanStr(payload.id, 160) ||
      `book_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const now = new Date();
    const values = {
      id,
      title: cleanStr(payload.title, 300),
      author: cleanStr(payload.author, 200),
      category: cleanStr(payload.category, 120),
      coverUrl: typeof payload.coverUrl === "string" ? payload.coverUrl.slice(0, 2_000_000) : "",
      fileType: cleanStr(payload.fileType, 40) || "text",
      isPublic: payload.isPublic !== false,
      rawPayload: payload,
      updatedAt: now,
    };
    const [saved] = await db
      .insert(publishedBooks)
      .values({ ...values, createdAt: now })
      .onConflictDoUpdate({
        target: publishedBooks.id,
        set: values,
      })
      .returning();
    return serializePublishedBookRow(saved);
  } catch (error) {
    throw new Error("Không thể lưu sách xuất bản.", { cause: error });
  }
}

export async function deletePublishedBook(id: string): Promise<void> {
  try {
    await db.delete(publishedBooks).where(eq(publishedBooks.id, id));
  } catch (error) {
    throw new Error("Không thể xóa sách xuất bản.", { cause: error });
  }
}

export async function listReadingProgressByUid(uid: string): Promise<Record<string, unknown>[]> {
  try {
    const rows = await db
      .select()
      .from(readingProgress)
      .where(eq(readingProgress.uid, cleanStr(uid, 160)))
      .orderBy(desc(readingProgress.updatedAt));
    return rows.map(serializeReadingProgressRow);
  } catch (error) {
    throw new Error("Không thể tải tiến độ đọc sách.", { cause: error });
  }
}

export async function upsertReadingProgress(
  uid: string,
  bookId: string,
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  try {
    const cleanUid = cleanStr(uid, 160);
    const cleanBookId = cleanStr(bookId, 160);
    const id = `${cleanUid}__${cleanBookId}`;
    const now = new Date();
    const values = {
      id,
      uid: cleanUid,
      bookId: cleanBookId,
      bookTitle: cleanStr(payload.bookTitle ?? payload.title, 300),
      currentPage: cleanInt(payload.currentPage ?? 1, 1, 50000),
      totalPages: cleanInt(payload.totalPages ?? 1, 1, 50000),
      progressPercentage: cleanInt(payload.progressPercentage ?? 0, 0, 100),
      minutesRead: cleanInt(payload.minutesRead ?? 0, 0, 100000),
      lastReadAt: cleanStr(payload.lastReadAt, 64) || now.toISOString(),
      rawPayload: payload,
      updatedAt: now,
    };
    const [saved] = await db
      .insert(readingProgress)
      .values(values)
      .onConflictDoUpdate({
        target: readingProgress.id,
        set: values,
        setWhere: sql`${readingProgress.lastReadAt} <= ${values.lastReadAt}`,
      })
      .returning();
    if (saved) return serializeReadingProgressRow(saved);
    const [latest] = await db.select().from(readingProgress).where(eq(readingProgress.id, id)).limit(1);
    return serializeReadingProgressRow(latest);
  } catch (error) {
    throw new Error("Không thể lưu tiến độ đọc sách.", { cause: error });
  }
}

export async function listAllUsers(): Promise<Record<string, unknown>[]> {
  try {
    const rows = await db.select().from(users).orderBy(desc(users.updatedAt));
    return rows.map(serializeUserRow);
  } catch (error) {
    throw new Error("Không thể tải danh sách người dùng.", { cause: error });
  }
}

export async function getAdminSystemSnapshot(): Promise<{
  users: Record<string, unknown>[];
  readingSessions: Record<string, unknown>[];
  paperReadingSessions: Record<string, unknown>[];
  readingJournals: Record<string, unknown>[];
  khktRegistrations: Record<string, unknown>[];
  readingProgress: Record<string, unknown>[];
}> {
  try {
    const [uRows, rsRows, psRows, rjRows, regRows, rpRows] = await Promise.all([
      db.select().from(users),
      db.select().from(readingSessions).orderBy(desc(readingSessions.timestampMs)),
      db.select().from(paperReadingSessions).orderBy(desc(paperReadingSessions.createdAt)),
      db.select().from(readingJournals).orderBy(desc(readingJournals.createdAt)),
      db.select().from(khktRegistrations).orderBy(desc(khktRegistrations.createdAt)),
      db.select().from(readingProgress).orderBy(desc(readingProgress.updatedAt)),
    ]);

    return {
      users: uRows.map(serializeUserRow),
      readingSessions: rsRows.map(serializeReadingSessionRow),
      paperReadingSessions: psRows.map(serializePaperSessionRow),
      readingJournals: rjRows.map(serializeJournalRow),
      khktRegistrations: regRows.map(serializeRegistrationRow),
      readingProgress: rpRows.map(serializeReadingProgressRow),
    };
  } catch (error) {
    throw new Error("Không thể tải ảnh chụp dữ liệu hệ thống.", { cause: error });
  }
}

export interface ForensicCommitUserItem {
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
  manualStreakBase: ManualStreakBaseRecord | null;
  bridgedOutageDates: string[];
  adminOverride?: Record<string, unknown> | null;
  mergedOrphanUserUids?: string[];
}

export interface ForensicOrphanReassignment {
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
}

export async function commitForensicRecoveryTransaction(params: {
  userUpdates: ForensicCommitUserItem[];
  orphanReassignments: ForensicOrphanReassignment[];
  adminEmail: string;
}): Promise<{ updatedUsers: number; reassignedOrphans: number }> {
  try {
    return await db.transaction(async (tx) => {
      const now = new Date();
      let updatedUsers = 0;
      let reassignedOrphans = 0;

      for (const item of params.userUpdates) {
        const cleanUid = cleanStr(item.uid, 160);
        if (!cleanUid) continue;

        const existingRows = await tx
          .select()
          .from(users)
          .where(eq(users.uid, cleanUid))
          .limit(1);
        const existing = existingRows[0];

        const cleanDaily = sanitizeDailyHistory(item.dailyHistory);
        const cleanBridged = sanitizeDateList(item.bridgedOutageDates);
        const cleanBase = sanitizeManualStreakBase(item.manualStreakBase);
        const nextMinutes = cleanInt(item.totalMinutes, 0, 10_000_000);
        const nextPages = cleanInt(
          item.totalPages ?? existing?.totalPages ?? 0,
          0,
          10_000_000
        );
        const nextStreak = cleanInt(item.readingStreak, 0, 3650);
        const nextLongest = Math.max(
          cleanInt(item.longestStreak, 0, 3650),
          existing?.longestStreak ?? 0,
          nextStreak
        );
        const nextLastRead = cleanStr(item.lastReadDate, 20);

        const prevStats =
          existing?.readingStats && typeof existing.readingStats === "object"
            ? { ...(existing.readingStats as Record<string, unknown>) }
            : {};
        if (!cleanBase) {
          delete prevStats.manualStreakBase;
        }

        const overrideObj =
          item.adminOverride && typeof item.adminOverride === "object"
            ? {
                ...item.adminOverride,
                ...(cleanBase?.baseDate ? { baseDate: cleanBase.baseDate } : {}),
                updatedBy: params.adminEmail,
                updatedAt: now.getTime(),
              }
            : {
                totalMinutes: nextMinutes,
                totalPages: nextPages,
                streak: nextStreak,
                baseDate: cleanBase?.baseDate || nextLastRead,
                manualTotalMinutes: nextMinutes,
                manualCurrentStreak: nextStreak,
                manualLongestStreak: nextLongest,
                updatedBy: params.adminEmail,
                updatedAt: now.getTime(),
                note: cleanBase?.reason || "Khôi phục & đối soát bởi Admin",
              };

        const nextStats: Record<string, unknown> = {
          ...prevStats,
          totalMinutes: nextMinutes,
          totalMinutesRead: nextMinutes,
          totalPages: nextPages,
          totalPagesRead: nextPages,
          readingStreak: nextStreak,
          currentStreak: nextStreak,
          streak: nextStreak,
          longestStreak: nextLongest,
          lastReadDate: nextLastRead,
          dailyHistory: cleanDaily,
          bridgedOutageDates: cleanBridged,
          adminOverride: overrideObj,
          ...(cleanBase ? { manualStreakBase: cleanBase } : {}),
        };

        const existingRaw =
          existing?.rawPayload && typeof existing.rawPayload === "object"
            ? { ...(existing.rawPayload as Record<string, unknown>) }
            : {};
        delete existingRaw.readingStatsJson;

        const values = {
          uid: cleanUid,
          name: cleanStr(item.name, 200) || existing?.name || "",
          email: cleanStr(item.email, 200).toLowerCase() || existing?.email || "",
          cccdNumber: cleanStr(item.cccdNumber, 40).replace(/\D/g, "") || existing?.cccdNumber || "",
          className: cleanStr(item.className, 100) || existing?.className || "",
          school: existing?.school || "",
          role: existing?.role || "reader",
          totalMinutes: nextMinutes,
          totalPages: nextPages,
          readingStreak: nextStreak,
          longestStreak: nextLongest,
          lastReadDate: nextLastRead,
          dailyHistory: cleanDaily,
          manualStreakBase: cleanBase,
          adminOverride: overrideObj,
          bridgedOutageDates: cleanBridged,
          readingStats: nextStats,
          deviceRescueMeta: existing?.deviceRescueMeta ?? null,
          mergedIntoUid: "",
          rawPayload: {
            ...existingRaw,
            forensicRecoveredAt: now.toISOString(),
            forensicRecoveredBy: params.adminEmail,
          },
          updatedAt: now,
        };

        await tx
          .insert(users)
          .values({ ...values, createdAt: now })
          .onConflictDoUpdate({
            target: users.uid,
            set: values,
          });
        updatedUsers++;

        if (Array.isArray(item.mergedOrphanUserUids)) {
          for (const orphanUid of item.mergedOrphanUserUids) {
            const cleanOrphan = cleanStr(orphanUid, 160);
            if (!cleanOrphan || cleanOrphan === cleanUid) continue;
            await tx
              .update(users)
              .set({
                mergedIntoUid: cleanUid,
                updatedAt: now,
              })
              .where(eq(users.uid, cleanOrphan));
            reassignedOrphans++;
          }
        }
      }

      for (const orphan of params.orphanReassignments) {
        const cleanId = cleanStr(orphan.id, 160);
        const targetUid = cleanStr(orphan.targetUid, 160);
        if (!cleanId || !targetUid) continue;

        if (orphan.collection === "users") {
          if (cleanId === targetUid) continue;
          await tx
            .update(users)
            .set({
              mergedIntoUid: targetUid,
              updatedAt: now,
            })
            .where(eq(users.uid, cleanId));
          reassignedOrphans++;
        } else if (orphan.collection === "reading_sessions") {
          await tx
            .update(readingSessions)
            .set({
              uid: targetUid,
              ...(orphan.targetName ? { userName: cleanStr(orphan.targetName, 200) } : {}),
              ...(orphan.targetEmail
                ? { userEmail: cleanStr(orphan.targetEmail, 200).toLowerCase() }
                : {}),
              ...(orphan.targetCccd
                ? { cccdNumber: cleanStr(orphan.targetCccd, 40).replace(/\D/g, "") }
                : {}),
              reassignedByAdmin: true,
              updatedAt: now,
            })
            .where(eq(readingSessions.id, cleanId));
          reassignedOrphans++;
        } else if (orphan.collection === "paper_reading_sessions") {
          await tx
            .update(paperReadingSessions)
            .set({
              uid: targetUid,
              ...(orphan.targetName ? { studentName: cleanStr(orphan.targetName, 200) } : {}),
              ...(orphan.targetEmail
                ? { studentEmail: cleanStr(orphan.targetEmail, 200).toLowerCase() }
                : {}),
              ...(orphan.targetCccd
                ? { cccdNumber: cleanStr(orphan.targetCccd, 40).replace(/\D/g, "") }
                : {}),
              reassignedByAdmin: true,
              updatedAt: now,
            })
            .where(eq(paperReadingSessions.id, cleanId));
          reassignedOrphans++;
        } else if (orphan.collection === "reading_journals") {
          await tx
            .update(readingJournals)
            .set({
              userId: targetUid,
              ...(orphan.targetName ? { userName: cleanStr(orphan.targetName, 200) } : {}),
              ...(orphan.targetEmail
                ? { userEmail: cleanStr(orphan.targetEmail, 200).toLowerCase() }
                : {}),
              ...(orphan.targetCccd
                ? { cccdNumber: cleanStr(orphan.targetCccd, 40).replace(/\D/g, "") }
                : {}),
              reassignedByAdmin: true,
              updatedAt: now,
            })
            .where(eq(readingJournals.id, cleanId));
          reassignedOrphans++;
        } else if (orphan.collection === "reading_progress") {
          await tx
            .update(readingProgress)
            .set({
              uid: targetUid,
              updatedAt: now,
            })
            .where(eq(readingProgress.id, cleanId));
          reassignedOrphans++;
        }
      }

      return { updatedUsers, reassignedOrphans };
    });
  } catch (error) {
    throw new Error("Không thể ghi dữ liệu khôi phục vào cơ sở dữ liệu.", { cause: error });
  }
}

export async function importBackupBundle(bundle: {
  users?: Record<string, unknown>[];
  readingSessions?: Record<string, unknown>[];
  paperReadingSessions?: Record<string, unknown>[];
  readingJournals?: Record<string, unknown>[];
  khktRegistrations?: Record<string, unknown>[];
  publishedBooks?: Record<string, unknown>[];
  readingProgress?: Record<string, unknown>[];
  adminBookDrafts?: Record<string, unknown>[];
  bookChapters?: Record<string, unknown>[];
}): Promise<Record<string, number>> {
  try {
    const counts: Record<string, number> = {
      users: 0,
      readingSessions: 0,
      paperReadingSessions: 0,
      readingJournals: 0,
      khktRegistrations: 0,
      publishedBooks: 0,
      readingProgress: 0,
      adminBookDrafts: 0,
      bookChapters: 0,
    };

    if (Array.isArray(bundle.users)) {
      for (const item of bundle.users) {
        if (!item || typeof item !== "object") continue;
        const uid = cleanStr(item.uid ?? item.id, 160);
        if (!uid) continue;
        await upsertUserProfile(uid, item, { isAdmin: true });
        counts.users++;
      }
    }

    if (Array.isArray(bundle.readingSessions)) {
      for (const item of bundle.readingSessions) {
        if (!item || typeof item !== "object") continue;
        await upsertReadingSession(item);
        counts.readingSessions++;
      }
    }

    if (Array.isArray(bundle.paperReadingSessions)) {
      for (const item of bundle.paperReadingSessions) {
        if (!item || typeof item !== "object") continue;
        await upsertPaperSession(item);
        counts.paperReadingSessions++;
      }
    }

    if (Array.isArray(bundle.readingJournals)) {
      for (const item of bundle.readingJournals) {
        if (!item || typeof item !== "object") continue;
        await upsertReadingJournal(item);
        counts.readingJournals++;
      }
    }

    if (Array.isArray(bundle.khktRegistrations)) {
      for (const item of bundle.khktRegistrations) {
        if (!item || typeof item !== "object") continue;
        await upsertRegistration(item);
        counts.khktRegistrations++;
      }
    }

    if (Array.isArray(bundle.publishedBooks)) {
      for (const item of bundle.publishedBooks) {
        if (!item || typeof item !== "object") continue;
        await upsertPublishedBook(item);
        counts.publishedBooks++;
      }
    }

    if (Array.isArray(bundle.readingProgress)) {
      for (const item of bundle.readingProgress) {
        if (!item || typeof item !== "object") continue;
        const uid = cleanStr(item.uid ?? item.userId, 160);
        const bookId = cleanStr(item.bookId ?? item.id, 160);
        if (!uid || !bookId) continue;
        await upsertReadingProgress(uid, bookId, item);
        counts.readingProgress++;
      }
    }

    if (Array.isArray(bundle.adminBookDrafts)) {
      for (const item of bundle.adminBookDrafts) {
        if (!item || typeof item !== "object") continue;
        const bookId = cleanStr(item.id, 160);
        if (!bookId) continue;
        await upsertAdminBookDraft(bookId, item);
        counts.adminBookDrafts++;
      }
    }

    if (Array.isArray(bundle.bookChapters)) {
      for (const item of bundle.bookChapters) {
        if (!item || typeof item !== "object") continue;
        const scope: ChapterScope = item.scope === "published" ? "published" : "draft";
        const bookId = cleanStr(item.bookId, 160);
        const chapterId = cleanStr(item.chapterId ?? item.id, 160);
        if (!bookId || !chapterId) continue;
        await upsertBookChapter(scope, bookId, {
          id: chapterId,
          order: Math.max(1, Math.round(Number(item.order) || 1)),
          chapterTitle: cleanStr(item.chapterTitle, 400) || `Chương ${item.order || 1}`,
          content: typeof item.content === "string" ? item.content : "",
          wordCount: item.wordCount !== undefined ? Number(item.wordCount) : undefined,
          pageNumberStart:
            item.pageNumberStart !== undefined ? Number(item.pageNumberStart) : undefined,
          pageNumberEnd:
            item.pageNumberEnd !== undefined ? Number(item.pageNumberEnd) : undefined,
          hasWarning: Boolean(item.hasWarning),
          warningMessage: cleanStr(item.warningMessage, 500) || undefined,
        });
        counts.bookChapters++;
      }
    }

    return counts;
  } catch (error) {
    throw new Error("Không thể nhập dữ liệu sao lưu vào cơ sở dữ liệu.", { cause: error });
  }
}
