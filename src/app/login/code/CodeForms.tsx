"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { StickyForm } from "@/components/StickyForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Flash } from "@/components/ui";
import { CodeInput } from "@/components/CodeInput";
import { AuthenticatorSetup, Step, type Setup } from "@/components/AuthenticatorSetup";
import { enterCode, setUpAtSignIn } from "./actions";

export function CodeForm({ name }: { name: string }) {
  const [state, action] = useActionState(enterCode, null);
  const [backup, setBackup] = useState(false);
  return (
    <StickyForm action={action} className="no-stars space-y-5">
      <div>
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-600"><ShieldCheck size={24} /></span>
        <h1 className="mt-4 text-2xl font-extrabold text-ink">Is it you, {name}?</h1>
        <p className="mt-1 text-sm text-muted">
          {backup ? "Enter one of the backup codes you saved." : "This device is new. Enter the code from your authenticator app."}
        </p>
      </div>
      <Flash error={state?.error} />
      <label className="sr-only" htmlFor="code">{backup ? "Backup code" : "Code"}</label>
      <CodeInput auto backup={backup} />
      <label className="flex items-center gap-2.5 text-sm font-medium">
        <input type="checkbox" name="remember" defaultChecked className="h-4 w-4 accent-brand-600" /> Remember this device
      </label>
      <SubmitButton className="btn-primary w-full !py-3">Sign in</SubmitButton>
      <div className="flex justify-between text-sm font-semibold">
        <button type="button" onClick={() => setBackup((b) => !b)} className="text-brand-700 hover:underline">{backup ? "Use my app" : "Lost your phone?"}</button>
        <Link href="/login" className="text-muted hover:text-ink">Back</Link>
      </div>
      {backup && <p className="text-xs text-muted">No backup codes? Ask your church administrator to reset your authenticator.</p>}
    </StickyForm>
  );
}

export function FirstSetupForm({ setup }: { setup: Setup }) {
  const [state, action] = useActionState(setUpAtSignIn, null);
  return (
    <StickyForm action={action} className="no-stars space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-ink">Protect your account</h1>
        <p className="mt-1 text-sm text-muted">You do this once. After that, you&apos;re only asked for a code on a new device.</p>
      </div>
      <AuthenticatorSetup setup={setup} />
      <Step n={3} title="Enter the code it shows">
        <label className="sr-only" htmlFor="code">Code</label>
        <CodeInput focus={false} />
      </Step>
      <Flash error={state?.error} />
      <SubmitButton className="btn-primary w-full !py-3">Finish</SubmitButton>
      <Link href="/login" className="btn-ghost w-full">Back to sign in</Link>
    </StickyForm>
  );
}
