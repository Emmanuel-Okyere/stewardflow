import "server-only";
import { db } from "./db";
import { auxiliaryAccount, loadAuxiliary } from "./auxiliary";
import { fundAccounts } from "./funds";
import { planTotals } from "./planning";

/**
 * How a department stands against the budget the Finance Committee approved.
 *  - Allocated: its final plan for the year, including later adjustments (null when it has none)
 *  - Taken: approved expenses, by the department the money is for
 *  - Waiting: expenses still in approval
 * Only church funds count. Money paid from Auxiliary, Welfare or SSF is the department's own and is shown
 * by its account balance instead. District and Conference payments aren't a department's spending.
 */
export type DeptBudget = { allocated: number | null; taken: number; waiting: number; left: number | null };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Accounts holding departments' own money, not church funds */
export async function ownMoneyAccounts() {
  const [aux, funds] = await Promise.all([auxiliaryAccount(), fundAccounts()]);
  return new Set([...(aux ? [aux.id] : []), ...funds.filter((f) => f.departmentId).map((f) => f.id)]);
}

type Paid = { amount: number; settleAmount: number | null; settledAt: Date | null; settleAccountId: string | null; splits: { accountId: string; amount: number }[] };
/** The part of an expense that comes out of church funds (all of it until it's paid) */
export function churchShare(r: Paid, own: Set<string>) {
  if (!r.settledAt) return r.amount;
  if (r.splits.length) return r2(r.splits.filter((x) => !own.has(x.accountId)).reduce((a, x) => a + x.amount, 0));
  return r.settleAccountId && own.has(r.settleAccountId) ? 0 : r.settleAmount ?? r.amount;
}

export async function yearExpenses(year: number, departmentIds?: string[]) {
  const from = new Date(Date.UTC(year, 0, 1)), to = new Date(Date.UTC(year + 1, 0, 1));
  const within = { gte: from, lt: to };
  return db.request.findMany({
    where: {
      type: { category: "EXPENSE" },
      status: { in: ["APPROVED", "PENDING"] },
      AND: [
        { OR: [{ settleDate: within }, { settleDate: null, completedAt: within }, { settleDate: null, completedAt: null, submittedAt: within }] },
        ...(departmentIds ? [{ OR: [{ forDepartmentId: { in: departmentIds } }, { forDepartmentId: null, departmentId: { in: departmentIds } }] }] : []),
      ],
    },
    select: {
      id: true, refNo: true, title: true, status: true, amount: true, settleAmount: true, settleDate: true, settledAt: true, completedAt: true, submittedAt: true,
      settleAccountId: true, departmentId: true, forDepartmentId: true, districtFor: true, conferenceFor: true,
      requester: { select: { name: true } }, settleAccount: { select: { name: true } },
      splits: { select: { accountId: true, amount: true, account: { select: { name: true } } } },
    },
    orderBy: { submittedAt: "desc" },
  });
}

/** Every department's position for a year; leave one request out to see how things stood without it */
export async function deptBudgets(year: number, opts: { departmentIds?: string[]; without?: string } = {}) {
  const [plans, rows, own] = await Promise.all([
    db.deptPlan.findMany({
      where: { status: "FINALIZED", cycle: { year }, ...(opts.departmentIds ? { departmentId: { in: opts.departmentIds } } : {}) },
      include: { budgetLines: true },
    }),
    yearExpenses(year, opts.departmentIds),
    ownMoneyAccounts(),
  ]);
  const out = new Map<string, DeptBudget>();
  const at = (id: string) => out.get(id) ?? out.set(id, { allocated: null, taken: 0, waiting: 0, left: null }).get(id)!;
  for (const id of opts.departmentIds ?? []) at(id);
  for (const p of plans) if (p.budgetLines.length) at(p.departmentId).allocated = r2((at(p.departmentId).allocated ?? 0) + planTotals(p.budgetLines).approved);
  for (const r of rows) {
    if (r.id === opts.without || r.districtFor || r.conferenceFor) continue;
    const b = at(r.forDepartmentId ?? r.departmentId);
    if (r.status === "APPROVED") b.taken = r2(b.taken + churchShare(r, own));
    else b.waiting = r2(b.waiting + churchShare(r, own));
  }
  for (const b of out.values()) if (b.allocated != null) b.left = r2(b.allocated - b.taken);
  return out;
}

/** Auxiliary balances by department, for those with money there */
export async function auxiliaryBalances(year = new Date().getUTCFullYear(), upto = year === new Date().getUTCFullYear() ? new Date().getUTCMonth() + 1 : 12) {
  const aux = await auxiliaryAccount();
  if (!aux) return new Map<string, { opening: number; income: number; expenses: number; balance: number }>();
  const v = await loadAuxiliary(aux.id, year, upto);
  return new Map(v.balances.map((b) => [b.departmentId, { opening: b.opening, income: b.income, expenses: b.expenses, balance: b.balance }]));
}
