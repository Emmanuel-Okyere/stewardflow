import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { REFRESH_COOKIE } from "@/lib/session";
import { rotateRefreshToken } from "@/lib/tokens";
import { meta, readJson, tokenResponse } from "../_shared";

/** POST { refreshToken } (or the refresh cookie) -> new access + refresh token pair */
export async function POST(req: Request) {
  const body = await readJson(req);
  const raw = (typeof body.refreshToken === "string" && body.refreshToken) || (await cookies()).get(REFRESH_COOKIE)?.value;
  const pair = await rotateRefreshToken(raw, meta(req));
  if (!pair) return NextResponse.json({ error: "invalid_refresh_token" }, { status: 401 });
  return tokenResponse(pair);
}
