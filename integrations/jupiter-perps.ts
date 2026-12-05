import "server-only";
import { createHash } from "node:crypto";
import {
  ComputeBudgetProgram,
  Connection,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { solanaMainnet } from "./network";

/**
 * Jupiter Perpetuals on mainnet, built from the program's on-chain IDL
 * (integrations/vendor/jupiter-perps/idl.json). Opening and closing are two-step: the user signs a
 * position *request*, then Jupiter's keeper fills it at the oracle price within the slippage bound,
 * or closes the request and refunds it. Velora never signs and never holds funds.
 *
 * PDA seeds are verified against live mainnet accounts by scripts/verify-perps-pda.mjs (Position)
 * and scripts/verify-perps-request-pda.mjs (PositionRequest).
 */
export const perpsProgram = new PublicKey("PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu");
const pool = new PublicKey("5BUwFW4nRbftYTDMbgxykoFWqWHPzahFSNAaaaJtVKsq");
const [perpetuals] = PublicKey.findProgramAddressSync([Buffer.from("perpetuals")], perpsProgram);
const [eventAuthority] = PublicKey.findProgramAddressSync([Buffer.from("__event_authority")], perpsProgram);
const usdcMint = new PublicKey(solanaMainnet.usdcMint);
const usdcCustody = new PublicKey("G18jKKXQwBbrHeiK3C9MRXhkHsLHf7XgCSisykV46EZa");

export const perpAssets = {
  SOL: { custody: "7xS2gz2bTp3fwCC7knJvUWTEU9Tycczu6VhJYKgi1wdz", mint: "So11111111111111111111111111111111111111112", decimals: 9 },
  ETH: { custody: "AQCGyheWPLeo6Qp9WpYS9m3Qj479t7R636N9ey1rEjEn", mint: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs", decimals: 8 },
  BTC: { custody: "5Pv3gM9JrFFH883SWAhvJC9RPYmo8UNxuFtv5bMMALkm", mint: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh", decimals: 8 },
} as const;
export type PerpAsset = keyof typeof perpAssets;
export type PerpSide = "long" | "short";

export const perpLimits = { minCollateralUsd: 10, maxCollateralUsd: 1_000, maxLeverage: 50, minLeverage: 1.1 } as const;

export class PerpsRejected extends Error {}

const sideByte = { long: 1, short: 2 } as const;
const requestChange = { increase: 1, decrease: 2 } as const;

function connection() {
  const url = new URL(process.env.SOLANA_RPC_URL || solanaMainnet.rpc);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Invalid RPC configuration.");
  return new Connection(url.href, { commitment: "confirmed", fetch: (i, init) => fetch(i, { ...init, signal: AbortSignal.timeout(15_000) }) });
}

/** Long positions are collateralised in the asset itself; shorts in USDC. */
function custodies(asset: PerpAsset, side: PerpSide) {
  const custody = new PublicKey(perpAssets[asset].custody);
  return { custody, collateralCustody: side === "long" ? custody : usdcCustody };
}

export function positionPda(owner: PublicKey, asset: PerpAsset, side: PerpSide) {
  const { custody, collateralCustody } = custodies(asset, side);
  return PublicKey.findProgramAddressSync(
    [Buffer.from("position"), owner.toBuffer(), pool.toBuffer(), custody.toBuffer(), collateralCustody.toBuffer(), Buffer.from([sideByte[side]])],
    perpsProgram,
  )[0];
}

function requestPda(position: PublicKey, counter: bigint, change: keyof typeof requestChange) {
  const le = Buffer.alloc(8);
  le.writeBigUInt64LE(counter);
  return PublicKey.findProgramAddressSync([Buffer.from("position_request"), position.toBuffer(), le, Buffer.from([requestChange[change]])], perpsProgram)[0];
}

const discriminator = (name: string) => createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);

/** Minimal Borsh writer for the two request param structs. */
class Writer {
  private parts: Buffer[] = [];
  u8(v: number) { this.parts.push(Buffer.from([v])); return this; }
  u64(v: bigint) { const b = Buffer.alloc(8); b.writeBigUInt64LE(v); this.parts.push(b); return this; }
  optU64(v: bigint | null) { return v == null ? this.u8(0) : this.u8(1).u64(v); }
  optBool(v: boolean | null) { return v == null ? this.u8(0) : this.u8(1).u8(v ? 1 : 0); }
  done() { return Buffer.concat(this.parts); }
}

const micro = (usd: number) => BigInt(Math.round(usd * 1e6));

let priceCache: { at: number; value: Promise<Awaited<ReturnType<typeof fetchPrices>>> } | null = null;

/** Spot reference used only to bound slippage; the keeper fills at Jupiter's oracle price. Cached 4s. */
export function perpPrices() {
  if (!priceCache || Date.now() - priceCache.at > 4_000) {
    const value = fetchPrices();
    priceCache = { at: Date.now(), value };
    value.catch(() => (priceCache = null));
  }
  return priceCache.value;
}

async function fetchPrices() {
  const ids = Object.values(perpAssets).map((a) => a.mint).join(",");
  const response = await fetch(`https://lite-api.jup.ag/price/v3?ids=${ids}`, { signal: AbortSignal.timeout(8_000), cache: "no-store" });
  if (!response.ok) throw new Error(`Price feed unavailable (${response.status}).`);
  const body = (await response.json()) as Record<string, { usdPrice?: number }>;
  const out = {} as Record<PerpAsset, number>;
  for (const [asset, info] of Object.entries(perpAssets) as [PerpAsset, (typeof perpAssets)[PerpAsset]][]) {
    const price = body[info.mint]?.usdPrice;
    if (!price || !Number.isFinite(price)) throw new Error(`No reference price for ${asset}.`);
    out[asset] = price;
  }
  return { prices: out, observedAt: new Date().toISOString(), source: "Jupiter Price API v3" };
}

const randomCounter = () => BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000));

async function finish(conn: Connection, owner: PublicKey, instructions: TransactionInstruction[]) {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: owner, recentBlockhash: blockhash, instructions }).compileToV0Message());
  const sim = await conn.simulateTransaction(tx, { sigVerify: false, commitment: "confirmed" });
  if (sim.value.err) {
    const text = `${JSON.stringify(sim.value.err)} ${(sim.value.logs ?? []).join(" ")}`;
    if (/insufficient|0x1\b/i.test(text)) throw new PerpsRejected("Your wallet doesn't have enough USDC, or SOL for fees and the refundable request deposit.");
    if (/6022|MaxLeverage/.test(text)) throw new PerpsRejected("That leverage is above Jupiter's limit for this market.");
    if (/6007|InvalidCollateralAmount/.test(text)) throw new PerpsRejected("Jupiter rejected this collateral amount.");
    if (/AccountNotFound/i.test(text)) throw new PerpsRejected("Your wallet needs a little SOL to pay network fees.");
    throw new PerpsRejected("The request failed its mainnet simulation, so nothing was sent.");
  }
  return { transaction: Buffer.from(tx.serialize()).toString("base64"), lastValidBlockHeight, unitsConsumed: sim.value.unitsConsumed ?? null };
}

const fixedAccounts = [
  { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
  { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
  { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
  { pubkey: eventAuthority, isSigner: false, isWritable: false },
  { pubkey: perpsProgram, isSigner: false, isWritable: false },
];

/** Builds and simulates a market-order request to open or add to a position, paid in USDC. */
export async function buildOpenRequest(input: {
  owner: string;
  asset: PerpAsset;
  side: PerpSide;
  collateralUsd: number;
  leverage: number;
  slippageBps: number;
}) {
  const { asset, side, collateralUsd, leverage, slippageBps } = input;
  if (!(collateralUsd >= perpLimits.minCollateralUsd && collateralUsd <= perpLimits.maxCollateralUsd))
    throw new PerpsRejected(`Collateral must be between $${perpLimits.minCollateralUsd} and $${perpLimits.maxCollateralUsd}.`);
  if (!(leverage >= perpLimits.minLeverage && leverage <= perpLimits.maxLeverage))
    throw new PerpsRejected(`Leverage must be between ${perpLimits.minLeverage}× and ${perpLimits.maxLeverage}×.`);
  if (!(slippageBps >= 10 && slippageBps <= 300)) throw new PerpsRejected("Slippage must be between 0.1% and 3%.");

  const owner = new PublicKey(input.owner);
  const { prices } = await perpPrices();
  const price = prices[asset];
  const slip = slippageBps / 10_000;
  const { custody, collateralCustody } = custodies(asset, side);
  const position = positionPda(owner, asset, side);
  const counter = randomCounter();
  const positionRequest = requestPda(position, counter, "increase");
  const fundingAccount = getAssociatedTokenAddressSync(usdcMint, owner);
  const positionRequestAta = getAssociatedTokenAddressSync(usdcMint, positionRequest, true);

  // A long is collateralised in the asset, so the keeper swaps the USDC in: bound that swap too.
  const minimumOut =
    side === "long" ? BigInt(Math.floor((collateralUsd / price) * (1 - slip) * 10 ** perpAssets[asset].decimals)) : null;
  const data = Buffer.concat([
    discriminator("create_increase_position_market_request"),
    new Writer()
      .u64(micro(collateralUsd * leverage))
      .u64(micro(collateralUsd))
      .u8(sideByte[side])
      .u64(micro(side === "long" ? price * (1 + slip) : price * (1 - slip)))
      .optU64(minimumOut)
      .u64(counter)
      .done(),
  ]);
  const ix = new TransactionInstruction({
    programId: perpsProgram,
    data,
    keys: [
      { pubkey: owner, isSigner: true, isWritable: true },
      { pubkey: fundingAccount, isSigner: false, isWritable: true },
      { pubkey: perpetuals, isSigner: false, isWritable: false },
      { pubkey: pool, isSigner: false, isWritable: false },
      { pubkey: position, isSigner: false, isWritable: true },
      { pubkey: positionRequest, isSigner: false, isWritable: true },
      { pubkey: positionRequestAta, isSigner: false, isWritable: true },
      { pubkey: custody, isSigner: false, isWritable: false },
      { pubkey: collateralCustody, isSigner: false, isWritable: false },
      { pubkey: usdcMint, isSigner: false, isWritable: false },
      { pubkey: perpsProgram, isSigner: false, isWritable: false }, // referral: none
      ...fixedAccounts,
    ],
  });
  const built = await finish(connection(), owner, [ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), ix]);
  return {
    ...built,
    position: position.toBase58(),
    positionRequest: positionRequest.toBase58(),
    referencePrice: price,
    sizeUsd: collateralUsd * leverage,
    worstPrice: side === "long" ? price * (1 + slip) : price * (1 - slip),
  };
}

/** Builds and simulates a market-order request to close a whole position, paid out in USDC. */
export async function buildCloseRequest(input: { owner: string; asset: PerpAsset; side: PerpSide; slippageBps: number }) {
  const { asset, side, slippageBps } = input;
  if (!(slippageBps >= 10 && slippageBps <= 300)) throw new PerpsRejected("Slippage must be between 0.1% and 3%.");
  const owner = new PublicKey(input.owner);
  const conn = connection();
  const position = positionPda(owner, asset, side);
  if (!(await conn.getAccountInfo(position))) throw new PerpsRejected("You have no open position here.");
  const { prices } = await perpPrices();
  const price = prices[asset];
  const slip = slippageBps / 10_000;
  const { custody, collateralCustody } = custodies(asset, side);
  const counter = randomCounter();
  const positionRequest = requestPda(position, counter, "decrease");
  const receivingAccount = getAssociatedTokenAddressSync(usdcMint, owner);
  const positionRequestAta = getAssociatedTokenAddressSync(usdcMint, positionRequest, true);
  const data = Buffer.concat([
    discriminator("create_decrease_position_market_request"),
    new Writer()
      .u64(0n)
      .u64(0n)
      .u64(micro(side === "long" ? price * (1 - slip) : price * (1 + slip)))
      .optU64(null)
      .optBool(true)
      .u64(counter)
      .done(),
  ]);
  const ix = new TransactionInstruction({
    programId: perpsProgram,
    data,
    keys: [
      { pubkey: owner, isSigner: true, isWritable: true },
      { pubkey: receivingAccount, isSigner: false, isWritable: true },
      { pubkey: perpetuals, isSigner: false, isWritable: false },
      { pubkey: pool, isSigner: false, isWritable: false },
      { pubkey: position, isSigner: false, isWritable: false },
      { pubkey: positionRequest, isSigner: false, isWritable: true },
      { pubkey: positionRequestAta, isSigner: false, isWritable: true },
      { pubkey: custody, isSigner: false, isWritable: false },
      { pubkey: collateralCustody, isSigner: false, isWritable: false },
      { pubkey: usdcMint, isSigner: false, isWritable: false },
      { pubkey: perpsProgram, isSigner: false, isWritable: false }, // referral: none
      ...fixedAccounts,
    ],
  });
  const built = await finish(conn, owner, [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
    createAssociatedTokenAccountIdempotentInstruction(owner, receivingAccount, owner, usdcMint),
    ix,
  ]);
  return { ...built, position: position.toBase58(), positionRequest: positionRequest.toBase58(), referencePrice: price };
}

export type PerpPosition = {
  asset: PerpAsset;
  side: PerpSide;
  address: string;
  entryPrice: number;
  sizeUsd: number;
  collateralUsd: number;
  openedAt: string;
  markPrice: number;
  pnlUsd: number;
  leverage: number;
  /** Estimate that ignores accrued borrow fees and close fees. */
  liquidationEstimate: number;
};

/** Reads the wallet's open Jupiter Perps positions straight from their PDAs. */
export async function readPositions(wallet: string): Promise<PerpPosition[]> {
  const owner = new PublicKey(wallet);
  const slots = (Object.keys(perpAssets) as PerpAsset[]).flatMap((asset) => (["long", "short"] as const).map((side) => ({ asset, side })));
  const [infos, { prices }] = await Promise.all([
    connection().getMultipleAccountsInfo(slots.map((s) => positionPda(owner, s.asset, s.side))),
    perpPrices(),
  ]);
  const out: PerpPosition[] = [];
  infos.forEach((info, i) => {
    if (!info || !info.owner.equals(perpsProgram) || info.data.length < 8 + 128 + 41) return;
    const d = info.data;
    const o = 8 + 32 * 4;
    const openTime = Number(d.readBigInt64LE(o));
    const entry = Number(d.readBigUInt64LE(o + 17)) / 1e6;
    const sizeUsd = Number(d.readBigUInt64LE(o + 25)) / 1e6;
    const collateralUsd = Number(d.readBigUInt64LE(o + 33)) / 1e6;
    if (sizeUsd <= 0 || entry <= 0) return;
    const { asset, side } = slots[i];
    const mark = prices[asset];
    const move = side === "long" ? (mark - entry) / entry : (entry - mark) / entry;
    const leverage = sizeUsd / Math.max(collateralUsd, 1e-9);
    out.push({
      asset,
      side,
      address: positionPda(owner, asset, side).toBase58(),
      entryPrice: entry,
      sizeUsd,
      collateralUsd,
      openedAt: new Date(openTime * 1000).toISOString(),
      markPrice: mark,
      pnlUsd: sizeUsd * move,
      leverage,
      liquidationEstimate: side === "long" ? entry * (1 - 1 / leverage) : entry * (1 + 1 / leverage),
    });
  });
  return out;
}
