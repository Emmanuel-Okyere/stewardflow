import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { issueTokens } from "@/lib/tokens";
import { meta, readJson, tokenResponse } from "../_shared";

/** POST { email, password } -> { accessToken, refreshToken, ... } */
export async function POST(req: Request) {
  const body = await readJson(req);
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const user = email ? await db.user.findUnique({ where: { email } }) : null;
  if (!user?.passwordHash || !user.isActive || !(await bcrypt.compare(password, user.passwordHash)))
    return NextResponse.json({ error: "invalid_credentials" }, { status: 401 });
  const pair = await issueTokens(user.id, meta(req));
  return tokenResponse(pair, { user: { id: user.id, name: user.name, email: user.email } });
}
