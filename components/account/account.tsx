"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { useExportWallet, useFundWallet, useWallets } from "@privy-io/react-auth/solana";
import styles from "./account.module.css";

type Profile = { wallet: string | null; username: string | null; usdc: number | null; sol: number | null; trades: number; streak: number; journal: boolean };
type Ctx = { profile: Profile | null; refresh: () => void; wallet: string | null };

const ProfileContext = createContext<Ctx | null>(null);
const configured = Boolean(process.env.NEXT_PUBLIC_PRIVY_APP_ID);
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const money = (n: number | null) => (n == null ? "--" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/** Loads the signed-in user's profile once and shares it with the header and the checklist. */
function LiveProfileProvider({ children }: { children: React.ReactNode }) {
  const { authenticated, getAccessToken } = usePrivy();
  const { wallets } = useWallets();
  const [profile, setProfile] = useState<Profile | null>(null);
  const wallet = wallets[0]?.address ?? null;

  const refresh = useCallback(async () => {
    if (!authenticated) return setProfile(null);
    const token = await getAccessToken();
    if (!token) return;
    const response = await fetch("/api/profile", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }).catch(() => null);
    if (response?.ok) setProfile(await response.json());
  }, [authenticated, getAccessToken]);

  useEffect(() => {
    refresh();
    if (!authenticated) return;
    const timer = window.setInterval(refresh, 30_000);
    return () => clearInterval(timer);
  }, [authenticated, refresh, wallet]);

  return <ProfileContext.Provider value={{ profile, refresh, wallet }}>{children}</ProfileContext.Provider>;
}

export function ProfileProvider({ children }: { children: React.ReactNode }) {
  return configured ? <LiveProfileProvider>{children}</LiveProfileProvider> : <>{children}</>;
}

function useProfile() {
  return useContext(ProfileContext);
}

function DepositSheet({ wallet, onClose }: { wallet: string; onClose: () => void }) {
  const { fundWallet } = useFundWallet();
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className={styles.sheet} onClose={onClose} aria-labelledby="deposit-title">
      <h2 id="deposit-title">Fund your account</h2>
      <p>
        Send <b>USDC on Solana</b> to your Velora wallet, plus about 0.02 SOL for network fees. Only send on the Solana network.
      </p>
      <div className={styles.address}>
        <code>{wallet}</code>
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(wallet);
            setCopied(true);
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <button type="button" className={styles.primary} onClick={() => fundWallet({ address: wallet, options: { chain: "solana:mainnet" } })}>
        Buy with card or exchange
      </button>
      <button type="button" className={styles.ghost} onClick={() => ref.current?.close()}>
        Done
      </button>
    </dialog>
  );
}

function WalletMenu({ wallet }: { wallet: string }) {
  const { logout, user } = usePrivy();
  const { exportWallet } = useExportWallet();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const embedded = user?.linkedAccounts.some((a) => a.type === "wallet" && "walletClientType" in a && a.walletClientType === "privy");
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  return (
    <div className={styles.menuWrap}>
      <button type="button" className={styles.chip} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((o) => !o)}>
        <span className="num">{short(wallet)}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div role="menu" className={styles.menu} onMouseLeave={() => setOpen(false)}>
          <button
            role="menuitem"
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(wallet);
              setCopied(true);
            }}
          >
            {copied ? "Address copied" : "Copy address"}
          </button>
          <Link role="menuitem" href="/portfolio" onClick={() => setOpen(false)}>
            Portfolio
          </Link>
          <a role="menuitem" href={`https://solscan.io/account/${wallet}`} target="_blank" rel="noreferrer">
            View on Solscan ↗
          </a>
          {embedded && (
            <button role="menuitem" type="button" onClick={() => exportWallet({ address: wallet })}>
              Export wallet key
            </button>
          )}
          <button role="menuitem" type="button" onClick={() => logout()}>
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

/** Signed-in header: trading streak, USDC balance (tap to deposit) and the wallet menu. */
export function AccountBar() {
  const ctx = useProfile();
  const [deposit, setDeposit] = useState(false);
  const wallet = ctx?.wallet;
  if (!wallet) return <span className={styles.chip}>Creating wallet…</span>;
  const p = ctx.profile;
  return (
    <div className={styles.bar}>
      <span className={styles.chip} title={p ? `${p.streak}-day trading streak` : "Trading streak"} data-hot={(p?.streak ?? 0) > 0 || undefined}>
        <span aria-hidden="true" className={styles.star}>
          ★
        </span>
        <span className="num">{p?.streak ?? 0}</span>
        <span className="sr-only"> day trading streak</span>
      </span>
      <button type="button" className={styles.chip} onClick={() => setDeposit(true)} title="USDC balance. Tap to deposit.">
        <span aria-hidden="true" className={styles.coin} />
        <span className="num">{money(p?.usdc ?? null)}</span>
      </button>
      <WalletMenu wallet={wallet} />
      {deposit && <DepositSheet wallet={wallet} onClose={() => setDeposit(false)} />}
    </div>
  );
}

function UsernameForm({ onDone }: { onDone: () => void }) {
  const { getAccessToken } = usePrivy();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className={styles.claim}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const token = await getAccessToken();
        const response = await fetch("/api/profile", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ username: value }),
        });
        const body = await response.json().catch(() => ({}));
        setBusy(false);
        if (!response.ok) return setError(body.error ?? "Couldn't save.");
        onDone();
      }}
    >
      <span>@</span>
      <input value={value} onChange={(e) => setValue(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20))} placeholder="yourname" aria-label="Username" autoFocus />
      <button type="submit" disabled={busy || value.length < 3}>
        Save
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

/** The four steps to a ready account. Each step checks real state; it hides once all are done or dismissed. */
export function SetupChecklist() {
  const ctx = useProfile();
  const { user, linkTwitter, authenticated } = usePrivy();
  const [hidden, setHidden] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [deposit, setDeposit] = useState(false);

  useEffect(() => setHidden(localStorage.getItem("velora:setup-dismissed") === "1"), []);
  if (!authenticated || !ctx?.wallet || hidden) return null;
  const p = ctx.profile;
  const steps = [
    { id: "account", title: "Account created", detail: short(ctx.wallet), done: true },
    { id: "fund", title: "Fund your account", detail: "Deposit USDC to start trading", done: (p?.usdc ?? 0) > 0 || (p?.trades ?? 0) > 0 },
    { id: "username", title: "Claim a username", detail: p?.username ? `@${p.username}` : "Your name on receipts", done: Boolean(p?.username) },
    { id: "x", title: "Connect X", detail: user?.twitter?.username ? `@${user.twitter.username}` : "Share your calls", done: Boolean(user?.twitter) },
    { id: "trade", title: "Make your first trade", detail: "Any market on the board", done: (p?.trades ?? 0) > 0 },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length) return null;

  return (
    <aside className={styles.checklist} aria-labelledby="setup-title">
      <header>
        <h2 id="setup-title">Finish setup</h2>
        <span className="num">
          {doneCount}/{steps.length}
        </span>
        <button
          type="button"
          aria-label="Hide setup"
          onClick={() => {
            localStorage.setItem("velora:setup-dismissed", "1");
            setHidden(true);
          }}
        >
          ✕
        </button>
      </header>
      <div className={styles.progress} aria-hidden="true">
        <span style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ol>
        {steps.map((s) => (
          <li key={s.id} data-done={s.done || undefined}>
            <span className={styles.tick} aria-hidden="true">
              {s.done ? "✓" : ""}
            </span>
            <span className={styles.stepText}>
              <b>{s.title}</b>
              <i>{s.detail}</i>
            </span>
            {!s.done && s.id === "fund" && (
              <button type="button" onClick={() => setDeposit(true)}>
                Deposit
              </button>
            )}
            {!s.done && s.id === "username" && p?.journal !== false && (
              <button type="button" onClick={() => setClaiming((c) => !c)}>
                Claim
              </button>
            )}
            {!s.done && s.id === "x" && (
              <button type="button" onClick={() => linkTwitter()}>
                Connect
              </button>
            )}
            {!s.done && s.id === "trade" && <Link href="/markets">Browse</Link>}
            {s.id === "username" && claiming && !s.done && (
              <UsernameForm
                onDone={() => {
                  setClaiming(false);
                  ctx.refresh();
                }}
              />
            )}
          </li>
        ))}
      </ol>
      {deposit && <DepositSheet wallet={ctx.wallet} onClose={() => setDeposit(false)} />}
    </aside>
  );
}
