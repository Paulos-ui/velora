import { NextResponse } from "next/server";
import { z } from "zod";
import { fairPriceFor } from "@/services/fair-price";

export const dynamic = "force-dynamic";

const query = z.object({
  q: z.string().min(8).max(200),
  closesAt: z.iso.datetime({ offset: true }),
  pool: z.coerce.number().min(0).max(1).optional(),
});

/** CoinGecko fair-price check for one crypto price market. Read-only; CoinGecko responses are cached upstream. */
export async function GET(request: Request) {
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Invalid query" }, { status: 400 });
  try {
    const result = await fairPriceFor({ question: parsed.data.q, closesAt: parsed.data.closesAt, pool: parsed.data.pool ?? null });
    if (!result) return NextResponse.json({ applicable: false });
    return NextResponse.json({ applicable: true, source: "CoinGecko", ...result }, { headers: { "Cache-Control": "public, max-age=15, s-maxage=30" } });
  } catch (error) {
    console.error("Fair price unavailable", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "CoinGecko data is unavailable right now." }, { status: 503 });
  }
}
