import "server-only";
import { assets, realisedVolatility, spotPrices } from "@/integrations/coingecko-data";
import { fairYes, parsePriceQuestion, verdict } from "@/engines/fair-price";
import { priceAt } from "@/services/floors";

export type FairPrice =
  | {
      state: "open";
      asset: string;
      direction: "above" | "below";
      target: number;
      spot: number;
      sigma: number;
      closesAt: string;
      fair: number;
      pool: number | null;
      edge: number | null;
      verdict: ReturnType<typeof verdict> | null;
      observedAt: string;
    }
  | {
      state: "settled";
      asset: string;
      direction: "above" | "below";
      target: number;
      closesAt: string;
      closePrice: number;
      conditionMet: boolean;
    }
  | { state: "pending"; asset: string; direction: "above" | "below"; target: number; closesAt: string };

/**
 * CoinGecko's view of a crypto price market: a fair YES price while it's open, and the price at the
 * close once it has passed, so anyone can check the on-chain result against the data it resolves on.
 */
export async function fairPriceFor({ question, closesAt, pool }: { question: string; closesAt: string; pool: number | null }): Promise<FairPrice | null> {
  const q = parsePriceQuestion(question);
  const closeMs = Date.parse(closesAt);
  if (!q || !Number.isFinite(closeMs)) return null;
  const base = { asset: q.asset, direction: q.direction, target: q.target, closesAt: new Date(closeMs).toISOString() };

  if (closeMs <= Date.now()) {
    const closePrice = await priceAt(q.asset, Math.floor(closeMs / 1000));
    if (closePrice == null) return { state: "pending", ...base };
    return { state: "settled", ...base, closePrice, conditionMet: q.direction === "above" ? closePrice > q.target : closePrice < q.target };
  }

  const id = assets[q.asset].id;
  const [vol, spots] = await Promise.all([realisedVolatility(q.asset), spotPrices([id])]);
  const spot = spots.data[id]?.usd;
  if (!spot) throw new Error("CoinGecko returned no spot price.");
  const years = (closeMs - Date.now()) / (365 * 86_400_000);
  const fair = fairYes({ spot, sigma: vol.sigma, years, question: q });
  const edge = pool != null ? pool - fair : null;
  return {
    state: "open",
    ...base,
    spot,
    sigma: vol.sigma,
    fair,
    pool,
    edge,
    verdict: edge != null ? verdict(edge) : null,
    observedAt: spots.observedAt,
  };
}
