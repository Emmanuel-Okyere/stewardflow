"use client";
import { useState } from "react";
import { PAYMENT_METHODS, RECEIPT_METHODS } from "@/lib/documents";
import { SearchSelect } from "./SearchSelect";

export type Person = { name: string; treasury: boolean };

/** Payment (expense) or receipt (income) details the treasurer fills in */
export function SettlementFields({
  category, declared, currency, payee, people = [],
}: { category: string; declared: number; currency: string; payee: string | null; people?: Person[] }) {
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
            <label className="label">Received by</label>
            {people.length ? (
              <PeopleSelect name="settleParty" people={people} defaultValue={payee ?? ""} first={payee} />
            ) : (
              <input name="settleParty" className="input" placeholder={`Leave blank if ${payee ?? "the requester"} collects it`} />
            )}
          </div>
        </>
      )}
      {income && (
        <div>
          <label className="label">Handed in by</label>
          {people.length ? (
            <PeopleSelect name="settleParty" people={people} defaultValue="" blank="— Not recorded —" />
          ) : (
            <input name="settleParty" className="input" placeholder="Optional" />
          )}
        </div>
      )}
    </fieldset>
  );
}

/** Members to choose from: the person being paid first, then the treasury team, then everyone else */
function PeopleSelect({ name, people, defaultValue, first, blank }: { name: string; people: Person[]; defaultValue: string; first?: string | null; blank?: string }) {
  const rest = people.filter((p) => p.name !== first);
  const treasury = rest.filter((p) => p.treasury);
  const others = rest.filter((p) => !p.treasury);
  return (
    <SearchSelect name={name} defaultValue={defaultValue} className="input">
      {blank && <option value="">{blank}</option>}
      {first && <option value={first}>{first} (being paid)</option>}
      {treasury.length > 0 && <optgroup label="Treasury">{treasury.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}</optgroup>}
      <optgroup label={treasury.length ? "Other members" : "Members"}>{others.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}</optgroup>
    </SearchSelect>
  );
}
