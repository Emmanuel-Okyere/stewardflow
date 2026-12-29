import "server-only";
import type { Prisma, WorkflowStep } from "@prisma/client";
import { db } from "./db";
import { appUrl, button, esc } from "./mail";
import { queueNotices, type Notice } from "./notify";
import { money } from "./format";
import { getOrg } from "./org";
import { awaitingAck, DOC_INFO, documentSet, PAYMENT_METHODS, RECEIPT_METHODS, slotOf, type Thresholds } from "./documents";

type Tx = Prisma.TransactionClient;
/** Room to wait for the single SQLite writer (background notifications) before giving up */
const TX = { maxWait: 10_000, timeout: 20_000 };
type Mail = Notice;

/* ------------------------------------------------------------------ */
/* Reference numbers                                                   */
/* ------------------------------------------------------------------ */
export async function nextRefNo(tx: Tx, prefix: string) {
  const year = new Date().getFullYear();
  const key = `${prefix}-${year}`;
  const c = await tx.counter.upsert({
    where: { key },
    create: { key, value: 1 },
    update: { value: { increment: 1 } },
  });
  return `${prefix}-${year}-${String(c.value).padStart(4, "0")}`;
}

/* ------------------------------------------------------------------ */
/* Resolving who approves a step                                       */
/* ------------------------------------------------------------------ */
type ReqCtx = { id: string; requesterId: string; departmentId: string };

export async function resolveCandidates(
  tx: Tx,
  step: Pick<WorkflowStep, "approverKind" | "approverRoles" | "approverUserId">,
  req: ReqCtx,
): Promise<string[]> {
  const active = { isActive: true };
  switch (step.approverKind) {
    case "LINE_MANAGER": {
      const requester = await tx.user.findUnique({ where: { id: req.requesterId }, select: { reportsTo: true } });
      if (requester?.reportsTo?.isActive) return [requester.reportsTo.id];
      // fall back to the department's Elder in Charge
      const dept = await tx.department.findUnique({ where: { id: req.departmentId }, include: { elderInCharge: true } });
      return dept?.elderInCharge?.isActive ? [dept.elderInCharge.id] : [];
    }
    case "DEPARTMENT_ELDER": {
      const dept = await tx.department.findUnique({ where: { id: req.departmentId }, include: { elderInCharge: true } });
      return dept?.elderInCharge?.isActive ? [dept.elderInCharge.id] : [];
    }
    case "DEPARTMENT_HEAD": {
      const heads = await tx.membership.findMany({
        where: { departmentId: req.departmentId, isActive: true, position: "HEAD", user: active },
        select: { userId: true },
      });
      return heads.map((h) => h.userId);
    }
    case "ROLES": {
      const keys = (step.approverRoles ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      if (!keys.length) return [];
      const users = await tx.user.findMany({
        where: { ...active, roles: { some: { role: { key: { in: keys } } } } },
        select: { id: true },
      });
      return users.map((u) => u.id);
    }
    case "USER": {
      if (!step.approverUserId) return [];
      const u = await tx.user.findUnique({ where: { id: step.approverUserId } });
      return u?.isActive ? [u.id] : [];
    }
    default:
      return [];
  }
}

export const approverKindLabel = (kind: string, lineManagerLabel = "Elder in Charge") =>
  ({
    LINE_MANAGER: `Requester's ${lineManagerLabel}`,
    DEPARTMENT_ELDER: `Department's ${lineManagerLabel}`,
    DEPARTMENT_HEAD: "Department head",
    ROLES: "Anyone holding a role",
    USER: "A specific person",
  })[kind] ?? kind;

/* ------------------------------------------------------------------ */
/* Submit / resubmit                                                   */
/* ------------------------------------------------------------------ */
export async function submitRequest(requestId: string, userId: string) {
  const mails: Mail[] = [];
  await db.$transaction(async (tx) => {
    const req = await tx.request.findUniqueOrThrow({
      where: { id: requestId },
      include: { type: { include: { steps: { orderBy: { order: "asc" } } } }, requester: true },
    });
    if (req.requesterId !== userId) throw new Error("Only the requester can submit this request");
    if (!["DRAFT", "RETURNED"].includes(req.status)) throw new Error("This request has already been submitted");
    if (!req.type.steps.length) throw new Error("This request type has no approval steps configured yet");

    const resubmission = req.status === "RETURNED";
    await tx.requestApproval.deleteMany({ where: { requestId } });

    // Steps that don't apply to this amount (e.g. treasurer payment under GH₵5,000) are left out entirely
    for (const s of req.type.steps.filter((s) => stepApplies(s, req.amount))) {
      await tx.requestApproval.create({
        data: {
          requestId,
          order: s.order,
          name: s.name,
          actionLabel: s.actionLabel,
          signsAs: s.signsAs,
          capturesSettlement: s.capturesSettlement,
          status: "WAITING",
        },
      });
    }

    await tx.request.update({
      where: { id: requestId },
      data: {
        status: "PENDING",
        submittedAt: new Date(),
        completedAt: null,
        requesterSignatureKey: req.requester.signatureKey,
        docNo: null,
        certNo: null,
        docKind: null,
        settleMethod: null,
        settleRef: null,
        settleAmount: null,
        settleDate: null,
        settleParty: null,
        settleAccountId: null,
        splits: { deleteMany: {} },
        settledById: null,
        settledAt: null,
        ackDueAt: null, ackAt: null, ackById: null, ackName: null, ackPhone: null, ackSignatureKey: null,
        ackVia: null, ackWitness: null, ackWitnessSignatureKey: null,
        signVia: null, signName: null, signPhone: null, signToken: null, signExpires: null, signById: null,
      },
    });
    await tx.activity.create({
      data: { requestId, userId, action: "SUBMITTED", note: resubmission ? "Resubmitted after changes" : null },
    });
    await activateNext(tx, requestId, mails);
  }, TX);
  flush(mails);
}

/* ------------------------------------------------------------------ */
/* Moving the request along                                            */
/* ------------------------------------------------------------------ */
async function activateNext(tx: Tx, requestId: string, mails: Mail[]) {
  const req = await tx.request.findUniqueOrThrow({
    where: { id: requestId },
    include: {
      type: { include: { steps: true } },
      requester: true,
      department: true,
      approvals: { orderBy: { order: "asc" } },
    },
  });

  for (const appr of req.approvals) {
    if (appr.status !== "WAITING") continue;
    const step = req.type.steps.find((s) => s.order === appr.order);
    let ids = step ? await resolveCandidates(tx, step, req) : [];
    const note: string | null = null;

    const wasOnlyRequester = ids.length > 0 && ids.every((id) => id === req.requesterId);
    ids = ids.filter((id) => id !== req.requesterId); // nobody approves their own request

    if (!ids.length && wasOnlyRequester) {
      await tx.requestApproval.update({
        where: { id: appr.id },
        data: { status: "SKIPPED", note: "Requester holds this office – step skipped", actedAt: new Date() },
      });
      await tx.activity.create({ data: { requestId, action: "SKIPPED", note: `${appr.name}: requester holds this office` } });
      continue;
    }

    if (!ids.length) {
      // Nobody found for this step: administrators take it so the request never gets stuck (quietly)
      const admins = await tx.user.findMany({
        where: { isActive: true, id: { not: req.requesterId }, roles: { some: { role: { isAdmin: true } } } },
        select: { id: true },
      });
      ids = admins.map((a) => a.id);
    }

    await tx.requestApproval.update({
      where: { id: appr.id },
      data: {
        status: "PENDING",
        activatedAt: new Date(),
        note,
        candidates: { create: ids.map((userId) => ({ userId })) },
      },
    });
    await tx.request.update({ where: { id: requestId }, data: { currentStep: appr.order } });

    const people = await tx.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    const link = appUrl(`/requests/${req.id}`);
    for (const p of people) {
      mails.push({
        userId: p.id,
        kind: "approval_needed",
        requestId: req.id,
        sms: `${req.refNo} "${short(req.title)}"${req.type.hasAmount ? ` (${money(req.amount, req.currency)})` : ""} from ${req.requester.name} is waiting for you (${appr.name}). Review: ${link}`,
        subject: `Action needed: ${req.refNo} – ${req.title}`,
        html: `<p>Hello ${esc(p.name)},</p>
<p><b>${esc(req.requester.name)}</b> (${esc(req.department.name)}) has a <b>${esc(req.type.name)}</b> waiting for you at the
<b>${esc(appr.name)}</b> step.</p>
<table style="margin:16px 0;border-collapse:collapse">
<tr><td style="padding:4px 12px 4px 0;color:#6b7280">Reference</td><td><b>${esc(req.refNo)}</b></td></tr>
<tr><td style="padding:4px 12px 4px 0;color:#6b7280">Title</td><td>${esc(req.title)}</td></tr>
${req.type.hasAmount ? `<tr><td style="padding:4px 12px 4px 0;color:#6b7280">Amount</td><td><b>${money(req.amount, req.currency)}</b></td></tr>` : ""}
</table>
<p>Please open and review the request before you ${esc(appr.actionLabel.toLowerCase())}.</p>
<p style="margin-top:24px">${button(link, "Review request")}</p>
<p style="font-size:13px;color:#6b7280">If you're not signed in, you'll be asked to sign in first and then taken straight to this request.</p>`,
      });
    }
    return;
  }

  // No steps left – the request is complete
  // paid on the way through: the treasurer has already said whether it needs a receipt
  const issued = req.type.category === "EXPENSE" && req.settledAt && req.needsReceipt != null
    ? await issueDocs(tx, req, req.needsReceipt)
    : { docKind: req.docKind, docNo: req.docNo, summary: "" };
  await tx.request.update({
    where: { id: requestId },
    data: { status: "APPROVED", currentStep: null, completedAt: new Date(), docKind: issued.docKind, docNo: issued.docNo },
  });
  await tx.activity.create({
    data: {
      requestId,
      action: "COMPLETED",
      note: issued.summary ? `All approvals completed · ${issued.summary} issued` : "All approvals completed",
    },
  });
  const income = req.type.category === "INCOME";
  const received = req.settleAmount ?? req.amount;
  mails.push({
    userId: req.requesterId,
    kind: "request_approved",
    requestId: req.id,
    sms: income
      ? `${money(received, req.currency)} for ${req.refNo} "${short(req.title)}" has been received by the treasury. ${appUrl(`/requests/${req.id}`)}`
      : `Your ${req.type.name.toLowerCase()} ${req.refNo} "${short(req.title)}" is fully approved. ${appUrl(`/requests/${req.id}`)}`,
    subject: income ? `Received: ${req.refNo} – ${req.title}` : `Approved: ${req.refNo} – ${req.title}`,
    html: income
      ? `<p>Hello ${esc(req.requester.name)},</p><p>The treasury has confirmed receipt of <b>${money(received, req.currency)}</b> for <b>${esc(req.refNo)}</b>.</p>
<p style="margin-top:24px">${button(appUrl(`/requests/${req.id}`), "View record")}</p>`
      : `<p>Hello ${esc(req.requester.name)},</p><p>Your ${esc(req.type.name.toLowerCase())}
<b>${esc(req.refNo)}</b> has completed every approval step.</p>
<p style="margin-top:24px">${button(appUrl(`/requests/${req.id}`), "View request")}</p>`,
  });

  // Already paid on the way through: the department now confirms who received the money
  if (req.type.category === "EXPENSE" && req.settledAt) await askForAck(tx, requestId, mails);

  // Keep the Elder in Charge informed (e.g. income they don't approve)
  if (req.type.notifyElderOnComplete) {
    const elderId = (req.requester.reportsToId && req.requester.reportsToId !== req.requesterId ? req.requester.reportsToId : null)
      ?? (req.department.elderInChargeId !== req.requesterId ? req.department.elderInChargeId : null);
    if (elderId) {
      const diff = income && req.settleAmount != null && Math.abs(req.settleAmount - req.amount) >= 0.01;
      mails.push({
        userId: elderId,
        kind: "income_received",
        requestId: req.id,
        sms: `${req.department.name}: ${money(received, req.currency)} received for ${req.refNo} "${short(req.title)}"${diff ? ` (declared ${money(req.amount, req.currency)})` : ""}. ${appUrl(`/requests/${req.id}`)}`,
        subject: `${money(received, req.currency)} received – ${req.department.name}`,
        html: `<p>For your information:</p>
<p>The treasury has received <b>${money(received, req.currency)}</b> from <b>${esc(req.department.name)}</b>
for <b>${esc(req.refNo)} – ${esc(req.title)}</b>, recorded by ${esc(req.requester.name)}.</p>
${diff ? `<p style="color:#b45309">The amount declared was ${money(req.amount, req.currency)}; ${money(received, req.currency)} was actually received.</p>` : ""}
<p style="margin-top:24px">${button(appUrl(`/requests/${req.id}`), "View record")}</p>`,
      });
    }
  }
}

/**
 * Settles which forms a paid expense gets: a pay voucher (PV-/SDA-) when it needs a receipt, otherwise the
 * Honour Certificate (HC-, numbered when receipt of the money is confirmed). Numbers already given are kept.
 */
async function issueDocs(tx: Tx, r: { amount: number; docNo: string | null }, needsReceipt: boolean) {
  const org = await tx.organization.findUnique({ where: { id: "org" } });
  const kinds = documentSet(r.amount, needsReceipt, { voucherLimit: org?.voucherLimit ?? 100, sdaThreshold: org?.sdaThreshold ?? 5000 });
  const voucher = kinds.find((k) => k === "VOUCHER" || k === "SDA");
  const isNew = !!voucher && !r.docNo?.startsWith(`${DOC_INFO[voucher].prefix}-`);
  const docNo = isNew ? await nextRefNo(tx, DOC_INFO[voucher].prefix) : r.docNo;
  return { docKind: kinds.join(","), docNo, summary: isNew ? `${DOC_INFO[voucher].title} ${docNo}` : "" };
}

/** The treasurer's answer to "Does this payment need a receipt?" */
function receiptAnswer(s: Settlement | undefined) {
  if (typeof s?.needsReceipt !== "boolean") throw new Error("Say whether this payment needs a receipt");
  return s.needsReceipt;
}

/* ------------------------------------------------------------------ */
/* Approver actions                                                    */
/* ------------------------------------------------------------------ */
export type Decision = "APPROVE" | "REJECT" | "RETURN";

export type Settlement = {
  method?: string | null;
  ref?: string | null;
  amount?: number | null;
  date?: string | null;
  party?: string | null;
  paidTo?: string | null;
  accountId?: string | null;
  /** expense: yes = pay voucher, no = Honour Certificate */
  needsReceipt?: boolean | null;
  /** the payment spread across accounts: amount empty on a single row = the whole amount */
  splits?: { accountId: string; amount: number | null }[];
};

/** Validates payment (expense) or receipt (income) details and returns the fields to save */
/** The chosen account, checked against the active accounts (required once any exist) */
/**
 * The account(s) the money came from / went into. A payment can be split across several accounts;
 * the parts must be different accounts and add up exactly to the total. Required once any account exists.
 */
async function settlementAccount(tx: Tx, category: string, s: Settlement | undefined, total: number, currency: string, keepIds: string[] = []) {
  // active accounts, plus those already on the payment (so a switched-off account can stay when correcting)
  const usable = await tx.paymentAccount.findMany({ where: { OR: [{ isActive: true }, ...(keepIds.length ? [{ id: { in: keepIds } }] : [])] }, select: { id: true, name: true } });
  if (!usable.length) return { settleAccountId: null, accountName: null, splits: [] as { accountId: string; amount: number }[] };

  let rows = (s?.splits ?? []).filter((r) => r.accountId);
  if (!rows.length && s?.accountId) rows = [{ accountId: s.accountId, amount: null }];
  if (!rows.length) throw new Error(category === "INCOME" ? "Choose the account the money went into" : "Choose the account it was paid from");
  if (rows.length === 1 && (rows[0]!.amount == null || Number.isNaN(rows[0]!.amount))) rows = [{ accountId: rows[0]!.accountId, amount: total }];

  const seen = new Set<string>();
  const splits = rows.map((r) => {
    const acct = usable.find((a) => a.id === r.accountId);
    if (!acct) throw new Error("Choose a valid account for each part of the payment");
    if (seen.has(acct.id)) throw new Error(`${acct.name} is listed twice. Put its full share on one line`);
    seen.add(acct.id);
    const amount = Math.round(Number(r.amount) * 100) / 100;
    if (!(amount > 0)) throw new Error(`Enter the amount for ${acct.name}`);
    return { accountId: acct.id, amount, name: acct.name };
  });
  const sum = Math.round(splits.reduce((n, x) => n + x.amount, 0) * 100) / 100;
  if (Math.abs(sum - total) >= 0.01)
    throw new Error(`The accounts add up to ${money(sum, currency)} but the ${category === "INCOME" ? "amount received" : "payment"} is ${money(total, currency)}`);

  const main = [...splits].sort((a, b) => b.amount - a.amount)[0]!;
  return {
    // the account with the biggest share, for places that show a single account
    settleAccountId: main.accountId,
    accountName: splitLabel(splits, currency),
    splits: splits.map(({ accountId, amount }) => ({ accountId, amount })),
  };
}

/** "Main account" or "Main account GH₵700.00 + Welfare account GH₵300.00" */
export function splitLabel(splits: { name: string; amount: number }[], currency: string) {
  if (!splits.length) return null;
  if (splits.length === 1) return splits[0]!.name;
  return splits.map((x) => `${x.name} ${money(x.amount, currency)}`).join(" + ");
}

async function saveSplits(tx: Tx, requestId: string, splits: { accountId: string; amount: number }[]) {
  await tx.paymentSplit.deleteMany({ where: { requestId } });
  if (splits.length) await tx.paymentSplit.createMany({ data: splits.map((x) => ({ ...x, requestId })) });
}

function settlementData(category: string, s: Settlement | undefined, declared: number, userId: string) {
  const method = s?.method?.trim() ?? "";
  const ref = s?.ref?.trim() || null;
  const allowed: readonly string[] = category === "INCOME" ? RECEIPT_METHODS : PAYMENT_METHODS;
  if (!allowed.includes(method)) throw new Error(category === "INCOME" ? "Choose how the money was received" : "Choose the payment method");
  if (category !== "INCOME" && method !== "Cash" && !ref)
    throw new Error(method === "Cheque" ? "Enter the cheque number" : "Enter the transaction reference");
  const amount = category === "INCOME" ? Number(s?.amount) : declared;
  if (!(amount > 0)) throw new Error("Enter the amount received");
  const date = s?.date ? new Date(s.date) : new Date();
  if (Number.isNaN(date.getTime())) throw new Error("Enter a valid date");
  if (s?.date && s.date > new Date().toISOString().slice(0, 10)) throw new Error(category === "INCOME" ? "The date received can't be in the future" : "The payment date can't be in the future");
  return {
    settleMethod: method,
    settleRef: ref,
    settleAmount: Math.round(amount * 100) / 100,
    settleDate: date,
    settleParty: s?.party?.trim() || null,
    settledById: userId,
    settledAt: new Date(),
  };
}

export async function actOnRequest(
  requestId: string,
  userId: string,
  decision: Decision,
  comment: string | null,
  settlement?: Settlement,
) {
  const mails: Mail[] = [];
  await db.$transaction(async (tx) => {
    const req = await tx.request.findUniqueOrThrow({
      where: { id: requestId },
      include: { requester: true, type: true },
    });
    if (req.status !== "PENDING") throw new Error("This request is not awaiting approval");

    const appr = await tx.requestApproval.findFirst({
      where: { requestId, status: "PENDING" },
      include: { candidates: true },
      orderBy: { order: "asc" },
    });
    if (!appr) throw new Error("No pending step found");
    if (!appr.candidates.some((c) => c.userId === userId)) throw new Error("You are not an approver for this step");

    // Viewed-before-approved rule
    const view = await tx.requestView.findUnique({ where: { requestId_userId: { requestId, userId } } });
    if (!view || (appr.activatedAt && view.lastViewedAt < appr.activatedAt))
      throw new Error("Open the request before acting on it");

    const actor = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (decision === "APPROVE" && !actor.signatureKey)
      throw new Error("Add your signature in My profile first");
    if (decision !== "APPROVE" && !comment?.trim()) throw new Error("Please give a reason");

    const status = decision === "APPROVE" ? "APPROVED" : decision === "REJECT" ? "REJECTED" : "RETURNED";
    if (decision === "APPROVE" && appr.capturesSettlement) {
      const data = settlementData(req.type.category, settlement, req.amount, userId);
      const { settleAccountId, accountName, splits } = await settlementAccount(tx, req.type.category, settlement, data.settleAmount, req.currency);
      // income recorded without a "Date received": take the day the treasury says the money came in
      const receipt = req.type.category === "EXPENSE" ? { needsReceipt: receiptAnswer(settlement) } : {};
      const fillReceived = req.type.category === "INCOME" && !req.neededBy ? { neededBy: data.settleDate } : {};
      await tx.request.update({ where: { id: requestId }, data: { ...data, settleAccountId, ...receipt, ...fillReceived } });
      await saveSplits(tx, requestId, splits);
      const diff = req.type.category === "INCOME" && Math.abs(data.settleAmount - req.amount) >= 0.01;
      await tx.activity.create({
        data: {
          requestId,
          userId,
          action: "EDITED",
          note:
            req.type.category === "INCOME"
              ? `Receipt recorded: ${money(data.settleAmount, req.currency)} by ${data.settleMethod}${data.settleRef ? ` (${data.settleRef})` : ""}${accountName ? ` into ${accountName}` : ""}${diff ? ` · declared ${money(req.amount, req.currency)}` : ""}`
              : `Payment recorded: ${data.settleMethod}${data.settleRef ? ` ${data.settleRef}` : ""}${accountName ? ` from ${accountName}` : ""}${data.settleParty ? ` · received by ${data.settleParty}` : ""}`,
        },
      });
    }
    await tx.requestApproval.update({
      where: { id: appr.id },
      data: {
        status,
        actedAt: new Date(),
        actedById: userId,
        comment: comment?.trim() || null,
        signatureKey: decision === "APPROVE" ? actor.signatureKey : null,
      },
    });
    await tx.activity.create({
      data: { requestId, userId, action: status, note: [appr.name, comment?.trim()].filter(Boolean).join(" — ") },
    });

    if (decision === "APPROVE") {
      await activateNext(tx, requestId, mails);
      return;
    }

    await tx.request.update({
      where: { id: requestId },
      data: { status, currentStep: null, completedAt: decision === "REJECT" ? new Date() : null },
    });
    mails.push({
      userId: req.requesterId,
      kind: decision === "REJECT" ? "request_declined" : "request_returned",
      requestId: req.id,
      sms: `${actor.name} ${decision === "REJECT" ? "declined" : "returned"} ${req.refNo} "${short(req.title)}": ${short(comment ?? "", 70)}. ${appUrl(`/requests/${req.id}`)}`,
      subject: `${decision === "REJECT" ? "Declined" : "Returned for changes"}: ${req.refNo} – ${req.title}`,
      html: `<p>Hello ${esc(req.requester.name)},</p>
<p><b>${esc(actor.name)}</b> ${decision === "REJECT" ? "declined" : "returned"} your request <b>${esc(req.refNo)}</b> at the
<b>${esc(appr.name)}</b> step.</p>
<blockquote style="border-left:3px solid #9ed3c9;margin:16px 0;padding:8px 14px;color:#374151">${esc(comment ?? "")}</blockquote>
${decision === "RETURN" ? "<p>You can make the changes and resubmit it.</p>" : ""}
<p style="margin-top:24px">${button(appUrl(`/requests/${req.id}`), "Open request")}</p>`,
    });
  }, TX);
  flush(mails);
}

/* ------------------------------------------------------------------ */
/* Confirming who received the money                                   */
/* ------------------------------------------------------------------ */

/**
 * Who can confirm receipt: members of the requesting department or of the department the money is for,
 * but not the treasurer who paid it out. If that leaves nobody, the requester confirms.
 */
async function ackPeople(tx: Tx, r: { departmentId: string; forDepartmentId: string | null; requesterId: string; settledById: string | null }) {
  const departments = [r.departmentId, ...(r.forDepartmentId ? [r.forDepartmentId] : [])];
  const members = await tx.membership.findMany({
    where: { isActive: true, departmentId: { in: departments }, user: { isActive: true }, ...(r.settledById ? { userId: { not: r.settledById } } : {}) },
    select: { userId: true, position: true },
  });
  if (!members.length) return { ids: [r.requesterId], heads: [r.requesterId] };
  return {
    ids: [...new Set(members.map((m) => m.userId))],
    heads: [...new Set(members.filter((m) => m.position === "HEAD").map((m) => m.userId))],
  };
}

export async function canAcknowledge(requestId: string, userId: string) {
  const r = await db.request.findUnique({ where: { id: requestId } });
  if (!r || r.status !== "APPROVED" || !awaitingAck(r)) return false;
  return (await ackPeople(db, r)).ids.includes(userId);
}

/** Opens the "money received" step and tells the requester, or the department's head when the requester can't confirm */
async function askForAck(tx: Tx, requestId: string, mails: Mail[]) {
  const r = await tx.request.update({ where: { id: requestId }, data: { ackDueAt: new Date() }, include: { department: true } });
  const { ids, heads } = await ackPeople(tx, r);
  const to = ids.includes(r.requesterId) ? [r.requesterId] : heads.length ? heads : ids;
  const link = appUrl(`/requests/${r.id}#receive`);
  const amount = money(r.settleAmount ?? r.amount, r.currency);
  for (const userId of to) {
    mails.push({
      userId,
      kind: "receipt_needed",
      requestId: r.id,
      sms: `${amount} for ${r.refNo} "${short(r.title)}" has been paid out. Whoever received it should confirm: ${link}`,
      subject: `Confirm money received: ${r.refNo} – ${r.title}`,
      html: `<p>The treasury has paid out <b>${amount}</b> for <b>${esc(r.refNo)} – ${esc(r.title)}</b> (${esc(r.department.name)}).</p>
<p>The person in the department who received the money should open the request and confirm it.</p>
<p style="margin-top:24px">${button(link, "Confirm money received")}</p>`,
    });
  }
}

/** Someone without an account who took the money. `token` (hashed) is what allows it when they sign by link. */
export type OutsideReceiver = { name: string; phone: string; signatureKey: string | null } & ({ via: "HERE" | "PAPER" } | { via: "LINK"; token: string });

/**
 * The money is signed for; this issues the Honour Certificate. Either the member received it themselves, or
 * `outside` did and the member is the witness (for a link: the one who sent it).
 */
export async function acknowledgeReceipt(requestId: string, userId: string, outside?: OutsideReceiver) {
  const mails: Mail[] = [];
  await db.$transaction(async (tx) => {
    const r = await tx.request.findUniqueOrThrow({ where: { id: requestId } });
    if (r.ackAt) throw new Error(`${r.ackName ?? "Someone"} has already confirmed receiving this money`);
    if (r.status !== "APPROVED" || !awaitingAck(r)) throw new Error("There is no payment to confirm on this request yet");
    const byLink = outside?.via === "LINK";
    if (!byLink && !(await ackPeople(tx, r)).ids.includes(userId)) throw new Error("Only a member of the department can confirm receiving this money");
    const actor = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (!byLink && !actor.signatureKey) throw new Error("Add your signature in My profile first");

    const who = outside ?? actor;
    // claim it first, so two people confirming at once can't both be recorded
    const claimed = await tx.request.updateMany({
      // a link must still be the current one: not cancelled, replaced or expired meanwhile
      where: { id: requestId, ackAt: null, ...(outside?.via === "LINK" ? { signVia: "LINK", signToken: outside.token, signExpires: { gt: new Date() } } : {}) },
      data: {
        ackAt: new Date(), ackById: userId,
        ackName: who.name, ackPhone: who.phone, ackSignatureKey: who.signatureKey, settleParty: who.name,
        ...(outside ? { ackVia: outside.via, ackWitness: actor.name, ackWitnessSignatureKey: byLink ? null : actor.signatureKey } : {}),
        // the used link keeps its token so it can say "signed" when opened again
        signVia: null, signName: null, signPhone: null, signExpires: null, signById: null, ...(byLink ? {} : { signToken: null }),
      },
    });
    if (!claimed.count) throw new Error(byLink ? "This link can no longer be used" : "Someone has already confirmed receiving this money");

    let certNo = r.certNo;
    if (r.docKind?.split(",").includes("HONOUR") && !certNo) {
      certNo = await nextRefNo(tx, DOC_INFO.HONOUR.prefix);
      await tx.request.update({ where: { id: requestId }, data: { certNo } });
    }
    const amount = money(r.settleAmount ?? r.amount, r.currency);
    await tx.activity.create({
      data: { requestId, userId, action: outside ? "ACKNOWLEDGED_OUTSIDE" : "ACKNOWLEDGED", note: `${amount}${outside ? ` · ${outside.name} (${outside.phone}) ${{ HERE: "signed in person", LINK: "signed by private link", PAPER: "signed on paper" }[outside.via]}` : ""}${certNo ? ` · ${DOC_INFO.HONOUR.title} ${certNo} issued` : ""}` },
    });
    for (const id of new Set([r.requesterId, r.settledById, ...(byLink ? [userId] : [])])) {
      if (!id || (id === userId && !byLink)) continue;
      mails.push({
        userId: id,
        kind: "receipt_confirmed",
        requestId,
        sms: `${who.name} confirmed receiving ${amount} for ${r.refNo} "${short(r.title)}". ${appUrl(`/requests/${requestId}`)}`,
        subject: `Money received: ${r.refNo} – ${r.title}`,
        html: `<p><b>${esc(who.name)}</b> confirmed receiving <b>${amount}</b> for <b>${esc(r.refNo)} – ${esc(r.title)}</b>.</p>
<p style="margin-top:24px">${button(appUrl(`/requests/${requestId}`), "Open request")}</p>`,
      });
    }
  }, TX);
  flush(mails);
}

/** Treasurer records payment on an approved expense that didn't need the payment step (e.g. under the SDA threshold) */
export async function recordPayment(requestId: string, userId: string, settlement: Settlement) {
  const mails: Mail[] = [];
  await db.$transaction(async (tx) => {
    const req = await tx.request.findUniqueOrThrow({ where: { id: requestId }, include: { type: true } });
    if (req.status !== "APPROVED" || req.type.category !== "EXPENSE") throw new Error("Only approved expenses can be paid");
    if (req.settledAt) throw new Error("Payment has already been recorded");
    const data = settlementData("EXPENSE", settlement, req.amount, userId);
    const { settleAccountId, accountName, splits } = await settlementAccount(tx, "EXPENSE", settlement, data.settleAmount, req.currency);
    const needsReceipt = receiptAnswer(settlement);
    const { docKind, docNo, summary } = await issueDocs(tx, req, needsReceipt);
    await tx.request.update({ where: { id: requestId }, data: { ...data, settleAccountId, needsReceipt, docKind, docNo } });
    await saveSplits(tx, requestId, splits);
    await tx.activity.create({
      data: { requestId, userId, action: "EDITED", note: `Payment recorded: ${data.settleMethod}${data.settleRef ? ` ${data.settleRef}` : ""}${accountName ? ` from ${accountName}` : ""}${summary ? ` · ${summary} issued` : ""}` },
    });
    await askForAck(tx, requestId, mails);
  }, TX);
  flush(mails);
}

/**
 * Treasury corrects a payment/receipt already recorded. A reason is required and every change is kept
 * in the request's history ("was → now") so the audit trail shows what was altered, by whom and why.
 */
export async function editPayment(requestId: string, userId: string, settlement: Settlement, reason: string) {
  if (!reason.trim()) throw new Error("Say why the payment details are being changed");
  await db.$transaction(async (tx) => {
    const req = await tx.request.findUniqueOrThrow({
      where: { id: requestId },
      include: { type: true, settleAccount: true, splits: { include: { account: { select: { name: true } } }, orderBy: { amount: "desc" } } },
    });
    if (!req.settledAt) throw new Error("No payment has been recorded yet");
    const category = req.type.category;
    const data = settlementData(category, settlement, req.amount, userId);
    // who received an expense comes from the department's confirmation, not from the treasury
    if (category !== "INCOME") data.settleParty = req.settleParty;
    const keep = [...new Set([...req.splits.map((x) => x.accountId), ...(req.settleAccountId ? [req.settleAccountId] : [])])];
    const { settleAccountId, accountName, splits } = await settlementAccount(tx, category, settlement, data.settleAmount, req.currency, keep);
    const wasAccounts = req.splits.length
      ? splitLabel(req.splits.map((x) => ({ name: x.account.name, amount: x.amount })), req.currency)
      : req.settleAccount?.name ?? null;

    const d = (v: Date | null) => (v ? v.toISOString().slice(0, 10) : "—");
    const fields: [string, string, string][] = [
      ["Method", req.settleMethod ?? "—", data.settleMethod],
      [req.settleMethod === "Cheque" || data.settleMethod === "Cheque" ? "Cheque/ref." : "Reference", req.settleRef ?? "—", data.settleRef ?? "—"],
      [splits.length > 1 || req.splits.length > 1 ? "Accounts" : "Account", wasAccounts ?? "—", accountName ?? "—"],
      ["Date", d(req.settleDate), d(data.settleDate)],
      [category === "INCOME" ? "Handed in by" : "Received by", req.settleParty ?? "—", data.settleParty ?? "—"],
      ...(category === "INCOME" ? ([["Amount received", money(req.settleAmount ?? req.amount, req.currency), money(data.settleAmount, req.currency)]] as [string, string, string][]) : []),
    ];
    // changing the receipt answer swaps the pay voucher and the Honour Certificate
    const hadReceipt = req.needsReceipt ?? (req.docKind ? !req.docKind.split(",").includes("HONOUR") : null);
    const now = category === "INCOME" ? null : settlement.needsReceipt ?? hadReceipt;
    const yn = (v: boolean | null) => (v == null ? "—" : v ? "Yes (pay voucher)" : "No (Honour Certificate)");
    if (category !== "INCOME") fields.push(["Needs a receipt", yn(hadReceipt), yn(now)]);
    const forms: { needsReceipt?: boolean; docKind?: string; docNo?: string | null; certNo?: string } = {};
    if (now != null && now !== hadReceipt) {
      forms.needsReceipt = now;
      if (req.status === "APPROVED") {
        const { docKind, docNo } = await issueDocs(tx, req, now);
        Object.assign(forms, { docKind, docNo });
        if (!now && req.ackAt && !req.certNo) forms.certNo = await nextRefNo(tx, DOC_INFO.HONOUR.prefix);
      }
    }
    const changes = fields.filter(([, was, now]) => was !== now);
    if (!changes.length) throw new Error("Nothing was changed");

    // keep who first recorded it; the history records who made the change
    const { settledById: _first, settledAt: _at, ...rest } = data;
    void _first; void _at;
    // income: "Date received" follows the receipt date when it was blank or had been filled from it
    const sameDay = (a: Date | null, b: Date | null) => !!a && !!b && d(a) === d(b);
    const syncReceived = category === "INCOME" && (!req.neededBy || sameDay(req.neededBy, req.settleDate)) ? { neededBy: data.settleDate } : {};
    await tx.request.update({ where: { id: requestId }, data: { ...rest, settleAccountId, ...syncReceived, ...forms } });
    await saveSplits(tx, requestId, splits);
    await tx.activity.create({
      data: {
        requestId,
        userId,
        action: "PAYMENT_EDITED",
        note: `${changes.map(([label, was, now]) => `${label}: ${was} → ${now}`).join("; ")}. Reason: ${reason.trim()}`,
      },
    });
  }, TX);
}

export async function recordView(requestId: string, userId: string) {
  const now = new Date();
  const existing = await db.requestView.findUnique({ where: { requestId_userId: { requestId, userId } } });
  if (existing) {
    await db.requestView.update({ where: { requestId_userId: { requestId, userId } }, data: { lastViewedAt: now } });
    return;
  }
  await db.requestView.create({ data: { requestId, userId } });
  await db.activity.create({ data: { requestId, userId, action: "VIEWED" } });
}

const stepApplies = (s: { minAmount: number | null }, amount: number) => s.minAmount == null || amount >= s.minAmount;

/**
 * Moves an in-progress request onto its type's current approval route (after an admin changes
 * a workflow). Approvals already given carry over when the new route has a step that signs on
 * the same line (Elder in Charge, Church Pastor, Treasurer); the rest of the route starts fresh.
 */
export async function rerouteToCurrentWorkflow(requestId: string, byUserId: string | null) {
  const mails: Mail[] = [];
  const changed = await db.$transaction(async (tx) => {
    const req = await tx.request.findUniqueOrThrow({
      where: { id: requestId },
      include: { type: { include: { steps: { orderBy: { order: "asc" } } } }, approvals: { orderBy: { order: "asc" } } },
    });
    if (req.status !== "PENDING") return false;
    const steps = req.type.steps.filter((s) => stepApplies(s, req.amount));
    const same =
      steps.length === req.approvals.filter((a) => a.status !== "SKIPPED" || !a.note?.startsWith("Only required")).length &&
      steps.every((s, i) => req.approvals.filter((a) => !a.note?.startsWith("Only required"))[i]?.name === s.name);
    if (same) return false;

    const done = req.approvals.filter((a) => a.status === "APPROVED");
    await tx.requestApproval.deleteMany({ where: { requestId } });
    const used = new Set<string>();
    for (const s of steps) {
      const prior = done.find((a) => !used.has(a.id) && s.signsAs && slotOf(a) === s.signsAs && !s.capturesSettlement);
      if (prior) used.add(prior.id);
      await tx.requestApproval.create({
        data: {
          requestId,
          order: s.order,
          name: s.name,
          actionLabel: s.actionLabel,
          signsAs: s.signsAs,
          capturesSettlement: s.capturesSettlement,
          ...(prior
            ? { status: "APPROVED", actedAt: prior.actedAt, actedById: prior.actedById, signatureKey: prior.signatureKey, comment: prior.comment, activatedAt: prior.activatedAt }
            : { status: "WAITING" }),
        },
      });
    }
    await tx.activity.create({
      data: { requestId, userId: byUserId, action: "EDITED", note: "Moved to the current approval route; earlier approvals kept" },
    });
    await activateNext(tx, requestId, mails);
    return true;
  }, TX);
  flush(mails);
  return changed;
}

/** Admin tool: re-resolve approvers for a stuck step (e.g. after officers change) */
export async function refreshPendingApprovers(requestId: string) {
  const mails: Mail[] = [];
  await db.$transaction(async (tx) => {
    const appr = await tx.requestApproval.findFirst({ where: { requestId, status: "PENDING" } });
    if (!appr) return;
    await tx.approvalCandidate.deleteMany({ where: { approvalId: appr.id } });
    await tx.requestApproval.update({ where: { id: appr.id }, data: { status: "WAITING", activatedAt: null, note: null } });
    await tx.activity.create({ data: { requestId, action: "EDITED", note: `Approvers refreshed for ${appr.name}` } });
    await activateNext(tx, requestId, mails);
  }, TX);
  flush(mails);
}

function flush(mails: Mail[]) {
  queueNotices(mails);
}

const short = (t: string, n = 40) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

export { getOrg };
