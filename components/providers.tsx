"use client";

import { PrivyProvider } from "@privy-io/react-auth";
import { toSolanaWalletConnectors } from "@privy-io/react-auth/solana";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";
import { useMemo } from "react";
import { ProfileProvider, SetupChecklist } from "@/components/account/account";

/** The sign-in card's logo: Velora's ring mark on a green tile. */
function SignInMark() {
  return (
    <svg viewBox="0 0 64 64" width="72" height="72" role="img" aria-label="Velora">
      <rect width="64" height="64" rx="16" fill="#00ff6a" />
      <g transform="translate(8 8) scale(2)">
        <path d="M16 5.07A8 8 0 1 0 19.88 13.39" fill="none" stroke="#09120d" strokeWidth="3.4" strokeLinecap="round" />
        <circle cx="19.25" cy="8.62" r="1.9" fill="#09120d" />
      </g>
    </svg>
  );
}

/**
 * Sign-in: email, Google, X, or any Solana wallet (Phantom, Solflare, Backpack…).
 * People without a wallet get a Privy embedded Solana wallet. Velora's servers never hold user keys.
 * Browser RPC goes through Velora's /api/rpc proxy so the Helius key stays server-side.
 */
export function Providers({ children, appId }: { children: React.ReactNode; appId: string | null }) {
  const config = useMemo(() => {
    const origin = typeof window === "undefined" ? "http://127.0.0.1:3000" : window.location.origin;
    const configuredWs = process.env.NEXT_PUBLIC_SOLANA_WS_URL?.trim() ?? "";
    // Only a full ws(s):// address is usable; anything else falls back to the public mainnet socket.
    const ws = /^wss?:\/\/[^\s]+$/.test(configuredWs) ? configuredWs : "wss://api.mainnet-beta.solana.com";
    return {
      loginMethods: ["email", "google", "twitter", "wallet"] as ("google" | "email" | "twitter" | "wallet")[],
      appearance: {
        theme: "#09120d" as `#${string}`,
        accentColor: "#00ff6a" as `#${string}`,
        walletChainType: "solana-only" as const,
        showWalletLoginFirst: false,
        landingHeader: "Sign in to Velora",
        logo: <SignInMark />,
        loginMessage: "Trade Velora markets from your own wallet",
      },
      embeddedWallets: { solana: { createOnLogin: "users-without-wallets" as const }, showWalletUIs: true },
      externalWallets: { solana: { connectors: toSolanaWalletConnectors() } },
      solana: {
        rpcs: {
          "solana:mainnet": {
            rpc: createSolanaRpc(origin + "/api/rpc"),
            rpcSubscriptions: createSolanaRpcSubscriptions(ws),
            blockExplorerUrl: "https://solscan.io",
          },
        },
      },
    };
  }, []);

  if (!appId) return <>{children}</>;
  return (
    <PrivyProvider appId={appId} config={config}>
      <ProfileProvider>
        {children}
        <SetupChecklist />
      </ProfileProvider>
    </PrivyProvider>
  );
}
