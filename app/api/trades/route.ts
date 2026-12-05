import { db } from "@/lib/server/db";
import { requireUser, Unauthorized } from "@/lib/server/session";

/** The signed-in user's trade journal (what Velora built and what landed). */
export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const store = db();
    if (!store) return Response.json({ trades: [], journal: false });
    const { data, error } = await store
      .from("trades")
      .select("desk, venue, market, side, amount_raw, signature, status, created_at, detail")
      .eq("privy_id", user.userId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    return Response.json({ trades: data, journal: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Unauthorized) return Response.json({ error: error.message }, { status: 401 });
    return Response.json({ error: "Trade history is unavailable." }, { status: 503 });
  }
}
