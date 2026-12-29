import "server-only";
import crypto from "crypto";
import { db } from "./db";
import { awaitingAck, DOC_INFO } from "./documents";
import { money } from "./format";
import { appUrl } from "./mail";
import { smsEnabled, textPhone } from "./notify";
import { requireOrg } from "./org";
import { toE164 } from "./phone";
import { canAcknowledge, nextRefNo } from "./workflow";

/** People without an account who receive money: they sign on a member's device, by a private link, or on paper. */
export const LINK_DAYS = 7;
const TEXTS_A_DAY = 5;

const hash = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

/** The name and number typed for them, checked */
export async function receiverFrom(requestId: string, user: { id: string; phone: string | null }, rawName: unknown, rawPhone: unknown) {
  if (!(await canAcknowledge(requestId, user.id))) throw new Error("There is nothing for you to confirm on this request");
  const name = String(rawName ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
  if (name.length < 3) throw new Error("Enter the person's full name");
  const org = await requireOrg();
  const phone = toE164(String(rawPhone ?? ""), org.phoneCountry);
  if (!phone) throw new Error("Enter a valid phone number for them");
  const { settledById } = await db.request.findUniqueOrThrow({ where: { id: requestId }, select: { settledById: true } });
  const payer = settledById ? await db.user.findUnique({ where: { id: settledById }, select: { phone: true } }) : null;
  if (phone === toE164(user.phone, org.phoneCountry)) throw new Error("That is your own number. Enter theirs, or confirm that you received the money yourself.");
  if (payer && phone === toE164(payer.phone, org.phoneCountry)) throw new Error("That number belongs to the person who paid the money out");
  return { name, phone };
}

/** Text them a private link. Sending again replaces the earlier link. Returns the link only when testing without SMS. */
export async function sendSigningLink(requestId: string, userId: string, who: { name: string; phone: string }) {
  if (!(await requireOrg()).smsOn) throw new Error("SMS is turned off. Let them sign here or on paper.");
  if (!smsEnabled() && process.env.NODE_ENV === "production") throw new Error("Text messages aren't set up. Let them sign here or on paper.");
  const texts = await db.emailLog.findMany({
    where: { requestId, kind: "sign", createdAt: { gt: new Date(Date.now() - 86_400_000) } }, select: { createdAt: true }, orderBy: { createdAt: "desc" },
  });
  if (texts.length >= TEXTS_A_DAY) throw new Error("Too many links were sent for this request today. Try tomorrow, or let them sign on paper.");
  if (texts[0] && Date.now() - texts[0].createdAt.getTime() < 60_000) throw new Error("A link was just sent. Wait a minute before sending another.");
  const token = crypto.randomBytes(15).toString("base64url");
  const r = await wait(requestId, userId, who, { signVia: "LINK", signToken: hash(token), signExpires: new Date(Date.now() + LINK_DAYS * 86_400_000) });
  const link = appUrl(`/sign/${token}`);
  const sent = await textPhone({
    phone: who.phone, kind: "sign", requestId, subject: `Sign for money received: ${r.refNo}`,
    sms: `${who.name}, please sign that you received ${money(r.settleAmount ?? r.amount, r.currency)}: ${link} (valid ${LINK_DAYS} days). If you did not receive it, do not sign.`,
  });
  return sent || process.env.NODE_ENV === "production" ? null : link;
}

/** Get a form ready to print for them; the certificate number goes on it now */
export async function preparePaper(requestId: string, userId: string, who: { name: string; phone: string }) {
  const r = await wait(requestId, userId, who, { signVia: "PAPER", signToken: null, signExpires: null });
  if (r.docKind?.split(",").includes("HONOUR") && !r.certNo) {
    await db.$transaction(async (tx) => {
      const now = await tx.request.findUniqueOrThrow({ where: { id: requestId }, select: { certNo: true } });
      if (!now.certNo) await tx.request.update({ where: { id: requestId }, data: { certNo: await nextRefNo(tx, DOC_INFO.HONOUR.prefix) } });
    });
  }
}

async function wait(requestId: string, userId: string, who: { name: string; phone: string }, data: { signVia: string; signToken: string | null; signExpires: Date | null }) {
  const saved = await db.request.updateMany({ where: { id: requestId, status: "APPROVED", ackDueAt: { not: null }, ackAt: null }, data: { ...data, signName: who.name, signPhone: who.phone, signById: userId } });
  if (!saved.count) throw new Error("Someone has already confirmed receiving this money");
  return db.request.findUniqueOrThrow({ where: { id: requestId } });
}

export async function cancelSigning(requestId: string, userId: string) {
  if (!(await canAcknowledge(requestId, userId))) return;
  await db.request.updateMany({ where: { id: requestId, ackAt: null }, data: { signVia: null, signName: null, signPhone: null, signToken: null, signExpires: null, signById: null } });
}

/** What a private link is for: null when it is wrong, cancelled or expired */
export async function openSigningLink(token: string) {
  if (!/^[\w-]{20}$/.test(token)) return null;
  const r = await db.request.findUnique({ where: { signToken: hash(token) }, include: { department: { select: { name: true } } } });
  if (!r) return null;
  const about = { id: r.id, tokenHash: r.signToken!, amount: money(r.settleAmount ?? r.amount, r.currency), title: r.title, refNo: r.refNo };
  if (r.ackAt) return r.ackVia === "LINK" ? { ...about, signed: true as const, name: r.ackName ?? "", phone: r.ackPhone ?? "" } : null;
  if (r.status !== "APPROVED" || !awaitingAck(r) || r.signVia !== "LINK" || !r.signById || !r.signExpires || r.signExpires < new Date()) return null;
  return { ...about, signed: false as const, name: r.signName ?? "", phone: r.signPhone ?? "", sentById: r.signById };
}

/** People who signed for this department's money before, to fill in the name and number quickly */
export async function pastReceivers(departmentIds: string[]) {
  const rows = await db.request.findMany({
    where: { ackVia: { not: null }, OR: [{ departmentId: { in: departmentIds } }, { forDepartmentId: { in: departmentIds } }] },
    select: { ackName: true, ackPhone: true }, orderBy: { ackAt: "desc" }, distinct: ["ackPhone"], take: 50,
  });
  return rows.map((r) => ({ name: r.ackName ?? "", phone: r.ackPhone ?? "" }));
}
