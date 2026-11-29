import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { toCsv, yearAnalytics } from "@/lib/analytics";
import { lineApproved } from "@/lib/planning";

/** CSV downloads for Analytics (treasurer, auditor and other roles with reports access) */
export async function GET(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const user = await getCurrentUser();
  if (!user?.canViewReports) return new NextResponse("Forbidden", { status: 403 });
  const { kind } = await params;
  const year = Number(new URL(req.url).searchParams.get("year")) || new Date().getFullYear();
  const start = new Date(year, 0, 1);
  const end = new Date(year, 11, 31, 23, 59, 59);
  let rows: (string | number | null)[][] = [];

  if (kind === "requests") {
    const reqs = await db.request.findMany({
      where: { submittedAt: { gte: start, lte: end } },
      include: { type: true, department: true, requester: true },
      orderBy: { submittedAt: "asc" },
    });
    rows = [["Ref", "Type", "Department", "Title", "Raised by", "Amount", "Status", "Submitted", "Completed", "Form no.", "Cert no.", "Paid/received", "Method", "Reference"]];
    for (const r of reqs) rows.push([
      r.refNo, r.type.name, r.department.name, r.title, r.requester.name, r.amount, r.status,
      r.submittedAt?.toISOString().slice(0, 10) ?? "", r.completedAt?.toISOString().slice(0, 10) ?? "",
      r.docNo, r.certNo, r.settleAmount, r.settleMethod, r.settleRef,
    ]);
  } else if (kind === "departments") {
    const a = await yearAnalytics(year);
    rows = [["Department", "Approved budget", "Spent", "Used %", "Income"]];
    for (const r of a.rows) rows.push([r.dept.name, r.budget, r.spent, r.budget ? Math.round((r.spent / r.budget) * 100) : "", r.income]);
  } else if (kind === "budget") {
    const lines = await db.planBudgetLine.findMany({
      where: { plan: { cycle: { year } } },
      include: { plan: { include: { department: true, cycle: true } }, programme: true },
    });
    rows = [["Cycle", "Department", "Plan status", "Programme", "Item", "Category", "Requested", "Decision", "Approved", "Note"]];
    for (const l of lines) rows.push([
      l.plan.cycle.title, l.plan.department.name, l.plan.status, l.programme?.title ?? "General", l.description, l.category,
      l.requested, l.decision, lineApproved(l), l.decisionNote,
    ]);
  } else if (kind === "compliance") {
    const a = await yearAnalytics(year);
    rows = [["Department", ...a.compliance.map((c) => c.title)]];
    for (const d of a.departments) rows.push([d.name, ...a.compliance.map((c) => c.cells[d.id] ?? "MISSING")]);
  } else {
    return new NextResponse("Not found", { status: 404 });
  }

  return new NextResponse(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="stewardflow-${kind}-${year}.csv"`,
    },
  });
}
