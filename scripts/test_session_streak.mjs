import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import {
  MIN_STREAK_MINUTES_PER_DAY,
  minStreakMinutesForDate,
} from '../src/utils/activeReadingTime.ts';
import { resolveProfileStreak } from '../src/db/statsMerge.ts';
import {
  isStreakUnbrokenAsOf,
  preserveUnbrokenStreak,
  sessionStreakFloor,
} from '../src/utils/sessionStreak.ts';
import {
  getVietnamWeekDays,
  shiftVietnamDateKey,
} from '../src/utils/vietnamTime.ts';

assert.equal(MIN_STREAK_MINUTES_PER_DAY, 20);

// 1. Sub-20 minute sessions preserve an unbroken streak (yesterday or bridged) without advancing it.
assert.equal(sessionStreakFloor(12, '2026-11-25', '2026-11-26', '2026-11-26', 10), 12);
assert.equal(sessionStreakFloor(12, '2026-11-25', '2026-11-26', '2026-11-26', 19), 12);

// 2. Reaching >= 20 cumulative minutes today advances yesterday's streak by +1; extra sessions same day do not re-increment.
assert.equal(sessionStreakFloor(12, '2026-11-25', '2026-11-26', '2026-11-26', 20), 13);
assert.equal(sessionStreakFloor(13, '2026-11-26', '2026-11-26', '2026-11-26', 25), 13);
assert.equal(sessionStreakFloor(12, '2026-12-31', '2027-01-01', '2027-01-01', 20), 13);
assert.equal(sessionStreakFloor(12, '2028-02-29', '2028-03-01', '2028-03-01', 20), 13);

// 3. Strict 1-day break: missing 1 unbridged day (yesterday < 20 min) breaks streak to 0 (<20 min) or 1 (>=20 min).
assert.equal(sessionStreakFloor(12, '2026-11-24', '2026-11-26', '2026-11-26', 15), 0);
assert.equal(sessionStreakFloor(12, '2026-11-24', '2026-11-26', '2026-11-26', 20), 1);
assert.equal(sessionStreakFloor(12, '2026-11-20', '2026-11-26', '2026-11-26', 20), 1);

// 4. Admin-bridged outage date keeps streak unbroken without adding fake days.
const bridged = new Set(['2026-11-25']);
assert.equal(isStreakUnbrokenAsOf('2026-11-24', '2026-11-26', bridged), true);
assert.equal(sessionStreakFloor(12, '2026-11-24', '2026-11-26', '2026-11-26', 10, bridged), 12);
assert.equal(sessionStreakFloor(12, '2026-11-24', '2026-11-26', '2026-11-26', 20, bridged), 13);

// 5. Backfilled older sessions & initial 0 -> 1 transitions (including when today=sessionDate < lastReadDate).
assert.equal(sessionStreakFloor(12, '2026-11-26', '2026-11-24', '2026-11-26', 30), 12);
assert.equal(sessionStreakFloor(12, '2026-12-06', '2026-12-03', '2026-12-03', 25), 12);
assert.equal(sessionStreakFloor(12, '2026-12-06', '2026-12-05', '2026-12-05', 20), 12);
assert.equal(sessionStreakFloor(0, '2026-12-06', '2026-12-03', '2026-12-03', 25), 0);
assert.equal(sessionStreakFloor(0, '', '2026-11-26', '2026-11-26', 10), 0);
assert.equal(sessionStreakFloor(0, '', '2026-11-26', '2026-11-26', 20), 1);

// Exercise the actual session reducer in src/App.tsx.
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const reducerSource = app.slice(
  app.indexOf('function applyReadingSessionToStats('),
  app.indexOf('function recoverAccountReadingStatsAndStreak(')
);
let observedDates = [];
const context = vm.createContext({
  MIN_STREAK_MINUTES_PER_DAY,
  minStreakMinutesForDate,
  preserveUnbrokenStreak,
  sessionStreakFloor,
  getVietnamWeekDays,
  shiftVietnamDateKey,
  getLocalTodayDateStr: () => '2026-11-26',
  calculateStreak: ({ activeDateKeys, dailyHistory }) => {
    observedDates = [...activeDateKeys];
    return (Number(dailyHistory?.['2026-11-26']) || 0) >= 20 ? 1 : 0;
  },
});
vm.runInContext(stripTypeScriptTypes(reducerSource), context);
const apply = context.applyReadingSessionToStats;

const saved = {
  currentStreak: 12,
  longestStreak: 12,
  lastReadDate: '2026-11-25',
  activeDates: ['2026-11-25'],
};

// Under 60s (10s) adds 0 completed minutes and preserves yesterday's streak without advancing lastReadDate.
const subMinute = apply(saved, 0, 0, 10).nextStats;
assert.equal(subMinute.totalMinutesToday, 0);
assert.equal(subMinute.currentStreak, 12);
assert.equal(subMinute.lastReadDate, '2026-11-25');

// First 10-minute session today: < 20 min total -> streak stays 12 and lastReadDate stays yesterday.
const first10Min = apply(saved, 10, 5, 600).nextStats;
assert.equal(first10Min.totalMinutesToday, 10);
assert.equal(first10Min.currentStreak, 12);
assert.equal(first10Min.lastReadDate, '2026-11-25');
assert.equal(observedDates.includes('2026-11-26'), false);

// Second 10-minute session today (20 cumulative min): advances streak to 13 and lastReadDate to today.
const second10Min = apply(first10Min, 10, 5, 600).nextStats;
assert.equal(second10Min.totalMinutesToday, 20);
assert.equal(second10Min.currentStreak, 13);
assert.equal(second10Min.lastReadDate, '2026-11-26');
assert.equal(observedDates.includes('2026-11-26'), true);
assert.equal(observedDates.includes('2026-11-25'), true);

// Subsequent session same day does not advance past 13.
const extraSameDay = apply(second10Min, 5, 2, 300).nextStats;
assert.equal(extraSameDay.currentStreak, 13);

// Strict 1-day break: missing yesterday breaks 12 -> 0 on 10 min, then resets to 1 on 20 min.
const missedYesterday = {
  currentStreak: 12,
  longestStreak: 12,
  lastReadDate: '2026-11-24',
  activeDates: ['2026-11-24'],
};
const brokenSub20 = apply(missedYesterday, 10, 5, 600).nextStats;
assert.equal(brokenSub20.currentStreak, 0);
assert.equal(brokenSub20.lastReadDate, '2026-11-24');
const restartedAt20 = apply(brokenSub20, 10, 5, 600).nextStats;
assert.equal(restartedAt20.currentStreak, 1);
assert.equal(restartedAt20.lastReadDate, '2026-11-26');

// Backfilled old session does not disturb current streak or today's lastReadDate.
const backfill = apply(second10Min, 25, 10, 1500, '2026-11-23').nextStats;
assert.equal(backfill.currentStreak, 13);
assert.equal(backfill.lastReadDate, '2026-11-26');

// Server upsertUserProfile streak floor guard: split sessions crossing 20 min today
// must advance the streak even if client payload carries a stale incoming streak.
function computeServerNextStreak({
  existingStreak,
  existingLastRead,
  existingManualBase = null,
  deltaDateKey,
  dailyTotalOnDeltaDate,
  incomingStreak,
  incomingLastRead,
  hasIncomingStreak = true,
  forceExactStats = false,
  bridgedDates = new Set(),
}) {
  const existingAnchorDate = [existingLastRead || '', existingManualBase?.baseDate || '']
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()
    .pop() || '';
  const isUnbroken =
    !existingAnchorDate || isStreakUnbrokenAsOf(existingAnchorDate, deltaDateKey, bridgedDates);
  const basePrevStreak = Math.max(
    existingStreak,
    existingManualBase && existingManualBase.baseDate <= deltaDateKey
      ? existingManualBase.streak
      : 0
  );
  const effectivePreviousStreak = isUnbroken ? basePrevStreak : 0;
  const effectivePreviousDate = isUnbroken ? existingAnchorDate : '';
  const deltaStreakFloor =
    !(existingAnchorDate && deltaDateKey < existingAnchorDate)
      ? sessionStreakFloor(
          effectivePreviousStreak,
          effectivePreviousDate,
          deltaDateKey,
          deltaDateKey,
          dailyTotalOnDeltaDate,
          bridgedDates
        )
      : 0;
  const canTrustIncomingStreak =
    hasIncomingStreak && (forceExactStats || isUnbroken);
  const baseReadingStreak =
    canTrustIncomingStreak || forceExactStats
      ? resolveProfileStreak({
          previous: effectivePreviousStreak,
          previousDate: effectivePreviousDate,
          incoming: incomingStreak,
          incomingDate: incomingLastRead,
          hasIncoming: canTrustIncomingStreak,
          forceExact: forceExactStats,
        })
      : existingAnchorDate && deltaDateKey < existingAnchorDate && isUnbroken
        ? basePrevStreak
        : deltaStreakFloor;
  return forceExactStats
    ? baseReadingStreak
    : Math.max(baseReadingStreak, deltaStreakFloor);
}

// Split sessions (12 + 10 = 22 min) with stale incoming streak 3 advances 3 -> 4.
assert.equal(
  computeServerNextStreak({
    existingStreak: 3,
    existingLastRead: '2026-12-11',
    deltaDateKey: '2026-12-12',
    dailyTotalOnDeltaDate: 22,
    incomingStreak: 3,
    incomingLastRead: '2026-12-12',
  }),
  4
);

// Same split session but broken prior streak (lastReadDate = 2026-12-09) resets to 1 at 22 min.
assert.equal(
  computeServerNextStreak({
    existingStreak: 5,
    existingLastRead: '2026-12-09',
    deltaDateKey: '2026-12-12',
    dailyTotalOnDeltaDate: 22,
    incomingStreak: 5,
    incomingLastRead: '2026-12-12',
  }),
  1
);

// Backdated session (deltaDateKey < existingLastRead) keeps existing streak untouched.
assert.equal(
  computeServerNextStreak({
    existingStreak: 4,
    existingLastRead: '2026-12-12',
    deltaDateKey: '2026-12-10',
    dailyTotalOnDeltaDate: 30,
    incomingStreak: 4,
    incomingLastRead: '2026-12-12',
  }),
  4
);

// Admin-locked manualStreakBase survives older existingLastRead when unbroken, and breaks when skipped.
assert.equal(
  computeServerNextStreak({
    existingStreak: 7,
    existingLastRead: '2026-12-08',
    existingManualBase: { streak: 7, baseDate: '2026-12-12' },
    deltaDateKey: '2026-12-13',
    dailyTotalOnDeltaDate: 22,
    incomingStreak: 7,
    incomingLastRead: '2026-12-13',
  }),
  8
);
assert.equal(
  computeServerNextStreak({
    existingStreak: 7,
    existingLastRead: '2026-12-08',
    existingManualBase: { streak: 7, baseDate: '2026-12-11' },
    deltaDateKey: '2026-12-13',
    dailyTotalOnDeltaDate: 22,
    incomingStreak: 7,
    incomingLastRead: '2026-12-13',
  }),
  1
);

// Real calculateStreak from src/utils/readingAnalytics.ts: manualStreakBase & bridgedOutageDates continuity.
const analyticsSrc = readFileSync(new URL('../src/utils/readingAnalytics.ts', import.meta.url), 'utf8');
const streakCalcSrc = analyticsSrc
  .slice(
    analyticsSrc.indexOf('export function normalizeManualStreakBase('),
    analyticsSrc.indexOf('export function toLocalDateIso(')
  )
  .replaceAll('export function ', 'function ');
const calcCtx = vm.createContext({
  MIN_STREAK_MINUTES_PER_DAY,
  STREAK_20_MIN_EFFECTIVE_DATE: '2026-12-06',
  minStreakMinutesForDate,
  isStreakUnbrokenAsOf,
  shiftVietnamDateKey,
  getVietnamDateKey: (raw, fallback = '2026-12-13') => {
    if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return raw.trim();
    return fallback;
  },
});
vm.runInContext(stripTypeScriptTypes(streakCalcSrc), calcCtx);
const restoredLock = { streak: 7, baseDate: '2026-12-12', updatedAt: 1000 };
assert.equal(calcCtx.calculateStreak({ dailyHistory: {}, todayKey: '2026-12-12', manualStreakBase: restoredLock }), 7);
assert.equal(calcCtx.calculateStreak({ dailyHistory: {}, todayKey: '2026-12-13', manualStreakBase: restoredLock }), 7);
assert.equal(calcCtx.calculateStreak({ dailyHistory: { '2026-12-13': 20 }, todayKey: '2026-12-13', manualStreakBase: restoredLock }), 8);
assert.equal(calcCtx.calculateStreak({ dailyHistory: { '2026-12-13': 10 }, todayKey: '2026-12-14', manualStreakBase: restoredLock }), 0);
assert.equal(
  calcCtx.calculateStreak({
    dailyHistory: { '2026-12-10': 25, '2026-12-12': 25 },
    bridgedOutageDates: ['2026-12-11'],
    todayKey: '2026-12-13',
  }),
  2
);

// Real serializeUserRow from src/db/repository.ts strips stale rawPayload.readingStatsJson and emits authoritative SQL state.
const repoSrc = readFileSync(new URL('../src/db/repository.ts', import.meta.url), 'utf8');
const serializeSrc = repoSrc
  .slice(
    repoSrc.indexOf('export function serializeUserRow('),
    repoSrc.indexOf('export function serializeReadingSessionRow(')
  )
  .replace('export function serializeUserRow(', 'function serializeUserRow(');
const repoCtx = vm.createContext({ sanitizeDailyHistory: (x) => (x && typeof x === 'object' ? x : {}) });
vm.runInContext(stripTypeScriptTypes(serializeSrc), repoCtx);
const serializedRow = repoCtx.serializeUserRow({
  uid: 'khkt-cccd-012345678901',
  name: 'Doc Gia Test',
  email: 'test@example.com',
  cccdNumber: '012345678901',
  className: '8A',
  school: 'THCS',
  role: 'reader',
  totalMinutes: 180,
  totalPages: 144,
  readingStreak: 7,
  longestStreak: 7,
  lastReadDate: '2026-12-13',
  dailyHistory: { '2026-12-13': 30 },
  manualStreakBase: { streak: 7, baseDate: '2026-12-13', updatedAt: 2000 },
  adminOverride: { totalMinutes: 180, streak: 7, updatedAt: 2000 },
  bridgedOutageDates: ['2026-12-11'],
  readingStats: { totalMinutes: 180, currentStreak: 7, manualStreakBase: { streak: 99, baseDate: '2020-01-01' } },
  deviceRescueMeta: null,
  mergedIntoUid: '',
  rawPayload: { readingStatsJson: JSON.stringify({ totalMinutes: 0, currentStreak: 0, lastReadDate: '2020-01-01' }) },
  createdAt: new Date('2026-12-01T00:00:00Z'),
  updatedAt: new Date('2026-12-13T00:00:00Z'),
});
const reparsedJson = JSON.parse(serializedRow.readingStatsJson);
assert.equal(reparsedJson.totalMinutes, 180);
assert.equal(reparsedJson.currentStreak, 7);
assert.equal(reparsedJson.lastReadDate, '2026-12-13');
assert.equal(reparsedJson.manualStreakBase.streak, 7);
assert.deepEqual(reparsedJson.bridgedOutageDates, ['2026-12-11']);

console.log('Passed all 20-minute & strict 1-day break streak regression checks.');
