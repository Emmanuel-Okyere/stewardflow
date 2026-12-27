"use server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { sendTo, validDevice } from "@/lib/push";

/** Remembers this device for the signed-in person. `greet` sends a first notification, which also proves it works. */
export async function savePushDevice(input: { endpoint?: string; p256dh?: string; auth?: string }, greet: boolean) {
  const user = await requireUser();
  const d = { endpoint: input?.endpoint, p256dh: input?.p256dh, auth: input?.auth };
  if (!validDevice(d)) return { error: "This browser can't receive notifications" };
  const data = { userId: user.id, familyId: user.sessionId, p256dh: d.p256dh, auth: d.auth };
  await db.pushDevice.upsert({ where: { endpoint: d.endpoint }, create: { endpoint: d.endpoint, ...data }, update: data });
  if (greet && !(await sendTo(d, { title: "Notifications are on", body: "You'll hear from StewardFlow here when something needs you.", url: "/dashboard" }))) {
    await db.pushDevice.deleteMany({ where: { endpoint: d.endpoint } });
    return { error: "Couldn't reach this device. Please try again." };
  }
  return { ok: true as const };
}

export async function removePushDevice(endpoint: string) {
  const user = await requireUser();
  await db.pushDevice.deleteMany({ where: { endpoint: String(endpoint), userId: user.id } });
}
