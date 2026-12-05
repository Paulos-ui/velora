"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { MarketPicture, sourceLabel } from "@/components/board/market-card";
import { useLandingBoard } from "@/components/landing/board-context";
import { appUrl } from "@/lib/app-url";
import { cents, marketHref } from "@/lib/board/format";
import { categoryLabel, type BoardRow } from "@/lib/board/types";
import styles from "./home.module.css";

/** Markets with real pictures first, one per event and per picture, most traded first. */
export function railMarkets(rows: BoardRow[]) {
  const seen = new Set<string>();
  const pictures = new Set<string>();
  return rows
    .filter((r) => r.yes != null)
    .sort(
      (a, b) =>
        Number(Boolean(b.byVelora)) - Number(Boolean(a.byVelora)) ||
        Number(Boolean(b.image)) - Number(Boolean(a.image)) ||
        (b.volume?.amount ?? 0) - (a.volume?.amount ?? 0),
    )
    .filter((r) => (seen.has(r.eventId) ? false : (seen.add(r.eventId), true)))
    .filter((r) => !r.image || (pictures.has(r.image) ? false : (pictures.add(r.image), true)))
    .slice(0, 14);
}

function RailCard({ row, hidden }: { row: BoardRow; hidden?: boolean }) {
  const yes = row.yes ?? 0;
  return (
    <Link href={marketHref(row)} className={styles.card} tabIndex={hidden ? -1 : undefined}>
      <span className={styles.cardMedia}>
        <MarketPicture row={row} className={styles.cardImg} />
      </span>
      <span className={styles.cardBody}>
        <span className={styles.cardVenue}>
          {categoryLabel[row.category]} · {sourceLabel(row)}
        </span>
        <span className={styles.cardTitle}>{row.label ? `${row.eventTitle} · ${row.label}` : row.eventTitle}</span>
        <span className={styles.cardOdds}>
          <b>YES {cents(row.yes)}</b>
          <span className={styles.meter} aria-hidden="true">
            <i style={{ width: `${Math.round(yes * 100)}%` }} />
          </span>
        </span>
      </span>
    </Link>
  );
}

export function Hero() {
  const { rows, board, error } = useLandingBoard();
  const markets = useMemo(() => railMarkets(rows), [rows]);
  const [paused, setPaused] = useState(false);

  return (
    <>
      <section className={styles.hero} aria-labelledby="hero-title">
        <p className={`${styles.badge} ${styles.rise}`}>
          <span className={styles.badgeDot} aria-hidden="true" />
          Live on <b>Solana mainnet</b>
        </p>
        <h1 id="hero-title" className={`${styles.title} ${styles.rise}`}>
          Trade what happens next
        </h1>
        <p className={`${styles.sub} ${styles.rise}`}>
          Prediction markets from Kalshi and Velora&apos;s own, plus Jupiter perps and price floors, all settled on
          Solana. One sign-in, straight to your own wallet.
        </p>
        <div className={`${styles.actions} ${styles.rise}`}>
          <a href={appUrl()} className={styles.cta}>
            Launch app <span aria-hidden="true">›</span>
          </a>
          <a href="#how" className={styles.ghost}>
            How it works
          </a>
        </div>
      </section>

      <section className={styles.rail} aria-label="Markets on Velora right now" data-paused={paused || undefined}>
        {markets.length ? (
          <>
            <div className={styles.railViewport}>
              {/* Two copies of one group make the loop seamless; the copy is hidden from assistive tech. */}
              <div className={styles.track} style={{ "--rail-duration": `${markets.length * 8}s` } as React.CSSProperties}>
                <div className={styles.group}>
                  {markets.map((r) => (
                    <RailCard key={`${r.venue}:${r.id}`} row={r} />
                  ))}
                </div>
                <div className={styles.group} aria-hidden="true">
                  {markets.map((r) => (
                    <RailCard key={`copy:${r.venue}:${r.id}`} row={r} hidden />
                  ))}
                </div>
              </div>
            </div>
            <div className={styles.railFoot}>
              <button type="button" className={styles.pause} aria-pressed={paused} onClick={() => setPaused((p) => !p)}>
                {paused ? "Play" : "Pause"} the market rail
              </button>
            </div>
          </>
        ) : (
          <p className={styles.state} style={{ textAlign: "center" }}>
            {error ? "Markets can't be reached right now." : board ? "The first Velora markets open soon." : "Loading markets…"}
          </p>
        )}
      </section>
    </>
  );
}
