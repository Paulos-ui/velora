import { z } from "zod";
import { perpsProgram } from "@/integrations/jupiter-perps";
import { NotYourTransaction, transactionStatus } from "@/integrations/tx-status";
import { db } from "@/lib/server/db";
import { base58, failure, signature58 } from "@/lib/server/respond";
import { requireOwnWallet, requireUser } from "@/lib/server/session";

const body = z.object({ signature: z.string().regex(signature58), wallet: z.string().regex(base58), idempotencyKey: z.uuid() });

/** Confirms the position request landed. The keeper fills it afterwards; positions are polled separately. */
export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const input = body.safeParse(await request.json().catch(() => null));
    if (!input.success) return Response.json({ error: "Check the transaction signature." }, { status: 400 });
    const { signature, wallet, idempotencyKey } = input.data;
    await requireOwnWallet(user.userId, wallet);
    const result = await transactionStatus(signature, wallet, perpsProgram);
    const store = db();
    if (store && result.status !== "pending")
      await store
        .from("trades")
        .update({ signature, status: result.status, updated_at: new Date().toISOString() })
        .eq("idempotency_key", idempotencyKey)
        .eq("privy_id", user.userId);
    return Response.json({ signature, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error, [NotYourTransaction], "Couldn't read this transaction from mainnet yet.");
  }
}
