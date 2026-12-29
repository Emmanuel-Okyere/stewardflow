"use server";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { decodeDataUrl, newKey, putFile } from "@/lib/storage";
import { revokeAllForUser, revokeFamily } from "@/lib/tokens";
import { notify } from "@/lib/notify";
import { toE164 } from "@/lib/phone";
import { getOrg } from "@/lib/org";
import { appUrl, button } from "@/lib/mail";

export async function saveSignature(_: unknown, fd: FormData) {
  const user = await requireUser();
  const sig = String(fd.get("signature") || "");
  if (!sig) return { error: "Add a signature first" };
  try {
    const img = decodeDataUrl(sig);
    const key = await putFile(newKey(`signatures/${user.id}`, `sig${img.ext}`), img.data, img.contentType);
    await db.user.update({ where: { id: user.id }, data: { signatureKey: key, signatureAt: new Date() } });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not save signature" };
  }
  revalidatePath("/", "layout");
  return { ok: "Signature saved" };
}

/** They will be asked for a code again there */
const forgetOtherDevices = (user: { id: string; sessionId: string }) =>
  db.trustedDevice.deleteMany({ where: { userId: user.id, familyId: { not: user.sessionId } } });

export async function changePassword(_: unknown, fd: FormData) {
  const user = await requireUser();
  const current = String(fd.get("current") || "");
  const next = String(fd.get("next") || "");
  if (next.length < 8) return { error: "New password must be at least 8 characters" };
  if (fd.has("confirmNext") && String(fd.get("confirmNext")) !== next) return { error: "The new passwords don't match" };
  if (!user.passwordHash || !(await bcrypt.compare(current, user.passwordHash))) return { error: "Current password is incorrect" };
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(next, 10) } });
  await revokeAllForUser(user.id, "password changed", user.sessionId);
  await forgetOtherDevices(user);
  await notify([{
    userId: user.id,
    kind: "security",
    subject: "Your password was changed",
    sms: "Your StewardFlow password was just changed and other devices were signed out. If this wasn't you, contact your church administrator.",
    html: `<p>Your StewardFlow password was just changed and your other devices were signed out.</p><p>If this wasn't you, contact your church administrator straight away.</p><p style="margin-top:24px">${button(appUrl("/profile"), "Review my devices")}</p>`,
  }]);
  revalidatePath("/profile");
  return { ok: "Password changed. Other devices were signed out." };
}

export async function updateProfile(_: unknown, fd: FormData) {
  const user = await requireUser();
  const name = String(fd.get("name") || "").trim();
  if (!name) return { error: "Name is required" };
  const rawPhone = String(fd.get("phone") || "").trim();
  const phone = toE164(rawPhone, (await getOrg())?.phoneCountry);
  if (rawPhone && !phone) return { error: "That phone number doesn't look valid" };
  await db.user.update({
    where: { id: user.id },
    data: {
      name,
      phone,
      title: String(fd.get("title") || "").trim() || null,
      notifyEmail: fd.get("notifyEmail") === "on",
      notifySms: fd.get("notifySms") === "on",
    },
  });
  revalidatePath("/", "layout");
  return { ok: "Profile updated" };
}

export async function revokeSession(fd: FormData) {
  const user = await requireUser();
  const familyId = String(fd.get("familyId") || "");
  const owned = await db.refreshToken.findFirst({ where: { familyId, userId: user.id } });
  if (owned) {
    await revokeFamily(familyId, "signed out from profile");
    await db.trustedDevice.deleteMany({ where: { userId: user.id, familyId } });
  }
  revalidatePath("/profile");
}

export async function revokeOtherSessions() {
  const user = await requireUser();
  await revokeAllForUser(user.id, "signed out everywhere else", user.sessionId);
  await forgetOtherDevices(user);
  revalidatePath("/profile");
}
