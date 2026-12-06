/** Round token marks for SOL, ETH, BTC and USDC, drawn as SVG so they stay sharp at any size. */
export function TokenIcon({ symbol, size = 20, className }: { symbol: string; size?: number; className?: string }) {
  const common = { width: size, height: size, viewBox: "0 0 32 32", className, "aria-hidden": true as const, style: { flex: "none", display: "block" } };
  switch (symbol.toUpperCase()) {
    case "SOL":
      return (
        <svg {...common}>
          <defs>
            <linearGradient id="tk-sol" x1="6" y1="25" x2="26" y2="7" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#9945FF" />
              <stop offset="0.55" stopColor="#5497D5" />
              <stop offset="1" stopColor="#14F195" />
            </linearGradient>
          </defs>
          <circle cx="16" cy="16" r="16" fill="#0b0b10" />
          <path
            d="M10.4 19.9a.6.6 0 0 1 .43-.18h12.9c.27 0 .4.32.21.51l-2.35 2.35a.6.6 0 0 1-.43.18H8.26a.3.3 0 0 1-.21-.51zm0-9.6a.62.62 0 0 1 .43-.18h12.9c.27 0 .4.33.21.52l-2.35 2.34a.6.6 0 0 1-.43.18H8.26a.3.3 0 0 1-.21-.51zm11.16 4.77a.6.6 0 0 0-.43-.18H8.26a.3.3 0 0 0-.21.52l2.35 2.34c.11.12.27.18.43.18h12.9c.27 0 .4-.32.21-.51z"
            fill="url(#tk-sol)"
          />
        </svg>
      );
    case "ETH":
      return (
        <svg {...common}>
          <circle cx="16" cy="16" r="16" fill="#627EEA" />
          <path d="M16.5 4v8.87l7.5 3.35z" fill="#fff" fillOpacity=".6" />
          <path d="M16.5 4 9 16.22l7.5-3.35z" fill="#fff" />
          <path d="M16.5 21.97V28L24 17.62z" fill="#fff" fillOpacity=".6" />
          <path d="M16.5 28v-6.03L9 17.62z" fill="#fff" />
          <path d="m16.5 20.57 7.5-4.35-7.5-3.35z" fill="#fff" fillOpacity=".2" />
          <path d="m9 16.22 7.5 4.35v-7.7z" fill="#fff" fillOpacity=".6" />
        </svg>
      );
    case "BTC":
      return (
        <svg {...common}>
          <circle cx="16" cy="16" r="16" fill="#F7931A" />
          <path
            d="M23.19 14.02c.31-2.1-1.29-3.24-3.48-3.99l.71-2.85-1.74-.43-.69 2.77c-.46-.11-.93-.22-1.39-.33l.7-2.79-1.74-.43-.71 2.85c-.38-.09-.75-.17-1.11-.26l-2.4-.6-.46 1.85s1.29.3 1.26.31c.7.18.83.64.81 1.01l-.81 3.25c.05.01.11.03.18.06l-.18-.05-1.14 4.55c-.09.21-.3.53-.79.41.02.03-1.26-.32-1.26-.32l-.86 1.99 2.26.57c.42.1.83.21 1.24.32l-.72 2.88 1.74.43.71-2.85c.48.13.94.25 1.39.36l-.71 2.84 1.74.43.72-2.88c2.97.56 5.2.34 6.14-2.35.76-2.16-.04-3.41-1.6-4.22 1.14-.26 2-1.01 2.23-2.56zm-3.98 5.58c-.54 2.16-4.18.99-5.36.7l.96-3.83c1.18.29 4.96.88 4.4 3.13zm.54-5.61c-.49 1.97-3.52.97-4.5.72l.87-3.47c.98.24 4.14.7 3.63 2.75z"
            fill="#fff"
          />
        </svg>
      );
    case "USDC":
      return (
        <svg {...common}>
          <circle cx="16" cy="16" r="16" fill="#2775CA" />
          <path
            d="M20.02 18.12c0-2.13-1.28-2.86-3.84-3.17-1.83-.24-2.2-.73-2.2-1.58s.61-1.4 1.83-1.4c1.1 0 1.71.37 2.01 1.28.06.18.24.3.43.3h.97a.42.42 0 0 0 .42-.43v-.06a3.04 3.04 0 0 0-2.74-2.5V9.1c0-.25-.18-.43-.49-.49h-.91c-.25 0-.43.18-.49.49v1.4c-1.83.24-2.99 1.46-2.99 2.98 0 2.01 1.22 2.8 3.78 3.11 1.71.3 2.26.67 2.26 1.64s-.85 1.65-2.01 1.65c-1.59 0-2.14-.67-2.32-1.59-.06-.24-.25-.36-.43-.36h-1.04a.42.42 0 0 0-.42.42v.06c.24 1.53 1.22 2.62 3.23 2.93v1.46c0 .25.18.43.49.49h.91c.25 0 .43-.18.49-.49v-1.46c1.83-.3 3.05-1.58 3.05-3.23z"
            fill="#fff"
          />
          <path
            d="M12.88 24.51a8.92 8.92 0 0 1 0-16.79c.24-.12.37-.3.37-.61v-.85c0-.25-.13-.43-.37-.49-.06 0-.19 0-.25.06a10.95 10.95 0 0 0 0 20.89c.24.12.49 0 .55-.24.06-.06.06-.12.06-.24v-.86c0-.18-.18-.42-.37-.55zm6.46-19.03c-.24-.12-.49 0-.55.24-.06.06-.06.12-.06.25v.85c0 .25.18.49.37.61a8.92 8.92 0 0 1 0 16.79c-.24.12-.37.3-.37.61v.85c0 .25.13.43.37.49.06 0 .19 0 .25-.06a10.95 10.95 0 0 0 0-20.89z"
            fill="#fff"
          />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="16" cy="16" r="16" fill="#2b3a33" />
          <text x="16" y="21" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff">
            {symbol.slice(0, 1)}
          </text>
        </svg>
      );
  }
}
