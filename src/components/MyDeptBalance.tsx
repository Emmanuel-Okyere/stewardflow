import Link from "next/link";
import { ArrowRight, PiggyBank } from "lucide-react";
import { auxiliaryAccount, loadAuxiliary } from "@/lib/auxiliary";
import { money } from "@/lib/format";

/**
 * Dashboard card: the Auxiliary balance of each department the person belongs to (or oversees as Elder in Charge),
 * for those departments that have money on the account. Nothing shows when they have none.
 */
export async function MyDeptBalance({ departmentIds, currency, canOpen }: { departmentIds: string[]; currency: string; canOpen: boolean }) {
  if (!departmentIds.length) return null;
  const aux = await auxiliaryAccount();
  if (!aux) return null;
  const now = new Date();
  const year = now.getFullYear(), upto = now.getMonth() + 1;
  const v = await loadAuxiliary(aux.id, year, upto);
  const mine = v.balances.filter((b) => departmentIds.includes(b.departmentId)).sort((a, b) => b.balance - a.balance);
  if (!mine.length) return null;
  const fmt = (n: number) => money(n, currency);
  const asOf = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(now);

  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-4">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-md"><PiggyBank size={18} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">{mine.length === 1 ? "Your department's balance" : "Your departments' balances"}</h2>
          <p className="text-xs text-muted">{aux.name} · as at {asOf}</p>
        </div>
        {canOpen && (
          <Link href={`/accounts?account=auxiliary&year=${year}&upto=${upto}`} className="flex items-center gap-1 text-sm font-semibold text-orange-700 hover:underline">
            Open account <ArrowRight size={15} />
          </Link>
        )}
      </div>
      <ul className={`grid gap-px bg-slate-100 ${mine.length > 1 ? "sm:grid-cols-2" : ""}`}>
        {mine.map((b) => {
          const had = Math.max(0, b.opening) + b.income;
          const used = had > 0 ? Math.min(1, b.expenses / had) : b.expenses > 0 ? 1 : 0;
          const neg = b.balance < 0;
          return (
            <li key={b.departmentId} className="bg-white px-5 py-4">
              <div className="flex items-end justify-between gap-3">
                <span className="min-w-0 truncate font-semibold">{b.name}</span>
                <span className="text-right">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted">Balance</span>
                  <span className={`text-xl font-extrabold tabular-nums ${neg ? "text-rose-700" : "text-ink"}`}>{fmt(b.balance)}</span>
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                <span className="text-muted">Brought fwd <b className="font-semibold tabular-nums text-slate-700">{fmt(b.opening)}</b></span>
                <span className="text-emerald-700">In <b className="font-semibold tabular-nums">{fmt(b.income)}</b></span>
                <span className="text-rose-700">Out <b className="font-semibold tabular-nums">{fmt(b.expenses)}</b></span>
              </div>
              <div className="mt-2.5 flex items-center gap-2">
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-emerald-100">
                  <i className={`block h-full rounded-full ${neg ? "bg-rose-500" : "bg-amber-400"}`} style={{ width: `${used * 100}%` }} />
                </span>
                <span className={`whitespace-nowrap text-[11px] font-semibold ${neg ? "text-rose-700" : "text-muted"}`}>
                  {neg ? "Below zero" : had ? `${Math.round(used * 100)}% spent this year` : "Nothing in yet"}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
