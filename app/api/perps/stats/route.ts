import { marketStats } from "@/integrations/jupiter-perps-api";
import { perpAssetList, type Asset } from "@/lib/perps";

/** 24h stats and pool rates for one Jupiter Perps market. */
export async function GET(request: Request) {
  const asset = (new URL(request.url).searchParams.get("asset") ?? "").toUpperCase();
  if (!perpAssetList.includes(asset as Asset)) return Response.json({ error: "Unknown market." }, { status: 400 });
  try {
    return Response.json(await marketStats(asset as Asset), { headers: { "Cache-Control": "public, max-age=10" } });
  } catch {
    return Response.json({ error: "Market stats are unavailable right now." }, { status: 503 });
  }
}
