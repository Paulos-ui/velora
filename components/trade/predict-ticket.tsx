"use client";

import { useEffect, useState } from "react";
import { cents } from "@/lib/board/format";
import type { BoardRow } from "@/lib/board/types";
import styles from "./ticket.module.css";

type Quote = {
  estimatedOutputRaw: string;
  minimumOutputRaw: string;
  feeMicroUsdc: string;
  slippageBps: number | null;
  observedAt: string;
};

const usdc = (raw: string | number) => Number(raw) / 1e6;
const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });

/**
 * Real quote from the PREDICT pm-AMM on mainnet for a buy of `amount` USDC.
 * Shares pay $1 each if the side wins. `children` renders the action (sign-in / review & sign).
 */
export const impactWarnAt = 0.05;
export const impactBlockAt = 0.25;

export type TicketState = { side: "yes" | "no"; amount: number; quote: Quote | null; impact: number | null; blocked: boolean };

export function PredictTicket({
  row,
  children,
  initialSide = "yes",
  initialAmount = "1",
}: {
  row: BoardRow;
  initialSide?: "yes" | "no";
  initialAmount?: string;
  /** Renders the action; receives the live ticket state so it can enable or lock signing. */
  children?: React.ReactNode | ((state: TicketState) => React.ReactNode);
}) {
  const [side, setSide] = useState<"yes" | "no">(initialSide);
  const [amount, setAmount] = useState(initialAmount);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const kalshi = row.venue === "dflow";

  useEffect(() => {
    const value = Number(amount);
    if (!(value > 0) || value > 1000) {
      setQuote(null);
      setError(value > 1000 ? "Velora caps a single trade at $1,000 during launch." : null);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const query = new URLSearchParams({ id: row.id, side, direction: "buy", amount: value.toFixed(6) });
        const response = await fetch(`${kalshi ? "/api/dflow/quote" : "/api/predict/quote"}?${query}`, { signal: controller.signal, cache: "no-store" });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Quote unavailable");
        setQuote(body);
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
  }, [row.id, side, amount, kalshi]);

  const spend = Number(amount) || 0;
  const shares = quote ? usdc(quote.estimatedOutputRaw) : null;
  const minShares = quote ? usdc(quote.minimumOutputRaw) : null;
  const fee = quote ? usdc(quote.feeMicroUsdc) : null;
  const avg = shares ? spend / shares : null;
  const board = side === "yes" ? row.yes : row.no;
  // Price impact vs the board price, net of PREDICT's 2% fee, so a tiny trade reads ~0%.
  const impact = avg != null && board ? Math.max(0, avg / (board * (kalshi ? 1 : 1.02)) - 1) : null;
  const blocked = impact != null && impact > impactBlockAt;
  const state: TicketState = { side, amount: spend, quote, impact, blocked };

  return (
    <div className={styles.ticket} aria-busy={loading}>
      <p className={styles.question}>{row.eventTitle}</p>
      <div className={styles.sides} role="radiogroup" aria-label="Outcome">
        {(["yes", "no"] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={side === s} data-side={s} className={styles.side} onClick={() => setSide(s)}>
            <span>{s.toUpperCase()}</span>
            <span className="num">{cents(s === "yes" ? row.yes : row.no)}</span>
          </button>
        ))}
      </div>
      <label className={styles.amount}>
        <span>You pay</span>
        <span className={styles.amountField}>
          <span aria-hidden="true">$</span>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, "").slice(0, 9))} aria-describedby="ticket-note" />
          <span className={styles.unit}>USDC</span>
        </span>
      </label>
      <dl className={styles.lines}>
        <div>
          <dt>Shares (est.)</dt>
          <dd className="num">{shares != null ? shares.toFixed(2) : "--"}</dd>
        </div>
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
          <dt>{kalshi ? "At least (after slippage)" : "At least (0.5% slippage)"}</dt>
          <dd className="num">{minShares != null ? `${minShares.toFixed(2)} shares` : "--"}</dd>
        </div>
        <div className={styles.strong}>
          <dt>Max loss</dt>
          <dd className="num">{spend > 0 ? money(spend) : "--"}</dd>
        </div>
        <div className={styles.strong}>
          <dt>Pays if {side.toUpperCase()} wins</dt>
          <dd className="num" data-tone="tick">{shares != null ? money(shares) : "--"}</dd>
        </div>
      </dl>
      <p id="ticket-note" className={styles.note} role={error || blocked ? "alert" : undefined}>
        {error ??
          (blocked
            ? `This size moves the price ${(impact! * 100).toFixed(0)}%. Lower the amount: thin markets punish large orders.`
            : impact != null && impact > impactWarnAt
              ? `Heads up: this order moves the price ${(impact * 100).toFixed(1)}% in a thin market.`
              : null) ??
          (quote ? `Live ${kalshi ? "Kalshi price via DFlow" : "PREDICT quote"} · ${new Date(quote.observedAt).toLocaleTimeString()}` : loading ? "Quoting on mainnet…" : "Enter an amount")}
      </p>
      {typeof children === "function" ? children(state) : children}
    </div>
  );
}
