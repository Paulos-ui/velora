import "server-only";
import { Unauthorized } from "./session";

/** Known, user-safe errors pass through; anything else becomes a generic message (and is logged). */
export function failure(error: unknown, safe: (new (...a: never[]) => Error)[], fallback: string) {
  if (error instanceof Unauthorized) return Response.json({ error: error.message }, { status: 401 });
  if (safe.some((type) => error instanceof type)) return Response.json({ error: (error as Error).message }, { status: 409 });
  console.error(fallback, error instanceof Error ? error.message : "unknown error");
  return Response.json({ error: fallback }, { status: 502 });
}

export const base58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const signature58 = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;
