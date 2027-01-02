"use client";
import { useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { saveOpening } from "@/app/(app)/accounts/actions";

const num = (v: string) => Number(v.replace(/[,\s]/g, "")) || 0;

/** The bank balance brought forward, and how much of it is District's and Conference's; the rest is the church's */
export function MainOpeningForm({ accountId, year, amount, parts, note, currency }: {
  accountId: string; year: number; amount?: number; parts: { name: string; amount: number }[]; note?: string | null; currency: string;
}) {
  const [total, setTotal] = useState(amount !== undefined ? amount.toFixed(2) : "");
  const [owed, setOwed] = useState<Record<string, string>>(Object.fromEntries(parts.map((p) => [p.name, p.amount ? p.amount.toFixed(2) : ""])));
  const local = Math.round((num(total) - parts.reduce((a, p) => a + num(owed[p.name] ?? ""), 0)) * 100) / 100;
  const fmt = (n: number) => new Intl.NumberFormat("en-GH", { style: "currency", currency }).format(n);
  return (
    <ActionForm action={saveOpening} className="mt-3 space-y-3" submit="Save balance" submitClass="btn-primary w-full" confirm={`Save the balance brought forward into ${year}?`}>
      <input type="hidden" name="accountId" value={accountId} />
      <input type="hidden" name="year" value={year} />
      <div>
        <label className="label">Total in the account</label>
        <input name="broughtForward" required inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} className="input text-right text-lg font-bold" placeholder="e.g. 2,582.90" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {parts.map((p) => (
          <div key={p.name}>
            <label className="label">For {p.name}</label>
            <input name={`part_${p.name}`} inputMode="decimal" value={owed[p.name] ?? ""} onChange={(e) => setOwed((o) => ({ ...o, [p.name]: e.target.value }))} className="input text-right font-semibold" placeholder="0.00" />
          </div>
        ))}
      </div>
      <div className={`flex items-baseline justify-between rounded-xl px-3 py-2 text-sm ring-1 ${local < 0 ? "bg-rose-50 text-rose-800 ring-rose-200" : "bg-emerald-50 text-emerald-900 ring-emerald-200"}`}>
        <span className="font-semibold">Local</span><span className="font-extrabold tabular-nums">{fmt(local)}</span>
      </div>
      <div>
        <label className="label">Note (optional)</label>
        <input name="note" defaultValue={note ?? ""} className="input" placeholder={`e.g. From the ${year - 1} general summary`} />
      </div>
    </ActionForm>
  );
}
