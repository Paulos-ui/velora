import { z } from "zod";
import { confirmPredictSwap, TradeRejected } from "@/integrations/predict-trade";
import { db } from "@/lib/server/db";
import { base58, failure, signature58 } from "@/lib/server/respond";
import { requireOwnWallet, requireUser } from "@/lib/server/session";

const body = z.object({
  signature: z.string().regex(signature58),
  wallet: z.string().regex(base58),
  outputMint: z.string().regex(base58),
  idempotencyKey: z.uuid(),
});

/** Checks a submitted swap on mainnet and records the result against the user's trade. */
export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const input = body.safeParse(await request.json().catch(() => null));
    if (!input.success) return Response.json({ error: "Check the transaction signature." }, { status: 400 });
    const { signature, wallet, outputMint, idempotencyKey } = input.data;
    await requireOwnWallet(user.userId, wallet);

    const result = await confirmPredictSwap(signature, wallet, outputMint);
    const store = db();
    if (store && result.status !== "pending") {
      await store
        .from("trades")
        .update({
          signature,
          status: result.status,
          updated_at: new Date().toISOString(),
          detail: { wallet, outputMint, ...result },
        })
        .eq("idempotency_key", idempotencyKey)
        .eq("privy_id", user.userId);
    }
    return Response.json({ signature, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error, [TradeRejected], "Couldn't read this transaction from mainnet yet.");
  }
}
