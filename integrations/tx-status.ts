import "server-only";
import { Connection, PublicKey } from "@solana/web3.js";
import { solanaMainnet } from "./network";

export class NotYourTransaction extends Error {}

/** Confirms a landed transaction was signed by `owner` and called `program`. */
export async function transactionStatus(signature: string, owner: string, program: PublicKey) {
  const conn = new Connection(process.env.SOLANA_RPC_URL || solanaMainnet.rpc, "confirmed");
  const tx = await conn.getParsedTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  if (!tx) return { status: "pending" as const };
  const keys = tx.transaction.message.accountKeys;
  if (keys[0]?.pubkey.toBase58() !== owner) throw new NotYourTransaction("This transaction was not signed by your wallet.");
  if (!keys.some((k) => k.pubkey.equals(program))) throw new NotYourTransaction("This transaction is not for this venue.");
  return { status: tx.meta?.err ? ("failed" as const) : ("confirmed" as const), slot: tx.slot, blockTime: tx.blockTime ?? null };
}
