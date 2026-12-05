import "server-only";
import { z } from "zod";
import { loadBoard } from "./board";
import { loadFloors } from "./floors";
import { assets, candles, spotPrices, tokenSafety, type Asset } from "@/integrations/coingecko-data";
import { readPositions } from "@/integrations/jupiter-perps";
import { categories } from "@/lib/board/types";
import { marketHref } from "@/lib/board/format";

/**
 * Vee, Velora's assistant: an agent loop over an OpenAI-compatible chat API with real read tools.
 * Its only "action" is `prepare_ticket`, which returns a link that opens a pre-filled ticket.
 * The user reviews, simulates and signs; Vee never signs, holds keys or trades.
 */
const system = `You are Vee, the friendly assistant inside Velora, a Solana app where people trade Velora's own prediction markets, Jupiter perps (SOL, ETH, BTC) and Floors (protection that pays if a price falls).

How you talk:
- Warm, clear and human. Talk like a sharp friend who knows markets, not like a manual. Use "you" and short sentences.
- Answer the question first, in one or two sentences. Add detail only if it helps. Keep most replies under 90 words.
- Explain jargon in plain words the first time (for example: "a YES price of 40¢ means the market sees about a 40% chance").
- When it fits, end with one helpful next step or a short question back, like "Want me to set up a $10 ticket?"
- Greet people back when they say hi, and keep the conversation going naturally.

Rules you never break:
- Use tools for every number and say where it came from and when (for example "CoinGecko, 03:21 UTC"). Never invent prices, odds or positions.
- If a tool fails or data is missing, say so plainly and suggest what they can do instead.
- You can prepare a ticket with prepare_ticket when someone wants to trade. You never place, sign or send trades: they review and sign in their own wallet.
- No personal financial advice and no predictions about what will happen. Mention risk briefly when it matters (leverage, liquidation, thin markets, the unaudited PREDICT program).
- Plain text or a short list. No markdown tables or headings.`;

type ToolContext = { wallets: string[] };
type Tool = { description: string; parameters: Record<string, unknown>; run: (args: unknown, ctx: ToolContext) => Promise<unknown> };

const assetArg = z.object({ asset: z.enum(["SOL", "ETH", "BTC"]) });

export type Ticket =
  | { kind: "predict"; href: string; title: string; side: "yes" | "no"; amount: number }
  | { kind: "perps"; href: string; asset: Asset; side: "long" | "short"; collateral: number; leverage: number };

const tools: Record<string, Tool> = {
  search_markets: {
    description: "Search Velora's live prediction markets. Returns up to `limit` markets with YES/NO prices (0..1), category, close time and how each resolves.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Words to match in the market title" },
        category: { type: "string", enum: [...categories] },
        tradable_only: { type: "boolean" },
        limit: { type: "integer", minimum: 1, maximum: 12 },
      },
    },
    run: async (raw) => {
      const a = z
        .object({ query: z.string().max(80).optional(), category: z.enum(categories).optional(), tradable_only: z.boolean().optional(), limit: z.number().int().min(1).max(12).optional() })
        .parse(raw);
      const board = await loadBoard();
      const words = (a.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      const rows = board.rows
        .filter((r) => (!a.category || r.category === a.category) && (!a.tradable_only || r.tradable))
        .filter((r) => words.every((w) => `${r.eventTitle} ${r.label ?? ""}`.toLowerCase().includes(w)))
        .slice(0, a.limit ?? 8)
        .map((r) => ({ id: r.id, category: r.category, title: r.label ? `${r.eventTitle} · ${r.label}` : r.eventTitle, yes: r.yes, no: r.no, closesAt: r.closesAt, resolvesBy: r.resolutionSource ?? null, page: marketHref(r) }));
      return { rows, observedAt: board.observedAt };
    },
  },
  get_price: {
    description: "Current USD price and 24h change for SOL, ETH or BTC from CoinGecko.",
    parameters: { type: "object", properties: { asset: { type: "string", enum: ["SOL", "ETH", "BTC"] } }, required: ["asset"] },
    run: async (raw) => {
      const { asset } = assetArg.parse(raw);
      const body = await spotPrices([assets[asset].id]);
      return { asset, ...body.data[assets[asset].id], source: "CoinGecko", observedAt: new Date().toISOString() };
    },
  },
  get_candles: {
    description: "Summary of CoinGecko OHLC candles over 1, 7 or 30 days: open, close, high, low and % change.",
    parameters: { type: "object", properties: { asset: { type: "string", enum: ["SOL", "ETH", "BTC"] }, days: { type: "string", enum: ["1", "7", "30"] } }, required: ["asset", "days"] },
    run: async (raw) => {
      const a = assetArg.extend({ days: z.enum(["1", "7", "30"]) }).parse(raw);
      const rows = await candles(a.asset, a.days);
      if (!rows.length) return { error: "No candles returned." };
      const open = rows[0].open, close = rows[rows.length - 1].close;
      return {
        asset: a.asset,
        days: a.days,
        open,
        close,
        high: Math.max(...rows.map((r) => r.high)),
        low: Math.min(...rows.map((r) => r.low)),
        changePct: ((close - open) / open) * 100,
        candles: rows.length,
        source: "CoinGecko",
      };
    },
  },
  token_safety: {
    description: "CoinGecko / GeckoTerminal on-chain safety checks for a Solana token mint (mint and freeze authority, honeypot flag, holders, trust score).",
    parameters: { type: "object", properties: { mint: { type: "string" } }, required: ["mint"] },
    run: async (raw) => tokenSafety(z.object({ mint: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/) }).parse(raw).mint),
  },
  get_perp_positions: {
    description: "The signed-in user's open Jupiter Perps positions read from Solana, with entry, mark, PnL and a liquidation estimate.",
    parameters: { type: "object", properties: {} },
    run: async (_raw, ctx) => {
      if (!ctx.wallets.length) return { error: "The user is not signed in with a Solana wallet." };
      return { positions: (await Promise.all(ctx.wallets.slice(0, 3).map((w) => readPositions(w)))).flat(), source: "Solana mainnet" };
    },
  },
  quote_floors: {
    description: "Live PREDICT floor/ceiling markets with Velora's CoinGecko-volatility fair price, plus settled ones with CoinGecko evidence.",
    parameters: { type: "object", properties: {} },
    run: async () => {
      const data = await loadFloors();
      return { ...data, floors: data.floors.slice(0, 8) };
    },
  },
  prepare_ticket: {
    description:
      "Prepare (not place) a ticket the user can review and sign. For a PREDICT market give kind=predict, market_id (from search_markets), side yes|no and amount_usd. For perps give kind=perps, asset, side long|short, collateral_usd (10-1000) and leverage (1.1-50).",
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["predict", "perps"] },
        market_id: { type: "string" },
        side: { type: "string", enum: ["yes", "no", "long", "short"] },
        amount_usd: { type: "number" },
        asset: { type: "string", enum: ["SOL", "ETH", "BTC"] },
        collateral_usd: { type: "number" },
        leverage: { type: "number" },
      },
      required: ["kind", "side"],
    },
    run: async (raw) => {
      const a = z
        .object({
          kind: z.enum(["predict", "perps"]),
          market_id: z.string().optional(),
          side: z.enum(["yes", "no", "long", "short"]),
          amount_usd: z.number().optional(),
          asset: z.enum(["SOL", "ETH", "BTC"]).optional(),
          collateral_usd: z.number().optional(),
          leverage: z.number().optional(),
        })
        .parse(raw);
      if (a.kind === "predict") {
        const board = await loadBoard();
        const row = board.rows.find((r) => r.venue === "predict" && r.id === a.market_id);
        if (!row) return { error: "That isn't a live PREDICT market. Velora can only prepare tickets for PREDICT markets." };
        if (a.side !== "yes" && a.side !== "no") return { error: "Side must be yes or no." };
        const amount = Math.min(1000, Math.max(1, a.amount_usd ?? 5));
        const ticket: Ticket = { kind: "predict", side: a.side, amount, title: row.eventTitle, href: `${marketHref(row)}?side=${a.side}&amount=${amount}` };
        return { ticket, note: "Ticket prepared. The user must review the live quote and sign it themselves." };
      }
      if (!a.asset || (a.side !== "long" && a.side !== "short")) return { error: "Perps tickets need an asset and long or short." };
      const collateral = Math.min(1000, Math.max(10, a.collateral_usd ?? 25));
      const leverage = Math.min(50, Math.max(1.1, a.leverage ?? 2));
      const ticket: Ticket = { kind: "perps", asset: a.asset, side: a.side, collateral, leverage, href: `/perps/${a.asset}?side=${a.side}&collateral=${collateral}&leverage=${leverage}` };
      return { ticket, note: "Ticket prepared. The user must review it and sign it themselves." };
    },
  },
};

type Message =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; content: string };

const completion = z.object({
  choices: z.array(
    z.object({
      message: z.object({
        content: z.string().nullable().optional(),
        tool_calls: z.array(z.object({ id: z.string(), type: z.literal("function").optional(), function: z.object({ name: z.string(), arguments: z.string() }) })).optional(),
      }),
    }),
  ),
});

const providers: Record<string, string> = {
  openai: "https://api.openai.com/v1",
  openrouter: "https://openrouter.ai/api/v1",
  groq: "https://api.groq.com/openai/v1",
  anthropic: "https://api.anthropic.com/v1",
};

function chatUrl() {
  const { AI_PROVIDER: provider = "", AI_BASE_URL: custom } = process.env;
  const base = custom || providers[provider];
  if (!base) throw new Error("Vee isn't connected to an AI provider yet.");
  const url = new URL(base);
  const allowed = new Set([...Object.values(providers).map((p) => new URL(p).hostname), ...(process.env.AI_ALLOWED_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean)]);
  if (url.protocol !== "https:" || url.username || url.password || !allowed.has(url.hostname)) throw new Error("The AI endpoint isn't on the allowed list.");
  url.pathname = url.pathname.replace(/\/$/, "") + "/chat/completions";
  return url;
}

export const veeConfigured = () => Boolean(process.env.AI_PROVIDER && process.env.AI_API_KEY && process.env.AI_MODEL);

export type ToolTrace = { name: string; ok: boolean; ms: number; summary: string };

/** Runs up to 6 model turns, executing tool calls on the server between them. */
export async function askVee(history: { role: "user" | "assistant"; content: string }[], ctx: ToolContext, signal: AbortSignal) {
  const messages: Message[] = [{ role: "system", content: `${system}\nNow: ${new Date().toISOString()}` }, ...history];
  const trace: ToolTrace[] = [];
  let ticket: Ticket | null = null;

  for (let turn = 0; turn < 6; turn++) {
    const response = await fetch(chatUrl(), {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]),
      headers: { Authorization: `Bearer ${process.env.AI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.AI_MODEL,
        messages,
        tools: Object.entries(tools).map(([name, t]) => ({ type: "function", function: { name, description: t.description, parameters: t.parameters } })),
        tool_choice: "auto",
        max_tokens: 900,
      }),
    });
    if (!response.ok) throw new Error(`The AI provider returned ${response.status}.`);
    const message = completion.parse(await response.json()).choices[0]?.message;
    if (!message) throw new Error("The AI provider returned no answer.");
    const calls = message.tool_calls ?? [];
    if (!calls.length) return { answer: message.content?.trim() || "I couldn't form an answer.", trace, ticket };

    messages.push({ role: "assistant", content: message.content ?? null, tool_calls: calls.map((c) => ({ id: c.id, type: "function" as const, function: c.function })) });
    for (const call of calls.slice(0, 4)) {
      const tool = tools[call.function.name];
      const started = Date.now();
      let result: unknown;
      try {
        if (!tool) throw new Error("Unknown tool.");
        result = await tool.run(JSON.parse(call.function.arguments || "{}"), ctx);
        const t = (result as { ticket?: Ticket }).ticket;
        if (t) ticket = t;
        trace.push({ name: call.function.name, ok: !(result as { error?: string }).error, ms: Date.now() - started, summary: summarize(call.function.name, result) });
      } catch (error) {
        result = { error: error instanceof Error ? error.message : "Tool failed." };
        trace.push({ name: call.function.name, ok: false, ms: Date.now() - started, summary: (result as { error: string }).error });
      }
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result).slice(0, 12_000) });
    }
  }
  return { answer: "I ran out of steps for this question. Try asking something narrower.", trace, ticket };
}

function summarize(name: string, result: unknown) {
  const r = result as Record<string, unknown>;
  if (r?.error) return String(r.error);
  if (name === "search_markets") return `${(r.rows as unknown[]).length} markets`;
  if (name === "get_perp_positions") return `${(r.positions as unknown[]).length} positions`;
  if (name === "quote_floors") return `${(r.floors as unknown[]).length} floors`;
  if (name === "prepare_ticket") return "ticket ready to review";
  if (name === "get_price") return `${r.asset} $${Number(r.usd).toLocaleString("en-US")}`;
  return "done";
}
