"use client";
import { Fragment, useState } from "react";
import { ChevronRight, X } from "lucide-react";

export type GridRow = { key: string; label: string; cells: number[] };
export type GridLine =
  | { kind: "band"; key: string; label: string; tone: "emerald" | "rose" }
  | { kind: "group"; key: string; label: string; cells: number[]; rows: GridRow[] }
  | { kind: "single"; key: string; label: string; cells: number[] }
  | { kind: "total"; key: string; label: string; cells: number[]; tone: "emerald" | "rose" }
  | { kind: "balance"; key: string; label: string; cells: number[]; end: number };

const num = (n: number) => n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/** The sheet-style month grid: click a line to keep it highlighted while you scroll across. */
export function MonthGrid({ months, lines, currency }: { months: string[]; lines: GridLine[]; currency: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const pick = (k: string) => setPicked((p) => (p === k ? null : k));
  const pickedLabel = (() => {
    for (const l of lines) {
      if (l.key === picked && l.kind !== "band") return l.label;
      if (l.kind === "group") for (const r of l.rows) if (r.key === picked) return `${l.label} · ${r.label}`;
    }
    return null;
  })();

  // Each row's own colours; the sticky first cell repeats the row colour so nothing shows through it.
  const tone = (selected: boolean, base: string) => (selected ? "bg-amber-100" : base);
  const stickyCell = "sticky left-0 z-10 shadow-[1px_0_0_#e2e8f0,6px_0_8px_-6px_rgba(15,23,42,0.18)]";

  function cellsOf(cells: number[], k: string, cls = "") {
    return (
      <>
        {cells.map((c, i) => (
          <td key={`${k}-${i}`} className={`whitespace-nowrap px-2 py-2 text-right tabular-nums ${cls}`}>
            {c ? num(c) : <span className="text-slate-300">—</span>}
          </td>
        ))}
      </>
    );
  }

  return (
    <>
      <div className="flex min-h-9 flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-2 text-xs">
        {pickedLabel ? (
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 font-semibold text-amber-900 ring-1 ring-amber-300">
              Following: {pickedLabel}
              <button type="button" onClick={() => setPicked(null)} className="rounded-full p-0.5 hover:bg-amber-200" aria-label="Clear highlight"><X size={12} /></button>
            </span>
          </>
        ) : (
null
        )}
        <span className="ml-auto font-semibold text-muted">Amounts in {currency}</span>
      </div>
      <div className="overflow-x-auto pb-3">
        <table className="w-full min-w-[1000px] border-separate border-spacing-0 text-[12.5px]">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-muted">
              <th className={`${stickyCell} bg-slate-50 px-4 py-2 text-left`}>Particulars</th>
              {months.map((m) => <th key={m} className="bg-slate-50 px-2 py-2 text-right">{m.slice(0, 3)}</th>)}
              <th className="bg-slate-100 px-4 py-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              if (l.kind === "band") {
                const c = l.tone === "emerald" ? "bg-emerald-600" : "bg-rose-600";
                return (
                  <tr key={l.key}>
                    <td className={`${stickyCell} ${c} px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-white`}>{l.label}</td>
                    <td colSpan={months.length + 1} className={`${c}`} />
                  </tr>
                );
              }
              const sel = picked === l.key;
              const ring = sel ? "outline outline-2 -outline-offset-2 outline-amber-400" : "";
              if (l.kind === "group") {
                const isOpen = !!open[l.key];
                const bg = tone(sel, "bg-white");
                return (
                  <Fragment key={l.key}>
                    <tr onClick={() => pick(l.key)} className={`group cursor-pointer font-semibold ${ring} [&>td]:border-t [&>td]:border-slate-100 ${sel ? "" : "hover:[&>td]:bg-slate-50"}`}>
                      <td
                        className={`${stickyCell} ${bg} px-2 py-2 hover:text-brand-700`}
                        onClick={(e) => { e.stopPropagation(); setOpen((o) => ({ ...o, [l.key]: !o[l.key] })); }}
                        title={isOpen ? "Click to hide the breakdown" : "Click to show the breakdown"}
                      >
                        <span className="flex items-center gap-1 whitespace-nowrap">
                          <button
                            type="button"
                            className="rounded p-0.5 text-muted hover:bg-slate-200"
                            aria-expanded={isOpen}
                            aria-label={isOpen ? `Hide ${l.label} breakdown` : `Show ${l.label} breakdown`}
                          >
                            <ChevronRight size={14} className={`transition ${isOpen ? "rotate-90" : ""}`} />
                          </button>
                          {l.label} <span className="text-xs font-normal text-muted">({l.rows.length})</span>
                        </span>
                      </td>
                      {cellsOf(l.cells, l.key, bg)}
                      <td className={`whitespace-nowrap px-4 py-2 text-right tabular-nums ${sel ? "bg-amber-100" : "bg-slate-50"}`}>{num(sum(l.cells))}</td>
                    </tr>
                    {isOpen && l.rows.map((r) => {
                      const s2 = picked === r.key;
                      const bg2 = tone(s2, "bg-slate-50/70");
                      return (
                        <tr key={r.key} onClick={() => pick(r.key)} className={`cursor-pointer text-slate-600 ${s2 ? "outline outline-2 -outline-offset-2 outline-amber-400" : "hover:[&>td]:bg-slate-100"}`}>
                          <td className={`${stickyCell} ${s2 ? "bg-amber-100" : "bg-slate-50"} max-w-[240px] truncate py-1.5 pl-9 pr-3`} title={r.label}>{r.label}</td>
                          {cellsOf(r.cells, r.key, `${bg2} py-1.5`)}
                          <td className={`whitespace-nowrap px-4 py-1.5 text-right tabular-nums ${s2 ? "bg-amber-100" : "bg-slate-100/70"}`}>{num(sum(r.cells))}</td>
                        </tr>
                      );
                    })}
                  </Fragment>
                );
              }
              if (l.kind === "single") {
                const bg = tone(sel, "bg-white");
                return (
                  <tr key={l.key} onClick={() => pick(l.key)} className={`cursor-pointer font-semibold ${ring} [&>td]:border-t [&>td]:border-slate-100 ${sel ? "" : "hover:[&>td]:bg-slate-50"}`}>
                    <td className={`${stickyCell} ${bg} whitespace-nowrap py-2 pl-8 pr-4`}>{l.label}</td>
                    {cellsOf(l.cells, l.key, bg)}
                    <td className={`whitespace-nowrap px-4 py-2 text-right tabular-nums ${sel ? "bg-amber-100" : "bg-slate-50"}`}>{num(sum(l.cells))}</td>
                  </tr>
                );
              }
              if (l.kind === "total") {
                const base = l.tone === "emerald" ? "bg-emerald-50 text-emerald-900" : "bg-rose-50 text-rose-900";
                const bg = sel ? "bg-amber-100 text-slate-900" : base;
                return (
                  <tr key={l.key} onClick={() => pick(l.key)} className={`cursor-pointer font-bold ${ring} [&>td]:border-t [&>td]:border-slate-200`}>
                    <td className={`${stickyCell} ${bg} whitespace-nowrap px-4 py-2`}>{l.label}</td>
                    {l.cells.map((x, i) => <td key={i} className={`whitespace-nowrap px-2 py-2 text-right tabular-nums ${bg}`}>{num(x)}</td>)}
                    <td className={`whitespace-nowrap px-4 py-2 text-right tabular-nums ${bg}`}>{num(sum(l.cells))}</td>
                  </tr>
                );
              }
              // balance
              const bg = sel ? "bg-amber-100" : "bg-brand-50";
              return (
                <tr key={l.key} onClick={() => pick(l.key)} className={`cursor-pointer font-bold ${ring} [&>td]:border-t-2 [&>td]:border-slate-200`}>
                  <td className={`${stickyCell} ${bg} whitespace-nowrap px-4 py-2.5`}>{l.label}</td>
                  {l.cells.map((b, i) => <td key={i} className={`whitespace-nowrap px-2 py-2.5 text-right tabular-nums ${bg} ${b < 0 ? "text-rose-700" : ""}`}>{num(b)}</td>)}
                  <td className={`whitespace-nowrap px-4 py-2.5 text-right tabular-nums ${bg}`}>{num(l.end)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
