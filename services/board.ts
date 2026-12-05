import "server-only";
import { hasRedis } from "@/lib/server/redis-env";
import { Redis } from "@upstash/redis";
import type { Board, BoardRow, Venue, VenueHealth } from "@/lib/board/types";
import { predictRows } from "@/integrations/venues/predict";
import { dflowRows } from "@/integrations/venues/dflow";

const sources: Record<Venue, () => Promise<BoardRow[]>> = { predict: () => predictRows(), dflow: () => dflowRows() };

const cacheKey = "velora:v4:board";
const freshMs = 10_000;
let memory: Board | undefined;

function redis() {
  return hasRedis() ? Redis.fromEnv() : undefined;
}

/** Every live market Velora can trade: PREDICT and Kalshi via DFlow. A failing source is reported in `health` with its reason; rows are never invented. */
export async function loadBoard(): Promise<Board> {
  const cache = redis();
  let cached = memory;
  if (cache) {
    try {
      cached = (await cache.get<Board>(cacheKey)) ?? cached;
    } catch (error) {
      console.warn("Board cache read failed", error instanceof Error ? error.name : "RedisError");
    }
  }
  if (cached && Date.now() - Date.parse(cached.observedAt) < freshMs) return cached;

  const observedAt = new Date().toISOString();
  const results = await Promise.allSettled((Object.keys(sources) as Venue[]).map(async (venue) => ({ venue, rows: await sources[venue]() })));

  const rows: BoardRow[] = [];
  const health: VenueHealth[] = [];
  (Object.keys(sources) as Venue[]).forEach((venue, index) => {
    const result = results[index];
    if (result.status === "fulfilled") {
      rows.push(...result.value.rows);
      health.push({ venue, ok: true, rows: result.value.rows.length, observedAt });
    } else {
      const reason = result.reason instanceof Error ? result.reason.message : "Unavailable";
      health.push({ venue, ok: false, rows: 0, observedAt, reason });
    }
  });

  // Markets past their close time are awaiting resolution, not tradable: keep them off the board.
  const now = Date.now();
  const live = rows.filter((r) => !r.closesAt || Date.parse(r.closesAt) > now);
  const board: Board = { rows: rank(live), health, observedAt };
  memory = board;
  if (cache) {
    try {
      await cache.set(cacheKey, board, { ex: 120 });
    } catch (error) {
      console.warn("Board cache write failed", error instanceof Error ? error.name : "RedisError");
    }
  }
  return board;
}

/** Velora's own markets first, then the busiest, then those closing soonest. */
function rank(rows: BoardRow[]) {
  return [...rows].sort(
    (a, b) =>
      Number(Boolean(b.byVelora)) - Number(Boolean(a.byVelora)) ||
      (b.volume?.amount ?? 0) - (a.volume?.amount ?? 0) ||
      (a.closesAt ?? "9").localeCompare(b.closesAt ?? "9"),
  );
}
