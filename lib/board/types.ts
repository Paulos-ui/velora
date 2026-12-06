/**
 * Where a market settles. "predict": the PREDICT pm-AMM on Solana (Velora's own markets and other open ones).
 * "dflow": Kalshi markets tokenised on Solana by DFlow.
 */
export const venues = ["predict", "dflow"] as const;
export type Venue = (typeof venues)[number];

export const categories = ["crypto", "politics", "sports", "economy", "tech", "culture", "world"] as const;
export type Category = (typeof categories)[number];

/** One row on the board: a single yes/no question at one venue. Prices are 0..1. */
export type BoardRow = {
  venue: Venue;
  id: string;
  eventId: string;
  eventTitle: string;
  /** The specific outcome when an event has several markets (e.g. a candidate). */
  label: string | null;
  category: Category;
  yes: number | null;
  no: number | null;
  /** 24h volume in the venue's own currency, when the venue reports it. */
  volume: { amount: number; currency: string } | null;
  closesAt: string | null;
  /** True when Velora can execute this market on Solana. */
  tradable: boolean;
  url: string;
  image: string | null;
  /** What the market is about and how it will be resolved, written by the admin who created it. */
  description?: string | null;
  resolutionSource?: string | null;
  /** True when a Velora admin wallet created this market. */
  byVelora?: boolean;
  /** Outcome token mints, for venues that trade by swapping into them. */
  mints?: { yes: string; no: string } | null;
  /** On-chain state, for venues that report it. Resolved markets leave the board but keep their page. */
  status?: "Open" | "Awaiting resolution" | "Resolved";
  winner?: "yes" | "no" | null;
};

export type VenueHealth = {
  venue: Venue;
  ok: boolean;
  rows: number;
  observedAt: string;
  reason?: string;
};

export type Board = { rows: BoardRow[]; health: VenueHealth[]; observedAt: string };

export const venueLabel: Record<Venue, string> = { predict: "PREDICT", dflow: "Kalshi" };

export const categoryLabel: Record<Category, string> = {
  crypto: "Crypto",
  politics: "Politics",
  sports: "Sports",
  economy: "Economy",
  tech: "Tech",
  culture: "Culture",
  world: "World",
};

const keywordCategories: [Category, RegExp][] = [
  ["crypto", /\b(crypto|bitcoin|btc|ethereum|eth|solana|sol|token|memecoin|defi|stablecoin|xrp|doge)\b/i],
  ["economy", /\b(fed|fomc|rate|rates|inflation|cpi|gdp|recession|economy|jobs|unemployment|tariff|oil|gold|stock|nasdaq|s&p|earnings|dollar)\b/i],
  ["politics", /\b(election|elections|president|presidential|senate|congress|vote|parliament|governor|prime minister|politic|trump|party)\b/i],
  ["sports", /\b(nfl|nba|epl|premier league|football|soccer|match|game|cup|league|tennis|f1|ufc|boxing|cricket|vs\.?)\b/i],
  ["tech", /\b(ai|openai|gpt|apple|google|nvidia|microsoft|tesla|spacex|iphone|chip|chips|software)\b/i],
  ["culture", /\b(music|song|album|movie|film|box office|award|grammy|oscar|celebrity|tv|show|stream|streams|artist)\b/i],
];

/** Fallback category from free text, used when a market has no category saved. */
export function categorize(...hints: (string | null | undefined)[]): Category {
  const text = hints.filter(Boolean).join(" ");
  for (const [category, pattern] of keywordCategories) if (pattern.test(text)) return category;
  return "world";
}

export function clampPrice(value: unknown): number | null {
  const number = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN;
  return Number.isFinite(number) && number >= 0 && number <= 1 ? number : null;
}
