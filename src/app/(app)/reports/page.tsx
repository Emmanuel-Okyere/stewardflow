import Link from "next/link";
import { redirect } from "next/navigation";
import { Download, Printer, Sparkles, Bookmark, X, ArrowUpRight, SlidersHorizontal } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { db } from "@/lib/db";
import { date, money } from "@/lib/format";
import { presets, BASIS_LABEL } from "@/lib/audit";
import { DIMENSIONS, headline, MEASURES, parseReport, reportQuery, runReport, templates, type ReportParams } from "@/lib/reports";
import { PageHeader, Empty } from "@/components/ui";
import { LiveFilterForm } from "@/components/LiveFilterForm";
import { SearchSelect } from "@/components/SearchSelect";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { deleteReport, saveReport } from "./actions";

export const metadata = { title: "Reports" };

export default async function Reports({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  if (!user.canViewReports) redirect("/dashboard");
  const org = await requireOrg();
  const sp = await searchParams;
  const p = parseReport(sp);
  const m = MEASURES[p.measure];
  const fmt = (n: number) => (m.money ? money(n, org.currency) : n.toLocaleString("en-GB"));

  const [result, accounts, depts, types, saved] = await Promise.all([
    runReport(p),
    db.paymentAccount.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    db.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.requestType.findMany({ orderBy: { sortOrder: "asc" }, select: { key: true, name: true } }),
    db.savedReport.findMany({ orderBy: { createdAt: "desc" }, include: { createdBy: { select: { name: true } } } }),
  ]);
  const q = reportQuery(p);
  const range = `${date(p.from)} to ${date(p.to)}`;
  const maxAbs = Math.max(1, ...result.rows.map((r) => Math.abs(r.total)));
  // drill down into Audit for rows that map to an Audit filter
  const auditLink = (label: string) => {
    const base = { from: p.from, to: p.to, basis: p.basis, kind: p.kind, type: p.type, dept: p.dept, account: p.account };
    const id = p.by === "account" ? accounts.find((a) => a.name === label)?.id : p.by === "department" ? depts.find((d) => d.name === label)?.id : undefined;
    if (!id || !user.canAudit) return null;
    const qs = new URLSearchParams(Object.entries({ ...base, [p.by === "account" ? "account" : "dept"]: id }).filter(([, v]) => v) as [string, string][]);
    return `/audit?${qs}`;
  };
  const sel = (name: keyof ReportParams, value: string, opts: [string, string][], extra = "") => (
    <select name={name} defaultValue={value} className={`input mt-1 ${extra}`}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
  );

  const savedList = (
    <>
          {saved.length === 0 ? (
            <p className="text-xs text-muted">No saved reports yet.</p>
          ) : (
            <ul className="space-y-1">
              {saved.map((s) => (
                <li key={s.id} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${s.params === q ? "bg-brand-50" : "hover:bg-canvas"}`}>
                  <Link href={`/reports?${s.params}`} className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{s.name}</span>
                    <span className="block truncate text-[11px] text-muted">by {s.createdBy.name}</span>
                  </Link>
                  {(s.createdById === user.id || user.isAdmin) && (
                    <form action={deleteReport}><input type="hidden" name="id" value={s.id} />
                      <SubmitButton className="btn-ghost !p-1 text-muted" confirm={`Remove "${s.name}"?`}><X size={14} /></SubmitButton></form>
                  )}
                </li>
              ))}
            </ul>
          )}
    </>
  );

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Ask a question about the money and get the answer as a table"
        actions={
          <>
            <a href={`/api/reports?${q}`} className="btn-secondary"><Download size={16} /> Spreadsheet</a>
            <a href={`/print/custom-report?${q}`} target="_blank" className="btn-secondary"><Printer size={16} /> Print</a>
          </>
        }
      />

      {/* Ready-made questions and saved reports */}
      <section className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="card min-w-0 overflow-hidden p-4">
          <h2 className="mb-2.5 flex items-center gap-2 text-sm font-bold"><Sparkles size={16} className="text-brand-600" /> Common questions</h2>
          <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
            {templates(Number(p.to.slice(0, 4))).map((t) => {
              const tq = reportQuery(parseReport(Object.fromEntries(Object.entries(t.p).map(([k, v]) => [k, String(v)]))));
              const on = tq === q;
              return (
                <Link key={t.q} href={`/reports?${tq}`} className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold sm:shrink sm:whitespace-normal ${on ? "bg-brand-600 text-white" : "bg-canvas text-ink hover:bg-brand-50"}`}>
                  {t.q}
                </Link>
              );
            })}
          </div>
        </div>
        <details className="card group p-4 lg:hidden" open={saved.some((x) => x.params === q) || undefined}>
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-bold">
            <Bookmark size={16} className="text-brand-600" /> Saved reports
            <span className="ml-auto text-xs font-semibold text-muted">{saved.length}<span className="group-open:hidden"> · show</span></span>
          </summary>
          <div className="mt-2.5">{savedList}</div>
        </details>
        <div className="card hidden p-4 lg:block">
          <h2 className="mb-2.5 flex items-center gap-2 text-sm font-bold"><Bookmark size={16} className="text-brand-600" /> Saved reports</h2>
          {savedList}
        </div>
      </section>

      {/* Builder */}
      <section className="card mb-6 overflow-hidden">
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-2.5">
          <SlidersHorizontal size={15} className="mx-1 text-muted" />
          {presets(new Date()).map((x) => (
            <Link key={x.label} href={`/reports?${reportQuery(p, { from: x.from, to: x.to })}`}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${x.from === p.from && x.to === p.to ? "bg-brand-600 text-white" : "bg-canvas text-muted hover:bg-brand-50 hover:text-ink"}`}>
              {x.label}
            </Link>
          ))}
        </div>
        <LiveFilterForm className="grid grid-cols-2 gap-2 p-3 lg:grid-cols-4">
          <label className="col-span-2 text-xs font-semibold text-muted lg:col-span-1">Show{sel("measure", p.measure, Object.entries(MEASURES).map(([k, v]) => [k, v.label]), "font-semibold text-ink")}</label>
          <label className="text-xs font-semibold text-muted">Group by{sel("by", p.by, Object.entries(DIMENSIONS))}</label>
          <label className="text-xs font-semibold text-muted">Split columns by{sel("split", p.split, [["", "Nothing"], ...Object.entries(DIMENSIONS).filter(([k]) => k !== p.by)])}</label>
          <label className="text-xs font-semibold text-muted">From<input type="date" name="from" defaultValue={p.from} max={p.to} className="input mt-1" /></label>
          <label className="text-xs font-semibold text-muted">To<input type="date" name="to" defaultValue={p.to} min={p.from} className="input mt-1" /></label>
          <details className="col-span-2 lg:col-span-4" open={!p.autoBasis || !!(p.account || p.kind || p.dept || p.type) || undefined}>
            <summary className="cursor-pointer list-none py-1 text-xs font-semibold text-brand-600">
              More filters{[!p.autoBasis, p.account, p.kind, p.dept, p.type].filter(Boolean).length ? ` (${[!p.autoBasis, p.account, p.kind, p.dept, p.type].filter(Boolean).length} in use)` : ""}
            </summary>
            <div className="mt-1 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <label className="text-xs font-semibold text-muted">Date to use{sel("basis", p.autoBasis ? "" : p.basis, [["", `Automatic (${BASIS_LABEL[m.basis].toLowerCase()})`], ...Object.entries(BASIS_LABEL)])}</label>
          {accounts.length > 0 && <label className="text-xs font-semibold text-muted">Account{sel("account", p.account, [["", "All accounts"], ...accounts.map((a) => [a.id, a.name] as [string, string])])}</label>}
          <label className="text-xs font-semibold text-muted">Money{sel("kind", p.kind, [["", "Expenses and income"], ["EXPENSE", "Expenses only"], ["INCOME", "Income only"]])}</label>
          <div className="text-xs font-semibold text-muted">Department
            <div className="mt-1"><SearchSelect name="dept" defaultValue={p.dept} className="input"><option value="">All departments</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</SearchSelect></div>
          </div>
          <div className="text-xs font-semibold text-muted">Request type
            <div className="mt-1"><SearchSelect name="type" defaultValue={p.type} className="input"><option value="">All types</option>{types.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}</SearchSelect></div>
          </div>
            </div>
          </details>
        </LiveFilterForm>
      </section>

      {/* Result */}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-start gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-wider text-muted">{m.label} by {DIMENSIONS[p.by].toLowerCase()}{p.split ? ` and ${DIMENSIONS[p.split].toLowerCase()}` : ""}</p>
            <p className="mt-1 text-base font-bold text-ink sm:text-lg">{headline(p, result, fmt, range)}</p>
          </div>
          <ActionForm action={saveReport} confirm="Save this report?" className="flex w-full items-start gap-2 sm:w-auto" submit={<><Bookmark size={15} /> Save</>} submitClass="btn-secondary !py-2">
            <input type="hidden" name="params" value={q} />
            <input name="name" required className="input !py-2 sm:!w-48" placeholder="Name this report" aria-label="Report name" />
          </ActionForm>
        </div>

        {result.rows.length === 0 ? (
          <Empty title="Nothing to show for these settings">Try a wider period, another date to use, or fewer filters.</Empty>
        ) : (
          <>
          {/* Phones: one card per row */}
          <ul className="divide-y divide-line sm:hidden">
            {result.rows.map((r) => {
              const link = auditLink(r.label);
              const share = result.grand ? Math.round((r.total / result.grand) * 100) : 0;
              return (
                <li key={r.label} className="px-4 py-3">
                  <div className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate font-semibold">
                      {link ? <Link href={link} className="hover:text-brand-600 hover:underline">{r.label}</Link> : r.label}
                    </span>
                    <span className={`shrink-0 font-bold tabular-nums ${r.total < 0 ? "text-rose-700" : ""}`}>{fmt(r.total)}</span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-canvas">
                      <span className={`block h-full rounded-full ${r.total < 0 ? "bg-rose-400" : "bg-[#2f6db5]"}`} style={{ width: `${(Math.abs(r.total) / maxAbs) * 100}%` }} />
                    </span>
                    <span className="shrink-0 text-[11px] tabular-nums text-muted">{p.measure !== "net" ? `${share}% · ` : ""}{r.count} item{r.count === 1 ? "" : "s"}</span>
                  </div>
                  {result.split && (
                    <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs">
                      {r.cells.map((v, i) => v ? (
                        <div key={result.cols[i]} className="flex justify-between gap-2">
                          <dt className="truncate text-muted">{result.cols[i]}</dt>
                          <dd className={`tabular-nums ${v < 0 ? "text-rose-700" : ""}`}>{fmt(v)}</dd>
                        </div>
                      ) : null)}
                    </dl>
                  )}
                </li>
              );
            })}
            <li className="flex items-baseline justify-between bg-canvas/60 px-4 py-3 font-bold">
              <span>Total</span>
              <span className={`tabular-nums ${result.grand < 0 ? "text-rose-700" : ""}`}>{fmt(result.grand)}</span>
            </li>
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-canvas/70 text-left text-[11px] font-bold uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-5 py-2.5">{DIMENSIONS[p.by]}</th>
                  {result.split && result.cols.map((c) => <th key={c} className="px-3 py-2.5 text-right">{c}</th>)}
                  <th className="px-3 py-2.5 text-right">{result.split ? "Total" : m.short}</th>
                  <th className="w-[22%] px-3 py-2.5">Share</th>
                  <th className="px-5 py-2.5 text-right">Items</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {result.rows.map((r) => {
                  const link = auditLink(r.label);
                  const share = result.grand ? Math.round((r.total / result.grand) * 100) : 0;
                  return (
                    <tr key={r.label} className="hover:bg-canvas/50">
                      <td className="px-5 py-2.5 font-semibold">
                        {link ? <Link href={link} className="inline-flex items-center gap-1 hover:text-brand-600 hover:underline">{r.label}<ArrowUpRight size={13} className="text-muted" /></Link> : r.label}
                      </td>
                      {result.split && r.cells.map((v, i) => (
                        <td key={result.cols[i]} className={`whitespace-nowrap px-3 py-2.5 text-right tabular-nums ${v ? "" : "text-muted/50"} ${v < 0 ? "text-rose-700" : ""}`}>{v ? fmt(v) : "—"}</td>
                      ))}
                      <td className={`whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums ${r.total < 0 ? "text-rose-700" : ""}`}>{fmt(r.total)}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2" title={`${fmt(r.total)} · ${share}% of the total`}>
                          <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-canvas">
                            <span className={`block h-full rounded-full ${r.total < 0 ? "bg-rose-400" : "bg-[#2f6db5]"}`} style={{ width: `${(Math.abs(r.total) / maxAbs) * 100}%` }} />
                          </span>
                          {p.measure !== "net" && <span className="w-9 text-right text-xs tabular-nums text-muted">{share}%</span>}
                        </div>
                      </td>
                      <td className="px-5 py-2.5 text-right tabular-nums text-muted">{r.count}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t-2 border-line bg-canvas/60 font-bold">
                <tr>
                  <td className="px-5 py-2.5">Total</td>
                  {result.split && result.colTotals.map((v, i) => <td key={result.cols[i]} className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{fmt(v)}</td>)}
                  <td className={`whitespace-nowrap px-3 py-2.5 text-right tabular-nums ${result.grand < 0 ? "text-rose-700" : ""}`}>{fmt(result.grand)}</td>
                  <td />
                  <td className="px-5 py-2.5 text-right tabular-nums">{result.requests}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          </>
        )}
        <p className="border-t border-line px-5 py-2.5 text-xs text-muted">
          Using {BASIS_LABEL[p.basis].toLowerCase()} · {range}
          {(p.by === "account" || p.by === "department") && result.rows.length > 0 ? " · click a name to see those requests in Audit" : ""}
        </p>
      </section>
    </>
  );
}
