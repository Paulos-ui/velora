import "server-only";
import { hasRedis } from "./redis-env";
import { Redis } from "@upstash/redis";

/**
 * Fixed-window rate limit in Redis. Without Redis it allows requests locally but fails closed on
 * Vercel, so production never runs unthrottled by accident.
 */
export async function rateLimit(name: string, limit: number, seconds: number) {
  if (!hasRedis()) {
    if (process.env.VERCEL === "1") throw new Error("Rate limiting is unavailable.");
    return true;
  }
  const window = Math.floor(Date.now() / (seconds * 1000));
  const count = await Redis.fromEnv().eval<[number], number>(
    "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]); end; return n;",
    [`velora:limit:${name}:${window}`],
    [seconds],
  );
  return count <= limit;
}
