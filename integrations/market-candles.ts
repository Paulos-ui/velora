import "server-only";
import { z } from "zod";
import type { Interval } from "@/lib/chart/intervals";
import { regroup, type ExchangeCandle } from "@/lib/chart/candles";

/**
 * Exchange candles (with volume) for the perps chart, from Coinbase Exchange's public market data.
 * Coinbase serves at most 300 bars per call, so longer histories are read in pages and joined.
 * 4h bars are built from 1h bars because Coinbase has no 4h granularity.
 */
type Asset = "SOL" | "ETH" | "BTC";

const spec: Record<Interval, { seconds: number; pages: number; group: number; ttl: number }> = {
  "1m": { seconds: 60, pages: 4, group: 1, ttl: 8 },
  "5m": { seconds: 300, pages: 4, group: 1, ttl: 20 },
  "15m": { seconds: 900, pages: 4, group: 1, ttl: 45 },
  "1h": { seconds: 3600, pages: 4, group: 1, ttl: 90 },
  "4h": { seconds: 3600, pages: 6, group: 4, ttl: 180 },
  "1d": { seconds: 86400, pages: 4, group: 1, ttl: 600 },
};
const PAGE = 300;
const row = z.tuple([z.number(), z.number(), z.number(), z.number(), z.number(), z.number()]);
const rows = z.array(row);

async function page(asset: Asset, seconds: number, start: number, end: number) {
  const url = new URL(`https://api.exchange.coinbase.com/products/${asset}-USD/candles`);
  url.searchParams.set("granularity", String(seconds));
  url.searchParams.set("start", new Date(start * 1000).toISOString());
  url.searchParams.set("end", new Date(end * 1000).toISOString());
  const response = await fetch(url, { headers: { accept: "application/json", "user-agent": "velora-chart" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!response.ok) throw new Error(`Candles unavailable (${response.status}).`);
  // Coinbase rows are [time, low, high, open, close, volume], newest first.
  return rows.parse(await response.json()).map(([time, low, high, open, close, volume]) => ({ time, open, high, low, close, volume }));
}

const cache = new Map<string, { at: number; value: Promise<ExchangeCandle[]> }>();

export function exchangeCandles(asset: Asset, interval: Interval): Promise<ExchangeCandle[]> {
  const key = `${asset}:${interval}`;
  const s = spec[interval];
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < s.ttl * 1000) return hit.value;
  const value = (async () => {
    const now = Math.floor(Date.now() / 1000);
    const end = now - (now % s.seconds) + s.seconds;
    const span = PAGE * s.seconds;
    const pages = await Promise.all(Array.from({ length: s.pages }, (_, i) => page(asset, s.seconds, end - (i + 1) * span, end - i * span)));
    const byTime = new Map<number, ExchangeCandle>();
    // Coinbase can return a flat placeholder for the bucket that hasn't opened yet; drop anything in the future.
    for (const bar of pages.flat()) if (bar.time <= now) byTime.set(bar.time, bar);
    const sorted = [...byTime.values()].sort((a, b) => a.time - b.time);
    if (sorted.length === 0) throw new Error("No candles returned.");
    return s.group > 1 ? regroup(sorted, s.seconds * s.group) : sorted;
  })();
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  return value;
}
