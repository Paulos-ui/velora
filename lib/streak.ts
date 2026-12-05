/** Consecutive UTC days, ending today or yesterday, with at least one confirmed trade. */
export function tradingStreak(days: string[], today = new Date()) {
  const set = new Set(days.map((d) => new Date(d).toISOString().slice(0, 10)));
  const day = (offset: number) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - offset)).toISOString().slice(0, 10);
  const start = set.has(day(0)) ? 0 : set.has(day(1)) ? 1 : -1;
  if (start < 0) return 0;
  let streak = 0;
  while (set.has(day(start + streak))) streak++;
  return streak;
}
