import assert from "node:assert/strict";
import { calculateStreak } from "../src/utils/readingAnalytics";

// 1. Historical days strictly before 2026-12-06 keep legacy (>= 1 min) streak qualification ("giữ chuỗi cũ").
assert.equal(
  calculateStreak({
    dailyHistory: {
      "2026-12-04": 10,
      "2026-12-05": 12,
      "2026-12-06": 19,
    },
    todayKey: "2026-12-06",
  }),
  2
);
assert.equal(
  calculateStreak({
    dailyHistory: {
      "2026-12-04": 10,
      "2026-12-05": 12,
      "2026-12-06": 20,
    },
    todayKey: "2026-12-06",
  }),
  3
);
// Missing 2026-12-05 (0 min) still breaks the historical streak to 0.
assert.equal(
  calculateStreak({
    dailyHistory: {
      "2026-12-04": 15,
      "2026-12-06": 19,
    },
    todayKey: "2026-12-06",
    lastReadDate: "2026-12-04",
    fallbackStreak: 5,
  }),
  0
);

// 2. From 2026-12-06 onward: 19 minutes does not earn a streak point; 20 minutes earns 1.
assert.equal(
  calculateStreak({
    dailyHistory: { "2026-12-06": 19 },
    todayKey: "2026-12-06",
  }),
  0
);
assert.equal(
  calculateStreak({
    dailyHistory: { "2026-12-06": 20 },
    todayKey: "2026-12-06",
  }),
  1
);

// 3. Three consecutive days >= 20 min from 2026-12-06 onward => 3.
assert.equal(
  calculateStreak({
    dailyHistory: {
      "2026-12-06": 25,
      "2026-12-07": 20,
      "2026-12-08": 30,
    },
    todayKey: "2026-12-08",
  }),
  3
);

// 4. Today 10 min, yesterday & day before >= 20 min => preserves 2 until midnight.
assert.equal(
  calculateStreak({
    dailyHistory: {
      "2026-12-06": 25,
      "2026-12-07": 20,
      "2026-12-08": 10,
    },
    todayKey: "2026-12-08",
  }),
  2
);

// 5. Strict 1-day break on >= 2026-12-06: reading 15 min on 2026-12-07 breaks streak to 0 even with fallbackStreak.
assert.equal(
  calculateStreak({
    dailyHistory: {
      "2026-12-06": 30,
      "2026-12-07": 15,
    },
    todayKey: "2026-12-08",
    lastReadDate: "2026-12-06",
    fallbackStreak: 7,
  }),
  0
);

// 6. After missing 2026-12-07 (<20 min), reaching 20 min on 2026-12-08 starts fresh at 1 (never resurrects 7).
assert.equal(
  calculateStreak({
    dailyHistory: {
      "2026-12-06": 30,
      "2026-12-07": 15,
      "2026-12-08": 25,
    },
    todayKey: "2026-12-08",
    lastReadDate: "2026-12-06",
    fallbackStreak: 7,
  }),
  1
);

// 7. Bridged outage date keeps streak intact without adding a fake day.
assert.equal(
  calculateStreak({
    dailyHistory: {
      "2026-12-06": 30,
      "2026-12-08": 25,
    },
    bridgedOutageDates: ["2026-12-07"],
    todayKey: "2026-12-08",
  }),
  2
);

// 8. Manual streak base advances strictly for consecutive days >= 20 min and breaks if a day is missed.
assert.equal(
  calculateStreak({
    dailyHistory: {
      "2026-12-07": 25,
      "2026-12-08": 20,
    },
    manualStreakBase: { streak: 10, baseDate: "2026-12-06" },
    todayKey: "2026-12-08",
  }),
  12
);
assert.equal(
  calculateStreak({
    dailyHistory: {
      "2026-12-08": 20,
    },
    manualStreakBase: { streak: 10, baseDate: "2026-12-06" },
    todayKey: "2026-12-08",
  }),
  1
);

console.log("Passed all calculateStreak grandfathering & strict 20-min tests.");
