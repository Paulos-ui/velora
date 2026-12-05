import { loadFloors } from "@/services/floors";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json(await loadFloors(), { headers: { "Cache-Control": "public, max-age=20" } });
  } catch (error) {
    console.error("floors", error instanceof Error ? error.message : "unknown");
    return Response.json({ error: "Floors couldn't be read from PREDICT and CoinGecko right now." }, { status: 503 });
  }
}
