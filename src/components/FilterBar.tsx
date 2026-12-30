"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CalendarDays, Check, ChevronDown, Search, SlidersHorizontal, X } from "lucide-react";
import { DateRangeFields } from "./DateRangeFields";
import { LiveFilterForm } from "./LiveFilterForm";

type Period = { label: string; from: string; to: string };

/**
 * One tidy row above a list: search, a date button and a Filters button. The dates and filters open in their own
 * window (a sheet from the bottom on phones) and apply as they're changed.
 */
export function FilterBar({
  hidden = {}, q = "", placeholder = "Search", lead, dates, clearHref, chips, result, children,
}: {
  hidden?: Record<string, string | undefined>;
  q?: string;
  placeholder?: string;
  /** shown on the left in place of the search box */
  lead?: ReactNode;
  dates: { from: string; to: string; label: string; periods: Period[]; basis: string; basisOptions: [string, string][] };
  clearHref: string;
  /** the filters in use, each with a link that takes it off */
  chips: { label: string; href: string }[];
  /** e.g. "18 requests" */
  result: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState<"dates" | "filters" | null>(null);
  const range = useRef<HTMLDivElement>(null);
  const close = () => setOpen(null);

  const pick = (p: Period) => {
    const [from, to] = ["from", "to"].map((n) => range.current!.querySelector<HTMLInputElement>(`input[name=${n}]`)!);
    from!.value = p.from;
    to!.value = p.to;
    to!.dispatchEvent(new Event("change", { bubbles: true }));
    close();
  };
  const chosen = dates.periods.find((p) => p.from === dates.from && p.to === dates.to);
  const button = "input flex min-w-0 items-center gap-2 text-left font-semibold hover:border-brand-500";

  return (
    <div className="border-b border-line p-3">
      <LiveFilterForm dim={false} className="group/f">
        {Object.entries(hidden).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
        <div className={`flex flex-wrap items-center gap-2 transition-opacity group-aria-busy/f:opacity-70 ${lead ? "lg:flex-nowrap" : "sm:flex-nowrap"}`}>
          {lead ? <div className="w-full min-w-0 lg:w-auto lg:flex-1">{lead}</div> : <label className="relative w-full sm:w-auto sm:flex-1">
            <span className="sr-only">Search</span>
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input name="q" defaultValue={q} placeholder={placeholder} className="input !pl-9" />
          </label>}
          <button type="button" onClick={() => setOpen("dates")} aria-haspopup="dialog" aria-expanded={open === "dates"} className={`${button} flex-1 sm:!w-auto sm:flex-none`}>
            <CalendarDays size={16} className="shrink-0 text-brand-600" />
            <span className="min-w-0 flex-1 truncate">{dates.label}</span>
            <ChevronDown size={15} className="shrink-0 text-muted" />
          </button>
          <button type="button" onClick={() => setOpen("filters")} aria-haspopup="dialog" aria-expanded={open === "filters"} className={`${button} !w-auto shrink-0`}>
            <SlidersHorizontal size={16} className="text-brand-600" /> Filters
            {chips.length > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand-600 px-1 text-[11px] font-bold text-white">{chips.length}</span>}
          </button>
        </div>

        <Sheet title="Dates" open={open === "dates"} onClose={close} result={result}>
          <div className="grid grid-cols-2 gap-2">
            {dates.periods.map((p) => (
              <button key={p.label} type="button" onClick={() => pick(p)} aria-pressed={p === chosen}
                className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm font-semibold ${p === chosen ? "border-brand-600 bg-brand-50 text-brand-700" : "border-line hover:border-brand-500 hover:bg-brand-50/50"}`}>
                {p.label} {p === chosen && <Check size={15} />}
              </button>
            ))}
          </div>
          <div ref={range} className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4">
            <DateRangeFields from={dates.from} to={dates.to} />
            <label className="col-span-2 text-xs font-semibold text-muted">By
              <select key={dates.basis} name="basis" defaultValue={dates.basis} className="input mt-1">
                {dates.basisOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          </div>
        </Sheet>

        <Sheet title="Filters" open={open === "filters"} onClose={close} result={result}
          extra={chips.length > 0 && <Link href={clearHref} scroll={false} className="btn-ghost">Clear all</Link>}>
          <div className="grid gap-3 sm:grid-cols-2">{children}</div>
        </Sheet>
      </LiveFilterForm>

      {chips.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <Link key={c.label} href={c.href} scroll={false} aria-label={`Remove ${c.label}`}
              className="flex max-w-full items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-100">
              <span className="truncate">{c.label}</span> <X size={13} className="shrink-0" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** Stays in the form while closed, so what's chosen inside is always part of the filter */
function Sheet({ title, open, onClose, result, extra, children }: { title: string; open: boolean; onClose: () => void; result?: string; extra?: ReactNode; children: ReactNode }) {
  const x = useRef<HTMLButtonElement>(null);
  const latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    x.current?.focus();
    const esc = (e: KeyboardEvent) => {
      // a dropdown open inside the window closes first
      if (e.key === "Escape" && !document.querySelector('[aria-haspopup="listbox"][aria-expanded="true"]')) latest.current();
    };
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("keydown", esc, true); before?.focus(); };
  }, [open]);
  return (
    <div className={open ? "fixed inset-0 z-[60] flex items-end justify-center bg-[#0f2338]/45 backdrop-blur-[2px] sm:items-center sm:p-4" : "hidden"}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[88dvh] w-full flex-col rounded-t-2xl bg-white shadow-2xl sm:max-w-md sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-line py-3 pl-5 pr-3">
          <h2 className="font-bold">{title}</h2>
          <button ref={x} type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-canvas hover:text-ink"><X size={18} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
        {result && <div className="flex justify-end gap-2 border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {extra}
          <button type="button" onClick={onClose} className="btn-primary flex-1 sm:flex-none">Show {result}</button>
        </div>}
      </div>
    </div>
  );
}

/** A button that opens a window with anything in it; following a link inside closes it */
export function SheetButton({ label, icon, title, children }: { label: ReactNode; icon: ReactNode; title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} className="btn-secondary !py-2">{icon} {label}</button>
      <div className="contents" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setOpen(false); }}>
        <Sheet title={title} open={open} onClose={() => setOpen(false)}>{children}</Sheet>
      </div>
    </>
  );
}

/** A labelled box inside the Filters window */
export function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return <div className="text-xs font-semibold text-muted">{label}<div className="mt-1">{children}</div></div>;
}
