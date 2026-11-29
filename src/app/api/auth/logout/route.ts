import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ACCESS_COOKIE, REFRESH_COOKIE } from "@/lib/session";
import { revokeByRefreshToken } from "@/lib/tokens";
import { readJson } from "../_shared";

/** POST { refreshToken } (or cookie) -> revokes that sign-in session */
export async function POST(req: Request) {
  const body = await readJson(req);
  const jar = await cookies();
  await revokeByRefreshToken((typeof body.refreshToken === "string" && body.refreshToken) || jar.get(REFRESH_COOKIE)?.value);
  const res = new NextResponse(null, { status: 204 });
  res.cookies.delete(ACCESS_COOKIE);
  res.cookies.delete(REFRESH_COOKIE);
  return res;
}
