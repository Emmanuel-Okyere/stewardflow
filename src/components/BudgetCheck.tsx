import { PiggyBank, TriangleAlert, Wallet } from "lucide-react";

export type BudgetPosition = { allocated: number | null; taken: number; waiting: number; auxiliary?: number | null };

/**
 * Where a department stands against its budget, with this request counted in: for whoever is raising it and
 * whoever approves it. Its own money on the Auxiliary account is separate and shown beside it.
 */
export function BudgetCheck({
  department, year, position: b, amount, currency, counted = false,
}: { department: string; year: number; position: BudgetPosition; amount: number; currency: string; /** already approved, so part of what is taken */ counted?: boolean }) {
  const fmt = (n: number) => new Intl.NumberFormat("en-GH", { style: "currency", currency }).format(n);
  const total = b.taken + amount;
  const left = b.allocated == null ? null : Math.round((b.allocated - total) * 100) / 100;
  const over = left != null && left < 0;
  const others = left != null && !over && left - b.waiting < 0;
  const pc = (n: number) => (b.allocated ? Math.min(100, Math.max(0, (n / b.allocated) * 100)) : 0);
  const Line = ({ label, value, cls = "" }: { label: string; value: string; cls?: string }) => (
    <div className={`flex justify-between gap-3 ${cls}`}><dt>{label}</dt><dd className="shrink-0 tabular-nums">{value}</dd></div>
  );
  return (
    <section className={`card p-5 ${over ? "ring-2 ring-rose-300" : ""}`} data-budget-check>
      <h2 className="flex items-center gap-2 font-bold"><Wallet size={17} /> Budget {year}</h2>
      <p className="text-sm text-muted">{department}</p>
      {b.allocated == null ? (
        <dl className="mt-3 space-y-1.5 text-sm">
          <p className="rounded-lg bg-amber-50 px-3 py-2 font-medium text-amber-900">No approved budget for {year}</p>
          <Line label="Taken so far" value={fmt(counted ? total : b.taken)} cls="text-muted" />
        </dl>
      ) : (
        <>
          <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-canvas" role="img" aria-label={`${b.allocated ? Math.round((total / b.allocated) * 100) : 100}% of the budget taken with this request`}>
            <span className={`h-full ${over ? "bg-rose-300" : "bg-brand-200"}`} style={{ width: `${pc(b.taken)}%` }} />
            <span className={`h-full ${over ? "bg-rose-600" : "bg-brand-600"}`} style={{ width: `${Math.min(pc(amount), 100 - pc(b.taken))}%` }} />
          </div>
          <dl className="mt-3 space-y-1.5 text-sm">
            <Line label="Allocated" value={fmt(b.allocated)} cls="text-muted" />
            <Line label={counted ? "Taken by other requests" : "Taken so far"} value={fmt(b.taken)} cls="text-muted" />
            <Line label="This request" value={fmt(amount)} />
            <Line label={over ? "Over budget by" : counted ? "Left" : "Left after this"} value={fmt(Math.abs(left!))} cls={`border-t border-line pt-1.5 text-base font-extrabold ${over ? "text-rose-700" : ""}`} />
          </dl>
          {over && <p className="mt-3 flex gap-2 rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-800"><TriangleAlert size={16} className="mt-0.5 shrink-0" /> {counted ? "This department is over its budget." : "This request goes over the budget."}</p>}
          {others && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Other requests waiting for approval ({fmt(b.waiting)}) would go over the budget.</p>}
        </>
      )}
      {b.auxiliary != null && (
        <p className="mt-3 flex items-center gap-2 border-t border-line pt-3 text-sm">
          <PiggyBank size={16} className="shrink-0 text-orange-600" /><span className="flex-1 text-muted">Auxiliary balance</span>
          <b className={`tabular-nums ${b.auxiliary < 0 ? "text-rose-700" : ""}`}>{fmt(b.auxiliary)}</b>
        </p>
      )}
    </section>
  );
}
