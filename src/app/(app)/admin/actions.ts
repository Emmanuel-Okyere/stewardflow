"use server";
import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { retryOutbox, setSms } from "@/lib/notify";
import { toE164 } from "@/lib/phone";
import { decodeDataUrl, newKey, putFile } from "@/lib/storage";
import { APPROVER_KINDS, plural, POSITIONS } from "@/lib/format";
import { getOrg } from "@/lib/org";
import { sendInvite } from "@/lib/invite";
import { revokeAllForUser } from "@/lib/tokens";

type R = { error?: string; ok?: string } | null;
const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const done = (p = "/admin") => revalidatePath(p, "layout");

/* ----------------------------- Members ----------------------------- */

export async function createMember(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const email = s(fd, "email").toLowerCase();
  if (!s(fd, "name") || !/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter a name and a valid email" };
  if (await db.user.findUnique({ where: { email } })) return { error: "That email is already in use" };
  const org = await getOrg();
  const phone = toE164(s(fd, "phone"), org?.phoneCountry);
  if (s(fd, "phone") && !phone) return { error: "That phone number doesn't look valid" };
  const roleIds = fd.getAll("roles").map(String);
  const departmentId = s(fd, "departmentId");
  const position = s(fd, "position") || "MEMBER";
  const user = await db.user.create({
    data: {
      name: s(fd, "name"),
      email,
      phone,
      title: s(fd, "title") || null,
      reportsToId: s(fd, "reportsToId") || null,
      twoStep: org?.twoStepNew ?? false,
      roles: { create: roleIds.map((roleId) => ({ roleId })) },
      memberships: departmentId ? { create: { departmentId, position } } : undefined,
    },
  });
  if (fd.get("invite") === "on") await sendInvite(user.id);
  done();
  redirect(`/admin/members/${user.id}?created=1`);
}

export async function updateMember(_: R, fd: FormData): Promise<R> {
  const admin = await requireAdmin();
  const id = s(fd, "id");
  const email = s(fd, "email").toLowerCase();
  const clash = await db.user.findFirst({ where: { email, id: { not: id } } });
  if (clash) return { error: "That email is already in use" };
  const reportsToId = s(fd, "reportsToId") || null;
  if (reportsToId === id) return { error: "A member can't report to themselves" };
  const roleIds = fd.getAll("roles").map(String);
  const isActive = fd.get("isActive") === "on";
  if (id === admin.id && !isActive) return { error: "You can't deactivate your own account" };
  const phone = toE164(s(fd, "phone"), (await getOrg())?.phoneCountry);
  if (s(fd, "phone") && !phone) return { error: "That phone number doesn't look valid" };

  const adminRoles = await db.role.findMany({ where: { isAdmin: true }, select: { id: true } });
  if (id === admin.id && !roleIds.some((r) => adminRoles.some((a) => a.id === r)))
    return { error: "You can't remove your own administrator role" };

  await db.$transaction([
    db.user.update({
      where: { id },
      data: { name: s(fd, "name"), email, phone, title: s(fd, "title") || null, reportsToId, isActive },
    }),
    db.userRole.deleteMany({ where: { userId: id } }),
    db.userRole.createMany({ data: roleIds.map((roleId) => ({ userId: id, roleId })) }),
  ]);
  if (!isActive) await revokeAllForUser(id, "account deactivated");
  done();
  return { ok: isActive ? "Saved" : "Saved and signed out" };
}

export async function resendInvite(fd: FormData) {
  await requireAdmin();
  await sendInvite(s(fd, "id"));
  done();
}

export async function captureSignatureFor(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const id = s(fd, "userId");
  const sig = s(fd, "signature");
  if (!sig) return { error: "Capture a signature first" };
  const img = decodeDataUrl(sig);
  const key = await putFile(newKey(`signatures/${id}`, `sig${img.ext}`), img.data, img.contentType);
  await db.user.update({ where: { id }, data: { signatureKey: key, signatureAt: new Date() } });
  done();
  return { ok: "Signature saved for this member" };
}

/* --------------------------- Memberships --------------------------- */

export async function addMembership(fd: FormData) {
  await requireAdmin();
  const userId = s(fd, "userId");
  const departmentId = s(fd, "departmentId");
  const position = POSITIONS.includes(s(fd, "position") as never) ? s(fd, "position") : "MEMBER";
  if (!userId || !departmentId) return;
  const existing = await db.membership.findFirst({ where: { userId, departmentId, isActive: true } });
  if (existing) await db.membership.update({ where: { id: existing.id }, data: { position } });
  else await db.membership.create({ data: { userId, departmentId, position } });
  done();
}

export async function endMembership(fd: FormData) {
  await requireAdmin();
  await db.membership.update({ where: { id: s(fd, "id") }, data: { isActive: false, endDate: new Date() } });
  done();
}

export async function moveMembership(fd: FormData) {
  await requireAdmin();
  const m = await db.membership.findUniqueOrThrow({ where: { id: s(fd, "id") } });
  const to = s(fd, "toDepartmentId");
  if (!to || to === m.departmentId) return;
  await db.$transaction([
    db.membership.update({ where: { id: m.id }, data: { isActive: false, endDate: new Date() } }),
    db.membership.create({ data: { userId: m.userId, departmentId: to, position: s(fd, "position") || m.position } }),
  ]);
  done();
}

/**
 * Church-year rotation: keep / end / move decisions for many memberships at once, from a start date.
 * With a date ahead, everyone in office stays until then and those appointed wait as incoming (see lib/handover).
 */
export async function applyChurchYear(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const from = s(fd, "startsOn");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || isNaN(+new Date(from))) return { error: "Choose the date the new officers start" };
  const start = new Date(`${from}T00:00:00Z`);
  const now = new Date();
  const later = start > now;
  const when = later ? start : now;
  const memberships = await db.membership.findMany({ where: { isActive: true } });
  let ended = 0, moved = 0, changed = 0, added = 0;
  await db.$transaction(async (tx) => {
    // appointments already waiting: removed, or moved to the new date
    const cancel = fd.getAll("cancelIncoming").map(String);
    if (cancel.length) await tx.membership.deleteMany({ where: { id: { in: cancel }, incoming: true } });
    if (later) await tx.membership.updateMany({ where: { incoming: true }, data: { startDate: start } });

    const appoint = async (userId: string, departmentId: string, position: string) => {
      if (!later) {
        await tx.membership.deleteMany({ where: { userId, departmentId, incoming: true } });
        return tx.membership.create({ data: { userId, departmentId, position, startDate: now } });
      }
      const waiting = await tx.membership.findFirst({ where: { userId, departmentId, incoming: true } });
      return waiting
        ? tx.membership.update({ where: { id: waiting.id }, data: { position, startDate: start } })
        : tx.membership.create({ data: { userId, departmentId, position, startDate: start, isActive: false, incoming: true } });
    };
    const leave = (id: string) => tx.membership.update({ where: { id }, data: later ? { endDate: start } : { isActive: false, endDate: now } });

    for (const m of memberships) {
      const act = s(fd, `act_${m.id}`);
      if (!act) continue;
      const pos = s(fd, `pos_${m.id}`) || m.position;
      if (act === "end") {
        if (m.endDate && !later) continue; // already due to leave; an immediate change to others doesn't bring it forward
        await leave(m.id);
        if (!m.endDate) ended++;
      } else if (act.startsWith("move:")) {
        await leave(m.id);
        await appoint(m.userId, act.slice(5), pos);
        moved++;
      } else if (pos !== m.position) {
        // close the old term and open a new one so the history shows the change of office
        await leave(m.id);
        await appoint(m.userId, m.departmentId, pos);
        changed++;
      } else if (m.endDate) {
        await tx.membership.update({ where: { id: m.id }, data: { endDate: null } }); // staying after all
      }
    }
    // New people added (or replacing someone whose term ended)
    for (const [key, val] of fd.entries()) {
      const m = /^add_(.+)_(n\d+)_user$/.exec(key);
      const userId = String(val);
      if (!m || !userId) continue;
      const departmentId = m[1]!;
      const position = POSITIONS.includes(s(fd, `add_${departmentId}_${m[2]}_pos`) as never) ? s(fd, `add_${departmentId}_${m[2]}_pos`) : "MEMBER";
      const existing = await tx.membership.findFirst({ where: { userId, departmentId, isActive: true } });
      if (!existing) await appoint(userId, departmentId, position);
      else if (existing.position !== position) {
        await leave(existing.id);
        await appoint(userId, departmentId, position);
      }
      added++;
    }
    const depts = await tx.department.findMany();
    for (const d of depts) {
      if (!fd.has(`elder_${d.id}`)) continue;
      const elder = s(fd, `elder_${d.id}`) || null;
      if (later) {
        const change = elder !== d.elderInChargeId;
        if (change || d.nextElderFrom) await tx.department.update({ where: { id: d.id }, data: { nextElderId: change ? elder : null, nextElderFrom: change ? start : null } });
      } else if (d.nextElderFrom && elder === d.nextElderId) {
        continue; // already planned for its own date
      } else if (elder !== d.elderInChargeId || d.nextElderFrom) {
        await tx.department.update({ where: { id: d.id }, data: { ...elderChange(d, elder, when), nextElderId: null, nextElderFrom: null } });
      }
    }
  }, { maxWait: 10_000, timeout: 60_000 }); // many small writes; allow for a slow database connection
  done();
  const what = `${added} added, ${moved} moved, ${ended} ended, ${plural(changed, "change", "changes")} of office`;
  return { ok: later ? `Saved for ${start.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}: ${what}. Until then everyone keeps their current office.` : `Church year applied: ${what}.` };
}

/** A new Elder in Charge, remembering the last one so they can approve reports from their time */
function elderChange(d: { elderInChargeId: string | null }, elder: string | null, when: Date) {
  if (elder === d.elderInChargeId) return {};
  return { elderInChargeId: elder, ...(d.elderInChargeId ? { formerElderId: d.elderInChargeId, formerElderUntil: when } : {}) };
}

/* --------------------------- Departments --------------------------- */

export async function saveDepartment(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const id = s(fd, "id");
  const data = {
    name: s(fd, "name"),
    code: s(fd, "code").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8),
    description: s(fd, "description") || null,
    color: s(fd, "color") || "#3d5a80",
    elderInChargeId: s(fd, "elderInChargeId") || null,
    isActive: id ? fd.get("isActive") === "on" : true,
    spendsForOthers: fd.get("spendsForOthers") === "on",
    ownDeposit: fd.get("ownDeposit") === "on",
  };
  if (!data.name || !data.code) return { error: "Name and code are required" };
  const clash = await db.department.findFirst({ where: { OR: [{ name: data.name }, { code: data.code }], id: id ? { not: id } : undefined } });
  if (clash) return { error: "A department with that name or code already exists" };
  if (id) {
    const before = await db.department.findUniqueOrThrow({ where: { id }, select: { elderInChargeId: true } });
    await db.department.update({ where: { id }, data: { ...data, ...elderChange(before, data.elderInChargeId, new Date()) } });
  }
  else {
    const d = await db.department.create({ data });
    done();
    redirect(`/admin/departments/${d.id}`);
  }
  done();
  return { ok: "Department saved" };
}

/* ------------------------------ Roles ------------------------------ */

export async function saveRole(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const id = s(fd, "id");
  const name = s(fd, "name");
  if (!name) return { error: "Name is required" };
  const data = {
    name,
    description: s(fd, "description") || null,
    oversight: fd.get("oversight") === "on",
    isAdmin: fd.get("isAdmin") === "on",
    reportsAccess: fd.get("reportsAccess") === "on",
  };
  if (id) {
    const role = await db.role.findUniqueOrThrow({ where: { id } });
    await db.role.update({ where: { id }, data: role.system ? { ...data, isAdmin: true, oversight: true, reportsAccess: true } : data });
  } else {
    const key = name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30);
    if (await db.role.findUnique({ where: { key } })) return { error: "A role with a similar name exists" };
    await db.role.create({ data: { ...data, key } });
  }
  done();
  return { ok: "Role saved" };
}

export async function deleteRole(fd: FormData) {
  await requireAdmin();
  const role = await db.role.findUnique({ where: { id: s(fd, "id") } });
  if (!role || role.system) return;
  await db.role.delete({ where: { id: role.id } });
  done();
}

/* ---------------------------- Workflows ---------------------------- */

export async function saveRequestType(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const id = s(fd, "id");
  const data = {
    name: s(fd, "name"),
    prefix: s(fd, "prefix").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5),
    description: s(fd, "description") || null,
    category: ["EXPENSE", "INCOME", "GENERAL"].includes(s(fd, "category")) ? s(fd, "category") : "GENERAL",
    icon: s(fd, "icon") || "FileText",
    color: s(fd, "color") || "#3d5a80",
    hasAmount: fd.get("hasAmount") === "on",
    hasLineItems: fd.get("hasLineItems") === "on" && fd.get("hasAmount") === "on",
    requirePayee: fd.get("requirePayee") === "on",
    requireAttachment: fd.get("requireAttachment") === "on",
    notifyElderOnComplete: fd.get("notifyElderOnComplete") === "on",
    isActive: id ? fd.get("isActive") === "on" : true,
  };
  if (!data.name || data.prefix.length < 2) return { error: "Name and a 2–5 letter prefix are required" };
  const clash = await db.requestType.findFirst({ where: { prefix: data.prefix, id: id ? { not: id } : undefined } });
  if (clash) return { error: `Prefix ${data.prefix} is already used by ${clash.name}` };
  const creators = fd.getAll("creators").map(String);
  if (id) {
    await db.$transaction([
      db.requestType.update({ where: { id }, data }),
      db.requestTypeCreator.deleteMany({ where: { requestTypeId: id } }),
      db.requestTypeCreator.createMany({ data: creators.map((roleId) => ({ requestTypeId: id, roleId })) }),
    ]);
  } else {
    const key = data.name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").slice(0, 24) + "_" + crypto.randomBytes(2).toString("hex").toUpperCase();
    const t = await db.requestType.create({
      data: {
        ...data,
        key,
        sortOrder: await db.requestType.count(),
        creators: { create: creators.map((roleId) => ({ roleId })) },
        steps: { create: { order: 1, name: "Elder in Charge review", approverKind: "LINE_MANAGER" } },
      },
    });
    done();
    redirect(`/admin/workflows/${t.id}`);
  }
  done();
  return { ok: "Saved" };
}

export async function saveStep(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const id = s(fd, "id");
  const requestTypeId = s(fd, "requestTypeId");
  const approverKind = s(fd, "approverKind");
  if (!APPROVER_KINDS.includes(approverKind as never)) return { error: "Choose who approves" };
  const roles = fd.getAll("approverRoles").map(String).filter(Boolean);
  if (approverKind === "ROLES" && !roles.length) return { error: "Pick at least one role" };
  if (approverKind === "USER" && !s(fd, "approverUserId")) return { error: "Pick a person" };
  const min = s(fd, "minAmount");
  const data = {
    name: s(fd, "name") || "Approval",
    approverKind,
    approverRoles: approverKind === "ROLES" ? roles.join(",") : null,
    approverUserId: approverKind === "USER" ? s(fd, "approverUserId") : null,
    actionLabel: s(fd, "actionLabel") || "Approve",
    minAmount: min ? Number(min) : null,
    signsAs: ["ELDER", "PASTOR", "TREASURER"].includes(s(fd, "signsAs")) ? s(fd, "signsAs") : null,
    capturesSettlement: fd.get("capturesSettlement") === "on",
  };
  if (id) await db.workflowStep.update({ where: { id }, data });
  else {
    const max = await db.workflowStep.aggregate({ where: { requestTypeId }, _max: { order: true } });
    await db.workflowStep.create({ data: { ...data, requestTypeId, order: (max._max.order ?? 0) + 1 } });
  }
  done();
  return { ok: "Step saved" };
}

export async function deleteStep(fd: FormData) {
  await requireAdmin();
  const step = await db.workflowStep.delete({ where: { id: s(fd, "id") } });
  await renumber(step.requestTypeId);
  done();
}

export async function moveStep(fd: FormData) {
  await requireAdmin();
  const step = await db.workflowStep.findUniqueOrThrow({ where: { id: s(fd, "id") } });
  const dir = s(fd, "dir") === "up" ? -1 : 1;
  const other = await db.workflowStep.findFirst({ where: { requestTypeId: step.requestTypeId, order: step.order + dir } });
  if (!other) return;
  await db.$transaction([
    db.workflowStep.update({ where: { id: step.id }, data: { order: -1 } }),
    db.workflowStep.update({ where: { id: other.id }, data: { order: step.order } }),
    db.workflowStep.update({ where: { id: step.id }, data: { order: other.order } }),
  ]);
  done();
}

async function renumber(requestTypeId: string) {
  const steps = await db.workflowStep.findMany({ where: { requestTypeId }, orderBy: { order: "asc" } });
  for (const [i, st] of steps.entries()) if (st.order !== i + 1) await db.workflowStep.update({ where: { id: st.id }, data: { order: i + 1 } });
}

/* ----------------------------- Settings ---------------------------- */

export async function saveSettings(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const voucherLimit = Number(s(fd, "voucherLimit") || 100);
  const sdaThreshold = Number(s(fd, "sdaThreshold") || 5000);
  if (!(voucherLimit > 0) || !(sdaThreshold > voucherLimit)) return { error: "The second amount must be higher than the small expenses limit" };
  const before = await getOrg();
  const logo = fd.get("logo");
  let logoKey: string | undefined;
  if (logo instanceof File && logo.size > 0) {
    if (!/^image\/(png|jpe?g|webp|svg\+xml)$/.test(logo.type) || logo.size > 2 * 1024 * 1024) return { error: "Logo must be a PNG, JPG, WEBP or SVG under 2 MB" };
    logoKey = await putFile(newKey("branding", logo.name), Buffer.from(await logo.arrayBuffer()), logo.type);
  }
  await db.organization.update({
    where: { id: "org" },
    data: {
      name: s(fd, "name"),
      shortName: s(fd, "shortName") || null,
      tagline: s(fd, "tagline") || null,
      address: s(fd, "address") || null,
      phone: s(fd, "phone") || null,
      email: s(fd, "email") || null,
      currency: s(fd, "currency") || "GHS",
      lineManagerLabel: s(fd, "lineManagerLabel") || "Elder in Charge",
      phoneCountry: /^[A-Z]{2}$/.test(s(fd, "phoneCountry")) ? s(fd, "phoneCountry") : "GH",
      letterhead: s(fd, "letterhead") || null,
      voucherLimit,
      sdaThreshold,
      ...(logoKey ? { logoKey } : {}),
    },
  });
  // Keep the treasurer's payment step in line with the SDA threshold
  if (before && before.sdaThreshold !== sdaThreshold) {
    await db.workflowStep.updateMany({ where: { capturesSettlement: true, minAmount: before.sdaThreshold }, data: { minAmount: sdaThreshold } });
  }
  done("/");
  return { ok: "Settings saved" };
}

/* ------------------------------ Outbox ----------------------------- */
export async function switchSms(fd: FormData) {
  await requireAdmin();
  await setSms(fd.get("to") === "on");
  revalidatePath("/", "layout");
}


export async function retryMessages(fd: FormData) {
  await requireAdmin();
  await retryOutbox(fd.get("failed") === "1");
  done();
}

/* ------------------------- Payment accounts ------------------------- */

export async function saveAccount(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const id = s(fd, "id");
  const name = s(fd, "name").slice(0, 80);
  if (!name) return { error: "Give the account a name" };
  const clash = await db.paymentAccount.findFirst({ where: { name: { equals: name, mode: "insensitive" }, id: id ? { not: id } : undefined } }).catch(() =>
    db.paymentAccount.findFirst({ where: { name, id: id ? { not: id } : undefined } }), // SQLite has no "insensitive" mode
  );
  if (clash) return { error: `There is already an account called "${clash.name}"` };
  const data = { name, details: s(fd, "details").slice(0, 200) || null };
  if (id) await db.paymentAccount.update({ where: { id }, data });
  else await db.paymentAccount.create({ data: { ...data, sortOrder: (await db.paymentAccount.count()) } });
  done();
  return { ok: id ? "Account saved" : `${name} added` };
}

/** Switch an account off (kept on past payments) or back on */
export async function toggleAccount(fd: FormData) {
  await requireAdmin();
  const a = await db.paymentAccount.findUnique({ where: { id: s(fd, "id") } });
  if (!a) return;
  await db.paymentAccount.update({ where: { id: a.id }, data: { isActive: !a.isActive } });
  done();
}

/** Only accounts never used on a payment can be deleted; used ones are switched off instead */
export async function deleteAccount(fd: FormData) {
  await requireAdmin();
  const a = await db.paymentAccount.findUnique({ where: { id: s(fd, "id") }, include: { _count: { select: { requests: true } } } });
  if (!a) return;
  if (a._count.requests) await db.paymentAccount.update({ where: { id: a.id }, data: { isActive: false } });
  else await db.paymentAccount.delete({ where: { id: a.id } });
  done();
}

export async function moveAccount(fd: FormData) {
  await requireAdmin();
  const list = await db.paymentAccount.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  const i = list.findIndex((a) => a.id === s(fd, "id"));
  const j = i + (s(fd, "dir") === "up" ? -1 : 1);
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j]!, list[i]!];
  await db.$transaction(list.map((a, n) => db.paymentAccount.update({ where: { id: a.id }, data: { sortOrder: n } })));
  done();
}

/* -------------------------- Offering items -------------------------- */

/** Add or change an offering item and how it's shared; past weeks keep the split they were recorded with */
export async function saveOfferingItem(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const id = s(fd, "id");
  const name = s(fd, "name").slice(0, 80);
  if (!name) return { error: "Give the item a name" };
  const pct = (k: string) => Math.round((Number(s(fd, k) || 0) || 0) * 100) / 100;
  const localPct = pct("localPct"), conferencePct = pct("conferencePct"), districtPct = pct("districtPct");
  if ([localPct, conferencePct, districtPct].some((v) => v < 0 || v > 100)) return { error: "Percentages must be between 0 and 100" };
  if (Math.abs(localPct + conferencePct + districtPct - 100) > 0.001)
    return { error: `Local, Conference and District must add up to 100% (now ${localPct + conferencePct + districtPct}%)` };
  const kind = s(fd, "kind") === "REGULAR" ? "REGULAR" : "OCCASIONAL";
  const clash = await db.offeringItem.findFirst({ where: { name, id: id ? { not: id } : undefined } });
  if (clash) return { error: `There is already an item called "${name}"` };
  const departmentId = s(fd, "departmentId") || null;
  if (departmentId && !(await db.department.findUnique({ where: { id: departmentId }, select: { id: true } }))) return { error: "Choose a valid department" };
  const data = { name, kind, localPct, conferencePct, districtPct, departmentId };
  let updatedWeeks = 0;
  if (id) {
    await db.offeringItem.update({ where: { id }, data });
    // optionally recalculate weeks already entered with the new split
    if (fd.get("applyToPast") === "on") {
      const r = await db.offeringEntry.updateMany({ where: { itemId: id }, data: { localPct, conferencePct, districtPct } });
      updatedWeeks = r.count;
    }
  } else await db.offeringItem.create({ data: { ...data, sortOrder: (await db.offeringItem.count()) + 1 } });
  done();
  revalidatePath("/offerings", "layout");
  return { ok: id ? `${name} saved${updatedWeeks ? `, and ${updatedWeeks} ${updatedWeeks === 1 ? "week" : "weeks"} already entered updated` : ""}` : `${name} added` };
}

export async function toggleOfferingItem(fd: FormData) {
  await requireAdmin();
  const item = await db.offeringItem.findUnique({ where: { id: s(fd, "id") } });
  if (!item) return;
  await db.offeringItem.update({ where: { id: item.id }, data: { isActive: !item.isActive } });
  done();
}

export async function moveOfferingItem(fd: FormData) {
  await requireAdmin();
  const list = await db.offeringItem.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  const i = list.findIndex((x) => x.id === s(fd, "id"));
  if (i < 0) return;
  // move within its own group on the page (same "every week / when there is one", same on/off)
  const same = (x: (typeof list)[number]) => x.kind === list[i]!.kind && x.isActive === list[i]!.isActive;
  const step = s(fd, "dir") === "up" ? -1 : 1;
  let j = i + step;
  while (j >= 0 && j < list.length && !same(list[j]!)) j += step;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j]!, list[i]!];
  await db.$transaction(list.map((x, n) => db.offeringItem.update({ where: { id: x.id }, data: { sortOrder: n } })));
  done();
}

/* ---------------- request titles ---------------- */

/** Add a title, or rename one (optionally renaming past requests too). Renaming onto a title that exists merges the two. */
export async function saveRequestTitle(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const { formatTitle, titleKey } = await import("@/lib/titles");
  const id = s(fd, "id");
  const category = s(fd, "category");
  const title = formatTitle(s(fd, "title"));
  const key = titleKey(title);
  if (!key) return { error: "Enter a title" };
  if (!id) {
    if (!category) return { error: "Choose expense or income" };
    const exists = await db.requestTitle.findUnique({ where: { category_key: { category, key } } });
    if (exists) {
      if (!exists.isActive) { await db.requestTitle.update({ where: { id: exists.id }, data: { isActive: true } }); revalidatePath("/admin/titles"); return { ok: `"${exists.title}" is switched back on` }; }
      return { error: `"${exists.title}" is already in the list` };
    }
    await db.requestTitle.create({ data: { category, key, title } });
    revalidatePath("/admin/titles");
    return { ok: `"${title}" added` };
  }
  const cur = await db.requestTitle.findUnique({ where: { id } });
  if (!cur) return { error: "That title no longer exists" };
  const alsoPast = fd.get("renamePast") === "on";
  const other = key !== cur.key ? await db.requestTitle.findUnique({ where: { category_key: { category: cur.category, key } } }) : null;
  let renamed = 0;
  if (alsoPast && title !== cur.title) {
    const typeIds = (await db.requestType.findMany({ where: { category: cur.category }, select: { id: true } })).map((t) => t.id);
    const past = await db.request.findMany({ where: { typeId: { in: typeIds } }, select: { id: true, title: true } });
    const ids = past.filter((p) => titleKey(p.title) === cur.key).map((p) => p.id);
    if (ids.length) renamed = (await db.request.updateMany({ where: { id: { in: ids } }, data: { title } })).count;
  }
  if (other) {
    await db.$transaction([
      db.requestTitle.update({ where: { id: other.id }, data: { title, uses: other.uses + cur.uses, isActive: true, lastUsedAt: [other.lastUsedAt, cur.lastUsedAt].filter(Boolean).sort().pop() ?? null } }),
      db.requestTitle.delete({ where: { id: cur.id } }),
    ]);
  } else {
    await db.requestTitle.update({ where: { id }, data: { title, key } });
  }
  revalidatePath("/admin/titles");
  return { ok: `${other ? `Merged into "${title}"` : `Saved as "${title}"`}${renamed ? ` · ${renamed} past request${renamed === 1 ? "" : "s"} renamed` : ""}` };
}

/** Stop or start offering a title (past requests keep it) */
export async function toggleRequestTitle(fd: FormData) {
  await requireAdmin();
  const t = await db.requestTitle.findUnique({ where: { id: s(fd, "id") } });
  if (t) await db.requestTitle.update({ where: { id: t.id }, data: { isActive: !t.isActive } });
  revalidatePath("/admin/titles");
}
