"use client";
import { useState } from "react";
import { PAYMENT_METHODS, RECEIPT_METHODS } from "@/lib/documents";
import { SearchSelect } from "./SearchSelect";
import { AccountSplit } from "./AccountSplit";

export type Person = { name: string; treasury: boolean };
export type Account = { id: string; name: string; details: string | null };
/** Values already recorded, when the treasurer is correcting a payment */
export type SettlementInitial = {
  method: string | null; ref: string | null; amount: number | null; date: string | null; party: string | null; accountId: string | null;
  splits?: { accountId: string; amount: number }[];
  needsReceipt?: boolean | null;
};

/** Payment (expense) or receipt (income) details the treasurer fills in */
export function SettlementFields({
  category, declared, currency, payee, people = [], accounts = [], initial, onReceipt,
}: { onReceipt?: (needed: boolean) => void; category: string; declared: number; currency: string; payee: string | null; people?: Person[]; accounts?: Account[]; initial?: SettlementInitial }) {
  const income = category === "INCOME";
  const [method, setMethod] = useState<string>(initial?.method ?? (income ? "Cash" : "Cheque"));
  const [amount, setAmount] = useState(String(initial?.amount ?? declared));
  const today = initial?.date ?? new Date().toISOString().slice(0, 10);
  const diff = income && Math.abs((Number(amount) || 0) - declared) >= 0.01;
  const fmt = (n: number) => new Intl.NumberFormat("en-GH", { style: "currency", currency }).format(n);
  const refLabel = method === "Cheque" ? "Cheque no." : method === "Cash" ? "Reference (optional)" : "Transaction ref.";

  return (
    <div className="space-y-3">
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
      {accounts.length > 0 && (
        <AccountSplit
          accounts={accounts}
          total={income ? Number(amount.replace(/,/g, "")) || 0 : declared}
          currency={currency}
          label={income ? "Paid into" : "Paid from"}
          initial={initial?.splits?.length ? initial.splits : initial?.accountId ? [{ accountId: initial.accountId, amount: initial.amount ?? declared }] : []}
        />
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
          <input name="settleDate" type="date" defaultValue={today} max={new Date().toISOString().slice(0, 10)} className="input" />
        </div>
      </div>
      <div>
        <label className="label">{refLabel}</label>
        <input name="settleRef" required={!income && method !== "Cash"} defaultValue={initial?.ref ?? ""} className="input" />
      </div>
      {income && (
        <div>
          <label className="label">Handed in by</label>
          {people.length ? (
            <PeopleSelect name="settleParty" people={people} defaultValue={initial ? initial.party ?? "" : payee ?? ""} first={payee} firstNote="brought it" blank="— Not recorded —" />
          ) : (
            <input name="settleParty" defaultValue={initial?.party ?? ""} className="input" placeholder="Optional" />
          )}
        </div>
      )}
    </fieldset>
    {!income && (
      <fieldset>
        <legend className="label req">Does this payment need a receipt?</legend>
        <div className="grid grid-cols-2 gap-2">
          {([["yes", "Yes", "Pay voucher"], ["no", "No", "Honour certificate"]] as const).map(([v, l, form]) => (
            <label key={v} className="cursor-pointer rounded-xl border border-line px-3 py-2.5 hover:bg-brand-50 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 has-[:checked]:ring-1 has-[:checked]:ring-brand-600">
              <span className="flex items-center gap-2 text-sm font-bold">
                <input type="radio" name="needsReceipt" value={v} required defaultChecked={initial?.needsReceipt == null ? false : initial.needsReceipt === (v === "yes")} onChange={() => onReceipt?.(v === "yes")} className="h-4 w-4 accent-brand-600" /> {l}
              </span>
              <span className="mt-0.5 block pl-6 text-xs text-muted">{form}</span>
            </label>
          ))}
        </div>
      </fieldset>
    )}
    </div>
  );
}

/** Members to choose from: the person being paid first, then the treasury team, then everyone else */
function PeopleSelect({ name, people, defaultValue, first, firstNote = "being paid", blank }: { name: string; people: Person[]; defaultValue: string; first?: string | null; firstNote?: string; blank?: string }) {
  const rest = people.filter((p) => p.name !== first);
  const treasury = rest.filter((p) => p.treasury);
  const others = rest.filter((p) => !p.treasury);
  return (
    <SearchSelect name={name} defaultValue={defaultValue} className="input">
      {blank && <option value="">{blank}</option>}
      {first && <option value={first}>{first} ({firstNote})</option>}
      {treasury.length > 0 && <optgroup label="Treasury">{treasury.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}</optgroup>}
      <optgroup label={treasury.length ? "Other members" : "Members"}>{others.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}</optgroup>
    </SearchSelect>
  );
}
