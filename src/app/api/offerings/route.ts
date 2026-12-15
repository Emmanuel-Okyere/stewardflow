import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { toCsv } from "@/lib/analytics";
import { canViewOfferings, incomeRows, MONTHS } from "@/lib/offerings";
import { loadDeposits } from "@/lib/deposits";

/** A month's offerings as a spreadsheet, laid out like the monthly count sheet */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || !canViewOfferings(user)) return new NextResponse("Forbidden", { status: 403 });
  const mp = new URL(req.url).searchParams.get("month") ?? "";
  const now = new Date();
  const [y, m] = /^\d{4}-\d{2}$/.test(mp) ? (mp.split("-").map(Number) as [number, number]) : [now.getFullYear(), now.getMonth() + 1];
  const d = await loadDeposits(y, m);
  const s = d.sheet;
  const head = ["Item", "Split (Local/Conference/District %)", ...s.columns.map((c, i) => `Week ${i + 1} (${c.date})`), "Total"];
  const pctOf = (r: (typeof s.rows)[number]) => {
    const e = r.cells.find(Boolean);
    return `${e?.localPct ?? r.item.localPct}/${e?.conferencePct ?? r.item.conferencePct}/${e?.districtPct ?? r.item.districtPct}`;
  };
  const block = (title: string, share: "local" | "conference" | "district") => {
    const { rows } = incomeRows(s, share);
    return [
      [], [title],
      ...rows.map((r) => [r.name, r.id === "others" ? "100% local items" : `${r.pct}%`, ...r.cells.map((v) => v || ""), r.total]),
      ["Total", "", ...s.columns.map((c) => c.shares[share]), s.shares[share]],
    ];
  };
  const out = [
    [`Income for ${MONTHS[m - 1]} ${y}`],
    head,
    ...s.rows.map((r) => [r.item.name, pctOf(r), ...r.cells.map((e) => e?.amount ?? ""), r.total]),
    ["Total", "", ...s.columns.map((c) => c.total), s.total],
    ...block("Conference Income", "conference"),
    ...(s.hasDistrict ? block("District Income", "district") : []),
    ...block("Local Income", "local"),
    ...d.funds.flatMap((f) => [[], [f.name], ["Income", "", ...f.income.map((v) => v || ""), f.totalIn]]),
    ...(d.auxRows.length ? [[], ["Auxiliary income"], ...d.auxRows.map((r) => [r.label, r.department, ...r.cells.map((v) => v || ""), r.total])] : []),
    [], ["Deposits"],
    ...d.deposits.flatMap((x) => [
      [x.label, "", ...x.cells.map((v) => v || ""), x.total],
      ...(x.key === "church" && d.district.total ? [["  District Deposit", "", ...d.district.cells.map((v) => v || ""), d.district.total]] : []),
    ]),
    ["Total to bank", "", ...d.depositCells, d.depositTotal],
    ...d.expenseCategories.filter((c) => c.total > 0).flatMap((c) => [
      [], [c.label],
      ...c.lines.map((l) => [l.label, l.accounts.join(", "), ...l.cells.map((v) => v || ""), l.total]),
      [`Total ${c.short.toLowerCase()}`, "", ...c.cells, c.total],
    ]),
    ...(d.expenseTotal ? [[], ["Total paid out", "", ...d.expenseCells, d.expenseTotal], ...d.expenseAccounts.map((a) => [`  Paid from ${a.name}`, "", ...d.dates.map(() => ""), a.total])] : []),
  ];
  return new NextResponse("﻿" + toCsv(out), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="monthly-sheet-${y}-${String(m).padStart(2, "0")}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
