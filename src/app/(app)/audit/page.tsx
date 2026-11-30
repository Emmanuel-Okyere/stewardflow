import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ShieldCheck, Printer, Download, FileStack, Banknote, HandCoins, CheckCircle2, AlertTriangle, AlertOctagon, Info, ChevronDown,
} from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { db } from "@/lib/db";
import { date, money, plural } from "@/lib/format";
import { requestDocs } from "@/lib/documents";
import {
  auditChecks, auditTotals, basisDate, BASIS_LABEL, filterQuery, loadAuditRequests, parseFilters, presets, STATUS_OPTIONS, type Check,
} from "@/lib/audit";
import { PageHeader, StatusBadge, Empty } from "@/components/ui";
import { LiveFilterForm } from "@/components/LiveFilterForm";
import { SearchSelect } from "@/components/SearchSelect";
import { RowLink } from "@/components/RowLink";

export const metadata = { title: "Audit" };

const LEVEL = {
  high: { Icon: AlertOctagon, dot: "bg-rose-500", chip: "bg-rose-50 text-rose-700" },
  medium: { Icon: AlertTriangle, dot: "bg-amber-500", chip: "bg-amber-50 text-amber-800" },
  info: { Icon: Info, dot: "bg-sky-500", chip: "bg-sky-50 text-sky-700" },
} as const;

const SHOW_ROWS = 300;

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  if (!user.canAudit) redirect("/dashboard");
  const org = await requireOrg();
  const f = parseFilters(await searchParams);
  const fmt = (n: number) => money(n, org.currency);
  const t = { voucherLimit: org.voucherLimit, sdaThreshold: org.sdaThreshold };

  const [rows, types, depts, accounts] = await Promise.all([
    loadAuditRequests(f),
    db.requestType.findMany({ orderBy: { sortOrder: "asc" }, select: { key: true, name: true } }),
    db.department.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.paymentAccount.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
  ]);
  const totals = auditTotals(rows);
  const checks = await auditChecks(rows, f, t, fmt);
  const flagged = checks.filter((c) => c.items.length);
  const formsCount = rows.filter((r) => r.status === "APPROVED").reduce((n, r) => n + requestDocs(r, t).length, 0);
  const pagesEstimate = Math.max(1, Math.ceil(rows.length / 28)) + 1 + rows.length + formsCount;
  const q = filterQuery(f);
  const range = `${date(f.from)} – ${date(f.to)}`;

  const tiles = [
    { label: "Requests", value: String(totals.count), sub: `${totals.inReview} still in review`, Icon: FileStack },
    { label: "Approved spending", value: fmt(totals.approvedExpense), sub: `${fmt(totals.paid)} paid · ${plural(totals.paidCount, "payment")}`, Icon: Banknote },
    { label: "Income received", value: fmt(totals.income), sub: plural(totals.incomeCount, "record"), Icon: HandCoins },
    {
      label: "Checks", value: flagged.length ? `${flagged.reduce((n, c) => n + c.items.length, 0)} to review` : "All clear",
      sub: flagged.length ? `in ${plural(flagged.length, "check")}` : `${checks.length} checks passed`, Icon: flagged.length ? AlertTriangle : CheckCircle2,
    },
  ];

  return (
    <>
      <PageHeader
        title="Audit"
        subtitle="Review and print every request for a period"
        actions={
          <a href={`/api/audit?${q}`} className="btn-secondary"><Download size={16} /> Download spreadsheet</a>
        }
      />

      {/* Filters */}
      <div className="card mb-6 overflow-hidden">
        <div className="flex flex-wrap gap-1.5 border-b border-line px-3 py-2.5">
          {presets().map((p) => {
            const on = p.from === f.from && p.to === f.to;
            return (
              <Link
                key={p.label}
                href={`/audit?${filterQuery({ ...f, from: p.from, to: p.to })}`}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${on ? "bg-brand-600 text-white" : "bg-canvas text-muted hover:bg-brand-50 hover:text-ink"}`}
              >
                {p.label}
              </Link>
            );
          })}
        </div>
        <LiveFilterForm className="grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))]">
          <label className="text-xs font-semibold text-muted">From<input type="date" name="from" defaultValue={f.from} max={f.to} className="input mt-1" /></label>
          <label className="text-xs font-semibold text-muted">To<input type="date" name="to" defaultValue={f.to} min={f.from} className="input mt-1" /></label>
          <label className="text-xs font-semibold text-muted">Use
            <select name="basis" defaultValue={f.basis} className="input mt-1">
              {Object.entries(BASIS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-muted">Status
            <select name="status" defaultValue={f.status} className="input mt-1">
              {STATUS_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-muted">Money
            <select name="kind" defaultValue={f.kind} className="input mt-1">
              <option value="">Expenses and income</option><option value="EXPENSE">Expenses only</option><option value="INCOME">Income only</option>
            </select>
          </label>
          <div className="text-xs font-semibold text-muted">Type
            <div className="mt-1"><SearchSelect name="type" defaultValue={f.type} className="input"><option value="">All types</option>{types.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}</SearchSelect></div>
          </div>
          {accounts.length > 0 && (
            <label className="text-xs font-semibold text-muted">Account
              <select name="account" defaultValue={f.account} className="input mt-1">
                <option value="">All accounts</option>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          )}
          <div className={`text-xs font-semibold text-muted ${accounts.length ? "" : "sm:col-span-2"}`}>Department
            <div className="mt-1"><SearchSelect name="dept" defaultValue={f.dept} className="input"><option value="">All departments</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</SearchSelect></div>
          </div>
        </LiveFilterForm>
      </div>

      {/* Totals */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map((x) => (
          <div key={x.label} className="card p-4">
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted"><x.Icon size={15} /> {x.label}</p>
            <p className="mt-2 text-xl font-extrabold text-ink">{x.value}</p>
            <p className="mt-0.5 text-xs text-muted">{x.sub}</p>
          </div>
        ))}
      </div>

      <div className="mb-6 grid gap-6 xl:grid-cols-[1fr_360px]">
        {/* Checks */}
        <section className="card overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line px-5 py-3.5">
            <ShieldCheck size={18} className="text-brand-600" />
            <h2 className="font-bold">Checks</h2>
            <span className="ml-auto text-xs text-muted">{range}</span>
          </div>
          <ul className="divide-y divide-line">
            {[...flagged, ...checks.filter((c) => !c.items.length)].map((c) => <CheckRow key={c.key} c={c} />)}
          </ul>
        </section>

        {/* Print pack */}
        <section className="card h-fit p-5">
          <h2 className="flex items-center gap-2 font-bold"><Printer size={18} className="text-brand-600" /> Print audit pack</h2>
          <p className="mt-1 text-sm text-muted">{plural(rows.length, "request")} · {range}</p>
          <form action="/print/audit" method="get" target="_blank" className="mt-4 space-y-3">
            {Object.entries(f).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
            {[
              ["register", "Register of all requests", "One list with totals, by department and type", true],
              ["summary", "Record of each request", "Details, items, approvals and signatures", true],
              ["forms", "Printed forms", "Request forms, vouchers and honour certificates (approved only)", true],
              ["flagged", "Only requests the checks flagged", "Leave unticked to include everything", false],
            ].map(([n, l, d, on]) => (
              <label key={n as string} className="flex gap-3 rounded-xl border border-line p-3 hover:bg-canvas">
                <input type="checkbox" name="parts" value={n as string} defaultChecked={on as boolean} className="mt-0.5 h-4 w-4 accent-brand-600" />
                <span><span className="block text-sm font-semibold">{l as string}</span><span className="block text-xs text-muted">{d as string}</span></span>
              </label>
            ))}
            <button className="btn-primary w-full" disabled={!rows.length}><Printer size={16} /> Open print pack</button>
            <p className="text-center text-xs text-muted">About {plural(pagesEstimate, "page")} with everything ticked. Choose &ldquo;Save as PDF&rdquo; to keep a copy.</p>
          </form>
          {totals.byAccount.length > 0 && (
            <div className="mt-5 border-t border-line pt-4">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">By account</h3>
              <table className="w-full text-sm">
                <thead><tr className="text-left text-[11px] text-muted"><th className="font-semibold">Account</th><th className="text-right font-semibold">Paid out</th><th className="text-right font-semibold">Received</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {totals.byAccount.map(([name, a]) => (
                    <tr key={name}><td className="py-1.5 pr-2">{name}</td><td className="py-1.5 text-right">{a.out ? fmt(a.out) : "—"}</td><td className="py-1.5 text-right text-emerald-700">{a.in ? fmt(a.in) : "—"}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Register */}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3.5">
          <h2 className="font-bold">Register</h2>
          <span className="text-xs text-muted">listed by {BASIS_LABEL[f.basis].toLowerCase()}</span>
        </div>
        {rows.length === 0 ? (
          <Empty title="No requests in this period" icon={FileStack}>Try a wider date range or another status.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-canvas/70 text-left text-[11px] font-bold uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-4 py-2.5">Date</th><th className="px-3 py-2.5">Ref</th><th className="px-3 py-2.5">Details</th>
                  <th className="px-3 py-2.5">Department</th><th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-3 py-2.5">Status</th><th className="px-3 py-2.5">Forms</th><th className="px-4 py-2.5">Paid / received</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.slice(0, SHOW_ROWS).map((r) => {
                  const income = r.type.category === "INCOME";
                  const flaggedHere = flagged.filter((c) => c.items.some((i) => i.id === r.id));
                  return (
                    <RowLink key={r.id} href={`/requests/${r.id}`} className="cursor-pointer align-top hover:bg-brand-50/40">
                      <td className="whitespace-nowrap px-4 py-3 text-muted">{date(basisDate(r, f.basis))}</td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono text-xs font-semibold">{r.refNo}</td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-ink">{r.title}</p>
                        <p className="text-xs text-muted">{r.type.name} · {r.requester.name}{!income && r.payee && r.payee !== r.requester.name ? ` · pay to ${r.payee}` : ""}</p>
                        {flaggedHere.length > 0 && (
                          <p className="mt-1 flex flex-wrap gap-1">
                            {flaggedHere.map((c) => <span key={c.key} className={`chip !text-[10px] ${LEVEL[c.level].chip}`}>{c.title}</span>)}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 text-muted">{r.department.name}</td>
                      <td className={`whitespace-nowrap px-3 py-3 text-right font-semibold ${income ? "text-emerald-700" : ""}`}>{income ? "+" : ""}{fmt(r.amount)}</td>
                      <td className="px-3 py-3"><StatusBadge status={r.status} /></td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono text-xs text-muted">{[r.docNo, r.certNo].filter(Boolean).join(" ") || "—"}</td>
                      <td className="px-4 py-3 text-xs text-muted">
                        {r.settleMethod ? <>{fmt(r.settleAmount ?? r.amount)} · {r.settleMethod}{r.settleRef ? ` ${r.settleRef}` : ""}<br />{date(r.settleDate)}{r.settleAccount ? ` · ${r.settleAccount.name}` : ""}</> : "—"}
                      </td>
                    </RowLink>
                  );
                })}
              </tbody>
            </table>
            {rows.length > SHOW_ROWS && (
              <p className="border-t border-line px-5 py-3 text-sm text-muted">
                Showing the first {SHOW_ROWS} of {rows.length}. The print pack and the spreadsheet include all of them.
              </p>
            )}
          </div>
        )}
      </section>
    </>
  );
}

function CheckRow({ c }: { c: Check }) {
  const l = LEVEL[c.level];
  if (!c.items.length) {
    return (
      <li className="flex items-center gap-3 px-5 py-3 text-sm text-muted">
        <CheckCircle2 size={17} className="shrink-0 text-emerald-600" />
        <span>{c.title}: <span className="font-semibold text-emerald-700">none</span></span>
      </li>
    );
  }
  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none items-start gap-3 px-5 py-3.5 hover:bg-canvas/60">
          <l.Icon size={17} className={`mt-0.5 shrink-0 ${c.level === "high" ? "text-rose-600" : c.level === "medium" ? "text-amber-600" : "text-sky-600"}`} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-ink">{c.title}</span>
            <span className="block text-xs text-muted">{c.why}</span>
          </span>
          <span className={`chip shrink-0 ${l.chip}`}>{c.items.length}</span>
          <ChevronDown size={16} className="mt-0.5 shrink-0 text-muted transition group-open:rotate-180" />
        </summary>
        <ul className="space-y-1 px-5 pb-4 pl-12 text-sm">
          {c.items.slice(0, 50).map((i, n) => (
            <li key={`${i.ref}-${n}`} className="flex gap-2">
              {i.id ? <Link href={`/requests/${i.id}`} className="font-mono text-xs font-semibold text-brand-600 hover:underline">{i.ref}</Link> : <span className="font-mono text-xs font-semibold">{i.ref}</span>}
              <span className="text-muted">{i.note}</span>
            </li>
          ))}
          {c.items.length > 50 && <li className="text-xs text-muted">and {c.items.length - 50} more (all are in the print pack)</li>}
        </ul>
      </details>
    </li>
  );
}
