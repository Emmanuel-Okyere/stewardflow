"use client";
import { StickyForm } from "@/components/StickyForm";
import { useActionState } from "react";
import { completeOnboarding } from "../../auth-actions";
import { Flash } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { PasswordInput } from "@/components/PasswordInput";
import { SignaturePad } from "@/components/SignaturePad";

export function OnboardForm({ token, name }: { token: string; name: string }) {
  const [state, action] = useActionState(completeOnboarding, null);
  return (
    <StickyForm action={action} className="space-y-5">
      <Flash error={state?.error} />
      <input type="hidden" name="token" value={token} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label">Password</label>
          <PasswordInput name="password" autoComplete="new-password" minLength={8} />
        </div>
        <div>
          <label className="label">Confirm password</label>
          <PasswordInput name="confirm" autoComplete="new-password" matches="password" />
        </div>
      </div>
      <div>
        <label className="label req">Your signature</label>
        <SignaturePad defaultName={name} />
      </div>
      <SubmitButton className="btn-primary w-full !py-3">Finish setup</SubmitButton>
    </StickyForm>
  );
}
