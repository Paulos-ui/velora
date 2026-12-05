"use client";

import Link from "next/link";
import { useCandles, usePerpPrices, usd } from "./data";
import styles from "./home.module.css";

const assets = [
  { symbol: "SOL", name: "Solana" },
  { symbol: "ETH", name: "Ethereum" },
  { symbol: "BTC", name: "Bitcoin" },
] as const;

function Spark({ closes, up }: { closes: number[]; up: boolean }) {
  const lo = Math.min(...closes);
  const hi = Math.max(...closes);
  const pts = closes.map((c, i) => `${((i / (closes.length - 1)) * 300).toFixed(1)},${(56 - ((c - lo) / (hi - lo || 1)) * 50).toFixed(1)}`).join(" ");
  const tone = up ? "#00ff6a" : "#ff6b57";
  return (
    <svg viewBox="0 0 300 60" className={styles.spark} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`0,60 ${pts} 300,60`} fill={tone} opacity="0.08" />
      <polyline points={pts} fill="none" stroke={tone} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

function AssetCard({ symbol, name }: { symbol: "SOL" | "ETH" | "BTC"; name: string }) {
  const candles = useCandles(symbol);
  const prices = usePerpPrices();
  const series = candles?.ok ? candles.value.candles.map((c) => c.close) : null;
  const live = prices?.ok ? prices.value.prices[symbol] : null;
  const last = live ?? series?.at(-1) ?? null;
  const change = series && last ? ((last - series[0]) / series[0]) * 100 : null;
  const up = (change ?? 0) >= 0;

  return (
    <Link href={`/perps/${symbol}`} className={styles.asset}>
      <span className={styles.assetTop}>
        <span className={styles.assetBadge}>{symbol}</span>
        <span>
          <b>{symbol}-PERP</b>
          <i>{name}</i>
        </span>
        <span className={styles.assetLev}>up to 50×</span>
      </span>
      <span className={styles.assetPrice}>
        <span>
          <i>Price</i>
          <b className="num">{last ? usd(last) : "--"}</b>
        </span>
        <span data-tone={up ? "up" : "down"} className="num">
          {change != null ? `${up ? "+" : ""}${change.toFixed(2)}% · 30d` : candles && !candles.ok ? "History unavailable" : "…"}
        </span>
      </span>
      {series ? <Spark closes={live ? [...series, live] : series} up={up} /> : <span className={styles.sparkEmpty} />}
    </Link>
  );
}

/** One live card per perps market: Jupiter's price now, CoinGecko's last 30 days. */
export function AssetCards() {
  return (
    <div className={styles.assets}>
      {assets.map((a) => (
        <AssetCard key={a.symbol} symbol={a.symbol} name={a.name} />
      ))}
    </div>
  );
}
