"use client";

import type { BoardRow } from "@/lib/board/types";
import { venueLabel } from "@/lib/board/types";
import { PredictTicket } from "./predict-ticket";
import { TradeAction } from "./trade-action";
import styles from "./ticket.module.css";

/**
 * The right-hand desk on a market page. PREDICT and Kalshi (via DFlow) trade here, signed by the user's wallet.
 * A market without tradable outcome tokens shows its price and links to the venue.
 */
export function MarketDesk({ row, initialSide, initialAmount }: { row: BoardRow; initialSide?: "yes" | "no"; initialAmount?: string }) {
  if (row.tradable && (row.venue === "predict" || row.venue === "dflow"))
    return (
      <PredictTicket row={row} initialSide={initialSide} initialAmount={initialAmount}>
        {(state) => <TradeAction row={row} state={state} />}
      </PredictTicket>
    );
  return (
    <div className={styles.ticket}>
      <p className={styles.question}>Trade this on {venueLabel[row.venue]}</p>
      <p className={styles.note}>
        Velora reads this market&apos;s live price from {venueLabel[row.venue]} so you can compare it with the rest of the board.
        Orders for it are placed on {venueLabel[row.venue]} itself, under their terms and eligibility rules.
      </p>
      <a className={styles.action} href={row.url} target="_blank" rel="noreferrer" style={{ display: "grid", placeItems: "center" }}>
        Open on {venueLabel[row.venue]} ↗
      </a>
    </div>
  );
}
