import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { toCsv } from "@/lib/analytics";
import { canViewOfferings, MONTHS } from "@/lib/offerings";
import { loadAccount, mainAccount, type Row } from "@/lib/accounts";
import { auxiliaryAccount, loadAuxiliary } from "@/lib/auxiliary";
import { fundAccounts, fundKey, loadFund } from "@/lib/funds";

/** The Main account's general summary as a spreadsheet, laid out like the JAN-DEC sheet */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || !canViewOfferings(user)) return new NextResponse("Forbidden", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const now = new Date();
  const year = Number(sp.get("year")) || now.getFullYear();
  const upto = Math.min(Math.max(Number(sp.get("upto")) || 12, 1), 12);
  const cells = (c: number[]) => c.slice(0, upto).map((x) => x || "");
  const tot = (c: number[]) => Math.round(c.slice(0, upto).reduce((a, b) => a + b, 0) * 100) / 100;
  const block = (title: string, rows: Row[], c: number[]) => [
    [], [title.toUpperCase()], ["Particulars", ...MONTHS.slice(0, upto), "Total"],
    ...rows.map((r) => [r.label, ...cells(r.cells), r.total]),
    ["TOTAL", ...c.slice(0, upto), tot(c)],
  ];
  const csv = (rows: (string | number)[][], name: string) => new NextResponse("\uFEFF" + toCsv(rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}-${year}-to-${String(upto).padStart(2, "0")}.csv"` },
  });

  if (sp.get("account") === "auxiliary") {
    const aux = await auxiliaryAccount();
    if (!aux) return new NextResponse("No auxiliary account", { status: 404 });
    const a = await loadAuxiliary(aux.id, year, upto);
    const x = a.summary;
    // income and expenses: each department, then its lines
    const deptBlock = (title: string, groups: typeof a.income, extra: Row[], c: number[]) => [
      [], [title.toUpperCase()], ["Department / particulars", ...MONTHS.slice(0, upto), "Total"],
      ...groups.flatMap((g) => [[g.label, ...cells(g.cells), g.total], ...g.rows.map((r) => [`   ${r.label}`, ...cells(r.cells), r.total])]),
      ...extra.filter((r) => r.total).map((r) => [r.label, ...cells(r.cells), r.total]),
      ["TOTAL", ...c.slice(0, upto), tot(c)],
    ];
    return csv([
      [`${aux.name}: income and expenditure, January – ${MONTHS[upto - 1]} ${year}`],
      ...deptBlock("Income for the period", a.income, a.otherIn, a.inCells),
      ...deptBlock("Expenditure", a.spending, a.otherOut, a.spendCells),
      [], ["Balance at month end", ...a.monthEnd.slice(0, upto), x.balance],
      [], ["DEPARTMENTAL BALANCES"], ["Department", "BBF", "Income", "Expenses", "Balance"],
      ...a.balances.map((b) => [b.name, b.opening, b.income, b.expenses, b.balance]),
      ...(a.generalOpening || a.generalIn || a.generalOut ? [["Account (interest, deposits, charges)", a.generalOpening, a.generalIn, a.generalOut, a.generalBalance]] : []),
      ["TOTAL", x.broughtForward, x.income + a.generalIn, x.expenditure, x.balance],
      [], ["ACCOUNT SUMMARY FOR THE PERIOD"],
      [`BBF @ Dec. 31, ${year - 1}`, x.broughtForward], ...(x.deposits ? [["Initial deposit", x.deposits]] : []),
      ["Interest", x.interest], ["Income for the period", x.income], ...(x.adjIn ? [["Adjustments", x.adjIn]] : []),
      ["Total income", x.totalIncome], ["Expenditure", x.expenditure], ["Bal. at end of period", x.balance],
    ], "auxiliary-account");
  }

  const fund = (await fundAccounts()).find((f) => fundKey(f) === sp.get("account"));
  if (fund) {
    const f = await loadFund(fund, year, upto);
    const x = f.summary;
    const split = fund.parts.length > 1;
    return csv([
      [`${fund.name}: income and expenses, January – ${MONTHS[upto - 1]} ${year}`],
      [], ["Month", ...fund.parts.flatMap((p) => split ? [`${p} income`, `${p} expenditure`] : ["Income", "Expenditure"])],
      ...MONTHS.slice(0, upto).map((m, i) => [m, ...fund.parts.flatMap((_, k) => [f.income[k]!.cells[i] || "", f.spending[k]!.cells[i] || ""])]),
      ["TOTAL", ...fund.parts.flatMap((_, k) => [f.income[k]!.total, f.spending[k]!.total])],
      ...block("Income lines", f.income.flatMap((g) => g.rows.map((r) => ({ ...r, label: split ? `${g.label}: ${r.label}` : r.label }))), f.income.reduce((c, g) => c.map((v, i) => v + g.cells[i]!), Array(12).fill(0))),
      ...block("Expenditure lines", f.spending.flatMap((g) => g.rows.map((r) => ({ ...r, label: split ? `${g.label}: ${r.label}` : r.label }))), f.spending.reduce((c, g) => c.map((v, i) => v + g.cells[i]!), Array(12).fill(0))),
      [], ["ACCT. SUMMARY FOR THE PERIOD", ...(split ? fund.parts : ["Total"])],
      [`BBF from Dec. ${year - 1}`, ...f.parts.map((p) => p.opening)],
      ...(x.deposits ? [["Initial deposit", x.deposits]] : []),
      ["Interest", x.interest],
      ["Income", ...f.parts.map((p) => p.income)],
      ["Total income", ...f.parts.map((p) => Math.round((p.opening + p.income + p.otherIn) * 100) / 100)],
      ["Bank charges", x.charges],
      ["Expenditure", ...f.parts.map((p) => p.expenses)],
      ["Bal. at end of period", ...f.parts.map((p) => p.balance)],
      ...(split ? [["At bank", x.balance]] : []),
    ], `${fundKey(fund)}-account`);
  }

  const main = await mainAccount();
  if (!main) return new NextResponse("No accounts", { status: 404 });
  const v = await loadAccount(main.id, year, upto);
  const s = v.summary;
  const out: (string | number)[][] = [
    [`${main.name}: general summary, January – ${MONTHS[upto - 1]} ${year}`],
    ...block("Systematic (local share)", v.income.systematic.rows, v.income.systematic.cells),
    ...block("Departmental & others", v.income.others.rows, v.income.others.cells),
    ...block("District funds", v.income.district.rows, v.income.district.cells),
    ...block("Conference funds", v.income.conference.rows, v.income.conference.cells),
    ...block("Administrative expenses", v.spend.admin.rows, v.spend.admin.cells),
    ...block("Departmental expenses", v.spend.departmental.rows, v.spend.departmental.cells),
    ...block("Paid to District", v.spend.district.rows, v.spend.district.cells),
    ...block("Paid to Conference", v.spend.conference.rows, v.spend.conference.cells),
    [], ["Balance at month end", ...v.balances.slice(0, upto), v.cashAtEnd],
    [], ["INCOME SUMMARY"],
    ["Systematic", s.systematic], ["Departmental & others", s.others], ["Total (local)", s.systematic + s.others],
    ...v.bodies.map((b) => [`${b.name} funds`, b.income]), ["Total income for period", s.income],
    [], ["EXPENDITURE SUMMARY"],
    ["Account charges", s.charges], ["Local expenses", s.admin + s.departmental], ...v.bodies.map((b) => [`Paid to ${b.name}`, b.paidOut]),
    ...(s.adjOut ? [["Adjustments", s.adjOut]] : []), ["Total", s.expenditure],
    [], ["ACCOUNT SUMMARY FOR THE PERIOD"],
    [`BBF from Dec. ${year - 1}`, s.broughtForward], ...v.bodies.filter((b) => b.opening > 0).map((b) => [`of which ${b.name}`, b.opening]), ...(s.deposits ? [["Deposits", s.deposits]] : []),
    ["Interest", s.interest], ["Income", s.income], ...(s.adjIn ? [["Adjustments", s.adjIn]] : []),
    ["Total income", s.totalIncome], ["Expenditure", s.expenditure], ...v.bodies.map((b) => [`${b.name} funds @ local`, b.atLocal]),
    ["Total account balance", s.accountBalance], ...v.bodies.map((b) => [`${b.name} funds to be paid`, b.toBePaid]), ["Total local balance", s.localBalance],
    ...v.bodies.flatMap((b) => [
      [], [`${b.name.toUpperCase()}, MONTH BY MONTH`], ["Month", "Owed", "Paid", "Left", "Due by", "Status", "Payments"],
      ...b.months.map((m) => [m.label, m.owed, m.paid, m.balance, m.due, m.state.replace("_", " ").toLowerCase(), m.payments.map((p) => p.refNo).join(" ")]),
    ]),
  ];
  return csv(out, "main-account");
}
