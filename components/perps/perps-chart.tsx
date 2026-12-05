"use client";

import { useEffect, useRef } from "react";
import { CandlestickSeries, ColorType, LineStyle, createChart, type IChartApi, type IPriceLine, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";

export type Candle = { time: number; open: number; high: number; low: number; close: number };
export type ChartLine = { price: number; color: string; title: string; dashed?: boolean };

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/**
 * Candles from CoinGecko on TradingView Lightweight Charts (attribution logo kept on).
 * `lines` are horizontal levels: live position entry and liquidation, and the order being drafted.
 */
export function PerpsChart({ candles, lines, label }: { candles: Candle[]; lines: ChartLine[]; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const drawn = useRef<IPriceLine[]>([]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const up = css("--color-yes-text") || "#5cf0a2";
    const down = css("--color-no") || "#ff6b57";
    const c = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: css("--color-muted") || "#8a8578",
        fontFamily: css("--font-mono") || "monospace",
        fontSize: 11,
        attributionLogo: true,
      },
      grid: { vertLines: { color: "rgba(238,243,236,0.04)" }, horzLines: { color: "rgba(238,243,236,0.05)" } },
      rightPriceScale: { borderColor: "rgba(238,243,236,0.12)" },
      timeScale: { borderColor: "rgba(238,243,236,0.12)", timeVisible: true },
      crosshair: { horzLine: { labelBackgroundColor: "#1d2e27" }, vertLine: { labelBackgroundColor: "#1d2e27" } },
    });
    series.current = c.addSeries(CandlestickSeries, {
      upColor: up,
      downColor: down,
      wickUpColor: up,
      wickDownColor: down,
      borderVisible: false,
    });
    chart.current = c;
    return () => {
      c.remove();
      chart.current = null;
      series.current = null;
      drawn.current = [];
    };
  }, []);

  useEffect(() => {
    series.current?.setData(candles.map((k) => ({ ...k, time: k.time as UTCTimestamp })));
    chart.current?.timeScale().fitContent();
  }, [candles]);

  useEffect(() => {
    const s = series.current;
    if (!s) return;
    for (const line of drawn.current) s.removePriceLine(line);
    drawn.current = lines
      .filter((l) => Number.isFinite(l.price) && l.price > 0)
      .map((l) =>
        s.createPriceLine({
          price: l.price,
          color: l.color,
          title: l.title,
          lineWidth: 1,
          lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid,
          axisLabelVisible: true,
        }),
      );
  }, [lines, candles]);

  return <div ref={host} role="img" aria-label={label} style={{ width: "100%", height: "100%" }} />;
}
