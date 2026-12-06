export const intervals = ["1m", "5m", "15m", "1h", "4h", "1d"] as const;
export type Interval = (typeof intervals)[number];

export const intervalLabel: Record<Interval, string> = { "1m": "1m", "5m": "5m", "15m": "15m", "1h": "1h", "4h": "4h", "1d": "1D" };

/** Seconds per bar, used to roll the live price into the current candle. */
export const intervalSeconds: Record<Interval, number> = { "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14400, "1d": 86400 };

/** How often the chart refreshes its candles from the server. */
export const intervalRefreshMs: Record<Interval, number> = { "1m": 10_000, "5m": 20_000, "15m": 45_000, "1h": 90_000, "4h": 180_000, "1d": 600_000 };
