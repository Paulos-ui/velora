/**
 * Where "Launch app" goes. In production the app lives on its own host
 * (NEXT_PUBLIC_LAUNCH_URL, e.g. https://app.velora.example) and proxy.ts serves the
 * markets board at its root. Without it, the same deployment serves the app at /markets.
 */
export function appUrl(path = "") {
  const base = process.env.NEXT_PUBLIC_LAUNCH_URL?.replace(/\/+$/, "");
  if (base) return base + (path || "/");
  return path || "/markets";
}
