"use client";
import { useState } from "react";
import { PAYMENT_METHODS, RECEIPT_METHODS } from "@/lib/documents";

/** Payment (expense) or receipt (income) details the treasurer fills in */
export function SettlementFields({
  category, declared, currency, payee,
}: { category: string; declared: number; currency: string; payee: string | null }) {
  const income = category === "INCOME";
  const [method, setMethod] = useState<string>(income ? "Cash" : "Cheque");
  const [amount, setAmount] = useState(String(declared));
  const today = new Date().toISOString().slice(0, 10);
  const diff = income && Math.abs((Number(amount) || 0) - declared) >= 0.01;
  const fmt = (n: number) => new Intl.NumberFormat("en-GH", { style: "currency", currency }).format(n);
  const refLabel = method === "Cheque" ? "Cheque no." : method === "Cash" ? "Reference (optional)" : "Transaction ref.";

  return (
    <fieldset className="space-y-3 rounded-xl border border-brand-200 bg-brand-50/50 p-3">
      <legend className="px-1 text-[11px] font-bold uppercase tracking-wider text-brand-700">
        {income ? "Receipt of funds" : "Payment details"}
      </legend>
      {income && (
        <div>
          <label className="label">Amount received ({currency})</label>
          <input name="settleAmount" inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} className="input font-bold" />
          {diff && <p className="mt-1 text-xs font-medium text-amber-700">Declared {fmt(declared)}. The difference will be noted.</p>}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label">{income ? "Received via" : "Method"}</label>
          <select name="settleMethod" value={method} onChange={(e) => setMethod(e.target.value)} className="input">
            {(income ? RECEIPT_METHODS : PAYMENT_METHODS).map((m) => <option key={m}>{m}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Date</label>
          <input name="settleDate" type="date" defaultValue={today} className="input" />
        </div>
      </div>
      <div>
        <label className="label">{refLabel}</label>
        <input name="settleRef" required={!income && method !== "Cash"} className="input" />
      </div>
      {!income && (
        <>
          <div>
            <label className="label">Amount paid to</label>
            <input name="paidTo" defaultValue={payee ?? ""} className="input" />
          </div>
          <div>
            <label className="label">Received by</label>
            <input name="settleParty" className="input" placeholder="Person who collects the money" />
          </div>
        </>
      )}
      {income && (
        <div>
          <label className="label">Handed in by</label>
          <input name="settleParty" className="input" placeholder="Optional" />
        </div>
      )}
    </fieldset>
  );
}
