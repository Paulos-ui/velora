import "server-only";
import { randomInt } from "node:crypto";
import { ComputeBudgetProgram, PublicKey, TransactionMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { connectPredict } from "./predict";
import { marketState, quoteSwap } from "./vendor/pm-amm-helpers";
import { largestBuy } from "@/engines/pool-depth";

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

/** Adds USDC to an open market the admin wallet owns. PREDICT scales the pool up and keeps its price. */
export async function buildAddLiquidity(p: { authority: string; market: string; amountRaw: bigint }) {
  if (p.amountRaw < 1_000_000n || p.amountRaw > maxSeedMicroUsdc) throw new AdminRejected("Add between $1 and $50,000.");
  const authority = new PublicKey(p.authority);
  const market = new PublicKey(p.market);
  const { client, collateral, verify } = connectPredict();
  const [account] = await Promise.all([client.fetchMarket(market), verify]);
  if (!account) throw new AdminRejected("That market doesn't exist.");
  if (!account.authority.equals(authority)) throw new AdminRejected("Only the wallet that created this market can add to it here.");
  if (account.resolved || account.endTs.toNumber() <= Math.floor(Date.now() / 1000) + 3600) throw new AdminRejected("This market has closed or is about to.");
  return unsigned(authority, [
    ComputeBudgetProgram.setComputeUnitLimit({ units: heavyUnits }),
    createAssociatedTokenAccountIdempotentInstruction(authority, getAssociatedTokenAddressSync(collateral, authority, true), authority, collateral),
    await client.ix.depositLiquidity({ signer: authority, market, amount: p.amountRaw, collateralMint: collateral }),
  ]);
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

/** Token balance (raw) a wallet holds of one mint, summed over its accounts. */
async function heldRaw(owner: PublicKey, mint: PublicKey) {
  const { client } = connectPredict();
  const accounts = await client.connection.getParsedTokenAccountsByOwner(owner, { mint }, "confirmed");
  return accounts.value.reduce((sum, a) => sum + BigInt(a.account.data.parsed?.info?.tokenAmount?.amount ?? "0"), 0n);
}

/** What the admin can still take back from one of their markets: LP shares, YES/NO tokens, resolution. */
export async function adminFunds(market: string, owner: string) {
  const { client, verify } = connectPredict();
  const m = new PublicKey(market);
  const o = new PublicKey(owner);
  const [account, lp] = await Promise.all([client.fetchMarket(m), client.fetchLpPosition(m, o), verify]);
  if (!account) throw new AdminRejected("That market doesn't exist.");
  const [yes, no] = await Promise.all([heldRaw(o, client.yesMint(m)), heldRaw(o, client.noMint(m))]);
  const winner = account.winningSide === 1 ? ("yes" as const) : account.winningSide === 2 ? ("no" as const) : null;
  const state = marketState(account);
  const open = !state.resolved && !state.expired;
  return {
    market,
    open,
    poolMicroUsdc: open ? String(Math.floor(state.x * state.price + state.y * (1 - state.price))) : "0",
    // A deposit grows the pool by deposit / larger reserve, which is how PREDICT keeps the price in place.
    reserveMicroUsdc: open ? Math.max(state.x, state.y) : 0,
    maxBuyMicroUsdc: open
      ? {
          yes: largestBuy((raw) => quoteSwap(account, "usdcToYes", raw).out, state.price),
          no: largestBuy((raw) => quoteSwap(account, "usdcToNo", raw).out, 1 - state.price),
        }
      : null,
    resolved: Boolean(account.resolved),
    winner,
    lpShares: lp ? lp.shares.toString() : "0",
    depositedMicroUsdc: lp ? lp.collateralDeposited.toString() : "0",
    yesRaw: yes.toString(),
    noRaw: no.toString(),
  };
}

export type RecoverStep = "withdraw" | "redeem" | "claim";

/**
 * Gets the admin's money back out of a market, one signed step at a time:
 * withdraw   burns all LP shares (claiming accrued residuals) into YES + NO tokens;
 * redeem     turns matched YES + NO pairs back into USDC (before resolution);
 * claim      after resolution, pays every winning token $1 USDC and burns the rest.
 */
export async function buildRecover(p: { authority: string; market: string; step: RecoverStep }) {
  const authority = new PublicKey(p.authority);
  const market = new PublicKey(p.market);
  const { client, collateral, verify } = connectPredict();
  const [account] = await Promise.all([client.fetchMarket(market), verify]);
  if (!account) throw new AdminRejected("That market doesn't exist.");
  const funds = await adminFunds(p.market, p.authority);

  // YES/NO token accounts must exist before tokens are minted into them.
  const yesMint = client.yesMint(market);
  const noMint = client.noMint(market);
  const [yesInfo, noInfo] = await client.connection.getMultipleAccountsInfo([yesMint, noMint]);
  const atas = [
    [yesMint, yesInfo?.owner],
    [noMint, noInfo?.owner],
  ].flatMap(([mint, program]) =>
    program
      ? [createAssociatedTokenAccountIdempotentInstruction(authority, getAssociatedTokenAddressSync(mint as PublicKey, authority, true, program as PublicKey), authority, mint as PublicKey, program as PublicKey)]
      : [],
  );
  const usdcAta = createAssociatedTokenAccountIdempotentInstruction(authority, getAssociatedTokenAddressSync(collateral, authority, true), authority, collateral);
  // Withdrawing liquidity uses about 510k compute units on mainnet (measured), above the 200k default.
  const budget = ComputeBudgetProgram.setComputeUnitLimit({ units: 1_000_000 });

  if (p.step === "withdraw") {
    if (BigInt(funds.lpShares) <= 0n) throw new AdminRejected("No liquidity left to withdraw in this market.");
    return unsigned(authority, [budget, ...atas, usdcAta, await client.ix.withdrawLiquidity({ signer: authority, market, sharesToBurn: BigInt(funds.lpShares), collateralMint: collateral })]);
  }
  if (p.step === "redeem") {
    if (account.resolved) throw new AdminRejected("This market is resolved: claim winnings instead.");
    const pairs = BigInt(funds.yesRaw) < BigInt(funds.noRaw) ? BigInt(funds.yesRaw) : BigInt(funds.noRaw);
    if (pairs <= 0n) throw new AdminRejected("You hold no matched YES + NO pairs to redeem.");
    return unsigned(authority, [budget, usdcAta, await client.ix.redeemPair({ signer: authority, market, amount: pairs, collateralMint: collateral })]);
  }
  if (!account.resolved) throw new AdminRejected("Resolve the market before claiming winnings.");
  if (BigInt(funds.yesRaw) + BigInt(funds.noRaw) <= 0n) throw new AdminRejected("No YES or NO tokens to claim.");
  return unsigned(authority, [budget, usdcAta, await client.ix.claimWinnings({ signer: authority, market, collateralMint: collateral })]);
}
