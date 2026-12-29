"use client";
import { StickyForm } from "@/components/StickyForm";
import { useActionState, useState } from "react";
import { Banknote } from "lucide-react";
import { recordPaymentAction } from "@/app/(app)/requests/actions";
import { Flash } from "./ui";
import { SubmitButton } from "./SubmitButton";
import { ReceiptsField } from "./ApprovalPanel";
import type { UploadLimits } from "./ReceiptPicker";
import { SettlementFields, type Account, type Person } from "./SettlementFields";

/** The treasury records how an approved expense was paid, which also settles its voucher or certificate */
export function RecordPaymentForm({ requestId, amount, currency, payee, people = [], accounts = [], receipts }: { requestId: string; amount: number; currency: string; payee: string | null; people?: Person[]; accounts?: Account[]; receipts: { limits: UploadLimits } }) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  const [needed, setNeeded] = useState(false);
  const [state, action] = useActionState(recordPaymentAction, null);
  if (state?.ok) return <Flash ok={state.ok} />;
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-secondary w-full">
        <Banknote size={16} /> Record payment
      </button>
    );
  return (
    <StickyForm action={action} className="space-y-3">
      <Flash error={state?.error} />
      <input type="hidden" name="requestId" value={requestId} />
      <SettlementFields category="EXPENSE" declared={amount} currency={currency} payee={payee} people={people} accounts={accounts} onReceipt={setNeeded} />
      {needed && <ReceiptsField ask limits={receipts.limits} count={count} onCount={setCount} />}
      <div className="flex gap-2">
        <SubmitButton className="btn-primary flex-1" confirm={needed && !count ? "No receipts added. Record this payment anyway? They can be added later." : "Record this payment?"}>Save payment</SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className="btn-ghost">Cancel</button>
      </div>
    </StickyForm>
  );
}
