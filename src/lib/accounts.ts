import "server-only";
import { db } from "./db";
import { r2, splitAmount } from "./offering-math";
import { MONTHS } from "./offerings";

/**
 * The MAIN account, laid out like the "General Summary" sheet:
 *  - Income: the church's local share of the offerings (systematic: Combined Budget 50%, Loose Offering 50%,
 *    Thanksgiving 50%, Annual Thanksgiving 70%…; departmental & others: offerings kept 100% locally)
 *    plus District's share, which is banked here until it is paid over.
 *  - Expenditure: bank charges and every expense paid from the Main account (administrative, departmental,
 *    and District payments).
 *  - Interest, deposits and adjustments entered by the treasury.
 *  - District: what each month's offerings owe District, and whether a District payment requisition
 *    (an Administration expense marked "pays District for <month>") has been paid. A month is due in the first
 *    week of the next month; after that it is overdue ("District funds @ local").
 */

export const ENTRY_KINDS: Record<string, { label: string; sign: 1 | -1 | 0; hint: string }> = {
  INTEREST: { label: "Interest generated", sign: 1, hint: "Interest the bank paid into the account" },
  DEPOSIT: { label: "Deposit", sign: 1, hint: "e.g. an initial deposit" },
  CHARGE: { label: "Bank charges", sign: -1, hint: "Account or SMS charges" },
  ADJUSTMENT: { label: "Adjustment", sign: 0, hint: "A correction: positive adds, negative takes away" },
};

/** Day of the month by which District must be paid for the previous month */
export const DISTRICT_DUE_DAY = 7;

const zeros = () => Array.from({ length: 12 }, () => 0);
const sum = (xs: number[]) => r2(xs.reduce((a, b) => a + b, 0));
export type Row = { key: string; label: string; note?: string; cells: number[]; total: number; refs?: { id: string; refNo: string; title: string; amount: number; date: string }[] };

/** The account treated as MAIN: one whose name contains "main", else the first account */
export async function mainAccount() {
  const all = await db.paymentAccount.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return all.find((a) => /\bmain\b/i.test(a.name)) ?? all[0] ?? null;
}

const monthStart = (y: number, m0: number) => new Date(Date.UTC(y, m0, 1));
export const monthKey = (d: Date) => d.toISOString().slice(0, 7);
export const monthLabel = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return `${MONTHS[m! - 1]} ${y}`;
};
/** When District for this month must be paid: the 7th of the next month (end of that day) */
export const districtDue = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y!, m!, DISTRICT_DUE_DAY, 23, 59, 59));
};

type Opening = { amount: number; source: "entered" | "carried" | "none"; fromYear?: number; note?: string | null };

/** Balance brought forward into a year: entered for that year, else last year's closing (if last year was set up) */
async function openingFor(accountId: string, year: number, depth = 0): Promise<Opening> {
  const own = await db.accountYear.findUnique({ where: { accountId_year: { accountId, year } } });
  if (own) return { amount: own.broughtForward, source: "entered", note: own.note };
  if (depth > 20) return { amount: 0, source: "none" };
  const earlier = await db.accountYear.findFirst({ where: { accountId, year: { lt: year } }, orderBy: { year: "desc" } });
  if (!earlier) return { amount: 0, source: "none" };
  const prev = await loadAccount(accountId, year - 1, 12, depth + 1);
  return { amount: prev.cashAtEnd, source: "carried", fromYear: year - 1 };
}

export async function loadAccount(accountId: string, year: number, upto: number, depth = 0) {
  const from = monthStart(year, 0);
  const to = monthStart(year, upto); // exclusive: end of the "up to" month
  const yearEnd = monthStart(year + 1, 0);

  const [opening, weeks, expenses, entries, firstYear] = await Promise.all([
    openingFor(accountId, year, depth),
    db.offeringWeek.findMany({
      where: { date: { gte: from, lt: yearEnd } },
      include: { entries: { include: { item: { select: { name: true, sortOrder: true } } } } },
    }),
    db.request.findMany({
      where: { type: { category: "EXPENSE" }, status: "APPROVED", settledAt: { not: null }, settleDate: { gte: from, lt: yearEnd } },
      select: {
        id: true, refNo: true, title: true, amount: true, settleAmount: true, settleDate: true, settleAccountId: true, districtFor: true,
        department: { select: { name: true, spendsForOthers: true, ownDeposit: true } }, forDepartment: { select: { name: true, ownDeposit: true } },
        splits: { select: { accountId: true, amount: true } },
      },
    }),
    db.accountEntry.findMany({ where: { accountId, date: { gte: from, lt: yearEnd } }, orderBy: { date: "asc" } }),
    db.accountYear.findFirst({ where: { accountId }, orderBy: { year: "asc" }, select: { year: true } }),
  ]);
  const isMain = (await mainAccount())?.id === accountId;

  /* ---------------- income from the offerings ---------------- */
  const systematic = new Map<string, Row & { order: number }>();
  const others = new Map<string, Row & { order: number }>();
  const district = new Map<string, Row & { order: number }>();
  const add = (map: Map<string, Row & { order: number }>, key: string, label: string, order: number, m: number, v: number) => {
    if (!v) return;
    const row = map.get(key) ?? { key, label, cells: zeros(), total: 0, order };
    row.cells[m] = r2(row.cells[m]! + v);
    map.set(key, row);
  };
  const districtByMonth = zeros();
  for (const w of weeks) {
    const m = w.date.getUTCMonth();
    for (const e of w.entries) {
      const sh = splitAmount(e.amount, e);
      districtByMonth[m] = r2(districtByMonth[m]! + sh.district);
      if (!isMain) continue;
      const name = e.item.name;
      if (e.localPct >= 100) add(others, name.toLowerCase(), name, e.item.sortOrder, m, sh.local);
      else if (e.localPct > 0) add(systematic, `${name.toLowerCase()}|${e.localPct}`, `${name} ${e.localPct}%`, e.item.sortOrder, m, sh.local);
      if (e.districtPct > 0) add(district, `${name.toLowerCase()}|${e.districtPct}`, `${name} ${e.districtPct}%`, e.item.sortOrder, m, sh.district);
    }
  }
  const finish = (map: Map<string, Row & { order: number }>): Row[] =>
    [...map.values()].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
      .map(({ order: _o, ...r }) => ({ ...r, total: sum(r.cells.slice(0, upto)) }));

  /* ---------------- money paid out of this account ---------------- */
  const admin = new Map<string, Row & { order: number }>();
  const departmental = new Map<string, Row & { order: number }>();
  const districtPaid = new Map<string, Row & { order: number }>();
  const paidForMonth = new Map<string, { amount: number; refs: Row["refs"] }>(); // by District month, any account
  for (const e of expenses) {
    const full = e.settleAmount ?? e.amount;
    const share = e.splits.length
      ? e.splits.filter((s) => s.accountId === accountId).reduce((a, s) => a + s.amount, 0)
      : e.settleAccountId === accountId || (isMain && !e.settleAccountId && !e.department.ownDeposit && !e.forDepartment?.ownDeposit) ? full : 0;
    const date = e.settleDate!.toISOString().slice(0, 10);
    const ref = { id: e.id, refNo: e.refNo, title: e.title, amount: r2(share || full), date };
    if (e.districtFor) {
      const k = monthKey(e.districtFor);
      const p = paidForMonth.get(k) ?? { amount: 0, refs: [] };
      p.amount = r2(p.amount + full);
      p.refs!.push({ ...ref, amount: r2(full) });
      paidForMonth.set(k, p);
    }
    if (!share) continue;
    const m = e.settleDate!.getUTCMonth();
    let map = departmental, label = e.department.name;
    if (e.districtFor) { map = districtPaid; label = `District funds, ${monthLabel(monthKey(e.districtFor))}`; }
    else if (e.department.spendsForOthers) { map = admin; label = e.forDepartment?.name ?? e.title.trim(); }
    const key = label.toLowerCase();
    const row = map.get(key) ?? { key, label, cells: zeros(), total: 0, order: 0, refs: [] };
    row.cells[m] = r2(row.cells[m]! + share);
    row.refs!.push({ ...ref, amount: r2(share) });
    map.set(key, row);
  }
  const byLabel = (map: Map<string, Row & { order: number }>) =>
    [...map.values()].sort((a, b) => a.label.localeCompare(b.label)).map(({ order: _o, ...r }) => ({ ...r, total: sum(r.cells.slice(0, upto)) }));

  /* ---------------- treasury entries: interest, deposits, charges, adjustments ---------------- */
  const kindCells: Record<string, number[]> = { INTEREST: zeros(), DEPOSIT: zeros(), CHARGE: zeros(), ADJ_IN: zeros(), ADJ_OUT: zeros() };
  for (const e of entries) {
    const m = e.date.getUTCMonth();
    const k = e.kind === "ADJUSTMENT" ? (e.amount >= 0 ? "ADJ_IN" : "ADJ_OUT") : e.kind;
    if (!kindCells[k]) continue;
    kindCells[k]![m] = r2(kindCells[k]![m]! + Math.abs(e.amount));
  }
  const entryRow = (key: string, label: string): Row => ({ key, label, cells: kindCells[key]!, total: sum(kindCells[key]!.slice(0, upto)) });

  const sys = finish(systematic), oth = finish(others), dist = finish(district);
  const adm = byLabel(admin), dep = byLabel(departmental), dpay = byLabel(districtPaid);
  const colTotal = (rows: Row[]) => zeros().map((_, m) => sum(rows.map((r) => r.cells[m]!)));
  const income = {
    systematic: { rows: sys, cells: colTotal(sys) },
    others: { rows: oth, cells: colTotal(oth) },
    district: { rows: dist, cells: colTotal(dist) },
  };
  const incomeCells = zeros().map((_, m) => r2(income.systematic.cells[m]! + income.others.cells[m]! + income.district.cells[m]!));
  const otherIn = [entryRow("INTEREST", "Interest generated"), entryRow("DEPOSIT", "Deposits"), entryRow("ADJ_IN", "Adjustments (added)")];
  const spend = {
    charges: entryRow("CHARGE", "Account charges"),
    admin: { rows: adm, cells: colTotal(adm) },
    departmental: { rows: dep, cells: colTotal(dep) },
    district: { rows: dpay, cells: colTotal(dpay) },
    adjustments: entryRow("ADJ_OUT", "Adjustments (taken away)"),
  };
  const spendCells = zeros().map((_, m) => r2(spend.charges.cells[m]! + spend.admin.cells[m]! + spend.departmental.cells[m]! + spend.district.cells[m]! + spend.adjustments.cells[m]!));
  const inCells = zeros().map((_, m) => r2(incomeCells[m]! + otherIn.reduce((a, r) => a + r.cells[m]!, 0)));

  // money in the bank at the end of each month
  const balances: number[] = [];
  let run = opening.amount;
  for (let m = 0; m < 12; m++) { run = r2(run + inCells[m]! - spendCells[m]!); balances.push(run); }

  /* ---------------- District: owed, paid, due ---------------- */
  // every month from the first set-up year up to the end of the period (a past year's unpaid months stay visible)
  const startYear = Math.min(firstYear?.year ?? year, year);
  const olderWeeks = startYear < year
    ? await db.offeringWeek.findMany({ where: { date: { gte: monthStart(startYear, 0), lt: from } }, include: { entries: true } })
    : [];
  const olderPaid = startYear < year
    ? await db.request.findMany({
        where: { type: { category: "EXPENSE" }, status: "APPROVED", settledAt: { not: null }, districtFor: { gte: monthStart(startYear, 0), lt: from } },
        select: { id: true, refNo: true, title: true, amount: true, settleAmount: true, settleDate: true, districtFor: true },
      })
    : [];
  const accrued = new Map<string, number>();
  for (const w of olderWeeks) {
    const k = monthKey(w.date);
    accrued.set(k, r2((accrued.get(k) ?? 0) + w.entries.reduce((a, e) => a + splitAmount(e.amount, e).district, 0)));
  }
  districtByMonth.forEach((v, m) => { if (v) accrued.set(monthKey(monthStart(year, m)), v); });
  for (const p of olderPaid) {
    const k = monthKey(p.districtFor!);
    const x = paidForMonth.get(k) ?? { amount: 0, refs: [] };
    x.amount = r2(x.amount + (p.settleAmount ?? p.amount));
    x.refs!.push({ id: p.id, refNo: p.refNo, title: p.title, amount: r2(p.settleAmount ?? p.amount), date: p.settleDate!.toISOString().slice(0, 10) });
    paidForMonth.set(k, x);
  }
  const raised = await db.request.findMany({
    where: { type: { category: "EXPENSE" }, districtFor: { not: null }, OR: [{ status: { in: ["PENDING", "RETURNED", "DRAFT"] } }, { status: "APPROVED", settledAt: null }] },
    select: { id: true, refNo: true, status: true, amount: true, districtFor: true },
  });

  const periodEnd = to;
  const asOf = new Date(Math.min(Date.now(), periodEnd.getTime() - 1));
  const months: {
    key: string; label: string; owed: number; paid: number; balance: number; due: string;
    state: "PAID" | "OVERDUE" | "DUE" | "NOT_YET" | "NONE"; daysLate: number;
    payments: Row["refs"]; raised: { id: string; refNo: string; status: string; amount: number }[];
  }[] = [];
  const keys = [...new Set([...accrued.keys(), ...paidForMonth.keys()])].filter((k) => k < monthKey(periodEnd)).sort();
  for (const k of keys) {
    const owed = accrued.get(k) ?? 0;
    const paid = paidForMonth.get(k)?.amount ?? 0;
    const balance = r2(Math.max(0, owed - paid));
    const due = districtDue(k);
    const monthOver = monthStart(Number(k.slice(0, 4)), Number(k.slice(5)) ) <= asOf;
    const state = owed <= 0 ? "NONE" : balance <= 0.004 ? "PAID" : asOf > due ? "OVERDUE" : monthOver ? "DUE" : "NOT_YET";
    months.push({
      key: k, label: monthLabel(k), owed, paid, balance, due: due.toISOString().slice(0, 10), state,
      daysLate: state === "OVERDUE" ? Math.floor((asOf.getTime() - due.getTime()) / 86_400_000) + 1 : 0,
      payments: paidForMonth.get(k)?.refs ?? [],
      raised: raised.filter((r) => monthKey(r.districtFor!) === k).map((r) => ({ id: r.id, refNo: r.refNo, status: r.status, amount: r.amount })),
    });
  }
  const atLocal = r2(months.filter((m) => m.state === "OVERDUE").reduce((a, m) => a + m.balance, 0));
  const toBePaid = r2(months.filter((m) => m.state === "DUE" || m.state === "NOT_YET").reduce((a, m) => a + m.balance, 0));

  /* ---------------- the account summary for the period ---------------- */
  const t = (cells: number[]) => sum(cells.slice(0, upto));
  const interest = t(kindCells.INTEREST!), deposits = t(kindCells.DEPOSIT!), adjIn = t(kindCells.ADJ_IN!);
  const incomeTotal = t(incomeCells);
  const totalIncome = r2(opening.amount + deposits + interest + adjIn + incomeTotal);
  const expenditure = t(spendCells);
  const accountBalance = r2(totalIncome - expenditure - atLocal);
  const localBalance = r2(accountBalance - toBePaid);

  return {
    year, upto, opening, isMain,
    months: MONTHS.slice(0, upto),
    income, incomeCells, otherIn, spend, spendCells, inCells, balances,
    district: { months, atLocal, toBePaid, accruedCells: districtByMonth },
    summary: {
      broughtForward: opening.amount, deposits, interest, adjIn,
      systematic: t(income.systematic.cells), others: t(income.others.cells), district: t(income.district.cells),
      income: incomeTotal, totalIncome,
      charges: t(spend.charges.cells), admin: t(spend.admin.cells), departmental: t(spend.departmental.cells),
      districtPaid: t(spend.district.cells), adjOut: t(spend.adjustments.cells), expenditure,
      atLocal, accountBalance, toBePaid, localBalance,
    },
    /** what should be in the bank at the end of the period (before setting District's money aside) */
    cashAtEnd: balances[upto - 1] ?? opening.amount,
    entries,
  };
}

export type AccountView = Awaited<ReturnType<typeof loadAccount>>;

/** District months that need attention today (for reminders and the dashboard) */
export async function districtStatus(now = new Date()) {
  const main = await mainAccount();
  if (!main) return null;
  const year = now.getUTCFullYear();
  const v = await loadAccount(main.id, year, now.getUTCMonth() + 1);
  const overdue = v.district.months.filter((m) => m.state === "OVERDUE");
  const due = v.district.months.filter((m) => m.state === "DUE");
  return { overdue, due, atLocal: v.district.atLocal, toBePaid: v.district.toBePaid };
}
