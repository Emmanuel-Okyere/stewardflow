import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { toCsv } from "@/lib/analytics";
import { canViewOfferings, incomeRows, loadMonth, MONTHS } from "@/lib/offerings";

/** A month's offerings as a spreadsheet, laid out like the monthly count sheet */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || !canViewOfferings(user)) return new NextResponse("Forbidden", { status: 403 });
  const mp = new URL(req.url).searchParams.get("month") ?? "";
  const now = new Date();
  const [y, m] = /^\d{4}-\d{2}$/.test(mp) ? (mp.split("-").map(Number) as [number, number]) : [now.getFullYear(), now.getMonth() + 1];
  const s = await loadMonth(y, m);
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
  ];
  return new NextResponse("﻿" + toCsv(out), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="offerings-${y}-${String(m).padStart(2, "0")}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
