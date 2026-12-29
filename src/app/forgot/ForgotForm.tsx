"use client";
import { useActionState } from "react";
import Link from "next/link";
import { MailCheck } from "lucide-react";
import { StickyForm } from "@/components/StickyForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash } from "@/components/ui";
import { requestReset } from "../auth-actions";

export function ForgotForm({ sms }: { sms: boolean }) {
  const [state, action] = useActionState(requestReset, null);
  if (state?.sent) {
    return (
      <div role="status">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600"><MailCheck size={24} /></span>
        <h1 className="mt-4 text-2xl font-extrabold text-ink">Check your messages</h1>
        <p className="mt-2 text-sm text-muted">
          If <b className="break-words text-ink">{state.sent}</b> has an account, a link is on its way by email{sms ? " and SMS" : ""}. It works for 1 hour.
        </p>
        <Link href="/login" className="btn-secondary mt-6 w-full">Back to sign in</Link>
      </div>
    );
  }
  return (
    <>
      <h1 className="text-2xl font-extrabold text-ink">Forgot password</h1>
      <p className="mb-7 mt-1 text-sm text-muted">Enter your email to get a reset link.</p>
      <StickyForm action={action} className="no-stars space-y-4">
        <Flash error={state?.error} />
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" name="email" type="email" required autoComplete="email" className="input" />
        </div>
        <SubmitButton className="btn-primary w-full !py-3">Send link</SubmitButton>
        <Link href="/login" className="btn-ghost w-full">Back to sign in</Link>
      </StickyForm>
    </>
  );
}
