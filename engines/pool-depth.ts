/** Biggest price move Velora suggests for one trade. The ticket and the order builder refuse above 25%. */
export const suggestedImpact = 0.2;

const oneCent = 10_000;
const maxTrade = 1_000_000_000;

/**
 * Largest buy, in micro-USDC rounded down to a whole cent, that keeps the average price within `limit`
 * of the pool price after PREDICT's 2% fee. `sharesFor` quotes the pool for an amount.
 * Returns 0 when even one cent moves the price too far.
 */
export function largestBuy(sharesFor: (raw: number) => number, price: number, limit = suggestedImpact) {
  if (!(price > 0 && price < 1)) return 0;
  const fits = (raw: number) => {
    const shares = sharesFor(raw);
    return shares > 0 && raw / shares / (price * 1.02) - 1 <= limit;
  };
  if (!fits(oneCent)) return 0;
  if (fits(maxTrade)) return maxTrade;
  let low = 1;
  let high = maxTrade / oneCent;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (fits(middle * oneCent)) low = middle;
    else high = middle;
  }
  return low * oneCent;
}

/** Up to four quick amounts, in USDC, that a pool can take. Deep pools keep the usual $1 to $25. */
export function quickAmounts(max: number | null) {
  if (max == null || max >= 25) return [1, 5, 10, 25];
  const steps = [0.01, 0.02, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10].filter((n) => n < max);
  return [...steps.slice(-3), max].filter((n) => n > 0);
}
