import { z } from "zod";
import { decimalUnits } from "@/engines/amounts";
import { adminFunds, AdminRejected, buildAddLiquidity, buildRecover } from "@/integrations/predict-admin";
import { Forbidden, requireAdmin } from "@/lib/server/admin";
import { rateLimit } from "@/lib/server/rate-limit";
import { base58, failure } from "@/lib/server/respond";
import { requireUser } from "@/lib/server/session";

const forbidden = (e: unknown) => (e instanceof Forbidden ? Response.json({ error: e.message }, { status: 403 }) : null);

/** What the admin wallet can take back from one market. */
export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const params = new URL(request.url).searchParams;
    const market = params.get("market") ?? "";
    const wallet = params.get("wallet") ?? "";
    if (!base58.test(market) || !base58.test(wallet)) return Response.json({ error: "Check the market and wallet." }, { status: 400 });
    await requireAdmin(user.userId, wallet);
    return Response.json(await adminFunds(market, wallet), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return forbidden(error) ?? failure(error, [AdminRejected], "Couldn't read this market's funds.");
  }
}

const body = z.object({
  wallet: z.string().regex(base58),
  market: z.string().regex(base58),
  step: z.enum(["add", "withdraw", "redeem", "claim"]),
  /** USDC to add, for the "add" step only. */
  amountUsdc: z.string().regex(/^\d{1,5}(\.\d{1,6})?$/).optional(),
  idempotencyKey: z.uuid(),
});

/** Builds one unsigned liquidity step (add, withdraw, redeem or claim) for the admin's own wallet to sign. */
export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Check the market and step." }, { status: 400 });
    const { wallet, market, step, amountUsdc } = parsed.data;
    if (step === "add" && !amountUsdc) return Response.json({ error: "Enter how much USDC to add." }, { status: 400 });
    await requireAdmin(user.userId, wallet);
    if (!(await rateLimit(`admin-recover:${user.userId}`, 60, 3600))) return Response.json({ error: "Too many requests. Wait a little." }, { status: 429 });
    const built =
      step === "add"
        ? await buildAddLiquidity({ authority: wallet, market, amountRaw: decimalUnits(amountUsdc!, 6) })
        : await buildRecover({ authority: wallet, market, step });
    return Response.json({ ...built, market }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return forbidden(error) ?? failure(error, [AdminRejected], "That step couldn't be prepared. Nothing was sent.");
  }
}
