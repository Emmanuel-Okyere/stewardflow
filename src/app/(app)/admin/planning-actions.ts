"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { REPORT_SECTIONS, DEFAULT_REQUIRED } from "@/lib/report-template";
import { queueNotices } from "@/lib/notify";
import { appUrl, button, esc } from "@/lib/mail";

type R = { error?: string; ok?: string } | null;
const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const done = () => revalidatePath("/", "layout");
const day = (v: string, end = false) => new Date(`${v}T${end ? "23:59:59" : "00:00:00"}`);

/* ------------------------------ Cycles ------------------------------ */

export async function createCycle(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const kind = s(fd, "kind") === "REPORT" ? "REPORT" : "PLAN";
  const title = s(fd, "title");
  const start = s(fd, "periodStart");
  const end = s(fd, "periodEnd");
  const due = s(fd, "dueAt");
  if (!title || !start || !end || !due) return { error: "Fill in the title, period and deadline" };
  if (day(end) < day(start)) return { error: "The period ends before it starts" };
  const required = fd.getAll("required").map(String).filter((k) => REPORT_SECTIONS.some((x) => x.key === k));
  await db.cycle.create({
    data: {
      kind, title, year: day(start).getFullYear(),
      periodStart: day(start), periodEnd: day(end, true), dueAt: day(due, true),
      requiredSections: kind === "REPORT" ? (required.length ? required : DEFAULT_REQUIRED).join(",") : null,
      notes: s(fd, "notes") || null,
    },
  });
  done();
  return { ok: `${title} created` };
}

/** One click: Q1–Q4 report periods for a year, each due a set number of days after the quarter ends */
export async function createQuarterlyCycles(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const year = Number(s(fd, "year"));
  const days = Math.max(0, Math.min(90, Number(s(fd, "dueDays") || 14)));
  if (!(year > 2000 && year < 2100)) return { error: "Enter a valid year" };
  let made = 0;
  for (let q = 0; q < 4; q++) {
    const title = `Q${q + 1} ${year} Report`;
    if (await db.cycle.findFirst({ where: { kind: "REPORT", title } })) continue;
    const start = new Date(year, q * 3, 1);
    const end = new Date(year, q * 3 + 3, 0, 23, 59, 59);
    const due = new Date(year, q * 3 + 3, days, 23, 59, 59);
    await db.cycle.create({
      data: { kind: "REPORT", title, year, periodStart: start, periodEnd: end, dueAt: due, requiredSections: DEFAULT_REQUIRED.join(",") },
    });
    made++;
  }
  done();
  return { ok: made ? `${made} quarterly period${made === 1 ? "" : "s"} created for ${year}` : `${year} quarters already exist` };
}

export async function updateCycle(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const id = s(fd, "id");
  const c = await db.cycle.findUniqueOrThrow({ where: { id } });
  const required = fd.getAll("required").map(String).filter((k) => REPORT_SECTIONS.some((x) => x.key === k));
  await db.cycle.update({
    where: { id },
    data: {
      title: s(fd, "title") || c.title,
      dueAt: s(fd, "dueAt") ? day(s(fd, "dueAt"), true) : c.dueAt,
      status: s(fd, "status") === "CLOSED" ? "CLOSED" : "OPEN",
      ...(c.kind === "REPORT" ? { requiredSections: required.join(",") } : {}),
    },
  });
  done();
  return { ok: "Saved" };
}

/** Email/SMS the officers of departments that haven't submitted yet */
export async function sendReminders(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const cycle = await db.cycle.findUniqueOrThrow({ where: { id: s(fd, "id") } });
  const submitted = cycle.kind === "PLAN"
    ? await db.deptPlan.findMany({ where: { cycleId: cycle.id, submittedAt: { not: null } }, select: { departmentId: true } })
    : await db.deptReport.findMany({ where: { cycleId: cycle.id, submittedAt: { not: null } }, select: { departmentId: true } });
  const done_ = new Set(submitted.map((x) => x.departmentId));
  const officers = await db.membership.findMany({
    where: { isActive: true, position: { not: "MEMBER" }, department: { isActive: true }, user: { isActive: true } },
    include: { department: true },
  });
  const pending = officers.filter((m) => !done_.has(m.departmentId));
  const link = appUrl(cycle.kind === "PLAN" ? "/plans" : "/dept-reports");
  const due = cycle.dueAt.toLocaleDateString("en-GB", { day: "numeric", month: "long" });
  queueNotices(pending.map((m) => ({
    userId: m.userId,
    kind: "reminder",
    subject: `Reminder: ${m.department.name} ${cycle.title} due ${due}`,
    sms: `Reminder: the ${m.department.name} ${cycle.title} is due ${due}. ${link}`,
    html: `<p>This is a reminder that the <b>${esc(m.department.name)}</b> ${esc(cycle.title)} is due on <b>${esc(due)}</b>.</p><p style="margin-top:24px">${button(link, "Open")}</p>`,
  })));
  const depts = new Set(pending.map((p) => p.departmentId)).size;
  return { ok: depts ? `Reminders sent to ${pending.length} officer${pending.length === 1 ? "" : "s"} in ${depts} department${depts === 1 ? "" : "s"}` : "Every department has submitted" };
}

/* ------------------------------ Committees ------------------------------ */

export async function saveCommittee(_: R, fd: FormData): Promise<R> {
  await requireAdmin();
  const id = s(fd, "id");
  const name = s(fd, "name");
  if (!name) return { error: "Name the committee" };
  const kind = ["BUDGET", "PROGRAMME", "GENERAL"].includes(s(fd, "kind")) ? s(fd, "kind") : "GENERAL";
  const clash = await db.committee.findFirst({ where: { name, id: id ? { not: id } : undefined } });
  if (clash) return { error: "A committee with that name exists" };
  const data = { name, kind, description: s(fd, "description") || null };
  if (id) await db.committee.update({ where: { id }, data });
  else await db.committee.create({ data });
  done();
  return { ok: "Committee saved" };
}

export async function addCommitteeMember(fd: FormData) {
  await requireAdmin();
  const committeeId = s(fd, "committeeId");
  const userId = s(fd, "userId");
  if (!committeeId || !userId) return;
  const isChair = fd.get("isChair") === "on";
  await db.committeeMember.upsert({
    where: { committeeId_userId: { committeeId, userId } },
    create: { committeeId, userId, isChair },
    update: { isChair },
  });
  done();
}

export async function removeCommitteeMember(fd: FormData) {
  await requireAdmin();
  await db.committeeMember.delete({ where: { committeeId_userId: { committeeId: s(fd, "committeeId"), userId: s(fd, "userId") } } }).catch(() => null);
  done();
}

export async function deleteCommittee(fd: FormData) {
  await requireAdmin();
  await db.committee.delete({ where: { id: s(fd, "id") } }).catch(() => null);
  done();
}
