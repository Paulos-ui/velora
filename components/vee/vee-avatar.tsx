/**
 * Vee's face: a rounded green head with two blinking eyes and an antenna dot,
 * the same ring-and-dot idea as the Velora "o".
 */
export function VeeAvatar({ size = 40, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" className={className} aria-hidden="true" focusable="false">
      <line x1="20" y1="9" x2="20" y2="4.5" stroke="#00ff6a" strokeWidth="2" strokeLinecap="round" />
      <circle cx="20" cy="3.6" r="2.4" fill="#00ff6a" data-part="antenna" />
      <rect x="5" y="9" width="30" height="26" rx="11" fill="#00ff6a" />
      <rect x="9" y="14" width="22" height="15" rx="7.5" fill="#09120d" />
      <g data-part="eyes">
        <rect x="13.2" y="18.2" width="4" height="6" rx="2" fill="#00ff6a" />
        <rect x="22.8" y="18.2" width="4" height="6" rx="2" fill="#00ff6a" />
      </g>
    </svg>
  );
}
