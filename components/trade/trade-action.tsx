"use client";

import { useEffect, useRef, useState } from "react";
import bs58 from "bs58";
import { useSignMessage } from "@privy-io/react-auth/solana";
import { SignInButton } from "@/components/auth/sign-in-button";
import type { BoardRow } from "@/lib/board/types";
import type { TicketState } from "./predict-ticket";
import { FlowNote } from "./flow-note";
import { useSignedFlow } from "./use-signed-flow";
import styles from "./ticket.module.css";

const configured = Boolean(process.env.NEXT_PUBLIC_PRIVY_APP_ID);

type Proof = "checking" | "verified" | "unverified" | "unknown";

/** Kalshi outcome tokens can only be bought by wallets DFlow Proof has verified. */
function useProof(wallet: string | undefined, enabled: boolean) {
  const [proof, setProof] = useState<Proof>("checking");
  useEffect(() => {
    if (!enabled || !wallet) return;
    let live = true;
    fetch(`/api/dflow/proof?wallet=${wallet}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((b: { verified: boolean }) => live && setProof(b.verified ? "verified" : "unverified"))
      .catch(() => live && setProof("unknown"));
    return () => {
      live = false;
    };
  }, [wallet, enabled]);
  return proof;
}

function LiveTradeAction({ row, state, onDone }: { row: BoardRow; state: TicketState; onDone?: () => void }) {
  const flow = useSignedFlow();
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (flow.stage.name === "done") done.current?.();
  }, [flow.stage.name]);
  const { signMessage } = useSignMessage();
  const kalshi = row.venue === "dflow";
  const proof = useProof(flow.wallet?.address, kalshi && flow.authenticated);
  const [proofError, setProofError] = useState<string | null>(null);
  if (!flow.ready || !flow.authenticated) return <SignInButton className={styles.action} label="Sign in to trade" />;

  // Hands the user to DFlow Proof with a fresh ownership signature; they come back to this market.
  const verify = async () => {
    if (!flow.wallet) return;
    setProofError(null);
    try {
      const timestamp = Date.now();
      const { signature } = await signMessage({
        message: new TextEncoder().encode(`Proof KYC verification: ${timestamp}`),
        wallet: flow.wallet,
      });
      const link = new URL("https://dflow.net/proof");
      link.search = new URLSearchParams({
        wallet: flow.wallet.address,
        signature: bs58.encode(signature),
        timestamp: String(timestamp),
        redirect_uri: window.location.href,
      }).toString();
      window.location.assign(link.href);
    } catch {
      setProofError("You cancelled the signature. Verification didn't start.");
    }
  };

  if (kalshi && proof === "unverified")
    return (
      <div className={styles.flow}>
        <button type="button" className={styles.action} onClick={verify} disabled={!flow.wallet}>
          Verify once to trade Kalshi
        </button>
        <p className={styles.note} role={proofError ? "alert" : undefined}>
          {proofError ??
            "Kalshi markets settle through DFlow, which asks each wallet to verify identity once with DFlow Proof. It takes a few minutes and you come straight back here."}
        </p>
      </div>
    );

  const disabled = flow.busy || !flow.wallet || !state.quote || state.blocked || state.amount <= 0 || (kalshi && proof === "checking");

  const buy = () =>
    kalshi
      ? flow.run({
          orderUrl: "/api/dflow/order",
          order: { market: row.id, side: state.side, amount: state.amount.toFixed(6) },
          confirmUrl: "/api/dflow/confirm",
          confirm: (built) => ({
            outputMint: built.outputMint,
            executionMode: built.executionMode,
            lastValidBlockHeight: built.lastValidBlockHeight ?? null,
          }),
        })
      : flow.run({
          orderUrl: "/api/predict/order",
          order: { market: row.id, side: state.side, action: state.mode, amount: state.amount.toFixed(6) },
          confirmUrl: "/api/predict/confirm",
          confirm: (built) => ({ outputMint: built.outputMint }),
        });

  const label = {
    idle: state.mode === "sell" ? `Sell ${state.amount || 0} ${state.side === "yes" ? "Yes" : "No"}` : `Buy ${state.side === "yes" ? "Yes" : "No"} · $${state.amount || 0}`,
    preparing: kalshi ? "Getting your order from DFlow…" : "Building & simulating…",
    signing: "Approve in your wallet…",
    confirming: kalshi ? "Filling on Solana…" : "Confirming on mainnet…",
    done: state.mode === "sell" ? "Sell more" : "Buy again",
    failed: "Try again",
  }[flow.stage.name];

  const received = flow.stage.name === "done" ? Number(flow.stage.result.receivedRaw ?? 0) / 1e6 : 0;
  return (
    <div className={styles.flow}>
      <button type="button" className={styles.action} disabled={disabled} aria-busy={flow.busy} onClick={buy}>
        {flow.wallet ? (kalshi && proof === "checking" ? "Checking your wallet…" : label) : "Creating your wallet…"}
      </button>
      <FlowNote
        stage={flow.stage}
        wallet={flow.wallet?.address}
        done={
          kalshi && flow.stage.name === "done" && flow.stage.result.executionMode === "async"
            ? `Filled. You now hold ${received.toFixed(2)} ${state.side.toUpperCase()} shares.`
            : state.mode === "sell"
              ? `Sold. $${received.toFixed(2)} USDC is back in your wallet.`
              : `Filled: ${received.toFixed(2)} ${state.side.toUpperCase()} shares.`
        }
      />
    </div>
  );
}

/** The ticket's action: sign in, then build → sign in your wallet → confirm on mainnet. */
export function TradeAction({ row, state, onDone }: { row: BoardRow; state: TicketState; onDone?: () => void }) {
  if (!configured) return <SignInButton className={styles.action} label="Sign in to trade" />;
  return <LiveTradeAction row={row} state={state} onDone={onDone} />;
}
