import { loadPortfolio } from "@/services/portfolio";
import { rateLimit } from "@/lib/server/rate-limit";
import { base58 } from "@/lib/server/respond";

/** Public chain read for one wallet. */
export async function GET(request: Request) {
  const wallet = new URL(request.url).searchParams.get("wallet") ?? "";
  if (!base58.test(wallet)) return Response.json({ error: "Enter a valid wallet." }, { status: 400 });
  if (!(await rateLimit("portfolio", 60, 60))) return Response.json({ error: "Busy. Try again shortly." }, { status: 429 });
  try {
    return Response.json(await loadPortfolio(wallet), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Portfolio unavailable." }, { status: 503 });
  }
}
