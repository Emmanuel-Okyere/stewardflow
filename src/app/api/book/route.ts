import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { toCsv } from "@/lib/analytics";
import { accountsLabel, deptLabel, plural } from "@/lib/format";
import { BOOK, bookDate, loadBook, parseBook, stage, STAGES, summarize } from "@/lib/finance-book";

/** Expense or income report as a spreadsheet: summary lines, then one row per item */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user?.canFinance) return new NextResponse("Forbidden", { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const kind = sp.view === "income" ? "income" : "expense";
  const f = parseBook(sp, kind);
  const rows = await loadBook(f);
  const s = summarize(rows, f);
  const income = kind === "income";
  const d = (v: Date | null) => (v ? v.toISOString().slice(0, 10) : "");
  const r2 = (n: number) => Math.round(n * 100) / 100;

  const out: (string | number | null)[][] = [
    [BOOK[kind].title, `${f.from} to ${f.to}`, `by ${BOOK[kind].basis[f.basis].toLowerCase()}`],
    [income ? "Recorded" : "Raised", r2(s.amount), plural(s.count, "item")],
    ...s.stages.filter((x) => x.count && STAGES[kind][x.key]).map((x) => [STAGES[kind][x.key], r2(x.amount), plural(x.count, "item")]),
    ...(income ? [["Difference (received minus declared)", r2(s.variance), ""]] : []),
    [],
    [
      "Date", "Ref", "Title", "Type", "Department", income ? "Brought in by" : "Raised by", ...(income ? [] : ["Pay to"]),
      income ? "Declared" : "Amount", "Status", income ? "Received" : "Paid", "Method", "Reference", "Account", income ? "Date received" : "Date paid",
      income ? "Handed in by" : "Received by", "Form no.", "Cert no.", "Attachments",
    ],
    ...rows.map((r) => [
      d(bookDate(r, f.basis)), r.refNo, r.title, r.type.name, deptLabel(r), income ? r.payee ?? r.requester.name : r.requester.name,
      ...(income ? [] : [r.payee ?? r.requester.name]),
      r2(r.amount), STAGES[kind][stage(r, kind)] || r.status, r.settledAt ? r2(r.settleAmount ?? r.amount) : "", r.settleMethod, r.settleRef,
      accountsLabel(r) ?? "", d(r.settleDate), r.settleParty, r.docNo, r.certNo, r._count.attachments,
    ]),
    [],
    ["Total", "", "", "", "", "", ...(income ? [] : [""]), r2(s.amount), "", r2(s.done.amount)],
  ];
  return new NextResponse("﻿" + toCsv(out), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${kind}-report-${f.from}${f.from === f.to ? "" : `-to-${f.to}`}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
