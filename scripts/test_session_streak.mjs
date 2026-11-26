import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import { sessionStreakFloor } from '../src/utils/sessionStreak.ts';

// Partial history containing only today's session must not erase a saved streak.
assert.equal(Math.max(1, sessionStreakFloor(12, '2026-11-26', '2026-11-26', '2026-11-26')), 12);
// A new day advances once; subsequent checkpoints on that day do not advance again.
assert.equal(sessionStreakFloor(12, '2026-11-25', '2026-11-26', '2026-11-26'), 13);
assert.equal(sessionStreakFloor(13, '2026-11-26', '2026-11-26', '2026-11-26'), 13);
assert.equal(sessionStreakFloor(12, '2026-12-31', '2027-01-01', '2027-01-01'), 13);
assert.equal(sessionStreakFloor(12, '2028-02-29', '2028-03-01', '2028-03-01'), 13);
// A real gap starts at one; older backfilled sessions preserve the current count.
assert.equal(sessionStreakFloor(12, '2026-11-20', '2026-11-26', '2026-11-26'), 1);
assert.equal(sessionStreakFloor(12, '2026-11-26', '2026-11-24', '2026-11-26'), 12);
assert.equal(sessionStreakFloor(0, '', '2026-11-26', '2026-11-26'), 1);

// Exercise the actual session reducer with an incomplete history response.
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const reducerSource = app.slice(
  app.indexOf('function applyReadingSessionToStats('),
  app.indexOf('function recoverAccountReadingStatsAndStreak(')
);
let observedDates;
const context = vm.createContext({
  sessionStreakFloor,
  getLocalTodayDateStr: () => '2026-11-26',
  calculateStreak: ({ activeDateKeys }) => {
    observedDates = [...activeDateKeys];
    return 1; // Only today's detail has arrived; the saved aggregate is older.
  },
});
vm.runInContext(stripTypeScriptTypes(reducerSource), context);
const apply = context.applyReadingSessionToStats;
const saved = { currentStreak: 12, longestStreak: 12, lastReadDate: '2026-11-25', activeDates: ['2026-11-25'] };
const first = apply(saved, 1, 1).nextStats;
assert.equal(first.currentStreak, 13);
assert.ok(observedDates.includes('2026-11-25'));
assert.equal(apply(first, 1, 1).nextStats.currentStreak, 13);
assert.equal(apply({ ...saved, lastReadDate: '2026-11-20' }, 1, 1).nextStats.currentStreak, 1);
const backfill = apply(first, 1, 1, undefined, '2026-11-24').nextStats;
assert.equal(backfill.currentStreak, 13);
assert.equal(backfill.lastReadDate, '2026-11-26');
console.log('Passed 8 helper checks and 6 session reducer regression checks.');
