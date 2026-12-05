"use client";

import Link from "next/link";
import { useState } from "react";
import { categoryLabel, type BoardRow } from "@/lib/board/types";
import { cents, compactVolume, departs, marketHref } from "@/lib/board/format";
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
 * A picture card: the image carries the countdown, the source and the market's chance;
 * the body carries the question and one-tap YES / NO that open the ticket with that side ready.
 */
export function MarketCard({ row, now }: { row: BoardRow; now: number }) {
  const yes = row.yes ?? null;
  const chance = yes == null ? null : Math.round(yes * 100);
  const volume = compactVolume(row.volume);
  const href = marketHref(row);
  const close = row.closesAt ? new Date(row.closesAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "Open";
  return (
    <li className={styles.card} data-own={row.byVelora || undefined}>
      <span className={styles.media}>
        <MarketPicture row={row} className={styles.img} />
        <span className={styles.shade} aria-hidden="true" />
        <span className={styles.source} data-venue={row.venue}>
          {sourceLabel(row)}
        </span>
        <span className={`${styles.departs} num`}>{departs(row.closesAt, now)}</span>
        {chance != null && (
          <span className={styles.chance}>
            <b className="num">{chance}%</b>
            <i>chance</i>
          </span>
        )}
      </span>
      <span className={styles.body}>
        <span className={styles.kicker}>
          {categoryLabel[row.category]}
          {row.label && <em> · {row.label}</em>}
        </span>
        <Link href={href} className={styles.title}>
          {row.eventTitle}
        </Link>
        <span className={styles.meter} aria-hidden="true">
          <span style={{ width: `${(yes ?? 0.5) * 100}%` }} />
        </span>
        <span className={styles.sides}>
          <Link href={`${href}?side=yes`} className={styles.buy} data-side="yes" aria-label={`Buy YES at ${cents(row.yes)}: ${row.eventTitle}`}>
            Yes <b className="num">{cents(row.yes)}</b>
          </Link>
          <Link href={`${href}?side=no`} className={styles.buy} data-side="no" aria-label={`Buy NO at ${cents(row.no)}: ${row.eventTitle}`}>
            No <b className="num">{cents(row.no)}</b>
          </Link>
        </span>
        <span className={styles.meta}>
          <span className="num">{volume ? `${volume} traded` : "New market"}</span>
          <span className="num">Closes {close}</span>
        </span>
      </span>
    </li>
  );
}
