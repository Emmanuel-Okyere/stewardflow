"use client";
import { StickyForm } from "@/components/StickyForm";
import { useActionState } from "react";
import { Flash } from "./ui";
import { SignaturePad } from "./SignaturePad";
import { SubmitButton } from "./SubmitButton";

type Result = { error?: string; ok?: string } | null;

export function SignatureForm({
  action, name, hidden, label = "Save signature",
}: { action: (s: Result, fd: FormData) => Promise<Result>; name: string; hidden?: Record<string, string>; label?: string }) {
  const [state, act] = useActionState(action, null);
  return (
    <StickyForm action={act} className="space-y-4">
      <Flash error={state?.error} ok={state?.ok} />
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <SignaturePad defaultName={name} />
      <SubmitButton confirm={`${label}? It will be used on forms from now on.`}>{label}</SubmitButton>
    </StickyForm>
  );
}

export function SimpleForm({
  action, children, submit,
}: { action: (s: Result, fd: FormData) => Promise<Result>; children: React.ReactNode; submit: string }) {
  const [state, act] = useActionState(action, null);
  return (
    <StickyForm action={act} className="space-y-4">
      <Flash error={state?.error} ok={state?.ok} />
      {children}
      <SubmitButton confirm={`${submit}?`}>{submit}</SubmitButton>
    </StickyForm>
  );
}
