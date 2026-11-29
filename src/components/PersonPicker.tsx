"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, Check, X } from "lucide-react";
import { initials } from "@/lib/format";
import { FloatingPanel } from "./FloatingPanel";

export type Person = { id: string; name: string; sub?: string };

/**
 * Searchable person picker: type part of a name to filter, arrow keys + Enter to choose.
 * Writes the chosen id into a hidden input named `name`.
 */
export function PersonPicker({
  name, people, placeholder = "Choose a person…", defaultValue = "", onChange, compact = false,
}: {
  name: string;
  people: Person[];
  placeholder?: string;
  defaultValue?: string;
  onChange?: (id: string) => void;
  compact?: boolean;
}) {
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = people.find((p) => p.id === value);

  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? people.filter((p) => p.name.toLowerCase().includes(t) || p.sub?.toLowerCase().includes(t)) : people;
  }, [q, people]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!root.current?.contains(t) && !panel.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  useEffect(() => setActive(0), [q]);

  const choose = (id: string) => {
    setValue(id);
    onChange?.(id);
    setOpen(false);
    setQ("");
  };

  return (
    <div ref={root} className="relative">
      <input type="hidden" name={name} value={value} />
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`input flex items-center gap-2 text-left ${compact ? "!py-1.5" : ""} ${open ? "!border-brand-500 ring-4 ring-brand-500/15" : ""}`}
      >
        {selected ? (
          <>
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-100 text-[10px] font-bold text-brand-700">{initials(selected.name)}</span>
            <span className="min-w-0 flex-1 truncate">{selected.name}</span>
          </>
        ) : (
          <span className="flex-1 truncate text-muted/70">{placeholder}</span>
        )}
        {selected && (
          <span
            role="button"
            tabIndex={-1}
            aria-label="Clear"
            onClick={(e) => { e.stopPropagation(); choose(""); }}
            className="rounded p-0.5 text-muted hover:bg-brand-50 hover:text-ink"
          >
            <X size={14} />
          </span>
        )}
        <ChevronDown size={16} className={`shrink-0 text-muted transition ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <FloatingPanel anchor={button} panelRef={panel} minWidth={240}>
          <div className="flex items-center gap-2 border-b border-line px-3 py-2">
            <Search size={15} className="text-muted" />
            <input
              ref={search}
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, matches.length - 1)); }
                else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
                else if (e.key === "Enter") { e.preventDefault(); if (matches[active]) choose(matches[active]!.id); }
                else if (e.key === "Escape") setOpen(false);
              }}
              placeholder="Search by name"
              className="w-full bg-transparent py-1 text-sm outline-none placeholder:text-muted/60"
              role="combobox"
              aria-controls={listId}
              aria-expanded
            />
          </div>
          <ul id={listId} role="listbox" className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {matches.length === 0 && <li className="px-3 py-4 text-center text-sm text-muted">No one matches “{q}”</li>}
            {matches.map((p, i) => (
              <li
                key={p.id}
                role="option"
                aria-selected={p.id === value}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => { e.preventDefault(); choose(p.id); }}
                className={`flex cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 py-2 text-sm ${i === active ? "bg-brand-50" : ""} ${p.id === value ? "font-semibold text-brand-700" : ""}`}
              >
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-100 text-[10px] font-bold text-brand-700">{initials(p.name)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{p.name}</span>
                  {p.sub && <span className="block truncate text-xs font-normal text-muted">{p.sub}</span>}
                </span>
                {p.id === value && <Check size={15} className="text-accent" />}
              </li>
            ))}
          </ul>
        </FloatingPanel>
      )}
    </div>
  );
}
