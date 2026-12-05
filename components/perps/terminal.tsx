"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { SignInButton } from "@/components/auth/sign-in-button";
import { FlowNote } from "@/components/trade/flow-note";
import { useSignedFlow } from "@/components/trade/use-signed-flow";
import { PerpsChart, type Candle, type ChartLine } from "./perps-chart";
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

const limits = { min: 10, max: 1000, maxLev: 50, minLev: 1.1 };
const openFeeRate = 0.0006; // Jupiter Perps base open/close fee, 6 bps of size
const ranges = [
  { days: "1", label: "1D" },
  { days: "7", label: "7D" },
  { days: "30", label: "30D" },
  { days: "90", label: "90D" },
] as const;
const usd = (n: number, digits = 2) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits });
const priceFmt = (n: number) => usd(n, n >= 1000 ? 0 : 2);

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

function OrderPanel({
  asset,
  price,
  flow,
  onDraft,
  initial,
}: {
  initial?: OrderInitial;
  asset: Asset;
  price: number | null;
  flow: Flow | null;
  onDraft: (draft: { side: Side; liquidation: number | null }) => void;
}) {
  const [side, setSide] = useState<Side>(initial?.side ?? "long");
  const [collateral, setCollateral] = useState(String(initial?.collateral ?? 25));
  const [leverage, setLeverage] = useState(initial?.leverage ?? 5);
  const [slippageBps, setSlippageBps] = useState(100);

  const c = Number(collateral) || 0;
  const size = c * leverage;
  const fee = size * openFeeRate;
  const liquidation = price ? roughLiquidation(price, leverage, side) : null;
  const invalid = c < limits.min ? `Minimum collateral is $${limits.min}.` : c > limits.max ? `Velora caps collateral at $${limits.max} during launch.` : null;

  useEffect(() => onDraft({ side, liquidation }), [side, liquidation, onDraft]);

  const open = () =>
    flow?.run({
      orderUrl: "/api/perps/order",
      order: { action: "open", asset, side, collateralUsd: c, leverage, slippageBps },
      confirmUrl: "/api/perps/confirm",
      confirm: () => ({}),
    });

  let action: React.ReactNode;
  if (!flow || !flow.ready || !flow.authenticated) action = <SignInButton className={styles.submit} label="Sign in to trade" />;
  else {
    const label = {
      idle: `${side === "long" ? "Long" : "Short"} ${asset} · ${leverage.toFixed(1)}×`,
      preparing: "Building & simulating…",
      signing: "Approve in your wallet…",
      confirming: "Confirming request…",
      done: "Place another",
      failed: "Try again",
    }[flow.stage.name];
    action = (
      <>
        <button type="button" className={styles.submit} data-side={side} disabled={flow.busy || !flow.wallet || !!invalid || !price} onClick={open}>
          {flow.wallet ? label : "Creating your wallet…"}
        </button>
        <FlowNote stage={flow.stage} wallet={flow.wallet?.address} done="Request confirmed. Jupiter's keeper fills it within seconds; it appears below." />
      </>
    );
  }

  return (
    <form className={styles.panel} onSubmit={(e) => e.preventDefault()} aria-label={`Trade ${asset} perpetual`}>
      <div className={styles.sides} role="radiogroup" aria-label="Direction">
        {(["long", "short"] as const).map((s) => (
          <button key={s} type="button" role="radio" aria-checked={side === s} data-side={s} className={styles.sideBtn} onClick={() => setSide(s)}>
            {s === "long" ? "Long ↑" : "Short ↓"}
          </button>
        ))}
      </div>

      <label className={styles.field}>
        <span>Collateral</span>
        <span className={styles.input}>
          <span aria-hidden="true">$</span>
          <input inputMode="decimal" value={collateral} onChange={(e) => setCollateral(e.target.value.replace(/[^\d.]/g, "").slice(0, 8))} />
          <span className={styles.unit}>USDC</span>
        </span>
      </label>

      <div className={styles.field}>
        <span className={styles.levHead}>
          <span id="lev-label">Leverage</span>
          <output className="num" htmlFor="leverage" data-hot={leverage >= 20 || undefined}>
            {leverage.toFixed(1)}×
          </output>
        </span>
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

      <dl className={styles.lines}>
        <div>
          <dt>Position size</dt>
          <dd className="num">{usd(size)}</dd>
        </div>
        <div>
          <dt>Entry (reference)</dt>
          <dd className="num">{price ? priceFmt(price) : "--"}</dd>
        </div>
        <div data-warn={leverage >= 20 || undefined}>
          <dt>Liquidation ≈</dt>
          <dd className="num">{liquidation ? priceFmt(liquidation) : "--"}</dd>
        </div>
        <div>
          <dt>Open fee (0.06%)</dt>
          <dd className="num">{usd(fee)}</dd>
        </div>
        <div>
          <dt>Worst fill</dt>
          <dd>
            <select value={slippageBps} onChange={(e) => setSlippageBps(Number(e.target.value))} aria-label="Maximum slippage">
              {[50, 100, 200, 300].map((b) => (
                <option key={b} value={b}>
                  {(b / 100).toFixed(1)}% slippage
                </option>
              ))}
            </select>
          </dd>
        </div>
      </dl>
      <p className={styles.fine} role={invalid ? "alert" : undefined}>
        {invalid ??
          "Paid in USDC. Jupiter's keeper fills at its oracle price within your slippage, or refunds the request. Liquidation shown before borrow fees and maintenance margin: the real level is a little closer."}
      </p>
      {action}
    </form>
  );
}

function Positions({ wallet, flow, onLines }: { wallet: string | null; flow: Flow | null; onLines: (p: Position[]) => void }) {
  const { data, error } = usePoll<{ positions: Position[] }>(wallet ? `/api/perps/positions?wallet=${wallet}` : null, 6000);
  const positions = useMemo(() => data?.positions ?? [], [data]);
  useEffect(() => onLines(positions), [positions, onLines]);

  const close = (p: Position) =>
    flow?.run({
      orderUrl: "/api/perps/order",
      order: { action: "close", asset: p.asset, side: p.side, slippageBps: 100 },
      confirmUrl: "/api/perps/confirm",
      confirm: () => ({}),
    });

  return (
    <section className={styles.positions} aria-labelledby="positions-title">
      <h2 id="positions-title">Your positions</h2>
      {!wallet ? (
        <p className={styles.empty}>Sign in to see your Jupiter Perps positions. They&apos;re read straight from Solana.</p>
      ) : error && !data ? (
        <p className={styles.empty}>{error}</p>
      ) : positions.length === 0 ? (
        <p className={styles.empty}>No open positions on this wallet.</p>
      ) : (
        <div className={styles.table} role="table">
          <div role="row" className={styles.thead}>
            {["Market", "Size", "Entry", "Mark", "Liq. ≈", "PnL", ""].map((h) => (
              <span role="columnheader" key={h}>
                {h}
              </span>
            ))}
          </div>
          {positions.map((p) => (
            <div role="row" key={`${p.asset}-${p.side}`} className={styles.row}>
              <span role="cell" data-side={p.side}>
                {p.asset} {p.side.toUpperCase()} · {p.leverage.toFixed(1)}×
              </span>
              <span role="cell" className="num">{usd(p.sizeUsd)}</span>
              <span role="cell" className="num">{priceFmt(p.entryPrice)}</span>
              <span role="cell" className="num">{priceFmt(p.markPrice)}</span>
              <span role="cell" className="num">{priceFmt(p.liquidationEstimate)}</span>
              <span role="cell" className="num" data-pnl={p.pnlUsd >= 0 ? "up" : "down"}>
                {p.pnlUsd >= 0 ? "+" : ""}
                {usd(p.pnlUsd)}
              </span>
              <span role="cell">
                <button type="button" className={styles.close} disabled={!flow || flow.busy} onClick={() => close(p)}>
                  Close
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function Terminal({ asset, flow, initial }: { asset: Asset; flow: Flow | null; initial?: OrderInitial }) {
  const [days, setDays] = useState<(typeof ranges)[number]["days"]>("7");
  const prices = usePoll<{ prices: Record<Asset, number>; observedAt: string }>("/api/perps/prices", 5000);
  const chart = usePoll<{ candles: Candle[]; observedAt: string }>(`/api/candles?asset=${asset}&days=${days}`, 0);
  const [draft, setDraft] = useState<{ side: Side; liquidation: number | null }>({ side: "long", liquidation: null });
  const [positions, setPositions] = useState<Position[]>([]);
  const price = prices.data?.prices[asset] ?? null;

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
      <header className={styles.bar}>
        <nav className={styles.assets} aria-label="Markets">
          {perpAssetList.map((a) => (
            <Link key={a} href={`/perps/${a}`} aria-current={a === asset ? "page" : undefined} className={styles.asset}>
              <span>{a}-PERP</span>
              <span className="num">{prices.data ? priceFmt(prices.data.prices[a]) : "--"}</span>
            </Link>
          ))}
        </nav>
        <p className={styles.source}>
          Jupiter Perpetuals · Solana mainnet
          <span>{prices.error ? `Prices: ${prices.error}` : prices.data ? `Ref. price ${new Date(prices.data.observedAt).toLocaleTimeString()}` : "Loading prices…"}</span>
        </p>
      </header>

      <section className={styles.chartWrap} aria-label={`${asset} price chart`}>
        <div className={styles.chartHead}>
          <h1>
            {asset}
            <span className="num">{price ? priceFmt(price) : "--"}</span>
          </h1>
          <div className={styles.ranges} role="group" aria-label="Chart range">
            {ranges.map((r) => (
              <button key={r.days} type="button" aria-pressed={days === r.days} onClick={() => setDays(r.days)}>
                {r.label}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.chart}>
          {chart.data?.candles?.length ? (
            <PerpsChart candles={chart.data.candles} lines={lines} label={`${asset} candles, ${days} days`} />
          ) : (
            <p className={styles.empty}>{chart.error ? `Chart unavailable: ${chart.error}` : "Loading candles…"}</p>
          )}
        </div>
        <p className={styles.attribution}>
          Chart data provided by{" "}
          <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">
            CoinGecko
          </a>{" "}
          · Dashed lines: liquidation estimates. Gold: your entry.
        </p>
      </section>

      <OrderPanel key={asset} asset={asset} price={price} flow={flow} onDraft={setDraft} initial={initial} />
      <Positions wallet={flow?.wallet?.address ?? null} flow={flow} onLines={setPositions} />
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
