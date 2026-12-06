import "server-only";
import { z } from "zod";
import { perpAssets, type PerpAsset } from "./jupiter-perps";

/**
 * Jupiter's public Perpetuals API: 24h market stats, pool borrow rates and liquidity, and a wallet's
 * filled trades (opens, closes, liquidations) with Jupiter's own fee and PnL figures.
 */
const base = "https://perps-api.jup.ag/v1";
const num = z.union([z.string(), z.number()]).transform(Number);
const optNum = z.union([z.string(), z.number()]).nullish().transform((v) => (v == null ? null : Number(v)));

const cache = new Map<string, { at: number; value: Promise<unknown> }>();
function cached<T>(key: string, ms: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.value as Promise<T>;
  const value = load();
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  if (cache.size > 500) cache.delete(cache.keys().next().value as string);
  return value;
}

async function get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(8_000), cache: "no-store" });
  if (!response.ok) throw new Error(`Jupiter Perps API returned ${response.status}.`);
  return schema.parse(await response.json());
}

const statsSchema = z.object({ price: num, priceChange24H: num, priceHigh24H: num, priceLow24H: num, volume: num });
const poolSchema = z.object({
  longAvailableLiquidity: num,
  longBorrowRatePercent: num,
  longUtilizationPercent: num,
  shortAvailableLiquidity: num,
  shortBorrowRatePercent: num,
  shortUtilizationPercent: num,
  openFeePercent: num,
});

/** Price, 24h change, high, low and volume, plus each side's hourly borrow rate and free liquidity. */
export function marketStats(asset: PerpAsset) {
  const mint = perpAssets[asset].mint;
  return cached(`stats:${asset}`, 15_000, async () => {
    const [stats, pool] = await Promise.all([get(`/market-stats?mint=${mint}`, statsSchema), get(`/pool-info?mint=${mint}`, poolSchema)]);
    return {
      asset,
      price: stats.price,
      change24h: stats.priceChange24H,
      high24h: stats.priceHigh24H,
      low24h: stats.priceLow24H,
      volume24h: stats.volume,
      openFeePercent: pool.openFeePercent,
      long: { borrowPerHour: pool.longBorrowRatePercent, utilization: pool.longUtilizationPercent, available: pool.longAvailableLiquidity },
      short: { borrowPerHour: pool.shortBorrowRatePercent, utilization: pool.shortUtilizationPercent, available: pool.shortAvailableLiquidity },
      observedAt: new Date().toISOString(),
    };
  });
}

const tradeSchema = z.object({
  positionName: z.string(),
  side: z.string(),
  action: z.string(),
  orderType: z.string().nullish(),
  price: num,
  size: num,
  fee: optNum,
  pnl: optNum,
  pnlPercentage: optNum,
  collateralUsdDelta: optNum,
  txHash: z.string(),
  createdTime: z.number(),
});
const tradesSchema = z.object({ dataList: z.array(tradeSchema), count: z.number() });

export type PerpTrade = {
  market: string;
  side: "long" | "short";
  action: string;
  orderType: string | null;
  price: number;
  sizeUsd: number;
  feeUsd: number | null;
  pnlUsd: number | null;
  pnlPercent: number | null;
  collateralDelta: number | null;
  signature: string;
  at: string;
};

/** The wallet's latest filled Jupiter Perps trades, newest first. Public on-chain history. */
export function perpTrades(wallet: string, limit = 50) {
  return cached(`trades:${wallet}:${limit}`, 10_000, async () => {
    const body = await get(`/trades?walletAddress=${wallet}&start=0&end=${limit}`, tradesSchema);
    return body.dataList.map<PerpTrade>((t) => ({
      market: t.positionName,
      side: t.side === "short" ? "short" : "long",
      action: t.action,
      orderType: t.orderType ?? null,
      price: t.price,
      sizeUsd: t.size,
      feeUsd: t.fee,
      pnlUsd: t.pnl,
      pnlPercent: t.pnlPercentage,
      collateralDelta: t.collateralUsdDelta,
      signature: t.txHash,
      at: new Date(t.createdTime * 1000).toISOString(),
    }));
  });
}
