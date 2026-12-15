import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { fileUrl } from "@/lib/storage";
import { date, money } from "@/lib/format";
import { canViewOfferings, MONTHS } from "@/lib/offerings";
import { loadDeposits } from "@/lib/deposits";
import { PrintButton } from "@/components/PrintButton";

export const metadata = { title: "Deposits" };
const dm = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export default async function PrintDeposits({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const user = await requireUser();
  if (!canViewOfferings(user)) redirect("/dashboard");
  const org = await requireOrg();
  const mp = (await searchParams).month ?? "";
  const now = new Date();
  const [y, m] = /^\d{4}-\d{2}$/.test(mp) ? (mp.split("-").map(Number) as [number, number]) : [now.getFullYear(), now.getMonth() + 1];
  const d = await loadDeposits(y, m);
  const n = (v: number) => (v ? v.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—");
  const Head = ({ first }: { first: string }) => (
    <thead><tr className="border-b border-ink text-left text-[10px] uppercase tracking-wide text-muted">
      <th className="w-[30%] py-0.5 font-semibold">{first}</th>
      {d.dates.map((x, i) => <th key={x} className="text-right font-semibold">Week {i + 1}<br /><span className="normal-case">{dm(x)}</span></th>)}
      <th className="text-right font-semibold">Total</th>
    </tr></thead>
  );
  const Row = ({ label, cells, total, bold, indent }: { label: string; cells: number[]; total: number; bold?: boolean; indent?: boolean }) => (
    <tr className={`border-b border-line ${bold ? "font-bold" : ""}`}>
      <td className={`py-0.5 ${indent ? "pl-3 italic text-muted" : ""}`}>{label}</td>
      {cells.map((v, i) => <td key={i} className="text-right tabular-nums">{n(v)}</td>)}
      <td className="text-right font-semibold tabular-nums">{n(total)}</td>
    </tr>
  );

  return (
    <div className="min-h-dvh bg-canvas py-6 print:bg-white print:py-0">
      <style>{`@page { size: A4 landscape; margin: 10mm; @bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 8pt; color: #64748b; } } @media print { .keep { break-inside: avoid; } }`}</style>
      <div className="no-print mx-auto mb-5 flex max-w-[297mm] items-center gap-3 px-4">
        <a href={`/offerings/deposits?month=${y}-${String(m).padStart(2, "0")}`} className="text-sm font-semibold text-brand-600">← Back</a>
        <span className="flex-1" />
        <PrintButton />
      </div>
      <article className="mx-auto max-w-[297mm] space-y-5 bg-white p-8 text-[11px] shadow-xl print:max-w-none print:p-0 print:shadow-none">
        <header className="flex items-center gap-4 border-b-2 border-ink pb-3">
          {org.logoKey && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl(org.logoKey)!} alt="" className="h-12 w-12 object-contain" />
          )}
          <div className="flex-1">
            <p className="whitespace-pre-line text-[10px] font-bold uppercase leading-tight tracking-wide text-muted">{org.letterhead || org.name}</p>
            <h1 className="mt-1 text-xl font-extrabold uppercase">Deposits for {MONTHS[m - 1]}, {y}</h1>
          </div>
          <p className="text-right text-[10px] text-muted">Prepared {date(new Date(), true)}<br />by {user.name}</p>
        </header>

        <div className="keep"><p className="mb-1 font-bold uppercase tracking-wider">Deposits</p>
          <table className="w-full"><Head first="Deposit" /><tbody>
            {d.deposits.flatMap((x) => [
              <Row key={x.key} label={x.label} cells={x.cells} total={x.total} />,
              ...(x.key === "church" && d.district.total > 0 ? [<Row key="district" label="District Deposit" cells={d.district.cells} total={d.district.total} indent />] : []),
            ])}
            <Row label="Total to bank" cells={d.depositCells} total={d.depositTotal} bold />
          </tbody></table>
        </div>

        {d.auxRows.length > 0 && (
          <div className="keep"><p className="mb-1 font-bold uppercase tracking-wider">Auxiliary income</p>
            <table className="w-full"><Head first="Department" /><tbody>
              {d.auxRows.map((r) => <Row key={r.key} label={r.label} cells={r.cells} total={r.total} />)}
              <Row label="Total" cells={d.deposits[2]!.cells} total={d.deposits[2]!.total} bold />
            </tbody></table>
          </div>
        )}

        {d.funds.map((f) => (
          <div key={f.id} className="keep"><p className="mb-1 font-bold uppercase tracking-wider">{f.name}</p>
            <table className="w-full"><Head first="" /><tbody>
              <Row label="Income" cells={f.income} total={f.totalIn} />
              <Row label="Expenditure" cells={f.expense} total={f.totalOut} />
            </tbody></table>
          </div>
        ))}

        {d.expenseGroups.length > 0 && (
          <div className="keep"><p className="mb-1 font-bold uppercase tracking-wider">Paid out</p>
            <table className="w-full"><Head first="Account / for" /><tbody>
              {d.expenseGroups.flatMap((g) => [
                <Row key={g.account} label={`From ${g.account}`} cells={g.cells} total={g.total} bold />,
                ...g.lines.map((l) => <Row key={`${g.account}-${l.key}`} label={l.label} cells={l.cells} total={l.total} indent />),
              ])}
              <Row label="Total paid out" cells={d.expenseCells} total={d.expenseTotal} bold />
            </tbody></table>
          </div>
        )}

        <div className="grid grid-cols-3 gap-8 pt-6 text-[10px]">
          {["Treasurer", "Assistant Treasurer", "Auditor"].map((l) => (
            <div key={l}><div className="h-9 border-b border-ink" /><p className="mt-1 font-semibold">{l}</p><p className="text-muted">Name, signature and date</p></div>
          ))}
        </div>
      </article>
    </div>
  );
}
