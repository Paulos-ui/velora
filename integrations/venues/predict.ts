import "server-only";
import { predictMarkets } from "@/integrations/predict";
import { categorize, clampPrice, type BoardRow } from "@/lib/board/types";
import { adminWallets } from "@/lib/server/admin";
import { marketMeta } from "@/lib/server/velora-markets";

type Market = Awaited<ReturnType<typeof predictMarkets>>["markets"][number];
type Meta = Awaited<ReturnType<typeof marketMeta>>;

function toRow(m: Market, meta: Meta, admins: Set<string>): BoardRow {
  const saved = meta.get(m.id);
  const yes = clampPrice(m.price);
  const winner = m.winner === 1 ? "yes" : m.winner === 2 ? "no" : null;
  return {
    venue: "predict" as const,
    id: m.id,
    eventId: m.id,
    eventTitle: saved?.question ?? m.name,
    label: null,
    category: saved?.category ?? categorize(m.name),
    yes: m.status === "Resolved" ? (winner === "yes" ? 1 : winner === "no" ? 0 : null) : yes,
    no: m.status === "Resolved" ? (winner === "no" ? 1 : winner === "yes" ? 0 : null) : yes == null ? null : 1 - yes,
    volume: null,
    closesAt: m.endAt,
    tradable: m.status === "Open" && yes != null,
    url: `https://solscan.io/account/${m.id}`,
    image: saved?.image_url ?? null,
    description: saved?.description || null,
    resolutionSource: saved?.resolution_source ?? null,
    byVelora: admins.has(m.authority),
    mints: { yes: m.yesMint, no: m.noMint },
    status: m.status as BoardRow["status"],
    winner,
  };
}

/**
 * Every open PREDICT pm-AMM market on mainnet with USDC collateral and a live price.
 * Markets created by a Velora admin wallet carry `byVelora`; the database adds category, picture and description.
 */
export async function predictRows(): Promise<BoardRow[]> {
  const admins = new Set(adminWallets());
  const [{ markets }, meta] = await Promise.all([predictMarkets(), marketMeta()]);
  const rows = markets
    // Other builders' test markets ("canary", "test", "demo") stay off the board.
    .filter((m) => m.status === "Open" && m.name.length >= 4 && m.price != null && (admins.has(m.authority) || !/\b(test|testing|canary|demo|debug|private)\b/i.test(m.name)))
    .map((m) => toRow(m, meta, admins));
  // A question Velora created twice (a retried signature) shows once: the lowest account address is kept, so the choice is stable.
  const keep = new Map<string, string>();
  for (const r of rows) {
    if (!r.byVelora) continue;
    const key = r.eventTitle.trim().toLowerCase();
    const current = keep.get(key);
    if (!current || r.id < current) keep.set(key, r.id);
  }
  return rows.filter((r) => !r.byVelora || keep.get(r.eventTitle.trim().toLowerCase()) === r.id);
}

/** One PREDICT market in any state (open, awaiting resolution or resolved), so its page and claims keep working. */
export async function predictRow(id: string): Promise<BoardRow | null> {
  const admins = new Set(adminWallets());
  const [{ markets }, meta] = await Promise.all([predictMarkets(), marketMeta()]);
  const m = markets.find((x) => x.id === id);
  return m ? toRow(m, meta, admins) : null;
}
