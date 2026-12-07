"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AreaSeries, ColorType, CrosshairMode, LineStyle, createChart, type UTCTimestamp } from "lightweight-charts";
import { WalletAvatar } from "@/components/account/wallet-avatar";
import { solscan } from "@/components/trade/use-signed-flow";
import styles from "./market-activity.module.css";

type Trade = { at: string; wallet: string; side: "yes" | "no"; action: "buy" | "sell"; shares: number; usd: number; price: number; yesPrice: number; signature: string };

const cache = new Map<string, Promise<Trade[]>>();
/** One fetch per market per page view, shared by the chart and the trades list. */
function useTrades(market: string) {
  const [state, setState] = useState<{ trades: Trade[] | null; error: string | null }>({ trades: null, error: null });
  useEffect(() => {
    let live = true;
    if (!cache.has(market))
      cache.set(
        market,
        fetch(`/api/predict/trades?market=${market}`)
          .then(async (r) => {
            const body = await r.json();
            if (!r.ok) throw new Error(body.error ?? "Trades unavailable");
            return body.trades as Trade[];
          })
          .catch((e) => {
            cache.delete(market);
            throw e;
          }),
      );
    cache
      .get(market)!
      .then((trades) => live && setState({ trades, error: null }))
      .catch((e) => live && setState({ trades: null, error: e instanceof Error ? e.message : "Trades unavailable" }));
    return () => {
      live = false;
    };
  }, [market]);
  return state;
}

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const ago = (iso: string) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

/** YES price through time: each on-chain trade's average price, ending at the live price. */
export function MarketPriceChart({ market, yes, startAt }: { market: string; yes: number | null; startAt?: string | null }) {
  const { trades, error } = useTrades(market);
  const host = useRef<HTMLDivElement>(null);
  const points = useMemo(() => {
    if (!trades) return [];
    const byTime = new Map<number, number>();
    for (const t of [...trades].reverse()) byTime.set(Math.floor(Date.parse(t.at) / 1000), t.yesPrice);
    const last = Math.max(0, ...byTime.keys());
    if (yes != null) byTime.set(Math.max(Math.floor(Date.now() / 1000), last + 1), yes);
    return [...byTime.entries()].sort((a, b) => a[0] - b[0]).map(([time, value]) => ({ time: time as UTCTimestamp, value: value * 100 }));
  }, [trades, yes]);

  useEffect(() => {
    const el = host.current;
    if (!el || points.length < 2) return;
    const chart = createChart(el, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#93a39b", fontSize: 11, attributionLogo: true },
      grid: { vertLines: { visible: false }, horzLines: { color: "rgba(238,243,236,0.05)" } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.15, bottom: 0.1 } },
      timeScale: { borderVisible: false, timeVisible: true },
      crosshair: { mode: CrosshairMode.Magnet, vertLine: { style: LineStyle.Dashed, labelBackgroundColor: "#1c2a23" }, horzLine: { style: LineStyle.Dashed, labelBackgroundColor: "#1c2a23" } },
      localization: { priceFormatter: (p: number) => `${p.toFixed(0)}%` },
    });
    const series = chart.addSeries(AreaSeries, {
      lineColor: "#00ff6a",
      lineWidth: 2,
      topColor: "rgba(0,255,106,0.22)",
      bottomColor: "rgba(0,255,106,0)",
      priceLineVisible: false,
      autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
    });
    series.setData(points);
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [points]);

  return (
    <section className={styles.chartCard} aria-label="Chance of Yes over time">
      <header>
        <span>Chance of Yes</span>
        {startAt && <i>Opened {new Date(startAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</i>}
      </header>
      {points.length >= 2 ? (
        <div ref={host} className={styles.chart} role="img" aria-label="Yes price history from on-chain trades" />
      ) : (
        <p className={styles.empty}>{error ? error : !trades ? "Reading trades from Solana…" : "No trades yet. The line starts with the first one."}</p>
      )}
    </section>
  );
}

/** Latest swaps on this market, newest first, each linked to its transaction. */
export function RecentTrades({ market }: { market: string }) {
  const { trades, error } = useTrades(market);
  const volume = trades?.reduce((s, t) => s + t.usd, 0) ?? 0;
  return (
    <section className={styles.trades} aria-labelledby="trades-title">
      <header>
        <h2 id="trades-title">Recent trades</h2>
        {trades && trades.length > 0 && <span className="num">{money(volume)} across {trades.length}</span>}
      </header>
      {!trades ? (
        <p className={styles.empty}>{error ?? "Reading trades from Solana…"}</p>
      ) : trades.length === 0 ? (
        <p className={styles.empty}>No trades yet. Be the first.</p>
      ) : (
        <ul>
          {trades.slice(0, 15).map((t) => (
            <li key={t.signature}>
              <span className={`num ${styles.who}`}>
                <WalletAvatar seed={t.wallet} size={18} />
                {short(t.wallet)}
              </span>
              <span>
                {t.action === "buy" ? "bought" : "sold"} <b data-side={t.side}>{t.side === "yes" ? "Yes" : "No"}</b>
              </span>
              <span className="num">
                {t.shares.toFixed(2)} @ {(t.price * 100).toFixed(1)}¢
              </span>
              <span className="num">{money(t.usd)}</span>
              <a href={solscan(t.signature)} target="_blank" rel="noreferrer" className={styles.when}>
                {ago(t.at)}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
