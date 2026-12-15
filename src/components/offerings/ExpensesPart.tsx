import Link from "next/link";
import { ChevronDown, Wallet } from "lucide-react";
import type { DepositsMonth, ExpenseCategory } from "@/lib/deposits";
import { Cells, dayMonth, WeekHeads } from "./SheetParts";

const ACCOUNT_COLORS = ["#2f6db5", "#b5654a", "#6a5d8a", "#2a9d8f", "#b08a3e", "#8a4f6a", "#4f8a8b"];

/** Money paid out, in the count sheet's sections, filterable by section and broken down by account */
export function ExpensesPart({ d, fmt, cat, hrefFor }: { d: DepositsMonth; fmt: (n: number) => string; cat: string | null; hrefFor: (cat: string | null) => string }) {
  const shown = d.expenseCategories.filter((c) => !cat || c.key === cat);
  const total = shown.reduce((n, c) => n + c.total, 0);
  const accounts = cat ? (shown[0]?.accounts ?? []) : d.expenseAccounts;
  const acctColor = (name: string) => ACCOUNT_COLORS[Math.max(0, d.expenseAccounts.findIndex((a) => a.name === name)) % ACCOUNT_COLORS.length]!;

  return (
    <>
      {/* section filter */}
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        <Chip href={hrefFor(null)} on={!cat} color="#0f2338" label="All expenses" value={fmt(d.expenseTotal)} />
        {d.expenseCategories.map((c) => (
          <Chip key={c.key} href={hrefFor(c.key)} on={cat === c.key} color={c.color} label={c.short} value={fmt(c.total)} muted={!c.total} />
        ))}
      </div>

      {/* by account */}
      <section className="card mb-5 p-4">
        <div className="mb-2.5 flex items-center gap-2">
          <Wallet size={16} className="text-muted" />
          <h3 className="flex-1 text-sm font-bold">Paid from</h3>
          <span className="font-extrabold tabular-nums">{fmt(total)}</span>
        </div>
        {accounts.length === 0 ? <p className="text-sm text-muted">Nothing paid out{cat ? " in this section" : ""} this month.</p> : (
          <>
            <div className="flex h-3 gap-[2px] overflow-hidden rounded-full bg-canvas">
              {accounts.map((a) => <span key={a.name} style={{ width: `${(a.total / Math.max(total, 1)) * 100}%`, background: acctColor(a.name) }} title={`${a.name}: ${fmt(a.total)}`} />)}
            </div>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {accounts.map((a) => (
                <li key={a.name} className="flex items-center gap-2 rounded-lg bg-canvas px-3 py-2 text-sm">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: acctColor(a.name) }} />
                  <span className="min-w-0 flex-1 truncate font-semibold">{a.name}</span>
                  <span className="text-xs text-muted">{Math.round((a.total / Math.max(total, 1)) * 100)}%</span>
                  <span className="font-bold tabular-nums">{fmt(a.total)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <div className="space-y-5">
        {shown.map((c) => <CategoryTable key={c.key} c={c} dates={d.dates} fmt={fmt} acctColor={acctColor} />)}
      </div>

      {!cat && d.expenseTotal > 0 && (
        <div className="mt-5 overflow-x-auto rounded-2xl bg-ink text-white">
          <table className="w-full min-w-[640px] text-sm">
            <tbody><tr>
              <td className="min-w-[200px] px-4 py-3 font-bold">Total paid out</td>
              {d.expenseCells.map((v, i) => <td key={i} className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums">{v ? fmt(v) : "—"}</td>)}
              <td className="whitespace-nowrap px-4 py-3 text-right text-base font-extrabold tabular-nums">{fmt(d.expenseTotal)}</td>
            </tr></tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Chip({ href, on, color, label, value, muted }: { href: string; on: boolean; color: string; label: string; value: string; muted?: boolean }) {
  return (
    <Link href={href} scroll={false}
      className={`flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold ring-1 transition ${on ? "text-white shadow-sm ring-transparent" : `bg-white ring-line hover:bg-canvas ${muted ? "text-muted" : "text-ink"}`}`}
      style={on ? { background: color } : undefined}>
      {!on && <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />}
      {label}
      <span className={`tabular-nums ${on ? "text-white/85" : "text-muted"}`}>{value}</span>
    </Link>
  );
}

function CategoryTable({ c, dates, fmt, acctColor }: { c: ExpenseCategory; dates: string[]; fmt: (n: number) => string; acctColor: (a: string) => string }) {
  return (
    <section className="card overflow-hidden" style={{ boxShadow: `inset 0 3px 0 ${c.color}` }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-3" style={{ background: `${c.color}0d` }}>
        <span className="h-3 w-3 rounded-full" style={{ background: c.color }} />
        <div className="min-w-0 flex-1">
          <h3 className="font-bold uppercase tracking-wide" style={{ color: c.color }}>{c.label}</h3>
          <p className="text-xs text-muted">{c.note} · {c.count} {c.count === 1 ? "payment" : "payments"}</p>
        </div>
        <span className="text-lg font-extrabold tabular-nums">{fmt(c.total)}</span>
      </div>
      {c.lines.length === 0 ? <p className="px-4 py-5 text-sm text-muted">Nothing paid out this month.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[660px] text-sm">
            <thead><tr className="border-b border-line bg-canvas/70 text-left">
              <th className="min-w-[220px] px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-muted">{c.key === "departmental" || c.key === "auxiliary" ? "Department" : "Item"}</th>
              <WeekHeads dates={dates} />
              <th className="px-4 py-2 text-right text-[11px] font-bold uppercase tracking-wider text-muted">Total</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {c.lines.map((l) => (
                <tr key={l.key} className="align-top hover:bg-canvas/30">
                  <td className="px-4 py-2.5">
                    <details className="group">
                      <summary className="flex cursor-pointer list-none items-center gap-1.5 font-semibold">
                        {l.label}
                        <ChevronDown size={13} className="text-muted transition group-open:rotate-180" />
                      </summary>
                      <ul className="mt-1.5 space-y-1 border-l-2 pl-2.5 text-xs" style={{ borderColor: `${c.color}55` }}>
                        {l.payments.map((p, i) => (
                          <li key={`${p.id}-${i}`} className="flex items-baseline gap-2">
                            <Link href={`/requests/${p.id}`} className="font-mono font-semibold text-brand-600 hover:underline">{p.refNo}</Link>
                            <span className="min-w-0 flex-1 truncate text-muted">{p.title} · {dayMonth(p.date)}</span>
                            <span className="tabular-nums">{fmt(p.amount)}</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                    <p className="mt-1 flex flex-wrap gap-1">
                      {l.accounts.map((a) => (
                        <span key={a} className="inline-flex items-center gap-1 rounded-full bg-canvas px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                          <span className="h-1.5 w-1.5 rounded-full" style={{ background: acctColor(a) }} />{a}
                        </span>
                      ))}
                    </p>
                  </td>
                  <Cells cells={l.cells} fmt={fmt} />
                  <td className="px-4 py-2.5 text-right font-bold tabular-nums">{fmt(l.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-line bg-canvas/60 font-bold">
              <tr>
                <td className="px-4 py-2.5">Total {c.short.toLowerCase()}</td>
                <Cells cells={c.cells} fmt={fmt} bold />
                <td className="px-4 py-2.5 text-right tabular-nums">{fmt(c.total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}
