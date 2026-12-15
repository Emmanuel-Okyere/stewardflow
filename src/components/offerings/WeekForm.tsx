"use client";
import { StickyForm } from "@/components/StickyForm";
import { useActionState, useMemo, useState } from "react";
import { Plus, X, Lock, CheckCircle2, Save, Calculator, Building2 } from "lucide-react";
import Link from "next/link";
import { saveWeek } from "@/app/(app)/offerings/actions";
import { Flash } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { SearchSelect } from "@/components/SearchSelect";
import { addShares, evalAmount, splitAmount, ZERO, type Pcts } from "@/lib/offering-math";
import { SHARE_COLOR, SHARE_LABEL, SplitTag } from "./SplitTag";

type Item = Pcts & { id: string; name: string; kind: string };

/**
 * One service's offerings. Regular items are always listed; occasional ones are added when there is an offering
 * for them. Each amount shows where it goes (Local / Conference / District) as it is typed, and amounts can be
 * typed as sums, the way the count sheet works them out ("7386.5+20").
 */
export function WeekForm({
  date, items, initial, locked, currency, notes = "", fromDepartments = {}, prefilled = [],
}: {
  date: string;
  /** per linked item: that department's income records for this day */
  fromDepartments?: Record<string, { department: string; total: number; records: { id: string; refNo: string; title: string; amount: number; confirmed: boolean }[] }>;
  /** items whose figure was filled in from those records (not yet saved) */
  prefilled?: string[];
  notes?: string;
  items: Item[];
  /** itemId -> what was typed (or the amount) */
  initial: Record<string, string>;
  locked: boolean;
  currency: string;
}) {
  const [state, action] = useActionState(saveWeek, null);
  const regular = items.filter((i) => i.kind === "REGULAR");
  const [extra, setExtra] = useState<string[]>(items.filter((i) => i.kind !== "REGULAR" && initial[i.id]).map((i) => i.id));
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [adding, setAdding] = useState("");
  const fmt = (n: number) => new Intl.NumberFormat("en-GH", { style: "currency", currency }).format(n);

  const rows = [...regular, ...extra.map((id) => items.find((i) => i.id === id)!).filter(Boolean)];
  const available = items.filter((i) => i.kind !== "REGULAR" && !extra.includes(i.id));

  const parsed = useMemo(
    () => Object.fromEntries(rows.map((i) => [i.id, values[i.id]?.trim() ? evalAmount(values[i.id]!) : 0])),
    [rows, values], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const total = rows.reduce((n, i) => n + (parsed[i.id] ?? 0), 0);
  const shares = rows.reduce((acc, i) => (parsed[i.id] ? addShares(acc, splitAmount(parsed[i.id]!, i)) : acc), ZERO);
  const bad = rows.filter((i) => parsed[i.id] == null);
  // only show District when an item here gives it a share
  const keys = (Object.keys(SHARE_LABEL) as (keyof typeof SHARE_LABEL)[]).filter((k) => k !== "district" || items.some((i) => i.districtPct > 0));

  const add = (id: string) => {
    if (!id) return;
    setExtra((x) => [...x, id]);
    setAdding("");
  };

  return (
    <StickyForm action={action} className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <input type="hidden" name="date" value={date} />
      <div className="space-y-4">
        <Flash error={state?.error} />
        {locked && (
          <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900 ring-1 ring-emerald-200">
            <Lock size={16} /> Confirmed. Reopen it to make changes.
          </p>
        )}

        <section className="card overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line px-4 py-3">
            <h2 className="flex-1 font-bold">Offerings</h2>
            <span className="hidden items-center gap-1 text-xs text-muted sm:flex"><Calculator size={13} /> Sums like 7386.5+20 work</span>
          </div>
          <ul className="divide-y divide-line">
            {rows.map((item) => {
              const v = parsed[item.id];
              const typed = values[item.id] ?? "";
              const isSum = /\d\s*[+\-*]\s*\d/.test(typed);
              const s = v ? splitAmount(v, item) : null;
              return (
                <li key={item.id} className="px-4 py-3">
                  <input type="hidden" name="itemId" value={item.id} />
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 font-semibold text-ink">
                        {item.name}
                        {item.kind !== "REGULAR" && !locked && (
                          <button type="button" onClick={() => setExtra((x) => x.filter((id) => id !== item.id))} className="text-muted hover:text-rose-600" aria-label={`Remove ${item.name}`}>
                            <X size={14} />
                          </button>
                        )}
                      </p>
                      <span className="sm:hidden"><SplitTag p={item} compact /></span>
                      <span className="hidden sm:block"><SplitTag p={item} /></span>
                    </div>
                    <div className="w-36 shrink-0 sm:w-44">
                      <input
                        name="amount"
                        value={typed}
                        onChange={(e) => setValues((x) => ({ ...x, [item.id]: e.target.value }))}
                        inputMode="decimal"
                        placeholder="0.00"
                        disabled={locked}
                        className={`input text-right font-semibold tabular-nums ${v == null ? "!border-rose-400 ring-2 ring-rose-200" : ""}`}
                        aria-label={`Amount for ${item.name}`}
                      />
                    </div>
                  </div>
                  {(isSum && v != null) || s ? (
                    <div className="mt-1.5 flex flex-wrap items-center justify-end gap-x-3 gap-y-0.5 text-[11px] tabular-nums text-muted">
                      {isSum && v != null && <span className="font-semibold text-ink">= {fmt(v)}</span>}
                      {s && (Object.keys(SHARE_LABEL) as (keyof typeof SHARE_LABEL)[]).filter((k) => s[k]).map((k) => (
                        <span key={k} className="flex items-center gap-1">
                          <span className="h-2 w-2 rounded-full" style={{ background: SHARE_COLOR[k] }} />
                          {SHARE_LABEL[k]} {fmt(s[k])}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {v == null && <p className="mt-1 text-right text-xs text-rose-600">Type a number or a sum like 7386.5+20</p>}
                  {fromDepartments[item.id] && (
                    <DeptSource
                      inc={fromDepartments[item.id]!}
                      value={v ?? null}
                      prefilled={prefilled.includes(item.id) && typed === String(fromDepartments[item.id]!.total)}
                      locked={locked}
                      fmt={fmt}
                      use={() => setValues((x) => ({ ...x, [item.id]: String(fromDepartments[item.id]!.total) }))}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          {!locked && available.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-dashed border-line bg-canvas/50 px-4 py-3">
              <Plus size={16} className="text-brand-600" />
              <div className="min-w-0 flex-1 basis-56">
                <SearchSelect value={adding} onChange={(v) => add(v)} className="input !py-2" aria-label="Add an offering">
                  <option value="">Add another offering (e.g. Bible Society, All Night)…</option>
                  {available.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
                </SearchSelect>
              </div>
            </div>
          )}
        </section>

        <section className="card p-4">
          <label className="label">Notes</label>
          <textarea name="notes" rows={2} disabled={locked} defaultValue={notes} className="input" placeholder="e.g. Combined Budget includes GH₵20 moved from Tithe" />
        </section>
      </div>

      {/* Phones: running total pinned to the bottom while typing (not needed once the week is locked) */}
      {!locked && <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgba(15,35,56,0.25)] backdrop-blur xl:hidden">
        <div className="flex items-baseline gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-muted">Total</span>
          <span className="ml-auto text-lg font-extrabold tabular-nums">{fmt(total)}</span>
        </div>
        <div className="mt-0.5 flex justify-between gap-2 text-[11px] tabular-nums text-muted">
          {keys.map((k) => (
            <span key={k} className="flex items-center gap-1 whitespace-nowrap"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: SHARE_COLOR[k] }} />{{ local: "Local", conference: "Conf.", district: "Dist." }[k]} {fmt(shares[k])}</span>
          ))}
        </div>
      </div>}

      {/* Where the money goes */}
      <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start">
        <section className="card p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-muted">Total this service</p>
          <p className="mt-1 text-3xl font-extrabold tabular-nums text-ink">{fmt(total)}</p>
          <div className="mt-4 flex h-3 gap-[2px] overflow-hidden rounded-full bg-canvas" role="img" aria-label="Split of the total">
            {keys.map((k) => shares[k] > 0 && (
              <span key={k} style={{ width: `${(shares[k] / Math.max(total, 1)) * 100}%`, background: SHARE_COLOR[k] }} className="h-full" />
            ))}
          </div>
          <dl className="mt-4 space-y-2.5">
            {keys.map((k) => (
              <div key={k} className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ background: SHARE_COLOR[k] }} />
                <dt className="flex-1 text-sm font-semibold">{SHARE_LABEL[k]}</dt>
                <dd className="font-bold tabular-nums">{fmt(shares[k])}</dd>
              </div>
            ))}
          </dl>
          {!locked && (
            <div className="mt-5 grid gap-2">
              <SubmitButton name="intent" value="confirm" className="btn-primary !py-3" confirm="Confirm this week's figures? They'll be locked until reopened.">
                <CheckCircle2 size={17} /> Save and confirm
              </SubmitButton>
              <SubmitButton name="intent" value="draft" className="btn-secondary" confirm="Save this week's figures for now?"><Save size={16} /> Save for now</SubmitButton>
              {bad.length > 0 && <p className="text-xs text-rose-600">Fix the amount for {bad.map((b) => b.name).join(", ")}</p>}
            </div>
          )}
        </section>
      </aside>
    </StickyForm>
  );
}

/** Where a department-recorded line comes from, and whether the figure matches its income records */
function DeptSource({
  inc, value, prefilled, locked, fmt, use,
}: {
  inc: { department: string; total: number; records: { id: string; refNo: string; title: string; amount: number; confirmed: boolean }[] };
  value: number | null;
  prefilled: boolean;
  locked: boolean;
  fmt: (n: number) => string;
  use: () => void;
}) {
  const differs = value != null && inc.records.length > 0 && Math.abs(value - inc.total) >= 0.01;
  return (
    <div className={`mt-2 rounded-lg px-2.5 py-1.5 text-[11px] ${differs ? "bg-amber-50 text-amber-900 ring-1 ring-amber-200" : "bg-canvas text-muted"}`}>
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <Building2 size={12} className="shrink-0" />
        {inc.records.length === 0 ? (
          <span>No income recorded by {inc.department} for this day</span>
        ) : (
          <>
            <span>
              {prefilled ? "Filled in from income" : "Income"} recorded by {inc.department}: <b className="tabular-nums">{fmt(inc.total)}</b>
              {" "}({inc.records.map((r, i) => (
                <span key={r.id}>{i > 0 && ", "}<Link href={`/requests/${r.id}`} target="_blank" className="font-semibold underline decoration-dotted hover:text-ink">{r.refNo}</Link>{!r.confirmed && " (not yet confirmed)"}</span>
              ))})
            </span>
            {differs && !locked && (
              <button type="button" onClick={use} className="ml-auto font-semibold text-brand-700 underline hover:text-brand-600">Use {fmt(inc.total)}</button>
            )}
            {differs && <span className="basis-full">This figure differs from the department&apos;s records by {fmt(Math.abs((value ?? 0) - inc.total))}.</span>}
          </>
        )}
      </p>
    </div>
  );
}
