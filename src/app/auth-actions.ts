"use server";
import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { safeNext } from "@/lib/auth";
import { ACCESS_COOKIE, REFRESH_COOKIE, cookieOptions } from "@/lib/session";
import { issueTokens, revokeByRefreshToken } from "@/lib/tokens";
import { decodeDataUrl, newKey, putFile } from "@/lib/storage";

/** Issues an access + refresh token pair and stores both as httpOnly cookies */
async function startSession(userId: string) {
  const h = await headers();
  const pair = await issueTokens(userId, {
    userAgent: h.get("user-agent"),
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
  });
  const jar = await cookies();
  jar.set(ACCESS_COOKIE, pair.accessToken, cookieOptions(pair.accessTokenExpiresIn));
  jar.set(REFRESH_COOKIE, pair.refreshToken!, cookieOptions(pair.refreshTokenExpiresIn));
}

export async function login(_: unknown, fd: FormData) {
  const email = String(fd.get("email") || "").trim().toLowerCase();
  const password = String(fd.get("password") || "");
  const user = await db.user.findUnique({ where: { email } });
  if (!user?.passwordHash || !user.isActive || !(await bcrypt.compare(password, user.passwordHash)))
    return { error: "Email or password is incorrect" };
  await startSession(user.id);
  redirect(safeNext(String(fd.get("next") || "")) ?? "/dashboard");
}

export async function logout() {
  const jar = await cookies();
  await revokeByRefreshToken(jar.get(REFRESH_COOKIE)?.value);
  jar.delete(ACCESS_COOKIE);
  jar.delete(REFRESH_COOKIE);
  redirect("/login");
}

/** First-run: create the church profile, core offices and the first administrator */
export async function setupChurch(_: unknown, fd: FormData) {
  if (await db.organization.findUnique({ where: { id: "org" } })) redirect("/login");
  const g = (k: string) => String(fd.get(k) || "").trim();
  if (!g("churchName") || !g("name") || !g("email") || g("password").length < 8)
    return { error: "Fill in every field. The password needs at least 8 characters." };

  await db.organization.create({
    data: {
      name: g("churchName"),
      shortName: g("shortName") || null,
      currency: g("currency") || "GHS",
      lineManagerLabel: g("lineManagerLabel") || "Elder in Charge",
    },
  });
  const { ensureDefaults } = await import("@/lib/defaults");
  await ensureDefaults();
  const admin = await db.role.findUniqueOrThrow({ where: { key: "ADMIN" } });
  const user = await db.user.create({
    data: {
      name: g("name"),
      email: g("email").toLowerCase(),
      passwordHash: await bcrypt.hash(g("password"), 10),
      roles: { create: { roleId: admin.id } },
    },
  });
  await startSession(user.id);
  redirect("/profile?welcome=1#signature");
}

/** Invited member sets their password and signature */
export async function completeOnboarding(_: unknown, fd: FormData) {
  const token = String(fd.get("token") || "");
  const password = String(fd.get("password") || "");
  const signature = String(fd.get("signature") || "");
  const user = await db.user.findUnique({ where: { inviteToken: token } });
  if (!user || !user.inviteExpires || user.inviteExpires < new Date())
    return { error: "This invitation link has expired. Ask an administrator to send a new one." };
  if (password.length < 8) return { error: "Choose a password with at least 8 characters." };
  if (password !== String(fd.get("confirm") || "")) return { error: "The passwords don't match." };
  if (!signature) return { error: "Please add your signature – it is attached to the requests you raise and approve." };

  const img = decodeDataUrl(signature);
  const key = await putFile(newKey(`signatures/${user.id}`, `sig${img.ext}`), img.data, img.contentType);
  await db.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await bcrypt.hash(password, 10),
      signatureKey: key,
      signatureAt: new Date(),
      inviteToken: null,
      inviteExpires: null,
    },
  });
  await startSession(user.id);
  redirect("/dashboard");
}
