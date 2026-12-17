import "server-only";
import { db } from "./db";
import { r2 } from "./offering-math";
import { MONTHS } from "./offerings";
import type { Row } from "./accounts";

/**
 * The AUXILIARY account, laid out like the "AUXILLIARY" sheet:
 *  - Income: what departments bring in themselves (dues, harvest, project support, pledges…), from their
 *    confirmed income records. Funds banked separately (Welfare, SSF) and departments whose income feeds an
 *    offering line are left out, unless the treasurer recorded the money into this account.
 *  - Expenditure: every expense paid from this account (its share of a split payment), plus bank charges.
 *  - Departmental balances: each department's money on the account: brought forward + income − expenses.
 *  - Interest, deposits and adjustments entered by the treasury belong to the account, not a department.
 */

const zeros = () => Array.from({ length: 12 }, () => 0);
const sum = (xs: number[]) => r2(xs.reduce((a, b) => a + b, 0));

/** The account treated as AUXILIARY: one whose name contains "aux" */
export async function auxiliaryAccount() {
  const all = await db.paymentAccount.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return all.find((a) => /auxil/i.test(a.name)) ?? null;
}

export type DeptBalance = { departmentId: string; name: string; opening: number; income: number; expenses: number; balance: number };
type Openings = { byDept: Map<string, number>; general: number; source: "entered" | "carried" | "none"; fromYear?: number; note?: string | null };

/** Each department's balance brought forward: entered for the year, else last year's closing (once set up) */
async function openingsFor(accountId: string, year: number, depth: number): Promise<Openings> {
  const [own, general] = await Promise.all([
    db.accountDeptOpening.findMany({ where: { accountId, year } }),
    db.accountYear.findUnique({ where: { accountId_year: { accountId, year } } }),
  ]);
  if (own.length || general) {
    return { byDept: new Map(own.map((o) => [o.departmentId, o.amount])), general: general?.broughtForward ?? 0, source: "entered", note: general?.note };
  }
  if (depth > 20) return { byDept: new Map(), general: 0, source: "none" };
  const [earlierDept, earlierYear] = await Promise.all([
    db.accountDeptOpening.findFirst({ where: { accountId, year: { lt: year } }, select: { year: true } }),
    db.accountYear.findFirst({ where: { accountId, year: { lt: year } }, select: { year: true } }),
  ]);
  if (!earlierDept && !earlierYear) return { byDept: new Map(), general: 0, source: "none" };
  const prev = await loadAuxiliary(accountId, year - 1, 12, depth + 1);
  return {
    byDept: new Map(prev.balances.filter((b) => b.departmentId !== "").map((b) => [b.departmentId, b.balance])),
    general: prev.generalBalance,
    source: "carried",
    fromYear: year - 1,
  };
}

export async function loadAuxiliary(accountId: string, year: number, upto: number, depth = 0) {
  const from = new Date(Date.UTC(year, 0, 1));
  const yearEnd = new Date(Date.UTC(year + 1, 0, 1));

  const [openings, departments, linkedItems, incomes, expenses, entries] = await Promise.all([
    openingsFor(accountId, year, depth),
    db.department.findMany({ select: { id: true, name: true, ownDeposit: true, spendsForOthers: true, isActive: true }, orderBy: { name: "asc" } }),
    db.offeringItem.findMany({ where: { departmentId: { not: null } }, select: { departmentId: true } }),
    db.request.findMany({
      where: {
        type: { category: "INCOME" },
        status: "APPROVED",
        settledAt: { not: null },
        OR: [
          { neededBy: { gte: from, lt: yearEnd } },
          { neededBy: null, settleDate: { gte: from, lt: yearEnd } },
          { neededBy: null, settleDate: null, submittedAt: { gte: from, lt: yearEnd } },
        ],
      },
      select: {
        id: true, refNo: true, title: true, amount: true, settleAmount: true, settleDate: true, neededBy: true, submittedAt: true,
        departmentId: true, settleAccountId: true, splits: { select: { accountId: true, amount: true } },
      },
    }),
    db.request.findMany({
      where: { type: { category: "EXPENSE" }, status: "APPROVED", settledAt: { not: null }, settleDate: { gte: from, lt: yearEnd } },
      select: {
        id: true, refNo: true, title: true, amount: true, settleAmount: true, settleDate: true, settleAccountId: true,
        departmentId: true, forDepartmentId: true, splits: { select: { accountId: true, amount: true } },
      },
    }),
    db.accountEntry.findMany({ where: { accountId, date: { gte: from, lt: yearEnd } }, orderBy: { date: "asc" } }),
  ]);
  const dept = new Map(departments.map((d) => [d.id, d]));
  const viaOffering = new Set(linkedItems.map((i) => i.departmentId!));

  type G = { departmentId: string; label: string; rows: Map<string, Row> };
  const addTo = (groups: Map<string, G>, departmentId: string, title: string, m: number, v: number, ref: NonNullable<Row["refs"]>[number]) => {
    const g = groups.get(departmentId) ?? { departmentId, label: dept.get(departmentId)?.name ?? "Department", rows: new Map() };
    const t = title.trim().replace(/\s+/g, " ");
    const k = t.toLowerCase();
    const row = g.rows.get(k) ?? { key: `${departmentId}-${k}`, label: t, cells: zeros(), total: 0, refs: [] };
    row.cells[m] = r2(row.cells[m]! + v);
    row.refs!.push(ref);
    g.rows.set(k, row);
    groups.set(departmentId, g);
  };

  /* ---------------- income brought in by departments ---------------- */
  const incomeGroups = new Map<string, G>();
  for (const r of incomes) {
    const full = r.settleAmount ?? r.amount;
    let share: number;
    if (r.splits.length) share = r.splits.filter((s) => s.accountId === accountId).reduce((a, s) => a + s.amount, 0);
    else if (r.settleAccountId) share = r.settleAccountId === accountId ? full : 0;
    else {
      const d = dept.get(r.departmentId);
      share = d && !d.ownDeposit && !viaOffering.has(r.departmentId) ? full : 0;
    }
    if (!share) continue;
    const day = r.neededBy ?? r.settleDate ?? r.submittedAt ?? from;
    addTo(incomeGroups, r.departmentId, r.title, day.getUTCMonth(), share, { id: r.id, refNo: r.refNo, title: r.title, amount: r2(share), date: day.toISOString().slice(0, 10) });
  }

  /* ---------------- money paid out of this account ---------------- */
  const spendGroups = new Map<string, G>();
  for (const e of expenses) {
    const full = e.settleAmount ?? e.amount;
    const share = e.splits.length
      ? e.splits.filter((s) => s.accountId === accountId).reduce((a, s) => a + s.amount, 0)
      : e.settleAccountId === accountId ? full : 0;
    if (!share) continue;
    // Administration spending for another department counts against that department
    const owner = e.forDepartmentId ?? e.departmentId;
    addTo(spendGroups, owner, e.title, e.settleDate!.getUTCMonth(), share, { id: e.id, refNo: e.refNo, title: e.title, amount: r2(share), date: e.settleDate!.toISOString().slice(0, 10) });
  }

  const finish = (groups: Map<string, G>) =>
    [...groups.values()]
      .map((g) => {
        const rows = [...g.rows.values()].map((r) => ({ ...r, total: sum(r.cells.slice(0, upto)) })).sort((a, b) => a.label.localeCompare(b.label));
        const cells = zeros().map((_, m) => sum(rows.map((r) => r.cells[m]!)));
        return { key: g.departmentId, departmentId: g.departmentId, label: g.label, rows, cells, total: sum(cells.slice(0, upto)) };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  const income = finish(incomeGroups);
  const spending = finish(spendGroups);

  /* ---------------- treasury entries ---------------- */
  const kindCells: Record<string, number[]> = { INTEREST: zeros(), DEPOSIT: zeros(), CHARGE: zeros(), ADJ_IN: zeros(), ADJ_OUT: zeros() };
  for (const e of entries) {
    const k = e.kind === "ADJUSTMENT" ? (e.amount >= 0 ? "ADJ_IN" : "ADJ_OUT") : e.kind;
    if (!kindCells[k]) continue;
    kindCells[k]![e.date.getUTCMonth()] = r2(kindCells[k]![e.date.getUTCMonth()]! + Math.abs(e.amount));
  }
  const entryRow = (key: string, label: string): Row => ({ key, label, cells: kindCells[key]!, total: sum(kindCells[key]!.slice(0, upto)) });
  const otherIn = [entryRow("DEPOSIT", "Initial deposit / deposits"), entryRow("INTEREST", "Interest"), entryRow("ADJ_IN", "Adjustments (added)")];
  const otherOut = [entryRow("CHARGE", "Bank charges"), entryRow("ADJ_OUT", "Adjustments (taken away)")];

  const col = (groups: { cells: number[] }[], extra: Row[]) => zeros().map((_, m) => r2(groups.reduce((a, g) => a + g.cells[m]!, 0) + extra.reduce((a, r) => a + r.cells[m]!, 0)));
  const incomeCells = col(income, []);
  const inCells = col(income, otherIn);
  const spendCells = col(spending, otherOut);

  /* ---------------- balances ---------------- */
  const t = (cells: number[]) => sum(cells.slice(0, upto));
  const openingTotal = r2(openings.general + [...openings.byDept.values()].reduce((a, b) => a + b, 0));
  const monthEnd: number[] = [];
  let run = openingTotal;
  for (let m = 0; m < 12; m++) { run = r2(run + inCells[m]! - spendCells[m]!); monthEnd.push(run); }

  const ids = new Set<string>([...openings.byDept.keys(), ...income.map((g) => g.departmentId), ...spending.map((g) => g.departmentId)]);
  const balances: DeptBalance[] = [...ids].map((id) => {
    const opening = r2(openings.byDept.get(id) ?? 0);
    const inc = income.find((g) => g.departmentId === id)?.total ?? 0;
    const exp = spending.find((g) => g.departmentId === id)?.total ?? 0;
    return { departmentId: id, name: dept.get(id)?.name ?? "Department", opening, income: inc, expenses: exp, balance: r2(opening + inc - exp) };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const accountIn = r2(otherIn.reduce((a, r) => a + r.total, 0));
  const accountOut = r2(otherOut.reduce((a, r) => a + r.total, 0));
  const generalBalance = r2(openings.general + accountIn - accountOut);

  const summary = {
    broughtForward: openingTotal,
    deposits: t(kindCells.DEPOSIT!), interest: t(kindCells.INTEREST!), adjIn: t(kindCells.ADJ_IN!),
    income: t(incomeCells),
    totalIncome: r2(openingTotal + t(inCells)),
    departmentalSpending: t(col(spending, [])),
    charges: t(kindCells.CHARGE!), adjOut: t(kindCells.ADJ_OUT!),
    expenditure: t(spendCells),
    balance: monthEnd[upto - 1] ?? openingTotal,
  };

  return {
    year, upto, months: MONTHS.slice(0, upto),
    openings: { ...openings, total: openingTotal },
    income, spending, otherIn, otherOut, inCells, spendCells, monthEnd,
    balances, generalOpening: openings.general, generalIn: accountIn, generalOut: accountOut, generalBalance,
    summary, entries, departments: departments.filter((d) => d.isActive && !d.ownDeposit),
  };
}

export type AuxiliaryView = Awaited<ReturnType<typeof loadAuxiliary>>;
