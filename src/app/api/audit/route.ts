import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { toCsv } from "@/lib/analytics";
import { accountsLabel, deptLabel, money } from "@/lib/format";
import { auditChecks, loadAuditRequests, parseFilters } from "@/lib/audit";

/** The Audit list of requests as a spreadsheet (CSV opens in Excel / Google Sheets), with the checks in the last column */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user?.canAudit) return new NextResponse("Forbidden", { status: 403 });
  const org = await requireOrg();
  const f = parseFilters(Object.fromEntries(new URL(req.url).searchParams));
  const rows = await loadAuditRequests(f);
  const checks = await auditChecks(rows, f, { voucherLimit: org.voucherLimit, sdaThreshold: org.sdaThreshold }, (n) => money(n, org.currency));
  const flags = (id: string) => checks.filter((c) => c.items.some((i) => i.id === id)).map((c) => c.title).join("; ");
  const d = (v: Date | null) => (v ? v.toISOString().slice(0, 10) : "");

  const out: (string | number | null)[][] = [[
    "Ref", "Type", "Money", "Department", "Title", "Raised by", "Pay to / brought in by", "Amount", "Status",
    "Submitted", "Approved", "Form no.", "Cert no.", "Approvals", "Paid / received", "Method", "Reference", "Account", "Date paid / received",
    "Received / handed in by", "Attachments", "Checks",
  ]];
  for (const r of rows) {
    out.push([
      r.refNo, r.type.name, r.type.category === "INCOME" ? "Income" : r.type.category === "EXPENSE" ? "Expense" : "Other",
      deptLabel(r), r.title, r.requester.name, r.payee ?? (r.type.category === "EXPENSE" || r.type.category === "INCOME" ? r.requester.name : ""),
      r.amount, r.status, d(r.submittedAt), d(r.completedAt), r.docNo, r.certNo,
      r.approvals.filter((a) => a.status === "APPROVED").map((a) => `${a.name}: ${a.actedBy?.name ?? ""} ${d(a.actedAt)}`).join(" | "),
      r.settleAmount, r.settleMethod, r.settleRef, accountsLabel(r) ?? "", d(r.settleDate), r.settleParty, r.attachments.length, flags(r.id),
    ]);
  }
  const name = `audit-${f.from}-to-${f.to}.csv`;
  return new NextResponse("﻿" + toCsv(out), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
