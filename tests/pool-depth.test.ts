import { test } from "node:test";
import assert from "node:assert/strict";
import { largestBuy, quickAmounts } from "../engines/pool-depth.ts";

/** A pool whose average price rises in a straight line with trade size: price · 1.02 · (1 + raw / depth). */
const pool = (price: number, depth: number) => (raw: number) => raw / (price * 1.02 * (1 + raw / depth));

test("largest buy stops at the impact limit, rounded down to a cent", () => {
  // 20% impact is reached at a fifth of the depth: $1.
  const max = largestBuy(pool(0.28, 5_000_000), 0.28);
  assert.ok(max === 1_000_000 || max === 990_000, String(max));
});

test("a pool ten times deeper takes a buy ten times larger", () => {
  const small = largestBuy(pool(0.28, 5_050_000), 0.28);
  const large = largestBuy(pool(0.28, 50_500_000), 0.28);
  assert.ok(Math.abs(large / small - 10) < 0.11, `${small} ${large}`);
});

test("no suggestion when one cent already moves the price too far", () => {
  assert.equal(largestBuy(pool(0.5, 1_000), 0.5), 0);
  assert.equal(largestBuy(() => 0, 0.5), 0);
  assert.equal(largestBuy(pool(0.5, 1e6), 0), 0);
});

test("quick amounts fit the pool", () => {
  assert.deepEqual(quickAmounts(null), [1, 5, 10, 25]);
  assert.deepEqual(quickAmounts(400), [1, 5, 10, 25]);
  assert.deepEqual(quickAmounts(0.08), [0.01, 0.02, 0.05, 0.08]);
  assert.deepEqual(quickAmounts(6), [1, 2, 5, 6]);
  assert.deepEqual(quickAmounts(0.01), [0.01]);
  assert.deepEqual(quickAmounts(0), []);
});
