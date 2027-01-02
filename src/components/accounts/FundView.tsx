import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Download, HeartHandshake, PiggyBank, Printer, Scale, Wallet } from "lucide-react";
import { db } from "@/lib/db";
import { money } from "@/lib/format";
import { MONTHS } from "@/lib/offerings";
import { loadFund, type FundAccount } from "@/lib/funds";
import { PageHeader } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { MonthGrid, type GridLine } from "@/components/accounts/MonthGrid";
import { Big, Item, Parts, Step } from "@/components/accounts/Statement";
import { AccountTabs, BankCheckPanel, EntriesPanel, PeriodBar, type AccountTab } from "@/components/accounts/AccountChrome";
import { saveFundOpening } from "@/app/(app)/accounts/actions";

const THEMES = [
  { grad: "from-teal-700 via-teal-600 to-emerald-600", icon: "text-teal-600", link: "text-teal-700", dots: ["bg-teal-500", "bg-emerald-400", "bg-cyan-400", "bg-sky-400", "bg-lime-400"] },
  { grad: "from-violet-700 via-purple-600 to-fuchsia-600", icon: "text-violet-600", link: "text-violet-700", dots: ["bg-violet-500", "bg-fuchsia-400", "bg-indigo-400", "bg-pink-400", "bg-purple-300"] },
  { grad: "from-sky-700 via-sky-600 to-blue-600", icon: "text-sky-600", link: "text-sky-700", dots: ["bg-sky-500", "bg-blue-400", "bg-cyan-400", "bg-indigo-400", "bg-teal-400"] },
  { grad: "from-amber-700 via-amber-600 to-orange-600", icon: "text-amber-600", link: "text-amber-700", dots: ["bg-amber-500", "bg-orange-400", "bg-yellow-400", "bg-rose-400", "bg-lime-400"] },
];

export async function FundView({ fund, tabKey, theme, year, upto, canEdit, currency, tabs }: {
  fund: FundAccount; tabKey: string; theme: number; year: number; upto: number; canEdit: boolean; currency: string; tabs: AccountTab[];
}) {
  const T = THEMES[theme % THEMES.length]!;
  const fmt = (n: number) => money(n, currency);
  const [v, checks] = await Promise.all([
    loadFund(fund, year, upto),
    db.accountBankCheck.findMany({ where: { accountId: fund.id }, orderBy: { date: "desc" } }),
  ]);
  const s = v.summary;
  const period = upto === 1 ? `January ${year}` : `January – ${MONTHS[upto - 1]} ${year}`;
  const split = fund.parts.length > 1;

  // the biggest lines, the rest folded together
  const top = (groups: { rows: { label: string; total: number }[] }[]) => {
    const all = groups.flatMap((g) => g.rows).filter((r) => r.total).sort((a, b) => b.total - a.total);
    const head = all.slice(0, 4).map((r, i) => ({ label: r.label, value: r.total, dot: T.dots[i]! }));
    const rest = all.slice(4).reduce((a, r) => a + r.total, 0);
    return rest ? [...head, { label: `${all.length - 4} more`, value: rest, dot: "bg-slate-300" }] : head;
  };
  const grid = (prefix: string, groups: typeof v.income): GridLine[] =>
    groups.filter((g) => g.rows.length).map((g) => ({
      kind: "group" as const, key: `${prefix}-${g.key}`, label: split ? g.label : prefix === "in" ? "Income" : "Expenditure", cells: g.cells.slice(0, upto),
      rows: g.rows.map((r) => ({ key: `${prefix}-${r.key}`, label: r.label, cells: r.cells.slice(0, upto) })),
    }));
  const singles = (prefix: string, rows: typeof v.otherIn): GridLine[] =>
    rows.filter((r) => r.total).map((r) => ({ kind: "single" as const, key: `${prefix}-${r.key}`, label: r.label, cells: r.cells.slice(0, upto) }));

  return (
    <>
      <PageHeader
        title={fund.name}
        subtitle={<>{fund.departmentId ? `${fund.departmentName}, ` : ""}{period}{fund.details ? <> · <span className="text-muted">{fund.details}</span></> : null}</>}
        actions={
          <>
            <Link href={`/print/accounts?account=${tabKey}&year=${year}&upto=${upto}`} target="_blank" className="btn-secondary"><Printer size={16} /> Print</Link>
            <Link href={`/api/accounts?account=${tabKey}&year=${year}&upto=${upto}`} className="btn-secondary"><Download size={16} /> Spreadsheet</Link>
          </>
        }
      />
      <AccountTabs tabs={tabs} current={tabKey} year={year} upto={upto} />
      <PeriodBar account={tabKey} year={year} upto={upto} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <section className="card overflow-hidden">
            <div className={`bg-gradient-to-br ${T.grad} p-5 text-white`}>
              <div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
                <Big label="Balance at end of period" value={fmt(s.balance)} hint={`End of ${MONTHS[upto - 1]} ${year}`} big />
                <Big label="Total income" value={fmt(s.totalIncome)} hint="Including the balance brought forward" />
                <Big label="Expenditure" value={fmt(s.expenditure)} hint="Including bank charges" />
              </div>
            </div>
            <div className="@container"><div className="grid gap-4 p-5 @3xl:grid-cols-2">
              <div className="flex flex-col rounded-2xl bg-emerald-50/50 p-4 ring-1 ring-emerald-100">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-emerald-700"><ArrowDownLeft size={15} /> Money in</h3>
                <dl className="mt-3 space-y-1 text-sm">
                  <Item label="Balance brought forward" value={fmt(s.broughtForward)} muted={v.openings.source === "none"} />
                  {s.deposits > 0 && <Item label="Initial deposit" value={fmt(s.deposits)} />}
                  <Item label="Interest" value={fmt(s.interest)} />
                  <Item label="Income for the period" value={fmt(s.income)} />
                  {s.income > 0 && <Parts color="emerald" parts={top(v.income)} fmt={fmt} />}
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
                  <Item label="Expenditure" value={fmt(s.spending)} />
                  {s.spending > 0 && <Parts color="rose" parts={top(v.spending)} fmt={fmt} />}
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
                <Step n={2} op="−" label="Bank charges" value={fmt(s.charges)} />
                <Step n={3} op="−" label="Expenditure" value={fmt(s.spending + s.adjOut)} />
                <Step n={4} op="=" label="Balance at end of period" value={fmt(s.balance)} result final />
              </ol>
            </div>
          </section>

          {/* SSF and Needy side by side */}
          {split && (
            <section className="card p-5">
              <h2 className="mb-4 flex items-center gap-2 text-lg font-bold"><HeartHandshake size={18} className={T.icon} /> {fund.parts.join(" and ")}</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {v.parts.map((p, i) => (
                  <div key={p.name} className={`rounded-2xl p-4 ring-1 ${i === 0 ? "bg-violet-50/60 ring-violet-100" : "bg-fuchsia-50/60 ring-fuchsia-100"}`}>
                    <div className="flex items-end justify-between gap-3">
                      <span className="font-bold">{p.name}</span>
                      <span className="text-right">
                        <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted">Balance</span>
                        <span className={`text-lg font-extrabold tabular-nums ${p.balance < 0 ? "text-rose-700" : "text-ink"}`}>{fmt(p.balance)}</span>
                      </span>
                    </div>
                    <dl className="mt-3 space-y-1 text-[13px]">
                      <div className="flex justify-between"><dt className="text-muted">Brought forward</dt><dd className="tabular-nums">{fmt(p.opening)}</dd></div>
                      {p.otherIn > 0 && <div className="flex justify-between"><dt className="text-muted">Interest & deposits</dt><dd className="tabular-nums text-emerald-700">{fmt(p.otherIn)}</dd></div>}
                      <div className="flex justify-between"><dt className="text-muted">Income</dt><dd className="tabular-nums text-emerald-700">{fmt(p.income)}</dd></div>
                      <div className="flex justify-between"><dt className="text-muted">Expenditure</dt><dd className="tabular-nums text-rose-700">{fmt(p.expenses + p.otherOut)}</dd></div>
                    </dl>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs text-muted">Income and expenses with &quot;Needy&quot; in the title count as Needy.</p>
            </section>
          )}
        </div>

        <aside className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-1 flex items-center gap-2 font-bold"><PiggyBank size={18} className={T.icon} /> Balance brought forward</h2>
            <div className={`my-3 rounded-xl p-3 ring-1 ${v.openings.source === "carried" ? "bg-emerald-50 ring-emerald-200" : "bg-slate-50 ring-slate-200"}`}>
              <div className="text-xl font-extrabold tabular-nums text-ink">{fmt(v.openings.total)}</div>
              <div className="text-xs text-muted">
                {v.openings.source === "carried" ? `Carried forward from the end of ${v.openings.fromYear}` : v.openings.source === "entered" ? `Entered for ${year}${v.openings.note ? ` · ${v.openings.note}` : ""}` : "Not entered yet"}
              </div>
            </div>
            {canEdit && (
              <details className="text-sm" open={v.openings.source === "none"}>
                <summary className={`cursor-pointer font-semibold ${T.link}`}>{v.openings.source === "none" ? "Enter the balance" : "Change it"}</summary>
                <ActionForm action={saveFundOpening} className="mt-3 space-y-3" submit="Save balance" submitClass="btn-primary w-full" confirm={`Save the balance brought forward into ${year}?`}>
                  <input type="hidden" name="accountId" value={fund.id} />
                  <input type="hidden" name="year" value={year} />
                  <div>
                    <label className="label">{split ? fund.parts[0] : "Amount"}</label>
                    <input name="main" required inputMode="decimal" defaultValue={v.openings.source !== "none" ? (v.openings.byPart[fund.parts[0]!] ?? 0).toFixed(2) : ""} className="input text-right text-lg font-bold" placeholder="e.g. 3,012.86" />
                  </div>
                  {fund.parts.slice(1).map((p) => (
                    <div key={p}>
                      <label className="label">{p}</label>
                      <input name={`part_${p}`} inputMode="decimal" defaultValue={v.openings.source !== "none" ? (v.openings.byPart[p] ?? 0).toFixed(2) : ""} className="input text-right text-lg font-bold" placeholder="0.00" />
                    </div>
                  ))}
                  <div>
                    <label className="label">Note (optional)</label>
                    <input name="note" defaultValue={v.openings.note ?? ""} className="input" placeholder={`e.g. From the ${year - 1} report`} />
                  </div>
                </ActionForm>
              </details>
            )}
          </section>
          <EntriesPanel accountId={fund.id} year={year} entries={v.entries} canEdit={canEdit} fmt={fmt} />
          <BankCheckPanel accountId={fund.id} year={year} checks={checks} monthEnd={v.monthEnd} canEdit={canEdit} fmt={fmt} />
        </aside>
      </div>

      <div className="mt-6">
        <section className="card overflow-hidden">
          <div className="flex items-center gap-2 px-5 py-4">
            <Wallet size={18} className={T.icon} />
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
          <p className="border-t border-slate-100 px-5 py-3 text-xs text-muted">{fund.departmentId ? <>Income comes from {fund.departmentName}&apos;s confirmed income records</> : <>Income is what was recorded into {fund.name}</>}; expenses are payments recorded from {fund.name}.</p>
        </section>
      </div>
    </>
  );
}
