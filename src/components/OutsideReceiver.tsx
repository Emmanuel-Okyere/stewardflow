"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, HandCoins, MessageSquareText, PenLine, Printer, UserPlus, X } from "lucide-react";
import { askOutside, cancelOutside, signedOnPaper, signHere } from "@/app/(app)/requests/outside-actions";
import { ReceiptPicker, type UploadLimits } from "./ReceiptPicker";
import { SignaturePad } from "./SignaturePad";
import { StickyForm } from "./StickyForm";
import { SubmitButton } from "./SubmitButton";
import { Flash } from "./ui";

export type Waiting = { via: "LINK" | "PAPER"; name: string; phone: string; until: string | null; expired: boolean; failed: boolean };
type Props = { requestId: string; amount: string; title: string; church: string; people: { name: string; phone: string }[]; canText: boolean; canWitness: boolean; waiting: Waiting | null; limits: UploadLimits };

const row = "flex w-full items-center gap-3 rounded-xl border border-line bg-white p-3 text-left text-sm font-semibold hover:border-brand-500 hover:bg-brand-50 disabled:opacity-50";

/** For money taken by someone without an account: they sign on this device, by a link, or on paper */
export function OutsideReceiver(p: Props) {
  const [asked, ask] = useActionState(askOutside, null);
  const [open, setOpen] = useState(false);
  const [signing, setSigning] = useState<{ name: string; phone: string } | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const form = useRef<HTMLDivElement>(null);
  const requestId = <input type="hidden" name="requestId" value={p.requestId} />;

  if (p.waiting) return <Pending {...p} waiting={p.waiting} testLink={asked?.testLink} error={asked?.error} ask={ask} />;
  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="btn-ghost w-full text-sm"><UserPlus size={16} /> Someone without an account received it</button>;
  }
  return (
    <div ref={form}>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-bold">Who received it?</h3>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-lg p-1 text-muted hover:bg-canvas"><X size={17} /></button>
      </div>
      <StickyForm action={ask} className="space-y-3">
        {requestId}
        <div>
          <label className="label" htmlFor="out-name">Full name</label>
          <input
            id="out-name" name="name" required minLength={3} maxLength={100} autoComplete="off" list="out-people" className="input" value={name}
            onChange={(e) => {
              setName(e.target.value);
              const known = p.people.find((x) => x.name === e.target.value);
              if (known) setPhone(known.phone);
            }}
          />
          <datalist id="out-people">{p.people.map((x) => <option key={x.phone} value={x.name}>{x.phone}</option>)}</datalist>
        </div>
        <div>
          <label className="label" htmlFor="out-phone">Phone</label>
          <input id="out-phone" name="phone" type="tel" required autoComplete="off" placeholder="024 412 3456" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <Flash error={asked?.error} />
        <div className="space-y-2">
          {p.canWitness && (
            <button type="button" className={row} onClick={() => { if (form.current?.querySelector("form")?.reportValidity()) setSigning({ name: name.trim(), phone }); }}>
              <PenLine size={18} className="text-brand-600" /><span className="flex-1">Sign here, on this device</span><ChevronRight size={16} className="text-muted" />
            </button>
          )}
          {p.canText && (
            <SubmitButton name="via" value="LINK" className={row} confirm={`Text ${name.trim() || "them"} a private link to sign?`}>
              <MessageSquareText size={18} className="text-brand-600" /><span className="flex-1">Send a link by SMS</span><ChevronRight size={16} className="text-muted" />
            </SubmitButton>
          )}
          {p.canWitness && (
            <SubmitButton name="via" value="PAPER" className={row}>
              <Printer size={18} className="text-brand-600" /><span className="flex-1">Sign on paper</span><ChevronRight size={16} className="text-muted" />
            </SubmitButton>
          )}
        </div>
      </StickyForm>
      {signing && <SignHere {...p} who={signing} onClose={() => setSigning(null)} />}
    </div>
  );
}

/** Fills the screen, so the person holding the device sees only what they are signing for */
function SignHere({ requestId, amount, title, church, who, onClose }: Props & { who: { name: string; phone: string }; onClose: () => void }) {
  const [state, action] = useActionState(signHere, null);
  const [signed, setSigned] = useState(false);
  useEffect(() => {
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = was; };
  }, []);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Sign for money received" className="fixed inset-0 z-[60] overflow-y-auto bg-canvas px-4 py-6">
      <StickyForm action={action} className="mx-auto max-w-lg">
        <p className="mb-4 text-center font-bold text-ink">{church}</p>
        <div className="card overflow-hidden">
          <div className="bg-emerald-700 p-5 text-white">
            <p className="text-sm font-semibold text-white/80">{who.name}, did you receive this money?</p>
            <p className="text-3xl font-extrabold tabular-nums">{amount}</p>
            <p className="mt-1 text-sm">{title}</p>
          </div>
          <div className="space-y-4 p-5">
            <input type="hidden" name="requestId" value={requestId} />
            <input type="hidden" name="name" value={who.name} />
            <input type="hidden" name="phone" value={who.phone} />
            <SignaturePad drawOnly onSigned={setSigned} />
            <Flash error={signed && state?.error === "Please sign first" ? null : state?.error} />
            <SubmitButton className="btn-primary w-full !py-3"><HandCoins size={17} /> I received this money</SubmitButton>
            <button type="button" onClick={onClose} className="btn-ghost w-full">Back</button>
          </div>
        </div>
      </StickyForm>
    </div>,
    document.body,
  );
}

function Pending({ requestId, waiting: w, canText, limits, testLink, error, ask }: Props & { waiting: Waiting; testLink?: string; error?: string; ask: (fd: FormData) => void }) {
  const [paper, savePaper] = useActionState(signedOnPaper, null);
  const [count, setCount] = useState(0);
  const id = <input type="hidden" name="requestId" value={requestId} />;
  const bad = w.failed || w.expired;
  return (
    <div className="space-y-3">
      <div className={`rounded-xl p-3 text-sm ${bad ? "bg-rose-50 text-rose-900" : "bg-amber-50 text-amber-900"}`}>
        <p className="font-bold">{w.failed ? "The SMS didn't go" : w.expired ? "The link has expired" : `Waiting for ${w.name} to sign`}</p>
        <p>{w.via === "LINK" ? `${w.name} · ${w.phone}${!bad && w.until ? ` · until ${w.until}` : ""}` : w.phone}</p>
      </div>
      <Flash error={error ?? paper?.error} />
      {testLink && <a href={testLink} target="_blank" className="block break-all text-sm font-semibold text-brand-700 underline">Test copy only: open the link</a>}
      {w.via === "PAPER" ? (
        <>
          <a href={`/print/${requestId}?doc=SIGN`} target="_blank" className="btn-secondary w-full"><Printer size={16} /> Print the form</a>
          <StickyForm action={savePaper} className="space-y-3">
            {id}
            <ReceiptPicker limits={limits} label="Add a photo of the signed form" more="Add another page" onCount={setCount} />
            {count > 0 && <SubmitButton className="btn-primary w-full" confirm={`Save that ${w.name} received this money?`}>Save signed form</SubmitButton>}
          </StickyForm>
        </>
      ) : canText && (
        <StickyForm action={ask}>
          {id}<input type="hidden" name="name" value={w.name} /><input type="hidden" name="phone" value={w.phone} />
          <SubmitButton name="via" value="LINK" className="btn-secondary w-full" confirm={`Text ${w.name} a new link? The earlier one stops working.`}>Send a new link</SubmitButton>
        </StickyForm>
      )}
      <form action={cancelOutside}>{id}<SubmitButton className="btn-ghost w-full text-sm">Change person or way to sign</SubmitButton></form>
    </div>
  );
}
