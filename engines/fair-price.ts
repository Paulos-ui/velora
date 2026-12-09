import { floorProbability } from "./floors";

export type PriceAsset = "BTC" | "ETH" | "SOL";
export type PriceQuestion = { asset: PriceAsset; direction: "above" | "below"; target: number };

/**
 * Reads Velora's crypto price questions, e.g. "Will BTC be below $40,000 on Dec 31?".
 * Anything else returns null, so the fair-price check only appears where it means something.
 */
export function parsePriceQuestion(question: string): PriceQuestion | null {
  const match = /\b(BTC|ETH|SOL)\b[^$]*?\b(above|below|over|under)\s+\$\s?([\d,]+(?:\.\d+)?)\s*(k)?/i.exec(question);
  if (!match) return null;
  const target = Number(match[3].replace(/,/g, "")) * (match[4] ? 1000 : 1);
  if (!(target > 0)) return null;
  const word = match[2].toLowerCase();
  return { asset: match[1].toUpperCase() as PriceAsset, direction: word === "above" || word === "over" ? "above" : "below", target };
}

/**
 * Probability that the question resolves YES, from CoinGecko spot and realised volatility under a
 * driftless lognormal (the same model Velora uses to open these markets and to price Floors).
 */
export function fairYes({ spot, sigma, years, question }: { spot: number; sigma: number; years: number; question: PriceQuestion }) {
  const below = floorProbability({ spot, floor: question.target, sigma, years });
  return question.direction === "below" ? below : 1 - below;
}

/** Plain-language reading of pool price against the fair estimate. `edge` is pool YES minus fair YES. */
export function verdict(edge: number, band = 0.03): "yes-rich" | "yes-cheap" | "in-line" {
  if (edge > band) return "yes-rich";
  if (edge < -band) return "yes-cheap";
  return "in-line";
}
