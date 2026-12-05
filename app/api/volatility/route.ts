import { NextResponse } from "next/server";
import { z } from "zod";
import { coingeckoConfigured, realisedVolatility, spotPrices, assets } from "@/integrations/coingecko-data";

export const dynamic = "force-dynamic";
const query = z.object({ asset: z.enum(["SOL", "ETH", "BTC"]).default("SOL") });

export async function GET(request: Request) {
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Invalid query" }, { status: 400 });
  if (!coingeckoConfigured()) return NextResponse.json({ available: false, reason: "CoinGecko key not configured." }, { status: 503 });
  try {
    const asset = parsed.data.asset;
    const [vol, spot] = await Promise.all([realisedVolatility(asset), spotPrices([assets[asset].id])]);
    return NextResponse.json({ available: true, asset, sigma: vol.sigma, samples: vol.samples, spot: spot.data[assets[asset].id]?.usd ?? null, source: "CoinGecko", observedAt: vol.observedAt });
  } catch (error) {
    return NextResponse.json({ available: false, reason: error instanceof Error ? error.message : "Unavailable" }, { status: 502 });
  }
}
