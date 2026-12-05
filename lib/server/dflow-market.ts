import "server-only";
import { loadBoard } from "@/services/board";
import { DflowRejected } from "@/integrations/venues/dflow";

export const kalshiTicker = /^[A-Za-z0-9._-]{2,80}$/;

/** The board's DFlow row for a ticker, so outcome mints always come from Velora's own read of DFlow, never the client. */
export async function dflowMarket(ticker: string, side: "yes" | "no") {
  const board = await loadBoard();
  const row = board.rows.find((r) => r.venue === "dflow" && r.id === ticker);
  if (!row || !row.mints) throw new DflowRejected("This Kalshi market isn't open for trading on Velora right now.");
  return { row, outputMint: side === "yes" ? row.mints.yes : row.mints.no };
}

/** Converts an outcome-token amount into 6-decimal units so tickets show shares the same way for every venue. */
export function toMicro(raw: string | null | undefined, decimals: number) {
  if (raw == null) return null;
  const value = BigInt(raw);
  return decimals <= 6 ? String(value * 10n ** BigInt(6 - decimals)) : String(value / 10n ** BigInt(decimals - 6));
}
