/**
 * Velora points, worked out from real, confirmed activity only. They are a record of use inside the
 * app: no token, no cash value.
 */
export const pointRules = [
  { id: "trade", label: "Each confirmed trade", points: 10 },
  { id: "volume", label: "Each $10 of USDC you trade", points: 1 },
  { id: "streak", label: "Each day of your trading streak", points: 5 },
  { id: "username", label: "Claim a username", points: 50 },
  { id: "x", label: "Connect X", points: 50 },
] as const;

export function pointsFrom(input: { trades: number; volumeUsd: number; streak: number; username: boolean; x: boolean }) {
  const parts = {
    trade: input.trades * 10,
    volume: Math.floor(input.volumeUsd / 10),
    streak: input.streak * 5,
    username: input.username ? 50 : 0,
    x: input.x ? 50 : 0,
  };
  return { total: Object.values(parts).reduce((s, n) => s + n, 0), parts };
}
