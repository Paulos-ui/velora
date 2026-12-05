import { perpPrices } from "@/integrations/jupiter-perps";

export async function GET() {
  try {
    return Response.json(await perpPrices(), { headers: { "Cache-Control": "public, max-age=3" } });
  } catch {
    return Response.json({ error: "Reference prices are unavailable right now." }, { status: 503 });
  }
}
