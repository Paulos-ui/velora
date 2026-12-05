import type { BoardRow } from "./types";

/** "62¢" style price; "--" when the venue has no price. Sub-1¢ shows as "<1¢". */
export function cents(price: number | null) {
  if (price == null) return "--";
  const c = price * 100;
  if (c > 0 && c < 1) return "<1¢";
  if (c < 100 && c > 99) return ">99¢";
  return `${Math.round(c)}¢`;
}

/** Departure-board style countdown: "2D 04H", "05H 12M", "12M", "CLOSED". */
export function departs(closesAt: string | null, now = Date.now()) {
  if (!closesAt) return "OPEN";
  const ms = Date.parse(closesAt) - now;
  if (!Number.isFinite(ms)) return "OPEN";
  if (ms <= 0) return "CLOSED";
  const m = Math.floor(ms / 60_000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  if (d >= 100) return `${Math.floor(d / 30)}MO`;
  if (d > 0) return `${d}D ${String(h).padStart(2, "0")}H`;
  if (h > 0) return `${String(h).padStart(2, "0")}H ${String(m % 60).padStart(2, "0")}M`;
  return `${m}M`;
}

export function rowKey(row: Pick<BoardRow, "venue" | "id">) {
  return `${row.venue}:${row.id}`;
}

export function compactVolume(volume: BoardRow["volume"]) {
  if (!volume) return null;
  const n = volume.amount;
  const s = n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(0)}K` : `${Math.round(n)}`;
  return volume.currency === "USD" ? `$${s}` : `${s} ${volume.currency}`;
}

/** The market's page on Velora. */
export const marketHref = (row: { venue: string; id: string }) => `/markets/${row.venue}/${encodeURIComponent(row.id)}`;
