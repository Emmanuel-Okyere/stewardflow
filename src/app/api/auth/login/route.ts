import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { issueTokens } from "@/lib/tokens";
import { checkCode } from "@/lib/two-step";
import { meta, readJson, tokenResponse } from "../_shared";

/** POST { email, password, code? } -> { accessToken, refreshToken, ... } */
export async function POST(req: Request) {
  const body = await readJson(req);
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const user = email ? await db.user.findUnique({ where: { email } }) : null;
  if (!user?.passwordHash || !user.isActive || !(await bcrypt.compare(password, user.passwordHash)))
    return NextResponse.json({ error: "invalid_credentials" }, { status: 401 });
  if (user.tempPasswordUntil) return NextResponse.json({ error: "password_change_required" }, { status: 403 });
  if (user.twoStep) {
    // no remembered devices here: a client keeps its refresh token instead
    if (!user.totpSecret) return NextResponse.json({ error: "two_step_setup_required" }, { status: 403 });
    if (!body.code) return NextResponse.json({ error: "code_required" }, { status: 401 });
    if (!(await checkCode(user.id, body.code)).ok) return NextResponse.json({ error: "invalid_code" }, { status: 401 });
  }
  const pair = await issueTokens(user.id, meta(req));
  return tokenResponse(pair, { user: { id: user.id, name: user.name, email: user.email } });
}
