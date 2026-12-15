import "server-only";
import { db } from "./db";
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

/** Officers (head, assistant, secretary, dept. treasurer) prepare plans and reports */
export const isOfficerOf = (u: CurrentUser, departmentId: string) =>
  u.isAdmin || u.officerDepartmentIds.includes(departmentId);

/** Members, elders in charge, committees and oversight roles can read a department's plans and reports */
export const canSeeDepartment = (u: CurrentUser, departmentId: string) =>
  u.hasOversight || u.canViewReports || u.committeeKinds.length > 0 ||
  u.departmentIds.includes(departmentId) || u.elderDepartmentIds.includes(departmentId);

export const seesAllPlanning = (u: CurrentUser) => u.hasOversight || u.canViewReports || u.committeeKinds.length > 0;

/**
 * Budget & Programmes go straight to the committees (no Elder in Charge step):
 * the Finance Committee reviews the budget, the Programmes Committee the programmes.
 * Administrators can review both, so plans keep moving while the new committees take office.
 */
export async function canReview(u: CurrentUser, kind: "BUDGET" | "PROGRAMME") {
  return u.isAdmin || u.committeeKinds.includes(kind);
}

/** True when the person is reviewing only because they are an administrator */
export const reviewsAsAdmin = (u: CurrentUser, kind: "BUDGET" | "PROGRAMME") => u.isAdmin && !u.committeeKinds.includes(kind);

/**
 * Who approves a department's plan or report: its Elder in Charge, else First Elder(s),
 * else administrators. The person who prepared it never approves it.
 */
export async function approverIds(departmentId: string, preparerId: string) {
  const dept = await db.department.findUnique({ where: { id: departmentId }, select: { elderInChargeId: true } });
  let ids = dept?.elderInChargeId && dept.elderInChargeId !== preparerId ? [dept.elderInChargeId] : [];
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

/** Departments a person can prepare plans/reports for */
export async function officerDepartments(u: CurrentUser) {
  return db.department.findMany({
    where: { isActive: true, ...(u.isAdmin ? {} : { id: { in: u.officerDepartmentIds } }) },
    orderBy: { name: "asc" },
  });
}

/* ------------------------------ Budget maths ------------------------------ */

type Line = { requested: number; decision: string; approvedAmount: number | null };

export function lineApproved(l: Line): number | null {
  if (l.decision === "APPROVED") return l.requested;
  if (l.decision === "REDUCED") return l.approvedAmount ?? 0;
  if (l.decision === "REJECTED") return 0;
  return null;
}

export function planTotals(lines: Line[]) {
  const requested = lines.reduce((s, l) => s + l.requested, 0);
  const decided = lines.filter((l) => l.decision !== "PENDING");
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
      where: { status: { in: ["SUBMITTED", "IN_REVIEW"] } },
      include: { cycle: true, department: true, _count: { select: { programmes: true, budgetLines: true } } },
    }),
    db.deptReport.findMany({ where: { status: "SUBMITTED" }, include: { cycle: true, department: true } }),
  ]);
  const items: { href: string; title: string; subtitle: string; why: string; color: string; at: Date | null }[] = [];
  const [budgetReviewer, programmeReviewer] = await Promise.all([canReview(u, "BUDGET"), canReview(u, "PROGRAMME")]);
  for (const p of plans) {
    // older plans submitted before the Elder in Charge step was removed are treated as in review
    if (p.status === "IN_REVIEW" || p.status === "SUBMITTED") {
      if (!p.budgetReviewedAt && p._count.budgetLines && budgetReviewer)
        items.push({ href: `/plans/${p.id}`, title: p.department.name, subtitle: p.cycle.title, why: "Review budget", color: p.department.color, at: p.submittedAt });
      if (!p.programmesReviewedAt && p._count.programmes && programmeReviewer)
        items.push({ href: `/plans/${p.id}`, title: p.department.name, subtitle: p.cycle.title, why: "Review programmes", color: p.department.color, at: p.submittedAt });
    }
  }
  for (const r of reports) {
    if ((await approverIds(r.departmentId, r.preparedById)).includes(u.id))
      items.push({ href: `/dept-reports/${r.id}`, title: r.department.name, subtitle: r.cycle.title, why: "Approve report", color: r.department.color, at: r.submittedAt });
  }
  return items;
}
