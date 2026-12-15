import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { fileUrl } from "@/lib/storage";
import { date, money } from "@/lib/format";
import { canViewOfferings, incomeRows, loadMonth, MONTHS, type MonthSheet } from "@/lib/offerings";
import { PrintButton } from "@/components/PrintButton";

export const metadata = { title: "Monthly income" };
const dm = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export default async function PrintOfferings({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const user = await requireUser();
  if (!canViewOfferings(user)) redirect("/dashboard");
  const org = await requireOrg();
  const mp = (await searchParams).month ?? "";
  const now = new Date();
  const [y, m] = /^\d{4}-\d{2}$/.test(mp) ? (mp.split("-").map(Number) as [number, number]) : [now.getFullYear(), now.getMonth() + 1];
  const s = await loadMonth(y, m);
  const fmt = (n: number) => money(n, org.currency);
  const n = (v: number) => (v ? v.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—");

  return (
    <div className="min-h-dvh bg-canvas py-6 print:bg-white print:py-0">
      <style>{`@page { size: A4 landscape; margin: 10mm; @bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 8pt; color: #64748b; } } @media print { tr { break-inside: avoid; } .block { break-inside: avoid; } }`}</style>
      <div className="no-print mx-auto mb-5 flex max-w-[297mm] items-center gap-3 px-4">
        <a href={`/offerings?month=${y}-${String(m).padStart(2, "0")}`} className="text-sm font-semibold text-brand-600">← Back</a>
        <span className="flex-1" />
        <PrintButton />
      </div>
      <article className="mx-auto max-w-[297mm] bg-white p-8 text-[11px] shadow-xl print:max-w-none print:p-0 print:shadow-none">
        <header className="flex items-center gap-4 border-b-2 border-ink pb-3">
          {org.logoKey && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl(org.logoKey)!} alt="" className="h-12 w-12 object-contain" />
          )}
          <div className="flex-1">
            <p className="whitespace-pre-line text-[10px] font-bold uppercase leading-tight tracking-wide text-muted">{org.letterhead || org.name}</p>
            <h1 className="mt-1 text-xl font-extrabold uppercase">Income for {MONTHS[m - 1]}, {y}</h1>
          </div>
          <p className="text-right text-[10px] text-muted">Prepared {date(new Date(), true)}<br />by {user.name}</p>
        </header>

        <table className="mt-4 w-full">
          <thead>
            <tr className="border-b-2 border-ink text-left uppercase tracking-wide">
              <th className="py-1.5">Items</th>
              {s.columns.map((c, i) => <th key={c.date} className="text-right">Week {i + 1}<br /><span className="font-normal normal-case">{dm(c.date)}</span></th>)}
              <th className="text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {s.rows.map((r) => (
              <tr key={r.item.id} className="border-b border-line">
                <td className="py-1">{r.item.name}</td>
                {r.cells.map((e, i) => <td key={s.columns[i]!.date} className="text-right tabular-nums">{n(e?.amount ?? 0)}</td>)}
                <td className="text-right font-semibold tabular-nums">{n(r.total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-ink font-bold">
              <td className="py-1.5">Total</td>
              {s.columns.map((c) => <td key={c.date} className="text-right tabular-nums">{n(c.total)}</td>)}
              <td className="text-right tabular-nums">{n(s.total)}</td>
            </tr>
          </tfoot>
        </table>

        <div className="mt-5 space-y-4">
          <Block title="Conference Income" share="conference" s={s} n={n} />
          {s.hasDistrict && <Block title="District Income" share="district" s={s} n={n} />}
          <Block title="Local Income" share="local" s={s} n={n} />
        </div>
        <p className="mt-3 text-[11px]"><b>Due to Conference:</b> {fmt(s.shares.conference)}{s.hasDistrict && <> · <b>Due to District:</b> {fmt(s.shares.district)}</>} · <b>Local:</b> {fmt(s.shares.local)}</p>

        <div className="mt-10 grid grid-cols-3 gap-8 text-[10px]">
          {["Treasurer", "Assistant Treasurer", "Auditor"].map((l) => (
            <div key={l}><div className="h-9 border-b border-ink" /><p className="mt-1 font-semibold">{l}</p><p className="text-muted">Name, signature and date</p></div>
          ))}
        </div>
      </article>
    </div>
  );
}

function Block({ title, share, s, n }: { title: string; share: "local" | "conference" | "district"; s: MonthSheet; n: (v: number) => string }) {
  const { rows } = incomeRows(s, share);
  return (
    <div className="block"><table className="w-full">
      <caption className="mb-1 text-left font-bold uppercase tracking-wider">{title}</caption>
      <thead>
        <tr className="border-b border-ink text-left text-[10px] uppercase tracking-wide text-muted">
          <th className="w-[26%] py-0.5 font-semibold">Item</th>
          {s.columns.map((c, i) => <th key={c.date} className="text-right font-semibold">Week {i + 1}</th>)}
          <th className="text-right font-semibold">Total</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-b border-line">
            <td className="py-0.5">{r.name}{r.id === "others" ? "" : ` ${r.pct}%`}</td>
            {r.cells.map((v, i) => <td key={s.columns[i]!.date} className="text-right tabular-nums">{v ? n(v) : ""}</td>)}
            <td className="text-right font-semibold tabular-nums">{n(r.total)}</td>
          </tr>
        ))}
        <tr className="border-t border-ink font-bold">
          <td className="py-0.5">Total</td>
          {s.columns.map((c) => <td key={c.date} className="text-right tabular-nums">{n(c.shares[share])}</td>)}
          <td className="text-right tabular-nums">{n(s.shares[share])}</td>
        </tr>
      </tbody>
    </table></div>
  );
}
