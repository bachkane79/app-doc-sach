import assert from "node:assert/strict";
import { calculateStreak } from "../src/utils/readingAnalytics";

const todayKey = "2026-12-06";

// 1. 19 minutes on today does not earn a streak point; 20 minutes earns 1.
assert.equal(
  calculateStreak({
    dailyHistory: { [todayKey]: 19 },
    todayKey,
  }),
  0
);
assert.equal(
  calculateStreak({
    dailyHistory: { [todayKey]: 20 },
    todayKey,
  }),
  1
);

// 2. Three consecutive days >= 20 min => 3.
assert.equal(
  calculateStreak({
    dailyHistory: {
      "2026-12-04": 25,
      "2026-12-05": 20,
      "2026-12-06": 30,
    },
    todayKey,
  }),
  3
);

// 3. Today 0 or 10 min, yesterday and day before >= 20 min => preserves 2 until midnight.
assert.equal(
  calculateStreak({
    dailyHistory: {
      "2026-12-04": 25,
      "2026-12-05": 20,
      "2026-12-06": 10,
    },
    todayKey,
  }),
  2
);

// 4. Strict 1-day break: missed yesterday (or only read 15 min yesterday) breaks streak to 0, even with fallbackStreak.
assert.equal(
  calculateStreak({
    dailyHistory: {
      "2026-12-04": 30,
      "2026-12-05": 15,
    },
    todayKey,
    lastReadDate: "2026-12-04",
    fallbackStreak: 7,
  }),
  0
);

// 5. After missing yesterday, reading >= 20 min today starts fresh at 1 (never resurrects 7).
assert.equal(
  calculateStreak({
    dailyHistory: {
      "2026-12-04": 30,
      "2026-12-05": 15,
      "2026-12-06": 25,
    },
    todayKey,
    lastReadDate: "2026-12-04",
    fallbackStreak: 7,
  }),
  1
);

// 6. Bridged outage date keeps streak intact without adding a fake day.
assert.equal(
  calculateStreak({
    dailyHistory: {
      "2026-12-04": 30,
      "2026-12-06": 25,
    },
    bridgedOutageDates: ["2026-12-05"],
    todayKey,
  }),
  2
);

// 7. Manual streak base advances strictly for consecutive days >= 20 min and breaks if a day is missed.
assert.equal(
  calculateStreak({
    dailyHistory: {
      "2026-12-05": 25,
      "2026-12-06": 20,
    },
    manualStreakBase: { streak: 10, baseDate: "2026-12-04" },
    todayKey,
  }),
  12
);
assert.equal(
  calculateStreak({
    dailyHistory: {
      "2026-12-06": 20,
    },
    manualStreakBase: { streak: 10, baseDate: "2026-12-04" },
    todayKey,
  }),
  1
);

console.log("Passed all calculateStreak 20-min & strict 1-day break tests.");
