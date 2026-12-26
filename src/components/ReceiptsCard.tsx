"use client";
import { useActionState, useState } from "react";
import { FileText, ReceiptText, Trash2 } from "lucide-react";
import { addReceiptsAction, deleteReceipt } from "@/app/(app)/requests/actions";
import { ReceiptPicker, type UploadLimits } from "./ReceiptPicker";
import { StickyForm } from "./StickyForm";
import { SubmitButton } from "./SubmitButton";
import { Flash } from "./ui";

export type Receipt = { id: string; name: string; url: string; image: boolean; by: string; on: string; canRemove: boolean };

/** Receipts for a paid expense. They can be added at any time, even after everything else is done. */
export function ReceiptsCard({ requestId, receipts, canAdd, prompt, limits }: { requestId: string; receipts: Receipt[]; canAdd: boolean; prompt: boolean; limits: UploadLimits }) {
  const [state, action] = useActionState(addReceiptsAction, null);
  const [count, setCount] = useState(0);
  const missing = prompt && receipts.length === 0;
  return (
    <section id="receipts" className={`card scroll-mt-20 p-5 ${missing ? "ring-2 ring-amber-300" : ""}`}>
      <h2 className="mb-3 flex items-center gap-2 font-bold">
        <ReceiptText size={17} /> Receipts
        {receipts.length > 0 && <span className="chip bg-brand-50 text-brand-700">{receipts.length}</span>}
      </h2>
      {missing && <p className="mb-3 rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-900">No receipts yet. Add them when they are ready.</p>}
      {!missing && receipts.length === 0 && <p className="mb-3 text-sm text-muted">No receipts yet.</p>}
      {receipts.length > 0 && (
        <ul className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {receipts.map((r) => (
            <li key={r.id} className="overflow-hidden rounded-xl border border-line">
              <a href={r.url} target="_blank" className="block hover:opacity-90">
                {r.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.url} alt={r.name} className="h-28 w-full object-cover" />
                ) : (
                  <span className="grid h-28 place-items-center bg-brand-50/60 text-brand-600"><FileText size={30} /></span>
                )}
              </a>
              <div className="flex items-start gap-1 p-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold">{r.name}</p>
                  <p className="truncate text-[11px] text-muted">{r.by} · {r.on}</p>
                </div>
                {r.canRemove && (
                  <form action={deleteReceipt}>
                    <input type="hidden" name="id" value={r.id} />
                    <SubmitButton className="rounded-lg p-1 text-muted hover:bg-rose-50 hover:text-rose-600" confirm={`Remove ${r.name}?`}><Trash2 size={14} /><span className="sr-only">Remove</span></SubmitButton>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {canAdd && (
        // a new key after each upload empties the picker
        <StickyForm key={state?.ok ? receipts.length : "form"} action={action} className="space-y-3">
          <Flash error={state?.error} />
          <input type="hidden" name="requestId" value={requestId} />
          <ReceiptPicker limits={limits} onCount={setCount} />
          {count > 0 && <SubmitButton className="btn-primary w-full" confirm={`Save ${count === 1 ? "this receipt" : `these ${count} receipts`}?`}>Save {count === 1 ? "receipt" : `${count} receipts`}</SubmitButton>}
        </StickyForm>
      )}
    </section>
  );
}
