import { test } from "node:test";
import assert from "node:assert/strict";
import { cents, departs, marketHref } from "../lib/board/format.ts";

test("cents rounds and marks extremes", () => {
  assert.equal(cents(0.62), "62¢");
  assert.equal(cents(0.004), "<1¢");
  assert.equal(cents(0.995), ">99¢");
  assert.equal(cents(null), "--");
});

test("departs counts down like a board", () => {
  const now = Date.parse("2026-12-04T00:00:00Z");
  assert.equal(departs("2026-12-06T04:00:00Z", now), "2D 04H");
  assert.equal(departs("2026-12-04T05:12:00Z", now), "05H 12M");
  assert.equal(departs("2026-12-03T00:00:00Z", now), "CLOSED");
  assert.equal(departs(null, now), "OPEN");
});

test("marketHref encodes ids from any venue", () => {
  assert.equal(marketHref({ venue: "predict", id: "1hT4RUt8" }), "/markets/predict/1hT4RUt8");
  assert.equal(marketHref({ venue: "bayse", id: "a b/c" }), "/markets/bayse/a%20b%2Fc");
});
