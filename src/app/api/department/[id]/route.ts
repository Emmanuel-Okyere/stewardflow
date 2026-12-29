import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { toCsv } from "@/lib/analytics";
import { departmentSummary, reportableDepartments } from "@/lib/department-summary";

/** The My department report as a spreadsheet */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const { id } = await params;
  const dept = (await reportableDepartments(user)).find((d) => d.id === id);
  if (!dept) return new NextResponse("Not found", { status: 404 });
  const now = new Date().getUTCFullYear();
  const y = Number(new URL(req.url).searchParams.get("year"));
  const year = Number.isInteger(y) && y >= 2000 && y <= now ? y : now;
  const v = await departmentSummary(id, year);
  const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? "";
  const rows: (string | number | null)[][] = [
    [dept.name, year], [],
    ["Budget"], ["Allocated", v.budget.allocated], ["Taken", v.budget.taken], ["Waiting for approval", v.budget.waiting], ["Left", v.budget.left], [],
    ...(v.auxiliary ? [[v.auxiliary.name], ["Brought forward", v.auxiliary.opening], ["Income", v.auxiliary.income], ["Expenses", v.auxiliary.expenses], ["Balance", v.auxiliary.balance], []] : []),
    ...(v.lines.length ? [["Approved budget", "Requested", "Approved"], ...v.lines.map((l) => [l.description, l.requested, l.approved]), []] : []),
    ["Date", "Request", "Title", "Raised by", "Paid from", "Account", "Status", "Amount"],
    ...[...v.church.map((r) => ({ ...r, from: "Budget" })), ...v.ownSpend.map((r) => ({ ...r, from: "Department's own money" }))]
      .map((r) => [day(r.date), r.refNo, r.title, r.by, r.from, r.account, r.waiting ? "Waiting" : r.paid ? "Paid" : "Approved", r.amount]),
  ];
  return new NextResponse(toCsv(rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${dept.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${year}.csv"` },
  });
}
