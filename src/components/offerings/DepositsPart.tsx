import Link from "next/link";
import { Landmark, Church, Boxes, PiggyBank, ArrowDownLeft, Info, Clock } from "lucide-react";
import type { DepositsMonth, Line } from "@/lib/deposits";
import { Cells, Tile, WeekHeads } from "./SheetParts";

const COLORS: Record<string, string> = { conference: "#2f6db5", church: "#2a9d8f", auxiliary: "#b5654a" };
const FUND_COLORS = ["#6a5d8a", "#4f8a8b", "#b08a3e", "#8a4f6a"];

/** What goes to the bank each week: Conference, Church (with District's part), Auxiliary and each fund */
export function DepositsPart({ d, fmt }: { d: DepositsMonth; fmt: (n: number) => string }) {
  const color = (k: string) => COLORS[k] ?? FUND_COLORS[(d.deposits.findIndex((x) => x.key === k) - 3 + FUND_COLORS.length) % FUND_COLORS.length]!;
  const aux = d.deposits.find((x) => x.key === "auxiliary")!;
  return (
    <>
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="To bank this month" value={fmt(d.depositTotal)} sub={`${d.deposits.filter((x) => x.total).length} deposits`} Icon={PiggyBank} color="#0f2338" />
        <Tile label="Conference Deposit" value={fmt(d.deposits[0]!.total)} sub="paid to Conference" Icon={Landmark} color={COLORS.conference} />
        <Tile label="Church Deposit" value={fmt(d.deposits[1]!.total)} sub={d.district.total ? `includes ${fmt(d.district.total)} for District` : "Local share of offerings"} Icon={Church} color={COLORS.church} />
        <Tile label="Auxiliary Deposit" value={fmt(aux.total)} sub="departments' own income" Icon={Boxes} color={COLORS.auxiliary} />
      </div>

      {d.pending.count > 0 && (
        <p className="mb-5 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <Clock size={16} className="mt-0.5 shrink-0" />
          <span><b>{d.pending.count} income {d.pending.count === 1 ? "record" : "records"} ({fmt(d.pending.total)})</b> recorded by departments this month {d.pending.count === 1 ? "is" : "are"} still awaiting the treasurer&apos;s confirmation, so {d.pending.count === 1 ? "it isn't" : "they aren't"} counted yet.</span>
        </p>
      )}

      <section className="card mb-5 overflow-hidden">
        <div className="border-b border-line px-4 py-3"><h3 className="font-bold">Deposits by week</h3></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b border-line bg-canvas/70 text-left">
              <th className="sticky left-0 z-10 min-w-[190px] bg-[#f6f8fb] px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-muted">Deposit</th>
              <WeekHeads dates={d.dates} />
              <th className="px-4 py-2 text-right text-[11px] font-bold uppercase tracking-wider text-muted">Total</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {d.deposits.map((x) => (
                <DepositRow key={x.key} x={x} color={color(x.key)} fmt={fmt}
                  sub={x.key === "church" && d.district.total ? { label: "District Deposit", cells: d.district.cells, total: d.district.total } : undefined} />
              ))}
            </tbody>
            <tfoot className="border-t-2 border-line bg-canvas/60 font-bold">
              <tr>
                <td className="sticky left-0 z-10 bg-[#f6f8fb] px-4 py-2.5">Total to bank</td>
                <Cells cells={d.depositCells} fmt={fmt} bold />
                <td className="px-4 py-2.5 text-right tabular-nums">{fmt(d.depositTotal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section className="card mb-5 overflow-hidden" style={{ boxShadow: `inset 0 3px 0 ${COLORS.auxiliary}` }}>
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <Boxes size={17} style={{ color: COLORS.auxiliary }} />
          <h3 className="flex-1 font-bold">Auxiliary income</h3>
          <span className="font-extrabold tabular-nums">{fmt(aux.total)}</span>
        </div>
        {d.auxRows.length === 0 ? <p className="px-4 py-5 text-sm text-muted">No confirmed department income this month.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead><tr className="border-b border-line bg-canvas/70 text-left">
                <th className="px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-muted">Income · Department</th><WeekHeads dates={d.dates} />
                <th className="px-4 py-2 text-right text-[11px] font-bold uppercase tracking-wider text-muted">Total</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {d.auxRows.map((r) => (
                  <tr key={r.key}>
                    <td className="min-w-[190px] px-4 py-2.5">
                      <span className="block font-semibold leading-tight">{r.label}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
                        <span>{r.department}</span>
                        <span aria-hidden>·</span>
                        {r.records.map((x, i) => (
                          <span key={x.id}>{i > 0 && ", "}<Link href={`/requests/${x.id}`} className="font-semibold underline decoration-dotted hover:text-ink">{x.refNo}</Link></span>
                        ))}
                      </span>
                    </td>
                    <Cells cells={r.cells} fmt={fmt} /><td className="px-4 py-2.5 text-right font-bold tabular-nums">{fmt(r.total)}</td>
                  </tr>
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

      {d.funds.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {d.funds.map((f, i) => {
            const c = FUND_COLORS[i % FUND_COLORS.length]!;
            const max = Math.max(1, ...f.income);
            return (
              <section key={f.id} className="card p-4" style={{ boxShadow: `inset 0 3px 0 ${c}` }}>
                <div className="flex items-center gap-2">
                  <h3 className="flex-1 font-bold">{f.name}</h3>
                  <span className="flex items-center gap-1 text-lg font-extrabold tabular-nums" style={{ color: c }}><ArrowDownLeft size={15} />{fmt(f.totalIn)}</span>
                </div>
                <div className="mt-3 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${d.dates.length}, minmax(0,1fr))` }}>
                  {f.income.map((v, w) => (
                    <div key={w} className="rounded-lg bg-canvas px-2 py-1.5 text-center">
                      <p className="text-[10px] font-semibold uppercase text-muted">Wk {w + 1}</p>
                      <p className={`text-xs font-bold tabular-nums ${v ? "text-ink" : "text-muted/40"}`}>{v ? v.toLocaleString("en-GB", { minimumFractionDigits: 2 }) : "—"}</p>
                      <span className="mx-auto mt-1 block h-1 w-full overflow-hidden rounded-full bg-white"><span className="block h-full rounded-full" style={{ width: `${(v / max) * 100}%`, background: c }} /></span>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

function DepositRow({ x, color, fmt, sub }: { x: Line; color: string; fmt: (n: number) => string; sub?: { label: string; cells: number[]; total: number } }) {
  return (
    <>
      <tr className="hover:bg-canvas/40">
        <td className="sticky left-0 z-10 bg-white px-4 py-2.5">
          <p className="flex items-center gap-2 font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />{x.label}</p>
          {x.note && x.key !== "church" && <p className="pl-[18px] text-[11px] text-muted">{x.note}</p>}
        </td>
        <Cells cells={x.cells} fmt={fmt} />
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
