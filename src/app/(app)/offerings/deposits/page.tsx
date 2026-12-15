import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, Printer, Download, Landmark, Church, Boxes, PiggyBank, ArrowDownLeft, ArrowUpRight, Info, ChevronDown, Clock } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { money } from "@/lib/format";
import { canViewOfferings, MONTHS } from "@/lib/offerings";
import { loadDeposits, type Line } from "@/lib/deposits";
import { PageHeader } from "@/components/ui";
import { OfferingTabs } from "@/components/offerings/OfferingTabs";

export const metadata = { title: "Deposits" };
const dayMonth = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
const COLORS: Record<string, string> = { conference: "#2f6db5", church: "#2a9d8f", auxiliary: "#b5654a" };
const FUND_COLORS = ["#6a5d8a", "#4f8a8b", "#b08a3e", "#3d5a80"];

export default async function Deposits({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const user = await requireUser();
  if (!canViewOfferings(user)) redirect("/dashboard");
  const org = await requireOrg();
  const sp = await searchParams;
  const now = new Date();
  const [y, m] = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? (sp.month!.split("-").map(Number) as [number, number]) : [now.getFullYear(), now.getMonth() + 1];
  const d = await loadDeposits(y, m);
  const fmt = (n: number) => money(n, org.currency);
  const key = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, "0")}`;
  const prev = m === 1 ? key(y - 1, 12) : key(y, m - 1);
  const next = m === 12 ? key(y + 1, 1) : key(y, m + 1);
  const color = (k: string) => COLORS[k] ?? FUND_COLORS[(d.deposits.findIndex((x) => x.key === k) - 3 + FUND_COLORS.length) % FUND_COLORS.length]!;
  const weekHead = d.dates.map((date, i) => (
    <th key={date} className="whitespace-nowrap px-3 py-2 text-right align-bottom">
      <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">Week {i + 1}</span>
      <span className="font-bold text-ink">{dayMonth(date)}</span>
    </th>
  ));
  const cellsRow = (cells: number[], bold = false) =>
    cells.map((v, i) => <td key={d.dates[i]} className={`whitespace-nowrap px-3 py-2.5 text-right tabular-nums ${v ? (bold ? "font-bold" : "") : "text-muted/40"}`}>{v ? fmt(v) : "—"}</td>);

  return (
    <>
      <PageHeader title="Offerings" subtitle="What came in, what went out, and what is banked where" />
      <OfferingTabs active="deposits" month={key(y, m)} />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Link href={`/offerings/deposits?month=${prev}`} className="btn-secondary !px-2.5" aria-label="Previous month"><ChevronLeft size={17} /></Link>
        <h2 className="text-xl font-extrabold">{MONTHS[m - 1]} {y}</h2>
        <Link href={`/offerings/deposits?month=${next}`} className="btn-secondary !px-2.5" aria-label="Next month"><ChevronRight size={17} /></Link>
        <span className="ml-auto flex gap-2">
          <a href={`/print/deposits?month=${key(y, m)}`} target="_blank" className="btn-secondary"><Printer size={16} /> Print</a>
          <a href={`/api/deposits?month=${key(y, m)}`} className="btn-secondary"><Download size={16} /> Spreadsheet</a>
        </span>
      </div>

      {/* Headline tiles */}
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="To bank this month" value={fmt(d.depositTotal)} sub={`${d.deposits.filter((x) => x.total).length} deposits`} Icon={PiggyBank} color="#0f2338" />
        <Tile label="Conference Deposit" value={fmt(d.deposits[0]!.total)} sub="paid to Conference" Icon={Landmark} color={COLORS.conference} />
        <Tile label="Church Deposit" value={fmt(d.deposits[1]!.total)} sub={d.district.total ? `includes ${fmt(d.district.total)} for District` : "Local share of offerings"} Icon={Church} color={COLORS.church} />
        <Tile label="Paid out" value={fmt(d.expenseTotal)} sub={`from ${d.expenseGroups.length} ${d.expenseGroups.length === 1 ? "account" : "accounts"}`} Icon={ArrowUpRight} color="#e11d48" />
      </div>

      {d.pending.count > 0 && (
        <p className="mb-6 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <Clock size={16} className="mt-0.5 shrink-0" />
          <span><b>{d.pending.count} income {d.pending.count === 1 ? "record" : "records"} ({fmt(d.pending.total)})</b> recorded by departments this month {d.pending.count === 1 ? "is" : "are"} still awaiting the treasurer&apos;s confirmation, so {d.pending.count === 1 ? "it isn't" : "they aren't"} counted below yet.</span>
        </p>
      )}

      {/* Deposits by week, like the count sheet */}
      <section className="card mb-6 overflow-hidden">
        <div className="border-b border-line px-4 py-3"><h3 className="font-bold">Deposits by week</h3></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b border-line bg-canvas/70 text-left">
              <th className="sticky left-0 z-10 min-w-[190px] bg-[#f6f8fb] px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-muted">Deposit</th>
              {weekHead}
              <th className="px-4 py-2 text-right text-[11px] font-bold uppercase tracking-wider text-muted">Total</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {d.deposits.map((x) => (
                <DepositRow key={x.key} x={x} color={color(x.key)} cellsRow={cellsRow} fmt={fmt}
                  sub={x.key === "church" && d.district.total ? { label: "District Deposit", cells: d.district.cells, total: d.district.total } : undefined} />
              ))}
            </tbody>
            <tfoot className="border-t-2 border-line bg-canvas/60 font-bold">
              <tr>
                <td className="sticky left-0 z-10 bg-[#f6f8fb] px-4 py-2.5">Total to bank</td>
                {cellsRow(d.depositCells, true)}
                <td className="px-4 py-2.5 text-right tabular-nums">{fmt(d.depositTotal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <div className="mb-6 space-y-6">
        {/* Auxiliary income by department */}
        <section className="card overflow-hidden" style={{ boxShadow: `inset 0 3px 0 ${COLORS.auxiliary}` }}>
          <div className="flex items-center gap-2 border-b border-line px-4 py-3">
            <Boxes size={17} style={{ color: COLORS.auxiliary }} />
            <h3 className="flex-1 font-bold">Auxiliary income</h3>
            <span className="font-extrabold tabular-nums">{fmt(d.deposits[2]!.total)}</span>
          </div>
          {d.auxRows.length === 0 ? <p className="px-4 py-5 text-sm text-muted">No confirmed department income this month.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead><tr className="border-b border-line bg-canvas/70 text-left">
                  <th className="px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-muted">Department</th>{weekHead}
                  <th className="px-4 py-2 text-right text-[11px] font-bold uppercase tracking-wider text-muted">Total</th>
                </tr></thead>
                <tbody className="divide-y divide-line">
                  {d.auxRows.map((r) => (
                    <tr key={r.key}><td className="min-w-[170px] px-4 py-2.5 font-semibold">{r.label}</td>{cellsRow(r.cells)}<td className="px-4 py-2.5 text-right font-bold tabular-nums">{fmt(r.total)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {d.viaOffering.length > 0 && (
            <p className="flex gap-2 border-t border-line bg-canvas/50 px-4 py-2.5 text-xs text-muted">
              <Info size={14} className="mt-px shrink-0" />
              <span>Already counted in the offerings, so not here: {d.viaOffering.map((v) => `${v.department} (${v.offering}) ${fmt(v.total)}`).join(" · ")}</span>
            </p>
          )}
        </section>

        {/* Funds banked separately */}
        <div className="grid gap-4 2xl:grid-cols-2">
          {d.funds.map((f, i) => (
            <section key={f.id} className="card p-4" style={{ boxShadow: `inset 0 3px 0 ${FUND_COLORS[i % FUND_COLORS.length]}` }}>
              <h3 className="font-bold">{f.name}</h3>
              <div className="mt-3 grid grid-cols-2 gap-2 text-center">
                <Stat label="In" value={fmt(f.totalIn)} Icon={ArrowDownLeft} tone="text-emerald-700" />
                <Stat label="Out" value={fmt(f.totalOut)} Icon={ArrowUpRight} tone="text-rose-700" />
              </div>
              <div className="mt-3 grid gap-1 text-[11px] tabular-nums text-muted" style={{ gridTemplateColumns: `auto repeat(${d.dates.length}, minmax(0,1fr))` }}>
                <span />
                {d.dates.map((date, w) => <span key={date} className="text-right font-semibold">Wk {w + 1}</span>)}
                <span>In</span>{f.income.map((v, w) => <span key={w} className="text-right">{v ? v.toLocaleString("en-GB", { minimumFractionDigits: 2 }) : "—"}</span>)}
                <span>Out</span>{f.expense.map((v, w) => <span key={w} className="text-right">{v ? v.toLocaleString("en-GB", { minimumFractionDigits: 2 }) : "—"}</span>)}
              </div>
            </section>
          ))}
        </div>
      </div>

      {/* Money paid out */}
      <section className="card overflow-hidden">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <ArrowUpRight size={17} className="text-rose-600" />
          <h3 className="flex-1 font-bold">Paid out</h3>
          <span className="font-extrabold tabular-nums">{fmt(d.expenseTotal)}</span>
        </div>
        {d.expenseGroups.length === 0 ? <p className="px-4 py-5 text-sm text-muted">No payments recorded this month.</p> : (
          <ul className="divide-y divide-line">
            {d.expenseGroups.map((g) => (
              <li key={g.account}>
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 hover:bg-canvas/50">
                    <ChevronDown size={15} className="text-muted transition group-open:rotate-180" />
                    <span className="flex-1 font-semibold">From {g.account}</span>
                    <span className="text-xs text-muted">{g.lines.length} {g.lines.length === 1 ? "line" : "lines"}</span>
                    <span className="w-32 text-right font-bold tabular-nums">{fmt(g.total)}</span>
                  </summary>
                  <div className="overflow-x-auto border-t border-line bg-canvas/30">
                    <table className="w-full min-w-[560px] text-sm">
                      <thead><tr className="text-left"><th className="px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-muted">For</th>{weekHead}<th className="px-4 py-2 text-right text-[11px] font-bold uppercase tracking-wider text-muted">Total</th></tr></thead>
                      <tbody className="divide-y divide-line">
                        {g.lines.map((l) => <tr key={l.key}><td className="px-4 py-2">{l.label}</td>{cellsRow(l.cells)}<td className="px-4 py-2 text-right font-semibold tabular-nums">{fmt(l.total)}</td></tr>)}
                      </tbody>
                    </table>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function DepositRow({ x, color, cellsRow, fmt, sub }: {
  x: Line; color: string; cellsRow: (c: number[]) => React.ReactNode; fmt: (n: number) => string;
  sub?: { label: string; cells: number[]; total: number };
}) {
  return (
    <>
      <tr className="hover:bg-canvas/40">
        <td className="sticky left-0 z-10 bg-white px-4 py-2.5">
          <p className="flex items-center gap-2 font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />{x.label}</p>
          {x.note && x.key !== "church" && <p className="pl-[18px] text-[11px] text-muted">{x.note}</p>}
        </td>
        {cellsRow(x.cells)}
        <td className="px-4 py-2.5 text-right font-bold tabular-nums">{x.total ? fmt(x.total) : "—"}</td>
      </tr>
      {sub && (
        <tr className="text-xs text-muted">
          <td className="sticky left-0 z-10 bg-white py-1.5 pl-[34px] pr-4 italic">{sub.label}</td>
          {sub.cells.map((v, i) => <td key={i} className="px-3 py-1.5 text-right tabular-nums">{v ? fmt(v) : ""}</td>)}
          <td className="px-4 py-1.5 text-right tabular-nums">{fmt(sub.total)}</td>
        </tr>
      )}
    </>
  );
}

function Tile({ label, value, sub, Icon, color }: { label: string; value: string; sub: string; Icon: typeof Landmark; color: string }) {
  return (
    <div className="card p-4" style={{ boxShadow: `inset 0 3px 0 ${color}` }}>
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted"><Icon size={14} style={{ color }} /> {label}</p>
      <p className="mt-1.5 whitespace-nowrap text-lg font-extrabold tabular-nums text-ink 2xl:text-xl">{value}</p>
      <p className="text-xs text-muted">{sub}</p>
    </div>
  );
}

function Stat({ label, value, Icon, tone, strong }: { label: string; value: string; Icon?: typeof Landmark; tone: string; strong?: boolean }) {
  return (
    <div className="rounded-lg bg-canvas px-2 py-2">
      <p className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted">{Icon && <Icon size={11} />}{label}</p>
      <p className={`mt-0.5 text-sm tabular-nums ${strong ? "font-extrabold" : "font-bold"} ${tone}`}>{value}</p>
    </div>
  );
}
