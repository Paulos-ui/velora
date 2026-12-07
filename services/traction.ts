import "server-only";
import { Redis } from "@upstash/redis";
import { predictMarkets } from "@/integrations/predict";
import { marketTrades, type MarketTrade } from "@/integrations/predict-activity";
import { predictRows } from "@/integrations/venues/predict";
import { adminWallets } from "@/lib/server/admin";
import { hasRedis } from "@/lib/server/redis-env";

export type Traction = {
  /** Velora-created PREDICT markets: all, and those open for trading now. */
  markets: number;
  open: number;
  /** Swaps on those markets, read from Solana. */
  trades: number;
  /** Distinct wallets that traded, Velora's own admin wallets left out. */
  traders: number;
  /** USDC that changed hands in those swaps. */
  volumeUsd: number;
  lastTradeAt: string | null;
  /** Public address that created the markets, so anyone can check them on Solscan. */
  creator: string | null;
  observedAt: string;
};

const KEY = "velora:traction:v1";
const FRESH_MS = 120_000;
let memory: Traction | null = null;
let inflight: Promise<Traction> | null = null;

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

async function compute(): Promise<Traction> {
  const admins = adminWallets();
  const [{ markets }, board] = await Promise.all([predictMarkets(), predictRows()]);
  const ours = markets.filter((m) => admins.includes(m.authority));
  // Counted as the board shows them: a question created twice is one market.
  const listed = board.filter((r) => r.byVelora);
  const perMarket = await mapLimit(ours, 5, (m) => marketTrades(m.id, 300).catch((): MarketTrade[] => []));
  const trades = perMarket.flat();
  const adminSet = new Set(admins);
  return {
    markets: listed.length,
    open: listed.filter((r) => r.tradable).length,
    trades: trades.length,
    traders: new Set(trades.map((t) => t.wallet).filter((w) => !adminSet.has(w))).size,
    volumeUsd: Math.round(trades.reduce((s, t) => s + t.usd, 0) * 100) / 100,
    lastTradeAt: trades.reduce<string | null>((latest, t) => (!latest || t.at > latest ? t.at : latest), null),
    creator: ours[0]?.authority ?? admins[0] ?? null,
    observedAt: new Date().toISOString(),
  };
}

/** On-chain traction of Velora's own markets, refreshed at most every two minutes and shared through Redis. */
export async function loadTraction(): Promise<Traction> {
  const redis = hasRedis() ? Redis.fromEnv() : undefined;
  let cached = memory;
  if (redis) {
    try {
      cached = (await redis.get<Traction>(KEY)) ?? cached;
    } catch {
      // Cache is optional; fall through to a fresh read.
    }
  }
  if (cached && Date.now() - Date.parse(cached.observedAt) < FRESH_MS) return cached;
  inflight ??= compute()
    .then(async (fresh) => {
      memory = fresh;
      if (redis) await redis.set(KEY, fresh, { ex: 3600 }).catch(() => undefined);
      return fresh;
    })
    .finally(() => {
      inflight = null;
    });
  try {
    return await inflight;
  } catch (error) {
    if (cached) return cached;
    throw error;
  }
}
