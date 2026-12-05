import { test } from "node:test";
import assert from "node:assert/strict";
import { tradingStreak } from "../lib/streak.ts";

const today = new Date("2026-12-05T12:00:00Z");

test("counts consecutive days ending today", () => {
  assert.equal(tradingStreak(["2026-12-05T01:00:00Z", "2026-12-04T22:00:00Z", "2026-12-03T09:00:00Z"], today), 3);
});

test("a streak survives until the end of the next day", () => {
  assert.equal(tradingStreak(["2026-12-04T10:00:00Z", "2026-12-03T10:00:00Z"], today), 2);
});

test("a gap breaks it; no trades is zero", () => {
  assert.equal(tradingStreak(["2026-12-03T10:00:00Z"], today), 0);
  assert.equal(tradingStreak([], today), 0);
  assert.equal(tradingStreak(["2026-12-05T10:00:00Z", "2026-12-03T10:00:00Z"], today), 1);
});
