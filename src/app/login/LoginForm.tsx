"use client";
import { useActionState } from "react";
import { login } from "../auth-actions";
import { Flash } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState(login, null);
  return (
    <form action={action} className="space-y-4">
      <Flash error={state?.error} />
      <input type="hidden" name="next" value={next} />
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required autoComplete="email" className="input" />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input id="password" name="password" type="password" required autoComplete="current-password" className="input" />
      </div>
      <SubmitButton className="btn-primary w-full !py-3">Sign in</SubmitButton>
      <p className="text-center text-xs text-muted">New here? Use the invite link sent to you.</p>
    </form>
  );
}
