import { createHash } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/server/db";
import { rateLimit } from "@/lib/server/rate-limit";

const body = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  // Hidden field: people leave it empty, form-filling bots don't.
  company: z.string().max(0).optional(),
});

/** Saves a footer sign-up. Returns the same answer for new and existing emails so the list can't be probed. */
export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Enter a valid email address." }, { status: 400 });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const who = createHash("sha256").update(ip).digest("hex").slice(0, 16);
  try {
    if (!(await rateLimit(`subscribe:${who}`, 5, 3600))) return Response.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  } catch {
    return Response.json({ error: "Sign-ups are paused for a moment. Try again shortly." }, { status: 503 });
  }

  const store = db();
  if (!store) return Response.json({ error: "Sign-ups open once the database is connected." }, { status: 503 });

  const { error } = await store.from("subscribers").upsert({ email: parsed.data.email, source: "footer" }, { onConflict: "email", ignoreDuplicates: true });
  if (error) {
    console.error("subscribe failed", error.code);
    return Response.json({ error: "Couldn't save that right now. Try again shortly." }, { status: 502 });
  }
  return Response.json({ ok: true });
}
