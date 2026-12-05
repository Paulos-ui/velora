import "server-only";
import { categories, type Category } from "@/lib/board/types";
import { db } from "./db";

export type MarketMeta = {
  market: string;
  question: string;
  category: Category;
  description: string;
  image_url: string | null;
  resolution_source: string;
  closes_at: string;
  authority: string;
  status: "pending" | "live" | "resolved" | "failed";
  resolved_side: "yes" | "no" | null;
  resolution_note: string | null;
};

const columns = "market,question,category,description,image_url,resolution_source,closes_at,authority,status,resolved_side,resolution_note";

/** Saved details for Velora markets, keyed by market address. Empty when the database isn't connected. */
export async function marketMeta(): Promise<Map<string, MarketMeta>> {
  const store = db();
  if (!store) return new Map();
  const { data, error } = await store.from("velora_markets").select(columns).neq("status", "failed").limit(500);
  if (error) {
    console.warn("velora_markets read failed", error.code);
    return new Map();
  }
  return new Map(
    (data as MarketMeta[]).map((m) => [m.market, { ...m, category: (categories as readonly string[]).includes(m.category) ? m.category : "world" }]),
  );
}
