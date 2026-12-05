import { NextResponse } from "next/server";
import { coingeckoConfigured, spotPrices } from "@/integrations/coingecko-data";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!coingeckoConfigured()) return NextResponse.json({ available: false, reason: "CoinGecko key not configured." }, { status: 503 });
  try {
    return NextResponse.json({ available: true, ...(await spotPrices()), source: "CoinGecko" });
  } catch (error) {
    return NextResponse.json({ available: false, reason: error instanceof Error ? error.message : "Unavailable" }, { status: 502 });
  }
}
