import "server-only";
import { walletBalances } from "@/integrations/solana";
import { predictMarkets } from "@/integrations/predict";
import { readPositions } from "@/integrations/jupiter-perps";
import { solanaMainnet } from "@/integrations/network";

/** Everything Velora can read about a wallet straight from Solana: cash, PREDICT shares, perps. */
export async function loadPortfolio(wallet: string) {
  const [balances, markets, perps] = await Promise.allSettled([walletBalances(wallet), predictMarkets(), readPositions(wallet)]);
  if (balances.status === "rejected") throw new Error("Wallet balances couldn't be read.");
  const holdings = balances.value.holdings;
  const raw = (mint: string) => holdings.filter((h) => h.mint === mint).reduce((s, h) => s + Number(h.raw) / 10 ** h.decimals, 0);

  const shares =
    markets.status === "fulfilled"
      ? markets.value.markets.flatMap((m) =>
          (["yes", "no"] as const).flatMap((side) => {
            const amount = raw(side === "yes" ? m.yesMint : m.noMint);
            if (amount <= 0) return [];
            const price = m.status === "Resolved" ? (m.winner === (side === "yes" ? 1 : 2) ? 1 : 0) : m.price == null ? null : side === "yes" ? m.price : 1 - m.price;
            return [{ market: m.id, name: m.name, side, shares: amount, price, value: price == null ? null : amount * price, status: m.status, endAt: m.endAt }];
          }),
        )
      : [];

  return {
    wallet,
    cash: { usdc: raw(solanaMainnet.usdcMint), sol: raw(solanaMainnet.nativeMint) },
    predict: shares,
    perps: perps.status === "fulfilled" ? perps.value : [],
    notes: [
      ...balances.value.notes,
      ...(markets.status === "rejected" ? ["PREDICT markets couldn't be read, so outcome shares aren't valued."] : []),
      ...(perps.status === "rejected" ? ["Jupiter Perps positions couldn't be read."] : []),
    ],
    observedAt: new Date().toISOString(),
  };
}
