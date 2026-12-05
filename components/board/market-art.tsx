import { useId } from "react";
import type { BoardRow } from "@/lib/board/types";

/**
 * Original poster art for markets that ship without an image (most Velora markets).
 * Price-threshold markets ("SOL -5% by …") get the asset, the move and a path that crosses the
 * line. Everything else gets a seeded split-flap composition in its category's colours.
 * Deterministic per market, so a card never changes its picture between visits.
 */
const palettes: Record<string, [string, string, string]> = {
  crypto: ["#0b3d2a", "#2fe38a", "#d9ffe9"],
  politics: ["#2a1f4d", "#9b8cff", "#ece8ff"],
  sports: ["#4a1d12", "#ff7a45", "#ffe9df"],
  economy: ["#3a3010", "#f4c45a", "#fff4d6"],
  culture: ["#45102e", "#ff6fae", "#ffe6f2"],
  world: ["#0f2e3d", "#4fc3f7", "#e2f6ff"],
};

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const threshold = /^(SOL|ETH|BTC)\s*([+-]\d+(?:\.\d+)?)%/i;

export function MarketArt({ row, className }: { row: Pick<BoardRow, "id" | "eventTitle" | "category">; className?: string }) {
  const uid = useId().replace(/:/g, "");
  const rand = hash(row.id);
  const [deep, accent, light] = palettes[row.category] ?? palettes.world;
  const match = threshold.exec(row.eventTitle);

  if (match) {
    const up = Number(match[2]) > 0;
    const pts: string[] = [];
    let y = 120;
    for (let x = 0; x <= 400; x += 16) {
      y += (rand() - 0.5) * 26 + (up ? -2.2 : 2.2);
      pts.push(`${x},${Math.max(30, Math.min(210, y)).toFixed(1)}`);
    }
    const line = up ? 70 : 170;
    const tone = up ? "#2fe38a" : "#ff6b57";
    return (
      <svg viewBox="0 0 400 240" className={className} role="img" aria-label={`${match[1]} ${match[2]}% threshold`} preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id={`g${uid}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#0f1c17" />
            <stop offset="1" stopColor={up ? "#0b3d2a" : "#3d1610"} />
          </linearGradient>
          <pattern id={`p${uid}`} width="4" height="4" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.6" fill="#fff" opacity="0.06" />
          </pattern>
        </defs>
        <rect width="400" height="240" fill={`url(#g${uid})`} />
        <text x="22" y="200" fontFamily="var(--font-display)" fontWeight="800" fontSize="150" style={{ fontVariationSettings: '"wdth" 60' }} fill="#fff" opacity="0.07">
          {match[1].toUpperCase()}
        </text>
        <line x1="0" x2="400" y1={line} y2={line} stroke={tone} strokeWidth="1.5" strokeDasharray="6 6" />
        <polyline points={pts.join(" ")} fill="none" stroke="#eef3ec" strokeWidth="2.5" strokeLinejoin="round" />
        <text x="380" y="222" textAnchor="end" fontFamily="var(--font-mono)" fontWeight="700" fontSize="26" fill={tone}>
          {up ? "▲" : "▼"} {match[2]}%
        </text>
        <rect width="400" height="240" fill={`url(#p${uid})`} />
        <rect y="119" width="400" height="2" fill="#07110d" opacity="0.55" />
      </svg>
    );
  }

  // Seeded flap tiles: a few lit tiles over a field of dark ones, split by the board's hinge.
  const cols = 8;
  const rows = 5;
  const tiles = Array.from({ length: cols * rows }, (_, i) => ({ i, v: rand() }));
  const initial = row.eventTitle.replace(/^(will|who|what|which|when|how)\s+/i, "").trim().charAt(0).toUpperCase() || "?";
  return (
    <svg viewBox="0 0 400 240" className={className} role="img" aria-label={`${row.category} market`} preserveAspectRatio="xMidYMid slice">
      <rect width="400" height="240" fill={deep} />
      {tiles.map(({ i, v }) => {
        const x = (i % cols) * 50 + 3;
        const y = Math.floor(i / cols) * 48 + 3;
        const lit = v > 0.82;
        return <rect key={i} x={x} y={y} width="44" height="42" rx="5" fill={lit ? accent : "#000"} opacity={lit ? 0.85 : 0.18 + v * 0.12} />;
      })}
      <text x="200" y="168" textAnchor="middle" fontFamily="var(--font-display)" fontWeight="800" fontSize="150" fill={light} opacity="0.92">
        {initial}
      </text>
      <rect y="119" width="400" height="2.5" fill={deep} />
    </svg>
  );
}
