"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { plural } from "@/lib/format";
import { queueNotices, smsActive } from "@/lib/notify";
import { sendResetLink } from "@/lib/reset";
import { revokeAllForUser } from "@/lib/tokens";
import { clearedAuthenticator, randomText } from "@/lib/two-step";

type R = { error?: string; ok?: string } | null;
const TEMP_DAYS = 3;

async function turnOff(ids: string[]) {
  await db.$transaction([
    db.user.updateMany({ where: { id: { in: ids } }, data: { twoStep: false, ...clearedAuthenticator } }),
    db.trustedDevice.deleteMany({ where: { userId: { in: ids } } }),
  ]);
}

/** Who has two-step sign-in. `was` is who had it when the page opened, so someone who set it up since isn't switched off. */
export async function saveTwoStep(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const on = new Set(fd.getAll("on").map(String));
  const was = new Set(fd.getAll("was").map(String));
  const added = [...on].filter((id) => !was.has(id)), removed = [...was].filter((id) => !on.has(id));
  if (added.length) await db.user.updateMany({ where: { id: { in: added } }, data: { twoStep: true } });
  if (removed.length) await turnOff(removed);
  await db.organization.update({ where: { id: "org" }, data: { twoStepNew: fd.get("twoStepNew") === "on" } });
  revalidatePath("/admin", "layout");
  return { ok: [added.length && `Turned on for ${plural(added.length, "member")}`, removed.length && `turned off for ${plural(removed.length, "member")}`].filter(Boolean).join(", ").replace(/^t/, "T") || "Saved" };
}

export async function setTwoStep(fd: FormData) {
  await requireAdmin();
  const id = String(fd.get("id"));
  if (fd.get("to") === "on") await db.user.update({ where: { id }, data: { twoStep: true } });
  else await turnOff([id]);
  revalidatePath("/admin", "layout");
}

/** Lost phone: signed out everywhere, and they set up an app again at their next sign-in */
export async function resetAuthenticator(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const id = String(fd.get("id"));
  await db.$transaction([
    db.user.update({ where: { id }, data: { twoStep: true, ...clearedAuthenticator } }),
    db.trustedDevice.deleteMany({ where: { userId: id } }),
  ]);
  await revokeAllForUser(id, "authenticator reset");
  tell(id, "Your authenticator was reset", "An administrator reset your StewardFlow authenticator. You'll set it up again when you next sign in.");
  revalidatePath("/admin", "layout");
  return { ok: "Reset. They'll set it up again when they sign in." };
}

export async function sendPasswordLink(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const u = await db.user.findUnique({ where: { id: String(fd.get("id")) } });
  if (!u?.isActive || !u.passwordHash) return { error: "This member can't sign in yet. Send an invitation instead." };
  await sendResetLink(u);
  return { ok: `Link sent to ${u.email}${u.phone && (await smsActive()) ? " and their phone" : ""}` };
}

/** For members who can't get the link. It is shown once, only lets them choose their own, and never skips the code step. */
export async function setTempPassword(_: unknown, fd: FormData): Promise<{ error?: string; password?: string } | null> {
  const admin = await requireAdmin();
  const id = String(fd.get("id"));
  if (id === admin.id) return { error: "Change your own password in My profile" };
  const u = await db.user.findUnique({ where: { id } });
  if (!u?.isActive || !u.passwordHash) return { error: "This member can't sign in yet. Send an invitation instead." };
  const password = randomText(12).replace(/(.{4})(?=.)/g, "$1-");
  await db.user.update({
    where: { id },
    data: { passwordHash: await bcrypt.hash(password, 10), tempPasswordUntil: new Date(Date.now() + TEMP_DAYS * 86400_000) },
  });
  await revokeAllForUser(id, "temporary password set");
  await db.trustedDevice.deleteMany({ where: { userId: id } });
  tell(id, "A temporary password was set", `${admin.name} set a temporary password for your StewardFlow account. If you didn't ask for this, contact your church.`);
  revalidatePath("/admin", "layout");
  return { password };
}

function tell(userId: string, subject: string, text: string) {
  const safe = text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  queueNotices([{ userId, kind: "security", subject, sms: text, html: `<p>${safe}</p>` }]);
}
