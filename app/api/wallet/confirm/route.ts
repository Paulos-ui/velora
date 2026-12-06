import { z } from "zod";
import { NotYourTransaction, transactionStatus } from "@/integrations/tx-status";
import { transferProgram } from "@/integrations/wallet-transfer";
import { base58, failure, signature58 } from "@/lib/server/respond";
import { requireOwnWallet, requireUser } from "@/lib/server/session";

const body = z.object({
  signature: z.string().regex(signature58),
  wallet: z.string().regex(base58),
  asset: z.enum(["USDC", "SOL"]),
  idempotencyKey: z.uuid(),
});

/** Confirms a withdrawal landed, signed by the user's wallet. */
export async function POST(request: Request) {
  try {
    const user = await requireUser(request);
    const input = body.safeParse(await request.json().catch(() => null));
    if (!input.success) return Response.json({ error: "Check the transaction signature." }, { status: 400 });
    const { signature, wallet, asset } = input.data;
    await requireOwnWallet(user.userId, wallet);
    return Response.json({ signature, ...(await transactionStatus(signature, wallet, transferProgram(asset))) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error, [NotYourTransaction], "Couldn't read this transaction from mainnet yet.");
  }
}
