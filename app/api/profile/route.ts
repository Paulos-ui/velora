import { z } from "zod";
import { claimUsername, loadProfile } from "@/services/profile";
import { rateLimit } from "@/lib/server/rate-limit";
import { requireUser, Unauthorized, userSolanaWallets } from "@/lib/server/session";

async function identity(request: Request) {
  const user = await requireUser(request);
  const wallets = await userSolanaWallets(user.userId).catch(() => []);
  return { userId: user.userId, wallet: wallets[0] ?? null };
}

/** The signed-in user's handle, balances and trading streak. */
export async function GET(request: Request) {
  try {
    const { userId, wallet } = await identity(request);
    return Response.json({ wallet, ...(await loadProfile(userId, wallet)) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Unauthorized) return Response.json({ error: error.message }, { status: 401 });
    return Response.json({ error: "Profile unavailable." }, { status: 503 });
  }
}

const body = z.object({ username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,20}$/) });

export async function POST(request: Request) {
  try {
    const { userId, wallet } = await identity(request);
    if (!(await rateLimit(`profile:${userId}`, 10, 600))) return Response.json({ error: "Too many attempts. Try later." }, { status: 429 });
    const input = body.safeParse(await request.json().catch(() => null));
    if (!input.success) return Response.json({ error: "Use 3–20 letters, numbers or underscores." }, { status: 400 });
    await claimUsername(userId, wallet, input.data.username);
    return Response.json({ username: input.data.username });
  } catch (error) {
    if (error instanceof Unauthorized) return Response.json({ error: error.message }, { status: 401 });
    return Response.json({ error: error instanceof Error ? error.message : "Couldn't save." }, { status: 409 });
  }
}
