"use client";

import { FlapText } from "./flap";
import { cents, departs, compactVolume } from "@/lib/board/format";
import { categoryLabel, type BoardRow as Row } from "@/lib/board/types";
import styles from "./board.module.css";

/** The market's category, e.g. Crypto or Sports. */
export function CategoryBadge({ category }: { category: Row["category"] }) {
  return (
    <span className={styles.badge} data-category={category}>
      {categoryLabel[category]}
    </span>
  );
}

export function BoardRowView({
  row,
  index,
  now,
  onOpen,
}: {
  row: Row;
  index: number;
  now: number;
  onOpen?: (row: Row) => void;
}) {
  const delay = index * 40;
  const question = row.label ? `${row.eventTitle} · ${row.label}` : row.eventTitle;
  const volume = compactVolume(row.volume);
  return (
    <li className={styles.row}>
      <button
        type="button"
        className={styles.rowButton}
        onClick={() => onOpen?.(row)}
        aria-label={`${question}. ${categoryLabel[row.category]}. Yes ${cents(row.yes)}, No ${cents(row.no)}. Closes ${departs(row.closesAt, now)}.${row.tradable ? " Tradable on Velora." : " View only."}`}
      >
        <span className={styles.venueCell}>
          <CategoryBadge category={row.category} />
        </span>
        <span className={styles.question}>
          <span className={styles.eventTitle}>{row.eventTitle}</span>
          {row.label && <span className={styles.label}>{row.label}</span>}
          {volume && <span className={`${styles.meta} num`}>{volume} vol</span>}
        </span>
        <span className={`${styles.price} ${styles.yes}`}>
          <span className={styles.side}>YES</span>
          <FlapText value={cents(row.yes)} width={4} tone="yes" delay={delay} />
        </span>
        <span className={`${styles.price} ${styles.no}`}>
          <span className={styles.side}>NO</span>
          <FlapText value={cents(row.no)} width={4} tone="no" delay={delay + 60} />
        </span>
        <span className={styles.departs}>
          <FlapText value={departs(row.closesAt, now)} width={7} delay={delay + 120} />
        </span>
      </button>
    </li>
  );
}
