// Shared statement pieces for the account pages

export function Item({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <dt className="font-medium text-slate-800">{label}</dt>
      <dd className={`font-semibold tabular-nums ${muted ? "text-slate-400" : "text-slate-900"}`}>{value}</dd>
    </div>
  );
}

/** The pieces that make up a figure: a thin stacked bar, then one line each. */
export function Parts({ parts, fmt, color }: { parts: { label: string; value: number; dot: string }[]; fmt: (n: number) => string; color: "emerald" | "rose" }) {
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0);
  return (
    <div className={`mb-1 ml-1 rounded-xl bg-white/80 px-3 py-2 ring-1 ${color === "emerald" ? "ring-emerald-100" : "ring-rose-100"}`}>
      {total > 0 && (
        <div className="mb-2 flex h-1.5 gap-0.5 overflow-hidden rounded-full">
          {parts.filter((p) => p.value > 0).map((p) => <i key={p.label} className={`block ${p.dot}`} style={{ width: `${(p.value / total) * 100}%` }} />)}
        </div>
      )}
      {parts.map((p) => (
        <div key={p.label} className="flex items-baseline justify-between gap-3 py-0.5 text-[13px]">
          <dt className="flex min-w-0 items-baseline gap-2 text-slate-600"><i className={`inline-block h-2 w-2 shrink-0 translate-y-[-1px] rounded-full ${p.dot}`} /><span>{p.label}</span></dt>
          <dd className={`tabular-nums ${p.value ? "text-slate-700" : "text-slate-400"}`}>{fmt(p.value)}</dd>
        </div>
      ))}
    </div>
  );
}

export function Step({ n, op, label, value, hint, warn, result, final }: { n: number; op?: string; label: string; value: string; hint?: string; warn?: boolean; result?: boolean; final?: boolean }) {
  const box = final
    ? "bg-brand-600 text-white"
    : result
      ? "bg-brand-50 ring-1 ring-brand-200"
      : warn
        ? "bg-rose-50 ring-1 ring-rose-200"
        : "";
  return (
    <li className={`flex items-center gap-3 rounded-xl px-3 ${result || final ? "py-2.5" : "py-1.5"} ${box}`} aria-label={`Step ${n}`}>
      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-sm font-bold ${final ? "bg-white/20" : warn ? "bg-rose-100 text-rose-700" : result ? "bg-brand-100 text-brand-700" : op ? "bg-slate-100 text-slate-600" : "bg-emerald-100 text-emerald-700"}`}>{op ?? "+"}</span>
      <div className="min-w-0 flex-1">
        <div className={`text-sm ${result || final ? "font-bold" : "font-medium"} ${final ? "" : warn ? "text-rose-700" : "text-slate-800"}`}>{label}</div>
        {hint && <div className={`text-[11px] ${final ? "text-white/70" : "text-muted"}`}>{hint}</div>}
      </div>
      <div className={`whitespace-nowrap tabular-nums ${final ? "text-lg font-extrabold" : result ? "text-base font-extrabold text-brand-800" : warn ? "font-bold text-rose-700" : "font-semibold text-slate-900"}`}>{value}</div>
    </li>
  );
}

export function Big({ label, value, hint, big }: { label: string; value: string; hint: string; big?: boolean }) {
  return (
    <div className={`min-w-0 ${big ? "rounded-2xl bg-white/10 p-3 ring-1 ring-white/20 sm:col-span-2 2xl:col-span-1" : "p-3"}`}>
      <div className="text-xs font-semibold text-white/70">{label}</div>
      <div className={`break-words font-extrabold tabular-nums ${big ? "text-2xl sm:text-3xl" : "text-xl"}`}>{value}</div>
      <div className="text-[11px] text-white/70">{hint}</div>
    </div>
  );
}
