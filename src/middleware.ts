import { NextResponse, type NextRequest } from "next/server";
import {
  ACCESS_COOKIE, ACCESS_TTL_SECONDS, REFRESH_COOKIE, bearer, cookieOptions, verifyAccessToken,
} from "@/lib/session";
import { rotateRefreshToken } from "@/lib/tokens";

// Node.js runtime so the middleware can reach the database to rotate refresh tokens
export const config = {
  runtime: "nodejs",
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|icons/|manifest.webmanifest|sw.js|offline.html).*)"],
};

// /api/cron checks its own secret (CRON_SECRET), sent by Vercel's scheduler
const PUBLIC = ["/login", "/setup", "/onboard", "/forgot", "/reset", "/sign", "/api/auth", "/api/cron"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(p + "/"))) return NextResponse.next();

  // 1. Valid access token (cookie or Bearer header)? Let it through.
  const access = req.cookies.get(ACCESS_COOKIE)?.value ?? bearer(req.headers.get("authorization"));
  // Pass the requested path on so server pages can send people back here after sign-in
  const forward = new Headers(req.headers);
  forward.set("x-return-to", pathname + req.nextUrl.search);
  if (await verifyAccessToken(access)) return NextResponse.next({ request: { headers: forward } });

  // 2. Access token missing/expired: try to rotate the refresh token silently
  const pair = await rotateRefreshToken(req.cookies.get(REFRESH_COOKIE)?.value, {
    userAgent: req.headers.get("user-agent"),
    ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
  });
  if (pair) {
    // Forward the fresh access token to this request so server components see it…
    req.cookies.set(ACCESS_COOKIE, pair.accessToken);
    forward.set("cookie", req.cookies.toString());
    const res = NextResponse.next({ request: { headers: forward } });
    // …and send the new tokens back to the browser
    res.cookies.set(ACCESS_COOKIE, pair.accessToken, cookieOptions(ACCESS_TTL_SECONDS));
    if (pair.refreshToken) res.cookies.set(REFRESH_COOKIE, pair.refreshToken, cookieOptions(pair.refreshTokenExpiresIn));
    return res;
  }

  // 3. Not signed in
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "WWW-Authenticate": 'Bearer error="invalid_token"' } });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + req.nextUrl.search)}`;
  const res = NextResponse.redirect(url);
  res.cookies.delete(ACCESS_COOKIE);
  res.cookies.delete(REFRESH_COOKIE);
  return res;
}
