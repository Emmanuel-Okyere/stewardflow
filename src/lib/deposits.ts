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
/** One kind of auxiliary income: its title first, then the department that recorded it */
export type AuxLine = Line & { department: string; records: { id: string; refNo: string }[] };
export type Payment = { id: string; refNo: string; title: string; date: string; amount: number; account: string; week: number };
export type ExpenseLine = Line & { payments: Payment[]; accounts: string[] };
/** The count sheet's expense sections */
export type ExpenseCategory = {
  key: string; label: string; short: string; color: string; note: string;
  lines: ExpenseLine[]; cells: number[]; total: number; count: number;
  accounts: { name: string; total: number }[];
};
const CAT_COLORS = { admin: "#3d5a80", departmental: "#2a9d8f", auxiliary: "#b5654a" } as const;
const FUND_CAT_COLORS = ["#6a5d8a", "#4f8a8b", "#b08a3e", "#8a4f6a"];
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
    db.department.findMany({ select: { id: true, name: true, code: true, ownDeposit: true }, orderBy: { createdAt: "asc" } }),
    db.offeringItem.findMany({ where: { departmentId: { not: null } }, select: { departmentId: true, name: true } }),
    db.request.findMany({
      where: {
        type: { category: "INCOME" },
        status: { in: ["PENDING", "APPROVED"] },
        // the day it came in: "Date received", else the treasury's receipt date, else the day it was submitted
        OR: [
          { neededBy: { gte: from, lt: to } },
          { neededBy: null, settleDate: { gte: from, lt: to } },
          { neededBy: null, settleDate: null, submittedAt: { gte: from, lt: to } },
        ],
      },
      select: { id: true, refNo: true, title: true, amount: true, settleAmount: true, settledAt: true, settleDate: true, status: true, neededBy: true, submittedAt: true, departmentId: true },
    }),
    db.request.findMany({
      where: { type: { category: "EXPENSE" }, status: "APPROVED", settledAt: { not: null }, settleDate: { gte: from, lt: to } },
      orderBy: { settleDate: "asc" },
      select: {
        id: true, refNo: true, title: true, amount: true, settleAmount: true, settleDate: true, departmentId: true, forDepartmentId: true,
        department: { select: { name: true, spendsForOthers: true } }, forDepartment: { select: { name: true } },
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
  // same title + same department = one line (e.g. "Choir dues · Choir"), weeks across
  const auxByTitle = new Map<string, { title: string; departmentId: string; cells: number[]; records: { id: string; refNo: string }[] }>();
  const fundIncome = new Map<string, number[]>(funds.map((f) => [f.id, zeros(n)]));
  let pending = 0, pendingCount = 0;
  const viaOfferingTotals = new Map<string, number>();
  for (const r of incomes) {
    const confirmed = r.status === "APPROVED" && !!r.settledAt;
    const amount = confirmed ? r.settleAmount ?? r.amount : r.amount;
    if (!confirmed) { pending = r2(pending + amount); pendingCount++; continue; }
    const w = weekOf(r.neededBy ?? r.settleDate ?? r.submittedAt ?? from);
    if (fundIncome.has(r.departmentId)) fundIncome.get(r.departmentId)![w] += amount;
    else if (viaOffering.has(r.departmentId)) viaOfferingTotals.set(r.departmentId, r2((viaOfferingTotals.get(r.departmentId) ?? 0) + amount));
    else {
      const title = r.title.trim().replace(/\s+/g, " ");
      const key = `${r.departmentId}|${title.toLowerCase()}`;
      const row = auxByTitle.get(key) ?? { title, departmentId: r.departmentId, cells: zeros(n), records: [] };
      row.cells[w] += amount;
      row.records.push({ id: r.id, refNo: r.refNo });
      auxByTitle.set(key, row);
    }
  }
  const auxRows: AuxLine[] = [...auxByTitle.entries()]
    .map(([key, x]) => ({ key, label: x.title, department: deptName.get(x.departmentId) ?? "Department", cells: x.cells.map(r2), total: sum(x.cells), records: x.records }))
    .sort((a, b) => a.label.localeCompare(b.label) || a.department.localeCompare(b.department));
  const auxCells = dates.map((_, i) => sum(auxRows.map((r) => r.cells[i]!)));

  /* ---------------- money paid out, in the count sheet's sections ---------------- */
  // Administrative (spent by Administration), Departmental, Auxiliary (paid from the auxiliary account),
  // and each separately banked fund (Welfare, Saints Support Fund…)
  const cats = new Map<string, { label: string; short: string; color: string; note: string; lines: Map<string, ExpenseLine> }>([
    ["admin", { label: "Administrative expenses", short: "Administrative", color: CAT_COLORS.admin, note: "Spent by Administration from church funds", lines: new Map() }],
    ["departmental", { label: "Departmental expenses", short: "Departmental", color: CAT_COLORS.departmental, note: "Departments' spending from church funds", lines: new Map() }],
    ["auxiliary", { label: "Auxiliary expenses", short: "Auxiliary", color: CAT_COLORS.auxiliary, note: "Paid from the auxiliary account", lines: new Map() }],
    ...funds.map((f, i) => [`fund:${f.id}`, { label: `${f.name} expenses`, short: f.name, color: FUND_CAT_COLORS[i % FUND_CAT_COLORS.length]!, note: `Paid out of ${f.name}`, lines: new Map() }] as const),
  ]);
  const fundFor = (deptIds: string[], account: string) =>
    funds.find((f) => deptIds.includes(f.id) || account.toLowerCase().includes(f.name.toLowerCase()) || (f.code && new RegExp(`\\b${f.code}\\b`, "i").test(account)));
  for (const e of expenses) {
    const w = weekOf(e.settleDate!);
    const full = e.settleAmount ?? e.amount;
    const parts = e.splits.length ? e.splits.map((x) => [x.account.name, x.amount] as const) : [[e.settleAccount?.name ?? "No account recorded", full] as const];
    const spentFor = e.forDepartment?.name ?? null;
    for (const [acct, amt] of parts) {
      const fund = fundFor([e.departmentId, e.forDepartmentId ?? ""], acct);
      let cat: string, label: string;
      if (fund) { cat = `fund:${fund.id}`; label = e.title.trim(); }
      else if (/auxil/i.test(acct)) { cat = "auxiliary"; label = spentFor ?? (e.department.spendsForOthers ? e.title.trim() : e.department.name); }
      else if (e.department.spendsForOthers) { cat = "admin"; label = spentFor ?? e.title.trim(); }
      else { cat = "departmental"; label = e.department.name; }
      const lines = cats.get(cat)!.lines;
      const k = label.toLowerCase();
      const line = lines.get(k) ?? { key: k, label, cells: zeros(n), total: 0, payments: [], accounts: [] };
      line.cells[w] += amt;
      line.total = r2(line.total + amt);
      line.payments.push({ id: e.id, refNo: e.refNo, title: e.title, date: ymd(e.settleDate!), amount: r2(amt), account: acct, week: w });
      if (!line.accounts.includes(acct)) line.accounts.push(acct);
      lines.set(k, line);
    }
  }
  const expenseCategories: ExpenseCategory[] = [...cats.entries()].map(([key, c]) => {
    const lines = [...c.lines.values()].map((l) => ({ ...l, cells: l.cells.map(r2) })).sort((a, b) => a.label.localeCompare(b.label));
    const cells = dates.map((_, i) => sum(lines.map((l) => l.cells[i]!)));
    const acc = new Map<string, number>();
    for (const l of lines) for (const p of l.payments) acc.set(p.account, r2((acc.get(p.account) ?? 0) + p.amount));
    return {
      key, label: c.label, short: c.short, color: c.color, note: c.note, lines, cells, total: sum(cells),
      count: new Set(lines.flatMap((l) => l.payments.map((p) => p.id))).size,
      accounts: [...acc.entries()].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total),
    };
  });
  const expenseCells = dates.map((_, i) => sum(expenseCategories.map((c) => c.cells[i]!)));
  const byAccount = new Map<string, number>();
  for (const c of expenseCategories) for (const a of c.accounts) byAccount.set(a.name, r2((byAccount.get(a.name) ?? 0) + a.total));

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
      return { id: f.id, name: f.name, income: inc, totalIn: sum(inc) };
    }),
    expenseCategories,
    expenseAccounts: [...byAccount.entries()].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total),
    expenseCells,
    expenseTotal: sum(expenseCells),
    pending: { total: pending, count: pendingCount },
  };
}

export type DepositsMonth = Awaited<ReturnType<typeof loadDeposits>>;
export type { MonthSheet };
