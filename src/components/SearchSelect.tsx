"use client";
import { Children, isValidElement, useEffect, useId, useMemo, useRef, useState, type ReactElement, type ReactNode } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { FloatingPanel } from "./FloatingPanel";

type Opt = { value: string; label: string; group?: string; disabled?: boolean };

/** Reads <option> / <optgroup> children the same way a native <select> would */
function readOptions(children: ReactNode, group?: string): Opt[] {
  const out: Opt[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const el = child as ReactElement<{ value?: string; children?: ReactNode; label?: string; disabled?: boolean }>;
    if (el.type === "optgroup") out.push(...readOptions(el.props.children, el.props.label));
    else if (el.type === "option") {
      const text = Children.toArray(el.props.children).join("");
      out.push({ value: String(el.props.value ?? text), label: text, group, disabled: el.props.disabled });
    }
  });
  return out;
}

/**
 * Drop-in replacement for <select> with a search box. Takes the same <option> children,
 * submits through a hidden input, supports `required`, and works in GET filter forms too.
 * The search box appears once there are more than 6 options.
 */
export function SearchSelect({
  name, defaultValue, value, onChange, required, className = "", children, "aria-label": ariaLabel,
}: {
  name?: string;
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
}) {
  const options = useMemo(() => readOptions(children), [children]);
  const [inner, setInner] = useState(defaultValue ?? options.find((o) => !o.disabled)?.value ?? "");
  const current = value ?? inner;
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const hidden = useRef<HTMLInputElement>(null);
  const picked = useRef(false);
  const listId = useId();
  const searchable = options.length > 6;
  const selected = options.find((o) => o.value === current);
  const placeholder = options.find((o) => o.value === "")?.label ?? "Choose…";

  const matches = useMemo(() => {
    const t = q.trim().toLowerCase();
    return options.filter((o) => !o.disabled && (!t || o.label.toLowerCase().includes(t) || o.group?.toLowerCase().includes(t)));
  }, [q, options]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!root.current?.contains(t) && !panel.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    const i = matches.findIndex((m) => m.value === current);
    setActive(i >= 0 ? i : 0);
    return () => document.removeEventListener("mousedown", close);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setActive(0), [q]);
  // let the surrounding form know (e.g. filters that apply themselves), once the hidden input holds the new value
  useEffect(() => {
    if (!picked.current) return;
    picked.current = false;
    hidden.current?.dispatchEvent(new Event("change", { bubbles: true }));
  }, [current]);

  const choose = (v: string) => {
    if (v !== current) picked.current = true;
    if (value === undefined) setInner(v);
    onChange?.(v);
    setOpen(false);
    setQ("");
    button.current?.focus();
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); if (!open) setOpen(true); else setActive((a) => Math.min(a + 1, matches.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter" && open) { e.preventDefault(); if (matches[active]) choose(matches[active]!.value); }
    else if (e.key === "Escape") setOpen(false);
  };

  return (
    <div ref={root} className={`relative ${/\bflex-1\b/.test(className) ? "flex-1" : ""} ${/!w-auto/.test(className) ? "" : "w-full"}`}>
      {name && (
        // a real (visually hidden) input so `required` triggers the browser's own check
        <input
          ref={hidden}
          data-search-select=""
          tabIndex={-1}
          aria-hidden
          name={name}
          value={current}
          required={required}
          onChange={() => {}}
          onInvalid={() => button.current?.focus()}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-0"
        />
      )}
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={keys}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        className={`input flex items-center gap-2 text-left ${className} ${open ? "!border-brand-500 ring-4 ring-brand-500/15" : ""}`}
      >
        <span className={`min-w-0 flex-1 truncate ${selected && selected.value !== "" ? "" : "text-muted/80"}`}>
          {selected?.label ?? placeholder}
        </span>
        <ChevronDown size={16} className={`shrink-0 text-muted transition ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <FloatingPanel anchor={button} panelRef={panel}>
          {searchable && (
            <div className="flex items-center gap-2 border-b border-line px-3 py-2">
              <Search size={15} className="text-muted" />
              <input
                ref={searchRef}
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={keys}
                placeholder="Search"
                className="w-full bg-transparent py-1 text-sm outline-none placeholder:text-muted/60"
                role="combobox"
                aria-controls={listId}
                aria-expanded
              />
            </div>
          )}
          <ul id={listId} role="listbox" className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {matches.length === 0 && <li className="px-3 py-4 text-center text-sm text-muted">No matches for “{q}”</li>}
            {matches.map((o, i) => (
              <li key={`${o.group ?? ""}:${o.value}`}>
                {o.group && o.group !== matches[i - 1]?.group && (
                  <p className="px-2.5 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-muted">{o.group}</p>
                )}
                <div
                  role="option"
                  aria-selected={o.value === current}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => { e.preventDefault(); choose(o.value); }}
                  className={`flex cursor-pointer items-center gap-2 rounded-[9px] px-2.5 py-2 text-sm ${i === active ? "bg-brand-50" : ""} ${o.value === current ? "font-semibold text-brand-700" : "text-ink"}`}
                >
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  {o.value === current && <Check size={15} className="text-accent" />}
                </div>
              </li>
            ))}
          </ul>
        </FloatingPanel>
      )}
    </div>
  );
}
