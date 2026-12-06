"use client";

import { useEffect, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from "lightweight-charts";
import styles from "./chart.module.css";

export type Candle = { time: number; open: number; high: number; low: number; close: number };
export type ChartLine = { price: number; color: string; title: string; dashed?: boolean };
type Kind = "candles" | "line";

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const fmt = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: n >= 1000 ? 1 : n >= 10 ? 2 : 4 });

/**
 * Candles from CoinGecko on TradingView Lightweight Charts (attribution logo kept on).
 * Crosshair readout, wheel and drag zoom, zoom buttons, candles or line, and a full-screen mode.
 * `lines` are horizontal levels: live position entry and liquidation, and the order being drafted.
 */
export function PerpsChart({ candles, lines, label, toolbar }: { candles: Candle[]; lines: ChartLine[]; label: string; toolbar?: React.ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<"Candlestick"> | ISeriesApi<"Line"> | null>(null);
  const drawn = useRef<IPriceLine[]>([]);
  const [kind, setKind] = useState<Kind>("candles");
  const [expanded, setExpanded] = useState(false);
  const [hover, setHover] = useState<Candle | null>(null);
  const byTime = useRef(new Map<number, Candle>());

  // Chart and series. Rebuilt when the series kind changes.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const up = css("--color-yes-text") || "#4dff95";
    const down = css("--color-no") || "#ff6b57";
    const c = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: css("--color-muted") || "#93a39b",
        fontFamily: css("--font-sans") || "sans-serif",
        fontSize: 11,
        attributionLogo: true,
      },
      grid: { vertLines: { color: "rgba(238,243,236,0.035)" }, horzLines: { color: "rgba(238,243,236,0.045)" } },
      rightPriceScale: { borderColor: "rgba(238,243,236,0.1)", scaleMargins: { top: 0.12, bottom: 0.08 } },
      timeScale: { borderColor: "rgba(238,243,236,0.1)", timeVisible: true, rightOffset: 4, barSpacing: 7, minBarSpacing: 2 },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "rgba(238,243,236,0.35)", style: LineStyle.Dashed, labelBackgroundColor: "#1c2a23" },
        horzLine: { color: "rgba(238,243,236,0.35)", style: LineStyle.Dashed, labelBackgroundColor: "#1c2a23" },
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true, axisDoubleClickReset: true },
    });
    series.current =
      kind === "candles"
        ? c.addSeries(CandlestickSeries, { upColor: up, downColor: down, wickUpColor: up, wickDownColor: down, borderVisible: false })
        : c.addSeries(LineSeries, { color: up, lineWidth: 2, crosshairMarkerRadius: 4 });
    c.subscribeCrosshairMove((param) => {
      const t = typeof param.time === "number" ? param.time : null;
      setHover(t != null ? (byTime.current.get(t) ?? null) : null);
    });
    chart.current = c;
    return () => {
      c.remove();
      chart.current = null;
      series.current = null;
      drawn.current = [];
    };
  }, [kind]);

  // Data. Fits the whole range once per new data set; the user's zoom is kept after that.
  useEffect(() => {
    const s = series.current;
    if (!s) return;
    byTime.current = new Map(candles.map((k) => [k.time, k]));
    if (kind === "candles") (s as ISeriesApi<"Candlestick">).setData(candles.map((k) => ({ ...k, time: k.time as UTCTimestamp })));
    else (s as ISeriesApi<"Line">).setData(candles.map((k) => ({ time: k.time as UTCTimestamp, value: k.close })));
    chart.current?.timeScale().fitContent();
  }, [candles, kind]);

  // Entry and liquidation levels.
  useEffect(() => {
    const s = series.current;
    if (!s) return;
    for (const line of drawn.current) s.removePriceLine(line);
    drawn.current = lines
      .filter((l) => Number.isFinite(l.price) && l.price > 0)
      .map((l) =>
        s.createPriceLine({ price: l.price, color: l.color, title: l.title, lineWidth: 1, lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid, axisLabelVisible: true }),
      );
  }, [lines, candles, kind]);

  useEffect(() => {
    if (!expanded) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setExpanded(false);
    document.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", esc);
      document.body.style.overflow = "";
    };
  }, [expanded]);

  const zoom = (factor: number) => {
    const ts = chart.current?.timeScale();
    const range = ts?.getVisibleLogicalRange();
    if (!ts || !range) return;
    const mid = (range.from + range.to) / 2;
    const half = Math.max(5, ((range.to - range.from) / 2) * factor);
    ts.setVisibleLogicalRange({ from: mid - half, to: mid + half });
  };

  const shown = hover ?? candles[candles.length - 1] ?? null;
  const change = shown ? ((shown.close - shown.open) / shown.open) * 100 : 0;

  return (
    <div className={styles.wrap} data-expanded={expanded || undefined}>
      <div className={styles.tools}>
        {toolbar}
        <div className={styles.group} role="group" aria-label="Chart type">
          <button type="button" aria-pressed={kind === "candles"} onClick={() => setKind("candles")} aria-label="Candles" title="Candles">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M4.5 2v12M11.5 2v12" stroke="currentColor" strokeWidth="1.2" />
              <rect x="2.8" y="4.5" width="3.4" height="6" rx=".6" fill="currentColor" />
              <rect x="9.8" y="6" width="3.4" height="4.5" rx=".6" fill="none" stroke="currentColor" strokeWidth="1.2" />
            </svg>
          </button>
          <button type="button" aria-pressed={kind === "line"} onClick={() => setKind("line")} aria-label="Line" title="Line">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="m1.5 12 4-4.5 3 2.5 5.5-6.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        <div className={styles.group} role="group" aria-label="Zoom">
          <button type="button" onClick={() => zoom(0.7)} aria-label="Zoom in" title="Zoom in">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M8 3.5v9M3.5 8h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
          <button type="button" onClick={() => zoom(1.4)} aria-label="Zoom out" title="Zoom out">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M3.5 8h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
          <button type="button" onClick={() => chart.current?.timeScale().fitContent()} aria-label="Reset zoom" title="Reset zoom">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M3 8a5 5 0 1 0 1.5-3.6M3 2.5v2.5h2.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        <button type="button" className={styles.expand} onClick={() => setExpanded((e) => !e)} aria-label={expanded ? "Exit full screen" : "Full screen"} title={expanded ? "Exit full screen (Esc)" : "Full screen"}>
          {expanded ? (
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>
      </div>
      {shown && (
        <p className={styles.legend} aria-live="off">
          <span>O <b className="num">{fmt(shown.open)}</b></span>
          <span>H <b className="num">{fmt(shown.high)}</b></span>
          <span>L <b className="num">{fmt(shown.low)}</b></span>
          <span>C <b className="num">{fmt(shown.close)}</b></span>
          <span data-tone={change >= 0 ? "up" : "down"} className="num">
            {change >= 0 ? "+" : ""}
            {change.toFixed(2)}%
          </span>
        </p>
      )}
      <div ref={host} className={styles.canvas} role="img" aria-label={`${label}. Scroll or pinch to zoom, drag to pan.`} />
    </div>
  );
}
