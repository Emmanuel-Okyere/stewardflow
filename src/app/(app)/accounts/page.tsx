import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Landmark, Printer, Download, ArrowDownLeft, ArrowUpRight, PiggyBank, Percent, BellRing, CheckCircle2, AlertTriangle, Clock3,
  CircleDashed, Plus, Trash2, ChevronDown, Wallet, Building2, Scale,
} from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { db } from "@/lib/db";
import { money } from "@/lib/format";
import { canEnterOfferings, canViewOfferings, MONTHS, todayYmd } from "@/lib/offerings";
import { ENTRY_KINDS, loadAccount, mainAccount, type Row } from "@/lib/accounts";
import { PageHeader, Empty } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { MonthGrid, type GridLine } from "@/components/accounts/MonthGrid";
import { Big, Item, Parts, Step } from "@/components/accounts/Statement";
import { AccountTabs, BankCheckPanel, EntriesPanel, PeriodBar, type AccountTab } from "@/components/accounts/AccountChrome";
import { AuxiliaryView } from "@/components/accounts/AuxiliaryView";
import { auxiliaryAccount } from "@/lib/auxiliary";
import { fundAccounts, fundKey } from "@/lib/funds";
import { shortAccountName } from "@/lib/account-names";
import { FundView } from "@/components/accounts/FundView";
import { addEntry, deleteEntry, saveOpening } from "./actions";

export const metadata = { title: "Accounts" };

const STATE = {
  PAID: { label: "Paid", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200", bar: "bg-emerald-500", Icon: CheckCircle2 },
  OVERDUE: { label: "Overdue", cls: "bg-rose-50 text-rose-700 ring-rose-200", bar: "bg-rose-500", Icon: AlertTriangle },
  DUE: { label: "Due now", cls: "bg-amber-50 text-amber-800 ring-amber-200", bar: "bg-amber-500", Icon: BellRing },
  NOT_YET: { label: "Building up", cls: "bg-slate-50 text-slate-600 ring-slate-200", bar: "bg-slate-400", Icon: Clock3 },
  NONE: { label: "Nothing owed", cls: "bg-slate-50 text-slate-500 ring-slate-200", bar: "bg-slate-300", Icon: CircleDashed },
} as const;

const dayMonth = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export default async function Accounts({ searchParams }: { searchParams: Promise<{ year?: string; upto?: string; account?: string }> }) {
  const user = await requireUser();
  if (!canViewOfferings(user)) redirect("/dashboard");
  const org = await requireOrg();
  const sp = await searchParams;
  const now = new Date();
  const year = Number(sp.year) || now.getFullYear();
  const thisYear = year === now.getFullYear();
  const maxMonth = thisYear ? now.getMonth() + 1 : year < now.getFullYear() ? 12 : 1;
  const upto = Math.min(Math.max(Number(sp.upto) || maxMonth, 1), 12);
  const [main, aux, funds] = await Promise.all([mainAccount(), auxiliaryAccount(), fundAccounts()]);
  const FUND_TONES = ["bg-teal-500", "bg-violet-500", "bg-sky-500", "bg-amber-500"];
  const names = [aux, ...funds].flatMap((a) => (a ? [a.name] : []));
  const short = (n: string) => shortAccountName(n, main?.name ?? null, names);
  const tabs: AccountTab[] = [
    ...(main ? [{ key: "main", name: short(main.name), tone: "bg-brand-500" }] : []),
    ...(aux ? [{ key: "auxiliary", name: short(aux.name), tone: "bg-orange-500" }] : []),
    ...funds.map((f, i) => ({ key: fundKey(f), name: short(f.name), tone: FUND_TONES[i % FUND_TONES.length]! })),
  ];
  if (sp.account === "auxiliary" && aux) {
    return <AuxiliaryView account={aux} year={year} upto={upto} canEdit={canEnterOfferings(user)} currency={org.currency} tabs={tabs} />;
  }
  const fi = funds.findIndex((f) => fundKey(f) === sp.account);
  if (fi >= 0) {
    return <FundView fund={funds[fi]!} tabKey={fundKey(funds[fi]!)} theme={fi} year={year} upto={upto} canEdit={canEnterOfferings(user)} currency={org.currency} tabs={tabs} />;
  }
  const fmt = (n: number) => money(n, org.currency);
  // the month grid shows plain figures, like the sheet
  const groupLine = (key: string, label: string, g: { rows: Row[]; cells: number[] }): GridLine[] =>
    g.rows.length ? [{ kind: "group", key, label, cells: g.cells.slice(0, upto), rows: g.rows.map((r) => ({ key: `${key}-${r.key}`, label: r.label, cells: r.cells.slice(0, upto) })) }] : [];
  const canEdit = canEnterOfferings(user);

  if (!main) {
    return (
      <>
        <PageHeader title="Main account" />
        <Empty title="No payment accounts yet" icon={Landmark}>Add your church&apos;s accounts in <Link href="/admin/accounts" className="text-brand-600 underline">Payment accounts</Link> first.</Empty>
      </>
    );
  }

  const [v, expenseType, years, checks] = await Promise.all([
    loadAccount(main.id, year, upto),
    db.requestType.findFirst({ where: { key: "EXPENSE" }, select: { key: true } }),
    db.accountYear.findMany({ where: { accountId: main.id }, select: { year: true }, orderBy: { year: "asc" } }),
    db.accountBankCheck.findMany({ where: { accountId: main.id }, orderBy: { date: "desc" } }),
  ]);
  const s = v.summary;
  const firstSetup = years[0]?.year ?? null;
  const period = upto === 1 ? `January ${year}` : `January – ${MONTHS[upto - 1]} ${year}`;
  const q = (y: number, u: number) => `/accounts?year=${y}&upto=${u}`;
  const openMonths = v.district.months.filter((m) => m.state === "OVERDUE" || m.state === "DUE");
  const showMonths = v.district.months.filter((m) => m.key.startsWith(String(year)) || m.state === "OVERDUE");

  // the statement's flow, for the bar under the headline
  const out = s.expenditure + s.atLocal + s.toBePaid;
  const flowMax = Math.max(s.totalIncome, out + Math.max(0, s.localBalance), 1);

  return (
    <>
      <PageHeader
        title={main.name}
        subtitle={<>General summary for {period}{main.details ? <> · <span className="text-muted">{main.details}</span></> : null}</>}
        actions={
          <>
            <Link href={`/print/accounts?account=main&year=${year}&upto=${upto}`} target="_blank" className="btn-secondary"><Printer size={16} /> Print</Link>
            <Link href={`/api/accounts?account=main&year=${year}&upto=${upto}`} className="btn-secondary"><Download size={16} /> Spreadsheet</Link>
          </>
        }
      />

      <AccountTabs tabs={tabs} current="main" year={year} upto={upto} />
      <PeriodBar account="main" year={year} upto={upto} />

      {/* District reminder banner */}
      {openMonths.length > 0 && (
        <div className={`mb-6 flex flex-col gap-3 rounded-2xl p-4 ring-1 sm:flex-row sm:items-center ${openMonths.some((m) => m.state === "OVERDUE") ? "bg-rose-50 ring-rose-200" : "bg-amber-50 ring-amber-200"}`}>
          <BellRing className={openMonths.some((m) => m.state === "OVERDUE") ? "text-rose-600" : "text-amber-600"} size={22} />
          <div className="flex-1 text-sm">
            <div className="font-bold text-ink">
              {openMonths.map((m) => m.label).join(", ")}: {fmt(openMonths.reduce((a, m) => a + m.balance, 0))} to pay District
            </div>
            <div className="text-muted">
              District is paid in the first week of each month. {openMonths.some((m) => m.raised.length) ? "A requisition is already in progress for some of it." : "Raise an Administration requisition so it can be approved and paid."}
            </div>
          </div>
          {expenseType && openMonths.filter((m) => !m.raised.length).slice(0, 1).map((m) => (
            <Link key={m.key} href={`/requests/new?type=${expenseType.key}&district=${m.key}&amount=${m.balance}`} className="btn-primary whitespace-nowrap"><Plus size={16} /> Raise District payment</Link>
          ))}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          {/* ===== The account statement ===== */}
          <section className="card overflow-hidden">
            <div className="bg-gradient-to-br from-brand-700 via-brand-600 to-indigo-600 p-5 text-white">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-white/70"><Scale size={14} /> Account summary for the period</div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                <Big label="Total local balance" value={fmt(s.localBalance)} hint="What the church can use" big />
                <Big label="Total account balance" value={fmt(s.accountBalance)} hint="After overdue District money" />
                <Big label="Owed to District" value={fmt(s.atLocal + s.toBePaid)} hint={s.atLocal > 0 ? `${fmt(s.atLocal)} overdue` : "Nothing overdue"} />
              </div>
              {/* where the money went */}
              <div className="mt-5">
                <div className="flex h-3 overflow-hidden rounded-full bg-white/15">
                  <i className="block bg-rose-300" style={{ width: `${(s.expenditure / flowMax) * 100}%` }} title={`Expenditure ${fmt(s.expenditure)}`} />
                  <i className="block bg-amber-300" style={{ width: `${((s.atLocal + s.toBePaid) / flowMax) * 100}%` }} title="District" />
                  <i className="block bg-emerald-300" style={{ width: `${(Math.max(0, s.localBalance) / flowMax) * 100}%` }} title="Local balance" />
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-white/80">
                  <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-rose-300" />Spent {fmt(s.expenditure)}</span>
                  <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-300" />District {fmt(s.atLocal + s.toBePaid)}</span>
                  <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-300" />Left for the church {fmt(s.localBalance)}</span>
                </div>
              </div>
            </div>

            <div className="@container"><div className="grid gap-4 p-5 @3xl:grid-cols-2">
              {/* money in */}
              <div className="flex flex-col rounded-2xl bg-emerald-50/50 p-4 ring-1 ring-emerald-100">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-emerald-700"><ArrowDownLeft size={15} /> Money in</h3>
                <dl className="mt-3 space-y-1 text-sm">
                  <Item label="Balance brought forward" value={fmt(s.broughtForward)} muted={v.opening.source === "none"} />
                  <Item label="Income for the period" value={fmt(s.income)} />
                  <Parts
                    color="emerald"
                    parts={[
                      { label: "Systematic (local share)", value: s.systematic, dot: "bg-emerald-500" },
                      { label: "Departmental & others", value: s.others, dot: "bg-teal-400" },
                      { label: "District funds (held here)", value: s.district, dot: "bg-amber-400" },
                    ]}
                    fmt={fmt}
                  />
                  <Item label="Interest generated" value={fmt(s.interest)} />
                  {s.deposits > 0 && <Item label="Deposits" value={fmt(s.deposits)} />}
                  {s.adjIn > 0 && <Item label="Adjustments" value={fmt(s.adjIn)} />}
                </dl>
                <div className="mt-auto flex items-baseline justify-between gap-3 border-t border-emerald-200 pt-3">
                  <span className="text-sm font-bold text-emerald-900">Total income</span>
                  <span className="text-lg font-extrabold tabular-nums text-emerald-900">{fmt(s.totalIncome)}</span>
                </div>
              </div>

              {/* money out */}
              <div className="flex flex-col rounded-2xl bg-rose-50/50 p-4 ring-1 ring-rose-100">
                <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-rose-700"><ArrowUpRight size={15} /> Money out</h3>
                <dl className="mt-3 space-y-1 text-sm">
                  <Item label="Expenditure" value={fmt(s.expenditure)} />
                  <Parts
                    color="rose"
                    parts={[
                      { label: "Administrative expenses", value: s.admin, dot: "bg-rose-500" },
                      { label: "Departmental expenses", value: s.departmental, dot: "bg-pink-400" },
                      { label: "Paid to District", value: s.districtPaid, dot: "bg-amber-400" },
                      ...(s.charges > 0 ? [{ label: "Account charges", value: s.charges, dot: "bg-slate-400" }] : []),
                      ...(s.adjOut > 0 ? [{ label: "Adjustments", value: s.adjOut, dot: "bg-slate-300" }] : []),
                    ]}
                    fmt={fmt}
                  />
                </dl>
                <div className="mt-auto flex items-baseline justify-between gap-3 border-t border-rose-200 pt-3">
                  <span className="text-sm font-bold text-rose-900">Total spent</span>
                  <span className="text-lg font-extrabold tabular-nums text-rose-900">{fmt(s.expenditure)}</span>
                </div>
              </div>
            </div>

            </div>
            {/* how we get to the balance */}
            <div className="border-t border-slate-100 px-5 pb-5 pt-4">
              <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted"><Scale size={14} /> Working out the balance</h3>
              <ol className="space-y-1.5">
                <Step n={1} label="Total income" value={fmt(s.totalIncome)} />
                <Step n={2} op="−" label="Expenditure" value={fmt(s.expenditure)} />
                <Step n={3} op="−" label="District funds @ local" hint={s.atLocal > 0 ? "Overdue: past the first week" : "Nothing overdue"} value={fmt(s.atLocal)} warn={s.atLocal > 0} />
                <Step n={4} op="=" label="Total account balance" value={fmt(s.accountBalance)} result />
                <Step n={5} op="−" label="District funds to be paid" hint="Due in the coming first week" value={fmt(s.toBePaid)} />
                <Step n={6} op="=" label="Total local balance" value={fmt(s.localBalance)} result final />
              </ol>
            </div>
          </section>

          {/* ===== District tracker ===== */}
          <section className="card p-5">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold"><Building2 size={18} className="text-amber-600" /> District funds</h2>
                <p className="text-sm text-muted">Each month&apos;s District share is paid in the first week of the next month (by the {7}th), through an Administration requisition.</p>
              </div>
              <div className="flex gap-2 text-xs">
                <span className="rounded-lg bg-rose-50 px-2 py-1 font-semibold text-rose-700 ring-1 ring-rose-200">@ local {fmt(s.atLocal)}</span>
                <span className="rounded-lg bg-amber-50 px-2 py-1 font-semibold text-amber-800 ring-1 ring-amber-200">To be paid {fmt(s.toBePaid)}</span>
              </div>
            </div>
            {showMonths.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-4 text-sm text-muted">No District money recorded for {year} yet. It builds up from the weekly offerings.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {showMonths.map((m) => {
                  const st = STATE[m.state];
                  const pct = m.owed > 0 ? Math.min(100, (m.paid / m.owed) * 100) : 0;
                  return (
                    <div key={m.key} className={`rounded-2xl p-4 ring-1 ${st.cls}`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-ink">{m.label}</div>
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ${st.cls}`}><st.Icon size={12} />{st.label}{m.daysLate ? ` · ${m.daysLate}d` : ""}</span>
                      </div>
                      <div className="mt-2 text-xl font-extrabold tabular-nums text-ink">{fmt(m.owed)}</div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/70"><i className={`block h-full ${st.bar}`} style={{ width: `${m.state === "PAID" ? 100 : pct}%` }} /></div>
                      <div className="mt-2 text-xs text-muted">
                        {m.state === "PAID" ? <>Paid {fmt(m.paid)}</> : m.paid > 0 ? <>Paid {fmt(m.paid)} · {fmt(m.balance)} left</> : <>Due by {dayMonth(m.due)}</>}
                      </div>
                      {m.payments!.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {m.payments!.map((p) => <Link key={p.id} href={`/requests/${p.id}`} className="rounded bg-white/80 px-1.5 py-0.5 text-[11px] font-semibold text-brand-700 hover:underline">{p.refNo}</Link>)}
                        </div>
                      )}
                      {m.raised.length > 0 && m.state !== "PAID" && (
                        <div className="mt-2 text-xs">
                          {m.raised.map((r) => (
                            <Link key={r.id} href={`/requests/${r.id}`} className="font-semibold text-brand-700 hover:underline">
                              {r.refNo} · {r.status === "APPROVED" ? "approved, awaiting payment" : r.status === "PENDING" ? "in approval" : r.status.toLowerCase()}
                            </Link>
                          ))}
                        </div>
                      )}
                      {expenseType && (m.state === "OVERDUE" || m.state === "DUE") && !m.raised.length && (
                        <Link href={`/requests/new?type=${expenseType.key}&district=${m.key}&amount=${m.balance}`} className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline"><Plus size={13} /> Raise payment for {fmt(m.balance)}</Link>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

        </div>

        {/* ===== Right column: opening balance and treasury entries ===== */}
        <aside className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-1 flex items-center gap-2 font-bold"><PiggyBank size={18} className="text-brand-600" /> Balance brought forward</h2>
            {v.opening.source === "carried" ? (
              <>
                <div className="my-3 rounded-xl bg-emerald-50 p-3 ring-1 ring-emerald-200">
                  <div className="text-xl font-extrabold tabular-nums text-ink">{fmt(v.opening.amount)}</div>
                  <div className="text-xs text-emerald-800">Carried forward automatically from the end of {v.opening.fromYear}</div>
                </div>
                {canEdit && (
                  <details className="text-sm">
                    <summary className="cursor-pointer font-semibold text-brand-700">Enter a different figure</summary>
                    <OpeningForm accountId={main.id} year={year} />
                  </details>
                )}
              </>
            ) : v.opening.source === "entered" ? (
              <>
                <div className="my-3 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                  <div className="text-xl font-extrabold tabular-nums text-ink">{fmt(v.opening.amount)}</div>
                  <div className="text-xs text-muted">Entered for {year}{v.opening.note ? ` · ${v.opening.note}` : ""}</div>
                </div>
                {canEdit && (
                  <details className="text-sm">
                    <summary className="cursor-pointer font-semibold text-brand-700">Change it</summary>
                    <OpeningForm accountId={main.id} year={year} amount={v.opening.amount} note={v.opening.note} />
                    {firstSetup !== null && firstSetup < year && (
                      <ActionForm action={saveOpening} className="mt-2" submit="Use last year's closing instead" submitClass="btn-secondary w-full" confirm="Carry forward last year's closing balance instead?">
                        <input type="hidden" name="accountId" value={main.id} /><input type="hidden" name="year" value={year} /><input type="hidden" name="intent" value="carry" />
                      </ActionForm>
                    )}
                  </details>
                )}
              </>
            ) : (
              <>
                {canEdit ? <OpeningForm accountId={main.id} year={year} /> : <p className="text-sm text-muted">Not entered yet.</p>}
              </>
            )}
          </section>

          <EntriesPanel accountId={main.id} year={year} entries={v.entries} canEdit={canEdit} fmt={fmt} />
          <BankCheckPanel accountId={main.id} year={year} checks={checks} monthEnd={v.balances} canEdit={canEdit} fmt={fmt} />
        </aside>
      </div>

      <div className="mt-6">
      {/* ===== Month by month, like the sheet ===== */}
      <section className="card overflow-hidden">
        <div className="flex items-center gap-2 px-5 py-4">
          <Wallet size={18} className="text-brand-600" />
          <h2 className="text-lg font-bold">Month by month</h2>
        </div>
        <MonthGrid
          currency={org.currency}
          months={v.months.slice(0, upto)}
          lines={[
            { kind: "band", key: "b-in", label: "Income", tone: "emerald" },
            ...groupLine("in-sys", "Systematic (local share)", v.income.systematic),
            ...groupLine("in-oth", "Departmental & others", v.income.others),
            ...groupLine("in-dis", "District funds", v.income.district),
            ...v.otherIn.filter((r) => r.total > 0).map((r) => ({ kind: "single" as const, key: `in-${r.key}`, label: r.label, cells: r.cells.slice(0, upto) })),
            { kind: "total", key: "t-in", label: "Total in", cells: v.inCells.slice(0, upto), tone: "emerald" },
            { kind: "band", key: "b-out", label: "Expenditure", tone: "rose" },
            ...(v.spend.charges.total > 0 ? [{ kind: "single" as const, key: "out-charges", label: v.spend.charges.label, cells: v.spend.charges.cells.slice(0, upto) }] : []),
            ...groupLine("out-adm", "Administrative expenses", v.spend.admin),
            ...groupLine("out-dep", "Departmental expenses", v.spend.departmental),
            ...groupLine("out-dis", "Paid to District", v.spend.district),
            ...(v.spend.adjustments.total > 0 ? [{ kind: "single" as const, key: "out-adj", label: v.spend.adjustments.label, cells: v.spend.adjustments.cells.slice(0, upto) }] : []),
            { kind: "total", key: "t-out", label: "Total out", cells: v.spendCells.slice(0, upto), tone: "rose" },
            { kind: "balance", key: "bal", label: "Balance at month end", cells: v.balances.slice(0, upto), end: v.cashAtEnd },
          ]}
        />
        <p className="border-t border-slate-100 px-5 py-3 text-xs text-muted">The balance includes District&apos;s money until it is paid over. Offerings come from the weekly count sheet; expenses are payments recorded from this account.</p>
      </section>
      </div>
    </>
  );
}

function OpeningForm({ accountId, year, amount, note }: { accountId: string; year: number; amount?: number; note?: string | null }) {
  return (
    <ActionForm action={saveOpening} className="mt-3 space-y-3" submit="Save balance" submitClass="btn-primary w-full" confirm={`Save the balance brought forward into ${year}?`}>
      <input type="hidden" name="accountId" value={accountId} />
      <input type="hidden" name="year" value={year} />
      <div>
        <label className="label">Amount</label>
        <input name="broughtForward" required inputMode="decimal" defaultValue={amount !== undefined ? amount.toFixed(2) : ""} className="input text-right text-lg font-bold" placeholder="e.g. 2,582.90" />
      </div>
      <div>
        <label className="label">Note (optional)</label>
        <input name="note" defaultValue={note ?? ""} className="input" placeholder="e.g. From the 2025 general summary" />
      </div>
    </ActionForm>
  );
}





