"use client";

import { solscan, type FlowStage } from "./use-signed-flow";
import styles from "./ticket.module.css";

const Tx = ({ sig, children }: { sig: string; children: React.ReactNode }) => (
  <a href={solscan(sig)} target="_blank" rel="noreferrer">
    {children}
  </a>
);

/** Live status line under a signing button, announced to screen readers. */
export function FlowNote({ stage, wallet, done }: { stage: FlowStage; wallet?: string; done: string }) {
  return (
    <p className={styles.note} role="status" aria-live="polite" data-stage={stage.name}>
      {stage.name === "done" ? (
        <>
          {done} <Tx sig={stage.signature}>View on Solscan ↗</Tx>
        </>
      ) : stage.name === "failed" ? (
        <>
          {stage.message} {stage.signature && <Tx sig={stage.signature}>Solscan ↗</Tx>}
        </>
      ) : stage.name === "confirming" ? (
        <Tx sig={stage.signature}>Submitted · watch on Solscan ↗</Tx>
      ) : (
        `You sign from ${wallet ? `${wallet.slice(0, 4)}…${wallet.slice(-4)}` : "your wallet"}. Velora never holds your keys.`
      )}
    </p>
  );
}
