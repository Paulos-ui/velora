"use client";

import { useCallback, useEffect, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { useWallets } from "@privy-io/react-auth/solana";
import type { BoardRow } from "@/lib/board/types";
import { venueLabel } from "@/lib/board/types";
import { FairPriceCheck } from "./fair-price";
import { FlowNote } from "./flow-note";
import { PredictTicket, type Holdings, type Mode } from "./predict-ticket";
import { TradeAction } from "./trade-action";
import { useSignedFlow } from "./use-signed-flow";
import styles from "./ticket.module.css";

type Position = { resolved: boolean; winner: "yes" | "no" | null; yesRaw: string; noRaw: string; claimableRaw: string };
const configured = Boolean(process.env.NEXT_PUBLIC_PRIVY_APP_ID);
const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** Reads the signed-in wallet's shares in this market from Solana. */
function usePosition(market: string, enabled: boolean) {
  const { wallets } = useWallets();
  const wallet = wallets[0]?.address ?? null;
  const [position, setPosition] = useState<Position | null>(null);
  const load = useCallback(async () => {
    if (!wallet || !enabled) return;
    const body = await fetch(`/api/predict/position?market=${market}&wallet=${wallet}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (body && "yesRaw" in body) setPosition(body);
  }, [market, wallet, enabled]);
  useEffect(() => {
    load();
  }, [load]);
  return { position, reload: load, wallet };
}

function ClaimButton({ market, amount, onDone }: { market: string; amount: number; onDone: () => void }) {
  const flow = useSignedFlow();
  useEffect(() => {
    if (flow.stage.name === "done") onDone();
  }, [flow.stage.name, onDone]);
  const claim = () =>
    flow.run({
      orderUrl: "/api/predict/claim",
      order: { market },
      confirmUrl: "/api/predict/confirm",
      confirm: (built) => ({ outputMint: built.outputMint }),
    });
  return (
    <div className={styles.flow}>
      <button type="button" className={styles.action} data-tone="claim" disabled={flow.busy || !flow.wallet || flow.stage.name === "done"} onClick={claim}>
        {flow.stage.name === "done" ? "Claimed" : flow.busy ? "Confirm in your wallet…" : amount > 0 ? `Claim ${money(amount)}` : "Clear losing shares"}
      </button>
      <FlowNote stage={flow.stage} wallet={flow.wallet?.address} done="Claimed. The USDC is in your wallet." />
    </div>
  );
}

function PositionCard({ row, position, onSell, onClaimed }: { row: BoardRow; position: Position; onSell: () => void; onClaimed: () => void }) {
  const yes = Number(position.yesRaw) / 1e6;
  const no = Number(position.noRaw) / 1e6;
  if (yes <= 0 && no <= 0) return null;
  const claimable = Number(position.claimableRaw) / 1e6;
  const value = position.resolved ? claimable : yes * (row.yes ?? 0) + no * (row.no ?? 0);
  return (
    <section className={styles.position} aria-label="Your position">
      <header>
        <span>Your position</span>
        <b className="num">{money(value)}</b>
      </header>
      <ul>
        {yes > 0 && (
          <li>
            <span data-side="yes">Yes</span>
            <span className="num">{yes.toFixed(2)} shares</span>
            <span className="num">{position.resolved ? (position.winner === "yes" ? money(yes) : "$0.00") : money(yes * (row.yes ?? 0))}</span>
          </li>
        )}
        {no > 0 && (
          <li>
            <span data-side="no">No</span>
            <span className="num">{no.toFixed(2)} shares</span>
            <span className="num">{position.resolved ? (position.winner === "no" ? money(no) : "$0.00") : money(no * (row.no ?? 0))}</span>
          </li>
        )}
      </ul>
      {position.resolved ? (
        <ClaimButton market={row.id} amount={claimable} onDone={onClaimed} />
      ) : row.tradable ? (
        <button type="button" className={styles.ghostBtn} onClick={onSell}>
          Sell shares
        </button>
      ) : (
        <p className={styles.note}>Trading has closed. Once Velora resolves this market, winning shares can be claimed here for $1 each.</p>
      )}
    </section>
  );
}

function LiveDesk({ row, initialSide, initialAmount }: { row: BoardRow; initialSide?: "yes" | "no"; initialAmount?: string }) {
  const { authenticated } = usePrivy();
  const { position, reload } = usePosition(row.id, authenticated);
  const [mode, setMode] = useState<Mode>("buy");
  const [ticketKey, setTicketKey] = useState(0);
  const holdings: Holdings = position ? { yes: Number(position.yesRaw) / 1e6, no: Number(position.noRaw) / 1e6 } : null;
  const refresh = useCallback(() => {
    window.setTimeout(reload, 1500);
  }, [reload]);

  return (
    <>
      {position && (
        <PositionCard
          row={row}
          position={position}
          onSell={() => {
            setMode("sell");
            setTicketKey((k) => k + 1);
          }}
          onClaimed={refresh}
        />
      )}
      <FairPriceCheck row={row} />
      {row.tradable ? (
        <PredictTicket key={ticketKey} row={row} initialSide={initialSide} initialAmount={mode === "sell" ? "" : initialAmount} mode={mode} onMode={setMode} holdings={holdings}>
          {(state) => <TradeAction row={row} state={state} onDone={refresh} />}
        </PredictTicket>
      ) : (
        <ClosedNote row={row} />
      )}
    </>
  );
}

function ClosedNote({ row }: { row: BoardRow }) {
  const resolved = row.status === "Resolved";
  return (
    <div className={styles.ticket}>
      <p className={styles.question}>{resolved ? `Resolved: ${row.winner === "yes" ? "Yes" : row.winner === "no" ? "No" : "--"}` : "Trading closed"}</p>
      <p className={styles.note}>
        {resolved
          ? "This market has been resolved on-chain. Holders of the winning side can claim $1 USDC per share above."
          : "This market has passed its close and is waiting for its result. Winning shares become claimable once it's resolved."}
      </p>
    </div>
  );
}

/**
 * The right-hand desk on a market page: your position (sell or claim) and the ticket.
 * PREDICT and Kalshi (via DFlow) trade here, signed by the user's wallet.
 */
export function MarketDesk({ row, initialSide, initialAmount }: { row: BoardRow; initialSide?: "yes" | "no"; initialAmount?: string }) {
  if (row.venue === "predict" && configured) return <LiveDesk row={row} initialSide={initialSide} initialAmount={initialAmount} />;
  if (row.tradable && (row.venue === "predict" || row.venue === "dflow"))
    return (
      <>
        <FairPriceCheck row={row} />
        <PredictTicket row={row} initialSide={initialSide} initialAmount={initialAmount}>
          {(state) => <TradeAction row={row} state={state} />}
        </PredictTicket>
      </>
    );
  if (row.venue === "predict")
    return (
      <>
        <FairPriceCheck row={row} />
        <ClosedNote row={row} />
      </>
    );
  return (
    <div className={styles.ticket}>
      <p className={styles.question}>Trade this on {venueLabel[row.venue]}</p>
      <p className={styles.note}>
        Velora reads this market&apos;s live price from {venueLabel[row.venue]} so you can compare it with the rest of the board. Orders for it are
        placed on {venueLabel[row.venue]} itself, under their terms and eligibility rules.
      </p>
      <a className={styles.action} href={row.url} target="_blank" rel="noreferrer" style={{ display: "grid", placeItems: "center" }}>
        Open on {venueLabel[row.venue]} ↗
      </a>
    </div>
  );
}
