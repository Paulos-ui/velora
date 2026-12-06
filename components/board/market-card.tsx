"use client";

import Link from "next/link";
import { useState } from "react";
import { categoryLabel, type BoardRow } from "@/lib/board/types";
import { cents, departs, marketHref } from "@/lib/board/format";
import { MarketArt } from "./market-art";
import styles from "./gallery.module.css";

/** The market's picture when it has one; Velora's generated poster otherwise or if it fails to load. */
export function MarketPicture({ row, className }: { row: BoardRow; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (row.image && !failed)
    // eslint-disable-next-line @next/next/no-img-element -- admin-supplied market images, sizes unknown
    return <img src={row.image} alt="" className={className} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
  return <MarketArt row={row} className={className} />;
}

/** Small provenance chip: who made the market and where it settles. */
export function sourceLabel(row: BoardRow) {
  if (row.venue === "dflow") return "Kalshi";
  return row.byVelora ? "By Velora" : "On-chain";
}

/**
 * A picture card in three bands: the market's picture, then the question with its chance chip and a
 * two-line description, then YES / NO (each opens the ticket with that side ready) beside the close date.
 */
export function MarketCard({ row, now }: { row: BoardRow; now: number }) {
  const yes = row.yes ?? null;
  const chance = yes == null ? null : Math.round(yes * 100);
  const href = marketHref(row);
  const close = row.closesAt ? new Date(row.closesAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "Open";
  const blurb = row.description || row.resolutionSource || `${categoryLabel[row.category]} market on Solana. Every share pays $1 USDC if it wins.`;
  return (
    <li className={styles.card} data-own={row.byVelora || undefined}>
      <span className={styles.media}>
        <MarketPicture row={row} className={styles.img} />
        <span className={`${styles.departs} num`}>{departs(row.closesAt, now)}</span>
      </span>
      <span className={styles.body}>
        <span className={styles.head}>
          <Link href={href} className={styles.title}>
            {row.label ? `${row.eventTitle} · ${row.label}` : row.eventTitle}
          </Link>
          <span className={styles.chip}>{categoryLabel[row.category]}</span>
        </span>
        <span className={styles.blurb}>{blurb}</span>
        <span className={styles.foot}>
          <span className={styles.sides}>
            <Link href={`${href}?side=yes`} className={styles.buy} data-side="yes" aria-label={`Buy YES at ${cents(row.yes)}: ${row.eventTitle}`}>
              Yes <b className="num">{cents(row.yes)}</b>
            </Link>
            <Link href={`${href}?side=no`} className={styles.buy} data-side="no" aria-label={`Buy NO at ${cents(row.no)}: ${row.eventTitle}`}>
              No <b className="num">{cents(row.no)}</b>
            </Link>
          </span>
          <span className={styles.stat}>
            <i>Chance · closes {close}</i>
            <b className="num" data-tone={chance != null && chance < 50 ? "no" : "yes"}>
              {chance != null ? `${chance}%` : "--"}
            </b>
          </span>
        </span>
      </span>
    </li>
  );
}
