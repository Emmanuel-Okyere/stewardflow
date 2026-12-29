"use server";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { safeNext } from "@/lib/auth";
import { ACCESS_COOKIE, REFRESH_COOKIE } from "@/lib/session";
import { revokeAllForUser, revokeByRefreshToken } from "@/lib/tokens";
import { after } from "next/server";
import { queueNotices } from "@/lib/notify";
import { sendInvite } from "@/lib/invite";
import { continueSignIn } from "@/lib/signin";
import { resetToken, resetUser, sendResetLink } from "@/lib/reset";
import { decodeDataUrl, newKey, putFile } from "@/lib/storage";

export async function login(_: unknown, fd: FormData) {
  const email = String(fd.get("email") || "").trim().toLowerCase();
  const password = String(fd.get("password") || "");
  const user = await db.user.findUnique({ where: { email } });
  if (!user?.passwordHash || !user.isActive || !(await bcrypt.compare(password, user.passwordHash)))
    return { error: "Email or password is incorrect" };
  if (user.tempPasswordUntil) {
    if (user.tempPasswordUntil < new Date()) return { error: "This temporary password has expired. Ask your administrator for a new one." };
    redirect(`/reset/${resetToken(user)}`); // it is only good for choosing their own
  }
  return continueSignIn(user, safeNext(String(fd.get("next") || "")));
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
  return continueSignIn(user, "/profile?welcome=1#signature");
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
  const ready = await db.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await bcrypt.hash(password, 10),
      signatureKey: key,
      signatureAt: new Date(),
      inviteToken: null,
      inviteExpires: null,
    },
  });
  return continueSignIn(ready);
}

/** Forgot password: the answer is the same whether or not the account exists, so it can't be used to look people up */
export async function requestReset(_: unknown, fd: FormData): Promise<{ error?: string; sent?: string } | null> {
  const email = String(fd.get("email") || "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter a valid email" };
  after(() => sendReset(email).catch((e) => console.error("reset", e)));
  return { sent: email };
}

async function sendReset(email: string) {
  const u = await db.user.findUnique({ where: { email } });
  if (!u?.isActive) return;
  // One a minute and three an hour, so nobody can flood a member with messages
  const recent = await db.emailLog.findMany({
    where: { userId: u.id, kind: { in: ["reset", "invite"] }, createdAt: { gt: new Date(Date.now() - 3600_000) } },
    select: { channel: true, createdAt: true },
  });
  const perChannel = Math.max(0, ...["email", "sms"].map((c) => recent.filter((r) => r.channel === c).length));
  if (perChannel >= 3 || recent.some((r) => r.createdAt.getTime() > Date.now() - 60_000)) return;
  if (!u.passwordHash) {
    // Invited but never set up: they need the setup link, not a reset
    if (u.inviteToken) await sendInvite(u.id);
    return;
  }
  await sendResetLink(u);
}

export async function resetPassword(_: unknown, fd: FormData): Promise<{ error?: string } | null> {
  const password = String(fd.get("password") || "");
  const user = await resetUser(String(fd.get("token") || ""));
  if (!user) return { error: "This link has expired or was already used. Ask for a new one from the sign-in page." };
  if (password.length < 8) return { error: "Choose a password with at least 8 characters." };
  if (password !== String(fd.get("confirm") || "")) return { error: "The passwords don't match." };
  if (await bcrypt.compare(password, user.passwordHash)) return { error: "Choose a password that's different from the old one." };
  const passwordHash = await bcrypt.hash(password, 10);
  // Only while the old password is still in place, so one link can't be used twice at the same moment
  const saved = await db.user.updateMany({
    where: { id: user.id, isActive: true, passwordHash: user.passwordHash },
    data: { passwordHash, tempPasswordUntil: null },
  });
  if (!saved.count) return { error: "This link has expired or was already used. Ask for a new one from the sign-in page." };
  await revokeAllForUser(user.id, "password reset");
  await db.trustedDevice.deleteMany({ where: { userId: user.id } });
  queueNotices([
    {
      userId: user.id,
      kind: "security",
      subject: "Your password was changed",
      sms: "Your StewardFlow password was just reset and all devices were signed out. If this wasn't you, contact your church administrator.",
      html: `<p>Your StewardFlow password was just reset and all your devices were signed out.</p><p>If this wasn't you, contact your church administrator straight away.</p>`,
    },
  ]);
  return continueSignIn({ id: user.id, passwordHash, twoStep: user.twoStep });
}
