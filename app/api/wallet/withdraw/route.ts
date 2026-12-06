import { z } from "zod";
import { buildWithdraw, TransferRejected } from "@/integrations/wallet-transfer";
import { rateLimit } from "@/lib/server/rate-limit";
import { base58, failure } from "@/lib/server/respond";
import { requireOwnWallet, requireUser } from "@/lib/server/session";

const body = z.object({
  wallet: z.string().regex(base58),
  to: z.string().trim().regex(base58),
  asset: z.enum(["USDC", "SOL"]),
  amount: z.number().positive().max(1_000_000),
  idempotencyKey: z.uuid(),
});

/** Builds an unsigned transfer out of the user's own wallet, for that wallet to sign. */
export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const input = body.safeParse(await request.json().catch(() => null));
    if (!input.success) return Response.json({ error: "Check the address and amount." }, { status: 400 });
    const { wallet, to, asset, amount } = input.data;
    await requireOwnWallet(user.userId, wallet);
    if (!(await rateLimit(`withdraw:${user.userId}`, 20, 3600))) return Response.json({ error: "Too many requests. Wait a little." }, { status: 429 });
    return Response.json({ ...(await buildWithdraw({ owner: wallet, to, asset, amount })), asset }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error, [TransferRejected], "The transfer couldn't be prepared. Nothing was sent.");
  }
}
