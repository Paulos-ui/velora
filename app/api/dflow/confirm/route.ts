import { Connection, PublicKey, type TokenBalance } from "@solana/web3.js";
import { z } from "zod";
import { dflowOrderStatus, mintDecimals } from "@/integrations/venues/dflow";
import { solanaMainnet } from "@/integrations/network";
import { db } from "@/lib/server/db";
import { toMicro } from "@/lib/server/dflow-market";
import { base58, failure, signature58 } from "@/lib/server/respond";
import { requireOwnWallet, requireUser } from "@/lib/server/session";

class NotYours extends Error {}

const body = z.object({
  signature: z.string().regex(signature58),
  wallet: z.string().regex(base58),
  outputMint: z.string().regex(base58),
  executionMode: z.enum(["sync", "async"]),
  lastValidBlockHeight: z.number().int().nullish(),
  idempotencyKey: z.uuid(),
});

/** Confirms a DFlow buy: the user's transaction must land, and an async order must fill. */
export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const input = body.safeParse(await request.json().catch(() => null));
    if (!input.success) return Response.json({ error: "Check the transaction signature." }, { status: 400 });
    const { signature, wallet, outputMint, executionMode, lastValidBlockHeight, idempotencyKey } = input.data;
    await requireOwnWallet(user.userId, wallet);

    const conn = new Connection(process.env.SOLANA_RPC_URL || solanaMainnet.rpc, "confirmed");
    const tx = await conn.getParsedTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    if (!tx) return Response.json({ status: "pending" });
    if (tx.transaction.message.accountKeys[0]?.pubkey.toBase58() !== wallet) throw new NotYours("This transaction was not signed by your wallet.");
    let status: "pending" | "confirmed" | "failed" = tx.meta?.err ? "failed" : "confirmed";
    let receivedRaw: string | null = null;

    if (status === "confirmed" && executionMode === "async") {
      const order = await dflowOrderStatus(signature, lastValidBlockHeight);
      status = order.status === "closed" ? "confirmed" : ["failed", "expired"].includes(order.status) ? "failed" : "pending";
      if (status === "confirmed") {
        const account = await conn.getParsedTokenAccountsByOwner(new PublicKey(wallet), {
          mint: new PublicKey(outputMint),
        });
        const held = account.value.reduce((sum, a) => sum + BigInt(a.account.data.parsed?.info?.tokenAmount?.amount ?? "0"), 0n);
        receivedRaw = toMicro(String(held), await mintDecimals(outputMint));
      }
    } else if (status === "confirmed") {
      const balance = (list: TokenBalance[] | null | undefined) =>
        BigInt(list?.find((b) => b.owner === wallet && b.mint === outputMint)?.uiTokenAmount.amount ?? "0");
      const delta = balance(tx.meta?.postTokenBalances) - balance(tx.meta?.preTokenBalances);
      receivedRaw = toMicro(String(delta), await mintDecimals(outputMint));
    }

    const store = db();
    if (store && status !== "pending") {
      await store
        .from("trades")
        .update({ signature, status, updated_at: new Date().toISOString(), detail: { wallet, outputMint, executionMode, receivedRaw } })
        .eq("idempotency_key", idempotencyKey)
        .eq("privy_id", user.userId);
    }
    return Response.json({ signature, status, receivedRaw, slot: tx.slot }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error, [NotYours], "Couldn't read this transaction from mainnet yet.");
  }
}
