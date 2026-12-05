import { z } from "zod";
import { decimalUnits } from "@/engines/amounts";
import { dflowOrder, DflowRejected, proofVerified } from "@/integrations/venues/dflow";
import { db, touchAccount } from "@/lib/server/db";
import { dflowMarket, kalshiTicker } from "@/lib/server/dflow-market";
import { rateLimit } from "@/lib/server/rate-limit";
import { base58, failure } from "@/lib/server/respond";
import { requireOwnWallet, requireUser } from "@/lib/server/session";

const body = z.object({
  market: z.string().regex(kalshiTicker),
  side: z.enum(["yes", "no"]),
  amount: z.string().max(18),
  wallet: z.string().regex(base58),
  idempotencyKey: z.uuid(),
});

/** Asks DFlow for an unsigned buy of a Kalshi outcome for the signed-in user's own, Proof-verified wallet. */
export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const input = body.safeParse(await request.json().catch(() => null));
    if (!input.success) return Response.json({ error: "Check market, side, amount and wallet." }, { status: 400 });
    const { market, side, amount, wallet, idempotencyKey } = input.data;
    let amountRaw: bigint;
    try {
      amountRaw = decimalUnits(amount, 6);
    } catch {
      return Response.json({ error: "Use an amount with no more than six decimals." }, { status: 400 });
    }
    if (amountRaw <= 0n || amountRaw > 1_000_000_000n) return Response.json({ error: "Trade between $0.01 and $1,000." }, { status: 400 });
    if (!(await rateLimit(`dflow-order:${user.userId}`, 10, 60))) return Response.json({ error: "Too many orders. Wait a minute." }, { status: 429 });
    await requireOwnWallet(user.userId, wallet);
    if (!(await proofVerified(wallet))) throw new DflowRejected("Verify your wallet with DFlow Proof before buying Kalshi markets.");

    const { outputMint } = await dflowMarket(market, side);
    const order = await dflowOrder({ outputMint, amountRaw, user: wallet });
    if (!order.transaction) throw new DflowRejected("DFlow didn't return a transaction for this order.");

    const store = db();
    if (store) {
      await touchAccount(user.userId, wallet);
      await store.from("trades").upsert(
        {
          privy_id: user.userId,
          desk: "predict",
          venue: "dflow",
          market,
          side: `buy:${side}`,
          amount_raw: String(amountRaw),
          status: "built",
          idempotency_key: idempotencyKey,
          detail: { outAmount: order.outAmount, executionMode: order.executionMode, outputMint, wallet },
        },
        { onConflict: "idempotency_key", ignoreDuplicates: true },
      );
    }
    return Response.json(
      { transaction: order.transaction, executionMode: order.executionMode, lastValidBlockHeight: order.lastValidBlockHeight ?? null, outputMint },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return failure(error, [DflowRejected], "The Kalshi order couldn't be prepared. Nothing was sent.");
  }
}
