"use client";
import { StickyForm } from "@/components/StickyForm";
import { useActionState } from "react";
import { login } from "../auth-actions";
import { Flash } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { PasswordInput } from "@/components/PasswordInput";

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState(login, null);
  return (
    <StickyForm action={action} className="no-stars space-y-4">
      <Flash error={state?.error} />
      <input type="hidden" name="next" value={next} />
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required autoComplete="email" className="input" />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <PasswordInput id="password" name="password" />
      </div>
      <SubmitButton className="btn-primary w-full !py-3">Sign in</SubmitButton>
      <p className="text-center text-xs text-muted">New here? Use the invite link sent to you.</p>
    </StickyForm>
  );
}
