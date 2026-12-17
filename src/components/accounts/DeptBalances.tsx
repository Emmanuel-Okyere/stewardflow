"use client";
import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Search, Users, X } from "lucide-react";
import { money } from "@/lib/format";

export type BalanceRow = { key: string; name: string; opening: number; income: number; expenses: number; balance: number; general: boolean; used: number };

const LIMIT = 8;

/**
 * Departmental balances on the Auxiliary account. With many departments it shows the eight largest balances
 * (plus every department below zero and the account's own line), with Show all, a search box and a below-zero filter.
 * The Total always covers every department.
 */
export function DeptBalances({ rows, totals, totalUsed, currency, year, accountName }: {
  rows: BalanceRow[]; totals: { broughtForward: number; income: number; expenditure: number; balance: number }; totalUsed: number;
  currency: string; year: number; accountName: string;
}) {
  const fmt = (n: number) => money(n, currency);
  const [all, setAll] = useState(false);
  const [query, setQuery] = useState("");
  const [onlyBelow, setOnlyBelow] = useState(false);

  const depts = rows.filter((r) => !r.general);
  const deptCount = depts.length;
  const belowZero = depts.filter((r) => r.balance < 0).length;
  const folding = deptCount > LIMIT + 2;
  const searchable = deptCount > 0;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) return rows.filter((r) => r.name.toLowerCase().includes(q));
    if (onlyBelow) return rows.filter((r) => r.balance < 0);
    if (!folding || all) return rows;
    const keep = new Set([...rows].filter((r) => !r.general).sort((a, b) => b.balance - a.balance).slice(0, LIMIT).map((r) => r.key));
    return rows.filter((r) => r.general || r.balance < 0 || keep.has(r.key));
  }, [rows, query, onlyBelow, folding, all]);
  const hidden = rows.length - shown.length;

  return (
    <section className="@container card overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-4">
        <Users size={18} className="text-orange-600" />
        <h2 className="text-lg font-bold">Departmental balances</h2>
        <div className="ml-auto flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">{deptCount} department{deptCount === 1 ? "" : "s"}</span>
          {belowZero > 0 && (
            <button type="button" onClick={() => { setQuery(""); setOnlyBelow((x) => !x); }}
              className={`rounded-full px-2.5 py-1 ring-1 transition ${onlyBelow ? "bg-rose-600 text-white ring-rose-600" : "bg-rose-50 text-rose-700 ring-rose-200 hover:bg-rose-100"}`}
              title={onlyBelow ? "Show every department" : "Show only departments below zero"}>
              {belowZero} below zero
            </button>
          )}
        </div>
        {searchable && (
          <div className="relative w-full">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input value={query} onChange={(e) => { setQuery(e.target.value); setOnlyBelow(false); }} placeholder={`Find a department (${deptCount})`}
              className="input h-9 w-full pl-9 text-sm" aria-label="Find a department" />
            {query && <button type="button" onClick={() => setQuery("")} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted hover:bg-slate-100 hover:text-ink" aria-label="Clear search"><X size={14} /></button>}
          </div>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="px-5 py-5 text-sm text-muted">Nothing on this account for {year} yet. Departments&apos; confirmed income and expenses paid from {accountName} show here.</p>
      ) : (
        <>
          {/* phones: one card per department */}
          <ul className="divide-y divide-slate-100 @3xl:hidden">
            {shown.map((b) => (
              <li key={b.key} className="px-4 py-3">
                <div className="flex items-end justify-between gap-3">
                  <span className="min-w-0 truncate font-semibold">{b.name}</span>
                  <span className="text-right">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted">Balance</span>
                <span className={`whitespace-nowrap font-bold tabular-nums ${b.balance < 0 ? "text-rose-700" : "text-ink"}`}>{fmt(b.balance)}</span>
              </span>
                </div>
                <dl className="mt-2 grid grid-cols-1 gap-1.5 text-[11px] @sm:grid-cols-3 @sm:gap-2">
                  <div className="flex justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5 @sm:block"><dt className="text-muted">Brought fwd</dt><dd className="font-semibold tabular-nums text-slate-700">{b.opening ? fmt(b.opening) : "—"}</dd></div>
                  <div className="flex justify-between gap-2 rounded-lg bg-emerald-50 px-2 py-1.5 @sm:block"><dt className="text-emerald-700/80">Income</dt><dd className="font-semibold tabular-nums text-emerald-700">{b.income ? fmt(b.income) : "—"}</dd></div>
                  <div className="flex justify-between gap-2 rounded-lg bg-rose-50 px-2 py-1.5 @sm:block"><dt className="text-rose-700/80">Expenses</dt><dd className="font-semibold tabular-nums text-rose-700">{b.expenses ? fmt(b.expenses) : "—"}</dd></div>
                </dl>
                <UsedBar used={b.used} />
              </li>
            ))}
          </ul>

          {/* wider screens: the sheet's table */}
          <div className="hidden overflow-x-auto @3xl:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-[11px] uppercase tracking-wide text-muted">
                  <th className="px-5 py-2.5 text-left">Department</th>
                  <th className="px-4 py-2.5 text-right">Brought fwd</th>
                  <th className="px-4 py-2.5 text-right">Income</th>
                  <th className="px-4 py-2.5 text-right">Expenses</th>
                  <th className="px-4 py-2.5 text-right">Balance</th>
                  <th className="hidden w-48 px-5 py-2.5 text-left @5xl:table-cell">Spent of what they had</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((b) => (
                  <tr key={b.key} className={`border-t border-slate-100 ${b.general ? "bg-slate-50/60" : "hover:bg-slate-50/60"}`}>
                    <td className="px-5 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${b.balance < 0 ? "bg-rose-500" : b.general ? "bg-slate-400" : "bg-orange-400"}`} />
                        <span className="whitespace-nowrap font-semibold">{b.name}</span>
                        {b.general && <span className="text-xs text-muted">(interest, deposits, charges)</span>}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-muted">{b.opening ? fmt(b.opening) : "—"}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-emerald-700">{b.income ? fmt(b.income) : "—"}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-rose-700">{b.expenses ? fmt(b.expenses) : "—"}</td>
                    <td className={`whitespace-nowrap px-4 py-2.5 text-right font-bold tabular-nums ${b.balance < 0 ? "text-rose-700" : "text-ink"}`}>{fmt(b.balance)}</td>
                    <td className="hidden px-5 py-2.5 @5xl:table-cell"><UsedBar used={b.used} /></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-orange-50 font-bold">
                  <td className="px-5 py-3">Total</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{fmt(totals.broughtForward)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-emerald-800">{fmt(totals.income)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-rose-800">{fmt(totals.expenditure)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{fmt(totals.balance)}</td>
                  <td className="hidden px-5 py-3 @5xl:table-cell"><UsedBar used={totalUsed} /></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
      {rows.length > 0 && shown.length === 0 && (
        <p className="px-5 py-5 text-sm text-muted">No department matches &quot;{query}&quot;.</p>
      )}
      {folding && !query && !onlyBelow && (
        <button type="button" onClick={() => setAll((x) => !x)}
          className="flex w-full items-center justify-center gap-1.5 border-t border-slate-100 bg-slate-50/60 px-5 py-2.5 text-sm font-semibold text-orange-700 hover:bg-orange-50">
          {all ? <>Show fewer <ChevronUp size={15} /></> : <>Show all {deptCount} departments <span className="font-normal text-muted">({hidden} more)</span> <ChevronDown size={15} /></>}
        </button>
      )}
    </section>
  );
}

/** Share of what a department had that it has spent: green while there is money left, red once it is overspent */
function UsedBar({ used }: { used: number }) {
  if (!used) return <div className="mt-2 text-[11px] text-muted @3xl:mt-0">Nothing spent</div>;
  const over = used > 1;
  const pct = Math.min(100, used * 100);
  const label = !Number.isFinite(used) ? "Spent with nothing in" : over ? `Overspent by ${Math.round((used - 1) * 100)}%` : `${used < 0.01 ? "<1" : Math.round(used * 100)}% spent`;
  return (
    <div className="mt-2 flex items-center gap-2 @3xl:mt-0">
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-emerald-100">
        <i className={`block h-full rounded-full ${over ? "bg-rose-500" : "bg-amber-400"}`} style={{ width: `${pct}%` }} />
      </span>
      <span className={`whitespace-nowrap text-[11px] font-semibold ${over ? "text-rose-700" : "text-muted"}`}>{label}</span>
    </div>
  );
}
