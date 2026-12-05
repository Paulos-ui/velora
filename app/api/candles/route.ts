import { NextResponse } from "next/server";
import { z } from "zod";
import { candles, coingeckoConfigured } from "@/integrations/coingecko-data";

export const dynamic = "force-dynamic";
const query = z.object({ asset: z.enum(["SOL", "ETH", "BTC"]).default("SOL"), days: z.enum(["1", "7", "14", "30", "90"]).default("30") });

export async function GET(request: Request) {
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Invalid query" }, { status: 400 });
  if (!coingeckoConfigured()) return NextResponse.json({ available: false, reason: "CoinGecko key not configured." }, { status: 503 });
  try {
    const rows = await candles(parsed.data.asset, parsed.data.days);
    return NextResponse.json({ available: true, asset: parsed.data.asset, candles: rows, source: "CoinGecko", observedAt: new Date().toISOString() });
  } catch (error) {
    return NextResponse.json({ available: false, reason: error instanceof Error ? error.message : "Unavailable" }, { status: 502 });
  }
}
