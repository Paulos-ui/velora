"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { useWallets } from "@privy-io/react-auth/solana";
import { SignInButton } from "@/components/auth/sign-in-button";
import { UsernameForm, useProfile } from "@/components/account/account";
import { solscan } from "@/components/trade/use-signed-flow";
import { pointsFrom } from "@/lib/points";
import styles from "./portfolio.module.css";

type Portfolio = {
  wallet: string;
  cash: { usdc: number; sol: number };
  predict: { market: string; name: string; side: "yes" | "no"; shares: number; price: number | null; value: number | null; status: string }[];
  perps: { asset: string; side: string; sizeUsd: number; collateralUsd: number; entryPrice: number; markPrice: number; pnlUsd: number; leverage: number; liquidationEstimate: number }[];
  notes: string[];
  observedAt: string;
};
type Journal = { desk: string; venue: string; market: string; side: string; amount_raw: string; signature: string | null; status: string; created_at: string };
type Fill = { market: string; side: "long" | "short"; action: string; price: number; sizeUsd: number; feeUsd: number | null; pnlUsd: number | null; signature: string; at: string };

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${usd(Math.abs(n))}`;
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const deskLabel: Record<string, string> = { predict: "Prediction", perps: "Perps", dflow: "Kalshi" };

function Socials() {
  const { user, linkTwitter, linkGoogle, linkEmail } = usePrivy();
  const rows = [
    { key: "x", label: "X", value: user?.twitter?.username ? `@${user.twitter.username}` : null, link: linkTwitter },
    { key: "google", label: "Google", value: user?.google?.email ?? null, link: linkGoogle },
    { key: "email", label: "Email", value: user?.email?.address ?? null, link: linkEmail },
  ];
  return (
    <ul className={styles.socials} aria-label="Connected accounts">
      {rows.map((r) => (
        <li key={r.key} data-on={r.value ? "" : undefined}>
          <span className={styles.socialIcon} data-kind={r.key} aria-hidden="true">
            {r.key === "x" ? "𝕏" : r.key === "google" ? "G" : "@"}
          </span>
          <span>
            <b>{r.label}</b>
            <i>{r.value ?? "Not connected"}</i>
          </span>
          {!r.value && (
            <button type="button" onClick={() => r.link()}>
              Connect
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function ProfileCard({ wallet }: { wallet: string }) {
  const ctx = useProfile();
  const { user } = usePrivy();
  const [claiming, setClaiming] = useState(false);
  const [copied, setCopied] = useState(false);
  const p = ctx?.profile;
  const points = pointsFrom({ trades: p?.trades ?? 0, volumeUsd: p?.volumeUsd ?? 0, streak: p?.streak ?? 0, username: Boolean(p?.username), x: Boolean(user?.twitter) });
  const hue = [...wallet.slice(0, 8)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <section className={styles.profile} aria-label="Profile">
      <div className={styles.idRow}>
        <span className={styles.avatar} style={{ background: `conic-gradient(from ${hue}deg, #00ff6a, hsl(${hue} 70% 45%), #0f8a52, #00ff6a)` }} aria-hidden="true" />
        <div className={styles.idText}>
          <b>{p?.username ? `@${p.username}` : "Unnamed trader"}</b>
          <span>
            <button
              type="button"
              className={styles.addr}
              onClick={async () => {
                await navigator.clipboard.writeText(wallet);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1500);
              }}
            >
              <span className="num">{short(wallet)}</span> {copied ? "Copied" : "Copy"}
            </button>
            {user?.createdAt && <i>Joined {new Date(user.createdAt).toLocaleDateString("en-US", { month: "short", year: "numeric" })}</i>}
          </span>
        </div>
        {!p?.username && p?.journal !== false && (
          <button type="button" className={styles.smallBtn} onClick={() => setClaiming((c) => !c)}>
            Claim username
          </button>
        )}
      </div>
      {claiming && (
        <UsernameForm
          onDone={() => {
            setClaiming(false);
            ctx?.refresh();
          }}
        />
      )}
      <dl className={styles.badges}>
        <div>
          <dt>Points</dt>
          <dd className="num" data-tone="gold">
            {points.total.toLocaleString("en-US")}
          </dd>
        </div>
        <div>
          <dt>Streak</dt>
          <dd className="num">{p?.streak ?? 0} days</dd>
        </div>
        <div>
          <dt>Trades</dt>
          <dd className="num">{p?.trades ?? 0}</dd>
        </div>
      </dl>
      <Socials />
    </section>
  );
}

function View({ wallet, getToken }: { wallet: string; getToken: () => Promise<string | null> }) {
  const [data, setData] = useState<Portfolio | { error: string } | null>(null);
  const [journal, setJournal] = useState<{ trades: Journal[]; journal: boolean } | null>(null);
  const [fills, setFills] = useState<Fill[] | null>(null);
  const [tab, setTab] = useState<"positions" | "activity" | "fills">("positions");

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
      .then((b) => live && b?.trades && setJournal(b))
      .catch(() => undefined);
    fetch(`/api/perps/history?wallet=${wallet}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((b) => live && setFills(Array.isArray(b?.trades) ? b.trades : []))
      .catch(() => live && setFills([]));
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [wallet, getToken]);

  const ready = data && !("error" in data) ? data : null;
  const predictValue = ready?.predict.reduce((s, p) => s + (p.value ?? 0), 0) ?? 0;
  const perpsEquity = ready?.perps.reduce((s, p) => s + p.collateralUsd + p.pnlUsd, 0) ?? 0;
  const unrealised = ready?.perps.reduce((s, p) => s + p.pnlUsd, 0) ?? 0;
  const realised = fills?.reduce((s, f) => s + (f.pnlUsd ?? 0), 0) ?? null;
  const total = ready ? ready.cash.usdc + predictValue + perpsEquity : null;
  const openCount = (ready?.perps.length ?? 0) + (ready?.predict.length ?? 0);

  return (
    <div className={styles.layout}>
      <ProfileCard wallet={wallet} />

      <div className={styles.main}>
        <section className={styles.summary} aria-label="Summary">
          <div className={styles.totalBox}>
            <span>Total value</span>
            <b className="num">{total == null ? "--" : usd(total)}</b>
            <i>{ready ? `USDC and open positions · updated ${new Date(ready.observedAt).toLocaleTimeString()}` : data && "error" in data ? data.error : "Reading Solana…"}</i>
          </div>
          <dl className={styles.kpis}>
            <div>
              <dt>Cash</dt>
              <dd className="num">{ready ? usd(ready.cash.usdc) : "--"}</dd>
            </div>
            <div>
              <dt>In positions</dt>
              <dd className="num">{ready ? usd(predictValue + perpsEquity) : "--"}</dd>
            </div>
            <div>
              <dt>Unrealised PnL</dt>
              <dd className="num" data-pnl={unrealised >= 0 ? "up" : "down"}>
                {ready ? signed(unrealised) : "--"}
              </dd>
            </div>
            <div>
              <dt>Realised perps PnL</dt>
              <dd className="num" data-pnl={realised == null ? undefined : realised >= 0 ? "up" : "down"}>
                {realised == null ? "--" : signed(realised)}
              </dd>
            </div>
            <div>
              <dt>SOL for fees</dt>
              <dd className="num">{ready ? ready.cash.sol.toFixed(4) : "--"}</dd>
            </div>
          </dl>
        </section>

        <section className={styles.block}>
          <div className={styles.tabs} role="tablist">
            {(
              [
                ["positions", `Positions${openCount ? ` (${openCount})` : ""}`],
                ["activity", "Activity"],
                ["fills", "Perps fills"],
              ] as const
            ).map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
                {label}
              </button>
            ))}
          </div>

          {tab === "positions" &&
            (!ready ? (
              <p className={styles.state}>Reading your positions…</p>
            ) : openCount === 0 ? (
              <p className={styles.state}>
                No open positions. <Link href="/markets">Find a market</Link> or <Link href="/perps/SOL">open a perp</Link>.
              </p>
            ) : (
              <div className={styles.table} role="table" aria-label="Open positions">
                <div role="row" className={styles.thead}>
                  {["Position", "Side", "Size", "Value", "PnL / price", ""].map((h) => (
                    <span role="columnheader" key={h}>
                      {h}
                    </span>
                  ))}
                </div>
                {ready.perps.map((p) => (
                  <div role="row" className={styles.row} key={`${p.asset}-${p.side}`}>
                    <span role="cell">
                      <b>{p.asset}-PERP</b>
                      <i>Perps · liq ≈ {usd(p.liquidationEstimate)}</i>
                    </span>
                    <span role="cell" data-side={p.side === "long" ? "yes" : "no"}>
                      {p.side === "long" ? "Long" : "Short"} {p.leverage.toFixed(1)}×
                    </span>
                    <span role="cell" className="num">{usd(p.sizeUsd)}</span>
                    <span role="cell" className="num">{usd(p.collateralUsd + p.pnlUsd)}</span>
                    <span role="cell" className="num" data-pnl={p.pnlUsd >= 0 ? "up" : "down"}>
                      {signed(p.pnlUsd)}
                    </span>
                    <span role="cell">
                      <Link href={`/perps/${p.asset}`} className={styles.go}>
                        Manage
                      </Link>
                    </span>
                  </div>
                ))}
                {ready.predict.map((p) => (
                  <div role="row" className={styles.row} key={`${p.market}-${p.side}`}>
                    <span role="cell">
                      <b>{p.name}</b>
                      <i>Prediction · {p.status}</i>
                    </span>
                    <span role="cell" data-side={p.side}>
                      {p.side.toUpperCase()}
                    </span>
                    <span role="cell" className="num">{p.shares.toFixed(2)} sh</span>
                    <span role="cell" className="num">{p.value != null ? usd(p.value) : "--"}</span>
                    <span role="cell" className="num">{p.price != null ? `${Math.round(p.price * 100)}¢` : "--"}</span>
                    <span role="cell">
                      {p.status === "Resolved" && (p.value ?? 0) > 0 ? (
                        <Link href={`/markets/predict/${p.market}`} className={styles.go} data-claim>
                          Claim {usd(p.value ?? 0)}
                        </Link>
                      ) : (
                        <Link href={`/markets/predict/${p.market}`} className={styles.go}>
                          {p.status === "Resolved" ? "Settled" : "Open"}
                        </Link>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            ))}

          {tab === "activity" &&
            (!journal ? (
              <p className={styles.state}>Loading your activity…</p>
            ) : !journal.journal ? (
              <p className={styles.state}>Activity appears once Velora&apos;s database is connected. Every trade is always on Solscan.</p>
            ) : journal.trades.length === 0 ? (
              <p className={styles.state}>Nothing yet. Your trades on Velora show up here.</p>
            ) : (
              <div className={styles.table} role="table" aria-label="Activity">
                <div role="row" className={styles.thead}>
                  {["When", "Desk", "Action", "Amount", "Status", ""].map((h) => (
                    <span role="columnheader" key={h}>
                      {h}
                    </span>
                  ))}
                </div>
                {journal.trades.map((t, i) => (
                  <div role="row" className={styles.row} key={`${t.signature ?? "none"}-${i}`}>
                    <span role="cell" className={styles.muted}>
                      {when(t.created_at)}
                    </span>
                    <span role="cell">{deskLabel[t.desk] ?? t.desk}</span>
                    <span role="cell">{t.side.replace(":", " ").replace(/\b\w/g, (c) => c.toUpperCase())}</span>
                    <span role="cell" className="num">{t.amount_raw !== "0" ? usd(Number(t.amount_raw) / 1e6) : "--"}</span>
                    <span role="cell" data-status={t.status}>
                      {t.status}
                    </span>
                    <span role="cell">
                      {t.signature && (
                        <a href={solscan(t.signature)} target="_blank" rel="noreferrer" className={styles.go}>
                          Tx ↗
                        </a>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            ))}

          {tab === "fills" &&
            (!fills ? (
              <p className={styles.state}>Loading fills from Jupiter…</p>
            ) : fills.length === 0 ? (
              <p className={styles.state}>No filled perps trades on this wallet yet.</p>
            ) : (
              <div className={styles.table} role="table" aria-label="Perps fills">
                <div role="row" className={styles.thead}>
                  {["When", "Market", "Action", "Price", "Size", "PnL"].map((h) => (
                    <span role="columnheader" key={h}>
                      {h}
                    </span>
                  ))}
                </div>
                {fills.map((f) => (
                  <div role="row" className={styles.row} key={`${f.signature}-${f.action}`}>
                    <span role="cell" className={styles.muted}>
                      <a href={solscan(f.signature)} target="_blank" rel="noreferrer">
                        {when(f.at)}
                      </a>
                    </span>
                    <span role="cell" data-side={f.side === "long" ? "yes" : "no"}>
                      {f.market} {f.side === "long" ? "Long" : "Short"}
                    </span>
                    <span role="cell">{f.action === "Increase" ? "Open" : f.action === "Decrease" ? "Close" : f.action}</span>
                    <span role="cell" className="num">{usd(f.price)}</span>
                    <span role="cell" className="num">{usd(f.sizeUsd)}</span>
                    <span role="cell" className="num" data-pnl={f.pnlUsd == null ? undefined : f.pnlUsd >= 0 ? "up" : "down"}>
                      {f.pnlUsd == null ? "--" : signed(f.pnlUsd)}
                    </span>
                  </div>
                ))}
              </div>
            ))}
        </section>
        {ready && ready.notes.length > 0 && <p className={styles.state}>{ready.notes.join(" ")}</p>}
      </div>
    </div>
  );
}

function Signed() {
  const { ready, authenticated, getAccessToken } = usePrivy();
  const { wallets } = useWallets();
  if (!ready) return <p className={styles.state}>Loading…</p>;
  if (!authenticated)
    return (
      <div className={styles.gate}>
        <p>Sign in to see your balances, open positions, profit and loss, and every trade you&apos;ve made on Velora.</p>
        <ul className={styles.preview}>
          {[
            ["Balances", "USDC and SOL in your own Solana wallet, ready to trade."],
            ["Positions", "Every YES, NO and perp you hold, with live value and profit or loss."],
            ["Claims", "Resolved markets you won, with a one-click claim."],
            ["History", "Each trade with its price, size and on-chain receipt."],
          ].map(([title, text]) => (
            <li key={title}>
              <b>{title}</b>
              <span>{text}</span>
            </li>
          ))}
        </ul>
        <div className={styles.gateActions}>
          <SignInButton className={styles.signIn} label="Sign in" />
          <Link href="/markets" className={styles.browse}>
            Browse markets
          </Link>
        </div>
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
