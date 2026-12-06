import { NextResponse } from "next/server";
import { z } from "zod";
import { exchangeCandles } from "@/integrations/market-candles";
import { intervals } from "@/lib/chart/intervals";

export const dynamic = "force-dynamic";
const query = z.object({ asset: z.enum(["SOL", "ETH", "BTC"]).default("SOL"), interval: z.enum(intervals).default("15m") });

export async function GET(request: Request) {
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Invalid query" }, { status: 400 });
  try {
    const candles = await exchangeCandles(parsed.data.asset, parsed.data.interval);
    return NextResponse.json({ asset: parsed.data.asset, interval: parsed.data.interval, candles, source: "Coinbase", observedAt: new Date().toISOString() });
  } catch (error) {
    return NextResponse.json({ available: false, reason: error instanceof Error ? error.message : "Unavailable" }, { status: 502 });
  }
}
