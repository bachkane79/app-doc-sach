import assert from 'node:assert/strict';
import { activeSegmentMs, completedReadingMinutes } from '../src/utils/activeReadingTime.ts';
assert.equal(activeSegmentMs(null, 10000, 9000, 0), 0);
assert.equal(activeSegmentMs(0, 1000, 750, 0), 1000);
assert.equal(activeSegmentMs(0, 3_600_000, 1000, 0), 3000);
assert.equal(activeSegmentMs(0, 200_000, 199_750, 0), 180_000);
assert.equal(activeSegmentMs(5000, 4000, 5000, 5000), 0);
for (const [seconds, minutes] of [[0,0],[5,0],[59,0],[60,1],[119,1],[120,2],[5400,90],[99999,90],[NaN,0],[Infinity,0]]) {
  assert.equal(completedReadingMinutes(seconds), minutes);
}
console.log('PASS: idle, suspended tabs, AFK deadline, clock rollback, whole minutes and session cap.');

// Exercise the actual paper finish handler: a short session must leave running
// state even when validation blocks moving to verification.
const { readFileSync } = await import('node:fs');
const { stripTypeScriptTypes } = await import('node:module');
const vm = await import('node:vm');
const paperSource = readFileSync(new URL('../src/components/PaperBookCameraModal.tsx', import.meta.url), 'utf8');
const begin = paperSource.indexOf('  const handleFinishCameraAndMoveToVerification =');
const finish = paperSource.indexOf('  // Nút ', begin);
const context = vm.createContext({
  bookTitle: 'Test book', elapsedSeconds: 4, sessionState: 'running',
  activeStartTimestampRef: { current: 1000 }, accumulatedSecondsRef: { current: 4 },
  lastPaperTickRef: { current: 1000 }, lastPaperInteractionRef: { current: 1000 },
  activeSegmentMs, Date: { now: () => 1000 },
  setElapsedSeconds() {}, setSessionState: state => { context.nextState = state; },
  showToast() {}, setWizardStep: step => { context.nextStep = step; },
});
vm.runInContext(stripTypeScriptTypes(paperSource.slice(begin, finish)) + '\nhandleFinishCameraAndMoveToVerification();', context);
assert.equal(context.nextState, 'paused');
assert.equal(context.activeStartTimestampRef.current, null);
assert.equal(context.nextStep, undefined);
console.log('PASS: paper finish below one minute pauses safely and cannot claim credit.');

// A verification submitted after midnight retains the date captured by Finish.
const finishedAt = Date.parse("2026-12-04T23:59:55+07:00");
const submittedAt = Date.parse("2026-12-05T00:05:00+07:00");
const sessionDateLine = paperSource.match(/const readingDate = getVietnamDateKey\(readingFinishedAtRef[^\n]+/)[0];
const dateContext = vm.createContext({
  readingFinishedAtRef: { current: finishedAt }, Date: { now: () => submittedAt },
  getVietnamDateKey: value => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).format(value),
});
assert.equal(vm.runInContext(sessionDateLine + "\nreadingDate", dateContext), "2026-12-04");
console.log("PASS: delayed verification keeps the reading finish date.");
