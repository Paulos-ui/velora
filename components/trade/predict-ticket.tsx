"use client";

import { useEffect, useState } from "react";
import { quickAmounts } from "@/engines/pool-depth";
import { cents } from "@/lib/board/format";
import type { BoardRow } from "@/lib/board/types";
import styles from "./ticket.module.css";

type Quote = {
  estimatedOutputRaw: string;
  minimumOutputRaw: string;
  feeMicroUsdc: string;
  slippageBps: number | null;
  /** Largest buy this pool takes without a large price move. PREDICT buys only. */
  suggestedMaxMicroUsdc?: string | null;
  observedAt: string;
};

const usdc = (raw: string | number) => Number(raw) / 1e6;
const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const stake = (n: number) => (n < 1 ? `${Math.round(n * 100)}¢` : `$${Number.isInteger(n) ? n : n.toFixed(2)}`);

export const impactWarnAt = 0.05;
export const impactBlockAt = 0.25;

export type Mode = "buy" | "sell";
export type TicketState = { side: "yes" | "no"; mode: Mode; amount: number; quote: Quote | null; impact: number | null; blocked: boolean };
/** Shares the signed-in wallet holds, in whole shares, so Sell can offer Max. */
export type Holdings = { yes: number; no: number } | null;

/**
 * Live quote from the PREDICT pm-AMM on mainnet. Buy spends USDC for shares that pay $1 each if their
 * side wins; Sell returns shares to the curve for USDC. `children` renders the action (sign in / sign).
 */
export function PredictTicket({
  row,
  children,
  initialSide = "yes",
  initialAmount = "1",
  mode = "buy",
  onMode,
  holdings = null,
  title,
}: {
  row: BoardRow;
  initialSide?: "yes" | "no";
  initialAmount?: string;
  mode?: Mode;
  onMode?: (mode: Mode) => void;
  holdings?: Holdings;
  /** Shown above the ticket where the page doesn't already show the question. */
  title?: string;
  /** Renders the action; receives the live ticket state so it can enable or lock signing. */
  children?: React.ReactNode | ((state: TicketState) => React.ReactNode);
}) {
  const [side, setSide] = useState<"yes" | "no">(initialSide);
  const [amount, setAmount] = useState(initialAmount);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [poolMax, setPoolMax] = useState<number | null>(null);
  // Until someone picks an amount, the ticket may lower its default to one the pool can fill.
  const [picked, setPicked] = useState(false);
  const kalshi = row.venue === "dflow";
  const selling = mode === "sell" && !kalshi;
  const owned = holdings ? holdings[side] : null;

  useEffect(() => {
    const value = Number(amount);
    const tooBig = selling ? owned != null && value > owned + 1e-9 : value > 1000;
    if (!(value > 0) || tooBig) {
      setQuote(null);
      setError(tooBig ? (selling ? `You hold ${owned?.toFixed(2)} ${side.toUpperCase()} shares.` : "Velora caps a single trade at $1,000 during launch.") : null);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const query = new URLSearchParams({ id: row.id, side, direction: selling ? "sell" : "buy", amount: value.toFixed(6) });
        const response = await fetch(`${kalshi ? "/api/dflow/quote" : "/api/predict/quote"}?${query}`, { signal: controller.signal, cache: "no-store" });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Quote unavailable");
        setQuote(body);
        setPoolMax(body.suggestedMaxMicroUsdc != null ? usdc(body.suggestedMaxMicroUsdc) : null);
        setError(null);
      } catch (e) {
        if (!controller.signal.aborted) {
          setQuote(null);
          setError(e instanceof Error ? e.message : "Quote unavailable");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 450);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [row.id, side, amount, kalshi, selling, owned]);

  const input = Number(amount) || 0;
  const out = quote ? usdc(quote.estimatedOutputRaw) : null;
  const minOut = quote ? usdc(quote.minimumOutputRaw) : null;
  const fee = quote ? usdc(quote.feeMicroUsdc) : null;
  // Buy: USDC in, shares out. Sell: shares in, USDC out.
  const avg = out ? (selling ? out / input : input / out) : null;
  const board = side === "yes" ? row.yes : row.no;
  // Price impact vs the board price, net of PREDICT's 2% fee, so a tiny trade reads ~0%.
  const impact =
    avg != null && board ? (selling ? Math.max(0, 1 - avg / (board * 0.98)) : Math.max(0, avg / (board * (kalshi ? 1 : 1.02)) - 1)) : null;
  const blocked = impact != null && impact > impactBlockAt;
  const fits = !selling && poolMax != null && poolMax > 0 ? poolMax : null;

  useEffect(() => {
    if (blocked && !picked && fits != null && fits < input) setAmount(String(fits));
  }, [blocked, picked, fits, input]);

  const pick = (value: string) => {
    setPicked(true);
    setAmount(value);
  };

  const state: TicketState = { side, mode: selling ? "sell" : "buy", amount: input, quote, impact, blocked };

  const switchMode = (m: Mode) => {
    onMode?.(m);
    setPicked(false);
    setQuote(null);
    setAmount(m === "sell" ? (owned && owned > 0 ? (Math.floor(owned * 100) / 100).toString() : "") : "1");
  };

  return (
    <div className={styles.ticket} aria-busy={loading}>
      {title && <p className={styles.question}>{title}</p>}
      {!kalshi && onMode && (
        <div className={styles.modes} role="tablist" aria-label="Buy or sell">
          {(["buy", "sell"] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={(selling ? "sell" : "buy") === m} onClick={() => switchMode(m)}>
              {m === "buy" ? "Buy" : "Sell"}
            </button>
          ))}
        </div>
      )}
      <div className={styles.sides} role="radiogroup" aria-label="Outcome">
        {(["yes", "no"] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={side === s} data-side={s} className={styles.side} onClick={() => setSide(s)}>
            <span>{s === "yes" ? "Yes" : "No"}</span>
            <span className="num">{cents(s === "yes" ? row.yes : row.no)}</span>
          </button>
        ))}
      </div>
      <label className={styles.amount}>
        <span className={styles.amountHead}>
          {selling ? "Shares to sell" : "Amount"}
          {selling && owned != null && (
            <button type="button" onClick={() => setAmount((Math.floor(owned * 100) / 100).toString())} disabled={!owned}>
              Max {owned.toFixed(2)}
            </button>
          )}
        </span>
        <span className={styles.amountField}>
          {!selling && <span aria-hidden="true">$</span>}
          <input inputMode="decimal" value={amount} placeholder="0" onChange={(e) => pick(e.target.value.replace(/[^\d.]/g, "").slice(0, 9))} aria-describedby="ticket-note" />
          <span className={styles.unit}>{selling ? "shares" : "USDC"}</span>
        </span>
      </label>
      {!selling && (
        <div className={styles.quick}>
          {quickAmounts(fits).map((n) => (
            <button key={n} type="button" onClick={() => pick(String(n))} aria-pressed={amount === String(n)}>
              {n === fits && fits < 25 ? `Max ${stake(n)}` : stake(n)}
            </button>
          ))}
        </div>
      )}
      <dl className={styles.lines}>
        <div>
          <dt>Average price</dt>
          <dd className="num">{avg != null ? `${(avg * 100).toFixed(1)}¢` : "--"}</dd>
        </div>
        <div data-warn={impact != null && impact > impactWarnAt ? "" : undefined}>
          <dt>Price impact</dt>
          <dd className="num">{impact != null ? `${(impact * 100).toFixed(1)}%` : "--"}</dd>
        </div>
        {!kalshi && (
          <div>
            <dt>Fee (2%)</dt>
            <dd className="num">{fee != null ? money(fee) : "--"}</dd>
          </div>
        )}
        <div>
          <dt>{kalshi ? "At least, after slippage" : "At least, after 0.5% slippage"}</dt>
          <dd className="num">{minOut != null ? (selling ? money(minOut) : `${minOut.toFixed(2)} shares`) : "--"}</dd>
        </div>
        {selling ? (
          <div className={styles.strong}>
            <dt>You receive</dt>
            <dd className="num" data-tone="tick">
              {out != null ? money(out) : "--"}
            </dd>
          </div>
        ) : (
          <>
            <div className={styles.strong}>
              <dt>Shares</dt>
              <dd className="num">{out != null ? out.toFixed(2) : "--"}</dd>
            </div>
            <div className={styles.strong}>
              <dt>Pays if {side === "yes" ? "Yes" : "No"} wins</dt>
              <dd className="num" data-tone="tick">
                {out != null ? `${money(out)}${input > 0 ? ` (+${Math.round((out / input - 1) * 100)}%)` : ""}` : "--"}
              </dd>
            </div>
          </>
        )}
      </dl>
      <p id="ticket-note" className={styles.note} role={error || blocked ? "alert" : undefined}>
        {error ??
          (blocked
            ? `This size moves the price ${(impact! * 100).toFixed(0)}%. ${fits != null ? `This pool takes up to about ${stake(fits)} at a time right now.` : "Lower the amount: thin markets punish large orders."}`
            : impact != null && impact > impactWarnAt
              ? `Heads up: this order moves the price ${(impact * 100).toFixed(1)}% in a thin market.`
              : null) ??
          (quote ? `Live ${kalshi ? "Kalshi price via DFlow" : "PREDICT quote"} · ${new Date(quote.observedAt).toLocaleTimeString()}` : loading ? "Quoting on mainnet…" : selling ? "Enter how many shares to sell" : "Enter an amount")}
      </p>
      {typeof children === "function" ? children(state) : children}
    </div>
  );
}
