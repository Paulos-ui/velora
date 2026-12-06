"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { useExportWallet, useFundWallet, useWallets } from "@privy-io/react-auth/solana";
import { FlowNote } from "@/components/trade/flow-note";
import { useSignedFlow } from "@/components/trade/use-signed-flow";
import { pointRules, pointsFrom } from "@/lib/points";
import { TokenIcon } from "@/components/brand/token-icon";
import { AdminStrip } from "@/components/admin/admin-cta";
import styles from "./account.module.css";

type Profile = {
  wallet: string | null;
  username: string | null;
  usdc: number | null;
  sol: number | null;
  trades: number;
  volumeUsd?: number;
  streak: number;
  journal: boolean;
};
type Ctx = { profile: Profile | null; refresh: () => void; wallet: string | null };
type Book = {
  cash: { usdc: number; sol: number };
  predict: { market: string; name: string; side: "yes" | "no"; shares: number; price: number | null; value: number | null; status: string }[];
  perps: { asset: string; side: string; sizeUsd: number; collateralUsd: number; pnlUsd: number; leverage: number }[];
};

const ProfileContext = createContext<Ctx | null>(null);
const configured = Boolean(process.env.NEXT_PUBLIC_PRIVY_APP_ID);
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const money = (n: number | null) => (n == null ? "--" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** Loads the signed-in user's profile once and shares it with the header, the perps terminal and the checklist. */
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

export function useProfile() {
  return useContext(ProfileContext);
}

/** SOL's reference price, for showing SOL balances in dollars. */
function useSolPrice(active: boolean) {
  const [price, setPrice] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    let live = true;
    fetch("/api/perps/prices", { cache: "no-store" })
      .then((r) => r.json())
      .then((b) => live && typeof b?.prices?.SOL === "number" && setPrice(b.prices.SOL))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [active]);
  return price;
}

/** Closes a popover on Escape or a click outside it. */
function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return { open, setOpen, ref };
}

function CopyButton({ text, className }: { text: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={className}
      aria-label={copied ? "Copied" : "Copy address"}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? (
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <rect x="5" y="5" width="8.5" height="8.5" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M3 10.5V3.8C3 3.4 3.4 3 3.8 3h6.7" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      )}
    </button>
  );
}

export function DepositSheet({ wallet, onClose }: { wallet: string; onClose: () => void }) {
  const { fundWallet } = useFundWallet();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className={styles.sheet} onClose={onClose} aria-labelledby="deposit-title">
      <h2 id="deposit-title">Deposit</h2>
      <p>
        Send <b>USDC on Solana</b> to your Velora wallet, plus about 0.02 SOL for network fees. Only send on the Solana network.
      </p>
      <div className={styles.address}>
        <code>{wallet}</code>
        <CopyButton text={wallet} />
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

/** Sends USDC or SOL from the user's own wallet to an address they paste. Their wallet signs it. */
export function WithdrawSheet({ onClose }: { onClose: () => void }) {
  const ctx = useProfile();
  const flow = useSignedFlow();
  const ref = useRef<HTMLDialogElement>(null);
  const [asset, setAsset] = useState<"USDC" | "SOL">("USDC");
  const [amount, setAmount] = useState("");
  const [to, setTo] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  useEffect(() => {
    if (flow.stage.name === "done") ctx?.refresh();
  }, [flow.stage.name, ctx]);
  const balance = asset === "USDC" ? ctx?.profile?.usdc ?? null : ctx?.profile?.sol ?? null;
  // Leave room for the network fee (and a token account, if the address has none) when sending SOL.
  const max = balance == null ? null : asset === "SOL" ? Math.max(0, balance - 0.005) : balance;
  const n = Number(amount) || 0;
  const validAddress = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(to.trim());
  const problem = n > 0 && max != null && n > max ? `You have ${asset === "SOL" ? max.toFixed(4) : money(max)} ${asset} to send.` : null;

  const send = () =>
    flow.run({
      orderUrl: "/api/wallet/withdraw",
      order: { asset, amount: n, to: to.trim() },
      confirmUrl: "/api/wallet/confirm",
      confirm: () => ({ asset }),
    });

  return (
    <dialog ref={ref} className={styles.sheet} onClose={onClose} aria-labelledby="withdraw-title">
      <h2 id="withdraw-title">Withdraw</h2>
      <div className={styles.seg} role="radiogroup" aria-label="Asset">
        {(["USDC", "SOL"] as const).map((a) => (
          <button key={a} type="button" role="radio" aria-checked={asset === a} onClick={() => setAsset(a)}>
            {a}
          </button>
        ))}
      </div>
      <label className={styles.field}>
        <span>
          Amount
          <i>
            Available {balance == null ? "--" : asset === "SOL" ? balance.toFixed(4) : money(balance)} {asset}
          </i>
        </span>
        <span className={styles.inputRow}>
          <input inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, "").slice(0, 12))} />
          <button type="button" disabled={!max} onClick={() => max && setAmount(asset === "SOL" ? (Math.floor(max * 1e4) / 1e4).toString() : (Math.floor(max * 100) / 100).toString())}>
            Max
          </button>
        </span>
      </label>
      <label className={styles.field}>
        <span>To a Solana address</span>
        <span className={styles.inputRow}>
          <input placeholder="Paste address" value={to} spellCheck={false} autoComplete="off" onChange={(e) => setTo(e.target.value.slice(0, 64))} />
        </span>
      </label>
      <p className={styles.warn}>Only send to a Solana address. Transfers on-chain can&apos;t be reversed.</p>
      <button type="button" className={styles.primary} disabled={flow.busy || !flow.wallet || n <= 0 || !validAddress || !!problem} onClick={send}>
        {flow.busy ? "Confirm in your wallet…" : `Withdraw ${n > 0 ? `${amount} ` : ""}${asset}`}
      </button>
      {problem ? <p className={styles.warn}>{problem}</p> : <FlowNote stage={flow.stage} wallet={flow.wallet?.address} done="Sent." />}
      <button type="button" className={styles.ghost} onClick={() => ref.current?.close()}>
        Close
      </button>
    </dialog>
  );
}

/* ── Header chips ── */

function PointsChip({ profile }: { profile: Profile | null }) {
  const { user } = usePrivy();
  const { open, setOpen, ref } = usePopover();
  const earned = pointsFrom({
    trades: profile?.trades ?? 0,
    volumeUsd: profile?.volumeUsd ?? 0,
    streak: profile?.streak ?? 0,
    username: Boolean(profile?.username),
    x: Boolean(user?.twitter),
  });
  return (
    <div className={styles.popWrap} ref={ref}>
      <button type="button" className={styles.chip} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)} data-hot={earned.total > 0 || undefined}>
        <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true" className={styles.star}>
          <path d="m10 1.8 2.5 5.1 5.6.8-4 4 1 5.6L10 14.6l-5.1 2.7 1-5.6-4-4 5.6-.8z" fill="currentColor" />
        </svg>
        <span className="num">{earned.total.toLocaleString("en-US")}</span>
        <span className="sr-only"> Velora points</span>
      </button>
      {open && (
        <div className={styles.pop} role="dialog" aria-label="Velora points">
          <div className={styles.popHead}>
            <span>Your points</span>
            <b className="num">{earned.total.toLocaleString("en-US")}</b>
            <i>{profile ? `${profile.streak}-day streak · ${profile.trades} confirmed trades` : "Loading…"}</i>
          </div>
          <ul className={styles.rules}>
            {pointRules.map((r) => (
              <li key={r.id}>
                <span>{r.label}</span>
                <span className={styles.ruleGain}>+{r.points}</span>
                <b className="num">{earned.parts[r.id]}</b>
              </li>
            ))}
          </ul>
          <p className={styles.popNote}>Points count only confirmed on-chain activity. They have no cash value.</p>
        </div>
      )}
    </div>
  );
}

function BalanceChip({ profile, onDeposit, onWithdraw }: { profile: Profile | null; onDeposit: () => void; onWithdraw: () => void }) {
  const { open, setOpen, ref } = usePopover();
  const solPrice = useSolPrice(open);
  const sol = profile?.sol ?? null;
  return (
    <div className={styles.popWrap} ref={ref}>
      <button type="button" className={styles.chip} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}>
        <TokenIcon symbol="USDC" size={18} />
        <span className="num">{money(profile?.usdc ?? null)}</span>
        <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true" className={styles.caret}>
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div className={styles.pop} role="dialog" aria-label="Balances">
          <ul className={styles.assets}>
            <li>
              <TokenIcon symbol="USDC" size={18} />
              <span>
                <b>USDC</b>
                <i>USD Coin</i>
              </span>
              <span className={styles.amt}>
                <b className="num">{money(profile?.usdc ?? null)}</b>
                <i className="num">{profile?.usdc == null ? "--" : usd(profile.usdc)}</i>
              </span>
            </li>
            <li>
              <TokenIcon symbol="SOL" size={18} />
              <span>
                <b>SOL</b>
                <i>For network fees</i>
              </span>
              <span className={styles.amt}>
                <b className="num">{sol == null ? "--" : sol.toFixed(4)}</b>
                <i className="num">{sol == null || solPrice == null ? "--" : usd(sol * solPrice)}</i>
              </span>
            </li>
          </ul>
          <div className={styles.popActions}>
            <button
              type="button"
              className={styles.primarySm}
              onClick={() => {
                setOpen(false);
                onDeposit();
              }}
            >
              Deposit
            </button>
            <button
              type="button"
              className={styles.ghostSm}
              onClick={() => {
                setOpen(false);
                onWithdraw();
              }}
            >
              Withdraw
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Avatar({ seed, size = 22 }: { seed: string; size?: number }) {
  // A small mark drawn from the wallet address, so each account looks a little different.
  const hue = [...seed.slice(0, 8)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <span
      className={styles.avatar}
      aria-hidden="true"
      style={{ width: size, height: size, background: `conic-gradient(from ${hue}deg, #00ff6a, hsl(${hue} 70% 45%), #0f8a52, #00ff6a)` }}
    />
  );
}

type Note = { desk: string; side: string; amount_raw: string; signature: string | null; status: string; created_at: string };
const deskName: Record<string, string> = { predict: "Prediction", perps: "Perps", dflow: "Kalshi" };

/** The bell: the latest trades Velora recorded for this account, newest first. */
function NotificationsChip() {
  const { getAccessToken } = usePrivy();
  const { open, setOpen, ref } = usePopover();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [seen, setSeen] = useState(0);

  useEffect(() => {
    setSeen(Number(localStorage.getItem("velora:notes-seen") ?? 0));
    let live = true;
    const load = async () => {
      const token = await getAccessToken();
      if (!token) return;
      const body = await fetch("/api/trades", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })
        .then((r) => r.json())
        .catch(() => null);
      if (live && Array.isArray(body?.trades)) setNotes((body.trades as Note[]).filter((t) => t.status !== "pending").slice(0, 12));
    };
    load();
    const timer = window.setInterval(load, 60_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [getAccessToken]);

  const newest = notes?.[0] ? Date.parse(notes[0].created_at) : 0;
  const unread = newest > seen;
  const toggle = () => {
    setOpen((o) => !o);
    if (newest) {
      localStorage.setItem("velora:notes-seen", String(newest));
      setSeen(newest);
    }
  };

  return (
    <div className={styles.popWrap} ref={ref}>
      <button type="button" className={`${styles.chip} ${styles.bell}`} aria-expanded={open} aria-haspopup="dialog" aria-label={unread ? "Notifications, new activity" : "Notifications"} onClick={toggle}>
        <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
          <path d="M10 2.5a5 5 0 0 0-5 5v2.7L3.6 13a.7.7 0 0 0 .6 1h11.6a.7.7 0 0 0 .6-1L15 10.2V7.5a5 5 0 0 0-5-5zM8 15.5a2 2 0 0 0 4 0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
        {unread && <span className={styles.dot} aria-hidden="true" />}
      </button>
      {open && (
        <div className={styles.pop} role="dialog" aria-label="Notifications">
          <b className={styles.popTitle}>Notifications</b>
          {!notes ? (
            <p className={styles.popNote}>Loading…</p>
          ) : notes.length === 0 ? (
            <p className={styles.popNote}>Nothing yet. Your trades show up here once they land on Solana.</p>
          ) : (
            <ul className={styles.notes}>
              {notes.map((n, i) => (
                <li key={`${n.signature ?? "x"}-${i}`}>
                  <span className={styles.noteDot} data-status={n.status} aria-hidden="true" />
                  <span>
                    <b>
                      {deskName[n.desk] ?? n.desk} · {n.side.replace(":", " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                      {n.amount_raw !== "0" ? ` · ${usd(Number(n.amount_raw) / 1e6)}` : ""}
                    </b>
                    <i>
                      {n.status === "confirmed" ? "Confirmed" : "Failed"} · {new Date(n.created_at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                    </i>
                  </span>
                  {n.signature && (
                    <a href={`https://solscan.io/tx/${n.signature}`} target="_blank" rel="noreferrer" aria-label="View on Solscan">
                      ↗
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/* ── Wallet panel: slides in from the right ── */

function WalletPanel({ wallet, profile, onClose, onDeposit, onWithdraw }: { wallet: string; profile: Profile | null; onClose: () => void; onDeposit: () => void; onWithdraw: () => void }) {
  const { logout, user } = usePrivy();
  const { exportWallet } = useExportWallet();
  const ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<"positions" | "assets">("positions");
  const [book, setBook] = useState<Book | null>(null);
  const [error, setError] = useState<string | null>(null);
  const solPrice = useSolPrice(true);
  const embedded = user?.linkedAccounts.some((a) => a.type === "wallet" && "walletClientType" in a && a.walletClientType === "privy");

  useEffect(() => {
    ref.current?.showModal();
    let live = true;
    fetch(`/api/portfolio?wallet=${wallet}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((b) => live && (b?.cash ? setBook(b) : setError(b?.error ?? "Couldn't read your wallet.")))
      .catch(() => live && setError("Couldn't read your wallet."));
    return () => {
      live = false;
    };
  }, [wallet]);

  const close = () => ref.current?.close();
  const predictValue = book?.predict.reduce((s, p) => s + (p.value ?? 0), 0) ?? 0;
  const perpsEquity = book?.perps.reduce((s, p) => s + p.collateralUsd + p.pnlUsd, 0) ?? 0;
  const solUsd = book && solPrice ? book.cash.sol * solPrice : 0;
  const total = book ? book.cash.usdc + solUsd + predictValue + perpsEquity : null;
  const active = (book?.perps.length ?? 0) + (book?.predict.length ?? 0);

  return (
    <dialog
      ref={ref}
      className={styles.drawer}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && close()}
      aria-labelledby="wallet-title"
    >
      <div className={styles.drawerBody}>
        <header className={styles.drawerHead}>
          <Avatar seed={wallet} size={38} />
          <span className={styles.who}>
            <b id="wallet-title">{profile?.username ? `@${profile.username}` : "Your account"}</b>
            <span className={styles.addr}>
              <span className="num">{short(wallet)}</span>
              <CopyButton text={wallet} className={styles.iconBtn} />
              <a href={`https://solscan.io/account/${wallet}`} target="_blank" rel="noreferrer" className={styles.iconBtn} aria-label="View on Solscan">
                <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
                  <path d="M6 3H3.8C3.4 3 3 3.4 3 3.8v8.4c0 .4.4.8.8.8h8.4c.4 0 .8-.4.8-.8V10M9 3h4v4M13 3 7.5 8.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </a>
            </span>
          </span>
          <button type="button" className={styles.iconBtn} onClick={close} aria-label="Close">
            <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
              <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        <AdminStrip onOpen={close} />

        <section className={styles.totalCard}>
          <span>Total balance</span>
          <b className="num">{total == null ? (error ? "--" : "…") : usd(total)}</b>
          <i>{error ?? "Cash, SOL and open positions, read from Solana"}</i>
          <div className={styles.actions3}>
            <button type="button" onClick={() => { close(); onDeposit(); }}>
              <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M8 3v10M3.5 8.5 8 13l4.5-4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              Deposit
            </button>
            <button type="button" onClick={() => { close(); onWithdraw(); }}>
              <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              Withdraw
            </button>
            <a href="https://jup.ag/swap/SOL-USDC" target="_blank" rel="noreferrer">
              <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M3 5.5h9.5M10 3l2.5 2.5L10 8M13 10.5H3.5M6 8l-2.5 2.5L6 13" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
              Swap
            </a>
          </div>
        </section>

        <div className={styles.dTabs} role="tablist">
          <button type="button" role="tab" aria-selected={tab === "positions"} onClick={() => setTab("positions")}>
            Active positions{active ? ` (${active})` : ""}
          </button>
          <button type="button" role="tab" aria-selected={tab === "assets"} onClick={() => setTab("assets")}>
            Assets
          </button>
        </div>

        <div className={styles.dList}>
          {!book ? (
            <p className={styles.dEmpty}>{error ?? "Reading your wallet…"}</p>
          ) : tab === "positions" ? (
            active === 0 ? (
              <p className={styles.dEmpty}>
                No open positions. <Link href="/markets" onClick={close}>Browse markets</Link>
              </p>
            ) : (
              <ul>
                {book.perps.map((p) => (
                  <li key={`${p.asset}-${p.side}`}>
                    <Link href={`/perps/${p.asset}`} onClick={close}>
                      <span>
                        <b>{p.asset}-PERP</b>
                        <i data-side={p.side === "long" ? "yes" : "no"}>
                          {p.side === "long" ? "Long" : "Short"} {p.leverage.toFixed(1)}× · {usd(p.sizeUsd)}
                        </i>
                      </span>
                      <span className={styles.amt}>
                        <b className="num">{usd(p.collateralUsd + p.pnlUsd)}</b>
                        <i className="num" data-pnl={p.pnlUsd >= 0 ? "up" : "down"}>
                          {p.pnlUsd >= 0 ? "+" : "−"}
                          {usd(Math.abs(p.pnlUsd))}
                        </i>
                      </span>
                    </Link>
                  </li>
                ))}
                {book.predict.map((p) => (
                  <li key={`${p.market}-${p.side}`}>
                    <Link href={`/markets/predict/${p.market}`} onClick={close}>
                      <span>
                        <b>{p.name}</b>
                        <i data-side={p.side}>
                          {p.side.toUpperCase()} · {p.shares.toFixed(2)} shares
                        </i>
                      </span>
                      <span className={styles.amt}>
                        <b className="num">{p.value == null ? "--" : usd(p.value)}</b>
                        <i className="num">{p.price == null ? "--" : `${Math.round(p.price * 100)}¢`}</i>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <ul>
              <li>
                <div>
                  <TokenIcon symbol="USDC" size={26} />
                  <span>
                    <b>USDC</b>
                    <i>{money(book.cash.usdc)} USDC</i>
                  </span>
                  <span className={styles.amt}>
                    <b className="num">{usd(book.cash.usdc)}</b>
                  </span>
                </div>
              </li>
              <li>
                <div>
                  <TokenIcon symbol="SOL" size={26} />
                  <span>
                    <b>SOL</b>
                    <i>{book.cash.sol.toFixed(4)} SOL</i>
                  </span>
                  <span className={styles.amt}>
                    <b className="num">{solPrice ? usd(solUsd) : "--"}</b>
                  </span>
                </div>
              </li>
            </ul>
          )}
        </div>

        <footer className={styles.drawerFoot}>
          <Link href="/portfolio" onClick={close}>
            Full portfolio
          </Link>
          {embedded && (
            <button type="button" onClick={() => exportWallet({ address: wallet })}>
              Export wallet key
            </button>
          )}
          <button type="button" className={styles.logout} onClick={() => logout()}>
            Log out
          </button>
        </footer>
      </div>
    </dialog>
  );
}

/** Signed-in header: points, balances (deposit and withdraw) and the wallet panel. */
export function AccountBar() {
  const ctx = useProfile();
  const [sheet, setSheet] = useState<"deposit" | "withdraw" | "wallet" | null>(null);
  const wallet = ctx?.wallet;
  if (!wallet) return <span className={styles.chip}>Creating wallet…</span>;
  const p = ctx.profile;
  return (
    <div className={styles.bar}>
      <PointsChip profile={p} />
      <BalanceChip profile={p} onDeposit={() => setSheet("deposit")} onWithdraw={() => setSheet("withdraw")} />
      <button type="button" className={styles.chip} aria-haspopup="dialog" aria-expanded={sheet === "wallet"} onClick={() => setSheet("wallet")}>
        <Avatar seed={wallet} />
        <span className="num">{p?.username ? `@${p.username}` : short(wallet)}</span>
      </button>
      <NotificationsChip />
      {sheet === "deposit" && <DepositSheet wallet={wallet} onClose={() => setSheet(null)} />}
      {sheet === "withdraw" && <WithdrawSheet onClose={() => setSheet(null)} />}
      {sheet === "wallet" && (
        <WalletPanel
          wallet={wallet}
          profile={p}
          onClose={() => setSheet((s) => (s === "wallet" ? null : s))}
          onDeposit={() => setSheet("deposit")}
          onWithdraw={() => setSheet("withdraw")}
        />
      )}
    </div>
  );
}

export function UsernameForm({ onDone }: { onDone: () => void }) {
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
