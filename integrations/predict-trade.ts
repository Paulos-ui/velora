import "server-only";
import {
  ComputeBudgetProgram,
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
  type ParsedTransactionWithMeta,
  type TokenBalance,
} from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { connectPredict } from "./predict";
import { marketState, minOutput, quoteSwap } from "./vendor/pm-amm-helpers";

/** Protocol DAO that receives half the swap fee; its USDC ATA must exist before a swap. */
const protocolDao = new PublicKey("4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph");
/** pm-AMM swaps touch mints, vault and two fee ATAs: the SDK budgets 1.4M CU for this path. */
const swapComputeUnits = 1_400_000;
export const maxTradeMicroUsdc = 1_000_000_000n; // $1,000 launch cap per trade
export const slippageBps = 50;
const maxPriceImpact = 0.25;

export type SwapIntent = {
  market: string;
  side: "yes" | "no";
  action: "buy" | "sell";
  /** USDC micro-units on a buy, outcome-share micro-units on a sell. */
  amountRaw: bigint;
  owner: string;
};

export class TradeRejected extends Error {}

/**
 * Builds an unsigned v0 swap for the user's own wallet to sign, then simulates it on mainnet.
 * Velora never signs: the transaction is returned base64 and the fee payer is the user.
 */
export async function buildPredictSwap(intent: SwapIntent) {
  if (intent.amountRaw <= 0n || intent.amountRaw > maxTradeMicroUsdc) throw new TradeRejected("Trades are capped at $1,000 during launch.");
  const owner = new PublicKey(intent.owner);
  const market = new PublicKey(intent.market);
  const { client, collateral, verify } = connectPredict();
  const [account] = await Promise.all([client.fetchMarket(market), verify]);
  if (!account || !account.collateralMint.equals(collateral)) throw new TradeRejected("This PREDICT market is not available.");

  const now = Math.floor(Date.now() / 1000);
  const state = marketState(account, now);
  if (state.expired || state.resolved) throw new TradeRejected("This market no longer accepts trades.");

  const direction = intent.action === "buy" ? (intent.side === "yes" ? "usdcToYes" : "usdcToNo") : intent.side === "yes" ? "yesToUsdc" : "noToUsdc";
  const quote = quoteSwap(account, direction, Number(intent.amountRaw), now);
  const minimum = minOutput(quote, slippageBps);
  if (!Number.isSafeInteger(quote.out) || minimum <= 0) throw new TradeRejected("This size has no usable quote.");
  if (intent.action === "buy") {
    // Same guard the ticket shows: refuse buys that move a thin market more than 25%.
    const spot = intent.side === "yes" ? state.price : 1 - state.price;
    const impact = spot > 0 ? Number(intent.amountRaw) / quote.out / (spot * 1.02) - 1 : Infinity;
    if (impact > maxPriceImpact) throw new TradeRejected(`This size would move the price ${Math.round(impact * 100)}%. Lower the amount.`);
  }

  const yesMint = client.yesMint(market);
  const noMint = client.noMint(market);
  const ata = (mint: PublicKey, holder: PublicKey) =>
    createAssociatedTokenAccountIdempotentInstruction(owner, getAssociatedTokenAddressSync(mint, holder, true), holder, mint);
  const instructions = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: swapComputeUnits }),
    ata(yesMint, owner),
    ata(noMint, owner),
    ata(collateral, owner),
    ata(collateral, protocolDao),
    ...(account.authority.equals(owner) ? [] : [ata(collateral, account.authority)]),
    await client.ix.swap({
      signer: owner,
      market,
      direction,
      amountIn: intent.amountRaw,
      minOutput: BigInt(minimum),
      creatorAuthority: account.authority,
    }),
  ];

  const { blockhash, lastValidBlockHeight } = await client.connection.getLatestBlockhash("confirmed");
  const transaction = new VersionedTransaction(
    new TransactionMessage({ payerKey: owner, recentBlockhash: blockhash, instructions }).compileToV0Message(),
  );
  const simulation = await client.connection.simulateTransaction(transaction, { sigVerify: false, commitment: "confirmed" });
  if (simulation.value.err) throw new TradeRejected(explainSimulation(simulation.value.err, simulation.value.logs ?? []));

  return {
    transaction: Buffer.from(transaction.serialize()).toString("base64"),
    lastValidBlockHeight,
    estimatedOutputRaw: String(quote.out),
    minimumOutputRaw: String(minimum),
    feeMicroUsdc: String(quote.fee),
    unitsConsumed: simulation.value.unitsConsumed ?? null,
    outputMint: (intent.action === "buy" ? (intent.side === "yes" ? yesMint : noMint) : collateral).toBase58(),
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  };
}

/** Turns a failed simulation into a reason the user can act on. */
function explainSimulation(err: unknown, logs: string[]) {
  const text = `${JSON.stringify(err)} ${logs.join(" ")}`;
  if (/insufficient (funds|lamports)|0x1\b/i.test(text)) return "Your wallet doesn't have enough USDC or SOL for this trade and its network fee.";
  if (/6007|SlippageExceeded|below minimum/i.test(text)) return "The price moved before the trade could be built. Try again.";
  if (/AccountNotFound/i.test(text)) return "Your wallet needs a little SOL to pay the network fee.";
  return "The trade failed its mainnet simulation, so nothing was sent.";
}

/**
 * Reads a landed transaction and checks it is the user's own PREDICT swap that succeeded.
 * Returns the outcome-token or USDC change for the owner, read from token balances.
 */
export async function confirmPredictSwap(signature: string, owner: string, outputMint: string) {
  const { client, programId } = connectPredict();
  const tx: ParsedTransactionWithMeta | null = await client.connection.getParsedTransaction(signature, {
    commitment: "confirmed",
    maxSupportedTransactionVersion: 0,
  });
  if (!tx) return { status: "pending" as const };
  const keys = tx.transaction.message.accountKeys;
  if (keys[0]?.pubkey.toBase58() !== owner) throw new TradeRejected("This transaction was not signed by your wallet.");
  if (!keys.some((k) => k.pubkey.equals(programId))) throw new TradeRejected("This transaction is not a PREDICT trade.");
  if (tx.meta?.err) return { status: "failed" as const, slot: tx.slot };
  const balance = (list: TokenBalance[] | null | undefined) =>
    BigInt(list?.find((b) => b.owner === owner && b.mint === outputMint)?.uiTokenAmount.amount ?? "0");
  const received = balance(tx.meta?.postTokenBalances) - balance(tx.meta?.preTokenBalances);
  return {
    status: "confirmed" as const,
    slot: tx.slot,
    blockTime: tx.blockTime ?? null,
    receivedRaw: String(received),
    networkFeeLamports: tx.meta?.fee ?? null,
  };
}

/**
 * After resolution, pays $1 USDC for every winning share the user holds and burns the losing ones.
 * Built for the user's own wallet to sign; simulated on mainnet first.
 */
export async function buildClaim(input: { owner: string; market: string }) {
  const owner = new PublicKey(input.owner);
  const market = new PublicKey(input.market);
  const { client, collateral, verify } = connectPredict();
  const [account] = await Promise.all([client.fetchMarket(market), verify]);
  if (!account || !account.collateralMint.equals(collateral)) throw new TradeRejected("This PREDICT market is not available.");
  if (!account.resolved) throw new TradeRejected("This market hasn't been resolved yet. Winnings open once it is.");
  const instructions = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 300_000 }),
    createAssociatedTokenAccountIdempotentInstruction(owner, getAssociatedTokenAddressSync(collateral, owner, true), owner, collateral),
    await client.ix.claimWinnings({ signer: owner, market, collateralMint: collateral }),
  ];
  const { blockhash, lastValidBlockHeight } = await client.connection.getLatestBlockhash("confirmed");
  const transaction = new VersionedTransaction(new TransactionMessage({ payerKey: owner, recentBlockhash: blockhash, instructions }).compileToV0Message());
  const simulation = await client.connection.simulateTransaction(transaction, { sigVerify: false, commitment: "confirmed" });
  if (simulation.value.err) {
    const text = `${JSON.stringify(simulation.value.err)} ${(simulation.value.logs ?? []).join(" ")}`;
    if (/AccountNotFound|insufficient (funds|lamports)/i.test(text)) throw new TradeRejected("Your wallet needs a little SOL to pay the network fee.");
    throw new TradeRejected("There's nothing to claim on this wallet, or the claim failed its mainnet simulation.");
  }
  return {
    transaction: Buffer.from(transaction.serialize()).toString("base64"),
    lastValidBlockHeight,
    outputMint: collateral.toBase58(),
  };
}
