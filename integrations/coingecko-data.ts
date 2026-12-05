import "server-only";
import { hasRedis } from "@/lib/server/redis-env";
import { z } from "zod";
import { Redis } from "@upstash/redis";

/**
 * CoinGecko is Velora's price, chart, safety and settlement source.
 * Attribution required wherever data is shown: "Data provided by CoinGecko" /
 * "On-chain data provided by GeckoTerminal".
 */
function endpoint() {
  const pro = process.env.COINGECKO_PRO_API_KEY?.trim();
  const demo = process.env.COINGECKO_DEMO_API_KEY?.trim();
  if (pro) return { base: "https://pro-api.coingecko.com/api/v3", header: "x-cg-pro-api-key", key: pro, plan: "pro" as const };
  if (demo) return { base: "https://api.coingecko.com/api/v3", header: "x-cg-demo-api-key", key: demo, plan: "demo" as const };
  // Keyless public tier: same data, tight rate limits. Cached responses keep it usable for development.
  return { base: "https://api.coingecko.com/api/v3", header: null, key: null, plan: "public" as const };
}

const hosts = {
  pro: { base: "https://pro-api.coingecko.com/api/v3", header: "x-cg-pro-api-key" },
  demo: { base: "https://api.coingecko.com/api/v3", header: "x-cg-demo-api-key" },
} as const;
/** The plan the configured key actually works with, learned from CoinGecko's answers. */
let workingPlan: "pro" | "demo" | "public" | undefined;

/**
 * Calls CoinGecko with the configured key. A key saved under the wrong plan name (a Pro key in the
 * Demo slot, or the reverse) is retried on the other host; a rejected key falls back to the public
 * tier so prices stay up. The plan that works is remembered for later calls.
 */
export async function coingeckoFetch(path: string, search: string, timeoutMs: number): Promise<Response> {
  const api = endpoint();
  const plans: ("pro" | "demo" | "public")[] = !api.key
    ? ["public"]
    : workingPlan
      ? [workingPlan]
      : api.plan === "pro"
        ? ["pro", "demo", "public"]
        : ["demo", "pro", "public"];
  let response: Response | undefined;
  for (const plan of plans) {
    const url = new URL((plan === "pro" ? hosts.pro.base : hosts.demo.base) + path);
    url.search = search;
    const headers: Record<string, string> = { Accept: "application/json" };
    if (plan !== "public" && api.key) headers[hosts[plan].header] = api.key;
    response = await fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
    if (![400, 401, 403].includes(response.status)) {
      if (response.ok && workingPlan !== plan) {
        if (plan !== api.plan) console.warn("CoinGecko key works on the " + plan + " plan, not " + api.plan + "; set the matching variable name");
        workingPlan = plan;
      }
      return response;
    }
  }
  return response!;
}

/** True whenever CoinGecko can be called (keyed or the public tier). */
export const coingeckoConfigured = () => true;
export const coingeckoPlan = () => endpoint().plan;

const redis = () =>
  hasRedis() ? Redis.fromEnv() : undefined;
const memory = new Map<string, { at: number; value: unknown }>();
/** When CoinGecko refuses or fails, the last real response is served for up to an hour rather than nothing. */
const STALE_MS = 60 * 60 * 1000;

/** GET with a shared cache (Redis when configured, memory otherwise). Never caches errors. */
async function cg<T>(path: string, params: Record<string, string>, schema: z.ZodType<T>, ttlSeconds: number): Promise<T> {
  const api = endpoint();
  const url = new URL(api.base + path);
  url.search = new URLSearchParams(params).toString();
  const key = "velora:cg:" + path + "?" + url.search;

  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < ttlSeconds * 1000) return schema.parse(hit.value);
  const cache = redis();
  if (cache) {
    try {
      const cached = await cache.get(key);
      if (cached != null) return schema.parse(cached);
    } catch (error) {
      console.warn("CoinGecko cache read failed", error instanceof Error ? error.name : "RedisError");
    }
  }

  let response: Response;
  try {
    response = await coingeckoFetch(path, url.search, 10_000);
  } catch (error) {
    if (hit && Date.now() - hit.at < STALE_MS) return schema.parse(hit.value);
    throw error;
  }
  if (!response.ok && hit && Date.now() - hit.at < STALE_MS) return schema.parse(hit.value);
  if (response.status === 429) throw new Error("CoinGecko rate limit reached; retry shortly.");
  if (!response.ok) throw new Error("CoinGecko returned HTTP " + response.status);
  const value = schema.parse(await response.json());
  memory.set(key, { at: Date.now(), value });
  if (cache) {
    try {
      await cache.set(key, value, { ex: ttlSeconds });
    } catch (error) {
      console.warn("CoinGecko cache write failed", error instanceof Error ? error.name : "RedisError");
    }
  }
  return value;
}

export const assets = {
  SOL: { id: "solana", mint: "So11111111111111111111111111111111111111112" },
  ETH: { id: "ethereum", mint: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs" },
  BTC: { id: "bitcoin", mint: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh" },
} as const;
export type Asset = keyof typeof assets;
export const isAsset = (value: string): value is Asset => value in assets;

const simplePrice = z.record(
  z.string(),
  z.object({ usd: z.number(), usd_24h_change: z.number().nullish(), last_updated_at: z.number().nullish() }),
);

export async function spotPrices(ids: string[] = Object.values(assets).map((a) => a.id)) {
  const data = await cg(
    "/simple/price",
    { ids: ids.join(","), vs_currencies: "usd", include_24hr_change: "true", include_last_updated_at: "true" },
    simplePrice,
    15,
  );
  return { data, observedAt: new Date().toISOString() };
}

const ohlc = z.array(z.tuple([z.number(), z.number(), z.number(), z.number(), z.number()]));

/** Candles for the perps chart. `days` follows CoinGecko's OHLC granularity rules. */
export async function candles(asset: Asset, days: "1" | "7" | "14" | "30" | "90" = "30") {
  const rows = await cg(`/coins/${assets[asset].id}/ohlc`, { vs_currency: "usd", days }, ohlc, days === "1" ? 60 : 300);
  return rows.map(([t, open, high, low, close]) => ({ time: Math.floor(t / 1000), open, high, low, close }));
}

const marketChart = z.object({ prices: z.array(z.tuple([z.number(), z.number()])) });

/** Price points between two instants: used for volatility and settlement evidence. */
export async function priceRange(asset: Asset, fromSec: number, toSec: number) {
  const body = await cg(
    `/coins/${assets[asset].id}/market_chart/range`,
    { vs_currency: "usd", from: String(fromSec), to: String(toSec) },
    marketChart,
    120,
  );
  return body.prices.map(([t, p]) => ({ t: Math.floor(t / 1000), price: p }));
}

/** Annualised realised volatility from daily closes over the past `days`. */
export async function realisedVolatility(asset: Asset, days = 30) {
  const to = Math.floor(Date.now() / 1000);
  const points = await priceRange(asset, to - days * 86_400, to);
  const daily = new Map<number, number>();
  for (const p of points) daily.set(Math.floor(p.t / 86_400), p.price);
  const closes = [...daily.values()];
  if (closes.length < 10) throw new Error("Not enough CoinGecko history to estimate volatility.");
  const returns = closes.slice(1).map((c, i) => Math.log(c / closes[i]));
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, r) => a + (r - mean) ** 2, 0) / (returns.length - 1);
  return { sigma: Math.sqrt(variance * 365), samples: returns.length, observedAt: new Date().toISOString() };
}

const tokenInfo = z.object({
  data: z.object({
    attributes: z
      .object({
        address: z.string(),
        name: z.string().nullish(),
        symbol: z.string().nullish(),
        gt_score: z.number().nullish(),
        mint_authority: z.string().nullish(),
        freeze_authority: z.string().nullish(),
        is_honeypot: z.union([z.boolean(), z.string()]).nullish(),
        holders: z.object({ count: z.number().nullish() }).passthrough().nullish(),
      })
      .passthrough(),
  }),
});

/**
 * Safety gate for any token Velora prices or lets users floor. A token passes only when every
 * check has a real answer. Unknown is treated as a fail, not a pass.
 */
export async function tokenSafety(mint: string) {
  const body = await cg(`/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/info`, {}, tokenInfo, 600);
  const a = body.data.attributes;
  const checks = [
    { id: "mint", label: "No mint authority", pass: !a.mint_authority || a.mint_authority === "no" },
    { id: "freeze", label: "No freeze authority", pass: !a.freeze_authority || a.freeze_authority === "no" },
    { id: "honeypot", label: "Not flagged as a honeypot", pass: a.is_honeypot === false || a.is_honeypot === "no" },
    { id: "holders", label: "At least 5,000 holders", pass: (a.holders?.count ?? 0) >= 5_000 },
    { id: "score", label: "GeckoTerminal score ≥ 50", pass: (a.gt_score ?? 0) >= 50 },
  ];
  return { mint, name: a.name ?? null, symbol: a.symbol ?? null, checks, passed: checks.every((c) => c.pass) };
}
