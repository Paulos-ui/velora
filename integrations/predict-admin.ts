import "server-only";
import { randomInt } from "node:crypto";
import { ComputeBudgetProgram, PublicKey, TransactionMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { connectPredict } from "./predict";

export class AdminRejected extends Error {}

const heavyUnits = 1_400_000;
export const maxSeedMicroUsdc = 50_000_000_000n; // $50,000 per market

async function unsigned(payer: PublicKey, instructions: TransactionInstruction[]) {
  const { client } = connectPredict();
  const { blockhash, lastValidBlockHeight } = await client.connection.getLatestBlockhash("confirmed");
  const transaction = new VersionedTransaction(new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions }).compileToV0Message());
  const simulation = await client.connection.simulateTransaction(transaction, { sigVerify: false, commitment: "confirmed" });
  if (simulation.value.err) {
    const text = `${JSON.stringify(simulation.value.err)} ${(simulation.value.logs ?? []).join(" ")}`;
    if (/insufficient (funds|lamports)|0x1\b|AccountNotFound/i.test(text))
      throw new AdminRejected("The admin wallet needs SOL for rent and fees, and enough USDC for the seed.");
    throw new AdminRejected("The transaction failed its mainnet simulation, so nothing was sent.");
  }
  return { transaction: Buffer.from(transaction.serialize()).toString("base64"), lastValidBlockHeight };
}

/**
 * Creates a PREDICT market owned by the admin wallet, seeded with its first liquidity in the same transaction.
 * The admin wallet is authority, fee payer and liquidity provider; Velora's server never signs.
 */
export async function buildCreateMarket(p: { authority: string; question: string; endTs: number; initialPriceBps: number; seedRaw: bigint }) {
  if (Buffer.byteLength(p.question, "utf8") > 64) throw new AdminRejected("Keep the on-chain question within 64 bytes.");
  if (p.initialPriceBps < 100 || p.initialPriceBps > 9900) throw new AdminRejected("The starting price must be between 1¢ and 99¢.");
  if (p.seedRaw <= 0n || p.seedRaw > maxSeedMicroUsdc) throw new AdminRejected("Seed between $1 and $50,000.");
  if (p.endTs < Math.floor(Date.now() / 1000) + 3600) throw new AdminRejected("Markets must stay open for at least an hour.");

  const authority = new PublicKey(p.authority);
  const { client, collateral, verify } = connectPredict();
  await verify;
  const marketId = BigInt(randomInt(1, 2 ** 47));
  const market = client.marketPda(marketId);
  const instructions = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: heavyUnits }),
    await client.ix.initializeMarket({ authority, marketId, endTs: p.endTs, name: p.question, initialPriceBps: p.initialPriceBps, collateralMint: collateral }),
    createAssociatedTokenAccountIdempotentInstruction(authority, getAssociatedTokenAddressSync(collateral, authority, true), authority, collateral),
    await client.ix.depositLiquidity({ signer: authority, market, amount: p.seedRaw, collateralMint: collateral }),
  ];
  return { ...(await unsigned(authority, instructions)), market: market.toBase58() };
}

/** Resolves a market the admin wallet owns. Only the market's authority can sign this. */
export async function buildResolveMarket(p: { authority: string; market: string; side: "yes" | "no" }) {
  const authority = new PublicKey(p.authority);
  const market = new PublicKey(p.market);
  const { client, verify } = connectPredict();
  const [account] = await Promise.all([client.fetchMarket(market), verify]);
  if (!account) throw new AdminRejected("That market doesn't exist.");
  if (!account.authority.equals(authority)) throw new AdminRejected("Only the wallet that created this market can resolve it.");
  if (account.resolved) throw new AdminRejected("This market is already resolved.");
  const instructions = [ComputeBudgetProgram.setComputeUnitLimit({ units: 200_000 }), await client.ix.resolveMarket({ signer: authority, market, side: p.side })];
  return unsigned(authority, instructions);
}

/** Reads the market back after creation or resolution, so the database only records what the chain shows. */
export async function marketOnChain(market: string) {
  const { client } = connectPredict();
  const account = await client.fetchMarket(new PublicKey(market));
  if (!account) return null;
  return {
    authority: account.authority.toBase58(),
    resolved: Boolean(account.resolved),
    winner: account.winningSide === 1 ? ("yes" as const) : account.winningSide === 2 ? ("no" as const) : null,
  };
}
