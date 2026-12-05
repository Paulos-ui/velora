import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null | undefined;

/**
 * Service-role Supabase client for server routes, or null when the database isn't configured.
 * Trading still works without it; the trade journal and receipts log are simply not kept.
 */
export function db() {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  client = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  return client;
}

/** Records the account on first trade so trades can reference it. */
export async function touchAccount(privyId: string, wallet: string) {
  const store = db();
  if (!store) return;
  await store.from("accounts").upsert({ privy_id: privyId, wallet, last_seen_at: new Date().toISOString() }, { onConflict: "privy_id" });
}
