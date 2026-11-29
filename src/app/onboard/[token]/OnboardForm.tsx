"use client";
import { useActionState } from "react";
import { completeOnboarding } from "../../auth-actions";
import { Flash } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { SignaturePad } from "@/components/SignaturePad";

export function OnboardForm({ token, name }: { token: string; name: string }) {
  const [state, action] = useActionState(completeOnboarding, null);
  return (
    <form action={action} className="space-y-5">
      <Flash error={state?.error} />
      <input type="hidden" name="token" value={token} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label">Password</label>
          <input name="password" type="password" required minLength={8} className="input" autoComplete="new-password" />
        </div>
        <div>
          <label className="label">Confirm password</label>
          <input name="confirm" type="password" required minLength={8} className="input" autoComplete="new-password" />
        </div>
      </div>
      <div>
        <label className="label">Your signature</label>
        <SignaturePad defaultName={name} />
      </div>
      <SubmitButton className="btn-primary w-full !py-3">Finish setup</SubmitButton>
    </form>
  );
}
