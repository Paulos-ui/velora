import { NextResponse } from "next/server";
import { z } from "zod";
import { solanaMainnet } from "@/integrations/network";

// Browser → Velora → Helius. Keeps the RPC key server-side and only forwards the methods a wallet
// needs to simulate, send and confirm transactions. No admin or bulk-scan methods.
const allowed = new Set([
  "getLatestBlockhash",
  "getBalance",
  "getAccountInfo",
  "getMultipleAccounts",
  "getTokenAccountsByOwner",
  "getTokenAccountBalance",
  "getSignatureStatuses",
  "getBlockHeight",
  "getSlot",
  "getFeeForMessage",
  "getMinimumBalanceForRentExemption",
  "getRecentPrioritizationFees",
  "isBlockhashValid",
  "simulateTransaction",
  "sendTransaction",
  "getGenesisHash",
  "getEpochInfo",
]);

const call = z.object({ jsonrpc: z.literal("2.0"), id: z.union([z.string(), z.number(), z.null()]), method: z.string(), params: z.array(z.unknown()).optional() });

function upstream() {
  const url = new URL(process.env.SOLANA_RPC_URL || solanaMainnet.rpc);
  if (url.protocol !== "https:") throw new Error("Invalid RPC configuration.");
  return url;
}

export async function POST(request: Request) {
  const text = await request.text();
  if (text.length > 1_500_000) return NextResponse.json({ error: "Request too large" }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const calls = Array.isArray(body) ? body : [body];
  if (calls.length === 0 || calls.length > 20) return NextResponse.json({ error: "Batch size not allowed" }, { status: 400 });
  for (const c of calls) {
    const parsed = call.safeParse(c);
    if (!parsed.success || !allowed.has(parsed.data.method))
      return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32601, message: "Method not allowed" } }, { status: 403 });
  }
  const response = await fetch(upstream(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: text,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  return new NextResponse(response.body, { status: response.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
