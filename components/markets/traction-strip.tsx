"use client";

import { useEffect, useState } from "react";
import styles from "./traction-strip.module.css";

type Traction = { markets: number; open: number; trades: number; traders: number; volumeUsd: number; lastTradeAt: string | null; creator: string | null; observedAt: string };

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n >= 1000 ? 0 : 2 });
const ago = (iso: string) => {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

/** Live totals for Velora's own markets, read from Solana mainnet and refreshed every minute. */
export function TractionStrip() {
  const [t, setT] = useState<Traction | null>(null);
  useEffect(() => {
    let live = true;
    const tick = () =>
      fetch("/api/traction")
        .then((r) => (r.ok ? r.json() : null))
        .then((body) => live && body && setT(body))
        .catch(() => undefined);
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, []);

  if (!t || t.markets === 0) return null;
  // Activity figures appear once there is activity to show; until then the strip shows the live markets and the proof link.
  const items = [
    { label: "Markets live", value: String(t.open) },
    ...(t.trades > 0
      ? [
          { label: "Traders", value: String(t.traders) },
          { label: "Trades", value: String(t.trades) },
          { label: "Volume", value: money(t.volumeUsd) },
        ]
      : []),
  ];
  return (
    <section className={styles.strip} aria-label="Velora on-chain activity">
      <span className={styles.live}>
        <i aria-hidden="true" />
        Live on Solana
      </span>
      <dl>
        {items.map((i) => (
          <div key={i.label}>
            <dt>{i.label}</dt>
            <dd className="num">{i.value}</dd>
          </div>
        ))}
      </dl>
      <p className={styles.note}>
        {t.lastTradeAt ? `Last trade ${ago(t.lastTradeAt)}. ` : ""}Read from chain
        {t.creator ? (
          <>
            {" · "}
            <a href={`https://solscan.io/account/${t.creator}`} target="_blank" rel="noreferrer">
              verify on Solscan
            </a>
          </>
        ) : null}
      </p>
    </section>
  );
}
