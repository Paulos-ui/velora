import { loadTraction } from "@/services/traction";

export const dynamic = "force-dynamic";

/** Velora's own PREDICT markets, trades, traders and volume, read from Solana mainnet. */
export async function GET() {
  try {
    return Response.json(await loadTraction(), { headers: { "Cache-Control": "public, max-age=30, s-maxage=60" } });
  } catch (error) {
    console.error("Traction unavailable", error instanceof Error ? error.message : "unknown error");
    return Response.json({ error: "Live stats are unavailable right now." }, { status: 503 });
  }
}
