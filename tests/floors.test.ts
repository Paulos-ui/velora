import { test } from "node:test";
import assert from "node:assert/strict";
import { normalCdf, floorProbability, initialPriceBps, quoteFloor } from "../engines/floors.ts";

test("normal CDF matches reference values", () => {
  assert.ok(Math.abs(normalCdf(0) - 0.5) < 1e-7);
  assert.ok(Math.abs(normalCdf(1.96) - 0.9750021) < 1e-6);
  assert.ok(Math.abs(normalCdf(-1) - 0.1586553) < 1e-6);
});

test("floor at spot is slightly above 50% (lognormal skew)", () => {
  const p = floorProbability({ spot: 200, floor: 200, sigma: 0.7, years: 7 / 365 });
  assert.ok(p > 0.5 && p < 0.55, String(p));
});

test("worked example: SOL 20% below spot, 70% vol, 7 days", () => {
  const p = floorProbability({ spot: 200, floor: 160, sigma: 0.7, years: 7 / 365 });
  // d2 = (ln 1.25 − 0.0047) / 0.0969 ≈ 2.25 → N(−2.25) ≈ 0.012
  assert.ok(p > 0.008 && p < 0.02, String(p));
});

test("lower floor is cheaper; longer expiry is dearer", () => {
  const base = { spot: 100, sigma: 0.6, years: 14 / 365 };
  assert.ok(floorProbability({ ...base, floor: 80 }) < floorProbability({ ...base, floor: 90 }));
  assert.ok(floorProbability({ ...base, floor: 80, years: 30 / 365 }) > floorProbability({ ...base, floor: 80 }));
});

test("initial price clamps to PREDICT bounds", () => {
  assert.equal(initialPriceBps(0.0001), 100);
  assert.equal(initialPriceBps(0.9999), 9900);
  assert.equal(initialPriceBps(0.1234), 1234);
});

test("quote: max loss equals premium plus fee", () => {
  const q = quoteFloor({ price: 0.1, payoutUsd: 500 });
  assert.equal(q.premium, 50);
  assert.equal(q.fee, 1);
  assert.equal(q.maxLoss, 51);
  assert.throws(() => quoteFloor({ price: 0, payoutUsd: 10 }));
});

test("rejects bad inputs", () => {
  assert.throws(() => floorProbability({ spot: 0, floor: 1, sigma: 1, years: 1 }));
});
