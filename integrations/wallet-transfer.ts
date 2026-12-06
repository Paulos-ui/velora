import "server-only";
import { Connection, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction, type TransactionInstruction } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { solanaMainnet } from "./network";

export class TransferRejected extends Error {}
export type TransferAsset = "USDC" | "SOL";

const usdcMint = new PublicKey(solanaMainnet.usdcMint);

function connection() {
  return new Connection(process.env.SOLANA_RPC_URL || solanaMainnet.rpc, {
    commitment: "confirmed",
    fetch: (i, init) => fetch(i, { ...init, signal: AbortSignal.timeout(15_000) }),
  });
}

/** The program a withdrawal of this asset calls, used to check the landed transaction. */
export const transferProgram = (asset: TransferAsset) => (asset === "SOL" ? SystemProgram.programId : TOKEN_PROGRAM_ID);

/**
 * Builds and simulates a plain transfer of USDC or SOL from the user's own wallet to an address they
 * typed. The user's wallet signs it; Velora never moves funds itself.
 */
export async function buildWithdraw(input: { owner: string; to: string; asset: TransferAsset; amount: number }) {
  const owner = new PublicKey(input.owner);
  let to: PublicKey;
  try {
    to = new PublicKey(input.to);
  } catch {
    throw new TransferRejected("That isn't a Solana address.");
  }
  if (to.equals(owner)) throw new TransferRejected("That's your own Velora wallet. Paste a different address.");
  if (!PublicKey.isOnCurve(to.toBytes())) throw new TransferRejected("Send to a wallet address, not a program or token account.");
  if (!(input.amount > 0)) throw new TransferRejected("Enter an amount above zero.");

  const conn = connection();
  const instructions: TransactionInstruction[] = [];
  if (input.asset === "SOL") {
    const lamports = BigInt(Math.floor(input.amount * 1e9));
    instructions.push(SystemProgram.transfer({ fromPubkey: owner, toPubkey: to, lamports }));
  } else {
    const raw = BigInt(Math.floor(input.amount * 1e6));
    const from = getAssociatedTokenAddressSync(usdcMint, owner);
    const dest = getAssociatedTokenAddressSync(usdcMint, to);
    instructions.push(
      createAssociatedTokenAccountIdempotentInstruction(owner, dest, to, usdcMint),
      createTransferCheckedInstruction(from, usdcMint, dest, owner, raw, 6),
    );
  }

  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: owner, recentBlockhash: blockhash, instructions }).compileToV0Message());
  const sim = await conn.simulateTransaction(tx, { sigVerify: false, commitment: "confirmed" });
  if (sim.value.err) {
    const text = `${JSON.stringify(sim.value.err)} ${(sim.value.logs ?? []).join(" ")}`;
    if (/insufficient|0x1\b/i.test(text)) throw new TransferRejected(`Not enough ${input.asset}, or not enough SOL left for the network fee.`);
    if (/AccountNotFound/i.test(text)) throw new TransferRejected("Your wallet needs a little SOL to pay the network fee.");
    throw new TransferRejected("The transfer failed its mainnet simulation, so nothing was sent.");
  }
  return { transaction: Buffer.from(tx.serialize()).toString("base64"), lastValidBlockHeight };
}
