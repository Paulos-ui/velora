import { marketPosition } from "@/integrations/predict-activity";
import { rateLimit } from "@/lib/server/rate-limit";
import { base58 } from "@/lib/server/respond";

/** A wallet's YES and NO shares in one market, and what it can claim after resolution. Public on-chain data. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const market = params.get("market") ?? "";
  const wallet = params.get("wallet") ?? "";
  if (!base58.test(market) || !base58.test(wallet)) return Response.json({ error: "Check the market and wallet." }, { status: 400 });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
  try {
    if (!(await rateLimit(`predict-position:${ip}`, 60, 60))) return Response.json({ error: "Too many requests. Wait a little." }, { status: 429 });
    return Response.json(await marketPosition(market, wallet), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Your position can't be read right now." }, { status: 503 });
  }
}
