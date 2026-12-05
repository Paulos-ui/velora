/**
 * Velora's mark: a green ring that stops short and leaves a gap, with one point waiting in that
 * gap, like a result that hasn't happened yet. In the wordmark it is the "o" of "velora".
 */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      {/* A 290° arc, open on the right, with the point in the opening. */}
      <path d="M16 5.07A8 8 0 1 0 19.88 13.39" fill="none" stroke="#00ff6a" strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="19.25" cy="8.62" r="1.9" fill="#00ff6a" />
    </svg>
  );
}

/** Lowercase "velora" with the mark standing in for the "o". */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={className} style={{ display: "inline-flex", alignItems: "baseline", whiteSpace: "nowrap" }}>
      <span aria-hidden="true">vel</span>
      <LogoMark size={24} className="velora-o" />
      <span aria-hidden="true">ra</span>
      <span className="sr-only">Velora</span>
    </span>
  );
}
