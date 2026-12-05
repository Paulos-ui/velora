"use client";

import { useCallback, useState } from "react";
import bs58 from "bs58";
import { usePrivy } from "@privy-io/react-auth";
import { useSignAndSendTransaction, useWallets } from "@privy-io/react-auth/solana";

export type FlowStage =
  | { name: "idle" }
  | { name: "preparing" }
  | { name: "signing" }
  | { name: "confirming"; signature: string }
  | { name: "done"; signature: string; result: Record<string, unknown> }
  | { name: "failed"; message: string; signature?: string };

export const solscan = (sig: string) => `https://solscan.io/tx/${sig}`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function post<T>(url: string, token: string, payload: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? "Request failed.");
  return body as T;
}

type Built = { transaction: string } & Record<string, unknown>;
type Status = { status: "pending" | "confirmed" | "failed" } & Record<string, unknown>;

/**
 * One path for every trade: the server builds and simulates the transaction, the user's own wallet
 * signs and sends it, then the server confirms it on mainnet. Velora never holds a key.
 * Must render inside PrivyProvider.
 */
export function useSignedFlow() {
  const { ready, authenticated, getAccessToken } = usePrivy();
  const { wallets } = useWallets();
  const { signAndSendTransaction } = useSignAndSendTransaction();
  const [stage, setStage] = useState<FlowStage>({ name: "idle" });
  const wallet = wallets[0] ?? null;

  const run = useCallback(
    async (opts: {
      orderUrl: string;
      order: Record<string, unknown>;
      confirmUrl: string;
      confirm: (built: Built, signature: string) => Record<string, unknown>;
    }) => {
      if (!wallet) return;
      const idempotencyKey = crypto.randomUUID();
      let signature: string | undefined;
      try {
        setStage({ name: "preparing" });
        const token = await getAccessToken();
        if (!token) throw new Error("Your session expired. Sign in again.");
        const built = await post<Built>(opts.orderUrl, token, { ...opts.order, wallet: wallet.address, idempotencyKey });

        setStage({ name: "signing" });
        const transaction = Uint8Array.from(atob(built.transaction), (c) => c.charCodeAt(0));
        const sent = await signAndSendTransaction({ transaction, wallet, chain: "solana:mainnet" });
        signature = bs58.encode(sent.signature);

        setStage({ name: "confirming", signature });
        for (let attempt = 0; attempt < 30; attempt++) {
          const result = await post<Status>(opts.confirmUrl, token, {
            ...opts.confirm(built, signature),
            signature,
            wallet: wallet.address,
            idempotencyKey,
          });
          if (result.status === "confirmed") {
            setStage({ name: "done", signature, result: { ...built, ...result } });
            return;
          }
          if (result.status === "failed") throw new Error("The transaction landed but failed on-chain. Only the network fee was spent.");
          await wait(2000);
        }
        throw new Error("Still waiting for mainnet. Check the transaction on Solscan.");
      } catch (error) {
        const message = error instanceof Error ? error.message : "That didn't go through.";
        setStage({
          name: "failed",
          message: /reject|denied|cancel/i.test(message) ? "You cancelled the signature. Nothing was sent." : message,
          signature,
        });
      }
    },
    [wallet, getAccessToken, signAndSendTransaction],
  );

  const busy = stage.name === "preparing" || stage.name === "signing" || stage.name === "confirming";
  return { ready, authenticated, wallet, stage, busy, run, reset: () => setStage({ name: "idle" }) };
}
