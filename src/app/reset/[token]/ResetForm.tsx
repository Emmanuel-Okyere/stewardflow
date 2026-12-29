"use client";
import { useActionState } from "react";
import { StickyForm } from "@/components/StickyForm";
import { SubmitButton } from "@/components/SubmitButton";
import { PasswordInput } from "@/components/PasswordInput";
import { Flash } from "@/components/ui";
import { resetPassword } from "../../auth-actions";

export function ResetForm({ token, email }: { token: string; email: string }) {
  const [state, action] = useActionState(resetPassword, null);
  return (
    <StickyForm action={action} className="no-stars space-y-4">
      <Flash error={state?.error} />
      <input type="hidden" name="token" value={token} />
      {/* so password managers save the new password against the right account */}
      <input type="email" autoComplete="username" defaultValue={email} readOnly hidden />
      <div>
        <label className="label" htmlFor="password">New password</label>
        <PasswordInput id="password" name="password" autoComplete="new-password" minLength={8} />
      </div>
      <div>
        <label className="label" htmlFor="confirm">Confirm new password</label>
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" matches="password" />
      </div>
      <SubmitButton className="btn-primary w-full !py-3">Save and sign in</SubmitButton>
    </StickyForm>
  );
}
