import "server-only";
import { db } from "./db";
import { deptBudgets } from "./budget";
import { planTotals } from "./planning";

/** Everything the Analytics page shows for one year */
export async function yearAnalytics(year: number) {
  const start = new Date(year, 0, 1);
  const end = new Date(year, 11, 31, 23, 59, 59);

  const [departments, approved, plans, unpaid, pending, cycles] = await Promise.all([
    db.department.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    db.request.findMany({
      where: { status: "APPROVED", completedAt: { gte: start, lte: end }, type: { category: { in: ["EXPENSE", "INCOME"] } } },
      select: { departmentId: true, amount: true, settleAmount: true, completedAt: true, type: { select: { category: true } } },
    }),
    db.deptPlan.findMany({ where: { status: "FINALIZED", cycle: { year } }, include: { budgetLines: true } }),
    db.request.findMany({
      where: { status: "APPROVED", settledAt: null, type: { category: "EXPENSE" } },
      include: { department: true, requester: { select: { name: true } } },
      orderBy: { completedAt: "asc" },
    }),
    db.request.aggregate({ _count: true, _sum: { amount: true }, where: { status: "PENDING", type: { category: "EXPENSE" } } }),
    db.cycle.findMany({
      where: { year },
      orderBy: [{ kind: "asc" }, { periodStart: "asc" }],
      include: {
        plans: { select: { departmentId: true, status: true, submittedAt: true } },
        reports: { select: { departmentId: true, status: true, submittedAt: true } },
      },
    }),
  ]);

  const months = Array.from({ length: 12 }, (_, m) => ({
    month: new Date(year, m, 1).toLocaleDateString("en-GB", { month: "short" }),
    spent: 0,
    income: 0,
  }));
  const byDept = new Map(departments.map((d) => [d.id, { dept: d, budget: 0, spent: 0, income: 0 }]));
  for (const r of approved) {
    const m = r.completedAt!.getMonth();
    const row = byDept.get(r.departmentId);
    if (r.type.category === "EXPENSE") {
      months[m]!.spent += r.amount;
      if (row) row.spent += r.amount;
    } else {
      const amt = r.settleAmount ?? r.amount;
      months[m]!.income += amt;
      if (row) row.income += amt;
    }
  }
  for (const p of plans) {
    const row = byDept.get(p.departmentId);
    if (row) row.budget += planTotals(p.budgetLines).approved;
  }

  // "used" is what counts against the budget (church funds only), as shown on requests and My department
  const positions = await deptBudgets(year);
  const rows = [...byDept.values()].map((r) => ({ ...r, used: positions.get(r.dept.id)?.taken ?? 0 }));
  const totals = rows.reduce(
    (t, r) => ({ budget: t.budget + r.budget, spent: t.spent + r.spent, income: t.income + r.income, used: t.used + (r.budget ? r.used : 0) }),
    { budget: 0, spent: 0, income: 0, used: 0 },
  );

  // Submission tracker: each cycle × department
  const compliance = cycles.map((c) => {
    const items = c.kind === "PLAN" ? c.plans : c.reports;
    return {
      id: c.id,
      title: c.title,
      kind: c.kind,
      dueAt: c.dueAt,
      cells: Object.fromEntries(
        departments.map((d) => {
          const it = items.find((i) => i.departmentId === d.id);
          const late = it?.submittedAt ? it.submittedAt > new Date(new Date(c.dueAt).setHours(23, 59, 59)) : false;
          const state = !it || !it.submittedAt
            ? (Date.now() > c.dueAt.getTime() ? "OVERDUE" : it ? "DRAFT" : "MISSING")
            : ["FINALIZED", "APPROVED"].includes(it.status) ? (late ? "DONE_LATE" : "DONE")
              : late ? "SUBMITTED_LATE" : "SUBMITTED";
          return [d.id, state];
        }),
      ) as Record<string, string>,
    };
  });

  return {
    departments,
    months,
    rows,
    totals,
    unpaid,
    pending: { count: pending._count, amount: pending._sum.amount ?? 0 },
    compliance,
  };
}

export function toCsv(rows: (string | number | null | undefined)[][]) {
  return rows
    .map((r) => r.map((v) => {
      const s = v == null ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(","))
    .join("\n");
}
