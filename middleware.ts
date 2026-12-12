import { NextResponse, type NextRequest } from "next/server";

/** Lightweight gate: redirects when no session cookie exists. Real authorization happens in requireUser() on every API route and page. */
export function middleware(req: NextRequest) {
  const has = req.cookies.has("authjs.session-token") || req.cookies.has("__Secure-authjs.session-token");
  if (!has) return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(req.nextUrl.pathname)}`, req.url));
}
export const config = { matcher: ["/dashboard/:path*", "/settings/:path*", "/content-studio/:path*", "/posts/:path*", "/approvals/:path*", "/calendar/:path*", "/publishing/:path*"] };
