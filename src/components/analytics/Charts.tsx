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
export function MonthlyChart({ data, currency }: { data: { month: string; spent: number; income: number }[]; currency: string }) {
  const fmt = useMoney(currency);
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = niceMax(Math.max(...data.flatMap((d) => [d.spent, d.income])));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const H = 200;

  return (
    <section className="card p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-bold">Spending and income by month</h2>
          <div className="mt-1.5 flex gap-4 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: SPEND }} /> Approved spending</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: INCOME }} /> Income received</span>
          </div>
        </div>
        <ViewToggle table={table} setTable={setTable} />
      </div>
      {table ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="py-1.5">Month</th><th className="py-1.5 text-right">Spending</th><th className="py-1.5 text-right">Income</th></tr></thead>
            <tbody className="divide-y divide-line">
              {data.map((d) => <tr key={d.month}><td className="py-1.5">{d.month}</td><td className="py-1.5 text-right tabular-nums">{fmt(d.spent)}</td><td className="py-1.5 text-right tabular-nums">{fmt(d.income)}</td></tr>)}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative flex gap-2">
          <div className="flex w-12 shrink-0 flex-col-reverse justify-between text-right text-[10px] text-muted" style={{ height: H }}>
            {ticks.map((t) => <span key={t} className="-translate-y-1/2 leading-none">{fmt(t, true)}</span>)}
          </div>
          <div className="relative flex-1 overflow-x-auto">
            <div className="relative min-w-[420px]" style={{ height: H + 22 }}>
              {ticks.map((t) => (
                <div key={t} className="absolute inset-x-0 border-t border-line/70" style={{ bottom: 22 + (t / max) * H }} />
              ))}
              <div className="absolute inset-x-0 bottom-0 flex" style={{ height: H + 22 }}>
                {data.map((d, i) => (
                  <div
                    key={d.month}
                    className="relative flex flex-1 flex-col justify-end"
                    onMouseEnter={() => setHover(i)}
                    onMouseLeave={() => setHover(null)}
                  >
                    <div className={`absolute inset-x-0.5 top-0 bottom-[22px] rounded ${hover === i ? "bg-brand-50/70" : ""}`} />
                    <div className="relative flex h-[200px] items-end justify-center gap-[2px]">
                      <div className="w-[38%] max-w-4 rounded-t" style={{ height: `${(d.spent / max) * 100}%`, background: SPEND, minHeight: d.spent ? 2 : 0 }} />
                      <div className="w-[38%] max-w-4 rounded-t" style={{ height: `${(d.income / max) * 100}%`, background: INCOME, minHeight: d.income ? 2 : 0 }} />
                    </div>
                    <span className="relative mt-1.5 h-4 text-center text-[11px] text-muted">{d.month}</span>
                    {hover === i && (
                      <div className={`pointer-events-none absolute bottom-[200px] z-10 w-44 rounded-lg border border-line bg-white p-2.5 text-xs shadow-lg ${i > 8 ? "right-0" : "left-1/2 -translate-x-1/2"}`}>
                        <p className="mb-1 font-bold">{d.month}</p>
                        <p className="flex justify-between gap-2"><span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: SPEND }} />Spending</span><b className="tabular-nums">{fmt(d.spent)}</b></p>
                        <p className="flex justify-between gap-2"><span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: INCOME }} />Income</span><b className="tabular-nums">{fmt(d.income)}</b></p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/** Bullet bars: approved budget as the track, spending as the bar; overspend flagged with a label */
export function BudgetBullets({
  rows, currency,
}: { rows: { id: string; name: string; budget: number; spent: number }[]; currency: string }) {
  const fmt = useMoney(currency);
  const [hover, setHover] = useState<string | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...rows.flatMap((r) => [r.budget, r.spent]));
  const shown = rows.filter((r) => r.budget > 0 || r.spent > 0);

  return (
    <section className="card p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-bold">Budget used by department</h2>
          <div className="mt-1.5 flex flex-wrap gap-4 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-brand-100" /> Approved budget</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm" style={{ background: SPEND }} /> Spent</span>
          </div>
        </div>
        <ViewToggle table={table} setTable={setTable} />
      </div>
      {shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">No approved budgets or spending yet this year.</p>
      ) : table ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="py-1.5">Department</th><th className="py-1.5 text-right">Budget</th><th className="py-1.5 text-right">Spent</th><th className="py-1.5 text-right">Used</th></tr></thead>
            <tbody className="divide-y divide-line">
              {shown.map((r) => (
                <tr key={r.id}><td className="py-1.5">{r.name}</td><td className="py-1.5 text-right tabular-nums">{r.budget ? fmt(r.budget) : "—"}</td><td className="py-1.5 text-right tabular-nums">{fmt(r.spent)}</td><td className="py-1.5 text-right tabular-nums">{r.budget ? `${Math.round((r.spent / r.budget) * 100)}%` : "—"}</td></tr>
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
              <li key={r.id} className="relative" onMouseEnter={() => setHover(r.id)} onMouseLeave={() => setHover(null)}>
                <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate font-semibold">{r.name}</span>
                  <span className="shrink-0 tabular-nums text-muted">
                    {fmt(r.spent)} <span className="text-xs">of {r.budget ? fmt(r.budget) : "no budget"}</span>
                    {over && <span className="ml-1.5 text-xs font-bold" style={{ color: CRITICAL }}>▲ over by {fmt(r.spent - r.budget)}</span>}
                  </span>
                </div>
                <div className={`relative h-3.5 rounded ${hover === r.id ? "ring-2 ring-brand-200" : ""}`}>
                  <div className="absolute inset-y-0 left-0 rounded bg-brand-100" style={{ width: `${(r.budget / max) * 100}%` }} />
                  <div className="absolute left-0 top-[3px] h-[8px] rounded" style={{ width: `${(r.spent / max) * 100}%`, background: over ? CRITICAL : SPEND, minWidth: r.spent ? 2 : 0 }} />
                </div>
                {hover === r.id && (
                  <div className="pointer-events-none absolute right-0 top-full z-10 mt-1 w-52 rounded-lg border border-line bg-white p-2.5 text-xs shadow-lg">
                    <p className="font-bold">{r.name}</p>
                    <p className="flex justify-between"><span>Approved budget</span><b className="tabular-nums">{r.budget ? fmt(r.budget) : "—"}</b></p>
                    <p className="flex justify-between"><span>Spent</span><b className="tabular-nums">{fmt(r.spent)}</b></p>
                    <p className="flex justify-between"><span>Used</span><b className="tabular-nums">{pct != null ? `${pct}%` : "—"}</b></p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
