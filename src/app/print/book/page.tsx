import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { db } from "@/lib/db";
import { fileUrl } from "@/lib/storage";
import { accountsLabel, date, deptLabel, money, plural } from "@/lib/format";
import { BOOK, bookQuery, loadBook, parseBook, stage, STAGES, summarize } from "@/lib/finance-book";
import { PrintButton } from "@/components/PrintButton";

export const metadata = { title: "Report" };

const dayLabel = (d: string) =>
  d === "No date" ? d : new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${d}T00:00:00`));

export default async function PrintBook({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  if (!user.canFinance) redirect("/requests");
  const org = await requireOrg();
  const sp = await searchParams;
  const kind = sp.view === "income" ? "income" : "expense";
  const income = kind === "income";
  const f = parseBook(sp, kind);
  const rows = await loadBook(f);
  const s = summarize(rows, f);
  const fmt = (n: number) => money(n, org.currency);
  const [dept, account] = await Promise.all([
    f.dept ? db.department.findUnique({ where: { id: f.dept }, select: { name: true } }) : null,
    f.account ? db.paymentAccount.findUnique({ where: { id: f.account }, select: { name: true } }) : null,
  ]);
  const scope = [
    `${BOOK[kind].basis[f.basis]}: ${f.from === f.to ? date(f.from) : `${date(f.from)} to ${date(f.to)}`}`,
    BOOK[kind].status.find(([v]) => v === f.status && v)?.[1],
    dept && `Department: ${dept.name}`, account && `Account: ${account.name}`, f.method && `Method: ${f.method}`, f.q && `Search: “${f.q}”`,
  ].filter(Boolean);
  const stages = s.stages.filter((x) => x.count && STAGES[kind][x.key]);

  return (
    <div className="min-h-dvh bg-canvas py-6 print:bg-white print:py-0">
      <style>{`@page { size: A4; margin: 12mm; @bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 8pt; color: #64748b; } } @media print { thead { display: table-header-group; } tr { break-inside: avoid; } }`}</style>
      <div className="no-print mx-auto mb-5 flex max-w-[210mm] items-center gap-3 px-4">
        <a href={`/requests?${bookQuery(f)}`} className="text-sm font-semibold text-brand-600">← Back</a>
        <span className="flex-1" />
        <PrintButton />
      </div>
      <article className="mx-auto max-w-[210mm] bg-white p-8 shadow-xl print:max-w-none print:p-0 print:shadow-none">
        <header className="flex items-center gap-4 border-b-2 border-ink pb-3">
          {org.logoKey && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl(org.logoKey)!} alt="" className="h-12 w-12 object-contain" />
          )}
          <div className="flex-1">
            <p className="whitespace-pre-line text-[10px] font-bold uppercase leading-tight tracking-wide text-muted">{org.letterhead || org.name}</p>
            <h1 className="mt-1 text-xl font-extrabold">{BOOK[kind].title}</h1>
          </div>
          <p className="text-right text-[10px] text-muted">Prepared {date(new Date(), true)}<br />by {user.name}</p>
        </header>
        <p className="mt-2 text-[11px] text-muted">{scope.join(" · ")}</p>

        {/* Summary */}
        <table className="mt-4 w-full text-xs">
          <tbody className="divide-y divide-line">
            <tr className="font-bold"><td className="py-1.5">{income ? "Recorded" : "Raised"} ({plural(s.count, "item")})</td><td className="text-right tabular-nums">{fmt(s.amount)}</td></tr>
            {stages.map((x) => <tr key={x.key}><td className="py-1.5 pl-3">{STAGES[kind][x.key]} ({x.count})</td><td className="text-right tabular-nums">{fmt(x.amount)}</td></tr>)}
            {income && <tr><td className="py-1.5 pl-3">Difference, received minus declared</td><td className="text-right tabular-nums">{s.variance > 0 ? "+" : ""}{fmt(s.variance)}</td></tr>}
          </tbody>
        </table>
        <div className="mt-4 grid grid-cols-3 gap-4 text-[10px]">
          {([["By department", s.byDepartment], [income ? "By account received" : "By account paid", s.byAccount], [income ? "By how it came in" : "By payment method", s.byMethod]] as const).map(([t, list]) => (
            <table key={t} className="w-full self-start">
              <caption className="mb-1 text-left font-bold uppercase tracking-wider text-muted">{t}</caption>
              <tbody className="divide-y divide-line">
                {list.length ? list.map(([k, g]) => <tr key={k}><td className="py-0.5 pr-1">{k}</td><td className="py-0.5 text-right tabular-nums">{fmt(g.amount)}</td></tr>) : <tr><td className="py-0.5 text-muted">—</td></tr>}
              </tbody>
            </table>
          ))}
        </div>

        {/* Items, day by day */}
        {s.count === 0 ? <p className="mt-6 text-sm">Nothing in this period.</p> : (
          <table className="mt-5 w-full text-[10px] leading-snug">
            <thead>
              <tr className="border-b-2 border-ink text-left uppercase tracking-wide">
                <th className="py-1.5 pr-2">Ref</th><th className="pr-2">Details</th><th className="pr-2">Status</th>
                <th className="pr-2">{income ? "Received" : "Paid"}</th><th className="text-right">Amount</th>
              </tr>
            </thead>
            {s.days.map((d) => (
              <tbody key={d.day}>
                <tr className="bg-[#f2f4f7] font-bold"><td colSpan={4} className="py-1 pl-1">{dayLabel(d.day)} · {plural(d.count, "item")}</td><td className="pr-1 text-right tabular-nums">{fmt(d.amount)}</td></tr>
                {d.rows.map((r) => (
                  <tr key={r.id} className="border-b border-line align-top">
                    <td className="whitespace-nowrap py-1.5 pr-2 font-mono">{r.refNo}</td>
                    <td className="pr-2"><b>{r.title}</b><br />{deptLabel(r)} · {income ? r.payee ?? r.requester.name : r.requester.name}{!income && r.payee && r.payee !== r.requester.name ? ` · pay to ${r.payee}` : ""}</td>
                    <td className="pr-2">{STAGES[kind][stage(r, kind)] || r.status}</td>
                    <td className="pr-2">{r.settledAt ? [`${fmt(r.settleAmount ?? r.amount)} ${r.settleMethod}${r.settleRef ? ` ${r.settleRef}` : ""}`, accountsLabel(r), date(r.settleDate)].filter(Boolean).join(", ") : "—"}</td>
                    <td className="whitespace-nowrap text-right font-semibold tabular-nums">{fmt(r.amount)}</td>
                  </tr>
                ))}
              </tbody>
            ))}
            <tfoot>
              <tr className="border-t-2 border-ink font-bold"><td colSpan={4} className="py-1.5">Total · {plural(s.count, "item")}</td><td className="text-right tabular-nums">{fmt(s.amount)}</td></tr>
            </tfoot>
          </table>
        )}

        <div className="mt-10 grid grid-cols-3 gap-8 text-[10px]">
          {["Prepared by", "Treasurer", "Checked by"].map((l) => (
            <div key={l}><div className="h-9 border-b border-ink" /><p className="mt-1 font-semibold">{l}</p><p className="text-muted">Name, signature and date</p></div>
          ))}
        </div>
      </article>
    </div>
  );
}
