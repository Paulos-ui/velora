import { z } from "zod";
import { decimalUnits } from "@/engines/amounts";
import { buildPredictSwap, TradeRejected } from "@/integrations/predict-trade";
import { db, touchAccount } from "@/lib/server/db";
import { rateLimit } from "@/lib/server/rate-limit";
import { base58, failure } from "@/lib/server/respond";
import { requireOwnWallet, requireUser } from "@/lib/server/session";

const body = z.object({
  market: z.string().regex(base58),
  side: z.enum(["yes", "no"]),
  action: z.enum(["buy", "sell"]),
  amount: z.string().max(18),
  wallet: z.string().regex(base58),
  idempotencyKey: z.uuid(),
});

/** Builds and simulates an unsigned PREDICT swap for the signed-in user's own wallet. */
export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const input = body.safeParse(await request.json().catch(() => null));
    if (!input.success) return Response.json({ error: "Check market, side, amount and wallet." }, { status: 400 });
    const { market, side, action, amount, wallet, idempotencyKey } = input.data;
    let amountRaw: bigint;
    try {
      amountRaw = decimalUnits(amount, 6);
    } catch {
      return Response.json({ error: "Use an amount with no more than six decimals." }, { status: 400 });
    }
    if (!(await rateLimit(`predict-order:${user.userId}`, 10, 60))) return Response.json({ error: "Too many orders. Wait a minute." }, { status: 429 });
    await requireOwnWallet(user.userId, wallet);

    const built = await buildPredictSwap({ market, side, action, amountRaw, owner: wallet });
    const store = db();
    if (store) {
      await touchAccount(user.userId, wallet);
      await store.from("trades").upsert(
        {
          privy_id: user.userId,
          desk: "predict",
          venue: "predict",
          market,
          side: `${action}:${side}`,
          amount_raw: String(amountRaw),
          status: "built",
          idempotency_key: idempotencyKey,
          detail: { estimatedOutputRaw: built.estimatedOutputRaw, minimumOutputRaw: built.minimumOutputRaw, feeMicroUsdc: built.feeMicroUsdc, wallet },
        },
        { onConflict: "idempotency_key", ignoreDuplicates: true },
      );
    }
    return Response.json({ ...built, journal: Boolean(store) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error, [TradeRejected], "The trade couldn't be prepared. Nothing was sent.");
  }
}
