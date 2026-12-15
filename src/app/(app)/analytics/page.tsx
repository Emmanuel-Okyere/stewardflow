import Link from "next/link";
import { redirect } from "next/navigation";
import { Download, Wallet, TrendingDown, TrendingUp, Banknote, CheckCircle2, Clock, AlertTriangle, Minus, Scale } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { date, money } from "@/lib/format";
import { yearAnalytics } from "@/lib/analytics";
import { PageHeader } from "@/components/ui";
import { MonthlyChart, BudgetBullets } from "@/components/analytics/Charts";

export const metadata = { title: "Analytics" };

const CELL: Record<string, { label: string; cls: string; Icon: typeof CheckCircle2 }> = {
  DONE: { label: "Done", cls: "text-emerald-700", Icon: CheckCircle2 },
  DONE_LATE: { label: "Done (late)", cls: "text-amber-700", Icon: CheckCircle2 },
  SUBMITTED: { label: "Submitted", cls: "text-sky-700", Icon: Clock },
  SUBMITTED_LATE: { label: "Submitted late", cls: "text-amber-700", Icon: Clock },
  DRAFT: { label: "Draft", cls: "text-muted", Icon: Minus },
  MISSING: { label: "Not started", cls: "text-muted", Icon: Minus },
  OVERDUE: { label: "Overdue", cls: "text-rose-700", Icon: AlertTriangle },
};

function Kpi({ color, Icon, label, value, sub }: { color: string; Icon: typeof Wallet; label: string; value: string; sub: React.ReactNode }) {
  return (
    <div className="card relative min-w-0 overflow-hidden p-4 sm:p-5" style={{ boxShadow: `inset 0 3px 0 ${color}` }}>
      <div className="mb-2 flex items-start gap-2 text-sm font-semibold leading-tight text-muted"><Icon size={16} className="mt-px shrink-0" style={{ color }} /> <span>{label}</span></div>
      <p className="truncate text-lg font-extrabold tabular-nums sm:text-2xl">{value}</p>
      <p className="mt-1 text-xs text-muted">{sub}</p>
    </div>
  );
}

export default async function Analytics({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const user = await requireUser();
  if (!user.canViewReports) redirect("/dashboard");
  const org = await requireOrg();
  const now = new Date().getFullYear();
  const year = Number((await searchParams).year) || now;
  const a = await yearAnalytics(year);
  const cur = org.currency;
  const used = a.totals.budget ? Math.round((a.totals.spent / a.totals.budget) * 100) : null;
  const unpaidTotal = a.unpaid.reduce((s, r) => s + r.amount, 0);
  const net = a.totals.income - a.totals.spent;
  const activeRows = [...a.rows].filter((r) => r.budget || r.spent || r.income).sort((x, y) => y.spent - x.spent || y.income - x.income);
  const quietRows = a.rows.filter((r) => !r.budget && !r.spent && !r.income);
  const maxSpent = Math.max(1, ...activeRows.map((r) => r.spent));
  const anyBudget = a.totals.budget > 0; // no budgets yet: leave out the Budget and Used columns

  return (
    <>
      <PageHeader
        title="Analytics"
        subtitle="Budget, spending, income and submissions across the church"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <nav className="inline-flex rounded-xl bg-white p-1 shadow-sm ring-1 ring-line" aria-label="Year">
              {[now - 2, now - 1, now, now + 1].map((y) => (
                <Link key={y} href={`/analytics?year=${y}`} scroll={false}
                  className={`rounded-lg px-3 py-1.5 text-sm font-semibold tabular-nums transition ${y === year ? "bg-brand-600 text-white shadow" : "text-muted hover:bg-canvas hover:text-ink"}`}>
                  {y}
                </Link>
              ))}
            </nav>
            <details className="relative">
              <summary className="btn-secondary cursor-pointer list-none !py-2 [&::-webkit-details-marker]:hidden"><Download size={15} /> Export</summary>
              <div className="absolute right-0 z-20 mt-2 w-56 overflow-hidden rounded-xl border border-line bg-white py-1 text-sm shadow-lg">
                {[
                  ["departments", "Department summary"],
                  ["requests", "All requests"],
                  ["budget", "Budget lines"],
                  ["compliance", "Submissions"],
                ].map(([k, l]) => (
                  <a key={k} href={`/api/export/${k}?year=${year}`} className="flex items-center gap-2 px-3.5 py-2 hover:bg-canvas"><Download size={14} className="text-muted" /> {l} <span className="ml-auto text-[10px] font-bold text-muted">CSV</span></a>
                ))}
              </div>
            </details>
          </div>
        }
      />

      <section className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi color="#2a9d8f" Icon={TrendingUp} label="Income received" value={money(a.totals.income, cur)} sub="Confirmed by the treasury" />
        <Kpi color="#2f6db5" Icon={TrendingDown} label="Approved spending" value={money(a.totals.spent, cur)} sub={a.pending.count ? `${a.pending.count} more in approval (${money(a.pending.amount, cur)})` : "Nothing waiting in approval"} />
        <Kpi color={net < 0 ? "#c2410c" : "#7a5cc2"} Icon={Scale} label={net < 0 ? "Spent more than received" : "Received more than spent"} value={money(Math.abs(net), cur)} sub="Income minus approved spending" />
        {a.totals.budget ? (
          <div className="card relative overflow-hidden p-4 sm:p-5" style={{ boxShadow: `inset 0 3px 0 ${used! > 100 ? "#c2410c" : "#b08a3e"}` }}>
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-muted"><Wallet size={16} style={{ color: "#b08a3e" }} /> Budget used</div>
            <p className="text-lg font-extrabold tabular-nums sm:text-2xl">{used}%</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full" style={{ width: `${Math.min(100, used!)}%`, background: used! > 100 ? "#c2410c" : "#b08a3e" }} /></div>
            <p className="mt-1.5 text-xs text-muted">{money(a.totals.spent, cur)} of {money(a.totals.budget, cur)}</p>
          </div>
        ) : (
          <Kpi color="#b08a3e" Icon={Wallet} label="Approved budget" value="Not set" sub={<Link href="/plans" className="font-semibold text-brand-700 underline">Budget &amp; Programmes</Link>} />
        )}
      </section>

      {a.unpaid.length > 0 && (
        <Link href="#unpaid" className="mb-6 flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100">
          <Banknote size={18} className="shrink-0" />
          <span className="flex-1"><b>{a.unpaid.length} approved {a.unpaid.length === 1 ? "expense is" : "expenses are"} waiting for payment</b> ({money(unpaidTotal, cur)})</span>
          <span className="font-semibold">View</span>
        </Link>
      )}

      <div className="mb-6 grid gap-6 xl:grid-cols-[1.25fr_1fr]">
        <MonthlyChart data={a.months} currency={cur} year={year} />
        <BudgetBullets rows={a.rows.map((r) => ({ id: r.dept.id, name: r.dept.name, color: r.dept.color, budget: r.budget, spent: r.spent }))} currency={cur} year={year} />
      </div>

      <section className="card mb-6 overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-3.5">
          <h2 className="flex-1 font-bold">Departments</h2>
          <span className="text-xs text-muted">{activeRows.length} with activity in {year}</span>
        </div>
        {activeRows.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted">No department activity for {year} yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px]">
              <thead className="bg-canvas/70"><tr><th className="th">Department</th>{anyBudget && <th className="th text-right">Budget</th>}<th className="th">Spent</th>{anyBudget && <th className="th text-right">Used</th>}<th className="th text-right">Income</th></tr></thead>
              <tbody className="divide-y divide-line">
                {activeRows.map((r) => {
                  const pct = r.budget ? Math.round((r.spent / r.budget) * 100) : null;
                  return (
                    <tr key={r.dept.id} className="hover:bg-canvas/50">
                      <td className="td font-semibold"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: r.dept.color }} />{r.dept.name}</td>
                      {anyBudget && <td className="td text-right tabular-nums text-muted">{r.budget ? money(r.budget, cur) : "—"}</td>}
                      <td className="td">
                        <div className="flex items-center gap-2">
                          <span className="w-28 shrink-0 text-right tabular-nums">{r.spent ? money(r.spent, cur) : <span className="text-muted">—</span>}</span>
                          <span className="hidden h-1.5 w-28 shrink-0 overflow-hidden rounded-full bg-canvas sm:block"><span className="block h-full rounded-full" style={{ width: `${(r.spent / maxSpent) * 100}%`, background: "#2f6db5" }} /></span>
                        </div>
                      </td>
                      {anyBudget && <td className={`td text-right font-semibold tabular-nums ${pct != null && pct > 100 ? "text-rose-700" : "text-muted"}`}>{pct != null ? `${pct}%` : "—"}{pct != null && pct > 100 && " ▲"}</td>}
                      <td className="td text-right tabular-nums" style={r.income ? { color: "#1f7a6f", fontWeight: 600 } : undefined}>{r.income ? money(r.income, cur) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr className="bg-canvas/70 font-bold"><td className="td">Total</td>{anyBudget && <td className="td text-right tabular-nums">{money(a.totals.budget, cur)}</td>}<td className="td"><span className="inline-block w-28 text-right tabular-nums">{money(a.totals.spent, cur)}</span></td>{anyBudget && <td className="td text-right tabular-nums">{used != null ? `${used}%` : "—"}</td>}<td className="td text-right tabular-nums">{money(a.totals.income, cur)}</td></tr></tfoot>
            </table>
          </div>
        )}
        {quietRows.length > 0 && (
          <details className="border-t border-line">
            <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-muted hover:text-ink">{quietRows.length} departments with no budget, spending or income in {year}</summary>
            <p className="px-5 pb-4 text-sm text-muted">{quietRows.map((r) => r.dept.name).join(" · ")}</p>
          </details>
        )}
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <h2 className="font-bold">Plan and report submissions</h2>
          </div>
          {a.compliance.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">No planning cycles for {year}.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-brand-50/40">
                  <tr>
                    <th className="th">Department</th>
                    {a.compliance.map((c) => <th key={c.id} className="th whitespace-nowrap" title={`Due ${date(c.dueAt)}`}>{c.title.replace(" Budget & Programmes", " Plan")}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {a.departments.map((d) => (
                    <tr key={d.id}>
                      <td className="td whitespace-nowrap font-semibold">{d.name}</td>
                      {a.compliance.map((c) => {
                        const st = CELL[c.cells[d.id] ?? "MISSING"]!;
                        return (
                          <td key={c.id} className={`td whitespace-nowrap text-xs font-semibold ${st.cls}`}>
                            <span className="inline-flex items-center gap-1"><st.Icon size={13} /> {st.label}</span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section id="unpaid" className="card scroll-mt-6 overflow-hidden">
          <div className="border-b border-line px-5 py-3.5">
            <h2 className="font-bold">Approved, payment not recorded</h2>
            <p className="text-xs text-muted">{a.pending.count} more expense{a.pending.count === 1 ? "" : "s"} ({money(a.pending.amount, cur)}) still in approval</p>
          </div>
          {a.unpaid.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">Every approved expense has a payment recorded.</p>
          ) : (
            <ul className="divide-y divide-line">
              {a.unpaid.map((r) => (
                <li key={r.id}>
                  <Link href={`/requests/${r.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-brand-50/40">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{r.title}</span>
                      <span className="block text-xs text-muted">{r.refNo} · {r.department.name} · approved {date(r.completedAt)}</span>
                    </span>
                    <span className="text-sm font-bold tabular-nums">{money(r.amount, cur)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
