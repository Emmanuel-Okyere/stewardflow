"use client";
import { StickyForm } from "@/components/StickyForm";
import { useActionState, useEffect, useState } from "react";
import { Flash } from "./ui";
import { SubmitButton } from "./SubmitButton";

type Result = { error?: string; ok?: string } | null;

/** Generic form wired to a server action that returns {error|ok} */
export function ActionForm({
  action, children, submit, className = "space-y-4", submitClass, confirm = "Save these changes?",
}: {
  action: (s: Result, fd: FormData) => Promise<Result>;
  children: React.ReactNode;
  submit?: React.ReactNode;
  className?: string;
  submitClass?: string;
  /** asked before saving; pass false to save straight away */
  confirm?: string | false;
}) {
  const [state, act] = useActionState(action, null);
  // start fresh after a successful save (e.g. ready to add the next item); keep the values when it was refused
  const [round, setRound] = useState(0);
  useEffect(() => { if (state?.ok) setRound((r) => r + 1); }, [state]);
  return (
    <StickyForm key={round} action={act} className={className}>
      <Flash error={state?.error} ok={state?.ok} />
      {children}
      {submit && <SubmitButton className={submitClass} confirm={confirm || undefined}>{submit}</SubmitButton>}
    </StickyForm>
  );
}
