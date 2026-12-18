import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import { resolveProfileStreak } from '../src/db/statsMerge.ts';

const source = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const evaluate = (code, globals) => {
  const context = vm.createContext(globals);
  vm.runInContext(stripTypeScriptTypes(code), context);
  return context;
};

// Execute the real queue drain while a checkpoint is appended during the request.
const timerSource = source('../src/utils/readingTimerStorage.ts');
const queueSource = timerSource.slice(timerSource.indexOf('let sessionFlushInFlight:'),
  timerSource.indexOf('\n/**', timerSource.indexOf('let sessionFlushInFlight:'))).replace('export function', 'function');
let queue = JSON.stringify([{ id: 'a', uid: 'u', minutes: 5 }]);
let release;
let requests = [];
const queueContext = evaluate(queueSource, {
  window: {}, UNSYNCED_BEACON_SESSIONS_KEY: 'queue',
  safeGetItem: () => queue,
  safeSetItem: (_, value) => { queue = value; },
  safeParseJson: (value) => JSON.parse(value),
  sqlApiClient: { saveReadingSession: async (item) => {
    requests.push(item);
    await new Promise((resolve) => { release = resolve; });
  } },
});
const pending = queueContext.flushUnsyncedReadingSessionsToServer();
assert.equal(pending, queueContext.flushUnsyncedReadingSessionsToServer());
assert.equal(requests.length, 1);
queue = JSON.stringify([{ id: 'a', uid: 'u', minutes: 10 }, { id: 'b', uid: 'u', minutes: 2 }]);
release();
assert.equal(await pending, 1);
assert.deepEqual(JSON.parse(queue).map((item) => item.minutes), [10, 2]);
queueContext.sqlApiClient.saveReadingSession = async () => { throw new Error('offline'); };
assert.equal(await queueContext.flushUnsyncedReadingSessionsToServer(), 0);
assert.equal(JSON.parse(queue).length, 2);
queueContext.sqlApiClient.saveReadingSession = async () => {};
assert.equal(await queueContext.flushUnsyncedReadingSessionsToServer(), 2);
assert.deepEqual(JSON.parse(queue), []);
console.log('PASS: concurrent drains, newer checkpoints, failures, retries, SQL API acknowledgement.');

// Run the real hydration function with controllable network responses.
const appSource = source('../src/App.tsx');
const hydrationSource = appSource.slice(appSource.indexOf('    let retryHydration = false;'),
  appSource.indexOf('    let loading = false;', appSource.indexOf('    let retryHydration = false;')));
function hydrationContext(client) {
  const observed = { resets: 0, synced: 0, errors: 0, recomputed: 0 };
  const context = evaluate(hydrationSource + '\nglobalThis.hydrate = hydrateFromSql; globalThis.retry = () => retryHydration;', {
    sqlApiClient: client, activeUid: 'u', cleanEmail: '', cleanCccd: '', cancelled: false,
    statsRef: { current: { currentStreak: 12 } },
    docSnapshotsById: new Map(), sessionDocsById: new Map(),
    setStats: () => { observed.resets++; }, createEmptyReadingStats: () => ({}),
    setSyncedUid: () => { observed.synced++; },
    recomputeAndApplyMergedSnapshots: () => { observed.recomputed++; },
    emitFirestoreSyncStatus: () => { observed.errors++; }, console: { warn() {} },
  });
  return { context, observed };
}
const emptyClient = () => ({ lookupUsers: async () => [], listReadingSessions: async () => [], listPaperSessions: async () => [] });
let h = hydrationContext({ ...emptyClient(), lookupUsers: async () => { throw new Error('offline'); } });
await h.context.hydrate();
assert.equal(h.observed.resets, 0);
assert.equal(h.observed.synced, 0);
assert.equal(h.observed.errors, 1);
h = hydrationContext(emptyClient());
await h.context.hydrate();
assert.equal(h.observed.resets, 1);
assert.equal(h.observed.synced, 1);
let respond;
h = hydrationContext({ ...emptyClient(), lookupUsers: () => new Promise((resolve) => { respond = resolve; }) });
const slowHydration = h.context.hydrate();
h.context.statsRef.current = { currentStreak: 13 };
respond([]);
await slowHydration;
assert.equal(h.observed.resets, 0);
assert.equal(h.observed.synced, 0);
assert.equal(h.context.retry(), true);
h = hydrationContext(emptyClient());
h.context.cancelled = true;
await h.context.hydrate();
assert.equal(h.observed.resets, 0);
assert.equal(h.observed.synced, 0);
console.log('PASS: offline is not empty, successful empty account, stale response rejected, account switch cancellation.');

const profile = { previous: 12, previousDate: '2026-11-26', incoming: 1, incomingDate: '2026-11-26', hasIncoming: true, forceExact: false };
assert.equal(resolveProfileStreak(profile), 12);
assert.equal(resolveProfileStreak({ ...profile, incomingDate: '2026-11-25' }), 12);
assert.equal(resolveProfileStreak({ ...profile, incomingDate: '' }), 12);
assert.equal(resolveProfileStreak({ ...profile, incomingDate: '2026-11-30' }), 1);
assert.equal(resolveProfileStreak({ ...profile, hasIncoming: false }), 12);
assert.equal(resolveProfileStreak({ ...profile, forceExact: true, incoming: 0 }), 0);
console.log('PASS: late profile snapshots cannot regress streak; real gaps and explicit admin resets work.');

// Verify the SQL conflict expressions from the real repository with reordered checkpoints.
const repository = source('../src/db/repository.ts');
const sessionSource = repository.slice(repository.indexOf('export async function upsertReadingSession('),
  repository.indexOf('export async function saveReadingCheckpoint(')).replace('export async function', 'async function');
const rows = new Map();
const columns = Object.fromEntries(['id', 'minutes', 'pagesRead', 'timestampMs', 'rawPayload'].map((key) => [key, { column: key }]));
const db = { insert: () => ({ values: (inserted) => ({ onConflictDoUpdate: ({ set }) => ({ returning: async () => {
  const previous = rows.get(inserted.id);
  const merged = { ...inserted };
  if (previous) {
    for (const [key, value] of Object.entries(set)) {
      merged[key] = value?.sql
        ? (key === 'rawPayload' ? { ...previous.rawPayload, ...JSON.parse(value.values[1]) }
          : Math.max(previous[value.values[0].column], value.values[1])) : value;
    }
  }
  rows.set(inserted.id, merged);
  return [merged];
} }) }) }) };
const s = evaluate(sessionSource, {
  db, readingSessions: columns,
  sql: (strings, ...values) => ({ sql: true, strings, values }),
  cleanStr: (value) => typeof value === 'string' ? value.trim() : '',
  cleanInt: (value, min, max) => Math.max(min, Math.min(max, Math.round(Number(value) || 0))),
  serializeReadingSessionRow: (row) => row,
});
for (const minutes of [10, 5, 10, 12, 6]) {
  await s.upsertReadingSession({ id: 'same-session', uid: 'u', minutes, pagesRead: minutes, timestampMs: minutes });
}
assert.equal(rows.size, 1);
assert.equal(rows.get('same-session').minutes, 12);
assert.equal(rows.get('same-session').pagesRead, 12);
assert.equal(rows.get('same-session').timestampMs, 12);
console.log('PASS: SQL session upsert is monotonic under retries and out-of-order checkpoints (query mock).');

// Use the production chart aggregation to verify that missing dates and
// unrelated lifetime totals cannot create daily points or synthetic sessions.
const analyticsSource = source("../src/utils/readingAnalytics.ts");
const chartHelpers = analyticsSource.slice(
  analyticsSource.indexOf("function buildNormalizedDailyHistoryMap("),
  analyticsSource.indexOf("export function buildContinuous7DaysSeries("),
);
const auditSource = analyticsSource.slice(
  analyticsSource.indexOf("export function getReadingDayAudit("),
  analyticsSource.indexOf("export function buildSystemReadingChartSeries("),
).replace("export function", "function");
const chart = evaluate(chartHelpers + auditSource, {
  toSafeStr: (value) => String(value ?? ""),
  normalizeToVietnamDateIso: (value) => /^\d{4}-\d{2}-\d{2}$/.test(value || "") ? value : "",
  sanitizeDailyHistoryMinutes: (value) => Number(value) || 0,
  sanitizeSessionMinutes: (value) => Number(value) || 0,
  sanitizeSessionPages: (value) => Number(value) || 0,
});
const targetDay = "2026-12-06";
const auditRows = chart.getReadingDayAudit([
  { uid: "a", name: "a", currentStreak: 15, totalMinutes: 920, rawSessions: [{ minutes: 90 }], dailyHistory: { unknown: 830 } },
  { uid: "b", name: "b", rawSessions: [{ dateIso: targetDay, minutes: 53 }], dailyHistory: { [targetDay]: 53 } },
  { uid: "c", name: "c", dailyHistory: { [targetDay]: 18 } },
], targetDay);
assert.equal(auditRows.length, 2);
assert.equal(auditRows[0].minutes, 53);
assert.equal(auditRows[0].sessions.length, 1);
assert.equal(auditRows[1].minutes, 18);
assert.equal(auditRows[1].sessions.length, 0);
console.log("PASS: undated data cannot inflate today, and dated profile history does not fabricate sessions.");

const weeklyHelpers = analyticsSource.slice(
  analyticsSource.indexOf("function buildWeeklyBucketsFromDayAggregate("),
  analyticsSource.indexOf("export function getReadingDayAudit("),
).replaceAll("export function", "function");
const systemChartSource = analyticsSource.slice(
  analyticsSource.indexOf("export function buildSystemReadingChartSeries("),
  analyticsSource.indexOf("// HÀM ĐỐI CHIẾU ĐA KHÓA LINH HOẠT"),
).replaceAll("export function", "function");
const shiftDateIso = (dateIso, deltaDays) => {
  const [y, m, d] = dateIso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
};
const weeklyChart = evaluate(chartHelpers + weeklyHelpers + systemChartSource, {
  toSafeStr: (value) => String(value ?? ""),
  normalizeToVietnamDateIso: (value) => /^\d{4}-\d{2}-\d{2}$/.test(value || "") ? value : "",
  getVietnamDateKey: (ref) => ref instanceof Date ? ref.toISOString().slice(0, 10) : String(ref || "2026-12-18"),
  shiftVietnamDateKey: shiftDateIso,
  formatDayChartLabel: (d) => ({ label: d, shortDate: d, fullDateLabel: d }),
  sanitizeDailyHistoryMinutes: (value) => Number(value) || 0,
  sanitizeSessionMinutes: (value) => Number(value) || 0,
  sanitizeSessionPages: (value) => Number(value) || 0,
});
const refDate = new Date("2026-12-18T12:00:00Z");
const week1Date = shiftDateIso("2026-12-18", -35); // oldest of 6 weeks (w = 5)
const week6Date = "2026-12-18"; // current week (w = 0)
const readerProfiles = [
  {
    uid: "u1",
    name: "Reader 1",
    rawSessions: [
      { id: "s1", dateIso: week1Date, minutes: 25, pagesRead: 20, bookTitle: "Book A" },
      { id: "s2", dateIso: week6Date, minutes: 40, pagesRead: 35, bookTitle: "Book B" },
    ],
    dailyHistory: { [week1Date]: 25, [week6Date]: 40 },
  },
];
const sysSeries = weeklyChart.buildSystemReadingChartSeries(readerProfiles, refDate);
assert.equal(sysSeries.weeklySeries6Weeks.length, 6);
assert.equal(sysSeries.weeklySeries4Weeks.length, 4);
assert.equal(sysSeries.weeklySeries6Weeks[0].weekKey, "Tuần 1");
assert.equal(sysSeries.weeklySeries6Weeks[0].minutes, 25);
assert.equal(sysSeries.weeklySeries6Weeks[5].weekKey, "Tuần này");
assert.equal(sysSeries.weeklySeries6Weeks[5].minutes, 40);
const userSeries6 = weeklyChart.buildContinuousWeeksSeries(readerProfiles[0].rawSessions, refDate, readerProfiles[0].dailyHistory, 6);
const userSeries4 = weeklyChart.buildContinuous4WeeksSeries(readerProfiles[0].rawSessions, refDate, readerProfiles[0].dailyHistory);
assert.equal(userSeries6.length, 6);
assert.equal(userSeries6[0].minutes, 25);
assert.equal(userSeries4.length, 4);
assert.equal(userSeries4[0].weekKey, "Tuần 1");
assert.equal(userSeries4[0].minutes, 0);
console.log("PASS: admin chart series expose 6 weeks cleanly while preserving 4-week reader series.");
