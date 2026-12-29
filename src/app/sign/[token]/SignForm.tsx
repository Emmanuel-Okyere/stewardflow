"use client";
import { useActionState, useState } from "react";
import { CheckCircle2, HandCoins } from "lucide-react";
import { SignaturePad } from "@/components/SignaturePad";
import { StickyForm } from "@/components/StickyForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash } from "@/components/ui";
import { signByLink } from "./actions";

export function SignForm({ token, name, amount, title, refNo }: { token: string; name: string; amount: string; title: string; refNo: string }) {
  const [state, action] = useActionState(signByLink, null);
  const [signed, setSigned] = useState(false);
  if (state?.done) {
    return (
      <div className="card p-6 text-center" role="status">
        <CheckCircle2 className="mx-auto text-emerald-600" size={36} />
        <h1 className="mt-3 text-xl font-extrabold">Thank you, {name}</h1>
        <p className="mt-1 text-sm text-muted">You signed for {amount}.</p>
      </div>
    );
  }
  return (
    <StickyForm action={action} className="card overflow-hidden">
      <div className="bg-emerald-700 p-5 text-white">
        <p className="text-sm font-semibold text-white/80">{name}, did you receive this money?</p>
        <h1 className="text-3xl font-extrabold tabular-nums">{amount}</h1>
        <p className="mt-1 text-sm">{title} <span className="text-white/70">· {refNo}</span></p>
      </div>
      <div className="space-y-4 p-5">
        <input type="hidden" name="token" value={token} />
        <SignaturePad drawOnly onSigned={setSigned} />
        <Flash error={signed && state?.error === "Please sign first" ? null : state?.error} />
        <SubmitButton className="btn-primary w-full !py-3" confirm={`Confirm that you, ${name}, received ${amount}?`}><HandCoins size={17} /> I received this money</SubmitButton>
        <p className="text-center text-xs text-muted">If you didn&apos;t receive it, don&apos;t sign. Call the church.</p>
      </div>
    </StickyForm>
  );
}
