import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { db } from "@/lib/db";
import { fileUrl } from "@/lib/storage";
import { date, money } from "@/lib/format";
import { BASIS_LABEL } from "@/lib/audit";
import { DIMENSIONS, headline, MEASURES, parseReport, runReport } from "@/lib/reports";
import { PrintButton } from "@/components/PrintButton";

export const metadata = { title: "Report" };

export default async function PrintReport({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  if (!user.canViewReports) redirect("/dashboard");
  const org = await requireOrg();
  const p = parseReport(await searchParams);
  const m = MEASURES[p.measure];
  const fmt = (n: number) => (m.money ? money(n, org.currency) : n.toLocaleString("en-GB"));
  const r = await runReport(p);
  const range = `${date(p.from)} to ${date(p.to)}`;
  const [account, dept, type] = await Promise.all([
    p.account ? db.paymentAccount.findUnique({ where: { id: p.account }, select: { name: true } }) : null,
    p.dept ? db.department.findUnique({ where: { id: p.dept }, select: { name: true } }) : null,
    p.type ? db.requestType.findUnique({ where: { key: p.type }, select: { name: true } }) : null,
  ]);
  const filters = [
    `${BASIS_LABEL[p.basis]}: ${range}`,
    p.kind === "EXPENSE" ? "Expenses only" : p.kind === "INCOME" ? "Income only" : null,
    account && `Account: ${account.name}`, dept && `Department: ${dept.name}`, type && `Type: ${type.name}`,
  ].filter(Boolean);
  const wide = r.split && r.cols.length > 5;

  return (
    <div className="min-h-dvh bg-canvas py-6 print:bg-white print:py-0">
      <style>{`@page { size: A4 ${wide ? "landscape" : "portrait"}; margin: 12mm; @bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 8pt; color: #64748b; } } @media print { thead { display: table-header-group; } tr { break-inside: avoid; } }`}</style>
      <div className="no-print mx-auto mb-5 flex max-w-[297mm] items-center gap-3 px-4">
        <a href={`/reports?${new URLSearchParams(Object.entries(await searchParams).filter(([, v]) => v) as [string, string][])}`} className="text-sm font-semibold text-brand-600">← Back to Reports</a>
        <span className="flex-1" />
        <PrintButton />
      </div>
      <article className={`mx-auto bg-white p-8 shadow-xl print:max-w-none print:p-0 print:shadow-none ${wide ? "max-w-[297mm]" : "max-w-[210mm]"}`}>
        <header className="flex items-center gap-4 border-b-2 border-ink pb-3">
          {org.logoKey && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl(org.logoKey)!} alt="" className="h-12 w-12 object-contain" />
          )}
          <div className="flex-1">
            <p className="whitespace-pre-line text-[10px] font-bold uppercase leading-tight tracking-wide text-muted">{org.letterhead || org.name}</p>
            <h1 className="mt-1 text-xl font-extrabold">{m.label} by {DIMENSIONS[p.by].toLowerCase()}{p.split ? ` and ${DIMENSIONS[p.split].toLowerCase()}` : ""}</h1>
          </div>
          <p className="text-right text-[10px] text-muted">Prepared {date(new Date(), true)}<br />by {user.name}</p>
        </header>
        <p className="mt-3 text-sm font-semibold">{headline(p, r, fmt, range)}</p>
        <p className="mt-1 text-[11px] text-muted">{filters.join(" · ")}</p>

        {r.rows.length === 0 ? <p className="mt-6 text-sm">Nothing to show for these settings.</p> : (
          <table className="mt-4 w-full text-[11px]">
            <thead>
              <tr className="border-b-2 border-ink text-left uppercase tracking-wide">
                <th className="py-1.5 pr-2">{DIMENSIONS[p.by]}</th>
                {r.split && r.cols.map((c) => <th key={c} className="pr-2 text-right">{c}</th>)}
                <th className="pr-2 text-right">{r.split ? "Total" : m.short}</th>
                <th className="pr-2 text-right">Share</th>
                <th className="text-right">Items</th>
              </tr>
            </thead>
            <tbody>
              {r.rows.map((x) => (
                <tr key={x.label} className="border-b border-line">
                  <td className="py-1.5 pr-2 font-semibold">{x.label}</td>
                  {r.split && x.cells.map((v, i) => <td key={r.cols[i]} className="whitespace-nowrap pr-2 text-right tabular-nums">{v ? fmt(v) : "—"}</td>)}
                  <td className="whitespace-nowrap pr-2 text-right font-bold tabular-nums">{fmt(x.total)}</td>
                  <td className="pr-2 text-right tabular-nums">{p.measure === "net" || !r.grand ? "" : `${Math.round((x.total / r.grand) * 100)}%`}</td>
                  <td className="text-right tabular-nums">{x.count}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-ink font-bold">
                <td className="py-1.5">Total</td>
                {r.split && r.colTotals.map((v, i) => <td key={r.cols[i]} className="whitespace-nowrap pr-2 text-right tabular-nums">{fmt(v)}</td>)}
                <td className="whitespace-nowrap pr-2 text-right tabular-nums">{fmt(r.grand)}</td>
                <td />
                <td className="text-right tabular-nums">{r.requests}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </article>
    </div>
  );
}
