import type { LucideIcon } from "lucide-react";

export const dayMonth = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

/** Section colours for the month sheet */
export const SECTION = {
  offerings: { color: "#2f6db5", soft: "#eaf1fa" },
  income: { color: "#7a5cc2", soft: "#f2eefb" },
  deposits: { color: "#2a9d8f", soft: "#e8f5f3" },
  expenses: { color: "#d9485f", soft: "#fcedef" },
} as const;

/** A coloured band that opens each part of the month sheet */
export function SectionBanner({ id, n, title, sub, total, Icon, color, soft, children }: {
  id: string; n: number; title: string; sub: string; total?: string; Icon: LucideIcon; color: string; soft: string; children?: React.ReactNode;
}) {
  return (
    <div id={id} className="mb-4 mt-10 scroll-mt-28 overflow-hidden rounded-2xl ring-1 ring-line first:mt-0" style={{ background: `linear-gradient(100deg, ${soft} 0%, #ffffff 70%)` }}>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3.5" style={{ boxShadow: `inset 4px 0 0 ${color}` }}>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white shadow-sm" style={{ background: color }}><Icon size={19} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color }}>Part {n}</p>
          <h2 className="text-lg font-extrabold leading-tight text-ink">{title}</h2>
          <p className="text-xs text-muted">{sub}</p>
        </div>
        {total && <p className="text-xl font-extrabold tabular-nums" style={{ color }}>{total}</p>}
        {children}
      </div>
    </div>
  );
}

export function Tile({ label, value, sub, Icon, color }: { label: string; value: string; sub: string; Icon: LucideIcon; color?: string }) {
  return (
    <div className="card p-4" style={color ? { boxShadow: `inset 0 3px 0 ${color}` } : undefined}>
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted"><Icon size={14} style={color ? { color } : undefined} /> {label}</p>
      <p className="mt-1.5 whitespace-nowrap text-lg font-extrabold tabular-nums text-ink 2xl:text-xl">{value}</p>
      <p className="text-xs text-muted">{sub}</p>
    </div>
  );
}

/** Week headings for a weeks-across table */
export function WeekHeads({ dates }: { dates: string[] }) {
  return (
    <>
      {dates.map((date, i) => (
        <th key={date} className="whitespace-nowrap px-3 py-2 text-right align-bottom">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-muted">Week {i + 1}</span>
          <span className="font-bold text-ink">{dayMonth(date)}</span>
        </th>
      ))}
    </>
  );
}

export function Cells({ cells, fmt, bold = false }: { cells: number[]; fmt: (n: number) => string; bold?: boolean }) {
  return (
    <>
      {cells.map((v, i) => (
        <td key={i} className={`whitespace-nowrap px-3 py-2.5 text-right tabular-nums ${v ? (bold ? "font-bold" : "") : "text-muted/40"}`}>{v ? fmt(v) : "—"}</td>
      ))}
    </>
  );
}
