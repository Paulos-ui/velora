"use client";

import { SignInButton } from "@/components/auth/sign-in-button";
import type { BoardRow } from "@/lib/board/types";
import type { TicketState } from "./predict-ticket";
import { FlowNote } from "./flow-note";
import { useSignedFlow } from "./use-signed-flow";
import styles from "./ticket.module.css";

const configured = Boolean(process.env.NEXT_PUBLIC_PRIVY_APP_ID);

function LiveTradeAction({ row, state }: { row: BoardRow; state: TicketState }) {
  const flow = useSignedFlow();
  if (!flow.ready || !flow.authenticated) return <SignInButton className={styles.action} label="Sign in to trade" />;
  const disabled = flow.busy || !flow.wallet || !state.quote || state.blocked || state.amount <= 0;

  const buy = () =>
    flow.run({
      orderUrl: "/api/predict/order",
      order: { market: row.id, side: state.side, action: "buy", amount: state.amount.toFixed(6) },
      confirmUrl: "/api/predict/confirm",
      confirm: (built) => ({ outputMint: built.outputMint }),
    });

  const label = {
    idle: `Buy ${state.side.toUpperCase()} · $${state.amount || 0}`,
    preparing: "Building & simulating…",
    signing: "Approve in your wallet…",
    confirming: "Confirming on mainnet…",
    done: "Buy again",
    failed: "Try again",
  }[flow.stage.name];

  const received = flow.stage.name === "done" ? Number(flow.stage.result.receivedRaw ?? 0) / 1e6 : 0;
  return (
    <div className={styles.flow}>
      <button type="button" className={styles.action} disabled={disabled} aria-busy={flow.busy} onClick={buy}>
        {flow.wallet ? label : "Creating your wallet…"}
      </button>
      <FlowNote stage={flow.stage} wallet={flow.wallet?.address} done={`Filled: ${received.toFixed(2)} ${state.side.toUpperCase()} shares.`} />
    </div>
  );
}

/** The ticket's action: sign in, then build → simulate → sign in your wallet → confirm on mainnet. */
export function TradeAction({ row, state }: { row: BoardRow; state: TicketState }) {
  if (!configured) return <SignInButton className={styles.action} label="Sign in to trade" />;
  return <LiveTradeAction row={row} state={state} />;
}
