import { after } from "next/server";
import "server-only";
import { db } from "./db";
import { esc, htmlToText, layout, mailEnabled, sendMail } from "./mail";
import { sendSms, smsEnabled } from "./sms";
import { plainSms } from "./sms-text";
import { getOrg } from "./org";
import { asPush, pushToUsers } from "./push";

/**
 * One notification -> an email, an SMS and a push to the person's devices, depending on what is configured
 * and on the person's preferences. Every message is written to the outbox
 * (EmailLog) first, then delivered; failures are retried up to MAX_ATTEMPTS and
 * can be retried again from Admin -> Message outbox.
 */
export type Notice = {
  userId: string;
  kind: string;
  subject: string;
  html: string; // email body (inside the branded layout)
  sms: string; // short text message, ideally < 160 characters
  requestId?: string;
};

const MAX_ATTEMPTS = 3;

/** Password reset and signing links are for the person only: never shown in the outbox, and wiped from it once sent */
export const hideReset = (text: string) => text.replace(/https?:\/\/[^\s"'<>]*\/(?:reset|sign)\/[^\s"'<>]+/g, "[private link]");

const PRIVATE_LINK = new Set<string | null>(["reset", "sign"]);

/** SMS is connected and an administrator hasn't switched it off */
export const smsActive = async () => smsEnabled() && ((await getOrg())?.smsOn ?? true);

/** A text to someone without an account. False when SMS isn't set up. */
export async function textPhone(m: { phone: string; kind: string; subject: string; sms: string; requestId?: string }) {
  const org = await getOrg();
  if (org && !org.smsOn) return false;
  const row = await db.emailLog.create({
    data: {
      channel: "sms", to: m.phone, subject: m.subject, html: "", body: plainSms(`${org?.shortName || org?.name || "StewardFlow"}: ${m.sms}`).slice(0, 459), kind: m.kind,
      requestId: m.requestId, status: smsEnabled() ? "QUEUED" : "LOGGED",
    },
  });
  if (smsEnabled()) later(() => deliver([row.id]));
  return smsEnabled();
}

export async function notify(notices: Notice[]) {
  if (!notices.length) return;
  // Devices first: it's the quickest. (Someone being invited has none yet.)
  later(() => pushToUsers(notices.filter((n) => n.kind !== "invite" && n.kind !== "reset").map((n) => ({ userId: n.userId, push: asPush(n) }))));
  const org = await getOrg();
  const orgName = org?.shortName || org?.name || "StewardFlow";
  const users = await db.user.findMany({
    where: { id: { in: [...new Set(notices.map((n) => n.userId))] } },
    select: { id: true, email: true, phone: true, notifyEmail: true, notifySms: true, isActive: true },
  });
  const ids: string[] = [];
  for (const n of notices) {
    const u = users.find((x) => x.id === n.userId);
    if (!u) continue;
    // Invitations and security notices go out even when alerts are switched off
    const essential = n.kind === "invite" || n.kind === "security" || n.kind === "reset";
    if (u.email && (u.notifyEmail || essential)) {
      const html = layout(org?.name ?? "StewardFlow", n.subject, n.html);
      const row = await db.emailLog.create({
        data: {
          channel: "email", to: u.email, subject: n.subject, html, body: htmlToText(n.html), kind: n.kind,
          userId: u.id, requestId: n.requestId, status: mailEnabled() ? "QUEUED" : "LOGGED",
        },
      });
      if (mailEnabled()) ids.push(row.id);
    }
    if (u.phone && (org?.smsOn ?? true) && (u.notifySms || essential)) {
      const text = plainSms(`${orgName}: ${n.sms}`).slice(0, 459); // max 3 SMS segments
      const row = await db.emailLog.create({
        data: {
          channel: "sms", to: u.phone, subject: n.subject, html: "", body: text, kind: n.kind,
          userId: u.id, requestId: n.requestId, status: smsEnabled() ? "QUEUED" : "LOGGED",
        },
      });
      if (smsEnabled()) ids.push(row.id);
    }
  }
  // Deliver in the background so approvals never wait on SMTP or the SMS gateway
  if (ids.length) later(() => deliver(ids));
}

/** Fire-and-forget wrapper used by the workflow */
export function queueNotices(notices: Notice[]) {
  later(() => notify(notices));
}

/**
 * Run work after the response has been sent. On Vercel, `after()` keeps the function alive until it finishes
 * (a plain un-awaited promise can be cut off or hold things up); outside a request (scripts) it just runs.
 */
function later(work: () => Promise<unknown>) {
  const run = () => work().catch((e) => console.error("notify", e));
  try {
    after(run);
  } catch {
    void run();
  }
}

async function deliver(ids: string[]) {
  await Promise.all(ids.map(deliverOne));
}

async function deliverOne(id: string) {
  // claim the row so two workers never send the same message
  const claimed = await db.emailLog.updateMany({
    where: { id, status: "QUEUED" },
    data: { status: "SENDING", attempts: { increment: 1 } },
  });
  if (!claimed.count) return;
  const m = await db.emailLog.findUniqueOrThrow({ where: { id } });
  // asked again right before sending, in case it was switched off meanwhile
  if (m.channel === "sms" && !(await db.organization.findUnique({ where: { id: "org" }, select: { smsOn: true } }))?.smsOn) {
    await db.emailLog.update({ where: { id }, data: { status: "LOGGED", error: null } });
    return;
  }
  const r = m.channel === "sms" ? await sendSms(m.to, m.body) : await sendMail(m.to, m.subject, m.html, m.body);
  if (r.ok) {
    await db.emailLog.update({ where: { id }, data: { status: "SENT", sentAt: new Date(), error: null, providerId: r.id ?? null, ...(PRIVATE_LINK.has(m.kind) ? { html: hideReset(m.html), body: hideReset(m.body) } : {}) } });
    return;
  }
  const again = r.retry && m.attempts < MAX_ATTEMPTS;
  await db.emailLog.update({ where: { id }, data: { status: again ? "QUEUED" : "FAILED", error: r.error } });
  if (again) setTimeout(() => void deliverOne(id).catch(() => {}), 5_000 * m.attempts);
}

/** Admin: send anything still queued (e.g. after a restart) and retry failures */
export async function retryOutbox(includeFailed: boolean) {
  const sms = await smsActive();
  if (includeFailed) {
    await db.emailLog.updateMany({ where: { status: "FAILED", ...(sms ? {} : { channel: "email" }) }, data: { status: "QUEUED", attempts: 0, error: null } });
  }
  // rows stuck in SENDING for 10+ minutes (process died mid-send) are re-queued
  await db.emailLog.updateMany({
    where: { status: "SENDING", createdAt: { lt: new Date(Date.now() - 10 * 60_000) } },
    data: { status: "QUEUED" },
  });
  const queued = await db.emailLog.findMany({
    where: {
      status: "QUEUED",
      OR: [...(mailEnabled() ? [{ channel: "email" }] : []), ...(sms ? [{ channel: "sms" }] : [])],
    },
    select: { id: true },
    take: 100,
    orderBy: { createdAt: "asc" },
  });
  await deliver(queued.map((q) => q.id));
  return queued.length;
}

/** Switch every SMS on or off. Ones still waiting are dropped, so they don't all go out late when it's on again. */
export async function setSms(on: boolean) {
  await db.organization.update({ where: { id: "org" }, data: { smsOn: on } });
  if (!on) await db.emailLog.updateMany({ where: { channel: "sms", status: "QUEUED" }, data: { status: "LOGGED" } });
}

export { esc, mailEnabled, smsEnabled };
