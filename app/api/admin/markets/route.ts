import { z } from "zod";
import { decimalUnits } from "@/engines/amounts";
import { predictMarkets } from "@/integrations/predict";
import { AdminRejected, buildCreateMarket } from "@/integrations/predict-admin";
import { categories } from "@/lib/board/types";
import { adminWallets, Forbidden, requireAdmin } from "@/lib/server/admin";
import { db } from "@/lib/server/db";
import { rateLimit } from "@/lib/server/rate-limit";
import { base58, failure } from "@/lib/server/respond";
import { requireUser, userSolanaWallets } from "@/lib/server/session";
import { marketMeta } from "@/lib/server/velora-markets";

const forbidden = (e: unknown) => (e instanceof Forbidden ? Response.json({ error: e.message }, { status: 403 }) : null);

/** Every Velora market, including closed ones awaiting resolution. Admins only. */
export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const admins = adminWallets();
    const linked = await userSolanaWallets(user.userId);
    const mine = linked.filter((w) => admins.includes(w));
    if (!mine.length) return Response.json({ admin: false, linked, error: "This account has no admin wallet." }, { status: 403 });
    const [{ markets }, meta] = await Promise.all([predictMarkets(), marketMeta()]);
    const rows = markets
      .filter((m) => admins.includes(m.authority))
      .map((m) => {
        const saved = meta.get(m.id);
        return {
          id: m.id,
          question: saved?.question ?? m.name,
          category: saved?.category ?? null,
          resolutionSource: saved?.resolution_source ?? null,
          image: saved?.image_url ?? null,
          price: m.price,
          status: m.status,
          endAt: m.endAt,
          authority: m.authority,
          winner: m.winner === 1 ? "yes" : m.winner === 2 ? "no" : null,
        };
      });
    return Response.json({ admin: true, wallets: mine, database: Boolean(db()), markets: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return forbidden(error) ?? failure(error, [AdminRejected], "Couldn't load your markets.");
  }
}

const body = z.object({
  wallet: z.string().regex(base58),
  idempotencyKey: z.uuid(),
  question: z.string().trim().min(8).max(64).refine((q) => Buffer.byteLength(q, "utf8") <= 64, "Keep the question within 64 bytes."),
  category: z.enum(categories),
  description: z.string().trim().max(1200).default(""),
  imageUrl: z.union([z.literal(""), z.url().startsWith("https://").max(500)]).default(""),
  resolutionSource: z.string().trim().min(3).max(300),
  closesAt: z.iso.datetime(),
  startPrice: z.number().int().min(1).max(99),
  seedUsdc: z.string().max(12),
});

/** Builds the unsigned create-and-seed transaction for the admin's own wallet to sign. */
export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Check the market details." }, { status: 400 });
    const m = parsed.data;
    await requireAdmin(user.userId, m.wallet);
    if (!(await rateLimit(`admin-create:${user.userId}`, 20, 3600))) return Response.json({ error: "Too many markets this hour." }, { status: 429 });

    let seedRaw: bigint;
    try {
      seedRaw = decimalUnits(m.seedUsdc, 6);
    } catch {
      return Response.json({ error: "Use a seed amount with no more than six decimals." }, { status: 400 });
    }
    const endTs = Math.floor(Date.parse(m.closesAt) / 1000);
    const built = await buildCreateMarket({ authority: m.wallet, question: m.question, endTs, initialPriceBps: m.startPrice * 100, seedRaw });

    const store = db();
    if (store) {
      const { error } = await store.from("velora_markets").upsert({
        market: built.market,
        question: m.question,
        category: m.category,
        description: m.description,
        image_url: m.imageUrl || null,
        resolution_source: m.resolutionSource,
        closes_at: new Date(endTs * 1000).toISOString(),
        authority: m.wallet,
        status: "pending",
      });
      if (error) console.warn("velora_markets insert failed", error.code);
    }
    return Response.json({ ...built, database: Boolean(store) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return forbidden(error) ?? failure(error, [AdminRejected], "The market couldn't be prepared. Nothing was sent.");
  }
}
