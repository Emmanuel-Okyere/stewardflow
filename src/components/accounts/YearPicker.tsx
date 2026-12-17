"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";

/**
 * Year control for the account pages: ‹ 2026 › with a picker that opens a grid of twelve years.
 * Years with records carry a dot; future years can't be chosen; a year can also be typed.
 */
export function YearPicker({ account, year, current, recordYears }: { account: string; year: number; current: number; recordYears: number[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(() => year - (year % 12));
  const [typed, setTyped] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const has = new Set(recordYears);

  const href = (y: number) => `/accounts?account=${account}&year=${y}&upto=${y === current ? new Date().getMonth() + 1 : 12}`;
  const go = (y: number) => { setOpen(false); setTyped(""); router.push(href(y)); };

  useEffect(() => {
    if (!open) return;
    setPage(year - (year % 12));
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open, year]);

  const earliest = recordYears.length ? Math.min(...recordYears) : current;
  const typedYear = /^\d{4}$/.test(typed) ? Number(typed) : null;
  const typedOk = typedYear !== null && typedYear <= current && typedYear >= 1900;
  const arrow = "flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-white hover:text-ink hover:shadow-sm";

  return (
    <div ref={box} className="relative flex items-center gap-0.5 rounded-xl bg-slate-100 p-1">
      <Link href={href(year - 1)} className={arrow} aria-label={`Go to ${year - 1}`} title={String(year - 1)}><ChevronLeft size={16} /></Link>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog"
        className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-sm font-bold text-ink shadow-sm hover:ring-1 hover:ring-brand-200">
        <CalendarDays size={15} className="text-brand-600" /> {year}
        <ChevronDown size={14} className={`text-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {year < current ? (
        <Link href={href(year + 1)} className={arrow} aria-label={`Go to ${year + 1}`} title={String(year + 1)}><ChevronRight size={16} /></Link>
      ) : (
        <span className={`${arrow} cursor-not-allowed opacity-30 hover:bg-transparent hover:shadow-none`} aria-hidden><ChevronRight size={16} /></span>
      )}

      {open && (
        <div role="dialog" aria-label="Choose a year" className="absolute left-0 top-full z-30 mt-2 w-72 rounded-2xl bg-white p-3 shadow-xl ring-1 ring-slate-200">
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => setPage((p) => p - 12)} className={arrow} aria-label="Earlier years"><ChevronsLeft size={16} /></button>
            <span className="text-sm font-bold text-ink">{page} – {page + 11}</span>
            <button type="button" onClick={() => setPage((p) => p + 12)} disabled={page + 12 > current} className={`${arrow} disabled:cursor-not-allowed disabled:opacity-30`} aria-label="Later years"><ChevronsRight size={16} /></button>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {Array.from({ length: 12 }, (_, i) => page + i).map((y) => {
              const future = y > current;
              const sel = y === year;
              return (
                <button key={y} type="button" disabled={future} onClick={() => go(y)}
                  className={`relative rounded-lg py-2 text-sm font-semibold tabular-nums transition ${
                    sel ? "bg-brand-600 text-white shadow-sm" : future ? "cursor-not-allowed text-slate-300" : y === current ? "text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50" : "text-ink hover:bg-slate-100"}`}>
                  {y}
                  {has.has(y) && <span className={`absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full ${sel ? "bg-white" : "bg-emerald-500"}`} />}
                </button>
              );
            })}
          </div>
          <form className="mt-3 flex gap-2 border-t border-slate-100 pt-3" onSubmit={(e) => { e.preventDefault(); if (typedOk) go(typedYear!); }}>
            <input value={typed} onChange={(e) => setTyped(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" placeholder="Type a year, e.g. 2019"
              className="input h-9 flex-1 py-1 text-sm" aria-label="Type a year" />
            <button type="submit" disabled={!typedOk} className="btn-primary h-9 px-3 py-1 text-sm disabled:opacity-40">Go</button>
          </form>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1.5 text-muted"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Has records</span>
            <div className="flex gap-1">
              {earliest < current && <button type="button" onClick={() => go(earliest)} className="rounded-md px-2 py-1 font-semibold text-muted hover:bg-slate-100 hover:text-ink">First ({earliest})</button>}
              {year !== current && <button type="button" onClick={() => go(current)} className="rounded-md bg-brand-50 px-2 py-1 font-semibold text-brand-700 hover:bg-brand-100">This year</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
