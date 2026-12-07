"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { SignInButton } from "@/components/auth/sign-in-button";
import { DepositSheet, useProfile } from "@/components/account/account";
import { TokenIcon } from "@/components/brand/token-icon";
import { FlowNote } from "@/components/trade/flow-note";
import { solscan, useSignedFlow } from "@/components/trade/use-signed-flow";
import { PerpsChart, type Candle, type ChartLine } from "./perps-chart";
import { intervalLabel, intervalRefreshMs, intervals, type Interval } from "@/lib/chart/intervals";
import styles from "./perps.module.css";

import { perpAssetList, type Asset } from "@/lib/perps";
type Side = "long" | "short";
type Flow = ReturnType<typeof useSignedFlow>;
export type OrderInitial = { side: Side; collateral?: number; leverage?: number };
type Position = {
  asset: Asset;
  side: Side;
  entryPrice: number;
  sizeUsd: number;
  collateralUsd: number;
  markPrice: number;
  pnlUsd: number;
  leverage: number;
  liquidationEstimate: number;
  openedAt: string;
};
type SideStats = { borrowPerHour: number; utilization: number; available: number };
type Stats = {
  price: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  openFeePercent: number;
  long: SideStats;
  short: SideStats;
};
type Trade = {
  market: string;
  side: Side;
  action: string;
  orderType: string | null;
  price: number;
  sizeUsd: number;
  feeUsd: number | null;
  pnlUsd: number | null;
  pnlPercent: number | null;
  signature: string;
  at: string;
};

const limits = { min: 10, max: 1000, maxLev: 50, minLev: 1.1 };
const names: Record<Asset, string> = { SOL: "Solana", ETH: "Ethereum", BTC: "Bitcoin" };
const usd = (n: number, digits = 2) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits });
const priceFmt = (n: number) => usd(n, n >= 1000 ? 1 : n >= 10 ? 2 : 4);
const compact = (n: number) => `$${Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(n)}`;
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${usd(Math.abs(n))}`;
const pct = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(2)}%`;

function usePoll<T>(url: string | null, ms: number) {
  const [state, setState] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });
  useEffect(() => {
    if (!url) return;
    let live = true;
    let timer: number | undefined;
    const tick = async () => {
      try {
        const response = await fetch(url, { cache: "no-store" });
        const body = await response.json();
        if (!response.ok || body.available === false) throw new Error(body.error ?? body.reason ?? "Unavailable");
        if (live) setState({ data: body as T, error: null });
      } catch (e) {
        if (live) setState((s) => ({ data: s.data, error: e instanceof Error ? e.message : "Unavailable" }));
      }
      if (live && ms > 0) timer = window.setTimeout(tick, ms);
    };
    tick();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [url, ms]);
  return state;
}

/** Liquidation before fees and maintenance margin: the real level sits slightly closer to entry. */
const roughLiquidation = (entry: number, leverage: number, side: Side) => (side === "long" ? entry * (1 - 1 / leverage) : entry * (1 + 1 / leverage));

const TokenGlyph = ({ asset, size = 28 }: { asset: string; size?: number }) => <TokenIcon symbol={asset} size={size} />;

/* ── Header: market picker and live 24h stats ── */

function AssetPicker({ asset, prices }: { asset: Asset; prices: Record<Asset, number> | null }) {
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
  return (
    <div className={styles.picker} ref={ref}>
      <button type="button" className={styles.pickerBtn} aria-expanded={open} aria-haspopup="listbox" onClick={() => setOpen((o) => !o)}>
        <TokenGlyph asset={asset} />
        <span className={styles.pickerName}>
          <b>{asset}-PERP</b>
          <i>{names[asset]}</i>
        </span>
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <ul className={styles.pickerMenu} role="listbox" aria-label="Markets">
          {perpAssetList.map((a) => (
            <li key={a} role="option" aria-selected={a === asset}>
              <Link href={`/perps/${a}`} onClick={() => setOpen(false)}>
                <TokenGlyph asset={a} size={24} />
                <span>
                  <b>{a}-PERP</b>
                  <i>{names[a]}</i>
                </span>
                <span className="num">{prices ? priceFmt(prices[a]) : "--"}</span>
              </Link>
            </li>
          ))}
          <li className={styles.pickerNote}>Jupiter Perps lists SOL, ETH and BTC.</li>
        </ul>
      )}
    </div>
  );
}

function StatsBar({ asset, price, prices, stats }: { asset: Asset; price: number | null; prices: Record<Asset, number> | null; stats: Stats | null }) {
  const up = (stats?.change24h ?? 0) >= 0;
  return (
    <header className={styles.bar}>
      <AssetPicker asset={asset} prices={prices} />
      <div className={styles.mark}>
        <b className="num" data-tone={stats ? (up ? "up" : "down") : undefined}>
          {price ? priceFmt(price) : "--"}
        </b>
        <i>Mark price</i>
      </div>
      <dl className={styles.stats}>
        <div>
          <dt>24h change</dt>
          <dd className="num" data-tone={stats ? (up ? "up" : "down") : undefined}>
            {stats ? pct(stats.change24h) : "--"}
          </dd>
        </div>
        <div>
          <dt>24h volume</dt>
          <dd className="num">{stats ? compact(stats.volume24h) : "--"}</dd>
        </div>
        <div>
          <dt>24h high / low</dt>
          <dd className="num">{stats ? `${priceFmt(stats.high24h)} / ${priceFmt(stats.low24h)}` : "--"}</dd>
        </div>
        <div title="Jupiter charges an hourly borrow fee on open positions instead of funding.">
          <dt>Borrow / hr · long / short</dt>
          <dd className="num">{stats ? `${stats.long.borrowPerHour.toFixed(4)}% / ${stats.short.borrowPerHour.toFixed(4)}%` : "--"}</dd>
        </div>
        <div>
          <dt>Free liquidity · long / short</dt>
          <dd className="num">{stats ? `${compact(stats.long.available)} / ${compact(stats.short.available)}` : "--"}</dd>
        </div>
      </dl>
    </header>
  );
}

/* ── Order panel: side tabs, collateral with leverage, % of balance, details, one action ── */

function OrderPanel({
  asset,
  price,
  stats,
  flow,
  onDraft,
  initial,
}: {
  initial?: OrderInitial;
  asset: Asset;
  price: number | null;
  stats: Stats | null;
  flow: Flow | null;
  onDraft: (draft: { side: Side; liquidation: number | null }) => void;
}) {
  const ctx = useProfile();
  const balance = ctx?.profile?.usdc ?? null;
  const [side, setSide] = useState<Side>(initial?.side ?? "long");
  const [collateral, setCollateral] = useState(String(initial?.collateral ?? 25));
  const [leverage, setLeverage] = useState(initial?.leverage ?? 5);
  const [levOpen, setLevOpen] = useState(false);
  const [slippageBps, setSlippageBps] = useState(100);

  const c = Number(collateral) || 0;
  const size = c * leverage;
  const feeRate = (stats?.openFeePercent ?? 0.06) / 100;
  const fee = size * feeRate;
  const liquidation = price && c > 0 ? roughLiquidation(price, leverage, side) : null;
  const borrow = stats ? stats[side].borrowPerHour : null;
  const share = balance && balance > 0 ? Math.min(100, (c / balance) * 100) : 0;
  const invalid =
    c > 0 && c < limits.min
      ? `Jupiter's minimum collateral is ${limits.min}.`
      : c > limits.max
        ? `Velora caps collateral at $${limits.max} for now.`
        : balance != null && c > balance
          ? "That's more USDC than your wallet holds."
          : null;

  useEffect(() => onDraft({ side, liquidation }), [side, liquidation, onDraft]);

  const open = () =>
    flow?.run({
      orderUrl: "/api/perps/order",
      order: { action: "open", asset, side, collateralUsd: c, leverage, slippageBps },
      confirmUrl: "/api/perps/confirm",
      confirm: () => ({}),
    });

  const setShare = (p: number) => {
    if (!balance) return;
    setCollateral((Math.floor(balance * p) / 100).toFixed(2));
  };

  const word = side === "long" ? "Long" : "Short";
  let action: React.ReactNode;
  if (!flow || !flow.ready || !flow.authenticated) action = <SignInButton className={styles.submit} label="Sign in to trade" />;
  else {
    const label = {
      idle: `${word} ${asset}`,
      preparing: "Checking on mainnet…",
      signing: "Confirm in your wallet…",
      confirming: "Sending to Jupiter…",
      done: `${word} ${asset} again`,
      failed: `${word} ${asset}`,
    }[flow.stage.name];
    action = (
      <>
        <button type="button" className={styles.submit} data-side={side} disabled={flow.busy || !flow.wallet || !!invalid || !price || c <= 0} onClick={open}>
          {flow.wallet ? label : "Creating your wallet…"}
        </button>
        <FlowNote stage={flow.stage} wallet={flow.wallet?.address} done="Order sent. Jupiter fills it within seconds and it shows under Positions." />
      </>
    );
  }

  return (
    <form className={styles.panel} onSubmit={(e) => e.preventDefault()} aria-label={`Trade ${asset} perpetual`}>
      <div className={styles.sides} role="tablist" aria-label="Direction">
        {(["long", "short"] as const).map((s) => (
          <button key={s} type="button" role="tab" aria-selected={side === s} data-side={s} className={styles.sideBtn} onClick={() => setSide(s)}>
            {s === "long" ? "Long" : "Short"}
          </button>
        ))}
      </div>

      <div className={styles.orderType}>
        <span>Market</span>
        <label>
          <span className="sr-only">Maximum slippage</span>
          <select value={slippageBps} onChange={(e) => setSlippageBps(Number(e.target.value))}>
            {[50, 100, 200, 300].map((b) => (
              <option key={b} value={b}>
                Slippage {(b / 100).toFixed(1)}%
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className={styles.payBox}>
        <div className={styles.payHead}>
          <span>You pay</span>
          <span>
            Available <b className="num">{balance == null ? "--" : usd(balance)}</b>
          </span>
        </div>
        <div className={styles.payRow}>
          <input
            inputMode="decimal"
            aria-label="Collateral in USDC"
            value={collateral}
            placeholder="0.00"
            onChange={(e) => setCollateral(e.target.value.replace(/[^\d.]/g, "").slice(0, 8))}
          />
          <span className={styles.token}>
            <TokenIcon symbol="USDC" size={18} />
            USDC
          </span>
          <button type="button" className={styles.levPill} aria-expanded={levOpen} onClick={() => setLevOpen((o) => !o)} data-hot={leverage >= 20 || undefined}>
            <span className="num">{leverage.toFixed(1)}×</span>
          </button>
        </div>
        {levOpen && (
          <div className={styles.levBox}>
            <div className={styles.levHead}>
              <span id="lev-label">Leverage</span>
              <output className="num" htmlFor="leverage">
                {leverage.toFixed(1)}×
              </output>
            </div>
            <input
              id="leverage"
              type="range"
              min={limits.minLev}
              max={limits.maxLev}
              step={0.1}
              value={leverage}
              aria-labelledby="lev-label"
              onChange={(e) => setLeverage(Number(e.target.value))}
              className={styles.range}
              style={{ "--fill": `${((leverage - limits.minLev) / (limits.maxLev - limits.minLev)) * 100}%` } as React.CSSProperties}
            />
            <span className={styles.chips}>
              {[2, 5, 10, 20, 50].map((l) => (
                <button key={l} type="button" onClick={() => setLeverage(l)} aria-pressed={leverage === l}>
                  {l}×
                </button>
              ))}
            </span>
          </div>
        )}
      </div>

      <div className={styles.share}>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={Math.round(share)}
          disabled={!balance}
          aria-label="Share of available USDC"
          onChange={(e) => setShare(Number(e.target.value))}
          className={styles.range}
          style={{ "--fill": `${share}%` } as React.CSSProperties}
        />
        <span className={styles.chips} data-small>
          {[25, 50, 75, 100].map((p) => (
            <button key={p} type="button" disabled={!balance} onClick={() => setShare(p)} aria-pressed={Math.round(share) === p}>
              {p === 100 ? "Max" : `${p}%`}
            </button>
          ))}
        </span>
      </div>

      <dl className={styles.lines}>
        <div>
          <dt>Position size</dt>
          <dd className="num">{usd(size)}</dd>
        </div>
        <div>
          <dt>Entry price</dt>
          <dd className="num">{price ? priceFmt(price) : "--"}</dd>
        </div>
        <div data-warn={leverage >= 20 || undefined}>
          <dt>Liquidation price ≈</dt>
          <dd className="num">{liquidation ? priceFmt(liquidation) : "--"}</dd>
        </div>
        <div>
          <dt>Open fee ({(feeRate * 100).toFixed(2)}%)</dt>
          <dd className="num">{usd(fee)}</dd>
        </div>
        <div>
          <dt>Borrow fee</dt>
          <dd className="num">{borrow == null ? "--" : `${borrow.toFixed(4)}% / hr`}</dd>
        </div>
      </dl>

      {action}
      <p className={styles.fine} role={invalid ? "alert" : undefined}>
        {invalid ?? "Paid in USDC on Jupiter Perps. Filled at Jupiter's oracle price within your slippage, or refunded."}
      </p>
    </form>
  );
}

/* ── Bottom: positions, orders, history, and the account card ── */

function PositionsTable({ positions, flow }: { positions: Position[]; flow: Flow | null }) {
  const close = (p: Position) =>
    flow?.run({
      orderUrl: "/api/perps/order",
      order: { action: "close", asset: p.asset, side: p.side, slippageBps: 100 },
      confirmUrl: "/api/perps/confirm",
      confirm: () => ({}),
    });
  return (
    <div className={styles.table} role="table" aria-label="Open positions">
      <div role="row" className={styles.thead} data-cols="pos">
        {["Market", "Size", "Collateral", "Entry", "Mark", "Liq. ≈", "PnL", ""].map((h) => (
          <span role="columnheader" key={h}>
            {h}
          </span>
        ))}
      </div>
      {positions.map((p) => {
        const roe = (p.pnlUsd / Math.max(p.collateralUsd, 1e-9)) * 100;
        return (
          <div role="row" key={`${p.asset}-${p.side}`} className={styles.row} data-cols="pos">
            <span role="cell" className={styles.mkt}>
              <TokenGlyph asset={p.asset} size={22} />
              <span>
                <b>{p.asset}-PERP</b>
                <i data-side={p.side}>
                  {p.side === "long" ? "Long" : "Short"} {p.leverage.toFixed(1)}×
                </i>
              </span>
            </span>
            <span role="cell" className="num">{usd(p.sizeUsd)}</span>
            <span role="cell" className="num">{usd(p.collateralUsd)}</span>
            <span role="cell" className="num">{priceFmt(p.entryPrice)}</span>
            <span role="cell" className="num">{priceFmt(p.markPrice)}</span>
            <span role="cell" className="num">{priceFmt(p.liquidationEstimate)}</span>
            <span role="cell" className="num" data-pnl={p.pnlUsd >= 0 ? "up" : "down"}>
              {signed(p.pnlUsd)} <i>{pct(roe)}</i>
            </span>
            <span role="cell">
              <button type="button" className={styles.close} disabled={!flow || flow.busy} onClick={() => close(p)}>
                Close
              </button>
            </span>
          </div>
        );
      })}
    </div>
  );
}

function HistoryTable({ trades }: { trades: Trade[] }) {
  return (
    <div className={styles.table} role="table" aria-label="Trade history">
      <div role="row" className={styles.thead} data-cols="hist">
        {["Time", "Market", "Action", "Price", "Size", "Fee", "PnL", ""].map((h) => (
          <span role="columnheader" key={h}>
            {h}
          </span>
        ))}
      </div>
      {trades.map((t) => (
        <div role="row" key={`${t.signature}-${t.action}`} className={styles.row} data-cols="hist">
          <span role="cell" className={styles.time}>
            {new Date(t.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
          </span>
          <span role="cell">
            {t.market} <i data-side={t.side}>{t.side === "long" ? "Long" : "Short"}</i>
          </span>
          <span role="cell">{t.action === "Increase" ? "Open" : t.action === "Decrease" ? "Close" : t.action}</span>
          <span role="cell" className="num">{priceFmt(t.price)}</span>
          <span role="cell" className="num">{usd(t.sizeUsd)}</span>
          <span role="cell" className="num">{t.feeUsd == null ? "--" : usd(t.feeUsd)}</span>
          <span role="cell" className="num" data-pnl={t.pnlUsd == null ? undefined : t.pnlUsd >= 0 ? "up" : "down"}>
            {t.pnlUsd == null ? "--" : signed(t.pnlUsd)}
          </span>
          <span role="cell">
            <a href={solscan(t.signature)} target="_blank" rel="noreferrer" className={styles.txLink}>
              Tx ↗
            </a>
          </span>
        </div>
      ))}
    </div>
  );
}

function Activity({ wallet, flow, positions, error }: { wallet: string | null; flow: Flow | null; positions: Position[]; error: string | null }) {
  const [tab, setTab] = useState<"positions" | "orders" | "history">("positions");
  const history = usePoll<{ trades: Trade[] }>(wallet && tab === "history" ? `/api/perps/history?wallet=${wallet}` : null, 20_000);
  const pending = flow && (flow.stage.name === "preparing" || flow.stage.name === "signing" || flow.stage.name === "confirming");

  let body: React.ReactNode;
  if (!wallet) body = <p className={styles.empty}>Sign in to see your positions. They&apos;re read straight from Solana.</p>;
  else if (tab === "positions")
    body =
      error && positions.length === 0 ? (
        <p className={styles.empty}>{error}</p>
      ) : positions.length === 0 ? (
        <p className={styles.empty}>No open positions yet.</p>
      ) : (
        <PositionsTable positions={positions} flow={flow} />
      );
  else if (tab === "orders")
    body = pending ? (
      <p className={styles.empty}>One market order in flight. Jupiter fills or refunds it within about 45 seconds.</p>
    ) : (
      <p className={styles.empty}>No open orders. Velora sends market orders, and each one fills or refunds within seconds.</p>
    );
  else
    body = !history.data ? (
      <p className={styles.empty}>{history.error ?? "Loading your trades…"}</p>
    ) : history.data.trades.length === 0 ? (
      <p className={styles.empty}>No filled trades on this wallet yet.</p>
    ) : (
      <HistoryTable trades={history.data.trades} />
    );

  return (
    <section className={styles.activity} aria-label="Your activity">
      <div className={styles.tabs} role="tablist">
        {(
          [
            ["positions", `Positions${positions.length ? ` (${positions.length})` : ""}`],
            ["orders", "Orders"],
            ["history", "History"],
          ] as const
        ).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>
      {body}
    </section>
  );
}

function AccountCard({ positions, live }: { positions: Position[]; live: boolean }) {
  const ctx = useProfile();
  const [deposit, setDeposit] = useState(false);
  const p = ctx?.profile;
  const equity = positions.reduce((s, x) => s + x.collateralUsd + x.pnlUsd, 0);
  const pnl = positions.reduce((s, x) => s + x.pnlUsd, 0);
  return (
    <aside className={styles.account} aria-label="Account">
      <h2>Account</h2>
      <dl>
        <div>
          <dt>USDC</dt>
          <dd className="num">{p?.usdc == null ? "--" : usd(p.usdc)}</dd>
        </div>
        <div>
          <dt>SOL for fees</dt>
          <dd className="num">{p?.sol == null ? "--" : p.sol.toFixed(4)}</dd>
        </div>
        <div>
          <dt>Positions equity</dt>
          <dd className="num">{usd(equity)}</dd>
        </div>
        <div>
          <dt>Unrealised PnL</dt>
          <dd className="num" data-pnl={pnl >= 0 ? "up" : "down"}>
            {signed(pnl)}
          </dd>
        </div>
      </dl>
      {live && ctx?.wallet ? (
        <div className={styles.accountActions}>
          <button type="button" onClick={() => setDeposit(true)}>
            Deposit
          </button>
          <Link href="/portfolio">Portfolio</Link>
        </div>
      ) : null}
      {deposit && ctx?.wallet && <DepositSheet wallet={ctx.wallet} onClose={() => setDeposit(false)} />}
    </aside>
  );
}

export function Terminal({ asset, flow, initial }: { asset: Asset; flow: Flow | null; initial?: OrderInitial }) {
  const router = useRouter();
  const [interval, setInterval_] = useState<Interval>("15m");
  const prices = usePoll<{ prices: Record<Asset, number>; observedAt: string }>("/api/perps/prices", 5000);
  const stats = usePoll<Stats>(`/api/perps/stats?asset=${asset}`, 20_000);
  const chart = usePoll<{ candles: Candle[]; asset: Asset; interval: Interval; observedAt: string }>(
    `/api/perps/candles?asset=${asset}&interval=${interval}`,
    intervalRefreshMs[interval],
  );
  const [draft, setDraft] = useState<{ side: Side; liquidation: number | null }>({ side: "long", liquidation: null });
  const wallet = flow?.wallet?.address ?? null;
  const posPoll = usePoll<{ positions: Position[] }>(wallet ? `/api/perps/positions?wallet=${wallet}` : null, 6000);
  const positions = useMemo(() => posPoll.data?.positions ?? [], [posPoll.data]);
  const price = prices.data?.prices[asset] ?? stats.data?.price ?? null;

  useEffect(() => {
    for (const a of perpAssetList) if (a !== asset) router.prefetch(`/perps/${a}`);
  }, [asset, router]);

  const lines = useMemo<ChartLine[]>(() => {
    const out: ChartLine[] = [];
    for (const p of positions.filter((x) => x.asset === asset)) {
      out.push({ price: p.entryPrice, color: "#f4c45a", title: `${p.side} entry` });
      out.push({ price: p.liquidationEstimate, color: "#ff6b57", title: `${p.side} liq ≈`, dashed: true });
    }
    if (draft.liquidation) out.push({ price: draft.liquidation, color: "rgba(238,243,236,0.55)", title: "order liq ≈", dashed: true });
    return out;
  }, [positions, asset, draft]);

  return (
    <main id="main" className={styles.terminal}>
      <StatsBar asset={asset} price={price} prices={prices.data?.prices ?? null} stats={stats.data} />

      <section className={styles.chartWrap} aria-label={`${asset} price chart`}>
        <div className={styles.chart}>
          {chart.data?.candles?.length ? (
            <PerpsChart
              candles={chart.data.candles}
              lines={lines}
              resetKey={`${chart.data.asset}:${chart.data.interval}`}
              storageKey={asset}
              label={`${asset} ${intervalLabel[interval]} candles`}
              toolbar={
                <div className={styles.chartHead}>
                  <div className={styles.ranges} role="group" aria-label="Timeframe">
                    {intervals.map((iv) => (
                      <button key={iv} type="button" aria-pressed={interval === iv} onClick={() => setInterval_(iv)}>
                        {intervalLabel[iv]}
                      </button>
                    ))}
                  </div>
                </div>
              }
              footer={
                <p className={styles.attribution}>
                  {asset}-USD candles from{" "}
                  <a href={`https://exchange.coinbase.com/trade/${asset}-USD`} target="_blank" rel="noreferrer">
                    Coinbase
                  </a>
                  . Orders fill at Jupiter&apos;s oracle price.
                </p>
              }
            />
          ) : (
            <p className={styles.empty}>{chart.error ? `Chart unavailable: ${chart.error}` : "Loading candles…"}</p>
          )}
        </div>
      </section>

      <OrderPanel key={asset} asset={asset} price={price} stats={stats.data} flow={flow} onDraft={setDraft} initial={initial} />
      <Activity wallet={wallet} flow={flow} positions={positions} error={posPoll.error} />
      <AccountCard positions={positions} live={Boolean(flow)} />
    </main>
  );
}

function LiveTerminal({ asset, initial }: { asset: Asset; initial?: OrderInitial }) {
  const flow = useSignedFlow();
  return <Terminal asset={asset} flow={flow} initial={initial} />;
}

export function PerpsTerminal({ asset, initial }: { asset: Asset; initial?: OrderInitial }) {
  return process.env.NEXT_PUBLIC_PRIVY_APP_ID ? <LiveTerminal asset={asset} initial={initial} /> : <Terminal asset={asset} flow={null} initial={initial} />;
}
