"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, CornerDownLeft, History, Plus } from "lucide-react";
import { formatTitle, titleKey } from "@/lib/titles";

export type TitleOption = { title: string; uses: number; deptIds: string[] };

/**
 * Title box that suggests titles already in use as you type (this department's first), so the same thing is always
 * called the same name. Anything new is tidied up ("sound equipment" → "Sound Equipment") and saved for next time.
 */
export function TitleInput({ options, departmentId, defaultValue, placeholder }: {
  options: TitleOption[]; departmentId?: string; defaultValue?: string; placeholder?: string;
}) {
  const [value, setValue] = useState(defaultValue ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useId();

  const typedKey = titleKey(value);
  const exact = options.find((o) => titleKey(o.title) === typedKey);
  const tidy = formatTitle(value);

  const matches = useMemo(() => {
    const words = typedKey.split(" ").filter(Boolean);
    const score = (o: TitleOption) => {
      const k = titleKey(o.title);
      const mine = departmentId && o.deptIds.includes(departmentId) ? 1000 : 0;
      if (!words.length) return mine + o.uses;
      if (!words.every((w) => k.includes(w))) return -1;
      const starts = k.startsWith(typedKey) ? 500 : k.split(" ").some((w) => w.startsWith(words[0]!)) ? 200 : 0;
      return mine + starts + o.uses;
    };
    return options.map((o) => ({ o, s: score(o) })).filter((x) => x.s >= 0).sort((a, b) => b.s - a.s || a.o.title.localeCompare(b.o.title)).slice(0, 7).map((x) => x.o);
  }, [options, typedKey, departmentId]);

  // the choices in the list: matches, then "add new" when the typed title is new
  const addNew = typedKey && !exact ? tidy : null;
  const count = matches.length + (addNew ? 1 : 0);

  useEffect(() => { setActive(0); }, [typedKey]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const choose = (t: string) => { setValue(t); setOpen(false); };

  // highlight the typed words inside a suggestion
  const mark = (t: string) => {
    const words = typedKey.split(" ").filter(Boolean);
    if (!words.length) return t;
    const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "ig");
    return t.split(re).map((part, i) => (i % 2 ? <mark key={i} className="rounded bg-amber-100 px-0.5 text-ink">{part}</mark> : part));
  };

  return (
    <div ref={box} className="relative">
      <input
        name="title" required value={value} autoComplete="off" placeholder={placeholder} className="input"
        role="combobox" aria-expanded={open && count > 0} aria-controls={list} aria-autocomplete="list"
        onChange={(e) => { setValue(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => { if (value.trim() && !exact) setValue(formatTitle(value)); else if (exact) setValue(exact.title); }}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) { setOpen(true); return; }
          if (!open || !count) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % count); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + count) % count); }
          else if (e.key === "Enter") { e.preventDefault(); choose(active < matches.length ? matches[active]!.title : addNew!); }
          else if (e.key === "Escape") setOpen(false);
          else if (e.key === "Tab" && typedKey && matches[active] && active < matches.length && titleKey(matches[active]!.title).startsWith(typedKey)) setValue(matches[active]!.title);
        }}
      />
      {exact && <Check size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-emerald-500" aria-label="Existing title" />}

      {open && count > 0 && (
        <div className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl bg-white shadow-xl ring-1 ring-slate-200">
          <div className="flex items-center gap-1.5 border-b border-slate-100 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
            <History size={12} /> {typedKey ? "Titles already in use" : "Most used titles"}
          </div>
          <ul id={list} role="listbox" className="max-h-72 overflow-y-auto py-1">
            {matches.map((o, i) => {
              const mine = departmentId && o.deptIds.includes(departmentId);
              return (
                <li key={o.title} role="option" aria-selected={i === active}
                  onMouseDown={(e) => { e.preventDefault(); choose(o.title); }} onMouseEnter={() => setActive(i)}
                  className={`flex cursor-pointer items-center gap-2 px-3 py-2 text-sm ${i === active ? "bg-brand-50" : ""}`}>
                  <span className="min-w-0 flex-1 truncate text-ink">{mark(o.title)}</span>
                  {mine && <span className="shrink-0 rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-700">Your department</span>}
                  {i === active && <CornerDownLeft size={13} className="shrink-0 text-muted" />}
                </li>
              );
            })}
            {addNew && (
              <li role="option" aria-selected={active === matches.length}
                onMouseDown={(e) => { e.preventDefault(); choose(addNew); }} onMouseEnter={() => setActive(matches.length)}
                className={`flex cursor-pointer items-center gap-2 border-t border-slate-100 px-3 py-2 text-sm ${active === matches.length ? "bg-emerald-50" : ""}`}>
                <Plus size={15} className="shrink-0 text-emerald-600" />
                <span className="min-w-0 flex-1 truncate">Use new title <b className="text-ink">&ldquo;{addNew}&rdquo;</b></span>
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
