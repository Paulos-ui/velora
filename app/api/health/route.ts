import { hasRedis } from "@/lib/server/redis-env";

// Reports which integrations are configured (booleans only, never values).
export function GET() {
  const has = (...keys: string[]) => keys.every((k) => Boolean(process.env[k]));
  return Response.json(
    {
      app: "Velora",
      network: "mainnet-beta",
      configured: {
        privy: has("NEXT_PUBLIC_PRIVY_APP_ID", "PRIVY_APP_SECRET"),
        coingecko: has("COINGECKO_PRO_API_KEY") || has("COINGECKO_DEMO_API_KEY"),
        admins: has("ADMIN_WALLETS"),
        rpc: has("SOLANA_RPC_URL"),
        supabase: has("NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"),
        redis: hasRedis(),
        ai: has("AI_PROVIDER", "AI_API_KEY", "AI_MODEL"),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
