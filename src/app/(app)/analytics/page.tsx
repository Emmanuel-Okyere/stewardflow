import Link from "next/link";
import { redirect } from "next/navigation";
import { Download, Wallet, TrendingDown, TrendingUp, Banknote, CheckCircle2, Clock, AlertTriangle, Minus } from "lucide-react";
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

  const tiles = [
    { label: "Approved budget", value: money(a.totals.budget, cur), sub: `${year} final plans`, Icon: Wallet },
    { label: "Spent", value: money(a.totals.spent, cur), sub: used != null ? `${used}% of budget` : "No approved budget", Icon: TrendingDown },
    { label: "Income received", value: money(a.totals.income, cur), sub: "Confirmed by the treasury", Icon: TrendingUp },
    { label: "Payments to record", value: money(unpaidTotal, cur), sub: `${a.unpaid.length} approved, not yet paid`, Icon: Banknote },
  ];

  return (
    <>
      <PageHeader
        title="Analytics"
        subtitle="Budget, spending, income and submissions across the church"
        actions={
          <form className="flex gap-2">
            <select name="year" defaultValue={year} className="input !w-auto">
              {[now + 1, now, now - 1, now - 2].map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <button className="btn-secondary">Show</button>
          </form>
        }
      />

      <section className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="card p-4 sm:p-5">
            <t.Icon size={18} className="mb-2 text-brand-600" />
            <p className="truncate text-lg font-extrabold tabular-nums sm:text-2xl">{t.value}</p>
            <p className="text-sm font-medium">{t.label}</p>
            <p className="text-xs text-muted">{t.sub}</p>
          </div>
        ))}
      </section>

      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <MonthlyChart data={a.months} currency={cur} />
        <BudgetBullets rows={a.rows.map((r) => ({ id: r.dept.id, name: r.dept.name, budget: r.budget, spent: r.spent }))} currency={cur} />
      </div>

      <section className="card mb-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <h2 className="font-bold">Departments</h2>
          <div className="flex flex-wrap gap-2 text-sm">
            <a href={`/api/export/departments?year=${year}`} className="btn-secondary !py-1.5"><Download size={14} /> Summary CSV</a>
            <a href={`/api/export/requests?year=${year}`} className="btn-secondary !py-1.5"><Download size={14} /> Requests CSV</a>
            <a href={`/api/export/budget?year=${year}`} className="btn-secondary !py-1.5"><Download size={14} /> Budget lines CSV</a>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px]">
            <thead className="bg-brand-50/40"><tr><th className="th">Department</th><th className="th text-right">Budget</th><th className="th text-right">Spent</th><th className="th text-right">Used</th><th className="th text-right">Income</th></tr></thead>
            <tbody className="divide-y divide-line">
              {a.rows.map((r) => {
                const pct = r.budget ? Math.round((r.spent / r.budget) * 100) : null;
                return (
                  <tr key={r.dept.id}>
                    <td className="td font-semibold"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: r.dept.color }} />{r.dept.name}</td>
                    <td className="td text-right tabular-nums">{r.budget ? money(r.budget, cur) : "—"}</td>
                    <td className="td text-right tabular-nums">{money(r.spent, cur)}</td>
                    <td className={`td text-right font-semibold tabular-nums ${pct != null && pct > 100 ? "text-rose-700" : ""}`}>{pct != null ? `${pct}%` : "—"}{pct != null && pct > 100 && " ▲"}</td>
                    <td className="td text-right tabular-nums">{money(r.income, cur)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot><tr className="bg-brand-50/60 font-bold"><td className="td">Total</td><td className="td text-right tabular-nums">{money(a.totals.budget, cur)}</td><td className="td text-right tabular-nums">{money(a.totals.spent, cur)}</td><td className="td text-right tabular-nums">{used != null ? `${used}%` : "—"}</td><td className="td text-right tabular-nums">{money(a.totals.income, cur)}</td></tr></tfoot>
          </table>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <h2 className="font-bold">Submissions</h2>
            <a href={`/api/export/compliance?year=${year}`} className="text-sm font-semibold text-brand-600 hover:underline">CSV</a>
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

        <section className="card overflow-hidden">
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
