import "server-only";
import crypto from "crypto";
import webpush from "web-push";
import { db } from "./db";
import { appUrl } from "./mail";

/**
 * Notifications on phones and computers (Web Push). Free, with no outside account: each browser's own service
 * (Google, Apple, Mozilla, Microsoft) delivers them, encrypted so only that device can read them.
 */

let cached: { publicKey: string; privateKey: string } | undefined;
/** The app's push keys, worked out from AUTH_SECRET so there is nothing extra to set up. If it changes, devices re-register. */
function keys() {
  if (cached) return cached;
  const secret = process.env.AUTH_SECRET || "development-only";
  const ec = crypto.createECDH("prime256v1");
  const priv = Buffer.from(crypto.hkdfSync("sha256", secret, "", "stewardflow web push v1", 32));
  ec.setPrivateKey(priv);
  return (cached = { publicKey: ec.getPublicKey("base64url"), privateKey: priv.toString("base64url") });
}
export const pushPublicKey = () => keys().publicKey;

/** Only the browsers' own push services: the address comes from the browser, so never call just any address */
const SERVICES = /^([a-z0-9-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
export function validDevice(d: { endpoint?: unknown; p256dh?: unknown; auth?: unknown }): d is Device {
  if (typeof d.endpoint !== "string" || d.endpoint.length > 1000 || typeof d.p256dh !== "string" || typeof d.auth !== "string") return false;
  if (!/^[\w-]{80,100}=*$/.test(d.p256dh) || !/^[\w-]{20,30}=*$/.test(d.auth)) return false;
  try {
    const u = new URL(d.endpoint);
    return u.protocol === "https:" && !u.port && !u.username && SERVICES.test(u.hostname);
  } catch {
    return false;
  }
}

export type Device = { endpoint: string; p256dh: string; auth: string };
export type Push = { title: string; body: string; url: string; tag?: string };

/** true when the push service accepted it. A device that no longer exists is forgotten. */
export async function sendTo(d: Device, p: Push) {
  try {
    await webpush.sendNotification(
      { endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
      JSON.stringify({ ...p, title: p.title.slice(0, 120), body: p.body.slice(0, 300) }),
      { vapidDetails: { subject: appUrl("").replace(/^http:/, "https:"), ...keys() }, TTL: 3 * 24 * 3600, urgency: "high", timeout: 10_000 },
    );
    return true;
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) await db.pushDevice.deleteMany({ where: { endpoint: d.endpoint } });
    else console.error("[push] not delivered:", status ?? (e instanceof Error ? e.message : e));
    return false;
  }
}

/** Sends to every device where the person is still signed in */
export async function pushToUsers(items: { userId: string; push: Push }[]) {
  if (!items.length) return;
  const devices = await db.pushDevice.findMany({
    where: { userId: { in: [...new Set(items.map((i) => i.userId))] }, user: { isActive: true } },
    orderBy: { updatedAt: "desc" },
  });
  if (!devices.length) return;
  const live = new Set(
    (await db.refreshToken.findMany({
      where: { familyId: { in: devices.map((d) => d.familyId) }, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { familyId: true },
    })).map((t) => t.familyId),
  );
  await Promise.all(items.flatMap((i) => devices.filter((d) => d.userId === i.userId && live.has(d.familyId)).slice(0, 10).map((d) => sendTo(d, i.push))));
}

/** The same words as the text message, without its link: tapping the notification opens that page instead */
export function asPush(n: { subject: string; sms: string; html: string; requestId?: string }): Push {
  const origin = appUrl("");
  const link = [n.sms.match(/https?:\/\/\S+/)?.[0], n.html.match(/href="([^"]+)"/)?.[1]].find((l) => l?.startsWith(`${origin}/`));
  return {
    title: n.subject,
    body: n.sms.replace(/\s*(Review:)?\s*https?:\/\/\S+/g, "").trim(),
    url: link ? link.slice(origin.length) : n.requestId ? `/requests/${n.requestId}` : "/dashboard",
    tag: n.requestId,
  };
}
