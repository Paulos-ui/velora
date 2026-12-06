import { z } from "zod";
import { marketOnChain } from "@/integrations/predict-admin";
import { connectPredict } from "@/integrations/predict";
import { NotYourTransaction, transactionStatus } from "@/integrations/tx-status";
import { Forbidden, requireAdmin } from "@/lib/server/admin";
import { db } from "@/lib/server/db";
import { base58, failure, signature58 } from "@/lib/server/respond";
import { requireUser } from "@/lib/server/session";

const body = z.object({
  kind: z.enum(["create", "resolve", "recover"]),
  signature: z.string().regex(signature58),
  wallet: z.string().regex(base58),
  market: z.string().regex(base58),
  note: z.string().trim().max(600).optional(),
});

/**
 * Confirms an admin's create or resolve transaction on mainnet, then records what the chain shows.
 * The database is only updated from on-chain state, never from what the browser claims.
 */
export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Check the confirmation details." }, { status: 400 });
    const { kind, signature, wallet, market, note } = parsed.data;
    await requireAdmin(user.userId, wallet);

    const status = await transactionStatus(signature, wallet, connectPredict().programId);
    if (status.status !== "confirmed") return Response.json(status);

    const chain = await marketOnChain(market);
    if (!chain || chain.authority !== wallet) return Response.json({ status: "failed", error: "The market on-chain doesn't match this wallet." });

    const store = db();
    if (store && kind !== "recover") {
      const update =
        kind === "create"
          ? { status: "live", create_signature: signature }
          : chain.resolved
            ? { status: "resolved", resolved_side: chain.winner, resolution_note: note ?? null, resolve_signature: signature, resolved_at: new Date().toISOString() }
            : null;
      if (update) {
        const { error } = await store.from("velora_markets").update(update).eq("market", market);
        if (error) console.warn("velora_markets update failed", error.code);
      }
    }
    return Response.json({ status: "confirmed", market, winner: chain.winner });
  } catch (error) {
    if (error instanceof Forbidden) return Response.json({ error: error.message }, { status: 403 });
    return failure(error, [NotYourTransaction], "Couldn't confirm that transaction yet.");
  }
}
