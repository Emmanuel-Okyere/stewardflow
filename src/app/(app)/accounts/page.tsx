import Link from "next/link";
import { redirect } from "next/navigation";
import { Landmark, Printer, Download, ArrowDownLeft, ArrowUpRight, PiggyBank, BellRing, Plus, Wallet, Scale } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { db } from "@/lib/db";
import { money } from "@/lib/format";
import { canEnterOfferings, canViewOfferings, MONTHS } from "@/lib/offerings";
import { loadAccount, mainAccount, type Row } from "@/lib/accounts";
import { PageHeader, Empty } from "@/components/ui";
import { ActionForm } from "@/components/ActionForm";
import { MonthGrid, type GridLine } from "@/components/accounts/MonthGrid";
import { Big, Item, Parts, Step } from "@/components/accounts/Statement";
import { AccountTabs, BankCheckPanel, EntriesPanel, PeriodBar, type AccountTab } from "@/components/accounts/AccountChrome";
import { AuxiliaryView } from "@/components/accounts/AuxiliaryView";
import { auxiliaryAccount } from "@/lib/auxiliary";
import { fundAccounts, fundKey } from "@/lib/funds";
import { shortAccountName } from "@/lib/account-names";
import { MainOpeningForm } from "@/components/accounts/MainOpeningForm";
import { BODY_TONE, needsRaising, raiseHref, Remittances } from "@/components/accounts/Remittances";
import { FundView } from "@/components/accounts/FundView";
import { saveOpening } from "./actions";

export const metadata = { title: "Accounts" };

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
  const toPay = v.bodies.map((b) => ({ ...b, open: b.months.filter((m) => (m.state === "OVERDUE" || m.state === "DUE") && m.open > 0) })).filter((b) => b.open.length);
  const late = toPay.some((b) => b.open.some((m) => m.state === "OVERDUE"));
  const openingParts = v.bodies.map((b) => ({ name: b.name, amount: b.opening }));
  const owedOpening = openingParts.reduce((a, p) => a + p.amount, 0);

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

      {/* what needs paying to District and Conference */}
      {toPay.length > 0 && (
        <div className={`mb-6 flex flex-col gap-3 rounded-2xl p-4 ring-1 sm:flex-row sm:items-center ${late ? "bg-rose-50 ring-rose-200" : "bg-amber-50 ring-amber-200"}`}>
          <BellRing className={`shrink-0 ${late ? "text-rose-600" : "text-amber-600"}`} size={22} />
          <div className="flex-1 space-y-1 text-sm">
            {toPay.map((b) => (
              <div key={b.key}>
                <span className="font-bold text-ink">{fmt(b.open.reduce((a, m) => a + m.open, 0))} to pay {b.name}</span>
                <span className="text-muted"> · {b.open.map((m) => m.label).join(", ")}{b.open.some((m) => m.raised.length) ? " · requisition in progress" : ""}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {expenseType && toPay.flatMap((b) => b.open.filter(needsRaising).slice(0, 1).map((m) => (
              <Link key={b.key} href={raiseHref(expenseType.key, b.key, m)} className="btn-primary whitespace-nowrap"><Plus size={16} /> Pay {b.name}</Link>
            )))}
          </div>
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
                <Big label="Total account balance" value={fmt(s.accountBalance)} hint="After overdue District and Conference money" />
                <Big label="Owed to District and Conference" value={fmt(s.atLocal + s.toBePaid)} hint={s.atLocal > 0 ? `${fmt(s.atLocal)} overdue` : "Nothing overdue"} />
              </div>
              {/* where the money went */}
              <div className="mt-5">
                <div className="flex h-3 overflow-hidden rounded-full bg-white/15">
                  <i className="block bg-rose-300" style={{ width: `${(s.expenditure / flowMax) * 100}%` }} title={`Expenditure ${fmt(s.expenditure)}`} />
                  {v.bodies.map((b) => <i key={b.key} className={`block ${BODY_TONE[b.key].dot}`} style={{ width: `${((b.atLocal + b.toBePaid) / flowMax) * 100}%` }} title={`${b.name} ${fmt(b.atLocal + b.toBePaid)}`} />)}
                  <i className="block bg-emerald-300" style={{ width: `${(Math.max(0, s.localBalance) / flowMax) * 100}%` }} title="Local balance" />
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-white/80">
                  <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-rose-300" />Spent {fmt(s.expenditure)}</span>
                  {v.bodies.map((b) => <span key={b.key}><i className={`mr-1 inline-block h-2 w-2 rounded-full ${BODY_TONE[b.key].dot}`} />{b.name} {fmt(b.atLocal + b.toBePaid)}</span>)}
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
                  {owedOpening > 0 && (
                    <Parts
                      color="emerald"
                      parts={[{ label: "Local", value: s.broughtForward - owedOpening, dot: "bg-emerald-500" }, ...v.bodies.map((b) => ({ label: b.name, value: b.opening, dot: BODY_TONE[b.key].dot }))]}
                      fmt={fmt}
                    />
                  )}
                  <Item label="Income for the period" value={fmt(s.income)} />
                  <Parts
                    color="emerald"
                    parts={[
                      { label: "Systematic (local share)", value: s.systematic, dot: "bg-emerald-500" },
                      { label: "Departmental & others", value: s.others, dot: "bg-teal-400" },
                      ...v.bodies.map((b) => ({ label: `${b.name} funds (held here)`, value: b.income, dot: BODY_TONE[b.key].dot })),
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
                      ...v.bodies.map((b) => ({ label: `Paid to ${b.name}`, value: b.paidOut, dot: BODY_TONE[b.key].dot })),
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
                {v.bodies.map((b, i) => <Step key={b.key} n={3 + i} op="−" label={`${b.name} funds @ local`} hint={b.atLocal > 0 ? "Overdue: past the first week" : undefined} value={fmt(b.atLocal)} warn={b.atLocal > 0} />)}
                <Step n={5} op="=" label="Total account balance" value={fmt(s.accountBalance)} result />
                {v.bodies.map((b, i) => <Step key={b.key} n={6 + i} op="−" label={`${b.name} funds to be paid`} value={fmt(b.toBePaid)} />)}
                <Step n={8} op="=" label="Total local balance" value={fmt(s.localBalance)} result final />
              </ol>
            </div>
          </section>

          <Remittances bodies={v.bodies} year={year} typeKey={expenseType?.key ?? null} fmt={fmt} />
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
                  <OpeningSplit total={v.opening.amount} parts={openingParts} fmt={fmt} />
                </div>
                {canEdit && (
                  <details className="text-sm">
                    <summary className="cursor-pointer font-semibold text-brand-700">Enter a different figure</summary>
                    <MainOpeningForm key={`${year}-${v.opening.source}`} accountId={main.id} year={year} amount={v.opening.amount} parts={openingParts} currency={org.currency} />
                  </details>
                )}
              </>
            ) : v.opening.source === "entered" ? (
              <>
                <div className="my-3 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                  <div className="text-xl font-extrabold tabular-nums text-ink">{fmt(v.opening.amount)}</div>
                  <div className="text-xs text-muted">Entered for {year}{v.opening.note ? ` · ${v.opening.note}` : ""}</div>
                  <OpeningSplit total={v.opening.amount} parts={openingParts} fmt={fmt} />
                </div>
                {canEdit && (
                  <details className="text-sm">
                    <summary className="cursor-pointer font-semibold text-brand-700">Change it</summary>
                    <MainOpeningForm key={`${year}-${v.opening.source}`} accountId={main.id} year={year} amount={v.opening.amount} parts={openingParts} note={v.opening.note} currency={org.currency} />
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
                {canEdit ? <MainOpeningForm key={`${year}-${v.opening.source}`} accountId={main.id} year={year} parts={openingParts} currency={org.currency} /> : <p className="text-sm text-muted">Not entered yet.</p>}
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
            ...groupLine("in-con", "Conference funds", v.income.conference),
            ...v.otherIn.filter((r) => r.total > 0).map((r) => ({ kind: "single" as const, key: `in-${r.key}`, label: r.label, cells: r.cells.slice(0, upto) })),
            { kind: "total", key: "t-in", label: "Total in", cells: v.inCells.slice(0, upto), tone: "emerald" },
            { kind: "band", key: "b-out", label: "Expenditure", tone: "rose" },
            ...(v.spend.charges.total > 0 ? [{ kind: "single" as const, key: "out-charges", label: v.spend.charges.label, cells: v.spend.charges.cells.slice(0, upto) }] : []),
            ...groupLine("out-adm", "Administrative expenses", v.spend.admin),
            ...groupLine("out-dep", "Departmental expenses", v.spend.departmental),
            ...groupLine("out-dis", "Paid to District", v.spend.district),
            ...groupLine("out-con", "Paid to Conference", v.spend.conference),
            ...(v.spend.adjustments.total > 0 ? [{ kind: "single" as const, key: "out-adj", label: v.spend.adjustments.label, cells: v.spend.adjustments.cells.slice(0, upto) }] : []),
            { kind: "total", key: "t-out", label: "Total out", cells: v.spendCells.slice(0, upto), tone: "rose" },
            { kind: "balance", key: "bal", label: "Balance at month end", cells: v.balances.slice(0, upto), end: v.cashAtEnd },
          ]}
        />
        <p className="border-t border-slate-100 px-5 py-3 text-xs text-muted">The balance includes District&apos;s and Conference&apos;s money until it is paid over. Offerings come from the weekly count sheet; expenses are payments recorded from this account.</p>
      </section>
      </div>
    </>
  );
}

/** How much of the balance brought forward is the church's, District's and Conference's */
function OpeningSplit({ total, parts, fmt }: { total: number; parts: { name: string; amount: number }[]; fmt: (n: number) => string }) {
  const owed = parts.reduce((a, p) => a + p.amount, 0);
  return (
    <dl className="mt-2 space-y-0.5 border-t border-black/5 pt-2 text-xs">
      {[{ name: "Local", amount: total - owed }, ...parts].map((p) => (
        <div key={p.name} className="flex justify-between gap-3"><dt className="text-muted">{p.name}</dt><dd className="font-semibold tabular-nums">{fmt(p.amount)}</dd></div>
      ))}
    </dl>
  );
}
