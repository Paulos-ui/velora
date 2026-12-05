/** Upstash credentials under either naming: UPSTASH_REDIS_REST_* or the KV_REST_API_* names the Vercel integration sets. */
export const hasRedis = () =>
  Boolean(
    (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL) &&
      (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN),
  );
