import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, ChevronLeft, ChevronRight, Download, PiggyBank, Printer, TriangleAlert, Wallet } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { date, money } from "@/lib/format";
import { departmentSummary, reportableDepartments, type SpendRow } from "@/lib/department-summary";
import { Empty, PageHeader } from "@/components/ui";
import { SearchSelect } from "@/components/SearchSelect";
import { MONTHS } from "@/lib/offerings";

export const metadata = { title: "My department" };

export default async function MyDepartment({ searchParams }: { searchParams: Promise<{ dept?: string; year?: string }> }) {
  const user = await requireUser();
  const org = await requireOrg();
  const sp = await searchParams;
  const depts = await reportableDepartments(user);
  if (!depts.length) redirect("/dashboard");
  const mine = new Set([...user.officerDepartmentIds, ...user.elderDepartmentIds]);
  const dept = depts.find((d) => d.id === sp.dept) ?? depts.find((d) => mine.has(d.id)) ?? depts[0]!;
  const thisYear = new Date().getUTCFullYear();
  const y = Number(sp.year);
  const year = Number.isInteger(y) && y >= 2000 && y <= thisYear ? y : thisYear;
  const v = await departmentSummary(dept.id, year);
  const fmt = (n: number) => money(n, org.currency);
  const { allocated, taken, waiting, left } = v.budget;
  const over = left != null && left < 0;
  const pct = allocated ? Math.round((taken / allocated) * 100) : null;
  const top = Math.max(...v.months);
  const url = (o: { dept?: string; year?: number }) => `/my-department?dept=${o.dept ?? dept.id}&year=${o.year ?? year}`;
  const own = depts.filter((d) => mine.has(d.id));

  return (
    <>
      <PageHeader
        title={dept.name}
        subtitle="Budget, expenses and balance"
        actions={
          <span className="flex flex-wrap items-center gap-2">
            <span className="flex items-center rounded-xl border border-line bg-white">
              <Link href={url({ year: year - 1 })} aria-label="Previous year" className="p-2.5 text-muted hover:text-ink"><ChevronLeft size={16} /></Link>
              <b className="tabular-nums">{year}</b>
              {year < thisYear ? <Link href={url({ year: year + 1 })} aria-label="Next year" className="p-2.5 text-muted hover:text-ink"><ChevronRight size={16} /></Link> : <span className="p-2.5 text-slate-300"><ChevronRight size={16} /></span>}
            </span>
            <Link href={`/print/department/${dept.id}?year=${year}`} target="_blank" className="btn-secondary"><Printer size={16} /> Print</Link>
            <a href={`/api/department/${dept.id}?year=${year}`} className="btn-secondary"><Download size={16} /> Spreadsheet</a>
          </span>
        }
      />

      {depts.length > 1 && (depts.length <= 6 || own.length === depts.length ? (
        <nav className="mb-6 flex flex-wrap gap-2">
          {depts.map((d) => <Link key={d.id} href={url({ dept: d.id })} aria-current={d.id === dept.id ? "page" : undefined} className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 ${d.id === dept.id ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-muted ring-line hover:text-ink"}`}>{d.name}</Link>)}
        </nav>
      ) : (
        <form className="mb-6 flex max-w-md gap-2">
          <input type="hidden" name="year" value={year} />
          <div className="min-w-0 flex-1"><SearchSelect name="dept" defaultValue={dept.id} className="input">{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</SearchSelect></div>
          <button className="btn-secondary">Show</button>
        </form>
      ))}

      {over && (
        <p className="mb-6 flex items-center gap-3 rounded-2xl bg-rose-50 p-4 font-semibold text-rose-800 ring-1 ring-rose-200">
          <TriangleAlert size={20} className="shrink-0" /> Over the {year} budget by {fmt(-left!)}
        </p>
      )}

      <section className="card mb-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <h2 className="flex items-center gap-2 font-bold"><Wallet size={17} /> Budget {year}</h2>
          {v.planId && <Link href={`/plans/${v.planId}`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600">Open the plan <ArrowRight size={14} /></Link>}
        </div>
        <div className="grid grid-cols-2 gap-px bg-line xl:grid-cols-4">
          <Fig label="Allocated" value={allocated == null ? "Not set" : fmt(allocated)} sub={allocated == null ? (v.planStatus ? "Budget not final yet" : "No budget submitted") : undefined} />
          <Fig label="Taken" value={fmt(taken)} sub={pct == null ? undefined : `${pct}% of the budget`} />
          <Fig label="Waiting for approval" value={fmt(waiting)} />
          <Fig label={over ? "Over by" : "Left"} value={left == null ? "—" : fmt(Math.abs(left))} cls={over ? "text-rose-700" : left == null ? "text-muted" : "text-[#13734f]"} />
        </div>
        {allocated != null && (
          <div className="px-5 py-4">
            <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-canvas" role="img" aria-label={`${pct ?? 100}% taken`}>
              <span className={over ? "bg-rose-600" : "bg-brand-600"} style={{ width: `${allocated ? Math.min(100, (taken / allocated) * 100) : 100}%` }} />
              {!over && <span className="bg-brand-200" style={{ width: `${allocated ? Math.min(100 - Math.min(100, (taken / allocated) * 100), (waiting / allocated) * 100) : 0}%` }} />}
            </div>
          </div>
        )}
      </section>

      {v.auxiliary && (
        <section className="card mb-6 overflow-hidden">
          <h2 className="flex items-center gap-2 border-b border-line px-5 py-3.5 font-bold"><PiggyBank size={17} className="text-orange-600" /> {v.auxiliary.name}</h2>
          <div className="grid grid-cols-2 gap-px bg-line xl:grid-cols-4">
            <Fig label="Brought forward" value={fmt(v.auxiliary.opening)} />
            <Fig label="Income" value={fmt(v.auxiliary.income)} />
            <Fig label="Expenses" value={fmt(v.auxiliary.expenses)} />
            <Fig label="Balance" value={fmt(v.auxiliary.balance)} cls={v.auxiliary.balance < 0 ? "text-rose-700" : "text-[#13734f]"} />
          </div>
        </section>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          <Spending title="Expenses from the budget" rows={v.church} fmt={fmt} />
          {v.ownSpend.length > 0 && <Spending title="Expenses from the department's own money" rows={v.ownSpend} fmt={fmt} />}
          {v.income.length > 0 && (
            <section className="card overflow-hidden">
              <h2 className="border-b border-line px-5 py-3.5 font-bold">Income</h2>
              <ul className="divide-y divide-line">
                {v.income.map((r) => (
                  <li key={r.id}><Link href={`/requests/${r.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-brand-50/40">
                    <span className="min-w-0 flex-1"><b className="block truncate text-sm">{r.title}</b><span className="text-xs text-muted">{r.refNo} · {date(r.date)}</span></span>
                    <b className="shrink-0 text-sm tabular-nums">{fmt(r.amount)}</b>
                  </Link></li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <aside className="space-y-6">
          <section className="card p-5">
            <h2 className="font-bold">Taken by month</h2>
            {top > 0 ? (
              <ul className="mt-3 space-y-1.5">
                {v.months.map((m, i) => (year < thisYear || i <= new Date().getUTCMonth()) && (
                  <li key={i} className="grid grid-cols-[34px_1fr_auto] items-center gap-2 text-xs" title={`${MONTHS[i]}: ${fmt(m)}`}>
                    <span className="text-muted">{MONTHS[i]!.slice(0, 3)}</span>
                    <span className="h-2.5"><span className="block h-full rounded-r bg-brand-500" style={{ width: `${(m / top) * 100}%` }} /></span>
                    <span className={`tabular-nums ${m ? "font-semibold" : "text-slate-300"}`}>{m ? fmt(m) : "—"}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">Nothing taken yet.</p>}
          </section>
          {v.lines.length > 0 && (
            <section className="card overflow-hidden">
              <h2 className="border-b border-line px-5 py-3.5 font-bold">What the budget is for</h2>
              <ul className="divide-y divide-line text-sm">
                {v.lines.map((l) => (
                  <li key={l.id} className="flex justify-between gap-3 px-5 py-2.5">
                    <span className="min-w-0">{l.description}{l.changed && <span className="ml-1.5 text-xs font-semibold text-violet-700">changed</span>}</span>
                    <b className="shrink-0 tabular-nums">{fmt(l.approved)}</b>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {v.adjustments.length > 0 && (
            <section className="card p-5">
              <h2 className="font-bold">Budget changes</h2>
              <ul className="mt-3 space-y-3 text-sm">
                {v.adjustments.map((a) => (
                  <li key={a.id}><b>{a.description}</b><p className="tabular-nums">{fmt(a.was)} → {fmt(a.now)}</p><p className="text-xs text-muted">{date(a.createdAt)} · {a.reason}</p></li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}

function Fig({ label, value, sub, cls = "" }: { label: string; value: string; sub?: string; cls?: string }) {
  return (
    <div className="min-w-0 bg-white p-4 sm:p-5">
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-0.5 break-words text-lg font-extrabold tabular-nums sm:text-xl ${cls}`}>{value}</p>
      {sub && <p className="text-xs text-muted">{sub}</p>}
    </div>
  );
}

function Spending({ title, rows, fmt }: { title: string; rows: SpendRow[]; fmt: (n: number) => string }) {
  return (
    <section className="card overflow-hidden">
      <h2 className="border-b border-line px-5 py-3.5 font-bold">{title}</h2>
      {rows.length === 0 ? <Empty title="No expenses yet">{""}</Empty> : (
        <ul className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/requests/${r.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-brand-50/40">
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-sm">{r.title}</b>
                  <span className="text-xs text-muted">{[r.refNo, date(r.date), r.account ?? r.by].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="shrink-0 text-right">
                  <b className="block text-sm tabular-nums">{fmt(r.amount)}</b>
                  <span className={`text-xs font-semibold ${r.waiting ? "text-amber-700" : r.paid ? "text-[#13734f]" : "text-brand-700"}`}>{r.waiting ? "Waiting" : r.paid ? "Paid" : "Approved"}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
