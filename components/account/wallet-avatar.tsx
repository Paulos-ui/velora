/**
 * A Velora character drawn from a wallet address: the same address always gets the same face.
 * Shape, colour, eyes, mouth and topper are each picked from a different part of the address,
 * which gives a few thousand looks with no setup and nothing stored.
 */

const palettes = [
  { bg: "#0f2a1c", body: "#00ff6a", ink: "#06140c" },
  { bg: "#132433", body: "#5ac8ff", ink: "#061722" },
  { bg: "#2b2210", body: "#f4c45a", ink: "#1d1505" },
  { bg: "#2a1418", body: "#ff7a6b", ink: "#200a0c" },
  { bg: "#1f1733", body: "#b79bff", ink: "#130c24" },
  { bg: "#102826", body: "#3ee6c4", ink: "#05201b" },
  { bg: "#28180f", body: "#ff9f4a", ink: "#1f0f05" },
  { bg: "#1b2410", body: "#c6f26a", ink: "#121a05" },
] as const;

/** FNV-1a over the address, then a small generator so each feature gets its own number. */
function features(seed: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193) >>> 0;
  return () => {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
    return (h ^= h >>> 15) >>> 0;
  };
}

export function WalletAvatar({ seed, size = 22, className }: { seed: string; size?: number; className?: string }) {
  const next = features(seed || "velora");
  const c = palettes[next() % palettes.length];
  const shape = next() % 4;
  const eyes = next() % 5;
  const mouth = next() % 4;
  const topper = next() % 5;

  const body =
    shape === 0 ? (
      <rect x="9" y="12" width="22" height="21" rx="9" fill={c.body} />
    ) : shape === 1 ? (
      <circle cx="20" cy="22" r="11.5" fill={c.body} />
    ) : shape === 2 ? (
      <path d="M20 10.5 31 17v11l-11 6.5L9 28V17z" fill={c.body} strokeLinejoin="round" stroke={c.body} strokeWidth="2" />
    ) : (
      <path d="M20 10c7 0 11.5 5.6 11.5 12.4S27 33.5 20 33.5 8.5 29.2 8.5 22.4 13 10 20 10Z" fill={c.body} />
    );

  const face =
    eyes === 0 ? (
      <>
        <circle cx="16" cy="21" r="1.9" fill={c.ink} />
        <circle cx="24" cy="21" r="1.9" fill={c.ink} />
      </>
    ) : eyes === 1 ? (
      <>
        <circle cx="16" cy="21" r="3" fill="#fff" />
        <circle cx="24" cy="21" r="3" fill="#fff" />
        <circle cx="16.6" cy="21.4" r="1.4" fill={c.ink} />
        <circle cx="24.6" cy="21.4" r="1.4" fill={c.ink} />
      </>
    ) : eyes === 2 ? (
      <path d="M13.5 21.5q2.5-2.4 5 0M21.5 21.5q2.5-2.4 5 0" fill="none" stroke={c.ink} strokeWidth="1.8" strokeLinecap="round" />
    ) : eyes === 3 ? (
      <rect x="12.5" y="18.6" width="15" height="5" rx="2.5" fill={c.ink} />
    ) : (
      <>
        <circle cx="20" cy="21" r="3.4" fill="#fff" />
        <circle cx="20.6" cy="21.4" r="1.6" fill={c.ink} />
      </>
    );

  const smile =
    mouth === 0 ? (
      <path d="M17 27q3 2.4 6 0" fill="none" stroke={c.ink} strokeWidth="1.6" strokeLinecap="round" />
    ) : mouth === 1 ? (
      <line x1="17.5" y1="27.5" x2="22.5" y2="27.5" stroke={c.ink} strokeWidth="1.6" strokeLinecap="round" />
    ) : mouth === 2 ? (
      <circle cx="20" cy="27.6" r="1.4" fill={c.ink} />
    ) : (
      <path d="M16.5 26.5q3.5 3.6 7 0Z" fill={c.ink} />
    );

  const top =
    topper === 0 ? null : topper === 1 ? (
      <>
        <line x1="20" y1="11" x2="20" y2="6.5" stroke={c.body} strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="20" cy="5.6" r="2" fill={c.body} />
      </>
    ) : topper === 2 ? (
      <>
        <path d="M13 13.5 11 8l5 3.4M27 13.5 29 8l-5 3.4" fill={c.body} stroke={c.body} strokeWidth="1.6" strokeLinejoin="round" />
      </>
    ) : topper === 3 ? (
      <path d="M12 12.5q8-6.5 16 0" fill="none" stroke="#fff" strokeOpacity="0.85" strokeWidth="2.2" strokeLinecap="round" />
    ) : (
      <path d="M20 4.5l1.3 2.7 2.9.4-2.1 2 .5 2.9-2.6-1.4-2.6 1.4.5-2.9-2.1-2 2.9-.4z" fill="#fff" fillOpacity="0.9" />
    );

  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className={className} aria-hidden="true" focusable="false" style={{ flex: "none", borderRadius: "50%" }}>
      <rect width="40" height="40" fill={c.bg} />
      {top}
      {body}
      {face}
      {smile}
    </svg>
  );
}
