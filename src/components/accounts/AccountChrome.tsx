import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Landmark, Percent, Plus, Scale, Trash2, AlertTriangle } from "lucide-react";
import { MONTHS, todayYmd } from "@/lib/offerings";
import { ENTRY_KINDS } from "@/lib/accounts";
import { ActionForm } from "@/components/ActionForm";
import { YearPicker } from "@/components/accounts/YearPicker";
import { db } from "@/lib/db";
import { SubmitButton } from "@/components/SubmitButton";
import { addBankCheck, addEntry, deleteBankCheck, deleteEntry } from "@/app/(app)/accounts/actions";

const dayMonth = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d);

export type AccountTab = { key: string; name: string; tone: string };

/** Main | Auxiliary switcher, keeping the chosen period */
export function AccountTabs({ tabs, current, year, upto }: { tabs: AccountTab[]; current: string; year: number; upto: number }) {
  if (tabs.length < 2) return null;
  return (
    <nav className="mb-4 flex flex-wrap gap-1 rounded-2xl sm:flex-nowrap sm:overflow-x-auto bg-slate-100 p-1" aria-label="Accounts">
      {tabs.map((t) => {
        const on = t.key === current;
        return (
          <Link key={t.key} href={`/accounts?account=${t.key}&year=${year}&upto=${upto}`} aria-current={on ? "page" : undefined}
            className={`flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-bold transition ${on ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
            <span className={`h-2.5 w-2.5 rounded-full ${t.tone}`} /> {t.name}
          </Link>
        );
      })}
    </nav>
  );
}

/** Year and "up to" month chips */
export async function PeriodBar({ account, year, upto }: { account: string; year: number; upto: number }) {
  const now = new Date();
  const recordYears = await yearsWithRecords();
  const maxMonth = year === now.getFullYear() ? now.getMonth() + 1 : year < now.getFullYear() ? 12 : 1;
  const q = (y: number, u: number) => `/accounts?account=${account}&year=${y}&upto=${u}`;
  return (
    <div className="card mb-6 flex flex-wrap items-center gap-3 p-3">
      <YearPicker account={account} year={year} current={now.getFullYear()} recordYears={recordYears} />
      <span className="text-xs font-semibold uppercase tracking-wide text-muted">Up to</span>
      <div className="flex basis-full flex-wrap gap-1 sm:flex-1 sm:basis-0">
        {MONTHS.map((name, i) => {
          const n = i + 1, off = n > maxMonth;
          return off ? (
            <span key={name} className="rounded-lg px-2 py-1 text-xs text-slate-300">{name.slice(0, 3)}</span>
          ) : (
            <Link key={name} href={q(year, n)}
              className={`rounded-lg px-2 py-1 text-xs font-semibold ${n === upto ? "bg-brand-600 text-white" : n < upto ? "bg-brand-50 text-brand-700 hover:bg-brand-100" : "text-muted hover:bg-slate-100"}`}>{name.slice(0, 3)}</Link>
          );
        })}
      </div>
    </div>
  );
}

type Entry = { id: string; kind: string; amount: number; date: Date; note: string | null };

/** Interest, deposits, bank charges and adjustments */
export function EntriesPanel({ accountId, year, entries, canEdit, fmt }: { accountId: string; year: number; entries: Entry[]; canEdit: boolean; fmt: (n: number) => string }) {
  return (
    <section className="card p-5">
      <h2 className="mb-3 flex items-center gap-2 font-bold"><Percent size={18} className="text-emerald-600" /> Interest, charges and deposits</h2>
      {canEdit && (
        <ActionForm action={addEntry} className="space-y-3" submit={<><Plus size={16} /> Record</>} submitClass="btn-primary w-full" confirm="Record this on the account?">
          <input type="hidden" name="accountId" value={accountId} />
          <div className="grid grid-cols-2 gap-2">
            <div className="col-span-2">
              <label className="label">What is it?</label>
              <select name="kind" className="input" defaultValue="INTEREST">
                {Object.entries(ENTRY_KINDS).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Date</label>
              <input type="date" name="date" required max={todayYmd()} defaultValue={todayYmd()} className="input" />
            </div>
            <div>
              <label className="label">Amount</label>
              <input name="amount" required inputMode="decimal" className="input text-right" placeholder="0.00" />
            </div>
            <div className="col-span-2">
              <label className="label">Note</label>
              <input name="note" className="input" placeholder="e.g. Interest for March" />
            </div>
          </div>
        </ActionForm>
      )}
      <ul className="mt-4 divide-y divide-slate-100 text-sm">
        {entries.length === 0 && <li className="py-2 text-muted">Nothing recorded for {year} yet.</li>}
        {entries.map((e) => {
          const k = ENTRY_KINDS[e.kind];
          const plus = e.kind === "CHARGE" ? false : e.kind === "ADJUSTMENT" ? e.amount >= 0 : true;
          return (
            <li key={e.id} className="flex items-center gap-3 py-2">
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${plus ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                {plus ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{k?.label ?? e.kind}</div>
                <div className="truncate text-xs text-muted">{dayMonth(e.date)}{e.note ? ` · ${e.note}` : ""}</div>
              </div>
              <div className={`font-bold tabular-nums ${plus ? "text-emerald-700" : "text-rose-700"}`}>{plus ? "+" : "−"}{fmt(Math.abs(e.amount))}</div>
              {canEdit && (
                <form action={deleteEntry}>
                  <input type="hidden" name="id" value={e.id} />
                  <SubmitButton className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" confirm="Delete this entry?"><Trash2 size={15} /></SubmitButton>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

type Check = { id: string; date: Date; amount: number; note: string | null };

/**
 * Bank check: the balance on the bank statement against the balance the app works out
 * for the end of that month.
 */
export function BankCheckPanel({ accountId, year, checks, monthEnd, canEdit, fmt }: { accountId: string; year: number; checks: Check[]; monthEnd: number[]; canEdit: boolean; fmt: (n: number) => string }) {
  const list = checks
    .filter((c) => c.date.getUTCFullYear() === year)
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .map((c) => {
      const m = c.date.getUTCMonth();
      const calc = monthEnd[m] ?? 0;
      return { ...c, month: MONTHS[m]!, calc, diff: Math.round((c.amount - calc) * 100) / 100 };
    });
  const latest = list[0];
  return (
    <section className="card p-5">
      <h2 className="mb-1 flex items-center gap-2 font-bold"><Landmark size={18} className="text-indigo-600" /> Bank check</h2>
      <p className="mb-3 text-xs text-muted">Compare the bank statement with the balance worked out here.</p>
      {latest && (
        <div className={`mb-4 rounded-xl p-3 ring-1 ${latest.diff === 0 ? "bg-emerald-50 ring-emerald-200" : "bg-amber-50 ring-amber-200"}`}>
          <div className="flex items-center gap-2 text-sm font-bold">
            {latest.diff === 0 ? <CheckCircle2 size={16} className="text-emerald-600" /> : <AlertTriangle size={16} className="text-amber-600" />}
            {latest.diff === 0 ? "Matches the bank" : `${latest.diff > 0 ? "Bank shows" : "Bank is short by"} ${fmt(Math.abs(latest.diff))}${latest.diff > 0 ? " more" : ""}`}
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            <dt className="text-muted">Bank, {dayMonth(latest.date)}</dt><dd className="text-right font-semibold tabular-nums">{fmt(latest.amount)}</dd>
            <dt className="text-muted">Worked out, end of {latest.month}</dt><dd className="text-right font-semibold tabular-nums">{fmt(latest.calc)}</dd>
          </dl>
        </div>
      )}
      {canEdit && (
        <ActionForm action={addBankCheck} className="space-y-3" submit={<><Scale size={16} /> Compare</>} submitClass="btn-secondary w-full" confirm="Record this bank balance?">
          <input type="hidden" name="accountId" value={accountId} />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label">Statement date</label>
              <input type="date" name="date" required max={todayYmd()} defaultValue={todayYmd()} className="input" />
            </div>
            <div>
              <label className="label">Bank balance</label>
              <input name="amount" required inputMode="decimal" className="input text-right" placeholder="0.00" />
            </div>
            <div className="col-span-2">
              <label className="label">Note</label>
              <input name="note" className="input" placeholder="e.g. Ecobank statement" />
            </div>
          </div>
        </ActionForm>
      )}
      {list.length > 1 && (
        <ul className="mt-4 divide-y divide-slate-100 text-sm">
          {list.slice(1).map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="font-semibold tabular-nums">{fmt(c.amount)}</div>
                <div className="truncate text-xs text-muted">{dayMonth(c.date)}{c.note ? ` · ${c.note}` : ""}</div>
              </div>
              <span className={`text-xs font-bold tabular-nums ${c.diff === 0 ? "text-emerald-700" : "text-amber-700"}`}>{c.diff === 0 ? "Matches" : `${c.diff > 0 ? "+" : "−"}${fmt(Math.abs(c.diff))}`}</span>
              {canEdit && (
                <form action={deleteBankCheck}>
                  <input type="hidden" name="id" value={c.id} />
                  <SubmitButton className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" confirm="Delete this bank balance?"><Trash2 size={15} /></SubmitButton>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      {latest && canEdit && (
        <form action={deleteBankCheck} className="mt-2 text-right">
          <input type="hidden" name="id" value={latest.id} />
          <SubmitButton className="text-xs font-semibold text-slate-400 hover:text-rose-600" confirm="Delete this bank balance?">Remove latest</SubmitButton>
        </form>
      )}
    </section>
  );
}

/** Years that have anything recorded: requests, offering weeks or account figures */
async function yearsWithRecords(): Promise<number[]> {
  const rows = await db.$queryRaw<{ y: number }[]>`
    SELECT DISTINCT EXTRACT(YEAR FROM d)::int AS y FROM (
      SELECT COALESCE("settleDate", "neededBy", "submittedAt", "createdAt") AS d FROM "Request"
      UNION ALL SELECT "date" FROM "OfferingWeek"
      UNION ALL SELECT "date" FROM "AccountEntry"
      UNION ALL SELECT make_date("year", 1, 1)::timestamp FROM "AccountYear"
    ) t WHERE d IS NOT NULL`;
  return rows.map((r) => Number(r.y)).sort((a, b) => a - b);
}
