"use client";
import { StickyForm } from "@/components/StickyForm";
import { useActionState } from "react";
import { setupChurch } from "../auth-actions";
import { Flash } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { PasswordInput } from "@/components/PasswordInput";

export function SetupForm() {
  const [state, action] = useActionState(setupChurch, null);
  return (
    <StickyForm action={action} className="space-y-4">
      <Flash error={state?.error} />
      <fieldset className="space-y-4 rounded-2xl border border-line bg-white p-4">
        <legend className="px-2 text-xs font-bold uppercase tracking-wider text-brand-600">Church</legend>
        <div>
          <label className="label">Church name</label>
          <input name="churchName" required className="input" placeholder="e.g. Grace Community Church – Central" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Short name</label>
            <input name="shortName" className="input" placeholder="e.g. Grace Central" />
          </div>
          <div>
            <label className="label">Currency</label>
            <select name="currency" className="input" defaultValue="GHS">
              {["GHS", "NGN", "KES", "ZAR", "USD", "GBP", "EUR", "CAD"].map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="label">What do you call a line manager?</label>
          <input name="lineManagerLabel" className="input" defaultValue="Elder in Charge" />
        </div>
      </fieldset>
      <fieldset className="space-y-4 rounded-2xl border border-line bg-white p-4">
        <legend className="px-2 text-xs font-bold uppercase tracking-wider text-brand-600">Administrator</legend>
        <label className="block"><span className="label">Full name</span><input name="name" required className="input" /></label>
        <label className="block"><span className="label">Email</span><input name="email" type="email" required className="input" /></label>
        <div><label className="label">Password</label><PasswordInput name="password" autoComplete="new-password" minLength={8} /></div>
      </fieldset>
      <SubmitButton className="btn-primary w-full !py-3">Create workspace</SubmitButton>
    </StickyForm>
  );
}
