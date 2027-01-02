"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { settleTitle } from "@/lib/request-titles";
import { titleKey } from "@/lib/titles";
import { anyDepartment } from "@/lib/forms";
import { canViewRequest, creatableTypesWhere } from "@/lib/access";
import { deleteFile, maxRequestBytes, maxUploadBytes, newKey, putFile } from "@/lib/storage";
import { acknowledgeReceipt, actOnRequest, nextRefNo, editPayment, recordPayment, refreshPendingApprovers, rerouteToCurrentWorkflow, submitRequest, type Decision, type Settlement } from "@/lib/workflow";
import { requireOrg } from "@/lib/org";

const ALLOWED = /^(image\/(png|jpe?g|webp|heic|gif)|application\/pdf|application\/vnd\.openxmlformats-officedocument\.(spreadsheetml\.sheet|wordprocessingml\.document)|application\/msword|application\/vnd\.ms-excel|text\/csv)$/;

/** "1,250.50" → 1250.5 (commas and spaces are only for reading) */
const toNum = (v: unknown) => (typeof v === "string" ? v.replace(/[,\s]/g, "") : v);

const ItemSchema = z.object({
  description: z.string().trim().min(1),
  quantity: z.preprocess(toNum, z.coerce.number().positive()),
  unitPrice: z.preprocess(toNum, z.coerce.number().min(0)),
});

const msg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

export async function saveRequest(_: unknown, fd: FormData): Promise<{ error?: string }> {
  const user = await requireUser();
  const org = await requireOrg();
  const id = String(fd.get("id") || "") || null;
  const intent = String(fd.get("intent") || "draft");

  const type = await db.requestType.findFirst({
    where: { AND: [{ id: String(fd.get("typeId")) }, creatableTypesWhere(user)] },
  });
  if (!type) return { error: "You can't raise this type of request" };

  const departmentId = String(fd.get("departmentId") || "");
  const allowedDept = anyDepartment(user) || user.departmentIds.includes(departmentId) || user.elderDepartmentIds.includes(departmentId);
  if (!departmentId || !allowedDept) return { error: "Choose a department" };

  // A department that spends on behalf of others (e.g. Administration) must say which department an expense is for
  const dept = await db.department.findUnique({ where: { id: departmentId }, select: { spendsForOthers: true, name: true } });
  let forDepartmentId: string | null = null;
  let districtFor: Date | null = null, conferenceFor: Date | null = null;
  if (type.category === "EXPENSE" && dept?.spendsForOthers) {
    // a District or Conference payment says which month it covers ("conference:2027-01"), instead of a department
    const [, body, month] = String(fd.get("remitFor") || "").match(/^(district|conference):(\d{4}-(?:0[1-9]|1[0-2]))$/) ?? [];
    if (body === "district") districtFor = new Date(`${month}-01T00:00:00.000Z`);
    if (body === "conference") conferenceFor = new Date(`${month}-01T00:00:00.000Z`);
    forDepartmentId = districtFor || conferenceFor ? null : String(fd.get("forDepartmentId") || "") || null;
  }
  if (type.category === "EXPENSE" && dept?.spendsForOthers && !districtFor && !conferenceFor) {
    const target = forDepartmentId
      ? await db.department.findFirst({ where: { AND: [{ id: forDepartmentId }, { id: { not: departmentId } }], isActive: true }, select: { id: true } })
      : null;
    if (!target) return { error: `Choose the department ${dept.name} is spending for` };
  }

  const typed = String(fd.get("title") || "").trim();
  if (!typed) return { error: "Give the request a title" };
  // use the usual spelling of a title already in use, or tidy a new one and remember it for next time
  const before = id ? (await db.request.findUnique({ where: { id }, select: { title: true } }))?.title : null;
  const title = await settleTitle(type.category, typed, false);
  const newTitleUse = !before || titleKey(before) !== titleKey(typed);

  let items: z.infer<typeof ItemSchema>[] = [];
  let amount = 0;
  if (type.hasLineItems) {
    let raw: { description?: unknown; quantity?: unknown; unitPrice?: unknown }[] = [];
    try { raw = JSON.parse(String(fd.get("items") || "[]")); } catch { raw = []; }
    for (const [n, r] of raw.entries()) {
      const desc = String(r?.description ?? "").trim();
      const price = String(r?.unitPrice ?? "").trim();
      if (!desc && !price) continue; // an empty line: ignore it
      if (!desc) return { error: `Line ${n + 1} has a price but no description. Add what it is for, or remove the line.` };
      const parsed = ItemSchema.safeParse(r);
      if (!parsed.success) return { error: `Line ${n + 1} (${desc}): enter a quantity above zero and a unit price, e.g. 1,250.00` };
      items.push(parsed.data);
    }
    amount = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
  } else if (type.hasAmount) {
    amount = Number(toNum(String(fd.get("amount") || 0))) || 0;
  }
  amount = Math.round(amount * 100) / 100;

  const payee = String(fd.get("payee") || "").trim() || null; // expense: who is paid; income: who brought the money
  const neededByRaw = String(fd.get("neededBy") || "");
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  for (const f of files) {
    if (f.size > maxUploadBytes()) return { error: `${f.name} is larger than ${maxUploadBytes() / 1024 / 1024} MB` };
    if (!ALLOWED.test(f.type)) return { error: `${f.name}: only images, PDF, Word, Excel or CSV files are allowed` };
  }

  if (type.category === "INCOME" && neededByRaw && neededByRaw > new Date().toISOString().slice(0, 10))
    return { error: "The date received can't be in the future" };
  if (intent === "submit") {
    if (type.hasLineItems && !items.length) return { error: "Add at least one item with a description and a unit price" };
    if (type.hasAmount && amount <= 0) return { error: type.hasLineItems ? "The items add up to zero. Enter a unit price for at least one item." : "Enter an amount greater than zero" };
    if (!user.signatureKey) return { error: "Add your signature in My profile before submitting" };
  }

  const nature = String(fd.get("expenseNature") || "");
  const data = {
    expenseNature: type.category === "EXPENSE" ? (nature === "PERSONAL" ? "PERSONAL" : "OFFICIAL") : null,
    typeId: type.id,
    departmentId,
    forDepartmentId,
    districtFor,
    conferenceFor,
    title,
    description: String(fd.get("description") || "").trim() || null,
    amount,
    currency: org.currency,
    payee: type.category === "EXPENSE" || type.category === "INCOME" ? payee ?? user.name : null,
    neededBy: neededByRaw ? new Date(neededByRaw) : null,
  };

  let requestId: string;
  try {
    if (id) {
      const existing = await db.request.findUnique({ where: { id } });
      if (!existing || existing.requesterId !== user.id || !["DRAFT", "RETURNED"].includes(existing.status))
        return { error: "This request can no longer be edited" };
      await db.$transaction([
        db.lineItem.deleteMany({ where: { requestId: id } }),
        db.request.update({
          where: { id },
          data: { ...data, lineItems: { create: items.map((it, i) => ({ ...it, sortOrder: i })) } },
        }),
        db.activity.create({ data: { requestId: id, userId: user.id, action: "EDITED" } }),
      ]);
      requestId = id;
    } else {
      const created = await db.$transaction(async (tx) => {
        const refNo = await nextRefNo(tx, type.prefix);
        const r = await tx.request.create({
          data: {
            ...data,
            refNo,
            requesterId: user.id,
            lineItems: { create: items.map((it, i) => ({ ...it, sortOrder: i })) },
          },
        });
        await tx.activity.create({ data: { requestId: r.id, userId: user.id, action: "CREATED" } });
        return r;
      }, { maxWait: 10_000, timeout: 20_000 });
      requestId = created.id;
    }

    for (const f of files) {
      const key = await putFile(newKey(`attachments/${requestId}`, f.name), Buffer.from(await f.arrayBuffer()), f.type);
      await db.attachment.create({
        data: { requestId, uploadedById: user.id, fileName: f.name.slice(0, 200), contentType: f.type, size: f.size, blobKey: key },
      });
    }

    if (intent === "submit") {
      if (type.requireAttachment && !(await db.attachment.count({ where: { requestId } })))
        return { error: "Attach a receipt or document. Your draft was saved." };
      await submitRequest(requestId, user.id);
    }
  } catch (e) {
    return { error: msg(e) };
  }
  if (newTitleUse) await settleTitle(type.category, title, true);
  revalidatePath("/", "layout");
  redirect(`/requests/${requestId}${intent === "submit" ? "?done=submitted" : ""}`);
}

const RECEIPT_TYPES = /^(image\/(png|jpe?g|webp|heic|gif)|application\/pdf)$/;

/** The receipts chosen on a form, or why they can't be accepted */
function receiptsFrom(fd: FormData): { files: File[]; error?: string } {
  const files = fd.getAll("receipts").filter((f): f is File => f instanceof File && f.size > 0);
  for (const f of files) {
    if (f.size > maxUploadBytes()) return { files, error: `${f.name} is larger than ${maxUploadBytes() / 1024 / 1024} MB` };
    if (!RECEIPT_TYPES.test(f.type)) return { files, error: `${f.name}: receipts must be photos or PDF files` };
  }
  if (files.reduce((n, f) => n + f.size, 0) > maxRequestBytes()) return { files, error: "These receipts are too large to send together. Add a few at a time." };
  return { files };
}

async function saveReceipts(requestId: string, userId: string, files: File[]) {
  for (const f of files) {
    const key = await putFile(newKey(`attachments/${requestId}`, f.name), Buffer.from(await f.arrayBuffer()), f.type);
    await db.attachment.create({
      data: { requestId, uploadedById: userId, fileName: f.name.slice(0, 200), contentType: f.type, size: f.size, blobKey: key, kind: "RECEIPT" },
    });
  }
  if (files.length) {
    await db.activity.create({ data: { requestId, userId, action: "RECEIPTS", note: files.map((f) => f.name.slice(0, 80)).join(", ") } });
  }
}

const isTreasury = (u: { isAdmin: boolean; roleKeys: string[] }) => u.isAdmin || u.roleKeys.some((k) => ["TREASURER", "ASST_TREASURER"].includes(k));

/** Receipts added after the payment: by the treasury, the requester or anyone in the department */
export async function addReceiptsAction(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const user = await requireUser();
  const r = await db.request.findUnique({ where: { id: String(fd.get("requestId")) }, include: { type: true } });
  if (!r || r.type.category !== "EXPENSE" || !r.settledAt) return { error: "Receipts can be added once the payment is recorded" };
  const mine = [...user.departmentIds, ...user.elderDepartmentIds];
  if (!isTreasury(user) && r.requesterId !== user.id && !mine.includes(r.departmentId) && !(r.forDepartmentId && mine.includes(r.forDepartmentId)))
    return { error: "Only the department or the treasury can add receipts" };
  const { files, error } = receiptsFrom(fd);
  if (error) return { error };
  if (!files.length) return { error: "Choose at least one receipt" };
  try {
    await saveReceipts(r.id, user.id, files);
  } catch (e) {
    return { error: msg(e) };
  }
  revalidatePath(`/requests/${r.id}`);
  return { ok: "Saved" };
}

/** Whoever added a receipt, or the treasury, can take it off again; the history keeps a note of it */
export async function deleteReceipt(fd: FormData) {
  const user = await requireUser();
  const att = await db.attachment.findUnique({ where: { id: String(fd.get("id")) } });
  if (!att || att.kind !== "RECEIPT" || (att.uploadedById !== user.id && !isTreasury(user))) return;
  await db.$transaction([
    db.attachment.delete({ where: { id: att.id } }),
    db.activity.create({ data: { requestId: att.requestId, userId: user.id, action: "RECEIPT_REMOVED", note: att.fileName } }),
  ]);
  await deleteFile(att.blobKey);
  revalidatePath(`/requests/${att.requestId}`);
}

/** Someone in the department confirms they received the money */
export async function acknowledgeAction(_: unknown, fd: FormData): Promise<{ error?: string }> {
  const user = await requireUser();
  const requestId = String(fd.get("requestId"));
  try {
    await acknowledgeReceipt(requestId, user.id);
  } catch (e) {
    return { error: msg(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/requests/${requestId}?done=received`);
}

export async function decide(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const user = await requireUser();
  const requestId = String(fd.get("requestId"));
  const decision = String(fd.get("decision")) as Decision;
  if (!["APPROVE", "REJECT", "RETURN"].includes(decision)) return { error: "Unknown action" };
  if (fd.get("reviewed") !== "on") return { error: "Confirm you've reviewed the request" };
  const receipts = decision === "APPROVE" ? receiptsFrom(fd) : { files: [] as File[] };
  if (receipts.error) return { error: receipts.error };
  let receiptsLost = false;
  try {
    await actOnRequest(requestId, user.id, decision, String(fd.get("comment") || "") || null, settlementFrom(fd));
  } catch (e) {
    return { error: msg(e) };
  }
  if (receipts.files.length) {
    // the payment is already saved, so a failed upload must not undo or hide it
    try {
      const paid = await db.request.findFirst({ where: { id: requestId, settledById: user.id, type: { category: "EXPENSE" } }, select: { id: true } });
      if (paid) await saveReceipts(requestId, user.id, receipts.files);
    } catch (e) {
      console.error("receipts", e);
      receiptsLost = true;
    }
  }
  revalidatePath("/", "layout");
  // open the updated request with a confirmation, rather than waiting on the old page to refresh
  redirect(`/requests/${requestId}?done=${decision.toLowerCase()}${receiptsLost ? "&receipts=failed" : ""}`);
}

export async function addComment(fd: FormData) {
  const user = await requireUser();
  const requestId = String(fd.get("requestId"));
  const note = String(fd.get("note") || "").trim();
  if (!note || !(await canViewRequest(user, requestId))) return;
  await db.activity.create({ data: { requestId, userId: user.id, action: "COMMENT", note: note.slice(0, 2000) } });
  revalidatePath(`/requests/${requestId}`);
}

export async function submitDraft(fd: FormData) {
  const user = await requireUser();
  const requestId = String(fd.get("requestId"));
  await submitRequest(requestId, user.id);
  revalidatePath("/", "layout");
  redirect(`/requests/${requestId}?done=submitted`);
}

export async function cancelRequest(fd: FormData) {
  const user = await requireUser();
  const requestId = String(fd.get("requestId"));
  const r = await db.request.findUnique({ where: { id: requestId } });
  if (!r || (r.requesterId !== user.id && !user.isAdmin)) return;
  if (!["DRAFT", "PENDING", "RETURNED"].includes(r.status)) return;
  await db.$transaction([
    db.request.update({ where: { id: requestId }, data: { status: "CANCELLED", currentStep: null, completedAt: new Date() } }),
    db.requestApproval.updateMany({ where: { requestId, status: { in: ["PENDING", "WAITING"] } }, data: { status: "SKIPPED", note: "Request cancelled" } }),
    db.activity.create({ data: { requestId, userId: user.id, action: "CANCELLED" } }),
  ]);
  revalidatePath("/", "layout");
}

export async function deleteAttachment(fd: FormData) {
  const user = await requireUser();
  const att = await db.attachment.findUnique({ where: { id: String(fd.get("id")) }, include: { request: true } });
  if (!att || att.kind === "RECEIPT" || att.request.requesterId !== user.id || !["DRAFT", "RETURNED"].includes(att.request.status)) return;
  await db.attachment.delete({ where: { id: att.id } });
  await deleteFile(att.blobKey);
  revalidatePath(`/requests/${att.requestId}`);
}

export async function refreshApprovers(fd: FormData) {
  const user = await requireUser();
  if (!user.isAdmin) return;
  await refreshPendingApprovers(String(fd.get("requestId")));
  revalidatePath("/", "layout");
}

function settlementFrom(fd: FormData): Settlement {
  const g = (k: string) => (fd.get(k) == null ? null : String(fd.get(k)));
  return {
    method: g("settleMethod"),
    ref: g("settleRef"),
    amount: g("settleAmount") ? Number(g("settleAmount")) : null,
    date: g("settleDate"),
    party: g("settleParty"),
    paidTo: g("paidTo"),
    accountId: g("settleAccountId"),
    needsReceipt: g("needsReceipt") === "yes" ? true : g("needsReceipt") === "no" ? false : null,
    // one row per account the payment was split across
    splits: fd.getAll("splitAccount").map((acct, i) => {
      const raw = String(fd.getAll("splitAmount")[i] ?? "").replace(/,/g, "").trim();
      return { accountId: String(acct), amount: raw ? Number(raw) : null };
    }),
  };
}

/** Treasury corrects a recorded payment or receipt; the change and reason go into the request history */
export async function editPaymentAction(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const user = await requireUser();
  if (!user.isAdmin && !user.roleKeys.some((k) => ["TREASURER", "ASST_TREASURER"].includes(k)))
    return { error: "Only the treasury can change payment details" };
  const id = String(fd.get("requestId"));
  try {
    await editPayment(id, user.id, settlementFrom(fd), String(fd.get("reason") || ""));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not save the changes" };
  }
  revalidatePath(`/requests/${id}`);
  return { ok: "Payment details updated." };
}

/** Treasurer records payment details on an approved expense (optional below the SDA threshold) */
export async function recordPaymentAction(_: unknown, fd: FormData): Promise<{ error?: string; ok?: string }> {
  const user = await requireUser();
  if (!user.isAdmin && !user.roleKeys.some((k) => ["TREASURER", "ASST_TREASURER"].includes(k)))
    return { error: "Only the treasury can record payments" };
  const requestId = String(fd.get("requestId"));
  const receipts = receiptsFrom(fd);
  if (receipts.error) return { error: receipts.error };
  try {
    await recordPayment(requestId, user.id, settlementFrom(fd));
  } catch (e) {
    return { error: msg(e) };
  }
  let receiptsLost = false;
  await saveReceipts(requestId, user.id, receipts.files).catch((e) => { console.error("receipts", e); receiptsLost = true; });
  revalidatePath("/", "layout");
  return { ok: receiptsLost ? "Payment recorded, but the receipts didn't upload. Please add them again." : "Payment recorded" };
}

/** Admin: apply the request type's current approval route to a request in progress */
export async function rerouteAction(fd: FormData) {
  const user = await requireUser();
  if (!user.isAdmin) return;
  await rerouteToCurrentWorkflow(String(fd.get("requestId")), user.id);
  revalidatePath("/", "layout");
}
