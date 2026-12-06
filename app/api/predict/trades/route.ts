import { marketTrades } from "@/integrations/predict-activity";
import { rateLimit } from "@/lib/server/rate-limit";
import { base58 } from "@/lib/server/respond";

/** Recent swaps on one PREDICT market, read from its on-chain transactions. */
export async function GET(request: Request) {
  const market = new URL(request.url).searchParams.get("market") ?? "";
  if (!base58.test(market)) return Response.json({ error: "Check the market." }, { status: 400 });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
  try {
    if (!(await rateLimit(`predict-trades:${ip}`, 30, 60))) return Response.json({ error: "Too many requests. Wait a little." }, { status: 429 });
    return Response.json({ trades: await marketTrades(market), observedAt: new Date().toISOString() }, { headers: { "Cache-Control": "public, max-age=15" } });
  } catch {
    return Response.json({ error: "This market's trades can't be read right now." }, { status: 503 });
  }
}
