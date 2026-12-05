"use client";

import { useEffect, useState } from "react";

export type Candle = { time: number; open: number; high: number; low: number; close: number };
export type FloorLite = {
  id: string;
  name: string;
  asset: "SOL" | "ETH" | "BTC";
  kind: "floor" | "ceiling";
  status: string;
  endAt: string;
  livePrice: number | null;
  strike: number | null;
  fair: number | null;
  evidence: { price: number; at: string; conditionMet: boolean } | null;
  onChainWinner: "yes" | "no" | null;
};

type Result<T> = { ok: true; value: T } | { ok: false; reason: string };

// One request per resource per page view, shared by every chapter that needs it.
const cache = new Map<string, Promise<Result<unknown>>>();

function load<T>(key: string, url: string, pick: (body: Record<string, unknown>) => T | null, fallback: string) {
  if (!cache.has(key)) {
    cache.set(
      key,
      fetch(url, { cache: "no-store" })
        .then((r) => r.json())
        .then((body: Record<string, unknown>): Result<unknown> => {
          const value = pick(body);
          return value != null ? { ok: true, value } : { ok: false, reason: fallback };
        })
        .catch((): Result<unknown> => ({ ok: false, reason: fallback }))
        .then((result) => {
          // Never keep a failure: the next caller (or the retry below) asks again.
          if (!result.ok) cache.delete(key);
          return result;
        }),
    );
  }
  return cache.get(key) as Promise<Result<T>>;
}

function useResource<T>(key: string, url: string, pick: (body: Record<string, unknown>) => T | null, fallback: string) {
  const [state, setState] = useState<Result<T> | null>(null);
  useEffect(() => {
    let live = true;
    let retry: number | undefined;
    load(key, url, pick, fallback).then((r) => {
      if (!live) return;
      setState(r);
      // One quiet retry: upstream APIs time out now and then.
      if (!r.ok) retry = window.setTimeout(() => load(key, url, pick, fallback).then((again) => live && setState(again)), 4_000);
    });
    return () => {
      live = false;
      clearTimeout(retry);
    };
    // The loader is keyed by `key`; pick and fallback are static per call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, url]);
  return state;
}

/** 30 daily candles from CoinGecko (via /api/candles) for one perps asset. */
export const useCandles = (asset: "SOL" | "ETH" | "BTC") =>
  useResource<{ candles: Candle[]; observedAt: string }>(
    `candles:${asset}`,
    `/api/candles?asset=${asset}&days=30`,
    (b) => (b.available && Array.isArray(b.candles) && b.candles.length > 1 ? { candles: b.candles as Candle[], observedAt: String(b.observedAt) } : null),
    "Price history is unavailable right now.",
  );

/** Jupiter's live reference prices, the same feed the perps terminal uses. */
export const usePerpPrices = () =>
  useResource<{ prices: Record<string, number>; observedAt: string }>(
    "perps:prices",
    "/api/perps/prices",
    (b) => (b.prices ? { prices: b.prices as Record<string, number>, observedAt: String(b.observedAt) } : null),
    "Live prices are unavailable right now.",
  );

/** Every PREDICT threshold market with Velora's CoinGecko fair value. */
export const useFloors = () =>
  useResource<FloorLite[]>("floors", "/api/floors", (b) => (Array.isArray(b.floors) ? (b.floors as FloorLite[]) : null), "Floors are unavailable right now.");

export const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n >= 1000 ? 0 : 2 });
export const utcTime = (iso: string) => new Date(iso).toISOString().slice(11, 16) + " UTC";
