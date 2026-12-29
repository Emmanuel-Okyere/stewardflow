"use client";
import Link from "next/link";
import { useActionState } from "react";
import { HandCoins, PenLine } from "lucide-react";
import { acknowledgeAction } from "@/app/(app)/requests/actions";
import { StickyForm } from "./StickyForm";
import { SubmitButton } from "./SubmitButton";
import { Flash } from "./ui";
import { OutsideReceiver } from "./OutsideReceiver";

/** The last step of an expense: the person in the department who took the money signs for it */
export function AcknowledgePanel({
  requestId, amount, paidBy, how, name, signatureUrl, outside,
}: { outside: Omit<React.ComponentProps<typeof OutsideReceiver>, "requestId" | "amount" | "canWitness">; requestId: string; amount: string; paidBy: string | null; how: string; name: string; signatureUrl: string | null }) {
  const [state, action] = useActionState(acknowledgeAction, null);
  return (
    <section id="receive" className="card scroll-mt-20 overflow-hidden ring-2 ring-emerald-500/30">
      <div className="flex items-center gap-3 bg-emerald-700 px-5 py-4 text-white">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15"><HandCoins size={20} /></span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-white/80">Did you receive this money?</p>
          <p className="text-xl font-extrabold tabular-nums">{amount}</p>
        </div>
      </div>
      <StickyForm action={action} className="space-y-4 p-5">
        <Flash error={state?.error} />
        <input type="hidden" name="requestId" value={requestId} />
        <p className="text-sm text-muted">{how}{paidBy ? <> · paid out by <b className="text-ink">{paidBy}</b></> : null}</p>
        <div className="rounded-xl border border-dashed border-line p-3">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted"><PenLine size={12} /> Received by</p>
          {signatureUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={signatureUrl} alt="Your signature" className="h-14 object-contain" />
          ) : (
            <Link href="/profile#signature" className="text-sm font-semibold text-rose-600 underline">Add your signature first</Link>
          )}
          <p className="mt-1 text-sm font-bold">{name}</p>
        </div>
        <SubmitButton className="btn-primary w-full !py-3" confirm={`Confirm that you, ${name}, received ${amount}?`}>
          <HandCoins size={17} /> Yes, I received it
        </SubmitButton>
      </StickyForm>
      <div className="border-t border-line p-5">
        <OutsideReceiver {...outside} requestId={requestId} amount={amount} canWitness={!!signatureUrl} />
      </div>
    </section>
  );
}
