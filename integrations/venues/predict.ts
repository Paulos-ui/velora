import "server-only";
import { predictMarkets } from "@/integrations/predict";
import { categorize, clampPrice, type BoardRow } from "@/lib/board/types";
import { adminWallets } from "@/lib/server/admin";
import { marketMeta } from "@/lib/server/velora-markets";

/**
 * Every open PREDICT pm-AMM market on mainnet with USDC collateral and a live price.
 * Markets created by a Velora admin wallet carry `byVelora`; the database adds category, picture and description.
 */
export async function predictRows(): Promise<BoardRow[]> {
  const admins = new Set(adminWallets());
  const [{ markets }, meta] = await Promise.all([predictMarkets(), marketMeta()]);
  return markets
    // Other builders' test markets ("canary", "test", "demo") stay off the board.
    .filter((m) => m.status === "Open" && m.name.length >= 4 && m.price != null && (admins.has(m.authority) || !/\b(test|testing|canary|demo|debug|private)\b/i.test(m.name)))
    .map((m) => {
      const saved = meta.get(m.id);
      const yes = clampPrice(m.price);
      const byVelora = admins.has(m.authority);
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
        byVelora,
        mints: { yes: m.yesMint, no: m.noMint },
      };
    });
}
