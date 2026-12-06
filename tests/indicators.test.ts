import { test } from "node:test";
import assert from "node:assert/strict";
import { bollinger, ema, macd, rsi, sma, vwap } from "../lib/chart/indicators.ts";
import { regroup } from "../lib/chart/candles.ts";

const close = (a: number, b: number) => Math.abs(a - b) < 1e-9;

test("sma averages the trailing window", () => {
  assert.deepEqual(sma([1, 2, 3, 4, 5], 3), [null, null, 2, 3, 4]);
});

test("ema seeds with the sma then smooths", () => {
  const out = ema([1, 2, 3, 4, 5], 3);
  assert.deepEqual(out.slice(0, 3), [null, null, 2]);
  assert.ok(close(out[3]!, 3) && close(out[4]!, 4));
});

test("bollinger bands collapse on a flat series", () => {
  const { mid, upper, lower } = bollinger([5, 5, 5, 5], 2, 2);
  assert.equal(mid[3], 5);
  assert.equal(upper[3], 5);
  assert.equal(lower[3], 5);
});

test("rsi is 100 on a rising series and 0 on a falling one", () => {
  const up = Array.from({ length: 20 }, (_, i) => i + 1);
  assert.equal(rsi(up, 14)[19], 100);
  assert.equal(rsi([...up].reverse(), 14)[19], 0);
  assert.equal(rsi(up, 14)[13], null);
});

test("macd histogram is line minus signal", () => {
  const values = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 4) * 5);
  const { line, signal, hist } = macd(values);
  const i = 59;
  assert.ok(close(hist[i]!, line[i]! - signal[i]!));
  assert.equal(signal[25], null);
});

test("vwap restarts each UTC day", () => {
  const bars = [
    { time: 0, high: 2, low: 2, close: 2, volume: 1 },
    { time: 60, high: 4, low: 4, close: 4, volume: 1 },
    { time: 86400, high: 10, low: 10, close: 10, volume: 5 },
  ];
  assert.deepEqual(vwap(bars), [2, 3, 10]);
});

test("regroup joins 1h bars into aligned 4h bars", () => {
  const h = (t: number, o: number, c: number) => ({ time: t * 3600, open: o, high: Math.max(o, c) + 1, low: Math.min(o, c) - 1, close: c, volume: 1 });
  const out = regroup([h(3, 9, 10), h(4, 10, 11), h(5, 11, 12), h(6, 12, 8), h(7, 8, 9), h(8, 9, 9)], 4 * 3600);
  assert.equal(out.length, 3);
  assert.deepEqual(out[1], { time: 4 * 3600, open: 10, high: 13, low: 7, close: 9, volume: 4 });
});
