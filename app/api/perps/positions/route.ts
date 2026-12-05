import { readPositions } from "@/integrations/jupiter-perps";
import { rateLimit } from "@/lib/server/rate-limit";
import { base58 } from "@/lib/server/respond";

/** Public on-chain read of a wallet's Jupiter Perps positions. */
export async function GET(request: Request) {
  const wallet = new URL(request.url).searchParams.get("wallet") ?? "";
  if (!base58.test(wallet)) return Response.json({ error: "Enter a valid wallet." }, { status: 400 });
  if (!(await rateLimit("perps-positions", 120, 60))) return Response.json({ error: "Busy. Try again shortly." }, { status: 429 });
  try {
    return Response.json({ positions: await readPositions(wallet), observedAt: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Positions couldn't be read from mainnet." }, { status: 503 });
  }
}
