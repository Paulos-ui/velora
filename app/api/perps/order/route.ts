import { z } from "zod";
import { buildCloseRequest, buildOpenRequest, perpAssets, PerpsRejected } from "@/integrations/jupiter-perps";
import { db, touchAccount } from "@/lib/server/db";
import { rateLimit } from "@/lib/server/rate-limit";
import { base58, failure } from "@/lib/server/respond";
import { requireOwnWallet, requireUser } from "@/lib/server/session";

const asset = z.enum(Object.keys(perpAssets) as [keyof typeof perpAssets, ...(keyof typeof perpAssets)[]]);
const common = { asset, side: z.enum(["long", "short"]), slippageBps: z.number().int(), wallet: z.string().regex(base58), idempotencyKey: z.uuid() };
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("open"), collateralUsd: z.number().finite(), leverage: z.number().finite(), ...common }),
  z.object({ action: z.literal("close"), ...common }),
]);

/** Builds and simulates a Jupiter Perps market request for the user's own wallet to sign. */
export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const input = body.safeParse(await request.json().catch(() => null));
    if (!input.success) return Response.json({ error: "Check the order fields." }, { status: 400 });
    const order = input.data;
    if (!(await rateLimit(`perps-order:${user.userId}`, 10, 60))) return Response.json({ error: "Too many orders. Wait a minute." }, { status: 429 });
    await requireOwnWallet(user.userId, order.wallet);

    const built =
      order.action === "open"
        ? await buildOpenRequest({ owner: order.wallet, asset: order.asset, side: order.side, collateralUsd: order.collateralUsd, leverage: order.leverage, slippageBps: order.slippageBps })
        : await buildCloseRequest({ owner: order.wallet, asset: order.asset, side: order.side, slippageBps: order.slippageBps });

    const store = db();
    if (store) {
      await touchAccount(user.userId, order.wallet);
      await store.from("trades").upsert(
        {
          privy_id: user.userId,
          desk: "perps",
          venue: "jupiter-perps",
          market: order.asset,
          side: `${order.action}:${order.side}`,
          amount_raw: order.action === "open" ? String(Math.round(order.collateralUsd * 1e6)) : "0",
          status: "built",
          idempotency_key: order.idempotencyKey,
          detail: { ...("leverage" in order ? { leverage: order.leverage } : {}), referencePrice: built.referencePrice, positionRequest: built.positionRequest },
        },
        { onConflict: "idempotency_key", ignoreDuplicates: true },
      );
    }
    return Response.json(built, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error, [PerpsRejected], "The order couldn't be prepared. Nothing was sent.");
  }
}
