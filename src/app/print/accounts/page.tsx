import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { fileUrl } from "@/lib/storage";
import { date } from "@/lib/format";
import { canViewOfferings, MONTHS } from "@/lib/offerings";
import { loadAccount, mainAccount, type Row } from "@/lib/accounts";
import { PrintButton } from "@/components/PrintButton";
import { auxiliaryAccount, loadAuxiliary } from "@/lib/auxiliary";
import { fundAccounts, fundKey, loadFund } from "@/lib/funds";
import { db } from "@/lib/db";

export const metadata = { title: "Account summary" };

/** Hide all but the last 4 digits of any account number in the account's details: "Ecobank 1441004894178" → "Ecobank •••••••••4178" */
const maskNumbers = (t: string) => t.replace(/\d[\d\s-]{4,}\d/g, (m) => {
  const digits = m.replace(/\D/g, "");
  return digits.length < 6 ? m : "•".repeat(digits.length - 4) + digits.slice(-4);
});

export default async function PrintAccounts({ searchParams }: { searchParams: Promise<{ year?: string; upto?: string; account?: string }> }) {
  const user = await requireUser();
  if (!canViewOfferings(user)) redirect("/dashboard");
  const org = await requireOrg();
  const sp = await searchParams;
  const now = new Date();
  const year = Number(sp.year) || now.getFullYear();
  const upto = Math.min(Math.max(Number(sp.upto) || 12, 1), 12);
  const aux = sp.account === "auxiliary" ? await auxiliaryAccount() : null;
  const fund = !aux && sp.account && sp.account !== "main" ? (await fundAccounts()).find((f) => fundKey(f) === sp.account) ?? null : null;
  const main = aux ?? fund ?? (await mainAccount());
  if (!main) redirect("/accounts");
  const n = (x: number) => (x ? x.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—");
  const months = MONTHS.slice(0, upto);
  const sum = (c: number[]) => c.slice(0, upto).reduce((a, b) => a + b, 0);

  const Block = ({ title, rows, cells }: { title: string; rows: Row[]; cells: number[] }) =>
    rows.length ? (
      <table className="block mb-3 w-full border-collapse">
        <thead>
          <tr className="bg-slate-100"><th className="border border-slate-300 px-1.5 py-1 text-left">{title}</th>{months.map((m) => <th key={m} className="border border-slate-300 px-1.5 py-1 text-right">{m.slice(0, 3).toUpperCase()}</th>)}<th className="border border-slate-300 px-1.5 py-1 text-right">TOTAL</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}><td className="border border-slate-300 px-1.5 py-0.5">{r.label}</td>{r.cells.slice(0, upto).map((c, i) => <td key={i} className="border border-slate-300 px-1.5 py-0.5 text-right tabular-nums">{n(c)}</td>)}<td className="border border-slate-300 px-1.5 py-0.5 text-right font-semibold tabular-nums">{n(r.total)}</td></tr>
          ))}
          <tr className="font-bold"><td className="border border-slate-300 px-1.5 py-0.5">TOTAL</td>{cells.slice(0, upto).map((c, i) => <td key={i} className="border border-slate-300 px-1.5 py-0.5 text-right tabular-nums">{n(c)}</td>)}<td className="border border-slate-300 px-1.5 py-0.5 text-right tabular-nums">{n(sum(cells))}</td></tr>
        </tbody>
      </table>
    ) : null;

  const L = ({ k, v: val, b }: { k: string; v: number; b?: boolean }) => (
    <tr className={b ? "font-bold" : ""}><td className="border border-slate-300 px-2 py-1">{k}</td><td className="border border-slate-300 px-2 py-1 text-right tabular-nums">{val.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td></tr>
  );

  const Head = ({ title }: { title: string }) => (
    <header className="mb-4 flex items-center gap-4 border-b-2 border-ink pb-3">
      {org.logoKey && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={fileUrl(org.logoKey)!} alt="" className="h-12 w-12 object-contain" />
      )}
      <div className="flex-1">
        <p className="whitespace-pre-line text-[10px] font-bold uppercase leading-tight tracking-wide text-muted">{org.letterhead || org.name}</p>
        <h1 className="mt-1 text-lg font-extrabold uppercase">{title}</h1>
        {main.details && <p className="text-[10px] text-muted">{maskNumbers(main.details)}</p>}
      </div>
      <p className="text-right text-[10px] text-muted">Prepared {date(new Date(), true)}<br />by {user.name}</p>
    </header>
  );
  const Shell = ({ children, account }: { children: React.ReactNode; account: string }) => (
    <div className="min-h-dvh bg-canvas py-6 print:bg-white print:py-0">
      <style>{`@page { size: A4 landscape; margin: 10mm; @bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 8pt; color: #64748b; } } @media print { tr, .block { break-inside: avoid; } }`}</style>
      <div className="no-print mx-auto mb-5 flex max-w-[297mm] items-center gap-3 px-4">
        <a href={`/accounts?account=${account}&year=${year}&upto=${upto}`} className="text-sm font-semibold text-brand-600">← Back</a>
        <span className="flex-1" />
        <PrintButton />
      </div>
      <article className="mx-auto max-w-[297mm] bg-white p-8 text-[10px] shadow-xl print:max-w-none print:p-0 print:shadow-none">{children}</article>
    </div>
  );
  const Signatures = () => (
    <div className="block mt-10 grid grid-cols-3 gap-10 text-center">
      {["Treasurer", "Assistant Treasurer", "Auditor"].map((r) => (
        <div key={r}><div className="h-8 border-b border-ink" /><p className="mt-1 font-semibold">{r}</p></div>
      ))}
    </div>
  );
  const BankLine = ({ monthEnd, accountId }: { monthEnd: number[]; accountId: string }) => <BankCheckLine accountId={accountId} year={year} monthEnd={monthEnd} />;

  if (aux) {
    const a = await loadAuxiliary(aux.id, year, upto);
    const x = a.summary;
    const inRows = [...a.income, ...a.otherIn.filter((r) => r.total)];
    const outRows = [...a.spending, ...a.otherOut.filter((r) => r.total)];
    return (
      <Shell account="auxiliary">
        <Head title={`${aux.name}: income and expenditure, January – ${MONTHS[upto - 1]} ${year}`} />
        <Block title="INCOME FOR THE PERIOD" rows={inRows} cells={a.inCells} />
        <Block title="EXPENDITURE" rows={outRows} cells={a.spendCells} />
        <div className="block mt-5 grid grid-cols-3 gap-4">
          <table className="col-span-2 w-full border-collapse self-start">
            <thead><tr className="bg-slate-100">{["DEPARTMENTAL BALANCES", "BBF", "INCOME", "EXPENSES", "BALANCE"].map((h, i) => <th key={h} className={`border border-slate-300 px-2 py-1 ${i ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
            <tbody>
              {a.balances.map((b) => (
                <tr key={b.departmentId}>
                  <td className="border border-slate-300 px-2 py-0.5">{b.name}</td>
                  {[b.opening, b.income, b.expenses, b.balance].map((val, i) => <td key={i} className={`border border-slate-300 px-2 py-0.5 text-right tabular-nums ${i === 3 ? "font-semibold" : ""}`}>{n(val)}</td>)}
                </tr>
              ))}
              {(a.generalOpening || a.generalIn || a.generalOut) ? (
                <tr><td className="border border-slate-300 px-2 py-0.5">Account (interest, deposits, charges)</td>{[a.generalOpening, a.generalIn, a.generalOut, a.generalBalance].map((val, i) => <td key={i} className="border border-slate-300 px-2 py-0.5 text-right tabular-nums">{n(val)}</td>)}</tr>
              ) : null}
              <tr className="font-bold"><td className="border border-slate-300 px-2 py-0.5">TOTAL</td>{[x.broughtForward, x.income + a.generalIn, x.expenditure, x.balance].map((val, i) => <td key={i} className="border border-slate-300 px-2 py-0.5 text-right tabular-nums">{n(val)}</td>)}</tr>
            </tbody>
          </table>
          <table className="w-full border-collapse self-start">
            <thead><tr className="bg-slate-100"><th className="border border-slate-300 px-2 py-1 text-left">ACCOUNT SUMMARY FOR THE PERIOD</th><th className="border border-slate-300 px-2 py-1 text-right">TOTAL</th></tr></thead>
            <tbody>
              <L k={`BBF @ Dec. 31, ${year - 1}`} v={x.broughtForward} />{x.deposits > 0 && <L k="Initial deposit" v={x.deposits} />}
              <L k="Interest" v={x.interest} /><L k="Income for the period" v={x.income} />{x.adjIn > 0 && <L k="Adjustments" v={x.adjIn} />}
              <L k="Total income" v={x.totalIncome} b /><L k="Expenditure" v={x.expenditure} />
              <L k="Bal. at end of period" v={x.balance} b />
            </tbody>
          </table>
        </div>
        <BankLine accountId={aux.id} monthEnd={a.monthEnd} />
        <Signatures />
      </Shell>
    );
  }

  if (fund) {
    const f = await loadFund(fund, year, upto);
    const x = f.summary;
    const split = fund.parts.length > 1;
    const th = "border border-slate-300 px-2 py-1";
    const td = "border border-slate-300 px-2 py-0.5 text-right tabular-nums";
    return (
      <Shell account={fundKey(fund)}>
        <Head title={`${fund.departmentName} end of year financial report, ${year}: income and expenses, January – ${MONTHS[upto - 1]}`} />
        <div className="block grid grid-cols-2 gap-6">
          <table className="w-full border-collapse self-start">
            <thead>
              <tr className="bg-slate-100"><th className={`${th} text-left`}>MONTH</th>{fund.parts.map((p) => split ? [<th key={p + "i"} className={`${th} text-right`}>{p.toUpperCase()} INCOME</th>, <th key={p + "e"} className={`${th} text-right`}>EXPENDITURE</th>] : [<th key="i" className={`${th} text-right`}>INCOME</th>, <th key="e" className={`${th} text-right`}>EXPENDITURE</th>])}</tr>
            </thead>
            <tbody>
              {MONTHS.slice(0, upto).map((m, i) => (
                <tr key={m}><td className="border border-slate-300 px-2 py-0.5">{m.toUpperCase()}</td>{fund.parts.map((_, k) => [<td key={k + "i"} className={td}>{n(f.income[k]!.cells[i]!)}</td>, <td key={k + "e"} className={td}>{n(f.spending[k]!.cells[i]!)}</td>])}</tr>
              ))}
              <tr className="font-bold"><td className="border border-slate-300 px-2 py-0.5">TOTAL</td>{fund.parts.map((_, k) => [<td key={k + "i"} className={td}>{n(f.income[k]!.total)}</td>, <td key={k + "e"} className={td}>{n(f.spending[k]!.total)}</td>])}</tr>
            </tbody>
          </table>
          <table className="w-full border-collapse self-start">
            <thead><tr className="bg-slate-100"><th className={`${th} text-left`}>ACCT. SUMMARY FOR THE PERIOD</th>{(split ? fund.parts : ["TOTAL"]).map((p) => <th key={p} className={`${th} text-right`}>{p.toUpperCase()}</th>)}</tr></thead>
            <tbody>
              {[
                [`BBF from Dec. ${year - 1}`, f.parts.map((p) => p.opening)],
                ...(x.deposits ? [["Initial deposit", [x.deposits]] as const] : []),
                ["Interest", [x.interest]],
                ["Income", f.parts.map((p) => p.income)],
                ["Total income", f.parts.map((p) => p.opening + p.income + p.otherIn)],
                ["Bank charges", [x.charges]],
                ["Expenditure", f.parts.map((p) => p.expenses)],
                ["Bal. at end of period", f.parts.map((p) => p.balance)],
              ].map(([k, vals]) => (
                <tr key={k as string} className={/Total|Bal\./.test(k as string) ? "font-bold" : ""}>
                  <td className="border border-slate-300 px-2 py-0.5">{k as string}</td>
                  {fund.parts.map((_, i) => <td key={i} className={td}>{(vals as readonly number[])[i] !== undefined ? n((vals as readonly number[])[i]!) : ""}</td>)}
                </tr>
              ))}
              {split && <tr className="font-bold"><td className="border border-slate-300 px-2 py-0.5">At bank</td><td colSpan={fund.parts.length} className={td}>{n(x.balance)}</td></tr>}
            </tbody>
          </table>
        </div>
        <BankLine accountId={fund.id} monthEnd={f.monthEnd} />
        <Signatures />
      </Shell>
    );
  }

  const v = await loadAccount(main.id, year, upto);
  const s = v.summary;

  return (
    <div className="min-h-dvh bg-canvas py-6 print:bg-white print:py-0">
      <style>{`@page { size: A4 landscape; margin: 10mm; @bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 8pt; color: #64748b; } } @media print { tr, .block { break-inside: avoid; } }`}</style>
      <div className="no-print mx-auto mb-5 flex max-w-[297mm] items-center gap-3 px-4">
        <a href={`/accounts?account=main&year=${year}&upto=${upto}`} className="text-sm font-semibold text-brand-600">← Back</a>
        <span className="flex-1" />
        <PrintButton />
      </div>
      <article className="mx-auto max-w-[297mm] bg-white p-8 text-[10px] shadow-xl print:max-w-none print:p-0 print:shadow-none">
        <header className="mb-4 flex items-center gap-4 border-b-2 border-ink pb-3">
          {org.logoKey && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl(org.logoKey)!} alt="" className="h-12 w-12 object-contain" />
          )}
          <div className="flex-1">
            <p className="whitespace-pre-line text-[10px] font-bold uppercase leading-tight tracking-wide text-muted">{org.letterhead || org.name}</p>
            <h1 className="mt-1 text-lg font-extrabold uppercase">{main.name}: general summary, January – {MONTHS[upto - 1]} {year}</h1>
            {main.details && <p className="text-[10px] text-muted">{maskNumbers(main.details)}</p>}
          </div>
          <p className="text-right text-[10px] text-muted">Prepared {date(new Date(), true)}<br />by {user.name}</p>
        </header>

        <h2 className="mb-1 text-xs font-extrabold uppercase">Income</h2>
        <Block title="SYSTEMATIC (LOCAL SHARE)" rows={v.income.systematic.rows} cells={v.income.systematic.cells} />
        <Block title="DEPARTMENTAL & OTHERS" rows={v.income.others.rows} cells={v.income.others.cells} />
        <Block title="DISTRICT FUNDS" rows={v.income.district.rows} cells={v.income.district.cells} />
        <Block title="CONFERENCE FUNDS" rows={v.income.conference.rows} cells={v.income.conference.cells} />
        <h2 className="mb-1 mt-4 text-xs font-extrabold uppercase">Expenditure</h2>
        <Block title="ADMINISTRATIVE EXPENSES" rows={v.spend.admin.rows} cells={v.spend.admin.cells} />
        <Block title="DEPARTMENTAL EXPENSES" rows={v.spend.departmental.rows} cells={v.spend.departmental.cells} />
        <Block title="PAID TO DISTRICT" rows={v.spend.district.rows} cells={v.spend.district.cells} />
        <Block title="PAID TO CONFERENCE" rows={v.spend.conference.rows} cells={v.spend.conference.cells} />

        <div className="block mt-5 grid grid-cols-3 gap-4">
          <table className="w-full border-collapse self-start">
            <thead><tr className="bg-slate-100"><th className="border border-slate-300 px-2 py-1 text-left">INCOME SUMMARY</th><th className="border border-slate-300 px-2 py-1 text-right">AMOUNT</th></tr></thead>
            <tbody>
              <L k="Systematic" v={s.systematic} /><L k="Departmental & others" v={s.others} />
              <L k="Total (local)" v={s.systematic + s.others} b />{v.bodies.map((b) => <L key={b.key} k={`${b.name} funds`} v={b.income} />)}
              <L k="Total income for period" v={s.income} b />
            </tbody>
          </table>
          <table className="w-full border-collapse self-start">
            <thead><tr className="bg-slate-100"><th className="border border-slate-300 px-2 py-1 text-left">EXPENDITURE SUMMARY</th><th className="border border-slate-300 px-2 py-1 text-right">AMOUNT</th></tr></thead>
            <tbody>
              <L k="Account charges" v={s.charges} /><L k="Local expenses" v={s.admin + s.departmental} />
              {v.bodies.map((b) => <L key={b.key} k={`Paid to ${b.name}`} v={b.paidOut} />)}{s.adjOut > 0 && <L k="Adjustments" v={s.adjOut} />}
              <L k="Total" v={s.expenditure} b />
            </tbody>
          </table>
          <table className="w-full border-collapse self-start">
            <thead><tr className="bg-slate-100"><th className="border border-slate-300 px-2 py-1 text-left">ACCOUNT SUMMARY FOR THE PERIOD</th><th className="border border-slate-300 px-2 py-1 text-right">TOTAL</th></tr></thead>
            <tbody>
              <L k={`BBF from Dec. ${year - 1}`} v={s.broughtForward} />
              {v.bodies.filter((b) => b.opening > 0).map((b) => <L key={b.key} k={`   of which ${b.name}`} v={b.opening} />)}{s.deposits > 0 && <L k="Deposits" v={s.deposits} />}
              <L k="Interest" v={s.interest} /><L k="Income" v={s.income} />{s.adjIn > 0 && <L k="Adjustments" v={s.adjIn} />}
              <L k="Total income" v={s.totalIncome} b /><L k="Expenditure" v={s.expenditure} />
              {v.bodies.map((b) => <L key={b.key} k={`${b.name} funds @ local`} v={b.atLocal} />)}<L k="Total account balance" v={s.accountBalance} b />
              {v.bodies.map((b) => <L key={b.key} k={`${b.name} funds to be paid`} v={b.toBePaid} />)}<L k="Total local balance" v={s.localBalance} b />
            </tbody>
          </table>
        </div>

        <BankLine accountId={main.id} monthEnd={v.balances} />
        <Signatures />
      </article>
    </div>
  );
}

/** The latest bank statement balance in the year, against the worked-out balance for that month */
async function BankCheckLine({ accountId, year, monthEnd }: { accountId: string; year: number; monthEnd: number[] }) {
  const c = await db.accountBankCheck.findFirst({
    where: { accountId, date: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } },
    orderBy: { date: "desc" },
  });
  if (!c) return null;
  const m = c.date.getUTCMonth();
  const calc = monthEnd[m] ?? 0;
  const diff = Math.round((c.amount - calc) * 100) / 100;
  const f = (x: number) => x.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <table className="block mt-4 w-1/2 border-collapse">
      <thead><tr className="bg-slate-100"><th className="border border-slate-300 px-2 py-1 text-left">BANK CHECK</th><th className="border border-slate-300 px-2 py-1 text-right">AMOUNT</th></tr></thead>
      <tbody>
        <tr><td className="border border-slate-300 px-2 py-1">Bank statement, {date(c.date)}{c.note ? ` (${c.note})` : ""}</td><td className="border border-slate-300 px-2 py-1 text-right tabular-nums">{f(c.amount)}</td></tr>
        <tr><td className="border border-slate-300 px-2 py-1">Worked out, end of {MONTHS[m]}</td><td className="border border-slate-300 px-2 py-1 text-right tabular-nums">{f(calc)}</td></tr>
        <tr className="font-bold"><td className="border border-slate-300 px-2 py-1">Difference</td><td className="border border-slate-300 px-2 py-1 text-right tabular-nums">{f(diff)}</td></tr>
      </tbody>
    </table>
  );
}
