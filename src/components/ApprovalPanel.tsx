"use client";
import { StickyForm } from "@/components/StickyForm";
import { useActionState, useState } from "react";
import { CheckCircle2, Undo2, XCircle, Eye, PenLine } from "lucide-react";
import Link from "next/link";
import { decide } from "@/app/(app)/requests/actions";
import { Flash } from "./ui";
import { SubmitButton } from "./SubmitButton";
import { ReceiptPicker, type UploadLimits } from "./ReceiptPicker";
import { SettlementFields, type Account, type Person } from "./SettlementFields";

export function ApprovalPanel({
  requestId, stepName, actionLabel, viewedAt, signatureUrl, settlement,
}: {
  requestId: string;
  stepName: string;
  actionLabel: string;
  viewedAt: string;
  signatureUrl: string | null;
  settlement?: { category: string; declared: number; currency: string; payee: string | null; people?: Person[]; accounts?: Account[]; receipts?: { limits: UploadLimits } } | null;
}) {
  const [state, action] = useActionState(decide, null);
  const [reviewed, setReviewed] = useState(false);
  const [receiptCount, setReceiptCount] = useState(0);
  const [needed, setNeeded] = useState(false);
  const askReceipts = needed && receiptCount === 0;
  if (state?.ok) return <Flash ok={state.ok} />;
  return (
    <StickyForm id="your-action" action={action} className="card scroll-mt-20 overflow-hidden ring-2 ring-brand-500/30">
      <div className="brand-gradient px-5 py-3.5 text-white">
        <p className="text-[11px] font-bold uppercase tracking-wider text-white/75">Your action</p>
        <p className="font-bold">{stepName}</p>
      </div>
      <div className="space-y-4 p-5">
        <Flash error={state?.error} />
        <input type="hidden" name="requestId" value={requestId} />
        <p className="flex items-center gap-2 text-xs text-emerald-700">
          <Eye size={14} /> Viewed {viewedAt}
        </p>
        <label className="flex cursor-pointer gap-3 rounded-xl border border-line p-3 text-sm hover:bg-brand-50/50">
          <input type="checkbox" name="reviewed" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-600" />
          <span>I've reviewed this request</span>
        </label>
        {settlement && <SettlementFields {...settlement} onReceipt={setNeeded} />}
        {settlement?.receipts && needed && <ReceiptsField ask limits={settlement.receipts.limits} count={receiptCount} onCount={setReceiptCount} />}
        <div>
          <label className="label">Comment</label>
          <textarea name="comment" rows={3} className="input" placeholder="Required to return or decline" />
        </div>
        <div className="rounded-xl border border-dashed border-line p-3">
          <p className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted"><PenLine size={12} /> Your signature</p>
          {signatureUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={signatureUrl} alt="Your signature" className="h-14 object-contain" />
          ) : (
            <Link href="/profile#signature" className="text-sm font-semibold text-rose-600 underline">Add your signature first</Link>
          )}
        </div>
        <div className="grid gap-2">
          <SubmitButton name="decision" value="APPROVE" className="btn-primary !py-3" confirm={askReceipts ? `No receipts added. ${actionLabel} anyway? They can be added later.` : `${actionLabel}?`}>
            <CheckCircle2 size={17} /> {actionLabel}
          </SubmitButton>
          <div className="grid grid-cols-2 gap-2">
            <SubmitButton name="decision" value="RETURN" className="btn-secondary" noValidate confirm="Return this request to the requester for changes?">
              <Undo2 size={16} /> Return
            </SubmitButton>
            <SubmitButton name="decision" value="REJECT" noValidate className="btn-secondary !text-rose-600 hover:!bg-rose-50" confirm="Decline this request? The requester will be notified.">
              <XCircle size={16} /> Decline
            </SubmitButton>
          </div>
        </div>
      </div>
    </StickyForm>
  );
}

/** Receipts while paying: asked for when the payment needs one, but they can follow later */
export function ReceiptsField({ ask, limits, count, onCount }: { ask: boolean; limits: UploadLimits; count: number; onCount: (n: number) => void }) {
  const stress = ask && count === 0;
  return (
    <div className={stress ? "rounded-xl bg-amber-50 p-3 ring-1 ring-amber-300" : ""}>
      <p className="label">Receipts (optional)</p>
      {stress && <p className="mb-2 text-sm font-medium text-amber-900">Add the receipts if you have them. They can also be added later.</p>}
      <ReceiptPicker limits={limits} onCount={onCount} />
    </div>
  );
}
