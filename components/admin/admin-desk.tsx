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
type Load = { state: "loading" } | { state: "denied"; message: string; linked: string[] } | { state: "ready"; markets: AdminMarket[]; database: boolean; wallets: string[] };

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
  const [seedUsdc, setSeedUsdc] = useState("1");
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

type BulkItem = { question: string; category: Category; imageUrl: string; startPrice: number; closesAt: string; resolutionSource: string; error: string | null };

const in30Days = () => new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);

/** One line: Question | category | picture URL | YES price in cents | close date | how it resolves. Only the question is required. */
function parseBulk(text: string): BulkItem[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 40)
    .map((line) => {
      const [question = "", cat = "", image = "", price = "", date = "", source = ""] = line.split("|").map((x) => x.trim());
      const category = (categories as readonly string[]).includes(cat.toLowerCase()) ? (cat.toLowerCase() as Category) : "world";
      const cents = Math.round(Number(price.replace(/[¢c%]/gi, "")) || 50);
      const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : in30Days();
      const error =
        bytes(question) > 64
          ? "Question is over 64 bytes"
          : question.length < 8
            ? "Question is too short"
            : image && !/^https:\/\//.test(image)
              ? "Picture must be an https URL"
              : Date.parse(day + "T16:00:00Z") < Date.now() + 3600_000
                ? "Close date is in the past"
                : null;
      return {
        question,
        category,
        imageUrl: image,
        startPrice: Math.min(99, Math.max(1, cents)),
        closesAt: new Date(day + "T16:00:00Z").toISOString(),
        resolutionSource: source || "Public reporting at close, stated by Velora",
        error,
      };
    });
}

function BulkRow({ item, seedUsdc, active, onFinished }: { item: BulkItem; seedUsdc: string; active: boolean; onFinished: () => void }) {
  const flow = useSignedFlow();
  const started = flow.stage.name !== "idle";
  useEffect(() => {
    if (active && !started && flow.wallet)
      flow.run({
        orderUrl: "/api/admin/markets",
        order: { ...item, description: "", seedUsdc },
        confirmUrl: "/api/admin/markets/confirm",
        confirm: (built) => ({ kind: "create", market: built.market }),
      });
  }, [active, started, flow, item, seedUsdc]);
  useEffect(() => {
    if (active && (flow.stage.name === "done" || flow.stage.name === "failed")) onFinished();
  }, [active, flow.stage.name, onFinished]);
  return (
    <li className={styles.market}>
      <div className={styles.bulkHead}>
      {item.imageUrl && !item.error ? (
        // eslint-disable-next-line @next/next/no-img-element -- preview of an admin-supplied picture URL
        <img src={item.imageUrl} alt="" className={styles.thumb} loading="lazy" referrerPolicy="no-referrer" />
      ) : (
        <span className={styles.thumb} aria-hidden="true" />
      )}
      <div className={styles.bulkText}>
        <b>{item.question || "(empty)"}</b>
        <span>
          {categoryLabel[item.category]} · YES {item.startPrice}¢ · closes {item.closesAt.slice(0, 10)} {item.imageUrl ? "· picture" : "· no picture (category art)"}
        </span>
        {item.error && <span className={styles.over}>{item.error}</span>}
      </div>
      </div>
      <StageNote stage={flow.stage} done="Live on the board." />
    </li>
  );
}

function BulkForm({ onDone }: { onDone: () => void }) {
  const [text, setText] = useState("");
  const [seedUsdc, setSeedUsdc] = useState("1");
  const [running, setRunning] = useState<number | null>(null);
  const [batch, setBatch] = useState(0);
  const [ideas, setIdeas] = useState<{ loading: boolean; note: string | null }>({ loading: false, note: null });
  const { getAccessToken } = usePrivy();
  const items = parseBulk(text);

  // Fills the box with live questions and odds from Kalshi's public feed; the admin edits, then signs.
  const fillFromKalshi = async () => {
    setIdeas({ loading: true, note: null });
    try {
      const token = await getAccessToken();
      const response = await fetch("/api/admin/kalshi-ideas", { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "Couldn't load live odds.");
      setText((t) => [t.trim(), ...(body.lines as string[])].filter(Boolean).join("\n"));
      setIdeas({
        loading: false,
        note: `Added ${body.lines.length} new market${body.lines.length === 1 ? "" : "s"}${body.live ? ` to go with the ${body.live} already live, filling the thinnest categories first` : ""}. Remove any you don't want.`,
      });
    } catch (e) {
      setIdeas({ loading: false, note: e instanceof Error ? e.message : "Couldn't load live odds." });
    }
  };
  const valid = items.filter((i) => !i.error);
  const advance = useCallback(() => {
    setRunning((i) => {
      if (i == null) return null;
      if (i + 1 >= valid.length) {
        onDone();
        return null;
      }
      return i + 1;
    });
  }, [valid.length, onDone]);

  return (
    <section className={styles.card} aria-labelledby="bulk">
      <h2 id="bulk">Add many markets</h2>
      <p className={styles.hint}>
        One market per line: <code>Question | category | picture URL | YES price ¢ | close date | how it resolves</code>. Only the question is
        required; the rest default to World, no picture, 50¢, 30 days and a general resolution note. “Fill with live odds” suggests 20 across all seven categories; you can paste up to 40. Each is seeded with the
        amount below and signed by your wallet in turn.
      </p>
      <label>
        Markets
        <textarea
          rows={7}
          value={text}
          disabled={running != null}
          onChange={(e) => setText(e.target.value)}
          placeholder={"Will BTC close above $150k on Dec 31? | crypto | https://… | 30 | 2026-12-31 | CoinGecko BTC/USD close\nWill Arsenal win the Premier League? | sports | | 42 | 2027-05-24"}
        />
      </label>
      <button type="button" className={styles.secondary} onClick={fillFromKalshi} disabled={ideas.loading || running != null}>
        {ideas.loading ? "Reading live odds…" : "Fill with live odds"}
      </button>
      {ideas.note && <p className={styles.hint}>{ideas.note}</p>}
      <label>
        Seed per market (USDC)
        <input inputMode="decimal" value={seedUsdc} disabled={running != null} onChange={(e) => setSeedUsdc(e.target.value)} />
      </label>
      {items.length > 0 && (
        <ul className={styles.list} key={batch}>
          {valid.map((item, i) => (
            <BulkRow key={i} item={item} seedUsdc={seedUsdc} active={running === i} onFinished={advance} />
          ))}
          {items
            .filter((i) => i.error)
            .map((item, i) => (
              <li key={"bad" + i} className={styles.market}>
                <div>
                  <b>{item.question || "(empty)"}</b>
                  <span className={styles.over}>{item.error}</span>
                </div>
              </li>
            ))}
        </ul>
      )}
      <button
        type="button"
        className={styles.primary}
        disabled={running != null || valid.length === 0}
        onClick={() => {
          setBatch((b) => b + 1);
          setRunning(0);
        }}
      >
        {running != null ? `Creating ${running + 1} of ${valid.length}…` : `Create ${valid.length || ""} market${valid.length === 1 ? "" : "s"} · ${(valid.length * (Number(seedUsdc) || 0)).toFixed(2)} seed`}
      </button>
    </section>
  );
}

type Funds = {
  resolved: boolean;
  winner: "yes" | "no" | null;
  lpShares: string;
  depositedMicroUsdc: string;
  yesRaw: string;
  noRaw: string;
  open: boolean;
  poolMicroUsdc: string;
  reserveMicroUsdc: number;
  maxBuyMicroUsdc: { yes: number; no: number } | null;
};
const usd = (raw: string) => (Number(raw) / 1e6).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const shares = (raw: string) => (Number(raw) / 1e6).toFixed(2);

/**
 * Adding liquidity while the market is open, and getting it back: withdraw the liquidity into YES + NO tokens, redeem matched pairs for USDC,
 * and after resolution claim the winning side. Each step is one transaction the admin's wallet signs.
 */
function FundsPanel({ market }: { market: string }) {
  const flow = useSignedFlow();
  const { getAccessToken } = usePrivy();
  const [funds, setFunds] = useState<Funds | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [add, setAdd] = useState("");
  const wallet = flow.wallet?.address;

  const load = useCallback(async () => {
    if (!wallet) return;
    setError(null);
    const token = await getAccessToken();
    const response = await fetch(`/api/admin/recover?market=${market}&wallet=${wallet}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: "no-store",
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return setError(body.error ?? "Couldn't read this market's funds.");
    setFunds(body);
  }, [market, wallet, getAccessToken]);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (flow.stage.name === "done") load();
  }, [flow.stage.name, load]);

  const addAmount = Number(add) || 0;
  const addLiquidity = () => {
    if (!window.confirm(`Add ${usd(String(addAmount * 1e6))} of your own USDC to this pool? Liquidity loses value as the market nears its close, and you may not get it all back.`)) return;
    flow.run({
      orderUrl: "/api/admin/recover",
      order: { market, step: "add", amountUsdc: add },
      confirmUrl: "/api/admin/markets/confirm",
      confirm: () => ({ kind: "recover", market }),
    });
  };

  const step = (name: "withdraw" | "redeem" | "claim") =>
    flow.run({ orderUrl: "/api/admin/recover", order: { market, step: name }, confirmUrl: "/api/admin/markets/confirm", confirm: () => ({ kind: "recover", market }) });

  if (error) return <p className={styles.warn}>{error}</p>;
  if (!funds) return <p className={styles.hint}>Reading your position…</p>;
  const lp = BigInt(funds.lpShares) > 0n;
  const yes = BigInt(funds.yesRaw);
  const no = BigInt(funds.noRaw);
  const pairs = yes < no ? yes : no;
  const tightest = funds.maxBuyMicroUsdc ? Math.min(funds.maxBuyMicroUsdc.yes, funds.maxBuyMicroUsdc.no) : 0;
  const after = funds.reserveMicroUsdc > 0 ? tightest * (1 + (addAmount * 1e6) / funds.reserveMicroUsdc) : 0;
  return (
    <div className={styles.funds}>
      {funds.open && (
        <>
          <span>
            Pool worth {usd(funds.poolMicroUsdc)} now. Largest easy trade: {usd(String(tightest))}
            {addAmount > 0 && after > 0 ? `. After adding ${usd(String(addAmount * 1e6))}: about ${usd(String(after))}` : ""}.
          </span>
          <div className={styles.actions}>
            <input
              inputMode="decimal"
              aria-label="USDC to add to this pool"
              placeholder="USDC to add"
              value={add}
              onChange={(e) => setAdd(e.target.value.replace(/[^\d.]/g, "").slice(0, 9))}
            />
            <button type="button" disabled={flow.busy || addAmount < 1} onClick={addLiquidity}>
              Add liquidity
            </button>
          </div>
        </>
      )}
      <span>
        Seeded {usd(funds.depositedMicroUsdc)} · {lp ? "liquidity still in the pool" : "liquidity withdrawn"} · you hold {shares(funds.yesRaw)} YES and{" "}
        {shares(funds.noRaw)} NO
      </span>
      <div className={styles.actions}>
        <button type="button" disabled={flow.busy || !lp} onClick={() => step("withdraw")}>
          1 · Withdraw liquidity
        </button>
        {!funds.resolved ? (
          <button type="button" disabled={flow.busy || pairs <= 0n} onClick={() => step("redeem")}>
            2 · Redeem {shares(pairs.toString())} pairs → {usd(pairs.toString())}
          </button>
        ) : (
          <button type="button" disabled={flow.busy || yes + no <= 0n} onClick={() => step("claim")}>
            2 · Claim {funds.winner?.toUpperCase()} winnings
          </button>
        )}
      </div>
      <StageNote stage={flow.stage} done="Done on-chain. Balances updated." />
    </div>
  );
}

function ResolveRow({ m, onDone }: { m: AdminMarket; onDone: () => void }) {
  const flow = useSignedFlow();
  const [showFunds, setShowFunds] = useState(false);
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
        <button type="button" aria-expanded={showFunds} onClick={() => setShowFunds((v) => !v)}>
          {showFunds ? "Hide liquidity" : "Liquidity"}
        </button>
      </div>
      <StageNote stage={flow.stage} done="Resolved on-chain." />
      {showFunds && <FundsPanel market={m.id} />}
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
    if (!response.ok) return setLoad({ state: "denied", message: body.error ?? "You don't have access to this page.", linked: Array.isArray(body.linked) ? body.linked : [] });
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
  if (load.state === "denied")
    return (
      <div className={styles.card}>
        <h2>Not an admin wallet</h2>
        <p className={styles.hint}>{load.message}</p>
        {load.linked.length > 0 && (
          <>
            <p className={styles.hint}>Wallets on this account. Add the one you want to use to ADMIN_WALLETS in Vercel, then redeploy:</p>
            <ul className={styles.list}>
              {load.linked.map((w) => (
                <li key={w} className="num" style={{ wordBreak: "break-all" }}>
                  {w}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    );

  const open = load.markets.filter((m) => m.status !== "Resolved");
  const done = load.markets.filter((m) => m.status === "Resolved");
  return (
    <div className={styles.grid}>
      <p className={styles.hint} style={{ gridColumn: "1 / -1" }}>
        Signed in as admin with{" "}
        {load.wallets.map((w) => (
          <span key={w} className="num">
            {w.slice(0, 4)}…{w.slice(-4)}
          </span>
        ))}
        . Every market you create, seed and resolve is signed by this wallet.
      </p>
      <CreateForm onDone={refresh} />
      <BulkForm onDone={refresh} />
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
