"use client";
import { useState } from "react";
import { Table2, BarChart3 } from "lucide-react";

/* Validated pair (light surface): spending #2f6db5, income #2a9d8f. Over-budget uses the critical status red with a label. */
const SPEND = "#2f6db5";
const INCOME = "#2a9d8f";
const CRITICAL = "#c2410c";

/** Deterministic money text (identical on server and browser, so hydration never mismatches) */
const useMoney = (currency: string) => (n: number, compact = false) => {
  const sym = currency === "GHS" ? "GH₵" : `${currency} `;
  const sign = n < 0 ? "-" : "";
  const v = Math.abs(n);
  if (compact) {
    const [div, unit] = v >= 1e6 ? [1e6, "M"] : v >= 1e3 ? [1e3, "K"] : [1, ""];
    const x = v / div;
    return `${sign}${sym}${Number.isInteger(x) ? x : x.toFixed(1)}${unit}`;
  }
  const [whole, dec] = v.toFixed(2).split(".");
  return `${sign}${sym}${whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${dec}`;
};

function niceMax(v: number) {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p / (v / p > 5 ? 2 : 1)) * p * (v / p > 5 ? 2 : 1);
}

function ViewToggle({ table, setTable }: { table: boolean; setTable: (v: boolean) => void }) {
  return (
    <div className="inline-flex rounded-lg bg-canvas p-0.5 text-xs font-semibold">
      <button type="button" onClick={() => setTable(false)} className={`inline-flex items-center gap-1 rounded-md px-2 py-1 ${!table ? "bg-white shadow-sm" : "text-muted"}`}><BarChart3 size={13} /> Chart</button>
      <button type="button" onClick={() => setTable(true)} className={`inline-flex items-center gap-1 rounded-md px-2 py-1 ${table ? "bg-white shadow-sm" : "text-muted"}`}><Table2 size={13} /> Table</button>
    </div>
  );
}

/** Grouped columns: spending and income per month, one shared axis */
export function MonthlyChart({ data, currency, year }: { data: { month: string; spent: number; income: number }[]; currency: string; year: number }) {
  const fmt = useMoney(currency);
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = niceMax(Math.max(...data.flatMap((d) => [d.spent, d.income])));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const H = 220;
  const active = data.filter((d) => d.spent || d.income);
  const best = [...data].sort((a, b) => b.income - a.income)[0];
  const sumIn = data.reduce((s, d) => s + d.income, 0);
  const sumOut = data.reduce((s, d) => s + d.spent, 0);

  return (
    <section className="card p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-bold">Money in and out, {year}</h2>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: INCOME }} /> Income received <b className="tabular-nums text-ink">{fmt(sumIn)}</b></span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SPEND }} /> Approved spending <b className="tabular-nums text-ink">{fmt(sumOut)}</b></span>
          </div>
        </div>
        <ViewToggle table={table} setTable={setTable} />
      </div>
      {active.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted">Nothing recorded for {year} yet.</p>
      ) : table ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="py-1.5">Month</th><th className="py-1.5 text-right">Income</th><th className="py-1.5 text-right">Spending</th><th className="py-1.5 text-right">Difference</th></tr></thead>
            <tbody className="divide-y divide-line">
              {data.map((d) => (
                <tr key={d.month} className={d.spent || d.income ? "" : "text-muted/60"}>
                  <td className="py-1.5">{d.month}</td>
                  <td className="py-1.5 text-right tabular-nums">{fmt(d.income)}</td>
                  <td className="py-1.5 text-right tabular-nums">{fmt(d.spent)}</td>
                  <td className={`py-1.5 text-right font-semibold tabular-nums ${d.income - d.spent < 0 ? "text-rose-700" : ""}`}>{fmt(d.income - d.spent)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="relative flex gap-2">
            <div className="relative w-11 shrink-0 text-right text-[10px] text-muted" style={{ height: H + 24 }}>
              {ticks.map((t) => <span key={t} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: 24 + (t / max) * H }}>{fmt(t, true)}</span>)}
            </div>
            <div className="relative min-w-0 flex-1 overflow-x-auto">
              <div className="relative min-w-[380px]" style={{ height: H + 24 }}>
                {ticks.map((t) => (
                  <div key={t} className={`absolute inset-x-0 border-t ${t === 0 ? "border-line" : "border-dashed border-line/70"}`} style={{ bottom: 24 + (t / max) * H }} />
                ))}
                <div className="absolute inset-x-0 bottom-0 flex" style={{ height: H + 24 }}>
                  {data.map((d, i) => {
                    const empty = !d.spent && !d.income;
                    return (
                      <div
                        key={d.month}
                        className="relative flex flex-1 flex-col justify-end"
                        onMouseEnter={() => setHover(i)}
                        onMouseLeave={() => setHover(null)}
                      >
                        <div className={`absolute inset-x-0.5 top-0 bottom-[24px] rounded-md transition ${hover === i ? "bg-brand-50" : ""}`} />
                        <div className="relative flex items-end justify-center gap-[3px]" style={{ height: H }}>
                          <div className="w-[34%] max-w-5 rounded-t-[4px]" style={{ height: `${(d.income / max) * 100}%`, background: INCOME, minHeight: d.income ? 3 : 0 }} />
                          <div className="w-[34%] max-w-5 rounded-t-[4px]" style={{ height: `${(d.spent / max) * 100}%`, background: SPEND, minHeight: d.spent ? 3 : 0 }} />
                        </div>
                        <span className={`relative mt-1.5 h-4 text-center text-[11px] ${empty ? "text-muted/50" : "font-semibold text-muted"}`}>{d.month}</span>
                        {hover === i && !empty && (
                          <div className={`pointer-events-none absolute bottom-[calc(100%-24px)] z-10 w-48 rounded-xl border border-line bg-white p-3 text-xs shadow-lg ${i > 7 ? "right-0" : i < 2 ? "left-0" : "left-1/2 -translate-x-1/2"}`}>
                            <p className="mb-1.5 font-bold">{d.month} {year}</p>
                            <p className="flex justify-between gap-2"><span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: INCOME }} />Income</span><b className="tabular-nums">{fmt(d.income)}</b></p>
                            <p className="flex justify-between gap-2"><span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: SPEND }} />Spending</span><b className="tabular-nums">{fmt(d.spent)}</b></p>
                            <p className="mt-1 flex justify-between gap-2 border-t border-line pt-1"><span>Difference</span><b className={`tabular-nums ${d.income - d.spent < 0 ? "text-rose-700" : "text-emerald-700"}`}>{fmt(d.income - d.spent)}</b></p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
          {best && best.income > 0 && (
            <p className="mt-3 text-xs text-muted">Most income came in <b className="text-ink">{best.month}</b> ({fmt(best.income)}). Hover a month for its figures.</p>
          )}
        </>
      )}
    </section>
  );
}

/**
 * Spending by department. With approved budgets: budget as the track, spending as the bar (overspend flagged).
 * Without: departments ranked by spending, each with its share of the total.
 */
export function BudgetBullets({
  rows, currency, year,
}: { rows: { id: string; name: string; color: string; budget: number; spent: number }[]; currency: string; year: number }) {
  const fmt = useMoney(currency);
  const [table, setTable] = useState(false);
  const shown = rows.filter((r) => r.budget > 0 || r.spent > 0).sort((a, b) => b.budget - a.budget || b.spent - a.spent);
  const hasBudget = shown.some((r) => r.budget > 0);
  const max = Math.max(1, ...shown.flatMap((r) => [r.budget, r.spent]));
  const tBudget = shown.reduce((s, r) => s + r.budget, 0);
  const tSpent = shown.reduce((s, r) => s + r.spent, 0);

  return (
    <section className="card p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-bold">Budget and expenses, {year}</h2>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-brand-100 ring-1 ring-inset ring-brand-200" /> Approved budget <b className="tabular-nums text-ink">{fmt(tBudget)}</b></span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm" style={{ background: SPEND }} /> Spent <b className="tabular-nums text-ink">{fmt(tSpent)}</b></span>
          </div>
        </div>
        <ViewToggle table={table} setTable={setTable} />
      </div>
      {!hasBudget && shown.length > 0 && (
        <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          No budgets approved for {year} yet. Spending is shown against an empty budget until plans are approved in{" "}
          <a href="/plans" className="font-semibold underline">Budget &amp; Programmes</a>.
        </p>
      )}
      {shown.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted">No budgets or spending recorded for {year} yet.</p>
      ) : table ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="py-1.5">Department</th><th className="py-1.5 text-right">Budget</th><th className="py-1.5 text-right">Spent</th><th className="py-1.5 text-right">Left</th><th className="py-1.5 text-right">Used</th></tr></thead>
            <tbody className="divide-y divide-line">
              {shown.map((r) => (
                <tr key={r.id}>
                  <td className="py-1.5">{r.name}</td>
                  <td className="py-1.5 text-right tabular-nums">{r.budget ? fmt(r.budget) : "—"}</td>
                  <td className="py-1.5 text-right tabular-nums">{fmt(r.spent)}</td>
                  <td className="py-1.5 text-right tabular-nums">{r.budget ? fmt(r.budget - r.spent) : "—"}</td>
                  <td className="py-1.5 text-right tabular-nums">{r.budget ? `${Math.round((r.spent / r.budget) * 100)}%` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="space-y-3.5">
          {shown.map((r) => {
            const over = r.budget > 0 && r.spent > r.budget;
            const pct = r.budget ? Math.round((r.spent / r.budget) * 100) : null;
            return (
              <li key={r.id}>
                <div className="mb-1 flex items-baseline gap-2 text-sm">
                  <span className="h-2 w-2 shrink-0 translate-y-[-1px] rounded-full" style={{ background: r.color }} />
                  <span className="min-w-0 flex-1 truncate font-semibold">{r.name}</span>
                  <span className="shrink-0 font-bold tabular-nums">{fmt(r.spent)}</span>
                  <span className={`w-12 shrink-0 text-right text-xs font-semibold tabular-nums ${over ? "" : "text-muted"}`} style={over ? { color: CRITICAL } : undefined}>
                    {pct != null ? `${pct}%` : "—"}
                  </span>
                </div>
                <div className="relative h-2.5 overflow-hidden rounded-full bg-canvas">
                  <div className="absolute inset-y-0 left-0 rounded-full bg-brand-100" style={{ width: `${(r.budget / max) * 100}%` }} />
                  <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(Math.min(r.spent, max) / max) * 100}%`, background: over ? CRITICAL : SPEND, minWidth: r.spent ? 4 : 0 }} />
                </div>
                <p className="mt-0.5 text-[11px] text-muted">
                  {r.budget ? <>of {fmt(r.budget)} budget · {fmt(Math.max(0, r.budget - r.spent))} left</> : "No approved budget"}
                  {over && <b className="ml-1.5" style={{ color: CRITICAL }}>▲ over by {fmt(r.spent - r.budget)}</b>}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
