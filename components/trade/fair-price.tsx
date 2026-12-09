"use client";

import { useEffect, useState } from "react";
import { cents } from "@/lib/board/format";
import { parsePriceQuestion } from "@/engines/fair-price";
import type { BoardRow } from "@/lib/board/types";
import type { FairPrice } from "@/services/fair-price";
import styles from "./ticket.module.css";

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n >= 100 ? 0 : 2 });
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC", hour12: false }) + " UTC";

function Attribution() {
  return (
    <a className={styles.fairSource} href="https://www.coingecko.com/" target="_blank" rel="noreferrer">
      Price data by CoinGecko
    </a>
  );
}

/**
 * Is this price fair? For crypto price markets, sets the pool's YES price beside an estimate from
 * CoinGecko spot and 30-day volatility; once the market has closed, shows CoinGecko's price at the
 * close next to the on-chain result.
 */
export function FairPriceCheck({ row }: { row: BoardRow }) {
  const applicable = row.closesAt != null && parsePriceQuestion(row.eventTitle) != null;
  const [data, setData] = useState<FairPrice | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!applicable || !row.closesAt) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ q: row.eventTitle, closesAt: row.closesAt });
    if (row.yes != null) query.set("pool", String(row.yes));
    fetch(`/api/fair-price?${query}`, { signal: controller.signal, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body) => (body.applicable ? setData(body as FairPrice) : setData(null)))
      .catch((e) => {
        if (!controller.signal.aborted) setFailed(true);
        return e;
      });
    return () => controller.abort();
  }, [applicable, row.eventTitle, row.closesAt, row.yes]);

  if (!applicable) return null;
  if (failed)
    return (
      <section className={styles.fair} aria-label="CoinGecko price check">
        <header>
          <span>Is this price fair?</span>
        </header>
        <p className={styles.note}>CoinGecko data is unavailable right now. The quote below still comes live from the pool.</p>
      </section>
    );
  if (!data)
    return (
      <section className={styles.fair} aria-label="CoinGecko price check" aria-busy="true">
        <header>
          <span>Is this price fair?</span>
        </header>
        <p className={styles.note}>Checking CoinGecko…</p>
      </section>
    );

  const condition = `${data.direction} ${usd(data.target)}`;

  if (data.state === "open") {
    const gap = data.edge != null ? Math.round(Math.abs(data.edge) * 100) : null;
    const read =
      data.verdict === "yes-rich"
        ? `YES costs ${gap}¢ more than CoinGecko's estimate. NO is the better value at this price.`
        : data.verdict === "yes-cheap"
          ? `YES costs ${gap}¢ less than CoinGecko's estimate. YES is the better value at this price.`
          : data.verdict === "in-line"
            ? "The pool price is in line with CoinGecko's estimate."
            : null;
    return (
      <section className={styles.fair} aria-label="CoinGecko price check" data-verdict={data.verdict ?? undefined}>
        <header>
          <span>Is this price fair?</span>
          <Attribution />
        </header>
        <dl className={styles.lines}>
          <div>
            <dt>{data.asset} now</dt>
            <dd className="num">{usd(data.spot)}</dd>
          </div>
          <div>
            <dt>YES if {data.asset} is</dt>
            <dd className="num">
              {condition} · {when(data.closesAt)}
            </dd>
          </div>
          <div>
            <dt>30-day volatility</dt>
            <dd className="num">{Math.round(data.sigma * 100)}% a year</dd>
          </div>
          <div className={styles.strong}>
            <dt>Fair YES (CoinGecko estimate)</dt>
            <dd className="num">{cents(data.fair)}</dd>
          </div>
          {data.pool != null && (
            <div className={styles.strong}>
              <dt>Pool YES</dt>
              <dd className="num">{cents(data.pool)}</dd>
            </div>
          )}
        </dl>
        {read && <p className={styles.fairRead}>{read}</p>}
        <p className={styles.note}>
          Estimate from CoinGecko&apos;s spot price and 30-day realised volatility (a lognormal model). Prices can move fast; it&apos;s a reference, not advice.
        </p>
      </section>
    );
  }

  if (data.state === "pending")
    return (
      <section className={styles.fair} aria-label="CoinGecko settlement check">
        <header>
          <span>Settlement check</span>
          <Attribution />
        </header>
        <p className={styles.note}>
          Closed {when(data.closesAt)}. CoinGecko&apos;s price for that minute isn&apos;t available yet; it usually appears within the hour.
        </p>
      </section>
    );

  const expected = data.conditionMet ? "yes" : "no";
  const onChain = row.status === "Resolved" ? row.winner : null;
  return (
    <section className={styles.fair} aria-label="CoinGecko settlement check">
      <header>
        <span>Settlement check</span>
        <Attribution />
      </header>
      <dl className={styles.lines}>
        <div>
          <dt>
            {data.asset} at {when(data.closesAt)}
          </dt>
          <dd className="num">{usd(data.closePrice)}</dd>
        </div>
        <div>
          <dt>Needed</dt>
          <dd className="num">{condition}</dd>
        </div>
        <div className={styles.strong}>
          <dt>By CoinGecko, the winner is</dt>
          <dd className="num">{expected.toUpperCase()}</dd>
        </div>
        <div className={styles.strong}>
          <dt>On-chain result</dt>
          <dd className="num" data-tone={onChain && onChain === expected ? "tick" : undefined}>
            {onChain ? `${onChain.toUpperCase()}${onChain === expected ? " ✓ matches" : " · differs"}` : "Waiting for resolution"}
          </dd>
        </div>
      </dl>
    </section>
  );
}
