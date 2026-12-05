"use client";

import { useLogin, usePrivy } from "@privy-io/react-auth";
import { usePathname } from "next/navigation";
import { appUrl } from "@/lib/app-url";

const configured = Boolean(process.env.NEXT_PUBLIC_PRIVY_APP_ID);

function shortAddress(address?: string | null) {
  return address ? `${address.slice(0, 4)}…${address.slice(-4)}` : null;
}

function LiveButton({ className, label }: { className?: string; label: string }) {
  const { ready, authenticated, user, logout } = usePrivy();
  const pathname = usePathname();
  // A fresh sign-in from the landing page goes straight into the app; elsewhere the person stays where they were.
  const { login } = useLogin({
    onComplete: ({ wasAlreadyAuthenticated }) => {
      if (!wasAlreadyAuthenticated && pathname === "/") window.location.assign(appUrl());
    },
  });
  const wallet = shortAddress(user?.wallet?.address);
  if (!ready)
    return (
      <button type="button" className={className} disabled aria-busy="true">
        {label}
      </button>
    );
  if (authenticated)
    return (
      <button type="button" className={className} onClick={() => logout()} title="Sign out">
        <span className="num">{wallet ?? "Signed in"}</span>
      </button>
    );
  return (
    <button type="button" className={className} onClick={() => login()}>
      {label}
    </button>
  );
}

/** Opens Privy: Google, email, X, Telegram or a Solana wallet. */
export function SignInButton({ className, label = "Sign in" }: { className?: string; label?: string }) {
  if (!configured)
    return (
      <button type="button" className={className} disabled title="Sign-in opens once Privy keys are configured">
        {label}
      </button>
    );
  return <LiveButton className={className} label={label} />;
}
