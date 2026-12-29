import "server-only";
import { db } from "./db";
import { formerCutoff } from "./handover";
import type { CurrentUser } from "./auth";

/* ------------------------------ Deadlines ------------------------------ */

export function dueInfo(dueAt: Date, submittedAt?: Date | null) {
  const day = 86_400_000;
  if (submittedAt) {
    const late = submittedAt.getTime() > dueAt.getTime() + day - 1;
    return { label: late ? "Submitted late" : "Submitted on time", tone: late ? "amber" : "green" } as const;
  }
  const days = Math.ceil((new Date(dueAt).setHours(23, 59, 59) - Date.now()) / day);
  if (days < 0) return { label: `${-days} day${days === -1 ? "" : "s"} overdue`, tone: "red" } as const;
  if (days === 0) return { label: "Due today", tone: "amber" } as const;
  if (days <= 7) return { label: `Due in ${days} day${days === 1 ? "" : "s"}`, tone: "amber" } as const;
  return { label: `Due ${dueAt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`, tone: "slate" } as const;
}

/* ------------------------------ Permissions ------------------------------ */

type Period = { periodStart: Date; periodEnd: Date };
type Term = { start: Date; end: Date | null; state: "active" | "incoming" | "former" };
const middle = (c: Period) => new Date((c.periodStart.getTime() + c.periodEnd.getTime()) / 2);

/**
 * Officers (head, assistant, secretary, dept. treasurer) prepare plans and reports. When old and new officers
 * overlap, the dates of their terms decide who does what:
 *  - a year's plan belongs to the officers who will be in office for that year, even before they start
 *  - a period's report belongs to the officers who served in it, even after they leave
 */
const planTerm = (t: Term, c: Period) =>
  t.state === "former" ? false : t.state === "incoming" ? t.start <= middle(c) : !t.end || t.end >= middle(c);
const reportTerm = (t: Term, c: Period) =>
  t.state !== "incoming" && t.start <= c.periodEnd && (!t.end || t.end > c.periodStart);

export const canPreparePlan = (u: CurrentUser, departmentId: string, c: Period) =>
  u.isAdmin || u.terms.some((t) => t.departmentId === departmentId && planTerm(t, c));

/** Departments whose officers from the period are still around to report on it */
async function servedDuring(c: Period, departmentIds?: string[]) {
  const rows = await db.membership.findMany({
    where: {
      position: { not: "MEMBER" }, incoming: false, user: { isActive: true }, startDate: { lte: c.periodEnd },
      OR: [{ isActive: true, endDate: null }, { endDate: { gt: new Date(Math.max(c.periodStart.getTime(), formerCutoff().getTime())) } }],
      ...(departmentIds ? { departmentId: { in: departmentIds } } : {}),
    },
    select: { departmentId: true },
  });
  return new Set(rows.map((r) => r.departmentId));
}

export async function reportDepartmentIds(u: CurrentUser, c: Period) {
  const own = u.terms.filter((t) => reportTerm(t, c)).map((t) => t.departmentId);
  // nobody from that time is left (or the records start later): the officers in office now do it
  const rest = u.terms.filter((t) => t.state === "active" && !own.includes(t.departmentId)).map((t) => t.departmentId);
  if (rest.length) {
    const served = await servedDuring(c, rest);
    own.push(...rest.filter((id) => !served.has(id)));
  }
  return [...new Set(own)];
}
export const canPrepareReport = async (u: CurrentUser, departmentId: string, c: Period) =>
  u.isAdmin || (await reportDepartmentIds(u, c)).includes(departmentId);

/** The officers to remind about a plan or report */
export async function officersFor(cycle: Period & { kind: string }) {
  const rows = await db.membership.findMany({
    where: { position: { not: "MEMBER" }, department: { isActive: true }, user: { isActive: true } },
    include: { department: true },
  });
  const termOf = (m: (typeof rows)[number]): Term => ({ start: m.startDate, end: m.endDate, state: m.isActive ? "active" : m.incoming ? "incoming" : "former" });
  if (cycle.kind === "PLAN") return rows.filter((m) => planTerm(termOf(m), cycle));
  const served = rows.filter((m) => reportTerm(termOf(m), cycle) && (m.isActive || (m.endDate && m.endDate >= formerCutoff())));
  const covered = new Set(served.map((m) => m.departmentId));
  return [...served, ...rows.filter((m) => m.isActive && !covered.has(m.departmentId))];
}

/** Members, elders in charge, committees and oversight roles can read a department's plans and reports */
export const canSeeDepartment = (u: CurrentUser, departmentId: string) =>
  u.hasOversight || u.canViewReports || u.committeeKinds.length > 0 ||
  myPlanningDepartments(u).includes(departmentId);

/** Departments a person belongs to, oversees, is about to lead or has just left */
export const myPlanningDepartments = (u: CurrentUser) => [...new Set([...u.departmentIds, ...u.elderDepartmentIds, ...u.terms.map((t) => t.departmentId)])];

export const seesAllPlanning = (u: CurrentUser) => u.hasOversight || u.canViewReports || u.committeeKinds.length > 0;

/**
 * Budget & Programmes go straight to the committees (no Elder in Charge step):
 * the Finance Committee reviews the budget, the Programmes Committee the programmes.
 * Administrators can review both, so plans keep moving while the new committees take office.
 */
export async function canReview(u: CurrentUser, kind: "BUDGET" | "PROGRAMME") {
  return u.isAdmin || u.committeeKinds.includes(kind);
}

/**
 * Is this part of the plan with its committee now? When one committee sends its part back, the other
 * keeps reviewing its own.
 */
export const withCommittee = (p: { status: string; returnedParts: string | null }, kind: "BUDGET" | "PROGRAMME") =>
  p.status === "IN_REVIEW" || p.status === "SUBMITTED" ||
  (p.status === "RETURNED" && !!p.returnedParts && !p.returnedParts.split(",").includes(kind));

/** Parts the department can change now: everything in a draft, otherwise what was sent back */
export const editableParts = (p: { status: string; returnedParts: string | null }) =>
  p.status === "DRAFT" || (p.status === "RETURNED" && !p.returnedParts) ? ["BUDGET", "PROGRAMME"]
    : p.status === "RETURNED" ? p.returnedParts!.split(",") : [];

/** True when the person is reviewing only because they are an administrator */
export const reviewsAsAdmin = (u: CurrentUser, kind: "BUDGET" | "PROGRAMME") => u.isAdmin && !u.committeeKinds.includes(kind);

/**
 * Who approves a department's plan or report: its Elder in Charge, else First Elder(s),
 * else administrators. The person who prepared it never approves it.
 */
export async function approverIds(departmentId: string, preparerId: string, period?: Period) {
  const dept = await db.department.findUnique({ where: { id: departmentId }, select: { elderInChargeId: true, formerElderId: true, formerElderUntil: true } });
  let ids = dept?.elderInChargeId && dept.elderInChargeId !== preparerId ? [dept.elderInChargeId] : [];
  // a report on the previous elder's time goes to them, while they're still available
  if (period && dept?.formerElderId && dept.formerElderId !== preparerId && dept.formerElderUntil && middle(period) < dept.formerElderUntil) {
    const former = await db.user.findFirst({ where: { id: dept.formerElderId, isActive: true }, select: { id: true } });
    if (former) return [former.id];
  }
  if (!ids.length) {
    ids = (await db.user.findMany({
      where: { isActive: true, id: { not: preparerId }, roles: { some: { role: { key: "FIRST_ELDER" } } } },
      select: { id: true },
    })).map((u) => u.id);
  }
  if (!ids.length) {
    ids = (await db.user.findMany({
      where: { isActive: true, id: { not: preparerId }, roles: { some: { role: { isAdmin: true } } } },
      select: { id: true },
    })).map((u) => u.id);
  }
  return ids;
}

export async function committeeMemberIds(kind: "BUDGET" | "PROGRAMME") {
  const rows = await db.committeeMember.findMany({ where: { committee: { kind }, user: { isActive: true } }, select: { userId: true } });
  if (rows.length) return [...new Set(rows.map((r) => r.userId))];
  // nobody on the committee yet: tell the administrators
  return (await db.user.findMany({ where: { isActive: true, roles: { some: { role: { isAdmin: true } } } }, select: { id: true } })).map((u) => u.id);
}

/** Can this person decide on the report? Its approver, or an administrator when an elder who has left is due to */
export async function canApproveReport(u: CurrentUser, r: { departmentId: string; preparedById: string; cycle: Period }) {
  if (u.id === r.preparedById) return false;
  const ids = await approverIds(r.departmentId, r.preparedById, r.cycle);
  if (ids.includes(u.id)) return true;
  const now = await approverIds(r.departmentId, r.preparedById);
  return ids[0] !== now[0] && (u.isAdmin || now.includes(u.id));
}

/** Departments a person can prepare this plan or report for */
export async function officerDepartments(u: CurrentUser, cycle: Period & { kind: string }) {
  const ids = u.isAdmin ? [] : cycle.kind === "PLAN" ? u.terms.filter((t) => planTerm(t, cycle)).map((t) => t.departmentId) : await reportDepartmentIds(u, cycle);
  return db.department.findMany({
    where: { isActive: true, ...(u.isAdmin ? {} : { id: { in: ids } }) },
    orderBy: { name: "asc" },
  });
}

/* ------------------------------ Budget maths ------------------------------ */

type Line = { requested: number; decision: string; approvedAmount: number | null; adjustedAmount: number | null };

/** A decision has been made (a query is still open) */
export const isDecided = (decision: string) => decision !== "PENDING" && decision !== "QUERY";

export function lineApproved(l: Line): number | null {
  if (l.adjustedAmount != null) return l.adjustedAmount;
  if (l.decision === "APPROVED") return l.requested;
  if (l.decision === "REDUCED") return l.approvedAmount ?? 0;
  if (l.decision === "REJECTED") return 0;
  return null;
}

export function planTotals(lines: Line[]) {
  const requested = lines.reduce((s, l) => s + l.requested, 0);
  const decided = lines.filter((l) => isDecided(l.decision));
  const approved = decided.reduce((s, l) => s + (lineApproved(l) ?? 0), 0);
  return { requested, approved, decided: decided.length, total: lines.length, complete: decided.length === lines.length };
}

export const PLAN_STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "Draft", cls: "bg-slate-100 text-slate-600" },
  SUBMITTED: { label: "With the committees", cls: "bg-violet-50 text-violet-700 ring-1 ring-violet-200" },
  RETURNED: { label: "Returned", cls: "bg-sky-50 text-sky-700 ring-1 ring-sky-200" },
  IN_REVIEW: { label: "With the committees", cls: "bg-violet-50 text-violet-700 ring-1 ring-violet-200" },
  FINALIZED: { label: "Final", cls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" },
  APPROVED: { label: "Approved", cls: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" },
  MISSING: { label: "Not started", cls: "bg-rose-50 text-rose-700 ring-1 ring-rose-200" },
};

export const BUDGET_CATEGORIES: Record<string, string> = {
  PROGRAMME: "Programme",
  EQUIPMENT: "Equipment",
  WELFARE: "Welfare",
  TRAINING: "Training",
  ADMIN: "Administration",
  OTHER: "Other",
};

export function quarterOf(d: Date) {
  return Math.floor(d.getMonth() / 3) + 1;
}

/* ------------------------------ Report helpers ------------------------------ */

/** Programmes from the department's reviewed plans that fall in the period (by suggested or planned date) */
export async function programmesInPeriod(departmentId: string, start: Date, end: Date) {
  const progs = await db.planProgramme.findMany({
    where: {
      plan: { departmentId, status: { in: ["IN_REVIEW", "FINALIZED"] } },
      decision: { not: "NOT_RECOMMENDED" },
      OR: [
        { suggestedDate: { gte: start, lte: end } },
        { suggestedDate: null, plannedDate: { gte: start, lte: end } },
      ],
    },
    include: { budgetLines: true },
    orderBy: { plannedDate: "asc" },
  });
  return progs.map((p) => ({
    ...p,
    when: p.suggestedDate ?? p.plannedDate,
    budget: p.budgetLines.reduce((s, l) => s + (lineApproved(l) ?? l.requested), 0),
  }));
}

/** Money for a department over a period, straight from approved requests and the final plan */
export async function periodFinancials(departmentId: string, start: Date, end: Date, year: number) {
  const [plan, income, spend] = await Promise.all([
    db.deptPlan.findFirst({
      where: { departmentId, status: "FINALIZED", cycle: { year } },
      include: { budgetLines: true },
      orderBy: { finalizedAt: "desc" },
    }),
    db.request.findMany({
      where: { departmentId, status: "APPROVED", type: { category: "INCOME" }, completedAt: { gte: start, lte: end } },
      select: { amount: true, settleAmount: true },
    }),
    db.request.aggregate({
      _sum: { amount: true },
      where: { departmentId, status: "APPROVED", type: { category: "EXPENSE" }, completedAt: { gte: start, lte: end } },
    }),
  ]);
  return {
    budget: plan ? planTotals(plan.budgetLines).approved : null,
    received: income.reduce((s, r) => s + (r.settleAmount ?? r.amount), 0),
    spent: spend._sum.amount ?? 0,
  };
}

/** Plans and reports waiting on this person: committee reviews of plans, Elder in Charge approval of reports */
export async function planningQueue(u: CurrentUser) {
  const [plans, reports] = await Promise.all([
    db.deptPlan.findMany({
      where: { OR: [{ status: { in: ["SUBMITTED", "IN_REVIEW"] } }, { status: "RETURNED", returnedParts: { in: ["BUDGET", "PROGRAMME"] } }] },
      include: { cycle: true, department: true, _count: { select: { programmes: true, budgetLines: true } } },
    }),
    db.deptReport.findMany({ where: { status: "SUBMITTED" }, include: { cycle: true, department: true } }),
  ]);
  const items: { href: string; title: string; subtitle: string; why: string; color: string; at: Date | null }[] = [];
  const [budgetReviewer, programmeReviewer] = await Promise.all([canReview(u, "BUDGET"), canReview(u, "PROGRAMME")]);
  for (const p of plans) {
    {
      if (withCommittee(p, "BUDGET") && !p.budgetReviewedAt && p._count.budgetLines && budgetReviewer)
        items.push({ href: `/plans/${p.id}`, title: p.department.name, subtitle: p.cycle.title, why: "Review budget", color: p.department.color, at: p.submittedAt });
      if (withCommittee(p, "PROGRAMME") && !p.programmesReviewedAt && p._count.programmes && programmeReviewer)
        items.push({ href: `/plans/${p.id}`, title: p.department.name, subtitle: p.cycle.title, why: "Review programmes", color: p.department.color, at: p.submittedAt });
    }
  }
  for (const r of reports) {
    if ((await approverIds(r.departmentId, r.preparedById, r.cycle)).includes(u.id))
      items.push({ href: `/dept-reports/${r.id}`, title: r.department.name, subtitle: r.cycle.title, why: "Approve report", color: r.department.color, at: r.submittedAt });
  }
  return items;
}
