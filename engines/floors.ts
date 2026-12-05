/**
 * Floors pricing. A floor pays $1 per share if the asset closes BELOW `floor` at expiry.
 * Under a driftless lognormal model this is a cash-or-nothing digital put:
 *   P(S_T < K) = N(-d2),  d2 = (ln(S/K) − σ²T/2) / (σ√T)
 * σ is CoinGecko realised volatility. This is Velora's *fair* reference price for the
 * opening PREDICT market (initialPriceBps); the live price is whatever the pm-AMM trades at.
 */

/** Standard normal CDF (Abramowitz–Stegun 7.1.26, |error| < 7.5e-8). */
export function normalCdf(x: number) {
  const sign = x < 0 ? -1 : 1;
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * z);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
  return 0.5 * (1 + sign * y);
}

export function floorProbability({ spot, floor, sigma, years }: { spot: number; floor: number; sigma: number; years: number }) {
  if (![spot, floor, sigma, years].every((v) => Number.isFinite(v) && v > 0)) throw new RangeError("Inputs must be positive numbers.");
  const sd = sigma * Math.sqrt(years);
  const d2 = (Math.log(spot / floor) - (sd * sd) / 2) / sd;
  return normalCdf(-d2);
}

/** Basis points for PREDICT's createMarket, clamped to the program's 100..9900 range. */
export function initialPriceBps(probability: number) {
  return Math.min(9900, Math.max(100, Math.round(probability * 10_000)));
}

/**
 * Cost of a floor sized by the payout the user wants if the asset closes below the floor.
 * Each winning share pays $1, so shares = payout. `price` is the YES price (0..1); the
 * PREDICT swap fee (2%) is charged on the USDC leg.
 */
export function quoteFloor({ price, payoutUsd, feeBps = 200 }: { price: number; payoutUsd: number; feeBps?: number }) {
  if (!(price > 0 && price < 1)) throw new RangeError("Price must be between 0 and 1.");
  if (!(payoutUsd > 0)) throw new RangeError("Payout must be positive.");
  const shares = payoutUsd; // $1 per winning share
  const premium = shares * price;
  const fee = (premium * feeBps) / 10_000;
  return { shares, premium, fee, cost: premium + fee, maxLoss: premium + fee, maxPayout: payoutUsd };
}
