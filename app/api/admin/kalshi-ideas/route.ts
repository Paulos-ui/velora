import { z } from "zod";
import { assets, realisedVolatility, spotPrices, type Asset } from "@/integrations/coingecko-data";
import { dflowConfigured, dflowRows } from "@/integrations/venues/dflow";
import { predictRows } from "@/integrations/venues/predict";
import { categories, type Category } from "@/lib/board/types";
import { adminWallets } from "@/lib/server/admin";
import { rateLimit } from "@/lib/server/rate-limit";
import { failure } from "@/lib/server/respond";
import { requireUser, userSolanaWallets } from "@/lib/server/session";

const market = z.object({
  ticker: z.string(),
  title: z.string().nullish(),
  yes_sub_title: z.string().nullish(),
  status: z.string(),
  close_time: z.string(),
  yes_bid_dollars: z.string().nullish(),
  yes_ask_dollars: z.string().nullish(),
  volume_fp: z.union([z.string(), z.number()]).nullish(),
  volume_24h_fp: z.union([z.string(), z.number()]).nullish(),
});
const event = z.object({ event_ticker: z.string(), series_ticker: z.string().nullish(), title: z.string(), category: z.string().nullish(), markets: z.array(z.unknown()).nullish() });

const categoryMap: [RegExp, Category][] = [
  [/crypto/i, "crypto"],
  [/election|politic/i, "politics"],
  [/sport/i, "sports"],
  [/econ|financ/i, "economy"],
  [/tech|science|compan/i, "tech"],
  [/entertain|culture|music|movie/i, "culture"],
];
const toCategory = (c?: string | null): Category => categoryMap.find(([re]) => re.test(c ?? ""))?.[1] ?? "world";
const bytes = (s: string) => Buffer.byteLength(s, "utf8");
const day = 86_400_000;
/** The board Velora aims for: about three markets per category. "Fill with live odds" tops it up to this. */
const FILL = 20;

/**
 * World questions for when Kalshi's feed has none that close within a year (its world markets mostly run to 2030).
 * Each has a public source that settles it.
 */
const worldFallback = [
  "Will 2027 be the hottest year on record? | world | https://kalshi-public-docs.s3.amazonaws.com/series-images-webp/KXUSCLIMATE.webp | 35 | 2027-12-31 | Copernicus (C3S) global temperature report: YES if 2027 is the warmest year in its record",
  "Will an 8.0+ magnitude earthquake hit anywhere in 2027? | world | https://kalshi-public-docs.s3.amazonaws.com/series-images-webp/KXEARTHQUAKEJAPAN.webp | 60 | 2027-12-31 | USGS earthquake catalog: YES if any quake of magnitude 8.0 or more occurs in 2027",
];
const questionOf = (line: string) => line.split(" | ")[0].trim().toLowerCase();

type Idea = { line: string; category: Category; volume: number };

export const maxDuration = 30;

/**
 * Starter markets for the admin, taken from Kalshi's public feed: one question per event, its live mid
 * price as the starting YES price, closing a day before Kalshi's own close, resolving the same way.
 * Returns lines for the bulk box; nothing is created until the admin signs.
 */
export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const admins = adminWallets();
    if (!(await userSolanaWallets(user.userId)).some((w) => admins.includes(w)))
      return Response.json({ error: "This account has no admin wallet." }, { status: 403 });
    if (!(await rateLimit(`kalshi-ideas:${user.userId}`, 10, 300))) return Response.json({ error: "Wait a few minutes before refreshing ideas." }, { status: 429 });

    // Event pictures from DFlow's Kalshi metadata, keyed by Kalshi event ticker. Lines without one use Velora's category art.
    const pictures = new Map<string, string>();
    if (dflowConfigured())
      for (const row of await dflowRows().catch(() => [])) if (row.image && row.eventId) pictures.set(row.eventId, row.image);

    const ideas: Idea[] = [];
    let cursor = "";
    for (let page = 0; page < 10; page++) {
      const url = new URL("https://api.elections.kalshi.com/trade-api/v2/events");
      url.search = new URLSearchParams({ status: "open", with_nested_markets: "true", limit: "200", ...(cursor ? { cursor } : {}) }).toString();
      const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(12_000) });
      if (!response.ok) throw new Error("Kalshi returned HTTP " + response.status);
      const body = z.object({ events: z.array(z.unknown()), cursor: z.string().nullish() }).parse(await response.json());
      for (const raw of body.events) {
        const e = event.safeParse(raw);
        if (!e.success) continue;
        const idea = pick(e.data, pictures.get(e.data.event_ticker) ?? seriesPicture(e.data.series_ticker));
        if (idea) ideas.push(idea);
      }
      cursor = body.cursor ?? "";
      if (!cursor) break;
    }

    // Markets Velora already runs: skip their questions and fill the thinnest categories first.
    const live = (await predictRows().catch(() => [])).filter((r) => r.byVelora);
    const liveQuestions = new Set(live.map((r) => r.eventTitle.trim().toLowerCase()));
    const have = new Map<Category, number>(categories.map((c) => [c, live.filter((r) => r.category === c).length]));
    const want = live.length < FILL ? FILL - live.length : FILL;

    // Busiest first within each category.
    const byCategory = new Map<Category, string[]>(categories.map((c) => [c, []]));
    // Coin price lines lead the crypto list, alternating BTC, ETH, SOL so the first picks are three different coins.
    const coins = await cryptoLines().catch((): string[] => []);
    const perCoin = ["BTC", "ETH", "SOL"].map((a) => coins.filter((l) => l.startsWith(`Will ${a} `)));
    for (let i = 0; perCoin.some((l) => l.length > i); i++) for (const list of perCoin) if (list[i]) byCategory.get("crypto")!.push(list[i]);
    for (const idea of ideas.sort((a, b) => b.volume - a.volume)) byCategory.get(idea.category)!.push(idea.line);
    byCategory.get("world")!.push(...worldFallback);
    for (const [c, list] of byCategory) byCategory.set(c, list.filter((l) => !liveQuestions.has(questionOf(l))));
    // Each pick goes to the category with the fewest markets so far (live plus picked).
    const lines: string[] = [];
    while (lines.length < want) {
      const open = categories.filter((c) => byCategory.get(c)!.length);
      if (!open.length) break;
      const c = open.reduce((a, b) => (have.get(b)! < have.get(a)! ? b : a));
      lines.push(byCategory.get(c)!.shift()!);
      have.set(c, have.get(c)! + 1);
    }

    // Keep a picture only if it actually loads, so no market goes live with a broken image.
    const checked = await Promise.all(
      lines.map(async (line) => {
        const parts = line.split(" | ");
        if (!parts[2]) return line;
        const ok = await fetch(parts[2], { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(5000) })
          .then((r) => r.ok && (r.headers.get("content-type") ?? "").startsWith("image/"))
          .catch(() => false);
        if (!ok) parts[2] = "";
        return parts.join(" | ");
      }),
    );

    return Response.json({ lines: checked, live: live.length, observedAt: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error, [], "Couldn't load live odds from Kalshi right now.");
  }
}

/** Standard normal CDF (Abramowitz–Stegun 7.1.26). */
function normal(x: number) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2);
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

const roundTarget = (n: number) => {
  const step = n >= 10_000 ? 5_000 : n >= 1_000 ? 100 : n >= 100 ? 10 : 1;
  return Math.round(n / step) * step;
};

/**
 * Velora's own crypto price markets: BTC, ETH and SOL above/below round targets, priced from CoinGecko spot and
 * 30-day realised volatility (a log-normal estimate the market then moves away from). Resolves on CoinGecko.
 */
async function cryptoLines() {
  const { data } = await spotPrices();
  const now = Date.now();
  const year = new Date().getUTCFullYear();
  const dates = [new Date(Date.UTC(year, 11, 31, 16)), new Date(Date.UTC(year + 1, 2, 31, 16))].filter((d) => d.getTime() > now + 3 * day);
  const lines: string[] = [];
  for (const asset of ["BTC", "ETH", "SOL"] as Asset[]) {
    const spot = data[assets[asset].id]?.usd;
    if (!spot) continue;
    const sigma = (await realisedVolatility(asset).catch(() => null))?.sigma ?? 0.7;
    dates.forEach((date, i) => {
      const years = (date.getTime() - now) / (365 * day);
      const moves = i === 0 ? [1.1, 0.9] : [1.25, 0.75];
      for (const move of moves) {
        const target = roundTarget(spot * move);
        const up = move > 1;
        const d = (Math.log(spot / target) - (sigma * sigma * years) / 2) / (sigma * Math.sqrt(years));
        const cents = Math.min(95, Math.max(5, Math.round((up ? normal(d) : 1 - normal(d)) * 100)));
        const when = date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: date.getUTCFullYear() === year ? undefined : "numeric", timeZone: "UTC" });
        const question = `Will ${asset} be ${up ? "above" : "below"} $${target.toLocaleString("en-US")} on ${when}?`;
        lines.push(`${question} | crypto | ${coinPicture[asset]} | ${cents} | ${date.toISOString().slice(0, 10)} | CoinGecko ${asset}/USD price at 16:00 UTC on the close date`);
      }
    });
  }
  return lines;
}

/** Coin logos from CoinGecko's asset CDN for the price-target markets. */
const coinPicture: Record<Asset, string> = {
  BTC: "https://assets.coingecko.com/coins/images/1/large/bitcoin.png",
  ETH: "https://assets.coingecko.com/coins/images/279/large/ethereum.png",
  SOL: "https://assets.coingecko.com/coins/images/4128/large/solana.png",
};

/** Kalshi's own picture for a question series, the one its site shows beside these markets. */
function seriesPicture(series?: string | null) {
  return series && /^[A-Z0-9-]{2,40}$/.test(series) ? `https://kalshi-public-docs.s3.amazonaws.com/series-images-webp/${series}.webp` : undefined;
}

function pick(e: z.infer<typeof event>, picture?: string): Idea | null {
  const now = Date.now();
  const candidates = (e.markets ?? [])
    .map((m) => market.safeParse(m))
    .flatMap((r) => (r.success && r.data.status === "active" ? [r.data] : []))
    .map((m) => {
      const bid = Number(m.yes_bid_dollars),
        ask = Number(m.yes_ask_dollars);
      const close = Date.parse(m.close_time);
      const question = (m.title || e.title).replace(/\|/g, "/").replace(/\s+/g, " ").trim();
      return { m, bid, ask, close, question, volume: Number(m.volume_24h_fp ?? 0) * 20 + Number(m.volume_fp ?? 0) };
    })
    .filter(
      (x) =>
        x.bid > 0 &&
        x.ask < 1 &&
        x.ask - x.bid <= 0.12 &&
        x.close > now + 3 * day &&
        x.close < now + 400 * day &&
        bytes(x.question) <= 64 &&
        x.question.length >= 8 &&
        // "When will…" / "Who will…" titles name the event, not this market's specific outcome.
        !/^(when|who|which|what|how)\b/i.test(x.question),
    )
    .sort((a, b) => b.volume - a.volume);
  const best = candidates[0];
  if (!best) return null;
  const cents = Math.round(((best.bid + best.ask) / 2) * 100);
  if (cents < 3 || cents > 97) return null;
  const category = toCategory(e.category);
  const closeDate = new Date(best.close - day).toISOString().slice(0, 10);
  return { line: `${best.question} | ${category} | ${picture && picture.length <= 500 && !picture.includes("|") ? picture : ""} | ${cents} | ${closeDate} | Same result as Kalshi market ${best.m.ticker}`, category, volume: best.volume };
}
