import { z } from "zod";
import { decimalUnits } from "@/engines/amounts";
import { dflowOrder, DflowRejected, mintDecimals } from "@/integrations/venues/dflow";
import { dflowMarket, kalshiTicker, toMicro } from "@/lib/server/dflow-market";
import { rateLimit } from "@/lib/server/rate-limit";
import { failure } from "@/lib/server/respond";

const query = z.object({ id: z.string().regex(kalshiTicker), side: z.enum(["yes", "no"]), amount: z.string().max(18) });

/** Live price for buying a Kalshi outcome with USDC through DFlow. No wallet needed. */
export async function GET(request: Request) {
  const input = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!input.success) return Response.json({ error: "Check market, side and amount." }, { status: 400 });
  let raw: bigint;
  try {
    raw = decimalUnits(input.data.amount, 6);
  } catch {
    return Response.json({ error: "Use an amount with no more than six decimals." }, { status: 400 });
  }
  try {
    if (!(await rateLimit("dflow-quote", 30, 60))) return Response.json({ error: "Quotes are busy. Try again in a moment." }, { status: 429 });
    const { outputMint } = await dflowMarket(input.data.id, input.data.side);
    const [order, decimals] = await Promise.all([dflowOrder({ outputMint, amountRaw: raw }), mintDecimals(outputMint)]);
    return Response.json(
      {
        estimatedOutputRaw: toMicro(order.outAmount, decimals),
        minimumOutputRaw: toMicro(order.minOutAmount ?? order.otherAmountThreshold ?? order.outAmount, decimals),
        feeMicroUsdc: "0",
        slippageBps: null,
        priceImpactPct: order.priceImpactPct ?? null,
        observedAt: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return failure(error, [DflowRejected], "This Kalshi price is unavailable right now.");
  }
}
