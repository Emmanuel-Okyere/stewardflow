import "server-only";
import crypto from "crypto";
import { db } from "./db";
import { secret } from "./session";
import { appUrl, button, esc } from "./mail";
import { notify } from "./notify";

/**
 * Password reset links: `<user id>.<expiry>.<signature>`. Nothing is stored. The signature covers the current
 * password hash and email, so a link works once (using it changes the hash) and dies if either changes.
 */
export const RESET_MINUTES = 60;

type Target = { id: string; email: string; passwordHash: string | null };

const sign = (u: Target, exp: string) =>
  crypto.createHmac("sha256", secret()).update(JSON.stringify(["password-reset", u.id, exp, u.email, u.passwordHash])).digest().subarray(0, 18).toString("base64url");

export function resetToken(u: Target) {
  const exp = Math.floor(Date.now() / 1000 + RESET_MINUTES * 60).toString(36);
  return `${u.id}.${exp}.${sign(u, exp)}`;
}

/** The member a link belongs to, or null when it is wrong, used or expired */
export async function resetUser(token: string) {
  const [id, exp, mac, extra] = token.split(".");
  if (!id || !exp || !mac || extra !== undefined || !(parseInt(exp, 36) * 1000 > Date.now())) return null;
  const u = await db.user.findUnique({ where: { id }, select: { id: true, name: true, email: true, passwordHash: true, isActive: true, twoStep: true } });
  if (!u?.isActive || !u.passwordHash) return null;
  const a = Buffer.from(mac), b = Buffer.from(sign(u, exp));
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? { ...u, passwordHash: u.passwordHash } : null;
}

/** Emails and texts a member their reset link */
export async function sendResetLink(u: Target & { name: string }) {
  const link = appUrl(`/reset/${resetToken(u)}`);
  await notify([
    {
      userId: u.id,
      kind: "reset",
      subject: "Reset your password",
      sms: `Reset your StewardFlow password here (valid 1 hour): ${link} If you didn't ask for this, ignore it.`,
      html: `<p>Hello ${esc(u.name)},</p><p>Use the button below to choose a new StewardFlow password. It works once, for ${RESET_MINUTES} minutes.</p><p style="margin-top:24px">${button(link, "Choose a new password")}</p><p>If you didn't ask for this, ignore this message. Your password stays the same.</p>`,
    },
  ]);
}
