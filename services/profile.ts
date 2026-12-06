import "server-only";
import { db } from "@/lib/server/db";
import { walletBalances } from "@/integrations/solana";
import { solanaMainnet } from "@/integrations/network";
import { tradingStreak } from "@/lib/streak";

export async function loadProfile(privyId: string, wallet: string | null) {
  const store = db();
  const [account, trades, balances] = await Promise.all([
    store ? store.from("accounts").select("username").eq("privy_id", privyId).maybeSingle() : null,
    store ? store.from("trades").select("created_at, amount_raw, side").eq("privy_id", privyId).eq("status", "confirmed").order("created_at", { ascending: false }).limit(400) : null,
    wallet ? walletBalances(wallet).catch(() => null) : null,
  ]);
  const holding = (mint: string) => balances?.holdings.filter((h) => h.mint === mint).reduce((s, h) => s + Number(h.raw) / 10 ** h.decimals, 0) ?? null;
  const confirmed = trades?.data?.map((t) => t.created_at as string) ?? [];
  return {
    username: (account?.data?.username as string | null) ?? null,
    usdc: holding(solanaMainnet.usdcMint),
    sol: holding(solanaMainnet.nativeMint),
    trades: confirmed.length,
    volumeUsd: (trades?.data ?? []).filter((t) => !String(t.side ?? "").startsWith("claim")).reduce((s, t) => s + Number(t.amount_raw ?? 0) / 1e6, 0),
    streak: tradingStreak(confirmed),
    journal: Boolean(store),
  };
}

export async function claimUsername(privyId: string, wallet: string | null, username: string) {
  const store = db();
  if (!store) throw new Error("Usernames open once Velora's database is connected.");
  const { error } = await store
    .from("accounts")
    .upsert({ privy_id: privyId, wallet, username, last_seen_at: new Date().toISOString() }, { onConflict: "privy_id" });
  if (error?.code === "23505") throw new Error("That username is taken.");
  if (error) throw new Error("Couldn't save your username.");
}
