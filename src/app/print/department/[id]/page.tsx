import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { date, money } from "@/lib/format";
import { departmentSummary, reportableDepartments, type SpendRow } from "@/lib/department-summary";
import { PaperShell } from "@/components/forms/PaperShell";

export const metadata = { title: "Department report" };

export default async function PrintDepartment({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ year?: string }> }) {
  const user = await requireUser();
  const org = await requireOrg();
  const { id } = await params;
  const dept = (await reportableDepartments(user)).find((d) => d.id === id);
  if (!dept) notFound();
  const now = new Date().getUTCFullYear();
  const y = Number((await searchParams).year);
  const year = Number.isInteger(y) && y >= 2000 && y <= now ? y : now;
  const v = await departmentSummary(id, year);
  const fmt = (n: number) => money(n, org.currency);
  const { allocated, taken, waiting, left } = v.budget;
  const Row = ({ l, r, bold }: { l: string; r: string; bold?: boolean }) => <tr className={bold ? "font-bold" : ""}><td className="border border-black/40 px-2 py-1">{l}</td><td className="border border-black/40 px-2 py-1 text-right tabular-nums">{r}</td></tr>;
  const list = (title: string, rows: SpendRow[]) => rows.length > 0 && (
    <>
      <h2 className="mb-1 mt-5 font-bold">{title}</h2>
      <table className="w-full border-collapse">
        <thead><tr className="text-left">{["Date", "Request", "Title", "Status"].map((h) => <th key={h} className="border border-black/40 px-2 py-1">{h}</th>)}<th className="border border-black/40 px-2 py-1 text-right">Amount</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="break-inside-avoid">
              <td className="whitespace-nowrap border border-black/40 px-2 py-1">{date(r.date)}</td><td className="whitespace-nowrap border border-black/40 px-2 py-1">{r.refNo}</td>
              <td className="border border-black/40 px-2 py-1">{r.title}</td><td className="border border-black/40 px-2 py-1">{r.waiting ? "Waiting" : r.paid ? "Paid" : "Approved"}</td>
              <td className="whitespace-nowrap border border-black/40 px-2 py-1 text-right tabular-nums">{fmt(r.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
  return (
    <PaperShell back={`/my-department?dept=${id}&year=${year}`} org={org} title={`${dept.name} · ${year} report`}>
      <h2 className="mb-1 font-bold">Budget</h2>
      <table className="w-full border-collapse"><tbody>
        <Row l="Allocated" r={allocated == null ? "Not set" : fmt(allocated)} />
        <Row l="Taken" r={fmt(taken)} />
        <Row l="Waiting for approval" r={fmt(waiting)} />
        {left != null && <Row l={left < 0 ? "Over budget by" : "Left"} r={fmt(Math.abs(left))} bold />}
      </tbody></table>
      {v.auxiliary && (<>
        <h2 className="mb-1 mt-5 font-bold">{v.auxiliary.name}</h2>
        <table className="w-full border-collapse"><tbody>
          <Row l="Brought forward" r={fmt(v.auxiliary.opening)} /><Row l="Income" r={fmt(v.auxiliary.income)} /><Row l="Expenses" r={fmt(v.auxiliary.expenses)} /><Row l="Balance" r={fmt(v.auxiliary.balance)} bold />
        </tbody></table>
      </>)}
      {v.lines.length > 0 && (<>
        <h2 className="mb-1 mt-5 font-bold">Approved budget</h2>
        <table className="w-full border-collapse"><tbody>{v.lines.map((l) => <Row key={l.id} l={l.description} r={fmt(l.approved)} />)}</tbody></table>
      </>)}
      {list("Expenses from the budget", v.church)}
      {list("Expenses from the department's own money", v.ownSpend)}
    </PaperShell>
  );
}
