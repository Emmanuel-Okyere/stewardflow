import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { toCsv } from "@/lib/analytics";
import { canViewOfferings, MONTHS } from "@/lib/offerings";
import { loadDeposits } from "@/lib/deposits";

/** A month's deposits, income and payments as a spreadsheet */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || !canViewOfferings(user)) return new NextResponse("Forbidden", { status: 403 });
  const mp = new URL(req.url).searchParams.get("month") ?? "";
  const now = new Date();
  const [y, m] = /^\d{4}-\d{2}$/.test(mp) ? (mp.split("-").map(Number) as [number, number]) : [now.getFullYear(), now.getMonth() + 1];
  const d = await loadDeposits(y, m);
  const head = (first: string) => [first, ...d.dates.map((date, i) => `Week ${i + 1} (${date})`), "Total"];
  const row = (label: string, cells: number[], total: number) => [label, ...cells.map((v) => v || ""), total];
  const out: (string | number)[][] = [
    [`Deposits for ${MONTHS[m - 1]} ${y}`],
    head("Deposit"),
    ...d.deposits.flatMap((x) => [
      row(x.label, x.cells, x.total),
      ...(x.key === "church" && d.district.total ? [row("  District Deposit", d.district.cells, d.district.total)] : []),
    ]),
    row("Total to bank", d.depositCells, d.depositTotal),
    [], ["Auxiliary income"], head("Department"),
    ...d.auxRows.map((r) => row(r.label, r.cells, r.total)),
    ...d.funds.flatMap((f) => [[], [f.name], head(""), row("In", f.income, f.totalIn), row("Out", f.expense, f.totalOut)]),
    [], ["Paid out"], head("Account / for"),
    ...d.expenseGroups.flatMap((g) => [row(`From ${g.account}`, g.cells, g.total), ...g.lines.map((l) => row(`  ${l.label}`, l.cells, l.total))]),
    row("Total paid out", d.expenseCells, d.expenseTotal),
    ...(d.pending.count ? [[], [`${d.pending.count} income record(s) awaiting confirmation, not counted: ${d.pending.total}`]] : []),
  ];
  return new NextResponse("﻿" + toCsv(out), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="deposits-${y}-${String(m).padStart(2, "0")}.csv"`, "Cache-Control": "no-store" },
  });
}
