import { perpTrades } from "@/integrations/jupiter-perps-api";
import { rateLimit } from "@/lib/server/rate-limit";
import { base58 } from "@/lib/server/respond";

/** A wallet's filled Jupiter Perps trades. The data is public on-chain history. */
export async function GET(request: Request) {
  const wallet = new URL(request.url).searchParams.get("wallet") ?? "";
  if (!base58.test(wallet)) return Response.json({ error: "Check the wallet address." }, { status: 400 });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
  try {
    if (!(await rateLimit(`perps-history:${ip}`, 60, 60))) return Response.json({ error: "Too many requests. Wait a little." }, { status: 429 });
    return Response.json({ trades: await perpTrades(wallet) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Trade history is unavailable right now." }, { status: 503 });
  }
}
