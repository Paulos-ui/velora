import "server-only";
import { predictMarkets } from "@/integrations/predict";
import { categorize, clampPrice, type BoardRow } from "@/lib/board/types";
import { adminWallets } from "@/lib/server/admin";
import { marketMeta } from "@/lib/server/velora-markets";

/**
 * Velora's markets: PREDICT pm-AMM markets on mainnet whose authority is a Velora admin wallet.
 * The chain decides which markets are ours; the database only adds category, picture and description.
 */
export async function predictRows(): Promise<BoardRow[]> {
  const admins = new Set(adminWallets());
  if (!admins.size) return [];
  const [{ markets }, meta] = await Promise.all([predictMarkets(), marketMeta()]);
  return markets
    .filter((m) => m.status === "Open" && m.name && admins.has(m.authority))
    .map((m) => {
      const saved = meta.get(m.id);
      const yes = clampPrice(m.price);
      return {
        venue: "predict" as const,
        id: m.id,
        eventId: m.id,
        eventTitle: saved?.question ?? m.name,
        label: null,
        category: saved?.category ?? categorize(m.name),
        yes,
        no: yes == null ? null : 1 - yes,
        volume: null,
        closesAt: m.endAt,
        tradable: true,
        url: `https://solscan.io/account/${m.id}`,
        image: saved?.image_url ?? null,
        description: saved?.description || null,
        resolutionSource: saved?.resolution_source ?? null,
      };
    });
}
