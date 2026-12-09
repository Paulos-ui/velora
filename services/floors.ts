import "server-only";
import { predictMarkets } from "@/integrations/predict";
import { priceRange, realisedVolatility, spotPrices, assets, type Asset } from "@/integrations/coingecko-data";
import { floorProbability } from "@/engines/floors";
import { adminWallets } from "@/lib/server/admin";

/**
 * Floors: PREDICT's price-threshold markets ("SOL -5% by Dec 4 16:00 UTC") read as downside
 * floors and upside ceilings, priced against CoinGecko.
 *
 * - Strike: CoinGecko price when the market opened × (1 ± move). This is Velora's reading of the
 *   market name; Velora's admin wallet, the market authority, resolves it on-chain.
 * - Fair value: digital option under a driftless lognormal with CoinGecko 30-day realised vol.
 * - Evidence: for closed markets, CoinGecko's price at expiry, compared with the on-chain result.
 */
export type FloorMarket = {
  id: string;
  name: string;
  asset: Asset;
  kind: "floor" | "ceiling";
  movePct: number;
  startAt: string;
  endAt: string;
  status: string;
  livePrice: number | null;
  reference: number | null;
  strike: number | null;
  fair: number | null;
  edge: number | null;
  evidence: { price: number; at: string; conditionMet: boolean } | null;
  onChainWinner: "yes" | "no" | null;
};

const pattern = /^(SOL|ETH|BTC)\s*([+-]\d+(?:\.\d+)?)%\s*by\s+(.+)$/i;
const priceAtCache = new Map<string, number | null>();

/** CoinGecko price nearest to `at`, from a ±1h window (5-minute data). Historical, so cached forever. */
export async function priceAt(asset: Asset, atSec: number) {
  const key = `${asset}:${atSec}`;
  if (priceAtCache.has(key)) return priceAtCache.get(key)!;
  const points = await priceRange(asset, atSec - 3600, atSec + 3600);
  const nearest = points.reduce<{ t: number; price: number } | null>((best, p) => (!best || Math.abs(p.t - atSec) < Math.abs(best.t - atSec) ? p : best), null);
  const value = nearest && Math.abs(nearest.t - atSec) <= 1800 ? nearest.price : null;
  if (atSec < Date.now() / 1000 - 600) priceAtCache.set(key, value);
  return value;
}

export async function loadFloors() {
  const { markets, observedAt } = await predictMarkets();
  // Only Velora's own floor markets, created by an admin wallet.
  const admins = new Set(adminWallets());
  const parsed = markets
    .filter((m) => admins.has(m.authority))
    .map((m) => ({ m, match: pattern.exec(m.name) }))
    .filter((x): x is { m: (typeof markets)[number]; match: RegExpExecArray } => Boolean(x.match))
    .slice(0, 12);

  const used = [...new Set(parsed.map((x) => x.match[1].toUpperCase() as Asset))];
  const [vols, spots] = await Promise.all([
    Promise.all(used.map(async (a) => [a, await realisedVolatility(a).catch(() => null)] as const)),
    spotPrices(used.map((a) => assets[a].id)).catch(() => null),
  ]);
  const sigma = new Map(vols.map(([a, v]) => [a, v?.sigma ?? null]));

  const rows: FloorMarket[] = [];
  for (const { m, match } of parsed) {
    const asset = match[1].toUpperCase() as Asset;
    const movePct = Number(match[2]);
    const kind = movePct < 0 ? "floor" : "ceiling";
    const start = Math.floor(Date.parse(m.startAt) / 1000);
    const end = Math.floor(Date.parse(m.endAt) / 1000);
    const reference = await priceAt(asset, start).catch(() => null);
    const strike = reference ? reference * (1 + movePct / 100) : null;
    const spot = spots?.data[assets[asset].id]?.usd ?? null;
    const s = sigma.get(asset) ?? null;
    const years = (end - Date.now() / 1000) / (365 * 86_400);

    let fair: number | null = null;
    if (m.status === "Open" && strike && spot && s && years > 0) {
      const below = floorProbability({ spot, floor: strike, sigma: s, years });
      fair = kind === "floor" ? below : 1 - below;
    }

    let evidence: FloorMarket["evidence"] = null;
    if (m.status !== "Open" && strike && end < Date.now() / 1000) {
      const close = await priceAt(asset, end).catch(() => null);
      if (close) evidence = { price: close, at: new Date(end * 1000).toISOString(), conditionMet: kind === "floor" ? close <= strike : close >= strike };
    }

    rows.push({
      id: m.id,
      name: m.name,
      asset,
      kind,
      movePct,
      startAt: m.startAt,
      endAt: m.endAt,
      status: m.status,
      livePrice: m.price,
      reference,
      strike,
      fair,
      edge: fair != null && m.price != null ? m.price - fair : null,
      evidence,
      onChainWinner: m.winner === 1 ? "yes" : m.winner === 2 ? "no" : null,
    });
  }
  return { floors: rows, sigma: Object.fromEntries(sigma), observedAt, source: "PREDICT pm-AMM · CoinGecko" };
}
