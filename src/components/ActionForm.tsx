"use client";
import { useActionState } from "react";
import { Flash } from "./ui";
import { SubmitButton } from "./SubmitButton";

type Result = { error?: string; ok?: string } | null;

/** Generic form wired to a server action that returns {error|ok} */
export function ActionForm({
  action, children, submit, className = "space-y-4", submitClass,
}: {
  action: (s: Result, fd: FormData) => Promise<Result>;
  children: React.ReactNode;
  submit?: React.ReactNode;
  className?: string;
  submitClass?: string;
}) {
  const [state, act] = useActionState(action, null);
  return (
    <form action={act} className={className}>
      <Flash error={state?.error} ok={state?.ok} />
      {children}
      {submit && <SubmitButton className={submitClass}>{submit}</SubmitButton>}
    </form>
  );
}
