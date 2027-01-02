import "server-only";
import { db } from "./db";
import { auxiliaryAccount, loadAuxiliary } from "./auxiliary";
import { churchShare, deptBudgets, ownMoneyAccounts, yearExpenses } from "./budget";
import { lineApproved } from "./planning";
import type { CurrentUser } from "./auth";

/** Whose figures a person can open: departments they serve in as officers or oversee; the treasury and auditors see all */
export async function reportableDepartments(u: CurrentUser) {
  const all = u.isAdmin || u.canFinance || u.canAudit || u.canViewReports;
  return db.department.findMany({
    where: { isActive: true, ...(all ? {} : { id: { in: [...new Set([...u.officerDepartmentIds, ...u.elderDepartmentIds])] } }) },
    orderBy: { name: "asc" },
    select: { id: true, name: true, color: true },
  });
}

export type SpendRow = { id: string; refNo: string; title: string; by: string; date: Date | null; amount: number; account: string | null; paid: boolean; waiting: boolean };

/** One department's year: its budget and what was taken from it, and its own money on the Auxiliary account */
export async function departmentSummary(departmentId: string, year: number) {
  const now = new Date();
  const upto = year < now.getUTCFullYear() ? 12 : now.getUTCMonth() + 1;
  const [positions, rows, own, plan, aux] = await Promise.all([
    deptBudgets(year, { departmentIds: [departmentId] }),
    yearExpenses(year, [departmentId]),
    ownMoneyAccounts(),
    db.deptPlan.findFirst({
      where: { departmentId, cycle: { year } },
      include: { budgetLines: { orderBy: { sortOrder: "asc" } }, adjustments: { orderBy: { createdAt: "desc" } } },
    }),
    auxiliaryAccount(),
  ]);
  const months = Array.from({ length: 12 }, () => 0);
  const church: SpendRow[] = [], ownSpend: SpendRow[] = [];
  for (const r of rows) {
    if (r.districtFor || r.conferenceFor) continue;
    const share = churchShare(r, own);
    const full = r.settledAt ? r.settleAmount ?? r.amount : r.amount;
    const date = r.settleDate ?? r.completedAt ?? r.submittedAt;
    const names = (mine: boolean) => r.splits.length
      ? r.splits.filter((x) => own.has(x.accountId) === mine).map((x) => x.account.name).join(", ")
      : r.settleAccount?.name ?? null;
    const base = { id: r.id, refNo: r.refNo, title: r.title, by: r.requester.name, date, paid: !!r.settledAt, waiting: r.status === "PENDING" };
    if (share > 0) {
      church.push({ ...base, amount: share, account: names(false) });
      if (r.status === "APPROVED" && date) months[date.getUTCMonth()]! += share;
    }
    if (full - share > 0.005) ownSpend.push({ ...base, amount: Math.round((full - share) * 100) / 100, account: names(true) });
  }
  const v = aux ? await loadAuxiliary(aux.id, year, upto) : null;
  const balance = v?.balances.find((b) => b.departmentId === departmentId) ?? null;
  const income = !aux || !balance ? [] : await db.request.findMany({
    where: {
      departmentId, type: { category: "INCOME" }, status: "APPROVED", settledAt: { not: null },
      settleDate: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) },
      OR: [{ settleAccountId: aux.id }, { settleAccountId: null, splits: { none: {} } }, { splits: { some: { accountId: aux.id } } }],
    },
    select: { id: true, refNo: true, title: true, settleDate: true, amount: true, settleAmount: true, splits: { where: { accountId: aux.id }, select: { amount: true } } },
    orderBy: { settleDate: "desc" },
  });
  return {
    year,
    budget: positions.get(departmentId)!,
    planId: plan?.id ?? null,
    planStatus: plan?.status ?? null,
    lines: plan?.status === "FINALIZED" ? plan.budgetLines.map((l) => ({ id: l.id, description: l.description, requested: l.requested, approved: lineApproved(l) ?? 0, changed: l.adjustedAmount != null })) : [],
    adjustments: plan?.adjustments ?? [],
    months, church, ownSpend,
    auxiliary: balance ? { name: aux!.name, opening: balance.opening, income: balance.income, expenses: balance.expenses, balance: balance.balance } : null,
    income: income.map((i) => ({ id: i.id, refNo: i.refNo, title: i.title, date: i.settleDate, amount: i.splits.length ? i.splits.reduce((a, x) => a + x.amount, 0) : i.settleAmount ?? i.amount })),
  };
}
