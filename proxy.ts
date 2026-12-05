import { NextResponse, type NextRequest } from "next/server";

/** On the app host (app.<domain>), the root is the markets board rather than the marketing page. */
export function proxy(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  if (host.startsWith("app.")) return NextResponse.rewrite(new URL("/markets", request.url));
  return NextResponse.next();
}

export const config = { matcher: "/" };
