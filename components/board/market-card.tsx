"use client";

import { useState } from "react";
import type { BoardRow } from "@/lib/board/types";
import { cents, compactVolume, departs } from "@/lib/board/format";
import { CategoryBadge } from "./board-row";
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

export function MarketCard({ row, now, onOpen }: { row: BoardRow; now: number; onOpen: (row: BoardRow) => void }) {
  const yes = row.yes ?? null;
  const volume = compactVolume(row.volume);
  return (
    <li>
      <button type="button" className={styles.card} onClick={() => onOpen(row)} aria-label={`${row.eventTitle}${row.label ? `, ${row.label}` : ""}. Yes ${cents(row.yes)}.`}>
        <span className={styles.media}>
          <MarketPicture row={row} className={styles.img} />
          <span className={styles.badge}>
            <CategoryBadge category={row.category} />
          </span>
          <span className={`${styles.departs} num`}>{departs(row.closesAt, now)}</span>
        </span>
        <span className={styles.body}>
          <span className={styles.title}>{row.eventTitle}</span>
          {row.label && <span className={styles.label}>{row.label}</span>}
          <span className={styles.odds}>
            <span className={styles.yes}>
              <i>Yes</i>
              <b className="num">{cents(row.yes)}</b>
            </span>
            <span className={styles.meter} aria-hidden="true">
              <span style={{ width: `${(yes ?? 0.5) * 100}%` }} />
            </span>
            <span className={styles.no}>
              <i>No</i>
              <b className="num">{cents(row.no)}</b>
            </span>
          </span>
          <span className={styles.meta}>
            <span>{row.category}</span>
            {volume && <span className="num">{volume} vol</span>}
          </span>
        </span>
      </button>
    </li>
  );
}
