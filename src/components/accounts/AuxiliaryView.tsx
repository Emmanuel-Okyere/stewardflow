import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Download, PiggyBank, Printer, Scale, Wallet } from "lucide-react";
import { db } from "@/lib/db";
import { money } from "@/lib/format";
import { MONTHS } from "@/lib/offerings";
import { loadAuxiliary } from "@/lib/auxiliary";
import { PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { DeptBalances } from "@/components/accounts/DeptBalances";
import { MonthGrid, type GridLine } from "@/components/accounts/MonthGrid";
import { Big, Item, Parts, Step } from "@/components/accounts/Statement";
import { AccountTabs, BankCheckPanel, EntriesPanel, PeriodBar, type AccountTab } from "@/components/accounts/AccountChrome";
import { saveDeptOpenings } from "@/app/(app)/accounts/actions";

const DOTS = ["bg-orange-500", "bg-amber-400", "bg-teal-500", "bg-sky-500", "bg-violet-500", "bg-pink-500"];

export async function AuxiliaryView({ account, year, upto, canEdit, currency, tabs }: {
  account: { id: string; name: string; details: string | null };
  year: number; upto: number; canEdit: boolean; currency: string; tabs: AccountTab[];
}) {
  const fmt = (n: number) => money(n, currency);
  const [v, checks, earlier] = await Promise.all([
    loadAuxiliary(account.id, year, upto),
    db.accountBankCheck.findMany({ where: { accountId: account.id }, orderBy: { date: "desc" } }),
    db.accountDeptOpening.findFirst({ where: { accountId: account.id, year: { lt: year } }, select: { year: true } }),
  ]);
  const s = v.summary;
  const period = upto === 1 ? `January ${year}` : `January – ${MONTHS[upto - 1]} ${year}`;

  // the biggest departments by income / spending, the rest folded into "Others"
  const top = (groups: { label: string; total: number }[]) => {
    const sorted = [...groups].filter((g) => g.total).sort((a, b) => b.total - a.total);
    const head = sorted.slice(0, 5).map((g, i) => ({ label: g.label, value: g.total, dot: DOTS[i]! }));
    const rest = sorted.slice(5).reduce((a, g) => a + g.total, 0);
    return rest ? [...head, { label: `${sorted.length - 5} more departments`, value: rest, dot: "bg-slate-300" }] : head;
  };

  const grid = (prefix: string, groups: typeof v.income): GridLine[] =>
    groups.map((g) => ({
      kind: "group" as const, key: `${prefix}-${g.key}`, label: g.label, cells: g.cells.slice(0, upto),
      rows: g.rows.map((r) => ({ key: `${prefix}-${r.key}`, label: r.label, cells: r.cells.slice(0, upto) })),
    }));
  const singles = (prefix: string, rows: typeof v.otherIn): GridLine[] =>
    rows.filter((r) => r.total).map((r) => ({ kind: "single" as const, key: `${prefix}-${r.key}`, label: r.label, cells: r.cells.slice(0, upto) }));

  // how much of what each department had (brought forward + income) it has spent
  const usedOf = (opening: number, income: number, expenses: number) => {
    const had = Math.max(0, opening) + income;
    return had > 0 ? expenses / had : expenses > 0 ? Infinity : 0;
  };
  const rows = [
    ...v.balances.map((b) => ({ key: b.departmentId, name: b.name, opening: b.opening, income: b.income, expenses: b.expenses, balance: b.balance, general: false, used: usedOf(b.opening, b.income, b.expenses) })),
    ...(v.generalOpening || v.generalIn || v.generalOut
      ? [{ key: "general", name: "Account", opening: v.generalOpening, income: v.generalIn, expenses: v.generalOut, balance: v.generalBalance, general: true, used: usedOf(v.generalOpening, v.generalIn, v.generalOut) }]
      : []),
  ];
  const totalUsed = usedOf(s.broughtForward, s.income + v.generalIn, s.expenditure);
  const known = new Set(v.balances.map((b) => b.departmentId));
  const openDepts = [...v.departments].sort((a, b) => Number(known.has(b.id)) - Number(known.has(a.id)) || a.name.localeCompare(b.name));

  return (
    <>
      <PageHeader
        title={account.name}
        subtitle={<>Departments&apos; own money, {period}{account.details ? <> · <span className="text-muted">{account.details}</span></> : null}</>}
        actions={
          <>
            <Link href={`/print/accounts?account=auxiliary&year=${year}&upto=${upto}`} target="_blank" className="btn-secondary"><Printer size={16} /> Print</Link>
            <Link href={`/api/accounts?account=auxiliary&year=${year}&upto=${upto}`} className="btn-secondary"><Download size={16} /> Spreadsheet</Link>
          </>
        }
      />
      <AccountTabs tabs={tabs} current="auxiliary" year={year} upto={upto} />
      <PeriodBar account="auxiliary" year={year} upto={upto} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          {/* ===== statement ===== */}
          <section className="card overflow-hidden">
            <div className="bg-gradient-to-br from-orange-600 via-amber-600 to-rose-600 p-5 text-white">
              <div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
                <Big label="Balance at end of period" value={fmt(s.balance)} hint={`End of ${MONTHS[upto - 1]} ${year}`} big />
                <Big label="Total income" value={fmt(s.totalIncome)} hint="Including the balance brought forward" />
                <Big label="Expenditure" value={fmt(s.expenditure)} hint={`${v.spending.length} department${v.spending.length === 1 ? "" : "s"} spent from it`} />
              </div>
            </div>
            <div className="@container"><div className="grid gap-4 p-5 @3xl:grid-cols-2">
              <div className="flex flex-col rounded-2xl bg-emerald-50/50 p-4 ring-1 ring-emerald-100">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-emerald-700"><ArrowDownLeft size={15} /> Money in</h3>
                <dl className="mt-3 space-y-1 text-sm">
                  <Item label="Balance brought forward" value={fmt(s.broughtForward)} muted={v.openings.source === "none"} />
                  {s.deposits > 0 && <Item label="Initial deposit / deposits" value={fmt(s.deposits)} />}
                  <Item label="Interest" value={fmt(s.interest)} />
                  <Item label="Income for the period" value={fmt(s.income)} />
                  {v.income.length > 0 && <Parts color="emerald" parts={top(v.income)} fmt={fmt} />}
                  {s.adjIn > 0 && <Item label="Adjustments" value={fmt(s.adjIn)} />}
                </dl>
                <div className="mt-auto flex items-baseline justify-between gap-3 border-t border-emerald-200 pt-3">
                  <span className="text-sm font-bold text-emerald-900">Total income</span>
                  <span className="text-lg font-extrabold tabular-nums text-emerald-900">{fmt(s.totalIncome)}</span>
                </div>
              </div>
              <div className="flex flex-col rounded-2xl bg-rose-50/50 p-4 ring-1 ring-rose-100">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-rose-700"><ArrowUpRight size={15} /> Money out</h3>
                <dl className="mt-3 space-y-1 text-sm">
                  <Item label="Departmental spending" value={fmt(s.departmentalSpending)} />
                  {v.spending.length > 0 && <Parts color="rose" parts={top(v.spending)} fmt={fmt} />}
                  <Item label="Bank charges" value={fmt(s.charges)} muted={!s.charges} />
                  {s.adjOut > 0 && <Item label="Adjustments" value={fmt(s.adjOut)} />}
                </dl>
                <div className="mt-auto flex items-baseline justify-between gap-3 border-t border-rose-200 pt-3">
                  <span className="text-sm font-bold text-rose-900">Total spent</span>
                  <span className="text-lg font-extrabold tabular-nums text-rose-900">{fmt(s.expenditure)}</span>
                </div>
              </div>
            </div></div>
            <div className="border-t border-slate-100 px-5 pb-5 pt-4">
              <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted"><Scale size={14} /> Working out the balance</h3>
              <ol className="space-y-1.5">
                <Step n={1} label="Total income" value={fmt(s.totalIncome)} />
                <Step n={2} op="−" label="Expenditure" value={fmt(s.expenditure)} />
                <Step n={3} op="=" label="Balance at end of period" value={fmt(s.balance)} result final />
              </ol>
            </div>
          </section>

          {/* ===== departmental balances: a table when there is room, cards when narrow ===== */}
          <DeptBalances rows={rows} totalUsed={totalUsed} currency={currency} year={year} accountName={account.name}
            totals={{ broughtForward: s.broughtForward, income: s.income + v.generalIn, expenditure: s.expenditure, balance: s.balance }} />
        </div>

        {/* ===== right column ===== */}
        <aside className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-1 flex items-center gap-2 font-bold"><PiggyBank size={18} className="text-orange-600" /> Balances brought forward</h2>
            <div className={`my-3 rounded-xl p-3 ring-1 ${v.openings.source === "carried" ? "bg-emerald-50 ring-emerald-200" : "bg-slate-50 ring-slate-200"}`}>
              <div className="text-xl font-extrabold tabular-nums text-ink">{fmt(v.openings.total)}</div>
              <div className="text-xs text-muted">
                {v.openings.source === "carried" ? `Carried forward from the end of ${v.openings.fromYear}` : v.openings.source === "entered" ? `Entered for ${year}${v.openings.note ? ` · ${v.openings.note}` : ""}` : "Not entered yet"}
              </div>
            </div>
            {canEdit && (
              <details className="text-sm" open={v.openings.source === "none"}>
                <summary className="cursor-pointer font-semibold text-orange-700">{v.openings.source === "none" ? "Enter each department's balance" : "Change the balances"}</summary>
                <ActionForm action={saveDeptOpenings} className="mt-3 space-y-3" submit="Save balances" submitClass="btn-primary w-full" confirm={`Save the balances brought forward into ${year}?`}>
                  <input type="hidden" name="accountId" value={account.id} />
                  <input type="hidden" name="year" value={year} />
                  <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
                    {openDepts.map((d) => (
                      <label key={d.id} className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-[13px]" title={d.name}>{d.name}</span>
                        <input name={`open_${d.id}`} inputMode="decimal" defaultValue={v.openings.byDept.get(d.id)?.toFixed(2) ?? ""} className="input w-32 py-1.5 text-right" placeholder="0.00" />
                      </label>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 border-t border-slate-100 pt-2">
                    <span className="min-w-0 flex-1 text-[13px] font-semibold">Not tied to a department</span>
                    <input name="general" inputMode="decimal" defaultValue={v.generalOpening ? v.generalOpening.toFixed(2) : ""} className="input w-32 py-1.5 text-right" placeholder="0.00" />
                  </label>
                  <div>
                    <label className="label">Note (optional)</label>
                    <input name="note" defaultValue={v.openings.note ?? ""} className="input" placeholder="e.g. From the 2025 departmental balances" />
                  </div>
                </ActionForm>
                {v.openings.source === "entered" && earlier && (
                  <ActionForm action={saveDeptOpenings} className="mt-2" submit="Use last year's closing instead" submitClass="btn-secondary w-full" confirm="Carry forward last year's closing balances instead?">
                    <input type="hidden" name="accountId" value={account.id} /><input type="hidden" name="year" value={year} /><input type="hidden" name="intent" value="carry" />
                  </ActionForm>
                )}
              </details>
            )}
          </section>
          <EntriesPanel accountId={account.id} year={year} entries={v.entries} canEdit={canEdit} fmt={fmt} />
          <BankCheckPanel accountId={account.id} year={year} checks={checks} monthEnd={v.monthEnd} canEdit={canEdit} fmt={fmt} />
        </aside>
      </div>

      {/* ===== month by month ===== */}
      <div className="mt-6">
        <section className="card overflow-hidden">
          <div className="flex items-center gap-2 px-5 py-4">
            <Wallet size={18} className="text-orange-600" />
            <h2 className="text-lg font-bold">Month by month</h2>
          </div>
          <MonthGrid
            currency={currency}
            months={v.months}
            lines={[
              { kind: "band", key: "b-in", label: "Income", tone: "emerald" },
              ...grid("in", v.income),
              ...singles("in", v.otherIn),
              { kind: "total", key: "t-in", label: "Total in", cells: v.inCells.slice(0, upto), tone: "emerald" },
              { kind: "band", key: "b-out", label: "Expenditure", tone: "rose" },
              ...grid("out", v.spending),
              ...singles("out", v.otherOut),
              { kind: "total", key: "t-out", label: "Total out", cells: v.spendCells.slice(0, upto), tone: "rose" },
              { kind: "balance", key: "bal", label: "Balance at month end", cells: v.monthEnd.slice(0, upto), end: s.balance },
            ]}
          />
          <p className="border-t border-slate-100 px-5 py-3 text-xs text-muted">Income comes from departments&apos; confirmed income records; expenses are payments recorded from {account.name}.</p>
        </section>
      </div>
    </>
  );
}
