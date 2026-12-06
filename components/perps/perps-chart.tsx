"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  PriceScaleMode,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type LogicalRange,
  type MouseEventParams,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { bollinger, ema, macd, rsi, sma, vwap } from "@/lib/chart/indicators";
import styles from "./chart.module.css";

export type Candle = { time: number; open: number; high: number; low: number; close: number; volume?: number };
export type ChartLine = { price: number; color: string; title: string; dashed?: boolean };

type Kind = "candles" | "hollow" | "heikin" | "line" | "area";
type Tool = "cursor" | "trend" | "hline" | "measure";
type Point = { time: number; price: number };
type Drawing = { id: number; kind: "hline"; price: number } | { id: number; kind: "trend"; a: Point; b: Point };
type IndKey = "vol" | "ma20" | "ma50" | "ma200" | "ema9" | "ema21" | "bb" | "vwap" | "rsi" | "macd";
type Scale = "normal" | "log" | "percent";

const kinds: { key: Kind; label: string }[] = [
  { key: "candles", label: "Candles" },
  { key: "hollow", label: "Hollow candles" },
  { key: "heikin", label: "Heikin Ashi" },
  { key: "line", label: "Line" },
  { key: "area", label: "Area" },
];

const catalog: { key: IndKey; name: string; group: "Overlays" | "Oscillators"; color: string; hint: string }[] = [
  { key: "vol", name: "Volume", group: "Overlays", color: "#5f7469", hint: "Traded size per bar" },
  { key: "ma20", name: "MA 20", group: "Overlays", color: "#f4c45a", hint: "Simple average, 20 bars" },
  { key: "ma50", name: "MA 50", group: "Overlays", color: "#6aa8ff", hint: "Simple average, 50 bars" },
  { key: "ma200", name: "MA 200", group: "Overlays", color: "#c792ea", hint: "Simple average, 200 bars" },
  { key: "ema9", name: "EMA 9", group: "Overlays", color: "#4dff95", hint: "Exponential average, 9 bars" },
  { key: "ema21", name: "EMA 21", group: "Overlays", color: "#ff9f43", hint: "Exponential average, 21 bars" },
  { key: "bb", name: "Bollinger 20, 2", group: "Overlays", color: "#7dd3fc", hint: "Volatility bands around MA 20" },
  { key: "vwap", name: "VWAP", group: "Overlays", color: "#e6ede9", hint: "Volume-weighted price, resets daily (UTC)" },
  { key: "rsi", name: "RSI 14", group: "Oscillators", color: "#c792ea", hint: "Momentum, 0–100, own pane" },
  { key: "macd", name: "MACD 12, 26, 9", group: "Oscillators", color: "#6aa8ff", hint: "Trend momentum, own pane" },
];
const colorOf = Object.fromEntries(catalog.map((c) => [c.key, c.color])) as Record<IndKey, string>;
const defaults: IndKey[] = ["vol", "ema21"];
const PREFS = "velora:chart:v1";

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const fmt = (n: number) => {
  const a = Math.abs(n);
  const max = a >= 1000 ? 1 : a >= 10 ? 2 : 4;
  return n.toLocaleString("en-US", { minimumFractionDigits: Math.min(2, max), maximumFractionDigits: max });
};
const compact = (n: number) => n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 2 });
const span = (seconds: number) => {
  const s = Math.abs(seconds);
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${(s / 3600).toFixed(s < 36000 ? 1 : 0)}h`;
  return `${(s / 86400).toFixed(s < 864000 ? 1 : 0)}d`;
};

function heikin(bars: Candle[]): Candle[] {
  const out: Candle[] = [];
  for (const b of bars) {
    const close = (b.open + b.high + b.low + b.close) / 4;
    const prev = out[out.length - 1];
    const open = prev ? (prev.open + prev.close) / 2 : (b.open + b.close) / 2;
    out.push({ time: b.time, open, close, high: Math.max(b.high, open, close), low: Math.min(b.low, open, close), volume: b.volume });
  }
  return out;
}

type Computed = Partial<Record<IndKey, Record<string, (number | null)[]>>>;
function compute(bars: Candle[], active: IndKey[]): Computed {
  const closes = bars.map((b) => b.close);
  const out: Computed = {};
  for (const key of active) {
    if (key === "ma20") out.ma20 = { v: sma(closes, 20) };
    if (key === "ma50") out.ma50 = { v: sma(closes, 50) };
    if (key === "ma200") out.ma200 = { v: sma(closes, 200) };
    if (key === "ema9") out.ema9 = { v: ema(closes, 9) };
    if (key === "ema21") out.ema21 = { v: ema(closes, 21) };
    if (key === "bb") out.bb = bollinger(closes, 20, 2);
    if (key === "vwap") out.vwap = { v: vwap(bars.map((b) => ({ ...b, volume: b.volume ?? 0 }))) };
    if (key === "rsi") out.rsi = { v: rsi(closes, 14) };
    if (key === "macd") out.macd = macd(closes);
  }
  return out;
}

function loadPrefs(): { kind: Kind; active: IndKey[]; magnet: boolean } {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS) ?? "null");
    if (raw && Array.isArray(raw.active))
      return {
        kind: kinds.some((k) => k.key === raw.kind) ? raw.kind : "candles",
        active: raw.active.filter((k: string) => catalog.some((c) => c.key === k)),
        magnet: Boolean(raw.magnet),
      };
  } catch {}
  return { kind: "candles", active: defaults, magnet: true };
}

function loadDrawings(key: string): Drawing[] {
  try {
    const raw = JSON.parse(localStorage.getItem(`velora:drawings:${key}`) ?? "[]");
    return Array.isArray(raw) ? raw.slice(0, 100) : [];
  } catch {
    return [];
  }
}

/** Small popover anchored to a toolbar button. Closes on outside click or Escape. */
function Menu({ label, title, children, icon }: { label: React.ReactNode; title: string; children: React.ReactNode; icon?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div className={styles.menu} ref={box}>
      <button type="button" className={styles.menuBtn} aria-expanded={open} aria-haspopup="true" title={title} onClick={() => setOpen((o) => !o)}>
        {icon}
        {label}
        <svg viewBox="0 0 10 10" width="8" height="8" aria-hidden="true">
          <path d="m2 3.5 3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div className={styles.panel} role="menu" onClick={(e) => (e.target as HTMLElement).closest("[data-close]") && setOpen(false)}>
          {children}
        </div>
      )}
    </div>
  );
}

const Icon = {
  cursor: <path d="M8 1.5v4M8 10.5v4M1.5 8h4M10.5 8h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />,
  trend: (
    <>
      <path d="m3 13 10-10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="3" cy="13" r="1.6" fill="currentColor" />
      <circle cx="13" cy="3" r="1.6" fill="currentColor" />
    </>
  ),
  hline: (
    <>
      <path d="M1.5 8h13" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="8" cy="8" r="1.8" fill="currentColor" />
    </>
  ),
  measure: <path d="M2 11.5 11.5 2 14 4.5 4.5 14Zm3-1 1.2 1.2M7 8.5l1.7 1.7M9 6.5l1.2 1.2M11 4.5l1.2 1.2" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />,
  magnet: <path d="M4 2.5v5a4 4 0 0 0 8 0v-5M4 5.5h2.5M9.5 5.5H12M6.5 2.5v5a1.5 1.5 0 0 0 3 0v-5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />,
  eye: <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Zm6.5 2a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" fill="none" stroke="currentColor" strokeWidth="1.3" />,
  undo: <path d="M5 5.5H10a3.5 3.5 0 0 1 0 7H6M5 5.5 7.5 3M5 5.5 7.5 8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />,
  trash: <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />,
};
const Svg = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
    {children}
  </svg>
);

/**
 * Trading chart on TradingView Lightweight Charts (attribution logo kept on).
 * Chart types, overlays and oscillator panes, trend / horizontal-line / measure tools with a magnet,
 * log and percent scales, screenshot and full screen. Drawings and preferences stay in this browser.
 * `resetKey` changes when the asset or timeframe changes; otherwise refreshes keep the user's zoom.
 */
export function PerpsChart({
  candles,
  lines,
  label,
  toolbar,
  resetKey,
  storageKey,
  footer,
}: {
  candles: Candle[];
  lines: ChartLine[];
  label: string;
  toolbar?: React.ReactNode;
  resetKey: string;
  storageKey: string;
  footer?: React.ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const main = useRef<ISeriesApi<SeriesType> | null>(null);
  const indSeries = useRef<Partial<Record<IndKey, ISeriesApi<SeriesType>[]>>>({});
  const drawn = useRef<IPriceLine[]>([]);
  const savedRange = useRef<LogicalRange | null>(null);
  const shownKey = useRef("");

  const [prefs, setPrefs] = useState<{ kind: Kind; active: IndKey[]; magnet: boolean }>({ kind: "candles", active: defaults, magnet: true });
  const [ready, setReady] = useState(false);
  const [build, setBuild] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [tool, setTool] = useState<Tool>("cursor");
  const [anchor, setAnchor] = useState<Point | null>(null);
  const [cursor, setCursor] = useState<Point | null>(null);
  const [measure, setMeasure] = useState<{ a: Point; b: Point } | null>(null);
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [hidden, setHidden] = useState(false);
  const [scale, setScale] = useState<Scale>("normal");
  const [autoScale, setAutoScale] = useState(true);
  const [, setFrame] = useState(0);

  const { kind, active, magnet } = prefs;
  const activeKey = active.slice().sort().join(",");

  useEffect(() => {
    setPrefs(loadPrefs());
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready) localStorage.setItem(PREFS, JSON.stringify(prefs));
  }, [prefs, ready]);
  useEffect(() => {
    setDrawings(loadDrawings(storageKey));
    setAnchor(null);
    setMeasure(null);
  }, [storageKey]);
  const saveDrawings = (next: Drawing[]) => {
    setDrawings(next);
    try {
      localStorage.setItem(`velora:drawings:${storageKey}`, JSON.stringify(next));
    } catch {}
  };

  const bars = useMemo(() => [...candles].sort((a, b) => a.time - b.time), [candles]);
  const shown = useMemo(() => (kind === "heikin" ? heikin(bars) : bars), [bars, kind]);
  const computed = useMemo(() => compute(bars, active), [bars, active]);
  const index = useMemo(() => new Map(bars.map((b, i) => [b.time, i])), [bars]);

  // Live values read by chart event handlers, which are bound once per chart build.
  const live = useRef({ tool, anchor, magnet, bars, index, measure });
  live.current = { tool, anchor, magnet, bars, index, measure };

  /** Snap a click or hover to a bar and, with the magnet on, to that bar's nearest open, high, low or close. */
  const pointAt = (param: MouseEventParams<Time>): Point | null => {
    const s = main.current;
    if (!s || !param.point) return null;
    const raw = s.coordinateToPrice(param.point.y);
    if (raw == null) return null;
    const { bars: b, index: idx, magnet: m } = live.current;
    let time: number | null = typeof param.time === "number" ? (param.time as number) : null;
    if (time == null) {
      const logical = param.logical ?? null;
      if (logical == null || b.length === 0) return null;
      time = b[Math.max(0, Math.min(b.length - 1, Math.round(logical)))].time;
    }
    let price = raw as number;
    const bar = b[idx.get(time) ?? -1];
    if (m && bar) price = [bar.open, bar.high, bar.low, bar.close].reduce((best, v) => (Math.abs(v - price) < Math.abs(best - price) ? v : best), bar.close);
    return { time, price };
  };

  // Build the chart: main series, indicator series and panes. Rebuilt when the type or indicator set changes.
  useEffect(() => {
    const el = host.current;
    if (!el || !ready) return;
    const up = css("--color-yes-text") || "#4dff95";
    const down = css("--color-no") || "#ff6b57";
    const muted = css("--color-muted") || "#93a39b";
    const c = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: muted,
        fontFamily: css("--font-sans") || "sans-serif",
        fontSize: 11,
        attributionLogo: true,
        panes: { separatorColor: "rgba(238,243,236,0.08)", separatorHoverColor: "rgba(0,255,106,0.25)", enableResize: true },
      },
      grid: { vertLines: { color: "rgba(238,243,236,0.035)" }, horzLines: { color: "rgba(238,243,236,0.045)" } },
      rightPriceScale: { borderColor: "rgba(238,243,236,0.1)", scaleMargins: { top: 0.1, bottom: 0.1 } },
      timeScale: { borderColor: "rgba(238,243,236,0.1)", timeVisible: true, secondsVisible: false, rightOffset: 6, barSpacing: 8, minBarSpacing: 1.5 },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "rgba(238,243,236,0.35)", style: LineStyle.Dashed, labelBackgroundColor: "#1c2a23" },
        horzLine: { color: "rgba(238,243,236,0.35)", style: LineStyle.Dashed, labelBackgroundColor: "#1c2a23" },
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true, axisDoubleClickReset: true },
    });

    const quiet = { lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false } as const;
    main.current =
      kind === "line"
        ? c.addSeries(LineSeries, { color: up, lineWidth: 2, crosshairMarkerRadius: 4 })
        : kind === "area"
          ? c.addSeries(AreaSeries, { lineColor: up, lineWidth: 2, topColor: "rgba(0,255,106,0.2)", bottomColor: "rgba(0,255,106,0)" })
          : kind === "hollow"
            ? c.addSeries(CandlestickSeries, { upColor: "rgba(0,0,0,0)", downColor: down, borderVisible: true, borderUpColor: up, borderDownColor: down, wickUpColor: up, wickDownColor: down })
            : c.addSeries(CandlestickSeries, { upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false });

    const made: Partial<Record<IndKey, ISeriesApi<SeriesType>[]>> = {};
    const line = (_key: IndKey, color: string, pane = 0, extra: object = {}) => c.addSeries(LineSeries, { color, lineWidth: 1, ...quiet, ...extra }, pane);
    let pane = 0;
    for (const key of active) {
      if (key === "vol") {
        const s = c.addSeries(HistogramSeries, { priceScaleId: "vol", priceFormat: { type: "volume" }, ...quiet });
        s.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
        made.vol = [s];
      } else if (key === "bb") made.bb = [line(key, colorOf.bb), line(key, "rgba(125,211,252,0.55)", 0, { lineStyle: LineStyle.Dotted }), line(key, colorOf.bb)];
      else if (key === "vwap") made.vwap = [line(key, colorOf.vwap, 0, { lineStyle: LineStyle.Dashed })];
      else if (key === "rsi") {
        pane += 1;
        const s = line(key, colorOf.rsi, pane, { lastValueVisible: true });
        s.createPriceLine({ price: 70, color: "rgba(255,107,87,0.45)", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: "" });
        s.createPriceLine({ price: 30, color: "rgba(0,255,106,0.45)", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: "" });
        s.applyOptions({ autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }) });
        made.rsi = [s];
      } else if (key === "macd") {
        pane += 1;
        made.macd = [
          c.addSeries(HistogramSeries, { ...quiet }, pane),
          line(key, colorOf.macd, pane, { lastValueVisible: true }),
          line(key, "#ff9f43", pane),
        ];
      } else made[key] = [line(key, colorOf[key])];
    }
    const panes = c.panes();
    panes[0]?.setStretchFactor(1);
    for (let i = 1; i < panes.length; i++) panes[i].setStretchFactor(0.24);

    indSeries.current = made;
    chart.current = c;

    const onMove = (param: MouseEventParams<Time>) => {
      const t = typeof param.time === "number" ? param.time : null;
      setHoverIdx(t != null ? (live.current.index.get(t) ?? null) : null);
      const { tool: tl, anchor: a } = live.current;
      if (tl === "cursor" || !a) return;
      const p = pointAt(param);
      if (!p) return;
      // Only React state here: changing chart data inside the chart's own crosshair event re-enters it.
      setCursor((c) => (c && c.time === p.time && c.price === p.price ? c : p));
    };
    const onClick = (param: MouseEventParams<Time>) => {
      const { tool: tl, anchor: a, measure: m } = live.current;
      if (tl === "cursor") return;
      const p = pointAt(param);
      if (!p) return;
      if (tl === "hline") {
        setDrawings((d) => {
          const next = [...d, { id: Date.now(), kind: "hline" as const, price: p.price }];
          try {
            localStorage.setItem(`velora:drawings:${storageKey}`, JSON.stringify(next));
          } catch {}
          return next;
        });
        setTool("cursor");
        return;
      }
      if (tl === "measure") {
        if (m && !a) {
          setMeasure(null);
          return;
        }
        if (!a) {
          setAnchor(p);
          setCursor(p);
          setMeasure(null);
        } else {
          setMeasure({ a, b: p });
          setAnchor(null);
        }
        return;
      }
      if (!a) {
        setAnchor(p);
        setCursor(p);
        return;
      }
      if (p.time !== a.time)
        setDrawings((d) => {
          const next = [...d, { id: Date.now(), kind: "trend" as const, a, b: p }];
          try {
            localStorage.setItem(`velora:drawings:${storageKey}`, JSON.stringify(next));
          } catch {}
          return next;
        });
      setAnchor(null);
      setTool("cursor");
    };
    const redraw = () => setFrame((f) => f + 1);
    c.subscribeCrosshairMove(onMove);
    c.subscribeClick(onClick);
    c.timeScale().subscribeVisibleLogicalRangeChange(redraw);
    setBuild((b) => b + 1);
    return () => {
      savedRange.current = c.timeScale().getVisibleLogicalRange();
      c.unsubscribeCrosshairMove(onMove);
      c.unsubscribeClick(onClick);
      c.timeScale().unsubscribeVisibleLogicalRangeChange(redraw);
      c.remove();
      chart.current = null;
      main.current = null;
      indSeries.current = {};
      drawn.current = [];
    };
  }, [kind, activeKey, ready, storageKey]);

  // Data for every series. A new asset or timeframe shows the latest ~150 bars; refreshes keep the current view.
  useEffect(() => {
    const c = chart.current;
    const s = main.current;
    if (!c || !s || shown.length === 0) return;
    const ts = c.timeScale();
    const keep = shownKey.current === resetKey ? (ts.getVisibleLogicalRange() ?? savedRange.current) : null;
    const t = (time: number) => time as UTCTimestamp;
    if (kind === "line" || kind === "area") s.setData(shown.map((b) => ({ time: t(b.time), value: b.close })));
    else s.setData(shown.map((b) => ({ time: t(b.time), open: b.open, high: b.high, low: b.low, close: b.close })));

    const series = (values: (number | null)[]) =>
      values.flatMap((v, i) => (v == null ? [] : [{ time: t(bars[i].time), value: v }]));
    const made = indSeries.current;
    for (const key of Object.keys(made) as IndKey[]) {
      const list = made[key]!;
      const data = computed[key];
      if (key === "vol")
        list[0].setData(
          bars.map((b) => ({ time: t(b.time), value: b.volume ?? 0, color: b.close >= b.open ? "rgba(0,255,106,0.28)" : "rgba(255,107,87,0.28)" })),
        );
      else if (key === "bb" && data) {
        list[0].setData(series(data.upper));
        list[1].setData(series(data.mid));
        list[2].setData(series(data.lower));
      } else if (key === "macd" && data) {
        list[0].setData(
          data.hist.flatMap((v, i) => (v == null ? [] : [{ time: t(bars[i].time), value: v, color: v >= 0 ? "rgba(0,255,106,0.45)" : "rgba(255,107,87,0.45)" }])),
        );
        list[1].setData(series(data.line));
        list[2].setData(series(data.signal));
      } else if (data) list[0].setData(series(data.v));
    }

    if (keep) ts.setVisibleLogicalRange(keep);
    else ts.setVisibleLogicalRange({ from: Math.max(0, shown.length - 150), to: shown.length + 6 });
    shownKey.current = resetKey;
    setFrame((f) => f + 1);
  }, [shown, bars, computed, kind, resetKey, build]);

  // Position levels and saved drawings.
  useEffect(() => {
    const c = chart.current;
    const s = main.current;
    if (!c || !s || bars.length === 0) return;
    for (const l of drawn.current) s.removePriceLine(l);
    drawn.current = lines
      .filter((l) => Number.isFinite(l.price) && l.price > 0)
      .map((l) => s.createPriceLine({ price: l.price, color: l.color, title: l.title, lineWidth: 1, lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid, axisLabelVisible: true }));
    if (hidden) return;
    for (const d of drawings)
      if (d.kind === "hline")
        drawn.current.push(s.createPriceLine({ price: d.price, color: "#f4c45a", lineWidth: 1, lineStyle: LineStyle.Solid, axisLabelVisible: true, title: "" }));
  }, [lines, drawings, hidden, bars, build]);

  // Price scale mode and auto-scale.
  useEffect(() => {
    main.current?.priceScale().applyOptions({
      mode: scale === "log" ? PriceScaleMode.Logarithmic : scale === "percent" ? PriceScaleMode.Percentage : PriceScaleMode.Normal,
      autoScale,
    });
  }, [scale, autoScale, build]);

  // Magnet snaps the crosshair to candle values too.
  useEffect(() => {
    chart.current?.applyOptions({ crosshair: { mode: magnet && tool !== "cursor" ? CrosshairMode.MagnetOHLC : CrosshairMode.Normal } });
  }, [magnet, tool, build]);

  // Escape cancels a drawing in progress, then leaves full screen.
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (anchor || tool !== "cursor") {
        setAnchor(null);
        setTool("cursor");
      } else if (expanded) setExpanded(false);
    };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [anchor, tool, expanded]);

  useEffect(() => {
    if (!expanded) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [expanded]);

  const pick = (t: Tool) => {
    setAnchor(null);
    if (t !== "measure") setMeasure(null);
    setTool((cur) => (cur === t ? "cursor" : t));
  };
  const toggle = (key: IndKey) =>
    setPrefs((p) => ({ ...p, active: p.active.includes(key) ? p.active.filter((k) => k !== key) : [...p.active, key] }));

  const zoom = (factor: number) => {
    const ts = chart.current?.timeScale();
    const range = ts?.getVisibleLogicalRange();
    if (!ts || !range) return;
    const right = range.to;
    const width = Math.max(10, (range.to - range.from) * factor);
    ts.setVisibleLogicalRange({ from: right - width, to: right });
  };
  const fit = () => {
    const ts = chart.current?.timeScale();
    if (ts && shown.length) ts.setVisibleLogicalRange({ from: Math.max(0, shown.length - 150), to: shown.length + 6 });
    setAutoScale(true);
  };
  const snapshot = () => {
    const canvas = chart.current?.takeScreenshot(true, false);
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `velora-${resetKey.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  };

  const i = hoverIdx ?? bars.length - 1;
  const bar = shown[i] ?? null;
  const change = bar ? ((bar.close - bar.open) / bar.open) * 100 : 0;
  const val = (key: IndKey, part = "v") => {
    const v = computed[key]?.[part]?.[i];
    return v == null ? "–" : key === "rsi" ? v.toFixed(1) : fmt(v);
  };

  // Trend lines (saved, and the one being drawn) as an SVG layer in chart pixels. Ends snap to the bar at or before them,
  // so drawings made on one timeframe still sit right on another.
  const snap = (time: number) => {
    if (bars.length === 0) return time;
    if (time <= bars[0].time) return bars[0].time;
    let lo = 0;
    let hi = bars.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (bars[mid].time <= time) lo = mid;
      else hi = mid - 1;
    }
    return bars[lo].time;
  };
  const xy = (q: Point) => {
    const x = chart.current?.timeScale().timeToCoordinate(snap(q.time) as UTCTimestamp);
    const y = main.current?.priceToCoordinate(q.price);
    return x == null || y == null ? null : { x, y };
  };
  const segments: { key: string; a: { x: number; y: number }; b: { x: number; y: number }; draft?: boolean }[] = [];
  if (chart.current && main.current) {
    if (!hidden)
      for (const d of drawings) {
        if (d.kind !== "trend") continue;
        const a = xy(d.a);
        const b = xy(d.b);
        if (a && b) segments.push({ key: String(d.id), a, b });
      }
    if (tool === "trend" && anchor && cursor) {
      const a = xy(anchor);
      const b = xy(cursor);
      if (a && b) segments.push({ key: "draft", a, b, draft: true });
    }
  }

  // Measure box between two points, in pixels.
  const live2 = measure ?? (tool === "measure" && anchor && cursor ? { a: anchor, b: cursor } : null);
  let box: { left: number; top: number; width: number; height: number; up: boolean; text: string } | null = null;
  if (live2 && chart.current && main.current) {
    const ts = chart.current.timeScale();
    const x1 = ts.timeToCoordinate(live2.a.time as UTCTimestamp);
    const x2 = ts.timeToCoordinate(live2.b.time as UTCTimestamp);
    const y1 = main.current.priceToCoordinate(live2.a.price);
    const y2 = main.current.priceToCoordinate(live2.b.price);
    if (x1 != null && x2 != null && y1 != null && y2 != null) {
      const diff = live2.b.price - live2.a.price;
      const n = Math.abs((index.get(live2.b.time) ?? 0) - (index.get(live2.a.time) ?? 0));
      box = {
        left: Math.min(x1, x2),
        top: Math.min(y1, y2),
        width: Math.max(1, Math.abs(x2 - x1)),
        height: Math.max(1, Math.abs(y2 - y1)),
        up: diff >= 0,
        text: `${diff >= 0 ? "+" : ""}${fmt(diff)} (${diff >= 0 ? "+" : ""}${((diff / live2.a.price) * 100).toFixed(2)}%) · ${n} bars, ${span(live2.b.time - live2.a.time)}`,
      };
    }
  }

  const overlays = active.filter((k) => k !== "rsi" && k !== "macd" && k !== "vol");
  const tools: { key: Tool; label: string; hint: string }[] = [
    { key: "cursor", label: "Crosshair", hint: "Crosshair" },
    { key: "trend", label: "Trend line", hint: "Trend line: click two points" },
    { key: "hline", label: "Horizontal line", hint: "Horizontal line: click a price" },
    { key: "measure", label: "Measure", hint: "Measure: click start and end" },
  ];

  return (
    <div className={styles.wrap} data-expanded={expanded || undefined}>
      <div className={styles.tools}>
        {toolbar}
        <Menu
          title="Chart type"
          label={<span className={styles.menuText}>{kinds.find((k) => k.key === kind)?.label}</span>}
          icon={
            <Svg>
              <path d="M4.5 2v12M11.5 2v12" stroke="currentColor" strokeWidth="1.2" />
              <rect x="2.8" y="4.5" width="3.4" height="6" rx=".6" fill="currentColor" />
              <rect x="9.8" y="6" width="3.4" height="4.5" rx=".6" fill="none" stroke="currentColor" strokeWidth="1.2" />
            </Svg>
          }
        >
          {kinds.map((k) => (
            <button key={k.key} type="button" role="menuitemradio" aria-checked={kind === k.key} data-close onClick={() => setPrefs((p) => ({ ...p, kind: k.key }))}>
              {k.label}
            </button>
          ))}
        </Menu>
        <Menu
          title="Indicators"
          label={
            <span className={styles.menuText}>
              Indicators{active.length ? <i className={styles.count}>{active.length}</i> : null}
            </span>
          }
          icon={
            <Svg>
              <path d="M1.5 12.5c2-5 3.5-7 5-3s3 2 4-2 2.5-4 4-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </Svg>
          }
        >
          {(["Overlays", "Oscillators"] as const).map((g) => (
            <div key={g} className={styles.panelGroup}>
              <p>{g}</p>
              {catalog
                .filter((c) => c.group === g)
                .map((c) => (
                  <button key={c.key} type="button" role="menuitemcheckbox" aria-checked={active.includes(c.key)} onClick={() => toggle(c.key)} title={c.hint}>
                    <span className={styles.swatch} style={{ background: c.color }} />
                    <span>{c.name}</span>
                    <small>{c.hint}</small>
                  </button>
                ))}
            </div>
          ))}
          {active.length > 0 && (
            <button type="button" className={styles.panelReset} data-close onClick={() => setPrefs((p) => ({ ...p, active: [] }))}>
              Remove all indicators
            </button>
          )}
        </Menu>
        <div className={styles.group} role="group" aria-label="Zoom">
          <button type="button" onClick={() => zoom(0.7)} aria-label="Zoom in" title="Zoom in">
            <Svg>
              <path d="M8 3.5v9M3.5 8h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </Svg>
          </button>
          <button type="button" onClick={() => zoom(1.4)} aria-label="Zoom out" title="Zoom out">
            <Svg>
              <path d="M3.5 8h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </Svg>
          </button>
          <button type="button" onClick={fit} aria-label="Reset view" title="Reset view">
            <Svg>
              <path d="M3 8a5 5 0 1 0 1.5-3.6M3 2.5v2.5h2.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </button>
        </div>
        <div className={styles.group}>
          <button type="button" onClick={snapshot} aria-label="Save chart image" title="Save chart image (PNG)">
            <Svg>
              <path d="M2 5.5h2.5L6 3.5h4l1.5 2H14v7.5H2Z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
              <circle cx="8" cy="9" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.3" />
            </Svg>
          </button>
          <button type="button" onClick={() => setExpanded((e) => !e)} aria-label={expanded ? "Exit full screen" : "Full screen"} title={expanded ? "Exit full screen (Esc)" : "Full screen"}>
            <Svg>
              {expanded ? (
                <path d="M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              ) : (
                <path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              )}
            </Svg>
          </button>
        </div>
      </div>

      <div className={styles.body}>
        <div className={styles.rail} role="toolbar" aria-label="Drawing tools" aria-orientation="vertical">
          {tools.map((t) => (
            <button key={t.key} type="button" aria-pressed={tool === t.key} onClick={() => pick(t.key)} aria-label={t.label} title={t.hint}>
              <Svg>{Icon[t.key]}</Svg>
            </button>
          ))}
          <span className={styles.railSep} />
          <button type="button" aria-pressed={magnet} onClick={() => setPrefs((p) => ({ ...p, magnet: !p.magnet }))} aria-label="Magnet" title="Magnet: snap drawings to open, high, low or close">
            <Svg>{Icon.magnet}</Svg>
          </button>
          <button type="button" aria-pressed={hidden} onClick={() => setHidden((h) => !h)} aria-label={hidden ? "Show drawings" : "Hide drawings"} title={hidden ? "Show drawings" : "Hide drawings"}>
            <Svg>{Icon.eye}</Svg>
          </button>
          <button type="button" disabled={drawings.length === 0} onClick={() => saveDrawings(drawings.slice(0, -1))} aria-label="Undo last drawing" title="Undo last drawing">
            <Svg>{Icon.undo}</Svg>
          </button>
          <button
            type="button"
            disabled={drawings.length === 0 && !measure}
            onClick={() => {
              saveDrawings([]);
              setMeasure(null);
            }}
            aria-label="Remove all drawings"
            title="Remove all drawings"
          >
            <Svg>{Icon.trash}</Svg>
          </button>
        </div>

        <div className={styles.stage} data-tool={tool}>
          {bar && (
            <div className={styles.legend} aria-live="off">
              <p>
                <span>O <b className="num">{fmt(bar.open)}</b></span>
                <span>H <b className="num">{fmt(bar.high)}</b></span>
                <span>L <b className="num">{fmt(bar.low)}</b></span>
                <span>C <b className="num">{fmt(bar.close)}</b></span>
                <span data-tone={change >= 0 ? "up" : "down"} className="num">
                  {change >= 0 ? "+" : ""}
                  {change.toFixed(2)}%
                </span>
                {active.includes("vol") && bars[i]?.volume != null && (
                  <span>
                    Vol <b className="num">{compact(bars[i].volume!)}</b>
                  </span>
                )}
              </p>
              {overlays.length > 0 && (
                <p>
                  {overlays.map((k) => (
                    <span key={k} className={styles.ind}>
                      <i style={{ background: colorOf[k] }} />
                      {catalog.find((c) => c.key === k)?.name}{" "}
                      <b className="num">{k === "bb" ? `${val("bb", "upper")} / ${val("bb", "lower")}` : val(k)}</b>
                      <button type="button" onClick={() => toggle(k)} aria-label={`Remove ${catalog.find((c) => c.key === k)?.name}`}>
                        ×
                      </button>
                    </span>
                  ))}
                </p>
              )}
              {(active.includes("rsi") || active.includes("macd")) && (
                <p>
                  {active.includes("rsi") && (
                    <span className={styles.ind}>
                      <i style={{ background: colorOf.rsi }} />
                      RSI 14 <b className="num">{val("rsi")}</b>
                      <button type="button" onClick={() => toggle("rsi")} aria-label="Remove RSI">
                        ×
                      </button>
                    </span>
                  )}
                  {active.includes("macd") && (
                    <span className={styles.ind}>
                      <i style={{ background: colorOf.macd }} />
                      MACD <b className="num">{val("macd", "line")}</b> <b className="num" style={{ color: "#ff9f43" }}>{val("macd", "signal")}</b>
                      <button type="button" onClick={() => toggle("macd")} aria-label="Remove MACD">
                        ×
                      </button>
                    </span>
                  )}
                </p>
              )}
            </div>
          )}
          {tool !== "cursor" && (
            <p className={styles.hint} role="status">
              {tool === "hline" ? "Click a price to place a line" : anchor ? "Click the end point" : "Click the start point"} · Esc to cancel
            </p>
          )}
          <div ref={host} className={styles.canvas} role="img" aria-label={`${label}. Scroll or pinch to zoom, drag to pan.`} />
          {segments.length > 0 && (
            <svg className={styles.overlay} aria-hidden="true">
              {segments.map((g) => (
                <g key={g.key}>
                  <line x1={g.a.x} y1={g.a.y} x2={g.b.x} y2={g.b.y} stroke="#f4c45a" strokeWidth="2" strokeDasharray={g.draft ? "6 4" : undefined} />
                  <circle cx={g.a.x} cy={g.a.y} r="3" fill="#f4c45a" />
                  <circle cx={g.b.x} cy={g.b.y} r="3" fill="#f4c45a" />
                </g>
              ))}
            </svg>
          )}
          {box && (
            <div className={styles.measure} data-up={box.up || undefined} style={{ left: box.left, top: box.top, width: box.width, height: box.height }}>
              <span>{box.text}</span>
            </div>
          )}
        </div>
      </div>

      <div className={styles.foot}>
        {footer}
        <div className={styles.scales} role="group" aria-label="Price scale">
          <button type="button" aria-pressed={scale === "percent"} onClick={() => setScale((s) => (s === "percent" ? "normal" : "percent"))} title="Percent scale">
            %
          </button>
          <button type="button" aria-pressed={scale === "log"} onClick={() => setScale((s) => (s === "log" ? "normal" : "log"))} title="Logarithmic scale">
            log
          </button>
          <button type="button" aria-pressed={autoScale} onClick={() => setAutoScale((a) => !a)} title="Auto-fit the price scale">
            auto
          </button>
        </div>
      </div>
    </div>
  );
}
