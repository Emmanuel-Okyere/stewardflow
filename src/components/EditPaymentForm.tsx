"use client";
import { useActionState, useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { editPaymentAction } from "@/app/(app)/requests/actions";
import { Flash } from "./ui";
import { SubmitButton } from "./SubmitButton";
import { SettlementFields, type Account, type Person, type SettlementInitial } from "./SettlementFields";

/** Treasury: correct a recorded payment/receipt. Needs a reason; the change is kept in the history. */
export function EditPaymentForm({
  requestId, category, declared, currency, payee, people, accounts, initial,
}: {
  requestId: string; category: string; declared: number; currency: string; payee: string | null;
  people: Person[]; accounts: Account[]; initial: SettlementInitial;
}) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(editPaymentAction, null);
  useEffect(() => { if (state?.ok) setOpen(false); }, [state]);
  if (!open)
    return (
      <>
        {state?.ok && <Flash ok={state.ok} />}
        <button type="button" onClick={() => setOpen(true)} className="btn-ghost mt-2 !px-2 !py-1 text-xs">
          <Pencil size={13} /> Edit payment details
        </button>
      </>
    );
  return (
    <form action={action} className="mt-3 space-y-3">
      <Flash error={state?.error} />
      <input type="hidden" name="requestId" value={requestId} />
      <SettlementFields category={category} declared={declared} currency={currency} payee={payee} people={people} accounts={accounts} initial={initial} />
      <div>
        <label className="label">Reason for the change</label>
        <textarea name="reason" required rows={2} className="input" placeholder="e.g. Wrong cheque number entered" />
        <p className="mt-1 text-xs text-muted">The old and new details and this reason are saved in the request&apos;s history.</p>
      </div>
      <div className="flex gap-2">
        <SubmitButton className="btn-primary flex-1">Save changes</SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className="btn-ghost">Cancel</button>
      </div>
    </form>
  );
}
