import { NextResponse } from "next/server";
import { ACCESS_COOKIE, REFRESH_COOKIE, cookieOptions } from "@/lib/session";
import type { TokenPair } from "@/lib/tokens";

export const meta = (req: Request) => ({
  userAgent: req.headers.get("user-agent"),
  ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
});

/** Same pair goes in the JSON body (mobile/API clients) and in httpOnly cookies (browsers) */
export function tokenResponse(pair: TokenPair, extra: Record<string, unknown> = {}) {
  const res = NextResponse.json(
    {
      tokenType: "Bearer",
      accessToken: pair.accessToken,
      expiresIn: pair.accessTokenExpiresIn,
      refreshToken: pair.refreshToken,
      refreshExpiresIn: pair.refreshTokenExpiresIn,
      ...extra,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
  res.cookies.set(ACCESS_COOKIE, pair.accessToken, cookieOptions(pair.accessTokenExpiresIn));
  if (pair.refreshToken) res.cookies.set(REFRESH_COOKIE, pair.refreshToken, cookieOptions(pair.refreshTokenExpiresIn));
  return res;
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    return (await req.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}
