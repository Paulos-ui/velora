import { z } from "zod";
import { AdminRejected, buildResolveMarket } from "@/integrations/predict-admin";
import { Forbidden, requireAdmin } from "@/lib/server/admin";
import { rateLimit } from "@/lib/server/rate-limit";
import { base58, failure } from "@/lib/server/respond";
import { requireUser } from "@/lib/server/session";

const body = z.object({
  wallet: z.string().regex(base58),
  market: z.string().regex(base58),
  side: z.enum(["yes", "no"]),
  idempotencyKey: z.uuid(),
});

/** Builds the unsigned resolve transaction. Only the market's own authority wallet can sign it. */
export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Pick a market and a winning side." }, { status: 400 });
    const { wallet, market, side } = parsed.data;
    await requireAdmin(user.userId, wallet);
    if (!(await rateLimit(`admin-resolve:${user.userId}`, 30, 3600))) return Response.json({ error: "Too many requests. Wait a little." }, { status: 429 });
    const built = await buildResolveMarket({ authority: wallet, market, side });
    return Response.json({ ...built, market }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Forbidden) return Response.json({ error: error.message }, { status: 403 });
    return failure(error, [AdminRejected], "The resolution couldn't be prepared. Nothing was sent.");
  }
}
