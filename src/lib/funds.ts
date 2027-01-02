import "server-only";
import { db } from "./db";
import { r2 } from "./offering-math";
import { MONTHS } from "./offerings";
import { mainAccount, type Row } from "./accounts";
import { auxiliaryAccount } from "./auxiliary";
import { accountIsFor } from "./account-names";

/**
 * Funds banked separately (WELFARE and SSF sheets): one account each, income and expenditure by month,
 * and the account summary (brought forward, initial deposit, interest, income, bank charges, expenditure).
 *  - Income: the fund department's confirmed income records, or anything the treasurer recorded into this account.
 *  - Expenditure: payments from this account (its share of a split), or with no account recorded, spending by or
 *    for the fund's department.
 *  - SSF keeps a second part, "Needy": income and expenses whose title mentions Needy, with its own balance.
 *    Interest, deposits and charges belong to the main part.
 */

const zeros = () => Array.from({ length: 12 }, () => 0);
const sum = (xs: number[]) => r2(xs.reduce((a, b) => a + b, 0));

export type FundAccount = { id: string; name: string; details: string | null; departmentId: string | null; departmentName: string; parts: string[] };

/**
 * Every account besides Main and Auxiliary. Those of a department banked separately (Welfare account ↔ Welfare,
 * SSF account ↔ SSF) also take its records that name no account; any other (Heritage Fund…) has departmentId null
 * and holds only what was recorded into or paid from it.
 */
export async function fundAccounts(): Promise<FundAccount[]> {
  const [accounts, depts, main, aux] = await Promise.all([
    db.paymentAccount.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    db.department.findMany({ where: { ownDeposit: true }, select: { id: true, name: true, code: true } }),
    mainAccount(),
    auxiliaryAccount(),
  ]);
  const out: FundAccount[] = [];
  for (const a of accounts) {
    if (a.id === main?.id || a.id === aux?.id) continue;
    const d = depts.find((x) => accountIsFor(a.name, x) && !out.some((o) => o.departmentId === x.id));
    if (!d) {
      out.push({ id: a.id, name: a.name, details: a.details, departmentId: null, departmentName: a.name, parts: [a.name] });
      continue;
    }
    const isSsf = d.code?.toUpperCase() === "SSF" || /saints support/i.test(d.name);
    out.push({ id: a.id, name: a.name, details: a.details, departmentId: d.id, departmentName: d.name, parts: isSsf ? [d.code || "SSF", "Needy"] : [d.name] });
  }
  return out;
}

const partOf = (parts: string[], title: string) => (parts.length > 1 && /needy/i.test(title) ? parts[1]! : parts[0]!);

type Openings = { byPart: Record<string, number>; source: "entered" | "carried" | "none"; fromYear?: number; note?: string | null };

async function openingsFor(fund: FundAccount, year: number, depth: number): Promise<Openings> {
  const own = await db.accountYear.findUnique({ where: { accountId_year: { accountId: fund.id, year } } });
  if (own) {
    const extra = (own.parts ?? {}) as Record<string, number>;
    const byPart: Record<string, number> = { [fund.parts[0]!]: own.broughtForward };
    for (const p of fund.parts.slice(1)) byPart[p] = Number(extra[p] ?? 0);
    return { byPart, source: "entered", note: own.note };
  }
  if (depth > 20) return { byPart: {}, source: "none" };
  const earlier = await db.accountYear.findFirst({ where: { accountId: fund.id, year: { lt: year } }, select: { year: true } });
  if (!earlier) return { byPart: {}, source: "none" };
  const prev = await loadFund(fund, year - 1, 12, depth + 1);
  return { byPart: Object.fromEntries(prev.parts.map((p) => [p.name, p.balance])), source: "carried", fromYear: year - 1 };
}

export async function loadFund(fund: FundAccount, year: number, upto: number, depth = 0) {
  const from = new Date(Date.UTC(year, 0, 1));
  const yearEnd = new Date(Date.UTC(year + 1, 0, 1));
  const accountId = fund.id;

  const [openings, incomes, expenses, entries] = await Promise.all([
    openingsFor(fund, year, depth),
    db.request.findMany({
      where: {
        type: { category: "INCOME" }, status: "APPROVED", settledAt: { not: null },
        OR: [
          { neededBy: { gte: from, lt: yearEnd } },
          { neededBy: null, settleDate: { gte: from, lt: yearEnd } },
          { neededBy: null, settleDate: null, submittedAt: { gte: from, lt: yearEnd } },
        ],
      },
      select: { id: true, refNo: true, title: true, amount: true, settleAmount: true, settleDate: true, neededBy: true, submittedAt: true, departmentId: true, settleAccountId: true, splits: { select: { accountId: true, amount: true } } },
    }),
    db.request.findMany({
      where: { type: { category: "EXPENSE" }, status: "APPROVED", settledAt: { not: null }, settleDate: { gte: from, lt: yearEnd } },
      select: { id: true, refNo: true, title: true, amount: true, settleAmount: true, settleDate: true, settleAccountId: true, departmentId: true, forDepartmentId: true, splits: { select: { accountId: true, amount: true } } },
    }),
    db.accountEntry.findMany({ where: { accountId, date: { gte: from, lt: yearEnd } }, orderBy: { date: "asc" } }),
  ]);

  // per part: rows by title
  type Side = Map<string, Map<string, Row>>;
  const newSide = (): Side => new Map(fund.parts.map((p) => [p, new Map<string, Row>()]));
  const incomeSide = newSide(), spendSide = newSide();
  const put = (side: Side, title: string, m: number, v: number, ref: NonNullable<Row["refs"]>[number]) => {
    const part = partOf(fund.parts, title);
    const t = title.trim().replace(/\s+/g, " ");
    const k = t.toLowerCase();
    const rows = side.get(part)!;
    const row = rows.get(k) ?? { key: `${part}-${k}`, label: t, cells: zeros(), total: 0, refs: [] };
    row.cells[m] = r2(row.cells[m]! + v);
    row.refs!.push(ref);
    rows.set(k, row);
  };

  for (const r of incomes) {
    const full = r.settleAmount ?? r.amount;
    const share = r.splits.length
      ? r.splits.filter((s) => s.accountId === accountId).reduce((a, s) => a + s.amount, 0)
      : r.settleAccountId ? (r.settleAccountId === accountId ? full : 0) : r.departmentId === fund.departmentId ? full : 0;
    if (!share) continue;
    const day = r.neededBy ?? r.settleDate ?? r.submittedAt ?? from;
    put(incomeSide, r.title, day.getUTCMonth(), share, { id: r.id, refNo: r.refNo, title: r.title, amount: r2(share), date: day.toISOString().slice(0, 10) });
  }
  for (const e of expenses) {
    const full = e.settleAmount ?? e.amount;
    const share = e.splits.length
      ? e.splits.filter((s) => s.accountId === accountId).reduce((a, s) => a + s.amount, 0)
      : e.settleAccountId ? (e.settleAccountId === accountId ? full : 0) : fund.departmentId && (e.departmentId === fund.departmentId || e.forDepartmentId === fund.departmentId) ? full : 0;
    if (!share) continue;
    put(spendSide, e.title, e.settleDate!.getUTCMonth(), share, { id: e.id, refNo: e.refNo, title: e.title, amount: r2(share), date: e.settleDate!.toISOString().slice(0, 10) });
  }

  const finish = (side: Side) =>
    fund.parts.map((p) => {
      const rows = [...side.get(p)!.values()].map((r) => ({ ...r, total: sum(r.cells.slice(0, upto)) })).sort((a, b) => a.label.localeCompare(b.label));
      const cells = zeros().map((_, m) => sum(rows.map((r) => r.cells[m]!)));
      return { key: p, label: p, rows, cells, total: sum(cells.slice(0, upto)) };
    });
  const income = finish(incomeSide);
  const spending = finish(spendSide);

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
  const inCells = col(income, otherIn);
  const spendCells = col(spending, otherOut);

  const t = (c: number[]) => sum(c.slice(0, upto));
  const opening = r2(Object.values(openings.byPart).reduce((a, b) => a + b, 0));
  const monthEnd: number[] = [];
  let run = opening;
  for (let m = 0; m < 12; m++) { run = r2(run + inCells[m]! - spendCells[m]!); monthEnd.push(run); }

  // each part's own position; interest, deposits and charges sit with the first part
  const accIn = sum(otherIn.map((r) => r.total)), accOut = sum(otherOut.map((r) => r.total));
  const parts = fund.parts.map((p, i) => {
    const o = r2(openings.byPart[p] ?? 0);
    const inc = income[i]!.total, exp = spending[i]!.total;
    const extraIn = i === 0 ? accIn : 0, extraOut = i === 0 ? accOut : 0;
    return { name: p, opening: o, income: inc, otherIn: extraIn, expenses: exp, otherOut: extraOut, balance: r2(o + inc + extraIn - exp - extraOut) };
  });

  const summary = {
    broughtForward: opening,
    deposits: t(kindCells.DEPOSIT!), interest: t(kindCells.INTEREST!), adjIn: t(kindCells.ADJ_IN!),
    income: t(col(income, [])),
    totalIncome: r2(opening + t(inCells)),
    charges: t(kindCells.CHARGE!), adjOut: t(kindCells.ADJ_OUT!),
    spending: t(col(spending, [])),
    expenditure: t(spendCells),
    balance: monthEnd[upto - 1] ?? opening,
  };

  return { year, upto, months: MONTHS.slice(0, upto), openings: { ...openings, total: opening }, income, spending, otherIn, otherOut, inCells, spendCells, monthEnd, parts, summary, entries };
}

export type FundView = Awaited<ReturnType<typeof loadFund>>;

/** The tab/URL key for a fund account: "Welfare account" → "welfare", "SSF account" → "ssf" */
export const fundKey = (f: { name: string }) => f.name.toLowerCase().replace(/\baccount\b/g, "").trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "fund";
