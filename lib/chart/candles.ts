export type ExchangeCandle = { time: number; open: number; high: number; low: number; close: number; volume: number };

/** Joins consecutive bars into buckets of `bucketSeconds`, aligned to UTC multiples of the bucket. Input must be oldest first. */
export function regroup(bars: ExchangeCandle[], bucketSeconds: number): ExchangeCandle[] {
  const out: ExchangeCandle[] = [];
  for (const bar of bars) {
    const start = bar.time - (bar.time % bucketSeconds);
    const last = out[out.length - 1];
    if (last && last.time === start) {
      last.high = Math.max(last.high, bar.high);
      last.low = Math.min(last.low, bar.low);
      last.close = bar.close;
      last.volume += bar.volume;
    } else out.push({ ...bar, time: start });
  }
  return out;
}
