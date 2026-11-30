import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { fileUrl } from "@/lib/storage";
import { date, money, plural } from "@/lib/format";
import { requestDocs } from "@/lib/documents";
import { auditChecks, auditTotals, basisDate, BASIS_LABEL, loadAuditRequests, parseFilters, STATUS_OPTIONS } from "@/lib/audit";
import { db } from "@/lib/db";
import { PrintButton } from "@/components/PrintButton";
import { SummarySheet } from "@/components/forms/SummarySheet";
import { PaperForm } from "@/components/forms/PaperForms";

export const metadata = { title: "Audit pack" };

const STATUS_TEXT: Record<string, string> = { APPROVED: "Approved", PENDING: "In review", RETURNED: "Returned", REJECTED: "Declined", CANCELLED: "Cancelled", DRAFT: "Draft" };

export default async function AuditPack({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  if (!user.canAudit) redirect("/dashboard");
  const org = await requireOrg();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const f = parseFilters(Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, one(v)])));
  const partsRaw = sp.parts;
  const parts = new Set(Array.isArray(partsRaw) ? partsRaw : partsRaw ? [partsRaw] : ["register", "summary", "forms"]);
  const fmt = (n: number) => money(n, org.currency);
  const t = { voucherLimit: org.voucherLimit, sdaThreshold: org.sdaThreshold };

  const all = await loadAuditRequests(f);
  const checks = await auditChecks(all, f, t, fmt);
  const flaggedIds = new Set(checks.flatMap((c) => c.items.map((i) => i.id)).filter(Boolean) as string[]);
  const rows = parts.has("flagged") ? all.filter((r) => flaggedIds.has(r.id)) : all;
  const totals = auditTotals(rows);
  const [typeName, deptName, accountName] = await Promise.all([
    f.type ? db.requestType.findUnique({ where: { key: f.type }, select: { name: true } }) : null,
    f.dept ? db.department.findUnique({ where: { id: f.dept }, select: { name: true } }) : null,
    f.account ? db.paymentAccount.findUnique({ where: { id: f.account }, select: { name: true } }) : null,
  ]);
  const formOrg = { name: org.name, letterhead: org.letterhead, logoKey: org.logoKey, currency: org.currency };
  const scope = [
    `${BASIS_LABEL[f.basis]}: ${date(f.from)} to ${date(f.to)}`,
    STATUS_OPTIONS.find(([v]) => v === f.status)?.[1],
    f.kind === "EXPENSE" ? "Expenses only" : f.kind === "INCOME" ? "Income only" : "Expenses and income",
    typeName?.name, deptName?.name, accountName ? `Account: ${accountName.name}` : null,
    parts.has("flagged") ? "Only requests flagged by the checks" : null,
  ].filter(Boolean);
  const flagged = checks.filter((c) => c.items.length);

  return (
    <div className="min-h-dvh bg-canvas py-6 print:bg-white print:py-0">
      <style>{`
        @page { size: A4; margin: 12mm 10mm 14mm; @bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 8pt; color: #64748b; } @bottom-left { content: "${org.name.replace(/"/g, "")} · Audit pack ${date(f.from)} – ${date(f.to)}"; font-size: 8pt; color: #64748b; } }
        @media print { .sheet { break-before: page; box-shadow: none !important; margin: 0 !important; } .sheet.cover { break-before: auto; } .sheet .paper-sheet { padding: 0 !important; } thead { display: table-header-group; } tr { break-inside: avoid; } }
      `}</style>

      <div className="no-print mx-auto mb-5 flex max-w-[210mm] flex-wrap items-center gap-3 px-4">
        <a href={`/audit?${new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString()}`} className="text-sm font-semibold text-brand-600">← Back to Audit</a>
        <p className="flex-1 text-sm text-muted">{plural(rows.length, "request")} · check the page count in the print preview</p>
        <PrintButton />
      </div>

      {/* Cover */}
      <section className="sheet cover mx-auto mb-6 max-w-[210mm] bg-white p-8 shadow-xl print:p-0">
        <header className="flex items-center gap-4 border-b-2 border-ink pb-4">
          {org.logoKey && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl(org.logoKey)!} alt="" className="h-14 w-14 object-contain" />
          )}
          <div className="flex-1">
            <p className="whitespace-pre-line text-[11px] font-bold uppercase leading-tight tracking-wide text-muted">{org.letterhead || org.name}</p>
            <h1 className="mt-1 text-2xl font-extrabold text-ink">Audit pack</h1>
          </div>
          <div className="text-right text-xs text-muted">
            <p>Prepared {date(new Date(), true)}</p>
            <p>by {user.name}</p>
          </div>
        </header>

        <ul className="mt-4 space-y-0.5 text-sm">{scope.map((s) => <li key={s as string}>• {s}</li>)}</ul>

        <div className="mt-5 grid grid-cols-4 gap-2 text-center">
          {[
            ["Requests", String(totals.count)],
            ["Approved spending", fmt(totals.approvedExpense)],
            ["Paid out", fmt(totals.paid)],
            ["Income received", fmt(totals.income)],
          ].map(([l, v]) => (
            <div key={l} className="rounded-lg border border-line p-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted">{l}</p>
              <p className="mt-1 text-base font-extrabold">{v}</p>
            </div>
          ))}
        </div>

        <div className="mt-5 grid grid-cols-2 gap-5 text-xs">
          <Breakdown title="By department" rows={totals.byDepartment.map(([k, g]) => [k, g.count, g.expense, g.income])} fmt={fmt} />
          <div className="space-y-5">
            <Breakdown title="By type" rows={totals.byType.map(([k, g]) => [k, g.count, g.expense, g.income])} fmt={fmt} />
            {totals.byAccount.length > 0 && (
              <table className="w-full">
                <caption className="mb-1 text-left text-[11px] font-bold uppercase tracking-wider text-muted">By account</caption>
                <thead><tr className="text-left text-[10px] text-muted"><th className="font-semibold">Account</th><th className="text-right font-semibold">Paid out</th><th className="text-right font-semibold">Received</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {totals.byAccount.map(([n, a]) => <tr key={n}><td className="py-1">{n}</td><td className="py-1 text-right">{a.out ? fmt(a.out) : "—"}</td><td className="py-1 text-right">{a.in ? fmt(a.in) : "—"}</td></tr>)}
                </tbody>
              </table>
            )}
            {totals.byMethod.length > 0 && (
              <table className="w-full">
                <caption className="mb-1 text-left text-[11px] font-bold uppercase tracking-wider text-muted">By payment method</caption>
                <tbody className="divide-y divide-line">
                  {totals.byMethod.map(([m, v]) => <tr key={m}><td className="py-1">{m}</td><td className="py-1 text-right font-semibold">{fmt(v)}</td></tr>)}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <h2 className="mt-6 border-b border-line pb-1 text-sm font-bold uppercase tracking-wider">Checks</h2>
        {flagged.length === 0 ? (
          <p className="mt-2 text-sm">All {checks.length} checks passed for this period.</p>
        ) : (
          <div className="mt-2 space-y-3 text-xs">
            {flagged.map((c) => (
              <div key={c.key}>
                <p className="font-bold">{c.level === "high" ? "▲ " : c.level === "medium" ? "● " : "○ "}{c.title} ({c.items.length})</p>
                <p className="text-muted">{c.why}</p>
                <p className="mt-0.5">{c.items.slice(0, 40).map((i) => `${i.ref} (${i.note})`).join("; ")}{c.items.length > 40 ? `; and ${c.items.length - 40} more` : ""}</p>
              </div>
            ))}
            <p className="text-muted">{checks.length - flagged.length} other checks passed.</p>
          </div>
        )}

        <div className="mt-10 grid grid-cols-2 gap-10 text-xs">
          {["Reviewed by (Auditor)", "Treasurer"].map((l) => (
            <div key={l}>
              <div className="h-10 border-b border-ink" />
              <p className="mt-1 font-semibold">{l}</p>
              <p className="text-muted">Name, signature and date</p>
            </div>
          ))}
        </div>
      </section>

      {/* Register */}
      {parts.has("register") && rows.length > 0 && (
        <section className="sheet mx-auto mb-6 max-w-[210mm] bg-white p-8 shadow-xl print:p-0">
          <h2 className="mb-2 text-lg font-extrabold">Register of requests</h2>
          <table className="w-full text-[10px] leading-snug">
            <thead>
              <tr className="border-b-2 border-ink text-left uppercase tracking-wide">
                <th className="py-1.5 pr-2">Date</th><th className="pr-2">Ref</th><th className="pr-2">Details</th><th className="pr-2">Dept.</th>
                <th className="pr-2 text-right">Amount</th><th className="pr-2">Status</th><th className="pr-2">Form no.</th><th>Paid / received</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const income = r.type.category === "INCOME";
                return (
                  <tr key={r.id} className="border-b border-line align-top">
                    <td className="whitespace-nowrap py-1.5 pr-2">{date(basisDate(r, f.basis))}</td>
                    <td className="whitespace-nowrap pr-2 font-mono">{r.refNo}{flaggedIds.has(r.id) ? " *" : ""}</td>
                    <td className="pr-2"><b>{r.title}</b><br />{r.type.name} · {r.requester.name}{!income && r.payee && r.payee !== r.requester.name ? ` · pay to ${r.payee}` : ""}</td>
                    <td className="pr-2">{r.department.name}</td>
                    <td className="whitespace-nowrap pr-2 text-right font-semibold">{income ? "+" : ""}{fmt(r.amount)}</td>
                    <td className="pr-2">{STATUS_TEXT[r.status] ?? r.status}</td>
                    <td className="whitespace-nowrap pr-2 font-mono">{[r.docNo, r.certNo].filter(Boolean).join(" ") || "—"}</td>
                    <td>{r.settleMethod ? `${fmt(r.settleAmount ?? r.amount)} ${r.settleMethod}${r.settleRef ? ` ${r.settleRef}` : ""}, ${date(r.settleDate)}${r.settleAccount ? ` (${r.settleAccount.name})` : ""}` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-ink font-bold">
                <td colSpan={4} className="py-1.5">Approved spending {fmt(totals.approvedExpense)} · paid {fmt(totals.paid)} · income received {fmt(totals.income)}</td>
                <td colSpan={4} className="text-right">{plural(rows.length, "request")}</td>
              </tr>
            </tfoot>
          </table>
          {flaggedIds.size > 0 && <p className="mt-2 text-[10px] text-muted">* flagged by one or more checks (see the cover page)</p>}
        </section>
      )}

      {/* One record per request, followed by its forms */}
      {rows.map((r) => (
        <div key={r.id}>
          {parts.has("summary") && <div className="sheet mx-auto mb-6 max-w-[210mm] print:max-w-none"><SummarySheet r={r} org={org} user={user} /></div>}
          {parts.has("forms") && r.status === "APPROVED" && requestDocs(r, t).map((d) => (
            <div key={d} className="sheet mx-auto mb-6 max-w-[210mm] print:max-w-none"><PaperForm kind={d} r={r} org={formOrg} /></div>
          ))}
        </div>
      ))}
    </div>
  );
}

function Breakdown({ title, rows, fmt }: { title: string; rows: [string, number, number, number][]; fmt: (n: number) => string }) {
  if (!rows.length) return null;
  return (
    <table className="w-full">
      <caption className="mb-1 text-left text-[11px] font-bold uppercase tracking-wider text-muted">{title} (approved)</caption>
      <thead><tr className="text-left text-[10px] text-muted"><th className="font-semibold">Name</th><th className="text-right font-semibold">No.</th><th className="text-right font-semibold">Spent</th><th className="text-right font-semibold">Income</th></tr></thead>
      <tbody className="divide-y divide-line">
        {rows.map(([k, c, e, i]) => (
          <tr key={k}><td className="py-1 pr-2">{k}</td><td className="py-1 text-right">{c}</td><td className="py-1 text-right">{e ? fmt(e) : "—"}</td><td className="py-1 text-right">{i ? fmt(i) : "—"}</td></tr>
        ))}
      </tbody>
    </table>
  );
}
