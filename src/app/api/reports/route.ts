import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { toCsv } from "@/lib/analytics";
import { DIMENSIONS, MEASURES, parseReport, runReport } from "@/lib/reports";

/** Any report from the Reports page as a spreadsheet (CSV opens in Excel / Google Sheets) */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user?.canViewReports) return new NextResponse("Forbidden", { status: 403 });
  const p = parseReport(Object.fromEntries(new URL(req.url).searchParams));
  const r = await runReport(p);
  const round = (n: number) => Math.round(n * 100) / 100;
  const out: (string | number)[][] = [
    [`${MEASURES[p.measure].label} by ${DIMENSIONS[p.by].toLowerCase()}${p.split ? ` and ${DIMENSIONS[p.split].toLowerCase()}` : ""}`, `${p.from} to ${p.to}`],
    [],
    [DIMENSIONS[p.by], ...(r.split ? r.cols : []), "Total", "Items"],
    ...r.rows.map((x) => [x.label, ...(r.split ? x.cells.map(round) : []), round(x.total), x.count]),
    ["Total", ...(r.split ? r.colTotals.map(round) : []), round(r.grand), r.requests],
  ];
  const name = `report-${p.measure}-by-${p.by}${p.split ? `-and-${p.split}` : ""}-${p.from}-to-${p.to}.csv`;
  return new NextResponse("﻿" + toCsv(out), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
