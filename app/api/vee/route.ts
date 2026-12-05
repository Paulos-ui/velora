import { z } from "zod";
import { askVee, veeConfigured } from "@/services/vee";
import { db } from "@/lib/server/db";
import { rateLimit } from "@/lib/server/rate-limit";
import { privyConfigured, requireUser, Unauthorized, userSolanaWallets } from "@/lib/server/session";

const body = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(2000) })).min(1).max(16),
});

/** Vee answers with real tool reads. Signed-in users only in production; rate-limited per user. */
export async function POST(request: Request) {
  if (!veeConfigured()) return Response.json({ error: "Vee isn't switched on yet. Check back soon." }, { status: 503 });
  try {
    let userId = "local";
    let wallets: string[] = [];
    if (privyConfigured()) {
      const user = await requireUser(request);
      userId = user.userId;
      wallets = await userSolanaWallets(userId).catch(() => []);
    } else if (process.env.VERCEL === "1") {
      return Response.json({ error: "Sign in to chat with me. It keeps things fair for everyone." }, { status: 401 });
    }
    if (!(await rateLimit(`vee:${userId}`, 20, 3600))) return Response.json({ error: "We've chatted a lot this hour. Give me a little break and try again soon." }, { status: 429 });
    const input = body.safeParse(await request.json().catch(() => null));
    if (!input.success) return Response.json({ error: "Ask a question up to 2,000 characters." }, { status: 400 });

    const result = await askVee(input.data.messages.slice(-10), { wallets }, request.signal);
    await db()
      ?.from("audit_log")
      .insert({ privy_id: userId === "local" ? null : userId, action: "vee", detail: { tools: result.trace, ticket: result.ticket } });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Unauthorized) return Response.json({ error: error.message }, { status: 401 });
    console.error("vee", error instanceof Error ? error.message : "unknown");
    return Response.json({ error: "Vee couldn't answer right now." }, { status: 502 });
  }
}
