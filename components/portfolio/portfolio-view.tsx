"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { useWallets } from "@privy-io/react-auth/solana";
import { SignInButton } from "@/components/auth/sign-in-button";
import { solscan } from "@/components/trade/use-signed-flow";
import styles from "./portfolio.module.css";

type Portfolio = {
  wallet: string;
  cash: { usdc: number; sol: number };
  predict: { market: string; name: string; side: "yes" | "no"; shares: number; price: number | null; value: number | null; status: string }[];
  perps: { asset: string; side: string; sizeUsd: number; collateralUsd: number; entryPrice: number; markPrice: number; pnlUsd: number; leverage: number; liquidationEstimate: number }[];
  notes: string[];
  observedAt: string;
};
type Trade = { desk: string; venue: string; market: string; side: string; amount_raw: string; signature: string | null; status: string; created_at: string };

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

function View({ wallet, getToken }: { wallet: string; getToken: () => Promise<string | null> }) {
  const [data, setData] = useState<Portfolio | { error: string } | null>(null);
  const [trades, setTrades] = useState<{ trades: Trade[]; journal: boolean } | null>(null);

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch(`/api/portfolio?wallet=${wallet}`, { cache: "no-store" })
        .then((r) => r.json())
        .then((b) => live && setData(b.cash ? b : { error: b.error ?? "Unavailable" }))
        .catch(() => live && setData({ error: "Portfolio unavailable." }));
    load();
    const timer = window.setInterval(load, 15_000);
    getToken()
      .then((token) => (token ? fetch("/api/trades", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }).then((r) => r.json()) : null))
      .then((b) => live && b?.trades && setTrades(b))
      .catch(() => undefined);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [wallet, getToken]);

  if (!data) return <p className={styles.state}>Reading your wallet from Solana…</p>;
  if ("error" in data) return <p className={styles.state}>{data.error}</p>;

  const predictValue = data.predict.reduce((s, p) => s + (p.value ?? 0), 0);
  const perpsEquity = data.perps.reduce((s, p) => s + p.collateralUsd + p.pnlUsd, 0);
  const total = data.cash.usdc + predictValue + perpsEquity;

  return (
    <>
      <section className={styles.totals} aria-label="Totals">
        <div className={styles.total}>
          <span>Total (USDC + positions)</span>
          <b className="num">{usd(total)}</b>
          <i>
            Excludes {data.cash.sol.toFixed(3)} SOL for fees · {new Date(data.observedAt).toLocaleTimeString()}
          </i>
        </div>
        <dl className={styles.split}>
          <div>
            <dt>Cash</dt>
            <dd className="num">{usd(data.cash.usdc)}</dd>
          </div>
          <div>
            <dt>Predictions</dt>
            <dd className="num">{usd(predictValue)}</dd>
          </div>
          <div>
            <dt>Perps equity ≈</dt>
            <dd className="num">{usd(perpsEquity)}</dd>
          </div>
        </dl>
      </section>

      <section className={styles.block} aria-labelledby="pred-title">
        <h2 id="pred-title">Prediction shares</h2>
        {data.predict.length === 0 ? (
          <p className={styles.state}>
            No PREDICT shares yet. <Link href="/markets">Find a market →</Link>
          </p>
        ) : (
          <ul className={styles.list}>
            {data.predict.map((p) => (
              <li key={`${p.market}-${p.side}`}>
                <Link href={`/markets/predict/${p.market}`}>{p.name}</Link>
                <span data-side={p.side}>{p.side.toUpperCase()}</span>
                <span className="num">{p.shares.toFixed(2)} sh</span>
                <span className="num">{p.price != null ? `${Math.round(p.price * 100)}¢` : "--"}</span>
                <span className="num">{p.value != null ? usd(p.value) : "--"}</span>
                <span>{p.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.block} aria-labelledby="perps-title">
        <h2 id="perps-title">Perps</h2>
        {data.perps.length === 0 ? (
          <p className={styles.state}>
            No open perps. <Link href="/perps/SOL">Open the terminal →</Link>
          </p>
        ) : (
          <ul className={styles.list}>
            {data.perps.map((p) => (
              <li key={`${p.asset}-${p.side}`}>
                <Link href={`/perps/${p.asset}`}>{p.asset}-PERP</Link>
                <span data-side={p.side === "long" ? "yes" : "no"}>
                  {p.side.toUpperCase()} {p.leverage.toFixed(1)}×
                </span>
                <span className="num">{usd(p.sizeUsd)}</span>
                <span className="num">liq ≈ {usd(p.liquidationEstimate)}</span>
                <span className="num" data-pnl={p.pnlUsd >= 0 ? "up" : "down"}>
                  {p.pnlUsd >= 0 ? "+" : ""}
                  {usd(p.pnlUsd)}
                </span>
                <span />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.block} aria-labelledby="journal-title">
        <h2 id="journal-title">Trade journal</h2>
        {!trades ? (
          <p className={styles.state}>Loading…</p>
        ) : !trades.journal ? (
          <p className={styles.state}>The trade journal turns on once Velora&apos;s database is connected. Your trades are always on Solscan.</p>
        ) : trades.trades.length === 0 ? (
          <p className={styles.state}>No trades yet.</p>
        ) : (
          <ul className={styles.list}>
            {trades.trades.map((t, i) => (
              <li key={i}>
                <span>{new Date(t.created_at).toLocaleString()}</span>
                <span>{t.desk}</span>
                <span>{t.side.replace(":", " ").toUpperCase()}</span>
                <span className="num">{t.amount_raw !== "0" ? usd(Number(t.amount_raw) / 1e6) : "--"}</span>
                <span data-status={t.status}>{t.status}</span>
                {t.signature ? (
                  <a href={solscan(t.signature)} target="_blank" rel="noreferrer">
                    Solscan ↗
                  </a>
                ) : (
                  <span />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      {data.notes.length > 0 && <p className={styles.state}>{data.notes.join(" ")}</p>}
    </>
  );
}

function Signed() {
  const { ready, authenticated, getAccessToken } = usePrivy();
  const { wallets } = useWallets();
  if (!ready) return <p className={styles.state}>Loading…</p>;
  if (!authenticated)
    return (
      <div className={styles.gate}>
        <p>Sign in to see your cash, prediction shares, perps and trade journal. Everything is read from Solana.</p>
        <SignInButton className={styles.signIn} label="Sign in" />
      </div>
    );
  const wallet = wallets[0]?.address;
  if (!wallet) return <p className={styles.state}>Creating your wallet…</p>;
  return <View wallet={wallet} getToken={getAccessToken} />;
}

export function PortfolioView() {
  if (!process.env.NEXT_PUBLIC_PRIVY_APP_ID)
    return (
      <div className={styles.gate}>
        <p>Sign-in isn&apos;t configured on this deployment, so there&apos;s no wallet to read yet.</p>
      </div>
    );
  return <Signed />;
}
