import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus, Printer, Download, CheckCircle2, Circle, CircleDot, Landmark, Building2, Church, HandCoins, ChevronDown, Split, PiggyBank, ArrowUpRight } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { requireOrg } from "@/lib/org";
import { money } from "@/lib/format";
import { canEnterOfferings, canViewOfferings, incomeRows, lastSabbath, MONTHS, todayYmd, yearTotals, type MonthSheet } from "@/lib/offerings";
import { loadDeposits } from "@/lib/deposits";
import { PageHeader } from "@/components/ui";
import { SECTION, SectionBanner } from "@/components/offerings/SheetParts";
import { DepositsPart } from "@/components/offerings/DepositsPart";
import { ExpensesPart } from "@/components/offerings/ExpensesPart";
import { SHARE_COLOR, SplitTag } from "@/components/offerings/SplitTag";

export const metadata = { title: "Offerings" };

const dayMonth = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
const weekday = (d: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export default async function Offerings({ searchParams }: { searchParams: Promise<{ month?: string; cat?: string }> }) {
  const user = await requireUser();
  if (!canViewOfferings(user)) redirect("/dashboard");
  const org = await requireOrg();
  const sp = await searchParams;
  const now = new Date();
  const [y, m] = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month!.split("-").map(Number) as [number, number] : [now.getFullYear(), now.getMonth() + 1];
  const [book, year] = await Promise.all([loadDeposits(y, m), yearTotals(y)]);
  const sheet = book.sheet;
  const today = todayYmd();
  const cat = book.expenseCategories.some((c) => c.key === sp.cat) ? sp.cat! : null;
  const fmt = (n: number) => money(n, org.currency);
  const canEdit = canEnterOfferings(user);
  const key = (yy: number, mm: number) => `${yy}-${String(mm).padStart(2, "0")}`;
  const prev = m === 1 ? key(y - 1, 12) : key(y, m - 1);
  const next = m === 12 ? key(y + 1, 1) : key(y, m + 1);
  const maxMonth = Math.max(1, ...year.map((x) => x.total));
  const thisSabbath = lastSabbath();

  return (
    <>
      <PageHeader
        title="Offerings"
        subtitle="The month's count sheet: offerings, how they are shared, deposits and expenses"
        actions={
          <>
            {canEdit && <Link href={`/offerings/${thisSabbath}`} className="btn-primary"><Plus size={17} /> Record {dayMonth(thisSabbath)}</Link>}
          </>
        }
      />

      {/* The year at a glance */}
      <div className="card mb-6 p-3">
        <div className="flex items-center gap-2 px-1 pb-2">
          <Link href={`/offerings?month=${key(y - 1, m)}`} className="text-xs font-semibold text-muted hover:text-ink">{y - 1}</Link>
          <span className="text-sm font-bold">{y}</span>
          <Link href={`/offerings?month=${key(y + 1, m)}`} className="text-xs font-semibold text-muted hover:text-ink">{y + 1}</Link>
          <span className="ml-auto text-xs text-muted">Year to date {fmt(year.reduce((n, x) => n + x.total, 0))}</span>
        </div>
        <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-12">
          {year.map((x, i) => {
            const on = i + 1 === m;
            return (
              <Link key={i} href={`/offerings?month=${key(y, i + 1)}`} title={`${MONTHS[i]} ${y}: ${fmt(x.total)}`}
                className={`group flex flex-col items-center gap-1 rounded-lg px-1 py-1.5 ${on ? "bg-brand-50 ring-1 ring-brand-200" : "hover:bg-canvas"}`}>
                <span className="flex h-12 w-full items-end justify-center">
                  <span className="w-4 rounded-t" style={{ height: `${Math.max(x.total ? 8 : 2, (x.total / maxMonth) * 100)}%`, background: x.total ? (on ? "#2f6db5" : "#9bb8db") : "#e5e9ef" }} />
                </span>
                <span className={`text-[11px] font-semibold ${on ? "text-brand-700" : "text-muted"}`}>{MONTHS[i]!.slice(0, 3)}</span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Month header */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={`/offerings?month=${prev}`} className="btn-secondary !px-2.5" aria-label="Previous month"><ChevronLeft size={17} /></Link>
        <h2 className="text-xl font-extrabold">{MONTHS[m - 1]} {y}</h2>
        <Link href={`/offerings?month=${next}`} className="btn-secondary !px-2.5" aria-label="Next month"><ChevronRight size={17} /></Link>
        <span className="text-sm text-muted">{sheet.confirmed} of {sheet.recorded} recorded {sheet.recorded === 1 ? "week" : "weeks"} confirmed</span>
        <span className="ml-auto flex gap-2">
          <a href={`/print/offerings?month=${key(y, m)}`} target="_blank" className="btn-secondary"><Printer size={16} /> Print</a>
          <a href={`/api/offerings?month=${key(y, m)}`} className="btn-secondary"><Download size={16} /> Spreadsheet</a>
        </span>
      </div>

      {/* jump between the parts of the sheet */}
      <nav className="sticky top-0 z-20 -mx-1 mb-6 flex gap-2 overflow-x-auto bg-canvas/85 px-1 py-2 backdrop-blur">
        {[
          { id: "offerings", label: "Offerings", value: sheet.total, ...SECTION.offerings },
          { id: "shares", label: "Income split", value: null, ...SECTION.income },
          { id: "deposits", label: "Deposits", value: book.depositTotal, ...SECTION.deposits },
          { id: "expenses", label: "Expenses", value: book.expenseTotal, ...SECTION.expenses },
        ].map((x, i) => (
          <a key={x.id} href={`#${x.id}`} className="flex shrink-0 items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm font-semibold ring-1 ring-line hover:shadow-sm">
            <span className="grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold text-white" style={{ background: x.color }}>{i + 1}</span>
            {x.label}
            {x.value != null && <span className="tabular-nums text-muted">{fmt(x.value)}</span>}
          </a>
        ))}
      </nav>

      <SectionBanner id="offerings" n={1} title="Offerings" sub="Tithes and offerings received at each service" total={fmt(sheet.total)} Icon={HandCoins} {...SECTION.offerings} />

      {/* Where the money goes */}
      <div className={`mb-6 grid grid-cols-2 gap-3 ${sheet.hasDistrict ? "xl:grid-cols-4" : "lg:grid-cols-3"}`}>
        <Tile label="Total received" value={fmt(sheet.total)} sub={`${sheet.recorded} ${sheet.recorded === 1 ? "service" : "services"}`} Icon={HandCoins} />
        <Tile label="Due to Conference" value={fmt(sheet.shares.conference)} sub="tithe and Conference shares" Icon={Landmark} color={SHARE_COLOR.conference} />
        {sheet.hasDistrict && <Tile label="Due to District" value={fmt(sheet.shares.district)} sub="District's share of offerings" Icon={Building2} color={SHARE_COLOR.district} />}
        <Tile label="Kept local" value={fmt(sheet.shares.local)} sub="for the church's own use" Icon={Church} color={SHARE_COLOR.local} />
      </div>

      {/* The sheet: weeks across, items down */}
      <section className="card mb-6 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-line bg-canvas/70 text-left">
                <th className="sticky left-0 z-10 min-w-[170px] bg-[#f6f8fb] px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-muted">Item <span className="font-semibold normal-case tracking-normal">· split L / C / D %</span></th>
                {sheet.columns.map((c, i) => (
                  <th key={c.date} className="px-3 py-2 text-right align-bottom">
                    <Link href={`/offerings/${c.date}`} className="group inline-flex flex-col items-end">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted">Week {i + 1}{weekday(c.date) !== "Sat" ? ` · ${weekday(c.date)}` : ""}</span>
                      <span className="flex items-center gap-1 font-bold text-ink group-hover:text-brand-600">
                        {c.week?.confirmedAt ? <CheckCircle2 size={13} className="text-emerald-600" /> : c.week ? <CircleDot size={13} className="text-amber-500" /> : <Circle size={13} className="text-slate-300" />}
                        {dayMonth(c.date)}
                      </span>
                    </Link>
                  </th>
                ))}
                <th className="px-4 py-2.5 text-right text-[11px] font-bold uppercase tracking-wider text-muted">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {sheet.rows.map((r) => (
                <tr key={r.item.id} className="hover:bg-canvas/40">
                  <td className="sticky left-0 z-10 bg-white px-4 py-2.5">
                    <p className="font-semibold">{r.item.name}</p>
                    <SplitTag p={r.item} compact />
                  </td>
                  {r.cells.map((e, i) => (
                    <td key={sheet.columns[i]!.date} className={`px-3 py-2.5 text-right tabular-nums ${e ? "" : "text-muted/40"}`} title={e?.entered ? `Typed as ${e.entered}` : undefined}>
                      {e ? fmt(e.amount) : sheet.columns[i]!.week || !canEdit ? "—" : ""}
                    </td>
                  ))}
                  <td className="px-4 py-2.5 text-right font-bold tabular-nums">{r.total ? fmt(r.total) : "—"}</td>
                </tr>
              ))}
              {canEdit && (
                <tr>
                  <td className="sticky left-0 z-10 bg-white px-4 py-2 text-xs text-muted">Record a week</td>
                  {sheet.columns.map((c) => (
                    <td key={c.date} className="px-3 py-2 text-right">
                      {!c.week && c.date <= today && <Link href={`/offerings/${c.date}`} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-600 hover:bg-brand-50"><Plus size={13} /> Record</Link>}
                    </td>
                  ))}
                  <td />
                </tr>
              )}
            </tbody>
            <tfoot className="border-t-2 border-line bg-canvas/60 font-bold">
              <tr>
                <td className="sticky left-0 z-10 bg-[#f6f8fb] px-4 py-2.5">Total</td>
                {sheet.columns.map((c) => <td key={c.date} className="px-3 py-2.5 text-right tabular-nums">{c.total ? fmt(c.total) : "—"}</td>)}
                <td className="px-4 py-2.5 text-right tabular-nums">{fmt(sheet.total)}</td>
              </tr>
              <tr className="text-xs font-semibold">
                <td className="sticky left-0 z-10 bg-[#f6f8fb] px-4 pb-3 text-muted">Split</td>
                {sheet.columns.map((c) => (
                  <td key={c.date} className="px-3 pb-3">
                    {c.total > 0 && <ShareBar s={c.shares} total={c.total} />}
                  </td>
                ))}
                <td className="px-4 pb-3">{sheet.total > 0 && <ShareBar s={sheet.shares} total={sheet.total} />}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <SectionBanner id="shares" n={2} title="Income split" sub={sheet.hasDistrict ? "What belongs to Conference, District and the church" : "What belongs to Conference and the church"} Icon={Split} {...SECTION.income} />
      {/* Conference, District and Local income, like the bottom of the count sheet */}
      <div className={`grid gap-6 ${sheet.hasDistrict ? "xl:grid-cols-3" : "lg:grid-cols-2"}`}>
        <IncomeTable title="Conference Income" share="conference" sheet={sheet} fmt={fmt} />
        {sheet.hasDistrict && <IncomeTable title="District Income" share="district" sheet={sheet} fmt={fmt} />}
        <IncomeTable title="Local Income" share="local" sheet={sheet} fmt={fmt} />
      </div>

      <SectionBanner id="deposits" n={3} title="Deposits" sub="What goes to the bank each week" total={fmt(book.depositTotal)} Icon={PiggyBank} {...SECTION.deposits} />
      <DepositsPart d={book} fmt={fmt} />

      <SectionBanner id="expenses" n={4} title="Expenses" sub="Money paid out, by section and account" total={fmt(cat ? book.expenseCategories.find((c) => c.key === cat)!.total : book.expenseTotal)} Icon={ArrowUpRight} {...SECTION.expenses} />
      <ExpensesPart d={book} fmt={fmt} cat={cat} hrefFor={(c) => `/offerings?month=${key(y, m)}${c ? `&cat=${encodeURIComponent(c)}` : ""}#expenses`} />
    </>
  );
}

function Tile({ label, value, sub, Icon, color }: { label: string; value: string; sub: string; Icon: typeof Landmark; color?: string }) {
  return (
    <div className="card p-4" style={color ? { boxShadow: `inset 0 3px 0 ${color}` } : undefined}>
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted"><Icon size={14} style={color ? { color } : undefined} /> {label}</p>
      <p className="mt-1.5 break-words text-base font-extrabold tabular-nums text-ink sm:text-lg 2xl:text-xl">{value}</p>
      <p className="text-xs text-muted">{sub}</p>
    </div>
  );
}

function ShareBar({ s, total }: { s: { local: number; conference: number; district: number }; total: number }) {
  return (
    <span className="ml-auto flex h-1.5 w-full max-w-[110px] gap-px overflow-hidden rounded-full bg-canvas" title={`Local ${s.local} · Conference ${s.conference} · District ${s.district}`}>
      {(["local", "conference", "district"] as const).map((k) => s[k] > 0 && <span key={k} style={{ width: `${(s[k] / total) * 100}%`, background: SHARE_COLOR[k] }} />)}
    </span>
  );
}

function IncomeTable({ title, share, sheet, fmt }: { title: string; share: "local" | "conference" | "district"; sheet: MonthSheet; fmt: (n: number) => string }) {
  const { rows, others } = incomeRows(sheet, share);
  const total = sheet.shares[share];
  return (
    <section className="card overflow-hidden" style={{ boxShadow: `inset 0 3px 0 ${SHARE_COLOR[share]}` }}>
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <h3 className="flex-1 font-bold">{title}</h3>
        <span className="font-extrabold tabular-nums">{fmt(total)}</span>
      </div>
      {rows.length === 0 ? <p className="px-4 py-5 text-sm text-muted">Nothing this month.</p> : (
        <ul className="divide-y divide-line text-sm">
          {rows.map((r) =>
            r.id === "others" && others ? (
              <li key="others">
                {/* everything kept 100% locally, as one line like the count sheet; open it for the breakdown */}
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-baseline gap-2 px-4 py-2 hover:bg-canvas/60">
                    <span className="min-w-0 flex-1 truncate">
                      Others <span className="text-xs text-muted">{others.items.length} {others.items.length === 1 ? "offering" : "offerings"}</span>
                      <ChevronDown size={13} className="ml-1 inline text-muted transition group-open:rotate-180" />
                    </span>
                    <span className="font-semibold tabular-nums">{fmt(others.total)}</span>
                  </summary>
                  <ul className="mb-2 ml-4 mr-4 space-y-1 border-l-2 border-line pl-3 text-xs">
                    {others.items.map((o) => (
                      <li key={o.id} className="flex items-baseline gap-2">
                        <span className="min-w-0 flex-1 truncate text-muted">{o.name}</span>
                        <span className="tabular-nums">{fmt(o.total)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            ) : (
              <li key={r.id} className="flex items-baseline gap-2 px-4 py-2">
                <span className="min-w-0 flex-1 truncate">{r.name} <span className="text-xs text-muted">{r.pct}%</span></span>
                <span className="font-semibold tabular-nums">{fmt(r.total)}</span>
              </li>
            ),
          )}
          <li className="bg-canvas/60 px-4 py-3">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">By week</p>
            <WeekBreakdown sheet={sheet} share={share} fmt={fmt} />
          </li>
        </ul>
      )}
    </section>
  );
}

/** Each week's share as a small card: week and date, amount, and a bar comparing it with the other weeks */
function WeekBreakdown({ sheet, share, fmt }: { sheet: MonthSheet; share: "local" | "conference" | "district"; fmt: (n: number) => string }) {
  const max = Math.max(1, ...sheet.columns.map((c) => c.shares[share]));
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(118px, 1fr))" }}>
      {sheet.columns.map((c, i) => {
        const v = c.shares[share];
        return (
          <div key={c.date} className="rounded-lg bg-white px-2.5 py-2 ring-1 ring-line">
            <p className="flex items-baseline justify-between gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
              <span>Week {i + 1}</span>
              <span className="normal-case tracking-normal">{dayMonth(c.date)}</span>
            </p>
            <p className={`mt-0.5 text-sm font-bold tabular-nums ${v ? "text-ink" : "text-muted/50"}`}>{v ? fmt(v) : "—"}</p>
            <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-canvas">
              <span className="block h-full rounded-full" style={{ width: `${(v / max) * 100}%`, background: SHARE_COLOR[share] }} />
            </span>
          </div>
        );
      })}
    </div>
  );
}
