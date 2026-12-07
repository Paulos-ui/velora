import "server-only";
import { PublicKey, type ParsedTransactionWithMeta, type TokenBalance } from "@solana/web3.js";
import { connectPredict } from "./predict";

export type MarketTrade = {
  at: string;
  wallet: string;
  side: "yes" | "no";
  action: "buy" | "sell";
  shares: number;
  usd: number;
  /** Average price paid or received per share of the traded side. */
  price: number;
  /** The same trade expressed as a YES price, for one chart line. */
  yesPrice: number;
  signature: string;
};

const cache = new Map<string, { at: number; value: Promise<MarketTrade[]> }>();

/** Net change in one owner's balance of one mint across a transaction, in whole tokens. */
function delta(tx: ParsedTransactionWithMeta, owner: string, mint: string) {
  const sum = (list: TokenBalance[] | null | undefined) =>
    (list ?? []).filter((b) => b.owner === owner && b.mint === mint).reduce((s, b) => s + Number(b.uiTokenAmount.amount) / 10 ** b.uiTokenAmount.decimals, 0);
  return sum(tx.meta?.postTokenBalances) - sum(tx.meta?.preTokenBalances);
}

/**
 * Recent swaps on one PREDICT market, read from its on-chain transactions: who traded which side, how
 * many shares, for how much USDC. Liquidity, resolution and claim transactions are left out.
 */
export function marketTrades(market: string, limit = 60): Promise<MarketTrade[]> {
  const key = `${market}:${limit}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 30_000) return hit.value;
  const value = load(market, limit);
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  if (cache.size > 200) cache.delete(cache.keys().next().value as string);
  return value;
}

async function load(market: string, limit: number) {
  const { client, collateral, verify } = connectPredict();
  const m = new PublicKey(market);
  const yesMint = client.yesMint(m).toBase58();
  const noMint = client.noMint(m).toBase58();
  const usdc = collateral.toBase58();
  const [signatures] = await Promise.all([client.connection.getSignaturesForAddress(m, { limit }, "confirmed"), verify]);
  const ok = signatures.filter((s) => !s.err).map((s) => s.signature);
  const txs: (ParsedTransactionWithMeta | null)[] = [];
  for (let i = 0; i < ok.length; i += 20) {
    txs.push(...(await client.connection.getParsedTransactions(ok.slice(i, i + 20), { commitment: "confirmed", maxSupportedTransactionVersion: 0 })));
  }
  const out: MarketTrade[] = [];
  txs.forEach((tx, i) => {
    if (!tx || tx.meta?.err) return;
    const wallet = tx.transaction.message.accountKeys[0]?.pubkey.toBase58();
    if (!wallet) return;
    const cash = delta(tx, wallet, usdc);
    const yes = delta(tx, wallet, yesMint);
    const no = delta(tx, wallet, noMint);
    // A swap moves USDC one way and exactly one outcome token the other way.
    const side = Math.abs(yes) > 1e-9 && Math.abs(no) < 1e-9 ? "yes" : Math.abs(no) > 1e-9 && Math.abs(yes) < 1e-9 ? "no" : null;
    if (!side || Math.abs(cash) < 1e-9) return;
    const shares = side === "yes" ? yes : no;
    if (Math.sign(shares) === Math.sign(cash)) return;
    const price = Math.abs(cash) / Math.abs(shares);
    if (!(price > 0 && price < 1.5)) return;
    out.push({
      at: new Date((tx.blockTime ?? 0) * 1000).toISOString(),
      wallet,
      side,
      action: shares > 0 ? "buy" : "sell",
      shares: Math.abs(shares),
      usd: Math.abs(cash),
      price: Math.min(price, 1),
      yesPrice: side === "yes" ? Math.min(price, 1) : Math.max(0, 1 - price),
      signature: ok[i],
    });
  });
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** What one wallet holds in one market, and whether it can claim. */
export async function marketPosition(market: string, owner: string) {
  const { client, verify } = connectPredict();
  const m = new PublicKey(market);
  const o = new PublicKey(owner);
  const [account] = await Promise.all([client.fetchMarket(m), verify]);
  if (!account) throw new Error("That market doesn't exist.");
  const held = async (mint: PublicKey) => {
    const accounts = await client.connection.getParsedTokenAccountsByOwner(o, { mint }, "confirmed");
    return accounts.value.reduce((s, a) => s + BigInt(a.account.data.parsed?.info?.tokenAmount?.amount ?? "0"), 0n);
  };
  const [yes, no] = await Promise.all([held(client.yesMint(m)), held(client.noMint(m))]);
  const winner = account.resolved ? (account.winningSide === 1 ? "yes" : account.winningSide === 2 ? "no" : null) : null;
  const winningRaw = winner === "yes" ? yes : winner === "no" ? no : 0n;
  return {
    market,
    resolved: Boolean(account.resolved),
    winner,
    yesRaw: yes.toString(),
    noRaw: no.toString(),
    /** USDC micro-units a claim would pay: $1 per winning share. */
    claimableRaw: winningRaw.toString(),
  };
}
