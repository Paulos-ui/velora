"use client";

import { useEffect, useState } from "react";
import { PredictTicket } from "@/components/trade/predict-ticket";
import { TradeAction } from "@/components/trade/trade-action";
import { cents, departs } from "@/lib/board/format";
import type { BoardRow } from "@/lib/board/types";
import styles from "./floors.module.css";

type Floor = {
  id: string;
  name: string;
  asset: "SOL" | "ETH" | "BTC";
  kind: "floor" | "ceiling";
  movePct: number;
  startAt: string;
  endAt: string;
  status: string;
  livePrice: number | null;
  reference: number | null;
  strike: number | null;
  fair: number | null;
  edge: number | null;
  evidence: { price: number; at: string; conditionMet: boolean } | null;
  onChainWinner: "yes" | "no" | null;
};
type Payload = { floors: Floor[]; sigma: Record<string, number | null>; observedAt: string };

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n >= 1000 ? 0 : 2 });

/** A PREDICT floor as a board row, so the standard ticket and signing flow can trade it. */
const asRow = (f: Floor): BoardRow => ({
  venue: "predict",
  id: f.id,
  eventId: f.id,
  eventTitle: f.name,
  label: null,
  category: "crypto",
  yes: f.livePrice,
  no: f.livePrice != null ? 1 - f.livePrice : null,
  volume: null,
  closesAt: f.endAt,
  tradable: true,
  url: "https://predict.markets",
  image: null,
});

function edgeLabel(edge: number) {
  const c = Math.round(Math.abs(edge) * 100);
  if (c < 2) return "In line with CoinGecko fair value";
  return edge > 0 ? `${c}¢ above CoinGecko fair value` : `${c}¢ below CoinGecko fair value`;
}

function OpenFloor({ f, active, onPick }: { f: Floor; active: boolean; onPick: () => void }) {
  return (
    <button type="button" className={styles.card} data-kind={f.kind} aria-pressed={active} onClick={onPick}>
      <span className={styles.cardTop}>
        <span className={styles.kind}>{f.kind === "floor" ? "Floor ↓" : "Ceiling ↑"}</span>
        <span className="num">Departs {departs(f.endAt)}</span>
      </span>
      <span className={styles.cardName}>{f.name}</span>
      <span className={styles.strike}>
        <span>
          Strike <b className="num">{f.strike ? usd(f.strike) : "--"}</b>
        </span>
        <span>
          from <span className="num">{f.reference ? usd(f.reference) : "--"}</span> at open
        </span>
      </span>
      <span className={styles.compare}>
        <span>
          <i>Market</i>
          <b className="num">{cents(f.livePrice)}</b>
        </span>
        <span>
          <i>Fair</i>
          <b className="num">{f.fair != null ? cents(f.fair) : "--"}</b>
        </span>
      </span>
      {f.edge != null && <span className={styles.edge} data-rich={f.edge > 0.02 || undefined}>{edgeLabel(f.edge)}</span>}
    </button>
  );
}

function Receipt({ f }: { f: Floor }) {
  const agree = f.evidence && f.onChainWinner ? (f.evidence.conditionMet ? "yes" : "no") === f.onChainWinner : null;
  return (
    <li className={styles.receipt}>
      <p className={styles.receiptName}>{f.name}</p>
      <dl>
        <div>
          <dt>Strike</dt>
          <dd className="num">{f.strike ? usd(f.strike) : "--"}</dd>
        </div>
        <div>
          <dt>CoinGecko at expiry</dt>
          <dd className="num">{f.evidence ? usd(f.evidence.price) : "Not available"}</dd>
        </div>
        <div>
          <dt>Condition</dt>
          <dd>{f.evidence ? (f.evidence.conditionMet ? "Met → YES" : "Not met → NO") : "--"}</dd>
        </div>
        <div>
          <dt>On-chain result</dt>
          <dd>{f.onChainWinner ? f.onChainWinner.toUpperCase() : f.status}</dd>
        </div>
      </dl>
      {agree != null && (
        <p className={styles.verdict} data-agree={agree}>
          {agree ? "CoinGecko evidence agrees with the on-chain result" : "CoinGecko evidence disagrees with the on-chain result"}
        </p>
      )}
    </li>
  );
}

export function FloorsDesk() {
  const [data, setData] = useState<Payload | { error: string } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const load = () =>
      fetch("/api/floors", { cache: "no-store" })
        .then((r) => r.json())
        .then((b) => live && setData(b.floors ? b : { error: b.error ?? "Unavailable" }))
        .catch(() => live && setData({ error: "Floors are unavailable right now." }));
    load();
    const timer = window.setInterval(load, 30_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

  const floors = data && "floors" in data ? data.floors : [];
  const open = floors.filter((f) => f.status === "Open" && f.livePrice != null);
  const settled = floors.filter((f) => f.status !== "Open");
  const chosen = open.find((f) => f.id === picked) ?? open[0] ?? null;

  return (
    <main id="main" className={styles.page}>
      <header className={styles.head}>
        <p className={styles.kicker}>Floors · protection you can buy in USDC</p>
        <h1 className={styles.title}>Put a floor under it.</h1>
        <p className={styles.lead}>
          A floor pays <b>$1 a share</b> if the asset closes below the line. Buy it while you hold, and a bad week has a known worst case. Every live
          PREDICT threshold market is shown against a fair price from CoinGecko volatility, so you can see when protection is cheap.
        </p>
      </header>

      {!data ? (
        <p className={styles.state}>Reading PREDICT markets and CoinGecko history…</p>
      ) : "error" in data ? (
        <p className={styles.state}>{data.error}</p>
      ) : (
        <>
          <section className={styles.desk} aria-label="Live floors">
            <div className={styles.cards}>
              {open.length ? (
                open.map((f) => <OpenFloor key={f.id} f={f} active={chosen?.id === f.id} onPick={() => setPicked(f.id)} />)
              ) : (
                <p className={styles.state}>No floor is open on PREDICT right now. New threshold markets open regularly; settled ones are below.</p>
              )}
            </div>
            {chosen && (
              <aside className={styles.ticket} aria-label="Buy protection">
                <PredictTicket key={chosen.id} row={asRow(chosen)} title={asRow(chosen).eventTitle}>
                  {(state) => <TradeAction row={asRow(chosen)} state={state} />}
                </PredictTicket>
              </aside>
            )}
          </section>

          <section className={styles.method} aria-labelledby="method-title">
            <h2 id="method-title">How fair value is set</h2>
            <p>
              Fair = N(−d₂), d₂ = (ln(S/K) − σ²T/2) / σ√T. S is CoinGecko spot, K the strike, T time to expiry, σ the 30-day realised volatility from
              CoinGecko daily closes
              {Object.entries(data.sigma)
                .filter(([, v]) => v != null)
                .map(([a, v]) => ` · ${a} ${((v as number) * 100).toFixed(0)}%`)
                .join("")}
              . A ceiling is the complement. The strike is Velora&apos;s reading of the market name against CoinGecko&apos;s price at open; PREDICT&apos;s
              market authority resolves each market.
            </p>
          </section>

          {settled.length > 0 && (
            <section className={styles.receipts} aria-labelledby="receipts-title">
              <h2 id="receipts-title">Settlement receipts</h2>
              <ul>
                {settled.map((f) => (
                  <Receipt key={f.id} f={f} />
                ))}
              </ul>
            </section>
          )}
          <p className={styles.attribution}>
            Price data provided by{" "}
            <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">
              CoinGecko
            </a>
            . Markets: PREDICT pm-AMM on Solana mainnet (unaudited; resolved by its market authority). Not financial advice.
          </p>
        </>
      )}
    </main>
  );
}
