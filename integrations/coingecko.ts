import "server-only";
import { hasRedis } from "@/lib/server/redis-env";
import { z } from "zod";
import Decimal from "decimal.js";
import { Redis } from "@upstash/redis";

const marketSchema = z.array(z.object({
  id:z.string(),symbol:z.string(),name:z.string(),current_price:z.number().nonnegative().nullable(),
  market_cap:z.number().nonnegative().nullable(),total_volume:z.number().nonnegative().nullable(),
  price_change_percentage_24h:z.number().nullable(),last_updated:z.string().nullable(),
}));

type Snapshot = {items:z.infer<typeof marketSchema>; retrievedAt:string};
let latest: Snapshot | undefined;

export async function marketSnapshot() {
  const pro = process.env.COINGECKO_PRO_API_KEY?.trim();
  const demo = process.env.COINGECKO_DEMO_API_KEY?.trim();
  if (!pro && !demo) return {available:false as const,reason:"Configure a CoinGecko API key to load real prices."};

  let redis: Redis | undefined;
  if (hasRedis()) redis = Redis.fromEnv();
  const key = "velora:v1:mainnet:coingecko:markets:usd:sol-usdc-eth-btc";
  let previous = latest;
  if (redis) {
    try { previous = (await redis.get<Snapshot>(key)) ?? previous; }
    catch (error) { console.warn("CoinGecko cache read unavailable",error instanceof Error ? error.name : "RedisError"); }
  }
  const age = previous ? Date.now() - Date.parse(previous.retrievedAt) : Infinity;
  if (previous && age < 45_000) return {available:true as const,...previous,stale:false as const};
  const host = pro ? "pro-api.coingecko.com" : "api.coingecko.com";
  const url = new URL("https://"+host+"/api/v3/coins/markets");
  url.search = new URLSearchParams({vs_currency:"usd",ids:"solana,usd-coin,bitcoin,ethereum",sparkline:"false"}).toString();
  try {
    let response = await fetch(url,{
      headers:{[pro?"x-cg-pro-api-key":"x-cg-demo-api-key"]:(pro ?? demo)!},
      signal:AbortSignal.timeout(8_000),cache:"no-store",
    });
    // A rejected key should not take prices down: retry once on the keyless public tier.
    if (response.status === 401 || response.status === 403) {
      const publicUrl = new URL("https://api.coingecko.com/api/v3/coins/markets");
      publicUrl.search = url.search;
      response = await fetch(publicUrl,{signal:AbortSignal.timeout(8_000),cache:"no-store"});
    }
    if (!response.ok) throw new Error("CoinGecko returned HTTP "+response.status+".");
    const items = marketSchema.parse(await response.json());
    latest = {items,retrievedAt:new Date().toISOString()};
    if (redis) {
      try { await redis.set(key,latest,{ex:600}); }
      catch (error) { console.warn("CoinGecko cache write unavailable",error instanceof Error ? error.name : "RedisError"); }
    }
    return {available:true as const,...latest,stale:false as const};
  } catch (error) {
    const reason = error instanceof Error && error.message.startsWith("CoinGecko returned") ? error.message : "CoinGecko data is temporarily unavailable.";
    if (previous && age < 600_000) return {available:true as const,...previous,stale:true as const,reason};
    return {available:false as const,reason};
  }
}

export function fiatMinor(raw:string, decimals:number, price:number) {
  if (!/^\d{1,60}$/.test(raw) || !Number.isInteger(decimals) || decimals < 0 || decimals > 24 || !Number.isFinite(price) || price < 0)
    throw new Error("Invalid price or balance.");
  const Precise = Decimal.clone({precision:90,rounding:Decimal.ROUND_DOWN});
  return new Precise(raw).mul(new Precise(price.toString())).mul(100).div(new Precise(10).pow(decimals)).toFixed(0);
}
