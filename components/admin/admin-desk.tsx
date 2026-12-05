"use client";

import { useCallback, useEffect, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { SignInButton } from "@/components/auth/sign-in-button";
import { solscan, useSignedFlow, type FlowStage } from "@/components/trade/use-signed-flow";
import { categories, categoryLabel, type Category } from "@/lib/board/types";
import styles from "./admin.module.css";

type AdminMarket = {
  id: string;
  question: string;
  category: Category | null;
  resolutionSource: string | null;
  price: number | null;
  status: "Open" | "Awaiting resolution" | "Resolved";
  endAt: string;
  winner: "yes" | "no" | null;
};
type Load = { state: "loading" } | { state: "denied"; message: string } | { state: "ready"; markets: AdminMarket[]; database: boolean; wallets: string[] };

const bytes = (s: string) => new TextEncoder().encode(s).length;
const inAWeek = () => {
  const d = new Date(Date.now() + 7 * 86400_000);
  d.setMinutes(0, 0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

function StageNote({ stage, done }: { stage: FlowStage; done: string }) {
  if (stage.name === "idle") return null;
  const text = {
    preparing: "Building and simulating on mainnet…",
    signing: "Approve it in your wallet…",
    confirming: "Waiting for Solana to confirm…",
    done,
    failed: stage.name === "failed" ? stage.message : "",
  }[stage.name];
  const sig = "signature" in stage ? stage.signature : undefined;
  return (
    <p className={styles.note} data-tone={stage.name}>
      {text}{" "}
      {sig && (
        <a href={solscan(sig)} target="_blank" rel="noreferrer">
          View on Solscan
        </a>
      )}
    </p>
  );
}

function CreateForm({ onDone }: { onDone: () => void }) {
  const flow = useSignedFlow();
  const [question, setQuestion] = useState("");
  const [category, setCategory] = useState<Category>("crypto");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [resolutionSource, setResolutionSource] = useState("");
  const [closesAt, setClosesAt] = useState(inAWeek);
  const [startPrice, setStartPrice] = useState(50);
  const [seedUsdc, setSeedUsdc] = useState("50");
  const tooLong = bytes(question) > 64;

  useEffect(() => {
    if (flow.stage.name === "done") onDone();
  }, [flow.stage.name, onDone]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    flow.run({
      orderUrl: "/api/admin/markets",
      order: { question, category, description, imageUrl, resolutionSource, closesAt: new Date(closesAt).toISOString(), startPrice, seedUsdc },
      confirmUrl: "/api/admin/markets/confirm",
      confirm: (built) => ({ kind: "create", market: built.market }),
    });
  };

  return (
    <form className={styles.card} onSubmit={submit}>
      <h2>Create a market</h2>
      <p className={styles.hint}>Your wallet becomes the market&apos;s owner and the only wallet that can resolve it. It earns half of the 2% trading fee.</p>
      <p className={styles.hint}>
        Floor markets: name them like <code>SOL -5% by Dec 31 16:00 UTC</code> and they also appear on the Floors page, priced against
        CoinGecko.
      </p>
      <label>
        Question <small className={tooLong ? styles.over : undefined}>{bytes(question)}/64</small>
        <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Will SOL close above $200 on Dec 31?" required />
      </label>
      <div className={styles.row}>
        <label>
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
            {categories.map((c) => (
              <option key={c} value={c}>
                {categoryLabel[c]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Closes (your time)
          <input type="datetime-local" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} required />
        </label>
      </div>
      <label>
        How it resolves
        <input value={resolutionSource} onChange={(e) => setResolutionSource(e.target.value)} placeholder="CoinGecko SOL/USD daily close, Dec 31 00:00 UTC" required />
      </label>
      <label>
        Description <small>optional</small>
        <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What counts as YES, edge cases, anything a trader should know." />
      </label>
      <label>
        Picture URL <small>optional, https</small>
        <input type="url" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…" />
      </label>
      <div className={styles.row}>
        <label>
          Starting YES price <small>{startPrice}¢</small>
          <input type="range" min={1} max={99} value={startPrice} onChange={(e) => setStartPrice(Number(e.target.value))} />
        </label>
        <label>
          Seed liquidity (USDC)
          <input inputMode="decimal" value={seedUsdc} onChange={(e) => setSeedUsdc(e.target.value)} required />
        </label>
      </div>
      <p className={styles.hint}>Seed liquidity is real USDC from your wallet. Liquidity providers on the pm-AMM typically get back about half by the close.</p>
      <button type="submit" className={styles.primary} disabled={flow.busy || tooLong || !flow.wallet}>
        {flow.busy ? "Working…" : "Create and seed market"}
      </button>
      <StageNote stage={flow.stage} done="Market created. It's live on the board." />
    </form>
  );
}

function ResolveRow({ m, onDone }: { m: AdminMarket; onDone: () => void }) {
  const flow = useSignedFlow();
  useEffect(() => {
    if (flow.stage.name === "done") onDone();
  }, [flow.stage.name, onDone]);
  const resolve = (side: "yes" | "no") => {
    if (!window.confirm(`Resolve "${m.question}" as ${side.toUpperCase()}? This is final and pays out ${side.toUpperCase()} holders.`)) return;
    flow.run({ orderUrl: "/api/admin/resolve", order: { market: m.id, side }, confirmUrl: "/api/admin/markets/confirm", confirm: () => ({ kind: "resolve", market: m.id }) });
  };
  return (
    <li className={styles.market}>
      <div>
        <b>{m.question}</b>
        <span>
          {m.category ? categoryLabel[m.category] : "No category saved"} · closes {new Date(m.endAt).toLocaleString()} ·{" "}
          {m.price != null ? `YES ${Math.round(m.price * 100)}¢` : "--"}
        </span>
        {m.resolutionSource && <span>Resolves by: {m.resolutionSource}</span>}
      </div>
      <div className={styles.actions}>
        <span className={styles.status} data-status={m.status}>
          {m.status === "Resolved" ? `Resolved ${m.winner?.toUpperCase() ?? ""}` : m.status}
        </span>
        {m.status !== "Resolved" && (
          <>
            <button type="button" onClick={() => resolve("yes")} disabled={flow.busy}>
              Resolve YES
            </button>
            <button type="button" onClick={() => resolve("no")} disabled={flow.busy}>
              Resolve NO
            </button>
          </>
        )}
      </div>
      <StageNote stage={flow.stage} done="Resolved on-chain." />
    </li>
  );
}

function Desk() {
  const { ready, authenticated, getAccessToken } = usePrivy();
  const [load, setLoad] = useState<Load>({ state: "loading" });

  const refresh = useCallback(async () => {
    const token = await getAccessToken();
    const response = await fetch("/api/admin/markets", { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: "no-store" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return setLoad({ state: "denied", message: body.error ?? "You don't have access to this page." });
    setLoad({ state: "ready", markets: body.markets, database: body.database, wallets: body.wallets });
  }, [getAccessToken]);

  useEffect(() => {
    if (ready && authenticated) refresh();
  }, [ready, authenticated, refresh]);

  if (!ready) return <p className={styles.hint}>Loading…</p>;
  if (!authenticated)
    return (
      <div className={styles.card}>
        <h2>Sign in with your admin wallet</h2>
        <SignInButton className={styles.primary} label="Sign in" />
      </div>
    );
  if (load.state === "loading") return <p className={styles.hint}>Checking your access…</p>;
  if (load.state === "denied") return <p className={styles.card}>{load.message}</p>;

  const open = load.markets.filter((m) => m.status !== "Resolved");
  const done = load.markets.filter((m) => m.status === "Resolved");
  return (
    <div className={styles.grid}>
      <CreateForm onDone={refresh} />
      <section className={styles.card} aria-labelledby="mine">
        <h2 id="mine">Your markets</h2>
        {!load.database && <p className={styles.warn}>Database not connected: categories, pictures and descriptions won&apos;t be saved.</p>}
        {open.length ? (
          <ul className={styles.list}>
            {open.map((m) => (
              <ResolveRow key={m.id} m={m} onDone={refresh} />
            ))}
          </ul>
        ) : (
          <p className={styles.hint}>No open markets yet. Create the first one.</p>
        )}
        {done.length > 0 && (
          <>
            <h3>Resolved</h3>
            <ul className={styles.list}>
              {done.map((m) => (
                <ResolveRow key={m.id} m={m} onDone={refresh} />
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

/** Market admin: create, seed and resolve Velora markets with the admin's own wallet. */
export function AdminDesk() {
  if (!process.env.NEXT_PUBLIC_PRIVY_APP_ID) return <p>Sign-in isn&apos;t configured.</p>;
  return <Desk />;
}
