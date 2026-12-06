import { z } from "zod";
import { marketPosition } from "@/integrations/predict-activity";
import { buildClaim, TradeRejected } from "@/integrations/predict-trade";
import { db, touchAccount } from "@/lib/server/db";
import { rateLimit } from "@/lib/server/rate-limit";
import { base58, failure } from "@/lib/server/respond";
import { requireOwnWallet, requireUser } from "@/lib/server/session";

const body = z.object({ market: z.string().regex(base58), wallet: z.string().regex(base58), idempotencyKey: z.uuid() });

/** Builds an unsigned claim of a resolved market's winnings for the user's own wallet to sign. */
export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const input = body.safeParse(await request.json().catch(() => null));
    if (!input.success) return Response.json({ error: "Check the market and wallet." }, { status: 400 });
    const { market, wallet, idempotencyKey } = input.data;
    await requireOwnWallet(user.userId, wallet);
    if (!(await rateLimit(`predict-claim:${user.userId}`, 20, 600))) return Response.json({ error: "Too many requests. Wait a little." }, { status: 429 });

    const position = await marketPosition(market, wallet);
    if (!position.resolved) return Response.json({ error: "This market hasn't been resolved yet." }, { status: 409 });
    if (BigInt(position.yesRaw) + BigInt(position.noRaw) <= 0n) return Response.json({ error: "This wallet holds no shares in this market." }, { status: 409 });
    const built = await buildClaim({ owner: wallet, market });

    const store = db();
    if (store) {
      await touchAccount(user.userId, wallet);
      await store.from("trades").upsert(
        {
          privy_id: user.userId,
          desk: "predict",
          venue: "predict",
          market,
          side: `claim:${position.winner ?? "none"}`,
          amount_raw: position.claimableRaw,
          status: "built",
          idempotency_key: idempotencyKey,
          detail: { wallet, claimableRaw: position.claimableRaw },
        },
        { onConflict: "idempotency_key", ignoreDuplicates: true },
      );
    }
    return Response.json({ ...built, claimableRaw: position.claimableRaw }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error, [TradeRejected], "The claim couldn't be prepared. Nothing was sent.");
  }
}
