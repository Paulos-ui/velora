import "server-only";
import { Connection, PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { categorize, clampPrice, type BoardRow } from "@/lib/board/types";
import { solanaMainnet } from "@/integrations/network";

/**
 * DFlow tokenises Kalshi markets as SPL tokens on Solana mainnet. The market list needs a DFlow key
 * (the metadata API answers 403 without one); the trade API also works keyless at public rate limits.
 * Hosts may be overridden from env but must stay on *.dflow.net.
 */
function hosts() {
  const metadata = process.env.DFLOW_METADATA_URL || "https://prediction-markets-api.dflow.net";
  const trade = process.env.DFLOW_TRADE_URL || "https://quote-api.dflow.net";
  for (const base of [metadata, trade]) {
    const u = new URL(base);
    if (u.protocol !== "https:" || !u.hostname.endsWith(".dflow.net")) throw new Error("DFlow host is not allowed.");
  }
  return { metadata, trade, key: process.env.DFLOW_API_KEY?.trim() || null };
}

const headers = (key: string | null): Record<string, string> => (key ? { "x-api-key": key, Accept: "application/json" } : { Accept: "application/json" });

export const dflowConfigured = () => Boolean(process.env.DFLOW_API_KEY?.trim());

export class DflowRejected extends Error {}

const accountSchema = z.object({ yesMint: z.string(), noMint: z.string(), isInitialized: z.boolean().nullish() });
const marketSchema = z.object({
  ticker: z.string(),
  title: z.string(),
  yesSubTitle: z.string().nullish(),
  status: z.string(),
  closeTime: z.number().nullish(),
  yesBid: z.string().nullish(),
  yesAsk: z.string().nullish(),
  noBid: z.string().nullish(),
  noAsk: z.string().nullish(),
  volume: z.number().nullish(),
  rulesPrimary: z.string().nullish(),
  accounts: z.record(z.string(), accountSchema).nullish(),
});
const eventSchema = z.object({
  ticker: z.string(),
  seriesTicker: z.string().nullish(),
  title: z.string(),
  subtitle: z.string().nullish(),
  category: z.string().nullish(),
  imageUrl: z.string().nullish(),
  markets: z.array(z.unknown()).nullish(),
});

/** USDC-settled outcome mints for a market, if DFlow has initialised them. */
function usdcMints(accounts: z.infer<typeof marketSchema>["accounts"]) {
  const usdc = accounts?.[solanaMainnet.usdcMint];
  return usdc && usdc.isInitialized !== false ? { yes: usdc.yesMint, no: usdc.noMint } : null;
}

function mid(bid?: string | null, ask?: string | null) {
  const b = clampPrice(bid),
    a = clampPrice(ask);
  if (b != null && a != null) return (a + b) / 2;
  return a ?? b;
}

const safeImage = (url?: string | null) => (url && /^https:\/\/[^\s"']+$/.test(url) ? url : null);

/** Active Kalshi events on DFlow, one row per event (its leading outcome), USDC-tradable ones first. */
export async function dflowRows(pages = 3): Promise<BoardRow[]> {
  const c = hosts();
  if (!c.key) return [];
  const rows: BoardRow[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < pages; page++) {
    const url = new URL("/api/v1/events", c.metadata);
    url.search = new URLSearchParams({ status: "active", withNestedMarkets: "true", limit: "200", ...(cursor ? { cursor } : {}) }).toString();
    const response = await fetch(url, { headers: headers(c.key), cache: "no-store", signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error("DFlow returned HTTP " + response.status);
    const body = z.object({ events: z.array(z.unknown()), cursor: z.union([z.string(), z.number()]).nullish() }).parse(await response.json());
    for (const raw of body.events) {
      const row = eventRow(raw);
      if (row) rows.push(row);
    }
    cursor = body.cursor != null ? String(body.cursor) : null;
    if (!cursor || body.events.length === 0) break;
  }
  return rows;
}

function eventRow(raw: unknown): BoardRow | null {
  const parsed = eventSchema.safeParse(raw);
  if (!parsed.success) return null;
  const event = parsed.data;
  const markets = (event.markets ?? [])
    .map((m) => marketSchema.safeParse(m))
    .flatMap((r) => (r.success && r.data.status === "active" ? [r.data] : []))
    .map((m) => ({ m, yes: mid(m.yesBid, m.yesAsk), no: mid(m.noBid, m.noAsk), mints: usdcMints(m.accounts) }))
    .filter((x) => x.yes != null && x.mints)
    .sort((a, b) => (b.yes ?? 0) - (a.yes ?? 0));
  const lead = markets[0];
  if (!lead) return null;
  return {
    venue: "dflow",
    id: lead.m.ticker,
    eventId: event.ticker,
    eventTitle: event.title,
    label: markets.length > 1 ? lead.m.yesSubTitle || lead.m.title : null,
    category: categorize(event.category, event.seriesTicker, event.title),
    yes: lead.yes,
    no: lead.no ?? (lead.yes != null ? 1 - lead.yes : null),
    volume: lead.m.volume != null ? { amount: lead.m.volume, currency: "contracts" } : null,
    closesAt: lead.m.closeTime ? new Date(lead.m.closeTime * 1000).toISOString() : null,
    tradable: true,
    url: `https://kalshi.com/markets/${encodeURIComponent((event.seriesTicker ?? event.ticker).toLowerCase())}`,
    image: safeImage(event.imageUrl),
    description: lead.m.rulesPrimary || event.subtitle || null,
    resolutionSource: "Kalshi, settled on Solana by DFlow",
    mints: lead.mints,
  };
}

const orderSchema = z.object({
  inAmount: z.union([z.string(), z.number()]).transform(String),
  outAmount: z.union([z.string(), z.number()]).transform(String),
  minOutAmount: z.union([z.string(), z.number()]).transform(String).nullish(),
  otherAmountThreshold: z.union([z.string(), z.number()]).transform(String).nullish(),
  priceImpactPct: z.union([z.string(), z.number()]).transform(String).nullish(),
  executionMode: z.enum(["sync", "async"]),
  transaction: z.string().nullish(),
  lastValidBlockHeight: z.number().nullish(),
});

/**
 * Buy: USDC -> outcome mint. Without `user` DFlow returns a price only; with it, an unsigned transaction
 * the user's own wallet signs. Velora never holds keys.
 */
export async function dflowOrder(input: { outputMint: string; amountRaw: bigint; user?: string }) {
  const c = hosts();
  const url = new URL("/order", c.trade);
  url.search = new URLSearchParams({
    inputMint: solanaMainnet.usdcMint,
    outputMint: input.outputMint,
    amount: input.amountRaw.toString(),
    slippageBps: "auto",
    predictionMarketSlippageBps: "auto",
    ...(input.user ? { userPublicKey: input.user, dynamicComputeUnitLimit: "true", prioritizationFeeLamports: "auto" } : {}),
  }).toString();
  const response = await fetch(url, { headers: headers(c.key), cache: "no-store", signal: AbortSignal.timeout(12_000) });
  if (!response.ok) {
    const text = (await response.text()).slice(0, 240);
    if (response.status === 429) throw new DflowRejected("Kalshi trading is busy right now. Try again in a minute.");
    if (/verif|proof|kyc/i.test(text)) throw new DflowRejected("Verify your wallet with DFlow Proof before buying Kalshi markets.");
    throw new DflowRejected(`DFlow couldn't price this order (HTTP ${response.status}).`);
  }
  return orderSchema.parse(await response.json());
}

/** Status of an async DFlow order; "closed" means filled. */
export async function dflowOrderStatus(signature: string, lastValidBlockHeight?: number | null) {
  const c = hosts();
  const url = new URL("/order-status", c.trade);
  url.searchParams.set("signature", signature);
  if (lastValidBlockHeight) url.searchParams.set("lastValidBlockHeight", String(lastValidBlockHeight));
  const response = await fetch(url, { headers: headers(c.key), cache: "no-store", signal: AbortSignal.timeout(8_000) });
  if (response.status === 404) return { status: "pending" as const };
  if (!response.ok) throw new Error("DFlow order status HTTP " + response.status);
  return z.object({ status: z.string() }).passthrough().parse(await response.json());
}

/** Whether DFlow Proof has verified this wallet. Kalshi outcome tokens can only be bought by verified wallets. */
export async function proofVerified(wallet: string) {
  const response = await fetch(`https://proof.dflow.net/verify/${encodeURIComponent(wallet)}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(6_000),
  });
  if (!response.ok) throw new Error("Proof status HTTP " + response.status);
  return z.object({ verified: z.boolean() }).parse(await response.json()).verified;
}

const decimalsCache = new Map<string, number>();
/** Decimals of an outcome mint, read from mainnet once. */
export async function mintDecimals(mint: string) {
  const known = decimalsCache.get(mint);
  if (known != null) return known;
  const conn = new Connection(process.env.SOLANA_RPC_URL || solanaMainnet.rpc, "confirmed");
  const info = await conn.getParsedAccountInfo(new PublicKey(mint));
  const data = info.value?.data;
  const decimals = data && "parsed" in data ? Number(data.parsed?.info?.decimals) : NaN;
  if (!Number.isInteger(decimals)) throw new Error("Outcome mint not found on mainnet.");
  decimalsCache.set(mint, decimals);
  return decimals;
}
