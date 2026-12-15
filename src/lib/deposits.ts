import "server-only";
import { db } from "./db";
import { loadMonth, r2, ymd, type MonthSheet } from "./offerings";

/**
 * Deposits for a month, laid out like the bottom of the count sheet: what came in each week, what went out,
 * and what is banked where. Everything here comes from what is already recorded in the app:
 *  - Conference / Church deposits from the weekly offerings
 *  - Auxiliary deposit from departments' own income records (except funds banked separately and
 *    departments whose income already feeds an offering line, e.g. Children's Ministries)
 *  - Welfare, Saints Support Fund… (departments set to "banked separately") as their own deposits
 *  - Expenses from paid expense requests, by the account they were paid from
 * A record belongs to the Sabbath week it falls in (that Saturday up to the next Friday).
 */

export type Line = { key: string; label: string; cells: number[]; total: number; note?: string };
const sum = (a: number[]) => r2(a.reduce((n, x) => n + x, 0));
const zeros = (n: number) => Array.from({ length: n }, () => 0);

export async function loadDeposits(year: number, month: number) {
  const sheet = await loadMonth(year, month);
  const dates = sheet.columns.map((c) => c.date);
  const n = dates.length;
  // the Sabbath week a day falls in: the latest column on or before it (first column for days before it)
  const weekOf = (d: Date) => {
    const day = ymd(d);
    let idx = 0;
    dates.forEach((c, i) => { if (c <= day) idx = i; });
    return idx;
  };
  const from = new Date(Date.UTC(year, month - 1, 1));
  const to = new Date(Date.UTC(year, month, 1));

  const [departments, linkedItems, incomes, expenses] = await Promise.all([
    db.department.findMany({ select: { id: true, name: true, ownDeposit: true }, orderBy: { createdAt: "asc" } }),
    db.offeringItem.findMany({ where: { departmentId: { not: null } }, select: { departmentId: true, name: true } }),
    db.request.findMany({
      where: {
        type: { category: "INCOME" },
        status: { in: ["PENDING", "APPROVED"] },
        OR: [{ neededBy: { gte: from, lt: to } }, { neededBy: null, submittedAt: { gte: from, lt: to } }],
      },
      select: { id: true, refNo: true, amount: true, settleAmount: true, settledAt: true, status: true, neededBy: true, submittedAt: true, departmentId: true },
    }),
    db.request.findMany({
      where: { type: { category: "EXPENSE" }, status: "APPROVED", settledAt: { not: null }, settleDate: { gte: from, lt: to } },
      select: {
        id: true, amount: true, settleAmount: true, settleDate: true, departmentId: true, forDepartmentId: true,
        department: { select: { name: true } }, forDepartment: { select: { name: true } },
        settleAccount: { select: { name: true } },
        splits: { select: { amount: true, account: { select: { name: true } } } },
      },
    }),
  ]);
  const deptName = new Map(departments.map((d) => [d.id, d.name]));
  // in the order they were set up (Welfare, then Saints Support Fund, as on the count sheet)
  const funds = departments.filter((d) => d.ownDeposit);
  const viaOffering = new Map(linkedItems.map((i) => [i.departmentId!, i.name]));

  /* ---------------- income recorded by departments ---------------- */
  const auxByDept = new Map<string, number[]>();
  const fundIncome = new Map<string, number[]>(funds.map((f) => [f.id, zeros(n)]));
  let pending = 0, pendingCount = 0;
  const viaOfferingTotals = new Map<string, number>();
  for (const r of incomes) {
    const confirmed = r.status === "APPROVED" && !!r.settledAt;
    const amount = confirmed ? r.settleAmount ?? r.amount : r.amount;
    if (!confirmed) { pending = r2(pending + amount); pendingCount++; continue; }
    const w = weekOf(r.neededBy ?? r.submittedAt ?? from);
    if (fundIncome.has(r.departmentId)) fundIncome.get(r.departmentId)![w] += amount;
    else if (viaOffering.has(r.departmentId)) viaOfferingTotals.set(r.departmentId, r2((viaOfferingTotals.get(r.departmentId) ?? 0) + amount));
    else {
      const row = auxByDept.get(r.departmentId) ?? zeros(n);
      row[w] += amount;
      auxByDept.set(r.departmentId, row);
    }
  }
  const auxRows: Line[] = [...auxByDept.entries()]
    .map(([id, cells]) => ({ key: id, label: deptName.get(id) ?? "Department", cells: cells.map(r2), total: sum(cells) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const auxCells = dates.map((_, i) => sum(auxRows.map((r) => r.cells[i]!)));

  /* ---------------- money paid out ---------------- */
  // by account, then by department (Administration shows who it spent for)
  const byAccount = new Map<string, Map<string, number[]>>();
  const fundSpend = new Map<string, number[]>(funds.map((f) => [f.id, zeros(n)]));
  for (const e of expenses) {
    const w = weekOf(e.settleDate!);
    const full = e.settleAmount ?? e.amount;
    const parts = e.splits.length ? e.splits.map((s) => [s.account.name, s.amount] as const) : [[e.settleAccount?.name ?? "No account recorded", full] as const];
    const label = e.forDepartment ? `${e.department.name} (for ${e.forDepartment.name})` : e.department.name;
    for (const [acct, amt] of parts) {
      const rows = byAccount.get(acct) ?? new Map<string, number[]>();
      const row = rows.get(label) ?? zeros(n);
      row[w] += amt;
      rows.set(label, row);
      byAccount.set(acct, rows);
    }
    for (const f of funds) if (e.departmentId === f.id || e.forDepartmentId === f.id) fundSpend.get(f.id)![w] += full;
  }
  const expenseGroups = [...byAccount.entries()]
    .map(([account, rows]) => {
      const lines = [...rows.entries()].map(([label, cells]) => ({ key: label, label, cells: cells.map(r2), total: sum(cells) })).sort((a, b) => b.total - a.total);
      const cells = dates.map((_, i) => sum(lines.map((l) => l.cells[i]!)));
      return { account, lines, cells, total: sum(cells) };
    })
    .sort((a, b) => b.total - a.total);
  const expenseCells = dates.map((_, i) => sum(expenseGroups.map((g) => g.cells[i]!)));

  /* ---------------- deposits ---------------- */
  const conference = sheet.columns.map((c) => c.shares.conference);
  const districtPart = sheet.columns.map((c) => c.shares.district);
  const church = sheet.columns.map((c) => r2(c.shares.local + c.shares.district));
  const deposits: Line[] = [
    { key: "conference", label: "Conference Deposit", cells: conference, total: sum(conference), note: "Tithe and Conference's share of the offerings" },
    { key: "church", label: "Church Deposit", cells: church, total: sum(church), note: `Local and District shares (District's part: ${sum(districtPart).toFixed(2)})` },
    { key: "auxiliary", label: "Auxiliary Deposit", cells: auxCells, total: sum(auxCells), note: "Departments' own income" },
    ...funds.map((f) => {
      const cells = fundIncome.get(f.id)!.map(r2);
      return { key: `fund:${f.id}`, label: `${f.name} Deposit`, cells, total: sum(cells), note: `${f.name}'s income` };
    }),
  ];
  const depositCells = dates.map((_, i) => sum(deposits.map((d) => d.cells[i]!)));

  return {
    sheet,
    dates,
    deposits,
    depositCells,
    depositTotal: sum(depositCells),
    district: { cells: districtPart, total: sum(districtPart) },
    auxRows,
    viaOffering: [...viaOfferingTotals.entries()].map(([id, total]) => ({ department: deptName.get(id) ?? "", offering: viaOffering.get(id) ?? "", total })),
    funds: funds.map((f) => {
      const inc = fundIncome.get(f.id)!.map(r2);
      const out = fundSpend.get(f.id)!.map(r2);
      return { id: f.id, name: f.name, income: inc, expense: out, totalIn: sum(inc), totalOut: sum(out), balance: r2(sum(inc) - sum(out)) };
    }),
    expenseGroups,
    expenseCells,
    expenseTotal: sum(expenseCells),
    pending: { total: pending, count: pendingCount },
  };
}

export type DepositsMonth = Awaited<ReturnType<typeof loadDeposits>>;
export type { MonthSheet };
